// Nombre de sujets nécessaires → JSON pour comparaison avec power.t.test / power.prop.test (R) et formules de référence
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
const c = [];
for (const [delta, sd, a, pw] of [[5, 10, 0.05, 0.8], [1, 3, 0.05, 0.9], [0.3, 1, 0.01, 0.8], [10, 4, 0.05, 0.95]]) c.push({ k: "means", delta, sd, a, pw, r: M.sampleSize({ design: "means", delta, sd, alpha: a, power: pw }), pn: M.sampleSize({ design: "means", mode: "power", n1: 25, delta, sd, alpha: a }).power });
for (const [p1, p2, a, pw] of [[0.3, 0.5, 0.05, 0.8], [0.1, 0.05, 0.05, 0.9], [0.6, 0.75, 0.01, 0.8]]) c.push({ k: "props", p1, p2, a, pw, r: M.sampleSize({ design: "props", p1, p2, alpha: a, power: pw }), pn: M.sampleSize({ design: "props", mode: "power", n1: 120, p1, p2, alpha: a }).power });
for (const [hr, pev, ratio] of [[0.7, 0.4, 1], [1.5, 0.25, 2]]) c.push({ k: "surv", hr, pev, ratio, r: M.sampleSize({ design: "surv", hr, pev, ratio, alpha: 0.05, power: 0.8 }) });
for (const r of [0.2, 0.45]) c.push({ k: "corr", rr: r, r: M.sampleSize({ design: "corr", r, alpha: 0.05, power: 0.8 }) });
for (const [p1, p2, m] of [[0.8, 0.8, 0.1], [0.7, 0.75, 0.05]]) c.push({ k: "ni_props", p1, p2, m, r: M.sampleSize({ design: "ni_props", p1, p2, margin: m, alpha: 0.025, power: 0.9 }) });
for (const [d, sd, m] of [[0, 10, 4], [1, 5, 2]]) c.push({ k: "ni_means", d, sd, m, r: M.sampleSize({ design: "ni_means", delta: d, sd, margin: m, alpha: 0.025, power: 0.8 }) });
require("fs").writeFileSync(path.join(__dirname, "power_app.json"), JSON.stringify(c)); console.log("ok");
