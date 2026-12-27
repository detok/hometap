"""HomeTap local hub. Serve only the Windows user's loopback interface."""
import asyncio
import contextlib
import json
import os
from pathlib import Path
import secrets
import sys
import time
import webbrowser
import aiohttp
from aiohttp import web
from devices import ADAPTERS, Problem, private_ip
from receiver_artwork import ReceiverArtwork
from ui_updates import Interface
from telemetry import Telemetry
from version import VERSION

PORT=8765
BASE=f"http://127.0.0.1:{PORT}"
WEB=Path(__file__).parent/"web"
STORE=Path(os.environ.get("LOCALAPPDATA", Path.home()/".local"/"share"))/"HomeTap"/"devices.dat"
CLOUD={"samsung","thinq"}


def store(configs):
    data=json.dumps(configs).encode()
    if sys.platform=="win32":
        import win32crypt
        data=win32crypt.CryptProtectData(data,"HomeTap",None,None,None,1)
    STORE.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    tmp=STORE.with_suffix(".tmp")
    with os.fdopen(os.open(tmp,os.O_CREAT|os.O_TRUNC|os.O_WRONLY,0o600),"wb") as f:
        f.write(data)
    tmp.replace(STORE)


def load():
    if not STORE.exists():
        return {}
    data=STORE.read_bytes()
    if sys.platform=="win32":
        import win32crypt
        data=win32crypt.CryptUnprotectData(data,None,None,None,1)[1]
    return json.loads(data)


def friendly(exc, kind):
    if isinstance(exc,Problem):
        return str(exc)
    if kind=="hue" and "LinkButton" in type(exc).__name__:
        return "Press the big button on the Hue Bridge, then try again."
    return {"webos":"Turn on the TV, check its IP and accept the pairing prompt.",
            "hue":"Check the bridge IP and press its link button before connecting.",
            "denon":"Enable network control on a compatible AVR and close other remote sessions.",
            "yamaha":"Check the receiver IP and enable Network Standby.",
            "samsung":"Check SmartThings access, token expiry and device permissions.",
            "thinq":"Check your ThinQ token, device permissions and account country."}[kind]+" ("+type(exc).__name__+")"


def completed(previous, current):
    return str(previous).upper() in {"RUNNING","RUN","WASHING","RINSING","SPINNING","DRYING","COOLING","COOLING_DOWN","WASH","RINSE","SPIN","DRY","COOLINGDOWN","TUMBLING"} and str(current).upper() in {"END","COMPLETE","COMPLETED","FINISHED","CYCLE_END","FINISH"}


class Link:
    def __init__(self, config, http):
        self.c=config
        self.driver=ADAPTERS[config["kind"]](config,http)
        self.lock=asyncio.Lock()
        self.rows=[]
        self.error=""
        self.updated=0
        self.next=0

    def public(self):
        return dict(name=self.c["name"],kind=self.c["kind"],host=self.c.get("host",""),
                    country=self.c.get("country"),alerts=self.c.get("alerts",False),
                    zone2=self.c.get("zone2",False),rows=self.rows,error=self.error,updated=self.updated)

    async def refresh(self):
        try:
            async with asyncio.timeout(45):
                rows=await self.driver.read()
            if not rows:
                raise Problem("No supported devices found. Check the account, bridge and device permissions.")
            before={r["uid"]:r.get("phase") for r in self.rows}
            self.updated=int(time.time())
            self.rows=rows
            self.error=""
            return [r["name"] for r in rows if completed(before.get(r["uid"]),r.get("phase"))]
        except Exception as exc:
            self.error=friendly(exc,self.c["kind"])
            return []
        finally:
            self.next=time.monotonic()+(max(30,self.driver.interval) if self.error else self.driver.interval)

    async def action(self, uid, key, value):
        row=next((r for r in self.rows if r["uid"]==uid),None)
        if self.error or not row or key not in row["controls"]:
            raise Problem("Device state changed. Refresh and try again.")
        if key in ("source","app","color") and value not in row[key+"s"]:
            raise Problem("Choose an available option.")
        async with asyncio.timeout(35):
            await self.driver.act(uid,key,value)
        await asyncio.sleep(.45)
        await self.refresh()

    async def light_group(self, room_id, action, value):
        """Operate one actual room on this bridge, or its unassigned lights."""
        if self.c["kind"] not in ("hue", "samsung") or self.error:
            raise Problem("Lighting connection unavailable.")
        if action not in ("on", "off", "brightness", "color"):
            raise Problem("Unknown lighting action.")
        if room_id is not None and not isinstance(room_id, str):
            raise Problem("Invalid room.")
        if action == "brightness":
            value = int(value)
            if not 1 <= value <= 100:
                raise Problem("Brightness must be 1–100.")
        members = [r for r in self.rows if r.get("kind") == "light"
                   and (r.get("roomId") or None) == room_id]
        targets = [r for r in members if action in r["controls"]
                   and (action != "color" or value in r.get("colors", []))]
        if not targets:
            raise Problem("No lights in this room support that action.")
        failures = 0
        sent = 0
        try:
            async with asyncio.timeout(35):
                if self.c["kind"] == "hue" and await self.driver.act_room(room_id, members, action, value):
                    sent = len(targets)
                else:
                    for row in targets:
                        try:
                            await self.driver.act(row["uid"], action, value)
                            sent += 1
                        except Exception:
                            failures += 1
        finally:
            await asyncio.sleep(.15)
            await self.refresh()
        if failures:
            raise Problem(f"{sent} lights updated; {failures} failed.")


