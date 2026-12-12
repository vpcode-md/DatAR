// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Onglet « Variables calculées » (groupe Données) : nouvelle colonne obtenue par une formule (IMC…),
   par un score à points construit sur les variables, ou par un score usuel (SOFA, IGS II, EuroSCORE II…).
   Chaque variable créée est écrite au dictionnaire (règle de calcul), inscrite au journal, gardée dans
   l'état du projet (P.calcs) pour être recalculée après une correction des données, et citée dans le texte Méthodes.
   ===================================================================== */
const CV = {
  table: "",
  mode: "formule",
  tpl: "imc",
  tv: {},
  tu: {},
  fem: "",
  formula: "",
  name: "",
  unit: "",
  dec: 1,
  edited: false,
  pts: [{ v: "", op: ">", val: "", pts: "1" }],
  pmiss: true,
  pname: "Score",
  score: "sofa",
  smap: {},
  smiss: "strict",
  subs: false,
  mort: true,
  sname: ""
};
RESET_HOOKS.push(() => {
  Object.assign(CV, { init: false, table: "", tv: {}, tu: {}, fem: "", formula: "", name: "", edited: false, smap: {}, sname: "" });
});

const cvTable = () => (P.tables[CV.table] ? CV.table : P.cible);
const cvCols = () => (P.tables[cvTable()] || { cols: [] }).cols;
const cvVals = (col, n = 2000) => {
  const t = P.tables[cvTable()];
  return col && t ? t.rows.slice(0, n).map(r => r[col]) : [];
};
const cvMods = col => {
  const s = new Map();
  const t = P.tables[cvTable()];
  if (!col || !t) return [];
  for (const r of t.rows) {
    const v = r[col];
    if (isMissing(v)) continue;
    const k = String(v);
    s.set(k, (s.get(k) || 0) + 1);
    if (s.size > 40) break;
  }
  return [...s.keys()].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
};
const cvColSel = (id, cur, opt, label) =>
  `<select id="${id}" aria-label="${esc(label)}"><option value="">${opt ? T("— non associée —", "— not mapped —") : T("— choisir —", "— choose —")}</option>${cvCols()
    .map(c => `<option ${c === cur ? "selected" : ""}>${esc(c)}</option>`)
    .join("")}</select>`;
const cvUnitSel = (id, kind, cur, label) => {
  const L = CALC.U[kind] || [];
  if (L.length < 2) return L[0] ? `<span class="muted small">${esc(L[0][1])}</span>` : "";
  return `<select id="${id}" aria-label="${esc(label)}">${L.map(u => `<option value="${u[0]}" ${u[0] === cur ? "selected" : ""}>${esc(u[1])}</option>`).join("")}</select>`;
};
const cvFmt = (v, dec) => {
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  if (typeof v === "number") {
    if (!isFinite(v)) return null;
    const f = 10 ** dec;
    return (Math.sign(v) * Math.floor(Math.abs(v) * f * (1 + 1e-12) + 0.5)) / f;
  }
  return v;
};

/* ---------- Évaluation d'une définition (formule, score à points ou score usuel) ---------- */
function calcEval(def) {
  const t = P.tables[def.table];
  if (!t) return { error: T(`La table « ${def.table} » n'existe pas.`, `Table "${def.table}" not found.`) };
  if (def.kind === "score") {
    const S = CALC.SCORES[def.score];
    if (!S) return { error: "score inconnu" };
    const R = CALC.computeScore(def.score, t.rows, def.map || {}, def.opts || {});
    const dec = S.logistic ? 2 : 0;
    const cols = [[def.name, R.values.map(v => cvFmt(v, dec))]];
    Object.entries(R.subs || {}).forEach(([suf, vals]) => cols.push([`${def.name}_${suf}`, vals.map(v => cvFmt(v, 0))]));
    if (R.mort) cols.push([`${def.name}_mortalite_predite`, R.mort.map(v => cvFmt(v, 1))]);
    return { cols, notes: R.notes, nMissComp: R.nMissComp };
  }
  const C = CALC.compile(def.formula, t.cols);
  if (C.error) return { error: C.error };
  let nErr = 0;
  const vals = t.rows.map(r => {
    try {
      const v = cvFmt(C.f(r), def.dec ?? 2);
      return v === "" || (typeof v === "string" && !v.trim()) ? null : v;
    } catch (e) {
      nErr++;
      return null;
    }
  });
  /* « » renvoyé par une formule = manquant */ return {
    cols: [[def.name, vals]],
    vars: C.vars,
    notes: nErr ? [T(`${nErr} ligne(s) en erreur`, `${nErr} row(s) in error`)] : []
  };
}

