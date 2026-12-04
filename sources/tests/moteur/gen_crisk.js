// Risques concurrents (§ 2.6) : incidence cumulée d'Aalen-Johansen, Cox cause-spécifique, Fine-Gray, test de Gray → JSON (comparé à R survival : ref_crisk.R / ref_crisk.py)
const path = require("path"), fs = require("fs"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat"));
global.S = require(path.join(__dirname, "../../js/10_stats.js")); const M = require(path.join(__dirname, "../../js/12_models.js")); require(path.join(__dirname, "../../js/13_crisk.js"));
const L = fs.readFileSync(path.join(__dirname, "crisk.csv"), "utf8").trim().split("\n").map(l => l.split(";")); const H = L[0];
const d = L.slice(1).map(r => Object.fromEntries(H.map((h, j) => [h, r[j]])));
const t = d.map(r => +r.delai), st = d.map(r => +r.statut), g = d.map(r => +r.groupe), X = d.map(r => [+r.groupe, +r.x]), w = d.map(r => +r.poids), ce = d.map(r => r.centre), id = d.map(r => r.id);
const out = {}; const tt = [10, 20, 30, 45, 60];
for (const wt of [false, true]) { const res = []; for (const gv of [0, 1]) { const ix = d.map((_, i) => i).filter(i => g[i] === gv); const f = M.ajCIF(ix.map(i => t[i]), ix.map(i => st[i]), { causes: [1, 2], w: wt ? ix.map(i => w[i]) : null });
  tt.forEach(x => { const a = f.at(x); res.push({ g: gv, t: x, c1: a.F[0], c2: a.F[1], se1: a.se[0], se2: a.se[1] }); }); } out["aj_" + wt] = res; }
const cs = f => ({ beta: f.beta, se: f.se, senaive: f.seModel, ll: [f.ll0, f.ll], err: f.error || null });
const e1 = st.map(s => +(s === 1));
out.cs_efron = cs(M.coxW({ stop: t, event: e1, X }));
out.cs_breslow = cs(M.coxW({ stop: t, event: e1, X, ties: "breslow" }));
out.cs_w_rob = cs(M.coxW({ stop: t, event: e1, X, w, robust: true }));
out.cs_w_cl = cs(M.coxW({ stop: t, event: e1, X, w, cluster: ce }));
out.cs_strata = cs(M.coxW({ stop: t, event: e1, X, w, strata: ce, robust: true }));
const fg = M.fineGray(t, st, X); out.fg = cs(fg); out.fg_n = fg.nRows;
out.fg_w = cs(M.fineGray(t, st, X, { w }));
out.fg_s = cs(M.fineGray(t, st, X, { strata: ce }));
out.fg_c2 = cs(M.fineGray(t, st.map(s => s === 1 ? 2 : s === 2 ? 1 : 0), X));
const e1only = st.map(s => s === 1 ? 1 : 0);
out.gray_nocomp = M.grayTest(t, e1only, g); out.gray_nocomp3 = M.grayTest(t, e1only, ce); out.gray_nocomp_s = M.grayTest(t, e1only, g, ce);
out.gray = M.grayTest(t, st, g); out.gray_s = M.grayTest(t, st, g, ce);
fs.writeFileSync(path.join(__dirname, "crisk_app.json"), JSON.stringify(out)); console.log("ok");
