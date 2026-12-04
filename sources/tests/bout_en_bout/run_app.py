import asyncio, json, base64, sys
from playwright.async_api import async_playwright
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
SPECS = r"""
const sp = (type, o) => ({ ...defaultSpec(type), ...o, opts: { ...defaultSpec(type).opts, ...(o.opts || {}) } });
const fg = (ft, o) => ({ ...defaultFig(ft), ...o, opts: { ...defaultFig(ft).opts, ...(o.opts || {}) } });
const S1 = [
 sp("desc", { title: "T1 desc groupe", vars: ["Age","Sexe","Poids","Lactate","Choc_septique","Duree_sejour_j","Date_chirurgie","Score_gravite"], group: "Groupe", opts: { smd: true } }),
 sp("desc", { title: "T2 desc sans groupe", vars: ["Age","Sexe","Lactate"] }),
 sp("compare", { title: "T3 compare", vars: ["Age","Lactate","Duree_sejour_j","Poids"], group: "Groupe" }),
 sp("contingency", { title: "T4 contingence", vars: ["Choc_septique"], group: "Groupe" }),
 sp("props", { title: "T5 props", vars: ["Choc_septique","Adequation","Sexe"], group: "Groupe" }),
 sp("freq", { title: "T6 freq", level: "Microbiologie", vars: ["Germe"], group: "Resistance", opts: { top: 3 } }),
 sp("missing", { title: "T7 manquants", vars: ["Poids","Taille","Lactate","Score_gravite"], group: "Groupe" }),
 sp("corr", { title: "T8 corr", vars: ["Age","Poids","Lactate"], opts: { method: "spearman" } }),
 sp("logit", { title: "T9 logit", group: "Deces_J28", vars: ["Age","Choc_septique","Adequation","Lactate"] }),
 sp("logit", { title: "T9b logit evt non Oui", group: "Groupe", vars: ["Lactate","Sexe"] }),
 sp("concord", { title: "T10 concord cont", vars: ["Age"], group: "Age_source", opts: { tol: 1 } }),
 sp("concord", { title: "T11 concord cat", vars: ["Choc_septique"], group: "Noradrenaline" }),
 sp("long", { title: "L1 large 3 temps", vars: ["Lactate","Lactate_J1","Lactate_J3"], opts: { format: "wide", label: "Lactate" } }),
 sp("long", { title: "L2 large 2 temps", vars: ["Lactate","Lactate_J1"], opts: { format: "wide", label: "Lactate" } }),
 sp("long", { title: "L3 large groupe (mixte)", vars: ["Lactate","Lactate_J1","Lactate_J3"], group: "Groupe", opts: { format: "wide", label: "Lactate" } }),
 sp("long", { title: "L4 long SOFA", level: "Suivi", time: "Jour", vars: ["SOFA"], opts: { format: "long" } }),
 sp("long", { title: "L5 long SOFA groupe", level: "Suivi", time: "Jour", vars: ["SOFA"], group: "Recueil:Groupe", opts: { format: "long" } }),
 sp("long", { title: "L6 long binaire", level: "Suivi", time: "Jour", vars: ["Ventilation"], opts: { format: "long" } }),
 sp("long", { title: "L7 long binaire groupe", level: "Suivi", time: "Jour", vars: ["Ventilation"], group: "Recueil:Adequation", opts: { format: "long" } }),
 sp("long", { title: "L8 pente", level: "Suivi", time: "Jour", vars: ["SOFA"], group: "Recueil:Adequation", opts: { format: "long", method: "lmm_slope" } }),
 sp("long", { title: "L9 rm force", level: "Suivi", time: "Jour", vars: ["SOFA"], opts: { format: "long", method: "rm_anova" } }),
 sp("long", { title: "L10 2 temps binaire", level: "Suivi", time: "Jour", vars: ["Ventilation"], filters: [{ v: "Jour", op: "parmi", val: "0|1" }], opts: { format: "long" } }),
 sp("desc", { title: "T12 filtre virgule", vars: ["Age"], filters: [{ v: "Lactate", op: "≥", val: "2,5" }] }),
];
const F1 = [ fg("hist", { title: "F1 hist", x: "Age", group: "Groupe" }), fg("dist", { title: "F2 dist", x: "Lactate", group: "Groupe" }), fg("dist", { title: "F3 box", x: "Lactate", group: "Groupe", opts: { plot: "box" } }),
 fg("bar", { title: "F4 bar", x: "Sexe", group: "Groupe" }), fg("pie", { title: "F5 pie", x: "Groupe" }), fg("radar", { title: "F6 radar cat", vars: ["Choc_septique","Adequation","Deces_J28"], group: "Groupe" }),
 fg("radar", { title: "F7 radar cont", vars: ["Age","Poids","Lactate"], group: "Groupe" }), fg("scatter", { title: "F8 scatter", x: "Age", y: "Lactate" }), fg("ba", { title: "F9 ba", x: "Age", y: "Age_source" }),
 fg("forest", { title: "F10 forest", group: "Groupe", vars: ["Lactate","Sexe"] }), fg("missmap", { title: "F11 missmap" }), fg("heatmap", { title: "F12 heat", x: "Groupe", group: "Choc_septique" }),
 fg("traj", { title: "F13 traj large", vars: ["Lactate","Lactate_J1","Lactate_J3"], group: "Groupe", opts: { format: "wide" } }), fg("traj", { title: "F14 traj long", level: "Suivi", x: "Jour", y: "SOFA", group: "Recueil:Adequation", opts: { format: "long" } }),
 fg("traj", { title: "F15 traj binaire", level: "Suivi", x: "Jour", y: "Ventilation", opts: { format: "long" } }), fg("upset", { title: "F16 upset", vars: ["Choc_septique","Adequation","Deces_J28"] }), fg("alluvial", { title: "F17 alluvial", vars: ["Groupe","Choc_septique","Deces_J28"] }) ];
"""
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if _os.environ.get("BROWSER") == "firefox" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e))); pg.on("console", lambda m: m.type == "error" and errs.append("CONSOLE " + m.text))
        await pg.goto(APP); await pg.wait_for_timeout(300)
        await pg.click("#pj-demo"); await pg.wait_for_timeout(400)
        res = await pg.evaluate(SPECS + r"""
          (() => { const out = { tables: [], figs: [] };
            for (const s of S1) { const R = runAnalysis(s); out.tables.push({ title: s.title, error: R.error || null, cols: R.cols, rows: R.rows.map(r => r.c), notes: R.notes, warnings: R.warnings, tests: R.tests || null, tags: [...(R.tags || [])], checks: R.checks ? R.checks.rows : null }); }
            for (const f of F1) { try { const F = buildFigure(f); out.figs.push({ title: f.title, n: F.traces.length, notes: F.notes }); } catch (e) { out.figs.push({ title: f.title, error: String(e) }); } }
            P.items = [...S1, ...F1].map(x => ({ ...x, id: uid("x") }));
            out.R = scriptFor(P.items, "R"); out.py = scriptFor(P.items, "py");
            const wb = buildWorkbook(); out.xlsx = XLSX.write(wb, { bookType: "xlsx", type: "base64", compression: true }); out.name = slug(P.name);
            out.methods = methodsText(P.items); return out; })()""")
        open("app.json", "w").write(json.dumps({k: v for k, v in res.items() if k not in ("xlsx",)}, ensure_ascii=False, indent=1))
        open(res["name"] + "_complet.xlsx", "wb").write(base64.b64decode(res["xlsx"])); open("all.R", "w").write(res["R"]); open("all.py", "w").write(res["py"])
        for t in res["tables"]:
            if t["error"] or t["warnings"]: print("TABLE", t["title"], "ERR", t["error"], "WARN", t["warnings"])
        for f in res["figs"]:
            if f.get("error") or f["n"] == 0: print("FIG", f)
        print("\n".join(errs) or "aucune erreur JS"); await b.close()
asyncio.run(main())
