// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Modélisation multivariée et apprentissage : sélection pas à pas (AIC, BIC, p), stabilité par bootstrap,
   régressions pénalisées (ridge, lasso, elastic net, descente de coordonnées comme glmnet), régression logistique
   de Firth (vraisemblance pénalisée, tests et IC par profil comme logistf), élimination récursive avec validation
   croisée (comme scikit-learn RFECV), forêts aléatoires et boosting de gradient (algorithme d'XGBoost),
   métriques de validation croisée (AUC, Brier, calibration, RMSE, R²).
   Vérifié contre R (step), scikit-learn et xgboost : voir tests/moteur/gen_ml.js.
   ===================================================================== */
const ML = (() => {
  const PGX = typeof PG !== "undefined" ? PG : { task: () => null, step() {}, done() {}, note() {} };
  const TTp = typeof T === "function" ? T : a => a;
  const SS = typeof S !== "undefined" ? S : require("./10_stats.js");
  const MM = typeof M !== "undefined" ? M : require("./12_models.js");
  const { glmFit, inv, matVec, dot, zeros, midranks } = MM;
  const { pchisq, pf, qnorm } = SS;
  const sq = x => x * x;
  const expit = e => 1 / (1 + Math.exp(-e));
  const clampP = p => Math.min(1 - 1e-12, Math.max(1e-12, p));

  /* ---------------- outils ---------------- */
  /** Plis de validation croisée (stratifiés pour une issue binaire), graine fixe. */
  function folds(y, k, seed, binary) {
    const r = SS.rng(seed);
    const n = y.length;
    const f = new Int32Array(n);
    const groups = binary
      ? [y.map((v, i) => (v === 1 ? i : -1)).filter(i => i >= 0), y.map((v, i) => (v !== 1 ? i : -1)).filter(i => i >= 0)]
      : [y.map((_, i) => i)];
    let off = 0;
    for (const g of groups) {
      for (let i = g.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [g[i], g[j]] = [g[j], g[i]];
      }
      g.forEach((idx, q) => {
        f[idx] = (q + off) % k;
      });
      off += g.length;
    }
    return f;
  }
  function standardize(X) {
    const n = X.length,
      p = X[0] ? X[0].length : 0;
    const m = new Array(p).fill(0),
      s = new Array(p).fill(0);
    for (const x of X) for (let j = 0; j < p; j++) m[j] += x[j] / n;
    for (const x of X) for (let j = 0; j < p; j++) s[j] += sq(x[j] - m[j]) / n;
    for (let j = 0; j < p; j++) s[j] = Math.sqrt(s[j]) || 1;
    return { m, s, Z: X.map(x => x.map((v, j) => (v - m[j]) / s[j])) };
  }
  /* métriques */
  function auc(y, p) {
    const r = midranks(p);
    let n1 = 0,
      s = 0;
    y.forEach((v, i) => {
      if (v === 1) {
        n1++;
        s += r[i];
      }
    });
    const n0 = y.length - n1;
    return n1 && n0 ? (s - (n1 * (n1 + 1)) / 2) / (n1 * n0) : NaN;
  }
  function calib(y, p) {
    const cp = v => Math.min(0.999, Math.max(0.001, v));
    const lp = p.map(v => Math.log(cp(v) / (1 - cp(v))));
    const f = glmFit(
      y,
      lp.map(v => [1, v]),
      "binomial"
    );
    const f0 = glmFit(
      y,
      lp.map(() => [1]),
      "binomial",
      { offset: lp }
    );
    return { slope: f.error ? NaN : f.beta[1], citl: f0.error ? NaN : f0.beta[0] };
  }
  function binMetrics(y, p) {
    const n = y.length;
    let br = 0,
      ll = 0,
      acc = 0;
    for (let i = 0; i < n; i++) {
      const q = clampP(p[i]);
      br += sq(y[i] - q);
      ll -= y[i] * Math.log(q) + (1 - y[i]) * Math.log(1 - q);
      acc += (q >= 0.5 ? 1 : 0) === y[i] ? 1 : 0;
    }
    return { auc: auc(y, p), brier: br / n, logloss: ll / n, accuracy: acc / n, ...calib(y, p), n };
  }
  function regMetrics(y, p) {
    const n = y.length;
    const ym = y.reduce((a, b) => a + b, 0) / n;
    let se = 0,
      ae = 0,
      st = 0;
    for (let i = 0; i < n; i++) {
      se += sq(y[i] - p[i]);
      ae += Math.abs(y[i] - p[i]);
      st += sq(y[i] - ym);
    }
    return { rmse: Math.sqrt(se / n), mae: ae / n, r2: 1 - se / st, n };
  }

  /* ---------------- sélection pas à pas (comme stats::step) ---------------- */
  /** terms : [{ name, cols: [colonnes] }] ; y : issue ; family : gaussian | binomial.
   *  crit : aic | bic | p ; direction : backward | forward | both ; seuils pEnter / pRemove (critère p). */
  function stepwise(y, terms, family, o = {}) {
    const n = y.length;
    const dir = o.direction || "backward",
      crit = o.crit || "aic",
      k = crit === "bic" ? Math.log(n) : 2,
      pIn = o.pEnter ?? 0.05,
      pOut = o.pRemove ?? 0.05;
    const cache = new Map();
    const fit = set => {
      const key = [...set].sort((a, b) => a - b).join(",");
      if (cache.has(key)) return cache.get(key);
      const cols = [...set].sort((a, b) => a - b).flatMap(t => terms[t].cols);
      const X = y.map((_, i) => [1, ...cols.map(c => c[i])]);
      const f = glmFit(y, X, family);
      let r;
      if (f.error) r = { ok: false };
      else {
        const edf = X[0].length;
        const dev = family === "gaussian" ? f.dev : -2 * f.ll;
        const ic = family === "gaussian" ? n * Math.log(f.dev / n) + k * edf : dev + k * edf;
        r = { ok: true, ic, dev, edf, rss: f.dev, fit: f, set: [...set] };
      }
      cache.set(key, r);
      return r;
    };
    const test = (big, small) => {
      const q = big.edf - small.edf;
      if (family === "gaussian") {
        const F = (small.rss - big.rss) / q / (big.rss / (n - big.edf));
        return 1 - pf(F, q, n - big.edf);
      }
      return 1 - pchisq(Math.max(0, small.dev - big.dev), q);
    };
    let cur = new Set(dir === "forward" ? [] : terms.map((_, i) => i));
    if (o.keep) o.keep.forEach(i => cur.add(i));
    const steps = [];
    let F = fit(cur);
    if (!F.ok) return { error: "modèle de départ non estimable (variables colinéaires ?)" };
    const pgh = PGX.task(TTp("Sélection pas à pas : étape", "Stepwise selection: step"), Math.max(1, terms.length));
    for (let it = 0; it < 100; it++) {
      PGX.step(pgh, Math.min(it, terms.length - 1));
      const cand = [];
      if (dir !== "forward")
        for (const t of cur) {
          if (o.keep && o.keep.includes(t)) continue;
          const s = new Set(cur);
          s.delete(t);
          const g = fit(s);
          if (g.ok) cand.push({ act: "-", t, g, p: test(F, g) });
        }
      if (dir !== "backward")
        for (let t = 0; t < terms.length; t++) {
          if (cur.has(t)) continue;
          const s = new Set(cur);
          s.add(t);
          const g = fit(s);
          if (g.ok) cand.push({ act: "+", t, g, p: test(g, F) });
        }
      if (!cand.length) break;
      let best = null;
      if (crit === "p") {
        const rem = cand.filter(c => c.act === "-" && c.p > pOut).sort((a, b) => b.p - a.p)[0];
        const add = cand.filter(c => c.act === "+" && c.p < pIn).sort((a, b) => a.p - b.p)[0];
        best = dir === "forward" ? add : dir === "backward" ? rem : rem || add;
      } else {
        const b = cand.reduce((a, c) => (c.g.ic < a.g.ic ? c : a));
        if (b.g.ic < F.ic - 1e-7) best = b;
      }
      if (!best) break;
      if (best.act === "-") cur.delete(best.t);
      else cur.add(best.t);
      steps.push({ act: best.act, term: terms[best.t].name, ic: best.g.ic, p: best.p });
      F = best.g;
    }
    return { selected: [...cur].sort((a, b) => a - b), steps, fit: F, crit, k };
  }
  /** Stabilité de la sélection : fréquence de sélection de chaque terme sur B rééchantillons bootstrap. */
  function stepStability(y, terms, family, o = {}, B = 100, seed = 20240101) {
    const r = SS.rng(seed);
    const n = y.length;
    const cnt = new Array(terms.length).fill(0);
    let ok = 0;
    const pgh = PGX.task(TTp("Stabilité par bootstrap : échantillon", "Bootstrap stability: sample"), B);
    for (let b = 0; b < B; b++) {
      PGX.step(pgh, b);
      const idx = Array.from({ length: n }, () => Math.floor(r() * n));
      const yb = idx.map(i => y[i]);
      const tb = terms.map(t => ({ ...t, cols: t.cols.map(c => idx.map(i => c[i])) }));
      const s = stepwise(yb, tb, family, o);
      if (s.error) continue;
      ok++;
      s.selected.forEach(t => cnt[t]++);
    }
    PGX.done(pgh);
    return { freq: cnt.map(c => (ok ? c / ok : NaN)), B: ok };
  }

  /* ---------------- régressions pénalisées (descente de coordonnées) ---------------- */
  /** Objectif : (1/n) perte + λ [ (1 − α)/2 ‖β‖² + α ‖β‖₁ ] sur variables standardisées (ET en 1/n), constante non pénalisée ;
   *  perte gaussienne ½ (y − η)², binomiale −log-vraisemblance. Coefficients rendus sur l'échelle d'origine. */
  /** Sans centrage-réduction (o.noStd) : pénalisation sur l'échelle d'origine des variables (glmnet standardize = FALSE). */
  const noStd = X => ({
    Z: X.map(r => r.slice()),
    m: new Array(X[0] ? X[0].length : 0).fill(0),
    s: new Array(X[0] ? X[0].length : 0).fill(1)
  });
  function enetPath(y, X, family, alpha, lambdas, o = {}) {
    const n = y.length,
      p = X[0].length;
    const st = o.std || (o.noStd ? noStd(X) : standardize(X));
    const Z = st.Z;
    const out = [];
    const cols = Array.from({ length: p }, (_, j) => Float64Array.from(Z, r => r[j]));
    const ybar = y.reduce((a, b) => a + b, 0) / n;
    let b = new Float64Array(p),
      b0 = family === "binomial" ? Math.log(Math.max(1e-6, ybar) / Math.max(1e-6, 1 - ybar)) : ybar;
    const eta = new Float64Array(n).fill(b0);
    const soft = (z, g) => (z > g ? z - g : z < -g ? z + g : 0);
    const thr = o.thresh || 1e-12;
    for (const lam of lambdas) {
      for (let outer = 0; outer < (family === "binomial" ? 100 : 1); outer++) {
        const w = new Float64Array(n),
          z = new Float64Array(n);
        if (family === "binomial")
          for (let i = 0; i < n; i++) {
            const pi = expit(eta[i]);
            const wi = Math.max(pi * (1 - pi), 1e-5);
            w[i] = wi;
            z[i] = eta[i] + (y[i] - pi) / wi;
          }
        else
          for (let i = 0; i < n; i++) {
            w[i] = 1;
            z[i] = y[i];
          }
        const r = new Float64Array(n);
        for (let i = 0; i < n; i++) r[i] = z[i] - eta[i];
        const xw = cols.map(c => {
          let s = 0;
          for (let i = 0; i < n; i++) s += w[i] * c[i] * c[i];
          return s / n;
        });
        let sw = 0;
        for (let i = 0; i < n; i++) sw += w[i];
        sw /= n;
        const bOld = b.slice(),
          b0Old = b0;
        let active =
          null; /* ensemble actif : après un passage complet, seuls les coefficients non nuls sont mis à jour jusqu'à convergence, puis un passage complet vérifie (comme glmnet) */
        for (let it = 0; it < (o.maxit || 100000); it++) {
          let dmax = 0;
          const js = active || cols.map((_, j) => j);
          for (const j of js) {
            const c = cols[j];
            let g = 0;
            for (let i = 0; i < n; i++) g += w[i] * c[i] * r[i];
            g /= n;
            const bj = b[j];
            const nb = soft(g + xw[j] * bj, lam * alpha) / (xw[j] + lam * (1 - alpha));
            const d = nb - bj;
            if (d !== 0) {
              for (let i = 0; i < n; i++) r[i] -= d * c[i];
              b[j] = nb;
              const dd = xw[j] * d * d;
              if (dd > dmax) dmax = dd;
            }
          }
          let g0 = 0;
          for (let i = 0; i < n; i++) g0 += w[i] * r[i];
          const d0 = g0 / n / sw;
          if (d0 !== 0) {
            for (let i = 0; i < n; i++) r[i] -= d0;
            b0 += d0;
            if (sw * d0 * d0 > dmax) dmax = sw * d0 * d0;
          }
          if (dmax < thr) {
            if (!active) break;
            active = null;
            continue;
          }
          if (!active) active = cols.map((_, j) => j).filter(j => b[j] !== 0);
          if (!active.length) active = null;
        }
        for (let i = 0; i < n; i++) {
          let e = b0;
          for (let j = 0; j < p; j++) if (b[j]) e += b[j] * cols[j][i];
          eta[i] = e;
        }
        if (family !== "binomial") break;
        let ch = sq(b0 - b0Old);
        for (let j = 0; j < p; j++) ch = Math.max(ch, sq(b[j] - bOld[j]));
        if (ch < thr) break;
      }
      const beta = Array.from(b, (v, j) => v / st.s[j]);
      const int0 = b0 - beta.reduce((a, v, j) => a + v * st.m[j], 0);
      out.push({ lambda: lam, beta, intercept: int0, bStd: Array.from(b), b0Std: b0, df: beta.filter(v => v !== 0).length });
    }
    return out;
  }
  function lambdaSeq(y, X, family, alpha, o = {}) {
    const n = y.length,
      p = X[0].length;
    const st = o.std || standardize(X);
    const ybar = y.reduce((a, b) => a + b, 0) / n;
    let mx = 0;
    for (let j = 0; j < p; j++) {
      let g = 0;
      for (let i = 0; i < n; i++) g += st.Z[i][j] * (y[i] - ybar);
      mx = Math.max(mx, Math.abs(g / n));
    }
    const lmax = mx / Math.max(alpha, 1e-3);
    const ratio = o.ratio ?? (n > p ? 1e-4 : 1e-2);
    const K = o.nlambda || 100;
    return Array.from({ length: K }, (_, k) => lmax * Math.pow(ratio, k / (K - 1)));
  }
  function predictLin(fit, X, family) {
    return X.map(x => {
      const e = fit.intercept + dot(fit.beta, x);
      return family === "binomial" ? expit(e) : e;
    });
  }
  /** Validation croisée de la pénalisation : λ minimisant la déviance moyenne (λ_min) et plus grand λ à moins d'une erreur-type (λ_1se). */
  function enetCV(y, X, family, alpha, o = {}) {
    const n = y.length;
    const K = o.k || 10;
    const fo = o.folds || folds(y, K, o.seed || 20240101, family === "binomial");
    const std = o.noStd ? noStd(X) : standardize(X);
    const lam = o.lambdas || lambdaSeq(y, X, family, alpha, { std });
    const dev = lam.map(() => []);
    const oof = lam.map(() => new Array(n));
    const pgh = PGX.task(TTp("Validation croisée : pli", "Cross-validation: fold"), K + 1);
    for (let f = 0; f < K; f++) {
      PGX.step(pgh, f);
      const tr = [],
        te = [];
      for (let i = 0; i < n; i++) (fo[i] === f ? te : tr).push(i);
      if (!te.length || !tr.length) continue;
      const path = enetPath(
        tr.map(i => y[i]),
        tr.map(i => X[i]),
        family,
        alpha,
        lam,
        { thresh: o.cvThresh || 1e-9, noStd: o.noStd }
      );
      path.forEach((fit, l) => {
        const pr = predictLin(
          fit,
          te.map(i => X[i]),
          family
        );
        let d = 0;
        te.forEach((i, q) => {
          oof[l][i] = pr[q];
          d += family === "binomial" ? -2 * (y[i] * Math.log(clampP(pr[q])) + (1 - y[i]) * Math.log(1 - clampP(pr[q]))) : sq(y[i] - pr[q]);
        });
        dev[l].push(d / te.length);
      });
    }
    PGX.step(pgh, K);
    const cvm = dev.map(a => a.reduce((s, v) => s + v, 0) / a.length),
      cvsd = dev.map((a, l) => Math.sqrt(a.reduce((s, v) => s + sq(v - cvm[l]), 0) / (a.length - 1) / a.length));
    let iMin = 0;
    cvm.forEach((v, l) => {
      if (v < cvm[iMin]) iMin = l;
    });
    let i1 = iMin;
    for (let l = 0; l < iMin; l++)
      if (cvm[l] <= cvm[iMin] + cvsd[iMin]) {
        i1 = l;
        break;
      }
    const path = enetPath(y, X, family, alpha, lam, { std });
    return { lambda: lam, cvm, cvsd, iMin, i1se: i1, path, oofMin: oof[iMin], oof1se: oof[i1], oofAll: oof, folds: fo };
  }

  /* ---------------- régression logistique de Firth ---------------- */
  /** Vraisemblance pénalisée l*(β) = l(β) + ½ log|I(β)| (prior de Jeffreys). fixed : { j: valeur } paramètres fixés (profil). */
  function firthFit(y, X, fixed = {}, start = null) {
    const n = y.length,
      p = X[0].length;
    let beta = start ? start.slice() : new Array(p).fill(0);
    for (const j in fixed) beta[j] = fixed[j];
    const free = Array.from({ length: p }, (_, j) => j).filter(j => !(j in fixed));
    const ev = b => {
      const eta = X.map(x => dot(x, b));
      const pr = eta.map(e => clampP(expit(e)));
      const w = pr.map(q => q * (1 - q));
      const I = zeros(p, p);
      for (let i = 0; i < n; i++) {
        const x = X[i],
          wi = w[i];
        for (let a = 0; a < p; a++) for (let c = 0; c <= a; c++) I[a][c] += wi * x[a] * x[c];
      }
      for (let a = 0; a < p; a++) for (let c = a + 1; c < p; c++) I[a][c] = I[c][a];
      const dI = SS.det(I.map(r => r.slice()));
      if (!(dI > 0)) return null;
      let l = 0;
      for (let i = 0; i < n; i++) l += y[i] * Math.log(pr[i]) + (1 - y[i]) * Math.log(1 - pr[i]);
      return { l: l + 0.5 * Math.log(dI), pr, w, I };
    };
    let E = ev(beta);
    if (!E) return { error: "information singulière" };
    let it = 0,
      conv = false;
    for (it = 1; it <= 200; it++) {
      const Ii = inv(E.I.map(r => r.slice()));
      if (!Ii) return { error: "information singulière" };
      const U = new Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        const x = X[i];
        const h = E.w[i] * dot(x, matVec(Ii, x));
        const r = y[i] - E.pr[i] + h * (0.5 - E.pr[i]);
        for (let a = 0; a < p; a++) U[a] += x[a] * r;
      }
      const Isub = free.map(a => free.map(c => E.I[a][c]));
      const Is = inv(Isub);
      if (!Is) return { error: "information singulière" };
      const d = matVec(
        Is,
        free.map(a => U[a])
      );
      const mx = Math.max(...d.map(Math.abs), 0);
      const sc = mx > 5 ? 5 / mx : 1;
      let t = sc,
        nb,
        NE;
      for (let h = 0; h < 30; h++) {
        nb = beta.slice();
        free.forEach((a, q) => {
          nb[a] += t * d[q];
        });
        NE = ev(nb);
        if (NE && NE.l >= E.l - 1e-12) break;
        t /= 2;
      }
      if (!NE) return { error: "non convergence" };
      const ch = Math.max(...free.map(a => Math.abs(nb[a] - beta[a])), 0);
      beta = nb;
      E = NE;
      if (ch < 1e-10 && Math.max(...free.map(a => Math.abs(U[a])), 0) < 1e-8) {
        conv = true;
        break;
      }
      if (ch < 1e-12) {
        conv = true;
        break;
      }
    }
    return { beta, l: E.l, I: E.I, iterations: it, converged: conv };
  }
  /** Firth complet : estimations, ES (inverse de l'information), tests du rapport de vraisemblance pénalisée et IC par profil (comme logistf). */
  function firth(y, X, o = {}) {
    const f = firthFit(y, X);
    if (f.error) return f;
    const p = X[0].length;
    const V = inv(f.I.map(r => r.slice()));
    const q = SS.chi2q ? SS.chi2q(0.95, 1) : 3.841458820694124;
    const coefs = f.beta.map((b, j) => {
      const se = Math.sqrt(V[j][j]);
      const r0 = firthFit(y, X, { [j]: 0 }, f.beta);
      const lr = r0.error ? NaN : Math.max(0, 2 * (f.l - r0.l));
      const pv = isFinite(lr) ? 1 - pchisq(lr, 1) : NaN;
      let lo = NaN,
        hi = NaN;
      if (o.profile !== false) {
        const g = c => {
          const r = firthFit(y, X, { [j]: c }, f.beta);
          return r.error ? NaN : 2 * (f.l - r.l) - q;
        };
        const root = dirn => {
          let a = b,
            fa = -q,
            step = Math.max(se, 1e-3),
            c = b + dirn * step,
            fc = g(c);
          let k = 0;
          while (isFinite(fc) && fc < 0 && k < 60) {
            a = c;
            fa = fc;
            step *= 1.6;
            c = b + dirn * step;
            fc = g(c);
            k++;
          }
          if (!isFinite(fc) || fc < 0) return NaN;
          for (let it = 0; it < 80; it++) {
            const m = (a + c) / 2,
              fm = g(m);
            if (!isFinite(fm)) return NaN;
            if (fm < 0) {
              a = m;
              fa = fm;
            } else {
              c = m;
              fc = fm;
            }
            if (Math.abs(c - a) < 1e-9 * (1 + Math.abs(m))) break;
          }
          void fa;
          return (a + c) / 2;
        };
        lo = root(-1);
        hi = root(1);
      }
      return { b, se, lr, p: pv, lo, hi };
    });
    return { beta: f.beta, cov: V, coefs, l: f.l, converged: f.converged };
  }

  /* ---------------- élimination récursive avec validation croisée (comme sklearn RFECV, pas de 1) ---------------- */
  function linFit(y, X, family) {
    const f = glmFit(
      y,
      X.map(x => [1, ...x]),
      family
    );
    return f.error ? null : { intercept: f.beta[0], beta: f.beta.slice(1) };
  }
  function rfeRank(y, X, family, feats) {
    const order = [];
    let rem = feats.slice();
    const scores = [];
    while (rem.length) {
      const f = linFit(
        y,
        X.map(x => rem.map(j => x[j])),
        family
      );
      if (!f) return null;
      scores.push({ feats: rem.slice(), fit: f });
      if (rem.length === 1) {
        order.push(rem[0]);
        break;
      }
      let k = 0;
      f.beta.forEach((v, q) => {
        if (Math.abs(v) < Math.abs(f.beta[k])) k = q;
      });
      order.push(rem[k]);
      rem = rem.filter((_, q) => q !== k);
    }
    return { elim: order, scores };
  }
  function rfecv(y, X, family, o = {}) {
    const n = y.length,
      p = X[0].length;
    const K = o.k || 5;
    const fo = o.folds || folds(y, K, o.seed || 20240101, family === "binomial");
    const all = Array.from({ length: p }, (_, j) => j);
    const sc = Array.from({ length: p }, () => []); // sc[m-1] : scores pour m variables
    const pgh = PGX.task(TTp("Élimination récursive : pli", "Recursive elimination: fold"), K);
    for (let f = 0; f < K; f++) {
      PGX.step(pgh, f);
      const tr = [],
        te = [];
      for (let i = 0; i < n; i++) (fo[i] === f ? te : tr).push(i);
      const R = rfeRank(
        tr.map(i => y[i]),
        tr.map(i => X[i]),
        family,
        all
      );
      if (!R) return { error: "modèle non estimable dans un pli" };
      for (const s of R.scores) {
        const pr = te.map(i => {
          const e =
            s.fit.intercept +
            dot(
              s.fit.beta,
              s.feats.map(j => X[i][j])
            );
          return family === "binomial" ? expit(e) : e;
        });
        const yt = te.map(i => y[i]);
        sc[s.feats.length - 1].push(family === "binomial" ? auc(yt, pr) : regMetrics(yt, pr).r2);
      }
    }
    PGX.done(pgh);
    const mean = sc.map(a => a.reduce((s, v) => s + v, 0) / a.length),
      sd = sc.map((a, m) => Math.sqrt(a.reduce((s, v) => s + sq(v - mean[m]), 0) / a.length));
    let best = 0;
    mean.forEach((v, m) => {
      if (v > mean[best]) best = m;
    });
    const nSel = best + 1;
    const R = rfeRank(y, X, family, all);
    const ranking = new Array(p).fill(0);
    R.elim.forEach((j, q) => {
      ranking[j] = Math.max(1, p - q - nSel + 1);
    });
    const sel = all.filter(j => ranking[j] === 1);
    return { nSelected: nSel, selected: sel, ranking, cvMean: mean, cvSd: sd, folds: fo };
  }

  /* ---------------- arbres : discrétisation (valeurs uniques jusqu'à 256, sinon quantiles) ---------------- */
  function binner(X, maxBins = 256) {
    const n = X.length,
      p = X[0].length;
    const cuts = [],
      B = [];
    for (let j = 0; j < p; j++) {
      const v = [];
      for (let i = 0; i < n; i++) {
        const x = X[i][j];
        if (Number.isFinite(x)) v.push(x);
      }
      v.sort((a, b) => a - b);
      const u = [];
      for (const x of v) if (!u.length || x !== u[u.length - 1]) u.push(x);
      let c;
      if (u.length <= maxBins) c = u;
      else {
        c = [];
        for (let q = 1; q <= maxBins; q++) {
          const x = v[Math.min(v.length - 1, Math.floor((q * v.length) / maxBins) - 1)];
          if (!c.length || x > c[c.length - 1]) c.push(x);
        }
        if (c[c.length - 1] < u[u.length - 1]) c.push(u[u.length - 1]);
      }
      cuts.push(c);
      const b = new Uint16Array(n);
      for (let i = 0; i < n; i++) {
        const x = X[i][j];
        if (!Number.isFinite(x)) {
          b[i] = 65535;
          continue;
        }
        let lo = 0,
          hi = c.length - 1;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (c[m] < x) lo = m + 1;
          else hi = m;
        }
        b[i] = lo;
      }
      B.push(b);
    }
    return { cuts, B, p };
  }
  /** Seuil numérique d'une coupure « bin ≤ t » : milieu entre la valeur t et la suivante (application aux nouvelles données). */
  const cutVal = (c, t) => (t + 1 < c.length ? (c[t] + c[t + 1]) / 2 : Infinity);
  function predictTree(node, x) {
    while (node.f !== undefined) {
      const v = x[node.f];
      node = !Number.isFinite(v) ? (node.dl ? node.l : node.r) : v < node.thr ? node.l : node.r;
    }
    return node.v;
  }

  /* ---------------- boosting de gradient (algorithme d'XGBoost : gradient et hessien, λ, γ, poids minimal des enfants) ---------------- */
  function gbFit(y, X, family, o = {}) {
    const n = y.length;
    const nT = o.nTrees ?? 200,
      eta = o.eta ?? 0.1,
      depth = o.maxDepth ?? 4,
      lam = o.lambda ?? 1,
      gam = o.gamma ?? 0,
      mcw = o.minChildWeight ?? 1,
      sub = o.subsample ?? 1,
      colS = o.colsample ?? 1;
    const r = SS.rng(o.seed || 20240101);
    const BN = o.binner || binner(X);
    const p = BN.p;
    const ybar = y.reduce((a, b) => a + b, 0) / n;
    const base = o.baseScore ?? (family === "binomial" ? Math.log(Math.max(1e-6, ybar) / Math.max(1e-6, 1 - ybar)) : ybar);
    const F = new Float64Array(n).fill(base);
    const trees = [];
    const gain = new Float64Array(p);
    const g = new Float64Array(n),
      h = new Float64Array(n);
    const pgh = PGX.task(TTp("Boosting : arbres", "Boosting: trees"), nT);
    for (let t = 0; t < nT; t++) {
      PGX.step(pgh, t);
      for (let i = 0; i < n; i++) {
        if (family === "binomial") {
          const q = expit(F[i]);
          g[i] = q - y[i];
          h[i] = Math.max(q * (1 - q), 1e-16);
        } else {
          g[i] = F[i] - y[i];
          h[i] = 1;
        }
      }
      let rows = [];
      for (let i = 0; i < n; i++) if (sub >= 1 || r() < sub) rows.push(i);
      const feats = Array.from({ length: p }, (_, j) => j).filter(() => colS >= 1 || r() < colS);
      if (!feats.length) feats.push(Math.floor(r() * p));
      const build = (idx, d) => {
        let G = 0,
          H = 0;
        for (const i of idx) {
          G += g[i];
          H += h[i];
        }
        const leaf = { v: (-G / (H + lam)) * eta, c: H };
        if (d >= depth || idx.length < 2) return leaf;
        let best = { gain: 1e-6 };
        const root = (G * G) / (H + lam);
        for (const j of feats) {
          const c = BN.cuts[j],
            b = BN.B[j];
          const nb = c.length;
          const gh = new Float64Array(nb),
            hh = new Float64Array(nb);
          let gm = 0,
            hm = 0;
          for (const i of idx) {
            const k = b[i];
            if (k === 65535) {
              gm += g[i];
              hm += h[i];
            } else {
              gh[k] += g[i];
              hh[k] += h[i];
            }
          }
          for (const dl of hm > 0 ? [false, true] : [false]) {
            let GL = dl ? gm : 0,
              HL = dl ? hm : 0;
            for (let k = 0; k < nb - 1; k++) {
              GL += gh[k];
              HL += hh[k];
              const GR = G - GL,
                HR = H - HL;
              if (HL < mcw || HR < mcw) continue;
              if (hh[k] === 0 && gh[k] === 0) continue;
              const ga = (GL * GL) / (HL + lam) + (GR * GR) / (HR + lam) - root;
              if (ga > best.gain) best = { gain: ga, f: j, t: k, dl };
            }
          }
        }
        if (best.f === undefined || best.gain <= gam) return leaf;
        gain[best.f] += best.gain;
        const b = BN.B[best.f];
        const L = [],
          R = [];
        let nx = 65535;
        for (const i of idx) {
          const k = b[i];
          ((k === 65535 ? best.dl : k <= best.t) ? L : R).push(i);
          if (k !== 65535 && k > best.t && k < nx) nx = k;
        }
        const cc = BN.cuts[best.f]; /* seuil : milieu entre les valeurs voisines présentes dans le nœud, comme xgboost (algorithme exact) */
        return {
          f: best.f,
          thr: nx === 65535 ? cutVal(cc, best.t) : (cc[best.t] + cc[nx]) / 2,
          dl: best.dl,
          c: H,
          l: build(L, d + 1),
          r: build(R, d + 1)
        };
      };
      const tree = build(rows, 0);
      trees.push(tree);
      const apply = (node, i) => {
        while (node.f !== undefined) {
          const k = BN.B[node.f][i];
          node = k === 65535 ? (node.dl ? node.l : node.r) : BN.cuts[node.f][k] < node.thr ? node.l : node.r;
        }
        return node.v;
      };
      for (let i = 0; i < n; i++) F[i] += apply(tree, i);
    }
    PGX.done(pgh);
    const tot = gain.reduce((a, b) => a + b, 0) || 1;
    return {
      trees,
      base,
      family,
      importance: Array.from(gain, v => v / tot),
      fitted: Array.from(F, e => (family === "binomial" ? expit(e) : e))
    };
  }
  function gbPredict(m, X) {
    return X.map(x => {
      let e = m.base;
      for (const t of m.trees) e += predictTree(t, x);
      return m.family === "binomial" ? expit(e) : e;
    });
  }

  /* ---------------- forêt aléatoire (CART : Gini ou erreur quadratique ; bootstrap ; mtry variables par nœud) ---------------- */
  function rfFit(y, X, family, o = {}) {
    const n = y.length;
    const BN = o.binner || binner(X);
    const p = BN.p;
    const nT = o.nTrees ?? 300;
    const mtry = o.mtry || Math.max(1, family === "binomial" ? Math.floor(Math.sqrt(p)) : Math.floor(p / 3) || 1);
    const minLeaf = o.minLeaf ?? (family === "binomial" ? 1 : 5);
    const maxDepth = o.maxDepth ?? 1e9;
    const r = SS.rng(o.seed || 20240101);
    const trees = [],
      inbag = [];
    const imp = new Float64Array(p);
    const pgh = PGX.task(TTp("Forêt aléatoire : arbres", "Random forest: trees"), nT);
    for (let t = 0; t < nT; t++) {
      PGX.step(pgh, t);
      const w = new Float64Array(n);
      for (let i = 0; i < n; i++) w[Math.floor(r() * n)]++;
      const idx0 = [];
      for (let i = 0; i < n; i++) if (w[i] > 0) idx0.push(i);
      inbag.push(w);
      const stat = idx => {
        let W = 0,
          S1 = 0,
          S2 = 0;
        for (const i of idx) {
          W += w[i];
          S1 += w[i] * y[i];
          S2 += w[i] * y[i] * y[i];
        }
        return { W, S1, S2 };
      };
      const impur = (W, S1, S2) => (family === "binomial" ? W * (1 - sq(S1 / W) - sq(1 - S1 / W)) : S2 - (S1 * S1) / W); // Gini × poids ou SCE
      const build = (idx, d) => {
        const s = stat(idx);
        const leaf = { v: s.S1 / s.W, c: s.W };
        const cnt = idx.length;
        if (d >= maxDepth || s.W < 2 * minLeaf || (family === "binomial" && (s.S1 === 0 || s.S1 === s.W)) || cnt < 2) return leaf;
        const I0 = impur(s.W, s.S1, s.S2);
        let best = { dec: 1e-12 };
        const fs = Array.from({ length: p }, (_, j) => j);
        for (let q = 0; q < Math.min(mtry, p); q++) {
          const k = q + Math.floor(r() * (p - q));
          [fs[q], fs[k]] = [fs[k], fs[q]];
        }
        let tried = 0;
        for (let q = 0; q < p && (tried < mtry || best.f === undefined); q++) {
          const j = fs[q];
          tried++;
          const c = BN.cuts[j],
            b = BN.B[j],
            nb = c.length;
          if (nb < 2) continue;
          /* histogramme compact : seulement les classes présentes dans le nœud (petits nœuds), sinon tableau complet */
          let ks, hw, h1, h2;
          let mw = 0,
            m1 = 0,
            m2 = 0;
          if (cnt * 4 < nb) {
            const mp = new Map();
            for (const i of idx) {
              const k = b[i],
                wi = w[i],
                yi = y[i];
              if (k === 65535) {
                mw += wi;
                m1 += wi * yi;
                m2 += wi * yi * yi;
                continue;
              }
              let e = mp.get(k);
              if (!e) {
                e = [0, 0, 0];
                mp.set(k, e);
              }
              e[0] += wi;
              e[1] += wi * yi;
              e[2] += wi * yi * yi;
            }
            ks = [...mp.keys()].sort((a2, b2) => a2 - b2);
            hw = ks.map(k => mp.get(k)[0]);
            h1 = ks.map(k => mp.get(k)[1]);
            h2 = ks.map(k => mp.get(k)[2]);
          } else {
            const W0 = new Float64Array(nb),
              Y1 = new Float64Array(nb),
              Y2 = new Float64Array(nb);
            for (const i of idx) {
              const k = b[i],
                wi = w[i],
                yi = y[i];
              if (k === 65535) {
                mw += wi;
                m1 += wi * yi;
                m2 += wi * yi * yi;
              } else {
                W0[k] += wi;
                Y1[k] += wi * yi;
                Y2[k] += wi * yi * yi;
              }
            }
            ks = [];
            hw = [];
            h1 = [];
            h2 = [];
            for (let k = 0; k < nb; k++)
              if (W0[k] > 0) {
                ks.push(k);
                hw.push(W0[k]);
                h1.push(Y1[k]);
                h2.push(Y2[k]);
              }
          }
          for (const dl of mw > 0 ? [false, true] : [false]) {
            let LW = dl ? mw : 0,
              L1 = dl ? m1 : 0,
              L2 = dl ? m2 : 0;
            for (let q = 0; q < ks.length - 1; q++) {
              LW += hw[q];
              L1 += h1[q];
              L2 += h2[q];
              const RW = s.W - LW;
              if (LW < minLeaf || RW < minLeaf) continue;
              const dec = I0 - impur(LW, L1, L2) - impur(RW, s.S1 - L1, s.S2 - L2);
              if (dec > best.dec) best = { dec, f: j, t: ks[q], t2: ks[q + 1], dl };
            }
          }
          if (tried >= mtry && best.f !== undefined) break;
        }
        if (best.f === undefined) return leaf;
        imp[best.f] += best.dec;
        const b = BN.B[best.f];
        const L = [],
          R = [];
        for (const i of idx) {
          const k = b[i];
          ((k === 65535 ? best.dl : k <= best.t) ? L : R).push(i);
        }
        if (!L.length || !R.length) return leaf;
        return {
          f: best.f,
          thr: (BN.cuts[best.f][best.t] + BN.cuts[best.f][best.t2]) / 2,
          dl: best.dl,
          c: s.W,
          l: build(L, d + 1),
          r: build(R, d + 1)
        };
      }; /* seuil local, comme scikit-learn */
      trees.push(build(idx0, 0));
    }
    // prédictions hors sac (OOB)
    const oob = new Float64Array(n),
      oc = new Int32Array(n);
    const leafOf = (node, i) => {
      while (node.f !== undefined) {
        const k = BN.B[node.f][i];
        node = k === 65535 ? (node.dl ? node.l : node.r) : BN.cuts[node.f][k] < node.thr ? node.l : node.r;
      }
      return node.v;
    };
    trees.forEach((tr, t) => {
      const w = inbag[t];
      for (let i = 0; i < n; i++)
        if (w[i] === 0) {
          oob[i] += leafOf(tr, i);
          oc[i]++;
        }
    });
    PGX.done(pgh);
    const tot = imp.reduce((a, b) => a + b, 0) || 1;
    return {
      trees,
      family,
      inbag,
      oob: Array.from(oob, (v, i) => (oc[i] ? v / oc[i] : NaN)),
      oobCount: oc,
      importance: Array.from(imp, v => v / tot),
      BN,
      leafOf
    };
  }
  function rfPredict(m, X) {
    const h = X.length > 5000 ? PGX.task("", X.length, false) : null;
    const r = X.map((x, i) => {
      if (h && (i & 2047) === 0) PGX.step(h, i);
      return m.trees.reduce((a, t) => a + predictTree(t, x), 0) / m.trees.length;
    });
    PGX.done(h);
    return r;
  }
  /** Importance par permutation sur les prédictions hors sac (perte d'AUC ou hausse de l'erreur quadratique). */
  function rfPermImportance(m, y, X, seed = 20240101, maxRows = 5000) {
    const n = y.length,
      p = X[0].length;
    const r = SS.rng(seed);
    let ok = m.oob.map((v, i) => (Number.isFinite(v) ? i : -1)).filter(i => i >= 0);
    if (ok.length > maxRows) {
      for (let i = ok.length - 1; i > 0; i--) {
        const k = Math.floor(r() * (i + 1));
        [ok[i], ok[k]] = [ok[k], ok[i]];
      }
      ok = ok.slice(0, maxRows).sort((a2, b2) => a2 - b2);
    } /* sous-échantillon hors sac pour les grands effectifs */
    const score = pr =>
      m.family === "binomial"
        ? auc(
            ok.map(i => y[i]),
            ok.map(i => pr[i])
          )
        : -(
            regMetrics(
              ok.map(i => y[i]),
              ok.map(i => pr[i])
            ).rmse ** 2
          );
    const base = score(m.oob);
    const out = [];
    const pgh = PGX.task(TTp("Importance par permutation : variable", "Permutation importance: variable"), p);
    for (let j = 0; j < p; j++) {
      PGX.step(pgh, j);
      const PV = X.map(x => x[j]);
      const perm = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) {
        const k = Math.floor(r() * (i + 1));
        [perm[i], perm[k]] = [perm[k], perm[i]];
      }
      const acc = new Float64Array(n),
        cnt = new Int32Array(n);
      for (const i of ok) {
        const x = X[i],
          keep = x[j];
        x[j] = PV[perm[i]];
        m.trees.forEach((tr, t) => {
          if (m.inbag[t][i] === 0) {
            acc[i] += predictTree(tr, x);
            cnt[i]++;
          }
        });
        x[j] = keep;
      }
      out.push(base - score(Array.from(acc, (v, i) => (cnt[i] ? v / cnt[i] : NaN))));
    }
    return out;
  }
  /** Validation croisée d'un modèle (gb ou rf) : prédictions hors pli. */
  function cvPredict(y, X, family, kind, o = {}) {
    const n = y.length;
    const K = o.k || 5;
    const fo = o.folds || folds(y, K, o.seed || 20240101, family === "binomial");
    const oof = new Array(n).fill(NaN);
    const pgh = PGX.task(TTp("Validation croisée : pli", "Cross-validation: fold"), K);
    for (let f = 0; f < K; f++) {
      PGX.step(pgh, f);
      const tr = [],
        te = [];
      for (let i = 0; i < n; i++) (fo[i] === f ? te : tr).push(i);
      const Xt = tr.map(i => X[i]),
        yt = tr.map(i => y[i]);
      const m = kind === "gb" ? gbFit(yt, Xt, family, o) : rfFit(yt, Xt, family, o);
      const pr = (kind === "gb" ? gbPredict : rfPredict)(
        m,
        te.map(i => X[i])
      );
      te.forEach((i, q) => {
        oof[i] = pr[q];
      });
    }
    PGX.done(pgh);
    return { oof, folds: fo };
  }

  /** Boosting avec arrêt précoce par validation croisée : chaque pli ajuste jusqu'à o.nTrees arbres, la perte hors pli est suivie arbre par arbre
   *  (log-vraisemblance binomiale ou erreur quadratique) ; le nombre d'arbres retenu minimise la perte moyenne. Les prédictions hors pli
   *  utilisent ce nombre d'arbres dans chaque pli (même choix et mêmes plis que la performance affichée : légèrement optimiste). */
  function gbCV(y, X, family, o = {}) {
    const n = y.length;
    const K = o.k || 5;
    const fo = o.folds || folds(y, K, o.seed || 20240101, family === "binomial");
    const T = o.nTrees ?? 500;
    const loss = new Float64Array(T);
    const mods = [];
    const pgh = PGX.task(TTp("Arrêt précoce : pli", "Early stopping: fold"), K);
    for (let f = 0; f < K; f++) {
      PGX.step(pgh, f);
      const tr = [],
        te = [];
      for (let i = 0; i < n; i++) (fo[i] === f ? te : tr).push(i);
      const m = gbFit(
        tr.map(i => y[i]),
        tr.map(i => X[i]),
        family,
        o
      );
      mods.push([m, te]);
      const e = new Float64Array(te.length).fill(m.base);
      for (let t = 0; t < m.trees.length; t++) {
        let L = 0;
        for (let q = 0; q < te.length; q++) {
          e[q] += predictTree(m.trees[t], X[te[q]]);
          const yi = y[te[q]];
          if (family === "binomial") {
            const pq = Math.min(1 - 1e-12, Math.max(1e-12, expit(e[q])));
            L -= yi * Math.log(pq) + (1 - yi) * Math.log(1 - pq);
          } else L += sq(yi - e[q]);
        }
        loss[t] += L;
      }
    }
    PGX.done(pgh);
    let best = 0;
    for (let t = 1; t < T; t++) if (loss[t] < loss[best]) best = t;
    const nBest = best + 1;
    const oof = new Array(n).fill(NaN);
    mods.forEach(([m, te]) => {
      const mm = { ...m, trees: m.trees.slice(0, nBest) };
      gbPredict(
        mm,
        te.map(i => X[i])
      ).forEach((v, q) => {
        oof[te[q]] = v;
      });
    });
    return { oof, folds: fo, nBest, curve: Array.from(loss, v => v / n) };
  }

  /** Recalibration des probabilités prédites : logistique (Platt, sur le logit) ou isotonique (PAV). Renvoie une fonction p → p calibrée. */
  function calibrator(y, p, kind) {
    const cp = v => Math.min(1 - 1e-6, Math.max(1e-6, v));
    if (kind === "logistic") {
      const f = glmFit(
        y,
        p.map(v => [1, Math.log(cp(v) / (1 - cp(v)))]),
        "binomial"
      );
      if (f.error) return v => v;
      const [a, b] = f.beta;
      return v => expit(a + b * Math.log(cp(v) / (1 - cp(v))));
    }
    const ord = p.map((v, i) => i).sort((i, j) => p[i] - p[j]);
    const bl = [];
    for (const i of ord) {
      bl.push({ s: y[i], w: 1, lo: p[i], hi: p[i] });
      while (bl.length > 1 && bl[bl.length - 2].s / bl[bl.length - 2].w >= bl[bl.length - 1].s / bl[bl.length - 1].w) {
        const b2 = bl.pop(),
          b1 = bl[bl.length - 1];
        b1.s += b2.s;
        b1.w += b2.w;
        b1.hi = b2.hi;
      }
    }
    const xs = bl.map(b => (b.lo + b.hi) / 2),
      ys = bl.map(b => Math.min(1 - 1e-4, Math.max(1e-4, b.s / b.w)));
    return v => {
      if (v <= xs[0]) return ys[0];
      if (v >= xs[xs.length - 1]) return ys[ys.length - 1];
      let k = 1;
      while (xs[k] < v) k++;
      const t = (v - xs[k - 1]) / (xs[k] - xs[k - 1] || 1);
      return ys[k - 1] + t * (ys[k] - ys[k - 1]);
    };
  }
  /** Recalibration croisée : pour chaque pli, calibrateur ajusté sur les prédictions hors pli des autres plis, appliqué au pli. */
  function recalCV(y, oof, fo, kind) {
    const out = oof.slice();
    const K = Math.max(...fo) + 1;
    for (let f = 0; f < K; f++) {
      const tr = [],
        te = [];
      oof.forEach((v, i) => {
        if (!isFinite(v)) return;
        (fo[i] === f ? te : tr).push(i);
      });
      if (!te.length || tr.length < 10) continue;
      const cal = calibrator(
        tr.map(i => y[i]),
        tr.map(i => oof[i]),
        kind
      );
      te.forEach(i => {
        out[i] = cal(oof[i]);
      });
    }
    return out;
  }

  return {
    calibrator,
    recalCV,
    folds,
    standardize,
    auc,
    calib,
    binMetrics,
    regMetrics,
    stepwise,
    stepStability,
    enetPath,
    lambdaSeq,
    enetCV,
    predictLin,
    firthFit,
    firth,
    linFit,
    rfeRank,
    rfecv,
    binner,
    gbFit,
    gbPredict,
    gbCV,
    rfFit,
    rfPredict,
    rfPermImportance,
    cvPredict,
    predictTree
  };
})();
if (typeof module !== "undefined") module.exports = ML;
