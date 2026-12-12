"""Pack moteurs : vérification puis exécution hors ligne, dans le cadre isolé, de scripts R et Python générés par DatAR.

Toute requête réseau est refusée pendant le test (seuls file:, blob: et data: passent). Vérifie aussi :
  - qu'un pack altéré (un octet changé) est refusé ;
  - que le cadre des moteurs est isolé (accès à son document refusé depuis DatAR).
Usage : python3 test_pack_moteurs.py DatAR.html DatAR-moteurs.zip   (DatAR.html construit avec le manifeste de ce pack)
Utilisé par le workflow de publication (audit S-03, 11/12/2026)."""
import asyncio, pathlib, sys, tempfile, zipfile
from playwright.async_api import async_playwright
APP = pathlib.Path(sys.argv[1]).resolve().as_uri(); PACK = str(pathlib.Path(sys.argv[2]).resolve()); RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {str(detail)[:400]}" if detail and not cond else ""), flush=True)
def altered():
    out = pathlib.Path(tempfile.mkdtemp()) / "pack_altere.zip"
    with zipfile.ZipFile(PACK) as zi, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zo:
        for it in zi.infolist():
            b = zi.read(it.filename)
            if it.filename == "pyodide/pyodide-lock.json": b = b.replace(b'"', b"'", 1)
            zo.writestr(it, b)
    return str(out)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"]); ctx = await b.new_context(); net = []
        async def block(route):
            u = route.request.url
            if u.startswith(("file:", "data:", "blob:")): await route.continue_()
            else: net.append(u[:120]); await route.abort()
        await ctx.route("**/*", block); pg = await ctx.new_page()
        await pg.goto(APP); await pg.wait_for_timeout(400); await pg.click("#disc-ok"); await pg.click("#pj-demo"); await pg.wait_for_timeout(1500)
        while await pg.locator(".ov .dlg").count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        await pg.evaluate("() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'tpk'; document.body.appendChild(i); }")
        await pg.set_input_files("#tpk", altered())
        r = await pg.evaluate("async () => { try { await packLoad(document.querySelector('#tpk').files[0]); return 'accepté'; } catch (e) { return e.message; } }")
        ok("Pack altéré refusé (empreinte d'un fichier différente de la référence intégrée)", "refusé" in r or "rejected" in r, r)
        await pg.set_input_files("#tpk", PACK)
        r = await pg.evaluate("async () => { try { const inf = await packLoad(document.querySelector('#tpk').files[0]); return inf.n; } catch (e) { return 'ERR ' + e.message; } }")
        ok("Pack conforme accepté (chaque fichier vérifié)", isinstance(r, int) and r > 50, r)
        bytes_js = "const wb = buildWorkbook(); const bytes = new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })); const fn = slug(projName()) + '_complet.xlsx';"
        py = await asyncio.wait_for(pg.evaluate("async () => { " + bytes_js + " return await engRun('py', 'import pandas as pd, statsmodels.api as sm\\nx = pd.read_excel(' + JSON.stringify(fn) + ', sheet_name=0)\\nprint(\"LIGNES\", x.shape[0])\\nprint(\"SM\", sm.__version__)', bytes, fn, [], () => {}); }"), 600)
        ok("Python hors ligne : lecture du classeur (openpyxl) et statsmodels", "LIGNES 160" in py["out"] and "SM " in py["out"], py)
        rcode = "library(readxl)\nlibrary(survival)\nx <- read_excel(FN, sheet = 1)\ncat('LIGNES', nrow(x), '\\n')\ncat('SURV', as.character(packageVersion('survival')), '\\n')"
        rr = await asyncio.wait_for(pg.evaluate("async (c) => { " + bytes_js + " return await engRun('R', c.replace('FN', JSON.stringify(fn)), bytes, fn, runRPkgs(c), () => {}); }", rcode), 900)
        ok("R hors ligne : paquets readxl et survival installés depuis le pack, lecture du classeur", "LIGNES 160" in rr["out"] and "SURV" in rr["out"], rr)
        acc = await pg.evaluate("(() => { try { return ENG.frame.contentWindow.document ? 'accessible' : '?'; } catch (e) { return 'isolé'; } })()")
        ok("Cadre des moteurs isolé de DatAR (document inaccessible)", acc == "isolé", acc)
        ok("Aucune requête réseau pendant le test", not net, net[:5])
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} contrôles réussis"); return 0 if all(RES) else 1
sys.exit(asyncio.run(main()))
