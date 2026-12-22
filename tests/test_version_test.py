"""La version de test doit pouvoir revenir à la racine sans rien altérer."""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("version_test", ROOT / "scripts" / "version_test.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


class TestVersion(unittest.TestCase):
    def test_round_trip_keeps_live_files(self):
        for path in tool.app_files(ROOT):
            if path.suffix not in tool.TEXT or path.name == "sw.js":
                continue
            with self.subTest(file=str(path)):
                text = (ROOT / path).read_bytes().decode("utf-8")
                name = path.as_posix()
                self.assertEqual(tool.to_live(name, tool.to_test(name, text, "999")), text)

    def test_test_pages_are_marked(self):
        for folder in ROOT.glob("preview-v*"):
            number = folder.name.removeprefix("preview-v")
            for page in folder.glob("*.html"):
                html = page.read_text(encoding="utf-8")
                self.assertIn(f"VERSION DE TEST v{number}", html, page)
                self.assertIn('content="noindex"', html, page)

    def test_shared_media_come_from_live_site(self):
        for folder in ROOT.glob("preview-v*"):
            self.assertFalse((folder / "photos").exists())
            self.assertIn("'../photos/'", (folder / "directory.js").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
