"""Temps et mémoire pour 10 000, 100 000 et 500 000 lignes × 25 colonnes (CSV synthétique) : chargement, Tableau 1, Explorateur,
classeur complet. Échoue si un chargement échoue ou si 500 000 lignes dépassent 90 s (audit P-01, 11/12/2026).
Usage : python3 volumes.py [DatAR.html] [tailles…]"""
import asyncio, pathlib, sys, time, numpy as np, pandas as pd
from playwright.async_api import async_playwright
APP = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").resolve().as_uri(); SIZES = [int(x) for x in sys.argv[2:]] or [10000, 100000, 500000]; FAIL = []
def make(n):
    f = str(pathlib.Path(__import__("tempfile").gettempdir()) / f"datar_perf_{n}.csv")
    if pathlib.Path(f).exists(): return f
    r = np.random.default_rng(n); d = {"id": [f"S{i}" for i in range(n)], "groupe": r.choice(["A", "B", "C"], n), "sexe": r.choice(["H", "F"], n),
         "age": np.round(60 + 15 * r.standard_normal(n)), "deces": r.integers(0, 2, n), "date_adm": pd.Timestamp("2022-01-01") + pd.to_timedelta(r.integers(0, 900, n), "D")}
    for j in range(19): d[f"bio{j}"] = np.round(r.lognormal(1, 0.5, n), 2)
    pd.DataFrame(d).to_csv(f, sep=";", index=False); return f
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox", "--enable-precise-memory-info", "--js-flags=--expose-gc"])
        for n in SIZES:
            f = make(n); pg = await b.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:150])); pg.on("crash", lambda: errs.append("CRASH"))
            await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#disc-ok")
            t = time.time(); await pg.set_input_files('.mode input[data-m="analyse"]', f)
            try:
                await pg.wait_for_selector(".dlg .btn.pri", timeout=600000)
                while await pg.locator(".dlg .btn.pri").count(): await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(300)
                await pg.wait_for_function("P.loaded && P.tables[P.cible] && P.tables[P.cible].rows.length > 0", timeout=600000)
            except Exception as e: print("ÉCHEC", n, "chargement", str(e)[:120], errs); FAIL.append(n); await pg.close(); continue
            tl = time.time() - t; (FAIL.append(n), print("ÉCHEC chargement trop long")) if n >= 500000 and tl > 90 else None; mem = await pg.evaluate("performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null")
            # réactivité : délai d'une tâche planifiée pendant le Tableau 1
            t = time.time(); r = await pg.evaluate("""() => { const d = defaultSpec('desc'); const sp = { ...d, vars: ['age', 'sexe', 'deces', 'bio0', 'bio1', 'bio2', 'bio3'], group: 'groupe' }; const t0 = performance.now(); const R = runAnalysis(sp); return [Math.round(performance.now() - t0), R.error || 'ok']; }""")
            t2 = time.time(); await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(200); te = time.time() - t2
            t3 = time.time(); r3 = await pg.evaluate("""async () => { const t0 = performance.now(); try { const wb = buildWorkbook(); const bl = wbBlob(wb); return [Math.round(performance.now() - t0), Math.round(bl.size / 1e6)]; } catch (e) { return 'EXC ' + e.message; } }""")
            mem2 = await pg.evaluate("performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null")
            print(f"{n:>7} lignes : chargement {tl:.1f} s ; mémoire JS {mem} Mo ; Tableau 1 {r} ms ; Explorateur {te:.1f} s ; classeur complet {r3} (ms, Mo) ; mémoire après {mem2} Mo ; erreurs {errs[:3]}")
            await pg.close()
        await b.close()
asyncio.run(main()); sys.exit(1 if FAIL else 0)
