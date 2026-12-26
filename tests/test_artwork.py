import unittest
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
from receiver_artwork import ReceiverArtwork, jpeg_size, valid, NAMES, SIZES

def fixture(w,h):
    return b"\xff\xd8\xff\xc0\x00\x0b\x08"+h.to_bytes(2,"big")+w.to_bytes(2,"big")+b"\x01\x01\x11\x00\xff\xd9"

class ArtworkTests(unittest.TestCase):
    def test_dimensions_and_cache(self):
        self.assertEqual(jpeg_size(fixture(800,625)),(800,625))
        self.assertTrue(valid(fixture(800,625),9))
        self.assertFalse(valid(fixture(1,1),9))
        self.assertFalse(valid(b"<html>",9))
        with tempfile.TemporaryDirectory() as tmp:
            hub=SimpleNamespace(links={"avr":SimpleNamespace(c={"kind":"yamaha","name":"Receiver","host":"192.168.1.2"}),"tv":SimpleNamespace(c={"kind":"webos","name":"TV"})})
            cache=ReceiverArtwork(tmp,hub)
            self.assertEqual([k for k,c in cache.sources()],["avr"])
            self.assertFalse(cache.ready())
            for n,(w,h) in zip(NAMES,SIZES):
                (Path(tmp)/n).write_bytes(fixture(w,h))
            self.assertTrue(cache.ready())
            (Path(tmp)/NAMES[0]).write_bytes(b"bad")
            self.assertFalse(cache.ready())
