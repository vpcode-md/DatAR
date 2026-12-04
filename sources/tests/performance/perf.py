import asyncio, time, sys, json
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
N = sys.argv[1] if len(sys.argv) > 1 else "50000"
async def poll(pg, js, n=1200):
    for _ in range(n):
        if await pg.evaluate(js): return True
        await pg.wait_for_timeout(100)
    return False
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**CHROME, args=["--no-sandbox", "--js-flags=--max-old-space-size=4096"]); ctx = await b.new_context(accept_downloads=True); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)[:300])); pg.on("console", lambda m: m.type == "error" and errs.append("CONSOLE " + m.text[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(300); T = {}
        t = time.time(); await pg.set_input_files('.mode input[data-m="analyse"]', f"p{N}.csv"); await pg.wait_for_selector(".dlg .btn.pri", timeout=120000); T["import (lecture + dialogue)"] = time.time() - t
        t = time.time(); await pg.click(".dlg .btn.pri"); await pg.wait_for_selector("#v-explorer.on .vlist li", timeout=180000); T["import → explorateur affiché"] = time.time() - t
        info = await pg.evaluate("({ rows: P.tables[P.cible].rows.length, cols: P.tables[P.cible].cols.length, cle: P.cle, nat: P.dico.filter(d=>d.Feuille===P.cible).map(d=>d.Variable+':'+d.Nature).join(' ') })"); print(info)
        async def timed(label, js):
            t0 = time.time(); r = await pg.evaluate(js); T[label] = time.time() - t0; return r
        async def click(label, sel, wait=None):
            t0 = time.time(); await pg.click(sel); await pg.evaluate("new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))");
            if wait: await pg.wait_for_selector(wait, timeout=120000)
            T[label] = time.time() - t0
        await click("clic sur une variable (Age)", '.vlist li[data-c="Age"]'); await click("2e clic (autre variable)", '.vlist li[data-c="Lactate"]'); await click("retour à Age", '.vlist li[data-c="Age"]')
        await click("tri d'une colonne", '#ex-grid th[data-c="Poids"]')
        t0 = time.time(); await pg.dblclick('#ex-grid td[data-c="Age"]'); await pg.keyboard.type("77"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(50); T["édition d'une cellule"] = time.time() - t0
        v = await pg.evaluate("P.log.slice(-1)[0]"); print("journal :", v)
        allv = '["Age","Sexe","Poids","Taille","Lactate","Creat","CRP","PAS","Diabete","HTA","Choc","Deces","Gravite","Duree","Score","Hb","Plaq","Na","K","Glyc","Temp","FC","SpO2","Date_entree"]'
        await timed("Tableau 1 : 24 variables × 3 groupes", f"(() => {{ const R = runAnalysis({{ ...defaultSpec('desc'), vars: {allv}, group: 'Groupe', opts: {{ ...defaultSpec('desc').opts, smd: false }} }}); return R.rows.length; }})()")
        await timed("Comparaison de groupes (8 variables)", "runAnalysis({ ...defaultSpec('compare'), vars: ['Age','Poids','Lactate','Creat','CRP','PAS','Hb','Plaq'], group: 'Groupe' }).rows.length")
        await timed("Régression logistique (6 facteurs)", "runAnalysis({ ...defaultSpec('logit'), group: 'Deces', vars: ['Age','Sexe','Lactate','Diabete','Choc','PAS'] }).rows.length")
        await timed("Longitudinal large, 3 temps × groupe (modèle mixte)", "JSON.stringify(runAnalysis({ ...defaultSpec('long'), vars: ['Lactate','Lactate_J1','Lactate_J3'], group: 'Groupe', opts: { format: 'wide' } }).tests.map(t => t.p))")
        await timed("Longitudinal large, 3 temps sans groupe (Friedman/ANOVA RM)", "JSON.stringify(runAnalysis({ ...defaultSpec('long'), vars: ['Lactate','Lactate_J1','Lactate_J3'], opts: { format: 'wide' } }).tests.map(t => t.p))")
        await timed("Figure histogramme", "buildFigure({ ...defaultFig('hist'), x: 'Age', group: 'Groupe' }).traces.length")
        await timed("Figure boîtes + points", "buildFigure({ ...defaultFig('dist'), x: 'Lactate', group: 'Groupe', opts: { ...defaultFig('dist').opts, plot: 'box' } }).traces.length")
        await timed("Figure trajectoires", "buildFigure({ ...defaultFig('traj'), vars: ['Lactate','Lactate_J1','Lactate_J3'], group: 'Groupe', opts: { ...defaultFig('traj').opts, format: 'wide' } }).traces.length")
        # vues
        for v in ["tables", "figures", "dico", "noncoll", "saisie", "pseudo", "exports", "explo", "def"]:
            t0 = time.time(); await pg.click(f"#nav-{v}"); await pg.wait_for_selector(f"#v-{v}.on", timeout=120000); await pg.evaluate("new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))"); T[f"vue {v}"] = time.time() - t0
        await pg.click("#nav-exports"); await pg.wait_for_selector("#v-exports.on"); t0 = time.time()
        async with pg.expect_download(timeout=180000) as dl: await pg.click("#ex-all")
        d = await dl.value; await d.save_as(f"complet_{N}.xlsx"); T["export Classeur complet"] = time.time() - t0
        import os; T["taille du classeur (Mo)"] = os.path.getsize(f"complet_{N}.xlsx") / 1e6
        await timed("code R + Python (tableau 1)", f"scriptFor([{{ ...defaultSpec('desc'), vars: {allv}, group: 'Groupe' }}], 'R').length + scriptFor([{{ ...defaultSpec('desc'), vars: {allv}, group: 'Groupe' }}], 'py').length")
        # table longue ajoutée
        await pg.click("#nav-projet"); await pg.wait_for_selector("#v-projet.on"); await pg.check('input[name=pj-m][value=add]')
        t0 = time.time(); await pg.set_input_files("#pj-f", f"suivi{N}.csv"); await poll(pg, "!!P.tables['suivi" + N + "']"); T["ajout table longue (suivi)"] = time.time() - t0
        await timed(f"Modèle mixte format long ({int(N)} mesures)", f"JSON.stringify(runAnalysis({{ ...defaultSpec('long'), level: 'suivi{N}', time: 'Jour', vars: ['SOFA'], group: '{'{'}P.cible{'}'}:Groupe'.replace('{'{'}P.cible{'}'}', P.cible), opts: {{ format: 'long' }} }}).tests.map(t => [t.label, t.p]))")
        # analyses ajoutées le 29/11/2026
        SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } }); const chk = R => R.error ? 'ERREUR ' + R.error : R.rows.length;"
        async def timedA(label, js): r = await timed(label, "(() => { " + SP + " return chk(" + js + "); })()"); (str(r).startswith("ERREUR") and errs.append(label + " : " + r))
        await timedA("Survie : Kaplan-Meier par groupe + log-rank", "runAnalysis(sp('surv', { level: P.cible, time: 'Duree', group: 'Groupe', opts: { status: 'Deces', show: 'km', times: '28' } }))")
        await timedA("Survie : Cox 4 facteurs + test PH + C de Harrell", "runAnalysis(sp('surv', { level: P.cible, time: 'Duree', vars: ['Age', 'Sexe', 'Lactate', 'Choc'], opts: { status: 'Deces', show: 'cox' } }))")
        await timedA("ROC : 2 marqueurs + DeLong apparié", "runAnalysis(sp('roc', { level: P.cible, vars: ['Lactate', 'CRP'], group: 'Deces' }))")
        await timedA("Régression binomiale négative (4 facteurs)", "runAnalysis(sp('reg', { level: P.cible, outcome: 'Duree', vars: ['Age', 'Sexe', 'Lactate', 'Groupe'], opts: { family: 'negbin' } }))")
        await timedA("Score de propension : appariement 1:1", "runAnalysis(sp('ps', { level: P.cible, group: 'Choc', vars: ['Age', 'Sexe', 'Diabete', 'PAS'], outcome: 'Deces', opts: { method: 'match' } }))")
        await timedA("Comparaison 3 groupes + Tukey / Dunn", "runAnalysis(sp('compare', { level: P.cible, vars: ['Age', 'CRP'], group: 'Groupe', opts: { posthoc: 'always' } }))")
        await timedA("Logistique + imputation multiple (20 jeux)", "runAnalysis(sp('logit', { level: P.cible, group: 'Deces', vars: ['Age', 'Sexe', 'Poids', 'Lactate_J3'], opts: { mi: true } }))")
        L = f"'suivi{N}'"
        await timedA(f"Modèle mixte à pente aléatoire ({int(N)} mesures)", "runAnalysis(sp('mixed', { level: " + L + ", outcome: 'SOFA', time: 'Jour', group: P.cible + ':Groupe', opts: { model: 'lmm_rs' } }))")
        await timedA(f"GEE de Poisson échangeable ({int(N)} mesures)", "runAnalysis(sp('mixed', { level: " + L + ", outcome: 'SOFA', time: 'Jour', group: P.cible + ':Groupe', opts: { model: 'gee', family: 'poisson' } }))")
        await timedA(f"Modèle mixte de Poisson, quadrature 15 points ({int(N)} mesures)", "runAnalysis(sp('mixed', { level: " + L + ", outcome: 'SOFA', time: 'Jour', group: P.cible + ':Groupe', opts: { model: 'glmm', family: 'poisson' } }))")
        # analyses avancées (sélection, modèles prédictifs, clusters, manquants, sous-groupes, win ratio)
        await timedA("Sélection pas à pas AIC (8 candidats)", "runAnalysis(sp('select', { level: P.cible, outcome: 'Deces', vars: ['Age', 'Sexe', 'Lactate', 'Diabete', 'Choc', 'PAS', 'CRP', 'Groupe'], opts: { method: 'step' } }))")
        await timedA("Lasso logistique, validation croisée 5 plis", "runAnalysis(sp('select', { level: P.cible, outcome: 'Deces', vars: ['Age', 'Sexe', 'Lactate', 'Diabete', 'Choc', 'PAS', 'CRP', 'Groupe'], opts: { method: 'lasso' } }))")
        await timedA("Forêt aléatoire (100 arbres, OOB, permutation)", "runAnalysis(sp('predict', { level: P.cible, outcome: 'Deces', vars: ['Age', 'Sexe', 'Lactate', 'Diabete', 'Choc', 'PAS'], opts: { model: 'rf' } }))")
        await timedA("Boosting de gradient (200 arbres, CV 5 plis)", "runAnalysis(sp('predict', { level: P.cible, outcome: 'Deces', vars: ['Age', 'Sexe', 'Lactate', 'Diabete', 'Choc', 'PAS'], opts: { model: 'gb' } }))")
        await timedA("Clusters k-means + PAM + hiérarchique, ACP + UMAP", "runAnalysis(sp('cluster', { level: P.cible, vars: ['Age', 'Lactate', 'PAS', 'CRP'], opts: { methods: ['kmeans', 'pam', 'hclust'], k: 3, proj: 'both' } }))")
        await timedA("Manquants : Little + quickpred + imputation (5 jeux)", "runAnalysis(sp('impute', { level: P.cible, vars: ['Age', 'Poids', 'Lactate_J3', 'Sexe', 'Choc'] }))")
        await timedA("Sous-groupes (3 variables, interaction)", "runAnalysis(sp('subgroup', { level: P.cible, outcome: 'Deces', group: 'Choc', vars: ['Sexe', 'Age', 'Groupe'] }))")
        await timedA("Win ratio 2 niveaux + Finkelstein-Schoenfeld", "runAnalysis(sp('winratio', { level: P.cible, group: 'Sexe', opts: { comps: [{ kind: 'bin', v: 'Deces' }, { kind: 'num', v: 'Duree', hb: false, margin: 1 }] } }))")
        await timedA("Logistique + SHAP + dépendance partielle + courbe de décision + score à points", "runAnalysis(sp('predict', { level: P.cible, outcome: 'Deces', vars: ['Age', 'Sexe', 'Lactate', 'Diabete', 'Choc', 'PAS'], opts: { model: 'glm' } }))")
        await timedA("Forêt aléatoire + TreeSHAP + dépendance partielle + courbe de décision", "runAnalysis(sp('predict', { level: P.cible, outcome: 'Deces', vars: ['Age', 'Sexe', 'Lactate', 'Diabete', 'Choc', 'PAS'], opts: { model: 'rf' } }))")
        await timed("Forêt aléatoire en arrière-plan (transmission des données comprise)", "(async () => { " + SP + " AN_CACHE.clear(); const R = await runAnalysisAsync(sp('predict', { outcome: 'Deces', vars: ['Age', 'Sexe', 'Poids', 'Lactate', 'Groupe'], opts: { model: 'rf', shap: false } })); return R.error || R.rows.length; })()")
        await timed("Même forêt calculée sur la page (référence)", "(() => { " + SP + " AN_CACHE.clear(); const R = runAnalysis0(sp('predict', { outcome: 'Deces', vars: ['Age', 'Sexe', 'Poids', 'Lactate', 'Groupe'], opts: { model: 'rf', shap: false } })); return R.error || R.rows.length; })()")
        await timed("Standardisation : vérification de toutes les colonnes", "(() => { go('std'); stdRun(); renderStd(); return STD.res.items.length; })()")
        await timed("Standardisation : application des corrections sûres", "(() => { STD.res.items.forEach(x => STD.sel[x.id] = !!x.auto && !x.manual); const p = stdApply(); setTimeout(() => { const b = document.querySelector('.dlg .btn.pri'); if (b) b.click(); }, 0); return p; })()")
        await timed("SHAP de forêt par workers (1000 patients)", "(async () => { " + SP + " const R = runAnalysis(sp('predict', { outcome: 'Deces', vars: ['Age', 'Sexe', 'Poids', 'Lactate', 'Groupe'], opts: { model: 'rf' } })); const Mo = R._model; const X = Mo.TREE.X ? Mo.TREE.X.slice(0, 1000) : R._shapAll.X.slice(0, 1000); const S = await PT.shapTreesAsync(Mo.TREE.m, Mo.TREE.kind, X, {}); return (S.vals || S).length; })()")
        await timed("Masquage API (8 colonnes, restitution vérifiée)", "(() => { const t = P.tables[P.cible]; const M0 = MK.maskTable(t.rows, [['ID', 'token'], ['Age', 'affine'], ['Sexe', 'codes'], ['Poids', 'affine'], ['Lactate', 'affine'], ['Groupe', 'codes'], ['Deces', 'codes'], ['Date_entree', 'date']].map(([col, kind]) => ({ col, kind })), { idCol: 'ID' }); return M0.check.mismatches; })()")
        mem = await pg.evaluate("performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null"); T["mémoire JS (Mo)"] = mem
        for k, v in T.items(): print(f"{k:58s} {v:8.2f}")
        print("\n".join(errs) or "aucune erreur JS"); await b.close()
asyncio.run(main())
