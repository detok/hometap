import io
import tempfile
import unittest
import zipfile
from pathlib import Path
from ui_updates import Interface, REQUIRED, make_bundle
from release_plan import ui_only

class InterfaceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.web=self.root/"web"
        self.web.mkdir()
        for n in REQUIRED:
            (self.web/n).write_text(n)
        (self.web/"index.html").write_text('<script src="/app.js"></script><link href="/style.css">')
        self.store=self.root/"store"

    def test_install_and_pin(self):
        ui=Interface(self.web,self.store,"0.2.12")
        self.assertEqual(ui.revision,12)
        self.assertIn('/ui/12/app.js',ui.index())
        (self.web/"app.js").write_text("new")
        ui.install(make_bundle(self.web,"0.2.12",13),13)
        self.assertEqual(ui.revision,13)
        self.assertIn('/ui/13/app.js',ui.index())
        self.assertEqual(ui.asset("app.js",13).read_text(),"new")
        self.assertEqual(Interface(self.web,self.store,"0.2.12").revision,13)
        self.assertEqual(Interface(self.web,self.store,"0.2.14").revision,14)
        self.assertIsNone(ui.asset("../app.py"))
        self.assertIsNone(ui.asset("app.js",999))
        ui.asset("app.js",13).write_text("corrupted")
        self.assertEqual(Interface(self.web,self.store,"0.2.12").revision,12)

    def test_reject_incompatible_and_unsafe(self):
        ui=Interface(self.web,self.store,"0.2.12")
        with self.assertRaises(ValueError):
            ui.install(make_bundle(self.web,"0.2.13",14),14)
        data=io.BytesIO()
        with zipfile.ZipFile(data,"w") as z:
            z.writestr("../bad.py","bad")
            z.writestr("manifest.json","{}")
        with self.assertRaises(ValueError):
            ui.install(data.getvalue(),14)
        self.assertEqual(ui.revision,12)

    def test_classify(self):
        self.assertTrue(ui_only(["web/command.css","web/images/new.svg","tests/command_smoke.cjs"]))
        self.assertFalse(ui_only(["web/app.js","devices.py"]))
        self.assertFalse(ui_only(["web/home.ico"]))
        self.assertFalse(ui_only([".github/workflows/windows.yml"]))
        self.assertFalse(ui_only([]))
