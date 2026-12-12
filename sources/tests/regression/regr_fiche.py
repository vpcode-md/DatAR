"""Tests de non-régression du 29/11/2026 (soir) : enregistrement et suivi du projet (fiche, acronyme, étapes, journal,
registre du navigateur, usage rapide, repères selon le type d'étude, texte Méthodes, contexte pour Claude) et aide au
choix des tests (fiches des tests, guide, « i » des formulaires, tests utilisés). Rejoués dans Chrome."""
import asyncio, pathlib, os
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
TMP = pathlib.Path(os.environ.get("TMPDIR", "/tmp")); RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } });"
async def ev(pg, js): return await pg.evaluate("(async () => { " + SP + " " + js + " })()")
async def fresh(b, ctx=None):
    ctx = ctx or await b.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000}); pg = await ctx.new_page(); pg.errs = []
    pg.on("pageerror", lambda e: pg.errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(300); await pg.evaluate("go('projet')"); await pg.wait_for_timeout(100); return pg
async def fill_fiche(pg, titre="Ventilation précoce et pneumopathies acquises sous ventilation", acro=None, obj="Comparer l'incidence des PAVM entre deux stratégies", pt="PAVM à J28"):
    await pg.wait_for_selector("#fi-titre"); await pg.fill("#fi-titre", titre); await pg.dispatch_event("#fi-titre", "change")
    if acro is not None: await pg.fill("#fi-acro", acro)
    await pg.fill("#fi-port", "Dr Test"); await pg.fill("#fi-obj", obj); await pg.fill("#fi-pt", pt)
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); ctx = await b.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000})
        pg = await fresh(b, ctx)
        # ---------- 1. Accueil et enregistrement ----------
        r = await pg.evaluate("[!!document.querySelector('#fi-new'), !!document.querySelector('.mode input[data-m=\"analyse\"]'), document.querySelector('#pname').textContent]")
        ok("Accueil : « Enregistrer un nouveau projet » et ajout direct des données (usage rapide) proposés ensemble", r[0] and r[1], str(r))
        await pg.click("#fi-new"); await pg.wait_for_selector("#fi-titre"); await pg.fill("#fi-titre", "Titre seul"); await pg.click(".dlg .btn.pri")
        await pg.wait_for_selector("text=Fiche incomplète"); miss = await pg.inner_text(".dlg:last-of-type .dlg-b"); await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(200)
        ok("Fiche incomplète : seuls porteur et objectif (et acronyme) sont exigés ; le critère principal reste facultatif ; retour au formulaire", all(k in miss for k in ["objectif", "porteur"]) and "critère de jugement principal" not in miss and await pg.locator("#fi-titre").count() == 1, miss)
        await fill_fiche(pg); await pg.click("#fi-sadd"); await pg.fill(".fi-sec .fi-st", "Durée de ventilation"); await pg.select_option("#fi-nat", "rct"); await pg.select_option("#fi-tem", "pro"); await pg.select_option("#fi-des", "essai_parallele"); await pg.check(".fi-d[value=longitudinales]")
        await pg.fill("#fi-meth", "Comparaison des incidences par test exact de Fisher"); await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("[P.fiche.titre, P.fiche.acronyme, /^\\d{4}-\\d{2}-\\d{2}/.test(P.fiche.date), P.fiche.second.map(s => s.texte), P.fiche.etude.nature, P.fiche.etude.donnees, projName(), document.querySelector('#pname').textContent, registreLire().map(x => x.acronyme), etapesEtat().filter(e => e.done).map(e => e.k)]")
        ok("Enregistrement : titre, acronyme proposé à partir du titre, date automatique, critères secondaires, type d'étude", r[0].startswith("Ventilation") and r[1] == "VPPASV" and r[2] and r[3] == ["Durée de ventilation"] and r[4] == "rct" and r[5] == ["longitudinales"], str(r))
        ok("Acronyme repris dans l'en-tête et comme nom court ; fiche mémorisée dans le registre du navigateur ; étape « projet enregistré » cochée", r[6] == "VPPASV" and r[7].startswith("VPPASV — ") and r[8] == ["VPPASV"] and r[9] == ["fiche"], str(r))
        r = await pg.evaluate("[document.querySelector('#fiche-card .acro').textContent, document.querySelectorAll('.pg-steps .st').length, document.querySelector('.step-h').textContent, projAdvice().map(a => a.t.slice(0, 40)), GUIDELINE()]")
        ok("Page Projet : carte de la fiche, 8 étapes de suivi, « 2. Ajouter les données », repères pour un essai randomisé (CONSORT, mesures répétées)", r[0] == "VPPASV" and r[1] == 8 and "Ajouter les données" in r[2] and any("Essai randomisé" in x for x in r[3]) and any("Mesures répétées" in x for x in r[3]) and r[4] == "CONSORT", str(r))
        # ---------- 2. Ajout des données : la fiche est gardée ----------
        await pg.set_input_files('.mode input[data-m="analyse"]', str(HERE / "formats" / "desordre.csv")); await pg.wait_for_selector(".dlg .btn.pri", timeout=30000); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(500)
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[P.fiche.acronyme, etapesEtat().filter(e => e.done).map(e => e.k), P.fiche.events.map(e => e.t).join(' | '), !!document.querySelector('#fiche-card')]")
        ok("Données ajoutées après l'enregistrement : fiche conservée, étape « données » cochée et datée au journal", r[0] == "VPPASV" and "donnees" in r[1] and "Données ajoutées" in r[2] and r[3], str(r))
        await pg.evaluate("go('std')"); await pg.click("#std-run"); await pg.wait_for_timeout(400)
        ok("Standardisation lancée : étape « qualité des données vérifiée » cochée", "qualite" in await pg.evaluate("etapesEtat().filter(e => e.done).map(e => e.k)"))
        # variable du critère principal liée, analyse correspondante
        await pg.evaluate("go('projet')"); await pg.click("#fi-edit"); await pg.wait_for_selector(".fi-pv"); await pg.select_option(".fi-pv", "Diabete"); await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(300)
        r = await ev(pg, "P.items.push({ ...sp('contingency', { vars: ['Diabete'], group: 'Sexe' }), kind: 'table', id: 'tp', title: 'Diabète' }); return [critOf(P.items[0]), etapesEtat().find(e => e.k === 'princ').done, critBadge(P.items[0]).includes('Critère principal')];")
        ok("Variable du critère principal reliée : l'analyse qui l'utilise est marquée « Critère principal » et l'étape est cochée", r[0]["k"] == "princ" and r[1] and r[2], str(r))
        # ---------- 3. Exports : acronyme dans les noms de fichiers, étape exportée, rechargement ----------
        await pg.evaluate("go('exports')"); await pg.wait_for_timeout(300)
        async with pg.expect_download() as d: await pg.evaluate("exportAll()")
        dl = await d.value; fn = dl.suggested_filename; path = TMP / fn; await dl.save_as(str(path))
        r = await pg.evaluate("[etapesEtat().find(e => e.k === 'export').done, registreLire()[0].fichier, P.fiche.events.some(e => /Classeur complet exporté/.test(e.t))]")
        ok("Classeur complet nommé d'après l'acronyme, étape « exportés » cochée, registre mis à jour", fn == "vppasv_complet.xlsx" and r[0] and r[1] == fn and r[2], str([fn, r]))
        pg2 = await fresh(b, ctx); await pg2.set_input_files('.mode input[data-m="analyse"]', str(path)); await pg2.wait_for_timeout(1500)
        if await pg2.locator(".dlg .btn.pri").count(): await pg2.click(".dlg .btn.pri"); await pg2.wait_for_timeout(500)
        r = await pg2.evaluate("[P.fiche && P.fiche.acronyme, P.fiche && P.fiche.princ.vars, P.fiche && P.fiche.etude.nature, document.querySelector('#pname').textContent.slice(0, 6), registreLire().length]")
        ok("Projet rechargé depuis le classeur exporté : fiche, critères, type d'étude et acronyme restaurés ; registre partagé par le navigateur", r[0] == "VPPASV" and r[1] == ["Diabete"] and r[2] == "rct" and r[3] == "VPPASV" and r[4] >= 1, str(r))
        await pg2.close()
        # ---------- 4. Usage rapide puis enregistrement ----------
        pg3 = await fresh(b); await pg3.set_input_files('.mode input[data-m="analyse"]', str(HERE / "formats" / "desordre.csv")); await pg3.wait_for_selector(".dlg .btn.pri", timeout=30000); await pg3.click(".dlg .btn.pri"); await pg3.wait_for_timeout(400)
        await pg3.evaluate("go('projet')"); await pg3.wait_for_timeout(200)
        r = await pg3.evaluate("[P.fiche.rapide, isRegistered(), document.querySelector('#fiche-card').textContent.includes('Usage rapide'), projAdvice().length, ficheMethodsText()]")
        ok("Usage rapide : données chargées sans fiche, projet « rapide » signalé, sans repères ni texte d'étude", r[0] is True and r[1] is False and r[2] and r[3] == 0 and r[4] == "", str(r))
        await pg3.click("#fi-new"); await fill_fiche(pg3, titre="Audit des antibiothérapies", acro="AUDIT-ATB", obj="Décrire les prescriptions", pt="Conformité aux recommandations"); await pg3.select_option("#fi-nat", "qualite"); await pg3.click(".ov:last-child .dlg .btn.pri"); await pg3.wait_for_timeout(300)
        r = await pg3.evaluate("[P.fiche.rapide, P.name, projName(), P.fiche.events.map(e => e.t).join(' | ')]")
        ok("Usage rapide enregistré ensuite : fiche complète, nom du projet = acronyme, journal conservé", r[0] is False and r[1] == "AUDIT-ATB" and r[2] == "AUDIT-ATB" and "à partir d'un usage rapide" in r[3], str(r))
        await pg3.close()
        # ---------- 5. Démonstration : texte Méthodes, contexte pour Claude, repères ----------
        pg = await fresh(b); await pg.click("#pj-demo"); await pg.wait_for_timeout(400)
        r = await ev(pg, "const it = { ...sp('desc', { vars: ['Age'] }), kind: 'table', id: 'x' }; const m = methodsText([it]); return [m.startsWith(\"L'étude LACTA-DEMO est une étude observationnelle rétrospective monocentrique (cohorte).\"), /critère de jugement principal était : Décès à J28/.test(m), /recommandations STROBE/.test(m), !/définie a priori/.test(m) && protocolBoxHTML([it]).includes('Méthode prévue au protocole')];")
        ok("Texte Méthodes : présentation de l'étude, critères et recommandations (STROBE) en tête ; méthode prévue dans l'encadré séparé, non recopiée (A32)", all(r), str(r))
        await pg.evaluate("go('api')"); await pg.wait_for_timeout(300); await pg.click("#api-l1"); await pg.wait_for_timeout(300)
        md = await pg.inner_text("#api-l1o pre")
        ok("Fiche de structure pour Claude : contexte de l'étude joint, variables remplacées par leurs alias, titre omis (aucune donnée de patient)", "Contexte de l'étude" in md and "Décès à J28 (variable V" in md and "Lactate à l'admission et mortalité" not in md and "LACTA-DEMO" in md and "Repères méthodologiques" in md, md[:500])
        await pg.uncheck("#api-al"); await pg.click("#api-l1"); await pg.wait_for_timeout(300); md2 = await pg.inner_text("#api-l1o pre")
        await pg.uncheck("#api-ctx"); await pg.click("#api-l1"); await pg.wait_for_timeout(300); md3 = await pg.inner_text("#api-l1o pre")
        ok("Sans alias : titre et noms de variables en clair ; contexte retirable", "Lactate à l'admission et mortalité" in md2 and "(variable Deces_J28)" in md2 and "Contexte de l'étude" not in md3, md2[:300])
        r = await ev(pg, "const F = P.fiche; const base = projAdvice().length; F.etude.donnees = ['appariees', 'survie', 'grappes', 'comptages']; F.hyp.type = 'non_inferiorite'; F.hyp.marge = '5 %'; const t = projAdvice().map(a => a.t).join(' | '); F.etude.nature = 'diag'; const g = GUIDELINE(); F.etude.nature = 'predictif'; const g2 = GUIDELINE(); return [base, ['tests appariés', 'Kaplan-Meier', 'effet centre', 'Poisson', 'marge 5 %'].map(k => t.includes(k)), g, g2];")
        ok("Repères adaptés : données appariées, survie, centres, comptages, non-infériorité ; recommandations STARD et TRIPOD selon la nature", r[0] >= 4 and all(r[1]) and r[2] == "STARD" and r[3] == "TRIPOD+AI", str(r))
        # ---------- 6. Aide au choix des tests ----------
        r = await ev(pg, "const F = ['l', 'f', 'd', 'i', 'q', 'n', 's', 'r']; const bad = Object.entries(TKB).filter(([k, e]) => F.some(f => !e[f])).map(([k]) => k); const gk = [...new Set(GUIDE().flatMap(g => g.k))].filter(k => !TKB[k]); const ga = GUIDE().filter(g => !ANALYSES[g.a]).length; const ta = Object.values(TKB).filter(e => e.a && !ANALYSES[e.a]).length; return [Object.keys(TKB).length, bad, gk, ga, ta, GUIDE_OBJ().length];")
        ok(f"Fiches des tests complètes ({r[0]} fiches : description, intérêt, quand l'utiliser, quand il n'est pas licite, seuils, interprétation) ; guide cohérent ({r[5]} objectifs)", r[0] >= 60 and r[1] == [] and r[2] == [] and r[3] == 0 and r[4] == 0, str(r))
        r = await ev(pg, """const V = ['Age', 'Groupe', 'Lactate', 'Choc_septique', 'Sexe']; const specs = [sp('desc', { vars: ['Age','Sexe'], group: 'Groupe' }), sp('compare', { vars: ['Age','Lactate'], group: 'Groupe' }), sp('compare', { vars: ['Age'], group: 'Sexe' }), sp('contingency', { vars: ['Sexe'], group: 'Groupe' }), sp('corr', { vars: ['Age','Lactate','Poids'] }), sp('logit', { group: 'Choc_septique', vars: ['Age','Lactate'] }),
          sp('surv', { time: 'Suivi_j', vars: ['Age'], group: 'Groupe', opts: { status: 'Deces_J90', show: 'both' } }), sp('roc', { vars: ['Lactate', 'Age'], group: 'Deces_J28' }), sp('reg', { outcome: 'Lactate_J3', vars: ['Age'] }), sp('long', { vars: ['Lactate', 'Lactate_J1', 'Lactate_J3'] }), sp('long', { vars: ['Lactate', 'Lactate_J3'] }), sp('mixed', { level: 'Suivi', outcome: 'SOFA', time: 'Jour', group: 'Recueil:Groupe', opts: { model: 'lmm_rs' } }),
          sp('select', { outcome: 'Deces_J28', vars: V }), sp('predict', { outcome: 'Deces_J28', vars: V, opts: { model: 'rf' } }), sp('cluster', { vars: ['Age','Lactate','Poids'] }), sp('impute', { vars: ['Age','Lactate','Lactate_J1','Poids','Groupe'] }), sp('subgroup', { outcome: 'Deces_J28', group: 'Groupe', vars: ['Sexe'] }), sp('ps', { group: 'Groupe', outcome: 'Deces_J28', vars: ['Age','Sexe'] }), sp('concord', { vars: ['Lactate'], group: 'Lactate_J1' })];
          const all = new Set(); specs.forEach(s => [...(runAnalysis(s).tags || [])].forEach(t => all.add(t))); const generic = ['surv', 'sg_logit', 'ps_effect', 'filter', 'missing', 'flow', 'cl_multi', 'long']; const un = [...all].filter(t => !generic.includes(t) && !kbKey(t)); return [all.size, un];""")
        ok(f"Chaque test ou méthode employé par les analyses a sa fiche ({r[0]} étiquettes de méthode examinées)", r[1] == [], str(r))
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        await pg.evaluate("AN.spec = { ...defaultSpec('compare'), vars: ['Age', 'Lactate'], group: 'Groupe', opts: { ...defaultSpec('compare').opts, test: 'mwu' } }; renderTables();"); await pg.wait_for_timeout(600)
        r = await pg.evaluate("[document.querySelector('select[data-o=\"test\"] + .kbi') && document.querySelector('select[data-o=\"test\"] + .kbi').dataset.kb, [...document.querySelectorAll('.tests-used .kbi')].map(b => b.dataset.kb), !!document.querySelector('.pj-adv'), !!document.querySelector('#an-tinfo')]")
        ok("Onglet Tableaux : « i » à côté du test choisi (Mann-Whitney), tests utilisés sous le résultat, repères du projet, tests de l'analyse", r[0] == "mwu" and "mwu" in r[1] and r[2] and r[3], str(r))
        await pg.select_option('select[data-o="test"]', "welch"); await pg.wait_for_timeout(200)
        ok("Le « i » suit le choix du test (Welch)", await pg.evaluate("document.querySelector('select[data-o=\"test\"] + .kbi').dataset.kb") == "welch")
        await pg.click('select[data-o="test"] + .kbi'); await pg.wait_for_selector("dl.kb"); kb = await pg.inner_text(".ov:last-child .dlg")
        ok("Fiche d'un test : description, intérêt, quand l'utiliser, quand il n'est pas licite, seuils habituels, interprétation", all(k in kb for k in ["Description", "Intérêt", "Quand l'utiliser", "Quand il n'est pas licite", "Seuils habituellement retenus", "Interprétation", "Welch"]), kb[:200])
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        await pg.click("#an-guide"); await pg.wait_for_selector("table.guide"); txt = await pg.inner_text(".ov:last-child .dlg")
        n_all = await pg.locator("table.guide tbody tr").count(); await pg.select_option("#gd-obj", "survie"); await pg.wait_for_timeout(100); n_sv = await pg.locator("table.guide tbody tr").count()
        ok("Guide « Quel test choisir ? » : suggestion d'après les variables choisies, repères du projet, filtre par objectif", "D'après les variables choisies" in txt and "Âge" in txt and "Repères liés au projet" in txt and n_all > 30 and n_sv == 2, str([n_all, n_sv]))
        await pg.click("table.guide [data-ga]"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("[AN.spec.type, document.querySelectorAll('.ov').length]")
        ok("« Configurer » prépare l'analyse choisie (survie) et ferme le guide", r == ["surv", 0], str(r))
        ok("Aucune erreur JavaScript", not pg.errs, str(pg.errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
