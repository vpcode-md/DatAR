// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Pseudonymisation renforcée (étape de l'onglet Pseudonymisation) : stratégies facultatives sur les
   quasi-identifiants — âge en classes, dates en délais (ou mois et année), code postal ramené au département,
   modalités rares regroupées, valeurs extrêmes plafonnées, texte libre retiré — et seuil de k-anonymat facultatif
   (suppression locale des quasi-identifiants des combinaisons rares). La table de correspondance des identifiants
   n'est jamais touchée. Le journal ne garde aucune valeur d'origine. Obligatoire avant les fonctions LLM qui exploitent la base.
   ===================================================================== */
const ANO = {
  table: "",
  age: { on: false, cols: [], w: 10 },
  dates: { on: false, cols: [], mode: "delai", ref: "", refYear: true },
  cp: { on: false, cols: [] },
  rare: { on: false, cols: [], n: 5 },
  ext: { on: false, cols: [], p: 1 },
  texte: { on: false, cols: [] },
  k: { on: false, cols: [], k: 5 }
};
RESET_HOOKS.push(() => {
  Object.assign(ANO, { table: "" });
  ["age", "dates", "cp", "rare", "ext", "texte", "k"].forEach(s => {
    ANO[s].on = false;
    ANO[s].cols = [];
  });
  ANO.dates.ref = "";
});
/** Signature des données : un changement de table ou du nombre de lignes demande de renforcer de nouveau. */
/* audit S-05 : la signature suit aussi les colonnes et les modifications de valeurs journalisées (hors envois au LLM et moteurs),
   pour qu'une correction, une colonne ajoutée ou un import fait après le renforcement demande de le refaire. */
