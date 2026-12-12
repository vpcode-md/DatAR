// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Moteur statistique (navigateur et Node). Dépend de jStat pour les
   fonctions de répartition. Chaque fonction renvoie un objet explicite ;
   les conditions d'application sont vérifiées et signalées.
   ===================================================================== */
const S = (() => {
  const J = typeof jStat !== "undefined" ? jStat : require("jstat");
  const isNum = v => typeof v === "number" && isFinite(v);
  const nums = a => a.filter(isNum);
  /* Sommation compensée (Neumaier) : l'erreur d'arrondi ne croît plus avec le nombre de termes (validation NIST StRD, 05/12/2026). */
  const sum = a => {
    let s = 0,
      c = 0;
    for (let i = 0; i < a.length; i++) {
      const v = a[i],
        t = s + v;
      c += Math.abs(s) >= Math.abs(v) ? s - t + v : v - t + s;
      s = t;
    }
    return s + c;
  };
  /* Moyenne en deux passes corrigée : m = Σx/n, puis m + Σ(x − m)/n (exacte au dernier chiffre sur les jeux NumAcc du NIST). */
  const mean = a => {
    const n = a.length;
    if (!n) return NaN;
    const m = sum(a) / n;
    if (!isFinite(m)) return m;
    let d = 0;
    for (let i = 0; i < n; i++) d += a[i] - m;
    return m + d / n;
  };
  /* Variance en deux passes corrigée (Chan, Golub et LeVeque 1983) : (Σd² − (Σd)²/n) / (n − 1), d = x − moyenne. */
  const variance = a => {
    const n = a.length;
    if (n < 2) return NaN;
    const m = mean(a);
    let s2 = 0,
      s1 = 0,
      c = 0;
    for (let i = 0; i < n; i++) {
      const d = a[i] - m;
      s1 += d;
      const y = d * d - c,
        t = s2 + y;
      c = t - s2 - y;
      s2 = t;
    }
    return (s2 - (s1 * s1) / n) / (n - 1);
  };
  /** Autocorrélation d'ordre 1 dans l'ordre des données (définition du NIST et de R acf) : Σ(x_t − m)(x_t−1 − m) / Σ(x_t − m)². */
  const acf1 = a0 => {
    const a = a0.filter(v => typeof v === "number" && isFinite(v));
    const n = a.length;
    if (n < 3) return NaN;
    const m = mean(a);
    const d = a.map(v => v - m);
    return sum(d.slice(1).map((v, i) => v * d[i])) / sum(d.map(v => v * v));
  };
  const sd = a => Math.sqrt(variance(a));
  const sorted = a => [...a].sort((x, y) => x - y);
  // quantile type 7 (numpy / R par défaut)
  const qSorted = (s, p) => {
    const n = s.length;
    if (!n) return NaN;
    const h = (n - 1) * p,
      lo = Math.floor(h);
    return s[lo] + (h - lo) * (s[Math.min(lo + 1, n - 1)] - s[lo]);
  };
  const quantile = (a, p) => qSorted(Float64Array.from(a).sort(), p);
  const median = a => quantile(a, 0.5);
  const pnorm = z => J.normal.cdf(z, 0, 1);
  const qnorm = p => J.normal.inv(p, 0, 1);
  const pt = (t, df) => J.studentt.cdf(t, df);
  const qt = (p, df) => J.studentt.inv(p, df);
  const pchisq = (x, df) => J.chisquare.cdf(x, df);
  const pf = (x, d1, d2) => J.centralF.cdf(x, d1, d2);
  const lgamma = x => J.gammaln(x);
  const lfact = n => lgamma(n + 1);
  const Z975 = 1.959963984540054;
  const mnmx = a => {
    let lo = Infinity,
      hi = -Infinity;
    for (const v of a) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return [lo, hi];
  };

  function describe(x) {
    const a = nums(x),
      n = a.length;
    if (!n) return { n: 0 };
    const srt = Float64Array.from(a).sort(); /* un seul tri pour tous les quantiles */
    const q1 = qSorted(srt, 0.25),
      q3 = qSorted(srt, 0.75),
      iqr = q3 - q1,
      m = mean(a),
      s = sd(a);
    const lo = q1 - 1.5 * iqr,
      hi = q3 + 1.5 * iqr,
      lo3 = q1 - 3 * iqr,
      hi3 = q3 + 3 * iqr;
    const se = s / Math.sqrt(n),
      tq = n > 1 ? qt(0.975, n - 1) : NaN;
    const mm = [srt[0], srt[n - 1]];
    const sk = n > 2 ? sum(a.map(v => (v - m) ** 3)) / n / Math.pow(sum(a.map(v => (v - m) ** 2)) / n, 1.5) : NaN;
    let outl = 0,
      extr = 0;
    for (const v of a) {
      if (v < lo || v > hi) outl++;
      if (v < lo3 || v > hi3) extr++;
    }
    return {
      n,
      mean: m,
      sd: s,
      sem: se,
      ciLo: m - tq * se,
      ciHi: m + tq * se,
      median: qSorted(srt, 0.5),
      q1,
      q3,
      iqr,
      min: mm[0],
      max: mm[1],
      skew: sk,
      outLo: lo,
      outHi: hi,
      outliers: outl,
      extremes: extr,
      medCI: medianCI(srt, 0.95, true)
    };
  }
  // IC 95 % de la médiane par les statistiques d'ordre (loi binomiale)
  function medianCI(a, conf = 0.95, isSorted = false) {
    const s = isSorted ? a : sorted(a),
      n = s.length;
    if (n < 6) return [NaN, NaN];
    const alpha = 1 - conf;
    let lo = 0;
    if (n > 2000) {
      const z = qnorm(1 - alpha / 2);
      lo = Math.max(0, Math.floor(n / 2 - (z * Math.sqrt(n)) / 2));
    } /* approximation normale pour les grands n */
    else
      for (let k = 0; k < n; k++) {
        if (J.binomial.cdf(k, n, 0.5) > alpha / 2) {
          lo = k;
          break;
        }
      }
    const hi = n - lo - 1;
    return [s[Math.max(lo - 0, 0)], s[Math.min(hi, n - 1)]];
  }

  /* ---------- Shapiro-Wilk (Royston 1995, AS R94) ---------- */
  function shapiroWilk(x) {
    const a0 = nums(x);
    const n = a0.length;
    if (n < 3) return { W: NaN, p: NaN, n, note: "n < 3" };
    if (n > 5000) return { W: NaN, p: NaN, n, note: "n > 5000", big: true };
    const xs = sorted(a0);
    const range = xs[n - 1] - xs[0];
    if (range < 1e-12) return { W: NaN, p: NaN, n, note: "valeurs constantes" };
    const m = [];
    for (let i = 1; i <= n; i++) m.push(qnorm((i - 0.375) / (n + 0.25)));
    const mm = sum(m.map(v => v * v));
    const u = 1 / Math.sqrt(n);
    const poly = (c, x) => c.reduce((s, ci, i) => s + ci * Math.pow(x, i), 0);
    const a = new Array(n).fill(0);
    if (n === 3) {
      a[0] = -Math.SQRT1_2;
      a[2] = Math.SQRT1_2;
    } else {
      const an = poly([0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], u) + m[n - 1] / Math.sqrt(mm);
      if (n > 5) {
        const an1 = poly([0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633], u) + m[n - 2] / Math.sqrt(mm);
        const phi = (mm - 2 * m[n - 1] ** 2 - 2 * m[n - 2] ** 2) / (1 - 2 * an ** 2 - 2 * an1 ** 2);
        for (let i = 2; i < n - 2; i++) a[i] = m[i] / Math.sqrt(phi);
        a[n - 1] = an;
        a[n - 2] = an1;
        a[0] = -an;
        a[1] = -an1;
      } else {
        const phi = (mm - 2 * m[n - 1] ** 2) / (1 - 2 * an ** 2);
        for (let i = 1; i < n - 1; i++) a[i] = m[i] / Math.sqrt(phi);
        a[n - 1] = an;
        a[0] = -an;
      }
    }
    const mx = mean(xs);
    const ssq = sum(xs.map(v => (v - mx) ** 2));
    let W = sum(a.map((ai, i) => ai * xs[i])) ** 2 / ssq;
    W = Math.min(W, 1);
    let p;
    if (n === 3) {
      p = Math.max(0, Math.min(1, (6 / Math.PI) * (Math.asin(Math.sqrt(W)) - Math.asin(Math.sqrt(0.75)))));
    } else if (n <= 11) {
      const gamma = 0.459 * n - 2.273;
      const w1 = -Math.log(gamma - Math.log(1 - W));
      const mu = 0.544 - 0.39978 * n + 0.025054 * n * n - 0.0006714 * n ** 3;
      const sig = Math.exp(1.3822 - 0.77857 * n + 0.062767 * n * n - 0.0020322 * n ** 3);
      p = 1 - pnorm((w1 - mu) / sig);
    } else {
      const L = Math.log(n);
      const w1 = Math.log(1 - W);
      const mu = 0.0038915 * L ** 3 - 0.083751 * L * L - 0.31082 * L - 1.5861;
      const sig = Math.exp(0.0030302 * L * L - 0.082676 * L - 0.4803);
      p = 1 - pnorm((w1 - mu) / sig);
    }
    return { W, p, n };
  }

  /* ---------- Tests de comparaison de moyennes / rangs ---------- */
  function tTest(a0, b0, welch = false) {
    const a = nums(a0),
      b = nums(b0),
      n1 = a.length,
      n2 = b.length;
    if (n1 < 2 || n2 < 2) return { p: NaN, note: "effectif < 2" };
    const m1 = mean(a),
      m2 = mean(b),
      v1 = variance(a),
      v2 = variance(b);
    let se, df;
    if (welch) {
      se = Math.sqrt(v1 / n1 + v2 / n2);
      df = (v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1));
    } else {
      const sp = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2);
      se = Math.sqrt(sp * (1 / n1 + 1 / n2));
      df = n1 + n2 - 2;
    }
    const t = (m1 - m2) / se;
    const p = 2 * (1 - pt(Math.abs(t), df));
    const tq = qt(0.975, df);
    return { t, df, p, diff: m1 - m2, ciLo: m1 - m2 - tq * se, ciHi: m1 - m2 + tq * se, test: welch ? "welch" : "student" };
  }
  function ranks(values) {
    // rangs moyens en cas d'ex aequo
    const idx = values.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
    const r = new Array(values.length);
    const ties = [];
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      const rk = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[idx[k][1]] = rk;
      if (j > i) ties.push(j - i + 1);
      i = j + 1;
    }
    return { r, ties };
  }
  function mannWhitney(a0, b0) {
    const a = nums(a0),
      b = nums(b0),
      n1 = a.length,
      n2 = b.length;
    if (!n1 || !n2) return { p: NaN, note: "groupe vide" };
    const { r, ties } = ranks([...a, ...b]);
    const R1 = sum(r.slice(0, n1));
    const U1 = R1 - (n1 * (n1 + 1)) / 2;
    const U2 = n1 * n2 - U1;
    const U = Math.max(U1, U2);
    if (!ties.length && Math.min(n1, n2) <= 8 && Math.max(n1, n2) <= 20000) {
      // loi exacte, règle de scipy « auto » : un groupe ≤ 8, sans ex æquo
      const dist = exactU(n1, n2);
      let tot = 0n,
        pu = 0n;
      const u0 = Math.round(U);
      for (let u = 0; u < dist.length; u++) {
        tot += dist[u];
        if (u >= u0) pu += dist[u];
      }
      return { U: U1, p: Math.min(1, (2 * Number(pu)) / Number(tot)), method: "exact", test: "mwu" };
    }
    const N = n1 + n2;
    const tc = sum(ties.map(t => t ** 3 - t));
    const sdU = Math.sqrt(((n1 * n2) / 12) * (N + 1 - tc / (N * (N - 1))));
    const z = (U - (n1 * n2) / 2 - 0.5) / sdU;
    return { U: U1, z, p: Math.min(1, 2 * (1 - pnorm(z))), method: "asymptotique (correction de continuité)", test: "mwu" };
  }
  function exactU(n1, n2) {
    // effectifs exacts de U : coefficients du binôme de Gauss [n1+n2 ; m]_q (BigInt, exact)
    const m = Math.min(n1, n2),
      n = Math.max(n1, n2);
    const a = new Array(m * n + m + 2).fill(0n);
    a[0] = 1n;
    for (let i = 1; i <= m; i++) {
      const k = n + i,
        top = (i - 1) * n + k;
      for (let j = top; j >= k; j--) a[j] -= a[j - k];
      for (let j = i; j <= top; j++) a[j] += a[j - i];
    }
    return a.slice(0, m * n + 1);
  }
  function anova(groups0) {
    const g0 = groups0.map(nums).filter(x => x.length);
    const k = g0.length,
      N = g0.reduce((s, x) => s + x.length, 0);
    if (k < 2 || N - k < 1) return { p: NaN, note: "groupes insuffisants" };
    /* données recentrées sur la moyenne générale (deux passes corrigées) : les sommes de carrés ne portent plus les chiffres constants de tête */
    const c0 = mean(g0.flat());
    const g = g0.map(x => x.map(v => v - c0));
    const ms = g.map(mean);
    const gm = sum(g.map((x, i) => ms[i] * x.length)) / N;
    const ssb = sum(g.map((x, i) => x.length * (ms[i] - gm) ** 2));
    const ssw = sum(
      g.map((x, i) => {
        const mi = ms[i];
        return sum(x.map(v => (v - mi) ** 2));
      })
    );
    const F = ssb / (k - 1) / (ssw / (N - k));
    return {
      F,
      df1: k - 1,
      df2: N - k,
      p: 1 - pf(F, k - 1, N - k),
      test: "anova",
      ssb,
      ssw,
      msb: ssb / (k - 1),
      msw: ssw / (N - k),
      r2: ssb / (ssb + ssw),
      sigma: Math.sqrt(ssw / (N - k))
    };
  }
  function welchAnova(groups0) {
    // ANOVA de Welch (variances non supposées égales), comme oneway.test(var.equal = FALSE)
    const g = groups0.map(nums).filter(x => x.length >= 2);
    const k = g.length;
    if (k < 2) return { p: NaN, note: "groupes insuffisants" };
    const n = g.map(x => x.length),
      m = g.map(mean),
      v = g.map(variance);
    if (v.some(x => !(x > 0))) return { p: NaN, note: "variance nulle" };
    const w = n.map((ni, i) => ni / v[i]);
    const W = sum(w);
    const mw = sum(w.map((wi, i) => wi * m[i])) / W;
    const A = sum(w.map((wi, i) => wi * (m[i] - mw) ** 2)) / (k - 1);
    const tmp = sum(w.map((wi, i) => (1 - wi / W) ** 2 / (n[i] - 1)));
    const B = 1 + ((2 * (k - 2)) / (k * k - 1)) * tmp;
    const F = A / B;
    const df2 = (k * k - 1) / (3 * tmp);
    return { F, df1: k - 1, df2, p: 1 - pf(F, k - 1, df2), test: "welch_anova" };
  }
  function kruskal(groups0) {
    const g = groups0.map(nums).filter(x => x.length);
    const k = g.length;
    const all = g.flat();
    const N = all.length;
    if (k < 2) return { p: NaN, note: "groupes insuffisants" };
    const { r, ties } = ranks(all);
    let off = 0,
      H = 0;
    for (const x of g) {
      const Ri = sum(r.slice(off, off + x.length));
      H += (Ri * Ri) / x.length;
      off += x.length;
    }
    H = (12 / (N * (N + 1))) * H - 3 * (N + 1);
    const C = 1 - sum(ties.map(t => t ** 3 - t)) / (N ** 3 - N);
    H = H / C;
    return { H, df: k - 1, p: 1 - pchisq(H, k - 1), test: "kruskal" };
  }

  /* ---------- Tableaux de contingence ---------- */
  function chi2(table) {
    if (!table || !table.length || !table[0] || !table[0].length)
      return { chi2: NaN, df: 0, p: NaN, expected: [], minExpected: NaN, fracLow: NaN, test: "chi2" };
    const R = table.length,
      C = table[0].length;
    const rs = table.map(r => sum(r)),
      cs = table[0].map((_, j) => sum(table.map(r => r[j])));
    const N = sum(rs);
    let x2 = 0;
    const exp = [];
    let minE = Infinity,
      nLow = 0;
    for (let i = 0; i < R; i++) {
      exp.push([]);
      for (let j = 0; j < C; j++) {
        const e = (rs[i] * cs[j]) / N;
        exp[i].push(e);
        minE = Math.min(minE, e);
        if (e < 5) nLow++;
        if (e > 0) x2 += (table[i][j] - e) ** 2 / e;
      }
    }
    const nzR = rs.filter(v => v > 0).length,
      nzC = cs.filter(v => v > 0).length;
    const df = (nzR - 1) * (nzC - 1);
    return { chi2: x2, df, p: df > 0 ? 1 - pchisq(x2, df) : NaN, expected: exp, minExpected: minE, fracLow: nLow / (R * C), test: "chi2" };
  }
  function logHyperTable(table) {
    // log-probabilité d'un tableau à marges fixées
    const rs = table.map(r => sum(r)),
      cs = table[0].map((_, j) => sum(table.map(r => r[j])));
    const N = sum(rs);
    return sum(rs.map(lfact)) + sum(cs.map(lfact)) - lfact(N) - sum(table.flat().map(lfact));
  }
  function fisher2x2(t) {
    const [[a, b], [c, d]] = t;
    const r1 = a + b,
      r2 = c + d,
      c1 = a + c,
      N = r1 + r2;
    const lo = Math.max(0, c1 - r2),
      hi = Math.min(r1, c1);
    const lp = x =>
      lfact(r1) + lfact(r2) + lfact(c1) + lfact(N - c1) - lfact(N) - lfact(x) - lfact(r1 - x) - lfact(c1 - x) - lfact(r2 - c1 + x);
    const pobs = lp(a);
    let p = 0;
    for (let x = lo; x <= hi; x++) {
      const v = lp(x);
      if (v <= pobs + 1e-7) p += Math.exp(v);
    }
    return { p: Math.min(1, p), test: "fisher" };
  }
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fisherMC(table, B = 10000, seed = 20240101) {
    // Fisher-Freeman-Halton par simulation (marges fixées), comme R
    const R = table.length,
      C = table[0].length;
    const rowLab = [],
      colLab = [];
    table.forEach((r, i) =>
      r.forEach((v, j) => {
        for (let k = 0; k < v; k++) {
          rowLab.push(i);
          colLab.push(j);
        }
      })
    );
    const obs = logHyperTable(table);
    const rand = rng(seed);
    let cnt = 0;
    const cl = colLab.slice();
    for (let b = 0; b < B; b++) {
      for (let i = cl.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [cl[i], cl[j]] = [cl[j], cl[i]];
      }
      const t = Array.from({ length: R }, () => new Array(C).fill(0));
      for (let k = 0; k < rowLab.length; k++) t[rowLab[k]][cl[k]]++;
      if (logHyperTable(t) <= obs + 1e-7) cnt++;
    }
    return { p: (cnt + 1) / (B + 1), B, seed, test: "fisher_mc" };
  }
  /** Choix automatique pour une table R×C : Chi-2 si tous les effectifs attendus ≥ 5, sinon Fisher (exact 2×2 ou Monte-Carlo). */
  function contingencyTest(table) {
    const t = table.filter(r => sum(r) > 0);
    if (t.length < 2) return { p: NaN, note: "une seule modalité" };
    const cols = t[0].map((_, j) => j).filter(j => sum(t.map(r => r[j])) > 0);
    const tt = t.map(r => cols.map(j => r[j]));
    if (tt[0].length < 2) return { p: NaN, note: "un seul groupe renseigné" };
    const c = chi2(tt);
    if (c.minExpected >= 5) return { ...c, choix: "Effectifs attendus tous ≥ 5" };
    if (tt.length === 2 && tt[0].length === 2) return { ...fisher2x2(tt), choix: "Effectif attendu < 5 (tableau 2×2)" };
    return { ...fisherMC(tt), choix: "Effectif attendu < 5 (tableau R×C)" };
  }

  /* ---------- Proportions, concordance, associations ---------- */
  function wilson(k, n, conf = 0.95) {
    if (!n) return [NaN, NaN];
    const z = qnorm(1 - (1 - conf) / 2),
      p = k / n;
    const d = 1 + (z * z) / n;
    const c = (p + (z * z) / (2 * n)) / d,
      h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, c - h), Math.min(1, c + h)];
  }
  function lin(x0, y0) {
    const pr = x0.map((v, i) => [v, y0[i]]).filter(([a, b]) => isNum(a) && isNum(b));
    const n = pr.length;
    if (n < 3) return { n, ccc: NaN };
    const x = pr.map(p => p[0]),
      y = pr.map(p => p[1]);
    const mx = mean(x),
      my = mean(y);
    const sx2 = sum(x.map(v => (v - mx) ** 2)) / n,
      sy2 = sum(y.map(v => (v - my) ** 2)) / n,
      s12 = sum(x.map((v, i) => (v - mx) * (y[i] - my))) / n;
    const den = sx2 + sy2 + (mx - my) ** 2;
    if (den === 0) return { n, ccc: 1, r: 1, ciLo: 1, ciHi: 1 };
    const p = (2 * s12) / den;
    const r = sx2 > 0 && sy2 > 0 ? s12 / Math.sqrt(sx2 * sy2) : NaN;
    const u = (mx - my) / Math.pow(sx2 * sy2, 0.25);
    let ciLo = NaN,
      ciHi = NaN;
    if (Math.abs(p) < 1 && isNum(r) && r !== 0) {
      const sep = Math.sqrt(
        (((1 - r * r) * p * p * (1 - p * p)) / (r * r) + (2 * p ** 3 * (1 - p) * u * u) / r - (0.5 * p ** 4 * u ** 4) / (r * r)) / (n - 2)
      );
      const t = 0.5 * Math.log((1 + p) / (1 - p)),
        set = sep / (1 - p * p);
      ciLo = Math.tanh(t - 1.959964 * set);
      ciHi = Math.tanh(t + 1.959964 * set);
    }
    return { n, ccc: p, r, ciLo, ciHi };
  }
  function blandAltman(x0, y0) {
    const d = x0.map((v, i) => (isNum(v) && isNum(y0[i]) ? v - y0[i] : NaN)).filter(isNum);
    const n = d.length;
    if (n < 2) return { n };
    const b = mean(d),
      s = sd(d),
      tq = qt(0.975, n - 1);
    return {
      n,
      bias: b,
      sdDiff: s,
      loaLo: b - 1.96 * s,
      loaHi: b + 1.96 * s,
      biasLo: b - (tq * s) / Math.sqrt(n),
      biasHi: b + (tq * s) / Math.sqrt(n)
    };
  }
  function kappa(a0, b0) {
    const pr = a0.map((v, i) => [v, b0[i]]).filter(([a, b]) => a != null && a !== "" && b != null && b !== "");
    const n = pr.length;
    if (!n) return { n };
    const cats = [...new Set(pr.flat().map(String))];
    const po = pr.filter(([a, b]) => String(a) === String(b)).length / n;
    const pe = sum(cats.map(c => (pr.filter(p => String(p[0]) === c).length / n) * (pr.filter(p => String(p[1]) === c).length / n)));
    const k = pe < 1 ? (po - pe) / (1 - pe) : 1;
    const se = pe < 1 ? Math.sqrt((po * (1 - po)) / (n * (1 - pe) ** 2)) : 0;
    return { n, po, pe, kappa: k, ciLo: k - 1.96 * se, ciHi: k + 1.96 * se, cats };
  }
  function oddsRatio(a, b, c, d) {
    // a=exposé+événement, b=exposé sans, c=non exposé+événement, d=non exposé sans
    let cor = 0;
    if ([a, b, c, d].some(v => v === 0)) cor = 0.5;
    const A = a + cor,
      B = b + cor,
      C = c + cor,
      D = d + cor;
    const or = (A * D) / (B * C);
    const se = Math.sqrt(1 / A + 1 / B + 1 / C + 1 / D);
    return { or, ciLo: Math.exp(Math.log(or) - Z975 * se), ciHi: Math.exp(Math.log(or) + Z975 * se), corrected: cor > 0 };
  }
  function smd(a0, b0, binary = false) {
    if (binary) {
      const p1 = mean(a0),
        p2 = mean(b0);
      const s = Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / 2);
      return s > 0 ? (p1 - p2) / s : p1 === p2 ? 0 : p1 > p2 ? Infinity : -Infinity;
    }
    const a = nums(a0),
      b = nums(b0);
    const s = Math.sqrt((variance(a) + variance(b)) / 2);
    return s > 0 ? (mean(a) - mean(b)) / s : NaN;
  }

  /* ---------- Régression logistique (IRLS) ---------- */
  function solve(A, bvec) {
    // élimination de Gauss avec pivot partiel ; renvoie l'inverse si bvec absent
    const n = A.length;
    const M = A.map((r, i) => [...r, ...(bvec ? [bvec[i]] : Array.from({ length: n }, (_, j) => +(i === j)))]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      const piv = M[c][c];
      for (let j = c; j < M[c].length; j++) M[c][j] /= piv;
      for (let r = 0; r < n; r++)
        if (r !== c) {
          const f = M[r][c];
          if (f) for (let j = c; j < M[r].length; j++) M[r][j] -= f * M[c][j];
        }
    }
    return bvec ? M.map(r => r[n]) : M.map(r => r.slice(n));
  }
  function logistic(y, Xcols, names) {
    // y : 0/1 ; Xcols : tableau de colonnes numériques (sans constante) ; IRLS en boucles simples (sans allocations par itération)
    const rows = [];
    for (let i = 0; i < y.length; i++) {
      if (!isNum(y[i])) continue;
      let ok = true;
      for (const c of Xcols)
        if (!isNum(c[i])) {
          ok = false;
          break;
        }
      if (ok) rows.push(i);
    }
    const n = rows.length;
    const k = Xcols.length + 1;
    const Y = new Float64Array(n);
    const X = new Float64Array(n * k);
    rows.forEach((ri, i) => {
      Y[i] = y[ri];
      X[i * k] = 1;
      for (let j = 1; j < k; j++) X[i * k + j] = Xcols[j - 1][ri];
    });
    let beta = new Array(k).fill(0);
    let ll = -Infinity,
      it = 0,
      conv = false,
      sep = false;
    const p = new Float64Array(n);
    const eta = i => {
      let e = 0;
      for (let j = 0; j < k; j++) e += X[i * k + j] * beta[j];
      return e;
    };
    const llf = () => {
      let s2 = 0;
      for (let i = 0; i < n; i++) {
        const e = eta(i);
        s2 += Y[i] * e - (e > 30 ? e : Math.log1p(Math.exp(e)));
      }
      return s2;
    };
    const info = w => {
      const M = Array.from({ length: k }, () => new Array(k).fill(0));
      for (let i = 0; i < n; i++) {
        const wi = w[i];
        const o = i * k;
        for (let a = 0; a < k; a++) {
          const xa = X[o + a] * wi;
          if (!xa) continue;
          for (let b = a; b < k; b++) M[a][b] += xa * X[o + b];
        }
      }
      for (let a = 0; a < k; a++) for (let b = 0; b < a; b++) M[a][b] = M[b][a];
      return M;
    };
    const W = new Float64Array(n);
    for (it = 0; it < 50; it++) {
      for (let i = 0; i < n; i++) {
        p[i] = 1 / (1 + Math.exp(-eta(i)));
        W[i] = Math.max(p[i] * (1 - p[i]), 1e-10);
      }
      const grad = new Array(k).fill(0);
      for (let i = 0; i < n; i++) {
        const r = Y[i] - p[i];
        for (let a = 0; a < k; a++) grad[a] += X[i * k + a] * r;
      }
      const step = solve(info(W), grad);
      if (!step) {
        sep = true;
        break;
      }
      beta = beta.map((b, j) => b + step[j]);
      const ll2 = llf();
      if (Math.abs(ll2 - ll) < 1e-9) {
        ll = ll2;
        conv = true;
        break;
      }
      ll = ll2;
    }
    for (let i = 0; i < n; i++) {
      p[i] = 1 / (1 + Math.exp(-eta(i)));
      W[i] = p[i] * (1 - p[i]);
    }
    const cov = solve(info(W)) || null;
    let ev = 0;
    for (let i = 0; i < n; i++) ev += Y[i];
    const ybar = ev / n,
      ll0 = ev > 0 && ev < n ? ev * Math.log(ybar) + (n - ev) * Math.log(1 - ybar) : 0;
    const LR = 2 * (ll - ll0),
      pLR = 1 - pchisq(LR, k - 1);
    // séparation : prédictions dégénérées (p ≈ 0 ou 1 pour une part des observations) ou coefficient (hors constante) démesuré par rapport à son ES
    let degen = 0;
    for (let i = 0; i < n; i++) if (p[i] < 1e-8 || p[i] > 1 - 1e-8) degen++;
    const covOK = cov && beta.every((_, j) => isFinite(cov[j][j]) && cov[j][j] > 0);
    if (!covOK || degen > 0.05 * n || beta.some((b, j) => j > 0 && Math.abs(b) > 15 && Math.sqrt(cov[j][j]) > (5 * Math.abs(b)) / 15))
      sep = true;
    const coefs = beta.map((b, j) => {
      const se = cov ? Math.sqrt(cov[j][j]) : NaN;
      return {
        name: j ? names[j - 1] : "(constante)",
        b,
        se,
        or: Math.exp(b),
        ciLo: Math.exp(b - Z975 * se),
        ciHi: Math.exp(b + Z975 * se),
        p: 2 * (1 - pnorm(Math.abs(b / se)))
      };
    });
    let auc = NaN;
    const npos = ev,
      nneg = n - ev;
    if (npos && nneg) {
      const rk = ranks(Array.from(p)).r;
      let rs = 0;
      for (let i = 0; i < n; i++) if (Y[i] === 1) rs += rk[i];
      auc = (rs - (npos * (npos + 1)) / 2) / (npos * nneg);
    }
    const minClass = Math.min(ev, n - ev);
    return {
      n,
      events: ev,
      minClass,
      epv: minClass / (k - 1),
      coefs,
      ll,
      LR,
      pLR,
      auc,
      converged: conv && !sep,
      separation: sep,
      iterations: it
    };
  }

  /* ---------- Conditions d'application et tailles d'effet (à la manière de jamovi) ---------- */
  function levene(groups0) {
    // Brown-Forsythe (centrage sur la médiane), comme scipy.stats.levene(center="median")
    const g = groups0.map(nums).filter(x => x.length >= 1);
    if (g.length < 2 || sum(g.map(x => x.length)) - g.length < 1) return { p: NaN };
    const z = g.map(x => {
      const md = median(x);
      return x.map(v => Math.abs(v - md));
    });
    return { ...anova(z), test: "levene" };
  }
  function cohenD(a0, b0) {
    const a = nums(a0),
      b = nums(b0);
    const n1 = a.length,
      n2 = b.length;
    const sp = Math.sqrt(((n1 - 1) * variance(a) + (n2 - 1) * variance(b)) / (n1 + n2 - 2));
    return (mean(a) - mean(b)) / sp;
  }
  function rankBiserial(a0, b0) {
    const r = mannWhitney(a0, b0);
    const n1 = nums(a0).length,
      n2 = nums(b0).length;
    return (2 * r.U) / (n1 * n2) - 1;
  }
  function etaSq(groups0) {
    const g = groups0.map(nums).filter(x => x.length);
    const all = g.flat(),
      gm = mean(all);
    const sst = sum(all.map(v => (v - gm) ** 2));
    const ssb = sum(g.map(x => x.length * (mean(x) - gm) ** 2));
    return sst > 0 ? ssb / sst : NaN;
  }
  function epsilonSq(groups0) {
    const k = kruskal(groups0);
    const n = groups0.map(nums).flat().length;
    return k.H / ((n * n - 1) / (n + 1));
  }
  function cramerV(table0) {
    const t1 = table0.filter(r => sum(r) > 0);
    if (!t1.length) return NaN;
    const cj = t1[0].map((_, j) => j).filter(j => sum(t1.map(r => r[j])) > 0);
    const table = t1.map(r => cj.map(j => r[j]));
    const c = chi2(table);
    const N = sum(table.flat());
    const m = Math.min(table.length, table[0].length) - 1;
    return m > 0 ? Math.sqrt(c.chi2 / (N * m)) : NaN;
  }

  /* ---------- Données appariées et mesures répétées ---------- */
  function pairs(x0, y0) {
    const x = [],
      y = [];
    for (let i = 0; i < x0.length; i++)
      if (isNum(x0[i]) && isNum(y0[i])) {
        x.push(x0[i]);
        y.push(y0[i]);
      }
    return [x, y];
  }
  function pairedT(x0, y0) {
    // t apparié (x − y)
    const [x, y] = pairs(x0, y0);
    const d = x.map((v, i) => v - y[i]);
    const n = d.length;
    if (n < 2) return { n, p: NaN, note: "moins de 2 paires" };
    const m = mean(d),
      s = sd(d);
    if (!(s > 0)) return { n, p: m === 0 ? 1 : 0, t: m === 0 ? 0 : Infinity, df: n - 1, diff: m, note: "différences constantes" };
    const se = s / Math.sqrt(n),
      t = m / se,
      tq = qt(0.975, n - 1);
    return {
      n,
      t,
      df: n - 1,
      p: 2 * (1 - pt(Math.abs(t), n - 1)),
      diff: m,
      sdDiff: s,
      ciLo: m - tq * se,
      ciHi: m + tq * se,
      dz: m / s,
      test: "paired_t"
    };
  }
  function wilcoxonSR(x0, y0) {
    // rangs signés de Wilcoxon (zéros écartés, méthode « wilcox ») ; exact si n ≤ 50 sans ex æquo ni zéro (scipy « auto »)
    const [x, y] = pairs(x0, y0);
    const d0 = x.map((v, i) => v - y[i]);
    const zeros = d0.filter(v => v === 0).length;
    const d = d0.filter(v => v !== 0);
    const n = d.length;
    if (n < 1) return { n: 0, zeros, p: NaN, note: "aucune différence non nulle" };
    const { r, ties } = ranks(d.map(Math.abs));
    let wp = 0;
    d.forEach((v, i) => {
      if (v > 0) wp += r[i];
    });
    const tot = (n * (n + 1)) / 2,
      wm = tot - wp,
      W = Math.min(wp, wm);
    const rrb = (wp - wm) / tot;
    if (!ties.length && !zeros && n <= 50) {
      const c = new Array(tot + 1).fill(0);
      c[0] = 1;
      for (let k = 1; k <= n; k++) for (let s2 = tot; s2 >= k; s2--) c[s2] += c[s2 - k];
      const all = 2 ** n;
      let lo = 0;
      for (let s2 = 0; s2 <= W; s2++) lo += c[s2];
      return { n, zeros, V: wp, W, p: Math.min(1, (2 * lo) / all), method: "exact", rrb, test: "wilcoxon" };
    }
    const mu = (n * (n + 1)) / 4,
      v = (n * (n + 1) * (2 * n + 1)) / 24 - sum(ties.map(t => t ** 3 - t)) / 48;
    const z = (W - mu) / Math.sqrt(v);
    return { n, zeros, V: wp, W, z, p: Math.min(1, 2 * pnorm(z)), method: "asymptotique (correction des ex æquo)", rrb, test: "wilcoxon" };
  }
  function mcnemar(x0, y0) {
    // x, y : 0/1 appariés ; exact (binomial) si b + c < 25, sinon χ² avec correction de continuité
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      n = 0;
    for (let i = 0; i < x0.length; i++) {
      const u = x0[i],
        v = y0[i];
      if (!isNum(u) || !isNum(v)) continue;
      n++;
      if (u && v) a++;
      else if (u && !v) b++;
      else if (!u && v) c++;
      else d++;
    }
    const m = b + c;
    if (!m) return { n, a, b, c, d, p: 1, note: "aucune paire discordante", test: "mcnemar" };
    if (m < 25) {
      const k = Math.min(b, c);
      return { n, a, b, c, d, p: Math.min(1, 2 * J.binomial.cdf(k, m, 0.5)), method: "exact", test: "mcnemar" };
    }
    const x2 = b === c ? 0 : (Math.abs(b - c) - 1) ** 2 / m;
    /* comme mcnemar.test (R) : pas de correction quand b = c */ return {
      n,
      a,
      b,
      c,
      d,
      chi2: x2,
      df: 1,
      p: 1 - pchisq(x2, 1),
      method: "χ² (correction de continuité)",
      test: "mcnemar"
    };
  }
  function completeRows(cols) {
    const n = cols[0].length,
      out = [];
    for (let i = 0; i < n; i++) {
      const r = cols.map(c => c[i]);
      if (r.every(isNum)) out.push(r);
    }
    return out;
  }
  function friedman(cols) {
    // cols : k mesures (même ordre de sujets) ; cas complets ; correction des ex æquo (comme scipy et R)
    const M = completeRows(cols),
      n = M.length,
      k = cols.length;
    if (n < 2 || k < 2) return { n, k, p: NaN, note: "effectif insuffisant" };
    const Rj = new Array(k).fill(0);
    let tc = 0;
    for (const row of M) {
      const { r, ties } = ranks(row);
      r.forEach((v, j) => (Rj[j] += v));
      tc += sum(ties.map(t => t ** 3 - t));
    }
    let Q = (12 / (n * k * (k + 1))) * sum(Rj.map(v => v * v)) - 3 * n * (k + 1);
    const C = 1 - tc / (n * k * (k * k - 1));
    Q = C > 0 ? Q / C : NaN;
    return { n, k, Q, df: k - 1, p: 1 - pchisq(Q, k - 1), W: Q / (n * (k - 1)), test: "friedman" };
  }
  function cochranQ(cols) {
    // cols : k mesures binaires 0/1 ; cas complets
    const M = completeRows(cols),
      n = M.length,
      k = cols.length;
    if (n < 2 || k < 2) return { n, k, p: NaN, note: "effectif insuffisant" };
    const Cj = new Array(k).fill(0);
    let N = 0,
      sR2 = 0;
    for (const row of M) {
      const ri = sum(row);
      N += ri;
      sR2 += ri * ri;
      row.forEach((v, j) => (Cj[j] += v));
    }
    const den = k * N - sR2;
    if (den === 0) return { n, k, Q: NaN, df: k - 1, p: NaN, note: "aucune variation intra-individuelle", test: "cochran" };
    const Q = ((k - 1) * (k * sum(Cj.map(v => v * v)) - N * N)) / den;
    return { n, k, Q, df: k - 1, p: 1 - pchisq(Q, k - 1), test: "cochran" };
  }
  function det(A) {
    const n = A.length;
    const M = A.map(r => r.slice());
    let d = 1;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) return 0;
      if (p !== c) {
        [M[c], M[p]] = [M[p], M[c]];
        d = -d;
      }
      d *= M[c][c];
      for (let r = c + 1; r < n; r++) {
        const f = M[r][c] / M[c][c];
        for (let j = c; j < n; j++) M[r][j] -= f * M[c][j];
      }
    }
    return d;
  }
  function rmAnova(cols) {
    // ANOVA à mesures répétées (un facteur intra-sujet) ; test de sphéricité de Mauchly ; corrections de Greenhouse-Geisser et Huynh-Feldt
    const M = completeRows(cols),
      n = M.length,
      k = cols.length;
    if (n < 3 || k < 2) return { n, k, p: NaN, note: "effectif insuffisant" };
    const gm = mean(M.flat());
    const cm = cols.map((_, j) => mean(M.map(r => r[j])));
    const sm = M.map(mean);
    const ssT = n * sum(cm.map(v => (v - gm) ** 2)),
      ssS = k * sum(sm.map(v => (v - gm) ** 2));
    let ssTot = 0;
    for (const r of M) for (const v of r) ssTot += (v - gm) ** 2;
    const ssE = ssTot - ssT - ssS,
      df1 = k - 1,
      df2 = (n - 1) * (k - 1);
    const F = ssT / df1 / (ssE / df2);
    const p = 1 - pf(F, df1, df2);
    const out = { n, k, F, df1, df2, p, etaP: ssT / (ssT + ssE), means: cm, test: "rm_anova", ss: { time: ssT, subj: ssS, err: ssE } };
    if (k > 2) {
      // contrastes orthonormés (Helmert normalisés)
      const Cn = [];
      for (let j = 1; j < k; j++) {
        const v = new Array(k).fill(0);
        for (let i = 0; i < j; i++) v[i] = 1;
        v[j] = -j;
        const nr = Math.sqrt(sum(v.map(x => x * x)));
        Cn.push(v.map(x => x / nr));
      }
      const Yc = M.map(r => Cn.map(c => sum(c.map((cc, i) => cc * r[i]))));
      const q = k - 1;
      const mu = Array.from({ length: q }, (_, a) => mean(Yc.map(r => r[a])));
      const Sg = Array.from({ length: q }, (_, a) =>
        Array.from({ length: q }, (_, b) => sum(Yc.map(r => (r[a] - mu[a]) * (r[b] - mu[b]))) / (n - 1))
      );
      const tr = sum(Sg.map((r, i) => r[i]));
      let tr2 = 0;
      for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) tr2 += Sg[a][b] * Sg[b][a];
      const gg = Math.min(1, (tr * tr) / (q * tr2));
      const hf = Math.min(1, (n * q * gg - 2) / (q * (n - 1 - q * gg)));
      let Wm = NaN,
        pM = NaN;
      if (n > q) {
        const dt = det(Sg);
        Wm = dt / Math.pow(tr / q, q);
        const nd = n - 1,
          f = 1 - (2 * q * q + q + 2) / (6 * q * nd);
        const x2 = -nd * f * Math.log(Wm);
        const dfm = (q * (q + 1)) / 2 - 1; // comme mauchly.test (R), correction du second ordre comprise
        const w2 = ((q + 2) * (q - 1) * (q - 2) * (2 * q ** 3 + 6 * q * q + 3 * k + 2)) / (288 * (nd * q * f) ** 2);
        const P1 = 1 - pchisq(x2, dfm),
          P2 = 1 - pchisq(x2, dfm + 4);
        pM = P1 + w2 * (P2 - P1);
      }
      Object.assign(out, { mauchlyW: Wm, mauchlyP: pM, gg, hf, pGG: 1 - pf(F, df1 * gg, df2 * gg), pHF: 1 - pf(F, df1 * hf, df2 * hf) });
    }
    return out;
  }
  /** Modèle linéaire mixte à intercept aléatoire (REML), y_ij = X_ij β + u_i + e_ij.
   *  X : lignes de la matrice de plan (constante incluse) ; subj : identifiant du sujet par ligne ; terms : [{name, cols:[indices]}].
   *  Tests de Wald F par terme ; ddl « inter/intra » (comme nlme::lme) : terme variant à l'intérieur des sujets → N − n_sujets − p_intra, sinon n_sujets − p_inter − 1. */
  function lmm(y, X, subj, terms) {
    const p = X[0] ? X[0].length : 0;
    const idx = new Map();
    const S2 = [];
    for (let r = 0; r < y.length; r++) {
      if (!isNum(y[r]) || !X[r].every(isNum) || subj[r] === null || subj[r] === undefined || subj[r] === "") continue;
      const k = String(subj[r]);
      let g = idx.get(k);
      if (g === undefined) {
        g = S2.length;
        idx.set(k, g);
        S2.push({ n: 0, XtX: new Float64Array(p * p), Xty: new Float64Array(p), s: new Float64Array(p), t: 0, yy: 0, rows: [] });
      }
      const G = S2[g],
        x = X[r],
        yv = y[r];
      G.n++;
      G.t += yv;
      G.yy += yv * yv;
      G.rows.push(r);
      for (let a = 0; a < p; a++) {
        G.s[a] += x[a];
        G.Xty[a] += x[a] * yv;
        for (let b = 0; b < p; b++) G.XtX[a * p + b] += x[a] * x[b];
      }
    }
    const N = S2.reduce((s3, g) => s3 + g.n, 0),
      m = S2.length;
    if (m < 2 || N - p < 1) return { error: "effectif insuffisant", N, m };
    const within = new Array(p).fill(false);
    for (const g of S2)
      for (let a = 0; a < p; a++) if (!within[a] && g.rows.some(r => Math.abs(X[r][a] - X[g.rows[0]][a]) > 1e-12)) within[a] = true;
    const build = gam => {
      const Mx = Array.from({ length: p }, () => new Array(p).fill(0)),
        b = new Array(p).fill(0);
      let yAy = 0,
        ld = 0;
      for (const g of S2) {
        const c = gam / (1 + g.n * gam);
        ld += Math.log(1 + g.n * gam);
        yAy += g.yy - c * g.t * g.t;
        for (let a = 0; a < p; a++) {
          b[a] += g.Xty[a] - c * g.s[a] * g.t;
          const ra = Mx[a];
          for (let bb = 0; bb < p; bb++) ra[bb] += g.XtX[a * p + bb] - c * g.s[a] * g.s[bb];
        }
      }
      return { Mx, b, yAy, ld };
    };
    const prof = th => {
      const gam = Math.exp(th);
      const { Mx, b, yAy, ld } = build(gam);
      const beta = solve(Mx, b);
      if (!beta) return { ll: -Infinity };
      const rss = yAy - sum(beta.map((v, i) => v * b[i]));
      const s2 = rss / (N - p);
      const dM = det(Mx);
      if (!(s2 > 0) || !(dM > 0)) return { ll: -Infinity };
      return { ll: -0.5 * ((N - p) * Math.log(s2) + ld + Math.log(dM)), beta, s2, Mx, gam };
    };
    let bt = -20,
      bl = -Infinity;
    for (let th = -20; th <= 8; th += 0.5) {
      const v = prof(th).ll;
      if (v > bl) {
        bl = v;
        bt = th;
      }
    }
    let lo = Math.max(-20, bt - 0.5),
      hi = Math.min(8, bt + 0.5);
    const gr = (Math.sqrt(5) - 1) / 2;
    let c1 = hi - gr * (hi - lo),
      c2 = lo + gr * (hi - lo),
      f1 = prof(c1).ll,
      f2 = prof(c2).ll;
    for (let it = 0; it < 80 && hi - lo > 1e-9; it++) {
      if (f1 > f2) {
        hi = c2;
        c2 = c1;
        f2 = f1;
        c1 = hi - gr * (hi - lo);
        f1 = prof(c1).ll;
      } else {
        lo = c1;
        c1 = c2;
        f1 = f2;
        c2 = lo + gr * (hi - lo);
        f2 = prof(c2).ll;
      }
    }
    const best = prof((lo + hi) / 2);
    if (!best.beta) return { error: "modèle non estimable (colonnes colinéaires ?)", N, m };
    const inv = solve(best.Mx);
    const cov = inv.map(r => r.map(v => v * best.s2));
    const tau2 = best.gam * best.s2;
    const pw = within.filter((w, i) => w && i > 0).length,
      pb = within.filter((w, i) => !w && i > 0).length;
    const dfW = N - m - pw,
      dfB = m - pb - 1;
    const wald = cols => {
      const q = cols.length;
      const bT = cols.map(i => best.beta[i]);
      const V = cols.map(i => cols.map(j => cov[i][j]));
      const Vi = solve(V);
      if (!Vi) return { F: NaN, p: NaN, q };
      const F = sum(bT.map((v, a) => v * sum(bT.map((w, b) => Vi[a][b] * w)))) / q;
      const inner = cols.some(i => within[i]);
      const df = inner ? dfW : dfB;
      return { F, q, df, p: 1 - pf(F, q, df) };
    };
    const tests = (terms || []).map(t => ({ name: t.name, ...wald(t.cols) }));
    const coefs = best.beta.map((b, i) => {
      const se = Math.sqrt(cov[i][i]);
      const df = within[i] || i === 0 ? dfW : dfB;
      return { b, se, df, t: b / se, p: 2 * (1 - pt(Math.abs(b / se), df)) };
    });
    return {
      N,
      m,
      p,
      beta: best.beta,
      cov,
      sigma2: best.s2,
      tau2,
      icc: tau2 / (tau2 + best.s2),
      reml: best.ll,
      tests,
      coefs,
      dfW,
      dfB,
      within,
      test: "lmm"
    };
  }

  /* ---------- Divers ---------- */
  function fdBins(a) {
    const x = nums(a);
    const n = x.length;
    if (n < 2) return 10;
    const iqr = quantile(x, 0.75) - quantile(x, 0.25);
    const w = (2 * iqr) / Math.cbrt(n);
    const mmx = mnmx(x);
    const r = mmx[1] - mmx[0];
    return w > 0 ? Math.max(5, Math.min(60, Math.ceil(r / w))) : Math.min(30, Math.max(5, Math.ceil(Math.sqrt(n))));
  }

  return {
    isNum,
    nums,
    sum,
    mean,
    sd,
    variance,
    acf1,
    quantile,
    median,
    describe,
    medianCI,
    shapiroWilk,
    tTest,
    mannWhitney,
    anova,
    kruskal,
    chi2,
    fisher2x2,
    fisherMC,
    contingencyTest,
    wilson,
    lin,
    blandAltman,
    kappa,
    oddsRatio,
    smd,
    logistic,
    ranks,
    fdBins,
    pnorm,
    qnorm,
    qt,
    pt,
    pf,
    rng,
    Z975,
    solve,
    minmax: mnmx,
    levene,
    cohenD,
    rankBiserial,
    etaSq,
    epsilonSq,
    cramerV,
    welchAnova,
    pairedT,
    wilcoxonSR,
    mcnemar,
    friedman,
    cochranQ,
    rmAnova,
    lmm,
    pchisq,
    lgamma,
    det,
    J
  };
})();
if (typeof module !== "undefined") module.exports = S;
