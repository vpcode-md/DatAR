// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Projet (chargement, structure, rôles des tables, protocole, réglages)
   et Exports (classeur complet, une feuille par fichier, CSV, dictionnaire,
   journal des modifications avec annulation).
   ===================================================================== */
const ROLE_TXT = () => ({
  archive: T("source archivée (après la base unique)", "archived source"),
  cible: T("cible (recueil à compléter)", "target"),
  source: T("source (1 ligne par clé, jointe)", "source (joined)"),
  detail: T("détail (plusieurs lignes par clé)", "detail (long)"),
  autre: T("autre / référence", "other")
});
function renderProjet() {
  const host = $("#v-projet");
  const drop = `<div class="drop" id="drop"><b>${T("Glissez ici vos fichiers", "Drop files here")}</b> (XLSX, XLS, ODS, CSV, TSV, JSON, SPSS, Stata) ${T("ou", "or")} <label class="btn sm pri" tabindex="0" role="button">${T("Choisir…", "Browse…")}<input type="file" id="pj-f" multiple accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,.json,.sav,.zsav,.dta" hidden></label>
     <div class="muted small">${T("Un paquet préparé (feuilles _PROJET, Dictionnaire, Concordance_def…) est reconnu automatiquement ; sinon chaque feuille ou fichier devient une table et l'application vous demande la table cible et sa clé. Les fichiers restent dans votre navigateur : rien n'est envoyé.", "A prepared pack is recognised automatically; otherwise each sheet becomes a table. Files stay in your browser.")}</div>
     <div class="row2"><label class="chk"><input type="radio" name="pj-m" value="replace" checked> ${T("Nouveau projet (remplace)", "New project (replace)")}</label><label class="chk"><input type="radio" name="pj-m" value="add"> ${T("Ajouter des tables au projet", "Add tables")}</label>
     <button class="btn sm" id="pj-demo">${T("Jeu de démonstration (synthétique)", "Synthetic demo dataset")}</button></div></div>`;
  if (!P.loaded) {
    renderAccueil(host);
    return;
  }
  if (!P.fiche) P.fiche = ficheRapide(P.name);
  etapesSync();
  const tabs = P.order.map(n => P.tables[n]);
  const warn = (P.meta || []).filter(m => /avertissement|warning|limite|attention/i.test(Object.values(m).join(" ")));
  host.innerHTML = `<div class="pj-head"><input id="pj-name" class="title-in" size="${Math.max(20, String(P.name).length + 2)}" value="${esc(P.name)}" aria-label="${T("Nom du projet", "Project name")}"><span class="muted">${T("Table cible", "Target")} <b>${esc(P.cible)}</b> · ${T("clé", "key")} <code>${esc(P.cle)}</code> · ${P.tables[P.cible].rows.length} ${T("enregistrements", "records")}</span> <button class="btn sm" id="pj-ct">${T("Changer la cible / la clé", "Change target / key")}</button>${P.fusionReport ? `<button class="btn sm" id="pj-fr">${T("Résultat de l'appariement", "Matching result")}</button>` : ""}<button class="btn sm" id="pj-home">${T("Nouveau projet…", "New project…")}</button></div>
   ${ficheCardHTML()}
   ${P.order.filter(n => n !== P.cible && P.tables[n].key).length && !(P.modele && P.modele.built) ? `<div class="card md-conv"><h3>${T("Réunir les tables en une base unique", "Merge the tables into a single base")}</h3><p class="small">${T(`Ce projet compte ${P.order.length} tables. Réunissez-les en une base unique (une ligne par patient), au format d'un modèle vide ou d'un modèle fabriqué à partir des colonnes ; les tables actuelles restent dans la version ${esc(dvCur() || "V1")}.`, `This project has ${P.order.length} tables. Merge them into a single base following a template; current tables stay in version ${esc(dvCur() || "V1")}.`)}</p><button class="btn sm pri" id="pj-md">${P.modele ? T("Continuer la fusion par modèle", "Continue the template merge") : T("Convertir en base unique…", "Convert to a single base…")}</button></div>` : ""}
   <div class="two"><div class="card"><h3>${T("Tables du projet", "Project tables")}</h3><table class="data"><thead><tr><th>Table</th><th>${T("Lignes", "Rows")}</th><th>${T("Col.", "Cols")}</th><th>${T("Clé", "Key")}</th><th>${T("Rôle", "Role")}</th></tr></thead><tbody>
     ${tabs
       .map(
         t => `<tr><td><b>${esc(t.name)}</b></td><td class="r">${t.rows.length}</td><td class="r">${t.cols.length}</td><td>${t.key ? `<code>${esc(t.key)}</code> ${t.unique ? `<span class="pill ok">${T("unique", "unique")}</span>` : `<span class="pill muted">${T("répétée", "repeated")}</span>`}` : `<span class="pill muted">${T("absente", "none")}</span>`}</td>
       <td>${
         t.role === "cible"
           ? `<span class="pill">${ROLE_TXT().cible}</span>`
           : `<select data-t="${esc(t.name)}" class="pj-role">${["source", "detail", "autre", ...(t.role === "archive" ? ["archive"] : [])]
               .filter(r => r !== "source" || t.unique)
               .map(r => `<option value="${r}" ${t.role === r ? "selected" : ""}>${ROLE_TXT()[r]}</option>`)
               .join("")}</select>`
       }</td></tr>`
       )
       .join("")}</tbody></table>
     <p class="muted small">${T("Les tables « source » sont jointes à la cible par la clé pour les analyses (colonnes homonymes renommées « Table:colonne ») ; les tables « détail » servent aux agrégations (onglet Contrôle › Agrégation) et aux figures de détail.", "Source tables are joined by key; detail tables feed aggregations.")}</p></div>
     <div>${drop}${warn.length ? `<div class="card warnd"><h3>${T("Avertissements du paquet", "Pack warnings")}</h3>${warn.map(m => `<p>${esc(Object.values(m).filter(Boolean).join(" — "))}</p>`).join("")}</div>` : ""}</div></div>
   ${
     P.protocole && P.protocole.length
       ? `<details class="card" open><summary><b>${T("Protocole (feuille Protocole)", "Protocol")}</b></summary><table class="data">${P.protocole
           .map(
             r =>
               `<tr>${Object.values(r)
                 .map((v, j) => (j === 0 ? `<th>${esc(v)}</th>` : `<td>${esc(v ?? "")}</td>`))
                 .join("")}</tr>`
           )
           .join("")}</table></details>`
       : ""
   }
   ${
     P.meta && P.meta.length
       ? `<details class="card"><summary><b>${T("Métadonnées et traçabilité", "Metadata")}</b></summary><table class="data">${P.meta
           .map(
             r =>
               `<tr>${Object.values(r)
                 .map((v, j) => (j === 0 ? `<th>${esc(v)}</th>` : `<td>${esc(v ?? "")}</td>`))
                 .join("")}</tr>`
           )
           .join("")}</table></details>`
       : ""
   }
   <p class="small muted">${T("Réglages (langue, thème, tests, décimales, palette, LLM) : onglet ", "Settings (language, theme, tests, decimals, palette, LLM): ")}<a href="#params" data-go="params">${T("Paramètres", "Settings")}</a>.</p>`;
  $("#pj-name").onchange = e => {
    P.name = e.target.value.trim() || P.name;
    updateNav();
  };
  bindFicheCard(host, () => renderProjet());
  $("#pj-ct").onclick = async () => {
    const old = [P.cible, P.cle];
    P.tables[P.cible].role = "autre";
    P.cible = null;
    await chooseTarget();
    if (!P.cible) [P.cible, P.cle] = old;
    finalizeProject();
    TK = null;
    renderProjet();
  };
  if ($("#pj-fr")) $("#pj-fr").onclick = showFusionReport;
  if ($("#pj-md")) $("#pj-md").onclick = () => go("modele");
  $("#pj-home").onclick = async () => {
    if (!(await confirmReplace())) return;
    resetProject();
    P.fusionReport = null;
    P.mode = "";
    TK = null;
    updateNav();
    setBadge();
    renderProjet();
  };
  $$(".pj-role").forEach(
    s =>
      (s.onchange = () => {
        P.tables[s.dataset.t].role = s.value;
        TK = null;
        toast(T("Rôle mis à jour.", "Role updated."), "ok");
      })
  );
  bindDrop();
  $$("[data-go]", host).forEach(
    a =>
      (a.onclick = e => {
        e.preventDefault();
        go(a.dataset.go);
      })
  );
}
let BIND_DROP_GO = null;
function bindDrop() {
  const go2 = async files => {
    if (!files.length) return;
    const replace = ($("input[name=pj-m]:checked") || {}).value !== "add" || !P.loaded;
    if (replace && !(await confirmReplace())) return;
    const okF = [...files].filter(f => /\.(xlsx|xlsm|xls|ods|csv|tsv|txt|json|sav|zsav|dta)$/i.test(f.name));
    if (!okF.length) {
      toast(
        T(
          `Aucun fichier exploitable reçu (${[...files]
            .map(f => f.name)
            .slice(0, 3)
            .join(", ")}). Formats acceptés : XLSX, XLS, ODS, CSV, TSV, TXT, JSON, SPSS (.sav), Stata (.dta).`,
          "No usable file received. Accepted: XLSX, XLS, ODS, CSV, TSV, TXT, JSON, SPSS, Stata."
        ),
        "warn",
        10000
      );
      return;
    }
    files = okF;
    try {
      await busy(T("Lecture des fichiers…", "Reading files…"), () => loadFiles([...files], replace));
      if (!P.order.length) {
        toast(
          T(
            "Aucune table lue dans ces fichiers (feuilles vides ?). Formats acceptés : XLSX, XLS, ODS, CSV, TSV, TXT, JSON, SPSS, Stata.",
            "No table read from these files."
          ),
          "warn",
          10000
        );
        return;
      }
      TK = null;
      if (replace) markSaved();
      toast(`${T("Projet chargé :", "Project loaded:")} ${P.order.length} ${T("table(s)", "table(s)")}.`, "ok");
      afterLoad();
      showImportNotes();
    } catch (err) {
      console.error(err);
      toast(T("Lecture impossible : ", "Cannot read: ") + (err.message || err), "err", 8000);
    }
  };
  const f = $("#pj-f");
  if (f) f.onchange = e => go2(e.target.files);
  if (!document.body.dataset.pageDrop) {
    document.body.dataset.pageDrop = "1";
    document.addEventListener("dragover", e => {
      if (CUR === "projet" && e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files")) e.preventDefault();
    });
    document.addEventListener("drop", e => {
      if (CUR !== "projet" || e.defaultPrevented || !e.dataTransfer || !e.dataTransfer.files.length) return;
      if (e.target.closest && e.target.closest(".drop,.mode-drop")) return;
      e.preventDefault();
      BIND_DROP_GO && BIND_DROP_GO(e.dataTransfer.files);
    });
  }
  BIND_DROP_GO = go2;
  const d = $("#drop");
  if (d) {
    d.ondragover = e => {
      e.preventDefault();
      d.classList.add("over");
    };
    d.ondragleave = () => d.classList.remove("over");
    d.ondrop = e => {
      e.preventDefault();
      d.classList.remove("over");
      go2(e.dataTransfer.files);
    };
  }
  const ns = $("#pj-nsn");
  if (ns) ns.onclick = () => powerDialog();
  const dm = $("#pj-demo");
  if (dm)
    dm.onclick = async () => {
      if (!(await confirmReplace())) return;
      resetProject();
      demoProject();
      finalizeProject();
      TK = null;
      markSaved();
      toast(T("Jeu synthétique chargé (aucune donnée réelle).", "Synthetic data loaded."), "ok");
      afterLoad();
    };
}
async function confirmReplace() {
  if (!isDirty()) return true;
  const parts = [
    P.log.length ? `${P.log.length} ${T("modification(s) journalisée(s)", "logged edit(s)")}` : "",
    P.items.length ? `${P.items.length} ${T("résultat(s) exploratoire(s)", "exploratory result(s)")}` : "",
    P.definitif.length ? `${P.definitif.length} ${T("résultat(s) définitif(s)", "final result(s)")}` : ""
  ].filter(Boolean);
  const v = await modal(
    T("Remplacer le projet ?", "Replace project?"),
    `<p>${T("Le projet en cours contient du travail non exporté", "The current project has unexported work")}${parts.length ? " : " + parts.join(", ") : T(" (dictionnaire, décisions, réglages…)", " (dictionary, decisions…)")}.</p><p>${T("Exportez d'abord le classeur complet pour le conserver.", "Export the full workbook first to keep it.")}</p>`,
    [
      { label: T("Annuler", "Cancel"), value: false },
      { label: T("Exporter puis remplacer", "Export then replace"), value: "exp" },
      { label: T("Remplacer sans exporter", "Replace without export"), value: true, primary: true }
    ]
  );
  if (v === "exp") {
    await exportAll();
    return true;
  }
  return !!v;
}
function showImportNotes() {
  const n = P._importNotes || [];
  if (n.length) toast(T("Lecture : ", "Reading: ") + n.slice(0, 6).join(" ; ") + (n.length > 6 ? " …" : ""), "info", 9000);
}
/* ---------- Écran d'accueil : trois façons d'utiliser l'application ---------- */
function renderAccueil(host) {
  const card = (
    id,
    n,
    title,
    txt,
    steps,
    btn,
    accept,
    multiple
  ) => `<div class="mode" id="md-${id}"><div class="mode-n">${n}</div><h2>${title}</h2><p>${txt}</p><ol>${steps.map(x => `<li>${x}</li>`).join("")}</ol>
     <div class="mode-drop" data-m="${id}">${accept ? `<label class="btn pri" tabindex="0" role="button">${btn}<input type="file" data-m="${id}" ${multiple ? "multiple" : ""} accept="${accept}" hidden></label><span class="muted small">${T("ou glissez les fichiers ici", "or drop files here")}</span>` : `<button class="btn pri" data-m="${id}">${btn}</button>`}</div></div>`;
  host.innerHTML = `<div class="hero"><h1>DatAR</h1><p class="lead">${T("Analyse statistique au format revue, contrôle de fusion de bases, saisie assistée. Tout est traité dans votre navigateur : aucun fichier n'est envoyé.", "Journal-style statistics, database merging control, assisted entry. Everything runs in your browser.")}</p></div>
  <div id="sess-resume"></div>${registreHTML()}${ficheCardHTML()}
  ${P.fiche ? `<h2 class="step-h">${T("2. Ajouter les données", "2. Add the data")}${P.fiche.acronyme ? ` — ${esc(P.fiche.acronyme)}` : ""}</h2>` : ""}
  <div class="modes">
   ${card(
     "analyse",
     "1",
     T("Analyser un jeu de données", "Analyse a dataset"),
     T(
       "Un fichier définitif et complet : XLSX, CSV, SPSS (.sav), Stata (.dta), ou export REDCap (données brutes + dictionnaire, à déposer ensemble).",
       "A final dataset: XLSX, CSV, SPSS, Stata, or REDCap export (raw data + data dictionary together)."
     ),
     [
       T(
         "Choisissez la feuille principale et sa colonne identifiant (ou laissez l'application numéroter les lignes).",
         "Pick the main sheet and its ID column."
       ),
       T("Vérifiez les types de mesure dans l'explorateur et le dictionnaire.", "Check measure types."),
       T(
         "Construisez tableaux et figures ; récupérez méthodes, résultats, Word, code R ou Python.",
         "Build tables and figures; export Word, R or Python."
       )
     ],
     T("Ouvrir un fichier…", "Open a file…"),
     ".xlsx,.xls,.csv,.tsv,.txt,.sav,.zsav,.dta",
     true
   )}
   ${card(
     "fusion",
     "2",
     T("Fusionner plusieurs bases", "Merge several databases"),
     T(
       "Plusieurs fichiers (ou feuilles) décrivant les mêmes patients ou séjours, réunis en une base unique (une ligne par patient) au format d'un modèle vide : un fichier qui ne contient que les noms des colonnes.",
       "Several files on the same patients, merged into a single base (one row per patient) following an empty template holding only the column names."
     ),
     [
       T(
         "Déposez le modèle vide avec les fichiers (ou fabriquez-le à partir des sources), puis désignez la base de référence et l'identifiant de chaque fichier.",
         "Drop the empty template with the files (or build it from the sources), then set the reference base and each file's ID."
       ),
       T(
         "Chaque colonne du modèle est reliée à sa source (même nom : automatiquement), avec un aperçu des cellules ; les sources à plusieurs lignes par patient sont résumées.",
         "Each template column is linked to its source, with a cell preview; multi-row sources are summarised."
       ),
       T(
         "Créez la base unique, modifiable à tout moment ; exportez-la en CSV.",
         "Create the single base, editable at any time; export it as CSV."
       )
     ],
     T("Choisir les fichiers…", "Choose files…"),
     ".xlsx,.xls,.csv,.tsv,.txt,.sav,.zsav,.dta",
     true
   )}
   ${card(
     "saisie",
     "3",
     T("Créer ou compléter une base", "Create or complete a database"),
     T(
       "Partir d'un modèle de recueil (fichier d'en-têtes), d'une base existante incomplète, ou d'une liste de variables à saisir.",
       "Start from a template, an incomplete base or a variable list."
     ),
     [
       T(
         "Définissez les variables (types, unités, valeurs autorisées) : elles servent à reconnaître les valeurs.",
         "Define variables: they drive recognition."
       ),
       T(
         "Collez un compte rendu, un tableau, ou une image (OCR) : les valeurs reconnues sont surlignées.",
         "Paste a report, a table or an image (OCR)."
       ),
       T("Validez chaque valeur au clavier ; tout est journalisé et exportable.", "Validate each value; everything is logged.")
     ],
     T("Commencer…", "Start…"),
     "",
     false
   )}
  </div>
  <div class="card"><h3>${T("Autres entrées", "Other entries")}</h3><div class="row2"><label class="btn sm" tabindex="0" role="button">${T("Reprendre un projet exporté ou un paquet préparé (XLSX)", "Resume an exported project or a prepared pack (XLSX)")}<input type="file" id="pj-f" accept=".xlsx" hidden></label>
    <button class="btn sm" id="pj-demo">${T("Jeu de démonstration (synthétique)", "Synthetic demo dataset")}</button><button class="btn sm" id="pj-nsn">${T("Nombre de sujets nécessaires", "Sample size calculator")}</button><span class="muted small">${T("Le classeur complet exporté par l'application contient l'état du travail (décisions, résultats) et se recharge ici.", "The exported workbook contains the work state and reloads here.")}</span></div></div>
  <p class="small muted">${T("Réglages (langue, thème, tests, décimales, palette, LLM) : onglet ", "Settings (language, theme, tests, decimals, palette, LLM): ")}<a href="#params" data-go="params">${T("Paramètres", "Settings")}</a>.</p>`;
  const run = async (m, files) => {
    if (!(await confirmReplace())) return;
    try {
      if (m === "analyse") {
        if (!files.length) return;
        await busy(T("Lecture…", "Reading…"), () => loadFiles([...files], true));
        P.mode = "analyse";
        markSaved();
        showImportNotes();
        P.order
          .filter(n => n !== P.cible)
          .forEach(n => {
            if (P.tables[n].role === "source" && !P.tables[n].key) P.tables[n].role = "autre";
          });
        TK = null;
        afterLoad();
        go("explorer");
        toast(
          T(
            "Données chargées : vérifiez les types de mesure, puis passez aux tableaux.",
            "Loaded: check measure types, then go to tables."
          ),
          "ok",
          6000
        );
      }
      if (m === "fusion") {
        if (!files.length) return;
        await busy(T("Lecture…", "Reading…"), () => loadFiles([...files], true, { noTarget: true }));
        P.mode = "fusion";
        showImportNotes();
        if (P.order.length < 2)
          toast(T("Une seule table lue : ajoutez d'autres fichiers ou feuilles pour fusionner.", "Only one table read."), "warn", 7000);
        await fusionStart();
      }
      if (m === "saisie") await createWizard();
    } catch (err) {
      console.error(err);
      toast(T("Lecture impossible : ", "Cannot read: ") + (err.message || err), "err", 8000);
    }
  };
  $$(".mode input[type=file]", host).forEach(i => (i.onchange = e => run(i.dataset.m, e.target.files)));
  $$(".mode button[data-m]", host).forEach(b => (b.onclick = () => run(b.dataset.m, [])));
  $$(".mode-drop", host).forEach(d => {
    d.ondragover = e => {
      e.preventDefault();
      d.classList.add("over");
    };
    d.ondragleave = () => d.classList.remove("over");
    d.ondrop = e => {
      e.preventDefault();
      d.classList.remove("over");
      if (d.dataset.m !== "saisie") run(d.dataset.m, e.dataTransfer.files);
    };
  });
  bindFicheCard(host, () => renderProjet());
  bindRegistre(host, () => renderProjet());
  bindDrop();
  $$("[data-go]", host).forEach(
    a =>
      (a.onclick = e => {
        e.preventDefault();
        go(a.dataset.go);
      })
  );
  sessResumeFill($("#sess-resume", host));
}
/* ---------- Assistant de fusion : base de référence, identifiants, table de correspondance ---------- */
const nk = v => (isMissing(v) ? null : String(v).trim().replace(/\.0+$/, "").toUpperCase());
/** Identifiants candidats d'une base : noms d'identifiants (y compris camelCase : encounterId, patientNumber), dates, heures et décimaux pénalisés. */
function keyCands(t) {
  return t.cols.map(c => keyProfile(t, c)).sort((a, b) => b.score - a.score || b.uniq * b.fill - a.uniq * a.fill);
}
async function fusionWizard() {
  const names = P.order;
  if (!names.length) return;
  // référence proposée : la base dont le meilleur identifiant est unique et renseigné (une ligne par individu) ; à égalité, la plus longue
  const refScore = n => {
    const k = keyCands(P.tables[n])[0];
    return k ? (k.uniq === 1 && k.fill > 0.95 ? 2 : k.uniq === 1 ? 1 : 0) : 0;
  };
  const guessRef = names.slice().sort((a, b) => refScore(b) - refScore(a) || P.tables[b].rows.length - P.tables[a].rows.length)[0];
  const keyOpts = (n, sel) =>
    keyCands(P.tables[n])
      .map(
        k =>
          `<option value="${esc(k.c)}" ${k.c === sel ? "selected" : ""}>${k.idName ? "" : "⚠ "}${esc(k.c)} — ${fmtN(100 * k.fill, 0)} % ${T("rempli", "filled")}, ${fmtN(100 * k.uniq, 0)} % ${T("unique", "unique")}${k.idName ? "" : T(" (nom non reconnu comme identifiant)", " (name not recognised as an ID)")}</option>`
      )
      .join("");
  const html = `<p>${T("Pour chaque base, indiquez la colonne qui identifie le patient ou le séjour. Si une base utilise un autre identifiant (ex. IPP au lieu du numéro d'étude), reliez-la par une table de correspondance (une feuille avec les deux identifiants).", "For each base, choose its ID column; link bases using another ID through a key table.")}</p>
   <label>${T("Base de référence (une ligne par individu ; les autres s'y rattachent)", "Reference base")}<select id="fw-ref">${names.map(n => `<option ${n === guessRef ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
   <table class="data"><thead><tr><th>Base</th><th>${T("Lignes", "Rows")}</th><th>${T("Identifiant", "ID column")}</th><th>${T("Relier via une table de correspondance (facultatif)", "Via key table (optional)")}</th></tr></thead><tbody>
   ${names
     .map(n => {
       const kc = keyCands(P.tables[n])[0];
       return `<tr data-t="${esc(n)}"><td><b>${esc(n)}</b></td><td class="r">${P.tables[n].rows.length}</td><td><select class="fw-k">${keyOpts(n, kc && kc.c)}<option value="">${T("(ignorer cette base)", "(ignore)")}</option></select></td>
     <td><select class="fw-m"><option value="">—</option>${names
       .filter(m => m !== n)
       .map(m => `<option>${esc(m)}</option>`)
       .join(
         ""
       )}</select> <select class="fw-mf" title="${T("colonne = identifiant de cette base", "column = this base's ID")}"></select> → <select class="fw-mt" title="${T("colonne = identifiant de la référence", "column = reference ID")}"></select></td></tr>`;
     })
     .join("")}</tbody></table>
   <p class="muted small">${T("Les identifiants sont comparés après suppression des espaces et passage en majuscules (« 0012 » ≠ « 12 » : vérifiez les zéros initiaux).", "IDs are compared trimmed and upper-cased.")}</p>`;
  const fillM = tr => {
    const m = $(".fw-m", tr).value;
    const cols = m ? P.tables[m].cols : [];
    const o = cols.map(c => `<option>${esc(c)}</option>`).join("");
    $(".fw-mf", tr).innerHTML = o;
    $(".fw-mt", tr).innerHTML = o;
    if (cols[1]) $(".fw-mt", tr).value = cols[1];
  };
  const r = await modal(
    T("Fusion de bases : identifiants", "Merge: identifiers"),
    html,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Apparier", "Match"),
        primary: true,
        value: ov => ({
          ref: $("#fw-ref", ov).value,
          rows: $$("tr[data-t]", ov).map(tr => ({
            t: tr.dataset.t,
            k: $(".fw-k", tr).value,
            m: $(".fw-m", tr).value,
            mf: $(".fw-mf", tr).value,
            mt: $(".fw-mt", tr).value
          }))
        })
      }
    ],
    {
      wide: true,
      onOpen: ov =>
        $$("tr[data-t]", ov).forEach(tr => {
          $(".fw-m", tr).onchange = () => fillM(tr);
        })
    }
  );
  if (!r) {
    resetProject();
    renderProjet();
    return;
  }
  const spec = Object.fromEntries(r.rows.map(x => [x.t, x]));
  const ref = P.tables[r.ref];
  const refKey = spec[r.ref].k || keyCands(ref)[0].c;
  const refKeys = ref.rows.map(x => nk(x[refKey])).filter(Boolean);
  const refSet = new Set(refKeys);
  const refDup = refKeys.length - refSet.size;
  if (refDup > 0) {
    const go2 = await modal(
      T("Base de référence à lignes répétées", "Reference base has repeated IDs"),
      `<p>${T(`La base de référence « ${esc(r.ref)} » compte ${refDup} identifiant(s) répété(s) (${refKeys.length} lignes pour ${refSet.size} individus). La base fusionnée aurait alors plusieurs lignes par individu : choisissez plutôt comme référence une base avec une ligne par individu.`, `The reference base has ${refDup} repeated IDs.`)}</p>`,
      [
        { label: T("Revenir au choix", "Go back"), value: "back", primary: true },
        { label: T("Continuer quand même", "Continue anyway"), value: "go" }
      ]
    );
    if (go2 !== "go") return fusionWizard();
  }
  /* nouvelle colonne : les identifiants d'origine restent inchangés ; nom distinct si une colonne ID_fusion existe déjà dans les données */
  let KEY = "ID_fusion";
  while (P.order.some(n => P.tables[n].cols.includes(KEY) && !P.tables[n].__fusionKey)) KEY += "_DL";
  const report = [];
  for (const n of P.order) {
    const x = spec[n];
    const t = P.tables[n];
    if (!x || !x.k) {
      t.role = "autre";
      report.push({ n, ignored: true });
      continue;
    }
    let map = null;
    const ambig = new Set();
    if (x.m && x.mf && x.mt && P.tables[x.m]) {
      map = new Map();
      P.tables[x.m].rows.forEach(q => {
        const a = nk(q[x.mf]),
          b = nk(q[x.mt]);
        if (!a || !b) return;
        if (map.has(a) && map.get(a) !== b) ambig.add(a);
        else map.set(a, b);
      });
      ambig.forEach(a => map.delete(a));
    }
    let found = 0,
      miss = 0,
      empty = 0,
      nAmb = 0;
    const orphans = new Set(),
      ambIds = new Set();
    t.rows.forEach(row => {
      let k = nk(row[x.k]);
      if (!k) {
        empty++;
        row[KEY] = null;
        return;
      }
      if (map) {
        if (ambig.has(k)) {
          nAmb++;
          ambIds.add(String(row[x.k]));
          row[KEY] = null;
          return;
        }
        k = map.get(k) ?? null;
      }
      if (k && (n === r.ref || refSet.has(k))) found++;
      else {
        miss++;
        orphans.add(String(row[x.k]));
      }
      row[KEY] = k;
    });
    if (!t.cols.includes(KEY)) t.cols = [KEY, ...t.cols];
    t.__fusionKey = true;
    const keysT = t.rows.map(q => q[KEY]).filter(Boolean);
    const setT = new Set(keysT);
    const uniq = setT.size;
    const refHit = n === r.ref ? refSet.size : [...refSet].filter(k => setT.has(k)).length; /* ensemble : linéaire (et non quadratique) */
    report.push({
      n,
      k: x.k,
      via: map ? x.m : "",
      rows: t.rows.length,
      found,
      miss,
      empty,
      orphans: [...orphans].slice(0, 30),
      nOrph: orphans.size,
      uniq,
      refHit,
      refN: refSet.size,
      dup: keysT.length - setT.size,
      ambig: [...ambIds].slice(0, 30),
      nAmb,
      ambMap: ambig.size
    });
  }
  P.cible = r.ref;
  P.cle = KEY;
  P.name = T("Fusion : ", "Merge: ") + r.ref;
  P.fusionReport = report;
  finalizeProject();
  P.order.forEach(n => {
    if (n !== P.cible && P.tables[n].key && !spec[n]?.k) P.tables[n].role = "autre";
  });
  TK = null;
  afterLoad();
  showFusionReport();
}
function showFusionReport() {
  const R = P.fusionReport || [];
  if (!R.length) return;
  modal(
    T("Résultat de l'appariement", "Matching result"),
    `<table class="data"><thead><tr><th>Base</th><th>${T("Identifiant", "ID")}</th><th>${T("Lignes", "Rows")}</th><th>${T("Appariées", "Matched")}</th><th>${T("Orphelines", "Orphans")}</th><th>${T("Sans identifiant", "No ID")}</th><th>${T("Individus de la référence retrouvés", "Reference individuals found")}</th><th>${T("Rôle", "Role")}</th></tr></thead><tbody>
    ${R.some(x => !x.ignored && !P.tables[x.n]) ? `<tr><td colspan="8" class="small muted">${T(`Les tables d'origine ne sont plus actives : elles sont gardées dans la version ${esc(((P.dv || {}).list || []).map(v => v.id || v.name).find(Boolean) || "V1")} (Mes projets › versions des données). Le résultat ci-dessous est celui de l'appariement initial.`, "Source tables are archived in an earlier data version; below is the initial matching result.")}</td></tr>` : ""}${R.map(
      x =>
        x.ignored
          ? `<tr class="muted"><td>${esc(x.n)}</td><td colspan="7">${T("ignorée", "ignored")}</td></tr>`
          : `<tr><td><b>${esc(x.n)}</b></td><td><code>${esc(x.k)}</code>${x.via ? ` ${T("via", "via")} ${esc(x.via)}` : ""}</td><td class="r">${x.rows}</td><td class="r">${x.found} (${fmtPct(x.found, x.rows, 0)} %)</td><td class="r ${x.miss ? "hlr" : ""}">${x.miss}</td><td class="r">${x.empty}</td><td class="r">${x.refHit} / ${x.refN} (${fmtPct(x.refHit, x.refN, 0)} %)</td><td>${esc(ROLE_TXT()[(P.tables[x.n] || {}).role] || "")}</td></tr>
      ${x.nOrph ? `<tr><td></td><td colspan="7" class="muted small">${T("Identifiants orphelins", "Orphan IDs")} (${x.nOrph}) : ${x.orphans.map(esc).join(", ")}${x.nOrph > 30 ? " …" : ""}</td></tr>` : ""}
      ${x.ambMap ? `<tr><td></td><td colspan="7" class="hlr small">⚠ ${T(`Table de correspondance ambiguë : ${x.ambMap} identifiant(s) associé(s) à plusieurs identifiants de référence ; ${x.nAmb} ligne(s) non appariée(s) par prudence`, `Ambiguous key table: ${x.ambMap} IDs map to several reference IDs; ${x.nAmb} row(s) left unmatched`)} : ${(x.ambig || []).map(esc).join(", ")}</td></tr>` : ""}
      ${x.dup ? `<tr><td></td><td colspan="7" class="small ${(P.tables[x.n] || {}).role === "cible" ? "hlr" : "muted"}">${(P.tables[x.n] || {}).role === "cible" ? "⚠ " + T(`${x.dup} identifiant(s) répété(s) dans la base de référence`, `${x.dup} repeated IDs in the reference`) : T(`${x.dup} ligne(s) supplémentaire(s) pour des identifiants déjà vus : base traitée comme table de détail (plusieurs lignes par individu), non jointe ligne à ligne ; à résumer par Contrôle de fusion › Agréger, ou à dédoublonner`, `${x.dup} repeated IDs: treated as a detail table`)}</td></tr>` : ""}`
    ).join("")}</tbody></table>
    ${P.modele ? `<p><b>${T("Étape suivante : onglet « Fusion : base unique » — associer chaque colonne du modèle à sa source, puis créer la base unique (une ligne par patient).", 'Next: "Merge: single base" tab — map each template column to its source, then create the single base.')}</b></p>` : ""}
    <p class="muted small">${T("Une base dont l'identifiant est unique est jointe ligne à ligne (rôle « source ») ; une base avec plusieurs lignes par individu (examens, prescriptions…) devient une table « détail », à résumer par Contrôle de fusion › Agréger. Étapes suivantes : Contrôle de fusion › Suggestions pour repérer les variables communes, puis Variables candidates pour choisir les variables à intégrer.", "Unique-ID bases are joined (source); repeated-ID bases become detail tables to aggregate. Next: Fusion control › Suggestions, then Candidate variables.")}</p>`,
    [
      ...(P.modele ? [{ label: T("Associer les colonnes du modèle", "Map the template columns"), value: "modele", primary: true }] : []),
      { label: T("Contrôler les variables communes", "Check shared variables"), value: "sugg", primary: !P.modele },
      { label: T("Fermer", "Close"), value: null }
    ],
    { wide: true }
  ).then(v => {
    if (v === "sugg") {
      CT.sub = "sugg";
      go("controle");
    }
    if (v === "modele") go("modele");
  });
}
/* ---------- Créer une base ou compléter une base existante ---------- */
async function createWizard() {
  const html = `<div class="seg" id="cw-seg"><button class="on" data-c="new">${T("Nouvelle base", "New base")}</button><button data-c="file">${T("Base ou modèle existant", "Existing base or template")}</button></div>
   <div id="cw-new"><label>${T("Nom de la base", "Base name")}<input id="cw-name" value="${T("Ma base", "My base")}"></label>
    <label>${T("Variables : une par ligne — nom ; type ; unité ; valeurs autorisées séparées par |", "Variables: one per line — name; type; unit; allowed values separated by |")}<textarea id="cw-vars" rows="9" class="code" style="white-space:pre">Age ; continue ; ans
Sexe ; binaire ; ; H|F
Poids ; continue ; kg
Diabete ; binaire ; ; Oui|Non
Lactate ; continue ; mmol/L
Date_chirurgie ; date
Type_chirurgie ; catégorielle ; ; Urgente|Programmée</textarea></label>
    <p class="muted small">${T("Types : continue, binaire, catégorielle, ordinale, date, identifiant, texte. L'identifiant ID est ajouté automatiquement. Vous pourrez compléter les libellés et les motifs de reconnaissance dans l'onglet Dictionnaire.", "Types: continue, binaire, catégorielle, ordinale, date, identifiant, texte. ID is added automatically.")}</p></div>
   <div id="cw-file" hidden><p>${T("Chargez un modèle de recueil (fichier d'en-têtes, éventuellement vide) ou une base incomplète, en XLSX ou CSV. Une feuille Dictionnaire, si elle existe, est reprise.", "Load a template (headers only) or an incomplete base.")}</p><input type="file" id="cw-f" accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,.json,.sav,.zsav,.dta"></div>`;
  let mode = "new";
  const r = await modal(
    T("Créer ou compléter une base", "Create or complete a base"),
    html,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Continuer", "Continue"),
        primary: true,
        value: ov => ({ mode, name: $("#cw-name", ov).value, vars: $("#cw-vars", ov).value, file: ($("#cw-f", ov).files || [])[0] })
      }
    ],
    {
      wide: true,
      onOpen: ov =>
        $$("#cw-seg button", ov).forEach(
          b =>
            (b.onclick = () => {
              mode = b.dataset.c;
              $$("#cw-seg button", ov).forEach(x => x.classList.toggle("on", x === b));
              $("#cw-new", ov).hidden = mode !== "new";
              $("#cw-file", ov).hidden = mode !== "file";
            })
        )
    }
  );
  if (!r) return;
  if (r.mode === "file") {
    if (!r.file) {
      toast(T("Aucun fichier choisi.", "No file chosen."), "warn");
      return;
    }
    await loadFiles([r.file], true);
  } else {
    resetProject();
    const NAT = {
      continue: "continue",
      continu: "continue",
      numerique: "continue",
      nombre: "continue",
      binaire: "binaire",
      oui_non: "binaire",
      nominale: "nominale",
      categorielle: "nominale",
      categoriel: "nominale",
      liste: "nominale",
      identification: "id",
      id: "id",
      identifiant: "id",
      ordinale: "ordinale",
      date: "date",
      texte: "texte"
    };
    const defs = r.vars
      .split(/\r?\n/)
      .map(l => l.split(/[;\t]/).map(x => x.trim()))
      .filter(x => x[0])
      .map(([v, ty, u, al]) => ({
        v: v.replace(/\s+/g, "_"),
        nat: NAT[norm(ty || "").replace(/[^a-z_]/g, "")] || "texte",
        u: u || null,
        al: al || null
      }));
    if (!defs.length) {
      toast(T("Aucune variable définie.", "No variable defined."), "err");
      return;
    }
    const rows = [];
    Object.defineProperty(rows, "__cols", { value: ["ID", ...defs.map(d => d.v)], enumerable: false });
    const name =
      (r.name || "Base")
        .trim()
        .replace(/[\\/?*[\]:]/g, " ")
        .slice(0, 31) || "Base";
    addTable(name, rows);
    P.cible = name;
    P.cle = "ID";
    P.name = r.name || name;
    mergeDico([
      { Feuille: name, Variable: "ID", Libelle_FR: T("Identifiant", "Identifier"), Nature: "id", Statut: "Saisie" },
      ...defs.map(d => ({
        Feuille: name,
        Variable: d.v,
        Libelle_FR: d.v.replace(/_/g, " "),
        Nature: d.nat,
        Unite: d.u,
        Valeurs_autorisees: d.al,
        Type: d.nat === "continue" ? "Nombre" : d.nat === "date" ? "Date" : d.al ? "Liste" : "Texte",
        Statut: "Saisie"
      }))
    ]);
    finalizeProject();
  }
  P.mode = "saisie";
  TK = null;
  afterLoad();
  SE.table = P.cible;
  SE.key = null;
  SE.scope = "missing";
  go("saisie");
  toast(
    T(
      "Base prête : ajoutez un enregistrement ou choisissez-en un, puis collez un texte, un tableau ou une image.",
      "Base ready: add or pick a record, then paste text, a table or an image."
    ),
    "ok",
    7000
  );
}
function afterLoad() {
  setBadge();
  updateNav();
  document.title = P.name + " — DatAR";
  if (isRegistered()) registreSave();
  renderProjet();
}
function settingsCard() {
  const s = SET;
  const o = (id, lab, html) => `<label>${lab}${html}</label>`;
  return `<details class="card" id="settings"><summary><b>${T("Réglages", "Settings")}</b> <span class="muted small">${T("langue, tests, décimales, palette, séparateur CSV", "language, tests, decimals, palette")}</span></summary><div class="form">
   ${o("st-lang", T("Langue de l'interface et des textes", "Language"), `<select id="st-lang">${LANGS.map(([v, l]) => `<option value="${v}" ${s.lang === v ? "selected" : ""}>${l}</option>`).join("")}</select>`)}
   ${o("st-welch", T("Comparaison de moyennes (groupes normaux)", "Mean comparison"), `<select id="st-welch"><option value="0" ${!s.welch ? "selected" : ""}>${T("Student / ANOVA si variances homogènes (Levene), sinon Welch", "Student/ANOVA if Levene ns, else Welch")}</option><option value="1" ${s.welch ? "selected" : ""}>${T("Welch toujours (t et ANOVA)", "Always Welch")}</option></select>`)}
   ${o("st-alpha", T("Seuil α", "α level"), `<input id="st-alpha" type="number" step="0.01" min="0.001" max="0.2" value="${s.alpha}">`)}
   ${o("st-dec", T("Décimales (moyennes, médianes)", "Decimals"), `<input id="st-dec" type="number" min="0" max="4" value="${s.dec}">`)}
   ${o("st-smd", T("Différence standardisée (SMD) dans les tableaux descriptifs", "SMD in descriptive tables"), `<select id="st-smd"><option value="0" ${!s.smd ? "selected" : ""}>${T("non", "no")}</option><option value="1" ${s.smd ? "selected" : ""}>${T("oui", "yes")}</option></select>`)}
   ${o("st-pal", T("Palette des figures", "Palette"), `<select id="st-pal"><option value="cvd" ${s.palette === "cvd" ? "selected" : ""}>${T("couleurs lisibles par les daltoniens", "colour-blind safe")}</option><option value="gray" ${s.palette === "gray" ? "selected" : ""}>${T("niveaux de gris (impression)", "greyscale")}</option></select>`)}
   ${o("st-font", T("Police des exports", "Export font"), `<select id="st-font">${["Arial", "Helvetica", "Times New Roman", "Calibri"].map(f => `<option ${s.font === f ? "selected" : ""}>${f}</option>`).join("")}</select>`)}
   ${o("st-sep", T("Séparateur des CSV exportés", "CSV separator"), `<select id="st-sep"><option value=";" ${s.csvSep === ";" ? "selected" : ""}>; (Excel français)</option><option value="," ${s.csvSep === "," ? "selected" : ""}>, (international)</option><option value="\t" ${s.csvSep === "\t" ? "selected" : ""}>${T("tabulation", "tab")}</option></select>`)}
   ${o("st-reg", T("Mémoriser les fiches projet dans ce navigateur (aucune donnée de patient)", "Remember project sheets in this browser"), `<select id="st-reg"><option value="1" ${s.registre !== false ? "selected" : ""}>${T("oui", "yes")}</option><option value="0" ${s.registre === false ? "selected" : ""}>${T("non", "no")}</option></select>`)}</div></details>`;
}
function bindSettings() {
  const b = (id, k, f) => {
    const e = $("#" + id);
    if (e)
      e.onchange = () => {
        SET[k] = f(e.value);
        if (k === "lang") {
          if (typeof APPCFG !== "undefined") {
            APPCFG.lang = SET.lang;
            appcfgSave();
            applyHeader();
          }
          buildNav();
          renderCurrent();
        }
      };
  };
  b("st-lang", "lang", v => v);
  b("st-welch", "welch", v => v === "1");
  b("st-alpha", "alpha", v => Math.min(0.2, Math.max(0.001, +v || 0.05)));
  b("st-dec", "dec", v => Math.max(0, Math.min(4, +v | 0)));
  b("st-smd", "smd", v => v === "1");
  b("st-pal", "palette", v => v);
  b("st-font", "font", v => v);
  b("st-sep", "csvSep", v => v);
  b("st-reg", "registre", v => v === "1");
}
/* ---------- Jeu de démonstration synthétique (aucune donnée réelle) ---------- */
function demoProject() {
  const r = S.rng(20240101);
  const N = 160;
  const nr = () => {
    let u = 0,
      v = 0;
    while (!u) u = r();
    v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const pick = (a, w) => {
    const x = r() * w.reduce((s, y) => s + y, 0);
    let c = 0;
    for (let i = 0; i < a.length; i++) {
      c += w[i];
      if (x <= c) return a[i];
    }
    return a[a.length - 1];
  };
  const cible = [],
    src = [],
    det = [],
    suivi = [];
  for (let i = 1; i <= N; i++) {
    const id = "DEMO-" + String(i).padStart(4, "0");
    const grp = pick(["Communautaire", "Nosocomiale"], [0.6, 0.4]);
    const age = Math.round(62 + 15 * nr());
    const sexe = pick(["H", "F"], [0.55, 0.45]);
    const poids = Math.round(75 + 14 * nr());
    const taille = Math.round(170 + 9 * nr());
    const lac = Math.max(0.5, Math.round((2 + (grp === "Nosocomiale" ? 0.8 : 0) + 1.3 * Math.abs(nr())) * 10) / 10);
    const choc = r() < (lac > 3 ? 0.55 : 0.2) ? "Oui" : "Non";
    const ad = r() < (grp === "Nosocomiale" ? 0.62 : 0.82) ? "Oui" : "Non";
    const dc = r() < 0.05 + (choc === "Oui" ? 0.2 : 0) + (ad === "Non" ? 0.1 : 0) ? "Oui" : "Non";
    const d0 = new Date(2024, 0, 1 + Math.floor(r() * 365));
    const dur = Math.max(2, Math.round(Math.exp(2.4 + 0.6 * nr())));
    const lac1 = Math.max(0.4, Math.round((lac * (grp === "Nosocomiale" ? 0.85 : 0.7) + 0.5 * nr()) * 10) / 10),
      lac3 = Math.max(0.3, Math.round((lac1 * (ad === "Oui" ? 0.7 : 0.9) + 0.4 * nr()) * 10) / 10);
    cible.push({
      ID: id,
      Groupe: grp,
      Age: age,
      Sexe: sexe,
      Poids: r() < 0.15 ? null : poids,
      Taille: r() < 0.2 ? null : taille,
      IMC: null,
      Lactate: r() < 0.1 ? null : lac,
      Lactate_J1: r() < 0.12 ? null : lac1,
      Lactate_J3: r() < 0.25 ? null : lac3,
      Choc_septique: choc,
      Adequation: ad,
      Duree_sejour_j: dur,
      Deces_J28: dc,
      Date_chirurgie: isoDate(d0),
      Score_gravite: r() < 0.7 ? null : Math.round(30 + 12 * nr())
    });
    const s0 = Math.max(0, Math.round(4 + (choc === "Oui" ? 3 : 0) + 2 * nr()));
    const u = nr();
    for (const j of [0, 1, 3, 7]) {
      if (j > 0 && r() < (0.08 * j) / 3) break;
      const sofa = Math.max(0, Math.round(s0 - j * (ad === "Oui" ? 0.55 : 0.3) + u + 1.2 * nr()));
      suivi.push({ ID: id, Jour: j, SOFA: sofa, Ventilation: sofa >= 6 ? (r() < 0.75 ? "Oui" : "Non") : r() < 0.15 ? "Oui" : "Non" });
    }
    const ageSrc = r() < 0.92 ? age : age + (r() < 0.5 ? 1 : -1) * (1 + Math.floor(r() * 3));
    const lacSrc = lac == null ? null : r() < 0.85 ? lac : Math.round((lac + 0.6 * nr()) * 10) / 10;
    src.push({
      ID: id,
      Age_source: ageSrc,
      Sexe_source: r() < 0.98 ? sexe : sexe === "H" ? "F" : "H",
      Lactate_max_24h: r() < 0.25 ? null : lacSrc,
      Noradrenaline: choc === "Oui" ? (r() < 0.9 ? "Oui" : "Non") : r() < 0.1 ? "Oui" : "Non",
      Creatinine_T0: Math.round(Math.exp(4.4 + 0.45 * nr()))
    });
    const ng = 1 + Math.floor(r() * 3);
    for (let k = 0; k < ng; k++)
      det.push({
        ID: id,
        Germe: pick(
          [
            "E. coli",
            "Enterococcus faecalis",
            "Klebsiella pneumoniae",
            "Bacteroides fragilis",
            "Candida albicans",
            "Streptococcus anginosus"
          ],
          [5, 3, 2, 2, 1.5, 1.5]
        ),
        Resistance: pick(["S", "BLSE", "Autre R"], [7, 1.5, 1]),
        Delai_h: Math.round(Math.abs(24 + 20 * nr()))
      });
  }
  /* Suivi à J90 (tirage séparé : les autres variables de démonstration restent identiques) : décès avant J28 cohérent avec Deces_J28 */
  const r2 = S.rng(20240202);
  cible.forEach(x => {
    let t, dc90;
    if (x.Deces_J28 === "Oui") {
      t = 1 + Math.floor(r2() * 27);
      dc90 = "Oui";
    } else if (r2() < 0.12 + (x.Choc_septique === "Oui" ? 0.12 : 0)) {
      t = 29 + Math.floor(r2() * 61);
      dc90 = "Oui";
    } else if (r2() < 0.12) {
      t = 29 + Math.floor(r2() * 61);
      dc90 = "Non";
    } else {
      t = 90;
      dc90 = "Non";
    }
    x.Suivi_j = t;
    x.Deces_J90 = dc90;
    const dd = new Date(x.Date_chirurgie + "T00:00:00");
    dd.setDate(dd.getDate() + t);
    x.Date_dernieres_nouvelles = isoDate(dd);
  });
  addTable("Recueil", cible);
  addTable("Source_monitorage", src);
  addTable("Microbiologie", det);
  addTable("Suivi", suivi);
  P.name = T("Démonstration (données synthétiques)", "Demo (synthetic data)");
  P.fiche = demoFiche();
  P.cible = "Recueil";
  P.cle = "ID";
  P.tables.Source_monitorage.role = "source";
  P.tables.Microbiologie.role = "detail";
  P.tables.Suivi.role = "detail";
  const D = (Feuille, Variable, Libelle_FR, Nature, x = {}) =>
    Object.assign(
      Object.fromEntries(DICO_COLS.map(k => [k, null])),
      { Feuille, Variable, Libelle_FR, Nature, Type: Nature === "continue" ? "numérique" : "texte", Statut: "Saisie" },
      x
    );
  mergeDico([
    D("Recueil", "ID", "Identifiant", "id"),
    D("Recueil", "Groupe", "Type d'infection", "nominale", { Valeurs_autorisees: "Communautaire|Nosocomiale" }),
    D("Recueil", "Age", "Âge", "continue", { Unite: "ans", Min_plausible: 18, Max_plausible: 105, Motifs_reconnaissance: "âgé de; age" }),
    D("Recueil", "Sexe", "Sexe", "binaire", { Valeurs_autorisees: "H|F" }),
    D("Recueil", "Poids", "Poids", "continue", { Unite: "kg", Min_plausible: 30, Max_plausible: 250 }),
    D("Recueil", "Taille", "Taille", "continue", { Unite: "cm", Min_plausible: 120, Max_plausible: 220 }),
    D("Recueil", "IMC", "Indice de masse corporelle", "continue", {
      Unite: "kg/m²",
      Statut: "Calculée",
      Regle_derivation: "Poids / (Taille/100)²"
    }),
    D("Recueil", "Lactate", "Lactate à J0", "continue", { Unite: "mmol/L", Min_plausible: 0.2, Max_plausible: 25 }),
    D("Recueil", "Lactate_J1", "Lactate à J1", "continue", { Unite: "mmol/L", Min_plausible: 0.2, Max_plausible: 25 }),
    D("Recueil", "Lactate_J3", "Lactate à J3", "continue", { Unite: "mmol/L", Min_plausible: 0.2, Max_plausible: 25 }),
    D("Recueil", "Choc_septique", "Choc septique", "binaire", { Valeurs_autorisees: "Oui|Non" }),
    D("Recueil", "Adequation", "Antibiothérapie probabiliste adéquate", "binaire", { Valeurs_autorisees: "Oui|Non" }),
    D("Recueil", "Duree_sejour_j", "Durée de séjour", "continue", { Unite: "j", Min_plausible: 0, Max_plausible: 365 }),
    D("Recueil", "Deces_J28", "Décès à J28", "binaire", { Valeurs_autorisees: "Oui|Non", Objectif_protocole: "Critère secondaire" }),
    D("Recueil", "Date_chirurgie", "Date de la chirurgie (J0)", "date"),
    D("Recueil", "Suivi_j", "Durée de suivi jusqu'au décès ou aux dernières nouvelles", "continue", {
      Unite: "j",
      Min_plausible: 0,
      Max_plausible: 365
    }),
    D("Recueil", "Deces_J90", "Décès à J90", "binaire", { Valeurs_autorisees: "Oui|Non", Objectif_protocole: "Critère secondaire" }),
    D("Recueil", "Date_dernieres_nouvelles", "Date du décès ou des dernières nouvelles", "date"),
    D("Recueil", "Score_gravite", "Score de gravité", "continue", {
      Min_plausible: 0,
      Max_plausible: 160,
      Lieu_recueil_suggere: "Dossier de réanimation"
    }),
    D("Source_monitorage", "Age_source", "Âge (source)", "continue", { Unite: "ans" }),
    D("Source_monitorage", "Lactate_max_24h", "Lactate maximal sur 24 h", "continue", { Unite: "mmol/L" }),
    D("Source_monitorage", "Noradrenaline", "Noradrénaline", "binaire", { Valeurs_autorisees: "Oui|Non" }),
    D("Source_monitorage", "Creatinine_T0", "Créatinine à T0", "continue", { Unite: "µmol/L" }),
    D("Microbiologie", "Germe", "Micro-organisme", "nominale"),
    D("Microbiologie", "Resistance", "Phénotype de résistance", "nominale"),
    D("Microbiologie", "Delai_h", "Délai de rendu", "continue", { Unite: "h" }),
    D("Suivi", "Jour", "Jour de suivi", "ordinale", { Unite: "j", Valeurs_autorisees: "0|1|3|7" }),
    D("Suivi", "SOFA", "Score SOFA", "continue", { Min_plausible: 0, Max_plausible: 24 }),
    D("Suivi", "Ventilation", "Ventilation mécanique", "binaire", { Valeurs_autorisees: "Oui|Non" })
  ]);
  P.mappings = [
    {
      id: "A01",
      cible: "Age",
      source: "Source_monitorage",
      col: "Age_source",
      type: "continue",
      tol: 1,
      unite: "ans",
      desc: T("Âge du recueil vs âge de la source", "Age vs source age")
    },
    {
      id: "A02",
      cible: "Lactate",
      source: "Source_monitorage",
      col: "Lactate_max_24h",
      type: "continue",
      tol: 0.3,
      unite: "mmol/L",
      desc: T("Lactate J0 vs lactate maximal 24 h (définitions différentes : écarts attendus)", "Lactate J0 vs max 24 h")
    },
    {
      id: "A03",
      cible: "Choc_septique",
      source: "Source_monitorage",
      col: "Noradrenaline",
      type: "binaire",
      tol: null,
      desc: T("Choc septique vs noradrénaline", "Septic shock vs norepinephrine")
    }
  ];
  P.protocole = [
    {
      Rubrique: T("Objectif principal", "Primary aim"),
      Contenu: T(
        "Jeu synthétique pour découvrir l'application : décrire l'adéquation de l'antibiothérapie et son lien avec le décès à J28.",
        "Synthetic data to discover the app."
      )
    }
  ];
}

/* ---------- Exports ---------- */
function renderExports() {
  const host = $("#v-exports");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const card = (t, d, btns) => `<div class="card"><h3>${t}</h3><p class="muted">${d}</p><div class="res-bar">${btns}</div></div>`;
  host.innerHTML = `<p class="lead">${T("Les exports reprennent l'état actuel du projet : valeurs complétées, dictionnaire, journal des modifications, décisions de contrôle de fusion. Le classeur complet contient aussi l'état de l'application (feuilles _ETAT_APP) : rechargez-le dans l'onglet Projet pour reprendre le travail.", "Exports reflect the current state; the full workbook can be reloaded to resume work.")}</p>
   <div class="cards">${card(T("Tout exporter (un seul fichier)", "Export everything (one file)"), T("Archive ZIP : classeur complet (rechargeable), scripts R et Python de toutes les analyses, textes Méthodes et Résultats, plan d'analyse, dictionnaire et journal. Un seul téléchargement : utile dans un cadre intégré (artefact) où chaque téléchargement demande une autorisation.", "ZIP: full workbook, R and Python scripts, Methods and Results texts, analysis plan, dictionary and log, in one download."), `<button class="btn pri" id="ex-every">${T("Tout exporter", "Export everything")}</button>`)}
     ${card(T("Classeur complet (XLSX)", "Full workbook"), T("Toutes les tables, Dictionnaire, Listes, Validation_fusion, Journal_modifications, Concordance, Protocole, Meta, _PROJET, état de l'application.", "All sheets plus dictionary, log and state."), `<button class="btn pri" id="ex-all">${T("Télécharger", "Download")}</button>`)}
     ${card(T("Une feuille par fichier", "One sheet per file"), T("Archive ZIP contenant un fichier par table, plus le dictionnaire (et le journal en CSV).", "ZIP with one file per table plus the dictionary."), `<button class="btn" id="ex-zx">ZIP XLSX</button><button class="btn" id="ex-zc">ZIP CSV</button>`)}
     ${card(T("Une table en CSV", "One table as CSV"), T("Séparateur selon les réglages, encodage UTF-8 avec BOM (ouverture directe dans Excel).", "UTF-8 with BOM."), `<select id="ex-one-t" aria-label="${T("Table à exporter", "Table to export")}">${P.order.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("")}<option value="__dico">Dictionnaire</option><option value="__log">Journal_modifications</option></select><button class="btn" id="ex-one">CSV</button>`)}
     ${card(T("Base fusionnée (une ligne par individu)", "Merged base (one row per individual)"), T("Table cible + toutes les tables « source » jointes par l'identifiant (colonnes homonymes préfixées par le nom de la table). Les tables « détail » sont à résumer d'abord (Contrôle de fusion › Agréger).", "Target joined with all source tables."), `<button class="btn" id="ex-mx">XLSX</button><button class="btn" id="ex-mc">CSV</button>`)}
          ${card(T("Dictionnaire des variables", "Data dictionary"), `${P.dico.length} ${T("entrées", "entries")}.`, `<button class="btn" id="ex-dx">XLSX</button><button class="btn" id="ex-dc">CSV</button>`)}</div>
   <div class="card"><h3>${T("Journal des modifications", "Change log")} <span class="muted">(${P.log.length})</span></h3>
     ${
       P.log.length
         ? `<div class="scroll" style="max-height:380px"><table class="data"><thead><tr><th>Date</th><th>Table</th><th>${T("Clé", "Key")}</th><th>Variable</th><th>${T("Avant", "Before")}</th><th>${T("Après", "After")}</th><th>Source</th><th>Note</th><th></th></tr></thead><tbody>
       ${P.log
         .slice()
         .reverse()
         .slice(0, 300)
         .map(
           (l, j) =>
             `<tr><td class="muted">${esc(String(l.Date).replace("T", " ").slice(0, 16))}</td><td>${esc(l.Table)}</td><td>${esc(l.Cle)}</td><td>${esc(l.Variable)}</td><td>${esc(l.Ancienne_valeur)}</td><td><b>${esc(l.Nouvelle_valeur)}</b></td><td>${esc(l.Source)}</td><td class="muted small">${esc(l.Note || "")}</td><td>${l.Source === "Annulation" ? "" : `<button class="btn xs" data-u="${P.log.length - 1 - j}">${T("annuler", "undo")}</button>`}</td></tr>`
         )
         .join("")}</tbody></table></div>`
         : `<p class="muted">${T("Aucune modification pour l'instant.", "No edits yet.")}</p>`
     }</div>`;
  $("#ex-every").onclick = exportEverything;
  $("#ex-all").onclick = exportAll;
  $("#ex-zx").onclick = () => exportZip("xlsx");
  $("#ex-zc").onclick = () => exportZip("csv");
  $("#ex-one").onclick = () => {
    const n = $("#ex-one-t", host).value;
    if (n === "__dico") download("Dictionnaire.csv", csvOf(P.dico, DICO_COLS), "text/csv");
    else if (n === "__log")
      download(
        "Journal_modifications.csv",
        csvOf(P.log, ["Date", "Table", "Cle", "Variable", "Ancienne_valeur", "Nouvelle_valeur", "Source", "Note"]),
        "text/csv"
      );
    else download(slug(n) + ".csv", csvOf(P.tables[n].rows, P.tables[n].cols, n), "text/csv");
  };
  $("#ex-dx").onclick = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetFromRows(P.dico, DICO_COLS), "Dictionnaire");
    download(slug(projName()) + "_dictionnaire.xlsx", wbBlob(wb));
  };
  /* base fusionnée : recueil + colonnes des sources jointes, sauf les variables écartées (Variables candidates) et celles déjà ajoutées au recueil */
  const merged = () => {
    const d = getData(P.cible);
    const added = new Set(
      P.tables[P.cible].cols
        .map(c => {
          const e = dico(P.cible, c);
          return e && /^Ajoutée depuis /.test(String(e.Statut || "")) ? String(e.Source || "") + ":" + c : null;
        })
        .filter(Boolean)
    );
    const keep = d.vars.filter(v => v.table === P.cible || (!P.ecartees[v.table + ":" + v.col] && !added.has(v.table + ":" + v.col)));
    const cols = keep.map(v => v.id);
    const ex = d.vars.length - keep.length;
    if (ex)
      toast(
        T(`${ex} variable(s) de source exclue(s) (écartée(s) ou déjà ajoutée(s) au recueil).`, `${ex} source variable(s) excluded.`),
        "info"
      );
    return { rows: d.rows, cols };
  };
  $("#ex-mx").onclick = () => {
    const m = merged();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetFromRows(m.rows, m.cols, P.cible), "Base_fusionnee");
    XLSX.utils.book_append_sheet(wb, sheetFromRows(P.dico, DICO_COLS), "Dictionnaire");
    download(slug(projName()) + "_base_fusionnee.xlsx", wbBlob(wb));
  };
  $("#ex-mc").onclick = () => {
    const m = merged();
    download(slug(projName()) + "_base_fusionnee.csv", csvOf(m.rows, m.cols, P.cible), "text/csv");
  };
  $("#ex-dc").onclick = () => download(slug(projName()) + "_dictionnaire.csv", csvOf(P.dico, DICO_COLS), "text/csv");
  $$("[data-u]", host).forEach(
    b =>
      (b.onclick = () => {
        const l = P.log[+b.dataset.u];
        const t = P.tables[l.Table];
        if (!t) return;
        const i = t.rows.findIndex(r => String(r[t.key || P.cle]) === String(l.Cle));
        if (i < 0) {
          toast(T("Enregistrement introuvable.", "Record not found."), "err");
          return;
        }
        const cur = t.rows[i][l.Variable];
        if (String(cur ?? "") !== String(l.Nouvelle_valeur ?? "")) {
          toast(
            T(
              "La valeur a été modifiée depuis : annulez d'abord la modification la plus récente.",
              "Value changed since: undo the latest edit first."
            ),
            "warn"
          );
          return;
        }
        setCell(
          l.Table,
          i,
          l.Variable,
          l.Ancienne_valeur === "" ? null : l.Ancienne_valeur,
          "Annulation",
          T("annule la modification du ", "undoes edit of ") + l.Date
        );
        renderExports();
      })
  );
}
/** « Tout exporter » (P22) : un seul fichier ZIP, pour limiter le nombre de téléchargements (cadres intégrés). */
async function exportEverything() {
  const blob = await busy(T("Préparation de l'archive complète", "Building the full archive"), async p => {
    const z = new JSZip();
    const base = slug(projName());
    await p.tick(0.1, T("Classeur complet", "Full workbook"));
    const wb = buildWorkbook();
    z.file(base + "_complet.xlsx", wbBlob(wb));
    const its = (P.items || []).filter(it => it.type !== "manual" && it.ftype !== "manual" && !it.sensTable);
    if (its.length) {
      await p.tick(0.5, T("Scripts R et Python", "R and Python scripts"));
      try {
        z.file("scripts/" + base + "_analyses.R", scriptFor(its, "R"));
        z.file("scripts/" + base + "_analyses.py", scriptFor(its, "py"));
      } catch (e) {
        console.warn(e);
        z.file("scripts/ERREUR.txt", String(e.message || e));
      }
    }
    await p.tick(0.75, T("Textes", "Texts"));
    const defs = typeof defItems === "function" ? defItems() : [];
    const txt = [];
    try {
      if (defs.length) {
        txt.push("# " + T("Méthodes", "Methods"), "", methodsText(defs), "", "# " + T("Résultats", "Results"), "", resultsText(defs));
      }
    } catch (e) {
      txt.push(String(e.message || e));
    }
    if (txt.length) z.file("textes/" + base + "_methodes_resultats.md", txt.join("\n"));
    try {
      const v = typeof sapLast === "function" ? sapLast() : null;
      if (v) z.file("plan_analyse/" + base + "_plan_v" + v.n + ".md", sapMD(v));
    } catch (e) {
      console.warn(e);
    }
    z.file("Dictionnaire.csv", csvOf(P.dico, DICO_COLS));
    z.file(
      "Journal_modifications.csv",
      csvOf(P.log, ["Date", "Table", "Cle", "Variable", "Ancienne_valeur", "Nouvelle_valeur", "Source", "Note"])
    );
    z.file(
      "LISEZMOI.txt",
      T(
        `Export complet du projet ${projName()} (${nowISO()}).\n- ${base}_complet.xlsx : rechargez-le dans l'onglet Projet pour reprendre le travail.\n- scripts/ : placez les scripts à côté du classeur complet, puis exécutez-les.\n- textes/ : Méthodes et Résultats des résultats définitifs.\n- plan_analyse/ : dernière version figée du plan.\nNe contient pas la table de correspondance de pseudonymisation (fichier CONFIDENTIEL à part).`,
        `Full export of ${projName()}.`
      )
    );
    await p.tick(0.9, T("Compression", "Compressing"));
    return z.generateAsync({ type: "blob", compression: "DEFLATE" });
  });
  if (!blob) return;
  const fn = slug(projName()) + "_tout.zip";
  const ok = await download(fn, blob);
  if (ok !== false) {
    markSaved();
    if (P.fiche) ficheEvent(T("Export complet (archive ZIP) : ", "Full export (ZIP): ") + fn);
  }
}
