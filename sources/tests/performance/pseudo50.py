import asyncio, time
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); ctx = await b.new_context(accept_downloads=True); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        await pg.goto(APP); await pg.wait_for_timeout(300)
        await pg.set_input_files('.mode input[data-m="analyse"]', "p50000.csv"); await pg.wait_for_selector(".dlg .btn.pri", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(1500)
        await pg.evaluate("""(() => { const t = P.tables[P.cible]; const noms = ['MARTIN','BERNARD','DUBOIS','THOMAS','ROBERT','RICHARD','PETIT','DURAND','LEROY','MOREAU']; t.rows.forEach((r, i) => { r.Nom = noms[i % 10] + i; r.Commentaire = i % 50 ? r.Commentaire : 'vu par ' + noms[i % 10] + i; }); t.cols.push('Nom'); ensureDico(); go('pseudo'); })()""")
        await pg.wait_for_timeout(500)
        t = time.time(); await pg.click("#ps-go")
        for _ in range(1500):
            if await pg.evaluate("document.querySelectorAll('.dlg').length"): break
            await pg.wait_for_timeout(100)
        T0 = time.time() - t; txt = await pg.inner_text(".dlg"); print("contrôle des identifiants résiduels (s) :", round(T0, 2), "|", txt[:160].replace("\n", " "))
        t = time.time()
        async with pg.expect_download(timeout=300000) as dl: await pg.click(".dlg .btn >> text=Exporter quand même")
        d = await dl.value; T1 = time.time() - t; await pg.wait_for_timeout(1000)
        print("pseudonymisation 50 000 lignes (s) :", round(T1, 2), "| modale résiduelle :", await pg.evaluate("document.querySelectorAll('.dlg').length"))
        print(errs or "aucune erreur JS"); await b.close()
asyncio.run(main())
