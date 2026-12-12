// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Navigation (onglets, adresse #onglet), aide, démarrage.
   ===================================================================== */
const VIEWS = () => VIEWS0().map(g => ({ ...g, items: g.items.filter(x => x[0] !== "insee" || inseeOn()) }));
/** Statut vital INSEE (fichier français des décès) : onglet proposé seulement dans l'interface en français. */
const inseeOn = () => (SET.lang || "fr") === "fr";
const VIEWS0 = () => [
  {
    g: T("1. Projet", "1. Project"),
    h: T("enregistrer, planifier", "register, plan"),
    items: [
      [
        "projets",
        T("Mes projets", "My projects"),
        renderProjets,
        T("Liste des projets, dossier de projet, versions des données", "Projects, project folder, data versions")
      ],
      ["projet", T("Projet", "Project"), renderProjet, T("Fiche du projet, ajout des données, tables", "Project sheet, data, tables")],
      [
        "plan",
        T("Plan d'analyse", "Analysis plan"),
        renderPlan,
        T("Plan d'analyse statistique daté, avant l'analyse", "Dated statistical analysis plan")
      ]
    ]
  },
  {
    g: T("2. Constituer la base", "2. Build the base"),
    h: T("réunir, compléter", "merge, complete"),
    items: [
      [
        "modele",
        T("Fusion : base unique", "Merge: single base"),
        renderModele,
        T(
          "Réunir plusieurs fichiers en une base unique au format d'un modèle",
          "Merge several files into a single base following a template"
        )
      ],
      [
        "controle",
        T("Contrôle de fusion", "Fusion control"),
        renderControle,
        T("Correspondances, concordance, cohérence, agrégation", "Mappings, agreement, consistency, aggregation")
      ],
      [
        "candidats",
        T("Variables candidates", "Candidate variables"),
        renderCandidats,
        T("Variables des sources absentes du recueil", "Source variables not in the target")
      ],
      [
        "saisie",
        T("Saisie assistée", "Assisted entry"),
        renderSaisie,
        T("Compléter à partir de comptes rendus ou d'images (OCR)", "Fill from reports or images (OCR)")
      ],
      [
        "insee",
        T("Statut vital (INSEE)", "Vital status (INSEE)"),
        renderInsee,
        T("Décès retrouvés dans le fichier INSEE (matchID)", "Deaths from the INSEE file (matchID)")
      ]
    ]
  },
  {
    g: T("3. Préparer les données", "3. Prepare the data"),
    h: T("vérifier, corriger, dériver", "check, fix, derive"),
    items: [
      [
        "explorer",
        T("Explorateur", "Explorer"),
        renderExplorer,
        T("Profil de chaque variable, anomalies, corrections", "Variable profiles, anomalies, corrections")
      ],
      [
        "dico",
        T("Dictionnaire", "Dictionary"),
        renderDico,
        T("Libellés, types, unités, valeurs autorisées", "Labels, types, units, allowed values")
      ],
      [
        "std",
        T("Standardisation", "Standardisation"),
        renderStd,
        T("Formats de dates, nombres, modalités", "Date, number and category formats")
      ],
      ["calc", T("Variables calculées", "Computed variables"), renderCalc, T("Formules et scores", "Formulas and scores")],
      [
        "noncoll",
        T("Non collectées", "Not collected"),
        renderNonCollectees,
        T("Variables prévues mais non recueillies", "Planned but not collected variables")
      ]
    ]
  },
  {
    g: T("4. Protéger", "4. Protect"),
    h: T("identifiants, partage", "identifiers, sharing"),
    items: [
      [
        "pseudo",
        T("Pseudonymisation", "Pseudonymisation"),
        renderPseudo,
        T("Remplacer les identifiants, table de correspondance", "Replace identifiers, key table")
      ],
      [
        "api",
        llmOn() ? T("IA (LLM) et confidentialité", "AI (LLM) and privacy") : T("Masquage réversible", "Reversible masking"),
        renderApi,
        T("Préparer ce qui peut être confié à un tiers", "Prepare what can be shared")
      ]
    ]
  },
  {
    g: T("5. Analyser", "5. Analyse"),
    h: T("tableaux, figures", "tables, figures"),
    items: [
      ["tables", T("Tableaux", "Tables"), renderTables, T("Tests et modèles statistiques", "Statistical tests and models")],
      ["figures", T("Figures", "Figures"), renderFigures, T("Graphiques prêts à publier", "Publication-ready charts")],
      [
        "methodes",
        T("Analyseur de méthodes", "Methods analyser"),
        renderMethodes,
        T("Comprendre les méthodes d'un article", "Understand an article's methods")
      ]
    ]
  },
  {
    g: T("6. Résultats", "6. Results"),
    h: T("retenir, rédiger, exporter", "select, write, export"),
    items: [
      ["explo", T("Exploratoire", "Exploratory"), renderExplo, T("Éléments gardés pendant l'exploration", "Items kept while exploring")],
      ["def", T("Définitif", "Final"), renderDef, T("Résultats de l'article, Méthodes, rapport", "Paper results, Methods, report")],
      [
        "checklist",
        T("Liste de contrôle", "Reporting checklist"),
        renderChecklist,
        T("STROBE, CONSORT, STARD, TRIPOD", "STROBE, CONSORT, STARD, TRIPOD")
      ],
      ["exports", T("Exports", "Exports"), renderExports, T("Classeur complet, CSV, journal", "Full workbook, CSV, log")]
    ]
  },
  {
    g: T("7. Application", "7. Application"),
    h: "",
    items: [
      ["params", T("Paramètres", "Settings"), renderParams, T("Langue, thème, tests, LLM", "Language, theme, tests, LLM")],
      ["aide", T("Aide", "Help"), renderAide, T("Mode d'emploi", "User guide")]
    ]
  }
];
let CUR = "projet";
function buildNav() {
  $("#nav").innerHTML = VIEWS()
    .map(
      g =>
        `<div class="ng" role="group" aria-label="${esc(g.g)}"><div class="ngt">${esc(g.g)}${g.h ? `<span class="ngh">${esc(g.h)}</span>` : ""}</div>${g.items.map(([id, lab, , d]) => `<a href="#${id}" id="nav-${id}" class="${id === CUR ? "on" : ""}" title="${esc(d || lab)}">${esc(lab)}<span class="cnt"></span></a>`).join("")}</div>`
    )
    .join("");
  $$("#nav a").forEach(
    a =>
      (a.onclick = e => {
        e.preventDefault();
        go(a.getAttribute("href").slice(1));
      })
  );
  setBadge();
  updateNav();
}
function updateNav() {
  const dis = !P.loaded;
  $$("#nav a").forEach(a => {
    const id = a.id.slice(4);
    a.classList.toggle("dis", dis && !["projets", "projet", "plan", "aide", "params", "methodes"].includes(id));
  });
  $("#pname").textContent = P.loaded || isRegistered() ? projTitleLine() : T("aucun projet", "no project");
  if (typeof navSteps === "function") navSteps();
}
function go(name) {
  const all = VIEWS().flatMap(g => g.items);
  const v = all.find(x => x[0] === name) || all[0];
  CUR = v[0];
  $$(".view").forEach(s => s.classList.toggle("on", s.id === "v-" + CUR));
  $$("#nav a").forEach(a => a.classList.toggle("on", a.id === "nav-" + CUR));
  try {
    if (location.hash !== "#" + CUR) history.pushState(null, "", "#" + CUR);
  } catch (e) {} /* pushState : le bouton Retour revient à l'onglet précédent au lieu de quitter l'application */
  renderCurrent();
  $("#main").scrollTop = 0;
}
/* vues qui affichent des résultats : les analyses longues encore non calculées le sont d'abord en arrière-plan, avec la barre de progression */
const PRECOMP = { explo: () => P.items, def: () => P.items.filter(it => P.definitif.includes(it.id) && !(P.frozen || {})[it.id]) };
function needsCompute(items) {
  return (items || []).some(it => {
    const sp =
      it.kind === "figure"
        ? it.an
          ? { ...it.an, filters: it.filters && it.filters.length ? it.filters : it.an.filters }
          : null
        : it.kind === "table"
          ? it
          : null;
    return sp && heavySpec(sp) && !cachedAnalysis(sp);
  });
}
function renderCurrent() {
  const v = VIEWS()
    .flatMap(g => g.items)
    .find(x => x[0] === CUR);
  if (!v) return;
  if (P.loaded) versionItems();
  const pre = PRECOMP[CUR];
  if (pre && P.loaded) {
    const its = pre();
    if (needsCompute(its)) {
      const host = $("#v-" + CUR);
      const name = CUR;
      host.innerHTML = `<div class="card"><p role="status">${T("Calcul des analyses longues de cette page en arrière-plan : l'avancement s'affiche en haut ; la page s'affichera ensuite.", "Computing long analyses in the background; the page will then be shown.")}</p></div>`;
      ensureComputed(its, T("Préparation de la page : analyses longues", "Preparing the page: long analyses")).then(ok => {
        if (CUR !== name) return;
        if (ok) {
          renderCurrent();
          return;
        }
        host.innerHTML = `<div class="card warnd"><p>${T("Calcul annulé : cette page contient des analyses longues qui doivent être calculées pour être affichées.", "Cancelled: this page needs long analyses to be computed.")}</p><button class="btn pri" id="pc-retry">${T("Reprendre le calcul", "Resume")}</button></div>`;
        $("#pc-retry").onclick = () => renderCurrent();
      });
      setBadge();
      updateNav();
      return;
    }
  }
  {
    const h = $("#vh1");
    if (h) h.textContent = v[1];
    try {
      const withProj = P.loaded || (typeof isRegistered === "function" && isRegistered());
      document.title =
        !withProj && v[0] === "projet"
          ? "DatAR — Données, Analyse et Recherche"
          : v[1] + (withProj ? " — " + projName() : "") + " — DatAR"; /* accueil sans projet : titre de l'application */
    } catch (e) {
      /* titre inchangé */
    }
    /* RGAA 8.6 : titre propre à chaque vue */ const sk = $("#skip");
    if (sk) sk.textContent = T("Aller au contenu", "Skip to content");
  }
  try {
    v[2]();
  } catch (err) {
    console.error(err);
    $("#v-" + CUR).innerHTML =
      `<div class="card warnd"><h3>${T("Erreur d'affichage", "Display error")}</h3><p>${esc(err.message || err)}</p><p class="muted">${T("Les données ne sont pas modifiées. Signalez ce message si l'erreur persiste.", "Data is unchanged.")}</p></div>`;
  }
  setBadge();
  updateNav();
}
/* renderAide : voir 99a_aide.js */
/* Journal technique local (audit A-03) : 200 dernières erreurs, jamais envoyé ; exportable depuis Paramètres pour l'assistance. */
const ERRLOG = [];
const errLog = (kind, msg, stack) => {
  ERRLOG.push({
    t: nowISO(),
    vue: CUR,
    type: kind,
    message: String(msg || "").slice(0, 500),
    pile: String(stack || "")
      .split("\n")
      .slice(0, 6)
      .join("\n")
      .slice(0, 1200)
  });
  if (ERRLOG.length > 200) ERRLOG.shift();
};
window.addEventListener("error", e => {
  errLog("erreur", e.message, e.error && e.error.stack);
  try {
    toast(T("Erreur : ", "Error: ") + (e.message || ""), "err", 7000);
  } catch (x) {}
});
window.addEventListener("unhandledrejection", e => {
  errLog("promesse", (e.reason && e.reason.message) || e.reason, e.reason && e.reason.stack);
});
window.addEventListener("unhandledrejection", e => {
  try {
    toast(T("Erreur : ", "Error: ") + ((e.reason && e.reason.message) || e.reason || ""), "err", 7000);
  } catch (x) {}
});
window.addEventListener("beforeunload", e => {
  if (isDirty()) {
    e.preventDefault();
    e.returnValue = "";
  }
});
const goNoPush = h => {
  const all = VIEWS().flatMap(g => g.items);
  const v = all.find(x => x[0] === h);
  if (!v) return;
  CUR = v[0];
  $$(".view").forEach(s => s.classList.toggle("on", s.id === "v-" + CUR));
  $$("#nav a").forEach(a => a.classList.toggle("on", a.id === "nav-" + CUR));
  renderCurrent();
};
window.addEventListener("popstate", () => {
  const h = location.hash.slice(1) || "projet";
  if (h !== CUR) goNoPush(h);
});
window.addEventListener("hashchange", () => {
  const h = location.hash.slice(1);
  if (h && h !== CUR) goNoPush(h);
});
/* Lien d'évitement : place le focus sur le contenu sans toucher à l'adresse (#vue) qui sert à la navigation */
document.addEventListener("click", e => {
  if (e.target && e.target.id === "skip") {
    e.preventDefault();
    const m = $("#main");
    if (m) m.focus();
  }
});
/* Clavier : les boutons « Choisir un fichier » (étiquettes contenant un champ fichier caché) s'ouvrent avec Entrée ou Espace. */
document.addEventListener("keydown", e => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const l = e.target && e.target.closest && e.target.closest("label.btn");
  if (!l) return;
  const i = l.querySelector("input[type=file]");
  if (i) {
    e.preventDefault();
    i.click();
  }
});
/* Largeurs réglables : séparateur entre les options et les résultats (Tableaux, Figures) et colonnes des tableaux de résultats,
   posés dès qu'ils apparaissent à l'écran (les résultats arrivent parfois après le calcul en arrière-plan). */
