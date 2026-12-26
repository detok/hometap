"""HomeTap device adapters. Secrets remain in each adapter's private configuration."""
import asyncio
import ipaddress
import re
from urllib.parse import quote
from uuid import uuid4

from aiohue import HueBridgeV2, create_app_key
from aiowebostv import WebOsClient
from thinqconnect import ThinQApi
from yamaha import ReceiverRemote, MAIN, SECOND


class Problem(Exception):
    pass


def private_ip(host):
    try:
        ip = ipaddress.IPv4Address(host)
        if any(ip in ipaddress.ip_network(block) for block in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
            return str(ip)
    except ValueError:
        pass
    raise Problem("Use the device’s private IPv4 address.")


def clean(value):
    return str(value or "").replace("_", " ").strip().title()


def card(uid, kind, name, state, controls=(), **data):
    return dict(uid=uid, kind=kind, name=name, state=state, controls=list(controls), **data)


class Adapter:
    interval = 12

    def __init__(self, config, http):
        self.c = config
        self.http = http

    async def close(self):
        pass


class Receiver(Adapter):
    def __init__(self, config, http):
        super().__init__(config, http)
        self.zones = {z: ReceiverRemote(config["host"], z) for z in [MAIN, SECOND]}

    async def read(self):
        async def zone(z):
            remote = self.zones[z]
            status = await remote.command("read")
            on = status["power"] == "On"
            keys = ["off" if on else "on"]
            if on:
                if status["level"] is not None:
                    keys += ["quieter", "louder"]
                if status["mute"] in ("On", "Off"):
                    keys.append("mute")
                if not remote.inputs:
                    try:
                        await remote.command("inputs")
                    except Exception:
                        pass
                if remote.inputs:
                    keys.append("source")
            name = self.c["name"] + (" · Zone 2" if z == SECOND else " · Main")
            return card(z, "receiver", name, (status["source"] or "On") if on else "Standby", keys,
                        on=on, db=status["level"]/10 if status["level"] is not None else None,
                        muted=status["mute"] == "On", sources=remote.inputs)
        main = await zone(MAIN)
        result = [main]
        if self.c.get("zone2"):
            try:
                result.append(await zone(SECOND))
            except Exception:
                result.append(card(SECOND, "receiver", self.c["name"]+" · Zone 2", "Zone unavailable"))
        return result

    async def act(self, uid, action, value):
        key = {"off":"Standby", "on":"On", "quieter":"down", "louder":"up"}.get(action, action)
        await self.zones[uid].command(key, value)


class Lights(Adapter):
    interval = 6
    bridge = None
    colors = {"Warm":(.49,.41), "Daylight":(.32,.33), "Amber":(.56,.4),
              "Rose":(.56,.28), "Violet":(.27,.14), "Blue":(.16,.10), "Mint":(.21,.44)}

    async def read(self):
        if not self.bridge:
            if not self.c.get("secret"):
                self.c["secret"] = await create_app_key(self.c["host"], "hometap#pc")
            self.bridge = HueBridgeV2(self.c["host"], self.c["secret"])
            try:
                await self.bridge.initialize()
            except Exception:
                await self.close()
                raise
        rows = []
        for lamp in self.bridge.lights.items:
            owner = self.bridge.lights.get_device(lamp.id)
            room = self.bridge.devices.get_room(owner.id) if owner else None
            name = owner.metadata.name if owner else lamp.metadata.name
            keys = ["off" if lamp.on.on else "on"]
            if lamp.dimming:
                keys.append("brightness")
            if lamp.color:
                keys.append("color")
            rows.append(card(lamp.id, "light", name, "On" if lamp.on.on else "Off", keys, on=lamp.on.on,
                             room=room.metadata.name if room else None, roomId=room.id if room else None,
                             brightness=round(lamp.dimming.brightness) if lamp.dimming else None,
                             colors=list(self.colors) if lamp.color else []))
        return rows

    async def act(self, uid, action, value):
        ctrl = self.bridge.lights
        if action == "brightness":
            await ctrl.set_brightness(uid, max(1, min(100, int(value))))
        elif action == "color":
            await ctrl.set_color(uid, *self.colors[value])
        else:
            await ctrl.set_state(uid, on=action == "on")

    async def act_room(self, room_id, members, action, value):
        """Use the native grouped light only for a verified complete room."""
        if not room_id or not self.bridge:
            return False
        groups = getattr(self.bridge, "groups", None)
        if groups is None:
            return False
        room = groups.room.get(room_id)
        if not room or not room.grouped_light:
            return False
        actual = {lamp.id for lamp in groups.room.get_lights(room_id)}
        if actual != {r["uid"] for r in members}:
            return False
        if action in ("brightness", "color") and not all(
            action in r["controls"] and (action != "color" or value in r.get("colors", []))
            for r in members
        ):
            return False
        if action in ("on", "off"):
            if not all(set(r["controls"]) & {"on", "off"} for r in members):
                return False
            args = dict(on=action == "on")
        elif action == "brightness":
            args = dict(on=True, brightness=max(1, min(100, int(value))))
        elif action == "color":
            args = dict(on=True, color_xy=self.colors[value])
        else:
            return False
        await groups.grouped_light.set_state(room.grouped_light, **args)
        return True

    async def close(self):
        if self.bridge:
            await self.bridge.close()
            self.bridge = None


class Television(Adapter):
    tv = None
    interval = 8

    async def read(self):
        if not self.tv or not self.tv.is_connected():
            await self.close()
            self.tv = WebOsClient(self.c["host"], self.c.get("secret"), connect_timeout=6, client_session=self.http)
            await self.tv.connect()
            if not self.tv.client_key:
                raise Problem("Accept the pairing request on the TV.")
            self.c["secret"] = self.tv.client_key
        state = self.tv.tv_state
        apps = {k:v.get("title",k) for k,v in state.apps.items() if v.get("visible",True)}
        sources = {i["id"]:i.get("label",i["id"]) for i in state.inputs.values() if i.get("id")}
        keys = ["off","quieter","louder","mute","buttons","toast"]
        if sources:
            keys.append("source")
        if apps:
            keys.append("app")
        return [card("tv", "tv", self.c["name"], apps.get(state.current_app_id,"Connected"), keys,
                     apps=apps, sources=sources, volume=state.volume, muted=state.muted, on=True)]

    async def act(self, uid, action, value):
        tv = self.tv
        if action == "buttons" and value in "UP DOWN LEFT RIGHT ENTER BACK HOME PLAY PAUSE".split():
            await tv.button(value)
        elif action == "source":
            await tv.set_input(value)
        elif action == "app":
            await tv.launch_app(value)
        elif action == "toast":
            await tv.send_message("HomeTap is connected.")
        elif action == "mute":
            await tv.set_mute(not tv.tv_state.muted)
        else:
            await {"off":tv.power_off,"louder":tv.volume_up,"quieter":tv.volume_down}[action]()

    async def close(self):
        if self.tv:
            await self.tv.disconnect()
            self.tv = None


def laundry_rows(device, state, profile):
    info = device["deviceInfo"]
    name = info.get("alias") or info["deviceType"].removeprefix("DEVICE_").title()
    rows = []
    props = profile.get("property", {})
    props = props if isinstance(props, list) else [props]
    for part in state if isinstance(state, list) else [state]:
        location = part.get("location",{}).get("locationName","")
        prop = next((p for p in props if p.get("location",{}).get("locationName","")==location), {})
        timer = part.get("timer",{})
        minutes = (timer.get("remainHour") or 0)*60+(timer.get("remainMinute") or 0)
        kind = "dryer" if "DRYER" in info["deviceType"] or "DRYER" in location else "washer"
        mode = kind+"OperationMode"
        spec = prop.get("operation",{}).get(mode,{})
        ops = spec.get("value",{}).get("w",[]) if "w" in spec.get("mode",[]) else []
        remote = part.get("remoteControlEnable",{}).get("remoteControlEnabled") in (True,"TRUE","ON")
        controls = [a.lower() for a in ("START","PAUSE") if a in ops and remote]
        phase = part.get("runState",{}).get("currentState") or "Idle"
        label = name+(" · "+clean(location) if location and location!="MAIN" else "")
        rows.append(card(device["deviceId"]+"|"+location,kind,label,clean(phase),controls,
                         minutes=minutes,remote=remote,phase=phase))
    return rows


class ThinQ(Adapter):
    interval = 90

    def __init__(self, config, http):
        super().__init__(config,http)
        self.api = ThinQApi(http, config["secret"], config["country"], config.setdefault("client", uuid4().hex))
        self.profiles = {}
        self.inventory = []

    async def read(self):
        if not self.inventory:
            self.inventory = await self.api.async_get_device_list() or []
        rows = []
        for item in self.inventory:
            info = item.get("deviceInfo",{})
            if info.get("deviceType","").removeprefix("DEVICE_") not in ("WASHER","DRYER","WASHTOWER_WASHER","WASHTOWER_DRYER","WASHTOWER","WASHCOMBO_MAIN","WASHCOMBO_MINI"):
                continue
            uid = item["deviceId"]
            try:
                if uid not in self.profiles:
                    self.profiles[uid] = await self.api.async_get_device_profile(uid) or {}
                state = await self.api.async_get_device_status(uid)
                if not state:
                    raise Problem("No state")
                rows.extend(laundry_rows(item,state,self.profiles[uid]))
            except Exception:
                rows.append(card(uid+"|","dryer" if "DRYER" in info["deviceType"] else "washer",info.get("alias") or "Laundry","Status unavailable"))
        return rows

    async def act(self, uid, action, value):
        device, loc = uid.split("|",1)
        fresh = next((x for x in await self.read() if x["uid"]==uid),None)
        if not fresh or action not in fresh["controls"]:
            raise Problem("Check Remote Start on the appliance and refresh.")
        payload = {"operation":{fresh["kind"]+"OperationMode":action.upper()}}
        if loc:
            payload["location"]={"locationName":loc}
        await self.api.async_post_device_control(device,payload)


class SmartThings(Adapter):
    interval = 60

    async def request(self, path, body=None):
        async with self.http.request("POST" if body else "GET", "https://api.smartthings.com/v1/devices"+path,
                                     headers={"Authorization":"Bearer "+self.c["secret"]},
                                     json=body, allow_redirects=False) as res:
            if res.status in (401,403):
                raise Problem("Replace the SmartThings token or check its permissions.")
            res.raise_for_status()
            return await res.json()

    async def read(self):
        rows = []
        self.commands = {}
        for d in (await self.request("")).get("items",[]):
            main = next((c for c in d["components"] if c["id"]=="main"),{})
            caps = {c["id"] for c in main.get("capabilities",[])}
            uid = d["deviceId"]
            kind = "dryer" if "dryerOperatingState" in caps else "washer" if "washerOperatingState" in caps else "tv" if caps.intersection({"tvChannel","mediaInputSource","samsungvd.mediaInputSource","audioVolume"}) else "light" if "switchLevel" in caps else "switch"
            if kind=="switch" and "switch" not in caps:
                continue
            name = d.get("label") or d["name"]
            try:
                status = (await self.request("/"+quote(uid,safe="")+"/status"))["components"]["main"]
            except Problem:
                raise
            except Exception:
                rows.append(card(uid,kind,name,"Unavailable"))
                continue
            row, commands = smart_card(uid,kind,name,status)
            self.commands[uid] = commands
            rows.append(row)
        return rows

    async def act(self,uid,action,value):
        cap,cmd = self.commands[uid][action]
        args = []
        if action=="source":
            args=[value]
        if action=="brightness":
            args=[min(100,max(1,int(value)))]
        res=await self.request("/"+quote(uid,safe="")+"/commands",{"commands":[dict(component="main",capability=cap,command=cmd,arguments=args)]})
        if any(r.get("status") in ("FAILED","REJECTED") for r in res.get("results",[])):
            raise Problem("SmartThings rejected that command.")


def smart_card(uid,kind,name,status):
    def val(cap,key):
        return status.get(cap,{}).get(key,{}).get("value")
    if kind in ("washer","dryer"):
        cap=kind+"OperatingState"
        phase=val(cap,kind+"JobState") or val(cap,"machineState")
        return card(uid,kind,name,clean(phase) or "Idle",phase=phase,finish=val(cap,"completionTime")),{}
    commands={}
    power=val("switch","switch")
    if power in ("on","off"):
        target="off" if power=="on" else "on"
        commands[target]=("switch",target)
    if "audioVolume" in status:
        commands.update(louder=("audioVolume","volumeUp"),quieter=("audioVolume","volumeDown"))
    muted=val("audioMute","mute")=="muted"
    if "audioMute" in status:
        commands["mute"]=("audioMute","unmute" if muted else "mute")
    if kind=="light":
        commands["brightness"]=("switchLevel","setLevel")
    sources=val("mediaInputSource","supportedInputSources") or []
    if sources and all(isinstance(s,str) for s in sources):
        commands["source"]=("mediaInputSource","setInputSource")
    return card(uid,kind,name,clean(power) or "Connected",commands, on=power=="on",muted=muted,
                volume=val("audioVolume","volume"),brightness=val("switchLevel","level"),
                sources={s:s for s in sources if isinstance(s,str)}),commands


class Denon(Adapter):
    """Main-zone subset of the Denon AVR ASCII control protocol."""
    async def exchange(self, commands):
        result={}
        async with asyncio.timeout(6):
            reader,writer=await asyncio.open_connection(self.c["host"],23,limit=512)
            try:
                for cmd in commands:
                    writer.write((cmd+"\r").encode("ascii"))
                    await writer.drain()
                    if cmd.endswith("?"):
                        while True:
                            reply=(await reader.readuntil(b"\r")).decode("ascii","ignore").strip()
                            if reply.startswith(cmd[:2]) and not reply.startswith("MVMAX"):
                                result[cmd[:2]]=reply[2:]
                                break
                        if result.get("ZM")=="OFF":
                            break
                    await asyncio.sleep(.08)
            finally:
                writer.close()
                await writer.wait_closed()
        return result

    async def read(self):
        state=await self.exchange(["ZM?","SI?","MV?","MU?"])
        self.muted=state.get("MU")=="ON"
        on=state["ZM"]=="ON"
        raw=state.get("MV","")
        self.db=None
        if re.fullmatch(r"[0-9]{2}5?",raw):
            self.db=int(raw[:2])-80+(.5 if len(raw)==3 else 0)
        keys=["off","mute"] if on else ["on"]
        if on and self.db is not None:
            keys.append("quieter")
            if self.db < -20:
                keys.append("louder")
        return [card("main","receiver",self.c["name"],state.get("SI","On") if on else "Standby",
                     keys,on=on,db=self.db,muted=self.muted)]

    async def act(self, uid, action, value):
        commands={"on":"ZMON","off":"ZMOFF","mute":"MUOFF" if self.muted else "MUON","quieter":"MVDOWN","louder":"MVUP"}
        await self.exchange([commands[action]])


ADAPTERS={"denon":Denon,"yamaha":Receiver,"hue":Lights,"webos":Television,"thinq":ThinQ,"samsung":SmartThings}