class Hub:
    def __init__(self):
        self.links={}
        self.edit=asyncio.Lock()

    def save(self):
        store({key:x.c for key,x in self.links.items()})

    async def startup(self, app):
        self.http=aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=12))
        self.links={key:Link(c,self.http) for key,c in load().items()}
        self.worker=asyncio.create_task(self.poll())

    async def shutdown(self, app):
        self.worker.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await self.worker
        await asyncio.gather(*(v.driver.close() for v in self.links.values()),return_exceptions=True)
        await self.http.close()

    async def refresh(self, link):
        async with link.lock:
            done=await link.refresh()
        for name in done:
            for tv in list(self.links.values()):
                if tv.c.get("alerts") and tv.c["kind"]=="webos" and tv.driver.tv and tv.driver.tv.is_connected():
                    with contextlib.suppress(Exception):
                        await tv.driver.tv.send_message(name+" cycle finished.")

    async def poll(self):
        while True:
            due=[v for v in self.links.values() if not v.lock.locked() and time.monotonic()>=v.next]
            await asyncio.gather(*(self.refresh(link) for link in due),return_exceptions=True)
            await asyncio.sleep(2)

    async def connect(self, body):
        kind=body["kind"]
        if kind not in ADAPTERS:
            raise Problem("Unknown connection.")
        cfg=dict(kind=kind,name=body["name"].strip()[:56] or kind.title())
        if kind in CLOUD:
            cfg["secret"]=body["secret"].strip()
            if not cfg["secret"]:
                raise Problem("Enter an access token.")
            cfg["country"]=body.get("country","US").upper()
        else:
            cfg["host"]=private_ip(body["host"].strip())
            cfg["zone2"]=bool(body.get("zone2"))
        key=next((i for i,v in self.links.items() if v.c["kind"]==kind and v.c.get("host")==cfg.get("host")),None)
        if key and kind not in CLOUD:
            raise Problem("Already linked. Use Refresh in Connections or remove it first.")
        link=Link(cfg,self.http)
        await link.refresh()
        if link.error:
            with contextlib.suppress(Exception):
                await link.driver.close()
            raise Problem(link.error)
        if key:
            await self.links[key].driver.close()
        self.links[key or secrets.token_hex(8)]=link
        self.save()

    async def api(self, request):
        try:
            if request.method=="POST":
                if request.content_type!="application/json":
                    raise web.HTTPForbidden()
                body=await request.json()
                op=body["op"]
                if op=="connect":
                    async with self.edit:
                        await self.connect(body)
                else:
                    key=body["id"]
                    link=self.links[key]
                    if op=="refresh":
                        await self.refresh(link)
                    elif op=="remove":
                        async with self.edit, link.lock:
                            if self.links.get(key) is link:
                                del self.links[key]
                                self.save()
                                with contextlib.suppress(Exception):
                                    await link.driver.close()
                    elif op=="alerts" and link.c["kind"]=="webos":
                        link.c["alerts"]=bool(body["value"])
                        self.save()
                    elif op=="light_group":
                        async with link.lock:
                            try:
                                await link.light_group(body.get("roomId"),body["action"],body.get("value"))
                            except Exception as exc:
                                raise Problem(friendly(exc,link.c["kind"])) from exc
                    elif op=="act":
                        async with link.lock:
                            try:
                                await link.action(body["uid"],body["action"],body.get("value"))
                            except Exception as exc:
                                raise Problem(friendly(exc,link.c["kind"])) from exc
                    else:
                        raise Problem("Unknown action.")
            return web.json_response({k:v.public() for k,v in self.links.items()})
        except Problem as exc:
            return web.json_response({"message":str(exc)},status=400)
        except (KeyError,ValueError,TypeError,AttributeError):
            return web.json_response({"message":"Check the connection details."},status=400)