const ANON_LOGSKIP = /^\((envoi LLM|fiche de structure|moteur |script |pack moteurs)/;
const anonSig = () =>
  P.order.map(n => n + ":" + P.tables[n].rows.length + ":" + P.tables[n].cols.join(",")).join("|") +
  "#" +
  (P.log || []).filter(e => !ANON_LOGSKIP.test(String(e.Variable || "")) && !ANON_LOGSKIP.test(String(e.Nouvelle_valeur || ""))).length;
const anTable = () => (P.tables[ANO.table] ? ANO.table : P.cible);

/** Applique les stratégies choisies (fonction sans interface ; renvoie le bilan). */
function anonApply(tn, cfg) {
  const t = P.tables[tn];
  const rows = t.rows;
  const out = [];
  const touch = new Set();
  const setv = (r, c, v) => {
    const nv = v === undefined ? null : v;
    if (String(r[c] ?? "") !== String(nv ?? "")) {
      r[c] = nv;
      touch.add(c);
      return 1;
    }
    return 0;
  };
  const dico2 = (c, o) => addColumn(tn, c, null, { ...(dico(tn, c) || {}), ...o });
  if (cfg.age.on) {
    const w = Math.max(1, Math.round(num(cfg.age.w) || 10));
    cfg.age.cols.forEach(c => {
      let n = 0;
      const lv = new Set();
      rows.forEach(r => {
        const x = num(r[c]);
        if (!isFinite(x)) return;
        const a = Math.floor(x / w) * w;
        const l = `${a}–${a + w - 1}`;
        lv.add(l);
        n += setv(r, c, l);
      });
      dico2(c, {
        Nature: "ordinale",
        Type: "Liste",
        Valeurs_autorisees: [...lv].sort((a, b) => parseFloat(a) - parseFloat(b)).join("|"),
        Description: T(`Âge en classes de ${w} ans (pseudonymisation renforcée)`, `Age in ${w}-year classes`)
      });
      out.push(T(`${c} : âge en classes de ${w} ans (${n} valeur(s))`, `${c}: ${w}-year age classes (${n})`));
    });
  }
  if (cfg.dates.on) {
    const ref = cfg.dates.ref;
    cfg.dates.cols
      .filter(c => c !== ref)
      .forEach(c => {
        let n = 0;
        rows.forEach(r => {
          const d = toDate(r[c]);
          if (!d) return;
          if (cfg.dates.mode === "mois") n += setv(r, c, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
          else {
            const d0 = toDate(r[ref]);
            n += setv(
              r,
              c,
              d0
                ? Math.round(
                    (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate())) / 864e5
                  )
                : null
            );
          }
        });
        dico2(
          c,
          cfg.dates.mode === "mois"
            ? {
                Nature: "nominale",
                Type: "Texte",
                Description: T("Date réduite au mois et à l'année (pseudonymisation renforcée)", "Date reduced to month and year")
              }
            : {
                Nature: "continue",
                Type: "Nombre",
                Unite: T(`jours depuis ${ref}`, `days since ${ref}`),
                Description: T(`Délai en jours depuis ${ref} (pseudonymisation renforcée)`, `Days since ${ref}`)
              }
        );
        out.push(
          cfg.dates.mode === "mois"
            ? T(`${c} : mois et année seulement (${n})`, `${c}: month and year (${n})`)
            : T(`${c} : délai en jours depuis ${ref} (${n})`, `${c}: days since ${ref} (${n})`)
        );
      });
    if (cfg.dates.mode === "delai" && ref && cfg.dates.refYear) {
      let n = 0;
      rows.forEach(r => {
        const d = toDate(r[ref]);
        if (d) n += setv(r, ref, d.getFullYear());
      });
      dico2(ref, {
        Nature: "continue",
        Type: "Nombre",
        Unite: T("année", "year"),
        Description: T("Date de référence réduite à l'année (pseudonymisation renforcée)", "Reference date reduced to the year")
      });
      out.push(T(`${ref} : année seule (${n})`, `${ref}: year only (${n})`));
    }
  }
  if (cfg.cp.on)
    cfg.cp.cols.forEach(c => {
      let n = 0;
      rows.forEach(r => {
        const s = String(r[c] ?? "").replace(/\s/g, "");
        if (!s || isMissing(r[c])) return;
        const dep = /^97\d/.test(s) ? s.slice(0, 3) : /^20\d/.test(s) ? "2A/2B" : s.slice(0, 2);
        n += setv(r, c, dep);
      });
      dico2(c, { Nature: "nominale", Type: "Texte", Description: T("Département (pseudonymisation renforcée)", "Département") });
      out.push(T(`${c} : département seulement (${n})`, `${c}: département only (${n})`));
    });
  if (cfg.rare.on) {
    const m = Math.max(2, Math.round(num(cfg.rare.n) || 5));
    cfg.rare.cols.forEach(c => {
      const cnt = new Map();
      rows.forEach(r => {
        if (!isMissing(r[c])) {
          const k = String(r[c]);
          cnt.set(k, (cnt.get(k) || 0) + 1);
        }
      });
      const rare = new Set([...cnt].filter(([, k]) => k < m).map(([v]) => v));
      let n = 0;
      const lab = T("Autre", "Other");
      rows.forEach(r => {
        if (!isMissing(r[c]) && rare.has(String(r[c]))) n += setv(r, c, lab);
      });
      const d = dico(tn, c);
      if (d && d.Valeurs_autorisees)
        dico2(c, {
          Valeurs_autorisees: [
            ...new Set([
              ...String(d.Valeurs_autorisees)
                .split("|")
                .filter(v => !rare.has(v)),
              lab
            ])
          ].join("|")
        });
      out.push(
        T(
          `${c} : ${rare.size} modalité(s) de moins de ${m} individus regroupée(s) en « ${lab} » (${n})`,
          `${c}: ${rare.size} rare level(s) grouped (${n})`
        )
      );
    });
  }
  if (cfg.ext.on) {
    const p = Math.min(10, Math.max(0.1, num(cfg.ext.p) || 1)) / 100;
    cfg.ext.cols.forEach(c => {
      const v = rows
        .map(r => num(r[c]))
        .filter(isFinite)
        .sort((a, b) => a - b);
      if (v.length < 3) return;
      const lo = S.quantile(v, p),
        hi = S.quantile(v, 1 - p);
      let n = 0;
      rows.forEach(r => {
        const x = num(r[c]);
        if (!isFinite(x)) return;
        if (x < lo) n += setv(r, c, lo);
        else if (x > hi) n += setv(r, c, hi);
      });
      out.push(
        T(
          `${c} : valeurs plafonnées aux percentiles ${fmtN(100 * p, 1)} et ${fmtN(100 - 100 * p, 1)} (${n})`,
          `${c}: top/bottom coded (${n})`
        )
      );
    });
  }
  if (cfg.texte.on)
    cfg.texte.cols.forEach(c => {
      let n = 0;
      rows.forEach(r => {
        if (!isMissing(r[c])) n += setv(r, c, null);
      });
      out.push(T(`${c} : texte libre retiré (${n})`, `${c}: free text removed (${n})`));
    });
  let kres = null;
  if (cfg.k.on && cfg.k.cols.length) {
    const k = Math.max(2, Math.round(num(cfg.k.k) || 5));
    const key = r => cfg.k.cols.map(c => String(r[c] ?? "∅")).join("\u0001");
    const cnt = new Map();
    rows.forEach(r => {
      const q = key(r);
      cnt.set(q, (cnt.get(q) || 0) + 1);
    });
    let nr = 0;
    rows.forEach(r => {
      if (cnt.get(key(r)) < k) {
        nr++;
        cfg.k.cols.forEach(c => setv(r, c, null));
      }
    });
    const cnt2 = new Map();
    rows.forEach(r => {
      const q = key(r);
      cnt2.set(q, (cnt2.get(q) || 0) + 1);
    });
    const kmin = Math.min(...cnt2.values());
    kres = { k, nr, kmin };
    out.push(
      T(
        `k-anonymat (k = ${k}) sur ${cfg.k.cols.join(", ")} : quasi-identifiants effacés pour ${nr} ligne(s) ; plus petite classe restante : ${kmin}`,
        `k-anonymity (k = ${k}): quasi-identifiers removed for ${nr} row(s); smallest class ${kmin}`
      )
    );
  }
  touch.forEach(c => {
    COLVER[tn + "\u0001" + c] = (COLVER[tn + "\u0001" + c] || 0) + 1;
  });
  out.forEach(o =>
    P.log.push({
      Date: nowISO(),
      Table: tn,
      Cle: "—",
      Variable: o.split(" : ")[0],
      Ancienne_valeur: T("(valeurs d'origine non conservées dans le journal)", "(original values not logged)"),
      Nouvelle_valeur: "",
      Source: T("Pseudonymisation renforcée", "Reinforced pseudonymisation"),
      Note: o
    })
  );
  P.anon = { at: nowISO(), sig: anonSig(), table: tn, steps: out, k: kres };
  return P.anon;
}

function anonCardHTML() {
  const tn = anTable();
  const t = P.tables[tn];
  const cols = t.cols;
  const nat = c => nature(tn, c);
  const msel = (id, sel, filt) =>
    `<select id="${id}" multiple size="4" aria-label="${T("Colonnes", "Columns")}">${cols
      .filter(filt || (() => true))
      .map(c => `<option ${sel.includes(c) ? "selected" : ""}>${esc(c)}</option>`)
      .join("")}</select>`;
  const isDate = c => nat(c) === "date" || /date|^d[a-z]*_/i.test(c);
  const isNum = c => nat(c) === "continue";
  const row = (k, lab, body) =>
    `<div class="an-row"><label class="chk"><input type="checkbox" data-an="${k}" ${ANO[k].on ? "checked" : ""}> <b>${lab}</b></label><div class="an-b">${body}</div></div>`;
  return `<div class="card" id="ano-card"><h2>${T("Étape 2 — Renforcer la pseudonymisation (facultatif)", "Step 2 — Reinforce the pseudonymisation (optional)")}</h2>
  <p class="small">${T("Stratégies sur les quasi-identifiants, toutes facultatives, appliquées aux données de travail. La table de correspondance des identifiants (étape 1) est conservée telle quelle. Cette étape est <b>obligatoire avant d'utiliser un LLM pour explorer la base</b> (assistant d'analyse) ; elle ne l'est pas pour les autres usages.", "Optional strategies on quasi-identifiers. The key table is kept. Required before using an LLM to explore the database.")}</p>
  ${P.anon ? `<p class="okline small">${T(`Renforcement appliqué le ${esc(P.anon.at)} (table ${esc(P.anon.table)})`, `Applied on ${esc(P.anon.at)}`)}${P.anon.sig !== anonSig() ? ` — <b>${T("les données ont changé depuis : appliquez-le de nouveau avant l'assistant LLM", "data changed since: apply again before the LLM assistant")}</b>` : ""}.</p>` : ""}
  <label>${T("Table", "Table")} <select id="ano-t">${P.order.map(n => `<option ${n === tn ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
  ${row("age", T("Âge en classes", "Age in classes"), `${msel("ano-age", ANO.age.cols, isNum)}<label>${T("Largeur (ans)", "Width (years)")} <select id="ano-aw">${[5, 10].map(w => `<option ${+ANO.age.w === w ? "selected" : ""}>${w}</option>`).join("")}</select></label>`)}
  ${row(
    "dates",
    T("Dates", "Dates"),
    `${msel("ano-dt", ANO.dates.cols, isDate)}<label>${T("Remplacer par", "Replace by")} <select id="ano-dm"><option value="delai" ${ANO.dates.mode === "delai" ? "selected" : ""}>${T("le délai en jours depuis une date de référence", "days since a reference date")}</option><option value="mois" ${ANO.dates.mode === "mois" ? "selected" : ""}>${T("le mois et l'année", "month and year")}</option></select></label>
    <label>${T("Date de référence (ex. admission)", "Reference date")} <select id="ano-dr"><option value="">—</option>${cols
      .filter(isDate)
      .map(c => `<option ${c === ANO.dates.ref ? "selected" : ""}>${esc(c)}</option>`)
      .join(
        ""
      )}</select></label><label class="chk"><input type="checkbox" id="ano-dy" ${ANO.dates.refYear ? "checked" : ""}> ${T("réduire la date de référence à l'année", "reduce the reference date to the year")}</label>`
  )}
  ${row("cp", T("Code postal → département", "Postcode → département"), msel("ano-cp", ANO.cp.cols))}
  ${row("rare", T("Regrouper les modalités rares en « Autre »", "Group rare levels as Other"), `${msel("ano-ra", ANO.rare.cols, c => !isNum(c) && !isDate(c))}<label>${T("Moins de (individus)", "Fewer than (individuals)")} <input id="ano-rn" type="number" min="2" value="${esc(ANO.rare.n)}" style="width:70px"></label>`)}
  ${row("ext", T("Plafonner les valeurs extrêmes", "Top/bottom coding"), `${msel("ano-ex", ANO.ext.cols, isNum)}<label>${T("Percentiles (%)", "Percentiles (%)")} <input id="ano-ep" type="number" min="0.1" max="10" step="0.5" value="${esc(ANO.ext.p)}" style="width:70px"></label>`)}
  ${row(
    "texte",
    T("Retirer le texte libre", "Remove free text"),
    msel("ano-tx", ANO.texte.cols, c => nat(c) === "texte" || nat(c) === "nominale")
  )}
  ${row("k", T("Seuil de k-anonymat (facultatif)", "k-anonymity threshold (optional)"), `${msel("ano-kq", ANO.k.cols)}<label>k <input id="ano-kk" type="number" min="2" value="${esc(ANO.k.k)}" style="width:70px"></label><span class="small muted">${T("Les quasi-identifiants des lignes dont la combinaison est partagée par moins de k individus sont effacés (suppression locale).", "Quasi-identifiers of rows in classes smaller than k are removed.")}</span>`)}
  <div class="res-bar"><button class="btn pri" id="ano-go">${T("Appliquer le renforcement", "Apply")}</button></div><div id="ano-out">${P.anon ? `<ul class="small">${P.anon.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}</div></div>`;
}
function bindAnon(host) {
  const box = $("#ano-card", host);
  if (!box) return;
  const ms = id =>
    $$(`#${id} option`, box)
      .filter(o => o.selected)
      .map(o => o.value);
  $("#ano-t", box).onchange = e => {
    ANO.table = e.target.value;
    renderPseudo();
  };
  $$("[data-an]", box).forEach(
    c =>
      (c.onchange = () => {
        ANO[c.dataset.an].on = c.checked;
      })
  );
  const bindM = (id, f) => {
    const e = $("#" + id, box);
    if (e) e.onchange = () => f(e);
  };
  bindM("ano-age", () => {
    ANO.age.cols = ms("ano-age");
  });
  bindM("ano-aw", e => {
    ANO.age.w = +e.value;
  });
  bindM("ano-dt", () => {
    ANO.dates.cols = ms("ano-dt");
  });
  bindM("ano-dm", e => {
    ANO.dates.mode = e.value;
  });
  bindM("ano-dr", e => {
    ANO.dates.ref = e.value;
  });
  bindM("ano-dy", e => {
    ANO.dates.refYear = e.checked;
  });
  bindM("ano-cp", () => {
    ANO.cp.cols = ms("ano-cp");
  });
  bindM("ano-ra", () => {
    ANO.rare.cols = ms("ano-ra");
  });
  bindM("ano-rn", e => {
    ANO.rare.n = e.value;
  });
  bindM("ano-ex", () => {
    ANO.ext.cols = ms("ano-ex");
  });
  bindM("ano-ep", e => {
    ANO.ext.p = e.value;
  });
  bindM("ano-tx", () => {
    ANO.texte.cols = ms("ano-tx");
  });
  bindM("ano-kq", () => {
    ANO.k.cols = ms("ano-kq");
  });
  bindM("ano-kk", e => {
    ANO.k.k = e.value;
  });
  $("#ano-go", box).onclick = async () => {
    const on = ["age", "dates", "cp", "rare", "ext", "texte", "k"].filter(k => ANO[k].on && (k !== "dates" || ANO.dates.cols.length));
    if (ANO.dates.on && ANO.dates.mode === "delai" && !ANO.dates.ref) {
      toast(T("Choisissez la date de référence.", "Choose the reference date."), "err");
      return;
    }
    const v = await modal(
      T("Renforcer la pseudonymisation", "Reinforce the pseudonymisation"),
      `<p>${on.length ? T(`${on.length} stratégie(s) vont modifier les données de travail de la table « ${esc(anTable())} ». La table de correspondance est conservée ; les valeurs d'origine ne sont pas gardées dans le journal. Exportez d'abord le classeur complet si vous voulez garder une copie avant renforcement.`, `${on.length} strategy(ies) will modify the working data.`) : T("Aucune stratégie choisie : la base sera seulement marquée comme vérifiée pour l'assistant LLM.", "No strategy selected: the data will only be marked as checked.")}</p>`,
      [
        { label: T("Annuler", "Cancel"), value: null },
        { label: T("Appliquer", "Apply"), value: "ok", primary: true }
      ]
    );
    if (v !== "ok") return;
    const R = anonApply(anTable(), ANO);
    toast(T(`Pseudonymisation renforcée : ${R.steps.length} opération(s).`, `Reinforced: ${R.steps.length} step(s).`), "ok", 6000);
    renderPseudo();
  };
}
