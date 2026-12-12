// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Guide de chaque onglet (bouton « Guide de l'onglet » en haut de la page) et coches d'étape dans le menu.
   Chaque guide : à quoi sert l'onglet, les étapes (séparées par « | »), un conseil.
   ===================================================================== */
const TAB_GUIDE = i18nLazy(() => ({
  projets: [
    T("Retrouver, ouvrir et classer vos projets.", "Find, open and organise your projects."),
    T(
      "Ouvrez un classeur DatAR ou des fichiers de données | Ou essayez les données de démonstration | Rouvrez un projet récent ; chaque version des données reste consultable",
      "Open a DatAR workbook or data files | Or try the demo data | Reopen a recent project; every data version stays available"
    ),
    T(
      "Enregistrez souvent le classeur complet : il contient les données, le dictionnaire, le journal et vos résultats.",
      "Save the full workbook often: it holds data, dictionary, log and results."
    )
  ],
  projet: [
    T(
      "Décrire l'étude : titre, question, critère principal, population.",
      "Describe the study: title, question, primary endpoint, population."
    ),
    T(
      "Remplissez la fiche du projet | Indiquez la table cible et la clé (identifiant du patient) | Désignez le critère principal",
      "Fill in the project sheet | Set the target table and key (patient identifier) | Set the primary endpoint"
    ),
    T(
      "Le critère principal sert ensuite à signaler les analyses qui s'écartent du plan.",
      "The primary endpoint is used to flag analyses that depart from the plan."
    )
  ],
  plan: [
    T(
      "Écrire le plan d'analyse statistique avant de regarder les résultats.",
      "Write the statistical analysis plan before looking at results."
    ),
    T(
      "Choisissez le schéma d'étude | Déclarez les critères et les comparaisons prévues | Exportez le plan pour le dater",
      "Choose the study design | Declare the endpoints and planned comparisons | Export the plan to date it"
    ),
    T(
      "Les analyses faites ensuite dans Tableaux sont rapprochées de ce plan.",
      "Analyses done later in Tables are matched against this plan."
    )
  ],
  modele: [
    T("Réunir plusieurs fichiers en une base unique au format d'un modèle.", "Merge several files into one base following a template."),
    T(
      "Chargez le modèle (colonnes attendues) | Chargez les fichiers sources | Vérifiez les correspondances proposées | Lancez la fusion, puis contrôlez le résultat",
      "Load the template | Load the source files | Check the proposed matches | Run the merge, then check the result"
    ),
    T("Les fichiers d'origine sont archivés, jamais modifiés.", "Original files are archived, never modified.")
  ],
  controle: [
    T(
      "Vérifier la fusion ligne à ligne et valider les correspondances incertaines.",
      "Check the merge row by row and validate uncertain matches."
    ),
    T(
      "Parcourez les correspondances à contrôler | Acceptez ou corrigez chacune | Consultez le résultat de l'appariement",
      "Go through the matches to check | Accept or correct each one | Open the matching result"
    ),
    T("Chaque décision est journalisée avec sa date.", "Each decision is logged with its date.")
  ],
  candidats: [
    T(
      "Repérer, dans les fichiers sources, des variables utiles non encore reprises.",
      "Find useful variables in the source files that are not yet included."
    ),
    T(
      "Parcourez les variables proposées | Ajoutez celles qui servent l'étude à la base",
      "Browse the proposed variables | Add those that serve the study"
    ),
    T("Une variable ajoutée reçoit une entrée de dictionnaire à compléter.", "An added variable gets a dictionary entry to complete.")
  ],
  saisie: [
    T(
      "Compléter la base à partir de documents (comptes rendus, PDF, images).",
      "Complete the base from documents (reports, PDFs, images)."
    ),
    T(
      "Choisissez les variables à saisir | Ouvrez les documents ; la reconnaissance de texte (OCR) propose des valeurs | Validez chaque valeur",
      "Choose the variables | Open documents; OCR suggests values | Validate each value"
    ),
    T("Rien n'est écrit dans la base sans votre validation.", "Nothing is written without your validation.")
  ],
  insee: [
    T("Rechercher le statut vital des patients dans le fichier des décès de l'INSEE.", "Look up vital status in the INSEE death file."),
    T(
      "Chargez le fichier INSEE | Lancez la recherche | Validez les candidats proposés",
      "Load the INSEE file | Run the search | Validate the proposed candidates"
    ),
    T("La validation des correspondances revient au responsable du projet.", "Validation of matches belongs to the project lead.")
  ],
  explorer: [
    T("Voir les données, repérer les anomalies et les corriger.", "See the data, spot anomalies and fix them."),
    T(
      "Choisissez une table, puis une variable pour voir son profil | ▾ dans un en-tête : garder certaines catégories ou une plage de valeurs, trier ; les autres menus s'adaptent | Créez une sous-population à partir de ces filtres pour Tableaux et Figures | Double-clic sur une cellule pour la corriger",
      "Choose a table, then a variable to see its profile | ▾ in a header: keep categories or a range, sort; other menus adapt | Create a subset from these filters for Tables and Figures | Double-click a cell to fix it"
    ),
    T(
      "Les filtres ne modifient pas les données ; chaque correction est journalisée.",
      "Filters do not change the data; every correction is logged."
    )
  ],
  dico: [
    T(
      "Décrire chaque variable : libellé, type de mesure, unité, valeurs autorisées.",
      "Describe each variable: label, type, unit, allowed values."
    ),
    T(
      "Vérifiez le type de mesure proposé (continue, binaire, catégorielle, ordinale, date, identifiant, texte) | Complétez libellés et unités | Indiquez les valeurs autorisées (code=libellé)",
      "Check the proposed type | Complete labels and units | Set allowed values (code=label)"
    ),
    T(
      "Le type de mesure décide des tests proposés : vérifiez d'abord les variables signalées « à vérifier ».",
      "The type decides which tests are offered: check flagged variables first."
    )
  ],
  std: [
    T("Uniformiser les valeurs : fautes de frappe, formats de date, unités.", "Standardise values: typos, date formats, units."),
    T(
      "Lancez l'analyse des valeurs | Acceptez les regroupements proposés | Appliquez",
      "Run the value check | Accept the proposed groupings | Apply"
    ),
    T("Chaque remplacement est journalisé et réversible.", "Each replacement is logged and reversible.")
  ],
  calc: [
    T("Créer des variables calculées (IMC, délais, scores, classes).", "Create derived variables (BMI, delays, scores, classes)."),
    T(
      "Choisissez un modèle de calcul ou écrivez une formule | Vérifiez l'aperçu | Créez la variable",
      "Choose a calculation or write a formula | Check the preview | Create the variable"
    ),
    T(
      "La formule est gardée dans le dictionnaire pour la section Méthodes.",
      "The formula is kept in the dictionary for the Methods section."
    )
  ],
  noncoll: [
    T("Recenser les variables prévues mais non collectées.", "List planned but uncollected variables."),
    T("Ajoutez la variable et la raison | Exportez la liste pour la discussion", "Add the variable and the reason | Export the list"),
    T("Utile pour la section Limites de l'article.", "Useful for the Limitations section.")
  ],
  pseudo: [
    T("Remplacer les identifiants avant tout partage des données.", "Replace identifiers before sharing data."),
    T(
      "Choisissez les colonnes identifiantes | Générez les pseudonymes | Gardez la table de correspondance à part (dossier CONFIDENTIEL)",
      "Choose identifying columns | Generate pseudonyms | Keep the key table apart (CONFIDENTIAL folder)"
    ),
    T("La table de correspondance n'est jamais mise dans le classeur partagé.", "The key table is never put in the shared workbook.")
  ],
  api: [
    T("Régler l'usage d'un LLM et le masquage réversible des données envoyées.", "Set up an LLM and the reversible masking of sent data."),
    T(
      "Saisissez votre clé dans Paramètres | Choisissez les colonnes à masquer | Vérifiez l'aperçu de ce qui sera envoyé",
      "Enter your key in Settings | Choose columns to mask | Check the preview of what will be sent"
    ),
    T("Sans clé, rien ne quitte votre poste.", "Without a key, nothing leaves your computer.")
  ],
  tables: [
    T("Produire les tableaux statistiques de l'étude.", "Produce the statistical tables of the study."),
    T(
      "« Changer d'analyse… » : choisissez par objectif ou recherchez un test | Choisissez les variables ; la sous-population s'applique à toutes les analyses | Ajoutez le tableau aux résultats exploratoires",
      "« Change analysis… »: choose by objective or search | Choose variables; the subset applies to all analyses | Add the table to exploratory results"
    ),
    T(
      "« Quel test choisir ? » guide pas à pas ; les codes R et Python reproduisent chaque tableau.",
      "« Which test? » guides you step by step; R and Python code reproduce each table."
    )
  ],
  figures: [
    T("Produire des figures prêtes à publier.", "Produce publication-ready figures."),
    T(
      "Choisissez le type de figure | Choisissez les variables et la sous-population | Réglez le style, puis exportez (PNG, SVG, PDF) ou ajoutez aux résultats",
      "Choose the figure type | Choose variables and subset | Set the style, then export or add to results"
    ),
    T("Le bord du panneau d'options se glisse pour agrandir la figure.", "Drag the options panel edge to enlarge the figure.")
  ],
  methodes: [
    T("Vérifier les méthodes d'un article ou d'un protocole.", "Check the methods of a paper or protocol."),
    T("Collez ou chargez le texte | Lisez les points signalés", "Paste or load the text | Read the flagged points"),
    T("Analyse locale : le texte n'est pas envoyé.", "Local analysis: the text is not sent.")
  ],
  explo: [
    T("Revoir tout ce qui a été gardé pendant l'exploration.", "Review everything kept while exploring."),
    T(
      "Relisez tableaux et figures gardés | Promouvez ceux de l'article en « Définitif »",
      "Reread kept tables and figures | Promote those for the paper to « Final »"
    ),
    T("Les résultats exploratoires restent tracés, même non retenus.", "Exploratory results stay traced, even if not kept.")
  ],
  def: [
    T("Réunir les résultats de l'article, figés, avec le texte Méthodes.", "Gather the paper's results, frozen, with the Methods text."),
    T(
      "Ordonnez tableaux et figures | Relisez le texte Méthodes généré | Exportez en Word",
      "Order tables and figures | Reread the generated Methods | Export to Word"
    ),
    T("Un résultat figé signale toute modification ultérieure des données.", "A frozen result flags later data changes.")
  ],
  checklist: [
    T(
      "Vérifier l'article avec la liste de contrôle adaptée (STROBE, CONSORT…).",
      "Check the paper against the right checklist (STROBE, CONSORT…)."
    ),
    T(
      "Choisissez la liste | Cochez chaque point et notez où il est traité",
      "Choose the checklist | Tick each item and note where it is addressed"
    ),
    T("La liste remplie s'exporte avec la soumission.", "The filled checklist exports with the submission.")
  ],
  exports: [
    T("Exporter le classeur, les données, les scripts et le dossier de l'étude.", "Export the workbook, data, scripts and study folder."),
    T(
      "Choisissez ce qu'il faut exporter | Vérifiez qu'aucune donnée identifiante n'est incluse | Téléchargez",
      "Choose what to export | Check no identifying data is included | Download"
    ),
    T("Le classeur complet permet de tout reprendre plus tard.", "The full workbook lets you resume later.")
  ],
  params: [
    T("Régler la langue, le thème, les décimales et le LLM.", "Set language, theme, decimals and LLM."),
    T(
      "Choisissez la langue de l'interface | Réglez l'affichage | Ajoutez une clé de LLM si besoin",
      "Choose the interface language | Set the display | Add an LLM key if needed"
    ),
    T("Les réglages restent sur ce poste.", "Settings stay on this computer.")
  ]
}));
function tabGuideHTML(id) {
  const g = TAB_GUIDE[id];
  if (!g) return "";
  return `<p>${esc(g[0])}</p><ol>${g[1]
    .split("|")
    .map(x => `<li>${esc(x.trim())}</li>`)
    .join("")}</ol><p class="muted small">${esc(g[2])}</p>`;
}
/** Pose le bouton « Guide de l'onglet » en tête de la page courante (s'il manque après un nouvel affichage). */
function tabGuideEnsure() {
  const host = $("#v-" + CUR);
  if (!host) return;
  foldEnhance(host);
  if (!TAB_GUIDE[CUR] || host.querySelector(":scope > .tg-bar")) return;
  const lab =
    (VIEWS()
      .flatMap(g => g.items)
      .find(x => x[0] === CUR) || [])[1] || "";
  const bar = document.createElement("div");
  bar.className = "tg-bar";
  bar.innerHTML = `<button type="button" class="btn xs tg-all" title="${esc(T("Ouvrir ou fermer d'un clic toutes les sections et explications de la page", "Open or close all sections of the page"))}">${esc(T("Tout déplier", "Expand all"))}</button><button type="button" class="btn xs tg-b" aria-haspopup="dialog">? ${esc(T(`Guide de l'onglet ${lab}`, `Guide to the ${lab} tab`))}</button>`;
  const all = bar.querySelector(".tg-all");
  all.onclick = () => {
    const open = all.dataset.o !== "1";
    foldAll(open);
    all.dataset.o = open ? "1" : "";
    all.textContent = open ? T("Tout replier", "Collapse all") : T("Tout déplier", "Expand all");
  };
  bar.querySelector(".tg-b").onclick = () =>
    modal(T(`Guide : ${lab}`, `Guide: ${lab}`), tabGuideHTML(CUR), [{ label: T("Fermer", "Close"), value: null, primary: true }]);
  host.prepend(bar);
}
/** Étapes accomplies, cochées dans le menu (✓). */
const STEP_DONE = {
  projet: () => typeof isRegistered === "function" && isRegistered(),
  dico: () => P.loaded && P.dico.length > 0 && !P.dico.some(d => d.Commentaire === TYPE_CHK),
  tables: () => P.items.some(i => i.kind === "table"),
  figures: () => P.items.some(i => i.kind === "figure"),
  explo: () => P.items.length > 0,
  def: () => P.definitif.length > 0
};
function navSteps() {
  $$("#nav a").forEach(a => {
    const id = a.id.slice(4);
    let ok = false;
    try {
      ok = !!(STEP_DONE[id] && STEP_DONE[id]());
    } catch (e) {
      ok = false;
    }
    a.classList.toggle("done", ok);
    if (ok) a.setAttribute("aria-description", T("étape faite", "step done"));
    else a.removeAttribute("aria-description");
  });
}

