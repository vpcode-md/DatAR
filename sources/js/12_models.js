// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Modèles complémentaires : survie (Kaplan-Meier, log-rank, Cox),
   comparaisons multiples, ROC, régressions linéaire / Poisson / binomiale
   négative, score de propension, nombre de sujets nécessaires, imputation
   multiple, modèles longitudinaux avancés.
   Chaque fonction est vérifiée contre R (survival, MASS, nlme, stats)
   ou Python (statsmodels, scipy) : voir tests/moteur.
   ===================================================================== */
const M = (() => {
  const PGX = typeof PG !== "undefined" ? PG : { task: () => null, step() {}, done() {}, note() {} };
  const TTp = typeof T === "function" ? T : a => a;
  const SS = typeof S !== "undefined" ? S : require("./10_stats.js");
  const { isNum, sum, mean, pnorm, qnorm, pt, qt, pf, pchisq, solve, lgamma, Z975 } = SS;
  const J = SS.J;
  const sq = x => x * x;
  const inv = A => solve(A.map(r => r.slice()));
  const matVec = (A, v) => A.map(r => r.reduce((s, a, j) => s + a * v[j], 0));
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const zeros = (n, m) => Array.from({ length: n }, () => new Array(m).fill(0));
  /** Forme quadratique u' A⁻¹ u (NaN si A singulière). */
  const quad = (u, A) => {
    const x = solve(
      A.map(r => r.slice()),
      u.slice()
    );
    return x ? dot(u, x) : NaN;
  };

  /* ------------------------------------------------------------------
     SURVIE
     ------------------------------------------------------------------ */
  /** Paires (temps, statut) valides, triées par temps croissant. */
  function survPairs(time, status) {
    const P = [];
    for (let i = 0; i < time.length; i++) {
      const t = time[i],
        s = status[i];
      if (isNum(t) && t >= 0 && (s === 0 || s === 1)) P.push([t, s, i]);
    }
    return P.sort((a, b) => a[0] - b[0]);
  }
  /** Kaplan-Meier (comme survfit, conf.type = "log") : une ligne par temps distinct (évènements et censures). */
  function km(time, status, conf = 0.95) {
    const P = survPairs(time, status);
    const z = qnorm(1 - (1 - conf) / 2);
    const out = { n: P.length, events: 0, time: [], nrisk: [], nevent: [], ncens: [], surv: [], se: [], lower: [], upper: [] };
    let S = 1,
      v = 0,
      i = 0,
      atRisk = P.length;
    while (i < P.length) {
      const t = P[i][0];
      let d = 0,
        c = 0;
      while (i < P.length && P[i][0] === t) {
        if (P[i][1]) d++;
        else c++;
        i++;
      }
      const n = atRisk;
      if (d) {
        S *= 1 - d / n;
        v = n > d ? v + d / (n * (n - d)) : Infinity;
      }
      out.events += d;
      const se = S > 0 && isFinite(v) ? Math.sqrt(v) : NaN;
      out.time.push(t);
      out.nrisk.push(n);
      out.nevent.push(d);
      out.ncens.push(c);
      out.surv.push(S);
      out.se.push(se);
      out.lower.push(isNum(se) ? S * Math.exp(-z * se) : S === 0 ? NaN : NaN);
      out.upper.push(isNum(se) ? Math.min(1, S * Math.exp(z * se)) : NaN);
      atRisk -= d + c;
    }
    /* au-delà de S = 0, l'IC n'est pas défini (comme R) */
    const q = p => kmQuantile(out, p);
    out.median = q(0.5);
    out.q = q;
    return out;
  }
  /** Quantile de survie et son IC (algorithme de survival:::findq : milieu des plateaux, tolérance √ε). */
  function findq(x, y, p, tol) {
    const ok = y.map((v, i) => [x[i], v]).filter(a => isNum(a[1]));
    if (!ok.length) return NaN;
    if (Math.max(...ok.map(a => a[1])) < p) return NaN;
    const xmax = x[x.length - 1];
    const seen = new Set();
    const xs = [],
      ys = [];
    /* duplicated(y) sur le vecteur complet (y contient des NA éventuels, retirés par approx) */
    for (let i = 0; i < y.length; i++) {
      const k = isNum(y[i]) ? y[i] : "NA";
      if (seen.has(k)) continue;
      seen.add(k);
      xs.push(x[i]);
      ys.push(y[i]);
    }
    const n = ys.length;
    const idxs = ys
      .map((v, i) => [v, i + 1])
      .filter(a => isNum(a[0]))
      .sort(
        (a, b) => a[0] - b[0]
      ); /* approx() de R trie d'abord les abscisses : indispensable quand la borne de l'IC n'est pas monotone (audit ST-01, 11/12/2026) */
    const approxC = shift => {
      const kx = idxs.map(a => a[0] + shift),
        ky = idxs.map(a => a[1]);
      if (p < kx[0] || p > kx[kx.length - 1]) return NaN;
      for (let j = 0; j < kx.length; j++) {
        if (kx[j] === p) return ky[j];
        if (kx[j] > p) return ky[j];
      }
      return NaN;
    };
    const i1 = approxC(tol),
      i2 = approxC(-tol);
    let q = (xs[i1 - 1] + xs[i2 - 1]) / 2;
    if (p === 0) q = xs[0];
    if (isNum(ys[n - 1]) && Math.abs(p - ys[n - 1]) < tol) q = (xs[i1 - 1] + xmax) / 2;
    return isNum(q) ? q : NaN;
  }
  function kmQuantile(f, p) {
    const tol = Math.sqrt(2.220446049250313e-16);
    const x = [0, ...f.time];
    const y = s => [0, ...s.map(v => (isNum(v) ? 1 - v : NaN))];
    return { est: findq(x, y(f.surv), p, tol), lo: findq(x, y(f.lower), p, tol), hi: findq(x, y(f.upper), p, tol) };
  }
  /** Survie à un temps donné (comme summary(survfit, times = t)) : dernière valeur à t ou avant. */
  function survAt(f, t) {
    let j = -1;
    for (let i = 0; i < f.time.length; i++) {
      if (f.time[i] <= t) j = i;
      else break;
    }
    if (j < 0) return { surv: 1, lower: NaN, upper: NaN, nrisk: f.n };
    let nr = 0;
    for (let i = 0; i < f.time.length; i++)
      if (f.time[i] >= t) {
        nr = f.nrisk[i];
        break;
      }
    return { surv: f.surv[j], lower: f.lower[j], upper: f.upper[j], nrisk: nr };
  }
  /** Effectifs à risque aux temps demandés (tableau sous la courbe). */
  function atRisk(time, status, ts) {
    const P = survPairs(time, status);
    return ts.map(t => P.filter(a => a[0] >= t).length);
  }

  /** Test du log-rank (survdiff, rho = 0) entre k groupes. g : étiquette de groupe par sujet. */
  function logrank(time, status, g) {
    const P = [];
    for (let i = 0; i < time.length; i++)
      if (isNum(time[i]) && time[i] >= 0 && (status[i] === 0 || status[i] === 1) && g[i] != null)
        P.push([time[i], status[i], String(g[i])]);
    const lv = [...new Set(P.map(a => a[2]))];
    const k = lv.length;
    if (k < 2) return { p: NaN, df: 0, note: "un seul groupe" };
    P.sort((a, b) => a[0] - b[0]);
    const gi = P.map(a => lv.indexOf(a[2]));
    const nr = lv.map((_, j) => gi.filter(x => x === j).length);
    const O = new Array(k).fill(0),
      E = new Array(k).fill(0),
      V = zeros(k, k);
    let i = 0;
    while (i < P.length) {
      const t = P[i][0];
      const d = new Array(k).fill(0),
        rm = new Array(k).fill(0);
      while (i < P.length && P[i][0] === t) {
        rm[gi[i]]++;
        if (P[i][1]) d[gi[i]]++;
        i++;
      }
      const n = sum(nr),
        D = sum(d);
      if (D) {
        for (let a = 0; a < k; a++) {
          O[a] += d[a];
          E[a] += (D * nr[a]) / n;
        }
        if (n > 1) {
          const f = (D * (n - D)) / (n - 1);
          for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) V[a][b] += f * (nr[a] / n) * ((a === b ? 1 : 0) - nr[b] / n);
        }
      }
      for (let a = 0; a < k; a++) nr[a] -= rm[a];
    }
    const keep = lv.map((_, j) => j).filter(j => E[j] > 0 || O[j] > 0);
    const df = keep.length - 1;
    if (df < 1) return { p: NaN, df: 0, levels: lv, O, E };
    const ix = keep.slice(0, -1);
    const u = ix.map(j => O[j] - E[j]);
    const Vs = ix.map(a => ix.map(b => V[a][b]));
    const chi2 = quad(u, Vs);
    return { chi2, df, p: 1 - pchisq(chi2, df), levels: lv, O, E, test: "logrank" };
  }

  /** Modèle de Cox (vraisemblance partielle, ex æquo d'Efron, comme coxph par défaut).
   *  X : colonnes numériques (sans constante). Lignes incomplètes exclues. */
  function cox(time, status, Xcols, names) {
    const p = Xcols.length;
    const rows = [];
    for (let i = 0; i < time.length; i++) {
      if (!(isNum(time[i]) && time[i] >= 0 && (status[i] === 0 || status[i] === 1))) continue;
      const x = Xcols.map(c => c[i]);
      if (!x.every(isNum)) continue;
      rows.push({ t: time[i], d: status[i], x, i });
    }
    const n = rows.length;
    const events = rows.filter(r => r.d).length;
    if (!n || !events || !p) return { n, events, error: !events ? "aucun évènement" : "aucune variable" };
    rows.sort((a, b) => b.t - a.t || a.d - b.d); /* temps décroissants */
    const mu = new Array(p).fill(0);
    rows.forEach(r => r.x.forEach((v, j) => (mu[j] += v / n)));
    rows.forEach(r => {
      r.xc = r.x.map((v, j) => v - mu[j]);
    });
    const evalAt = beta => {
      let ll = 0;
      const U = new Array(p).fill(0),
        I = zeros(p, p);
      let S0 = 0;
      const S1 = new Array(p).fill(0),
        S2 = zeros(p, p);
      let i = 0;
      while (i < n) {
        const t = rows[i].t;
        let D0 = 0;
        const D1 = new Array(p).fill(0),
          D2 = zeros(p, p);
        let dcount = 0;
        while (i < n && rows[i].t === t) {
          const r = rows[i];
          const eta = dot(beta, r.xc);
          const w = Math.exp(eta);
          S0 += w;
          for (let a = 0; a < p; a++) {
            S1[a] += w * r.xc[a];
            for (let b = 0; b < p; b++) S2[a][b] += w * r.xc[a] * r.xc[b];
          }
          if (r.d) {
            dcount++;
            D0 += w;
            ll += eta;
            for (let a = 0; a < p; a++) {
              U[a] += r.xc[a];
              D1[a] += w * r.xc[a];
              for (let b = 0; b < p; b++) D2[a][b] += w * r.xc[a] * r.xc[b];
            }
          }
          i++;
        }
        for (let k = 0; k < dcount; k++) {
          const f = k / dcount;
          const s0 = S0 - f * D0;
          ll -= Math.log(s0);
          const s1 = S1.map((v, a) => v - f * D1[a]);
          for (let a = 0; a < p; a++) {
            U[a] -= s1[a] / s0;
            for (let b = 0; b < p; b++) I[a][b] += (S2[a][b] - f * D2[a][b]) / s0 - (s1[a] * s1[b]) / (s0 * s0);
          }
        }
      }
      return { ll, U, I };
    };
    let beta = new Array(p).fill(0);
    let cur = evalAt(beta);
    const ll0 = cur.ll;
    const score0 = quad(cur.U, cur.I);
    let it = 0,
      conv = false;
    for (it = 1; it <= 30; it++) {
      const step = solve(
        cur.I.map(r => r.slice()),
        cur.U.slice()
      );
      if (!step) break;
      let nb = beta.map((b, j) => b + step[j]);
      let nx = evalAt(nb);
      let half = 0;
      while ((!isNum(nx.ll) || nx.ll < cur.ll - 1e-12) && half < 20) {
        nb = nb.map((b, j) => (b + beta[j]) / 2);
        nx = evalAt(nb);
        half++;
      }
      const done = Math.abs(1 - nx.ll / cur.ll) <= 1e-9;
      beta = nb;
      cur = nx;
      if (done) {
        conv = true;
        break;
      }
    }
    const V = inv(cur.I);
    const coefs = beta.map((b, j) => {
      const se = V ? Math.sqrt(V[j][j]) : NaN;
      const zz = b / se;
      return {
        name: names[j],
        b,
        se,
        hr: Math.exp(b),
        ciLo: Math.exp(b - Z975 * se),
        ciHi: Math.exp(b + Z975 * se),
        z: zz,
        p: 2 * (1 - pnorm(Math.abs(zz)))
      };
    });
    const LR = 2 * (cur.ll - ll0);
    const wald = dot(beta, matVec(cur.I, beta));
    const diverge = coefs.some(c => !isNum(c.se) || Math.abs(c.b) > 15);
    const fit = {
      n,
      events,
      p,
      coefs,
      beta,
      V,
      I: cur.I,
      ll: cur.ll,
      ll0,
      LR,
      pLR: 1 - pchisq(LR, p),
      score: score0,
      pScore: 1 - pchisq(score0, p),
      wald,
      pWald: 1 - pchisq(wald, p),
      converged: conv && !diverge,
      iterations: it,
      epv: events / p,
      rows,
      mu
    };
    fit.concordance = concordance(
      rows.map(r => r.t),
      rows.map(r => r.d),
      rows.map(r => dot(beta, r.xc))
    );
    return fit;
  }
  /** Concordance de Harrell (comme concordance() de survival, timewt = "n") : paires comparables = le plus court est un évènement ;
   *  ex æquo de prédiction comptés pour moitié ; paires de temps égaux non comparables sauf évènement contre censure. */
  function concordance(t, d, eta) {
    const n = t.length;
    if (!n) return { C: NaN };
    const u = [...new Set(eta)].sort((a, b) => a - b);
    const rk = new Map(u.map((v, i) => [v, i + 1]));
    const m = u.length;
    const bit = new Float64Array(m + 1);
    const add = i => {
      for (; i <= m; i += i & -i) bit[i]++;
    };
    const pre = i => {
      let s = 0;
      for (; i > 0; i -= i & -i) s += bit[i];
      return s;
    };
    const idx = [...Array(n).keys()].sort((a, b) => t[b] - t[a]);
    let conc = 0,
      disc = 0,
      tie = 0,
      tot = 0,
      k = 0;
    while (k < n) {
      const tv = t[idx[k]];
      let e = k;
      while (e < n && t[idx[e]] === tv) e++;
      for (let q = k; q < e; q++)
        if (!d[idx[q]]) {
          add(rk.get(eta[idx[q]]));
          tot++;
        } /* censures au même temps : encore à risque */
      for (let q = k; q < e; q++) {
        const i = idx[q];
        if (!d[i]) continue;
        const r = rk.get(eta[i]);
        const lo = pre(r - 1),
          le = pre(r);
        conc += lo;
        tie += le - lo;
        disc += tot - le;
      }
      for (let q = k; q < e; q++)
        if (d[idx[q]]) {
          add(rk.get(eta[idx[q]]));
          tot++;
        }
      k = e;
    }
    const all = conc + disc + tie;
    return { C: all ? (conc + tie / 2) / all : NaN, conc, disc, tie };
  }
  /** Test des risques proportionnels (cox.zph de survival ≥ 3, transformation « km » : test du score par terme et global). */
  function coxZph(fit, terms) {
    const rows = fit.rows;
    const p = fit.p;
    const n = rows.length;
    if (!n) return null;
    /* temps transformés : 1 − S(t−) de Kaplan-Meier global */
    const f = km(
      rows.map(r => r.t),
      rows.map(r => r.d)
    );
    const Sminus = t => {
      let s = 1;
      for (let i = 0; i < f.time.length && f.time[i] < t; i++) s = f.surv[i];
      return s;
    };
    const ev = rows.filter(r => r.d);
    const tt = new Map();
    ev.forEach(r => {
      if (!tt.has(r.t)) tt.set(r.t, 1 - Sminus(r.t));
    });
    const gbar = mean(ev.map(r => tt.get(r.t)));
    const g = t => tt.get(t) - gbar;
    const U2 = new Array(p).fill(0);
    const I = zeros(2 * p, 2 * p);
    const beta = fit.beta;
    let S0 = 0;
    const S1 = new Array(p).fill(0),
      S2 = zeros(p, p);
    let i = 0;
    while (i < n) {
      const t = rows[i].t;
      let D0 = 0;
      const D1 = new Array(p).fill(0),
        D2 = zeros(p, p);
      let dc = 0;
      const X1 = new Array(p).fill(0);
      while (i < n && rows[i].t === t) {
        const r = rows[i];
        const w = Math.exp(dot(beta, r.xc));
        S0 += w;
        for (let a = 0; a < p; a++) {
          S1[a] += w * r.xc[a];
          for (let b = 0; b < p; b++) S2[a][b] += w * r.xc[a] * r.xc[b];
        }
        if (r.d) {
          dc++;
          D0 += w;
          for (let a = 0; a < p; a++) {
            X1[a] += r.xc[a];
            D1[a] += w * r.xc[a];
            for (let b = 0; b < p; b++) D2[a][b] += w * r.xc[a] * r.xc[b];
          }
        }
        i++;
      }
      if (!dc) continue;
      const gt = g(t);
      for (let k = 0; k < dc; k++) {
        const fr = k / dc;
        const s0 = S0 - fr * D0;
        const s1 = S1.map((v, a) => v - fr * D1[a]);
        for (let a = 0; a < p; a++) {
          U2[a] += gt * (X1[a] / dc - s1[a] / s0);
          for (let b = 0; b < p; b++) {
            const v = (S2[a][b] - fr * D2[a][b]) / s0 - (s1[a] * s1[b]) / (s0 * s0);
            I[a][b] += v;
            I[a][b + p] += gt * v;
            I[a + p][b] += gt * v;
            I[a + p][b + p] += gt * gt * v;
          }
        }
      }
    }
    const out = [];
    const T = terms && terms.length ? terms : [...Array(p).keys()].map(j => ({ name: fit.coefs[j].name, cols: [j] }));
    for (const tm of T) {
      const kk = [...Array(p).keys(), ...tm.cols.map(j => j + p)];
      const sub = kk.map(a => kk.map(b => I[a][b]));
      const u = [...new Array(p).fill(0), ...tm.cols.map(j => U2[j])];
      const chi = quad(u, sub);
      out.push({ name: tm.name, chi2: chi, df: tm.cols.length, p: 1 - pchisq(chi, tm.cols.length) });
    }
    const uG = [...new Array(p).fill(0), ...U2];
    const chiG = quad(uG, I);
    out.push({ name: "GLOBAL", chi2: chiG, df: p, p: 1 - pchisq(chiG, p), global: true });
    return out;
  }

  /* ------------------------------------------------------------------
     COMPARAISONS MULTIPLES
     ------------------------------------------------------------------ */
  /** Ajustement des p (comme p.adjust de R) : "holm", "BH", "bonferroni", "none". */
  function pAdjust(p, method) {
    const n = p.length;
    const idx = p.map((v, i) => i).filter(i => isNum(p[i]));
    const m = idx.length;
    const out = p.map(v => (isNum(v) ? v : NaN));
    if (!m || method === "none") return out;
    if (method === "bonferroni") {
      idx.forEach(i => (out[i] = Math.min(1, p[i] * m)));
      return out;
    }
    if (method === "holm") {
      const o = idx.slice().sort((a, b) => p[a] - p[b]);
      let run = 0;
      o.forEach((i, k) => {
        run = Math.max(run, (m - k) * p[i]);
        out[i] = Math.min(1, run);
      });
      return out;
    }
    if (method === "BH") {
      const o = idx.slice().sort((a, b) => p[b] - p[a]);
      let run = Infinity;
      o.forEach((i, k) => {
        run = Math.min(run, (m / (m - k)) * p[i]);
        out[i] = Math.min(1, run);
      });
      return out;
    }
    return out;
  }
  /** Loi de l'étendue studentisée (port de ptukey/wprob de R, quadrature de Gauss-Legendre). */
  const XLEG = [
    0.981560634246719250690549090149, 0.904117256370474856678465866119, 0.769902674194304687036893833213, 0.587317954286617447296702418941,
    0.367831498998180193752691536644, 0.125233408511468915472441369464
  ];
  const ALEG = [
    0.047175336386511827194615961485, 0.106939325995318430960254718194, 0.160078328543346226334652529543, 0.20316742672306592174906445581,
    0.233492536538354808760849898925, 0.249147045813402785000562436043
  ];
  const XLEGQ = [
    0.98940093499164993259615417345, 0.944575023073232576077988415535, 0.865631202387831743880467897712, 0.755404408355003033895101194847,
    0.617876244402643748446671764049, 0.458016777657227386342419442984, 0.28160355077925891323046050146, 0.95012509837637440185319335425e-1
  ];
  const ALEGQ = [
    0.27152459411754094851780572456e-1, 0.622535239386478928628438369944e-1, 0.951585116824927848099251076022e-1,
    0.124628971255533872052476282192, 0.149595988816576732081501730547, 0.16915651939500253818931207903, 0.182603415044923588866763667969,
    0.189450610455068496285396723208
  ];
  function wprob(w, rr, cc) {
    const nleg = 12,
      ihalf = 6,
      C1 = -30,
      C2 = -50,
      C3 = 60,
      bb = 8,
      wlar = 3;
    const qsqz = w * 0.5;
    if (qsqz >= bb) return 1;
    let pr_w = 2 * pnorm(qsqz) - 1;
    pr_w = pr_w >= Math.exp(C2 / cc) ? Math.pow(pr_w, cc) : 0;
    const wincr = w > wlar ? 2 : 3;
    let blb = qsqz;
    const binc = (bb - qsqz) / wincr;
    let bub = blb + binc;
    let einsum = 0;
    const cc1 = cc - 1;
    for (let wi = 1; wi <= wincr; wi++) {
      let elsum = 0;
      const a = 0.5 * (bub + blb),
        b = 0.5 * (bub - blb);
      for (let jj = 1; jj <= nleg; jj++) {
        let j, xx;
        if (ihalf < jj) {
          j = nleg - jj + 1;
          xx = XLEG[j - 1];
        } else {
          j = jj;
          xx = -XLEG[j - 1];
        }
        const ac = a + b * xx;
        const qexpo = ac * ac;
        if (qexpo > C3) break;
        const pplus = 2 * pnorm(ac),
          pminus = 2 * pnorm(ac - w);
        let rinsum = pplus * 0.5 - pminus * 0.5;
        if (rinsum >= Math.exp(C1 / cc1)) {
          rinsum = ALEG[j - 1] * Math.exp(-0.5 * qexpo) * Math.pow(rinsum, cc1);
          elsum += rinsum;
        }
      }
      elsum *= (2 * b * cc) / Math.sqrt(2 * Math.PI);
      einsum += elsum;
      blb = bub;
      bub += binc;
    }
    pr_w += einsum;
    if (pr_w <= Math.exp(C1 / rr)) return 0;
    pr_w = Math.pow(pr_w, rr);
    return pr_w >= 1 ? 1 : pr_w;
  }
  /** P(Q ≤ q) pour k = cc moyennes et df degrés de liberté (rr = 1). */
  function ptukey(q, cc, df, rr = 1) {
    if (!(q > 0)) return 0;
    if (!isFinite(q)) return 1;
    if (df > 25000) return wprob(q, rr, cc);
    const nlegq = 16,
      ihalfq = 8,
      eps1 = -30,
      eps2 = 1e-14;
    const f2 = df * 0.5;
    let f2lf = f2 * Math.log(df) - df * Math.LN2 - lgamma(f2);
    const f21 = f2 - 1;
    const ff4 = df * 0.25;
    const ulen = df <= 100 ? 1 : df <= 800 ? 0.5 : df <= 5000 ? 0.25 : 0.125;
    f2lf += Math.log(ulen);
    let ans = 0,
      otsum = 0;
    for (let i = 1; i <= 50; i++) {
      otsum = 0;
      const twa1 = (2 * i - 1) * ulen;
      for (let jj = 1; jj <= nlegq; jj++) {
        let j, t1;
        if (ihalfq < jj) {
          j = jj - ihalfq - 1;
          t1 = f2lf + f21 * Math.log(twa1 + XLEGQ[j] * ulen) - (XLEGQ[j] * ulen + twa1) * ff4;
        } else {
          j = jj - 1;
          t1 = f2lf + f21 * Math.log(twa1 - XLEGQ[j] * ulen) + (XLEGQ[j] * ulen - twa1) * ff4;
        }
        if (t1 >= eps1) {
          const qsqz = ihalfq < jj ? q * Math.sqrt((XLEGQ[j] * ulen + twa1) * 0.5) : q * Math.sqrt((-(XLEGQ[j] * ulen) + twa1) * 0.5);
          otsum += wprob(qsqz, rr, cc) * ALEGQ[j] * Math.exp(t1);
        }
      }
      if (i * ulen >= 1 && otsum <= eps2) break;
      ans += otsum;
    }
    return Math.min(1, ans);
  }
  /** Quantile de l'étendue studentisée (inversion de ptukey par la méthode de la sécante, comme qtukey). */
  function qtukey(p, cc, df) {
    let lo = 0,
      hi = 1;
    while (ptukey(hi, cc, df) < p) {
      lo = hi;
      hi *= 2;
      if (hi > 1e4) return NaN;
    }
    for (let k = 0; k < 200; k++) {
      const mid = (lo + hi) / 2;
      if (ptukey(mid, cc, df) < p) lo = mid;
      else hi = mid;
      if (hi - lo < 1e-10) break;
    }
    return (lo + hi) / 2;
  }
  /** Comparaisons deux à deux après ANOVA (Tukey HSD, variances égales) ou ANOVA de Welch (Games-Howell). gN : tableaux de valeurs ; noms. */
  function tukeyHSD(gN, names, conf = 0.95) {
    const g = gN.map(a => a.filter(isNum));
    const k = g.length;
    const n = g.map(a => a.length);
    const N = sum(n);
    const m = g.map(mean);
    const sse = sum(g.map((a, i) => sum(a.map(v => sq(v - m[i])))));
    const df = N - k;
    const mse = sse / df;
    const qc = qtukey(conf, k, df);
    const out = [];
    for (let i = 0; i < k; i++)
      for (let j = i + 1; j < k; j++) {
        const diff = m[j] - m[i];
        const se = Math.sqrt((mse / 2) * (1 / n[i] + 1 / n[j]));
        const q = Math.abs(diff) / se;
        out.push({
          a: names[j],
          b: names[i],
          diff,
          lo: diff - qc * se,
          hi: diff + qc * se,
          q,
          df,
          p: 1 - ptukey(q, k, df),
          method: "tukey"
        });
      }
    return out;
  }
  function gamesHowell(gN, names, conf = 0.95) {
    const g = gN.map(a => a.filter(isNum));
    const k = g.length;
    const n = g.map(a => a.length);
    const m = g.map(mean);
    const v = g.map(a => {
      const mu = mean(a);
      return sum(a.map(x => sq(x - mu))) / (a.length - 1);
    });
    const out = [];
    for (let i = 0; i < k; i++)
      for (let j = i + 1; j < k; j++) {
        const diff = m[j] - m[i];
        const a = v[i] / n[i],
          b = v[j] / n[j];
        const se = Math.sqrt(a + b);
        const df = sq(a + b) / (sq(a) / (n[i] - 1) + sq(b) / (n[j] - 1));
        const t = Math.abs(diff) / se;
        const qc = qtukey(conf, k, df) / Math.SQRT2;
        out.push({
          a: names[j],
          b: names[i],
          diff,
          lo: diff - qc * se,
          hi: diff + qc * se,
          q: t * Math.SQRT2,
          df,
          p: 1 - ptukey(t * Math.SQRT2, k, df),
          method: "games_howell"
        });
      }
    return out;
  }
  /** Test de Dunn après Kruskal-Wallis (rangs moyens sur l'échantillon poolé, correction des ex æquo), p ajustés. */
  function dunn(gN, names, method = "holm") {
    const g = gN.map(a => a.filter(isNum));
    const k = g.length;
    const n = g.map(a => a.length);
    const N = sum(n);
    const all = g.flatMap((a, i) => a.map(v => [v, i])).sort((x, y) => x[0] - y[0]);
    const rk = new Array(all.length);
    let tie = 0;
    for (let i = 0; i < all.length;) {
      let j = i;
      while (j < all.length && all[j][0] === all[i][0]) j++;
      const r = (i + j + 1) / 2;
      for (let q = i; q < j; q++) rk[q] = r;
      const t = j - i;
      if (t > 1) tie += t * t * t - t;
      i = j;
    }
    const R = new Array(k).fill(0);
    all.forEach((a, q) => (R[a[1]] += rk[q]));
    const Rb = R.map((r, i) => r / n[i]);
    const out = [];
    for (let i = 0; i < k; i++)
      for (let j = i + 1; j < k; j++) {
        const se = Math.sqrt(((N * (N + 1)) / 12 - tie / (12 * (N - 1))) * (1 / n[i] + 1 / n[j]));
        const z = (Rb[j] - Rb[i]) / se;
        out.push({ a: names[j], b: names[i], z, diff: Rb[j] - Rb[i], pRaw: 2 * (1 - pnorm(Math.abs(z))), method: "dunn" });
      }
    const adj = pAdjust(
      out.map(o => o.pRaw),
      method
    );
    out.forEach((o, i) => (o.p = adj[i]));
    return out;
  }

  /* ------------------------------------------------------------------
     ROC ET PERFORMANCE DIAGNOSTIQUE
     ------------------------------------------------------------------ */
  /** Rangs moyens (ex æquo). */
  function midranks(a) {
    const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
    const r = new Array(a.length);
    for (let i = 0; i < o.length;) {
      let j = i;
      while (j < o.length && o[j][0] === o[i][0]) j++;
      for (let k = i; k < j; k++) r[o[k][1]] = (i + j + 1) / 2;
      i = j;
    }
    return r;
  }
  /** Composantes de DeLong (algorithme rapide de Sun et Xu) : AUC, V10 (cas), V01 (témoins). x : scores des cas, y : scores des témoins (sens « plus élevé = malade »). */
  function delongParts(x, y) {
    const m = x.length,
      n = y.length;
    const z = [...x, ...y];
    const Rz = midranks(z),
      Rx = midranks(x),
      Ry = midranks(y);
    const V10 = x.map((_, i) => (Rz[i] - Rx[i]) / n);
    const V01 = y.map((_, j) => 1 - (Rz[m + j] - Ry[j]) / m);
    const auc = mean(V10);
    return { auc, V10, V01, m, n };
  }
  const varS = a => {
    const mu = mean(a);
    return sum(a.map(v => sq(v - mu))) / (a.length - 1);
  };
  const covS = (a, b) => {
    const ma = mean(a),
      mb = mean(b);
    return sum(a.map((v, i) => (v - ma) * (b[i] - mb))) / (a.length - 1);
  };
  /** Intervalle de Clopper-Pearson (exact, comme binom.test). */
  function clopper(k, n, conf = 0.95) {
    if (!n) return [NaN, NaN];
    const a = (1 - conf) / 2;
    return [k === 0 ? 0 : J.beta.inv(a, k, n - k + 1), k === n ? 1 : J.beta.inv(1 - a, k + 1, n - k)];
  }
  /** Courbe ROC, AUC (IC de DeLong), seuil de Youden et performances. y : 1 = malade, 0 = non malade. dir : "higher" | "lower" | "auto". */
  function roc(score, y, dir = "auto", cut = NaN, conf = 0.95) {
    const P0 = [];
    for (let i = 0; i < score.length; i++) if (isNum(score[i]) && (y[i] === 0 || y[i] === 1)) P0.push([score[i], y[i]]);
    const cas = P0.filter(p => p[1] === 1).map(p => p[0]),
      tem = P0.filter(p => p[1] === 0).map(p => p[0]);
    const n1 = cas.length,
      n0 = tem.length;
    if (n1 < 1 || n0 < 1) return { n1, n0, error: "il faut des malades et des non-malades" };
    let d = dir;
    if (d === "auto") d = SS.median(cas) >= SS.median(tem) ? "higher" : "lower";
    const sg = d === "higher" ? 1 : -1;
    const X = cas.map(v => sg * v),
      Y = tem.map(v => sg * v);
    const D = delongParts(X, Y);
    const se = n1 > 1 && n0 > 1 ? Math.sqrt(varS(D.V10) / n1 + varS(D.V01) / n0) : NaN;
    const z = qnorm(1 - (1 - conf) / 2);
    const auc = D.auc;
    const ciLo = Math.max(0, auc - z * se),
      ciHi = Math.min(1, auc + z * se);
    /* seuils : milieux entre valeurs distinctes consécutives (comme pROC), positif si score ≥ seuil (sens « plus élevé ») */
    const u = [...new Set(P0.map(p => sg * p[0]))].sort((a, b) => a - b);
    const th = [-Infinity, ...u.slice(1).map((v, i) => (v + u[i]) / 2), Infinity];
    const Xs = X.slice().sort((a, b) => a - b),
      Ys = Y.slice().sort((a, b) => a - b);
    const geq = (arr, t) => {
      let lo = 0,
        hi = arr.length;
      while (lo < hi) {
        const md = (lo + hi) >> 1;
        if (arr[md] < t) lo = md + 1;
        else hi = md;
      }
      return arr.length - lo;
    };
    const pts = th.map(t => {
      const tp = geq(Xs, t),
        fp = geq(Ys, t);
      return { t: sg * t, se: tp / n1, sp: 1 - fp / n0, tp, fp };
    });
    let best = null;
    pts.forEach(p => {
      if (!isFinite(p.t)) return;
      const j = p.se + p.sp - 1;
      if (!best || j > best.j + 1e-12 || (Math.abs(j - best.j) <= 1e-12 && p.se > best.se)) best = { ...p, j };
    });
    const atCut = t => {
      const tt = sg * t;
      const tp = geq(Xs, tt),
        fp = geq(Ys, tt);
      return { t, se: tp / n1, sp: 1 - fp / n0, tp, fp, j: tp / n1 - fp / n0 };
    };
    const sel = isNum(cut) ? atCut(cut) : best;
    const perf = sel ? perfAt(sel.tp, n1 - sel.tp, sel.fp, n0 - sel.fp, conf) : null;
    return { n1, n0, dir: d, auc, se, ciLo, ciHi, pts, best, sel: sel ? { ...sel, ...perf } : null, V10: D.V10, V01: D.V01, X, Y };
  }
  /** Sensibilité, spécificité, VPP, VPN (IC exacts), rapports de vraisemblance (IC log). */
  function perfAt(tp, fn, fp, tn, conf = 0.95) {
    const z = qnorm(1 - (1 - conf) / 2);
    const se = tp / (tp + fn),
      sp = tn / (tn + fp);
    const lrp = se / (1 - sp),
      lrn = (1 - se) / sp;
    const slp = Math.sqrt((1 - se) / tp + sp / fp),
      sln = Math.sqrt(se / fn + (1 - sp) / tn);
    return {
      tp,
      fn,
      fp,
      tn,
      sens: se,
      sensCI: clopper(tp, tp + fn, conf),
      spec: sp,
      specCI: clopper(tn, tn + fp, conf),
      ppv: tp / (tp + fp),
      ppvCI: clopper(tp, tp + fp, conf),
      npv: tn / (tn + fn),
      npvCI: clopper(tn, tn + fn, conf),
      lrPos: lrp,
      lrPosCI: [lrp * Math.exp(-z * slp), lrp * Math.exp(z * slp)],
      lrNeg: lrn,
      lrNegCI: [lrn * Math.exp(-z * sln), lrn * Math.exp(z * sln)]
    };
  }
  /** Comparaison appariée de deux AUC (DeLong) sur les sujets ayant les deux scores. */
  function rocTest(s1, s2, y, d1 = "auto", d2 = "auto") {
    const ok = [];
    for (let i = 0; i < y.length; i++) if (isNum(s1[i]) && isNum(s2[i]) && (y[i] === 0 || y[i] === 1)) ok.push(i);
    const a = roc(
        ok.map(i => s1[i]),
        ok.map(i => y[i]),
        d1
      ),
      b = roc(
        ok.map(i => s2[i]),
        ok.map(i => y[i]),
        d2
      );
    if (a.error || b.error) return { error: a.error || b.error };
    const v =
      varS(a.V10) / a.n1 +
      varS(a.V01) / a.n0 +
      varS(b.V10) / b.n1 +
      varS(b.V01) / b.n0 -
      2 * (covS(a.V10, b.V10) / a.n1 + covS(a.V01, b.V01) / a.n0);
    const zz = (a.auc - b.auc) / Math.sqrt(v);
    return { n: ok.length, auc1: a.auc, auc2: b.auc, diff: a.auc - b.auc, z: zz, p: 2 * (1 - pnorm(Math.abs(zz))) };
  }

  /* ------------------------------------------------------------------
     MODÈLES LINÉAIRES GÉNÉRALISÉS (moindres carrés, Poisson, binomiale négative, logistique pondérée)
     ------------------------------------------------------------------ */
  /** Ajustement IRLS. X : lignes de la matrice de plan (constante incluse) ; family : "gaussian" | "binomial" | "poisson" | "negbin" ;
   *  theta (binomiale négative) ; offset ; w : poids a priori. Renvoie β, matrice de covariance non mise à l'échelle (X'WX)⁻¹, déviance, log-vraisemblance. */
  /** Moindres carrés (pondérés) par décomposition QR de Householder, comme lm et glm.fit de R : la précision ne dépend plus du carré du
   *  conditionnement de X (équations normales). Colonnes équilibrées par leur norme, une étape de raffinement itératif sur le résidu.
   *  A : lignes de √w·x ; b : √w·z. Renvoie { beta, covU = (AᵀA)⁻¹ } ou null si une colonne est (presque) colinéaire aux précédentes. */
  function qrLS(A, b, ic = -1) {
    /* avec constante (colonne ic) : colonnes centrées sur leur moyenne pondérée, comme le recommande le NIST (Longley) ; retour à la paramétrisation d'origine ensuite */
    if (ic >= 0 && A[0].length > 1) {
      const n0 = A.length,
        p0 = A[0].length;
      let cw = 0;
      for (let i = 0; i < n0; i++) cw += A[i][ic] * A[i][ic];
      if (cw > 0) {
        const m = new Float64Array(p0);
        for (let j = 0; j < p0; j++)
          if (j !== ic) {
            let t = 0;
            for (let i = 0; i < n0; i++) t += A[i][ic] * A[i][j];
            m[j] = t / cw;
          }
        const Ac = A.map(r => r.map((v, j) => (j === ic ? v : v - m[j] * r[ic])));
        const f = qrLS(Ac, b, -1);
        if (!f) return null;
        const beta = f.beta.slice();
        for (let j = 0; j < p0; j++) if (j !== ic) beta[ic] -= m[j] * f.beta[j];
        const T = zeros(p0, p0);
        for (let j = 0; j < p0; j++) T[j][j] = 1;
        for (let j = 0; j < p0; j++) if (j !== ic) T[ic][j] = -m[j];
        const TC = T.map(r => f.covU[0].map((_, c) => r.reduce((t, v, l) => t + v * f.covU[l][c], 0)));
        const cov = TC.map(r => T.map(rt => r.reduce((t, v, l) => t + v * rt[l], 0)));
        return { beta, covU: cov };
      }
    }
    const n = A.length,
      p = A[0].length;
    if (n < p) return null;
    const sc = new Float64Array(p);
    const C = [];
    for (let j = 0; j < p; j++) {
      const c = new Float64Array(n);
      let ss = 0;
      for (let i = 0; i < n; i++) {
        c[i] = A[i][j];
        ss += c[i] * c[i];
      }
      sc[j] = Math.sqrt(ss) || 1;
      for (let i = 0; i < n; i++) c[i] /= sc[j];
      C.push(c);
    }
    const V = [];
    const Rd = new Float64Array(p);
    for (let k = 0; k < p; k++) {
      const ck = C[k];
      let nrm = 0;
      for (let i = k; i < n; i++) nrm += ck[i] * ck[i];
      nrm = Math.sqrt(nrm);
      const alpha = ck[k] > 0 ? -nrm : nrm;
      const v = new Float64Array(n);
      for (let i = k; i < n; i++) v[i] = ck[i];
      v[k] -= alpha;
      let vn = 0;
      for (let i = k; i < n; i++) vn += v[i] * v[i];
      V.push(vn > 0 ? [v, vn] : null);
      if (vn > 0)
        for (let j = k + 1; j < p; j++) {
          const cj = C[j];
          let s2 = 0;
          for (let i = k; i < n; i++) s2 += v[i] * cj[i];
          const f = (2 * s2) / vn;
          for (let i = k; i < n; i++) cj[i] -= f * v[i];
        }
      Rd[k] = alpha;
      ck[k] = alpha;
      for (let i = k + 1; i < n; i++) ck[i] = 0;
    }
    let mx = 0;
    for (let k = 0; k < p; k++) mx = Math.max(mx, Math.abs(Rd[k]));
    for (let k = 0; k < p; k++) if (!(Math.abs(Rd[k]) > 1e-14 * mx)) return null;
    const Qt = r => {
      const q = Float64Array.from(r);
      for (let k = 0; k < p; k++) {
        if (!V[k]) continue;
        const [v, vn] = V[k];
        let s2 = 0;
        for (let i = k; i < n; i++) s2 += v[i] * q[i];
        const f = (2 * s2) / vn;
        for (let i = k; i < n; i++) q[i] -= f * v[i];
      }
      return q;
    };
    const Rsolve = q => {
      const x = new Float64Array(p);
      for (let j = p - 1; j >= 0; j--) {
        let t = q[j];
        for (let l = j + 1; l < p; l++) t -= C[l][j] * x[l];
        x[j] = t / C[j][j];
      }
      return x;
    };
    let x = Rsolve(Qt(b));
    /* raffinement : résidu r = b − A x (colonnes équilibrées), correction par la même décomposition */
    const res = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let t = b[i];
      for (let j = 0; j < p; j++) t -= (A[i][j] / sc[j]) * x[j];
      res[i] = t;
    }
    const dx = Rsolve(Qt(res));
    for (let j = 0; j < p; j++) x[j] += dx[j];
    /* (RᵀR)⁻¹ = R⁻¹ R⁻ᵀ, ramené à l'échelle d'origine */
    const Ri = zeros(p, p);
    for (let c = 0; c < p; c++) {
      for (let j = p - 1; j >= 0; j--) {
        let t = j === c ? 1 : 0;
        for (let l = j + 1; l < p; l++) t -= C[l][j] * Ri[l][c];
        Ri[j][c] = t / C[j][j];
      }
    }
    const cov = zeros(p, p);
    for (let a2 = 0; a2 < p; a2++)
      for (let b2 = 0; b2 <= a2; b2++) {
        let t = 0;
        for (let l = Math.max(a2, b2); l < p; l++) t += Ri[a2][l] * Ri[b2][l];
        cov[a2][b2] = cov[b2][a2] = t / (sc[a2] * sc[b2]);
      }
    return { beta: Array.from(x, (v, j) => v / sc[j]), covU: cov };
  }
  function glmFit(y, X, family = "gaussian", o = {}) {
    const n = y.length,
      p = X[0].length;
    const off = o.offset || null,
      w0 = o.w || null,
      theta = o.theta;
    const linkinv = family === "gaussian" ? e => e : family === "binomial" ? e => 1 / (1 + Math.exp(-e)) : e => Math.exp(e);
    const varf =
      family === "gaussian" ? () => 1 : family === "binomial" ? m => m * (1 - m) : family === "poisson" ? m => m : m => m + (m * m) / theta;
    const dmu = family === "gaussian" ? () => 1 : family === "binomial" ? m => m * (1 - m) : m => m;
    let mu = y.map(v => (family === "binomial" ? (v + 0.5) / 2 : family === "gaussian" ? v : v + 0.1));
    let eta = mu.map((m, i) => (family === "gaussian" ? m : family === "binomial" ? Math.log(m / (1 - m)) : Math.log(m)));
    let beta = new Array(p).fill(0),
      dev = Infinity,
      it = 0,
      conv = false,
      XtWX = null;
    const ic = X[0].findIndex((_, j) => X.every(r => r[j] === 1)); /* colonne de constante, s'il y en a une */
    const devf = m => {
      let d = 0;
      for (let i = 0; i < n; i++) {
        const wi = w0 ? w0[i] : 1,
          yi = y[i],
          mi = m[i];
        if (family === "gaussian") d += wi * sq(yi - mi);
        else if (family === "binomial")
          d += 2 * wi * ((yi > 0 ? yi * Math.log(yi / mi) : 0) + (yi < 1 ? (1 - yi) * Math.log((1 - yi) / (1 - mi)) : 0));
        else if (family === "poisson") d += 2 * wi * ((yi > 0 ? yi * Math.log(yi / mi) : 0) - (yi - mi));
        else d += 2 * wi * ((yi > 0 ? yi * Math.log(yi / mi) : 0) - (yi + theta) * Math.log((yi + theta) / (mi + theta)));
      }
      return d;
    };
    for (it = 1; it <= 50; it++) {
      const Aw = new Array(n),
        bw = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const g = dmu(mu[i]);
        const wi = ((w0 ? w0[i] : 1) * g * g) / varf(mu[i]);
        const z = eta[i] - (off ? off[i] : 0) + (y[i] - mu[i]) / g;
        const r = Math.sqrt(Math.max(0, wi));
        Aw[i] = X[i].map(v => r * v);
        bw[i] = r * z;
      }
      const qr = qrLS(Aw, bw, ic);
      if (!qr) return { error: "matrice singulière (variables colinéaires ?)" };
      const nb = qr.beta;
      const ne = X.map((x, i) => dot(x, nb) + (off ? off[i] : 0));
      const nm = ne.map(e => {
        let m = linkinv(e);
        if (family === "binomial") m = Math.min(1 - 1e-12, Math.max(1e-12, m));
        return m;
      });
      const nd = devf(nm);
      beta = nb;
      eta = ne;
      mu = nm;
      if (Math.abs(nd - dev) / (Math.abs(nd) + 0.1) < 1e-10) {
        dev = nd;
        conv = true;
        break;
      }
      dev = nd;
    }
    /* covariance au point final */
    XtWX = zeros(p, p);
    const Af = new Array(n);
    for (let i = 0; i < n; i++) {
      const g = dmu(mu[i]);
      const wi = ((w0 ? w0[i] : 1) * g * g) / varf(mu[i]);
      const x = X[i];
      const r = Math.sqrt(Math.max(0, wi));
      Af[i] = x.map(v => r * v);
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) XtWX[a][b] += wi * x[a] * x[b];
    }
    const qf = qrLS(Af, new Float64Array(n), ic);
    const covU = qf ? qf.covU : inv(XtWX);
    let ll = NaN;
    if (family === "poisson") {
      ll = 0;
      for (let i = 0; i < n; i++) ll += (w0 ? w0[i] : 1) * (y[i] * Math.log(mu[i]) - mu[i] - lgamma(y[i] + 1));
    }
    if (family === "negbin") {
      ll = 0;
      for (let i = 0; i < n; i++)
        ll +=
          (w0 ? w0[i] : 1) *
          (lgamma(theta + y[i]) -
            lgamma(theta) -
            lgamma(y[i] + 1) +
            theta * Math.log(theta) +
            y[i] * Math.log(mu[i]) -
            (theta + y[i]) * Math.log(theta + mu[i]));
    }
    if (family === "binomial") {
      ll = 0;
      for (let i = 0; i < n; i++) ll += (w0 ? w0[i] : 1) * (y[i] * Math.log(mu[i]) + (1 - y[i]) * Math.log(1 - mu[i]));
    }
    const pear = sum(y.map((v, i) => ((w0 ? w0[i] : 1) * sq(v - mu[i])) / varf(mu[i])));
    return { beta, covU, dev, ll, mu, eta, n, p, iterations: it, converged: conv, pearson: pear, XtWX };
  }
  /** θ de la binomiale négative par maximum de vraisemblance (Newton, comme MASS::theta.ml). */
  function thetaML(y, mu, w, t0) {
    const n = y.length;
    const W = w || y.map(() => 1);
    const ws = sum(W);
    let t = t0 || ws / sum(y.map((v, i) => W[i] * sq(v / mu[i] - 1)));
    const dg = x => (J.digamma ? J.digamma(x) : digamma(x)),
      tg = x => trigamma(x);
    for (let it = 0; it < 25; it++) {
      let s1 = 0,
        s2 = 0;
      for (let i = 0; i < n; i++) {
        s1 += W[i] * (dg(t + y[i]) - dg(t) + Math.log(t) + 1 - Math.log(t + mu[i]) - (y[i] + t) / (mu[i] + t));
        s2 += W[i] * (tg(t + y[i]) - tg(t) + 1 / t - 2 / (mu[i] + t) + (y[i] + t) / sq(mu[i] + t));
      }
      const del = s1 / s2;
      t = t - del;
      if (!(t > 0)) t = 1e-4;
      if (Math.abs(del) < 1e-8 * Math.max(1, t)) return { theta: t, se: Math.sqrt(-1 / s2) };
    }
    let s2 = 0;
    for (let i = 0; i < n; i++) s2 += W[i] * (tg(t + y[i]) - tg(t) + 1 / t - 2 / (mu[i] + t) + (y[i] + t) / sq(mu[i] + t));
    return { theta: t, se: Math.sqrt(-1 / s2) };
  }
  function digamma(x) {
    let r = 0;
    while (x < 6) {
      r -= 1 / x;
      x += 1;
    }
    const f = 1 / (x * x);
    return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132))));
  }
  function trigamma(x) {
    let r = 0;
    while (x < 6) {
      r += 1 / (x * x);
      x += 1;
    }
    const f = 1 / (x * x);
    return r + 1 / x + f / 2 + (f / x) * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f / 30)));
  }
  /** Binomiale négative (NB2, lien log) : alternance θ / IRLS jusqu'à convergence, comme MASS::glm.nb. */
  function negbin(y, X, o = {}) {
    let fit = glmFit(y, X, "poisson", o);
    if (fit.error) return fit;
    let th = thetaML(y, fit.mu, o.w).theta;
    let ll0 = -Infinity;
    for (let it = 0; it < 30; it++) {
      fit = glmFit(y, X, "negbin", { ...o, theta: th });
      if (fit.error) return fit;
      const tt = thetaML(y, fit.mu, o.w, th);
      th = tt.theta;
      fit.thetaSE = tt.se;
      if (th > 1e6) {
        const fp = glmFit(y, X, "poisson", o);
        fp.theta = Infinity;
        fp.thetaSE = NaN;
        fp.poissonLike = true;
        return fp;
      } /* aucune surdispersion : la binomiale négative se réduit au modèle de Poisson */
      const f2 = glmFit(y, X, "negbin", { ...o, theta: th });
      if (Math.abs(f2.ll - ll0) < 1e-9 * Math.abs(f2.ll) + 1e-12) {
        f2.theta = th;
        f2.thetaSE = tt.se;
        return f2;
      }
      ll0 = f2.ll;
      fit = f2;
    }
    fit.theta = th;
    return fit;
  }
  /** Tableau de coefficients : Wald (z) pour les GLM, t (n − p ddl) pour les moindres carrés. */
  function coefTable(fit, names, family, conf = 0.95) {
    const isG = family === "gaussian";
    const df = fit.n - fit.p;
    const s2 = isG ? fit.dev / df : 1;
    const crit = isG ? qt(1 - (1 - conf) / 2, df) : qnorm(1 - (1 - conf) / 2);
    return fit.beta.map((b, j) => {
      const se = Math.sqrt(fit.covU[j][j] * s2);
      const st = b / se;
      const p = isG ? 2 * (1 - pt(Math.abs(st), df)) : 2 * (1 - pnorm(Math.abs(st)));
      return {
        name: names[j],
        b,
        se,
        stat: st,
        p,
        lo: b - crit * se,
        hi: b + crit * se,
        exp: Math.exp(b),
        expLo: Math.exp(b - crit * se),
        expHi: Math.exp(b + crit * se)
      };
    });
  }
  /** Moindres carrés ordinaires avec R², F global, VIF. */
  function ols(y, X, names) {
    const fit = glmFit(y, X, "gaussian");
    if (fit.error) return fit;
    const n = y.length,
      p = X[0].length;
    const rss = fit.dev;
    /* modèle sans constante : R² et F non centrés (Σy²), comme R, SAS et le NIST */
    const hasInt = X[0].some((_, j) => X.every(r => r[j] === X[0][j] && r[j] !== 0));
    const my = hasInt ? mean(y) : 0;
    const tss = sum(y.map(v => sq(v - my)));
    const q = hasInt ? p - 1 : p;
    const r2 = 1 - rss / tss,
      ar2 = 1 - ((1 - r2) * (n - (hasInt ? 1 : 0))) / (n - p);
    const F = (tss - rss) / q / (rss / (n - p));
    const co = coefTable(fit, names, "gaussian");
    const vif = [];
    for (let j = 1; j < p; j++) {
      if (p < 3) {
        vif.push(1);
        continue;
      }
      const yj = X.map(r => r[j]);
      const Xj = X.map(r => r.filter((_, k) => k !== j));
      const fj = glmFit(yj, Xj, "gaussian");
      const m2 = mean(yj);
      const t2 = sum(yj.map(v => sq(v - m2)));
      vif.push(fj.error ? NaN : 1 / (fj.dev / t2));
    }
    return {
      ...fit,
      coefs: co,
      r2,
      ar2,
      F,
      df1: q,
      df2: n - p,
      pF: 1 - pf(F, q, n - p),
      sigma: Math.sqrt(rss / (n - p)),
      vif,
      resid: y.map((v, i) => v - fit.mu[i]),
      noIntercept: !hasInt
    };
  }
  /* ------------------------------------------------------------------
     DIAGNOSTICS DES MODÈLES (comme R : hatvalues, rstandard, cooks.distance ; lmtest::bptest ; sandwich::vcovHC « HC3 »)
     ------------------------------------------------------------------ */
  /** Influence d'un modèle linéaire ou linéaire généralisé ajusté. family : gaussian | binomial | poisson | negbin (theta).
   *  hat = levier (diagonale de W½X(X'WX)⁻¹X'W½) ; pearson = résidus de Pearson ; rstd = résidus de Pearson standardisés
   *  r / √(φ(1 − h)) ; cook = r² h / (φ p (1 − h)²) ; φ = variance résiduelle (gaussien) ou 1 (binomial, Poisson, binomiale négative). */
  function influence(X, y, mu, family = "gaussian", o = {}) {
    const n = X.length,
      p = X[0].length;
    const th = o.theta;
    const vf =
      family === "binomial"
        ? m => m * (1 - m)
        : family === "poisson"
          ? m => m
          : family === "negbin"
            ? m => m + (isFinite(th) && th > 0 ? (m * m) / th : 0)
            : () => 1;
    /* poids de travail (liens canoniques ou log) : gaussien 1 ; binomial m(1 − m) ; Poisson m ; binomiale négative m / (1 + m/θ) */
    const wf =
      family === "binomial"
        ? m => m * (1 - m)
        : family === "poisson"
          ? m => m
          : family === "negbin"
            ? m => m / (1 + (isFinite(th) && th > 0 ? m / th : 0))
            : () => 1;
    const w = mu.map(wf);
    const XtWX = zeros(p, p);
    for (let i = 0; i < n; i++)
      for (let a = 0; a < p; a++) {
        const v = w[i] * X[i][a];
        for (let b = 0; b < p; b++) XtWX[a][b] += v * X[i][b];
      }
    const Ai = inv(XtWX);
    if (!Ai) return { error: "matrice singulière" };
    const hat = X.map((x, i) => w[i] * dot(x, matVec(Ai, x)));
    const pearson = y.map((v, i) => (v - mu[i]) / Math.sqrt(vf(mu[i])));
    const phi = family === "gaussian" ? sum(pearson.map(sq)) / (n - p) : 1;
    const rstd = pearson.map((r, i) => r / Math.sqrt(phi * (1 - hat[i])));
    const cook = pearson.map((r, i) => (sq(r / (1 - hat[i])) * hat[i]) / (phi * p));
    return { n, p, hat, pearson, rstd, cook, phi, mu };
  }
  /** Breusch-Pagan studentisé (Koenker), comme lmtest::bptest(studentize = TRUE) : n R² de la régression de e² sur X ; ddl = p − 1. */
  function bpTest(X, resid) {
    const n = X.length,
      p = X[0].length;
    const e2 = resid.map(sq);
    const f = glmFit(e2, X, "gaussian");
    if (f.error) return { error: f.error };
    const m = mean(e2);
    const tss = sum(e2.map(v => sq(v - m)));
    const rss = sum(e2.map((v, i) => sq(v - f.mu[i])));
    const r2 = tss > 0 ? 1 - rss / tss : 0;
    const LM = n * r2;
    const df = p - 1;
    return { LM, df, p: df > 0 ? 1 - pchisq(LM, df) : NaN };
  }
  /** Erreurs types robustes HC3 d'un modèle linéaire (comme sandwich::vcovHC(type = "HC3")) ; IC et p de Student à n − p ddl. */
  function hc3(X, y, beta, hat) {
    const n = X.length,
      p = X[0].length;
    const XtX = zeros(p, p);
    for (const x of X) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) XtX[a][b] += x[a] * x[b];
    const B = inv(XtX);
    if (!B) return { error: "matrice singulière" };
    const e = y.map((v, i) => v - dot(X[i], beta));
    const Mt = zeros(p, p);
    for (let i = 0; i < n; i++) {
      const s = sq(e[i] / (1 - hat[i]));
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Mt[a][b] += s * X[i][a] * X[i][b];
    }
    const V = mm(mm(B, Mt), B);
    const df = n - p;
    const tq = qt(0.975, df);
    return {
      cov: V,
      coefs: beta.map((b, j) => {
        const se = Math.sqrt(V[j][j]);
        return { b, se, lo: b - tq * se, hi: b + tq * se, p: 2 * (1 - pt(Math.abs(b / se), df)) };
      })
    };
  }

  /* ------------------------------------------------------------------
     SCORE DE PROPENSION
     ------------------------------------------------------------------ */
  /** Appariement 1:1 sans remise au plus proche voisin sur le logit du score, avec caliper ; exposés traités par score décroissant
   *  (ex æquo : ordre des données) ; à distance égale, le non-exposé de plus petit rang dans les données (comme which.min en R). */
  function psMatch(lp, treat, caliper) {
    const T1 = [],
      C0 = [];
    lp.forEach((v, i) => {
      if (!isNum(v)) return;
      (treat[i] === 1 ? T1 : C0).push(i);
    });
    T1.sort((a, b) => lp[b] - lp[a] || a - b);
    const vals = [...new Set(C0.map(i => lp[i]))].sort((a, b) => a - b);
    const pos = new Map(vals.map((v, k) => [v, k]));
    const groups = vals.map(() => []);
    C0.slice()
      .sort((a, b) => a - b)
      .forEach(i => groups[pos.get(lp[i])].push(i));
    const head = new Int32Array(vals.length);
    const m = vals.length;
    const R = new Int32Array(m + 2),
      Lp = new Int32Array(m + 2);
    for (let k = 0; k <= m + 1; k++) {
      R[k] = k;
      Lp[k] = k;
    }
    const findR = k => {
      while (R[k] !== k) {
        R[k] = R[R[k]];
        k = R[k];
      }
      return k;
    };
    const findL = k => {
      while (Lp[k] !== k) {
        Lp[k] = Lp[Lp[k]];
        k = Lp[k];
      }
      return k;
    };
    /* indices décalés de 1 : 0 et m + 1 sont des sentinelles */
    const pairs = [];
    for (const t of T1) {
      const x = lp[t];
      let lo = 0,
        hi = m;
      while (lo < hi) {
        const md = (lo + hi) >> 1;
        if (vals[md] < x) lo = md + 1;
        else hi = md;
      }
      const rk = findR(lo + 1),
        lk = findL(lo);
      let best = -1,
        bd = Infinity,
        bi = Infinity;
      for (const k of [lk, rk]) {
        if (k < 1 || k > m) continue;
        const g = k - 1;
        const ci = groups[g][head[g]];
        const dd = Math.abs(vals[g] - x);
        if (dd < bd || (dd === bd && ci < bi)) {
          bd = dd;
          bi = ci;
          best = g;
        }
      }
      if (best < 0 || !(bd <= caliper)) continue;
      pairs.push([t, bi]);
      head[best]++;
      if (head[best] >= groups[best].length) {
        R[best + 1] = best + 2;
        Lp[best + 1] = best;
      }
    }
    return pairs;
  }
  /** Moyenne et variance pondérées. */
  function wstats(x, w) {
    let sw = 0,
      sx = 0;
    for (let i = 0; i < x.length; i++) {
      sw += w[i];
      sx += w[i] * x[i];
    }
    const m = sx / sw;
    let v = 0;
    for (let i = 0; i < x.length; i++) v += w[i] * sq(x[i] - m);
    return { m, v: v / sw, sw };
  }
  /** Différence moyenne standardisée (dénominateur : écarts-types de l'échantillon non ajusté, comme cobalt). */
  function smdW(x, t, w, sdDen) {
    const i1 = [],
      i0 = [];
    x.forEach((v, i) => {
      if (isNum(v) && w[i] > 0) (t[i] ? i1 : i0).push(i);
    });
    const a = wstats(
        i1.map(i => x[i]),
        i1.map(i => w[i])
      ),
      b = wstats(
        i0.map(i => x[i]),
        i0.map(i => w[i])
      );
    return { m1: a.m, m0: b.m, smd: (a.m - b.m) / sdDen };
  }
  /** Régression pondérée (linéaire ou logistique) avec variance robuste « sandwich » HC0, éventuellement agrégée par grappe (paire). */
  function robustGLM(y, X, w, family, cluster) {
    const f = glmFit(y, X, family === "binomial" ? "binomial" : "gaussian", { w });
    if (f.error) return f;
    const n = y.length,
      p = X[0].length;
    const U = X.map((x, i) => x.map(v => w[i] * (y[i] - f.mu[i]) * v));
    let meat = zeros(p, p);
    let G = n;
    if (cluster) {
      const agg = new Map();
      U.forEach((u, i) => {
        const k = cluster[i];
        if (!agg.has(k)) agg.set(k, new Array(p).fill(0));
        const a = agg.get(k);
        u.forEach((v, j) => (a[j] += v));
      });
      G = agg.size;
      agg.forEach(u => {
        for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) meat[a][b] += u[a] * u[b];
      });
      meat = meat.map(r => r.map(v => (v * G) / (G - 1)));
    } else
      U.forEach(u => {
        for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) meat[a][b] += u[a] * u[b];
      });
    const B = f.covU;
    const V = B.map((r, a) =>
      r.map((_, b) => {
        let s2 = 0;
        for (let k = 0; k < p; k++) for (let l = 0; l < p; l++) s2 += B[a][k] * meat[k][l] * B[l][b];
        return s2;
      })
    );
    return { ...f, V, se: V.map((r, j) => Math.sqrt(r[j])), G };
  }

  /** Régression pondérée (linéaire, logistique, Poisson) avec effets fixes de strate et erreurs-types au choix :
      "model" (fondées sur le modèle), "HC0", "HC1" (× n/(n−p)) ou "cluster" (CR1 : agrégation par grappe, × G/(G−1) × (n−1)/(n−p), comme statsmodels et Stata).
      X : matrice avec constante ; strata : modalité de strate par ligne → indicatrices (référence : strate la plus fréquente). */
  function wglm(y, X, w, family, o = {}) {
    const n = y.length;
    w = w || y.map(() => 1);
    let Xs = X;
    const feNames = [];
    if (o.strata) {
      const cnt = new Map();
      o.strata.forEach(s => cnt.set(String(s), (cnt.get(String(s)) || 0) + 1));
      const lv = [...cnt.keys()].sort((a, b) => cnt.get(b) - cnt.get(a) || a.localeCompare(b));
      const ref = lv[0];
      const oth = lv.slice(1);
      Xs = X.map((x, i) => [...x, ...oth.map(l => +(String(o.strata[i]) === l))]);
      oth.forEach(l => feNames.push(l));
      o.feRef = ref;
    }
    const fam = family === "binomial" ? "binomial" : family === "poisson" ? "poisson" : "gaussian";
    const f = glmFit(y, Xs, fam, { w });
    if (f.error) return f;
    const p = Xs[0].length;
    const B = f.covU;
    let V;
    const se = o.se || "model";
    const U = Xs.map((x, i) => x.map(v => w[i] * (y[i] - f.mu[i]) * v));
    let meat = zeros(p, p);
    let G = n;
    const sandwich = M2 =>
      B.map((r, a) =>
        r.map((_, b) => {
          let s2 = 0;
          for (let k = 0; k < p; k++) for (let l = 0; l < p; l++) s2 += B[a][k] * M2[k][l] * B[l][b];
          return s2;
        })
      );
    if (se === "model") {
      if (fam === "gaussian") {
        let rss = 0,
          sw = 0;
        for (let i = 0; i < n; i++) {
          rss += w[i] * sq(y[i] - f.mu[i]);
          sw += 1;
        }
        const s2 = rss / (sw - p);
        V = B.map(r => r.map(v => v * s2));
      } else V = B;
    } else if (se === "cluster" && o.cluster) {
      const agg = new Map();
      U.forEach((u, i) => {
        const k = String(o.cluster[i]);
        if (!agg.has(k)) agg.set(k, new Array(p).fill(0));
        const a = agg.get(k);
        u.forEach((v, j) => (a[j] += v));
      });
      G = agg.size;
      agg.forEach(u => {
        for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) meat[a][b] += u[a] * u[b];
      });
      const c = ((G / (G - 1)) * (n - 1)) / (n - p);
      V = sandwich(meat.map(r => r.map(v => v * c)));
    } else {
      U.forEach(u => {
        for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) meat[a][b] += u[a] * u[b];
      });
      const c = se === "HC1" ? n / (n - p) : 1;
      V = sandwich(meat.map(r => r.map(v => v * c)));
    }
    const sev = V.map((r, j) => Math.sqrt(r[j]));
    const z = Z975;
    const coefs = f.beta.map((b, j) => {
      const zz = b / sev[j];
      const pv = 2 * (1 - pnorm(Math.abs(zz)));
      return {
        b,
        se: sev[j],
        z: zz,
        p: pv,
        lo: b - z * sev[j],
        hi: b + z * sev[j],
        exp: Math.exp(b),
        expLo: Math.exp(b - z * sev[j]),
        expHi: Math.exp(b + z * sev[j])
      };
    });
    return {
      beta: f.beta,
      se: sev,
      V,
      coefs,
      n,
      p,
      G: se === "cluster" ? G : null,
      feNames,
      feRef: o.feRef,
      nFE: feNames.length,
      mu: f.mu,
      family: fam,
      seType: se
    };
  }
  /** Régression logistique ordinale à odds proportionnels (logit cumulatif, comme statsmodels OrderedModel et MASS::polr) :
      P(Y ≤ k | x) = F(θ_k − x'β), k = 0 … K−2 ; y codé 0 … K−1 ; exp(β) = rapport de cotes commun d'une catégorie plus élevée.
      Poids facultatifs (fréquence ou probabilité), variance « sandwich » HC0 ou agrégée par grappe (correction G/(G−1)).
      Newton-Raphson amorti sur le hessien observé ; départ : seuils marginaux, β = 0. */
  function ordinalLogit(y, X, w, cluster, opts = {}) {
    const n = y.length,
      p = X.length ? X[0].length : 0;
    w = w || y.map(() => 1);
    const K = Math.max(...y) + 1;
    const q = K - 1 + p;
    if (K < 3) return { error: TTp("au moins 3 catégories ordonnées sont nécessaires", "at least 3 ordered categories needed") };
    const cnt = new Array(K).fill(0);
    y.forEach((k, i) => (cnt[k] += w[i]));
    if (cnt.some(c => !(c > 0))) return { error: TTp("une catégorie intermédiaire est vide", "an intermediate category is empty") };
    const F = z => (z > 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
    const f = z => {
      const e = F(z);
      return e * (1 - e);
    };
    const fp = z => {
      const e = F(z);
      return e * (1 - e) * (1 - 2 * e);
    };
    const tot = sum(cnt);
    let acc = 0;
    const th0 = [];
    for (let k = 0; k < K - 1; k++) {
      acc += cnt[k];
      const pk = acc / tot;
      th0.push(Math.log(pk / (1 - pk)));
    }
    let par = [...th0, ...new Array(p).fill(0)];
    /* contributions individuelles : log P, score et hessien (indices : seuils 0 … K−2, puis β) */
    const obs = (par, i, wantH) => {
      const k = y[i];
      const eta = p ? dot(X[i], par.slice(K - 1)) : 0;
      const up = k < K - 1 ? par[k] - eta : Infinity,
        lo = k > 0 ? par[k - 1] - eta : -Infinity;
      const Fu = up === Infinity ? 1 : F(up),
        Fl = lo === -Infinity ? 0 : F(lo);
      const P = Fu - Fl;
      if (!(P > 0)) return { ll: -Infinity };
      const fu = up === Infinity ? 0 : f(up),
        fl = lo === -Infinity ? 0 : f(lo);
      const ga = fu / P,
        gb = -fl / P;
      const g = new Array(q).fill(0);
      if (k < K - 1) g[k] += ga;
      if (k > 0) g[k - 1] += gb;
      for (let j = 0; j < p; j++) g[K - 1 + j] = -(ga + gb) * X[i][j];
      let H = null;
      if (wantH) {
        const haa = (up === Infinity ? 0 : fp(up) / P) - ga * ga,
          hbb = (lo === -Infinity ? 0 : -fp(lo) / P) - gb * gb,
          hab = -ga * gb;
        /* dérivées de a et b par rapport aux paramètres */
        const da = new Array(q).fill(0),
          db = new Array(q).fill(0);
        if (k < K - 1) da[k] = 1;
        if (k > 0) db[k - 1] = 1;
        for (let j = 0; j < p; j++) {
          da[K - 1 + j] = -X[i][j];
          db[K - 1 + j] = -X[i][j];
        }
        H = zeros(q, q);
        for (let r = 0; r < q; r++)
          for (let c = 0; c < q; c++) H[r][c] = haa * da[r] * da[c] + hbb * db[r] * db[c] + hab * (da[r] * db[c] + db[r] * da[c]);
      }
      return { ll: Math.log(P), g, H };
    };
    const total = (par, wantH) => {
      let ll = 0;
      const G = new Array(q).fill(0);
      const H = wantH ? zeros(q, q) : null;
      for (let i = 0; i < n; i++) {
        if (!w[i]) continue;
        const o = obs(par, i, wantH);
        if (o.ll === -Infinity) return { ll: -Infinity };
        ll += w[i] * o.ll;
        for (let r = 0; r < q; r++) G[r] += w[i] * o.g[r];
        if (wantH) for (let r = 0; r < q; r++) for (let c = 0; c < q; c++) H[r][c] += w[i] * o.H[r][c];
      }
      return { ll, G, H };
    };
    let cur = total(par, true),
      conv = false,
      it = 0;
    for (; it < (opts.maxit || 100); it++) {
      const Hn = cur.H.map(r => r.map(v => -v));
      const Hi = inv(Hn);
      if (!Hi) return { error: TTp("hessien non inversible (séparation ?)", "singular Hessian (separation?)") };
      const step = matVec(Hi, cur.G);
      let t = 1,
        nx = null;
      for (let h = 0; h < 40; h++) {
        const cand = par.map((v, j) => v + t * step[j]);
        let ordered = true;
        for (let k = 1; k < K - 1; k++) if (!(cand[k] > cand[k - 1])) ordered = false;
        if (ordered) {
          const tc = total(cand, false);
          if (tc.ll >= cur.ll - 1e-12) {
            nx = cand;
            break;
          }
        }
        t /= 2;
      }
      if (!nx) break;
      const dmax = Math.max(...nx.map((v, j) => Math.abs(v - par[j])));
      par = nx;
      cur = total(par, true);
      if (dmax < 1e-10 || Math.max(...cur.G.map(Math.abs)) < 1e-9) {
        conv = true;
        break;
      }
    }
    const Hn = cur.H.map(r => r.map(v => -v));
    const B = inv(Hn);
    if (!B) return { error: TTp("hessien non inversible", "singular Hessian") };
    const U = [];
    for (let i = 0; i < n; i++) {
      const o = obs(par, i, false);
      U.push(o.g.map(v => v * w[i]));
    }
    let meat = zeros(q, q),
      G = n;
    const addOuter = u => {
      for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) meat[a][b] += u[a] * u[b];
    };
    if (cluster) {
      const agg = new Map();
      U.forEach((u, i) => {
        const key = cluster[i];
        if (!agg.has(key)) agg.set(key, new Array(q).fill(0));
        const a = agg.get(key);
        u.forEach((v, j) => (a[j] += v));
      });
      G = agg.size;
      agg.forEach(addOuter);
      meat = meat.map(r => r.map(v => (v * G) / (G - 1)));
    } else U.forEach(addOuter);
    const V = B.map((r, a) =>
      r.map((_, b) => {
        let s2 = 0;
        for (let k = 0; k < q; k++) for (let l = 0; l < q; l++) s2 += B[a][k] * meat[k][l] * B[l][b];
        return s2;
      })
    );
    const seR = V.map((r, j) => Math.sqrt(r[j])),
      seM = B.map((r, j) => Math.sqrt(r[j]));
    return {
      theta: par.slice(0, K - 1),
      beta: par.slice(K - 1),
      se: seR.slice(K - 1),
      seTheta: seR.slice(0, K - 1),
      seModel: seM.slice(K - 1),
      V,
      Vmodel: B,
      ll: cur.ll,
      K,
      n,
      G,
      converged: conv,
      iterations: it,
      counts: cnt
    };
  }
  /** Test de Brant (1990) de l'hypothèse des odds proportionnels : K − 1 régressions logistiques binaires 1{Y > k} ; Wald global et par variable. */
  function brantTest(y, X, w) {
    const K = Math.max(...y) + 1,
      p = X[0].length,
      n = y.length;
    w = w || y.map(() => 1);
    const fits = [];
    const Xc = X.map(r => [1, ...r]);
    for (let k = 0; k < K - 1; k++) {
      const yk = y.map(v => +(v > k));
      const fk = glmFit(yk, Xc, "binomial", { w });
      if (fk.error) return { error: fk.error };
      fits.push({ beta: fk.beta, mu: fk.mu });
    }
    /* covariance jointe des estimateurs binaires (Brant 1990, éq. 2.4) */
    const XtWX = (k, l) => {
      const A = zeros(p + 1, p + 1);
      for (let i = 0; i < n; i++) {
        const a = fits[k].mu[i],
          b = fits[l].mu[i];
        /* k = l : π(1 − π) ; k ≠ l : min(π_k, π_l) − π_k π_l */ const vv = w[i] * (k === l ? a * (1 - a) : Math.min(a, b) - a * b);
        for (let r = 0; r <= p; r++) for (let c = 0; c <= p; c++) A[r][c] += vv * Xc[i][r] * Xc[i][c];
      }
      return A;
    };
    const Inv = [];
    for (let k = 0; k < K - 1; k++) Inv[k] = inv(XtWX(k, k));
    const mul = (A, B2) => A.map(r => B2[0].map((_, c) => r.reduce((s, v, j) => s + v * B2[j][c], 0)));
    const Vkl = (k, l) => (k === l ? Inv[k] : mul(mul(Inv[k], XtWX(k, l)), Inv[l]));
    /* β* : pentes de chaque modèle (sans constante), D : contrastes β_1 − β_k */
    const bs = fits.map(f => f.beta.slice(1));
    const m = K - 2;
    const Dv = [];
    for (let k = 1; k < K - 1; k++) Dv.push(...bs[0].map((v, j) => v - bs[k][j]));
    const VB = zeros((K - 1) * p, (K - 1) * p);
    for (let k = 0; k < K - 1; k++)
      for (let l = 0; l < K - 1; l++) {
        const A = Vkl(k, l);
        for (let r = 0; r < p; r++) for (let c = 0; c < p; c++) VB[k * p + r][l * p + c] = A[r + 1][c + 1];
      }
    const D = zeros(m * p, (K - 1) * p);
    for (let k = 0; k < m; k++)
      for (let j = 0; j < p; j++) {
        D[k * p + j][j] = 1;
        D[k * p + j][(k + 1) * p + j] = -1;
      }
    const DV = mul(
      mul(D, VB),
      D[0].map((_, c) => D.map(r => r[c]))
    );
    const chi = quad(Dv, DV);
    const res = { chi2: chi, df: m * p, p: 1 - pchisq(chi, m * p), vars: [] };
    for (let j = 0; j < p; j++) {
      const sel = Array.from({ length: m }, (_, k) => k * p + j);
      const dj = sel.map(i => Dv[i]);
      const Vj = sel.map(a => sel.map(b => DV[a][b]));
      const cj = quad(dj, Vj);
      res.vars.push({ chi2: cj, df: m, p: 1 - pchisq(cj, m) });
    }
    return res;
  }

  /* ------------------------------------------------------------------
     NOMBRE DE SUJETS NÉCESSAIRES ET PUISSANCE
     ------------------------------------------------------------------ */
  /** Puissance du test t de Student à deux échantillons (t non central, comme power.t.test, queue supérieure). */
  function powT(n1, n2, delta, sd, alpha, sides = 2) {
    const df = n1 + n2 - 2;
    if (df <= 0) return NaN;
    const ncp = Math.abs(delta) / (sd * Math.sqrt(1 / n1 + 1 / n2));
    return 1 - J.noncentralt.cdf(qt(1 - alpha / sides, df), df, ncp);
  }
  /** Puissance de la comparaison de deux proportions (approximation normale, comme power.prop.test ; correction de continuité de Fleiss en option). */
  function powProp(n1, n2, p1, p2, alpha, sides = 2, cc = false) {
    let d = Math.abs(p1 - p2);
    if (cc) d = Math.max(0, d - (1 / n1 + 1 / n2) / 2);
    const pb = (n1 * p1 + n2 * p2) / (n1 + n2);
    const se0 = Math.sqrt(pb * (1 - pb) * (1 / n1 + 1 / n2)),
      se1 = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
    return pnorm((d - qnorm(1 - alpha / sides) * se0) / se1);
  }
  /** Plus petit n (continu) du groupe 1 atteignant la puissance visée (n2 = ratio × n1), par dichotomie. */
  function solveN(powf, target, lo = 2, hi = 1e7) {
    if (powf(hi) < target) return NaN;
    let a = lo,
      b = hi;
    if (powf(a) >= target) return a;
    for (let k = 0; k < 200; k++) {
      const m = (a + b) / 2;
      if (powf(m) >= target) b = m;
      else a = m;
      if (b - a < 1e-9 * b) break;
    }
    return b;
  }
  /** Calcul selon le plan : renvoie n par groupe (ou total), puissance atteinte et détails. */
  function sampleSize(o) {
    const a = o.alpha ?? 0.05,
      sides = o.sides ?? 2,
      pw = o.power ?? 0.8,
      r = o.ratio ?? 1;
    const za = qnorm(1 - a / sides),
      zb = qnorm(pw);
    const drop = o.drop ? o.drop / 100 : 0;
    const infl = n => n / (1 - drop);
    switch (o.design) {
      case "means": {
        const f = n => powT(n, r * n, o.delta, o.sd, a, sides);
        if (o.mode === "power") return { power: f(o.n1), n1: o.n1, n2: r * o.n1 };
        const n1 = solveN(f, pw);
        return {
          n1,
          n2: r * n1,
          N: Math.ceil(n1) + Math.ceil(r * n1),
          n1c: Math.ceil(n1),
          n2c: Math.ceil(r * n1),
          Nadj: Math.ceil(infl(Math.ceil(n1))) + Math.ceil(infl(Math.ceil(r * n1))),
          power: f(Math.ceil(n1))
        };
      }
      case "props": {
        const f = n => powProp(n, r * n, o.p1, o.p2, a, sides, !!o.cc);
        if (o.mode === "power") return { power: f(o.n1), n1: o.n1, n2: r * o.n1 };
        const n1 = solveN(f, pw);
        return {
          n1,
          n2: r * n1,
          N: Math.ceil(n1) + Math.ceil(r * n1),
          n1c: Math.ceil(n1),
          n2c: Math.ceil(r * n1),
          Nadj: Math.ceil(infl(Math.ceil(n1))) + Math.ceil(infl(Math.ceil(r * n1))),
          power: f(Math.ceil(n1))
        };
      }
      case "surv": {
        const pa = 1 / (1 + r);
        const lhr = Math.log(o.hr);
        if (o.mode === "power") {
          const D = o.events;
          return { power: pnorm(Math.sqrt(D * pa * (1 - pa)) * Math.abs(lhr) - za), events: D };
        }
        const D = sq(za + zb) / (pa * (1 - pa) * lhr * lhr);
        const N = D / o.pev;
        return {
          events: D,
          eventsC: Math.ceil(D),
          N,
          Nc: Math.ceil(N),
          Nadj: Math.ceil(infl(Math.ceil(N))),
          n1c: Math.ceil(Math.ceil(N) * pa),
          n2c: Math.ceil(N) - Math.ceil(Math.ceil(N) * pa)
        };
      }
      case "corr": {
        const zr = Math.atanh(Math.abs(o.r));
        if (o.mode === "power") return { power: pnorm(zr * Math.sqrt(o.n1 - 3) - za) };
        const n = sq((za + zb) / zr) + 3;
        return { N: n, Nc: Math.ceil(n), Nadj: Math.ceil(infl(Math.ceil(n))) };
      }
      case "prec_prop": {
        const z = qnorm(1 - a / 2);
        const n = (z * z * o.p1 * (1 - o.p1)) / sq(o.half);
        return { N: n, Nc: Math.ceil(n), Nadj: Math.ceil(infl(Math.ceil(n))) };
      }
      case "prec_mean": {
        const z = qnorm(1 - a / 2);
        const n = sq((z * o.sd) / o.half);
        return { N: n, Nc: Math.ceil(n), Nadj: Math.ceil(infl(Math.ceil(n))) };
      }
      case "ni_props": {
        /* non-infériorité (succès : plus élevé = meilleur) : H0 p2 − p1 ≤ −M ; test unilatéral au risque α */
        const f = n => {
          const se = Math.sqrt((o.p1 * (1 - o.p1)) / n + (o.p2 * (1 - o.p2)) / (r * n));
          return pnorm((o.p2 - o.p1 + o.margin) / se - qnorm(1 - a));
        };
        if (o.mode === "power") return { power: f(o.n1) };
        const n1 = solveN(f, pw);
        return {
          n1,
          n1c: Math.ceil(n1),
          n2c: Math.ceil(r * n1),
          N: Math.ceil(n1) + Math.ceil(r * n1),
          Nadj: Math.ceil(infl(Math.ceil(n1))) + Math.ceil(infl(Math.ceil(r * n1))),
          power: f(Math.ceil(n1))
        };
      }
      case "ni_means": {
        /* non-infériorité (plus élevé = meilleur) : H0 Δ ≤ −M, Δ attendu = nouveau − référence */
        const f = n => {
          const se = o.sd * Math.sqrt(1 / n + 1 / (r * n));
          return pnorm((o.delta + o.margin) / se - qnorm(1 - a));
        };
        if (o.mode === "power") return { power: f(o.n1) };
        const n1 = solveN(f, pw);
        return {
          n1,
          n1c: Math.ceil(n1),
          n2c: Math.ceil(r * n1),
          N: Math.ceil(n1) + Math.ceil(r * n1),
          Nadj: Math.ceil(infl(Math.ceil(n1))) + Math.ceil(infl(Math.ceil(r * n1))),
          power: f(Math.ceil(n1))
        };
      }
    }
    return { error: "plan inconnu" };
  }

  /* ------------------------------------------------------------------
     IMPUTATION MULTIPLE (équations chaînées) ET RÈGLES DE RUBIN
     ------------------------------------------------------------------ */
  /** Décomposition de Cholesky (A symétrique définie positive). */
  function chol(A) {
    const n = A.length;
    const Lc = zeros(n, n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j <= i; j++) {
        let s2 = A[i][j];
        for (let k = 0; k < j; k++) s2 -= Lc[i][k] * Lc[j][k];
        if (i === j) {
          if (!(s2 > 0)) return null;
          Lc[i][i] = Math.sqrt(s2);
        } else Lc[i][j] = s2 / Lc[j][j];
      }
    return Lc;
  }
  const rnorm = r => {
    let u = 0,
      v = 0;
    while (!u) u = r();
    v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const rchisq = (r, df) => {
    let s2 = 0;
    for (let i = 0; i < Math.floor(df); i++) s2 += sq(rnorm(r));
    return s2;
  };
  /** Tirage β* ~ N(β̂, V). */
  function drawBeta(b, V, r) {
    const Lc = chol(V);
    if (!Lc) return b.slice();
    const z = b.map(() => rnorm(r));
    return b.map((v, i) => v + Lc[i].reduce((s2, l, k) => s2 + l * z[k], 0));
  }
  /** Régression logistique multinomiale (Newton) : renvoie les coefficients (k − 1 blocs) et leur covariance. */
  function mlogit(yk, X, k) {
    const n = X.length,
      p = X[0].length,
      q = (k - 1) * p;
    let b = new Array(q).fill(0);
    for (let it = 0; it < 30; it++) {
      const g = new Array(q).fill(0),
        H = zeros(q, q);
      for (let i = 0; i < n; i++) {
        const x = X[i];
        const e = [1];
        for (let c = 1; c < k; c++) {
          let z = 0;
          for (let a = 0; a < p; a++) z += b[(c - 1) * p + a] * x[a];
          e.push(Math.exp(Math.min(50, z)));
        }
        const den = sum(e);
        const pr = e.map(v => v / den);
        for (let c = 1; c < k; c++) {
          const r0 = (yk[i] === c ? 1 : 0) - pr[c];
          for (let a = 0; a < p; a++) g[(c - 1) * p + a] += r0 * x[a];
          for (let d = 1; d < k; d++) {
            const w = pr[c] * ((c === d ? 1 : 0) - pr[d]);
            for (let a = 0; a < p; a++) for (let a2 = 0; a2 < p; a2++) H[(c - 1) * p + a][(d - 1) * p + a2] += w * x[a] * x[a2];
          }
        }
      }
      for (let a = 0; a < q; a++) H[a][a] += 1e-8;
      const st = solve(
        H.map(r => r.slice()),
        g.slice()
      );
      if (!st) break;
      b = b.map((v, i) => v + st[i]);
      if (Math.max(...st.map(Math.abs)) < 1e-8) break;
    }
    const H = zeros(q, q);
    for (let i = 0; i < n; i++) {
      const x = X[i];
      const e = [1];
      for (let c = 1; c < k; c++) {
        let z = 0;
        for (let a = 0; a < p; a++) z += b[(c - 1) * p + a] * x[a];
        e.push(Math.exp(Math.min(50, z)));
      }
      const den = sum(e);
      const pr = e.map(v => v / den);
      for (let c = 1; c < k; c++)
        for (let d = 1; d < k; d++) {
          const w = pr[c] * ((c === d ? 1 : 0) - pr[d]);
          for (let a = 0; a < p; a++) for (let a2 = 0; a2 < p; a2++) H[(c - 1) * p + a][(d - 1) * p + a2] += w * x[a] * x[a2];
        }
    }
    for (let a = 0; a < q; a++) H[a][a] += 1e-8;
    return { b, V: inv(H) };
  }
  /** Imputation multiple par équations chaînées (comme mice : PMM pour les variables numériques, logistique pour les binaires,
   *  multinomiale pour les catégorielles ; tirages bayésiens des paramètres). vars : [{x: valeurs (NaN = manquant), type: "cont"|"bin"|"cat", k}] ;
   *  renvoie m jeux complétés (tableaux de colonnes). Graine fixe : résultats reproductibles. */
  function mice(vars, o = {}) {
    const m = o.m || 20,
      maxit = o.maxit || 10,
      donors = o.donors || 5,
      seed = o.seed || 20240101;
    const n = vars[0].x.length;
    const out = [];
    const miss = vars.map(v => v.x.map(x => !isNum(x)));
    const nmis = miss.map(a => a.filter(Boolean).length);
    const pgh = PGX.task(TTp("Imputation multiple : jeu imputé", "Multiple imputation: dataset"), m);
    for (let c = 0; c < m; c++) {
      PGX.step(pgh, c);
      const r = SS.rng(seed + 7919 * c);
      const cur = vars.map((v, j) => {
        const obs = v.x.filter(isNum);
        return v.x.map(x => (isNum(x) ? x : obs[Math.floor(r() * obs.length)]));
      });
      for (let it = 0; it < (nmis.some(Boolean) ? maxit : 0); it++)
        for (let j = 0; j < vars.length; j++) {
          if (!nmis[j]) continue;
          const preds = [];
          vars.forEach((v, l) => {
            if (l === j || (o.pred && !o.pred[j].includes(l))) return;
            /* matrice des prédicteurs facultative (comme mice) */ if (v.type === "cat") {
              for (let lv = 1; lv < v.k; lv++) preds.push(cur[l].map(x => +(x === lv)));
            } else preds.push(cur[l]);
          });
          const io = [],
            im = [];
          miss[j].forEach((b, i) => (b ? im : io).push(i));
          const pp = preds.length + 1;
          if (io.length < pp + 2) continue;
          const v = vars[j];
          const xr = i => {
            const row = new Array(pp);
            row[0] = 1;
            for (let k = 0; k < pp - 1; k++) row[k + 1] = preds[k][i];
            return row;
          };
          if (v.type === "cont") {
            /* moindres carrés directement sur les colonnes (sans matrice de lignes : 50 000 lignes × 20 imputations) */
            const C = [null, ...preds];
            const XtX = zeros(pp, pp),
              Xty = new Array(pp).fill(0);
            const yv = vars[j].x;
            let yy = 0;
            for (const i of io) {
              const yi = yv[i];
              yy += yi * yi;
              for (let a2 = 0; a2 < pp; a2++) {
                const xa = a2 ? C[a2][i] : 1;
                Xty[a2] += xa * yi;
                const ra = XtX[a2];
                for (let b2 = 0; b2 <= a2; b2++) ra[b2] += xa * (b2 ? C[b2][i] : 1);
              }
            }
            for (let a2 = 0; a2 < pp; a2++) for (let b2 = a2 + 1; b2 < pp; b2++) XtX[a2][b2] = XtX[b2][a2];
            const covU = inv(XtX);
            if (!covU) continue;
            const beta = matVec(covU, Xty);
            const dev = yy - dot(beta, Xty);
            const df = io.length - pp;
            if (!(dev > 0)) continue;
            const f = { beta, covU };
            const yo = io.map(i => yv[i]);
            const lin = (i, b) => {
              let t2 = b[0];
              for (let k = 1; k < pp; k++) t2 += b[k] * C[k][i];
              return t2;
            };
            const s = Math.sqrt(dev / df);
            const sStar = s * Math.sqrt(df / rchisq(r, df));
            const bStar = drawBeta(
              f.beta,
              f.covU.map(rw => rw.map(x2 => x2 * sStar * sStar)),
              r
            );
            const yh = io.map(i => lin(i, f.beta));
            const ord = yh.map((x2, k) => [x2, k]).sort((a, b) => a[0] - b[0]);
            const srt = ord.map(a => a[0]);
            for (const i of im) {
              const t = lin(i, bStar);
              let lo = 0,
                hi = srt.length;
              while (lo < hi) {
                const md = (lo + hi) >> 1;
                if (srt[md] < t) lo = md + 1;
                else hi = md;
              }
              const cand = [];
              let L2 = lo - 1,
                R2 = lo;
              while (cand.length < Math.min(donors, srt.length)) {
                const dl = L2 >= 0 ? t - srt[L2] : Infinity,
                  dr = R2 < srt.length ? srt[R2] - t : Infinity;
                if (dl <= dr) {
                  cand.push(ord[L2][1]);
                  L2--;
                } else {
                  cand.push(ord[R2][1]);
                  R2++;
                }
              }
              cur[j][i] = yo[cand[Math.floor(r() * cand.length)]];
            }
          } else if (v.type === "bin") {
            const X = cur[j].map((_, i) => xr(i));
            const f = glmFit(
              io.map(i => vars[j].x[i]),
              io.map(i => X[i]),
              "binomial"
            );
            if (f.error || !f.covU) continue;
            const bStar = drawBeta(f.beta, f.covU, r);
            for (const i of im) {
              const p = 1 / (1 + Math.exp(-dot(X[i], bStar)));
              cur[j][i] = r() < p ? 1 : 0;
            }
          } else {
            const X = cur[j].map((_, i) => xr(i));
            const f = mlogit(
              io.map(i => vars[j].x[i]),
              io.map(i => X[i]),
              v.k
            );
            if (!f.V) continue;
            const bStar = drawBeta(f.b, f.V, r);
            const p = X[0].length;
            for (const i of im) {
              const e = [1];
              for (let c2 = 1; c2 < v.k; c2++) e.push(Math.exp(Math.min(50, dot(X[i], bStar.slice((c2 - 1) * p, c2 * p)))));
              const den = sum(e);
              let u = r() * den,
                cls = 0;
              for (let c2 = 0; c2 < v.k; c2++) {
                u -= e[c2];
                if (u <= 0) {
                  cls = c2;
                  break;
                }
              }
              cur[j][i] = cls;
            }
          }
        }
      out.push(cur);
    }
    PGX.done(pgh);
    return out;
  }
  /** Règles de Rubin (degrés de liberté de Barnard et Rubin, comme mice::pool). est, vars : tableaux m × p ; dfcom : ddl des données complètes. */
  function rubin(est, vars, dfcom) {
    const m = est.length,
      p = est[0].length;
    const out = [];
    for (let j = 0; j < p; j++) {
      const q = est.map(e => e[j]);
      const qb = mean(q);
      const ub = mean(vars.map(v => v[j]));
      const b = m > 1 ? sum(q.map(x => sq(x - qb))) / (m - 1) : 0;
      const t = ub + (1 + 1 / m) * b;
      const lam = t > 0 ? ((1 + 1 / m) * b) / t : 0;
      const dfOld = lam > 0 ? (m - 1) / (lam * lam) : Infinity;
      const dfObs = isFinite(dfcom) ? ((dfcom + 1) / (dfcom + 3)) * dfcom * (1 - lam) : Infinity;
      const df = isFinite(dfOld) && isFinite(dfObs) ? (dfOld * dfObs) / (dfOld + dfObs) : isFinite(dfOld) ? dfOld : dfObs;
      const se = Math.sqrt(t);
      const tq = isFinite(df) ? qt(0.975, df) : Z975;
      const st = qb / se;
      const pv = isFinite(df) ? 2 * (1 - pt(Math.abs(st), df)) : 2 * (1 - pnorm(Math.abs(st)));
      const riv = ub > 0 ? ((1 + 1 / m) * b) / ub : 0;
      out.push({
        b: qb,
        se,
        ubar: ub,
        bvar: b,
        t,
        df,
        lam,
        riv,
        fmi: isFinite(df) ? (riv + 2 / (df + 3)) / (1 + riv) : lam,
        lo: qb - tq * se,
        hi: qb + tq * se,
        p: pv
      });
    }
    return out;
  }

  /* ===================== Modèles longitudinaux avancés ===================== */
  /** Nelder-Mead (minimisation). */
  function nelderMead(f, x0, o = {}) {
    const n = x0.length,
      step = o.step || 0.5,
      tol = o.tol || 1e-10,
      maxit = o.maxit || 4000;
    let P = [x0.slice()];
    for (let i = 0; i < n; i++) {
      const x = x0.slice();
      x[i] += step;
      P.push(x);
    }
    let F = P.map(f);
    const pgh = PGX.task(TTp("Optimisation de la vraisemblance, itération", "Likelihood optimisation, iteration"), 0);
    for (let it = 0; it < maxit; it++) {
      if (it % 20 === 0) PGX.step(pgh, it);
      const ord = F.map((v, i) => [v, i])
        .sort((a, b) => a[0] - b[0])
        .map(a => a[1]);
      P = ord.map(i => P[i]);
      F = ord.map(i => F[i]);
      if (Math.abs(F[n] - F[0]) <= tol * (Math.abs(F[0]) + 1e-12) && it > 20) break;
      const c = new Array(n).fill(0);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += P[i][j] / n;
      const mv = (a, t) => c.map((ci, j) => ci + t * (a[j] - ci));
      const xr = mv(P[n], -1),
        fr = f(xr);
      if (fr < F[0]) {
        const xe = mv(P[n], -2),
          fe = f(xe);
        if (fe < fr) {
          P[n] = xe;
          F[n] = fe;
        } else {
          P[n] = xr;
          F[n] = fr;
        }
      } else if (fr < F[n - 1]) {
        P[n] = xr;
        F[n] = fr;
      } else {
        const xc = fr < F[n] ? mv(P[n], -0.5) : mv(P[n], 0.5),
          fc = f(xc);
        if (fc < Math.min(fr, F[n])) {
          P[n] = xc;
          F[n] = fc;
        } else
          for (let i = 1; i <= n; i++) {
            P[i] = P[i].map((v, j) => P[0][j] + 0.5 * (v - P[0][j]));
            F[i] = f(P[i]);
          }
      }
    }
    PGX.done(pgh);
    const k = F.indexOf(Math.min(...F));
    return { x: P[k], f: F[k] };
  }
  /** Groupes (ordre d'apparition), lignes dans l'ordre des données. */
  function clusters(id) {
    const m = new Map();
    id.forEach((k, i) => {
      const s = String(k);
      (m.get(s) || m.set(s, []).get(s)).push(i);
    });
    return [...m.values()];
  }
  const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s2, v, k) => s2 + v * B[k][j], 0)));
  const tr = A => A[0].map((_, j) => A.map(r => r[j]));
  /** Modèle linéaire mixte général (REML), effets aléatoires Z (q = 1 ou 2 : intercept, intercept + pente), matrice de covariance non structurée (pdSymm de nlme).
   *  Retourne β, covariance de β, σ², G (covariance des effets aléatoires), log-vraisemblance REML. */
  function lmmREML(y, X, Z, id) {
    const p = X[0].length,
      q = Z[0].length;
    const G = clusters(id);
    const N = y.length,
      m = G.length;
    const S2 = G.map(rows => {
      const ZtZ = zeros(q, q),
        ZtX = zeros(q, p),
        XtX = zeros(p, p),
        Zty = new Array(q).fill(0),
        Xty = new Array(p).fill(0);
      let yy = 0;
      for (const r of rows) {
        const z = Z[r],
          x = X[r],
          v = y[r];
        yy += v * v;
        for (let a = 0; a < q; a++) {
          Zty[a] += z[a] * v;
          for (let b = 0; b < q; b++) ZtZ[a][b] += z[a] * z[b];
          for (let b = 0; b < p; b++) ZtX[a][b] += z[a] * x[b];
        }
        for (let a = 0; a < p; a++) {
          Xty[a] += x[a] * v;
          for (let b = 0; b < p; b++) XtX[a][b] += x[a] * x[b];
        }
      }
      return { ZtZ, ZtX, XtX, Zty, Xty, yy, n: rows.length };
    });
    const Dof = th => {
      const L = zeros(q, q);
      let k = 0;
      for (let i = 0; i < q; i++)
        for (let j = 0; j <= i; j++) {
          L[i][j] = i === j ? Math.exp(th[k]) : th[k];
          k++;
        }
      return mm(L, tr(L));
    };
    /* évaluation sans allocation par sujet : A = I + Z'Z·D (q ≤ 2, inverse explicite), M = D·A⁻¹ = (D⁻¹ + Z'Z)⁻¹ */
    const XVX = zeros(p, p),
      XVy = new Array(p).fill(0),
      MZX = zeros(q, p),
      MZy = new Array(q).fill(0);
    const evalTh = th => {
      const D = Dof(th);
      for (let a = 0; a < p; a++) {
        XVy[a] = 0;
        XVX[a].fill(0);
      }
      let yVy = 0,
        ld = 0;
      for (const g of S2) {
        const Z2 = g.ZtZ;
        let Mx;
        if (q === 1) {
          const A = 1 + Z2[0][0] * D[0][0];
          if (!(A > 0)) return null;
          ld += Math.log(A);
          Mx = [[D[0][0] / A]];
        } else {
          const a11 = 1 + Z2[0][0] * D[0][0] + Z2[0][1] * D[1][0],
            a12 = Z2[0][0] * D[0][1] + Z2[0][1] * D[1][1],
            a21 = Z2[1][0] * D[0][0] + Z2[1][1] * D[1][0],
            a22 = 1 + Z2[1][0] * D[0][1] + Z2[1][1] * D[1][1];
          const dA = a11 * a22 - a12 * a21;
          if (!(dA > 0)) return null;
          ld += Math.log(dA);
          const i11 = a22 / dA,
            i12 = -a12 / dA,
            i21 = -a21 / dA,
            i22 = a11 / dA;
          Mx = [
            [D[0][0] * i11 + D[0][1] * i21, D[0][0] * i12 + D[0][1] * i22],
            [D[1][0] * i11 + D[1][1] * i21, D[1][0] * i12 + D[1][1] * i22]
          ];
        }
        for (let k = 0; k < q; k++) {
          let sy = 0;
          for (let l = 0; l < q; l++) sy += Mx[k][l] * g.Zty[l];
          MZy[k] = sy;
          for (let b = 0; b < p; b++) {
            let sx = 0;
            for (let l = 0; l < q; l++) sx += Mx[k][l] * g.ZtX[l][b];
            MZX[k][b] = sx;
          }
        }
        for (let a = 0; a < p; a++) {
          let sy = g.Xty[a];
          for (let k = 0; k < q; k++) sy -= g.ZtX[k][a] * MZy[k];
          XVy[a] += sy;
          const ra = XVX[a],
            xa = g.XtX[a];
          for (let b = 0; b < p; b++) {
            let sx = xa[b];
            for (let k = 0; k < q; k++) sx -= g.ZtX[k][a] * MZX[k][b];
            ra[b] += sx;
          }
        }
        let yy = g.yy;
        for (let k = 0; k < q; k++) yy -= g.Zty[k] * MZy[k];
        yVy += yy;
      }
      const XVXi = inv(XVX.map(r => r.slice()));
      if (!XVXi) return null;
      const beta = matVec(XVXi, XVy);
      const rVr = yVy - dot(beta, XVy);
      const s2 = rVr / (N - p);
      const dX = SS.det(XVX.map(r => r.slice()));
      if (!(s2 > 0) || !(dX > 0)) return null;
      const ll = -0.5 * ((N - p) * Math.log(2 * Math.PI * s2) + ld + Math.log(dX) + (N - p));
      return { ll, beta, s2, D, XVXi };
    };
    const f = th => {
      const r = evalTh(th);
      return r ? -r.ll : 1e300;
    };
    // départs : intercept seul (balayage), puis pentes
    const nth = (q * (q + 1)) / 2;
    let best = null;
    for (const a of [-3, -1.5, 0, 1])
      for (const b of q === 2 ? [-4, -2, 0] : [0]) {
        const th = q === 1 ? [a] : [a, 0, b];
        const v = f(th);
        if (!best || v < best.f) best = { x: th, f: v };
      }
    let res = nelderMead(f, best.x, { step: 0.7 });
    res = nelderMead(f, res.x, { step: 0.1 });
    res = nelderMead(f, res.x, { step: 0.02, tol: 1e-14 });
    const fit = evalTh(res.x);
    if (!fit) return { error: "modèle mixte non estimable" };
    void nth;
    const Gm = fit.D.map(r => r.map(v => v * fit.s2));
    const cov = fit.XVXi.map(r => r.map(v => v * fit.s2));
    return { beta: fit.beta, cov, sigma2: fit.s2, G: Gm, llREML: fit.ll, N, m, p, q, theta: res.x };
  }

  /** GEE (Liang et Zeger) : familles gaussienne (identité), binomiale (logit), Poisson (log) ; corrélation indépendante ou échangeable ;
   *  paramètres d'échelle et de corrélation par la méthode des moments avec ddl = p (comme statsmodels) ; variance robuste (sandwich). */
  function gee(y, X, id, family = "gaussian", corstr = "exchangeable", o = {}) {
    const p = X[0].length;
    const G = clusters(id);
    const N = y.length;
    const linv = family === "gaussian" ? e => e : family === "binomial" ? e => 1 / (1 + Math.exp(-e)) : e => Math.exp(e);
    const varf = family === "gaussian" ? () => 1 : family === "binomial" ? m => m * (1 - m) : m => m;
    const dmu = family === "gaussian" ? () => 1 : family === "binomial" ? m => m * (1 - m) : m => m;
    const g0 = glmFit(y, X, family);
    if (g0.error) return g0;
    let beta = g0.beta.slice();
    let alpha = 0,
      phi = 1,
      it = 0,
      conv = false;
    const offs = o.offset || null;
    const state = () => {
      const mu = X.map((x, i) => linv(dot(x, beta) + (offs ? offs[i] : 0)));
      const r = mu.map((m2, i) => (y[i] - m2) / Math.sqrt(varf(m2)));
      return { mu, r };
    };
    const upd = st => {
      let ss = 0,
        pr = 0,
        np = 0;
      for (const rows of G) {
        let s1 = 0,
          s2 = 0;
        for (const i of rows) {
          s1 += st.r[i];
          s2 += st.r[i] * st.r[i];
        }
        ss += s2;
        pr += (s1 * s1 - s2) / 2;
        np += (rows.length * (rows.length - 1)) / 2;
      }
      phi = ss / (N - p);
      alpha = corstr === "exchangeable" && np > p ? pr / phi / (np - p) : 0;
    };
    // R⁻¹ échangeable : (1/(1−α)) [I − α/(1+(n−1)α) 11']
    const Rinv = (n, v) => {
      if (corstr !== "exchangeable" || alpha === 0) return v.slice();
      const c = alpha / (1 + (n - 1) * alpha);
      const s2 = sum(v);
      return v.map(x => (x - c * s2) / (1 - alpha));
    };
    const pieces = st => {
      const B = zeros(p, p),
        U = new Array(p).fill(0),
        Ms = [];
      for (const rows of G) {
        const n = rows.length;
        const a = rows.map(i => Math.sqrt(varf(st.mu[i])));
        const Dm = rows.map((i, k) => X[i].map(x => (x * dmu(st.mu[i])) / a[k])); // A^{-1/2} D
        const e = rows.map((i, k) => (y[i] - st.mu[i]) / a[k]);
        const RiE = Rinv(n, e);
        const RiD = Array.from({ length: p }, (_, c) =>
          Rinv(
            n,
            Dm.map(r => r[c])
          )
        );
        const u = RiD.map(col => dot(col, e));
        for (let c = 0; c < p; c++) {
          U[c] += u[c];
          for (let d = 0; d < p; d++)
            B[c][d] += dot(
              RiD[c],
              Dm.map(r => r[d])
            );
        }
        Ms.push(u);
        void RiE;
      }
      return { B, U, Ms };
    };
    for (it = 1; it <= (o.maxit || 100); it++) {
      let st = state();
      upd(st);
      const { B, U } = pieces(st);
      const Bi = inv(B);
      if (!Bi) return { error: "matrice singulière" };
      const dlt = matVec(Bi, U);
      beta = beta.map((b, i) => b + dlt[i]);
      if (Math.max(...dlt.map(Math.abs)) < 1e-10) {
        conv = true;
        break;
      }
    }
    const st = state();
    upd(st);
    const { B, Ms } = pieces(st);
    const Bi = inv(B);
    const Mm = zeros(p, p);
    Ms.forEach(u => {
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Mm[a][b] += u[a] * u[b];
    });
    const robust = mm(mm(Bi, Mm), Bi);
    const scale = family === "gaussian" ? phi : 1;
    /* échelle fixée à 1 pour les familles binomiale et Poisson (statsmodels) */ const naive = Bi.map(r => r.map(v => v * scale));
    return {
      beta,
      cov: robust,
      naive,
      alpha,
      phi: scale,
      phiHat: phi,
      N,
      m: G.length,
      p,
      iterations: it,
      converged: conv,
      family,
      corstr,
      sizes: G.map(r => r.length)
    };
  }

  /** Nœuds et poids de Gauss-Hermite (physiciens, poids e^{-x²}), K points. */
  function gaussHermite(K) {
    const x = new Array(K),
      w = new Array(K);
    const m = (K + 1) >> 1;
    let z = 0;
    for (let i = 0; i < m; i++) {
      if (i === 0) z = Math.sqrt(2 * K + 1) - 1.85575 * Math.pow(2 * K + 1, -0.16667);
      else if (i === 1) z -= (1.14 * Math.pow(K, 0.426)) / z;
      else if (i === 2) z = 1.86 * z - 0.86 * x[0];
      else if (i === 3) z = 1.91 * z - 0.91 * x[1];
      else z = 2 * z - x[i - 2];
      let pp = 0;
      for (let it = 0; it < 100; it++) {
        let p1 = Math.pow(Math.PI, -0.25),
          p2 = 0;
        for (let j = 1; j <= K; j++) {
          const p3 = p2;
          p2 = p1;
          p1 = z * Math.sqrt(2 / j) * p2 - Math.sqrt((j - 1) / j) * p3;
        }
        pp = Math.sqrt(2 * K) * p2;
        const z1 = z;
        z = z1 - p1 / pp;
        if (Math.abs(z - z1) <= 1e-15) break;
      }
      x[i] = z;
      x[K - 1 - i] = -z;
      w[i] = 2 / (pp * pp);
      w[K - 1 - i] = w[i];
    }
    return { x, w };
  }
  /** Modèle linéaire généralisé mixte à intercept aléatoire (binomial logit ou Poisson log), maximum de vraisemblance par quadrature de Gauss-Hermite adaptative (K points, comme lme4::glmer nAGQ = K). */
  function glmmAGQ(y, X, id, family = "binomial", o = {}) {
    const p = X[0].length,
      K = o.nAGQ || 15;
    const G = clusters(id);
    const gh = gaussHermite(K);
    const off = o.offset || null;
    const bin = family === "binomial";
    const lwx = gh.x.map((xk, q) => Math.log(gh.w[q]) + xk * xk);
    const cst = -0.5 * Math.log(2 * Math.PI);
    /* constantes par grappe (Poisson : Σ log y!) ; tableaux réutilisés : pas d'allocation dans la boucle */
    const lgc = G.map(rows => (bin ? 0 : rows.reduce((a, i) => a + lgamma(y[i] + 1), 0)));
    const nmax = Math.max(...G.map(r => r.length));
    const eta = new Float64Array(nmax);
    const terms = new Float64Array(K);
    let modes = new Float64Array(G.length);
    const loglik = par => {
      const s = Math.exp(par[p]);
      let L = 0;
      for (let g = 0; g < G.length; g++) {
        const rows = G[g],
          n = rows.length;
        for (let k = 0; k < n; k++) {
          const i = rows[k],
            x = X[i];
          let e = off ? off[i] : 0;
          for (let a = 0; a < p; a++) e += x[a] * par[a];
          eta[k] = e;
        }
        // mode de h(u) = Σ log f(y | η + s u) − u²/2 (Newton, départ au mode précédent)
        let u = modes[g],
          g2 = -1;
        for (let it = 0; it < 50; it++) {
          let g1 = -u;
          g2 = -1;
          for (let k = 0; k < n; k++) {
            const e = eta[k] + s * u;
            const m = bin ? 1 / (1 + Math.exp(-e)) : Math.exp(e);
            g1 += s * (y[rows[k]] - m);
            g2 -= s * s * (bin ? m * (1 - m) : m);
          }
          const du = g1 / g2;
          u -= du;
          if (Math.abs(du) < 1e-10) break;
        }
        g2 = -1;
        for (let k = 0; k < n; k++) {
          const e = eta[k] + s * u;
          const m = bin ? 1 / (1 + Math.exp(-e)) : Math.exp(e);
          g2 -= s * s * (bin ? m * (1 - m) : m);
        }
        const sd = 1 / Math.sqrt(-g2);
        modes[g] = u;
        let acc = -Infinity;
        for (let q = 0; q < K; q++) {
          const v = u + Math.SQRT2 * sd * gh.x[q];
          let h = (-v * v) / 2;
          for (let k = 0; k < n; k++) {
            const e = eta[k] + s * v,
              yi = y[rows[k]];
            h += bin ? (yi ? -Math.log1p(Math.exp(-e)) : -Math.log1p(Math.exp(e))) : yi * e - Math.exp(e);
          }
          const t = lwx[q] + h;
          terms[q] = t;
          if (t > acc) acc = t;
        }
        let se = 0;
        for (let q = 0; q < K; q++) se += Math.exp(terms[q] - acc);
        L += acc + Math.log(se) + Math.log(Math.SQRT2 * sd) + cst - lgc[g];
      }
      return L;
    };
    const g0 = glmFit(y, X, family, { offset: off });
    if (g0.error) return g0;
    let par = [...g0.beta, 0];
    const f = x => -loglik(x);
    // Newton amorti avec gradient et hessien numériques (différences centrées)
    /* gradient et hessien numériques ; en cours d'itérations, dérivées croisées avant (1 évaluation par paire), au point final différences centrées (4 évaluations) */
    const num2 = (x, h = 1e-4, fast = false) => {
      const n = x.length;
      const f0 = f(x);
      const gr = new Array(n),
        H = zeros(n, n);
      const fp = [],
        fm = [];
      for (let i = 0; i < n; i++) {
        const a = x.slice(),
          b = x.slice();
        a[i] += h;
        b[i] -= h;
        fp[i] = f(a);
        fm[i] = f(b);
        gr[i] = (fp[i] - fm[i]) / (2 * h);
        H[i][i] = (fp[i] - 2 * f0 + fm[i]) / (h * h);
      }
      if (fast) {
        for (let i = 0; i < n; i++)
          for (let j = 0; j < i; j++) {
            const a = x.slice();
            a[i] += h;
            a[j] += h;
            H[i][j] = H[j][i] = (f(a) - fp[i] - fp[j] + f0) / (h * h);
          }
        return { f0, gr, H };
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < i; j++) {
          const a = x.slice();
          a[i] += h;
          a[j] += h;
          const b = x.slice();
          b[i] -= h;
          b[j] -= h;
          const c = x.slice();
          c[i] += h;
          c[j] -= h;
          const d = x.slice();
          d[i] -= h;
          d[j] += h;
          H[i][j] = H[j][i] = (f(a) + f(b) - f(c) - f(d)) / (4 * h * h);
        }
      return { f0, gr, H };
    };
    let it = 0,
      conv = false,
      fcur = f(par),
      lam = 0;
    /* Newton amorti à la Levenberg-Marquardt : la vraisemblance n'est pas concave partout en log σ */
    const pgh = PGX.task(TTp("Quadrature adaptative : itération de Newton", "Adaptive quadrature: Newton iteration"), 0);
    for (it = 1; it <= 200; it++) {
      PGX.step(pgh, it);
      const { gr, H } = num2(par, 1e-4, true);
      if (Math.max(...gr.map(Math.abs)) < 1e-6) {
        conv = true;
        break;
      }
      const n = gr.length;
      const dmax = Math.max(...H.map((r, i) => Math.abs(r[i])), 1e-8);
      let moved = false;
      for (let tries = 0; tries < 60 && !moved; tries++) {
        const Hl = H.map((r, i) => r.map((v, j) => v + (i === j ? lam * Math.max(Math.abs(H[i][i]), 1e-8 * dmax) : 0)));
        const Lc = chol(Hl);
        if (Lc) {
          const Hi = inv(Hl);
          const step = matVec(Hi, gr).map(v => -v);
          const np2 = par.map((v, i) => v + step[i]);
          const nf = f(np2);
          if (nf < fcur) {
            const dec = fcur - nf;
            par = np2;
            fcur = nf;
            moved = true;
            lam = lam > 1e-6 ? lam / 4 : 0;
            if (dec < 1e-12) conv = true;
          }
        }
        if (!moved) lam = lam ? lam * 4 : 1e-3;
      }
      if (!moved || conv) {
        conv = conv || Math.max(...num2(par).gr.map(Math.abs)) < 1e-4;
        break;
      }
      void n;
    }
    PGX.note(pgh, TTp("Quadrature adaptative : erreurs-types", "Adaptive quadrature: standard errors"));
    const { H } = num2(par, 1e-4);
    PGX.done(pgh);
    const V = inv(H);
    if (!V) return { error: "hessien non inversible" };
    const s = Math.exp(par[p]);
    return {
      beta: par.slice(0, p),
      cov: V.slice(0, p).map(r => r.slice(0, p)),
      sigma: s,
      seLogSigma: Math.sqrt(V[p][p]),
      ll: -fcur,
      N: y.length,
      m: G.length,
      p,
      nAGQ: K,
      iterations: it,
      converged: conv,
      family
    };
  }

  return {
    wglm,
    ordinalLogit,
    brantTest,
    influence,
    bpTest,
    hc3,
    nelderMead,
    clusters,
    lmmREML,
    gee,
    gaussHermite,
    glmmAGQ,
    chol,
    drawBeta,
    mlogit,
    mice,
    rubin,
    powT,
    powProp,
    solveN,
    sampleSize,
    psMatch,
    wstats,
    smdW,
    robustGLM,
    glmFit,
    thetaML,
    negbin,
    coefTable,
    ols,
    digamma,
    trigamma,
    midranks,
    delongParts,
    clopper,
    roc,
    perfAt,
    rocTest,
    pAdjust,
    ptukey,
    qtukey,
    tukeyHSD,
    gamesHowell,
    dunn,
    survPairs,
    km,
    kmQuantile,
    survAt,
    atRisk,
    logrank,
    cox,
    coxZph,
    concordance,
    quad,
    inv,
    matVec,
    dot,
    zeros
  };
})();
if (typeof module !== "undefined") module.exports = M;
