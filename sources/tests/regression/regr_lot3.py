"""Lot 3 (méthodes avancées) : régressions pondérées avec effets fixes et erreurs groupées (§ 2.4), score de propension à issue ordinale ;
valeurs de l'application comparées à statsmodels, puis scripts R et Python générés exécutés et comparés à l'application.
Jeu synthétique : fixture_winratio_synthetique.csv (aucune donnée patient)."""
import asyncio, pathlib, os, json, base64, subprocess, re, tempfile, warnings
import numpy as np, pandas as pd, statsmodels.api as sm, statsmodels.formula.api as smf
from playwright.async_api import async_playwright
warnings.filterwarnings("ignore")
HERE = pathlib.Path(__file__).resolve().parent; FX = HERE / "fixtures_tests"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
def num(s): return float(str(s).replace("−", "-").replace(",", ".").replace(" ", "").replace(" ", ""))
D0 = pd.read_csv(FX / "fixture_winratio_synthetique.csv", sep=";")
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        csv = (FX / "fixture_winratio_synthetique.csv").read_text(encoding="utf-8")
        await pg.evaluate("c => { window._ld = loadFiles([new File([c], 'cohorte_synth.csv', { type: 'text/csv' })], true); }", csv)
        await pg.wait_for_selector("#ck", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(400)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
        await pg.evaluate("(() => { afterLoad(); const d = c => dico(P.cible, c); d('groupe').Nature = 'binaire'; d('deces_j1j3').Nature = 'binaire'; d('centre').Nature = 'nominale'; d('mrs_sortie').Nature = 'ordinale'; ['auc', 'poids_iptw', 'pao2', 'creatinine', 'glasgow'].forEach(c => d(c).Nature = 'continue'); })()")
        # ---------- § 2.4 : régressions pondérées, effets fixes du centre, erreurs groupées par centre ----------
        specs = [("lin", "{ ...defaultSpec('reg'), outcome: 'auc', vars: ['groupe'], opts: { family: 'linear', wvar: 'poids_iptw', fe: 'centre', se: 'cluster', clvar: 'centre' } }"),
                 ("log", "{ ...defaultSpec('logit'), group: 'deces_j1j3', vars: ['groupe'], opts: { event: '1.0', wvar: 'poids_iptw', fe: 'centre', se: 'cluster', clvar: 'centre' } }"),
                 ("hc1", "{ ...defaultSpec('reg'), outcome: 'auc', vars: ['groupe', 'pao2'], opts: { family: 'linear', wvar: 'poids_iptw', se: 'HC1' } }")]
        out = await pg.evaluate("(() => { const L = [" + ", ".join(f"['{k}', {v}]" for k, v in specs) + "]; return L.map(([k, sp]) => { const R = runAnalysis(sp); return { k, err: R.error || null, w: R.wmodel, warn: R.warnings, notes: R.notes, R: scriptFor([{ ...sp, kind: 'table', id: 't' + k, title: k }], 'R'), py: scriptFor([{ ...sp, kind: 'table', id: 't' + k, title: k }], 'py') }; }); })()")
        res = await pg.evaluate("(() => { const wb = buildWorkbook(); return XLSX.write(wb, { bookType: 'xlsx', type: 'base64', compression: true }); })()")
        by = {o["k"]: o for o in out}
        ok("Modèles pondérés calculés sans erreur (linéaire, logistique, HC1)", all(not o["err"] and o["w"] for o in out), str([(o["k"], o["err"]) for o in out]))
        d = D0.dropna(subset=["auc", "poids_iptw"]); ref = by["lin"]["w"]["feRef"]
        m = smf.wls(f"auc ~ groupe + C(centre, Treatment(reference='{ref}'))", data=d, weights=d.poids_iptw).fit(cov_type="cluster", cov_kwds={"groups": pd.factorize(d.centre)[0]})
        c = by["lin"]["w"]["coefs"][0]; ok("Linéaire pondérée, effets fixes du centre, ES groupées par centre : β et ES identiques à statsmodels WLS (1e-6 ; 1e-4)", abs(c["b"] - m.params["groupe"]) < 1e-6 * max(1, abs(m.params["groupe"])) and abs(c["se"] / m.bse["groupe"] - 1) < 1e-4, f'{c["b"]} {c["se"]} vs {m.params["groupe"]} {m.bse["groupe"]}')
        ok("Nombre de grappes affiché et avertissement si G < 20", by["lin"]["w"]["G"] == 6 and any("grappes" in x for x in by["lin"]["warn"]), str(by["lin"]["warn"]))
        dl = D0.dropna(subset=["deces_j1j3", "poids_iptw"])
        g = smf.glm(f"deces_j1j3 ~ groupe + C(centre, Treatment(reference='{by['log']['w']['feRef']}'))", data=dl, family=sm.families.Binomial(), var_weights=dl.poids_iptw).fit(cov_type="cluster", cov_kwds={"groups": pd.factorize(dl.centre)[0]})
        c = by["log"]["w"]["coefs"][0]; ok("Logistique pondérée, effets fixes, ES groupées : log(OR) et ES identiques à statsmodels GLM (1e-6 ; 1e-4)", abs(c["b"] - g.params["groupe"]) < 1e-6 * max(1, abs(g.params["groupe"])) and abs(c["se"] / g.bse["groupe"] - 1) < 1e-4, f'{c["b"]} {c["se"]} vs {g.params["groupe"]} {g.bse["groupe"]}')
        dh = D0.dropna(subset=["auc", "poids_iptw", "pao2"]); h = smf.wls("auc ~ groupe + pao2", data=dh, weights=dh.poids_iptw).fit(cov_type="HC1")
        c = by["hc1"]["w"]["coefs"]; ok("Linéaire pondérée, ES HC1 identiques à statsmodels", abs(c[0]["se"] / h.bse["groupe"] - 1) < 1e-4 and abs(c[1]["se"] / h.bse["pao2"] - 1) < 1e-4, str([c[0]["se"], h.bse["groupe"]]))
        # ---------- score de propension, issue ordinale (mRS) : effet de l'application ----------
        PS = "{ ...defaultSpec('ps'), group: 'groupe', vars: ['glasgow', 'pao2', 'creatinine'], outcome: 'mrs_sortie', opts: { ...defaultSpec('ps').opts, method: 'iptw', otreat: 'ord', trunc: '1' } }"
        o2 = await pg.evaluate(f"(() => {{ const sp = {PS}; const R = runAnalysis(sp); return {{ err: R.error || null, e: R.effect, warn: R.warnings, R: scriptFor([{{ ...sp, kind: 'table', id: 'tps', title: 'ps' }}], 'R'), py: scriptFor([{{ ...sp, kind: 'table', id: 'tps', title: 'ps' }}], 'py') }}; }})()")
        ok("Score de propension, issue ordinale (mRS 0–6) : OR commun calculé", not o2["err"] and o2["e"] and o2["e"].get("ordinal"), str([o2["err"], o2["warn"]])[:300])
        # ---------- § 2.3 : DMS multi-modalités (Yang et Dalton), Tableau 1 pondéré, troncature, poids, cas complets ----------
        r = await pg.evaluate("(() => { const R = runAnalysis({ ...defaultSpec('desc'), vars: ['centre', 'pao2'], group: 'groupe', opts: { smd: true, showP: true } }); const W = runAnalysis({ ...defaultSpec('desc'), vars: ['centre', 'pao2', 'deces_j1j3'], group: 'groupe', opts: { wvar: 'poids_iptw' } }); return [R.rows.find(x => /centre/.test(x.c[0]) && x.bold).c.slice(-1)[0], W.cols, W.rows.map(x => x.c), W.notes.join(' ')]; })()")
        def yd(d, w=None):
            w = np.ones(len(d)) if w is None else w; lv = sorted(d.centre.unique()); P = {}
            for g in (1, 0):
                m = d.groupe == g; P[g] = np.array([w[m & (d.centre == l)].sum() / w[m].sum() for l in lv])
            u = (P[1] - P[0])[1:]; S_ = lambda p: (np.diag(p[1:]) - np.outer(p[1:], p[1:])); return float(np.sqrt(u @ np.linalg.solve((S_(P[1]) + S_(P[0])) / 2, u)))
        ref_u = yd(D0); dw = D0.dropna(subset=["poids_iptw"]); ref_w = yd(dw.reset_index(drop=True), dw.poids_iptw.values)
        ok("DMS d'une variable à 6 modalités (centre) : méthode de Yang et Dalton (comme tableone), identique au calcul de référence (M-A21)", abs(num(r[0]) - ref_u) < 0.006, f"{r[0]} vs {ref_u:.4f}")
        wrow = [x for x in r[2] if x[0].startswith("centre")][0]
        ok("Tableau 1 pondéré : colonnes pondérées, DMS pondérée multi-modalités, p de régression pondérée HC0 (§ 2.3)", "DMS pondérée" in " ".join(r[1]) and abs(num(wrow[-2]) - ref_w) < 6e-4 and "HC0" in r[3], f"{wrow} vs {ref_w:.4f}")
        dpao = dw.dropna(subset=["pao2"]); mw = lambda g: np.average(dpao.pao2[dpao.groupe == g], weights=dpao.poids_iptw[dpao.groupe == g])
        prow = [x for x in r[2] if x[0].startswith("pao2")][0]
        ok("Tableau 1 pondéré : moyenne pondérée de PaO2 par groupe identique à numpy", abs(num(prow[2].split(" ±")[0]) - mw(0)) < 0.06 and abs(num(prow[3].split(" ±")[0]) - mw(1)) < 0.06, f"{prow[2:4]} vs {mw(0):.2f} {mw(1):.2f}")
        PS2 = "{ ...defaultSpec('ps'), group: 'groupe', vars: ['glasgow', 'pao2', 'creatinine'], outcome: 'auc', opts: { ...defaultSpec('ps').opts, method: 'iptw', trmode: 'fixe', trfix: '3', psexcl: 'centre' } }"
        r = await pg.evaluate(f"(() => {{ const R = runAnalysis({PS2}); const V = R._psvals; return [Math.max(...V.w), R.notes.join(' '), R.checks.rows.map(x => x[0]).join(' | ')]; }})()")
        ok("Troncature par seuil fixe (poids ≤ 3), distribution des poids (P1, P5, P95, P99), variable exclue du score signalée (§ 2.3)", r[0] <= 3 + 1e-12 and "plafonnés à 3" in r[1] and "P95" in r[2] and "volontairement exclu" in r[1], str([r[0], r[2][:200]]))
        D1 = D0.copy(); 
        r = await pg.evaluate(f"(() => {{ const t = P.tables[P.cible]; const i = t.rows.findIndex(x => x.pao2 !== null); const old = t.rows[i].pao2; t.rows[i].pao2 = null; const a = runAnalysis({{ ...{PS2}, opts: {{ ...defaultSpec('ps').opts, method: 'iptw' }} }}); const b = runAnalysis({{ ...{PS2}, opts: {{ ...defaultSpec('ps').opts, method: 'iptw', psmiss: 'indicator' }} }}); t.rows[i].pao2 = old; return [a.nUsed, b.nUsed, a.notes.join(' '), b.notes.join(' ')]; }})()")
        ok("Facteurs manquants : cas complets (n exclus affiché) ou méthode de l'indicateur (§ 2.3)", r[1] == r[0] + 1 and "exclue(s) du score" in r[2] and "méthode de l'indicateur" in r[3], str(r[:2]))
        # ---------- § 2.5 : régression ordinale à odds proportionnels ----------
        from statsmodels.miscmodels.ordinal_model import OrderedModel
        await pg.evaluate("(() => { const t = P.tables[P.cible]; t.rows.forEach((x, i) => { if (/^0\\d$/.test(String(x.mrs_sortie))) setCell(P.cible, i, 'mrs_sortie', String(+x.mrs_sortie), 'test', 'zéro initial'); }); })()")   # standardisation (« 06 » → 6), comme proposée par l'application
        o4 = await pg.evaluate("(() => { const a = { ...defaultSpec('reg'), outcome: 'mrs_sortie', vars: ['groupe', 'glasgow'], opts: { family: 'ordinal' } }; const b = { ...defaultSpec('reg'), outcome: 'mrs_sortie', vars: ['groupe', 'glasgow'], opts: { family: 'ordinal', wvar: 'poids_iptw', se: 'cluster', clvar: 'centre' } }; const Ra = runAnalysis(a), Rb = runAnalysis(b); return { xlsx: XLSX.write(buildWorkbook(), { bookType: 'xlsx', type: 'base64', compression: true }), a: Ra.ordinal, b: Rb.ordinal, err: [Ra.error, Rb.error], notes: Rb.notes.join(' '), rows: Rb.rows.map(x => x.c), R: scriptFor([{ ...b, kind: 'table', id: 'tor', title: 'or' }], 'R'), py: scriptFor([{ ...b, kind: 'table', id: 'tor', title: 'or' }], 'py') }; })()")
        dd = D0.copy(); dd["mrs_sortie"] = pd.to_numeric(dd.mrs_sortie.astype(str).str.lstrip("0").replace("", "0"), errors="coerce")
        lvls = sorted(dd.mrs_sortie.dropna().unique()); yy = dd.mrs_sortie.map({v: k for k, v in enumerate(lvls)})
        om = OrderedModel(yy.values, dd[["groupe", "glasgow"]].values.astype(float), distr="logit").fit(method="bfgs", disp=0, maxiter=5000, gtol=1e-10)
        ok("Régression ordinale (mRS) non pondérée : coefficients et ES du modèle identiques à statsmodels OrderedModel (1e-4) (§ 2.5)", not o4["err"][0] and np.max(np.abs(np.array(o4["a"]["beta"]) - om.params[:2]) / np.abs(om.params[:2])) < 1e-4 and np.max(np.abs(np.array(o4["a"]["se"]) - om.bse[:2]) / om.bse[:2]) < 1e-3, str([o4["err"], o4["a"] and o4["a"]["beta"], list(om.params[:2])]))
        ok("Régression ordinale pondérée à ES groupées par centre ; test de Brant global et par variable", not o4["err"][1] and o4["b"]["G"] == 6 and "Test de Brant global" in o4["notes"] and len(o4["rows"][0]) == 4, str(o4["err"]))
        # ---------- § 2.9 : comparaisons jour par jour ----------
        o5 = await pg.evaluate("(() => { const t = P.tables[P.cible]; let sd = 3; const rnd = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; }; ['lac_J1', 'lac_J2', 'lac_J3', 'lac_J5'].forEach((c, k) => { t.rows.forEach(r => { r[c] = rnd() < 0.1 ? null : Math.round((2 + k * 0.3 + (+r.groupe) * 0.4 * k + 3 * rnd()) * 10) / 10; }); t.cols.push(c); }); ensureDico(); const sp = { ...defaultSpec('daily'), group: 'groupe', vars: ['lac_J1', 'lac_J2', 'lac_J3', 'lac_J5'] }; const R = runAnalysis(sp); return { err: R.error || null, d: R.daily, np: (R.plots || []).length, data: t.rows.map(r => [r.groupe, r.lac_J1, r.lac_J2, r.lac_J3, r.lac_J5]), R: scriptFor([{ ...sp, kind: 'table', id: 'tdy', title: 'dy' }], 'R'), py: scriptFor([{ ...sp, kind: 'table', id: 'tdy', title: 'dy' }], 'py') }; })()")
        from scipy import stats as st_; from statsmodels.stats.multitest import multipletests
        dd5 = pd.DataFrame(o5["data"], columns=["g", "J1", "J2", "J3", "J5"]).apply(pd.to_numeric, errors="coerce"); pr = []
        for c in ["J1", "J2", "J3", "J5"]: a5_ = dd5[c][dd5.g == 0].dropna(); b5_ = dd5[c][dd5.g == 1].dropna(); pr.append(st_.mannwhitneyu(a5_, b5_, alternative="two-sided").pvalue)
        ph = multipletests(pr, method="holm")[1]; rec = o5["d"][0]["recs"] if o5["d"] else []
        ok("Comparaisons jour par jour (lac_J1 … J5) : p de Mann-Whitney et p corrigés par Holm identiques à scipy/statsmodels ; figure moyenne ± ESM (§ 2.9)", not o5["err"] and len(rec) == 4 and max(abs(r["p"] - p0) for r, p0 in zip(rec, pr)) < 1e-6 and max(abs(r["padj"] - p0) for r, p0 in zip(rec, ph)) < 1e-6 and o5["np"] == 1, str([o5["err"], [r["p"] for r in rec], pr]))
        # ---------- § 2.1 : win ratio pondéré, stratifié, non classables exclus, bootstrap en grappes ----------
        ATT = json.load(open(FX / "fixture_attendus.json"))
        WR = "{ ...defaultSpec('winratio'), group: 'groupe', opts: { ...defaultSpec('winratio').opts, trt: '1', comps: [{ kind: 'tte', v: 'deces_j1j3', t: 'jour_deces', level: '1.0', term: true }, { kind: 'num', v: 'auc', hb: false }], wvar: 'poids_iptw', strata: 'centre', ci: 'bootcl', B: 2000, seed: 7, support: true } }"
        o3 = await pg.evaluate(f"(() => {{ const sp = {WR}; const R = runAnalysis(sp); return {{ err: R.error || null, wr: R.wr, notes: R.notes.join(' '), rows: R.rows.map(x => x.c[0] + ' | ' + x.c[1]), warn: R.warnings, R: scriptFor([{{ ...sp, kind: 'table', id: 'twr', title: 'wr' }}], 'R'), py: scriptFor([{{ ...sp, kind: 'table', id: 'twr', title: 'wr' }}], 'py') }}; }})()")
        W = o3["wr"] or {}; E = ATT["pondere_stratifie"]
        ok("Win ratio pondéré par IPTW et stratifié sur le centre = 1,2913 (fixture_attendus.json, 1e-4) ; victoires et défaites en masses (§ 2.1)", not o3["err"] and abs(W.get("wr", 0) - E["win_ratio"]) < 1e-4 and abs(W["W"] - E["victoires"]) < 1e-3 and abs(W["L"] - E["defaites"]) < 1e-3, str([o3["err"], W.get("wr")]))
        ok("Strates non informatives E et F affichées ; 53 patients non classables exclus (cochée par défaut)", sorted(x["s"] for x in W.get("non", [])) == ATT["centres_sans_paire"] and W["excl"]["t"] + W["excl"]["c"] == ATT["n_non_classables"] and "E (" in o3["notes"], str([W.get("non"), W.get("excl")]))
        ok("Win ratio non stratifié aux mêmes poids (0,7468) affiché : la confusion par le centre est visible", "Sans stratification (mêmes poids) : win ratio 0,75" in o3["notes"] and "confusion" in o3["notes"], o3["notes"][-400:])
        ok("Bootstrap en grappes : IC percentile, graine et réplicats affichés ; ANCOVA de rang et composantes seules en analyses de soutien", W.get("wrLo", 9) < W["wr"] < W.get("wrHi", 0) and "graine 7" in o3["notes"] and any("ANCOVA de rang" in x for x in o3["rows"]) and any("Composante 2 seule" in x for x in o3["rows"]), str([W.get("wrLo"), W.get("wrHi")]))
        # ---------- § 2.2 : jeux imputés réutilisables, combinaison par Rubin ----------
        r = await pg.evaluate("(() => { const t = P.tables[P.cible]; window._pao = t.rows.map(x => x.pao2); t.rows.forEach((x, i) => { if (i % 9 === 0) x.pao2 = null; }); const imp = miGenerate(P.cible, ['pao2', 'creatinine'], ['pao2', 'creatinine', 'glasgow', 'groupe', 'centre'], { m: 8, seed: 11, maxit: 5 }); const sp = { ...defaultSpec('reg'), outcome: 'auc', vars: ['groupe', 'pao2'], opts: { family: 'linear', wvar: 'poids_iptw', se: 'HC0', useMI: true } }; const R = runAnalysis(sp);"
          + " const sets = Array.from({ length: 8 }, (_, k) => miWith(k, () => P.tables[P.cible].rows.map(x => [x.id, x.auc, x.groupe, x.pao2, x.poids_iptw]))); const wb = buildWorkbook(); return { err: R.error || null, pool: R.miPool, rows: R.rows.map(x => x.c), notes: R.notes.join(' '), sets, sheet: XLSX.utils.sheet_to_json(wb.Sheets['_IMPUTATIONS']).length, nmiss: t.rows.filter(x => x.pao2 === null).length + t.rows.filter(x => x.creatinine === null).length }; })()"); await pg.evaluate("P.tables[P.cible].rows.forEach((x, i) => { x.pao2 = window._pao[i]; })")
        ok("Jeux imputés générés (M = 8, graine affichée) et gardés dans le classeur (_IMPUTATIONS, format long id, m, variable, valeur) (§ 2.2)", not r["err"] and r["sheet"] == 8 * r["nmiss"], str([r["err"], r["sheet"], r["nmiss"]]))
        est, var = [], []
        for st in r["sets"]:
            dd = pd.DataFrame(st, columns=["id", "auc", "groupe", "pao2", "w"]).drop(columns="id").apply(pd.to_numeric, errors="coerce").dropna()
            m = smf.wls("auc ~ groupe + pao2", data=dd, weights=dd.w).fit(cov_type="HC0"); est.append(m.params["groupe"]); var.append(m.bse["groupe"] ** 2); dfc = m.nobs - 3
        M_ = len(est); qb = np.mean(est); ub = np.mean(var); bb = np.var(est, ddof=1); tt = ub + (1 + 1 / M_) * bb; lam = (1 + 1 / M_) * bb / tt; dfb = (dfc + 1) / (dfc + 3) * dfc * (1 - lam); df = dfb if lam == 0 else ((M_ - 1) / lam ** 2) * dfb / ((M_ - 1) / lam ** 2 + dfb)
        P0 = r["pool"][0] if r["pool"] else {}
        ok("Régression pondérée combinée sur les jeux imputés : estimation, erreur-type et ddl de Barnard-Rubin identiques à un calcul de référence (statsmodels + règles de Rubin)", P0 and abs(P0["b"] - qb) < 1e-6 * max(1, abs(qb)) and abs(P0["se"] / np.sqrt(tt) - 1) < 1e-4 and abs(P0["df"] / df - 1) < 1e-4, str([P0.get("b"), qb, P0.get("se"), np.sqrt(tt), P0.get("df"), df]))
        ok("Fraction d'information manquante et ddl affichés", "Fraction d'information manquante" in " ".join(r["rows"][0]) or len(r["rows"][0]) == 5 and "Rubin" in r["notes"], str(r["rows"][:2]))
        # ---------- scripts R et Python ----------
        tmp = pathlib.Path(tempfile.mkdtemp()); fname = re.search(r'fichier <- "([^"]+)"', out[0]["R"]).group(1); (tmp / fname).write_bytes(base64.b64decode(res))
        bad = []
        for k, o in [(o["k"], o) for o in out] + [("ps", o2), ("wr", o3), ("ord", o4)]:
            wd = tmp
            if k == "ord": wd = pathlib.Path(tempfile.mkdtemp()); (wd / fname).write_bytes(base64.b64decode(o["xlsx"]))   # classeur après standardisation
            for lang, cmd in (("R", "Rscript"), ("py", "python3")):
                f = wd / f"s_{k}.{'R' if lang == 'R' else 'py'}"; f.write_text(o[lang]); pr = subprocess.run([cmd, f.name], cwd=wd, capture_output=True, text=True, timeout=300); txt = pr.stdout + pr.stderr
                if k == "ord":
                    mm = re.search(r"groupe[^\n\[]*?\s([\d,\.]+)\s+\[([\d,\.]+) ; ([\d,\.]+)\]", txt); b0, s0 = o4["b"]["beta"][0], o4["b"]["se"][0]
                    good = mm and abs(num(mm.group(1)) - np.exp(b0)) < 0.006 and abs(num(mm.group(2)) - np.exp(b0 - 1.959964 * s0)) < 0.006 and abs(num(mm.group(3)) - np.exp(b0 + 1.959964 * s0)) < 0.006
                elif k == "wr":
                    mm = re.search(r"Win ratio : ([\d,\.]+) \[ ?([\d,\.]+) ?; ?([\d,\.]+) ?\]", txt); W = o3["wr"]
                    good = mm and abs(num(mm.group(1)) - W["wr"]) < 1e-4 and abs(num(mm.group(2)) - W["wrLo"]) < 0.05 and abs(num(mm.group(3)) - W["wrHi"]) < 0.05
                elif k == "ps":
                    mm = re.search(r"Rapport de cotes commun \(odds proportionnels\) : ([\d,\.]+) \[ ?([\d,\.]+) ?; ?([\d,\.]+) ?\]", txt); e = o2["e"]
                    good = mm and abs(num(mm.group(1)) - e["or"]) < 0.006 and abs(num(mm.group(2)) - e["orLo"]) < 0.006 and abs(num(mm.group(3)) - e["orHi"]) < 0.006
                else:
                    c = by[k]["w"]["coefs"][0]; lin = by[k]["w"]["fam"] == "gaussian"
                    mm = re.search(r"groupe[^\n\[]*?\s([−\-\d,\.]+)\s+\[([−\-\d,\.]+) ; ([−\-\d,\.]+)\]\s+([\d,\.]+)", txt)
                    good = mm and abs(num(mm.group(4)) - c["se"]) < 6e-5 and abs(num(mm.group(1)) - (c["b"] if lin else c["exp"])) < 0.006 * max(1, abs(c["b"] if lin else c["exp"]))
                if not good: bad.append((k, lang, txt[-600:], (o3["wr"]["wrLo"], o3["wr"]["wrHi"]) if k == "wr" else ""))
        ok("Scripts R et Python générés : mêmes estimations, IC et erreurs-types que l'application (modèles pondérés, score de propension ordinal)", not bad, str(bad)[:2500])
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
