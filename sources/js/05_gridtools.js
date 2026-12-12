// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Outils de tableaux communs (Explorateur, Dictionnaire, Tableaux, Figures) :
   - filtre de colonne « comme dans Excel » (liste des valeurs à cocher, recherche, tri) ;
   - largeur des colonnes : glisser le bord d'un en-tête, double-clic pour l'ajuster au contenu ;
   - largeur des panneaux : glisser le séparateur, double-clic pour la largeur automatique.
   Rien ici ne modifie les données : les filtres de colonne ne servent qu'à l'affichage.
   ===================================================================== */
const CF_EMPTY = "\u0000vide";
/** Clé de filtre d'une valeur : « (vide) » pour une valeur manquante, sinon le texte affiché. */
const cfKey = v => (isMissing(v) ? CF_EMPTY : String(v).trim());
/** Conditions numériques d'une colonne : { op: "≥" | "≤" | ">" | "<" | "=" | "entre", a, b }. */
const CF_COND = {
  "≥": (x, a) => x >= a,
  "≤": (x, a) => x <= a,
  ">": (x, a) => x > a,
  "<": (x, a) => x < a,
  "=": (x, a) => x === a,
  entre: (x, a, b) => x >= a && x <= b
};
const cfCondOk = (v, c) => {
  if (!c || !CF_COND[c.op]) return true;
  const x = num(v);
  return isFinite(x) && CF_COND[c.op](x, num(c.a), num(c.b));
};
const cfCondText = c => (!c ? "" : c.op === "entre" ? T(`entre ${c.a} et ${c.b}`, `between ${c.a} and ${c.b}`) : `${c.op} ${c.a}`);
/** Filtre des lignes : cf = { colonne: [clés gardées] }, cc = { colonne: condition numérique } ; get(ligne, colonne) donne la valeur à comparer. */
function cfApply(rows, cf, get, cc) {
  const ks = Object.keys(cf || {}).filter(c => Array.isArray(cf[c]));
  const kc = Object.keys(cc || {}).filter(c => cc[c] && CF_COND[cc[c].op]);
  if (!ks.length && !kc.length) return rows;
  const sets = ks.map(c => [c, new Set(cf[c])]);
  return rows.filter(r => sets.every(([c, s]) => s.has(cfKey(get(r, c)))) && kc.every(c => cfCondOk(get(r, c), cc[c])));
}
const cfCount = (cf, cc) =>
  new Set([...Object.keys(cf || {}).filter(c => Array.isArray(cf[c])), ...Object.keys(cc || {}).filter(c => cc[c])]).size;
/** Copie d'un jeu de filtres sans la colonne c : chaque menu ne propose que les valeurs encore présentes après les AUTRES filtres (cascade, comme dans Excel). */
const cfOmit = (cf, c) => {
  const o = { ...(cf || {}) };
  delete o[c];
  return o;
};
/** Bouton ▾ d'en-tête (actif si la colonne est filtrée). */
const cfBtn = (col, cf, lab, cc) =>
  `<button type="button" class="cf-b${(cf && Array.isArray(cf[col])) || (cc && cc[col]) ? " on" : ""}" data-cf="${esc(col)}" aria-haspopup="dialog" aria-label="${esc(T(`Filtrer et trier la colonne ${lab || col}`, `Filter and sort column ${lab || col}`))}" title="${esc(T("Filtrer, trier", "Filter, sort"))}">${(cf && Array.isArray(cf[col])) || (cc && cc[col]) ? "▼" : "▾"}</button>`;