/* ---------- Pages plus légères : explications repliées, sections repliables, « Tout déplier » (05/12/2026) ----------
   - les longs paragraphes d'explication (texte seul, sans contrôle) sont rangés dans « Explications » ;
   - chaque carte titrée peut être repliée (▾ dans son titre) ; le choix est mémorisé par onglet ;
   - le bouton « Tout déplier / Tout replier » de la barre du guide ouvre ou ferme tout d'un clic.
   Aucun contrôle (champ, bouton) n'est replié automatiquement. */
const FOLD_KEY = "datar_fold";
let FOLD = {};
try {
  FOLD = JSON.parse(localStorage.getItem(FOLD_KEY) || "{}") || {};
} catch (e) {
  FOLD = {};
}
const foldSave = () => {
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(FOLD));
  } catch (e) {
    /* stockage indisponible */
  }
};
function foldEnhance(host) {
  if (!host || !CUR) return;
  /* seulement les paragraphes d'explication posés directement dans une carte : jamais un avertissement, un résultat ni une zone qui se met à jour */
  host.querySelectorAll(".card > p").forEach(p => {
    if (
      p.__fx ||
      p.closest("details,.dlg,.paper,.an-res,.fbar,.cf-pop,[aria-live],[role=status],[role=alert],.warnd") ||
      [...p.classList].some(c => !["muted", "small"].includes(c)) ||
      p.querySelector("input,select,textarea,button,a,b,strong")
    )
      return;
    p.__fx = 1;
    const txt = p.textContent.trim();
    if (txt.length < 220) return;
    const d = document.createElement("details");
    d.className = "xpl";
    d.innerHTML = `<summary>${esc(T("Explications", "Explanations"))} <span class="muted small">${esc(txt.slice(0, 70))}…</span></summary>`;
    p.replaceWith(d);
    d.appendChild(p);
  });
  host.querySelectorAll(".card > h3:first-child").forEach(h => {
    if (h.__fd || h.closest(".dlg")) return;
    const card = h.parentElement;
    if (card.children.length < 2) return;
    h.__fd = 1;
    const key = CUR + "|" + h.textContent.trim().slice(0, 60);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fold-b";
    const set = closed => {
      card.classList.toggle("folded", closed);
      b.setAttribute("aria-expanded", String(!closed));
      b.textContent = closed ? "▸" : "▾";
      b.title = closed ? T("Déplier cette section", "Expand this section") : T("Replier cette section", "Collapse this section");
      b.setAttribute("aria-label", `${b.title} : ${h.textContent.trim()}`);
    };
    b.onclick = () => {
      const c = !card.classList.contains("folded");
      set(c);
      if (c) FOLD[key] = 1;
      else delete FOLD[key];
      foldSave();
    };
    h.prepend(b);
    set(!!FOLD[key]);
  });
}
function foldAll(open) {
  const host = $("#v-" + CUR);
  if (!host) return;
  host.querySelectorAll("details").forEach(d => {
    d.open = open;
  });
  host.querySelectorAll(".card.folded, .card:has(> h3 > .fold-b)").forEach(card => {
    const b = card.querySelector(":scope > h3 > .fold-b");
    if (b && card.classList.contains("folded") === open) b.click();
  });
}
