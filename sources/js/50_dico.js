// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Dictionnaire des variables (édition, contrôle) et variables non
   collectées (lieux de recueil, grille de recueil, réimport).
   ===================================================================== */
const DC = { feuille: "", statut: "", q: "", orig: "", sel: new Set(), cf: {}, sort: null };
/** Libellés lisibles des colonnes du dictionnaire (les noms techniques restent ceux du fichier exporté). */
const DICO_LAB = () => ({
  Feuille: T("Feuille", "Sheet"),
  Variable: "Variable",
  Libelle_FR: T("Libellé FR", "Label FR"),
  Libelle_EN: T("Libellé EN", "Label EN"),
  Description: T("Définition", "Definition"),
  Nature: T("Type de mesure", "Measure type"),
  Unite: T("Unité", "Unit"),
  Valeurs_autorisees: T("Valeurs autorisées", "Allowed values"),
  Min_plausible: T("Min plausible", "Plausible min"),
  Max_plausible: T("Max plausible", "Plausible max"),
  Source: "Source",
  Regle_derivation: T("Règle de dérivation", "Derivation rule"),
  Statut: T("Statut", "Status"),
  Lieu_recueil_suggere: T("Lieu de recueil suggéré", "Suggested data source"),
  Objectif_protocole: T("Objectif du protocole", "Protocol objective"),
  Motifs_reconnaissance: T("Motifs de reconnaissance", "Recognition patterns"),
  Commentaire: T("Commentaire", "Comment")
});
/** Changement de nature par l'utilisateur (Dictionnaire ou Explorateur) : le type est alors vérifié, le commentaire « à vérifier » disparaît,
 *  et le changement est inscrit au journal des résultats ; tous les écrans relisent la nature dans le dictionnaire. */
