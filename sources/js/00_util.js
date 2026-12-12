// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Utilitaires : DOM, échappement, formats, notifications, dialogues,
   téléchargements (capacité « downloads » de l'artefact ou lien local).
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const uid = (p = "i") => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const debounce = (f, ms = 250) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => f(...a), ms);
  };
};
const norm = s =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\-–/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Codes de valeur manquante reconnus dans les cellules texte (NA, N/A, ND, NR, NC, « . », « - »…). */
const MISSING_RE = /^(na|n\/a|#n\/a|nan|nd|n\.d\.|nr|n\.r\.|nc|n\.c\.|\.|-|—|null|none)$/i;
const isMissing = v => {
  if (v === null || v === undefined) return true;
  if (typeof v === "number") return !isFinite(v);
  if (typeof v !== "string") return false;
  if (!v.length) return true;
  const c = v.charCodeAt(0);
  if (c >= 48 && c <= 57) return false; /* commence par un chiffre : jamais manquant */
  const t = v.trim();
  return t === "" || (t.length <= 6 && MISSING_RE.test(t));
};
/** Horodatage en heure locale (et non UTC). */
const nowISO = () => {
  const d = new Date(),
    p2 = x => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

/** Nombre depuis une cellule (accepte la virgule décimale) ; NaN sinon. */
const NUM_FAST = /^[-+]?(\d+[.,]?\d*|[.,]\d+)(e[-+]?\d+)?$/i;
function num(v) {
  if (typeof v === "number") return isFinite(v) ? v : NaN;
  if (v === null || v === undefined) return NaN;
  const s0 = typeof v === "string" ? v : String(v);
  if (NUM_FAST.test(s0)) {
    const c = s0.indexOf(",");
    return parseFloat(c < 0 ? s0 : s0.replace(",", "."));
  } /* chemin rapide, sans allocation */
  const s = s0.trim().replace(/\s/g, "").replace(",", ".");
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? parseFloat(s) : NaN;
}
/** Date (Date) depuis ISO, JJ/MM/AAAA[ HH:MM] ou numéro de série Excel. */
function toDate(v) {
  if (v instanceof Date) return v;
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const u = new Date(Math.round((v - 25569) * 86400000));
    return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds());
  }
  const s = String(v ?? "").trim();
  let m;
  /* date et heure : secondes et millièmes acceptés (« 2023-12-18 07:25:00.000 », « 2023-12-18T07:25:00Z »), heure locale */
  const ms = x => (x ? Math.round(+("0." + x) * 1000) : 0);
  if ((m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2})[:h](\d{2})(?::(\d{2})(?:[.,](\d{1,6}))?)?)?/)))
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), ms(m[7]));
  if ((m = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})(?:[ T]+(\d{1,2})[:h](\d{2})(?::(\d{2})(?:[.,](\d{1,6}))?)?)?/))) {
    let y = +m[3];
    if (y < 100) y += y < 50 ? 2000 : 1900;
    return new Date(y, +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), ms(m[7]));
  }
  return null;
}
const isoDate = d => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");

/* ---------- Formats selon la langue de sortie ---------- */
const SET = {
  lang: "fr",
  welch: true,
  /* Welch par défaut pour les nouveaux projets (décision du 12/12/2026) ; un projet enregistré garde son réglage */ alpha: 0.05,
  palette: "cvd",
  font: "Arial",
  dec: 1,
  csvSep: ";",
  smd: false
};
function fmtN(v, d = SET.dec) {
  if (v === null || v === undefined || (typeof v === "number" && !isFinite(v))) return "—";
  const x = Number(v),
    f = 10 ** d;
  const r =
    (Math.sign(x) * Math.floor(Math.abs(x) * f * (1 + 1e-12) + 0.5)) /
    f; /* arrondi « demi vers le haut », identique dans les scripts R et Python */
  let s = r.toFixed(d);
  if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
  return SET.lang !== "en" ? s.replace(".", ",").replace(/^-/, "−") : s.replace(/^-/, "−");
}
function fmtP(p) {
  if (p === null || p === undefined || !isFinite(p)) return "—";
  if (p < 0.001) return SET.lang !== "en" ? "< 0,001" : "< 0.001";
  return fmtN(p, p < 0.1 ? 3 : 2); /* 3 décimales sous 0,10 : 0,0486 s'affiche « 0,049 » et non « 0,05 » */
}
const fmtPct = (k, n, d = 1) => (n ? fmtN((100 * k) / n, d) : "—");
/* Langues : fr et en sont écrites dans le code ; es, it et de viennent des tables de js/01_i18n.js (clé = texte français ;
   les gabarits ${…} sont reconnus par leurs parties fixes). Sans traduction : texte anglais. */
