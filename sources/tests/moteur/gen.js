// Génère des jeux de test, calcule les résultats de l'app et les écrit en JSON
global.jStat = require(require('path').join(__dirname, '../../node_modules/jstat')); const S = require(require('path').join(__dirname, '../../js/10_stats.js'));
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const norm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const R1 = x => Math.round(x * 10) / 10;
const cases = [];
// appariés continus
for (const [n, ties, zeros] of [[8, false, false], [20, false, false], [50, false, false], [51, false, false], [30, true, false], [25, false, true], [200, true, true]]) {
  const x = [], y = []; for (let i = 0; i < n; i++) { const a = 50 + 10 * norm(); let b = a + 2 + 5 * norm(); if (ties) b = R1(b); x.push(ties ? R1(a) : a); y.push(zeros && i % 5 === 0 ? (ties ? R1(a) : a) : b); }
  cases.push({ kind: "paired", n, ties, zeros, x, y, t: S.pairedT(x, y), w: S.wilcoxonSR(x, y) });
}
// McNemar
for (const [n, pb] of [[30, 0.3], [200, 0.4], [60, 0.1]]) { const x = [], y = []; for (let i = 0; i < n; i++) { const a = rnd() < 0.5 ? 1 : 0; x.push(a); y.push(rnd() < pb ? 1 - a : a); } cases.push({ kind: "mcnemar", x, y, r: S.mcnemar(x, y) }); }
// Friedman, Cochran, RM ANOVA
for (const [n, k, ties] of [[12, 3, false], [40, 4, true], [100, 5, false], [9, 3, true]]) {
  const cols = Array.from({ length: k }, () => []); for (let i = 0; i < n; i++) { const u = 10 * norm(); for (let j = 0; j < k; j++) { let v = 100 + u + 3 * j + (5 + 2 * j) * norm(); if (ties) v = Math.round(v / 4); cols[j].push(v); } }
  const bin = cols.map((c, j) => c.map(v => +(v > 100 + 2 * j)));
  cases.push({ kind: "rm", n, k, cols, bin, f: S.friedman(cols), q: S.cochranQ(bin), a: S.rmAnova(cols) });
}
// Welch ANOVA, Mann-Whitney exact
{ const g = [[], [], []]; for (let i = 0; i < 15; i++) g[0].push(10 + norm()); for (let i = 0; i < 25; i++) g[1].push(11 + 4 * norm()); for (let i = 0; i < 9; i++) g[2].push(9 + 2 * norm()); cases.push({ kind: "welch", g, r: S.welchAnova(g), a: S.anova(g), l: S.levene(g) }); }
for (const [n1, n2] of [[4, 200], [4, 30], [8, 8], [3, 5000], [9, 40]]) { const a = [], b = []; for (let i = 0; i < n1; i++) a.push(norm() + 1); for (let i = 0; i < n2; i++) b.push(norm()); cases.push({ kind: "mwu", a, b, r: S.mannWhitney(a, b) }); }
// Modèle mixte : temps (4 niveaux) × groupe (2), données manquantes ; codage somme-nulle
for (const [m, miss] of [[30, 0.0], [60, 0.2], [200, 0.15]]) {
  const rows = []; for (let i = 0; i < m; i++) { const g = i % 2, u = 4 * norm(); for (let t = 0; t < 4; t++) { if (rnd() < miss) continue; rows.push({ id: "S" + i, g, t, y: 20 + u + 1.5 * t + g * 2 + g * t * 0.8 + 3 * norm() }); } }
  const X = rows.map(r => { const tc = [0, 1, 2].map(j => r.t === j ? 1 : (r.t === 3 ? -1 : 0)); const gc = r.g === 0 ? 1 : -1; return [1, ...tc, gc, ...tc.map(v => v * gc)]; });
  const fit = S.lmm(rows.map(r => r.y), X, rows.map(r => r.id), [{ name: "temps", cols: [1, 2, 3] }, { name: "groupe", cols: [4] }, { name: "interaction", cols: [5, 6, 7] }]);
  cases.push({ kind: "lmm", rows, fit: { beta: fit.beta, sigma2: fit.sigma2, tau2: fit.tau2, tests: fit.tests, dfW: fit.dfW, dfB: fit.dfB, reml: fit.reml } });
  // pente continue
  const X2 = rows.map(r => [1, r.t, r.g, r.t * r.g]); const f2 = S.lmm(rows.map(r => r.y), X2, rows.map(r => r.id), [{ name: "t", cols: [1] }, { name: "g", cols: [2] }, { name: "txg", cols: [3] }]);
  cases.push({ kind: "lmm_slope", rows, fit: { beta: f2.beta, se: f2.coefs.map(c => c.se), sigma2: f2.sigma2, tau2: f2.tau2, tests: f2.tests } });
}
// AUC logistique vs force brute
{ const y = [], x = []; for (let i = 0; i < 300; i++) { const v = norm(); x.push(v); y.push(rnd() < 1 / (1 + Math.exp(-v)) ? 1 : 0); } const m = S.logistic(y, [x], ["x"]); cases.push({ kind: "logit", y, x, auc: m.auc, beta: m.coefs.map(c => c.b), ci: m.coefs.map(c => [c.ciLo, c.ciHi]), sep: m.separation }); }
// logistique à grande constante (faux diagnostic de séparation d'origine)
{ const y = [], x1 = [], x2 = []; for (let i = 0; i < 400; i++) { const pas = 130 + 20 * norm(), age = 60 + 10 * norm(); const eta = -17.6 + 0.1 * pas + 0.07 * age; x1.push(pas); x2.push(age); y.push(rnd() < 1 / (1 + Math.exp(-eta)) ? 1 : 0); } const m = S.logistic(y, [x1, x2], ["pas", "age"]); cases.push({ kind: "logit2", y, x1, x2, beta: m.coefs.map(c => c.b), sep: m.separation, conv: m.converged }); }
require('fs').writeFileSync('cases.json', JSON.stringify(cases));
console.log(cases.length, "cas");