function dicoNatureSet(d, old, where) {
  if (!d) return;
  if (d.Commentaire === TYPE_CHK) d.Commentaire = null;
  if (d.Statut === "Inférée") d.Statut = "Vérifiée";
  if (old !== d.Nature && typeof resLog === "function")
    resLog(
      T(
        `${where} : nature de ${d.Feuille}.${d.Variable} : ${MESURES[old] || old || "—"} → ${MESURES[d.Nature] || d.Nature}`,
        `${where}: measure type of ${d.Feuille}.${d.Variable} changed`
      )
    );
}
function renderDico() {
  const host = $("#v-dico");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const feuilles = [...new Set(P.dico.map(d => d.Feuille))];
  const statuts = [...new Set(P.dico.map(d => d.Statut || ""))];
  /* § 4.2 : filtre par origine (modèle, hors modèle, calculée) */
  const origOf = d =>
    d.Regle_derivation || /calcul|dériv|deriv/i.test(String(d.Statut || "")) || (P.calcs || []).some(c => c.name === d.Variable)
      ? "calc"
      : /hors/i.test(String(d.Statut || ""))
        ? "hors"
        : /mod[eè]le|template|recueil/i.test(String(d.Statut || "") + " " + String(d.Source || ""))
          ? "modele"
          : "autre";
  const rows = P.dico.filter(
    d =>
      (!DC.feuille || d.Feuille === DC.feuille) &&
      (!DC.statut || (d.Statut || "") === DC.statut) &&
      (!DC.orig || origOf(d) === DC.orig) &&
      (!DC.q || norm(Object.values(d).join(" ")).includes(norm(DC.q)))
  );
  const rowsF = cfApply(rows, DC.cf, dcVal); /* tri d'affichage seulement : l'ordre du dictionnaire exporté ne change pas */
  const rowsS = DC.sort
    ? rowsF.slice().sort((a, b) => {
        const x = cfKey(dcVal(a, DC.sort.c)),
          y = cfKey(dcVal(b, DC.sort.c));
        if (x === CF_EMPTY) return 1;
        if (y === CF_EMPTY) return -1;
        return x.localeCompare(y, "fr", { numeric: true }) * DC.sort.dir;
      })
    : rowsF;
  const edit = [
    "Libelle_FR",
    "Libelle_EN",
    "Description",
    "Nature",
    "Unite",
    "Valeurs_autorisees",
    "Min_plausible",
    "Max_plausible",
    "Source",
    "Regle_derivation",
    "Statut",
    "Lieu_recueil_suggere",
    "Objectif_protocole",
    "Motifs_reconnaissance",
    "Commentaire"
  ];
  const DI = P.dicoImport;
  const nChk = P.dico.filter(d => d.Commentaire === TYPE_CHK).length;
  host.innerHTML = `<div class="kpis" id="dc-kpis">${dicoKpisHTML()}</div>${nChk ? `<p class="warnd small" style="padding:6px 10px">${T(`Types à vérifier : ${nChk} variable(s) à codes entiers peu nombreux ont été typées catégorielle ou ordinale plutôt que continue. Vérifiez la colonne « Type de mesure » : le signalement disparaît dès que vous la changez (ici ou dans l'Explorateur), ou quand vous la confirmez par l'édition en masse. <button class="btn xs" id="dc-chk">Afficher ces variables</button>`, `Types to check: ${nChk} variable(s). Changing or confirming the measure type clears the flag.`)}</p>` : ""}
   ${DI && (DI.orphans || []).length ? `<details class="checks"><summary>${T(`Dernier import : ${DI.orphans.length} entrée(s) sans colonne de données, non créées`, `Last import: ${DI.orphans.length} entr(ies) without data column`)}</summary><p class="small">${DI.orphans.map(esc).join(" · ")}</p>${(DI.ignored || []).length ? `<p class="muted small">${T("Colonnes du fichier ignorées : ", "Ignored file columns: ")}${DI.ignored.map(esc).join(", ")}</p>` : ""}</details>` : ""}
   <div class="toolbar"><label>${T("Feuille", "Sheet")}<select id="dc-f"><option value="">${T("toutes", "all")}</option>${feuilles.map(f => `<option ${f === DC.feuille ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label>
   <label>${T("Statut", "Status")}<select id="dc-s"><option value="">${T("tous", "all")}</option>${statuts.map(f => `<option ${f === DC.statut ? "selected" : ""}>${esc(f)}</option>`).join("")}</select></label>
   <label>${T("Origine", "Origin")}<select id="dc-o"><option value="">${T("toutes", "all")}</option>${[
     ["modele", T("variables du modèle", "template variables")],
     ["hors", T("hors modèle", "outside template")],
     ["calc", T("calculées", "calculated")],
     ["autre", T("autres", "other")]
   ]
     .map(([k, l]) => `<option value="${k}" ${DC.orig === k ? "selected" : ""}>${l}</option>`)
     .join("")}</select></label>
   <input type="search" id="dc-q" placeholder="${T("Rechercher", "Search")}" value="${esc(DC.q)}">
   <button class="btn sm" id="dc-add">+ ${T("variable", "variable")}</button><label class="btn sm" tabindex="0" role="button">${T("Importer un dictionnaire…", "Import a dictionary…")}<input type="file" id="dc-imp" accept=".xlsx,.xls,.csv,.tsv,.txt,.ods,.json" hidden></label><button class="btn sm" id="dc-csv">${T("Exporter le dictionnaire (CSV)", "Export dictionary (CSV)")}</button><button class="btn sm" id="dc-xlsx">${T("Exporter (XLSX)", "Export (XLSX)")}</button>${colFitBtns("dc")}</div>
   <div class="toolbar dc-bulk"><b>${T("Édition en masse", "Bulk edit")}</b> <span class="muted small" id="dc-nsel">${DC.sel.size} ${T("variable(s) cochée(s)", "variable(s) ticked")}</span>
     <button class="btn xs" id="dc-all">${T("cocher les lignes affichées", "tick shown rows")}</button><button class="btn xs" id="dc-none">${T("décocher", "untick")}</button>
     <label>${T("Type de mesure", "Measure type")}<select id="dc-bn"><option value="">—</option>${Object.entries(MESURES)
       .map(([k, v]) => `<option value="${k}">${v}</option>`)
       .join("")}</select></label>
     <label>${T("Unité", "Unit")}<input id="dc-bu" style="width:90px"></label><button class="btn xs pri" id="dc-bgo">${T("Appliquer aux variables cochées", "Apply to ticked variables")}</button>
     <span class="muted small">${T("Coller depuis un tableur : sélectionnez une cellule puis collez une plage (lignes et colonnes) ; elle remplit les cellules à droite et en dessous.", "Paste a range from a spreadsheet into a cell: it fills cells to the right and below.")}</span></div>
   <p class="muted">${T("Cellules modifiables ; « Motifs de reconnaissance » : synonymes séparés par « ; » ou expressions régulières entre / /, utilisés par la saisie assistée. Types de mesure : continue, binaire, catégorielle, ordinale (catégorielle ordonnée), date, heure, durée ou délai, comptage, pourcentage, réponses multiples, identifiant, texte libre. « Valeurs autorisées » : séparées par « ; », « | » ou « , », au format simple (Oui;Non) ou « code=libellé » (1=Homme;2=Femme : le code sert au contrôle, le libellé à l'affichage). Ctrl+A (⌘A) sélectionne le contenu d'une cellule.", "Editable cells. Allowed values: separated by ; | or , — plain or code=label (1=Male;2=Female).")}</p>
   <div class="scroll dico-wrap"><table class="data dico"><thead><tr><th data-c="_ck"><span class="sr">${T("Cocher", "Tick")}</span></th>${["Feuille", "Variable", ...edit].map(c => `<th data-c="${c}">${esc(DICO_LAB()[c] || c.replace(/_/g, " "))}${cfBtn(c, DC.cf, DICO_LAB()[c])}</th>`).join("")}</tr></thead>
   <tbody>${rowsS
     .slice(0, 400)
     .map(
       d =>
         `<tr data-k="${esc(dkey(d.Feuille, d.Variable))}"><td><input type="checkbox" class="dc-ck" aria-label="${T("Cocher", "Tick")} ${esc(d.Variable)}" ${DC.sel.has(dkey(d.Feuille, d.Variable)) ? "checked" : ""}></td><td>${esc(d.Feuille)}</td><td><b>${esc(d.Variable)}</b></td>${edit
           .map(c =>
             c === "Nature"
               ? `<td><select data-c="Nature">${Object.entries(MESURES)
                   .map(([k, v]) => `<option value="${k}" ${d.Nature === k ? "selected" : ""}>${v}</option>`)
                   .join("")}</select></td>`
               : `<td contenteditable="true" data-c="${c}">${esc(d[c] ?? "")}</td>`
           )
           .join("")}</tr>`
     )
     .join("")}</tbody></table></div>
   ${cfCount(DC.cf) ? `<p class="muted small">${T(`Filtres de colonne actifs (${cfCount(DC.cf)}) : ${rowsF.length} entrée(s) affichée(s) sur ${rows.length}.`, `Column filters (${cfCount(DC.cf)}): ${rowsF.length} of ${rows.length} shown.`)} <button class="btn xs" id="dc-cfclr">${T("Effacer les filtres de colonne", "Clear column filters")}</button></p>` : ""}
   ${rowsF.length > 400 ? `<p class="muted">${T("400 premières lignes affichées : affinez le filtre.", "First 400 rows shown.")}</p>` : ""}`;
  $("#dc-o").onchange = e => {
    DC.orig = e.target.value;
    renderDico();
  };
  $$(".cf-b", host).forEach(
    b =>
      (b.onclick = async e => {
        e.stopPropagation();
        const c = b.dataset.cf;
        const base = cfApply(rows, cfOmit(DC.cf, c), dcVal);
        const r = await cfMenu(b, DICO_LAB()[c] || c, cfValues(base, dcVal, c), DC.cf[c], {
          preview: keys => cfApply(base, keys ? { [c]: keys } : {}, dcVal).length
        });
        if (!r) return;
        if (r.sort) DC.sort = { c, dir: r.sort };
        else if (r.keys) DC.cf[c] = r.keys;
        else delete DC.cf[c];
        renderDico();
        const nb = $(`#v-dico .cf-b[data-cf="${c}"]`);
        if (nb) nb.focus();
      })
  );
  const cfc = $("#dc-cfclr", host);
  if (cfc)
    cfc.onclick = () => {
      DC.cf = {};
      renderDico();
    };
  colResizable($("table.dico", host), "dico", th => th.dataset.c);
  colFitBind("dc", () => $("#v-dico table.dico"), host);
  const nsel = () => {
    const el = $("#dc-nsel", host);
    if (el) el.textContent = `${DC.sel.size} ${T("variable(s) cochée(s)", "variable(s) ticked")}`;
  };
  $$(".dc-ck", host).forEach(
    c =>
      (c.onchange = () => {
        const k = c.closest("tr").dataset.k;
        if (c.checked) DC.sel.add(k);
        else DC.sel.delete(k);
        nsel();
      })
  );
  $("#dc-all").onclick = () => {
    $$(".dc-ck", host).forEach(c => {
      c.checked = true;
      DC.sel.add(c.closest("tr").dataset.k);
    });
    nsel();
  };
  $("#dc-none").onclick = () => {
    DC.sel.clear();
    $$(".dc-ck", host).forEach(c => {
      c.checked = false;
    });
    nsel();
  };
  $("#dc-bgo").onclick = () => {
    const n = $("#dc-bn", host).value,
      u = $("#dc-bu", host).value.trim();
    if (!DC.sel.size || (!n && !u)) {
      toast(T("Cochez des variables et choisissez une nature ou une unité.", "Tick variables and choose a nature or unit."), "warn");
      return;
    }
    let k = 0;
    DC.sel.forEach(key => {
      const d = DIDX.get(key);
      if (!d) return;
      if (n) {
        const o = d.Nature;
        d.Nature = n;
        dicoNatureSet(d, o, T("Dictionnaire", "Dictionary"));
      }
      if (u) d.Unite = u;
      k++;
    });
    if (typeof resLog === "function")
      resLog(
        T(
          `Dictionnaire : ${k} variable(s) modifiée(s) en masse${n ? ` (nature ${MESURES[n]})` : ""}${u ? ` (unité ${u})` : ""}`,
          `Dictionary bulk edit: ${k}`
        )
      );
    toast(T(`${k} variable(s) modifiée(s).`, `${k} variable(s) updated.`), "ok");
    renderDico();
  };
  /* coller une plage (TSV) depuis un tableur : remplit à droite et en dessous, dans l'ordre affiché */
  host.onpaste = e => {
    const td = e.target.closest && e.target.closest("td[contenteditable]");
    if (!td) return;
    const txt = (e.clipboardData || window.clipboardData).getData("text");
    if (!/[\t\n]/.test(txt.replace(/\n$/, ""))) return;
    e.preventDefault();
    const grid = txt
      .replace(/\r/g, "")
      .replace(/\n$/, "")
      .split("\n")
      .map(l => l.split("\t"));
    const trs = $$("tbody tr", host);
    const r0 = trs.indexOf(td.closest("tr"));
    const c0 = edit.indexOf(td.dataset.c);
    let k = 0;
    grid.forEach((line, i) => {
      const tr = trs[r0 + i];
      if (!tr) return;
      line.forEach((v, j) => {
        const c = edit[c0 + j];
        if (!c) return;
        const val = v.trim();
        if (c === "Nature") {
          const key = Object.keys(MESURES).find(m => norm(m) === norm(val) || norm(MESURES[m]) === norm(val));
          if (!key) return;
          const sel = $(`select[data-c="Nature"]`, tr);
          if (sel) sel.value = key;
          upd(tr, c, key);
        } else {
          const cell = $(`td[data-c="${c}"]`, tr);
          if (cell) cell.textContent = val;
          upd(tr, c, val);
        }
        k++;
      });
    });
    toast(T(`${k} cellule(s) collée(s).`, `${k} cell(s) pasted.`), "ok");
  };
  $("#dc-f").onchange = e => {
    DC.feuille = e.target.value;
    renderDico();
  };
  $("#dc-s").onchange = e => {
    DC.statut = e.target.value;
    renderDico();
  };
  $("#dc-q").oninput = debounce(e => {
    DC.q = e.target.value;
    renderDico();
    $("#dc-q").focus();
  });
  const upd = (tr, c, v) => {
    const d = DIDX.get(tr.dataset.k);
    if (d) {
      const o = d[c];
      d[c] = v === "" ? null : c === "Valeurs_autorisees" ? normAllowed(v) : v;
      if (c === "Nature") dicoNatureSet(d, o, T("Dictionnaire", "Dictionary"));
    }
    const k = $("#dc-kpis", host);
    if (k) k.innerHTML = dicoKpisHTML();
  };
  $$("td[contenteditable]", host).forEach(td => {
    td.addEventListener("blur", () => upd(td.closest("tr"), td.dataset.c, td.textContent.trim()));
    td.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        const r = document.createRange();
        r.selectNodeContents(td);
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        td.blur();
      }
    });
    td.addEventListener("focus", () => {
      const r = document.createRange();
      r.selectNodeContents(td);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    });
  });
  const ck = $("#dc-chk", host);
  if (ck)
    ck.onclick = () => {
      DC.q = "à vérifier";
      renderDico();
    };
  const imp = $("#dc-imp", host);
  if (imp)
    imp.onchange = async () => {
      const f = imp.files[0];
      imp.value = "";
      if (f) {
        await dicoImportDialog(f);
        renderDico();
      }
    };
  $$("select[data-c]", host).forEach(s => (s.onchange = () => upd(s.closest("tr"), "Nature", s.value)));
  $("#dc-csv").onclick = () => download("dictionnaire_variables.csv", csvOf(P.dico, DICO_COLS), "text/csv");
  $("#dc-xlsx").onclick = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetFromRows(dicoExport(), DICO_COLS), "Dictionnaire");
    download("dictionnaire_variables.xlsx", wbBlob(wb));
  };
  $("#dc-add").onclick = async () => {
    const r = await modal(
      T("Nouvelle entrée", "New entry"),
      `<label>${T("Feuille", "Sheet")}<select id="na-f">${P.order.map(n => `<option>${esc(n)}</option>`).join("")}</select></label><label>Variable<input id="na-v"></label><label class="chk"><input type="checkbox" id="na-c" checked> ${T("Créer aussi la colonne (vide) dans la table", "Also create the (empty) column")}</label>`,
      [
        { label: T("Annuler", "Cancel"), value: null },
        { label: "OK", primary: true, value: ov => [$("#na-f", ov).value, $("#na-v", ov).value.trim(), $("#na-c", ov).checked] }
      ]
    );
    if (r && r[1]) {
      if (r[2]) addColumn(r[0], r[1], null, { Statut: "Non collectée", Libelle_FR: r[1] });
      else {
        P.dico.push({ ...Object.fromEntries(DICO_COLS.map(k => [k, null])), Feuille: r[0], Variable: r[1], Statut: "Non collectée" });
        reindexDico();
      }
      renderDico();
    }
  };
}