const LANGS = [
  ["fr", "Français"],
  ["en", "English"],
  ["es", "Español"],
  ["it", "Italiano"],
  ["de", "Deutsch"]
];
const isLang = l => LANGS.some(x => x[0] === l);
const T = (fr, en) => (SET.lang === "en" ? en : SET.lang === "fr" ? fr : i18nT(fr, en));
const TX = (fr, en) => (SET.lang === "fr" ? fr : SET.lang === "en" ? (en ?? fr) : i18nT(fr, en ?? fr));
/* Libellé « Tableau n » en minuscule dans une phrase, sauf en allemand (noms capitalisés). */
const lcL = s => (SET.lang === "de" ? s : String(s).toLowerCase());
let I18N_IX = null,
  I18N_C = { lang: null, m: new Map() };
function i18nIx() {
  if (I18N_IX) return I18N_IX;
  const D = typeof I18N !== "undefined" ? I18N : { src: [], tpl: [] };
  const ex = new Map(),
    byPre = new Map(),
    bySuf = new Map(),
    rest = [],
    inEx = new Map(),
    inTpl = [];
  const tplSet = new Set(D.tpl || []),
    inSet = new Set(D.inner || []),
    itSet = new Set(D.itpl || []),
    mainSet = new Set(D.main || []);
  const escRe = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mkT = (s, i) => {
    const parts = s.split(/\{\d+\}/),
      idx = [...s.matchAll(/\{(\d+)\}/g)].map(m => +m[1]);
    const t = { i, parts, idx, re: null };
    t.mk = () => t.re || (t.re = new RegExp("^" + parts.map(escRe).join("([\\s\\S]*?)") + "$"));
    t.mg = () => t.rg || (t.rg = new RegExp("^" + parts.map(escRe).join("([\\s\\S]*)") + "$"));
    return t;
  };
  /* Deux ${…} séparés par peu de texte (« {0} {1} ») : la capture paresseuse peut mal couper ; on garde le découpage
     dont le plus de parties sont des littéraux internes connus. */
  D.src.forEach((s, i) => {
    /* Littéraux internes (chaînes écrites dans les ${…} des gabarits) : traduits après capture seulement. */
    if (inSet.has(i)) inEx.set(s, i);
    if (itSet.has(i)) inTpl.push(mkT(s, i));
    if ((inSet.has(i) || itSet.has(i)) && !mainSet.has(i)) return;
    if (!tplSet.has(i)) {
      ex.set(s, i);
      return;
    }
    const t = mkT(s, i),
      parts = t.parts;
    /* Index par les 6 premiers (ou derniers) caractères littéraux, seulement s'ils sont complets. */
    if (parts[0].length >= 6) {
      const pre = parts[0].slice(0, 6);
      if (!byPre.has(pre)) byPre.set(pre, []);
      byPre.get(pre).push(t);
    } else if (parts[parts.length - 1].length >= 6) {
      const suf = parts[parts.length - 1].slice(-6);
      if (!bySuf.has(suf)) bySuf.set(suf, []);
      bySuf.get(suf).push(t);
    } else rest.push(t);
  });
  /* Les gabarits les plus spécifiques (le plus de texte fixe) sont essayés d'abord. */
  const lit = t => t.parts.join("").length;
  rest.sort((x, y) => lit(y) - lit(x));
  inTpl.sort((x, y) => lit(y) - lit(x));
  return (I18N_IX = { ex, byPre, bySuf, rest, inEx, inTpl });
}
const i18nBal = x => {
  let d = 0;
  for (const c of x || "") {
    if (c === "(" || c === "[") d++;
    else if (c === ")" || c === "]") {
      if (--d < 0) return false;
    }
  }
  return d === 0;
};
function i18nM(t, v, X, strict) {
  let m = t.mk().exec(v);
  if (!m) return m;
  if (!m.slice(1).every(i18nBal)) {
    const g = t.idx.length > 1 ? t.mg().exec(v) : null;
    if (g && g.slice(1).every(i18nBal)) return g;
    return strict ? null : m;
  }
  if (t.idx.length < 2) return m;
  const sc = r => r.slice(1).filter(x => X.inEx.has(x)).length;
  if (sc(m) === t.idx.length) return m;
  const g = t.mg().exec(v);
  return g && g.slice(1).every(i18nBal) && sc(g) > sc(m) ? g : m;
}
/* Traduction d'une partie capturée d'un gabarit : littéral interne connu (exact), gabarit interne, ou fin
   reconnue (deux ${…} accolés sont capturés ensemble : « supériorité (marge 5) »). */
