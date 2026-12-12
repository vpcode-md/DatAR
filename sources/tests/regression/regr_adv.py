"""Tests de non-régression des analyses avancées (29/11/2026) : sélection de variables, modèles prédictifs (pénalisés, Firth,
forêt, boosting), classification non supervisée (ACP, UMAP), données manquantes (Little, quickpred, imputation guidée),
sous-groupes, win ratio, concepteur de critères composites, figures d'analyse, textes Méthodes / Résultats et scripts R / Python.
Rejoués dans Chrome sur le jeu de démonstration ; valeurs de référence identiques à celles des scripts R et Python générés."""
import asyncio, pathlib, os
from playwright.async_api import async_playwright
APP = (pathlib.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } }); const cells = R => R.error ? 'ERR ' + R.error : R.rows.map(r => r.c.join(' | '));"
async def ev(pg, js): return await pg.evaluate("(() => { " + SP + " " + js + " })()")
V6 = "['Age', 'Sexe', 'Groupe', 'Lactate', 'Poids', 'Choc_septique', 'Lactate_J1']"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(250); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        # ---------- 1. Sélection de variables ----------
        r = await ev(pg, f"const R = runAnalysis(sp('select', {{ outcome: 'Deces_J28', vars: {V6}, opts: {{ method: 'step' }} }})); return cells(R);")
        ok("Sélection pas à pas (AIC, descendante) : Âge, Sexe, Choc septique retenus (comme stats::step)", [x.split(" | ")[2] for x in r] == ["Oui", "Oui", "Non", "Non", "Non", "Oui", "Non"] and "7,89 [1,79 ; 34,87]" in r[5], str(r)[:400])
        r = await ev(pg, f"const R = runAnalysis(sp('select', {{ outcome: 'Lactate_J3', vars: {V6}, opts: {{ method: 'step', crit: 'p', direction: 'both' }} }})); return cells(R);")
        ok("Sélection au critère de p (mixte) : Lactate J1 seul retenu", [x.split(" | ")[2] for x in r].count("Oui") == 1 and "0,76 [0,64 ; 0,87]" in r[6], str(r)[:300])
        r = await ev(pg, f"const R = runAnalysis(sp('select', {{ outcome: 'Lactate_J3', vars: {V6}, opts: {{ method: 'enet', lrule: 'min' }} }})); return [cells(R), R.lambda];")
        ok("Elastic net (λ_min) : coefficients 0,04 et 0,65, λ exposé pour les scripts", "0,04" in r[0][3] and "0,65" in r[0][6] and r[1] > 0, str(r)[:300])
        r = await ev(pg, "const R = runAnalysis(sp('select', { outcome: 'Lactate_J3', vars: ['Age', 'Sexe', 'Groupe', 'Lactate', 'Poids', 'Choc_septique'], opts: { method: 'rfe' } })); return [cells(R), R.checks.rows.length];")
        ok("RFE avec validation croisée : Type d'infection et Lactate J0 retenus ; score par taille", [x.split(" | ")[2] for x in r[0]] == ["Non", "Non", "Oui", "Oui", "Non", "Non"] and r[1] == 6, str(r)[:300])
        # ---------- 2. Modèles prédictifs ----------
        r = await ev(pg, "const R = runAnalysis(sp('predict', { outcome: 'Deces_J28', vars: ['Age', 'Groupe', 'Lactate', 'Choc_septique'], opts: { model: 'firth' } })); return [cells(R), R.checks.rows.map(x => x[0])];")
        ok("Firth : OR 5,85 [1,94 ; 21,00] (profil) et performance TRIPOD (AUC, Brier, calibration)", "5,85 [1,94 ; 21,00]" in r[0][3] and r[1][:3] == ["AUC [IC 95 %]", "Score de Brier", "Pente de calibration"], str(r)[:300])
        r = await ev(pg, "return ['glm', 'ridge', 'lasso', 'enet', 'rf', 'gb'].map(m => { const R = runAnalysis(sp('predict', { outcome: m === 'ridge' || m === 'gb' ? 'Lactate_J3' : 'Deces_J28', vars: ['Age', 'Groupe', 'Lactate', 'Choc_septique', 'Poids'], opts: { model: m } })); return R.error || (R.checks && R.plots.length ? 'ok' : 'incomplet'); });")
        ok("Modèles prédictifs : logistique, ridge, lasso, elastic net, forêt aléatoire, boosting", r == ["ok"] * 6, str(r))
        r = await ev(pg, "const R = runAnalysis(sp('predict', { outcome: 'Deces_J28', vars: ['Age', 'Groupe', 'Lactate', 'Choc_septique', 'Poids'], opts: { model: 'enet' } })); return cells(R);")
        ok("Elastic net prédictif : OR pénalisés 1,020 / 1,360 / 3,677 (identiques aux scripts)", r[0].endswith("1,020 | —") and r[2].endswith("1,360 | —") and r[3].endswith("3,677 | —") and "écartée" in r[1], str(r))
        # ---------- 3. Clusters ----------
        r = await ev(pg, "const R = runAnalysis(sp('cluster', { vars: ['Age', 'Lactate', 'Sexe', 'Groupe'], opts: { methods: ['pam', 'kmeans'], k: 3, proj: 'both' } })); return [R.checks.rows[0], R.plots.map(x => x.name), R.cluster.labels.length, [...R.tags]];")
        ok("Clusters mixtes : PAM (Gower) 45/46/47, silhouette 0,509, ACP et UMAP colorées", r[0][2] == "45 / 46 / 47" and r[0][3] == "0,509" and len(r[1]) == 3 and r[2] == 138 and "umap" in r[3], str(r)[:400])
        r = await ev(pg, "const R = runAnalysis(sp('cluster', { vars: ['Age', 'Lactate', 'Poids', 'Score_gravite'], opts: { methods: ['kmeans', 'hclust', 'gmm', 'pam', 'dbscan'], proj: 'pca', stab: 10 } })); return [R.checks.rows.length, R.stab && R.stab.length, R.notes.some(n => /automatiquement/.test(n))];")
        ok("Clusters : 5 méthodes comparées, k automatique (silhouette), stabilité bootstrap", r[0] >= 5 and r[1] > 0 and r[2], str(r))
        # ---------- 4. Données manquantes ----------
        r = await ev(pg, "const R = runAnalysis(sp('impute', { vars: ['Age', 'Lactate', 'Lactate_J1', 'Lactate_J3', 'Poids', 'Groupe', 'Choc_septique', 'Sexe'] })); return [R.notes[0], R.impute.vars.map(x => x.v), R.plots.length, R.checks.rows.length];")
        ok("Manquants : test de Little (d² = 100,96, 74 ddl), 4 variables imputées, figures et matrice des prédicteurs", "100,96" in r[0] and "74 ddl" in r[0] and r[1] == ["Lactate", "Lactate_J1", "Lactate_J3", "Poids"] and r[2] >= 2 and r[3] > 10, str(r)[:300])
        r = await ev(pg, "const R = runAnalysis(sp('impute', { vars: ['Age', 'Lactate', 'Poids'], opts: { low: 20, high: 30, mincor: 0.5 } })); return cells(R).map(x => x.split(' | ')[3]);")
        ok("Manquants : seuils de décision réglables (5 → 20 %, 40 → 30 %)", any("moins de 20 %" in x or "20 à 30 %" in x for x in r), str(r))
        # ---------- 5. Sous-groupes ----------
        r = await ev(pg, "const R = runAnalysis(sp('subgroup', { outcome: 'Deces_J28', group: 'Groupe', vars: ['Sexe', 'Age', 'Choc_septique'] })); return [cells(R), R.plots.length];")
        ok("Sous-groupes (logistique) : OR global 1,46, p d'interaction 0,52 / 0,29 / 0,42, forest plot", "1,46 [0,56 ; 3,81]" in r[0][0] and r[0][1].endswith("0,52") and r[0][4].endswith("0,29") and r[0][7].endswith("0,42") and r[1] == 1, str(r)[:400])
        r = await ev(pg, "const R = runAnalysis(sp('subgroup', { group: 'Groupe', vars: ['Sexe', 'Choc_septique'], time: 'Suivi_j', opts: { kind: 'surv', status: 'Deces_J90' } })); return cells(R);")
        ok("Sous-groupes (Cox) : HR global 0,82, interaction choc 0,090", "0,82 [0,44 ; 1,55]" in r[0] and r[4].endswith("0,090"), str(r)[:300])
        r = await ev(pg, "const C = runAnalysis(sp('cluster', { vars: ['Age', 'Lactate', 'Poids'], opts: { methods: ['kmeans'], k: 2, proj: 'pca' } })); const t = P.tables[C.cluster.level]; const nm = 'Grp_test'; t.cols.push(nm); t.rows.forEach(r => { r[nm] = null; }); C.cluster.rowIdx.forEach((ri, q) => { t.rows[ri][nm] = 'G' + C.cluster.labels[q]; }); addColumn(C.cluster.level, nm, null, { Nature: 'nominale', Type: 'Liste' }); const R = runAnalysis(sp('subgroup', { outcome: 'Deces_J28', group: 'Groupe', vars: [nm] })); return cells(R).length;")
        ok("Sous-groupes définis par des clusters (variable de groupe ajoutée)", r >= 4, str(r))
        # ---------- 6. Win ratio et critères composites ----------
        r = await ev(pg, "const R = runAnalysis(sp('winratio', { group: 'Groupe', opts: { excl: false, comps: [{ kind: 'tte', v: 'Deces_J90', t: 'Suivi_j' }, { kind: 'bin', v: 'Choc_septique' }, { kind: 'num', v: 'Lactate_J3', hb: false, margin: 0.5 }] } })); return cells(R);")
        ok("Win ratio : 0,62 [0,40 ; 0,94], bénéfice net, win odds, DOOR, Finkelstein-Schoenfeld", any("0,62 [0,40 ; 0,94]" in x for x in r) and any("−0,198" in x for x in r) and any("Z = −2,26" in x for x in r), str(r)[:400])
        r = await ev(pg, "const data = getData(P.cible); const out = []; const n0 = P.tables[P.cible].cols.length;"
                         "out.push(buildEndpoint(P.cible, data, { type: 'any', name: 'EP_any', comps: [{ v: 'Deces_J28' }, { v: 'Choc_septique' }] }));"
                         "out.push(buildEndpoint(P.cible, data, { type: 'door', name: 'EP_door', comps: [{ v: 'Deces_J28', op: '=', val: 'Oui' }, { v: 'Choc_septique', op: '=', val: 'Oui' }] }));"
                         "out.push(buildEndpoint(P.cible, data, { type: 'weighted', name: 'EP_w', comps: [{ v: 'Lactate', w: 2 }, { v: 'Choc_septique', w: 3 }] }));"
                         "out.push(buildEndpoint(P.cible, data, { type: 'rank', name: 'EP_rank', comps: [{ kind: 'tte', v: 'Deces_J90', t: 'Suivi_j' }, { kind: 'bin', v: 'Choc_septique' }] }));"
                         "return [out.map(x => !!x), P.tables[P.cible].cols.length - n0, dico(P.cible, 'EP_door').Nature];")
        ok("Concepteur de critères : au moins un évènement, DOOR, score pondéré, rang global (dictionnaire)", r[0] == [True] * 4 and r[1] == 4 and r[2] == "ordinale", str(r))
        r = await ev(pg, "const R = runAnalysis(sp('winratio', { group: 'Groupe', opts: { comps: [{ kind: 'ord', v: 'EP_door', hb: true }] } })); return R.error || R.rows.length;")
        ok("Critère DOOR construit puis analysé par win ratio", isinstance(r, int) and r > 3, str(r))
        # ---------- 7. Figures, textes, scripts ----------
        r = await ev(pg, "const s = sp('subgroup', { outcome: 'Deces_J28', group: 'Groupe', vars: ['Sexe'] }); const F = buildFigure({ ...defaultFig('antab'), an: s, opts: { ...defaultFig('antab').opts, plot: 0 } }); return F.traces.length;")
        ok("Figure d'analyse (forest plot des sous-groupes) reconstruite dans l'onglet Figures", r > 0, str(r))
        r = await ev(pg, "const its = [sp('select', { outcome: 'Deces_J28', vars: ['Age', 'Sexe', 'Choc_septique'], opts: { method: 'lasso' } }), sp('predict', { outcome: 'Deces_J28', vars: ['Age', 'Choc_septique'], opts: { model: 'rf' } }), sp('cluster', { vars: ['Age', 'Lactate'], opts: { methods: ['kmeans'], k: 2, proj: 'pca' } }), sp('impute', { vars: ['Age', 'Lactate', 'Poids'] }), sp('subgroup', { outcome: 'Deces_J28', group: 'Groupe', vars: ['Sexe'] }), sp('winratio', { group: 'Groupe', opts: { comps: [{ kind: 'bin', v: 'Choc_septique' }] } })].map(x => ({ ...x, kind: 'table', id: uid('t'), title: x.type }));"
                         "const m = methodsText(its), res = resultsText(its); const Rs = scriptFor(its, 'R'), Py = scriptFor(its, 'py'); return [/lasso/.test(m) && /forêt aléatoire/.test(m) && /k-means/.test(m) && /Little/.test(m) && /interaction/.test(m) && /Finkelstein/.test(m), /win ratio/.test(res), ['enet_app', 'randomForest', 'kmeans(', 'little_mcar', 'logLik(full)', 'wr_app'].every(k => Rs.includes(k)), ['enet_app', 'RandomForestClassifier', 'KMeans', 'little_mcar', 'llf', 'wr_app'].every(k => Py.includes(k)), /undefined|[^\\x22]NaN[^\\x22]/.test(Rs + Py), /aucune imputation/.test(methodsText([its[3]]))];")
        ok("Méthodes et Résultats rédigés pour les 6 analyses", r[0] and r[1], str(r))
        ok("Scripts R et Python générés pour les 6 analyses (sans valeur indéfinie)", r[2] and r[3] and not r[4], str(r))
        ok("Méthodes : pas de mention « aucune imputation » quand l'imputation guidée est utilisée", not r[5], str(r))
        # ---------- 8. Interface ----------
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        await pg.evaluate("AN.spec = { ...defaultSpec('cluster'), vars: ['Age', 'Lactate', 'Poids', 'Sexe'], opts: { ...defaultSpec('cluster').opts, methods: ['pam', 'kmeans'], k: 3, proj: 'pca' } }; renderTables();"); await pg.wait_for_timeout(400)
        if await pg.locator("#an-run").count(): await pg.click("#an-run")
        await pg.wait_for_selector(".ax-fig .js-plotly-plot", timeout=30000)
        n_fig = await pg.locator(".ax-fig .js-plotly-plot").count(); boxes = await pg.locator("fieldset.ms input[data-m]").count()
        ok("Interface : cases des méthodes de classification et nuages colorés affichés", n_fig >= 2 and boxes == 5, f"{n_fig} figures, {boxes} cases")
        await pg.evaluate("window.askText = async (a, b) => b"); n0 = await pg.evaluate("P.tables[P.cible].cols.length")
        await pg.click("#ax-cl"); await pg.wait_for_timeout(400); n1 = await pg.evaluate("P.tables[P.cible].cols.length")
        ok("Interface : « Ajouter les groupes comme variable » crée la colonne et sa règle au dictionnaire", n1 == n0 + 1 and await pg.evaluate("P.dico.some(d => /^Groupe_pam/.test(d.Variable))"), f"{n0} → {n1}")
        k0 = await pg.evaluate("P.items.length"); await pg.click(".ax-fig [data-fig]"); k1 = await pg.evaluate("P.items.length")
        ok("Interface : « Envoyer aux figures » ajoute une figure d'analyse", k1 == k0 + 1 and await pg.evaluate("P.items[P.items.length - 1].ftype") == "antab", f"{k0} → {k1}")
        await pg.evaluate("AN.spec = { ...defaultSpec('impute'), vars: ['Age', 'Lactate', 'Poids', 'Groupe'] }; renderTables();"); await pg.wait_for_timeout(300)
        if await pg.locator("#an-run").count(): await pg.click("#an-run")
        await pg.wait_for_selector("#ax-imp", timeout=30000); m0 = await pg.evaluate("P.tables[P.cible].cols.length"); await pg.click("#ax-imp"); await pg.wait_for_timeout(400)
        ok("Interface : « Ajouter les variables imputées » crée les colonnes imputées", await pg.evaluate("P.tables[P.cible].cols.length") > m0)
        await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(300); await pg.click("#ex-ep"); await pg.wait_for_timeout(300)
        types = await pg.evaluate("[...document.querySelectorAll('#ep-type option')].map(o => o.value)")
        ok("Interface : concepteur de critères composites (6 types)", types == ["any", "first", "free", "door", "weighted", "rank"], str(types))
        ok("Aucune erreur JavaScript", not errs, "; ".join(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)} / {len(RES)} tests réussis"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
