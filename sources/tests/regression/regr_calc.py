"""Tests de non-régression du 29/11/2026 (nuit) : onglet « Variables calculées » (formules, scores à points, scores usuels
SOFA, IGS II, EuroSCORE II…), dictionnaire, journal, recalcul, suppression, texte Méthodes et état du projet. Rejoués dans Chrome."""
import asyncio, pathlib, os
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def ev(pg, js): return await pg.evaluate("(() => { " + js + " })()")
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1400, "height": 1000}); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(250)
        await pg.set_input_files('.mode input[data-m="analyse"]', str(HERE / "formats" / "reanimation.csv"))
        await pg.wait_for_selector(".dlg .btn.pri", timeout=30000); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(400)
        ok("Onglet « Variables calculées » dans le groupe Données, après Standardisation", await ev(pg, "const a = [...document.querySelectorAll('#nav a')].map(x => x.id); return a.indexOf('nav-calc') === a.indexOf('nav-std') + 1;"))
        await ev(pg, "go('calc')"); await pg.wait_for_timeout(300)
        # ---------- Formule : modèle IMC ----------
        r = await ev(pg, "return [CV.tpl, CV.tv.poids, CV.tv.taille, CV.tu.taille, CV.formula, document.querySelector('#cv-prev').textContent];")
        ok("Modèle IMC : poids et taille reconnus, unité (cm) proposée, formule écrite, aperçu", r[0] == "imc" and r[1] == "Poids" and r[2] == "Taille" and r[3] == "cm" and "/ 100" in r[4] and "6 valeur(s) calculée(s) sur 6" in r[5], str(r))
        await pg.fill("#cv-n", "IMC_calc"); await pg.click("#cv-go"); await pg.wait_for_timeout(300)
        r = await ev(pg, "const t = P.tables[P.cible]; const d = dico(P.cible, 'IMC_calc'); return [t.cols.includes('IMC_calc'), t.rows.map(r => r.IMC_calc), d && d.Regle_derivation, d && d.Unite, d && d.Nature, P.log.slice(-1)[0].Nouvelle_valeur, (P.calcs || []).length];")
        exp = [round(w / (h / 100) ** 2 + 1e-12, 1) for w, h in [(70, 175), (58, 162), (64, 158), (92, 180), (81, 172), (55, 165)]]
        ok("IMC créé : valeurs exactes, règle au dictionnaire, unité, nature, journal, définition gardée", r[0] and r[1] == exp and "`Poids`" in r[2] and r[3] == "kg/m²" and r[4] == "continue" and r[5] == "(variable créée)" and r[6] == 1, str(r))
        # ---------- Formule libre ----------
        await pg.select_option("#cv-tpl", "libre"); await pg.wait_for_timeout(200)
        await pg.fill("#cv-f", "Poidz + 1"); await pg.wait_for_timeout(500)
        ok("Formule erronée : message clair (variable inconnue), sans création", "inconnue" in await pg.inner_text("#cv-prev") and await pg.locator("#cv-prev [role=alert]").count() == 1)
        await pg.fill("#cv-f", 'Age > 70 et Ventilation = "oui"'); await pg.fill("#cv-n", "Age70_VM"); await pg.wait_for_timeout(400); await pg.click("#cv-go"); await pg.wait_for_timeout(300)
        r = await ev(pg, "return [P.tables[P.cible].rows.map(r => r.Age70_VM), dico(P.cible, 'Age70_VM').Nature, dico(P.cible, 'Age70_VM').Valeurs_autorisees];")
        ok("Formule libre logique → variable binaire Oui/Non (et, comparaison de texte sans casse)", r[0] == ["Oui", "Non", "Oui", "Non", "Non", "Non"] and r[1] == "binaire" and r[2] == "Oui|Non", str(r))
        # ---------- Score à points ----------
        await pg.click('[data-cvm="points"]'); await pg.wait_for_timeout(200)
        await pg.select_option("#cv-pv-0", "Age"); await pg.select_option("#cv-po-0", ">"); await pg.fill("#cv-pa-0", "65"); await pg.fill("#cv-pp-0", "2")
        await pg.click("#cv-padd"); await pg.wait_for_timeout(150); await pg.select_option("#cv-pv-1", "FC"); await pg.select_option("#cv-po-1", "≥"); await pg.fill("#cv-pa-1", "100"); await pg.fill("#cv-pp-1", "1")
        await pg.fill("#cv-pn", "Mon_score"); await pg.wait_for_timeout(400); await pg.click("#cv-go"); await pg.wait_for_timeout(300)
        r = await ev(pg, "return P.tables[P.cible].rows.map(r => r.Mon_score);")
        ok("Score à points (âge > 65 : 2 ; FC ≥ 100 : 1 ; manquant = 0)", r == [3, 0, 3, 2, 0, 1], str(r))
        # ---------- IGS II ----------
        await pg.click('[data-cvm="score"]'); await pg.wait_for_timeout(200); await pg.select_option("#cv-s", "igs2"); await pg.wait_for_timeout(300)
        r = await ev(pg, "const m = k => CV.smap['igs2.' + k] || {}; return [m('age').v, m('fio2').v, m('fio2').u, m('uree').u, m('bili').u, m('diurese').u, m('vent').yes, m('adm').lv, m('temp').v, m('k').v, m('hco3').v];")
        ok("IGS II : variables reconnues, unités proposées (FiO2 en %, urée en mmol/L, bilirubine en µmol/L), oui/non et types d'admission repérés",
           r[0] == "Age" and r[1] == "FiO2" and r[2] == "pct" and r[3] == "mmol" and r[4] == "umol" and r[5] == "ml" and r[6] == ["Oui"] and r[7] == {"Chirurgie programmée": "prog", "Chirurgie urgente": "urg", "Médicale": "med"} and r[8] == "Temperature" and r[9] == "Kaliemie" and r[10] == "HCO3", str(r))
        await pg.click("#cv-go"); await pg.wait_for_timeout(300)
        r = await ev(pg, "const t = P.tables[P.cible]; return [t.rows[0].IGS2, t.rows[0].IGS2_mortalite_predite, t.rows[3].IGS2, dico(P.cible, 'IGS2').Regle_derivation, dico(P.cible, 'IGS2').Unite];")
        ok("IGS II créé : 70 points et mortalité prédite 83,8 % (exemple publié) ; ligne avec FC manquante non calculée ; référence au dictionnaire", r[0] == 70 and r[1] == 83.8 and r[2] is None and "Le Gall" in r[3] and r[4] == "points", str(r))
        # ---------- SOFA avec sous-scores ----------
        await pg.select_option("#cv-s", "sofa"); await pg.wait_for_timeout(300); await pg.check("#cv-ss"); await pg.wait_for_timeout(200)
        r = await ev(pg, "const m = k => CV.smap['sofa.' + k] || {}; return [m('nad').v, m('plaq').u, m('creat').u, m('pam').v];")
        ok("SOFA : noradrénaline, plaquettes (G/L), créatinine (µmol/L) et PAM reconnues", r == ["Noradrenaline", "gl", "umol", "PAM"], str(r))
        await pg.click("#cv-go"); await pg.wait_for_timeout(300)
        r = await ev(pg, "const t = P.tables[P.cible]; return [t.rows[0].SOFA, t.rows[0].SOFA_cardiovasculaire, t.rows[0].SOFA_respiratoire, t.rows[0].SOFA_renal, t.cols.filter(c => c.startsWith('SOFA')).length];")
        ok("SOFA créé : 15 points (cardiovasculaire 4, respiratoire 3, rénal 3) et 6 colonnes de sous-scores", r == [15, 4, 3, 3, 7], str(r))
        # ---------- EuroSCORE II : entrées manquantes signalées ----------
        await pg.select_option("#cv-s", "euroscore2"); await pg.wait_for_timeout(300)
        t = await pg.inner_text("#cv-prev")
        ok("EuroSCORE II sans les variables cardiaques : 0 valeur calculée et entrées non associées listées", "0 valeur(s) calculée(s)" in t and "non associées" in t and "FEVG" in t, t[:300])
        # ---------- Recalcul ----------
        await ev(pg, "setCell(P.cible, 0, 'FC', '50', 'Test'); renderCalc();"); await pg.wait_for_timeout(200)
        i = await ev(pg, "return P.calcs.findIndex(c => c.name === 'IGS2');"); await pg.click(f'[data-crec="{i}"]'); await pg.wait_for_timeout(300)
        r = await ev(pg, "return [P.tables[P.cible].rows[0].IGS2, P.log.slice(-1)[0].Nouvelle_valeur];")
        ok("Recalculer : FC corrigée à 50 → IGS II 68 ; recalcul inscrit au journal avec le nombre de valeurs modifiées", r[0] == 68 and "recalculée" in r[1] and "2 valeur(s)" in r[1], str(r))
        # ---------- Méthodes, état ----------
        r = await ev(pg, "const m = methodsText([]); return [m.includes('IGS2 (Le Gall'), m.includes('Vincent JL'), m.includes('IMC_calc = '), m.includes(\"n'a pas été calculé\")];")
        ok("Texte Méthodes : scores avec leurs références, traitement des manquants, règles des variables dérivées", all(r), str(r))
        r = await ev(pg, "const s = JSON.parse(stateJSON()); const n0 = s.calcs.length; P.calcs = []; restoreState(JSON.stringify(s)); return [n0, P.calcs.length, P.calcs.map(c => c.name).join(',')];")
        ok("État du projet : définitions sauvegardées dans le classeur et relues", r[0] == 5 and r[1] == 5, str(r))
        # ---------- Suppression ----------
        await ev(pg, "renderCalc();"); await pg.wait_for_timeout(200)
        i = await ev(pg, "return P.calcs.findIndex(c => c.name === 'SOFA');"); await pg.click(f'[data-cdel="{i}"]'); await pg.wait_for_selector(".dlg .btn.pri"); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(300)
        r = await ev(pg, "const t = P.tables[P.cible]; return [t.cols.filter(c => c.startsWith('SOFA')).length, !!dico(P.cible, 'SOFA'), P.calcs.some(c => c.name === 'SOFA'), P.log.slice(-1)[0].Nouvelle_valeur];")
        ok("Supprimer : SOFA et ses sous-scores retirés de la table et du dictionnaire, suppression au journal", r == [0, False, False, "(variable supprimée)"], str(r))
        # ---------- Remplacement d'une colonne existante ----------
        await pg.click('[data-cvm="formule"]'); await pg.wait_for_timeout(200); await pg.select_option("#cv-tpl", "libre"); await pg.wait_for_timeout(200)
        await pg.fill("#cv-f", "PAS - 10"); await pg.fill("#cv-n", "PAM"); await pg.click("#cv-go"); await pg.wait_for_selector(".dlg .btn"); ok("Nom déjà pris (PAM) : confirmation avant de remplacer", "Remplacer" in await pg.inner_text(".dlg"))
        await pg.click(".dlg .btn:not(.pri)"); await pg.wait_for_timeout(200)
        ok("Analyse sur une variable calculée : Tableau descriptif avec IGS2 par type d'admission", await ev(pg, "const R = runAnalysis({ ...defaultSpec('desc'), vars: ['IGS2', 'IMC_calc'], group: 'Ventilation' }); return !R.error && R.rows.length >= 2;"))
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
