// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Analyses avancées : sélection de variables, modèles prédictifs (pénalisés, Firth, forêts, boosting),
   classification non supervisée (clusters, ACP, UMAP), données manquantes (mécanisme, imputation guidée),
   analyse en sous-groupes (interaction, forest plot), critères hiérarchiques (win ratio, DOOR).
   ===================================================================== */
const SELMETH = {
  step: T("pas à pas (AIC, BIC ou p)", "stepwise (AIC, BIC or P)"),
  lasso: T("lasso (validation croisée)", "lasso (cross-validated)"),
  enet: T("elastic net (validation croisée)", "elastic net (cross-validated)"),
  rfe: T("élimination récursive (RFE, validation croisée)", "recursive feature elimination (RFE, cross-validated)")
};
const PREDMOD = {
  glm: T("régression classique (logistique ou linéaire)", "standard regression (logistic or linear)"),
  ridge: T("ridge", "ridge"),
  lasso: T("lasso", "lasso"),
  enet: T("elastic net", "elastic net"),
  firth: T("logistique de Firth (petits effectifs, séparation)", "Firth logistic (small samples, separation)"),
  rf: T("forêt aléatoire", "random forest"),
  gb: T("boosting de gradient (type XGBoost)", "gradient boosting (XGBoost-type)")
};
const CLMETH = {
  kmeans: "k-means",
  hclust: T("classification hiérarchique", "hierarchical clustering"),
  gmm: T("mélange gaussien", "Gaussian mixture"),
  pam: T("k-médoïdes (PAM, distance de Gower)", "k-medoids (PAM, Gower distance)"),
  dbscan: "DBSCAN"
};
/** Issue : binaire (évènement = modalité choisie) ou numérique. */
function outcomeOf(data, rows, v, o = {}) {
  if (vNature(data, v) === "binaire") {
    const ev = o.event || mainLevel(data, v, rows);
    return { bin: true, ev, y: rows.map(r => (isMissing(r[v]) ? NaN : +(String(r[v]) === ev))) };
  }
  return { bin: false, y: rows.map(r => num(r[v])) };
}
function termsOf(data, rows, vars) {
  return vars.map(v => ({ v, name: vLabel(data, v), dc: designCols(data, rows, v) })).filter(t => t.dc.length);
}
/** Test d'un terme seul contre le modèle nul (rapport de vraisemblance ou F). */
function termTest(y, cols, fam) {
  const n = y.length;
  const f0 = M.glmFit(
      y,
      y.map(() => [1]),
      fam
    ),
    f1 = M.glmFit(
      y,
      y.map((_, i) => [1, ...cols.map(c => c[i])]),
      fam
    );
  if (f0.error || f1.error) return NaN;
  const q = cols.length;
  if (fam === "gaussian") {
    const F = (f0.dev - f1.dev) / q / (f1.dev / (n - q - 1));
    return 1 - S.pf(F, q, n - q - 1);
  }
  return 1 - S.pchisq(Math.max(0, -2 * f0.ll + 2 * f1.ll), q);
}
const effCell = (c, ratio, d) => {
  if (!c) return "—";
  if (ratio) {
    const k = adec(c.expLo, c.expHi, 2);
    return `${fmtN(c.exp, k)} [${fmtN(c.expLo, k)} ; ${fmtN(c.expHi, k)}]`;
  }
  const k = adec(c.lo, c.hi, d);
  return `${fmtN(c.b, k)} [${fmtN(c.lo, k)} ; ${fmtN(c.hi, k)}]`;
};
const pctTxt = x => (isFinite(x) ? fmtN(100 * x, 0) + " %" : "—");
/** Lignes complètes pour l'issue et les facteurs. */
function completeRows(Y, T0) {
  return Y.y.map((_, i) => i).filter(i => isFinite(Y.y[i]) && T0.every(t => t.dc.every(c => isFinite(c.x[i]))));
}

