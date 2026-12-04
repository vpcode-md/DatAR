// Règles de Rubin (ddl de Barnard-Rubin, FMI comme mice::pool) → JSON pour comparaison avec une implémentation de référence
const path = require("path"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const cases = []; for (const [m, p, dfc] of [[5, 3, 100], [20, 2, 30], [10, 4, 2000]]) { const est = [], vr = []; for (let i = 0; i < m; i++) { est.push(Array.from({ length: p }, (_, j) => j + rnd())); vr.push(Array.from({ length: p }, () => 0.05 + 0.1 * rnd())); } cases.push({ est, vr, dfc, pool: M.rubin(est, vr, dfc) }); }
require("fs").writeFileSync(path.join(__dirname, "rubin_app.json"), JSON.stringify(cases)); console.log("ok");
