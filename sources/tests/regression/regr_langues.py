"""Langues espagnole, italienne et allemande (3 décembre 2026) : choix dans les Paramètres, traductions complètes,
onglets parcourus sans erreur, textes Méthodes et Résultats sans français hors données, gabarits et littéraux internes,
listes d'analyses suivant la langue, majuscules allemandes. Jeu de démonstration synthétique (aucune donnée patient)."""
import asyncio, pathlib, os, re
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
# Mots-outils français absents des trois langues cibles (une phrase en contenant au moins deux est suspecte)
FR = re.compile(r"(?<![\wÀ-ÿ'’-])(les|des|du|est|avec|pour|une|dans|sont|aucun|aucune|été|cette|selon|lorsque|ont|chez|leur|puis|sans|dont)(?![\wÀ-ÿ-])", re.I)
# Analyses calculées dans chaque langue (variables du jeu de démonstration)
JS = r"""(() => { const items = [];
  const base = { group: 'Groupe', vars: ['Age', 'Lactate', 'Sexe', 'Choc_septique'], outcome: 'Deces_J28', time: 'Suivi_j' };
  for (const t of ['desc', 'compare', 'contingency', 'logit', 'surv', 'roc', 'reg', 'ps', 'select', 'predict', 'cluster', 'impute', 'subgroup']) {
    const d = defaultSpec(t); const it = { ...d, id: 'L' + t, ...base, opts: { ...(d.opts || {}), status: 'Deces_J90', time: 'Suivi_j' } };
    if (t === 'ps' || t === 'subgroup') it.group = 'Adequation'; if (t === 'roc') { it.group = 'Deces_J28'; it.vars = ['Lactate', 'Score_gravite']; }
    if (t === 'surv') it.outcome = 'Deces_J90'; const R = defResult(it); if (R && !R.error) items.push(it); }
  P.items = items; P.definitif = items.map(x => x.id);
  return { n: items.length, m: String(methodsText(items)), r: String(resultsText(items)) }; })()"""
DATA = ("Évaluer l'association", "Lactate à", "Décès à", "Choc septique", "Démonstration", "Type d'infection", "Survie à", "Antibiothérapie")
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1400, "height": 1000}); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        await pg.click("#disc-ok"); await pg.evaluate("go('projet')"); await pg.click("#pj-demo"); await pg.wait_for_timeout(800)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
        st = await pg.evaluate("(() => { const n = I18N.src.length; return ['es', 'it', 'de'].map(l => I18N[l].filter(x => x === null).length).concat([n]); })()")
        ok("Traductions complètes : aucun texte sans traduction en espagnol, italien et allemand", st[:3] == [0, 0, 0] and st[3] > 6000, str(st))
        await pg.evaluate("go('params')"); await pg.wait_for_timeout(300)
        opts = await pg.evaluate("[...document.querySelectorAll('#pm-lang option')].map(o => o.value)")
        ok("Paramètres : cinq langues proposées", opts == ["fr", "en", "es", "it", "de"], str(opts))
        T = {"es": ("Ajustes", "Tablas"), "it": ("Impostazioni", "Tabelle"), "de": ("Einstellungen", "Tabellen")}
        views = await pg.evaluate("[...document.querySelectorAll('#nav a')].map(a => a.id.slice(4))")
        for l in ["es", "it", "de"]:
            await pg.evaluate("go('params')"); await pg.wait_for_timeout(200); await pg.select_option("#pm-lang", l); await pg.wait_for_timeout(400)
            h = await pg.evaluate("[document.documentElement.lang, [...document.querySelectorAll('h1, h2')].map(e => e.textContent).join(' | '), document.querySelector('#nav').innerText]")
            ok(f"{l} : langue appliquée (attribut lang, titre de la page et menu)", h[0] == l and T[l][0] in h[1] and T[l][1] in h[2], str(h[:2]))
            n0 = len(errs)
            for v in views:
                await pg.evaluate(f"go('{v}')"); await pg.wait_for_timeout(250)
            ok(f"{l} : les {len(views)} onglets s'affichent sans erreur JavaScript", len(errs) == n0, "; ".join(errs[n0:n0 + 3]))
            lab = await pg.evaluate("[ANALYSES.compare, FIGS.flow]")
            ok(f"{l} : listes des analyses et des figures dans la langue courante", "Comparaison" not in lab[0] and "Diagramme de flux" not in lab[1], str(lab))
            t = await pg.evaluate(JS)
            bad = [s for k in ("m", "r") for s in re.split(r"(?<=[.;\n])\s+", t[k]) if len(FR.findall(s)) >= 2 and not any(d in s for d in DATA)]
            ok(f"{l} : textes Méthodes et Résultats de {t['n']} analyses sans phrase française (hors données du projet)", t["n"] >= 12 and not bad, " | ".join(bad[:3])[:600])
        g = await pg.evaluate("""(() => { SET.lang = 'de'; I18N_C = { lang: null, m: new Map() };
          const a = T("Les rapports des risques instantanés bruts et ajustés figurent dans le tableau 2 ; en analyse brute, Âge, Sexe sont associés à l'évènement (p < 0,05). ", "x");
          const b = T("Lorsqu'une comparaison de plus de deux groupes était significative, les groupes ont été comparés deux à deux par la méthode de Tukey (HSD) après ANOVA, la méthode de Games-Howell après ANOVA de Welch und le test de Dunn après Kruskal-Wallis (p ajustés par la méthode de Holm).", "x");
          return [a, b, lcL('Tabelle 1'), lcf('Zielgröße')]; })()""")
        ok("Allemand : accord du verbe (« sind Âge, Sexe … assoziiert ») et littéraux internes d'une liste traduits", "in der Rohanalyse sind Âge, Sexe mit dem Ereignis assoziiert" in g[0] and "Tukey-Methode (HSD) nach ANOVA, Games-Howell-Methode nach Welch-ANOVA und Dunn-Test" in g[1], str(g[:2])[:400])
        ok("Allemand : les noms gardent leur majuscule dans une phrase (« Tabelle 1 », « Zielgröße »)", g[2] == "Tabelle 1" and g[3] == "Zielgröße", str(g[2:]))
        await pg.evaluate("SET.lang = 'fr'; I18N_C = { lang: null, m: new Map() }")
        fr = await pg.evaluate("T('Les variables qualitatives ont été comparées par {0}.', 'x') + '|' + ANALYSES.compare")
        ok("Retour au français : textes et libellés d'origine", fr.startswith("Les variables qualitatives") and "Comparaison" in fr, fr)
        ok("Aucune erreur JavaScript", not errs, "; ".join(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
