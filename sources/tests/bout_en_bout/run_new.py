# Nouvelles analyses (survie, comparaisons multiples, ROC, régressions, propension, imputation…) : résultats de l'application,
# scripts R et Python générés, classeur complet. Exécuter ensuite new.R et new.py dans ce dossier et comparer à app_new.json.
import asyncio, json, base64, sys
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
SPECS = r"""
const sp = (type, o) => ({ ...defaultSpec(type), ...o, opts: { ...defaultSpec(type).opts, ...(o.opts || {}) } });
const fg = (ft, o) => ({ ...defaultFig(ft), ...o, opts: { ...defaultFig(ft).opts, ...(o.opts || {}) } });
const S2 = [
 sp("surv", { title: "S1 KM groupe", time: "Suivi_j", group: "Groupe", opts: { status: "Deces_J90", times: "28 ; 90", show: "km" } }),
 sp("surv", { title: "S2 KM dates horizon", group: "Choc_septique", opts: { tmode: "dates", t0: "Date_chirurgie", t1: "Date_dernieres_nouvelles", unit: "semaines", status: "Deces_J90", times: "4", horizon: 8, show: "km" } }),
 sp("surv", { title: "S3 Cox", time: "Suivi_j", group: "Groupe", vars: ["Age", "Sexe", "Choc_septique"], opts: { status: "Deces_J90" } }),
 sp("surv", { title: "S4 Cox 1 var", time: "Suivi_j", vars: ["Lactate"], opts: { status: "Deces_J90", show: "cox" } }),
 sp("compare", { title: "C1 Dunn", level: "Suivi", vars: ["SOFA"], group: "Jour", opts: { posthoc: "always" } }),
 sp("compare", { title: "C2 Tukey padj", level: "Suivi", vars: ["SOFA"], group: "Jour", opts: { test: "anova", posthoc: "always", padj: "holm" } }),
 sp("compare", { title: "C3 Games-Howell", level: "Suivi", vars: ["SOFA"], group: "Jour", opts: { test: "welch_anova", posthoc: "always" } }),
 sp("roc", { title: "R1 ROC 2 marqueurs", group: "Deces_J28", vars: ["Lactate", "Age"] }),
 sp("roc", { title: "R2 ROC seuil", group: "Choc_septique", vars: ["Lactate"], opts: { cut: 3 } }),
 sp("reg", { title: "G1 lineaire", outcome: "Lactate_J3", vars: ["Age", "Groupe", "Lactate", "Adequation"], opts: { family: "linear" } }),
 sp("reg", { title: "G2 Poisson offset", outcome: "Duree_sejour_j", vars: ["Age", "Choc_septique"], opts: { family: "poisson", offset: "Suivi_j" } }),
 sp("reg", { title: "G3 NB", outcome: "Duree_sejour_j", vars: ["Age", "Choc_septique", "Groupe"], opts: { family: "negbin" } }),
 sp("ps", { title: "P1 appariement", group: "Adequation", vars: ["Age", "Groupe", "Choc_septique", "Lactate"], outcome: "Deces_J28", opts: { method: "match" } }),
 sp("ps", { title: "P2 IPTW", group: "Adequation", vars: ["Age", "Groupe", "Choc_septique", "Lactate"], outcome: "Deces_J28", opts: { method: "iptw", trunc: 1 } }),
 sp("ps", { title: "P3 ATT continu", group: "Adequation", vars: ["Age", "Groupe", "Choc_septique"], outcome: "Duree_sejour_j", opts: { method: "att" } }),
 sp("power", { title: "N1 moyennes", opts: { design: "means", delta: 5, sd: 10, power: 80, drop: 10 } }),
 sp("power", { title: "N2 proportions ratio 2", opts: { design: "props", p1: 30, p2: 50, ratio: 2, power: 90 } }),
 sp("power", { title: "N3 survie", opts: { design: "surv", hr: 0.7, pev: 40, power: 80 } }),
 sp("power", { title: "N4 non-inf", opts: { design: "ni_props", p1: 80, p2: 80, margin: 10, power: 90 } }),
 sp("power", { title: "N5 puissance t", opts: { design: "means", pmode: "power", delta: 5, sd: 10, n1: 50 } }),
 sp("logit", { title: "M1 logit IM", group: "Choc_septique", vars: ["Age", "Groupe", "Lactate", "Poids"], opts: { mi: true } }),
 sp("reg", { title: "M2 lineaire IM", outcome: "Lactate_J3", vars: ["Age", "Groupe", "Lactate", "Poids"], opts: { family: "linear", mi: true } }),
 sp("surv", { title: "M3 cox IM", time: "Suivi_j", vars: ["Age", "Choc_septique", "Lactate", "Poids"], opts: { tmode: "duree", status: "Deces_J90", show: "cox", mi: true } }),
 sp("mixed", { title: "X1 mixte pente", level: "Suivi", outcome: "SOFA", time: "Jour", group: "Recueil:Groupe", vars: ["Recueil:Age"], opts: { model: "lmm_rs" } }),
 sp("mixed", { title: "X2 GEE binaire", level: "Suivi", outcome: "Ventilation", time: "Jour", group: "Recueil:Groupe", vars: [], opts: { model: "gee" } }),
 sp("mixed", { title: "X3 GLMM logistique", level: "Suivi", outcome: "Ventilation", time: "Jour", group: "Recueil:Groupe", vars: [], opts: { model: "glmm" } }),
 sp("mixed", { title: "X4 GEE Poisson temps facteur", level: "Suivi", outcome: "SOFA", time: "Jour", group: "Recueil:Groupe", vars: ["Recueil:Sexe"], opts: { model: "gee", family: "poisson", tcat: true, corstr: "exchangeable" } }),
 sp("desc", { title: "D1 p BH", vars: ["Age", "Sexe", "Lactate", "Choc_septique"], group: "Groupe", opts: { padj: "BH" } }),
];
const F2 = [ fg("km", { title: "K1 km", time: "Suivi_j", group: "Groupe", opts: { tmode: "duree", status: "Deces_J90", kmci: true } }),
 fg("roc", { title: "O1 roc", group: "Deces_J28", vars: ["Lactate", "Age"] }),
 fg("love", { title: "L1 love", group: "Adequation", vars: ["Age", "Groupe", "Choc_septique", "Lactate"], opts: { method: "iptw" } }),
 fg("flow", { title: "W1 flux", vars: ["Lactate", "Poids"], group: "Groupe", filters: [{ v: "Age", op: "≥", val: "40" }, { v: "Choc_septique", op: "=", val: "Non" }] }),
 fg("km", { title: "K2 km cuminc", time: "Suivi_j", opts: { tmode: "duree", status: "Deces_J90", kmscale: "cuminc" } }) ];
"""
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e))); pg.on("console", lambda m: m.type == "error" and errs.append("CONSOLE " + m.text))
        await pg.goto(APP); await pg.wait_for_timeout(300)
        await pg.click("#pj-demo"); await pg.wait_for_timeout(400)
        res = await pg.evaluate(SPECS + r"""
          (() => { const out = { tables: [], figs: [] };
            for (const s of S2) { const R = runAnalysis(s); out.tables.push({ title: s.title, error: R.error || null, cols: R.cols, rows: R.rows.map(r => r.c), notes: R.notes, warnings: R.warnings, checks: R.checks ? R.checks.rows : null, tags: [...(R.tags || [])] }); }
            for (const f of F2) { try { const F = buildFigure(f); out.figs.push({ title: f.title, n: F.traces.length, notes: F.notes }); } catch (e) { out.figs.push({ title: f.title, error: String(e) }); } }
            P.items = [...S2, ...F2].map(x => ({ ...x, id: uid("x") }));
            out.R = scriptFor(P.items, "R"); out.py = scriptFor(P.items, "py");
            const wb = buildWorkbook(); out.xlsx = XLSX.write(wb, { bookType: "xlsx", type: "base64", compression: true }); out.name = slug(P.name);
            out.methods = methodsText(P.items); out.results = resultsText(P.items); return out; })()""")
        open("app_new.json", "w").write(json.dumps({k: v for k, v in res.items() if k not in ("xlsx",)}, ensure_ascii=False, indent=1))
        open(res["name"] + "_complet.xlsx", "wb").write(base64.b64decode(res["xlsx"])); open("new.R", "w").write(res["R"]); open("new.py", "w").write(res["py"])
        for t in res["tables"]: print("TABLE", t["title"], "ERR", t["error"], "WARN", t["warnings"])
        for f in res["figs"]:
            if f.get("error") or f["n"] == 0: print("FIG", f)
        print("\n".join(errs) or "aucune erreur JS"); await b.close()
asyncio.run(main())
