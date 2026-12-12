// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* ---------- Sous-population : bandeau permanent et sous-populations nommées (§ 4.4) ----------
   Le bandeau des écrans Tableaux et Figures affiche le filtre actif, l'effectif retenu sur le total, et permet de l'effacer,
   d'appliquer une sous-population enregistrée ou d'enregistrer le filtre courant sous un nom (« population principale »…).
   P.subpops = [{ name, filters, main, d }] est enregistré dans l'état du projet (_ETAT_APP). */
const sameFilters = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
function subpopBarHTML(data, spec, px) {
  const F = spec.filters || [];
  const ft = filterText(data, F);
  let n = NaN,
    N = data.rows.length;
  try {
    n = applyFilters(data.rows, F).length;
  } catch (e) {
    n = NaN;
  }
  const L = P.subpops || [];
  const cur = L.find(x => sameFilters(x.filters, F));
  return `<div class="filters subpop${F.length ? " on" : ""}" role="status"><span>${T("Sous-population", "Subset")} : <b>${esc(cur ? cur.name + (cur.main ? " ★" : "") : ft || T("aucune (toutes les lignes)", "none (all rows)"))}</b>${cur && ft ? ` <span class="muted small">(${esc(ft)})</span>` : ""} · <span class="sp-n">${isFinite(n) ? n : "?"} / ${N} ${T("lignes", "rows")}</span></span>
    <button class="btn xs" id="${px}-filt">${T("modifier", "edit")}</button>${F.length ? ` <button class="btn xs" id="${px}-fclr" title="${T("Revenir à toutes les lignes", "Back to all rows")}">${T("effacer", "clear")}</button>` : ""}
    ${L.length ? ` <select id="${px}-fsp" aria-label="${T("Appliquer une sous-population enregistrée", "Apply a saved subset")}"><option value="">${T("sous-populations enregistrées…", "saved subsets…")}</option>${L.map((x, i) => `<option value="${i}">${esc(x.name)}${x.main ? " ★" : ""} (${applyFilters(data.rows, x.filters).length})</option>`).join("")}</select>` : ""}
    ${F.length && !cur ? ` <button class="btn xs" id="${px}-fsave">${T("enregistrer sous un nom…", "save as…")}</button>` : ""}${L.length ? ` <button class="btn xs" id="${px}-fman" title="${T("Renommer, supprimer, choisir la population principale", "Rename, delete, choose the main population")}">${T("gérer", "manage")}</button>` : ""}</div>`;
}
async function subpopSave(data, filters) {
  const v = await modal(
    T("Enregistrer la sous-population", "Save the subset"),
    `<p class="small">${esc(filterText(data, filters))}</p><label>${T("Nom", "Name")}<input id="sp-name" value="" placeholder="${T("ex. population principale, cohorte d'exposition", "e.g. main population")}"></label>
    <label class="chk"><input type="checkbox" id="sp-main" ${(P.subpops || []).some(x => x.main) ? "" : "checked"}> ${T("Population principale de l'étude (les analyses du critère principal faites sur une autre population sont signalées comme écart au plan)", "Main study population")}</label>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Enregistrer", "Save"),
        primary: true,
        value: ov => ({ name: $("#sp-name", ov).value.trim(), main: $("#sp-main", ov).checked })
      }
    ]
  );
  if (!v || !v.name) return false;
  P.subpops = P.subpops || [];
  if (v.main)
    P.subpops.forEach(x => {
      x.main = false;
    });
  const old = P.subpops.find(x => x.name === v.name);
  if (old) Object.assign(old, { filters: JSON.parse(JSON.stringify(filters)), main: v.main, d: nowISO() });
  else P.subpops.push({ name: v.name, filters: JSON.parse(JSON.stringify(filters)), main: v.main, d: nowISO() });
  if (typeof resLog === "function")
    resLog(T(`Sous-population « ${v.name} » enregistrée : ${filterText(data, filters)}`, `Subset "${v.name}" saved`));
  if (typeof sessTouch === "function") sessTouch();
  toast(T(`Sous-population « ${v.name} » enregistrée.`, `Subset "${v.name}" saved.`), "ok");
  return true;
}
async function subpopManage(data) {
  const L = P.subpops || [];
  if (!L.length) return false;
  const v = await modal(
    T("Sous-populations enregistrées", "Saved subsets"),
    `<table class="data"><thead><tr><th>${T("Nom", "Name")}</th><th>${T("Conditions", "Conditions")}</th><th>N</th><th>${T("Principale", "Main")}</th><th>${T("Supprimer", "Delete")}</th></tr></thead><tbody>${L.map((x, i) => `<tr><td><input data-spn="${i}" value="${esc(x.name)}" aria-label="${T("Nom", "Name")}"></td><td class="small">${esc(filterText(data, x.filters) || "—")}</td><td>${applyFilters(data.rows, x.filters).length}</td><td><input type="radio" name="sp-main" data-spm="${i}" ${x.main ? "checked" : ""} aria-label="${T("Principale", "Main")}"></td><td><input type="checkbox" data-spd="${i}" aria-label="${T("Supprimer", "Delete")}"></td></tr>`).join("")}</tbody></table>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Enregistrer", "Save"),
        primary: true,
        value: ov =>
          L.map((x, i) => ({
            ...x,
            name: ($(`[data-spn="${i}"]`, ov).value || x.name).trim(),
            main: $(`[data-spm="${i}"]`, ov).checked,
            del: $(`[data-spd="${i}"]`, ov).checked
          }))
      }
    ],
    { wide: true }
  );
  if (!v) return false;
  P.subpops = v.filter(x => !x.del).map(({ del, ...x }) => x);
  if (typeof resLog === "function") resLog(T("Sous-populations enregistrées modifiées", "Saved subsets edited"));
  if (typeof sessTouch === "function") sessTouch();
  return true;
}
function subpopBind(host, data, spec, px, redraw) {
  const clr = $(`#${px}-fclr`, host);
  if (clr)
    clr.onclick = () => {
      spec.filters = [];
      redraw();
    };
  const sel = $(`#${px}-fsp`, host);
  if (sel)
    sel.onchange = () => {
      const x = (P.subpops || [])[+sel.value];
      if (!x) return;
      spec.filters = JSON.parse(JSON.stringify(x.filters));
      redraw();
    };
  const sv = $(`#${px}-fsave`, host);
  if (sv)
    sv.onclick = async () => {
      if (await subpopSave(data, spec.filters || [])) redraw();
    };
  const mg = $(`#${px}-fman`, host);
  if (mg)
    mg.onclick = async () => {
      if (await subpopManage(data)) redraw();
    };
}