/** Menu de filtre : values = [[clé, libellé, effectif]] ; renvoie une promesse { keys: [..] | null (tout), sort: 1 | -1 | 0 } ou null (annulé). */
function cfMenu(anchor, title, values, current, opts = {}) {
  return new Promise(res => {
    document.querySelectorAll(".cf-pop").forEach(x => x.remove());
    const pop = document.createElement("div");
    pop.className = "cf-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", T(`Filtre de la colonne ${title}`, `Filter of column ${title}`));
    const cur = current ? new Set(current) : null;
    const MAX = 500;
    const lab = k => (k === CF_EMPTY ? T("(vides)", "(blanks)") : k);
    const isNum = opts.kind === "num";
    const c0 = opts.cond || null;
    const SL = isNum
      ? [
          T("Trier du plus petit au plus grand", "Sort smallest to largest"),
          T("Trier du plus grand au plus petit", "Sort largest to smallest")
        ]
      : [T("Trier A → Z", "Sort A → Z"), T("Trier Z → A", "Sort Z → A")];
    pop.innerHTML = `<p class="cf-t">${esc(title)}${opts.kindLabel ? ` <span class="muted small">· ${esc(opts.kindLabel)}</span>` : ""}</p>${opts.sort === false ? "" : `<div class="cf-sort"><button type="button" class="btn xs" data-s="1">↑ ${SL[0]}</button><button type="button" class="btn xs" data-s="-1">↓ ${SL[1]}</button></div>`}
      ${
        isNum
          ? `<fieldset class="cf-cond"><legend class="small">${T("Condition sur la valeur", "Condition on the value")}</legend><select class="cf-op" aria-label="${T("Condition", "Condition")}"><option value="">${T("aucune", "none")}</option>${["≥", "≤", ">", "<", "=", "entre"].map(o => `<option value="${o}" ${c0 && c0.op === o ? "selected" : ""}>${o === "entre" ? T("entre", "between") : o}</option>`).join("")}</select>
        <input class="cf-ca" type="text" inputmode="decimal" size="7" aria-label="${T("Valeur", "Value")}" value="${esc(c0 ? (c0.a ?? "") : "")}"><span class="cf-and" ${c0 && c0.op === "entre" ? "" : "hidden"}>${T("et", "and")}</span><input class="cf-cb" type="text" inputmode="decimal" size="7" aria-label="${T("Deuxième valeur", "Second value")}" value="${esc(c0 ? (c0.b ?? "") : "")}" ${c0 && c0.op === "entre" ? "" : "hidden"}></fieldset>`
          : ""
      }
      <input type="search" class="cf-q" placeholder="${T("Rechercher une valeur", "Search a value")}" aria-label="${T("Rechercher une valeur", "Search a value")}">
      <label class="chk cf-all"><input type="checkbox" class="cf-a"> <b>${T("(Tout sélectionner)", "(Select all)")}</b></label>
      <div class="cf-l" role="group" aria-label="${T("Valeurs", "Values")}"></div>
      <p class="cf-more muted small" hidden></p>${opts.preview ? `<p class="cf-pv small" aria-live="polite"></p>` : ""}
      <div class="cf-f"><button type="button" class="btn xs" data-x="clr">${T("Effacer le filtre", "Clear filter")}</button><span class="sp"></span><button type="button" class="btn xs" data-x="no">${T("Annuler", "Cancel")}</button><button type="button" class="btn xs pri" data-x="ok">OK</button></div>`;
    document.body.appendChild(pop);
    const checked = new Set(values.map(v => v[0]).filter(k => !cur || cur.has(k)));
    const L = $(".cf-l", pop),
      Q = $(".cf-q", pop),
      A = $(".cf-a", pop),
      more = $(".cf-more", pop);
    const shown = () => {
      const q = norm(Q.value);
      return values.filter(v => !q || norm(lab(v[0]) + " " + (v[1] || "")).includes(q));
    };
    const draw = () => {
      const s = shown();
      L.innerHTML =
        s
          .slice(0, MAX)
          .map(
            ([k, l, n]) =>
              `<label class="chk"><input type="checkbox" data-k="${esc(k)}" ${checked.has(k) ? "checked" : ""}> <span>${esc(k === CF_EMPTY ? lab(k) : l || k)}</span>${n !== undefined ? ` <span class="muted small">(${n})</span>` : ""}</label>`
          )
          .join("") || `<p class="muted small">${T("Aucune valeur.", "No value.")}</p>`;
      more.hidden = s.length <= MAX;
      more.textContent = T(
        `${s.length - MAX} autre(s) valeur(s) : affinez la recherche.`,
        `${s.length - MAX} more value(s): refine the search.`
      );
      const all = s.every(v => checked.has(v[0])),
        none = !s.some(v => checked.has(v[0]));
      A.checked = all;
      A.indeterminate = !all && !none;
    };
    const OP = $(".cf-op", pop),
      CA = $(".cf-ca", pop),
      CB = $(".cf-cb", pop);
    const cond = () => {
      if (!OP || !OP.value) return null;
      const c = { op: OP.value, a: CA.value.trim().replace(",", "."), b: CB.value.trim().replace(",", ".") };
      return isFinite(num(c.a)) && (c.op !== "entre" || isFinite(num(c.b))) ? c : undefined;
    };
    const keysNow = () => (values.every(v => checked.has(v[0])) ? null : [...checked]);
    const PV = $(".cf-pv", pop);
    const pv = () => {
      if (!PV) return;
      const c = cond();
      if (c === undefined) {
        PV.textContent = T("Condition incomplète.", "Incomplete condition.");
        return;
      }
      const n = opts.preview(keysNow(), c);
      PV.textContent = T(`${n} ligne(s) gardée(s) avec ce filtre (et les autres)`, `${n} row(s) kept with this filter (and the others)`);
    };
    draw();
    pv();
    if (OP) {
      const upd = () => {
        const e = OP.value === "entre";
        CB.hidden = !e;
        $(".cf-and", pop).hidden = !e;
        pv();
      };
      OP.onchange = upd;
      CA.oninput = pv;
      CB.oninput = pv;
    }
    L.addEventListener("change", e => {
      const k = e.target.dataset.k;
      if (k === undefined) return;
      if (e.target.checked) checked.add(k);
      else checked.delete(k);
      const s = shown();
      const all = s.every(v => checked.has(v[0])),
        none = !s.some(v => checked.has(v[0]));
      A.checked = all;
      A.indeterminate = !all && !none;
      pv();
    });
    A.onchange = () => {
      shown().forEach(v => {
        if (A.checked) checked.add(v[0]);
        else checked.delete(v[0]);
      });
      draw();
      pv();
    };
    Q.oninput = () => draw();
    /* position : sous le bouton, dans la fenêtre */
    const r = anchor.getBoundingClientRect();
    const w = 300;
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + "px";
    pop.style.top = Math.max(8, Math.min(window.innerHeight - pop.getBoundingClientRect().height - 8, r.bottom + 4)) + "px";
    const done = v => {
      pop.remove();
      document.removeEventListener("mousedown", out, true);
      document.removeEventListener("keydown", key, true);
      try {
        anchor.focus();
      } catch (e) {
        /* rien */
      }
      res(v);
    };
    const out = e => {
      if (!pop.contains(e.target)) done(null);
    };
    const key = e => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        done(null);
      } else if (e.key === "Enter" && e.target === Q) {
        e.preventDefault();
        $("[data-x=ok]", pop).click();
      }
    };
    setTimeout(() => document.addEventListener("mousedown", out, true), 0);
    document.addEventListener("keydown", key, true);
    pop.addEventListener("click", e => {
      const s = e.target.closest("[data-s]");
      if (s) {
        done({ keys: cur ? [...cur] : null, cond: c0, sort: +s.dataset.s });
        return;
      }
      const x = e.target.closest("[data-x]");
      if (!x) return;
      if (x.dataset.x === "no") done(null);
      else if (x.dataset.x === "clr") done({ keys: null, cond: null, sort: 0 });
      else {
        const c = cond();
        if (c === undefined) {
          toast(T("Complétez la condition (valeur numérique).", "Complete the condition (numeric value)."), "warn");
          return;
        }
        if (!checked.size) {
          toast(T("Cochez au moins une valeur.", "Tick at least one value."), "warn");
          return;
        }
        done({ keys: keysNow(), cond: c, sort: 0 });
      }
    });
    Q.focus();
  });
}
/** Valeurs distinctes d'une colonne, avec effectifs, triées (nombres dans l'ordre numérique, vides à la fin). */
function cfValues(rows, get, col, show) {
  const m = new Map();
  rows.forEach(r => {
    const k = cfKey(get(r, col));
    m.set(k, (m.get(k) || 0) + 1);
  });
  return [...m.entries()]
    .sort((a, b) =>
      a[0] === CF_EMPTY
        ? 1
        : b[0] === CF_EMPTY
          ? -1
          : isFinite(num(a[0])) && isFinite(num(b[0]))
            ? num(a[0]) - num(b[0])
            : a[0].localeCompare(b[0], "fr", { numeric: true })
    )
    .map(([k, n]) => [k, show ? show(k) : k, n]);
}

