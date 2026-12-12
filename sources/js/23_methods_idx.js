// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Index bilingue des termes de méthodologie et de statistique (analyseur de méthodes).
   Chaque entrée : k (clé), c (catégorie), t (expressions reconnues, anglais et français), n [nom FR, nom EN],
   d définition, u utilisation, i interprétation, v conditions de validité et pièges, s repères chiffrés — chacun [FR, EN] ;
   kb : fiche détaillée correspondante de la base des tests (TKB), si elle existe.
   Textes généralistes, à confronter au contexte de chaque étude.
   ===================================================================== */
const MCAT = {
  plan: ["Plan d'étude", "Study design"],
  biais: ["Biais et causalité", "Bias and causality"],
  tests: ["Tests statistiques", "Statistical tests"],
  modeles: ["Modèles de régression", "Regression models"],
  survie: ["Analyse de survie", "Survival analysis"],
  diag: ["Diagnostic et prédiction", "Diagnosis and prediction"],
  manq: ["Données manquantes", "Missing data"],
  mult: ["Multiplicité, effectif, estimation", "Multiplicity, sample size, estimation"],
  accord: ["Accord et mesure", "Agreement and measurement"],
  rapport: ["Rédaction et qualité", "Reporting and quality"]
};
const MIDX = [
  /* ---------- plan d'étude ---------- */
  {
    k: "rct",
    c: "plan",
    t: ["randomi[sz]ed controlled trial", "randomi[sz]ed trial", "\\bRCT\\b", "essai randomisé"],
    n: ["Essai contrôlé randomisé", "Randomised controlled trial"],
    d: [
      "Étude interventionnelle où le traitement est attribué par tirage au sort.",
      "Interventional study in which treatment is allocated at random."
    ],
    u: [
      "Évaluer l'efficacité d'une intervention avec le niveau de preuve le plus élevé.",
      "Assess the efficacy of an intervention with the highest level of evidence."
    ],
    i: [
      "Le tirage au sort équilibre en moyenne les facteurs connus et inconnus : une différence d'issue est attribuable au traitement.",
      "Randomisation balances known and unknown factors on average: an outcome difference is attributable to treatment."
    ],
    v: [
      "Exige l'assignation secrète, l'analyse en intention de traiter et peu de perdus de vue ; pas de test de comparaison à l'inclusion.",
      "Requires allocation concealment, intention-to-treat analysis and little loss to follow-up; no baseline significance tests."
    ],
    s: ["Recommandations CONSORT.", "CONSORT guideline."]
  },
  {
    k: "cohort",
    c: "plan",
    t: ["cohort study", "prospective cohort", "retrospective cohort", "\\bcohort\\b", "étude de cohorte"],
    n: ["Étude de cohorte", "Cohort study"],
    d: [
      "Suivi dans le temps de sujets exposés et non exposés pour comparer la survenue d'un évènement.",
      "Follow-up of exposed and unexposed subjects over time to compare event occurrence."
    ],
    u: [
      "Étudier l'association entre une exposition et une issue, estimer une incidence.",
      "Study exposure–outcome associations and estimate incidence."
    ],
    i: [
      "Donne un risque relatif ou un rapport de risques instantanés ; l'association n'est pas une preuve de causalité.",
      "Yields relative risks or hazard ratios; association is not proof of causation."
    ],
    v: [
      "Sensible à la confusion et aux perdus de vue : ajustement nécessaire.",
      "Prone to confounding and loss to follow-up: adjustment needed."
    ],
    s: ["Recommandations STROBE.", "STROBE guideline."]
  },
  {
    k: "casecontrol",
    c: "plan",
    t: ["case[- ]control", "cas[- ]témoins"],
    n: ["Étude cas-témoins", "Case-control study"],
    d: [
      "Comparaison de l'exposition passée entre des malades (cas) et des non-malades (témoins).",
      "Comparison of past exposure between patients with (cases) and without (controls) the disease."
    ],
    u: ["Maladies rares ou à long délai d'apparition.", "Rare diseases or long latency."],
    i: [
      "Estime un rapport de cotes, proche du risque relatif si la maladie est rare.",
      "Estimates an odds ratio, close to the relative risk when the disease is rare."
    ],
    v: [
      "Biais de sélection des témoins et de mémorisation ; appariement à prendre en compte dans l'analyse (régression conditionnelle).",
      "Control selection and recall bias; matching must be accounted for (conditional regression)."
    ],
    s: ["STROBE.", "STROBE."]
  },
  {
    k: "crosssec",
    c: "plan",
    t: ["cross[- ]sectional", "étude transversale"],
    n: ["Étude transversale", "Cross-sectional study"],
    d: ["Mesure de l'exposition et de l'issue au même moment.", "Exposure and outcome measured at the same time."],
    u: ["Estimer une prévalence.", "Estimate prevalence."],
    i: ["Ne permet pas d'établir l'ordre temporel.", "Cannot establish temporal order."],
    v: ["Biais de survie et de prévalence.", "Survival and prevalence biases."],
    s: ["STROBE.", "STROBE."]
  },
  {
    k: "itt",
    c: "plan",
    t: ["intention[- ]to[- ]treat", "\\bITT\\b", "intention de traiter"],
    n: ["Intention de traiter", "Intention-to-treat"],
    d: [
      "Analyse de tous les patients randomisés dans leur bras d'attribution, quel que soit le traitement reçu.",
      "All randomised patients analysed in their allocated arm, whatever treatment was received."
    ],
    u: ["Analyse principale d'un essai de supériorité.", "Primary analysis of a superiority trial."],
    i: [
      "Préserve le bénéfice du tirage au sort ; estime l'effet de la stratégie proposée.",
      "Preserves randomisation; estimates the effect of the assigned strategy."
    ],
    v: [
      "Les données manquantes de l'issue doivent être gérées (imputation, analyses de sensibilité).",
      "Missing outcomes must be handled (imputation, sensitivity analyses)."
    ],
    s: ["En non-infériorité, présenter aussi le per protocole.", "In non-inferiority trials also report per-protocol."]
  },
  {
    k: "pp",
    c: "plan",
    t: ["per[- ]protocol", "per protocole"],
    n: ["Analyse per protocole", "Per-protocol analysis"],
    d: [
      "Analyse limitée aux patients ayant reçu le traitement prévu.",
      "Analysis restricted to patients who received the planned treatment."
    ],
    u: ["Analyse complémentaire, notamment en non-infériorité.", "Supportive analysis, notably for non-inferiority."],
    i: [
      "Estime l'effet chez les observants, au prix d'un biais de sélection possible.",
      "Estimates the effect in adherers, at the risk of selection bias."
    ],
    v: ["Perd le bénéfice du tirage au sort.", "Loses the benefit of randomisation."],
    s: ["À rapporter avec l'intention de traiter.", "Report alongside ITT."]
  },
  {
    k: "noninf",
    c: "plan",
    t: ["non[- ]inferiority", "non[- ]infériorité", "equivalence", "équivalence"],
    n: ["Non-infériorité, équivalence", "Non-inferiority, equivalence"],
    kb: "power",
    d: [
      "Hypothèse selon laquelle un traitement n'est pas moins bon qu'un autre au-delà d'une marge fixée a priori.",
      "Hypothesis that a treatment is not worse than another beyond a pre-specified margin."
    ],
    u: ["Traitement plus simple, moins toxique ou moins cher.", "Simpler, safer or cheaper treatment."],
    i: [
      "Conclure si la borne de l'IC de la différence ne franchit pas la marge.",
      "Conclude if the confidence bound does not cross the margin."
    ],
    v: [
      "La marge doit être justifiée cliniquement ; ITT et per protocole doivent concorder.",
      "The margin must be clinically justified; ITT and per-protocol should agree."
    ],
    s: ["IC bilatéral à 95 % ou unilatéral à 97,5 %.", "Two-sided 95% or one-sided 97.5% CI."]
  },
  {
    k: "blinding",
    c: "plan",
    t: ["double[- ]blind", "single[- ]blind", "blinded", "open[- ]label", "en aveugle", "ouvert"],
    n: ["Aveugle (insu)", "Blinding"],
    d: [
      "Méconnaissance du traitement attribué par les patients, soignants ou évaluateurs.",
      "Patients, caregivers or assessors unaware of the allocated treatment."
    ],
    u: ["Limiter les biais de performance et d'évaluation.", "Limit performance and detection bias."],
    i: [
      "Un essai ouvert est plus exposé aux biais pour les critères subjectifs.",
      "Open-label trials are more biased for subjective outcomes."
    ],
    v: [
      "Préférer un évaluateur en aveugle quand le double aveugle est impossible.",
      "Use blinded outcome assessment when double-blind is impossible."
    ],
    s: ["—", "—"]
  },
  {
    k: "stratrand",
    c: "plan",
    t: ["stratified randomi[sz]ation", "block randomi[sz]ation", "permuted blocks", "minimi[sz]ation", "randomisation stratifiée"],
    n: ["Randomisation stratifiée, par blocs", "Stratified or block randomisation"],
    d: [
      "Tirage au sort équilibré par strates (centre, gravité) ou par blocs.",
      "Randomisation balanced within strata (centre, severity) or blocks."
    ],
    u: ["Garantir l'équilibre de facteurs pronostiques majeurs.", "Ensure balance of major prognostic factors."],
    i: [
      "Les facteurs de stratification doivent être pris en compte dans l'analyse.",
      "Stratification factors should be adjusted for in the analysis."
    ],
    v: ["Trop de strates déséquilibrent les petits effectifs.", "Too many strata defeat the purpose in small trials."],
    s: ["—", "—"]
  },
  /* ---------- biais et causalité ---------- */
  {
    k: "confounding",
    c: "biais",
    t: ["confounding", "confounders?", "confusion", "facteurs? de confusion"],
    n: ["Facteur de confusion", "Confounding"],
    d: [
      "Facteur lié à la fois à l'exposition et à l'issue, qui fausse leur association.",
      "A factor associated with both exposure and outcome that distorts their association."
    ],
    u: [
      "Choisir les variables d'ajustement, idéalement à partir d'un graphe causal.",
      "Select adjustment variables, ideally from a causal diagram."
    ],
    i: [
      "L'ajustement ne corrige que les facteurs mesurés ; la confusion résiduelle persiste.",
      "Adjustment only handles measured factors; residual confounding remains."
    ],
    v: ["Ne pas ajuster sur un médiateur ni sur un collisionneur.", "Do not adjust for mediators or colliders."],
    s: ["Évaluer la robustesse (E-value).", "Assess robustness (E-value)."]
  },
  {
    k: "dag",
    c: "biais",
    t: ["directed acyclic graph", "\\bDAGs?\\b", "causal diagram", "graphe causal"],
    n: ["Graphe causal (DAG)", "Directed acyclic graph"],
    d: ["Schéma des relations causales supposées entre variables.", "Diagram of assumed causal relations between variables."],
    u: ["Identifier le jeu minimal d'ajustement.", "Identify the minimal adjustment set."],
    i: ["Rend explicites les hypothèses de l'analyse.", "Makes analytical assumptions explicit."],
    v: ["Repose sur des connaissances externes, non vérifiables par les données.", "Relies on external knowledge, not testable from data."],
    s: ["Outil : DAGitty.", "Tool: DAGitty."]
  },
  {
    k: "ps",
    c: "biais",
    t: ["propensity scores?", "score de propension"],
    n: ["Score de propension", "Propensity score"],
    kb: "ps_match",
    d: [
      "Probabilité de recevoir l'exposition compte tenu des caractéristiques mesurées, estimée en général par régression logistique.",
      "Probability of receiving the exposure given measured characteristics, usually from logistic regression."
    ],
    u: [
      "Comparer exposés et non exposés en étude observationnelle par appariement, pondération, stratification ou ajustement.",
      "Compare exposed and unexposed in observational studies by matching, weighting, stratification or adjustment."
    ],
    i: [
      "Équilibre les facteurs mesurés seulement ; l'effet estimé dépend de la méthode (ATE, ATT, ATO).",
      "Balances measured factors only; the estimand depends on the method (ATE, ATT, ATO)."
    ],
    v: [
      "Vérifier le recouvrement des scores et l'équilibre (DMS < 0,1) ; ne pas juger le modèle sur son AUC.",
      "Check overlap and balance (SMD < 0.1); do not judge the model by its AUC."
    ],
    s: ["DMS < 0,1 ; caliper 0,2 écart-type du logit.", "SMD < 0.1; caliper 0.2 SD of the logit."]
  },
  {
    k: "iptw",
    c: "biais",
    t: ["inverse probability (of treatment )?weighting", "\\bIPTW\\b", "\\bIPW\\b", "stabili[sz]ed weights", "pondération inverse"],
    n: ["Pondération inverse (IPTW)", "Inverse probability weighting"],
    kb: "ps_iptw",
    d: [
      "Pondération de chaque patient par l'inverse de sa probabilité de recevoir l'exposition observée.",
      "Each patient weighted by the inverse probability of the exposure actually received."
    ],
    u: [
      "Estimer l'effet moyen dans la population (ATE) ou chez les exposés (ATT).",
      "Estimate the average effect in the population (ATE) or in the exposed (ATT)."
    ],
    i: [
      "Crée une pseudo-population où l'exposition est indépendante des facteurs mesurés.",
      "Creates a pseudo-population where exposure is independent of measured factors."
    ],
    v: [
      "Sensible aux poids extrêmes : stabiliser, tronquer, vérifier l'effectif efficace ; IC robustes.",
      "Sensitive to extreme weights: stabilise, truncate, check effective sample size; robust CIs."
    ],
    s: ["Poids moyen proche de 1 ; troncature aux percentiles 1 et 99.", "Mean weight close to 1; truncation at 1st/99th percentiles."]
  },
  {
    k: "overlapw",
    c: "biais",
    t: ["overlap weight", "matching weights", "\\bATO\\b", "poids de recouvrement"],
    n: ["Poids de recouvrement (ATO)", "Overlap weights"],
    d: [
      "Poids égaux à 1 − score chez les exposés et au score chez les non exposés.",
      "Weights of 1 − PS for the exposed and PS for the unexposed."
    ],
    u: [
      "Estimer l'effet dans la population où les deux traitements sont plausibles.",
      "Estimate the effect in the population where both treatments are plausible."
    ],
    i: [
      "Équilibre exact des moyennes des covariables du modèle ; pas de poids extrêmes.",
      "Exact mean balance of model covariates; no extreme weights."
    ],
    v: ["La population cible doit être décrite.", "The target population must be described."],
    s: ["—", "—"]
  },
  {
    k: "aipw",
    c: "biais",
    t: ["doubly robust", "augmented inverse", "\\bAIPW\\b", "doublement robuste"],
    n: ["Estimateur doublement robuste", "Doubly robust estimator"],
    d: [
      "Combine un modèle de l'exposition (score de propension) et un modèle de l'issue.",
      "Combines an exposure model (propensity score) and an outcome model."
    ],
    u: [
      "Estimer l'effet moyen avec une protection contre l'erreur de l'un des deux modèles.",
      "Estimate the average effect with protection against misspecification of one model."
    ],
    i: ["Cohérent si au moins un des deux modèles est correct.", "Consistent if at least one model is correct."],
    v: ["Instable si des scores sont proches de 0 ou 1.", "Unstable with propensity scores near 0 or 1."],
    s: ["—", "—"]
  },
  {
    k: "evalue",
    c: "biais",
    t: ["E-values?", "unmeasured confounding", "confusion non mesurée"],
    n: ["E-value", "E-value"],
    d: [
      "Force minimale d'association qu'un facteur non mesuré devrait avoir avec l'exposition et l'issue pour annuler l'effet observé.",
      "Minimum strength of association an unmeasured confounder would need with exposure and outcome to explain away the effect."
    ],
    u: ["Analyse de sensibilité en étude observationnelle.", "Sensitivity analysis in observational studies."],
    i: ["Plus elle est élevée, plus le résultat est robuste.", "The larger, the more robust."],
    v: ["Ne prouve pas l'absence de confusion.", "Does not prove absence of confounding."],
    s: ["E-value = RR + √(RR × (RR − 1)).", "E = RR + sqrt(RR × (RR − 1))."]
  },
  {
    k: "immortal",
    c: "biais",
    t: ["immortal time", "temps immortel"],
    n: ["Biais de temps immortel", "Immortal time bias"],
    d: [
      "Période pendant laquelle l'issue ne peut pas survenir dans un groupe, à cause de sa définition.",
      "Period during which the outcome cannot occur in one group because of how it is defined."
    ],
    u: ["À rechercher dès que l'exposition commence après l'inclusion.", "Look for it whenever exposure starts after cohort entry."],
    i: ["Favorise faussement le groupe exposé.", "Spuriously favours the exposed group."],
    v: ["Corriger par exposition dépendante du temps ou analyse à point de repère.", "Use time-varying exposure or landmark analysis."],
    s: ["—", "—"]
  },
  {
    k: "interaction",
    c: "biais",
    t: ["interaction terms?", "effect modification", "effect modifier", "interaction"],
    n: ["Interaction, modification d'effet", "Interaction, effect modification"],
    kb: "subgroup",
    d: ["L'effet de l'exposition varie selon une autre variable.", "The exposure effect varies with another variable."],
    u: ["Tester l'hétérogénéité de l'effet entre sous-groupes.", "Test effect heterogeneity across subgroups."],
    i: [
      "Seul le test d'interaction permet de conclure à une différence entre sous-groupes.",
      "Only the interaction test supports a difference between subgroups."
    ],
    v: ["Faible puissance ; sous-groupes à prévoir a priori.", "Low power; subgroups must be pre-specified."],
    s: ["—", "—"]
  },
  {
    k: "mediation",
    c: "biais",
    t: ["mediation analysis", "mediator", "médiation", "médiateur"],
    n: ["Analyse de médiation", "Mediation analysis"],
    d: [
      "Décomposition d'un effet en effet direct et effet passant par un médiateur.",
      "Decomposition of an effect into direct and mediated parts."
    ],
    u: ["Comprendre les mécanismes.", "Understand mechanisms."],
    i: ["Effets direct et indirect, proportion médiée.", "Direct and indirect effects, proportion mediated."],
    v: ["Exige l'absence de confusion entre médiateur et issue.", "Requires no mediator–outcome confounding."],
    s: ["—", "—"]
  },
  /* ---------- tests ---------- */
  {
    k: "ttest",
    c: "tests",
    t: ["student'?s t[- ]test", "\\bt[- ]tests?\\b", "test t de student"],
    n: ["Test t de Student", "Student's t-test"],
    kb: "student",
    d: ["Compare les moyennes de deux groupes indépendants.", "Compares means of two independent groups."],
    u: ["Variable quantitative à distribution normale.", "Normally distributed quantitative variable."],
    i: ["p < α : moyennes différentes ; rapporter la différence et son IC.", "p < α: different means; report the difference and its CI."],
    v: ["Normalité dans chaque groupe et variances égales (sinon Welch).", "Normality in each group and equal variances (else Welch)."],
    s: ["d de Cohen : 0,2 / 0,5 / 0,8.", "Cohen's d: 0.2 / 0.5 / 0.8."]
  },
  {
    k: "welch",
    c: "tests",
    t: ["welch'?s", "welch"],
    n: ["Test de Welch", "Welch's test"],
    kb: "welch",
    d: [
      "Variante du test t (ou de l'ANOVA) sans hypothèse d'égalité des variances.",
      "t-test (or ANOVA) variant without equal-variance assumption."
    ],
    u: ["Variances inégales ou effectifs déséquilibrés.", "Unequal variances or unbalanced groups."],
    i: ["Comme le test t.", "As the t-test."],
    v: ["Normalité requise.", "Normality required."],
    s: ["—", "—"]
  },
  {
    k: "mwu",
    c: "tests",
    t: ["mann[- ]whitney", "wilcoxon rank[- ]sum", "\\bU[- ]test", "test de mann"],
    n: ["Test de Mann-Whitney", "Mann–Whitney U test"],
    kb: "mwu",
    d: [
      "Test non paramétrique comparant les distributions de deux groupes indépendants.",
      "Non-parametric test comparing two independent distributions."
    ],
    u: ["Variable ordinale ou quantitative non normale.", "Ordinal or non-normal quantitative variable."],
    i: [
      "Différence de position ; rapporter médianes [IQR] et corrélation bisériale de rang.",
      "Shift in location; report medians [IQR] and rank-biserial correlation."
    ],
    v: [
      "Observations indépendantes ; formes de distribution comparables pour parler de médianes.",
      "Independent observations; similar shapes to compare medians."
    ],
    s: ["r_rb : 0,1 / 0,3 / 0,5.", "r_rb: 0.1 / 0.3 / 0.5."]
  },
  {
    k: "wilcoxon_sr",
    c: "tests",
    t: ["wilcoxon signed[- ]rank", "signed[- ]rank", "test des rangs signés"],
    n: ["Test des rangs signés de Wilcoxon", "Wilcoxon signed-rank test"],
    kb: "wilcoxon",
    d: ["Comparaison de deux mesures appariées sans hypothèse de normalité.", "Comparison of paired measurements without normality."],
    u: ["Avant / après chez les mêmes patients.", "Before/after in the same patients."],
    i: ["Décalage médian des différences.", "Median shift of differences."],
    v: ["Différences symétriques.", "Symmetric differences."],
    s: ["—", "—"]
  },
  {
    k: "paired_t",
    c: "tests",
    t: ["paired t[- ]test", "test t apparié"],
    n: ["Test t apparié", "Paired t-test"],
    kb: "paired_t",
    d: ["Compare la moyenne des différences entre deux mesures appariées à zéro.", "Tests whether the mean paired difference is zero."],
    u: ["Mesures répétées sur les mêmes sujets.", "Repeated measures on the same subjects."],
    i: ["Différence moyenne et IC.", "Mean difference and CI."],
    v: ["Différences à distribution normale.", "Normally distributed differences."],
    s: ["—", "—"]
  },
  {
    k: "anova",
    c: "tests",
    t: ["\\banova\\b", "analysis of variance", "analyse de variance"],
    n: ["Analyse de variance (ANOVA)", "Analysis of variance"],
    kb: "anova",
    d: ["Compare les moyennes de trois groupes ou plus.", "Compares means of three or more groups."],
    u: ["Variable quantitative normale, plusieurs groupes.", "Normal quantitative variable, several groups."],
    i: [
      "Un p significatif indique qu'au moins une moyenne diffère : tests post hoc ensuite.",
      "A significant p means at least one mean differs: post hoc tests follow."
    ],
    v: ["Normalité, homogénéité des variances (sinon Welch).", "Normality, equal variances (else Welch)."],
    s: ["η² : 0,01 / 0,06 / 0,14.", "η²: 0.01 / 0.06 / 0.14."]
  },
  {
    k: "kruskal",
    c: "tests",
    t: ["kruskal[- ]wallis"],
    n: ["Test de Kruskal-Wallis", "Kruskal–Wallis test"],
    kb: "kruskal",
    d: ["Équivalent non paramétrique de l'ANOVA.", "Non-parametric equivalent of ANOVA."],
    u: ["Plusieurs groupes, variable non normale ou ordinale.", "Several groups, non-normal or ordinal variable."],
    i: ["Suivi d'un test de Dunn pour localiser les différences.", "Followed by Dunn's test to locate differences."],
    v: ["Observations indépendantes.", "Independent observations."],
    s: ["ε² : 0,01 / 0,06 / 0,14.", "ε²: 0.01 / 0.06 / 0.14."]
  },
  {
    k: "rmanova",
    c: "tests",
    t: ["repeated[- ]measures anova", "friedman", "anova à mesures répétées"],
    n: ["ANOVA à mesures répétées, Friedman", "Repeated-measures ANOVA, Friedman"],
    kb: "rm_anova",
    d: ["Comparaison de plusieurs mesures chez les mêmes sujets.", "Comparison of several measurements in the same subjects."],
    u: ["Suivi au cours du temps sans données manquantes.", "Follow-up without missing data."],
    i: ["Effet du temps ; préférer un modèle mixte en cas de données manquantes.", "Time effect; prefer mixed models with missing data."],
    v: ["Sphéricité (correction de Greenhouse-Geisser).", "Sphericity (Greenhouse–Geisser correction)."],
    s: ["—", "—"]
  },
  {
    k: "chi2",
    c: "tests",
    t: ["chi[- ]squared?", "χ2", "χ²", "pearson'?s chi", "khi[- ]deux", "chi[- ]2"],
    n: ["Test du chi-2", "Chi-square test"],
    kb: "chi2",
    d: ["Compare des proportions entre groupes (tableau de contingence).", "Compares proportions between groups (contingency table)."],
    u: ["Variables qualitatives, effectifs suffisants.", "Categorical variables, adequate counts."],
    i: [
      "Association entre les deux variables ; rapporter les proportions et le V de Cramér.",
      "Association; report proportions and Cramér's V."
    ],
    v: ["Effectifs attendus ≥ 5 (sinon Fisher).", "Expected counts ≥ 5 (else Fisher)."],
    s: ["V : 0,1 / 0,3 / 0,5.", "V: 0.1 / 0.3 / 0.5."]
  },
  {
    k: "fisher",
    c: "tests",
    t: ["fisher'?s exact", "fisher exact", "test exact de fisher"],
    n: ["Test exact de Fisher", "Fisher's exact test"],
    kb: "fisher",
    d: ["Test exact de comparaison de proportions.", "Exact test comparing proportions."],
    u: ["Petits effectifs.", "Small counts."],
    i: ["Comme le chi-2.", "As chi-square."],
    v: ["Marges fixées ; conservateur.", "Fixed margins; conservative."],
    s: ["—", "—"]
  },
  {
    k: "mcnemar",
    c: "tests",
    t: ["mcnemar"],
    n: ["Test de McNemar", "McNemar's test"],
    kb: "mcnemar",
    d: ["Comparaison de deux proportions appariées.", "Comparison of two paired proportions."],
    u: ["Même patients, deux évaluations binaires.", "Same patients, two binary assessments."],
    i: ["Repose sur les paires discordantes.", "Based on discordant pairs."],
    v: ["Paires discordantes suffisantes.", "Enough discordant pairs."],
    s: ["—", "—"]
  },
  {
    k: "corr",
    c: "tests",
    t: ["pearson'?s correlation", "spearman", "correlation coefficient", "coefficient de corrélation"],
    n: ["Corrélation (Pearson, Spearman)", "Correlation (Pearson, Spearman)"],
    kb: "spearman",
    d: [
      "Mesure l'intensité d'une liaison entre deux variables quantitatives.",
      "Strength of association between two quantitative variables."
    ],
    u: ["Pearson : liaison linéaire ; Spearman : monotone, robuste.", "Pearson: linear; Spearman: monotonic, robust."],
    i: ["r entre −1 et 1 ; ne mesure pas l'accord.", "r between −1 and 1; not a measure of agreement."],
    v: ["Pearson sensible aux valeurs extrêmes.", "Pearson sensitive to outliers."],
    s: ["0,1 / 0,3 / 0,5.", "0.1 / 0.3 / 0.5."]
  },
  {
    k: "normality",
    c: "tests",
    t: ["shapiro[- ]wilk", "kolmogorov[- ]smirnov", "normality", "normalité"],
    n: ["Test de normalité", "Normality test"],
    kb: "shapiro",
    d: ["Teste l'écart d'une distribution à la loi normale.", "Tests departure from normality."],
    u: ["Choisir entre test paramétrique et non paramétrique.", "Choose between parametric and non-parametric tests."],
    i: [
      "Avec de grands effectifs, rejette pour de petits écarts : regarder l'histogramme.",
      "Rejects small departures in large samples: inspect the histogram."
    ],
    v: ["Peu puissant en petit effectif.", "Low power in small samples."],
    s: ["p ≥ 0,05 : normalité non rejetée.", "p ≥ 0.05: normality not rejected."]
  },
  /* ---------- modèles ---------- */
  {
    k: "logistic",
    c: "modeles",
    t: ["logistic regression", "logit model", "régression logistique"],
    n: ["Régression logistique", "Logistic regression"],
    kb: "logit",
    d: ["Modèle d'une issue binaire en fonction de plusieurs variables.", "Model of a binary outcome on several predictors."],
    u: ["Estimer des rapports de cotes ajustés.", "Estimate adjusted odds ratios."],
    i: [
      "OR > 1 : cote de l'évènement augmentée ; l'OR surestime le RR si l'évènement est fréquent.",
      "OR > 1: increased odds; overstates RR for common outcomes."
    ],
    v: [
      "Au moins 10 évènements par paramètre ; linéarité du logit pour les variables continues ; pas de séparation.",
      "At least 10 events per parameter; linear logit for continuous variables; no separation."
    ],
    s: ["Hosmer-Lemeshow p > 0,05 ; AUC.", "Hosmer–Lemeshow p > 0.05; AUC."]
  },
  {
    k: "linear",
    c: "modeles",
    t: ["linear regression", "multiple regression", "ordinary least squares", "\\bOLS\\b", "régression linéaire"],
    n: ["Régression linéaire", "Linear regression"],
    kb: "reg_linear",
    d: ["Modèle d'une issue quantitative.", "Model of a continuous outcome."],
    u: ["Estimer des différences moyennes ajustées.", "Estimate adjusted mean differences."],
    i: ["Coefficient : variation moyenne de l'issue par unité.", "Coefficient: mean change per unit."],
    v: [
      "Linéarité, résidus normaux et homoscédastiques, indépendance, pas de colinéarité forte.",
      "Linearity, normal homoscedastic residuals, independence, no strong collinearity."
    ],
    s: ["VIF < 5 ; distance de Cook < 1.", "VIF < 5; Cook's distance < 1."]
  },
  {
    k: "poisson",
    c: "modeles",
    t: ["poisson regression", "negative binomial", "count model", "régression de poisson", "binomiale négative"],
    n: ["Régression de Poisson, binomiale négative", "Poisson, negative binomial regression"],
    kb: "reg_poisson",
    d: ["Modèles de comptages ou de taux.", "Models for counts or rates."],
    u: ["Nombre d'évènements, taux d'incidence (offset).", "Event counts, incidence rates (offset)."],
    i: ["Rapport de taux d'incidence (IRR).", "Incidence rate ratio."],
    v: ["Surdispersion : binomiale négative ou erreurs robustes.", "Overdispersion: negative binomial or robust errors."],
    s: ["Dispersion ≈ 1.", "Dispersion ≈ 1."]
  },
  {
    k: "mixed",
    c: "modeles",
    t: [
      "mixed[- ]effects?",
      "mixed models?",
      "random intercepts?",
      "random effects?",
      "multilevel",
      "hierarchical model",
      "modèle mixte",
      "effet aléatoire"
    ],
    n: ["Modèle mixte", "Mixed-effects model"],
    kb: "lmm",
    d: [
      "Modèle incluant des effets aléatoires pour des données groupées ou répétées.",
      "Model with random effects for clustered or repeated data."
    ],
    u: ["Mesures répétées, patients dans des centres.", "Repeated measures, patients within centres."],
    i: ["Effets fixes interprétés conditionnellement aux effets aléatoires ; ICC.", "Fixed effects conditional on random effects; ICC."],
    v: [
      "Convergence, normalité des effets aléatoires, nombre suffisant de groupes.",
      "Convergence, normal random effects, enough clusters."
    ],
    s: ["≥ 5 à 10 groupes pour un effet aléatoire.", "≥ 5–10 clusters for a random effect."]
  },
  {
    k: "gee",
    c: "modeles",
    t: ["generali[sz]ed estimating equations?", "\\bGEE\\b", "équations d'estimation généralisées"],
    n: ["Équations d'estimation généralisées (GEE)", "Generalized estimating equations"],
    kb: "mx_gee",
    d: ["Modèle marginal pour données corrélées avec erreurs robustes.", "Marginal model for correlated data with robust errors."],
    u: ["Effet moyen de population sur données répétées.", "Population-averaged effects on repeated data."],
    i: ["Coefficients marginaux.", "Marginal coefficients."],
    v: ["Données manquantes supposées MCAR ; assez de groupes.", "Missing data assumed MCAR; enough clusters."],
    s: ["≥ 40 groupes pour des erreurs robustes fiables.", "≥ 40 clusters for reliable robust errors."]
  },
  {
    k: "splines",
    c: "modeles",
    t: ["restricted cubic splines?", "splines?", "fractional polynomials?"],
    n: ["Splines, polynômes fractionnaires", "Splines, fractional polynomials"],
    d: ["Modélisation souple d'une relation non linéaire.", "Flexible modelling of non-linear relations."],
    u: ["Éviter de découper une variable continue en classes.", "Avoid categorising continuous variables."],
    i: ["Représenter la courbe de l'effet.", "Plot the effect curve."],
    v: ["Choix du nombre de nœuds (3 à 5).", "Choice of knots (3–5)."],
    s: ["—", "—"]
  },
  {
    k: "lasso",
    c: "modeles",
    t: ["\\blasso\\b", "elastic net", "ridge regression", "penali[sz]ed regression", "régression pénalisée"],
    n: ["Régression pénalisée (LASSO, ridge)", "Penalised regression"],
    kb: "sel_lasso",
    d: ["Régression avec pénalité sur la taille des coefficients.", "Regression with a penalty on coefficient size."],
    u: ["Sélection de variables, prédiction avec beaucoup de prédicteurs.", "Variable selection, prediction with many predictors."],
    i: ["Coefficients rétrécis, non destinés à l'inférence classique.", "Shrunk coefficients, not for classical inference."],
    v: ["λ choisi par validation croisée ; variables standardisées.", "λ chosen by cross-validation; standardised variables."],
    s: ["λ min ou λ 1-SE.", "λ min or λ 1-SE."]
  },
  {
    k: "stepwise",
    c: "modeles",
    t: ["stepwise", "backward elimination", "forward selection", "pas à pas"],
    n: ["Sélection pas à pas", "Stepwise selection"],
    kb: "sel_step",
    d: ["Ajout ou retrait successif de variables selon un critère.", "Sequential addition or removal of variables."],
    u: ["Exploration ; déconseillée pour l'inférence.", "Exploration; discouraged for inference."],
    i: ["Surestime les effets et sous-estime les p.", "Overestimates effects and underestimates p."],
    v: ["Préférer un choix a priori ou une pénalisation.", "Prefer a priori selection or penalisation."],
    s: ["—", "—"]
  },
  {
    k: "rf",
    c: "modeles",
    t: ["random forests?", "gradient boosting", "xgboost", "machine learning", "forêt aléatoire", "apprentissage automatique"],
    n: ["Forêts aléatoires, boosting", "Random forests, boosting"],
    kb: "pred_rf",
    d: ["Méthodes d'apprentissage fondées sur des ensembles d'arbres.", "Ensemble tree-based learning methods."],
    u: ["Prédiction avec interactions et non-linéarités.", "Prediction with interactions and non-linearity."],
    i: ["Importance des variables, valeurs SHAP ; pas d'OR.", "Variable importance, SHAP values; no ORs."],
    v: ["Validation externe ou croisée indispensable ; calibration.", "External or cross-validation required; calibration."],
    s: ["—", "—"]
  },
  /* ---------- survie ---------- */
  {
    k: "km",
    c: "survie",
    t: ["kaplan[- ]meier"],
    n: ["Kaplan-Meier", "Kaplan–Meier"],
    kb: "km",
    d: ["Estimation de la courbe de survie en présence de censure.", "Survival curve estimation with censoring."],
    u: ["Décrire la survie, médiane de survie.", "Describe survival, median survival."],
    i: ["Probabilité de rester sans évènement au cours du temps.", "Probability of remaining event-free over time."],
    v: ["Censure non informative.", "Non-informative censoring."],
    s: ["Nombre de sujets à risque sous la courbe.", "Numbers at risk below the curve."]
  },
  {
    k: "logrank",
    c: "survie",
    t: ["log[- ]rank"],
    n: ["Test du log-rank", "Log-rank test"],
    kb: "logrank",
    d: ["Comparaison de courbes de survie.", "Comparison of survival curves."],
    u: ["Deux groupes ou plus.", "Two or more groups."],
    i: ["p significatif : courbes différentes.", "Significant p: different curves."],
    v: ["Peu puissant si les courbes se croisent.", "Low power when curves cross."],
    s: ["—", "—"]
  },
  {
    k: "cox",
    c: "survie",
    t: ["cox proportional hazards?", "cox regression", "cox model", "\\bcox\\b", "modèle de cox"],
    n: ["Modèle de Cox", "Cox model"],
    kb: "cox",
    d: ["Modèle des délais jusqu'à évènement donnant des rapports de risques instantanés.", "Time-to-event model yielding hazard ratios."],
    u: ["Effet ajusté d'une exposition sur la survie.", "Adjusted effect on survival."],
    i: ["HR > 1 : risque instantané augmenté.", "HR > 1: increased hazard."],
    v: [
      "Proportionnalité des risques (résidus de Schoenfeld), 10 évènements par paramètre.",
      "Proportional hazards (Schoenfeld residuals), 10 events per parameter."
    ],
    s: ["Test de Schoenfeld p > 0,05.", "Schoenfeld p > 0.05."]
  },
  {
    k: "hr",
    c: "survie",
    t: ["hazard ratios?", "\\bHRs?\\b", "rapport de risques instantanés"],
    n: ["Hazard ratio", "Hazard ratio"],
    kb: "cox",
    d: ["Rapport des risques instantanés de deux groupes.", "Ratio of instantaneous event rates."],
    u: ["Mesure d'effet en survie.", "Effect measure in survival analysis."],
    i: ["Constant dans le temps si les risques sont proportionnels.", "Constant over time under proportional hazards."],
    v: ["N'est pas un risque relatif cumulé.", "Not a cumulative relative risk."],
    s: ["—", "—"]
  },
  {
    k: "competing",
    c: "survie",
    t: ["competing risks?", "fine[- ]gray", "subdistribution", "cumulative incidence", "risques concurrents", "incidence cumulée"],
    n: ["Risques concurrents (Fine-Gray)", "Competing risks"],
    d: ["Évènement qui empêche la survenue de l'évènement d'intérêt (décès).", "An event precluding the event of interest (death)."],
    u: ["Incidence cumulée d'un évènement en présence de décès.", "Cumulative incidence in the presence of death."],
    i: ["Kaplan-Meier surestime alors l'incidence.", "Kaplan–Meier overestimates incidence."],
    v: [
      "Choisir entre risque cause-spécifique (étiologie) et Fine-Gray (prédiction).",
      "Choose cause-specific (aetiology) or Fine–Gray (prediction)."
    ],
    s: ["—", "—"]
  },
  {
    k: "rmst",
    c: "survie",
    t: ["restricted mean survival", "\\bRMST\\b", "landmark"],
    n: ["Survie moyenne restreinte, point de repère", "Restricted mean survival time, landmark"],
    d: [
      "Aire sous la courbe de survie jusqu'à un horizon, ou analyse à partir d'un instant donné.",
      "Area under the survival curve to a horizon, or analysis from a fixed time."
    ],
    u: ["Alternative au HR si les risques ne sont pas proportionnels.", "Alternative to HR under non-proportional hazards."],
    i: ["Différence de temps moyen sans évènement.", "Difference in mean event-free time."],
    v: ["Horizon fixé a priori.", "Pre-specified horizon."],
    s: ["—", "—"]
  },
  /* ---------- diagnostic et prédiction ---------- */
  {
    k: "roc",
    c: "diag",
    t: ["\\bROC\\b", "receiver operating", "area under the (ROC )?curve", "\\bAUC\\b", "\\bAUROC\\b", "c[- ]statistic", "c[- ]index"],
    n: ["Courbe ROC, AUC", "ROC curve, AUC"],
    kb: "roc",
    d: ["Performance de discrimination d'un marqueur ou d'un modèle.", "Discrimination of a marker or model."],
    u: ["Comparer des marqueurs, choisir un seuil.", "Compare markers, choose a threshold."],
    i: ["0,5 = hasard ; 1 = parfait.", "0.5 = chance; 1 = perfect."],
    v: ["Ne mesure pas la calibration ; comparer par DeLong.", "Does not measure calibration; compare with DeLong."],
    s: ["0,7 acceptable ; 0,8 bon ; 0,9 excellent.", "0.7 acceptable; 0.8 good; 0.9 excellent."]
  },
  {
    k: "sens",
    c: "diag",
    t: [
      "sensitivity and specificity",
      "\\bsensitivity\\b",
      "\\bspecificity\\b",
      "positive predictive value",
      "negative predictive value",
      "\\bPPV\\b",
      "\\bNPV\\b",
      "likelihood ratio",
      "youden",
      "sensibilité",
      "spécificité"
    ],
    n: ["Sensibilité, spécificité, valeurs prédictives", "Sensitivity, specificity, predictive values"],
    d: [
      "Proportions de malades détectés et de non-malades correctement exclus ; valeurs prédictives selon la prévalence.",
      "Proportions of diseased detected and non-diseased excluded; predictive values depend on prevalence."
    ],
    u: ["Évaluer un test diagnostique.", "Assess a diagnostic test."],
    i: ["Rapports de vraisemblance > 10 ou < 0,1 : très informatifs.", "Likelihood ratios > 10 or < 0.1: very informative."],
    v: ["Biais de vérification, référence imparfaite.", "Verification bias, imperfect reference."],
    s: ["Indice de Youden pour le seuil.", "Youden index for the threshold."]
  },
  {
    k: "calib",
    c: "diag",
    t: ["calibration", "hosmer[- ]lemeshow", "brier score", "calibration slope"],
    n: ["Calibration", "Calibration"],
    d: ["Accord entre risques prédits et observés.", "Agreement between predicted and observed risks."],
    u: ["Valider un modèle prédictif.", "Validate a prediction model."],
    i: ["Pente 1 et ordonnée 0 : calibration parfaite.", "Slope 1 and intercept 0: perfect calibration."],
    v: [
      "Hosmer-Lemeshow peu fiable en grand effectif : préférer la courbe.",
      "Hosmer–Lemeshow unreliable in large samples: use the curve."
    ],
    s: ["Pente 0,9 à 1,1.", "Slope 0.9–1.1."]
  },
  {
    k: "validation",
    c: "diag",
    t: ["cross[- ]validation", "bootstrap", "internal validation", "external validation", "optimism", "validation croisée"],
    n: ["Validation interne et externe", "Internal and external validation"],
    d: [
      "Estimation de la performance d'un modèle sur des données non utilisées pour le construire.",
      "Performance estimated on data not used to build the model."
    ],
    u: ["Corriger l'optimisme des performances apparentes.", "Correct the optimism of apparent performance."],
    i: ["Performance corrigée plus faible que l'apparente.", "Corrected performance lower than apparent."],
    v: ["La validation externe reste nécessaire avant usage clinique.", "External validation needed before clinical use."],
    s: ["TRIPOD.", "TRIPOD."]
  },
  {
    k: "dca",
    c: "diag",
    t: ["decision curve", "net benefit", "courbe de décision", "bénéfice net"],
    n: ["Courbe de décision", "Decision curve analysis"],
    kb: "pred_dca",
    d: ["Bénéfice net d'un modèle selon le seuil de décision.", "Net benefit of a model across decision thresholds."],
    u: ["Juger l'utilité clinique.", "Judge clinical usefulness."],
    i: ["Utile si au-dessus de « traiter tous » et « personne ».", "Useful if above treat-all and treat-none."],
    v: ["Seuils cliniquement plausibles.", "Clinically plausible thresholds."],
    s: ["—", "—"]
  },
  /* ---------- données manquantes ---------- */
  {
    k: "mi",
    c: "manq",
    t: ["multiple imputation", "\\bMICE\\b", "chained equations", "rubin'?s rules", "imputation multiple"],
    n: ["Imputation multiple", "Multiple imputation"],
    kb: "mi",
    d: [
      "Remplacement des valeurs manquantes par plusieurs valeurs plausibles, analyses combinées par les règles de Rubin.",
      "Missing values replaced by several plausible values, analyses pooled by Rubin's rules."
    ],
    u: ["Données manquantes MAR.", "Data missing at random."],
    i: ["IC intégrant l'incertitude liée aux manquants.", "CIs reflect missing-data uncertainty."],
    v: [
      "Inclure l'issue dans le modèle d'imputation ; nombre d'imputations au moins égal au pourcentage de manquants.",
      "Include the outcome in the imputation model; number of imputations at least the percentage of missing data."
    ],
    s: ["m = 20 à 50.", "m = 20–50."]
  },
  {
    k: "mar",
    c: "manq",
    t: [
      "missing at random",
      "missing completely at random",
      "missing not at random",
      "\\bMCAR\\b",
      "\\bMAR\\b",
      "\\bMNAR\\b",
      "little'?s test"
    ],
    n: ["Mécanismes MCAR, MAR, MNAR", "MCAR, MAR, MNAR"],
    kb: "little",
    d: ["Hypothèses sur la raison des données manquantes.", "Assumptions about why data are missing."],
    u: ["Choisir la méthode de gestion des manquants.", "Choose the missing-data method."],
    i: [
      "MCAR : cas complets non biaisés ; MAR : imputation ; MNAR : analyses de sensibilité.",
      "MCAR: complete cases unbiased; MAR: imputation; MNAR: sensitivity analyses."
    ],
    v: ["MNAR non testable.", "MNAR cannot be tested."],
    s: ["—", "—"]
  },
  {
    k: "cca",
    c: "manq",
    t: ["complete[- ]case", "listwise deletion", "last observation carried forward", "\\bLOCF\\b", "cas complets"],
    n: ["Cas complets, LOCF", "Complete case, LOCF"],
    d: [
      "Analyse limitée aux observations complètes, ou dernière valeur reportée.",
      "Analysis of complete records only, or last value carried forward."
    ],
    u: ["Peu de manquants, MCAR.", "Few missing values, MCAR."],
    i: ["Perte de puissance, biais si non MCAR ; LOCF déconseillé.", "Loss of power, bias if not MCAR; LOCF discouraged."],
    v: ["—", "—"],
    s: ["< 5 % de manquants.", "< 5% missing."]
  },
  /* ---------- multiplicité, effectif, estimation ---------- */
  {
    k: "mult",
    c: "mult",
    t: [
      "bonferroni",
      "\\bholm\\b",
      "benjamini[- ]hochberg",
      "false discovery rate",
      "\\bFDR\\b",
      "multiple comparisons?",
      "multiplicity",
      "comparaisons multiples"
    ],
    n: ["Comparaisons multiples", "Multiple comparisons"],
    kb: "padj",
    d: ["Correction du risque de faux positif quand on fait plusieurs tests.", "Control of false positives across several tests."],
    u: ["Plusieurs critères, groupes ou temps.", "Several endpoints, groups or time points."],
    i: [
      "Bonferroni et Holm contrôlent le risque global ; Benjamini-Hochberg le taux de fausses découvertes.",
      "Bonferroni/Holm control family-wise error; BH controls FDR."
    ],
    v: ["Prévoir a priori la stratégie.", "Pre-specify the strategy."],
    s: ["α / k (Bonferroni).", "α / k (Bonferroni)."]
  },
  {
    k: "power",
    c: "mult",
    t: ["sample size", "power calculation", "statistical power", "\\bpower\\b", "nombre de sujets", "puissance"],
    n: ["Nombre de sujets, puissance", "Sample size, power"],
    kb: "power",
    d: [
      "Effectif nécessaire pour détecter un effet donné avec une probabilité donnée.",
      "Sample size needed to detect an effect with a given probability."
    ],
    u: ["Planifier une étude.", "Plan a study."],
    i: ["Une étude non significative et peu puissante est non concluante.", "An underpowered non-significant study is inconclusive."],
    v: ["Repose sur l'effet attendu, la variabilité, α et la puissance.", "Depends on expected effect, variability, α and power."],
    s: ["Puissance 80 ou 90 % ; α 5 %.", "Power 80–90%; α 5%."]
  },
  {
    k: "ci",
    c: "mult",
    t: ["confidence intervals?", "\\b95% ?CI\\b", "intervalle de confiance"],
    n: ["Intervalle de confiance", "Confidence interval"],
    d: [
      "Ensemble de valeurs compatibles avec les données pour le paramètre estimé.",
      "Range of values compatible with the data for the estimate."
    ],
    u: ["Rapporter toute estimation d'effet.", "Report with every effect estimate."],
    i: [
      "Sa largeur reflète la précision ; ne pas l'interpréter comme une probabilité.",
      "Width reflects precision; not a probability statement."
    ],
    v: ["—", "—"],
    s: ["95 % habituellement.", "Usually 95%."]
  },
  {
    k: "pvalue",
    c: "mult",
    t: ["p[- ]values?", "two[- ]sided", "statistical significance", "significance level", "seuil de significativité", "bilatéral"],
    n: ["Valeur de p, significativité", "P value, significance"],
    d: [
      "Probabilité d'observer un résultat au moins aussi extrême si l'hypothèse nulle est vraie.",
      "Probability of a result at least as extreme under the null hypothesis."
    ],
    u: ["Tester une hypothèse prédéfinie.", "Test a pre-specified hypothesis."],
    i: ["Ne mesure ni la taille ni l'importance clinique de l'effet.", "Does not measure effect size or clinical importance."],
    v: ["Multiplicité, tests non prévus.", "Multiplicity, unplanned tests."],
    s: ["α = 0,05 bilatéral.", "α = 0.05 two-sided."]
  },
  {
    k: "effect",
    c: "mult",
    t: [
      "odds ratios?",
      "relative risks?",
      "risk ratios?",
      "risk difference",
      "number needed to treat",
      "\\bNNT\\b",
      "\\bORs?\\b",
      "\\bRRs?\\b",
      "rapport de cotes",
      "risque relatif"
    ],
    n: ["Mesures d'effet (OR, RR, DR, NNT)", "Effect measures (OR, RR, RD, NNT)"],
    kb: "or",
    d: [
      "Rapport de cotes, risque relatif, différence de risque, nombre de sujets à traiter.",
      "Odds ratio, relative risk, risk difference, number needed to treat."
    ],
    u: ["Quantifier une association ou un effet.", "Quantify an association or effect."],
    i: ["OR ≈ RR si l'évènement est rare ; NNT = 1 / DR.", "OR ≈ RR when rare; NNT = 1/RD."],
    v: ["Préciser le groupe de référence.", "State the reference group."],
    s: ["—", "—"]
  },
  {
    k: "smd",
    c: "mult",
    t: ["standardi[sz]ed mean difference", "\\bSMD\\b", "cohen'?s d", "effect size", "taille d'effet", "différence moyenne standardisée"],
    n: ["Taille d'effet, différence standardisée", "Effect size, standardised difference"],
    kb: "smd",
    d: ["Différence exprimée en écarts-types.", "Difference expressed in standard deviations."],
    u: ["Comparer l'ampleur d'effets, vérifier l'équilibre.", "Compare magnitudes, check balance."],
    i: ["0,2 petit ; 0,5 moyen ; 0,8 grand.", "0.2 small; 0.5 medium; 0.8 large."],
    v: ["—", "—"],
    s: ["Équilibre : DMS < 0,1.", "Balance: SMD < 0.1."]
  },
  /* ---------- accord ---------- */
  {
    k: "kappa",
    c: "accord",
    t: ["cohen'?s kappa", "\\bkappa\\b", "inter[- ]rater", "interobserver"],
    n: ["Kappa de Cohen", "Cohen's kappa"],
    kb: "kappa",
    d: ["Accord entre deux évaluateurs corrigé du hasard.", "Chance-corrected agreement between two raters."],
    u: ["Reproductibilité d'une évaluation qualitative.", "Reproducibility of categorical assessments."],
    i: ["0,6 à 0,8 bon ; > 0,8 excellent.", "0.6–0.8 good; > 0.8 excellent."],
    v: ["Dépend de la prévalence.", "Prevalence-dependent."],
    s: ["Landis et Koch.", "Landis and Koch."]
  },
  {
    k: "icc",
    c: "accord",
    t: ["intraclass correlation", "\\bICC\\b", "corrélation intraclasse"],
    n: ["Coefficient de corrélation intraclasse", "Intraclass correlation"],
    d: [
      "Part de variance due aux différences entre sujets (ou groupes).",
      "Share of variance due to between-subject (cluster) differences."
    ],
    u: ["Fiabilité de mesures quantitatives ; effet de grappe.", "Reliability; clustering."],
    i: ["> 0,75 bonne fiabilité.", "> 0.75 good reliability."],
    v: ["Préciser le modèle d'ICC.", "State the ICC model."],
    s: ["—", "—"]
  },
  {
    k: "bland",
    c: "accord",
    t: ["bland[- ]altman", "limits of agreement", "lin'?s concordance", "limites d'agrément"],
    n: ["Bland-Altman, concordance de Lin", "Bland–Altman, Lin's concordance"],
    kb: "bland_altman",
    d: ["Accord entre deux méthodes de mesure.", "Agreement between two measurement methods."],
    u: ["Comparer un nouvel appareil à la référence.", "Compare a new device with the reference."],
    i: ["Biais moyen et limites d'agrément à juger cliniquement.", "Mean bias and limits of agreement judged clinically."],
    v: ["Ne pas utiliser la corrélation pour l'accord.", "Do not use correlation for agreement."],
    s: ["—", "—"]
  },
  /* ---------- rédaction ---------- */
  {
    k: "guidelines",
    c: "rapport",
    t: ["\\bSTROBE\\b", "\\bCONSORT\\b", "\\bTRIPOD\\b", "\\bSTARD\\b", "\\bPRISMA\\b", "\\bRECORD\\b"],
    n: ["Recommandations de rédaction", "Reporting guidelines"],
    d: [
      "Listes de contrôle pour rapporter une étude (observationnelle, essai, prédiction, diagnostic, revue).",
      "Checklists for reporting studies."
    ],
    u: ["Rédiger et relire un article.", "Write and review an article."],
    i: ["Exigées par la plupart des revues.", "Required by most journals."],
    v: ["—", "—"],
    s: ["EQUATOR Network.", "EQUATOR Network."]
  },
  {
    k: "software",
    c: "rapport",
    t: ["\\bR software\\b", "R version", "\\bSAS\\b", "\\bSPSS\\b", "\\bStata\\b", "python", "statistical software"],
    n: ["Logiciels statistiques", "Statistical software"],
    d: ["Logiciel et version utilisés pour l'analyse.", "Software and version used for the analysis."],
    u: ["Reproductibilité.", "Reproducibility."],
    i: ["Citer la version et les paquets.", "Cite version and packages."],
    v: ["—", "—"],
    s: ["—", "—"]
  }
];
/** Recherche des termes de l'index dans un texte : [{ e, start, end, text }] triés, sans chevauchement. */
function methodFind(text) {
  const s = String(text || "");
  const hits = [];
  MIDX.forEach(e =>
    e.t.forEach(src => {
      let re;
      const acro = /^[A-Z0-9-]{2,}$/.test(src.replace(/\\b|s\?|\\s[*+?]?|[()?|]/g, "")); // sigle (OR, RR, MI…) : casse respectée, pour ne pas confondre « or » et OR
      try {
        re = new RegExp(src, acro ? "g" : "gi");
      } catch (x) {
        return;
      }
      let m;
      while ((m = re.exec(s))) {
        if (!m[0]) {
          re.lastIndex++;
          continue;
        }
        hits.push({ e, start: m.index, end: m.index + m[0].length, text: m[0] });
      }
    })
  );
  hits.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const out = [];
  let last = -1;
  hits.forEach(h => {
    if (h.start >= last) {
      out.push(h);
      last = h.end;
    }
  });
  return out;
}
if (typeof module !== "undefined") module.exports = { MIDX, MCAT, methodFind };
