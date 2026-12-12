import asyncio
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if _os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(); msgs = []
        pg.on("console", lambda m: msgs.append(m.type + " " + m.text[:200])); pg.on("pageerror", lambda e: msgs.append("PAGEERROR " + str(e)[:200]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        for v in ["projet","controle","candidats","explorer","dico","noncoll","saisie","pseudo","tables","figures","explo","def","exports","aide"]:
            await pg.evaluate(f"go('{v}')"); await pg.wait_for_timeout(250)
        # toutes les figures
        n = await pg.evaluate("""(async () => { let k = 0; for (const ft of Object.keys(FIGS)) { const s = { ...defaultFig(ft) }; const pr = figProposals().find(x => x.ftype === ft); FG.spec = pr ? JSON.parse(JSON.stringify(pr)) : s; renderFigures(); await new Promise(r => setTimeout(r, 200)); k++; } return k; })()""")
        await pg.evaluate("(async () => { const { url } = await figImage(figProposals()[0], 'png'); return url.length; })()")
        await pg.click("#v-controle") if False else None
        bad = [m for m in msgs if "Content Security Policy" in m or "PAGEERROR" in m or m.startswith("error")]
        print("figures rendues :", n); print("\n".join(bad) or "aucune violation CSP ni erreur")
        await b.close()
asyncio.run(main())
