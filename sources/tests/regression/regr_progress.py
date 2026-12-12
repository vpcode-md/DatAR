"""Tests de non-régression du 29/11/2026 (soir) : barres de progression et calcul en arrière-plan (Web Worker).
Vérifie que les résultats calculés en arrière-plan sont identiques à ceux calculés sur la page, que l'avancement est
transmis (étapes, fraction croissante), que l'annulation fonctionne, et que les traitements longs de la page
(import, standardisation, masquage, pages de résultats) affichent la barre. Rejoués dans Chrome."""
import asyncio, pathlib, os
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } }); const J = x => JSON.stringify(x, (k, v) => k === 'ms' || k === 'created' ? undefined : v instanceof Set ? [...v] : v);"
async def ev(pg, js): return await pg.evaluate("(async () => { " + SP + " " + js + " })()")
VARS = "['Age', 'Groupe', 'Lactate', 'Choc_septique', 'Sexe']"
PANEL = "(() => { const e = document.querySelector('#progress'); return e && e.classList.contains('on') && !e.classList.contains('paused') ? [e.querySelector('.pg-t').textContent, e.querySelector('.pg-d').textContent, e.querySelector('.pg-p').textContent] : null; })()"
async def fresh(b):
    ctx = await b.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000}); pg = await ctx.new_page(); pg.errs = []
    pg.on("pageerror", lambda e: pg.errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(250); return pg
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        pg = await fresh(b); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        # ---------- 1. Suivi PG du moteur ----------
        r = await ev(pg, "const msgs = []; PG.start((f, l) => msgs.push([f, l])); const a = PG.task('A', 4); PG.step(a, 1, 2); const b2 = PG.task('B', 10); PG.step(b2, 5); const fB = PG.snapshot(); PG.done(b2); PG.step(a, 3); const c = PG.task('C', 0); PG.step(c, 7); const fC = PG.snapshot(); PG.stop(); return [fB, fC, PG.task('x', 3)];")
        ok("Suivi hiérarchique : sous-étape dans la plage réservée (unités 1 à 3 sur 4), étape sans total affichée avec son compteur", abs(r[0][0] - (0.25 + 0.5 * 0.5)) < 1e-12 and r[0][1] == "A · B (6/10)" and abs(r[1][0] - 0.75) < 1e-12 and r[1][1] == "A · C (7)" and r[2] is None, str(r))
        # ---------- 2. Résultats identiques en arrière-plan ----------
        specs = [f"sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: '{m}' }} }})" for m in ["rf", "gb", "glm", "lasso", "firth"]] + [
            f"sp('select', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ method: 'step', boot: 20 }} }})", f"sp('select', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ method: 'lasso', boot: 10 }} }})",
            "sp('cluster', { vars: ['Age', 'Lactate', 'Poids'], opts: { stab: 10 } })", "sp('impute', { vars: ['Age', 'Lactate', 'Lactate_J1', 'Lactate_J3', 'Poids', 'Groupe', 'Choc_septique', 'Sexe'] })",
            "sp('winratio', { group: 'Groupe', opts: { comps: [{ kind: 'tte', v: 'Deces_J90', t: 'Suivi_j' }, { kind: 'bin', v: 'Choc_septique' }, { kind: 'num', v: 'Lactate_J3', hb: false, margin: 0.5 }] } })",
            "sp('subgroup', { outcome: 'Deces_J28', group: 'Groupe', vars: ['Sexe', 'Age', 'Choc_septique'] })", "sp('reg', { outcome: 'Lactate_J3', vars: ['Age', 'Groupe', 'Lactate', 'Poids'], opts: { mi: true } })",
            "sp('mixed', { level: 'Suivi', outcome: 'Ventilation', time: 'Jour', group: 'Recueil:Groupe', vars: [], opts: { model: 'glmm' } })", "sp('mixed', { level: 'Suivi', outcome: 'SOFA', time: 'Jour', group: 'Recueil:Groupe', opts: { model: 'lmm_rs' } })"]
        r = await ev(pg, "const out = []; for (const s of [" + ", ".join(specs) + "]) { const msgs = []; const R1 = await awRun(s, (f, l) => msgs.push([f, l])); const R0 = runAnalysis0(s); const fr = msgs.map(m => m[0]).filter(f => f !== null && f !== undefined);"
                              "out.push([s.type + ':' + (s.opts.model || s.opts.method || ''), J(R1) === J(R0), !!R1.error, fr.every((f, i) => i === 0 || f >= fr[i - 1] - 1e-12), [...new Set(msgs.map(m => m[1]).filter(Boolean))].join(' | ')]); } return out;")
        bad = [x for x in r if not (x[1] and not x[2] and x[3])]
        ok(f"Calcul en arrière-plan : résultats identiques au calcul sur la page ({len(r)} analyses longues : 5 modèles prédictifs, sélection, classification, imputation, win ratio, sous-groupes, imputation multiple, modèles mixtes)", not bad, str(bad))
        labs = " ".join(x[4] for x in r)
        ok("Étapes annoncées : arbres, plis de validation croisée, bootstrap, jeux imputés, UMAP, permutations, SHAP, quadrature", all(k in labs for k in ["Forêt aléatoire : arbres", "Boosting : arbres", "Validation croisée : pli", "Stabilité par bootstrap", "Imputation multiple : jeu imputé", "UMAP : optimisation", "Importance par permutation", "Valeurs SHAP", "Quadrature adaptative", "Comparaison des paires", "Sous-groupes : variable", "Sélection pas à pas"]), labs[:600])
        r = await ev(pg, f"const s = sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'rf' }} }}); const R = await awRun(s, () => {{}}); const R0 = runAnalysis0(s); const x = [[70, 1, 3.5, 1, 0], [55, 0, NaN, 0, 1]];"
                        "return [Math.max(...R._model.predictFn(x).map((v, i) => Math.abs(v - R0._model.predictFn(x)[i]))), R._shapAll.X.length, Object.keys(R).includes('_model')];")
        ok("Modèle reconstruit après le calcul en arrière-plan (calculateur, SHAP étendu) ; propriétés internes non énumérables", r[0] == 0 and r[1] > 100 and r[2] is False, str(r))
        # ---------- 3. Interface : bouton Lancer le calcul, panneau, annulation ----------
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        await pg.evaluate(f"AN_CACHE.clear(); AN.spec = {{ ...defaultSpec('predict'), outcome: 'Deces_J28', vars: {VARS}, opts: {{ ...defaultSpec('predict').opts, model: 'rf', ntrees: 3000 }} }}; renderTables();"); await pg.wait_for_timeout(500)
        await pg.click("#an-run"); seen = []
        for _ in range(80):
            await pg.wait_for_timeout(80); v = await pg.evaluate(PANEL)
            if v: seen.append(v)
            if any("arbres" in x[1] for x in seen): break
        t0 = await pg.evaluate("performance.now()"); t1 = await pg.evaluate("performance.now()")
        ar = [x for x in seen if "Forêt aléatoire : arbres (" in x[1]]
        ok("Panneau de progression : titre, étape en cours (arbres k/n), pourcentage ; la page reste utilisable pendant le calcul", ar and "Calcul" in ar[-1][0] and ar[-1][2].endswith("%") and t1 - t0 < 200, str(seen[-3:]))
        n_role = await pg.evaluate("[document.querySelector('#progress .pg-bar').getAttribute('role'), +document.querySelector('#progress .pg-bar').getAttribute('aria-valuenow') >= 0]")
        await pg.click("#progress .pg-c"); await pg.wait_for_timeout(600)
        r = await pg.evaluate("[!!document.querySelector('#progress.on'), AW.w === null, !!document.querySelector('#an-run'), !!AN_CACHE.size]")
        ok("Annuler : calcul arrêté (worker terminé), panneau fermé, bouton « Lancer le calcul » de retour, rien en cache", r == [False, True, True, False] and n_role[0] == "progressbar", str([r, n_role]))
        await pg.evaluate("AN.spec.opts.ntrees = 100; renderTables();"); await pg.wait_for_timeout(500); await pg.click("#an-run")
        await pg.wait_for_selector("#ax-calc", timeout=60000); r = await pg.evaluate("[!!document.querySelector('#progress.on'), AN.res.rfPar.nTrees, AN_CACHE.size]")
        ok("Relance après annulation : nouveau worker, résultat affiché et mis en cache, panneau fermé", r[0] is False and r[1] == 100 and r[2] == 1, str(r))
        await pg.click("#ax-calc"); await pg.wait_for_timeout(300); txt = await pg.inner_text(".calc-out")
        ok("Calculateur de risque utilisable sur un résultat calculé en arrière-plan", "%" in txt, txt)
        # ---------- 4. Pages de résultats : calcul préalable des analyses longues ----------
        await ev(pg, f"AN_CACHE.clear(); P.items.push({{ ...sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'gb' }} }}), kind: 'table', id: 'tpg', title: 'Boosting' }}); go('explo'); return 0;")
        ph = await pg.evaluate("document.querySelector('#v-explo').textContent.includes('arrière-plan')")
        await pg.wait_for_selector("#pv-0 table", timeout=60000)
        ok("Résultats exploratoires : message d'attente, analyse longue calculée en arrière-plan, puis page affichée", ph and await pg.evaluate("AN_CACHE.size") == 1)
        # ---------- 5. Standardisation et masquage ----------
        r = await ev(pg, "P.tables[P.cible].rows[0].Sexe = 'f'; P.tables[P.cible].rows[1].Lactate = '2,4'; const A = J(stdRun().items); const seen = []; const o = withProgress; withProgress = (t, fn, op) => o(t, async p => { const s = p.set.bind(p); p.set = (f, d) => { seen.push([t, d]); return s(f, d); }; return fn(p); }, op); go('std'); await stdRunAsync(); withProgress = o; return [A === J(STD.res.items), seen.length && seen[0][0], seen.filter(x => /^Variable/.test(x[1] || '')).length];")
        ok("Standardisation : vérification avec barre de progression (une étape par variable), même résultat qu'en direct", r[0] and r[1] == "Vérification des formats" and r[2] == 33, str(r))
        r = await ev(pg, "const t = P.tables[P.cible]; const rows = []; for (let k = 0; k < 40; k++) t.rows.forEach(x => rows.push({ ...x, ID: x.ID + '-' + k })); const vars = [['ID', 'token'], ['Age', 'affine'], ['Sexe', 'codes'], ['Date_chirurgie', 'date']].map(([col, kind]) => ({ col, kind }));"
                        "const mo = { idCol: 'ID', keyHex: 'ab'.repeat(32), dateDays: 180 }; const A = MK.maskTable(rows, vars, mo); const B = await awCall('maskTable', [rows, vars, mo], 'Masquage'); return [rows.length, J(A.rows) === J(B.rows), J(A.key) === J(B.key), B.check.mismatches];")
        ok("Masquage de 6 400 lignes en arrière-plan : identique au calcul direct (même clé), restitution exacte", r[0] == 6400 and r[1] and r[2] and r[3] == 0, str(r))
        # ---------- 6. Panneau effacé pendant une question ----------
        r = await ev(pg, "let vis = null; const pr = withProgress('Test', async p => { p.set(0.5, 'moitié'); const q = modal('Question', '<p>?</p>', [{ label: 'OK', value: 1, primary: true }]); await new Promise(r => setTimeout(r, 50)); vis = [" + PANEL + ", !!document.querySelector('#progress.paused')]; document.querySelector('.dlg .btn.pri').click(); await q; await new Promise(r => setTimeout(r, 20)); vis.push(" + PANEL + "); });"
                        "await pr; return vis;")
        ok("Le panneau s'efface pendant une boîte de dialogue et revient ensuite", r[0] is None and r[1] is True and r[2] and r[2][1] == "moitié", str(r))
        r = await ev(pg, f"const s = sp('predict', {{ outcome: 'Deces_J28', vars: {VARS}, opts: {{ model: 'gb' }} }}); AN_CACHE.clear(); awKill(); AW.failed = true; const R = await runAnalysisAsync(s); AW.failed = false; return [J(R) === J(runAnalysis0(s)), AW.w === null];")
        ok("Sans calcul en arrière-plan possible (navigateur ou hébergement qui l'interdit) : calcul sur la page, même résultat", r == [True, True], str(r))
        ok("Aucune erreur JavaScript", not pg.errs, str(pg.errs))
        # ---------- 7. Import ----------
        pg = await fresh(b); seen = []
        await pg.evaluate("window.__pgSeen = []; const o = withProgress; withProgress = async (t, fn, op) => o(t, async p => { const s = p.set.bind(p); p.set = (f, d) => { window.__pgSeen.push([t, d]); return s(f, d); }; return fn(p); }, op); 0;")
        await pg.set_input_files('.mode input[data-m="analyse"]', str(HERE / "formats" / "desordre.csv")); await pg.wait_for_selector(".dlg .btn.pri", timeout=30000)
        r = await pg.evaluate("window.__pgSeen.map(x => x[1]).filter(Boolean)")
        ok("Import : étapes affichées (lecture du fichier, types des variables)", any("Lecture de « desordre.csv »" in x for x in r) and any("types des variables" in x for x in r), str(r))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
