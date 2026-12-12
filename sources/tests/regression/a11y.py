import asyncio, json
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
AXE = open(_os.environ.get("AXE", "node_modules/axe-core/axe.min.js")).read()
async def esc(pg):   # Échap ; si une saisie a été modifiée, la fenêtre demande confirmation : « Fermer sans enregistrer »
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
    if await pg.locator(".ov:last-child h3", has_text="Fermer sans enregistrer").count(): await pg.click(".ov:last-child .btn:not(.pri)"); await pg.wait_for_timeout(150)
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if _os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page()
        await pg.goto(APP); await pg.wait_for_timeout(300)
        # clavier seul : Tab jusqu'au bouton « Ouvrir un fichier… » puis Entrée ouvre le sélecteur
        opened = False
        async def on_chooser(fc): nonlocal opened; opened = True
        pg.on("filechooser", on_chooser)
        for _ in range(40):
            await pg.keyboard.press("Tab"); t = await pg.evaluate("document.activeElement && document.activeElement.textContent.trim().slice(0, 30)")
            if t and t.startswith("Ouvrir un fichier"): await pg.keyboard.press("Enter"); await pg.wait_for_timeout(300); break
        print("ouverture de fichier au clavier :", "OK" if opened else "ÉCHEC")
        await pg.click("#pj-demo"); await pg.wait_for_timeout(300); tot = {}
        for v in ["projets", "projet", "explorer", "dico", "saisie", "insee", "pseudo", "api", "std", "calc", "plan", "modele", "tables", "figures", "exports", "params", "methodes", "aide"]:
            await pg.evaluate(f"go('{v}')"); await pg.wait_for_timeout(300)
            if v == "explorer": await pg.click('.vlist li[data-c="Age"]'); await pg.wait_for_timeout(200)
            if v == "plan":
                await pg.click("#sap-pre"); await pg.wait_for_timeout(100)
                for _ in range(7): await pg.click("#sap-qp .sap-opt") if await pg.locator("#sap-qp .sap-opt").count() else None; await pg.wait_for_timeout(60)
            if v == "modele": await pg.evaluate("mdNew(P.tables[P.cible].cols.slice(0, 8), 'Base_unique'); mdAuto(); MD_UI.sel = P.modele.cols[1]; renderModele()"); await pg.wait_for_timeout(300)
            if v == "methodes": await pg.click("#ma-ex"); await pg.wait_for_timeout(300); await pg.click(".ma-card summary") if await pg.locator(".ma-card summary").count() else None
            await pg.add_script_tag(content=AXE) if v == "projets" else None
            r = await pg.evaluate("axe.run(document.querySelector('#v-" + v + "'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
            for vid, imp, n in r: tot[(vid, imp)] = tot.get((vid, imp), 0) + n
        # formulaires des analyses ajoutées et boîtes de dialogue (recodage de dates, restructuration, nombre de sujets, critères composites)
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(200)
        for t in ["surv", "compare", "roc", "reg", "ps", "mixed", "power", "select", "predict", "cluster", "impute", "subgroup", "winratio"]:
            await pg.select_option("#an-type", t); await pg.wait_for_timeout(300)
            r = await pg.evaluate("axe.run(document.querySelector('#v-tables'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
            for vid, imp, n in r: tot[(vid + " [" + t + "]", imp)] = tot.get((vid + " [" + t + "]", imp), 0) + n
        await pg.evaluate("""(() => { SE.mode = 'ocr'; OQ.items.push({ id: 999, name: 'essai.png', status: 'done', eng: 'medical', pct: 100, dur: 3, hash: 'ab'.repeat(32), blob: new Blob(), res: { kind: 'medical', records: [{ section: '', row: 'Lactate', col: '26/11/2026 08:00', value: '2.1', num: 2.1, conf: 95, check: null, unit: 'mmol/l', flag: 'H', ref: '0.5 - 2' }], warnings: ['alerte'], scene: 'page / écran', patient: '', texts: ['texte'] } }, { id: 998, name: 'attente.pdf — p. 1/2', status: 'wait', eng: 'medical', pct: 0, conv: 'PDF', blob: new Blob() }); OQ.sel = 999; go('saisie'); })()"""); await pg.wait_for_timeout(500)
        r = await pg.evaluate("axe.run(document.querySelector('#v-saisie'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [OCR]", imp)] = tot.get((vid + " [OCR]", imp), 0) + n
        await pg.evaluate("go('modele')"); await pg.wait_for_timeout(300); await pg.click("[data-mdpick]"); await pg.wait_for_timeout(300); await pg.hover(".md-po"); await pg.wait_for_timeout(100)
        r = await pg.evaluate("axe.run(document.querySelector('.ov'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [choix de source]", imp)] = tot.get((vid + " [choix de source]", imp), 0) + n
        await esc(pg)
        for dlg in ["recode", "reshape", "power", "endpoint"]:
            if dlg == "power": await pg.evaluate("go('projet')"); await pg.wait_for_timeout(200); await pg.evaluate("void powerDialog()")
            else: await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(200); await pg.click({"recode": "#ex-rec", "reshape": "#ex-rs", "endpoint": "#ex-ep"}[dlg])
            await pg.wait_for_timeout(300)
            if dlg == "recode": await pg.select_option("#rc-m", "diff"); await pg.wait_for_timeout(100)
            if dlg == "endpoint": await pg.select_option("#ep-type", "door"); await pg.wait_for_timeout(100)
            r = await pg.evaluate("axe.run(document.querySelector('.ov'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
            for vid, imp, n in r: tot[(vid + " [" + dlg + "]", imp)] = tot.get((vid + " [" + dlg + "]", imp), 0) + n
            await esc(pg)
        # fiche du projet, guide du choix des tests, fiche d'un test (boîtes de dialogue)
        for opener in ["go('projet'); document.querySelector('#fi-edit').click();", "go('tables'); document.querySelector('#an-guide').click();", "kbOpen('logit');"]:
            await pg.evaluate(opener + " 0;"); await pg.wait_for_timeout(400)
            r = await pg.evaluate("axe.run(document.querySelector('.ov:last-child'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
            for vid, imp, n in r: tot[(vid + " [fiche/guide]", imp)] = tot.get((vid + " [fiche/guide]", imp), 0) + n
            await esc(pg)
        # résultats exploratoires (versions, chronologie) et définitifs (gel, légendes, images)
        await pg.evaluate("P.items.push({ ...defaultSpec('desc'), vars: ['Age', 'Sexe'], group: 'Groupe', kind: 'table', id: 'ax1', title: 'T1', created: nowISO() }, { ...defaultFig('box'), kind: 'figure', id: 'ax2', title: 'F1', vars: ['Lactate'], group: 'Groupe', created: nowISO() }); P.definitif = ['ax1', 'ax2']; go('explo'); 0;"); await pg.wait_for_timeout(600)
        for vw in ["explo", "def"]:
            await pg.evaluate(f"go('{vw}'); 0;"); await pg.wait_for_timeout(800)
            r = await pg.evaluate(f"axe.run(document.querySelector('#v-{vw}'), {{ runOnly: ['wcag2a', 'wcag2aa'] }}).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
            for vid, imp, n in r: tot[(vid + f" [{vw}]", imp)] = tot.get((vid + f" [{vw}]", imp), 0) + n
        await pg.evaluate("reportDialog(); 0;"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("axe.run(document.querySelector('.ov:last-child'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [rapport]", imp)] = tot.get((vid + " [rapport]", imp), 0) + n
        await esc(pg)
        # panneau de progression (calcul long en cours, avec bouton Annuler)
        await pg.evaluate("window.__pgEnd = null; withProgress('Calcul : test', async p => { p.set(0.4, 'Forêt aléatoire : arbres (40/100)'); await new Promise(r => { window.__pgEnd = r; }); }, { cancel: () => {} }); 0;"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("axe.run(document.querySelector('#progress'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [progression]", imp)] = tot.get((vid + " [progression]", imp), 0) + n
        await pg.evaluate("window.__pgEnd && window.__pgEnd()"); await pg.wait_for_timeout(100)
        # onglet Standardisation : constats (jeu altéré) et éditeur ouvert
        await pg.evaluate("go('std'); P.tables[P.cible].rows[0].Sexe = 'f'; P.tables[P.cible].rows[1].Lactate = '2,4'; stdRun(); STD.open[STD.res.items[0].id] = true; renderStd();"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("axe.run(document.querySelector('#v-std'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [std]", imp)] = tot.get((vid + " [std]", imp), 0) + n
        # onglet Confidentialité API (fiche, masquage, restitution) ; calculateur de risque et rapport TRIPOD
        await pg.evaluate("go('api')"); await pg.wait_for_timeout(200); await pg.click("#api-l1"); await pg.click("#api-l2"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("axe.run(document.querySelector('#v-api'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [api]", imp)] = tot.get((vid + " [api]", imp), 0) + n
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(200)
        await pg.evaluate("AN.spec = { ...defaultSpec('predict'), outcome: 'Deces_J28', vars: ['Age', 'Groupe', 'Lactate', 'Choc_septique'], opts: { ...defaultSpec('predict').opts, model: 'glm' } }; renderTables();"); await pg.wait_for_timeout(300)
        if await pg.locator("#an-run").count(): await pg.click("#an-run")
        await pg.wait_for_selector("#ax-calc", timeout=30000); await pg.click("#ax-calc"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("axe.run(document.querySelector('.adv-x'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [calculateur]", imp)] = tot.get((vid + " [calculateur]", imp), 0) + n
        await pg.click("#ax-trip"); await pg.wait_for_selector(".ov .dlg")
        r = await pg.evaluate("axe.run(document.querySelector('.ov'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [tripod]", imp)] = tot.get((vid + " [tripod]", imp), 0) + n
        await pg.keyboard.press("Escape")
        # avertissement (bandeau et dialogue), thème sombre (contrastes de l'aide, des paramètres et de l'analyseur)
        r = await pg.evaluate("axe.run(document.querySelector('#disc-ban') || document.body, { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [bandeau]", imp)] = tot.get((vid + " [bandeau]", imp), 0) + n
        await pg.evaluate("void showDisclaimer(false)"); await pg.wait_for_selector(".ov .dlg")
        r = await pg.evaluate("axe.run(document.querySelector('.ov'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
        for vid, imp, n in r: tot[(vid + " [avertissement]", imp)] = tot.get((vid + " [avertissement]", imp), 0) + n
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(100)
        await pg.evaluate("APPCFG.theme = 'sombre'; applyTheme();")
        for v in ["params", "methodes", "pseudo", "tables"]:
            await pg.evaluate(f"go('{v}')"); await pg.wait_for_timeout(300)
            if v == "methodes": await pg.click("#ma-ex"); await pg.wait_for_timeout(300)
            r = await pg.evaluate("axe.run(document.querySelector('#v-" + v + "'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => [x.id, x.impact, x.nodes.length]))")
            for vid, imp, n in r: tot[(vid + " [sombre " + v + "]", imp)] = tot.get((vid + " [sombre " + v + "]", imp), 0) + n
        await pg.evaluate("APPCFG.theme = 'clair'; applyTheme();")
        for (vid, imp), n in sorted(tot.items(), key=lambda x: -x[1]): print(f"  {vid:30s} {imp:10s} {n} nœud(s)")
        if not tot: print("  aucune violation WCAG 2 A/AA")
        await b.close()
asyncio.run(main())
