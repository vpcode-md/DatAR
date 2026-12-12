// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Plan d'analyse statistique (PAS), propre à chaque projet.
   Questionnaire pas à pas → schéma de l'analyse (étapes, points de décision), tableaux et figures DatAR à produire,
   recommandations sur lesquelles repose chaque choix et brouillon du texte Méthodes.
   Le plan est rangé dans la fiche du projet (P.fiche.sap) : il existe avant les données (stade du protocole)
   et suit le projet (registre, classeur, dossier du projet). Il se fige en versions datées et empreintées (SHA-256) ;
   toute modification d'un plan figé demande une nouvelle version et son motif. Chaque action est tracée.
   Les analyses réalisées sont rapprochées du plan : prévues (confirmatoires) ou hors plan (exploratoires).
   ===================================================================== */
const SAP_TAB = {
  1: "desc",
  2: "compare",
  3: "contingency",
  4: "props",
  5: "freq",
  6: "sir",
  7: "missing",
  8: "corr",
  9: "logit",
  10: "concord",
  11: "long",
  12: "surv",
  13: "roc",
  14: "reg",
  15: "ps",
  16: "select",
  17: "predict",
  18: "cluster",
  19: "impute",
  20: "subgroup",
  21: "winratio",
  22: "mixed",
  23: "power"
};
const SAP_FIG = {
  1: "hist",
  2: "dist",
  3: "bar",
  4: "pie",
  5: "radar",
  6: "alluvial",
  7: "heatmap",
  8: "scatter",
  9: "ba",
  10: "forest",
  11: "upset",
  12: "missmap",
  13: "timeline",
  14: "traj",
  15: "km",
  16: "roc",
  17: "love",
  18: "psdist",
  19: "flow",
  20: "antab"
};
const SAP_TABN = Object.fromEntries(Object.entries(SAP_TAB).map(([n, k]) => [k, +n])),
  SAP_FIGN = Object.fromEntries(Object.entries(SAP_FIG).map(([n, k]) => [k, +n]));
const sapHas = (v, ...l) => l.includes(v);
const SAP_UI = { pre: null, redo: null };
RESET_HOOKS.push(() => {
  SAP_UI.pre = null;
  SAP_UI.redo = null;
});

/* ---------- Questions : [valeur, libellé, précision] ---------- */
/** La fiche indique-t-elle une étude multicentrique ou des données groupées ? */
const sapMulti = () => {
  const e = (FICHE() || {}).etude || {};
  return e.centres === "multi" || (e.donnees || []).includes("grappes") || e.design === "essai_cluster";
};
const sapSecMode = (A, i) => A["sec_" + i] || "plan";
const SAP_Q = () => [
  {
    id: "stage",
    s: T("Étape", "Stage"),
    t: () => T("À quelle étape en êtes-vous ?", "At which stage are you?"),
    h: T(
      "Un plan d'analyse se rédige idéalement avant de voir les données, pour ne pas choisir le test d'après le résultat. Au stade du protocole, le plan ajoute le calcul du nombre de sujets nécessaires.",
      "An analysis plan is ideally written before seeing the data, so that the test is not chosen from the result. At protocol stage, the plan adds the sample size calculation."
    ),
    o: () => [
      ["proto", T("Protocole", "Protocol"), T("Les données ne sont pas encore recueillies", "Data not yet collected")],
      ["ana", T("Analyse", "Analysis"), T("Les données sont recueillies ou en cours de recueil", "Data collected or being collected")]
    ],
    w: () => true
  },
  {
    id: "obj",
    s: T("Objectif", "Objective"),
    t: () => T("Quel est l'objectif principal de l'étude ?", "What is the main objective of the study?"),
    h: T(
      "Formulez la question en une phrase. Un objectif principal, c'est un critère de jugement principal et une analyse principale ; le reste est secondaire.",
      "State the question in one sentence. One main objective means one primary endpoint and one primary analysis; everything else is secondary."
    ),
    o: () => [
      [
        "desc",
        T("Décrire une population", "Describe a population"),
        T("Prévalence, caractéristiques des patients", "Prevalence, patient characteristics")
      ],
      [
        "comp",
        T("Comparer des groupes", "Compare groups"),
        T(
          "Traitement A contre B, exposés contre non exposés, avant contre après",
          "Treatment A vs B, exposed vs unexposed, before vs after"
        )
      ],
      [
        "assoc",
        T("Étudier le lien entre deux variables", "Study the link between two variables"),
        T("Âge et pression artérielle", "Age and blood pressure")
      ],
      [
        "accord",
        T("Mesurer l'accord entre deux mesures", "Measure agreement between two measurements"),
        T("Deux appareils, deux lecteurs", "Two devices, two readers")
      ],
      [
        "diag",
        T("Évaluer un test diagnostique", "Evaluate a diagnostic test"),
        T("Performance d'un biomarqueur", "Performance of a biomarker")
      ],
      [
        "pred",
        T("Construire un modèle de prédiction", "Build a prediction model"),
        T("Risque de réhospitalisation à 30 jours", "Risk of 30-day readmission")
      ],
      [
        "clust",
        T("Identifier des profils de patients", "Identify patient profiles"),
        T("Phénotypes sans groupe défini à l'avance", "Phenotypes without predefined groups")
      ]
    ],
    w: () => true
  },
  {
    id: "design",
    s: T("Schéma d'étude", "Study design"),
    t: () => T("Quel est le schéma de l'étude ?", "What is the study design?"),
    h: T(
      "Le schéma fixe la grille de rédaction (CONSORT pour un essai, STROBE pour une étude observationnelle) et la gestion de la confusion : la randomisation équilibre les groupes, l'observationnel impose d'ajuster.",
      "The design sets the reporting guideline (CONSORT for a trial, STROBE for an observational study) and how confounding is handled: randomisation balances the groups, observational data require adjustment."
    ),
    o: a => [
      ...(a.obj === "comp"
        ? [
            [
              "rct",
              T("Essai randomisé", "Randomised trial"),
              T("Le traitement est attribué par tirage au sort", "Treatment allocated at random")
            ]
          ]
        : []),
      [
        "cohorte",
        T("Cohorte", "Cohort"),
        T("Patients suivis dans le temps, prospectif ou rétrospectif", "Patients followed over time, prospective or retrospective")
      ],
      ...(a.obj !== "desc"
        ? [
            [
              "cc",
              T("Cas-témoins", "Case-control"),
              T(
                "Recrutement selon la présence de la maladie (cas) ou son absence (témoins)",
                "Recruitment by presence (cases) or absence (controls) of the disease"
              )
            ]
          ]
        : []),
      ["trans", T("Transversale", "Cross-sectional"), T("Une seule mesure à un instant donné", "A single measurement at one time")]
    ],
    w: a => sapHas(a.obj, "desc", "comp", "assoc")
  },
  {
    id: "yType",
    s: T("Critère principal", "Primary endpoint"),
    t: () => T("Quel est le type du critère de jugement principal ?", "What type is the primary endpoint?"),
    h: T(
      "Quantitative : une mesure avec unité (PAS en mmHg). Binaire : oui ou non (décès). Trois modalités ou plus : classe NYHA. Survie : délai jusqu'à un événement, avec des patients sans événement à la fin du suivi ou perdus de vue (censure). Comptage : nombre d'événements par patient. Hiérarchique : plusieurs critères classés par gravité (décès, puis hospitalisation, puis symptômes).",
      "Quantitative: a measurement with a unit (SBP in mmHg). Binary: yes or no (death). Three or more categories: NYHA class. Survival: time to an event, with patients event-free at the end of follow-up or lost (censoring). Count: number of events per patient. Hierarchical: several outcomes ranked by severity (death, then hospitalisation, then symptoms)."
    ),
    o: () => [
      [
        "quanti",
        T("Quantitative continue", "Continuous quantitative"),
        T("PAS, créatinine, score de qualité de vie", "SBP, creatinine, quality-of-life score")
      ],
      ["binaire", T("Binaire", "Binary"), T("Décès, complication : oui ou non", "Death, complication: yes or no")],
      ["multi", T("Qualitative à 3 modalités ou plus", "Categorical with 3 or more levels"), T("Stade, classe NYHA", "Stage, NYHA class")],
      ["surv", T("Délai jusqu'à un événement", "Time to event"), T("Survie, temps jusqu'à rechute", "Survival, time to relapse")],
      ["count", T("Comptage d'événements", "Event count"), T("Nombre d'exacerbations par an", "Exacerbations per year")],
      [
        "hier",
        T("Critère hiérarchique composite", "Hierarchical composite"),
        T("Décès, puis hospitalisation, puis score", "Death, then hospitalisation, then score")
      ]
    ],
    w: a => a.obj === "comp"
  },
  {
    id: "paired",
    s: T("Structure", "Structure"),
    t: () => T("Les groupes comparés sont-ils indépendants ?", "Are the compared groups independent?"),
    h: T(
      "Indépendants : chaque patient appartient à un seul groupe. Appariés : les mêmes patients mesurés plusieurs fois (J0, M3, M6), ou chaque cas apparié à un témoin. Les tests appariés tiennent compte de la corrélation entre les mesures d'un même patient.",
      "Independent: each patient belongs to one group. Paired: the same patients measured several times (D0, M3, M6), or each case matched to a control. Paired tests account for the correlation between a patient's measurements."
    ),
    o: () => [
      ["indep", T("Indépendants", "Independent"), T("Des patients différents dans chaque groupe", "Different patients in each group")],
      [
        "paired",
        T("Appariés ou répétés", "Paired or repeated"),
        T("Les mêmes patients mesurés plusieurs fois", "The same patients measured several times")
      ]
    ],
    w: a => a.obj === "comp" && sapHas(a.yType, "quanti", "binaire", "multi")
  },
  {
    id: "k",
    s: T("Nombre de groupes", "Number of groups"),
    t: a =>
      a.paired === "paired"
        ? T("Combien de temps de mesure ?", "How many time points?")
        : T("Combien de groupes comparez-vous ?", "How many groups do you compare?"),
    h: T(
      "À deux groupes, un seul test répond à la question. À trois ou plus, un test global est suivi de comparaisons deux à deux (post-hoc) corrigées pour la multiplicité.",
      "With two groups, one test answers the question. With three or more, a global test is followed by pairwise (post-hoc) comparisons corrected for multiplicity."
    ),
    o: a => [
      [
        "2",
        T("Deux", "Two"),
        a.paired === "paired" ? T("Avant et après", "Before and after") : T("Par exemple traité contre témoin", "e.g. treated vs control")
      ],
      [
        "3",
        T("Trois ou plus", "Three or more"),
        a.paired === "paired" ? T("J0, M3, M6…", "D0, M3, M6…") : T("Par exemple trois doses", "e.g. three doses")
      ]
    ],
    w: a => a.obj === "comp" && !!a.yType
  },
  {
    id: "norm",
    s: T("Normalité", "Normality"),
    t: a =>
      a.paired === "paired"
        ? T(
            "Les différences entre mesures suivent-elles une loi normale ?",
            "Are the differences between measurements normally distributed?"
          )
        : T("La variable suit-elle une loi normale dans chaque groupe ?", "Is the variable normally distributed in each group?"),
    h: T(
      "Une loi normale donne un histogramme en cloche, symétrique. DatAR vérifie la normalité par le test de Shapiro-Wilk dans chaque groupe, puis l'égalité des variances par le test de Levene centré sur la médiane (Brown-Forsythe). Au-delà de 30 à 50 patients par groupe, les tests paramétriques restent robustes et Shapiro-Wilk devient significatif pour des écarts minimes : regardez aussi l'histogramme. Dans le doute, répondez « Je ne sais pas » : le plan prévoit les deux voies.",
      'A normal distribution gives a symmetric, bell-shaped histogram. DatAR checks normality with the Shapiro-Wilk test in each group, then equality of variances with the median-centred Levene test (Brown-Forsythe). Beyond 30 to 50 patients per group, parametric tests remain robust and Shapiro-Wilk flags trivial departures: also look at the histogram. If unsure, answer "I don\'t know": the plan provides both paths.'
    ),
    o: () => [
      ["oui", T("Oui", "Yes"), T("Distribution en cloche, symétrique", "Bell-shaped, symmetric")],
      ["non", T("Non", "No"), T("Asymétrie, valeurs extrêmes, échelle bornée", "Skewed, outliers, bounded scale")],
      ["nsp", T("Je ne sais pas", "I don't know"), T("Le plan prévoit la vérification", "The plan includes the check")]
    ],
    w: a => a.obj === "comp" && a.yType === "quanti" && !!a.k
  },
  {
    id: "expct",
    s: T("Effectifs attendus", "Expected counts"),
    t: () => T("Tous les effectifs attendus sont-ils d'au moins 5 ?", "Are all expected counts at least 5?"),
    h: T(
      "Effectif attendu d'une case = total de sa ligne × total de sa colonne / effectif total. Le χ² suppose qu'ils sont tous ≥ 5. Sinon, test exact de Fisher pour un tableau 2 × 2, ou de Fisher-Freeman-Halton (par simulation) pour un tableau plus grand. Avec un événement rare ou de petits groupes, prévoyez Fisher.",
      "Expected count of a cell = row total × column total / grand total. The χ² test assumes all are ≥ 5. Otherwise, Fisher's exact test for a 2 × 2 table, or Fisher-Freeman-Halton (simulated) for a larger one. With a rare event or small groups, plan Fisher."
    ),
    o: () => [
      ["oui", T("Oui", "Yes"), T("Groupes et événements assez fréquents", "Groups and events frequent enough")],
      ["non", T("Non", "No"), T("Événement rare ou petits groupes", "Rare event or small groups")],
      ["nsp", T("Je ne sais pas", "I don't know"), T("Le plan prévoit la vérification", "The plan includes the check")]
    ],
    w: a => a.obj === "comp" && sapHas(a.yType, "binaire", "multi") && a.paired === "indep" && !!a.k
  },
  {
    id: "adjR",
    s: T("Ajustement", "Adjustment"),
    t: () => T("Prévoyez-vous une analyse ajustée ?", "Do you plan an adjusted analysis?"),
    h: T(
      "Dans un essai, l'analyse principale se fait en intention de traiter. Ajuster sur les facteurs de stratification de la randomisation et quelques facteurs pronostiques forts, fixés dans le protocole, augmente la puissance (recommandation EMA). On ne choisit pas les covariables d'après le Tableau 1.",
      "In a trial, the primary analysis is by intention to treat. Adjusting for the randomisation stratification factors and a few strong prognostic factors, fixed in the protocol, increases power (EMA guideline). Covariates are not chosen from Table 1."
    ),
    o: () => [
      [
        "none",
        T("Non", "No"),
        T("Comparaison directe des bras en intention de traiter", "Direct comparison of arms by intention to treat")
      ],
      [
        "strat",
        T("Oui, sur des covariables prédéfinies", "Yes, on prespecified covariates"),
        T("Facteurs de stratification et pronostiques forts", "Stratification and strong prognostic factors")
      ]
    ],
    w: a => a.obj === "comp" && a.design === "rct" && !!a.k
  },
  {
    id: "adjO",
    s: T("Confusion", "Confounding"),
    t: () => T("Comment tenir compte des facteurs de confusion ?", "How will confounding be handled?"),
    h: T(
      "En observationnel, les groupes diffèrent souvent par d'autres caractéristiques (âge, gravité) liées aussi au critère : ce sont des facteurs de confusion. Ils se choisissent a priori, d'après la littérature ou un graphe causal (DAG), pas par sélection automatique. Le score de propension résume ces facteurs en une probabilité d'être exposé ; il convient à une exposition binaire.",
      "In observational data, groups often differ in other characteristics (age, severity) that are also linked to the outcome: these are confounders. They are chosen a priori, from the literature or a causal graph (DAG), not by automatic selection. The propensity score summarises them as a probability of exposure; it suits a binary exposure."
    ),
    o: a => [
      [
        "none",
        T("Pas d'ajustement", "No adjustment"),
        T("Analyse univariée seulement, exploratoire", "Univariable analysis only, exploratory")
      ],
      [
        "multi",
        T("Modèle multivariable", "Multivariable model"),
        T("Régression ajustée sur les facteurs de confusion", "Regression adjusted for confounders")
      ],
      ...(a.k === "2" && a.paired !== "paired" && a.design !== "cc"
        ? [
            [
              "ps",
              T("Score de propension", "Propensity score"),
              T("Appariement ou pondération entre deux groupes", "Matching or weighting between two groups")
            ]
          ]
        : [])
    ],
    w: a => a.obj === "comp" && !!a.design && a.design !== "rct" && !!a.k
  },
  {
    id: "centre",
    s: T("Effet centre", "Centre effect"),
    t: () => T("Comment tenir compte du centre ?", "How will the centre be accounted for?"),
    h: T(
      "La fiche indique une étude multicentrique ou des données groupées : les patients d'un même centre se ressemblent (pratiques, recrutement). Ignorer ce regroupement rend les intervalles de confiance trop étroits. Stratification : comparaison à l'intérieur de chaque centre. Effet fixe et erreurs groupées : le centre est un facteur d'ajustement et les erreurs-types tiennent compte de la corrélation intra-centre. Modèle mixte : effet aléatoire du centre, adapté aux centres nombreux.",
      "The sheet indicates a multicentre study or clustered data: patients from the same centre are alike. Ignoring clustering makes confidence intervals too narrow."
    ),
    o: () => [
      [
        "fe",
        T("Effet fixe du centre et erreurs groupées", "Centre fixed effect and clustered errors"),
        T(
          "Centre en facteur d'ajustement, erreurs-types robustes groupées par centre",
          "Centre as an adjustment factor, cluster-robust standard errors"
        )
      ],
      [
        "strat",
        T("Stratification sur le centre", "Stratification on centre"),
        T("Comparaison à l'intérieur de chaque centre (Cox stratifié, win ratio stratifié, Mantel-Haenszel)", "Within-centre comparison")
      ],
      ["mixed", T("Modèle mixte", "Mixed model"), T("Effet aléatoire du centre, centres nombreux", "Random centre effect, many centres")],
      ["none", T("Aucun", "None"), T("À justifier (centres peu nombreux et comparables)", "To be justified")]
    ],
    w: a => a.obj === "comp" && !!(a.adjO || a.adjR) && sapMulti()
  },
  {
    id: "rare",
    s: T("Événements", "Events"),
    t: () => T("Combien de patients présenteront l'événement ?", "How many patients will have the event?"),
    h: T(
      "Repère usuel : au moins 10 événements par variable du modèle (EPV). En dessous, ou si l'événement est rare au point de séparer parfaitement les groupes, les coefficients sont biaisés : on réduit le nombre de variables ou on utilise la régression de Firth.",
      "Usual benchmark: at least 10 events per model variable (EPV). Below that, or if the event is so rare that it separates the groups perfectly, coefficients are biased: reduce the number of variables or use Firth regression."
    ),
    o: () => [
      [
        "ok",
        T("Au moins 10 par variable", "At least 10 per variable"),
        T("Par exemple 80 décès pour 8 covariables", "e.g. 80 deaths for 8 covariates")
      ],
      ["low", T("Moins de 10 par variable", "Fewer than 10 per variable"), T("Événement rare", "Rare event")],
      ["nsp", T("Je ne sais pas", "I don't know"), T("Le plan prévoit la vérification", "The plan includes the check")]
    ],
    w: a => a.obj === "comp" && a.adjO === "multi" && sapHas(a.yType, "binaire", "surv")
  },
  {
    id: "assocT",
    s: T("Types de variables", "Variable types"),
    t: () => T("Quelles variables étudiez-vous ?", "Which variables do you study?"),
    h: T(
      "Si l'une est qualitative et l'autre quantitative, c'est en fait une comparaison de groupes : revenez à l'objectif « Comparer des groupes ».",
      'If one is categorical and the other quantitative, it is in fact a group comparison: go back to the objective "Compare groups".'
    ),
    o: () => [
      ["qq", T("Deux variables quantitatives", "Two quantitative variables"), T("Âge et PAS", "Age and SBP")],
      ["ord", T("Au moins une ordinale", "At least one ordinal"), T("Score de douleur, échelle de Likert", "Pain score, Likert scale")],
      ["qual", T("Deux variables qualitatives", "Two categorical variables"), T("Tabagisme et sexe", "Smoking and sex")],
      ["mat", T("Plusieurs variables ensemble", "Several variables together"), T("Matrice de corrélations", "Correlation matrix")]
    ],
    w: a => a.obj === "assoc" && !!a.design
  },
  {
    id: "assocN",
    s: T("Linéarité", "Linearity"),
    t: () =>
      T("La relation est-elle linéaire, avec des distributions normales ?", "Is the relationship linear, with normal distributions?"),
    h: T(
      "Pearson mesure une relation linéaire et suppose des distributions proches de la normale, sans valeurs extrêmes. Spearman, fondé sur les rangs, mesure une relation monotone et résiste aux valeurs extrêmes. Le nuage de points est le premier contrôle.",
      "Pearson measures a linear relationship and assumes near-normal distributions without outliers. Spearman, rank-based, measures a monotonic relationship and resists outliers. The scatter plot is the first check."
    ),
    o: () => [
      ["oui", T("Oui", "Yes"), T("Nuage allongé le long d'une droite", "Points along a straight line")],
      ["non", T("Non", "No"), T("Courbe, valeurs extrêmes, asymétrie", "Curve, outliers, skewness")],
      ["nsp", T("Je ne sais pas", "I don't know"), T("Le plan prévoit la vérification", "The plan includes the check")]
    ],
    w: a => a.obj === "assoc" && a.assocT === "qq"
  },
  {
    id: "assocAdj",
    s: T("Ajustement", "Adjustment"),
    t: () => T("Voulez-vous tenir compte d'autres variables ?", "Do you want to account for other variables?"),
    h: T(
      "Une corrélation est brute. Pour estimer le lien en tenant compte d'autres facteurs, on utilise une régression linéaire multivariable (coefficients, R², VIF pour la colinéarité).",
      "A correlation is crude. To estimate the link accounting for other factors, use multivariable linear regression (coefficients, R², VIF for collinearity)."
    ),
    o: () => [
      ["non", T("Non", "No"), T("Lien brut", "Crude link")],
      ["oui", T("Oui", "Yes"), T("Régression multivariable", "Multivariable regression")]
    ],
    w: a => a.obj === "assoc" && sapHas(a.assocT, "qq", "ord") && (a.assocT !== "qq" || !!a.assocN)
  },
  {
    id: "accT",
    s: T("Type de mesure", "Measurement type"),
    t: () => T("Quel type de mesure comparez-vous ?", "What type of measurement do you compare?"),
    h: T(
      "L'accord n'est pas la corrélation : deux appareils peuvent être parfaitement corrélés et différer toujours de 10 mmHg. Pour une mesure quantitative, on décrit le biais et les limites d'agrément (Bland-Altman). Pour des catégories, le kappa corrige l'accord attendu par le hasard.",
      "Agreement is not correlation: two devices can be perfectly correlated and always differ by 10 mmHg. For a quantitative measurement, describe the bias and limits of agreement (Bland-Altman). For categories, kappa corrects for chance agreement."
    ),
    o: () => [
      ["cont", T("Quantitative", "Quantitative"), T("Deux appareils mesurant la PAS", "Two devices measuring SBP")],
      [
        "cat",
        T("Qualitative catégorielle", "Nominal categorical"),
        T("Deux radiologues : lésion présente ou absente", "Two radiologists: lesion present or absent")
      ],
      ["ordc", T("Qualitative ordinale", "Ordinal categorical"), T("Stade I à IV", "Stage I to IV")]
    ],
    w: a => a.obj === "accord"
  },
  {
    id: "diagT",
    s: T("Test évalué", "Index test"),
    t: () => T("Quel résultat donne le test évalué ?", "What result does the index test give?"),
    h: T(
      "Le test évalué est comparé à un test de référence qui définit les malades. Un résultat continu (dosage) se résume par une courbe ROC et son aire (AUC), puis par un seuil. Un résultat binaire se résume directement par sensibilité et spécificité.",
      "The index test is compared with a reference standard that defines the diseased. A continuous result (assay) is summarised by a ROC curve and its area (AUC), then a cut-off. A binary result is summarised directly by sensitivity and specificity."
    ),
    o: () => [
      ["cont", T("Une valeur continue", "A continuous value"), T("Dosage de troponine, score", "Troponin assay, score")],
      ["bin", T("Positif ou négatif", "Positive or negative"), T("Test rapide, signe clinique", "Rapid test, clinical sign")]
    ],
    w: a => a.obj === "diag"
  },
  {
    id: "diagC",
    s: T("Comparaison", "Comparison"),
    t: () => T("Comparez-vous deux tests chez les mêmes patients ?", "Do you compare two tests in the same patients?"),
    h: T(
      "Deux tests réalisés chez les mêmes patients se comparent de façon appariée : test de DeLong apparié pour deux AUC, test de McNemar pour deux sensibilités (chez les malades) et deux spécificités (chez les non-malades).",
      "Two tests performed in the same patients are compared in a paired way: paired DeLong test for two AUCs, McNemar test for two sensitivities (in the diseased) and two specificities (in the non-diseased)."
    ),
    o: () => [
      ["non", T("Non", "No"), T("Un seul test évalué", "A single test evaluated")],
      ["oui", T("Oui", "Yes"), T("Deux tests chez les mêmes patients", "Two tests in the same patients")]
    ],
    w: a => a.obj === "diag" && !!a.diagT
  },
  {
    id: "predY",
    s: T("Issue prédite", "Predicted outcome"),
    t: () => T("Que cherchez-vous à prédire ?", "What do you want to predict?"),
    h: T(
      "Le type d'issue fixe le modèle et les mesures de performance : AUC et calibration pour un événement, C de Harrell pour la survie, erreur de prédiction pour une valeur.",
      "The outcome type sets the model and the performance measures: AUC and calibration for an event, Harrell's C for survival, prediction error for a value."
    ),
    o: () => [
      ["bin", T("Un événement oui ou non", "A yes/no event"), T("Complication à 30 jours", "30-day complication")],
      ["surv", T("Un délai jusqu'à un événement", "A time to event"), T("Survie à 5 ans", "5-year survival")],
      ["cont", T("Une valeur quantitative", "A quantitative value"), T("Durée de séjour", "Length of stay")]
    ],
    w: a => a.obj === "pred"
  },
  {
    id: "predM",
    s: T("Modélisation", "Modelling"),
    t: () => T("Quelle approche de modélisation ?", "Which modelling approach?"),
    h: T(
      "La régression (logistique, Cox, linéaire), pénalisée si besoin, reste la référence sur des données cliniques tabulaires : interprétable, transformable en nomogramme ou en score à points. L'apprentissage automatique (forêt aléatoire, gradient boosting) capte des relations non linéaires mais demande plus de données et une explication des prédictions (SHAP).",
      "Regression (logistic, Cox, linear), penalised if needed, remains the reference for tabular clinical data: interpretable, convertible into a nomogram or points score. Machine learning (random forest, gradient boosting) captures non-linear relationships but needs more data and an explanation of predictions (SHAP)."
    ),
    o: () => [
      ["reg", T("Régression", "Regression"), T("Interprétable, score à points", "Interpretable, points score")],
      [
        "ml",
        T("Apprentissage automatique", "Machine learning"),
        T("Forêt aléatoire, gradient boosting", "Random forest, gradient boosting")
      ],
      ["both", T("Comparer les deux", "Compare both"), T("La régression sert de référence", "Regression as the reference")]
    ],
    w: a => a.obj === "pred" && !!a.predY
  },
  {
    id: "predE",
    s: T("Événements par variable", "Events per variable"),
    t: () => T("Combien d'événements par variable candidate ?", "How many events per candidate variable?"),
    h: T(
      "Le nombre de sujets d'un modèle de prédiction se calcule (méthode de Riley, 2020). À défaut, visez au moins 10 à 20 événements par variable candidate. En dessous, le modèle sera sur-ajusté : pénalisation (lasso, ridge, elastic net) et réduction a priori des candidats. La sélection pas à pas sur p est déconseillée.",
      "The sample size of a prediction model can be calculated (Riley method, 2020). Otherwise aim for at least 10 to 20 events per candidate variable. Below that, the model will be overfitted: penalisation (lasso, ridge, elastic net) and a priori reduction of candidates. Stepwise selection on p is discouraged."
    ),
    o: () => [
      [
        "ok",
        T("Au moins 10 à 20", "At least 10 to 20"),
        T("Par exemple 200 événements pour 12 candidats", "e.g. 200 events for 12 candidates")
      ],
      ["low", T("Moins de 10", "Fewer than 10"), T("Peu d'événements ou beaucoup de candidats", "Few events or many candidates")],
      ["nsp", T("Je ne sais pas", "I don't know"), T("À calculer", "To be calculated")]
    ],
    w: a => a.obj === "pred" && !!a.predM
  },
  {
    id: "predV",
    s: T("Validation", "Validation"),
    t: () => T("Comment le modèle sera-t-il validé ?", "How will the model be validated?"),
    h: T(
      "La performance mesurée sur les données d'apprentissage est optimiste. La validation interne (bootstrap ou validation croisée) corrige cet optimisme ; la validation externe, sur un autre centre ou une autre période, est la plus convaincante. Évitez de couper un petit échantillon en deux.",
      "Performance measured on the training data is optimistic. Internal validation (bootstrap or cross-validation) corrects this optimism; external validation, in another centre or period, is the most convincing. Avoid splitting a small sample in two."
    ),
    o: () => [
      ["int", T("Validation interne", "Internal validation"), T("Bootstrap ou validation croisée", "Bootstrap or cross-validation")],
      [
        "ext",
        T("Validation interne et externe", "Internal and external validation"),
        T("Une autre cohorte est disponible", "Another cohort is available")
      ]
    ],
    w: a => a.obj === "pred" && !!a.predE
  },
  {
    id: "clustV",
    s: T("Variables", "Variables"),
    t: () => T("Quelles variables servent à former les groupes ?", "Which variables form the groups?"),
    h: T(
      "k-means repose sur des distances euclidiennes : variables quantitatives, standardisées. Avec des variables mixtes, PAM avec la distance de Gower est adaptée. Pour des groupes de forme irrégulière : mélanges gaussiens ou DBSCAN.",
      "k-means relies on Euclidean distances: quantitative, standardised variables. With mixed variables, PAM with the Gower distance fits. For irregularly shaped groups: Gaussian mixtures or DBSCAN."
    ),
    o: () => [
      [
        "cont",
        T("Quantitatives uniquement", "Quantitative only"),
        T("Biologie, mesures physiologiques", "Laboratory, physiological measurements")
      ],
      ["mix", T("Mixtes", "Mixed"), T("Quantitatives et qualitatives", "Quantitative and categorical")]
    ],
    w: a => a.obj === "clust"
  },
  {
    id: "clustK",
    s: T("Nombre de groupes", "Number of groups"),
    t: () => T("Le nombre de groupes est-il fixé à l'avance ?", "Is the number of groups fixed in advance?"),
    h: T(
      "Sinon, il se choisit par des indices (silhouette, Calinski-Harabasz, Davies-Bouldin) et le dendrogramme, puis on vérifie la stabilité par bootstrap. Un groupe n'a de valeur que s'il est cliniquement interprétable et reproductible.",
      "Otherwise, it is chosen with indices (silhouette, Calinski-Harabasz, Davies-Bouldin) and the dendrogram, then stability is checked by bootstrap. A group is only worthwhile if it is clinically interpretable and reproducible."
    ),
    o: () => [
      ["oui", T("Oui", "Yes"), T("Hypothèse clinique", "Clinical hypothesis")],
      ["non", T("Non", "No"), T("À déterminer par les données", "To be determined from the data")]
    ],
    w: a => a.obj === "clust" && !!a.clustV
  },
  {
    id: "descP",
    s: T("Estimation", "Estimation"),
    t: () => T("Voulez-vous estimer une proportion avec précision ?", "Do you want to estimate a proportion precisely?"),
    h: T(
      "Une prévalence ou un taux se présente avec son intervalle de confiance à 95 %. DatAR utilise l'IC de Wilson, plus fiable que l'intervalle classique de Wald pour les petits effectifs ou les proportions proches de 0 ou 100 %.",
      "A prevalence or rate is presented with its 95% confidence interval. DatAR uses the Wilson CI, more reliable than the classic Wald interval for small samples or proportions near 0 or 100%."
    ),
    o: () => [
      ["oui", T("Oui", "Yes"), T("Prévalence, taux de complications", "Prevalence, complication rate")],
      ["non", T("Non", "No"), T("Description générale", "General description")]
    ],
    w: a => a.obj === "desc" && !!a.design
  },
  {
    id: "sub",
    s: T("Sous-groupes", "Subgroups"),
    t: () => T("Des analyses en sous-groupes sont-elles prévues ?", "Are subgroup analyses planned?"),
    h: T(
      "Les sous-groupes doivent être peu nombreux, définis à l'avance et justifiés. On ne compare pas les p de chaque sous-groupe : on teste l'interaction (l'effet diffère-t-il ?) et on présente un forest plot.",
      "Subgroups should be few, prespecified and justified. Do not compare the p-values of each subgroup: test the interaction (does the effect differ?) and present a forest plot."
    ),
    o: () => [
      ["non", T("Non", "No"), ""],
      ["oui", T("Oui", "Yes"), T("Par exemple selon le sexe ou la gravité", "e.g. by sex or severity")]
    ],
    w: a => a.obj === "comp" && !!(a.adjR || a.adjO)
  },
  {
    id: "mult",
    s: T("Multiplicité", "Multiplicity"),
    t: () =>
      T(
        "Testez-vous plusieurs critères secondaires ou de nombreuses comparaisons ?",
        "Do you test several secondary endpoints or many comparisons?"
      ),
    h: T(
      "Chaque test à 5 % ajoute un risque de faux positif : avec 20 tests indépendants, la probabilité d'au moins un faux positif atteint environ 64 %. Holm contrôle le risque de toute erreur ; Benjamini-Hochberg contrôle la proportion de fausses découvertes, adapté à l'exploratoire.",
      "Each test at 5% adds a false-positive risk: with 20 independent tests, the probability of at least one false positive is about 64%. Holm controls the family-wise error rate; Benjamini-Hochberg controls the false discovery rate, suited to exploratory work."
    ),
    o: () => [
      ["non", T("Non", "No"), T("Un critère principal et peu de critères secondaires", "One primary and few secondary endpoints")],
      ["oui", T("Oui", "Yes"), T("Plusieurs critères ou de nombreuses variables", "Several endpoints or many variables")]
    ],
    w: a => (a.obj === "comp" && !!a.sub) || (a.obj === "assoc" && !!(a.assocAdj || sapHas(a.assocT, "qual", "mat")))
  },
  {
    id: "miss",
    s: T("Données manquantes", "Missing data"),
    t: () => T("Quelle proportion de données manquantes sur les variables clés ?", "What proportion of missing data on key variables?"),
    h: T(
      "Exclure les patients incomplets (cas complets) réduit l'effectif et biaise les résultats si les manquants ne sont pas dus au hasard. Au-delà d'environ 5 %, on explore le mécanisme (test MCAR de Little, liens entre manquants et variables) et on prévoit une imputation multiple (MICE) combinée par les règles de Rubin.",
      "Excluding incomplete patients (complete cases) reduces the sample and biases results if data are not missing at random. Beyond about 5%, explore the mechanism (Little's MCAR test, links between missingness and variables) and plan multiple imputation (MICE) pooled by Rubin's rules."
    ),
    o: () => [
      ["low", T("Moins de 5 %", "Less than 5%"), ""],
      ["high", T("5 % ou plus", "5% or more"), ""],
      ["nsp", T("Je ne sais pas encore", "I don't know yet"), T("Le plan prévoit les deux voies", "The plan provides both paths")]
    ],
    w: a => !!{ comp: a.mult, assoc: a.mult, accord: a.accT, diag: a.diagC, pred: a.predV, clust: a.clustK, desc: a.descP }[a.obj]
  }
];
const sapQM = () => Object.fromEntries(SAP_Q().map(q => [q.id, q]));

