"""Tests de non-régression du 30/11/2026 : plan d'analyse statistique (PAS) propre à chaque projet.
- Disponible avant les données (stade du protocole), rangé dans la fiche du projet ;
- questionnaire, préremplissage d'après la fiche, modification d'une réponse (réponses suivantes reprises), schéma, tableaux et figures, références, texte Méthodes ;
- versions figées (date, empreinte SHA-256, contexte, motif obligatoire ensuite, écarts entre versions), journal ;
- rapprochement plan ↔ analyses (« Prévu au plan » / « Hors plan »), texte Méthodes, liste de contrôle, classeur, rapport, dossier du projet ; interface en anglais.
Jeu de démonstration synthétique de l'application ; aucune donnée réelle."""
import asyncio, pathlib, os, json, re, io, sys
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
MOCK = re.search(r'MOCK = """(.*?)"""', (HERE / "regr_projets.py").read_text(encoding="utf-8"), re.S).group(1)  # système de fichiers simulé (File System Access)
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } });"
async def answer(pg, *vals):
    for v in vals:
        await pg.click(f"#sap-qp [data-sapv='{v}']"); await pg.wait_for_timeout(60)
async def freeze(pg, by="Dr Test", motif=None, rev=""):
    await pg.click("#sap-frz"); await pg.wait_for_selector(".ov #sap-by")
    await pg.fill("#sap-by", by); await pg.fill("#sap-rev", rev)
    if motif is not None: await pg.fill("#sap-mot", motif)
    await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(500)
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True); await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#disc-ok")
        # ---------- 1. sans projet, puis au stade du protocole (sans données) ----------
        dis = await pg.evaluate("document.querySelector('#nav-plan').classList.contains('dis')")
        await pg.evaluate("go('plan')"); await pg.wait_for_timeout(200); t = await pg.inner_text("#v-plan")
        ok("Onglet Plan d'analyse accessible sans données ; sans fiche, invite à enregistrer le projet", not dis and "enregistrez d'abord la fiche" in t, t[:200])
        await pg.evaluate("""P.fiche = { ...ficheVide(), titre: 'Essai randomisé de remplissage restrictif', acronyme: 'RESTRICT', porteur: 'Dr Porteur', objectif: 'Comparer la PAS à H6', princ: { texte: 'PAS à H6', vars: [] },
          etude: { nature: 'rct', temporalite: 'prospective', design: 'essai_parallele', donnees: [], centres: 'multi', unite: 'patient', population: 'adultes' } }; registreSave(); go('plan')"""); await pg.wait_for_timeout(200)
        await pg.click("#sap-pre"); await pg.wait_for_timeout(200)
        S = await pg.evaluate("[P.fiche.sap.H, P.fiche.sap.A, P.fiche.sap.pre, document.querySelector('#sap-qtt').textContent]")
        ok("Préremplissage d'après la fiche : étape protocole, objectif « comparer », essai randomisé ; question suivante : type du critère", S[0] == ["stage", "obj", "design"] and S[1] == {"stage": "proto", "obj": "comp", "design": "rct"} and len(S[2]) == 3 and "type du critère" in S[3], str(S))
        await answer(pg, "quanti", "indep", "2", "nsp", "strat", "fe", "oui", "oui", "high")   # fe : effet centre (fiche multicentrique)
        R = await pg.evaluate("""(() => { const S = P.fiche.sap; const P0 = sapBuild(S.A); const O = sapOutputs(P0); return { next: !!sapNextQ(S), steps: P0.S.map(s => s.k + ' : ' + s.m), dec: P0.S.filter(s => s.dec).map(s => s.dec.b.map(b => b[1]).join(' | ')), tabs: O.tabs.map(x => x[0]), figs: O.figs.map(x => x[0]), refs: [...P0.R], M: P0.M.join(' '), txt: document.querySelector('#v-plan').innerText }; })()""")
        ok("Plan complet : Student ou Welch selon Levene, Mann-Whitney sinon ; ajustement prédéfini ; sous-groupes ; multiplicité ; MICE ; nombre de sujets", not R["next"] and any("Welch" in d and "Mann-Whitney" in d for d in R["dec"]) and any("Ajustement prédéfini" in s for s in R["steps"]) and any("Test d'interaction" in s for s in R["steps"]) and any("Holm" in s for s in R["steps"]) and any("MICE" in s for s in R["steps"]) and any("Nombre de sujets" in s for s in R["steps"]), json.dumps(R["steps"], ensure_ascii=False))
        ok("Tableaux (1, 2, 7, 14, 19, 20, 23) et figures (1, 2, 12, 19, 20) prévus", R["tabs"] == [1, 2, 7, 14, 19, 20, 23] and R["figs"] == [1, 2, 12, 19, 20], str([R["tabs"], R["figs"]]))
        ok("Références : CONSORT, SPIRIT, ICH E9, Gamble (plan daté), EMA ; texte Méthodes (Shapiro-Wilk, CONSORT, Rubin)", all(k in R["refs"] for k in ["consort", "spirit", "ich", "gamble", "ema", "sampl"]) and "Shapiro-Wilk" in R["M"] and "CONSORT" in R["M"] and "Rubin" in R["M"], str(R["refs"]))
        ok("Écran : schéma, tableaux et figures avec leurs noms DatAR, recommandations, texte Méthodes ; sans données, pas de bouton « Préparer »", "Schéma de l'analyse" in R["txt"] and "Comparaison de groupes (variables continues)" in R["txt"] and "Grilles de rédaction" in R["txt"] and "Plan complet" in R["txt"] and await pg.locator("[data-sapgo]").count() == 0, R["txt"][:300])
        # ---------- 2. figer la version 1 ----------
        await freeze(pg, "Dr Porteur", rev="M. Méthodo")
        V = await pg.evaluate("(() => { const v = P.fiche.sap.versions[0]; return { n: v.n, by: v.by, rev: v.rev, h: v.hash, ctx: v.ctx, part: v.partiel, tabs: v.tabs, ev: P.fiche.events.map(e => e.t).join(' | '), et: etapesEtat().find(e => e.k === 'plan').done, dirty: sapDirty(), st: document.querySelector('.sap-bar').innerText, reg: registreLire()[0].fiche.sap.versions.length }; })()")
        ok("Version 1 figée : auteur, relecteur, empreinte SHA-256, contexte (avant les données), journal du projet, étape « plan figé » cochée, registre", V["n"] == 1 and V["by"] == "Dr Porteur" and V["rev"] == "M. Méthodo" and re.fullmatch(r"[0-9a-f]{64}", V["h"]) and V["ctx"] == {"data": False, "items": 0, "princ": False} and not V["part"] and "version 1 figée" in V["ev"] and V["et"] and not V["dirty"] and "Version 1 figée" in V["st"] and V["reg"] == 1, json.dumps(V, ensure_ascii=False)[:400])
        h2 = await pg.evaluate("(() => { const v = P.fiche.sap.versions[0]; return MK.sha256(JSON.stringify({ n: v.n, d: v.d, by: v.by, rev: v.rev, motif: v.motif, A: v.A, H: v.H, txt: v.txt, meth: v.meth })); })()")
        ok("Empreinte recalculable à partir du contenu figé (intégrité vérifiable)", h2 == V["h"])
        ok("Bouton « Figer » inactif tant que le plan n'a pas changé", await pg.evaluate("document.querySelector('#sap-frz').disabled"))
        # ---------- 3. modifier une réponse : les suivantes sont reprises ; motif obligatoire ----------
        await pg.click("#v-plan .sap-ans [data-sape='norm']"); await pg.wait_for_timeout(150)
        mid = await pg.evaluate("[P.fiche.sap.H.length, document.querySelector('#sap-qtt').textContent, !!document.querySelector('#sap-keep'), !!document.querySelector('.sap-opt.cur')]")
        await pg.click("#sap-keep"); await pg.wait_for_timeout(150)
        back = await pg.evaluate("[P.fiche.sap.H.length, sapDirty()]")
        ok("Modifier une réponse : la question revient avec la réponse précédente marquée ; « Garder la réponse précédente » restaure tout le plan", mid[0] == 6 and "loi normale" in mid[1] and mid[2] and mid[3] and back == [12, False], str([mid, back]))
        await pg.click("#v-plan .sap-ans [data-sape='norm']"); await pg.wait_for_timeout(100); await answer(pg, "oui")
        M2 = await pg.evaluate("[P.fiche.sap.H, P.fiche.sap.A.norm, sapDirty(), P.fiche.sap.journal.slice(-1)[0].t]")
        ok("Réponse changée (normalité : oui) : réponses suivantes reprises, plan marqué modifié, changement tracé", len(M2[0]) == 12 and M2[1] == "oui" and M2[2] and "Je ne sais pas → Oui" in M2[3], str(M2))
        await pg.click("#sap-frz"); await pg.wait_for_selector(".ov #sap-mot"); await pg.fill("#sap-by", "Dr Porteur"); await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(400)
        again = await pg.locator(".ov #sap-mot").count()
        await pg.fill("#sap-mot", "Normalité établie sur l'étude pilote"); await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(500)
        V2 = await pg.evaluate("(() => { const S = P.fiche.sap; return [S.versions.length, S.versions[1].motif, S.versions[1].hash !== S.versions[0].hash, sapDirty()]; })()")
        ok("Version 2 : motif obligatoire (la boîte revient sans motif), version enregistrée avec son motif", again == 1 and V2 == [2, "Normalité établie sur l'étude pilote", True, False], str([again, V2]))
        await pg.click("[data-sapvdf='2']"); await pg.wait_for_timeout(200); df = await pg.inner_text(".ov")
        ok("Écarts entre versions : réponse modifiée, étapes retirées et ajoutées, motif", "Normalité" in df and "Je ne sais pas" in df and "Étapes ajoutées" in df and "Test t de Student ou de Welch" in df and "étude pilote" in df, df[:400])
        await pg.click(".ov .dlg-f button"); await pg.wait_for_timeout(100)
        async with pg.expect_download() as d: await pg.click("#sap-md")
        md = pathlib.Path(await (await d.value).path()).read_text(encoding="utf-8")
        ok("Téléchargement Markdown : version, empreinte, réponses, schéma, tableaux, Méthodes, références", (await d.value).suggested_filename == "plan_analyse_restrict_v2.md" and "**Version 2**" in md and V2[0] == 2 and "SHA-256" in md and "## Réponses" in md and "Tableau 2 — Comparaison de groupes" in md and "## Références" in md and "CONSORT 2025" in md, md[:300])
        async with pg.expect_download() as d: await pg.click("#sap-docx")
        ok("Téléchargement Word du plan", (await d.value).suggested_filename.endswith("_v2.docx"))
        # ---------- 4. interface en anglais ----------
        await pg.evaluate("SET.lang = 'en'; renderPlan()"); en = await pg.inner_text("#v-plan")
        ok("Interface en anglais : schéma, réponses, Méthodes", "Analysis outline" in en and "Your answers" in en and "Planned tables and figures" in en, en[:200])
        ok("Anglais : textes du plan traduits (aucun libellé français dans le schéma)", "Primary analysis" in en and "Analyse principale" not in en and "Student's or Welch's t test" in en and "Text for the Methods section" in en, en[:300])
        await pg.evaluate("SET.lang = 'fr'; renderPlan()")
        # ---------- 5. projet avec données : rapprochement, Méthodes, liste de contrôle, classeur, rapport, dossier ----------
        await pg.evaluate("go('projet')"); await pg.click("#pj-demo"); await pg.wait_for_timeout(700)
        await pg.evaluate("go('plan')"); await pg.wait_for_timeout(150); await pg.click("#sap-pre"); await pg.wait_for_timeout(100)
        pre = await pg.evaluate("[P.fiche.acronyme, P.fiche.sap.H, (P.fiche.sap.versions || []).length]")
        AMAP = {"obj": "comp", "design": "cohorte", "yType": "binaire", "paired": "indep", "k": "2", "expct": "oui", "adjO": "multi", "rare": "ok", "sub": "non", "mult": "non", "miss": "low", "centre": "fe"}
        while True:
            qid = await pg.evaluate("(sapNextQ(P.fiche.sap) || {}).id || null")
            if not qid or qid not in AMAP: break
            await answer(pg, AMAP[qid])
        await pg.evaluate("go('projets')"); await pg.wait_for_timeout(300)
        if await pg.locator("#po-link").count(): await pg.click("#po-link"); await pg.wait_for_timeout(1500)
        await pg.evaluate("go('plan')"); await pg.wait_for_timeout(150)
        go_btns = await pg.locator("[data-sapgo]").count()
        await freeze(pg, "Dr Démo")
        C = await pg.evaluate("(() => { const v = sapLast(); return { pre: P.fiche.sap.pre, tabs: v.tabs, ctx: v.ctx }; })()")
        ok("Projet de démonstration : plan séparé du projet précédent, prérempli (analyse), « Préparer » proposé, contexte (données chargées)", pre[0] == "LACTA-DEMO" and pre[1][0] == "stage" and set(pre[1]) <= {"stage", "obj", "design", "yType", "paired", "adjO", "adjR", "sub", "centre"} and pre[2] == 0 and go_btns >= 4 and C["tabs"] == [1, 3, 7, 9] and C["ctx"]["data"] is True, json.dumps([pre, go_btns, C], ensure_ascii=False))
        await pg.click("[data-sapgo='t:logit']"); await pg.wait_for_timeout(600)
        ok("« Préparer dans Tableaux » ouvre l'onglet Tableaux avec le type prévu", await pg.evaluate("CUR === 'tables' && AN.spec.type === 'logit'"))
        await pg.evaluate("(() => { " + SP + """ const a = { ...sp('desc', { vars: ['Age', 'Sexe'], group: 'Groupe' }), id: 'pl1', title: 'Tableau 1 par groupe', created: nowISO() }; const b = { ...sp('corr', { vars: ['Age', 'Lactate'] }), id: 'pl2', title: 'Corrélations âge-lactate', created: nowISO() }; P.items.push(a, b); go('explo'); })()"""); await pg.wait_for_timeout(1500)
        ex = await pg.evaluate("[document.querySelector('#it-pl1 header').innerText, document.querySelector('#it-pl2 header').innerText]")
        ok("Résultats exploratoires : « Prévu au plan » (Tableau 1) et « Hors plan » (corrélations)", "Prévu au plan" in ex[0] and "Hors plan" in ex[1], str(ex))
        await pg.evaluate("go('plan')"); await pg.wait_for_timeout(300); pt = await pg.inner_text("#v-plan")
        ok("Écran du plan : réalisé / pas encore réalisé, liste « Réalisé hors plan »", "réalisé (1)" in pt and "pas encore réalisé" in pt and "Réalisé hors plan (1)" in pt and "Corrélations âge-lactate" in pt, pt[:200])
        mt = await pg.evaluate("methodsText(P.items)")
        ok("Texte Méthodes : plan figé après le chargement des données et avant toute analyse gardée (contexte réel, A33) ; analyses hors plan exploratoires", "Un plan d'analyse statistique a été rédigé et figé le" in mt and "après le chargement des données et avant toute analyse gardée" in mt and "présentées comme exploratoires" in mt, mt[:600])
        cl = await pg.evaluate("(() => { const r = clRows('strobe'); const C = clRows('consort'); return [r.find(x => x.id === '12a').ev, r.find(x => x.id === '20').ev, C.find(x => x.id === '24').auto + ' ' + C.find(x => x.id === '24').ev]; })()")
        ok("Liste de contrôle : 12a (plan daté), 20 (analyses hors plan), CONSORT 24 (plan à rendre accessible)", "plan d'analyse statistique" in cl[0] and "1 analyse(s) hors du plan" in cl[1] and cl[2].startswith("part") and "version 1" in cl[2], str(cl))
        wb = await pg.evaluate("(() => { const wb = buildWorkbook(); const ws = wb.Sheets['Plan_analyse']; const rows = XLSX.utils.sheet_to_json(ws); return [wb.SheetNames.includes('Plan_analyse'), rows.length, rows[0].Version, rows[0].Redige_par, String(rows[0].SHA256).length]; })()")
        ok("Classeur : feuille Plan_analyse (étapes, version, auteur, empreinte)", wb[0] and wb[1] >= 6 and wb[2] == 1 and wb[3] == "Dr Démo" and wb[4] == 64, str(wb))
        rp = await pg.evaluate("(async () => { P.definitif = ['pl1']; freezeItem(P.items.find(i => i.id === 'pl1')); const g = await creerGel(); const m = await reportModel(g, { textes: true, sap: true }); return m && m.sap ? reportMD(m).md : 'x'; })()")
        ok("Rapport : annexe « Plan d'analyse statistique (version 1…) », texte Méthodes prévu, tableau des versions", "Annexe — Plan d'analyse statistique (version 1" in rp and "Texte Méthodes prévu" in rp and "Versions du plan d'analyse" in rp, rp[-500:])
        await pg.evaluate("pfSave(true)")
        # Attente active (jusqu'à 20 s) : l'écriture dans le dossier du projet peut être plus lente sur certaines machines
        for _ in range(40):
            await pg.wait_for_timeout(500); files = await pg.evaluate("__ls()")
            if sum(f.startswith("plan_analyse/") for f in files) >= 3: break
        pf = [f for f in files if f.startswith("plan_analyse/")]
        ok("Dossier du projet : plan_analyse/ (version Markdown et JSON, journal du plan)", any(re.fullmatch(r"plan_analyse/plan_analyse_v1_\d{4}-\d{2}-\d{2}\.md", f) for f in pf) and any(f.endswith(".json") for f in pf) and "plan_analyse/journal_plan.csv" in pf, str(pf))
        js = json.loads(await pg.evaluate("__read(__ls().find(f => /plan_analyse_v1_.*json$/.test(f))).then(b => b.text())"))
        ok("Fichier JSON de la version : réponses, empreinte, contexte", js["n"] == 1 and js["A"]["obj"] == "comp" and len(js["hash"]) == 64 and js["ctx"]["data"] is True)
        await pg.evaluate("go('projets')"); await pg.wait_for_timeout(300); lt = await pg.inner_text("#v-projets")
        ok("Mes projets : colonne « Plan d'analyse » (v1 et sa date ; v2 pour le projet précédent)", "Plan d'analyse" in lt and "v1 ·" in lt and "v2 ·" in lt, lt[:400])
        st = await pg.evaluate("JSON.parse(stateJSON()).fiche.sap.versions.length")
        ok("État de l'application (classeur) : plan et versions conservés dans la fiche", st == 1)
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(300); pj = await pg.inner_text("#v-projet")
        ok("Fiche du projet : ligne « Plan d'analyse » et étape « Plan d'analyse statistique figé »", "version 1 figée le" in pj and "Plan d'analyse statistique figé" in pj, pj[:300])
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests réussis"); return all(RES)
if __name__ == "__main__":
    sys.exit(0 if asyncio.run(main()) else 1)
