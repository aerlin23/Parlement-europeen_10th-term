#!/usr/bin/env python3
"""Version de test du Vademecum, dans un dossier séparé de la version en ligne.

  python scripts/version_test.py creer 420     copie la version en ligne dans preview-v420/
  python scripts/version_test.py sceller       à lancer après chaque modification de la version de test
  python scripts/version_test.py promouvoir    recopie la version de test validée à la racine

On modifie uniquement preview-vN/ ; la version en ligne ne change qu'avec « promouvoir ».
Portraits et PDF ne sont pas dupliqués : la version de test lit ceux de la racine.
"""
import hashlib
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEXT = {".html", ".js", ".css", ".json", ".webmanifest", ".svg"}
IGNORED = {"monthly-sync-report.json"}
SHARED = re.compile(r"(['\"])\./((?:photos|thumbs)/|cavaliers/(?!index\.json))")
SHARED_BACK = re.compile(r"(['\"])\.\./((?:photos|thumbs)/|cavaliers/)")
BLOCK = re.compile(r"<!--test-->.*?<!--/test-->", re.S)
CACHE = re.compile(r"(cachePrefix\+)'[^']+'")
VERSION = re.compile(r"const VERSION='pe-pwa-v(\d+)'")
NOINDEX = '<!--test--><meta name="robots" content="noindex"><!--/test-->'
BANNER = ('<!--test--><div role="status" style="position:sticky;top:0;z-index:2000;background:#ffdf77;'
          'color:#352600;padding:8px 14px;text-align:center;font:700 13px/1.45 system-ui,sans-serif">'
          'VERSION DE TEST v{n} · <a href="{root}" style="color:#352600">Version en ligne</a></div>'
          '<style media="print">body>[role=status]:first-child{{display:none!important}}</style><!--/test-->')


def app_files(base):
    """Fichiers de l'application, sans portraits, PDF, archives ni outils."""
    files = [p for p in base.iterdir() if p.is_file() and p.name not in IGNORED
             and p.suffix in TEXT | {".png"} and not p.name.startswith("playwright.config")]
    for folder in ("assets", "css", "js"):
        files += [p for p in (base / folder).rglob("*") if p.is_file() and p.suffix != ".md"]
    files.append(base / "cavaliers" / "index.json")
    return sorted(p.relative_to(base) for p in files)


def to_test(name, text, number):
    if name.endswith((".js", ".html")):
        text = SHARED.sub(r"\1../\2", text)
    if name.endswith(".html"):
        text = re.sub(r"<html[^>]*>\s*(<head>)?", lambda m: m[0] + NOINDEX, text, count=1)
        text = re.sub(r"<body[^>]*>", lambda m: m[0] + BANNER.format(n=number, root="../"), text, count=1)
    if name == "sw.js":
        text = VERSION.sub(f"const VERSION='pe-pwa-v{number}'", text, count=1)
    if name == "manifest.webmanifest":
        text = text.replace('name": "Vademecum PE"', 'name": "TEST Vademecum PE"')
    return text


def to_live(name, text):
    if name.endswith((".js", ".html")):
        text = SHARED_BACK.sub(r"\1./\2", text)
    if name.endswith(".html"):
        text = BLOCK.sub("", text)
    if name == "manifest.webmanifest":
        text = text.replace("TEST Vademecum PE", "Vademecum PE")
    return text


def copy(source, target, transform):
    for path in app_files(source):
        destination = target / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        if path.suffix in TEXT:
            text = (source / path).read_bytes().decode("utf-8")
            destination.write_bytes(transform(path.as_posix(), text).encode("utf-8"))
        else:
            shutil.copyfile(source / path, destination)


def seal(folder):
    """Change la clé du cache quand un fichier change, pour que le téléphone voie la mise à jour."""
    worker = folder / "sw.js"
    neutral = CACHE.sub(r"\1'test'", worker.read_text(encoding="utf-8"))
    digest = hashlib.sha256(neutral.encode())
    for path in app_files(folder):
        if path.name != "sw.js":
            digest.update(path.as_posix().encode() + (folder / path).read_bytes())
    worker.write_text(CACHE.sub(rf"\1'{digest.hexdigest()[:12]}'", neutral), encoding="utf-8")


def current():
    found = sorted(ROOT.glob("preview-v*/sw.js"))
    if len(found) != 1:
        raise SystemExit(f"Une seule version de test attendue, {len(found)} trouvée(s)")
    return found[0].parent


def main(args):
    if len(args) == 2 and args[0] == "creer" and args[1].isdigit():
        if any(ROOT.glob("preview-v*")):
            raise SystemExit("Une version de test existe déjà : la promouvoir ou la supprimer d'abord")
        folder = ROOT / f"preview-v{args[1]}"
        copy(ROOT, folder, lambda name, text: to_test(name, text, args[1]))
        seal(folder)
    elif args == ["sceller"]:
        seal(current())
    elif args == ["promouvoir"]:
        copy(current(), ROOT, to_live)
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