/* ---------- Catalogue : descriptions des tableaux et figures (noms : ceux de DatAR) ---------- */
const SAP_TD = () => ({
  1: T(
    "Moyenne ± ET ou médiane [IQR], n (%), p avec choix automatique du test, DMS en option",
    "Mean ± SD or median [IQR], n (%), p with automatic test choice, optional SMD"
  ),
  2: T(
    "Student, Welch, Mann-Whitney, ANOVA, Kruskal-Wallis, post-hoc, taille d'effet",
    "Student, Welch, Mann-Whitney, ANOVA, Kruskal-Wallis, post-hoc, effect size"
  ),
  3: T("χ² ou Fisher, V de Cramér, OR", "χ² or Fisher, Cramér's V, OR"),
  4: T("IC de Wilson", "Wilson CI"),
  5: T("Effectifs et pourcentages par sous-catégorie", "Counts and percentages by sub-category"),
  7: T("Effectifs et pourcentages par variable", "Counts and percentages by variable"),
  8: T("Pearson ou Spearman, matrice", "Pearson or Spearman, matrix"),
  9: T(
    "OR bruts et ajustés, Wald, rapport de vraisemblance, calibration, AUC",
    "Crude and adjusted ORs, Wald, likelihood ratio, calibration, AUC"
  ),
  10: T("Lin, Bland-Altman, kappa, accord dans une tolérance", "Lin, Bland-Altman, kappa, agreement within a tolerance"),
  11: T(
    "t apparié, Wilcoxon, McNemar, Cochran, Friedman, ANOVA répétée, modèle mixte",
    "Paired t, Wilcoxon, McNemar, Cochran, Friedman, repeated-measures ANOVA, mixed model"
  ),
  12: T("Kaplan-Meier, log-rank, Cox, Schoenfeld, C de Harrell", "Kaplan-Meier, log-rank, Cox, Schoenfeld, Harrell's C"),
  13: T("AUC (DeLong), comparaison appariée, Youden, Se, Sp, VPP, VPN", "AUC (DeLong), paired comparison, Youden, Se, Sp, PPV, NPV"),
  14: T("Coefficients ou rapports de taux, R², VIF", "Coefficients or rate ratios, R², VIF"),
  15: T("Appariement, IPTW, overlap, stratification, AIPW, E-value", "Matching, IPTW, overlap, stratification, AIPW, E-value"),
  16: T("Pas à pas, lasso et elastic net, RFE, stabilité", "Stepwise, lasso and elastic net, RFE, stability"),
  17: T(
    "Pénalisé, Firth, forêt aléatoire, boosting ; AUC, Brier, calibration, SHAP",
    "Penalised, Firth, random forest, boosting; AUC, Brier, calibration, SHAP"
  ),
  18: T("k-means, hiérarchique, PAM, GMM, DBSCAN ; ACP, UMAP", "k-means, hierarchical, PAM, GMM, DBSCAN; PCA, UMAP"),
  19: T("Test de Little, MICE, règles de Rubin", "Little's test, MICE, Rubin's rules"),
  20: T("Effet par sous-groupe, test d'interaction, forest plot", "Effect by subgroup, interaction test, forest plot"),
  21: T("Win ratio, win odds, bénéfice net, DOOR", "Win ratio, win odds, net benefit, DOOR"),
  22: T("Pente aléatoire, GEE, mixte logistique", "Random slope, GEE, mixed logistic"),
  23: T(
    "Moyennes, proportions, survie, corrélation, précision, non-infériorité",
    "Means, proportions, survival, correlation, precision, non-inferiority"
  )
});
const SAP_FT = () => ({
  1: T(
    "Pour juger la forme de la distribution avant de choisir le test.",
    "To judge the shape of the distribution before choosing the test."
  ),
  2: T(
    "Boîtes avec points individuels plutôt que barres ± ET, qui cachent la distribution.",
    "Boxes with individual points rather than bars ± SD, which hide the distribution."
  ),
  3: T("Préciser effectifs ou pourcentages, et le dénominateur.", "State counts or percentages, and the denominator."),
  4: T("Deux à quatre modalités au plus ; au-delà, préférer les barres.", "Two to four categories at most; beyond, prefer bars."),
  5: T("Lisible jusqu'à environ huit axes sur une même échelle.", "Readable up to about eight axes on one scale."),
  6: T("Montre les changements de catégorie d'un temps à l'autre.", "Shows category changes between time points."),
  7: T("Échelle de couleur lisible aussi en niveaux de gris.", "Colour scale also readable in greyscale."),
  8: T("Toujours regarder le nuage avant de lire un coefficient.", "Always look at the scatter before reading a coefficient."),
  9: T(
    "Afficher le biais, les limites d'agrément et l'écart cliniquement acceptable.",
    "Show the bias, limits of agreement and the clinically acceptable difference."
  ),
  10: T("Échelle logarithmique pour OR et HR, ligne de non-effet à 1.", "Log scale for OR and HR, no-effect line at 1."),
  12: T(
    "Repère les manquants concentrés sur certains patients ou variables.",
    "Spots missing data concentrated in some patients or variables."
  ),
  14: T("Trajectoires individuelles en fond, moyenne au premier plan.", "Individual trajectories in the background, mean in front."),
  15: T("Effectifs à risque sous la courbe, censures marquées, IC.", "Numbers at risk under the curve, censoring marks, CI."),
  16: T("Diagonale de référence, AUC et IC dans la légende.", "Reference diagonal, AUC and CI in the legend."),
  17: T(
    "Ligne à 0,1 : toutes les DMS après ajustement doivent passer dessous.",
    "Line at 0.1: all SMDs after adjustment should fall below it."
  ),
  18: T("Un faible recouvrement signale un problème de positivité.", "Poor overlap signals a positivity problem."),
  19: T(
    "Éligibles, exclus avec motifs, analysés : selon CONSORT, STROBE ou STARD.",
    "Eligible, excluded with reasons, analysed: per CONSORT, STROBE or STARD."
  ),
  20: T(
    "Selon l'analyse : calibration, courbe de décision, SHAP, dendrogramme, forest plot des sous-groupes.",
    "Depending on the analysis: calibration, decision curve, SHAP, dendrogram, subgroup forest plot."
  )
});
const SAP_IC = {
  1: [8, 16, 26, 31, 21, 11, 5]
    .map((h, i) => `<rect x="${5 + i * 8}" y="${38 - h}" width="7" height="${h}" class="${i === 3 ? "y" : "f"}"/>`)
    .join(""),
  2:
    '<path class="s" d="M20 6v8M20 28v6M15 6h10M15 34h10"/><rect x="13" y="14" width="14" height="14" class="y"/><path class="s" d="M13 21h14M44 10v6M44 26v8M39 10h10M39 34h10"/><rect x="37" y="16" width="14" height="10" fill="none" stroke="currentColor" stroke-width="1.6"/><path class="s" d="M37 20h14"/>' +
    [
      [10, 18],
      [24, 25],
      [11, 30],
      [30, 12],
      [40, 30],
      [50, 20],
      [46, 13],
      [36, 24]
    ]
      .map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="1.6" class="f"/>`)
      .join(""),
  3: '<rect x="9" y="14" width="12" height="24" class="f"/><rect x="26" y="6" width="12" height="32" class="y"/><rect x="43" y="22" width="12" height="16" class="f"/>',
  4: '<circle cx="32" cy="21" r="15" class="f"/><path d="M32 21V6a15 15 0 0 1 14.3 19.6Z" class="y"/>',
  5: '<polygon points="32,4 48,14 48,30 32,38 16,30 16,14" class="s"/><polygon points="32,10 43,17 40,28 32,32 22,27 21,16" class="y"/>',
  6: '<rect x="6" y="5" width="6" height="14" class="f"/><rect x="6" y="22" width="6" height="14" class="f"/><rect x="52" y="5" width="6" height="20" class="f"/><rect x="52" y="28" width="6" height="8" class="f"/><path d="M12 5C32 5 32 5 52 5V15C32 15 32 22 12 22Z" class="y" opacity=".9"/><path class="s" d="M12 19C32 19 32 26 52 26M12 36C32 36 32 36 52 36"/>',
  7:
    [...Array(15)]
      .map(
        (_, i) =>
          `<rect x="${6 + (i % 5) * 11}" y="${4 + Math.floor(i / 5) * 11}" width="10" height="10" class="f" opacity="${[0.2, 0.5, 0.9, 0.35, 0.7, 0.6, 0.15, 0.4, 0.95, 0.3, 0.8, 0.45, 0.25, 0.65, 0.1][i]}"/>`
      )
      .join("") + '<rect x="28" y="15" width="10" height="10" class="y"/>',
  8:
    [
      [10, 32],
      [16, 28],
      [20, 30],
      [24, 22],
      [30, 24],
      [34, 18],
      [40, 17],
      [44, 12],
      [50, 10],
      [54, 8],
      [27, 27],
      [47, 15]
    ]
      .map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="2" class="f"/>`)
      .join("") + '<path d="M6 34L58 6" stroke="currentColor" stroke-width="1.6"/><circle cx="34" cy="18" r="2.6" class="y"/>',
  9:
    '<path class="t" d="M4 9h56M4 33h56"/><path d="M4 21h56" stroke="currentColor" stroke-width="1.6"/>' +
    [
      [10, 18],
      [16, 25],
      [22, 15],
      [28, 23],
      [34, 19],
      [40, 27],
      [46, 14],
      [52, 22],
      [56, 30],
      [19, 29]
    ]
      .map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="2" class="f"/>`)
      .join("") +
    '<circle cx="46" cy="14" r="2.6" class="y"/>',
  10:
    '<path d="M32 3v36" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2"/>' +
    [
      [9, 22, 34],
      [17, 30, 48],
      [25, 14, 30],
      [33, 36, 54]
    ]
      .map(
        (r, i) =>
          `<path class="s" d="M${r[1]} ${r[0]}H${r[2]}"/><rect x="${(r[1] + r[2]) / 2 - 3}" y="${r[0] - 3}" width="6" height="6" class="${i === 1 ? "y" : "f"}"/>`
      )
      .join(""),
  12: [...Array(32)]
    .map((_, i) => {
      const m = [3, 9, 10, 19, 22, 27, 28].includes(i);
      return `<rect x="${5 + (i % 8) * 7}" y="${5 + Math.floor(i / 8) * 8}" width="6" height="7" class="${m ? "y" : "f"}" opacity="${m ? 1 : 0.22}"/>`;
    })
    .join(""),
  14: '<path class="s" opacity=".4" d="M6 30L22 24L38 26L56 14M6 22L22 20L38 12L56 10M6 34L22 30L38 32L56 26"/><path d="M6 28L22 24L38 22L56 16" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="56" cy="16" r="3" class="y"/>',
  15: '<path class="s" d="M5 5H16V10H27V14H38V20H50V24H59"/><path d="M5 5H12V13H20V20H31V27H44V32H59" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 2"/><path class="s" d="M5 38H59"/><rect x="21" y="8" width="2" height="4" class="y"/>',
  16: '<path class="t" d="M6 38L58 4"/><path d="M6 38C8 16 22 7 58 4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 38V4M6 38H58" class="s" opacity=".6"/><circle cx="16" cy="12" r="3" class="y"/>',
  17:
    '<path d="M24 3v36" class="t"/>' +
    [8, 16, 24, 32]
      .map(
        (y, i) =>
          `<circle cx="${[44, 52, 38, 48][i]}" cy="${y}" r="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="${[12, 18, 9, 15][i]}" cy="${y}" r="2.8" class="${i === 0 ? "y" : "f"}"/>`
      )
      .join(""),
  18: '<path d="M4 38C16 38 18 8 28 8S40 38 52 38" class="s"/><path d="M12 38C24 38 28 14 38 14S52 38 60 38Z" class="y" opacity=".85"/>',
  19: '<rect x="20" y="3" width="24" height="8" class="f"/><rect x="20" y="17" width="24" height="8" class="y"/><rect x="20" y="31" width="24" height="8" class="f"/><path class="s" d="M32 11v6M32 25v6M44 21h8"/><rect x="52" y="17" width="9" height="8" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  20:
    '<path class="t" d="M6 38L58 4"/><path d="M6 36C18 30 24 22 32 18S48 8 58 6" fill="none" stroke="currentColor" stroke-width="2"/>' +
    [
      [12, 33],
      [22, 27],
      [32, 19],
      [42, 12],
      [52, 7]
    ]
      .map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="2.6" class="${i === 2 ? "y" : "f"}"/>`)
      .join("")
};

/* ---------- Références : [r = grille de rédaction | m = méthodologie, nom, citation, lien, recherche PubMed, apport] ---------- */
const SAP_RF = () => ({
  sampl: [
    "r",
    "SAMPL",
    "Lang TA, Altman DG. Basic statistical reporting for articles published in biomedical journals: the SAMPL guidelines. 2013.",
    "",
    "SAMPL guidelines Lang Altman statistical reporting",
    T(
      "Décrire chaque test et ses conditions, le logiciel, et donner les effets avec leur IC 95 % plutôt que p seul.",
      "Describe each test and its assumptions, the software, and give effects with their 95% CI rather than p alone."
    )
  ],
  consort: [
    "r",
    "CONSORT 2025",
    "Hopewell S et al. BMJ 2025;389:e081123.",
    "https://doi.org/10.1136/bmj-2024-081123",
    "",
    T(
      "Diagramme de flux, analyse en intention de traiter, pas de tests sur les caractéristiques initiales.",
      "Flow diagram, intention-to-treat analysis, no tests on baseline characteristics."
    )
  ],
  spirit: [
    "r",
    "SPIRIT 2025",
    "Chan AW et al. SPIRIT 2025 statement: updated guideline for protocols of randomised trials. BMJ 2025.",
    "",
    "SPIRIT 2025 statement protocols randomised trials",
    T(
      "Le protocole décrit le plan d'analyse et le calcul du nombre de sujets.",
      "The protocol describes the analysis plan and the sample size calculation."
    )
  ],
  strobe: [
    "r",
    "STROBE",
    "von Elm E et al. Lancet 2007;370:1453-7.",
    "https://doi.org/10.1016/S0140-6736(07)61602-X",
    "",
    T(
      "Décrire la gestion de la confusion et des données manquantes, et le diagramme de flux.",
      "Describe how confounding and missing data are handled, and the flow diagram."
    )
  ],
  stard: [
    "r",
    "STARD 2015",
    "Bossuyt PM et al. BMJ 2015;351:h5527.",
    "https://doi.org/10.1136/bmj.h5527",
    "",
    T(
      "Test de référence, seuil prédéfini ou non, tableau croisé et diagramme de flux.",
      "Reference standard, prespecified cut-off or not, cross-tabulation and flow diagram."
    )
  ],
  tripod: [
    "r",
    "TRIPOD+AI",
    "Collins GS et al. BMJ 2024;385:e078378.",
    "https://doi.org/10.1136/bmj-2023-078378",
    "",
    T(
      "Remplace TRIPOD 2015, pour la régression comme pour l'apprentissage automatique : effectif, validation, calibration.",
      "Replaces TRIPOD 2015, for regression and machine learning alike: sample size, validation, calibration."
    )
  ],
  grras: [
    "r",
    "GRRAS",
    "Kottner J et al. Guidelines for Reporting Reliability and Agreement Studies. J Clin Epidemiol 2011;64:96-106.",
    "",
    "Guidelines for Reporting Reliability and Agreement Studies GRRAS",
    T(
      "Décrire mesureurs et sujets, et l'écart acceptable fixé à l'avance.",
      "Describe raters and subjects, and the acceptable difference set in advance."
    )
  ],
  gamble: [
    "m",
    T("Contenu d'un plan d'analyse", "Content of an analysis plan"),
    "Gamble C et al. Guidelines for the content of statistical analysis plans in clinical trials. JAMA 2017;318:2337-43.",
    "",
    "Guidelines for the content of statistical analysis plans in clinical trials",
    T(
      "Plan daté avant l'analyse : critères, tests, manquants, analyses de sensibilité.",
      "Plan dated before analysis: endpoints, tests, missing data, sensitivity analyses."
    )
  ],
  ich: [
    "m",
    "ICH E9 / E9(R1)",
    T(
      "ICH E9, Statistical principles for clinical trials (1998) ; addendum E9(R1) sur les estimands (2019).",
      "ICH E9, Statistical principles for clinical trials (1998); E9(R1) addendum on estimands (2019)."
    ),
    "https://www.ich.org/page/efficacy-guidelines",
    "",
    T(
      "Définir l'estimand (population, critère, événements intercurrents) et fixer l'analyse à l'avance.",
      "Define the estimand (population, endpoint, intercurrent events) and fix the analysis in advance."
    )
  ],
  asa: [
    "m",
    T("Déclaration de l'ASA sur les p-values", "ASA statement on p-values"),
    "Wasserstein RL, Lazar NA. Am Stat 2016;70:129-33.",
    "",
    "ASA statement on p-values context process purpose",
    T(
      "Une p-value ne mesure ni la taille ni l'importance clinique d'un effet : le plan rapporte toujours une taille d'effet.",
      "A p-value measures neither the size nor the clinical importance of an effect: the plan always reports an effect size."
    )
  ],
  welch: [
    "m",
    T("Welch par défaut", "Welch by default"),
    "Delacre M, Lakens D, Leys C. Int Rev Soc Psychol 2017;30:92-101.",
    "",
    "",
    T(
      "Le test de Welch reste valide quand les variances diffèrent : d'où le choix Student ou Welch selon Levene.",
      "Welch's test remains valid when variances differ: hence Student or Welch according to Levene."
    )
  ],
  weiss: [
    "m",
    T("Au-delà des barres ± ET", "Beyond bar graphs"),
    "Weissgerber TL et al. PLoS Biol 2015;13:e1002128.",
    "",
    "Beyond bar and line graphs time for a new data presentation paradigm",
    T(
      "Montrer les données individuelles d'une variable continue (boîtes et points).",
      "Show the individual data of a continuous variable (boxes and points)."
    )
  ],
  matthews: [
    "m",
    T("Mesures répétées", "Repeated measures"),
    "Matthews JNS et al. Analysis of serial measurements in medical research. BMJ 1990;300:230-5.",
    "",
    "Analysis of serial measurements in medical research",
    T(
      "Ne pas multiplier les tests temps par temps ; analyser la trajectoire.",
      "Do not test time point by time point; analyse the trajectory."
    )
  ],
  kmunicate: [
    "m",
    "KMunicate",
    "Morris TP et al. BMJ Open 2019;9:e030215.",
    "",
    "KMunicate Kaplan-Meier plots proposals",
    T("Courbes de Kaplan-Meier avec IC et effectifs à risque.", "Kaplan-Meier curves with CI and numbers at risk.")
  ],
  schoen: [
    "m",
    T("Risques proportionnels", "Proportional hazards"),
    "Grambsch PM, Therneau TM. Biometrika 1994;81:515-26.",
    "",
    "",
    T("Vérifier l'hypothèse du modèle de Cox par les résidus de Schoenfeld.", "Check the Cox model assumption with Schoenfeld residuals.")
  ],
  pocock: [
    "m",
    "Win ratio",
    "Pocock SJ et al. Eur Heart J 2012;33:176-82.",
    "",
    "Pocock win ratio composite endpoints clinical priorities",
    T(
      "Analyser un critère hiérarchique en respectant l'ordre de gravité.",
      "Analyse a hierarchical endpoint respecting the order of severity."
    )
  ],
  ema: [
    "m",
    T("Ajustement dans les essais (EMA)", "Adjustment in trials (EMA)"),
    "EMA. Guideline on adjustment for baseline covariates in clinical trials. EMA/CHMP/295050/2013, 2015.",
    "",
    "",
    T(
      "Covariables d'ajustement prédéfinies, dont les facteurs de stratification.",
      "Prespecified adjustment covariates, including stratification factors."
    )
  ],
  heinze: [
    "m",
    T("Sélection de variables", "Variable selection"),
    "Heinze G, Wallisch C, Dunkler D. Biom J 2018;60:431-49.",
    "",
    "Variable selection a review and recommendations for the practicing statistician",
    T(
      "Choisir les variables sur des connaissances a priori ; la sélection pas à pas biaise les coefficients.",
      "Choose variables on prior knowledge; stepwise selection biases coefficients."
    )
  ],
  hernan: [
    "m",
    T("Essai cible émulé", "Target trial emulation"),
    "Hernán MA, Robins JM. Am J Epidemiol 2016;183:758-64.",
    "",
    "Using big data to emulate a target trial when a randomized trial is not available",
    T(
      "Formuler la comparaison comme un essai : éligibilité, temps zéro, exposition.",
      "Frame the comparison as a trial: eligibility, time zero, exposure."
    )
  ],
  austin: [
    "m",
    T("Score de propension", "Propensity score"),
    "Austin PC. Multivariate Behav Res 2011;46:399-424.",
    "",
    "An introduction to propensity score methods for reducing the effects of confounding in observational studies",
    T("Juger l'équilibre par les DMS (< 0,1), pas par des tests.", "Judge balance by SMDs (< 0.1), not by tests.")
  ],
  evalue: [
    "m",
    "E-value",
    "VanderWeele TJ, Ding P. Ann Intern Med 2017;167:268-74.",
    "",
    "Sensitivity analysis in observational research introducing the E-value",
    T(
      "Force qu'aurait dû avoir un facteur de confusion non mesuré pour annuler l'effet.",
      "Strength an unmeasured confounder would need to explain away the effect."
    )
  ],
  peduzzi: [
    "m",
    T("Événements par variable", "Events per variable"),
    "Peduzzi P et al. J Clin Epidemiol 1996;49:1373-9.",
    "",
    "Peduzzi simulation study number of events per variable logistic regression",
    T("Environ 10 événements par variable du modèle.", "About 10 events per model variable.")
  ],
  firth: [
    "m",
    T("Régression de Firth", "Firth regression"),
    "Heinze G, Schemper M. Stat Med 2002;21:2409-19.",
    "",
    "A solution to the problem of separation in logistic regression",
    T("Corrige le biais et la séparation quand les événements sont rares.", "Corrects bias and separation when events are rare.")
  ],
  ba: [
    "m",
    "Bland-Altman",
    "Bland JM, Altman DG. Lancet 1986;1:307-10.",
    "",
    "Statistical methods for assessing agreement between two methods of clinical measurement",
    T("Biais et limites d'agrément, à la place de la corrélation.", "Bias and limits of agreement, instead of correlation.")
  ],
  lin: [
    "m",
    T("Concordance de Lin", "Lin's concordance"),
    "Lin LI. Biometrics 1989;45:255-68.",
    "",
    "A concordance correlation coefficient to evaluate reproducibility",
    T("Un indice unique d'accord entre deux mesures continues.", "A single agreement index between two continuous measurements.")
  ],
  cohen: [
    "m",
    "Kappa",
    "Cohen J. Educ Psychol Meas 1960;20:37-46.",
    "",
    "",
    T(
      "Accord entre lecteurs corrigé du hasard ; il dépend de la prévalence.",
      "Inter-rater agreement corrected for chance; it depends on prevalence."
    )
  ],
  delong: [
    "m",
    T("AUC et DeLong", "AUC and DeLong"),
    "DeLong ER et al. Biometrics 1988;44:837-45.",
    "",
    "Comparing the areas under two or more correlated receiver operating characteristic curves",
    T("IC de l'AUC et comparaison de deux AUC sur les mêmes patients.", "CI of the AUC and comparison of two AUCs in the same patients.")
  ],
  riley: [
    "m",
    T("Effectif d'un modèle de prédiction", "Sample size of a prediction model"),
    "Riley RD et al. BMJ 2020;368:m441.",
    "",
    "Calculating the sample size required for developing a clinical prediction model",
    T("Calculer le nombre de sujets pour limiter le sur-ajustement.", "Calculate the sample size to limit overfitting.")
  ],
  calib: [
    "m",
    "Calibration",
    "Van Calster B et al. BMC Med 2019;17:230.",
    "",
    "Calibration the Achilles heel of predictive analytics",
    T("Courbe, pente et intercept de calibration, pas seulement l'AUC.", "Calibration curve, slope and intercept, not only the AUC.")
  ],
  vickers: [
    "m",
    T("Courbe de décision", "Decision curve"),
    "Vickers AJ, Elkin EB. Med Decis Making 2006;26:565-74.",
    "",
    "Decision curve analysis a novel method for evaluating prediction models",
    T("Utilité clinique (bénéfice net) selon le seuil de décision.", "Clinical utility (net benefit) by decision threshold.")
  ],
  rousseeuw: [
    "m",
    "Silhouette",
    "Rousseeuw PJ. J Comput Appl Math 1987;20:53-65.",
    "",
    "",
    T("Choisir et juger le nombre de groupes.", "Choose and judge the number of groups.")
  ],
  hennig: [
    "m",
    T("Stabilité des groupes", "Cluster stability"),
    "Hennig C. Comput Stat Data Anal 2007;52:258-71.",
    "",
    "",
    T("Vérifier par bootstrap que les groupes se reproduisent.", "Check by bootstrap that the groups reproduce.")
  ],
  brown: [
    "m",
    T("IC d'une proportion", "CI of a proportion"),
    "Brown LD, Cai TT, DasGupta A. Stat Sci 2001;16:101-33.",
    "",
    "",
    T("IC de Wilson plutôt que Wald.", "Wilson CI rather than Wald.")
  ],
  wang: [
    "m",
    T("Sous-groupes", "Subgroups"),
    "Wang R et al. N Engl J Med 2007;357:2189-94.",
    "",
    "Statistics in medicine reporting of subgroup analyses in clinical trials",
    T(
      "Tests d'interaction, sous-groupes prédéfinis, interprétation prudente.",
      "Interaction tests, prespecified subgroups, cautious interpretation."
    )
  ],
  holm: [
    "m",
    T("Méthode de Holm", "Holm's method"),
    "Holm S. Scand J Stat 1979;6:65-70.",
    "",
    "",
    T("Contrôle du risque d'au moins un faux positif.", "Controls the risk of at least one false positive.")
  ],
  bh: [
    "m",
    "Benjamini-Hochberg",
    "Benjamini Y, Hochberg Y. J R Stat Soc B 1995;57:289-300.",
    "",
    "",
    T("Contrôle de la proportion de fausses découvertes.", "Controls the false discovery rate.")
  ],
  sterne: [
    "m",
    T("Imputation multiple", "Multiple imputation"),
    "Sterne JAC et al. BMJ 2009;338:b2393.",
    "",
    "Multiple imputation for missing data in epidemiological and clinical research potential and pitfalls",
    T("Imputation multiple et rapport transparent des manquants.", "Multiple imputation and transparent reporting of missing data.")
  ],
  little: [
    "m",
    T("Test MCAR", "MCAR test"),
    "Little RJA. J Am Stat Assoc 1988;83:1198-202.",
    "",
    "",
    T("Tester si les manquants sont complètement aléatoires.", "Test whether data are missing completely at random.")
  ]
});

/* ---------- Construction du plan (étapes, références, phrases Méthodes, points de vigilance) ---------- */
function sapBuild(a) {
  const QM = sapQM();
  const P0 = { S: [], R: new Set(["sampl", "asa"]), M: [], W: [] };
  const st = o => P0.S.push(o),
    R = (...x) => x.forEach(i => P0.R.add(i)),
    M = s => P0.M.push(s),
    W = s => P0.W.push(s);
  const lab = (id, v) => {
    const o = QM[id].o(a).find(x => x[0] === v);
    return o ? o[1] : v;
  };
  if (!a.obj) return P0;
  const YL = {
    quanti: T("quantitative continue", "continuous quantitative"),
    binaire: T("binaire", "binary"),
    multi: T("qualitative à 3 modalités ou plus", "categorical with 3 or more levels"),
    surv: T("délai jusqu'à un événement", "time to event"),
    count: T("comptage d'événements", "event count"),
    hier: T("critère hiérarchique composite", "hierarchical composite")
  };
  const DL = {
    rct: T("Essai randomisé", "Randomised trial"),
    cohorte: T("Étude de cohorte", "Cohort study"),
    cc: T("Étude cas-témoins", "Case-control study"),
    trans: T("Étude transversale", "Cross-sectional study")
  };
  const objO = QM.obj.o(a).find(x => x[0] === a.obj);
  st({ q: "obj", k: T("Question", "Question"), m: objO[1], d: objO[2] });
  let G = "";
  if (a.obj === "diag") {
    G = "STARD 2015";
    R("stard");
  } else if (a.obj === "pred") {
    G = "TRIPOD+AI";
    R("tripod");
  } else if (a.obj === "accord") {
    G = "GRRAS";
    R("grras");
  } else if (a.obj === "clust") {
    G = "STROBE";
    R("strobe");
  } else if (a.design === "rct") {
    G = "CONSORT 2025";
    R("consort", "ich");
    if (a.stage === "proto") R("spirit");
  } else if (a.design) {
    G = "STROBE";
    R("strobe");
    if (a.obj === "comp") R("hernan");
  }
  if (a.stage === "proto") R("gamble");
  const dn = a.design
    ? DL[a.design]
    : {
        diag: T("Étude de performance diagnostique", "Diagnostic accuracy study"),
        pred: T("Cohorte de développement d'un modèle", "Model development cohort"),
        accord: T("Étude d'accord : mêmes sujets, deux mesures", "Agreement study: same subjects, two measurements"),
        clust: T("Étude observationnelle exploratoire", "Exploratory observational study")
      }[a.obj];
  if (dn)
    st({
      q: a.design ? "design" : null,
      k: T("Schéma et grille de rédaction", "Design and reporting guideline"),
      m: dn,
      d:
        T("Rédaction selon ", "Reported per ") +
        G +
        (a.design === "rct" ? T(". Analyse principale en intention de traiter.", ". Primary analysis by intention to treat.") : "."),
      f: [19]
    });
  if (a.design === "cc")
    W(
      T(
        "Cas-témoins : seul l'odds ratio est interprétable, ni risque relatif ni prévalence.",
        "Case-control: only the odds ratio is interpretable, neither relative risk nor prevalence."
      )
    );
  if (!dn) return P0;
  let dd;
  if (a.design === "rct")
    dd = T(
      "Par bras, sans p-value : après randomisation, une différence initiale est due au hasard (CONSORT). Différences standardisées en option.",
      "By arm, without p-values: after randomisation, a baseline difference is due to chance (CONSORT). Standardised differences optional."
    );
  else if (a.obj === "comp")
    dd = T(
      "Par groupe, avec p (choix automatique du test) et différences standardisées (DMS).",
      "By group, with p (automatic test choice) and standardised mean differences (SMD)."
    );
  else if (a.obj === "diag")
    dd = T("Selon le statut au test de référence : malades et non-malades.", "By reference standard status: diseased and non-diseased.");
  else if (a.obj === "clust")
    dd = T(
      "Puis un Tableau 1 par groupe obtenu, pour décrire chaque profil.",
      "Then a Table 1 by resulting group, to describe each profile."
    );
  else dd = T("Moyenne ± ET ou médiane [IQR] selon la distribution, n (%).", "Mean ± SD or median [IQR] depending on distribution, n (%).");
  st({
    k: T("Description", "Description"),
    m: T("Tableau 1 et diagramme de flux", "Table 1 and flow diagram"),
    d: dd,
    t: [1, 7],
    f: [19, 12]
  });
  M(
    T(
      "Les variables quantitatives sont décrites par leur moyenne ± écart-type ou leur médiane [intervalle interquartile] selon leur distribution, et les variables qualitatives par leurs effectifs et pourcentages.",
      "Quantitative variables are described by their mean ± standard deviation or median [interquartile range] depending on their distribution, and categorical variables by counts and percentages."
    )
  );
  if (a.design === "rct")
    M(
      T(
        "Conformément à CONSORT, les caractéristiques initiales des bras ne sont pas comparées par des tests statistiques.",
        "In line with CONSORT, baseline characteristics of the arms are not compared with statistical tests."
      )
    );

  /* ---- comparer ---- */
  if (a.obj === "comp" && a.yType) {
    const y = a.yType,
      pr = a.paired === "paired",
      k3 = a.k === "3";
    const kL = a.k
      ? pr
        ? k3
          ? T("3 temps de mesure ou plus", "3 or more time points")
          : T("2 temps de mesure", "2 time points")
        : k3
          ? T("3 groupes ou plus", "3 or more groups")
          : T("2 groupes", "2 groups")
      : "";
    st({
      q: "yType",
      k: T("Critère de jugement principal", "Primary endpoint"),
      m: T("Variable ", "Variable: ") + YL[y],
      d:
        [
          a.paired
            ? pr
              ? T("Mesures appariées ou répétées", "Paired or repeated measurements")
              : T("Groupes indépendants", "Independent groups")
            : "",
          kL
        ]
          .filter(Boolean)
          .join(" · ") || null
    });
    if (y === "quanti" && a.norm) {
      const nm = a.norm;
      let par,
        np,
        ph = null,
        es,
        tb,
        fg,
        pM,
        nM,
        lev = null;
      if (!pr && !k3) {
        par = T("Test t de Student ou de Welch", "Student's or Welch's t test");
        np = T("Test de Mann-Whitney", "Mann-Whitney test");
        lev = ["Student", "Welch"];
        es = T(
          "différence de moyennes (IC 95 %), d de Cohen ou corrélation rang-bisériale",
          "mean difference (95% CI), Cohen's d or rank-biserial correlation"
        );
        tb = [2];
        fg = [2, 1];
        pM = T(
          "le test t de Student, ou de Welch si les variances diffèrent (test de Levene centré sur la médiane)",
          "Student's t test, or Welch's if variances differ (median-centred Levene test)"
        );
        nM = T("le test de Mann-Whitney", "the Mann-Whitney test");
        R("welch", "weiss");
      } else if (!pr) {
        par = T("ANOVA ou ANOVA de Welch", "ANOVA or Welch's ANOVA");
        np = T("Test de Kruskal-Wallis", "Kruskal-Wallis test");
        lev = ["ANOVA", T("ANOVA de Welch", "Welch's ANOVA")];
        ph = T(
          "Tukey après ANOVA, Games-Howell après ANOVA de Welch, Dunn après Kruskal-Wallis",
          "Tukey after ANOVA, Games-Howell after Welch's ANOVA, Dunn after Kruskal-Wallis"
        );
        es = T("η² ou ε²", "η² or ε²");
        tb = [2];
        fg = [2, 1];
        pM = T(
          "une ANOVA à un facteur, ou une ANOVA de Welch si les variances diffèrent (test de Levene), suivie de comparaisons de Tukey ou de Games-Howell",
          "one-way ANOVA, or Welch's ANOVA if variances differ (Levene test), followed by Tukey or Games-Howell comparisons"
        );
        nM = T("le test de Kruskal-Wallis suivi du test de Dunn", "the Kruskal-Wallis test followed by Dunn's test");
        R("welch", "weiss");
      } else if (!k3) {
        par = T("Test t apparié", "Paired t test");
        np = T("Test de Wilcoxon signé", "Wilcoxon signed-rank test");
        es = T("différence moyenne appariée (IC 95 %)", "mean paired difference (95% CI)");
        tb = [11];
        fg = [14, 1];
        pM = T("le test t apparié", "the paired t test");
        nM = T("le test des rangs signés de Wilcoxon", "the Wilcoxon signed-rank test");
        R("matthews");
      } else {
        par = T("ANOVA à mesures répétées", "Repeated-measures ANOVA");
        np = T("Test de Friedman (W de Kendall)", "Friedman test (Kendall's W)");
        ph = T("Comparaisons entre temps deux à deux, corrigées par Holm", "Pairwise comparisons between time points, Holm-corrected");
        es = T("η² partiel ou W de Kendall", "partial η² or Kendall's W");
        tb = [11];
        fg = [14];
        pM = T(
          "une ANOVA à mesures répétées (sphéricité testée par Mauchly, correction de Greenhouse-Geisser)",
          "repeated-measures ANOVA (sphericity tested by Mauchly, Greenhouse-Geisser correction)"
        );
        nM = T("le test de Friedman", "the Friedman test");
        R("matthews", "holm");
      }
      const parB = lev
        ? T(
            `${par} : ${lev[0]} si variances égales (Levene), sinon ${lev[1]}`,
            `${par}: ${lev[0]} if equal variances (Levene), otherwise ${lev[1]}`
          )
        : par + (k3 && pr ? T(", Mauchly puis Greenhouse-Geisser", ", Mauchly then Greenhouse-Geisser") : "");
      if (nm === "nsp")
        st({
          q: "norm",
          k: T("Analyse principale", "Primary analysis"),
          m: T("Test choisi selon la normalité", "Test chosen according to normality"),
          dec: {
            q: pr
              ? T("Shapiro-Wilk sur les différences", "Shapiro-Wilk on the differences")
              : T("Shapiro-Wilk dans chaque groupe", "Shapiro-Wilk in each group"),
            b: [
              [T("Normale", "Normal"), parB],
              [T("Non normale", "Not normal"), np]
            ]
          },
          e: es,
          t: tb,
          f: fg
        });
      else if (nm === "oui")
        st({
          q: "norm",
          k: T("Analyse principale", "Primary analysis"),
          m: par,
          d: T("Distribution normale : test paramétrique.", "Normal distribution: parametric test."),
          dec: lev
            ? {
                q: T("Levene (Brown-Forsythe)", "Levene (Brown-Forsythe)"),
                b: [
                  [T("Variances égales", "Equal variances"), lev[0]],
                  [T("Variances inégales", "Unequal variances"), lev[1]]
                ]
              }
            : null,
          e: es,
          t: tb,
          f: fg
        });
      else
        st({
          q: "norm",
          k: T("Analyse principale", "Primary analysis"),
          m: np,
          d: T("Distribution non normale : test fondé sur les rangs.", "Non-normal distribution: rank-based test."),
          e: es,
          t: tb,
          f: fg
        });
      if (nm === "nsp")
        M(
          T(
            `La normalité est évaluée par le test de Shapiro-Wilk ${pr ? "sur les différences" : "dans chaque groupe"} ; le critère principal est comparé par ${pM} en cas de distribution normale, et par ${nM} sinon.`,
            `Normality is assessed with the Shapiro-Wilk test ${pr ? "on the differences" : "in each group"}; the primary endpoint is compared with ${pM} if normally distributed, and with ${nM} otherwise.`
          )
        );
      else
        M(
          T(
            `Le critère principal est comparé par ${nm === "oui" ? pM : nM}.`,
            `The primary endpoint is compared with ${nm === "oui" ? pM : nM}.`
          )
        );
      M(T(`La taille d'effet est rapportée (${es}).`, `The effect size is reported (${es}).`));
      if (ph)
        st({
          q: "k",
          k: T("Comparaisons deux à deux", "Pairwise comparisons"),
          m: ph,
          d: T("Uniquement si le test global est significatif.", "Only if the global test is significant.")
        });
      if (pr && k3) {
        st({
          k: T("Si visites manquantes ou temps irréguliers", "If missed visits or irregular times"),
          m: T("Modèle linéaire mixte (REML)", "Linear mixed model (REML)"),
          d: T(
            "Intercept aléatoire par patient, pente aléatoire si besoin ; garde les patients incomplets. ICC.",
            "Random intercept per patient, random slope if needed; keeps incomplete patients. ICC."
          ),
          t: [22]
        });
        M(
          T(
            "En cas de visites manquantes, un modèle linéaire mixte avec intercept aléatoire patient est utilisé.",
            "With missed visits, a linear mixed model with a patient random intercept is used."
          )
        );
      }
    }
    if (sapHas(y, "binaire", "multi") && a.k && a.paired) {
      if (!pr && a.expct) {
        const big = k3 || y === "multi",
          ex = big
            ? T("Fisher-Freeman-Halton (simulation)", "Fisher-Freeman-Halton (simulated)")
            : T("Fisher exact", "Fisher's exact test"),
          es = !big
            ? T("odds ratio (IC 95 %) et différence de proportions", "odds ratio (95% CI) and difference in proportions")
            : T("V de Cramér", "Cramér's V");
        if (a.expct === "nsp")
          st({
            q: "expct",
            k: T("Analyse principale", "Primary analysis"),
            m: T("Test choisi selon les effectifs attendus", "Test chosen according to expected counts"),
            dec: {
              q: T("Effectifs attendus tous ≥ 5 ?", "All expected counts ≥ 5?"),
              b: [
                [T("Oui", "Yes"), T("χ² de Pearson", "Pearson's χ²")],
                [T("Non", "No"), ex]
              ]
            },
            e: es,
            t: [3],
            f: [3]
          });
        else
          st({
            q: "expct",
            k: T("Analyse principale", "Primary analysis"),
            m: a.expct === "oui" ? T("χ² de Pearson", "Pearson's χ²") : ex,
            d:
              a.expct === "oui"
                ? T("Tous les effectifs attendus sont ≥ 5.", "All expected counts are ≥ 5.")
                : T("Au moins un effectif attendu < 5 : test exact.", "At least one expected count < 5: exact test."),
            e: es,
            t: [3],
            f: [3]
          });
        if (y === "multi")
          W(
            T(
              "Si les modalités sont ordonnées (stade I à IV), Mann-Whitney ou Kruskal-Wallis exploitent l'ordre et sont plus puissants que le χ².",
              "If categories are ordered (stage I to IV), Mann-Whitney or Kruskal-Wallis use the order and are more powerful than χ²."
            )
          );
        const fx = big ? "Fisher-Freeman-Halton" : "Fisher";
        M(
          a.expct === "oui"
            ? T(
                "Le critère principal est comparé par le test du χ² de Pearson.",
                "The primary endpoint is compared with Pearson's χ² test."
              )
            : a.expct === "non"
              ? T(
                  `Le critère principal est comparé par le test exact de ${big ? "Fisher-Freeman-Halton (par simulation)" : "Fisher"}.`,
                  `The primary endpoint is compared with ${big ? "the Fisher-Freeman-Halton exact test (simulated)" : "Fisher's exact test"}.`
                )
              : T(
                  `Le critère principal est comparé par le test du χ² de Pearson, ou par le test exact de ${fx} si un effectif attendu est inférieur à 5.`,
                  `The primary endpoint is compared with Pearson's χ² test, or the ${fx} exact test if an expected count is below 5.`
                )
        );
        M(T(`La taille d'effet est rapportée (${es}).`, `The effect size is reported (${es}).`));
      }
      if (pr) {
        if (y === "binaire") {
          st({
            q: "k",
            k: T("Analyse principale", "Primary analysis"),
            m: k3 ? T("Q de Cochran", "Cochran's Q") : T("Test de McNemar", "McNemar test"),
            d:
              T("Variable binaire mesurée ", "Binary variable measured ") +
              (k3 ? T("3 fois ou plus", "3 or more times") : T("2 fois", "twice")) +
              T(" chez les mêmes patients.", " in the same patients."),
            t: [11],
            f: [3, 6]
          });
          M(
            T(
              `Le critère principal est comparé par ${k3 ? "le test Q de Cochran" : "le test de McNemar"}.`,
              `The primary endpoint is compared with ${k3 ? "Cochran's Q test" : "the McNemar test"}.`
            )
          );
        } else {
          st({
            q: "k",
            k: T("Analyse principale", "Primary analysis"),
            m: k3
              ? T("Test de Friedman si modalités ordonnées", "Friedman test if ordered categories")
              : T("Test de Wilcoxon signé si modalités ordonnées", "Wilcoxon signed-rank test if ordered categories"),
            d:
              T(
                "Pour une variable catégorielle répétée : regroupement binaire puis ",
                "For a repeated nominal variable: binary grouping then "
              ) +
              (k3 ? T("Q de Cochran", "Cochran's Q") : "McNemar") +
              ".",
            t: [11],
            f: [6]
          });
          M(
            T(
              `Le critère principal, ordinal, est comparé par ${k3 ? "le test de Friedman" : "le test des rangs signés de Wilcoxon"}.`,
              `The ordinal primary endpoint is compared with ${k3 ? "the Friedman test" : "the Wilcoxon signed-rank test"}.`
            )
          );
        }
        st({
          k: T("Si covariables ou visites manquantes", "If covariates or missed visits"),
          m: T("Modèle mixte logistique ou GEE", "Mixed logistic model or GEE"),
          d: T("Corrélation échangeable ou indépendante pour les GEE.", "Exchangeable or independent correlation for GEE."),
          t: [22]
        });
      }
    }
    if (y === "surv" && a.k) {
      st({
        q: "yType",
        k: T("Analyse principale", "Primary analysis"),
        m: T("Kaplan-Meier et test du log-rank", "Kaplan-Meier and log-rank test"),
        d: T(
          "Médiane de survie et survie à un temps donné avec IC 95 %. Hazard ratio par modèle de Cox (méthode d'Efron pour les ex aequo) ; risques proportionnels vérifiés par les résidus de Schoenfeld.",
          "Median survival and survival at a given time with 95% CI. Hazard ratio by Cox model (Efron method for ties); proportional hazards checked with Schoenfeld residuals."
        ),
        e: T("hazard ratio (IC 95 %)", "hazard ratio (95% CI)"),
        t: [12],
        f: [15]
      });
      R("kmunicate", "schoen");
      M(
        T(
          "Les courbes de survie sont estimées par la méthode de Kaplan-Meier et comparées par le test du log-rank ; le hazard ratio est estimé par un modèle de Cox, dont l'hypothèse des risques proportionnels est vérifiée par les résidus de Schoenfeld.",
          "Survival curves are estimated by the Kaplan-Meier method and compared with the log-rank test; the hazard ratio is estimated by a Cox model, whose proportional hazards assumption is checked with Schoenfeld residuals."
        )
      );
    }
    if (y === "count" && a.k) {
      st({
        q: "yType",
        k: T("Analyse principale", "Primary analysis"),
        m: T("Régression de Poisson", "Poisson regression"),
        dec: {
          q: T("Surdispersion (variance > moyenne) ?", "Overdispersion (variance > mean)?"),
          b: [
            [T("Non", "No"), "Poisson"],
            [T("Oui", "Yes"), T("Binomiale négative", "Negative binomial")]
          ]
        },
        d: T("Durée de suivi en offset si elle varie entre patients.", "Follow-up time as offset if it varies between patients."),
        e: T("rapport de taux (IC 95 %)", "rate ratio (95% CI)"),
        t: [14],
        f: [2]
      });
      M(
        T(
          "Le nombre d'événements est analysé par une régression de Poisson, ou binomiale négative en cas de surdispersion ; l'effet est exprimé en rapport de taux avec son IC 95 %.",
          "The number of events is analysed by Poisson regression, or negative binomial regression if overdispersed; the effect is expressed as a rate ratio with its 95% CI."
        )
      );
    }
    if (y === "hier" && a.k) {
      st({
        q: "yType",
        k: T("Analyse principale", "Primary analysis"),
        m: T("Win ratio, win odds, bénéfice net", "Win ratio, win odds, net benefit"),
        d: T(
          "Chaque patient d'un groupe est comparé à chaque patient de l'autre, critère par critère dans l'ordre de gravité prédéfini. Test de Finkelstein-Schoenfeld ; DOOR en alternative.",
          "Each patient of one group is compared with each patient of the other, outcome by outcome in the predefined order of severity. Finkelstein-Schoenfeld test; DOOR as an alternative."
        ),
        t: [21],
        f: [20]
      });
      R("pocock");
      M(
        T(
          "Le critère hiérarchique est analysé par le win ratio de Pocock (test de Finkelstein-Schoenfeld), complété par le win odds et le bénéfice net de Buyse.",
          "The hierarchical endpoint is analysed by Pocock's win ratio (Finkelstein-Schoenfeld test), complemented by the win odds and Buyse's net benefit."
        )
      );
    }
    const MOD = {
      quanti: pr
        ? T("Modèle linéaire mixte", "Linear mixed model")
        : T("Régression linéaire (ANCOVA si mesure initiale)", "Linear regression (ANCOVA if baseline measurement)"),
      binaire: pr ? T("Modèle mixte logistique ou GEE", "Mixed logistic model or GEE") : T("Régression logistique", "Logistic regression"),
      multi: T("Régression logistique sur un regroupement binaire", "Logistic regression on a binary grouping"),
      surv: T("Modèle de Cox", "Cox model"),
      count: T("Régression de Poisson ou binomiale négative", "Poisson or negative binomial regression"),
      hier: T("Win ratio stratifié", "Stratified win ratio")
    };
    const MT = { quanti: pr ? 22 : 14, binaire: pr ? 22 : 9, multi: 9, surv: 12, count: 14, hier: 21 };
    const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
    if (a.adjR === "none") {
      st({
        q: "adjR",
        k: T("Ajustement", "Adjustment"),
        m: T("Aucun : analyse non ajustée en intention de traiter", "None: unadjusted intention-to-treat analysis"),
        d: T(
          "La randomisation protège de la confusion ; une analyse ajustée peut figurer en sensibilité.",
          "Randomisation protects against confounding; an adjusted analysis may be a sensitivity analysis."
        )
      });
      M(
        T(
          "L'analyse principale est réalisée en intention de traiter, sans ajustement.",
          "The primary analysis is by intention to treat, unadjusted."
        )
      );
    }
    if (a.adjR === "strat") {
      st({
        q: "adjR",
        k: T("Ajustement prédéfini", "Prespecified adjustment"),
        m: MOD[y],
        d: T(
          "Covariables : facteurs de stratification de la randomisation et facteurs pronostiques forts, fixés dans le protocole.",
          "Covariates: randomisation stratification factors and strong prognostic factors, fixed in the protocol."
        ),
        t: [MT[y]]
      });
      R("ema");
      M(
        T(
          `L'analyse principale est réalisée en intention de traiter et ajustée sur les facteurs de stratification et les facteurs pronostiques prédéfinis (${lc(MOD[y])}).`,
          `The primary analysis is by intention to treat, adjusted for stratification and prespecified prognostic factors (${lc(MOD[y])}).`
        )
      );
    }
    if (a.adjO === "none") {
      st({
        q: "adjO",
        k: T("Confusion", "Confounding"),
        m: T("Pas d'ajustement", "No adjustment"),
        d: T("Résultat exploratoire.", "Exploratory result.")
      });
      W(
        T(
          "Comparaison non ajustée en observationnel : le résultat est exposé à la confusion et doit être présenté comme exploratoire.",
          "Unadjusted observational comparison: the result is exposed to confounding and must be presented as exploratory."
        )
      );
    }
    if (a.adjO === "multi") {
      const ME = {
        quanti: T("coefficient ajusté (IC 95 %)", "adjusted coefficient (95% CI)"),
        binaire: T("odds ratio ajusté (IC 95 %)", "adjusted odds ratio (95% CI)"),
        multi: T("odds ratio ajusté (IC 95 %)", "adjusted odds ratio (95% CI)"),
        surv: T("hazard ratio ajusté (IC 95 %)", "adjusted hazard ratio (95% CI)"),
        count: T("rapport de taux ajusté (IC 95 %)", "adjusted rate ratio (95% CI)"),
        hier: T("win ratio stratifié", "stratified win ratio")
      };
      st({
        q: "adjO",
        k: T("Ajustement sur la confusion", "Adjustment for confounding"),
        m: MOD[y] + T(" multivariable", " (multivariable)"),
        d: T(
          "Facteurs de confusion choisis a priori (littérature, DAG), pas de sélection pas à pas. Contrôles : colinéarité (VIF), événements par paramètre.",
          "Confounders chosen a priori (literature, DAG), no stepwise selection. Checks: collinearity (VIF), events per parameter."
        ),
        e: ME[y],
        t: [MT[y]],
        f: sapHas(y, "binaire", "multi", "surv") ? [10] : []
      });
      R("heinze");
      M(
        T(
          `L'effet est ajusté sur les facteurs de confusion choisis a priori, par ${lc(MOD[y])} multivariable ; la colinéarité est contrôlée par le facteur d'inflation de la variance.`,
          `The effect is adjusted for confounders chosen a priori, by multivariable ${lc(MOD[y])}; collinearity is checked by the variance inflation factor.`
        )
      );
    }
    if (a.adjO === "ps") {
      st({
        q: "adjO",
        k: T("Score de propension", "Propensity score"),
        m: T("Pondération IPTW (ATE) ou appariement 1:k (ATT)", "IPTW weighting (ATE) or 1:k matching (ATT)"),
        d: T(
          "Score estimé par régression logistique de l'exposition. Vérifier le recouvrement (positivité) et l'équilibre : toutes les DMS < 0,1 après ajustement. Effet estimé dans le modèle pondéré avec erreurs types robustes ; AIPW et E-value en sensibilité.",
          "Score estimated by logistic regression of the exposure. Check overlap (positivity) and balance: all SMDs < 0.1 after adjustment. Effect estimated in the weighted model with robust standard errors; AIPW and E-value as sensitivity analyses."
        ),
        t: [15],
        f: [17, 18]
      });
      R("austin", "evalue");
      M(
        T(
          "Un score de propension est estimé par régression logistique de l'exposition sur les facteurs de confusion. L'effet est estimé par pondération inverse (IPTW) ou appariement, avec erreurs types robustes ; l'équilibre est jugé satisfaisant si toutes les différences standardisées sont inférieures à 0,1. Une analyse doublement robuste (AIPW) et une E-value sont présentées en sensibilité.",
          "A propensity score is estimated by logistic regression of the exposure on the confounders. The effect is estimated by inverse probability weighting (IPTW) or matching, with robust standard errors; balance is deemed satisfactory if all standardised differences are below 0.1. A doubly robust analysis (AIPW) and an E-value are presented as sensitivity analyses."
        )
      );
    }
    if (a.rare) {
      R("peduzzi");
      if (a.rare === "low") {
        st({
          q: "rare",
          k: T("Événements rares", "Rare events"),
          m:
            y === "binaire"
              ? T("Régression de Firth, covariables limitées", "Firth regression, limited covariates")
              : T("Covariables limitées, ou score de propension", "Limited covariates, or propensity score"),
          d: T(
            "Moins de 10 événements par variable : sur-ajustement et séparation possibles.",
            "Fewer than 10 events per variable: overfitting and separation possible."
          )
        });
        if (y === "binaire") {
          R("firth");
          M(
            T(
              "Compte tenu du faible nombre d'événements, une régression logistique pénalisée de Firth est utilisée.",
              "Given the small number of events, Firth's penalised logistic regression is used."
            )
          );
        }
      }
      if (a.rare === "nsp")
        st({
          q: "rare",
          k: T("Événements par paramètre", "Events per parameter"),
          m: T("Vérifier l'EPV avant de fixer le modèle", "Check the EPV before fixing the model"),
          d: T(
            "DatAR affiche les événements par paramètre ; sous 10, Firth ou moins de covariables.",
            "DatAR shows events per parameter; below 10, Firth or fewer covariates."
          )
        });
    }
    if (a.sub === "oui") {
      st({
        q: "sub",
        k: T("Sous-groupes", "Subgroups"),
        m: T("Test d'interaction et forest plot", "Interaction test and forest plot"),
        d: T("Sous-groupes peu nombreux et prédéfinis ; résultats exploratoires.", "Few, prespecified subgroups; exploratory results."),
        t: [20],
        f: [20]
      });
      R("wang");
      M(
        T(
          "Les analyses en sous-groupes prédéfinies reposent sur des tests d'interaction (rapport de vraisemblance) et sont présentées par un forest plot.",
          "Prespecified subgroup analyses rely on interaction tests (likelihood ratio) and are presented as a forest plot."
        )
      );
    }
  }

  /* ---- lien entre deux variables ---- */
  if (a.obj === "assoc" && a.assocT) {
    const t = a.assocT;
    if (t === "qq" && a.assocN) {
      if (a.assocN === "nsp")
        st({
          q: "assocN",
          k: T("Analyse principale", "Primary analysis"),
          m: T("Coefficient de corrélation", "Correlation coefficient"),
          dec: {
            q: T("Nuage de points et Shapiro-Wilk", "Scatter plot and Shapiro-Wilk"),
            b: [
              [T("Linéaire, normales", "Linear, normal"), "Pearson"],
              [T("Sinon", "Otherwise"), "Spearman"]
            ]
          },
          e: T("coefficient avec IC 95 %", "coefficient with 95% CI"),
          t: [8],
          f: [8, 1]
        });
      else
        st({
          q: "assocN",
          k: T("Analyse principale", "Primary analysis"),
          m: a.assocN === "oui" ? T("Corrélation de Pearson", "Pearson correlation") : T("Corrélation de Spearman", "Spearman correlation"),
          d:
            a.assocN === "oui"
              ? T("Relation linéaire, distributions normales.", "Linear relationship, normal distributions.")
              : T("Relation monotone ou distributions non normales.", "Monotonic relationship or non-normal distributions."),
          e: T("coefficient avec IC 95 %", "coefficient with 95% CI"),
          t: [8],
          f: [8]
        });
      M(
        a.assocN === "nsp"
          ? T(
              "Le lien entre les deux variables est mesuré par le coefficient de Pearson si la relation est linéaire et les distributions normales, et par celui de Spearman sinon, avec leur IC 95 %.",
              "The link between the two variables is measured by Pearson's coefficient if the relationship is linear and distributions normal, and by Spearman's otherwise, with their 95% CI."
            )
          : T(
              `Le lien entre les deux variables est mesuré par le coefficient de corrélation de ${a.assocN === "oui" ? "Pearson" : "Spearman"} avec son IC 95 %.`,
              `The link between the two variables is measured by ${a.assocN === "oui" ? "Pearson's" : "Spearman's"} correlation coefficient with its 95% CI.`
            )
      );
    }
    if (t === "ord") {
      st({
        q: "assocT",
        k: T("Analyse principale", "Primary analysis"),
        m: T("Corrélation de Spearman", "Spearman correlation"),
        d: T("Fondée sur les rangs, adaptée aux variables ordinales.", "Rank-based, suited to ordinal variables."),
        e: T("ρ avec IC 95 %", "ρ with 95% CI"),
        t: [8],
        f: [8, 7]
      });
      M(
        T(
          "Le lien est mesuré par le coefficient de corrélation de Spearman avec son IC 95 %.",
          "The link is measured by Spearman's correlation coefficient with its 95% CI."
        )
      );
    }
    if (t === "qual") {
      st({
        q: "assocT",
        k: T("Analyse principale", "Primary analysis"),
        m: T("χ² ou Fisher exact", "χ² or Fisher's exact test"),
        dec: {
          q: T("Effectifs attendus tous ≥ 5 ?", "All expected counts ≥ 5?"),
          b: [
            [T("Oui", "Yes"), T("χ² de Pearson", "Pearson's χ²")],
            [T("Non", "No"), T("Fisher exact ou Fisher-Freeman-Halton", "Fisher's exact or Fisher-Freeman-Halton")]
          ]
        },
        e: T("V de Cramér", "Cramér's V"),
        t: [3],
        f: [7, 3]
      });
      M(
        T(
          "Le lien est testé par le χ² de Pearson, ou un test exact de Fisher si un effectif attendu est inférieur à 5, et sa force mesurée par le V de Cramér.",
          "The link is tested with Pearson's χ², or Fisher's exact test if an expected count is below 5, and its strength measured by Cramér's V."
        )
      );
    }
    if (t === "mat") {
      st({
        q: "assocT",
        k: T("Analyse principale", "Primary analysis"),
        m: T("Matrice de corrélations", "Correlation matrix"),
        d: T(
          "Spearman par défaut ; nombreux coefficients, donc lecture exploratoire.",
          "Spearman by default; many coefficients, hence exploratory reading."
        ),
        t: [8],
        f: [7]
      });
      M(
        T(
          "Les liens entre variables sont décrits par une matrice de corrélations de Spearman.",
          "Links between variables are described by a Spearman correlation matrix."
        )
      );
    }
    if (t !== "qq" || a.assocN)
      st({
        k: T("Point de vigilance", "Caution"),
        m: T("Corrélation n'est ni accord ni causalité", "Correlation is neither agreement nor causation"),
        d: T(
          "Pour comparer deux mesures d'une même grandeur, choisir l'objectif « Mesurer l'accord ».",
          'To compare two measurements of the same quantity, choose the objective "Measure agreement".'
        )
      });
    if (a.assocAdj === "oui") {
      st({
        q: "assocAdj",
        k: T("Ajustement", "Adjustment"),
        m: T("Régression linéaire multivariable", "Multivariable linear regression"),
        d: T("Coefficients avec IC 95 %, R², VIF.", "Coefficients with 95% CI, R², VIF."),
        t: [14],
        f: [8]
      });
      R("heinze");
      M(
        T(
          "Une régression linéaire multivariable estime le lien ajusté (coefficients avec IC 95 %, R², facteur d'inflation de la variance).",
          "Multivariable linear regression estimates the adjusted link (coefficients with 95% CI, R², variance inflation factor)."
        )
      );
    }
  }

  /* ---- accord ---- */
  if (a.obj === "accord" && a.accT) {
    if (a.accT === "cont") {
      st({
        q: "accT",
        k: T("Analyse principale", "Primary analysis"),
        m: T("Bland-Altman et concordance de Lin", "Bland-Altman and Lin's concordance"),
        d: T(
          "Biais moyen et limites d'agrément à 95 % (biais ± 1,96 ET des différences), jugés par rapport à un écart cliniquement acceptable fixé à l'avance. Accord dans une tolérance avec IC de Wilson en complément.",
          "Mean bias and 95% limits of agreement (bias ± 1.96 SD of differences), judged against a clinically acceptable difference set in advance. Agreement within a tolerance with Wilson CI as a complement."
        ),
        t: [10],
        f: [9, 8]
      });
      R("ba", "lin");
      M(
        T(
          "L'accord entre les deux mesures est évalué par la méthode de Bland-Altman (biais moyen et limites d'agrément à 95 %) et par le coefficient de concordance de Lin.",
          "Agreement between the two measurements is assessed by the Bland-Altman method (mean bias and 95% limits of agreement) and Lin's concordance correlation coefficient."
        )
      );
      W(
        T(
          "La corrélation de Pearson ne mesure pas l'accord : ne pas l'utiliser pour conclure.",
          "Pearson correlation does not measure agreement: do not use it to conclude."
        )
      );
    } else {
      const o = a.accT === "ordc";
      st({
        q: "accT",
        k: T("Analyse principale", "Primary analysis"),
        m: o ? T("Kappa pondéré", "Weighted kappa") : T("Kappa de Cohen", "Cohen's kappa"),
        d:
          (o
            ? T(
                "Les désaccords entre catégories voisines sont moins pénalisés. DatAR liste le kappa de Cohen : vérifiez la pondération dans le script R ou Python exporté. ",
                "Disagreements between neighbouring categories are penalised less. DatAR reports Cohen's kappa: check the weighting in the exported R or Python script. "
              )
            : "") + T("À présenter avec le pourcentage d'accord brut et l'IC 95 %.", "Present with raw percentage agreement and 95% CI."),
        t: [10],
        f: [7]
      });
      R("cohen");
      M(
        T(
          `L'accord entre les deux lecteurs est mesuré par le kappa de Cohen${o ? " pondéré" : ""} avec son IC 95 %, et par le pourcentage d'accord.`,
          `Agreement between the two readers is measured by ${o ? "weighted " : ""}Cohen's kappa with its 95% CI, and by percentage agreement.`
        )
      );
    }
  }

  /* ---- diagnostic ---- */
  if (a.obj === "diag" && a.diagT) {
    const c = a.diagT === "cont";
    if (c) {
      st({
        q: "diagT",
        k: T("Analyse principale", "Primary analysis"),
        m: T("Courbe ROC et AUC (IC de DeLong)", "ROC curve and AUC (DeLong CI)"),
        d: T(
          "Seuil prédéfini d'après la littérature, ou indice de Youden ; un seuil optimisé sur les mêmes données surestime la performance.",
          "Cut-off prespecified from the literature, or Youden index; a cut-off optimised on the same data overestimates performance."
        ),
        t: [13],
        f: [16]
      });
      R("delong");
      M(
        T(
          "La performance diagnostique est évaluée par l'aire sous la courbe ROC avec son IC de DeLong.",
          "Diagnostic performance is assessed by the area under the ROC curve with its DeLong CI."
        )
      );
    }
    st({
      q: "diagT",
      k: c ? T("Performance au seuil", "Performance at the cut-off") : T("Analyse principale", "Primary analysis"),
      m: T("Se, Sp, VPP, VPN, RV+ et RV−", "Se, Sp, PPV, NPV, LR+ and LR−"),
      d: T(
        "IC exact de Clopper-Pearson. VPP et VPN dépendent de la prévalence de l'échantillon.",
        "Clopper-Pearson exact CI. PPV and NPV depend on the sample prevalence."
      ),
      t: c ? [13] : [13, 3],
      f: c ? [] : [3]
    });
    M(
      T(
        `${c ? "Au seuil retenu, la" : "La"} sensibilité, la spécificité, les valeurs prédictives et les rapports de vraisemblance sont rapportés avec leur IC exact de Clopper-Pearson.`,
        `${c ? "At the chosen cut-off, s" : "S"}ensitivity, specificity, predictive values and likelihood ratios are reported with their Clopper-Pearson exact CI.`
      )
    );
    if (a.diagC === "oui") {
      st({
        q: "diagC",
        k: T("Comparaison appariée", "Paired comparison"),
        m: c ? T("Test de DeLong apparié", "Paired DeLong test") : T("Test de McNemar", "McNemar test"),
        d: c
          ? T("Deux AUC mesurées chez les mêmes patients.", "Two AUCs measured in the same patients.")
          : T(
              "Sensibilités comparées chez les malades, spécificités chez les non-malades.",
              "Sensitivities compared in the diseased, specificities in the non-diseased."
            ),
        f: c ? [16] : []
      });
      M(
        c
          ? T("Les deux AUC sont comparées par le test de DeLong apparié.", "The two AUCs are compared with the paired DeLong test.")
          : T(
              "Les sensibilités et spécificités des deux tests sont comparées par le test de McNemar.",
              "Sensitivities and specificities of the two tests are compared with the McNemar test."
            )
      );
    }
  }

  /* ---- prédiction ---- */
  if (a.obj === "pred" && a.predY) {
    const y = a.predY,
      reg = {
        bin: T("Régression logistique", "Logistic regression"),
        surv: T("Modèle de Cox", "Cox model"),
        cont: T("Régression linéaire", "Linear regression")
      }[y];
    st({ q: "predY", k: T("Issue prédite", "Predicted outcome"), m: lab("predY", y) });
    if (a.predM) {
      const m =
        a.predM === "reg"
          ? reg
          : a.predM === "ml"
            ? T("Forêt aléatoire ou gradient boosting", "Random forest or gradient boosting")
            : reg + T(", comparée à une forêt aléatoire ou un gradient boosting", ", compared with a random forest or gradient boosting");
      st({
        q: "predM",
        k: T("Modèle", "Model"),
        m,
        d:
          a.predM === "reg"
            ? T("Relations non linéaires par splines si besoin.", "Non-linear relationships by splines if needed.")
            : T("Hyperparamètres réglés par validation croisée.", "Hyperparameters tuned by cross-validation."),
        t: [17]
      });
      M(
        T(
          `Le modèle de prédiction repose sur ${m.charAt(0).toLowerCase() + m.slice(1)}.`,
          `The prediction model relies on ${m.charAt(0).toLowerCase() + m.slice(1)}.`
        )
      );
    }
    if (a.predE) {
      R("riley");
      if (a.predE === "low") {
        st({
          q: "predE",
          k: T("Peu d'événements", "Few events"),
          m: T("Pénalisation : lasso, ridge ou elastic net", "Penalisation: lasso, ridge or elastic net"),
          d: T(
            "Pénalité choisie par validation croisée ; candidats réduits a priori ; pas de sélection pas à pas sur p.",
            "Penalty chosen by cross-validation; candidates reduced a priori; no stepwise selection on p."
          ),
          t: [16]
        });
        R("heinze");
        M(
          T(
            "Compte tenu du nombre d'événements, les coefficients sont pénalisés (lasso, ridge ou elastic net, pénalité choisie par validation croisée).",
            "Given the number of events, coefficients are penalised (lasso, ridge or elastic net, penalty chosen by cross-validation)."
          )
        );
      } else if (a.predE === "nsp")
        st({
          q: "predE",
          k: T("Taille d'échantillon", "Sample size"),
          m: T("Calculer l'effectif par la méthode de Riley", "Calculate the sample size by the Riley method"),
          d: T(
            "Hors de la liste DatAR : calcul disponible par exemple avec le package pmsampsize en R.",
            "Not in DatAR: available for instance with the pmsampsize R package."
          )
        });
      else
        st({
          q: "predE",
          k: T("Taille d'échantillon", "Sample size"),
          m: T("Événements suffisants", "Sufficient events"),
          d: T(
            "Candidats fixés a priori ; stabilité de la sélection vérifiée par bootstrap.",
            "Candidates fixed a priori; selection stability checked by bootstrap."
          ),
          t: [16]
        });
    }
    if (a.predV) {
      st({
        q: "predV",
        k: T("Validation", "Validation"),
        m:
          a.predV === "int"
            ? T("Interne : bootstrap ou validation croisée", "Internal: bootstrap or cross-validation")
            : T("Interne, puis externe sur une cohorte indépendante", "Internal, then external in an independent cohort"),
        d: T("Corrige l'optimisme de la performance apparente.", "Corrects the optimism of apparent performance.")
      });
      const perf = {
        bin: T("AUC, calibration (pente, intercept, courbe), score de Brier", "AUC, calibration (slope, intercept, curve), Brier score"),
        surv: T("C de Harrell, calibration à un horizon donné", "Harrell's C, calibration at a given horizon"),
        cont: T("Erreur de prédiction, R², calibration", "Prediction error, R², calibration")
      }[y];
      st({
        k: T("Performance", "Performance"),
        m: perf,
        d: T(
          "Le test de Hosmer-Lemeshow seul ne suffit pas : montrer la courbe de calibration.",
          "The Hosmer-Lemeshow test alone is not enough: show the calibration curve."
        ),
        f: y === "bin" ? [16, 20] : y === "surv" ? [15, 20] : [8, 20]
      });
      st({
        k: T("Utilité et présentation", "Utility and presentation"),
        m:
          T("Courbe de décision", "Decision curve") +
          (a.predM !== "reg" ? T(" et explication SHAP", " and SHAP explanation") : "") +
          (a.predM !== "ml" ? T(", nomogramme ou score à points", ", nomogram or points score") : ""),
        d: T("Bénéfice net selon le seuil de décision clinique.", "Net benefit by clinical decision threshold."),
        f: [20]
      });
      R("calib", "vickers");
      M(
        T(
          `La performance est évaluée ${a.predV === "int" ? "en validation interne (bootstrap ou validation croisée)" : "en validation interne puis externe"} : ${perf}. L'utilité clinique est évaluée par une courbe de décision.`,
          `Performance is assessed ${a.predV === "int" ? "by internal validation (bootstrap or cross-validation)" : "by internal then external validation"}: ${perf}. Clinical utility is assessed by a decision curve.`
        )
      );
    }
  }

  /* ---- classification ---- */
  if (a.obj === "clust" && a.clustV) {
    const c = a.clustV === "cont";
    st({
      q: "clustV",
      k: T("Algorithme", "Algorithm"),
      m: c
        ? T("k-means (k-means++) ou classification hiérarchique", "k-means (k-means++) or hierarchical clustering")
        : T("PAM avec distance de Gower", "PAM with Gower distance"),
      d:
        (c ? T("Variables standardisées. ", "Standardised variables. ") : "") +
        T(
          "Mélanges gaussiens ou DBSCAN si les groupes ne sont pas sphériques.",
          "Gaussian mixtures or DBSCAN if groups are not spherical."
        ),
      t: [18]
    });
    if (a.clustK) {
      st({
        q: "clustK",
        k: T("Nombre de groupes", "Number of groups"),
        m:
          a.clustK === "non"
            ? T(
                "Silhouette, Calinski-Harabasz, Davies-Bouldin et dendrogramme",
                "Silhouette, Calinski-Harabasz, Davies-Bouldin and dendrogram"
              )
            : T("k fixé à l'avance, vérifié par la silhouette", "k fixed in advance, checked by silhouette"),
        f: [20]
      });
      R("rousseeuw");
      st({
        k: T("Robustesse et lecture", "Robustness and reading"),
        m: T(
          "Stabilité par bootstrap (indice de Rand ajusté), projection ACP ou UMAP",
          "Bootstrap stability (adjusted Rand index), PCA or UMAP projection"
        ),
        d: T(
          "Décrire chaque groupe (Tableau 1 par groupe, radar) ; UMAP sert à visualiser, pas à conclure.",
          "Describe each group (Table 1 by group, radar); UMAP is for visualising, not concluding."
        ),
        t: [1],
        f: [5, 20]
      });
      R("hennig");
      M(
        T(
          `Les patients sont regroupés par ${c ? "k-means sur variables standardisées" : "PAM avec la distance de Gower"} ; ${a.clustK === "non" ? "le nombre de groupes est choisi par les indices de silhouette, de Calinski-Harabasz et de Davies-Bouldin, et " : ""}la stabilité des groupes est évaluée par bootstrap (indice de Rand ajusté).`,
          `Patients are grouped by ${c ? "k-means on standardised variables" : "PAM with the Gower distance"}; ${a.clustK === "non" ? "the number of groups is chosen with the silhouette, Calinski-Harabasz and Davies-Bouldin indices, and " : ""}group stability is assessed by bootstrap (adjusted Rand index).`
        )
      );
    }
  }

  /* ---- description ---- */
  if (a.obj === "desc" && a.descP) {
    st({
      k: T("Analyse principale", "Primary analysis"),
      m: T("Statistiques descriptives", "Descriptive statistics"),
      d: T(
        "Forme de chaque variable quantitative ; effectifs et pourcentages des qualitatives, avec leur dénominateur.",
        "Shape of each quantitative variable; counts and percentages of categorical ones, with their denominator."
      ),
      t: [5],
      f: [1, 3, 4]
    });
    if (a.descP === "oui") {
      st({
        q: "descP",
        k: T("Estimation", "Estimation"),
        m: T("Proportion avec IC 95 % de Wilson", "Proportion with Wilson 95% CI"),
        d: T(
          "Le nombre de sujets se fixe sur la précision voulue (demi-largeur de l'IC).",
          "Sample size is set on the desired precision (CI half-width)."
        ),
        t: [4]
      });
      R("brown");
      M(
        T(
          "Les proportions sont présentées avec leur intervalle de confiance à 95 % de Wilson.",
          "Proportions are presented with their Wilson 95% confidence interval."
        )
      );
    }
  }

  /* ---- commun ---- */
  if (a.mult === "oui") {
    st({
      q: "mult",
      k: T("Multiplicité", "Multiplicity"),
      m: T("Holm en confirmatoire, Benjamini-Hochberg en exploratoire", "Holm for confirmatory, Benjamini-Hochberg for exploratory"),
      d: T(
        "Le critère principal n'est pas corrigé ; les critères secondaires et les tests multiples le sont.",
        "The primary endpoint is not corrected; secondary endpoints and multiple tests are."
      )
    });
    R("holm", "bh");
    M(
      T(
        "Les p des comparaisons multiples sont ajustées par la méthode de Holm, ou de Benjamini-Hochberg pour les analyses exploratoires.",
        "P-values of multiple comparisons are adjusted by Holm's method, or Benjamini-Hochberg for exploratory analyses."
      )
    );
  }
  if (a.miss) {
    if (a.miss === "low") {
      st({
        q: "miss",
        k: T("Données manquantes", "Missing data"),
        m: T("Analyse en cas complets", "Complete-case analysis"),
        d: T("Manquants décrits par variable.", "Missing data described by variable."),
        t: [7],
        f: [12]
      });
      M(T("Les analyses sont réalisées en cas complets.", "Analyses are performed on complete cases."));
    }
    if (a.miss === "high") {
      st({
        q: "miss",
        k: T("Données manquantes", "Missing data"),
        m: T("Imputation multiple (MICE) et règles de Rubin", "Multiple imputation (MICE) and Rubin's rules"),
        d: T(
          "Mécanisme exploré : test MCAR de Little, liens entre manquants et variables. Analyse en cas complets en sensibilité.",
          "Mechanism explored: Little's MCAR test, links between missingness and variables. Complete-case analysis as sensitivity."
        ),
        t: [19],
        f: [12]
      });
      R("sterne", "little");
      M(
        T(
          "Les données manquantes sont décrites, leur mécanisme exploré (test MCAR de Little) et traitées par imputation multiple par équations chaînées (MICE), les estimations étant combinées selon les règles de Rubin ; une analyse en cas complets est présentée en sensibilité.",
          "Missing data are described, their mechanism explored (Little's MCAR test) and handled by multiple imputation by chained equations (MICE), estimates being pooled by Rubin's rules; a complete-case analysis is presented as sensitivity."
        )
      );
    }
    if (a.miss === "nsp") {
      st({
        q: "miss",
        k: T("Données manquantes", "Missing data"),
        m: T("Décrire d'abord les manquants", "Describe missing data first"),
        dec: {
          q: T("Proportion sur les variables clés", "Proportion on key variables"),
          b: [
            [T("Moins de 5 %", "Less than 5%"), T("Cas complets", "Complete cases")],
            [T("5 % ou plus", "5% or more"), T("MICE et règles de Rubin", "MICE and Rubin's rules")]
          ]
        },
        t: [7, 19],
        f: [12]
      });
      R("sterne");
      M(
        T(
          "Les données manquantes sont décrites ; au-delà de 5 % sur une variable clé, elles sont traitées par imputation multiple (MICE, règles de Rubin).",
          "Missing data are described; beyond 5% on a key variable, they are handled by multiple imputation (MICE, Rubin's rules)."
        )
      );
    }
  }
  if (a.stage === "proto" && a.miss) {
    const y = a.yType,
      n =
        a.obj === "comp"
          ? {
              quanti: T("comparaison de moyennes", "comparison of means"),
              binaire: T("comparaison de proportions", "comparison of proportions"),
              multi: T("comparaison de proportions", "comparison of proportions"),
              surv: T("survie, en nombre d'événements", "survival, in number of events"),
              count: T("comparaison de taux", "comparison of rates"),
              hier: T("win ratio, par simulation", "win ratio, by simulation")
            }[y]
          : {
              desc: T("précision d'une proportion ou d'une moyenne", "precision of a proportion or mean"),
              assoc: T("corrélation", "correlation"),
              accord: T("précision des limites d'agrément", "precision of the limits of agreement"),
              diag: T("précision de la sensibilité et de la spécificité", "precision of sensitivity and specificity"),
              pred: T("méthode de Riley", "Riley method"),
              clust: T("pas de formule standard : viser des groupes stables", "no standard formula: aim for stable groups")
            }[a.obj];
    st({
      k: T("Nombre de sujets nécessaires", "Sample size"),
      m: n.charAt(0).toUpperCase() + n.slice(1),
      d:
        T(
          "Risque α de 5 % bilatéral, puissance de 80 à 90 %, effet attendu cliniquement pertinent",
          "Two-sided α of 5%, power 80 to 90%, clinically relevant expected effect"
        ) +
        (a.design === "rct"
          ? T(" ; formule de non-infériorité si l'hypothèse l'est.", "; non-inferiority formula if the hypothesis is.")
          : "."),
      t: a.obj === "clust" ? [] : [23]
    });
    M(
      T(
        `Le nombre de sujets nécessaires est calculé (${n}) pour un risque α de 5 % bilatéral.`,
        `The sample size is calculated (${n}) for a two-sided α of 5%.`
      )
    );
  }
  /* effet centre (A5 / V-A4) */
  if (a.centre) {
    const CM = {
      fe: [
        T("Effet fixe du centre et erreurs-types groupées par centre", "Centre fixed effect and cluster-robust standard errors"),
        T(
          "Le centre est introduit comme facteur d'ajustement et les erreurs-types sont robustes, groupées par centre.",
          "Centre is included as an adjustment factor, with cluster-robust standard errors by centre."
        )
      ],
      strat: [
        T("Analyse stratifiée sur le centre", "Analysis stratified on centre"),
        T("Les comparaisons sont stratifiées sur le centre.", "Comparisons are stratified on centre.")
      ],
      mixed: [
        T("Modèle mixte, effet aléatoire du centre", "Mixed model, random centre effect"),
        T(
          "L'effet du centre est pris en compte par un effet aléatoire (modèle mixte).",
          "The centre effect is handled by a random effect (mixed model)."
        )
      ],
      none: [T("Aucune prise en compte du centre", "Centre not accounted for"), ""]
    }[a.centre];
    st({
      q: "centre",
      k: T("Effet centre", "Centre effect"),
      m: CM[0],
      d:
        a.centre === "none"
          ? T("À justifier dans le protocole (centres peu nombreux et comparables).", "To be justified in the protocol.")
          : T("Sensibilité : retrait de chaque centre à tour de rôle.", "Sensitivity: leave each centre out in turn."),
      t: a.centre === "mixed" ? [22] : []
    });
    if (CM[1])
      M(
        CM[1] +
          T(
            " Une analyse de sensibilité refait l'analyse principale en retirant chaque centre à tour de rôle.",
            " A sensitivity analysis repeats the main analysis leaving out each centre in turn."
          )
      );
    if (a.centre === "none")
      W(
        T(
          "Étude multicentrique sans prise en compte du centre : justifiez ce choix ; les intervalles de confiance peuvent être trop étroits.",
          "Multicentre study without accounting for centre: justify; CIs may be too narrow."
        )
      );
  }
  /* score de propension : le modèle pondéré devient l'analyse principale, le test brut une description (A7) */
  if (a.obj === "comp" && a.adjO === "ps") {
    P0.S.forEach(x => {
      if (x.k === T("Analyse principale", "Primary analysis")) {
        x.k = T("Analyse brute (descriptive)", "Crude analysis (descriptive)");
        x.d = [
          x.d,
          T(
            "Présentée en description ; l'analyse principale est le modèle pondéré par le score de propension.",
            "Shown as description; the primary analysis is the propensity-weighted model."
          )
        ]
          .filter(Boolean)
          .join(" ");
      }
      if (x.q === "adjO") x.k = T("Analyse principale : score de propension", "Primary analysis: propensity score");
    });
    P0.M = P0.M.map(x =>
      x
        .replace(/^Le critère principal est comparé par/, "En analyse brute (descriptive), le critère principal est comparé par")
        .replace(/^The primary endpoint is compared with/, "In the crude (descriptive) analysis, the primary endpoint is compared with")
    );
  }
  /* écart entre le seuil de DMS de la fiche et celui du plan (A6) */
  if (a.adjO === "ps") {
    const F = FICHE() || {};
    const m = norm(F.methode || "").match(/(dms|smd|difference[s]? (moyenne[s]? )?standardisee[s]?)[^0-9]{0,25}([0-9]+[.,][0-9]+)/);
    const thr = m ? num(m[3]) : NaN;
    if (isFinite(thr) && Math.abs(thr - 0.1) > 1e-9)
      W(
        T(
          `Écart au protocole : la fiche prévoit un seuil de DMS de ${fmtN(thr, 2)}, le plan retient 0,1. Indiquez lequel s'applique ; l'écart sera signalé dans les Méthodes.`,
          `Protocol deviation: the sheet specifies an SMD threshold of ${fmtN(thr, 2)}, the plan uses 0.1.`
        )
      );
  }
  /* une étape par critère secondaire de la fiche (P20) */
  ((FICHE() || {}).second || []).forEach((c, i) => {
    const mode = sapSecMode(a, i);
    const vv = (c.vars || [])[0];
    st({
      k: T(`Critère secondaire ${i + 1}`, `Secondary endpoint ${i + 1}`),
      m: c.texte + (vv ? ` (${vv})` : ""),
      sec: i,
      mode,
      d:
        mode === "explo"
          ? T("Non planifié : résultat exploratoire.", "Not planned: exploratory result.")
          : T(
              "Analysé comme le critère principal (même démarche, même ajustement) ; correction pour la multiplicité si plusieurs critères.",
              "Analysed like the primary endpoint (same approach and adjustment); multiplicity correction if several endpoints."
            )
    });
  });
  const nSec = ((FICHE() || {}).second || []).length;
  if (nSec) {
    const nE = ((FICHE() || {}).second || []).filter((_, i) => sapSecMode(a, i) === "explo").length;
    M(
      T(
        `${nSec - nE ? `${nSec - nE} critère(s) secondaire(s) sont analysés selon la même démarche que le critère principal` : ""}${nE ? `${nSec - nE ? " ; " : ""}${nE} critère(s) secondaire(s) sont présentés comme exploratoires` : ""}.`,
        `${nSec - nE} secondary endpoint(s) analysed like the primary endpoint; ${nE} exploratory.`
      )
    );
  }
  if (P0.M.length > 1)
    M(
      T(
        "Les effets sont présentés avec leur intervalle de confiance à 95 % ; les tests sont bilatéraux au seuil de 5 %. Les analyses sont réalisées avec DatAR.",
        "Effects are presented with their 95% confidence interval; tests are two-sided at the 5% level. Analyses are performed with DatAR."
      )
    );
  return P0;
}

