// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Analyses tabulaires (calcul pur, à partir d'une spécification).
   Chaque analyse renvoie un « résultat » : titre, colonnes, lignes,
   notes de bas de tableau, vérifications des conditions d'application
   (à la manière de jamovi) et étiquettes de méthodes utilisées.
   ===================================================================== */
const ANALYSES = i18nLazy(() => ({
  desc: T("Tableau descriptif (Tableau 1)", "Descriptive table (Table 1)"),
  compare: T("Comparaison de groupes (variables continues)", "Group comparison (continuous)"),
  contingency: T("Tableau de contingence", "Contingency table"),
  props: T("Proportions avec IC 95 %", "Proportions with 95% CI"),
  freq: T("Fréquences (avec emboîtement)", "Frequencies (nested)"),
  sir: T("Sensibilité aux antibiotiques (S/I/R)", "Antimicrobial susceptibility (S/I/R)"),
  missing: T("Données manquantes", "Missing data"),
  corr: T("Corrélations", "Correlations"),
  logit: T("Régression logistique (exploratoire)", "Logistic regression (exploratory)"),
  concord: T("Concordance entre deux variables", "Agreement between two variables"),
  long: T("Données longitudinales (mesures répétées)", "Longitudinal data (repeated measures)"),
  daily: T("Comparaisons jour par jour (X_J1 … X_J7 : Mann-Whitney, Holm)", "Day-by-day comparisons (Mann–Whitney, Holm)"),
  surv: T("Analyse de survie (Kaplan-Meier, log-rank, Cox)", "Survival analysis (Kaplan–Meier, log-rank, Cox)"),
  crisk: T(
    "Risques concurrents (incidence cumulée, test de Gray, Fine-Gray, Cox cause-spécifique)",
    "Competing risks (cumulative incidence, Gray, Fine–Gray, cause-specific Cox)"
  ),
  roc: T("Courbe ROC et performance diagnostique", "ROC curve and diagnostic accuracy"),
  reg: T("Régression linéaire, de Poisson ou binomiale négative", "Linear, Poisson or negative binomial regression"),
  ps: T("Score de propension (appariement ou pondération)", "Propensity score (matching or weighting)"),
  select: T("Sélection de variables (pas à pas, lasso, RFE)", "Variable selection (stepwise, lasso, RFE)"),
  predict: T(
    "Modèle prédictif (pénalisé, Firth, forêt aléatoire, boosting)",
    "Predictive model (penalized, Firth, random forest, boosting)"
  ),
  cluster: T("Classification en groupes (clusters, ACP, UMAP)", "Clustering (clusters, PCA, UMAP)"),
  impute: T("Données manquantes : mécanisme et imputation", "Missing data: mechanism and imputation"),
  subgroup: T("Analyse en sous-groupes (interaction, forest plot)", "Subgroup analysis (interaction, forest plot)"),
  winratio: T("Critère hiérarchique (win ratio, DOOR)", "Hierarchical endpoint (win ratio, DOOR)"),
  mixed: T(
    "Modèle longitudinal avancé (pente aléatoire, GEE, mixte logistique)",
    "Advanced longitudinal model (random slope, GEE, mixed logistic)"
  ),
  power: T("Nombre de sujets nécessaires / puissance", "Sample size / power"),
  manual: T("Tableau manuel (collé)", "Manual table (pasted)")
}));
/** Famille par défaut de la régression : Poisson si l'issue est un comptage (type « comptage » du Dictionnaire), sinon linéaire. */
const regFam = (data, spec, o) =>
  o.family || (spec && spec.outcome && data && vNatureFine(data, spec.outcome) === "comptage" ? "poisson" : "linear");
function prepare(spec) {
  const data = getData(spec.level || P.cible);
  let rows = applyFilters(data.rows, spec.filters);
  if (spec._excl) {
    const { v, val } = spec._excl;
    rows = rows.filter(r => isMissing(r[v]) || String(r[v]) !== val);
  }
  return { data, rows };
}
function groupsOf(data, rows, g) {
  if (!g) return null;
  const nat = vNature(data, g);
  const v = varInfo(data, g);
  const lv = levels(
    v.table,
    v.col,
    rows.map(r => ({ [v.col]: r[g] }))
  ).filter(x => rows.some(r => String(r[g]) === x));
  return { lv, nat, of: r => (isMissing(r[g]) ? null : String(r[g])) };
}
const pOf = r => (r && isFinite(r.p) ? r.p : NaN);
/** Décimales suffisantes pour que les bornes d'un IC restent distinctes (au moins « min », au plus 4). */
const adec = (lo, hi, min) => {
  const w = Math.abs(hi - lo);
  return isFinite(w) && w > 0 ? Math.min(4, Math.max(min, Math.ceil(-Math.log10(w)) + 1)) : min;
};
const padjName = m => ({ holm: "Holm", BH: T("Benjamini-Hochberg", "Benjamini–Hochberg"), bonferroni: "Bonferroni" })[m] || m;
/** Ajoute une colonne « p ajusté » juste après la colonne p, pour les lignes retenues (une par variable). */
function applyPadj(R, method, keep) {
  if (!method || method === "none") return;
  const pi = R.cols.findIndex(c => c === "p" || c === T("p", "P value"));
  if (pi < 0) return;
  const sel = R.rows.filter(r => keep(r) && isFinite(r.p));
  const adj = M.pAdjust(
    sel.map(r => r.p),
    method
  );
  sel.forEach((r, i) => (r.padj = adj[i]));
  R.cols.splice(pi + 1, 0, T(`p ajusté (${padjName(method)})`, `Adjusted P (${padjName(method)})`));
  R.rows.forEach(r => r.c.splice(pi + 1, 0, isFinite(r.padj) ? fmtP(r.padj) : ""));
  R.tags.add("padj_" + method);
  R.notes.push(
    T(
      `p ajusté : correction pour ${sel.length} comparaison${sel.length > 1 ? "s" : ""} (méthode de ${padjName(method)}).`,
      `Adjusted P: correction for ${sel.length} comparisons (${padjName(method)} method).`
    )
  );
}
/** « p = 0,03 » ou « p < 0,001 ». */
const pEq = p => (fmtP(p).startsWith("<") ? "p " : "p = ") + fmtP(p);
function mainLevel(data, id, rows) {
  const v = varInfo(data, id);
  const lv = levels(
    v.table,
    v.col,
    rows.map(r => ({ [v.col]: r[id] }))
  );
  return lv.includes("Oui") ? "Oui" : lv.includes("Yes") ? "Yes" : lv.includes("Positive") ? "Positive" : lv[lv.length - 1];
}
/** Modalité « positive » évidente d'une variable à deux modalités standard (1/0, Oui/Non, Yes/No, Positif/Négatif, Vrai/Faux) ; null sinon. */
function stdPosLevel(lv) {
  const L = lv.map(x => String(x).trim());
  const low = L.map(x => x.toLowerCase());
  if (!L.length || L.length > 2) return null;
  for (const [a, b] of [
    ["1", "0"],
    ["oui", "non"],
    ["yes", "no"],
    ["positive", "negative"],
    ["positif", "négatif"],
    ["positive", "négative"],
    ["vrai", "faux"],
    ["true", "false"],
    ["o", "n"]
  ])
    if (low.every(x => x === a || x === b) && low.includes(a)) return L[low.indexOf(a)];
  return null;
}
/** Libellé d'affichage d'une modalité (dictionnaire « code=libellé ») : « 1 » → « 1 — homme ». */
function lvShow(data, id, l) {
  if (!id) return l;
  let lab = l;
  try {
    const v = varInfo(data, id);
    lab = lvLabel(v.table, v.col, l);
  } catch (e) {
    lab = l;
  }
  return lab !== String(l) ? `${l} — ${lab}` : l;
}
function levelsOfVar(data, id, rows) {
  const v = varInfo(data, id);
  return levels(
    v.table,
    v.col,
    (rows || data.rows).map(r => ({ [v.col]: r[id] }))
  );
}
/** Modalités désignées par l'utilisateur pour dichotomiser une variable : « 1 », « 1;2 », « ≥ 3 », « <= 2 ». Renvoie la liste des modalités retenues (sous-ensemble de lv). */
function parseLevelSet(txt, lv) {
  const s = String(txt || "").trim();
  if (!s) return [];
  const m = s
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .match(/^(>=|<=|>|<)\s*(-?[\d.,]+)$/);
  if (m) {
    const k = num(m[2]);
    return lv.filter(l => {
      const v = num(l);
      return isFinite(v) && (m[1] === ">=" ? v >= k : m[1] === "<=" ? v <= k : m[1] === ">" ? v > k : v < k);
    });
  }
  const parts = s
    .split(/[;|,]/)
    .map(x => x.trim())
    .filter(Boolean);
  return lv.filter(l => parts.includes(String(l)));
}
function isNormalAll(arrs) {
  const sws = arrs.map(a => S.shapiroWilk(a));
  const ok = sws.every(s => (isFinite(s.p) ? s.p >= SET.alpha : false));
  return { normal: ok, sws };
}
function contLabel(useMean) {
  return useMean ? T("moyenne ± ET", "mean ± SD") : T("médiane [IQR]", "median [IQR]");
}
function fmtCont(a, useMean, d) {
  const D = S.describe(a);
  if (!D.n) return "—";
  return useMean
    ? `${fmtN(D.mean, d)} ± ${fmtN(D.sd, d)}`
    : `${fmtN(D.median, d)} [${fmtN(D.q1, d)} ; ${fmtN(D.q3, d)}]`.replace(" ; ", SET.lang === "fr" ? " ; " : "–");
}

/** Analyses lourdes sur de grands effectifs (imputation multiple, modèles mixtes) : résultat mis en cache tant que la spécification et les données sont inchangées. */
const AN_CACHE = new Map();
function heavySpec(sp) {
  const t = P.tables[sp.level || P.cible];
  const n = t ? t.rows.length : 0;
  const o = sp.opts || {};
  return (
    (o.mi && n > 3000) ||
    (sp.type === "mixed" && (o.model || "lmm_rs") !== "gee" && n > 8000) ||
    (sp.type === "select" && (n > 20000 || (num(o.boot) > 0 && n > 2000))) ||
    (sp.type === "predict" && (n > 5000 || ["rf", "gb"].includes(o.model))) ||
    (sp.type === "cluster" && (n > 2000 || (o.proj || "both") !== "pca" || num(o.stab) > 0)) ||
    (sp.type === "impute" && n > 3000) ||
    (sp.type === "winratio" && n > 3000) ||
    (sp.type === "crisk" && n > 5000) ||
    (!!o.loco && LOCO_TYPES.includes(sp.type))
  );
}
function dataVer() {
  let cv = 0;
  for (const k in COLVER) cv += COLVER[k];
  return [
    dvCur(),
    P.log.length,
    cv,
    P.order.map(n => P.tables[n].rows.length + ":" + P.tables[n].cols.length).join(","),
    P.dico.map(d => (d.Nature || "") + "¦" + (d.Valeurs_autorisees || "") + "¦" + (d.Libelle_FR || "") + "¦" + (d.Unite || "")).join("‖"),
    (P.calcs || []).length,
    SET.lang,
    SET.alpha,
    SET.welch,
    SET.dec
  ].join("|");
}
/** Durée du dernier calcul par type d'analyse (ms) : au-delà de 0,5 s, l'écran Tableaux passe en calcul à la demande. */
const AN_MS = new Map();
/** Cache des analyses longues : au plus 60 résultats, les plus anciens sont retirés en premier. */
function anCacheSet(k, r) {
  AN_CACHE.delete(k);
  AN_CACHE.set(k, r);
  while (AN_CACHE.size > 60) AN_CACHE.delete(AN_CACHE.keys().next().value);
}
function cachedAnalysis(spec) {
  const k = JSON.stringify(spec) + "§" + dataVer();
  return AN_CACHE.get(k) || null;
}
/** Toute analyse de plus de 0,2 s est mise en cache par signature (type, variables, filtres, options, version des données). */
function runAnalysis(spec) {
  const k = JSON.stringify(spec) + "§" + dataVer();
  const c = AN_CACHE.get(k);
  if (c) return c;
  const t0 = (typeof performance !== "undefined" ? performance : Date).now();
  const r = runAnalysis0(spec);
  const ms = (typeof performance !== "undefined" ? performance : Date).now() - t0;
  if (spec.type) AN_MS.set(spec.type, ms);
  if (heavySpec(spec) || ms > 200) anCacheSet(k, r);
  return r;
}
function runAnalysis0(spec) {
  try {
    const f = {
      daily: aDaily,
      desc: aDesc,
      compare: aCompare,
      contingency: aCont,
      props: aProps,
      freq: aFreq,
      sir: aSir,
      missing: aMissing,
      corr: aCorr,
      logit: aLogit,
      concord: aConcord,
      manual: aManual,
      long: aLong,
      surv: aSurv,
      crisk: aCrisk,
      roc: aRoc,
      reg: aReg,
      ps: aPS,
      power: aPower,
      mixed: aMixed,
      select: aSelect,
      predict: aPredict,
      cluster: aCluster,
      impute: aImpute,
      subgroup: aSubgroup,
      winratio: aWinRatio
    }[spec.type];
    if (!f) throw new Error(T("type d'analyse inconnu : ", "unknown analysis type: ") + spec.type);
    if (!["manual", "power"].includes(spec.type) && spec.level && !P.tables[spec.level])
      throw new Error(
        T(
          `la table « ${spec.level} » n'existe plus dans ce projet : choisissez un autre niveau d'analyse.`,
          `table "${spec.level}" no longer exists.`
        )
      );
    const R0 =
      spec.opts && spec.opts.useMI && typeof miOn === "function" && miOn() && ["reg", "logit", "ps", "winratio"].includes(spec.type)
        ? miPooled(spec)
        : f(spec);
    if (
      spec.opts &&
      spec.opts.loco &&
      !spec._excl &&
      !R0.error &&
      typeof locoAdd === "function" &&
      LOCO_TYPES.includes(spec.type) &&
      !spec.opts.useMI
    )
      locoAdd(R0, spec);
    if (spec.sens && !R0.error) {
      R0.tags.add("sens");
      R0.notes.push(T(`Analyse de sensibilité : ${spec.sens.label}.`, `Sensitivity analysis: ${spec.sens.label}.`));
    }
    try {
      if (typeof qcBuild === "function" && !R0.error) qcBuild(R0, spec);
    } catch (e) {
      console.warn("contrôle qualité", e);
    }
    return R0;
  } catch (e) {
    console.error(e);
    return { title: spec.title || ANALYSES[spec.type], cols: [], rows: [], notes: [], error: String(e.message || e), tags: [] };
  }
}
function baseRes(spec, data, rows) {
  return {
    title: spec.title || ANALYSES[spec.type],
    cols: [],
    rows: [],
    notes: [],
    checks: null,
    tags: new Set(),
    warnings: [],
    n: rows.length,
    level: data.level,
    filterText: filterText(data, spec.filters)
  };
}
function decide(cont, groups) {
  // choix du test et de la présentation pour une variable continue
  const arrs = groups.map(g => g.filter(isFinite));
  const enough = arrs.every(a => a.length >= 3);
  const { normal, sws } = enough ? isNormalAll(arrs) : { normal: false, sws: arrs.map(a => S.shapiroWilk(a)) };
  return { normal, sws, enough };
}
const swCell = s =>
  isFinite(s.p)
    ? fmtP(s.p)
    : s.note === "n > 5000"
      ? T("n > 5000 (non testé)", "n > 5000 (not tested)")
      : s.note === "valeurs constantes"
        ? T("constante", "constant")
        : "n < 3";
/** Test de comparaison de moyennes pour des groupes compatibles avec la normalité :
 *  2 groupes → Student si Levene (Brown-Forsythe) non significatif, Welch sinon (ou Welch toujours selon le réglage) ;
 *  > 2 groupes → ANOVA à un facteur ou ANOVA de Welch selon la même règle. */
function meanTestFor(gN) {
  const lev = S.levene(gN);
  const hetero = SET.welch === true || SET.welch === "1" || (isFinite(lev.p) && lev.p < SET.alpha);
  if (gN.length === 2) {
    const t = S.tTest(gN[0], gN[1], hetero);
    return { test: hetero ? "welch" : "student", p: t.p, r: t, lev };
  }
  const a = hetero ? S.welchAnova(gN) : S.anova(gN);
  return { test: hetero ? "welch_anova" : "anova", p: a.p, r: a, lev };
}

/* ---------- 1. Tableau descriptif ---------- */
/** Test de tendance de Cochran-Armitage (comme R prop.trend.test, scores 0, 1, 2…) : x = évènements par modalité ordonnée, n = effectifs. */
function caTrend(x, n, score) {
  const k = x.length;
  const s = score || x.map((_, i) => i);
  const N = S.sum(n),
    X = S.sum(x);
  if (!(N > 0) || X === 0 || X === N) return { chi2: NaN, p: NaN };
  const pb = X / N;
  let T0 = 0,
    a = 0,
    b = 0;
  for (let i = 0; i < k; i++) {
    T0 += s[i] * (x[i] - n[i] * pb);
    a += n[i] * s[i] * s[i];
    b += n[i] * s[i];
  }
  const V = pb * (1 - pb) * (a - (b * b) / N);
  const chi2 = V > 0 ? (T0 * T0) / V : NaN;
  return { chi2, p: isFinite(chi2) ? 1 - S.pchisq(chi2, 1) : NaN, df: 1 };
}
function aDesc(spec) {
  if ((spec.opts || {}).wvar) return aDescW(spec);
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = spec.opts || {};
  const d = o.dec ?? SET.dec;
  const G = groupsOf(data, rows, spec.group);
  let gl = G ? G.lv : [];
  if (G && Array.isArray(o.levels) && o.levels.length) {
    const keep = gl.filter(l => o.levels.includes(l));
    if (keep.length) gl = keep;
  }
  const gRows = G ? gl.map(l => rows.filter(r => G.of(r) === l)) : [];
  const glAll = G ? G.lv : [];
  if (G && gl.length < glAll.length)
    R.notes.push(
      T(
        `Groupes présentés et comparés : ${gl.join(", ")} (sur ${glAll.length} modalités de « ${vLabel(data, spec.group)} »).`,
        `Groups shown and compared: ${gl.join(", ")}.`
      )
    );
  if (spec.group && gl.length < 2)
    R.warnings.push(
      T("La variable de regroupement « ", 'Grouping variable "') +
        spec.group +
        T(
          " » a moins de deux modalités renseignées : tableau présenté sans comparaison.",
          '" has fewer than two observed levels: no comparison.'
        )
    );
  R.cols = [T("Caractéristique", "Characteristic")];
  if (!G || o.overall !== false) R.cols.push(`${T("Cohorte globale", "Overall")} (N = ${rows.length})`);
  gl.forEach((l, i) => R.cols.push(`${lvShow(data, spec.group, l)} (n = ${gRows[i].length})`));
  const showP = G && gl.length >= 2 && o.showP !== false;
  if (showP) R.cols.push(T("p", "P value"));
  const showES = G && gl.length >= 2 && !!o.effect;
  if (showES) R.cols.push(T("Taille d'effet", "Effect size"));
  const showSMD = G && gl.length === 2 && o.smd;
  if (showSMD) R.cols.push(T("DMS", "SMD"));
  const esCont = (gN, normal) => {
    const v = gN.filter(a => a.filter(isFinite).length >= 2);
    if (v.length < 2) return "—";
    if (v.length === 2) return normal ? "d = " + fmtN(S.cohenD(v[0], v[1]), 2) : "r<sub>rb</sub> = " + fmtN(S.rankBiserial(v[0], v[1]), 2);
    return normal ? "η² = " + fmtN(S.etaSq(v), 3) : "ε² = " + fmtN(S.epsilonSq(v), 3);
  };
  const esTab = tab => {
    const V = S.cramerV(tab);
    return isFinite(V) ? "V = " + fmtN(V, 2) : "—";
  };
  R.tags.add("desc");
  const checks = [];
  const testsUsed = new Set();
  for (const v of spec.vars) {
    const nat = vNature(data, v);
    const lab = vLabel(data, v) + (vUnitX(data, v) ? `, ${vUnitX(data, v)}` : "");
    const all = rows.map(r => r[v]);
    if (all.every(isMissing)) {
      const nc = (!G || o.overall !== false ? 1 : 0) + gRows.length;
      R.rows.push({
        c: [lab, ...Array(nc).fill(T("aucune donnée", "no data")), ...(showP ? ["—"] : [])],
        v,
        muted: true
      }); /* audit ST-03 */
      R.warnings.push(
        T(
          `${vLabel(data, v)} : aucune valeur renseignée dans la population analysée.`,
          `${vLabel(data, v)}: no value in the analysed population.`
        )
      );
      continue;
    }
    if (nat === "continue") {
      const allN = all.map(num);
      const gN = gRows.map(g => g.map(r => num(r[v])));
      const dec = decide(true, G ? gN : [allN]);
      const useMean = o.cont === "mean" ? true : o.cont === "median" ? false : dec.normal;
      R.tags.add("shapiro");
      const row = [`${lab}, ${contLabel(useMean)}`];
      if (!G || o.overall !== false) row.push(fmtCont(allN.filter(isFinite), useMean, d));
      gN.forEach(a => row.push(fmtCont(a.filter(isFinite), useMean, d)));
      let test = null,
        p = NaN;
      if (showP) {
        const valid = gN.filter(a => a.filter(isFinite).length >= 2);
        if (valid.length >= 2) {
          if (dec.normal) {
            const mt = meanTestFor(valid.length === gN.length ? gN : gN.filter(a => a.filter(isFinite).length >= 2));
            p = mt.p;
            test = mt.test;
          } else if (gl.length === 2) {
            p = S.mannWhitney(gN[0], gN[1]).p;
            test = "mwu";
          } else {
            p = S.kruskal(gN).p;
            test = "kruskal";
          }
          if (valid.length < gN.length)
            R.warnings.push(
              T(
                `« ${vLabel(data, v)} » : un groupe a moins de 2 valeurs renseignées ; le test porte sur les ${valid.length} autres groupes.`,
                `"${vLabel(data, v)}": a group has < 2 values; test on the other ${valid.length} groups.`
              )
            );
          testsUsed.add(test);
          R.tags.add(test);
        }
        row.push(fmtP(p));
      }
      if (showES) {
        row.push(esCont(gN, dec.normal));
        R.tags.add("effect");
      }
      if (showSMD) {
        row.push(smdCell(S.smd(gN[0], gN[1])));
        R.tags.add("smd");
      }
      R.rows.push({ c: row, v, p });
      const lev = G && gl.length >= 2 ? S.levene(gN) : null;
      if (lev) R.tags.add("levene");
      checks.push([
        vLabel(data, v),
        ...(G ? dec.sws.map(swCell) : [isFinite(dec.sws[0].p) ? fmtP(dec.sws[0].p) : swCell(dec.sws[0])]),
        lev ? fmtP(lev.p) : "—",
        useMean ? T("normale → moyenne ± ET", "normal → mean ± SD") : T("non normale → médiane [IQR]", "non-normal → median [IQR]"),
        test ? testName(test) : "—"
      ]);
    } else if (["binaire", "nominale", "ordinale"].includes(nat)) {
      const vi = varInfo(data, v);
      const lv = levels(
        vi.table,
        vi.col,
        rows.map(r => ({ [vi.col]: r[v] }))
      );
      const nonMiss = all.filter(x => !isMissing(x)).length;
      const cell = (subset, lev) => {
        const n = subset.filter(r => !isMissing(r[v])).length;
        const k = subset.filter(r => String(r[v]) === lev).length;
        return n ? `${k} (${fmtPct(k, n, d)})` : "—";
      };
      /* variable ordinale (A22) : test fondé sur l'ordre (Mann-Whitney / Kruskal-Wallis sur les rangs des modalités, ou tendance de Cochran-Armitage) ; χ² si choisi ou pour les analyses enregistrées avant cette option */
      const ordT = nat === "ordinale" && lv.length > 2 ? o.ordTest || "chi2" : "chi2";
      let p = NaN,
        test = null;
      if (showP) {
        const tab = lv.map(l => gRows.map(g => g.filter(r => String(r[v]) === l).length));
        if (ordT === "mwu" || (ordT === "trend" && gl.length !== 2)) {
          const sc = gRows.map(g => g.filter(r => !isMissing(r[v]) && lv.includes(String(r[v]))).map(r => lv.indexOf(String(r[v]))));
          const ok2 = sc.filter(a => a.length);
          if (ok2.length >= 2) {
            if (gl.length === 2 && sc.every(a => a.length)) {
              p = S.mannWhitney(sc[0], sc[1]).p;
              test = "mwu";
            } else {
              p = S.kruskal(ok2).p;
              test = "kruskal";
            }
            R.tags.add("ord_rank");
          }
        } else if (ordT === "trend") {
          const tr = caTrend(
            tab.map(r => r[0]),
            tab.map(r => r[0] + r[1])
          );
          p = tr.p;
          test = "ca_trend";
        } else {
          const ct = S.contingencyTest(tab);
          p = ct.p;
          test = ct.test;
        }
        if (test) {
          testsUsed.add(test);
          R.tags.add(test);
        }
      }
      const esC = showES ? esTab(lv.map(l => gRows.map(g => g.filter(r => String(r[v]) === l).length))) : "";
      if (showES) R.tags.add("cramer");
      if (nat === "binaire" && lv.length <= 2) {
        const ml = mainLevel(data, v, rows);
        const row = [`${lab}${lv.length === 2 && !["Oui", "Yes"].includes(ml) ? " = " + lvShow(data, v, ml) : ""}, n (%)`];
        if (!G || o.overall !== false) row.push(cell(rows, ml));
        gRows.forEach(g => row.push(cell(g, ml)));
        if (showP) row.push(fmtP(p));
        if (showES) row.push(esC);
        if (showSMD) {
          const a = gRows[0].filter(r => !isMissing(r[v])).map(r => +(String(r[v]) === ml)),
            b = gRows[1].filter(r => !isMissing(r[v])).map(r => +(String(r[v]) === ml));
          row.push(smdCell(S.smd(a, b, true)));
        }
        R.rows.push({ c: row, v, p });
      } else {
        const head = [`${lab}, n (%)`];
        for (let i = 1; i < R.cols.length; i++) head.push("");
        if (showP) head[R.cols.length - 1 - (showSMD ? 1 : 0) - (showES ? 1 : 0)] = fmtP(p);
        if (showES) head[R.cols.length - 1 - (showSMD ? 1 : 0)] = esC;
        if (showSMD) {
          const pr = g => {
            const k = g.filter(r => !isMissing(r[v]));
            return lv.map(l => (k.length ? k.filter(r => String(r[v]) === l).length / k.length : NaN));
          };
          head[R.cols.length - 1] = smdCell(ydSMD(pr(gRows[0]), pr(gRows[1])));
          R.tags.add("smd");
          R.tags.add("smd_yd");
        }
        R.rows.push({ c: head, v, bold: true, p });
        lv.forEach(l => {
          const row = [lvShow(data, v, l)];
          if (!G || o.overall !== false) row.push(cell(rows, l));
          gRows.forEach(g => row.push(cell(g, l)));
          if (showP) row.push("");
          if (showES) row.push("");
          if (showSMD) row.push("");
          R.rows.push({ c: row, indent: true });
        });
      }
      if (G && showP) {
        const tab = lv.map(l => gRows.map(g => g.filter(r => String(r[v]) === l).length));
        const ch = S.chi2(tab.filter(r => S.sum(r) > 0));
        checks.push([
          vLabel(data, v),
          ...gl.map(() => "—"),
          "—",
          `${T("effectif attendu minimal", "min expected")} ${fmtN(ch.minExpected, 1)}`,
          test ? testName(test) : "—"
        ]);
      }
      if (o.missing !== false && nonMiss < rows.length) {
        const row = [T("Données manquantes, n", "Missing, n")];
        if (!G || o.overall !== false) row.push(String(rows.length - nonMiss));
        gRows.forEach(g => row.push(String(g.filter(r => isMissing(r[v])).length)));
        if (showP) row.push("");
        if (showES) row.push("");
        if (showSMD) row.push("");
        R.rows.push({ c: row, indent: true, muted: true });
      }
      continue;
    } else if (nat === "date") {
      const ds = all
        .map(toDate)
        .filter(Boolean)
        .sort((a, b) => a - b);
      const row = [lab + T(", période", ", range")];
      if (!G || o.overall !== false) row.push(ds.length ? `${isoDate(ds[0])} → ${isoDate(ds[ds.length - 1])}` : "—");
      gRows.forEach(() => row.push(""));
      if (showP) row.push("");
      if (showES) row.push("");
      if (showSMD) row.push("");
      R.rows.push({ c: row, v });
    } else continue;
    const miss = all.filter(isMissing).length;
    if (o.missing !== false && miss) {
      const row = [T("Données manquantes, n", "Missing, n")];
      if (!G || o.overall !== false) row.push(String(miss));
      gRows.forEach(g => row.push(String(g.filter(r => isMissing(r[v])).length)));
      if (showP) row.push("");
      if (showES) row.push("");
      if (showSMD) row.push("");
      R.rows.push({ c: row, indent: true, muted: true });
    }
  }
  R.notes.push(
    T(
      "Variables continues : moyenne ± écart-type si la distribution est compatible avec la normalité (Shapiro-Wilk, p ≥ 0,05 dans chaque groupe), médiane [intervalle interquartile] sinon ; variables qualitatives : n (%) sur les données disponibles.",
      "Continuous variables: mean ± SD when compatible with normality (Shapiro–Wilk P ≥ 0.05 in every group), otherwise median [interquartile range]; categorical variables: n (%) of available data."
    )
  );
  if (showP && testsUsed.size)
    R.notes.push(
      T("Tests : ", "Tests: ") +
        [...testsUsed].map(testName).join(" ; ") +
        T(`. Tests bilatéraux, seuil ${fmtN(SET.alpha, 2)}.`, `. Two-sided tests, α = ${SET.alpha}.`)
    );
  if (showP && (testsUsed.has("student") || testsUsed.has("welch") || testsUsed.has("anova") || testsUsed.has("welch_anova")))
    R.notes.push(
      SET.welch === true
        ? T(
            "Variables normales : test de Welch (variances non supposées égales) dans tous les cas.",
            "Normal variables: Welch test throughout."
          )
        : T(
            "Variables normales : Student ou ANOVA si les variances sont homogènes (Levene centré sur la médiane, p ≥ 0,05), Welch sinon.",
            "Normal variables: Student/ANOVA if variances are homogeneous (median-centred Levene), Welch otherwise."
          )
    );
  if (checks.some(c => c.some(x => String(x).startsWith("n > 5000"))))
    R.notes.push(
      T(
        "Normalité non testée au-delà de 5 000 observations par groupe (Shapiro-Wilk non défini) : variables présentées en médiane [IQR] avec tests non paramétriques.",
        "Normality not tested above 5,000 per group: median [IQR] and non-parametric tests."
      )
    );
  if (showES)
    R.notes.push(
      T(
        "Taille d'effet : d de Cohen (2 groupes, distribution normale) ou corrélation bisériale de rang r_rb (sinon) ; η² (3 groupes ou plus, normale) ou ε² (sinon) ; V de Cramér pour les variables qualitatives. Repères usuels : d ≈ 0,2 petit, 0,5 moyen, 0,8 grand ; r_rb et V ≈ 0,1 petit, 0,3 moyen, 0,5 grand ; η² et ε² ≈ 0,01 petit, 0,06 moyen, 0,14 grand.",
        "Effect size: Cohen's d or rank-biserial r (2 groups), η² or ε² (3+ groups), Cramér's V (categorical)."
      )
    );
  if (showSMD) R.notes.push(T("DMS : différence moyenne standardisée (valeur absolue).", "SMD: absolute standardized mean difference."));
  if (R.filterText) {
    R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
    R.tags.add("filter");
  }
  if (showP) applyPadj(R, o.padj, r => r.v !== undefined);
  if (G)
    R.checks = {
      title: T("Conditions d'application", "Assumption checks"),
      cols: [
        T("Variable", "Variable"),
        ...gl.map(l => "Shapiro-Wilk p — " + l),
        "Levene p",
        T("Présentation", "Presentation"),
        T("Test", "Test")
      ],
      rows: checks
    };
  else
    R.checks = {
      title: T("Normalité", "Normality"),
      cols: [T("Variable", "Variable"), "Shapiro-Wilk p", "Levene p", T("Présentation", "Presentation"), T("Test", "Test")],
      rows: checks
    };
  R.groupLabel = G ? vLabel(data, spec.group) : null;
  return R;
}
const smdCell = v => (v === Infinity || v === -Infinity ? "∞" : fmtN(Math.abs(v), 2));
function testName(t) {
  return (
    {
      ca_trend: T("tendance de Cochran-Armitage", "Cochran–Armitage trend test"),
      student: T("t de Student", "Student t test"),
      welch: T("t de Welch", "Welch t test"),
      mwu: T("Mann-Whitney", "Mann–Whitney U"),
      anova: T("ANOVA à un facteur", "one-way ANOVA"),
      kruskal: "Kruskal-Wallis",
      welch_anova: T("ANOVA de Welch", "Welch ANOVA"),
      paired_t: T("t apparié", "paired t test"),
      wilcoxon: T("rangs signés de Wilcoxon", "Wilcoxon signed-rank"),
      mcnemar: "McNemar",
      cochran: T("Q de Cochran", "Cochran's Q"),
      friedman: "Friedman",
      logrank: T("log-rank", "log-rank"),
      cox: T("modèle de Cox", "Cox model"),
      rm_anova: T("ANOVA à mesures répétées", "repeated-measures ANOVA"),
      lmm: T("modèle linéaire mixte (intercept aléatoire, REML)", "linear mixed model (random intercept, REML)"),
      chi2: T("Chi-2 de Pearson", "Pearson χ²"),
      fisher: T("exact de Fisher", "Fisher exact"),
      fisher_mc: T("exact de Fisher (Monte-Carlo, 10 000 tirages)", "Fisher exact (Monte Carlo, 10,000 draws)")
    }[t] || t
  );
}

