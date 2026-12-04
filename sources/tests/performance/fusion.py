import asyncio, time
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(300)
        t = time.time(); await pg.set_input_files('.mode input[data-m="fusion"]', ["fA.csv", "fB.csv", "fB_corresp.csv", "fC.csv"]); await pg.wait_for_selector(".dlg input[name=mda-m]", timeout=120000); await pg.check(".dlg input[name=mda-m][value=fab]"); await pg.click(".dlg .dlg-f button.pri"); await pg.wait_for_selector(".dlg #fw-ref", timeout=120000); print("lecture 4 fichiers (s):", round(time.time() - t, 2))
        print("référence proposée :", await pg.eval_on_selector("#fw-ref", "e => e.value"))
        # base B : correspondance via fB_corresp (IPP -> ID_etude)
        await pg.evaluate("""() => { const tr = [...document.querySelectorAll('tr[data-t]')].find(t => t.dataset.t === 'fB'); const m = tr.querySelector('.fw-m'); m.value = 'fB_corresp'; m.dispatchEvent(new Event('change')); tr.querySelector('.fw-mf').value = 'IPP'; tr.querySelector('.fw-mt').value = 'ID_etude';
          const tc = [...document.querySelectorAll('tr[data-t]')].find(t => t.dataset.t === 'fB_corresp'); tc.querySelector('.fw-k').value = ''; }""")
        t = time.time(); await pg.click(".dlg .btn.pri"); await pg.wait_for_selector(".dlg table.data", timeout=300000); print("appariement 3 bases × 50 000 (s):", round(time.time() - t, 2))
        print(await pg.evaluate("JSON.stringify(P.fusionReport.map(x => x.ignored ? x.n + ' ignorée' : `${x.n}: ${x.found}/${x.rows} appariées, ${x.nOrph} orphelins, réf. retrouvés ${x.refHit}/${x.refN}`))"))
        t = time.time(); n = await pg.evaluate("getData(P.cible).rows.length"); print("base fusionnée :", n, "lignes en", round(time.time() - t, 2), "s")
        print(errs or "aucune erreur JS"); await b.close()
asyncio.run(main())
