"""Tests de non-régression : chaque constat critique et majeur de l'audit, rejoué dans Chrome."""
import asyncio, json, os, re, zipfile, io, sys
import openpyxl
from playwright.async_api import async_playwright

import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
RES = []
def ok(name, cond, detail=""):
    RES.append((bool(cond), name, detail)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))

async def fresh(b):
    ctx = await b.new_context(accept_downloads=True); pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:200])); pg.on("dialog", lambda d: asyncio.ensure_future(d.dismiss()))
    await pg.goto(APP); await pg.wait_for_timeout(250); pg._errs = errs; return pg

async def load_analyse(pg, f, key_ok=True):
    await pg.set_input_files('.mode input[data-m="analyse"]', f); await pg.wait_for_selector(".dlg .btn.pri", timeout=30000)
    if key_ok: await pg.click(".dlg .btn.pri")
    await pg.wait_for_timeout(300)

async def demo(pg):
    await pg.click("#pj-demo"); await pg.wait_for_timeout(300)

async def download(pg, sel):
    async with pg.expect_download(timeout=60000) as dl: await pg.click(sel)
    d = await dl.value; path = "dl_" + d.suggested_filename; await d.save_as(path); return path

import shutil
for _f in ["2_fusion_baseA_reference.xlsx", "2_fusion_baseB_avec_correspondance_IPP.xlsx", "2_fusion_microbiologie_detail.csv", "1_analyse_jeu_definitif.csv"]:
    if (EX / _f).exists() and not _pl.Path(_f).exists(): shutil.copy(EX / _f, _f)
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))

        # ---------- Import ----------
        pg = await fresh(b); await load_analyse(pg, "cp1252.csv")
        v = await pg.evaluate("P.tables[P.cible].rows.map(r => r.ville).join('|')"); ok("C7 CSV Windows-1252 : accents conservés", v == "Orléans|Besançon", v)
        pg = await fresh(b); await load_analyse(pg, "sep_tie.csv")
        v = await pg.evaluate("[P.tables[P.cible].cols.join('|'), P.tables[P.cible].rows[0]['Poids, kg']]"); ok("C8 séparateur « ; » malgré « Poids, kg »", v[0] == "id|Poids, kg|Taille, cm" and v[1] == "70,5", str(v))
        pg = await fresh(b); await load_analyse(pg, "dup.csv")
        v = await pg.evaluate("[P.tables[P.cible].cols.join('|'), JSON.stringify(P.tables[P.cible].rows[0])]"); ok("C9 en-têtes dupliqués renommés, valeurs à leur place", v[0].startswith("id|age|age_2|Colonne_4|poids|Colonne_6") and '"age_2":"46"' in v[1], str(v))
        pg = await fresh(b); await load_analyse(pg, "missing.csv")
        v = await pg.evaluate("[nature(P.cible,'a'), nature(P.cible,'b')]"); ok("M8 NA / ND / « . » traités comme manquants (colonnes continues)", v == ["continue", "continue"], str(v))
        pg = await fresh(b); await pg.set_input_files('.mode input[data-m="analyse"]', "measure_first.csv"); await pg.wait_for_selector(".dlg #ck")
        v = await pg.eval_on_selector("#ck", "e => e.value"); ok("M3 la clé par défaut n'est pas une mesure", v == "__new", v)
        pg = await fresh(b); await pg.set_input_files('.mode input[data-m="analyse"]', "dates.xlsx"); await pg.wait_for_selector(".dlg .btn.pri"); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(200)
        v = await pg.evaluate("[P.tables[P.cible].rows.map(r => r.Date_entree).join('|'), nature(P.cible, 'Date_entree')]"); ok("M1 dates Excel lues en dates ISO", v[0] == "2023-01-15|2023-02-20 14:30" and v[1] == "date", str(v))
        pg = await fresh(b); await load_analyse(pg, "formula.csv")
        v = await pg.evaluate("csvOf(P.tables[P.cible].rows, P.tables[P.cible].cols, P.cible)"); ok("M7/M-sécu CSV : formules neutralisées, nombres négatifs intacts", "'=HYPERLINK" in v and ";-5" in v and "'@cmd" in v, v[-60:])

        # ---------- Classeur complet avec les exemples de fusion ----------
        pg = await fresh(b); await pg.set_input_files('.mode input[data-m="fusion"]', ["2_fusion_baseA_reference.xlsx", "2_fusion_baseB_avec_correspondance_IPP.xlsx", "2_fusion_microbiologie_detail.csv"]); await pg.wait_for_selector(".dlg input[name=mda-m]"); await pg.check(".dlg input[name=mda-m][value=fab]"); await pg.click(".dlg .dlg-f button.pri"); await pg.wait_for_selector(".dlg #fw-ref")
        ref = await pg.eval_on_selector("#fw-ref", "e => e.value"); ok("C10 référence proposée : base à une ligne par patient (et non la microbiologie)", "microbio" not in ref.lower(), ref)
        await pg.evaluate("""() => { const tr = [...document.querySelectorAll('tr[data-t]')].find(t => /baseB.*Sheet1$/i.test(t.dataset.t)); const m = tr.querySelector('.fw-m');
          m.value = [...m.options].map(o => o.value).find(v => /_Correspondance$/.test(v)); m.dispatchEvent(new Event('change')); tr.querySelector('.fw-mf').value = 'IPP'; tr.querySelector('.fw-mt').value = 'ID_etude';
          const tc = [...document.querySelectorAll('tr[data-t]')].find(t => /_Correspondance$/.test(t.dataset.t)); tc.querySelector('.fw-k').value = ''; }""")
        await pg.click(".dlg .btn.pri"); await pg.wait_for_selector(".dlg table.data"); await pg.click(".dlg .btn:not(.pri)"); await pg.wait_for_timeout(200)
        n = await pg.evaluate("getData(P.cible).rows.length"); ok("C10 base fusionnée : 120 lignes (pas de duplication)", n == 120, str(n))
        await pg.click("#nav-exports"); path = await download(pg, "#ex-all"); wb = openpyxl.load_workbook(path, read_only=True)
        ok("C4 classeur complet exporté avec les exemples de fusion (noms de feuilles uniques)", len(wb.sheetnames) == len(set(wb.sheetnames)) and all(len(s) <= 31 for s in wb.sheetnames), str(wb.sheetnames))
        pg2 = await fresh(b); await pg2.set_input_files("#pj-f", path); await pg2.wait_for_timeout(800)
        v = await pg2.evaluate("[P.cible, P.order.join('|'), P.tables[P.cible] && P.tables[P.cible].rows.length, document.querySelectorAll('.dlg').length]")
        ok("C3 rechargement du classeur : noms de tables longs restaurés, sans redemander la cible", v[3] == 0 and "2_fusion_baseB_avec_correspondance_IPP" in v[1] and v[2] == 120, str(v))
        szs = os.path.getsize(path); ok("C5 classeur compressé", szs < 60000, f"{szs} octets")

        # ---------- Fusion : identifiants manquants, correspondance ambiguë, agrégation sans date ----------
        pg = await fresh(b); await pg.set_input_files('.mode input[data-m="fusion"]', ["ipp_ambig_ref.csv", "ipp_ambig_b.csv", "ipp_ambig_map.csv"]); await pg.wait_for_selector(".dlg input[name=mda-m]"); await pg.check(".dlg input[name=mda-m][value=fab]"); await pg.click(".dlg .dlg-f button.pri"); await pg.wait_for_selector(".dlg #fw-ref")
        await pg.evaluate("""() => { document.querySelector('#fw-ref').value = 'ipp_ambig_ref'; const tr = [...document.querySelectorAll('tr[data-t]')].find(t => t.dataset.t === 'ipp_ambig_b'); const m = tr.querySelector('.fw-m'); m.value = 'ipp_ambig_map'; m.dispatchEvent(new Event('change'));
          tr.querySelector('.fw-mf').value = 'IPP'; tr.querySelector('.fw-mt').value = 'ID_etude'; [...document.querySelectorAll('tr[data-t]')].find(t => t.dataset.t === 'ipp_ambig_map').querySelector('.fw-k').value = ''; }""")
        await pg.click(".dlg .btn.pri"); await pg.wait_for_selector(".dlg table.data"); txt = await pg.inner_text(".dlg"); await pg.click(".dlg .btn:not(.pri)")
        v = await pg.evaluate("P.tables.ipp_ambig_b.rows.map(r => r.ID_fusion).join('|')"); ok("C12 correspondance IPP → 2 ID : non appariée et signalée", v == "|E3" and "ambigu" in txt, v)
        pg = await fresh(b)
        v = await pg.evaluate("""(() => { resetProject(); const mk = (a) => { Object.defineProperty(a, '__cols', { value: Object.keys(a[0]) }); return a; };
          addTable('R', mk([{ ID: 'P1', v: 1 }, { ID: null, v: 2 }, { ID: 'P3', v: 3 }])); addTable('S', mk([{ ID: 'P1', w: 10 }, { ID: null, w: 99 }, { ID: 'P3', w: 30 }])); P.cible = 'R'; P.cle = 'ID'; finalizeProject();
          return getData('R').rows.map(r => r.w ?? 'null').join('|'); })()"""); ok("C11 pas de jointure sur identifiant manquant", v == "10|null|30", v)
        pg = await fresh(b); await demo(pg)
        v = await pg.evaluate("(() => { const r = aggregateLong({ table: 'Microbiologie', key: 'ID', time: '', end: '', concept: '', cval: '', value: 'Germe', ref: 'Date_chirurgie', w: [NaN, NaN], f: 'n', bounds: [NaN, NaN], name: 'Nb_germes' }); return [r.nonzero, r.total]; })()")
        ok("C13 agrégation « nombre de mesures » sans date : comptes non nuls", v[0] == 160, str(v))

        # ---------- Statistiques ----------
        v = await pg.evaluate("""(() => { const a = [], b = []; const r = S.rng(5); for (let i = 0; i < 40; i++) a.push(10 + 2 * (r() - .5)); for (let i = 0; i < 15; i++) b.push(11 + 14 * (r() - .5));
          const mt = meanTestFor([a, b]); return [mt.test, mt.lev.p < 0.05]; })()""")
        ok("C14 Welch choisi quand Levene est significatif", v == ["welch", True], str(v))
        v = await pg.evaluate("(() => { const a=[],b=[],c=[]; const r=S.rng(9); for(let i=0;i<30;i++){a.push(r());b.push(r()*6);c.push(r()*12);} return meanTestFor([a,b,c]).test; })()"); ok("C14 ANOVA de Welch au-delà de 2 groupes", v == "welch_anova", v)
        v = await pg.evaluate("(() => { const a = Array.from({length: 200000}, (_, i) => Math.sin(i)); const d = S.describe(a); S.fdBins(a); return d.n; })()"); ok("C17 aucune erreur au-delà de 124 500 valeurs", v == 200000, str(v))
        v = await pg.evaluate("(() => { const g = [0,1,2].map(k => Array.from({length: 50000}, (_, i) => Math.cos(i * (k + 1)))); const t = performance.now(); S.levene(g); S.anova(g); return performance.now() - t; })()"); ok("C18 ANOVA/Levene linéaires (3 × 50 000 en moins de 200 ms)", v < 200, f"{v:.0f} ms")
        v = await pg.evaluate("S.mannWhitney([1.1,2.3,3.2,4.5],[2.2,5.1,6.3,7.4,8.8,9.1,10.2,11.5,12.1,13.3,14.4,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33]).method"); ok("M stat Mann-Whitney exact dès qu'un groupe ≤ 8 (comme scipy)", v == "exact", v)
        v = await pg.evaluate("S.smd([1,1,1],[0,0,0],true)"); ok("M stat DMS binaire 100 % vs 0 % non nulle", v is None or v > 1e9 or v == float("inf"), str(v))
        v = await pg.evaluate("""(() => { const r = S.rng(3), y=[], x1=[], x2=[]; for (let i=0;i<400;i++){ const pas=130+20*(r()-.5)*3.4, age=60+10*(r()-.5)*3.4; const e=-17.6+0.1*pas+0.07*age; x1.push(pas); x2.push(age); y.push(r() < 1/(1+Math.exp(-e)) ? 1 : 0);} return S.logistic(y,[x1,x2],["pas","age"]).separation; })()""")
        ok("M stat pas de faux diagnostic de séparation (constante élevée)", v is False, str(v))
        v = await pg.evaluate("fmtP(0.0486)"); ok("M3 p = 0,0486 affiché « 0,049 »", v == "0,049", v)

        # ---------- Recodage, filtres, édition ----------
        await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(200)
        v = await pg.evaluate("""(async () => { EX.table = 'Recueil'; const p = recodeDialog('Recueil', 'Lactate'); await new Promise(r => setTimeout(r, 100)); document.querySelector('#rc-m').value = 'cut'; document.querySelector('#rc-p').value = '2,5 ; 3,5'; document.querySelector('#rc-n').value = 'Lac_cl';
          document.querySelector('.dlg .btn.pri').click(); await p; const t = P.tables.Recueil; const i = t.rows.findIndex(r => num(r.Lactate) === 2.7); return [allowed(dico('Recueil','Lac_cl')).join('|'), i >= 0 ? t.rows[i].Lac_cl : null]; })()""")
        ok("C15 recodage en classes « 2,5 ; 3,5 » : seuils et libellés décimaux", v[0] == "< 2,5|2,5–3,5|≥ 3,5" and (v[1] in (None, "2,5–3,5")), str(v))
        v = await pg.evaluate("""(async () => { const p = recodeDialog('Recueil', 'Age'); await new Promise(r => setTimeout(r, 100)); document.querySelector('#rc-m').value = 'ind'; document.querySelector('#rc-p').value = '>= 65'; document.querySelector('#rc-n').value = 'Age65';
          document.querySelector('.dlg .btn.pri').click(); await p; return P.tables.Recueil.rows.filter(r => r.Age65 === 'Oui').length; })()""")
        ok("M13 indicatrice « >= 65 » : des Oui", v > 0, str(v))
        v = await pg.evaluate("runAnalysis({ ...defaultSpec('desc'), vars: ['Age'], filters: [{ v: 'Lactate', op: '=', val: String(P.tables.Recueil.rows.find(r => num(r.Lactate) % 1).Lactate).replace('.', ',') }] }).n"); ok("M12 filtre « = » avec virgule décimale", v > 0, str(v))
        await pg.evaluate("EX.page = 0; EX.sortCol = null; renderExplorer()"); old = await pg.evaluate("String(P.tables.Recueil.rows[0].Age)")
        await pg.dblclick('#ex-grid td[data-i="0"][data-c="Age"]'); await pg.keyboard.type("99"); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        v = await pg.evaluate("[String(P.tables.Recueil.rows[0].Age), P.log.filter(l => l.Variable === 'Age').length]"); ok("M édition : Échap annule (rien n'est journalisé)", v == [old, 0], str(v))
        await pg.dblclick('#ex-grid td[data-i="0"][data-c="Age"]'); await pg.keyboard.type("50"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
        v = await pg.evaluate("String(P.tables.Recueil.rows[0].Age)"); ok("M édition : la frappe remplace la valeur (50 et non 5042)", v == "50", v)
        ok("M édition : aucune exception NotFoundError", not any("NotFound" in e for e in pg._errs), "; ".join(pg._errs))

        # ---------- Remplacement, confirmation, travail non exporté ----------
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(150); await pg.click("#pj-home"); await pg.wait_for_timeout(200)
        v = await pg.evaluate("document.querySelectorAll('.dlg').length"); ok("C6/M6 « Nouveau projet » demande confirmation quand du travail n'est pas exporté", v == 1, str(v))
        await pg.click(".dlg .btn >> text=Annuler"); await pg.wait_for_timeout(100)
        v = await pg.evaluate("isDirty()"); ok("M2 travail non exporté détecté (avertissement avant fermeture)", v is True, str(v))
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(150); await pg.evaluate("go('figures')"); await pg.wait_for_timeout(150); await pg.go_back(); await pg.wait_for_timeout(200)
        v = await pg.evaluate("[location.hash, CUR]"); ok("M2 bouton Retour : revient à l'onglet précédent", v == ["#tables", "tables"], str(v))

        # ---------- Exports ----------
        pg = await fresh(b); await demo(pg); await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(200); await pg.evaluate("go('exports')"); await pg.wait_for_timeout(150)
        await pg.select_option("#ex-one-t", "__dico"); path = await download(pg, "#ex-one"); head = open(path, encoding="utf-8-sig").readline()
        ok("M4 « Une table en CSV » exporte la table choisie (dictionnaire)", head.startswith("Feuille;Variable"), head[:40])
        await pg.evaluate("P.ecartees['Source_monitorage:Creatinine_T0'] = 'test'"); path = await download(pg, "#ex-mc"); head = open(path, encoding="utf-8-sig").readline()
        ok("M Variables candidates : variable écartée absente de la base fusionnée", "Creatinine_T0" not in head and "Noradrenaline" in head, head[:200])
        path = await download(pg, "#ex-mx"); ws = openpyxl.load_workbook(path)["Base_fusionnee"]; hdr = [c.value for c in ws[1]]; ci = hdr.index("Age")
        ok("M7 XLSX : colonnes continues écrites en nombres", isinstance(ws.cell(2, ci + 1).value, (int, float)), str(ws.cell(2, ci + 1).value))

        # ---------- Second projet : vues Tableaux et Figures ----------
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(200); await pg.evaluate("go('figures')"); await pg.wait_for_timeout(200); await pg.evaluate("go('projet')"); await pg.wait_for_timeout(150)
        await pg.set_input_files("#pj-f", "1_analyse_jeu_definitif.csv"); await pg.wait_for_timeout(300)
        if await pg.evaluate("document.querySelectorAll('.dlg').length"): await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(200)
        if await pg.evaluate("document.querySelectorAll('.dlg').length"): await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(300)
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300); t1 = await pg.inner_text("#v-tables"); await pg.evaluate("go('figures')"); await pg.wait_for_timeout(300); t2 = await pg.inner_text("#v-figures")
        ok("M5 après un 2e projet, Tableaux et Figures s'affichent", "Erreur d'affichage" not in t1 + t2 and await pg.evaluate("P.cible") == "1_analyse_jeu_definitif", t1[:80])

        # ---------- Textes : méthodes, résultats, définitif figé ----------
        v = await pg.evaluate("(() => { const it = { ...defaultSpec('desc'), id: 'x1', vars: ['Age','Sexe'], group: P.tables[P.cible].cols.find(c => /groupe/i.test(c)) }; P.items = [it]; P.definitif = ['x1']; freezeItem(it); return methodsText([it]); })()")
        ok("M1 méthodes : pas de fusion ni de validation inventées pour un CSV unique", "appariées" not in v and "validée" not in v and "Lin" not in v, v[:200])
        ok("M2 méthodes : aucune phrase tronquée (« , Les »)", not re.search(r",\s+[A-ZÉ]", v) and ", par le test exact" not in v, v)
        v = await pg.evaluate("(() => { const before = JSON.stringify(defResult(P.items[0]).rows); setCell(P.cible, 0, P.tables[P.cible].cols.find(c => /groupe/i.test(c)), 'B'); setCell(P.cible, 1, P.tables[P.cible].cols.find(c => /groupe/i.test(c)), 'B'); const after = JSON.stringify(defResult(P.items[0]).rows); return [before === after, isStale(P.items[0])]; })()")
        ok("M4 définitif figé : le résultat ne change pas, la modification est signalée", v == [True, True], str(v))

        # ---------- Pseudonymisation ----------
        pg = await fresh(b)
        await pg.evaluate("""(() => { resetProject(); const rows = [{ ID: 'P1', 'Nom patient': 'MARTIN', 'Prénom': 'Jean', 'Date de naissance': '1956-03-02', 'Né(e) le': '02/03/1956', 'Tél.': '06 12 34 56 78', 'Code postal': '75012', Commentaire: 'Vu M. Martin le 02/03/2024, NIR 1 56 03 75 123 456 78, rappeler au 06 12 34 56 78', Age: 67 },
          { ID: 'P2', 'Nom patient': 'DUPONT', 'Prénom': 'Claire', 'Date de naissance': '1960-07-11', 'Né(e) le': '11/07/1960', 'Tél.': '0611223344', 'Code postal': '69003', Commentaire: 'patiente dupont, sœur de Jean', Age: 63 }];
          Object.defineProperty(rows, '__cols', { value: Object.keys(rows[0]) }); addTable('T', rows); P.cible = 'T'; P.cle = 'ID'; finalizeProject(); setCell('T', 0, 'Age', 68); P.loaded = true; go('pseudo'); })()""")
        await pg.wait_for_timeout(300)
        det = await pg.evaluate("Object.fromEntries(P.tables.T.cols.map(c => [c, detectIdent(P.tables.T, c)]))"); miss = [c for c in ["Nom patient", "Prénom", "Date de naissance", "Né(e) le", "Tél.", "Code postal", "Commentaire"] if not det.get(c)]
        ok("C1 intitulés français détectés (Date de naissance, Né(e) le, Nom patient, Tél., Code postal…)", not miss, f"non détectés : {miss}")
        await pg.check("#ps-apply")
        async with pg.expect_download(timeout=60000) as dl1: await pg.click("#ps-go")
        d1 = await dl1.value; await d1.save_as("pseudo.xlsx"); await pg.wait_for_timeout(1500)
        wb = openpyxl.load_workbook("pseudo.xlsx"); dump = " ".join(str(c.value) for ws in wb for row in ws.iter_rows() for c in row if c.value is not None)
        bad = [w for w in ["MARTIN", "Martin", "martin", "DUPONT", "dupont", "Jean", "Claire", "1956-03-02", "02/03/1956", "02/03/2024", "06 12 34 56 78", "0611223344", "1 56 03 75 123 456 78", "75012"] if w in dump]
        ok("C1/C2 fichier pseudonymisé sans identifiant (casse, accents, NIR à espaces, téléphone)", not bad, f"résiduels : {bad}")
        st = await pg.evaluate("JSON.stringify({ log: P.log, rows: P.tables.T.rows })"); bad2 = [w for w in ["MARTIN", "Martin", "DUPONT", "Jean"] if w in st]
        ok("C3 journal et données du projet purgés après « remplacer aussi le projet »", not bad2, f"résiduels : {bad2}")

        v = await pg.evaluate("(() => { const c = shuffledCodes(Array.from({ length: 60000 }, (_, i) => 'N' + i), 'ID'); return [c.size, new Set(c.values()).size]; })()")
        ok("Pseudonymisation au-delà de 16 384 identifiants (tirages cryptographiques par lots)", v == [60000, 60000], str(v))
        # ---------- Sécurité : classeur forgé ----------
        pg = await fresh(b); await demo(pg)
        v = await pg.evaluate("""(() => { P.items = [{ ...defaultSpec('manual'), id: 'z', title: 'x', text: 'a\\tb\\n<sub><img src=x onerror="window.__x=1"></sub>\\t2', type: 'manual', kind: 'table' }, { id: 'm', kind: 'figure', ftype: 'manual', title: 't', image: 'x" onerror="window.__y=1' }]; P.definitif = ['z', 'm']; go('explo'); go('def'); return new Promise(r => setTimeout(() => r([window.__x || 0, window.__y || 0]), 300)); })()""")
        ok("M6 contenu forgé (_ETAT_APP) : aucun script exécuté", v == [0, 0], str(v))

        # ---------- Saisie : valeur hors liste dans un tableau collé ----------
        pg = await fresh(b); await demo(pg)
        v = await pg.evaluate("""(() => { const host = document.createElement('div'); document.body.appendChild(host); previewImport([{ ID: 'DEMO-0001', Sexe: 'M', Poids: '820' }, { ID: 'INCONNU', Poids: '70' }], 'test', host);
          return [...host.querySelectorAll('input[data-j]')].map(c => c.checked).join('|') + ' / ' + (host.textContent.includes('INCONNU') ? 'inconnu signalé' : 'inconnu muet'); })()""")
        ok("M2/M3 tableau collé : valeurs invalides décochées, identifiant inconnu signalé", v == "false|false / inconnu signalé", v)

        # ---------- Saisie assistée : moment de mesure (Lactate, Lactate_J1, Lactate_J3) ----------
        X = "t => extract(t, P.cible, P.tables[P.cible].cols.filter(c => c !== P.cle)).filter(c => /^Lactate/.test(c.v)).map(c => c.v + '=' + c.value + (c.conf >= 0.6 ? '+' : '?')).join('|')"
        v = [await pg.evaluate(X, t) for t in ["Lactate à 3,4 mmol/L à l'admission.", "Lactate J1 : 2,1 mmol/L. Lactate à J3 : 1,5 mmol/L.", "Lactatémie : 3,4 mmol/L", "J1 : lactate 2,1 mmol/L"]]
        ok("Saisie : une valeur n'est proposée que pour le jour cité (J0/J1/J3), sans pré-cochage si le jour manque",
           v == ["Lactate=3.4+", "Lactate_J1=2.1+|Lactate_J3=1.5+", "Lactate=3.4?", "Lactate_J1=2.1+"], str(v))

        # ---------- Saisie assistée : raccourcis clavier Windows et Mac ----------
        res = []
        for mac in (False, True):
            ctx = await b.new_context()
            # Plateforme imposée dans les deux cas : sur une machine macOS, le cas « Windows » doit lui aussi être simulé
            await ctx.add_init_script("Object.defineProperty(Navigator.prototype,'platform',{get:()=>'%s'});Object.defineProperty(Navigator.prototype,'userAgentData',{get:()=>undefined});" % ("MacIntel" if mac else "Win32"))
            p2 = await ctx.new_page(); await p2.goto(APP); await p2.wait_for_timeout(250); await demo(p2)
            await p2.evaluate("go('saisie'); SE.scope='all'; renderSaisie();"); await p2.click("#se-txt")
            await p2.keyboard.press("Control+ArrowRight"); a = await p2.evaluate("SE.key")
            await p2.keyboard.press("Meta+Shift+ArrowRight"); c = await p2.evaluate("SE.key")
            await p2.fill("#se-txt", "Poids : 91 kg"); await p2.click("#se-go"); await p2.wait_for_timeout(200); await p2.check("#se-fields .acc"); await p2.focus("#se-txt")
            await p2.keyboard.press(("Meta" if mac else "Control") + "+Enter"); await p2.wait_for_timeout(200)
            w = await p2.evaluate("P.tables[P.cible].rows.find(r => String(r[P.cle]) === String(SE.key)).Poids")
            res.append(f"{a}/{c}/{w}"); await ctx.close()
        ok("Saisie : raccourcis Ctrl+→ / Ctrl+Entrée (Windows) et ⌘+⇧+→ / ⌘+Entrée (Mac)", res == ["DEMO-0002/DEMO-0002/91", "DEMO-0001/DEMO-0002/91"], str(res))

        print(f"\n{sum(r[0] for r in RES)} / {len(RES)} tests passés")
        await b.close()
asyncio.run(main())