/* ---------- Largeur des colonnes ---------- */
const COLW = {};
/** Rend les colonnes d'un tableau redimensionnables : poignée au bord droit de chaque en-tête (glisser, flèches du clavier ; double-clic = ajuster au contenu).
 *  key : nom de mémoire des largeurs (par tableau) ; colOf(th) : identifiant de colonne (par défaut son texte). */
function colResizable(table, key, colOf) {
  if (!table || !table.tHead) return;
  const ths = [...table.tHead.rows[table.tHead.rows.length - 1].cells];
  const W = (COLW[key] = COLW[key] || {});
  const id = (th, i) => (colOf ? colOf(th, i) : null) ?? (th.dataset.c || th.textContent.trim() || "#" + i);
  const fix = () => {
    if (table.classList.contains("cw")) return;
    const ws = ths.map(th => th.getBoundingClientRect().width);
    table.classList.add("cw");
    ths.forEach((th, i) => {
      if (!th.style.width) th.style.width = Math.round(ws[i]) + "px";
    });
    table.style.width = "max-content";
  };
  const set = (th, w) => {
    w = Math.max(36, Math.min(900, Math.round(w)));
    th.style.width = w + "px";
    W[th.__cw] = w;
    const h = th.querySelector(".cr-h");
    if (h) h.setAttribute("aria-valuenow", w);
  };
  const fit = th => {
    fix();
    const ci = th.cellIndex;
    let w = 0;
    const meas = el => {
      const c = el.cloneNode(true);
      c.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;width:auto;max-width:none;display:inline-block";
      document.body.appendChild(c);
      const x = c.getBoundingClientRect().width;
      c.remove();
      return x;
    };
    [
      th,
      ...[...table.tBodies].flatMap(b =>
        [...b.rows]
          .slice(0, 300)
          .map(r => r.cells[ci])
          .filter(Boolean)
      )
    ].forEach(c => {
      w = Math.max(w, meas(c));
    });
    set(th, w + 22);
  };
  let saved = false;
  ths.forEach((th, i) => {
    th.__cw = id(th, i);
    if (W[th.__cw]) saved = true;
  });
  if (saved) {
    fix();
    ths.forEach(th => {
      if (W[th.__cw]) th.style.width = W[th.__cw] + "px";
    });
  }
  ths.forEach(th => {
    if (th.querySelector(".cr-h")) return;
    th.classList.add("cr");
    const h = document.createElement("span");
    h.className = "cr-h";
    h.tabIndex = 0;
    h.setAttribute("role", "separator");
    h.setAttribute("aria-orientation", "vertical");
    h.setAttribute(
      "aria-label",
      T(
        `Largeur de la colonne ${th.__cw} : glisser, flèches gauche et droite, double-clic ou Entrée pour ajuster au contenu`,
        `Width of column ${th.__cw}: drag, arrow keys, double-click or Enter to fit`
      )
    );
    h.title = T("Glisser pour élargir ; double-clic : ajuster au contenu", "Drag to resize; double-click: fit to content");
    h.setAttribute("aria-valuemin", 36);
    h.setAttribute("aria-valuemax", 900);
    h.setAttribute("aria-valuenow", Math.round(th.getBoundingClientRect().width) || 100);
    th.appendChild(h);
    h.addEventListener("click", e => e.stopPropagation());
    h.addEventListener("dblclick", e => {
      e.preventDefault();
      e.stopPropagation();
      fit(th);
    });
    h.addEventListener("keydown", e => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        fix();
        set(th, th.getBoundingClientRect().width + (e.key === "ArrowRight" ? 16 : -16));
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        fit(th);
      }
    });
    h.addEventListener("pointerdown", e => {
      e.preventDefault();
      e.stopPropagation();
      fix();
      const x0 = e.clientX,
        w0 = th.getBoundingClientRect().width;
      h.setPointerCapture && h.setPointerCapture(e.pointerId);
      document.body.classList.add("cr-drag");
      const mv = ev => set(th, w0 + ev.clientX - x0);
      const up = () => {
        h.removeEventListener("pointermove", mv);
        h.removeEventListener("pointerup", up);
        h.removeEventListener("pointercancel", up);
        document.body.classList.remove("cr-drag");
      };
      h.addEventListener("pointermove", mv);
      h.addEventListener("pointerup", up);
      h.addEventListener("pointercancel", up);
    });
  });
  table.__fitAll = () => {
    ths.forEach(th => fit(th));
  };
  table.__resetW = () => {
    Object.keys(W).forEach(k => delete W[k]);
    table.classList.remove("cw");
    table.style.width = "";
    ths.forEach(th => {
      th.style.width = "";
    });
  };
}
/** Boutons « Ajuster les colonnes au contenu » et « Largeurs par défaut » pour un tableau redimensionnable. */
const colFitBtns = px =>
  `<span class="cw-tools" role="group" aria-label="${T("Largeur des colonnes", "Column width")}"><button type="button" class="btn xs" id="${px}-cwfit" title="${T("Chaque colonne prend la largeur de son contenu le plus long", "Each column fits its longest content")}">${T("Ajuster les colonnes", "Fit columns")}</button><button type="button" class="btn xs" id="${px}-cwrst">${T("Largeurs par défaut", "Default widths")}</button></span>`;
