// Test de Gray (§ 2.6) : calibration par simulation sous l'hypothèse nulle (pas de référence cmprsk installable ici ; voir verif_cmprsk.R).
// Variance estimée moyenne ≈ variance empirique du score (à ± 8 %) ; risque de première espèce à 5 % dans [3,5 % ; 6,5 %] ; avec ex æquo, sans ex æquo, 3 groupes, stratifié.
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js")); require(path.join(__dirname, "../../js/13_crisk.js"));
let sd = 20261202; const rnd = () => { sd |= 0; sd = sd + 0x6D2B79F5 | 0; let q = Math.imul(sd ^ sd >>> 15, 1 | sd); q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q; return ((q ^ q >>> 14) >>> 0) / 4294967296 + 1e-12; };
const ex = l => -Math.log(rnd()) / l; let bad = 0;
for (const [lab, ties, ng, strat] of [["ex æquo, 2 groupes", true, 2, false], ["sans ex æquo, 2 groupes", false, 2, false], ["3 groupes", true, 3, false], ["stratifié (3 strates)", true, 2, true]]) {
  const sc = [], vv = []; let rej = 0; const R = 1500;
  for (let r = 0; r < R; r++) { const n = 240, t = [], m = [], g = [], s = [];
    for (let i = 0; i < n; i++) { const st = i % 3; const a = ex(0.03 * (1 + 0.3 * st)), b = ex(0.02), c = 5 + 60 * rnd(); const tt = Math.min(a, b, c); t.push(ties ? Math.ceil(tt) : tt); m.push(tt === c ? 0 : a < b ? 1 : 2); g.push(Math.floor(i / 3) % ng); s.push(st); }
    const G = M.grayTest(t, m, g, strat ? s : null); sc.push(G.score[0]); vv.push(G.V[0][0]); if (G.p < 0.05) rej++; }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length; const ms = mean(sc); const ve = mean(sc.map(x => (x - ms) ** 2)), vm = mean(vv); const rr = vm / ve, ty = rej / R;
  const good = Math.abs(rr - 1) < 0.08 && ty > 0.035 && ty < 0.065; if (!good) bad++;
  console.log(`  ${good ? "ok    " : "ÉCART "}${lab.padEnd(26)} variance estimée / empirique = ${rr.toFixed(3)} ; rejet à 5 % = ${(100 * ty).toFixed(1)} %`);
}
console.log(`Test de Gray, calibration sous H0 : ${bad ? "ÉCARTS" : "OK"}`);
