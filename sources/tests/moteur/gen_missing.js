// Données manquantes : jeu simulé (MCAR et MAR) → EM, test de Little, quickpred (missing_app.json), comparés à ref_missing.py (implémentation numpy indépendante).
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); global.M = require("../../js/12_models.js"); const MS = require("../../js/16_missing.js"); const fs = require("fs");
const r = S.rng(12); const nrm = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const mk = mech => { const X = []; for (let i = 0; i < 400; i++) { const a = nrm(), b = 0.6 * a + 0.8 * nrm(), c = 0.3 * a - 0.4 * b + nrm(), d = nrm(); X.push([a, b, c, d]); }
  X.forEach(x => { if (mech === "mcar") { if (r() < 0.15) x[1] = NaN; if (r() < 0.1) x[2] = NaN; } else { if (r() < 1 / (1 + Math.exp(-(-2 + 1.5 * x[0])))) x[1] = NaN; if (r() < 0.1) x[2] = NaN; } if (r() < 0.05) x[3] = NaN; }); return X; };
const out = {}; for (const m of ["mcar", "mar"]) { const X = mk(m); const L = MS.littleMCAR(X); const Q = MS.quickpred([0, 1, 2, 3].map(j => X.map(x => x[j])), { mincor: 0.1, minpuc: 0.25 });
  out[m] = { X: X.map(x => x.map(v => Number.isFinite(v) ? v : null)), mu: L.em.mu, sigma: L.em.sigma, d2: L.d2, df: L.df, p: L.p, pred: Q.pred }; }
fs.writeFileSync("missing_app.json", JSON.stringify(out)); console.log("MCAR p", out.mcar.p, "df", out.mcar.df, "| MAR p", out.mar.p, JSON.stringify(out.mar.pred));
