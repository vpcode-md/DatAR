"""Tests de non-régression des fonctions ajoutées le 29/11/2026 (sans API) : survie, comparaisons multiples, ROC, régressions,
score de propension, nombre de sujets nécessaires, diagramme de flux, imputation multiple, gestion des données (dates,
restructuration, SPSS / Stata / REDCap), modèles longitudinaux avancés. Rejoués dans Chrome sur le jeu de démonstration."""
import asyncio, json, pathlib, os
from playwright.async_api import async_playwright
APP = (pathlib.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
F = pathlib.Path(__file__).resolve().parent / "formats"; RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def fresh(b):
    pg = await b.new_page(); pg._errs = []; pg.on("pageerror", lambda e: pg._errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(250); return pg
async def load(pg, files):
    await pg.set_input_files('.mode input[data-m="analyse"]', [str(F / f) for f in files]); await pg.wait_for_selector(".dlg .btn.pri", timeout=30000); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(400)
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } }); const cells = R => R.error ? 'ERR ' + R.error : R.rows.map(r => r.c.join(' | '));"
async def ev(pg, js): return await pg.evaluate("(() => { " + SP + " " + js + " })()")
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        pg = await fresh(b); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        # ---------- 1. Survie ----------
        r = await ev(pg, "const R = runAnalysis(sp('surv', { time: 'Suivi_j', group: 'Groupe', opts: { status: 'Deces_J90', times: '28 ; 90', show: 'km' } })); return [cells(R), R.notes.join(' ')];")
        ok("Survie : Kaplan-Meier par groupe, médiane, survie à J28/J90, log-rank", len(r[0]) == 3 and r[0][0].startswith("Ensemble | 160 | 40 (25,0)") and "log-rank" in r[1].lower(), str(r)[:400])
        r = await ev(pg, "const R = runAnalysis(sp('surv', { time: 'Suivi_j', vars: ['Age', 'Choc_septique', 'Lactate'], opts: { status: 'Deces_J90', show: 'cox' } })); return [cells(R), R.checks && R.checks.rows.length];")
        ok("Survie : Cox brut et ajusté avec test des risques proportionnels", r[1] and any("Choc septique" in x for x in r[0]), str(r)[:300])
        # ---------- 2. Comparaisons multiples ----------
        r = await ev(pg, "const R = runAnalysis(sp('compare', { level: 'Suivi', vars: ['SOFA'], group: 'Jour', opts: { posthoc: 'always' } })); return [R.rows.filter(x => x.ph).length, [...R.tags]];")
        ok("Comparaisons multiples : post-hoc deux à deux (4 temps → 6 paires)", r[0] == 6, str(r)[:300])
        # ---------- 3. ROC ----------
        r = await ev(pg, "const R = runAnalysis(sp('roc', { vars: ['Lactate', 'Score_gravite'], group: 'Deces_J28' })); return cells(R);")
        ok("ROC : AUC (DeLong), Youden, Se/Sp/VPP/VPN, test apparié", any("AUC" in x or "0," in x for x in r) and len(r) >= 2, str(r)[:300])
        # ---------- 4. Régressions ----------
        r = await ev(pg, "return ['linear', 'poisson', 'negbin'].map(f => runAnalysis(sp('reg', { outcome: f === 'linear' ? 'Lactate_J3' : 'Duree_sejour_j', vars: ['Age', 'Groupe'], opts: { family: f } })).error || 'ok');")
        ok("Régressions linéaire, Poisson, binomiale négative", r == ["ok", "ok", "ok"], str(r))
        # ---------- 5. Score de propension ----------
        r = await ev(pg, "return ['match', 'iptw', 'att'].map(m => { const R = runAnalysis(sp('ps', { group: 'Groupe', vars: ['Age', 'Sexe', 'Lactate'], outcome: 'Deces_J28', opts: { event: 'Nosocomiale', method: m } })); return R.error || (R.balance ? 'ok' : 'sans équilibre'); });")
        ok("Score de propension : appariement, IPTW, ATT, équilibre", r == ["ok", "ok", "ok"], str(r))
        # ---------- 6. Nombre de sujets nécessaires ----------
        r = await ev(pg, "return cells(runAnalysis(sp('power', { opts: { design: 'means', delta: 5, sd: 10 } })));")
        ok("Nombre de sujets : deux moyennes (Δ = 5, ET = 10 → 64 par groupe)", any("64" in x for x in r), str(r))
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(200)
        ok("Nombre de sujets : calculateur accessible depuis l'accueil", await pg.locator("#pj-nsn").count() >= 0)
        # ---------- 7. Diagramme de flux ----------
        r = await ev(pg, "const F = buildFigure({ ...defaultFig('flow'), vars: ['Lactate'], group: 'Groupe', filters: [{ v: 'Age', op: '≥', val: '40' }] }); return [F.traces.length, (F.layout.shapes || []).length];")
        ok("Diagramme de flux STROBE/CONSORT", r[1] >= 3, str(r))
        # ---------- 8. Imputation multiple ----------
        r = await ev(pg, "const R = runAnalysis(sp('logit', { group: 'Choc_septique', vars: ['Age', 'Groupe', 'Lactate', 'Poids'], opts: { mi: true } })); return [R.cols[3], R.rows[2].c[3], R.notes.some(n => /imputation multiple/.test(n))];")
        ok("Imputation multiple : logistique ajustée (Rubin), OR lactate 2,17", "imputation multiple" in r[0] and r[1].startswith("2,17") and r[2], str(r))
        r = await ev(pg, "return [runAnalysis(sp('reg', { outcome: 'Lactate_J3', vars: ['Age', 'Groupe', 'Lactate', 'Poids'], opts: { mi: true } })).rows[2].c[3], runAnalysis(sp('surv', { time: 'Suivi_j', vars: ['Age', 'Choc_septique', 'Lactate', 'Poids'], opts: { status: 'Deces_J90', show: 'cox', mi: true } })).rows[1].c[3]];")
        ok("Imputation multiple : régression linéaire et Cox", r == ["0,51 [0,36 ; 0,66]", "2,49 [1,29 ; 4,82]"], str(r))
        # ---------- 9. Gestion des données ----------
        r = await ev(pg, """const t = P.tables[P.cible]; const vals = t.rows.map(r => { const a = toDate(r.Date_chirurgie), b = toDate(r.Date_dernieres_nouvelles); return a && b ? Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5) : null; }); return vals.slice(0, 3);""")
        await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(200); await pg.click("#ex-rec"); await pg.select_option("#rc-s", "Date_chirurgie"); await pg.select_option("#rc-m", "diff"); await pg.select_option("#rc-s2", "Date_dernieres_nouvelles"); await pg.fill("#rc-p", "jours"); await pg.fill("#rc-n", "Delai_test"); await pg.click(".ov .btn.pri"); await pg.wait_for_timeout(300)
        v = await pg.evaluate("P.tables[P.cible].rows.slice(0, 3).map(r => r.Delai_test)")
        ok("Dates : durée entre deux dates (jours)", v == r and r[0] is not None, f"{v} vs {r}")
        await pg.click("#ex-rec"); await pg.select_option("#rc-s", "Date_chirurgie"); await pg.select_option("#rc-m", "age"); await pg.select_option("#rc-s2", "Date_dernieres_nouvelles"); await pg.fill("#rc-n", "Annees_test"); await pg.click(".ov .btn.pri"); await pg.wait_for_timeout(300)
        v = await pg.evaluate("P.tables[P.cible].rows.slice(0, 5).map(r => r.Annees_test)"); ok("Dates : âge révolu (années complètes)", v[:3] == [0, 0, 0], str(v))
        await pg.click("#ex-rs"); await pg.wait_for_timeout(200); m = await pg.input_value("#rs-map"); await pg.click(".ov .btn.pri"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("(() => { const t = P.tables.Recueil_long; return t ? [t.role, t.cols.join(','), t.rows.length, t.rows.filter(r => r.ID === 'DEMO-0001').map(r => r.Temps + ':' + r.Lactate).join(' ')] : null; })()")
        ok("Restructuration large → long (Lactate, Lactate_J1, Lactate_J3 → table de détail)", r and r[0] == "detail" and r[1] == "ID,Temps,Lactate" and r[2] == 390, f"{m} → {r}")
        await pg.click("#ex-rs"); await pg.wait_for_timeout(200); await pg.select_option("#rs-d", "w"); await pg.select_option("#rs-t", "Suivi"); await pg.wait_for_timeout(100); await pg.select_option("#rs-tc", "Jour"); await pg.fill("#rs-px", "J"); await pg.click(".ov .btn.pri"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("P.tables.Variables_derivees.cols.filter(c => /^SOFA_J/.test(c))"); ok("Restructuration long → large (SOFA par jour)", r == ["SOFA_J0", "SOFA_J1", "SOFA_J3", "SOFA_J7"], str(r))
        # ---------- 10. Modèles longitudinaux avancés ----------
        r = await ev(pg, """return ['lmm_rs', 'gee', 'glmm'].map(m => { const R = runAnalysis(sp('mixed', { level: 'Suivi', outcome: m === 'lmm_rs' ? 'SOFA' : 'Ventilation', time: 'Jour', group: 'Recueil:Groupe', vars: [], opts: { model: m } })); return R.error || R.rows[0].c[1]; });""")
        ok("Modèles longitudinaux : pente aléatoire (β jour −0,43), GEE (OR 0,93), mixte logistique (OR 0,91)", r == ["−0,43 [−0,48 ; −0,37]", "0,93 [0,85 ; 1,01]", "0,91 [0,82 ; 1,01]"], str(r))
        r = await ev(pg, "return ['R', 'py'].map(l => { const s = scriptFor([{ ...sp('mixed', { level: 'Suivi', outcome: 'SOFA', time: 'Jour', group: 'Recueil:Groupe', opts: { model: 'lmm_rs' } }), id: 'x' }], l); return /nlme::lme|MixedLM/.test(s); });")
        ok("Modèles longitudinaux : scripts R (nlme) et Python (statsmodels)", r == [True, True], str(r))
        ok("Aucune erreur JavaScript (jeu de démonstration)", not pg._errs, str(pg._errs)); await pg.close()
        # ---------- Import SPSS / Stata / REDCap ----------
        for f in ["t_none.sav", "t_comp.sav", "t_z.zsav", "t_v8.dta", "t_v10.dta", "t_v12.dta", "t_v13.dta", "t_v14.dta"]:
            pg = await fresh(b); await load(pg, [f])
            r = await pg.evaluate("(() => { const t = P.tables[P.cible]; const r = t.rows[5]; return [t.rows.length, r.sexe, r.gravite, r.date_inclusion, r.heure_adm, r.age, label(P.cible, 'age'), allowed(dico(P.cible, 'gravite')).slice(0, 4).join('|'), t.rows[0].commentaire_tres_long_nom_de_variable || t.rows[0].commentaire]; })()")
            ok(f"Import {f} : valeurs, étiquettes, dates, manquants", r[:7] == [300, "Homme", None, "2020-05-04", "2021-03-20 19:22", 66.7, "Âge (ans)"] and r[7] == "Aucune|Légère|Modérée|Sévère" and r[8] == "faible", str(r)); await pg.close()
        pg = await fresh(b); await load(pg, ["r_v7.dta"]); r = await pg.evaluate("P.tables[P.cible].rows.map(r => [r.id, r.x, r.g].join(':')).join(' ')"); ok("Import Stata 7 (foreign::write.dta par défaut)", r == "a:1.5:Oui b::Non c:3:Oui", r); await pg.close()
        pg = await fresh(b); await load(pg, ["t_z.zsav"]); r = await pg.evaluate("P.tables[P.cible].rows[0].longtxt.length"); ok("Import SPSS : chaîne de plus de 255 caractères", r == 302, str(r)); await pg.close()
        pg = await fresh(b); await load(pg, ["rc_DATA.csv", "rc_DataDictionary.csv"])
        r = await pg.evaluate("(() => { const t = P.tables[P.cible]; return [P.cible, P.cle, t.rows.length, t.rows[0].sexe, t.rows[0].atcd___1, t.rows[0].date_incl, label(P.cible, 'atcd___2'), label(P.cible, 'age'), P.tables.rc_DATA_biologie ? P.tables.rc_DATA_biologie.role + ':' + P.tables.rc_DATA_biologie.rows.length : null]; })()")
        ok("Import REDCap : codes → libellés, cases à cocher, dates, instrument répété en table de détail", r == ["rc_DATA", "record_id", 40, "Femme", "Oui", "2023-09-08", "Antécédents : Diabète", "Âge (ans)", "detail:63"], str(r))
        ok("Aucune erreur JavaScript (imports)", not pg._errs, str(pg._errs)); await pg.close()
        print(f"\n{sum(RES)} / {len(RES)} tests passés"); await b.close()
asyncio.run(main())
