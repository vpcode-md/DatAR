// Outils prédictifs : TreeSHAP (boosting et forêt), courbe de décision, score à points, dépendance partielle → predtools_app.json, comparés à ref_predtools.py.
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); global.M = require("../../js/12_models.js"); const ML = require("../../js/14_ml.js"); const PT = require("../../js/18_predtools.js"); const fs = require("fs");
const r = S.rng(11); const nrm = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const n = 400, X = [], yb = [], yc = []; const pool = Array.from({ length: 60 }, nrm), pool2 = Array.from({ length: 60 }, nrm), pool3 = Array.from({ length: 12 }, nrm), pool4 = Array.from({ length: 21 }, () => 40 + 20 * r()); /* valeurs répétées hors réseau régulier : pas de valeur au milieu de deux autres */
for (let i = 0; i < n; i++) { const x = [pool[Math.floor(r() * 60)], pool2[Math.floor(r() * 60)], pool3[Math.floor(r() * 12)], r() < 0.4 ? 1 : 0, pool4[Math.floor(r() * 21)]]; /* ≤ 256 valeurs distinctes : coupures exactes, comme xgboost */ X.push(x); const e = -0.5 + 0.8 * x[0] - 0.5 * x[1] + 0.6 * x[3] + 0.03 * (x[4] - 50); yb.push(r() < 1 / (1 + Math.exp(-e)) ? 1 : 0); yc.push(e + nrm()); }
const out = { X, yb, yc }; let ok = true; const chk = (nm, e, tol) => { const g = e <= tol; ok = ok && g; console.log(`${nm.padEnd(52)} écart max ${e.toExponential(1)} ${g ? "OK" : "*** ÉCART ***"}`); };
// boosting : SHAP en marge ; somme + base = marge prédite
for (const [fam, y] of [["binomial", yb], ["gaussian", yc]]) { const m = ML.gbFit(y, X, fam, { nTrees: 30, eta: 0.3, maxDepth: 3, lambda: 1, minChildWeight: 1 }); const S1 = PT.shapTrees(m, "gb", X);
  const marg = X.map(x => m.trees.reduce((a, t) => a + ML.predictTree(t, x), m.base)); chk(`Boosting ${fam} : Σ SHAP + base = marge`, Math.max(...S1.vals.map((v, i) => Math.abs(v.reduce((a, b) => a + b, S1.base) - marg[i]))), 1e-10);
  out["gb_" + fam] = { ybar: y.reduce((a, b) => a + b, 0) / n, shap: S1.vals, base: S1.base }; }
// forêt : arbres exportés pour une énumération exacte en Python
const rf = ML.rfFit(yb, X, "binomial", { nTrees: 15, mtry: 2, minLeaf: 5, maxDepth: 5 }); const S2 = PT.shapTrees(rf, "rf", X.slice(0, 40));
const pr = ML.rfPredict(rf, X.slice(0, 40)); chk("Forêt : Σ SHAP + base = probabilité prédite", Math.max(...S2.vals.map((v, i) => Math.abs(v.reduce((a, b) => a + b, S2.base) - pr[i]))), 1e-12);
const strip = t => t.f === undefined ? { v: t.v, c: t.c } : { f: t.f, thr: t.thr, dl: !!t.dl, c: t.c, l: strip(t.l), r: strip(t.r) };
out.rf = { trees: rf.trees.map(strip), shap: S2.vals, base: S2.base };
// modèle linéaire : SHAP exact et dépendance partielle de pente β
const f = M.glmFit(yc, X.map(x => [1, ...x]), "gaussian"); const mu = X[0].map((_, j) => X.reduce((a, x) => a + x[j], 0) / n); const SL = PT.shapLinear(f.beta[0], f.beta.slice(1), X, mu);
const pd = PT.pdp(Z => Z.map(x => f.beta[0] + x.reduce((a, v, j) => a + f.beta[j + 1] * v, 0)), X, 0); const sl = (pd.y[pd.y.length - 1] - pd.y[0]) / (pd.grid[pd.grid.length - 1] - pd.grid[0]);
chk("Linéaire : Σ SHAP + base = prédiction", Math.max(...SL.vals.map((v, i) => Math.abs(v.reduce((a, b) => a + b, SL.base) - (f.beta[0] + X[i].reduce((a, x, j) => a + f.beta[j + 1] * x, 0))))), 1e-10);
chk("Dépendance partielle d'un modèle linéaire : pente = β", Math.abs(sl - f.beta[1]), 1e-10);
// courbe de décision et score à points (régression logistique)
const fl = M.glmFit(yb, X.map(x => [1, ...x]), "binomial"); const p = X.map(x => 1 / (1 + Math.exp(-(fl.beta[0] + x.reduce((a, v, j) => a + fl.beta[j + 1] * v, 0)))));
const th = Array.from({ length: 99 }, (_, k) => (k + 1) / 100); out.dca = { p, curve: PT.decisionCurve(yb, p, th) };
const P = PT.pointsScore(fl.beta[0], [{ name: "x1", type: "cont", beta: fl.beta[1], x: X.map(x => x[0]) }, { name: "x2", type: "cont", beta: fl.beta[2], x: X.map(x => x[1]) }, { name: "x4", type: "cat", levels: ["0", "1"], betas: [0, fl.beta[4]] }, { name: "x5", type: "cont", beta: fl.beta[5], x: X.map(x => x[4]) }]);
out.points = { beta: fl.beta, B: P.B, lp0: P.lp0, terms: P.terms.map(t => ({ name: t.name, type: t.type, cuts: t.cuts, cats: t.cats })), risk: P.risk, scores: X.map(x => P.scoreOf([x[0], x[1], x[3], x[4]])) };
fs.writeFileSync("predtools_app.json", JSON.stringify(out)); console.log(ok ? "TOUT OK (contrôles internes)" : "ÉCARTS");
