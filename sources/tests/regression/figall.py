import asyncio
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if _os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200])); pg.on("console", lambda m: m.type == "error" and errs.append(m.text[:200]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        # chaque type de figure ET de tableau, vide (défaut) puis proposé, rendu par l'interface
        r = await pg.evaluate("""(async () => { go('figures'); const out = [];
          for (const ft of Object.keys(FIGS)) { for (const s of [defaultFig(ft), { ...defaultFig(ft), opts: { ...defaultFig(ft).opts, hmode: 'sir' } }]) { FG.spec = s; renderFigures(); await new Promise(r => setTimeout(r, 220)); } }
          go('tables'); for (const t of Object.keys(ANALYSES)) { AN.spec = defaultSpec(t); renderTables(); await new Promise(r => setTimeout(r, 160)); out.push(t + ':' + (document.querySelector('#an-out').textContent.slice(0, 40))); }
          return out; })()""")
        print("\n".join(r)); print("\n".join(errs) or "aucune erreur JS (figures et tableaux vides)"); await b.close()
asyncio.run(main())
