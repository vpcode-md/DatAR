// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Versions successives des données d'un projet, historique des exports, explorations gardées.
   - Chaque projet a une version active des données (V1, V2…). Importer une nouvelle extraction crée une version :
     la précédente est archivée telle quelle (toutes ses tables), et l'on peut revenir dessus ou comparer deux versions.
   - Les variables calculées sont recalculées et les corrections du journal réappliquées, si on le demande, sur la nouvelle version.
   - Les versions archivées voyagent dans le Classeur complet (feuilles cachées _VERSION_Vn) ; l'état n'en garde que la liste.
   - Exports : chaque fichier produit est noté (date, nom, taille, version des données).
   - Explorations gardées : profil d'une variable, filtres et tri de la grille, commentaire ; datées et liées à une version.
   ===================================================================== */
const DV_SHEET = /^_VERSION_(V\d+)(?:_\d+)?$/;
const isStateSheet = n => SPECIAL.has(n) || /^_ETAT_APP/.test(n) || DV_SHEET.test(n);
function dvState() {
  if (!P.dv) P.dv = { cur: "", list: [], archives: {} };
  P.dv.archives = P.dv.archives || {};
  return P.dv;
}
const dvCur = () => (P.dv && P.dv.cur) || "";
function dvTablesSummary(src) {
  const o = {};
  (src.order || []).forEach(n => {
    const t = src.tables[n];
    if (t) o[n] = { n: t.rows.length, c: t.cols.length, role: t.role };
  });
  return o;
}
/** Copie de toutes les tables (la version active reste dans P.tables ; on archive une copie indépendante). */
function dvSnapshot() {
  return {
    order: [...P.order],
    cible: P.cible,
    cle: P.cle,
    tables: Object.fromEntries(
      P.order.map(n => {
        const t = P.tables[n];
        return [n, { cols: [...t.cols], role: t.role, rows: t.rows.map(r => ({ ...r })) }];
      })
    )
  };
}
function dvRestore(s) {
  P.tables = {};
  P.order = [];
  s.order.forEach(n => {
    const t = s.tables[n];
    if (!t) return;
    P.tables[n] = { name: n, rows: t.rows, cols: [...t.cols], role: t.role || "source", key: null };
    P.order.push(n);
  });
  P.cible = s.cible;
  P.cle = s.cle;
  for (const k in COLVER) COLVER[k]++;
}
/** Première version : créée au premier chargement des données (ou à la reprise d'un ancien classeur sans versions). */
function dvInit(note) {
  const S = dvState();
  if (S.list.length || !P.order.length) return;
  S.list.push({
    id: "V1",
    d: nowISO(),
    label: note || T("Version initiale", "Initial version"),
    sources: (P._lastFiles || []).slice(0, 20),
    tables: dvTablesSummary(P)
  });
  S.cur = "V1";
}
const dvNext = () => "V" + (Math.max(0, ...dvState().list.map(v => +String(v.id).slice(1) || 0)) + 1);
const dvInfo = id => dvState().list.find(v => v.id === id) || null;
const dvLabel = id => {
  const v = dvInfo(id);
  return v ? `${v.id} (${String(v.d).slice(0, 10)})` : id || "—";
};
/** Données d'une version, sans changer la version active. */
function dvData(id) {
  return id === dvCur() ? { order: P.order, cible: P.cible, cle: P.cle, tables: P.tables } : dvState().archives[id] || null;
}

/** Rendre une autre version active : la version courante est archivée, l'autre est restaurée ; les résultats se recalculent sur elle. */
function dvActivate(id) {
  const S = dvState();
  if (id === S.cur || !S.archives[id]) return false;
  S.archives[S.cur] = dvSnapshot();
  dvRestore(S.archives[id]);
  delete S.archives[id];
  const old = S.cur;
  S.cur = id;
  finalizeProject();
  ficheEvent(T(`Version des données active : ${id} (au lieu de ${old})`, `Active data version: ${id} (was ${old})`));
  return true;
}

