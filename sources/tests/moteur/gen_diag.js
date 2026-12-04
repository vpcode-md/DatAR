// Diagnostics des modèles : levier, résidus standardisés, distance de Cook (linéaire, logistique, Poisson, binomiale négative),
// Breusch-Pagan studentisé, erreurs types HC3 → diag_app.json, comparés à statsmodels par ref_diag.py.
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); global.M = require("../../js/12_models.js"); const fs = require("fs");
const r = S.rng(29); const nrm = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const n = 240, X = [], yc = [], yb = [], yp = [], yn = [];
for (let i = 0; i < n; i++) { const x1 = nrm(), x2 = r() < 0.45 ? 1 : 0, x3 = 40 + 15 * r(); X.push([1, x1, x2, x3]);
  yc.push(2 + 0.8 * x1 - 1.1 * x2 + 0.05 * x3 + nrm() * (0.6 + 0.9 * Math.abs(x1)));   /* hétéroscédastique */
  const lp = -1 + 0.9 * x1 + 0.7 * x2; yb.push(r() < 1 / (1 + Math.exp(-lp)) ? 1 : 0);
  const mu = Math.exp(0.3 + 0.4 * x1 + 0.5 * x2); let k = 0, L = Math.exp(-mu), pp = 1; do { k++; pp *= r(); } while (pp > L); yp.push(k - 1);
  const g = -Math.log(r() * r()) / 2 * mu; let k2 = 0, L2 = Math.exp(-g), p2 = 1; do { k2++; p2 *= r(); } while (p2 > L2); yn.push(k2 - 1); }
yc[7] += 9; X[11][1] = 4.5;   /* une valeur aberrante et un point à fort levier */
const out = { X, yc, yb, yp, yn };
const lin = M.glmFit(yc, X, "gaussian"); const Ilin = M.influence(X, yc, lin.mu, "gaussian");
out.lin = { beta: lin.beta, hat: Ilin.hat, rstd: Ilin.rstd, cook: Ilin.cook, bp: M.bpTest(X, yc.map((v, i) => v - lin.mu[i])), hc3: M.hc3(X, yc, lin.beta, Ilin.hat).coefs.map(c => c.se) };
const lo = M.glmFit(yb, X, "binomial"); const Ilo = M.influence(X, yb, lo.mu, "binomial"); out.logit = { hat: Ilo.hat, rstd: Ilo.rstd, cook: Ilo.cook };
const po = M.glmFit(yp, X, "poisson"); const Ipo = M.influence(X, yp, po.mu, "poisson"); out.pois = { hat: Ipo.hat, rstd: Ipo.rstd, cook: Ipo.cook };
const nb = M.negbin(yn, X); const Inb = M.influence(X, yn, nb.mu, "negbin", { theta: nb.theta }); out.nb = { theta: nb.theta, hat: Inb.hat, rstd: Inb.rstd, cook: Inb.cook };
fs.writeFileSync("diag_app.json", JSON.stringify(out)); console.log("diag_app.json écrit (", n, "observations )");