@web.middleware
async def guard(request,handler):
    if request.host!=f"127.0.0.1:{PORT}" or request.headers.get("Origin",BASE)!=BASE:
        raise web.HTTPForbidden()
    if request.path in ("/api","/theme","/system","/network") and request.headers.get("X-HomeTap")!="1":
        raise web.HTTPForbidden()
    response=await handler(request)
    response.headers.update({"Cache-Control":"no-store","Content-Security-Policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'","X-Content-Type-Options":"nosniff"})
    return response


def make_app(hub=None):
    hub=hub or Hub()
    app=web.Application(middlewares=[guard],client_max_size=16384)
    app.on_startup.append(hub.startup)
    app.on_cleanup.append(hub.shutdown)
    app.router.add_get("/api",hub.api)
    app.router.add_post("/api",hub.api)
    hub.interface=Interface(WEB,STORE.parent/"Interface",VERSION)
    hub.telemetry=Telemetry()
    async def stop_telemetry(app):
        await hub.telemetry.close()
    app.on_cleanup.append(stop_telemetry)
    async def system(req):
        result=await hub.telemetry.system()
        startup=getattr(hub,"startup_status",lambda:None)()
        return web.json_response({**result,"startup":startup,"core":VERSION,"interface":hub.interface.revision})
    async def network(req):
        if req.method=="POST":
            if req.content_type!="application/json":
                raise web.HTTPForbidden()
            try:
                body=await req.json()
                await hub.telemetry.start(body.get("scope"))
            except (ValueError,TypeError,AttributeError):
                return web.json_response({"message":"Choose an available local subnet; only one sweep can run at a time."},status=400)
        result=await hub.telemetry.network()
        result["known"]=[dict(ip=v.c["host"],name=v.c["name"],kind=v.c["kind"],error=bool(v.error))
                         for v in hub.links.values() if v.c.get("host")]
        return web.json_response(result)
    async def index(req):
        return web.Response(text=hub.interface.index(),content_type="text/html")
    async def asset(req):
        name=req.match_info.get("name",req.path[1:])
        raw=req.match_info.get("revision")
        p=hub.interface.asset(name,int(raw) if raw is not None else None)
        if p is None:
            raise web.HTTPNotFound()
        return web.FileResponse(p)
    async def version_status(req):
        return web.json_response(dict(core=VERSION,interface=hub.interface.revision))
    artwork=ReceiverArtwork(STORE.parent/"Themes"/"YamahaClassic",hub)
    app.router.add_get("/theme",artwork.endpoint)
    app.router.add_post("/theme",artwork.endpoint)
    app.router.add_get("/theme-art/{name}",artwork.asset)
    app.router.add_get("/",index)
    app.router.add_get("/update-status",version_status)
    app.router.add_get("/system",system)
    app.router.add_get("/network",network)
    app.router.add_post("/network",network)
    app.router.add_get(r"/ui/{revision:[0-9]{1,12}}/{name:.+}",asset)
    app.router.add_get("/{name:.+}",asset)
    return app


async def serve():
    desktop=None
    if sys.platform=="win32" and getattr(sys,"frozen",False):
        from desktop import Desktop
        desktop=Desktop(BASE)
        if desktop.duplicate:
            if "--no-browser" not in sys.argv:
                webbrowser.open(BASE)
            return
    while True:
        hub=Hub()
        runner=web.AppRunner(make_app(hub),access_log=None)
        await runner.setup()
        try:
            await web.TCPSite(runner,"127.0.0.1",PORT).start()
            if desktop:
                await desktop.run(hub)
            else:
                print("HomeTap is running at "+BASE+"   |   Ctrl+C to stop",flush=True)
                if "--no-browser" not in sys.argv:
                    webbrowser.open(BASE)
                await asyncio.Event().wait()
        finally:
            await runner.cleanup()
        if not desktop or not desktop.restart:
            break
        import subprocess
        desktop.mutex.Close()
        subprocess.Popen([sys.executable,"--no-browser"])
        break


if __name__=="__main__":
    try:
        asyncio.run(serve())
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        if sys.platform!="win32" or not getattr(sys,"frozen",False):
            raise
        import ctypes
        ctypes.windll.user32.MessageBoxW(None,"Could not start HomeTap. Close any old HomeTap console and try again.\n"+str(exc),"HomeTap",16)
        sys.exit(1)
