// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Contrôle qualité systématique de chaque test et de chaque modèle : métriques standardisées, avec un niveau
   (conforme, information, attention, alerte) et une explication. Rien n'est interdit : les alertes guident la lecture.
   R.qc = { items: [{ lvl: "ok" | "info" | "warn" | "alert", m: métrique, v: valeur, msg: explication }] }.
   Utilisé dans la page des tableaux, les résultats exploratoires et définitifs, et le rapport.
   ===================================================================== */
const QC_LVL = () => ({
  ok: ["✓", T("conforme", "fine")],
  info: ["ℹ", T("information", "information")],
  warn: ["⚠", T("attention", "caution")],
  alert: ["✕", T("alerte", "alert")]
});
function qcBuild(R, spec) {
  const I = [];
  const add = (lvl, m, v, msg) => I.push({ lvl, m, v: v === undefined || v === null ? "" : String(v), msg: msg || "" });
  const t = spec.type;
  const n = R.n;
  /* effectif analysé */
  if (isFinite(n) && n > 0 && !["power", "manual"].includes(t)) {
    if (n < 30)
      add(
        "warn",
        T("Effectif analysé", "Sample size"),
        n,
        T(
          "Moins de 30 observations : tests peu puissants, estimations imprécises ; préférez des méthodes exactes ou non paramétriques.",
          "Fewer than 30 observations: low power, imprecise estimates."
        )
      );
    else add("ok", T("Effectif analysé", "Sample size"), n, "");
  }
  if (isFinite(R.nUsed) && isFinite(n) && n > 0) {
    const ex = 1 - R.nUsed / n;
    if (ex > 0.2)
      add(
        "warn",
        T("Observations exclues (cas complets)", "Excluded observations (complete cases)"),
        fmtPct(n - R.nUsed, n),
        T(
          "Plus de 20 % des observations exclues pour données manquantes : risque de biais si les manquants ne sont pas MCAR ; envisagez l'imputation multiple.",
          "Over 20% excluded: consider multiple imputation."
        )
      );
    else if (ex > 0.05)
      add(
        "info",
        T("Observations exclues (cas complets)", "Excluded observations (complete cases)"),
        fmtPct(n - R.nUsed, n),
        T("Vérifiez que les données manquantes ne sont pas liées à l'issue.", "Check that missingness is unrelated to the outcome.")
      );
  }
  /* effectifs des groupes (en-têtes « (n = …) ») */
  const gn = (R.cols || [])
    .map(c => {
      const m = String(c).match(/\((?:n|N)\s*=\s*([\d\s ]+)\)/);
      return m ? +m[1].replace(/\D/g, "") : NaN;
    })
    .filter(isFinite);
  if (gn.length > 1) {
    const mn = Math.min(...gn);
    if (mn < 10)
      add(
        "warn",
        T("Plus petit groupe", "Smallest group"),
        mn,
        T("Moins de 10 sujets : les tests sur ce groupe sont peu fiables.", "Fewer than 10 subjects: unreliable tests.")
      );
    else if (Math.max(...gn) / mn > 4)
      add(
        "info",
        T("Déséquilibre des groupes", "Group imbalance"),
        `${mn} / ${Math.max(...gn)}`,
        T(
          "Groupes très déséquilibrés : la variance est dominée par le plus petit groupe ; Welch recommandé.",
          "Strongly unbalanced groups."
        )
      );
  }
  /* multiplicité */
  const pc = (R.cols || []).map((c, i) => (/^p\b|^p (brut|ajusté)|^P\b|^P /i.test(String(c)) ? i : -1)).filter(i => i >= 0);
  const np = pc.length
    ? S.sum((R.rows || []).map(r => pc.filter(i => r.c && /\d/.test(String(r.c[i] ?? "")) && !/—/.test(String(r.c[i]))).length))
    : 0;
  const adj = R.tags && (R.tags.has ? R.tags.has("padj") || R.tags.has("bonf") || R.tags.has("holm") || R.tags.has("bh") : false);
  if (np > 1 && !adj)
    add(
      np > 5 ? "warn" : "info",
      T("Nombre de tests dans le tableau", "Tests in the table"),
      np,
      T(
        `Sans correction, la probabilité d'au moins un faux positif atteint environ ${fmtN(100 * (1 - Math.pow(1 - (SET.alpha || 0.05), np)), 0)} % : distinguez le critère principal des analyses exploratoires, ou corrigez (Holm, Benjamini-Hochberg).`,
        `Without correction, the chance of at least one false positive is about ${fmtN(100 * (1 - Math.pow(1 - (SET.alpha || 0.05), np)), 0)}%.`
      )
    );
  /* conditions d'application déjà vérifiées par l'analyse */
  if (R.checks && R.checks.rows && R.checks.rows.length) {
    const bad =
      /rejet|élevée|insuffisant|< ?10|< ?40|surdispersion|prudence|non respect|violé|instable|écart entre|optimiste|quasi nulle|high|rejected|poor|unstable|overdispersion|violated/i;
    const nb = R.checks.rows.filter(r => bad.test(String(r[r.length - 1] || ""))).length;
    add(
      nb ? "warn" : "ok",
      T("Conditions d'application", "Assumption checks"),
      nb
        ? T(`${nb} point(s) à surveiller sur ${R.checks.rows.length}`, `${nb} of ${R.checks.rows.length} to watch`)
        : T(`${R.checks.rows.length} vérification(s) satisfaisante(s)`, `${R.checks.rows.length} check(s) fine`),
      nb ? T("Détail dans « Conditions d'application » sous le tableau.", "See assumption checks below the table.") : ""
    );
  } else if (["compare", "desc", "contingency", "corr", "logit", "reg", "surv", "mixed", "long", "roc"].includes(t))
    add(
      "info",
      T("Conditions d'application", "Assumption checks"),
      "—",
      T(
        "Pas de vérification automatique disponible pour cette configuration : vérifiez les conditions du test (fiche « i »).",
        "No automatic check for this setting: see the test sheet."
      )
    );
  /* métriques propres aux modèles */
  const q = R.qcm || {};
  if (t === "logit" && isFinite(q.epv)) {
    add(
      q.epv < 10 ? "alert" : q.epv < 20 ? "info" : "ok",
      T("Évènements par paramètre", "Events per parameter"),
      fmtN(q.epv, 1),
      q.epv < 10
        ? T(
            "< 10 : sur-ajustement probable ; réduisez le nombre de facteurs ou utilisez une régression pénalisée (Firth).",
            "< 10: overfitting likely; reduce predictors or use penalised (Firth) regression."
          )
        : ""
    );
    if (isFinite(q.vif))
      add(
        q.vif > 10 ? "alert" : q.vif > 5 ? "warn" : "ok",
        T("Colinéarité (VIF maximal)", "Collinearity (max VIF)"),
        fmtN(q.vif, 2),
        q.vif > 5 ? T("Facteurs redondants : coefficients instables.", "Redundant predictors: unstable coefficients.") : ""
      );
    if (isFinite(q.hlp))
      add(
        q.hlp < 0.05 ? "warn" : "ok",
        T("Calibration (Hosmer-Lemeshow)", "Calibration (Hosmer–Lemeshow)"),
        `p = ${fmtN(q.hlp, 3)}`,
        q.hlp < 0.05
          ? T(
              "Risques prédits et observés s'écartent : termes non linéaires ou interactions à envisager.",
              "Predicted and observed risks differ."
            )
          : T(
              "Peu puissant en petit effectif ; trop sensible en grand effectif.",
              "Low power in small samples; oversensitive in large ones."
            )
      );
    if (isFinite(q.auc))
      add(
        q.auc < 0.6 ? "info" : "ok",
        T("Discrimination (AUC apparente)", "Discrimination (apparent AUC)"),
        fmtN(q.auc, 3),
        T("Valeur optimiste tant que le modèle n'est pas validé (bootstrap, validation croisée).", "Optimistic until validated.")
      );
  }
  if (t === "reg" && isFinite(q.opp))
    add(
      q.opp < 10 ? "alert" : q.opp < 20 ? "info" : "ok",
      T("Observations par paramètre", "Observations per parameter"),
      fmtN(q.opp, 1),
      q.opp < 10 ? T("< 10 : modèle multivarié instable.", "< 10: unstable model.") : ""
    );
  const P0 = R.psdiag;
  if (t === "ps" && P0) {
    if (!["adjust", "aipw"].includes(P0.method))
      add(
        P0.maxSMD < 0.1 ? "ok" : P0.maxSMD < 0.2 ? "warn" : "alert",
        T("Équilibre après ajustement (DMS maximale)", "Balance after adjustment (max SMD)"),
        fmtN(P0.maxSMD, 3),
        P0.maxSMD < 0.1
          ? ""
          : T(
              "DMS ≥ 0,1 : déséquilibre résiduel ; enrichissez le modèle du score (termes quadratiques, interactions) ou changez de méthode.",
              "SMD ≥ 0.1: residual imbalance."
            )
      );
    if (isFinite(P0.maxVR) && !["adjust", "aipw"].includes(P0.method))
      add(
        P0.maxVR <= 2 ? "ok" : "warn",
        T("Rapport des variances après (le plus éloigné de 1)", "Variance ratio after"),
        fmtN(P0.maxVR, 2),
        P0.maxVR <= 2 ? "" : T("Hors de [0,5 ; 2] : les distributions diffèrent malgré des moyennes équilibrées.", "Outside [0.5; 2].")
      );
    add(
      P0.auc > 0.8 ? "warn" : "ok",
      T("Statistique C du modèle du score", "C statistic of the score model"),
      fmtN(P0.auc, 3),
      P0.auc > 0.8
        ? T(
            "Exposés et non exposés très différents : vérifiez le recouvrement et la positivité. Une AUC élevée n'est pas un objectif.",
            "Very different groups: check overlap. A high AUC is not a goal."
          )
        : T("Ne juge pas la qualité du score : seul l'équilibre compte.", "Does not judge score quality: balance does.")
    );
    add(
      P0.outside / P0.n > 0.1 ? "warn" : "ok",
      T("Hors du support commun", "Outside common support"),
      fmtPct(P0.outside, P0.n),
      P0.outside / P0.n > 0.1
        ? T(
            "Comparabilité limitée : restreignez au support commun ou préférez les poids de recouvrement.",
            "Limited comparability: consider overlap weights."
          )
        : ""
    );
    if (P0.extreme)
      add(
        P0.extreme / P0.n > 0.05 ? "warn" : "info",
        T("Scores < 0,05 ou > 0,95", "Scores < 0.05 or > 0.95"),
        fmtPct(P0.extreme, P0.n),
        T("Hypothèse de positivité fragile pour ces patients.", "Fragile positivity for these patients.")
      );
    if (!["match", "adjust", "aipw"].includes(P0.method)) {
      const r1 = P0.ess1 / P0.n1,
        r0 = P0.ess0 / P0.n0;
      const r = Math.min(r1, r0);
      add(
        r < 0.5 ? "warn" : "ok",
        T("Effectif efficace (part de l'effectif)", "Effective sample size (share)"),
        fmtN(100 * r, 0) + " %",
        r < 0.5 ? T("Pondération très inégale : peu de patients portent l'estimation.", "Very unequal weights.") : ""
      );
      if (isFinite(P0.wmax))
        add(
          P0.wmax > 20 ? "alert" : P0.wmax > 10 ? "warn" : "ok",
          T("Poids maximal", "Maximum weight"),
          fmtN(P0.wmax, 1),
          P0.wmax > 10 ? T("Poids extrêmes : troncature, poids de recouvrement ou appariement.", "Extreme weights.") : ""
        );
    }
    if (P0.method === "match" && P0.n1)
      add(
        P0.matched / P0.n1 < 0.8 ? "warn" : "ok",
        T("Exposés appariés", "Matched exposed"),
        fmtPct(P0.matched, P0.n1),
        P0.matched / P0.n1 < 0.8
          ? T(
              "Plus de 20 % des exposés sans contrepartie : la population analysée n'est plus celle des exposés (ATT modifié).",
              "Over 20% unmatched exposed."
            )
          : ""
      );
    if (P0.evalue)
      add(
        "info",
        "E-value",
        fmtN(P0.evalue, 2),
        T(
          "Robustesse à un facteur de confusion non mesuré : plus elle est grande, plus le résultat est robuste.",
          "Robustness to unmeasured confounding."
        )
      );
  }
  /* alertes rédigées par l'analyse */
  (R.warnings || []).forEach(w => add("warn", T("Alerte de l'analyse", "Analysis alert"), "", w));
  if (R.tags && R.tags.has && R.tags.has("logit") && R.warnings && R.warnings.some(w => /séparation|separation/i.test(w)))
    add(
      "alert",
      T("Séparation", "Separation"),
      "",
      T(
        "Un facteur prédit parfaitement l'issue : OR infini ; utilisez la régression de Firth.",
        "Perfect prediction: use Firth regression."
      )
    );
  R.qc = { items: I };
  return R.qc;
}
function qcHTML(R) {
  const Q = R && R.qc;
  if (!Q || !Q.items || !Q.items.length) return "";
  const L = QC_LVL();
  const cnt = k => Q.items.filter(x => x.lvl === k).length;
  const worst = cnt("alert") ? "alert" : cnt("warn") ? "warn" : cnt("info") ? "info" : "ok";
  return `<details class="qc qc-${worst}" ${worst === "alert" ? "open" : ""}><summary><b>${T("Contrôle qualité", "Quality control")}</b> — ${[
    "alert",
    "warn",
    "info",
    "ok"
  ]
    .filter(k => cnt(k))
    .map(k => `<span class="qcb qc-${k}">${L[k][0]} ${cnt(k)} ${esc(L[k][1])}</span>`)
    .join(" ")}</summary>
    <table class="data"><thead><tr><th>${T("Niveau", "Level")}</th><th>${T("Métrique", "Metric")}</th><th>${T("Valeur", "Value")}</th><th>${T("Lecture", "Reading")}</th></tr></thead><tbody>
    ${Q.items.map(x => `<tr><td><span class="qcb qc-${x.lvl}">${L[x.lvl][0]} ${esc(L[x.lvl][1])}</span></td><td>${esc(x.m)}</td><td>${esc(x.v)}</td><td>${esc(x.msg)}</td></tr>`).join("")}</tbody></table>
    <p class="small muted">${T("Ces contrôles n'interdisent rien : ils signalent ce qui doit être vérifié ou discuté avant d'interpréter le résultat.", "These checks forbid nothing: they flag what to verify or discuss.")}</p></details>`;
}
/** Bouton : ajoute le score de propension et les poids au jeu de données (variables réutilisables). */
function psExtras(box, R, spec) {
  if (!R || !R._psvals || !box) return;
  const V = R._psvals;
  box.insertAdjacentHTML(
    "beforeend",
    `<div class="res-bar"><button class="btn sm" id="ps-add">${T("Ajouter le score de propension et les poids au jeu de données", "Add the propensity score and weights to the dataset")}</button></div>`
  );
  $("#ps-add", box).onclick = () => {
    const tn = V.level;
    const t = P.tables[tn];
    if (!t) return;
    const base =
      "PS_" +
      String(spec.group || "expo")
        .replace(/[^\w]/g, "")
        .slice(0, 20);
    const mp = new Map(V.keys.map((k, i) => [String(k), V.ps[i]])),
      mw = new Map(V.keys.map((k, i) => [String(k), V.w[i]]));
    const regle = T(
      `Score de propension de « ${spec.group} » (${PSMETH[(spec.opts || {}).method || "match"]}) sur ${spec.vars.join(", ")}`,
      `Propensity score of "${spec.group}"`
    );
    addColumn(tn, base + "_score", mp, {
      Libelle_FR: T("Score de propension", "Propensity score"),
      Description: regle,
      Regle_derivation: regle,
      Source: "Calculée (application)",
      Statut: "Dérivée",
      Nature: "continue",
      Type: "Nombre"
    });
    addColumn(tn, base + "_poids", mw, {
      Libelle_FR: T("Poids du score de propension", "Propensity score weight"),
      Description: regle,
      Regle_derivation: regle,
      Source: "Calculée (application)",
      Statut: "Dérivée",
      Nature: "continue",
      Type: "Nombre"
    });
    [base + "_score", base + "_poids"].forEach(c => {
      COLVER[tn + "\u0001" + c] = (COLVER[tn + "\u0001" + c] || 0) + 1;
    });
    P.log.push({
      Date: nowISO(),
      Table: tn,
      Cle: "—",
      Variable: base + "_score, " + base + "_poids",
      Ancienne_valeur: "",
      Nouvelle_valeur: "(variable créée)",
      Source: T("Score de propension", "Propensity score"),
      Note: regle
    });
    toast(T(`Colonnes ${base}_score et ${base}_poids ajoutées à « ${tn} ».`, `Columns added to "${tn}".`), "ok", 6000);
  };
}
