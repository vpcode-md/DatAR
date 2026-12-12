"""Lot 4, deuxième partie : critères multiples du score de propension (A27), variables calculées (modification, recalcul en cascade,
manquants produits, somme_dispo0 : V-A21), dictionnaire en masse (§ 4.2), « Tout exporter » (P22), infobulle de concordance (V-A12),
source déjà retenue (V-A13). Jeu synthétique : fixture_winratio_synthetique.csv (aucune donnée patient)."""
import asyncio, pathlib, os, json, io, zipfile, base64, warnings
import numpy as np, pandas as pd, statsmodels.api as sm
from statsmodels.stats.multitest import multipletests
from playwright.async_api import async_playwright
warnings.filterwarnings("ignore")
HERE = pathlib.Path(__file__).resolve().parent; FX = HERE / "fixtures_tests"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); ctx = await b.new_context(viewport={"width": 1400, "height": 1000}, accept_downloads=True); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        csv = (FX / "fixture_winratio_synthetique.csv").read_text(encoding="utf-8")
        await pg.evaluate("c => { window._ld = loadFiles([new File([c], 'cohorte_synth.csv', { type: 'text/csv' })], true); }", csv)
        await pg.wait_for_selector("#ck", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(400)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
        await pg.evaluate("(() => { afterLoad(); const d = c => dico(P.cible, c); d('groupe').Nature = 'binaire'; d('deces_j1j3').Nature = 'binaire'; d('centre').Nature = 'nominale'; ['auc', 'poids_iptw', 'pao2', 'creatinine', 'glasgow'].forEach(c => d(c).Nature = 'continue'); ensureDico(); })()")
        # ---------- A27 ----------
        r = await pg.evaluate("""(() => { const sp = { ...defaultSpec('ps'), group: 'groupe', vars: ['glasgow', 'pao2'], outcome: 'deces_j1j3', opts: { ...defaultSpec('ps').opts, method: 'iptw', event: '1', oevent: '1.0', outcomes2: 'auc ; creatinine', madj: 'holm' } };
          const R = runAnalysis(sp); const R1 = runAnalysis({ ...sp, outcome: 'auc', opts: { ...sp.opts, outcomes2: '', oevent: '' } }); return { err: R.error || null, m: R.multi, p1: R1.effect ? R1.effect.p : null, rows: R.rows.filter(x => /même score|corrigé/.test(x.c.join(' '))).map(x => x.c.join(' | ')), meth: methodsText([{ ...sp, kind: 'table', id: 'tm' }]) }; })()""")
        M = r["m"] or {}; ref = multipletests(M.get("p", [1]), method="holm")[1] if M else []
        ok("Score de propension, plusieurs critères (A27) : autres critères analysés avec le même score, p corrigés par Holm (= statsmodels multipletests)", not r["err"] and M.get("vars") == ["deces_j1j3", "auc", "creatinine"] and abs(M["p"][1] - r["p1"]) < 1e-12 and max(abs(a - b) for a, b in zip(M["padj"], ref)) < 1e-12 and len(r["rows"]) == 4 and "Holm" in r["meth"], json.dumps(r, ensure_ascii=False)[:600])
        # ---------- variables calculées ----------
        c = await pg.evaluate("""(async () => { const t = P.tables[P.cible]; CV.editing = null; await calcCreate({ kind: 'formule', table: P.cible, name: 'pf', formula: 'pao2 / 0.5', dec: 2 }); await calcCreate({ kind: 'formule', table: P.cible, name: 'pf2', formula: 'pf * 2', dec: 2 }); await calcCreate({ kind: 'formule', table: P.cible, name: 'pf3', formula: 'pf2 + pf', dec: 2 });
          const before = t.rows[0].pf3; CV.editing = 'pf'; await calcCreate({ kind: 'formule', table: P.cible, name: 'pf', formula: 'pao2 / 0.25', dec: 2 }); const after = t.rows[0].pf3; const p0 = +t.rows[0].pao2;
          const g = calcGraph(); const sd0 = CALC.compile('somme_dispo0(glasgow_x, auc_x)', [...t.cols, 'glasgow_x', 'auc_x']); const v0 = sd0.error ? 'ERR ' + sd0.error : sd0.f({ glasgow_x: null, auc_x: null }); const v1 = sd0.error ? null : sd0.f({ glasgow_x: 3, auc_x: null });
          CV.mode = 'formule'; CV.tpl = 'libre'; CV.table = P.cible; CV.name = 'test_m'; CV.formula = 'auc * 2'; renderCalc(); go('calc'); await new Promise(r => setTimeout(r, 300)); const pv = (document.querySelector('#cv-prev') || {}).innerText || '';
          return { before, after, p0, g, v0, v1, pv, edits: document.querySelectorAll('[data-cedit]').length, deps: (document.querySelector('#cv-list') || {}).innerText || '' }; })()""")
        ok("Variable calculée modifiée (§ 4.3) : les variables dépendantes sont recalculées en cascade, dans l'ordre (pf → pf2 → pf3)", abs(float(c["after"]) - 3 * c["p0"] / 0.25) < 0.01 and abs(float(c["before"]) - 3 * c["p0"] / 0.5) < 0.01 and ["pf", "pf2"] in c["g"] and ["pf2", "pf3"] in c["g"] and ["pf", "pf3"] in c["g"], json.dumps(c, ensure_ascii=False)[:500])
        ok("Liste : bouton « Modifier » et graphe des dépendances affiché", c["edits"] >= 3 and "pf → pf2" in c["deps"], c["deps"][:300])
        ok("Aperçu : valeurs manquantes produites et motif (variable source manquante)", "Valeurs manquantes produites" in c["pv"] and "auc (" in c["pv"], c["pv"][:300])
        ok("somme_dispo0 (V-A21) : 0 quand aucune valeur n'est disponible, somme sinon", c["v0"] == 0 and c["v1"] == 3, str((c["v0"], c["v1"])))
        # ---------- dictionnaire en masse ----------
        d = await pg.evaluate("""(async () => { go('dico'); await new Promise(r => setTimeout(r, 300)); DC.q = ''; DC.orig = ''; DC.sel.clear(); renderDico(); const host = document.querySelector('#v-dico');
          const trs = [...host.querySelectorAll('tbody tr')].filter(tr => /pao2|creatinine/.test(tr.dataset.k)); trs.forEach(tr => { const c = tr.querySelector('.dc-ck'); c.checked = true; c.dispatchEvent(new Event('change')); });
          host.querySelector('#dc-bn').value = 'continue'; host.querySelector('#dc-bu').value = 'µmol/L'; host.querySelector('#dc-bgo').click(); await new Promise(r => setTimeout(r, 100));
          const u = ['pao2', 'creatinine'].map(v => dico(P.cible, v).Unite);
          const tr0 = [...document.querySelectorAll('#v-dico tbody tr')].find(tr => /auc$/.test(tr.dataset.k)); const td = tr0.querySelector('td[data-c="Libelle_FR"]'); const dt = new DataTransfer(); dt.setData('text/plain', 'Aire sous la courbe\\tArea under the curve\\nPaO2 artérielle\\tArterial PaO2\\n');
          td.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); const nx = tr0.nextElementSibling;
          DC.orig = 'calc'; renderDico(); const nCalc = document.querySelectorAll('#v-dico tbody tr').length; DC.orig = '';
          return { u, l1: dico(P.cible, 'auc').Libelle_FR, e1: dico(P.cible, 'auc').Libelle_EN, l2: nx ? DIDX.get(nx.dataset.k).Libelle_FR : null, nCalc }; })()""")
        ok("Dictionnaire en masse (§ 4.2) : unité appliquée aux variables cochées ; plage collée depuis un tableur (2 lignes × 2 colonnes) ; filtre « calculées »", d["u"] == ["µmol/L", "µmol/L"] and d["l1"] == "Aire sous la courbe" and d["e1"] == "Area under the curve" and d["l2"] == "PaO2 artérielle" and d["nCalc"] >= 3, json.dumps(d, ensure_ascii=False))
        # ---------- Tout exporter ----------
        await pg.evaluate("(() => { P.items.push({ ...defaultSpec('desc'), id: 'tex1', kind: 'table', title: 'Tableau 1', vars: ['auc', 'pao2'], group: 'groupe', created: nowISO() }); go('exports'); })()"); await pg.wait_for_timeout(300)
        async with pg.expect_download(timeout=60000) as dl: await pg.click("#ex-every")
        f = await (await dl.value).path(); z = zipfile.ZipFile(f); names = z.namelist()
        ok("« Tout exporter » (P22) : une archive avec le classeur complet, les scripts R et Python, le dictionnaire, le journal et un mode d'emploi", any(n.endswith("_complet.xlsx") for n in names) and any(n.endswith(".R") for n in names) and any(n.endswith(".py") for n in names) and "Dictionnaire.csv" in names and "LISEZMOI.txt" in names, str(names))
        h = await pg.evaluate("(() => { go('aide'); return document.body.innerText.includes('Utiliser DatAR dans un cadre intégré'); })()")
        ok("Aide : « Utiliser DatAR dans un cadre intégré »", h)
        # ---------- V-A12 ----------
        t = await pg.evaluate("verdTip({ verdict: 'À vérifier', n: 40, within: 80, wci: [65, 89], agreeIdx: 0.82 })")
        ok("Infobulle du statut de concordance (V-A12) : critère et valeurs observées", "90 %" in t and "CCC" in t and "80" in t and "[IC 95 %" in t, t)
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
