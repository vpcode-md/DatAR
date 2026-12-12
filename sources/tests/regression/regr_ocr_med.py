"""Tests de non-régression du 01/12/2026 : OCR — lecture médicale (moteur OCR-Medical), lecture rapide (ancien moteur),
conversion des documents (PDF, TIFF), file d'attente image par image avec barre de progression, qui continue hors de l'onglet,
pause, annulation, validation des valeurs vers le projet (séries datées, bornes plausibles du dictionnaire), table de détail,
journal OCR, aucune connexion réseau. Images synthétiques (tests/regression/ocr/) ; aucune donnée réelle."""
import asyncio, pathlib, os, json, re, sys, time
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent; D = HERE / "ocr"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""), flush=True)
async def wait_idle(pg, limit=600):
    t0 = time.time()
    while time.time() - t0 < limit:
        if await pg.evaluate("!OQ.running && !OQ.items.some(x => ['wait', 'run', 'conv'].includes(x.status))"): return True
        await pg.wait_for_timeout(1000)
    return False
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True); await ctx.add_init_script("window.__E = []; window.addEventListener('error', e => window.__E.push(String(e.message || e)), true); window.addEventListener('unhandledrejection', e => window.__E.push('rejet : ' + String(e.reason && e.reason.message || e.reason)));"); pg = await ctx.new_page()
        errs, net = [], []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append("console: " + m.text[:200]) if m.type == "error" or "Content Security Policy" in m.text else None)
        pg.on("request", lambda r: net.append(r.url[:120]) if not r.url.startswith(("file:", "blob:", "data:")) else None)
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#disc-ok"); await pg.evaluate("go('projet')"); await pg.click("#pj-demo"); await pg.wait_for_timeout(600)
        # enregistrement de test : J0 connu, lactates vides
        await pg.evaluate("""(() => { const t = P.tables[P.cible]; SE.table = P.cible; SE.key = t.rows[0][P.cle]; for (const c of ['Lactate', 'Lactate_J1', 'Lactate_J3']) t.rows[0][c] = null; t.rows[0].Date_chirurgie = '2026-11-25'; })()""")
        await pg.evaluate("go('saisie')"); await pg.click('.seg button[data-m="ocr"]'); await pg.wait_for_timeout(300)
        t = await pg.inner_text("#se-body")
        ok("Saisie assistée › Image : deux moteurs (lecture médicale par défaut, lecture rapide), dépôt de plusieurs fichiers, file d'attente", "Lecture médicale" in t and "Lecture rapide" in t and "Déposez des images ou des PDF" in t and await pg.evaluate("OQ.eng") == "medical" and await pg.evaluate("document.querySelector('#oq-f').multiple"), t[:300])
        # ---------- 1. file d'attente : conversion, progression, arrière-plan ----------
        await pg.set_input_files("#oq-f", [str(D / "bio_tableau.png"), str(D / "compte_rendu.pdf"), str(D / "deux_pages.tif")])
        await pg.wait_for_timeout(2500)
        Q = await pg.evaluate("OQ.items.map(x => [x.name, x.status, x.conv || ''])")
        ok("Conversion : PDF → une image par page, TIFF → une image par page ; les images attendent leur tour, une seule est lue à la fois", len(Q) == 4 and Q[1][2] == "PDF" and Q[2][0].endswith("p. 1/2") and Q[3][0].endswith("p. 2/2") and Q[2][2] == "TIFF" and sum(1 for q in Q if q[1] == "run") <= 1, str(Q))
        prog = []
        for _ in range(8):
            prog.append(await pg.evaluate("[document.querySelector('#oq-bar').value, document.querySelector('#hd-ocr').hidden ? '' : document.querySelector('#hd-ocr').textContent]")); await pg.wait_for_timeout(700)
        ok("Barre de progression globale qui avance ; indicateur permanent dans l'en-tête (« OCR k/N · x % »)", prog[-1][0] >= prog[0][0] and any(re.match(r"OCR \d/4 · \d+ %", x[1]) for x in prog), str(prog))
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(1500); hd = await pg.evaluate("[document.querySelector('#hd-ocr').hidden, document.querySelector('#hd-ocr').textContent, OQ.running]")
        ok("La file continue quand on travaille dans un autre onglet (Tableaux) ; l'indicateur reste visible", not hd[0] and hd[1].startswith("OCR") and (hd[2] or "terminé" in hd[1]), str(hd))   # sur une machine rapide, la file peut déjà être terminée
        done = await wait_idle(pg); st = await pg.evaluate("OQ.items.map(x => x.status)")
        ok("Toutes les images lues (sans erreur), l'indicateur invite à valider", done and st == ["done"] * 4 and "à valider" in await pg.inner_text("#hd-ocr"), str(st))
        await pg.click("#hd-ocr"); await pg.wait_for_timeout(400)
        ok("Cliquer l'indicateur ouvre Saisie assistée › Image", await pg.evaluate("CUR === 'saisie' && SE.mode === 'ocr'"))
        # ---------- 2. lecture médicale : valeurs structurées, séries datées, contrôles ----------
        R = await pg.evaluate("(() => { const it = OQ.items[0]; return { rec: it.res.records.map(r => [r.row, r.col, r.value, Math.round(r.conf)]), hash: it.hash }; })()")
        vals = {(r[0], r[2]) for r in R["rec"]}
        ok("Lecture médicale du tableau daté : examens et valeurs (Lactate 3.2 / 2.1 / 1.4, Sodium 136 / 141 / 138…), empreinte SHA-256 de l'image", {("Lactate", "2.1"), ("Lactate", "1.4"), ("Sodium", "141"), ("Potassium", "3.8")} <= vals and re.fullmatch(r"[0-9a-f]{64}", R["hash"]), json.dumps(R["rec"], ensure_ascii=False))
        await pg.click("[data-oqsel]"); await pg.wait_for_timeout(500)
        M = await pg.evaluate("OQ.items[0].map.map((m, i) => [OQ.items[0].res.records[i].row, OQ.items[0].res.records[i].col, m.v, m.ok])")
        mp = {(r, c[:10]): (v, o) for r, c, v, o in M}
        ok("Variables proposées : Lactate du 26/11 → Lactate_J1, du 28/11 → Lactate_J3 (J0 = Date_chirurgie du 25/11) ; Sodium sans variable, non coché", mp.get(("Lactate", "26/11/2026")) == ("Lactate_J1", True) and mp.get(("Lactate", "28/11/2026")) == ("Lactate_J3", True) and all(v == "" and not o for (r, c), (v, o) in mp.items() if r == "Sodium"), json.dumps(M, ensure_ascii=False))
        # bornes du dictionnaire DatAR
        await pg.evaluate("(() => { const d = dico(P.cible, 'Lactate_J3'); d.Max_plausible = 1; })()"); await pg.evaluate("OQ.items[0].map = null; renderSaisie()"); await pg.wait_for_timeout(300)
        tr = await pg.evaluate("(() => { const i = OQ.items[0].map.findIndex(m => m.v === 'Lactate_J3'); const row = document.querySelector(`tr[data-oqr=\"${i}\"]`); return [OQ.items[0].map[i].ok, row ? row.innerText : '']; })()")
        ok("Bornes plausibles du dictionnaire DatAR : valeur hors bornes signalée et non cochée", tr[0] is False and "dictionnaire DatAR : Supérieure au maximum plausible" in tr[1], str(tr))
        nb = await pg.evaluate("(() => { P.dico.push({ ...Object.fromEntries(DICO_COLS.map(k => [k, null])), Feuille: P.cible, Variable: 'Sodium', Min_plausible: 120, Max_plausible: 160 }); reindexDico(); const n = ocrDomainBounds(); return [n, Domain.LAB_PLAUSIBLE['Sodium']]; })()")
        ok("Bornes du dictionnaire transmises aux contrôles du moteur pour les examens de son lexique (Sodium : 120 à 160)", nb[0] >= 1 and nb[1] == [120, 160], str(nb))
        await pg.evaluate("(() => { const d = dico(P.cible, 'Lactate_J3'); d.Max_plausible = 30; P.dico = P.dico.filter(x => x.Variable !== 'Sodium'); reindexDico(); OQ.items[0].map = null; renderSaisie(); })()"); await pg.wait_for_timeout(300)
        await pg.click("#oq-write"); await pg.wait_for_timeout(500)
        W = await pg.evaluate("(() => { const r = P.tables[P.cible].rows[0]; const L = P.log.filter(l => l.Source === 'OCR médical'); return [r.Lactate_J1, r.Lactate_J3, L.length, L[0] ? L[0].Note : '', P.ocr.journal.slice(-1)[0]]; })()")
        ok("Écriture des valeurs cochées : Lactate_J1 = 2,1, Lactate_J3 = 1,4 ; journal (« OCR médical », image, empreinte, libellé lu, confiance) ; journal OCR", W[0] == 2.1 and W[1] == 1.4 and W[2] >= 2 and "SHA-256" in W[3] and "confiance" in W[3] and W[4]["Valeurs_ecrites"] >= 2, json.dumps(W, ensure_ascii=False)[:500])
        async with pg.expect_download() as d: await pg.click("#oq-csv")
        csvt = pathlib.Path(await (await d.value).path()).read_text(encoding="utf-8-sig")
        ok("Export des valeurs lues (CSV long : image, examen, colonne, valeur, confiance, alerte, variable, contrôle DatAR)", "Libelle;Libelle_lu;Colonne;Valeur" in csvt.splitlines()[0] and "Lactate" in csvt and "Sodium" in csvt, csvt[:300])
        await pg.click("#oq-det"); await pg.wait_for_selector(".ov #od-t"); await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(600)
        dt = await pg.evaluate("(() => { const t = P.tables.OCR_resultats; return t ? [t.rows.length, t.cols, t.unique, t.rows.find(r => r.Examen === 'Sodium' && /^2026/.test(r.Date)) || null, P.order.includes('OCR_resultats')] : null; })()")
        ok("Table de détail OCR_resultats : une ligne par examen et par date, reliée par l'identifiant, avec l'origine de chaque valeur", dt and dt[0] >= 8 and dt[1][:4] == [await pg.evaluate("P.cle"), "Date", "Examen", "Valeur"] and not dt[2] and dt[4] and dt[3]["Date"].startswith("2026-11-2"), json.dumps(dt, ensure_ascii=False)[:400])
        # texte d'une page lue par le moteur médical → recherche des variables
        await pg.evaluate("OQ.sel = OQ.items[1].id; P.tables[P.cible].rows[0].Lactate = null; renderSaisie()"); await pg.wait_for_timeout(300)
        await pg.click("#oq-tx"); await pg.wait_for_timeout(500); fl = await pg.inner_text("#se-fields") + " " + json.dumps(await pg.evaluate("SE.cands.map(c => [c.v, String(c.value)])"))
        ok("Page de compte rendu (PDF) : texte reconnu, puis recherche des variables comme pour un texte collé (Lactate à l'admission 3,2)", "Lactate" in fl and "3.2" in fl.replace(",", "."), fl[:300])
        # ---------- 3. lecture rapide (ancien moteur) ----------
        await pg.click('[data-oqe="rapid"]'); await pg.wait_for_timeout(200)
        await pg.set_input_files("#oq-f", [str(D / "compte_rendu.pdf")]); await wait_idle(pg, 300)
        rq = await pg.evaluate("(() => { const it = OQ.items.slice(-1)[0]; return [it.eng, it.status, it.res && it.res.kind, it.res ? it.res.text.slice(0, 200) : '', it.dur]; })()")
        ok("Lecture rapide (ancien moteur) : texte brut en quelques secondes", rq[0] == "rapid" and rq[1] == "done" and rq[2] == "rapid" and "Lactate" in rq[3] and rq[4] < 60, str(rq))
        await pg.evaluate("OQ.sel = OQ.items.slice(-1)[0].id; renderSaisie()"); await pg.wait_for_timeout(600)
        fr = await pg.evaluate("[!!document.querySelector('#oc-img'), document.querySelector('#se-fields').innerText]")
        ok("Lecture rapide : image, mots encadrés et valeurs proposées à valider (flux d'origine)", fr[0] and "Lactate" in fr[1], fr[1][:200])
        # ---------- 4. pause, annulation, relance ----------
        await pg.click('[data-oqe="medical"]'); await pg.wait_for_timeout(200); await pg.click("#oq-clr"); await pg.wait_for_timeout(200)
        await pg.set_input_files("#oq-f", [str(D / "bio_tableau.png"), str(D / "bio_tableau.png")]); await pg.wait_for_timeout(1500)
        await pg.click("#oq-pause"); await wait_idle(pg, 300) if False else None
        for _ in range(300):
            if not await pg.evaluate("OQ.running"): break
            await pg.wait_for_timeout(1000)
        ps = await pg.evaluate("[OQ.items.slice(-2).map(x => x.status), document.querySelector('#hd-ocr').textContent]")
        ok("Pause : la file s'arrête après l'image en cours ; la suivante reste en attente", ps[0] == ["done", "wait"] and "pause" in ps[1], str(ps))
        await pg.click("#oq-go"); await pg.wait_for_timeout(1500); await pg.click("#oq-cancel"); await pg.wait_for_timeout(1500)
        cs = await pg.evaluate("OQ.items.slice(-1)[0].status")
        ok("Annuler l'image en cours : image « annulée », file arrêtée proprement", cs == "cancel" and not await pg.evaluate("OQ.running"), cs)
        await pg.click(f"[data-oqre='{await pg.evaluate('OQ.items.slice(-1)[0].id')}']"); await pg.wait_for_timeout(500); await wait_idle(pg, 300); rs = await pg.evaluate("OQ.items.slice(-1)[0].status")
        ok("Relancer une image annulée : elle est relue (moteur redémarré)", rs == "done", rs)
        # ---------- 5. classeur, réseau, sécurité ----------
        wb = await pg.evaluate("(() => { const wb = buildWorkbook(); return [wb.SheetNames.includes('Journal_OCR'), XLSX.utils.sheet_to_json(wb.Sheets['Journal_OCR']).length, JSON.parse(stateJSON()).ocr.journal.length]; })()")
        ok("Classeur complet : feuille Journal_OCR ; journal OCR dans l'état du projet", wb[0] and wb[1] >= 6 and wb[2] >= 6, str(wb))
        ok("Aucune connexion réseau pendant la lecture (moteurs, modèles fra et eng, convertisseurs servis depuis la page)", not net, str(net[:5]))
        await pg.evaluate("SET.lang = 'en'; renderSaisie()"); en = await pg.inner_text("#se-body")
        ok("Interface en anglais", "Medical reading" in en and "Fast reading" in en and "Drop images or PDFs here" in en, en[:200])
        await pg.evaluate("SET.lang = 'fr'; renderSaisie()")
        werr = await pg.evaluate("window.__E")
        ok("Aucune erreur JavaScript (page et tâches de fond) ni violation de la politique de sécurité (CSP)", not errs and not werr, str(errs[:5] + werr[:5]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests réussis"); return all(RES)
if __name__ == "__main__":
    sys.exit(0 if asyncio.run(main()) else 1)
