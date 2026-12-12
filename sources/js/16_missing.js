// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Données manquantes : estimation EM de la loi normale multivariée, test MCAR de Little, facteurs associés au fait
   d'être manquant (MAR), choix des prédicteurs d'imputation (comme mice::quickpred), règles de décision selon la
   proportion et le mécanisme des données manquantes.
   Vérifié contre une implémentation Python indépendante : voir tests/moteur/gen_missing.js.
   ===================================================================== */
const MS = (() => {
  const SS = typeof S !== "undefined" ? S : require("./10_stats.js");
  const MM = typeof M !== "undefined" ? M : require("./12_models.js");
  const { inv } = MM;
  const fin = Number.isFinite;
  const sub = (A, I, J) => I.map(i => J.map(j => A[i][j]));
  /** EM pour une loi normale multivariée avec données manquantes (estimateurs du maximum de vraisemblance, diviseur n). X : lignes (NaN = manquant). */
  function emNorm(X, o = {}) {
    const n = X.length,
      p = X[0].length;
    const pats = new Map();
    X.forEach((x, i) => {
      const k = x.map(v => (fin(v) ? 1 : 0)).join("");
      if (!pats.has(k)) pats.set(k, { O: x.map((v, j) => (fin(v) ? j : -1)).filter(j => j >= 0), rows: [] });
      pats.get(k).rows.push(i);
    });
    let mu = Array.from({ length: p }, (_, j) => {
      const v = X.map(x => x[j]).filter(fin);
      return v.reduce((a, b) => a + b, 0) / v.length;
    });
    let Sg = Array.from({ length: p }, (_, a) =>
      Array.from({ length: p }, (__, b) => {
        if (a !== b) return 0;
        const v = X.map(x => x[a]).filter(fin);
        return v.reduce((s, x) => s + (x - mu[a]) ** 2, 0) / v.length;
      })
    );
    let it = 0,
      conv = false;
    for (it = 1; it <= (o.maxIter || 1000); it++) {
      const T1 = new Array(p).fill(0),
        T2 = Array.from({ length: p }, () => new Array(p).fill(0));
      for (const P of pats.values()) {
        const O = P.O,
          Mi = Array.from({ length: p }, (_, j) => j).filter(j => !O.includes(j));
        let B = null,
          Cmm = null;
        if (Mi.length && O.length) {
          const Soo = inv(sub(Sg, O, O));
          if (!Soo) return { error: "covariance singulière" };
          const Smo = sub(Sg, Mi, O);
          B = Smo.map(r => O.map((_, c) => r.reduce((s, v, q) => s + v * Soo[q][c], 0)));
          Cmm = Mi.map((a, x) => Mi.map((b, y) => Sg[a][b] - B[x].reduce((s, v, q) => s + v * Sg[O[q]][b], 0)));
        } else if (Mi.length) {
          Cmm = sub(Sg, Mi, Mi);
        }
        for (const i of P.rows) {
          const xh = X[i].slice();
          Mi.forEach((m, x) => {
            xh[m] = mu[m] + (B ? B[x].reduce((s, v, q) => s + v * (X[i][O[q]] - mu[O[q]]), 0) : 0);
          });
          for (let a = 0; a < p; a++) {
            T1[a] += xh[a];
            for (let b = 0; b < p; b++) T2[a][b] += xh[a] * xh[b];
          }
          Mi.forEach((a, x) =>
            Mi.forEach((b, y) => {
              T2[a][b] += Cmm[x][y];
            })
          );
        }
      }
      const nmu = T1.map(v => v / n);
      const nS = T2.map((r, a) => r.map((v, b) => v / n - nmu[a] * nmu[b]));
      let ch = 0;
      for (let a = 0; a < p; a++) {
        ch = Math.max(ch, Math.abs(nmu[a] - mu[a]));
        for (let b = 0; b < p; b++) ch = Math.max(ch, Math.abs(nS[a][b] - Sg[a][b]));
      }
      mu = nmu;
      Sg = nS;
      if (ch < (o.tol || 1e-10)) {
        conv = true;
        break;
      }
    }
    return { mu, sigma: Sg, iterations: it, converged: conv, patterns: [...pats.values()] };
  }
  /** Test MCAR de Little (1988) : d² = Σ_motifs n_j (ȳ_j − μ̂)ᵀ Σ̂⁻¹ (ȳ_j − μ̂) sur les variables observées du motif ; ddl = Σ p_j − p. */
  function littleMCAR(X) {
    const p = X[0].length;
    const E = emNorm(X);
    if (E.error) return E;
    let d2 = 0,
      dfs = 0;
    for (const P of E.patterns) {
      const O = P.O;
      if (!O.length) continue;
      const nj = P.rows.length;
      const ybar = O.map(j => P.rows.reduce((s, i) => s + X[i][j], 0) / nj);
      const dlt = ybar.map((v, q) => v - E.mu[O[q]]);
      const Si = inv(sub(E.sigma, O, O));
      d2 += nj * dlt.reduce((s, v, a) => s + v * dlt.reduce((s2, w, b) => s2 + Si[a][b] * w, 0), 0);
      dfs += O.length;
    }
    const df = dfs - p;
    return { d2, df, p: df > 0 ? 1 - SS.pchisq(d2, df) : NaN, nPatterns: E.patterns.length, em: E };
  }
  /** Corrélation de Pearson sur les paires complètes. */
  function pcor(a, b) {
    const I = a.map((v, i) => (fin(v) && fin(b[i]) ? i : -1)).filter(i => i >= 0);
    const n = I.length;
    if (n < 3) return NaN;
    let ma = 0,
      mb = 0;
    I.forEach(i => {
      ma += a[i] / n;
      mb += b[i] / n;
    });
    let sab = 0,
      saa = 0,
      sbb = 0;
    I.forEach(i => {
      sab += (a[i] - ma) * (b[i] - mb);
      saa += (a[i] - ma) ** 2;
      sbb += (b[i] - mb) ** 2;
    });
    return saa && sbb ? sab / Math.sqrt(saa * sbb) : NaN;
  }
  /** Prédicteurs d'imputation (comme mice::quickpred) : k prédit j si max(|r(x_j, x_k)|, |r(R_j, x_k)|) ≥ mincor et si la part de cas utilisables P(x_k observé | x_j manquant) ≥ minpuc. cols : colonnes numériques (codes pour les qualitatives). */
  function quickpred(cols, o = {}) {
    const mincor = o.mincor ?? 0.1,
      minpuc = o.minpuc ?? 0,
      p = cols.length;
    const pred = [];
    const detail = [];
    for (let j = 0; j < p; j++) {
      const R = cols[j].map(v => (fin(v) ? 0 : 1));
      const nm = R.reduce((a, b) => a + b, 0);
      const ps = [];
      detail.push([]);
      for (let k = 0; k < p; k++) {
        if (k === j) continue;
        const r1 = Math.abs(pcor(cols[j], cols[k])),
          r2 = nm ? Math.abs(pcor(R, cols[k])) : NaN;
        const puc = nm ? cols[k].filter((v, i) => R[i] && fin(v)).length / nm : 1;
        const r = Math.max(fin(r1) ? r1 : 0, fin(r2) ? r2 : 0);
        const keep = r >= mincor && puc >= minpuc;
        detail[j].push({ k, r1, r2, puc, keep });
        if (keep) ps.push(k);
      }
      pred.push(ps);
    }
    return { pred, detail };
  }
  /** Facteurs associés au fait que x_j soit manquant : comparaison des autres variables entre lignes à x_j manquant et observé (Mann-Whitney ou χ²/Fisher), p ajustés par Holm. */
  function missAssoc(target, others) {
    const R = target.map(v => (v === null || v === undefined || (typeof v === "number" && !fin(v)) || v === "" ? 1 : 0));
    const out = [];
    for (const o of others) {
      if (o.type === "num") {
        const a = o.x.filter((v, i) => R[i] && fin(v)),
          b = o.x.filter((v, i) => !R[i] && fin(v));
        if (a.length < 3 || b.length < 3) {
          out.push({ name: o.name, p: NaN });
          continue;
        }
        const t = SS.mannWhitney(a, b);
        out.push({
          name: o.name,
          p: t.p,
          desc: `${SS.median(a).toFixed(2)} vs ${SS.median(b).toFixed(2)}`,
          kind: "num",
          ma: SS.median(a),
          mb: SS.median(b)
        });
      } else {
        const lv = [...new Set(o.x.filter(v => v !== null && v !== undefined && v !== ""))];
        if (lv.length < 2) {
          out.push({ name: o.name, p: NaN });
          continue;
        }
        const tab = [1, 0].map(r => lv.map(l => o.x.filter((v, i) => R[i] === r && v === l).length));
        const t = SS.contingencyTest(tab);
        out.push({ name: o.name, p: t.p, kind: "cat", tab, lv });
      }
    }
    const ps = out.map(x => x.p);
    const adj = MM.pAdjust
      ? MM.pAdjust(
          ps.map(v => (fin(v) ? v : 1)),
          "holm"
        )
      : ps;
    out.forEach((x, i) => {
      x.padj = fin(x.p) ? adj[i] : NaN;
    });
    return { nMiss: R.reduce((a, b) => a + b, 0), assoc: out };
  }
  /** Décision par variable selon la proportion de manquants et le mécanisme suspecté. */
  function decide(pct, mech, o = {}) {
    const lo = o.low ?? 5,
      hi = o.high ?? 40;
    if (pct === 0) return { code: "none", txt: "complète" };
    if (pct > hi)
      return { code: "drop", txt: `plus de ${hi} % de manquants : ne pas imputer ; analyse de sensibilité ou variable écartée` };
    if (pct <= lo && mech === "MCAR")
      return { code: "cc", txt: `moins de ${lo} % et compatible avec MCAR : analyse des cas complets acceptable` };
    return {
      code: "mi",
      txt:
        mech === "MAR"
          ? "manquants liés à d'autres variables (MAR probable) : imputation multiple recommandée"
          : `${lo} à ${hi} % de manquants : imputation multiple recommandée`
    };
  }
  return { emNorm, littleMCAR, quickpred, missAssoc, decide, pcor };
})();
if (typeof module !== "undefined") module.exports = MS;