/* ---------- 19. Sélection de variables ---------- */
function aSelect(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const meth = o.method || "step";
  const d = o.dec ?? 2;
  if (!spec.outcome || spec.vars.filter(v => v !== spec.outcome).length < 2) {
    R.error = T("Choisissez l'issue et au moins deux variables candidates.", "Choose the outcome and at least two candidate variables.");
    return R;
  }
  const Y = outcomeOf(data, rows, spec.outcome, o);
  const fam = Y.bin ? "binomial" : "gaussian";
  const T0 = termsOf(
    data,
    rows,
    spec.vars.filter(v => v !== spec.outcome)
  );
  const idx = completeRows(Y, T0);
  if (idx.length < 20 || (Y.bin && Math.min(...[0, 1].map(k => idx.filter(i => Y.y[i] === k).length)) < 5)) {
    R.error = T("Effectif insuffisant (au moins 20 observations complètes et 5 de chaque issue).", "Insufficient data.");
    return R;
  }
  const y = idx.map(i => Y.y[i]);
  const terms = T0.map(t => ({ name: t.name, v: t.v, cols: t.dc.map(c => idx.map(i => c.x[i])), names: t.dc.map(c => c.name) }));
  const ratio = Y.bin;
  const eff = ratio ? "OR" : "β";
  const bootN = num(o.boot) > 0 ? Math.round(num(o.boot)) : 0;
  const pgS = PG.task(T("Sélection de variables", "Variable selection"), bootN ? 3 : 1, false);
  const pUni = terms.map(t => termTest(y, t.cols, fam));
  const sel = new Set();
  let stab = null;
  let finalCoef = new Map();
  let pen = false;
  const ck = [];
  const refit = selTerms => {
    if (!selTerms.length) return;
    const cols = selTerms.flatMap(t => t.cols),
      nm = selTerms.flatMap(t => t.names);
    const f = M.glmFit(
      y,
      y.map((_, i) => [1, ...cols.map(c => c[i])]),
      fam
    );
    if (f.error) {
      R.warnings.push(T("Modèle final non estimable : ", "Final model not estimable: ") + f.error);
      return;
    }
    M.coefTable(f, ["(c)", ...nm], fam)
      .slice(1)
      .forEach(c => finalCoef.set(c.name, c));
  };
  if (meth === "step") {
    const so = {
      direction: o.direction || "backward",
      crit: o.crit || "aic",
      pEnter: num(o.pEnter) || 0.05,
      pRemove: num(o.pRemove) || 0.05
    };
    const s = ML.stepwise(y, terms, fam, so);
    if (s.error) {
      R.error = s.error;
      return R;
    }
    s.selected.forEach(t => sel.add(t));
    refit(s.selected.map(t => terms[t]));
    R.notes.push(
      T(
        `Sélection pas à pas ${{ backward: "descendante", forward: "ascendante", both: "mixte" }[so.direction]} au critère ${so.crit === "aic" ? "AIC" : so.crit === "bic" ? "BIC" : `de p (entrée < ${fmtN(so.pEnter, 2)}, sortie > ${fmtN(so.pRemove, 2)})`} ; étapes : ${s.steps.map(x => `${x.act === "-" ? "retrait" : "ajout"} de ${x.term}`).join(", ") || "aucune"}.`,
        `Stepwise ${so.direction} selection (${so.crit.toUpperCase()}); steps: ${s.steps.map(x => `${x.act}${x.term}`).join(", ") || "none"}.`
      )
    );
    if (num(o.boot) > 0) {
      PG.step(pgS, 1, 2);
      stab = ML.stepStability(y, terms, fam, so, Math.round(num(o.boot)), 20240101).freq;
    }
    R.tags.add("sel_step");
  } else if (meth === "lasso" || meth === "enet") {
    pen = true;
    const alpha = meth === "lasso" ? 1 : num(o.alpha) || 0.5;
    const cols = terms.flatMap(t => t.cols),
      nms = terms.flatMap(t => t.names);
    const X = y.map((_, i) => cols.map(c => c[i]));
    const cv = ML.enetCV(y, X, fam, alpha, { k: num(o.k) || (y.length > 20000 ? 5 : 10), seed: 20240101 });
    const li = (o.lrule || "1se") === "min" ? cv.iMin : cv.i1se;
    const fit = cv.path[li];
    R.lambda = fit.lambda;
    R.alpha = alpha;
    let q = 0;
    terms.forEach((t, ti) => {
      const bs = t.cols.map(() => fit.beta[q++]);
      if (bs.some(b => b !== 0)) sel.add(ti);
    });
    q = 0;
    nms.forEach((nm, j) => {
      const b = fit.beta[j];
      if (b !== 0) finalCoef.set(nm, { b, exp: Math.exp(b), pen: true });
    });
    R.notes.push(
      T(
        `${meth === "lasso" ? "Lasso" : `Elastic net (α = ${fmtN(alpha, 2)})`} ; variables standardisées ; pénalisation λ choisie par validation croisée à ${o.k || (y.length > 20000 ? 5 : 10)} plis (${(o.lrule || "1se") === "min" ? "λ minimisant la déviance" : "plus grand λ à moins d'une erreur-type du minimum (λ_1se), modèle plus parcimonieux"}) : λ = ${fmtN(fit.lambda, 4)}. Coefficients pénalisés (rétrécis vers 0), sans intervalle de confiance.`,
        `${meth}; λ by cross-validation (${o.lrule || "1se"}): ${fmtN(fit.lambda, 4)}; shrunken coefficients without CI.`
      )
    );
    if (num(o.boot) > 0) {
      const B = Math.round(num(o.boot));
      const r = S.rng(20240101);
      const cnt = new Array(terms.length).fill(0);
      PG.step(pgS, 1, 2);
      const pgB = PG.task(T("Stabilité par bootstrap : échantillon", "Bootstrap stability: sample"), B);
      for (let b = 0; b < B; b++) {
        PG.step(pgB, b);
        const bi = y.map(() => Math.floor(r() * y.length));
        const f = ML.enetPath(
          bi.map(i => y[i]),
          bi.map(i => X[i]),
          fam,
          alpha,
          [fit.lambda],
          { thresh: 1e-9 }
        )[0];
        let qq = 0;
        terms.forEach((t, ti) => {
          if (t.cols.some(() => f.beta[qq++] !== 0)) cnt[ti]++;
        });
      }
      stab = cnt.map(c => c / B);
    }
    R.tags.add("sel_" + meth);
  } else {
    const cols = terms.flatMap(t => t.cols),
      nms = terms.flatMap(t => t.names);
    const tOf = terms.flatMap((t, ti) => t.cols.map(() => ti));
    const st = ML.standardize(y.map((_, i) => cols.map(c => c[i])));
    const rf = ML.rfecv(y, st.Z, fam, { k: num(o.k) || 5, seed: 20240101 });
    if (rf.error) {
      R.error = rf.error;
      return R;
    }
    rf.selected.forEach(j => sel.add(tOf[j]));
    const keepCols = rf.selected;
    const f = M.glmFit(
      y,
      y.map((_, i) => [1, ...keepCols.map(j => cols[j][i])]),
      fam
    );
    if (!f.error)
      M.coefTable(f, ["(c)", ...keepCols.map(j => nms[j])], fam)
        .slice(1)
        .forEach(c => finalCoef.set(c.name, c));
    R.notes.push(
      T(
        `Élimination récursive : à chaque étape, la variable de plus faible |coefficient standardisé| est retirée ; le nombre de variables (${rf.nSelected}) maximise ${Y.bin ? "l'AUC" : "le R²"} moyen en validation croisée à ${o.k || 5} plis ; modèle final non pénalisé sur les variables retenues.`,
        `RFE with ${o.k || 5}-fold CV (${Y.bin ? "AUC" : "R²"}): ${rf.nSelected} variables kept.`
      )
    );
    ck.push(...rf.cvMean.map((m, q) => [String(q + 1), fmtN(m, 3), fmtN(rf.cvSd[q], 3)]));
    R.tags.add("sel_rfe");
  }
  R.cols = [
    T("Variable", "Variable"),
    T("p univarié", "Univariable P"),
    T("Retenue", "Selected"),
    `${eff} ${pen ? T("pénalisé", "penalized") : T("du modèle final", "final model")}${pen ? "" : ` [${T("IC 95 %", "95% CI")}]`}`,
    "p",
    ...(stab ? [T("Stabilité (bootstrap)", "Bootstrap stability")] : [])
  ];
  terms.forEach((t, ti) => {
    const isSel = sel.has(ti);
    const one = t.names.length === 1;
    const cellOf = nm => {
      const c = finalCoef.get(nm);
      if (!c) return ["—", "—"];
      if (c.pen) {
        const v = ratio ? c.exp : c.b;
        return [fmtN(v, ratio ? 3 : d + 1), "—"];
      }
      return [effCell(c, ratio, d), fmtP(c.p)];
    };
    const head = {
      c: [
        t.name,
        fmtP(pUni[ti]),
        isSel ? T("Oui", "Yes") : T("Non", "No"),
        ...(one ? cellOf(t.names[0]) : ["", ""]),
        ...(stab ? [pctTxt(stab[ti])] : [])
      ],
      bold: !one,
      p: pUni[ti]
    };
    R.rows.push(head);
    if (!one)
      t.names.forEach(nm => R.rows.push({ c: [nm.replace(/^.* : /, ""), "", "", ...cellOf(nm), ...(stab ? [""] : [])], indent: true }));
  });
  const nE = Y.bin ? Math.min(y.filter(v => v === 1).length, y.filter(v => v === 0).length) : y.length;
  const pAll = terms.reduce((s, t) => s + t.cols.length, 0);
  R.notes.unshift(
    T(
      `Issue : ${vLabel(data, spec.outcome)}${Y.bin ? ` = ${Y.ev} (${y.filter(v => v === 1).length} évènements)` : ""} ; ${y.length} observations complètes ; ${terms.length} variables candidates (${pAll} paramètres ; ${fmtN(nE / pAll, 1)} ${Y.bin ? "évènements" : "observations"} par paramètre).`,
      `Outcome: ${vLabel(data, spec.outcome)}; ${y.length} complete observations; ${terms.length} candidates.`
    )
  );
  if (stab)
    R.notes.push(
      T(
        `Stabilité : proportion des ${o.boot} rééchantillons bootstrap où la variable est retenue par la même procédure ; une variable retenue moins d'une fois sur deux est fragile.`,
        `Stability: share of ${o.boot} bootstrap resamples where the variable is selected.`
      )
    );
  if (meth === "step")
    R.warnings.push(
      T(
        "La sélection pas à pas surestime les effets et sous-estime les p des variables retenues : présentez-la comme exploratoire et vérifiez sa stabilité.",
        "Stepwise selection overstates effects of selected variables: treat as exploratory."
      )
    );
  if (nE / pAll < 10)
    R.warnings.push(
      T(
        `Moins de 10 ${Y.bin ? "évènements" : "observations"} par paramètre candidat : préférez le lasso, ou réduisez la liste a priori.`,
        "Fewer than 10 events per candidate parameter."
      )
    );
  if (ck.length)
    R.checks = {
      title: T("Validation croisée selon le nombre de variables", "Cross-validation by number of variables"),
      cols: [T("Variables", "Variables"), Y.bin ? "AUC" : "R²", T("Écart-type", "SD")],
      rows: ck
    };
  PG.done(pgS);
  R.n = y.length;
  R.notes.push(T("Analyse exploratoire.", "Exploratory analysis."));
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 20. Modèle prédictif ---------- */
/** Hyperparamètres des modèles algorithmiques : valeur saisie, sinon valeur par défaut raisonnable.
 *  Les analyses créées depuis le 05/12/2026 (opts.v2) ont des valeurs par défaut révisées (forêt : 500 arbres, 5 observations par feuille ;
 *  boosting : taux 0,05, sous-échantillonnage 0,8, arrêt précoce jusqu'à 500 arbres) ; les analyses plus anciennes gardent leurs valeurs d'origine. */
const numOr = (v, d) => (v === undefined || v === null || v === "" || !isFinite(num(v)) ? d : num(v));
function predDefaults(o, n, bin, p) {
  const v2 = !!o.v2;
  const big = n > 20000;
  const rf = {
    nTrees: Math.round(numOr(o.ntrees, v2 ? (big ? 200 : 500) : big ? 100 : 300)),
    mtry: Math.round(numOr(o.mtry, Math.max(1, bin ? Math.floor(Math.sqrt(p)) : Math.floor(p / 3) || 1))),
    minLeaf: Math.round(numOr(o.minLeaf, v2 ? 5 : bin ? (big ? 5 : 1) : 5)),
    maxDepth: Math.round(numOr(o.maxDepth, 0)),
    seed: Math.round(numOr(o.seed, 20240101))
  };
  const gb = {
    nTrees: Math.round(numOr(o.ntrees, v2 ? 500 : 200)),
    eta: numOr(o.eta, v2 ? 0.05 : 0.1),
    maxDepth: Math.round(numOr(o.depth, 3)),
    lambda: numOr(o.lambda, 1),
    gamma: numOr(o.gamma, 0),
    minChildWeight: numOr(o.mcw, 1),
    subsample: numOr(o.subsample, v2 ? 0.8 : 1),
    colsample: numOr(o.colsample, v2 ? 0.8 : 1),
    es: o.es ?? v2,
    seed: Math.round(numOr(o.seed, 20240101))
  };
  rf.mtry = Math.min(Math.max(1, rf.mtry), Math.max(1, p));
  rf.nTrees = Math.max(1, rf.nTrees);
  rf.minLeaf = Math.max(1, rf.minLeaf);
  gb.nTrees = Math.max(1, gb.nTrees);
  gb.maxDepth = Math.max(1, gb.maxDepth);
  gb.eta = Math.min(1, Math.max(0.001, gb.eta));
  gb.subsample = Math.min(1, Math.max(0.1, gb.subsample));
  gb.colsample = Math.min(1, Math.max(0.1, gb.colsample));
  gb.lambda = Math.max(0, gb.lambda);
  gb.gamma = Math.max(0, gb.gamma);
  return { rf, gb };
}
function aPredict(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const mod = o.model || "lasso";
  const d = o.dec ?? 2;
  if (!spec.outcome || !spec.vars.filter(v => v !== spec.outcome).length) {
    R.error = T("Choisissez l'issue et au moins un prédicteur.", "Choose the outcome and predictors.");
    return R;
  }
  const Y = outcomeOf(data, rows, spec.outcome, o);
  const fam = Y.bin ? "binomial" : "gaussian";
  if (mod === "firth" && !Y.bin) {
    R.error = T("La régression de Firth demande une issue binaire.", "Firth regression requires a binary outcome.");
    return R;
  }
  const T0 = termsOf(
    data,
    rows,
    spec.vars.filter(v => v !== spec.outcome)
  );
  const tree = mod === "rf" || mod === "gb";
  const idx = tree ? Y.y.map((_, i) => i).filter(i => isFinite(Y.y[i])) : completeRows(Y, T0);
  const y = idx.map(i => Y.y[i]);
  const cols = T0.flatMap(t => t.dc.map(c => idx.map(i => c.x[i])));
  const nms = T0.flatMap(t => t.dc.map(c => c.name));
  const X = y.map((_, i) => cols.map(c => c[i]));
  const n = y.length;
  /* centrage-réduction : indispensable aux régressions pénalisées (activé par défaut, comme glmnet) ; pour la régression classique ou de Firth, effets donnés pour 1 écart-type */
  const pen = ["ridge", "lasso", "enet"].includes(mod);
  const perSD = !pen && !tree && o.scale === true;
  const SDs = cols.map(c => {
    const v = c.filter(isFinite);
    return new Set(v).size > 2 ? S.sd(v) : 1;
  });
  const sdK = j => (perSD && SDs[j] !== 1 && isFinite(SDs[j]) ? SDs[j] : 1);
  const sdLab = j => (sdK(j) !== 1 ? ` (${T("pour 1 ET", "per 1 SD")} = ${fmtN(SDs[j], 2)})` : "");
  const sdNm = (nm, j) => (sdK(j) !== 1 ? String(nm).replace(/\s*\((par|per) [^)]*\)/, "") + sdLab(j) : nm);
  const XTRA = [];
  if (n < 30 || (Y.bin && Math.min(y.filter(v => v === 1).length, y.filter(v => v === 0).length) < 8)) {
    R.error = T("Effectif insuffisant (au moins 30 observations et 8 de chaque issue).", "Insufficient data.");
    return R;
  }
  const K = Math.round(num(o.k) || (n > 20000 ? 5 : 10));
  const fo = ML.folds(y, K, 20240101, Y.bin);
  let oof = null,
    app = null;
  const imp = [];
  const coefRows = [];
  const ratio = Y.bin;
  const eff = ratio ? "OR" : "β";
  let perfLabel = T("Validation croisée", "Cross-validation") + ` (${K} ${T("plis", "folds")})`;
  let LIN = null,
    TREE = null;
  const pgM = PG.task(T("Modèle prédictif", "Predictive model"), 10, false);
  PG.step(pgM, 0, mod === "rf" ? 4 : tree ? 6 : 7);
  if (mod === "glm" || mod === "firth") {
    const fitF = (yy, XX) => {
      if (mod === "firth") {
        const f = ML.firthFit(
          yy,
          XX.map(x => [1, ...x])
        );
        return f.error ? null : { intercept: f.beta[0], beta: f.beta.slice(1) };
      }
      return ML.linFit(yy, XX, fam);
    };
    const pgF = PG.task(T("Validation croisée : pli", "Cross-validation: fold"), K);
    oof = new Array(n).fill(NaN);
    for (let f = 0; f < K; f++) {
      PG.step(pgF, f);
      const tr = [],
        te = [];
      fo.forEach((v, i) => (v === f ? te : tr).push(i));
      const m = fitF(
        tr.map(i => y[i]),
        tr.map(i => X[i])
      );
      if (!m) continue;
      ML.predictLin(
        m,
        te.map(i => X[i]),
        fam
      ).forEach((v, q) => {
        oof[te[q]] = v;
      });
    }
    PG.step(pgM, 6, 1);
    PG.note(pgM, T("Modèle prédictif : ajustement final", "Predictive model: final fit"));
    if (mod === "firth") {
      const F = ML.firth(
        y,
        X.map(x => [1, ...x])
      );
      if (F.error) {
        R.error = F.error;
        return R;
      }
      app = ML.predictLin({ intercept: F.beta[0], beta: F.beta.slice(1) }, X, fam);
      LIN = { b0: F.beta[0], beta: F.beta.slice(1) };
      F.coefs.slice(1).forEach((c, j) => {
        const k = sdK(j);
        coefRows.push([
          sdNm(nms[j], j),
          effCell(
            { b: c.b * k, exp: Math.exp(c.b * k), lo: c.lo * k, hi: c.hi * k, expLo: Math.exp(c.lo * k), expHi: Math.exp(c.hi * k) },
            true,
            d
          ),
          fmtP(c.p)
        ]);
      });
    } else {
      const f = M.glmFit(
        y,
        X.map(x => [1, ...x]),
        fam
      );
      if (f.error) {
        R.error =
          T("Modèle non estimable : ", "Model not estimable: ") +
          f.error +
          (Y.bin ? T(" — essayez la régression de Firth.", " — try Firth regression.") : "");
        return R;
      }
      LIN = { b0: f.beta[0], beta: f.beta.slice(1) };
      app =
        f.beta &&
        X.map(x => {
          const e = f.beta[0] + M.dot(f.beta.slice(1), x);
          return Y.bin ? 1 / (1 + Math.exp(-e)) : e;
        });
      M.coefTable(f, ["(c)", ...nms], fam)
        .slice(1)
        .forEach((c, j) => {
          const k = sdK(j);
          const c2 =
            k === 1
              ? c
              : {
                  ...c,
                  b: c.b * k,
                  lo: c.lo * k,
                  hi: c.hi * k,
                  exp: Math.exp(c.b * k),
                  expLo: Math.exp(c.lo * k),
                  expHi: Math.exp(c.hi * k)
                };
          coefRows.push([sdNm(c.name, j), effCell(c2, ratio, d), fmtP(c.p)]);
        });
    }
    if (perSD)
      R.notes.push(
        T(
          "Variables continues centrées-réduites : l'effet est donné pour une augmentation d'un écart-type (indiqué entre parenthèses) ; les valeurs de p et la performance ne changent pas.",
          "Continuous predictors standardised: effects per one SD; P values and performance unchanged."
        )
      );
  } else if (mod === "ridge" || mod === "lasso" || mod === "enet") {
    const noStd = o.scale === false;
    const rep = Math.max(1, Math.min(20, Math.round(numOr(o.cvrep, 1))));
    const rule = o.lrule || "min";
    /* validation croisée de λ, répétée « rep » fois avec des plis différents : la courbe de déviance moyenne choisit λ_min et λ_1se */
    const runCV = alpha => {
      const cv = ML.enetCV(y, X, fam, alpha, { folds: fo, k: K, noStd });
      if (rep > 1) {
        const ex = [];
        for (let r2 = 1; r2 < rep; r2++) ex.push(ML.enetCV(y, X, fam, alpha, { k: K, seed: 20240101 + r2, noStd, lambdas: cv.lambda }));
        cv.cvm = cv.cvm.map((v, l) => (v + ex.reduce((s2, e) => s2 + e.cvm[l], 0)) / rep);
        cv.cvsd = cv.cvsd.map((v, l) => (v + ex.reduce((s2, e) => s2 + e.cvsd[l], 0)) / rep);
        let iM = 0;
        cv.cvm.forEach((v, l) => {
          if (v < cv.cvm[iM]) iM = l;
        });
        let i1 = iM;
        for (let l = 0; l < iM; l++)
          if (cv.cvm[l] <= cv.cvm[iM] + cv.cvsd[iM]) {
            i1 = l;
            break;
          }
        cv.iMin = iM;
        cv.i1se = i1;
        cv.oofMin = cv.oofAll[iM];
        cv.oof1se = cv.oofAll[i1];
      }
      cv.li = rule === "1se" ? cv.i1se : cv.iMin;
      return cv;
    };
    let alpha = mod === "ridge" ? 0 : mod === "lasso" ? 1 : numOr(o.alpha, 0.5);
    let cv = runCV(alpha);
    if (mod === "enet" && o.grid) {
      const G = [0, 0.25, 0.5, 0.75, 1].map(a2 => {
        const c2 = a2 === alpha ? cv : runCV(a2);
        return { a: a2, cv: c2, dev: c2.cvm[c2.li] };
      });
      const best = G.reduce((b2, g) => (g.dev < b2.dev ? g : b2), G[0]);
      alpha = best.a;
      cv = best.cv;
      XTRA.push({
        title: T("Recherche par grille : α de l'elastic net (validation croisée)", "Grid search: elastic-net α (cross-validation)"),
        cols: [
          "α",
          "λ",
          T("Déviance de validation croisée ± ET", "CV deviance ± SE"),
          T("Variables non nulles", "Non-zero variables"),
          T("Retenu", "Chosen")
        ],
        rows: G.map(g => [
          fmtN(g.a, 2),
          fmtN(g.cv.lambda[g.cv.li], 4),
          `${fmtN(g.dev, 4)} ± ${fmtN(g.cv.cvsd[g.cv.li], 4)}`,
          String(g.cv.path[g.cv.li].df),
          g === best ? "★" : ""
        ])
      });
    }
    const li = cv.li;
    const fit = cv.path[li];
    R.lambda = fit.lambda;
    R.alpha = alpha;
    R.cvCurve = { lam: cv.lambda, cvm: cv.cvm, cvsd: cv.cvsd, iMin: cv.iMin, i1se: cv.i1se, rep, K, noStd };
    oof = rule === "1se" ? cv.oof1se : cv.oofMin;
    app = ML.predictLin(fit, X, fam);
    LIN = { b0: fit.intercept, beta: fit.beta.slice() };
    fit.beta.forEach((b, j) => coefRows.push([nms[j], b === 0 ? T("0 (écartée)", "0 (dropped)") : fmtN(ratio ? Math.exp(b) : b, 3), "—"]));
    R.notes.push(
      T(
        `Choix de λ par validation croisée à ${K} plis${rep > 1 ? `, répétée ${rep} fois (déviance moyennée)` : ""} sur ${cv.lambda.length} valeurs de λ ; prédicteurs ${noStd ? "NON centrés-réduits (pénalisation sur l'échelle d'origine : une variable à grande échelle est moins pénalisée)" : "centrés et réduits avant pénalisation, coefficients ramenés à l'échelle d'origine"}.`,
        `λ chosen by ${K}-fold cross-validation${rep > 1 ? ` repeated ${rep} times` : ""}; predictors ${noStd ? "not standardised" : "standardised"}.`
      )
    );
    R.notes.push(
      T(
        `Pénalisation λ = ${fmtN(fit.lambda, 4)} (${(o.lrule || "min") === "1se" ? "λ_1se" : "λ_min"}, validation croisée) ; ${fit.df} variable(s) non nulle(s) ; coefficients pénalisés${ratio ? " exprimés en OR" : ""}, sans IC. La performance « validation croisée » utilise les mêmes plis que le choix de λ : légèrement optimiste.`,
        `λ = ${fmtN(fit.lambda, 4)}; ${fit.df} non-zero coefficients; shrunken coefficients.`
      )
    );
  } else if (mod === "rf") {
    const P2 = predDefaults(o, n, Y.bin, nms.length).rf;
    const nT = P2.nTrees;
    if (o.grid) {
      /* recherche par grille : variables tirées par nœud × observations par feuille, jugées sur l'erreur hors sac (200 arbres par essai) */
      const m0 = P2.mtry,
        p0 = nms.length;
      const MT = [...new Set([Math.max(1, Math.floor(m0 / 2)), m0, Math.min(p0, 2 * m0)])],
        ML0 = [1, 5, 10, 20];
      const G = [];
      const loss = oo => {
        let L = 0,
          k = 0;
        oo.forEach((v, i) => {
          if (!isFinite(v)) return;
          k++;
          L += Y.bin
            ? -(y[i] * Math.log(Math.min(1 - 1e-6, Math.max(1e-6, v))) + (1 - y[i]) * Math.log(1 - Math.min(1 - 1e-6, Math.max(1e-6, v))))
            : (y[i] - v) ** 2;
        });
        return k ? L / k : Infinity;
      };
      for (const mt of MT)
        for (const ml of ML0) {
          const mm = ML.rfFit(y, X, fam, {
            nTrees: Math.min(200, nT),
            mtry: mt,
            minLeaf: ml,
            maxDepth: P2.maxDepth || undefined,
            seed: P2.seed
          });
          G.push({ mt, ml, L: loss(mm.oob) });
        }
      const best = G.reduce((b2, g) => (g.L < b2.L ? g : b2), G[0]);
      P2.mtry = best.mt;
      P2.minLeaf = best.ml;
      XTRA.push({
        title: T("Recherche par grille : forêt aléatoire (erreur hors sac)", "Grid search: random forest (out-of-bag error)"),
        cols: [
          T("Variables par nœud", "mtry"),
          T("Observations par feuille", "Min leaf"),
          Y.bin ? T("Log-perte hors sac", "OOB log-loss") : T("Erreur quadratique hors sac", "OOB MSE"),
          T("Retenu", "Chosen")
        ],
        rows: G.map(g => [String(g.mt), String(g.ml), fmtN(g.L, 4), g === best ? "★" : ""])
      });
      R.notes.push(
        T(
          `Hyperparamètres choisis par recherche par grille (${G.length} combinaisons) sur l'erreur hors sac ; la performance affichée réutilise ces données : elle est légèrement optimiste.`,
          `Hyperparameters chosen by grid search (${G.length} combinations) on out-of-bag error.`
        )
      );
    }
    const m = ML.rfFit(y, X, fam, { nTrees: nT, mtry: P2.mtry, minLeaf: P2.minLeaf, maxDepth: P2.maxDepth || undefined, seed: P2.seed });
    PG.step(pgM, 4, 2);
    PG.note(pgM, T("Modèle prédictif : prédictions de la forêt pour chaque observation", "Predictive model: forest predictions"));
    oof = m.oob;
    app = ML.rfPredict(m, X);
    TREE = { kind: "rf", m };
    R.rfPar = { nTrees: nT, mtry: P2.mtry, minLeaf: P2.minLeaf, maxDepth: P2.maxDepth || null, seed: P2.seed };
    perfLabel = T("Hors sac (OOB)", "Out-of-bag");
    PG.step(pgM, 6, 2);
    const pi = ML.rfPermImportance(m, y, X);
    nms.forEach((nm, j) => imp.push({ nm, v: pi[j], g: m.importance[j] }));
    R.notes.push(
      T(
        `Forêt aléatoire : ${nT} arbres, ${P2.mtry} variable(s) tirée(s) par nœud, au moins ${P2.minLeaf} observation(s) par feuille${P2.maxDepth ? `, profondeur maximale ${P2.maxDepth}` : ""}, graine ${P2.seed}, données manquantes orientées vers la branche la plus favorable ; performance estimée sur les observations hors sac ; importance par permutation (perte d'${Y.bin ? "AUC" : "erreur quadratique"} hors sac).`,
        `Random forest: ${nT} trees; out-of-bag performance; permutation importance.`
      )
    );
  } else {
    const G2 = predDefaults(o, n, Y.bin, nms.length).gb;
    if (o.grid) {
      /* recherche par grille : profondeur × taux d'apprentissage × poids minimal par feuille, chaque essai avec arrêt précoce (au plus 300 arbres, 5 plis) */
      const G = [];
      const Kg = Math.min(K, 5);
      const fg = ML.folds(y, Kg, G2.seed, Y.bin);
      for (const dp of [2, 3, 4])
        for (const et of [0.03, 0.1])
          for (const mc of [1, 5]) {
            const cv = ML.gbCV(y, X, fam, {
              nTrees: 300,
              eta: et,
              maxDepth: dp,
              lambda: G2.lambda,
              gamma: G2.gamma,
              minChildWeight: mc,
              subsample: G2.subsample,
              colsample: G2.colsample,
              seed: G2.seed,
              folds: fg,
              k: Kg
            });
            G.push({ dp, et, mc, L: cv.curve[cv.nBest - 1], nb: cv.nBest });
          }
      const best = G.reduce((b2, g) => (g.L < b2.L ? g : b2), G[0]);
      G2.maxDepth = best.dp;
      G2.eta = best.et;
      G2.minChildWeight = best.mc;
      G2.es = true;
      XTRA.push({
        title: T(
          "Recherche par grille : boosting (validation croisée, arrêt précoce)",
          "Grid search: boosting (cross-validation, early stopping)"
        ),
        cols: [
          T("Profondeur", "Depth"),
          T("Taux d'apprentissage", "Learning rate"),
          T("Poids minimal par feuille", "Min child weight"),
          T("Arbres retenus", "Trees kept"),
          Y.bin ? T("Log-perte", "Log-loss") : T("Erreur quadratique", "MSE"),
          T("Retenu", "Chosen")
        ],
        rows: G.map(g => [String(g.dp), fmtN(g.et, 2), String(g.mc), String(g.nb), fmtN(g.L / (Y.bin ? 1 : 1), 4), g === best ? "★" : ""])
      });
      R.notes.push(
        T(
          `Hyperparamètres choisis par recherche par grille (${G.length} combinaisons, ${Kg} plis) ; la performance affichée réutilise ces données : elle est légèrement optimiste.`,
          `Hyperparameters chosen by grid search (${G.length} combinations).`
        )
      );
    }
    let go = {
      nTrees: G2.nTrees,
      eta: G2.eta,
      maxDepth: G2.maxDepth,
      lambda: G2.lambda,
      gamma: G2.gamma,
      minChildWeight: G2.minChildWeight,
      subsample: G2.subsample,
      colsample: G2.colsample,
      seed: G2.seed
    };
    if (G2.es) {
      const cv = ML.gbCV(y, X, fam, { ...go, folds: fo, k: K });
      oof = cv.oof;
      R.notes.push(
        T(
          `Nombre d'arbres choisi par validation croisée (arrêt précoce) : ${cv.nBest} sur ${go.nTrees} au plus ; la même validation sert à la performance affichée, qui est donc légèrement optimiste.`,
          `Number of trees chosen by cross-validation (early stopping): ${cv.nBest} of at most ${go.nTrees}.`
        )
      );
      go = { ...go, nTrees: cv.nBest, nMax: G2.nTrees };
    } else {
      const cv = ML.cvPredict(y, X, fam, "gb", { ...go, folds: fo, k: K });
      oof = cv.oof;
    }
    PG.step(pgM, 6, 1);
    PG.note(pgM, T("Modèle prédictif : ajustement final", "Predictive model: final fit"));
    const m = ML.gbFit(y, X, fam, go);
    app = m.fitted;
    TREE = { kind: "gb", m };
    R.gbPar = go;
    nms.forEach((nm, j) => imp.push({ nm, v: m.importance[j], g: m.importance[j] }));
    R.notes.push(
      T(
        `Boosting de gradient (algorithme d'XGBoost) : ${go.nTrees} arbres de profondeur ${go.maxDepth}, taux d'apprentissage ${fmtN(go.eta, 3)}, λ = ${fmtN(go.lambda, 2)}, γ = ${fmtN(go.gamma, 2)}, poids minimal par feuille ${fmtN(go.minChildWeight, 2)}, sous-échantillonnage des lignes ${fmtN(go.subsample, 2)} et des variables ${fmtN(go.colsample, 2)}, graine ${go.seed} ; données manquantes gérées par une direction par défaut apprise ; importance : part du gain total des coupures.`,
        `Gradient boosting (XGBoost algorithm): ${go.nTrees} trees, depth ${go.maxDepth}, learning rate ${go.eta}.`
      )
    );
  }
  /* recalibration des probabilités (issue binaire) : calibrateur ajusté en validation croisée sur les prédictions hors pli, appliqué ensuite au modèle final */
  const recal = Y.bin && ["logistic", "isotonic"].includes(o.recal) ? o.recal : null;
  if (recal) {
    const okR = oof.map((v, i) => (isFinite(v) ? i : -1)).filter(i => i >= 0);
    const before = ML.binMetrics(
      okR.map(i => y[i]),
      okR.map(i => oof[i])
    );
    const oofC = ML.recalCV(y, oof, fo, recal);
    const cal = ML.calibrator(
      okR.map(i => y[i]),
      okR.map(i => oof[i]),
      recal
    );
    const after = ML.binMetrics(
      okR.map(i => y[i]),
      okR.map(i => oofC[i])
    );
    XTRA.push({
      title: T(
        `Recalibration ${recal === "logistic" ? "logistique (Platt)" : "isotonique"} : performance validée avant et après`,
        `Recalibration (${recal}): validated performance before and after`
      ),
      cols: [T("Indicateur", "Metric"), T("Avant", "Before"), T("Après", "After")],
      rows: [
        ["AUC", fmtN(before.auc, 3), fmtN(after.auc, 3)],
        [T("Score de Brier", "Brier score"), fmtN(before.brier, 3), fmtN(after.brier, 3)],
        [T("Pente de calibration", "Calibration slope"), fmtN(before.slope, 2), fmtN(after.slope, 2)],
        [T("Calibration globale (intercept)", "Calibration-in-the-large"), fmtN(before.citl, 2), fmtN(after.citl, 2)]
      ]
    });
    oof = oofC;
    app = app.map(cal);
    R.recal = recal;
    R.notes.push(
      T(
        `Probabilités recalibrées (${recal === "logistic" ? "logistique de Platt sur le logit" : "régression isotonique"}) : calibrateur estimé en validation croisée sur les prédictions hors pli ; les explications (SHAP, score) portent sur le modèle avant recalibration.`,
        `Probabilities recalibrated (${recal}) by cross-validation.`
      )
    );
  }
  // performance
  const perf = [];
  const ok = oof.map((v, i) => (isFinite(v) ? i : -1)).filter(i => i >= 0);
  const yo = ok.map(i => y[i]),
    po = ok.map(i => oof[i]);
  if (Y.bin) {
    const A = ML.binMetrics(y, app),
      B = ML.binMetrics(yo, po);
    const rc = M.roc(po, yo, "higher");
    const ra = M.roc(app, y, "higher");
    perf.push(
      [
        T("AUC [IC 95 %]", "AUC [95% CI]"),
        `${fmtN(A.auc, 3)} [${fmtN(ra.ciLo, 3)} ; ${fmtN(ra.ciHi, 3)}]`,
        `${fmtN(B.auc, 3)} [${fmtN(rc.ciLo, 3)} ; ${fmtN(rc.ciHi, 3)}]`
      ],
      [T("Score de Brier", "Brier score"), fmtN(A.brier, 3), fmtN(B.brier, 3)],
      [T("Pente de calibration", "Calibration slope"), fmtN(A.slope, 2), fmtN(B.slope, 2)],
      [T("Calibration globale (intercept)", "Calibration-in-the-large"), fmtN(A.citl, 2), fmtN(B.citl, 2)],
      [T("Exactitude (seuil 0,5)", "Accuracy (0.5)"), pctTxt(A.accuracy), pctTxt(B.accuracy)]
    );
    R.perf = { auc: B.auc, brier: B.brier, slope: B.slope };
    if (B.slope < 0.8)
      R.warnings.push(
        T(
          `Pente de calibration ${fmtN(B.slope, 2)} < 0,8 : prédictions trop extrêmes (sur-apprentissage) ; pénalisez davantage ou réduisez le nombre de prédicteurs.`,
          "Calibration slope < 0.8: overfitting."
        )
      );
  } else {
    const A = ML.regMetrics(y, app),
      B = ML.regMetrics(yo, po);
    perf.push(
      ["R²", fmtN(A.r2, 3), fmtN(B.r2, 3)],
      [T("Racine de l'erreur quadratique moyenne", "RMSE"), fmtN(A.rmse, d), fmtN(B.rmse, d)],
      [T("Erreur absolue moyenne", "MAE"), fmtN(A.mae, d), fmtN(B.mae, d)]
    );
    R.perf = { r2: B.r2, rmse: B.rmse };
  }
  R.checks = {
    title: T("Performance du modèle", "Model performance"),
    cols: [T("Indicateur", "Metric"), T("Apparente (données d'apprentissage)", "Apparent"), perfLabel],
    rows: perf
  };
  if (imp.length) {
    imp.sort((a, b) => b.v - a.v);
    R.cols = [T("Prédicteur", "Predictor"), T("Importance", "Importance"), T("Rang", "Rank")];
    imp.forEach((x, q) => R.rows.push({ c: [x.nm, fmtN(x.v, mod === "rf" ? 4 : 3), String(q + 1)] }));
  } else {
    R.cols = [
      T("Prédicteur", "Predictor"),
      mod === "glm" || mod === "firth" ? `${eff} [${T("IC 95 %", "95% CI")}]` : `${eff} ${T("pénalisé", "penalized")}`,
      "p"
    ];
    coefRows.forEach(c => R.rows.push({ c }));
  }
  R.notes.unshift(
    T(
      `${PREDMOD[mod].replace(/^./, c => c.toUpperCase())} ; issue : ${vLabel(data, spec.outcome)}${Y.bin ? ` = ${Y.ev} (${y.filter(v => v === 1).length} évènements)` : ""} ; ${n} observations${tree ? " (données manquantes des prédicteurs gérées par les arbres)" : " complètes"} ; ${nms.length} paramètre(s).`,
      `${PREDMOD[mod]}; outcome ${vLabel(data, spec.outcome)}; ${n} observations; ${nms.length} parameters.`
    )
  );
  R.notes.push(
    T(
      "Performance apparente : sur les données ayant servi à l'ajustement (optimiste). Une validation externe reste nécessaire avant tout usage clinique.",
      "Apparent performance is optimistic; external validation is needed."
    )
  );
  // figures : importance ou coefficients, calibration
  const C = pal();
  R.plots = [];
  if (imp.length)
    R.plots.push({
      name: T("Importance des prédicteurs", "Predictor importance"),
      traces: [
        {
          type: "bar",
          orientation: "h",
          x: imp
            .slice(0, 20)
            .map(x => x.v)
            .reverse(),
          y: imp
            .slice(0, 20)
            .map(x => x.nm)
            .reverse(),
          marker: { color: C[0] }
        }
      ],
      layout: { xaxis: { title: { text: T("Importance", "Importance") } }, margin: { l: 220 } }
    });
  if (Y.bin) {
    const ord = ok.slice().sort((a, b) => oof[a] - oof[b]);
    const G = 10;
    const bx = [],
      by = [],
      lo = [],
      hi = [];
    for (let g = 0; g < G; g++) {
      const s = ord.slice(Math.floor((g * ord.length) / G), Math.floor(((g + 1) * ord.length) / G));
      if (!s.length) continue;
      const pm = S.mean(s.map(i => oof[i]));
      const k = s.filter(i => y[i] === 1).length;
      const w = S.wilson(k, s.length);
      bx.push(pm);
      by.push(k / s.length);
      lo.push(w[0]);
      hi.push(w[1]);
    }
    R.plots.push({
      name: T("Calibration (déciles de risque prédit)", "Calibration (deciles)"),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: bx,
          y: by,
          error_y: {
            type: "data",
            symmetric: false,
            array: by.map((v, i) => hi[i] - v),
            arrayminus: by.map((v, i) => v - lo[i]),
            color: C[0]
          },
          marker: { color: C[0], size: 7 },
          name: T("observé", "observed")
        },
        {
          type: "scatter",
          mode: "lines",
          x: [0, 1],
          y: [0, 1],
          line: { dash: "dot", color: "#888" },
          name: T("calibration parfaite", "perfect")
        }
      ],
      layout: {
        xaxis: { title: { text: T("Risque prédit (validation croisée)", "Predicted risk (CV)") }, range: [0, 1] },
        yaxis: { title: { text: T("Proportion observée", "Observed proportion") }, range: [0, 1] }
      }
    });
  } else
    R.plots.push({
      name: T("Observé et prédit", "Observed vs predicted"),
      traces: [{ type: "scatter", mode: "markers", x: po, y: yo, marker: { color: C[0], size: 4, opacity: 0.5 } }],
      layout: {
        xaxis: { title: { text: T("Prédit (validation croisée)", "Predicted (CV)") } },
        yaxis: { title: { text: T("Observé", "Observed") } }
      }
    });
  PG.step(pgM, tree ? 8 : 7, tree ? 2 : 3);
  PG.note(
    pgM,
    T(
      "Modèle prédictif : exploitation (SHAP, dépendance partielle, courbe de décision, score)",
      "Predictive model: SHAP, partial dependence, decision curve, score"
    )
  );
  predictTools(R, { data, rows, spec, o, Y, y, X, n, nms, T0, LIN, TREE, oof, ok, mod, K, C, idx, tree });
  PG.done(pgM);
  if (XTRA.length) R.extra = [...XTRA, ...(R.extra || [])];
  if (R.cvCurve) {
    const cc = R.cvCurve;
    const lx = cc.lam.map(v => Math.log10(v));
    R.plots.push({
      name: T("Validation croisée de λ (déviance moyenne ± ET)", "Cross-validation of λ (mean deviance ± SE)"),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: lx,
          y: cc.cvm,
          error_y: { type: "data", array: cc.cvsd, color: "#bbb" },
          marker: { color: C[0], size: 5 },
          name: T("déviance", "deviance")
        },
        {
          type: "scatter",
          mode: "lines",
          x: [lx[cc.iMin], lx[cc.iMin]],
          y: [Math.min(...cc.cvm), Math.max(...cc.cvm)],
          line: { dash: "dot", color: C[1] || "#d33" },
          name: "λ_min"
        },
        {
          type: "scatter",
          mode: "lines",
          x: [lx[cc.i1se], lx[cc.i1se]],
          y: [Math.min(...cc.cvm), Math.max(...cc.cvm)],
          line: { dash: "dash", color: C[2] || "#393" },
          name: "λ_1se"
        }
      ],
      layout: {
        xaxis: { title: { text: "log10(λ)" } },
        yaxis: { title: { text: T("Déviance de validation croisée", "Cross-validation deviance") } }
      }
    });
  }
  R.tags.add("pred_" + mod);
  R.n = n;
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/** Tableau et figures SHAP (importance moyenne, nuage par patient ; nuage limité à 3000 patients tirés au hasard). */
function shapOutputs(vals, Xs, nms, scale, C) {
  const r = S.rng(11);
  const mabs = nms.map((_, j) => vals.reduce((s2, v) => s2 + Math.abs(v[j]), 0) / vals.length);
  const order = nms.map((_, j) => j).sort((a, b) => mabs[b] - mabs[a]);
  const table = {
    title: T(`Contribution moyenne des prédicteurs (|SHAP| moyen, échelle : ${scale})`, `Mean |SHAP| (${scale})`),
    cols: [T("Prédicteur", "Predictor"), T("|SHAP| moyen", "Mean |SHAP|"), T("Rang", "Rank")],
    rows: order.map((j, q) => [nms[j], fmtN(mabs[j], 3), String(q + 1)])
  };
  const top = order.slice(0, 12),
    rev = top.slice().reverse();
  const sub = vals.length > 3000 ? Array.from({ length: 3000 }, (_, q) => Math.floor((q * vals.length) / 3000)) : vals.map((_, i) => i);
  const bar = {
    name: T("Importance SHAP (|SHAP| moyen)", "SHAP importance (mean |SHAP|)"),
    traces: [
      {
        type: "bar",
        orientation: "h",
        x: top.map(j => mabs[j]).reverse(),
        y: top.map(j => nms[j]).reverse(),
        marker: { color: C[1] || C[0] }
      }
    ],
    layout: { xaxis: { title: { text: `|SHAP| ${T("moyen", "mean")} (${scale})` } }, margin: { l: 240 } }
  };
  const swarm = {
    name: T(
      "Valeurs SHAP par patient (couleur : valeur du prédicteur, bleu = basse, rouge = haute)",
      "SHAP values per patient (colour: predictor value)"
    ),
    traces: rev.map((j, q) => {
      const xs = sub.map(i => Xs[i][j]);
      const f = xs.filter(isFinite);
      const lo = f.length ? Math.min(...f) : 0,
        hi = f.length ? Math.max(...f) : 1;
      return {
        type: "scatter",
        mode: "markers",
        x: sub.map(i => vals[i][j]),
        y: sub.map(() => q + (r() - 0.5) * 0.6),
        showlegend: false,
        hovertemplate: "SHAP %{x:.3f}<extra></extra>",
        marker: {
          size: 4,
          opacity: 0.65,
          color: xs.map(v => (isFinite(v) && hi > lo ? (v - lo) / (hi - lo) : 0.5)),
          colorscale: [
            [0, "#2166ac"],
            [0.5, "#d9d9d9"],
            [1, "#b2182b"]
          ],
          cmin: 0,
          cmax: 1,
          showscale: q === 0,
          ...(q === 0
            ? {
                colorbar: {
                  title: { text: T("valeur", "value") },
                  tickvals: [0, 1],
                  ticktext: [T("basse", "low"), T("haute", "high")],
                  len: 0.5
                }
              }
            : {})
        }
      };
    }),
    layout: {
      xaxis: { title: { text: `SHAP (${scale})` }, zeroline: true },
      yaxis: { tickvals: rev.map((_, q) => q), ticktext: rev.map(j => nms[j]) },
      margin: { l: 240 },
      height: Math.max(320, 30 * top.length + 120)
    }
  };
  return { mabs, order, table, plots: [bar, swarm] };
}
const shapNote = (kind, k, n, scale, base) =>
  T(
    `Valeurs de Shapley (SHAP) ${kind === "lin" ? "exactes du modèle linéaire, φ = β × (x − moyenne)" : kind === "gb" ? "exactes (TreeSHAP, comme xgboost)" : "exactes (TreeSHAP, comme shap.TreeExplainer)"}, ${k >= n ? `pour les ${n} patients` : `sur ${k} patients tirés au hasard parmi ${n} (« Expliquer davantage de patients » sous le résultat)`}, échelle : ${scale} ; pour chaque patient, la somme des contributions et de la valeur de base (${fmtN(base, 3)}) redonne la prédiction. Une contribution décrit le modèle, non un effet causal.`,
    `Exact Shapley values for ${k} of ${n} patients (${scale}).`
  );
