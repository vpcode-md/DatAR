"""Tests de non-régression du 30/11/2026 : qualité des analyses produites.
- Diagnostics des modèles (régressions linéaire, Poisson, binomiale négative, logistique ; Cox) ;
- analyses de sensibilité en un clic (variantes, éléments liés, tableau comparatif, phrase des Méthodes, code R et Python) ;
- listes de contrôle STROBE / CONSORT / STARD / TRIPOD (proposition d'après la fiche, préremplissage, statut tracé, annexe du rapport).
Jeu de démonstration synthétique de l'application."""
import asyncio, pathlib, os, json, re, zipfile, io
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
SP = "const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } });"
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, accept_downloads=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#disc-ok"); await pg.evaluate("go('projet')"); await pg.click("#pj-demo"); await pg.wait_for_timeout(600)
        # ---------- 1. diagnostics ----------
        D = await pg.evaluate("(() => { " + SP + """ const o = {};
          const run = (k, s) => { const R = runAnalysis(s); o[k] = { err: R.error || null, checks: R.checks ? R.checks.rows.map(r => r[0]) : [], extra: (R.extra || []).map(e => e.title), plots: (R.plots || []).map(x => x.name), infl: R.diag ? R.diag.influent.length : -1, tags: [...R.tags], warn: R.warnings }; };
          run('lin', sp('reg', { outcome: 'Duree_sejour_j', vars: ['Age', 'Lactate', 'Choc_septique'] }));
          run('pois', sp('reg', { outcome: 'Duree_sejour_j', vars: ['Age', 'Choc_septique'], opts: { family: 'poisson' } }));
          run('nb', sp('reg', { outcome: 'Duree_sejour_j', vars: ['Age', 'Choc_septique'], opts: { family: 'negbin' } }));
          run('logit', sp('logit', { group: 'Deces_J28', vars: ['Lactate'] }));
          run('cox', sp('surv', { time: 'Suivi_j', group: 'Groupe', vars: ['Age'], opts: { status: 'Deces_J90', show: 'cox' } }));
          return o; })()""")
        L = D["lin"]
        ok("Régression linéaire : influence (Cook, levier, résidus), Breusch-Pagan, 3 graphiques (résidus, Q-Q, Cook), liste des observations à vérifier", not L["err"] and any("Cook" in c for c in L["checks"]) and any("levier" in c for c in L["checks"]) and any("Breusch-Pagan" in c for c in L["checks"]) and len(L["plots"]) == 3 and "diag" in L["tags"] and (L["infl"] == 0 or any("Observations à vérifier" in e for e in L["extra"])), json.dumps(L, ensure_ascii=False)[:500])
        ok("Poisson et binomiale négative : surdispersion, résidus de Pearson, distance de Cook", all(not D[k]["err"] and any("Surdispersion" in c for c in D[k]["checks"]) and any("Cook" in c for c in D[k]["checks"]) and any("Pearson" in x for x in D[k]["plots"]) for k in ["pois", "nb"]), json.dumps({k: D[k] for k in ["pois", "nb"]}, ensure_ascii=False)[:500])
        ok("Logistique : graphique de calibration systématique et observations influentes", any("Calibration du modèle" in x for x in D["logit"]["plots"]) and any("Cook" in c for c in D["logit"]["checks"]), json.dumps(D["logit"], ensure_ascii=False)[:400])
        ok("Cox : Schoenfeld d'office et graphique log(−log S) selon log(t) par groupe", "zph" in D["cox"]["tags"] and any("log(−log S(t))" in x for x in D["cox"]["plots"]), json.dumps(D["cox"], ensure_ascii=False)[:400])
        hc = await pg.evaluate("(() => { " + SP + """ const t = P.tables[P.cible]; const bak = t.rows.map(r => r.Duree_sejour_j); t.rows.forEach((r, i) => { const a = num(r.Age); if (isFinite(a)) r.Duree_sejour_j = 5 + 0.002 * a * a * (1 + ((i * 7919) % 13) / 2); }); for (const k in COLVER) COLVER[k]++;
          const R = runAnalysis(sp('reg', { outcome: 'Duree_sejour_j', vars: ['Age', 'Lactate'] })); t.rows.forEach((r, i) => { r.Duree_sejour_j = bak[i]; }); for (const k in COLVER) COLVER[k]++;
          return { bp: R.checks.rows.find(r => /Breusch/.test(r[0])), hc3: (R.extra || []).find(e => /HC3/.test(e.title)), w: R.warnings.filter(w => /Hétéroscédasticité/.test(w)).length }; })()""")
        ok("Hétéroscédasticité détectée → coefficients avec erreurs types robustes HC3 et avertissement", hc["bp"] and "hétéroscédasticité" in hc["bp"][2] and hc["hc3"] and len(hc["hc3"]["rows"]) == 3 and hc["w"] == 1, json.dumps(hc, ensure_ascii=False)[:400])
        await pg.evaluate("AN.spec = (() => { " + SP + " return sp('reg', { outcome: 'Duree_sejour_j', vars: ['Age', 'Lactate', 'Choc_septique'] }); })(); go('tables')"); await pg.wait_for_timeout(1500)
        ok("Onglet Tableaux : graphiques de diagnostic affichés avec « Envoyer aux figures »", await pg.locator("#an-out .ax-fig").count() >= 3 and "Distance de Cook" in await pg.inner_text("#an-out"))
        # ---------- 2. sensibilité ----------
        await pg.click("#an-sens"); await pg.wait_for_timeout(800); dlg = await pg.inner_text(".ov")
        ok("Sensibilité : variantes proposées (imputation multiple, observations influentes, valeurs extrêmes)", "Imputation multiple" in dlg and "influente" in dlg and "valeurs extrêmes" in dlg, dlg[:400])
        await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(4000); cmp = await pg.inner_text(".ov")
        st = await pg.evaluate("(() => { const par = P.items.find(i => !i.sens && i.type === 'reg'); const k = P.items.filter(i => i.sens && i.sens.of === par.id); return { n: k.length, kinds: k.map(i => i.sens.kind), titles: k.map(i => i.title), filt: k.find(i => i.sens.kind === 'infl').filters.length, ext: k.find(i => i.sens.kind === 'ext').filters.map(f => f.op).join('') }; })()")
        ok("Variantes ajoutées aux résultats, liées à l'analyse principale (filtres d'exclusion, imputation)", st["n"] == 3 and set(st["kinds"]) == {"mi", "infl", "ext"} and st["filt"] > 0 and "≥≤" in st["ext"] and all("sensibilité" in t for t in st["titles"]), str(st))
        ok("Tableau comparatif : analyse principale + 3 variantes, estimation ajustée et N", "Analyse principale" in cmp and cmp.count("[") >= 8 and "Sans les" in cmp, cmp[:500])
        await pg.click(".ov .dlg-f button.pri"); await pg.wait_for_timeout(400)
        ok("Tableau comparatif ajouté aux résultats exploratoires (tableau manuel)", await pg.evaluate("P.items.some(i => i.sensTable && i.type === 'manual' && runAnalysis(i).rows.length === 4)"))
        ps = await pg.evaluate("(async () => { " + SP + """ const s = sp('ps', { group: 'Choc_septique', vars: ['Age', 'Lactate', 'Sexe'], outcome: 'Deces_J28', opts: { method: 'iptw' } }); const V = sensVariants(s, runAnalysis(s)); return V.map(v => v.kind); })()""")
        ok("Score de propension : autres méthodes, poids tronqués, termes quadratiques proposés", all(k in ps for k in ["ps_match", "ps_overlap", "ps_aipw", "trunc", "quad"]), str(ps))
        cp = await pg.evaluate("(() => { " + SP + " const s = sp('compare', { group: 'Groupe', vars: ['Age', 'Lactate'] }); return sensVariants(s, runAnalysis(s)).map(v => v.kind); })()")
        ok("Comparaison de groupes (Welch par défaut) : tests non paramétriques ou choix automatique proposés", "np" in cp and "auto" in cp, str(cp))
        cp = await pg.evaluate("(() => { " + SP + " const s = sp('compare', { group: 'Groupe', vars: ['Age', 'Lactate'], opts: { test: 'auto' } }); return sensVariants(s, runAnalysis(s)).map(v => v.kind); })()")
        ok("Comparaison de groupes (choix automatique) : tests non paramétriques ou de Welch imposés", "np" in cp and "welch" in cp, str(cp))
        mt = await pg.evaluate("methodsText(P.items)")
        ok("Texte des Méthodes : diagnostics et analyses de sensibilité décrits", "distance de Cook" in mt and "Des analyses de sensibilité ont été réalisées" in mt and "imputation multiple des facteurs manquants" in mt, mt[-600:])
        code = await pg.evaluate("(() => { const k = P.items.filter(i => i.sens); return [scriptFor(k, 'R'), scriptFor(k, 'py')]; })()")
        ok("Code R et Python des variantes générés (filtres d'exclusion compris)", all(len(c) > 500 for c in code), str([len(c) for c in code]))
        await pg.evaluate("go('explo')"); await pg.wait_for_timeout(2500)
        nb = [await pg.locator("[data-sensc]").count(), await pg.locator("[data-sens]").count(), await pg.evaluate("P.items.length")]
        ok("Résultats exploratoires : bouton « Comparer les sensibilités » sur l'analyse principale", nb[0] == 1, str(nb))
        # ---------- 3. listes de contrôle ----------
        await pg.evaluate("go('checklist')"); await pg.wait_for_timeout(600); t = await pg.inner_text("#v-checklist")
        cl = await pg.evaluate("(() => { const r = clRows(); const by = Object.fromEntries(r.map(x => [x.id, x.auto])); return { g: P.checklist.guide, n: r.length, by }; })()")
        # Texte des options lu directement : Firefox n'inclut pas les options d'une liste déroulante dans innerText
        topt = await pg.evaluate("[...document.querySelectorAll('#cl-g option')].map(o => o.textContent).join(' | ')")
        ok("Liste proposée d'après la fiche (cohorte observationnelle → STROBE, 27 items)", cl["g"] == "strobe" and cl["n"] == 27 and "proposée d'après la fiche" in topt, str(cl)[:300] + " | " + topt[:200])
        ok("Préremplissage d'après le projet : objectif et schéma (fiche), sensibilité (12e), méthodes (12a) présents ; discussion à rédiger", cl["by"]["3"] == "ok" and cl["by"]["4"] == "ok" and cl["by"]["12e"] == "ok" and cl["by"]["12a"] == "ok" and cl["by"]["18"] == "man", str(cl["by"]))
        await pg.select_option("[data-clu='13']", "fait"); await pg.fill("[data-cln='13']", "Résultats, figure 1"); await pg.dispatch_event("[data-cln='13']", "change"); await pg.wait_for_timeout(300)
        ok("Statut et emplacement saisis, tracés dans le journal des résultats", await pg.evaluate("P.checklist.items['strobe:13'].st === 'fait' && P.checklist.items['strobe:13'].note === 'Résultats, figure 1' && P.resLog.some(l => /item 13 : automatique → fait/.test(l.t))"))
        g2 = await pg.evaluate("(() => { const out = {}; const e = P.fiche.etude, n0 = e.nature; for (const [n, x] of [['rct', 'consort'], ['diag', 'stard'], ['predictif', 'tripod']]) { e.nature = n; out[n] = clSuggest(); } e.nature = n0; return out; })()")
        ok("Proposition selon la nature de l'étude : CONSORT, STARD, TRIPOD", g2 == {"rct": "consort", "diag": "stard", "predictif": "tripod"}, str(g2))
        ok("Les quatre listes s'évaluent sans erreur", await pg.evaluate("['strobe', 'consort', 'stard', 'tripod'].every(g => clRows(g).length > 20 && clRows(g).every(x => ['ok', 'part', 'miss', 'man'].includes(x.auto)))"))
        async with pg.expect_download() as d: await pg.click("#cl-csv")
        csvt = open(await (await d.value).path(), encoding="utf-8").read()
        ok("Export CSV de la liste", "Recommandation" in csvt and "Résultats, figure 1" in csvt)
        # état conservé dans le classeur ; annexe du rapport
        rt = await pg.evaluate("(async () => { const wb = buildWorkbook(); const blob = wbBlob(wb); await loadFiles([new File([blob], 'x_complet.xlsx')], true); afterLoad(); return [P.checklist && P.checklist.items['strobe:13'] && P.checklist.items['strobe:13'].note, P.items.filter(i => i.sens).length]; })()")
        ok("Liste de contrôle et analyses de sensibilité conservées dans le Classeur complet", rt[0] == "Résultats, figure 1" and rt[1] == 3, str(rt))
        md = await pg.evaluate("(async () => { P.definitif = [P.items[0].id]; freezeItem(P.items[0]); const g = await creerGel(); const m = await reportModel(g, { textes: true, checklist: true }); return m && m.checklist ? m.checklist.rows.length + '|' + m.checklist.title : 'x'; })()")
        ok("Annexe du rapport : liste de contrôle STROBE", md.startswith("27|") and "STROBE" in md, md)
        # accessibilité
        axe = pathlib.Path(os.environ.get("AXE", str(HERE.parents[1] / "node_modules" / "axe-core" / "axe.min.js")))
        if axe.exists():
            await pg.add_script_tag(content=axe.read_text(encoding="utf-8")); A = []
            await pg.evaluate("go('checklist')"); await pg.wait_for_timeout(500)
            A += await pg.evaluate("axe.run(document.querySelector('#v-checklist'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => ['checklist', x.id, x.nodes.length]))")
            await pg.evaluate("AN.spec = P.items.find(i => i.type === 'reg' && !i.sens); go('tables')"); await pg.wait_for_timeout(1500)
            A += await pg.evaluate("axe.run(document.querySelector('#v-tables'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => ['tables', x.id, x.nodes.length]))")
            await pg.click("#an-sens"); await pg.wait_for_timeout(800)
            A += await pg.evaluate("axe.run(document.querySelector('.ov'), { runOnly: ['wcag2a', 'wcag2aa'] }).then(r => r.violations.map(x => ['sens', x.id, x.nodes.length]))")
            ok("Accessibilité (axe, WCAG 2 A/AA) : liste de contrôle, diagnostics, dialogue de sensibilité", not A, str(A[:5]))
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); return all(RES)
if __name__ == "__main__":
    import sys; sys.exit(0 if asyncio.run(main()) else 1)