/* ---------- État du plan (dans la fiche du projet) ---------- */
function sapState() {
  const F = FICHE();
  if (!F) return null;
  if (!F.sap) F.sap = { A: {}, H: [], pre: [], versions: [], journal: [] };
  const S = F.sap;
  S.A = S.A || {};
  S.H = S.H || [];
  S.pre = S.pre || [];
  S.versions = S.versions || [];
  S.journal = S.journal || [];
  return S;
}
const sapLast = () => {
  const S = (FICHE() || {}).sap;
  return S && S.versions && S.versions.length ? S.versions[S.versions.length - 1] : null;
};
function sapLog(t, ev) {
  const S = sapState();
  if (!S) return;
  S.journal.push({ d: nowISO(), t });
  if (S.journal.length > 500) S.journal.splice(0, S.journal.length - 500);
  if (ev) ficheEvent(T("Plan d'analyse : ", "Analysis plan: ") + t);
  else registreSave();
}
const sapSig = (A, H) =>
  JSON.stringify([
    ...H.map(id => [id, A[id]]),
    ...Object.keys(A)
      .filter(k => /^sec_/.test(k))
      .sort()
      .map(k => [k, A[k]])
  ]);
function sapDirty() {
  const S = sapState();
  const v = sapLast();
  return !!S && (!v ? S.H.length > 0 : sapSig(S.A, S.H) !== sapSig(v.A, v.H));
}
const sapNextQ = S => SAP_Q().find(q => q.w(S.A) && !(q.id in S.A));
function sapPrune(S) {
  const QM = sapQM();
  let c = true;
  while (c) {
    c = false;
    for (const id of S.H) {
      if (!QM[id] || !QM[id].w(S.A)) {
        delete S.A[id];
        S.H = S.H.filter(x => x !== id);
        c = true;
        break;
      }
    }
  }
  S.pre = S.pre.filter(id => id in S.A);
}
function sapCut(S, id) {
  const i = S.H.indexOf(id);
  if (i < 0) return [];
  const gone = S.H.slice(i).map(x => [x, S.A[x]]);
  S.H.slice(i).forEach(x => delete S.A[x]);
  S.H = S.H.slice(0, i);
  return gone;
}
const sapOptLab = (A, id, v) => {
  const q = sapQM()[id];
  const o = q && q.o(A).find(x => x[0] === v);
  return o ? o[1] : v;
};
function sapAnswer(id, v) {
  const S = sapState();
  if (!S) return;
  const QM = sapQM();
  const old = SAP_UI.pre && SAP_UI.pre.id === id ? SAP_UI.pre.v : undefined;
  sapCut(S, id);
  S.A[id] = v;
  S.H.push(id);
  S.pre = S.pre.filter(x => x !== id);
  /* les réponses suivantes, mises de côté pendant la modification, sont reprises si leur question reste posée */
  if (SAP_UI.redo) {
    let moved = true;
    const R = SAP_UI.redo.filter(([x]) => x !== id);
    while (moved) {
      moved = false;
      const q = sapNextQ(S);
      if (!q) break;
      const r = R.find(([x]) => x === q.id);
      if (r && q.o(S.A).some(o => o[0] === r[1])) {
        S.A[q.id] = r[1];
        S.H.push(q.id);
        moved = true;
      }
    }
  }
  sapPrune(S);
  SAP_UI.pre = null;
  SAP_UI.redo = null;
  sapLog(
    old !== undefined && old !== v
      ? T(
          `${QM[id].s} : ${sapOptLab(S.A, id, old)} → ${sapOptLab(S.A, id, v)}`,
          `${QM[id].s}: ${sapOptLab(S.A, id, old)} → ${sapOptLab(S.A, id, v)}`
        )
      : T(`${QM[id].s} : ${sapOptLab(S.A, id, v)}`, `${QM[id].s}: ${sapOptLab(S.A, id, v)}`)
  );
  renderPlan();
  const nb = $("#sap-qp .sap-opt") || $("#sap-qp .sap-qt");
  if (nb) {
    if (!nb.matches("button")) nb.tabIndex = -1;
    nb.focus({ preventScroll: true });
  }
}
function sapEdit(id) {
  const S = sapState();
  if (!S || !(id in S.A)) return;
  SAP_UI.pre = { id, v: S.A[id] };
  SAP_UI.redo = sapCut(S, id);
  renderPlan();
  const q = $("#sap-qp");
  if (q) {
    q.scrollIntoView({ block: "nearest" });
    const b = $(".sap-opt.cur", q) || $(".sap-opt", q);
    if (b) b.focus();
  }
}

