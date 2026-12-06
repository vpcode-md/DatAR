"""Moteur de DatAR exécuté dans le navigateur (Chromium sans interface, via Playwright) sur les jeux NIST StRD.
Ouvre dist/DatAR.html, injecte les données et appelle les fonctions du moteur utilisées par l'application :
S.mean, S.sd (statistiques descriptives), S.anova (ANOVA à un facteur), M.ols (régression linéaire)."""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
H = pathlib.Path(__file__).resolve().parent
APP = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else H.parents[1] / "dist" / "DatAR.html").resolve().as_uri()
D = json.loads((H / "strd.json").read_text())
JS = r"""(D) => { const out = {}; const lls = { Norris: 1, Pontius: 2, NoInt1: 1, NoInt2: 1, Filip: 10, Longley: 0, Wampler1: 5, Wampler2: 5, Wampler3: 5, Wampler4: 5, Wampler5: 5 };
  for (const [k, d] of Object.entries(D)) { try {
    if (d.kind === "univ") out[k] = { mean: S.mean(d.y), sd: S.sd(d.y), r1: S.acf1 ? S.acf1(d.y) : null };
    else if (d.kind === "anova") { const G = new Map(); d.g.forEach((g, i) => { if (!G.has(g)) G.set(g, []); G.get(g).push(d.y[i]); }); const a = S.anova([...G.values()]); out[k] = { F: a.F, df_b: a.df1, df_w: a.df2, ss_b: a.ssb ?? null, ss_w: a.ssw ?? null, ms_b: a.msb ?? null, ms_w: a.msw ?? null, r2: a.r2 ?? null, resid_sd: a.sigma ?? null }; }
    else { const noint = /^NoInt/.test(k); let X; if (k === "Longley") X = d.X.map(r => [1, ...r]); else { const deg = lls[k]; X = d.X.map(r => { const x = r[0]; const row = noint ? [] : [1]; for (let p = 1; p <= deg; p++) row.push(x ** p); return row; }); }
      const f = M.ols(d.y, X, X[0].map((_, j) => "b" + j)); if (f.error) { out[k] = { error: String(f.error) }; continue; }
      const co = f.coefs || []; out[k] = { beta: co.map(c => c.b ?? c.est ?? c.coef ?? null), se: co.map(c => c.se ?? null), resid_sd: f.sigma, r2: f.r2, F: f.F, _keys: co[0] ? Object.keys(co[0]) : [] }; }
  } catch (e) { out[k] = { error: String(e && e.message || e) }; } } return out; }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"]); pg = await b.new_page()
        await pg.goto(APP); await pg.wait_for_timeout(500)
        ua = await pg.evaluate("navigator.userAgent")
        r = await pg.evaluate(JS, D); await b.close()
    (H / "res_datar.json").write_text(json.dumps({"engine": "DatAR (moteur JavaScript, " + ua.split(") ")[-1] + ")", "app": APP.split("/")[-1], "res": r}, indent=1))
    print(json.dumps({k: v for k, v in list(r.items())[:2]}), r.get("Longley"))
asyncio.run(main())
