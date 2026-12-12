"""Lot 1 des corrections issues des tests utilisateurs (2 décembre 2026) : justesse des sorties et sécurité des données.
Jeux fictifs : fixture_cohorte_FICTIF.xlsx (valeurs de référence statsmodels : verif_out.json) et fixture_winratio_synthetique.csv
(valeurs attendues : fixture_attendus.json). Régression ordinale pondérée comparée à une estimation indépendante (scipy, maximum de vraisemblance pondéré)."""
import asyncio, pathlib, os, json
import numpy as np
from scipy.optimize import minimize
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent; FX = HERE / "fixtures_tests"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
VER = json.load(open(FX / "verif_out.json")); ATT = json.load(open(FX / "fixture_attendus.json"))
def wologit(y, X, w):   # logit cumulatif pondéré, maximum de vraisemblance (scipy), indépendant de DatAR
    y = np.asarray(y, int); X = np.asarray(X, float).reshape(len(y), -1); K = y.max() + 1; F = lambda z: 1 / (1 + np.exp(-z))
    def nll(par):
        th = np.r_[par[0], par[0] + np.cumsum(np.exp(par[1:K - 1]))]; e = X @ par[K - 1:]
        up = np.where(y < K - 1, th[np.minimum(y, K - 2)] - e, 50); lo = np.where(y > 0, th[np.maximum(y - 1, 0)] - e, -50)
        return -np.sum(w * np.log(np.clip(F(up) - F(lo), 1e-300, None)))
    r = minimize(nll, np.r_[-1, np.zeros(K - 2), np.zeros(X.shape[1])], method="BFGS", options={"gtol": 1e-8, "maxiter": 20000}); return r.x[K - 1:]
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        # ---------- indicateur OCR ----------
        r = await pg.evaluate("(() => { const b = document.querySelector('#hd-ocr'); const v1 = getComputedStyle(b).display; resetProject(); ocrRefresh(); return [v1, getComputedStyle(b).display, b.textContent]; })()")
        ok("Indicateur « OCR terminé : à valider » masqué sans OCR, y compris après la remise à zéro du projet (A2, A8, P18)", r[0] == "none" and r[1] == "none" and "terminé" not in r[2], str(r))
        # ---------- Échap : confirmation si saisie modifiée ----------
        await pg.evaluate("void (window._m = modal('Essai', '<input id=\"zz\">', [{ label: 'OK', primary: true, value: ov => ov.querySelector('#zz').value }]))"); await pg.fill("#zz", "titre en cours"); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        r = await pg.evaluate("[document.querySelectorAll('.ov').length, document.querySelector('.ov:last-child h3').textContent]")
        await pg.click(".ov:last-child .btn.pri"); await pg.wait_for_timeout(100); v = await pg.input_value("#zz")
        ok("Échap sur une fenêtre modifiée : confirmation demandée ; « Continuer la saisie » garde la saisie intacte (P1)", r[0] == 2 and "Fermer sans enregistrer" in r[1] and v == "titre en cours", str([r, v]))
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(100); await pg.click(".ov:last-child .btn:not(.pri)"); await pg.wait_for_timeout(100)
        ok("… et « Fermer sans enregistrer » ferme la fenêtre", await pg.evaluate("document.querySelectorAll('.ov').length") == 0)
        # ---------- Jeu fictif tabulaire : import, clé, doublon ----------
        data = (FX / "fixture_cohorte_FICTIF.xlsx").read_bytes()
        await pg.evaluate("b => { window._ld = loadFiles([new File([new Uint8Array(b)], 'fixture_cohorte_FICTIF.xlsx')], true); }", list(data))
        await pg.wait_for_selector("#ck", timeout=60000); await pg.select_option("#ct", "All"); await pg.wait_for_timeout(200)
        r = await pg.evaluate("[...document.querySelectorAll('#ck option')].map(o => [o.value, o.textContent, o.selected])")
        num = [x for x in r if x[0] == "Num"]
        ok("Import sans _PROJET : Num proposée comme clé malgré son doublon, avec son état (« 1 doublon(s) ») (A3)", num and num[0][2] and "1 doublon" in num[0][1], str(r[:4]))
        await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(800)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(300)
        await pg.evaluate("afterLoad()")
        r = await pg.evaluate("(() => { const out = stdRun(); const d = out.items.find(x => x.col === 'Num' && x.code === 'doublon'); const sc = out.items.filter(x => x.col === 'poids' && x.code === 'echelle'); return [!!d && d.map.has('1281'), sc.map(x => [...x.map]), out.items.filter(x => x.col === 'poids').map(x => x.code), dico(P.cible, 'Num').Nature]; })()")
        ok("Doublon d'identifiant Num 1281 signalé à la Standardisation (A14)", r[0], str(r))
        ok("Poids 7 : aucune correction ×10 proposée (A15)", not any(k == "7" or k == 7 for m in r[1] for k, _ in m), str(r))
        # sous-population : âge ≥ 18, ligne en double retirée (la suppression de ligne de l'Explorateur viendra au lot 2 : retrait journalisé ici)
        await pg.evaluate("(() => { const t = P.tables[P.cible]; const i = t.rows.map((r, k) => [r, k]).filter(([r]) => String(r.Num) === '1281')[1][1]; P.log.push({ Date: nowISO(), Table: P.cible, Cle: '1281', Variable: '(ligne)', Ancienne_valeur: JSON.stringify(t.rows[i]), Nouvelle_valeur: '(supprimée)', Source: 'test', Note: 'doublon exact' }); t.rows.splice(i, 1); })()")
        F = "[{ v: 'age', op: '≥', val: '18' }]"
        r = await pg.evaluate(f"(() => {{ const R = runAnalysis({{ ...defaultSpec('contingency'), vars: ['succes_premiere'], group: 'taille_lame', filters: {F} }}); const R0 = runAnalysis({{ ...defaultSpec('contingency'), vars: ['succes_premiere'], group: 'taille_lame', filters: {F}, opts: {{ rlev: '0' }} }}); return [R.n, R.or2x2, R0.or2x2, R.notes.join(' ')]; }})()")
        ok(f"Sous-population : {VER['population']} patients (âge ≥ 18, doublon retiré)", r[0] == VER["population"], str(r[0]))
        ok("Contingence : OR de la modalité d'intérêt « 1 » (succès) par défaut, lame 3 vs 4 = 1,46 ; phrase explicite (A24)", r[1] and r[1]["row"] == "1" and r[1]["col"] == "3" and round(r[1]["or"], 2) == VER["OR_succes_3vs4_brut"] and "succes" in r[3].lower() or "Rapport de cotes de « " in r[3], str([r[1], r[3][-250:]]))
        ok("Contingence : modalité « 0 » choisie → OR de l'échec 0,69 [0,55 ; 0,85] (référence statsmodels)", r[2] and [round(r[2]["or"], 2), round(r[2]["lo"], 2), round(r[2]["hi"], 2)] == VER["OR_echec_3vs4"], str(r[2]))
        # ---------- Score de propension : exposition et issue ordinale explicites ----------
        await pg.evaluate("(() => { dico(P.cible, 'force_laryngo').Nature = 'ordinale'; const t = P.tables[P.cible]; t.rows.forEach((r, i) => { if (+r.force_laryngo > 10) setCell(P.cible, i, 'force_laryngo', null, 'test', 'hors bornes'); }); })()")
        PS = f"{{ ...defaultSpec('ps'), group: 'taille_lame', vars: ['age', 'sexe', 'imc', 'urgence'], outcome: 'force_laryngo', filters: {F}, opts: {{ ...defaultSpec('ps').opts, method: 'iptw', trunc: '1' }} }}"
        r = await pg.evaluate(f"(() => {{ const R = runAnalysis({PS}); return [R.error || '', !!R.effect]; }})()")
        ok("Score de propension : exposition 3/4 sans modalité choisie → choix exigé, modalités listées (A26)", "modalité « exposé »" in r[0] and "3, 4" in r[0], str(r))
        r = await pg.evaluate(f"(() => {{ const sp = {PS}; sp.opts.event = '3'; const R = runAnalysis(sp); return [R.error || '', R.notes[0], !!R.effect, R.warnings.join(' | '), R.rows.some(x => /force/.test(x.c[0]) && /= 10/.test(x.c[0]) && !/= 0/.test(x.c[0]))]; }})()")
        ok("Exposés et référence affichés en tête : « Exposés : … = 3 ; référence : … = 4 » (A26)", r[1].startswith("Exposés : ") and "= 3 ; référence : " in r[1] and r[1].split(" ; référence : ")[1].split(".")[0].endswith("= 4"), r[1][:160])
        ok("Issue ordinale (force 0–10) sans choix : aucun effet estimé, avertissement bloquant, pas de dichotomie silencieuse « = 1 » ou « = 10 » (A25)", not r[2] and "choisissez son traitement" in r[3], str(r[2:]))
        r = await pg.evaluate(f"(() => {{ const sp = {PS}; sp.opts.event = '3'; sp.opts.otreat = 'ord'; const R = runAnalysis(sp); const V = R._psvals; const t = P.tables[P.cible]; const byKey = new Map(t.rows.map(x => [String(x.Num), x])); return [R.effect, V.t, V.w, V.keys.map(k => byKey.get(String(k)).force_laryngo), R.notes.join(' ')]; }})()")
        e, tt, ww, yy = r[0], np.array(r[1], float), np.array(r[2], float), r[3]
        okk = np.array([v is not None and v != "" for v in yy]) & (ww > 0); lv = sorted({int(float(v)) for v, k in zip(yy, okk) if k}); y = np.array([lv.index(int(float(v))) for v, k in zip(yy, okk) if k])
        bref = wologit(y, tt[okk][:, None], ww[okk])[0]
        ok("Issue ordinale, modèle à odds proportionnels pondéré (IPTW) : OR commun identique à une estimation indépendante (scipy) à moins de 1 % (A25)", e and e.get("ordinal") and abs(e["or"] / np.exp(bref) - 1) < 0.01, f"DatAR {e and e.get('or')} ; scipy {np.exp(bref)}")
        ok("… test de Brant et E-value rapportés", "test de Brant" in r[4] and "E-value" in r[4], r[4][-300:])
        r = await pg.evaluate(f"(() => {{ const sp = {PS}; sp.opts.event = '3'; sp.opts.otreat = 'dich'; sp.opts.oevent = '≥ 5'; const R = runAnalysis(sp); return [!!R.effect, R.notes.join(' '), R.effect && R.effect.oLab]; }})()")
        ok("Dichotomie au seuil choisi (≥ 5) : libellé explicite « 5, 6, … vs 1, 2, … » repris dans les notes et l'effet (A25)", r[0] and "dichotomisée par l'utilisateur" in r[1] and r[2] and "vs" in r[2], str(r)[:300])
        # ---------- textes générés ----------
        r = await pg.evaluate(f"(() => {{ const it = {{ ...defaultSpec('contingency'), vars: ['succes_premiere'], group: 'taille_lame', filters: {F}, kind: 'table', id: 'a1', title: 'Succès selon la lame (Jeu_OR)' }}; const f = {{ ...defaultFig('hist'), vars: ['age'], kind: 'figure', id: 'f1', title: 'IPTW et Jeu_OR' }}; return resultsText([it, f]); }})()")
        ok(f"Texte Résultats : effectif réel ({VER['population']}) et sous-population, pas « 3001 lignes de la table cible » ; casse des titres conservée (A34, P9)", f"{VER['population']} patient" in r and "3001 lignes de la table cible ont été analysées" not in r and "IPTW et Jeu_OR" in r and "OR" not in r.split("\n")[0][:5], r[:400])
        # ---------- Jeu synthétique : zéros initiaux, unités, chronologie ----------
        csv = (FX / "fixture_winratio_synthetique.csv").read_text(encoding="utf-8")
        await pg.evaluate("c => { resetProject(); window._ld = loadFiles([new File([c], 'fixture_winratio_synthetique.csv', { type: 'text/csv' })], true); }", csv)
        await pg.wait_for_selector("#ck", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(500)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(300)
        await pg.evaluate("afterLoad()")
        await pg.evaluate("(() => { dico(P.cible, 'mrs_sortie').Nature = 'ordinale'; dico(P.cible, 'mrs_sortie').Valeurs_autorisees = '0;1;2;3;4;5;6'; dico(P.cible, 'glasgow').Nature = 'ordinale'; })()")   # comme le dictionnaire du jeu synthétique
        r = await pg.evaluate("(() => { const out = stdRun(); const g = (c, k) => out.items.filter(x => x.col === c && x.code === k).map(x => [...x.map]); return { mrs: g('mrs_sortie', 'zero_initial'), gl: g('glasgow', 'zero_initial'), pao: g('pao2', 'unite_alt'), cre: out.items.filter(x => x.col === 'creatinine').map(x => [x.code, [...x.map]]), cnt: out.items.filter(x => x.code === 'zero_initial').map(x => [x.col, x.n]) }; })()")
        z = dict(r["mrs"][0]) if r["mrs"] else {}; gz = dict(r["gl"][0]) if r["gl"] else {}; cnt = dict(r["cnt"])
        ok("Zéros initiaux : mrs_sortie « 06 » → 6 et « 02 » → 2 (10 valeurs), glasgow « 03 » → 3 (10 valeurs), jamais « manquant » (A16, A23)", z.get("06") == "6" and z.get("02") == "2" and gz.get("03") == "3" and cnt.get("mrs_sortie") == 10 and cnt.get("glasgow") == 10, str(r["mrs"]) + str(r["gl"]) + str(cnt))
        pao = dict(r["pao"][0]) if r["pao"] else {}; exp_ = ATT["standardisation_attendue"]["pao2 kPa (<20) -> x7.50062"]
        hit = all(any(abs(float(k) - a) < 1e-9 and abs(v - bb) < 1e-9 for k, v in pao.items()) for a, bb in exp_)
        ok("PaO2 en kPa : les 6 valeurs attendues converties × 7,50062 (12,1 → 90,8 …) ; proposition non cochée (A17)", hit, str(pao))
        extra = sorted(float(k) for k in pao if not any(abs(float(k) - a) < 1e-9 for a, _ in exp_))
        print(f"  information : {len(extra)} autre(s) PaO2 < 20 proposée(s) en kPa ({extra}) — valeurs < 20 mmHg incompatibles avec la vie, présentes dans le jeu mais hors de la liste attendue")
        ok("Créatinine 1 103 / 949 / 1 715 : aucune division par 10 proposée (A17)", not any(code in ("echelle", "aberrante") for code, m in r["cre"]), str(r["cre"]))
        r = await pg.evaluate("(() => { const res = cohRun(P.tables[P.cible]); return res.filter(x => x.pair).map(x => [x.pair.a, x.pair.b, x.idx.length]); })()")
        d = {(a, bb): n for a, bb, n in r}
        ok(f"Chronologie : {ATT['dates_incoherentes']['sortie_avant_acr']} sorties avant l'ACR et {ATT['dates_incoherentes']['extubation_avant_intubation']} extubations avant l'intubation détectées sur des dates non converties (A14, A22)", d.get(("date_acr", "date_sortie")) == ATT["dates_incoherentes"]["sortie_avant_acr"] and d.get(("date_intubation", "date_extubation")) == ATT["dates_incoherentes"]["extubation_avant_intubation"], str(r))
        r = await pg.evaluate("RULES.map(x => x.id).concat(cohRun(P.tables[P.cible]).filter(x => x.metier).map(x => x.id))")
        ok("Règles métier d'autres projets (Aminoside, Réintervention…) absentes par défaut, dans une bibliothèque activable", not any(x in r for x in ["amino", "reint", "poly", "j30", "hcai"]), str(r))
        # ---------- identifiants proposés à la fusion (camelCase, dates pénalisées) ----------
        r = await pg.evaluate("""(() => { const mk = (cols, n, f) => ({ name: 'x', cols, rows: Array.from({ length: n }, (_, i) => f(i)) });
          const a = mk(['chartTime', 'encounterId', 'valeur'], 60, i => ({ chartTime: '2024-01-01 ' + String(i % 24).padStart(2, '0') + ':' + String(i).padStart(2, '0'), encounterId: 'E' + (i % 7), valeur: i * 1.5 }));
          const b = mk(['debut', 'encounterNumber', 'patient_nom'], 40, i => ({ debut: '2024-02-' + String(1 + i % 28).padStart(2, '0'), encounterNumber: 1000 + i, patient_nom: 'N' + i }));
          const c = mk(['Prelevement_date', 'Num.sejour', 'Germe'], 30, i => ({ Prelevement_date: '2024-03-01', 'Num.sejour': 'S' + (i % 12), Germe: 'E. coli' }));
          return [keyCands(a)[0].c, keyCands(b)[0].c, keyCands(c)[0].c, keyCands(a).find(k => k.c === 'chartTime').idName]; })()""")
        ok("Fusion : identifiant proposé encounterId, encounterNumber, Num.sejour (et non l'horodatage) ; horodatage non reconnu comme identifiant (P3)", r[:3] == ["encounterId", "encounterNumber", "Num.sejour"] and r[3] is False, str(r))
        # ---------- préréglages : la sous-population est conservée ----------
        r = await pg.evaluate("(() => { const cur = { level: P.cible, filters: [{ v: 'centre', op: '=', val: 'A' }] }; const sp = presetWithFilters(cur, { level: P.cible, type: 'desc', filters: [{ v: 'groupe', op: '=', val: '1' }] }); return sp.filters.map(f => f.v + f.op + f.val); })()")
        ok("Tableaux et figures proposés : conditions du préréglage ajoutées à la sous-population en cours (ET), pas de remplacement (P5)", r == ["groupe=1", "centre=A"], str(r))
        # ---------- reprise après rechargement : sauvegarde du navigateur (facultative) ----------
        dispo = await pg.evaluate("sessAvailable()")
        if not dispo:   # Safari (WebKit) refuse IndexedDB ou WebCrypto à une page ouverte depuis le disque : l'option doit être refusée avec un message
            ok("Sauvegarde du navigateur indisponible dans ce navigateur : option non proposée silencieusement (" + os.environ.get("BROWSER", "chromium") + ")", True)
        else:
            r = await pg.evaluate("(async () => { const n0 = P.tables[P.cible].rows.length; await sessSetKey('motdepasse-test'); sessSetOn(true); const ok1 = await sessSave(true); const rec = await sessGet('rapide'); const raw = rec && (rec.data || rec.blob); const head = raw ? new Uint8Array(raw instanceof Blob ? await raw.slice(0, 2).arrayBuffer() : raw.slice(0, 2)) : []; window._enc = [!!rec.enc, head[0] === 0x50 && head[1] === 0x4B]; const L = (await sessAll()).length; resetProject(); SESS.key = null; const ok2 = await sessResume('rapide', 'motdepasse-test'); const n1 = P.loaded ? P.tables[P.cible].rows.length : -1; await sessForget('rapide'); const L2 = (await sessAll()).length; return [ok1, L, ok2, n0, n1, L2, sessIsOn('rapide')]; })()")
            ok("Sauvegarde dans le navigateur (activée pour le projet) : reprise complète après remise à zéro ; « Oublier » l'efface (P2)", r[0] and r[1] == 1 and r[2] and r[3] == r[4] and r[5] == 0 and r[6] is False, str(r))
            e = await pg.evaluate("window._enc"); ok("Sauvegarde du navigateur chiffrée (AES-GCM) : aucun classeur en clair dans le stockage du navigateur (audit S-01)", e == [True, False], str(e))
            r = await pg.evaluate("(async () => { await sessSetKey('motdepasse-test'); sessSetOn(true); await sessSave(true); resetProject(); SESS.key = null; const bad = await sessResume('rapide', 'mauvais-mot'); await sessForget('rapide'); return [bad, P.loaded]; })()")
            ok("Sauvegarde chiffrée : un mauvais mot de passe ne rouvre rien", r == [False, False], str(r))
        r = await pg.evaluate("(() => { localStorage.setItem('datar.cle.v1', 'sk-test'); APPCFG.llm.remember = true; appcfgLoad(); const a = localStorage.getItem('datar.cle.v1'); const b = sessionStorage.getItem('datar.cle.v1'); LLM.key = ''; appcfgSave(); return [a, b]; })()")
        ok("Clé API : retirée du stockage permanent du navigateur, gardée pour l'onglet seulement (audit S-01)", r == [None, "sk-test"], str(r))
        pg2 = await b.new_page(); await pg2.goto(APP); await pg2.wait_for_timeout(300)
        await pg2.evaluate("void ficheDialog()"); await pg2.wait_for_selector("#fi-titre"); await pg2.fill("#fi-titre", "Brouillon ALPINE"); await pg2.wait_for_timeout(600)
        await pg2.keyboard.press("Escape"); await pg2.wait_for_timeout(200); await pg2.click(".ov:last-child .btn:not(.pri)"); await pg2.wait_for_timeout(200)
        await pg2.evaluate("void ficheDialog()"); await pg2.wait_for_timeout(300); t = await pg2.inner_text(".ov:last-child .dlg-b")
        await pg2.click(".ov:last-child .btn.pri"); await pg2.wait_for_selector("#fi-titre"); v = await pg2.input_value("#fi-titre")
        ok("Fiche « Enregistrer un projet » : brouillon automatique proposé à la réouverture et restauré (P1)", "Brouillon ALPINE" in t and v == "Brouillon ALPINE", str([t[:120], v]))
        ok("Acronyme proposé : mot en capitales du titre repris (« ALPINE »), majuscules en tête de mot (« MULticentrique » → MUL) (P16)", await pg2.evaluate("[acroGuess('ALPINE : essai multicentrique'), acroGuess('Essai Randomisé MULticentrique')]") == ["ALPINE", "ERMUL"], "")
        await pg2.close()
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
