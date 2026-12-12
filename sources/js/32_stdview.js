// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Onglet « Standardisation » : vérification des formats de toutes les colonnes (moteur SC, 21_stdcheck.js),
   corrections proposées valeur par valeur, modifiables, appliquées sur demande et inscrites au journal.
   ===================================================================== */
const STD = { table: "*", res: null, sel: {}, edits: {}, open: {} };
const STD_SEV = () => ({ bloquant: T("bloquant", "blocking"), majeur: T("à corriger", "to fix"), mineur: T("mineur", "minor") });
const STD_PRIO = { espaces: 0, encodage: 1, casse: 2 };
function stdInit() {
  const tabs = STD.table === "*" ? P.order.filter(n => P.tables[n].role !== "archive") : [STD.table];
  const out = { items: [], names: [], cols: 0, cells: 0, ok: 0, at: nowISO() };
  const jobs = [];
  for (const tn of tabs) {
    const t = P.tables[tn];
    if (!t) continue;
    SC.colNames(t.cols).forEach(x => out.names.push({ table: tn, ...x }));
    t.cols.forEach(c => jobs.push([tn, c]));
  }
  return { out, jobs };
}
function stdOne(out, tn, c) {
  const t = P.tables[tn];
  const d = dico(tn, c) || {};
  const isKey = c === (t.key || (tn === P.cible ? P.cle : null)) || (d.Nature === "id" && isIdName(c));
  const info = {
    name: c,
    label: d.Libelle_FR || "",
    nature: d.Nature || "",
    allowed: allowed(d) || [],
    unit: d.Unite || "",
    min: num(d.Min_plausible),
    max: num(d.Max_plausible),
    isKey,
    unique: t.unique,
    dupCheck: tn === P.cible && isKey
  };
  const vals = t.rows.map(r => r[c]);
  const R = SC.analyze(vals, info);
  out.cols++;
  out.cells += R.nNonMiss;
  out.ok += R.nOk ?? R.nNonMiss;
  R.issues.forEach(is => {
    out.items.push({ id: "i" + out.items.length, table: tn, col: c, kind: R.kind, ...is });
  });
}
function stdFinish(out) {
  if (P.fiche) ficheMark("std_ok");
  STD.res = out;
  STD.sel = Object.fromEntries(out.items.map(x => [x.id, !!x.auto && !x.manual && !x.flagOnly]));
  STD.edits = {};
  STD.open = {};
  return out;
}
function stdRun() {
  const { out, jobs } = stdInit();
  jobs.forEach(([tn, c]) => stdOne(out, tn, c));
  return stdFinish(out);
}
/** Même vérification, avec la barre de progression (une étape par variable). */
async function stdRunAsync() {
  const { out, jobs } = stdInit();
  await withProgress(T("Vérification des formats", "Checking formats"), async p => {
    for (let i = 0; i < jobs.length; i++) {
      const [tn, c] = jobs[i];
      await p.tick(
        i / jobs.length,
        T(`Variable « ${c} » (${tn}) — ${i + 1} sur ${jobs.length}`, `Variable "${c}" (${tn}) — ${i + 1} of ${jobs.length}`)
      );
      stdOne(out, tn, c);
    }
  });
  return stdFinish(out);
}
function renderStd() {
  const host = $("#v-std");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const R = STD.res;
  const sev = STD_SEV();
  const fv = v =>
    v === null || v === undefined
      ? T("(manquant)", "(missing)")
      : typeof v === "number"
        ? fmtN(v, Math.min(6, (String(v).split(".")[1] || "").length))
        : String(v);
  host.innerHTML = `<p class="lead">${T("Vérifie que chaque variable suit un format unique et standard — dates, nombres, unités, modalités, identifiants, texte — et propose les corrections. Rien n'est modifié sans votre accord : cochez les corrections, ajustez-les si besoin, puis appliquez ; chaque valeur modifiée est inscrite au journal (source « Standardisation des formats »).", "Checks that each variable uses a single standard format and proposes corrections; nothing changes without your consent; every change is logged.")}</p>
  <div class="toolbar"><label>${T("Tables", "Tables")}<select id="std-t"><option value="*">${T("Toutes les tables", "All tables")}</option>${P.order.map(n => `<option value="${esc(n)}" ${STD.table === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label><button class="btn pri sm" id="std-run">${R ? T("Relancer la vérification", "Re-run") : T("Vérifier les formats", "Check formats")}</button>${R ? `<button class="btn sm" id="std-csv">${T("Exporter le rapport (.csv)", "Export report (.csv)")}</button>` : ""}</div>
  ${
    R
      ? `<div class="kpis"><div class="k"><b>${R.cols}</b><span>${T("variables vérifiées", "variables checked")}</span></div><div class="k"><b>${R.items.length}</b><span>${T("constats", "findings")}</span></div><div class="k"><b>${R.items.filter(x => x.sev === "bloquant").length}</b><span>${T("bloquants", "blocking")}</span></div><div class="k"><b>${R.cells ? fmtN((100 * R.ok) / R.cells, 1) : "—"} %</b><span>${T("valeurs déjà au format standard", "values already standard")}</span></div></div>
  ${
    R.items.length
      ? `<div class="res-bar"><button class="btn sm" id="std-safe">${T("Cocher les corrections sûres", "Select safe fixes")}</button><button class="btn sm" id="std-none">${T("Tout décocher", "Clear")}</button><button class="btn pri sm" id="std-apply">${T("Appliquer les corrections cochées", "Apply selected fixes")}</button></div>
  <table class="data std"><thead><tr><th>${T("Appliquer", "Apply")}</th><th>${T("Gravité", "Severity")}</th><th>${T("Table", "Table")}</th><th>${T("Variable", "Variable")}</th><th>${T("Constat", "Finding")}</th><th>${T("Valeurs", "Values")}</th><th>${T("Exemples (avant → après)", "Examples (before → after)")}</th></tr></thead><tbody>
  ${R.items
    .map(
      x => `<tr class="sev-${x.sev}"><td>${x.info ? "" : `<input type="checkbox" data-sk="${x.id}" ${STD.sel[x.id] ? "checked" : ""} aria-label="${esc(T("Appliquer", "Apply") + " : " + x.col + " — " + x.code)}">`}</td><td><span class="pill ${x.sev === "bloquant" ? "warn" : x.sev === "majeur" ? "info" : ""}">${sev[x.sev]}</span></td><td>${esc(x.table)}</td><td><b>${esc(x.col)}</b><div class="muted">${esc(x.kind)}</div></td>
    <td>${esc(x.label)}${x.manual ? `<div class="muted">${T("Correction à décider : proposition modifiable ci-contre.", "Decide the fix: editable proposal.")}</div>` : ""}</td><td>${x.n}</td><td>${x.examples
      .map(([a, b]) => {
        const e = STD.edits[x.id];
        const bb = e && String(a) in e ? e[String(a)] : b;
        return `<code>${esc(String(a))}</code> → <code>${esc(x.flagOnly && bb === a ? T("(inchangée)", "(unchanged)") : fv(bb))}</code>`;
      })
      .join(
        "<br>"
      )}${x.map.size && !x.info ? `<div><button class="btn xs" data-so="${x.id}" aria-expanded="${STD.open[x.id] ? "true" : "false"}">${T(`Voir et modifier (${x.map.size})`, `View and edit (${x.map.size})`)}</button></div>${STD.open[x.id] ? stdEditor(x) : ""}` : ""}</td></tr>`
    )
    .join("")}</tbody></table>`
      : `<p class="ok">${T("Aucun écart de format détecté.", "No format issue found.")}</p>`
  }
  ${R.names.length ? `<details class="checks"><summary>${T(`Noms de colonnes non standard (${R.names.length}) — information`, `Non-standard column names (${R.names.length})`)}</summary><ul>${R.names.map(x => `<li><b>${esc(x.table)} · ${esc(x.col)}</b> : ${esc(x.label)}</li>`).join("")}</ul><p class="muted">${T("Les noms ne sont pas modifiés automatiquement (dictionnaire, analyses et scripts y font référence) ; renommez-les à la source si besoin.", "Names are not changed automatically.")}</p></details>` : ""}`
      : ""
  }`;
  $("#std-t").onchange = e => {
    STD.table = e.target.value;
    STD.res = null;
    renderStd();
  };
  $("#std-run").onclick = async () => {
    const t0 = performance.now();
    await stdRunAsync();
    renderStd();
    toast(T(`Vérification terminée en ${fmtN((performance.now() - t0) / 1000, 1)} s.`, "Check done."), "ok");
  };
  if (!R) return;
  const csv = $("#std-csv");
  if (csv)
    csv.onclick = () => {
      const rows = R.items
        .map(x => ({
          Table: x.table,
          Variable: x.col,
          Type: x.kind,
          Gravite: sev[x.sev],
          Constat: x.label,
          Valeurs: x.n,
          Exemples: x.examples.map(([a, b]) => `${a} -> ${fv(b)}`).join(" | "),
          Cochee: STD.sel[x.id] ? "oui" : "non"
        }))
        .concat(
          R.names.map(x => ({
            Table: x.table,
            Variable: x.col,
            Type: "nom",
            Gravite: T("information", "info"),
            Constat: x.label,
            Valeurs: "",
            Exemples: "",
            Cochee: ""
          }))
        );
      download(
        slug(projName()) + "_standardisation.csv",
        apiCSV(rows, ["Table", "Variable", "Type", "Gravite", "Constat", "Valeurs", "Exemples", "Cochee"]),
        "text/csv"
      );
    };
  $$("[data-sk]", host).forEach(
    cb =>
      (cb.onchange = () => {
        STD.sel[cb.dataset.sk] = cb.checked;
      })
  );
  $$("[data-so]", host).forEach(
    b =>
      (b.onclick = () => {
        STD.open[b.dataset.so] = !STD.open[b.dataset.so];
        renderStd();
        const nb = $(`[data-so="${b.dataset.so}"]`);
        if (nb) nb.focus();
      })
  );
  $$("[data-se]", host).forEach(
    inp =>
      (inp.onchange = () => {
        const [k, q] = inp.dataset.se.split("|");
        const x = R.items.find(z => z.id === k);
        const old = [...x.map.keys()][+q];
        (STD.edits[k] = STD.edits[k] || {})[old] = inp.value === "" ? null : inp.value;
        STD.sel[k] = true;
        const pos = inp.dataset.se;
        renderStd();
        const ni = $(`[data-se="${pos}"]`);
        if (ni) ni.focus();
      })
  );
  const safe = $("#std-safe");
  if (safe)
    safe.onclick = () => {
      R.items.forEach(x => {
        STD.sel[x.id] = !!x.auto && !x.manual;
      });
      renderStd();
    };
  const none = $("#std-none");
  if (none)
    none.onclick = () => {
      R.items.forEach(x => {
        STD.sel[x.id] = false;
      });
      renderStd();
    };
  const ap = $("#std-apply");
  if (ap) ap.onclick = () => stdApply();
}
function stdEditor(x) {
  const ks = [...x.map.keys()].slice(0, 300);
  const cur = k => (STD.edits[x.id] && k in STD.edits[x.id] ? STD.edits[x.id][k] : x.map.get(k));
  return `<table class="data mini"><thead><tr><th>${T("Valeur actuelle", "Current value")}</th><th>${T("Nouvelle valeur (vide = manquant)", "New value (empty = missing)")}</th></tr></thead><tbody>${ks.map((k, q) => `<tr><td><code>${esc(k)}</code></td><td><input data-se="${x.id}|${q}" value="${esc(cur(k) === null || cur(k) === undefined ? "" : String(cur(k)))}" aria-label="${esc(T("Nouvelle valeur pour", "New value for") + " " + k)}" style="width:160px"></td></tr>`).join("")}</tbody></table>${x.map.size > 300 ? `<p class="muted">${T(`300 premières valeurs sur ${x.map.size}.`, `First 300 of ${x.map.size}.`)}</p>` : ""}`;
}
async function stdApply() {
  const R = STD.res;
  const chosen = R.items.filter(x => STD.sel[x.id] && !x.info);
  if (!chosen.length) {
    toast(T("Aucune correction cochée.", "No fix selected."), "warn");
    return 0;
  }
  const groups = new Map();
  chosen.forEach(x => {
    const k = x.table + "\u0001" + x.col;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(x);
  });
  let cells = 0;
  const plan = [];
  for (const [k, xs] of groups) {
    const [tn, col] = k.split("\u0001");
    xs.sort((a, b) => (STD_PRIO[a.code] ?? 9) - (STD_PRIO[b.code] ?? 9));
    const m = new Map(),
      why = new Map();
    xs.forEach(x =>
      x.map.forEach((v, old) => {
        const e = STD.edits[x.id];
        m.set(old, e && old in e ? (e[old] === null ? null : typeof v === "number" && isFinite(num(e[old])) ? num(e[old]) : e[old]) : v);
        why.set(old, x.code);
      })
    );
    const t = P.tables[tn];
    t.rows.forEach((r, i) => {
      const v = r[col];
      if (v === null || v === undefined || String(v).trim() === "") return;
      if (m.has(String(v)) && String(m.get(String(v)) ?? "") !== String(v)) cells++;
    });
    plan.push({ tn, col, m, why, xs });
  }
  const ok = await modal(
    T("Appliquer les corrections", "Apply fixes"),
    `<p>${T(`${cells} valeur(s) vont être modifiées dans ${groups.size} variable(s). Chaque modification est inscrite au journal et peut être retrouvée ; pensez à exporter le classeur complet avant si vous voulez garder l'état actuel.`, `${cells} value(s) will change in ${groups.size} variable(s); every change is logged.`)}</p>`,
    [
      { label: T("Annuler", "Cancel"), value: false },
      { label: T("Appliquer", "Apply"), primary: true, value: true }
    ]
  );
  if (!ok) return 0;
  let done = 0;
  await withProgress(T("Application des corrections", "Applying fixes"), async pr => {
    let gi = 0;
    for (const g of plan) {
      await pr.tick(gi++ / plan.length, T(`Variable « ${g.col} » (${g.tn})`, `Variable "${g.col}" (${g.tn})`));
      const t = P.tables[g.tn];
      t.rows.forEach((r, i) => {
        const v = r[g.col];
        if (v === null || v === undefined || String(v).trim() === "") return;
        const key = String(v);
        if (!g.m.has(key)) return;
        if (setCell(g.tn, i, g.col, g.m.get(key), "Standardisation des formats", g.why.get(key))) done++;
      });
      const d = dico(g.tn, g.col);
      if (d) {
        const u = g.xs.find(x => x.code === "unite" && x.unit);
        if (u && !d.Unite) d.Unite = u.unit;
        if (g.xs.some(x => x.code === "date_format")) {
          if (!d.Nature || d.Nature === "nominale" || d.Nature === "texte") d.Nature = "date";
          d.Type = "Date";
        }
      }
    }
    await pr.tick(1, T("Nouvelle vérification", "Re-checking"));
  });
  reindexDico();
  toast(T(`${done} valeur(s) standardisée(s) ; détail au journal des modifications.`, `${done} value(s) standardised.`), "ok", 7000);
  stdRun();
  renderStd();
  return done;
}
