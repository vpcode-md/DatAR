// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Listes de contrôle des recommandations de publication (réseau EQUATOR) : STROBE (études observationnelles),
   CONSORT 2010 (essais randomisés), STARD 2015 (précision diagnostique), TRIPOD (modèles prédictifs).
   Libellés reformulés et abrégés (se référer aux listes officielles pour la rédaction : equator-network.org).
   Chaque item est prérempli d'après le projet (fiche, données, analyses, figures, sensibilités, journal) :
     ok = présent dans le projet · part = partiel · miss = absent du projet · man = à rédiger dans l'article (hors application).
   L'utilisateur fixe son propre statut (fait, à faire, sans objet) et l'endroit de l'article ; chaque changement est tracé.
   ===================================================================== */
const CL_GUIDES = () => ({
  strobe: {
    name: "STROBE",
    full: T("STROBE — études observationnelles (cohorte, cas-témoins, transversale)", "STROBE — observational studies"),
    ref: "von Elm E, et al. Lancet 2007;370:1453-7"
  },
  consort: {
    name: "CONSORT",
    full: T("CONSORT 2010 — essais randomisés en groupes parallèles", "CONSORT 2010 — parallel-group randomised trials"),
    ref: "Schulz KF, et al. BMJ 2010;340:c332"
  },
  stard: {
    name: "STARD",
    full: T("STARD 2015 — études de précision diagnostique", "STARD 2015 — diagnostic accuracy studies"),
    ref: "Bossuyt PM, et al. BMJ 2015;351:h5527"
  },
  tripod: {
    name: "TRIPOD",
    full: T("TRIPOD — modèles prédictifs (développement ou validation)", "TRIPOD — prediction models"),
    ref: "Collins GS, et al. BMJ 2015;350:g7594"
  }
});
/* [identifiant, section, texte FR, texte EN, règle] */
const CL_ITEMS = {
  strobe: [
    ["1a", "Titre et résumé", "Schéma d'étude indiqué dans le titre ou le résumé", "Study design in the title or abstract", "titre"],
    ["1b", "Titre et résumé", "Résumé informatif et équilibré de ce qui a été fait et trouvé", "Informative, balanced abstract", "man"],
    ["2", "Introduction", "Contexte scientifique et justification de l'étude", "Scientific background and rationale", "man"],
    [
      "3",
      "Introduction",
      "Objectifs précis, y compris les hypothèses prédéfinies",
      "Specific objectives and prespecified hypotheses",
      "objectif"
    ],
    ["4", "Méthodes", "Éléments clés du schéma d'étude présentés tôt", "Key elements of study design early in the paper", "design"],
    [
      "5",
      "Méthodes",
      "Cadre : lieux, périodes de recrutement, d'exposition, de suivi et de recueil",
      "Setting, locations, relevant dates",
      "cadre"
    ],
    [
      "6",
      "Méthodes",
      "Participants : critères d'éligibilité, sources et modalités de sélection (et du suivi, de l'appariement)",
      "Participants: eligibility, sources, selection",
      "population"
    ],
    [
      "7",
      "Méthodes",
      "Définition de toutes les variables : issues, expositions, prédicteurs, facteurs de confusion, modificateurs d'effet",
      "Define outcomes, exposures, predictors, confounders, effect modifiers",
      "variables"
    ],
    [
      "8",
      "Méthodes",
      "Sources des données et méthodes de mesure pour chaque variable ; comparabilité entre groupes",
      "Data sources and measurement",
      "mesures"
    ],
    ["9", "Méthodes", "Mesures prises pour limiter les biais potentiels", "Efforts to address potential bias", "biais"],
    ["10", "Méthodes", "Justification de la taille de l'étude", "How the study size was arrived at", "taille"],
    [
      "11",
      "Méthodes",
      "Traitement des variables quantitatives (regroupements et leur justification)",
      "Handling of quantitative variables",
      "quanti"
    ],
    [
      "12a",
      "Méthodes",
      "Méthodes statistiques, y compris la prise en compte des facteurs de confusion",
      "Statistical methods, including confounding control",
      "stat"
    ],
    ["12b", "Méthodes", "Méthodes d'étude des sous-groupes et des interactions", "Methods for subgroups and interactions", "sg"],
    ["12c", "Méthodes", "Traitement des données manquantes", "Handling of missing data", "manq"],
    [
      "12d",
      "Méthodes",
      "Perdus de vue (cohorte), appariement (cas-témoins) ou plan d'échantillonnage (transversale)",
      "Loss to follow-up, matching or sampling strategy",
      "perdus"
    ],
    ["12e", "Méthodes", "Analyses de sensibilité", "Sensitivity analyses", "sens"],
    [
      "13",
      "Résultats",
      "Effectifs à chaque étape de l'étude ; raisons de non-participation ; diagramme de flux",
      "Numbers at each stage; flow diagram",
      "flux"
    ],
    [
      "14",
      "Résultats",
      "Caractéristiques des participants ; nombre de données manquantes par variable ; durée de suivi",
      "Participant characteristics, missing data, follow-up",
      "desc"
    ],
    ["15", "Résultats", "Nombre d'issues ou mesures résumées de l'issue", "Outcome events or summary measures", "issue"],
    [
      "16",
      "Résultats",
      "Estimations brutes et ajustées avec leur précision (IC 95 %) ; facteurs d'ajustement ; risques absolus si pertinent",
      "Unadjusted and adjusted estimates with CIs",
      "princ"
    ],
    [
      "17",
      "Résultats",
      "Autres analyses : sous-groupes, interactions, sensibilité",
      "Other analyses: subgroups, interactions, sensitivity",
      "autres"
    ],
    ["18", "Discussion", "Résumé des résultats clés au regard des objectifs", "Key results", "man"],
    ["19", "Discussion", "Limites, sources de biais ou d'imprécision, direction et ampleur", "Limitations", "limites"],
    ["20", "Discussion", "Interprétation prudente (objectifs, limites, multiplicité, autres études)", "Cautious interpretation", "interp"],
    ["21", "Discussion", "Généralisabilité (validité externe)", "Generalisability", "man"],
    ["22", "Autres", "Financement et rôle des financeurs", "Funding", "man"]
  ],
  consort: [
    ["1a", "Titre et résumé", "Essai randomisé indiqué dans le titre", "Identified as a randomised trial in the title", "titre"],
    ["1b", "Titre et résumé", "Résumé structuré (plan, méthodes, résultats, conclusions)", "Structured summary", "man"],
    ["2a", "Introduction", "Contexte scientifique et justification", "Background and rationale", "man"],
    ["2b", "Introduction", "Objectifs précis ou hypothèses", "Specific objectives or hypotheses", "objectif"],
    ["3a", "Méthodes", "Plan de l'essai (parallèle, factoriel…) et ratio d'allocation", "Trial design and allocation ratio", "design"],
    [
      "3b",
      "Méthodes",
      "Modifications importantes des méthodes après le début de l'essai",
      "Important changes to methods after trial start",
      "changements"
    ],
    ["4a", "Méthodes", "Critères d'éligibilité des participants", "Eligibility criteria", "population"],
    ["4b", "Méthodes", "Lieux et cadre du recueil des données", "Settings and locations", "cadre"],
    [
      "5",
      "Méthodes",
      "Interventions de chaque groupe, assez détaillées pour être reproduites",
      "Interventions with sufficient detail",
      "man"
    ],
    [
      "6a",
      "Méthodes",
      "Critères de jugement principal et secondaires prédéfinis, avec leur mode et moment de mesure",
      "Prespecified primary and secondary outcomes",
      "criteres"
    ],
    [
      "6b",
      "Méthodes",
      "Modifications des critères de jugement après le début de l'essai, avec leurs raisons",
      "Changes to outcomes after trial start",
      "changements"
    ],
    ["7a", "Méthodes", "Calcul de la taille de l'échantillon", "How sample size was determined", "taille"],
    ["7b", "Méthodes", "Analyses intermédiaires et règles d'arrêt, le cas échéant", "Interim analyses and stopping rules", "man"],
    ["8a", "Randomisation", "Méthode de génération de la séquence aléatoire", "Sequence generation method", "man"],
    ["8b", "Randomisation", "Type de randomisation et restrictions (blocs, stratification)", "Type of randomisation; restrictions", "man"],
    ["9", "Randomisation", "Mécanisme de dissimulation de l'allocation", "Allocation concealment", "man"],
    ["10", "Randomisation", "Qui a généré la séquence, inclus les participants et attribué les interventions", "Implementation", "man"],
    ["11a", "Méthodes", "Aveugle : qui était en aveugle et comment", "Blinding", "man"],
    [
      "12a",
      "Méthodes",
      "Méthodes statistiques de comparaison des groupes pour les critères principal et secondaires",
      "Statistical methods for primary and secondary outcomes",
      "stat"
    ],
    ["12b", "Méthodes", "Méthodes des analyses complémentaires (sous-groupes, analyses ajustées)", "Methods for additional analyses", "sg"],
    [
      "13a",
      "Résultats",
      "Pour chaque groupe : randomisés, ayant reçu l'intervention, analysés ; diagramme de flux CONSORT",
      "Participant flow; CONSORT diagram",
      "flux"
    ],
    [
      "13b",
      "Résultats",
      "Pour chaque groupe : perdus de vue et exclusions après randomisation, avec leurs raisons",
      "Losses and exclusions after randomisation",
      "perdus"
    ],
    ["14a", "Résultats", "Dates de recrutement et de suivi", "Dates of recruitment and follow-up", "cadre"],
    [
      "15",
      "Résultats",
      "Tableau des caractéristiques à l'inclusion par groupe (sans tests statistiques)",
      "Baseline table by group (no significance tests)",
      "baseline"
    ],
    [
      "16",
      "Résultats",
      "Nombre de participants analysés dans chaque groupe ; analyse en intention de traiter",
      "Numbers analysed; intention-to-treat",
      "itt"
    ],
    [
      "17a",
      "Résultats",
      "Pour chaque critère : résultat par groupe, taille d'effet estimée et sa précision (IC 95 %)",
      "Results by group, effect size and precision",
      "princ"
    ],
    ["17b", "Résultats", "Critère binaire : effets absolu et relatif", "Binary outcomes: absolute and relative effects", "absrel"],
    ["18", "Résultats", "Autres analyses (sous-groupes, ajustées), prédéfinies ou exploratoires", "Ancillary analyses", "autres"],
    ["19", "Résultats", "Effets indésirables importants dans chaque groupe", "Important harms", "man"],
    ["20", "Discussion", "Limites (biais, imprécision, multiplicité)", "Limitations", "limites"],
    ["21", "Discussion", "Généralisabilité", "Generalisability", "man"],
    ["22", "Discussion", "Interprétation cohérente avec les résultats, bénéfices et risques", "Interpretation", "interp"],
    ["23", "Autres", "Numéro d'enregistrement et registre de l'essai", "Registration number and registry", "registre"],
    ["24", "Autres", "Où le protocole complet peut être consulté", "Where the protocol can be accessed", "protocole"],
    ["25", "Autres", "Financement", "Funding", "man"]
  ],
  stard: [
    [
      "1",
      "Titre et résumé",
      "Étude de précision diagnostique indiquée, avec au moins une mesure de précision (sensibilité, spécificité, AUC…)",
      "Identified as a diagnostic accuracy study",
      "titre"
    ],
    ["2", "Titre et résumé", "Résumé structuré", "Structured abstract", "man"],
    ["3", "Introduction", "Contexte : usage clinique prévu du test index", "Intended use and clinical role", "man"],
    ["4", "Introduction", "Objectifs et hypothèses", "Objectives and hypotheses", "objectif"],
    ["5", "Méthodes", "Recueil prospectif ou rétrospectif", "Prospective or retrospective", "design"],
    ["6", "Méthodes", "Critères d'éligibilité", "Eligibility criteria", "population"],
    [
      "7",
      "Méthodes",
      "Base de l'identification des patients (symptômes, résultats antérieurs, registre)",
      "Basis for identifying patients",
      "man"
    ],
    ["8", "Méthodes", "Lieux et dates de recrutement", "Settings, locations, dates", "cadre"],
    ["9", "Méthodes", "Recrutement consécutif, aléatoire ou de convenance", "Consecutive, random or convenience series", "man"],
    ["10a", "Méthodes", "Test index décrit pour être reproductible", "Index test in sufficient detail", "man"],
    ["10b", "Méthodes", "Test de référence décrit pour être reproductible", "Reference standard in sufficient detail", "reference"],
    ["11", "Méthodes", "Justification du choix du test de référence", "Rationale for the reference standard", "man"],
    [
      "12a",
      "Méthodes",
      "Seuils du test index : définition et caractère prédéfini ou exploratoire",
      "Index test positivity cut-offs: prespecified or exploratory",
      "seuil"
    ],
    ["13a", "Méthodes", "Aveugle des lecteurs du test index et du test de référence", "Blinding of readers", "man"],
    [
      "14",
      "Méthodes",
      "Méthodes d'estimation ou de comparaison de la précision diagnostique",
      "Methods for estimating or comparing accuracy",
      "roc"
    ],
    ["15", "Méthodes", "Traitement des résultats indéterminés", "Handling of indeterminate results", "man"],
    ["16", "Méthodes", "Traitement des données manquantes du test index et du test de référence", "Handling of missing data", "manq"],
    ["17", "Méthodes", "Analyses de variabilité (sous-groupes, lecteurs) ; reproductibilité", "Analyses of variability", "variab"],
    ["18", "Méthodes", "Taille d'échantillon prévue et sa justification", "Intended sample size", "taille"],
    ["19", "Résultats", "Flux des participants (diagramme)", "Flow of participants (diagram)", "flux"],
    ["20", "Résultats", "Caractéristiques démographiques et cliniques à l'inclusion", "Baseline characteristics", "desc"],
    ["21a", "Résultats", "Distribution de la sévérité de la maladie chez les malades", "Severity distribution in diseased", "man"],
    ["23", "Résultats", "Tableau croisé test index × test de référence", "Cross-tabulation of index test by reference standard", "croise"],
    ["24", "Résultats", "Estimations de la précision diagnostique avec leur précision (IC 95 %)", "Estimates of accuracy with CIs", "roc"],
    ["25", "Résultats", "Événements indésirables liés aux tests", "Adverse events from testing", "man"],
    ["26", "Discussion", "Limites (biais, imprécision, généralisabilité)", "Limitations", "limites"],
    ["27", "Discussion", "Implications pour la pratique (usage prévu, rôle clinique)", "Implications for practice", "man"],
    ["28", "Autres", "Enregistrement", "Registration", "registre"],
    ["30", "Autres", "Financement", "Funding", "man"]
  ],
  tripod: [
    [
      "1",
      "Titre et résumé",
      "Développement ou validation d'un modèle prédictif, population et issue indiquées dans le titre",
      "Develop/validate a prediction model: title",
      "titre"
    ],
    ["2", "Titre et résumé", "Résumé structuré", "Structured abstract", "man"],
    ["3a", "Introduction", "Contexte médical et justification du modèle (diagnostic ou pronostic)", "Medical context and rationale", "man"],
    ["3b", "Introduction", "Objectifs : développement, validation ou les deux", "Objectives", "objectif"],
    ["4a", "Méthodes", "Source des données (cohorte, essai, registre)", "Source of data", "design"],
    ["4b", "Méthodes", "Dates clés : début du recrutement, fin du recrutement et du suivi", "Key study dates", "cadre"],
    ["5a", "Méthodes", "Cadre : lieux, nombre de centres", "Study setting", "cadre"],
    ["5b", "Méthodes", "Critères d'éligibilité", "Eligibility criteria", "population"],
    ["6a", "Méthodes", "Issue prédite : définition, mode et moment de mesure", "Outcome definition", "criteres"],
    ["7a", "Méthodes", "Prédicteurs : définition, mode et moment de mesure", "Predictor definitions", "predicteurs"],
    ["8", "Méthodes", "Taille de l'échantillon et nombre d'évènements", "Sample size and events", "evenements"],
    ["9", "Méthodes", "Traitement des données manquantes (cas complets, imputation)", "Handling of missing data", "manq"],
    ["10a", "Méthodes", "Traitement des prédicteurs dans l'analyse (forme fonctionnelle)", "Handling of predictors", "quanti"],
    [
      "10b",
      "Méthodes",
      "Type de modèle, construction et sélection des prédicteurs, validation interne",
      "Model type, building, selection, internal validation",
      "modele"
    ],
    [
      "10d",
      "Méthodes",
      "Mesures de performance (discrimination, calibration) et, le cas échéant, comparaison de modèles",
      "Performance measures",
      "perf"
    ],
    ["11", "Méthodes", "Définition et usage des groupes de risque", "Risk groups", "man"],
    [
      "13a",
      "Résultats",
      "Flux des participants, nombre de participants et d'évènements (diagramme)",
      "Participant flow, numbers with events",
      "flux"
    ],
    [
      "13b",
      "Résultats",
      "Caractéristiques des participants, y compris les données manquantes",
      "Participant characteristics and missing data",
      "desc"
    ],
    ["14a", "Résultats", "Nombre de participants et d'évènements dans chaque analyse", "Numbers in each analysis", "evenements"],
    ["15a", "Résultats", "Modèle complet présenté (coefficients, constante ou survie de base)", "Present the full model", "presentation"],
    ["15b", "Résultats", "Mode d'utilisation du modèle (score, nomogramme, calculateur)", "How to use the model", "usage"],
    ["16", "Résultats", "Performance du modèle (avec intervalles de confiance)", "Model performance", "perf"],
    ["18", "Discussion", "Limites (échantillon non représentatif, peu d'évènements, données manquantes)", "Limitations", "limites"],
    ["19b", "Discussion", "Interprétation globale, en particulier la validation", "Overall interpretation", "interp"],
    ["20", "Discussion", "Utilité clinique potentielle et recherches futures", "Implications", "man"],
    ["21", "Autres", "Informations complémentaires (protocole, code, accès aux données)", "Supplementary information", "code"],
    ["22", "Autres", "Financement", "Funding", "man"]
  ]
};
const CL_ST = () => ({
  ok: [T("présent dans le projet", "in the project"), "ok"],
  part: [T("partiel", "partial"), "warn"],
  miss: [T("absent du projet", "missing"), "err"],
  man: [T("à rédiger dans l'article", "to write in the paper"), "muted"]
});
const CL_USER = () => ({
  "": T("— automatique —", "— automatic —"),
  fait: T("fait", "done"),
  afaire: T("à faire", "to do"),
  na: T("sans objet", "not applicable")
});
function clSuggest() {
  const E = (P.fiche || {}).etude || {};
  const types = new Set((P.items || []).map(i => i.type));
  if (E.nature === "rct") return "consort";
  if (E.nature === "diag") return "stard";
  if (E.nature === "predictif" || (!E.nature && types.has("predict"))) return "tripod";
  return "strobe";
}
function clState() {
  if (!P.checklist) P.checklist = { guide: clSuggest(), items: {}, report: true };
  P.checklist.items = P.checklist.items || {};
  return P.checklist;
}
/** Faits du projet utilisés par les règles (calculés une fois par affichage). */
function clCtx() {
  const F = P.fiche && !P.fiche.rapide ? P.fiche : {};
  const E = F.etude || {};
  const H = F.hyp || {};
  const its = P.items || [];
  const tabs = its.filter(i => i.kind === "table"),
    figs = its.filter(i => i.kind === "figure");
  const has = t => tabs.filter(i => i.type === t);
  const fig = f => figs.filter(i => i.ftype === f);
  const lab = L => L.map(eLab).join(", ");
  const pv = ((F.princ || {}).vars || []).filter(Boolean);
  const usesPrinc = its.filter(it => pv.some(v => [it.group, it.outcome, it.time, ...(it.vars || []), (it.opts || {}).status].includes(v)));
  const dicoN = (P.dico || []).length;
  const dicoDoc = dicoN
    ? (P.dico || []).filter(
        d => d.Unite || d.Valeurs_autorisees || d.Description || (d.Libelle_FR && d.Libelle_FR !== String(d.Variable).replace(/_/g, " "))
      ).length
    : 0;
  const changes = (F.events || []).filter(e => /→|modifi/i.test(e.t) && /crit|princ|second|méthod|objectif/i.test(e.t));
  return {
    F,
    E,
    H,
    its,
    tabs,
    has,
    fig,
    lab,
    usesPrinc,
    dicoN,
    dicoDoc,
    changes,
    sens: its.filter(i => i.sens),
    models: tabs.filter(i =>
      ["logit", "reg", "surv", "ps", "mixed", "compare", "contingency", "roc", "long", "winratio", "predict"].includes(i.type)
    )
  };
}
const CL_DESIGN = {
  strobe:
    /cohorte|cas[- ]t[ée]moins|transversal|observationnel|registre|r[ée]trospectiv|prospectiv|cohort|case[- ]control|cross[- ]sectional/i,
  consort: /randomis|essai|trial/i,
  stard: /diagnosti|pr[ée]cision|accuracy|performance/i,
  tripod: /pr[ée]dicti|mod[eè]le|score|prediction|risk/i
};
/** Règles : [statut, preuve] pour un item, d'après le projet. */
function clRule(rule, C, g) {
  const { F, E, H, has, fig, lab, tabs } = C;
  const r = (s, e) => [s, e];
  switch (rule) {
    case "man":
      return r("man", "");
    case "titre":
      return !F.titre
        ? r("miss", T("Fiche du projet sans titre", "No project title"))
        : CL_DESIGN[g].test(F.titre)
          ? r("ok", T(`Titre : « ${F.titre} »`, `Title: "${F.titre}"`))
          : r("part", T(`Le titre de la fiche (« ${F.titre} ») ne mentionne pas le schéma d'étude`, "Title does not state the design"));
    case "objectif":
      return F.objectif
        ? r(
            H.type ? "ok" : "part",
            T(
              `Objectif : « ${F.objectif} »${H.type ? ` ; hypothèse : ${H.type}` : " ; hypothèse non précisée dans la fiche"}`,
              `Objective stated${H.type ? `; hypothesis: ${H.type}` : ""}`
            )
          )
        : r("miss", T("Objectif absent de la fiche du projet", "No objective in the project sheet"));
    case "design": {
      const O = FICHE_OPTS();
      const lb = (k, v) => {
        const o = (O[k] || []).find(x => x[0] === v);
        return o ? lcf(o[1]) : v;
      };
      const txt = [
        ["nature", E.nature],
        ["design", E.design],
        ["temporalite", E.temporalite],
        ["centres", E.centres]
      ]
        .filter(x => x[1])
        .map(([k, v]) => lb(k, v))
        .join(", ");
      return E.design || E.nature
        ? r("ok", T(`Fiche : ${txt}`, `Sheet: ${txt}`))
        : r("miss", T("Type d'étude non renseigné dans la fiche", "Study type not set"));
    }
    case "population":
      return E.population
        ? r(
            "part",
            T(`Population : ${E.population} ; critères d'éligibilité à rédiger`, `Population: ${E.population}; eligibility to write`)
          )
        : r("man", "");
    case "cadre":
      return r(
        E.centres ? "part" : "man",
        E.centres
          ? T(
              `${E.centres === "multi" ? "Multicentrique" : "Monocentrique"} ; lieux et dates à rédiger`,
              "Centres set; places and dates to write"
            )
          : ""
      );
    case "variables": {
      const p = (F.princ || {}).texte;
      return p
        ? r(
            F.confusion ? "ok" : "part",
            T(
              `Critère principal : « ${p} »${(F.second || []).length ? ` ; ${(F.second || []).length} critère(s) secondaire(s)` : ""}${F.confusion ? ` ; confusion : ${F.confusion}` : " ; facteurs de confusion non listés dans la fiche"}`,
              "Outcomes defined"
            )
          )
        : r("miss", T("Critère principal absent de la fiche", "No primary outcome in the sheet"));
    }
    case "criteres": {
      const p = (F.princ || {}).texte;
      return p
        ? r(
            "ok",
            T(
              `Principal : « ${p} » (fiche datée du ${String(F.date || "").slice(0, 10)})${(F.second || []).length ? ` ; secondaires : ${(F.second || []).map(x => x.texte).join(" ; ")}` : ""}`,
              "Prespecified outcomes in the dated sheet"
            )
          )
        : r("miss", T("Critère principal absent de la fiche", "No primary outcome"));
    }
    case "mesures": {
      const fus = P.order.length > 1;
      const pc = C.dicoN ? C.dicoDoc / C.dicoN : 0;
      return r(
        pc >= 0.5 ? "ok" : "part",
        T(
          `Dictionnaire : ${C.dicoDoc}/${C.dicoN} variables documentées (libellé, unité, valeurs)${fus ? ` ; ${P.order.length} sources de données${(P.fusionReport || []).length ? ", rapport d'appariement" : ""}` : ""}${P.log.length ? ` ; ${P.log.length} correction(s) tracée(s)` : ""}`,
          `Dictionary: ${C.dicoDoc}/${C.dicoN} variables documented`
        )
      );
    }
    case "biais": {
      const ps = has("ps");
      return F.confusion || ps.length
        ? r(
            "ok",
            T(
              `${F.confusion ? `Facteurs de confusion prévus : ${F.confusion}` : ""}${ps.length ? `${F.confusion ? " ; " : ""}score de propension (${lab(ps)})` : ""}`,
              "Confounding addressed"
            )
          )
        : r("part", T("Préciser les biais envisagés et leur prise en compte", "Describe potential biases"));
    }
    case "taille": {
      const pw = has("power");
      return pw.length
        ? r("ok", T(`Calcul du nombre de sujets (${lab(pw)})`, `Sample size calculation (${lab(pw)})`))
        : H.nPrevu
          ? r(
              "part",
              T(
                `Effectif prévu dans la fiche : ${H.nPrevu} ; justification à rédiger (Tableaux › Nombre de sujets nécessaires)`,
                `Planned size: ${H.nPrevu}`
              )
            )
          : r("miss", T("Aucun calcul de la taille de l'étude", "No sample size justification"));
    }
    case "quanti": {
      const n = (P.recodes || []).length + (P.calcs || []).length;
      return n
        ? r(
            "ok",
            T(`${n} recodage(s) ou variable(s) calculée(s), tracés et décrits dans les Méthodes`, `${n} recodes or computed variables`)
          )
        : r(
            "part",
            T("Préciser la forme des variables quantitatives (continues, classes)", "State how quantitative variables were handled")
          );
    }
    case "protocole": {
      const v = typeof sapLast === "function" ? sapLast() : null;
      return v
        ? r(
            "part",
            T(
              `Plan d'analyse statistique daté (version ${v.n} du ${String(v.d).slice(0, 10)}, empreinte ${v.hash.slice(0, 12)}…) : indiquer où le protocole et le plan peuvent être consultés (registre, annexe)`,
              `Dated analysis plan (v${v.n}, ${String(v.d).slice(0, 10)}): state where protocol and plan can be accessed`
            )
          )
        : r("man", T("Pas de plan d'analyse figé dans le projet (onglet Plan d'analyse)", "No frozen analysis plan (Analysis plan tab)"));
    }
    case "stat": {
      const sm = typeof sapMethodsText === "function" ? sapMethodsText() : "";
      const base = C.models.length
        ? r(
            "ok",
            T(
              `Méthodes générées d'après les analyses réalisées (${C.models.length} analyse(s) ; Résultats › Définitif › texte Méthodes)`,
              "Methods text generated from the analyses"
            )
          )
        : r("miss", T("Aucune analyse inférentielle dans les résultats", "No inferential analysis yet"));
      return sm ? [base[0], base[1] + T(" ; ", "; ") + sm] : base;
    }
    case "sg": {
      const s = has("subgroup");
      /* P13 : un tableau groupé par une variable dont le nom ou le libellé correspond aux sous-groupes prévus (« communautaire vs associée aux soins » ↔ Caractere) vaut analyse en sous-groupes */
      if (!s.length && F.sousGroupes) {
        const words = norm(F.sousGroupes)
          .split(/[^a-z0-9]+/)
          .filter(w => w.length >= 4);
        const tc = P.cible;
        const match = v => {
          if (!v) return false;
          const lab = norm(
            v +
              " " +
              (typeof label === "function" ? label(tc, v) : "") +
              " " +
              ((P.tables[tc] &&
                P.tables[tc].rows
                  .slice(0, 2000)
                  .map(x => x[v])
                  .filter(x => !isMissing(x))
                  .map(String)
                  .filter((x, i, a) => a.indexOf(x) === i)
                  .slice(0, 12)
                  .join(" ")) ||
                "")
          );
          return words.some(w => lab.includes(w));
        };
        const g = tabs.filter(i => i.group && match(i.group) && !(i.vars || []).includes(i.group));
        if (g.length)
          return r(
            "part",
            T(
              `Sous-groupes prévus (${F.sousGroupes}) décrits par un tableau groupé (${lab(g)}) ; ajoutez une analyse en sous-groupes avec test d'interaction`,
              `Planned subgroups described by a grouped table (${lab(g)}); add an interaction test`
            )
          );
      }
      return s.length
        ? r("ok", T(`Analyse en sous-groupes avec test d'interaction (${lab(s)})`, `Subgroup analysis (${lab(s)})`))
        : F.sousGroupes
          ? r("part", T(`Sous-groupes prévus (${F.sousGroupes}) non encore analysés`, "Planned subgroups not analysed"))
          : r("man", T("Pas de sous-groupe prévu : le préciser si besoin", "No subgroup planned"));
    }
    case "manq": {
      const m = [...has("missing"), ...has("impute"), ...fig("missmap")];
      const mi = C.its.filter(i => (i.opts || {}).mi);
      return m.length || mi.length
        ? r(
            "ok",
            T(
              `Données manquantes décrites ou traitées (${lab([...m, ...mi])})${mi.length ? " ; imputation multiple" : ""}`,
              "Missing data described or handled"
            )
          )
        : F.manquants
          ? r("part", T(`Prévu dans la fiche : ${F.manquants}`, `Planned: ${F.manquants}`))
          : r("miss", T("Données manquantes ni décrites ni traitées (Tableaux › Données manquantes)", "Missing data not described"));
    }
    case "perdus": {
      const s = has("surv");
      return s.length
        ? r(
            "part",
            T(
              `Suivi médian (Kaplan-Meier inversé) dans ${lab(s)} ; perdus de vue et leurs raisons à rédiger`,
              "Median follow-up computed; losses to write"
            )
          )
        : r("man", "");
    }
    case "sens":
      return C.sens.length
        ? r("ok", T(`${C.sens.length} analyse(s) de sensibilité (${lab(C.sens)})`, `${C.sens.length} sensitivity analyses`))
        : r("miss", T("Aucune analyse de sensibilité (bouton « Sensibilité… » d'une analyse)", "No sensitivity analysis yet"));
    case "flux": {
      const f = fig("flow");
      return f.length
        ? r("ok", T(`Diagramme de flux (${lab(f)})`, `Flow diagram (${lab(f)})`))
        : r("miss", T("Pas de diagramme de flux (Figures › Diagramme de flux)", "No flow diagram"));
    }
    case "desc": {
      const d = has("desc");
      const m = [...has("missing"), ...fig("missmap")];
      return d.length
        ? r(
            m.length || d.some(x => (x.opts || {}).missing !== false) ? "ok" : "part",
            T(`Tableau descriptif (${lab(d)})${m.length ? ` ; manquants (${lab(m)})` : ""}`, `Descriptive table (${lab(d)})`)
          )
        : r("miss", T("Pas de tableau descriptif (Tableau 1)", "No descriptive table"));
    }
    case "baseline": {
      const d = has("desc").filter(x => x.group);
      if (!d.length) return r("miss", T("Pas de tableau des caractéristiques à l'inclusion par groupe", "No baseline table by group"));
      const p = d.filter(x => (x.opts || {}).showP !== false);
      return p.length
        ? r(
            "part",
            T(
              `Tableau par groupe (${lab(d)}) avec des p : CONSORT recommande de ne pas tester les différences à l'inclusion (option « p » à décocher)`,
              "Baseline table shows P values: CONSORT advises against"
            )
          )
        : r("ok", T(`Tableau par groupe sans tests (${lab(d)})`, `Baseline table without tests (${lab(d)})`));
    }
    case "issue":
      return C.usesPrinc.length
        ? r("ok", T(`Critère principal analysé (${lab(C.usesPrinc)})`, `Primary outcome analysed (${lab(C.usesPrinc)})`))
        : ((F.princ || {}).vars || []).length
          ? r("miss", T("Variable du critère principal non encore analysée", "Primary outcome not analysed yet"))
          : r(
              "part",
              T(
                "Associer la variable du critère principal dans la fiche pour la retrouver",
                "Link the primary outcome variable in the sheet"
              )
            );
    case "princ": {
      const m = C.models.filter(i => ["logit", "reg", "surv", "ps", "mixed", "winratio"].includes(i.type));
      const def = m.filter(i => (P.definitif || []).includes(i.id));
      return m.length
        ? r(
            def.length ? "ok" : "part",
            T(
              `Estimations avec IC 95 % (${lab(m)})${def.length ? `, dont ${lab(def)} en définitif` : " ; aucune en définitif"}`,
              "Estimates with CIs"
            )
          )
        : C.models.length
          ? r("part", T(`Comparaisons (${lab(C.models)}) ; ajouter une estimation de l'effet avec son IC`, "Add effect estimates with CIs"))
          : r("miss", T("Aucune estimation", "No estimate"));
    }
    case "absrel": {
      const a = [...has("ps"), ...has("contingency"), ...has("logit")];
      return a.length
        ? r(
            "part",
            T(
              `OR/DR disponibles (${lab(a)}) : donner l'effet absolu (différence de risque) et relatif`,
              "Give absolute and relative effects"
            )
          )
        : r("man", "");
    }
    case "autres": {
      const a = [...has("subgroup"), ...C.sens];
      return a.length
        ? r("ok", T(`${lab(a)}`, lab(a)))
        : r("part", T("Ni sous-groupe ni analyse de sensibilité", "No subgroup or sensitivity analysis"));
    }
    case "itt":
      return r(
        "part",
        T(
          `Effectifs analysés indiqués sous chaque tableau ; préciser la population d'analyse (intention de traiter, per protocole)`,
          "State the analysis population"
        )
      );
    case "changements": {
      const sv = ((F.sap || {}).versions || []).length;
      const sp =
        sv > 1
          ? T(
              ` ; plan d'analyse modifié ${sv - 1} fois, motifs tracés (onglet Plan d'analyse)`,
              `; analysis plan amended ${sv - 1} time(s), reasons logged`
            )
          : "";
      return C.changes.length || sv > 1
        ? r(
            "part",
            T(
              `${C.changes.length} modification(s) de la fiche tracée(s) (journal du projet)${sp} : à rapporter avec leurs raisons`,
              `${C.changes.length} change(s) logged${sp}`
            )
          )
        : r(
            "ok",
            T(
              `Aucune modification des critères ou de la méthode depuis l'enregistrement de la fiche (${String(F.date || "").slice(0, 10)})`,
              "No change since registration"
            )
          );
    }
    case "limites": {
      const w = C.its.filter(i => i.kind === "table").length;
      return r(
        "man",
        T(`À rédiger ; aide : contrôles qualité des ${w} analyse(s) (avertissements, EPV, multiplicité)`, "To write; see quality checks")
      );
    }
    case "interp": {
      const PL = typeof sapPlanned === "function" ? sapPlanned() : null;
      const h = PL ? C.its.filter(it => sapItemPlanned(it, PL) === "no").length : 0;
      return r(
        "man",
        PL
          ? T(
              `À rédiger ; ${h} analyse(s) hors du plan d'analyse, à présenter comme exploratoires`,
              `To write; ${h} analysis(es) outside the plan are exploratory`
            )
          : T("À rédiger ; les analyses non prévues dans la fiche sont exploratoires", "To write; unplanned analyses are exploratory")
      );
    }
    case "registre":
      return F.reglementaire
        ? r("part", T(`Cadre réglementaire : ${F.reglementaire} ; numéro d'enregistrement à indiquer`, `Regulatory: ${F.reglementaire}`))
        : r("man", "");
    case "reference":
      return r("man", T("Décrire le test de référence (comité d'adjudication, examen…)", "Describe the reference standard"));
    case "seuil": {
      const ro = has("roc");
      return ro.length
        ? r(
            "part",
            T(`Seuil de Youden calculé (${lab(ro)}) : exploratoire, sauf seuil prédéfini dans la fiche`, "Youden cut-off is exploratory")
          )
        : r("man", "");
    }
    case "roc": {
      const ro = has("roc");
      return ro.length
        ? r("ok", T(`Courbe ROC, AUC (IC de DeLong), Se, Sp, VPP, VPN avec IC (${lab(ro)})`, `ROC analysis (${lab(ro)})`))
        : r("miss", T("Pas d'analyse ROC (Tableaux › Courbe ROC)", "No ROC analysis"));
    }
    case "croise": {
      const c = [...has("roc"), ...has("contingency")];
      return c.length
        ? r("part", T(`Effectifs VP, FP, FN, VN au seuil (${lab(c)}) : présenter le tableau croisé`, "Give the 2×2 table"))
        : r("miss", T("Tableau croisé absent", "No cross-tabulation"));
    }
    case "variab": {
      const c = has("concord");
      return c.length ? r("ok", T(`Concordance entre lecteurs ou méthodes (${lab(c)})`, `Agreement analyses (${lab(c)})`)) : r("man", "");
    }
    case "predicteurs": {
      const p = [...has("predict"), ...has("select")];
      return p.length
        ? r(
            "part",
            T(`Prédicteurs utilisés (${lab(p)}) ; définitions au dictionnaire, à reprendre dans l'article`, "Predictors in the dictionary")
          )
        : r("miss", T("Pas de modèle prédictif", "No prediction model"));
    }
    case "evenements": {
      const p = has("predict");
      return p.length
        ? r("ok", T(`Nombre d'évènements et EPV donnés avec le modèle (${lab(p)})`, "Events and EPV reported"))
        : r("part", T("Indiquer le nombre d'évènements", "Give the number of events"));
    }
    case "modele": {
      const p = has("predict");
      return p.length
        ? r(
            "ok",
            T(
              `Type de modèle, sélection et validation croisée décrits (${lab(p)}) ; rapport TRIPOD du modèle disponible`,
              "Model building and cross-validation described"
            )
          )
        : r("miss", T("Pas de modèle prédictif", "No prediction model"));
    }
    case "perf": {
      const p = has("predict");
      return p.length
        ? r("ok", T(`AUC, Brier et calibration en validation croisée (${lab(p)})`, "AUC, Brier, calibration (cross-validated)"))
        : r("miss", T("Performance non évaluée", "Performance not assessed"));
    }
    case "presentation": {
      const p = has("predict");
      return p.length
        ? r("part", T(`Coefficients du modèle dans ${lab(p)} ; présenter le modèle complet`, "Present the full model"))
        : r("miss", "");
    }
    case "usage": {
      const p = has("predict");
      return p.length
        ? r(
            "part",
            T(
              "Score à points, nomogramme et calculateur de risque disponibles avec le modèle",
              "Points score, nomogram, risk calculator available"
            )
          )
        : r("man", "");
    }
    case "code":
      return r(
        "ok",
        T(
          "Scripts R et Python reproduisant les analyses (Exports) ; classeur complet et journal",
          "R and Python scripts, full workbook and log"
        )
      );
    default:
      return r("man", "");
  }
}
/** Lignes évaluées de la liste active. */
function clRows(g) {
  const st = clState();
  g = g || st.guide;
  const C = clCtx();
  return (CL_ITEMS[g] || []).map(([id, sec, fr, en, rule]) => {
    const [a, ev] = clRule(rule, C, g);
    const u = st.items[g + ":" + id] || {};
    return {
      id,
      sec: TX(
        sec,
        {
          "Titre et résumé": "Title and abstract",
          Méthodes: "Methods",
          Résultats: "Results",
          Autres: "Other information",
          Randomisation: "Randomisation"
        }[sec]
      ),
      txt: T(fr, en),
      rule,
      auto: a,
      ev,
      user: u.st || "",
      note: u.note || "",
      d: u.d || ""
    };
  });
}
const clDone = x => (x.user ? x.user === "fait" : x.auto === "ok");
const clNA = x => x.user === "na";
function clTable(g) {
  const G = CL_GUIDES()[g || clState().guide];
  const S0 = CL_ST(),
    U = CL_USER();
  const rows = clRows(g);
  return {
    title: T(`Liste de contrôle ${G.name}`, `${G.name} checklist`),
    cols: [
      T("Item", "Item"),
      T("Section", "Section"),
      T("Recommandation", "Recommendation"),
      T("Dans le projet", "In the project"),
      T("Statut", "Status"),
      T("Où dans l'article", "Where in the paper")
    ],
    rows: rows.map(x => ({
      c: [
        x.id,
        x.sec,
        x.txt,
        (S0[x.auto] || [""])[0] + (x.ev ? " — " + x.ev : ""),
        x.user ? U[x.user] : clDone(x) ? T("fait (automatique)", "done (automatic)") : T("à faire", "to do"),
        x.note
      ]
    })),
    notes: [
      T(
        `Libellés reformulés et abrégés d'après ${G.ref} ; se référer à la liste officielle (equator-network.org).`,
        `Abridged wording after ${G.ref}; see the official checklist (equator-network.org).`
      )
    ]
  };
}
function renderChecklist() {
  const host = $("#v-checklist");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const st = clState();
  const G = CL_GUIDES();
  const g = G[st.guide] ? st.guide : "strobe";
  const sug = clSuggest();
  const rows = clRows(g);
  const S0 = CL_ST(),
    U = CL_USER();
  const app = rows.filter(x => !clNA(x));
  const done = app.filter(clDone).length;
  const pct = app.length ? Math.round((100 * done) / app.length) : 0;
  const f = CL_UI.filter;
  const shown = rows.filter(
    x => f === "all" || (f === "todo" ? !clDone(x) && !clNA(x) : f === "proj" ? x.auto === "miss" || x.auto === "part" : true)
  );
  host.innerHTML = `<p class="lead">${T("Liste de contrôle de la recommandation de publication adaptée à l'étude, préremplie d'après le projet : fiche, données, analyses, figures, analyses de sensibilité et journal. Indiquez pour chaque item votre statut et l'endroit de l'article ; la liste est enregistrée dans le projet, et peut être jointe au rapport ou exportée pour la soumission.", "Reporting checklist for the study, prefilled from the project; set your status and where each item is in the paper.")}</p>
    <div class="toolbar"><label>${T("Recommandation", "Guideline")}<select id="cl-g">${Object.entries(G)
      .map(
        ([k, v]) =>
          `<option value="${k}" ${k === g ? "selected" : ""}>${esc(v.full)}${k === sug ? T(" — proposée d'après la fiche", " — suggested") : ""}</option>`
      )
      .join("")}</select></label>
      <div class="seg" role="group" aria-label="${T("Filtre", "Filter")}">${[
        ["all", T("Tous", "All")],
        ["todo", T("À faire", "To do")],
        ["proj", T("À compléter dans le projet", "To complete in the project")]
      ]
        .map(([k, l]) => `<button data-clf="${k}" class="${f === k ? "on" : ""}">${l}</button>`)
        .join("")}</div>
      <button class="btn sm" id="cl-csv">${T("Exporter (CSV)", "Export (CSV)")}</button><button class="btn sm" id="cl-docx">Word</button><label class="chk"><input type="checkbox" id="cl-rep" ${st.report !== false ? "checked" : ""}> ${T("Joindre au rapport des résultats", "Append to the results report")}</label></div>
    <div class="kpis"><div class="k"><b>${done} / ${app.length}</b><span>${T("items faits", "items done")} · ${pct} %</span><span class="mbar"><i style="width:${pct}%"></i></span></div><div class="k"><b>${rows.filter(x => x.auto === "miss").length}</b><span>${T("absents du projet", "missing in the project")}</span></div><div class="k"><b>${rows.filter(x => x.auto === "man").length}</b><span>${T("à rédiger dans l'article", "to write in the paper")}</span></div></div>
    <div class="scroll"><table class="data cl-t"><thead><tr><th>${T("Item", "Item")}</th><th>${T("Recommandation", "Recommendation")}</th><th>${T("Dans le projet", "In the project")}</th><th>${T("Statut", "Status")}</th><th>${T("Où dans l'article", "Where in the paper")}</th></tr></thead><tbody>
    ${
      shown
        .map(
          x => `<tr class="${clDone(x) ? "cl-ok" : ""}"><td><b>${esc(x.id)}</b><div class="small muted">${esc(x.sec)}</div></td><td>${esc(x.txt)}</td><td><span class="pill ${S0[x.auto][1]}">${S0[x.auto][0]}</span>${x.ev ? `<div class="small">${esc(x.ev)}</div>` : ""}</td>
      <td><select data-clu="${esc(x.id)}" aria-label="${T("Statut de l'item", "Item status")} ${esc(x.id)}">${Object.entries(U)
        .map(([k, l]) => `<option value="${k}" ${x.user === k ? "selected" : ""}>${l}</option>`)
        .join("")}</select>${x.d ? `<div class="small muted">${esc(String(x.d).slice(0, 10))}</div>` : ""}</td>
      <td><input data-cln="${esc(x.id)}" value="${esc(x.note)}" placeholder="${T("ex. Méthodes, § 2", "e.g. Methods, para 2")}" aria-label="${T("Emplacement dans l'article", "Location in the paper")} ${esc(x.id)}"></td></tr>`
        )
        .join("") || `<tr><td colspan="5" class="muted">${T("Aucun item dans ce filtre.", "No item in this filter.")}</td></tr>`
    }</tbody></table></div>
    <p class="small muted">${T(`Libellés reformulés et abrégés d'après ${G[g].ref}. Pour la soumission, joignez la liste officielle (equator-network.org) ; les preuves « dans le projet » sont des repères, pas une garantie de conformité.`, `Abridged wording after ${G[g].ref}.`)}</p>`;
  $("#cl-g", host).onchange = e => {
    st.guide = e.target.value;
    resLog(T(`Liste de contrôle : ${G[st.guide].name} choisie`, `Checklist: ${G[st.guide].name}`));
    renderChecklist();
  };
  $$("[data-clf]", host).forEach(
    b =>
      (b.onclick = () => {
        CL_UI.filter = b.dataset.clf;
        renderChecklist();
      })
  );
  $$("[data-clu]", host).forEach(
    s =>
      (s.onchange = () => {
        const k = g + ":" + s.dataset.clu;
        const u = (st.items[k] = st.items[k] || {});
        const old = u.st || "";
        u.st = s.value;
        u.d = nowISO();
        if (!u.st && !u.note) delete st.items[k];
        resLog(
          T(
            `Liste ${G[g].name}, item ${s.dataset.clu} : ${old ? U[old] : "automatique"} → ${s.value ? U[s.value] : "automatique"}`,
            `${G[g].name} item ${s.dataset.clu}: ${s.value || "automatic"}`
          )
        );
        renderChecklist();
      })
  );
  $$("[data-cln]", host).forEach(
    i =>
      (i.onchange = () => {
        const k = g + ":" + i.dataset.cln;
        const u = (st.items[k] = st.items[k] || {});
        u.note = i.value.trim();
        u.d = nowISO();
        if (!u.st && !u.note) delete st.items[k];
      })
  );
  $("#cl-rep", host).onchange = e => {
    st.report = e.target.checked;
  };
  $("#cl-csv", host).onclick = () => {
    const R = clTable(g);
    download(
      `liste_${G[g].name}_${slug(projName())}.csv`,
      csvOf(
        R.rows.map(r => Object.fromEntries(R.cols.map((c, j) => [c, r.c[j]]))),
        R.cols
      ),
      "text/csv;charset=utf-8"
    );
  };
  $("#cl-docx", host).onclick = async () => {
    const R = clTable(g);
    download(`liste_${G[g].name}_${slug(projName())}.docx`, await docxBlob(docxTable(R), true));
  };
  labelize(host);
}
const CL_UI = { filter: "all" };