/* Préremplissage d'après la fiche du projet et les données (variable du critère principal). */
function sapFromFiche() {
  const F = FICHE() || {};
  const e = F.etude || {};
  const g = {};
  g.stage = P.loaded ? "ana" : "proto";
  if (e.nature === "rct" || /^essai_/.test(e.design || "")) g.obj = "comp";
  else if (e.nature === "diag") g.obj = "diag";
  else if (e.nature === "predictif") g.obj = "pred";
  g.design =
    e.nature === "rct"
      ? "rct"
      : { cohorte: "cohorte", registre: "cohorte", castemoins: "cc", castemoins_app: "cc", transversale: "trans" }[e.design];
  const pv = ((F.princ || {}).vars || [])[0];
  if (pv && P.loaded) {
    const tb = P.order.find(n => P.tables[n].cols.includes(pv));
    const nat = tb ? nature(tb, pv) : "";
    if (nat === "continue") g.yType = "quanti";
    else if (nat === "binaire") g.yType = "binaire";
    else if (nat === "nominale" || nat === "ordinale") g.yType = "multi";
  }
  if (/^Deces_|_deces|survie|delai/i.test(pv || "") && (e.donnees || []).includes("survie") && g.yType === "binaire")
    delete g.yType; /* délai ou statut : à préciser par l'utilisateur */
  if (["castemoins_app", "essai_croise", "avant_apres"].includes(e.design) || (e.donnees || []).includes("appariees")) g.paired = "paired";
  /* déductions complémentaires (A4 / V-A3) : étape, objectif, schéma, critère 0/1, groupes indépendants, ajustement, sous-groupes, centre */
  if (e.temporalite === "retro") g.stage = "ana";
  const ob = norm(F.objectif || "");
  if (!g.obj) {
    if (/compar|versus|\bvs\b|effet d|impact|entre .* et /.test(ob) || (F.plus || {}).comp || (F.plus || {}).expo) g.obj = "comp";
    else if (/decri|prevalence|incidence|caracteris/.test(ob)) g.obj = "desc";
    else if (/accord|concordan|reproductib/.test(ob)) g.obj = "accord";
    else if (/predi|pronost|score de risque/.test(ob)) g.obj = "pred";
    else if (/associ|lien|correl|facteurs? de risque/.test(ob)) g.obj = "assoc";
  }
  if (!g.design && e.nature === "obs" && /cohorte|registre/.test(e.design || "")) g.design = "cohorte";
  if (pv && P.loaded && g.yType === "quanti") {
    const tb = P.order.find(n => P.tables[n].cols.includes(pv));
    const vals = tb
      ? [
          ...new Set(
            P.tables[tb].rows
              .map(r => r[pv])
              .filter(v => !isMissing(v))
              .map(v => +v)
          )
        ]
      : [];
    if (vals.length === 2 && vals.every(v => v === 0 || v === 1)) g.yType = "binaire";
  }
  if (!g.paired && g.obj === "comp" && ["cohorte", "castemoins", "transversale", "registre", "essai_parallele"].includes(e.design))
    g.paired = "indep";
  const meth = norm((F.methode || "") + " " + (F.confusion || ""));
  if (F.confusion || /ajust|multivari|propension|propensity|iptw/.test(meth)) {
    g.adjO = /propension|propensity|iptw|appari/.test(meth) ? "ps" : "multi";
    g.adjR = "strat";
  }
  if (F.sousGroupes) g.sub = "oui";
  if (/effet aleatoire|modele mixte|mixed/.test(meth)) g.centre = "mixed";
  else if (/grappe|cluster|robuste|effet fixe/.test(meth)) g.centre = "fe";
  else if (/stratifi/.test(meth)) g.centre = "strat";
  return g;
}
function sapPrefill() {
  const S = sapState();
  if (!S) return 0;
  const g = sapFromFiche();
  let n = 0,
    moved = true;
  while (moved) {
    moved = false;
    const q = sapNextQ(S);
    if (!q) break;
    const v = g[q.id];
    if (v !== undefined && q.o(S.A).some(o => o[0] === v)) {
      S.A[q.id] = v;
      S.H.push(q.id);
      S.pre.push(q.id);
      n++;
      moved = true;
    }
  }
  if (n) sapLog(T(`${n} réponse(s) préremplie(s) d'après la fiche du projet`, `${n} answer(s) prefilled from the project sheet`));
  return n;
}

