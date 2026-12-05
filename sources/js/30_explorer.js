// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Explorateur (à la manière de Data Wrangler / jamovi) : grille paginée,
   profil de variable, réglage du type de mesure, recodage, édition.
   ===================================================================== */
const EX = { table: null, page: 0, per: 50, sel: null, q: "", sortCol: null, sortDir: 1, filters: [], onlyIssues: false, row: null };

/* Cache des profils : recalculés seulement si la table, le journal ou le dictionnaire de la variable changent (sinon chaque clic recalculait toutes les colonnes). */
const PROF_CACHE = new WeakMap();
function profileCached(tableName, col) {
  const t = P.tables[tableName]; const d = dico(tableName, col) || {}; const key = [t.rows.length, COLVER[tableName + "\u0001" + col] || 0, t.cols.length, d.Nature, d.Valeurs_autorisees, d.Min_plausible, d.Max_plausible, d.Description, d.Type, (P.recodes || []).length].join("|");
  let m = PROF_CACHE.get(t.rows); if (!m) { m = new Map(); PROF_CACHE.set(t.rows, m); } const c = m.get(col); if (c && c.key === key) return c.p;
  const pr = profile(tableName, col); m.set(col, { key, p: pr }); return pr;
}
function profile(tableName, col, rowsOverride) {
  const t = P.tables[tableName]; const rows = rowsOverride || t.rows; const d = dico(tableName, col) || {}; const nat = d.Nature || "nominale";
  const vals = rows.map(r => r[col]); const miss = vals.filter(isMissing).length; const n = vals.length - miss;
  const out = { table: tableName, col, nat, n, N: vals.length, miss, pmiss: vals.length ? miss / vals.length : 0, dico: d, hasDico: !!(d && (d.Description || d.Valeurs_autorisees || d.Type)), issues: [] };
  const present = vals.filter(v => !isMissing(v));
  out.distinct = new Set(present.map(String)).size;
  if (nat === "continue") {
    const x = present.map(num); const bad = x.filter(v => !isFinite(v)).length; if (bad) out.issues.push(`${bad} ${T("valeur(s) non numérique(s)", "non-numeric value(s)")}`);
    out.desc = S.describe(x.filter(isFinite)); out.sw = S.shapiroWilk(x.filter(isFinite));
    const lo = num(d.Min_plausible), hi = num(d.Max_plausible);
    out.outIdx = rows.map((r, i) => [i, num(r[col])]).filter(([, v]) => isFinite(v) && (v < out.desc.outLo || v > out.desc.outHi)).map(([i]) => i);
    out.implaus = rows.map((r, i) => [i, num(r[col])]).filter(([, v]) => isFinite(v) && ((isFinite(lo) && v < lo) || (isFinite(hi) && v > hi))).map(([i]) => i);
    if (out.implaus.length) out.issues.push(`${out.implaus.length} ${T("valeur(s) hors bornes plausibles", "implausible value(s)")}`);
    if (out.desc.extremes) out.issues.push(`${out.desc.extremes} ${T("valeur(s) extrême(s) (> 3 IQR)", "extreme value(s) (> 3 IQR)")}`);
  } else if (nat === "date") {
    const ds = present.map(toDate).filter(Boolean).sort((a, b) => a - b); out.dmin = ds[0]; out.dmax = ds[ds.length - 1];
    const bad = present.length - ds.length; if (bad) out.issues.push(`${bad} ${T("date(s) illisible(s)", "unreadable date(s)")}`);
  } else {
    const cnt = {}; present.forEach(v => { cnt[String(v)] = (cnt[String(v)] || 0) + 1; }); out.counts = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    const al = allowed(d); if (al) { const hors = out.counts.filter(([k]) => !al.includes(k)); if (hors.length) out.issues.push(`${hors.reduce((s, x) => s + x[1], 0)} ${T("valeur(s) hors liste", "value(s) not in list")} (${hors.map(h => h[0]).slice(0, 4).join(", ")})`); }
    if (nat === "binaire" && out.distinct > 2) out.issues.push(T("Déclarée binaire mais plus de 2 modalités", "Declared binary with > 2 levels"));
    /* ordinale ou nominale codée : valeurs hors des bornes plausibles du dictionnaire, comme pour les continues */
    { const lo = num(d.Min_plausible), hi = num(d.Max_plausible); if (isFinite(lo) || isFinite(hi)) { out.implaus = rows.map((r, i) => [i, num(r[col])]).filter(([, v]) => isFinite(v) && ((isFinite(lo) && v < lo) || (isFinite(hi) && v > hi))).map(([i]) => i); if (out.implaus.length) out.issues.push(`${out.implaus.length} ${T("valeur(s) hors bornes plausibles", "implausible value(s)")} (${isFinite(lo) ? lo : "—"} – ${isFinite(hi) ? hi : "—"})`); } }
  }
  if (!out.hasDico) out.issues.push(T("Pas de définition au dictionnaire", "No dictionary definition"));
  return out;
}
const NAT_BADGE = { continue: ["C", "Continue"], ordinale: ["O", "Ordinale"], nominale: ["N", "Nominale"], binaire: ["B", "Binaire"], date: ["D", "Date"], id: ["ID", "Identifiant"], texte: ["T", "Texte"] };
const badge = nat => `<span class="nb nb-${nat}" title="${esc((NAT_BADGE[nat] || ["?", nat])[1])}">${(NAT_BADGE[nat] || ["?"])[0]}</span>`;

