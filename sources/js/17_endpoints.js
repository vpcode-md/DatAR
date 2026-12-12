// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Critères de jugement complexes : comparaison hiérarchique par paires (win ratio de Pocock, win odds, bénéfice net
   de Buyse, test de Finkelstein-Schoenfeld, variance asymptotique des statistiques U de Bebu et Lachin / Dong),
   DOOR, et constructeurs de variables composites (au moins un évènement, délai jusqu'au premier évènement,
   jours vivant et sans évènement, classement ordinal par règles, score pondéré, rang global de Felker).
   Vérifié contre une implémentation Python indépendante : voir tests/moteur/gen_endpoints.js.
   ===================================================================== */
const EP = (() => {
  const PGX = typeof PG !== "undefined" ? PG : { task: () => null, step() {}, done() {}, note() {} };
  const TTp = typeof T === "function" ? T : a => a;
  const SS = typeof S !== "undefined" ? S : require("./10_stats.js");
  const fin = Number.isFinite;
  const Z = 1.959963984540054;
  /** Composantes : { type: "tte" (t, ev), "bin" (x 0/1, bad : 1 = défavorable), "num" (x, higherBetter, margin), "ord" (x, higherBetter) }.
   *  Comparaison du sujet i au sujet j : +1 si i meilleur, −1 si i moins bon, 0 si égalité à tous les niveaux ; level = niveau décisif. */
  function compare(comps, i, j) {
    for (let L = 0; L < comps.length; L++) {
      const c = comps[L];
      let s = 0;
      if (c.type === "tte") {
        const ti = c.t[i],
          tj = c.t[j],
          ei = c.ev[i],
          ej = c.ev[j];
        if (!fin(ti) || !fin(tj) || !fin(ei) || !fin(ej)) continue;
        if (ei && ej) s = ti < tj ? -1 : ti > tj ? 1 : 0;
        else if (ei && !ej) s = ti <= tj ? -1 : 0;
        else if (!ei && ej) s = tj <= ti ? 1 : 0;
      } else if (c.type === "bin") {
        const a = c.x[i],
          b = c.x[j];
        if (!fin(a) || !fin(b)) continue;
        if (a !== b) s = (a === 1) === (c.bad !== false) ? -1 : 1;
      } else {
        const a = c.x[i],
          b = c.x[j];
        if (!fin(a) || !fin(b)) continue;
        const d = (a - b) * (c.higherBetter === false ? -1 : 1);
        const m = c.margin || 0;
        s = d > m ? 1 : d < -m ? -1 : 0;
      }
      if (s) return { s, level: L };
    }
    return { s: 0, level: -1 };
  }
  /** Version rapide (grands effectifs) : composantes en tableaux typés, résultat codé ±(niveau + 1), 0 = égalité ; sans allocation par paire. */
  function compiler(comps) {
    const K = comps.length;
    const ty = new Int8Array(K),
      A = [],
      B = [],
      sg = new Float64Array(K),
      mg = new Float64Array(K);
    const term = comps.map(c => !!c.terminal);
    comps.forEach((c, L) => {
      if (c.type === "tte") {
        ty[L] = 0;
        A.push(Float64Array.from(c.t, v => (fin(v) ? v : NaN)));
        B.push(Float64Array.from(c.ev, v => (fin(v) ? v : NaN)));
      } else if (c.type === "bin") {
        ty[L] = 1;
        A.push(Float64Array.from(c.x, v => (fin(v) ? v : NaN)));
        B.push(null);
        sg[L] = c.bad !== false ? 1 : 0;
      } else {
        ty[L] = 2;
        A.push(Float64Array.from(c.x, v => (fin(v) ? v : NaN)));
        B.push(null);
        sg[L] = c.higherBetter === false ? -1 : 1;
        mg[L] = c.margin || 0;
      }
    });
    return (i, j) => {
      for (let L = 0; L < K; L++) {
        const a = A[L][i],
          b = A[L][j];
        if (a !== a || b !== b) continue;
        let s = 0;
        if (ty[L] === 0) {
          const ei = B[L][i],
            ej = B[L][j];
          if (ei !== ei || ej !== ej) continue;
          if (ei && ej) {
            s = a < b ? -1 : a > b ? 1 : 0;
            if (!s && term[L]) return 0; /* évènement terminal : deux patients décédés ne sont départagés que par le délai */
          } else if (ei) s = a <= b ? -1 : 0;
          else if (ej) s = b <= a ? 1 : 0;
        } else if (ty[L] === 1) {
          if (a !== b) s = (a === 1) === (sg[L] === 1) ? -1 : 1;
        } else {
          const d = (a - b) * sg[L],
            m = mg[L];
          s = d > m ? 1 : d < -m ? -1 : 0;
        }
        if (s) return s * (L + 1);
      }
      return 0;
    };
  }
  /** Win ratio non apparié : traités (g = 1) contre témoins (g = 0). */
  function winRatio(comps, g, o = {}) {
    const T = [],
      C = [];
    g.forEach((v, i) => {
      if (v === 1) T.push(i);
      else if (v === 0) C.push(i);
    });
    const nt = T.length,
      nc = C.length;
    const a = new Float64Array(nt),
      b = new Float64Array(nt),
      cw = new Float64Array(nc),
      dl = new Float64Array(nc);
    const byLev = comps.map(() => ({ w: 0, l: 0 }));
    let W = 0,
      L = 0;
    const cmp = compiler(comps);
    const bw = new Float64Array(comps.length),
      bl = new Float64Array(comps.length);
    const pgh = PGX.task(
      TTp("Comparaison des paires (traités × témoins)", "Pair comparisons (treated × controls)"),
      o.fs !== false ? 2 : 1,
      false
    );
    const pga = PGX.task("", nt, false);
    for (let p = 0; p < nt; p++) {
      if ((p & 63) === 0) PGX.step(pga, p);
      const i = T[p];
      for (let q = 0; q < nc; q++) {
        const r = cmp(i, C[q]);
        if (r > 0) {
          W++;
          a[p]++;
          cw[q]++;
          bw[r - 1]++;
        } else if (r < 0) {
          L++;
          b[p]++;
          dl[q]++;
          bl[-r - 1]++;
        }
      }
    }
    PGX.done(pga);
    PGX.step(pgh, 1);
    byLev.forEach((x, l) => {
      x.w = bw[l];
      x.l = bl[l];
    });
    let fs = null;
    if (o.fs !== false) {
      // Finkelstein-Schoenfeld : sommes croisées déjà calculées, il reste les paires internes à chaque bras
      const UT = new Float64Array(nt),
        UC = new Float64Array(nc);
      for (let p = 0; p < nt; p++) UT[p] = a[p] - b[p];
      for (let q = 0; q < nc; q++) UC[q] = dl[q] - cw[q];
      PGX.note(
        pgh,
        TTp("Test de Finkelstein-Schoenfeld (paires internes à chaque bras)", "Finkelstein-Schoenfeld test (within-arm pairs)")
      );
      const pgf = PGX.task("", nt + nc, false);
      let pf0 = 0;
      for (const [I, U] of [
        [T, UT],
        [C, UC]
      ]) {
        const m = I.length;
        for (let p = 0; p < m; p++) {
          if ((p & 63) === 0) PGX.step(pgf, pf0 + p);
          const i = I[p];
          let u = 0;
          for (let q = p + 1; q < m; q++) {
            const r = cmp(i, I[q]);
            if (r) {
              const v = r > 0 ? 1 : -1;
              u += v;
              U[q] -= v;
            }
          }
          U[p] += u;
        }
        pf0 += m;
      }
      PGX.done(pgh);
      let Tst = 0,
        s2 = 0;
      for (let p = 0; p < nt; p++) {
        Tst += UT[p];
        s2 += UT[p] * UT[p];
      }
      for (let q = 0; q < nc; q++) s2 += UC[q] * UC[q];
      const NN = nt + nc;
      const z = Tst / Math.sqrt((nt * nc * s2) / (NN * (NN - 1)));
      fs = { fsT: Tst, fsZ: z, fsP: 2 * (1 - SS.pnorm(Math.abs(z))) };
    }
    const N = nt * nc,
      tw = W / N,
      tl = L / N,
      tt = 1 - tw - tl;
    for (let p = 0; p < nt; p++) {
      a[p] /= nc;
      b[p] /= nc;
    }
    for (let q = 0; q < nc; q++) {
      cw[q] /= nt;
      dl[q] /= nt;
    }
    const cv = (x, y) => {
      const n = x.length;
      let mx = 0,
        my = 0;
      for (let k = 0; k < n; k++) {
        mx += x[k] / n;
        my += y[k] / n;
      }
      let s = 0;
      for (let k = 0; k < n; k++) s += (x[k] - mx) * (y[k] - my);
      return s / (n - 1);
    };
    const sww = cv(a, a) / nt + cv(cw, cw) / nc,
      sll = cv(b, b) / nt + cv(dl, dl) / nc,
      swl = cv(a, b) / nt + cv(cw, dl) / nc;
    const wr = tw / tl,
      seLog = Math.sqrt(sww / (tw * tw) + sll / (tl * tl) - (2 * swl) / (tw * tl));
    const nb = tw - tl,
      seNb = Math.sqrt(sww + sll - 2 * swl);
    const wo = (tw + 0.5 * tt) / (tl + 0.5 * tt),
      seLogWo = (seNb * 2) / (1 - nb * nb);
    const pz = z => 2 * (1 - SS.pnorm(Math.abs(z)));
    return {
      nt,
      nc,
      W,
      L,
      ties: N - W - L,
      byLevel: byLev,
      wr,
      wrLo: wr * Math.exp(-Z * seLog),
      wrHi: wr * Math.exp(Z * seLog),
      pWr: pz(Math.log(wr) / seLog),
      seLog,
      wo,
      woLo: wo * Math.exp(-Z * seLogWo),
      woHi: wo * Math.exp(Z * seLogWo),
      nb,
      nbLo: nb - Z * seNb,
      nbHi: nb + Z * seNb,
      pNb: pz(nb / seNb),
      seNb,
      door: (1 + nb) / 2,
      doorLo: (1 + nb - Z * seNb) / 2,
      doorHi: (1 + nb + Z * seNb) / 2,
      ...(fs || {})
    };
  }
  /** Patient classable : statut du premier niveau connu ; s'il n'a pas l'évènement d'un niveau terminal, les niveaux suivants doivent être renseignés. */
  function classable(comps, i) {
    for (const c of comps) {
      if (c.type === "tte") {
        const e = c.ev[i];
        if (!fin(e)) return false;
        if (e === 1 && fin(c.t[i])) {
          if (c.terminal) return true;
          continue;
        }
        if (e === 1) return false;
        if (!fin(c.t[i])) return false;
        continue;
      }
      if (!fin(c.x[i])) return false;
    }
    return true;
  }
  /** Win ratio pondéré et stratifié (lot 3, § 2.1) : chaque paire (i traité, j témoin) de la même strate compte w_i × w_j ; masses de victoires, défaites, égalités.
      o : { weights, strata, classOnly (exclure les non classables), keepMatrix }. Renvoie aussi les strates informatives et non informatives. */
  function winRatioW(comps, g, o = {}) {
    const n = g.length;
    const w = o.weights || null;
    const st = o.strata || null;
    const cmp = compiler(comps);
    const okC = o.classOnly ? Array.from({ length: n }, (_, i) => classable(comps, i)) : null;
    const excl = { t: 0, c: 0 };
    const use = i =>
      (g[i] === 0 || g[i] === 1) &&
      (!w || (fin(w[i]) && w[i] >= 0)) &&
      (!st || (st[i] !== null && st[i] !== undefined && st[i] !== "")) &&
      (!okC || okC[i]);
    if (okC) for (let i = 0; i < n; i++) if ((g[i] === 0 || g[i] === 1) && !okC[i]) excl[g[i] ? "t" : "c"]++;
    const groups = new Map();
    for (let i = 0; i < n; i++) {
      if (!use(i)) continue;
      const k = st ? String(st[i]) : "_";
      if (!groups.has(k)) groups.set(k, { T: [], C: [] });
      groups.get(k)[g[i] ? "T" : "C"].push(i);
    }
    const byLev = comps.map(() => ({ w: 0, l: 0 }));
    let W = 0,
      L = 0,
      tot = 0,
      nW = 0,
      nL = 0,
      nTot = 0;
    const info = [],
      non = [];
    for (const [k, G] of groups) {
      if (!G.T.length || !G.C.length) {
        non.push({ s: k, nt: G.T.length, nc: G.C.length });
        continue;
      }
      info.push({ s: k, nt: G.T.length, nc: G.C.length });
      for (const i of G.T) {
        const wi = w ? w[i] : 1;
        for (const j of G.C) {
          const m = wi * (w ? w[j] : 1);
          const r = cmp(i, j);
          tot += m;
          nTot++;
          if (r > 0) {
            W += m;
            nW++;
            byLev[r - 1].w += m;
          } else if (r < 0) {
            L += m;
            nL++;
            byLev[-r - 1].l += m;
          }
        }
      }
    }
    const ties = tot - W - L;
    const nt = [...groups.values()].reduce((a, G) => a + (G.C.length ? G.T.length : 0), 0),
      nc = [...groups.values()].reduce((a, G) => a + (G.T.length ? G.C.length : 0), 0);
    return {
      W,
      L,
      ties,
      tot,
      wr: W / L,
      wo: (W + 0.5 * ties) / (L + 0.5 * ties),
      nb: (W - L) / tot,
      byLevel: byLev,
      info,
      non,
      excl,
      nt,
      nc,
      nPairs: nTot,
      nW,
      nL,
      groups
    };
  }
  /** Bootstrap du win ratio pondéré/stratifié : rééchantillonnage des patients dans chaque bras (simple) ou des strates entières avec remise
      (« en grappes » ; une strate tirée deux fois devient deux strates distinctes) ; IC percentiles sur log(WR), log(WO) et sur le bénéfice net. */
  function wrBoot(comps, g, o = {}, B = 500, seed = 20261202, onStep) {
    const base = winRatioW(comps, g, o);
    const cmp = compiler(comps);
    const w = o.weights || null;
    let s0 = seed >>> 0 || 1;
    const rnd = () => {
      s0 ^= s0 << 13;
      s0 >>>= 0;
      s0 ^= s0 >>> 17;
      s0 ^= s0 << 5;
      s0 >>>= 0;
      return s0 / 4294967296;
    };
    const Gs = [...base.groups.entries()];
    const memo = new Map();
    const pr = (i, j) => {
      const k = i * 1e6 + j;
      let r = memo.get(k);
      if (r === undefined) {
        r = cmp(i, j);
        memo.set(k, r);
      }
      return r;
    };
    const rep = strata => {
      let W = 0,
        L = 0,
        tot = 0;
      for (const G of strata) {
        if (!G.T.length || !G.C.length) continue;
        for (const i of G.T) {
          const wi = w ? w[i] : 1;
          for (const j of G.C) {
            const m = wi * (w ? w[j] : 1);
            const r = pr(i, j);
            tot += m;
            if (r > 0) W += m;
            else if (r < 0) L += m;
          }
        }
      }
      return { W, L, tot };
    };
    const draw = a => Array.from({ length: a.length }, () => a[Math.floor(rnd() * a.length)]);
    const out = { lwr: [], lwo: [], nb: [] };
    for (let b = 0; b < B; b++) {
      if (onStep && (b & 15) === 0) onStep(b / B);
      const strata = o.cluster ? draw(Gs).map(([, G]) => G) : Gs.map(([, G]) => ({ T: draw(G.T), C: draw(G.C) }));
      const r = rep(strata);
      const t = r.tot - r.W - r.L;
      if (r.W > 0 && r.L > 0) {
        out.lwr.push(Math.log(r.W / r.L));
        out.lwo.push(Math.log((r.W + 0.5 * t) / (r.L + 0.5 * t)));
        out.nb.push((r.W - r.L) / r.tot);
      }
    }
    const q = (a, p) => {
      const v = a.slice().sort((x, y) => x - y);
      return v.length ? SS.quantile(v, p) : NaN;
    };
    const sd = a => {
      const m = a.reduce((x, y) => x + y, 0) / a.length;
      return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1));
    };
    const pFrom = (est, se) => 2 * (1 - SS.pnorm(Math.abs(est / se)));
    const seL = sd(out.lwr),
      seO = sd(out.lwo),
      seN = sd(out.nb);
    return {
      ...base,
      B,
      seed,
      nOk: out.lwr.length,
      cluster: !!o.cluster,
      wrLo: Math.exp(q(out.lwr, 0.025)),
      wrHi: Math.exp(q(out.lwr, 0.975)),
      woLo: Math.exp(q(out.lwo, 0.025)),
      woHi: Math.exp(q(out.lwo, 0.975)),
      nbLo: q(out.nb, 0.025),
      nbHi: q(out.nb, 0.975),
      seLog: seL,
      seLogWo: seO,
      seNb: seN,
      pWr: pFrom(Math.log(base.wr), seL),
      pWo: pFrom(Math.log(base.wo), seO),
      pNb: pFrom(base.nb, seN),
      boot: out
    };
  }
  /** Test de Finkelstein-Schoenfeld : U_i = Σ_k score(i, k) sur tous les autres sujets ; T = Σ_{traités} U_i ; Var = n_t n_c Σ U_i² / (N (N − 1)). */
  function fsTest(comps, g) {
    const I = g.map((v, i) => (v === 0 || v === 1 ? i : -1)).filter(i => i >= 0);
    const N = I.length;
    const U = new Float64Array(N);
    const cmp = compiler(comps);
    for (let p = 0; p < N; p++) {
      const i = I[p];
      let u = 0;
      for (let q = p + 1; q < N; q++) {
        const r = cmp(i, I[q]);
        if (r) {
          const v = r > 0 ? 1 : -1;
          u += v;
          U[q] -= v;
        }
      }
      U[p] += u;
    }
    let Tst = 0,
      s2 = 0,
      nt = 0;
    for (let p = 0; p < N; p++) {
      s2 += U[p] * U[p];
      if (g[I[p]] === 1) {
        Tst += U[p];
        nt++;
      }
    }
    const nc = N - nt;
    const v = (nt * nc * s2) / (N * (N - 1));
    const z = Tst / Math.sqrt(v);
    return { fsT: Tst, fsZ: z, fsP: 2 * (1 - SS.pnorm(Math.abs(z))) };
  }

  /* ---------------- constructeurs de variables composites ---------------- */
  /** Au moins un évènement : 1 si une composante vaut 1 ; 0 si toutes valent 0 ; manquant sinon. */
  function anyEvent(xs) {
    const n = xs[0].length;
    return Array.from({ length: n }, (_, i) => {
      let miss = false;
      for (const x of xs) {
        if (x[i] === 1) return 1;
        if (!fin(x[i])) miss = true;
      }
      return miss ? NaN : 0;
    });
  }
  /** Délai jusqu'au premier évènement : composantes { t (délai de l'évènement, NaN si absent), ev (0/1) } + suivi (délai de censure). */
  function firstEvent(comps, follow) {
    const n = follow.length;
    const t = new Array(n),
      ev = new Array(n);
    for (let i = 0; i < n; i++) {
      let best = Infinity;
      let miss = !fin(follow[i]);
      for (const c of comps) {
        if (c.ev[i] === 1) {
          if (fin(c.t[i])) best = Math.min(best, c.t[i]);
          else miss = true;
        } else if (!fin(c.ev[i])) miss = true;
      }
      if (best < Infinity && (!fin(follow[i]) || best <= follow[i])) {
        t[i] = best;
        ev[i] = 1;
      } else if (miss) {
        t[i] = NaN;
        ev[i] = NaN;
      } else {
        t[i] = follow[i];
        ev[i] = 0;
      }
    }
    return { t, ev };
  }
  /** Jours vivant et sans X sur un horizon H (ventilator-free days, DAOH) : décès avant H → valeur « décès » (0 ou −1) ; sinon H − jours avec X (borné à [0, H]). */
  function freeDays(death, daysWith, H, o = {}) {
    const dv = o.deathValue ?? 0;
    return death.map((d, i) => {
      if (d === 1 && (!o.deathDay || !fin(o.deathDay[i]) || o.deathDay[i] <= H)) return dv;
      if (!fin(d) || !fin(daysWith[i])) return NaN;
      return Math.max(0, Math.min(H, H - daysWith[i]));
    });
  }
  /** Classement ordinal par règles (DOOR) : rules = [{ label, test(i) }] du pire au meilleur ; dernier rang = « aucune des conditions ». */
  function ordinal(n, rules, bestLabel) {
    return Array.from({ length: n }, (_, i) => {
      for (let k = 0; k < rules.length; k++) {
        const r = rules[k].test(i);
        if (r === null) return null;
        if (r) return k + 1;
      }
      return rules.length + 1;
    });
  }
  /** Score pondéré : Σ w_k x_k (manquant si une composante manque). */
  function weighted(xs, w) {
    return xs[0].map((_, i) => {
      let s = 0;
      for (let k = 0; k < xs.length; k++) {
        if (!fin(xs[k][i])) return NaN;
        s += w[k] * xs[k][i];
      }
      return s;
    });
  }
  /** Rang global (Felker et Maisel) : rang moyen de chaque sujet, obtenu en comptant ses victoires et égalités contre tous les autres (1 = pire). */
  function globalRank(comps, n) {
    const sc = new Float64Array(n);
    const cmp = compiler(comps);
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const r = Math.sign(cmp(i, j));
        sc[i] += r;
        sc[j] -= r;
      }
    // rang moyen = 1 + (nombre de sujets battus) + ½ (égalités) ; à partir de U_i = victoires − défaites et du nombre de comparaisons (n − 1)
    return Array.from(sc, u => (n + 1) / 2 + u / 2);
  }
  return {
    compare,
    winRatio,
    winRatioW,
    wrBoot,
    classable,
    compiler,
    fsTest,
    anyEvent,
    firstEvent,
    freeDays,
    ordinal,
    weighted,
    globalRank
  };
})();
if (typeof module !== "undefined") module.exports = EP;
