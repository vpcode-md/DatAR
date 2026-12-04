// Données longitudinales simulées + ajustements du moteur (modèle mixte pente aléatoire, GEE, GLMM) ; comparés à nlme, statsmodels et une référence R par intégration numérique.
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); const M = require("../../js/12_models.js"); const fs = require("fs");
const r = S.rng(424242); const nrm = () => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const rows = []; for (let i = 0; i < 120; i++) { const g = i % 2, age = Math.round(40 + 30 * r()), u0 = 1.2 * nrm(), u1 = 0.35 * nrm(); const nt = 3 + Math.floor(r() * 4);
  for (let k = 0; k < nt; k++) { const t = k * 1.5 + (r() < 0.3 ? 0.5 : 0); const y = 10 + 0.8 * g + 0.05 * age - 0.6 * t + 0.4 * g * t + u0 + u1 * t + nrm();
    const eta = -1 + 0.7 * g + 0.02 * (age - 55) - 0.25 * t + u0; const yb = r() < 1 / (1 + Math.exp(-eta)) ? 1 : 0; const lam = Math.exp(0.3 + 0.4 * g - 0.1 * t + 0.6 * u0 / 1.2); let c = 0, L = Math.exp(-lam), pp = 1; do { c++; pp *= r(); } while (pp > L); c--;
    rows.push({ id: "S" + i, g, age, t, y: Math.round(y * 100) / 100, yb, yc: c }); } }
fs.writeFileSync("long.csv", "id,g,age,t,y,yb,yc\n" + rows.map(o => [o.id, o.g, o.age, o.t, o.y, o.yb, o.yc].join(",")).join("\n"));
const id = rows.map(o => o.id); const X = rows.map(o => [1, o.g, o.age, o.t, o.g * o.t]); const Xb = rows.map(o => [1, o.g, o.age, o.t]);
const out = {};
let t0 = Date.now(); const f1 = M.lmmREML(rows.map(o => o.y), X, rows.map(o => [1, o.t]), id); out.lmm_rs = { beta: f1.beta, se: f1.cov.map((r2, i) => Math.sqrt(r2[i])), sigma: Math.sqrt(f1.sigma2), sd0: Math.sqrt(f1.G[0][0]), sd1: Math.sqrt(f1.G[1][1]), cor: f1.G[0][1] / Math.sqrt(f1.G[0][0] * f1.G[1][1]), ll: f1.llREML, ms: Date.now() - t0 };
const f0 = M.lmmREML(rows.map(o => o.y), X, rows.map(o => [1]), id); out.lmm_ri = { beta: f0.beta, se: f0.cov.map((r2, i) => Math.sqrt(r2[i])), sigma: Math.sqrt(f0.sigma2), sd0: Math.sqrt(f0.G[0][0]), ll: f0.llREML };
for (const [fam, yy] of [["gaussian", "y"], ["binomial", "yb"], ["poisson", "yc"]]) for (const cs of ["independence", "exchangeable"]) { const f = M.gee(rows.map(o => o[yy]), fam === "gaussian" ? X : Xb, id, fam, cs); out[`gee_${fam}_${cs}`] = { beta: f.beta, se: f.cov.map((r2, i) => Math.sqrt(r2[i])), naive: f.naive.map((r2, i) => Math.sqrt(r2[i])), alpha: f.alpha, phi: f.phi }; }
for (const [fam, yy] of [["binomial", "yb"], ["poisson", "yc"]]) { t0 = Date.now(); const f = M.glmmAGQ(rows.map(o => o[yy]), Xb, id, fam, { nAGQ: 15 }); out[`glmm_${fam}`] = { beta: f.beta, se: f.cov.map((r2, i) => Math.sqrt(r2[i])), sigma: f.sigma, ll: f.ll, it: f.iterations, ms: Date.now() - t0 }; }
fs.writeFileSync("long_app.json", JSON.stringify(out, null, 1)); console.log(JSON.stringify(out).slice(0, 400));
