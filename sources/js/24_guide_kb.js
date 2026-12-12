// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Aide au choix des tests : fiches des tests et méthodes de DatAR (description, intérêt, situations d'usage,
   situations où le test n'est pas licite, seuils habituellement retenus, interprétation) et guide « quel test
   pour quelle question ». Les textes sont volontairement généralistes : ils rappellent les règles usuelles,
   sans remplacer l'avis d'un méthodologiste.
   Champs : l (nom), f (famille), d (description), i (intérêt), q (quand l'utiliser), n (quand il n'est pas licite),
   s (seuils habituels), r (interprétation), a (analyse DatAR correspondante, facultatif).
   ===================================================================== */
const TKB = {
  /* ---------- description ---------- */
  desc: {
    l: "Statistiques descriptives (Tableau 1)",
    f: "Décrire",
    a: "desc",
    d: "Résumé de chaque variable : moyenne ± écart-type ou médiane [intervalle interquartile] pour les variables quantitatives, effectif et pourcentage pour les variables qualitatives, éventuellement par groupe.",
    i: "Montre qui a été étudié et permet au lecteur de juger de la comparabilité des groupes et de la généralisation des résultats.",
    q: "Toujours, en première étape ; par groupe de traitement ou d'exposition.",
    n: "Ne pas présenter la moyenne d'une variable très asymétrique (durées de séjour, biologie) sans la médiane ; dans un essai randomisé, ne pas tester les différences à l'inclusion (CONSORT).",
    s: "Moyenne ± ET si la distribution est à peu près symétrique ; médiane [Q1 ; Q3] sinon. Pourcentages calculés sur les données disponibles, avec le nombre de manquants.",
    r: "Décrit, ne prouve rien : une différence à l'inclusion s'apprécie par son ampleur (différence moyenne standardisée), pas par un p."
  },
  wilson: {
    l: "Intervalle de confiance de Wilson (proportion)",
    f: "Décrire",
    a: "props",
    d: "Intervalle de confiance à 95 % d'une proportion par la méthode du score de Wilson.",
    i: "Reste correct pour les petits effectifs et les proportions proches de 0 % ou 100 %, contrairement à l'intervalle de Wald (p ± 1,96 × ES).",
    q: "Pour toute proportion (prévalence, incidence cumulée, taux de complications…), surtout si n < 100 ou si la proportion est extrême.",
    n: "Données non indépendantes (plusieurs mesures par patient) : l'intervalle est trop étroit.",
    s: "Niveau de confiance 95 % habituellement.",
    r: "L'intervalle contient la vraie proportion dans 95 % des échantillons ; un intervalle large signale un effectif insuffisant."
  },
  shapiro: {
    l: "Test de Shapiro-Wilk (normalité)",
    f: "Conditions d'application",
    a: "compare",
    d: "Teste l'hypothèse que les valeurs proviennent d'une loi normale.",
    i: "Aide à choisir entre un test paramétrique (t de Student, ANOVA) et un test non paramétrique (Mann-Whitney, Kruskal-Wallis).",
    q: "Pour chaque groupe d'une variable quantitative avant une comparaison de moyennes, en complément de l'histogramme.",
    n: "Grands effectifs (n > 200 par groupe) : rejette pour des écarts sans importance, alors que le t de Student est robuste ; très petits effectifs (n < 10) : manque de puissance. Ne jamais l'utiliser seul.",
    s: "Normalité rejetée si p < 0,05.",
    r: "p < 0,05 : écart à la normalité ; p ≥ 0,05 : pas d'écart détecté (ce n'est pas une preuve de normalité). Regarder aussi la forme de la distribution."
  },
  levene: {
    l: "Test de Levene (égalité des variances)",
    f: "Conditions d'application",
    a: "compare",
    d: "Compare la dispersion (variance) d'une variable entre groupes, sur les écarts à la médiane (version robuste de Brown-Forsythe).",
    i: "Oriente vers le test de Welch quand les variances diffèrent.",
    q: "Avant un t de Student ou une ANOVA ; de nombreux auteurs recommandent d'utiliser Welch d'emblée.",
    n: "Ne doit pas servir à décider seul : un p non significatif n'établit pas l'égalité des variances.",
    s: "Variances jugées différentes si p < 0,05 ; rapport des écarts-types > 2 préoccupant même si p ≥ 0,05.",
    r: "Si p < 0,05, préférer le test de Welch (t ou ANOVA)."
  },
  smd: {
    l: "Différence moyenne standardisée (DMS)",
    f: "Décrire",
    a: "desc",
    d: "Différence entre groupes exprimée en écarts-types (d de Cohen pour les variables quantitatives, équivalent pour les proportions).",
    i: "Mesure l'ampleur d'un déséquilibre indépendamment de l'effectif, contrairement au p.",
    q: "Comparer les groupes à l'inclusion (essai, cohorte) ; vérifier l'équilibre après appariement ou pondération sur le score de propension.",
    n: "Pas d'interprétation causale ; peu informatif pour une variable qualitative à nombreuses modalités.",
    s: "|DMS| < 0,1 : déséquilibre négligeable ; 0,1 à 0,2 : modéré ; > 0,2 : important.",
    r: "Une DMS > 0,1 sur un facteur pronostique justifie un ajustement."
  },
  /* ---------- deux groupes indépendants ---------- */
  student: {
    l: "Test t de Student",
    f: "Comparer deux groupes",
    a: "compare",
    d: "Compare les moyennes d'une variable quantitative entre deux groupes indépendants.",
    i: "Test le plus puissant quand ses conditions sont réunies ; fournit la différence de moyennes et son IC 95 %.",
    q: "Variable quantitative, 2 groupes indépendants, distribution à peu près normale dans chaque groupe (ou n ≥ 30 par groupe), variances voisines.",
    n: "Données appariées (même patient mesuré deux fois) → t apparié ; forte asymétrie avec petits effectifs → Mann-Whitney ; variances très différentes → Welch ; variable ordinale (score de douleur à 5 niveaux) → Mann-Whitney.",
    s: "Significatif si p < 0,05 (bilatéral) ; IC 95 % de la différence.",
    r: "p < 0,05 : moyennes différentes ; la pertinence clinique se juge sur la différence et son IC, pas sur le p."
  },
  welch: {
    l: "Test t de Welch",
    f: "Comparer deux groupes",
    a: "compare",
    d: "Variante du t de Student qui ne suppose pas l'égalité des variances (correction des degrés de liberté).",
    i: "Aussi puissant que Student quand les variances sont égales, et correct quand elles ne le sont pas : choix par défaut recommandé.",
    q: "Comme le t de Student, notamment si les effectifs ou les écarts-types des deux groupes diffèrent.",
    n: "Mêmes limites que Student : données appariées, forte asymétrie avec petits effectifs, variables ordinales.",
    s: "p < 0,05 ; IC 95 % de la différence.",
    r: "Comme le t de Student."
  },
  mwu: {
    l: "Test de Mann-Whitney (Wilcoxon rangs)",
    f: "Comparer deux groupes",
    a: "compare",
    d: "Test non paramétrique : compare les distributions (rangs) d'une variable quantitative ou ordinale entre deux groupes indépendants.",
    i: "Ne suppose pas la normalité ; robuste aux valeurs extrêmes.",
    q: "Variable asymétrique, ordinale (scores), petits effectifs, valeurs extrêmes.",
    n: "Données appariées → Wilcoxon signé ; ne compare pas strictement les médianes si les formes de distribution diffèrent.",
    s: "p < 0,05.",
    r: "p < 0,05 : une des distributions tend à prendre des valeurs plus élevées ; rapporter les médianes [IQR] et, si possible, la différence de Hodges-Lehmann."
  },
  /* ---------- plus de deux groupes ---------- */
  anova: {
    l: "Analyse de variance (ANOVA à un facteur)",
    f: "Comparer plus de deux groupes",
    a: "compare",
    d: "Compare les moyennes d'une variable quantitative entre 3 groupes ou plus.",
    i: "Un seul test global évite l'inflation du risque d'erreur liée aux multiples t de Student.",
    q: "Variable quantitative à peu près normale dans chaque groupe, variances voisines, groupes indépendants.",
    n: "Variances inégales → ANOVA de Welch ; asymétrie et petits effectifs → Kruskal-Wallis ; mesures répétées → ANOVA à mesures répétées ou modèle mixte.",
    s: "Test global significatif si p < 0,05 ; comparaisons deux à deux ensuite (Tukey).",
    r: "p < 0,05 : au moins une moyenne diffère ; l'ANOVA ne dit pas laquelle."
  },
  welch_anova: {
    l: "ANOVA de Welch",
    f: "Comparer plus de deux groupes",
    a: "compare",
    d: "ANOVA qui ne suppose pas l'égalité des variances.",
    i: "Correcte quand les dispersions ou les effectifs diffèrent entre groupes.",
    q: "Comme l'ANOVA, avec des variances ou des effectifs inégaux.",
    n: "Mêmes limites que l'ANOVA (mesures répétées, forte asymétrie avec petits effectifs).",
    s: "p < 0,05.",
    r: "Comme l'ANOVA."
  },
  kruskal: {
    l: "Test de Kruskal-Wallis",
    f: "Comparer plus de deux groupes",
    a: "compare",
    d: "Équivalent non paramétrique de l'ANOVA : compare les distributions (rangs) entre 3 groupes ou plus.",
    i: "Ne suppose pas la normalité.",
    q: "Variable asymétrique ou ordinale, 3 groupes indépendants ou plus.",
    n: "Mesures répétées → Friedman ou modèle mixte.",
    s: "p < 0,05, puis comparaisons deux à deux par le test de Dunn avec ajustement.",
    r: "p < 0,05 : au moins un groupe diffère."
  },
  tukey: {
    l: "Comparaisons de Tukey (post hoc)",
    f: "Comparaisons multiples",
    a: "compare",
    d: "Compare toutes les paires de groupes après une ANOVA en contrôlant le risque global d'erreur.",
    i: "Indique quels groupes diffèrent, avec des p et IC ajustés.",
    q: "Après une ANOVA significative.",
    n: "Après un test non paramétrique → Dunn.",
    s: "p ajusté < 0,05.",
    r: "Seules les paires avec p ajusté < 0,05 diffèrent."
  },
  dunn: {
    l: "Test de Dunn (post hoc)",
    f: "Comparaisons multiples",
    a: "compare",
    d: "Comparaisons deux à deux des rangs après un Kruskal-Wallis, avec ajustement (Holm par défaut).",
    i: "Localise les différences après un test global non paramétrique.",
    q: "Après un Kruskal-Wallis significatif.",
    n: "Sans test global préalable, l'interprétation est exploratoire.",
    s: "p ajusté < 0,05.",
    r: "Paires avec p ajusté < 0,05 : différentes."
  },
  padj: {
    l: "Correction pour comparaisons multiples (Holm, Bonferroni, Benjamini-Hochberg)",
    f: "Comparaisons multiples",
    d: "Ajuste les p quand plusieurs tests sont faits sur les mêmes données.",
    i: "Avec 20 tests à 5 %, on attend un « faux positif » en moyenne : la correction limite ce risque.",
    q: "Plusieurs critères secondaires, nombreuses variables comparées, sous-groupes, comparaisons deux à deux.",
    n: "Inutile pour le seul critère de jugement principal défini a priori ; Bonferroni est très conservateur avec de nombreux tests.",
    s: "Holm : contrôle le risque global, plus puissant que Bonferroni ; Benjamini-Hochberg : contrôle le taux de fausses découvertes (analyses exploratoires nombreuses).",
    r: "Un p ajusté < 0,05 reste significatif après prise en compte du nombre de tests ; sinon, présenter le résultat comme exploratoire."
  },
  /* ---------- variables qualitatives ---------- */
  chi2: {
    l: "Test du khi-deux (χ²) d'indépendance",
    f: "Comparer des proportions",
    a: "contingency",
    d: "Compare la répartition d'une variable qualitative entre groupes indépendants (tableau de contingence).",
    i: "Test standard des proportions.",
    q: "Variables qualitatives, observations indépendantes, effectifs attendus ≥ 5 dans au moins 80 % des cases (et ≥ 1 partout).",
    n: "Effectifs attendus faibles → Fisher exact ; données appariées → McNemar ; variable ordonnée → test de tendance.",
    s: "p < 0,05.",
    r: "p < 0,05 : les proportions diffèrent ; rapporter les pourcentages, la différence ou l'OR avec IC 95 %."
  },
  fisher: {
    l: "Test exact de Fisher",
    f: "Comparer des proportions",
    a: "contingency",
    d: "Calcul exact de la probabilité du tableau observé.",
    i: "Valide quels que soient les effectifs.",
    q: "Petits effectifs (effectif attendu < 5), évènements rares.",
    n: "Données appariées → McNemar.",
    s: "p < 0,05.",
    r: "Comme le χ²."
  },
  fisher_mc: {
    l: "Test exact de Fisher (Monte-Carlo, tableaux > 2×2)",
    f: "Comparer des proportions",
    a: "contingency",
    d: "Version exacte pour les grands tableaux, p estimé par simulation.",
    i: "Remplace le χ² quand les effectifs attendus sont faibles dans un tableau à plusieurs lignes ou colonnes.",
    q: "Tableau > 2×2 avec cases à faible effectif.",
    n: "Données appariées.",
    s: "p < 0,05 (précision de la simulation indiquée).",
    r: "Comme le χ²."
  },
  cramer: {
    l: "V de Cramér",
    f: "Taille d'effet",
    a: "contingency",
    d: "Mesure de l'intensité de l'association entre deux variables qualitatives, de 0 à 1.",
    i: "Complète le p du χ² par une ampleur indépendante de l'effectif.",
    q: "Tableaux de contingence.",
    n: "Ne donne pas le sens de l'association.",
    s: "≈ 0,1 faible ; 0,3 moyenne ; 0,5 forte (repères de Cohen, pour un tableau 2×2).",
    r: "Plus V est grand, plus l'association est forte."
  },
  or: {
    l: "Odds ratio (rapport des cotes)",
    f: "Taille d'effet",
    d: "Rapport des cotes d'un évènement entre deux groupes.",
    i: "Mesure d'association des études cas-témoins et de la régression logistique.",
    q: "Issue binaire.",
    n: "S'éloigne du risque relatif quand l'évènement est fréquent (> 10 %) : ne pas l'interpréter comme un RR.",
    s: "OR = 1 : pas d'association ; IC 95 % excluant 1 : association significative.",
    r: "OR > 1 : cote plus élevée dans le groupe exposé."
  },
  /* ---------- données appariées et mesures répétées ---------- */
  paired_t: {
    l: "Test t apparié",
    f: "Données appariées",
    a: "long",
    d: "Compare deux mesures quantitatives faites sur les mêmes sujets (avant / après, deux méthodes).",
    i: "Élimine la variabilité entre sujets : bien plus puissant qu'un test indépendant.",
    q: "Deux mesures par sujet, différences à peu près normales.",
    n: "Différences très asymétriques → Wilcoxon signé ; plus de deux temps → ANOVA à mesures répétées ou modèle mixte.",
    s: "p < 0,05 ; IC 95 % de la différence moyenne.",
    r: "p < 0,05 : la moyenne des différences s'écarte de 0."
  },
  wilcoxon: {
    l: "Test de Wilcoxon signé (apparié)",
    f: "Données appariées",
    a: "long",
    d: "Équivalent non paramétrique du t apparié, sur les rangs des différences.",
    i: "Ne suppose pas la normalité des différences.",
    q: "Deux mesures par sujet, différences asymétriques ou variable ordinale.",
    n: "Groupes indépendants → Mann-Whitney.",
    s: "p < 0,05.",
    r: "p < 0,05 : les valeurs ont tendance à changer entre les deux mesures."
  },
  mcnemar: {
    l: "Test de McNemar",
    f: "Données appariées",
    a: "long",
    d: "Compare deux proportions mesurées sur les mêmes sujets (variable binaire avant / après).",
    i: "Tient compte de l'appariement ; seules les paires discordantes comptent.",
    q: "Variable binaire mesurée deux fois, cas-témoins appariés.",
    n: "Groupes indépendants → χ² ou Fisher.",
    s: "p < 0,05.",
    r: "p < 0,05 : la proportion a changé."
  },
  cochran: {
    l: "Test Q de Cochran",
    f: "Données appariées",
    a: "long",
    d: "Extension de McNemar à 3 mesures binaires ou plus sur les mêmes sujets.",
    i: "Test global des changements d'une proportion dans le temps.",
    q: "Variable binaire mesurée à 3 temps ou plus, sans données manquantes.",
    n: "Données manquantes nombreuses ou temps irréguliers → modèle mixte logistique ou GEE.",
    s: "p < 0,05.",
    r: "p < 0,05 : la proportion varie dans le temps."
  },
  friedman: {
    l: "Test de Friedman",
    f: "Données appariées",
    a: "long",
    d: "Équivalent non paramétrique de l'ANOVA à mesures répétées.",
    i: "Compare 3 mesures ou plus sur les mêmes sujets sans supposer la normalité.",
    q: "Variable ordinale ou asymétrique mesurée à 3 temps ou plus.",
    n: "Sujets avec données manquantes exclus en entier → préférer un modèle mixte si les manquants sont nombreux.",
    s: "p < 0,05.",
    r: "p < 0,05 : les valeurs varient selon le temps."
  },
  rm_anova: {
    l: "ANOVA à mesures répétées",
    f: "Données appariées",
    a: "long",
    d: "Compare les moyennes d'une variable quantitative mesurée à plusieurs temps sur les mêmes sujets.",
    i: "Tient compte de la corrélation des mesures d'un même sujet.",
    q: "Données complètes, temps identiques pour tous, distribution à peu près normale.",
    n: "Données manquantes ou temps irréguliers → modèle mixte ; sphéricité non respectée → correction de Greenhouse-Geisser.",
    s: "p < 0,05 (avec correction de Greenhouse-Geisser si ε < 0,75).",
    r: "p < 0,05 : la moyenne change dans le temps."
  },
  gg: {
    l: "Correction de Greenhouse-Geisser",
    f: "Conditions d'application",
    a: "long",
    d: "Correction des degrés de liberté de l'ANOVA à mesures répétées quand la sphéricité n'est pas respectée.",
    i: "Évite des p trop optimistes.",
    q: "ANOVA à mesures répétées avec 3 temps ou plus.",
    n: "Sans objet avec 2 temps.",
    s: "Appliquée si ε < 0,75 (Huynh-Feldt au-delà).",
    r: "Le p corrigé est celui à rapporter."
  },
  lmm: {
    l: "Modèle linéaire mixte",
    f: "Données longitudinales",
    a: "long",
    d: "Régression qui modélise l'évolution d'une variable quantitative dans le temps avec un effet aléatoire par sujet (intercept, éventuellement pente).",
    i: "Utilise toutes les mesures disponibles, y compris des sujets avec données manquantes ou des temps irréguliers.",
    q: "Mesures répétées, suivi longitudinal, données groupées (patients dans des centres).",
    n: "Issue binaire ou comptage → modèle mixte généralisé ou GEE ; données manquantes non aléatoires (sortie d'étude liée à l'état) : interprétation prudente.",
    s: "Coefficients avec IC 95 % ; interaction groupe × temps pour comparer des évolutions.",
    r: "Coefficient du temps : variation moyenne par unité de temps ; interaction groupe × temps : différence des pentes entre groupes."
  },
  mx_lmm_rs: {
    l: "Modèle mixte à intercept et pente aléatoires",
    f: "Données longitudinales",
    a: "mixed",
    d: "Modèle mixte où chaque sujet a son propre niveau de départ et sa propre pente.",
    i: "Représente l'hétérogénéité des trajectoires individuelles.",
    q: "Suivi longitudinal avec au moins 3 mesures par sujet pour une partie des sujets.",
    n: "Trop peu de mesures par sujet : le modèle ne converge pas → intercept aléatoire seul.",
    s: "IC 95 % des effets fixes.",
    r: "Comme le modèle linéaire mixte."
  },
  mx_gee: {
    l: "Équations d'estimation généralisées (GEE)",
    f: "Données longitudinales",
    a: "mixed",
    d: "Régression pour mesures répétées qui estime un effet moyen dans la population, avec des erreurs-types robustes.",
    i: "Robuste à une mauvaise spécification de la corrélation ; adaptée aux issues binaires et aux comptages.",
    q: "Effet moyen dans la population (approche « marginale ») ; nombre de sujets suffisant (≥ 40 grappes).",
    n: "Peu de grappes ; données manquantes non complètement aléatoires (biais possible).",
    s: "IC 95 % robustes.",
    r: "Effet moyen dans la population (OR, RR ou différence)."
  },
  mx_glmm: {
    l: "Modèle mixte généralisé (logistique ou Poisson)",
    f: "Données longitudinales",
    a: "mixed",
    d: "Modèle mixte pour une issue binaire ou un comptage, estimé par quadrature de Gauss-Hermite adaptative.",
    i: "Effet « conditionnel » (pour un sujet donné), utilise toutes les mesures disponibles.",
    q: "Issue binaire ou de comptage mesurée de façon répétée.",
    n: "Très peu d'évènements par sujet, grappes trop petites.",
    s: "IC 95 % ; écart-type de l'effet aléatoire.",
    r: "OR ou RR conditionnels au sujet (plus éloignés de 1 qu'un OR marginal de GEE)."
  },
  /* ---------- association ---------- */
  pearson: {
    l: "Corrélation de Pearson",
    f: "Associer deux variables",
    a: "corr",
    d: "Mesure la liaison linéaire entre deux variables quantitatives (r de −1 à 1).",
    i: "Simple, interprétable, avec IC 95 %.",
    q: "Deux variables quantitatives, relation linéaire, sans valeurs extrêmes, distribution bivariée à peu près normale.",
    n: "Relation non linéaire ou monotone seulement, valeurs extrêmes, variables ordinales → Spearman ; mesure de l'accord entre deux méthodes → CCC ou Bland-Altman (une forte corrélation ne prouve pas l'accord).",
    s: "|r| < 0,3 faible ; 0,3 à 0,7 modérée ; > 0,7 forte ; p < 0,05.",
    r: "r² = part de variance commune ; corrélation ne veut pas dire causalité."
  },
  spearman: {
    l: "Corrélation de Spearman",
    f: "Associer deux variables",
    a: "corr",
    d: "Corrélation des rangs : mesure une liaison monotone.",
    i: "Robuste aux valeurs extrêmes et à l'asymétrie.",
    q: "Variables asymétriques, ordinales, relation monotone non linéaire.",
    n: "Relation non monotone (en U).",
    s: "Mêmes repères que Pearson (ρ).",
    r: "ρ > 0 : les deux variables augmentent ensemble."
  },
  /* ---------- concordance ---------- */
  ccc: {
    l: "Coefficient de concordance de Lin (CCC)",
    f: "Concordance",
    a: "concord",
    d: "Mesure l'accord entre deux mesures quantitatives d'une même grandeur (écart à la droite d'identité).",
    i: "Pénalise à la fois le manque de corrélation et les biais systématiques.",
    q: "Comparer deux méthodes de mesure, deux observateurs, deux sources de données.",
    n: "Variables qualitatives → kappa.",
    s: "> 0,99 presque parfait ; 0,95 à 0,99 substantiel ; 0,90 à 0,95 modéré ; < 0,90 faible (McBride).",
    r: "Plus proche de 1 = meilleur accord."
  },
  bland_altman: {
    l: "Graphique de Bland-Altman",
    f: "Concordance",
    a: "concord",
    d: "Représente la différence entre deux mesures en fonction de leur moyenne, avec le biais moyen et les limites d'agrément (biais ± 1,96 ET).",
    i: "Montre l'ampleur et la forme du désaccord en unités cliniques.",
    q: "Comparer deux méthodes de mesure quantitatives.",
    n: "Différences dépendantes du niveau (hétéroscédasticité) → travailler en pourcentage ou en log.",
    s: "Limites d'agrément à comparer à un écart cliniquement acceptable défini a priori.",
    r: "Si les limites d'agrément sont cliniquement acceptables, les méthodes sont interchangeables."
  },
  kappa: {
    l: "Kappa de Cohen (pondéré)",
    f: "Concordance",
    a: "concord",
    d: "Accord entre deux évaluations qualitatives au-delà du hasard ; pondéré pour les échelles ordinales.",
    i: "Corrige l'accord attendu par chance.",
    q: "Deux observateurs, deux méthodes de classement.",
    n: "Très sensible à la prévalence : rapporter aussi le pourcentage d'accord.",
    s: "< 0,2 faible ; 0,21 à 0,40 passable ; 0,41 à 0,60 modéré ; 0,61 à 0,80 bon ; > 0,80 excellent (Landis et Koch).",
    r: "Plus proche de 1 = meilleur accord."
  },
  /* ---------- régressions ---------- */
  logit: {
    l: "Régression logistique",
    f: "Expliquer, ajuster",
    a: "logit",
    d: "Modélise une issue binaire (oui / non) en fonction de plusieurs facteurs ; donne des odds ratios ajustés.",
    i: "Estime l'effet d'un facteur à niveau égal des autres (ajustement sur les facteurs de confusion).",
    q: "Issue binaire sans notion de délai (ou délai fixe identique pour tous, sans perdus de vue).",
    n: "Moins de 10 évènements par variable (risque de sur-ajustement) → réduire les variables ou régression de Firth / pénalisée ; évènements censurés (suivi variable) → Cox ; mesures répétées → modèle mixte ou GEE ; séparation complète → Firth.",
    s: "OR avec IC 95 % ; p < 0,05 ; calibration (Hosmer-Lemeshow) et discrimination (AUC) si modèle prédictif.",
    r: "OR ajusté > 1 : facteur associé à une cote plus élevée de l'évènement, toutes choses égales par ailleurs (association, pas causalité dans une étude observationnelle)."
  },
  reg_linear: {
    l: "Régression linéaire",
    f: "Expliquer, ajuster",
    a: "reg",
    d: "Modélise une variable quantitative en fonction de plusieurs facteurs.",
    i: "Coefficients ajustés en unités de l'issue.",
    q: "Issue quantitative, relation linéaire, résidus à peu près normaux et de variance constante.",
    n: "Issue binaire → logistique ; comptage → Poisson ou binomiale négative ; forte asymétrie → transformation log ; mesures répétées → modèle mixte.",
    s: "β avec IC 95 % ; R² ; examen des résidus.",
    r: "β : variation moyenne de l'issue pour 1 unité du facteur, les autres étant fixés."
  },
  reg_poisson: {
    l: "Régression de Poisson",
    f: "Expliquer, ajuster",
    a: "reg",
    d: "Modélise un nombre d'évènements (comptage), éventuellement rapporté à une durée d'exposition.",
    i: "Donne des rapports de taux d'incidence (IRR).",
    q: "Comptages (nombre de crises, de réhospitalisations), taux d'incidence avec durée d'exposition.",
    n: "Surdispersion (variance > moyenne) → binomiale négative ou erreurs-types robustes ; excès de zéros → modèle adapté.",
    s: "IRR avec IC 95 % ; vérifier la surdispersion.",
    r: "IRR = 1,5 : taux d'évènements 50 % plus élevé."
  },
  reg_negbin: {
    l: "Régression binomiale négative",
    f: "Expliquer, ajuster",
    a: "reg",
    d: "Régression des comptages qui tolère une variance supérieure à la moyenne (surdispersion).",
    i: "IC corrects quand Poisson les sous-estime.",
    q: "Comptages surdispersés.",
    n: "Excès de zéros structurel.",
    s: "IRR avec IC 95 %.",
    r: "Comme Poisson."
  },
  firth: {
    l: "Régression logistique de Firth",
    f: "Expliquer, ajuster",
    a: "predict",
    d: "Logistique à vraisemblance pénalisée qui réduit le biais des petits échantillons.",
    i: "Donne des estimations finies en cas de séparation (un facteur prédit parfaitement l'issue) et pour les évènements rares.",
    q: "Petits effectifs, évènements rares, séparation complète ou quasi complète.",
    n: "Ne compense pas un trop grand nombre de variables pour un modèle explicatif.",
    s: "OR avec IC 95 % et p par vraisemblance profilée.",
    r: "Comme la logistique."
  },
  /* ---------- survie ---------- */
  km: {
    l: "Courbes de Kaplan-Meier",
    f: "Survie",
    a: "surv",
    d: "Estime la probabilité de rester sans évènement au cours du temps en tenant compte des sujets censurés (perdus de vue, fin d'étude).",
    i: "Seule façon correcte de décrire un délai jusqu'à un évènement quand le suivi est incomplet.",
    q: "Délai jusqu'à un évènement (décès, rechute) avec suivi variable.",
    n: "Risques concurrents (décès empêchant la rechute) → incidence cumulée (Aalen-Johansen) ; censure informative (sorties liées à l'état).",
    s: "Médiane de survie, survie à un temps donné avec IC 95 % ; afficher le nombre de sujets à risque.",
    r: "Pente de la courbe = vitesse de survenue des évènements."
  },
  logrank: {
    l: "Test du log-rank",
    f: "Survie",
    a: "surv",
    d: "Compare les courbes de survie de deux groupes ou plus.",
    i: "Test de référence des délais jusqu'à évènement.",
    q: "Comparer la survie entre groupes.",
    n: "Courbes qui se croisent (risques non proportionnels) : perte de puissance → tests pondérés ou RMST.",
    s: "p < 0,05.",
    r: "p < 0,05 : les courbes diffèrent ; l'ampleur se mesure par le HR (Cox)."
  },
  cox: {
    l: "Modèle de Cox",
    f: "Survie",
    a: "surv",
    d: "Régression des délais jusqu'à évènement ; donne des hazard ratios (HR) ajustés.",
    i: "Ajuste sur plusieurs facteurs en gérant la censure.",
    q: "Délai jusqu'à évènement, facteurs de confusion à prendre en compte.",
    n: "Risques non proportionnels (vérifier par les résidus de Schoenfeld) → stratification ou interaction avec le temps ; moins de 10 évènements par variable.",
    s: "HR avec IC 95 % ; C de Harrell pour la discrimination.",
    r: "HR = 2 : risque instantané d'évènement deux fois plus élevé à chaque instant."
  },
  zph: {
    l: "Test des risques proportionnels (résidus de Schoenfeld)",
    f: "Conditions d'application",
    a: "surv",
    d: "Vérifie que le HR est constant dans le temps.",
    i: "Condition principale du modèle de Cox.",
    q: "Après tout modèle de Cox.",
    n: "Grands effectifs : rejette des écarts minimes ; regarder le graphique.",
    s: "Hypothèse rejetée si p < 0,05.",
    r: "Si rejet : HR moyen sur la période ; stratifier ou modéliser l'effet en fonction du temps."
  },
  ca_trend: {
    l: "Test de tendance de Cochran-Armitage",
    f: "Comparer deux groupes",
    a: "desc",
    d: "Teste si la proportion d'un groupe varie de façon monotone le long des modalités ordonnées d'une variable (stade I à IV, score 0 à 6).",
    i: "Plus puissant que le χ² quand l'effet suit l'ordre des modalités.",
    q: "Variable ordinale comparée entre deux groupes.",
    n: "Ne détecte pas un effet non monotone (en U).",
    s: "p < 0,05.",
    r: "p < 0,05 : la répartition se décale vers les modalités hautes (ou basses) dans un groupe."
  },
  evalue: {
    l: "E-value (confusion non mesurée)",
    f: "Sensibilité",
    a: "ps",
    d: "Force minimale d'association (risque relatif) qu'un facteur de confusion non mesuré devrait avoir avec l'exposition et avec le critère pour annuler l'effet observé ; calculée pour l'estimation et pour la borne de l'IC la plus proche de 1.",
    i: "Rend la robustesse à la confusion résiduelle lisible ; la calibration la compare à la force des covariables mesurées.",
    q: "Étude observationnelle ajustée (score de propension, régression).",
    n: "Ne remplace pas un raisonnement causal (DAG) ; OR et win odds convertis par la racine carrée si l'issue est fréquente.",
    s: "Plus elle est grande, plus le résultat est robuste.",
    r: "E-value 2 : un facteur non mesuré associé par un RR de 2 à l'exposition et au critère pourrait annuler l'effet."
  },
  loco: {
    l: "Retrait de chaque grappe à tour de rôle",
    f: "Sensibilité",
    a: "ps",
    d: "L'analyse principale est refaite entièrement sans chaque centre (ou grappe), pour voir si un centre porte à lui seul le résultat.",
    i: "Repère un centre influent (recrutement, pratiques).",
    q: "Étude multicentrique.",
    n: "Peu informatif avec 2 ou 3 centres.",
    s: "Estimations du même sens et du même ordre de grandeur.",
    r: "Si un seul retrait change la conclusion, le résultat repose sur ce centre."
  },
  crisk: {
    l: "Incidence cumulée en présence de risques concurrents (Aalen-Johansen)",
    f: "Survie",
    a: "crisk",
    d: "Estime la probabilité d'avoir eu l'évènement d'intérêt à chaque instant lorsqu'un autre évènement (souvent le décès) empêche sa survenue.",
    i: "Le complément de Kaplan-Meier, qui traite l'évènement concurrent comme une censure, surestime l'incidence.",
    q: "Délai jusqu'à un évènement non fatal (LATA, sortie, rechute) avec des décès qui l'empêchent.",
    n: "Censure informative ; évènements concurrents rares (Kaplan-Meier suffit alors).",
    s: "Incidence cumulée à des temps fixés avec IC 95 %, par groupe, pour l'évènement d'intérêt et l'évènement concurrent.",
    r: "30 % à J30 : 30 % des patients ont eu l'évènement d'intérêt (avant tout évènement concurrent) dans les 30 premiers jours."
  },
  gray: {
    l: "Test de Gray",
    f: "Survie",
    a: "crisk",
    d: "Compare les incidences cumulées d'un évènement entre groupes en présence de risques concurrents (équivalent du log-rank pour la sous-distribution).",
    i: "Test de référence pour comparer des incidences cumulées.",
    q: "Comparer l'incidence cumulée d'un évènement entre deux groupes ou plus.",
    n: "Non défini avec des poids (score de propension) : utiliser alors le modèle de Fine et Gray pondéré.",
    s: "p < 0,05.",
    r: "p < 0,05 : les incidences cumulées diffèrent."
  },
  finegray: {
    l: "Modèle de Fine et Gray (sous-distribution)",
    f: "Survie",
    a: "crisk",
    d: "Régression du risque de sous-distribution : les sujets ayant eu l'évènement concurrent restent dans l'ensemble à risque, pondérés par l'inverse de la probabilité de censure.",
    i: "Donne un rapport (sHR) qui résume l'effet d'un facteur sur l'incidence cumulée de l'évènement d'intérêt.",
    q: "Pronostic ou effet sur l'incidence cumulée en présence de risques concurrents.",
    n: "Le sHR ne mesure pas un effet sur le risque instantané ; pour l'étiologie, préférer le Cox cause-spécifique ; présenter les deux.",
    s: "sHR avec IC 95 % (erreurs robustes).",
    r: "sHR = 0,7 : l'incidence cumulée de l'évènement est plus faible dans ce groupe."
  },
  cox_cs: {
    l: "Modèle de Cox cause-spécifique",
    f: "Survie",
    a: "crisk",
    d: "Modèle de Cox d'un évènement où l'évènement concurrent est traité comme une censure.",
    i: "Mesure l'effet d'un facteur sur le risque instantané de l'évènement chez les sujets encore exposés aux deux évènements.",
    q: "Question étiologique en présence de risques concurrents.",
    n: "Ne se traduit pas directement en incidence cumulée (dépend aussi de l'évènement concurrent).",
    s: "HR cause-spécifique avec IC 95 %, pour l'évènement d'intérêt et pour l'évènement concurrent.",
    r: "HR = 0,7 : à chaque instant, risque d'évènement 30 % plus faible chez les sujets encore à risque."
  },
  diag: {
    l: "Diagnostics des modèles (influence, résidus, hétéroscédasticité)",
    f: "Conditions d'application",
    a: "reg",
    d: "Distance de Cook, levier et résidus standardisés repèrent les observations qui pèsent sur le modèle ; Breusch-Pagan teste l'homogénéité des variances (régression linéaire) ; erreurs types robustes HC3 si elle est rejetée.",
    i: "Un résultat qui repose sur quelques patients (erreur de saisie, cas extrême) est fragile ; les IC classiques supposent des variances homogènes.",
    q: "Après toute régression linéaire, de comptage ou logistique.",
    n: "Une observation influente n'est pas à supprimer d'office : vérifier sa saisie, puis comparer avec et sans elle (analyse de sensibilité).",
    s: "Cook > 4/n ; levier > 2p/n ; |résidu standardisé| > 3 ; Breusch-Pagan p < 0,05.",
    r: "Si quelques observations changent la conclusion, la présenter avec prudence et rapporter l'analyse de sensibilité."
  },
  sens: {
    l: "Analyse de sensibilité",
    f: "Robustesse",
    a: "reg",
    d: "Refaire l'analyse principale en changeant un choix : traitement des données manquantes, exclusion des observations influentes ou des valeurs extrêmes, autre méthode (score de propension), autre test.",
    i: "Montrer que la conclusion ne dépend pas d'un choix d'analyse discutable (STROBE 12e, CONSORT 18).",
    q: "Pour le critère principal, idéalement prévue dans la fiche du projet.",
    n: "Multiplier les variantes jusqu'à obtenir un résultat significatif n'est pas une analyse de sensibilité.",
    s: "Pas de seuil : comparer le sens, l'ordre de grandeur et la précision des estimations.",
    r: "Conclusion robuste si les estimations restent proches ; sinon, discuter le choix qui fait varier le résultat."
  },
  /* ---------- diagnostic ---------- */
  roc: {
    l: "Courbe ROC et aire sous la courbe (AUC)",
    f: "Performance diagnostique",
    a: "roc",
    d: "Évalue la capacité d'un marqueur quantitatif à distinguer malades et non-malades à tous les seuils ; sensibilité, spécificité, VPP, VPN au seuil choisi.",
    i: "Résume la discrimination indépendamment du seuil ; aide à choisir un seuil (Youden).",
    q: "Étude diagnostique ou pronostique, avec un critère de référence.",
    n: "Sans critère de référence fiable ; seuil choisi sur les mêmes données que l'évaluation (optimisme) sans validation.",
    s: "AUC 0,5 : hasard ; 0,7 à 0,8 acceptable ; 0,8 à 0,9 bonne ; > 0,9 excellente ; rapporter l'IC 95 % (DeLong).",
    r: "AUC = probabilité qu'un malade tiré au hasard ait une valeur plus élevée qu'un non-malade ; VPP et VPN dépendent de la prévalence."
  },
  delong_test: {
    l: "Test de DeLong (comparaison de deux AUC)",
    f: "Performance diagnostique",
    a: "roc",
    d: "Compare deux AUC mesurées sur les mêmes patients.",
    i: "Tient compte de l'appariement des deux courbes.",
    q: "Deux marqueurs évalués chez les mêmes patients.",
    n: "Modèles emboîtés (un modèle et le même enrichi) : test peu fiable → comparer la vraisemblance ou le reclassement.",
    s: "p < 0,05.",
    r: "p < 0,05 : les capacités de discrimination diffèrent."
  },
  /* ---------- inférence causale et manquants ---------- */
  ps_match: {
    l: "Score de propension : appariement",
    f: "Étude observationnelle",
    a: "ps",
    d: "Apparie chaque patient traité à un non traité de probabilité de traitement voisine, estimée à partir des facteurs de confusion mesurés.",
    i: "Rend les groupes comparables sur les facteurs mesurés, comme une randomisation le ferait (mais seulement sur ce qui est mesuré).",
    q: "Étude observationnelle comparant un traitement ou une exposition, nombreux facteurs de confusion, peu d'évènements.",
    n: "Facteurs de confusion importants non mesurés ; variables postérieures au traitement dans le score ; recouvrement insuffisant des scores.",
    s: "Équilibre jugé par |DMS| < 0,1 après appariement ; caliper 0,2 × ET du logit du score.",
    r: "Effet du traitement chez les traités (ATT)."
  },
  ps_iptw: {
    l: "Score de propension : pondération (IPTW)",
    f: "Étude observationnelle",
    a: "ps",
    d: "Pondère chaque patient par l'inverse de sa probabilité de recevoir le traitement reçu.",
    i: "Garde tous les patients ; estime l'effet moyen dans la population (ATE).",
    q: "Comme l'appariement, quand on veut un effet dans toute la population.",
    n: "Poids extrêmes (scores proches de 0 ou 1) → tronquer ou stabiliser.",
    s: "|DMS| < 0,1 après pondération ; poids stabilisés.",
    r: "Effet moyen du traitement dans la population."
  },
  ordinal: {
    l: "Régression logistique ordinale (odds proportionnels)",
    f: "Modèles de régression",
    a: "ps",
    d: "Modélise une issue à catégories ordonnées (score de Rankin, Cormack, force 0–10…) par un rapport de cotes commun à tous les seuils : cotes d'être dans une catégorie plus élevée.",
    i: "OR commun > 1 : l'exposition déplace la distribution vers les catégories élevées ; un seul chiffre résume toute l'échelle sans perdre d'information par dichotomie.",
    q: "Issue ordinale à 3 catégories ou plus, quand on ne veut ni la dichotomiser ni la traiter comme une mesure continue ; pondération par le score de propension possible (IC sandwich).",
    n: "Hypothèse des odds proportionnels (test de Brant) : si elle est rejetée, présenter aussi les OR par seuil ou un score numérique ; catégories vides à regrouper.",
    s: "Test de Brant p ≥ 0,05 : hypothèse compatible avec les données. Référence : McCullagh 1980 ; Brant 1990.",
    r: "Rapport de cotes commun et IC 95 %, test de Brant."
  },
  little: {
    l: "Test de Little (MCAR)",
    f: "Données manquantes",
    a: "impute",
    d: "Teste si les données manquent complètement au hasard (MCAR).",
    i: "Oriente la stratégie : cas complets acceptables seulement si MCAR.",
    q: "Avant d'analyser des données incomplètes.",
    n: "Ne distingue pas MAR et MNAR ; un p non significatif ne prouve pas le MCAR.",
    s: "MCAR rejeté si p < 0,05.",
    r: "Si rejeté : éviter l'analyse en cas complets ; préférer l'imputation multiple (MAR)."
  },
  mi: {
    l: "Imputation multiple (MICE) et règles de Rubin",
    f: "Données manquantes",
    a: "impute",
    d: "Remplace chaque valeur manquante par plusieurs valeurs plausibles (m jeux), analyse chaque jeu et combine les résultats.",
    i: "Réduit le biais et garde la puissance quand les données manquent au hasard conditionnellement aux variables observées (MAR).",
    q: "Données manquantes > 5 % sur des variables d'ajustement ou d'issue, mécanisme plausiblement MAR.",
    n: "Données manquantes non au hasard (MNAR) sans analyse de sensibilité ; imputer la variable d'exposition principale d'un essai sans précaution ; trop peu de jeux (m < nombre de % de manquants).",
    s: "m ≥ pourcentage de sujets incomplets (souvent 20) ; inclure l'issue dans le modèle d'imputation.",
    r: "Estimations combinées avec IC qui intègrent l'incertitude due aux manquants."
  },
  /* ---------- multivarié avancé ---------- */
  sel_step: {
    l: "Sélection pas à pas (AIC, BIC, p)",
    f: "Sélection de variables",
    a: "select",
    d: "Ajoute ou retire des variables une à une selon un critère.",
    i: "Rapide pour réduire une liste de candidats.",
    q: "Analyse exploratoire, en complément d'un choix a priori.",
    n: "Modèle explicatif confirmatoire (effets surestimés, p trop optimistes) ; peu d'évènements par variable.",
    s: "AIC ou BIC ; stabilité par bootstrap > 50 %.",
    r: "Les variables retenues sont des candidates, à confirmer ; présenter comme exploratoire."
  },
  sel_lasso: {
    l: "Lasso (pénalisation L1)",
    f: "Sélection de variables",
    a: "select",
    d: "Régression pénalisée qui annule les coefficients des variables peu utiles ; λ choisi par validation croisée.",
    i: "Sélection plus stable que le pas à pas, adaptée aux nombreuses variables.",
    q: "Beaucoup de candidats, objectif prédictif ou de réduction.",
    n: "Coefficients biaisés vers 0 : pas d'IC ni de p classiques ; variables très corrélées (choix arbitraire) → elastic net.",
    s: "λ_min ou λ_1se (plus parcimonieux).",
    r: "Variables à coefficient non nul : retenues."
  },
  sel_enet: {
    l: "Elastic net",
    f: "Sélection de variables",
    a: "select",
    d: "Mélange des pénalités lasso et ridge.",
    i: "Garde ensemble les variables corrélées.",
    q: "Prédicteurs corrélés nombreux.",
    n: "Comme le lasso.",
    s: "α entre 0 (ridge) et 1 (lasso), λ par validation croisée.",
    r: "Comme le lasso."
  },
  sel_rfe: {
    l: "Élimination récursive avec validation croisée",
    f: "Sélection de variables",
    a: "select",
    d: "Retire une à une les variables les moins utiles et retient le nombre qui maximise la performance en validation croisée.",
    i: "Choix fondé sur la performance prédictive.",
    q: "Objectif prédictif.",
    n: "Modèle explicatif.",
    s: "AUC ou R² moyen en validation croisée.",
    r: "Nombre optimal de variables pour prédire."
  },
  pred_glm: {
    l: "Modèle prédictif par régression classique",
    f: "Prédire",
    a: "predict",
    d: "Régression logistique ou linéaire utilisée pour prédire, évaluée en validation croisée.",
    i: "Interprétable, base de scores cliniques.",
    q: "Développement d'un score ou d'un modèle de risque (TRIPOD).",
    n: "Moins de 10 à 20 évènements par paramètre ; pas de validation.",
    s: "AUC, score de Brier, pente de calibration (idéal 1 ; < 0,8 = sur-apprentissage).",
    r: "Performance en validation croisée = estimation honnête ; une validation externe reste nécessaire."
  },
  pred_ridge: {
    l: "Régression ridge",
    f: "Prédire",
    a: "predict",
    d: "Régression pénalisée (L2) qui rétrécit tous les coefficients.",
    i: "Limite le sur-apprentissage sans éliminer de variable.",
    q: "Nombreux prédicteurs corrélés.",
    n: "Besoin d'un modèle parcimonieux.",
    s: "Comme le modèle prédictif.",
    r: "Comme le modèle prédictif."
  },
  pred_lasso: {
    l: "Lasso (prédiction)",
    f: "Prédire",
    a: "predict",
    d: "Régression pénalisée L1.",
    i: "Prédiction et sélection.",
    q: "Nombreux prédicteurs.",
    n: "Inférence (IC, p).",
    s: "Comme le modèle prédictif.",
    r: "Comme le modèle prédictif."
  },
  pred_enet: {
    l: "Elastic net (prédiction)",
    f: "Prédire",
    a: "predict",
    d: "Pénalisation mixte L1 et L2.",
    i: "Prédicteurs corrélés.",
    q: "Nombreux prédicteurs corrélés.",
    n: "Inférence.",
    s: "Comme le modèle prédictif.",
    r: "Comme le modèle prédictif."
  },
  pred_firth: {
    l: "Firth (prédiction)",
    f: "Prédire",
    a: "predict",
    d: "Logistique pénalisée de Firth.",
    i: "Évènements rares.",
    q: "Petits échantillons.",
    n: "Trop de variables.",
    s: "Comme le modèle prédictif.",
    r: "Comme le modèle prédictif."
  },
  pred_rf: {
    l: "Forêt aléatoire",
    f: "Prédire",
    a: "predict",
    d: "Ensemble d'arbres de décision construits sur des échantillons bootstrap ; la prédiction est la moyenne des arbres.",
    i: "Capte des interactions et des relations non linéaires sans les spécifier ; robuste.",
    q: "Objectif prédictif, nombreuses variables, relations complexes, effectif suffisant (plusieurs centaines).",
    n: "Petits effectifs ; besoin d'effets interprétables (OR) ; l'importance des variables n'est pas un effet causal.",
    s: "AUC hors sac, calibration ; importance par permutation ; SHAP pour expliquer.",
    r: "Prédit bien si l'AUC hors sac est élevée et la calibration correcte."
  },
  pred_gb: {
    l: "Boosting de gradient (XGBoost)",
    f: "Prédire",
    a: "predict",
    d: "Arbres construits successivement, chacun corrigeant les erreurs des précédents.",
    i: "Souvent la meilleure performance sur données tabulaires.",
    q: "Objectif prédictif, effectif suffisant.",
    n: "Petits effectifs (sur-apprentissage) ; réglage des hyperparamètres sur les données de test.",
    s: "AUC et calibration en validation croisée.",
    r: "Comme la forêt aléatoire."
  },
  pred_shap: {
    l: "Valeurs SHAP",
    f: "Expliquer un modèle",
    a: "predict",
    d: "Contribution de chaque prédicteur à la prédiction de chaque patient (valeurs de Shapley).",
    i: "Rend explicables les modèles complexes, globalement et individuellement.",
    q: "Après un modèle prédictif.",
    n: "Ne mesure pas un effet causal ; prédicteurs très corrélés : contributions partagées.",
    s: "|SHAP| moyen pour l'importance globale.",
    r: "SHAP positif : pousse la prédiction vers le haut pour ce patient."
  },
  pred_dca: {
    l: "Courbe de décision (bénéfice net)",
    f: "Utilité clinique",
    a: "predict",
    d: "Compare le bénéfice net d'une décision guidée par le modèle à « traiter tous » et « ne traiter personne », selon le seuil de risque.",
    i: "Évalue l'utilité clinique, pas seulement la discrimination.",
    q: "Modèle de risque destiné à guider une décision.",
    n: "Issue non binaire.",
    s: "Seuils de risque cliniquement plausibles (souvent 5 à 30 %).",
    r: "Le modèle est utile aux seuils où sa courbe dépasse les deux stratégies de référence."
  },
  pred_pdp: {
    l: "Dépendance partielle",
    f: "Expliquer un modèle",
    a: "predict",
    d: "Prédiction moyenne du modèle quand un prédicteur prend successivement chaque valeur d'une grille, les autres restant ceux des patients.",
    i: "Montre la forme de la relation (linéaire, seuil, plateau) apprise par un modèle complexe.",
    q: "Après un modèle prédictif, pour les prédicteurs quantitatifs importants.",
    n: "Prédicteurs très corrélés (combinaisons irréalistes) ; ne mesure pas un effet causal.",
    s: "Lecture graphique.",
    r: "Pente de la courbe : variation moyenne de la prédiction avec le prédicteur."
  },
  pred_points: {
    l: "Score à points (méthode de Sullivan)",
    f: "Prédire",
    a: "predict",
    d: "Transforme une régression logistique en score entier simple.",
    i: "Utilisable au lit du patient.",
    q: "Après un modèle logistique interprétable.",
    n: "Modèle mal calibré ou non validé.",
    s: "AUC du score proche de celle du modèle.",
    r: "Table points → risque."
  },
  /* ---------- typologie ---------- */
  cl_kmeans: {
    l: "k-means",
    f: "Classification",
    a: "cluster",
    d: "Regroupe les patients en k groupes autour de centres.",
    i: "Simple et rapide.",
    q: "Variables quantitatives standardisées, groupes compacts.",
    n: "Variables qualitatives (→ PAM avec distance de Gower), groupes de formes allongées.",
    s: "Silhouette > 0,5 structure nette ; 0,25 à 0,5 moyenne ; < 0,25 faible.",
    r: "Les groupes sont des hypothèses à valider (stabilité, sens clinique)."
  },
  cl_hclust: {
    l: "Classification hiérarchique",
    f: "Classification",
    a: "cluster",
    d: "Fusionne progressivement les patients les plus proches (Ward).",
    i: "Dendrogramme visuel.",
    q: "Exploration de structures emboîtées.",
    n: "Très grands effectifs (calcul sur un échantillon).",
    s: "Silhouette.",
    r: "Comme k-means."
  },
  cl_pam: {
    l: "PAM (k-médoïdes, distance de Gower)",
    f: "Classification",
    a: "cluster",
    d: "Groupes autour de patients représentatifs ; accepte des variables mixtes.",
    i: "Variables quantitatives et qualitatives ensemble.",
    q: "Données mixtes.",
    n: "Très grands effectifs.",
    s: "Silhouette.",
    r: "Comme k-means."
  },
  cl_gmm: {
    l: "Mélange gaussien",
    f: "Classification",
    a: "cluster",
    d: "Modèle probabiliste de groupes de formes elliptiques.",
    i: "Probabilité d'appartenance ; choix de k par le BIC.",
    q: "Variables quantitatives.",
    n: "Variables qualitatives.",
    s: "BIC minimal.",
    r: "Comme k-means."
  },
  cl_dbscan: {
    l: "DBSCAN",
    f: "Classification",
    a: "cluster",
    d: "Groupes de densité, avec détection de points isolés.",
    i: "Formes quelconques, nombre de groupes non imposé.",
    q: "Recherche de sous-populations denses.",
    n: "Densités très différentes.",
    s: "Paramètre ε choisi sur le coude des distances.",
    r: "Points « bruit » : atypiques."
  },
  umap: {
    l: "Projections ACP et UMAP",
    f: "Classification",
    a: "cluster",
    d: "Représentation des patients dans un plan : ACP (combinaisons linéaires des variables) et UMAP (projection non linéaire qui préserve les voisinages).",
    i: "Visualiser la séparation des groupes trouvés.",
    q: "Après une classification, pour la décrire.",
    n: "Les distances entre groupes éloignés d'une UMAP ne sont pas interprétables ; ne pas définir les groupes sur la seule projection.",
    s: "Part de variance expliquée par les deux premiers axes de l'ACP.",
    r: "Groupes bien séparés sur la projection : structure nette."
  },
  /* ---------- autres ---------- */
  subgroup: {
    l: "Analyse en sous-groupes (test d'interaction)",
    f: "Hétérogénéité de l'effet",
    a: "subgroup",
    d: "Estime l'effet dans chaque sous-groupe et teste si l'effet diffère entre sous-groupes (interaction).",
    i: "Recherche d'une hétérogénéité de l'effet du traitement.",
    q: "Sous-groupes définis a priori, peu nombreux.",
    n: "Conclure sur un sous-groupe parce que son p est < 0,05 alors que l'interaction ne l'est pas ; multiplication des sous-groupes a posteriori.",
    s: "p d'interaction < 0,05 (souvent < 0,10 en raison du manque de puissance).",
    r: "Seul le test d'interaction permet de dire que l'effet diffère ; sinon, l'effet global s'applique."
  },
  winratio: {
    l: "Win ratio (critère hiérarchique)",
    f: "Critère composite",
    a: "winratio",
    d: "Compare chaque patient traité à chaque témoin selon une hiérarchie de critères (décès d'abord, puis hospitalisation…) ; rapport des victoires sur les défaites.",
    i: "Tient compte de la gravité des composantes d'un critère composite.",
    q: "Critère composite hiérarchisé défini a priori.",
    n: "Hiérarchie choisie a posteriori ; nombreuses égalités (préférer aussi le net benefit).",
    s: "IC 95 % du win ratio excluant 1 ; test de Finkelstein-Schoenfeld.",
    r: "Win ratio = 1,5 : 50 % de victoires de plus que de défaites pour le traitement."
  },
  power: {
    l: "Nombre de sujets nécessaires",
    f: "Planifier",
    a: "power",
    d: "Calcule l'effectif nécessaire pour détecter un effet donné avec un risque α et une puissance fixés.",
    i: "Indispensable avant une étude confirmatoire.",
    q: "Rédaction du protocole.",
    n: "Calcul de puissance a posteriori pour interpréter un résultat négatif (non informatif : regarder l'IC).",
    s: "α = 5 % bilatéral, puissance 80 % ou 90 %.",
    r: "Effectif minimal, à majorer des perdus de vue."
  }
};
/** Clé de fiche pour une étiquette de méthode (tags des résultats) ou une option de formulaire. */
function kbKey(tag) {
  if (!tag) return null;
  const t = String(tag);
  if (TKB[t]) return t;
  const m = [
    [/^dunn_/, "dunn"],
    [/^padj_|^holm$|^BH$|^bonferroni$/, "padj"],
    [/^reg_(gaussian|linear)$/, "reg_linear"],
    [/^reg_poisson$/, "reg_poisson"],
    [/^reg_negbin$/, "reg_negbin"],
    [/^ps_match/, "ps_match"],
    [/^ps_(iptw|weight)/, "ps_iptw"],
    [/^mx_lmm_rs$|^lmm_slope$/, "mx_lmm_rs"],
    [/^mx_gee$/, "mx_gee"],
    [/^mx_glmm$/, "mx_glmm"],
    [/^cl_(kmeans|hclust|pam|gmm|dbscan)$/, x => x],
    [/^sel_(step|lasso|enet|rfe)$/, x => x],
    [/^pred_(glm|ridge|lasso|enet|firth|rf|gb|shap|dca|points)$/, x => x],
    [/^delong/, "delong_test"],
    [/^paired_t$/, "paired_t"],
    [/^effect$|^cohen/, "smd"],
    [/^impute$/, "mi"],
    [/^long$/, "lmm"],
    [/^logit$|^lr$/, "logit"]
  ];
  for (const [re, k] of m)
    if (re.test(t)) {
      const v = typeof k === "function" ? k(t) : k;
      return TKB[v] ? v : null;
    }
  return null;
}
/** Fiche d'un test (HTML). */
/** Fiche traduite (es, it, de ; en garde le français, faute de version anglaise). */
const kbE = k => {
  const e = TKB[k];
  if (!e || SET.lang === "fr" || SET.lang === "en") return e;
  const o = { ...e };
  ["l", "f", "d", "i", "q", "n", "s", "r"].forEach(f => {
    if (e[f]) o[f] = TX(e[f]);
  });
  return o;
};
function kbHTML(k) {
  const e = kbE(k);
  if (!e) return "";
  const row = (lab, v) => (v ? `<dt>${lab}</dt><dd>${esc(v)}</dd>` : "");
  return `<p class="muted">${esc(e.f)}${e.a && ANALYSES[e.a] ? ` · ${T("dans DatAR : ", "in DatAR: ")}${esc(ANALYSES[e.a])}` : ""}</p><dl class="kb">${row(T("Description", "Description"), e.d)}${row(T("Intérêt", "Why use it"), e.i)}${row(T("Quand l'utiliser", "When to use it"), e.q)}${row(T("Quand il n'est pas licite", "When it is not appropriate"), e.n)}${row(T("Seuils habituellement retenus", "Usual thresholds"), e.s)}${row(T("Interprétation", "Interpretation"), e.r)}</dl>`;
}
/** Bouton « i » qui ouvre la fiche d'un test (délégation globale, voir plus bas). */
function kbBtn(k, label) {
  k = kbKey(k);
  if (!k) return "";
  return `<button type="button" class="kbi" data-kb="${k}" aria-label="${esc(T("Fiche du test : ", "About: ") + kbE(k).l)}" title="${esc(kbE(k).l)}">i</button>`;
}
function kbChip(k) {
  k = kbKey(k);
  if (!k) return "";
  return `<span class="kbc">${esc(kbE(k).l)}${kbBtn(k)}</span>`;
}
function kbOpen(k) {
  const e = kbE(k);
  if (!e) return;
  modal(
    e.l,
    kbHTML(k) +
      `<p class="muted small">${T("Repères généraux : ils ne remplacent pas le jugement méthodologique ni le protocole de l'étude.", "General guidance only.")}</p>`,
    [{ label: T("Fermer", "Close"), value: null, primary: true }],
    { wide: true }
  );
}
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener(
    "click",
    e => {
      const b = e.target && e.target.closest && e.target.closest(".kbi");
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      kbOpen(b.dataset.kb);
    },
    true
  );

