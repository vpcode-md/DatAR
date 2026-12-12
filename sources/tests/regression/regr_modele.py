"""Tests de non-régression du 30/11/2026 : fusion vers une base unique à partir d'un modèle vide.
- Modèle détecté parmi les fichiers déposés (ou déposé à part, ou fabriqué à partir des sources) ;
- schéma (cercles : fichier, variable d'association, table de correspondance ; flèches vers la base unique) ;
- associations automatiques (même nom), aperçu des cellules, choix modifiable et tracé, règles d'agrégation, concordance ;
- base unique = nouvelle version (une table, une ligne par patient), dictionnaire, reconstruction (corrections réappliquées),
  export CSV, rapport, classeur, dossier du projet, Méthodes ; conversion d'un projet à plusieurs tables ; menu par étapes.
Fichiers d'exemple synthétiques (exemples/2_fusion_*)."""
import asyncio, pathlib, os, json, re, io, sys, csv
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent; EX = HERE.parents[2] / "exemples"
MOCK = re.search(r'MOCK = """(.*?)"""', (HERE / "regr_projets.py").read_text(encoding="utf-8"), re.S).group(1)
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
FILES = ["2_fusion_baseA_reference.xlsx", "2_fusion_baseB_avec_correspondance_IPP.xlsx", "2_fusion_microbiologie_detail.csv"]
A, B, MI = "2_fusion_baseA_reference", "2_fusion_baseB_avec_correspondance_IPP_Sheet1", "2_fusion_microbiologie_detail"
async def wizard(pg):
    await pg.wait_for_selector(".dlg #fw-ref")
    await pg.evaluate("""() => { const tr = [...document.querySelectorAll('tr[data-t]')].find(t => t.dataset.t.endsWith('_Sheet1')); const m = tr.querySelector('.fw-m'); m.value = [...m.options].find(o => o.value.includes('Correspondance')).value; m.dispatchEvent(new Event('change'));
      tr.querySelector('.fw-mf').value = 'IPP'; tr.querySelector('.fw-mt').value = 'ID_etude'; tr.querySelector('.fw-k').value = 'IPP'; [...document.querySelectorAll('tr[data-t]')].find(t => t.dataset.t.includes('Correspondance')).querySelector('.fw-k').value = ''; }""")
    await pg.click(".dlg .dlg-f button.pri"); await pg.wait_for_timeout(700)
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True); await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#disc-ok")
        # ---------- 0. menu par étapes ----------
        nav = await pg.evaluate("[[...document.querySelectorAll('#nav .ngt')].map(x => x.firstChild.textContent), document.querySelector('#nav-modele').title, [...document.querySelectorAll('#nav a')].map(a => a.id).slice(0, 4)]")
        ok("Menu latéral par étapes numérotées (Projet, Constituer la base, Préparer, Protéger, Analyser, Résultats, Application) avec description au survol", nav[0][:6] == ["1. Projet", "2. Constituer la base", "3. Préparer les données", "4. Protéger", "5. Analyser", "6. Résultats"] and "base unique" in nav[1] and nav[2] == ["nav-projets", "nav-projet", "nav-plan", "nav-modele"], str(nav))
        # ---------- 1. modèle détecté parmi les fichiers ----------
        await pg.set_input_files('.mode input[data-m="fusion"]', [str(EX / f) for f in FILES + ["2_fusion_modele_vide.csv"]])
        await pg.wait_for_selector(".dlg input[name=mda-m]"); dlg = await pg.inner_text(".dlg")
        ok("Fusion : étape « modèle » d'abord ; fichier vide détecté parmi les fichiers déposés", "Fichier modèle détecté" in dlg and "2_fusion_modele_vide" in dlg and "(9 colonnes)" in dlg and "fabriquer" in dlg, dlg[:300])
        await pg.click(".dlg .dlg-f button.pri"); await pg.wait_for_selector(".dlg #fw-ref")
        r = await pg.evaluate("[P.order.some(n => /modele/.test(n)), P.modele.cols, P.modele.nom, [...document.querySelectorAll('#fw-ref option')].map(o => o.value).some(v => /modele/.test(v))]")
        ok("Modèle retiré des tables (pas une source) ; colonnes du modèle gardées ; base nommée d'après le modèle", not r[0] and r[1] == ["ID_etude", "Age", "Sexe", "Groupe", "Poids", "Lactate", "Deces", "Germe", "Delai_h"] and r[2] == "Base_fusion" and not r[3], str(r))
        await wizard(pg)
        btn = await pg.evaluate("[...document.querySelectorAll('.dlg-f button')].map(b => b.textContent)")
        ok("Résultat de l'appariement : bouton « Associer les colonnes du modèle »", btn[0] == "Associer les colonnes du modèle", str(btn))
        await pg.click(".dlg .dlg-f button.pri"); await pg.wait_for_timeout(800)
        # ---------- 2. schéma ----------
        D = await pg.evaluate("(() => { const s = document.querySelector('.md-diag svg'); return { cur: CUR, n: s.querySelectorAll('.md-n').length, txt: [...s.querySelectorAll('text')].map(t => t.textContent).join(' | '), ref: s.querySelectorAll('.md-n.ref').length, via: s.querySelectorAll('.md-n.via').length, tgt: s.querySelectorAll('.md-n.tgt').length, arr: s.querySelectorAll('.md-a').length, alt: s.getAttribute('aria-label') }; })()")
        ok("Schéma : un cercle par fichier avec sa variable d'association (🔑 ID_etude, IPP), cercle de la table de correspondance, cercle de la base unique, flèches", D["cur"] == "modele" and D["n"] == 5 and D["ref"] == 1 and D["via"] == 1 and D["tgt"] == 1 and D["arr"] == 4 and "🔑 ID_etude" in D["txt"] and "🔑 IPP" in D["txt"] and "correspondance" in D["txt"] and "Base_fusion" in D["txt"] and "111/114 appariées" in D["txt"] and "2,8 lignes / patient" in D["txt"], json.dumps(D, ensure_ascii=False)[:600])
        ok("Schéma accessible : description textuelle (fichiers, variables d'association, appariement)", "variable d'association IPP, via" in D["alt"] and "→ Base_fusion" in D["alt"], D["alt"][:300])
        # ---------- 3. associations automatiques ----------
        M = await pg.evaluate("(() => { const M = P.modele; return { src: Object.fromEntries(Object.entries(M.src).map(([k, v]) => [k, v.map(x => x.t + ':' + x.c)])), how: M.how, kp: [...document.querySelectorAll('#v-modele .kpis .k b')].map(b => b.textContent) }; })()")
        ok("Associations automatiques par nom identique (8) ; Poids sans source ; Age relié à deux sources ; identifiant propre d'une source non repris", M["src"]["Age"] == [f"{A}:Age", f"{B}:Age"] and M["src"]["Poids"] == [] and M["src"]["ID_etude"] == [f"{A}:ID_etude"] and M["src"]["Germe"] == [f"{MI}:Germe"] and M["kp"][:3] == ["8", "0", "1"], json.dumps(M["kp"], ensure_ascii=False))
        pv = await pg.inner_text("tr[data-mdrow='Germe']")
        ok("Aperçu des cellules dans le tableau (type, renseignées, plusieurs lignes par patient, extrait)", "300 / 300 renseignées" in pv and "plusieurs lignes par patient" in pv and ("Klebsiella" in pv or "E. coli" in pv), pv[:300])
        cc = await pg.inner_text("tr[data-mdrow='Age'] td:last-child")
        ok("Concordance contrôlée pour une colonne présente dans deux sources (Age)", any(v in cc for v in ["Compatible", "À vérifier", "Incompatible"]), cc)
        await pg.click("tr[data-mdrow='Age'] td:last-child .btn"); await pg.wait_for_timeout(200); cd = await pg.inner_text(".ov")
        ok("Détail de la concordance : verdict, paires, accord dans la tolérance, CCC de Lin", "paires comparables" in cd and "CCC de Lin" in cd and "accord dans la tolérance" in cd, cd[:300])
        await pg.click(".ov .dlg-f button"); await pg.wait_for_timeout(100)
        # sélection d'une colonne → flèches mises en évidence
        await pg.click("[data-mdsel='Age']"); await pg.wait_for_timeout(200)
        h = await pg.evaluate("[document.querySelectorAll('.md-diag .md-n.hot').length, document.querySelectorAll('.md-diag .md-n.dim').length, document.querySelector('.md-selt').textContent]")
        ok("Colonne sélectionnée : les deux sources qui l'alimentent sont mises en évidence, les autres estompées", h[0] == 2 and h[1] == 1 and "Age" in h[2], str(h))
        # ---------- 4. choix modifiable avec aperçu ----------
        await pg.click("[data-mdpick='Groupe']"); await pg.wait_for_selector(".md-pick")
        await pg.hover(f".md-po[data-t='{B}'][data-c='Lactate']"); await pg.wait_for_timeout(100); prv = await pg.inner_text("#mdp-pv")
        ok("Choix de la source : aperçu du contenu au survol (extrait des cellules, min ; max)", "Extrait des cellules" in prv and "Lactate" in prv and "Min ; max" in prv, prv[:300])
        await pg.click(f".md-po[data-t='{A}'][data-c='Groupe']"); await pg.wait_for_timeout(50); kept = await pg.evaluate("document.querySelector('#mdp-s').innerText")   # V-A13 : un clic sur une source retenue ne la retire pas
        await pg.click("#mdp-s [data-rm='0']"); await pg.click(f".md-po[data-t='{B}'][data-c='Deces']"); await pg.wait_for_timeout(50)
        ok("Source déjà retenue : un clic ne la retire pas (✕ explicite), numéro d'ordre affiché (V-A13)", "Groupe" in kept and "1" in kept, kept)
        sel = await pg.inner_text("#mdp-s"); await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(300)
        J = await pg.evaluate("[P.modele.src.Groupe.map(x => x.c), P.modele.how.Groupe, P.modele.journal.slice(-1)[0]]")
        ok("Source changée (erreur volontaire : Groupe ← Deces) ; choix « manuel » ; changement tracé (ancienne → nouvelle source)", "Deces" in sel and J[0] == ["Deces"] and J[1] == "manuel" and J[2]["Colonne"] == "Groupe" and J[2]["Ancienne_source"].endswith("Groupe") and J[2]["Nouvelle_source"].endswith("Deces"), json.dumps(J, ensure_ascii=False))
        # règles d'agrégation proposées selon le type
        opts = await pg.evaluate(f"[[...document.querySelectorAll('[data-mdagg]')].map(s => s.dataset.mdagg.split('\\u0001')[1]), [...document.querySelector('[data-mdagg=\"{MI}\\u0001Delai_h\"]').options].map(o => o.textContent), [...document.querySelector('[data-mdagg=\"{MI}\\u0001Germe\"]').options].map(o => o.textContent)]")
        ok("Règles d'agrégation proposées selon le type (numérique : première, min, max, moyenne… ; qualitative : plus fréquente, valeurs distinctes…)", "Germe" in opts[0] and "Delai_h" in opts[0] and "minimum" in opts[1] and "moyenne" in opts[1] and "valeur la plus fréquente" in opts[2] and "valeurs distinctes (séparées par « | »)" in opts[2], str(opts))
        await pg.select_option(f"[data-mdagg='{MI}\u0001Delai_h']", "min"); await pg.wait_for_timeout(200)
        await pg.select_option(f"[data-mdagg='{MI}\u0001Germe']", "concat"); await pg.wait_for_timeout(200)
        # ---------- 5. créer la base unique ----------
        await pg.click("#md-go"); await pg.wait_for_selector(".ov"); cm = await pg.inner_text(".ov")
        ok("Confirmation : lignes (une par patient), colonnes du modèle et hors modèle, identifiant, colonne vide", "120 lignes" in cm and "9 du modèle" in cm and "Identifiant : ID_etude" in cm and "1 colonne(s) du modèle restent vides" in cm, cm[:400])
        await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(1200)
        V = await pg.evaluate("""(() => { const t = P.tables[P.cible]; const r = t.rows.find(x => x.ID_etude === 'E114'); const S = dvState();
          return { order: P.order.filter(n => P.tables[n].role !== 'archive'), arch2: P.order.filter(n => P.tables[n].role === 'archive'), cible: P.cible, cle: P.cle, n: t.rows.length, cols: t.cols, cur: S.cur, list: S.list.map(v => v.id), arch: Object.keys(S.archives), e114: r, uniq: new Set(t.rows.map(x => x.ID_etude)).size,
            dG: dico(P.cible, 'Germe'), dA: dico(P.cible, 'Age'), dGr: dico(P.cible, 'Groupe') }; })()""")
        ok("Base unique = nouvelle version V2 active (une seule table, 120 lignes, une par patient) ; V1 (sources) archivée", V["order"] == ["Base_fusion"] and V["cible"] == "Base_fusion" and V["cle"] == "ID_etude" and V["n"] == 120 and V["uniq"] == 120 and V["cur"] == "V2" and V["list"] == ["V1", "V2"] and V["arch"] == ["V1"], json.dumps({k: V[k] for k in ["order", "cle", "n", "cur", "list", "arch"]}))
        ok("Sources gardées dans la version de la base unique comme « sources archivées » (masquées) : agrégation d'une table longue possible sans réimporter (P4)", len(V["arch2"]) >= 3 and await pg.evaluate("(() => { go('controle'); CT.sub = 'agg'; renderControle(); return [...document.querySelectorAll('#ag-t option')].map(o => o.value).some(v => /microbiologie/.test(v)); })()"), str(V["arch2"]))
        r = await pg.evaluate("(() => { go('controle'); CT.sub = 'corr'; renderControle(); return [...document.querySelectorAll('#ct-body tbody tr')].map(tr => tr.dataset.id).filter(x => /^FM-/.test(x)); })()")
        ok("Concordances de la fusion (colonnes à plusieurs sources) présentes dans Contrôle de fusion › Correspondances, avec décision (V-A15)", "FM-Age" in r, str(r))
        r = await pg.evaluate("(async () => { const M = P.modele; const before = M.src.Age.map(x => x.t + ':' + x.c); M.src.Age = M.src.Age.slice(0, 1); const f = new File(['colonne_source;colonne_modele\\n" + B + ".Age;Age\\nInconnue;Age\\nAge;Absente\\n'], 'corr.csv'); const rep = await mdCorrImport(f); return [rep.ok, rep.bad.length, M.src.Age.map(x => x.t + ':' + x.c), before, M.journal.slice(-1)[0].Action]; })()")
        ok("Associer d'après une table de correspondance (CSV source → modèle) : association ajoutée et journalisée ; lignes inapplicables signalées", r[0] == 1 and r[1] == 2 and r[2] == r[3] and "correspondance" in r[4], str(r))
        await pg.evaluate("go('modele')"); await pg.wait_for_timeout(200)
        ok("Colonnes : celles du modèle dans l'ordre, puis hors modèle (IPP gardé, identifiant de la microbiologie non dupliqué)", V["cols"][:9] == ["ID_etude", "Age", "Sexe", "Groupe", "Poids", "Lactate", "Deces", "Germe", "Delai_h"] and "IPP" in V["cols"] and not any(c.startswith("ID_etude_") for c in V["cols"]) and "ID_fusion" not in V["cols"], str(V["cols"]))
        e = V["e114"]
        ok("Agrégation appliquée (E114 : Germe = valeurs distinctes, Delai_h = minimum) ; Poids vide", e and "Klebsiella" in str(e["Germe"]) and "E. coli" in str(e["Germe"]) and "|" in str(e["Germe"]) and float(str(e["Delai_h"]).replace(",", ".")) == 6 and e["Poids"] is None, json.dumps(e, ensure_ascii=False))
        ok("Dictionnaire : origine et règle d'agrégation (Germe), sources complémentaires (Age)", "valeurs distinctes" in (V["dG"]["Regle_derivation"] or "") and MI in V["dG"]["Source"] and "Complétée par" in (V["dA"]["Description"] or "") and V["dGr"]["Source"].endswith("Deces"), json.dumps([V["dG"]["Regle_derivation"], V["dA"]["Description"]], ensure_ascii=False))
        ok("Fiche du projet : événement « Base unique créée » ; mode modèle", await pg.evaluate("P.mode === 'modele' && P.fiche && P.fiche.events.some(e => /Base unique « Base_fusion » créée : version V2/.test(e.t))"))
        st = await pg.inner_text(".md-bar")
        ok("Écran : « Base unique créée : version V2 » ; sources lues dans V1", "Base unique créée : version V2" in st and "sources de la version V1" in st, st[:300])
        # ---------- 6. corriger, se raviser, reconstruire ----------
        await pg.evaluate("(() => { const t = P.tables[P.cible]; const i = t.rows.findIndex(r => r.ID_etude === 'E001'); setCell(P.cible, i, 'Lactate', 9.9, 'Saisie manuelle'); })()")
        await pg.evaluate("go('modele')"); await pg.wait_for_timeout(300)
        await pg.click("[data-mdpick='Groupe']"); await pg.wait_for_selector(".md-pick")
        await pg.click("#mdp-s [data-rm='0']"); await pg.click(f".md-po[data-t='{A}'][data-c='Groupe']"); await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(300)   # retrait par ✕ (V-A13)
        st = await pg.inner_text(".md-bar")
        ok("Choix modifié après la création : l'écran demande de reconstruire la base", "Choix modifiés depuis la version V2" in st and not await pg.evaluate("document.querySelector('#md-go').disabled"), st[:200])
        await pg.click("#md-go"); await pg.wait_for_selector(".ov"); cm = await pg.inner_text(".ov"); await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(1200)
        R2 = await pg.evaluate("(() => { const t = P.tables[P.cible]; const r = t.rows.find(x => x.ID_etude === 'E001'); return { cur: dvState().cur, arch: Object.keys(dvState().archives), g: r.Groupe, lac: r.Lactate, log: P.log.slice(-1)[0], src: P.modele.srcV, j: P.modele.journal.length }; })()")
        ok("Reconstruction : version V3, sources toujours lues dans V1, Groupe corrigé, correction manuelle réappliquée et tracée", R2["cur"] == "V3" and set(R2["arch"]) == {"V1", "V2"} and R2["src"] == "V1" and R2["g"] in ("A", "B") and float(R2["lac"]) == 9.9 and "Réapplication sur la version V3" in R2["log"]["Source"] and "corrections faites dans la base précédente" in cm, json.dumps(R2, ensure_ascii=False)[:400])
        # ---------- 7. exports, rapport, classeur, Méthodes ----------
        async with pg.expect_download() as d:
            await pg.click("#md-csv"); await pg.wait_for_selector(".ov input[name=mdx]"); await pg.check(".ov input[name=mdx][value=tpl]"); await pg.click(".ov .dlg-f button.pri")
        rows = list(csv.reader(io.StringIO(pathlib.Path(await (await d.value).path()).read_text(encoding="utf-8-sig")), delimiter=";"))
        ok("Export CSV au format du modèle : 9 colonnes dans l'ordre du modèle, 120 lignes", rows[0] == ["ID_etude", "Age", "Sexe", "Groupe", "Poids", "Lactate", "Deces", "Germe", "Delai_h"] and len(rows) == 121 and (await d.value).suggested_filename == "base_fusion_V3.csv", str(rows[0]) + " " + (await d.value).suggested_filename)
        async with pg.expect_download() as d: await pg.click("#md-rep")
        rep = pathlib.Path(await (await d.value).path()).read_text(encoding="utf-8-sig")
        ok("Rapport de correspondance : source, règle, complétion, concordance, colonnes vides et hors modèle", "Source_principale" in rep and "valeurs distinctes" in rep and "minimum" in rep and "(aucune : colonne vide)" in rep and "hors modèle" in rep and ("Compatible" in rep or "vérifier" in rep or "Incompatible" in rep), rep[:300])
        async with pg.expect_download() as d: await pg.click("#md-tpl")
        tpl = pathlib.Path(await (await d.value).path()).read_text(encoding="utf-8-sig").strip()
        ok("Modèle vide téléchargeable (en-têtes seuls)", tpl == "ID_etude;Age;Sexe;Groupe;Poids;Lactate;Deces;Germe;Delai_h", tpl)
        wb = await pg.evaluate("(() => { const wb = buildWorkbook(); return [wb.SheetNames, XLSX.utils.sheet_to_json(wb.Sheets['Correspondance_modele']).length, XLSX.utils.sheet_to_json(wb.Sheets['Journal_associations']).length]; })()")
        ok("Classeur complet : feuilles Correspondance_modele et Journal_associations ; base unique en première feuille", wb[0][0] == "Base_fusion" and "Correspondance_modele" in wb[0] and "Journal_associations" in wb[0] and wb[1] >= 10 and wb[2] >= 5, str(wb)[:300])
        mt = await pg.evaluate("methodsText([])")
        ok("Méthodes : constitution de la base unique (fichiers, modèle, agrégation, concordance)", "La base d'analyse a été constituée en réunissant 3 fichier(s) source(s)" in mt and "modèle de 9 variables" in mt and "règle d'agrégation" in mt and "contrôle de concordance" in mt, mt[:600])
        st = json.loads(await pg.evaluate("stateJSON()"))["modele"]
        ok("État de l'application : modèle, associations, journal et version construite conservés", st["built"]["v"] == "V3" and st["cols"][4] == "Poids" and len(st["journal"]) >= 5)
        # dossier du projet
        await pg.evaluate("P.fiche = { ...ficheVide(), titre: 'Fusion test', acronyme: 'FUSTEST', porteur: 'Dr Test', objectif: 'Tester', princ: { texte: 'x', vars: [] } }; registreSave(); go('projets')"); await pg.wait_for_timeout(400)
        await pg.click("#po-link"); await pg.wait_for_timeout(2000); files = await pg.evaluate("__ls()")
        ok("Dossier du projet : fusion_modele/ (modèle vide, rapport de correspondance, journal des associations)", all(f"fusion_modele/{x}" in files for x in ["modele_vide.csv", "rapport_correspondance.csv", "journal_associations.csv"]), str([f for f in files if "fusion" in f]))
        # anglais
        await pg.evaluate("SET.lang = 'en'; buildNav(); go('modele')"); await pg.wait_for_timeout(300); en = await pg.inner_text("#v-modele")
        ok("Interface en anglais", "Template columns" in en and "Cell preview" in en and "Single base: version V3" in en, en[:300])
        await pg.evaluate("SET.lang = 'fr'; buildNav(); go('modele')")
        # ---------- 8. sans modèle : le fabriquer ----------
        ctx2 = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True); pg2 = await ctx2.new_page(); pg2.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg2.goto(APP); await pg2.wait_for_timeout(300)
        if await pg2.locator("#disc-ok").count(): await pg2.click("#disc-ok")
        await pg2.set_input_files('.mode input[data-m="fusion"]', [str(EX / f) for f in FILES]); await pg2.wait_for_selector(".dlg input[name=mda-m]")
        await pg2.check(".dlg input[name=mda-m][value=fab]"); await pg2.click(".dlg .dlg-f button.pri"); await wizard(pg2); await pg2.click(".dlg .dlg-f button.pri"); await pg2.wait_for_timeout(600)
        t0 = await pg2.inner_text("#v-modele")
        await pg2.click("#md-fab"); await pg2.wait_for_selector(".md-fab"); n0 = await pg2.evaluate("[...document.querySelectorAll('[data-mdf]')].filter(c => c.checked).length")
        await pg2.evaluate("[...document.querySelectorAll('[data-mdf]')].find(c => c.parentElement.textContent.includes('Lactate')).checked = true")
        await pg2.click(".ov .dlg-f button.pri"); await pg2.wait_for_timeout(500)
        F = await pg2.evaluate("[P.modele.cols, P.modele.fab, P.modele.src.Lactate.map(x => x.c), document.querySelector('#md-fab') !== null]")
        ok("Sans modèle : écran de départ (déposer ou fabriquer) ; colonnes de la référence cochées par défaut ; modèle fabriqué et associé", "Déposer le modèle vide" in t0 and "fabriquer le modèle" in t0.lower() and n0 == 4 and F[0] == ["ID_etude", "Age", "Sexe", "Groupe", "Lactate"] and F[1] and F[2] == ["Lactate"] and F[3], str([n0, F]))
        # ---------- 9. projet existant à plusieurs tables : conversion ----------
        await pg2.evaluate("go('projet')"); await pg2.click("#pj-home") if False else None
        await pg2.evaluate("resetProject(); demoProject(); finalizeProject(); TK = null; markSaved(); afterLoad(); go('projet')"); await pg2.wait_for_timeout(500)
        cv = await pg2.evaluate("[P.order.length, !!document.querySelector('#pj-md'), document.querySelector('.md-conv') ? document.querySelector('.md-conv').innerText : '']")
        if cv[1]: await pg2.click("#pj-md"); await pg2.wait_for_timeout(400)
        t1 = await pg2.inner_text("#v-modele") if cv[1] else ""
        ok("Projet existant à plusieurs tables : carte « Convertir en base unique » → écran de la fusion par modèle", cv[0] > 1 and cv[1] and "Convertir en base unique" in cv[2] and "Déposer le modèle vide" in t1, str(cv)[:300])
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests réussis"); return all(RES)
if __name__ == "__main__":
    sys.exit(0 if asyncio.run(main()) else 1)