/* ---------- Plan → éléments réutilisables (texte, tableau, Markdown, Word) ---------- */
function sapPlanOf(v) {
  const S = sapState();
  const A = v ? v.A : S ? S.A : {};
  return sapBuild(A);
}
function sapOutputs(P0) {
  const Tm = new Map(),
    Fm = new Map();
  P0.S.forEach(s => {
    (s.t || []).forEach(n => {
      if (!Tm.has(n)) Tm.set(n, []);
      if (!Tm.get(n).includes(s.k)) Tm.get(n).push(s.k);
    });
    (s.f || []).forEach(n => {
      if (!Fm.has(n)) Fm.set(n, []);
      if (!Fm.get(n).includes(s.k)) Fm.get(n).push(s.k);
    });
  });
  return { tabs: [...Tm].sort((x, y) => x[0] - y[0]), figs: [...Fm].sort((x, y) => x[0] - y[0]) };
}
const sapTabName = n => (typeof ANALYSES !== "undefined" && ANALYSES[SAP_TAB[n]]) || "Tableau " + n;
const sapFigName = n => (typeof FIGS !== "undefined" && FIGS[SAP_FIG[n]]) || "Figure " + n;
const sapOutTxt = s => [...(s.t || []).map(n => T("Tableau ", "Table ") + n), ...(s.f || []).map(n => "Figure " + n)].join(", ");
function sapPlanText(P0, v) {
  const L = [];
  P0.S.forEach((s, i) => {
    L.push(`${i + 1}. ${s.k} : ${s.m}`);
    if (s.dec) L.push(`   ${s.dec.q} → ` + s.dec.b.map(b => `${b[0]} : ${b[1]}`).join(" ; "));
    if (s.d) L.push(`   ${s.d}`);
    if (s.e) L.push(`   ${T("Taille d'effet", "Effect size")} : ${s.e}`);
    if ((s.t || []).length || (s.f || []).length) L.push(`   DatAR : ${sapOutTxt(s)}`);
  });
  if (P0.W.length) L.push("", T("Points de vigilance :", "Cautions:"), ...P0.W.map(w => "- " + w));
  const head =
    T("PLAN D'ANALYSE STATISTIQUE", "STATISTICAL ANALYSIS PLAN") +
    (v
      ? T(` — version ${v.n} du ${String(v.d).slice(0, 10)}`, ` — version ${v.n} of ${String(v.d).slice(0, 10)}`)
      : T(" — brouillon", " — draft"));
  return head + "\n\n" + L.join("\n") + "\n\n" + T("Méthodes :", "Methods:") + "\n" + P0.M.join(" ");
}
function sapTableR(v) {
  const P0 = sapPlanOf(v);
  return {
    title:
      T("Plan d'analyse statistique", "Statistical analysis plan") +
      (v
        ? T(` (version ${v.n} du ${String(v.d).slice(0, 10)})`, ` (version ${v.n}, ${String(v.d).slice(0, 10)})`)
        : T(" (brouillon non figé)", " (unfrozen draft)")),
    cols: [
      T("Étape", "Step"),
      T("Élément", "Item"),
      T("Choix", "Choice"),
      T("Détail", "Detail"),
      T("Tableaux et figures DatAR", "DatAR tables and figures")
    ],
    rows: P0.S.map((s, i) => ({
      c: [
        String(i + 1),
        s.k,
        s.m,
        [
          s.d,
          s.dec ? `${s.dec.q} → ${s.dec.b.map(b => `${b[0]} : ${b[1]}`).join(" ; ")}` : "",
          s.e ? `${T("Taille d'effet", "Effect size")} : ${s.e}` : ""
        ]
          .filter(Boolean)
          .join(" — "),
        sapOutTxt(s)
      ]
    })),
    notes: [
      ...P0.W.map(w => T("Vigilance : ", "Caution: ") + w),
      ...(v
        ? [
            T(
              `Rédigé par ${v.by || "—"}${v.rev ? `, relu par ${v.rev}` : ""} ; figé le ${String(v.d).slice(0, 16).replace("T", " ")} ; empreinte SHA-256 ${v.hash.slice(0, 16)}…`,
              `Written by ${v.by || "—"}${v.rev ? `, reviewed by ${v.rev}` : ""}; frozen ${String(v.d).slice(0, 16).replace("T", " ")}; SHA-256 ${v.hash.slice(0, 16)}…`
            )
          ]
        : [])
    ]
  };
}
function sapVersionsR() {
  const S = sapState() || { versions: [] };
  return {
    title: T("Versions du plan d'analyse", "Analysis plan versions"),
    cols: [
      T("Version", "Version"),
      T("Figée le", "Frozen"),
      T("Rédigé par", "Written by"),
      T("Relu par", "Reviewed by"),
      T("Motif", "Reason"),
      T("Contexte", "Context"),
      "SHA-256"
    ],
    rows: S.versions.map(v => ({
      c: [
        String(v.n),
        String(v.d).slice(0, 16).replace("T", " "),
        v.by || "",
        v.rev || "",
        v.motif || T("première version", "first version"),
        sapCtxTxt(v.ctx),
        v.hash.slice(0, 16) + "…"
      ]
    })),
    notes: []
  };
}
function sapCtxTxt(c) {
  if (!c) return "";
  return [
    c.data ? T("données chargées", "data loaded") : T("avant les données", "before the data"),
    T(`${c.items} analyse(s) déjà gardée(s)`, `${c.items} analysis(es) already kept`),
    c.princ
      ? T("critère principal déjà analysé", "primary endpoint already analysed")
      : T("critère principal non encore analysé", "primary endpoint not yet analysed")
  ].join(", ");
}
function sapMD(v) {
  const P0 = sapPlanOf(v);
  const F = FICHE() || {};
  const O = sapOutputs(P0);
  const RF = SAP_RF();
  const L = [
    `# ${T("Plan d'analyse statistique", "Statistical analysis plan")} — ${F.acronyme || projName()}`,
    "",
    F.titre ? `*${F.titre}*` : "",
    "",
    v
      ? T(
          `**Version ${v.n}**, figée le ${String(v.d).slice(0, 16).replace("T", " ")} par ${v.by || "—"}${v.rev ? `, relue par ${v.rev}` : ""}${v.motif ? `. Motif : ${v.motif}` : ""}. Contexte : ${sapCtxTxt(v.ctx)}. Empreinte SHA-256 : \`${v.hash}\`.`,
          `**Version ${v.n}**, frozen ${String(v.d).slice(0, 16).replace("T", " ")} by ${v.by || "—"}${v.rev ? `, reviewed by ${v.rev}` : ""}${v.motif ? `. Reason: ${v.motif}` : ""}. Context: ${sapCtxTxt(v.ctx)}. SHA-256: \`${v.hash}\`.`
        )
      : T("**Brouillon non figé.**", "**Unfrozen draft.**"),
    "",
    F.objectif ? `**${T("Objectif principal", "Primary objective")}** : ${F.objectif}` : "",
    (F.princ || {}).texte
      ? `**${T("Critère de jugement principal", "Primary endpoint")}** : ${F.princ.texte}${(F.princ.vars || []).length ? ` (\`${F.princ.vars.join(", ")}\`)` : ""}`
      : "",
    "",
    `## ${T("Réponses", "Answers")}`,
    "",
    ...(v ? v.H : (sapState() || { H: [] }).H).map(id => {
      const A = v ? v.A : sapState().A;
      const q = sapQM()[id];
      return q ? `- ${q.s} : ${sapOptLab(A, id, A[id])}` : "";
    }),
    "",
    `## ${T("Schéma de l'analyse", "Analysis outline")}`,
    "",
    ...P0.S.flatMap((s, i) => [
      `${i + 1}. **${s.k}** : ${s.m}`,
      ...(s.dec ? [`   - ${s.dec.q} → ${s.dec.b.map(b => `${b[0]} : ${b[1]}`).join(" ; ")}`] : []),
      ...(s.d ? [`   - ${s.d}`] : []),
      ...(s.e ? [`   - ${T("Taille d'effet", "Effect size")} : ${s.e}`] : []),
      ...((s.t || []).length || (s.f || []).length ? [`   - DatAR : ${sapOutTxt(s)}`] : [])
    ]),
    "",
    ...(P0.W.length ? [`## ${T("Points de vigilance", "Cautions")}`, "", ...P0.W.map(w => "- " + w), ""] : []),
    `## ${T("Tableaux et figures prévus", "Planned tables and figures")}`,
    "",
    ...O.tabs.map(([n, k]) => `- ${T("Tableau", "Table")} ${n} — ${sapTabName(n)} (${lcL(k.join(", "))})`),
    ...O.figs.map(([n, k]) => `- Figure ${n} — ${sapFigName(n)} (${lcL(k.join(", "))})`),
    "",
    `## ${T("Texte pour la section Méthodes", "Text for the Methods section")}`,
    "",
    P0.M.join(" "),
    "",
    `## ${T("Références", "References")}`,
    "",
    ...[...P0.R].filter(id => RF[id]).map(id => `- **${RF[id][1]}** — ${RF[id][2]}${RF[id][3] ? ` ${RF[id][3]}` : ""} ${RF[id][5]}`),
    "",
    `<sub>${T("Plan produit avec DatAR (α = 0,05 bilatéral par défaut). Il aide à structurer l'analyse ; il ne remplace pas la relecture par un méthodologiste.", "Plan produced with DatAR (two-sided α = 0.05 by default). It helps structure the analysis; it does not replace review by a methodologist.")}</sub>`,
    ""
  ];
  return L.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n");
}
function sapDocxChildren(v) {
  const D = docx;
  const P0 = sapPlanOf(v);
  const F = FICHE() || {};
  const run = (t, o = {}) => new D.TextRun({ text: t, font: "Arial", size: o.size || 20, bold: o.bold, italics: o.it, color: o.color });
  const para = (t, o = {}) => new D.Paragraph({ spacing: { after: 100 }, children: [run(t, o)] });
  const h = (t, lv) =>
    new D.Paragraph({ spacing: { before: 240, after: 120 }, children: [run(t, { bold: true, size: lv === 1 ? 30 : 24 })] });
  const ch = [h(`${T("Plan d'analyse statistique", "Statistical analysis plan")} — ${F.acronyme || projName()}`, 1)];
  if (F.titre) ch.push(para(F.titre, { it: true }));
  ch.push(
    para(
      v
        ? T(
            `Version ${v.n}, figée le ${String(v.d).slice(0, 16).replace("T", " ")} par ${v.by || "—"}${v.rev ? `, relue par ${v.rev}` : ""}${v.motif ? `. Motif : ${v.motif}` : ""}. Contexte : ${sapCtxTxt(v.ctx)}. SHA-256 : ${v.hash}`,
            `Version ${v.n}, frozen ${String(v.d).slice(0, 16).replace("T", " ")} by ${v.by || "—"}${v.motif ? `. Reason: ${v.motif}` : ""}. Context: ${sapCtxTxt(v.ctx)}. SHA-256: ${v.hash}`
          )
        : T("Brouillon non figé.", "Unfrozen draft."),
      { size: 18, color: "555555" }
    )
  );
  if (F.objectif) ch.push(para(T("Objectif principal : ", "Primary objective: ") + F.objectif));
  if ((F.princ || {}).texte) ch.push(para(T("Critère de jugement principal : ", "Primary endpoint: ") + F.princ.texte));
  ch.push(...docxTable(sapTableR(v)), h(T("Texte pour la section Méthodes", "Text for the Methods section"), 2), para(P0.M.join(" ")));
  const RF = SAP_RF();
  ch.push(
    h(T("Références", "References"), 2),
    ...[...P0.R].filter(id => RF[id]).map(id => para(`${RF[id][1]} — ${RF[id][2]}${RF[id][3] ? " " + RF[id][3] : ""}`, { size: 18 }))
  );
  return ch;
}
/** Annexe du rapport des résultats. */
function sapReport() {
  const v = sapLast();
  if (!v) return null;
  return { table: sapTableR(v), versions: sapVersionsR(), meth: sapBuild(v.A).M.join(" "), v };
}

