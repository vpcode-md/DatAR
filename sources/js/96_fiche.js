// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Enregistrement et suivi du projet : fiche (titre, acronyme, objectif, critères de jugement, méthode prévue,
   caractéristiques de l'étude), étapes de suivi, journal du projet, registre des fiches du navigateur, usage rapide,
   repères méthodologiques adaptés au type d'étude et contexte transmis à Claude (onglet IA (LLM) et confidentialité).
   La fiche ne contient aucune donnée de patient ; elle est enregistrée dans le classeur exporté (_ETAT_APP, _PROJET).
   ===================================================================== */
const FICHE_OPTS = () => ({
  nature: [
    ["", "—"],
    ["obs", T("Observationnelle", "Observational")],
    ["rct", T("Interventionnelle randomisée (essai contrôlé)", "Randomised trial")],
    ["nonrand", T("Interventionnelle non randomisée", "Non-randomised interventional")],
    ["diag", T("Évaluation diagnostique ou pronostique", "Diagnostic / prognostic accuracy")],
    ["predictif", T("Développement ou validation d'un modèle prédictif", "Prediction model")],
    ["qualite", T("Évaluation des pratiques, qualité des soins", "Quality of care")],
    ["autre", T("Autre", "Other")]
  ],
  temporalite: [
    ["", "—"],
    ["retro", T("Rétrospective", "Retrospective")],
    ["pro", T("Prospective", "Prospective")],
    ["ambi", T("Ambispective (rétrospective et prospective)", "Ambispective")]
  ],
  design: [
    ["", "—"],
    ["cohorte", T("Cohorte (exposés / non exposés suivis dans le temps)", "Cohort")],
    ["castemoins", T("Cas-témoins", "Case-control")],
    ["castemoins_app", T("Cas-témoins appariés", "Matched case-control")],
    ["transversale", T("Transversale (une mesure à un instant)", "Cross-sectional")],
    ["essai_parallele", T("Essai en groupes parallèles", "Parallel-group trial")],
    ["essai_croise", T("Essai croisé (cross-over)", "Cross-over trial")],
    ["essai_cluster", T("Essai en grappes (randomisation par centre, service)", "Cluster trial")],
    ["avant_apres", T("Avant-après", "Before-after")],
    ["serie", T("Série de cas, étude descriptive", "Case series")],
    ["registre", T("Registre, base médico-administrative (PMSI, SNDS, entrepôt)", "Registry / claims data")],
    ["autre", T("Autre", "Other")]
  ],
  donnees: [
    ["transversales", T("Une mesure par patient (données non longitudinales)", "One measurement per patient")],
    ["longitudinales", T("Mesures répétées dans le temps (longitudinales)", "Repeated measures (longitudinal)")],
    ["survie", T("Délais jusqu'à un évènement (survie, censure)", "Time to event (censoring)")],
    ["appariees", T("Données appariées (avant / après, cas-témoins appariés, deux méthodes chez les mêmes patients)", "Paired data")],
    ["grappes", T("Données groupées (plusieurs centres, services ou praticiens)", "Clustered (centres, wards)")],
    ["comptages", T("Comptages ou taux (nombre d'évènements, durée d'exposition)", "Counts or rates")],
    ["multisources", T("Plusieurs bases à fusionner", "Several sources to merge")]
  ],
  centres: [
    ["", "—"],
    ["mono", T("Monocentrique", "Single centre")],
    ["multi", T("Multicentrique", "Multicentre")]
  ],
  unite: [
    ["", "—"],
    ["patient", T("Patient", "Patient")],
    ["sejour", T("Séjour, hospitalisation", "Stay")],
    ["episode", T("Épisode, prélèvement, lésion (plusieurs par patient)", "Episode / sample / lesion")],
    ["centre", T("Centre, service", "Centre")]
  ],
  population: [
    ["", "—"],
    ["adultes", T("Adultes", "Adults")],
    ["pediatrie", T("Pédiatrie", "Children")],
    ["neonat", T("Néonatologie", "Neonates")],
    ["mixte", T("Adultes et enfants", "Mixed")]
  ],
  hypothese: [
    ["", "—"],
    ["exploratoire", T("Exploratoire (pas d'hypothèse confirmatoire)", "Exploratory")],
    ["superiorite", T("Supériorité", "Superiority")],
    ["non_inferiorite", T("Non-infériorité", "Non-inferiority")],
    ["equivalence", T("Équivalence", "Equivalence")],
    ["descriptive", T("Descriptive (estimation)", "Descriptive")]
  ]
});
const optLab = (k, v) => ((FICHE_OPTS()[k] || []).find(x => x[0] === v) || [, ""])[1];
function ficheVide() {
  return {
    v: 1,
    id: uid("pj"),
    titre: "",
    acronyme: "",
    date: nowISO(),
    porteur: "",
    objectif: "",
    princ: { texte: "", vars: [] },
    second: [],
    methode: "",
    sansMethode: false,
    etude: { nature: "", temporalite: "", design: "", donnees: [], centres: "", unite: "", population: "" },
    hyp: { type: "", marge: "", alpha: "0,05", lateralite: "bilatérale", puissance: "", nPrevu: "" },
    confusion: "",
    sousGroupes: "",
    manquants: "",
    reglementaire: "",
    plus: {},
    rapide: false,
    events: [],
    marks: {}
  };
}
function ficheRapide(name) {
  const f = ficheVide();
  f.rapide = true;
  f.titre = name || T("Usage rapide", "Quick use");
  f.acronyme = "";
  f.events.push({ d: nowISO(), t: T("Usage rapide (projet non enregistré)", "Quick use") });
  return f;
}
const FICHE = () => P.fiche || null;
const isRegistered = () => !!(P.fiche && !P.fiche.rapide && P.fiche.titre);
/** Nom court du projet : acronyme de la fiche enregistrée, sinon nom du projet. Sert aux fichiers exportés, à l'en-tête, aux scripts. */
function projName() {
  return isRegistered() && P.fiche.acronyme ? P.fiche.acronyme : P.name || (P.fiche && P.fiche.titre) || "projet";
}
function projTitleLine() {
  return isRegistered() ? `${P.fiche.acronyme ? P.fiche.acronyme + " — " : ""}${P.fiche.titre}` : P.name;
}
function ficheEvent(t) {
  if (!P.fiche) return;
  P.fiche.events = P.fiche.events || [];
  P.fiche.events.push({ d: nowISO(), t });
  if (P.fiche.events.length > 300) P.fiche.events.splice(0, P.fiche.events.length - 300);
  registreSave();
}
function ficheMark(k, on = true) {
  if (!P.fiche) return;
  P.fiche.marks = P.fiche.marks || {};
  const had = !!P.fiche.marks[k];
  if (on && !had) {
    P.fiche.marks[k] = nowISO();
    const st = ETAPES().find(e => e.k === k);
    if (st) ficheEvent(T("Étape : ", "Step: ") + st.l);
  } else if (!on) delete P.fiche.marks[k];
  registreSave();
}

/* ---------- Variables des critères de jugement et analyses qui les utilisent ---------- */
function specVars(it) {
  const v = new Set();
  if (!it) return v;
  const add = x => {
    if (x)
      String(x)
        .split(",")
        .forEach(s => s && v.add(s.trim()));
  };
  (it.vars || []).forEach(add);
  add(it.group);
  add(it.outcome);
  add(it.time);
  const o = it.opts || {};
  add(o.status);
  add(o.time);
  (o.comps || []).forEach(c => {
    add(c.v);
    add(c.t);
  });
  if (it.an) specVars(it.an).forEach(x => v.add(x));
  return v;
}
function critOf(it) {
  const F = FICHE();
  if (!F || F.rapide) return null;
  if (it && it.kind === "figure" && it.ftype === "flow") return null;
  /* un diagramme de flux reste une figure */ const sv = specVars(it);
  const hit = vs => (vs || []).some(x => sv.has(x));
  if (hit(F.princ.vars)) return { k: "princ", l: T("Critère principal", "Primary endpoint") };
  const i = (F.second || []).findIndex(s => hit(s.vars));
  return i >= 0 ? { k: "sec" + i, l: T(`Critère secondaire ${i + 1}`, `Secondary endpoint ${i + 1}`) } : null;
}
function critBadge(it) {
  const c = critOf(it);
  return c ? `<span class="pill ${c.k === "princ" ? "ok" : "info"}">${esc(c.l)}</span>` : "";
}

