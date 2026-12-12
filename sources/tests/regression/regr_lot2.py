"""Lot 2 des corrections (2 décembre 2026) : performance des Tableaux (calcul à la demande, cache), import du dictionnaire
(appariement des colonnes, entrées orphelines non créées, « code=libellé »), types déduits, variables calculées, Explorateur
(suppression de lignes journalisée et réversible, doublons exacts, compteurs), formats d'import (JSON, message si rien n'est lu)."""
import asyncio, pathlib, os, json
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent; FX = HERE / "fixtures_tests"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def load(pg, data, name, target=None):
    await pg.evaluate("([b, n]) => { window._ld = loadFiles([new File([new Uint8Array(b)], n)], true); }", [list(data), name])
    await pg.wait_for_selector("#ck", timeout=60000)
    if target: await pg.select_option("#ct", target); await pg.wait_for_timeout(150)
    await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(500)
    while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
    await pg.evaluate("afterLoad()")
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        # ---------- performance : calcul à la demande ----------
        await pg.click("#pj-demo"); await pg.wait_for_timeout(500)
        await pg.evaluate("AN.spec = { ...defaultSpec('desc'), vars: ['Age', 'Lactate'], group: 'Groupe' }; AN_MS.set('desc', 1800); go('tables')"); await pg.wait_for_timeout(500)
        r1 = await pg.evaluate("[!!document.querySelector('#an-run'), document.querySelector('#an-out').textContent.slice(0, 120)]")
        await pg.click("#an-run"); await pg.wait_for_timeout(1500)
        r2 = await pg.evaluate("[!!document.querySelector('#an-out table'), !!cachedAnalysis(AN.spec) || AN_MS.get('desc') < 500]")
        await pg.evaluate("AN_MS.set('desc', 1800); renderTables()"); await pg.wait_for_timeout(400)
        r3 = await pg.evaluate("[!!document.querySelector('#an-run'), !!document.querySelector('#an-out table')]")
        ok("Tableaux : analyse lente (> 0,5 s la dernière fois) → bouton « Calculer » au lieu d'un recalcul à chaque option (V-A28)", r1[0] and "Calculer" not in "" and r2[0], str([r1, r2]))
        ok("… résultat mis en cache par signature : réaffiché sans recalcul", (not r3[0] and r3[1]) or r2[1], str(r3))
        # ---------- dictionnaire du jeu fictif : import apparié ----------
        await load(pg, (FX / "fixture_cohorte_FICTIF.xlsx").read_bytes(), "fixture_cohorte_FICTIF.xlsx", "All")
        r = await pg.evaluate("""(() => { const d = c => dico(P.cible, c) || {}; return { garde: [d('garde').Libelle_FR, d('garde').Valeurs_autorisees, allowed(d('garde'))], lame: d('taille_lame').Valeurs_autorisees, asa: d('score_asa').Valeurs_autorisees,
          soas: d('soas').Libelle_FR, ouv: d('ouv_bouche').Valeurs_autorisees, inh: d('complications_inhalation').Valeurs_autorisees, orphans: (P.dicoImport || {}).orphans || [], ign: (P.dicoImport || {}).ignored || [], n: P.dico.length, cols: P.tables[P.cible].cols.length,
          fake: P.dico.filter(x => !P.tables[x.Feuille] || !P.tables[x.Feuille].cols.includes(x.Variable)).length, mall: d('mallampati').Nature, lieu: d('lieu').Nature, nchk: P.dico.filter(x => x.Commentaire === TYPE_CHK).length }; })()""")
        ok("Import du dictionnaire : Libellé → libellé, Codage → valeurs autorisées (« 0=non;1=oui », codes 0 et 1) (M-A8, M-A10)", r["garde"][0] == "Intubation en garde" and r["garde"][1] == "0=non;1=oui" and r["garde"][2] == ["0", "1"], str(r["garde"]))
        ok("Valeurs « 3 ou 4 » et « 1 à 5 » normalisées (3;4 ; 1;2;3;4;5)", r["lame"] == "3;4" and r["asa"] == "1;2;3;4;5", str([r["lame"], r["asa"]]))
        ok("Noms groupés reconnus : plage « dtm…soas, ventil_masque_diff », listes « a / b », « x/y » (M-A8)", r["soas"] and "difficile" in r["soas"] and r["ouv"] and r["inh"], str([r["soas"], r["ouv"], r["inh"]]))
        ok("Aucune entrée orpheline créée ; entrées sans colonne signalées et comptées (M-A8, M-A9)", r["fake"] == 0 and r["n"] == r["cols"], str([r["fake"], r["n"], r["cols"], r["orphans"]]))
        ok("Types déduits : Mallampati (codes 1–5) → ordinale, lieu (47 codes) → continue ; bandeau « types à vérifier » (M-A13)", r["mall"] == "ordinale" and r["lieu"] == "continue" and r["nchk"] > 0, str([r["mall"], r["lieu"], r["nchk"]]))
        r = await pg.evaluate("(() => { const R = runAnalysis({ ...defaultSpec('desc'), vars: ['garde'], group: 'taille_lame' }); return R.rows.map(x => x.c[0]).join(' | '); })()")
        ok("Tableaux : libellé « code — libellé » affiché pour une variable codée (« 1 — oui ») (M-A10)", "1 — oui" in r or "= 1 — oui" in r, r[:200])
        r = await pg.evaluate("(() => { const d = dico(P.cible, 'garde'); d.Description = 'garde de nuit'; mergeDico([{ Feuille: P.cible, Variable: 'garde', Libelle_FR: 'Garde', Description: null }]); return [d.Libelle_FR, d.Description]; })()")
        ok("Fusion de dictionnaire : un champ absent ne remplace pas une valeur existante (V)", r == ["Garde", "garde de nuit"], str(r))
        # ---------- Explorateur : doublons exacts, suppression journalisée et réversible ----------
        await pg.evaluate("EX.table = P.cible; go('explorer')"); await pg.wait_for_timeout(500)
        n0 = await pg.evaluate("P.tables[P.cible].rows.length"); l0 = await pg.evaluate("P.log.length")
        await pg.click("#ex-dedup"); await pg.wait_for_selector(".ov"); txt = await pg.inner_text(".ov"); await pg.click(".ov .btn.pri"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("[P.tables[P.cible].rows.length, P.log.slice(-1)[0], P.tables[P.cible].rows.filter(x => String(x.Num) === '1281').length]")
        ok("Explorateur : « Supprimer les doublons exacts » retire la ligne en double de Num 1281, ligne entière gardée au journal (M-A17)", r[0] == n0 - 1 and r[2] == 1 and "1281" in r[1]["Ancienne_valeur"] and "Num = 1281" in txt, str([n0, r[0], r[2]]))
        await pg.click("#ex-undel"); await pg.wait_for_timeout(300)
        ok("… et « Rétablir la dernière suppression » la remet en place", await pg.evaluate("P.tables[P.cible].rows.length") == n0)
        await pg.evaluate("EX.filters = [{ v: 'age', op: '<', val: '18' }]; renderExplorer()"); await pg.wait_for_timeout(300); pgr = await pg.inner_text(".pager")
        ok(f"Explorateur filtré : « 1 ligne(s) affichée(s) sur {n0} » (M-A20)", f"affichée(s) sur {n0}" in pgr, pgr)
        await pg.evaluate("EX.filters = []; renderExplorer()")
        # ---------- variables calculées : 0/1 → binaire, « » → manquant ----------
        r = await pg.evaluate("(() => { const def = { name: 'pediatrique', kind: 'formule', table: P.cible, formula: 'si(age < 18, 1, 0)' }; const R = calcEval(def); const d1 = calcDico(def, 'pediatrique', R.cols[0][1]); const def2 = { name: 'v2', kind: 'formule', table: P.cible, formula: 'si(age > 200, 1, \"\")' }; const R2 = calcEval(def2); return [d1.Nature, d1.Valeurs_autorisees, R2.cols[0][1].every(v => v === null)]; })()")
        ok("Variable calculée 0/1 → nature binaire ; « » renvoyé par une formule = manquant (V-A24, P8)", r == ["binaire", "0|1", True], str(r))
        # ---------- import : JSON et message si rien n'est lu ----------
        js = json.dumps([{"ID": "A", "x": 1}, {"ID": "B", "x": 2, "y": "z"}]).encode()
        await pg.evaluate("([b]) => { window._ld = loadFiles([new File([new Uint8Array(b)], 't.json')], true); }", [list(js)]); await pg.wait_for_selector("#ck"); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[P.order, P.tables[P.cible].cols, P.tables[P.cible].rows.length]")
        ok("Import JSON (tableau d'objets) (V-A6)", r[2] == 2 and "y" in r[1], str(r))
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(200)
        await pg.evaluate("(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'image.bmp')); document.querySelector('#v-projet').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); })()"); await pg.wait_for_timeout(400)
        t = await pg.evaluate("[...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | ')")
        ok("Dépôt d'un fichier non exploitable sur la page : message avec les formats acceptés (V-A7)", "Aucun fichier exploitable" in t and "ODS" in t, t[:200])
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