/* ---------- 2. Comparaison de groupes ---------- */
function aCompare(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const G = groupsOf(data, rows, spec.group);
  if (!G) {
    R.error = T("Choisissez une variable de groupe.", "Choose a grouping variable.");
    return R;
  }
  const gl = G.lv;
  const two = gl.length === 2;
  const o = spec.opts || {};
  const d = o.dec ?? 2;
  R.cols = [
    T("Variable", "Variable"),
    ...gl.map(l => `${l} : n ; ${T("moy. ± ET", "mean ± SD")} ; ${T("méd. [IQR]", "med [IQR]")}`),
    T("Test", "Test"),
    T("Statistique", "Statistic"),
    "p",
    T("Taille d'effet", "Effect size"),
    two ? T("Différence des moyennes [IC 95 %]", "Mean difference [95% CI]") : ""
  ].filter(Boolean);
  const checks = [];
  for (const v of spec.vars) {
    const gN = gl.map(l =>
      rows
        .filter(r => G.of(r) === l)
        .map(r => num(r[v]))
        .filter(isFinite)
    );
    const dec = decide(true, gN);
    const lev = S.levene(gN);
    let test = o.test && o.test !== "auto" ? o.test : dec.normal ? meanTestFor(gN).test : two ? "mwu" : "kruskal";
    if (!two && (test === "student" || test === "welch")) test = test === "welch" ? "welch_anova" : "anova";
    if (two && (test === "anova" || test === "welch_anova")) test = test === "welch_anova" ? "welch" : "student";
    let st = "—",
      p = NaN,
      es = "—",
      diff = "—";
    if (gN.every(a => a.length >= 2)) {
      if (test === "student" || test === "welch") {
        const t = S.tTest(gN[0], gN[1], test === "welch");
        st = `t(${fmtN(t.df, 1)}) = ${fmtN(t.t, 2)}`;
        p = t.p;
        es = "d = " + fmtN(S.cohenD(gN[0], gN[1]), 2);
        diff = `${fmtN(t.diff, d)} [${fmtN(t.ciLo, d)} ; ${fmtN(t.ciHi, d)}]`;
      } else if (test === "mwu") {
        const m = S.mannWhitney(gN[0], gN[1]);
        st = "U = " + fmtN(m.U, 1);
        p = m.p;
        es = "r<sub>rb</sub> = " + fmtN(S.rankBiserial(gN[0], gN[1]), 2);
      } else if (test === "anova") {
        const a = S.anova(gN);
        st = `F(${a.df1}, ${a.df2}) = ${fmtN(a.F, 2)}`;
        p = a.p;
        es = "η² = " + fmtN(S.etaSq(gN), 3);
      } else if (test === "welch_anova") {
        const a = S.welchAnova(gN);
        st = `F(${a.df1}, ${fmtN(a.df2, 1)}) = ${fmtN(a.F, 2)}`;
        p = a.p;
        es = "η² = " + fmtN(S.etaSq(gN), 3);
      } else {
        const k = S.kruskal(gN);
        st = `H(${k.df}) = ${fmtN(k.H, 2)}`;
        p = k.p;
        es = "ε² = " + fmtN(S.epsilonSq(gN), 3);
      }
      R.tags.add(test);
    } else {
      st = T("non réalisable", "not computable");
      R.warnings.push(
        T(
          `${vLabel(data, v)} : test non réalisable, moins de 2 valeurs dans au moins un groupe (${gl.filter((l, i) => gN[i].length < 2).join(", ")}).`,
          `${vLabel(data, v)}: test not computable, fewer than 2 values in a group.`
        )
      );
    } /* audit ST-02 */
    const cells = gN.map(a => {
      const D = S.describe(a);
      return D.n ? `${D.n} ; ${fmtN(D.mean, d)} ± ${fmtN(D.sd, d)} ; ${fmtN(D.median, d)} [${fmtN(D.q1, d)} ; ${fmtN(D.q3, d)}]` : "—";
    });
    R.rows.push({ c: [vLabel(data, v), ...cells, testName(test), st, fmtP(p), es, ...(two ? [diff] : [])], v, p });
    const ph = o.posthoc || "sig";
    if (!two && ph !== "none" && isFinite(p) && (ph === "always" || p < SET.alpha) && gN.every(a => a.length >= 2)) {
      const pairs =
        test === "kruskal" ? M.dunn(gN, gl, o.phadj || "holm") : test === "welch_anova" ? M.gamesHowell(gN, gl) : M.tukeyHSD(gN, gl);
      const pm = pairs[0] ? pairs[0].method : "";
      R.tags.add(pm === "dunn" ? "dunn_" + (o.phadj || "holm") : pm);
      pairs.forEach(q =>
        R.rows.push({
          c: [
            `${q.a} vs ${q.b}`,
            ...gl.map(() => ""),
            pm === "dunn"
              ? T(`Dunn (${padjName(o.phadj || "holm")})`, `Dunn (${padjName(o.phadj || "holm")})`)
              : pm === "tukey"
                ? "Tukey HSD"
                : "Games-Howell",
            pm === "dunn" ? `z = ${fmtN(q.z, 2)}` : `Δ = ${fmtN(q.diff, d)} [${fmtN(q.lo, d)} ; ${fmtN(q.hi, d)}]`,
            fmtP(q.p),
            "",
            ...(two ? [""] : [])
          ],
          indent: true,
          muted: false,
          ph: true,
          pp: q.p
        })
      );
    }
    checks.push([
      vLabel(data, v),
      ...dec.sws.map(swCell),
      fmtP(lev.p),
      dec.normal ? T("normalité non rejetée", "normality not rejected") : T("normalité rejetée ou n < 3", "normality rejected or n < 3")
    ]);
  }
  R.tags.add("shapiro");
  R.tags.add("levene");
  R.tags.add("effect");
  if (R.rows.some(r => r.ph))
    R.notes.push(
      T(
        `Comparaisons deux à deux (lignes en retrait) ${(o.posthoc || "sig") === "always" ? "pour chaque variable" : `lorsque le test global est significatif (p < ${fmtN(SET.alpha, 2)})`} : Tukey HSD après ANOVA, Games-Howell après ANOVA de Welch (p ajustés sur la loi de l'étendue studentisée, Δ : différence des moyennes et IC 95 % simultanés) ; Dunn après Kruskal-Wallis (p ajustés par la méthode de ${padjName(o.phadj || "holm")}).`,
        `Pairwise comparisons (indented rows) ${(o.posthoc || "sig") === "always" ? "for every variable" : "when the global test was significant"}: Tukey HSD after ANOVA, Games–Howell after Welch ANOVA (studentized range adjusted P, Δ: mean difference with simultaneous 95% CI); Dunn after Kruskal–Wallis (${padjName(o.phadj || "holm")} adjusted P).`
      )
    );
  applyPadj(R, o.padj, r => !r.ph);
  R.checks = {
    title: T("Conditions d'application", "Assumption checks"),
    cols: [
      T("Variable", "Variable"),
      ...gl.map(l => "Shapiro-Wilk p — " + l),
      T("Levene (Brown-Forsythe) p", "Levene (Brown–Forsythe) P"),
      T("Conclusion", "Conclusion")
    ],
    rows: checks
  };
  R.notes.push(
    T(
      "Test choisi automatiquement : paramétrique si la normalité n'est rejetée dans aucun groupe (Shapiro-Wilk, α = 0,05), non paramétrique sinon ; parmi les tests paramétriques, Student ou ANOVA si les variances sont homogènes (Levene centré sur la médiane), Welch sinon. Taille d'effet : d de Cohen, corrélation bisériale de rang, η² ou ε².",
      "Test chosen automatically (parametric if normality is not rejected in any group; Welch when Levene is significant). Effect sizes: Cohen d, rank-biserial r, η² or ε²."
    )
  );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 3. Contingence ---------- */
function aCont(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const [rv, cv] = [spec.vars[0], spec.group];
  if (!rv || !cv) {
    R.error = T("Choisissez une variable en ligne et une en colonne.", "Choose row and column variables.");
    return R;
  }
  const ri = varInfo(data, rv),
    ci = varInfo(data, cv);
  const rl = levels(
      ri.table,
      ri.col,
      rows.map(r => ({ [ri.col]: r[rv] }))
    ),
    cl = levels(
      ci.table,
      ci.col,
      rows.map(r => ({ [ci.col]: r[cv] }))
    );
  const sub = rows.filter(r => !isMissing(r[rv]) && !isMissing(r[cv]));
  R.nUsed = sub.length;
  const tab = rl.map(a => cl.map(b => sub.filter(r => String(r[rv]) === a && String(r[cv]) === b).length));
  const pct = (spec.opts || {}).pct || "col";
  const tot = S.sum(tab.flat());
  R.cols = [
    vLabel(data, rv),
    ...cl.map((b, j) => `${lvShow(data, cv, b)} (n = ${S.sum(tab.map(r => r[j]))})`),
    `${T("Total", "Total")} (n = ${tot})`
  ];
  tab.forEach((r, i) =>
    R.rows.push({
      c: [
        lvShow(data, rv, rl[i]),
        ...r.map((k, j) => `${k} (${fmtPct(k, pct === "row" ? S.sum(r) : S.sum(tab.map(x => x[j])))})`),
        `${S.sum(r)} (${fmtPct(S.sum(r), tot)})`
      ]
    })
  );
  const ct = S.contingencyTest(tab);
  R.tags.add(ct.test || "chi2");
  const V = S.cramerV(tab.filter(r => S.sum(r) > 0));
  R.notes.push(
    `${pct === "row" ? T("% en ligne", "Row %") : T("% en colonne", "Column %")}. ${testName(ct.test)} : p ${fmtP(ct.p).startsWith("<") ? "" : "= "}${fmtP(ct.p)} (${ct.choix || ""}) ; ${T("V de Cramér", "Cramér's V")} = ${fmtN(V, 2)}.`
  );
  if (rl.length === 2 && cl.length === 2) {
    /* modalités explicites : modalité d'intérêt de la ligne (par défaut 1 / Oui), groupe comparé en colonne (l'autre = référence) */
    const oo = spec.opts || {};
    const ri0 = rl.includes(String(oo.rlev)) ? rl.indexOf(String(oo.rlev)) : stdPosLevel(rl) ? rl.indexOf(stdPosLevel(rl)) : 0;
    const ci0 = cl.includes(String(oo.clev)) ? cl.indexOf(String(oo.clev)) : 0;
    const a = tab[ri0][ci0],
      b = tab[ri0][1 - ci0],
      c = tab[1 - ri0][ci0],
      dd = tab[1 - ri0][1 - ci0];
    const or = S.oddsRatio(a, b, c, dd);
    const rlab = vLabel(data, rv),
      clab = vLabel(data, cv);
    R.or2x2 = { or: or.or, lo: or.ciLo, hi: or.ciHi, row: rl[ri0], rowRef: rl[1 - ri0], col: cl[ci0], colRef: cl[1 - ci0], rlab, clab };
    R.notes.push(
      T(
        `Rapport de cotes de « ${rlab} = ${rl[ri0]} » (vs ${rl[1 - ri0]}), ${clab} = ${cl[ci0]} vs ${clab} = ${cl[1 - ci0]} (référence) : ${fmtN(or.or, 2)} [IC 95 % ${fmtN(or.ciLo, 2)} ; ${fmtN(or.ciHi, 2)}]${or.corrected ? " (correction de Haldane)" : ""}.`,
        `Odds ratio of "${rlab} = ${rl[ri0]}" (vs ${rl[1 - ri0]}), ${clab} = ${cl[ci0]} vs ${clab} = ${cl[1 - ci0]} (reference): ${fmtN(or.or, 2)} [95% CI ${fmtN(or.ciLo, 2)}; ${fmtN(or.ciHi, 2)}]${or.corrected ? " (Haldane correction)" : ""}.`
      )
    );
    R.tags.add("or");
  }
  const ch = S.chi2(tab.filter(r => S.sum(r) > 0));
  R.checks = {
    title: T("Conditions d'application", "Assumption checks"),
    cols: [T("Effectif attendu minimal", "Min expected"), T("% de cases < 5", "% cells < 5"), T("Test retenu", "Test")],
    rows: [[fmtN(ch.minExpected, 2), fmtN(100 * ch.fracLow, 0) + " %", testName(ct.test)]]
  };
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.tags.add("cramer");
  return R;
}

/* ---------- 4. Proportions ---------- */
function aProps(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const G = groupsOf(data, rows, spec.group);
  const gl = G ? G.lv : [null];
  R.cols = [
    T("Variable", "Variable"),
    ...gl.map(l => (l === null ? T("n / N (%) [IC 95 %]", "n / N (%) [95% CI]") : `${lvShow(data, spec.group, l)} : n / N (%) [IC 95 %]`))
  ];
  /* sensibilité (P11) : bw = "eval" (cas évaluables : modalités « indéterminables » exclues), "high" (manquants et indéterminables comptés comme la modalité), "low" (comptés comme une autre modalité) */
  const o = spec.opts || {};
  const bw = o.bw || "";
  const indet = new Set(
    String(o.indet || "")
      .split(/[;|]/)
      .map(x => x.trim())
      .filter(Boolean)
  );
  let nUnk = 0;
  for (const v of spec.vars) {
    const nat = vNature(data, v);
    const vi = varInfo(data, v);
    const lvls = (
      nat === "binaire"
        ? [mainLevel(data, v, rows)]
        : levels(
            vi.table,
            vi.col,
            rows.map(r => ({ [vi.col]: r[v] }))
          )
    ).filter(l => !bw || !indet.has(String(l)));
    const isU = r => isMissing(r[v]) || indet.has(String(r[v]));
    if (nat !== "binaire") R.rows.push({ c: [vLabel(data, v), ...gl.map(() => "")], bold: true });
    for (const l of lvls)
      R.rows.push({
        c: [
          nat === "binaire" ? vLabel(data, v) : lvShow(data, v, l),
          ...gl.map(g => {
            const all = rows.filter(r => g === null || G.of(r) === g);
            const sub =
              bw === "high" || bw === "low" ? all : all.filter(r => !isMissing(r[v]) && !(bw === "eval" && indet.has(String(r[v]))));
            let k = sub.filter(r => String(r[v]) === l).length;
            if (bw === "high") k += all.filter(isU).length;
            if (bw) nUnk = Math.max(nUnk, all.filter(isU).length);
            const [a, b] = S.wilson(k, sub.length);
            return sub.length ? `${k} / ${sub.length} (${fmtPct(k, sub.length)}) [${fmtN(100 * a)} ; ${fmtN(100 * b)}]` : "—";
          })
        ],
        indent: nat !== "binaire"
      });
  }
  const ind = [...indet].join(", ");
  R.tags.add("wilson");
  R.notes.push(
    bw === "eval"
      ? T(
          `Cas évaluables : modalité(s) indéterminable(s) (${ind || "—"}) et données manquantes exclues du dénominateur ; IC 95 % de Wilson.`,
          `Evaluable cases only; Wilson 95% CI.`
        )
      : bw === "high"
        ? T(
            `Hypothèse haute : données manquantes${ind ? ` et modalité(s) indéterminable(s) (${ind})` : ""} comptées comme la modalité de chaque ligne ; dénominateur = tous les sujets ; IC 95 % de Wilson.`,
            `High-bound assumption: missing${ind ? " and indeterminate" : ""} counted as the row level; Wilson 95% CI.`
          )
        : bw === "low"
          ? T(
              `Hypothèse basse : données manquantes${ind ? ` et modalité(s) indéterminable(s) (${ind})` : ""} comptées comme une autre modalité ; dénominateur = tous les sujets ; IC 95 % de Wilson.`,
              `Low-bound assumption: missing${ind ? " and indeterminate" : ""} counted as another level; Wilson 95% CI.`
            )
          : T(
              "Pourcentages calculés sur les données disponibles ; IC 95 % par la méthode du score de Wilson.",
              "Percentages of available data; Wilson score 95% CI."
            )
  );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 5. Fréquences (emboîtées) ---------- */
function aFreq(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const [v, parent] = [spec.vars[0], spec.group];
  const top = (spec.opts || {}).top || 0;
  const sub = rows.filter(r => !isMissing(r[v]));
  const N = sub.length;
  R.cols = [
    parent ? `${vLabel(data, parent)} / ${vLabel(data, v)}` : vLabel(data, v),
    "n",
    T("% du total", "% of total"),
    ...(parent ? [T("% dans le groupe", "% within group")] : []),
    T("IC 95 % (% du total)", "95% CI (% of total)")
  ];
  const line = (lab, k, n, indent, bold, within) => {
    const [a, b] = S.wilson(k, N);
    return {
      c: [
        lab,
        String(k),
        fmtPct(k, N),
        ...(parent ? [within === undefined ? "" : fmtPct(k, within)] : []),
        `${fmtN(100 * a)} ; ${fmtN(100 * b)}`
      ],
      indent,
      bold
    };
  };
  /* réponses multiples (type « Réponses multiples ») : chaque option cochée est comptée ; les pourcentages sont rapportés aux patients répondants (leur somme dépasse 100 %) */
  const multi = vNatureFine(data, v) === "multiple";
  const SEP = /\s*[;|+]\s*|\s*,\s*(?=\D)/;
  const count = arr => {
    const m = new Map();
    arr.forEach(r => {
      const ks = multi
        ? [
            ...new Set(
              String(r[v])
                .split(SEP)
                .map(t => t.trim())
                .filter(Boolean)
            )
          ]
        : [String(r[v])];
      ks.forEach(k => m.set(k, (m.get(k) || 0) + 1));
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  if (multi)
    R.notes.push(
      T(
        "Réponses multiples : chaque option est comptée pour chaque patient qui l'a cochée ; les pourcentages se rapportent aux patients répondants et leur somme peut dépasser 100 %.",
        "Multiple responses: each option counted per patient; percentages may sum above 100%."
      )
    );
  if (parent) {
    const pm = new Map();
    sub.forEach(r => {
      const k = isMissing(r[parent]) ? T("(non renseigné)", "(missing)") : String(r[parent]);
      (pm.get(k) || pm.set(k, []).get(k)).push(r);
    });
    [...pm.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .forEach(([k, arr]) => {
        R.rows.push(line(k, arr.length, N, false, true));
        let c = count(arr);
        if (top) c = c.slice(0, top);
        c.forEach(([lv, n]) => R.rows.push(line(lvShow(data, v, lv), n, N, true, false, arr.length)));
      });
  } else {
    let c = count(sub);
    if (top) c = c.slice(0, top);
    c.forEach(([lv, n]) => R.rows.push(line(lvShow(data, v, lv), n, N)));
  }
  if (!N)
    R.warnings.push(
      T("Aucune valeur renseignée pour « ", 'No value for "') + v + T(" » dans la sous-population analysée.", '" in the analysed subset.')
    );
  R.rows.push({ c: [T("Total", "Total"), String(N), "100", ...(parent ? [""] : []), ""], bold: true, sep: true });
  R.tags.add("wilson");
  R.notes.push(
    T("IC 95 % de Wilson.", "Wilson 95% CI.") +
      (top ? T(` Les ${top} modalités les plus fréquentes par groupe sont affichées.`, ` Top ${top} levels shown.`) : "")
  );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 6. Sensibilité S/I/R ---------- */
function aSir(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const g = spec.group;
  const mols = spec.vars;
  const tested = new Set(["S", "I", "R"]);
  const gl = g ? groupsOf(data, rows, g).lv : [T("Tous", "All")];
  R.cols = [
    g ? vLabel(data, g) : "",
    T("Molécule", "Agent"),
    T("Testés", "Tested"),
    "S n (%)",
    "I n (%)",
    "R n (%)",
    T("% R [IC 95 %]", "% R [95% CI]")
  ];
  for (const l of gl) {
    const sub = g ? rows.filter(r => String(r[g]) === l) : rows;
    let first = true;
    for (const m of mols) {
      const t = sub.map(r => String(r[m] ?? "")).filter(x => tested.has(x));
      if (!t.length && (spec.opts || {}).hideEmpty !== false) continue;
      const k = c => t.filter(x => x === c).length;
      const [a, b] = S.wilson(k("R"), t.length);
      R.rows.push({
        c: [
          first ? `${l} (n = ${sub.length})` : "",
          vLabel(data, m),
          String(t.length),
          `${k("S")} (${fmtPct(k("S"), t.length)})`,
          `${k("I")} (${fmtPct(k("I"), t.length)})`,
          `${k("R")} (${fmtPct(k("R"), t.length)})`,
          `${fmtPct(k("R"), t.length)} [${fmtN(100 * a)} ; ${fmtN(100 * b)}]`
        ],
        bold: false,
        sep: first
      });
      first = false;
    }
  }
  R.tags.add("wilson");
  R.notes.push(
    T(
      "Dénominateur : isolats testés pour la molécule (« Non testé » exclu). I : sensible à exposition augmentée (EUCAST). IC 95 % de Wilson.",
      "Denominator: isolates tested. I: susceptible, increased exposure (EUCAST). Wilson 95% CI."
    )
  );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}

/* ---------- 7. Données manquantes ---------- */
function aMissing(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const G = groupsOf(data, rows, spec.group);
  const gl = G ? G.lv : [];
  const vars = spec.vars.length ? spec.vars : data.vars.map(v => v.id);
  R.cols = [T("Variable", "Variable"), T("Manquants n (%)", "Missing n (%)"), ...gl.map(l => `${l} : n (%)`)];
  vars
    .map(v => ({ v, m: rows.filter(r => isMissing(r[v])).length }))
    .sort((a, b) => b.m - a.m)
    .forEach(({ v, m }) =>
      R.rows.push({
        c: [
          vLabel(data, v),
          `${m} (${fmtPct(m, rows.length)})`,
          ...gl.map(l => {
            const s = rows.filter(r => G.of(r) === l);
            const k = s.filter(r => isMissing(r[v])).length;
            return `${k} (${fmtPct(k, s.length)})`;
          })
        ],
        v
      })
    );
  R.notes.push(T("Aucune imputation.", "No imputation."));
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.tags.add("missing");
  return R;
}

/* ---------- 8. Corrélations ---------- */
function aCorr(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const method = (spec.opts || {}).method || "spearman";
  const vs = spec.vars;
  const col = v => rows.map(r => num(r[v]));
  const corr = (x, y) => {
    const pr = x.map((a, i) => [a, y[i]]).filter(([a, b]) => isFinite(a) && isFinite(b));
    const n = pr.length;
    if (n < 4) return { r: NaN, p: NaN, n };
    let a = pr.map(p => p[0]),
      b = pr.map(p => p[1]);
    if (method === "spearman") {
      a = S.ranks(a).r;
      b = S.ranks(b).r;
    }
    const ma = S.mean(a),
      mb = S.mean(b);
    const r =
      S.sum(a.map((v, i) => (v - ma) * (b[i] - mb))) / Math.sqrt(S.sum(a.map(v => (v - ma) ** 2)) * S.sum(b.map(v => (v - mb) ** 2)));
    const t = r * Math.sqrt((n - 2) / (1 - r * r));
    return { r, p: 2 * (1 - jStat.studentt.cdf(Math.abs(t), n - 2)), n };
  };
  R.cols = ["", ...vs.map(v => vLabel(data, v))];
  vs.forEach((a, i) =>
    R.rows.push({
      c: [
        vLabel(data, a),
        ...vs.map((b, j) => {
          if (j === i) return "—";
          if (j > i) return "";
          const c = corr(col(a), col(b));
          return isFinite(c.r) ? `${fmtN(c.r, 2)} (p ${fmtP(c.p).startsWith("<") ? "" : "= "}${fmtP(c.p)} ; n = ${c.n})` : "—";
        })
      ]
    })
  );
  R.tags.add(method);
  R.notes.push(
    method === "spearman"
      ? T("Coefficient de corrélation de rang de Spearman.", "Spearman rank correlation.")
      : T("Coefficient de corrélation de Pearson.", "Pearson correlation.")
  );
  return R;
}

/* ---------- 9. Régression logistique (exploratoire) ---------- */
function designCols(data, rows, v) {
  const nat = vNature(data, v);
  if (nat === "continue")
    return [{ name: vLabel(data, v) + (vUnit(data, v) ? ` (${T("par", "per")} 1 ${vUnit(data, v)})` : ""), x: rows.map(r => num(r[v])) }];
  const vi = varInfo(data, v);
  const lv = levels(
    vi.table,
    vi.col,
    rows.map(r => ({ [vi.col]: r[v] }))
  );
  if (lv.length < 2) return [];
  const ref = lv.includes("Non") ? "Non" : lv[0];
  return lv
    .filter(l => l !== ref)
    .map(l => ({ name: `${vLabel(data, v)} : ${l} vs ${ref}`, x: rows.map(r => (isMissing(r[v]) ? NaN : +(String(r[v]) === l))) }));
}
/** OR [IC] : décimales suffisantes pour des bornes distinctes (comme les scripts R/Python). */
const orCell = c => {
  const k = adec(c.ciLo, c.ciHi, 2);
  return `${fmtN(c.or, k)} [${fmtN(c.ciLo, k)} ; ${fmtN(c.ciHi, k)}]`;
};
/* ---------- Comparaisons jour par jour (lot 3, § 2.9) ----------
   Colonnes X_J1 … X_Jk (motif _j1, _J1, _d1) regroupées par variable ; moyenne ± ET par groupe et par jour ; Mann-Whitney par jour,
   p corrigés par Holm à l'intérieur de chaque variable ; figure moyenne ± ESM par jour, astérisques si p corrigé < α. */
const DAY_RE = /^(.*?)[_\s.-]?[jJdD](\d+)$/;
function dailyFamilies(cols) {
  const fam = new Map();
  cols.forEach(c => {
    const m = String(c).match(DAY_RE);
    if (!m) return;
    const k = m[1];
    if (!fam.has(k)) fam.set(k, []);
    fam.get(k).push({ c, day: +m[2] });
  });
  fam.forEach(L => L.sort((a, b) => a.day - b.day));
  return fam;
}
function aDaily(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = spec.opts || {};
  const d = o.dec ?? SET.dec;
  const G = groupsOf(data, rows, spec.group);
  if (!G || G.lv.length !== 2) {
    R.error = T("Choisissez un groupe à deux modalités.", "Choose a two-level group.");
    return R;
  }
  const gl = G.lv;
  const fam = dailyFamilies(spec.vars);
  if (!fam.size) {
    R.error = T(
      "Aucune colonne de la forme X_J1, X_J2… parmi les variables choisies.",
      "No X_J1, X_J2… columns among the chosen variables."
    );
    return R;
  }
  R.cols = [
    T("Variable / jour", "Variable / day"),
    ...gl.map(l => `${lvShow(data, spec.group, l)} : n, ${T("moyenne ± ET", "mean ± SD")}`),
    "p (Mann-Whitney)",
    T("p corrigé (Holm, par variable)", "Holm-adjusted P (within variable)")
  ];
  const C = pal();
  R.plots = [];
  R.daily = [];
  for (const [base, L] of fam) {
    R.rows.push({ c: [base, ...gl.map(() => ""), "", ""], bold: true });
    const ps0 = [],
      recs = [];
    for (const { c, day } of L) {
      const a = gl.map(l =>
        rows
          .filter(r => G.of(r) === l)
          .map(r => num(r[c]))
          .filter(isFinite)
      );
      const p = a[0].length >= 1 && a[1].length >= 1 ? S.mannWhitney(a[0], a[1]).p : NaN;
      ps0.push(p);
      recs.push({ c, day, a, D: a.map(x => S.describe(x)), p });
    }
    const padj = M.pAdjust(
      ps0.map(p => (isFinite(p) ? p : 1)),
      "holm"
    ).map((x, k) => (isFinite(ps0[k]) ? x : NaN));
    recs.forEach((r, k) => {
      r.padj = padj[k];
      R.rows.push({
        c: [
          T(`J${r.day}`, `D${r.day}`),
          ...r.D.map(D => (D.n ? `${D.n} ; ${fmtN(D.mean, d)} ± ${fmtN(D.sd, d)}` : "—")),
          fmtP(r.p),
          fmtP(r.padj)
        ],
        indent: true,
        p: r.padj
      });
    });
    R.daily.push({
      base,
      recs: recs.map(r => ({
        day: r.day,
        p: r.p,
        padj: r.padj,
        m: r.D.map(D => D.mean),
        sem: r.D.map(D => (D.n > 1 ? D.sd / Math.sqrt(D.n) : NaN)),
        n: r.D.map(D => D.n)
      }))
    });
    R.plots.push({
      name: `${base} : ${T("moyenne ± ESM par jour", "mean ± SEM by day")}`,
      traces: gl.map((l, j) => ({
        type: "scatter",
        mode: "lines+markers",
        name: String(lvShow(data, spec.group, l)),
        x: recs.map(r => r.day),
        y: recs.map(r => r.D[j].mean),
        error_y: { type: "data", array: recs.map(r => (r.D[j].n > 1 ? r.D[j].sd / Math.sqrt(r.D[j].n) : 0)), visible: true },
        marker: { color: C[j] },
        line: { color: C[j] }
      })),
      layout: {
        xaxis: { title: { text: T("Jour", "Day") }, dtick: 1 },
        yaxis: { title: { text: base } },
        annotations: recs
          .filter(r => r.padj < SET.alpha)
          .map(r => ({
            x: r.day,
            y: Math.max(...r.D.map(D => D.mean + (D.n > 1 ? D.sd / Math.sqrt(D.n) : 0))),
            text: r.padj < 0.001 ? "***" : r.padj < 0.01 ? "**" : "*",
            showarrow: false,
            yshift: 12
          }))
      }
    });
  }
  R.tags.add("mwu");
  R.tags.add("padj_holm");
  R.notes.push(
    T(
      `Pour chaque variable mesurée jour par jour, comparaison des deux groupes chaque jour par le test de Mann-Whitney ; valeurs de p corrigées par la méthode de Holm à l'intérieur de chaque variable (sur ses jours) ; figure : moyenne ± erreur-type de la moyenne ; * p corrigé < ${fmtN(SET.alpha, 2)}, ** < 0,01, *** < 0,001.`,
      `Day-by-day Mann–Whitney tests, Holm-adjusted within each variable; figure: mean ± SEM.`
    )
  );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}
/* ---------- Modèles pondérés, effets fixes de strate, erreurs-types robustes (lot 3, § 2.4) ---------- */
const wModelOn = o => !!(o && (o.wvar || o.fe || o.wforce || (o.se && o.se !== "model")));
const SE_TXT = () => ({
  model: T("fondées sur le modèle", "model-based"),
  HC0: T("robustes « sandwich » HC0", "robust sandwich HC0"),
  HC1: T("robustes « sandwich » HC1 (× n/(n−p))", "robust sandwich HC1"),
  cluster: T("robustes agrégées par grappe (CR1)", "cluster-robust (CR1)")
});
function aWeighted(R, data, rows, spec, fam, Y, ylab) {
  const o = spec.opts || {};
  const d = o.dec ?? 2;
  const lin = fam === "gaussian";
  const cols = [];
  spec.vars.filter(v => v !== o.fe && v !== o.wvar).forEach(v => designCols(data, rows, v).forEach(c => cols.push(c)));
  if (!cols.length) {
    R.error = T("Aucun facteur utilisable.", "No usable predictor.");
    return R;
  }
  const W = o.wvar ? rows.map(r => num(r[o.wvar])) : rows.map(() => 1);
  const st = o.fe ? rows.map(r => (isMissing(r[o.fe]) ? null : String(r[o.fe]))) : null;
  const cl = o.se === "cluster" ? (o.clvar ? rows.map(r => (isMissing(r[o.clvar]) ? null : String(r[o.clvar]))) : null) : null;
  if (o.se === "cluster" && !cl) {
    R.error = T("Erreurs groupées : choisissez la variable de grappe (ex. centre).", "Clustered SEs: choose the cluster variable.");
    return R;
  }
  const ok = rows.map(
    (_, i) =>
      isFinite(Y[i]) &&
      isFinite(W[i]) &&
      W[i] >= 0 &&
      cols.every(c => isFinite(c.x[i])) &&
      (!st || st[i] !== null) &&
      (!cl || cl[i] !== null) &&
      (fam !== "poisson" || Y[i] >= 0)
  );
  const idx = rows.map((_, i) => i).filter(i => ok[i]);
  if (idx.length <= cols.length + 2) {
    R.error = T("Trop peu d'observations complètes.", "Too few complete observations.");
    return R;
  }
  const f = M.wglm(
    idx.map(i => Y[i]),
    idx.map(i => [1, ...cols.map(c => c.x[i])]),
    idx.map(i => W[i]),
    fam,
    { se: o.se || "model", cluster: cl ? idx.map(i => cl[i]) : null, strata: st ? idx.map(i => st[i]) : null }
  );
  if (f.error) {
    R.error = T("Modèle non estimable : ", "Model not estimable: ") + f.error;
    return R;
  }
  const eff = lin ? "β" : fam === "binomial" ? "OR" : "IRR";
  R.cols = [T("Facteur", "Factor"), `${eff} [${T("IC 95 %", "95% CI")}]`, T("Erreur-type", "SE"), "p"];
  cols.forEach((c, j) => {
    const co = f.coefs[j + 1];
    const k = lin ? adec(co.lo, co.hi, d) : adec(co.expLo, co.expHi, 2);
    R.rows.push({
      c: [
        c.name,
        lin
          ? `${fmtN(co.b, k)} [${fmtN(co.lo, k)} ; ${fmtN(co.hi, k)}]`
          : `${fmtN(co.exp, k)} [${fmtN(co.expLo, k)} ; ${fmtN(co.expHi, k)}]`,
        fmtN(co.se, 4),
        fmtP(co.p)
      ],
      p: co.p
    });
  });
  R.nUsed = idx.length;
  R.p = f.coefs[1] ? f.coefs[1].p : NaN;
  R.wmodel = {
    fam,
    n: idx.length,
    G: f.G,
    nFE: f.nFE,
    feRef: f.feRef,
    se: f.seType,
    coefs: f.coefs.slice(1, cols.length + 1).map((co, j) => ({ name: cols[j].name, ...co }))
  };
  R.forest = cols.map((c, j) => {
    const co = f.coefs[j + 1];
    return { name: c.name, or: lin ? co.b : co.exp, lo: lin ? co.lo : co.expLo, hi: lin ? co.hi : co.expHi };
  });
  R.notes.push(
    T(
      `Régression ${lin ? "linéaire" : fam === "binomial" ? "logistique" : "de Poisson"}${o.wvar ? ` pondérée par ${vLabel(data, o.wvar)}` : ""}${o.fe ? ` avec effets fixes de ${vLabel(data, o.fe)} (${f.nFE + 1} strates, référence : ${f.feRef}, la plus fréquente)` : ""} ; variable expliquée : ${ylab} ; ${idx.length} observations complètes ; erreurs-types ${SE_TXT()[f.seType]}${f.G ? ` (${f.G} grappes de ${vLabel(data, o.clvar)} ; correction G/(G−1) × (n−1)/(n−p))` : ""}.`,
      `${lin ? "Linear" : fam === "binomial" ? "Logistic" : "Poisson"} regression${o.wvar ? ` weighted by ${vLabel(data, o.wvar)}` : ""}${o.fe ? ` with ${vLabel(data, o.fe)} fixed effects (${f.nFE + 1} strata)` : ""}; outcome: ${ylab}; ${idx.length} complete observations; ${SE_TXT()[f.seType]} standard errors${f.G ? ` (${f.G} clusters)` : ""}.`
    )
  );
  if (f.G && f.G < 20)
    R.warnings.push(
      T(
        `Seulement ${f.G} grappes : les erreurs-types groupées sont imprécises avec moins de 20 grappes (envisagez un bootstrap en grappes ou une correction de petit échantillon).`,
        `Only ${f.G} clusters: clustered SEs are unreliable below 20.`
      )
    );
  if (o.wvar && W.some((w, i) => ok[i] && w > 0) && o.se === "model")
    R.warnings.push(
      T(
        "Poids de probabilité (score de propension) avec erreurs « modèle » : préférez des erreurs robustes (HC ou grappes).",
        "Probability weights with model-based SEs: prefer robust SEs."
      )
    );
  if (!lin)
    R.notes.push(
      T(`${eff} : ${fam === "binomial" ? "rapport de cotes" : "rapport des taux d'incidence"} ; IC de Wald.`, `${eff}: Wald CI.`)
    );
  R.tags.add(lin ? "reg_linear" : fam === "binomial" ? "logit" : "reg_poisson");
  R.tags.add("wmodel");
  if (f.G) R.tags.add("cluster_se");
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}
/** DMS d'une variable qualitative à k modalités (Yang et Dalton 2012 ; comme tableone::ExtractSmd) : √((T − C)' S⁻¹ (T − C)), modalités 2…k,
    S = (S_T + S_C) / 2, S_kk = p_k (1 − p_k), S_kl = −p_k p_l. Pour 2 modalités : égale à la DMS d'une proportion. */
function ydSMD(pT, pC) {
  const k = pT.length;
  if (k < 2 || pT.some(x => !isFinite(x)) || pC.some(x => !isFinite(x))) return NaN;
  const u = pT.slice(1).map((v, j) => v - pC[j + 1]);
  const Sm = Array.from({ length: k - 1 }, (_, a) =>
    Array.from({ length: k - 1 }, (_, b) => {
      const f = p => (a === b ? p[a + 1] * (1 - p[a + 1]) : -p[a + 1] * p[b + 1]);
      return (f(pT) + f(pC)) / 2;
    })
  );
  if (u.every(x => Math.abs(x) < 1e-15)) return 0;
  const q = M.quad(u, Sm);
  return isFinite(q) && q >= 0 ? Math.sqrt(q) : NaN;
}
/** Tableau 1 pondéré (lot 3, § 2.3) : moyennes ± ET et % pondérés, DMS pondérées (Yang et Dalton pour k > 2), p d'une régression pondérée à erreurs HC0. */
function aDescW(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = spec.opts || {};
  const d = o.dec ?? SET.dec;
  const G = groupsOf(data, rows, spec.group);
  const gl = G ? G.lv : [];
  const W = rows.map(r => num(r[o.wvar]));
  const okW = rows.map((_, i) => isFinite(W[i]) && W[i] >= 0);
  const gR = gl.map(l => rows.map((r, i) => i).filter(i => okW[i] && G.of(rows[i]) === l));
  const allI = rows.map((_, i) => i).filter(i => okW[i]);
  R.cols = [
    T("Caractéristique", "Characteristic"),
    `${T("Cohorte pondérée", "Weighted cohort")} (${T("Σ poids", "Σ weights")} = ${fmtN(S.sum(allI.map(i => W[i])), 1)})`,
    ...gl.map((l, j) => `${lvShow(data, spec.group, l)} (n = ${gR[j].length} ; Σ = ${fmtN(S.sum(gR[j].map(i => W[i])), 1)})`),
    ...(gl.length === 2 ? [T("DMS pondérée", "Weighted SMD"), T("p (régression pondérée, HC0)", "P (weighted regression, HC0)")] : [])
  ];
  const wm = (ii, x) => {
    const k = ii.filter(i => isFinite(x[i]));
    const sw = S.sum(k.map(i => W[i]));
    const m = S.sum(k.map(i => W[i] * x[i])) / sw;
    const v = S.sum(k.map(i => W[i] * (x[i] - m) ** 2)) / sw;
    return { m, sd: Math.sqrt(v), n: k.length };
  };
  const tvec = rows.map(r => (G && gl.length === 2 ? +(G.of(r) === gl[1]) : NaN));
  const pReg = (x, fam) => {
    if (gl.length !== 2) return NaN;
    const ii = allI.filter(i => isFinite(x[i]) && isFinite(tvec[i]));
    if (ii.length < 5) return NaN;
    const f = M.wglm(
      ii.map(i => x[i]),
      ii.map(i => [1, tvec[i]]),
      ii.map(i => W[i]),
      fam,
      { se: "HC0" }
    );
    return f.error ? NaN : f.coefs[1].p;
  };
  for (const v of spec.vars) {
    const nat = vNature(data, v);
    const lab = vLabel(data, v);
    if (nat === "continue") {
      const x = rows.map(r => num(r[v]));
      const a = wm(allI, x);
      const gs = gR.map(ii => wm(ii, x));
      const row = [
        `${lab}, ${T("moyenne ± ET", "mean ± SD")}`,
        `${fmtN(a.m, d)} ± ${fmtN(a.sd, d)}`,
        ...gs.map(g => `${fmtN(g.m, d)} ± ${fmtN(g.sd, d)}`)
      ];
      if (gl.length === 2) {
        const sdp = Math.sqrt((gs[0].sd ** 2 + gs[1].sd ** 2) / 2);
        row.push(fmtN(Math.abs(gs[1].m - gs[0].m) / sdp, 3), fmtP(pReg(x, "gaussian")));
      }
      R.rows.push({ c: row, v });
      continue;
    }
    const lv = levelsOfVar(data, v, rows);
    if (lv.length < 2) continue;
    const pr = ii => {
      const k = ii.filter(i => !isMissing(rows[i][v]));
      const sw = S.sum(k.map(i => W[i]));
      return lv.map(l => S.sum(k.filter(i => String(rows[i][v]) === l).map(i => W[i])) / sw);
    };
    const pa = pr(allI),
      pg = gR.map(pr);
    const pct = x => fmtN(100 * x, 1) + " %";
    if (lv.length === 2) {
      const ml = stdPosLevel(lv) || lv[1];
      const j = lv.indexOf(ml);
      const x = rows.map(r => (isMissing(r[v]) ? NaN : +(String(r[v]) === ml)));
      const row = [`${lab} = ${lvShow(data, v, ml)}, %`, pct(pa[j]), ...pg.map(p => pct(p[j]))];
      if (gl.length === 2) row.push(fmtN(ydSMD(pg[1], pg[0]), 3), fmtP(pReg(x, "binomial")));
      R.rows.push({ c: row, v });
    } else {
      const head = [`${lab}, %`, "", ...gl.map(() => "")];
      if (gl.length === 2) head.push(fmtN(ydSMD(pg[1], pg[0]), 3), "");
      R.rows.push({ c: head, v, bold: true });
      lv.forEach((l, j) =>
        R.rows.push({ c: [lvShow(data, v, l), pct(pa[j]), ...pg.map(p => pct(p[j])), ...(gl.length === 2 ? ["", ""] : [])], indent: true })
      );
    }
  }
  R.nUsed = allI.length;
  R.tags.add("smd");
  R.tags.add("wmodel");
  R.notes.push(
    T(
      `Tableau pondéré par ${vLabel(data, o.wvar)} (${allI.length} observations à poids renseigné) : moyennes, écarts-types et pourcentages pondérés ; DMS pondérées (écarts-types pondérés ; Yang et Dalton pour plus de deux modalités) ; p d'une régression pondérée de chaque caractéristique sur le groupe, erreurs-types robustes HC0.`,
      `Weighted by ${vLabel(data, o.wvar)}: weighted means, SDs and %; weighted SMDs (Yang–Dalton for > 2 levels); P from weighted regression with HC0 SEs.`
    )
  );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}
function aLogit(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const y = spec.group;
  const o = spec.opts || {};
  if (!y || !spec.vars.length) {
    R.error = T("Choisissez l'issue binaire (« groupe ») et au moins un facteur.", "Choose a binary outcome and predictors.");
    return R;
  }
  const ev = o.event || mainLevel(data, y, rows);
  const Y = rows.map(r => (isMissing(r[y]) ? NaN : +(String(r[y]) === ev)));
  if (wModelOn(o)) return aWeighted(R, data, rows, spec, "binomial", Y, `${vLabel(data, y)} = ${ev}`);
  R.cols = [
    T("Facteur", "Factor"),
    T("OR brut [IC 95 %]", "Crude OR [95% CI]"),
    T("p brut", "Crude P"),
    T("OR ajusté [IC 95 %]", "Adjusted OR [95% CI]"),
    T("p ajusté", "Adjusted P")
  ];
  const allCols = [];
  const uni = [];
  for (const v of spec.vars) {
    const dc = designCols(data, rows, v);
    if (!dc.length) continue;
    const m = S.logistic(
      Y,
      dc.map(c => c.x),
      dc.map(c => c.name)
    );
    dc.forEach((c, j) => {
      uni.push({ name: c.name, co: m.coefs[j + 1], pLR: m.pLR, v, sep: m.separation });
      allCols.push(c);
    });
  }
  const sepU = uni.filter(u => u.sep);
  if (sepU.length)
    R.warnings.push(
      T(
        `Séparation (ou quasi-séparation) en univarié pour : ${sepU.map(u => u.name).join(", ")} — OR non estimable par le maximum de vraisemblance (une modalité sans évènement ou sans non-évènement) ; non affiché. La régression logistique de Firth (Tableaux › Modèle prédictif, méthode « Firth ») donne une estimation dans ce cas.`,
        `Separation in univariable model for: ${sepU.map(u => u.name).join(", ")} — OR not estimable; not shown.`
      )
    );
  const mv = allCols.length
    ? S.logistic(
        Y,
        allCols.map(c => c.x),
        allCols.map(c => c.name)
      )
    : null;
  const okMV = mv && mv.epv >= 10 && mv.converged;
  uni.forEach((u, j) => {
    const a = okMV ? mv.coefs[j + 1] : null;
    R.rows.push({
      c: [
        u.name,
        u.sep ? T("non estimable (séparation)", "not estimable (separation)") : orCell(u.co),
        u.sep ? "—" : fmtP(u.co.p),
        a ? orCell(a) : "—",
        a ? fmtP(a.p) : "—"
      ]
    });
  });
  R.tags.add("logit");
  if (mv) {
    R.notes.push(
      T(
        `Issue : ${vLabel(data, y)} = ${ev}. Modèle multivarié sur ${mv.n} observations complètes, ${mv.events} évènements ; classe minoritaire ${mv.minClass} ; ${allCols.length} paramètre(s) ; ${fmtN(mv.epv, 1)} évènements par paramètre.`,
        `Outcome: ${vLabel(data, y)} = ${ev}. Multivariable model on ${mv.n} complete observations, ${mv.events} events; minority class ${mv.minClass}; ${allCols.length} parameter(s); ${fmtN(mv.epv, 1)} events per parameter.`
      )
    );
    if (!okMV) {
      R.warnings.push(
        mv.epv < 10
          ? T(
              "Modèle multivarié non présenté : moins de 10 évènements de la classe minoritaire par paramètre (risque de sur-ajustement).",
              "Multivariable model withheld: < 10 events per parameter."
            )
          : T(
              "Modèle multivarié non présenté : non-convergence ou séparation. La régression logistique de Firth (Tableaux › Modèle prédictif) reste estimable en cas de séparation.",
              "Model withheld: non-convergence or separation. Firth logistic regression (Predictive model) remains estimable."
            )
      );
    } else
      R.notes.push(
        T(
          `Test du rapport de vraisemblance : χ²(${allCols.length}) = ${fmtN(mv.LR, 2)}, p ${fmtP(mv.pLR)} ; aire sous la courbe ROC apparente (non validée) = ${fmtN(mv.auc, 2)}.`,
          `Likelihood-ratio test: χ²(${allCols.length}) = ${fmtN(mv.LR, 2)}, P ${fmtP(mv.pLR)}; apparent (unvalidated) AUC = ${fmtN(mv.auc, 2)}.`
        )
      );
  }
  if (o.mi && mv) {
    const nOut = Y.filter(isFinite).length;
    const ev1 = Y.filter(v => v === 1).length;
    const epvAll = Math.min(ev1, nOut - ev1) / allCols.length;
    if (epvAll >= 10 && allCols.length > 1) applyMI(R, miAdjusted(data, rows, spec.vars, "logit", { y: Y, m: o.mim }), true, 2);
    else if (allCols.length > 1)
      R.warnings.push(
        T(
          "Imputation multiple non réalisée : moins de 10 évènements par paramètre même sur l'ensemble des observations.",
          "Multiple imputation not performed: < 10 events per parameter."
        )
      );
  }
  if (mv && mv.coefs && !mv.separation) {
    R.nUsed = mv.n;
    const okI = Y.map((v, i) => isFinite(v) && allCols.every(c => isFinite(c.x[i])))
      .map((b, i) => (b ? i : -1))
      .filter(i => i >= 0);
    const bb = mv.coefs.map(c => c.b);
    const pr = okI.map(i => 1 / (1 + Math.exp(-(bb[0] + allCols.reduce((s2, c, j) => s2 + bb[j + 1] * c.x[i], 0)))));
    const yy = okI.map(i => Y[i]);
    const ord = pr.map((v, k) => k).sort((a2, b2) => pr[a2] - pr[b2]);
    const g = Math.min(10, Math.max(3, Math.floor(okI.length / 10)));
    let hl = 0,
      gg = 0;
    for (let q = 0; q < g; q++) {
      const part = ord.slice(Math.floor((q * ord.length) / g), Math.floor(((q + 1) * ord.length) / g));
      if (!part.length) continue;
      const O = S.sum(part.map(k => yy[k])),
        E = S.sum(part.map(k => pr[k]));
      const ng = part.length;
      if (E > 0 && E < ng) {
        hl += (O - E) ** 2 / (E * (1 - E / ng));
        gg++;
      }
    }
    const hlp = gg > 2 && typeof jStat !== "undefined" ? 1 - jStat.chisquare.cdf(hl, gg - 2) : NaN;
    let vif = NaN;
    if (allCols.length > 1) {
      const X = okI.map(i => [1, ...allCols.map(c => c.x[i])]);
      try {
        const vf = M.ols(
          yy,
          X,
          X[0].map((_, j) => j)
        ).vif;
        vif = Math.max(...vf.slice(1).filter(isFinite));
      } catch (e) {
        /* VIF non calculable */
      }
    }
    R.qcm = { epv: mv.epv, auc: mv.auc, hl, hlp, hlg: gg, vif, converged: mv.converged };
    R.checks = {
      title: T("Conditions d'application", "Assumption checks"),
      cols: [T("Vérification", "Check"), T("Valeur", "Value"), T("Conclusion", "Conclusion")],
      rows: [
        [
          T("Évènements de la classe minoritaire par paramètre", "Events per parameter"),
          fmtN(mv.epv, 1),
          mv.epv < 10 ? T("< 10 : risque de sur-ajustement", "< 10: overfitting risk") : T("acceptable", "acceptable")
        ],
        ...(isFinite(vif)
          ? [
              [
                T("Colinéarité (VIF maximal)", "Collinearity (max VIF)"),
                fmtN(vif, 2),
                vif > 5 ? T("élevée : facteurs redondants", "high") : T("acceptable", "acceptable")
              ]
            ]
          : []),
        ...(isFinite(hlp)
          ? [
              [
                T(`Calibration (Hosmer-Lemeshow, ${gg} groupes)`, `Calibration (Hosmer–Lemeshow, ${gg} groups)`),
                `χ² = ${fmtN(hl, 2)}, ${pEq(hlp)}`,
                hlp < 0.05 ? T("écart entre risques prédits et observés", "poor fit") : T("pas d'écart détecté", "no lack of fit detected")
              ]
            ]
          : []),
        [
          T("Discrimination (AUC apparente)", "Discrimination (apparent AUC)"),
          fmtN(mv.auc, 3),
          T("non validée : optimiste", "not validated: optimistic")
        ]
      ]
    };
    if (okMV || allCols.length === 1)
      attachDiagnostics(
        R,
        modelDiagnostics(R, {
          X: okI.map(i => [1, ...allCols.map(c => c.x[i])]),
          y: yy,
          mu: pr,
          family: "binomial",
          ids: okI.map(i => rows[i][P.cle] ?? (rows[i].__i ?? i) + 1),
          names: allCols.map(c => c.name),
          kind: "logit"
        })
      );
  }
  R.notes.push(
    T(
      "OR : rapport de cotes ; IC de Wald. Analyse exploratoire, génératrice d'hypothèses.",
      "OR: odds ratio; Wald CI. Exploratory, hypothesis-generating."
    )
  );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.forest = uni.filter(u => !u.sep).map(u => ({ name: u.name, or: u.co.or, lo: u.co.ciLo, hi: u.co.ciHi }));
  R.event = ev;
  return R;
}

/* ---------- 10. Concordance ---------- */
function aConcord(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const [a, b] = [spec.vars[0], spec.group];
  if (!a || !b) {
    R.error = T("Choisissez deux variables.", "Choose two variables.");
    return R;
  }
  const cont = vNature(data, a) === "continue";
  const tol = num((spec.opts || {}).tol);
  const st = concStats(
    cont ? "continue" : "categorielle",
    isFinite(tol) ? tol : 0,
    rows.map(r => ({ r: r[a], s: r[b] }))
  );
  R.cols = [T("Indicateur", "Measure"), T("Valeur", "Value")];
  R.rows.push(
    { c: [T("Paires complètes", "Complete pairs"), String(st.n)] },
    {
      c: [
        T("Accord (identiques ou dans la tolérance), % [IC 95 %]", "Agreement (equal or within tolerance), % [95% CI]"),
        `${fmtN(st.within)} [${fmtN(st.wci[0])} ; ${fmtN(st.wci[1])}]`
      ]
    }
  );
  if (cont) {
    R.rows.push(
      {
        c: [
          T("Coefficient de concordance de Lin [IC 95 %]", "Lin's CCC [95% CI]"),
          `${fmtN(st.lin.ccc, 3)} [${fmtN(st.lin.ciLo, 3)} ; ${fmtN(st.lin.ciHi, 3)}]`
        ]
      },
      { c: [T("Biais moyen (Bland-Altman)", "Mean bias (Bland–Altman)"), fmtN(st.ba.bias, 2)] },
      { c: [T("Limites d'agrément à 95 %", "95% limits of agreement"), `${fmtN(st.ba.loaLo, 2)} ; ${fmtN(st.ba.loaHi, 2)}`] }
    );
    R.tags.add("ccc");
    R.tags.add("bland_altman");
  } else {
    R.rows.push({
      c: [
        T("Kappa de Cohen [IC 95 %]", "Cohen's kappa [95% CI]"),
        `${fmtN(st.kappa.kappa, 3)} [${fmtN(st.kappa.ciLo, 3)} ; ${fmtN(st.kappa.ciHi, 3)}]`
      ]
    });
    R.tags.add("kappa");
  }
  R.notes.push(`${vLabel(data, a)} vs ${vLabel(data, b)}${isFinite(tol) ? T(` ; tolérance ± ${tol}`, `; tolerance ± ${tol}`) : ""}.`);
  return R;
}

/* ---------- 11. Tableau manuel ---------- */
function aManual(spec) {
  const lines = String(spec.text || "")
    .split(/\r?\n/)
    .filter(l => l.trim());
  const sep = lines.some(l => l.includes("\t")) ? "\t" : lines.some(l => l.includes(";")) ? ";" : ",";
  const cells = lines.map(l => l.split(sep).map(s => s.trim()));
  return {
    title: spec.title || T("Tableau", "Table"),
    cols: cells[0] || [],
    rows: cells.slice(1).map(c => ({ c })),
    notes: spec.notes ? [spec.notes] : [],
    tags: new Set(["manual"]),
    warnings: [],
    checks: null
  };
}

/* ---------- 12. Données longitudinales (mesures répétées) ----------
   Format large : une colonne par temps (spec.vars, dans l'ordre de la table), une ligne par sujet.
   Format long : une ligne par mesure (table de détail ou table cible), spec.time = variable temps, spec.vars = mesure(s),
   sujet = clé du projet (ou opts.subject). Groupe facultatif (constant par sujet).
   Choix automatique : sans groupe, 2 temps → t apparié (différences normales) ou Wilcoxon ; > 2 temps → ANOVA à mesures
   répétées (normalité à chaque temps ; Greenhouse-Geisser si Mauchly p < α) ou Friedman ; binaire → McNemar ou Q de Cochran.
   Avec un groupe (ou si demandé) : modèle linéaire mixte à intercept aléatoire (REML) temps × groupe, toutes les mesures disponibles. */
function longData(spec, outcome) {
  const { data, rows } = prepare(spec);
  const o = spec.opts || {};
  const fmt = o.format || (spec.time ? "long" : "wide");
  const subjVar = o.subject || P.cle;
  const G = spec.group ? groupsOf(data, rows, spec.group) : null;
  const warn = [];
  let times = [],
    timeNum = null,
    cells = new Map(); // cells : sujet → { g, v: Map(temps → [valeurs]) }
  const subjOf = r => {
    const k = r[subjVar];
    return isMissing(k) ? null : String(k);
  };
  const push = (sid, g, t, v) => {
    let c = cells.get(sid);
    if (!c) {
      c = { g: null, gs: new Set(), v: new Map() };
      cells.set(sid, c);
    }
    if (g !== null) {
      c.gs.add(g);
      if (c.g === null) c.g = g;
    }
    if (!c.v.has(t)) c.v.set(t, []);
    if (v !== null) c.v.get(t).push(v);
  };
  const nat0 = vNature(data, fmt === "wide" ? spec.vars[0] || "" : outcome);
  const bin = nat0 === "binaire";
  const ev = bin ? mainLevel(data, fmt === "wide" ? spec.vars[0] : outcome, rows) : null;
  const val = x => (bin ? (isMissing(x) ? null : +(String(x) === ev)) : isFinite(num(x)) ? num(x) : null);
  if (fmt === "wide") {
    times = spec.vars.map(v => vLabel(data, v));
    const ids = spec.vars;
    rows.forEach((r, i) => {
      const sid = subjOf(r) ?? "#" + i;
      const g = G ? G.of(r) : null;
      ids.forEach((v, j) => push(sid, g, times[j], val(r[v])));
    });
  } else {
    const tv = spec.time;
    const tvals = rows.map(r => r[tv]).filter(x => !isMissing(x));
    const tnat = vNature(data, tv);
    const distinct = [...new Set(tvals.map(String))];
    if (tnat === "date") {
      const d = distinct
        .map(x => [x, toDate(x)])
        .filter(x => x[1])
        .sort((a, b) => a[1] - b[1]);
      times = d.map(x => x[0]);
    } else {
      const vi = varInfo(data, tv);
      times = levels(
        vi.table,
        vi.col,
        rows.map(r => ({ [vi.col]: r[tv] }))
      );
    }
    if (times.every(x => isFinite(num(x)))) timeNum = new Map(times.map(x => [x, num(x)]));
    rows.forEach(r => {
      const sid = subjOf(r);
      if (sid === null || isMissing(r[tv])) return;
      push(sid, G ? G.of(r) : null, String(r[tv]), val(r[outcome]));
    });
  }
  let dup = 0,
    gvar = 0;
  const subj = [...cells.entries()].map(([id, c]) => {
    const m = new Map();
    c.v.forEach((a, t) => {
      if (a.length > 1) dup++;
      if (a.length) m.set(t, bin ? +(S.mean(a) >= 0.5) : S.mean(a));
    });
    if (c.gs.size > 1) gvar++;
    return { id, g: c.g, m };
  });
  if (dup)
    warn.push(
      T(
        `${dup} couple(s) sujet × temps ont plusieurs mesures : leur moyenne est utilisée pour les tableaux et les tests appariés${bin ? " (binaire : modalité majoritaire)" : ""} ; le modèle mixte utilise toutes les mesures.`,
        `${dup} subject × time cells have several measures: averaged.`
      )
    );
  if (gvar)
    warn.push(
      T(
        `${gvar} sujet(s) changent de groupe au cours du suivi : le premier groupe renseigné est retenu.`,
        `${gvar} subject(s) change group: first one kept.`
      )
    );
  return {
    data,
    rows,
    fmt,
    times,
    timeNum,
    subj,
    G,
    bin,
    ev,
    nat: nat0,
    warn,
    subjVar,
    label:
      fmt === "wide" ? o.label || T("Mesure", "Measure") : vLabel(data, outcome) + (vUnit(data, outcome) ? `, ${vUnit(data, outcome)}` : "")
  };
}
/** Matrice de plan du modèle mixte (codage somme nulle des facteurs, comme contr.sum en R). */
function lmmDesign(L, raw, slope) {
  const T0 = L.times,
    gl = L.G ? L.G.lv : [];
  const tIdx = new Map(T0.map((t, i) => [t, i]));
  const gIdx = new Map(gl.map((g, i) => [g, i]));
  const sumc = (i, k) => Array.from({ length: k - 1 }, (_, j) => (i === j ? 1 : i === k - 1 ? -1 : 0));
  const X = [],
    y = [],
    sid = [],
    terms = [];
  const kt = T0.length,
    kg = gl.length;
  for (const o of raw) {
    if (o.y === null || !tIdx.has(o.t)) continue;
    if (L.G && (o.g === null || !gIdx.has(o.g))) continue;
    const tc = slope ? [L.timeNum ? L.timeNum.get(o.t) : tIdx.get(o.t)] : sumc(tIdx.get(o.t), kt);
    const gc = L.G ? sumc(gIdx.get(o.g), kg) : [];
    const ia = [];
    for (const a of tc) for (const b of gc) ia.push(a * b);
    X.push([1, ...tc, ...gc, ...ia]);
    y.push(o.y);
    sid.push(o.s);
  }
  const nt = slope ? 1 : kt - 1,
    ng = L.G ? kg - 1 : 0;
  let c = 1;
  terms.push({ key: "time", name: T("Temps", "Time"), cols: Array.from({ length: nt }, () => c++) });
  if (ng) {
    terms.push({ key: "group", name: T("Groupe", "Group"), cols: Array.from({ length: ng }, () => c++) });
    terms.push({
      key: "inter",
      name: T("Interaction temps × groupe", "Time × group interaction"),
      cols: Array.from({ length: nt * ng }, () => c++)
    });
  }
  return { X, y, sid, terms };
}
function longRaw(L, spec, outcome) {
  // toutes les observations (pour le modèle mixte), sans moyenner les doublons
  const out = [];
  const o = spec.opts || {};
  const val = x => (L.bin ? (isMissing(x) ? null : +(String(x) === L.ev)) : isFinite(num(x)) ? num(x) : null);
  const subj = new Map(L.subj.map(s => [s.id, s.g]));
  if (L.fmt === "wide")
    L.rows.forEach((r, i) => {
      const sid = isMissing(r[L.subjVar]) ? "#" + i : String(r[L.subjVar]);
      spec.vars.forEach((v, j) => out.push({ s: sid, t: L.times[j], g: subj.get(sid) ?? null, y: val(r[v]) }));
    });
  else
    L.rows.forEach(r => {
      if (isMissing(r[L.subjVar]) || isMissing(r[spec.time])) return;
      const sid = String(r[L.subjVar]);
      out.push({ s: sid, t: String(r[spec.time]), g: subj.get(sid) ?? null, y: val(r[outcome]) });
    });
  return out;
}
function aLong(spec) {
  const o = (spec.opts = spec.opts || {});
  const fmt = o.format || (spec.time ? "long" : "wide");
  const d = o.dec ?? SET.dec;
  const method = o.method || "auto";
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  R.tags.add("long");
  if (fmt === "wide" && spec.vars.length < 2) {
    R.error = T(
      "Format large : cochez au moins deux colonnes de mesure (une par temps, dans l'ordre chronologique de la table).",
      "Wide format: tick at least two measurement columns."
    );
    return R;
  }
  if (fmt === "long" && (!spec.time || !spec.vars.length)) {
    R.error = T(
      "Format long : choisissez la variable temps et au moins une mesure.",
      "Long format: choose the time variable and at least one outcome."
    );
    return R;
  }
  if (!data.vars.some(v => v.id === (o.subject || P.cle)) && fmt === "long") {
    R.error = T("Identifiant du sujet introuvable dans cette table.", "Subject identifier not found.");
    return R;
  }
  const outcomes = fmt === "wide" ? [null] : spec.vars;
  let first = true;
  const checks = [];
  const used = new Set();
  const Ls = [];
  const G0 = spec.group ? groupsOf(data, rows, spec.group) : null;
  const gl = G0 ? G0.lv : [];
  R.cols = [T("Temps", "Time"), ...(G0 ? gl.flatMap(g => [`${g} : n`, `${g}`]) : ["n", T("Valeur", "Value")])];
  const blank = () => R.cols.map(() => "");
  R.tests = [];
  let curLab = "";
  const testRow = (label, txt, p) => {
    const c = blank();
    c[0] = label;
    c[c.length - 1] = txt;
    R.rows.push({ c, indent: true, p });
    R.tests.push({ outcome: curLab, label, p });
  };
  const ptxt = p => (fmtP(p).startsWith("<") ? "p " : "p = ") + fmtP(p);
  for (const oc of outcomes) {
    const L = longData(spec, oc);
    Ls.push(L);
    L.warn.forEach(w => R.warnings.push(w));
    if (L.nat !== "continue" && L.nat !== "binaire") {
      R.warnings.push(
        T(
          `« ${L.label} » : mesure ni continue ni binaire (nature ${L.nat}) : ignorée.`,
          `"${L.label}": neither continuous nor binary: skipped.`
        )
      );
      continue;
    }
    if (L.times.length < 2) {
      R.warnings.push(T(`« ${L.label} » : moins de deux temps de mesure.`, `"${L.label}": fewer than two time points.`));
      continue;
    }
    curLab = L.label;
    const many = L.times.length > 15;
    const head = blank();
    head[0] = L.label + (L.bin ? ` = ${L.ev}, n (%)` : "");
    R.rows.push({ c: head, bold: true, sep: !first });
    first = false;
    const grp = G0 ? gl : [null];
    const sub = g => L.subj.filter(s => g === null || s.g === g);
    // description par temps
    const useMeanAt = L.times.map(t => {
      if (L.bin) return false;
      if (o.cont === "mean") return true;
      if (o.cont === "median") return false;
      return decide(
        true,
        grp.map(g =>
          sub(g)
            .map(s => s.m.get(t))
            .filter(v => v !== undefined)
        )
      ).normal;
    });
    const allMean = useMeanAt.every(Boolean);
    if (!many)
      L.times.forEach((t, ti) => {
        const c = [t];
        grp.forEach(g => {
          const a = sub(g)
            .map(s => s.m.get(t))
            .filter(v => v !== undefined && v !== null);
          c.push(String(a.length));
          if (L.bin) {
            const k = a.filter(v => v === 1).length;
            c.push(a.length ? `${k} (${fmtPct(k, a.length, d)})` : "—");
          } else c.push(fmtCont(a, allMean, d));
        });
        R.rows.push({ c, indent: true });
      });
    else
      R.warnings.push(
        T(
          `« ${L.label} » : ${L.times.length} temps distincts — description par temps non affichée ; temps traité comme continu.`,
          `"${L.label}": ${L.times.length} time points — time treated as continuous.`
        )
      );
    if (!L.bin) R.notes.push(`${L.label} : ${contLabel(allMean)}.`);
    // tests
    const k = L.times.length;
    const doLmm = !L.bin && (method === "lmm" || method === "lmm_slope" || (method === "auto" && (G0 || many)));
    if (doLmm) {
      const raw = longRaw(L, spec, oc);
      const slope = method === "lmm_slope" || many;
      const D = lmmDesign(L, raw, slope);
      const f = S.lmm(D.y, D.X, D.sid, D.terms);
      if (f.error) {
        R.warnings.push(T("Modèle mixte non estimable : ", "Mixed model not estimable: ") + f.error);
        continue;
      }
      f.tests.forEach((t, i) =>
        testRow(
          `${T("Modèle mixte", "Mixed model")} — ${t.name}${slope && D.terms[i].key !== "group" ? T(" (pente)", " (slope)") : ""}`,
          `F(${t.q}, ${t.df}) = ${fmtN(t.F, 2)} ; ${ptxt(t.p)}`,
          t.p
        )
      );
      used.add("lmm");
      R.tags.add("lmm");
      if (slope) R.tags.add("lmm_slope");
      checks.push([
        L.label,
        T("modèle mixte", "mixed model"),
        `${f.m} ${T("sujets", "subjects")}, ${f.N} ${T("mesures", "measures")}`,
        `CCI = ${fmtN(f.icc, 2)} ; σ = ${fmtN(Math.sqrt(f.sigma2), 2)} ; τ = ${fmtN(Math.sqrt(f.tau2), 2)}`,
        T(`ddl : intra ${f.dfW}, inter ${f.dfB}`, `df: within ${f.dfW}, between ${f.dfB}`)
      ]);
      continue;
    }
    for (const g of grp) {
      // sans groupe : une fois ; groupes binaires : dans chaque groupe
      const ss = sub(g);
      const cols = L.times.map(t => ss.map(s => (s.m.has(t) ? s.m.get(t) : NaN)));
      const lab = g === null ? T("Effet du temps", "Time effect") : `${T("Effet du temps", "Time effect")} — ${g}`;
      const nComp = ss.filter(s => L.times.every(t => s.m.has(t))).length;
      if (L.bin) {
        if (k === 2) {
          const r = S.mcnemar(cols[0], cols[1]);
          testRow(
            `${lab} (McNemar${r.method === "exact" ? T(", exact", ", exact") : ""})`,
            `${T("discordantes", "discordant")} ${r.b} / ${r.c} ; ${ptxt(r.p)}`,
            r.p
          );
          used.add("mcnemar");
          R.tags.add("mcnemar");
        } else {
          const r = S.cochranQ(cols);
          testRow(`${lab} (Q de Cochran)`, `Q(${r.df}) = ${fmtN(r.Q, 2)} ; ${ptxt(r.p)}`, r.p);
          used.add("cochran");
          R.tags.add("cochran");
        }
        checks.push([
          L.label + (g === null ? "" : " — " + g),
          L.bin ? T("binaire", "binary") : "",
          `${nComp} ${T("sujets complets", "complete subjects")} / ${ss.length}`,
          "—",
          "—"
        ]);
        continue;
      }
      if (k === 2) {
        const [x, y] = [cols[0], cols[1]];
        const dd = x.map((v, i) => v - y[i]).filter(isFinite);
        const sw = S.shapiroWilk(dd);
        const par = method === "paired_t" || (method === "auto" && isFinite(sw.p) && sw.p >= SET.alpha);
        if (par) {
          const r = S.pairedT(y, x);
          testRow(
            `${lab} (${testName("paired_t")})`,
            `${T("différence", "difference")} ${fmtN(r.diff, d)} [${fmtN(r.ciLo, d)} ; ${fmtN(r.ciHi, d)}] ; t(${r.df}) = ${fmtN(r.t, 2)} ; ${ptxt(r.p)}`,
            r.p
          );
          used.add("paired_t");
          R.tags.add("paired_t");
        } else {
          const r = S.wilcoxonSR(y, x);
          testRow(
            `${lab} (${testName("wilcoxon")})`,
            `V = ${fmtN(r.V, 1)} ; r = ${fmtN(r.rrb, 2)} ; ${ptxt(r.p)}${r.zeros ? T(` ; ${r.zeros} différence(s) nulle(s) écartée(s)`, `; ${r.zeros} zero difference(s) dropped`) : ""}`,
            r.p
          );
          used.add("wilcoxon");
          R.tags.add("wilcoxon");
        }
        checks.push([
          L.label + (g === null ? "" : " — " + g),
          T("Shapiro-Wilk des différences", "Shapiro–Wilk of differences") + " p = " + swCell(sw),
          `${dd.length} ${T("paires complètes", "complete pairs")} / ${ss.length}`,
          par ? T("normale → t apparié", "normal → paired t") : T("non normale → Wilcoxon", "non-normal → Wilcoxon"),
          "—"
        ]);
      } else {
        const comp = ss.filter(s => L.times.every(t => s.m.has(t)));
        const sws = L.times.map(t => S.shapiroWilk(comp.map(s => s.m.get(t))));
        const par = method === "rm_anova" || (method === "auto" && sws.every(x => isFinite(x.p) && x.p >= SET.alpha));
        if (par) {
          const r = S.rmAnova(cols);
          const useGG = isFinite(r.mauchlyP) && r.mauchlyP < SET.alpha;
          testRow(
            `${lab} (${testName("rm_anova")}${useGG ? T(", correction de Greenhouse-Geisser", ", Greenhouse–Geisser") : ""})`,
            useGG
              ? `F(${fmtN(r.df1 * r.gg, 2)}, ${fmtN(r.df2 * r.gg, 1)}) = ${fmtN(r.F, 2)} ; ${ptxt(r.pGG)} ; η²p = ${fmtN(r.etaP, 3)}`
              : `F(${r.df1}, ${r.df2}) = ${fmtN(r.F, 2)} ; ${ptxt(r.p)} ; η²p = ${fmtN(r.etaP, 3)}`,
            useGG ? r.pGG : r.p
          );
          used.add("rm_anova");
          R.tags.add("rm_anova");
          if (useGG) R.tags.add("gg");
          checks.push([
            L.label + (g === null ? "" : " — " + g),
            "Shapiro-Wilk p : " + sws.map(swCell).join(" ; "),
            `${r.n} ${T("sujets complets", "complete subjects")} / ${ss.length}`,
            `Mauchly W = ${fmtN(r.mauchlyW, 3)}, p = ${fmtP(r.mauchlyP)}`,
            `ε GG = ${fmtN(r.gg, 3)} ; ε HF = ${fmtN(r.hf, 3)}`
          ]);
        } else {
          const r = S.friedman(cols);
          testRow(`${lab} (Friedman)`, `χ²(${r.df}) = ${fmtN(r.Q, 2)} ; W de Kendall = ${fmtN(r.W, 2)} ; ${ptxt(r.p)}`, r.p);
          used.add("friedman");
          R.tags.add("friedman");
          checks.push([
            L.label + (g === null ? "" : " — " + g),
            "Shapiro-Wilk p : " + sws.map(swCell).join(" ; "),
            `${r.n} ${T("sujets complets", "complete subjects")} / ${ss.length}`,
            T("normalité rejetée → Friedman", "non-normal → Friedman"),
            "—"
          ]);
        }
      }
    }
    if (L.bin && G0) {
      L.times.forEach(t => {
        const tab = [1, 0].map(v => gl.map(g => sub(g).filter(s => s.m.get(t) === v).length));
        const ct = S.contingencyTest(tab);
        if (isFinite(ct.p)) {
          testRow(`${T("Comparaison des groupes", "Group comparison")} — ${t} (${testName(ct.test)})`, ptxt(ct.p), ct.p);
          used.add(ct.test);
          R.tags.add(ct.test);
        }
      });
    }
  }
  const nS = new Set();
  Ls.forEach(L => L.subj.forEach(s => nS.add(s.id)));
  R.n = nS.size;
  R.notes.unshift(
    T(
      `${nS.size} sujets ; format ${fmt === "wide" ? "large (une colonne par temps)" : "long (une ligne par mesure)"}.`,
      `${nS.size} subjects; ${fmt} format.`
    )
  );
  if (used.size) R.notes.push(T("Tests : ", "Tests: ") + [...used].map(testName).join(" ; ") + ".");
  if (used.has("lmm"))
    R.notes.push(
      T(
        "Modèle mixte : intercept aléatoire par sujet, estimation REML, toutes les mesures disponibles (hypothèse de données manquantes au hasard) ; facteurs codés en somme nulle ; tests de Wald F, ddl inter/intra-sujets (comme nlme::lme).",
        "Mixed model: random intercept per subject, REML, all available measures (MAR); sum-to-zero coding; Wald F tests, between/within df (as nlme::lme)."
      )
    );
  if (
    used.has("paired_t") ||
    used.has("wilcoxon") ||
    used.has("rm_anova") ||
    used.has("friedman") ||
    used.has("mcnemar") ||
    used.has("cochran")
  )
    R.notes.push(
      T(
        "Tests appariés et à mesures répétées sur les sujets complets (mesurés à tous les temps).",
        "Paired/repeated-measures tests on complete subjects."
      )
    );
  if (R.filterText) {
    R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
    R.tags.add("filter");
  }
  R.checks = {
    title: T("Conditions d'application", "Assumption checks"),
    cols: [
      T("Mesure", "Measure"),
      T("Normalité", "Normality"),
      T("Effectif", "Sample"),
      T("Décision", "Decision"),
      T("Détails", "Details")
    ],
    rows: checks
  };
  R.groupLabel = G0 ? vLabel(data, spec.group) : null;
  return R;
}

/* ---------- 13. Analyse de survie (délai jusqu'à un évènement) ----------
   Temps : variable de durée, ou différence entre deux dates (unité choisie) ; statut : variable binaire, évènement = modalité choisie
   (les autres modalités renseignées = censure). Horizon facultatif : censure administrative à ce temps.
   Présentation « km » : effectifs, évènements, médiane de survie [IC 95 %] et survie aux temps demandés par groupe (Kaplan-Meier,
   IC log, comme survfit), test du log-rank. Présentation « cox » : HR bruts et ajustés (Cox, ex æquo d'Efron), test des risques
   proportionnels (cox.zph, transformation km), garde-fou de 10 évènements par paramètre. */
const UNIT_DAYS = { jours: 1, semaines: 7, mois: 30.4375, annees: 365.25 };
const unitName = u =>
  ({ jours: T("jours", "days"), semaines: T("semaines", "weeks"), mois: T("mois", "months"), annees: T("années", "years") })[u] || u;
/** Date (texte ISO, date Excel déjà convertie) → nombre de jours depuis 1970 ; NaN si illisible. */
function dayNum(v) {
  if (isMissing(v)) return NaN;
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return NaN;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  return isFinite(ms) ? ms / 864e5 : NaN;
}
function survData(spec, data, rows) {
  const o = spec.opts || {};
  const mode = o.tmode || "duree";
  const u = o.unit || "jours";
  const st = o.status;
  let time =
    mode === "dates"
      ? rows.map(r => {
          const a = dayNum(r[o.t0]),
            b = dayNum(r[o.t1]);
          return isFinite(a) && isFinite(b) ? (b - a) / (UNIT_DAYS[u] || 1) : NaN;
        })
      : rows.map(r => num(r[spec.time]));
  const ev = o.event || (st ? mainLevel(data, st, rows) : "");
  let status = rows.map(r => (!st || isMissing(r[st]) ? NaN : +(String(r[st]) === String(ev))));
  const neg = time.filter(t => isFinite(t) && t < 0).length;
  time = time.map(t => (isFinite(t) && t >= 0 ? t : NaN));
  const H = num(o.horizon);
  if (isFinite(H) && H > 0) {
    status = status.map((s, i) => (isFinite(time[i]) && time[i] > H ? 0 : s));
    time = time.map(t => (isFinite(t) && t > H ? H : t));
  }
  const unitLab = mode === "dates" ? unitName(u) : vUnit(data, spec.time) || o.unitLabel || "";
  const ok = time.map((t, i) => isFinite(t) && (status[i] === 0 || status[i] === 1));
  const nOk = ok.filter(Boolean).length;
  const tLabel = mode === "dates" ? `${vLabel(data, o.t0)} → ${vLabel(data, o.t1)}` : vLabel(data, spec.time);
  return {
    time,
    status,
    ev,
    unitLab,
    neg,
    nOk,
    nExcl: rows.length - nOk,
    H: isFinite(H) && H > 0 ? H : null,
    mode,
    tLabel,
    stLabel: st ? vLabel(data, st) : ""
  };
}
function survTimes(o) {
  return String(o.times ?? "")
    .split(/[;\s]+/)
    .map(num)
    .filter(t => isFinite(t) && t > 0);
}
function aSurv(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const d = o.dec ?? 2;
  if ((o.tmode || "duree") === "duree" ? !spec.time : !(o.t0 && o.t1)) {
    R.error = T(
      "Choisissez la variable de temps (durée), ou les deux dates (début et fin).",
      "Choose the time variable, or start and end dates."
    );
    return R;
  }
  if (!o.status) {
    R.error = T("Choisissez la variable de statut (évènement survenu oui / non).", "Choose the status (event) variable.");
    return R;
  }
  const SD = survData(spec, data, rows);
  const { time, status } = SD;
  R.tags.add("surv");
  if (!SD.nOk) {
    R.error = T("Aucune observation avec un temps et un statut renseignés.", "No observation with both time and status.");
    return R;
  }
  const u = SD.unitLab ? " " + SD.unitLab : "";
  const ts = survTimes(o);
  const show = o.show && o.show !== "auto" ? o.show : spec.vars.length ? "cox" : "km";
  const G = spec.group ? groupsOf(data, rows, spec.group) : null;
  const gl = G ? G.lv : [];
  const gOf = rows.map(r => (G ? G.of(r) : "Tous"));
  if (show === "km") {
    R.cols = [
      G ? vLabel(data, spec.group) : T("Population", "Population"),
      "N",
      T("Évènements, n (%)", "Events, n (%)"),
      T("Médiane de survie", "Median survival") + (SD.unitLab ? ", " + SD.unitLab : "") + T(" [IC 95 %]", " [95% CI]"),
      ...ts.map(t => T(`Survie à ${fmtN(t, 0)}${u}, % [IC 95 %]`, `Survival at ${fmtN(t, 0)}${u}, % [95% CI]`))
    ];
    const lvls = G ? gl : ["Tous"];
    const fits = [];
    const line = (lab, idx) => {
      const f = M.km(
        idx.map(i => time[i]),
        idx.map(i => status[i])
      );
      fits.push(f);
      const md = f.median;
      const mtxt = isFinite(md.est)
        ? `${fmtN(md.est, d)} [${isFinite(md.lo) ? fmtN(md.lo, d) : "—"} ; ${isFinite(md.hi) ? fmtN(md.hi, d) : T("non atteinte", "NR")}]`
        : T("non atteinte", "not reached");
      R.rows.push({
        c: [
          lab,
          String(f.n),
          `${f.events} (${fmtPct(f.events, f.n)})`,
          mtxt,
          ...ts.map(t => {
            const a = M.survAt(f, t);
            return a.surv === 1 && !isFinite(a.lower)
              ? "100"
              : `${fmtN(100 * a.surv, 1)} [${isFinite(a.lower) ? fmtN(100 * a.lower, 1) : "—"} ; ${isFinite(a.upper) ? fmtN(100 * a.upper, 1) : "—"}]`;
          })
        ]
      });
    };
    if (G) {
      const all = time.map((_, i) => i).filter(i => isFinite(time[i]) && (status[i] === 0 || status[i] === 1) && gOf[i] !== null);
      line(T("Ensemble", "Overall"), all);
      R.rows[R.rows.length - 1].bold = true;
      gl.forEach(l =>
        line(
          l,
          all.filter(i => gOf[i] === l)
        )
      );
    } else
      line(
        T("Ensemble", "Overall"),
        time.map((_, i) => i).filter(i => isFinite(time[i]) && (status[i] === 0 || status[i] === 1))
      );
    R.tags.add("km");
    if (G && gl.length >= 2) {
      const idx = time.map((_, i) => i).filter(i => isFinite(time[i]) && (status[i] === 0 || status[i] === 1) && gOf[i] !== null);
      const lr = M.logrank(
        idx.map(i => time[i]),
        idx.map(i => status[i]),
        idx.map(i => gOf[i])
      );
      R.tags.add("logrank");
      R.p = lr.p;
      R.notes.push(
        T(
          `Test du log-rank : χ²(${lr.df}) = ${fmtN(lr.chi2, 2)}, p ${fmtP(lr.p).startsWith("<") ? "" : "= "}${fmtP(lr.p)}.`,
          `Log-rank test: χ²(${lr.df}) = ${fmtN(lr.chi2, 2)}, P ${fmtP(lr.p).startsWith("<") ? "" : "= "}${fmtP(lr.p)}.`
        )
      );
      R.logrank = lr;
    }
    const allIdx = time.map((_, i) => i).filter(i => isFinite(time[i]) && (status[i] === 0 || status[i] === 1));
    const rev = M.km(
      allIdx.map(i => time[i]),
      allIdx.map(i => 1 - status[i])
    ).median;
    R.notes.push(
      T(
        `Estimateur de Kaplan-Meier ; IC 95 % par transformation logarithmique (Greenwood). Évènement : ${SD.stLabel} = ${SD.ev} ; autres situations = censure. Durée médiane de suivi (Kaplan-Meier inversé) : ${isFinite(rev.est) ? fmtN(rev.est, d) + u : "non estimable"}.`,
        `Kaplan–Meier estimator; 95% CI with log transformation (Greenwood). Event: ${SD.stLabel} = ${SD.ev}; otherwise censored. Median follow-up (reverse Kaplan–Meier): ${isFinite(rev.est) ? fmtN(rev.est, d) + u : "not estimable"}.`
      )
    );
  } else {
    const facs = [...(spec.group ? [spec.group] : []), ...spec.vars.filter(v => v !== spec.group)];
    const allCols = [];
    const uni = [];
    for (const v of facs) {
      const dc = designCols(data, rows, v);
      if (!dc.length) continue;
      const m = M.cox(
        time,
        status,
        dc.map(c => c.x),
        dc.map(c => c.name)
      );
      dc.forEach((c, j) => {
        uni.push({ name: c.name, co: m.coefs ? m.coefs[j] : null, ok: m.converged, v });
        allCols.push({ ...c, v });
      });
    }
    R.cols = [
      T("Facteur", "Factor"),
      T("HR brut [IC 95 %]", "Crude HR [95% CI]"),
      T("p brut", "Crude P"),
      T("HR ajusté [IC 95 %]", "Adjusted HR [95% CI]"),
      T("p ajusté", "Adjusted P")
    ];
    const mv = allCols.length
      ? M.cox(
          time,
          status,
          allCols.map(c => c.x),
          allCols.map(c => c.name)
        )
      : null;
    const okMV = mv && !mv.error && mv.converged && mv.epv >= 10 && allCols.length > 1;
    const hr = c => {
      const k = adec(c.ciLo, c.ciHi, 2);
      return `${fmtN(c.hr, k)} [${fmtN(c.ciLo, k)} ; ${fmtN(c.ciHi, k)}]`;
    };
    uni.forEach((x, j) => {
      const a = okMV ? mv.coefs[j] : null;
      R.rows.push({
        c: [
          x.name,
          x.co && x.ok ? hr(x.co) : T("non estimable", "not estimable"),
          x.co && x.ok ? fmtP(x.co.p) : "—",
          a ? hr(a) : "—",
          a ? fmtP(a.p) : "—"
        ],
        p: x.co ? x.co.p : NaN
      });
    });
    R.tags.add("cox");
    if (mv && !mv.error) {
      R.notes.push(
        T(
          `Modèle de Cox (ex æquo traités par la méthode d'Efron) ; évènement : ${SD.stLabel} = ${SD.ev}. Modèle multivarié sur ${mv.n} observations complètes, ${mv.events} évènements, ${allCols.length} paramètre(s), ${fmtN(mv.epv, 1)} évènements par paramètre.`,
          `Cox model (Efron ties); event: ${SD.stLabel} = ${SD.ev}. Multivariable model on ${mv.n} complete observations, ${mv.events} events, ${allCols.length} parameter(s), ${fmtN(mv.epv, 1)} events per parameter.`
        )
      );
      if (allCols.length > 1 && !okMV)
        R.warnings.push(
          mv.epv < 10
            ? T(
                "Modèle multivarié non présenté : moins de 10 évènements par paramètre (risque de sur-ajustement).",
                "Multivariable model withheld: < 10 events per parameter."
              )
            : T("Modèle multivarié non présenté : non-convergence (HR infini ou colonnes colinéaires).", "Model withheld: non-convergence.")
        );
      const fitZ = okMV ? mv : allCols.length === 1 ? mv : null;
      if (fitZ && fitZ.converged) {
        const terms = [];
        let c0 = 0;
        const byV = new Map();
        allCols.forEach((c, j) => {
          if (!byV.has(c.v)) byV.set(c.v, []);
          byV.get(c.v).push(j);
        });
        byV.forEach((cols, v) => terms.push({ name: vLabel(data, v), cols }));
        const z = M.coxZph(fitZ, terms);
        R.tags.add("zph");
        R.checks = {
          title: T(
            "Hypothèse des risques proportionnels (résidus de Schoenfeld, cox.zph)",
            "Proportional hazards (Schoenfeld residuals, cox.zph)"
          ),
          cols: [T("Terme", "Term"), "χ²", T("ddl", "df"), "p", T("Conclusion", "Conclusion")],
          rows: z.map(x => [
            x.global ? T("Global", "Global") : x.name,
            fmtN(x.chi2, 2),
            String(x.df),
            fmtP(x.p),
            x.p < SET.alpha ? T("hypothèse rejetée", "assumption rejected") : T("non rejetée", "not rejected")
          ])
        };
        const bad = z.filter(x => !x.global && x.p < SET.alpha);
        if (bad.length)
          R.warnings.push(
            T(
              `Risques proportionnels douteux pour : ${bad.map(x => x.name).join(", ")} (p < ${fmtN(SET.alpha, 2)}). Envisagez une stratification sur ce facteur ou un effet dépendant du temps ; l'HR est alors un effet moyen sur le suivi.`,
              `Proportional hazards questionable for: ${bad.map(x => x.name).join(", ")}. Consider stratification or a time-varying effect.`
            )
          );
        R.notes.push(
          T(
            `Test du rapport de vraisemblance : χ²(${fitZ.p}) = ${fmtN(fitZ.LR, 2)}, ${pEq(fitZ.pLR)} ; indice de concordance C de Harrell (apparent, non validé) = ${fmtN(fitZ.concordance.C, 2)}.`,
            `Likelihood-ratio test: χ²(${fitZ.p}) = ${fmtN(fitZ.LR, 2)}, ${pEq(fitZ.pLR)}; Harrell's C (apparent) = ${fmtN(fitZ.concordance.C, 2)}.`
          )
        );
      }
      R.forest = uni.filter(x => x.co && x.ok).map(x => ({ name: x.name, or: x.co.hr, lo: x.co.ciLo, hi: x.co.ciHi }));
      if (G && gl.length >= 2) {
        const pl = coxLogLogPlot(
          time,
          status,
          gOf.map(g => (g === "Tous" ? null : g))
        );
        if (pl) {
          R.plots = [...(R.plots || []), pl];
          R.notes.push(
            T(
              "Graphique log(−log S(t)) selon log(t) : des courbes à peu près parallèles sont compatibles avec des risques proportionnels pour le groupe.",
              "log(−log S(t)) vs log(t): roughly parallel curves support proportional hazards for the group."
            )
          );
        }
      }
    }
    if (o.mi && allCols.length > 1) {
      const ev = status.filter((s2, i) => s2 === 1 && isFinite(time[i])).length;
      if (ev / allCols.length >= 10) applyMI(R, miAdjusted(data, rows, facs, "cox", { time, status, m: o.mim }), true, 2);
    }
    R.notes.push(
      T("HR : rapport des risques instantanés ; IC de Wald. Analyse exploratoire.", "HR: hazard ratio; Wald CI. Exploratory analysis.")
    );
  }
  if (SD.H)
    R.notes.push(
      T(`Suivi tronqué à ${fmtN(SD.H, 0)}${u} (censure administrative au-delà).`, `Follow-up truncated at ${fmtN(SD.H, 0)}${u}.`)
    );
  if (SD.nExcl)
    R.notes.push(
      T(
        `${SD.nExcl} observation(s) exclue(s) : temps ou statut manquant${SD.neg ? `, dont ${SD.neg} temps négatif(s) (date de fin antérieure au début)` : ""}.`,
        `${SD.nExcl} observation(s) excluded (missing time or status${SD.neg ? `, ${SD.neg} negative` : ""}).`
      )
    );
  if (SD.neg)
    R.warnings.push(T(`${SD.neg} temps négatif(s) : vérifiez l'ordre des dates.`, `${SD.neg} negative time(s): check date order.`));
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.event = SD.ev;
  return R;
}

/* ---------- 14. Courbe ROC et performance diagnostique ----------
   Référence (spec.group, modalité « malade » = opts.event) ; marqueurs (spec.vars, numériques). AUC et IC 95 % de DeLong ;
   seuil de Youden (milieu entre valeurs consécutives, comme pROC) ou seuil imposé ; Se, Sp, VPP, VPN (IC exacts de Clopper-Pearson),
   rapports de vraisemblance (IC log). Plusieurs marqueurs : comparaison appariée des AUC (DeLong) au premier marqueur. */
function rocData(spec, data, rows) {
  const o = spec.opts || {};
  const ev = o.event || mainLevel(data, spec.group, rows);
  return { ev, y: rows.map(r => (isMissing(r[spec.group]) ? NaN : +(String(r[spec.group]) === String(ev)))) };
}
function aRoc(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const d = o.dec ?? 2;
  if (!spec.group || !spec.vars.length) {
    R.error = T(
      "Choisissez la référence (malade oui / non) et au moins un marqueur numérique.",
      "Choose the reference standard and at least one numeric marker."
    );
    return R;
  }
  const { ev, y } = rocData(spec, data, rows);
  const pc = (v, ci) => `${fmtN(100 * v, 1)} [${fmtN(100 * ci[0], 1)} ; ${fmtN(100 * ci[1], 1)}]`;
  R.cols = [
    T("Marqueur", "Marker"),
    T("Malades / non-malades", "Diseased / non-diseased"),
    T("AUC [IC 95 %]", "AUC [95% CI]"),
    isFinite(num(o.cut)) && spec.vars.length === 1 ? T("Seuil choisi", "Chosen cut-off") : T("Seuil (Youden)", "Cut-off (Youden)"),
    T("Se, % [IC 95 %]", "Se, % [95% CI]"),
    T("Sp, % [IC 95 %]", "Sp, % [95% CI]"),
    T("VPP, % [IC 95 %]", "PPV, % [95% CI]"),
    T("VPN, % [IC 95 %]", "NPV, % [95% CI]"),
    T("RV+ [IC 95 %]", "LR+ [95% CI]"),
    T("RV− [IC 95 %]", "LR− [95% CI]")
  ];
  const fits = [];
  let prevTxt = "";
  for (const v of spec.vars) {
    const sc = rows.map(r => num(r[v]));
    const f = M.roc(sc, y, o.dir || "auto", spec.vars.length === 1 ? num(o.cut) : NaN);
    fits.push({ v, f, sc });
    if (f.error) {
      R.rows.push({ c: [vLabel(data, v), `${f.n1} / ${f.n0}`, "—", "—", "—", "—", "—", "—", "—", "—"] });
      continue;
    }
    const s = f.sel;
    const lab =
      vLabel(data, v) +
      (vUnitX(data, v) ? `, ${vUnitX(data, v)}` : "") +
      (f.dir === "lower" ? T(" (valeurs basses = positif)", " (low values = positive)") : "");
    R.rows.push({
      c: [
        lab,
        `${f.n1} / ${f.n0}`,
        `${fmtN(f.auc, 2)} [${fmtN(f.ciLo, 2)} ; ${fmtN(f.ciHi, 2)}]`,
        s ? `${f.dir === "lower" ? "≤" : "≥"} ${fmtN(s.t, d)}` : "—",
        s ? pc(s.sens, s.sensCI) : "—",
        s ? pc(s.spec, s.specCI) : "—",
        s ? pc(s.ppv, s.ppvCI) : "—",
        s ? pc(s.npv, s.npvCI) : "—",
        s && isFinite(s.lrPos) ? `${fmtN(s.lrPos, 2)} [${fmtN(s.lrPosCI[0], 2)} ; ${fmtN(s.lrPosCI[1], 2)}]` : "—",
        s && isFinite(s.lrNeg) ? `${fmtN(s.lrNeg, 2)} [${fmtN(s.lrNegCI[0], 2)} ; ${fmtN(s.lrNegCI[1], 2)}]` : "—"
      ],
      v,
      auc: f.auc
    });
    if (!prevTxt) prevTxt = fmtN((100 * f.n1) / (f.n1 + f.n0), 1);
  }
  R.tags.add("roc");
  const ok = fits.filter(x => !x.f.error);
  if (ok.length >= 2) {
    R.tags.add("delong_test");
    ok.slice(1).forEach(x => {
      const t = M.rocTest(ok[0].sc, x.sc, y, ok[0].f.dir, x.f.dir);
      if (t.error) return;
      R.notes.push(
        T(
          `Comparaison des AUC (DeLong, appariée, ${t.n} sujets ayant les deux mesures) : ${vLabel(data, ok[0].v)} ${fmtN(t.auc1, 2)} vs ${vLabel(data, x.v)} ${fmtN(t.auc2, 2)}, différence ${fmtN(t.diff, 2)}, ${pEq(t.p)}.`,
          `AUC comparison (paired DeLong, ${t.n} subjects): ${fmtN(t.auc1, 2)} vs ${fmtN(t.auc2, 2)}, difference ${fmtN(t.diff, 2)}, ${pEq(t.p)}.`
        )
      );
    });
  }
  R.notes.push(
    T(
      `Référence : ${vLabel(data, spec.group)} = ${ev} (malades). AUC : aire sous la courbe ROC, IC 95 % de DeLong. Seuil ${isFinite(num(o.cut)) && spec.vars.length === 1 ? "imposé" : "maximisant l'indice de Youden (Se + Sp − 1), milieu entre deux valeurs observées"} ; Se, Sp, VPP, VPN : IC exacts de Clopper-Pearson ; RV : rapports de vraisemblance. Les VPP et VPN dépendent de la prévalence observée dans l'échantillon (${prevTxt} %).`,
      `Reference: ${vLabel(data, spec.group)} = ${ev}. AUC with DeLong 95% CI. Cut-off ${isFinite(num(o.cut)) ? "chosen by the user" : "maximizing Youden's index"}; exact Clopper–Pearson CIs; LR: likelihood ratios. PPV and NPV depend on the sample prevalence (${prevTxt}%).`
    )
  );
  if (!isFinite(num(o.cut)) && ok.length)
    R.notes.push(
      T(
        "Seuil optimisé sur les mêmes données : performances optimistes, à valider sur un échantillon indépendant.",
        "Cut-off optimized on the same data: optimistic, needs external validation."
      )
    );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.event = ev;
  R.rocFits = ok.map(x => ({ v: x.v, auc: x.f.auc }));
  return R;
}

/* ---------- 15. Régressions linéaire, de Poisson et binomiale négative ----------
   Issue numérique (spec.outcome) ; facteurs (spec.vars) codés comme la régression logistique ; décalage facultatif (log de la durée
   d'exposition) pour les comptages. Univarié puis multivarié (présenté si ≥ 10 observations par paramètre et convergence). */
const REGFAM = {
  linear: T("linéaire (moindres carrés)", "linear (least squares)"),
  poisson: T("de Poisson (comptages)", "Poisson (counts)"),
  negbin: T("binomiale négative (comptages surdispersés)", "negative binomial (overdispersed counts)"),
  ordinal: T("logistique ordinale (odds proportionnels : mRS, Cormack, échelles)", "ordinal logistic (proportional odds)")
};
/** Régression logistique ordinale à odds proportionnels (lot 3, § 2.5) : OR communs, seuils, poids facultatifs, IC sandwich ou groupés, test de Brant (global et par variable). */
function aOrdinalReg(spec, R, data, rows) {
  const o = spec.opts || {};
  const y = spec.outcome;
  const lv = levelsOfVar(data, y, rows);
  if (lv.length < 3) {
    R.error = T("L'issue doit avoir au moins trois modalités ordonnées.", "The outcome needs at least three ordered levels.");
    return R;
  }
  const rk = new Map(lv.map((l, k) => [String(l), k]));
  const Y = rows.map(r => (isMissing(r[y]) || !rk.has(String(r[y])) ? NaN : rk.get(String(r[y]))));
  const cols = [];
  spec.vars.filter(v => v !== y && v !== o.wvar && v !== o.fe).forEach(v => designCols(data, rows, v).forEach(c => cols.push(c)));
  if (o.fe) {
    const st = rows.map(r => (isMissing(r[o.fe]) ? null : String(r[o.fe])));
    const cnt = new Map();
    st.forEach(s2 => {
      if (s2 !== null) cnt.set(s2, (cnt.get(s2) || 0) + 1);
    });
    const L2 = [...cnt.keys()].sort((a, b) => cnt.get(b) - cnt.get(a) || a.localeCompare(b));
    L2.slice(1).forEach(l =>
      cols.push({ name: `${vLabel(data, o.fe)} = ${l}`, fe: true, x: st.map(s2 => (s2 === null ? NaN : +(s2 === l))) })
    );
    R.feRef = L2[0];
  }
  const W = o.wvar ? rows.map(r => num(r[o.wvar])) : null;
  const cl = o.se === "cluster" && o.clvar ? rows.map(r => (isMissing(r[o.clvar]) ? null : String(r[o.clvar]))) : null;
  const idx = rows
    .map((_, i) => i)
    .filter(i => isFinite(Y[i]) && cols.every(c => isFinite(c.x[i])) && (!W || (isFinite(W[i]) && W[i] >= 0)) && (!cl || cl[i] !== null));
  const present = [...new Set(idx.map(i => Y[i]))].sort((a, b) => a - b);
  const re = new Map(present.map((k, j) => [k, j]));
  if (present.length < 3) {
    R.error = T("Moins de trois catégories observées.", "Fewer than three observed categories.");
    return R;
  }
  const Yy = idx.map(i => re.get(Y[i])),
    X = idx.map(i => cols.map(c => c.x[i])),
    Ww = W ? idx.map(i => W[i]) : null;
  const f = M.ordinalLogit(Yy, X, Ww, cl ? idx.map(i => cl[i]) : null);
  if (f.error) {
    R.error = T("Modèle non estimable : ", "Model not estimable: ") + f.error;
    return R;
  }
  const useModel = !o.se || o.se === "model";
  const se = useModel ? f.seModel : f.se;
  const z = qnorm975;
  const br = M.brantTest(Yy, X, Ww);
  R.cols = [
    T("Facteur", "Factor"),
    T("OR commun [IC 95 %]", "Common OR [95% CI]"),
    "p",
    T("Brant (odds proportionnels) p", "Brant (proportional odds) P")
  ];
  cols.forEach((c, j) => {
    if (c.fe) return;
    const b = f.beta[j],
      s2 = se[j];
    const p = 2 * (1 - S.pnorm(Math.abs(b / s2)));
    const k = adec(Math.exp(b - z * s2), Math.exp(b + z * s2), 2);
    R.rows.push({
      c: [
        c.name,
        `${fmtN(Math.exp(b), k)} [${fmtN(Math.exp(b - z * s2), k)} ; ${fmtN(Math.exp(b + z * s2), k)}]`,
        fmtP(p),
        br.error ? "—" : fmtP(br.vars[j].p)
      ],
      p
    });
  });
  f.theta.forEach((th, k) =>
    R.rows.push({
      c: [T(`Seuil ${lv[present[k]]} | ${lv[present[k + 1]]}`, `Cut-point ${lv[present[k]]} | ${lv[present[k + 1]]}`), fmtN(th, 3), "", ""],
      muted: true
    })
  );
  R.nUsed = idx.length;
  R.p = R.rows[0] ? R.rows[0].p : NaN;
  R.ordinal = { beta: f.beta, se, theta: f.theta, brant: br, n: idx.length, G: f.G };
  R.notes.push(
    T(
      `Régression logistique ordinale à odds proportionnels (logit cumulatif) ; issue : ${vLabel(data, y)} (${lv.join(" < ")}) ; OR commun : cotes d'une catégorie plus élevée par unité du facteur (ou par rapport à la modalité de référence) ; ${idx.length} observations complètes${W ? ` ; pondérée par ${vLabel(data, o.wvar)}` : ""}${o.fe ? ` ; effets fixes de ${vLabel(data, o.fe)} (référence : ${R.feRef})` : ""} ; erreurs-types ${useModel ? T("fondées sur le modèle", "model-based") : cl ? T(`robustes agrégées par ${vLabel(data, o.clvar)} (${f.G} grappes)`, "cluster-robust") : T("robustes « sandwich » HC0", "robust sandwich HC0")}.`,
      `Proportional-odds ordinal logistic regression; outcome: ${vLabel(data, y)}; ${idx.length} observations.`
    )
  );
  if (!br.error) {
    R.notes.push(
      T(
        `Test de Brant global : χ² = ${fmtN(br.chi2, 2)}, ${br.df} ddl, ${pEq(br.p)}${br.p < 0.05 ? " : l'hypothèse des odds proportionnels est rejetée ; présentez aussi les OR par seuil" : ""}.`,
        `Brant test: χ² = ${fmtN(br.chi2, 2)}, ${br.df} df, ${pEq(br.p)}.`
      )
    );
    if (br.p < 0.05)
      R.warnings.push(T("Hypothèse des odds proportionnels rejetée (test de Brant).", "Proportional odds rejected (Brant)."));
  }
  if (f.G && f.G < 20) R.warnings.push(T(`Seulement ${f.G} grappes : erreurs-types groupées imprécises.`, `Only ${f.G} clusters.`));
  R.tags.add("ordinal");
  R.tags.add("brant");
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}
function regFit(fam, y, X, off) {
  if (fam === "linear")
    return M.ols(
      y,
      X,
      X[0].map((_, j) => j)
    );
  if (fam === "poisson") return M.glmFit(y, X, "poisson", { offset: off });
  return M.negbin(y, X, { offset: off });
}
function regRows(fam, ycol, cols, off) {
  const ok = ycol.map(
    (v, i) =>
      isFinite(v) &&
      cols.every(c => isFinite(c.x[i])) &&
      (!off || isFinite(off[i])) &&
      (fam === "linear" || (v >= 0 && Number.isInteger(v)))
  );
  const idx = ycol.map((_, i) => i).filter(i => ok[i]);
  return { idx, y: idx.map(i => ycol[i]), X: idx.map(i => [1, ...cols.map(c => c.x[i])]), off: off ? idx.map(i => off[i]) : null };
}
function aReg(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const fam = regFam(data, spec, o);
  const d = o.dec ?? 2;
  if (!spec.outcome || !spec.vars.length) {
    R.error = T(
      "Choisissez la variable à expliquer (numérique) et au moins un facteur.",
      "Choose the numeric outcome and at least one predictor."
    );
    return R;
  }
  if (fam === "ordinal") return aOrdinalReg(spec, R, data, rows);
  if (wModelOn(o)) {
    if (fam === "negbin") {
      R.error = T(
        "Pondération, effets fixes et erreurs robustes : disponibles pour les régressions linéaire et de Poisson (pas binomiale négative).",
        "Weights/fixed effects/robust SEs: linear and Poisson only."
      );
      return R;
    }
    return aWeighted(
      R,
      data,
      rows,
      spec,
      fam === "linear" ? "gaussian" : "poisson",
      rows.map(r => num(r[spec.outcome])),
      vLabel(data, spec.outcome)
    );
  }
  const yv = rows.map(r => num(r[spec.outcome]));
  const off =
    fam !== "linear" && o.offset
      ? rows.map(r => {
          const t = num(r[o.offset]);
          return t > 0 ? Math.log(t) : NaN;
        })
      : null;
  if (fam !== "linear" && yv.some(v => isFinite(v) && (v < 0 || !Number.isInteger(v))))
    R.warnings.push(
      T(
        "Des valeurs de l'issue ne sont pas des entiers positifs : elles sont exclues (modèle de comptage).",
        "Non-count outcome values excluded."
      )
    );
  const lin = fam === "linear";
  const eff = lin ? "β" : "IRR";
  R.cols = [
    T("Facteur", "Factor"),
    `${eff} ${T("brut", "crude")} [${T("IC 95 %", "95% CI")}]`,
    T("p brut", "Crude P"),
    `${eff} ${T("ajusté", "adjusted")} [${T("IC 95 %", "95% CI")}]`,
    T("p ajusté", "Adjusted P")
  ];
  const allCols = [];
  const uni = [];
  for (const v of spec.vars) {
    const dc = designCols(data, rows, v);
    if (!dc.length) continue;
    const D = regRows(fam, yv, dc, off);
    if (D.y.length <= dc.length + 1) {
      dc.forEach(c => uni.push({ name: c.name, co: null }));
      continue;
    }
    const f = regFit(fam, D.y, D.X, D.off);
    const co = f.error
      ? null
      : lin
        ? f.coefs
        : M.coefTable(
            f,
            D.X[0].map((_, j) => j),
            fam === "poisson" ? "poisson" : "negbin"
          );
    dc.forEach((c, j) => {
      uni.push({ name: c.name, co: co ? co[j + 1] : null });
      allCols.push({ ...c, v });
    });
  }
  const D = allCols.length ? regRows(fam, yv, allCols, off) : null;
  const mv = D && D.y.length > allCols.length + 1 ? regFit(fam, D.y, D.X, D.off) : null;
  const opp = D ? D.y.length / (allCols.length + 1) : 0;
  const okMV = mv && !mv.error && allCols.length > 1 && opp >= 10;
  const coM =
    mv && !mv.error
      ? lin
        ? mv.coefs
        : M.coefTable(
            mv,
            D.X[0].map((_, j) => j),
            fam === "poisson" ? "poisson" : "negbin"
          )
      : null;
  const cell = c => {
    if (lin) {
      const k = adec(c.lo, c.hi, d);
      return `${fmtN(c.b, k)} [${fmtN(c.lo, k)} ; ${fmtN(c.hi, k)}]`;
    }
    const k = adec(c.expLo, c.expHi, 2);
    return `${fmtN(c.exp, k)} [${fmtN(c.expLo, k)} ; ${fmtN(c.expHi, k)}]`;
  };
  uni.forEach((u, j) => {
    const a = okMV ? coM[j + 1] : null;
    R.rows.push({
      c: [u.name, u.co ? cell(u.co) : "—", u.co ? fmtP(u.co.p) : "—", a ? cell(a) : "—", a ? fmtP(a.p) : "—"],
      p: u.co ? u.co.p : NaN
    });
  });
  R.tags.add("reg_" + fam);
  if (mv && !mv.error) {
    const ylab = vLabel(data, spec.outcome) + (vUnitX(data, spec.outcome) ? ` (${vUnitX(data, spec.outcome)})` : "");
    R.nUsed = D.y.length;
    R.qcm = { opp };
    R.notes.push(
      T(
        `Régression ${REGFAM[fam]} ; variable expliquée : ${ylab}${off ? ` ; décalage : log(${vLabel(data, o.offset)})` : ""}. Modèle multivarié sur ${D.y.length} observations complètes, ${allCols.length} paramètre(s) hors constante (${fmtN(opp, 1)} observations par paramètre).`,
        `${REGFAM[fam]} regression; outcome: ${ylab}${off ? `; offset: log(${vLabel(data, o.offset)})` : ""}. Multivariable model on ${D.y.length} complete observations, ${allCols.length} parameter(s).`
      )
    );
    if (allCols.length > 1 && !okMV)
      R.warnings.push(
        T(
          "Modèle multivarié non présenté : moins de 10 observations par paramètre.",
          "Multivariable model withheld: < 10 observations per parameter."
        )
      );
    const ck = [];
    if (lin) {
      R.notes.push(
        T(
          `R² = ${fmtN(mv.r2, 3)} ; R² ajusté = ${fmtN(mv.ar2, 3)} ; F(${mv.df1}, ${mv.df2}) = ${fmtN(mv.F, 2)}, ${pEq(mv.pF)} ; écart-type résiduel = ${fmtN(mv.sigma, d)}.`,
          `R² = ${fmtN(mv.r2, 3)}; adjusted R² = ${fmtN(mv.ar2, 3)}; F(${mv.df1}, ${mv.df2}) = ${fmtN(mv.F, 2)}, ${pEq(mv.pF)}; residual SD = ${fmtN(mv.sigma, d)}.`
        )
      );
      const sw = S.shapiroWilk(mv.resid);
      ck.push([
        T("Normalité des résidus (Shapiro-Wilk)", "Residual normality (Shapiro–Wilk)"),
        swCell(sw),
        isFinite(sw.p) && sw.p < SET.alpha
          ? T("rejetée : IC à interpréter avec prudence (ou transformer l'issue)", "rejected: interpret CIs cautiously")
          : T("non rejetée", "not rejected")
      ]);
    } else {
      const disp = mv.pearson / (D.y.length - D.X[0].length);
      ck.push([
        T("Surdispersion (χ² de Pearson / ddl)", "Overdispersion (Pearson χ²/df)"),
        fmtN(disp, 2),
        fam === "poisson" && disp > 1.5
          ? T("surdispersion : préférez la binomiale négative", "overdispersion: prefer negative binomial")
          : T("acceptable", "acceptable")
      ]);
      if (fam === "poisson" && disp > 1.5)
        R.warnings.push(
          T(
            `Surdispersion (χ² de Pearson / ddl = ${fmtN(disp, 2)}) : les IC du modèle de Poisson sont trop étroits ; préférez la régression binomiale négative.`,
            `Overdispersion (${fmtN(disp, 2)}): prefer negative binomial.`
          )
        );
      const aic = -2 * mv.ll + 2 * (D.X[0].length + (fam === "negbin" && !mv.poissonLike ? 1 : 0));
      R.notes.push(
        T(
          `IRR : rapport des taux d'incidence ; IC de Wald. Déviance = ${fmtN(mv.dev, 2)} ; AIC = ${fmtN(aic, 1)}${fam === "negbin" ? (mv.poissonLike ? " ; aucune surdispersion (θ infini) : modèle de Poisson" : ` ; paramètre de dispersion θ = ${fmtN(mv.theta, 3)} (ES ${fmtN(mv.thetaSE, 3)})`) : ""}.`,
          `IRR: incidence rate ratio; Wald CI. Deviance = ${fmtN(mv.dev, 2)}; AIC = ${fmtN(aic, 1)}${fam === "negbin" && !mv.poissonLike ? `; θ = ${fmtN(mv.theta, 3)}` : ""}.`
        )
      );
    }
    if (allCols.length > 1) {
      const X = D.X;
      const vf = lin
        ? mv.vif
        : M.ols(
            D.y.map(Number),
            X,
            X[0].map((_, j) => j)
          ).vif;
      const mx = Math.max(...vf.filter(isFinite));
      ck.push([
        T("Colinéarité (VIF maximal)", "Collinearity (max VIF)"),
        fmtN(mx, 2),
        mx > 5 ? T("élevée : facteurs redondants", "high: redundant factors") : T("acceptable", "acceptable")
      ]);
      if (mx > 5)
        R.warnings.push(
          T(
            `Colinéarité élevée (VIF maximal ${fmtN(mx, 1)}) : certains facteurs sont redondants.`,
            `High collinearity (max VIF ${fmtN(mx, 1)}).`
          )
        );
    }
    R.checks = {
      title: T("Conditions d'application", "Assumption checks"),
      cols: [T("Vérification", "Check"), T("Valeur", "Value"), T("Conclusion", "Conclusion")],
      rows: ck
    };
    if (okMV || allCols.length === 1)
      attachDiagnostics(
        R,
        modelDiagnostics(R, {
          X: D.X,
          y: D.y,
          mu: mv.mu,
          family: lin ? "gaussian" : fam,
          theta: mv.theta,
          ids: D.idx.map(i => rows[i][P.cle] ?? (rows[i].__i ?? i) + 1),
          names: allCols.map(c => c.name),
          beta: mv.beta,
          kind: lin ? "lin" : "count",
          d
        })
      );
  } else if (mv && mv.error) R.warnings.push(T("Modèle non estimable : ", "Model not estimable: ") + mv.error);
  if (o.mi && allCols.length > 1) {
    const nOut = yv.filter((v, i) => isFinite(v) && (!off || isFinite(off[i]))).length;
    if (nOut / (allCols.length + 1) >= 10) applyMI(R, miAdjusted(data, rows, spec.vars, fam, { y: yv, off, m: o.mim }), !lin, d);
  }
  if (lin)
    R.notes.push(
      T(
        "β : variation moyenne de l'issue pour une unité du facteur (ou par rapport à la modalité de référence) ; IC de Student.",
        "β: mean change in the outcome per unit (or vs reference); t-based CI."
      )
    );
  R.notes.push(T("Analyse exploratoire.", "Exploratory analysis."));
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.forest = uni
    .filter(u => u.co)
    .map(u => ({ name: u.name, or: lin ? u.co.b : u.co.exp, lo: lin ? u.co.lo : u.co.expLo, hi: lin ? u.co.hi : u.co.expHi }));
  return R;
}

/* ---------- 16. Score de propension (appariement ou pondération) ----------
   Exposition binaire (spec.group, modalité « exposé » = opts.event) ; facteurs de confusion (spec.vars) ; issue facultative (spec.outcome).
   Score estimé par régression logistique. Appariement 1:1 sans remise au plus proche voisin, caliper = opts.caliper × ET du logit
   du score (0,2 par défaut), ou pondération inverse (IPTW stabilisée : effet moyen dans la population ; ou ATT). Équilibre : DMS avant / après
   (dénominateur : ET de l'échantillon non ajusté). Effet : régression pondérée (ou sur l'échantillon apparié) avec variance robuste. */
const PSMETH = {
  match: T("appariement 1:k (plus proche voisin, caliper)", "1:k nearest-neighbour matching (caliper)"),
  iptw: T("pondération inverse stabilisée (IPTW, effet moyen dans la population)", "stabilized inverse probability weighting (IPTW, ATE)"),
  att: T("pondération des non-exposés (effet chez les exposés, ATT)", "ATT weighting (effect among the exposed)"),
  atc: T("pondération des exposés (effet chez les non-exposés, ATC)", "ATC weighting (effect among the unexposed)"),
  overlap: T("poids de recouvrement (effet dans la population de recouvrement, ATO)", "overlap weights (ATO)"),
  strat: T(
    "stratification sur les quantiles du score (pondération par strate, effet moyen)",
    "stratification on score quantiles (marginal mean weighting, ATE)"
  ),
  adjust: T(
    "ajustement de la régression de l'issue sur le score (effet conditionnel)",
    "outcome regression adjusted for the score (conditional effect)"
  ),
  aipw: T("estimateur doublement robuste (AIPW, effet moyen)", "doubly robust estimator (AIPW, ATE)")
};
const PS_ESTIMAND = { match: "ATT", iptw: "ATE", att: "ATT", atc: "ATC", overlap: "ATO", strat: "ATE", adjust: "—", aipw: "ATE" };
function psCompute(spec, data, rows) {
  const o = spec.opts || {};
  const lvE = levelsOfVar(data, spec.group, rows);
  const ev = o.event || stdPosLevel(lvE);
  if (!ev)
    return {
      error: T(
        `Choisissez la modalité « exposé » de ${vLabel(data, spec.group)} (modalités : ${lvE.join(", ")}) : elle ne peut pas être déduite automatiquement.`,
        `Choose the exposed level of ${vLabel(data, spec.group)} (levels: ${lvE.join(", ")}).`
      ),
      needEvent: lvE
    };
  if (!lvE.includes(String(ev)))
    return {
      error: T(
        `La modalité « exposé » « ${ev} » n'existe pas (modalités : ${lvE.join(", ")}).`,
        `Exposed level "${ev}" not found (levels: ${lvE.join(", ")}).`
      ),
      needEvent: lvE
    };
  const refLv = lvE.filter(l => l !== String(ev));
  const t = rows.map(r => (isMissing(r[spec.group]) ? NaN : +(String(r[spec.group]) === String(ev))));
  const cols = [];
  spec.vars
    .filter(v => v !== spec.group && v !== spec.outcome)
    .forEach(v =>
      designCols(data, rows, v).forEach(c => {
        const m = c.name.match(/^(.*) : (.*) vs (.*)$/);
        cols.push({ ...c, v, lab: m ? `${vLabel(data, v)} = ${m[2]}` : vLabel(data, v) });
      })
    );
  /* données manquantes des facteurs : cas complets (défaut) ou méthode de l'indicateur (valeur remplacée par la moyenne ou 0, indicatrice ajoutée) */
  const nMissCov = t.filter((tv, i) => isFinite(tv) && !cols.every(c => isFinite(c.x[i]))).length;
  if (o.psmiss === "indicator") {
    cols.slice().forEach(c => {
      const obs = c.x.filter((v, i) => isFinite(t[i]) && isFinite(v));
      if (obs.length === c.x.filter((_, i) => isFinite(t[i])).length) return;
      const m = S.mean(obs);
      const ind = c.x.map(v => +!isFinite(v));
      const nm = ind.filter((v, i) => v && isFinite(t[i])).length;
      const both = [0, 1].every(g => ind.some((v, i) => v && t[i] === g));
      c.x = c.x.map(v => (isFinite(v) ? v : m));
      /* indicatrice seulement si assez de manquants dans les deux groupes (sinon séparation) : sinon, simple remplacement par la moyenne */
      if (nm >= 10 && both && !cols.some(z => z.name === c.v + " (manquant)"))
        cols.push({ name: c.v + " (manquant)", lab: vLabel(data, c.v) + T(" : manquant", ": missing"), v: c.v, x: ind });
    });
  }
  const ok = t.map((tv, i) => isFinite(tv) && cols.every(c => isFinite(c.x[i])));
  const idx = t.map((_, i) => i).filter(i => ok[i]);
  if (!cols.length) return { error: T("Cochez au moins un facteur de confusion.", "Tick at least one confounder.") };
  /* modèle du score : termes quadratiques facultatifs pour les variables continues */
  const mcols = cols.slice();
  if (o.quad)
    cols.forEach(c => {
      const xs = idx.map(i => c.x[i]);
      if (!xs.every(v => v === 0 || v === 1)) {
        const mu = S.mean(xs);
        mcols.push({ name: c.name + "²", lab: c.lab + "²", x: c.x.map(v => (v - mu) ** 2) });
      }
    });
  const fit = S.logistic(
    idx.map(i => t[i]),
    mcols.map(c => idx.map(i => c.x[i])),
    mcols.map(c => c.name)
  );
  if (!fit.coefs || fit.separation)
    return {
      error: T(
        "Score de propension non estimable (séparation : un facteur prédit parfaitement l'exposition).",
        "Propensity score not estimable (separation)."
      )
    };
  const beta = fit.coefs.map(c => c.b);
  const lp = rows.map((_, i) => (ok[i] ? beta[0] + mcols.reduce((s, c, j) => s + beta[j + 1] * c.x[i], 0) : NaN));
  const ps = lp.map(v => 1 / (1 + Math.exp(-v)));
  const method = PSMETH[o.method] ? o.method : "match";
  const w = rows.map(() => 0);
  let pairs = null,
    cal = NaN;
  const pairOf = [];
  let strata = null;
  const pt = S.mean(idx.map(i => t[i]));
  if (method === "match") {
    const lps = idx.map(i => lp[i]);
    const mu = S.mean(lps);
    const sdl = Math.sqrt(S.sum(lps.map(v => (v - mu) ** 2)) / (lps.length - 1));
    cal = (isFinite(num(o.caliper)) ? num(o.caliper) : 0.2) * sdl;
    const K = Math.max(1, Math.min(5, Math.round(num(o.ratio) || 1)));
    if (K === 1) {
      pairs = M.psMatch(
        lp.map((v, i) => (ok[i] ? v : NaN)),
        t,
        cal
      );
      pairs.forEach(([a, b], k) => {
        w[a] = 1;
        w[b] = 1;
        pairOf[a] = k;
        pairOf[b] = k;
      });
    } else {
      const used = new Set();
      let act = new Set(idx.filter(i => t[i] === 1));
      const grp = new Map();
      for (let r = 0; r < K && act.size; r++) {
        const pr = M.psMatch(
          lp.map((v, i) => (ok[i] && ((t[i] === 1 && act.has(i)) || (t[i] === 0 && !used.has(i))) ? v : NaN)),
          t,
          cal
        );
        const nouv = new Set();
        pr.forEach(([a, b]) => {
          used.add(b);
          nouv.add(a);
          if (!grp.has(a)) grp.set(a, []);
          grp.get(a).push(b);
        });
        act = nouv;
      }
      pairs = [];
      [...grp.entries()].forEach(([a, L], k) => {
        w[a] = 1;
        pairOf[a] = k;
        L.forEach(b => {
          w[b] = 1 / L.length;
          pairOf[b] = k;
        });
        pairs.push([a, ...L]);
      });
    }
  } else if (method === "strat") {
    const K = Math.max(2, Math.min(10, Math.round(num(o.nstrat) || 5)));
    const sv = idx.map(i => ps[i]);
    const cuts = [...new Set(Array.from({ length: K - 1 }, (_, k) => S.quantile(sv, (k + 1) / K)))];
    strata = rows.map(() => -1);
    idx.forEach(i => {
      strata[i] = cuts.filter(c => ps[i] > c).length;
    });
    const n = new Map();
    idx.forEach(i => {
      const k = strata[i] + "|" + t[i];
      n.set(k, (n.get(k) || 0) + 1);
    });
    idx.forEach(i => {
      const n1 = n.get(strata[i] + "|1") || 0,
        n0 = n.get(strata[i] + "|0") || 0;
      w[i] = n1 && n0 ? ((n1 + n0) * (t[i] ? pt : 1 - pt)) / (t[i] ? n1 : n0) : 0;
    });
  } else if (method === "adjust" || method === "aipw")
    idx.forEach(i => {
      w[i] = 1;
    });
  else {
    idx.forEach(i => {
      const e = ps[i];
      w[i] =
        method === "att"
          ? t[i]
            ? 1
            : e / (1 - e)
          : method === "atc"
            ? t[i]
              ? (1 - e) / e
              : 1
            : method === "overlap"
              ? t[i]
                ? 1 - e
                : e
              : t[i]
                ? pt / e
                : (1 - pt) / (1 - e);
    });
  }
  /* troncature : percentiles (1–99, 5–95, ou valeur saisie) ou seuil fixe (poids plafonnés) */
  const trPct = o.trmode === "p1" ? 1 : o.trmode === "p5" ? 5 : o.trmode === "none" || o.trmode === "fixe" ? NaN : num(o.trunc);
  const tr = ["iptw", "att", "atc", "strat"].includes(method) && isFinite(trPct) && trPct > 0 ? trPct / 100 : 0;
  const trFix =
    ["iptw", "att", "atc", "strat", "overlap"].includes(method) && o.trmode === "fixe" && isFinite(num(o.trfix)) && num(o.trfix) > 0
      ? num(o.trfix)
      : 0;
  if (trFix)
    idx.forEach(i => {
      if (w[i] > trFix) w[i] = trFix;
    });
  if (tr) {
    const ws = idx
      .map(i => w[i])
      .filter(v => v > 0)
      .sort((a, b) => a - b);
    const lo = S.quantile(ws, tr),
      hi = S.quantile(ws, 1 - tr);
    idx.forEach(i => {
      if (w[i] > 0) w[i] = Math.min(hi, Math.max(lo, w[i]));
    });
  }
  return {
    ev,
    refLv,
    lvE,
    t,
    cols,
    mcols,
    ok,
    idx,
    fit,
    lp,
    ps,
    w,
    pairs,
    cal,
    pairOf,
    method,
    strata,
    pt,
    nMissCov,
    trPct: tr ? tr * 100 : 0,
    trFix
  };
}
/** Traitement de l'issue du score de propension selon sa nature : continue (différence de moyennes), binaire (OR et différence de risque),
    ordinale ou à plus de deux modalités : choix explicite obligatoire (modèle ordinal recommandé, score numérique, ou dichotomie au seuil choisi). */
/* ---------- E-value (VanderWeele et Ding 2017) et calibration sur les covariables mesurées (lot 3, § 2.7) ---------- */
const evOf = r => {
  if (!(r > 0) || !isFinite(r)) return NaN;
  const x = r >= 1 ? r : 1 / r;
  return x + Math.sqrt(x * (x - 1));
};
/** E-value de l'estimation et de la borne de l'IC la plus proche de 1 (= 1 si l'IC contient 1), sur l'échelle du risque relatif. */
function eValue(rr, lo, hi, how) {
  const point = evOf(rr);
  const ci = isFinite(lo) && isFinite(hi) ? (lo <= 1 && hi >= 1 ? 1 : evOf(rr >= 1 ? lo : hi)) : NaN;
  return { rr, lo, hi, point, ci, how: how || "rr" };
}
const EV_HOW = () => ({
  rr: T("risque relatif", "risk ratio"),
  d: T("différence standardisée d convertie en RR ≈ exp(0,91 × d)", "standardized difference d converted to RR ≈ exp(0.91 × d)"),
  or: T("OR converti en RR par la racine carrée (issue fréquente)", "OR converted to RR by square root (common outcome)"),
  wo: T(
    "win odds traité comme un odds ratio, converti en RR par la racine carrée",
    "win odds treated as an odds ratio, square-root conversion"
  )
});
function eValueNote(E) {
  if (!E || !isFinite(E.point)) return "";
  return T(
    `E-value : ${fmtN(E.point, 2)} pour l'estimation${isFinite(E.ci) ? ` ; ${E.ci === 1 ? "1 pour l'IC 95 % (il contient la valeur nulle)" : `${fmtN(E.ci, 2)} pour la borne de l'IC 95 % la plus proche de 1`}` : ""} (${EV_HOW()[E.how]}) — un facteur de confusion non mesuré devrait être associé à l'exposition et à l'issue par un risque relatif d'au moins cette valeur, au-delà des facteurs pris en compte, pour annuler l'estimation (ou rendre l'IC compatible avec l'absence d'effet).`,
    `E-value: ${fmtN(E.point, 2)} for the estimate${isFinite(E.ci) ? `; ${fmtN(E.ci, 2)} for the CI bound closest to 1` : ""} (${EV_HOW()[E.how]}).`
  );
}
/** Calibration : association de chaque covariable mesurée avec l'exposition (DMS avant ajustement) et avec le critère, convertie en RR ≈ exp(0,91 × |d|) ; facteur de biais B = RRx·RRy/(RRx + RRy − 1) comparé à l'estimation et à la borne de l'IC. */
function evCalibration(R, cols, idx, t, yv, binO, bal, E) {
  if (!E || !isFinite(E.point)) return;
  const rrObs = E.rr >= 1 ? E.rr : 1 / E.rr;
  const rrCI = isFinite(E.ci) && E.ci > 1 ? (E.rr >= 1 ? E.lo : 1 / E.hi) : 1;
  const rows = [];
  const pts = [];
  cols.forEach((c, k) => {
    const ii = idx.filter(i => isFinite(c.x[i]) && isFinite(yv[i]));
    if (ii.length < 3) return;
    const x = ii.map(i => c.x[i]),
      y = ii.map(i => yv[i]);
    let dy;
    if (binO) {
      const a1 = x.filter((_, q) => y[q] === 1),
        a0 = x.filter((_, q) => y[q] === 0);
      const bin = x.every(v => v === 0 || v === 1);
      const sd = bin
        ? Math.sqrt((S.mean(a1) * (1 - S.mean(a1)) + S.mean(a0) * (1 - S.mean(a0))) / 2)
        : Math.sqrt((S.variance(a1) + S.variance(a0)) / 2);
      dy = a1.length && a0.length && sd > 0 ? (S.mean(a1) - S.mean(a0)) / sd : NaN;
    } else {
      const mx = S.mean(x),
        my = S.mean(y);
      let sxy = 0,
        sxx = 0,
        syy = 0;
      x.forEach((v, q) => {
        sxy += (v - mx) * (y[q] - my);
        sxx += (v - mx) ** 2;
        syy += (y[q] - my) ** 2;
      });
      const r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
      dy = Math.abs(r) < 1 ? (2 * r) / Math.sqrt(1 - r * r) : NaN;
    }
    const dx = bal[k] ? bal[k].before : NaN;
    if (!isFinite(dx) || !isFinite(dy)) return;
    const rx = Math.exp(0.91 * Math.abs(dx)),
      ry = Math.exp(0.91 * Math.abs(dy));
    const B = (rx * ry) / (rx + ry - 1);
    pts.push({ lab: c.lab, rx, ry, B });
    rows.push([
      c.lab,
      fmtN(Math.abs(dx), 3),
      fmtN(rx, 2),
      fmtN(Math.abs(dy), 3),
      fmtN(ry, 2),
      fmtN(B, 2),
      B >= rrObs ? T("oui", "yes") : T("non", "no"),
      rrCI > 1 ? (B >= rrCI ? T("oui", "yes") : T("non", "no")) : "—"
    ]);
  });
  if (!rows.length) return;
  R.extra = R.extra || [];
  R.extra.push({
    title: T(
      "Calibration de l'E-value sur les covariables mesurées (échelle du risque relatif)",
      "E-value calibration against measured covariates (risk-ratio scale)"
    ),
    cols: [
      T("Covariable", "Covariate"),
      T("|DMS| avec l'exposition (avant ajustement)", "|SMD| with exposure (before)"),
      T("RR équivalent", "Equivalent RR"),
      T("|d| avec le critère", "|d| with outcome"),
      T("RR équivalent", "Equivalent RR"),
      T("Facteur de biais B", "Bias factor B"),
      T("Un facteur non mesuré de cette force annulerait-il l'estimation ?", "Would explain away the estimate?"),
      T("… la borne de l'IC ?", "… the CI bound?")
    ],
    rows
  });
  R.evCalib = pts;
  const xmax = Math.max(E.point * 1.6, ...pts.map(p => p.rx * 1.1), 2),
    ymax = Math.max(E.point * 1.6, ...pts.map(p => p.ry * 1.1), 2);
  const curve = r0 => {
    const xs = [],
      ys = [];
    for (let k = 1; k <= 120; k++) {
      const x = r0 + ((xmax - r0) * k) / 120 + 1e-9;
      const y = (r0 * (x - 1)) / (x - r0);
      if (y <= ymax * 1.05) {
        xs.push(x);
        ys.push(y);
      }
    }
    return { xs, ys };
  };
  const C = pal();
  const c1 = curve(rrObs),
    c2 = rrCI > 1 ? curve(rrCI) : null;
  R.plots = R.plots || [];
  R.plots.push({
    name: T(
      "Calibration de l'E-value : force des covariables mesurées comparée à l'E-value",
      "E-value calibration: strength of measured covariates"
    ),
    traces: [
      {
        type: "scatter",
        mode: "lines",
        name: T(`Annule l'estimation (RR ${fmtN(rrObs, 2)})`, `Explains away the estimate`),
        x: c1.xs,
        y: c1.ys,
        line: { color: C[1] }
      },
      ...(c2
        ? [
            {
              type: "scatter",
              mode: "lines",
              name: T(`Annule la borne de l'IC (RR ${fmtN(rrCI, 2)})`, `Explains away the CI bound`),
              x: c2.xs,
              y: c2.ys,
              line: { color: C[1], dash: "dash" }
            }
          ]
        : []),
      {
        type: "scatter",
        mode: "markers+text",
        name: T("Covariables mesurées", "Measured covariates"),
        x: pts.map(p => p.rx),
        y: pts.map(p => p.ry),
        text: pts.map(p => p.lab),
        textposition: "top right",
        marker: { color: C[0], size: 8 }
      },
      {
        type: "scatter",
        mode: "markers",
        name: T(`E-value (${fmtN(E.point, 2)})`, `E-value`),
        x: [E.point],
        y: [E.point],
        marker: { color: C[1], size: 10, symbol: "diamond" }
      }
    ],
    layout: {
      xaxis: { title: { text: T("Association avec l'exposition (RR)", "Association with exposure (RR)") }, range: [1, xmax] },
      yaxis: { title: { text: T("Association avec le critère (RR)", "Association with outcome (RR)") }, range: [1, ymax] }
    }
  });
  R.notes.push(
    T(
      "Calibration de l'E-value : pour chaque covariable mesurée, association avec l'exposition (DMS avant ajustement) et avec le critère (DMS entre patients avec et sans l'évènement, ou corrélation convertie en d = 2r/√(1 − r²)), converties en RR ≈ exp(0,91 × |d|) ; un facteur non mesuré aussi fort qu'une covariable produit au plus le biais B = RRx·RRy/(RRx + RRy − 1) (Ding et VanderWeele 2016).",
      "E-value calibration: each measured covariate's associations with exposure and outcome converted to RR ≈ exp(0.91|d|); bias factor B = RRx·RRy/(RRx + RRy − 1)."
    )
  );
}

function psOutcomeMode(data, spec, rows, o, method) {
  const nat = vNature(data, spec.outcome);
  const lab = vLabel(data, spec.outcome);
  if (nat === "continue") return { mode: "cont", nat, levels: [] };
  const lv = levelsOfVar(data, spec.outcome, rows);
  if (lv.length <= 2) return { mode: "bin", nat, levels: lv };
  const mode = o.otreat || "";
  const numeric = lv.every(l => isFinite(num(l)));
  const ordi = nat === "ordinale" || (numeric && nat !== "nominale");
  const blk = msg => ({ mode, nat, levels: lv, block: msg, ordi });
  if (!mode)
    return blk(
      T(
        `Issue « ${lab} » ${ordi ? "ordinale" : `à ${lv.length} modalités`} (${lv.join(", ")}) : choisissez son traitement dans « Traitement de l'issue » (${ordi ? "modèle ordinal à odds proportionnels recommandé, score numérique, ou dichotomie au seuil de votre choix" : "dichotomie au seuil de votre choix"}). Aucun effet n'est estimé tant que ce choix n'est pas fait.`,
        `Outcome "${lab}" has ${lv.length} levels: choose how to analyse it in "Outcome handling" (ordinal model recommended, numeric score, or a dichotomy you choose). No effect is estimated until then.`
      )
    );
  if (mode === "ord") {
    if (!ordi)
      return blk(
        T(
          "Le modèle ordinal suppose des modalités ordonnées : déclarez la variable « ordinale » au dictionnaire, ou dichotomisez-la.",
          "The ordinal model needs ordered levels."
        )
      );
    if (method === "aipw")
      return blk(
        T(
          "Le modèle ordinal n'est pas disponible avec l'estimateur doublement robuste : choisissez une pondération ou l'appariement.",
          "Ordinal model not available with AIPW."
        )
      );
    return { mode, nat, levels: lv };
  }
  if (mode === "cont") {
    if (!numeric)
      return blk(
        T(
          `Les modalités de « ${lab} » ne sont pas toutes numériques (${lv.join(", ")}) : elles ne peuvent pas être traitées comme un score.`,
          "Levels are not all numeric."
        )
      );
    return { mode, nat, levels: lv };
  }
  if (mode === "dich") {
    const ev = parseLevelSet(o.oevent, lv);
    if (!ev.length || ev.length === lv.length)
      return blk(
        T(
          `Indiquez dans « Modalités comptées comme évènement » les modalités de « ${lab} » qui définissent l'évènement (ex. « 1 », « 1;2 » ou « ≥ 3 » ; modalités : ${lv.join(", ")}).`,
          `Give the levels counted as the event (e.g. "1", "1;2" or ">= 3").`
        )
      );
    const rest = lv.filter(l => !ev.includes(l));
    return { mode, nat, levels: lv, evSet: ev, desc: `${ev.join(", ")} vs ${rest.join(", ")}` };
  }
  return blk(T("Traitement de l'issue inconnu.", "Unknown outcome handling."));
}
/** Issue ordinale : régression logistique ordinale (odds proportionnels) pondérée par les poids du score (ou ajustée sur le score), IC sandwich ; test de Brant. */
function psOrdinalOutcome(R, data, spec, rows, o, P0, oi, c) {
  const { idx, t, w, isMatch, noW, fmtC } = c;
  const lv = oi.levels;
  const rk = new Map(lv.map((l, k) => [String(l), k]));
  const oLab = vLabel(data, spec.outcome);
  const yo = rows.map(r => (isMissing(r[spec.outcome]) || !rk.has(String(r[spec.outcome])) ? NaN : rk.get(String(r[spec.outcome]))));
  const use = idx.filter(i => isFinite(yo[i]) && w[i] > 0);
  const cl = isMatch ? use.map(i => P0.pairOf[i]) : null;
  const present = [...new Set(use.map(i => yo[i]))].sort((a, b) => a - b);
  const re = new Map(present.map((k, j) => [k, j]));
  const Y = use.map(i => re.get(yo[i]));
  const adj = P0.method === "adjust";
  const X = adj ? use.map(i => [t[i], P0.lp[i]]) : use.map(i => [t[i]]);
  const W = adj ? null : use.map(i => w[i]);
  const pctB = (g, k) => {
    const ii = idx.filter(i => t[i] === g && isFinite(yo[i]));
    return ii.filter(i => yo[i] === k).length / ii.length;
  };
  const pctA = (g, k) => {
    const ii = use.filter(i => t[i] === g);
    const sw = S.sum(ii.map(i => w[i]));
    return S.sum(ii.filter(i => yo[i] === k).map(i => w[i])) / sw;
  };
  lv.forEach((l, k) =>
    R.rows.push({
      c: [
        (k === 0 ? T("Issue : ", "Outcome: ") + oLab + " = " : " = ") + l + ", %",
        fmtC(pctB(1, k), true),
        fmtC(pctB(0, k), true),
        "",
        fmtC(noW ? pctB(1, k) : pctA(1, k), true),
        fmtC(noW ? pctB(0, k) : pctA(0, k), true),
        ""
      ],
      bold: k === 0
    })
  );
  if (present.length < 3) {
    R.warnings.push(
      T("Moins de trois catégories observées : modèle ordinal impossible ; dichotomisez l'issue.", "Fewer than three observed categories.")
    );
    return;
  }
  const f = M.ordinalLogit(Y, X, W, cl);
  if (f.error) {
    R.warnings.push(T("Modèle ordinal non estimable : ", "Ordinal model not estimable: ") + f.error);
    return;
  }
  const z = qnorm975,
    b = f.beta[0],
    se = f.se[0],
    pO = 2 * (1 - S.pnorm(Math.abs(b / se)));
  const br = M.brantTest(Y, X, W);
  R.effect = {
    or: Math.exp(b),
    orLo: Math.exp(b - z * se),
    orHi: Math.exp(b + z * se),
    pOr: pO,
    p: pO,
    ordinal: true,
    bin: false,
    oLab,
    brantP: br.error ? NaN : br.p,
    n: use.length
  };
  R.notes.push(
    T(
      `Issue ordinale ${oLab} (${lv.join(" < ")}) : rapport de cotes commun ${adj ? "conditionnel" : "ajusté"} (odds proportionnels ; cotes d'une catégorie plus élevée, exposés vs non exposés) ${fmtN(Math.exp(b), 2)} [IC 95 % ${fmtN(Math.exp(b - z * se), 2)} ; ${fmtN(Math.exp(b + z * se), 2)}], ${pEq(pO)} ; régression logistique ordinale ${adj ? "ajustée sur le logit du score" : "pondérée"} (${use.length} observations ; IC robustes « sandwich »${cl ? ", agrégés par appariement" : ""}).`,
      `Ordinal outcome ${oLab} (${lv.join(" < ")}): common ${adj ? "conditional" : "adjusted"} odds ratio (proportional odds; odds of a higher category, exposed vs unexposed) ${fmtN(Math.exp(b), 2)} [95% CI ${fmtN(Math.exp(b - z * se), 2)}; ${fmtN(Math.exp(b + z * se), 2)}], ${pEq(pO)}; ${adj ? "score-adjusted" : "weighted"} ordinal logistic regression (${use.length} observations; robust sandwich CIs${cl ? " clustered on matched sets" : ""}).`
    )
  );
  if (!br.error) {
    R.notes.push(
      T(
        `Hypothèse des odds proportionnels (test de Brant${W ? ", modèles binaires pondérés" : ""}) : χ² = ${fmtN(br.chi2, 2)}, ${br.df} ddl, ${pEq(br.p)}.`,
        `Proportional odds assumption (Brant test): χ² = ${fmtN(br.chi2, 2)}, ${br.df} df, ${pEq(br.p)}.`
      )
    );
    if (br.p < 0.05)
      R.warnings.push(
        T(
          "Le test de Brant rejette l'hypothèse des odds proportionnels : l'OR commun résume des OR qui varient selon le seuil ; présentez aussi les OR par seuil (dichotomies) ou un score numérique.",
          "Brant test rejects proportional odds."
        )
      );
  }
  const EVo = eValue(Math.sqrt(Math.exp(b)), Math.sqrt(Math.exp(b - z * se)), Math.sqrt(Math.exp(b + z * se)), "or");
  R.evalueObj = EVo;
  R.notes.push(eValueNote(EVo));
  R.tags.add("evalue");
  R.p = pO;
  R.tags.add("ps_effect");
  R.tags.add("ordinal");
}
function aPS(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const d = o.dec ?? 2;
  if (!spec.group || !spec.vars.length) {
    R.error = T("Choisissez l'exposition (binaire) et les facteurs de confusion.", "Choose the binary exposure and the confounders.");
    return R;
  }
  const P0 = psCompute(spec, data, rows);
  if (P0.error) {
    R.error = P0.error;
    return R;
  }
  const { t, cols, idx, w, ps, method } = P0;
  const fmtC = (m, bin) => (bin ? fmtN(100 * m, 1) + " %" : fmtN(m, d));
  const isMatch = method === "match",
    noW = method === "adjust" || method === "aipw";
  const ex = `${vLabel(data, spec.group)} = ${P0.ev}`;
  const exRef = `${vLabel(data, spec.group)} = ${P0.refLv.join(", ")}`;
  R.exposure = { label: vLabel(data, spec.group), ev: P0.ev, ref: P0.refLv };
  if (P0.nMissCov && o.psmiss !== "indicator")
    R.notes.push(
      T(
        `${P0.nMissCov} observation(s) exclue(s) du score pour un facteur manquant (analyse en cas complets).`,
        `${P0.nMissCov} observation(s) excluded for a missing covariate (complete cases).`
      )
    );
  if (P0.nMissCov && o.psmiss === "indicator")
    R.notes.push(
      T(
        `Facteurs manquants (${P0.nMissCov} observation(s)) : méthode de l'indicateur (valeur remplacée par la moyenne, indicatrice ajoutée au modèle du score).`,
        `Missing covariates: missing-indicator method.`
      )
    );
  if (P0.trFix) R.notes.push(T(`Poids plafonnés à ${fmtN(P0.trFix, 2)} (seuil fixe).`, `Weights capped at ${fmtN(P0.trFix, 2)}.`));
  if (o.psexcl)
    R.notes.push(
      T(
        `${vLabel(data, o.psexcl)} a été volontairement exclu(e) du modèle du score ; il (elle) doit être pris(e) en compte ensuite (ajustement, stratification ou effets fixes dans le modèle de l'issue).`,
        `${vLabel(data, o.psexcl)} was deliberately excluded from the score model and must be accounted for afterwards.`
      )
    );
  if (P0.refLv.length > 1)
    R.warnings.push(
      T(
        `L'exposition a ${P0.lvE.length} modalités : les modalités ${P0.refLv.join(", ")} sont regroupées comme référence. Restreignez la sous-population si ce n'est pas voulu.`,
        `Exposure has ${P0.lvE.length} levels: ${P0.refLv.join(", ")} pooled as reference.`
      )
    );
  R.cols = [
    T("Facteur", "Covariate"),
    T("Exposés, avant", "Exposed, before"),
    T("Non exposés, avant", "Unexposed, before"),
    T("DMS avant", "SMD before"),
    T("Exposés, après", "Exposed, after"),
    T("Non exposés, après", "Unexposed, after"),
    T("DMS après", "SMD after")
  ];
  const tt = idx.map(i => t[i]);
  let maxAfter = 0,
    maxVR = 1;
  const bal = [];
  const vrs = [];
  const wvar = (x, ws) => {
    const sw = S.sum(ws);
    const m = S.sum(x.map((v, k) => v * ws[k])) / sw;
    return S.sum(x.map((v, k) => ws[k] * (v - m) ** 2)) / sw;
  };
  cols.forEach(c => {
    const x = idx.map(i => c.x[i]);
    const bin = x.every(v => v === 0 || v === 1);
    const a1 = x.filter((_, k) => tt[k] === 1),
      a0 = x.filter((_, k) => tt[k] === 0);
    const sd = bin
      ? Math.sqrt((S.mean(a1) * (1 - S.mean(a1)) + S.mean(a0) * (1 - S.mean(a0))) / 2)
      : Math.sqrt((S.variance(a1) + S.variance(a0)) / 2);
    const b = M.smdW(
        x,
        tt,
        idx.map(() => 1),
        sd
      ),
      a = M.smdW(
        x,
        tt,
        idx.map(i => w[i]),
        sd
      );
    maxAfter = Math.max(maxAfter, Math.abs(a.smd));
    bal.push({ name: c.lab, v: c.v, before: b.smd, after: a.smd });
    if (!bin) {
      const k1 = idx.map((i, k) => k).filter(k => tt[k] === 1 && w[idx[k]] > 0),
        k0 = idx.map((i, k) => k).filter(k => tt[k] === 0 && w[idx[k]] > 0);
      const vr =
        wvar(
          k1.map(k => x[k]),
          k1.map(k => w[idx[k]])
        ) /
        wvar(
          k0.map(k => x[k]),
          k0.map(k => w[idx[k]])
        );
      if (isFinite(vr) && vr > 0) {
        vrs.push([c.lab, vr]);
        maxVR = Math.max(maxVR, vr, 1 / vr);
      }
    }
    R.rows.push({
      c: [
        c.lab + (bin ? ", %" : T(", moyenne", ", mean")),
        fmtC(b.m1, bin),
        fmtC(b.m0, bin),
        fmtN(Math.abs(b.smd), 3),
        fmtC(a.m1, bin),
        fmtC(a.m0, bin),
        fmtN(Math.abs(a.smd), 3)
      ]
    });
  });
  const n1 = idx.filter(i => t[i] === 1).length,
    n0 = idx.length - n1;
  const ess = g => {
    const ws = idx.filter(i => t[i] === g).map(i => w[i]);
    const s1 = S.sum(ws),
      s2 = S.sum(ws.map(v => v * v));
    return s2 ? (s1 * s1) / s2 : 0;
  };
  const nm0 = idx.filter(i => t[i] === 0 && w[i] > 0).length;
  R.rows.push({
    c: [
      isMatch ? T("Effectif (apparié après)", "N (matched after)") : T("Effectif (effectif efficace après)", "N (effective N after)"),
      String(n1),
      String(n0),
      "",
      isMatch ? String(P0.pairs.length) : fmtN(ess(1), 1),
      isMatch ? String(nm0) : fmtN(ess(0), 1),
      ""
    ],
    bold: true,
    sep: true
  });
  R.tags.add("ps_" + method);
  R.balance = bal;
  /* issue : comparaison ajustée */
  let evalue = null;
  /* issue : nature et traitement explicites (une issue ordinale ou à plus de deux modalités n'est jamais dichotomisée en silence) */
  const oinfo = spec.outcome ? psOutcomeMode(data, spec, rows, o, method) : null;
  if (oinfo) {
    R.outcomeMode = oinfo;
    if (oinfo.block) R.warnings.unshift(oinfo.block);
  }
  if (spec.outcome && oinfo && !oinfo.block && oinfo.mode === "ord")
    psOrdinalOutcome(R, data, spec, rows, o, P0, oinfo, { idx, t, w, isMatch, noW, fmtC, d });
  if (spec.outcome && oinfo && !oinfo.block && oinfo.mode !== "ord") {
    const binO = oinfo.mode === "bin" || oinfo.mode === "dich";
    const oev = oinfo.mode === "bin" ? o.oevent || mainLevel(data, spec.outcome, rows) : oinfo.mode === "dich" ? oinfo.desc : null;
    const yv = rows.map(r =>
      isMissing(r[spec.outcome])
        ? NaN
        : oinfo.mode === "dich"
          ? +oinfo.evSet.includes(String(r[spec.outcome]))
          : binO
            ? +(String(r[spec.outcome]) === String(oev))
            : num(r[spec.outcome])
    );
    if (oinfo.mode === "dich")
      R.notes.push(
        T(
          `Issue dichotomisée par l'utilisateur : ${vLabel(data, spec.outcome)} = ${oinfo.desc}.`,
          `Outcome dichotomised by the user: ${vLabel(data, spec.outcome)} = ${oinfo.desc}.`
        )
      );
    if (oinfo.mode === "cont" && oinfo.nat !== "continue")
      R.notes.push(
        T(
          `Issue ${oinfo.nat} ${vLabel(data, spec.outcome)} analysée comme un score numérique (codes ${oinfo.levels.join(", ")}), au choix de l'utilisateur.`,
          `Outcome analysed as a numeric score, by user choice.`
        )
      );
    const use = idx.filter(i => isFinite(yv[i]) && w[i] > 0);
    const z = qnorm975;
    const k100 = binO ? 100 : 1;
    const dd = binO ? 1 : d;
    const cl = isMatch ? use.map(i => P0.pairOf[i]) : null;
    const pb = g => {
      const k = idx.filter(i => t[i] === g && isFinite(yv[i]));
      return S.mean(k.map(i => yv[i]));
    };
    let dif,
      sdf,
      pr1,
      pr0,
      orTxt = "",
      rrL = null;
    if (method === "aipw") {
      const X = use.map(i => [1, ...cols.map(c => c.x[i])]);
      const fitArm = g => {
        const k = use.map((i, q) => q).filter(q => t[use[q]] === g);
        const f = M.robustGLM(
          k.map(q => yv[use[q]]),
          k.map(q => X[q]),
          k.map(() => 1),
          binO ? "binomial" : "gaussian",
          null
        );
        return f.error ? null : f.beta;
      };
      const b1 = fitArm(1),
        b0 = fitArm(0);
      if (!b1 || !b0) {
        R.warnings.push(
          T(
            "Modèle de l'issue non estimable dans un des groupes : estimateur doublement robuste impossible.",
            "Outcome model not estimable in one arm."
          )
        );
      } else {
        const pred = (b, x) => {
          const e = x.reduce((s, v, j) => s + v * b[j], 0);
          return binO ? 1 / (1 + Math.exp(-e)) : e;
        };
        const ph1 = use.map((i, q) => {
            const m1 = pred(b1, X[q]),
              e = ps[i];
            return (t[i] * (yv[i] - m1)) / e + m1;
          }),
          ph0 = use.map((i, q) => {
            const m0 = pred(b0, X[q]),
              e = ps[i];
            return ((1 - t[i]) * (yv[i] - m0)) / (1 - e) + m0;
          });
        pr1 = S.mean(ph1);
        pr0 = S.mean(ph0);
        dif = pr1 - pr0;
        const inf = ph1.map((v, q) => v - ph0[q] - dif);
        sdf = Math.sqrt(S.sum(inf.map(v => v * v)) / (inf.length - 1) / inf.length);
        if (binO && pr1 > 0 && pr0 > 0) {
          const il = ph1.map((v, q) => (v - pr1) / pr1 - (ph0[q] - pr0) / pr0);
          rrL = [Math.log(pr1 / pr0), Math.sqrt(S.sum(il.map(v => v * v)) / (il.length - 1) / il.length)];
        }
      }
    } else if (method === "adjust") {
      const X = use.map(i => [1, t[i], P0.lp[i]]);
      const Y = use.map(i => yv[i]);
      const lin = M.robustGLM(
        Y,
        X,
        use.map(() => 1),
        "gaussian",
        null
      );
      dif = lin.beta[1];
      sdf = lin.se[1];
      pr1 = pb(1);
      pr0 = pb(0);
      if (binO) {
        const pf = M.wglm(
          Y,
          X,
          use.map(() => 1),
          "poisson",
          { se: "HC0" }
        );
        if (pf && !pf.error) rrL = [pf.beta[1], pf.se[1]];
      }
      if (binO) {
        const lg = M.robustGLM(
          Y,
          X,
          use.map(() => 1),
          "binomial",
          null
        );
        if (!lg.error) {
          const b = lg.beta[1],
            s2 = lg.se[1];
          orTxt = T(
            ` ; rapport de cotes conditionnel ${fmtN(Math.exp(b), 2)} [${fmtN(Math.exp(b - z * s2), 2)} ; ${fmtN(Math.exp(b + z * s2), 2)}], ${pEq(2 * (1 - S.pnorm(Math.abs(b / s2))))}`,
            `; conditional OR ${fmtN(Math.exp(b), 2)} [${fmtN(Math.exp(b - z * s2), 2)}; ${fmtN(Math.exp(b + z * s2), 2)}]`
          );
        }
      }
    } else {
      const X = use.map(i => [1, t[i]]);
      const Y = use.map(i => yv[i]);
      const W = use.map(i => w[i]);
      const lin = M.robustGLM(Y, X, W, "gaussian", cl);
      dif = lin.beta[1];
      sdf = lin.se[1];
      if (binO) {
        const pf = M.wglm(Y, X, W, "poisson", { se: cl ? "cluster" : "HC0", cluster: cl });
        if (pf && !pf.error) rrL = [pf.beta[1], pf.se[1]];
      }
      const pr = g => {
        const k = use.filter(i => t[i] === g);
        return M.wstats(
          k.map(i => yv[i]),
          k.map(i => w[i])
        ).m;
      };
      pr1 = pr(1);
      pr0 = pr(0);
      if (binO) {
        const lg = M.robustGLM(Y, X, W, "binomial", cl);
        if (!lg.error) {
          const b = lg.beta[1],
            s2 = lg.se[1];
          const pp = 2 * (1 - S.pnorm(Math.abs(b / s2)));
          orTxt = T(
            ` ; rapport de cotes ajusté ${fmtN(Math.exp(b), 2)} [${fmtN(Math.exp(b - z * s2), 2)} ; ${fmtN(Math.exp(b + z * s2), 2)}], ${pEq(pp)}`,
            `; adjusted OR ${fmtN(Math.exp(b), 2)} [${fmtN(Math.exp(b - z * s2), 2)}; ${fmtN(Math.exp(b + z * s2), 2)}], ${pEq(pp)}`
          );
          R._orTmp = { or: Math.exp(b), orLo: Math.exp(b - z * s2), orHi: Math.exp(b + z * s2), pOr: pp };
        }
      }
    }
    if (isFinite(dif) && isFinite(sdf)) {
      R.rows.push({
        c: [
          T("Issue : ", "Outcome: ") + vLabel(data, spec.outcome) + (binO ? ` = ${oev}, %` : T(", moyenne", ", mean")),
          fmtC(pb(1), binO),
          fmtC(pb(0), binO),
          "",
          fmtC(pr1, binO),
          fmtC(pr0, binO),
          ""
        ],
        bold: true
      });
      const pd = 2 * (1 - S.pnorm(Math.abs(dif / sdf)));
      let txt = binO
        ? T(
            `Différence de risque ${method === "adjust" ? "conditionnelle" : "ajustée"} (exposés − non exposés) : ${fmtN(100 * dif, 1)} points [IC 95 % ${fmtN(100 * (dif - z * sdf), 1)} ; ${fmtN(100 * (dif + z * sdf), 1)}], ${pEq(pd)}`,
            `Adjusted risk difference: ${fmtN(100 * dif, 1)} points [${fmtN(100 * (dif - z * sdf), 1)}; ${fmtN(100 * (dif + z * sdf), 1)}], ${pEq(pd)}`
          )
        : T(
            `Différence moyenne ${method === "adjust" ? "conditionnelle" : "ajustée"} (exposés − non exposés) : ${fmtN(dif, d)} [IC 95 % ${fmtN(dif - z * sdf, d)} ; ${fmtN(dif + z * sdf, d)}], ${pEq(pd)}`,
            `Adjusted mean difference: ${fmtN(dif, d)} [${fmtN(dif - z * sdf, d)}; ${fmtN(dif + z * sdf, d)}], ${pEq(pd)}`
          );
      R.effect = {
        diff: dif,
        lo: dif - z * sdf,
        hi: dif + z * sdf,
        p: pd,
        bin: binO,
        oLab: vLabel(data, spec.outcome) + (binO ? ` = ${oev}` : ""),
        ...(R._orTmp || {})
      };
      delete R._orTmp;
      let EV = null;
      if (binO && rrL) {
        EV = eValue(Math.exp(rrL[0]), Math.exp(rrL[0] - z * rrL[1]), Math.exp(rrL[0] + z * rrL[1]), "rr");
        txt += T(
          ` ; risque relatif ${method === "adjust" ? "conditionnel " : ""}${fmtN(EV.rr, 2)} [IC 95 % ${fmtN(EV.lo, 2)} ; ${fmtN(EV.hi, 2)}]`,
          `; risk ratio ${fmtN(EV.rr, 2)} [${fmtN(EV.lo, 2)}; ${fmtN(EV.hi, 2)}]`
        );
      } else if (binO && pr0 > 0 && pr1 > 0) {
        EV = eValue(pr1 / pr0, NaN, NaN, "rr");
        txt += T(` ; risque relatif ${fmtN(EV.rr, 2)}`, `; risk ratio ${fmtN(EV.rr, 2)}`);
      } else if (!binO) {
        const sdy = Math.sqrt(S.variance(idx.filter(i => isFinite(yv[i])).map(i => yv[i])));
        EV = eValue(Math.exp((0.91 * dif) / sdy), Math.exp((0.91 * (dif - z * sdf)) / sdy), Math.exp((0.91 * (dif + z * sdf)) / sdy), "d");
      }
      if (EV) {
        evalue = EV.point;
        R.evalueObj = EV;
      }
      R.notes.push(
        txt +
          orTxt +
          T(
            ` (${use.length} observations ; ${method === "aipw" ? "IC par la fonction d'influence" : "IC robustes « sandwich »"}${cl ? ", agrégés par appariement" : ""}).`,
            ` (${use.length} observations; ${method === "aipw" ? "influence-function CIs" : "robust sandwich CIs"}${cl ? ", clustered on matched sets" : ""}).`
          )
      );
      if (EV) {
        R.notes.push(eValueNote(EV));
        R.tags.add("evalue");
        evCalibration(
          R,
          cols.map(c => ({ x: c.x, lab: c.lab })),
          idx,
          t,
          yv,
          binO,
          bal,
          EV
        );
      }
      R.p = R.effect.pOr ?? pd;
      R.tags.add("ps_effect");
    }
  }
  /* A27 : autres critères (secondaires) analysés avec le même score, p corrigés pour la multiplicité (Holm ou Benjamini-Hochberg) */
  const sec2 = String(o.outcomes2 || "")
    .split(/[;,]/)
    .map(x => x.trim())
    .filter(x => x && x !== spec.outcome && data.vars.some(v => v.id === x));
  if (sec2.length && !spec._sec && R.effect) {
    const res = sec2.map(v => {
      const n2 = vNature(data, v);
      let lv2 = [];
      try {
        lv2 = levelsOfVar(data, v, rows);
      } catch (e) {
        lv2 = [];
      }
      if (n2 !== "continue" && lv2.length > 2)
        return {
          v,
          err: T(
            "plus de deux modalités : analysez-le séparément (choix du traitement de l'issue)",
            "more than two levels: analyse it separately"
          )
        };
      const R2 = aPS({ ...spec, _sec: true, outcome: v, opts: { ...o, outcomes2: "", oevent: "", otreat: "" } });
      return { v, e: R2.effect, err: R2.error || (R2.effect ? null : T("non estimable", "not estimable")) };
    });
    const meth = o.madj || "holm";
    const ps0 = [R.effect.pOr ?? R.effect.p, ...res.map(x => (x.e ? (x.e.pOr ?? x.e.p) : NaN))];
    const ok0 = ps0.map(isFinite);
    const adj = M.pAdjust(ps0.filter(isFinite), meth === "none" ? "none" : meth);
    let q = 0;
    const padj = ps0.map((p, i) => (ok0[i] ? adj[q++] : NaN));
    const effTxt = e =>
      e.bin
        ? isFinite(e.or)
          ? `OR ${fmtN(e.or, 2)} [${fmtN(e.orLo, 2)} ; ${fmtN(e.orHi, 2)}] ; DR ${fmtN(100 * e.diff, 1)} pts`
          : `DR ${fmtN(100 * e.diff, 1)} pts [${fmtN(100 * e.lo, 1)} ; ${fmtN(100 * e.hi, 1)}]`
        : `${T("différence", "difference")} ${fmtN(e.diff, d)} [${fmtN(e.lo, d)} ; ${fmtN(e.hi, d)}]`;
    R.rows.push({
      c: [
        T(
          `Critères analysés avec le même score (p corrigés : ${meth === "BH" ? "Benjamini-Hochberg" : meth === "none" ? "aucune correction" : "Holm"}, ${ps0.filter(isFinite).length} critères)`,
          `Endpoints analysed with the same score (adjusted P: ${meth})`
        ),
        "",
        "",
        "",
        "",
        "",
        ""
      ],
      bold: true,
      sep: true
    });
    R.rows.push({
      c: [
        `${vLabel(data, spec.outcome)} (${T("critère de l'analyse", "analysis endpoint")}) : ${effTxt(R.effect)}`,
        "",
        "",
        `p = ${fmtP(ps0[0])}`,
        "",
        "",
        `p ${T("corrigé", "adj.")} = ${fmtP(padj[0])}`
      ]
    });
    res.forEach((x, i) =>
      R.rows.push({
        c: [
          `${vLabel(data, x.v)} : ${x.e ? effTxt(x.e) : x.err}`,
          "",
          "",
          x.e ? `p = ${fmtP(ps0[i + 1])}` : "",
          "",
          "",
          x.e ? `p ${T("corrigé", "adj.")} = ${fmtP(padj[i + 1])}` : ""
        ]
      })
    );
    R.multi = { meth, p: ps0, padj, vars: [spec.outcome, ...sec2] };
    R.tags.add("padj_" + (meth === "BH" ? "BH" : meth === "none" ? "none" : "holm"));
    R.notes.push(
      T(
        `${sec2.length} autre(s) critère(s) analysé(s) avec le même score de propension et la même pondération ; p corrigés pour la multiplicité par la méthode ${meth === "BH" ? "de Benjamini-Hochberg (taux de fausses découvertes)" : meth === "none" ? "— aucune correction (à justifier)" : "de Holm"} sur l'ensemble des critères.`,
        `${sec2.length} other endpoint(s) analysed with the same propensity score; P adjusted (${meth}).`
      )
    );
  }
  if (spec.outcome && oinfo && !oinfo.block && oinfo.mode === "ord" && R.evalueObj) {
    const rk = new Map(oinfo.levels.map((l, k) => [String(l), k]));
    const yo = rows.map(r => (isMissing(r[spec.outcome]) || !rk.has(String(r[spec.outcome])) ? NaN : rk.get(String(r[spec.outcome]))));
    evCalibration(
      R,
      cols.map(c => ({ x: c.x, lab: c.lab })),
      idx,
      t,
      yo,
      false,
      bal,
      R.evalueObj
    );
  }
  const K = Math.max(1, Math.round(num(o.ratio) || 1));
  R.notes.unshift(
    T(
      `Exposés : ${ex} ; référence : ${exRef}. Score de propension estimé par régression logistique sur ${P0.mcols.length} paramètre(s)${o.quad ? " (termes quadratiques des variables continues inclus)" : ""} (${idx.length} observations complètes) ; méthode : ${PSMETH[method]} ; effet estimé : ${PS_ESTIMAND[method]}${isMatch ? ` ; ${K > 1 ? `jusqu'à ${K} non-exposés par exposé, ` : ""}caliper ${fmtN(isFinite(num(o.caliper)) ? num(o.caliper) : 0.2, 2)} × ET du logit du score (${fmtN(P0.cal, 3)}) ; ${P0.pairs.length} exposé(s) apparié(s), ${n1 - P0.pairs.length} sans contrepartie exclu(s)` : ""}${method === "strat" ? ` ; ${Math.max(2, Math.min(10, Math.round(num(o.nstrat) || 5)))} strates` : ""}${["iptw", "att", "atc", "strat"].includes(method) && isFinite(num(o.trunc)) && num(o.trunc) > 0 ? ` ; poids tronqués aux percentiles ${num(o.trunc)} et ${100 - num(o.trunc)}` : ""}.`,
      `Exposed: ${ex}; reference: ${exRef}. Propensity score from logistic regression on ${P0.mcols.length} parameter(s) (${idx.length} complete observations); method: ${PSMETH[method]}; estimand: ${PS_ESTIMAND[method]}${isMatch ? `; caliper ${fmtN(isFinite(num(o.caliper)) ? num(o.caliper) : 0.2, 2)} SD of the logit; ${P0.pairs.length} matched exposed` : ""}.`
    )
  );
  R.notes.push(
    T(
      "DMS : différence moyenne standardisée en valeur absolue (dénominateur : écarts-types avant ajustement) ; équilibre jugé satisfaisant si DMS < 0,1.",
      "SMD: absolute standardized mean difference (unadjusted SD denominator); balance acceptable if SMD < 0.1."
    )
  );
  if (noW)
    R.notes.push(
      T(
        "Pour cette méthode, les colonnes « après » reprennent les données non pondérées : l'équilibre n'est pas modifié ; l'ajustement porte sur le modèle de l'issue.",
        "For this method, the 'after' columns are unweighted: adjustment is in the outcome model."
      )
    );
  if (maxAfter >= 0.1 && !noW)
    R.warnings.push(
      T(
        `Équilibre insuffisant après ajustement (DMS maximale ${fmtN(maxAfter, 2)} ≥ 0,1) : revoyez le modèle du score (interactions, termes non linéaires) ou le caliper.`,
        `Residual imbalance (max SMD ${fmtN(maxAfter, 2)}).`
      )
    );
  const r1 = idx.filter(i => t[i] === 1).map(i => ps[i]),
    r0 = idx.filter(i => t[i] === 0).map(i => ps[i]);
  const [a1, b1] = S.minmax(r1),
    [a0, b0] = S.minmax(r0);
  const lo = Math.max(a1, a0),
    hi = Math.min(b1, b0);
  const out = idx.filter(i => ps[i] < lo || ps[i] > hi).length;
  const wv = idx.map(i => w[i]).filter(v => v > 0);
  const extreme = idx.filter(i => ps[i] < 0.05 || ps[i] > 0.95).length;
  /* AUC du modèle du score (statistique C) : rangs moyens */
  const rk = M.midranks(idx.map(i => ps[i]));
  const auc = (S.sum(idx.map((i, k) => (t[i] === 1 ? rk[k] : 0))) - (n1 * (n1 + 1)) / 2) / (n1 * n0);
  const wq = g => {
    const v = idx
      .filter(i => t[i] === g && w[i] > 0)
      .map(i => w[i])
      .sort((a, b) => a - b);
    return v.length
      ? [0, 0.01, 0.05, 0.5, 0.95, 0.99, 1].map(q => fmtN(q === 0 ? v[0] : q === 1 ? v[v.length - 1] : S.quantile(v, q), 2)).join(" / ")
      : "—";
  };
  R.checks = {
    title: T("Diagnostics du score de propension", "Propensity score diagnostics"),
    cols: [T("Indicateur", "Indicator"), T("Exposés", "Exposed"), T("Non exposés", "Unexposed")],
    rows: [
      [
        T("Score de propension, min – max", "Propensity score, min – max"),
        `${fmtN(a1, 3)} – ${fmtN(b1, 3)}`,
        `${fmtN(a0, 3)} – ${fmtN(b0, 3)}`
      ],
      [
        T("Observations hors du support commun", "Outside common support"),
        String(idx.filter(i => t[i] === 1 && (ps[i] < lo || ps[i] > hi)).length),
        String(idx.filter(i => t[i] === 0 && (ps[i] < lo || ps[i] > hi)).length)
      ],
      [
        T("Score < 0,05 ou > 0,95 (positivité)", "Score < 0.05 or > 0.95 (positivity)"),
        String(idx.filter(i => t[i] === 1 && (ps[i] < 0.05 || ps[i] > 0.95)).length),
        String(idx.filter(i => t[i] === 0 && (ps[i] < 0.05 || ps[i] > 0.95)).length)
      ],
      [T("Statistique C du modèle du score (AUC)", "C statistic of the score model"), fmtN(auc, 3), ""],
      ...(!noW && !isMatch
        ? [
            [T("Poids : min / P1 / P5 / médiane / P95 / P99 / max", "Weights: min / p1 / p5 / median / p95 / p99 / max"), wq(1), wq(0)],
            [T("Effectif efficace", "Effective sample size"), fmtN(ess(1), 1), fmtN(ess(0), 1)]
          ]
        : []),
      ...(vrs.length
        ? [[T("Rapport des variances après (le plus éloigné de 1)", "Variance ratio after (furthest from 1)"), fmtN(maxVR, 2), ""]]
        : [])
    ]
  };
  R.nUsed = idx.length;
  R.psdiag = {
    auc,
    maxSMD: maxAfter,
    maxVR,
    outside: out,
    extreme,
    n: idx.length,
    wmax: wv.length ? Math.max(...wv) : NaN,
    ess1: ess(1),
    ess0: ess(0),
    n1,
    n0,
    method,
    evalue: evalue ?? (R.evalueObj ? R.evalueObj.point : null),
    evalueCI: R.evalueObj ? R.evalueObj.ci : null,
    matched: isMatch ? P0.pairs.length : null
  };
  Object.defineProperty(R, "_psvals", {
    value: {
      ps: idx.map(i => ps[i]),
      t: idx.map(i => t[i]),
      w: idx.map(i => w[i]),
      keys: idx.map(i => rows[i][(P.tables[data.level] || {}).key || P.cle]),
      level: data.level
    },
    enumerable: false,
    configurable: true,
    writable: true
  });
  if (out / idx.length > 0.1)
    R.warnings.push(
      T(
        `${out} observations (${fmtN((100 * out) / idx.length, 0)} %) hors du support commun des scores : comparabilité limitée.`,
        `${out} observations outside the common support.`
      )
    );
  if (!noW && !isMatch && wv.length && Math.max(...wv) > 10)
    R.warnings.push(
      T(
        `Poids extrêmes (maximum ${fmtN(Math.max(...wv), 1)}) : envisagez une troncature, les poids de recouvrement ou l'appariement.`,
        `Extreme weights (max ${fmtN(Math.max(...wv), 1)}).`
      )
    );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  return R;
}
const qnorm975 = 1.959963984540054;

/* ---------- 17. Nombre de sujets nécessaires / puissance (sans données) ---------- */
const PWDES = {
  means: T("comparaison de deux moyennes (t de Student)", "two means (Student t test)"),
  props: T("comparaison de deux proportions", "two proportions"),
  surv: T("comparaison de deux courbes de survie (log-rank, Schoenfeld)", "two survival curves (log-rank, Schoenfeld)"),
  corr: T("coefficient de corrélation", "correlation coefficient"),
  prec_prop: T("précision d'une proportion (étude descriptive)", "precision of a proportion"),
  prec_mean: T("précision d'une moyenne (étude descriptive)", "precision of a mean"),
  ni_props: T("non-infériorité, deux proportions", "non-inferiority, two proportions"),
  ni_means: T("non-infériorité, deux moyennes", "non-inferiority, two means")
};
function powerInput(o) {
  const pc = k => num(o[k]) / 100;
  const ni = /^ni_/.test(o.design || "means");
  return {
    design: o.design || "means",
    mode: o.pmode || "n",
    alpha: isFinite(num(o.alpha)) ? num(o.alpha) : ni ? 0.025 : 0.05,
    power: isFinite(num(o.power)) ? num(o.power) / 100 : 0.8,
    sides: ni ? 1 : num(o.sides) === 1 ? 1 : 2,
    ratio: isFinite(num(o.ratio)) && num(o.ratio) > 0 ? num(o.ratio) : 1,
    drop: isFinite(num(o.drop)) ? num(o.drop) : 0,
    delta: num(o.delta),
    sd: num(o.sd),
    p1: pc("p1"),
    p2: pc("p2"),
    hr: num(o.hr),
    pev: pc("pev"),
    r: num(o.r),
    half: o.design === "prec_prop" ? pc("half") : num(o.half),
    margin: o.design === "ni_props" ? pc("margin") : num(o.margin),
    n1: num(o.n1),
    events: num(o.n1),
    cc: !!o.cc
  };
}
function aPower(spec) {
  const o = (spec.opts = spec.opts || {});
  const R = {
    title: spec.title || ANALYSES.power,
    cols: [T("Élément", "Item"), T("Valeur", "Value")],
    rows: [],
    notes: [],
    warnings: [],
    tags: new Set(["power_" + (o.design || "means")]),
    checks: null
  };
  const I = powerInput(o);
  const need = {
    means: ["delta", "sd"],
    props: ["p1", "p2"],
    surv: ["hr", "pev"],
    corr: ["r"],
    prec_prop: ["p1", "half"],
    prec_mean: ["sd", "half"],
    ni_props: ["p1", "p2", "margin"],
    ni_means: ["delta", "sd", "margin"]
  }[I.design];
  if (need.some(k => !isFinite(I[k])) || (I.mode === "power" && !/^prec/.test(I.design) && !isFinite(I.n1))) {
    R.error = T("Renseignez les hypothèses (valeurs numériques).", "Enter the assumptions (numbers).");
    return R;
  }
  const res = M.sampleSize(I);
  const pct = v => fmtN(100 * v, 1) + " %";
  const add = (a, b, bold) => R.rows.push({ c: [a, b], bold });
  add(T("Plan", "Design"), PWDES[I.design]);
  ({
    means: () => {
      add(T("Différence attendue entre les moyennes", "Expected difference"), fmtN(I.delta, 3));
      add(T("Écart-type commun", "Common SD"), fmtN(I.sd, 3));
      add(T("Taille d'effet (d de Cohen)", "Effect size (Cohen's d)"), fmtN(I.delta / I.sd, 2));
    },
    props: () => {
      add(T("Proportion attendue, groupe 1", "Expected proportion, group 1"), pct(I.p1));
      add(T("Proportion attendue, groupe 2", "Expected proportion, group 2"), pct(I.p2));
      if (I.cc) add(T("Correction de continuité", "Continuity correction"), T("oui (Fleiss)", "yes (Fleiss)"));
    },
    surv: () => {
      add(T("Rapport des risques (HR) attendu", "Expected hazard ratio"), fmtN(I.hr, 2));
      add(T("Proportion de sujets ayant l'évènement pendant le suivi", "Proportion with the event during follow-up"), pct(I.pev));
    },
    corr: () => add(T("Corrélation attendue", "Expected correlation"), fmtN(I.r, 2)),
    prec_prop: () => {
      add(T("Proportion attendue", "Expected proportion"), pct(I.p1));
      add(T("Demi-largeur de l'IC 95 %", "95% CI half-width"), pct(I.half));
    },
    prec_mean: () => {
      add(T("Écart-type attendu", "Expected SD"), fmtN(I.sd, 3));
      add(T("Demi-largeur de l'IC 95 %", "95% CI half-width"), fmtN(I.half, 3));
    },
    ni_props: () => {
      add(T("Succès attendu, référence", "Expected success, reference"), pct(I.p1));
      add(T("Succès attendu, nouveau traitement", "Expected success, new treatment"), pct(I.p2));
      add(T("Marge de non-infériorité", "Non-inferiority margin"), pct(I.margin));
    },
    ni_means: () => {
      add(T("Différence attendue (nouveau − référence)", "Expected difference (new − reference)"), fmtN(I.delta, 3));
      add(T("Écart-type commun", "Common SD"), fmtN(I.sd, 3));
      add(T("Marge de non-infériorité", "Non-inferiority margin"), fmtN(I.margin, 3));
    }
  })[I.design]();
  if (!/^prec/.test(I.design)) {
    add(T("Risque α", "α level"), `${fmtN(I.alpha, 3)} (${I.sides === 1 ? T("unilatéral", "one-sided") : T("bilatéral", "two-sided")})`);
    if (I.mode !== "power") add(T("Puissance visée", "Target power"), pct(I.power));
    if (I.design !== "corr")
      add(T("Rapport des effectifs (groupe 2 / groupe 1)", "Allocation ratio (group 2 / group 1)"), fmtN(I.ratio, 2));
  }
  if (I.drop) add(T("Perdus de vue ou non évaluables attendus", "Expected drop-outs"), fmtN(I.drop, 1) + " %");
  if (I.mode === "power" && !/^prec/.test(I.design)) {
    add(
      I.design === "surv" ? T("Nombre d'évènements disponibles", "Available events") : T("Effectif du groupe 1", "Group 1 size"),
      fmtN(I.n1, 0)
    );
    add(T("Puissance obtenue", "Achieved power"), pct(res.power), true);
  } else if (I.design === "surv") {
    add(T("Nombre d'évènements nécessaires", "Required events"), String(res.eventsC), true);
    add(T("Nombre total de sujets", "Total subjects"), `${res.Nc} (${res.n1c} + ${res.n2c})`, true);
    if (I.drop) add(T("Total à inclure (perdus de vue compris)", "Total to enrol (with drop-outs)"), String(res.Nadj), true);
  } else if (["corr", "prec_prop", "prec_mean"].includes(I.design)) {
    add(T("Nombre de sujets nécessaires", "Required sample size"), String(res.Nc), true);
    if (I.drop) add(T("À inclure (perdus de vue compris)", "To enrol (with drop-outs)"), String(res.Nadj), true);
  } else {
    add(T("Sujets nécessaires par groupe", "Required per group"), `${res.n1c} + ${res.n2c}`, true);
    add(T("Total", "Total"), String(res.N), true);
    if (I.drop) add(T("Total à inclure (perdus de vue compris)", "Total to enrol (with drop-outs)"), String(res.Nadj), true);
    add(T("Puissance obtenue avec ces effectifs", "Power with these sizes"), pct(res.power));
  }
  R.notes.push(
    {
      means: T(
        "Test t de Student bilatéral à deux échantillons ; puissance calculée par la loi de Student non centrale (comme power.t.test de R).",
        "Two-sample t test; power from the noncentral t distribution (as R power.t.test)."
      ),
      props:
        T("Approximation normale (comme power.prop.test de R)", "Normal approximation (as R power.prop.test)") +
        (I.cc ? T(", correction de continuité de Fleiss.", ", Fleiss continuity correction.") : "."),
      surv: T(
        "Formule de Schoenfeld : nombre d'évènements = (z₁₋α/₂ + z₁₋β)² / (p(1 − p) ln²HR), p = proportion du groupe 1 ; effectif = évènements / proportion attendue d'évènements.",
        "Schoenfeld formula: events = (z + z)² / (p(1 − p) ln² HR); subjects = events / expected event proportion."
      ),
      corr: T("Transformation z de Fisher : n = ((z₁₋α/₂ + z₁₋β) / atanh r)² + 3.", "Fisher z: n = ((z + z) / atanh r)² + 3."),
      prec_prop: T("n = z² p(1 − p) / d² (IC de Wald).", "n = z² p(1 − p) / d²."),
      prec_mean: T("n = (z σ / d)².", "n = (z σ / d)²."),
      ni_props: T(
        "Test unilatéral de non-infériorité (approximation normale) : H0 « nouveau − référence ≤ −marge ».",
        "One-sided non-inferiority test (normal approximation)."
      ),
      ni_means: T(
        "Test unilatéral de non-infériorité (approximation normale) : H0 « nouveau − référence ≤ −marge ».",
        "One-sided non-inferiority test (normal approximation)."
      )
    }[I.design]
  );
  if (I.drop)
    R.notes.push(
      T(
        "Effectif à inclure = effectif nécessaire / (1 − proportion de perdus de vue), arrondi à l'entier supérieur.",
        "Enrolment = required / (1 − drop-out rate), rounded up."
      )
    );
  R.notes.push(
    T(
      "Les hypothèses (différence attendue, variabilité, proportions) doivent être justifiées par la littérature ou une étude pilote.",
      "Assumptions must be justified by the literature or a pilot study."
    )
  );
  R.power = res;
  return R;
}

/* ---------- Imputation multiple du modèle ajusté (logistique, régressions, Cox) ----------
   Les lignes sans issue (ou sans temps / statut) sont exclues ; les facteurs manquants sont imputés par équations chaînées
   (PMM, logistique, multinomiale), l'issue faisant partie des modèles d'imputation (Cox : statut et risque cumulé de Nelson-Aalen).
   Le modèle ajusté est estimé dans chaque jeu complété et les résultats combinés par les règles de Rubin. */
/** Remplace les colonnes « ajusté » d'un tableau univarié/multivarié par le modèle ajusté après imputation multiple. */
function applyMI(R, mi, ratio, d) {
  if (mi.error) {
    R.warnings.push(T("Imputation multiple impossible : ", "Multiple imputation failed: ") + mi.error);
    return;
  }
  const byName = new Map(mi.coefs.map(c => [c.name, c]));
  R.cols[3] = R.cols[3].replace(/ \[/, T(" (imputation multiple) [", " (multiple imputation) ["));
  R.rows.forEach(r => {
    const c = byName.get(r.c[0]);
    if (!c) return;
    const k = ratio ? adec(Math.exp(c.lo), Math.exp(c.hi), 2) : adec(c.lo, c.hi, d);
    r.c[3] = ratio
      ? `${fmtN(Math.exp(c.b), k)} [${fmtN(Math.exp(c.lo), k)} ; ${fmtN(Math.exp(c.hi), k)}]`
      : `${fmtN(c.b, k)} [${fmtN(c.lo, k)} ; ${fmtN(c.hi, k)}]`;
    r.c[4] = fmtP(c.p);
  });
  R.warnings = R.warnings.filter(w => !/non présenté/.test(w));
  R.tags.add("mi");
  R.notes.push(
    T(
      `Modèle ajusté estimé après imputation multiple des facteurs manquants (${mi.nMissRows} observation(s) incomplète(s) sur ${mi.n}) : équations chaînées (appariement sur la moyenne prédite pour les variables numériques, régression logistique ou multinomiale pour les variables qualitatives, l'issue étant incluse dans les modèles d'imputation), ${mi.m} jeux imputés, 10 itérations, graine fixe ; estimations combinées par les règles de Rubin. Fraction d'information manquante maximale : ${fmtN(100 * Math.max(...mi.coefs.map(c => c.fmi)), 0)} %.`,
      `Adjusted model after multiple imputation of missing predictors (${mi.nMissRows} incomplete of ${mi.n}): chained equations (predictive mean matching, logistic or multinomial regression; outcome included), ${mi.m} imputations, 10 iterations, fixed seed; Rubin's rules. Max fraction of missing information: ${fmtN(100 * Math.max(...mi.coefs.map(c => c.fmi)), 0)}%.`
    )
  );
}
function miAdjusted(data, rows, vars, kind, o) {
  const keep = rows
    .map((r, i) => i)
    .filter(i =>
      kind === "cox" ? isFinite(o.time[i]) && (o.status[i] === 0 || o.status[i] === 1) : isFinite(o.y[i]) && (!o.off || isFinite(o.off[i]))
    );
  const R2 = keep.map(i => rows[i]);
  const ivars = [];
  const design = [];
  if (kind === "cox") {
    const tt = keep.map(i => o.time[i]),
      dd = keep.map(i => o.status[i]);
    const f = M.km(tt, dd);
    /* Nelson-Aalen H(t) */ const H = new Map();
    let h = 0;
    f.time.forEach((t, k) => {
      h += f.nevent[k] / f.nrisk[k];
      H.set(t, h);
    });
    ivars.push({ x: dd, type: "bin" }, { x: tt.map(t => H.get(t)), type: "cont" });
  } else ivars.push({ x: keep.map(i => o.y[i]), type: kind === "logit" ? "bin" : "cont" });
  const base = ivars.length;
  for (const v of vars) {
    const nat = vNature(data, v);
    if (nat === "continue") {
      ivars.push({ x: R2.map(r => num(r[v])), type: "cont", v });
      design.push({ v, cont: true, name: designCols(data, rows, v)[0].name, j: ivars.length - 1 });
      continue;
    }
    const vi = varInfo(data, v);
    const lv = levels(
      vi.table,
      vi.col,
      rows.map(r => ({ [vi.col]: r[v] }))
    );
    if (lv.length < 2) continue;
    const ref = lv.includes("Non") ? "Non" : lv[0];
    const ord = [ref, ...lv.filter(l => l !== ref)];
    ivars.push({
      x: R2.map(r => (isMissing(r[v]) ? NaN : ord.indexOf(String(r[v])))),
      type: ord.length === 2 ? "bin" : "cat",
      k: ord.length,
      v
    });
    ord
      .slice(1)
      .forEach((l, q) => design.push({ v, cont: false, lev: q + 1, name: `${vLabel(data, v)} : ${l} vs ${ref}`, j: ivars.length - 1 }));
  }
  if (!design.length) return { error: T("aucun facteur", "no predictor") };
  const nMissRows = R2.filter((_, k) => ivars.slice(base).some(iv => !Number.isFinite(iv.x[k]))).length;
  const m = Math.max(2, Math.min(100, Math.round(num(o.m) || 20)));
  const pgMI = PG.task(T("Imputation multiple", "Multiple imputation"), 10, false);
  PG.step(pgMI, 0, 7);
  const imp = M.mice(ivars, { m, maxit: 10, seed: 20240101 });
  const est = [],
    vr = [];
  const n = keep.length,
    p = design.length;
  PG.step(pgMI, 7, 3);
  const pgFit = PG.task(T("Modèle sur chaque jeu imputé", "Model on each imputed dataset"), imp.length);
  let pgq = 0;
  for (const d of imp) {
    PG.step(pgFit, pgq++);
    const cols = design.map(c => (c.cont ? d[c.j] : d[c.j].map(x => +(x === c.lev))));
    let b, v;
    if (kind === "cox") {
      const f = M.cox(
        keep.map(i => o.time[i]),
        keep.map(i => o.status[i]),
        cols,
        design.map(c => c.name)
      );
      if (f.error || !f.V) continue;
      b = f.beta;
      v = f.V.map((r, j) => r[j]);
    } else {
      const X = d[0].map((_, i) => [1, ...cols.map(c => c[i])]);
      const fam = kind === "logit" ? "binomial" : kind === "linear" ? "gaussian" : kind;
      const off = o.off ? keep.map(i => o.off[i]) : null;
      const f = fam === "negbin" ? M.negbin(d[0], X, { offset: off }) : M.glmFit(d[0], X, fam, { offset: off });
      if (f.error) continue;
      const ct = M.coefTable(
        f,
        X[0].map((_, j) => j),
        fam === "binomial" ? "binomial" : fam
      );
      b = ct.slice(1).map(c => c.b);
      v = ct.slice(1).map(c => c.se * c.se);
    }
    est.push(b);
    vr.push(v);
  }
  if (est.length < 2) return { error: T("imputation impossible (modèles non estimables)", "imputation failed") };
  const pool = M.rubin(est, vr, kind === "cox" ? Infinity : n - p - 1);
  return { coefs: pool.map((q, j) => ({ ...q, name: design[j].name })), n, m: est.length, nMissRows, p, design };
}

/* ---------- 18. Modèles longitudinaux avancés ----------
   Données longues (une ligne par sujet et par mesure ; sujet = clé du projet) ; issue (spec.outcome), temps (spec.time, numérique),
   groupe facultatif (spec.group) avec interaction temps × groupe (opts.inter), facteurs d'ajustement (spec.vars).
   opts.model : lmm_rs (modèle linéaire mixte, intercept et pente aléatoires corrélés, REML ; comme nlme::lme(random = ~ temps | sujet)),
   gee (équations d'estimation généralisées, corrélation indépendante ou échangeable, variance robuste ; comme statsmodels GEE),
   glmm (modèle mixte logistique ou de Poisson à intercept aléatoire, maximum de vraisemblance par quadrature adaptative ; comme lme4::glmer nAGQ). */
const MXMOD = {
  lmm_rs: T("modèle linéaire mixte à intercept et pente aléatoires (REML)", "linear mixed model with random intercept and slope (REML)"),
  gee: T("équations d'estimation généralisées (GEE)", "generalised estimating equations (GEE)"),
  glmm: T("modèle mixte généralisé à intercept aléatoire (logistique ou Poisson)", "generalised linear mixed model, random intercept")
};
/** Plan du modèle : colonnes { name, term, x[] } dans l'ordre des lignes ; aussi la description (pour les scripts R/Python). */
function mxDesign(data, rows, spec) {
  const o = spec.opts || {};
  const tv = spec.time;
  const tcat = !!o.tcat && o.model !== "lmm_rs";
  const cols = [];
  const desc = [];
  const tnum = rows.map(r => num(r[tv]));
  const tLab = vLabel(data, tv) + (vUnit(data, tv) ? ` (${T("par", "per")} 1 ${vUnit(data, tv)})` : "");
  let tcols = [];
  if (tcat) {
    const lv = [...new Set(tnum.filter(isFinite))].sort((a, b) => a - b);
    lv.slice(1).forEach(l => {
      const c = {
        name: `${vLabel(data, tv)} = ${fmtN(l, Number.isInteger(l) ? 0 : 2)} vs ${fmtN(lv[0], Number.isInteger(lv[0]) ? 0 : 2)}`,
        term: "time",
        x: tnum.map(t => (isFinite(t) ? +(t === l) : NaN))
      };
      cols.push(c);
      tcols.push(c);
      desc.push({ kind: "tdum", v: tv, lev: l, name: c.name });
    });
  } else {
    const c = { name: tLab, term: "time", x: tnum };
    cols.push(c);
    tcols = [c];
    desc.push({ kind: "tnum", v: tv, name: c.name });
  }
  let gcols = [];
  if (spec.group) {
    const dc = designCols(data, rows, spec.group);
    const vi = varInfo(data, spec.group);
    const lv =
      vNature(data, spec.group) === "continue"
        ? null
        : levels(
            vi.table,
            vi.col,
            rows.map(r => ({ [vi.col]: r[spec.group] }))
          );
    const ref = lv ? (lv.includes("Non") ? "Non" : lv[0]) : null;
    const oth = lv ? lv.filter(l => l !== ref) : [];
    dc.forEach((c, k) => {
      const cc = { ...c, term: "group" };
      cols.push(cc);
      gcols.push(cc);
      desc.push(lv ? { kind: "dum", v: spec.group, lev: oth[k], ref, name: c.name } : { kind: "num", v: spec.group, name: c.name });
    });
  }
  if (spec.group && o.inter !== false && gcols.length)
    tcols.forEach((a, i) =>
      gcols.forEach((b, j) => {
        const c = {
          name: `${a.name.replace(/ \(par .*\)$| \(per .*\)$/, "")} × ${b.name}`,
          term: "inter",
          x: a.x.map((v, k) => v * b.x[k])
        };
        cols.push(c);
        desc.push({
          kind: "prod",
          a: desc.indexOf(desc.filter(d => d.kind === "tnum" || d.kind === "tdum")[i]),
          b: desc.indexOf(desc.filter(d => d.v === spec.group)[j]),
          name: c.name
        });
      })
    );
  for (const v of spec.vars.filter(v => v !== spec.group && v !== tv && v !== spec.outcome)) {
    const vi = varInfo(data, v);
    const isC = vNature(data, v) === "continue";
    const lv = isC
      ? null
      : levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
    const ref = lv ? (lv.includes("Non") ? "Non" : lv[0]) : null;
    const oth = lv ? lv.filter(l => l !== ref) : [];
    designCols(data, rows, v).forEach((c, k) => {
      cols.push({ ...c, term: "cov:" + v });
      desc.push(isC ? { kind: "num", v, name: c.name } : { kind: "dum", v, lev: oth[k], ref, name: c.name });
    });
  }
  return { cols, desc, tnum, tcat };
}
function aMixed(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const model = o.model || "lmm_rs";
  const d = o.dec ?? 2;
  if (!spec.outcome || !spec.time) {
    R.error = T(
      "Choisissez l'issue et la variable temps (numérique : jour, mois…).",
      "Choose the outcome and the (numeric) time variable."
    );
    return R;
  }
  const subj = o.subject || P.cle;
  if (!data.vars.some(v => v.id === subj)) {
    R.error = T("Identifiant du sujet introuvable dans cette table.", "Subject identifier not found.");
    return R;
  }
  if (vNature(data, spec.time) !== "continue" && !rows.some(r => isFinite(num(r[spec.time])))) {
    R.error = T("La variable temps doit être numérique (jour, semaine, mois depuis l'inclusion).", "Time must be numeric.");
    return R;
  }
  const nat = vNature(data, spec.outcome);
  const bin = nat === "binaire";
  const ev = bin ? o.event || mainLevel(data, spec.outcome, rows) : null;
  let fam = model === "lmm_rs" ? "gaussian" : o.family && o.family !== "auto" ? o.family : bin ? "binomial" : "gaussian";
  if (model === "glmm" && fam === "gaussian") fam = bin ? "binomial" : "poisson";
  if (model === "lmm_rs" && bin) {
    R.error = T(
      "Issue binaire : choisissez le modèle mixte logistique ou les GEE.",
      "Binary outcome: choose the mixed logistic model or GEE."
    );
    return R;
  }
  if (fam === "binomial" && !bin) {
    R.error = T("La famille binomiale demande une issue binaire.", "Binomial family requires a binary outcome.");
    return R;
  }
  const yAll = rows.map(r => (bin ? (isMissing(r[spec.outcome]) ? NaN : +(String(r[spec.outcome]) === ev)) : num(r[spec.outcome])));
  if (fam === "poisson" && yAll.some(v => isFinite(v) && (v < 0 || !Number.isInteger(v))))
    R.warnings.push(T("Valeurs non entières ou négatives exclues (modèle de comptage).", "Non-count values excluded."));
  const D = mxDesign(data, rows, spec);
  const keep = rows
    .map((r, i) => i)
    .filter(
      i =>
        isFinite(yAll[i]) &&
        (fam !== "poisson" || (yAll[i] >= 0 && Number.isInteger(yAll[i]))) &&
        !isMissing(rows[i][subj]) &&
        isFinite(D.tnum[i]) &&
        D.cols.every(c => isFinite(c.x[i]))
    );
  const y = keep.map(i => yAll[i]);
  const X = keep.map(i => [1, ...D.cols.map(c => c.x[i])]);
  const id = keep.map(i => String(rows[i][subj]));
  const p = X[0] ? X[0].length : 0;
  const nS = new Set(id).size;
  if (nS < 5 || y.length < p + 5) {
    R.error = T("Effectif insuffisant pour ce modèle.", "Insufficient data for this model.");
    return R;
  }
  const sizes = M.clusters(id)
    .map(r => r.length)
    .sort((a, b) => a - b);
  const med = sizes[Math.floor(sizes.length / 2)];
  let fit, kind;
  const t0 = performance.now ? performance.now() : 0;
  if (model === "lmm_rs") {
    fit = M.lmmREML(
      y,
      X,
      keep.map(i => [1, D.tnum[i]]),
      id
    );
    kind = "t";
  } else if (model === "gee") {
    fit = M.gee(y, X, id, fam, o.corstr || "exchangeable");
    kind = "z";
  } else {
    fit = M.glmmAGQ(y, X, id, fam, { nAGQ: Math.max(1, Math.min(25, Math.round(num(o.nagq) || 15))) });
    kind = "z";
  }
  if (!fit || fit.error) {
    R.error = T("Modèle non estimable : ", "Model not estimable: ") + ((fit && fit.error) || "?");
    return R;
  }
  // ddl (modèle linéaire mixte) : règle « inter/intra-sujets » de nlme
  const G = M.clusters(id);
  const within = X[0].map((_, j) => G.some(rw => rw.some(r => Math.abs(X[r][j] - X[rw[0]][j]) > 1e-12)));
  const pw = within.filter((w, j) => w && j > 0).length,
    pb = within.filter((w, j) => !w && j > 0).length;
  const dfW = y.length - nS - pw,
    dfB = nS - pb - 1;
  const ratio = fam !== "gaussian";
  const eff = fam === "binomial" ? "OR" : fam === "poisson" ? "IRR" : "β";
  const coefs = fit.beta.map((b, j) => {
    const se = Math.sqrt(fit.cov[j][j]);
    const df = kind === "t" ? (within[j] ? dfW : dfB) : Infinity;
    const q = isFinite(df) ? S.qt(0.975, df) : M_Z975();
    const st = b / se;
    return {
      b,
      se,
      df,
      lo: b - q * se,
      hi: b + q * se,
      p: isFinite(df) ? 2 * (1 - S.pt(Math.abs(st), df)) : 2 * (1 - S.pnorm(Math.abs(st)))
    };
  });
  R.cols = [T("Terme", "Term"), `${eff} [${T("IC 95 %", "95% CI")}]`, "p"];
  const cell = c => {
    if (!ratio) {
      const k = adec(c.lo, c.hi, d);
      return `${fmtN(c.b, k)} [${fmtN(c.lo, k)} ; ${fmtN(c.hi, k)}]`;
    }
    const k = adec(Math.exp(c.lo), Math.exp(c.hi), 2);
    return `${fmtN(Math.exp(c.b), k)} [${fmtN(Math.exp(c.lo), k)} ; ${fmtN(Math.exp(c.hi), k)}]`;
  };
  const terms = [...new Set(D.cols.map(c => c.term))];
  const tLabel = t =>
    t === "time"
      ? vLabel(data, spec.time)
      : t === "group"
        ? vLabel(data, spec.group)
        : t === "inter"
          ? T("Interaction temps × groupe", "Time × group interaction")
          : vLabel(data, t.slice(4));
  for (const t of terms) {
    const js = D.cols.map((c, j) => (c.term === t ? j + 1 : -1)).filter(j => j > 0);
    if (js.length > 1) {
      const bT = js.map(j => fit.beta[j]);
      const V = js.map(a => js.map(b => fit.cov[a][b]));
      const Vi = S.solve(V);
      const W = Vi ? bT.reduce((s, v, a) => s + v * bT.reduce((s2, w, b) => s2 + Vi[a][b] * w, 0), 0) : NaN;
      const inner = js.some(j => within[j]);
      const pv = kind === "t" ? 1 - S.pf(W / js.length, js.length, inner ? dfW : dfB) : 1 - S.pchisq(W, js.length);
      R.rows.push({
        c: [
          tLabel(t),
          kind === "t" ? `F(${js.length}, ${inner ? dfW : dfB}) = ${fmtN(W / js.length, 2)}` : `χ²(${js.length}) = ${fmtN(W, 2)}`,
          fmtP(pv)
        ],
        bold: true,
        p: pv
      });
    }
    js.forEach(j => R.rows.push({ c: [D.cols[j - 1].name, cell(coefs[j]), fmtP(coefs[j].p)], indent: js.length > 1, p: coefs[j].p }));
  }
  const ylab = vLabel(data, spec.outcome) + (bin ? ` = ${ev}` : vUnitX(data, spec.outcome) ? ` (${vUnitX(data, spec.outcome)})` : "");
  R.notes.push(
    T(
      `${MXMOD[model].replace(/^./, c => c.toUpperCase())}${model !== "lmm_rs" ? ` ; famille ${{ gaussian: "gaussienne (identité)", binomial: "binomiale (logit)", poisson: "de Poisson (log)" }[fam]}` : ""} ; issue : ${ylab} ; ${y.length} mesures chez ${nS} sujets (${sizes[0]} à ${sizes[sizes.length - 1]} mesures par sujet, médiane ${med}).`,
      `${MXMOD[model]}${model !== "lmm_rs" ? `; ${fam} family` : ""}; outcome: ${ylab}; ${y.length} measures in ${nS} subjects.`
    )
  );
  const ck = [
    [
      T("Mesures par sujet", "Measures per subject"),
      `${sizes[0]} – ${med} – ${sizes[sizes.length - 1]}`,
      sizes.filter(s => s === 1).length
        ? T(
            `${sizes.filter(s => s === 1).length} sujet(s) avec une seule mesure (contribuent aux effets fixes)`,
            `${sizes.filter(s => s === 1).length} subject(s) with one measure`
          )
        : T("—", "—")
    ]
  ];
  if (model === "lmm_rs") {
    const s0 = Math.sqrt(fit.G[0][0]),
      s1 = Math.sqrt(fit.G[1][1]),
      rr = fit.G[0][1] / (s0 * s1);
    R.notes.push(
      T(
        `Effets aléatoires par sujet : écart-type de l'intercept ${fmtN(s0, d)}, de la pente ${fmtN(s1, d + 1)} par unité de temps, corrélation ${fmtN(rr, 2)} ; écart-type résiduel ${fmtN(Math.sqrt(fit.sigma2), d)}. Log-vraisemblance REML ${fmtN(fit.llREML, 2)}. Tests de t, ddl inter/intra-sujets (comme nlme::lme) : ${dfW} (intra), ${dfB} (inter).`,
        `Random effects: SD intercept ${fmtN(s0, d)}, SD slope ${fmtN(s1, d + 1)}, correlation ${fmtN(rr, 2)}; residual SD ${fmtN(Math.sqrt(fit.sigma2), d)}. REML log-likelihood ${fmtN(fit.llREML, 2)}.`
      )
    );
    R.tags.add("mx_lmm_rs");
    R.vc = { sd0: s0, sd1: s1, cor: rr, sigma: Math.sqrt(fit.sigma2) };
    if (Math.abs(rr) > 0.98 || s1 < 1e-6)
      ck.push([
        T("Effets aléatoires", "Random effects"),
        `r = ${fmtN(rr, 2)}`,
        T(
          "variance de pente quasi nulle ou corrélation ± 1 : un intercept aléatoire seul suffit probablement",
          "slope variance ~0 or correlation ±1: random intercept probably sufficient"
        )
      ]);
  } else if (model === "gee") {
    R.notes.push(
      T(
        `Corrélation de travail ${(o.corstr || "exchangeable") === "exchangeable" ? `échangeable (α = ${fmtN(fit.alpha, 3)})` : "indépendante"} ; paramètre d'échelle ${fmtN(fit.phi, 3)} ; erreurs-types robustes (sandwich) ; tests de Wald (loi normale).${ratio ? ` ${eff} : ${fam === "binomial" ? "rapport de cotes" : "rapport de taux"} moyen de population.` : ""}`,
        `Working correlation ${(o.corstr || "exchangeable") === "exchangeable" ? `exchangeable (α = ${fmtN(fit.alpha, 3)})` : "independence"}; scale ${fmtN(fit.phi, 3)}; robust (sandwich) SE; Wald tests.`
      )
    );
    R.tags.add("mx_gee");
    if (nS < 40) {
      ck.push([
        T("Nombre de sujets", "Number of subjects"),
        String(nS),
        T("< 40 : la variance robuste sous-estime l'incertitude ; interprétez avec prudence", "< 40: robust variance is biased downward")
      ]);
      R.warnings.push(
        T(
          `Seulement ${nS} sujets : les erreurs-types robustes des GEE sont biaisées vers le bas avec moins de 40 sujets environ.`,
          `Only ${nS} subjects: robust SEs are biased downward.`
        )
      );
    }
  } else {
    const s = fit.sigma;
    R.notes.push(
      T(
        `Intercept aléatoire par sujet : écart-type ${fmtN(s, 3)}${fam === "binomial" ? ` (corrélation intra-sujet sur l'échelle latente ${fmtN((s * s) / (s * s + (Math.PI * Math.PI) / 3), 2)})` : ""} ; log-vraisemblance ${fmtN(fit.ll, 2)} ; AIC ${fmtN(-2 * fit.ll + 2 * (p + 1), 1)} ; quadrature de Gauss-Hermite adaptative à ${fit.nAGQ} points ; tests de Wald.${ratio ? ` ${eff} conditionnel(le) au sujet.` : ""}`,
        `Random intercept SD ${fmtN(s, 3)}; log-likelihood ${fmtN(fit.ll, 2)}; adaptive Gauss–Hermite quadrature (${fit.nAGQ} points); Wald tests.`
      )
    );
    R.tags.add("mx_glmm");
    if (!fit.converged)
      R.warnings.push(
        T(
          "L'optimisation n'a pas pleinement convergé : vérifiez le modèle (facteurs rares, séparation).",
          "Optimisation did not fully converge."
        )
      );
  }
  if (fam === "binomial") {
    const evn = Math.min(y.filter(v => v === 1).length, y.filter(v => v === 0).length);
    const epp = evn / (p - 1);
    ck.push([
      T("Évènements par paramètre", "Events per parameter"),
      fmtN(epp, 1),
      epp < 10 ? T("< 10 : estimations instables", "< 10: unstable estimates") : T("acceptable", "acceptable")
    ]);
    if (epp < 10)
      R.warnings.push(
        T("Moins de 10 évènements (classe minoritaire) par paramètre : estimations instables.", "Fewer than 10 events per parameter.")
      );
  }
  if (D.tcat) R.notes.push(T("Temps traité comme facteur (référence : premier temps).", "Time as a factor (reference: first time)."));
  else R.notes.push(T("Temps traité comme continu (effet linéaire).", "Time as continuous (linear effect)."));
  if (spec.group && o.inter !== false)
    R.notes.push(
      T(
        "L'effet du groupe s'interprète au temps 0 en présence de l'interaction ; l'interaction compare l'évolution entre groupes.",
        "With the interaction, the group effect applies at time 0."
      )
    );
  R.checks = {
    title: T("Vérifications", "Checks"),
    cols: [T("Vérification", "Check"), T("Valeur", "Value"), T("Conclusion", "Conclusion")],
    rows: ck
  };
  R.n = nS;
  R.notes.push(T("Analyse exploratoire.", "Exploratory analysis."));
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.forest = D.cols.map((c, j) => ({
    name: c.name,
    or: ratio ? Math.exp(coefs[j + 1].b) : coefs[j + 1].b,
    lo: ratio ? Math.exp(coefs[j + 1].lo) : coefs[j + 1].lo,
    hi: ratio ? Math.exp(coefs[j + 1].hi) : coefs[j + 1].hi
  }));
  R.mx = { fam, kind, coefs, ms: (performance.now ? performance.now() : 0) - t0 };
  void M.lmmREML;
  return R;
}
const M_Z975 = () => 1.959963984540054;
