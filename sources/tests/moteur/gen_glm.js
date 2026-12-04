// Régressions : moindres carrés (R², F, VIF), Poisson (avec décalage), binomiale négative (θ), logistique pondérée → JSON pour R
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 31337; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const pois = l => { let L = Math.exp(-l), k = 0, p = 1; do { k++; p *= rnd(); } while (p > L); return k - 1; };
const gam = (a) => { let s = 0; for (let i = 0; i < Math.round(a * 4); i++) s += -Math.log(rnd()); return s / Math.round(a * 4) * a; };
const cases = [];
for (const n of [30, 150, 2000]) {
  const x1 = [], x2 = [], x3 = [], y = [], cnt = [], nb = [], off = [], bin = [], w = [];
  for (let i = 0; i < n; i++) { const a = nrm(), b = rnd() < 0.5 ? 1 : 0, c = 50 + 10 * nrm(); x1.push(a); x2.push(b); x3.push(c); y.push(2 + 1.5 * a - 0.8 * b + 0.05 * c + 1.3 * nrm());
    const t = 0.5 + 2 * rnd(); off.push(Math.log(t)); cnt.push(pois(t * Math.exp(0.3 + 0.4 * a + 0.5 * b)));
    const mu = Math.exp(1 + 0.5 * a - 0.3 * b); nb.push(pois(mu * gam(2) / 2)); bin.push(rnd() < 1 / (1 + Math.exp(-(-0.5 + a + b))) ? 1 : 0); w.push(0.3 + 3 * rnd()); }
  const X = x1.map((_, i) => [1, x1[i], x2[i], x3[i]]); const nm = ["(c)", "x1", "x2", "x3"];
  const o = M.ols(y, X, nm); const Xc = x1.map((_, i) => [1, x1[i], x2[i]]);
  const po = M.glmFit(cnt, Xc, "poisson", { offset: off }); const poC = M.coefTable(po, ["c", "x1", "x2"], "poisson");
  const ng = M.negbin(nb, Xc); const ngC = M.coefTable(ng, ["c", "x1", "x2"], "negbin");
  const lw = M.glmFit(bin, Xc, "binomial", { w }); const lwC = M.coefTable(lw, ["c", "x1", "x2"], "binomial");
  cases.push({ n, x1, x2, x3, y, cnt, nb, off, bin, w, ols: { b: o.coefs.map(c => c.b), se: o.coefs.map(c => c.se), lo: o.coefs.map(c => c.lo), r2: o.r2, ar2: o.ar2, F: o.F, vif: o.vif, sigma: o.sigma },
    pois: { b: poC.map(c => c.b), se: poC.map(c => c.se), dev: po.dev, ll: po.ll, pear: po.pearson }, nbin: { b: ngC.map(c => c.b), se: ngC.map(c => c.se), theta: ng.theta, thetaSE: ng.thetaSE, ll: ng.ll },
    wlog: { b: lwC.map(c => c.b), se: lwC.map(c => c.se) } });
}
require("fs").writeFileSync(path.join(__dirname, "glm_app.json"), JSON.stringify(cases)); console.log("ok");
