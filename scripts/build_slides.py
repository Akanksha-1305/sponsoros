"""Render slides/slides.html to the 3-slide PDF with Chromium (Playwright).
Usage: python3 scripts/build_slides.py [--url https://your-app.vercel.app]
Needs: pip install playwright pypdf && playwright install chromium. Inter TTFs are bundled in slides/fonts/.
Do not add font-variant-numeric or tnum: Chromium then drops digits from the PDF text layer."""
import argparse, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("--url", default="https://claude.ai/artifact/DoHzsuh9KGXbiHKboMWByk")
ap.add_argument("--name", default="Akanksha")
a = ap.parse_args()
html = (root/"slides/slides.html").read_text().replace("__LIVE_URL__", a.url)
tmp = root/"slides/_render.html"; tmp.write_text(html)
out = root/f"slides/RISA_Growth_APM_Sponsorship_{a.name}.pdf"
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width":1280,"height":720})
    pg.goto(tmp.as_uri()); pg.wait_for_timeout(500)
    # layout guard: fail loudly if any slide's content overflows its page
    bad = pg.evaluate("""() => [...document.querySelectorAll('.slide')].map((s,i)=>{
        const f=s.querySelector('.foot').getBoundingClientRect(), b=s.querySelector('.body');
        const over=[...b.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().bottom>f.top+1 && e.children.length===0).length;
        return {slide:i+1, bodyOverflow:b.scrollHeight-b.clientHeight, past_footer:over}; }).filter(x=>x.bodyOverflow>1||x.past_footer)""")
    if bad: print("LAYOUT OVERFLOW:", bad)
    pg.pdf(path=str(out), width="13.333in", height="7.5in", print_background=True, prefer_css_page_size=True)
    b.close()
tmp.unlink(); print(out)
# text-layer guard: numbers must be extractable (for search, screen readers and automated review) and the link clickable
try:
    from pypdf import PdfReader
    r = PdfReader(str(out)); t = "".join(pg.extract_text() for pg in r.pages)
    odd = sum(1 for c in t if 0xE000 <= ord(c) <= 0xF8FF or c == "\u02ee")
    links = [a.get_object().get("/A", {}).get("/URI") for pg in r.pages for a in (pg.get("/Annots") or [])]
    print("TEXT LAYER:", "ok" if not odd else f"{odd} unmapped glyphs", "| links:", links or "none")
except ImportError:
    print("pip install pypdf to check the PDF text layer")