/* ---------- Comparaison de deux versions ---------- */
function dvCompare(a, b) {
  const A = dvData(a),
    B = dvData(b);
  if (!A || !B) return null;
  const out = [];
  const names = [...new Set([...A.order, ...B.order])];
  for (const n of names) {
    const ta = A.tables[n],
      tb = B.tables[n];
    if (!ta || !tb) {
      out.push({ table: n, only: ta ? a : b });
      continue;
    }
    const key = (n === A.cible ? A.cle : null) || [A.cle, B.cle].find(k => k && ta.cols.includes(k) && tb.cols.includes(k));
    const colsA = new Set(ta.cols),
      colsB = new Set(tb.cols);
    const common = ta.cols.filter(c => colsB.has(c) && c !== key);
    const r = {
      table: n,
      key,
      nA: ta.rows.length,
      nB: tb.rows.length,
      colsPlus: tb.cols.filter(c => !colsA.has(c)),
      colsMoins: ta.cols.filter(c => !colsB.has(c)),
      idsPlus: 0,
      idsMoins: 0,
      cells: 0,
      changes: [],
      miss: []
    };
    if (key) {
      const mA = new Map(),
        mB = new Map();
      ta.rows.forEach(x => {
        const k = x[key];
        if (!isMissing(k)) mA.set(String(k), x);
      });
      tb.rows.forEach(x => {
        const k = x[key];
        if (!isMissing(k)) mB.set(String(k), x);
      });
      for (const k of mB.keys()) if (!mA.has(k)) r.idsPlus++;
      for (const k of mA.keys()) if (!mB.has(k)) r.idsMoins++;
      for (const [k, xa] of mA) {
        const xb = mB.get(k);
        if (!xb) continue;
        for (const c of common) {
          const va = xa[c],
            vb = xb[c];
          const ea = isMissing(va),
            eb = isMissing(vb);
          if (ea && eb) continue;
          if (ea !== eb || String(va).trim() !== String(vb).trim()) {
            r.cells++;
            if (r.changes.length < 50000) r.changes.push({ Table: n, Cle: k, Variable: c, [a]: ea ? "" : va, [b]: eb ? "" : vb });
          }
        }
      }
    }
    for (const c of common) {
      const pa = ta.rows.length ? ta.rows.filter(x => isMissing(x[c])).length / ta.rows.length : 0,
        pb = tb.rows.length ? tb.rows.filter(x => isMissing(x[c])).length / tb.rows.length : 0;
      if (Math.abs(pa - pb) >= 0.01) r.miss.push({ c, pa, pb });
    }
    r.miss.sort((x, y) => Math.abs(y.pb - y.pa) - Math.abs(x.pb - x.pa));
    out.push(r);
  }
  return out;
}
async function dvCompareDialog(a, b) {
  const R = await busy(T("Comparaison des versions", "Comparing versions"), () => dvCompare(a, b));
  if (!R) return;
  const pct = x => fmtN(100 * x, 1) + " %";
  const html = `<p>${T(`De ${esc(dvLabel(a))} à ${esc(dvLabel(b))}.`, `From ${esc(dvLabel(a))} to ${esc(dvLabel(b))}.`)}</p>
   <table class="data"><thead><tr><th>${T("Table", "Table")}</th><th>${T("Lignes", "Rows")}</th><th>${T("Identifiants ajoutés / retirés", "IDs added / removed")}</th><th>${T("Colonnes ajoutées / retirées", "Columns added / removed")}</th><th>${T("Valeurs modifiées", "Changed values")}</th></tr></thead><tbody>
   ${R.map(r => (r.only ? `<tr><td>${esc(r.table)}</td><td colspan="4" class="muted">${T(`seulement dans ${esc(r.only)}`, `only in ${esc(r.only)}`)}</td></tr>` : `<tr><td><b>${esc(r.table)}</b></td><td>${r.nA} → ${r.nB}</td><td>${r.key ? `+${r.idsPlus} / −${r.idsMoins}` : T("sans clé", "no key")}</td><td>${r.colsPlus.length ? "+" + esc(r.colsPlus.slice(0, 6).join(", ")) + (r.colsPlus.length > 6 ? "…" : "") : ""}${r.colsPlus.length && r.colsMoins.length ? " ; " : ""}${r.colsMoins.length ? "−" + esc(r.colsMoins.slice(0, 6).join(", ")) + (r.colsMoins.length > 6 ? "…" : "") : ""}${!r.colsPlus.length && !r.colsMoins.length ? "—" : ""}</td><td>${r.cells}</td></tr>`)).join("")}</tbody></table>
   ${R.filter(r => r.miss && r.miss.length)
     .map(
       r =>
         `<h4>${T("Données manquantes qui changent", "Missing data changes")} — ${esc(r.table)}</h4><table class="data"><thead><tr><th>${T("Variable", "Variable")}</th><th>${esc(a)}</th><th>${esc(b)}</th></tr></thead><tbody>${r.miss
           .slice(0, 12)
           .map(m => `<tr><td>${esc(m.c)}</td><td>${pct(m.pa)}</td><td>${pct(m.pb)}</td></tr>`)
           .join("")}</tbody></table>`
     )
     .join("")}`;
  const v = await modal(
    T("Comparer deux versions des données", "Compare two data versions"),
    html,
    [
      { label: T("Fermer", "Close"), value: null },
      { label: T("Télécharger le détail des valeurs modifiées (CSV)", "Download changed values (CSV)"), value: "csv" }
    ],
    { wide: true }
  );
  if (v === "csv") {
    const rows = R.flatMap(r => r.changes || []);
    download(slug(projName()) + `_comparaison_${a}_${b}.csv`, csvOf(rows, ["Table", "Cle", "Variable", a, b]), "text/csv");
  }
}

