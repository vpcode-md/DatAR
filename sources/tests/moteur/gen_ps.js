// Score de propension : appariement (comparé à une boucle « which.min » naïve), régressions pondérées robustes → JSON
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 2718; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const cases = [];
for (const [n, ties, cal] of [[60, true, 0.2], [500, false, 0.1], [3000, true, 0.05], [200, true, 10]]) {
  const lp = [], t = [], y = [], yb = [], w = [], x = []; for (let i = 0; i < n; i++) { let a = nrm() * 1.2; if (ties) a = Math.round(a * 4) / 4; const tt = rnd() < 1 / (1 + Math.exp(-(a - 0.7))) ? 1 : 0;
    lp.push(a); t.push(tt); x.push(a); y.push(1 + 0.5 * tt + a + nrm()); yb.push(rnd() < 1 / (1 + Math.exp(-(-1 + 0.6 * tt + 0.5 * a))) ? 1 : 0); w.push(0.2 + 3 * rnd()); }
  const pairs = M.psMatch(lp, t, cal); const X = t.map((v, i) => [1, v]);
  const rl = M.robustGLM(y, X, w, "gaussian"), rb = M.robustGLM(yb, X, w, "binomial");
  const cl = []; pairs.forEach((p, k) => { cl[p[0]] = k; cl[p[1]] = k; }); const idx = pairs.flat(); const rc = M.robustGLM(idx.map(i => yb[i]), idx.map(i => X[i]), idx.map(() => 1), "binomial", idx.map(i => cl[i]));
  cases.push({ lp, t, y, yb, w, cal, pairs, lin: { b: rl.beta, se: rl.se }, bin: { b: rb.beta, se: rb.se }, clu: { b: rc.beta, se: rc.se } });
}
require("fs").writeFileSync(path.join(__dirname, "ps_app.json"), JSON.stringify(cases)); console.log("ok");
