// Jeux de survie : résultats de l'application (KM, log-rank, Cox Efron, cox.zph, concordance) écrits en JSON pour comparaison avec R (survival)
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 777; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const cases = [];
for (const [n, k, ties, cens] of [[20, 2, false, 0.2], [60, 3, true, 0.3], [150, 2, true, 0.5], [400, 3, false, 0.25], [1000, 2, true, 0.4], [35, 2, true, 0.0]]) {
  const t = [], d = [], g = [], x1 = [], x2 = [], x3 = [];
  for (let i = 0; i < n; i++) { const gi = Math.floor(rnd() * k); const a = nrm(), b = rnd() < 0.4 ? 1 : 0, c = Math.floor(rnd() * 3);
    const lp = 0.5 * gi + 0.4 * a + 0.6 * b + (c === 2 ? 0.5 : 0); const T = -Math.log(rnd()) / (0.05 * Math.exp(lp)) * (1 + (gi === 1 ? 0.5 * rnd() : 0)); const C = rnd() < cens ? rnd() * 40 : 1e9;
    let tt = Math.min(T, C, 60); const dd = T <= Math.min(C, 60) ? 1 : 0; if (ties) tt = Math.max(1, Math.round(tt)); t.push(tt); d.push(dd); g.push("G" + gi); x1.push(a); x2.push(b); x3.push(c); }
  const f = M.km(t, d); const fg = ["G0", "G1", "G2"].slice(0, k).map(l => { const ii = t.map((_, i) => i).filter(i => g[i] === l); return M.km(ii.map(i => t[i]), ii.map(i => d[i])); });
  const X = [x1, x2, x3.map(v => +(v === 1)), x3.map(v => +(v === 2))]; const c = M.cox(t, d, X, ["x1", "x2", "x3b", "x3c"]);
  const z = M.coxZph(c, [{ name: "x1", cols: [0] }, { name: "x2", cols: [1] }, { name: "x3", cols: [2, 3] }]);
  const at = [5, 10, 20].map(tt => M.survAt(f, tt));
  cases.push({ n, k, t, d, g, x1, x2, x3, km: { surv: f.surv, lower: f.lower, upper: f.upper, time: f.time, nrisk: f.nrisk, median: f.median }, kmg: fg.map(h => h.median), at,
    lr: M.logrank(t, d, g), cox: { b: c.coefs.map(q => q.b), se: c.coefs.map(q => q.se), LR: c.LR, score: c.score, wald: c.wald, C: c.concordance.C }, zph: z });
}
require("fs").writeFileSync(path.join(__dirname, "surv_app.json"), JSON.stringify(cases));
console.log("cas :", cases.length);