/** Exploitation d'un modèle prédictif : SHAP, dépendance partielle, courbe de décision, score à points, nomogramme, calculateur, éléments TRIPOD. */
function predictTools(R, c) {
  const { data, rows, o, Y, y, X, n, nms, T0, LIN, TREE, oof, ok, mod, K, C } = c;
  const r = S.rng(7);
  R.extra = [];
  if (!LIN && !TREE) return;
  const predictFn = LIN
    ? Z =>
        Z.map(x => {
          const e = LIN.b0 + M.dot(LIN.beta, x);
          return Y.bin ? 1 / (1 + Math.exp(-e)) : e;
        })
    : TREE.kind === "rf"
      ? Z => ML.rfPredict(TREE.m, Z)
      : Z => ML.gbPredict(TREE.m, Z);
  const mu = nms.map((_, j) => {
    let s2 = 0,
      k = 0;
    for (const x of X)
      if (isFinite(x[j])) {
        s2 += x[j];
        k++;
      }
    return k ? s2 / k : 0;
  });
  const contCol = T0.flatMap(t => t.dc.map(() => vNature(data, t.v) === "continue"));
  const yLab = Y.bin ? T("Risque prédit", "Predicted risk") : T("Valeur prédite", "Predicted value");
  const scale =
    LIN || TREE.kind === "gb"
      ? Y.bin
        ? "log-odds"
        : T("unités de l'issue", "outcome units")
      : Y.bin
        ? T("probabilité", "probability")
        : T("unités de l'issue", "outcome units");
  let order = nms.map((_, j) => j);
  let SH = null;
  const pgT = PG.task("", 4, false);
  PG.step(pgT, 0);
  PG.note(pgT, T("Valeurs SHAP", "SHAP values"));
  if (o.shap !== false) {
    const nS = LIN ? n : PT.shapBudget(TREE.m, n > 20000 ? 200 : 1000, n > 20000 ? 1e8 : 3e8, n > 20000 ? 10 : 20);
    const all = X.map((_, i) => i);
    for (let i = all.length - 1; i > 0; i--) {
      const k = Math.floor(r() * (i + 1));
      [all[i], all[k]] = [all[k], all[i]];
    }
    const pick = all.slice(0, nS).sort((a, b) => a - b);
    const Xs = pick.map(i => X[i]);
    SH = LIN ? PT.shapLinear(LIN.b0, LIN.beta, Xs, mu) : PT.shapTrees(TREE.m, TREE.kind, Xs);
    const so = shapOutputs(SH.vals, Xs, nms, scale, C);
    order = so.order;
    R.extra.push(so.table);
    R.plots.push(...so.plots);
    R.notes.push(shapNote(LIN ? "lin" : TREE.kind, SH.vals.length, n, scale, SH.base));
    R.shapN = SH.vals.length;
    Object.defineProperty(R, "_shapAll", { value: { perm: all, X, scale, kind: LIN ? "lin" : TREE.kind }, enumerable: false });
    R.tags.add("pred_shap");
  }
  PG.step(pgT, 1);
  PG.note(pgT, T("Dépendance partielle", "Partial dependence"));
  if (o.pdp !== false) {
    const cj = order.filter(j => contCol[j] && new Set(X.map(x => x[j]).filter(isFinite)).size > 2).slice(0, 2);
    cj.forEach(j => {
      const P0 = PT.pdp(predictFn, X, j, { maxRows: n > 20000 ? 200 : 400 });
      if (!P0) return;
      R.plots.push({
        name: T(`Dépendance partielle : ${nms[j]}`, `Partial dependence: ${nms[j]}`),
        traces: [{ type: "scatter", mode: "lines+markers", x: P0.grid, y: P0.y, line: { color: C[0], width: 2 }, marker: { size: 5 } }],
        layout: {
          xaxis: { title: { text: nms[j].replace(/ \(par .*\)$/, "") } },
          yaxis: { title: { text: `${yLab} ${T("moyen(ne)", "(mean)")}` }, ...(Y.bin ? { tickformat: ".0%" } : {}) }
        }
      });
    });
    if (cj.length) {
      R.notes.push(
        T(
          "Dépendance partielle : prédiction moyenne du modèle quand le prédicteur prend chaque valeur de la grille, les autres restant ceux des patients.",
          "Partial dependence: mean prediction over the grid of the predictor."
        )
      );
      R.tags.add("pred_pdp");
    }
  }
  PG.step(pgT, 2);
  PG.note(pgT, T("Courbe de décision", "Decision curve"));
  if (Y.bin && o.dca !== false) {
    const yo = ok.map(i => y[i]),
      po = ok.map(i => oof[i]);
    const th = Array.from({ length: 99 }, (_, k) => (k + 1) / 100);
    const D = PT.decisionCurve(yo, po, th);
    const prev = yo.reduce((a, b) => a + b, 0) / yo.length;
    const tmax = Math.min(0.99, Math.max(0.3, Math.ceil(Math.max(...po) * 20) / 20));
    const Dv = D.filter(d => d.t <= tmax);
    R.plots.push({
      name: T(
        "Courbe de décision (bénéfice net, prédictions en validation croisée)",
        "Decision curve (net benefit, cross-validated predictions)"
      ),
      traces: [
        {
          type: "scatter",
          mode: "lines",
          x: Dv.map(d => d.t),
          y: Dv.map(d => d.nb),
          name: T("modèle", "model"),
          line: { color: C[0], width: 2.5 }
        },
        {
          type: "scatter",
          mode: "lines",
          x: Dv.map(d => d.t),
          y: Dv.map(d => d.all),
          name: T("traiter tous", "treat all"),
          line: { color: "#888", width: 1.5 }
        },
        {
          type: "scatter",
          mode: "lines",
          x: Dv.map(d => d.t),
          y: Dv.map(() => 0),
          name: T("ne traiter personne", "treat none"),
          line: { color: "#333", width: 1.5, dash: "dot" }
        }
      ],
      layout: {
        xaxis: { title: { text: T("Seuil de risque", "Risk threshold") }, tickformat: ".0%" },
        yaxis: { title: { text: T("Bénéfice net", "Net benefit") }, range: [-0.02 - prev * 0.1, prev * 1.1] }
      }
    });
    const sel = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5].filter(t => t <= tmax);
    R.extra.push({
      title: T("Bénéfice net aux seuils usuels", "Net benefit at usual thresholds"),
      cols: [
        T("Seuil", "Threshold"),
        T("Modèle", "Model"),
        T("Traiter tous", "Treat all"),
        T("Interventions inutiles évitées pour 100 patients", "Unnecessary interventions avoided per 100")
      ],
      rows: sel.map(t => {
        const d = D[Math.round(t * 100) - 1];
        return [
          fmtN(100 * t, 0) + " %",
          fmtN(d.nb, 3),
          fmtN(d.all, 3),
          fmtN(Math.max(0, ((d.nb - Math.max(d.all, 0)) * 100 * (1 - t)) / t), 1)
        ];
      })
    });
    R.notes.push(
      T(
        `Courbe de décision : bénéfice net = vrais positifs / n − faux positifs / n × seuil / (1 − seuil), avec les prédictions en validation croisée ; le modèle est utile aux seuils où sa courbe dépasse à la fois « traiter tous » et « ne traiter personne ».`,
        "Decision curve with cross-validated predictions."
      )
    );
    R.tags.add("pred_dca");
    R.dca = D;
  }
  PG.step(pgT, 3);
  PG.note(pgT, T("Score à points et nomogramme", "Points score and nomogram"));
  // score à points et nomogramme (régression, issue binaire)
  let PS = null,
    PTerms = null;
  if (Y.bin && LIN) {
    let q = 0;
    PTerms = T0.map(t => {
      const k = t.dc.length;
      const col = q;
      const bs = LIN.beta.slice(q, q + k);
      q += k;
      if (vNature(data, t.v) === "continue")
        return { name: t.name, v: t.v, type: "cont", beta: bs[0], x: X.map(x => x[col]), col, unit: vUnit(data, t.v) };
      const vi = varInfo(data, t.v);
      const lv = levels(
        vi.table,
        vi.col,
        rows.map(rr => ({ [vi.col]: rr[t.v] }))
      );
      const ref = lv.includes("Non") ? "Non" : lv[0];
      return { name: t.name, v: t.v, type: "cat", levels: [ref, ...lv.filter(l => l !== ref)], betas: [0, ...bs], col, k };
    });
    const valsOf = x =>
      PTerms.map(t =>
        t.type === "cont"
          ? x[t.col]
          : (() => {
              for (let j = 0; j < t.k; j++) if (x[t.col + j] === 1) return j + 1;
              return t.levels.length > 1 && t.k ? 0 : 0;
            })()
      );
    if (o.points !== false) {
      const fmtC = z => fmtN(z, Math.min(3, (String(z).split(".")[1] || "").length));
      PS = PT.pointsScore(LIN.b0, PTerms, { max: Math.round(num(o.ptsMax) || 20), fmt: fmtC });
      const sc = X.map(x => PS.scoreOf(valsOf(x)));
      const ra = M.roc(sc, y, "higher");
      const rm = M.roc(
        X.map(x => LIN.b0 + M.dot(LIN.beta, x)),
        y,
        "higher"
      );
      R.extra.push({
        title: T("Score à points (méthode de Sullivan)", "Points score (Sullivan method)"),
        cols: [T("Variable", "Variable"), T("Catégorie", "Category"), T("Points", "Points")],
        rows: PS.terms.flatMap(t => t.cats.map((cc, k) => [k ? "" : t.name.replace(/ \(par .*\)$/, ""), cc.lab, String(cc.pts)]))
      });
      R.extra.push({
        title: T("Risque selon le total des points", "Risk by total points"),
        cols: [T("Total des points", "Total points"), T("Risque prédit", "Predicted risk"), T("Patients", "Patients")],
        rows: PS.risk.map(rk => [String(rk.pts), fmtN(100 * rk.p, 1) + " %", String(sc.filter(v => v === rk.pts).length)])
      });
      R.notes.push(
        T(
          `Score à points : coefficients du modèle convertis en points entiers (méthode de Sullivan, Framingham) ; variables continues en classes aux quartiles arrondis, valeur de référence = classe la moins à risque ; 1 point = ${fmtN(PS.B, 3)} unité de log-odds. AUC du score ${fmtN(ra.auc, 3)} contre ${fmtN(rm.auc, 3)} pour le modèle complet (données d'apprentissage).`,
          `Points score (Sullivan): 1 point = ${fmtN(PS.B, 3)} log-odds; AUC ${fmtN(ra.auc, 3)} vs ${fmtN(rm.auc, 3)}.`
        )
      );
      R.pointsAuc = { score: ra.auc, model: rm.auc };
      R.tags.add("pred_points");
      // nomogramme
      const NT = PTerms.map(t => {
        if (t.type === "cat") return t;
        const v = t.x.filter(isFinite).sort((a, b) => a - b);
        const lo = v[Math.floor(0.01 * (v.length - 1))],
          hi = v[Math.ceil(0.99 * (v.length - 1))];
        const st = niceStep((hi - lo) / 5) || 1;
        const ticks = [];
        for (let z = Math.ceil(lo / st) * st; z <= hi + 1e-9; z += st) ticks.push(Math.round(z / st) * st);
        return { ...t, lo, hi, ticks: ticks.length >= 2 ? ticks : [lo, hi] };
      });
      const NG = PT.nomogram(LIN.b0, NT);
      const rowsN = [
        { name: T("Points", "Points"), ticks: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(v => ({ pts: v, lab: String(v) })) },
        ...NG.rows.map(rr => ({
          ...rr,
          name: rr.name.replace(/ \(par .*\)$/, ""),
          ticks: rr.ticks.map(tk => ({ ...tk, lab: tk.v !== undefined ? fmtC(tk.v) : tk.lab }))
        }))
      ];
      const stT = niceStep(NG.totMax / 8) || 1;
      const totTicks = [];
      for (let z = 0; z <= NG.totMax + 1e-9; z += stT) totTicks.push({ pts: (100 * z) / NG.totMax, lab: fmtN(z, 0) });
      rowsN.push(
        { name: T("Total des points", "Total points"), ticks: totTicks },
        { name: T("Risque", "Risk"), ticks: NG.riskTicks.map(rt => ({ pts: (100 * rt.tot) / NG.totMax, lab: fmtN(100 * rt.p, 0) + " %" })) }
      );
      const Ny = rowsN.length;
      R.plots.push({
        name: T("Nomogramme (régression logistique)", "Nomogram (logistic regression)"),
        traces: rowsN.map((rr, q) => {
          const xs = rr.ticks.map(tk => tk.pts);
          return {
            type: "scatter",
            mode: "lines+markers+text",
            x: xs,
            y: xs.map(() => Ny - q),
            text: rr.ticks.map(tk => tk.lab),
            textposition: (() => {
              const ord2 = xs.map((v, i) => i).sort((a2, b2) => xs[a2] - xs[b2]);
              const pos = new Array(xs.length);
              let last = -1e9;
              ord2.forEach(i => {
                if (xs[i] - last < 9) pos[i] = "bottom center";
                else {
                  pos[i] = "top center";
                  last = xs[i];
                }
              });
              return pos;
            })(),
            textfont: { size: 10 },
            marker: { symbol: "line-ns-open", size: 10, color: q === 0 || q >= Ny - 2 ? "#333" : C[0] },
            line: { color: q === 0 || q >= Ny - 2 ? "#333" : C[0], width: 1.5 },
            showlegend: false,
            hoverinfo: "skip",
            cliponaxis: false
          };
        }),
        layout: {
          xaxis: { visible: false, range: [-4, 104] },
          yaxis: {
            tickvals: rowsN.map((_, q) => Ny - q),
            ticktext: rowsN.map(rr => rr.name),
            range: [0.4, Ny + 0.7],
            showgrid: false,
            zeroline: false
          },
          margin: { l: 200 },
          height: Math.max(320, 52 * Ny + 60)
        }
      });
      R.nomo = NG;
    }
  }
  PG.done(pgT);
  // calculateur et éléments TRIPOD
  Object.defineProperty(R, "_model", {
    value: {
      mod,
      bin: Y.bin,
      ev: Y.ev,
      LIN,
      TREE,
      predictFn,
      nms,
      mu,
      base: SH ? SH.base : null,
      terms: T0.map(t => {
        const nat = vNature(data, t.v);
        if (nat === "continue") return { v: t.v, name: t.name, type: "cont", unit: vUnit(data, t.v) };
        const vi = varInfo(data, t.v);
        const lv = levels(
          vi.table,
          vi.col,
          rows.map(rr => ({ [vi.col]: rr[t.v] }))
        );
        const ref = lv.includes("Non") ? "Non" : lv[0];
        return { v: t.v, name: t.name, type: "cat", levels: [ref, ...lv.filter(l => l !== ref)] };
      }),
      PS,
      PTerms
    },
    enumerable: false
  });
  const nEv = Y.bin ? y.filter(v => v === 1).length : null;
  const miss = c.tree
    ? T("données manquantes des prédicteurs gérées par les arbres (direction par défaut)", "missing predictors handled by the trees")
    : T(`analyse des cas complets (${n} sur ${rows.length} lignes)`, `complete-case analysis (${n} of ${rows.length})`);
  R.tripod = {
    outcome: vLabel(data, c.spec.outcome) + (Y.bin ? ` = ${Y.ev}` : ""),
    bin: Y.bin,
    n,
    nRows: rows.length,
    events: nEv,
    preds: T0.map(t => t.name),
    params: nms.length,
    epp: Y.bin ? Math.min(nEv, n - nEv) / nms.length : n / nms.length,
    model: PREDMOD[mod],
    K,
    perf: R.checks ? R.checks.rows : [],
    perfLabel: R.checks ? R.checks.cols[2] : "",
    missing: miss,
    filter: R.filterText || "",
    level: data.level,
    shap: !!SH,
    dca: !!R.dca,
    points: !!PS,
    slope: R.perf && R.perf.slope
  };
}

