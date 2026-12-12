"""Tests de non-régression du 29/11/2026 (soir) : versionnage des résultats exploratoires, gels des résultats définitifs,
légendes, rapport Word ou Markdown (fiche, traçabilité, méthodologie simplifiée, tableaux puis figures, annexe exploratoire,
code R et Python), tableaux en image PNG ou SVG, marque « DA » discrète et nom de l'auteur. Rejoués dans Chrome."""
import asyncio, pathlib, os, zipfile
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
TMP = pathlib.Path(os.environ.get("TMPDIR", "/tmp")); RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } });"
async def ev(pg, js): return await pg.evaluate("(async () => { " + SP + " " + js + " })()")
async def report(pg, fmt, annexe=False, cr=False, cp=False, where="both"):
    await pg.click("#df-rep"); await pg.wait_for_selector("input[name=rp-f]"); await pg.check(f"input[name=rp-f][value={fmt}]")
    if annexe: await pg.check("#rp-a")
    if cr: await pg.check("#rp-cr")
    if cp: await pg.check("#rp-cp")
    await pg.select_option("#rp-cw", where); dls = []; h = lambda d: dls.append(d); pg.on("download", h)
    await pg.click(".ov:last-child .dlg .btn.pri")
    for _ in range(120):
        await pg.wait_for_timeout(250)
        if dls and not await pg.locator("#progress.on").count() and len(dls) >= 1 + (cr and fmt == "docx") + (cp and fmt == "docx"): break
    await pg.wait_for_timeout(300); pg.remove_listener("download", h); out = []
    for d in dls: p = TMP / d.suggested_filename; await d.save_as(str(p)); out.append(p)
    return out
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); ctx = await b.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000})
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        ok("En-tête sans nom d'auteur (nom réservé à « À propos et licence »)", "Vincent Pey" not in await pg.inner_text("header") and await pg.locator("header .author").count() == 0)
        await ev(pg, """P.items.push({ ...sp('desc', { vars: ['Age', 'Sexe', 'Lactate'], group: 'Groupe', opts: { effect: true } }), kind: 'table', id: 't1', title: 'Tableau 1 — Caractéristiques', created: nowISO() });
          P.items.push({ ...sp('logit', { group: 'Deces_J28', vars: ['Age', 'Lactate'] }), kind: 'table', id: 't2', title: 'Facteurs du décès', created: nowISO() });
          P.items.push({ ...defaultFig('box'), kind: 'figure', id: 'f1', title: 'Lactate selon le groupe', vars: ['Lactate'], group: 'Groupe', created: nowISO() }); return 0;""")
        await pg.evaluate("go('explo')"); await pg.wait_for_timeout(500)
        # ---------- 1. Versionnage ----------
        r = await pg.evaluate("[P.items.map(i => [i.n, i.ver]), document.querySelectorAll('.emeta').length]")
        ok("Résultats exploratoires numérotés E1, E2, E3, version 1, datés", r[0] == [[1, 1], [2, 1], [3, 1]] and r[1] == 3, str(r))
        await pg.evaluate("P.items[1].vars = ['Age', 'Lactate', 'Sexe']; P.items[1].opts.dec = 3; go('explo')"); await pg.wait_for_timeout(400)
        await pg.evaluate("runAnalysis(P.items[0]); go('explo')"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("[P.items.map(i => i.ver), P.items[1].hist.map(h => h.change), !!document.querySelector('.ehist')]")
        ok("Modification d'un résultat : nouvelle version datée avec ce qui a changé ; un simple recalcul ne crée pas de version", r[0] == [1, 2, 1] and "variables : +Sexe" in r[1][1] and "dec" in r[1][1] and r[2], str(r))
        await pg.click('[data-dup="0"]'); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[P.items.map(i => [i.n, i.ver]), P.items[3].title]")
        ok("Copie d'un résultat : nouveau numéro (E4), version 1", r[0][3] == [4, 1], str(r))
        await pg.click('[data-del="3"]'); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[P.items.length, P.retires.map(x => [x.n, !!x.retire]), (P.resLog || []).map(x => x.t).join(' | '), document.querySelector('.chrono').textContent.includes('Résultats retirés')]")
        ok("Résultat supprimé : retiré mais conservé dans l'historique ; chronologie de l'exploration", r[0] == 3 and r[1] == [[4, True]] and "E4 retiré" in r[2] and "E2 v2 : variables" in r[2] and r[3], str(r))
        for i in range(3): await pg.click(f'[data-def="{i}"]'); await pg.wait_for_timeout(250)
        # ---------- 2. Résultats définitifs : légendes, gel ----------
        await pg.evaluate("go('def')"); await pg.wait_for_timeout(700)
        r = await pg.evaluate("[document.querySelectorAll('[data-leg]').length, document.querySelectorAll('[data-ai]').length, document.querySelector('.gel-bar').textContent.includes('pas encore figés'), !!document.querySelector('#df-docx')]")
        ok("Légende modifiable pour chaque tableau et figure ; pas de bouton IA tant que l'API n'est pas connectée ; ancien export Word remplacé", r[0] == 3 and r[1] == 0 and r[2] and r[3] is False, str(r))
        await pg.fill('[data-leg="t1"]', "Population de démonstration, données synthétiques."); await pg.dispatch_event('[data-leg="t1"]', "change")
        await pg.click("#df-gel")
        for _ in range(120):
            await pg.wait_for_timeout(250)
            if await pg.evaluate("(P.gels || []).length === 1"): break
        await pg.wait_for_timeout(500)
        r = await pg.evaluate("[P.gels[0].n, P.gels[0].items.map(x => [x.kind, x.num, x.n, x.ver]), !!P.gels[0].items[2].png, P.gels[0].items[0].legende, gelStale(), document.querySelector('.gel-bar').textContent.includes('à jour')]")
        ok("Gel n° 1 : tableaux calculés, figure en image, légendes, versions ; état « à jour »", r[0] == 1 and r[1] == [["table", 1, 1, 1], ["table", 2, 2, 2], ["figure", 1, 3, 1]] and r[2] and r[3].startswith("Population") and r[4] is False and r[5], str(r))
        ok("Légende ou numéro de version modifiés : le résultat figé n'est pas signalé comme dépassé ; note du Tableau 1 sans balise HTML visible", await pg.evaluate("[P.items.map(isStale), document.querySelectorAll('.frz.warnd').length, [...document.querySelectorAll('#v-def .jn p')].some(p => p.textContent.includes('<sub>'))]") == [[False, False, False], 0, False])
        await pg.fill('[data-leg="t2"]', "Modèle exploratoire."); await pg.dispatch_event('[data-leg="t2"]', "change"); await pg.wait_for_timeout(200)
        ok("Une modification après le gel est signalée (nouveau gel nécessaire) ; le gel n° 1 ne change pas", await pg.evaluate("[gelStale(), P.gels[0].items[1].legende]") == [True, ""])
        await pg.evaluate("window.DATALAB_AI = { connected: true, legend: async () => 'Légende proposée' }; renderDef();"); await pg.wait_for_timeout(500)
        n_ai = await pg.locator("[data-ai]").count(); await pg.click('[data-ai="f1"]'); await pg.wait_for_timeout(500)
        ok("API connectée : bouton « Proposer une légende (IA) », légende remplie (à relire)", n_ai == 3 and await pg.evaluate("P.items[2].legende") == "Légende proposée")
        await pg.evaluate("delete window.DATALAB_AI; renderDef();"); await pg.wait_for_timeout(400)
        # ---------- 3. Rapport Markdown ----------
        files = await report(pg, "md", annexe=True, cr=True, cp=True)
        z = zipfile.ZipFile(files[0]); names = z.namelist(); md = z.read([n for n in names if n.endswith(".md")][0]).decode()
        ok("Rapport Markdown : archive .zip avec le .md, les figures PNG et les scripts R et Python ; nouveau gel créé (n° 2)", files[0].name == "lacta_demo_rapport_gel2.zip" and "figures/figure_1.png" in names and any(n.endswith(".R") for n in names) and any(n.endswith(".py") for n in names), str(names))
        sec = ["## 1. Identification et enregistrement", "| Acronyme | LACTA-DEMO |", "| Critère de jugement principal | Décès à J28", "| Critère secondaire 3 |", "Méthode statistique prévue a priori", "## 2. Traçabilité des analyses", "| Tableau 2 | E2 | Facteurs du décès | v2 |", "## 3. Méthodologie simplifiée", "Tests et méthodes :", "## 4. Méthodes statistiques", "## 5. Résultats", "## 6. Tableaux définitifs", "## 7. Figures définitives", "![Figure 1](figures/figure_1.png)", "**Légende.** Population de démonstration", "## Annexe — résultats exploratoires", "### Chronologie", "### Résultats retirés", "## Code R", "```r", "## Code Python"]
        miss = [k for k in sec if k not in md]
        ok("Contenu : fiche et enregistrement, traçabilité (versions, dates), méthodologie simplifiée, textes, tableaux puis figures avec légendes, annexe, code", not miss, str(miss))
        ok("Ordre : tableaux définitifs avant figures définitives, puis annexe exploratoire", md.index("## 6. Tableaux définitifs") < md.index("## 7. Figures définitives") < md.index("## Annexe"))
        # ---------- 4. Rapport Word ----------
        files = await report(pg, "docx", cr=True, where="files")
        import docx as pydocx
        d = pydocx.Document(str(files[0])); txt = "\n".join(p.text for p in d.paragraphs)
        ok("Rapport Word : gel réutilisé (n° 2), fiche, traçabilité, méthodologie, tableaux, figure ; code R en fichier à part seulement", files[0].name == "lacta_demo_rapport_gel2.docx" and any(f.name.endswith(".R") for f in files) and "Acronyme : LACTA-DEMO" in txt and "Méthodologie simplifiée" in txt and "Code R" not in txt and len(d.tables) >= 3 and len(d.inline_shapes) == 1, str([f.name for f in files]))
        ok("Marque « DA » discrète dans les tableaux Word (2 points, gris très clair)", any(r.text == "DA" and r.font.size and r.font.size.pt <= 2.5 for p in d.paragraphs for r in p.runs))
        # ---------- 5. Images de tableaux, marque DA ----------
        for fmt in ["png", "svg"]:
            async with pg.expect_download() as dd: await pg.click(f'[data-img="{fmt}|t1"]')
            dl = await dd.value; pth = TMP / dl.suggested_filename; await dl.save_as(str(pth))
            if fmt == "svg": svg = pth.read_text()
            else:
                from PIL import Image; im = Image.open(pth); size = im.size
        ok("Tableau téléchargeable en PNG et en SVG (format revue, notes), avec la marque DA", size[0] > 800 and "<svg" in svg and "Cohorte globale" in svg and ">DA<" in svg and "r_rb" in svg, str(size))
        r = await ev(pg, "const f = buildFigure(P.items[2]); const a = f.layout.annotations.find(x => x.name === 'datalab-mark'); return [a.text, a.font.size, a.font.color, getComputedStyle(document.querySelector('table.jt caption'), '::after').content];")
        ok("Marque « DA » de quelques pixels, presque transparente, sur les figures et les tableaux affichés", r[0] == "DA" and r[1] <= 7 and "0.14" in r[2] and r[3] == '"DA"', str(r))
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
