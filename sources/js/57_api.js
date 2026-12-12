// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Onglet « IA (LLM) et confidentialité » (masquage réversible) : préparer ce qui peut être envoyé à une API (Claude ou autre) et restituer
   les réponses. Niveau 1 : fiche de structure (aucune donnée individuelle). Niveau 2 : masquage réversible
   par une clé locale (moteur MK, 19_mask.js). Restitution : tableaux, textes et statistiques.
   La clé ne quitte jamais le poste : elle est téléchargée à part et n'est jamais incluse dans les exports.
   ===================================================================== */
const APIM = { table: null, plan: {}, sel: null, minCell: 5, alias: true, ctx: true, minmax: false, dateDays: 180, last: null, key: null };
const API_KINDS = () => ({
  token: T("Jeton (HMAC)", "Token (HMAC)"),
  affine: T("Transformation affine secrète", "Secret affine transform"),
  codes: T("Codes de modalités", "Category codes"),
  codes_ord: T("Codes ordonnés", "Ordered codes"),
  date: T("Date décalée par patient", "Date shifted per patient"),
  keep: T("Garder tel quel", "Keep as is"),
  drop: T("Exclure", "Exclude")
});
function apiDefaultKind(t, c) {
  if (c === t.key || c === P.cle || detectIdent(t, c))
    return /date/i.test(detectIdent(t, c) || "") ? "date" : c === t.key || c === P.cle ? "token" : "drop";
  const n = nature(t.name, c);
  return n === "continue"
    ? "affine"
    : n === "binaire" || n === "nominale"
      ? "codes"
      : n === "ordinale"
        ? "codes_ord"
        : n === "date"
          ? "date"
          : "drop";
}
function apiCSV(rows, cols) {
  const q = v => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(q).join(","), ...rows.map(r => cols.map(c => q(r[c])).join(","))].join("\n");
}
function renderApi() {
  const host = $("#v-api");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  if (!APIM.table || !P.tables[APIM.table]) APIM.table = P.cible;
  const t = P.tables[APIM.table];
  t.name = t.name || APIM.table;
  t.cols.forEach(c => {
    const k = APIM.table + "\u0001" + c;
    if (!(k in APIM.plan)) APIM.plan[k] = apiDefaultKind({ ...t, name: APIM.table }, c);
  });
  if (!APIM.sel || APIM.sel.table !== APIM.table)
    APIM.sel = { table: APIM.table, cols: t.cols.filter(c => APIM.plan[APIM.table + "\u0001" + c] !== "drop") };
  const K = API_KINDS();
  const tabs = P.order
    .map(n => `<option value="${esc(n)}" ${n === APIM.table ? "selected" : ""}>${esc(n)} (${P.tables[n].rows.length})</option>`)
    .join("");
  host.innerHTML = `<p class="lead">${T("Pour confier des données à un tiers — l'API d'un LLM (une fois la clé vérifiée dans les Paramètres) ou un statisticien extérieur —, envoyez le moins possible. <b>Niveau 1</b> : la structure et des résumés, sans aucune ligne de patient ; le LLM répond par du code ou un plan d'analyse que vous exécutez ici. <b>Niveau 2</b> : des données masquées par une clé qui reste sur ce poste ; les résultats renvoyés sont restitués exactement. Le niveau 2 est une <b>pseudonymisation</b> : les données restent personnelles au sens du RGPD ; faites valider l'usage par votre DPO et vérifiez le cadre contractuel de l'API.", "Send as little as possible. Level 1: structure and summaries only. Level 2: data masked with a key kept on this computer; results are restored exactly. Level 2 is pseudonymisation (GDPR personal data): ask your DPO.")}</p>
  <div class="toolbar"><label>${T("Table", "Table")}<select id="api-t">${tabs}</select></label></div>
  <div class="card"><h3>${T("Niveau 1 — fiche de structure (recommandé)", "Level 1 — structure sheet (recommended)")}</h3>
    <p class="muted">${T("Noms (ou alias), nature, effectifs, données manquantes et résumés agrégés ; effectifs inférieurs au seuil masqués ; ni identifiant, ni date, ni texte libre.", "Names (or aliases), nature, counts, missing data and aggregated summaries; small counts suppressed; no identifier, date or free text.")}</p>
    <div class="opts">${isRegistered() ? `<label class="chk"><input type="checkbox" id="api-ctx" ${APIM.ctx ? "checked" : ""}> ${T(`Joindre le contexte de l'étude (fiche ${esc(projName())} : type d'étude, objectif, critères, méthode prévue ; titre omis si les alias sont activés)`, "Attach the study context")}</label>` : `<p class="muted small">${T("Enregistrez le projet (onglet Projet) pour joindre automatiquement le contexte de l'étude à la fiche.", "Register the project to attach the study context.")}</p>`}<label class="chk"><input type="checkbox" id="api-al" ${APIM.alias ? "checked" : ""}> ${T("Remplacer les noms par des alias (V01…)", "Replace names by aliases (V01…)")}</label><label>${T("Masquer les effectifs inférieurs à", "Suppress counts below")}<input id="api-mc" type="number" min="1" value="${APIM.minCell}" style="width:70px"></label><label class="chk"><input type="checkbox" id="api-mm" ${APIM.minmax ? "checked" : ""}> ${T("Afficher minimum et maximum", "Show minimum and maximum")}</label></div>
    <button class="btn pri sm" id="api-l1">${T("Générer la fiche", "Build the sheet")}</button><div id="api-l1o"></div></div>
  <div class="card"><h3>${T("Niveau 2 — masquage réversible", "Level 2 — reversible masking")}</h3>
    <table class="data"><thead><tr><th>${T("Colonne", "Column")}</th><th>${T("Nature", "Nature")}</th><th>${T("Traitement", "Treatment")}</th></tr></thead><tbody>${t.cols
      .map(c => {
        const k = APIM.table + "\u0001" + c;
        return `<tr><td><b>${esc(c)}</b>${detectIdent({ ...t, name: APIM.table }, c) ? ` <span class="pill warn">${esc(detectIdent({ ...t, name: APIM.table }, c))}</span>` : ""}</td><td>${esc(nature(APIM.table, c))}</td><td><select data-ak="${esc(k)}" aria-label="${esc(T("Traitement de", "Treatment of") + " " + c)}">${Object.entries(
          K
        )
          .map(([a, l]) => `<option value="${a}" ${APIM.plan[k] === a ? "selected" : ""}>${l}</option>`)
          .join("")}</select></td></tr>`;
      })
      .join("")}</tbody></table>
    <div class="opts"><label>${T("Amplitude du décalage des dates (± jours)", "Date shift range (± days)")}<input id="api-dd" type="number" min="1" value="${APIM.dateDays}" style="width:80px"></label></div>
    <button class="btn pri sm" id="api-l2">${T("Masquer", "Mask")}</button><div id="api-l2o"></div></div>
  <div class="card"><h3>${T("Restituer une réponse", "Restore a response")}</h3>
    <div class="opts"><label>${T("Clé de masquage (.json)", "Masking key (.json)")}<input type="file" id="api-kf" accept=".json"></label><span class="muted" id="api-ks">${APIM.key ? T(`Clé chargée : table ${esc(APIM.key.table)}, ${APIM.key.vars.length} variables, créée le ${esc(APIM.key.created.slice(0, 10))}.`, "Key loaded.") : T("Aucune clé chargée (la clé du dernier masquage est utilisée automatiquement).", "No key loaded.")}</span></div>
    <div id="api-rest" ${APIM.key ? "" : "hidden"}>
      <h4>${T("Tableau renvoyé (CSV, XLSX)", "Returned table (CSV, XLSX)")}</h4><input type="file" id="api-rf" accept=".csv,.tsv,.txt,.xlsx,.xls" aria-label="${T("Tableau à restituer", "Table to restore")}"><div id="api-rfo"></div>
      <h4>${T("Texte renvoyé", "Returned text")}</h4><textarea id="api-tx" rows="4" style="width:100%" placeholder="${T("Collez la réponse : alias (V03), modalités (V03_2) et jetons (P…) seront remplacés.", "Paste the response.")}" aria-label="${T("Texte à restituer", "Text to restore")}"></textarea><button class="btn sm" id="api-txb">${T("Restituer le texte", "Restore text")}</button><pre class="code" id="api-txo" hidden></pre>
      <h4>${T("Statistique calculée sur les données masquées", "Statistic computed on masked data")}</h4><div class="opts" id="api-st"></div><p id="api-sto" aria-live="polite"></p></div></div>`;
  $("#api-t").onchange = e => {
    APIM.table = e.target.value;
    APIM.sel = null;
    renderApi();
  };
  $$("[data-ak]", host).forEach(
    s =>
      (s.onchange = () => {
        APIM.plan[s.dataset.ak] = s.value;
      })
  );
  $("#api-al").onchange = e => {
    APIM.alias = e.target.checked;
  };
  const cx = $("#api-ctx");
  if (cx)
    cx.onchange = e => {
      APIM.ctx = e.target.checked;
    };
  $("#api-mc").onchange = e => {
    APIM.minCell = Math.max(1, Math.round(num(e.target.value)) || 5);
  };
  $("#api-mm").onchange = e => {
    APIM.minmax = e.target.checked;
  };
  $("#api-dd").onchange = e => {
    APIM.dateDays = Math.max(1, Math.round(num(e.target.value)) || 180);
  };
  $("#api-l1").onclick = () => apiLevel1();
  $("#api-l2").onclick = () => apiLevel2();
  const lead = $("p.lead", host);
  if (lead) lead.insertAdjacentHTML("afterend", assistantCardHTML());
  bindAssistant(host);
  $("#api-kf").onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const k = JSON.parse(await f.text());
      if (k.format !== "DatAR-cle-masquage" && k.format !== "DataLab-cle-masquage")
        throw new Error(T("fichier non reconnu", "unknown file"));
      APIM.key = k;
      toast(T("Clé chargée.", "Key loaded."), "ok");
      renderApi();
    } catch (err) {
      toast(T("Clé illisible : ", "Unreadable key: ") + (err.message || err), "err");
    }
  };
  if (APIM.key) apiRestoreUI();
}
function apiPrep() {
  if (!APIM.table || !P.tables[APIM.table]) APIM.table = P.cible;
  const t = P.tables[APIM.table];
  t.cols.forEach(c => {
    const k = APIM.table + "\u0001" + c;
    if (!(k in APIM.plan)) APIM.plan[k] = apiDefaultKind({ ...t, name: APIM.table }, c);
  });
}
function apiLevel1Text() {
  apiPrep();
  let md = "";
  apiLevel1(m => {
    md = m;
  });
  return md;
}
function apiLevel1(sink) {
  const t = P.tables[APIM.table];
  const kinds = c => APIM.plan[APIM.table + "\u0001" + c];
  const cols = t.cols.filter(c => !["drop", "token"].includes(kinds(c)) && !detectIdent({ ...t, name: APIM.table }, c));
  const alias = new Map(cols.map((c, i) => [c, "V" + String(i + 1).padStart(2, "0")]));
  const L = MK.structureSheet(
    cols.map(c => {
      const d = dico(APIM.table, c) || {};
      const nat = nature(APIM.table, c);
      const lv = [
        ...new Set(
          t.rows
            .map(r => r[c])
            .filter(v => !isMissing(v))
            .map(v => String(v).trim())
        )
      ].sort();
      return {
        name: c,
        alias: alias.get(c),
        label: d.Libelle_FR || "",
        nature: nat,
        values: t.rows.map(r => r[c]),
        codes: APIM.alias ? Object.fromEntries(lv.map((l, k) => [l, `${alias.get(c)}_${k + 1}`])) : null
      };
    }),
    { alias: APIM.alias, minCell: APIM.minCell, minmax: APIM.minmax, fmt: x => fmtN(x, Math.abs(x) >= 100 ? 0 : 2) }
  );
  const ctxMD =
    APIM.ctx && isRegistered()
      ? projectContextMD({
          titre: !APIM.alias,
          mapVar: v => (APIM.alias ? alias.get(v) || T("(variable non transmise)", "(not sent)") : v)
        }) + "\n\n"
      : "";
  const md =
    ctxMD +
    `${T("Structure d'un jeu de données de recherche clinique (aucune donnée individuelle ; effectifs inférieurs à", "Structure of a clinical research dataset (no individual data; counts below")} ${APIM.minCell} ${T("masqués", "suppressed")}).\n${T("Table", "Table")} : ${APIM.alias ? "T1" : APIM.table} — ${t.rows.length} ${T("lignes", "rows")}.\n\n| ${T("Variable", "Variable")} |${APIM.alias ? "" : ` ${T("Libellé", "Label")} |`} ${T("Nature", "Nature")} | n | ${T("Manquants", "Missing")} | ${T("Résumé", "Summary")} |\n|---|${APIM.alias ? "" : "---|"}---|---|---|---|\n` +
    L.map(l => `| ${l.name} |${APIM.alias ? "" : ` ${l.label} |`} ${l.nature} | ${l.n} | ${l.miss} | ${l.desc} |`).join("\n") +
    `\n\n${T("Consigne : propose le plan d'analyse et le code R ou Python correspondant, que j'exécuterai localement sur les vraies données ; n'invente pas de résultats.", "Instruction: propose the analysis plan and R or Python code that I will run locally on the real data; do not invent results.")}\n`;
  if (sink) {
    sink(md);
    return;
  }
  $("#api-l1o").innerHTML =
    `<pre class="code" tabindex="0">${esc(md)}</pre><div class="res-bar"><button class="btn sm" id="api-l1c">${T("Copier", "Copy")}</button><button class="btn sm" id="api-l1d">${T("Télécharger (.md)", "Download (.md)")}</button></div>${APIM.alias ? `<p class="muted">${T("Correspondance des alias (à garder ici, ne pas envoyer)", "Alias map (keep here)")} : ${esc([...alias.entries()].map(([c, a]) => `${a} = ${c}`).join(" ; "))}</p>` : ""}`;
  if (APIM.alias && !(APIM.key && APIM.key.vars.some(v => v.kind !== "alias"))) {
    APIM.key = {
      format: "DatAR-cle-masquage",
      v: 1,
      level: 1,
      created: nowISO(),
      project: P.name,
      table: APIM.table,
      secret: "",
      idCol: null,
      dateDays: 0,
      ids: {},
      vars: cols.map(c => {
        const lv = [
          ...new Set(
            t.rows
              .map(r => r[c])
              .filter(v => !isMissing(v))
              .map(v => String(v).trim())
          )
        ].sort();
        return {
          col: c,
          alias: alias.get(c),
          label: (dico(APIM.table, c) || {}).Libelle_FR || c,
          kind: "alias",
          codes: ["binaire", "nominale", "ordinale"].includes(nature(APIM.table, c))
            ? Object.fromEntries(lv.map((l, k) => [l, `${alias.get(c)}_${k + 1}`]))
            : null
        };
      })
    };
    $("#api-ks").textContent = T(
      "Correspondance des alias de la fiche chargée : les textes et le code renvoyés peuvent être restitués ci-dessous.",
      "Alias map loaded."
    );
    $("#api-rest").hidden = false;
    apiRestoreUI();
  }
  $("#api-l1c").onclick = () => copyText(md);
  $("#api-l1d").onclick = () => download(slug(projName()) + "_structure.md", md, "text/markdown");
  return md;
}
async function apiLevel2() {
  const t = P.tables[APIM.table];
  const vars = t.cols
    .map(c => ({
      col: c,
      kind: APIM.plan[APIM.table + "\u0001" + c],
      label: (dico(APIM.table, c) || {}).Libelle_FR || c,
      nature: nature(APIM.table, c)
    }))
    .filter(v => v.kind !== "drop");
  if (!vars.length) {
    toast(T("Aucune colonne à envoyer.", "No column to send."), "err");
    return null;
  }
  const idCol = vars.find(v => v.kind === "token") ? vars.find(v => v.kind === "token").col : null;
  const mo = { idCol, dateDays: APIM.dateDays, project: P.name, table: APIM.table };
  const M0 =
    t.rows.length < 5000
      ? MK.maskTable(t.rows, vars, mo)
      : await awCall("maskTable", [t.rows, vars, mo], T(`Masquage de ${fmtN(t.rows.length, 0)} lignes`, `Masking ${t.rows.length} rows`));
  if (!M0) return null;
  APIM.last = M0;
  APIM.key = M0.key;
  const dic = M0.schema.map(s => ({
    Variable: s.alias,
    Nature: s.nature,
    Traitement: {
      token: T("identifiant (jeton)", "identifier (token)"),
      affine: T("numérique (échelle et origine transformées)", "numeric (rescaled)"),
      codes: T("qualitative (codes)", "categorical (codes)"),
      codes_ord: T("ordinale (codes dans l'ordre)", "ordinal (ordered codes)"),
      date: T("date (décalée)", "date (shifted)"),
      keep: T("inchangée", "unchanged")
    }[s.kind],
    Modalites: s.levels ? s.levels.join("|") : ""
  }));
  const prev = M0.rows.slice(0, 8);
  $("#api-l2o").innerHTML =
    `<p class="${M0.check.mismatches ? "warnd" : "ok"}">${M0.check.mismatches ? T(`Attention : ${M0.check.mismatches} cellule(s) ne se restituent pas exactement.`, "Warning: restoration mismatch.") : T(`Masquage effectué : ${M0.rows.length} lignes, ${M0.aliases.length} variables ; restitution vérifiée sur ${M0.check.cells} cellules (100 % identiques).`, `Masked: ${M0.rows.length} rows; restoration verified.`)}</p>
    <table class="data"><thead><tr>${M0.aliases.map(a => `<th>${esc(a)}</th>`).join("")}</tr></thead><tbody>${prev.map(r => `<tr>${M0.aliases.map(a => `<td>${esc(r[a] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <div class="res-bar"><button class="btn sm" id="api-d1">${T("Données masquées (.csv)", "Masked data (.csv)")}</button><button class="btn sm" id="api-d2">${T("Dictionnaire masqué (.csv)", "Masked dictionary (.csv)")}</button><button class="btn sm pri" id="api-d3">${T("CLÉ — à conserver ici (.json)", "KEY — keep here (.json)")}</button></div>
    <p class="muted">${T("Envoyez seulement les données et le dictionnaire masqués. La clé contient le secret et la correspondance des identifiants : ne l'envoyez jamais, rangez-la avec la table de correspondance de la pseudonymisation. Les p, corrélations, AUC et OR des variables qualitatives sont inchangés ; les moyennes, écarts-types et coefficients se restituent ci-dessous.", "Send only the masked data and dictionary; never send the key.")}</p>`;
  const nm = slug(projName() + " " + APIM.table);
  $("#api-d1").onclick = () => download(nm + "_masque.csv", apiCSV(M0.rows, M0.aliases), "text/csv");
  $("#api-d2").onclick = () =>
    download(nm + "_dictionnaire_masque.csv", apiCSV(dic, ["Variable", "Nature", "Traitement", "Modalites"]), "text/csv");
  $("#api-d3").onclick = () => download("CLE_CONFIDENTIELLE_" + nm + ".json", JSON.stringify(M0.key, null, 1), "application/json");
  P.log.push({
    Date: nowISO(),
    Table: APIM.table,
    Cle: "—",
    Variable: "(masquage API)",
    Ancienne_valeur: "",
    Nouvelle_valeur: `${M0.rows.length} lignes, ${M0.aliases.length} variables`,
    Source: "Masquage réversible",
    Note: T("Données masquées pour un envoi ; clé conservée hors des exports", "Masked for API")
  });
  $("#api-ks").textContent = T(`Clé du masquage courant : table ${APIM.table}, ${M0.key.vars.length} variables.`, "Current masking key.");
  $("#api-rest").hidden = false;
  apiRestoreUI();
  return M0;
}
function apiRestoreUI() {
  const key = APIM.key;
  if (!key) return;
  const aff = key.vars.filter(v => v.kind === "affine");
  const opt = (id, lab, list, empty) =>
    `<label>${lab}<select id="${id}">${empty ? `<option value="">${empty}</option>` : ""}${list.map(v => `<option value="${esc(v.alias)}">${esc(v.alias)} — ${esc(v.col)}</option>`).join("")}</select></label>`;
  const KS = [
    ["level", T("Niveau : moyenne, médiane, quantile, min, max, valeur prédite", "Level: mean, median, quantile, prediction")],
    [
      "scale",
      T("Dispersion ou écart : écart-type, IQR, erreur-type, différence de moyennes", "Spread or difference: SD, IQR, SE, mean difference")
    ],
    ["variance", T("Variance", "Variance")],
    ["slope", T("Pente d'une régression linéaire (issue Y, facteur X)", "Linear regression slope (outcome Y, predictor X)")],
    ["logslope", T("Coefficient logistique ou de Cox par unité de X (log)", "Logistic or Cox coefficient per unit of X (log)")],
    ["ratio", T("OR ou HR par unité de X", "OR or HR per unit of X")],
    [
      "intercept",
      T(
        "Constante d'une régression (linéaire : renseigner Y ; logistique : Y vide)",
        "Regression intercept (linear: set Y; logistic: leave Y empty)"
      )
    ],
    [
      "invariant",
      T("p, corrélation, AUC, OR d'une variable qualitative : inchangés", "P, correlation, AUC, OR of a categorical variable: unchanged")
    ]
  ];
  const st = $("#api-st");
  if (!st) return;
  st.innerHTML = `<label>${T("Statistique", "Statistic")}<select id="api-sk">${KS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>${opt("api-sy", T("Variable Y (issue ou variable décrite)", "Variable Y"), aff, T("— aucune (issue binaire ou non transformée) —", "— none —"))}${opt("api-sx", T("Facteur X", "Predictor X"), aff, T("— qualitatif ou aucun —", "— categorical or none —"))}<label>${T("Valeur(s) masquée(s), séparées par « ; »", "Masked value(s), separated by ;")}<input id="api-sv" style="width:220px" placeholder="12,3 ; 10,1 ; 14,5"></label><label id="api-scl" hidden>${T("Coefficients masqués des facteurs numériques (alias = valeur, séparés par « ; »)", "Masked coefficients of numeric predictors (alias = value; …)")}<input id="api-sc" style="width:280px" placeholder="V02 = 0,0123 ; V05 = −0,41"></label><button class="btn sm" id="api-sb">${T("Restituer", "Restore")}</button>`;
  $("#api-sk").onchange = () => {
    $("#api-scl").hidden = $("#api-sk").value !== "intercept";
  };
  $("#api-sb").onclick = () => {
    const k = $("#api-sk").value;
    if (k === "intercept") {
      const v0 = num($("#api-sv").value.split(";")[0]);
      const co = $("#api-sc")
        .value.split(";")
        .map(z => z.split("=").map(w => w.trim()))
        .filter(z => z.length === 2 && /^V\d+$/.test(z[0]))
        .map(([a2, b2]) => [a2, num(b2.replace("−", "-"))])
        .filter(z => Number.isFinite(z[1]));
      if (!Number.isFinite(v0)) {
        $("#api-sto").textContent = T("Saisissez la constante masquée.", "Enter the masked intercept.");
        return;
      }
      const b0 = MK.restoreIntercept(v0, co, key, $("#api-sy").value || null);
      $("#api-sto").textContent = T(
        `Constante d'origine : ${fmtN(b0, 6)} (${co.length} coefficient(s) de facteur(s) numérique(s) pris en compte ; les facteurs qualitatifs n'interviennent pas).`,
        `Original intercept: ${fmtN(b0, 6)}.`
      );
      return;
    }
    const vals = $("#api-sv").value.split(";").map(num).filter(Number.isFinite);
    if (!vals.length) {
      $("#api-sto").textContent = T("Saisissez au moins une valeur.", "Enter a value.");
      return;
    }
    const r = MK.restoreStat(k, vals, key, $("#api-sy").value || null, $("#api-sx").value || null);
    $("#api-sto").textContent =
      T("Valeur(s) d'origine : ", "Original value(s): ") +
      r.map(v => fmtN(v, Math.abs(v) >= 100 ? 2 : Math.abs(v) >= 1 ? 4 : 6)).join(" ; ");
  };
  const tb = $("#api-txb");
  if (tb)
    tb.onclick = () => {
      const o = $("#api-txo");
      o.hidden = false;
      o.textContent = MK.restoreText($("#api-tx").value, key);
    };
  const rf = $("#api-rf");
  if (rf)
    rf.onchange = async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const wb = await readWorkbookFile(f);
        const nm0 = Object.keys(wb)[0];
        const rows = wb[nm0];
        const back = MK.restoreRows(rows, key);
        const cols = back.length ? Object.keys(back[0]) : [];
        $("#api-rfo").innerHTML =
          `<p class="ok">${T(`${back.length} ligne(s) restituée(s).`, `${back.length} row(s) restored.`)}</p><table class="data"><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${back
            .slice(0, 8)
            .map(r => `<tr>${cols.map(c => `<td>${esc(r[c] ?? "")}</td>`).join("")}</tr>`)
            .join(
              ""
            )}</tbody></table><button class="btn sm" id="api-rfd">${T("Télécharger le tableau restitué (.csv)", "Download restored table (.csv)")}</button>`;
        $("#api-rfd").onclick = () => download(f.name.replace(/\.[^.]+$/, "") + "_restitue.csv", apiCSV(back, cols), "text/csv");
      } catch (err) {
        toast(T("Lecture impossible : ", "Cannot read: ") + (err.message || err), "err");
      }
    };
}