/* ---------- 21. Classification non supervisée (clusters) ---------- */
/** Ellipse à 95 % (loi normale bivariée) d'un nuage de points. */
function ellipse95(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = S.mean(xs),
    my = S.mean(ys);
  let a = 0,
    b = 0,
    c = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx,
      dy = ys[i] - my;
    a += dx * dx;
    b += dx * dy;
    c += dy * dy;
  }
  a /= n - 1;
  b /= n - 1;
  c /= n - 1;
  const tr = a + c,
    det = a * c - b * b,
    l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det)),
    l2 = tr / 2 - Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const th = Math.atan2(l1 - a, b || 1e-12);
  const k = Math.sqrt(5.991464547107979);
  const px = [],
    py = [];
  for (let t = 0; t <= 64; t++) {
    const u = (2 * Math.PI * t) / 64;
    const ex = k * Math.sqrt(Math.max(l1, 0)) * Math.cos(u),
      ey = k * Math.sqrt(Math.max(l2, 0)) * Math.sin(u);
    px.push(mx + ex * Math.cos(th) - ey * Math.sin(th));
    py.push(my + ex * Math.sin(th) + ey * Math.cos(th));
  }
  return { x: px, y: py };
}
function aCluster(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const methods = (o.methods && o.methods.length ? o.methods : ["kmeans"]).filter(m => CLMETH[m]);
  const main = methods[0];
  const vars = spec.vars;
  if (vars.length < 2) {
    R.error = T("Choisissez au moins deux variables.", "Choose at least two variables.");
    return R;
  }
  const info = vars.map(v => ({
    v,
    cont: vNature(data, v) === "continue",
    lv:
      vNature(data, v) === "continue"
        ? null
        : (() => {
            const vi = varInfo(data, v);
            return levels(
              vi.table,
              vi.col,
              rows.map(r => ({ [vi.col]: r[v] }))
            );
          })()
  }));
  const idx = rows.map((r, i) => i).filter(i => info.every(f => (f.cont ? isFinite(num(rows[i][f.v])) : !isMissing(rows[i][f.v]))));
  const n = idx.length;
  if (n < 10) {
    R.error = T("Moins de 10 observations complètes.", "Fewer than 10 complete observations.");
    return R;
  }
  const zc = [];
  const zn = [];
  info.forEach(f => {
    if (f.cont) {
      const x = idx.map(i => num(rows[i][f.v]));
      const m = S.mean(x),
        s = S.sd(x) || 1;
      zc.push(x.map(v => (v - m) / s));
      zn.push(vLabel(data, f.v));
    } else
      f.lv.forEach(l => {
        zc.push(idx.map(i => +(String(rows[i][f.v]) === l)));
        zn.push(`${vLabel(data, f.v)} = ${l}`);
      });
  });
  const Z = idx.map((_, q) => zc.map(c => c[q]));
  const mixed = info.some(f => !f.cont);
  const r = S.rng(20240101);
  const sampleOf = m => {
    if (n <= m) return idx.map((_, q) => q);
    const a = idx.map((_, q) => q);
    for (let i = a.length - 1; i > 0; i--) {
      const k = Math.floor(r() * (i + 1));
      [a[i], a[k]] = [a[k], a[i]];
    }
    return a.slice(0, m).sort((x, y) => x - y);
  };
  const gcols = info.map(f => ({ type: f.cont ? "num" : "cat", x: idx.map(i => (f.cont ? num(rows[i][f.v]) : String(rows[i][f.v]))) }));
  const gowerTo = (q, med) => {
    let s = 0;
    gcols.forEach(c => {
      if (c.type === "num") {
        const v = c.x.filter(Number.isFinite);
        const rg = Math.max(...v) - Math.min(...v) || 1;
        s += Math.abs(c.x[q] - c.x[med]) / rg;
      } else s += c.x[q] === c.x[med] ? 0 : 1;
    });
    return s / gcols.length;
  };
  const SM = sampleOf(Math.round(num(o.maxSample) || 3000));
  const Zs = SM.map(q => Z[q]);
  const Gs = () => CL.gower(gcols.map(c => ({ type: c.type, x: SM.map(q => c.x[q]) })));
  let Gcache = null;
  const G = () => Gcache || (Gcache = Gs());
  let Dcache = null;
  const Dz = () => Dcache || (Dcache = CL.distFromZ(Zs));
  const nearestCentroid = (labS, k) => {
    const C = Array.from({ length: k }, () => new Array(Z[0].length).fill(0)),
      N = new Array(k).fill(0);
    labS.forEach((l, s) => {
      if (l < 0) return;
      N[l]++;
      Z[SM[s]].forEach((v, j) => {
        C[l][j] += v;
      });
    });
    C.forEach((c, l) =>
      c.forEach((_, j) => {
        c[j] /= N[l] || 1;
      })
    );
    const full = new Array(n);
    const inS = new Map(SM.map((q, s) => [q, s]));
    for (let q = 0; q < n; q++) {
      if (inS.has(q)) {
        full[q] = labS[inS.get(q)];
        continue;
      }
      let b = 0,
        bd = Infinity;
      C.forEach((c, l) => {
        let dd = 0;
        for (let j = 0; j < c.length; j++) dd += (Z[q][j] - c[j]) ** 2;
        if (dd < bd) {
          bd = dd;
          b = l;
        }
      });
      full[q] = b;
    }
    return full;
  };
  const run = (m, k) => {
    if (m === "kmeans") return CL.kmeans(Z, k, { seed: 20240101, nInit: n > 20000 ? 3 : 10 }).labels;
    if (m === "gmm") return CL.gmm(Z, k, { seed: 20240101 }).labels;
    if (m === "hclust") return nearestCentroid(CL.cutTree(CL.hclust(Zs, o.linkage || "ward"), k), k);
    if (m === "pam") {
      const P = CL.pam(mixed ? G() : Dz(), k);
      const meds = P.medoids.map(s => SM[s]);
      const inS = new Map(SM.map((q, s) => [q, s]));
      return idx.map((_, q) =>
        inS.has(q)
          ? P.labels[inS.get(q)]
          : meds.reduce(
              (b, md, l) =>
                (mixed ? gowerTo(q, md) : Math.sqrt(Z[q].reduce((s2, v, j) => s2 + (v - Z[md][j]) ** 2, 0))) < b.d
                  ? { d: mixed ? gowerTo(q, md) : Math.sqrt(Z[q].reduce((s2, v, j) => s2 + (v - Z[md][j]) ** 2, 0)), l }
                  : b,
              { d: Infinity, l: 0 }
            ).l
      );
    }
    const nn = Math.min(n, 10000);
    const SD = sampleOf(nn);
    const minPts = Math.round(num(o.minPts) || 5);
    let eps = num(o.eps);
    if (!isFinite(eps)) {
      const kd = SD.slice(0, Math.min(1000, SD.length))
        .map(q => {
          const ds = SD.map(q2 => Z[q].reduce((s2, v, j) => s2 + (v - Z[q2][j]) ** 2, 0)).sort((a, b) => a - b);
          return Math.sqrt(ds[Math.min(minPts, ds.length - 1)]);
        })
        .sort((a, b) => a - b);
      eps = kd[Math.floor(0.9 * (kd.length - 1))];
      o._eps = eps;
    }
    const Dd = CL.dbscan(
      SD.map(q => Z[q]),
      eps,
      minPts
    );
    const full = new Array(n).fill(-1);
    SD.forEach((q, s) => {
      full[q] = Dd.labels[s];
    });
    return full;
  };
  const silS = lab => {
    const sub = SM.length > 2000 ? SM.slice(0, 2000) : SM;
    const pos = sub.map(q => SM.indexOf(q));
    const lb = sub.map(q => lab[q]);
    if (new Set(lb.filter(v => v >= 0)).size < 2) return NaN;
    if (mixed) {
      const g = G();
      const D = { n: sub.length, d: new Float64Array((sub.length * (sub.length - 1)) / 2) };
      let t = 0;
      for (let a = 0; a < sub.length; a++) for (let b = a + 1; b < sub.length; b++) D.d[t++] = CL.dget(g, pos[a], pos[b]);
      return CL.silhouette(D, lb).mean;
    }
    return CL.silhouette(CL.distFromZ(sub.map(q => Z[q])), lb).mean;
  };
  // choix de k
  const kmax = Math.max(2, Math.min(Math.round(num(o.kmax) || 8), n - 1));
  let k = Math.round(num(o.k));
  const kscan = [];
  const pgC = PG.task(T("Classification", "Clustering"), 10, false);
  PG.step(pgC, 0, 3);
  if (main !== "dbscan" && !(k >= 2)) {
    const pgK = PG.task(T("Choix du nombre de groupes : k =", "Choosing the number of clusters: k ="), kmax - 1);
    for (let kk = 2; kk <= kmax; kk++) {
      PG.step(pgK, kk - 2);
      const lab = run(main, kk);
      const row = { k: kk, sil: silS(lab) };
      if (main === "gmm") row.bic = CL.gmm(Z, kk, { seed: 20240101 }).bic;
      kscan.push(row);
    }
    const best = main === "gmm" ? kscan.reduce((a, b) => (b.bic < a.bic ? b : a)) : kscan.reduce((a, b) => (b.sil > a.sil ? b : a));
    k = best.k;
    R.notes.push(
      T(
        `Nombre de groupes choisi automatiquement : ${k} (${main === "gmm" ? "BIC minimal" : "silhouette maximale"} entre 2 et ${kmax}).`,
        `Number of clusters chosen automatically: ${k}.`
      )
    );
  }
  PG.step(pgC, 3, 3);
  const pgMt = PG.task(T("Méthodes de classification", "Clustering methods"), methods.length);
  const res = methods.map((m, mi) => {
    PG.step(pgMt, mi);
    const lab = run(m, k);
    const ks = [...new Set(lab.filter(v => v >= 0))];
    const q = CL.chdb(Z, lab);
    return {
      m,
      lab,
      k: ks.length,
      sizes: ks.sort((a, b) => a - b).map(c => lab.filter(v => v === c).length),
      noise: lab.filter(v => v < 0).length,
      sil: silS(lab),
      ch: q.ch,
      db: q.db,
      bic: m === "gmm" ? CL.gmm(Z, k, { seed: 20240101 }).bic : NaN
    };
  });
  const P0 = res[0]; // renumérotation : groupe 1 = le plus grand
  const order = [...new Set(P0.lab.filter(v => v >= 0))].sort(
    (a, b) => P0.lab.filter(v => v === b).length - P0.lab.filter(v => v === a).length
  );
  const remap = new Map(order.map((c, i) => [c, i + 1]));
  const L = P0.lab.map(v => (v >= 0 ? remap.get(v) : 0));
  const K = order.length;
  if (num(o.stab) > 0 && main !== "dbscan") {
    const sub = SM.length > 1000 ? SM.slice(0, 1000) : SM;
    const Zsub = sub.map(q => Z[q]);
    const lab0 = sub.map(q => P0.lab[q]);
    PG.step(pgC, 6, 2);
    const st = CL.stability(
      sub.length,
      lab0,
      bi => {
        const Zb = bi.map(i => Zsub[i]);
        return main === "gmm"
          ? CL.gmm(Zb, k, { seed: 7 }).labels
          : main === "hclust"
            ? CL.cutTree(CL.hclust(Zb, o.linkage || "ward"), k)
            : CL.kmeans(Zb, k, { seed: 7, nInit: 3 }).labels;
      },
      Math.round(num(o.stab))
    );
    R.stab = st.jaccard.map(x => ({ cl: remap.get(x.k), j: x.j }));
    R.notes.push(
      T(
        `Stabilité par bootstrap (${st.B} rééchantillons, indice de Jaccard moyen) : ${R.stab
          .sort((a, b) => a.cl - b.cl)
          .map(x => `groupe ${x.cl} ${fmtN(x.j, 2)}`)
          .join(" ; ")}. Au-dessous de 0,6 un groupe n'est pas reproductible ; au-dessus de 0,75 il est stable.`,
        `Bootstrap stability (Jaccard): ${R.stab.map(x => `${x.cl}: ${fmtN(x.j, 2)}`).join("; ")}.`
      )
    );
    if (R.stab.some(x => x.j < 0.6))
      R.warnings.push(
        T(
          "Au moins un groupe est instable (Jaccard < 0,6) : interprétez-le avec prudence.",
          "At least one cluster is unstable (Jaccard < 0.6)."
        )
      );
  }
  // profil des groupes
  const grp = c => idx.map((_, q) => q).filter(q => L[q] === c);
  const G1 = Array.from({ length: K }, (_, c) => grp(c + 1));
  R.cols = [T("Variable", "Variable"), ...G1.map((g, c) => `${T("Groupe", "Cluster")} ${c + 1} (n = ${g.length})`), "p"];
  info.forEach(f => {
    if (f.cont) {
      const vals = G1.map(g => g.map(q => num(rows[idx[q]][f.v])));
      const kw = S.kruskal(vals);
      R.rows.push({
        c: [
          vLabel(data, f.v) + (vUnit(data, f.v) ? `, ${vUnit(data, f.v)}` : ""),
          ...vals.map(a => fmtCont(a, true, o.dec ?? 1)),
          fmtP(kw.p)
        ],
        p: kw.p
      });
    } else {
      const tab = f.lv.map(l => G1.map(g => g.filter(q => String(rows[idx[q]][f.v]) === l).length));
      const ct = S.contingencyTest(tab);
      R.rows.push({ c: [vLabel(data, f.v) + ", n (%)", ...G1.map(() => ""), fmtP(ct.p)], bold: true, p: ct.p });
      f.lv.forEach((l, li) => R.rows.push({ c: [l, ...tab[li].map((x, c) => `${x} (${fmtPct(x, G1[c].length, 1)})`), ""], indent: true }));
    }
  });
  if (P0.noise)
    R.notes.push(T(`${P0.noise} observation(s) classée(s) comme bruit par DBSCAN (hors groupes).`, `${P0.noise} noise point(s).`));
  R.notes.unshift(
    T(
      `${CLMETH[main].replace(/^./, c => c.toUpperCase())}${main === "hclust" ? ` (${{ ward: "Ward", complete: "lien complet", average: "lien moyen", single: "lien simple" }[o.linkage || "ward"]})` : ""}${main === "dbscan" ? ` (ε = ${fmtN(num(o.eps) || o._eps, 3)}, ${Math.round(num(o.minPts) || 5)} points minimum)` : ""} sur ${n} observations complètes et ${vars.length} variables (${mixed ? (main === "pam" ? "distance de Gower pour les variables mixtes" : "variables numériques centrées-réduites, modalités en indicatrices 0/1") : "centrées-réduites"}) ; ${K} groupes ; silhouette moyenne ${fmtN(P0.sil, 2)}.`,
      `${CLMETH[main]} on ${n} complete observations; ${K} clusters; mean silhouette ${fmtN(P0.sil, 2)}.`
    )
  );
  if ((main === "hclust" || main === "pam") && n > SM.length)
    R.notes.push(
      T(
        `Grand effectif : la classification a été construite sur un échantillon aléatoire de ${SM.length} observations, les autres étant rattachées au groupe le plus proche.`,
        `Built on a random sample of ${SM.length} observations; others assigned to the nearest cluster.`
      )
    );
  if (mixed && main !== "pam")
    R.warnings.push(
      T(
        "Variables qualitatives présentes : la distance de Gower (k-médoïdes) est plus adaptée que la distance euclidienne.",
        "Categorical variables: k-medoids with Gower distance is better suited."
      )
    );
  R.notes.push(
    T(
      "Groupes numérotés du plus grand au plus petit. Les p comparent les groupes (Kruskal-Wallis, χ² ou Fisher) et sont descriptifs : les groupes ont été construits à partir de ces mêmes variables.",
      "Clusters numbered by size; P values are descriptive (clusters were built from these variables)."
    )
  );
  R.checks = {
    title: T("Comparaison des méthodes", "Method comparison"),
    cols: [
      T("Méthode", "Method"),
      T("Groupes", "Clusters"),
      T("Effectifs", "Sizes"),
      "Silhouette",
      "Calinski-Harabasz",
      "Davies-Bouldin",
      "BIC",
      T("Accord avec la 1re méthode (Rand ajusté)", "Agreement with first method (ARI)")
    ],
    rows: [
      ...res.map(x => [
        CLMETH[x.m],
        String(x.k),
        x.sizes.join(" / ") + (x.noise ? ` + ${x.noise} ${T("bruit", "noise")}` : ""),
        fmtN(x.sil, 3),
        fmtN(x.ch, 1),
        fmtN(x.db, 3),
        isFinite(x.bic) ? fmtN(x.bic, 1) : "—",
        x === res[0] ? "—" : fmtN(CL.ari(res[0].lab, x.lab), 3)
      ]),
      ...kscan.map(x => [`${CLMETH[main]}, k = ${x.k}`, String(x.k), "", fmtN(x.sil, 3), "", "", isFinite(x.bic) ? fmtN(x.bic, 1) : "", ""])
    ]
  };
  // projections
  const C = pal();
  const PP = CL.pca(Z, Math.min(Z[0].length, 10));
  const show = sampleOf(5000);
  const proj = o.proj || "both";
  R.plots = [];
  const scat = (xy, title, ax, set = show) => {
    const tr = [];
    for (let c = 0; c <= K; c++) {
      const pts = set.filter(q => L[q] === c);
      if (!pts.length) continue;
      const col = c ? C[(c - 1) % C.length] : "#999";
      tr.push({
        type: "scatter",
        mode: "markers",
        x: pts.map(q => xy(q)[0]),
        y: pts.map(q => xy(q)[1]),
        name: c ? `${T("Groupe", "Cluster")} ${c} (n = ${G1[c - 1].length})` : T("bruit", "noise"),
        marker: { color: col, size: 5, opacity: 0.65 }
      });
      const e = c
        ? ellipse95(
            pts.map(q => xy(q)[0]),
            pts.map(q => xy(q)[1])
          )
        : null;
      if (e)
        tr.push({
          type: "scatter",
          mode: "lines",
          x: e.x,
          y: e.y,
          line: { color: col, width: 1.5 },
          fill: "toself",
          fillcolor: col + "22",
          showlegend: false,
          hoverinfo: "skip"
        });
    }
    return {
      name: title,
      traces: tr,
      layout: { xaxis: { title: { text: ax[0] }, zeroline: false }, yaxis: { title: { text: ax[1] }, zeroline: false } }
    };
  };
  if (proj !== "umap")
    R.plots.push(
      scat(q => PP.scores[q], T("Groupes dans le plan de l'ACP (ellipses à 95 %)", "Clusters on the PCA plane (95% ellipses)"), [
        `CP1 (${fmtN(100 * PP.ratio[0], 1)} %)`,
        `CP2 (${fmtN(100 * PP.ratio[1], 1)} %)`
      ])
    );
  PG.step(pgC, 8, 2);
  PG.note(pgC, T("Projections (ACP, UMAP)", "Projections (PCA, UMAP)"));
  if (proj !== "pca") {
    const US = sampleOf(Math.round(num(o.maxUmap) || 3000));
    try {
      const U = CL.umap(
        US.map(q => Z[q]),
        { seed: 20240101, nNeighbors: num(o.nn) || 15, minDist: num(o.minDist) ?? 0.1 }
      );
      const pos = new Map(US.map((q, s) => [q, U[s]]));
      R.plots.push(
        scat(q => pos.get(q), T("Groupes dans la projection UMAP", "Clusters on the UMAP projection"), ["UMAP 1", "UMAP 2"], US)
      );
      if (n > US.length)
        R.notes.push(
          T(
            `UMAP calculée sur un échantillon aléatoire de ${US.length} observations (graine fixe).`,
            `UMAP on a random sample of ${US.length}.`
          )
        );
    } catch (e) {
      R.warnings.push("UMAP : " + (e.message || e));
    }
  }
  R.plots.push({
    name: T("Variance expliquée par les composantes (ACP)", "Variance explained (PCA)"),
    traces: [
      {
        type: "bar",
        x: PP.ratio.slice(0, 10).map((_, i) => `CP${i + 1}`),
        y: PP.ratio.slice(0, 10).map(v => 100 * v),
        marker: { color: C[0] }
      }
    ],
    layout: { yaxis: { title: { text: "% " + T("de variance", "of variance") } } }
  });
  R.notes.push(
    T(
      `ACP sur les variables standardisées : ${PP.ratio
        .slice(0, 3)
        .map((v, i) => `CP${i + 1} ${fmtN(100 * v, 1)} %`)
        .join(", ")} de la variance ; variables les plus liées à CP1 : ${PP.loadings[0]
        .map((v, j) => [Math.abs(v), zn[j]])
        .sort((a, b) => b[0] - a[0])
        .slice(0, 3)
        .map(x => x[1])
        .join(", ")}.`,
      `PCA: ${PP.ratio
        .slice(0, 3)
        .map((v, i) => `PC${i + 1} ${fmtN(100 * v, 1)}%`)
        .join(", ")}.`
    )
  );
  PG.done(pgC);
  R.cluster = { level: data.level, rowIdx: idx.map(i => rows[i].__i), labels: L, method: main, k: K, kUsed: k, eps: num(o.eps) || o._eps };
  R.tags.add("cl_" + main);
  if (methods.length > 1) R.tags.add("cl_multi");
  if (proj !== "pca") R.tags.add("umap");
  R.n = n;
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 22. Données manquantes : mécanisme et imputation guidée ---------- */
function aImpute(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const vars = spec.vars;
  const n = rows.length;
  if (vars.length < 2) {
    R.error = T("Choisissez au moins deux variables (modèle d'imputation).", "Choose at least two variables.");
    return R;
  }
  const th = { low: num(o.low) || 5, high: num(o.high) || 40 };
  const mincor = isFinite(num(o.mincor)) ? num(o.mincor) : 0.1,
    minpuc = isFinite(num(o.minpuc)) ? num(o.minpuc) : 0.25;
  const info = vars
    .map(v => {
      const nat = vNature(data, v);
      const vi = varInfo(data, v);
      const lv =
        nat === "continue"
          ? null
          : levels(
              vi.table,
              vi.col,
              rows.map(r => ({ [vi.col]: r[v] }))
            );
      const type = nat === "continue" ? "cont" : lv.length === 2 ? "bin" : lv.length <= 12 ? "cat" : null;
      const x = rows.map(r => (type === "cont" ? num(r[v]) : isMissing(r[v]) ? NaN : lv.indexOf(String(r[v]))));
      return { v, nat, lv, type, x, k: lv ? lv.length : 0, miss: x.filter(t => !Number.isFinite(t)).length };
    })
    .filter(f => f.type);
  const targets = (o.targets && o.targets.length ? o.targets : vars).filter(v => info.some(f => f.v === v && f.miss > 0));
  // mécanisme : test de Little (variables numériques et binaires) et facteurs associés au fait d'être manquant
  const pgI = PG.task(T("Données manquantes : mécanisme (test de Little, facteurs associés)", "Missing data: mechanism"), 10, false);
  PG.step(pgI, 0, 2);
  const numv = info.filter(f => f.type !== "cat");
  let little = null;
  if (numv.length >= 2) {
    const X = rows.map((_, i) => numv.map(f => f.x[i]));
    const keep = X.filter(x => x.some(Number.isFinite));
    little = keep.length > numv.length + 2 ? MS.littleMCAR(keep) : null;
    if (little && little.error) little = null;
  }
  const Q = MS.quickpred(
    info.map(f => f.x),
    { mincor, minpuc }
  );
  const pred = Q.pred.map((ps, j) => (ps.length ? ps : info.map((_, k) => k).filter(k => k !== j)));
  const rowsOut = [];
  const decisions = new Map();
  for (const f of info) {
    const pct = (100 * f.miss) / n;
    let mech = "none",
      why = "";
    if (f.miss) {
      const others = info
        .filter(g => g !== f)
        .map(g => ({
          name: vLabel(data, g.v),
          type: g.type === "cont" ? "num" : "cat",
          x: g.type === "cont" ? g.x : g.x.map(t => (Number.isFinite(t) ? g.lv[t] : null))
        }));
      const A = MS.missAssoc(f.x, others);
      const sig = A.assoc.filter(a => a.padj < 0.05).sort((a, b) => a.p - b.p);
      if (sig.length) {
        mech = "MAR";
        why =
          T("liés à ", "related to ") +
          sig
            .slice(0, 3)
            .map(a => a.name)
            .join(", ");
      } else {
        mech = little && little.p < 0.05 ? "MAR?" : "MCAR";
        why =
          mech === "MCAR"
            ? T("aucun facteur associé", "no associated factor")
            : T("aucun facteur isolé, mais test de Little significatif", "no single factor, but Little's test significant");
      }
    }
    const D = MS.decide(pct, mech, th);
    decisions.set(f.v, D.code);
    rowsOut.push({ f, pct, mech, why, D });
  }
  // imputation des variables retenues (décision « mi » ou « cc », sauf seuil haut dépassé)
  const impT = info
    .map((f, j) => j)
    .filter(
      j =>
        targets.includes(info[j].v) &&
        decisions.get(info[j].v) !== "drop" &&
        (o.all || decisions.get(info[j].v) === "mi" || decisions.get(info[j].v) === "cc")
    );
  const m = Math.max(2, Math.min(50, Math.round(num(o.m) || 5)));
  let imp = null;
  PG.step(pgI, 2, 8);
  PG.note(pgI, T("Imputation multiple guidée", "Guided multiple imputation"));
  if (impT.length) {
    const ivars = info.map((f, j) => ({ x: impT.includes(j) ? f.x : f.x.map(t => (Number.isFinite(t) ? t : NaN)), type: f.type, k: f.k }));
    // une variable non retenue garde ses manquants : on l'impute techniquement mais on ne la restitue pas ; ses lignes manquantes sont remplies pour servir de prédicteur
    imp = M.mice(ivars, { m, maxit: Math.round(num(o.maxit) || 10), seed: 20240101, pred });
  }
  R.cols = [
    T("Variable", "Variable"),
    T("Manquants n (%)", "Missing n (%)"),
    T("Mécanisme suspecté", "Suspected mechanism"),
    T("Décision", "Decision"),
    T("Prédicteurs d'imputation", "Imputation predictors"),
    T("Observé", "Observed"),
    T("Imputé", "Imputed")
  ];
  rowsOut.forEach(({ f, pct, mech, why, D }) => {
    const j = info.indexOf(f);
    const done = imp && impT.includes(j);
    const sumObs =
      f.type === "cont"
        ? fmtCont(f.x.filter(Number.isFinite), true, o.dec ?? 1)
        : f.lv.length === 2
          ? `${f.lv[1]} : ${fmtPct(f.x.filter(t => t === 1).length, f.x.filter(Number.isFinite).length)} %`
          : "";
    let sumImp = "—";
    if (done) {
      const vals = imp.flatMap(d => f.x.map((t, i) => (Number.isFinite(t) ? null : d[j][i])).filter(v => v !== null));
      sumImp =
        f.type === "cont"
          ? fmtCont(vals, true, o.dec ?? 1)
          : f.lv.length === 2
            ? `${f.lv[1]} : ${fmtPct(vals.filter(t => t === 1).length, vals.length)} %`
            : `${vals.length} ${T("valeurs", "values")}`;
    }
    R.rows.push({
      c: [
        vLabel(data, f.v),
        `${f.miss} (${fmtN(pct, 1)})`,
        f.miss
          ? `${{ MCAR: T("MCAR plausible", "MCAR plausible"), MAR: T("MAR probable", "MAR likely"), "MAR?": T("MAR possible", "MAR possible") }[mech]} (${why})`
          : "—",
        D.txt,
        f.miss ? pred[j].map(k => vLabel(data, info[k].v)).join(", ") : "—",
        sumObs,
        sumImp
      ]
    });
  });
  if (little)
    R.notes.push(
      T(
        `Test MCAR de Little (variables numériques et binaires, ${little.nPatterns} motifs) : d² = ${fmtN(little.d2, 2)}, ${little.df} ddl, ${pEq(little.p)}${little.p < 0.05 ? " : le mécanisme « complètement au hasard » est rejeté" : " : compatible avec des données manquantes complètement au hasard"}.`,
        `Little's MCAR test: d² = ${fmtN(little.d2, 2)}, df ${little.df}, ${pEq(little.p)}.`
      )
    );
  R.notes.push(
    T(
      `Mécanisme : pour chaque variable, les autres variables sont comparées entre lignes où elle manque et lignes où elle est renseignée (Mann-Whitney ou χ², p ajustés par Holm) ; « MAR probable » si l'une diffère. Un mécanisme non ignorable (MNAR : le manque dépend de la valeur elle-même) ne peut pas être testé : en cas de doute, une analyse de sensibilité est nécessaire.`,
      "Mechanism: other variables compared between missing and observed rows (Holm-adjusted); MNAR cannot be tested."
    )
  );
  R.notes.push(
    T(
      `Règles : moins de ${th.low} % et MCAR plausible → cas complets acceptables ; jusqu'à ${th.high} % → imputation multiple ; au-delà → pas d'imputation. Prédicteurs choisis comme mice::quickpred (corrélation ≥ ${fmtN(mincor, 2)} avec la variable ou avec son indicateur de manque, et au moins ${fmtN(100 * minpuc, 0)} % de cas utilisables).`,
      `Rules: < ${th.low}% and MCAR → complete cases; ≤ ${th.high}% → multiple imputation; above → no imputation.`
    )
  );
  if (imp)
    R.notes.push(
      T(
        `Imputation par équations chaînées (appariement sur la moyenne prédite pour les numériques, régression logistique ou multinomiale pour les qualitatives), ${m} jeux, ${Math.round(num(o.maxit) || 10)} itérations, graine fixe ; colonne « Imputé » : valeurs imputées seulement, tous jeux confondus. Pour les analyses, préférez l'option « imputation multiple » des régressions (règles de Rubin) ; « Ajouter les variables imputées » ajoute le 1er jeu, utile pour l'exploration.`,
        `Chained-equation imputation, ${m} datasets; use the regressions' multiple-imputation option for inference.`
      )
    );
  R.impute = imp
    ? {
        level: data.level,
        rowIdx: rows.map(r => r.__i),
        vars: impT.map(j => ({ v: info[j].v, lv: info[j].lv, type: info[j].type, values: imp[0][j], obs: info[j].x }))
      }
    : null;
  // figures : part des manquants, motifs, observé et imputé
  const C = pal();
  R.plots = [
    {
      name: T("Part des données manquantes par variable", "Missing share by variable"),
      traces: [
        {
          type: "bar",
          orientation: "h",
          x: info.map(f => (100 * f.miss) / n).reverse(),
          y: info.map(f => vLabel(data, f.v)).reverse(),
          marker: {
            color: info
              .map(f => {
                const p = (100 * f.miss) / n;
                return p > th.high ? "#B23A48" : p > th.low ? C[1] : C[0];
              })
              .reverse()
          }
        }
      ],
      layout: {
        xaxis: { title: { text: T("% manquant", "% missing") } },
        margin: { l: 200 },
        shapes: [th.low, th.high].map(x => ({
          type: "line",
          x0: x,
          x1: x,
          yref: "paper",
          y0: 0,
          y1: 1,
          line: { dash: "dot", color: "#666", width: 1 }
        }))
      }
    }
  ];
  const pats = new Map();
  rows.forEach((_, i) => {
    const k = info.map(f => (Number.isFinite(f.x[i]) ? 1 : 0)).join("");
    pats.set(k, (pats.get(k) || 0) + 1);
  });
  const top = [...pats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  R.plots.push({
    name: T("Motifs de données manquantes (15 plus fréquents)", "Missing-data patterns (15 most frequent)"),
    traces: [
      {
        type: "heatmap",
        z: top.map(t => t[0].split("").map(Number)),
        x: info.map(f => vLabel(data, f.v)),
        y: top.map(t => `n = ${t[1]}`),
        colorscale: [
          [0, "#B23A48"],
          [1, "#DCE6F2"]
        ],
        showscale: false,
        xgap: 2,
        ygap: 2
      }
    ],
    layout: { yaxis: { autorange: "reversed" }, margin: { l: 90, b: 120 } }
  });
  const fc = R.impute && R.impute.vars.find(x => x.type === "cont");
  if (fc) {
    const j = info.findIndex(f => f.v === fc.v);
    const ob = info[j].x.filter(Number.isFinite),
      iv = imp.flatMap(d => info[j].x.map((t, i) => (Number.isFinite(t) ? null : d[j][i])).filter(v => v !== null));
    R.plots.push({
      name: T("Distribution observée et imputée : ", "Observed and imputed: ") + vLabel(data, fc.v),
      traces: [
        {
          type: "histogram",
          x: ob,
          name: T("observé", "observed"),
          histnorm: "probability density",
          opacity: 0.55,
          marker: { color: C[0] }
        },
        { type: "histogram", x: iv, name: T("imputé", "imputed"), histnorm: "probability density", opacity: 0.55, marker: { color: C[1] } }
      ],
      layout: { barmode: "overlay" }
    });
  }
  R.checks = {
    title: T(
      "Matrice des prédicteurs (corrélation avec la variable | avec son indicateur de manque | cas utilisables)",
      "Predictor matrix"
    ),
    cols: [
      T("Variable imputée", "Imputed variable"),
      T("Prédicteur", "Predictor"),
      "|r|",
      T("|r| indicateur", "|r| indicator"),
      T("Cas utilisables", "Usable cases"),
      T("Retenu", "Kept")
    ],
    rows: info.flatMap((f, j) =>
      f.miss
        ? Q.detail[j].map(dd => [
            vLabel(data, f.v),
            vLabel(data, info[dd.k].v),
            fmtN(dd.r1, 2),
            fmtN(dd.r2, 2),
            pctTxt(dd.puc),
            dd.keep ? T("Oui", "Yes") : T("Non", "No")
          ])
        : []
    )
  };
  R.tags.add("impute");
  if (little) R.tags.add("little");
  R.n = n;
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 23. Analyse en sous-groupes ---------- */
function aSubgroup(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const d = o.dec ?? 2;
  if (!spec.group || !spec.vars.length) {
    R.error = T(
      "Choisissez le traitement ou l'exposition (binaire) et au moins une variable de sous-groupe.",
      "Choose the treatment (binary) and at least one subgroup variable."
    );
    return R;
  }
  const surv = o.kind === "surv";
  if (!surv && !spec.outcome) {
    R.error = T("Choisissez l'issue (ou le mode « survie »).", "Choose the outcome (or survival mode).");
    return R;
  }
  const tl = (() => {
    const vi = varInfo(data, spec.group);
    return levels(
      vi.table,
      vi.col,
      rows.map(r => ({ [vi.col]: r[spec.group] }))
    );
  })();
  if (tl.length !== 2) {
    R.error = T("Le traitement doit avoir exactement deux modalités.", "Treatment must have two levels.");
    return R;
  }
  const trtLv = o.trt && tl.includes(o.trt) ? o.trt : tl.includes("Oui") ? "Oui" : tl[1];
  const ctlLv = tl.find(l => l !== trtLv);
  const trt = rows.map(r => (isMissing(r[spec.group]) ? NaN : +(String(r[spec.group]) === trtLv)));
  let Y, kind;
  if (surv) {
    const SD = survData(spec, data, rows);
    Y = { t: SD.time, ev: SD.status };
    kind = "cox";
  } else {
    const O = outcomeOf(data, rows, spec.outcome, o);
    Y = O;
    kind = O.bin ? "logit" : "lin";
  }
  const ok = i => isFinite(trt[i]) && (surv ? isFinite(Y.t[i]) && (Y.ev[i] === 0 || Y.ev[i] === 1) : isFinite(Y.y[i]));
  const fitEff = (I, extra = [], inter = []) => {
    const cols = [I.map(i => trt[i]), ...extra.map(c => I.map(i => c[i])), ...inter.map(c => I.map(i => c[i] * trt[i]))];
    if (kind === "cox") {
      const f = M.cox(
        I.map(i => Y.t[i]),
        I.map(i => Y.ev[i]),
        cols,
        cols.map((_, j) => "x" + j)
      );
      return f.error ? null : { b: f.beta[0], se: f.coefs[0].se, ll: f.ll };
    }
    const fam = kind === "logit" ? "binomial" : "gaussian";
    const f = M.glmFit(
      I.map(i => Y.y[i]),
      I.map((_, q) => [1, ...cols.map(c => c[q])]),
      fam
    );
    if (f.error) return null;
    const c = M.coefTable(f, ["c", ...cols.map((_, j) => "x" + j)], fam)[1];
    return {
      b: c.b,
      se: c.se,
      lo: c.lo,
      hi: c.hi,
      ll: fam === "gaussian" ? (-f.n / 2) * Math.log(f.dev / f.n) : f.ll,
      dev: f.dev,
      n: f.n,
      p: f.p
    };
  };
  const ratio = kind !== "lin";
  const effName = kind === "cox" ? "HR" : kind === "logit" ? "OR" : T("Différence de moyennes", "Mean difference");
  const cell = f => {
    if (!f) return "—";
    const lo = f.lo ?? f.b - S.Z975 * f.se,
      hi = f.hi ?? f.b + S.Z975 * f.se;
    if (ratio) {
      const k = adec(Math.exp(lo), Math.exp(hi), 2);
      return `${fmtN(Math.exp(f.b), k)} [${fmtN(Math.exp(lo), k)} ; ${fmtN(Math.exp(hi), k)}]`;
    }
    const k = adec(lo, hi, d);
    return `${fmtN(f.b, k)} [${fmtN(lo, k)} ; ${fmtN(hi, k)}]`;
  };
  const arm = (I, a) => {
    const J = I.filter(i => trt[i] === a);
    if (kind === "lin") return `${J.length} ; ${fmtN(S.mean(J.map(i => Y.y[i])), d)}`;
    const e = J.filter(i => (kind === "cox" ? Y.ev[i] : Y.y[i]) === 1).length;
    return `${e} / ${J.length} (${fmtPct(e, J.length)} %)`;
  };
  R.cols = [
    T("Sous-groupe", "Subgroup"),
    `${trtLv}${kind === "lin" ? T(" : n ; moyenne", ": n; mean") : T(" : évènements / n", ": events / n")}`,
    `${ctlLv}${kind === "lin" ? T(" : n ; moyenne", ": n; mean") : T(" : évènements / n", ": events / n")}`,
    `${effName} [${T("IC 95 %", "95% CI")}]`,
    T("p d'interaction", "Interaction P")
  ];
  const all = rows.map((_, i) => i).filter(ok);
  const F0 = fitEff(all);
  R.rows.push({ c: [T("Ensemble", "Overall"), arm(all, 1), arm(all, 0), cell(F0), ""], bold: true });
  const forest = [{ lab: T("Ensemble", "Overall"), f: F0, bold: true }];
  const pInts = [];
  const pgG = PG.task(T("Sous-groupes : variable", "Subgroups: variable"), spec.vars.length);
  let pgi = 0;
  for (const v of spec.vars) {
    PG.step(pgG, pgi++);
    const cont = vNature(data, v) === "continue";
    let lv, of;
    if (cont) {
      const x = all.map(i => num(rows[i][v])).filter(isFinite);
      const cut = isFinite(num(o.cut)) && spec.vars.length === 1 ? num(o.cut) : S.median(x);
      lv = [`< ${fmtN(cut, 1)}`, `≥ ${fmtN(cut, 1)}`];
      of = i => {
        const t = num(rows[i][v]);
        return isFinite(t) ? (t < cut ? lv[0] : lv[1]) : null;
      };
    } else {
      const vi = varInfo(data, v);
      lv = levels(
        vi.table,
        vi.col,
        rows.map(r => ({ [vi.col]: r[v] }))
      );
      of = i => (isMissing(rows[i][v]) ? null : String(rows[i][v]));
    }
    const I = all.filter(i => of(i) !== null && lv.includes(of(i)));
    const used = lv.filter(l => I.some(i => of(i) === l));
    const dums = used.slice(1).map(l =>
      I.reduce((a, i) => {
        a[i] = +(of(i) === l);
        return a;
      }, {})
    );
    const dcols = dums.map(dm => rows.map((_, i) => dm[i] ?? 0));
    const red = fitEff(I, dcols),
      full = fitEff(I, dcols, dcols);
    let pI = NaN;
    if (red && full) {
      const q = dcols.length;
      if (kind === "lin") {
        const F = (red.dev - full.dev) / q / (full.dev / (full.n - full.p));
        pI = 1 - S.pf(F, q, full.n - full.p);
      } else pI = 1 - S.pchisq(Math.max(0, 2 * (full.ll - red.ll)), q);
    }
    pInts.push(pI);
    R.rows.push({
      c: [vLabel(data, v) + (cont ? T(" (seuil : ", " (cut-off: ") + lv[1].slice(2) + ")" : ""), "", "", "", fmtP(pI)],
      bold: true,
      p: pI
    });
    forest.push({ lab: vLabel(data, v), head: true, p: pI });
    used.forEach(l => {
      const J = I.filter(i => of(i) === l);
      const f = J.filter(i => trt[i] === 1).length >= 2 && J.filter(i => trt[i] === 0).length >= 2 ? fitEff(J) : null;
      R.rows.push({ c: [l, arm(J, 1), arm(J, 0), cell(f), ""], indent: true });
      forest.push({ lab: "   " + l, f });
    });
  }
  R.notes.push(
    T(
      `Effet de ${vLabel(data, spec.group)} (${trtLv} vs ${ctlLv}) sur ${surv ? "la survie (modèle de Cox, HR)" : `${vLabel(data, spec.outcome)}${kind === "logit" ? ` = ${Y.ev} (régression logistique, OR)` : " (régression linéaire, différence de moyennes)"}`} dans chaque sous-groupe ; p d'interaction : test du rapport de vraisemblance${kind === "lin" ? " (F)" : ""} de l'interaction traitement × sous-groupe. Variables continues coupées à la médiane (ou au seuil choisi).`,
      `Treatment effect within each subgroup; interaction P from likelihood-ratio${kind === "lin" ? " (F)" : ""} test of treatment × subgroup.`
    )
  );
  R.notes.push(
    T(
      `Seul le test d'interaction permet de conclure à un effet différent selon le sous-groupe ; ${pInts.length} tests d'interaction ont été réalisés : sans hypothèse préalable, un résultat isolé « significatif » est probablement dû au hasard.`,
      `Only interaction tests support effect modification; ${pInts.length} were performed.`
    )
  );
  if (pInts.length > 3)
    R.warnings.push(T("Nombreux sous-groupes : risque de faux positifs (multiplicité).", "Many subgroups: multiplicity risk."));
  // forest plot de sous-groupes
  const C = pal();
  const yy = forest.map((_, i) => forest.length - i);
  const pts = forest.map((r, i) => ({ r, y: yy[i] })).filter(x => x.r.f);
  const tf = v => (ratio ? Math.exp(v) : v);
  R.plots = [
    {
      name: T("Forest plot des sous-groupes", "Subgroup forest plot"),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: pts.map(x => tf(x.r.f.b)),
          y: pts.map(x => x.y),
          marker: { symbol: "square", size: pts.map(x => (x.r.bold ? 11 : 8)), color: pts.map(x => (x.r.bold ? "#000" : C[0])) },
          error_x: {
            type: "data",
            symmetric: false,
            array: pts.map(x => tf(x.r.f.hi ?? x.r.f.b + S.Z975 * x.r.f.se) - tf(x.r.f.b)),
            arrayminus: pts.map(x => tf(x.r.f.b) - tf(x.r.f.lo ?? x.r.f.b - S.Z975 * x.r.f.se)),
            color: "#333",
            thickness: 1.2,
            width: 0
          },
          showlegend: false,
          hovertemplate: "%{x:.2f}<extra></extra>"
        }
      ],
      layout: {
        xaxis: {
          type: ratio ? "log" : "linear",
          title: { text: `${effName} [${T("IC 95 %", "95% CI")}]${ratio ? T(" — échelle log", " — log scale") : ""}` }
        },
        yaxis: {
          tickvals: yy,
          ticktext: forest.map(r => (r.head ? `<b>${r.lab}</b>${isFinite(r.p) ? ` (p int. ${fmtP(r.p)})` : ""}` : r.lab)),
          showgrid: false
        },
        margin: { l: 260 },
        shapes: [
          {
            type: "line",
            x0: ratio ? 1 : 0,
            x1: ratio ? 1 : 0,
            yref: "paper",
            y0: 0,
            y1: 1,
            line: { dash: "dot", color: "#666", width: 1 }
          }
        ],
        height: Math.max(320, 26 * forest.length + 120)
      }
    }
  ];
  R.tags.add("subgroup");
  R.tags.add("sg_" + kind);
  R.n = all.length;
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 24. Critère hiérarchique (win ratio, DOOR) ---------- */
const WRKIND = {
  tte: T("délai jusqu'à l'évènement (le plus tardif gagne)", "time to event (later wins)"),
  bin: T("évènement oui / non (l'absence gagne)", "event yes/no (absence wins)"),
  num: T("valeur numérique (avec marge)", "numeric value (with margin)"),
  ord: T("échelle ordinale", "ordinal scale")
};
/** Composantes à partir de la spécification : { kind, v (valeur ou statut), t (délai), level (modalité « évènement »), hb (plus élevé = mieux), margin, label }. */
function wrComps(data, rows, comps) {
  return comps
    .filter(c => c.v || c.t)
    .map(c => {
      const lvOf = v => {
        const vi = varInfo(data, v);
        return levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
      };
      if (c.kind === "tte") {
        const ev = c.level || mainLevel(data, c.v, rows);
        const term = c.term === true;
        const e = rows.map(r => (isMissing(r[c.v]) ? NaN : +(String(r[c.v]) === ev)));
        /* évènement terminal : un patient sans évènement et sans délai renseigné est sans évènement sur toute la fenêtre (meilleur qu'un patient décédé) */
        return {
          type: "tte",
          terminal: term,
          t: rows.map((r, i) => {
            const v = num(r[c.t]);
            return term && e[i] === 0 && !isFinite(v) ? 1e300 : v;
          }),
          ev: e,
          label:
            c.label || `${vLabel(data, c.v)} (${T("délai", "time")} : ${vLabel(data, c.t)})${term ? T(", terminal", ", terminal") : ""}`
        };
      }
      if (c.kind === "bin") {
        const ev = c.level || mainLevel(data, c.v, rows);
        return {
          type: "bin",
          x: rows.map(r => (isMissing(r[c.v]) ? NaN : +(String(r[c.v]) === ev))),
          bad: c.good ? false : true,
          label: c.label || `${vLabel(data, c.v)} = ${ev}`
        };
      }
      if (c.kind === "ord" && vNature(data, c.v) !== "continue") {
        const lv = lvOf(c.v);
        return {
          type: "num",
          x: rows.map(r => (isMissing(r[c.v]) ? NaN : lv.indexOf(String(r[c.v])))),
          higherBetter: c.hb !== false,
          margin: 0,
          label: c.label || `${vLabel(data, c.v)} (${lv.join(" < ")})`
        };
      }
      return {
        type: "num",
        x: rows.map(r => num(r[c.v])),
        higherBetter: c.hb !== false,
        margin: num(c.margin) || 0,
        label: c.label || `${vLabel(data, c.v)}${num(c.margin) ? ` (${T("marge", "margin")} ${fmtN(num(c.margin), 2)})` : ""}`
      };
    });
}
/** Win ratio pondéré, stratifié, patients non classables exclus, IC par bootstrap (simple ou en grappes) ; analyses de soutien (lot 3, § 2.1). */
function aWinRatioW(spec, R, data, rows, C0, g, trtLv, ctlLv) {
  const o = spec.opts;
  const w = o.wvar ? rows.map(r => num(r[o.wvar])) : null;
  const st = o.strata ? rows.map(r => (isMissing(r[o.strata]) ? null : String(r[o.strata]))) : null;
  const opt = { weights: w, strata: st, classOnly: !!o.excl };
  const ci = o.ci || "auto";
  const useBoot = ci === "boot" || ci === "bootcl" || (ci === "auto" && (w || st));
  const cluster = ci === "bootcl" || (ci === "auto" && !!st);
  const B = Math.max(50, Math.min(5000, Math.round(num(o.B) || 500)));
  const seed = Math.round(num(o.seed) || 20261202);
  const W = useBoot
    ? EP.wrBoot(C0, g, { ...opt, cluster }, B, seed)
    : (() => {
        const b = EP.winRatioW(C0, g, opt);
        const a = EP.winRatio(
          C0.map(c => ({ ...c })),
          g.map((v, i) => (!opt.classOnly || EP.classable(C0, i) ? v : NaN)),
          { fs: false }
        );
        return {
          ...b,
          wrLo: a.wrLo,
          wrHi: a.wrHi,
          woLo: a.woLo,
          woHi: a.woHi,
          nbLo: a.nbLo,
          nbHi: a.nbHi,
          pWr: a.pWr,
          pNb: a.pNb,
          seLog: a.seLog
        };
      })();
  if (!(W.tot > 0)) {
    R.error = T("Aucune paire comparable (vérifiez les strates et les groupes).", "No comparable pair.");
    return R;
  }
  const pc = x => `${fmtN(x, w ? 1 : 0)} (${fmtN((100 * x) / W.tot, 1)} %)`;
  const ci3 = (v, lo, hi, k = 2) => `${fmtN(v, k)} [${fmtN(lo, k)} ; ${fmtN(hi, k)}]`;
  R.cols = [
    T("Niveau de la hiérarchie", "Hierarchy level"),
    T(`Victoires ${trtLv}`, `Wins ${trtLv}`),
    T(`Victoires ${ctlLv}`, `Wins ${ctlLv}`),
    T("Ratio au niveau", "Level ratio")
  ];
  C0.forEach((c, l) =>
    R.rows.push({
      c: [`${l + 1}. ${c.label}`, pc(W.byLevel[l].w), pc(W.byLevel[l].l), W.byLevel[l].l ? fmtN(W.byLevel[l].w / W.byLevel[l].l, 2) : "—"]
    })
  );
  R.rows.push({ c: [T("Égalités à tous les niveaux", "Ties at all levels"), pc(W.ties), "", ""], muted: true });
  R.rows.push({ c: [T("Total", "Total"), pc(W.W), pc(W.L), ""], bold: true, sep: true });
  R.rows.push({ c: [T("Win ratio [IC 95 %]", "Win ratio [95% CI]"), ci3(W.wr, W.wrLo, W.wrHi), pEq(W.pWr), ""], bold: true, p: W.pWr });
  R.rows.push({ c: [T("Win odds [IC 95 %]", "Win odds [95% CI]"), ci3(W.wo, W.woLo, W.woHi), isFinite(W.pWo) ? pEq(W.pWo) : "", ""] });
  if (isFinite(W.wo) && W.wo > 0) {
    R.evalueObj = eValue(Math.sqrt(W.wo), Math.sqrt(W.woLo), Math.sqrt(W.woHi), "wo");
  }
  R.rows.push({ c: [T("Bénéfice net de Buyse [IC 95 %]", "Buyse net benefit [95% CI]"), ci3(W.nb, W.nbLo, W.nbHi, 3), pEq(W.pNb), ""] });
  const lbl = { s: o.strata ? vLabel(data, o.strata) : "" };
  R.notes.push(
    T(
      `Comparaison de chaque patient ${trtLv} à chaque patient ${ctlLv}${st ? ` de la même strate de ${lbl.s}` : ""} selon la hiérarchie${w ? ` ; chaque paire compte le produit des poids (${vLabel(data, o.wvar)}) : victoires, défaites et égalités sont des masses` : ""} ; ${W.nt} ${trtLv} et ${W.nc} ${ctlLv} comparés (${W.nPairs} paires).`,
      `Each ${trtLv} patient compared with each ${ctlLv} patient${st ? " of the same stratum" : ""}${w ? "; each pair weighted by the product of weights" : ""}.`
    )
  );
  if (o.excl)
    R.notes.push(
      T(
        `Patients non classables exclus (statut du premier niveau inconnu, ou niveaux suivants manquants sans évènement terminal) : ${W.excl.t} ${trtLv}, ${W.excl.c} ${ctlLv}.`,
        `Unclassifiable patients excluded: ${W.excl.t} / ${W.excl.c}.`
      )
    );
  else
    R.notes.push(T("Valeur manquante = égalité au niveau (ancien comportement).", "Missing value = tie at that level (legacy behaviour)."));
  if (st) {
    R.notes.push(
      T(
        `Strates informatives (contenant les deux groupes) : ${W.info.length}${W.non.length ? ` ; non informatives : ${W.non.map(x => `${x.s} (${x.nt} ${trtLv}, ${x.nc} ${ctlLv})`).join(", ")}` : ""}.`,
        `Informative strata: ${W.info.length}; non-informative: ${W.non.map(x => x.s).join(", ")}.`
      )
    );
    if (W.non.length)
      R.warnings.push(
        T(
          `${W.non.length} strate(s) sans les deux groupes (${W.non.map(x => x.s).join(", ")}) : leurs patients ne contribuent à aucune paire.`,
          `${W.non.length} non-informative stratum(a).`
        )
      );
  }
  R.notes.push(
    useBoot
      ? T(
          `IC 95 % par bootstrap ${W.cluster ? "en grappes (strates rééchantillonnées avec remise, une strate tirée deux fois comptant comme deux strates)" : "simple (patients rééchantillonnés dans chaque groupe et chaque strate)"}, ${W.nOk} réplicats valides sur ${B}, graine ${seed}, méthode des percentiles (sur le log du win ratio et du win odds) ; p par approximation normale à partir de l'erreur-type bootstrap${w ? " ; poids gardés fixes" : ""}. Le test de Finkelstein-Schoenfeld n'est pas applicable aux analyses pondérées ou stratifiées.`,
          `Bootstrap 95% CI (${W.cluster ? "cluster" : "simple"}), ${W.nOk}/${B} replicates, seed ${seed}, percentile method.`
        )
      : T("IC 95 % asymptotiques (statistiques U, Bebu et Lachin).", "Asymptotic U-statistic CIs (Bebu–Lachin).")
  );
  if (st && w) {
    const u = EP.winRatioW(C0, g, { weights: w, classOnly: !!o.excl });
    R.wrUnstrat = u.wr;
    R.notes.push(
      T(
        `Sans stratification (mêmes poids) : win ratio ${fmtN(u.wr, 2)} ; avec stratification sur ${lbl.s} : ${fmtN(W.wr, 2)}${Math.abs(Math.log(u.wr / W.wr)) > Math.log(1.25) ? ` — l'écart signale une confusion par ${lbl.s}` : ""}.`,
        `Unstratified (same weights): WR ${fmtN(u.wr, 2)}; stratified: ${fmtN(W.wr, 2)}.`
      )
    );
  }
  if (o.support) {
    R.rows.push({ c: [T("Analyses de soutien", "Supporting analyses"), "", "", ""], bold: true, sep: true });
    if (st) {
      const u = EP.winRatioW(C0, g, { weights: w, classOnly: !!o.excl });
      R.rows.push({
        c: [T("Win ratio non stratifié (mêmes poids)", "Unstratified win ratio (same weights)"), fmtN(u.wr, 2), "", ""],
        indent: true
      });
    }
    /* ANCOVA de rang pondérée : rang global normalisé (Felker), régressé sur le traitement, effets fixes de strate, erreurs groupées par strate */
    const ok = rows.map(
      (_, i) => (g[i] === 0 || g[i] === 1) && (!o.excl || EP.classable(C0, i)) && (!w || isFinite(w[i])) && (!st || st[i] !== null)
    );
    const ii = rows.map((_, i) => i).filter(i => ok[i]);
    const sub = C0.map(c =>
      c.type === "tte" ? { ...c, t: ii.map(i => c.t[i]), ev: ii.map(i => c.ev[i]) } : { ...c, x: ii.map(i => c.x[i]) }
    );
    const sc = EP.globalRank(sub, ii.length);
    const rk = M.midranks(Array.from(sc));
    const nr = rk.map(r => (r - 0.5) / ii.length);
    const f = M.wglm(
      nr,
      ii.map(i => [1, g[i]]),
      w ? ii.map(i => w[i]) : null,
      "gaussian",
      { se: st ? "cluster" : "HC0", cluster: st ? ii.map(i => st[i]) : null, strata: st ? ii.map(i => st[i]) : null }
    );
    if (!f.error) {
      const c = f.coefs[1];
      R.rows.push({
        c: [
          T("ANCOVA de rang pondérée (rang normalisé ; < 0 : rang plus bas chez les traités)", "Weighted rank ANCOVA (normalized rank)"),
          `${fmtN(c.b, 3)} [${fmtN(c.lo, 3)} ; ${fmtN(c.hi, 3)}]`,
          pEq(c.p),
          ""
        ],
        indent: true
      });
      R.notes.push(
        T(
          "ANCOVA de rang : rang global de la hiérarchie (un rang élevé = meilleur devenir), normalisé (rang − 0,5)/n, régressé sur le traitement" +
            (st ? " avec effets fixes de strate et erreurs groupées par strate" : " avec erreurs HC0") +
            " ; une valeur > 0 favorise le groupe traité.",
          "Rank ANCOVA: global rank (higher = better), normalized; > 0 favours treatment."
        )
      );
    }
    C0.forEach((c, l) => {
      const one = EP.winRatioW([{ ...c }], g, { weights: w, strata: st, classOnly: false });
      R.rows.push({
        c: [T(`Composante ${l + 1} seule : ${c.label}`, `Component ${l + 1} alone: ${c.label}`), fmtN(one.wr, 2), "", ""],
        indent: true
      });
    });
  }
  R.wr = W;
  R.p = W.pWr;
  R.tags.add("winratio");
  R.tags.add("winratio_w");
  if (st) R.tags.add("winratio_strat");
  R.n = W.nt + W.nc;
  R.nUsed = W.nt + W.nc;
  if (R.evalueObj) {
    R.notes.push(eValueNote(R.evalueObj));
    R.tags.add("evalue");
  }
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}
function aWinRatio(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const comps = o.comps || [];
  if (!spec.group || !comps.length) {
    R.error = T(
      "Choisissez le groupe (traitement) et au moins une composante dans le concepteur.",
      "Choose the group and at least one component."
    );
    return R;
  }
  const vi = varInfo(data, spec.group);
  const tl = levels(
    vi.table,
    vi.col,
    rows.map(r => ({ [vi.col]: r[spec.group] }))
  );
  if (tl.length !== 2) {
    R.error = T("Le groupe doit avoir exactement deux modalités.", "Group must have two levels.");
    return R;
  }
  const trtLv = o.trt && tl.includes(o.trt) ? o.trt : tl.includes("Oui") ? "Oui" : tl[1];
  const ctlLv = tl.find(l => l !== trtLv);
  const g = rows.map(r => (isMissing(r[spec.group]) ? NaN : +(String(r[spec.group]) === trtLv)));
  const C0 = wrComps(data, rows, comps);
  if (!C0.length) {
    R.error = T("Composantes incomplètes.", "Incomplete components.");
    return R;
  }
  const adv = o.wvar || o.strata || o.excl || (o.ci && o.ci !== "auto" && o.ci !== "asym");
  if (adv) return aWinRatioW(spec, R, data, rows, C0, g, trtLv, ctlLv);
  const W = EP.winRatio(C0, g);
  const N = W.nt * W.nc;
  const pc = x => `${x} (${fmtN((100 * x) / N, 1)} %)`;
  R.cols = [
    T("Niveau de la hiérarchie", "Hierarchy level"),
    T(`Victoires ${trtLv}`, `Wins ${trtLv}`),
    T(`Victoires ${ctlLv}`, `Wins ${ctlLv}`),
    T("Ratio au niveau", "Level ratio")
  ];
  C0.forEach((c, l) =>
    R.rows.push({
      c: [`${l + 1}. ${c.label}`, pc(W.byLevel[l].w), pc(W.byLevel[l].l), W.byLevel[l].l ? fmtN(W.byLevel[l].w / W.byLevel[l].l, 2) : "—"]
    })
  );
  R.rows.push({ c: [T("Égalités à tous les niveaux", "Ties at all levels"), pc(W.ties), "", ""], muted: true });
  R.rows.push({ c: [T("Total", "Total"), pc(W.W), pc(W.L), ""], bold: true, sep: true });
  const ci = (v, lo, hi, k = 2) => `${fmtN(v, k)} [${fmtN(lo, k)} ; ${fmtN(hi, k)}]`;
  R.rows.push({ c: [T("Win ratio [IC 95 %]", "Win ratio [95% CI]"), ci(W.wr, W.wrLo, W.wrHi), pEq(W.pWr), ""], bold: true, p: W.pWr });
  R.rows.push({ c: [T("Win odds [IC 95 %]", "Win odds [95% CI]"), ci(W.wo, W.woLo, W.woHi), "", ""] });
  if (isFinite(W.wo) && W.wo > 0) {
    R.evalueObj = eValue(Math.sqrt(W.wo), Math.sqrt(W.woLo), Math.sqrt(W.woHi), "wo");
  }
  R.rows.push({ c: [T("Bénéfice net de Buyse [IC 95 %]", "Buyse net benefit [95% CI]"), ci(W.nb, W.nbLo, W.nbHi, 3), pEq(W.pNb), ""] });
  R.rows.push({
    c: [
      T("Probabilité DOOR (un patient traité a un meilleur devenir) [IC 95 %]", "DOOR probability [95% CI]"),
      ci(W.door, W.doorLo, W.doorHi, 3),
      "",
      ""
    ]
  });
  R.rows.push({
    c: [T("Test de Finkelstein-Schoenfeld", "Finkelstein–Schoenfeld test"), `Z = ${fmtN(W.fsZ, 2)}`, pEq(W.fsP), ""],
    p: W.fsP
  });
  R.notes.push(
    T(
      `Comparaison de chaque patient ${trtLv} (n = ${W.nt}) à chaque patient ${ctlLv} (n = ${W.nc}), soit ${N} paires, selon la hiérarchie : à chaque niveau, la paire est départagée ou passe au niveau suivant (délais comparés sur le suivi commun ; marges d'égalité pour les valeurs numériques ; valeur manquante = égalité au niveau). Win ratio de Pocock (victoires / défaites), win odds (égalités comptées pour moitié), bénéfice net de Buyse (victoires − défaites) / paires ; IC par la variance asymptotique des statistiques U (Bebu et Lachin) ; p du test de Finkelstein-Schoenfeld.`,
      `Each ${trtLv} patient compared with each ${ctlLv} patient (${N} pairs) along the hierarchy; Pocock win ratio, win odds, Buyse net benefit; U-statistic CIs; Finkelstein–Schoenfeld test.`
    )
  );
  const C = pal();
  R.plots = [
    {
      name: T("Victoires et défaites par niveau", "Wins and losses by level"),
      traces: [
        {
          type: "bar",
          orientation: "h",
          name: T(`victoires ${trtLv}`, `wins ${trtLv}`),
          y: C0.map((c, l) => `${l + 1}. ${c.label}`).reverse(),
          x: W.byLevel.map(b => (100 * b.w) / N).reverse(),
          marker: { color: C[0] }
        },
        {
          type: "bar",
          orientation: "h",
          name: T(`victoires ${ctlLv}`, `wins ${ctlLv}`),
          y: C0.map((c, l) => `${l + 1}. ${c.label}`).reverse(),
          x: W.byLevel.map(b => (-100 * b.l) / N).reverse(),
          marker: { color: C[1] }
        }
      ],
      layout: { barmode: "relative", xaxis: { title: { text: T("% des paires", "% of pairs") } }, margin: { l: 280 } }
    }
  ];
  if (R.evalueObj) {
    R.notes.push(eValueNote(R.evalueObj));
    R.tags.add("evalue");
  }
  R.wr = W;
  R.tags.add("winratio");
  R.n = W.nt + W.nc;
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}
