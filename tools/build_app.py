"""Builds the app: merges the data files and copies src/app. Usage: build_app.py [out folder]"""
import json, pathlib, shutil, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent / "art")); sys.dont_write_bytecode = True
import draw
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "docs"
out.mkdir(parents=True, exist_ok=True)
data = {name: json.loads((root / "data/v2" / f"{name}.json").read_text()) for name in "terms rules archetypes sigils creatures items".split()}
data["rules"] = data["rules"]["chapters"]
(out / "data.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
src = root / "src/app"
for f in src.iterdir():
    if f.suffix in (".js", ".css", ".png"): shutil.copy(f, out / f.name)
shutil.copytree(src / "fonts", out / "fonts", dirs_exist_ok=True)
(out / "index.html").write_text((src / "index.html").read_text().replace("<!--SYMBOLS-->", (src / "symbols.svg").read_text().replace("<!--ART-->", draw.symbols())))
print("Built", out)
(out / ".nojekyll").touch()
(out / "404.html").write_text('<!doctype html><html lang="en"><meta charset="utf-8"><title>Page moved · Frigid</title><body style="font:20px/1.5 sans-serif;padding:3rem"><h1>This page moved</h1><p><a href="/frigid/">Go to Frigid</a>.</p>')