function gridEnhance(root) {
  if (!root || !root.querySelectorAll) return;
  if (typeof tabGuideEnsure === "function") tabGuideEnsure();
  root.querySelectorAll(".an:not(.has-split)").forEach(an => {
    const opt = an.querySelector(":scope > .an-opt");
    if (!opt) return;
    paneSplitter(an, {
      key: "an_" + (an.closest(".view") || {}).id,
      cssVar: "--an-w",
      side: "left",
      def: 330,
      min: 260,
      max: 640,
      label: T("Largeur du panneau des options", "Width of the options panel"),
      auto: () => 330
    });
  });
  root.querySelectorAll("table.jt").forEach(t => {
    if (t.__cr) return;
    t.__cr = 1;
    const head = t.tHead ? [...t.tHead.rows[t.tHead.rows.length - 1].cells].map(c => c.textContent.trim()).join("|") : "";
    colResizable(t, "jt:" + head, (th, i) => String(i));
  });
}
document.addEventListener("DOMContentLoaded", () => {
  try {
    const main = $("#main");
    if (main && typeof MutationObserver !== "undefined")
      new MutationObserver(ms => {
        if (ms.some(m => m.addedNodes.length)) gridEnhance(main);
      }).observe(main, { childList: true, subtree: true });
  } catch (e) {
    /* rien */
  }
  appInit();
  buildNav();
  const h = location.hash.slice(1);
  CUR = h || (registreLire().length ? "projets" : "projet");
  goNoPush(CUR);
  try {
    history.replaceState(null, "", "#" + CUR);
  } catch (e) {}
  const libs = { XLSX: window.XLSX, Plotly: window.Plotly, docx: window.docx, JSZip: window.JSZip, jStat: window.jStat };
  const miss = Object.entries(libs)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (miss.length)
    toast(
      T("Bibliothèques non chargées : ", "Libraries not loaded: ") +
        miss.join(", ") +
        T(". Certaines fonctions seront indisponibles.", ". Some features unavailable."),
      "warn",
      9000
    );
});
