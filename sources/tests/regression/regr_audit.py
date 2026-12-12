"""Tests de non-régression des corrections de l'audit du 11/12/2026 (données synthétiques uniquement).
Lecture CSV propre (guillemets, retours à la ligne, en-têtes) ; messages des cas limites (groupe d'un sujet, variable vide,
séparation) ; signature de la pseudonymisation renforcée ; lien d'évitement et titre de niveau 1 ; journal technique ;
cadre isolé des moteurs ; refus d'un pack sans référence ; version affichée ; licences des bibliothèques."""
import asyncio, pathlib, os, json
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {str(detail)[:300]}" if detail and not cond else ""))
CSV = 'id;groupe;"note ; libre";age;vide;deces\r\n' + "".join(f'P{i};{"A" if i % 2 else "B"};"texte {i}\nsur deux lignes";{30 + i};;{i % 3 == 0 and 1 or 0}\r\n' for i in range(40)) + 'P40;solo;"guillemet ""cité""";70;;1\r\n'
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        pg = await b.new_page(viewport={"width": 1440, "height": 1000}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(400); await pg.click("#disc-ok")
        # ---------- lecture CSV ----------
        await pg.evaluate("c => { window._ld = loadFiles([new File([c], 'audit_synthetique.csv')], true); }", CSV)
        for _ in range(40):
            if await pg.locator(".dlg .btn.pri").count(): break
            await pg.wait_for_timeout(250)
        while await pg.locator(".dlg .btn.pri").count(): await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("(() => { const t = P.tables[P.cible]; return [t.rows.length, t.cols, t.rows[0]['note ; libre'], t.rows[40]['note ; libre'], t.rows[0].vide]; })()")
        ok("CSV : 41 lignes, en-tête entre guillemets avec séparateur, champ sur deux lignes, guillemets doublés, cellule vide = manquante (P-01)",
           r[0] == 41 and "note ; libre" in r[1] and r[2] == "texte 0\nsur deux lignes" and r[3] == 'guillemet "cité"' and r[4] is None, r)
        # ---------- cas limites ----------
        r = await pg.evaluate("(() => { const d = defaultSpec('compare'); const R = runAnalysis({ ...d, vars: ['age'], group: 'groupe', opts: { ...d.opts } }); return [R.rows[0].c.join(' | '), (R.warnings || []).map(w => String(w.t || w)).join(' ')]; })()")
        ok("Comparaison avec un groupe d'un seul sujet : « non réalisable » et explication (ST-02)", "non réalisable" in r[0] and "moins de 2 valeurs" in r[1], r)
        r = await pg.evaluate("(() => { const d = defaultSpec('desc'); const R = runAnalysis({ ...d, vars: ['vide', 'age'], group: '', opts: { ...d.opts } }); return [R.rows.map(x => x.c.join(' | ')).join(' || '), (R.warnings || []).map(w => String(w.t || w)).join(' ')]; })()")
        ok("Variable entièrement vide : « aucune donnée » et avertissement (ST-03)", "aucune donnée" in r[0] and "aucune valeur" in r[1], r)
        # ---------- pseudonymisation renforcée : signature ----------
        r = await pg.evaluate("""(() => { anonApply(P.cible, { age: { on: false, cols: [] }, dates: { on: false, cols: [] }, cp: { on: false, cols: [] }, rare: { on: false, cols: [] }, ext: { on: false, cols: [] }, texte: { on: false, cols: [] }, k: { on: false, cols: [] } });
          const a = anonReady(); P.log.push({ Date: nowISO(), Table: P.cible, Cle: 'P1', Variable: 'age', Ancienne_valeur: '31', Nouvelle_valeur: '32', Source: 'test', Note: '' }); const b = anonReady();
          anonApply(P.cible, { age: { on: false, cols: [] }, dates: { on: false, cols: [] }, cp: { on: false, cols: [] }, rare: { on: false, cols: [] }, ext: { on: false, cols: [] }, texte: { on: false, cols: [] }, k: { on: false, cols: [] } });
          P.log.push({ Date: nowISO(), Table: '—', Cle: '—', Variable: '(envoi LLM)', Ancienne_valeur: '', Nouvelle_valeur: '10 caractères', Source: 'LLM', Note: '' }); const c = anonReady(); return [a, b, c]; })()""")
        ok("Pseudonymisation renforcée : une valeur modifiée après coup la rend caduque ; un envoi au LLM, non (S-05)", r == [True, False, True], r)
        # ---------- accessibilité ----------
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[document.querySelector('#skip') && document.querySelector('#skip').textContent, document.querySelectorAll('h1').length, document.querySelector('#vh1').textContent]")
        ok("Lien d'évitement et titre de niveau 1 de la vue (U-01, U-02)", r[0] and r[1] >= 1 and r[2] == "Tableaux", r)
        if os.environ.get("BROWSER") == "webkit":   # Safari : la touche Tab ne s'arrête pas sur les liens (réglage de macOS) ; on part du lien lui-même
            await pg.evaluate("document.querySelector('#skip').focus()")
        else: await pg.keyboard.press("Tab")
        f = await pg.evaluate("document.activeElement.id"); await pg.keyboard.press("Enter"); g = await pg.evaluate("[document.activeElement.id, location.hash]")
        ok("Au clavier : Tab atteint d'abord (sous Safari, depuis le lien lui-même) « Aller au contenu », Entrée place le focus sur le contenu sans changer de vue", f == "skip" and g[0] == "main" and g[1] == "#tables", [f, g])
        # ---------- journal technique, licences, version ----------
        await pg.evaluate("window.dispatchEvent(new ErrorEvent('error', { message: 'erreur de test audit', error: new Error('erreur de test audit') }))"); await pg.wait_for_timeout(300)   # erreur simulée : identique dans tous les navigateurs
        await pg.evaluate("go('params')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[ERRLOG.some(e => /erreur de test audit/.test(e.message)), !!document.querySelector('#pm-errlog'), Array.isArray(TP_LICENCES) && TP_LICENCES.length, TP_LICENCES && TP_LICENCES.every(l => l.texte && l.texte.length > 200), DATALAB_VERSION]")
        ok("Journal technique exportable depuis Paramètres (A-03)", r[0] and r[1], r)
        ok("Textes complets des licences des bibliothèques intégrées (L-05)", r[2] and r[2] >= 11 and r[3], r)
        v = json.loads((HERE.parents[1] / "package.json").read_text()) and (HERE.parents[2] / "CITATION.cff").read_text()
        ok("Version de l'application identique à CITATION.cff (B-01)", f'version: "{r[4]}"' in v, r[4])
        # ---------- moteurs : cadre isolé, pack ----------
        r = await pg.evaluate("""async () => { const has = !!PACK_REF; let msg = ''; if (!has) { try { await packLoad(new File([new Uint8Array([80, 75, 5, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])], 'x.zip')); } catch (e) { msg = e.message; } }
            await engFrame('cdn'); const f = ENG.frame; let acc; try { acc = f.contentWindow.document ? 'accessible' : '?'; } catch (e) { acc = 'isolé'; }
            return [has, msg, f.getAttribute('sandbox'), acc, /connect-src blob: data: https:\\/\\/webr/.test(f.srcdoc), /allow-same-origin/.test(f.getAttribute('sandbox'))]; }""")
        ok("Pack moteurs refusé par une construction sans référence de pack", r[0] or "ne contient pas la référence" in r[1], r)
        ok("Moteurs R et Python dans un cadre « sandbox » sans allow-same-origin, document inaccessible, connexions limitées aux sites des moteurs (S-03)", r[2] == "allow-scripts" and r[3] == "isolé" and r[4] and not r[5], r)
        # ---------- pré-audit RGAA (12/12/2026) ----------
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        ok("Titre de page propre à la vue (RGAA 8.6)", (await pg.title()).startswith("Tableaux — "), await pg.title())
        r = await pg.evaluate("(() => { const d = document.createElement('div'); document.body.appendChild(d); Plotly.newPlot(d, [{ type: 'bar', x: [1, 2], y: [3, 4] }], { title: { text: 'Essai <b>alt</b>' } }); const a = [d.getAttribute('role'), d.getAttribute('aria-label')]; d.remove(); return a; })()")
        ok("Figure : alternative textuelle (rôle img, titre, type de graphique) (RGAA 1.1)", r[0] == "img" and "Essai" in r[1] and "barres" in r[1], r)
        for w in (320, 640):
            await pg.set_viewport_size({"width": w, "height": 800}); bad = []
            for v in ["projet", "tables", "explorer", "params"]:
                await pg.evaluate(f"go('{v}')"); await pg.wait_for_timeout(300)
                x = await pg.evaluate("(() => { const W = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > W + 2) return 'défilement horizontal'; let worst = ''; document.querySelectorAll('#main *, header *, #nav *').forEach(e => { const r = e.getBoundingClientRect(); if (r.width > 0 && r.right > W + 2 && !e.closest('table, .jt, pre, .js-plotly-plot, .ex-grid, .scroll')) worst = e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 30); }); return worst; })()")
                if x: bad.append(f"{v}: {x}")
            ok(f"Affichage à {w} px de large (zoom 200 % pour 640) sans contenu coupé ni défilement horizontal (RGAA 10.11)", not bad, bad)
        await pg.set_viewport_size({"width": 1440, "height": 1000})
        ok("Aucune erreur JavaScript inattendue", not [e for e in errs if "erreur de test audit" not in e], errs)
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} contrôles réussis")
asyncio.run(main())
