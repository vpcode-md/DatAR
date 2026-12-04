// ROC : AUC, DeLong (variance, comparaison appariée), Youden, Clopper-Pearson → JSON pour comparaison avec Python
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 4242; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const cases = [];
for (const [n, prev, ties, sh] of [[40, 0.3, false, 1], [200, 0.2, true, 0.8], [1500, 0.1, false, 0.5], [90, 0.5, true, -0.7]]) {
  const y = [], a = [], b = []; for (let i = 0; i < n; i++) { const d = rnd() < prev ? 1 : 0; y.push(d); let u = nrm() + sh * d, w = 0.6 * u + 0.8 * nrm() + 0.3 * d; if (ties) { u = Math.round(u * 2) / 2; w = Math.round(w); } a.push(u); b.push(w); }
  const r = M.roc(a, y); const t = M.rocTest(a, b, y); cases.push({ y, a, b, auc: r.auc, se: r.se, dir: r.dir, best: r.best ? { t: r.best.t, se: r.best.se, sp: r.best.sp } : null, sel: r.sel, test: t });
}
const cp = [[0, 10], [3, 10], [10, 10], [47, 120], [1, 1000]].map(([k, n]) => ({ k, n, ci: M.clopper(k, n) }));
require("fs").writeFileSync(path.join(__dirname, "roc_app.json"), JSON.stringify({ cases, cp }));
console.log("ok");
