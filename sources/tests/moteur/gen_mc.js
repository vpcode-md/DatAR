// Comparaisons multiples : ptukey, qtukey, Tukey HSD, Games-Howell, Dunn, p.adjust → JSON pour comparaison avec R et Python
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 99; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const pt = []; for (const q of [0.5, 1, 2.3, 3.5, 4.2, 6, 9]) for (const k of [2, 3, 5, 10]) for (const df of [3, 10, 47, 300, 1e5]) pt.push({ q, k, df, p: M.ptukey(q, k, df) });
const qt = []; for (const k of [3, 4, 6]) for (const df of [8, 40, 500]) qt.push({ k, df, q: M.qtukey(0.95, k, df) });
const cases = []; for (const [k, n, ties] of [[3, 12, false], [4, 30, true], [5, 200, false], [3, 7, true]]) { const g = []; for (let i = 0; i < k; i++) { const a = []; for (let j = 0; j < n + i * 3; j++) { let v = 10 + i * 0.8 + (1 + 0.5 * i) * nrm(); if (ties) v = Math.round(v); a.push(v); } g.push(a); }
  const nm = g.map((_, i) => "G" + i); cases.push({ g, tk: M.tukeyHSD(g, nm), gh: M.gamesHowell(g, nm), du: M.dunn(g, nm, "holm"), duBH: M.dunn(g, nm, "BH") }); }
const pv = [0.01, 0.04, 0.03, 0.2, 0.0005, NaN, 0.04, 0.9]; const adj = { holm: M.pAdjust(pv, "holm"), BH: M.pAdjust(pv, "BH"), bonferroni: M.pAdjust(pv, "bonferroni") };
require("fs").writeFileSync(path.join(__dirname, "mc_app.json"), JSON.stringify({ pt, qt, cases, pv, adj }));
console.log("ok", pt.length, cases.length);
