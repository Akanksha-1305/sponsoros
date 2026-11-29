"""Inline data + JS into one self-contained index.html (works on claude.ai, Vercel, GitHub Pages or file://)."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
shell = (root/"src/shell.html").read_text()
data = json.dumps(json.loads((root/"data/source.json").read_text()), separators=(",",":")).replace("<","\\u003c")
for k,f in [("/*__SOURCE_DATA__*/",None),("/*__ENGINE__*/","engine.js"),("/*__UI__*/","ui.js"),("/*__AI__*/","ai.js")]:
    shell = shell.replace(k, data if f is None else (root/"src"/f).read_text().replace("</script","<\\/script"))
shell = shell.replace("<title>SponsorOS · Sponsorship growth center</title>","<title>SponsorOS – sponsorship growth center</title>")
(root/"index.html").write_text(shell)
print("index.html", len(shell)//1024, "KB")
