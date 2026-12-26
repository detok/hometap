import unittest
from unittest.mock import patch, AsyncMock
from types import SimpleNamespace as Box
import tempfile
from pathlib import Path
from aiohttp.test_utils import TestClient,TestServer
import app
from devices import Denon, Receiver, Television, Lights, ThinQ, Problem, laundry_rows, smart_card


class HomeTests(unittest.IsolatedAsyncioTestCase):
    async def test_yamaha(self):
        avr=Receiver(dict(host="192.168.1.8",name="Room",zone2=True),None)
        for z in avr.zones.values():
            z.inputs={"HDMI1":"Xbox"}
            z.command=AsyncMock(return_value=dict(power="On",level=-375,mute="Off",source="AirPlay"))
        rows=await avr.read()
        self.assertEqual(rows[1]["db"],-37.5)
        await avr.act("Zone_2","quieter",None)
        avr.zones["Zone_2"].command.assert_awaited_with("down",None)
        self.assertEqual(avr.zones["Main_Zone"].command.await_count,1)

    async def test_denon(self):
        avr=Denon(dict(name="Receiver"),None)
        avr.exchange=AsyncMock(return_value={"ZM":"ON","SI":"TV","MV":"455","MU":"OFF"})
        row=(await avr.read())[0]
        self.assertEqual(row["db"],-34.5)
        await avr.act("main","mute",None)
        avr.exchange.assert_awaited_with(["MUON"])

    async def test_tv(self):
        driver=Television(dict(name="TV",host="192.168.1.10"),None)
        driver.tv=Box(is_connected=lambda:True, button=AsyncMock(),tv_state=Box(
            volume=16,muted=False,apps={"a":{"title":"Player"}},current_app_id="a",
            inputs={"one":{"id":"HDMI1","label":"Receiver"}}))
        row=(await driver.read())[0]
        self.assertEqual(row["state"],"Player")
        self.assertEqual(row["sources"],{"HDMI1":"Receiver"})
        await driver.act("tv","buttons","ENTER")
        driver.tv.button.assert_awaited_with("ENTER")

    async def test_hue(self):
        lamp=Box(id="1",metadata=Box(name="Light"),on=Box(on=True),dimming=Box(brightness=60),color=None)
        ctrl=Box(items=[lamp],get_device=lambda i:None,set_brightness=AsyncMock())
        driver=Lights({},None)
        driver.bridge=Box(lights=ctrl)
        self.assertNotIn("color",(await driver.read())[0]["controls"])
        await driver.act("1","brightness",50)
        ctrl.set_brightness.assert_awaited_with("1",50)

    async def test_light_rooms(self):
        lamps=[Box(id=i,on=Box(on=False),dimming=None,color=None) for i in ("a","b","c")]
        rooms={"dev-a":Box(id="r1",metadata=Box(name="Bathroom")),"dev-b":Box(id="r2",metadata=Box(name="Studio"))}
        driver=Lights({},None)
        driver.bridge=Box(lights=Box(items=lamps,get_device=lambda i:Box(id="dev-"+i,metadata=Box(name="Lamp"))),
                          devices=Box(get_room=rooms.get))
        rows=await driver.read()
        self.assertEqual([(r["uid"],r["room"],r["roomId"]) for r in rows],
                         [("a","Bathroom","r1"),("b","Studio","r2"),("c",None,None)])
        rooms["dev-a"]=rooms["dev-b"]
        self.assertEqual((await driver.read())[0]["room"],"Studio")

    async def test_laundry(self):
        dev=dict(deviceId="A",deviceInfo=dict(deviceType="DEVICE_WASHER",alias="LG"))
        state=dict(location=dict(locationName="MAIN"),timer=dict(remainHour=1,remainMinute=8),
                   runState=dict(currentState="RINSING"),remoteControlEnable=dict(remoteControlEnabled=False))
        profile=dict(property=[dict(location=state["location"],operation=dict(
            washerOperationMode=dict(mode=["w"],value=dict(w=["START","PAUSE"]))))])
        row=laundry_rows(dev,[state],profile)[0]
        self.assertEqual((row["minutes"],row["controls"]),(68,[]))
        driver=ThinQ(dict(secret="test",country="US"),None)
        driver.api=Box(async_get_device_list=AsyncMock(return_value=[dev]),
            async_get_device_profile=AsyncMock(return_value=profile),
            async_get_device_status=AsyncMock(return_value=[state]),async_post_device_control=AsyncMock())
        with self.assertRaises(Problem):
            await driver.act("A|MAIN","start",None)
        state["remoteControlEnable"]["remoteControlEnabled"]=True
        await driver.act("A|MAIN","pause",None)
        driver.api.async_post_device_control.assert_awaited_with("A",{"location":{"locationName":"MAIN"},"operation":{"washerOperationMode":"PAUSE"}})
        self.assertTrue(app.completed("DRYING","END"))
        self.assertFalse(app.completed("PAUSE","END"))

    def test_smartthings(self):
        row,cmd=smart_card("t","tv","Screen",{"switch":{"switch":{"value":"on"}},"audioVolume":{"volume":{"value":21}}})
        self.assertIn("off",row["controls"])
        self.assertEqual(cmd["louder"],("audioVolume","volumeUp"))
        self.assertNotIn("mute",cmd)

    async def test_api(self):
        with tempfile.TemporaryDirectory() as path, patch.object(app,"STORE",Path(path)/"data"):
            app.store({"x":{"secret":"example"}})
            self.assertEqual(app.load()["x"]["secret"],"example")
            app.store({})
            async with TestClient(TestServer(app.make_app())) as c:
                headers={"Host":"127.0.0.1:8765","X-HomeTap":"1"}
                self.assertEqual((await c.get("/api",headers=headers)).status,200)
                self.assertEqual((await c.get("/api")).status,403)
                self.assertEqual((await c.post("/api",headers={**headers,"Origin":"https://example.org"},json={})).status,403)
                r=await c.post("/api",headers=headers,json=dict(op="connect",name="TV",kind="webos",host="8.8.8.8"))
                self.assertEqual(r.status,400)
                with patch.object(ThinQ,"read",AsyncMock(return_value=[dict(uid="demo",name="LG",controls=[])])):
                    r=await c.post("/api",headers=headers,json=dict(op="connect",name="LG",kind="thinq",secret="not-public"))
                    self.assertEqual(r.status,200)
                    self.assertNotIn("not-public",await r.text())
                    k=next(iter(await r.json()))
                    r=await c.post("/api",headers=headers,json=dict(op="remove",id=k))
                    self.assertEqual(await r.json(),{})