function renderExplorer() {
  const host = $("#v-explorer"); if (!P.loaded) { host.innerHTML = emptyState(); return; } purgePlots(host);
  if (!EX.table || !P.tables[EX.table]) EX.table = P.cible;
  const t = P.tables[EX.table];
  const colsF = t.cols.filter(c => !EX.q || norm(c + " " + label(EX.table, c)).includes(norm(EX.q)));
  const profs = Object.fromEntries(colsF.map(c => [c, profileCached(EX.table, c)]));
  const shown = EX.onlyIssues ? colsF.filter(c => profs[c].issues.length) : colsF;
  host.innerHTML = `<div class="ex">
   <aside class="ex-side">
     <label class="lab">${T("Table", "Table")}<select id="ex-t">${P.order.filter(n => P.tables[n].role !== "archive" || EX.showArch || n === EX.table).map(n => `<option ${n === EX.table ? "selected" : ""} value="${esc(n)}">${esc(n)} · ${esc(roleLabel(P.tables[n].role))} (${P.tables[n].rows.length})</option>`).join("")}</select></label>
     ${P.order.some(n => P.tables[n].role === "archive") ? `<label class="chk small"><input type="checkbox" id="ex-arch" ${EX.showArch ? "checked" : ""}> ${T(`Afficher les sources archivées (${P.order.filter(n => P.tables[n].role === "archive").length})`, "Show archived sources")}</label>` : ""}
     ${(() => { const n = P.dico.filter(d => d.Commentaire === TYPE_CHK && P.tables[d.Feuille] && P.tables[d.Feuille].cols.includes(d.Variable)).length; return n ? `<p class="warnd small" style="padding:4px 8px">${T(`Types à vérifier : ${n} variable(s) à codes entiers peu nombreux typée(s) nominale ou ordinale (Dictionnaire, commentaire « à vérifier »).`, `Types to check: ${n} variable(s).`)} <button class="btn xs" data-go="dico">${T("Dictionnaire", "Dictionary")}</button></p>` : ""; })()}
     <input id="ex-q" type="search" placeholder="${T("Rechercher une variable", "Search a variable")}" value="${esc(EX.q)}">
     <label class="chk"><input type="checkbox" id="ex-iss" ${EX.onlyIssues ? "checked" : ""}> ${T("Seulement les variables à problème", "Only variables with issues")}</label>
     <ul class="vlist" role="listbox" aria-label="${T("Variables", "Variables")}">${shown.map(c => { const p = profs[c]; return `<li class="${c === EX.sel ? "on" : ""}" data-c="${esc(c)}" tabindex="0" role="option" aria-selected="${c === EX.sel}">${badge(p.nat)}<span class="vn">${esc(c)}</span>
        <span class="mbar" title="${fmtN(100 * p.pmiss, 0)} % ${T("manquant", "missing")}"><i style="width:${(100 * (1 - p.pmiss)).toFixed(0)}%"></i></span>${p.issues.length ? `<span class="warnd" title="${esc(p.issues.join(" ; "))}">!</span>` : ""}</li>`; }).join("")}</ul>
   </aside>
   <section class="ex-main">
     <div class="ex-tools"><span class="muted">${t.rows.length} ${T("lignes", "rows")} · ${t.cols.length} ${T("variables", "variables")}</span>
       <button class="btn sm" id="ex-filt">${T("Filtrer les lignes", "Filter rows")}${EX.filters.length ? ` (${EX.filters.length})` : ""}</button>
       <button class="btn sm" id="ex-rec">${T("Recoder / créer une variable", "Recode / new variable")}</button><button class="btn sm" id="ex-rs">${T("Restructurer (large ↔ long)", "Reshape (wide ↔ long)")}</button><button class="btn sm" id="ex-ep">${T("Critère composite", "Composite endpoint")}</button><button class="btn sm" id="ex-keep" ${EX.sel ? "" : "disabled"}>${T("Garder cette exploration", "Keep this exploration")}</button>
       <button class="btn sm" id="ex-delrow" ${isFinite(EX.row) && EX.row !== null && t.rows[EX.row] ? "" : "disabled"}>${isFinite(EX.row) && EX.row !== null && t.rows[EX.row] ? T(`Supprimer la ligne ${EX.row + 1}`, `Delete row ${EX.row + 1}`) : T("Supprimer la ligne (cliquez sur son numéro)", "Delete row (click its number)")}</button><button class="btn sm" id="ex-dedup">${T("Supprimer les doublons exacts", "Delete exact duplicates")}</button>${(P.deleted || []).some(x => x.table === EX.table) ? `<button class="btn sm" id="ex-undel">${T("Rétablir la dernière suppression", "Undo last deletion")}</button>` : ""}
       <span class="muted">${T("Double-clic (ou Entrée) sur une cellule pour la modifier ; une cellule vidée puis validée par Entrée devient « manquant ». Chaque modification est journalisée.", "Double-click a cell to edit; an emptied cell validated with Enter becomes missing. Every change is logged.")}</span></div>
     <div class="grid-wrap" id="ex-grid"></div>
     ${(P.explos || []).length ? `<details class="card ex-kept"><summary>${T("Explorations gardées", "Kept explorations")} (${P.explos.length})</summary><div id="ex-kl">${exploListHTML(true)}</div></details>` : ""}
   </section>
   <aside class="ex-prof" id="ex-prof">${EX.sel ? "" : `<p class="muted">${T("Sélectionnez une variable pour voir son profil.", "Select a variable to see its profile.")}</p>`}</aside></div>`;
  $("#ex-t").onchange = e => { EX.table = e.target.value; EX.page = 0; EX.sel = null; EX.filters = []; renderExplorer(); };
  $$("[data-go]", host).forEach(b => b.onclick = () => go(b.dataset.go));
  const ea = $("#ex-arch", host); if (ea) ea.onchange = () => { EX.showArch = ea.checked; if (!ea.checked && P.tables[EX.table].role === "archive") EX.table = P.cible; renderExplorer(); };
  $("#ex-q").oninput = debounce(e => { EX.q = e.target.value; renderExplorer(); $("#ex-q").focus(); });
  $("#ex-iss").onchange = e => { EX.onlyIssues = e.target.checked; renderExplorer(); };
  $$(".vlist li", host).forEach(li => { li.onclick = () => { EX.sel = li.dataset.c; renderExplorer(); const n = $(`.vlist li[data-c="${CSS.escape(EX.sel)}"]`); if (n) n.focus(); };
    li.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); li.onclick(); } else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const s2 = e.key === "ArrowDown" ? li.nextElementSibling : li.previousElementSibling; if (s2) s2.focus(); } }; });
  $("#ex-filt").onclick = async () => { const f = await filterDialog({ rows: t.rows, vars: t.cols.map(c => ({ id: c, table: EX.table, col: c })), level: EX.table }, EX.filters); if (f) { EX.filters = f; EX.page = 0; renderExplorer(); } };
  $("#ex-rec").onclick = () => recodeDialog(EX.table, EX.sel);
  $("#ex-rs").onclick = () => reshapeDialog(EX.table);
  $("#ex-ep").onclick = () => endpointDialog(EX.table);
  $("#ex-delrow").onclick = () => exDeleteRows(EX.table, [EX.row], T("ligne supprimée dans l'Explorateur", "row deleted in the Explorer"));
  $("#ex-dedup").onclick = () => { const seen = new Map(); const dups = []; t.rows.forEach((r, i) => { const k = JSON.stringify(t.cols.map(c => isMissing(r[c]) ? null : String(r[c]))); if (seen.has(k)) dups.push(i); else seen.set(k, i); });
    if (!dups.length) { toast(T("Aucun doublon exact (toutes les colonnes identiques).", "No exact duplicate."), "ok"); return; } exDeleteRows(EX.table, dups, T("doublon exact (toutes les colonnes identiques à une ligne précédente)", "exact duplicate")); };
  const ud = $("#ex-undel", host); if (ud) ud.onclick = () => exUndoDelete(EX.table);
  $("#ex-keep").onclick = () => exploKeep(); const kl = $("#ex-kl", host); if (kl) bindExploList(kl, () => renderExplorer());
  renderGrid(); if (EX.sel && t.cols.includes(EX.sel)) renderProfile(EX.table, EX.sel);
}
function roleLabel(r) { return ({ cible: T("cible", "target"), source: T("source", "source"), detail: T("détail", "detail"), autre: T("autre", "other"), archive: T("source archivée", "archived source") })[r] || r; }

