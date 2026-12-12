// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Classification non supervisée : k-means (Lloyd, k-means++), classification hiérarchique (Ward, complet, moyen, simple ;
   algorithme de la chaîne des plus proches voisins), mélanges gaussiens (EM, covariances pleines), DBSCAN, k-médoïdes (PAM,
   distance de Gower pour les variables mixtes), indices de qualité (silhouette, Calinski-Harabasz, Davies-Bouldin), indice de
   Rand ajusté, stabilité par bootstrap (Jaccard), analyse en composantes principales et projection UMAP (bibliothèque umap-js).
   Vérifié contre scikit-learn, scipy et R (cluster) : voir tests/moteur/gen_cluster.js.
   ===================================================================== */
const CL = (() => {
  const PGX = typeof PG !== "undefined" ? PG : { task: () => null, step() {}, done() {}, note() {} };
  const TTp = typeof T === "function" ? T : a => a;
  const SS = typeof S !== "undefined" ? S : require("./10_stats.js");
  const sq = x => x * x;
  const d2 = (a, b) => {
    let s = 0;
    for (let j = 0; j < a.length; j++) {
      const t = a[j] - b[j];
      s += t * t;
    }
    return s;
  };

  /* ---------------- k-means ---------------- */
  function kmeansPP(Z, k, r) {
    const n = Z.length;
    const C = [Z[Math.floor(r() * n)].slice()];
    const D = Z.map(z => d2(z, C[0]));
    const nTrials = 2 + Math.floor(Math.log(k));
    while (C.length < k) {
      let tot = D.reduce((a, b) => a + b, 0);
      let best = null,
        bestPot = Infinity;
      for (let t = 0; t < nTrials; t++) {
        let u = r() * tot,
          i = 0;
        while (i < n - 1 && u >= D[i]) {
          u -= D[i];
          i++;
        }
        let pot = 0;
        const nd = Z.map((z, q) => Math.min(D[q], d2(z, Z[i])));
        for (const v of nd) pot += v;
        if (pot < bestPot) {
          bestPot = pot;
          best = { i, nd };
        }
      }
      C.push(Z[best.i].slice());
      for (let q = 0; q < n; q++) D[q] = best.nd[q];
    }
    return C;
  }
  function lloyd(Z, C0, maxIter = 300) {
    const n = Z.length,
      k = C0.length,
      p = Z[0].length;
    let C = C0.map(c => c.slice());
    const lab = new Int32Array(n).fill(-1);
    let it = 0;
    for (it = 1; it <= maxIter; it++) {
      let changed = 0;
      for (let i = 0; i < n; i++) {
        let b = 0,
          bd = Infinity;
        for (let c = 0; c < k; c++) {
          const v = d2(Z[i], C[c]);
          if (v < bd) {
            bd = v;
            b = c;
          }
        }
        if (lab[i] !== b) {
          lab[i] = b;
          changed++;
        }
      }
      const S = Array.from({ length: k }, () => new Float64Array(p)),
        N = new Int32Array(k);
      for (let i = 0; i < n; i++) {
        N[lab[i]]++;
        const s = S[lab[i]];
        for (let j = 0; j < p; j++) s[j] += Z[i][j];
      }
      const NC = C.map((c, q) => (N[q] ? Array.from(S[q], v => v / N[q]) : c));
      let shift = 0;
      NC.forEach((c, q) => {
        shift += d2(c, C[q]);
      });
      C = NC;
      if (!changed || shift === 0) break;
    }
    let inertia = 0;
    for (let i = 0; i < n; i++) inertia += d2(Z[i], C[lab[i]]);
    return { labels: Array.from(lab), centers: C, inertia, iterations: it };
  }
  function kmeans(Z, k, o = {}) {
    const r = SS.rng(o.seed || 20240101);
    let best = null;
    if (o.init) return lloyd(Z, o.init, o.maxIter);
    for (let t = 0; t < (o.nInit || 10); t++) {
      const f = lloyd(Z, kmeansPP(Z, k, r), o.maxIter);
      if (!best || f.inertia < best.inertia - 1e-12) best = f;
    }
    return best;
  }

  /* ---------------- classification hiérarchique (chaîne des plus proches voisins, formules de Lance-Williams) ---------------- */
  function hclust(Z, method = "ward", Din = null) {
    const n = Din ? Din.n : Z.length;
    const idx = (i, j) => (i < j ? n * i - (i * (i + 1)) / 2 + j - i - 1 : n * j - (j * (j + 1)) / 2 + i - j - 1);
    const D = new Float64Array((n * (n - 1)) / 2);
    if (Din) D.set(Din.d);
    else
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const v = d2(Z[i], Z[j]);
          D[idx(i, j)] = method === "ward" ? v : Math.sqrt(v);
        }
    if (Din && method === "ward") for (let q = 0; q < D.length; q++) D[q] = D[q] * D[q];
    const size = new Int32Array(n).fill(1),
      alive = new Uint8Array(n).fill(1);
    const merges = [];
    const chain = [];
    let remaining = n;
    while (remaining > 1) {
      if (!chain.length) {
        let a = 0;
        while (!alive[a]) a++;
        chain.push(a);
      }
      while (true) {
        const a = chain[chain.length - 1];
        const prev = chain.length > 1 ? chain[chain.length - 2] : -1;
        let b = -1,
          bd = Infinity;
        if (prev >= 0) {
          b = prev;
          bd = D[idx(a, prev)];
        }
        for (let x = 0; x < n; x++) {
          if (!alive[x] || x === a) continue;
          const v = D[idx(a, x)];
          if (v < bd) {
            bd = v;
            b = x;
          }
        }
        if (b === prev) {
          chain.pop();
          chain.pop();
          const [i, j] = a < b ? [a, b] : [b, a];
          const si = size[i],
            sj = size[j];
          for (let x = 0; x < n; x++) {
            if (!alive[x] || x === i || x === j) continue;
            const dix = D[idx(i, x)],
              djx = D[idx(j, x)],
              sx = size[x];
            let v;
            if (method === "ward") v = ((si + sx) * dix + (sj + sx) * djx - sx * bd) / (si + sj + sx);
            else if (method === "complete") v = Math.max(dix, djx);
            else if (method === "single") v = Math.min(dix, djx);
            else v = (si * dix + sj * djx) / (si + sj);
            D[idx(i, x)] = v;
          }
          alive[j] = 0;
          size[i] = si + sj;
          merges.push({ a: i, b: j, h: method === "ward" ? Math.sqrt(Math.max(0, bd)) : bd });
          remaining--;
          break;
        }
        chain.push(b);
      }
    }
    merges.sort((x, y) => x.h - y.h);
    return { merges, n };
  }
  /** Coupe l'arbre en k groupes (union des k − 1 dernières fusions retirées), groupes numérotés dans l'ordre d'apparition. */
  function cutTree(H, k) {
    const n = H.n;
    const par = Array.from({ length: n }, (_, i) => i);
    const find = x => {
      while (par[x] !== x) {
        par[x] = par[par[x]];
        x = par[x];
      }
      return x;
    };
    H.merges.slice(0, n - k).forEach(m => {
      par[find(m.b)] = find(m.a);
    });
    const map = new Map();
    return Array.from({ length: n }, (_, i) => {
      const r = find(i);
      if (!map.has(r)) map.set(r, map.size);
      return map.get(r);
    });
  }

  /* ---------------- mélanges gaussiens (EM, covariances pleines, régularisation 1e-6 comme scikit-learn) ---------------- */
  function cholesky(A) {
    const n = A.length;
    const L = A.map(() => new Array(n).fill(0));
    for (let i = 0; i < n; i++)
      for (let j = 0; j <= i; j++) {
        let s = A[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) {
          if (!(s > 0)) return null;
          L[i][i] = Math.sqrt(s);
        } else L[i][j] = s / L[j][j];
      }
    return L;
  }
  function gmm(Z, k, o = {}) {
    const n = Z.length,
      p = Z[0].length;
    const reg = o.reg ?? 1e-6,
      tol = o.tol ?? 1e-3,
      maxIter = o.maxIter ?? 100;
    let lab = o.initLabels || kmeans(Z, k, { seed: o.seed, nInit: 1 }).labels;
    let resp = Array.from({ length: n }, (_, i) => {
      const r = new Float64Array(k);
      r[lab[i]] = 1;
      return r;
    });
    let w, mu, cov, Ls;
    const mstep = () => {
      const Nk = new Float64Array(k);
      for (const r of resp) for (let c = 0; c < k; c++) Nk[c] += r[c] + 10 * Number.EPSILON;
      w = Array.from(Nk, v => v / n);
      mu = Array.from({ length: k }, (_, c) => {
        const m = new Array(p).fill(0);
        for (let i = 0; i < n; i++) {
          const rc = resp[i][c];
          if (rc) for (let j = 0; j < p; j++) m[j] += rc * Z[i][j];
        }
        return m.map(v => v / Nk[c]);
      });
      cov = Array.from({ length: k }, (_, c) => {
        const C = Array.from({ length: p }, () => new Array(p).fill(0));
        for (let i = 0; i < n; i++) {
          const rc = resp[i][c];
          if (!rc) continue;
          for (let a = 0; a < p; a++) {
            const da = Z[i][a] - mu[c][a];
            for (let b = 0; b <= a; b++) C[a][b] += rc * da * (Z[i][b] - mu[c][b]);
          }
        }
        for (let a = 0; a < p; a++) {
          for (let b = 0; b <= a; b++) {
            C[a][b] /= Nk[c];
            C[b][a] = C[a][b];
          }
          C[a][a] += reg;
        }
        return C;
      });
      Ls = cov.map(cholesky);
    };
    const logp = () => {
      const out = [];
      let ll = 0;
      for (let i = 0; i < n; i++) {
        const lp = new Float64Array(k);
        for (let c = 0; c < k; c++) {
          const L = Ls[c];
          const z = new Array(p);
          let ld = 0;
          for (let a = 0; a < p; a++) {
            let s = Z[i][a] - mu[c][a];
            for (let b = 0; b < a; b++) s -= L[a][b] * z[b];
            z[a] = s / L[a][a];
            ld += Math.log(L[a][a]);
          }
          lp[c] = Math.log(w[c]) - 0.5 * p * Math.log(2 * Math.PI) - ld - 0.5 * z.reduce((s2, v) => s2 + v * v, 0);
        }
        const mx = Math.max(...lp);
        let se = 0;
        for (let c = 0; c < k; c++) se += Math.exp(lp[c] - mx);
        const lse = mx + Math.log(se);
        ll += lse;
        out.push(Array.from(lp, v => Math.exp(v - lse)));
      }
      return { resp: out, ll: ll / n };
    };
    if (o.init) {
      w = o.init.weights;
      mu = o.init.means;
      cov = o.init.covs;
      Ls = cov.map(cholesky);
    } else mstep();
    let prev = -Infinity,
      it = 0,
      conv = false,
      E;
    for (it = 1; it <= maxIter; it++) {
      E = logp();
      resp = E.resp;
      mstep();
      if (Math.abs(E.ll - prev) < tol) {
        conv = true;
        break;
      }
      prev = E.ll;
    }
    E = logp();
    const npar = k - 1 + k * p + (k * p * (p + 1)) / 2;
    const labels = E.resp.map(r => {
      let b = 0;
      for (let c = 1; c < k; c++) if (r[c] > r[b]) b = c;
      return b;
    });
    return {
      labels,
      weights: w,
      means: mu,
      covs: cov,
      ll: E.ll * n,
      bic: -2 * E.ll * n + npar * Math.log(n),
      aic: -2 * E.ll * n + 2 * npar,
      iterations: it,
      converged: conv,
      resp: E.resp
    };
  }

  /* ---------------- DBSCAN (même ordre de parcours que scikit-learn) ---------------- */
  function dbscan(Z, eps, minPts) {
    const n = Z.length,
      e2 = eps * eps;
    const nb = Array.from({ length: n }, (_, i) => {
      const a = [];
      for (let j = 0; j < n; j++) if (d2(Z[i], Z[j]) <= e2) a.push(j);
      return a;
    });
    const core = nb.map(a => a.length >= minPts);
    const lab = new Array(n).fill(-1);
    let c = 0;
    for (let i = 0; i < n; i++) {
      if (lab[i] !== -1 || !core[i]) continue;
      const st = [i];
      while (st.length) {
        const q = st.pop();
        if (lab[q] !== -1) continue;
        lab[q] = c;
        if (core[q]) for (const v of nb[q]) if (lab[v] === -1) st.push(v);
      }
      c++;
    }
    return { labels: lab, nClusters: c, nNoise: lab.filter(v => v === -1).length };
  }

  /* ---------------- distance de Gower (comme cluster::daisy) et k-médoïdes (PAM : BUILD puis SWAP, comme cluster::pam) ---------------- */
  /** cols : [{ type: "num" | "cat", x: [] }] (NaN / null = manquant). Retourne { n, d } (triangle supérieur, ligne par ligne). */
  function gower(cols) {
    const n = cols[0].x.length;
    const rng = cols.map(c => {
      if (c.type !== "num") return 1;
      const v = c.x.filter(Number.isFinite);
      return Math.max(...v) - Math.min(...v) || 1;
    });
    const d = new Float64Array((n * (n - 1)) / 2);
    let q = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        let s = 0,
          w = 0;
        for (let c = 0; c < cols.length; c++) {
          const a = cols[c].x[i],
            b = cols[c].x[j];
          if (cols[c].type === "num") {
            if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
            s += Math.abs(a - b) / rng[c];
          } else {
            if (a === null || b === null || a === undefined || b === undefined) continue;
            s += a === b ? 0 : 1;
          }
          w++;
        }
        d[q++] = w ? s / w : NaN;
      }
    return { n, d };
  }
  function distFromZ(Z) {
    const n = Z.length;
    const d = new Float64Array((n * (n - 1)) / 2);
    let q = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) d[q++] = Math.sqrt(d2(Z[i], Z[j]));
    return { n, d };
  }
  const dget = (D, i, j) =>
    i === j ? 0 : i < j ? D.d[D.n * i - (i * (i + 1)) / 2 + j - i - 1] : D.d[D.n * j - (j * (j + 1)) / 2 + i - j - 1];
  function pam(D, k) {
    const n = D.n;
    const med = [];
    const isMed = new Uint8Array(n);
    const near = new Float64Array(n).fill(Infinity);
    // BUILD
    for (let m = 0; m < k; m++) {
      let best = -1,
        bg = -Infinity;
      for (let c = 0; c < n; c++) {
        if (isMed[c]) continue;
        let g = 0;
        for (let i = 0; i < n; i++) {
          if (isMed[i]) continue;
          const v = near[i] - dget(D, i, c);
          if (v > 0) g += v;
        }
        if (m === 0) g = -[...Array(n).keys()].reduce((s, i) => s + dget(D, i, c), 0);
        if (g > bg) {
          bg = g;
          best = c;
        }
      }
      med.push(best);
      isMed[best] = 1;
      for (let i = 0; i < n; i++) near[i] = Math.min(near[i], dget(D, i, best));
    }
    // SWAP
    const assign = () => {
      const d1 = new Float64Array(n),
        d2b = new Float64Array(n),
        l = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        let a = Infinity,
          b = Infinity,
          la = 0;
        med.forEach((m, q) => {
          const v = dget(D, i, m);
          if (v < a) {
            b = a;
            a = v;
            la = q;
          } else if (v < b) b = v;
        });
        d1[i] = a;
        d2b[i] = b;
        l[i] = la;
      }
      return { d1, d2b, l };
    };
    let A = assign();
    for (let it = 0; it < 1000; it++) {
      let best = { dt: -1e-12 }; // T < 0 : amélioration
      for (let q = 0; q < k; q++)
        for (let h = 0; h < n; h++) {
          if (isMed[h]) continue;
          let T = 0;
          for (let j = 0; j < n; j++) {
            const djh = dget(D, j, h);
            if (A.l[j] === q) T += Math.min(djh, A.d2b[j]) - A.d1[j];
            else if (djh < A.d1[j]) T += djh - A.d1[j];
          }
          if (T < best.dt) best = { dt: T, q, h };
        }
      if (best.q === undefined) break;
      isMed[med[best.q]] = 0;
      med[best.q] = best.h;
      isMed[best.h] = 1;
      A = assign();
    }
    const cost = A.d1.reduce((a, b) => a + b, 0);
    return { labels: Array.from(A.l), medoids: med.slice(), cost };
  }

  /* ---------------- indices de qualité ---------------- */
  function silhouette(D, lab) {
    const n = D.n;
    const ks = [...new Set(lab.filter(v => v >= 0))];
    if (ks.length < 2) return { mean: NaN, s: [] };
    const s = new Array(n).fill(NaN);
    const cnt = new Map();
    lab.forEach(l => cnt.set(l, (cnt.get(l) || 0) + 1));
    for (let i = 0; i < n; i++) {
      if (lab[i] < 0) continue;
      const sum = new Map();
      for (let j = 0; j < n; j++) {
        if (j === i || lab[j] < 0) continue;
        sum.set(lab[j], (sum.get(lab[j]) || 0) + dget(D, i, j));
      }
      const own = cnt.get(lab[i]);
      if (own <= 1) {
        s[i] = 0;
        continue;
      }
      const a = (sum.get(lab[i]) || 0) / (own - 1);
      let b = Infinity;
      for (const k of ks) if (k !== lab[i]) b = Math.min(b, (sum.get(k) || 0) / cnt.get(k));
      s[i] = (b - a) / Math.max(a, b);
    }
    const v = s.filter(Number.isFinite);
    return { mean: v.reduce((a, b) => a + b, 0) / v.length, s };
  }
  function chdb(Z, lab) {
    const idx = lab.map((l, i) => (l >= 0 ? i : -1)).filter(i => i >= 0);
    const ks = [...new Set(idx.map(i => lab[i]))];
    const n = idx.length,
      p = Z[0].length,
      k = ks.length;
    if (k < 2) return { ch: NaN, db: NaN };
    const g = new Array(p).fill(0);
    idx.forEach(i =>
      Z[i].forEach((v, j) => {
        g[j] += v / n;
      })
    );
    const C = ks.map(c => {
      const m = new Array(p).fill(0);
      const r = idx.filter(i => lab[i] === c);
      r.forEach(i =>
        Z[i].forEach((v, j) => {
          m[j] += v / r.length;
        })
      );
      return { c, m, r };
    });
    let B = 0,
      W = 0;
    C.forEach(o => {
      B += o.r.length * d2(o.m, g);
      o.r.forEach(i => {
        W += d2(Z[i], o.m);
      });
    });
    const ch = W ? B / (k - 1) / (W / (n - k)) : NaN;
    const sd = C.map(o => o.r.reduce((s, i) => s + Math.sqrt(d2(Z[i], o.m)), 0) / o.r.length);
    let db = 0;
    C.forEach((o, a) => {
      let mx = 0;
      C.forEach((q, b) => {
        if (a !== b) mx = Math.max(mx, (sd[a] + sd[b]) / Math.sqrt(d2(o.m, q.m)));
      });
      db += mx;
    });
    return { ch, db: db / k };
  }
  function ari(a, b) {
    const n = a.length;
    const T = new Map(),
      A = new Map(),
      Bm = new Map();
    for (let i = 0; i < n; i++) {
      const k = a[i] + "|" + b[i];
      T.set(k, (T.get(k) || 0) + 1);
      A.set(a[i], (A.get(a[i]) || 0) + 1);
      Bm.set(b[i], (Bm.get(b[i]) || 0) + 1);
    }
    const c2 = x => (x * (x - 1)) / 2;
    let s = 0;
    T.forEach(v => (s += c2(v)));
    let sa = 0;
    A.forEach(v => (sa += c2(v)));
    let sb = 0;
    Bm.forEach(v => (sb += c2(v)));
    const e = (sa * sb) / c2(n),
      mx = (sa + sb) / 2;
    return mx === e ? 1 : (s - e) / (mx - e);
  }
  /** Stabilité par bootstrap (comme fpc::clusterboot) : pour chaque groupe, moyenne du meilleur indice de Jaccard avec les groupes obtenus sur B rééchantillons. */
  function stability(n, labels, fitFn, B = 50, seed = 20240101) {
    const r = SS.rng(seed);
    const ks = [...new Set(labels.filter(v => v >= 0))];
    const sum = new Map(ks.map(k => [k, 0]));
    let ok = 0;
    const pgh = PGX.task(TTp("Stabilité par bootstrap : échantillon", "Bootstrap stability: sample"), B);
    for (let b = 0; b < B; b++) {
      PGX.step(pgh, b);
      const idx = Array.from({ length: n }, () => Math.floor(r() * n));
      const u = [...new Set(idx)];
      let lb;
      try {
        lb = fitFn(idx);
      } catch (e) {
        continue;
      }
      if (!lb) continue;
      ok++;
      const byB = new Map();
      idx.forEach((i, q) => {
        if (lb[q] < 0) return;
        if (!byB.has(lb[q])) byB.set(lb[q], new Set());
        byB.get(lb[q]).add(i);
      });
      for (const k of ks) {
        const A = new Set(u.filter(i => labels[i] === k));
        let best = 0;
        byB.forEach(Bs => {
          let inter = 0;
          A.forEach(i => {
            if (Bs.has(i)) inter++;
          });
          const uni = A.size + Bs.size - inter;
          if (uni) best = Math.max(best, inter / uni);
        });
        sum.set(k, sum.get(k) + best);
      }
    }
    PGX.done(pgh);
    return { jaccard: ks.map(k => ({ k, j: ok ? sum.get(k) / ok : NaN })), B: ok };
  }

  /* ---------------- ACP (décomposition de la matrice de covariance, méthode de Jacobi) ---------------- */
  function jacobiEigen(A) {
    const n = A.length;
    const a = A.map(r => r.slice());
    const V = a.map((_, i) => a.map((__, j) => +(i === j)));
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
      if (off < 1e-24) break;
      for (let pq = 0; pq < n; pq++)
        for (let q = pq + 1; q < n; q++) {
          if (Math.abs(a[pq][q]) < 1e-300) continue;
          const th = (a[q][q] - a[pq][pq]) / (2 * a[pq][q]);
          const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
          const c = 1 / Math.sqrt(t * t + 1),
            s = t * c;
          for (let k = 0; k < n; k++) {
            const akp = a[k][pq],
              akq = a[k][q];
            a[k][pq] = c * akp - s * akq;
            a[k][q] = s * akp + c * akq;
          }
          for (let k = 0; k < n; k++) {
            const apk = a[pq][k],
              aqk = a[q][k];
            a[pq][k] = c * apk - s * aqk;
            a[q][k] = s * apk + c * aqk;
          }
          for (let k = 0; k < n; k++) {
            const vkp = V[k][pq],
              vkq = V[k][q];
            V[k][pq] = c * vkp - s * vkq;
            V[k][q] = s * vkp + c * vkq;
          }
        }
    }
    const ord = a.map((r, i) => [r[i], i]).sort((x, y) => y[0] - x[0]);
    return { values: ord.map(o => o[0]), vectors: ord.map(o => V.map(r => r[o[1]])) };
  }
  function pca(Z, nc = 2) {
    const n = Z.length,
      p = Z[0].length;
    const m = new Array(p).fill(0);
    Z.forEach(z =>
      z.forEach((v, j) => {
        m[j] += v / n;
      })
    );
    const C = Array.from({ length: p }, () => new Array(p).fill(0));
    Z.forEach(z => {
      for (let a = 0; a < p; a++) {
        const da = z[a] - m[a];
        for (let b = 0; b <= a; b++) C[a][b] += (da * (z[b] - m[b])) / (n - 1);
      }
    });
    for (let a = 0; a < p; a++) for (let b = a + 1; b < p; b++) C[a][b] = C[b][a];
    const E = jacobiEigen(C);
    const tot = E.values.reduce((s, v) => s + v, 0);
    const vec = E.vectors.map(v => {
      const k = v.reduce((b, x, i) => (Math.abs(x) > Math.abs(v[b]) ? i : b), 0);
      return v[k] < 0 ? v.map(x => -x) : v;
    }); // signe : plus grande composante positive (comme svd_flip)
    const K = Math.min(nc, p);
    const scores = Z.map(z => vec.slice(0, K).map(v => v.reduce((s, x, j) => s + x * (z[j] - m[j]), 0)));
    return { scores, values: E.values, ratio: E.values.map(v => v / tot), loadings: vec.slice(0, K), mean: m };
  }
  /** UMAP (umap-js, graine fixe). */
  function umap(Z, o = {}) {
    const U = (typeof UMAP !== "undefined" ? UMAP : require("../node_modules/umap-js/lib/umap-js.min.js")).UMAP;
    const u = new U({
      nComponents: 2,
      nNeighbors: Math.min(o.nNeighbors || 15, Z.length - 1),
      minDist: o.minDist ?? 0.1,
      random: SS.rng(o.seed || 20240101)
    });
    /* équivalent de u.fit(Z) (initialisation puis optimisation), avec suivi des époques */ const pgh = PGX.task(
      TTp("UMAP : voisinages", "UMAP: neighbours"),
      1,
      false
    );
    const nE = u.initializeFit(Z);
    PGX.done(pgh);
    const pg2 = PGX.task(TTp("UMAP : optimisation, époque", "UMAP: optimisation, epoch"), nE);
    u.optimizeLayout(ep => {
      PGX.step(pg2, ep);
      return true;
    });
    PGX.done(pg2);
    return u.getEmbedding();
  }

  return {
    kmeans,
    kmeansPP,
    lloyd,
    hclust,
    cutTree,
    gmm,
    dbscan,
    gower,
    distFromZ,
    dget,
    pam,
    silhouette,
    chdb,
    ari,
    stability,
    pca,
    jacobiEigen,
    umap
  };
})();
if (typeof module !== "undefined") module.exports = CL;