/* ---------- Plan et analyses réalisées ---------- */
/** Ensembles prévus (tableaux par type d'analyse, figures par type) d'après la dernière version figée, sinon le brouillon. */
function sapPlanned() {
  const S = (FICHE() || {}).sap;
  if (!S || (!(S.H || []).length && !(S.versions || []).length)) return null;
  const v = sapLast();
  const O = sapOutputs(sapBuild(v ? v.A : S.A));
  return { v, tabs: new Set(O.tabs.map(([n]) => SAP_TAB[n])), figs: new Set(O.figs.map(([n]) => SAP_FIG[n])), O };
}
function sapItemPlanned(it, PL) {
  PL = PL || sapPlanned();
  if (!PL || !it) return null;
  if (it.type === "manual" || it.ftype === "manual" || it.sensTable) return null;
  if (it.sens) return "sens";
  return it.kind === "table" ? (PL.tabs.has(it.type) ? "yes" : "no") : PL.figs.has(it.ftype) ? "yes" : "no";
}
/** Écarts entre une analyse réalisée et le plan au-delà du type (§ 4.6) : population, pondération, prise en compte du centre, statut du critère. */
function sapItemGaps(it, PL) {
  PL = PL || sapPlanned();
  if (!PL || !it || it.kind !== "table") return [];
  const A = PL.v ? PL.v.A : ((FICHE() || {}).sap || {}).A || {};
  const o = it.opts || {};
  const g = [];
  const F = FICHE() || {};
  const vars = typeof specVars === "function" ? specVars(it) : new Set();
  const princ = ((F.princ || {}).vars || []).some(v => vars.has(v));
  if (princ && A.adjO === "ps" && !["ps"].includes(it.type) && !o.wvar && !["desc", "contingency", "compare", "props"].includes(it.type))
    g.push(T("non pondéré par le score de propension prévu", "not weighted by the planned propensity score"));
  if (princ && A.centre && A.centre !== "none" && ["logit", "reg", "surv", "crisk", "winratio", "ps"].includes(it.type)) {
    const has =
      A.centre === "fe"
        ? !!(o.fe || o.clvar || o.strata || o.se === "cluster")
        : A.centre === "strat"
          ? !!(o.strata || o.fe)
          : it.type === "mixed";
    if (!has) g.push(T("centre non pris en compte comme prévu", "centre not handled as planned"));
  }
  const SP = (P.subpops || []).find(x => x.main);
  if (SP && princ && JSON.stringify(it.filters || []) !== JSON.stringify(SP.filters || []))
    g.push(T(`population différente de « ${SP.name} »`, `population differs from "${SP.name}"`));
  (F.second || []).forEach((c, i) => {
    if ((c.vars || []).some(v => vars.has(v)) && sapSecMode(A, i) === "explo")
      g.push(T(`critère secondaire ${i + 1} non planifié (exploratoire)`, `secondary endpoint ${i + 1} not planned (exploratory)`));
  });
  return g;
}
function sapBadge(it) {
  const PL = sapPlanned();
  const s = sapItemPlanned(it, PL);
  if (!s || s === "sens") return "";
  const v = PL.v ? `v${PL.v.n}` : T("brouillon", "draft");
  const gaps = s === "yes" ? sapItemGaps(it, PL) : [];
  if (gaps.length)
    return `<span class="pill warn" title="${esc(T(`Type d'analyse prévu au plan (${v}), avec écart : `, `Planned type (${v}), with deviation: `) + gaps.join(" ; "))}">${T("Prévu au plan, écart", "Planned, deviation")} : ${esc(gaps[0])}${gaps.length > 1 ? " …" : ""}</span>`;
  return s === "yes"
    ? `<span class="pill ok" title="${T(`Type d'analyse prévu au plan d'analyse (${v})`, `Analysis type planned in the analysis plan (${v})`)}">${T("Prévu au plan", "Planned")}</span>`
    : `<span class="pill" title="${T(`Type d'analyse absent du plan d'analyse (${v}) : résultat exploratoire`, `Analysis type not in the analysis plan (${v}): exploratory`)}">${T("Hors plan", "Not planned")}</span>`;
}
/** Phrase pour le texte Méthodes. */
function sapMethodsText() {
  const S = (FICHE() || {}).sap;
  if (!S || !(S.versions || []).length) return "";
  const v1 = S.versions[0],
    v = sapLast();
  const its = P.items || [];
  const first =
    its
      .map(it => it.created || "")
      .filter(Boolean)
      .sort()[0] || "";
  const avant = !first || String(v1.d) <= String(first).replace(" ", "T");
  const cx = v1.ctx || {};
  /* contexte réel du gel : données déjà chargées ? analyses déjà gardées ? critère principal déjà analysé ? */
  const quand = cx.princ
    ? T(", après l'analyse du critère principal", ", after the primary endpoint had been analysed")
    : cx.data
      ? avant && !cx.items
        ? T(", après le chargement des données et avant toute analyse gardée", ", after the data were loaded and before any saved analysis")
        : T(`, après le chargement des données${cx.items ? ` et ${cx.items} analyse(s) gardée(s)` : ""}`, ", after the data were loaded")
      : avant
        ? T(", avant le chargement des données et les premières analyses", ", before data loading and the first analyses")
        : "";
  const PL = sapPlanned();
  const hors = its.filter(it => sapItemPlanned(it, PL) === "no").length;
  return T(
    `Un plan d'analyse statistique a été rédigé et figé le ${String(v1.d).slice(0, 10)}${quand}${S.versions.length > 1 ? ` ; il a été modifié ${S.versions.length - 1} fois (version ${v.n} du ${String(v.d).slice(0, 10)}), les motifs étant tracés` : ""}.${hors ? " Les analyses qui n'y figuraient pas sont présentées comme exploratoires." : ""}`,
    `A statistical analysis plan was written and frozen on ${String(v1.d).slice(0, 10)}${quand}${S.versions.length > 1 ? `; it was amended ${S.versions.length - 1} time(s) (version ${v.n} of ${String(v.d).slice(0, 10)}), with reasons logged` : ""}.${hors ? " Analyses not in the plan are presented as exploratory." : ""}`
  );
}
/** Rapprochement plan ↔ réalisé, pour l'écran et l'export. */
function sapCompare() {
  const PL = sapPlanned();
  if (!PL) return null;
  const its = (P.items || []).filter(it => it.type !== "manual" && it.ftype !== "manual" && !it.sensTable);
  const tabs = PL.O.tabs.map(([n, k]) => ({
    n,
    key: SAP_TAB[n],
    kind: "table",
    name: sapTabName(n),
    why: k,
    done: its.filter(it => it.kind === "table" && it.type === SAP_TAB[n])
  }));
  const figs = PL.O.figs.map(([n, k]) => ({
    n,
    key: SAP_FIG[n],
    kind: "figure",
    name: sapFigName(n),
    why: k,
    done: its.filter(it => it.kind === "figure" && it.ftype === SAP_FIG[n])
  }));
  const hors = its.filter(it => sapItemPlanned(it, PL) === "no");
  const sens = its.filter(it => it.sens);
  const gaps = its
    .filter(it => sapItemPlanned(it, PL) === "yes")
    .map(it => ({ it, g: sapItemGaps(it, PL) }))
    .filter(x => x.g.length);
  return { PL, tabs, figs, hors, sens, gaps };
}