function i18nIn(v, L, X, d) {
  if (!v) return v;
  const i = X.inEx.get(v);
  if (i !== undefined) return L[i] ?? v;
  if (d > 2 || v.length < 4) return v;
  const sub = (t, m, off) => {
    const val = [];
    t.idx.forEach((n, k) => {
      val[n] = i18nIn(m[k + 1 + off], L, X, d + 1);
    });
    return L[t.i].replace(/\{(\d+)\}/g, (_, n) => val[+n] ?? "");
  };
  for (const t of X.inTpl) {
    if (L[t.i] == null) continue;
    const m = i18nM(t, v, X, true);
    if (m) return sub(t, m, 0);
  }
  /* Fin reconnue : seulement des gabarits à texte fixe assez long (pas « selon {0} », trop courant dans un texte libre). */
  for (const t of X.inTpl) {
    if (L[t.i] == null || !/^[\s,;(—:.]/.test(t.parts[0]) || t.parts.join("").replace(/[^A-Za-zÀ-ÿ]/g, "").length < 10) continue;
    const re = t.ms || (t.ms = new RegExp("^([\\s\\S]+?)" + t.mk().source.slice(1)));
    let m = re.exec(v);
    if (!m || !m.slice(1).every(i18nBal)) continue;
    if (t.idx.length > 1) {
      const sc = r => r.slice(2).filter(x => X.inEx.has(x)).length;
      const g = (t.msg || (t.msg = new RegExp("^([\\s\\S]+?)" + t.mg().source.slice(1)))).exec(v);
      if (g && sc(g) > sc(m)) m = g;
    }
    return i18nIn(m[1], L, X, d + 1) + sub(t, m, 1);
  }
  for (const [k, j] of X.inEx)
    if (k.length >= 4 && /^[\s,;(—:.]/.test(k) && v.length > k.length && v.endsWith(k) && L[j] != null)
      return i18nIn(v.slice(0, -k.length), L, X, d + 1) + L[j];
  for (const [k, j] of X.inEx)
    if (k.length >= 6 && /\s$/.test(k) && v.length > k.length && v.startsWith(k) && L[j] != null)
      return L[j] + i18nIn(v.slice(k.length), L, X, d + 1);
  /* Liste « a, b et c » (lst) : séparateurs « , » et conjonction déjà traduite ; morceaux contigus regroupés si possible. */
  const sb = i18nSub(v, L, X, d);
  if (sb !== v) return sb;
  const cj = { es: " y ", it: " e ", de: " und " }[SET.lang];
  if (!cj) return v;
  const parts = [],
    seps = [];
  let dep = 0,
    st = 0;
  for (let k = 0; k < v.length; k++) {
    const c = v[k];
    if (c === "(" || c === "[") dep++;
    else if ((c === ")" || c === "]") && dep) dep--;
    else if (!dep) {
      const sp = v.startsWith(", ", k) ? ", " : v.startsWith(cj, k) ? cj : null;
      if (sp) {
        parts.push(v.slice(st, k));
        seps.push(sp);
        st = k + sp.length;
        k += sp.length - 1;
      }
    }
  }
  if (!parts.length) return v;
  parts.push(v.slice(st));
  let out = "",
    hit = false;
  for (let a0 = 0; a0 < parts.length;) {
    let best = -1,
      str = "";
    for (let b0 = parts.length - 1; b0 >= a0; b0--) {
      let t = parts[a0];
      for (let q = a0; q < b0; q++) t += seps[q] + parts[q + 1];
      if (X.inEx.has(t) && L[X.inEx.get(t)] != null) {
        best = b0;
        str = L[X.inEx.get(t)];
        break;
      }
    }
    if (best < 0) {
      best = a0;
      str = i18nIn(parts[a0], L, X, d + 1);
      if (str !== parts[a0]) hit = true;
    } else hit = true;
    out += str + (best < parts.length - 1 ? seps[best] : "");
    a0 = best + 1;
  }
  return hit ? out : v;
}
/* Dernier recours : gabarits internes et littéraux longs reconnus au milieu d'une partie capturée (clauses imbriquées). */
function i18nSub(v, L, X, d) {
  if (d > 1) return v;
  let out = v;
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const t of X.inTpl) {
    if (L[t.i] == null || (t.parts[0].match(/[A-Za-zÀ-ÿ]/g) || []).length < 3 || t.parts.join("").replace(/[^A-Za-zÀ-ÿ]/g, "").length < 12)
      continue;
    const re = t.mu || (t.mu = new RegExp(t.parts.map(esc).join("([^;]*?)"), "g"));
    out = out.replace(re, (...m) => {
      const val = [];
      t.idx.forEach((n, k) => {
        val[n] = i18nIn(m[k + 1], L, X, 2);
      });
      return L[t.i].replace(/\{(\d+)\}/g, (_, n) => val[+n] ?? "");
    });
  }
  for (const [k, j] of X.inEx) if (k.length >= 14 && L[j] != null && out.includes(k)) out = out.split(k).join(L[j]);
  return out;
}
function i18nT(fr, en) {
  const L = typeof I18N !== "undefined" && I18N[SET.lang];
  if (!L || typeof fr !== "string") return en;
  if (I18N_C.lang !== SET.lang || I18N_C.m.size > 20000) I18N_C = { lang: SET.lang, m: new Map() };
  const c = I18N_C.m.get(fr);
  if (c !== undefined) return c ?? en;
  const X = i18nIx();
  let out = null;
  const i = X.ex.get(fr);
  if (i !== undefined) out = L[i] ?? null;
  else {
    const cand = [...(X.byPre.get(fr.slice(0, 6)) || []), ...(X.bySuf.get(fr.slice(-6)) || []), ...X.rest];
    for (const t of cand) {
      const tr = L[t.i];
      if (tr == null) continue;
      const m = i18nM(t, fr, X);
      if (!m) continue;
      const val = [];
      t.idx.forEach((n, k) => {
        val[n] = i18nIn(m[k + 1], L, X, 0);
      });
      out = tr.replace(/\{(\d+)\}/g, (_, n) => val[+n] ?? "");
      break;
    }
  }
  I18N_C.m.set(fr, out);
  return out ?? en;
}
/* Table de libellés évaluée à la demande dans la langue courante (les constantes calculées au chargement
   resteraient dans la langue du démarrage). */
function i18nLazy(f) {
  let c = null,
    l = null;
  const g = () => {
    if (!c || l !== SET.lang) {
      c = f();
      l = SET.lang;
    }
    return c;
  };
  return new Proxy(
    {},
    {
      get: (_, k) => g()[k],
      has: (_, k) => k in g(),
      ownKeys: () => Reflect.ownKeys(g()),
      getOwnPropertyDescriptor: (_, k) => (k in g() ? { value: g()[k], enumerable: true, configurable: true, writable: true } : undefined)
    }
  );
}
const lcf = s => {
  s = String(s || "");
  if (SET.lang === "de") return s;
  return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
};

/* ---------- Notifications et dialogues intégrés à la page ---------- */
function toast(msg, kind = "info", ms = 4200) {
  const box = $("#toasts");
  const d = document.createElement("div");
  d.className = "toast " + kind;
  d.textContent = msg;
  box.appendChild(d);
  setTimeout(() => d.classList.add("out"), ms);
  setTimeout(() => d.remove(), ms + 400);
}
/** Dialogue modal ; boutons : [{label, value, primary}] ; renvoie une promesse (valeur du bouton ou null). */
function modal(title, bodyHTML, buttons = [{ label: "Fermer", value: null }], opts = {}) {
  return new Promise(res => {
    const prev = document.activeElement;
    const ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML = `<div class="dlg ${opts.wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><div class="dlg-b" tabindex="0">${bodyHTML}</div>
      <div class="dlg-f">${buttons.map((b, i) => `<button class="btn ${b.primary ? "pri" : ""}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div></div>`;
    document.body.appendChild(ov);
    const pgEl = $("#progress");
    if (pgEl) pgEl.classList.add("paused"); /* le panneau de progression s'efface pendant une question */
    let dirty = false,
      asking = false;
    ov.addEventListener("input", () => {
      dirty = true;
    });
    ov.addEventListener("change", e => {
      if (e.target && e.target.matches && e.target.matches("input,select,textarea")) dirty = true;
    });
    /* fermeture sans bouton (Échap, clic sur le fond) : confirmation si une saisie a été modifiée */
    const dismiss = async () => {
      if (!dirty || opts.noConfirm || asking) {
        if (!asking) close(null);
        return;
      }
      asking = true;
      const ok = await modal(
        T("Fermer sans enregistrer ?", "Close without saving?"),
        `<p>${T("Vous avez modifié des champs de cette fenêtre. Si vous la fermez maintenant, la saisie sera perdue.", "You changed fields in this window; closing now loses them.")}</p>`,
        [
          { label: T("Continuer la saisie", "Keep editing"), value: false, primary: true },
          { label: T("Fermer sans enregistrer", "Close without saving"), value: true }
        ],
        { noConfirm: true }
      );
      asking = false;
      if (ok) close(null);
    };
    const close = v => {
      ov.remove();
      if (pgEl && !$$(".ov").length) pgEl.classList.remove("paused");
      document.removeEventListener("keydown", key, true);
      res(v);
      try {
        if (prev && prev.isConnected && prev.focus) prev.focus();
      } catch (e) {
        /* rien */
      }
    };
    const top = () => {
      const all = $$(".ov");
      return all[all.length - 1] === ov;
    };
    const key = e => {
      if (!top()) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        return;
      }
      if (e.key === "Tab") {
        const f = $$("input,select,textarea,button,a[href],[tabindex]:not([tabindex='-1'])", ov).filter(
          x => !x.disabled && x.offsetParent !== null
        );
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        } else if (i < 0) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    document.addEventListener("keydown", key, true);
    ov.addEventListener("click", e => {
      const b = e.target.closest("[data-i]");
      if (b) {
        const bt = buttons[+b.dataset.i];
        close(typeof bt.value === "function" ? bt.value(ov) : bt.value);
      } else if (e.target === ov) dismiss();
    });
    if (opts.onOpen) opts.onOpen(ov);
    const f = ov.querySelector("input,select,textarea,button.pri");
    if (f) f.focus();
  });
}
/* ---------- Progression des traitements longs ----------
   PG : suivi hiérarchique utilisé par le moteur de calcul (forêts, validation croisée, imputation, bootstrap…).
   Inactif par défaut (coût nul) ; activé dans le calcul en arrière-plan (97_worker.js), qui transmet l'avancement.
   pg.task(libellé, n) ouvre une étape de n unités dans l'unité en cours de l'étape parente ; pg.step(k) indique
   k unités faites ; pg.done() ferme l'étape. */
var PG = (() => {
  let hook = null,
    stack = [],
    last = 0;
  const frac = () => {
    if (!stack.length) return 0;
    const t = stack[stack.length - 1];
    return t.open ? t.lo : t.lo + (t.hi - t.lo) * Math.min(1, t.k / t.n);
  };
  const label = () =>
    stack
      .map((t, q) =>
        t.label
          ? t.label +
            (q === stack.length - 1
              ? t.open
                ? t.k
                  ? ` (${t.k})`
                  : ""
                : t.n > 1 && t.count
                  ? ` (${Math.min(t.k + 1, t.n)}/${t.n})`
                  : ""
              : "")
          : ""
      )
      .filter(Boolean)
      .join(" · ");
  const emit = force => {
    if (!hook) return;
    const now = Date.now();
    if (!force && now - last < 120) return;
    last = now;
    hook(frac(), label());
  };
  const top = h => {
    const i = stack.indexOf(h);
    if (i < 0) return false;
    stack.length = i + 1;
    return true;
  };
  return {
    start(h) {
      hook = h;
      stack = [];
      last = 0;
    },
    stop() {
      hook = null;
      stack = [];
    },
    get on() {
      return !!hook;
    },
    snapshot() {
      return [frac(), label()];
    },
    /** Ouvre une étape de n unités dans l'unité (ou les unités, voir step) en cours de l'étape englobante ; renvoie une poignée (null si inactif). */
    task(lab, n = 1, count = true) {
      if (!hook) return null;
      const p = stack[stack.length - 1];
      let lo = 0,
        hi = 1;
      if (p) {
        const a = Math.min(p.k, p.n),
          b = Math.min(p.k + (p.w || 1), p.n);
        lo = p.lo + ((p.hi - p.lo) * a) / p.n;
        hi = p.lo + ((p.hi - p.lo) * b) / p.n;
      }
      const h = { label: lab, n: Math.max(1, n), open: !n, k: 0, w: 1, lo, hi, count };
      /* n = 0 : nombre d'itérations inconnu (compteur affiché, barre arrêtée au début de l'étape) */ stack.push(h);
      emit(true);
      return h;
    },
    /** k unités faites ; w : nombre d'unités occupées par la sous-étape suivante (pondération des phases). Les sous-étapes restées ouvertes sont fermées. */
    step(h, k, w) {
      if (!h || !top(h)) return;
      h.k = k === undefined ? h.k + 1 : k;
      h.w = w || 1;
      emit(false);
    },
    done(h) {
      if (!h || !top(h)) return;
      stack.pop();
      if (!stack.length) return;
      /* dernière étape fermée : rien à émettre (une pile vide vaudrait 0 et ferait reculer la barre) */ const p = stack[stack.length - 1];
      if (p && !p.open) {
        p.k = Math.min(p.n, p.k + (p.w || 1));
        p.w = 1;
      }
      emit(false);
    } /* l'étape englobante avance d'autant : la fraction ne recule jamais */,
    note(h, lab) {
      if (!h || !top(h)) return;
      h.label = lab;
      emit(true);
    }
  };
})();
/** Raccourci pour les modules du moteur (aussi chargés seuls sous Node, sans PG). */
const PG0 = { task: () => null, step() {}, done() {}, note() {} };
/** Panneau de progression : titre, barre (déterminée ou animée), détail, temps écoulé et restant estimé, bouton Annuler.
 *  withProgress(titre, async p => …) : p.set(fraction|null, détail), p.tick(…) (met à jour et laisse le navigateur repeindre
 *  au plus toutes les 120 ms), p.range(a, b) (plage réservée à une sous-tâche), p.cancelled. Appels imbriqués : la sous-tâche
 *  s'inscrit dans la plage réservée par la tâche englobante. */
const PROGRESS = { cur: null, depth: 0 };
const paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function progressEl() {
  let el = $("#progress");
  if (el) return el;
  el = document.createElement("div");
  el.id = "progress";
  el.setAttribute("role", "status");
  el.innerHTML = `<div class="pg-h"><span class="pg-t" aria-live="polite"></span><span class="pg-p"></span></div><div class="pg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><div class="pg-d"></div><div class="pg-f"><span class="pg-e"></span><button class="btn xs pg-c" hidden>${T("Annuler", "Cancel")}</button></div>`;
  document.body.appendChild(el);
  return el;
}
function fmtDur(s) {
  s = Math.max(0, Math.round(s));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
async function withProgress(title, fn, o = {}) {
  if (PROGRESS.cur) {
    const P0 = PROGRESS.cur;
    const [a, b] = P0.sub;
    const child = {
      cancelled: false,
      get signal() {
        return P0.signal;
      },
      set(f, d) {
        if (f !== null && f !== undefined && isFinite(f)) P0.set(a + (b - a) * Math.max(0, Math.min(1, f)), d ?? title);
        else P0.set(P0.frac, d ?? title);
      },
      async tick(f, d) {
        this.set(f, d);
        await P0.yieldNow();
      },
      range() {},
      detail(d) {
        P0.detail(d);
      }
    };
    Object.defineProperty(child, "cancelled", { get: () => P0.cancelled });
    return fn(child);
  }
  const el = progressEl();
  const t0 = performance.now();
  let lastPaint = 0,
    timer = null;
  const ctl = { abort: null };
  const $t = $(".pg-t", el),
    $p = $(".pg-p", el),
    $b = $(".pg-bar", el),
    $i = $(".pg-bar i", el),
    $d = $(".pg-d", el),
    $e = $(".pg-e", el),
    $c = $(".pg-c", el);
  const h = {
    frac: null,
    sub: [0, 0],
    cancelled: false,
    signal: { aborted: false, onabort: null },
    set(f, d) {
      const det = f !== null && f !== undefined && isFinite(f);
      if (det) {
        this.frac = Math.max(this.frac || 0, Math.max(0, Math.min(1, f)));
        this.sub = [this.frac, this.frac];
      }
      el.classList.toggle("ind", !det && this.frac === null);
      if (this.frac !== null) {
        $i.style.transform = `scaleX(${this.frac})`;
        $p.textContent = fmtN(100 * this.frac, 0) + " %";
        $b.setAttribute("aria-valuenow", String(Math.round(100 * this.frac)));
      }
      if (d !== undefined && d !== null) $d.textContent = d;
      upd();
    },
    detail(d) {
      $d.textContent = d;
    },
    range(a, b) {
      this.sub = [a, b];
    },
    async yieldNow() {
      const now = performance.now();
      if (now - lastPaint < 120) return;
      lastPaint = now;
      await paint();
      lastPaint = performance.now();
    },
    async tick(f, d) {
      this.set(f, d);
      await this.yieldNow();
    }
  };
  const upd = () => {
    const el2 = (performance.now() - t0) / 1000;
    let s = T(`écoulé ${fmtDur(el2)}`, `elapsed ${fmtDur(el2)}`);
    if (h.frac > 0.04 && h.frac < 1 && el2 > 2)
      s += T(` · reste ≈ ${fmtDur((el2 * (1 - h.frac)) / h.frac)}`, ` · ≈ ${fmtDur((el2 * (1 - h.frac)) / h.frac)} left`);
    $e.textContent = s;
  };
  $t.textContent = title;
  $d.textContent = o.detail || "";
  $p.textContent = "";
  $i.style.transform = "scaleX(0)";
  $b.removeAttribute("aria-valuenow");
  $b.setAttribute("aria-label", title);
  el.classList.add("on", "ind");
  $c.hidden = !o.cancel;
  $c.onclick = () => {
    h.cancelled = true;
    h.signal.aborted = true;
    $c.disabled = true;
    $d.textContent = T("Annulation…", "Cancelling…");
    if (h.signal.onabort) h.signal.onabort();
    if (o.cancel) o.cancel();
  };
  $c.disabled = false;
  PROGRESS.cur = h;
  timer = setInterval(upd, 500);
  upd();
  await paint();
  lastPaint = performance.now();
  try {
    return await fn(h);
  } finally {
    clearInterval(timer);
    PROGRESS.cur = null;
    el.classList.remove("on", "ind");
    $c.onclick = null;
  }
}
/** Avancement d'une tâche en cours sur la page (sans effet hors withProgress) : met à jour la barre et laisse le navigateur repeindre. */
function progTick(f, d) {
  return PROGRESS.cur ? PROGRESS.cur.tick(f, d) : Promise.resolve();
}
/** Exécute une tâche lourde avec le panneau de progression (barre animée tant que l'avancement n'est pas connu). */
async function busy(msg, fn) {
  return withProgress(msg, p => fn(p));
}
/** Minimum et maximum sans étaler le tableau en arguments (Math.min(...a) plante au-delà de ~125 000 valeurs). */
function minMax(a) {
  let lo = Infinity,
    hi = -Infinity;
  for (const v of a) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

/* ---------- Téléchargements ---------- */
let DL = null;
try {
  if (window.claude && typeof window.claude.use === "function")
    window.claude
      .use("downloads")
      .then(d => {
        DL = d;
      })
      .catch(() => {
        DL = null;
      });
} catch (e) {
  DL = null;
}
async function download(filename, data, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  if (typeof pfExport === "function" && (await pfExport(filename, blob))) {
    if (typeof noteExport === "function") noteExport(filename, blob.size);
    return true;
  }
  const ok = await download0(filename, blob);
  if (ok !== false && typeof noteExport === "function") noteExport(filename, blob.size);
  return ok;
}
async function download0(filename, blob) {
  if (DL) {
    try {
      await DL.save({ filename, data: blob });
      toast(T("Fichier proposé au téléchargement : ", "File offered: ") + filename, "ok");
      return true;
    } catch (e) {
      const code = e && e.code;
      if (code === "declined") {
        toast(T("Téléchargement refusé.", "Download declined."), "warn");
        return false;
      }
      if (code === "rate_limited") {
        toast(T("Une demande est déjà ouverte : réessayez dans un instant.", "A prompt is already open."), "warn");
        return false;
      }
      if (code === "rejected_extension") {
        toast(T("Format non autorisé ici : ", "Format not allowed here: ") + filename, "err");
        return false;
      }
      // autres codes : bascule sur le lien local
    }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1500);
    return true;
  } catch (e) {
    toast(
      T("Téléchargement impossible dans cette vue. Ouvrez la version locale de l'application.", "Download unavailable in this view."),
      "err"
    );
    return false;
  }
}
async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    toast(T("Copié dans le presse-papiers.", "Copied."), "ok");
  } catch (e) {
    toast(T("Copie refusée par le navigateur.", "Copy refused."), "warn");
  }
}
function slug(s) {
  return (
    norm(s)
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 60) || "fichier"
  );
}