function renderGrid() {
  const t = P.tables[EX.table]; const host = $("#ex-grid");
  let idx = t.rows.map((r, i) => i);
  if (EX.filters.length) { const keep = new Set(applyFilters(t.rows.map((r, i) => ({ ...r, __i: i })), EX.filters).map(r => r.__i)); idx = idx.filter(i => keep.has(i)); }
  if (EX.sortCol) { const c = EX.sortCol, nat = nature(EX.table, c); idx.sort((a, b) => { const x = t.rows[a][c], y = t.rows[b][c]; if (isMissing(x)) return 1; if (isMissing(y)) return -1; return (nat === "continue" ? num(x) - num(y) : String(x).localeCompare(String(y), "fr")) * EX.sortDir; }); }
  const pages = Math.max(1, Math.ceil(idx.length / EX.per)); EX.page = Math.min(EX.page, pages - 1);
  const slice = idx.slice(EX.page * EX.per, (EX.page + 1) * EX.per);
  host.innerHTML = `<table class="grid"><thead><tr><th class="rn">#</th>${t.cols.map(c => `<th data-c="${esc(c)}" class="${c === EX.sel ? "on" : ""}" title="${esc(label(EX.table, c))}" tabindex="0" aria-sort="${EX.sortCol === c ? (EX.sortDir > 0 ? "ascending" : "descending") : "none"}">${badge(nature(EX.table, c))} ${esc(c)}${EX.sortCol === c ? (EX.sortDir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
    <tbody>${slice.map(i => `<tr class="${i === EX.row ? "rsel" : ""}"><td class="rn"><button type="button" class="rnb" data-row="${i}" aria-pressed="${i === EX.row}" title="${T("Sélectionner la ligne", "Select the row")}">${i + 1}</button></td>${t.cols.map(c => { const v = t.rows[i][c]; const bad = validateValue(EX.table, c, v); return `<td data-i="${i}" data-c="${esc(c)}" tabindex="-1" class="${isMissing(v) ? "na" : ""} ${bad ? "bad" : ""}" ${bad ? `title="${esc(bad)}"` : ""}>${isMissing(v) ? "·" : esc(v)}</td>`; }).join("")}</tr>`).join("")}</tbody></table>
    <div class="pager"><button class="btn sm" id="pg-p" ${EX.page ? "" : "disabled"}>‹</button> ${T("Page", "Page")} ${EX.page + 1} / ${pages} · ${EX.filters.length ? T(`${idx.length} ligne(s) affichée(s) sur ${t.rows.length}`, `${idx.length} row(s) shown of ${t.rows.length}`) : T(`${idx.length} lignes`, `${idx.length} rows`)} <button class="btn sm" id="pg-n" ${EX.page < pages - 1 ? "" : "disabled"}>›</button></div>`;
  $$("th[data-c]", host).forEach(th => { th.onclick = () => { const c = th.dataset.c; if (EX.sortCol === c) EX.sortDir *= -1; else { EX.sortCol = c; EX.sortDir = 1; } EX.sel = c; renderExplorer(); const h = $(`#ex-grid th[data-c="${CSS.escape(c)}"]`); if (h) h.focus(); };
    th.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); th.onclick(); } }; });
  $$(".rnb", host).forEach(b => b.onclick = () => { const i = +b.dataset.row; EX.row = EX.row === i ? null : i; renderExplorer(); });
  $("#pg-p").onclick = () => { EX.page--; renderGrid(); }; $("#pg-n").onclick = () => { EX.page++; renderGrid(); };
  host.ondblclick = e => { const td = e.target.closest("td[data-c]"); if (td) editCell(td, EX.table, +td.dataset.i, td.dataset.c); };
  /* clavier : la première cellule est atteignable par Tab ; flèches pour se déplacer, Entrée ou F2 pour modifier */
  const cells = $$("td[data-c]", host); if (cells[0]) cells[0].tabIndex = 0;
  host.onkeydown = e => { const td = e.target.closest && e.target.closest("td[data-c]"); if (!td || e.target.classList.contains("ced")) return;
    if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); editCell(td, EX.table, +td.dataset.i, td.dataset.c); return; }
    const tr = td.parentElement; const ci = [...tr.children].indexOf(td); let nx = null;
    if (e.key === "ArrowRight") nx = td.nextElementSibling; else if (e.key === "ArrowLeft") nx = ci > 1 ? td.previousElementSibling : null; else if (e.key === "ArrowDown") nx = tr.nextElementSibling && tr.nextElementSibling.children[ci]; else if (e.key === "ArrowUp") nx = tr.previousElementSibling && tr.previousElementSibling.children[ci];
    if (nx) { e.preventDefault(); td.tabIndex = -1; nx.tabIndex = 0; nx.focus(); } };
}
function editCell(td, table, i, col) {
  const d = dico(table, col); const al = allowed(d); const v = P.tables[table].rows[i][col];
  td.innerHTML = al ? `<select class="ced" aria-label="${esc(col)}"><option value=""></option>${al.map(a => `<option value="${esc(a)}" ${String(v) === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select>` : `<input class="ced" aria-label="${esc(col)}" value="${esc(v ?? "")}">`;
  const inp = td.firstChild; inp.focus(); if (inp.select) inp.select(); /* contenu sélectionné : la frappe remplace la valeur au lieu de s'y ajouter */
  let finished = false; const pos = { i, c: col };
  const done = save => { if (finished) return; finished = true; if (save) { const nv = inp.value; const bad = validateValue(table, col, nv); if (bad && !confirmBad(bad)) { renderGrid(); return; } if (setCell(table, i, col, nv === "" ? null : (d && d.Nature === "continue" && isFinite(num(nv)) ? num(nv) : nv))) toast(T("Modification enregistrée au journal.", "Change logged."), "ok"); } renderExplorer();
    const back = $(`#ex-grid td[data-i="${pos.i}"][data-c="${CSS.escape(pos.c)}"]`); if (back) { back.tabIndex = 0; back.focus(); } };
  inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); done(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(false); } });
  inp.addEventListener("blur", () => done(true)); if (inp.tagName === "SELECT") inp.addEventListener("change", () => done(true));
}
/** Suppression de lignes : confirmation, ligne entière gardée au journal (rétablissement possible), compteurs mis à jour. */
async function exDeleteRows(table, idxs, reason) { const t = P.tables[table]; idxs = [...new Set(idxs)].filter(i => t.rows[i]).sort((a, b) => b - a); if (!idxs.length) return 0; const key = t.key || (table === P.cible ? P.cle : null);
  const ok = await modal(T("Supprimer des lignes", "Delete rows"), `<p>${T(`${idxs.length} ligne(s) vont être supprimées de « ${esc(table)} » (${esc(reason)}) : ${idxs.slice().reverse().slice(0, 12).map(i => key ? `${esc(key)} = ${esc(String(t.rows[i][key] ?? "—"))} (ligne ${i + 1})` : `ligne ${i + 1}`).join(", ")}${idxs.length > 12 ? " …" : ""}.`, `${idxs.length} row(s) will be deleted.`)}</p><p class="muted">${T("Chaque ligne supprimée est gardée en entier au journal des modifications ; « Rétablir la dernière suppression » la remet en place.", "Deleted rows are kept in full in the log and can be restored.")}</p>`, [{ label: T("Annuler", "Cancel"), value: false }, { label: T("Supprimer", "Delete"), value: true, primary: true }]);
  if (!ok) return 0; const batch = { table, d: nowISO(), rows: [] };
  idxs.forEach(i => { const r = t.rows[i]; batch.rows.push({ i, r }); P.log.push({ Date: batch.d, Table: table, Cle: key ? (r[key] ?? i) : i, Variable: T("(ligne entière)", "(whole row)"), Ancienne_valeur: JSON.stringify(r), Nouvelle_valeur: T("(ligne supprimée)", "(row deleted)"), Source: T("Explorateur — suppression de ligne", "Explorer — row deletion"), Note: reason }); t.rows.splice(i, 1); });
  t.cols.forEach(c => { COLVER[table + "\u0001" + c] = (COLVER[table + "\u0001" + c] || 0) + 1; }); (P.deleted = P.deleted || []).push(batch); EX.row = null;
  if (table === P.cible) { const ks = key ? t.rows.map(r => r[key]).filter(v => !isMissing(v)) : []; t.unique = key ? new Set(ks.map(String)).size === ks.length : t.unique; }
  toast(T(`${idxs.length} ligne(s) supprimée(s) ; détail au journal.`, `${idxs.length} row(s) deleted.`), "ok"); setBadge(); renderExplorer(); return idxs.length; }