/* ---------- Figer une version ---------- */
async function sapFreeze() {
  const S = sapState();
  if (!S || !S.H.length) return;
  const F = FICHE();
  const last = sapLast();
  const n = (last ? last.n : 0) + 1;
  const nq = sapNextQ(S);
  const ctx = { data: !!P.loaded, items: (P.items || []).length, princ: !!(etapesEtat().find(e => e.k === "princ") || {}).auto };
  const html = `<p>${T(`La version ${n} du plan sera datée (${nowISO().slice(0, 16).replace("T", " ")}), empreintée (SHA-256) et rangée dans le projet${PF.h && PF.ok && PF.id === F.id ? " et son dossier (plan_analyse/)" : ""}. Elle ne pourra plus être modifiée : un changement ultérieur créera une nouvelle version, avec son motif.`, `Version ${n} will be dated, fingerprinted (SHA-256) and stored in the project. It cannot be changed afterwards: a later change creates a new version with its reason.`)}</p>
    ${nq ? `<p class="iv-note">${T(`Le questionnaire n'est pas terminé (prochaine question : « ${nq.s} »). Vous pouvez figer un plan partiel ; il sera signalé comme tel.`, `The questionnaire is not finished (next: "${nq.s}"). A partial plan will be flagged.`)}</p>` : ""}
    <p class="small">${T("Contexte enregistré avec la version : ", "Context recorded with the version: ")}${esc(sapCtxTxt(ctx))}.</p>
    ${ctx.princ ? `<p class="iv-note iv-err">${T("Le critère principal a déjà été analysé : la version sera datée après cette analyse, ce que le rapport indiquera.", "The primary endpoint has already been analysed: the version will be dated after that analysis.")}</p>` : ""}
    <label>${T("Rédigé par *", "Written by *")}<input id="sap-by" value="${esc((last && last.by) || F.porteur || "")}"></label>
    <label>${T("Relu ou validé par (facultatif)", "Reviewed or validated by (optional)")}<input id="sap-rev" value="${esc((last && last.rev) || "")}" placeholder="${T("ex. méthodologiste, biostatisticien", "e.g. methodologist, biostatistician")}"></label>
    ${last ? `<label>${T("Motif de la modification *", "Reason for the change *")}<textarea id="sap-mot" rows="3" placeholder="${T("ex. critère principal précisé avant l'analyse ; ajout d'une analyse de sensibilité demandée par le comité", "e.g. primary endpoint clarified before analysis")}"></textarea></label>` : ""}`;
  const r = await modal(T(`Figer la version ${n} du plan d'analyse`, `Freeze version ${n} of the analysis plan`), html, [
    { label: T("Annuler", "Cancel"), value: null },
    {
      label: T("Figer cette version", "Freeze this version"),
      primary: true,
      value: ov => ({
        by: $("#sap-by", ov).value.trim(),
        rev: $("#sap-rev", ov).value.trim(),
        motif: $("#sap-mot", ov) ? $("#sap-mot", ov).value.trim() : ""
      })
    }
  ]);
  if (!r) return;
  if (!r.by) {
    toast(T("Indiquez qui a rédigé le plan.", "State who wrote the plan."), "warn");
    return sapFreeze();
  }
  if (last && !r.motif) {
    toast(T("Indiquez le motif de la modification.", "State the reason for the change."), "warn");
    return sapFreeze();
  }
  const P0 = sapBuild(S.A);
  const O = sapOutputs(P0);
  const d = nowISO();
  const v = {
    n,
    d,
    by: r.by,
    rev: r.rev,
    motif: r.motif,
    A: { ...S.A },
    H: S.H.slice(),
    partiel: !!nq,
    txt: sapPlanText(P0, { n, d }),
    meth: P0.M.join(" "),
    tabs: O.tabs.map(x => x[0]),
    figs: O.figs.map(x => x[0]),
    ctx
  };
  v.hash = MK.sha256(JSON.stringify({ n, d, by: v.by, rev: v.rev, motif: v.motif, A: v.A, H: v.H, txt: v.txt, meth: v.meth }));
  S.versions.push(v);
  sapLog(
    T(
      `version ${n} figée par ${v.by}${v.motif ? ` — motif : ${v.motif}` : ""} (SHA-256 ${v.hash.slice(0, 12)}…)`,
      `version ${n} frozen by ${v.by}${v.motif ? ` — reason: ${v.motif}` : ""}`
    ),
    true
  );
  if (typeof resLog === "function" && P.loaded) resLog(T(`Plan d'analyse : version ${n} figée`, `Analysis plan: version ${n} frozen`));
  etapesSync();
  registreSave();
  const ok = await sapFolderSave();
  toast(
    T(
      `Version ${n} du plan figée${ok ? " et enregistrée dans le dossier du projet (plan_analyse/)" : ""}.`,
      `Plan version ${n} frozen${ok ? " and saved to the project folder" : ""}.`
    ),
    "ok",
    6000
  );
  renderPlan();
}
const sapFile = v => `plan_analyse/plan_analyse_v${v.n}_${String(v.d).slice(0, 10)}`;
/** Écrit les versions figées (sans jamais réécrire une version déjà présente) et le journal du plan dans le dossier du projet. */
async function sapFolderSave() {
  const F = FICHE();
  const S = F && F.sap;
  if (!S || !PF.h || !PF.ok || PF.id !== F.id) return false;
  try {
    for (const v of S.versions) {
      const b = sapFile(v);
      if (!(await pfExists(b + ".md"))) await pfWrite(b + ".md", new Blob([sapMD(v)], { type: "text/markdown" }));
      if (!(await pfExists(b + ".json"))) await pfWrite(b + ".json", new Blob([JSON.stringify(v, null, 2)], { type: "application/json" }));
    }
    await pfWrite(
      "plan_analyse/journal_plan.csv",
      new Blob(
        [
          csvOf(
            S.journal.map(j => ({ Date: j.d, Action: j.t })),
            ["Date", "Action"]
          )
        ],
        { type: "text/csv" }
      )
    );
    return true;
  } catch (e) {
    toast(
      T("Plan d'analyse : écriture dans le dossier du projet impossible : ", "Analysis plan: could not write to the project folder: ") +
        ((e && e.message) || e),
      "warn",
      8000
    );
    return false;
  }
}
/** Feuille du classeur. */
function sapSheetRows() {
  const S = (FICHE() || {}).sap;
  if (!S || (!S.H.length && !S.versions.length)) return null;
  const rows = [];
  S.versions.forEach(v => {
    const P0 = sapBuild(v.A);
    P0.S.forEach((s, i) =>
      rows.push({
        Version: v.n,
        Date: v.d,
        Etape: i + 1,
        Element: s.k,
        Choix: s.m,
        Detail: [s.d, s.e].filter(Boolean).join(" — "),
        DatAR: sapOutTxt(s),
        Redige_par: v.by,
        Motif: v.motif || "",
        SHA256: v.hash
      })
    );
  });
  if (sapDirty())
    sapBuild(S.A).S.forEach((s, i) =>
      rows.push({
        Version: T("brouillon", "draft"),
        Date: "",
        Etape: i + 1,
        Element: s.k,
        Choix: s.m,
        Detail: [s.d, s.e].filter(Boolean).join(" — "),
        DatAR: sapOutTxt(s),
        Redige_par: "",
        Motif: "",
        SHA256: ""
      })
    );
  return rows;
}
const SAP_COLS = ["Version", "Date", "Etape", "Element", "Choix", "Detail", "DatAR", "Redige_par", "Motif", "SHA256"];

