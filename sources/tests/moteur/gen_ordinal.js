// Régression ordinale à odds proportionnels et test de Brant → JSON (comparé à statsmodels OrderedModel)
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 4242; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const logis = () => { const u = Math.min(Math.max(rnd(), 1e-12), 1 - 1e-12); return Math.log(u / (1 - u)); };
const cases = [];
for (const [n, K, p, wtype, ncl, npo] of [[300, 4, 1, "none", 0, false], [800, 5, 3, "int", 0, false], [600, 7, 2, "real", 40, false], [1500, 4, 2, "real", 0, true], [120, 3, 1, "none", 15, false]]) {
  const X = [], y = [], w = [], cl = []; const cuts = Array.from({ length: K - 1 }, (_, k) => -1.5 + 3 * k / (K - 2 || 1));
  for (let i = 0; i < n; i++) { const x = Array.from({ length: p }, (_, j) => j === 0 ? +(rnd() < 0.45) : nrm()); const eta = 0.7 * x[0] + (p > 1 ? -0.4 * x[1] : 0) + (p > 2 ? 0.25 * x[2] : 0);
    const shift = npo ? x[0] * 0.8 * (rnd() < 0.5 ? 1 : 0) : 0; const ys = eta + logis() + shift; let k = 0; while (k < K - 1 && ys > cuts[k]) k++;
    X.push(x); y.push(k); w.push(wtype === "none" ? 1 : wtype === "int" ? 1 + Math.floor(rnd() * 3) : 0.3 + 2.5 * rnd()); cl.push(ncl ? Math.floor(rnd() * ncl) : i); }
  const f = M.ordinalLogit(y, X, wtype === "none" ? null : w, ncl ? cl : null); const b = M.brantTest(y, X, wtype === "none" ? null : w);
  cases.push({ X, y, w: wtype === "none" ? null : w, wtype, cl: ncl ? cl : null, theta: f.theta, beta: f.beta, se: f.se, seModel: f.seModel, ll: f.ll, conv: f.converged, brant: b });
}
require("fs").writeFileSync(path.join(__dirname, "ordinal_app.json"), JSON.stringify(cases)); console.log("ok");