/* ---------- Étapes du suivi ---------- */
const ETAPES = () => [
  { k: "fiche", l: T("Projet enregistré (fiche complète)", "Project registered") },
  { k: "plan", l: T("Plan d'analyse statistique figé (daté)", "Statistical analysis plan frozen (dated)") },
  { k: "donnees", l: T("Données ajoutées", "Data added") },
  { k: "qualite", l: T("Qualité des données vérifiée (dictionnaire, standardisation)", "Data quality checked") },
  { k: "princ", l: T("Critère principal analysé", "Primary endpoint analysed") },
  { k: "second", l: T("Critères secondaires analysés", "Secondary endpoints analysed") },
  { k: "definitif", l: T("Résultats définitifs retenus", "Final results selected") },
  { k: "export", l: T("Résultats exportés (Word, scripts, classeur)", "Results exported") }
];
function etapesEtat() {
  const F = FICHE() || {};
  const m = F.marks || {};
  const items = P.items || [];
  const sec = F.second || [];
  const ficheOk = !!(F.titre && F.acronyme && F.objectif && F.princ && F.princ.texte && !F.rapide);
  const secDone = sec.filter(s => (s.vars || []).length && items.some(it => (s.vars || []).some(v => specVars(it).has(v)))).length;
  const auto = {
    fiche: ficheOk,
    plan: !!(F.sap && (F.sap.versions || []).length),
    donnees: !!P.loaded,
    qualite: !!m.std_ok,
    princ: !!(F.princ && (F.princ.vars || []).length && items.some(it => critOf(it) && critOf(it).k === "princ")),
    second: sec.length ? secDone === sec.length : false,
    definitif: (P.definitif || []).length > 0,
    export: !!m.export_auto
  };
  return ETAPES().map(e => {
    const man = !!m["man_" + e.k];
    const done = auto[e.k] || man;
    const part =
      e.k === "second" && sec.length && secDone && secDone < sec.length
        ? `${secDone}/${sec.length}`
        : e.k === "fiche" && !ficheOk && F.titre && !F.rapide
          ? T("à compléter", "incomplete")
          : "";
    return { ...e, done, man, auto: auto[e.k], part, date: m[e.k] || m["man_" + e.k] || "" };
  });
}
function etapesSync() {
  if (!P.fiche || P.fiche.rapide) return;
  etapesEtat().forEach(e => {
    if (e.done && !(P.fiche.marks || {})[e.k]) ficheMark(e.k);
  });
}

/* ---------- Registre des fiches (navigateur) : aucune donnée de patient, seulement les fiches ---------- */
const REG_KEY = "datalab.registre.v1";
function registreLire() {
  try {
    const s = localStorage.getItem(REG_KEY);
    const a = s ? JSON.parse(s) : [];
    return Array.isArray(a) ? a : [];
  } catch (e) {
    return [];
  }
}
function registreSave() {
  if (!isRegistered() || SET.registre === false) return;
  try {
    const a = registreLire().filter(x => x.id !== P.fiche.id);
    const et = etapesEtat();
    a.unshift({
      id: P.fiche.id,
      acronyme: P.fiche.acronyme,
      titre: P.fiche.titre,
      date: P.fiche.date,
      maj: nowISO(),
      faites: et.filter(e => e.done).length,
      total: et.length,
      fichier: (P.fiche.marks || {}).fichier || "",
      fiche: { ...P.fiche, events: (P.fiche.events || []).slice(-60) }
    });
    localStorage.setItem(REG_KEY, JSON.stringify(a.slice(0, 50)));
  } catch (e) {
    /* stockage indisponible : le classeur exporté reste la référence */
  }
}
function registreSuppr(id) {
  try {
    localStorage.setItem(REG_KEY, JSON.stringify(registreLire().filter(x => x.id !== id)));
  } catch (e) {}
}

/* ---------- Repères méthodologiques selon le type d'étude ----------
   Chaque repère : t (texte), kb (fiches liées), scope (analyses concernées ; "*" = toutes). */
