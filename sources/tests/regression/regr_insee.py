"""Tests de non-régression du 29/11/2026 : onglet « Statut vital (INSEE) ».
Cohorte et identités fictives (insee_synth.py), faux résultat matchID ; dossier de projet simulé en mémoire (comme
regr_projets.py) : aucune écriture réelle sur le disque, aucune connexion."""
import asyncio, pathlib, os, json, csv, io, random, datetime as dt, re
from playwright.async_api import async_playwright
import insee_synth as IS
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
TMP = HERE / "_tmp_insee"; TMP.mkdir(exist_ok=True)
MOCK = re.search(r'MOCK = """(.*?)"""', (HERE / "regr_projets.py").read_text(encoding="utf-8"), re.S).group(1)
RES = []
SHOTS = os.environ.get("SHOTS")
async def shot(pg, n):
    if SHOTS: await pg.screenshot(path=f"{SHOTS}/{n}.png", full_page=False)
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))

# ---------- cohorte fictive : 150 opérés de 2023 à 2026, quelques décès hospitaliers connus ----------
R = random.Random(7); N = 150; coh = []
for k in range(N):
    ref = dt.date(2023, 1, 1) + dt.timedelta(days=R.randint(0, 1330)); dec = (ref + dt.timedelta(days=R.randint(1, 25))).isoformat() if R.random() < 0.06 else ""
    coh.append({"ID": f"CV-{k + 1:03d}", "Bras": R.choice(["A", "B"]), "Date_chirurgie": ref.isoformat(), "Age": R.randint(45, 88), "Sexe": R.choice([1, 2]), "Date_deces": dec})
with open(TMP / "cohorte.csv", "w", encoding="utf-8", newline="") as f: w = csv.DictWriter(f, fieldnames=list(coh[0]), delimiter=";"); w.writeheader(); w.writerows(coh)
ident = IS.identites(coh)
with open(TMP / "identites.csv", "w", encoding="utf-8", newline="") as f: w = csv.DictWriter(f, fieldnames=list(ident[0]), delimiter=";"); w.writeheader(); w.writerows(ident)
NOMS = {x["Nom_naissance"] for x in ident if len(x["Nom_naissance"]) >= 6}

