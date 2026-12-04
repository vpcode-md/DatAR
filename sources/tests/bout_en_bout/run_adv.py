# Analyses avancées (sélection, modèles prédictifs, clusters, manquants, sous-groupes, win ratio) : résultats de l'application,
# scripts R et Python générés, classeur complet. Exécuter ensuite adv.R et adv.py dans ce dossier et comparer à app_adv.json.
import asyncio, json, base64, sys
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
SPECS = r"""
const sp = (type, o) => ({ ...defaultSpec(type), ...o, opts: { ...defaultSpec(type).opts, ...(o.opts || {}) } });
const fg = (ft, o) => ({ ...defaultFig(ft), ...o, opts: { ...defaultFig(ft).opts, ...(o.opts || {}) } });
const V7 = ["Age", "Sexe", "Groupe", "Lactate", "Poids", "Choc_septique", "Lactate_J1"];
const S2 = [
 sp("select", { title: "A1 pas a pas AIC descendant", outcome: "Deces_J28", vars: V7, opts: { method: "step" } }),
 sp("select", { title: "A2 pas a pas p mixte lineaire", outcome: "Lactate_J3", vars: V7, opts: { method: "step", crit: "p", direction: "both" } }),
 sp("select", { title: "A3 lasso", outcome: "Deces_J28", vars: V7, opts: { method: "lasso" } }),
 sp("select", { title: "A4 elastic net lineaire", outcome: "Lactate_J3", vars: V7, opts: { method: "enet", lrule: "min" } }),
 sp("select", { title: "A5 RFE", outcome: "Lactate_J3", vars: ["Age", "Sexe", "Groupe", "Lactate", "Poids", "Choc_septique"], opts: { method: "rfe" } }),
 sp("predict", { title: "B1 logistique", outcome: "Deces_J28", vars: ["Age", "Groupe", "Lactate", "Choc_septique"], opts: { model: "glm" } }),
 sp("predict", { title: "B2 Firth", outcome: "Deces_J28", vars: ["Age", "Groupe", "Lactate", "Choc_septique"], opts: { model: "firth" } }),
 sp("predict", { title: "B3 ridge lineaire", outcome: "Lactate_J3", vars: ["Age", "Groupe", "Lactate", "Choc_septique", "Poids"], opts: { model: "ridge" } }),
 sp("predict", { title: "B4 elastic net", outcome: "Deces_J28", vars: ["Age", "Groupe", "Lactate", "Choc_septique", "Poids"], opts: { model: "enet" } }),
 sp("predict", { title: "B5 foret", outcome: "Deces_J28", vars: ["Age", "Groupe", "Lactate", "Choc_septique", "Poids"], opts: { model: "rf" } }),
 sp("predict", { title: "B6 boosting", outcome: "Lactate_J3", vars: ["Age", "Groupe", "Lactate", "Choc_septique", "Poids"], opts: { model: "gb" } }),
 sp("cluster", { title: "K1 clusters numeriques", vars: ["Age", "Lactate", "Poids", "Score_gravite"], opts: { methods: ["kmeans", "hclust", "gmm", "pam", "dbscan"], k: 3, proj: "pca" } }),
 sp("cluster", { title: "K2 clusters mixtes", vars: ["Age", "Lactate", "Sexe", "Groupe"], opts: { methods: ["pam", "kmeans"], k: 3, proj: "both" } }),
 sp("impute", { title: "I1 manquants", vars: ["Age", "Lactate", "Lactate_J1", "Lactate_J3", "Poids", "Groupe", "Choc_septique", "Sexe"] }),
 sp("subgroup", { title: "Q1 sous-groupes logistique", outcome: "Deces_J28", group: "Groupe", vars: ["Sexe", "Age", "Choc_septique"] }),
 sp("subgroup", { title: "Q2 sous-groupes Cox", group: "Groupe", vars: ["Sexe", "Choc_septique"], time: "Suivi_j", opts: { kind: "surv", status: "Deces_J90" } }),
 sp("subgroup", { title: "Q3 sous-groupes lineaire", outcome: "Lactate_J3", group: "Groupe", vars: ["Sexe"] }),
 sp("winratio", { title: "W1 win ratio", group: "Groupe", opts: { comps: [{ kind: "tte", v: "Deces_J90", t: "Suivi_j" }, { kind: "bin", v: "Choc_septique" }, { kind: "num", v: "Lactate_J3", hb: false, margin: 0.5 }] } }),
];
const F2 = [ fg("antab", { title: "F1 forest sous-groupes", an: S2[14], opts: { plot: 0 } }) ];
"""
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e))); pg.on("console", lambda m: m.type == "error" and errs.append("CONSOLE " + m.text))
        await pg.goto(APP); await pg.wait_for_timeout(300)
        await pg.click("#pj-demo"); await pg.wait_for_timeout(400)
        res = await pg.evaluate(SPECS + r"""
          (() => { const out = { tables: [], figs: [] };
            for (const s of S2) { const R = runAnalysis(s); out.tables.push({ title: s.title, error: R.error || null, cols: R.cols, rows: R.rows.map(r => r.c), notes: R.notes, warnings: R.warnings, checks: R.checks ? R.checks.rows : null, extra: R.extra || null, tags: [...(R.tags || [])] }); }
            for (const f of F2) { try { const F = buildFigure(f); out.figs.push({ title: f.title, n: F.traces.length, notes: F.notes }); } catch (e) { out.figs.push({ title: f.title, error: String(e) }); } }
            P.items = [...S2, ...F2].map(x => ({ ...x, id: uid("x") }));
            out.R = scriptFor(P.items, "R"); out.py = scriptFor(P.items, "py");
            const wb = buildWorkbook(); out.xlsx = XLSX.write(wb, { bookType: "xlsx", type: "base64", compression: true }); out.name = slug(P.name);
            out.methods = methodsText(P.items); out.results = resultsText(P.items); return out; })()""")
        open("app_adv.json", "w").write(json.dumps({k: v for k, v in res.items() if k not in ("xlsx",)}, ensure_ascii=False, indent=1))
        open(res["name"] + "_complet.xlsx", "wb").write(base64.b64decode(res["xlsx"])); open("adv.R", "w").write(res["R"]); open("adv.py", "w").write(res["py"])
        for t in res["tables"]: print("TABLE", t["title"], "ERR", t["error"], "WARN", t["warnings"])
        for f in res["figs"]:
            if f.get("error") or f["n"] == 0: print("FIG", f)
        print("\n".join(errs) or "aucune erreur JS"); await b.close()
asyncio.run(main())
