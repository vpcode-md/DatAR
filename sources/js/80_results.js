// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Résultats exploratoires → définitifs ; méthodologie statistique et
   texte des résultats générés automatiquement d'après les éléments
   retenus ; export Word (format revue), scripts R / Python complets.
   ===================================================================== */
function setBadge() {
  const b = $("#nav-explo .cnt");
  if (b) b.textContent = P.items.length || "";
  const d = $("#nav-def .cnt");
  if (d) d.textContent = P.definitif.length || "";
}
function itemResult(it) {
  return it.kind === "table" ? runAnalysis(it) : null;
}
/* ---------- Résultats définitifs figés : un élément promu garde le résultat calculé à ce moment-là ;
   toute modification ultérieure (données, options) est signalée et n'est reprise qu'à la demande. ---------- */
const dataSig = () =>
  dvCur() + "|" + P.log.length + "|" + P.order.map(n => P.tables[n].rows.length + ":" + P.tables[n].cols.length).join(",");
const safeImg = u => (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u || "")) ? u : "");
function freezeItem(it) {
  P.frozen = P.frozen || {};
  const fr = { at: nowISO(), sig: dataSig(), dv: dvCur(), spec: JSON.stringify(it) };
  if (it.kind === "table") {
    const R = runAnalysis(it);
    fr.R = { ...R, tags: [...(R.tags || [])] };
  } else fr.tags = itemTags(it, true);
  P.frozen[it.id] = fr;
  return fr;
}
function frozenOf(it) {
  P.frozen = P.frozen || {};
  return P.frozen[it.id] || freezeItem(it);
}
/** Un résultat figé est dépassé si les données ou les réglages ont changé ; la légende, le numéro et la version n'en font pas partie. */
function isStale(it) {
  const fr = (P.frozen || {})[it.id];
  if (!fr) return false;
  if (fr.sig !== dataSig()) return true;
  let a;
  try {
    a = JSON.parse(fr.spec);
  } catch (e) {
    return fr.spec !== JSON.stringify(it);
  }
  return specNorm(a) !== specNorm(it);
}
function frozenSpec(it) {
  const fr = (P.frozen || {})[it.id];
  try {
    return fr ? JSON.parse(fr.spec) : it;
  } catch (e) {
    return it;
  }
}
function defResult(it) {
  const fr = frozenOf(it);
  return fr.R ? { ...fr.R, tags: new Set(fr.R.tags || []) } : runAnalysis(it);
}
function itemTags(it, live) {
  if (!live && P.definitif.includes(it.id) && (P.frozen || {})[it.id]) {
    const fr = P.frozen[it.id];
    return fr.R ? fr.R.tags || [] : fr.tags || [];
  }
  if (it.kind === "table") return [...(runAnalysis(it).tags || [])];
  if (it.ftype === "manual") return [];
  try {
    return [...buildFigure(it).tags];
  } catch (e) {
    return [];
  }
}

function renderExplo() {
  const host = $("#v-explo");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  purgePlots(host);
  versionItems();
  host.innerHTML = `<p class="lead">${T("Tableaux et figures retenus pendant l'exploration. Envoyez vers « Résultats définitifs » ceux qui entreront dans l'article ; l'ordre, la numérotation, la méthodologie et le texte des résultats y sont construits automatiquement.", "Items kept during exploration.")}</p>
   <div class="res-bar"><button class="btn sm" id="ex-r">${T("Script R de tous les éléments", "R script (all)")}</button><button class="btn sm" id="ex-py">${T("Script Python de tous les éléments", "Python script (all)")}</button></div>
   ${chronoHTML()}
   <div class="items">${
     P.items
       .map(
         (
           it,
           i
         ) => `<article class="item ${P.definitif.includes(it.id) ? "indef" : ""}" id="it-${esc(it.id)}"><header><span class="pill ${it.kind === "table" ? "ok" : "warn"}">${it.kind === "table" ? T("Tableau", "Table") : T("Figure", "Figure")}</span>${critBadge(it)}${typeof sapBadge === "function" ? sapBadge(it) : ""}${itemMetaHTML(it)} <b>${esc(it.title)}</b><span class="muted"> · ${esc(it.created || "")}</span></header>
      <div class="prev" id="pv-${i}"></div>
      <footer><button class="btn sm pri" data-def="${i}">${P.definitif.includes(it.id) ? T("Retirer des définitifs", "Remove from final") : T("→ Résultats définitifs", "→ Final results")}</button>
       ${it.kind === "table" && !it.sens && !it.sensTable && it.type !== "manual" ? (P.items.some(x => x.sens && x.sens.of === it.id) ? `<button class="btn sm" data-sensc="${esc(it.id)}">${T("Comparer les sensibilités", "Compare sensitivity analyses")}</button>` : `<button class="btn sm" data-sens="${i}">${T("Sensibilité…", "Sensitivity…")}</button>`) : ""}
       <button class="btn sm" data-edit="${i}">${T("Modifier", "Edit")}</button><button class="btn sm" data-dup="${i}">${T("Dupliquer", "Duplicate")}</button><button class="btn sm" data-del="${i}">${T("Supprimer", "Delete")}</button>
       ${it.ftype !== "manual" && it.type !== "manual" ? `<button class="btn sm" data-r="${i}">R</button><button class="btn sm" data-py="${i}">Python</button>` : ""}</footer></article>`
       )
       .join("") ||
     `<p class="muted">${T("Aucun élément : ajoutez des tableaux (onglet Tableaux) ou des figures (onglet Figures).", "No items yet.")}</p>`
   }</div>`;
  P.items.forEach((it, i) => {
    const el = $("#pv-" + i);
    if (it.kind === "table") el.innerHTML = resHTML(runAnalysis(it));
    else if (it.ftype === "manual")
      el.innerHTML = safeImg(it.image)
        ? `<img src="${safeImg(it.image)}" alt="${esc(it.title)}" style="max-width:100%"><p class="jn">${esc(it.caption || "")}</p>`
        : `<p class="muted">${T("Image illisible.", "Unreadable image.")}</p>`;
    else {
      const f = buildFigure(it);
      Plotly.newPlot(el, f.traces, { ...f.layout }, { staticPlot: true });
    }
  });
  $$("[data-def]", host).forEach(
    b =>
      (b.onclick = () => {
        const it = P.items[+b.dataset.def];
        const id = it.id;
        if (P.definitif.includes(id)) {
          P.definitif = P.definitif.filter(x => x !== id);
          if (P.frozen) delete P.frozen[id];
          resLog(T(`${eLab(it)} retiré des résultats définitifs`, `${eLab(it)} removed from final`));
        } else {
          P.definitif = [...P.definitif, id];
          freezeItem(it);
          resLog(T(`${eLab(it)} v${it.ver || 1} envoyé en résultats définitifs`, `${eLab(it)} sent to final`));
        }
        setBadge();
        renderExplo();
      })
  );
  $$("[data-del]", host).forEach(
    b =>
      (b.onclick = () => {
        const id = P.items[+b.dataset.del].id;
        retireItem(P.items[+b.dataset.del]);
        P.items.splice(+b.dataset.del, 1);
        P.definitif = P.definitif.filter(x => x !== id);
        if (P.frozen) delete P.frozen[id];
        setBadge();
        renderExplo();
      })
  );
  $$("[data-dup]", host).forEach(
    b =>
      (b.onclick = () => {
        const c = JSON.parse(JSON.stringify(P.items[+b.dataset.dup]));
        ["n", "ver", "hist", "updated", "legende"].forEach(k => delete c[k]);
        c.created = nowISO();
        c.id = uid(c.kind === "table" ? "t" : "f");
        c.title += T(" (copie)", " (copy)");
        P.items.push(c);
        setBadge();
        renderExplo();
      })
  );
  $$("[data-edit]", host).forEach(
    b =>
      (b.onclick = () => {
        const it = P.items[+b.dataset.edit];
        if (it.kind === "table") {
          AN.spec = it;
          go("tables");
        } else if (it.ftype !== "manual") {
          FG.spec = it;
          go("figures");
        }
      })
  );
  $$("[data-sens]", host).forEach(
    b =>
      (b.onclick = async () => {
        await sensDialog(P.items[+b.dataset.sens]);
        renderExplo();
      })
  );
  $$("[data-sensc]", host).forEach(b => (b.onclick = () => sensCompareDialog(b.dataset.sensc)));
  $$("[data-r]", host).forEach(b => (b.onclick = () => showCode(P.items[+b.dataset.r], "R")));
  $$("[data-py]", host).forEach(b => (b.onclick = () => showCode(P.items[+b.dataset.py], "py")));
  $("#ex-r").onclick = () =>
    downloadScript(
      slug(projName()) + "_analyses.R",
      scriptFor(
        P.items.filter(x => x.ftype !== "manual" && x.type !== "manual"),
        "R"
      )
    );
  $("#ex-py").onclick = () =>
    downloadScript(
      slug(projName()) + "_analyses.py",
      scriptFor(
        P.items.filter(x => x.ftype !== "manual" && x.type !== "manual"),
        "py"
      )
    );
}