/* ---------- Nouvelle version des données ---------- */
/** Corrections du journal réapplicables : dernière correction par (table, identifiant, variable), comparée aux nouvelles valeurs. */
function dvCorrections(tables, newTables) {
  const last = new Map();
  (P.log || []).forEach(l => {
    if (
      !l ||
      !tables.includes(l.Table) ||
      !l.Cle ||
      l.Cle === "—" ||
      !l.Variable ||
      /,/.test(l.Variable) ||
      /Import|Version|Variables calculées|Pseudonymisation/i.test(String(l.Source || ""))
    )
      return;
    last.set(l.Table + "\u0001" + l.Cle + "\u0001" + l.Variable, l);
  });
  const out = { ok: [], deja: [], conflit: [], absent: [] };
  for (const l of last.values()) {
    const nt = newTables[l.Table];
    const key = l.Table === P.cible ? P.cle : (P.tables[l.Table] || {}).key || P.cle;
    const row = nt && key ? nt.rows.find(r => String(r[key]) === String(l.Cle)) : null;
    if (!row || !nt.cols.includes(l.Variable)) {
      out.absent.push(l);
      continue;
    }
    const cur = isMissing(row[l.Variable]) ? "" : String(row[l.Variable]).trim(),
      oldv = isMissing(l.Ancienne_valeur) ? "" : String(l.Ancienne_valeur).trim(),
      nv = isMissing(l.Nouvelle_valeur) ? "" : String(l.Nouvelle_valeur).trim();
    const same = (x, y) =>
      x === y ||
      (x !== "" && y !== "" && isFinite(num(x)) && isFinite(num(y)) && Math.abs(num(x) - num(y)) <= 1e-9 * Math.max(1, Math.abs(num(x))));
    if (same(cur, nv)) out.deja.push(l);
    else if (same(cur, oldv)) out.ok.push({ l, row });
    else out.conflit.push({ l, cur });
  }
  return out;
}
async function dvImportDialog(files) {
  if (!P.loaded || !files || !files.length) return;
  const sheets = {};
  for (const f of files) {
    const sh = await readWorkbookFile(f);
    const base = f.name.replace(/\.[^.]+$/, "");
    const names = Object.keys(sh).filter(n => !isStateSheet(n));
    names.forEach(sn => {
      let k = files.length > 1 ? (names.length === 1 ? base : base + "_" + sn) : sn;
      let i = 2;
      while (sheets[k]) k = (files.length > 1 ? base + "_" + sn : sn) + "_" + i++;
      sheets[k] = sh[sn];
    });
  }
  const avail = Object.keys(sheets);
  if (!avail.length) {
    toast(T("Aucune table lisible dans ces fichiers.", "No readable table."), "err");
    return;
  }
  const tabs = P.order.filter(n => ["cible", "source", "detail"].includes(P.tables[n].role));
  const norm = s =>
    String(s)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  const guess = n =>
    avail.find(s => norm(s) === norm(n)) ||
    avail.find(s => norm(s).endsWith(norm(n))) ||
    (n === P.cible && avail.length === 1 ? avail[0] : "");
  const html = `<p>${T(`La version active (${esc(dvLabel(dvCur()))}) sera archivée telle quelle ; vous pourrez y revenir ou la comparer. Indiquez, pour chaque table du projet, la table qui la remplace.`, "The active version is archived as is. Map each project table to its new data.")}</p>
   <table class="data"><thead><tr><th>${T("Table du projet", "Project table")}</th><th>${T("Lignes actuelles", "Current rows")}</th><th>${T("Nouvelle version", "New version")}</th></tr></thead><tbody>
   ${tabs.map(n => `<tr><td><b>${esc(n)}</b> <span class="muted small">${esc(roleLabel(P.tables[n].role))}</span></td><td>${P.tables[n].rows.length}</td><td><select data-dvm="${esc(n)}" aria-label="${esc(T("Nouvelle version de ", "New version of ") + n)}"><option value="">${T("— garder les données actuelles —", "— keep current data —")}</option>${avail.map(s => `<option ${guess(n) === s ? "selected" : ""} value="${esc(s)}">${esc(s)} (${sheets[s].length})</option>`).join("")}</select></td></tr>`).join("")}</tbody></table>
   <label>${T("Nom de la version (facultatif)", "Version label (optional)")} <input id="dv-lab" size="40" placeholder="${esc(T("ex. extraction de mars", "e.g. March extraction"))}"></label>`;
  const map = await modal(
    T("Nouvelle version des données", "New data version"),
    html,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Continuer", "Continue"),
        primary: true,
        value: ov => ({
          m: Object.fromEntries(
            $$("[data-dvm]", ov)
              .map(s => [s.dataset.dvm, s.value])
              .filter(x => x[1])
          ),
          lab: $("#dv-lab", ov).value.trim()
        })
      }
    ],
    { wide: true }
  );
  if (!map || !Object.keys(map.m).length) return;
  const newT = {};
  for (const [n, s] of Object.entries(map.m)) {
    const rows = sheets[s];
    const cols = [...(rows.__cols || [])];
    rows.forEach(r =>
      Object.keys(r).forEach(k => {
        if (!cols.includes(k)) cols.push(k);
      })
    );
    newT[n] = { rows, cols };
  }
  if (newT[P.cible] && P.cle && !newT[P.cible].cols.includes(P.cle)) {
    toast(
      T(`La nouvelle table cible n'a pas la colonne identifiant « ${P.cle} ».`, `New target lacks key column "${P.cle}".`),
      "err",
      8000
    );
    return;
  }
  const C = dvCorrections(Object.keys(newT), newT);
  const calcs = (P.calcs || []).filter(c => newT[c.table]);
  const recs = (P.recodes || []).filter(r => newT[r.table] && DV_REPLAY.includes(r.method));
  const nonRep = (P.recodes || []).filter(r => newT[r.table] && !DV_REPLAY.includes(r.method) && !/^score|^formule/.test(String(r.method)));
  const html2 = `<ul>${Object.entries(newT)
    .map(
      ([n, t]) =>
        `<li><b>${esc(n)}</b> : ${P.tables[n].rows.length} → ${t.rows.length} ${T("lignes", "rows")}, ${t.cols.length} ${T("colonnes", "columns")}</li>`
    )
    .join("")}</ul>
   <fieldset class="ms"><legend>${T("À refaire sur la nouvelle version", "Redo on the new version")}</legend>
   <label class="chk"><input type="checkbox" id="dv-calc" ${calcs.length ? "checked" : "disabled"}> ${T(`Recalculer les variables calculées et les scores (${calcs.length})`, `Recompute computed variables (${calcs.length})`)}</label>
   <label class="chk"><input type="checkbox" id="dv-rec" ${recs.length ? "checked" : "disabled"}> ${T(`Rejouer les recodages et calculs de dates (${recs.length})`, `Replay recodes (${recs.length})`)}</label>
   ${nonRep.length ? `<p class="small muted">${T(`À refaire à la main si besoin (classification, imputation, critère composite) : ${esc(nonRep.map(r => r.name).join(", "))}.`, `To redo manually: ${esc(nonRep.map(r => r.name).join(", "))}.`)}</p>` : ""}
   <label class="chk"><input type="checkbox" id="dv-cor" ${C.ok.length ? "checked" : "disabled"}> ${T(`Réappliquer les corrections du journal dont l'ancienne valeur est encore présente (${C.ok.length})`, `Re-apply journal corrections (${C.ok.length})`)}</label>
   <p class="small muted">${T(`Déjà corrigées dans la nouvelle extraction : ${C.deja.length} ; valeur différente des deux (à revoir) : ${C.conflit.length} ; ligne ou variable absente : ${C.absent.length}.`, `Already corrected: ${C.deja.length}; conflicts: ${C.conflit.length}; absent: ${C.absent.length}.`)}</p>
   ${
     C.conflit.length
       ? `<details><summary>${T("Corrections en conflit", "Conflicting corrections")} (${C.conflit.length})</summary><table class="data"><thead><tr><th>${T("Identifiant", "ID")}</th><th>${T("Variable", "Variable")}</th><th>${T("Avant correction", "Before")}</th><th>${T("Corrigée en", "Corrected to")}</th><th>${T("Nouvelle extraction", "New extraction")}</th></tr></thead><tbody>${C.conflit
           .slice(0, 100)
           .map(
             x =>
               `<tr><td>${esc(x.l.Cle)}</td><td>${esc(x.l.Variable)}</td><td>${esc(x.l.Ancienne_valeur)}</td><td>${esc(x.l.Nouvelle_valeur)}</td><td>${esc(x.cur)}</td></tr>`
           )
           .join("")}</tbody></table></details>`
       : ""
   }</fieldset>
   <p class="small">${T("Les résultats exploratoires se recalculeront sur la nouvelle version ; les résultats définitifs figés gardent leurs chiffres et seront signalés comme dépassés.", "Exploratory results will be recomputed; frozen results keep their figures and are flagged.")}</p>`;
  const go2 = await modal(
    T("Créer la nouvelle version", "Create the new version"),
    html2,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Créer la version", "Create version"),
        primary: true,
        value: ov => ({ calc: $("#dv-calc", ov).checked, cor: $("#dv-cor", ov).checked, rec: $("#dv-rec", ov).checked })
      }
    ],
    { wide: true }
  );
  if (!go2) return;
  P._srcFiles = [...files];
  return dvApply(
    newT,
    files.map(f => f.name),
    map.lab,
    go2,
    C,
    calcs,
    recs
  );
}
const DV_REPLAY = ["cut", "map", "ind", "diff", "age"];
function dvApply(newT, srcNames, lab, opt, C, calcs, recs) {
  const S = dvState();
  if (!S.list.length) dvInit();
  const old = S.cur,
    id = dvNext();
  S.archives[old] = dvSnapshot();
  for (const [n, t] of Object.entries(newT)) {
    const oldCols = P.tables[n].cols;
    P.tables[n].rows = t.rows;
    P.tables[n].cols = t.cols;
    if (n === P.cible)
      DERIVED.forEach(d => {
        if (oldCols.includes(d.col) && !t.cols.includes(d.col) && d.need.every(c => t.cols.includes(c))) t.cols.push(d.col);
      });
  }
  recalcDerived();
  for (const k in COLVER) COLVER[k]++;
  let nCalc = 0,
    nCor = 0;
  if (opt.cor)
    C.ok.forEach(({ l, row }) => {
      row[l.Variable] = l.Nouvelle_valeur;
      nCor++;
      P.log.push({
        Date: nowISO(),
        Table: l.Table,
        Cle: l.Cle,
        Variable: l.Variable,
        Ancienne_valeur: l.Ancienne_valeur,
        Nouvelle_valeur: l.Nouvelle_valeur,
        Source: T(`Réapplication sur la version ${id}`, `Re-applied on ${id}`),
        Note: T(`correction du ${String(l.Date).slice(0, 10)} (${l.Source || ""})`, `correction of ${String(l.Date).slice(0, 10)}`)
      });
    });
  if (opt.rec)
    (recs || []).forEach(r => {
      if (recodeApply(r.table, { s: r.src, s2: r.src2, m: r.method, p: r.param, n: r.name }, true)) nCalc++;
    });
  if (opt.calc)
    calcs.forEach(def => {
      const r = calcApply(def, true);
      if (r) nCalc++;
    });
  S.cur = id;
  S.list.push({
    id,
    d: nowISO(),
    label: lab || T("Nouvelle extraction", "New extraction"),
    sources: srcNames.slice(0, 20),
    tables: dvTablesSummary(P),
    from: old,
    recalc: nCalc,
    reappl: nCor,
    conflits: C.conflit.length
  });
  finalizeProject();
  ficheEvent(
    T(
      `Nouvelle version des données ${id} (${srcNames.join(", ")}) ; ${nCor} correction(s) réappliquée(s), ${nCalc} variable(s) recalculée(s) ; ${old} archivée`,
      `New data version ${id}`
    )
  );
  toast(T(`Version ${id} créée et active. ${old} reste disponible (onglet Projets).`, `Version ${id} created and active.`), "ok", 8000);
  return id;
}

/* ---------- Classeur complet : versions archivées en feuilles cachées ---------- */
function dvSheets(add) {
  const S = dvState();
  for (const [id, snap] of Object.entries(S.archives)) {
    const js = JSON.stringify(snap);
    const chunks = js.match(/[\s\S]{1,30000}/g) || [""];
    const per = 900000;
    for (let k = 0; k * per < chunks.length; k++)
      add(
        `_VERSION_${id}${k ? "_" + k : ""}`,
        sheetFromRows(
          chunks.slice(k * per, (k + 1) * per).map(c => ({ json: c })),
          ["json"]
        )
      );
  }
}
function dvReadSheets(sheets) {
  const S = dvState();
  const by = {};
  Object.keys(sheets)
    .sort()
    .forEach(n => {
      const m = DV_SHEET.exec(n);
      if (!m) return;
      (by[m[1]] = by[m[1]] || []).push(sheets[n].map(r => r.json ?? Object.values(r)[0]).join(""));
    });
  for (const [id, parts] of Object.entries(by)) {
    try {
      S.archives[id] = JSON.parse(parts.join(""));
    } catch (e) {
      toast(T(`Version archivée ${id} illisible : ignorée.`, `Archived version ${id} unreadable.`), "warn");
    }
  }
}

/* ---------- Historique des exports ---------- */
function noteExport(filename, size) {
  if (!P.loaded && !isRegistered()) return;
  P.exports = P.exports || [];
  P.exports.push({ d: nowISO(), f: String(filename), o: size || 0, dv: dvCur() });
  if (P.exports.length > 1000) P.exports.splice(0, P.exports.length - 1000);
}

/* ---------- Explorations gardées ---------- */
function exploSnap(table, col) {
  const p = profile(table, col);
  const D = p.desc || {};
  const m = { N: p.N, n: p.n, miss: p.miss, pmiss: p.pmiss, distinct: p.distinct, issues: p.issues.slice(0, 12) };
  if (D.n)
    Object.assign(m, {
      mean: D.mean,
      sd: D.sd,
      median: D.median,
      q1: D.q1,
      q3: D.q3,
      min: D.min,
      max: D.max,
      outliers: D.outliers,
      extremes: D.extremes,
      implaus: (p.implaus || []).length
    });
  if (p.counts) m.counts = p.counts.slice(0, 12);
  if (p.dmin) {
    m.dmin = isoDate(p.dmin);
    m.dmax = isoDate(p.dmax);
  }
  let nf = P.tables[table].rows.length;
  if (EX.filters.length) nf = applyFilters(P.tables[table].rows, EX.filters).length;
  m.nFiltre = nf;
  return m;
}
async function exploKeep() {
  if (!EX.table || !EX.sel) {
    toast(T("Choisissez d'abord une variable.", "Pick a variable first."), "warn");
    return;
  }
  const r = await modal(
    T("Garder cette exploration", "Keep this exploration"),
    `<p>${T(`Variable « ${esc(EX.sel)} » de la table « ${esc(EX.table)} », version ${esc(dvLabel(dvCur()))}${exAllFilters().length ? T(", avec les filtres de la grille", ", with the grid filters") : ""}.`, "")}</p>
    <label>${T("Nom", "Name")} <input id="xk-n" size="50" value="${esc(EX.sel + (exAllFilters().length ? " (" + T("filtré", "filtered") + ")" : ""))}"></label>
    <label>${T("Commentaire (ce que vous avez vu, ce que vous avez décidé)", "Comment (what you saw, what you decided)")}<textarea id="xk-c" rows="4" style="width:100%"></textarea></label>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      { label: T("Garder", "Keep"), primary: true, value: ov => ({ n: $("#xk-n", ov).value.trim(), c: $("#xk-c", ov).value.trim() }) }
    ]
  );
  if (!r) return;
  P.explos = P.explos || [];
  const x = {
    id: uid("x"),
    name: r.n || EX.sel,
    comment: r.c,
    d: nowISO(),
    dv: dvCur(),
    table: EX.table,
    col: EX.sel,
    filters: JSON.parse(JSON.stringify(exAllFilters())),
    sort: EX.sortCol ? [EX.sortCol, EX.sortDir] : null,
    m: exploSnap(EX.table, EX.sel)
  };
  P.explos.push(x);
  ficheEvent(T(`Exploration gardée : ${x.name} (${x.dv})`, `Exploration kept: ${x.name}`));
  toast(T("Exploration gardée (onglet Projets et Explorateur).", "Exploration kept."), "ok");
  renderExplorer();
}
function exploOpen(id) {
  const x = (P.explos || []).find(e => e.id === id);
  if (!x) return;
  if (!P.tables[x.table]) {
    toast(T("Cette table n'existe pas dans la version active.", "Table missing in the active version."), "warn");
    return;
  }
  EX.table = x.table;
  EX.sel = x.col;
  EX.filters = JSON.parse(JSON.stringify(x.filters || []));
  EX.page = 0;
  if (x.sort) {
    EX.sortCol = x.sort[0];
    EX.sortDir = x.sort[1];
  }
  go("explorer");
}
/** Même exploration sur la version active : tableau avant / maintenant. */
function exploCompareHTML(x) {
  if (!P.tables[x.table] || !P.tables[x.table].cols.includes(x.col))
    return `<p class="muted">${T("Variable absente de la version active.", "Variable missing in the active version.")}</p>`;
  const sv = { t: EX.table, f: EX.filters };
  EX.filters = x.filters || [];
  let now;
  try {
    now = exploSnap(x.table, x.col);
  } finally {
    EX.filters = sv.f;
  }
  const f = (v, d = 2) => (v === undefined || v === null ? "—" : typeof v === "number" ? fmtN(v, d) : esc(v));
  const rows = [
    ["N", "N", 0],
    [T("Lignes après filtres", "Rows after filters"), "nFiltre", 0],
    [T("Manquants", "Missing"), "miss", 0],
    [T("Manquants (%)", "Missing (%)"), "pmiss", 3],
    [T("Modalités distinctes", "Distinct"), "distinct", 0],
    [T("Moyenne", "Mean"), "mean"],
    [T("Écart type", "SD"), "sd"],
    [T("Médiane", "Median"), "median"],
    ["Q1", "q1"],
    ["Q3", "q3"],
    ["Min", "min"],
    ["Max", "max"],
    [T("Atypiques (Tukey)", "Outliers"), "outliers", 0],
    [T("Extrêmes (3 IQR)", "Extremes"), "extremes", 0],
    [T("Hors bornes plausibles", "Implausible"), "implaus", 0],
    [T("Première date", "First date"), "dmin"],
    [T("Dernière date", "Last date"), "dmax"]
  ].filter(([, k]) => x.m[k] !== undefined || now[k] !== undefined);
  const diff = (a, b) => a !== undefined && b !== undefined && String(a) !== String(b);
  return `<table class="data"><thead><tr><th>${T("Mesure", "Measure")}</th><th>${esc(dvLabel(x.dv))} · ${esc(String(x.d).slice(0, 10))}</th><th>${esc(dvLabel(dvCur()))} · ${T("maintenant", "now")}</th></tr></thead><tbody>
    ${rows.map(([lab, k, d]) => `<tr class="${diff(x.m[k], now[k]) ? "chg" : ""}"><td>${lab}</td><td>${f(x.m[k], d)}</td><td>${f(now[k], d)}</td></tr>`).join("")}</tbody></table>
    ${(now.issues || []).length || (x.m.issues || []).length ? `<p class="small"><b>${T("Anomalies", "Issues")}</b> — ${T("alors", "then")} : ${esc((x.m.issues || []).join(" ; ") || "—")}<br>${T("maintenant", "now")} : ${esc((now.issues || []).join(" ; ") || "—")}</p>` : ""}`;
}
async function exploCompareDialog(id) {
  const x = (P.explos || []).find(e => e.id === id);
  if (!x) return;
  await modal(
    T(`Exploration « ${x.name} »`, `Exploration "${x.name}"`),
    `<p class="small muted">${T(`${esc(x.table)} › ${esc(x.col)}${(x.filters || []).length ? " ; filtres : " + esc(filterText({ table: x.table, rows: [] }, x.filters)) : ""}`, "")}</p>${x.comment ? `<p><b>${T("Commentaire", "Comment")} :</b> ${esc(x.comment)}</p>` : ""}${exploCompareHTML(x)}`,
    [{ label: T("Fermer", "Close"), value: null }],
    { wide: true }
  );
}
function exploListHTML(compact) {
  const L = P.explos || [];
  if (!L.length)
    return compact
      ? ""
      : `<p class="muted">${T("Aucune exploration gardée. Dans l'Explorateur, choisissez une variable puis « Garder cette exploration ».", "No kept exploration.")}</p>`;
  return `<table class="data"><thead><tr><th>${T("Nom", "Name")}</th><th>${T("Variable", "Variable")}</th><th>${T("Données", "Data")}</th><th>${T("Date", "Date")}</th><th>${T("Commentaire", "Comment")}</th><th></th></tr></thead><tbody>
   ${L.slice()
     .reverse()
     .map(
       x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.table)} › ${esc(x.col)}${(x.filters || []).length ? ` <span class="pill muted">${T("filtré", "filtered")}</span>` : ""}</td><td>${esc(x.dv || "—")}</td><td>${esc(String(x.d).slice(0, 10))}</td><td class="small">${esc(String(x.comment || "").slice(0, 120))}</td>
   <td class="nowrap"><button class="btn xs" data-xo="${esc(x.id)}">${T("Rouvrir", "Open")}</button> <button class="btn xs" data-xc="${esc(x.id)}">${T("Comparer à maintenant", "Compare to now")}</button> <button class="btn xs" data-xd="${esc(x.id)}" aria-label="${esc(T("Supprimer l'exploration ", "Delete exploration ") + x.name)}">✕</button></td></tr>`
     )
     .join("")}</tbody></table>`;
}
function bindExploList(host, rerender) {
  $$("[data-xo]", host).forEach(b => (b.onclick = () => exploOpen(b.dataset.xo)));
  $$("[data-xc]", host).forEach(b => (b.onclick = () => exploCompareDialog(b.dataset.xc)));
  $$("[data-xd]", host).forEach(
    b =>
      (b.onclick = async () => {
        const x = (P.explos || []).find(e => e.id === b.dataset.xd);
        if (!x) return;
        const ok = await modal(
          T("Supprimer l'exploration", "Delete exploration"),
          `<p>${T(`Supprimer « ${esc(x.name)} » ? Les données ne sont pas touchées.`, "Delete? Data are untouched.")}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: false },
            { label: T("Supprimer", "Delete"), value: true, primary: true }
          ]
        );
        if (!ok) return;
        P.explos = P.explos.filter(e => e.id !== x.id);
        ficheEvent(T(`Exploration supprimée : ${x.name}`, `Exploration deleted: ${x.name}`));
        rerender();
      })
  );
}
/** Annexe « qualité des données » (rapport) : une ligne par exploration gardée. */
function exploAnnexRows() {
  return (P.explos || []).map(x => ({
    Nom: x.name,
    Table: x.table,
    Variable: x.col,
    Version: x.dv || "",
    Date: String(x.d).slice(0, 10),
    N: x.m.N,
    Manquants: x.m.miss,
    Anomalies: (x.m.issues || []).join(" ; "),
    Commentaire: x.comment || ""
  }));
}