/* ---------- Écran ---------- */
function sapStepHTML(s, i, A) {
  const click = s.q && !s.g && s.q in A;
  const chips = [
    ...(s.t || []).map(n => `<span>${T("Tableau", "Table")} ${n}</span>`),
    ...(s.f || []).map(n => `<span>Figure ${n}</span>`)
  ].join("");
  return `<li class="sap-st${s.g ? " ghost" : ""}${!s.g && s.on ? " on" : ""}">${click ? `<button class="sap-dot" type="button" data-sape="${s.q}" aria-label="${T("Modifier", "Edit")} : ${esc(s.k)}" title="${T("Modifier cette réponse", "Change this answer")}">${i + 1}</button>` : `<span class="sap-dot" aria-hidden="true">${i + 1}</span>`}
    <div class="sap-card"><div class="sap-k">${esc(s.k)}</div><div class="sap-m">${esc(s.m)}</div>${s.d ? `<div class="sap-d">${esc(s.d)}</div>` : ""}
    ${s.dec ? `<div class="sap-dq"><span class="sap-dia" aria-hidden="true"></span>${esc(s.dec.q)}</div><div class="sap-br">${s.dec.b.map(b => `<div class="sap-b"><i>${esc(b[0])}</i>${esc(b[1])}</div>`).join("")}</div>` : ""}
    ${s.e ? `<div class="sap-d"><b>${T("Taille d'effet", "Effect size")} :</b> ${esc(s.e)}</div>` : ""}${chips ? `<div class="sap-chips">${chips}</div>` : ""}
    ${s.sec !== undefined ? `<label class="sap-sec">${T("Statut", "Status")} <select data-sapsec="${s.sec}"><option value="plan" ${s.mode !== "explo" ? "selected" : ""}>${T("planifié", "planned")}</option><option value="explo" ${s.mode === "explo" ? "selected" : ""}>${T("non planifié / exploratoire", "not planned / exploratory")}</option></select></label>` : ""}</div></li>`;
}
function renderPlan() {
  const host = $("#v-plan");
  if (!host) return;
  const F = FICHE();
  if (!F) {
    host.innerHTML = `<div class="empty"><h2>${T("Plan d'analyse statistique", "Statistical analysis plan")}</h2><p>${T("Le plan d'analyse est propre à chaque projet : enregistrez d'abord la fiche du projet (onglet Projet). Il peut se rédiger avant les données, au stade du protocole.", "The analysis plan belongs to a project: register the project sheet first (Project tab). It can be written before the data, at protocol stage.")}</p><button class="btn pri" id="sap-gop">${T("Aller à l'onglet Projet", "Go to the Project tab")}</button></div>`;
    $("#sap-gop", host).onclick = () => go("projet");
    return;
  }
  const S = sapState();
  const QM = sapQM();
  const q = sapNextQ(S);
  const P0 = sapBuild(S.A);
  const last = S.H[S.H.length - 1];
  const v = sapLast();
  const dirty = sapDirty();
  const pre = SAP_UI.pre;
  const status = !v
    ? S.H.length
      ? `<span class="pill warn">${T("Brouillon non figé", "Unfrozen draft")}</span>`
      : `<span class="pill">${T("Plan non commencé", "Plan not started")}</span>`
    : dirty
      ? `<span class="pill warn">${T(`Modifié depuis la version ${v.n} : figez une nouvelle version`, `Changed since version ${v.n}: freeze a new version`)}</span>`
      : `<span class="pill ok">${T(`Version ${v.n} figée le ${String(v.d).slice(0, 10)}`, `Version ${v.n} frozen on ${String(v.d).slice(0, 10)}`)}${v.partiel ? T(" (partielle)", " (partial)") : ""}</span>`;
  let qh = "";
  if (q) {
    qh = `<div class="sap-qn"><span>${T("Question", "Question")} ${S.H.length + 1}</span><span>${esc(q.s)}</span></div><h2 class="sap-qt" id="sap-qtt">${esc(q.t(S.A))}</h2>
      <div class="sap-opts" role="group" aria-labelledby="sap-qtt">${q
        .o(S.A)
        .map(
          o =>
            `<button type="button" class="sap-opt${pre && pre.id === q.id && pre.v === o[0] ? " cur" : ""}" data-sapv="${esc(o[0])}"><b>${esc(o[1])}</b>${o[2] ? `<span>${esc(o[2])}</span>` : ""}${pre && pre.id === q.id && pre.v === o[0] ? `<em>${T("réponse précédente", "previous answer")}</em>` : ""}</button>`
        )
        .join("")}</div>
      <details class="sap-help"><summary>${T("Pourquoi cette question ?", "Why this question?")}</summary><p>${esc(q.h)}</p></details>`;
  } else
    qh = `<div class="sap-done"><h2 class="sap-qt">${T("Plan complet", "Plan complete")}</h2><p>${T("Le schéma récapitule l'analyse. Cliquez sur un numéro du schéma ou sur une réponse pour la changer. Figez ensuite le plan pour le dater.", "The outline sums up the analysis. Click a number or an answer to change it, then freeze the plan to date it.")}</p></div>`;
  qh += `<div class="sap-nav">${pre && q && q.id === pre.id ? `<button class="btn sm pri" type="button" id="sap-keep">${T("Garder la réponse précédente", "Keep the previous answer")}</button>` : ""}<button class="btn sm" type="button" id="sap-bk" ${S.H.length ? "" : "disabled"}>${T("Question précédente", "Previous question")}</button>${!S.H.length ? `<button class="btn sm" type="button" id="sap-pre">${T("Préremplir d'après la fiche", "Prefill from the project sheet")}</button>` : `<button class="btn sm" type="button" id="sap-rs">${T("Recommencer", "Start over")}</button>`}</div>`;
  const steps = P0.S.map(s => ({ ...s, on: false }));
  const hit = steps.filter(s => s.q && s.q === last);
  (hit.length ? hit : steps.slice(-1)).forEach(s => {
    s.on = true;
  });
  if (q) steps.push({ g: 1, k: T("Prochaine étape", "Next step"), m: q.s });
  const O = sapOutputs(P0);
  const TD = SAP_TD(),
    FT = SAP_FT();
  const C = sapCompare();
  const doneOf = (kind, n) => {
    const r = C && (kind === "t" ? C.tabs : C.figs).find(x => x.n === n);
    return r ? r.done : [];
  };
  const outCard = (kind, n, why) => {
    const dn = doneOf(kind, n);
    const key = kind === "t" ? SAP_TAB[n] : SAP_FIG[n];
    return `<article class="sap-oc">${kind === "t" ? `<div class="sap-n" aria-hidden="true">${n}</div>` : `<svg class="sap-ic" viewBox="0 0 64 42" aria-hidden="true">${SAP_IC[n] || ""}</svg>`}<div><h4>${kind === "t" ? T("Tableau", "Table") : "Figure"} ${n} · ${esc(kind === "t" ? sapTabName(n) : sapFigName(n))}</h4><p>${esc((kind === "t" ? TD : FT)[n] || "")}</p><p class="muted small">${T("Pour : ", "For: ")}${esc(why.join(", ").toLowerCase())}</p>
      <p class="small">${
        dn.length
          ? `<span class="pill ok">${T(`réalisé (${dn.length})`, `done (${dn.length})`)}</span> ${dn
              .slice(0, 3)
              .map(it => esc(it.title))
              .join(" ; ")}`
          : P.loaded
            ? `<span class="pill warn">${T("pas encore réalisé", "not done yet")}</span>`
            : ""
      }
      ${P.loaded && key ? ` <button class="btn xs" type="button" data-sapgo="${kind}:${key}">${kind === "t" ? T("Préparer dans Tableaux", "Prepare in Tables") : T("Préparer dans Figures", "Prepare in Figures")}</button>` : ""}</p></div></article>`;
  };
  const RF = SAP_RF();
  const rs = [...P0.R].map(id => [id, RF[id]]).filter(x => x[1]);
  const grp = g =>
    rs
      .filter(x => x[1][0] === g)
      .map(
        ([, r]) =>
          `<li><b>${esc(r[1])}</b><p class="small muted">${esc(r[2])}${r[3] ? ` <span class="code">${esc(r[3].replace("https://doi.org/", "doi:"))}</span>` : ""}</p><p class="small">${esc(r[5])}</p></li>`
      )
      .join("");
  host.innerHTML = `<p class="lead">${T("Plan d'analyse statistique du projet : répondez aux questions une à une ; le schéma de l'analyse se construit à mesure, avec les tableaux et figures DatAR à produire, les recommandations qui fondent chaque choix et un brouillon du texte Méthodes. Figez le plan pour le dater avant l'analyse : chaque version est datée, empreintée et tracée, et les analyses réalisées sont rapprochées du plan (prévues ou exploratoires).", "Project analysis plan: answer the questions one by one; the outline builds up with the DatAR tables and figures to produce, the guidance behind each choice and a draft Methods text. Freeze the plan to date it before analysis: each version is dated, fingerprinted and logged, and analyses are matched against the plan (planned or exploratory).")}</p>
    <div class="toolbar sap-bar">${status}<span class="muted small">${esc(F.acronyme || projName())}${F.princ && F.princ.texte ? " · " + T("critère principal : ", "primary endpoint: ") + esc(F.princ.texte) : ""}</span><span class="sp"></span>
      <button class="btn sm pri" id="sap-frz" ${S.H.length && (dirty || !v) ? "" : "disabled"}>${v ? T(`Figer la version ${v.n + 1}`, `Freeze version ${v.n + 1}`) : T("Figer la version 1", "Freeze version 1")}</button>
      <button class="btn sm" id="sap-md" ${S.H.length ? "" : "disabled"}>Markdown</button><button class="btn sm" id="sap-docx" ${S.H.length ? "" : "disabled"}>Word</button><button class="btn sm" id="sap-cp" ${S.H.length ? "" : "disabled"}>${T("Copier le plan", "Copy the plan")}</button></div>
    <div class="sap-work"><div class="sap-qcol"><div class="sap-qp" id="sap-qp" aria-live="polite">${qh}</div>
      ${S.H.length ? `<div class="sap-ans"><h3>${T("Vos réponses", "Your answers")}</h3><ol>${S.H.map(id => (QM[id] ? `<li><button type="button" data-sape="${id}"><span>${esc(QM[id].s)}</span><span>${esc(sapOptLab(S.A, id, S.A[id]))}${S.pre.includes(id) ? ` <em class="muted">${T("(d'après la fiche)", "(from the sheet)")}</em>` : ""}</span></button></li>` : "")).join("")}</ol></div>` : ""}</div>
      <div class="sap-map"><div class="sap-maph"><h2>${T("Schéma de l'analyse", "Analysis outline")}</h2><p class="small muted">${P0.S.length ? T("Cliquez sur un numéro pour modifier", "Click a number to edit") : T("Se construit à chaque réponse", "Builds up with each answer")}</p></div>
        <ol class="sap-route">${steps.map((s, i) => sapStepHTML(s, i, S.A)).join("")}</ol>${P0.W.length ? `<div class="sap-warns">${P0.W.map(w => `<p>${esc(w)}</p>`).join("")}</div>` : ""}</div></div>
    <h2>${T("Tableaux et figures prévus", "Planned tables and figures")}</h2>
    ${
      O.tabs.length || O.figs.length
        ? `<p class="small muted">${T("Numérotation des types de tableaux et de figures de DatAR. « Préparer » ouvre l'onglet avec le type choisi ; un élément gardé dans Exploratoire est marqué « Prévu au plan » ou « Hors plan ».", 'DatAR table and figure type numbers. "Prepare" opens the tab with the type selected; kept items are marked "Planned" or "Not planned".')}</p>
      <h3>${T("Tableaux", "Tables")} (${O.tabs.length})</h3><div class="sap-outs">${O.tabs.map(([n, k]) => outCard("t", n, k)).join("")}</div><h3>${T("Figures", "Figures")} (${O.figs.length})</h3><div class="sap-outs">${O.figs.map(([n, k]) => outCard("f", n, k)).join("")}</div>`
        : `<p class="muted">${T("Les propositions apparaissent après les premières réponses.", "Proposals appear after the first answers.")}</p>`
    }
    ${C && (C.hors.length || C.sens.length) ? `<h3>${T("Réalisé hors plan", "Done outside the plan")} (${C.hors.length})</h3><p class="small">${C.hors.length ? T("Ces analyses ne figurent pas au plan : elles sont exploratoires et doivent être présentées comme telles. ", "These analyses are not in the plan: they are exploratory. ") + C.hors.map(it => `<span class="pill">${esc(it.title)}</span>`).join(" ") : T("Aucune.", "None.")}${C.sens.length ? `<br>${T(`${C.sens.length} analyse(s) de sensibilité rattachée(s) à une analyse.`, `${C.sens.length} sensitivity analysis(es) attached to an analysis.`)}` : ""}</p>` : ""}
    ${C && C.gaps.length ? `<h3>${T("Prévu au plan, réalisé avec un écart", "Planned, done with a deviation")} (${C.gaps.length})</h3><ul class="small">${C.gaps.map(x => `<li><b>${esc(x.it.title)}</b> : ${esc(x.g.join(" ; "))}</li>`).join("")}</ul>` : ""}
    <h2>${T("Recommandations sur lesquelles repose le plan", "Guidance behind the plan")}</h2>
    <div class="sap-recs"><div><h3>${T("Grilles de rédaction", "Reporting guidelines")}</h3><ul class="sap-rl">${grp("r")}</ul></div><div><h3>${T("Méthodologie", "Methodology")}</h3><ul class="sap-rl">${grp("m")}</ul></div></div>
    <h2>${T("Texte pour la section Méthodes", "Text for the Methods section")}</h2><p class="small muted">${T("Brouillon à adapter : remplacez « le critère principal » par le nom de votre variable. Le texte Méthodes de Résultats › Définitif, lui, décrit les analyses réalisées.", "Draft to adapt. The Methods text in Results › Final describes the analyses actually done.")}</p>
    <div class="sap-meth" id="sap-meth">${esc(P0.M.length ? P0.M.join(" ") : T("Le texte se rédige au fil des réponses.", "The text builds up with the answers."))}</div><div class="toolbar"><button class="btn sm" id="sap-cpm" ${P0.M.length ? "" : "disabled"}>${T("Copier le texte", "Copy the text")}</button></div>
    <h2>${T("Versions et journal du plan", "Plan versions and log")}</h2>
    ${
      S.versions.length
        ? `<div class="scroll"><table class="data"><caption class="sr">${T("Versions du plan d'analyse", "Plan versions")}</caption><thead><tr><th>${T("Version", "Version")}</th><th>${T("Figée le", "Frozen")}</th><th>${T("Rédigé par", "Written by")}</th><th>${T("Relu par", "Reviewed by")}</th><th>${T("Motif", "Reason")}</th><th>${T("Contexte", "Context")}</th><th>SHA-256</th><th></th></tr></thead><tbody>
      ${S.versions
        .slice()
        .reverse()
        .map(
          x => `<tr><td><b>v${x.n}</b>${x.partiel ? ` <span class="pill warn">${T("partielle", "partial")}</span>` : ""}</td><td>${esc(String(x.d).slice(0, 16).replace("T", " "))}</td><td>${esc(x.by || "")}</td><td>${esc(x.rev || "")}</td><td>${esc(x.motif || T("première version", "first version"))}</td><td class="small">${esc(sapCtxTxt(x.ctx))}</td><td><code title="${esc(x.hash)}">${esc(x.hash.slice(0, 12))}…</code></td>
        <td><button class="btn xs" data-sapvmd="${x.n}">Markdown</button> <button class="btn xs" data-sapvdx="${x.n}">Word</button>${x.n > 1 ? ` <button class="btn xs" data-sapvdf="${x.n}">${T("Écarts avec la précédente", "Changes from previous")}</button>` : ""}</td></tr>`
        )
        .join("")}</tbody></table></div>`
        : `<p class="muted">${T("Aucune version figée. Un plan figé avant l'analyse atteste que les analyses principales ont été choisies a priori (recommandations SAP de Gamble 2017, ICH E9).", "No frozen version yet. A plan frozen before analysis shows the primary analyses were chosen a priori.")}</p>`
    }
    ${
      S.journal.length
        ? `<details><summary>${T(`Journal du plan (${S.journal.length} action(s))`, `Plan log (${S.journal.length} action(s))`)}</summary><ul class="small">${S.journal
            .slice()
            .reverse()
            .slice(0, 200)
            .map(j => `<li>${esc(String(j.d).slice(0, 16).replace("T", " "))} — ${esc(j.t)}</li>`)
            .join("")}</ul></details>`
        : ""
    }
    <p class="small muted">${T("Outil d'aide fondé sur le référentiel des tests, tableaux et figures de DatAR (α = 0,05 bilatéral par défaut). Il aide à structurer un plan ; il ne remplace pas la relecture par un méthodologiste.", "Support tool based on DatAR's tests, tables and figures (two-sided α = 0.05 by default). It does not replace review by a methodologist.")}</p>`;
  /* événements */
  $$("[data-sapv]", host).forEach(
    b =>
      (b.onclick = () => {
        const qq = sapNextQ(S);
        if (qq) sapAnswer(qq.id, b.dataset.sapv);
      })
  );
  $$("[data-sape]", host).forEach(b => (b.onclick = () => sapEdit(b.dataset.sape)));
  $$("[data-sapsec]", host).forEach(
    sl =>
      (sl.onchange = () => {
        const S2 = sapState();
        if (!S2) return;
        S2.A["sec_" + sl.dataset.sapsec] = sl.value;
        sapLog(
          T(
            `Critère secondaire ${+sl.dataset.sapsec + 1} : ${sl.value === "explo" ? "non planifié / exploratoire" : "planifié"}`,
            `Secondary endpoint ${+sl.dataset.sapsec + 1}: ${sl.value}`
          )
        );
        renderPlan();
      })
  );
  const kp = $("#sap-keep", host);
  if (kp) kp.onclick = () => sapAnswer(pre.id, pre.v);
  const bk = $("#sap-bk", host);
  if (bk)
    bk.onclick = () => {
      if (S.H.length) sapEdit(S.H[S.H.length - 1]);
    };
  const rs0 = $("#sap-rs", host);
  if (rs0)
    rs0.onclick = async () => {
      const ok = await modal(
        T("Recommencer le plan", "Start the plan over"),
        `<p>${T("Les réponses du brouillon seront effacées. Les versions figées et le journal sont conservés.", "Draft answers will be cleared. Frozen versions and the log are kept.")}</p>`,
        [
          { label: T("Annuler", "Cancel"), value: false },
          { label: T("Recommencer", "Start over"), primary: true, value: true }
        ]
      );
      if (!ok) return;
      S.A = {};
      S.H = [];
      S.pre = [];
      SAP_UI.pre = null;
      SAP_UI.redo = null;
      sapLog(T("brouillon recommencé", "draft restarted"));
      renderPlan();
    };
  const pr0 = $("#sap-pre", host);
  if (pr0)
    pr0.onclick = () => {
      const n = sapPrefill();
      toast(
        n
          ? T(`${n} réponse(s) préremplie(s) d'après la fiche ; vérifiez-les.`, `${n} answer(s) prefilled; check them.`)
          : T("La fiche ne permet pas de préremplir de réponse (nature, schéma, critère principal).", "Nothing to prefill from the sheet."),
        n ? "ok" : "warn"
      );
      renderPlan();
    };
  $("#sap-frz", host).onclick = () => sapFreeze();
  const base = () => `plan_analyse_${slug(F.acronyme || projName())}`;
  $("#sap-md", host).onclick = () => {
    download(`${base()}_${dirty || !v ? "brouillon" : "v" + v.n}.md`, sapMD(dirty || !v ? null : v), "text/markdown;charset=utf-8");
    sapLog(T("plan téléchargé (Markdown)", "plan downloaded (Markdown)"));
  };
  $("#sap-docx", host).onclick = async () => {
    download(`${base()}_${dirty || !v ? "brouillon" : "v" + v.n}.docx`, await docxBlob(sapDocxChildren(dirty || !v ? null : v)));
    sapLog(T("plan téléchargé (Word)", "plan downloaded (Word)"));
  };
  const cp = async txt => {
    try {
      await navigator.clipboard.writeText(txt);
      toast(T("Copié dans le presse-papiers.", "Copied to the clipboard."), "ok");
    } catch (e) {
      toast(
        T("Copie bloquée par le navigateur : utilisez le téléchargement Markdown.", "Copy blocked: use the Markdown download."),
        "warn"
      );
    }
  };
  $("#sap-cp", host).onclick = () => cp(sapPlanText(P0, dirty ? null : v));
  const cpm = $("#sap-cpm", host);
  if (cpm) cpm.onclick = () => cp(P0.M.join(" "));
  $$("[data-sapvmd]", host).forEach(
    b =>
      (b.onclick = () => {
        const x = S.versions.find(y => y.n === +b.dataset.sapvmd);
        download(`${base()}_v${x.n}.md`, sapMD(x), "text/markdown;charset=utf-8");
      })
  );
  $$("[data-sapvdx]", host).forEach(
    b =>
      (b.onclick = async () => {
        const x = S.versions.find(y => y.n === +b.dataset.sapvdx);
        download(`${base()}_v${x.n}.docx`, await docxBlob(sapDocxChildren(x)));
      })
  );
  $$("[data-sapvdf]", host).forEach(b => (b.onclick = () => sapDiffDialog(+b.dataset.sapvdf)));
  $$("[data-sapgo]", host).forEach(
    b =>
      (b.onclick = () => {
        const [k, key] = b.dataset.sapgo.split(":");
        if (k === "t") {
          AN.spec = defaultSpec(key);
          go("tables");
        } else {
          FG.spec = defaultFig(key);
          go("figures");
        }
      })
  );
  labelize(host);
}
/** Écarts entre une version et la précédente (réponses et étapes). */
function sapDiffDialog(n) {
  const S = sapState();
  const b = S.versions.find(v => v.n === n),
    a = S.versions.find(v => v.n === n - 1);
  if (!a || !b) return;
  const QM = sapQM();
  const ids = [...new Set([...a.H, ...b.H])];
  const rows = ids
    .filter(id => a.A[id] !== b.A[id])
    .map(
      id =>
        `<tr><th scope="row">${esc((QM[id] || { s: id }).s)}</th><td>${esc(id in a.A ? sapOptLab(a.A, id, a.A[id]) : "—")}</td><td>${esc(id in b.A ? sapOptLab(b.A, id, b.A[id]) : "—")}</td></tr>`
    )
    .join("");
  const sa = sapBuild(a.A).S.map(s => `${s.k} : ${s.m}`),
    sb = sapBuild(b.A).S.map(s => `${s.k} : ${s.m}`);
  modal(
    T(`Version ${n} et version ${n - 1}`, `Version ${n} vs ${n - 1}`),
    `<p><b>${T("Motif", "Reason")} :</b> ${esc(b.motif || "—")}</p><div class="scroll"><table class="data"><thead><tr><th>${T("Question", "Question")}</th><th>v${n - 1}</th><th>v${n}</th></tr></thead><tbody>${rows || `<tr><td colspan="3" class="muted">${T("Réponses identiques.", "Same answers.")}</td></tr>`}</tbody></table></div>
    <h3>${T("Étapes retirées", "Steps removed")}</h3><ul class="small">${
      sa
        .filter(x => !sb.includes(x))
        .map(x => `<li>${esc(x)}</li>`)
        .join("") || `<li class="muted">${T("aucune", "none")}</li>`
    }</ul><h3>${T("Étapes ajoutées", "Steps added")}</h3><ul class="small">${
      sb
        .filter(x => !sa.includes(x))
        .map(x => `<li>${esc(x)}</li>`)
        .join("") || `<li class="muted">${T("aucune", "none")}</li>`
    }</ul>`,
    [{ label: T("Fermer", "Close"), value: null }],
    { wide: true }
  );
}