function calcDico(def, col, vals) {
  const S = def.kind === "score" ? CALC.SCORES[def.score] : null;
  const bin = vals.some(v => v === "Oui" || v === "Non") && vals.every(v => v === null || v === "Oui" || v === "Non");
  const nm = vals.filter(v => !isMissing(v));
  const numeric = nm.length > 0 && nm.every(v => typeof v === "number" || isFinite(num(v)));
  const sub = col !== def.name;
  const ud = numeric ? [...new Set(nm.map(num))] : [];
  const bin01 = numeric && def.kind !== "score" && ud.length <= 2 && ud.every(x => x === 0 || x === 1);
  const fewInt = numeric && def.kind !== "score" && !bin01 && ud.length >= 3 && ud.length <= 10 && ud.every(Number.isInteger);
  const regle =
    def.kind === "score"
      ? `${S.lab}${sub ? ` — ${col.endsWith("_mortalite_predite") ? "mortalité prédite (%)" : "sous-score " + col.slice(def.name.length + 1)}` : ""}. ${S.ref} Composantes manquantes : ${(def.opts || {}).missing === "normal" ? "comptées normales (0 point)" : "score non calculé"}. Variables : ${Object.entries(
          def.map || {}
        )
          .filter(([, m]) => m && m.v)
          .map(
            ([k, m]) =>
              `${(S.inputs.find(x => x.k === k) || {}).lab || k} = ${m.v}${m.u ? " (" + ((CALC.U[(S.inputs.find(x => x.k === k) || {}).unit] || []).find(u => u[0] === m.u) || [, m.u])[1] + ")" : ""}`
          )
          .join(" ; ")}`
      : `${col} = ${def.formula}`;
  return {
    Libelle_FR: def.kind === "score" ? (sub ? col.replace(/_/g, " ") : S.lab) : def.label || col.replace(/_/g, " "),
    Description: regle,
    Regle_derivation: regle,
    Source: "Calculée (application)",
    Statut: "Dérivée",
    Nature: bin || bin01 ? "binaire" : fewInt ? "nominale" : numeric ? "continue" : "nominale",
    Type: bin || bin01 ? "Liste" : numeric ? "Nombre" : "Texte",
    Valeurs_autorisees: bin ? "Oui|Non" : bin01 ? "0|1" : null,
    Commentaire: fewInt ? TYPE_CHK : null,
    Unite: def.kind === "score" ? (S.logistic || col.endsWith("_mortalite_predite") ? "%" : "points") : def.unit || null,
    Min_plausible: def.kind === "score" && !S.logistic && !col.endsWith("_mortalite_predite") ? 0 : null,
    Max_plausible: def.kind === "score" && S.max && !sub ? S.max : null
  };
}

/** Écrit (ou réécrit) les colonnes d'une définition ; renvoie le nombre de valeurs modifiées. */
function calcApply(def, replace) {
  const R = calcEval(def);
  if (R.error) {
    toast(R.error, "err", 7000);
    return null;
  }
  const t = P.tables[def.table];
  let changed = 0,
    created = 0;
  for (const [col, vals] of R.cols) {
    const exists = t.cols.includes(col);
    if (exists && !replace) {
      toast(T(`La colonne « ${col} » existe déjà.`, `Column "${col}" already exists.`), "err");
      return null;
    }
    t.rows.forEach((r, i) => {
      const nv = vals[i];
      if (String(r[col] ?? "") !== String(nv ?? "")) changed++;
      r[col] = nv;
    });
    if (!exists) {
      t.cols.push(col);
      created++;
    }
    COLVER[def.table + "\u0001" + col] = (COLVER[def.table + "\u0001" + col] || 0) + 1;
    addColumn(def.table, col, null, calcDico(def, col, vals));
  }
  def.n = R.cols[0][1].filter(v => v !== null).length;
  def.at = nowISO();
  def.notes = R.notes || [];
  P.log.push({
    Date: nowISO(),
    Table: def.table,
    Cle: "—",
    Variable: R.cols.map(c => c[0]).join(", "),
    Ancienne_valeur: "",
    Nouvelle_valeur: replace ? `(variable recalculée : ${changed} valeur(s) modifiée(s))` : "(variable créée)",
    Source: "Variables calculées",
    Note: def.rule
  });
  return { changed, created, n: def.n, notes: R.notes || [] };
}

