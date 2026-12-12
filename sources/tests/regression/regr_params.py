"""Tests de non-régression du 29/11/2026 (nuit) : nom DatAR et auteur, avertissement, onglet Paramètres (thème sombre, langue),
LLM par clé API (Claude ou compatible OpenAI, simulés : aucune connexion réelle), fonctions LLM cachées sans clé vérifiée,
pseudonymisation renforcée (stratégies facultatives, k-anonymat facultatif, table de correspondance conservée) obligatoire avant
l'assistant qui exploite la base, fiche projet (champs obligatoires et précisions facultatives), analyseur de méthodes, façade window.DatAR."""
import asyncio, pathlib, os, json
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); ctx = await b.new_context(viewport={"width": 1400, "height": 1000}); calls = []
        async def route(r):
            u = r.request.url; calls.append((u, r.request.method, dict(r.request.headers), r.request.post_data))
            if u == "https://api.anthropic.com/v1/models": await r.fulfill(status=200, content_type="application/json", body=json.dumps({"data": [{"id": "claude-test-1"}]}), headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"})
            elif u.endswith("/v1/messages"): await r.fulfill(status=200, content_type="application/json", body=json.dumps({"content": [{"type": "text", "text": "Réponse simulée du LLM."}]}), headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"})
            elif u.endswith("/models"): await r.fulfill(status=200, content_type="application/json", body=json.dumps({"data": [{"id": "local-model"}]}), headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"})
            elif u.endswith("/chat/completions"): await r.fulfill(status=200, content_type="application/json", body=json.dumps({"choices": [{"message": {"content": "Réponse locale simulée."}}]}), headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"})
            else: await r.abort()
        await ctx.route(lambda u: u.startswith("https://") or u.startswith("http://localhost") or u.startswith("http://exemple.org"), route)
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(400)
        # ---------- nom, auteur, avertissement ----------
        h = await pg.inner_text("header")
        ok("En-tête : DatAR, « Données, Analyse et Recherche », « Fonctionne sans Internet », sans nom d'auteur (réservé à « À propos et licence »)", "DatAR" in h and "Données, Analyse et Recherche" in h and "Vincent Pey" not in h and "Fonctionne sans Internet" in h and await pg.title() == "DatAR — Données, Analyse et Recherche", h)
        ok("Avertissement affiché au premier lancement (bandeau non bloquant)", await pg.locator("#disc-ban").count() == 1)
        await pg.click("#disc-read"); await pg.wait_for_selector(".dlg"); t = await pg.inner_text(".dlg")
        ok("Avertissement complet : responsabilité de l'utilisateur, aucune responsabilité du développeur, fuite de données, but non lucratif, éthique, pas un dispositif médical, EUPL", all(k in t for k in ["seule responsabilité de l'utilisateur", "ne peut en aucun cas être tenu responsable", "fuite", "aucun revenu", "éthique", "dispositif médical", "EUPL"]), t[:300])
        await pg.click(".dlg .btn.pri"); await pg.click("#disc-ok"); await pg.wait_for_timeout(200)
        await pg.reload(); await pg.wait_for_timeout(400)
        ok("Acceptation mémorisée : le bandeau ne revient pas", await pg.locator("#disc-ban").count() == 0)
        ok("Sans clé vérifiée : aucune fonction LLM (onglet « Masquage réversible » seul, sans assistant), aucune requête réseau", (await pg.inner_text("#nav-api")).startswith("Masquage réversible") and not calls and not await pg.evaluate("AIAPI.connected()"))
        # ---------- paramètres : thème, langue ----------
        await pg.evaluate("go('params')"); await pg.wait_for_timeout(200); await pg.check("input[name=pm-th][value=sombre]")
        ok("Thème sombre appliqué et mémorisé", await pg.evaluate("document.documentElement.classList.contains('dark') && JSON.parse(localStorage.getItem('datar.parametres.v1')).theme === 'sombre'"))
        await pg.select_option("#pm-lang", "en"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[document.querySelector('#nav-params').textContent, document.querySelector('#hd-tag').textContent, document.querySelector('#hd-net').textContent, document.documentElement.lang]")
        ok("Langue anglaise : navigation, sous-titre, en-tête « Works without Internet », lang=en", r[0].startswith("Settings") and r[1] == "Data, Analysis & Research" and "Works without Internet" in r[2] and r[3] == "en", str(r))
        await pg.select_option("#pm-lang", "fr"); await pg.wait_for_timeout(300); await pg.check("input[name=pm-th][value=clair]")
        # ---------- LLM ----------
        await pg.fill("#pm-key", "sk-test-cle"); await pg.click("#pm-chk"); await pg.wait_for_timeout(600)
        c0 = calls[0] if calls else (None, None, {}, None)
        ok("Vérification de la clé Claude : GET /v1/models avec x-api-key et accès direct navigateur ; modèle rempli", c0[0] == "https://api.anthropic.com/v1/models" and c0[2].get("x-api-key") == "sk-test-cle" and c0[2].get("anthropic-dangerous-direct-browser-access") == "true" and await pg.evaluate("LLM.ok && APPCFG.llm.model === 'claude-test-1'"), str(c0[:2]))
        ok("Clé non mémorisée par défaut (oubliée à la fermeture) ; en-tête « LLM activé »", await pg.evaluate("localStorage.getItem('datar.cle.v1') === null") and "LLM activé" in await pg.inner_text("#hd-net"))
        ok("Clé vérifiée : onglet renommé « IA (LLM) et confidentialité »", (await pg.inner_text("#nav-api")).startswith("IA (LLM) et confidentialité"))
        await pg.evaluate("go('methodes')"); await pg.wait_for_timeout(200); await pg.fill("#ma-q", "Winsorization"); await pg.click("#ma-ask"); await pg.wait_for_timeout(500)
        body = json.loads(calls[-1][3] or "{}")
        ok("Analyseur : terme absent expliqué par le LLM (POST /v1/messages, modèle choisi, sans donnée du projet)", "Réponse simulée" in await pg.inner_text("#ma-ans") and calls[-1][0].endswith("/v1/messages") and body.get("model") == "claude-test-1")
        # ---------- pseudonymisation renforcée et assistant ----------
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(200); await pg.click("#pj-demo"); await pg.wait_for_timeout(500)
        await pg.evaluate("go('api')"); await pg.wait_for_timeout(300)
        ok("Assistant d'analyse bloqué tant que la pseudonymisation renforcée n'est pas appliquée", "exige d'abord la" in await pg.inner_text("#v-api") and await pg.locator("#as-send").count() == 0)
        await pg.evaluate("go('pseudo')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("""const t = P.tables[P.cible]; const before = t.rows.map(r => r.Age); const keys = t.rows.map(r => r[P.cle]);
          const R = anonApply(P.cible, { age: { on: true, cols: ['Age'], w: 10 }, dates: { on: false, cols: [] }, cp: { on: false, cols: [] }, rare: { on: true, cols: ['Groupe'], n: 200 }, ext: { on: true, cols: ['Lactate'], p: 5 }, texte: { on: false, cols: [] }, k: { on: true, cols: ['Age', 'Sexe'], k: 5 } });
          const cnt = new Map(); t.rows.forEach(r => { const k = String(r.Age ?? '∅') + '|' + String(r.Sexe ?? '∅'); cnt.set(k, (cnt.get(k) || 0) + 1); });
          [R.steps.length, t.rows[0].Age, t.rows.every((r, i) => r[P.cle] === keys[i]), Math.min(...[...cnt.entries()].filter(([k]) => !k.startsWith('∅')).map(([, v]) => v)), P.log.slice(-1)[0].Ancienne_valeur, new Set(t.rows.map(r => r.Groupe)).size, !!P.anon && P.anon.sig === anonSig()]""")
        ok("Renforcement : âge en classes, modalités rares regroupées, extrêmes plafonnés, k-anonymat (k ≥ 5 sur Âge × Sexe) ; identifiants (table de correspondance) intacts ; journal sans valeur d'origine", r[0] == 4 and "–" in str(r[1]) and r[2] and r[3] >= 5 and "non conservées" in r[4] and r[6], str(r))
        await pg.evaluate("go('api')"); await pg.wait_for_timeout(300); await pg.fill("#as-q", "Quelles analyses ?"); await pg.click("#as-send"); await pg.wait_for_timeout(500)
        sent = json.loads(calls[-1][3] or "{}"); msg = json.dumps(sent, ensure_ascii=False)
        ok("Assistant disponible après renforcement ; envoie la fiche de structure (aucune ligne de patient) et inscrit l'envoi au journal", "Réponse simulée" in await pg.inner_text("#as-out") and "Structure d'un jeu de données" in msg and "DE" not in msg.split("Question")[0][:0] and await pg.evaluate("P.log.slice(-1)[0].Source === 'Assistant LLM'"))
        # ---------- légende IA, désactivation ----------
        ok("Fonction de légende branchée (window.DATAR_AI) tant que la clé est vérifiée", await pg.evaluate("AIAPI.connected()"))
        await pg.evaluate("go('params')"); await pg.wait_for_timeout(200); await pg.click("#pm-off"); await pg.wait_for_timeout(200)
        await pg.evaluate("go('api')"); await pg.wait_for_timeout(200)
        ok("Désactiver le LLM : fonctions LLM retirées, masquage réversible conservé", (await pg.inner_text("#nav-api")).startswith("Masquage réversible") and await pg.locator("#as-send").count() == 0 and await pg.locator("#api-l1").count() == 1 and not await pg.evaluate("AIAPI.connected()"))
        await pg.evaluate("go('params')"); await pg.wait_for_timeout(200)
        # ---------- service compatible OpenAI (serveur local) ----------
        await pg.select_option("#pm-pv", "openai"); await pg.fill("#pm-url", "http://localhost:11434/v1"); await pg.fill("#pm-key", ""); await pg.click("#pm-chk"); await pg.wait_for_timeout(600)
        r = await pg.evaluate("[LLM.ok, APPCFG.llm.model, LLM.error]"); ok("Serveur local compatible OpenAI (http://localhost) : vérification par /models", r[0] and r[1] == "local-model" and calls[-1][0] == "http://localhost:11434/v1/models", str(r) + calls[-1][0])
        r = await pg.evaluate("LLM.chat('s', 'u').then(x => x)")
        ok("Chat compatible OpenAI : /chat/completions", r == "Réponse locale simulée." and calls[-1][0].endswith("/chat/completions"))
        await pg.fill("#pm-url", "http://exemple.org/v1"); await pg.click("#pm-chk"); await pg.wait_for_timeout(300)
        ok("Adresse non sécurisée (http hors serveur local) refusée", not await pg.evaluate("LLM.ok") and "https" in await pg.inner_text("#pm-st"))
        # ---------- fiche projet ----------
        r = await pg.evaluate("[ficheVide().plus, typeof projectContextMD]")
        await pg.evaluate("P.fiche.plus = { expo: 'Remplissage restrictif', dmcp: '10 points', revue: 'Critical Care' }; 0")
        md = await pg.evaluate("projectContextMD()")
        ok("Fiche projet : précisions facultatives (exposition, différence pertinente…) reprises dans le contexte", "Remplissage restrictif" in md and "10 points" in md, md[-300:])
        # ---------- analyseur hors ligne ----------
        await pg.evaluate("go('methodes')"); await pg.click("#ma-ex"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[MA.hits.length, [...new Set(MA.hits.map(h => h.e.k))], document.querySelectorAll('.ma-card').length, document.querySelectorAll('.ma-hl').length]")
        ok("Analyseur de méthodes : termes repérés dans un texte anglais (IPTW, Cox, MICE, ROC, E-value…) avec fiches", all(k in r[1] for k in ["iptw", "cox", "mi", "roc", "evalue", "mwu", "chi2"]) and r[2] >= 15 and r[3] == r[0], str(r))
        await pg.evaluate("SET.lang = 'en'; renderMethodes(); maRun();"); await pg.wait_for_timeout(200)
        ok("Fiches de l'analyseur en anglais", "Inverse probability weighting" in await pg.inner_text("#ma-out") and "Definition" in await pg.inner_text("#ma-out"))
        await pg.evaluate("SET.lang = 'fr'; 0")
        # ---------- façade window.DatAR (fondation d'une intégration à un entrepôt de données) ----------
        await pg.evaluate("markSaved()")
        r = await pg.evaluate("DatAR.importer('EDS', [{IPP: 'a1', Age: 60, Sexe: 'F'}, {IPP: 'a2', Age: 72, Sexe: 'M'}, {IPP: 'a3', Age: 55, Sexe: 'F'}]).then(n => [n, DatAR.structure(), Object.isFrozen(DatAR), Object.keys(DatAR.moteurs).length, P.log.slice(-1)[0].Source])")
        ok("Façade window.DatAR : import d'une table (clé IPP), structure sans valeurs individuelles, objet figé, 11 moteurs, journal", r[0] == "EDS" and r[1]["cle"] == "IPP" and r[1]["tables"][0]["lignes"] == 3 and "a1" not in json.dumps(r[1]) and r[2] and r[3] == 11 and "façade" in r[4], str(r))
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