function projAdvice() {
  const F = FICHE();
  if (!F || F.rapide) return [];
  const e = F.etude || {};
  const d = new Set(e.donnees || []);
  const A = [];
  const add = (t, kb, scope = ["*"]) => A.push({ t, kb, scope });
  if (e.nature === "rct") {
    add(
      T(
        "Essai randomisé : ne testez pas les différences entre bras à l'inclusion (Tableau 1 sans valeurs de p, recommandation CONSORT) ; un déséquilibre s'apprécie par la différence moyenne standardisée.",
        "RCT: do not test baseline differences (CONSORT)."
      ),
      ["desc", "smd"],
      ["desc", "compare", "contingency"]
    );
    add(
      T(
        "Analyse principale en intention de traiter (tous les patients dans leur bras de randomisation) ; analyse per protocole en complément, surtout en non-infériorité.",
        "Primary analysis by intention to treat."
      ),
      [],
      ["*"]
    );
    add(
      T(
        "Ajustez sur les facteurs de stratification de la randomisation (centre, facteurs pronostiques) si elle était stratifiée.",
        "Adjust for stratification factors."
      ),
      ["logit", "reg_linear", "cox"],
      ["logit", "reg", "surv"]
    );
  }
  if (e.nature === "obs" || e.nature === "nonrand" || e.design === "cohorte" || e.design === "castemoins" || e.design === "registre") {
    add(
      T(
        "Étude non randomisée : les groupes diffèrent souvent par des facteurs de confusion ; ajustez (régression multivariée, score de propension) et parlez d'association plutôt que d'effet causal.",
        "Non-randomised: adjust for confounders; association, not causation."
      ),
      ["logit", "ps_match", "ps_iptw"],
      ["*"]
    );
    if (F.confusion)
      add(
        T(
          `Facteurs de confusion prévus a priori : ${F.confusion}. Incluez-les dans les modèles ajustés.`,
          `Pre-specified confounders: ${F.confusion}.`
        ),
        ["logit", "cox"],
        ["logit", "reg", "surv", "ps", "mixed"]
      );
  }
  if (e.design === "castemoins")
    add(
      T(
        "Cas-témoins : la mesure d'association est l'odds ratio ; les prévalences et risques ne sont pas estimables directement.",
        "Case-control: use odds ratios."
      ),
      ["or", "logit"],
      ["logit", "contingency", "props"]
    );
  if (e.design === "castemoins_app" || d.has("appariees") || e.design === "essai_croise" || e.design === "avant_apres")
    add(
      T(
        "Données appariées : utilisez des tests appariés (t apparié, Wilcoxon signé, McNemar) ou des modèles qui tiennent compte de la paire ; des tests pour groupes indépendants seraient faux.",
        "Paired data: use paired tests."
      ),
      ["paired_t", "wilcoxon", "mcnemar"],
      ["compare", "contingency", "long", "logit"]
    );
  if (d.has("longitudinales"))
    add(
      T(
        "Mesures répétées : les mesures d'un même patient sont corrélées ; utilisez l'onglet « Données longitudinales » ou un modèle mixte / GEE plutôt que des comparaisons indépendantes à chaque temps.",
        "Repeated measures: use mixed models or GEE."
      ),
      ["lmm", "mx_gee", "rm_anova"],
      ["compare", "long", "mixed", "logit", "reg"]
    );
  if (d.has("survie"))
    add(
      T(
        "Délais jusqu'à évènement avec suivi variable : Kaplan-Meier, log-rank et Cox plutôt qu'une régression logistique sur l'évènement à une date fixe (les perdus de vue biaiseraient le résultat).",
        "Time to event: use survival methods."
      ),
      ["km", "logrank", "cox"],
      ["logit", "contingency", "surv", "props"]
    );
  if (d.has("grappes") || e.centres === "multi" || e.design === "essai_cluster")
    add(
      T(
        "Données groupées (plusieurs centres ou services) : les patients d'un même centre se ressemblent ; tenez compte de l'effet centre (ajustement, stratification, modèle mixte ou GEE).",
        "Clustered data: account for centre effect."
      ),
      ["lmm", "mx_gee"],
      ["logit", "reg", "surv", "mixed", "compare"]
    );
  if (d.has("comptages"))
    add(
      T(
        "Comptages ou taux : régression de Poisson (ou binomiale négative si surdispersion), avec la durée d'exposition comme décalage.",
        "Counts: Poisson or negative binomial."
      ),
      ["reg_poisson", "reg_negbin"],
      ["reg", "compare"]
    );
  if (e.unite === "episode" || e.unite === "sejour")
    add(
      T(
        "Plusieurs observations par patient (séjours, épisodes) : elles ne sont pas indépendantes ; analysez au niveau patient ou utilisez un modèle pour données groupées.",
        "Several observations per patient: not independent."
      ),
      ["mx_gee", "lmm"],
      ["*"]
    );
  if (e.temporalite === "retro")
    add(
      T(
        "Étude rétrospective : décrivez précisément les données manquantes (onglet Données manquantes) et les critères de sélection ; les résultats sont générateurs d'hypothèses.",
        "Retrospective: describe missing data and selection."
      ),
      ["little", "mi"],
      ["missing", "impute", "desc", "logit", "reg", "surv"]
    );
  if ((F.second || []).length >= 3)
    add(
      T(
        `${F.second.length} critères secondaires : multipliez les tests avec prudence ; corrigez les p (Holm, Benjamini-Hochberg) ou présentez ces analyses comme exploratoires.`,
        "Several secondary endpoints: adjust or label exploratory."
      ),
      ["padj"],
      ["desc", "compare", "contingency", "subgroup", "*"]
    );
  if (F.hyp && F.hyp.type === "non_inferiorite")
    add(
      T(
        `Non-infériorité${F.hyp.marge ? ` (marge ${F.hyp.marge})` : ""} : concluez si la borne de l'IC de la différence reste du bon côté de la marge ; un p de supériorité ne répond pas à la question. Analyses en intention de traiter et per protocole concordantes attendues.`,
        "Non-inferiority: compare the CI bound to the margin."
      ),
      [],
      ["*"]
    );
  if (F.hyp && F.hyp.type === "equivalence")
    add(
      T(
        `Équivalence${F.hyp.marge ? ` (marges ± ${F.hyp.marge})` : ""} : l'IC à 90 % de la différence doit être entièrement compris entre les marges (deux tests unilatéraux).`,
        "Equivalence: 90% CI within margins."
      ),
      [],
      ["*"]
    );
  if (F.hyp && F.hyp.type === "exploratoire")
    add(
      T(
        "Objectif exploratoire : les p sont descriptifs ; privilégiez les estimations et leurs IC, et signalez le caractère exploratoire.",
        "Exploratory: emphasise estimates and CIs."
      ),
      ["padj"],
      ["*"]
    );
  if (e.nature === "diag" || e.design === "diag")
    add(
      T(
        "Étude diagnostique : sensibilité, spécificité, VPP, VPN et AUC avec IC 95 % par rapport à un critère de référence (recommandations STARD) ; un seuil choisi sur les mêmes données est optimiste.",
        "Diagnostic study: STARD."
      ),
      ["roc", "delong_test"],
      ["roc", "*"]
    );
  if (e.nature === "predictif")
    add(
      T(
        "Modèle prédictif : au moins 10 à 20 évènements par paramètre, validation (croisée, puis externe), calibration et utilité clinique (recommandations TRIPOD).",
        "Prediction model: TRIPOD."
      ),
      ["pred_glm", "pred_dca"],
      ["predict", "select", "logit"]
    );
  if (e.population === "pediatrie" || e.population === "neonat")
    add(
      T(
        "Pédiatrie : beaucoup de mesures dépendent de l'âge ou du poids (exprimez-les en z-scores ou ajustez sur l'âge).",
        "Paediatrics: age-dependent measures."
      ),
      [],
      ["desc", "compare", "logit", "reg"]
    );
  if (F.sousGroupes)
    add(
      T(
        `Sous-groupes prévus a priori : ${F.sousGroupes}. Les autres sous-groupes sont exploratoires ; concluez sur le test d'interaction.`,
        `Pre-specified subgroups: ${F.sousGroupes}.`
      ),
      ["subgroup"],
      ["subgroup"]
    );
  if (F.methode && !F.sansMethode)
    add(
      T(`Méthode prévue a priori : ${F.methode}. Signalez tout écart à ce plan dans l'article.`, `Pre-specified method: ${F.methode}.`),
      [],
      ["*"]
    );
  return A;
}
const GUIDELINE = () => {
  const F = FICHE();
  if (!F) return "";
  const e = F.etude || {};
  return e.nature === "rct"
    ? e.design === "essai_cluster"
      ? "CONSORT (extension essais en grappes)"
      : e.design === "essai_croise"
        ? "CONSORT (extension essais croisés)"
        : "CONSORT"
    : e.nature === "diag"
      ? "STARD"
      : e.nature === "predictif"
        ? "TRIPOD+AI"
        : e.design === "registre"
          ? "RECORD"
          : e.nature === "obs" || ["cohorte", "castemoins", "castemoins_app", "transversale"].includes(e.design)
            ? "STROBE"
            : e.nature === "qualite"
              ? "SQUIRE"
              : "";
};

/* ---------- Texte « Méthodes » : présentation de l'étude ---------- */
function ficheMethodsText() {
  const F = FICHE();
  if (!F || F.rapide || !F.titre) return "";
  const e = F.etude || {};
  const parts = [];
  const nat = {
    obs: T("observationnelle", "observational"),
    rct: T("interventionnelle randomisée", "randomised interventional"),
    nonrand: T("interventionnelle non randomisée", "non-randomised interventional"),
    diag: T("d'évaluation diagnostique ou pronostique", "diagnostic or prognostic"),
    predictif: T("de développement d'un modèle prédictif", "prediction model"),
    qualite: T("d'évaluation des pratiques", "quality-of-care")
  }[e.nature];
  const tem = { retro: T("rétrospective", "retrospective"), pro: T("prospective", "prospective"), ambi: T("ambispective", "ambispective") }[
    e.temporalite
  ];
  const ctr = { mono: T("monocentrique", "single-centre"), multi: T("multicentrique", "multicentre") }[e.centres];
  const des = e.design && e.design !== "autre" ? lcL(optLab("design", e.design).replace(/ \(.*\)$/, "")) : "";
  const desc = [nat, tem, ctr].filter(Boolean).join(T(" ", " "));
  if (desc || des) {
    const d2 = `${desc}${des ? ` (${des})` : ""}`;
    parts.push(
      F.acronyme
        ? T(`L'étude ${F.acronyme} est une étude ${d2}.`, `${F.acronyme} was a ${d2} study.`)
        : T(`Il s'agit d'une étude ${d2}.`, `This was a ${d2} study.`)
    );
  }
  if (F.objectif)
    parts.push(T(`Objectif principal : ${F.objectif.replace(/\.$/, "")}.`, `Primary objective: ${F.objectif.replace(/\.$/, "")}.`));
  if (F.princ && F.princ.texte)
    parts.push(
      T(
        `Le critère de jugement principal était : ${F.princ.texte.replace(/\.$/, "")}.`,
        `The primary endpoint was: ${F.princ.texte.replace(/\.$/, "")}.`
      )
    );
  if ((F.second || []).length)
    parts.push(
      T(
        `Les critères secondaires étaient : ${F.second
          .map(s => s.texte.replace(/\.$/, ""))
          .filter(Boolean)
          .join(" ; ")}.`,
        `Secondary endpoints: ${F.second.map(s => s.texte).join("; ")}.`
      )
    );
  if (F.hyp && ["superiorite", "non_inferiorite", "equivalence"].includes(F.hyp.type))
    parts.push(
      T(
        `Hypothèse de ${lcL(optLab("hypothese", F.hyp.type))}${F.hyp.marge ? ` (marge ${F.hyp.marge})` : ""}, risque α ${F.hyp.alpha || "0,05"} en formulation ${F.hyp.lateralite || "bilatérale"}${F.hyp.puissance ? `, puissance ${F.hyp.puissance}` : ""}${F.hyp.nPrevu ? `, effectif prévu ${F.hyp.nPrevu}` : ""}.`,
        "Hypothesis stated a priori."
      )
    );
  /* la méthode prévue à la fiche n'est plus recopiée dans les Méthodes de l'article : elle figure dans l'encadré « Méthode prévue au protocole » avec les écarts détectés */
  const g = GUIDELINE();
  if (g) parts.push(T(`Le manuscrit suit les recommandations ${g}.`, `Reporting follows ${g}.`));
  return parts.join(" ");
}

