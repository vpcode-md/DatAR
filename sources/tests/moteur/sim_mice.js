// Imputation multiple : simulation (données MAR) — l'estimation après imputation doit être proche de celle sur données complètes,
// et la couverture des IC à 95 % proche de 95 % (sur 200 répétitions).
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const truth = [-0.5, 0.8, 0.6, -0.4]; let cover = [0, 0, 0], ccCover = [0, 0, 0], bias = [0, 0, 0], ccBias = [0, 0, 0]; const R = Number(process.argv[2] || 200);
for (let rep = 0; rep < R; rep++) {
  const n = 400; const x1 = [], x2 = [], x3 = [], y = [];
  for (let i = 0; i < n; i++) { const a = nrm(), b = 0.5 * a + nrm(); const c = rnd() < 1 / (1 + Math.exp(-0.5 * a)) ? 1 : 0; const lp = truth[0] + truth[1] * a + truth[2] * b + truth[3] * c; const yy = rnd() < 1 / (1 + Math.exp(-lp)) ? 1 : 0; x1.push(a); x2.push(b); x3.push(c); y.push(yy); }
  /* données manquantes MAR : x2 manque plus souvent quand y = 1 ou x1 élevé ; x3 manque selon x1 */
  const x2m = x2.map((v, i) => rnd() < 1 / (1 + Math.exp(-(-1.2 + 0.8 * y[i] + 0.5 * x1[i]))) ? NaN : v), x3m = x3.map((v, i) => rnd() < 1 / (1 + Math.exp(-(-1.5 + 0.6 * x1[i]))) ? NaN : v);
  const imp = M.mice([{ x: y, type: "bin" }, { x: x1, type: "cont" }, { x: x2m, type: "cont" }, { x: x3m, type: "bin" }], { m: 10, maxit: 8, seed: 1000 + rep });
  const est = [], vr = []; imp.forEach(d => { const X = d[0].map((_, i) => [1, d[1][i], d[2][i], d[3][i]]); const f = M.glmFit(d[0], X, "binomial"); est.push(f.beta.slice(1)); vr.push(f.covU.slice(1).map((r, j) => r[j + 1])); });
  const pool = M.rubin(est, vr, n - 4);
  const cc = x1.map((_, i) => i).filter(i => isFinite(x2m[i]) && isFinite(x3m[i])); const fc = M.glmFit(cc.map(i => y[i]), cc.map(i => [1, x1[i], x2m[i], x3m[i]]), "binomial"); const se = fc.covU.map((r, j) => Math.sqrt(r[j]));
  for (let j = 0; j < 3; j++) { const t = truth[j + 1]; if (pool[j].lo <= t && t <= pool[j].hi) cover[j]++; bias[j] += (pool[j].b - t) / R; const lo = fc.beta[j + 1] - 1.96 * se[j + 1], hi = fc.beta[j + 1] + 1.96 * se[j + 1]; if (lo <= t && t <= hi) ccCover[j]++; ccBias[j] += (fc.beta[j + 1] - t) / R; }
}
console.log("biais IM :", bias.map(v => v.toFixed(3)).join(" "), "| couverture IM :", cover.map(v => (100 * v / R).toFixed(0) + " %").join(" "));
console.log("biais cas complets :", ccBias.map(v => v.toFixed(3)).join(" "), "| couverture :", ccCover.map(v => (100 * v / R).toFixed(0) + " %").join(" "));
