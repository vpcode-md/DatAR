"""Couverture des modules de DatAR par les tests d'interface (Chromium), module par module (audit B-06) : part du code de chaque module exécutée au moins une fois (comme l'onglet Coverage de Chrome).

Lance les scripts de la série « interface » (ou ceux donnés) avec la couverture précise de V8 (protocole CDP de Chromium),
sans modifier les scripts : chaque page ouverte par Playwright est suivie, et sa couverture relevée avant sa fermeture.
Les fonctions sont rattachées à leur module grâce aux repères « /* ==== nom ==== */ » que build.py insère dans DatAR.html.
Usage : python3 tests/couverture_interface.py [script.py …] [--seuil 50]
Résultat : tableau par module ; détail dans tests/couverture_interface.json (non versionné)."""
import json, os, pathlib, re, subprocess, sys, tempfile
HERE = pathlib.Path(__file__).resolve().parent
HOOK = r'''
import asyncio, json, os, pathlib, re
from playwright.async_api import _generated as G
OUT = os.environ["DATAR_COV_OUT"]; _seen = {}
async def _start(page):
    try:
        s = await page.context.new_cdp_session(page); await s.send("Debugger.enable"); await s.send("Profiler.enable")
        await s.send("Profiler.startPreciseCoverage", {"callCount": False, "detailed": False}); _seen[id(page)] = s
    except Exception: pass
async def _take(page):
    s = _seen.pop(id(page), None)
    if not s: return
    try:
        res = (await s.send("Profiler.takePreciseCoverage"))["result"]
        for sc in res:
            if not sc["url"].endswith("DatAR.html"): continue
            src = (await s.send("Debugger.getScriptSource", {"scriptId": sc["scriptId"]}))["scriptSource"]
            marks = [(m.start(), m.group(1)) for m in re.finditer(r"/\* ==== ([\w.-]+\.js) ==== \*/", src)]
            if not marks: continue
            rgs = [r for fn in sc["functions"] for r in fn["ranges"]]; rgs.sort(key=lambda r: -(r["endOffset"] - r["startOffset"]))
            paint = bytearray(len(src))
            for r in rgs: paint[r["startOffset"]:r["endOffset"]] = (b"\x01" if r["count"] > 0 else b"\x00") * (r["endOffset"] - r["startOffset"])
            bounds = marks + [(len(src), None)]; out = {}
            for (a, name), (b, _) in zip(bounds, bounds[1:]):
                seg = paint[a:b]; cov = []; k = 0; L = len(seg)
                while k < L:
                    if seg[k]:
                        e = k
                        while e < L and seg[e]: e += 1
                        cov.append([k, e]); k = e
                    else: k += 1
                out[name] = {"n": b - a, "cov": cov}
            pth = pathlib.Path(OUT); old = json.loads(pth.read_text()) if pth.exists() else {}
            for name, d in out.items():
                o = old.get(name, {"n": d["n"], "cov": []}); iv = sorted(o["cov"] + d["cov"]); mg = []
                for x in iv:
                    if mg and x[0] <= mg[-1][1]: mg[-1][1] = max(mg[-1][1], x[1])
                    else: mg.append(list(x))
                old[name] = {"n": d["n"], "cov": mg}
            pth.write_text(json.dumps(old))
    except Exception: pass
for cls in (G.Browser, G.BrowserContext):
    orig = cls.new_page
    async def new_page(self, *a, __o=orig, **k):
        pg = await __o(self, *a, **k); await _start(pg); return pg
    cls.new_page = new_page
_close = G.Page.close
async def _pclose(self, *a, **k):
    await _take(self); return await _close(self, *a, **k)
G.Page.close = _pclose
for cls in (G.Browser, G.BrowserContext):
    oc = cls.close
    async def close(self, *a, __o=oc, **k):
        pages = self.pages if hasattr(self, "pages") else [p for c in self.contexts for p in c.pages]
        for pg in list(pages): await _take(pg)
        return await __o(self, *a, **k)
    cls.close = close
'''
def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]; seuil = float(sys.argv[sys.argv.index("--seuil") + 1]) if "--seuil" in sys.argv else None
    sys.path.insert(0, str(HERE)); from run_ci import SUITES
    scripts = args or SUITES["interface"] + SUITES["interface-r"]
    tmp = pathlib.Path(tempfile.mkdtemp()); (tmp / "_cov_hook.py").write_text(HOOK); out = HERE / "couverture_interface.json"
    if out.exists(): out.unlink()
    for s in scripts:
        p = HERE / s; print("…", s, flush=True)
        subprocess.run([sys.executable, "-c", f"import sys; sys.path.insert(0, {str(tmp)!r}); import _cov_hook, runpy; sys.argv = [{p.name!r}]; runpy.run_path({p.name!r}, run_name='__main__')"],
                       cwd=p.parent, env={**os.environ, "DATAR_COV_OUT": str(out)}, capture_output=True, timeout=1800)
    data = json.loads(out.read_text()) if out.exists() else {}
    per = {m: [d["n"], sum(b - a for a, b in d["cov"])] for m, d in data.items() if m != "01_i18n.js"}
    print(f"\n{'module':24s} {'octets':>9s} {'exécutés':>9s} {'part':>6s}"); bad = []
    for m in sorted(per):
        n, x = per[m]; pc = 100 * x / n; print(f"{m:24s} {n:9d} {x:9d} {pc:5.0f} %")
        if seuil is not None and pc < seuil: bad.append(m)
    tot_n = sum(v[0] for v in per.values()); tot_x = sum(v[1] for v in per.values())
    if tot_n: print(f"{'ensemble':24s} {tot_n:9d} {tot_x:9d} {100 * tot_x / tot_n:5.0f} %")
    if bad: print("sous le seuil :", ", ".join(bad))
    return 1 if bad else 0
if __name__ == "__main__": sys.exit(main())