async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True); await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#disc-ok")
        await pg.evaluate("const i = document.createElement('input'); i.type = 'file'; i.id = 'tin'; document.body.appendChild(i); 0")
        await pg.set_input_files("#tin", str(TMP / "cohorte.csv")); await pg.evaluate("loadFiles([...document.getElementById('tin').files], true, { noTarget: true }).then(() => 0)"); await pg.wait_for_timeout(300)
        await pg.evaluate("""(() => { P.cible = 'cohorte'; P.cle = 'ID'; finalizeProject(); P.fiche = Object.assign(ficheVide(), { titre: 'Cohorte vasculaire fictive', acronyme: 'COHV', porteur: 'Dr Test Porteur', objectif: 'Mortalité à 1 an' }); ficheEvent('Projet de test'); markSaved(); afterLoad(); return 0; })()""")
        await pg.evaluate("go('projets')"); await pg.wait_for_timeout(300); await pg.click("#po-link"); await pg.wait_for_timeout(1200)
        # ---------- 1. préparation ----------
        await pg.evaluate("go('insee')"); await pg.wait_for_timeout(300); t = await pg.inner_text("#v-insee")
        ok("Onglet Statut vital : étapes, porteur du projet affiché comme validateur", "1. Préparer l'envoi" in t and "5. Ajouter aux données" in t and "Dr Test Porteur" in t, t[:300])
        await pg.set_input_files("#iv-idf", str(TMP / "identites.csv")); await pg.wait_for_timeout(500)
        m = await pg.evaluate("IV.map")
        ok("Fichier d'identité séparé : jointure par l'identifiant d'étude, colonnes devinées (nom, prénoms, naissance, sexe, commune ; référence = date de chirurgie de la table)", m == {"nom": "f:Nom_naissance", "prenom": "f:Prenoms", "ddn": "f:Date_naissance", "sexe": "f:Sexe", "lieu": "f:Commune_naissance", "ref": "t:Date_chirurgie"} and await pg.evaluate("IV.idKey") == "ID", str(m))
        t = await pg.inner_text("#v-insee"); await shot(pg, "1_preparation")
        ok("Contrôles avant l'envoi : 146 envoyés, dates de naissance manquantes (3) et illisible (1) signalées", "146 patient(s) sur 150" in t and "date de naissance manquante" in t and "illisible" in t, t[t.find("Contrôles"):t.find("Contrôles") + 400])
        await pg.click("#iv-mk"); await pg.wait_for_timeout(600)
        env = json.loads(await pg.evaluate("JSON.stringify(ivEnv())")); send = await pg.evaluate("IV.send.text"); files = await pg.evaluate("__ls()")
        hdr = send.splitlines()[0]
        ok("Fichier d'envoi : REF_DATAR opaque + identité seulement (ni identifiant d'étude, ni date de chirurgie, ni bras)", hdr == "REF_DATAR;NOM;PRENOMS;SEXE;DATE_NAISSANCE;COMMUNE_NAISSANCE" and "CV-0" not in send and "2024-" not in send and env["n"] == 146 and len(env["exclus"]) == 4, hdr)
        ok("Fichier d'envoi rangé dans CONFIDENTIEL/ du dossier du projet (avec LISEZ-MOI), pas dans exports/", any(f.startswith("CONFIDENTIEL/CONFIDENTIEL_INSEE_envoi_COHV_E1_") for f in files) and "CONFIDENTIEL/LISEZ-MOI.txt" in files and not any(f.startswith("exports/") for f in files), str(files))
        ok("Envoi tracé : empreinte SHA-256, correspondance REF → identifiant d'étude, journal et fiche", len(env["sha"]) == 64 and env["map"]["E1-0001"] == "CV-001" and await pg.evaluate("P.insee.journal.some(j => /Création du fichier d'envoi/.test(j.Action) && j.Operateur === 'Dr Test Porteur') && P.fiche.events.some(e => /fichier d'envoi E1/.test(e.t))"))
        # ---------- 2. soumission ----------
        await pg.evaluate("IV.step = 'submit'; renderInsee()"); await pg.wait_for_timeout(200); t = await pg.inner_text("#v-insee")
        await shot(pg, "2_soumission")
        ok("Étape 2 : marche à suivre sur deces.matchid.io, sans connexion de l'application", "deces.matchid.io" in t and "NOM → nom" in t)
        await pg.fill("#iv-sd", "2026-10-15"); await pg.click("#iv-sm"); await pg.wait_for_timeout(200)
        ok("Date de soumission notée (envoi, journal, fiche)", await pg.evaluate("ivEnv().soumis === '2026-10-15' && P.insee.journal.some(j => /Soumission/.test(j.Action))"))
        # ---------- 3. résultat ----------
        truth = {"_map": env["map"], **{c["ID"]: {"ref": c["Date_chirurgie"], "deces": c["Date_deces"]} for c in coh}}
        res, att = IS.resultat(send, truth); (TMP / "resultat_matchid.csv").write_text(res, encoding="utf-8")
        vrais = {v["ID"]: v["vrai"] for v in att.values() if v["vrai"]}
        await pg.evaluate("IV.step = 'result'; renderInsee()"); await pg.wait_for_timeout(200)
        await pg.set_input_files("#iv-rf", str(TMP / "resultat_matchid.csv")); await pg.wait_for_timeout(1200)
        st = await pg.evaluate("({ step: IV.step, n: IV.D.cohort.length, c: Object.values(IV.D.cands).flat().length, r: ivEnv().resultats[0], w: IV.R.W.map(x => x.sev) })")
        ncand = sum(len(v["candidatS"]) if False else len(v["candidats"]) for v in att.values())
        ok("Résultat matchID reconnu : 146 patients, tous les candidats, lignes concordantes (aucun décalage, aucune référence inconnue)", st["step"] == "valid" and st["n"] == 146 and st["c"] == ncand and st["r"]["decales"] == 0 and st["r"]["inconnues"] == 0 and "err" not in st["w"], str(st)[:400])
        ok("Résultat rangé dans CONFIDENTIEL/ ; dernier fichier INSEE lu", any(f.startswith("CONFIDENTIEL/CONFIDENTIEL_INSEE_resultat_E1_") for f in await pg.evaluate("__ls()")) and re.match(r"20\d\d-m\d\d", st["r"]["dernierFichierINSEE"] or ""))
        # résultat décalé : refusé par défaut
        bad = res.splitlines(); hd, body = bad[0], bad[1:]; body[3], body[9] = body[9], body[3]
        sh = []; [sh.append(l) for l in body]
        ln = [l.split(";") for l in sh]; ln[0][0], ln[5][0] = ln[5][0], ln[0][0]
        (TMP / "decale.csv").write_text(hd + "\r\n" + "\r\n".join(";".join(x) for x in ln), encoding="utf-8")
        await pg.evaluate("IV.step = 'result'; renderInsee()"); await pg.wait_for_timeout(200); await pg.set_input_files("#iv-rf", str(TMP / "decale.csv")); await pg.wait_for_timeout(500)
        dlg = await pg.inner_text(".ov"); await pg.click(".ov .dlg-f button:not(.pri)"); await pg.wait_for_timeout(200)
        ok("Résultat dont les références ne suivent pas les lignes : avertissement bloquant, annulable", "Résultat incohérent" in dlg and "décalée" in dlg or "ne correspond pas" in dlg, dlg[:300])
        await pg.set_input_files("#iv-rf", str(TMP / "resultat_matchid.csv")); await pg.wait_for_timeout(800)
        # ---------- 4. validation ----------
        cmp = await pg.evaluate("""(() => { const out = {}; for (const [id, cs] of Object.entries(IV.D.cands)) out[id] = cs.map(c => [c.inseeId, c.conf, c.cLast, c.cFirst, c.cDob, c.delay]); return out; })()""")
        conf_vrais = [next(c for c in cmp[i] if c[0] == v["id"])[1] for i, v in vrais.items() if i in cmp]
        ok("Comparaisons : les vrais décès sont « Forte » ou « Moyenne » (date inversée), les homonymes « Faible »", all(c in ("Forte", "Moyenne") for c in conf_vrais) and sum(c == "Forte" for c in conf_vrais) >= 0.7 * len(conf_vrais), str(conf_vrais))
        first = next(i for i, v in vrais.items() if i in cmp)
        await pg.evaluate(f"IV.UI.filter = 'all'; IV.UI.sel = {json.dumps(first)}; renderInsee()"); await pg.wait_for_timeout(200)
        await pg.click(f"[data-iva='v'][data-k='{first}|{vrais[first]['id']}']"); await pg.wait_for_timeout(300)
        dlg = await pg.inner_text(".ov")
        ok("Première décision : séance ouverte au nom du porteur du projet (attestation)", "porteur du projet" in dlg and "Dr Test Porteur" in dlg, dlg[:200])
        await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(300)
        ok("Validation d'un candidat : statut « Décès validé », journal (porteur, patient, candidat, avant/après, date de décès)", await pg.evaluate(f"""(() => {{ const j = P.insee.journal.filter(x => x.ID_etude === {json.dumps(first)} && x.Action === 'Validé'); return ivStatus({json.dumps(first)}) === 'valid' && j.length === 1 && j[0].Operateur === 'Dr Test Porteur' && j[0].Candidat_INSEE === {json.dumps(vrais[first]['id'])} && j[0].Statut_avant === 'À revoir' && j[0].Statut_apres === 'Décès validé' && j[0].Date_deces_INSEE === {json.dumps(vrais[first]['deces'])} && P.insee.journal.some(x => /Début de séance/.test(x.Action)); }})()"""))
        # raccourcis clavier : U (réinitialiser) puis 1 sur le bon candidat
        await pg.evaluate(f"IV.UI.sel = {json.dumps(first)}; renderInsee()"); await pg.wait_for_timeout(150); await pg.keyboard.press("u"); await pg.wait_for_timeout(250)
        k = [c[0] for c in await pg.evaluate(f"IV.D.cands[{json.dumps(first)}].map(c => [c.inseeId])")].index(vrais[first]["id"]) + 1
        r1 = await pg.evaluate(f"ivStatus({json.dumps(first)})"); await pg.keyboard.press(str(k)); await pg.wait_for_timeout(250)
        ok("Raccourcis clavier : U réinitialise, 1…9 valide le candidat n (tracé)", r1 in ("review",) and await pg.evaluate(f"ivStatus({json.dumps(first)}) === 'valid' && P.insee.journal.some(x => x.Action === 'Réinitialisé')"), r1)
        # commentaire
        await pg.evaluate(f"IV.UI.sel = {json.dumps(first)}; renderInsee()"); await pg.wait_for_timeout(150); await pg.fill("#iv-com", "Décès confirmé par le médecin traitant"); await pg.dispatch_event("#iv-com", "change"); await pg.wait_for_timeout(150)
        await shot(pg, "4_validation")
        axe = pathlib.Path(os.environ.get("AXE", str(HERE.parents[1] / "node_modules" / "axe-core" / "axe.min.js")))
        if axe.exists():
            await pg.add_script_tag(content=axe.read_text(encoding="utf-8")); A = []
            for stp in ["valid", "prep", "submit", "result", "integ", "journal"]:
                await pg.evaluate(f"IV.step = '{stp}'; renderInsee()"); await pg.wait_for_timeout(250)
                A += [(stp, *x) for x in await pg.evaluate("axe.run(document.querySelector('#v-insee'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")]
            ok("Accessibilité (axe, WCAG 2 A/AA) : aucune violation sur les six écrans", not A, str(A[:6]))
            await pg.evaluate(f"IV.step = 'valid'; IV.UI.sel = {json.dumps(first)}; renderInsee()"); await pg.wait_for_timeout(200)
        ok("Commentaire enregistré et tracé", await pg.evaluate(f"ivEnv().com[{json.dumps(first)}] === 'Décès confirmé par le médecin traitant' && P.insee.journal.some(x => x.Action === 'Commentaire')"))
        # le reste : vrais validés, actions groupées, puis « aucun ne correspond »
        await pg.evaluate("(" + json.dumps({i: f"{i}|{v['id']}" for i, v in vrais.items()}) + ") && 0")
        await pg.evaluate("vk => { for (const [id, k] of Object.entries(vk)) if (IV.D.cands[id]) { const env = ivEnv(); const cs = IV.D.cands[id]; const st0 = ivStatus(id); cs.forEach(c => env.dec[c.key] = c.key === k ? 'v' : 'r'); ivSync(env, id); ivLog({ ID_etude: id, Action: 'Validé', Statut_avant: IV_ST()[st0], Statut_apres: IV_ST()[ivStatus(id)] }); } return 0; }", {i: f"{i}|{v['id']}" for i, v in vrais.items()})
        await pg.evaluate("IV.UI.filter = 'review'; renderInsee()"); await pg.wait_for_timeout(150)
        nb_av = await pg.evaluate("ivCounts().review"); await pg.click("#iv-bb"); await pg.wait_for_timeout(200)
        if await pg.query_selector(".ov"): await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(200)
        await pg.click("#iv-bw"); await pg.wait_for_timeout(200)
        if await pg.query_selector(".ov"): await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(300)
        nb_ap = await pg.evaluate("ivCounts().review")
        ok("Actions groupées : rejet des « Faible » et des décès antérieurs à la référence (une entrée de journal par candidat)", nb_ap < nb_av and await pg.evaluate("P.insee.journal.filter(x => /Rejet groupé/.test(x.Action)).length") > 5, f"{nb_av} → {nb_ap}")
        await pg.evaluate("(() => { const env = ivEnv(); for (const p of IV.D.cohort) if (ivStatus(p.id) === 'review') { (IV.D.cands[p.id] || []).forEach(c => { if (!env.dec[c.key]) env.dec[c.key] = 'r'; }); ivSync(env, p.id); } renderInsee(); return 0; })()")
        c = await pg.evaluate("ivCounts()")
        ok("Validation terminée : décès validés = vrais décès de l'appariement", c["review"] == 0 and c["valid"] == len([i for i in vrais if i in cmp]), str(c))
        await pg.evaluate("IV.UI.view = 'summary'; renderInsee()"); await pg.wait_for_timeout(200); t = await pg.inner_text("#iv-det"); await shot(pg, "5_synthese")
        ok("Synthèse : décès ≤ J30 / J90 / 1 an rapportés aux patients ayant le recul suffisant (date de point)", "recul" in t and "date de point" in t and re.search(r"\d+ / \d+", t), t[:300])
        # exports nominatifs → CONFIDENTIEL/
        await pg.evaluate("IV.UI.view = 'detail'; renderInsee()"); await pg.click("#iv-xc"); await pg.wait_for_timeout(300); await pg.click("#iv-xm"); await pg.wait_for_timeout(300)
        files = await pg.evaluate("__ls()")
        ok("Exports nominatifs (cohorte avec statut vital, fichier matchID validé) rangés dans CONFIDENTIEL/", any("CONFIDENTIEL/CONFIDENTIEL_INSEE_statut_vital_" in f for f in files) and any("CONFIDENTIEL/CONFIDENTIEL_INSEE_resultat_valide_E1" in f for f in files) and not any(f.startswith("exports/") and "INSEE" in f for f in files), str([f for f in files if "INSEE" in f]))
        mv = await pg.evaluate("__read(__ls().find(f => f.includes('resultat_valide'))).then(b => b.text())")
        ok("Fichier matchID validé : colonnes valid / checked renseignées", "true" in mv and mv.splitlines()[0].endswith("valid;checked"))
        # ---------- 5. intégration : nouvelle version ----------
        await pg.evaluate("IV.step = 'integ'; renderInsee()"); await pg.wait_for_timeout(200); await pg.click("#iv-int"); await pg.wait_for_timeout(300)
        dlg = await pg.inner_text(".ov"); await shot(pg, "6_integration"); await pg.fill("#iv-pt", "2026-09-30"); await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(900)
        V = await pg.evaluate("""(() => { const t = P.tables.cohorte; return { cur: dvCur(), n: dvState().list.length, lab: dvInfo(dvCur()).label, cols: t.cols, rows: t.rows.map(r => Object.fromEntries(['ID', 'Date_chirurgie', ...IV_COLS].map(c => [c, r[c]]))) }; })()""")
        ok("Nouvelle version V2 créée (V1 archivée), libellé tracé", "V2" in dlg and V["cur"] == "V2" and V["n"] == 2 and "INSEE" in V["lab"] and await pg.evaluate("!!dvState().archives.V1 && !dvState().archives.V1.tables.cohorte.cols.includes('Deces_INSEE')"), str(V["lab"]))
        rows = {r["ID"]: r for r in V["rows"]}; ex = set(env["exclus"])
        bad = []
        for i, r in rows.items():
            if i in ex:
                if r["Statut_vital_INSEE"] != "Non recherché" or r["Deces_INSEE"] is not None: bad.append(("exclu", i, r))
                continue
            ref = dt.date.fromisoformat(r["Date_chirurgie"]); v = vrais.get(i)
            if v:
                dl = (dt.date.fromisoformat(v["deces"]) - ref).days
                if r["Deces_INSEE"] != 1 or r["Date_deces_INSEE"] != v["deces"] or r["Delai_deces_INSEE_j"] != dl or r["Deces_J30_INSEE"] != (1 if dl <= 30 else 0) or r["Deces_1an_INSEE"] != (1 if dl <= 365 else 0): bad.append(("deces", i, r, dl))
            else:
                fu = (dt.date(2026, 9, 30) - ref).days
                if r["Deces_INSEE"] != 0 or r["Suivi_INSEE_j"] != fu or r["Deces_1an_INSEE"] != (0 if fu >= 365 else None) or r["Deces_J30_INSEE"] != (0 if fu >= 30 else None): bad.append(("vivant", i, r, fu))
        ok("Colonnes du statut vital exactes pour chaque patient (décès, délai, J30/J90/1 an, recul insuffisant → vide, non recherchés)", not bad and all(c in V["cols"] for c in ["Statut_vital_INSEE", "Deces_INSEE", "Date_deces_INSEE", "Suivi_INSEE_j", "Deces_1an_INSEE", "Date_point_INSEE"]), str(bad[:3]))
        ok("Dictionnaire (dérivée, source INSEE) et journal des modifications (une ligne par décès, candidat et porteur)", await pg.evaluate("(() => { const d = dico('cohorte', 'Deces_J30_INSEE'); return d && d.Statut === 'Dérivée' && /INSEE/.test(d.Source) && /recul/.test(d.Regle_derivation) && P.log.filter(l => l.Variable === 'Date_deces_INSEE' && /Dr Test Porteur/.test(l.Note)).length === Object.keys(ivEnv().val).length; })()"))
        # ---------- dossier : matching_insee/ sans nom ; classeur sans nom ----------
        await pg.evaluate("pfSave(true)"); await pg.wait_for_timeout(1500); files = await pg.evaluate("__ls()")
        ok("Dossier : matching_insee/ (journal des décisions, décisions de l'envoi, synthèse)", all(f in files for f in ["matching_insee/journal_decisions.csv", "matching_insee/E1_decisions.json", "matching_insee/synthese.csv"]), str([f for f in files if "matching" in f]))
        non_nom = await pg.evaluate("Promise.all([__read('matching_insee/journal_decisions.csv').then(b => b.text()), __read('matching_insee/E1_decisions.json').then(b => b.text()), __read('projet_DatAR.json').then(b => b.text()), Promise.resolve(stateJSON())]).then(a => a.join('\\n'))")
        cl = await pg.evaluate("(async () => { const b = await __read(JSON.parse(await (await __read('projet_DatAR.json')).text()).classeur); const wb = XLSX.read(await b.arrayBuffer(), { type: 'array' }); return wb.SheetNames.map(n => XLSX.utils.sheet_to_csv(wb.Sheets[n])).join('\\n') + '|' + wb.SheetNames.join(','); })()")
        fuites = [n for n in NOMS if n in non_nom.upper() or n in cl.upper()]
        ok("Aucun nom de patient dans le projet : journal, décisions, index, état et classeur complet (feuille Journal_statut_vital présente)", not fuites and "Journal_statut_vital" in cl, str(fuites[:5]))
        # ---------- reprise : réouverture du classeur, rechargement du résultat depuis CONFIDENTIEL/ ----------
        nj = await pg.evaluate("P.insee.journal.length")
        await pg.evaluate("(async () => { const b = await __read(JSON.parse(await (await __read('projet_DatAR.json')).text()).classeur); await loadFiles([new File([b], 'COHV_complet.xlsx')], true); afterLoad(); return 0; })()"); await pg.wait_for_timeout(900)
        await pg.evaluate("PF.h = window.__FS; PF.ok = true; PF.id = P.fiche.id; go('insee'); IV.step = 'result'; renderInsee()"); await pg.wait_for_timeout(300)
        st = await pg.evaluate("({ e: P.insee.envois.length, v: Object.keys(ivEnv().val).length, d: !!IV.D })")
        await pg.click("[data-ivr='0']"); await pg.wait_for_timeout(1200)
        c2 = await pg.evaluate("ivCounts()")
        ok("Réouverture : envoi, décisions et journal restaurés ; résultat relu depuis CONFIDENTIEL/ sans redemander de décision", st["e"] == 1 and st["v"] == c["valid"] and c2["valid"] == c["valid"] and c2["review"] == 0 and await pg.evaluate(f"P.insee.journal.length === {nj} && ivEnv().resultats.length === 1"), f"{st} {c2}")
        # ---------- nouvel envoi : décisions reprises ----------
        await pg.evaluate("IV.step = 'prep'; IV.idFile = null; renderInsee()"); await pg.wait_for_timeout(200)
        await pg.set_input_files("#iv-idf", str(TMP / "identites.csv")); await pg.wait_for_timeout(400); await pg.click("#iv-mk"); await pg.wait_for_timeout(500)
        send2 = await pg.evaluate("IV.send.text"); env2 = await pg.evaluate("JSON.parse(JSON.stringify(ivEnv()))")
        res2 = res.replace("E1-", "E2-"); (TMP / "resultat_E2.csv").write_text(res2, encoding="utf-8")
        await pg.evaluate("IV.step = 'result'; renderInsee()"); await pg.wait_for_timeout(150); await pg.set_input_files("#iv-rf", str(TMP / "resultat_E2.csv")); await pg.wait_for_timeout(1000)
        c3 = await pg.evaluate("ivCounts()")
        ok("Nouvel envoi E2 (identique) : décisions de E1 reprises et tracées « reprise »", env2["id"] == "E2" and send2.replace("E2-", "E1-") == send and c3["review"] == 0 and c3["valid"] == c["valid"] and await pg.evaluate("P.insee.journal.filter(x => x.Envoi === 'E2' && /reprise/i.test(x.Action)).length") > 0, str(c3))
        # ---------- sans porteur : refus ----------
        await pg.evaluate("P.fiche.porteur = ''; IV.session = false; IV.step = 'prep'; renderInsee()"); await pg.wait_for_timeout(200)
        ok("Sans porteur du projet : création d'envoi impossible (bouton désactivé, message)", await pg.evaluate("document.getElementById('iv-mk').disabled") and "porteur du projet" in await pg.inner_text("#v-insee"))
        await pg.evaluate("P.fiche.porteur = 'Dr Test Porteur'")
        # ---------- Mes projets : résumé et fichiers confidentiels ----------
        await pg.evaluate("go('projets')"); await pg.wait_for_timeout(500); t = await pg.inner_text("#v-projets")
        ok("Mes projets : résumé du statut vital et liste des fichiers confidentiels", "Statut vital (INSEE)" in t and "E1" in t and "intégré en V2" in t and "Fichiers confidentiels" in t, t[t.find("Statut vital"):t.find("Statut vital") + 300])
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); return all(RES)
if __name__ == "__main__":
    import sys; sys.exit(0 if asyncio.run(main()) else 1)