/* ---------- Accessibilité : nom accessible des champs dont le libellé est voisin (et non englobant) ---------- */
function labelize(root = document) {
  root
    .querySelectorAll("select:not([aria-label]), input:not([type=hidden]):not([type=file]):not([aria-label]), textarea:not([aria-label])")
    .forEach(el => {
      if (el.closest("label") || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`))) return;
      let lab = "";
      let p = el.previousElementSibling;
      while (p && !lab) {
        if (p.tagName === "LABEL" || p.tagName === "SPAN" || p.tagName === "B") lab = p.textContent.trim();
        p = p.previousElementSibling;
      }
      if (!lab) {
        const vp = el.closest(".vp");
        const pl = vp && vp.previousElementSibling;
        if (pl && pl.tagName === "LABEL") lab = pl.textContent.trim();
      }
      if (!lab) {
        const td = el.closest("td");
        const tb = td && td.closest("table");
        if (td && tb) {
          const th = tb.querySelectorAll("thead th")[td.cellIndex];
          if (th) lab = th.textContent.trim();
        }
      }
      if (!lab) lab = el.getAttribute("title") || el.getAttribute("placeholder") || el.name || T("Choix", "Choice");
      el.setAttribute("aria-label", lab.slice(0, 80));
    });
}
if (typeof MutationObserver !== "undefined") {
  let lzT = null;
  const lzObs = new MutationObserver(() => {
    clearTimeout(lzT);
    lzT = setTimeout(() => labelize(document), 60);
  });
  document.addEventListener("DOMContentLoaded", () => {
    lzObs.observe(document.body, { childList: true, subtree: true });
    labelize(document);
  });
}
