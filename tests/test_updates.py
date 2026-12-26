import unittest
from updates import select

def release(tag):
    names=["HomeTapSetup.exe","HomeTapSetup.exe.sha256"]
    return dict(tag_name=tag,assets=[dict(name=n) for n in names])

class UpdateTests(unittest.TestCase):
    def test_versions(self):
        releases=[release(v) for v in ["v0.2.2","v0.2.11","v0.2.9","v0.2.13/evil","v0.2.12"]]
        releases[-1]["draft"]=True
        self.assertEqual(select(releases,"0.2.3"),"v0.2.11")
        self.assertIsNone(select(releases,"0.2.11"))
        releases[1]["assets"].pop()
        self.assertIsNone(select(releases,"0.2.10"))
