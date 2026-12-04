// Critères hiérarchiques : jeu simulé → win ratio, win odds, bénéfice net, Finkelstein-Schoenfeld, composites (endpoints_app.json), comparés à ref_endpoints.py.
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); const EP = require("../../js/17_endpoints.js"); const fs = require("fs");
const r = S.rng(8); const nrm = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const n = 300, rows = []; for (let i = 0; i < n; i++) { const g = i % 2; const td = -Math.log(r()) * (g ? 500 : 350); const fu = 90 + Math.floor(r() * 90); const death = td <= fu ? 1 : 0; const t = Math.round(Math.min(td, fu));
  const hosp = r() < (g ? 0.25 : 0.35) ? 1 : 0; const score = Math.round((g ? 3 : 0) + nrm() * 10); rows.push({ g, t, death, hosp, score: r() < 0.05 ? NaN : score, vent: Math.floor(r() * 12) }); }
fs.writeFileSync("endpoints.csv", "g,t,death,hosp,score,vent\n" + rows.map(o => [o.g, o.t, o.death, o.hosp, Number.isFinite(o.score) ? o.score : "", o.vent].join(",")).join("\n"));
const comps = [{ type: "tte", t: rows.map(o => o.t), ev: rows.map(o => o.death) }, { type: "bin", x: rows.map(o => o.hosp), bad: true }, { type: "num", x: rows.map(o => o.score), higherBetter: true, margin: 5 }];
const g = rows.map(o => o.g); const t0 = Date.now(); const W = EP.winRatio(comps, g); W.ms = Date.now() - t0;
const out = { W, any: EP.anyEvent([rows.map(o => o.death), rows.map(o => o.hosp)]), free: EP.freeDays(rows.map(o => o.death), rows.map(o => o.vent), 28, { deathDay: rows.map(o => o.t) }), rank: EP.globalRank(comps, n) };
// bootstrap de l'erreur-type (contrôle de la variance asymptotique)
const rr = S.rng(2); const lw = []; for (let b = 0; b < 300; b++) { const idx = Array.from({ length: n }, () => Math.floor(rr() * n)); const cb = comps.map(c => c.type === "tte" ? { ...c, t: idx.map(i => c.t[i]), ev: idx.map(i => c.ev[i]) } : { ...c, x: idx.map(i => c.x[i]) }); const w = EP.winRatio(cb, idx.map(i => g[i]), { fs: false }); lw.push(Math.log(w.wr)); }
const m = lw.reduce((a, b) => a + b, 0) / lw.length; out.bootSe = Math.sqrt(lw.reduce((a, b) => a + (b - m) ** 2, 0) / (lw.length - 1));
fs.writeFileSync("endpoints_app.json", JSON.stringify(out)); console.log(JSON.stringify({ wr: W.wr, lo: W.wrLo, hi: W.wrHi, seLog: W.seLog, boot: out.bootSe, nb: W.nb, fsP: W.fsP, ms: W.ms, lev: W.byLevel }));
