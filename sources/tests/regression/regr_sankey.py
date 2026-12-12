"""§ 2.10 Diagramme alluvial standardisé (Sankey) : variable ordinale à 2 ou 3 temps, masses pondérées, standardisation directe sur le centre.
Masses de l'application comparées à un calcul pandas indépendant, figure construite, scripts R et Python exécutés et comparés.
Jeu synthétique : fixture_winratio_synthetique.csv + mRS avant et à J90 simulés dans le test (aucune donnée patient)."""
import asyncio, pathlib, os, json, base64, subprocess, re, tempfile, warnings
import numpy as np, pandas as pd
from playwright.async_api import async_playwright
warnings.filterwarnings("ignore")
HERE = pathlib.Path(__file__).resolve().parent; FX = HERE / "fixtures_tests"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        csv = (FX / "fixture_winratio_synthetique.csv").read_text(encoding="utf-8")
        await pg.evaluate("c => { window._ld = loadFiles([new File([c], 'cohorte_synth.csv', { type: 'text/csv' })], true); }", csv)
        await pg.wait_for_selector("#ck", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(400)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
        await pg.evaluate("""(() => { afterLoad(); const t = P.tables[P.cible]; let sd = 11; const rnd = () => { sd = (sd * 48271) % 2147483647; return sd / 2147483647; };
          t.rows.forEach(r => { const m = +r.mrs_sortie; r.mrs_avant = String(Math.max(0, Math.min(6, m - 1 - Math.floor(3 * rnd())))); r.mrs_j90 = rnd() < 0.08 ? null : String(Math.max(0, Math.min(6, m + Math.floor(3 * rnd()) - 1))); }); t.cols.push('mrs_avant', 'mrs_j90');
          const d = c => dico(P.cible, c); ensureDico(); d('groupe').Nature = 'binaire'; d('centre').Nature = 'nominale'; ['mrs_avant', 'mrs_sortie', 'mrs_j90'].forEach(c => d(c).Nature = 'ordinale'); d('poids_iptw').Nature = 'continue'; })()""")
        o = await pg.evaluate("""(() => { const f = o => ({ ...defaultFig('alluvial'), vars: ['mrs_avant', 'mrs_sortie', 'mrs_j90'], group: 'groupe', title: 'mrs', opts: { ...defaultFig('alluvial').opts, amode: 'sankey', ...o } });
          const out = {}; for (const [k, sp] of [['brut', f({})], ['w', f({ wvar: 'poids_iptw' })], ['std', f({ wvar: 'poids_iptw', stdBy: 'centre' })]]) { const data = getData(P.cible); const SK = sankeyMasses(data, data.rows, sp); const F = buildFigure(sp);
            out[k] = { groups: SK.groups.map(g => ({ g: g.g, n: g.n, times: g.times.map(t => t.map(x => [x.l, x.pct])), links: g.links.map(L => L.map(x => [x.a, x.b, x.pct])) })), lv: SK.lv, info: SK.info, types: (F.data || F.traces || F.tr || []).map(t => t.type), notes: F.notes || [], err: F.error || null,
              R: scriptFor([{ ...sp, id: 'f' + k }], 'R'), py: scriptFor([{ ...sp, id: 'f' + k }], 'py') }; }
          out.rows = P.tables[P.cible].rows.map(r => ({ id: r.id, g: String(r.groupe), c: r.centre, w: +r.poids_iptw, a: r.mrs_avant, s: String(r.mrs_sortie), j: r.mrs_j90 }));
          out.xlsx = XLSX.write(buildWorkbook(), { bookType: 'xlsx', type: 'base64', compression: true }); return out; })()""")
        d = pd.DataFrame(o["rows"]); d["j"] = d.j.fillna("(non renseigné)"); MISS = "(non renseigné)"
        def ref(w, std):
            x = d.copy(); x["m"] = x.w if w else 1.0
            if std:
                okS = x.groupby("c").g.nunique(); x = x[x.c.isin(okS[okS == 2].index)].copy(); W = x.m.sum(); Ws = x.groupby("c").m.sum() / W; Wg = x.groupby("g").m.sum(); Wgs = x.groupby(["g", "c"]).m.sum()
                x["m"] = x.m * x.c.map(Ws).values / (Wgs.reindex(list(zip(x.g, x.c))).values / x.g.map(Wg).values)
            x["m"] = 100 * x.m / x.groupby("g").m.transform("sum"); return x
        bad = []
        for k, w, std in (("brut", False, False), ("w", True, False), ("std", True, True)):
            x = ref(w, std)
            for G in o[k]["groups"]:
                xs = x[x.g == G["g"]]
                for t, col in enumerate(["a", "s", "j"]):
                    for l, pct in G["times"][t]:
                        r = xs.loc[xs[col] == l, "m"].sum()
                        if abs(r - pct) > 1e-9: bad.append((k, G["g"], col, l, pct, r))
                for t, (c1, c2) in enumerate([("a", "s"), ("s", "j")]):
                    for a, bb, pct in G["links"][t]:
                        r = xs.loc[(xs[c1] == a) & (xs[c2] == bb), "m"].sum()
                        if abs(r - pct) > 1e-9: bad.append((k, "lien", a, bb, pct, r))
        ok("Masses (% par groupe et par temps) et flux identiques à un calcul pandas indépendant : brutes, pondérées, standardisées sur le centre (1e-9)", not bad, str(bad[:4]))
        L0 = o["brut"]["lv"][:-1]; ok("Catégories dans l'ordre numérique (0 … 6, codes « 06 » non encore standardisés compris) puis « non renseigné »", [float(x) for x in L0] == sorted(float(x) for x in L0) and o["brut"]["lv"][-1] == MISS, str(o["brut"]["lv"]))
        ok("Figure : un diagramme Sankey par groupe, note de standardisation", o["std"]["types"].count("sankey") == 2 and any("standardisées sur" in n for n in o["std"]["notes"]), str((o["std"]["types"], o["std"]["notes"][:2])))
        ok("Standardisation : seules les strates contenant les deux groupes sont gardées", o["std"]["info"]["strata"] == int((d.groupby("c").g.nunique() == 2).sum()), str(o["std"]["info"]))
        wd = pathlib.Path(tempfile.mkdtemp()); fname = re.search(r'fichier <- "([^"]+)"', o["std"]["R"]).group(1); (wd / fname).write_bytes(base64.b64decode(o["xlsx"])); badS = []
        for k in ("w", "std"):
            want = [f"{G['g']} | mrs_j90 | " + " ; ".join(f"{l} : {('%.1f' % round(pct + 1e-12, 1)).replace('.', ',')} %" for l, pct in G["times"][2]) for G in o[k]["groups"]]
            for lang, cmd in (("R", "Rscript"), ("py", "python3")):
                f = wd / f"s_{k}.{'R' if lang == 'R' else 'py'}"; f.write_text(o[k][lang]); pr = subprocess.run([cmd, f.name], cwd=wd, capture_output=True, text=True, timeout=300); txt = pr.stdout + pr.stderr
                miss = [w0 for w0 in want if w0 not in txt]
                if pr.returncode or miss: badS.append((k, lang, miss[:1], txt[-600:]))
        ok("Scripts R (ggalluvial) et Python (plotly) : mêmes pourcentages standardisés que l'application, figure produite", not badS, str(badS)[:2000])
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
