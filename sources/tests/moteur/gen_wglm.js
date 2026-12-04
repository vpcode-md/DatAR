// Régressions pondérées avec effets fixes de strate et erreurs-types robustes (HC0, HC1, grappes) → JSON (comparé à statsmodels WLS / GLM)
const path = require("path"), fs = require("fs"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js"));
const L = fs.readFileSync(path.join(__dirname, "../regression/fixtures_tests/fixture_winratio_synthetique.csv"), "utf8").trim().split("\n").map(l => l.split(";")); const H = L[0];
const rows = L.slice(1).map(r => Object.fromEntries(H.map((h, j) => [h, r[j] === "" ? null : r[j]])));
const cases = [];
for (const [yv, fam] of [["auc", "gaussian"], ["deces_j1j3", "binomial"], ["glasgow", "poisson"]]) for (const se of ["model", "HC0", "HC1", "cluster"]) for (const fe of [false, true]) {
  const ok = rows.filter(r => r[yv] !== null && isFinite(+r[yv]) && r.poids_iptw !== null);
  const y = ok.map(r => +r[yv]), X = ok.map(r => [1, +r.groupe]), w = ok.map(r => +r.poids_iptw);
  const f = M.wglm(y, X, w, fam, { se, cluster: ok.map(r => r.centre), strata: fe ? ok.map(r => r.centre) : null });
  cases.push({ yv, fam, se, fe, n: y.length, beta: f.beta.slice(0, 2), se2: f.se.slice(0, 2), G: f.G, feRef: f.feRef, nFE: f.nFE });
}
fs.writeFileSync(path.join(__dirname, "wglm_app.json"), JSON.stringify(cases)); console.log("ok");
