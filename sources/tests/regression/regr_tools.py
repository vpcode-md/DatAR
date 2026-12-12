"""Tests de non-régression du 29/11/2026 (après-midi) : exploitation des modèles prédictifs (SHAP, dépendance partielle,
courbe de décision, score à points, nomogramme, calculateur, rapport TRIPOD) et module « Confidentialité API »
(fiche de structure, masquage réversible, restitution des tableaux, textes et statistiques). Rejoués dans Chrome."""
import asyncio, pathlib, os, json, csv, io
from playwright.async_api import async_playwright
APP = (pathlib.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
TMP = pathlib.Path(os.environ.get("TMPDIR", "/tmp")); RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } });"
async def ev(pg, js): return await pg.evaluate("(() => { " + SP + " " + js + " })()")
VARS = "['Age', 'Groupe', 'Lactate', 'Choc_septique', 'Sexe']"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); ctx = await b.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000}); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(250); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        # ---------- 1. SHAP ----------
        r = await ev(pg, f"const R = runAnalysis(sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'glm' }} }})); const Mo = R._model; const X = [[70, 1, 3.5, 1, 0]]; const sh = PT.shapLinear(Mo.LIN.b0, Mo.LIN.beta, X, Mo.mu); const e = Mo.LIN.b0 + Mo.LIN.beta.reduce((s, b, j) => s + b * X[0][j], 0);"
                         "return [Math.abs(sh.vals[0].reduce((a, v) => a + v, sh.base) - e), R.extra[0].rows[0][0], R.plots.map(p => p.name).filter(n => /SHAP/.test(n)).length];")
        ok("SHAP linéaire : la somme des contributions et de la base redonne la prédiction ; choc septique en tête", r[0] < 1e-12 and r[1].startswith("Choc septique") and r[2] == 2, str(r))
        r = await ev(pg, f"return ['rf', 'gb'].map(m => {{ const R = runAnalysis(sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: m }} }})); const Mo = R._model; const X = [[70, 1, 3.5, 1, 0], [55, 0, NaN, 0, 1]]; const S0 = PT.shapTrees(Mo.TREE.m, Mo.TREE.kind, X); const pr = Mo.predictFn(X);"
                         "return Math.max(...X.map((_, i) => Math.abs((m === 'gb' ? 1 / (1 + Math.exp(-S0.vals[i].reduce((a, v) => a + v, S0.base))) : S0.vals[i].reduce((a, v) => a + v, S0.base)) - pr[i]))); });")
        ok("TreeSHAP (forêt, boosting) : additivité exacte, valeur manquante comprise", all(x < 1e-10 for x in r), str(r))
        # ---------- 2. Dépendance partielle, courbe de décision ----------
        r = await ev(pg, f"const R = runAnalysis(sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'glm' }} }})); const D = R.dca; return [R.plots.filter(p => /Dépendance partielle/.test(p.name)).length, D.length, D[9].t, Math.abs(D[0].all - (D[0].tp + D[0].fp) / 138 * 0 - D[0].all), R.extra.find(e => /Bénéfice net/.test(e.title)).rows.length, [...R.tags]];")
        ok("Dépendance partielle (2 prédicteurs continus) et courbe de décision (99 seuils, tableau aux seuils usuels)", r[0] == 2 and r[1] == 99 and abs(r[2] - 0.1) < 1e-12 and r[4] >= 4 and "pred_dca" in r[5] and "pred_pdp" in r[5], str(r))
        r = await ev(pg, "const y = [1, 0, 1, 0, 0, 1, 0, 0], p = [0.9, 0.2, 0.6, 0.4, 0.1, 0.3, 0.05, 0.7]; const d = PT.decisionCurve(y, p, [0.25])[0]; return [d.tp, d.fp, d.nb, d.all];")
        ok("Bénéfice net calculé à la main (seuil 25 % : 3 VP, 2 FP → 0,2917)", r[0] == 3 and r[1] == 2 and abs(r[2] - (3 / 8 - 2 / 8 * (0.25 / 0.75))) < 1e-15 and abs(r[3] - (3 / 8 - 5 / 8 / 3)) < 1e-15, str(r))
        # ---------- 3. Score à points, nomogramme ----------
        r = await ev(pg, f"const R = runAnalysis(sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'glm', ptsMax: 15 }} }})); const PS = R._model.PS; return [PS.terms.map(t => t.cats.map(c => c.pts)), PS.risk.length, R.pointsAuc, R.plots.some(p => /Nomogramme/.test(p.name)), PS.terms.every(t => Math.min(...t.cats.map(c => c.pts)) === 0)];")
        ok("Score à points (Sullivan) : référence à 0 point par variable, table des risques, AUC proche du modèle, nomogramme", r[3] and r[4] and r[1] >= 10 and abs(r[2]["score"] - r[2]["model"]) < 0.05, str(r)[:300])
        r = await ev(pg, "const R = runAnalysis(sp('predict', { outcome: 'Lactate_J3', vars: ['Age', 'Groupe', 'Lactate'], opts: { model: 'glm' } })); return [!!(R._model && R._model.PS), R.plots.some(p => /Nomogramme|décision/.test(p.name)), R.plots.some(p => /SHAP/.test(p.name))];")
        ok("Issue numérique : pas de score à points ni de courbe de décision, SHAP présent", r == [False, False, True], str(r))
        # ---------- 4. Textes, scripts, TRIPOD ----------
        r = await ev(pg, f"const it = {{ ...sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'glm' }} }}), kind: 'table', id: uid('t'), title: 'Modèle' }}; const R = runAnalysis(it); const m = methodsText([it]), res = resultsText([it]); const Rs = scriptFor([it], 'R'), Py = scriptFor([it], 'py'); const md = tripodItems(R, it);"
                         "return [/Shapley/.test(m) && /courbe de décision/.test(m) && /Sullivan/.test(m) && /TRIPOD/.test(m), /score à points garde une AUC/.test(res), ['points_app', 'dca_app', 'sweep(X, 2, Mu)'].every(k => Rs.includes(k)), ['points_app', 'dca_app', 'phi = (X - Mu) * lb'].every(k => Py.includes(k)), md.length, md.filter(x => x[3] === 'Rempli').length];")
        ok("Méthodes et Résultats : SHAP, courbe de décision, score à points, TRIPOD", r[0] and r[1], str(r))
        ok("Scripts R et Python : SHAP, courbe de décision et score à points", r[2] and r[3], str(r))
        ok("Rapport TRIPOD+AI : 20 éléments, dont au moins 6 remplis automatiquement", r[4] == 20 and r[5] >= 6, str(r))
        # ---------- 5. Interface : calculateur, TRIPOD ----------
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        await pg.evaluate(f"AN.spec = {{ ...defaultSpec('predict'), outcome: 'Deces_J28', vars: {VARS}, opts: {{ ...defaultSpec('predict').opts, model: 'glm' }} }}; renderTables();"); await pg.wait_for_timeout(500)
        if await pg.locator("#an-run").count(): await pg.click("#an-run")
        await pg.wait_for_selector("#ax-calc", timeout=30000); await pg.click("#ax-calc"); await pg.wait_for_timeout(500)
        await pg.fill('[data-ci="0"]', "85"); await pg.select_option('[data-ci="3"]', "1"); await pg.wait_for_timeout(300); txt = await pg.inner_text(".calc-out")
        exp = await ev(pg, f"const R = runAnalysis(sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'glm' }} }})); const Mo = R._model; const x = [85, 0, num(fmtN(Mo.mu[2], 1)), 1, 0]; return fmtN(100 * Mo.predictFn([x])[0], 1);")
        ok("Calculateur : risque du patient saisi (85 ans, choc septique) et score à points", f"{exp} %" in txt and "point" in txt, f"{txt} / attendu {exp}")
        await pg.click("#ax-trip"); await pg.wait_for_selector(".dlg table"); n_tr = await pg.locator(".dlg tbody tr").count(); await pg.keyboard.press("Escape")
        ok("Interface : rapport TRIPOD affiché (20 éléments)", n_tr == 20, str(n_tr))
        # ---------- 6. Confidentialité API : masquage ----------
        r = await ev(pg, "const t = P.tables[P.cible]; const vars = [['ID', 'token'], ['Age', 'affine'], ['Sexe', 'codes'], ['Lactate', 'affine'], ['Deces_J28', 'codes'], ['Date_chirurgie', 'date'], ['Date_dernieres_nouvelles', 'date']].map(([col, kind]) => ({ col, kind, nature: nature(P.cible, col) }));"
                         "const M0 = MK.maskTable(t.rows, vars, { idCol: 'ID' }); const back = MK.restoreRows(M0.rows, M0.key); const by = new Map(t.rows.map(x => [x.ID, x])); let bad = 0; back.forEach(b => vars.forEach(v => { if (String(by.get(b.ID)[v.col] ?? '') !== String(b[v.col] ?? '')) bad++; }));"
                         "const A = c => M0.key.vars.find(v => v.col === c).alias; const leak = M0.rows.some(x => Object.values(x).some(v => /DEMO-/.test(String(v)))); const d0 = t.rows.map(x => Date.parse(x.Date_dernieres_nouvelles) - Date.parse(x.Date_chirurgie)).sort().join(), d1 = M0.rows.map(x => Date.parse(x[A('Date_dernieres_nouvelles')]) - Date.parse(x[A('Date_chirurgie')])).sort().join();"
                         "return [M0.check.mismatches, bad, leak, d0 === d1, M0.rows.length, Object.keys(M0.rows[0]).every(k => /^V\\d+$/.test(k))];")
        ok("Masquage : restitution exacte, aucun identifiant ni nom de variable en clair, durées conservées", r[0] == 0 and r[1] == 0 and not r[2] and r[3] and r[4] == 160 and r[5], str(r))
        r = await ev(pg, "const t = P.tables[P.cible]; const vars = [['Age', 'affine'], ['Poids', 'affine'], ['Sexe', 'codes']].map(([col, kind]) => ({ col, kind })); const M0 = MK.maskTable(t.rows, vars, {}); const A = c => M0.key.vars.find(v => v.col === c).alias; const F = M0.key.vars.find(v => v.col === 'Sexe').codes.F;"
                         "const fit = (R, y, x, s, f) => { const P0 = R.filter(z => isFinite(num(z[y])) && isFinite(num(z[x]))); return M.glmFit(P0.map(z => num(z[y])), P0.map(z => [1, num(z[x]), +(z[s] === f)]), 'gaussian'); }; const f0 = fit(t.rows, 'Poids', 'Age', 'Sexe', 'F'), f1 = fit(M0.rows, A('Poids'), A('Age'), A('Sexe'), F);"
                         "return [Math.abs(MK.restoreStat('slope', [f1.beta[1]], M0.key, A('Poids'), A('Age'))[0] - f0.beta[1]), Math.abs(MK.restoreStat('slope', [f1.beta[2]], M0.key, A('Poids'))[0] - f0.beta[2])];")
        ok("Statistiques restituées exactement (pente numérique et qualitative d'une régression linéaire)", max(r) < 1e-10, str(r))
        # ---------- 7. Interface de l'onglet ----------
        await pg.evaluate("go('api')"); await pg.wait_for_timeout(300); await pg.click("#api-l1"); md = await pg.inner_text("#api-l1o")
        ok("Niveau 1 : fiche de structure sans identifiant ni valeur individuelle (alias, effectifs < 5 masqués)", "DEMO-" not in md and "| V01 |" in md and "Consigne" in md, md[:200])
        await pg.click("#api-l2"); await pg.wait_for_selector("#api-d1"); msg = await pg.inner_text("#api-l2o")
        async with pg.expect_download() as d: await pg.click("#api-d1")
        f1 = TMP / "regr_masque.csv"; await (await d.value).save_as(f1)
        async with pg.expect_download() as d: await pg.click("#api-d3")
        f2 = TMP / "regr_cle.json"; await (await d.value).save_as(f2); key = json.load(open(f2)); data = open(f1, encoding="utf-8").read()
        ok("Niveau 2 : fichiers masqués sans identifiant ; clé téléchargée à part", "100 % identiques" in msg and "DEMO-" not in data and key["format"] == "DatAR-cle-masquage" and len(key["ids"]) == 160, msg[:200])
        await pg.set_input_files("#api-rf", str(f1)); await pg.wait_for_selector("#api-rfd"); ok("Restitution d'un tableau masqué renvoyé (identifiants et valeurs d'origine)", "DEMO-" in await pg.inner_text("#api-rfo"))
        a_age = next(v["alias"] for v in key["vars"] if v["col"] == "Age"); await pg.fill("#api-tx", f"L'effet de {a_age} est net."); await pg.click("#api-txb")
        ok("Restitution d'un texte (alias → nom de variable)", await pg.inner_text("#api-txo") == "L'effet de Age est net.")
        va = next(v for v in key["vars"] if v["col"] == "Age"); await pg.select_option("#api-sk", "level"); await pg.select_option("#api-sy", a_age); await pg.fill("#api-sv", str(round(va["a"] * 60 + va["b"], 10)).replace(".", ",")); await pg.click("#api-sb")
        ok("Restitution d'une moyenne (valeur masquée → 60 ans)", "60,0000" in await pg.inner_text("#api-sto"), await pg.inner_text("#api-sto"))
        snap = await pg.evaluate("JSON.stringify(P)"); ok("La clé n'est jamais enregistrée dans le projet", key["secret"] not in snap)
        # ---------- SHAP parallélisé (Web Workers) : identique au calcul direct ----------
        r = await pg.evaluate("(async () => { " + SP + " const out = []; for (const m of ['rf', 'gb']) { const R = runAnalysis(sp('predict', { outcome: 'Deces_J28', vars: " + VARS + ", opts: { model: m } })); const Mo = R._model; const X = R._shapAll.X.slice(0, 40); const S0 = PT.shapTrees(Mo.TREE.m, Mo.TREE.kind, X); let prog = 0; const S1 = await PT.shapTreesAsync(Mo.TREE.m, Mo.TREE.kind, X, { workers: 3, onProgress: d => { prog = d; } }); const V1 = S1.vals || S1; let e = 0; V1.forEach((row, i) => row.forEach((v, j) => { e = Math.max(e, Math.abs(v - S0.vals[i][j])); })); out.push([e, V1.length, prog]); } return out; })()")
        ok("SHAP parallélisé (3 workers) : résultats identiques au calcul direct, progression signalée", all(x[0] < 1e-12 and x[1] == 40 and x[2] == 40 for x in r), str(r))
        ok("Aucune erreur JavaScript", not errs, "; ".join(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)} / {len(RES)} tests réussis"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
