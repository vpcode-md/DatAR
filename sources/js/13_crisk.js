// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Risques concurrents et modèle de Cox général (lot 3, § 2.6)
   - coxW : Cox pondéré, stratifié, données (début, fin], ex æquo d'Efron ou de Breslow, erreurs robustes (sandwich, grappes).
     Référence : R survival::coxph (mêmes conventions de poids, de résidus du score et de variance robuste).
   - ajCIF : incidence cumulée d'Aalen-Johansen (pondérée), erreur-type par jackknife infinitésimal (comme survfit multi-états).
   - grayTest : test de Gray (1988) à K échantillons, ρ = 0, stratifiable (comme cmprsk::cuminc).
   - fgExpand / fineGray : modèle de Fine et Gray par pondération par l'inverse de la probabilité de censure
     (comme survival::finegray suivi de coxph, ex æquo de Breslow, erreurs robustes par sujet).
   ===================================================================== */
(function (M) {
  const isNum = x => typeof x === "number" && isFinite(x);
  const zeros = (a, b) => (b === undefined ? new Array(a).fill(0) : Array.from({ length: a }, () => new Array(b).fill(0)));
  const ub = (arr, v) => {
    let lo = 0,
      hi = arr.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (arr[m] <= v) lo = m + 1;
      else hi = m;
    }
    return lo;
  }; /* nb d'éléments ≤ v */

  /* ---------- Cox général ---------- */
  function coxW(o) {
    const stop = o.stop,
      ev = o.event,
      X = o.X,
      n0 = stop.length;
    const efron = (o.ties || "efron") !== "breslow";
    const p = X.length && X[0] ? X[0].length : 0;
    const rows = [];
    for (let i = 0; i < n0; i++) {
      const a = o.start ? o.start[i] : -Infinity,
        b = stop[i],
        d = ev[i],
        w = o.w ? o.w[i] : 1,
        x = X[i];
      if (
        !isNum(b) ||
        !(d === 0 || d === 1) ||
        !(a === -Infinity || isNum(a)) ||
        !(a < b) ||
        !x ||
        !x.every(isNum) ||
        !isNum(w) ||
        !(w > 0)
      )
        continue;
      if (o.strata && (o.strata[i] === null || o.strata[i] === undefined || o.strata[i] === "")) continue;
      rows.push({ i, a, b, d, w, x, s: o.strata ? String(o.strata[i]) : "", c: o.cluster ? String(o.cluster[i]) : String(i) });
    }
    const n = rows.length;
    const events = rows.filter(r => r.d).length;
    if (!n || !events) return { n, events, error: !events ? "aucun évènement" : "aucune observation" };
    if (!p) return { n, events, error: "aucune variable" };
    const mu = zeros(p);
    rows.forEach(r => r.x.forEach((v, j) => (mu[j] += v / n)));
    rows.forEach(r => {
      r.xc = r.x.map((v, j) => v - mu[j]);
    });
    const SG = new Map();
    rows.forEach(r => {
      if (!SG.has(r.s)) SG.set(r.s, { rows: [] });
      SG.get(r.s).rows.push(r);
    });
    SG.forEach(g => {
      g.times = [...new Set(g.rows.filter(r => r.d).map(r => r.b))].sort((u, v) => u - v);
      g.byStop = [...g.rows].sort((u, v) => v.b - u.b);
      g.byStart = [...g.rows].sort((u, v) => v.a - u.a);
      g.deaths = new Map();
      g.rows.forEach(r => {
        if (r.d) {
          if (!g.deaths.has(r.b)) g.deaths.set(r.b, []);
          g.deaths.get(r.b).push(r);
        }
      });
    });
    const evalAt = (beta, keep) => {
      let ll = 0;
      const U = zeros(p),
        I = zeros(p, p);
      rows.forEach(r => {
        let e = 0;
        for (let j = 0; j < p; j++) e += beta[j] * r.xc[j];
        r.eta = e;
        r.r = Math.exp(e);
        r.wr = r.w * r.r;
      });
      SG.forEach(g => {
        const nt = g.times.length;
        if (keep) {
          g.hz = zeros(nt);
          g.hzd = zeros(nt);
          g.xh = zeros(nt, p);
          g.xhd = zeros(nt, p);
          g.xbd = zeros(nt, p);
        }
        let S0 = 0;
        const S1 = zeros(p),
          S2 = zeros(p, p);
        let ia = 0,
          ir = 0;
        const nr = g.rows.length;
        const upd = (r, sg) => {
          const e = sg * r.wr;
          S0 += e;
          for (let j = 0; j < p; j++) {
            S1[j] += e * r.xc[j];
            for (let k = 0; k <= j; k++) S2[j][k] += e * r.xc[j] * r.xc[k];
          }
        };
        for (let k = nt - 1; k >= 0; k--) {
          const t = g.times[k];
          while (ia < nr && g.byStop[ia].b >= t) upd(g.byStop[ia++], 1);
          while (ir < nr && g.byStart[ir].a >= t) upd(g.byStart[ir++], -1);
          const D = g.deaths.get(t);
          const nd = D.length;
          let dwt = 0,
            D0 = 0;
          const D1 = zeros(p),
            D2 = zeros(p, p);
          D.forEach(r => {
            dwt += r.w;
            ll += r.w * r.eta;
            D0 += r.wr;
            for (let j = 0; j < p; j++) {
              U[j] += r.w * r.xc[j];
              D1[j] += r.wr * r.xc[j];
              for (let q = 0; q <= j; q++) D2[j][q] += r.wr * r.xc[j] * r.xc[q];
            }
          });
          const K = efron && nd > 1 ? nd : 1;
          const mw = dwt / K;
          for (let q = 0; q < K; q++) {
            const f = efron && nd > 1 ? q / nd : 0;
            const d2 = S0 - f * D0;
            if (!(d2 > 0)) continue;
            ll -= mw * Math.log(d2);
            const s1 = S1.map((v, j) => (v - f * D1[j]) / d2);
            for (let j = 0; j < p; j++) {
              U[j] -= mw * s1[j];
              for (let l = 0; l <= j; l++) I[j][l] += mw * ((S2[j][l] - f * D2[j][l]) / d2 - s1[j] * s1[l]);
            }
            if (keep) {
              g.hz[k] += mw / d2;
              g.hzd[k] += ((1 - f) * mw) / d2;
              for (let j = 0; j < p; j++) {
                g.xh[k][j] += (mw * s1[j]) / d2;
                g.xhd[k][j] += ((1 - f) * mw * s1[j]) / d2;
                g.xbd[k][j] += s1[j] / K;
              }
            }
          }
        }
      });
      for (let j = 0; j < p; j++) for (let l = 0; l < j; l++) I[l][j] = I[j][l];
      return { ll, U, I };
    };
    let beta = zeros(p);
    let cur = evalAt(beta);
    const ll0 = cur.ll;
    let conv = false,
      it = 0;
    for (; it < 60; it++) {
      let Vi;
      try {
        Vi = M.inv(cur.I);
      } catch (e) {
        Vi = null;
      }
      if (!Vi || !Vi.every(r => r.every(isNum))) break;
      const step = M.matVec(Vi, cur.U);
      let lam = 1,
        nb,
        nx;
      for (let h = 0; h < 30; h++) {
        nb = beta.map((b, j) => b + lam * step[j]);
        nx = evalAt(nb);
        if (isNum(nx.ll) && nx.ll >= cur.ll - 1e-12 * Math.abs(cur.ll)) break;
        lam /= 2;
      }
      const dll = Math.abs(nx.ll - cur.ll);
      const ds = Math.max(...step.map(s => Math.abs(s * lam)));
      beta = nb;
      cur = nx;
      if (dll < 1e-12 * (Math.abs(cur.ll) + 1) && ds < 1e-10) {
        conv = true;
        break;
      }
    }
    cur = evalAt(beta, true);
    let Vm;
    try {
      Vm = M.inv(cur.I);
    } catch (e) {
      Vm = null;
    }
    if (!Vm || !Vm.every(r => r.every(isNum)))
      return { n, events, error: "information singulière (variable constante ou séparation)", beta };
    /* résidus du score (par ligne), puis dfbeta pondérés, cumulés par grappe */
    const cl = new Map();
    SG.forEach(g => {
      const nt = g.times.length;
      const CH = zeros(nt + 1),
        CX = zeros(nt + 1, p);
      for (let k = 0; k < nt; k++) {
        CH[k + 1] = CH[k] + g.hz[k];
        for (let j = 0; j < p; j++) CX[k + 1][j] = CX[k][j] + g.xh[k][j];
      }
      g.rows.forEach(r => {
        const kb = ub(g.times, r.b),
          ka = r.a === -Infinity ? 0 : ub(g.times, r.a);
        let sh = CH[kb] - CH[ka];
        const sx = CX[kb].map((v, j) => v - CX[ka][j]);
        const U = zeros(p);
        if (r.d) {
          const k = kb - 1;
          sh += g.hzd[k] - g.hz[k];
          for (let j = 0; j < p; j++) {
            sx[j] += g.xhd[k][j] - g.xh[k][j];
            U[j] = r.xc[j] - g.xbd[k][j];
          }
        }
        for (let j = 0; j < p; j++) U[j] -= r.r * (r.xc[j] * sh - sx[j]);
        const db = M.matVec(Vm, U).map(v => v * r.w);
        if (!cl.has(r.c)) cl.set(r.c, zeros(p));
        const acc = cl.get(r.c);
        db.forEach((v, j) => (acc[j] += v));
      });
    });
    const Vr = zeros(p, p);
    cl.forEach(dv => {
      for (let j = 0; j < p; j++) for (let l = 0; l < p; l++) Vr[j][l] += dv[j] * dv[l];
    });
    const robust = o.robust || !!o.cluster;
    const V = robust ? Vr : Vm;
    const se = V.map((r, j) => Math.sqrt(r[j])),
      seModel = Vm.map((r, j) => Math.sqrt(r[j])),
      seRobust = Vr.map((r, j) => Math.sqrt(r[j]));
    const z = S.qnorm ? S.qnorm(0.975) : 1.959963984540054;
    const coefs = beta.map((b, j) => {
      const zz = b / se[j];
      return {
        name: o.names ? o.names[j] : "x" + j,
        beta: b,
        se: se[j],
        z: zz,
        p: 2 * (1 - S.pnorm(Math.abs(zz))),
        hr: Math.exp(b),
        ciLo: Math.exp(b - z * se[j]),
        ciHi: Math.exp(b + z * se[j])
      };
    });
    const LR = 2 * (cur.ll - ll0);
    return {
      beta,
      V,
      Vmodel: Vm,
      Vrobust: Vr,
      se,
      seModel,
      seRobust,
      robust,
      coefs,
      ll: cur.ll,
      ll0,
      LR,
      pLR: 1 - S.pchisq(LR, p),
      n,
      events,
      nStrata: SG.size,
      G: cl.size,
      converged: conv,
      iterations: it,
      ties: efron ? "efron" : "breslow"
    };
  }

  /* ---------- Incidence cumulée d'Aalen-Johansen ---------- */
  /* status : code de cause (nombre ou texte) ; censure = cens (défaut 0). Renvoie, pour chaque cause, la courbe et son erreur-type (jackknife infinitésimal). */
  function ajCIF(time, status, o = {}) {
    const cens = o.cens ?? 0;
    const idx = [];
    for (let i = 0; i < time.length; i++) {
      const w = o.w ? o.w[i] : 1;
      if (isNum(time[i]) && time[i] >= 0 && status[i] !== null && status[i] !== undefined && status[i] !== "" && isNum(w) && w > 0)
        idx.push(i);
    }
    const causes = o.causes || [...new Set(idx.map(i => status[i]).filter(s => String(s) !== String(cens)))].sort();
    const W = i => (o.w ? o.w[i] : 1);
    const ck = i => {
      if (String(status[i]) === String(cens)) return -1;
      const k = causes.findIndex(c => String(c) === String(status[i]));
      return k >= 0 ? k : -2;
    };
    const ok = idx.filter(i => ck(i) !== -2);
    const T = [...new Set(ok.map(i => time[i]))].sort((a, b) => a - b);
    const m = T.length,
      K = causes.length;
    const Y = zeros(m),
      dN = zeros(m, K); /* risque : Y(t) = Σ w (T_i ≥ t) */
    const cntAt = zeros(m);
    ok.forEach(i => {
      const k = ub(T, time[i]) - 1;
      cntAt[k] += W(i);
      const c = ck(i);
      if (c >= 0) dN[k][c] += W(i);
    });
    let acc = 0;
    for (let k = m - 1; k >= 0; k--) {
      acc += cntAt[k];
      Y[k] = acc;
    }
    const h = zeros(m),
      Sm = zeros(m),
      Sv = zeros(m),
      F = zeros(m, K);
    let s = 1;
    const Fc = zeros(K);
    for (let k = 0; k < m; k++) {
      const tot = dN[k].reduce((a, b) => a + b, 0);
      h[k] = Y[k] > 0 ? tot / Y[k] : 0;
      Sm[k] = s;
      for (let c = 0; c < K; c++) Fc[c] += Y[k] > 0 ? (s * dN[k][c]) / Y[k] : 0;
      s *= 1 - h[k];
      Sv[k] = s;
      F[k] = Fc.slice();
    }
    /* jackknife infinitésimal : D_i(t) = ∂F(t)/∂w_i (formules fermées à partir de sommes cumulées) */
    const a = h.map((hh, k) => (hh < 1 && Y[k] > 0 ? 1 / (Y[k] * (1 - hh)) : 0)),
      b = h.map((hh, k) => (hh < 1 && Y[k] > 0 ? hh / (Y[k] * (1 - hh)) : 0));
    const B = zeros(m + 1),
      BF = zeros(m + 1, K),
      C = zeros(m + 1, K);
    for (let k = 0; k < m; k++) {
      B[k + 1] = B[k] + b[k];
      for (let c = 0; c < K; c++) {
        BF[k + 1][c] = BF[k][c] + b[k] * F[k][c];
        C[k + 1][c] = C[k][c] + (Y[k] > 0 ? (Sm[k] * dN[k][c]) / (Y[k] * Y[k]) : 0);
      }
    }
    const infl = kt => {
      /* influence de chaque observation à l'instant T[kt], pour chaque cause */
      return ok.map(i => {
        const ki = ub(T, time[i]) - 1;
        const mm = Math.min(kt, ki);
        const c0 = ck(i);
        return causes.map((_, c) => {
          let d = F[kt][c] * B[mm + 1] - BF[mm + 1][c] - C[mm + 1][c];
          if (ki <= kt) {
            if (c0 >= 0) d -= a[ki] * (F[kt][c] - F[ki][c]);
            if (c0 === c && Y[ki] > 0) d += Sm[ki] / Y[ki];
          }
          return d;
        });
      });
    };
    const seAt = kt => {
      const D = infl(kt);
      const cl = new Map();
      ok.forEach((i, r) => {
        const key = o.cluster ? String(o.cluster[i]) : String(i);
        if (!cl.has(key)) cl.set(key, zeros(K));
        const v = cl.get(key);
        D[r].forEach((d, c) => (v[c] += W(i) * d));
      });
      const out = zeros(K);
      cl.forEach(v => v.forEach((d, c) => (out[c] += d * d)));
      return out.map(Math.sqrt);
    };
    const at = t => {
      const k = ub(T, t) - 1;
      if (k < 0) return { t, F: zeros(K), se: zeros(K), nrisk: Y[0] || 0 };
      return { t, F: F[k].slice(), se: o.noSE ? null : seAt(k), nrisk: k + 1 < m ? Y[k + 1] : 0 };
    };
    const curve = withSE => {
      const pts = [];
      for (let k = 0; k < m; k++) if (dN[k].some(v => v > 0)) pts.push({ t: T[k], F: F[k].slice(), se: withSE ? seAt(k) : null });
      return pts;
    };
    return {
      causes,
      n: ok.length,
      nw: ok.reduce((s2, i) => s2 + W(i), 0),
      events: causes.map((_, c) => ok.filter(i => ck(i) === c).length),
      times: T,
      F,
      S: Sv,
      Y,
      at,
      curve
    };
  }

  /* ---------- Test de Gray (1988), ρ = 0, à K échantillons, stratifiable ---------- */
  /* m_i : 1 = cause d'intérêt, 2 = autre cause, 0 = censure ; g_i : 0..K−1. Statistique χ² à K − 1 ddl. */
  function grayTest(time, mstat, group, strata) {
    const lv = [
      ...new Set(
        group.filter((g, i) => g !== null && g !== undefined && isNum(time[i]) && (mstat[i] === 0 || mstat[i] === 1 || mstat[i] === 2))
      )
    ];
    const ng = lv.length;
    if (ng < 2) return { error: "moins de deux groupes" };
    const ng1 = ng - 1;
    const s = zeros(ng1),
      v = zeros(ng1, ng1);
    const keys = new Map();
    time.forEach((t, i) => {
      if (!isNum(t) || !(mstat[i] === 0 || mstat[i] === 1 || mstat[i] === 2) || group[i] === null || group[i] === undefined) return;
      const st = strata ? strata[i] : "_";
      if (st === null || st === undefined || st === "") return;
      const key = String(st);
      if (!keys.has(key)) keys.set(key, []);
      keys.get(key).push(i);
    });
    keys.forEach(ids => {
      ids.sort((a, b) => time[a] - time[b]);
      const n = ids.length;
      const ig = ids.map(i => lv.indexOf(group[i])),
        y = ids.map(i => time[i]),
        m = ids.map(i => mstat[i]);
      const rs = zeros(ng);
      ig.forEach(g => rs[g]++);
      const f1m = zeros(ng),
        f1 = zeros(ng),
        skmm = new Array(ng).fill(1),
        skm = new Array(ng).fill(1),
        v3 = zeros(ng),
        v2 = zeros(ng1, ng),
        c = zeros(ng, ng),
        A = zeros(ng, ng);
      let fm = 0,
        f = 0;
      const vs = zeros(ng1, ng1);
      let l = 0;
      while (l < n) {
        let u = l;
        while (u + 1 < n && y[u + 1] === y[l]) u++;
        const d = [zeros(ng), zeros(ng), zeros(ng)];
        for (let i = l; i <= u; i++) d[m[i]][ig[i]]++;
        const nd1 = d[1].reduce((a, b) => a + b, 0),
          nd2 = d[2].reduce((a, b) => a + b, 0);
        if (nd1 || nd2) {
          let tr = 0,
            tq = 0;
          for (let k = 0; k < ng; k++) {
            if (rs[k] <= 0) continue;
            skm[k] = (skmm[k] * (rs[k] - d[1][k] - d[2][k])) / rs[k];
            f1[k] = f1m[k] + (skmm[k] * d[1][k]) / rs[k];
            tr += rs[k] / skmm[k];
            tq += (rs[k] * (1 - f1m[k])) / skmm[k];
          }
          f = tr > 0 ? fm + nd1 / tr : fm;
          const fb = 1; /* ρ = 0 */
          for (let i = 0; i < ng; i++) for (let j = 0; j < ng; j++) A[i][j] = 0;
          for (let i = 0; i < ng; i++) {
            if (rs[i] <= 0) continue;
            const t1 = rs[i] / skmm[i];
            A[i][i] = tr > 0 ? fb * t1 * (1 - t1 / tr) : 0;
            if (A[i][i] !== 0 && 1 - fm > 0) c[i][i] += (A[i][i] * nd1) / (tr * (1 - fm));
            for (let j = i + 1; j < ng; j++) {
              if (rs[j] <= 0) continue;
              A[i][j] = tr > 0 ? (-fb * t1 * rs[j]) / (skmm[j] * tr) : 0;
              if (A[i][j] !== 0 && 1 - fm > 0) c[i][j] += (A[i][j] * nd1) / (tr * (1 - fm));
            }
          }
          for (let i = 1; i < ng; i++)
            for (let j = 0; j < i; j++) {
              A[i][j] = A[j][i];
              c[i][j] = c[j][i];
            }
          for (let i = 0; i < ng1; i++) if (rs[i] > 0 && tq > 0) s[i] += fb * (d[1][i] - (nd1 * rs[i] * (1 - f1m[i])) / (skmm[i] * tq));
          if (nd1 > 0)
            for (let k = 0; k < ng; k++) {
              if (rs[k] <= 0) continue;
              const t4 = skm[k] > 0 ? 1 - (1 - f) / skm[k] : 1;
              const t5 = nd1 > 1 && tr * skmm[k] - 1 !== 0 ? 1 - (nd1 - 1) / (tr * skmm[k] - 1) : 1;
              const t3 = tr * rs[k] > 0 ? (t5 * skmm[k] * nd1) / (tr * rs[k]) : 0;
              v3[k] += t4 * t4 * t3;
              for (let i = 0; i < ng1; i++) {
                const t1 = A[i][k] - t4 * c[i][k];
                v2[i][k] += t1 * t4 * t3;
                for (let j = 0; j <= i; j++) {
                  const t2 = A[j][k] - t4 * c[j][k];
                  vs[i][j] += t1 * t2 * t3;
                }
              }
            }
          if (nd2 > 0)
            for (let k = 0; k < ng; k++) {
              if (skm[k] <= 0 || d[2][k] <= 0) continue;
              const t4 = (1 - f) / skm[k];
              const t5 = d[2][k] > 1 && rs[k] - 1 > 0 ? 1 - (d[2][k] - 1) / (rs[k] - 1) : 1;
              const t3 = (t5 * skmm[k] * skmm[k] * d[2][k]) / (rs[k] * rs[k]);
              v3[k] += t4 * t4 * t3;
              for (let i = 0; i < ng1; i++) {
                const t1 = t4 * c[i][k];
                v2[i][k] -= t1 * t4 * t3;
                for (let j = 0; j <= i; j++) {
                  const t2 = t4 * c[j][k];
                  vs[i][j] += t1 * t2 * t3;
                }
              }
            }
        }
        if (u < n - 1) {
          for (let i = l; i <= u; i++) rs[ig[i]]--;
          if (nd1 || nd2) {
            fm = f;
            for (let k = 0; k < ng; k++) {
              f1m[k] = f1[k];
              skmm[k] = skm[k];
            }
          }
        }
        l = u + 1;
      }
      for (let i = 0; i < ng1; i++)
        for (let j = 0; j <= i; j++) {
          for (let k = 0; k < ng; k++) vs[i][j] += c[i][k] * c[j][k] * v3[k] + c[i][k] * v2[j][k] + c[j][k] * v2[i][k];
        }
      for (let i = 0; i < ng1; i++)
        for (let j = 0; j <= i; j++) {
          v[i][j] += vs[i][j];
          if (i !== j) v[j][i] += vs[i][j];
        }
    });
    let chi2;
    try {
      const Vi = M.inv(v);
      chi2 = M.dot(s, M.matVec(Vi, s));
    } catch (e) {
      chi2 = NaN;
    }
    return { chi2, df: ng1, p: isNum(chi2) ? 1 - S.pchisq(chi2, ng1) : NaN, score: s, V: v, levels: lv, nStrata: keys.size };
  }

  /* ---------- Fine et Gray : données pondérées (IPCW), comme survival::finegray ---------- */
  /* Un sujet ayant eu l'évènement concurrent reste dans l'ensemble à risque après son évènement, avec le poids G(t−)/G(T_i−),
     G = Kaplan-Meier de la censure (non pondéré, par strate ; à temps égal, les évènements précèdent la censure). */
  function fgExpand(time, mstat, o = {}) {
    const out = { row: [], start: [], stop: [], event: [], w: [] };
    const ids = [];
    for (let i = 0; i < time.length; i++) {
      if (!isNum(time[i]) || !(mstat[i] === 0 || mstat[i] === 1 || mstat[i] === 2)) continue;
      if (o.strata && (o.strata[i] === null || o.strata[i] === undefined || o.strata[i] === "")) continue;
      const w = o.w ? o.w[i] : 1;
      if (!isNum(w) || !(w > 0)) continue;
      ids.push(i);
    }
    const SG = new Map();
    ids.forEach(i => {
      const k = o.strata ? String(o.strata[i]) : "";
      if (!SG.has(k)) SG.set(k, []);
      SG.get(k).push(i);
    });
    SG.forEach(L => {
      const ct = [...new Set(L.filter(i => mstat[i] === 0).map(i => time[i]))].sort((a, b) => a - b);
      const Gc = [];
      let g = 1;
      ct.forEach(c => {
        const atr = L.filter(i => time[i] > c || (time[i] === c && mstat[i] === 0)).length;
        const dc = L.filter(i => time[i] === c && mstat[i] === 0).length;
        g *= atr > 0 ? 1 - dc / atr : 1;
        Gc.push(g);
      });
      const Gm = t => {
        const k = ub(ct, t - 1e-12 * Math.max(1, Math.abs(t))) - 1;
        return k < 0 ? 1 : Gc[k];
      }; /* G(t−) */
      const et = [...new Set(L.filter(i => mstat[i] === 1).map(i => time[i]))].sort((a, b) => a - b);
      L.forEach(i => {
        const w = o.w ? o.w[i] : 1;
        out.row.push(i);
        out.start.push(-Infinity);
        out.stop.push(time[i]);
        out.event.push(mstat[i] === 1 ? 1 : 0);
        out.w.push(w);
        if (mstat[i] !== 2) return;
        const g0 = Gm(time[i]);
        if (!(g0 > 0)) return;
        let lo = time[i],
          cur = null,
          hi = null;
        et.filter(t => t > time[i]).forEach(t => {
          const r = Gm(t) / g0;
          if (cur !== null && Math.abs(r - cur) > 1e-14) {
            out.row.push(i);
            out.start.push(lo);
            out.stop.push(hi);
            out.event.push(0);
            out.w.push(w * cur);
            lo = hi;
          }
          cur = r;
          hi = t;
        });
        if (cur !== null && cur > 0) {
          out.row.push(i);
          out.start.push(lo);
          out.stop.push(hi);
          out.event.push(0);
          out.w.push(w * cur);
        }
      });
    });
    return out;
  }
  function fineGray(time, mstat, X, o = {}) {
    const E = fgExpand(time, mstat, { w: o.w, strata: o.strata });
    const f = coxW({
      start: E.start,
      stop: E.stop,
      event: E.event,
      X: E.row.map(i => X[i]),
      w: E.w,
      strata: o.strata ? E.row.map(i => o.strata[i]) : null,
      cluster: E.row.map(i => (o.cluster ? o.cluster[i] : "id" + i)),
      ties: "breslow",
      robust: true,
      names: o.names
    });
    f.nRows = E.row.length;
    f.nSubj = new Set(E.row).size;
    return f;
  }

  Object.assign(M, { coxW, ajCIF, grayTest, fgExpand, fineGray });
})(typeof M !== "undefined" ? M : require("./12_models.js"));
if (typeof module !== "undefined" && typeof window === "undefined") module.exports = require("./12_models.js");