/* ---------- Méthodologie automatique ---------- */
const METH = {
  desc: [
    () =>
      T(
        "Les variables quantitatives sont décrites par leur moyenne ± écart-type lorsque leur distribution est compatible avec une loi normale, et par leur médiane [intervalle interquartile] dans le cas contraire ; les variables qualitatives sont décrites par leurs effectifs et pourcentages, calculés sur les données disponibles.",
        "Continuous variables are reported as mean ± SD when their distribution was compatible with normality and as median [interquartile range] otherwise; categorical variables are reported as counts and percentages of available data."
      )
  ],
  shapiro: [
    () =>
      T(
        `La normalité a été évaluée par le test de Shapiro-Wilk dans chaque groupe (rejet si p < ${fmtN(SET.alpha, 2)}).`,
        `Normality was assessed with the Shapiro–Wilk test in each group (rejected if P < ${SET.alpha}).`
      )
  ],
  wilson: [
    () =>
      T(
        "Les intervalles de confiance à 95 % des proportions ont été calculés par la méthode du score de Wilson.",
        "95% confidence intervals of proportions used the Wilson score method."
      )
  ],
  smd: [
    () =>
      T(
        "Les différences entre groupes sont également exprimées par la différence moyenne standardisée.",
        "Between-group differences are also expressed as standardized mean differences."
      )
  ],
  effect: [
    () =>
      T(
        "Les tailles d'effet rapportées sont le d de Cohen, la corrélation bisériale de rang, η² ou ε² selon le test.",
        "Effect sizes were Cohen's d, rank-biserial correlation, η² or ε² according to the test."
      )
  ],
  cramer: [
    () =>
      T(
        "L'intensité des associations entre variables qualitatives est exprimée par le V de Cramér, et, pour les tableaux 2 × 2, par le rapport de cotes avec son intervalle de confiance de Woolf.",
        "Strength of association: Cramér's V and, for 2 × 2 tables, odds ratios with Woolf confidence intervals."
      )
  ],
  spearman: [
    () =>
      T(
        "Les corrélations ont été estimées par le coefficient de rang de Spearman.",
        "Correlations were estimated with Spearman's rank coefficient."
      )
  ],
  pearson: [
    () => T("Les corrélations ont été estimées par le coefficient de Pearson.", "Correlations were estimated with Pearson's coefficient.")
  ],
  logit: [
    () =>
      T(
        "Les facteurs associés à l'issue binaire ont été explorés par régression logistique univariée puis multivariée (intervalles de confiance de Wald) ; le modèle multivarié n'est présenté que si chaque paramètre dispose d'au moins 10 évènements de la classe minoritaire, sans séparation ni défaut de convergence. Ces analyses sont exploratoires.",
        "Factors associated with the binary outcome were explored with univariable then multivariable logistic regression (Wald CIs); the multivariable model is reported only with ≥ 10 minority-class events per parameter. These analyses are exploratory."
      )
  ],
  ccc: [
    () =>
      T(
        "La concordance entre deux mesures continues a été évaluée par le coefficient de concordance de Lin et la méthode de Bland-Altman (biais moyen et limites d'agrément à 95 %).",
        "Agreement between continuous measures was assessed with Lin's concordance correlation coefficient and the Bland–Altman method (mean bias, 95% limits of agreement)."
      )
  ],
  kappa: [
    () =>
      T(
        "La concordance des variables qualitatives a été mesurée par le kappa de Cohen.",
        "Agreement of categorical variables was measured with Cohen's kappa."
      )
  ],
  missing: [
    () =>
      T(
        "Les données manquantes sont décrites pour chaque variable ; sauf mention contraire, aucune imputation n'a été réalisée et les analyses portent sur les données disponibles.",
        "Missing data are described for each variable; unless stated otherwise, no imputation was performed."
      )
  ],
  mi: [
    () =>
      T(
        "Pour les modèles ajustés signalés, les facteurs manquants ont été imputés par imputation multiple par équations chaînées (appariement sur la moyenne prédite pour les variables numériques, régression logistique ou multinomiale pour les variables qualitatives, l'issue étant incluse dans les modèles d'imputation ; pour le modèle de Cox, le statut et le risque cumulé de Nelson-Aalen) ; les estimations des jeux imputés ont été combinées par les règles de Rubin.",
        "For the indicated adjusted models, missing predictors were handled by multiple imputation by chained equations (predictive mean matching, logistic or multinomial regression, outcome included; for Cox models, the event indicator and Nelson–Aalen cumulative hazard); estimates were combined with Rubin's rules."
      )
  ],
  diag: [
    () =>
      T(
        "L'adéquation des modèles de régression a été vérifiée par l'examen des résidus, du levier et de la distance de Cook (observations influentes si > 4/n) ; pour la régression linéaire, l'homogénéité des variances a été testée par le test de Breusch-Pagan studentisé, avec des erreurs types robustes (HC3) en cas d'hétéroscédasticité.",
        "Model fit was checked with residuals, leverage and Cook's distance (influential if > 4/n); for linear regression, homoscedasticity was tested with the studentised Breusch–Pagan test, with HC3 robust standard errors if heteroscedasticity was detected."
      )
  ],
  filter: [
    () =>
      T(
        "Les sous-populations analysées sont précisées sous chaque tableau ou figure.",
        "Analysed subsets are stated under each table or figure."
      )
  ]
};
/** Phrases construites d'après les tests réellement utilisés (aucune phrase tronquée, aucun test cité sans avoir servi). */
function testSentences(tags) {
  const out = [];
  const has = t => tags.has(t);
  const lst = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + T(" et ", " and ") + a[a.length - 1]);
  const par2 = [
    has("student") && T("le test t de Student", "Student's t test"),
    has("welch") && T("le test t de Welch", "Welch's t test")
  ].filter(Boolean);
  const parK = [
    has("anova") && T("l'analyse de variance à un facteur", "one-way ANOVA"),
    has("welch_anova") && T("l'ANOVA de Welch", "Welch's ANOVA")
  ].filter(Boolean);
  if (par2.length || parK.length) {
    out.push(
      T(
        `Les variables quantitatives de distribution compatible avec la normalité ont été comparées par ${lst([...par2, ...parK])}`,
        `Normally distributed variables were compared with ${lst([...par2, ...parK])}`
      ) +
        (SET.welch === true
          ? T(" (variances non supposées égales).", " (unequal variances).")
          : (has("student") && has("welch")) || (has("anova") && has("welch_anova")) || has("welch") || has("welch_anova")
            ? T(
                ", le test de Welch étant retenu lorsque le test de Levene centré sur la médiane (Brown-Forsythe) concluait à des variances hétérogènes (p < " +
                  fmtN(SET.alpha, 2) +
                  ").",
                ", Welch's version being used when the median-centred Levene (Brown–Forsythe) test indicated unequal variances."
              )
            : T(
                " après vérification de l'homogénéité des variances par le test de Levene centré sur la médiane (Brown-Forsythe).",
                " after checking homogeneity of variances with the median-centred Levene (Brown–Forsythe) test."
              ))
    );
  }
  const np = [
    has("mwu") && T("le test de Mann-Whitney (deux groupes)", "the Mann–Whitney U test (two groups)"),
    has("kruskal") && T("le test de Kruskal-Wallis (plus de deux groupes)", "the Kruskal–Wallis test (more than two groups)")
  ].filter(Boolean);
  if (np.length)
    out.push(
      T(
        `${par2.length || parK.length ? "Les autres variables quantitatives" : "Les variables quantitatives"} ont été comparées par ${lst(np)}.`,
        `${par2.length || parK.length ? "Other" : ""} continuous variables were compared with ${lst(np)}.`
      )
    );
  const cat = [
    has("chi2") &&
      T("le test du χ² de Pearson lorsque tous les effectifs attendus étaient ≥ 5", "Pearson's χ² test when all expected counts were ≥ 5"),
    has("fisher") &&
      T(
        "le test exact de Fisher pour les tableaux 2 × 2 comportant un effectif attendu < 5",
        "Fisher's exact test for 2 × 2 tables with an expected count < 5"
      ),
    has("fisher_mc") &&
      T(
        "le test exact de Fisher-Freeman-Halton estimé par simulation de Monte-Carlo (10 000 tirages, graine fixe) pour les tableaux plus grands",
        "the Fisher–Freeman–Halton exact test by Monte Carlo simulation (10,000 draws, fixed seed) for larger tables"
      )
  ].filter(Boolean);
  if (cat.length)
    out.push(T(`Les variables qualitatives ont été comparées par ${lst(cat)}.`, `Categorical variables were compared with ${lst(cat)}.`));
  if (has("ord_rank") || has("ca_trend"))
    out.push(
      T(
        `Les variables ordinales à trois modalités ou plus ont été comparées en tenant compte de l'ordre des modalités, par ${lst([has("ord_rank") && "un test de rangs (Mann-Whitney pour deux groupes, Kruskal-Wallis au-delà)", has("ca_trend") && "le test de tendance de Cochran-Armitage"].filter(Boolean))}.`,
        `Ordinal variables with three or more levels were compared taking the order into account, with ${lst([has("ord_rank") && "a rank test (Mann–Whitney or Kruskal–Wallis)", has("ca_trend") && "the Cochran–Armitage trend test"].filter(Boolean))}.`
      )
    );
  // données longitudinales
  const lg = [];
  if (has("paired_t") || has("wilcoxon"))
    lg.push(
      T(
        `Les mesures répétées à deux temps ont été comparées par ${lst([has("paired_t") && "le test t apparié (différences compatibles avec la normalité)", has("wilcoxon") && "le test des rangs signés de Wilcoxon"].filter(Boolean))}.`,
        `Two repeated measures were compared with ${lst([has("paired_t") && "the paired t test", has("wilcoxon") && "the Wilcoxon signed-rank test"].filter(Boolean))}.`
      )
    );
  if (has("rm_anova") || has("friedman"))
    lg.push(
      T(
        `Au-delà de deux temps, ${lst([has("rm_anova") && `l'analyse de variance à mesures répétées a été utilisée lorsque la normalité n'était rejetée à aucun temps (sphéricité évaluée par le test de Mauchly${has("gg") ? ", correction de Greenhouse-Geisser appliquée lorsqu'elle était rejetée" : ""})`, has("friedman") && "le test de Friedman sinon"].filter(Boolean))}.`,
        `With more than two time points, ${lst([has("rm_anova") && "repeated-measures ANOVA (Mauchly's sphericity test, Greenhouse–Geisser correction when rejected)", has("friedman") && "the Friedman test"].filter(Boolean))} was used.`
      )
    );
  if (has("mcnemar") || has("cochran"))
    lg.push(
      T(
        `Les variables binaires mesurées de façon répétée ont été comparées par ${lst([has("mcnemar") && "le test de McNemar (exact si moins de 25 paires discordantes)", has("cochran") && "le test Q de Cochran (plus de deux temps)"].filter(Boolean))}.`,
        `Repeated binary measures were compared with ${lst([has("mcnemar") && "McNemar's test", has("cochran") && "Cochran's Q test"].filter(Boolean))}.`
      )
    );
  if (lg.length)
    lg.push(
      T(
        "Ces tests appariés portent sur les sujets mesurés à tous les temps.",
        "These paired tests use subjects measured at all time points."
      )
    );
  if (has("lmm"))
    lg.push(
      T(
        `L'évolution des variables quantitatives au cours du temps a été analysée par un modèle linéaire mixte avec intercept aléatoire par sujet (estimation REML), comprenant ${has("lmm_slope") ? "le temps (variable continue)" : "le temps (facteur)"}, le groupe et leur interaction ; ce modèle utilise toutes les mesures disponibles sous l'hypothèse de données manquantes au hasard. Les effets ont été testés par des tests de Wald F (codage en somme nulle, degrés de liberté inter/intra-sujets).`,
        `Changes over time were analysed with a linear mixed model with a random intercept per subject (REML), including ${has("lmm_slope") ? "time (continuous)" : "time (factor)"}, group and their interaction, using all available measures (missing at random); effects were tested with Wald F tests.`
      )
    );
  const sv0 = [];
  const mc = [];
  const pa = ["holm", "BH", "bonferroni"].filter(m => has("padj_" + m));
  if (has("tukey") || has("games_howell") || ["holm", "BH", "bonferroni"].some(m => has("dunn_" + m)))
    mc.push(
      T(
        `Lorsqu'une comparaison de plus de deux groupes était significative, les groupes ont été comparés deux à deux par ${lst([has("tukey") && "la méthode de Tukey (HSD) après ANOVA", has("games_howell") && "la méthode de Games-Howell après ANOVA de Welch", ...["holm", "BH", "bonferroni"].filter(m => has("dunn_" + m)).map(m => `le test de Dunn après Kruskal-Wallis (p ajustés par la méthode de ${padjName(m)})`)].filter(Boolean))}.`,
        `When a comparison of more than two groups was significant, pairwise comparisons used ${lst([has("tukey") && "Tukey's HSD after ANOVA", has("games_howell") && "the Games–Howell procedure after Welch ANOVA", ...["holm", "BH", "bonferroni"].filter(m => has("dunn_" + m)).map(m => `Dunn's test after Kruskal–Wallis (${padjName(m)}-adjusted P)`)].filter(Boolean))}.`
      )
    );
  if (pa.length)
    mc.push(
      T(
        `Les valeurs de p des tableaux concernés ont été ajustées pour la multiplicité des comparaisons par la méthode de ${lst(pa.map(padjName))}.`,
        `P values in the relevant tables were adjusted for multiple comparisons with the ${lst(pa.map(padjName))} method.`
      )
    );
  const rg = [
    has("reg_linear") &&
      T(
        "la régression linéaire multiple (moindres carrés ordinaires ; normalité des résidus vérifiée par le test de Shapiro-Wilk)",
        "multiple linear regression (ordinary least squares; residual normality checked with Shapiro–Wilk)"
      ),
    has("reg_poisson") &&
      T("la régression de Poisson (rapports de taux d'incidence, IRR)", "Poisson regression (incidence rate ratios, IRR)"),
    has("reg_negbin") &&
      T("la régression binomiale négative en cas de surdispersion (IRR)", "negative binomial regression for overdispersed counts (IRR)")
  ].filter(Boolean);
  if (rg.length)
    sv0.push(
      T(
        `Les facteurs associés aux issues numériques ont été étudiés par ${lst(rg)}, en analyse univariée puis multivariée (présentée si au moins 10 observations par paramètre) ; la colinéarité a été évaluée par le facteur d'inflation de la variance. Les intervalles de confiance sont de Student (régression linéaire) ou de Wald (modèles de comptage).`,
        `Factors associated with numeric outcomes were studied with ${lst(rg)}, univariable then multivariable (shown with at least 10 observations per parameter); collinearity was assessed with variance inflation factors.`
      )
    );
  const psm = ["match", "iptw", "att"].filter(m => has("ps_" + m));
  if (psm.length)
    sv0.push(
      T(
        `Pour tenir compte des facteurs de confusion, un score de propension (probabilité d'exposition) a été estimé par régression logistique sur les facteurs choisis a priori ; ${lst(psm.map(m => ({ match: "les exposés ont été appariés 1:1 sans remise aux non-exposés au plus proche voisin sur le logit du score, avec un caliper de 0,2 écart-type", iptw: "une pondération inverse stabilisée par le score (IPTW) a été appliquée pour estimer l'effet moyen dans la population", att: "les non-exposés ont été pondérés par le rapport de cotes du score pour estimer l'effet chez les exposés (ATT)" })[m]))}. L'équilibre des facteurs a été vérifié par les différences moyennes standardisées (seuil de 0,1).${has("ps_effect") ? " L'effet de l'exposition a été estimé par régression pondérée (ou sur l'échantillon apparié) avec des intervalles de confiance robustes de type sandwich, agrégés par paire en cas d'appariement." : ""}${has("ordinal") ? " Une issue ordinale a été analysée par régression logistique ordinale à odds proportionnels (rapport de cotes commun), pondérée par les poids du score ; l'hypothèse des odds proportionnels a été vérifiée par le test de Brant." : ""}`,
        `To account for confounding, a propensity score was estimated by logistic regression on factors chosen a priori; ${lst(psm.map(m => ({ match: "exposed patients were matched 1:1 without replacement to unexposed patients by nearest neighbour on the logit of the score with a 0.2 SD caliper", iptw: "stabilized inverse probability of treatment weighting (IPTW) estimated the average treatment effect", att: "unexposed patients were weighted by the propensity odds to estimate the effect among the exposed (ATT)" })[m]))}. Covariate balance was checked with standardized mean differences (threshold 0.1).${has("ps_effect") ? " The exposure effect was estimated by weighted regression (or in the matched sample) with robust sandwich confidence intervals, clustered on pairs when matching." : ""}${has("ordinal") ? " An ordinal outcome was analysed by weighted proportional-odds logistic regression (common odds ratio); the proportional odds assumption was checked with the Brant test." : ""}`
      )
    );
  const mxm = [
    has("mx_lmm_rs") &&
      T(
        "un modèle linéaire mixte avec intercept et pente aléatoires par sujet (covariance non structurée, estimation par maximum de vraisemblance restreinte, REML ; tests de t avec degrés de liberté inter et intra-sujets)",
        "a linear mixed model with subject-level random intercepts and slopes (unstructured covariance, REML; t tests with between/within-subject degrees of freedom)"
      ),
    has("mx_gee") &&
      T(
        "des équations d'estimation généralisées (GEE ; corrélation de travail échangeable ou indépendante, erreurs-types robustes de type sandwich), qui estiment des effets moyens de population",
        "generalised estimating equations (GEE; exchangeable or independence working correlation, robust sandwich standard errors), estimating population-averaged effects"
      ),
    has("mx_glmm") &&
      T(
        "un modèle linéaire généralisé mixte (logistique ou de Poisson) à intercept aléatoire par sujet, estimé par maximum de vraisemblance avec quadrature de Gauss-Hermite adaptative, qui estime des effets conditionnels au sujet",
        "a generalised linear mixed model (logistic or Poisson) with a subject-level random intercept, fitted by maximum likelihood with adaptive Gauss–Hermite quadrature (subject-specific effects)"
      )
  ].filter(Boolean);
  if (mxm.length)
    sv0.push(
      T(
        `L'évolution des mesures répétées a été analysée par ${lst(mxm)}, utilisant toutes les mesures disponibles (données manquantes supposées au hasard${has("mx_gee") ? " ; complètement au hasard pour les GEE" : ""}) ; l'interaction temps × groupe compare l'évolution entre groupes.`,
        `Repeated measures were analysed with ${lst(mxm)}, using all available measurements (missing at random${has("mx_gee") ? "; completely at random for GEE" : ""}); the time × group interaction compares trajectories between groups.`
      )
    );
  {
    const sm = [
      has("sel_step") && T("une sélection pas à pas (critère et sens précisés dans le tableau)", "stepwise selection"),
      has("sel_lasso") && T("une régression lasso", "lasso regression"),
      has("sel_enet") && T("une régression elastic net", "elastic-net regression"),
      has("sel_rfe") &&
        T("une élimination récursive de variables avec validation croisée", "recursive feature elimination with cross-validation")
    ].filter(Boolean);
    if (sm.length)
      sv0.push(
        T(
          `Les variables associées à l'issue ont été sélectionnées par ${lst(sm)}${has("sel_lasso") || has("sel_enet") ? ", la pénalisation étant choisie par validation croisée sur variables standardisées" : ""} ; la stabilité de la sélection a pu être évaluée par bootstrap. Cette sélection est exploratoire.`,
          `Variables were selected by ${lst(sm)}; this selection is exploratory.`
        )
      );
  }
  {
    const pm = ["glm", "ridge", "lasso", "enet", "firth", "rf", "gb"]
      .filter(m => has("pred_" + m))
      .map(
        m =>
          ({
            glm: T("une régression classique", "standard regression"),
            ridge: T("une régression ridge", "ridge regression"),
            lasso: T("une régression lasso", "lasso regression"),
            enet: T("une régression elastic net", "elastic-net regression"),
            firth: T("une régression logistique pénalisée de Firth", "Firth penalized logistic regression"),
            rf: T("une forêt aléatoire", "a random forest"),
            gb: T("un boosting de gradient (algorithme d'XGBoost)", "gradient boosting (XGBoost algorithm)")
          })[m]
      );
    if (pm.length)
      sv0.push(
        T(
          `Des modèles prédictifs ont été construits par ${lst(pm)}. Leur performance a été estimée en validation croisée (ou sur les observations hors sac pour la forêt aléatoire) : discrimination (aire sous la courbe ROC), calibration (pente et intercept de calibration, score de Brier) pour une issue binaire, R² et erreur quadratique pour une issue numérique, conformément aux recommandations TRIPOD.`,
          `Predictive models were built with ${lst(pm)}; performance was estimated by cross-validation (out-of-bag for random forests): discrimination, calibration and Brier score (TRIPOD).`
        )
      );
  }
  {
    const ex = [
      has("pred_shap") &&
        T(
          "les contributions des prédicteurs ont été décrites par les valeurs de Shapley (SHAP, exactes pour les modèles linéaires et par l'algorithme TreeSHAP pour les arbres)",
          "predictor contributions were described with Shapley values (SHAP)"
        ),
      has("pred_pdp") &&
        T("l'effet des principaux prédicteurs continus par des courbes de dépendance partielle", "partial dependence curves"),
      has("pred_dca") &&
        T(
          "l'utilité clinique par une courbe de décision (bénéfice net, Vickers et Elkin) à partir des prédictions en validation croisée",
          "clinical usefulness by decision curve analysis"
        ),
      has("pred_points") &&
        T(
          "le modèle a été présenté sous forme d'un score à points (méthode de Sullivan) et d'un nomogramme",
          "the model was presented as a points score (Sullivan) and a nomogram"
        )
    ].filter(Boolean);
    if (ex.length) sv0.push(T(`Pour l'interprétation, ${lst(ex)}. Le rapport suit la liste TRIPOD+AI.`, `For interpretation, ${lst(ex)}.`));
  }
  {
    const cm = Object.keys(CLMETH)
      .filter(m => has("cl_" + m))
      .map(m => CLMETH[m]);
    if (cm.length)
      sv0.push(
        T(
          `Des groupes de patients ont été recherchés par classification non supervisée (${lst(cm)}) sur variables standardisées${has("cl_pam") ? " (distance de Gower pour les variables mixtes)" : ""} ; le nombre de groupes a été choisi par l'indice de silhouette (ou le BIC pour le mélange gaussien) ; la qualité a été décrite par les indices de silhouette, de Calinski-Harabasz et de Davies-Bouldin${has("cl_multi") ? ", et l'accord entre méthodes par l'indice de Rand ajusté" : ""}. Les groupes ont été représentés dans le plan de l'analyse en composantes principales${has("umap") ? " et par une projection UMAP" : ""}.`,
          `Unsupervised clustering (${lst(cm)}) on standardized variables; number of clusters by silhouette (BIC for Gaussian mixtures); displayed on PCA${has("umap") ? " and UMAP" : ""}.`
        )
      );
  }
  {
    const nStd = P.log.filter(l => l.Source === "Standardisation des formats").length;
    if (nStd)
      sv0.push(
        T(
          `Les formats des données ont été vérifiés (dates, nombres, unités, modalités, identifiants) et harmonisés avant l'analyse ; les ${nStd} valeurs modifiées sont tracées dans le journal des modifications.`,
          `Data formats were checked and harmonised before analysis (${nStd} logged changes).`
        )
      );
  }
  if (has("impute"))
    sv0.push(
      T(
        `Le mécanisme des données manquantes a été exploré${has("little") ? " par le test MCAR de Little et" : ""} en comparant les autres variables entre observations complètes et incomplètes ; les variables présentant une proportion modérée de données manquantes ont été imputées par équations chaînées (prédicteurs choisis selon leur corrélation avec la variable et avec son indicateur de manque), selon des seuils fixés a priori.`,
        `The missing-data mechanism was explored${has("little") ? " with Little's MCAR test and" : ""} by comparing variables between complete and incomplete observations; moderately incomplete variables were imputed by chained equations according to prespecified thresholds.`
      )
    );
  if (has("subgroup"))
    sv0.push(
      T(
        `L'homogénéité de l'effet entre sous-groupes a été évaluée par des tests d'interaction (rapport de vraisemblance) ; les effets par sous-groupe sont présentés en forest plot et interprétés comme exploratoires.`,
        `Heterogeneity of effect across subgroups was assessed with interaction tests; subgroup effects are shown as a forest plot and considered exploratory.`
      )
    );
  if (has("winratio_w"))
    sv0.push(
      T(
        `Le win ratio a été estimé ${has("winratio_strat") ? "en ne comparant que les paires de patients d'une même strate (centre), " : ""}en pondérant chaque paire par le produit des poids des deux patients (victoires, défaites et égalités en masses), après exclusion des patients non classables ; un évènement terminal (décès) ne départage deux patients que par son délai. Les intervalles de confiance ont été obtenus par bootstrap${has("winratio_strat") ? " en grappes (strates rééchantillonnées avec remise)" : ""}, méthode des percentiles sur le logarithme du win ratio ; le win odds (égalités comptées pour moitié) et le bénéfice net de Buyse sont rapportés.`,
        `The win ratio was estimated ${has("winratio_strat") ? "comparing only pairs within the same stratum, " : ""}weighting each pair by the product of weights, after excluding unclassifiable patients; CIs by ${has("winratio_strat") ? "cluster " : ""}bootstrap (percentile method on log WR).`
      )
    );
  if (has("wmodel"))
    sv0.push(
      T(
        "Les régressions pondérées ont été estimées avec des erreurs-types robustes (sandwich), agrégées par grappe le cas échéant (correction G/(G − 1) × (n − 1)/(n − p)), avec des effets fixes de strate si indiqué.",
        "Weighted regressions used robust sandwich standard errors, clustered where indicated (CR1), with stratum fixed effects if specified."
      )
    );
  if (has("winratio"))
    sv0.push(
      T(
        `Le critère hiérarchique a été analysé par comparaison de toutes les paires de patients des deux groupes selon l'ordre de priorité des composantes (méthode de Finkelstein-Schoenfeld) : win ratio de Pocock, win odds et bénéfice net de Buyse, avec leurs intervalles de confiance à 95 % fondés sur la variance asymptotique des statistiques U.`,
        `The hierarchical endpoint was analysed by comparing all patient pairs along the prioritized components (Finkelstein–Schoenfeld): Pocock win ratio, win odds and Buyse net benefit with U-statistic 95% CIs.`
      )
    );
  if (has("roc"))
    sv0.push(
      T(
        `La capacité discriminante des marqueurs a été évaluée par l'aire sous la courbe ROC (AUC), avec son intervalle de confiance à 95 % selon DeLong ; le seuil optimal a été défini par l'indice de Youden (sensibilité + spécificité − 1), sauf seuil fixé a priori. Sensibilité, spécificité et valeurs prédictives sont présentées avec leurs intervalles de confiance exacts de Clopper-Pearson, et les rapports de vraisemblance avec leurs intervalles de confiance.${has("delong_test") ? " Les AUC de marqueurs mesurés chez les mêmes sujets ont été comparées par le test apparié de DeLong." : ""}`,
        `Discrimination was assessed with the area under the ROC curve (AUC) and its DeLong 95% confidence interval; the optimal cut-off maximized Youden's index unless fixed a priori. Sensitivity, specificity and predictive values are given with exact Clopper–Pearson confidence intervals, and likelihood ratios with their confidence intervals.${has("delong_test") ? " AUCs of markers measured in the same subjects were compared with the paired DeLong test." : ""}`
      )
    );
  const sv = [];
  if (has("km"))
    sv.push(
      T(
        `Les probabilités de survie ont été estimées par la méthode de Kaplan-Meier (intervalles de confiance à 95 % par transformation logarithmique de l'estimateur de Greenwood)${has("logrank") ? " et comparées entre groupes par le test du log-rank" : ""} ; la durée médiane de suivi a été estimée par la méthode de Kaplan-Meier inversée.`,
        `Survival probabilities were estimated with the Kaplan–Meier method (95% confidence intervals using a log transformation of Greenwood's estimator)${has("logrank") ? " and compared between groups with the log-rank test" : ""}; median follow-up was estimated with the reverse Kaplan–Meier method.`
      )
    );
  else if (has("logrank"))
    sv.push(T("Les courbes de survie ont été comparées par le test du log-rank.", "Survival curves were compared with the log-rank test."));
  if (has("cox"))
    sv.push(
      T(
        `Les facteurs associés à la survenue de l'évènement ont été étudiés par un modèle à risques proportionnels de Cox (ex æquo traités par la méthode d'Efron), univarié puis multivarié ; le modèle multivarié n'est présenté que s'il dispose d'au moins 10 évènements par paramètre.${has("zph") ? " L'hypothèse des risques proportionnels a été vérifiée par le test fondé sur les résidus de Schoenfeld." : ""} Les résultats sont exprimés en rapports des risques instantanés (HR) avec leur intervalle de confiance à 95 %.`,
        `Factors associated with the event were studied with Cox proportional hazards models (Efron method for ties), univariable then multivariable; the multivariable model is shown only with at least 10 events per parameter.${has("zph") ? " The proportional hazards assumption was checked with the Schoenfeld residual test." : ""} Results are hazard ratios (HR) with 95% confidence intervals.`
      )
    );
  if (has("loco"))
    sv0.push(
      T(
        "La sensibilité des résultats à chaque grappe (centre) a été évaluée en refaisant entièrement l'analyse principale sans chaque grappe à tour de rôle (score de propension, poids et critère recalculés).",
        "Sensitivity to each cluster (centre) was assessed by repeating the whole main analysis leaving out each cluster in turn (propensity score, weights and outcome recomputed)."
      )
    );
  if (has("evalue"))
    sv0.push(
      T(
        "La robustesse des estimations à un facteur de confusion non mesuré a été évaluée par l'E-value (VanderWeele et Ding, 2017), pour l'estimation et pour la borne de l'intervalle de confiance la plus proche de la valeur nulle (odds ratio et win odds convertis en risque relatif par la racine carrée, différence standardisée d par exp(0,91 × d)) ; elle a été comparée à la force d'association des covariables mesurées avec l'exposition et avec le critère.",
        "Robustness to unmeasured confounding was assessed with E-values (VanderWeele and Ding, 2017) for the estimate and the confidence limit closest to the null (odds ratios and win odds converted to risk ratios by square root, standardized differences by exp(0.91 × d)), and compared with the strength of measured covariates."
      )
    );
  if (has("crisk"))
    sv.push(
      T(
        `En présence de risques concurrents, l'incidence cumulée de l'évènement d'intérêt a été estimée par la méthode d'Aalen-Johansen (intervalles de confiance à 95 % par transformation logarithmique, erreur-type par jackknife infinitésimal)${has("gray") ? " et comparée entre groupes par le test de Gray" : ""}.`,
        `With competing risks, the cumulative incidence of the event of interest was estimated with the Aalen–Johansen method (95% CIs on the log scale, infinitesimal jackknife standard errors)${has("gray") ? " and compared between groups with Gray's test" : ""}.`
      )
    );
  if (has("finegray"))
    sv.push(
      T(
        "Les facteurs associés à l'incidence cumulée ont été étudiés par le modèle de Fine et Gray (risque de sous-distribution, pondération par l'inverse de la probabilité de censure, erreurs-types robustes) ; les effets sur le risque instantané de chaque évènement ont été estimés par des modèles de Cox cause-spécifiques, l'autre évènement étant traité comme une censure.",
        "Factors associated with cumulative incidence were studied with the Fine–Gray subdistribution hazard model (inverse probability of censoring weighting, robust standard errors); effects on the hazard of each event were estimated with cause-specific Cox models, the other event being censored."
      )
    );
  return [...out, ...mc, ...lg, ...sv, ...sv0];
}
const METH_ORDER = [
  "desc",
  "shapiro",
  "TESTS",
  "wilson",
  "smd",
  "effect",
  "cramer",
  "spearman",
  "pearson",
  "logit",
  "ccc",
  "kappa",
  "missing",
  "mi",
  "diag",
  "filter"
];
function methodsText(items) {
  const tags = new Set(items.flatMap(it => itemTags(it)));
  if (!tags.has("impute")) tags.add("missing");
  if (tags.has("bland_altman")) tags.add("ccc");
  const meta = kv(P.meta);
  const used = P.order.filter(n => P.tables[n].role !== "autre" && P.tables[n].role !== "archive");
  const tc = P.tables[P.cible];
  const ms = allMappings();
  const val = ms.filter(m => (P.validations[m.id] || {}).statut === "Validée").length;
  const fusion = P.mode === "fusion" || used.length > 1;
  const parts = [];
  const fm = ficheMethodsText();
  if (fm) parts.push(fm);
  const sm = typeof sapMethodsText === "function" ? sapMethodsText() : "";
  if (sm) parts.push(sm);
  const mm = typeof mdMethodsText === "function" ? mdMethodsText() : "";
  if (mm) parts.push(mm);
  if (!fusion)
    parts.push(
      T(
        `Les données proviennent de la table « ${P.cible} » du projet « ${P.name} » (${tc.rows.length} lignes ; identifiant ${P.cle}).`,
        `Data come from table "${P.cible}" of the "${P.name}" project (${tc.rows.length} rows; identifier ${P.cle}).`
      )
    );
  else
    parts.push(
      T(
        `Les données proviennent du projet « ${P.name} » : table de référence ${P.cible} (${tc.rows.length} lignes) et tables ${used
          .filter(n => n !== P.cible)
          .map(n => `${n} (${P.tables[n].rows.length} lignes)`)
          .join(", ")}, appariées sur l'identifiant ${P.cle}.`,
        `Data come from the "${P.name}" project: reference table ${P.cible} (${tc.rows.length} rows) and ${used.filter(n => n !== P.cible).join(", ")}, linked on ${P.cle}.`
      )
    );
  if (ms.length)
    parts.push(
      T(
        `La concordance de ${ms.length} variable(s) commune(s) entre sources a été contrôlée (accord dans une tolérance prédéfinie, coefficient de concordance de Lin ou kappa de Cohen)${val ? ` ; ${val} correspondance(s) ont été validées manuellement` : ""}.`,
        `Agreement of ${ms.length} shared variable(s) was checked (tolerance, Lin's CCC or Cohen's kappa)${val ? `; ${val} mapping(s) were validated manually` : ""}.`
      )
    );
  if (P.log.length)
    parts.push(
      T(
        `Les ${P.log.length} modification(s) apportée(s) aux données sont tracées dans un journal.`,
        `The ${P.log.length} change(s) to the data are logged.`
      )
    );
  const cm = CALC.methodsSentence(P.calcs, SET.lang === "en");
  if (cm) parts.push(cm);
  const p1 = parts.join(" ");
  const p2 = [
    ...METH_ORDER.flatMap(t => (t === "TESTS" ? testSentences(tags) : tags.has(t) && METH[t] ? [METH[t][0]()] : [])),
    sensMethodsText(items)
  ]
    .filter(Boolean)
    .join(" ");
  const pwTxt = items
    .filter(it => it.type === "power")
    .map(it => {
      const R = defResult(it);
      if (R.error || !R.power) return "";
      const I = powerInput(it.opts || {});
      const r = R.power;
      const res =
        I.mode === "power"
          ? T(`une puissance de ${fmtN(100 * r.power, 1)} %`, `a power of ${fmtN(100 * r.power, 1)}%`)
          : I.design === "surv"
            ? T(
                `${r.eventsC} évènements, soit ${r.Nc} sujets${I.drop ? ` (${r.Nadj} à inclure en tenant compte de ${fmtN(I.drop, 0)} % de perdus de vue)` : ""}`,
                `${r.eventsC} events, i.e. ${r.Nc} subjects`
              )
            : ["corr", "prec_prop", "prec_mean"].includes(I.design)
              ? T(`${r.Nc} sujets${I.drop ? ` (${r.Nadj} à inclure)` : ""}`, `${r.Nc} subjects`)
              : T(
                  `${r.n1c} + ${r.n2c} sujets, soit ${r.N} au total${I.drop ? ` (${r.Nadj} à inclure en tenant compte de ${fmtN(I.drop, 0)} % de perdus de vue)` : ""}`,
                  `${r.n1c} + ${r.n2c} subjects (${r.N} in total)`
                );
      return T(
        `Le calcul du nombre de sujets nécessaires (${PWDES[I.design]}${/^prec/.test(I.design) ? "" : `, risque α ${fmtN(I.alpha, 3)} ${I.sides === 1 ? "unilatéral" : "bilatéral"}${I.mode === "power" ? "" : `, puissance ${fmtN(100 * I.power, 0)} %`}`}) a abouti à ${res}.`,
        `The sample size calculation (${PWDES[I.design]}) yielded ${res}.`
      );
    })
    .filter(Boolean)
    .join(" ");
  const anyAdj = [...tags].some(t => /^padj_|^dunn_|^tukey$|^games_howell$/.test(t));
  const p3 = T(
    `Tous les tests sont bilatéraux, avec un seuil de significativité de ${fmtN(SET.alpha, 2)}. ${anyAdj ? "Hormis les ajustements mentionnés ci-dessus, les" : "Les"} analyses exploratoires n'ont pas fait l'objet d'une correction pour la multiplicité des tests et sont interprétées comme génératrices d'hypothèses. Les analyses ont été réalisées avec l'application DatAR (moteur statistique JavaScript comparé à scipy 1.18, statsmodels 0.15 et R 4.3 / nlme / survival ; jStat 1.9.6 ; Plotly 2.35.2)${meta.Logiciels_fusion ? " ; la fusion des données avec " + meta.Logiciels_fusion : ""}. Des scripts R et Python reproduisant chaque analyse sont fournis.`,
    `All tests were two-sided with α = ${SET.alpha}. ${anyAdj ? "Apart from the adjustments above, exploratory" : "Exploratory"} analyses were not adjusted for multiplicity and are hypothesis-generating. Analyses used the DatAR application (JavaScript statistical engine checked against scipy 1.18, statsmodels 0.15 and R 4.3 / nlme / survival; jStat 1.9.6; Plotly 2.35.2)${meta.Logiciels_fusion ? "; data fusion used " + meta.Logiciels_fusion : ""}. R and Python scripts reproducing each analysis are provided.`
  );
  return [p1, pwTxt, p2, p3].filter(Boolean).join("\n\n");
}
/** Première lettre en minuscule sauf si le mot est un sigle ou un nom propre écrit en capitales (casse des titres conservée). */
const esc0 = s => String(s ?? "");
const lcFirst = s => {
  s = String(s || "");
  return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(s) && !/^[A-ZÀ-Ý][a-zà-ÿ]*[A-Z]/.test(s.split(/\s/)[0]) ? s[0].toLowerCase() + s.slice(1) : s;
};
/** Effectifs réels du texte Résultats : population (sous-population commune aux résultats, sinon table cible) puis cas analysés par résultat. */
function resultsPop(items) {
  const tc = P.tables[P.cible];
  const tabs = items.filter(it => it.kind === "table" && it.type !== "power" && it.type !== "manual");
  const fk = it => JSON.stringify(it.filters || []);
  const keys = [...new Set(tabs.map(fk))];
  const it0 = tabs[0];
  if (!it0) return { N: tc.rows.length, txt: "", common: true };
  let Rn = null;
  try {
    const R = defResult(it0);
    Rn = R.n;
  } catch (e) {
    Rn = null;
  }
  const ft = keys.length === 1 && (it0.filters || []).length ? filterText(getData(it0.level || P.cible), it0.filters) : "";
  const labs = keys.length === 1 ? (it0.filters || []).map(f => f.lab).filter(Boolean) : [];
  const ftx = ft && labs.length ? `${ft} ; ${T("critères d'exclusion", "exclusion criteria")} : ${labs.join(", ")}` : ft;
  return { N: keys.length === 1 && isFinite(Rn) ? Rn : tc.rows.length, M: tc.rows.length, txt: ftx, common: keys.length === 1 };
}
function nTxt(R, pop) {
  const n = R.nUsed ?? R.n;
  return isFinite(n) && n !== pop.N
    ? T(
        ` (${n} patient(s) analysé(s)${R.nUsed !== undefined && R.n !== undefined && R.nUsed < R.n ? `, cas complets sur ${R.n}` : ""}${!pop.common && R.filterText ? ` ; sous-population : ${R.filterText}` : ""})`,
        ` (n = ${n})`
      )
    : "";
}
function critTxt(it) {
  const c = typeof critOf === "function" ? critOf(it) : null;
  return c
    ? c.k === "princ"
      ? T("critère principal", "primary endpoint")
      : c.l.replace(/^./, x => x.toLowerCase())
    : T("analyse exploratoire", "exploratory analysis");
}
function resultsText(items) {
  const out = [];
  let nt = 0,
    nf = 0;
  const pop = resultsPop(items);
  const unit = P.cle ? T("patient(s)", "patient(s)") : T("ligne(s)", "row(s)");
  out.push(
    pop.txt
      ? T(
          `Au total, ${pop.N} ${unit} ont été inclus dans l'analyse (sous-population : ${pop.txt}) sur ${pop.M} ligne(s) de la table cible.`,
          `Overall, ${pop.N} ${unit} were included (subset: ${pop.txt}) out of ${pop.M} rows.`
        )
      : pop.common
        ? T(`Au total, ${pop.N} ${unit} ont été analysés.`, `Overall, ${pop.N} ${unit} were analysed.`)
        : T(
            `La table cible compte ${pop.M} ligne(s) ; les effectifs analysés sont précisés pour chaque résultat.`,
            `The target table has ${pop.M} rows; analysed numbers are given for each result.`
          )
  );
  /* diagramme de flux cité en premier */
  {
    const fl = items.findIndex(it => it.kind !== "table" && it.ftype === "flow");
    if (fl >= 0) {
      const nfl = items.slice(0, fl + 1).filter(it => it.kind !== "table").length;
      out.push(
        T(
          `La sélection des patients est présentée dans le diagramme de flux (figure ${nfl}).`,
          `Patient selection is shown in the flow diagram (Figure ${nfl}).`
        )
      );
    }
  }
  for (const it of items) {
    if (it.kind === "table") {
      nt++;
      const R = defResult(it);
      if (R.error) continue;
      const lab = T(`Tableau ${nt}`, `Table ${nt}`);
      const a = fmtN(SET.alpha, 2);
      const crit = critTxt(it);
      const nT = nTxt(R, pop);
      if (it.type === "desc") {
        const pi = R.cols.indexOf(T("p", "P value"));
        const sig =
          pi < 0
            ? []
            : R.rows
                .filter(r => isFinite(r.padj ?? r.p) && (r.padj ?? r.p) < SET.alpha)
                .map(r => r.c[0].split(",")[0]); /* p exact, et non la valeur arrondie affichée */
        out.push(
          T(
            `Le ${lcL(lab)} décrit ${it.vars.length} caractéristiques${it.group ? ` selon ${vLabel(getData(it.level), it.group)}` : ""}${nT}.${sig.length ? ` Les différences entre groupes atteignent le seuil de ${a} pour : ${sig.join(", ")}.` : it.group && pi >= 0 ? ` Aucune différence n'atteint le seuil de ${a}.` : it.group ? " Aucune comparaison n'a pu être faite (moins de deux groupes renseignés)." : ""}`,
            `${lab} describes ${it.vars.length} characteristics${it.group ? " by group" : ""}.${sig.length ? ` Differences reached P < 0.05 for: ${sig.join(", ")}.` : ""}`
          )
        );
      } else if (it.type === "freq") {
        const top = R.rows
          .filter(r => !r.bold)
          .slice(0, 3)
          .map(r => `${r.c[0]} (${r.c[2]} %)`);
        if (!top.length) {
          out.push(T(`${lab} : aucune donnée disponible.`, `${lab}: no data available.`));
          continue;
        }
        out.push(
          T(
            `Les modalités les plus fréquentes sont ${top.join(", ")} (${lab}).`,
            `The most frequent levels were ${top.join(", ")} (${lab}).`
          )
        );
      } else if (it.type === "props") {
        const gcols = R.cols
          .slice(1)
          .map((c, j) => [c, j + 1])
          .filter(([c]) => !/^p\b|p$|test|IC|CI/i.test(c));
        const first = R.rows
          .filter(r => !r.bold)
          .slice(0, 3)
          .map(
            r =>
              `${r.c[0]} : ${gcols.length > 1 ? gcols.map(([c, j]) => `${r.c[j]} (${c.replace(/\s*\(n = \d+\)/, "")})`).join(", ") : r.c[1]}`
          );
        out.push(T(`${lab}${nT} : ${first.join(" ; ")}.`, `${lab}: ${first.join("; ")}.`));
      } else if (it.type === "long") {
        const ts = (R.tests || []).filter(x => isFinite(x.p));
        out.push(
          T(
            `Le ${lcL(lab)} présente l'évolution au cours du temps${it.group ? ` selon ${vLabel(getData(it.level), it.group)}` : ""}. `,
            `${lab} shows changes over time. `
          ) +
            ts
              .map(
                x =>
                  `${x.outcome} — ${x.label} : p ${fmtP(x.p).startsWith("<") ? "" : "= "}${fmtP(x.p)}${x.p < SET.alpha ? T(" (significatif)", " (significant)") : ""}`
              )
              .join(" ; ") +
            (ts.length ? "." : "")
        );
      } else if (it.type === "surv") {
        const km = R.cols[2] && /Évènements|Events/.test(R.cols[2]);
        if (km) {
          const r0 = R.rows[0];
          out.push(
            T(
              `Le ${lcL(lab)} présente la survie${it.group ? ` selon ${vLabel(getData(it.level), it.group)}` : ""} : ${r0 ? `${r0.c[2]} évènements sur ${r0.c[1]} sujets ; médiane de survie ${r0.c[3]}` : ""}${isFinite(R.p) ? ` ; test du log-rank ${pEq(R.p)}${R.p < SET.alpha ? " (différence significative)" : ""}` : ""}.`,
              `${lab} shows survival${it.group ? " by group" : ""}${isFinite(R.p) ? `; log-rank ${pEq(R.p)}` : ""}.`
            )
          );
        } else {
          const sig = R.rows.filter(r => isFinite(r.p) && r.p < SET.alpha).map(r => r.c[0]);
          out.push(
            T(
              `Les rapports des risques instantanés bruts et ajustés figurent dans le ${lcL(lab)}${sig.length ? ` ; en analyse brute, ${sig.length > 1 ? `${sig.join(", ")} sont associés` : `${sig.join(", ")} est associé`} à l'évènement (p < ${fmtN(SET.alpha, 2)})` : ""}. ${(R.warnings || []).join(" ")}`,
              `Crude and adjusted hazard ratios are shown in ${lab}. ${(R.warnings || []).join(" ")}`
            )
          );
        }
      } else if (it.type === "power") {
        nt--;
        continue;
      } else if (it.type === "ps") {
        const e = R.effect;
        const X = R.exposure;
        const ex = X
          ? T(
              ` (exposés : ${X.label} = ${X.ev} ; référence : ${X.ref.join(", ")})`,
              ` (exposed: ${X.label} = ${X.ev}; reference: ${X.ref.join(", ")})`
            )
          : "";
        out.push(
          T(
            `Le ${lcL(lab)} présente l'équilibre des facteurs avant et après ajustement sur le score de propension${ex}${nT}${e ? ` ; ${crit}${e.oLab ? ` (${e.oLab})` : ""} : ${e.ordinal ? `rapport de cotes commun (odds proportionnels) ${fmtN(e.or, 2)} [${fmtN(e.orLo, 2)} ; ${fmtN(e.orHi, 2)}]` : e.bin ? `différence de risque ajustée ${fmtN(100 * e.diff, 1)} points [${fmtN(100 * e.lo, 1)} ; ${fmtN(100 * e.hi, 1)}]${e.or ? `, rapport de cotes ajusté ${fmtN(e.or, 2)} [${fmtN(e.orLo, 2)} ; ${fmtN(e.orHi, 2)}]` : ""}` : `différence moyenne ajustée ${fmtN(e.diff, 2)} [${fmtN(e.lo, 2)} ; ${fmtN(e.hi, 2)}]`}, ${pEq(R.p)}` : ""}. ${(R.warnings || []).join(" ")}`,
            `${lab} shows covariate balance before and after propensity score adjustment${ex}. ${(R.warnings || []).join(" ")}`
          )
        );
      } else if (it.type === "contingency" && R.or2x2) {
        const o2 = R.or2x2;
        out.push(
          T(
            `Le ${lcL(lab)} croise ${o2.rlab} et ${o2.clab}${nT} (${crit}) : rapport de cotes de « ${o2.rlab} = ${o2.row} », ${o2.clab} = ${o2.col} vs ${o2.colRef}, ${fmtN(o2.or, 2)} [${fmtN(o2.lo, 2)} ; ${fmtN(o2.hi, 2)}]${isFinite(R.p) ? `, ${pEq(R.p)}` : ""}.`,
            `${lab} cross-tabulates ${o2.rlab} and ${o2.clab}: odds ratio of "${o2.rlab} = ${o2.row}", ${o2.col} vs ${o2.colRef}, ${fmtN(o2.or, 2)} [${fmtN(o2.lo, 2)}; ${fmtN(o2.hi, 2)}].`
          )
        );
      } else if (["select", "predict", "cluster", "impute", "subgroup", "winratio"].includes(it.type)) {
        const perf = R.checks && it.type === "predict" ? R.checks.rows.find(r => /AUC|R²/.test(r[0])) : null;
        out.push(
          T(
            `Le ${lcL(lab)} présente ${{ select: "la sélection de variables", predict: "le modèle prédictif", cluster: "les groupes identifiés", impute: "l'analyse des données manquantes", subgroup: "les effets par sous-groupe et les tests d'interaction", winratio: "le critère hiérarchique" }[it.type]} : ${it.type === "winratio" ? "" : (R.notes || [])[0] ? lcf(R.notes[0].replace(/\.$/, "")) : ""}${perf ? T(` ; ${perf[0].replace(/ \[[^\]]*\]$/, "")} en ${lcL(R.checks.cols[2])} : ${perf[2]}`, `; ${perf[0].replace(/ \[[^\]]*\]$/, "")} (${R.checks.cols[2]}): ${perf[2]}`) : ""}${it.type === "predict" && R.pointsAuc ? T(` ; le score à points garde une AUC de ${fmtN(R.pointsAuc.score, 3)} (modèle complet : ${fmtN(R.pointsAuc.model, 3)})`, ` ; points score AUC ${fmtN(R.pointsAuc.score, 3)}`) : ""}${it.type === "winratio" && R.wr ? `${R.wr.nt} contre ${R.wr.nc} patients ; win ratio ${fmtN(R.wr.wr, 2)} [IC 95 % ${fmtN(R.wr.wrLo, 2)} ; ${fmtN(R.wr.wrHi, 2)}], ${pEq(R.wr.pWr)}` : ""}. ${(R.warnings || []).join(" ")}`,
            `${lab} shows the ${it.type} analysis. ${(R.warnings || []).join(" ")}`
          )
        );
      } else if (it.type === "mixed") {
        out.push(
          T(
            `Les estimations du modèle longitudinal figurent dans le ${lcL(lab)} ; ${(R.notes || [])[0] ? lcf(R.notes[0].replace(/\.$/, "")) : ""}. ${(R.warnings || []).join(" ")}`,
            `Longitudinal model estimates are shown in ${lab}. ${(R.warnings || []).join(" ")}`
          )
        );
      } else if (it.type === "reg") {
        out.push(
          T(
            `Les coefficients bruts et ajustés (${crit}${it.outcome ? ` : ${esc0(vLabel(getData(it.level), it.outcome))}` : ""}) figurent dans le ${lcL(lab)}${nT}. ${(R.warnings || []).join(" ")}`,
            `Crude and adjusted coefficients are shown in ${lab}. ${(R.warnings || []).join(" ")}`
          )
        );
      } else if (it.type === "roc") {
        out.push(
          T(
            `Le ${lcL(lab)} présente la performance diagnostique : ${R.rows
              .filter(r => r.v)
              .map(r => `${r.c[0]}, AUC ${r.c[2]}`)
              .join(" ; ")}.`,
            `${lab} shows diagnostic accuracy: ${R.rows
              .filter(r => r.v)
              .map(r => `${r.c[0]}, AUC ${r.c[2]}`)
              .join("; ")}.`
          )
        );
      } else if (it.type === "logit") {
        out.push(
          T(
            `Les rapports de cotes bruts et ajustés (${crit} : ${esc0(vLabel(getData(it.level), it.group))}) figurent dans le ${lcL(lab)}${nT}. ${(R.warnings || []).join(" ")}`,
            `Crude and adjusted odds ratios are shown in ${lab}. ${(R.warnings || []).join(" ")}`
          )
        );
      } else out.push(T(`Voir ${lab}${nT} (${crit}) : ${it.title}.`, `See ${lab}: ${it.title}.`));
    } else {
      nf++;
      if (it.ftype === "flow") continue;
      out.push(T(`La figure ${nf} présente : ${lcFirst(cleanTitle(it.title))}.`, `Figure ${nf} shows ${lcFirst(it.title)}.`));
    }
  }
  out.push(
    T(
      "[À compléter par les auteurs : interprétation, chiffres clés à reprendre dans le texte.]",
      "[Authors to complete: interpretation and key figures.]"
    )
  );
  return out.join("\n\n");
}
/** Met à jour le bandeau du gel sans redessiner la page (après la saisie d'une légende). */
function renderDefGelBar() {
  const b = $(".gel-bar");
  if (!b) return;
  const st = gelStale();
  b.classList.toggle("warnd", st);
  const bt = $("#df-gel");
  if (bt) bt.classList.toggle("pri", st);
}
function renderDef() {
  const host = $("#v-def");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  purgePlots(host);
  const items = P.definitif.map(id => P.items.find(x => x.id === id)).filter(Boolean);
  if (P.textes.methodesAuto || !P.textes.methodes) P.textes.methodes = methodsText(items);
  if (P.textes.resultatsAuto || !P.textes.resultats) P.textes.resultats = resultsText(items);
  let nt = 0,
    nf = 0;
  versionItems();
  const gL = lastGel();
  const gS = gelStale();
  host.innerHTML = `<div class="gel-bar ${items.length && gS ? "warnd" : ""}">${gL ? `<b>${T("Gel", "Freeze")} n° ${gL.n}</b> ${T("du", "of")} ${esc(String(gL.at).slice(0, 16).replace("T", " "))} (${gL.items.length} ${T("élément(s)", "item(s)")})${gS ? ` — <b>${T("les résultats définitifs ont changé depuis ce gel", "final results changed since this freeze")}</b>` : ` — ${T("à jour", "up to date")}`}` : T("Résultats définitifs pas encore figés.", "Final results not frozen yet.")}
     <button class="btn sm ${gS && items.length ? "pri" : ""}" id="df-gel" ${items.length ? "" : "disabled"}>${T(`Figer les résultats définitifs (gel n° ${(P.gels || []).length + 1})`, `Freeze final results (#${(P.gels || []).length + 1})`)}</button>
     ${
       (P.gels || []).length > 1
         ? `<details class="gels"><summary>${T(`Gels précédents (${P.gels.length - 1})`, `Previous freezes`)}</summary><ul>${P.gels
             .slice(0, -1)
             .reverse()
             .map(
               g =>
                 `<li>${T("Gel", "Freeze")} n° ${g.n} ${T("du", "of")} ${esc(String(g.at).slice(0, 16).replace("T", " "))} — ${g.items.map(x => (x.kind === "table" ? T("T", "T") : "F") + x.num + " = E" + x.n + " v" + x.ver).join(", ")}</li>`
             )
             .join("")}</ul></details>`
         : ""
     }</div>
   <div class="res-bar"><button class="btn pri" id="df-rep">${T("Télécharger le rapport (Word ou Markdown)…", "Download the report (Word or Markdown)…")}</button><button class="btn sm" id="df-r">${T("Script R complet", "Full R script")}</button><button class="btn sm" id="df-py">${T("Script Python complet", "Full Python script")}</button>
     <label class="chk" title="${T("Change aussi la langue de l'interface (comme dans Paramètres)", "Also changes the interface language")}">${T("Langue de sortie (et de l'interface)", "Output (and interface) language")} <select id="df-lang">${LANGS.map(([v, l]) => `<option value="${v}" ${SET.lang === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
   <div class="paper ms"><h2>${T("Méthodes statistiques", "Statistical analysis")}</h2>${typeof protocolBoxHTML === "function" ? protocolBoxHTML(items) : ""}${(P.calcs || []).filter(c => c.kind !== "score").length ? `<p class="small"><button class="btn xs" id="df-calcx">${T("Tableau annexe des variables dérivées (.xlsx)", "Supplementary table of derived variables (.xlsx)")}</button></p>` : ""}<label class="chk"><input type="checkbox" id="df-ma" ${P.textes.methodesAuto ? "checked" : ""}> ${T("Texte automatique (décocher pour le modifier librement)", "Automatic text (uncheck to edit)")}</label>
     <textarea id="df-m" rows="12" ${P.textes.methodesAuto ? "readonly" : ""}>${esc(P.textes.methodes)}</textarea>
     <h2>${T("Résultats", "Results")}</h2><label class="chk"><input type="checkbox" id="df-ra" ${P.textes.resultatsAuto ? "checked" : ""}> ${T("Texte automatique (phrases-types à compléter)", "Automatic text (templates)")}</label>
     <textarea id="df-rt" rows="10" ${P.textes.resultatsAuto ? "readonly" : ""}>${esc(P.textes.resultats)}</textarea>
     <h2>${T("Tableaux et figures", "Tables and figures")}</h2>
     ${
       items
         .map((it, i) => {
           const lab = it.kind === "table" ? T(`Tableau ${++nt}`, `Table ${nt}`) : T(`Figure ${++nf}`, `Figure ${nf}`);
           return `<section class="defi"><div class="ord"><button class="btn xs" data-up="${i}" ${i ? "" : "disabled"}>▲</button><button class="btn xs" data-down="${i}" ${i < items.length - 1 ? "" : "disabled"}>▼</button></div><div class="dfc" id="dfc-${i}" data-lab="${esc(lab)}"></div></section>`;
         })
         .join("") ||
       `<p class="muted">${T("Envoyez des éléments depuis « Résultats exploratoires ».", "Send items from exploratory results.")}</p>`
     }</div>`;
  nt = 0;
  nf = 0;
  items.forEach((it, i) => {
    const el = $("#dfc-" + i);
    const lab = el.dataset.lab;
    const fr = frozenOf(it);
    const stale = isStale(it);
    if (it.legende === undefined && it.kind === "figure" && it.caption) it.legende = it.caption;
    el.insertAdjacentHTML(
      "beforeend",
      `<div class="leg"><label>${T("Légende", "Legend")} ${it.kind === "table" ? T("du tableau", "of the table") : T("de la figure", "of the figure")} <span class="muted small">(${T("facultative, reprise dans le rapport", "optional, used in the report")})</span><textarea rows="2" data-leg="${esc(it.id)}">${esc(it.legende || "")}</textarea></label><span class="imgdl"><button class="btn xs" data-img="png|${esc(it.id)}" aria-label="${esc(lab)} PNG">PNG</button><button class="btn xs" data-img="svg|${esc(it.id)}" aria-label="${esc(lab)} SVG">SVG</button></span>${AIAPI.connected() ? `<button class="btn xs" data-ai="${esc(it.id)}">${T("Proposer une légende (IA)", "Suggest a legend (AI)")}</button>` : ""}<span class="muted small">${eLab(it)} · v${it.ver || 1}</span></div>`
    );
    el.insertAdjacentHTML(
      "afterbegin",
      `<div class="frz ${stale ? "warnd" : ""}"><span class="muted small">${T("Figé le", "Frozen on")} ${esc(fr.at)}</span>${stale ? ` <b>${T("Les données ou les options ont changé depuis : le résultat figé est conservé.", "Data or options changed since: the frozen result is kept.")}</b> <button class="btn xs" data-refr="${esc(it.id)}">${T("Mettre à jour", "Update")}</button>` : ""}</div><div class="frzb"></div>`
    );
    const body = $(".frzb", el);
    if (it.kind === "table") body.innerHTML = resHTML(defResult(it), lab);
    else if (it.ftype === "manual")
      body.innerHTML = safeImg(it.image)
        ? `<img src="${safeImg(it.image)}" alt="" style="max-width:100%"><p class="jn"><b>${esc(lab)}.</b> ${esc(cleanTitle(it.title))}. ${esc(it.caption || "")}</p>`
        : "";
    else {
      const f = buildFigure(frozenSpec(it));
      const d = document.createElement("div");
      body.appendChild(d);
      Plotly.newPlot(d, f.traces, f.layout, { staticPlot: true });
      body.insertAdjacentHTML(
        "beforeend",
        `<p class="jn"><b>${esc(lab)}.</b> ${esc(it.title)}. ${esc(it.caption || "")} ${esc(f.notes.join(" "))}</p>`
      );
    }
  });
  $("#df-ma").onchange = e => {
    P.textes.methodesAuto = e.target.checked;
    renderDef();
  };
  $("#df-ra").onchange = e => {
    P.textes.resultatsAuto = e.target.checked;
    renderDef();
  };
  $("#df-m").oninput = e => (P.textes.methodes = e.target.value);
  $("#df-rt").oninput = e => (P.textes.resultats = e.target.value);
  /* la langue de sortie est celle de l'application : on la change partout (menu, en-tête, réglage mémorisé), comme dans Paramètres */
  $("#df-lang").onchange = e => {
    SET.lang = e.target.value;
    APPCFG.lang = SET.lang;
    appcfgSave();
    buildNav();
    applyHeader();
    renderCurrent();
    toast(T("Langue de l'application et des résultats changée.", "Application and output language changed."), "ok");
  };
  $$("[data-up]", host).forEach(
    b =>
      (b.onclick = () => {
        const i = +b.dataset.up;
        [P.definitif[i - 1], P.definitif[i]] = [P.definitif[i], P.definitif[i - 1]];
        renderDef();
      })
  );
  $$("[data-down]", host).forEach(
    b =>
      (b.onclick = () => {
        const i = +b.dataset.down;
        [P.definitif[i + 1], P.definitif[i]] = [P.definitif[i], P.definitif[i + 1]];
        renderDef();
      })
  );
  $$("[data-refr]", host).forEach(
    b =>
      (b.onclick = async () => {
        const it = P.items.find(x => x.id === b.dataset.refr);
        if (it && !(await ensureComputed([it]))) return;
        if (it) {
          freezeItem(it);
          renderDef();
          toast(T("Résultat recalculé et figé de nouveau.", "Result recomputed and frozen again."), "ok");
        }
      })
  );
  $("#df-rep").onclick = () => reportDialog();
  $("#df-gel").onclick = async () => {
    const g = await creerGel();
    if (g) {
      toast(T(`Résultats définitifs figés : gel n° ${g.n}.`, `Frozen: #${g.n}.`), "ok");
      renderDef();
    }
  };
  $$("[data-leg]", host).forEach(
    t =>
      (t.oninput = () => {
        const it = P.items.find(x => x.id === t.dataset.leg);
        if (it) it.legende = t.value;
      })
  );
  $$("[data-leg]", host).forEach(t => (t.onchange = () => renderDefGelBar()));
  $$("[data-img]", host).forEach(
    b =>
      (b.onclick = async () => {
        const [fmt, id] = b.dataset.img.split("|");
        const it = P.items.find(x => x.id === id);
        const el = b.closest(".dfc");
        const lab = el ? el.dataset.lab : "";
        if (!it) return;
        const nm = slug(projName() + " " + lab);
        if (it.kind === "table") await downloadTableImage(defResult(it), fmt, nm, lab);
        else if (it.ftype === "manual") {
          const u = safeImg(it.image);
          if (u) download(nm + (u.includes("jpeg") ? ".jpg" : ".png"), dataURLtoBlob(u));
        } else {
          const { url } = await figImage(frozenSpec(it), fmt);
          download(nm + "." + fmt, dataURLtoBlob(url));
        }
      })
  );
  $$("[data-ai]", host).forEach(
    b =>
      (b.onclick = () => {
        const it = P.items.find(x => x.id === b.dataset.ai);
        if (it) aiLegend(it);
      })
  );
  $("#df-r").onclick = () =>
    downloadScript(
      slug(projName()) + "_resultats_definitifs.R",
      scriptFor(items.filter(x => x.ftype !== "manual" && x.type !== "manual").map(frozenSpec), "R")
    );
  $("#df-py").onclick = () =>
    downloadScript(
      slug(projName()) + "_resultats_definitifs.py",
      scriptFor(items.filter(x => x.ftype !== "manual" && x.type !== "manual").map(frozenSpec), "py")
    );
}
async function exportManuscript(items) {
  const D = docx;
  const font = "Arial";
  const para = (t, o = {}) =>
    new D.Paragraph({ spacing: { after: 160, line: 360 }, children: [new D.TextRun({ text: t, font, size: 22, ...o })] });
  const h = t =>
    new D.Paragraph({
      heading: D.HeadingLevel.HEADING_1,
      spacing: { before: 360, after: 160 },
      keepNext: true,
      children: [new D.TextRun({ text: t, font, size: 26, bold: true })]
    });
  const ch = [
    new D.Paragraph({
      spacing: { after: 240 },
      children: [new D.TextRun({ text: isRegistered() ? P.fiche.titre : P.name, font, size: 32, bold: true })]
    }),
    ...(isRegistered() && P.fiche.acronyme ? [para(P.fiche.acronyme, { bold: true })] : []),
    para(T("Document généré le ", "Generated on ") + nowISO(), { italics: true, size: 18 }),
    h(T("Méthodes statistiques", "Statistical analysis")),
    ...P.textes.methodes.split(/\n\n+/).map(t => para(t)),
    h(T("Résultats", "Results")),
    ...P.textes.resultats.split(/\n\n+/).map(t => para(t))
  ];
  let nt = 0,
    nf = 0;
  const tabs = [],
    figs = [];
  for (const it of items) {
    if (it.kind === "table") {
      nt++;
      const R = defResult(it);
      tabs.push(new D.Paragraph({ children: [new D.PageBreak()] }), ...docxTable(R, T(`Tableau ${nt}`, `Table ${nt}`)));
    } else {
      nf++;
      let png,
        w = 15,
        hgt = 10,
        notes = "";
      if (it.ftype === "manual") {
        png = safeImg(it.image);
        if (!png) continue;
      } else {
        const r = await figImage(frozenSpec(it), "png");
        png = r.url;
        w = r.fig.layout.width;
        hgt = r.fig.layout.height;
        notes = r.fig.notes.join(" ");
      }
      const bytes = Uint8Array.from(atob(png.split(",")[1]), c => c.charCodeAt(0));
      const maxW = 600;
      const ratio = it.ftype === "manual" ? 0.7 : hgt / w;
      figs.push(
        new D.Paragraph({ children: [new D.PageBreak()] }),
        new D.Paragraph({
          children: [
            new D.ImageRun({
              type: png.includes("image/jpeg") ? "jpg" : "png",
              data: bytes,
              transformation: { width: maxW, height: Math.round(maxW * ratio) }
            })
          ]
        }),
        new D.Paragraph({
          spacing: { before: 120 },
          children: [
            new D.TextRun({ text: T(`Figure ${nf}. `, `Figure ${nf}. `), font, size: 20, bold: true }),
            new D.TextRun({ text: `${cleanTitle(it.title)}. ${it.caption || ""} ${notes}`, font, size: 20 })
          ]
        })
      );
    }
  }
  if (tabs.length) ch.push(h(T("Tableaux", "Tables")), ...tabs);
  if (figs.length) ch.push(h(T("Figures", "Figures")), ...figs);
  download(slug(projName()) + "_resultats_definitifs.docx", await docxBlob(ch));
  if (P.fiche) {
    ficheMark("export_auto");
    ficheEvent(T("Manuscrit Word exporté", "Word manuscript exported"));
  }
}

/** Annexe exportable : définitions des variables dérivées (renvoyée par le texte Méthodes quand les formules sont longues). */
function calcAnnexRows() {
  return (P.calcs || []).map(c => ({
    Variable: c.name,
    Type: c.kind === "score" ? T("score", "score") : T("formule", "formula"),
    Definition: c.kind === "score" ? (CALC.SCORES[c.score] || {}).ref || c.score : c.rule,
    Libelle: label(P.cible, c.name)
  }));
}
document.addEventListener("click", e => {
  if (e.target && e.target.id === "df-calcx") {
    const rows = calcAnnexRows();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Variables_derivees");
    download(slug(projName()) + "_variables_derivees.xlsx", wbBlob(wb));
  }
});
