"""Tests de non-régression du 29/11/2026 (nuit, fin) : onglet « Mes projets », dossier de projet, versions successives des données,
explorations gardées, historique des exports. Le dossier est simulé en mémoire (même interface que File System Access de Chrome) :
aucune écriture réelle sur le disque."""
import asyncio, pathlib, os, json, io, csv
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
TMP = HERE / "_tmp_projets"; TMP.mkdir(exist_ok=True)
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
MOCK = """
(() => { function mkFile(name) { return { kind: "file", name, _b: new Blob([]), async getFile() { return new File([this._b], name); },
    async createWritable() { const parts = [], self = this; return { async write(d) { parts.push(d); }, async close() { self._b = new Blob(parts); } }; } }; }
  function mkDir(name) { return { kind: "directory", name, _c: new Map(),
    async getDirectoryHandle(n, o = {}) { let x = this._c.get(n); if (!x) { if (!o.create) throw new DOMException("absent", "NotFoundError"); x = mkDir(n); this._c.set(n, x); } return x; },
    async getFileHandle(n, o = {}) { let x = this._c.get(n); if (!x) { if (!o.create) throw new DOMException("absent", "NotFoundError"); x = mkFile(n); this._c.set(n, x); } return x; },
    async *entries() { for (const e of this._c) yield e; }, async queryPermission() { return "granted"; }, async requestPermission() { return "granted"; } }; }
  window.__FS = mkDir("LACTA_dossier"); window.showDirectoryPicker = async () => window.__FS;
  window.__ls = (d = window.__FS, p = "") => { const out = []; for (const [n, e] of d._c) { if (e.kind === "file") out.push(p + n); else out.push(...window.__ls(e, p + n + "/")); } return out; };
  window.__read = async path => { let d = window.__FS; const parts = path.split("/"); const fn = parts.pop(); for (const p of parts) d = d._c.get(p); return d._c.get(fn)._b; };
})();"""
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True); await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#disc-ok"); await pg.evaluate("go('projet')"); await pg.click("#pj-demo"); await pg.wait_for_timeout(600)
        # ---------- liste et projet ouvert ----------
        # Attente active (jusqu'à 20 s) plutôt qu'un délai fixe : la démonstration peut finir de se charger plus tard sur une machine lente
        for _ in range(40):
            await pg.evaluate("go('projets')"); await pg.wait_for_timeout(500); t = await pg.inner_text("#v-projets")
            if "Recueil (160)" in t and "Tous les projets (1)" in t: break
        ok("Mes projets : projet ouvert (version V1 active, tables), liste de tous les projets", "LACTA-DEMO" in t and "V1" in t and "Recueil (160)" in t and "Tous les projets (1)" in t, t[:300])
        # ---------- dossier de projet ----------
        await pg.click("#po-link"); await pg.wait_for_timeout(1500)
        files = await pg.evaluate("__ls()")
        need = ["projet_DatAR.json", "classeur/LACTA-DEMO_complet.xlsx", "journal/journal_modifications.csv", "journal/journal_projet.csv"]
        ok("Dossier relié : projet_DatAR.json, classeur complet (+ historique), tables de travail de V1, journaux", all(n in files for n in need) and any(f.startswith("classeur/historique/") for f in files) and any(f.startswith("donnees/V1_") and f.endswith("/travail/Recueil.csv") for f in files), str(files))
        idx = json.loads(await pg.evaluate("__read('projet_DatAR.json').then(b => b.text())"))
        ok("Index du dossier : identifiant, versions, version active, sans donnée de patient", idx["format"] == "DatAR-projet" and idx["versionActive"] == "V1" and idx["acronyme"] == "LACTA-DEMO" and "DEMO-" not in json.dumps(idx))
        ok("En-tête : indicateur du dossier", "LACTA_dossier" in await pg.inner_text("#hd-pf"))
        # ---------- export → dossier ; confidentiel → sous-dossier CONFIDENTIEL/ (jamais exports/ ni classeur) ----------
        await pg.evaluate("download('essai_tableau.csv', 'a;b\\n1;2', 'text/csv')"); await pg.wait_for_timeout(300)
        await pg.evaluate("download('CONFIDENTIEL_correspondance_test.xlsx', 'x')"); await pg.wait_for_timeout(300)
        files = await pg.evaluate("__ls()")
        ok("Exports écrits dans exports/<date>/ ; fichier CONFIDENTIEL rangé dans CONFIDENTIEL/ (avec LISEZ-MOI), jamais dans exports/ ; historique des exports", any(f.startswith("exports/") and f.endswith("essai_tableau.csv") for f in files) and "CONFIDENTIEL/CONFIDENTIEL_correspondance_test.xlsx" in files and "CONFIDENTIEL/LISEZ-MOI.txt" in files and not any(f.startswith("exports/") and "CONFIDENTIEL" in f for f in files) and await pg.evaluate("P.exports.length >= 2 && P.exports.some(e => e.f === 'essai_tableau.csv' && e.dv === 'V1')"), str(files))
        await pg.evaluate("go('projets')"); await pg.wait_for_timeout(500)
        await pg.click(".iv-conf summary")
        async with pg.expect_download() as d: await pg.click("[data-pcd='CONFIDENTIEL_correspondance_test.xlsx']")
        ok("Mes projets : fichiers confidentiels listés et téléchargeables", (await d.value).suggested_filename == "CONFIDENTIEL_correspondance_test.xlsx")
        await pg.evaluate("APPCFG.confDl = true")
        async with pg.expect_download() as d: await pg.evaluate("download('CONFIDENTIEL_cle_test.json', '{}')")
        ok("Option « copie téléchargée » : le fichier confidentiel est aussi téléchargé", (await d.value).suggested_filename == "CONFIDENTIEL_cle_test.json" and "CONFIDENTIEL/CONFIDENTIEL_cle_test.json" in await pg.evaluate("__ls()"))
        await pg.evaluate("APPCFG.confDl = false")
        # ---------- corrections, exploration, analyse sur V1 ----------
        r = await pg.evaluate("""const t = P.tables[P.cible]; const i = 0, id = t.rows[i][P.cle]; const old = t.rows[i].Lactate; setCell(P.cible, i, 'Lactate', 99, 'Saisie manuelle'); [id, old]""")
        id0, old0 = r
        await pg.evaluate("EX.table = P.cible; EX.sel = 'Lactate'; EX.filters = []; go('explorer')"); await pg.wait_for_timeout(300)
        await pg.click("#ex-keep"); await pg.fill("#xk-c", "Lactate à 99 vérifié dans le dossier"); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(300)
        ok("Exploration gardée : profil, version V1, commentaire, listée dans l'Explorateur", await pg.evaluate("P.explos.length === 1 && P.explos[0].dv === 'V1' && P.explos[0].m.max === 99 && P.explos[0].comment.includes('vérifié')") and await pg.locator(".ex-kept").count() == 1)
        await pg.evaluate("recodeApply(P.cible, { s: 'Age', m: 'cut', p: '65', n: 'Age_cl' }); 0")
        await pg.evaluate("P.items.push({ ...defaultSpec('desc'), id: uid('t'), kind: 'table', title: 'Tableau 1 test', vars: ['Age', 'Lactate'], group: 'Groupe' }); versionItems(); 0")
        # ---------- nouvelle version des données ----------
        csvtxt = await pg.evaluate("""const t = P.tables[P.cible]; const rows = t.rows.map(r => ({ ...r })); rows[0].Lactate = """ + json.dumps(old0) + """; rows[1].Age = 77;
           const extra = { ...rows[2], [P.cle]: 'DEMO-NEW1' }; rows.push(extra); const cols = t.cols.filter(c => c !== 'IMC' && c !== 'Age_cl'); csvOf(rows, cols, P.cible)""")
        f = TMP / "Recueil_mars.csv"; f.write_text(csvtxt, encoding="utf-8")
        await pg.evaluate("go('projets')"); await pg.wait_for_timeout(300)
        await pg.set_input_files("#po-nvf", str(f)); await pg.wait_for_selector(".dlg [data-dvm]")
        sel = await pg.evaluate("document.querySelector('.dlg [data-dvm=\"Recueil\"]').value")
        await pg.fill("#dv-lab", "extraction de mars"); await pg.click(".dlg .btn.pri"); await pg.wait_for_selector("#dv-cor"); txt = await pg.inner_text(".dlg")
        await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(1500)
        r = await pg.evaluate("[P.dv.cur, P.dv.list.length, P.tables[P.cible].rows.length, P.tables[P.cible].rows.find(x => x[P.cle] === " + json.dumps(id0) + ").Lactate, !!P.dv.archives.V1, P.dv.archives.V1.tables.Recueil.rows.length, P.tables[P.cible].cols.includes('IMC'), P.log.slice(-6).map(l => l.Source).join('|'), P.tables[P.cible].rows.find(x => x[P.cle] === 'DEMO-NEW1').Age_cl]")
        ok("Nouvelle version V2 : table associée automatiquement, V1 archivée intacte, nouvelles lignes", sel == "Recueil_mars" and r[0] == "V2" and r[1] == 2 and r[2] == 161 and r[4] and r[5] == 160, str(r))
        ok("Correction du journal réappliquée sur V2 (ancienne valeur retrouvée) et tracée", float(r[3]) == 99 and "Réapplication sur la version V2" in r[7] and "Réappliquer les corrections" in txt, str(r))
        ok("Variables créées dans l'application recréées sur la nouvelle version : IMC, recodage de l'âge rejoué (aussi pour la nouvelle ligne)", r[6] and r[8] in ("< 65", "≥ 65") and "Recodage (rejoué)" in r[7], str(r))
        files = await pg.evaluate("__ls()")
        ok("Dossier : origine/ de V2 (fichier importé), tables de V1 et V2, index à jour", any(f.startswith("donnees/V2_") and f.endswith("origine/Recueil_mars.csv") for f in files) and any(f.startswith("donnees/V1_") and "travail" in f for f in files) and json.loads(await pg.evaluate("__read('projet_DatAR.json').then(b => b.text())"))["versionActive"] == "V2", str([f for f in files if f.startswith("donnees")]))
        # ---------- comparer, activer ----------
        r = await pg.evaluate("const R = dvCompare('V1', 'V2'); const x = R.find(r => r.table === 'Recueil'); [x.nA, x.nB, x.idsPlus, x.idsMoins, x.cells, x.changes.some(c => c.Variable === 'Age' && String(c.V2) === '77')]")
        ok("Comparaison V1 → V2 : +1 identifiant, valeurs modifiées listées (âge 77)", r[0] == 160 and r[1] == 161 and r[2] == 1 and r[3] == 0 and r[4] >= 1 and r[5], str(r))
        r = await pg.evaluate("const before = runAnalysis(P.items[P.items.length - 1]).rows.length; dvActivate('V1'); [P.dv.cur, P.tables[P.cible].rows.length, !!P.dv.archives.V2, P.dv.archives.V2 && P.dv.archives.V2.tables.Recueil.rows.length]")
        ok("Rendre V1 active : données de V1 restaurées, V2 archivée ; retour à V2", r == ["V1", 160, True, 161] and await pg.evaluate("dvActivate('V2') && P.dv.cur === 'V2' && P.tables[P.cible].rows.length === 161"), str(r))
        await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(200)
        html = await pg.evaluate("exploCompareHTML(P.explos[0])")
        ok("Exploration relancée sur la version active : comparaison V1 / V2 (lignes changées surlignées)", "V1" in html and "V2" in html and 'class="chg"' in html)
        # ---------- inventaire ----------
        # Attente active (jusqu'à 20 s) plutôt qu'un délai fixe : la démonstration peut finir de se charger plus tard sur une machine lente
        for _ in range(40):
            await pg.evaluate("go('projets')"); await pg.wait_for_timeout(500); t = await pg.inner_text("#v-projets")
            if "Recueil (160)" in t and "Tous les projets (1)" in t: break
        ok("Inventaire : versions V1 et V2 (active), exploration, analyse (données V1, recalculée sur V2), exports", "extraction de mars" in t and "Rendre active" in t and "Lactate" in t and "Tableau 1 test" in t and "essai_tableau.csv" in t, t[:600])
        # ---------- réouverture depuis le dossier ----------
        await pg.evaluate("pfSave(true)"); await pg.wait_for_timeout(800)
        await pg.evaluate("markSaved(); resetProject(); PF.h = null; PF.ok = false; setBadge(); updateNav(); 0")
        await pg.evaluate("pfOpenHandle(window.__FS)"); await pg.wait_for_timeout(2000)
        r = await pg.evaluate("[P.loaded, P.dv && P.dv.cur, P.dv && P.dv.list.length, !!(P.dv && P.dv.archives.V1), P.dv && P.dv.archives.V1 ? P.dv.archives.V1.tables.Recueil.rows.length : 0, P.tables[P.cible] && P.tables[P.cible].rows.length, (P.explos || []).length, P.items.some(i => i.title === 'Tableau 1 test'), PF.ok, P.fiche && P.fiche.acronyme]")
        ok("Réouverture depuis le dossier : V2 active, V1 archivée, exploration, analyses, dossier relié", r == [True, "V2", 2, True, 160, 161, 1, True, True, "LACTA-DEMO"], str(r))
        # ---------- repli A : classeur dans un nouveau navigateur ----------
        xl = TMP / "LACTA-DEMO_complet.xlsx"; data = await pg.evaluate("__read('classeur/LACTA-DEMO_complet.xlsx').then(b => b.arrayBuffer()).then(a => Array.from(new Uint8Array(a)))"); xl.write_bytes(bytes(data))
        ctx2 = await b.new_context(viewport={"width": 1440, "height": 1000}); pg2 = await ctx2.new_page(); await pg2.goto(APP); await pg2.wait_for_timeout(300)
        await pg2.evaluate("go('projets')"); await pg2.wait_for_timeout(300); await pg2.set_input_files("#pl-xlf", str(xl)); await pg2.wait_for_timeout(2500)
        r = await pg2.evaluate("[P.dv.cur, P.dv.list.map(v => v.id).join(','), P.dv.archives.V1 ? P.dv.archives.V1.tables.Recueil.rows.length : 0, P.explos.length, registreLire().length]")
        ok("Repli (Firefox, autre poste) : le classeur seul restitue versions, archives et explorations, et inscrit le projet dans la liste", r == ["V2", "V1,V2", 160, 1, 1], str(r))
        await ctx2.close()
        # ---------- changement de fiche tracé ----------
        r = await pg.evaluate("ficheChanges({ princ: { texte: 'Décès à J28', vars: ['Deces_J28'] }, second: [], methode: 'x' }, { princ: { texte: 'Décès à J90', vars: ['Deces_J90'] }, second: [], methode: 'x' })")
        ok("Fiche : changement du critère principal décrit (ancien → nouveau)", len(r) == 2 and "Décès à J28" in r[0] and "Décès à J90" in r[0])
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