/** Variables utilisées par une définition (dépendances). */
function calcDeps(def) {
  if (def.kind === "score")
    return Object.values(def.map || {})
      .filter(m => m && m.v)
      .map(m => m.v);
  const t = P.tables[def.table];
  if (!t || !def.formula) return [];
  const C = CALC.compile(def.formula, t.cols);
  return C && !C.error ? C.vars || [] : [];
}
/** Recalcul en cascade (§ 4.3) : toutes les variables calculées qui dépendent, directement ou non, de def0, dans l'ordre des dépendances. */
function calcCascade(def0) {
  const L = P.calcs || [];
  const same = c => c.table === def0.table;
  const aff = new Set([def0.name]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of L)
      if (same(c) && !aff.has(c.name) && calcDeps(c).some(v => aff.has(v))) {
        aff.add(c.name);
        grew = true;
      }
  }
  aff.delete(def0.name);
  const todo = L.filter(c => same(c) && aff.has(c.name));
  const done = new Set([def0.name]);
  const out = [];
  let guard = 0;
  while (todo.length && guard++ < 500) {
    const i = todo.findIndex(c => calcDeps(c).every(v => !aff.has(v) || done.has(v)));
    const c = todo.splice(i < 0 ? 0 : i, 1)[0];
    const r = calcApply(c, true);
    done.add(c.name);
    out.push({ name: c.name, changed: r ? r.changed : 0 });
  }
  return out;
}
/** Graphe des dépendances entre variables calculées (texte : « A → B »). */
function calcGraph() {
  const L = P.calcs || [];
  const E = [];
  L.forEach(c =>
    calcDeps(c).forEach(v => {
      if (L.some(d => d.table === c.table && d.name === v)) E.push([v, c.name]);
    })
  );
  return E;
}
function calcRule(def) {
  if (def.kind !== "score") return def.formula;
  const S = CALC.SCORES[def.score];
  return `${S.lab} (${S.ref.replace(/\.$/, "")})`;
}
async function calcCreate(def) {
  if (!def.name || !/^[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*$/.test(def.name)) {
    toast(T("Nom de colonne invalide : lettres, chiffres et _ ; commence par une lettre.", "Invalid column name."), "err", 6000);
    return;
  }
  const t = P.tables[def.table];
  const R0 = calcEval(def);
  if (R0.error) {
    toast(R0.error, "err", 7000);
    return;
  }
  const clash = R0.cols.map(c => c[0]).filter(c => t.cols.includes(c));
  let replace = false;
  if (clash.length && CV.editing === def.name) replace = true;
  else if (clash.length) {
    const v = await modal(
      T("Colonne existante", "Existing column"),
      `<p>${T(`La table « ${esc(def.table)} » contient déjà : ${clash.map(esc).join(", ")}. Remplacer ses valeurs ? Les anciennes valeurs restent tracées dans le journal.`, `Replace existing columns?`)}</p>`,
      [
        { label: T("Annuler", "Cancel"), value: null },
        { label: T("Remplacer", "Replace"), value: "r", primary: true }
      ]
    );
    if (v !== "r") return;
    replace = true;
  }
  def.rule = calcRule(def);
  def.id = def.id || uid("c");
  const run = () => calcApply(def, replace);
  const out = t.rows.length > 20000 ? await busy(T("Calcul de la nouvelle variable", "Computing the new variable"), run) : run();
  if (!out) return;
  P.calcs = (P.calcs || []).filter(c => !(c.table === def.table && c.name === def.name));
  P.calcs.push(def);
  (P.recodes = P.recodes || []).push({
    table: def.table,
    src:
      def.kind === "score"
        ? Object.values(def.map || {})
            .filter(m => m && m.v)
            .map(m => m.v)
            .join(", ")
        : (CALC.compile(def.formula, t.cols).vars || []).join(", "),
    name: def.name,
    method: def.kind === "score" ? "score " + def.score : "formule",
    param: def.rule
  });
  const casc = replace ? calcCascade(def) : [];
  CV.editing = null;
  toast(
    T(
      `Variable « ${def.name} » ${replace ? "modifiée" : "créée"} : ${out.n} valeur(s) calculée(s) sur ${t.rows.length}.${casc.length ? ` ${casc.length} variable(s) dépendante(s) recalculée(s) : ${casc.map(x => x.name).join(", ")}.` : ""}`,
      `Variable "${def.name}" ${replace ? "updated" : "created"}: ${out.n} of ${t.rows.length} computed.${casc.length ? ` ${casc.length} dependent variable(s) recomputed.` : ""}`
    ),
    out.n ? "ok" : "warn",
    8000
  );
  renderCalc();
}

/* ---------- Définition courante d'après le formulaire ---------- */
function cvDef() {
  const table = cvTable();
  if (CV.mode === "score") {
    const S = CALC.SCORES[CV.score];
    const map = {};
    S.inputs.forEach(x => {
      const m = CV.smap[CV.score + "." + x.k];
      if (m && m.v) map[x.k] = { ...m };
    });
    return {
      kind: "score",
      table,
      score: CV.score,
      name: (CV.sname || S.name).trim(),
      map,
      opts: { missing: CV.smiss, subs: !!(CV.subs && S.subs), mort: !!(CV.mort && S.mortality) }
    };
  }
  if (CV.mode === "points")
    return {
      kind: "points",
      table,
      name: (CV.pname || "").trim(),
      formula: CALC.pointsFormula(CV.pts, CV.pmiss),
      dec: 2,
      unit: "points",
      label: (CV.pname || "").replace(/_/g, " ")
    };
  const tp = CALC.TPL.find(x => x.id === CV.tpl);
  return {
    kind: "formule",
    table,
    name: (CV.name || "").trim(),
    formula: CV.formula,
    dec: num(CV.dec) >= 0 ? Math.min(8, Math.round(num(CV.dec))) : 2,
    unit: CV.unit,
    label: tp && tp.id !== "libre" ? tp.lab : "",
    tpl: CV.tpl
  };
}

function cvBuildFormula() {
  const tp = CALC.TPL.find(x => x.id === CV.tpl);
  if (!tp || tp.id === "libre") return;
  if (tp.inputs.some(x => !CV.tv[x.k])) {
    CV.formula = "";
    return;
  }
  CV.formula = tp.build(CV.tv, CV.tu, CV.fem);
}
function cvTplDefaults() {
  const tp = CALC.TPL.find(x => x.id === CV.tpl);
  if (!tp) return;
  const cols = cvCols();
  CV.tv = {};
  CV.tu = {};
  tp.inputs.forEach(x => {
    const g = x.date
      ? cols.find(c => /date|naiss|ddn/i.test(c) && !Object.values(CV.tv).includes(c)) || ""
      : CALC.guessVar(x.sex ? "sexe" : x.k === "pas" || x.k === "pad" ? x.k : x.k, cols);
    CV.tv[x.k] = g || "";
    if (x.unit) CV.tu[x.k] = CALC.guessUnit(x.unit, cvVals(g));
    if (x.sex && g) {
      const m = cvMods(g);
      CV.fem = m.find(v => CALC.FEM.test(CALC.nrm(v))) || m[0] || "";
    }
  });
  CV.name = tp.name;
  CV.unit = tp.unit;
  CV.dec = tp.dec;
  CV.edited = false;
  cvBuildFormula();
}
function cvScoreDefaults(force) {
  const S = CALC.SCORES[CV.score];
  const cols = cvCols();
  S.inputs.forEach(x => {
    const key = CV.score + "." + x.k;
    if (CV.smap[key] && !force) return;
    const v = CALC.guessVar(x.k, cols);
    const m = { v };
    if (x.kind === "num") m.u = CALC.guessUnit(x.unit, cvVals(v));
    if (x.kind === "sex" && v) {
      const mods = cvMods(v);
      m.fem = mods.find(z => CALC.FEM.test(CALC.nrm(z))) || "";
    }
    if (x.kind === "bin" && v) {
      const mods = cvMods(v);
      m.yes = mods.filter(z => CALC.truth(z) === true);
      m.no = mods.filter(z => CALC.truth(z) !== true);
    }
    if (x.kind === "cat" && v) {
      m.lv = Object.fromEntries(cvMods(v).map(z => [z, CALC.guessLevel(x.lv, z)]));
    }
    CV.smap[key] = m;
  });
  if (!CV.sname) CV.sname = S.name;
}

/* ---------- Affichage ---------- */
function renderCalc() {
  const host = $("#v-calc");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  if (!P.tables[CV.table]) CV.table = P.cible;
  if (!CV.init) {
    cvTplDefaults();
    CV.init = true;
  }
  cvScoreDefaults(false);
  const tabs = [
    ["formule", T("Formule", "Formula")],
    ["points", T("Score à points", "Points score")],
    ["score", T("Scores usuels", "Standard scores")]
  ];
  host.innerHTML = `<p class="lead">${T("Ajoutez une colonne calculée à partir des variables : une formule (IMC à partir du poids et de la taille, clairance de la créatinine…), un score à points que vous construisez, ou un score usuel d'anesthésie-réanimation (SOFA, IGS II, EuroSCORE II, qSOFA, Lee, Charlson, CHA2DS2-VASc). La règle de calcul est écrite au dictionnaire, la création est inscrite au journal et la variable peut être recalculée après une correction des données.", "Add a computed column: a formula, a points score or a standard score.")}</p>
  <div class="card">
    <div class="cv-top"><label>${T("Table", "Table")} <select id="cv-t">${P.order.map(n => `<option ${n === cvTable() ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <div class="seg" role="group" aria-label="${T("Type de variable calculée", "Kind of computed variable")}">${tabs.map(([k, l]) => `<button class="btn sm ${CV.mode === k ? "pri" : ""}" data-cvm="${k}" aria-pressed="${CV.mode === k}">${l}</button>`).join("")}</div></div>
    <div id="cv-body"></div>
    <h3>${T("Aperçu", "Preview")}</h3><div id="cv-prev" aria-live="polite"></div>
    <div class="res-bar"><button class="btn pri" id="cv-go">${CV.editing ? T(`Enregistrer la modification de « ${esc(CV.editing)} »`, `Save changes to "${esc(CV.editing)}"`) : T("Créer la colonne", "Create the column")}</button>${CV.editing ? ` <button class="btn" id="cv-cancel">${T("Annuler la modification", "Cancel editing")}</button>` : ""}</div>
  </div>
  <div class="card"><h2>${T("Variables calculées du projet", "Computed variables of the project")}</h2><div id="cv-list"></div></div>`;
  $("#cv-t").onchange = e => {
    CV.table = e.target.value;
    CV.smap = {};
    CV.sname = "";
    cvTplDefaults();
    cvScoreDefaults(true);
    renderCalc();
  };
  $$("[data-cvm]", host).forEach(
    b =>
      (b.onclick = () => {
        CV.mode = b.dataset.cvm;
        renderCalc();
      })
  );
  $("#cv-go").onclick = () => calcCreate(cvDef());
  const cc = $("#cv-cancel");
  if (cc)
    cc.onclick = () => {
      CV.editing = null;
      renderCalc();
    };
  (CV.mode === "score" ? cvScoreBody : CV.mode === "points" ? cvPointsBody : cvFormulaBody)($("#cv-body"));
  cvList();
  cvPreview();
}

function cvFormulaBody(box) {
  const tp = CALC.TPL.find(x => x.id === CV.tpl);
  box.innerHTML = `<div class="cv-grid"><label>${T("Modèle", "Template")} <select id="cv-tpl">${CALC.TPL.map(x => `<option value="${x.id}" ${x.id === CV.tpl ? "selected" : ""}>${esc(calcTplLab(x))}</option>`).join("")}</select></label>
    ${tp.inputs
      .map(
        x =>
          `<label>${esc(x.lab)} ${cvColSel("cv-v-" + x.k, CV.tv[x.k], false, x.lab)}</label>${x.unit ? `<label>${T("Unité", "Unit")} ${cvUnitSel("cv-u-" + x.k, x.unit, CV.tu[x.k], x.lab + " — unité")}</label>` : ""}${
            x.sex
              ? `<label>${T("Modalité « femme »", "Female value")} <select id="cv-fem">${cvMods(CV.tv[x.k])
                  .map(m => `<option ${m === CV.fem ? "selected" : ""}>${esc(m)}</option>`)
                  .join("")}</select></label>`
              : ""
          }`
      )
      .join("")}</div>
    ${CALC.TPL_REF[tp.id] ? `<p class="muted small">${T("Référence : ", "Reference: ")}${esc(CALC.TPL_REF[tp.id])}</p>` : ""}
    <label class="blk">${T("Formule", "Formula")} <textarea id="cv-f" rows="3" spellcheck="false" class="mono">${esc(CV.formula)}</textarea></label>
    <div class="cv-grid"><label>${T("Nom de la nouvelle colonne", "New column name")} <input id="cv-n" value="${esc(CV.name)}"></label><label>${T("Unité", "Unit")} <input id="cv-un" value="${esc(CV.unit)}"></label><label>${T("Décimales", "Decimals")} <input id="cv-d" type="number" min="0" max="8" value="${esc(CV.dec)}"></label></div>
    <details><summary>${T("Écrire une formule : opérateurs et fonctions", "Writing a formula")}</summary><p class="small">${T("Variables : leur nom, ou entre accents graves `Nom avec espaces` ou crochets [Nom]. Opérateurs : + − × (*) ÷ (/) ^ ; comparaisons &lt; ≤ (&lt;=) &gt; ≥ (&gt;=) = ≠ (!=) ; et, ou, non. Texte entre guillemets (\"F\"), nombres avec un point décimal (0.85). Une valeur manquante rend le résultat manquant, sauf avec manquant(), defaut(), somme_dispo() (manquante si aucune valeur n'est disponible), somme_dispo0() (0 dans ce cas), moyenne_dispo() (manquante si aucune valeur), nb_dispo() ; min() et max() sont manquants dès qu'une valeur manque. Une comparaison donne Oui/Non et compte 1 ou 0 dans une somme.", "Variables by name, `quoted` or [bracketed]; operators + - * / ^, comparisons, and/or/not.")}</p>
    <ul class="small">${Object.values(CALC.FN)
      .map(f => `<li class="mono">${esc(TX(f[3]))}</li>`)
      .join("")}</ul></details>`;
  $("#cv-tpl").onchange = e => {
    CV.tpl = e.target.value;
    cvTplDefaults();
    if (CV.tpl === "libre") CV.formula = "";
    renderCalc();
  };
  tp.inputs.forEach(x => {
    $("#cv-v-" + x.k).onchange = e => {
      CV.tv[x.k] = e.target.value;
      if (x.unit) CV.tu[x.k] = CALC.guessUnit(x.unit, cvVals(e.target.value));
      if (x.sex) {
        const m = cvMods(e.target.value);
        CV.fem = m.find(v => CALC.FEM.test(CALC.nrm(v))) || m[0] || "";
      }
      cvBuildFormula();
      renderCalc();
    };
    const u = $("#cv-u-" + x.k);
    if (u)
      u.onchange = e => {
        CV.tu[x.k] = e.target.value;
        cvBuildFormula();
        $("#cv-f").value = CV.formula;
        cvPreview();
      };
    const f = $("#cv-fem");
    if (x.sex && f)
      f.onchange = e => {
        CV.fem = e.target.value;
        cvBuildFormula();
        $("#cv-f").value = CV.formula;
        cvPreview();
      };
  });
  const pv = debounce(cvPreview, 250);
  $("#cv-f").oninput = e => {
    CV.formula = e.target.value;
    CV.edited = true;
    pv();
  };
  $("#cv-n").oninput = e => {
    CV.name = e.target.value;
  };
  $("#cv-un").oninput = e => {
    CV.unit = e.target.value;
  };
  $("#cv-d").oninput = e => {
    CV.dec = e.target.value;
    pv();
  };
}

function cvPointsBody(box) {
  const OPS = [
    ["<", "<"],
    ["≤", "≤"],
    [">", ">"],
    ["≥", "≥"],
    ["=", "="],
    ["≠", "≠"],
    ["entre", T("entre (a;b)", "between (a;b)")],
    ["oui", T("vaut oui", "is yes")]
  ];
  box.innerHTML = `<label>${T("Nom du score", "Score name")} <input id="cv-pn" value="${esc(CV.pname)}"></label>
    <table class="jt cv-pts"><caption class="sr">${T("Conditions du score", "Score conditions")}</caption><thead><tr><th>${T("Variable", "Variable")}</th><th>${T("Condition", "Condition")}</th><th>${T("Valeur", "Value")}</th><th>${T("Points", "Points")}</th><th></th></tr></thead><tbody>
    ${CV.pts
      .map(
        (
          r,
          i
        ) => `<tr><td>${cvColSel("cv-pv-" + i, r.v, false, T("Variable de la condition ", "Variable ") + (i + 1))}</td><td><select id="cv-po-${i}" aria-label="${T("Opérateur ", "Operator ")}${i + 1}">${OPS.map(([k, l]) => `<option value="${k}" ${k === r.op ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></td>
      <td><input id="cv-pa-${i}" value="${esc(r.val)}" aria-label="${T("Valeur ", "Value ")}${i + 1}" ${r.op === "oui" ? "disabled" : ""}></td><td><input id="cv-pp-${i}" value="${esc(r.pts)}" size="4" aria-label="${T("Points ", "Points ")}${i + 1}"></td><td><button class="btn xs" data-pdel="${i}" aria-label="${T("Retirer la condition ", "Remove condition ")}${i + 1}">✕</button></td></tr>`
      )
      .join("")}</tbody></table>
    <div class="res-bar"><button class="btn sm" id="cv-padd">${T("+ Ajouter une condition", "+ Add a condition")}</button><label class="chk"><input type="checkbox" id="cv-pm" ${CV.pmiss ? "checked" : ""}> ${T("Valeur manquante : 0 point (sinon le score est manquant)", "Missing value: 0 points")}</label></div>
    <p class="small muted">${T("Formule générée : ", "Generated formula: ")}<code id="cv-pf">${esc(CALC.pointsFormula(CV.pts, CV.pmiss))}</code></p>`;
  const upd = () => {
    $("#cv-pf").textContent = CALC.pointsFormula(CV.pts, CV.pmiss);
    cvPreview();
  };
  const pv = debounce(upd, 250);
  $("#cv-pn").oninput = e => {
    CV.pname = e.target.value;
  };
  CV.pts.forEach((r, i) => {
    $("#cv-pv-" + i).onchange = e => {
      r.v = e.target.value;
      upd();
    };
    $("#cv-po-" + i).onchange = e => {
      r.op = e.target.value;
      renderCalc();
    };
    $("#cv-pa-" + i).oninput = e => {
      r.val = e.target.value;
      pv();
    };
    $("#cv-pp-" + i).oninput = e => {
      r.pts = e.target.value;
      pv();
    };
  });
  $$("[data-pdel]", box).forEach(
    b =>
      (b.onclick = () => {
        CV.pts.splice(+b.dataset.pdel, 1);
        if (!CV.pts.length) CV.pts.push({ v: "", op: ">", val: "", pts: "1" });
        renderCalc();
      })
  );
  $("#cv-padd").onclick = () => {
    CV.pts.push({ v: "", op: ">", val: "", pts: "1" });
    renderCalc();
  };
  $("#cv-pm").onchange = e => {
    CV.pmiss = e.target.checked;
    upd();
  };
}

function cvScoreBody(box) {
  const S = CALC.SCORES[CV.score];
  const detail = (x, m, key) => {
    if (!m.v) return "";
    const id = key.replace(".", "-");
    if (x.kind === "num") return cvUnitSel("cv-su-" + id, x.unit, m.u, x.lab + " — " + T("unité", "unit"));
    if (x.kind === "sex")
      return `<label class="small">${T("femme =", "female =")} <select id="cv-sf-${id}">${cvMods(m.v)
        .map(z => `<option ${z === m.fem ? "selected" : ""}>${esc(z)}</option>`)
        .join("")}</select></label>`;
    if (x.kind === "bin")
      return `<span class="small">${T("compte comme « oui » :", "counts as yes:")} ${cvMods(m.v)
        .slice(0, 12)
        .map(
          (z, j) =>
            `<label class="chk"><input type="checkbox" data-sy="${esc(key)}" value="${esc(z)}" ${(m.yes || []).includes(z) ? "checked" : ""}> ${esc(z)}</label>`
        )
        .join(" ")}</span>`;
    if (x.kind === "cat")
      return cvMods(m.v)
        .slice(0, 12)
        .map(
          z =>
            `<label class="small">${esc(z)} → <select data-sl="${esc(key)}" data-mod="${esc(z)}"><option value="">${T("— ignorée —", "— ignored —")}</option>${x.levels.map(([k, l]) => `<option value="${k}" ${(m.lv || {})[z] === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`
        )
        .join(" ");
    return "";
  };
  box.innerHTML = `<div class="cv-grid"><label>${T("Score", "Score")} <select id="cv-s">${Object.entries(CALC.SCORES)
    .map(([k, s]) => `<option value="${k}" ${k === CV.score ? "selected" : ""}>${esc(s.lab)}</option>`)
    .join("")}</select></label>
      <label>${T("Nom de la colonne", "Column name")} <input id="cv-sn" value="${esc(CV.sname || S.name)}"></label></div>
    <p class="muted small">${T("Référence : ", "Reference: ")}${esc(S.ref)} ${T("Les variables sont reconnues d'après leur nom ; vérifiez chaque association, l'unité et les modalités.", "Check each mapping, unit and categories.")}</p>
    <fieldset><legend>${T("Composante manquante", "Missing component")}</legend><label class="chk"><input type="radio" name="cv-sm" value="strict" ${CV.smiss !== "normal" ? "checked" : ""}> ${T("score non calculé (recommandé pour une analyse)", "score not computed")}</label>
      <label class="chk"><input type="radio" name="cv-sm" value="normal" ${CV.smiss === "normal" ? "checked" : ""}> ${T("comptée normale, 0 point (convention de l'IGS II)", "counted as normal, 0 points")}</label></fieldset>
    ${S.subs ? `<label class="chk"><input type="checkbox" id="cv-ss" ${CV.subs ? "checked" : ""}> ${T("Ajouter aussi une colonne par organe (sous-scores)", "Also add sub-scores")}</label>` : ""}
    ${S.mortality ? `<label class="chk"><input type="checkbox" id="cv-sp" ${CV.mort ? "checked" : ""}> ${T("Ajouter la mortalité hospitalière prédite (%)", "Add predicted mortality (%)")}</label>` : ""}
    <table class="jt cv-map"><caption class="sr">${T("Association des entrées du score aux variables", "Score inputs")}</caption><thead><tr><th>${T("Entrée du score", "Score input")}</th><th>${T("Variable", "Variable")}</th><th>${T("Unité ou modalités", "Unit or categories")}</th></tr></thead><tbody>
    ${S.inputs
      .map(x => {
        const key = CV.score + "." + x.k;
        const m = CV.smap[key] || {};
        return `<tr><td>${esc(x.lab)}${x.opt ? ` <span class="muted small">(${T("facultatif", "optional")})</span>` : ""}</td><td>${cvColSel("cv-sv-" + key.replace(".", "-"), m.v, true, x.lab)}</td><td>${detail(x, m, key)}</td></tr>`;
      })
      .join("")}</tbody></table>`;
  $("#cv-s").onchange = e => {
    CV.score = e.target.value;
    CV.sname = "";
    cvScoreDefaults(false);
    renderCalc();
  };
  $("#cv-sn").oninput = e => {
    CV.sname = e.target.value;
  };
  $$("input[name=cv-sm]", box).forEach(
    r =>
      (r.onchange = e => {
        CV.smiss = e.target.value;
        cvPreview();
      })
  );
  const ss = $("#cv-ss");
  if (ss)
    ss.onchange = e => {
      CV.subs = e.target.checked;
      cvPreview();
    };
  const sp = $("#cv-sp");
  if (sp)
    sp.onchange = e => {
      CV.mort = e.target.checked;
      cvPreview();
    };
  S.inputs.forEach(x => {
    const key = CV.score + "." + x.k;
    const id = key.replace(".", "-");
    $("#cv-sv-" + id).onchange = e => {
      const v = e.target.value;
      const m = { v };
      if (x.kind === "num") m.u = CALC.guessUnit(x.unit, cvVals(v));
      if (x.kind === "sex" && v) {
        const mods = cvMods(v);
        m.fem = mods.find(z => CALC.FEM.test(CALC.nrm(z))) || "";
      }
      if (x.kind === "bin" && v) {
        const mods = cvMods(v);
        m.yes = mods.filter(z => CALC.truth(z) === true);
        m.no = mods.filter(z => CALC.truth(z) !== true);
      }
      if (x.kind === "cat" && v) m.lv = Object.fromEntries(cvMods(v).map(z => [z, CALC.guessLevel(x.lv, z)]));
      CV.smap[key] = m;
      renderCalc();
    };
    const u = $("#cv-su-" + id);
    if (u)
      u.onchange = e => {
        CV.smap[key].u = e.target.value;
        cvPreview();
      };
    const f = $("#cv-sf-" + id);
    if (f)
      f.onchange = e => {
        CV.smap[key].fem = e.target.value;
        cvPreview();
      };
  });
  $$("[data-sy]", box).forEach(
    cb =>
      (cb.onchange = () => {
        const key = cb.dataset.sy;
        const m = CV.smap[key];
        const all = cvMods(m.v);
        m.yes = $$(`[data-sy="${key}"]`, box)
          .filter(c => c.checked)
          .map(c => c.value);
        m.no = all.filter(z => !m.yes.includes(z));
        cvPreview();
      })
  );
  $$("[data-sl]", box).forEach(
    sel =>
      (sel.onchange = () => {
        const m = CV.smap[sel.dataset.sl];
        m.lv = m.lv || {};
        m.lv[sel.dataset.mod] = sel.value;
        cvPreview();
      })
  );
}

function cvPreview() {
  const box = $("#cv-prev");
  if (!box) return;
  const def = cvDef();
  const t = P.tables[def.table];
  if (def.kind !== "score" && !def.formula) {
    box.innerHTML = `<p class="muted">${T("Choisissez les variables ou écrivez une formule.", "Choose variables or write a formula.")}</p>`;
    return;
  }
  const R = calcEval(def);
  if (R.error) {
    box.innerHTML = `<p class="pill err" role="alert">${esc(R.error)}</p>`;
    return;
  }
  const main = R.cols[0][1];
  const nums = main.filter(v => typeof v === "number").sort((a, b) => a - b);
  const nOk = main.filter(v => v !== null).length;
  const key = t.key || (def.table === P.cible ? P.cle : null);
  const used =
    def.kind === "score"
      ? Object.values(def.map || {})
          .filter(m => m && m.v)
          .map(m => m.v)
      : R.vars || [];
  const show = [...new Set(used)].slice(0, 6);
  const rows = t.rows.slice(0, 8);
  box.innerHTML = `<p>${T(`${nOk} valeur(s) calculée(s) sur ${t.rows.length} ligne(s)`, `${nOk} of ${t.rows.length} computed`)}${nums.length ? T(` ; minimum ${fmtN(nums[0], 2)}, médiane ${fmtN(nums[Math.floor(nums.length / 2)], 2)}, maximum ${fmtN(nums[nums.length - 1], 2)}`, ` ; min ${fmtN(nums[0], 2)}, median ${fmtN(nums[Math.floor(nums.length / 2)], 2)}, max ${fmtN(nums[nums.length - 1], 2)}`) : ""}${def.kind === "score" && R.nMissComp ? T(` ; ${R.nMissComp} ligne(s) avec au moins une composante manquante`, ` ; ${R.nMissComp} row(s) with a missing component`) : ""}.</p>
    ${(() => {
      const miss = main.map((v, i) => (v === null ? i : -1)).filter(i => i >= 0);
      if (!miss.length) return "";
      const cnt = new Map();
      let other = 0;
      miss.forEach(i => {
        const r = t.rows[i];
        const m = [...new Set(used)].filter(v => isMissing(r[v]));
        if (m.length) m.forEach(v => cnt.set(v, (cnt.get(v) || 0) + 1));
        else other++;
      });
      return `<p class="small">${T(`Valeurs manquantes produites : ${miss.length}`, `Missing values produced: ${miss.length}`)}${
        cnt.size
          ? T(
              ` — variable source manquante : ${[...cnt.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([v, n]) => `${esc(v)} (${n})`)
                .join(", ")}`,
              ` — missing source: ${[...cnt.entries()].map(([v, n]) => `${esc(v)} (${n})`).join(", ")}`
            )
          : ""
      }${other ? T(` ; ${other} ligne(s) où la formule ne s'applique pas (division par zéro, condition non remplie…)`, `; ${other} row(s) where the formula does not apply`) : ""}.</p>`;
    })()}
    ${(R.notes || []).map(n => `<p class="small warn">⚠ ${esc(n)}</p>`).join("")}
    <div class="tw"><table class="jt"><caption class="sr">${T("Aperçu des 8 premières lignes", "First 8 rows")}</caption><thead><tr>${key ? `<th>${esc(key)}</th>` : ""}${show.map(c => `<th>${esc(c)}</th>`).join("")}${R.cols.map(c => `<th>${esc(c[0])}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr>${key ? `<td>${esc(r[key])}</td>` : ""}${show.map(c => `<td>${esc(r[c] ?? "")}</td>`).join("")}${R.cols.map(c => `<td><b>${esc(c[1][i] === null ? "—" : typeof c[1][i] === "number" ? fmtN(c[1][i], def.kind === "score" ? (c[0].endsWith("_mortalite_predite") ? 1 : CALC.SCORES[def.score].logistic ? 2 : 0) : def.dec) : c[1][i])}</b></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function cvList() {
  const box = $("#cv-list");
  const L = P.calcs || [];
  if (!L.length) {
    box.innerHTML = `<p class="muted">${T("Aucune variable calculée pour l'instant.", "No computed variable yet.")}</p>`;
    return;
  }
  box.innerHTML = `<div class="tw"><table class="jt"><caption class="sr">${T("Variables calculées", "Computed variables")}</caption><thead><tr><th>${T("Colonne", "Column")}</th><th>${T("Table", "Table")}</th><th>${T("Règle", "Rule")}</th><th>${T("Calculées", "Computed")}</th><th>${T("Date", "Date")}</th><th></th></tr></thead><tbody>
    ${L.map((c, i) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.table)}</td><td class="mono small">${esc(c.rule)}</td><td>${esc(c.n)}</td><td>${esc(c.at)}</td><td><button class="btn xs" data-cedit="${i}">${T("Modifier", "Edit")}</button> <button class="btn xs" data-crec="${i}">${T("Recalculer", "Recompute")}</button> <button class="btn xs" data-cdel="${i}">${T("Supprimer", "Delete")}</button></td></tr>`).join("")}</tbody></table></div>
    ${(() => {
      const E = calcGraph();
      return E.length
        ? `<p class="small"><b>${T("Dépendances", "Dependencies")}</b> : ${E.map(([a, b]) => `${esc(a)} → ${esc(b)}`).join(" ; ")}</p>`
        : "";
    })()}
    <p class="small muted">${T("« Recalculer » applique de nouveau la règle aux données actuelles (après une correction ou une standardisation) puis recalcule, dans l'ordre, les variables qui en dépendent ; les valeurs modifiées sont comptées dans le journal. « Modifier » rouvre la définition dans le formulaire.", "Recompute applies the rule to current data, then recomputes dependent variables.")}</p>`;
  $$("[data-crec]", box).forEach(
    b =>
      (b.onclick = () => {
        const c = P.calcs[+b.dataset.crec];
        const out = calcApply(c, true);
        if (out) {
          const casc = calcCascade(c);
          toast(
            T(
              `« ${c.name} » recalculée : ${out.changed} valeur(s) modifiée(s).${casc.length ? ` Variables dépendantes recalculées : ${casc.map(x => `${x.name} (${x.changed})`).join(", ")}.` : ""}`,
              `"${c.name}" recomputed: ${out.changed} change(s).`
            ),
            "ok",
            7000
          );
          renderCalc();
        }
      })
  );
  $$("[data-cedit]", box).forEach(
    b =>
      (b.onclick = () => {
        const c = P.calcs[+b.dataset.cedit];
        CV.table = c.table;
        CV.editing = c.name;
        if (c.kind === "score") {
          Object.assign(CV, {
            mode: "score",
            score: c.score,
            sname: c.name,
            smiss: (c.opts || {}).missing || "strict",
            subs: !!(c.opts || {}).subs,
            mort: (c.opts || {}).mort !== false
          });
          Object.entries(c.map || {}).forEach(([k, m]) => {
            CV.smap[c.score + "." + k] = { ...m };
          });
        } else
          Object.assign(CV, {
            mode: "formule",
            tpl: "libre",
            formula: c.formula,
            name: c.name,
            unit: c.unit || "",
            dec: c.dec ?? 2,
            edited: true
          });
        renderCalc();
        const h = $("#v-calc");
        if (h) h.scrollIntoView({ block: "start" });
        toast(
          T(
            `Modification de « ${c.name} » : changez la formule puis « Enregistrer la modification » ; les variables qui en dépendent seront recalculées.`,
            `Editing "${c.name}".`
          ),
          "info",
          7000
        );
      })
  );
  $$("[data-cdel]", box).forEach(
    b =>
      (b.onclick = async () => {
        const c = P.calcs[+b.dataset.cdel];
        const t = P.tables[c.table];
        const cols = t
          ? t.cols.filter(x => x === c.name || (x.startsWith(c.name + "_") && (dico(c.table, x) || {}).Source === "Calculée (application)"))
          : [];
        const v = await modal(
          T("Supprimer la variable calculée", "Delete computed variable"),
          `<p>${T(`Supprimer de la table « ${esc(c.table)} » : ${cols.map(esc).join(", ") || esc(c.name)} ? La suppression est inscrite au journal ; on peut recréer la variable à tout moment.`, `Delete ${cols.join(", ")}?`)}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: null },
            { label: T("Supprimer", "Delete"), value: "d", primary: true }
          ]
        );
        if (v !== "d") return;
        if (t) {
          t.cols = t.cols.filter(x => !cols.includes(x));
          t.rows.forEach(r => cols.forEach(x => delete r[x]));
          P.dico = P.dico.filter(d => !(d.Feuille === c.table && cols.includes(d.Variable)));
          reindexDico();
          cols.forEach(x => {
            COLVER[c.table + "\u0001" + x] = (COLVER[c.table + "\u0001" + x] || 0) + 1;
          });
        }
        P.log.push({
          Date: nowISO(),
          Table: c.table,
          Cle: "—",
          Variable: cols.join(", ") || c.name,
          Ancienne_valeur: "",
          Nouvelle_valeur: "(variable supprimée)",
          Source: "Variables calculées",
          Note: c.rule
        });
        P.calcs.splice(+b.dataset.cdel, 1);
        toast(T("Variable supprimée.", "Variable deleted."), "ok");
        renderCalc();
      })
  );
}

/** Libellé traduit d'un modèle de variable calculée (audit U-04 : les libellés de CALC.TPL ne sont qu'en français). */
function calcTplLab(x) {
  const L = {
    imc: T("Indice de masse corporelle (kg/m²)", "Body mass index (kg/m²)"),
    sc: T("Surface corporelle, Mosteller (m²)", "Body surface area, Mosteller (m²)"),
    pam: T("Pression artérielle moyenne (mmHg)", "Mean arterial pressure (mmHg)"),
    pf: T("Rapport PaO2/FiO2 (mmHg)", "PaO2/FiO2 ratio (mmHg)"),
    cg: T("Clairance de la créatinine, Cockcroft-Gault (mL/min)", "Creatinine clearance, Cockcroft-Gault (mL/min)"),
    ckdepi: T("DFG estimé, CKD-EPI 2021 (mL/min/1,73 m²)", "Estimated GFR, CKD-EPI 2021 (mL/min/1.73 m²)"),
    jours: T("Durée en jours entre deux dates", "Duration in days between two dates"),
    age: T("Âge révolu à une date (ans)", "Age in completed years at a date (years)"),
    diff: T("Différence entre deux mesures (B − A)", "Difference between two measurements (B − A)"),
    varrel: T("Variation relative en % (B − A) / A", "Relative change in % (B − A) / A"),
    ln: T("Logarithme népérien", "Natural logarithm"),
    libre: T("Formule libre", "Free formula")
  };
  return L[x.id] || x.lab;
}
