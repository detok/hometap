# Adapted from detok/eartap (MIT, see EARTAP-LICENSE).
"""Receiver adapters implement prepare, route, control and restore."""
import asyncio
import http.client
from xml.etree import ElementTree as ET

MAIN, SECOND = "Main_Zone", "Zone_2"


class Yamaha:
    def __init__(self, host, zone):
        self.host, self.zone = host, zone


    def post(self, zone, body, method):
        data = f'<YAMAHA_AV cmd="{method}"><{zone}>{body}</{zone}></YAMAHA_AV>'
        conn = http.client.HTTPConnection(self.host, timeout=2)
        try:
            conn.request("POST", "/YamahaRemoteControl/ctrl", data.encode(),
                         {"Content-Type": "text/xml; charset=UTF-8"})
            response = conn.getresponse()
            if response.status != 200:
                raise RuntimeError(f"Yamaha returned HTTP {response.status}")
            root = ET.fromstring(response.read(65536))
            if root.tag != "YAMAHA_AV" or root.get("RC") != "0":
                raise RuntimeError(f"Yamaha rejected {zone} command (RC {root.get('RC')})")
            return root
        except (OSError, http.client.HTTPException) as exc:
            detail = "timed out" if isinstance(exc, TimeoutError) else str(exc)
            raise ConnectionError(f"Yamaha {zone} {method} at {self.host}:80 {detail}. Check IP and Network Standby.") from exc
        finally:
            conn.close()

    async def status(self, zone):
        for attempt in range(2):
            try:
                xml = await asyncio.to_thread(self.post, zone, "<Basic_Status>GetParam</Basic_Status>", "GET")
                break
            except ConnectionError:
                if attempt:
                    raise
                await asyncio.sleep(.5)
        basic = xml.find(zone + "/Basic_Status")
        if basic is None or basic.findtext("Power_Control/Power") not in ("On", "Standby"):
            raise RuntimeError("No Yamaha status for " + zone)
        return basic

    async def put(self, zone, path, value):
        nodes = path.split("/")
        root = leaf = ET.Element(nodes[0])
        for name in nodes[1:]:
            leaf = ET.SubElement(leaf, name)
        if isinstance(value, int):
            for key, text in (("Val", str(value)), ("Exp", "1"), ("Unit", "dB")):
                ET.SubElement(leaf, key).text = text
        else:
            leaf.text = value
        await asyncio.to_thread(self.post, zone, ET.tostring(root, encoding="unicode"), "PUT")

    async def control(self, command, require_airplay=True):
        status = await self.status(self.zone)
        if status.findtext("Power_Control/Power") != "On":
            raise RuntimeError("Receiver switched off")
        if require_airplay and status.findtext("Input/Input_Sel", "").lower() != "airplay":
            raise RuntimeError("Receiver is no longer on AirPlay")
        mute = status.findtext("Volume/Mute")
        level = status.find("Volume/Lvl")
        db = None
        if level is not None and level.findtext("Exp") == "1" and level.findtext("Unit") == "dB":
            db = int(level.findtext("Val"))
        if command == "mute" and mute in ("On", "Off"):
            await self.put(self.zone, "Volume/Mute", "Off" if mute == "On" else "On")
        elif command in ("up", "down") and db is not None:
            target = db + (10 if command == "up" else -10)
            if -805 <= target <= -200 or -805 <= target < db:
                await self.put(self.zone, "Volume/Lvl", target)
        else:
            return db, mute
        return await self.control("read", require_airplay)





class ReceiverRemote:
    def __init__(self, host, zone):
        if zone not in (MAIN, SECOND):
            raise ValueError("Unknown zone")
        self.device = Yamaha(host, zone)
        self.inputs = {}

    async def command(self, action, value=""):
        avr = self.device
        z = avr.zone
        if action == "inputs":
            tree = await asyncio.to_thread(avr.post, z, "<Input><Input_Sel_Item>GetParam</Input_Sel_Item></Input>", "GET")
            self.inputs = {n.findtext("Param"): n.findtext("Title") or n.findtext("Src_Name") or n.findtext("Param")
                           for n in tree.findall(z+"/Input/Input_Sel_Item/*")
                           if n.findtext("Param") and "W" in n.findtext("RW", "")}
            return dict(inputs=self.inputs)
        if action == "source":
            if value not in self.inputs:
                raise ValueError("Select an available source")
            await avr.put(z, "Input/Input_Sel", value)
        elif action in ("On", "Standby"):
            await avr.put(z, "Power_Control/Power", action)
        elif action in ("up", "down", "mute"):
            await avr.control(action, require_airplay=False)
        elif action != "read":
            raise ValueError("Unknown receiver control")
        state = await avr.status(z)
        level = state.find("Volume/Lvl")
        db = None
        if level is not None and level.findtext("Unit") == "dB" and level.findtext("Exp") == "1":
            db = int(level.findtext("Val"))
        return dict(power=state.findtext("Power_Control/Power"), mute=state.findtext("Volume/Mute"),
                    level=db, source=state.findtext("Input/Input_Sel_Item_Info/Title") or state.findtext("Input/Input_Sel"))

    async def close(self):
        pass


