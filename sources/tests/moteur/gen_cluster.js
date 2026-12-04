// Classification non supervisée : jeu simulé (graine fixe) → résultats du moteur (cluster_app.json), comparés à scikit-learn, scipy (ref_cluster.py) et R cluster (ref_cluster.R).
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); const CL = require("../../js/15_cluster.js"); const fs = require("fs");
const r = S.rng(31); const nrm = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
const C = [[0, 0, 0, 0], [3, 3, 0, 1], [0, 3, 3, -1]]; const Z = []; const truth = [];
for (let i = 0; i < 300; i++) { const c = i % 3; truth.push(c); Z.push(C[c].map((m, j) => Math.round((m + nrm() * (j === 3 ? 0.6 : 1)) * 1000) / 1000)); }
fs.writeFileSync("cluster.csv", "z1,z2,z3,z4,truth\n" + Z.map((z, i) => [...z, truth[i]].join(",")).join("\n"));
const out = {}; const init = [Z[0], Z[1], Z[2]];
out.km = CL.kmeans(Z, 3, { init }); out.kmpp = CL.kmeans(Z, 3, { nInit: 10, seed: 5 });
for (const m of ["ward", "complete", "average", "single"]) { const H = CL.hclust(Z, m); out["h_" + m] = { heights: H.merges.map(x => x.h), labels3: CL.cutTree(H, 3) }; }
const g0 = CL.kmeans(Z, 3, { init }).labels; const g = CL.gmm(Z, 3, { initLabels: g0, tol: 1e-10, maxIter: 1000 }); out.gmm = { labels: g.labels, ll: g.ll, bic: g.bic, means: g.means, weights: g.weights, initLabels: g0 };
out.db = CL.dbscan(Z, 0.9, 5);
const D = CL.distFromZ(Z); out.sil = CL.silhouette(D, out.km.labels).mean; out.chdb = CL.chdb(Z, out.km.labels); out.ari = CL.ari(out.km.labels, out.h_ward.labels3);
const P = CL.pca(Z, 3); out.pca = { ratio: P.ratio, scores: P.scores.slice(0, 20), loadings: P.loadings };
// données mixtes : Gower + PAM (comparés à cluster::daisy et cluster::pam)
const mix = Z.map((z, i) => ({ a: z[0], b: z[1], c: z[2] > 1.5 ? "haut" : "bas", d: ["x", "y", "z"][Math.floor(Math.abs(z[3]) * 2) % 3] })); mix[3].a = NaN; mix[7].c = null;
fs.writeFileSync("cluster_mix.csv", "a,b,c,d\n" + mix.map(m => [Number.isFinite(m.a) ? m.a : "NA", m.b, m.c ?? "NA", m.d].join(",")).join("\n"));
const G = CL.gower([{ type: "num", x: mix.map(m => m.a) }, { type: "num", x: mix.map(m => m.b) }, { type: "cat", x: mix.map(m => m.c) }, { type: "cat", x: mix.map(m => m.d) }]);
out.gower = Array.from(G.d.slice(0, 50)); let t = Date.now(); out.pam = CL.pam(G, 3); out.pam.ms = Date.now() - t; out.pamSil = CL.silhouette(G, out.pam.labels).mean;
t = Date.now(); const U = CL.umap(Z, { seed: 3 }); out.umap = U; out.umapMs = Date.now() - t;
const st = CL.stability(300, out.km.labels, idx => CL.kmeans(idx.map(i => Z[i]), 3, { nInit: 3, seed: 9 }).labels, 30); out.stab = st;
fs.writeFileSync("cluster_app.json", JSON.stringify(out)); console.log("ok sil", out.sil, "pam ms", out.pam.ms, "umap ms", out.umapMs, "stab", JSON.stringify(st.jaccard));
