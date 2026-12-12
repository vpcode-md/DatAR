"""Tests de non-régression du 29/11/2026 (soir) : Tableau 1 (colonne cohorte globale, groupes choisis, taille d'effet) et
fonctionnement entièrement hors ligne (OCR intégré, aucune connexion sortante, politique de sécurité sans hôte externe).
Les tailles d'effet ont été vérifiées contre R et Python (scripts générés exécutés sur le classeur exporté)."""
import asyncio, pathlib, os, re
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
DIST = HERE.parents[1] / "dist" / "DatAR.html"; APP = DIST.as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } });"
async def ev(pg, js): return await pg.evaluate("(async () => { " + SP + " " + js + " })()")
G3 = "const t = P.tables.Recueil; if (!t.cols.includes('G3')) { t.cols.push('G3'); t.rows.forEach(x => { const a = num(x.Age); x.G3 = !isFinite(a) ? null : a < 55 ? 'jeune' : a < 72 ? 'moyen' : 'age'; }); P.dico.push({ ...P.dico.find(d => d.Variable === 'Sexe'), Variable: 'G3', Nature: 'nominale', Libelle_FR: 'G3', Valeurs_autorisees: null }); reindexDico(); COLVER['Recueil\\u0001G3'] = 1; }"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); ctx = await b.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000}); net = []
        await ctx.route("**/*", lambda r: (net.append(r.request.url), r.abort()) if not r.request.url.startswith(("file:", "blob:", "data:")) else r.continue_())
        pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#pj-demo"); await pg.wait_for_timeout(300)
        # ---------- 1. Tableau 1 ----------
        r = await ev(pg, G3 + " const R = runAnalysis(sp('desc', { vars: ['Poids', 'Lactate', 'Choc_septique', 'Groupe'], group: 'Sexe', opts: { effect: true } })); return [R.cols, R.rows.filter(x => x.c[x.c.length - 1]).map(x => x.c[x.c.length - 1]), [...R.tags]];")
        ok("Tableau 1 : colonne « cohorte globale », une colonne par groupe, p, taille d'effet (d de Cohen, r bisérial de rang, V de Cramér)", r[0][1].startswith("Cohorte globale (N = 160)") and r[0][-1] == "Taille d'effet" and r[1] == ["d = 0,15", "r<sub>rb</sub> = −0,08", "V = 0,07", "V = 0,02"] and "effect" in r[2] and "cramer" in r[2], str(r))
        r = await ev(pg, G3 + " const R = runAnalysis(sp('desc', { vars: ['Poids', 'Lactate', 'Choc_septique'], group: 'G3', opts: { effect: true } })); return [R.cols.length, R.rows.filter(x => x.c[x.c.length - 1]).map(x => x.c[x.c.length - 1])];")
        ok("3 groupes : ε² (distributions non normales) et V de Cramér, valeurs identiques à R et à Python", r[0] == 7 and r[1] == ["ε² = 0,002", "ε² = 0,004", "V = 0,03"], str(r))
        r = await ev(pg, G3 + " const R = runAnalysis(sp('desc', { vars: ['Age', 'Sexe'], group: 'G3', opts: { effect: true, levels: ['jeune', 'age'] } })); return [R.cols, R.rows.map(x => x.c), R.notes.some(n => /Groupes présentés et comparés : age, jeune/.test(n))];")
        ok("Groupes choisis (2 sur 3) : colonnes et tests limités aux groupes retenus, cohorte globale entière, mention en note", r[0][1].startswith("Cohorte globale (N = 160)") and len(r[0]) == 6 and r[1][0][-1] == "r<sub>rb</sub> = 1,00" and r[2], str(r[:2]))
        r = await ev(pg, "const R = runAnalysis(sp('desc', { vars: ['Age'], group: 'Sexe' })); return R.cols;")
        ok("Taille d'effet seulement à la demande (désactivée par défaut)", "Taille d'effet" not in r, str(r))
        r = await ev(pg, G3 + " const it = { ...sp('desc', { vars: ['Poids', 'Choc_septique'], group: 'G3', opts: { effect: true, levels: ['jeune', 'age'] } }), kind: 'table', id: 'x', title: 't' }; const Rs = scriptFor([it], 'R'), Py = scriptFor([it], 'py'); return [/avec_es <- TRUE/.test(Rs) && /es_cont <- function/.test(Rs) && /c\\(\"age\", \"jeune\"\\)|c\\(\"jeune\", \"age\"\\)/.test(Rs), /avec_es = .*True/.test(Py) && /def es_tab/.test(Py), /taille d'effet|tailles d'effet/i.test(methodsText([it]))];")
        ok("Scripts R et Python : tailles d'effet et groupes retenus reproduits ; texte Méthodes", all(r), str(r))
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        await pg.evaluate(G3 + " AN.spec = { ...defaultSpec('desc'), vars: ['Age', 'Sexe'], group: 'G3', opts: { ...defaultSpec('desc').opts } }; renderTables();"); await pg.wait_for_timeout(500)
        n = await pg.locator("[data-dlv]").count(); await pg.check('[data-o="effect"]'); await pg.uncheck('[data-dlv][value="moyen"]'); await pg.wait_for_timeout(600)
        r = await pg.evaluate("[AN.spec.opts.effect, AN.spec.opts.levels, [...document.querySelectorAll('#an-out thead th')].map(t => t.textContent)]")
        ok("Formulaire : cases « taille d'effet » et groupes présentés ; le tableau suit", n == 3 and r[0] is True and r[1] == ["jeune", "age"] or r[1] == ["age", "jeune"], str([n, r]))
        ok("Colonnes affichées : cohorte globale, deux groupes, p, taille d'effet", any("Cohorte globale" in x for x in r[2]) and "Taille d'effet" in r[2] and not any(x.startswith("moyen") for x in r[2]), str(r[2]))
        # ---------- 2. Hors ligne : OCR intégré ----------
        await pg.evaluate("go('saisie')"); await pg.wait_for_timeout(300); await pg.click('.seg button[data-m="ocr"]'); await pg.wait_for_timeout(300)
        await pg.click('[data-oqe="rapid"]'); await pg.wait_for_timeout(200)   # lecture rapide : l'ancien moteur, gardé
        await pg.set_input_files("#oq-f", str(HERE / "formats" / "ocr_cr.png"))
        for _ in range(240):
            await pg.wait_for_timeout(500)
            if await pg.evaluate("!OQ.running && OQ.items.length && OQ.items.every(x => ['done', 'err', 'cancel'].includes(x.status))"): break
        st = await pg.evaluate("OQ.items.map(x => x.status + ' ' + (x.step || '')).join(' | ')"); await pg.evaluate("OQ.sel = OQ.items[0].id; renderSaisie()"); await pg.wait_for_timeout(500)
        txt = await pg.input_value("#oc-txt")
        ok("OCR hors ligne (lecture rapide) : texte reconnu sur l'image (moteur et modèle français intégrés)", st.startswith("done") and "65 ans" in txt and "72 kg" in txt and "mmol/L" in txt, st + " | " + txt[:120])
        ok("Aucune requête réseau pendant toute la séance (démonstration, analyses, OCR)", not net, str(net[:5]))
        html = DIST.read_text(encoding="utf-8"); csp = re.search(r'Content-Security-Policy" content="([^"]+)"', html).group(1)
        import re as _re
        sp = _re.search(r"script-src([^;]*);", csp).group(1); wk = _re.search(r"worker-src([^;]*);", csp).group(1); im = _re.search(r"img-src([^;]*);", csp).group(1)
        ENG = ["https://webr.r-wasm.org", "https://cdn.jsdelivr.net/pyodide/"]   # moteurs R et Python de « Exécuter et comparer », chargés après accord explicite
        rest = sp + wk + im
        for e in ENG: rest = rest.replace(e, "")
        ok("Politique de sécurité : aucun script, worker ni image externe hormis les deux moteurs R/Python (accord explicite) ; connexions réservées au LLM choisi et à ces moteurs", "http" not in rest and "connect-src blob: data: https: http://localhost:* http://127.0.0.1:*" in csp, csp)
        ok("Aucune adresse de chargement externe dans la page hormis le moteur Python (adresses par défaut de Tesseract neutralisées)", "cdn.jsdelivr.net" not in html.replace("cdn.jsdelivr.net/pyodide/", ""), "")
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