function exUndoDelete(table) { const L = P.deleted || []; const k = L.map(x => x.table).lastIndexOf(table); if (k < 0) return; const b = L.splice(k, 1)[0]; const t = P.tables[table];
  b.rows.slice().reverse().forEach(({ i, r }) => { t.rows.splice(Math.min(i, t.rows.length), 0, r); P.log.push({ Date: nowISO(), Table: table, Cle: r[t.key || P.cle] ?? i, Variable: T("(ligne entière)", "(whole row)"), Ancienne_valeur: T("(ligne supprimée)", "(row deleted)"), Nouvelle_valeur: JSON.stringify(r), Source: T("Explorateur — rétablissement", "Explorer — restore"), Note: "" }); });
  t.cols.forEach(c => { COLVER[table + "\u0001" + c] = (COLVER[table + "\u0001" + c] || 0) + 1; }); toast(T(`${b.rows.length} ligne(s) rétablie(s).`, `${b.rows.length} row(s) restored.`), "ok"); renderExplorer(); }
function confirmBad(msg) { toast(msg + T(" — valeur conservée mais signalée.", " — value kept but flagged."), "warn"); return true; }

function renderProfile(table, col) {
  const p = profile(table, col); const d = p.dico; const host = $("#ex-prof"); const t = P.tables[table];
  const stat = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
  let stats = stat(T("Type de mesure", "Measure type"), (NAT_BADGE[p.nat] || ["", p.nat])[1]) + stat("N", `${p.n} / ${p.N}`) + stat(T("Manquants", "Missing"), `${p.miss} (${fmtN(100 * p.pmiss)} %)`) + stat(T("Modalités distinctes", "Distinct values"), p.distinct);
  if (p.desc && p.desc.n) {
    const D = p.desc; stats += stat(T("Moyenne ± ET", "Mean ± SD"), `${fmtN(D.mean, 2)} ± ${fmtN(D.sd, 2)}`) + stat(T("IC 95 % de la moyenne", "95% CI of mean"), `${fmtN(D.ciLo, 2)} ; ${fmtN(D.ciHi, 2)}`)
      + stat(T("Médiane [Q1 ; Q3]", "Median [Q1; Q3]"), `${fmtN(D.median, 2)} [${fmtN(D.q1, 2)} ; ${fmtN(D.q3, 2)}]`) + stat("Min ; Max", `${fmtN(D.min, 2)} ; ${fmtN(D.max, 2)}`)
      + stat(T("Asymétrie", "Skewness"), fmtN(D.skew, 2)) + stat("Shapiro-Wilk", p.sw.W ? `W = ${fmtN(p.sw.W, 3)} ; p ${fmtP(p.sw.p).startsWith("<") ? "" : "= "}${fmtP(p.sw.p)}` : "—")
      + stat(T("Valeurs atypiques (Tukey 1,5 IQR)", "Outliers (Tukey 1.5 IQR)"), `${D.outliers} (${T("bornes", "fences")} ${fmtN(D.outLo, 1)} ; ${fmtN(D.outHi, 1)})`) + stat(T("Extrêmes (3 IQR)", "Extremes (3 IQR)"), D.extremes);
  }
  if (p.dmin) stats += stat(T("Période", "Range"), `${isoDate(p.dmin)} → ${isoDate(p.dmax)}`);
  const al = allowed(d);
  host.innerHTML = `<h3>${esc(col)}</h3><p class="muted">${esc(label(table, col))}</p>
    ${p.issues.length ? `<div class="issues">${p.issues.map(i => `<div>⚠ ${esc(i)}</div>`).join("")}</div>` : `<div class="okline">${T("Aucune anomalie détectée", "No issue detected")}</div>`}
    <table class="kv">${stats}</table><div id="prof-plot" class="mini"></div>
    ${p.counts ? `<table class="kv freq"><tr><th>${T("Modalité", "Level")}</th><th>n</th><th>%</th></tr>${p.counts.slice(0, 25).map(([k, c]) => `<tr class="${al && !al.includes(k) ? "bad" : ""}"><td>${esc(k)}</td><td>${c}</td><td>${fmtPct(c, p.n)}</td></tr>`).join("")}${p.counts.length > 25 ? `<tr><td colspan="3" class="muted">… ${p.counts.length - 25} ${T("autres", "more")}</td></tr>` : ""}</table>` : ""}
    ${p.outIdx && p.outIdx.length ? `<details><summary>${T("Lignes atypiques", "Outlier rows")} (${p.outIdx.length})</summary><ul class="ids">${p.outIdx.slice(0, 60).map(i => `<li>${esc(t.rows[i][t.key || P.cle] ?? "ligne " + (i + 1))} : ${esc(t.rows[i][col])}</li>`).join("")}</ul></details>` : ""}
    <h4>${T("Réglages de la variable", "Variable setup")}</h4>
    <div class="setup">
      <label>${T("Type de mesure", "Measure type")}<select data-k="Nature">${Object.entries(MESURES).map(([k, v]) => `<option value="${k}" ${p.nat === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label>${T("Libellé FR", "Label FR")}<input data-k="Libelle_FR" value="${esc(d.Libelle_FR || "")}"></label>
      <label>${T("Libellé EN", "Label EN")}<input data-k="Libelle_EN" value="${esc(d.Libelle_EN || "")}"></label>
      <label>${T("Unité", "Unit")}<input data-k="Unite" value="${esc(d.Unite || "")}"></label>
      <label>${T("Valeurs autorisées, dans l'ordre (séparées par « ; », « | » ou « , » ; format « code=libellé » accepté : 1=Homme;2=Femme)", "Allowed values, ordered (separated by ; | or , ; code=label accepted: 1=Male;2=Female)")}<input data-k="Valeurs_autorisees" value="${esc(d.Valeurs_autorisees || "")}"></label>
      <div class="row2"><label>${T("Min plausible", "Plausible min")}<input data-k="Min_plausible" value="${esc(d.Min_plausible ?? "")}"></label><label>${T("Max plausible", "Plausible max")}<input data-k="Max_plausible" value="${esc(d.Max_plausible ?? "")}"></label></div>
      <label>${T("Définition", "Definition")}<textarea data-k="Description" rows="3">${esc(d.Description || "")}</textarea></label>
    </div>`;
  $$(".setup [data-k]", host).forEach(inp => inp.onchange = () => { const k = inp.dataset.k; const de = dico(table, col) || (P.dico.push(Object.fromEntries(DICO_COLS.map(x => [x, null]).concat([["Feuille", table], ["Variable", col]]))), reindexDico(), dico(table, col)); de[k] = inp.value || null; if (de.Statut === "Inférée") de.Statut = "Vérifiée"; reindexDico(); toast(T("Dictionnaire mis à jour.", "Dictionary updated."), "ok"); renderExplorer(); });
  miniPlot($("#prof-plot"), p, t.rows.map(r => r[col]));
}
function miniPlot(el, p, vals) {
  if (!el || typeof Plotly === "undefined") return; const lay = { margin: { l: 36, r: 8, t: 8, b: 28 }, height: 170, font: { size: 10, family: "Inter, Arial" }, paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)", showlegend: false, bargap: 0.05 };
  if (p.nat === "continue" && p.desc && p.desc.n) {
    const x = vals.map(num).filter(isFinite);
    Plotly.react(el, [{ type: "histogram", x, marker: { color: "#257de0" }, nbinsx: S.fdBins(x), hovertemplate: "%{x}: %{y}<extra></extra>" },
      { type: "box", x, yaxis: "y2", boxpoints: "suspectedoutliers", marker: { color: "#f47230", size: 4 }, line: { color: "#333" }, fillcolor: "rgba(0,0,0,0)", hoverinfo: "x" }],
      { ...lay, yaxis: { domain: [0, 0.75] }, yaxis2: { domain: [0.8, 1], showticklabels: false } }, { displayModeBar: false, responsive: true });
  } else if (p.counts && p.counts.length) {
    const c = p.counts.slice(0, 15).reverse(); Plotly.react(el, [{ type: "bar", orientation: "h", y: c.map(x => x[0]), x: c.map(x => x[1]), marker: { color: "#257de0" }, hovertemplate: "%{y}: %{x}<extra></extra>" }],
      { ...lay, height: Math.max(120, 18 * c.length + 40), margin: { l: 110, r: 8, t: 8, b: 24 }, yaxis: { automargin: true } }, { displayModeBar: false, responsive: true });
  } else el.innerHTML = "";
}

/* ---------- Dialogue de filtre (sous-population) ---------- */
async function filterDialog(data, current) {
  const line = (f = { v: data.vars[0]?.id, op: "=", val: "" }) => `<div class="fl"><select class="fv">${data.vars.map(v => `<option value="${esc(v.id)}" ${v.id === f.v ? "selected" : ""}>${esc(v.id)}</option>`).join("")}</select>
     <select class="fo" aria-label="${T("Opérateur", "Operator")}">${Object.keys(OPS).map(o => `<option value="${o}" ${o === f.op ? "selected" : ""}>${o}</option>`).join("")}</select><input class="fx" value="${esc(f.val ?? "")}" placeholder="${T("valeur (parmi : a|b|c)", "value (in: a|b|c)")}"><input class="flab" value="${esc(f.lab || "")}" placeholder="${T("motif d'exclusion lisible (facultatif)", "readable exclusion reason (optional)")}" title="${T("Libellé repris dans le diagramme de flux et les Méthodes, ex. « Âge < 18 ans », « Doublon »", "Label used in the flow diagram and Methods")}" style="width:170px"><button class="btn sm fdel">✕</button></div>`;
  return modal(T("Sous-population (toutes les conditions)", "Subset (all conditions)"), `<div id="fls">${(current.length ? current : [undefined]).map(f => line(f)).join("")}</div><button class="btn sm" id="fadd">+ ${T("condition", "condition")}</button>`,
    [{ label: T("Aucun filtre", "No filter"), value: [] }, { label: T("Appliquer", "Apply"), primary: true, value: ov => $$(".fl", ov).map(l => { const lab = ($(".flab", l) || {}).value; return { v: $(".fv", l).value, op: $(".fo", l).value, val: $(".fx", l).value, ...(lab && lab.trim() ? { lab: lab.trim() } : {}) }; }) }],
    { onOpen: ov => { $("#fadd", ov).onclick = () => $("#fls", ov).insertAdjacentHTML("beforeend", line()); ov.addEventListener("click", e => { if (e.target.classList.contains("fdel")) e.target.parentElement.remove(); }); } });
}

/* ---------- Recodage (classes, regroupement de modalités, indicatrice) ---------- */
async function recodeDialog(table, col) {
  const t = P.tables[table]; const src = col || t.cols[0];
  const html = `<label>${T("Variable source", "Source variable")}<select id="rc-s">${t.cols.map(c => `<option value="${esc(c)}" ${c === src ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
   <label>${T("Méthode", "Method")}<select id="rc-m"><option value="cut">${T("Classes à partir de seuils (variable continue)", "Classes from cut-points (continuous)")}</option><option value="map">${T("Regrouper / renommer des modalités", "Merge / rename levels")}</option><option value="ind">${T("Indicatrice Oui/Non selon une condition", "Yes/No indicator from a condition")}</option><option value="diff">${T("Durée entre deux dates (source → seconde date)", "Time between two dates")}</option><option value="age">${T("Âge révolu à une date (source = date de naissance)", "Age in completed years at a date")}</option></select></label>
   <label id="rc-s2w" hidden>${T("Seconde date (fin, ou date de référence pour l'âge)", "Second date (end, or reference date for age)")}<select id="rc-s2">${t.cols.filter(c => c !== src).map(c => `<option value="${esc(c)}" ${nature(table, c) === "date" ? "" : "class='nd'"}>${esc(c)}${nature(table, c) === "date" ? "" : T(" (non date)", " (not a date)")}</option>`).join("")}</select></label>
   <label>${T("Paramètre", "Parameter")}<input id="rc-p" placeholder="${T("classes : 50 ; 65 ; 82,5   ·   regrouper : ancienne=nouvelle ; …   ·   indicatrice : >= 65", "cut: 50; 65; 82.5 · map: old=new; … · ind: >= 65")}"></label>
   <label>${T("Nom de la nouvelle variable", "New variable name")}<input id="rc-n" value="${esc(src)}_classe"></label>
   <p class="muted">${T("La nouvelle variable est ajoutée à la table, documentée au dictionnaire (règle de dérivation) et reproduite dans les scripts R/Python.", "The new variable is added, documented and reproduced in R/Python scripts.")}</p>`;
  const r = await modal(T("Recoder / créer une variable", "Recode / new variable"), html, [{ label: T("Annuler", "Cancel"), value: null }, { label: T("Créer", "Create"), primary: true, value: ov => ({ s: $("#rc-s", ov).value, s2: $("#rc-s2", ov).value, m: $("#rc-m", ov).value, p: $("#rc-p", ov).value, n: $("#rc-n", ov).value.trim() }) }],
    { onOpen: ov => { const upd = () => { const m = $("#rc-m", ov).value; const dt = m === "diff" || m === "age"; $("#rc-s2w", ov).hidden = !dt; const pin = $("#rc-p", ov); pin.placeholder = m === "diff" ? T("unité : jours, semaines, mois, années ou heures", "unit: days, weeks, months, years or hours") : m === "age" ? T("(aucun paramètre)", "(no parameter)") : pin.dataset.ph0;
        if (m === "diff" && !pin.value) pin.value = T("jours", "days"); const nn = $("#rc-n", ov); if (/_classe$|_duree$|_age$/.test(nn.value)) nn.value = $("#rc-s", ov).value + (m === "diff" ? "_duree" : m === "age" ? "_age" : "_classe");
        if (dt) { const sel = $("#rc-s2", ov); const d = [...sel.options].find(o => !o.classList.contains("nd") && o.value !== $("#rc-s", ov).value); if (d && sel.selectedOptions[0]?.classList.contains("nd")) sel.value = d.value; } };
      $("#rc-p", ov).dataset.ph0 = $("#rc-p", ov).placeholder; $("#rc-m", ov).addEventListener("change", upd); $("#rc-s", ov).addEventListener("change", upd); } });
  if (!r || !r.n) return;
  return recodeApply(table, r);
}
/** Applique un recodage ; replay = rejouer une règle enregistrée (nouvelle version des données) sans dialogue. */
function recodeApply(table, r, replay) { const t = P.tables[table]; if (!t || !t.cols.includes(r.s)) return false;
  if (!replay && t.cols.includes(r.n)) { toast(T("Ce nom existe déjà.", "Name already exists."), "err"); return; }
  const pushCol = () => { if (!t.cols.includes(r.n)) t.cols.push(r.n); };
  let f, regle, lv = null;
  if (r.m === "cut") { /* seuils séparés par « ; » (ou des espaces) : la virgule reste le séparateur décimal (« 70 ; 82,5 ») */
    const toks = r.p.trim().split(/\s*;\s*|\s+/).filter(Boolean); const bad = toks.filter(x => !isFinite(num(x)));
    if (!toks.length || bad.length) { toast(T(`Seuils invalides${bad.length ? " : « " + bad.join(" », « ") + " »" : ""}. Séparez-les par « ; » (ex. 50 ; 65 ; 82,5).`, "Invalid cut-points: separate them with ';'."), "err"); return; }
    const pairs = [...new Map(toks.map(x => [num(x), (String(x).split(/[.,]/)[1] || "").length])).entries()].sort((a, b) => a[0] - b[0]); const cuts = pairs.map(p => p[0]); const fc = j => fmtN(pairs[j][0], pairs[j][1]);
    const labs = [`< ${fc(0)}`, ...cuts.slice(1).map((c, i) => `${fc(i)}–${fc(i + 1)}`), `≥ ${fc(cuts.length - 1)}`]; lv = labs;
    f = v => { const x = num(v); if (!isFinite(x)) return null; let k = 0; while (k < cuts.length && x >= cuts[k]) k++; return labs[k]; }; regle = `Classes de ${r.s} aux seuils ${cuts.join(", ")} (intervalles fermés à gauche)`; }
  else if (r.m === "map") { const m = Object.fromEntries(r.p.split(";").map(x => x.split("=").map(s => s.trim())).filter(x => x.length === 2)); f = v => isMissing(v) ? null : (m[String(v)] ?? String(v)); regle = `Recodage de ${r.s} : ${r.p}`; }
  else if (r.m === "diff" || r.m === "age") { if (!r.s2 || r.s2 === r.s) { toast(T("Choisissez une seconde date différente.", "Choose a second, different date."), "err"); return; }
    const U = { jours: [1, "jours"], days: [1, "jours"], semaines: [7, "semaines"], weeks: [7, "semaines"], mois: [30.4375, "mois"], months: [30.4375, "mois"], "années": [365.25, "années"], annees: [365.25, "années"], ans: [365.25, "années"], years: [365.25, "années"], heures: [1 / 24, "heures"], hours: [1 / 24, "heures"] };
    const u = r.m === "age" ? null : U[norm(r.p || "jours").replace(/^ann.es$/, "annees")] || U[String(r.p || "jours").trim().toLowerCase()]; if (r.m === "diff" && !u) { toast(T("Unité inconnue : jours, semaines, mois, années ou heures.", "Unknown unit."), "err"); return; }
    const utc = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()); const rowsT = t.rows; let neg = 0;
    const f2 = (row) => { const a = toDate(row[r.s]), b = toDate(row[r.s2]); if (!a || !b) return null;
      if (r.m === "age") { let y = b.getFullYear() - a.getFullYear(); if (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate())) y--; if (y < 0) neg++; return y; }
      const days = (utc(b) - utc(a)) / 864e5; if (days < 0) neg++; const x = days / u[0]; const dec = u[1] === "jours" ? (Number.isInteger(Math.round(days * 1e6) / 1e6) ? 0 : 2) : u[1] === "heures" ? 1 : 2; return Math.round(x * 10 ** dec) / 10 ** dec; };
    const vals = rowsT.map(f2); regle = r.m === "age" ? `Âge révolu (années) entre ${r.s} (naissance) et ${r.s2}` : `Durée de ${r.s} à ${r.s2} en ${u[1]}${u[1] === "mois" ? " (jours / 30,4375)" : u[1] === "années" ? " (jours / 365,25)" : ""}`;
    pushCol(); rowsT.forEach((row, i) => row[r.n] = vals[i]);
    addColumn(table, r.n, null, { Libelle_FR: r.n.replace(/_/g, " "), Description: regle, Regle_derivation: regle, Source: "Dérivée (application)", Statut: "Dérivée", Nature: "continue", Type: "Nombre", Unite: r.m === "age" ? "ans" : u[1] });
    P.log.push({ Date: nowISO(), Table: table, Cle: "—", Variable: r.n, Ancienne_valeur: "", Nouvelle_valeur: "(variable créée)", Source: replay ? "Calcul de dates (rejoué)" : "Calcul de dates", Note: regle });
    if (replay) return true; (P.recodes = P.recodes || []).push({ table, src: r.s, src2: r.s2, name: r.n, method: r.m, param: r.p }); EX.sel = r.n;
    toast(T(`Variable créée : ${r.n} (${vals.filter(v => v !== null).length} valeur(s) calculée(s)${neg ? `, ${neg} négative(s) : vérifiez l'ordre des dates` : ""})`, `Variable created: ${r.n}`), neg ? "warn" : "ok", 7000); renderExplorer(); return; }
  else { const mm = r.p.trim().match(/^(<=|>=|!=|=|≠|<|≤|>|≥)\s*(.+)$/); /* opérateurs à deux caractères d'abord : « >= 65 » n'est pas « > » suivi de « = 65 » */ if (!mm) { toast(T("Condition invalide (ex. > 65).", "Invalid condition."), "err"); return; } const op = { "<=": "≤", ">=": "≥", "!=": "≠" }[mm[1]] || mm[1];
    f = v => isMissing(v) ? null : (OPS[op](v, mm[2].trim()) ? "Oui" : "Non"); regle = `Oui si ${r.s} ${op} ${mm[2].trim()}`; lv = ["Oui", "Non"]; }
  const byKey = new Map(t.rows.map((row, i) => [i, f(row[r.s])])); pushCol(); t.rows.forEach((row, i) => row[r.n] = byKey.get(i));
  addColumn(table, r.n, null, { Libelle_FR: r.n.replace(/_/g, " "), Description: regle, Regle_derivation: regle, Source: "Dérivée (application)", Statut: "Dérivée", Nature: r.m === "ind" ? "binaire" : (r.m === "cut" ? "ordinale" : "nominale"), Valeurs_autorisees: lv ? lv.join("|") : null, Type: "Liste" });
  P.log.push({ Date: nowISO(), Table: table, Cle: "—", Variable: r.n, Ancienne_valeur: "", Nouvelle_valeur: "(variable créée)", Source: replay ? "Recodage (rejoué)" : "Recodage", Note: regle });
  if (replay) return true; (P.recodes = P.recodes || []).push({ table, src: r.s, name: r.n, method: r.m, param: r.p }); EX.sel = r.n; toast(T("Variable créée : ", "Variable created: ") + r.n, "ok"); renderExplorer();
}
function emptyState() { return `<div class="empty"><h2>${T("Aucun projet chargé", "No project loaded")}</h2><p>${T("Commencez par l'onglet Projet : glissez le paquet de données (XLSX) ou vos fichiers.", "Start with the Project tab.")}</p></div>`; }

/* ---------- Restructuration large ↔ long ---------- */
/** Familles « Racine_J0, Racine_J1… » (suffixe temps J/H/M/S/T/D/V/W suivi d'un nombre) d'une table. */
function wideFamilies(t) {
  const fam = new Map(); for (const c of t.cols) { const m = c.match(/^(.+?)[_ .-]?(J|H|M|S|T|D|V|W|Y|j|h|m|s|t|d|v|w|y)(\d+(?:[.,]\d+)?)$/); if (!m || !isNaN(+m[1])) continue; const k = m[1].replace(/[_ .-]+$/, ""); (fam.get(k) || fam.set(k, []).get(k)).push({ c, t: num(m[3]), u: m[2].toUpperCase() }); }
  /* colonne de base sans suffixe (« Lactate », libellé « Lactate à J0 ») : temps 0 */
  for (const [k, a] of fam) if (t.cols.includes(k) && !a.some(x => x.t === 0)) { const lab = String((dico(t.name, k) || {}).Libelle_FR || ""); const m = lab.match(/\b([JHMSTDVWY])0\b|baseline|inclusion|initial/i); if (m) a.push({ c: k, t: 0, u: a[0].u }); }
  return [...fam.entries()].filter(([, a]) => a.length >= 2).map(([k, a]) => ({ stem: k, cols: a.sort((x, y) => x.t - y.t), u: a[0].u, nat: nature(t.name, a[a.length - 1].c) }));
}
async function reshapeDialog(table) {
  const t = P.tables[table] || P.tables[P.cible]; const fams = wideFamilies(P.tables[P.cible]); const longs = P.order.filter(n => P.tables[n].role === "detail" || (P.tables[n].key && !P.tables[n].unique));
  const pre = fams.sort((a, b) => (a.nat === "continue" ? 0 : 1) - (b.nat === "continue" ? 0 : 1)).map(f => `${f.nat === "continue" ? "" : "# "}${f.stem} : ${f.cols.map(x => `${x.c}=${String(x.t).replace(".", ",")}`).join(" ; ")}`).join("\n");
  const html = `<label>${T("Sens", "Direction")}<select id="rs-d"><option value="l">${T("Large → long : une ligne par patient et par temps (table de détail, pour les modèles mixtes et les figures longitudinales)", "Wide → long (detail table)")}</option>${longs.length ? `<option value="w">${T("Long → large : une colonne par temps (ou par modalité) et par variable", "Long → wide")}</option>` : ""}</select></label>
   <div id="rs-l"><p class="muted">${T("Une ligne par variable mesurée : « nom de la variable longue : colonne=temps ; colonne=temps … ». Les familles détectées dans la table cible sont proposées (lignes commençant par # ignorées : retirez le # pour les inclure) ; modifiez ou complétez.", "One line per measured variable: name : column=time ; … (lines starting with # are ignored)")}</p>
    <textarea id="rs-map" rows="5" style="width:100%">${esc(pre)}</textarea>
    <div class="grid3"><label>${T("Nom de la colonne temps", "Time column name")}<input id="rs-tn" value="Temps"></label><label>${T("Unité du temps", "Time unit")}<input id="rs-tu" value="${fams[0] ? ({ J: "jours", D: "jours", H: "heures", M: "mois", S: "semaines", W: "semaines", Y: "années" })[fams[0].u] || "" : ""}"></label><label>${T("Nom de la nouvelle table", "New table name")}<input id="rs-n" value="${esc(P.cible)}_long"></label></div>
    <label class="chk"><input type="checkbox" id="rs-drop" checked> ${T("Ne pas créer de ligne quand toutes les valeurs du temps sont manquantes", "Skip rows where all values are missing")}</label></div>
   <div id="rs-w" hidden><div class="grid3"><label>${T("Table longue", "Long table")}<select id="rs-t">${longs.map(n => `<option ${n === table ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
    <label>${T("Colonne temps ou modalité", "Time or level column")}<select id="rs-tc"></select></label><label>${T("Préfixe des colonnes", "Column prefix")}<input id="rs-px" value="T"></label>
    <label>${T("Si plusieurs lignes pour un même patient et un même temps", "If several rows per subject and time")}<select id="rs-f"><option value="premier">${T("première ligne", "first row")}</option><option value="dernier">${T("dernière ligne", "last row")}</option><option value="moyenne">${T("moyenne (numériques)", "mean (numeric)")}</option></select></label></div>
    <p class="muted">${T("Colonnes valeurs à étaler :", "Value columns:")}</p><div id="rs-vs" class="chips"></div></div>
   <p class="muted">${T("La règle est écrite au dictionnaire et au journal ; la nouvelle table figure dans l'export XLSX complet, lu par les scripts R/Python.", "The rule is documented; the new table is in the full export read by R/Python scripts.")}</p>`;
  const fillW = ov => { const tt = P.tables[$("#rs-t", ov).value]; if (!tt) return; const cs = tt.cols.filter(c => c !== P.cle); $("#rs-tc", ov).innerHTML = cs.map(c => `<option ${/temps|time|jour|visite|event|instance/i.test(c) ? "selected" : ""}>${esc(c)}</option>`).join("");
    $("#rs-vs", ov).innerHTML = cs.map(c => `<label class="chk"><input type="checkbox" value="${esc(c)}" ${nature(tt.name, c) === "continue" && !/temps|time|instance/i.test(c) ? "checked" : ""}> ${esc(c)}</label>`).join(" "); };
  const r = await modal(T("Restructurer les données (large ↔ long)", "Reshape data (wide ↔ long)"), html, [{ label: T("Annuler", "Cancel"), value: null }, { label: T("Créer", "Create"), primary: true, value: ov => ({ d: $("#rs-d", ov).value, map: $("#rs-map", ov).value, tn: $("#rs-tn", ov).value.trim(), tu: $("#rs-tu", ov).value.trim(), n: $("#rs-n", ov).value.trim(), drop: $("#rs-drop", ov).checked,
      t: $("#rs-t", ov)?.value, tc: $("#rs-tc", ov)?.value, px: $("#rs-px", ov).value.trim(), f: $("#rs-f", ov).value, vs: $$("#rs-vs input:checked", ov).map(i => i.value) }) }],
    { wide: true, onOpen: ov => { const upd = () => { const w = $("#rs-d", ov).value === "w"; $("#rs-l", ov).hidden = w; $("#rs-w", ov).hidden = !w; }; $("#rs-d", ov).addEventListener("change", upd); if (longs.length) { $("#rs-t", ov).addEventListener("change", () => fillW(ov)); fillW(ov); } upd(); } });
  if (!r) return; const res = r.d === "w" ? reshapeWide(r) : reshapeLong(r); if (!res) return;
  toast(res.msg, "ok", 7000); TK = null; finalizeProject(); updateNav(); EX.table = res.table; EX.sel = null; renderExplorer();
}
/** Large → long. r : { map (lignes « var : col=t ; … »), tn, tu, n, drop }. */
function reshapeLong(r) {
  const tc = P.tables[P.cible]; const specs = [];
  for (const line of r.map.split(/\n/).map(s => s.trim()).filter(x => x && !x.startsWith("#"))) { const k = line.indexOf(":"); if (k < 1) { toast(T(`Ligne illisible : « ${line} »`, `Unreadable line: ${line}`), "err"); return null; }
    const name = line.slice(0, k).trim(); const pairs = line.slice(k + 1).split(";").map(x => x.split("=").map(s => s.trim())).filter(x => x.length === 2 && x[0]);
    const bad = pairs.filter(([c, tt]) => !tc.cols.includes(c) || !isFinite(num(tt))); if (bad.length || !pairs.length) { toast(T(`« ${name} » : colonne inconnue ou temps non numérique (${bad.map(b => b.join("=")).join(", ")})`, `${name}: unknown column or non-numeric time`), "err"); return null; }
    specs.push({ name, pairs: pairs.map(([c, tt]) => ({ c, t: num(tt) })) }); }
  if (!specs.length) { toast(T("Aucune variable à restructurer.", "Nothing to reshape."), "err"); return null; }
  if (!/^[A-Za-z_]\w*$/.test(r.n) || P.tables[r.n]) { toast(T("Nom de table invalide ou déjà utilisé.", "Invalid or existing table name."), "err"); return null; }
  if (!r.tn || specs.some(s => s.name === r.tn || s.name === P.cle)) { toast(T("Noms de colonnes en conflit.", "Conflicting column names."), "err"); return null; }
  const times = [...new Set(specs.flatMap(s => s.pairs.map(p => p.t)))].sort((a, b) => a - b); const rows = [];
  for (const row of tc.rows) { if (isMissing(row[P.cle])) continue; for (const tt of times) { const o = { [P.cle]: row[P.cle], [r.tn]: tt }; let any = false;
      for (const s of specs) { const p = s.pairs.find(x => x.t === tt); const v = p ? row[p.c] : null; o[s.name] = isMissing(v) ? null : v; if (!isMissing(v)) any = true; }
      if (any || !r.drop) rows.push(o); } }
  Object.defineProperty(rows, "__cols", { value: [P.cle, r.tn, ...specs.map(s => s.name)], enumerable: false });
  const n = addTable(r.n, rows); const tb = P.tables[n]; tb.role = "detail"; tb.key = P.cle; tb.unique = false;
  const regle = s => `Restructuration large → long de ${s.pairs.map(p => `${p.c} (${r.tn} = ${fmtN(p.t, Number.isInteger(p.t) ? 0 : 1)})`).join(", ")}`;
  const D = Object.fromEntries(DICO_COLS.map(k => [k, null]));
  P.dico.push({ ...D, Feuille: n, Variable: r.tn, Libelle_FR: r.tn + (r.tu ? ` (${r.tu})` : ""), Nature: "continue", Type: "Nombre", Unite: r.tu || null, Statut: "Dérivée", Source: P.cible, Regle_derivation: "Temps de mesure (suffixe des colonnes d'origine)" });
  for (const s of specs) { const d0 = dico(P.cible, s.pairs[0].c) || {}; const lab = String(d0.Libelle_FR || s.name).replace(/\s*(à|a|at)?\s*\b[JHMSTDVWY]\d+(?:[.,]\d+)?\b\s*$/i, "").trim() || s.name;
    P.dico.push({ ...D, Feuille: n, Variable: s.name, Libelle_FR: lab, Nature: d0.Nature || null, Type: d0.Type || null, Unite: d0.Unite || null, Valeurs_autorisees: d0.Valeurs_autorisees || null, Min_plausible: d0.Min_plausible ?? null, Max_plausible: d0.Max_plausible ?? null, Statut: "Dérivée", Source: P.cible, Regle_derivation: regle(s), Description: regle(s) }); }
  reindexDico(); P.log.push({ Date: nowISO(), Table: n, Cle: "—", Variable: specs.map(s => s.name).join(", "), Ancienne_valeur: "", Nouvelle_valeur: "(table créée)", Source: "Restructuration", Note: specs.map(regle).join(" | ") });
  (P.reshapes = P.reshapes || []).push({ dir: "long", table: n, specs, tn: r.tn });
  return { table: n, msg: T(`Table de détail « ${n} » créée : ${rows.length} ligne(s), ${times.length} temps, ${specs.length} variable(s). Utilisable comme niveau d'analyse dans Tableaux et Figures.`, `Detail table "${n}" created: ${rows.length} rows.`) };
}
/** Long → large : colonnes Var_<préfixe><niveau> dans la table « Variables_derivees » (une ligne par patient). */
function reshapeWide(r) {
  const t = P.tables[r.t]; if (!t || !r.tc || !r.vs.length) { toast(T("Choisissez la colonne temps et au moins une colonne valeur.", "Choose time and value columns."), "err"); return null; }
  const lv = [...new Set(t.rows.map(x => x[r.tc]).filter(v => !isMissing(v)).map(String))]; const numL = lv.every(v => isFinite(num(v))); lv.sort((a, b) => numL ? num(a) - num(b) : a.localeCompare(b, "fr"));
  if (lv.length > 40) { toast(T(`${lv.length} niveaux distincts : trop pour un format large (40 au plus).`, "Too many levels (max 40)."), "err"); return null; }
  const tag = v => String(v).replace(",", ".").replace(/[^\w.]+/g, "_").replace(/\./g, "_"); const tc = P.tables[P.cible]; let dup = 0; const made = [];
  let dv = P.tables.Variables_derivees; if (!dv) { addTable("Variables_derivees", tc.rows.map(x => ({ [P.cle]: x[P.cle] }))); dv = P.tables.Variables_derivees; dv.role = "source"; dv.key = P.cle; dv.unique = true; }
  for (const v of r.vs) { const isNumV = nature(t.name, v) === "continue"; const g = new Map();
    for (const x of t.rows) { if (isMissing(x[P.cle]) || isMissing(x[r.tc]) || isMissing(x[v])) continue; const k = String(x[P.cle]) + "\u0001" + String(x[r.tc]); (g.get(k) || g.set(k, []).get(k)).push(x[v]); }
    for (const l of lv) { const name = `${v}_${r.px}${tag(l)}`; if (dv.cols.includes(name) || tc.cols.includes(name)) { toast(T(`La colonne ${name} existe déjà.`, `${name} exists.`), "err"); return null; }
      const out = new Map(); for (const x of tc.rows) { const a = g.get(String(x[P.cle]) + "\u0001" + l); if (!a) continue; if (a.length > 1) dup++;
        out.set(String(x[P.cle]), r.f === "dernier" ? a[a.length - 1] : r.f === "moyenne" && isNumV ? Math.round(S.mean(a.map(num).filter(isFinite)) * 1e4) / 1e4 : a[0]); }
      const d0 = dico(t.name, v) || {}; const regle = `${v} de ${t.name} pour ${r.tc} = ${l}${r.f === "premier" ? "" : r.f === "dernier" ? " (dernière ligne si plusieurs)" : " (moyenne si plusieurs)"}`;
      addColumn("Variables_derivees", name, out, { Libelle_FR: `${d0.Libelle_FR || v} (${r.tc} ${l})`, Description: regle, Regle_derivation: regle, Source: t.name, Statut: "Candidate", Nature: d0.Nature || null, Type: d0.Type || null, Unite: d0.Unite || null, Valeurs_autorisees: d0.Valeurs_autorisees || null }); made.push(name); } }
  P.log.push({ Date: nowISO(), Table: "Variables_derivees", Cle: "—", Variable: made.join(", "), Ancienne_valeur: "", Nouvelle_valeur: "(colonnes créées)", Source: "Restructuration", Note: `Long → large de ${t.name} selon ${r.tc}` });
  (P.reshapes = P.reshapes || []).push({ dir: "wide", table: t.name, tc: r.tc, vs: r.vs, px: r.px, f: r.f });
  return { table: "Variables_derivees", msg: T(`${made.length} colonne(s) ajoutée(s) à « Variables_derivees »${dup ? ` (${dup} cas avec plusieurs lignes résolus par la règle choisie)` : ""}. Intégrez-les au recueil depuis l'onglet Variables candidates, ou analysez-les directement.`, `${made.length} columns added.`) };
}