function colFitBind(px, getTable, host = document) {
  const f = $(`#${px}-cwfit`, host),
    r = $(`#${px}-cwrst`, host);
  if (f)
    f.onclick = () => {
      const t = getTable();
      if (t && t.__fitAll) t.__fitAll();
    };
  if (r)
    r.onclick = () => {
      const t = getTable();
      if (t && t.__resetW) t.__resetW();
    };
}

/* ---------- Largeur des panneaux (séparateurs) ---------- */
const PANEW = (() => {
  try {
    return JSON.parse(lsGet("datar_panes") || "{}") || {};
  } catch (e) {
    return {};
  }
})();
const paneSave = () => {
  try {
    lsSet("datar_panes", JSON.stringify(PANEW));
  } catch (e) {
    /* rien */
  }
};
/** Ajoute un séparateur déplaçable à un conteneur en grille. side = "left" (le panneau est à gauche du séparateur) ou "right".
 *  cssVar : variable CSS de largeur ; def : largeur par défaut ; auto() : largeur automatique (au contenu) ; key : mémoire. */
function paneSplitter(container, o) {
  if (!container || (window.matchMedia && window.matchMedia("(max-width:1250px)").matches)) return;
  container.classList.add("has-split");
  const apply = w => {
    container.style.setProperty(o.cssVar, w + "px");
    place();
  };
  const cur = () => parseFloat(getComputedStyle(container).getPropertyValue(o.cssVar)) || o.def;
  const clamp = w => Math.max(o.min || 160, Math.min(o.max || 760, Math.round(w)));
  const h = document.createElement("div");
  h.className = "pane-split";
  h.tabIndex = 0;
  h.setAttribute("role", "separator");
  h.setAttribute("aria-orientation", "vertical");
  h.setAttribute(
    "aria-label",
    o.label +
      T(
        " : glisser ou flèches gauche et droite ; double-clic ou Entrée pour la largeur automatique",
        ": drag or arrow keys; double-click or Enter for automatic width"
      )
  );
  h.title = T("Glisser pour régler la largeur ; double-clic : largeur automatique", "Drag to resize; double-click: automatic width");
  const place = () => {
    const w = cur();
    const gap = parseFloat(getComputedStyle(container).columnGap) || 12;
    h.style.left = o.side === "left" ? w + gap / 2 - 5 + "px" : "";
    h.style.right = o.side === "right" ? w + gap / 2 - 5 + "px" : "";
    h.setAttribute("aria-valuenow", Math.round(w));
    h.setAttribute("aria-valuemin", o.min || 160);
    h.setAttribute("aria-valuemax", o.max || 760);
  };
  const set = w => {
    w = clamp(w);
    PANEW[o.key] = w;
    apply(w);
    paneSave();
  };
  const auto = () => {
    const w = o.auto ? o.auto() : o.def;
    delete PANEW[o.key];
    container.style.setProperty(o.cssVar, clamp(w) + "px");
    place();
    if (o.auto) PANEW[o.key + "_auto"] = 1;
    else delete PANEW[o.key + "_auto"];
    paneSave();
  };
  container.appendChild(h);
  if (PANEW[o.key]) apply(clamp(PANEW[o.key]));
  else if (PANEW[o.key + "_auto"] && o.auto) {
    container.style.setProperty(o.cssVar, clamp(o.auto()) + "px");
    place();
  } else place();
  h.addEventListener("dblclick", e => {
    e.preventDefault();
    auto();
  });
  h.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const d = (e.key === "ArrowRight" ? 20 : -20) * (o.side === "left" ? 1 : -1);
      set(cur() + d);
    } else if (e.key === "Enter" || e.key === "Home") {
      e.preventDefault();
      auto();
    }
  });
  h.addEventListener("pointerdown", e => {
    e.preventDefault();
    const x0 = e.clientX,
      w0 = cur();
    h.setPointerCapture && h.setPointerCapture(e.pointerId);
    document.body.classList.add("cr-drag");
    const mv = ev => set(w0 + (ev.clientX - x0) * (o.side === "left" ? 1 : -1));
    const up = () => {
      h.removeEventListener("pointermove", mv);
      h.removeEventListener("pointerup", up);
      h.removeEventListener("pointercancel", up);
      document.body.classList.remove("cr-drag");
    };
    h.addEventListener("pointermove", mv);
    h.addEventListener("pointerup", up);
    h.addEventListener("pointercancel", up);
  });
  return h;
}
/** Largeur du texte le plus long d'une liste d'éléments (mesurée), pour la largeur automatique d'un panneau. */
function textFitWidth(els, extra = 0) {
  let w = 0;
  els.forEach(el => {
    try {
      const r = document.createRange();
      r.selectNodeContents(el);
      w = Math.max(w, r.getBoundingClientRect().width);
    } catch (e) {
      w = Math.max(w, el.scrollWidth || 0);
    }
  });
  return Math.ceil(w) + extra;
}
