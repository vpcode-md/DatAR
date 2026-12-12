// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Exploitation des modèles prédictifs : valeurs de Shapley (TreeSHAP exact « path-dependent » pour les forêts et le
   boosting, comme shap.TreeExplainer et xgboost pred_contribs ; forme exacte pour les modèles linéaires),
   dépendance partielle, courbe de décision (bénéfice net, Vickers), score à points (méthode de Sullivan, Framingham)
   et nomogramme.
   Vérifié contre xgboost (pred_contribs), un calcul de Shapley par énumération et une implémentation Python
   indépendante de la courbe de décision : voir tests/moteur/gen_predtools.js.
   ===================================================================== */
const PT = (() => {
  const PGX = typeof PG !== "undefined" ? PG : { task: () => null, step() {}, done() {}, note() {} };
  const TTp = typeof T === "function" ? T : a => a;
  const fin = Number.isFinite;
  const expit = e => 1 / (1 + Math.exp(-e));
  const logit = p => Math.log(p / (1 - p));

  /* ---------------- TreeSHAP (Lundberg et al., 2018, algorithme 2) ---------------- */
  /** TreeSHAP sur tableaux typés (sans allocation par nœud) : chemin de la profondeur k stocké à l'offset k(k+1)/2. */
  function treeShap(tree, x, phi, ws) {
    const Dm = ws ? ws.D : treeStats(tree).D;
    const sz = ((Dm + 2) * (Dm + 3)) / 2 + 2;
    const w =
      ws && ws.sz >= sz
        ? ws
        : { sz, D: Dm, d: new Int32Array(sz), z: new Float64Array(sz), o: new Float64Array(sz), wt: new Float64Array(sz) };
    const Dd = w.d,
      Z = w.z,
      O = w.o,
      W = w.wt;
    const rec = (node, k, src, len, pz, po, pi) => {
      const off = (k * (k + 1)) / 2;
      if (k > 0)
        for (let q = 0; q < len; q++) {
          Dd[off + q] = Dd[src + q];
          Z[off + q] = Z[src + q];
          O[off + q] = O[src + q];
          W[off + q] = W[src + q];
        }
      const L = len;
      Dd[off + L] = pi;
      Z[off + L] = pz;
      O[off + L] = po;
      W[off + L] = L === 0 ? 1 : 0;
      for (let i = L - 1; i >= 0; i--) {
        W[off + i + 1] += (po * W[off + i] * (i + 1)) / (L + 1);
        W[off + i] = (pz * W[off + i] * (L - i)) / (L + 1);
      }
      const Ln = L + 1;
      if (node.f === undefined) {
        const l = Ln - 1;
        for (let i = 1; i < Ln; i++) {
          const oi = O[off + i],
            zi = Z[off + i];
          let tot = 0;
          if (oi !== 0) {
            let nn = W[off + l];
            for (let j = l - 1; j >= 0; j--) {
              const t = (nn * (l + 1)) / ((j + 1) * oi);
              tot += t;
              nn = W[off + j] - (t * zi * (l - j)) / (l + 1);
            }
          } else for (let j = l - 1; j >= 0; j--) tot += (W[off + j] * (l + 1)) / (zi * (l - j));
          phi[Dd[off + i]] += tot * (oi - zi) * node.v;
        }
        return;
      }
      const v = x[node.f];
      const goL = !fin(v) ? !!node.dl : v < node.thr;
      const hot = goL ? node.l : node.r,
        cold = goL ? node.r : node.l;
      let iz = 1,
        io = 1,
        kk = 1,
        nl = Ln;
      for (; kk < Ln; kk++) if (Dd[off + kk] === node.f) break;
      if (kk < Ln) {
        iz = Z[off + kk];
        io = O[off + kk];
        const l = Ln - 1;
        let nn = W[off + l];
        for (let j = l - 1; j >= 0; j--) {
          if (io !== 0) {
            const t = W[off + j];
            W[off + j] = (nn * (l + 1)) / ((j + 1) * io);
            nn = t - (W[off + j] * iz * (l - j)) / (l + 1);
          } else W[off + j] = (W[off + j] * (l + 1)) / (iz * (l - j));
        }
        for (let j = kk; j < l; j++) {
          Dd[off + j] = Dd[off + j + 1];
          Z[off + j] = Z[off + j + 1];
          O[off + j] = O[off + j + 1];
        }
        nl = Ln - 1;
      }
      rec(hot, k + 1, off, nl, (iz * hot.c) / node.c, io, node.f);
      rec(cold, k + 1, off, nl, (iz * cold.c) / node.c, 0, node.f);
    };
    rec(tree, 0, 0, 0, 1, 1, -1);
  }
  /** Forêt aplatie en tableaux typés communs (mise en cache) : f (−1 = feuille), seuil, enfants (indices globaux), couverture, valeur, direction des manquants ; racines. */
  const PACK = new WeakMap();
  function packForest(model) {
    let F = PACK.get(model);
    if (F) return F;
    const T = model.trees;
    let N = 0;
    const cnt = n => (n.f === undefined ? 1 : 1 + cnt(n.l) + cnt(n.r));
    const sizes = T.map(cnt);
    N = sizes.reduce((a, b) => a + b, 0);
    F = {
      f: new Int32Array(N),
      thr: new Float64Array(N),
      l: new Int32Array(N),
      r: new Int32Array(N),
      c: new Float64Array(N),
      v: new Float64Array(N),
      dl: new Uint8Array(N),
      roots: new Int32Array(T.length),
      depth: 0
    };
    let k = 0;
    const put = n => {
      const id = k++;
      F.c[id] = n.c;
      if (n.f === undefined) {
        F.f[id] = -1;
        F.v[id] = n.v;
        return id;
      }
      F.f[id] = n.f;
      F.thr[id] = n.thr;
      F.dl[id] = n.dl ? 1 : 0;
      F.l[id] = put(n.l);
      F.r[id] = put(n.r);
      return id;
    };
    T.forEach((t, q) => {
      F.roots[q] = put(t);
      F.depth = Math.max(F.depth, treeStats(t).D);
    });
    PACK.set(model, F);
    return F;
  }
  /** TreeSHAP itératif sur forêt aplatie (même algorithme, sans récursion ni allocation) ; sert aussi dans les fils de calcul (Web Workers). */
  function treeShapFlat(F, root, x, phi, ws) {
    const Dd = ws.d,
      Z = ws.z,
      O = ws.o,
      W = ws.wt;
    const SN = ws.sn,
      SK = ws.sk,
      SL = ws.sl,
      SZ = ws.spz,
      SO = ws.spo,
      SP = ws.spi;
    let top = 0;
    SN[0] = root;
    SK[0] = 0;
    SL[0] = 0;
    SZ[0] = 1;
    SO[0] = 1;
    SP[0] = -1;
    top = 1;
    while (top > 0) {
      top--;
      const node = SN[top],
        k = SK[top],
        len = SL[top],
        pz = SZ[top],
        po = SO[top],
        pi = SP[top];
      const off = (k * (k + 1)) / 2,
        src = k > 0 ? ((k - 1) * k) / 2 : 0;
      if (k > 0)
        for (let q = 0; q < len; q++) {
          Dd[off + q] = Dd[src + q];
          Z[off + q] = Z[src + q];
          O[off + q] = O[src + q];
          W[off + q] = W[src + q];
        }
      const L = len;
      Dd[off + L] = pi;
      Z[off + L] = pz;
      O[off + L] = po;
      W[off + L] = L === 0 ? 1 : 0;
      for (let i = L - 1; i >= 0; i--) {
        W[off + i + 1] += (po * W[off + i] * (i + 1)) / (L + 1);
        W[off + i] = (pz * W[off + i] * (L - i)) / (L + 1);
      }
      const Ln = L + 1,
        fe = F.f[node];
      if (fe < 0) {
        const l = Ln - 1,
          v = F.v[node];
        for (let i = 1; i < Ln; i++) {
          const oi = O[off + i],
            zi = Z[off + i];
          let tot = 0;
          if (oi !== 0) {
            let nn = W[off + l];
            for (let j = l - 1; j >= 0; j--) {
              const t = (nn * (l + 1)) / ((j + 1) * oi);
              tot += t;
              nn = W[off + j] - (t * zi * (l - j)) / (l + 1);
            }
          } else for (let j = l - 1; j >= 0; j--) tot += (W[off + j] * (l + 1)) / (zi * (l - j));
          phi[Dd[off + i]] += tot * (oi - zi) * v;
        }
        continue;
      }
      const xv = x[fe];
      const goL = xv !== xv ? F.dl[node] === 1 : xv < F.thr[node];
      const hot = goL ? F.l[node] : F.r[node],
        cold = goL ? F.r[node] : F.l[node];
      let iz = 1,
        io = 1,
        kk = 1,
        nl = Ln;
      for (; kk < Ln; kk++) if (Dd[off + kk] === fe) break;
      if (kk < Ln) {
        iz = Z[off + kk];
        io = O[off + kk];
        const l = Ln - 1;
        let nn = W[off + l];
        for (let j = l - 1; j >= 0; j--) {
          if (io !== 0) {
            const t = W[off + j];
            W[off + j] = (nn * (l + 1)) / ((j + 1) * io);
            nn = t - (W[off + j] * iz * (l - j)) / (l + 1);
          } else W[off + j] = (W[off + j] * (l + 1)) / (iz * (l - j));
        }
        for (let j = kk; j < l; j++) {
          Dd[off + j] = Dd[off + j + 1];
          Z[off + j] = Z[off + j + 1];
          O[off + j] = O[off + j + 1];
        }
        nl = Ln - 1;
      }
      const cn = F.c[node]; /* froid empilé d'abord : le chaud est traité en premier, puis le froid recopie le chemin du parent, intact */
      SN[top] = cold;
      SK[top] = k + 1;
      SL[top] = nl;
      SZ[top] = (iz * F.c[cold]) / cn;
      SO[top] = 0;
      SP[top] = fe;
      top++;
      SN[top] = hot;
      SK[top] = k + 1;
      SL[top] = nl;
      SZ[top] = (iz * F.c[hot]) / cn;
      SO[top] = io;
      SP[top] = fe;
      top++;
    }
  }
  function shapWorkspace(Dm) {
    const sz = ((Dm + 2) * (Dm + 3)) / 2 + 2,
      st = 2 * (Dm + 2) + 4;
    return {
      sz,
      D: Dm,
      d: new Int32Array(sz),
      z: new Float64Array(sz),
      o: new Float64Array(sz),
      wt: new Float64Array(sz),
      sn: new Int32Array(st),
      sk: new Int32Array(st),
      sl: new Int32Array(st),
      spz: new Float64Array(st),
      spo: new Float64Array(st),
      spi: new Int32Array(st)
    };
  }
  /** SHAP d'un ensemble d'arbres en parallèle (Web Workers, tous les cœurs) : résultats identiques au calcul direct. onProgress(fait, total). */
  function shapTreesAsync(model, kind, X, o = {}) {
    const F = packForest(model);
    const p = X[0].length,
      n = X.length;
    const nT = model.trees.length;
    const nW = Math.max(1, Math.min(o.workers || (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 4, 8, n));
    const src = `${treeShapFlat.toString()}\n${shapWorkspace.toString()}\nonmessage = e => { const { F, X, p, kind, nT, i0 } = e.data; const n = X.length / p; const ws = shapWorkspace(F.depth); const out = new Float64Array(n * p); const x = new Float64Array(p);
      for (let i = 0; i < n; i++) { for (let j = 0; j < p; j++) x[j] = X[i * p + j]; const phi = out.subarray(i * p, (i + 1) * p); for (let t = 0; t < F.roots.length; t++) treeShapFlat(F, F.roots[t], x, phi, ws); if (kind === "rf") for (let j = 0; j < p; j++) phi[j] /= nT; if (i % 4 === 3 || i === n - 1) postMessage({ prog: i + 1 }); }
      postMessage({ done: true, out, i0 }, [out.buffer]); };`;
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const parts = Array.from({ length: nW }, (_, w) => [Math.floor((w * n) / nW), Math.floor(((w + 1) * n) / nW)]);
    const prog = new Array(nW).fill(0);
    const workers = [];
    const res = new Array(n);
    const pr = new Promise((resolve, reject) => {
      let left = nW;
      parts.forEach(([a, b], w) => {
        const wk = new Worker(url);
        workers.push(wk);
        const Xf = new Float64Array((b - a) * p);
        for (let i = a; i < b; i++) for (let j = 0; j < p; j++) Xf[(i - a) * p + j] = X[i][j];
        wk.onmessage = e => {
          if (e.data.prog) {
            prog[w] = e.data.prog;
            o.onProgress &&
              o.onProgress(
                prog.reduce((s2, v) => s2 + v, 0),
                n
              );
            return;
          }
          const out = e.data.out;
          for (let i = 0; i < b - a; i++) res[a + i] = Array.from(out.subarray(i * p, (i + 1) * p));
          wk.terminate();
          if (--left === 0) {
            URL.revokeObjectURL(url);
            resolve(res);
          }
        };
        wk.onerror = err => {
          workers.forEach(z => z.terminate());
          URL.revokeObjectURL(url);
          reject(err.message || err);
        };
        wk.postMessage({
          F: { f: F.f, thr: F.thr, l: F.l, r: F.r, c: F.c, v: F.v, dl: F.dl, roots: F.roots, depth: F.depth },
          X: Xf,
          p,
          kind,
          nT,
          i0: a
        });
      });
    });
    pr.cancel = () => {
      workers.forEach(z => z.terminate());
      URL.revokeObjectURL(url);
    };
    return pr;
  }
  /** Valeur attendue d'un arbre : moyenne des feuilles pondérée par leur couverture. */
  function treeExpect(t) {
    const go = n => (n.f === undefined ? n.v * n.c : go(n.l) + go(n.r));
    return go(t) / t.c;
  }
  function treeStats(t) {
    let L = 0,
      D = 0;
    const go = (n, d) => {
      if (n.f === undefined) {
        L++;
        D = Math.max(D, d);
        return;
      }
      go(n.l, d + 1);
      go(n.r, d + 1);
    };
    go(t, 0);
    return { L, D };
  }
  /** SHAP d'un ensemble d'arbres : kind = "gb" (somme, échelle de la marge : log-odds en binaire) ou "rf" (moyenne, échelle de la probabilité). */
  function shapTrees(model, kind, X) {
    const p = X[0].length;
    const T = model.trees;
    const E = T.map(treeExpect);
    const sE = E.reduce((a, b) => a + b, 0);
    const base = kind === "gb" ? model.base + sE : sE / T.length;
    const F = packForest(model);
    const ws = shapWorkspace(F.depth);
    const pgh = PGX.task(TTp("Valeurs SHAP : patient", "SHAP values: patient"), X.length);
    const vals = X.map((x, i) => {
      if ((i & 7) === 0) PGX.step(pgh, i);
      const phi = new Float64Array(p);
      for (let t = 0; t < F.roots.length; t++) treeShapFlat(F, F.roots[t], x, phi, ws);
      if (kind === "rf") for (let j = 0; j < p; j++) phi[j] /= T.length;
      return Array.from(phi);
    });
    PGX.done(pgh);
    return { base, vals };
  }
  /** Nombre de lignes à expliquer pour un budget de calcul (TreeSHAP coûte L × D² par arbre et par ligne). */
  function shapBudget(model, maxRows = 1000, budget = 3e8, minRows = 20) {
    let c = 0;
    for (const t of model.trees) {
      const s = treeStats(t);
      c += s.L * (s.D + 1) * (s.D + 1);
    }
    return Math.max(minRows, Math.min(maxRows, Math.floor(budget / Math.max(1, c))));
  }
  /** SHAP exact d'un modèle linéaire (variables indépendantes) : φ_j = β_j (x_j − moyenne_j), échelle du prédicteur linéaire. */
  function shapLinear(b0, beta, X, mu) {
    return { base: b0 + beta.reduce((s, b, j) => s + b * mu[j], 0), vals: X.map(x => beta.map((b, j) => b * (x[j] - mu[j]))) };
  }

  /* ---------------- dépendance partielle ---------------- */
  function pdp(predict, X, j, o = {}) {
    const v = X.map(x => x[j])
      .filter(fin)
      .sort((a, b) => a - b);
    if (!v.length) return null;
    const u = [...new Set(v)];
    const G =
      u.length <= (o.nGrid || 20)
        ? u
        : Array.from(
            { length: o.nGrid || 20 },
            (_, q) => v[Math.min(v.length - 1, Math.round((0.05 + (0.9 * q) / ((o.nGrid || 20) - 1)) * (v.length - 1)))]
          ).filter((g, q, a) => !q || g !== a[q - 1]);
    const S =
      X.length > (o.maxRows || 400)
        ? Array.from({ length: o.maxRows || 400 }, (_, q) => X[Math.floor((q * X.length) / (o.maxRows || 400))])
        : X;
    return {
      grid: G,
      y: G.map(g => {
        const Z = S.map(x => {
          const z = x.slice();
          z[j] = g;
          return z;
        });
        const pr = predict(Z);
        return pr.reduce((a, b) => a + b, 0) / pr.length;
      })
    };
  }

  /* ---------------- courbe de décision (Vickers et Elkin, 2006) ---------------- */
  /** Bénéfice net au seuil t : VP/n − FP/n × t / (1 − t) ; patient classé positif si risque ≥ t. Stratégies « traiter tous » et « ne traiter personne ». */
  function decisionCurve(y, p, th) {
    const n = y.length;
    const prev = y.reduce((a, b) => a + b, 0) / n;
    return th.map(t => {
      let tp = 0,
        fp = 0;
      for (let i = 0; i < n; i++)
        if (p[i] >= t) {
          if (y[i] === 1) tp++;
          else fp++;
        }
      const w = t / (1 - t);
      return { t, nb: tp / n - (fp / n) * w, all: prev - (1 - prev) * w, none: 0, tp, fp };
    });
  }

  /* ---------------- score à points (Sullivan et al., 2004) ---------------- */
  /** Coupures « rondes » (2 chiffres significatifs) aux quantiles demandés. */
  function niceCuts(x, probs = [0.25, 0.5, 0.75]) {
    const v = x.filter(fin).sort((a, b) => a - b);
    if (!v.length) return [];
    const r2 = z => {
      if (z === 0) return 0;
      const e = Math.floor(Math.log10(Math.abs(z))) - 1;
      const f = Math.pow(10, e);
      return parseFloat((Math.round(z / f) * f).toPrecision(12));
    };
    const c = probs.map(q => r2(v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))]));
    return [...new Set(c)].filter(z => z > v[0] && z <= v[v.length - 1]).sort((a, b) => a - b);
  }
  const binOf = (cuts, x) => {
    let k = 0;
    while (k < cuts.length && x >= cuts[k]) k++;
    return k;
  };
  /** terms : [{ name, type: "cont", beta, x, cuts? } | { name, type: "cat", levels, betas (0 pour la référence du modèle) }] ; b0 : constante. */
  function pointsScore(b0, terms, o = {}) {
    const maxPts = o.max || 20;
    const T = terms.map(t => {
      if (t.type === "cont") {
        let cuts = (t.cuts || niceCuts(t.x)).slice();
        for (let it = 0; it < 20; it++) {
          const cnt = new Array(cuts.length + 1).fill(0);
          t.x.forEach(z => {
            if (fin(z)) cnt[binOf(cuts, z)]++;
          });
          const e = cnt.findIndex(c => c === 0);
          if (e < 0) break;
          cuts.splice(Math.min(e, cuts.length - 1), 1);
        } // classes vides : coupure retirée
        const bins = cuts.length + 1;
        const W = [];
        for (let k = 0; k < bins; k++) {
          const v = t.x.filter(z => fin(z) && binOf(cuts, z) === k).sort((a, b) => a - b);
          W.push(v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : NaN);
        }
        const fmt = o.fmt || (z => String(z));
        const labs = Array.from({ length: bins }, (_, k) =>
          k === 0 ? `< ${fmt(cuts[0])}` : k === bins - 1 ? `≥ ${fmt(cuts[k - 1])}` : `${fmt(cuts[k - 1])} à < ${fmt(cuts[k])}`
        );
        return { name: t.name, type: "cont", cuts, cats: labs.map((lab, k) => ({ lab, W: W[k], c: t.beta * W[k] })), beta: t.beta };
      }
      return { name: t.name, type: "cat", levels: t.levels, cats: t.levels.map((lab, k) => ({ lab, c: t.betas[k] })) };
    });
    T.forEach(t => {
      t.ref = t.cats.reduce((a, c, k) => (c.c < t.cats[a].c ? k : a), 0);
      t.cmin = t.cats[t.ref].c;
      t.range = Math.max(...t.cats.map(c => c.c)) - t.cmin;
    });
    const B = T.reduce((s, t) => s + t.range, 0) / maxPts || 1;
    T.forEach(t =>
      t.cats.forEach(c => {
        c.pts = Math.round((c.c - t.cmin) / B);
      })
    );
    const lp0 = b0 + T.reduce((s, t) => s + t.cmin, 0);
    const tot = T.reduce((s, t) => s + Math.max(...t.cats.map(c => c.pts)), 0);
    const risk = Array.from({ length: tot + 1 }, (_, k) => ({ pts: k, p: expit(lp0 + B * k) }));
    /** Points d'un patient : vals[i] = valeur numérique (continue) ou indice de modalité (qualitative) ; null si manquant. */
    const scoreOf = vals => {
      let s = 0;
      for (let i = 0; i < T.length; i++) {
        const t = T[i],
          v = vals[i];
        if (v === null || v === undefined || (typeof v === "number" && !fin(v))) return NaN;
        s += t.type === "cont" ? t.cats[binOf(t.cuts, v)].pts : t.cats[v].pts;
      }
      return s;
    };
    return { B, lp0, terms: T, total: tot, risk, scoreOf };
  }

  /* ---------------- nomogramme (régression logistique) ---------------- */
  /** terms : [{ name, type: "cont", beta, lo, hi, ticks } | { name, type: "cat", levels, betas }] ; échelle 0–100 pour la variable de plus grande amplitude. */
  function nomogram(b0, terms) {
    const T = terms.map(t => {
      if (t.type === "cont") {
        const a = t.beta * t.lo,
          b = t.beta * t.hi;
        return { ...t, cmin: Math.min(a, b), range: Math.abs(b - a) };
      }
      const c = t.betas;
      return { ...t, cmin: Math.min(...c), range: Math.max(...c) - Math.min(...c) };
    });
    const Rm = Math.max(...T.map(t => t.range)) || 1;
    const toPts = (t, c) => (100 * (c - t.cmin)) / Rm;
    const rows = T.map(t => ({
      name: t.name,
      ticks:
        t.type === "cont"
          ? t.ticks.map(v => ({ v, lab: String(v), pts: toPts(t, t.beta * v) }))
          : t.levels.map((l, k) => ({ lab: l, pts: toPts(t, t.betas[k]) }))
    }));
    const totMax = T.reduce((s, t) => s + (100 * t.range) / Rm, 0);
    const lp0 = b0 + T.reduce((s, t) => s + t.cmin, 0);
    const riskTicks = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.98, 0.99]
      .map(p => ({ p, tot: ((logit(p) - lp0) * 100) / Rm }))
      .filter(r => r.tot >= 0 && r.tot <= totMax);
    return { rows, totMax, lp0, Rm, riskTicks, riskOf: tot => expit(lp0 + (tot * Rm) / 100) };
  }

  return {
    treeShap,
    treeExpect,
    shapTrees,
    shapTreesAsync,
    packForest,
    shapBudget,
    shapLinear,
    pdp,
    decisionCurve,
    niceCuts,
    binOf,
    pointsScore,
    nomogram,
    expit,
    logit
  };
})();
if (typeof module !== "undefined") module.exports = PT;
