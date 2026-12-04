// Modélisation : jeu simulé (graine fixe) → résultats du moteur (ml_app.json), comparés à R (step) et Python (scikit-learn, xgboost) par ref_ml.R et ref_ml.py.
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); global.M = require("../../js/12_models.js"); const ML = require("../../js/14_ml.js"); const fs = require("fs");
const r = S.rng(77); const nrm = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const n = 400, rows = [];
for (let i = 0; i < n; i++) { const x = Array.from({ length: 7 }, () => Math.round(nrm() * 10) / 10); const g = r() < 0.4 ? "A" : r() < 0.5 ? "B" : "C";
  const lin = 0.8 * x[0] - 0.6 * x[1] + 0.4 * x[2] + 0.3 * x[0] * x[3] + (g === "B" ? 0.5 : g === "C" ? -0.4 : 0);
  const y = Math.round((2 + 1.5 * lin + 0.7 * Math.sin(2 * x[4]) + nrm()) * 100) / 100; const yb = r() < 1 / (1 + Math.exp(-(lin - 0.3))) ? 1 : 0; rows.push({ x, g, y, yb }); }
fs.writeFileSync("ml.csv", "x1,x2,x3,x4,x5,x6,x7,g,y,yb\n" + rows.map(o => [...o.x, o.g, o.y, o.yb].join(",")).join("\n"));
const X = rows.map(o => [...o.x, +(o.g === "B"), +(o.g === "C")]); const y = rows.map(o => o.y), yb = rows.map(o => o.yb);
const terms = [0, 1, 2, 3, 4, 5, 6].map(j => ({ name: "x" + (j + 1), cols: [X.map(x => x[j])] })).concat([{ name: "g", cols: [X.map(x => x[7]), X.map(x => x[8])] }]);
const out = { step: {} };
for (const fam of ["gaussian", "binomial"]) for (const crit of ["aic", "bic", "p"]) for (const dir of ["backward", "forward", "both"]) {
  const s = ML.stepwise(fam === "gaussian" ? y : yb, terms, fam, { crit, direction: dir, pEnter: 0.05, pRemove: 0.05 }); out.step[`${fam}_${crit}_${dir}`] = { sel: s.selected.map(t => terms[t].name), ic: s.fit.ic }; }
const t0 = Date.now(); const stab = ML.stepStability(yb, terms, "binomial", { crit: "aic", direction: "backward" }, 50); out.stability = { freq: stab.freq, B: stab.B, ms: Date.now() - t0 };
// pénalisés à λ fixés
const lams = [0.3, 0.1, 0.03, 0.01, 0.001]; out.enet = {};
for (const fam of ["gaussian", "binomial"]) for (const a of [1, 0.5, 0]) { const P = ML.enetPath(fam === "gaussian" ? y : yb, X, fam, a, lams); out.enet[`${fam}_${a}`] = P.map(f => ({ lambda: f.lambda, bStd: f.bStd, b0Std: f.b0Std, beta: f.beta, intercept: f.intercept })); }
const fo = ML.folds(yb, 5, 99, true); out.folds = Array.from(fo);
const cvg = ML.enetCV(y, X, "gaussian", 1, { folds: Array.from(ML.folds(y, 5, 98, false)), k: 5, lambdas: lams }); out.cvGauss = { cvm: cvg.cvm, folds: Array.from(cvg.folds), iMin: cvg.iMin, i1se: cvg.i1se };
const cvb = ML.enetCV(yb, X, "binomial", 0.5, { folds: Array.from(fo), k: 5, lambdas: lams }); out.cvBin = { cvm: cvb.cvm, iMin: cvb.iMin, i1se: cvb.i1se };
// Firth (petit échantillon avec quasi-séparation)
const fx = rows.slice(0, 40).map(o => [1, o.x[0], o.x[1], +(o.g === "B")]); const fy = rows.slice(0, 40).map(o => o.yb); fy[0] = 1; const F = ML.firth(fy, fx); out.firth = { X: fx, y: fy, coefs: F.coefs, l: F.l };
// RFECV
const std = ML.standardize(X).Z; out.Xstd = std;
const rg = ML.rfecv(y, std, "gaussian", { folds: Array.from(cvg.folds), k: 5 }); const rb = ML.rfecv(yb, std, "binomial", { folds: Array.from(fo), k: 5 }); out.rfe = { gauss: { n: rg.nSelected, sel: rg.selected, mean: rg.cvMean }, bin: { n: rb.nSelected, sel: rb.selected, mean: rb.cvMean } };
// boosting (comparé à xgboost exact)
out.gb = {}; for (const fam of ["gaussian", "binomial"]) { const yy = fam === "gaussian" ? y : yb; const ybar = yy.reduce((a, b) => a + b, 0) / n; let t = Date.now();
  const m = ML.gbFit(yy, X, fam, { nTrees: 50, eta: 0.3, maxDepth: 3, lambda: 1, minChildWeight: 1, baseScore: fam === "binomial" ? Math.log(ybar / (1 - ybar)) : ybar }); out.gb[fam] = { fitted: m.fitted, ybar, importance: m.importance, ms: Date.now() - t };
  const cv = ML.cvPredict(yy, X, fam, "gb", { folds: fam === "binomial" ? fo : cvg.folds, k: 5, nTrees: 100, eta: 0.1, maxDepth: 3 }); out.gb[fam].cv = fam === "binomial" ? ML.binMetrics(yy, cv.oof) : ML.regMetrics(yy, cv.oof); }
// forêts (comparées à scikit-learn : performance hors sac et importance)
out.rf = {}; for (const fam of ["gaussian", "binomial"]) { const yy = fam === "gaussian" ? y : yb; let t = Date.now(); const m = ML.rfFit(yy, X, fam, { nTrees: 500, minLeaf: fam === "binomial" ? 1 : 5 });
  const ok = m.oob.map((v, i) => Number.isFinite(v) ? i : -1).filter(i => i >= 0); out.rf[fam] = { oob: fam === "binomial" ? ML.auc(ok.map(i => yy[i]), ok.map(i => m.oob[i])) : ML.regMetrics(ok.map(i => yy[i]), ok.map(i => m.oob[i])).r2, mdi: m.importance, perm: ML.rfPermImportance(m, yy, X), ms: Date.now() - t }; }
fs.writeFileSync("ml_app.json", JSON.stringify(out)); console.log("ok", out.stability.ms, out.gb.gaussian.ms, out.rf.binomial.ms, JSON.stringify(out.rfe), JSON.stringify(out.firth.coefs.map(c => [c.b, c.p, c.lo, c.hi])));