/* ---------- Guide « quel test pour quelle question ? » ----------
   obj : objectif ; y : type de la variable étudiée (issue) ; x : structure (groupes, appariement) ; k : fiches ; a : analyse à configurer ; o : options. */
const GUIDE_OBJ = () => [
  ["decrire", T("Décrire la population", "Describe")],
  ["comparer", T("Comparer des groupes indépendants", "Compare independent groups")],
  ["apparie", T("Comparer des mesures répétées ou appariées", "Compare paired / repeated measures")],
  ["associer", T("Mesurer une association entre deux variables", "Association between two variables")],
  ["ajuster", T("Expliquer une issue en ajustant sur plusieurs facteurs", "Adjusted (multivariable) analysis")],
  ["survie", T("Analyser un délai jusqu'à un évènement", "Time to event")],
  ["causal", T("Estimer l'effet d'un traitement dans une étude observationnelle", "Treatment effect in an observational study")],
  ["diag", T("Évaluer un test diagnostique ou un marqueur", "Diagnostic accuracy")],
  ["accord", T("Mesurer l'accord entre deux mesures", "Agreement")],
  ["predire", T("Construire un modèle prédictif ou un score", "Prediction model / score")],
  ["typologie", T("Identifier des profils de patients", "Find patient profiles")],
  ["manquants", T("Traiter les données manquantes", "Missing data")],
  ["planifier", T("Planifier l'effectif", "Plan the sample size")]
];
const GUIDE = () => [
  {
    obj: "decrire",
    y: T("toutes variables", "any"),
    x: T("une population ou par groupe", "overall or by group"),
    k: ["desc", "smd"],
    a: "desc"
  },
  { obj: "decrire", y: T("proportion", "proportion"), x: "—", k: ["wilson"], a: "props" },
  {
    obj: "comparer",
    y: T("quantitative, distribution normale", "continuous, normal"),
    x: T("2 groupes", "2 groups"),
    k: ["welch", "student", "shapiro", "levene"],
    a: "compare",
    o: { test: "auto" }
  },
  {
    obj: "comparer",
    y: T("quantitative asymétrique ou ordinale", "skewed or ordinal"),
    x: T("2 groupes", "2 groups"),
    k: ["mwu"],
    a: "compare",
    o: { test: "mwu" }
  },
  {
    obj: "comparer",
    y: T("quantitative, distribution normale", "continuous, normal"),
    x: T("3 groupes ou plus", "3+ groups"),
    k: ["anova", "welch_anova", "tukey"],
    a: "compare",
    o: { test: "auto" }
  },
  {
    obj: "comparer",
    y: T("quantitative asymétrique ou ordinale", "skewed or ordinal"),
    x: T("3 groupes ou plus", "3+ groups"),
    k: ["kruskal", "dunn"],
    a: "compare",
    o: { test: "kruskal" }
  },
  {
    obj: "comparer",
    y: T("qualitative (binaire ou catégorielle)", "categorical"),
    x: T("2 groupes ou plus", "2+ groups"),
    k: ["chi2", "fisher", "cramer"],
    a: "contingency"
  },
  {
    obj: "comparer",
    y: T("plusieurs variables à la fois", "many variables"),
    x: T("2 groupes ou plus", "2+ groups"),
    k: ["desc", "padj"],
    a: "desc"
  },
  {
    obj: "comparer",
    y: T("critère composite hiérarchisé", "hierarchical composite"),
    x: T("2 groupes", "2 groups"),
    k: ["winratio"],
    a: "winratio"
  },
  {
    obj: "comparer",
    y: T("effet dans des sous-groupes", "effect in subgroups"),
    x: T("traitement × sous-groupe", "treatment × subgroup"),
    k: ["subgroup", "padj"],
    a: "subgroup"
  },
  {
    obj: "apparie",
    y: T("quantitative, 2 mesures", "continuous, 2 times"),
    x: T("mêmes sujets", "same subjects"),
    k: ["paired_t", "wilcoxon"],
    a: "long"
  },
  { obj: "apparie", y: T("binaire, 2 mesures", "binary, 2 times"), x: T("mêmes sujets", "same subjects"), k: ["mcnemar"], a: "long" },
  {
    obj: "apparie",
    y: T("quantitative, 3 mesures ou plus, données complètes", "continuous, 3+ times, complete"),
    x: T("mêmes sujets", "same subjects"),
    k: ["rm_anova", "gg", "friedman"],
    a: "long"
  },
  {
    obj: "apparie",
    y: T("binaire, 3 mesures ou plus", "binary, 3+ times"),
    x: T("mêmes sujets", "same subjects"),
    k: ["cochran", "mx_glmm", "mx_gee"],
    a: "long"
  },
  {
    obj: "apparie",
    y: T("quantitative, suivi irrégulier ou manquants", "continuous, irregular follow-up"),
    x: T("mesures répétées, centres", "repeated / clustered"),
    k: ["lmm", "mx_lmm_rs"],
    a: "mixed",
    o: { model: "lmm_rs" }
  },
  {
    obj: "apparie",
    y: T("binaire ou comptage répété", "repeated binary or count"),
    x: T("mesures répétées", "repeated"),
    k: ["mx_glmm", "mx_gee"],
    a: "mixed",
    o: { model: "glmm" }
  },
  { obj: "associer", y: T("deux variables quantitatives", "two continuous"), x: "—", k: ["spearman", "pearson"], a: "corr" },
  { obj: "associer", y: T("deux variables qualitatives", "two categorical"), x: "—", k: ["chi2", "fisher", "cramer"], a: "contingency" },
  { obj: "ajuster", y: T("binaire", "binary"), x: T("plusieurs facteurs", "several factors"), k: ["logit", "or", "firth"], a: "logit" },
  {
    obj: "ajuster",
    y: T("quantitative", "continuous"),
    x: T("plusieurs facteurs", "several factors"),
    k: ["reg_linear"],
    a: "reg",
    o: { family: "linear" }
  },
  {
    obj: "ajuster",
    y: T("comptage ou taux", "count or rate"),
    x: T("plusieurs facteurs", "several factors"),
    k: ["reg_poisson", "reg_negbin"],
    a: "reg",
    o: { family: "poisson" }
  },
  {
    obj: "ajuster",
    y: T("beaucoup de facteurs candidats", "many candidates"),
    x: T("sélection", "selection"),
    k: ["sel_lasso", "sel_step", "sel_enet"],
    a: "select"
  },
  {
    obj: "survie",
    y: T("délai jusqu'à évènement (censure)", "time to event"),
    x: T("description, 2 groupes ou plus", "description, groups"),
    k: ["km", "logrank"],
    a: "surv"
  },
  {
    obj: "survie",
    y: T("délai jusqu'à évènement (censure)", "time to event"),
    x: T("plusieurs facteurs", "several factors"),
    k: ["cox", "zph"],
    a: "surv"
  },
  {
    obj: "causal",
    y: T("toute issue", "any outcome"),
    x: T("traitement non randomisé", "non-randomised treatment"),
    k: ["ps_match", "ps_iptw", "smd"],
    a: "ps"
  },
  { obj: "diag", y: T("marqueur quantitatif vs critère de référence", "marker vs reference"), x: "—", k: ["roc", "delong_test"], a: "roc" },
  {
    obj: "accord",
    y: T("deux mesures quantitatives", "two continuous measures"),
    x: T("mêmes sujets", "same subjects"),
    k: ["ccc", "bland_altman"],
    a: "concord"
  },
  { obj: "accord", y: T("deux classements qualitatifs", "two ratings"), x: T("mêmes sujets", "same subjects"), k: ["kappa"], a: "concord" },
  {
    obj: "predire",
    y: T("binaire ou quantitative", "binary or continuous"),
    x: T("score interprétable", "interpretable score"),
    k: ["pred_glm", "pred_lasso", "pred_points", "pred_dca"],
    a: "predict",
    o: { model: "lasso" }
  },
  {
    obj: "predire",
    y: T("binaire ou quantitative", "binary or continuous"),
    x: T("relations complexes, grand effectif", "complex, large n"),
    k: ["pred_rf", "pred_gb", "pred_shap"],
    a: "predict",
    o: { model: "rf" }
  },
  {
    obj: "predire",
    y: T("binaire, évènements rares", "rare events"),
    x: T("petit effectif", "small n"),
    k: ["pred_firth", "firth"],
    a: "predict",
    o: { model: "firth" }
  },
  {
    obj: "typologie",
    y: T("plusieurs variables", "several variables"),
    x: T("sans issue", "unsupervised"),
    k: ["cl_kmeans", "cl_pam", "cl_hclust", "cl_gmm"],
    a: "cluster"
  },
  {
    obj: "manquants",
    y: T("toutes variables", "any"),
    x: T("mécanisme, imputation", "mechanism, imputation"),
    k: ["little", "mi"],
    a: "impute"
  },
  { obj: "planifier", y: T("critère principal", "primary endpoint"), x: T("protocole", "protocol"), k: ["power"], a: "power" }
];
