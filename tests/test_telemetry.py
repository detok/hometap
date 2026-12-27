import unittest
from unittest.mock import patch
from telemetry import Telemetry, parse_neighbors

class TelemetryTests(unittest.IsolatedAsyncioTestCase):
    def test_neighbor_filter(self):
        net=[dict(network="192.168.1.0/24")]
        text="  192.168.1.5  10-22-33-44-55-66 dynamic\n  192.168.1.255 ff-ff-ff-ff-ff-ff static\n  8.8.8.8  10-22-33-44-55-66 dynamic"
        self.assertEqual(list(parse_neighbors(text,net)),["192.168.1.5"])
    async def test_scope_restriction(self):
        t=Telemetry()
        with patch("telemetry.local_networks",return_value=[dict(ip="192.168.1.4",scan="192.168.1.0/24")]):
            for bad in ("8.8.8.0/24","192.168.2.0/24","192.168.1.0/16"):
                with self.assertRaises(ValueError):
                    await t.start(bad)
    async def test_cache(self):
        t=Telemetry()
        with patch.object(t,"collect",return_value={"cpu":{}}) as collect:
            self.assertEqual(await t.system(),await t.system())
            collect.assert_called_once()