/** Écarts détectables entre la méthode prévue (fiche) et les analyses réalisées. */
function protocolDeviations(items, tags) {
  const F = FICHE();
  if (!F || F.rapide) return [];
  const txt = [F.methode, F.manquants, F.confusion, (F.plus || {}).sensib].filter(Boolean).join(" ");
  if (!txt.trim()) return [];
  const out = [];
  tags = tags || new Set(items.flatMap(it => itemTags(it)));
  if (/imput|MICE/i.test(txt) && !tags.has("mi") && !tags.has("impute") && !items.some(it => (it.opts || {}).mi))
    out.push(
      T(
        "Imputation multiple prévue, non réalisée : les analyses portent sur les cas complets.",
        "Multiple imputation planned but not performed: complete-case analyses."
      )
    );
  const m = txt.match(/(?:DMS|SMD|diff[ée]rence\s+(?:moyenne\s+)?standardis[ée]e)[^\d<≤]{0,20}[<≤]\s*([\d]+[.,]?\d*)/i);
  if (m && Math.abs(num(m[1]) - 0.1) > 1e-9 && items.some(it => it.type === "ps"))
    out.push(
      T(
        `Seuil d'équilibre prévu : DMS < ${m[1]} ; seuil appliqué par DatAR : 0,1.`,
        `Planned balance threshold SMD < ${m[1]}; applied: 0.1.`
      )
    );
  const sw = (txt.match(/\b(Python(?:\s*[\d.]+)?|SAS|Stata|SPSS|R(?=\s*(?:\d|version|\(|,|;|\.|$)))\b/) || [])[1];
  if (sw)
    out.push(
      T(
        `Logiciel prévu : ${sw} ; analyses réalisées avec DatAR ${DATALAB_VERSION} (scripts R et Python exportables pour vérification).`,
        `Planned software: ${sw}; analyses run in DatAR ${DATALAB_VERSION}.`
      )
    );
  const ps = items.filter(it => it.type === "ps");
  const trP = /tronc|truncat/i.test(txt),
    trD = ps.some(it => isFinite(num((it.opts || {}).trunc)) && num((it.opts || {}).trunc) > 0);
  if (ps.length && trP && !trD) out.push(T("Troncature des poids prévue, non appliquée.", "Weight truncation planned, not applied."));
  if (ps.length && !trP && trD)
    out.push(T("Troncature des poids appliquée sans être prévue au protocole.", "Weight truncation applied though not planned."));
  if (/propension|propensity|IPTW|apparie/i.test(txt) && !ps.length)
    out.push(T("Score de propension prévu, non réalisé.", "Propensity score planned, not performed."));
  return out;
}
/** Encadré « Méthode prévue au protocole » (écran Résultats définitifs) : non exporté par défaut. */
function protocolBoxHTML(items) {
  const F = FICHE();
  if (!F || F.rapide || !F.methode || F.sansMethode) return "";
  const dv = protocolDeviations(items);
  return `<details class="checks proto-box" ${dv.length ? "open" : ""}><summary><b>${T("Méthode prévue au protocole", "Method planned in the protocol")}</b>${dv.length ? ` <span class="pill warn">${T(`${dv.length} écart(s) détecté(s)`, `${dv.length} deviation(s)`)}</span>` : ""}</summary><p>${esc(F.methode)}</p>
    ${dv.length ? `<p><b>${T("Écarts au protocole détectés", "Detected protocol deviations")}</b></p><ul>${dv.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted small">${T("Aucun écart détectable automatiquement.", "No automatically detectable deviation.")}</p>`}
    <p class="muted small">${T("Ce texte n'est pas recopié dans les Méthodes générées, qui décrivent l'analyse réalisée. Décrivez les écarts justifiés dans le manuscrit (« Écarts au protocole »).", "Not copied into the generated Methods, which describe what was done.")}</p></details>`;
}
/* ---------- Contexte transmis à Claude (aucune donnée de patient) ---------- */
function projectContextMD(o = {}) {
  const F = FICHE();
  if (!F || F.rapide) return "";
  const e = F.etude || {};
  const L = [];
  const li = (k, v) => {
    if (v && String(v).trim()) L.push(`- **${k}** : ${String(v).trim()}`);
  };
  L.push(`## ${T("Contexte de l'étude", "Study context")}`);
  if (o.titre !== false) li(T("Titre", "Title"), F.titre);
  li(T("Acronyme", "Acronym"), F.acronyme);
  li(
    T("Type d'étude", "Study type"),
    [optLab("nature", e.nature), optLab("temporalite", e.temporalite), optLab("design", e.design), optLab("centres", e.centres)]
      .filter(x => x && x !== "—")
      .join(" ; ")
  );
  li(T("Données", "Data"), (e.donnees || []).map(x => optLab("donnees", x)).join(" ; "));
  li(T("Unité d'analyse", "Unit of analysis"), optLab("unite", e.unite));
  li(T("Population", "Population"), optLab("population", e.population));
  const mv = vs => (vs || []).map(v => (o.mapVar ? o.mapVar(v) : v)).join(", ");
  li(T("Objectif principal", "Primary objective"), F.objectif);
  li(
    T("Critère de jugement principal", "Primary endpoint"),
    F.princ && F.princ.texte + ((F.princ.vars || []).length ? ` (${T("variable", "variable")} ${mv(F.princ.vars)})` : "")
  );
  (F.second || []).forEach((s, i) =>
    li(T(`Critère secondaire ${i + 1}`, `Secondary endpoint ${i + 1}`), s.texte + ((s.vars || []).length ? ` (${mv(s.vars)})` : ""))
  );
  if (F.hyp && F.hyp.type)
    li(
      T("Hypothèse", "Hypothesis"),
      `${optLab("hypothese", F.hyp.type)}${F.hyp.marge ? ` ; ${T("marge", "margin")} ${F.hyp.marge}` : ""} ; α ${F.hyp.alpha || "0,05"} ${F.hyp.lateralite || ""}${F.hyp.puissance ? ` ; ${T("puissance", "power")} ${F.hyp.puissance}` : ""}${F.hyp.nPrevu ? ` ; ${T("effectif prévu", "planned n")} ${F.hyp.nPrevu}` : ""}`
    );
  li(T("Méthode statistique prévue a priori", "Pre-specified analysis"), F.sansMethode ? T("aucune définie a priori", "none") : F.methode);
  const X = F.plus || {};
  li(T("Exposition ou intervention", "Exposure or intervention"), X.expo);
  li(T("Comparateur", "Comparator"), X.comp);
  li(T("Critères d'inclusion", "Inclusion criteria"), X.incl);
  li(T("Critères de non-inclusion", "Exclusion criteria"), X.noninc);
  li(T("Délai d'évaluation du critère principal", "Primary endpoint time point"), X.delai);
  li(T("Différence cliniquement pertinente", "Minimal clinically important difference"), X.dmcp);
  li(T("Population d'analyse", "Analysis population"), X.popana);
  li(T("Analyses de sensibilité prévues", "Planned sensitivity analyses"), X.sensib);
  li(T("Facteurs de confusion prévus", "Pre-specified confounders"), F.confusion);
  li(T("Sous-groupes prévus", "Pre-specified subgroups"), F.sousGroupes);
  li(T("Gestion prévue des données manquantes", "Missing data plan"), F.manquants);
  const g = GUIDELINE();
  if (g) li(T("Recommandations de rédaction", "Reporting guideline"), g);
  const adv = projAdvice();
  if (adv.length && o.reperes !== false) {
    L.push("", `### ${T("Repères méthodologiques à respecter", "Methodological points")}`);
    adv.forEach(a => L.push("- " + a.t));
  }
  return L.join("\n");
}

/* ---------- Formulaire de la fiche ---------- */
function varOptions() {
  if (!P.loaded) return [];
  try {
    const d = getData(P.cible);
    return (d.vars || []).map(v => v.id);
  } catch (e) {
    return P.cible && P.tables[P.cible] ? P.tables[P.cible].cols : [];
  }
}
async function ficheDialog(opts = {}) {
  const F0 = JSON.parse(
    JSON.stringify(
      P.fiche && !P.fiche.rapide ? P.fiche : { ...ficheVide(), titre: P.fiche && P.fiche.rapide && P.loaded ? P.name || "" : "" }
    )
  );
  const O = FICHE_OPTS();
  const vo = varOptions();
  const selO = (id, k, v) =>
    `<select id="${id}">${O[k].map(([a, b]) => `<option value="${a}" ${a === v ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`;
  const varSel = (cls, cur) =>
    vo.length
      ? `<select class="${cls}" aria-label="${T("Variable correspondante", "Matching variable")}"><option value="">${T("(variable correspondante, facultatif)", "(matching variable, optional)")}</option>${vo.map(c => `<option ${(cur || [])[0] === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>`
      : "";
  const secRow = (s = { texte: "", vars: [] }) =>
    `<div class="fi-sec"><input class="fi-st" value="${esc(s.texte)}" placeholder="${T("ex. mortalité à J90, durée de séjour…", "e.g. 90-day mortality")}" aria-label="${T("Critère secondaire", "Secondary endpoint")}">${varSel("fi-sv", s.vars)}<button type="button" class="btn xs fi-sx" aria-label="${T("Retirer ce critère", "Remove")}">×</button></div>`;
  const ficheHTML = () => `<div class="fiche-f">
   <p class="muted">${T("Champs marqués * (titre, acronyme, porteur, objectif) : nécessaires pour enregistrer le projet ; tous les autres sont facultatifs. La date d'enregistrement est ajoutée automatiquement. La fiche ne contient aucune donnée de patient ; elle sert au suivi, aux textes générés et au contexte des requêtes au LLM.", "Fields marked * are required.")}</p>
   <fieldset><legend>${T("Identification", "Identification")}</legend>
    <label>${T("Titre du projet *", "Project title *")}<input id="fi-titre" value="${esc(F0.titre)}" required></label>
    <div class="row2"><label>${T("Acronyme * (utilisé dans l'application, les fichiers et les résultats)", "Acronym *")}<input id="fi-acro" value="${esc(F0.acronyme)}" maxlength="24" style="width:180px"></label>
    <label>${T("Porteur du projet *", "Principal investigator *")}<input id="fi-port" value="${esc(F0.porteur || "")}"></label></div>
    <p class="muted small">${T("Enregistré le ", "Registered on ")}${esc((F0.date || nowISO()).slice(0, 16).replace("T", " "))}</p></fieldset>
   <fieldset><legend>${T("Question de recherche", "Research question")}</legend>
    <label>${T("Objectif principal *", "Primary objective *")}<textarea id="fi-obj" rows="2" placeholder="${T("ex. comparer la mortalité à J28 entre…", "e.g. compare 28-day mortality between…")}">${esc(F0.objectif)}</textarea></label>
    <label>${T("Critère de jugement principal", "Primary endpoint")}<input id="fi-pt" value="${esc(F0.princ.texte)}" placeholder="${T("ex. décès à J28", "e.g. 28-day death")}"></label>${varSel("fi-pv", F0.princ.vars)}
    <label>${T("Critères de jugement secondaires", "Secondary endpoints")}</label><div id="fi-secs">${(F0.second || []).map(secRow).join("")}</div><button type="button" class="btn xs" id="fi-sadd">+ ${T("Ajouter un critère secondaire", "Add a secondary endpoint")}</button>
    <label>${T("Méthode statistique définie a priori (protocole, plan d'analyse)", "Pre-specified statistical method")}<textarea id="fi-meth" rows="2" placeholder="${T("ex. régression logistique ajustée sur l'âge, le SOFA et le centre ; analyse en intention de traiter", "e.g. logistic regression adjusted for…")}">${esc(F0.methode)}</textarea></label>
    <label class="chk"><input type="checkbox" id="fi-sm" ${F0.sansMethode ? "checked" : ""}> ${T("Pas de méthode définie a priori", "No pre-specified method")}</label></fieldset>
   <fieldset><legend>${T("Caractéristiques de l'étude (adaptent les conseils de test)", "Study characteristics")}</legend>
    <div class="row2"><label>${T("Nature", "Nature")}${selO("fi-nat", "nature", F0.etude.nature)}</label><label>${T("Temporalité", "Timing")}${selO("fi-tem", "temporalite", F0.etude.temporalite)}</label></div>
    <div class="row2"><label>${T("Schéma d'étude", "Design")}${selO("fi-des", "design", F0.etude.design)}</label><label>${T("Centres", "Centres")}${selO("fi-ctr", "centres", F0.etude.centres)}</label></div>
    <div class="row2"><label>${T("Unité d'analyse", "Unit of analysis")}${selO("fi-uni", "unite", F0.etude.unite)}</label><label>${T("Population", "Population")}${selO("fi-pop", "population", F0.etude.population)}</label></div>
    <div class="fi-dn"><span>${T("Type de données analysées", "Type of data")}</span>${O.donnees.map(([v, l]) => `<label class="chk"><input type="checkbox" class="fi-d" value="${v}" ${(F0.etude.donnees || []).includes(v) ? "checked" : ""}> ${esc(l)}</label>`).join("")}</div></fieldset>
   <details ${F0.hyp.type || F0.confusion || F0.sousGroupes || F0.manquants || F0.reglementaire ? "open" : ""}><summary><b>${T("Éléments complémentaires (facultatifs) : hypothèse, ajustement, sous-groupes, données manquantes, cadre réglementaire", "Optional: hypothesis, adjustment, subgroups, missing data, regulatory")}</b></summary>
    <div class="row2"><label>${T("Hypothèse", "Hypothesis")}${selO("fi-hyp", "hypothese", F0.hyp.type)}</label><label>${T("Marge (non-infériorité, équivalence)", "Margin")}<input id="fi-marge" value="${esc(F0.hyp.marge)}" style="width:100%;min-width:220px" placeholder="${T("ex. 5 points de pourcentage", "e.g. 5 percentage points")}"></label></div>
    <div class="row2"><label>${T("Risque α", "Alpha")}<input id="fi-alpha" value="${esc(F0.hyp.alpha)}" style="width:80px"></label><label>${T("Formulation", "Sidedness")}<select id="fi-lat">${["bilatérale", "unilatérale"].map(v => `<option ${v === F0.hyp.lateralite ? "selected" : ""}>${v}</option>`).join("")}</select></label>
     <label>${T("Puissance", "Power")}<input id="fi-pui" value="${esc(F0.hyp.puissance)}" placeholder="80 %" style="width:100%;min-width:140px"></label><label>${T("Effectif prévu", "Planned n")}<input id="fi-n" value="${esc(F0.hyp.nPrevu)}" style="width:100%;min-width:180px" placeholder="${T("ex. 600 (300 par groupe)", "e.g. 600")}"></label></div>
    <label>${T("Facteurs de confusion ou d'ajustement prévus", "Pre-specified confounders")}<input id="fi-conf" value="${esc(F0.confusion)}" placeholder="${T("ex. âge, sexe, SOFA, centre", "e.g. age, sex, centre")}"></label>
    <label>${T("Sous-groupes prévus a priori", "Pre-specified subgroups")}<input id="fi-sg" value="${esc(F0.sousGroupes)}"></label>
    <label>${T("Gestion prévue des données manquantes", "Missing data plan")}<input id="fi-man" value="${esc(F0.manquants)}" placeholder="${T("ex. imputation multiple si > 5 %", "e.g. multiple imputation if > 5%")}"></label>
    <label>${T("Cadre réglementaire (MR-004, CPP, n° d'enregistrement…)", "Regulatory framework")}<input id="fi-reg" value="${esc(F0.reglementaire)}"></label></details>
   <details ${Object.values(F0.plus || {}).some(Boolean) ? "open" : ""}><summary><b>${T("Précisions pour l'analyse et la rédaction (facultatives) : exposition, comparateur, critères d'inclusion, délai, différence pertinente, population, sensibilité, revue, abréviations", "Optional: exposure, comparator, eligibility, time point, MCID, population, sensitivity, journal, abbreviations")}</b></summary><label>${T("Exposition ou intervention étudiée", "Exposure or intervention")}<input id="fi-x-expo" value="${esc((F0.plus || {}).expo || "")}" placeholder="${T("ex. stratégie de remplissage restrictive", "")}"></label><label>${T("Comparateur", "Comparator")}<input id="fi-x-comp" value="${esc((F0.plus || {}).comp || "")}" placeholder="${T("ex. stratégie libérale", "")}"></label><label>${T("Critères d'inclusion", "Inclusion criteria")}<input id="fi-x-incl" value="${esc((F0.plus || {}).incl || "")}" placeholder="${T("ex. adultes admis en réanimation pour sepsis", "")}"></label><label>${T("Critères de non-inclusion", "Exclusion criteria")}<input id="fi-x-noninc" value="${esc((F0.plus || {}).noninc || "")}" placeholder="${T("ex. limitation thérapeutique à l'admission", "")}"></label><label>${T("Délai d'évaluation du critère principal", "Time point of the primary endpoint")}<input id="fi-x-delai" value="${esc((F0.plus || {}).delai || "")}" placeholder="${T("ex. J28", "")}"></label><label>${T("Différence cliniquement pertinente", "Minimal clinically important difference")}<input id="fi-x-dmcp" value="${esc((F0.plus || {}).dmcp || "")}" placeholder="${T("ex. 10 points de mortalité", "")}"></label><label>${T("Population d'analyse", "Analysis population")}<input id="fi-x-popana" value="${esc((F0.plus || {}).popana || "")}" placeholder="${T("ex. intention de traiter ; per protocole", "")}"></label><label>${T("Analyses de sensibilité prévues", "Planned sensitivity analyses")}<input id="fi-x-sensib" value="${esc((F0.plus || {}).sensib || "")}" placeholder="${T("ex. cas complets, imputation multiple, exclusion des transferts", "")}"></label><label>${T("Revue visée", "Target journal")}<input id="fi-x-revue" value="${esc((F0.plus || {}).revue || "")}" placeholder="${T("ex. Critical Care", "")}"></label><label>${T("Abréviations utilisées", "Abbreviations")}<input id="fi-x-abrev" value="${esc((F0.plus || {}).abrev || "")}" placeholder="${T("ex. SOFA : Sequential Organ Failure Assessment ; IGS : indice de gravité simplifié", "")}"></label></details></div>`;
  let html = ficheHTML();
  const read = ov => {
    const F = JSON.parse(JSON.stringify(F0));
    const v = id => ($("#" + id, ov) || {}).value || "";
    Object.assign(F, {
      titre: v("fi-titre").trim(),
      acronyme: v("fi-acro").trim(),
      porteur: v("fi-port").trim(),
      objectif: v("fi-obj").trim(),
      methode: v("fi-meth").trim(),
      sansMethode: $("#fi-sm", ov).checked,
      confusion: v("fi-conf").trim(),
      sousGroupes: v("fi-sg").trim(),
      manquants: v("fi-man").trim(),
      reglementaire: v("fi-reg").trim(),
      rapide: false
    });
    F.princ = {
      texte: v("fi-pt").trim(),
      vars: $(".fi-pv", ov) && $(".fi-pv", ov).value ? [$(".fi-pv", ov).value] : vo.length ? [] : F0.princ.vars || []
    };
    F.second = $$(".fi-sec", ov)
      .map((r, i) => ({
        texte: $(".fi-st", r).value.trim(),
        vars: $(".fi-sv", r) && $(".fi-sv", r).value ? [$(".fi-sv", r).value] : vo.length ? [] : (F0.second[i] || {}).vars || []
      }))
      .filter(s => s.texte);
    F.etude = {
      nature: v("fi-nat"),
      temporalite: v("fi-tem"),
      design: v("fi-des"),
      centres: v("fi-ctr"),
      unite: v("fi-uni"),
      population: v("fi-pop"),
      donnees: $$(".fi-d", ov)
        .filter(c => c.checked)
        .map(c => c.value)
    };
    F.plus = Object.fromEntries(
      ["expo", "comp", "incl", "noninc", "delai", "dmcp", "popana", "sensib", "revue", "abrev"]
        .map(k => [k, v("fi-x-" + k).trim()])
        .filter(([, x]) => x)
    );
    F.hyp = {
      type: v("fi-hyp"),
      marge: v("fi-marge").trim(),
      alpha: v("fi-alpha").trim() || "0,05",
      lateralite: v("fi-lat"),
      puissance: v("fi-pui").trim(),
      nPrevu: v("fi-n").trim()
    };
    return F;
  };
  let res = null;
  const DRAFT = "datar.brouillon.fiche";
  const isReg = !(P.fiche && !P.fiche.rapide);
  /* brouillon automatique de la fiche « Enregistrer un projet » : proposé à la réouverture (la fiche ne contient aucune donnée de patient) */
  if (isReg && !opts.title) {
    let dr = null;
    try {
      dr = JSON.parse(localStorage.getItem(DRAFT) || "null");
    } catch (e) {
      dr = null;
    }
    if (dr && dr.F && (dr.F.titre || dr.F.objectif || dr.F.acronyme)) {
      const go = await modal(
        T("Brouillon de fiche", "Sheet draft"),
        `<p>${T(
          `Une fiche commencée le ${esc(
            String(dr.at || "")
              .slice(0, 16)
              .replace("T", " à ")
          )} n'a pas été enregistrée${dr.F.titre ? ` (« ${esc(dr.F.titre)} »)` : ""}. Voulez-vous la reprendre ?`,
          "An unsaved sheet draft exists. Resume it?"
        )}</p>`,
        [
          { label: T("Repartir de zéro", "Start over"), value: "new" },
          { label: T("Reprendre le brouillon", "Resume draft"), value: "draft", primary: true }
        ],
        { noConfirm: true }
      );
      if (go === "draft") {
        Object.assign(F0, dr.F);
        html = ficheHTML();
      } else if (go === "new") {
        try {
          localStorage.removeItem(DRAFT);
        } catch (e) {
          /* rien */
        }
      }
    }
  }
  while (true) {
    res = await modal(
      opts.title || (P.fiche && !P.fiche.rapide ? T("Fiche du projet", "Project sheet") : T("Enregistrer un projet", "Register a project")),
      html,
      [
        { label: T("Annuler", "Cancel"), value: null },
        { label: T("Enregistrer", "Save"), primary: true, value: ov => read(ov) }
      ],
      {
        wide: true,
        onOpen: ov => {
          $("#fi-sadd", ov).onclick = () => {
            $("#fi-secs", ov).insertAdjacentHTML("beforeend", secRow());
            bindX(ov);
            $$(".fi-st", ov).slice(-1)[0].focus();
          };
          const bindX = o2 => $$(".fi-sx", o2).forEach(b => (b.onclick = () => b.closest(".fi-sec").remove()));
          bindX(ov);
          const ac = $("#fi-acro", ov),
            ti = $("#fi-titre", ov);
          if (ac.value && ac.value === acroGuess(ti.value))
            ac.dataset.auto = ac.value; /* acronyme proposé (et non saisi) : suit le titre ; un acronyme saisi n'est jamais remplacé */
          ti.addEventListener("change", () => {
            if (!ac.value.trim() || ac.value === ac.dataset.auto) {
              ac.value = acroGuess(ti.value);
              ac.dataset.auto = ac.value;
            }
          });
          if (isReg) {
            let tm = null;
            ov.addEventListener("input", () => {
              clearTimeout(tm);
              tm = setTimeout(() => {
                try {
                  localStorage.setItem(DRAFT, JSON.stringify({ at: nowISO(), F: read(ov) }));
                } catch (e) {
                  /* rien */
                }
              }, 400);
            });
          }
        }
      }
    );
    if (!res) return null;
    const miss = [
      !res.titre && T("titre", "title"),
      !res.acronyme && T("acronyme", "acronym"),
      !res.porteur && T("porteur du projet", "principal investigator"),
      !res.objectif && T("objectif principal", "objective")
    ].filter(Boolean);
    if (!miss.length) break;
    const go = await modal(
      T("Fiche incomplète", "Incomplete sheet"),
      `<p>${T("À compléter : ", "Missing: ")}<b>${esc(miss.join(", "))}</b>.</p><p class="muted">${T("Vous pouvez enregistrer quand même et compléter plus tard (l'étape « Projet enregistré » restera à compléter).", "You can save anyway.")}</p>`,
      [
        { label: T("Compléter", "Complete"), value: "back", primary: true },
        { label: T("Enregistrer quand même", "Save anyway"), value: "save" }
      ]
    );
    if (go === "save") {
      if (!res.titre) res.titre = res.acronyme || T("Projet sans titre", "Untitled project");
      break;
    }
    Object.assign(F0, res);
    html = ficheHTML();
  }
  if (isReg)
    try {
      localStorage.removeItem(DRAFT);
    } catch (e) {
      /* rien */
    }
  const isNew = !P.fiche || P.fiche.rapide || P.fiche.id !== res.id;
  const wasRapide = P.fiche && P.fiche.rapide;
  const prev = P.fiche && !isNew ? JSON.parse(JSON.stringify(P.fiche)) : null;
  res.events = (P.fiche && P.fiche.events) || res.events || [];
  P.fiche = res;
  ficheEvent(
    isNew
      ? wasRapide
        ? T("Projet enregistré (à partir d'un usage rapide)", "Project registered from quick use")
        : T("Projet enregistré", "Project registered")
      : T("Fiche modifiée", "Sheet edited")
  );
  if (prev) ficheChanges(prev, res).forEach(t => ficheEvent(t));
  if (!P.name || wasRapide) P.name = res.acronyme || res.titre;
  etapesSync();
  registreSave();
  updateNav();
  return res;
}
/** Changements des éléments prévus a priori (critères, méthode, objectif) : datés dans le journal du projet, ancien → nouveau, pour pouvoir les déclarer. */
function ficheChanges(a, b) {
  const sh = x => {
    x = String(x || "").trim();
    return x ? (x.length > 90 ? x.slice(0, 88) + "…" : x) : T("(vide)", "(empty)");
  };
  const sec = f =>
    (f.second || [])
      .map(x => x.texte)
      .filter(Boolean)
      .join(" ; ");
  const out = [];
  const cmp = (lab, x, y) => {
    if (String(x || "").trim() !== String(y || "").trim()) out.push(`${lab} ${T("modifié", "changed")} : « ${sh(x)} » → « ${sh(y)} »`);
  };
  cmp(T("Critère de jugement principal", "Primary endpoint"), (a.princ || {}).texte, (b.princ || {}).texte);
  cmp(
    T("Variable du critère principal", "Primary endpoint variable"),
    ((a.princ || {}).vars || []).join(", "),
    ((b.princ || {}).vars || []).join(", ")
  );
  cmp(T("Critères secondaires", "Secondary endpoints"), sec(a), sec(b));
  cmp(T("Méthode statistique prévue", "Planned statistical method"), a.methode, b.methode);
  cmp(T("Objectif", "Objective"), a.objectif, b.objectif);
  return out;
}
/** Acronyme proposé d'après le titre : un mot déjà en capitales (« ALPINE : … ») est repris tel quel ; sinon, les capitales en tête de chaque mot (« MULticentrique » → MUL), à défaut leur initiale. */
function acroGuess(t) {
  const raw = String(t || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const w0 = raw.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const caps = w0.find(x => x.length >= 3 && x.length <= 12 && /^[A-Z][A-Z0-9-]+$/.test(x) && /[A-Z].*[A-Z]/.test(x));
  if (caps) return caps;
  const w = w0.filter(
    x => (x.length > 2 || /^[A-Z]{2}/.test(x)) && !/^(les|des|une|dans|pour|chez|avec|sur|par|aux|the|and|for|with)$/i.test(x)
  );
  return w
    .slice(0, 6)
    .map(x => {
      const m = x.match(/^[A-Z]{2,}(?=[a-z]|$)/);
      return m ? m[0] : x[0].toUpperCase();
    })
    .join("")
    .slice(0, 12);
}

/* ---------- Cartes de la page Projet ---------- */
function ficheCardHTML() {
  const F = FICHE();
  if (!F)
    return `<div class="card fiche-card" id="fiche-card"><h3>${T("1. Enregistrer le projet", "1. Register the project")}</h3><p>${T("Titre, acronyme, objectif, critères de jugement, méthode prévue et type d'étude : l'application s'en sert pour suivre l'avancement, adapter les conseils de choix des tests, rédiger les méthodes et contextualiser les requêtes au LLM.", "Title, acronym, objectives, endpoints, method and study type drive tracking, test advice and generated texts.")}</p>
    <div class="row2"><button class="btn pri" id="fi-new">${T("Enregistrer un nouveau projet…", "Register a new project…")}</button><span class="muted small">${T("Besoin ponctuel (calcul d'effectif, contrôle d'une base, saisie) ? Ajoutez directement les données ci-dessous : un projet « rapide » est ouvert, que vous pourrez enregistrer ensuite.", "Quick need? Add data directly below: a quick project opens.")}</span></div></div>`;
  if (F.rapide)
    return `<div class="card warnd fiche-card" id="fiche-card"><h3>${T("Usage rapide — projet non enregistré", "Quick use — not registered")}</h3><p>${T("Les fonctions sont toutes disponibles. Enregistrez le projet pour suivre ses étapes, adapter les conseils au type d'étude et contextualiser les textes et les requêtes au LLM.", "Register to enable tracking and tailored advice.")}</p><button class="btn pri sm" id="fi-new">${T("Enregistrer ce projet…", "Register this project…")}</button></div>`;
  const e = F.etude || {};
  const et = etapesEtat();
  const nd = et.filter(x => x.done).length;
  const adv = projAdvice();
  const g = GUIDELINE();
  return `<div class="card fiche-card" id="fiche-card"><div class="fi-h"><span class="acro">${esc(F.acronyme || "—")}</span><div><h3>${esc(F.titre)}</h3><div class="muted small">${T("Enregistré le ", "Registered ")}${esc(String(F.date).slice(0, 10))}${F.porteur ? " · " + esc(F.porteur) : ""}${g ? ` · ${T("recommandations", "guideline")} ${g}` : ""}</div></div>
     <span class="sp"></span>${!P.loaded ? `<button class="btn sm" id="fi-close">${T("Fermer la fiche", "Close")}</button>` : ""}<button class="btn sm" id="fi-edit">${T("Modifier la fiche", "Edit")}</button><button class="btn sm" id="fi-ctx">${T("Contexte pour LLM", "Context for LLM")}</button></div>
   <div class="fi-tags">${[
     optLab("nature", e.nature),
     optLab("temporalite", e.temporalite),
     optLab("design", e.design),
     optLab("centres", e.centres),
     ...(e.donnees || []).map(x => optLab("donnees", x).replace(/ \(.*\)$/, ""))
   ]
     .filter(x => x && x !== "—")
     .map(x => `<span class="pill">${esc(x)}</span>`)
     .join("")}</div>
   <dl class="fi-dl"><dt>${T("Objectif", "Objective")}</dt><dd>${esc(F.objectif || "—")}</dd><dt>${T("Critère principal", "Primary endpoint")}</dt><dd>${esc(F.princ.texte || "—")}${(F.princ.vars || []).length ? ` <code>${esc(F.princ.vars.join(", "))}</code>` : ""}</dd>
    ${(F.second || []).length ? `<dt>${T("Critères secondaires", "Secondary endpoints")}</dt><dd><ol>${F.second.map(s => `<li>${esc(s.texte)}${(s.vars || []).length ? ` <code>${esc(s.vars.join(", "))}</code>` : ""}</li>`).join("")}</ol></dd>` : ""}
    <dt>${T("Méthode a priori", "Pre-specified method")}</dt><dd>${F.sansMethode ? T("aucune", "none") : esc(F.methode || "—")}</dd>
    <dt>${T("Plan d'analyse", "Analysis plan")}</dt><dd>${(() => {
      const S = F.sap || {};
      const v = (S.versions || []).slice(-1)[0];
      return (
        (v
          ? T(
              `version ${v.n} figée le ${String(v.d).slice(0, 10)} par ${esc(v.by || "—")}`,
              `version ${v.n} frozen on ${String(v.d).slice(0, 10)}`
            ) + (typeof sapDirty === "function" && sapDirty() ? T(" (modifié depuis)", " (changed since)") : "")
          : (S.H || []).length
            ? T("brouillon non figé", "unfrozen draft")
            : T("non rédigé", "not written")) +
        ` <button class="btn xs" id="fi-sap">${T("Ouvrir le plan d'analyse", "Open the analysis plan")}</button>`
      );
    })()}</dd></dl>
   <h4>${T("Suivi du projet", "Project progress")} <span class="muted">(${nd}/${et.length})</span></h4><div class="pg-steps" role="list">${et
     .map(
       s => `<div class="st ${s.done ? "done" : ""}" role="listitem"><span class="dot" aria-hidden="true">${s.done ? "✓" : ""}</span><span>${esc(s.l)}${s.part ? ` <span class="muted">(${esc(s.part)})</span>` : ""}${s.date ? `<span class="muted small"> · ${esc(String(s.date).slice(0, 10))}</span>` : ""}</span>
     ${s.auto ? "" : `<label class="chk small"><input type="checkbox" data-man="${s.k}" ${s.man ? "checked" : ""}> ${T("fait", "done")}</label>`}</div>`
     )
     .join("")}</div>
   ${adv.length ? `<details class="fi-adv"><summary><b>${T(`Repères méthodologiques pour ce type d'étude (${adv.length})`, `Methodological points (${adv.length})`)}</b></summary><ul>${adv.map(a => `<li>${esc(a.t)} ${(a.kb || []).map(kbChip).join(" ")}</li>`).join("")}</ul></details>` : ""}
   <details><summary>${T("Journal du projet", "Project log")} (${(F.events || []).length})</summary><ul class="fi-ev">${(F.events || [])
     .slice()
     .reverse()
     .slice(0, 40)
     .map(x => `<li><span class="muted small">${esc(String(x.d).slice(0, 16).replace("T", " "))}</span> ${esc(x.t)}</li>`)
     .join("")}</ul></details></div>`;
}
function bindFicheCard(host, rerender) {
  const nw = $("#fi-new", host);
  if (nw)
    nw.onclick = async () => {
      if (await ficheDialog()) {
        toast(T(`Projet ${P.fiche.acronyme || ""} enregistré.`, "Project registered."), "ok");
        rerender();
      }
    };
  const cl = $("#fi-close", host);
  if (cl)
    cl.onclick = () => {
      registreSave();
      P.fiche = null;
      updateNav();
      rerender();
    };
  const ed = $("#fi-edit", host);
  if (ed)
    ed.onclick = async () => {
      if (await ficheDialog()) rerender();
    };
  const sp = $("#fi-sap", host);
  if (sp) sp.onclick = () => go("plan");
  const cx = $("#fi-ctx", host);
  if (cx)
    cx.onclick = () => {
      const md = projectContextMD();
      modal(
        T("Contexte du projet pour le LLM", "Project context for the LLM"),
        `<p class="muted">${T("Ce texte décrit l'étude sans aucune donnée de patient. Il est ajouté à la fiche de structure (onglet Masquage réversible) et pourra accompagner les requêtes envoyées au LLM.", "No patient data. Added to API requests.")}</p><pre class="code" tabindex="0">${esc(md)}</pre>`,
        [
          { label: T("Copier", "Copy"), value: "c" },
          { label: T("Fermer", "Close"), value: null, primary: true }
        ],
        { wide: true }
      ).then(v => {
        if (v === "c") copyText(md);
      });
    };
  $$("[data-man]", host).forEach(
    c =>
      (c.onchange = () => {
        ficheMark("man_" + c.dataset.man, c.checked);
        if (c.checked) ficheEvent(T("Étape marquée faite : ", "Step marked done: ") + (ETAPES().find(e => e.k === c.dataset.man) || {}).l);
        rerender();
      })
  );
}
/** Registre des fiches enregistrées dans ce navigateur (accueil). */
function registreHTML() {
  const a = registreLire();
  if (!a.length || SET.registre === false) return "";
  return `<div class="card"><h3>${T("Projets enregistrés sur ce navigateur", "Projects registered in this browser")}</h3><p class="muted small">${T("Seules les fiches sont gardées ici (aucune donnée). Pour reprendre un projet, ouvrez sa fiche puis rechargez son classeur exporté.", "Only sheets are kept here (no data).")}</p>
   <table class="data"><thead><tr><th>${T("Acronyme", "Acronym")}</th><th>${T("Titre", "Title")}</th><th>${T("Enregistré le", "Registered")}</th><th>${T("Avancement", "Progress")}</th><th>${T("Dernier classeur exporté", "Last exported workbook")}</th><th></th></tr></thead><tbody>
   ${a.map(x => `<tr><td><b>${esc(x.acronyme)}</b></td><td>${esc(x.titre)}</td><td>${esc(String(x.date).slice(0, 10))}</td><td>${x.faites}/${x.total}</td><td>${esc(x.fichier || "—")}</td><td><button class="btn xs" data-rgo="${esc(x.id)}">${T("Ouvrir la fiche", "Open")}</button> <button class="btn xs" data-rdel="${esc(x.id)}" aria-label="${esc(T("Retirer du registre : ", "Remove: ") + x.acronyme)}">×</button></td></tr>`).join("")}</tbody></table></div>`;
}
function bindRegistre(host, rerender) {
  $$("[data-rgo]", host).forEach(
    b =>
      (b.onclick = () => {
        const x = registreLire().find(r => r.id === b.dataset.rgo);
        if (!x) return;
        P.fiche = JSON.parse(JSON.stringify(x.fiche));
        ficheEvent(T("Fiche rouverte", "Sheet reopened"));
        toast(
          T(
            `Fiche ${x.acronyme} ouverte : ajoutez ou rechargez les données (classeur exporté ${x.fichier || ""}).`,
            "Sheet opened: add the data."
          ),
          "ok",
          7000
        );
        rerender();
      })
  );
  $$("[data-rdel]", host).forEach(
    b =>
      (b.onclick = async () => {
        const ok = await modal(
          T("Retirer du registre", "Remove"),
          `<p>${T("La fiche est retirée de la liste de ce navigateur. Les classeurs exportés ne sont pas touchés.", "The sheet is removed from this browser's list.")}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: false },
            { label: T("Retirer", "Remove"), value: true, primary: true }
          ]
        );
        if (ok) {
          registreSuppr(b.dataset.rdel);
          rerender();
        }
      })
  );
}
/** Bandeau de l'onglet Tableaux : repères du projet pour l'analyse en cours. */
function advBannerHTML(type) {
  const adv = projAdvice().filter(a => a.scope.includes("*") || a.scope.includes(type));
  if (!adv.length) return "";
  return `<details class="pj-adv"><summary>${T(`Repères pour ${projName()} (${adv.length})`, `Points for ${projName()} (${adv.length})`)}</summary><ul>${adv.map(a => `<li>${esc(a.t)} ${(a.kb || []).map(kbChip).join(" ")}</li>`).join("")}</ul></details>`;
}
/** Démonstration : fiche d'exemple. */
function demoFiche() {
  const F = ficheVide();
  Object.assign(F, {
    titre: T(
      "Lactate à l'admission et mortalité des sepsis en réanimation (données synthétiques)",
      "Admission lactate and sepsis mortality (synthetic data)"
    ),
    acronyme: "LACTA-DEMO",
    porteur: T("Exemple", "Example"),
    objectif: T(
      "Évaluer l'association entre le lactate à l'admission et la mortalité à J28 selon la stratégie de prise en charge",
      "Assess the association between admission lactate and 28-day mortality"
    ),
    princ: { texte: T("Décès à J28", "Death at day 28"), vars: ["Deces_J28"] },
    second: [
      { texte: T("Choc septique", "Septic shock"), vars: ["Choc_septique"] },
      { texte: T("Lactate à J3", "Day-3 lactate"), vars: ["Lactate_J3"] },
      { texte: T("Survie à J90", "90-day survival"), vars: ["Deces_J90"] }
    ],
    methode: T(
      "Régression logistique du décès à J28 ajustée sur l'âge, le sexe et le choc septique ; analyse de survie à J90 par la méthode de Kaplan-Meier et le modèle de Cox",
      "Logistic regression adjusted for age, sex and shock; survival analysis"
    ),
    etude: {
      nature: "obs",
      temporalite: "retro",
      design: "cohorte",
      centres: "mono",
      unite: "patient",
      population: "adultes",
      donnees: ["transversales", "longitudinales", "survie"]
    },
    hyp: { type: "exploratoire", marge: "", alpha: "0,05", lateralite: "bilatérale", puissance: "", nPrevu: "" },
    confusion: T("âge, sexe, choc septique", "age, sex, shock")
  });
  F.events = [{ d: nowISO(), t: T("Projet de démonstration enregistré", "Demo project registered") }];
  return F;
}