/** Compteurs du dictionnaire, recalculés à chaque modification de cellule. */
/** Valeur affichée d'une cellule du dictionnaire (pour les filtres de colonne). */
const dcVal = (d, c) => (c === "Nature" ? MESURES[d.Nature] || d.Nature : d[c]);
function dicoKpisHTML() {
  const orphans =
    P.dico.filter(d => P.tables[d.Feuille] && !P.tables[d.Feuille].cols.includes(d.Variable)).length +
    ((P.dicoImport || {}).orphans || []).length;
  const nodef = P.dico.filter(d => !d.Description && P.tables[d.Feuille]?.cols.includes(d.Variable)).length;
  let hors = 0;
  P.dico.forEach(d => {
    const al = allowed(d);
    const t = P.tables[d.Feuille];
    if (al && t && t.cols.includes(d.Variable))
      hors += t.rows.filter(r => !isMissing(r[d.Variable]) && !al.includes(String(r[d.Variable]))).length;
  });
  return `<div class="k"><b>${P.dico.length}</b><span>${T("entrées", "entries")}</span></div><div class="k" title="${T("Champ « Description » (définition) vide ; le libellé ne compte pas", "Empty Description field")}"><b>${nodef}</b><span>${T("sans définition (champ Description)", "without definition (Description)")}</span></div><div class="k" title="${T("Entrées dont la colonne n'existe pas, y compris celles écartées au dernier import", "Entries without a column, including those skipped at the last import")}"><b>${orphans}</b><span>${T("sans colonne de données", "without data column")}</span></div><div class="k"><b>${hors}</b><span>${T("valeurs hors liste", "values out of list")}</span></div>`;
}
/** Import d'un dictionnaire (XLSX, CSV, ODS, JSON) : choix de la feuille, correspondance des colonnes, puis fusion sans écraser les champs non fournis. */
async function dicoImportDialog(file) {
  let sheets = {};
  try {
    if (/\.json$/i.test(file.name)) {
      const j = JSON.parse(await file.text());
      const a = Array.isArray(j)
        ? j
        : Array.isArray(j.dictionnaire)
          ? j.dictionnaire
          : Array.isArray(j.variables)
            ? j.variables
            : Object.entries(j).map(([k, v]) => ({ Variable: k, ...(typeof v === "object" ? v : { Libelle_FR: v }) }));
      sheets = { [file.name]: a };
    } else {
      const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: false });
      wb.SheetNames.forEach(n => {
        sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null, raw: true });
      });
    }
  } catch (e) {
    toast(T("Fichier illisible : ", "Unreadable file: ") + (e.message || e), "err");
    return null;
  }
  const names = Object.keys(sheets).filter(n => sheets[n].length);
  if (!names.length) {
    toast(T("Aucune ligne lue dans ce fichier.", "No row read from this file."), "warn");
    return null;
  }
  let sn = names.find(n => /dico|dictionn|variables|codebook/i.test(n)) || names[0];
  const body = ov => {
    const rows = sheets[$("#di-s", ov) ? $("#di-s", ov).value : sn];
    const hs = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const hm = dicoHeaderMap(hs);
    const tgt = ["", ...DICO_COLS];
    return `<table class="data mini"><thead><tr><th>${T("Colonne du fichier", "File column")}</th><th>${T("Exemple", "Example")}</th><th>${T("Champ du dictionnaire", "Dictionary field")}</th></tr></thead><tbody>${hs.map(h => `<tr><td><b>${esc(h)}</b></td><td class="muted small">${esc(String((rows.find(r => !isMissing(r[h])) || {})[h] ?? "").slice(0, 40))}</td><td><select data-dih="${esc(h)}" aria-label="${esc(T("Champ pour", "Field for") + " " + h)}">${tgt.map(t => `<option value="${t}" ${hm[h] === t || (!hm[h] && !t) ? "selected" : ""}>${t ? esc(t.replace(/_/g, " ")) : T("(ignorer)", "(ignore)")}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table>`;
  };
  const r = await modal(
    T("Importer un dictionnaire", "Import a dictionary"),
    `<p>${T(`Fichier « ${esc(file.name)} ». Vérifiez la correspondance des colonnes : les champs non fournis ne sont pas modifiés ; une entrée dont la variable n'existe dans aucune table est signalée mais pas créée.`, "Check the column mapping; fields not provided are kept; entries without a column are reported, not created.")}</p>
    ${names.length > 1 ? `<label>${T("Feuille", "Sheet")}<select id="di-s">${names.map(n => `<option ${n === sn ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>` : ""}<div id="di-map"></div>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Importer", "Import"),
        primary: true,
        value: ov => ({
          sheet: $("#di-s", ov) ? $("#di-s", ov).value : sn,
          map: Object.fromEntries($$("[data-dih]", ov).map(x => [x.dataset.dih, x.value || null]))
        })
      }
    ],
    {
      wide: true,
      noConfirm: true,
      onOpen: ov => {
        $("#di-map", ov).innerHTML = body(ov);
        const ss = $("#di-s", ov);
        if (ss)
          ss.onchange = () => {
            $("#di-map", ov).innerHTML = body(ov);
          };
      }
    }
  );
  if (!r) return null;
  const rep = dicoImport(sheets[r.sheet], r.map, { source: file.name });
  if (rep.error) {
    toast(rep.error, "err");
    return null;
  }
  toast(
    T(
      `Dictionnaire importé : ${rep.matched} variable(s) documentée(s)${rep.orphans.length ? `, ${rep.orphans.length} entrée(s) sans colonne (non créées)` : ""}${rep.ignored.length ? `, ${rep.ignored.length} colonne(s) ignorée(s)` : ""}.`,
      `Dictionary imported: ${rep.matched} variable(s).`
    ),
    rep.orphans.length ? "warn" : "ok",
    9000
  );
  return rep;
}

/* ---------- Variables non collectées ---------- */
const NC = { seuil: 0, sel: new Set() };
function ncList() {
  const t = P.tables[P.cible];
  const present = t.cols
    .filter(c => c !== P.cle)
    .map(c => {
      const miss = t.rows.filter(r => isMissing(r[c])).length;
      return { c, miss, pfill: t.rows.length ? 100 * (1 - miss / t.rows.length) : 0, d: dico(P.cible, c) || {} };
    });
  /* entrées du dictionnaire de la table cible sans colonne (variables prévues mais jamais collectées) */
  const absent = P.dico
    .filter(d => d.Feuille === P.cible && d.Variable && !t.cols.includes(d.Variable))
    .map(d => ({ c: d.Variable, miss: t.rows.length, pfill: 0, d, absent: true }));
  return [...present, ...absent].filter(x => x.pfill <= NC.seuil && !DERIVED.some(dd => dd.col === x.c));
}
function renderNonCollectees() {
  const host = $("#v-noncoll");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const L = ncList();
  if (!NC.sel.size) L.forEach(x => NC.sel.add(x.c));
  host.innerHTML = `<p class="lead">${T("Variables du recueil non (ou peu) renseignées par la fusion. Pour chacune, le lieu de recueil suggéré dans le dossier médical (modifiable, enregistré au dictionnaire). Exportez la liste, ou une <b>grille de recueil</b> pré-remplie avec les identifiants, à compléter au dossier puis à réimporter (contrôle des conflits et journal).", "Variables not filled by the fusion.")}</p>
   <div class="toolbar"><label>${T("Complétude maximale (%)", "Max completeness (%)")}<input type="number" id="nc-s" min="0" max="100" step="5" value="${NC.seuil}" style="width:80px"></label>
   <button class="btn sm" id="nc-all">${T("Tout sélectionner", "Select all")}</button><button class="btn sm" id="nc-none">${T("Aucune", "None")}</button>
   <button class="btn sm" id="nc-list">${T("Exporter la liste (XLSX)", "Export list (XLSX)")}</button><button class="btn sm" id="nc-csv">CSV</button>
   <button class="btn sm pri" id="nc-crf">${T("Générer la grille de recueil (XLSX)", "Generate collection grid (XLSX)")}</button>
   <label class="btn sm" tabindex="0" role="button">${T("Réimporter une grille complétée", "Re-import completed grid")}<input type="file" id="nc-imp" accept=".xlsx,.xls,.csv" hidden></label></div>
   <div class="scroll"><table class="data"><thead><tr><th></th><th>Variable</th><th>${T("Libellé", "Label")}</th><th>${T("Type / valeurs autorisées", "Type / allowed values")}</th><th class="r">${T("Complétude", "Completeness")}</th><th>${T("Lieu de recueil suggéré", "Suggested source")}</th><th>${T("Objectif du protocole", "Protocol objective")}</th></tr></thead>
   <tbody>${L.map(
     x => `<tr><td><input type="checkbox" data-c="${esc(x.c)}" ${NC.sel.has(x.c) ? "checked" : ""}></td><td><b>${esc(x.c)}</b></td><td>${esc(label(P.cible, x.c))}</td><td class="muted">${esc((MESURES[x.d.Nature] || x.d.Nature || "") + (x.d.Valeurs_autorisees ? " : " + x.d.Valeurs_autorisees : ""))}</td>
     <td class="r">${fmtN(x.pfill, 0)} %</td><td contenteditable="true" data-l="${esc(x.c)}">${esc(x.d.Lieu_recueil_suggere || "")}</td><td contenteditable="true" data-o="${esc(x.c)}">${esc(x.d.Objectif_protocole || "")}</td></tr>`
   ).join("")}</tbody></table></div>
   <div id="nc-prev"></div>`;
  $("#nc-s").onchange = e => {
    NC.seuil = num(e.target.value) || 0;
    NC.sel.clear();
    renderNonCollectees();
  };
  $$("input[data-c]", host).forEach(
    cb =>
      (cb.onchange = () => {
        cb.checked ? NC.sel.add(cb.dataset.c) : NC.sel.delete(cb.dataset.c);
      })
  );
  $("#nc-all").onclick = () => {
    L.forEach(x => NC.sel.add(x.c));
    renderNonCollectees();
  };
  $("#nc-none").onclick = () => {
    NC.sel.clear();
    NC.sel.add("__");
    renderNonCollectees();
  };
  $$("td[data-l]", host).forEach(td =>
    td.addEventListener("blur", () => {
      const d = dico(P.cible, td.dataset.l);
      if (d) d.Lieu_recueil_suggere = td.textContent.trim() || null;
    })
  );
  $$("td[data-o]", host).forEach(td =>
    td.addEventListener("blur", () => {
      const d = dico(P.cible, td.dataset.o);
      if (d) d.Objectif_protocole = td.textContent.trim() || null;
    })
  );
  const listRows = () =>
    L.filter(x => NC.sel.has(x.c)).map(x => ({
      Variable: x.c,
      Libelle: label(P.cible, x.c),
      Description: x.d.Description || "",
      Type: x.d.Type || "",
      Mesure: MESURES[x.d.Nature] || x.d.Nature || "",
      Valeurs_autorisees: x.d.Valeurs_autorisees || "",
      Unite: x.d.Unite || "",
      Completude_pct: Math.round(x.pfill),
      Lieu_recueil_suggere: x.d.Lieu_recueil_suggere || "",
      Objectif_protocole: x.d.Objectif_protocole || ""
    }));
  const LC = [
    "Variable",
    "Libelle",
    "Description",
    "Type",
    "Mesure",
    "Valeurs_autorisees",
    "Unite",
    "Completude_pct",
    "Lieu_recueil_suggere",
    "Objectif_protocole"
  ];
  $("#nc-list").onclick = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetFromRows(listRows(), LC), "Variables_non_collectees");
    download("variables_non_collectees.xlsx", wbBlob(wb));
  };
  $("#nc-csv").onclick = () => download("variables_non_collectees.csv", csvOf(listRows(), LC), "text/csv");
  $("#nc-crf").onclick = () => {
    const vars = L.filter(x => NC.sel.has(x.c)).map(x => x.c);
    const t = P.tables[P.cible];
    const ctx = [P.cle, ...["ID_patient", "Date_intervention", "Age", "Sexe"].filter(c => t.cols.includes(c) && c !== P.cle)];
    const rows = t.rows.map(r => Object.fromEntries([...ctx.map(c => [c, r[c]]), ...vars.map(c => [c, r[c]])]));
    const wb = XLSX.utils.book_new();
    const ws = sheetFromRows(rows, [...ctx, ...vars]);
    XLSX.utils.book_append_sheet(wb, ws, "Grille");
    XLSX.utils.book_append_sheet(wb, sheetFromRows(listRows(), LC), "Consignes");
    XLSX.utils.book_append_sheet(
      wb,
      sheetFromRows(
        [
          { Cle: "Projet", Valeur: P.name },
          { Cle: "Cle", Valeur: P.cle },
          { Cle: "Genere_le", Valeur: nowISO() },
          {
            Cle: "Consigne",
            Valeur:
              "Ne pas modifier la colonne clé ni les noms de colonnes. Laisser vide une donnée manquante ; NA seulement si la variable ne s'applique pas. Utiliser les valeurs autorisées (feuille Consignes). La table de correspondance des identifiants est conservée à part."
          }
        ],
        ["Cle", "Valeur"]
      ),
      "Lisez-moi"
    );
    download("grille_recueil_" + slug(projName()) + ".xlsx", wbBlob(wb));
  };
  $("#nc-imp").onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    const sh = await readWorkbookFile(f);
    const rows = sh.Grille || Object.values(sh)[0];
    previewImport(rows, "Grille de recueil (" + f.name + ")");
    e.target.value = "";
  };
}
/** Aperçu d'un import par identifiant : nouvelles valeurs, conflits, valeurs hors liste ; application sélective. */
function previewImport(rows, sourceLabel, hostEl) {
  const t = P.tables[P.cible];
  const idx = targetIndex();
  const changes = [];
  const planned = new Set(P.dico.filter(d => d.Feuille === P.cible).map(d => d.Variable));
  const unknown = [];
  const ignoredCols = new Set();
  for (const r of rows) {
    if (isMissing(r[P.cle])) continue;
    const i = idx.get(String(r[P.cle]));
    if (i === undefined) {
      unknown.push(String(r[P.cle]));
      continue;
    }
    for (const [c, v] of Object.entries(r)) {
      if (c === P.cle || isMissing(v)) continue;
      if (!t.cols.includes(c) && !planned.has(c)) {
        ignoredCols.add(c);
        continue;
      }
      const cur = t.rows[i][c];
      if (String(cur ?? "") === String(v)) continue;
      changes.push({ i, k: r[P.cle], c, cur, v, conflict: !isMissing(cur), bad: validateValue(P.cible, c, v) });
    }
  }
  const host = hostEl || $("#v-noncoll #nc-prev") || $("#nc-prev") || $("#v-saisie");
  const nNew = changes.filter(x => !x.conflict).length,
    nConf = changes.filter(x => x.conflict).length;
  host.innerHTML = `<div class="card"><h3>${T("Aperçu de l'import", "Import preview")} — ${esc(sourceLabel)}</h3><p>${nNew} ${T("nouvelle(s) valeur(s)", "new value(s)")} · <b>${nConf}</b> ${T("conflit(s) avec une valeur existante (non appliqués par défaut)", "conflict(s) (not applied by default)")} · ${changes.filter(x => x.bad).length} ${T("hors liste / bornes (non cochées par défaut)", "out of list / range (unticked)")}</p>
    ${unknown.length ? `<div class="issues"><div>⚠ ${unknown.length} ${T("identifiant(s) absent(s) du recueil, ignoré(s)", "unknown ID(s) ignored")} : ${unknown.slice(0, 20).map(esc).join(", ")}${unknown.length > 20 ? " …" : ""}</div></div>` : ""}
    ${ignoredCols.size ? `<div class="issues"><div>⚠ ${T("Colonne(s) inconnue(s) du recueil et du dictionnaire, ignorée(s)", "Unknown column(s) ignored")} : ${[...ignoredCols].slice(0, 20).map(esc).join(", ")}</div></div>` : ""}
    <div class="scroll" style="max-height:360px"><table class="data"><thead><tr><th>✓</th><th>${esc(P.cle)}</th><th>Variable</th><th>${T("Actuelle", "Current")}</th><th>${T("Importée", "Imported")}</th><th></th></tr></thead>
    <tbody>${changes.map((x, j) => `<tr class="${x.conflict ? "hlrow" : ""}"><td><input type="checkbox" data-j="${j}" ${x.conflict || x.bad ? "" : "checked"}></td><td>${esc(x.k)}</td><td>${esc(x.c)}</td><td>${esc(x.cur ?? "")}</td><td>${esc(x.v)}</td><td>${x.conflict ? `<span class="pill warn">${T("conflit", "conflict")}</span>` : ""} ${x.bad ? `<span class="pill err">${esc(x.bad)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>
    <button class="btn pri" id="imp-ok">${T("Appliquer la sélection", "Apply selection")}</button></div>`;
  $("#imp-ok").onclick = () => {
    let n = 0;
    $$("input[data-j]", host).forEach(cb => {
      if (cb.checked) {
        const x = changes[+cb.dataset.j];
        if (!t.cols.includes(x.c)) addColumn(P.cible, x.c, null, null);
        const d = dico(P.cible, x.c);
        if (setCell(P.cible, x.i, x.c, d && d.Nature === "continue" && isFinite(num(x.v)) ? num(x.v) : x.v, sourceLabel)) n++;
      }
    });
    toast(`${n} ${T("valeur(s) appliquée(s) (journalisées).", "value(s) applied (logged).")}`, "ok");
    host.innerHTML = "";
  };
}
