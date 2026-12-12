// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Fusion vers une base unique à partir d'un modèle vide.
   Le modèle (fichier d'en-têtes sans données, ou fabriqué à partir des sources) fixe les colonnes de la base finale.
   Chaque colonne du modèle est reliée à une ou plusieurs colonnes des sources (même nom : automatiquement, en ignorant
   majuscules, accents, espaces et tirets bas ; sinon à la main, avec un aperçu du contenu des cellules). Les sources à
   plusieurs lignes par patient sont résumées par une règle d'agrégation. Quand plusieurs sources donnent la même colonne,
   la première sert, les suivantes complètent ses manques, et leur concordance est contrôlée (concStats).
   Les colonnes des sources absentes du modèle sont gardées après celles du modèle (« hors modèle »).
   La base unique devient une nouvelle version des données (une seule table, une ligne par patient) ; les sources restent
   dans la version d'origine. Toute association reste modifiable ; chaque changement est tracé et la base se reconstruit.
   ===================================================================== */
const MD_UI = { sel: null, hors: false };
const MD_CACHE = new WeakMap();
RESET_HOOKS.push(() => {
  MD_UI.sel = null;
});
const mdNorm = s =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\s_\-.]+/g, "");
const mdK = (t, c) => t + "\u0001" + c;
const mdSplit = k => {
  const i = k.indexOf("\u0001");
  return [k.slice(0, i), k.slice(i + 1)];
};
function mdState() {
  return P.modele || null;
}
function mdNew(cols, nom, fichier, fab) {
  P.modele = {
    nom: mdSafeName(nom || "Base_unique"),
    fichier: fichier || "",
    fab: !!fab,
    cols: [...cols],
    src: {},
    how: {},
    agg: {},
    ord: {},
    exclu: {},
    completer: true,
    srcV: "",
    built: null,
    journal: [],
    report: null,
    d: nowISO()
  };
  return P.modele;
}
const mdSafeName = s =>
  (
    String(s || "")
      .replace(/\.[^.]+$/, "")
      .replace(/^(Base_)?[\d_\s-]+/, "$1")
      .replace(/[^\w\-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "Base_unique"
  ).slice(0, 40);
function mdLog(t, col, ancien, nouveau) {
  const M = mdState();
  if (!M) return;
  M.journal.push({ Date: nowISO(), Colonne: col || "", Action: t, Ancienne_source: ancien || "", Nouvelle_source: nouveau || "" });
}

/* ---------- Données sources : version d'origine (avant la base unique) ---------- */
function mdSrc() {
  const M = mdState();
  const S = dvState();
  const v = M && M.srcV;
  if (v && v !== dvCur() && S.archives[v]) {
    const a = S.archives[v];
    return {
      v,
      cible: a.cible,
      cle: a.cle,
      order: a.order.filter(n => a.tables[n]),
      tables: Object.fromEntries(
        a.order.filter(n => a.tables[n]).map(n => [n, { name: n, rows: a.tables[n].rows, cols: a.tables[n].cols, role: a.tables[n].role }])
      )
    };
  }
  return { v: v || dvCur(), cible: P.cible, cle: P.cle, order: P.order.slice(), tables: P.tables };
}
/** Tables reliées par l'identifiant commun, la référence en premier. */
function mdTables(src) {
  src = src || mdSrc();
  const L = src.order
    .filter(n => src.tables[n].cols.includes(src.cle))
    .map(n => {
      const t = src.tables[n];
      const I = mdIndex(t, src.cle);
      return { name: n, t, ref: n === src.cible, unique: I.max <= 1, I };
    });
  return L.sort((a, b) => b.ref - a.ref || b.unique - a.unique);
}
/** Index identifiant → lignes (dans l'ordre chronologique si une colonne d'ordre est choisie). */
function mdIndex(t, cle) {
  const M = mdState() || { ord: {} };
  const ord = M.ord[t.name] || "";
  const c = MD_CACHE.get(t.rows);
  if (c && c.ord === ord && c.cle === cle && c.n === t.rows.length) return c;
  const m = new Map();
  t.rows.forEach(r => {
    const k = r[cle];
    if (isMissing(k)) return;
    const ks = String(k);
    (m.get(ks) || m.set(ks, []).get(ks)).push(r);
  });
  if (ord)
    for (const a of m.values())
      a.sort((x, y) => {
        const dx = toDate(x[ord]),
          dy = toDate(y[ord]);
        return (dx ? +dx : Infinity) - (dy ? +dy : Infinity);
      });
  let max = 0,
    tot = 0;
  for (const a of m.values()) {
    max = Math.max(max, a.length);
    tot += a.length;
  }
  const o = { ord, cle, n: t.rows.length, m, max, mean: m.size ? tot / m.size : 0 };
  MD_CACHE.set(t.rows, o);
  return o;
}
function mdNat(t, c, rows) {
  const d = dico(t, c);
  if (d && d.Nature) return NAT_BASE[d.Nature] || d.Nature;
  const v = (rows || [])
    .map(r => r[c])
    .filter(x => !isMissing(x))
    .slice(0, 300);
  if (!v.length) return "nominale";
  if (v.filter(x => isFinite(num(x))).length >= 0.9 * v.length) return new Set(v.map(String)).size <= 2 ? "binaire" : "continue";
  if (v.filter(x => toDate(x)).length >= 0.9 * v.length) return "date";
  return new Set(v.map(String)).size <= 12 ? "nominale" : "texte";
}

/* ---------- Règles d'agrégation (une ligne par patient) ---------- */
const MD_RULES = () => ({
  premiere: T("première valeur", "first value"),
  derniere: T("dernière valeur", "last value"),
  min: T("minimum", "minimum"),
  max: T("maximum", "maximum"),
  moyenne: T("moyenne", "mean"),
  mediane: T("médiane", "median"),
  somme: T("somme", "sum"),
  n: T("nombre de valeurs", "number of values"),
  oui: T("Oui si au moins une fois Oui", "Yes if at least once Yes"),
  tous: T("Oui si toujours Oui", "Yes if always Yes"),
  freq: T("valeur la plus fréquente", "most frequent value"),
  concat: T("valeurs distinctes (séparées par « | »)", 'distinct values (separated by "|")'),
  ancienne: T("date la plus ancienne", "earliest date"),
  recente: T("date la plus récente", "latest date")
});
const MD_BYNAT = {
  continue: ["premiere", "derniere", "min", "max", "moyenne", "mediane", "somme", "n"],
  binaire: ["oui", "tous", "premiere", "derniere", "n"],
  nominale: ["premiere", "derniere", "freq", "concat", "n"],
  ordinale: ["premiere", "derniere", "min", "max", "freq", "concat", "n"],
  date: ["ancienne", "recente", "premiere", "derniere", "n"],
  texte: ["concat", "premiere", "derniere", "n"],
  id: ["premiere", "concat", "n"]
};
const mdRulesFor = nat => MD_BYNAT[nat] || MD_BYNAT.nominale;
const MD_DEF = {
  continue: "premiere",
  binaire: "oui",
  nominale: "premiere",
  ordinale: "premiere",
  date: "ancienne",
  texte: "concat",
  id: "premiere"
};
function mdRule(t, c, nat) {
  const M = mdState();
  const r = M && M.agg[mdK(t, c)];
  return r && mdRulesFor(nat).includes(r) ? r : MD_DEF[nat] || "premiere";
}
function mdAgg(vals, rule) {
  const v = vals.filter(x => !isMissing(x));
  if (rule === "n") return v.length;
  if (!v.length) return null;
  const nums = () => v.map(num).filter(isFinite);
  const dates = () => v.map(x => [toDate(x), x]).filter(x => x[0]);
  switch (rule) {
    case "premiere":
      return v[0];
    case "derniere":
      return v[v.length - 1];
    case "min": {
      const a = nums();
      return a.length ? Math.min(...a) : v[0];
    }
    case "max": {
      const a = nums();
      return a.length ? Math.max(...a) : v[v.length - 1];
    }
    case "moyenne": {
      const a = nums();
      return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
    }
    case "mediane": {
      const a = nums();
      return a.length ? S.median(a) : null;
    }
    case "somme": {
      const a = nums();
      return a.length ? a.reduce((s, x) => s + x, 0) : null;
    }
    case "oui":
      return v.some(x => harmon(x) === "Oui") ? "Oui" : "Non";
    case "tous":
      return v.every(x => harmon(x) === "Oui") ? "Oui" : "Non";
    case "freq": {
      const m = new Map();
      v.forEach(x => m.set(String(x), (m.get(String(x)) || 0) + 1));
      let best = null,
        bn = 0;
      for (const [k, n] of m)
        if (n > bn) {
          best = k;
          bn = n;
        }
      return v.find(x => String(x) === best);
    }
    case "concat":
      return [...new Set(v.map(x => String(x).trim()))].join(" | ");
    case "ancienne": {
      const a = dates();
      return a.length ? a.sort((x, y) => x[0] - y[0])[0][1] : v[0];
    }
    case "recente": {
      const a = dates();
      return a.length ? a.sort((x, y) => y[0] - x[0])[0][1] : v[v.length - 1];
    }
    default:
      return v[0];
  }
}
/** Valeur d'une colonne source pour un patient (agrégée si la source a plusieurs lignes par patient). */
function mdValue(tb, c, k, nat) {
  const rows = tb.I.m.get(k);
  if (!rows) return null;
  if (rows.length === 1) return rows[0][c];
  return mdAgg(
    rows.map(r => r[c]),
    mdRule(tb.name, c, nat)
  );
}

/* ---------- Associations ---------- */
function mdAuto(force) {
  const M = mdState();
  if (!M) return 0;
  const src = mdSrc();
  const tbs = mdTables(src);
  let n = 0;
  for (const col of M.cols) {
    if (!force && M.src[col] !== undefined) continue;
    const nc = mdNorm(col);
    const own = tb =>
      ((P.fusionReport || []).find(x => x.n === tb.name && !x.ignored) || {})
        .k; /* l'identifiant propre d'une source sert à l'appariement, pas de valeur */
    const L = tbs.flatMap(tb =>
      tb.t.cols.filter(c => mdNorm(c) === nc && (tb.ref || (c !== own(tb) && c !== src.cle))).map(c => ({ t: tb.name, c }))
    );
    M.src[col] = L;
    M.how[col] = L.length ? "auto" : "vide";
    if (L.length) n++;
  }
  return n;
}
const mdUsed = M =>
  new Set(
    Object.values(M.src)
      .flat()
      .map(x => mdK(x.t, x.c))
  );
/** Colonnes des sources absentes du modèle, avec leur nom dans la base unique. */
function mdHors(src) {
  const M = mdState();
  src = src || mdSrc();
  const used = mdUsed(M);
  const names = new Set(M.cols.map(mdNorm));
  const out = [];
  const taken = new Set(M.cols);
  const own = tb => ((P.fusionReport || []).find(x => x.n === tb.name && !x.ignored) || {}).k;
  for (const tb of mdTables(src))
    for (const c of tb.t.cols) {
      if (
        c === src.cle ||
        used.has(mdK(tb.name, c)) ||
        (!tb.ref && c === own(tb) && (names.has(mdNorm(c)) || out.some(h => mdNorm(h.c) === mdNorm(c))))
      )
        continue; /* identifiant propre d'une source, déjà présent dans la base */
      let nm = c;
      if (taken.has(nm) || names.has(mdNorm(nm))) nm = `${c}_${tb.name}`;
      let i = 2;
      while (taken.has(nm)) nm = `${c}_${tb.name}_${i++}`;
      taken.add(nm);
      out.push({ t: tb.name, c, nom: nm, garde: !M.exclu[mdK(tb.name, c)] });
    }
  return out;
}
const mdSrcTxt = L => (L || []).map(x => `${x.t} : ${x.c}`).join(" ; ");
function mdSig() {
  const M = mdState();
  return JSON.stringify([M.cols, M.src, M.agg, M.ord, M.exclu, M.completer, M.nom]);
}
const mdDirty = () => {
  const M = mdState();
  return !!M && !!M.built && M.built.sig !== mdSig();
};

/* ---------- Aperçu du contenu des cellules ---------- */
function mdProfile(t, c, cle) {
  const rows = t.rows;
  const vals = rows.map(r => r[c]);
  const nn = vals.filter(v => !isMissing(v));
  const nat = mdNat(t.name, c, rows);
  const cnt = new Map();
  nn.forEach(v => {
    const k = String(v).trim();
    cnt.set(k, (cnt.get(k) || 0) + 1);
  });
  const top = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const ex = [...cnt.keys()].slice(0, 6);
  const nums = nat === "continue" ? nn.map(num).filter(isFinite) : [];
  const I = cle && t.cols.includes(cle) ? mdIndex(t, cle) : null;
  return {
    nat,
    N: vals.length,
    n: nn.length,
    pv: vals.length ? 1 - nn.length / vals.length : 0,
    distinct: cnt.size,
    top,
    ex,
    min: nums.length ? Math.min(...nums) : null,
    max: nums.length ? Math.max(...nums) : null,
    multi: I && I.max > 1 ? I.mean : 0
  };
}
function mdPreviewHTML(t, c, cle, compact) {
  const p = mdProfile(t, c, cle);
  const head = `${badge(p.nat)} <span class="small">${p.n} / ${p.N} ${T("renseignées", "filled")} (${fmtN(100 * p.pv, 0)} % ${T("vides", "empty")})${p.multi ? ` · ${T("plusieurs lignes par patient", "several rows per patient")} (${fmtN(p.multi, 1)} ${T("en moyenne", "on average")})` : ""}</span>`;
  if (compact)
    return `<div class="md-pv">${head}<div class="md-ex">${
      p.ex
        .slice(0, 4)
        .map(v => `<code>${esc(v.length > 28 ? v.slice(0, 27) + "…" : v)}</code>`)
        .join("") || `<span class="muted small">${T("aucune valeur", "no value")}</span>`
    }</div></div>`;
  return `<div class="md-pv"><div><b>${esc(t.name)} : ${esc(c)}</b></div><div>${head}</div>
    <div class="small muted">${T("Extrait des cellules", "Cell sample")}</div><div class="md-ex">${p.ex.map(v => `<code>${esc(v.length > 40 ? v.slice(0, 39) + "…" : v)}</code>`).join("") || `<span class="muted small">${T("aucune valeur", "no value")}</span>`}</div>
    ${p.min !== null ? `<div class="small">${T("Min ; max", "Min; max")} : ${fmtN(p.min, 2)} ; ${fmtN(p.max, 2)}</div>` : ""}
    ${p.top.length && p.distinct <= 30 ? `<div class="small muted">${T("Valeurs les plus fréquentes", "Most frequent values")}</div><ul class="md-top">${p.top.map(([k, n]) => `<li><code>${esc(k.length > 30 ? k.slice(0, 29) + "…" : k)}</code> ${n} (${fmtPct(n, p.n, 0)} %)</li>`).join("")}</ul>` : `<div class="small muted">${p.distinct} ${T("valeurs distinctes", "distinct values")}</div>`}</div>`;
}

/* ---------- Concordance entre sources d'une même colonne (contrôle de fusion réutilisé) ---------- */
function mdConc(col, src, tbs, keys) {
  const M = mdState();
  const L = M.src[col] || [];
  if (L.length < 2) return [];
  const get = x => tbs.find(tb => tb.name === x.t);
  const a = get(L[0]);
  if (!a) return [];
  const natA = mdNat(a.name, L[0].c, a.t.rows);
  const type = natA === "continue" ? "continue" : natA === "date" ? "datetime_h" : "categorielle";
  return L.slice(1)
    .map(x => {
      const b = get(x);
      if (!b) return null;
      const pairs = keys.map(k => ({ k, r: mdValue(a, L[0].c, k, natA), s: mdValue(b, x.c, k, natA) }));
      let tol = type === "datetime_h" ? 24 : null;
      if (type === "continue") {
        const v = pairs.map(p => num(p.r)).filter(isFinite);
        tol = v.length > 1 ? Math.round(0.05 * (S.quantile(v, 0.75) - S.quantile(v, 0.25) || S.sd(v)) * 100) / 100 : 0;
      }
      const st = concStats(type, tol, pairs);
      const dif = pairs.filter(
        p =>
          !isMissing(p.r) &&
          !isMissing(p.s) &&
          (type === "continue"
            ? Math.abs(num(p.r) - num(p.s)) > tol + 1e-9
            : type === "datetime_h"
              ? Math.abs((toDate(p.r) - toDate(p.s)) / 3.6e6) > tol
              : harmon(p.r) !== harmon(p.s))
      );
      return { a: L[0], b: x, type, tol, st, dif: dif.slice(0, 200), nDif: dif.length, pairs };
    })
    .filter(Boolean);
}
/** Concordances de la fusion par modèle (colonnes à plusieurs sources), présentées aussi dans Contrôle de fusion › Correspondances. */
const MD_MAPC = { k: "", v: [] };
function mdMappings() {
  const M = mdState();
  if (!M || !M.built) return [];
  const multi = Object.entries(M.src || {}).filter(([, L]) => (L || []).length > 1);
  if (!multi.length) return [];
  const ck = JSON.stringify([M.src, M.srcV, M.ord, typeof dataVer === "function" ? dataVer() : ""]);
  if (MD_MAPC.k === ck) return MD_MAPC.v;
  MD_MAPC.k = ck;
  MD_MAPC.v = [];
  let src, tbs, keys;
  try {
    src = mdSrc();
    tbs = mdTables(src);
    const ref = tbs.find(x => x.ref);
    keys = ref ? [...ref.I.m.keys()] : [];
  } catch (e) {
    return [];
  }
  const out = [];
  for (const [col] of multi) {
    let cs = [];
    try {
      cs = mdConc(col, src, tbs, keys);
    } catch (e) {
      cs = [];
    }
    cs.forEach((c, j) =>
      out.push({
        id: `FM-${col}${cs.length > 1 ? "-" + (j + 1) : ""}`,
        cible: col,
        sourceLabel: `${c.b.t} : ${c.b.c} (${T("fusion par modèle", "template merge")})`,
        type: c.type,
        tol: c.tol,
        origine: "fusion",
        desc: `${c.a.t} : ${c.a.c} vs ${c.b.t} : ${c.b.c}`,
        pairs: () => c.pairs.map(p => ({ k: p.k, r: p.r, now: p.r, s: p.s }))
      })
    );
  }
  MD_MAPC.v = out;
  return out;
}

/* ---------- Construction de la base unique ---------- */
function mdBuild() {
  const M = mdState();
  const src = mdSrc();
  const tbs = mdTables(src);
  const ref = tbs.find(x => x.ref);
  if (!ref) return null;
  const keys = [...ref.I.m.keys()];
  const get = x => tbs.find(tb => tb.name === x.t);
  const hors = mdHors(src).filter(h => h.garde);
  const rows = keys.map(() => ({}));
  const report = [];
  const conc = {};
  for (const col of M.cols) {
    const L = (M.src[col] || []).filter(x => get(x));
    let filled = 0,
      compl = 0;
    if (L.length) {
      const nat = mdNat(L[0].t, L[0].c, get(L[0]).t.rows);
      keys.forEach((k, i) => {
        let v = mdValue(get(L[0]), L[0].c, k, nat);
        if (isMissing(v) && M.completer)
          for (const x of L.slice(1)) {
            const w = mdValue(get(x), x.c, k, nat);
            if (!isMissing(w)) {
              v = w;
              compl++;
              break;
            }
          }
        rows[i][col] = isMissing(v) ? null : v;
        if (!isMissing(v)) filled++;
      });
      conc[col] = mdConc(col, src, tbs, keys);
    } else
      keys.forEach((k, i) => {
        rows[i][col] = null;
      });
    report.push(mdReportRow(col, T("modèle", "template"), L, get, filled, compl, keys.length, conc[col] || []));
  }
  for (const h of hors) {
    const tb = get(h);
    const nat = mdNat(h.t, h.c, tb.t.rows);
    let filled = 0;
    keys.forEach((k, i) => {
      const v = mdValue(tb, h.c, k, nat);
      rows[i][h.nom] = isMissing(v) ? null : v;
      if (!isMissing(v)) filled++;
    });
    report.push(mdReportRow(h.nom, T("hors modèle", "not in template"), [h], get, filled, 0, keys.length, []));
  }
  /* identifiant : une colonne du modèle remplie, unique, reliée à l'identifiant de la référence ; sinon la clé commune est ajoutée */
  const refId = ((P.fusionReport || []).find(x => x.n === ref.name && !x.ignored) || {}).k || src.cle;
  let key = M.cols.find(
    col =>
      (M.src[col] || []).some(x => x.t === ref.name && (x.c === refId || x.c === src.cle)) &&
      new Set(
        rows
          .map(r => r[col])
          .filter(v => !isMissing(v))
          .map(String)
      ).size === keys.length
  );
  const cols = [...M.cols, ...hors.map(h => h.nom)];
  if (!key) {
    key = src.cle;
    let i = 2;
    while (cols.includes(key)) key = src.cle + "_" + i++;
    rows.forEach((r, j) => {
      r[key] = keys[j];
    });
    cols.splice(M.cols.length, 0, key);
    report.splice(M.cols.length, 0, {
      Colonne: key,
      Statut: T("clé commune (ajoutée)", "common key (added)"),
      Source_principale: T("identifiant d'appariement", "matching identifier"),
      Sources_complementaires: "",
      Regle_agregation: "",
      Renseignees: keys.length,
      Completees: 0,
      Concordance: "",
      Remarque: T("Aucune colonne du modèle ne porte l'identifiant unique du patient", "No template column holds the unique patient ID")
    });
  }
  const orphans = tbs
    .filter(tb => !tb.ref)
    .map(tb => ({ t: tb.name, n: [...tb.I.m.keys()].filter(k => !ref.I.m.has(k)).length }))
    .filter(x => x.n);
  return { rows, cols, key, report, conc, keys, orphans, src, tbs };
}
function mdReportRow(col, statut, L, get, filled, compl, N, conc) {
  const first = L[0];
  const tb = first && get(first);
  const nat = tb ? mdNat(first.t, first.c, tb.t.rows) : "";
  const multi = L.filter(x => get(x) && get(x).I.max > 1);
  const R = MD_RULES();
  return {
    Colonne: col,
    Statut: statut,
    Source_principale: first ? `${first.t} : ${first.c}` : T("(aucune : colonne vide)", "(none: empty column)"),
    Sources_complementaires: L.slice(1)
      .map(x => `${x.t} : ${x.c}`)
      .join(" ; "),
    Regle_agregation: multi.map(x => `${x.t} : ${R[mdRule(x.t, x.c, nat)]}`).join(" ; "),
    Renseignees: filled,
    Completees: compl,
    N,
    Concordance: conc
      .map(
        c =>
          `${c.b.t} : ${c.st.verdict} (${c.st.n} ${T("paires", "pairs")}, ${isFinite(c.st.within) ? fmtN(c.st.within, 1) + " %" : "—"}${c.nDif ? `, ${c.nDif} ${T("désaccord(s)", "disagreement(s)")}` : ""})`
      )
      .join(" ; "),
    Remarque: !first ? T("Aucune source : à compléter ou à vérifier", "No source") : ""
  };
}
/** Crée (ou recrée) la base unique comme nouvelle version des données. */
async function mdCreate() {
  const M = mdState();
  if (!M) return;
  const B = await busy(T("Construction de la base unique", "Building the single base"), () => mdBuild());
  if (!B) {
    toast(T("Pas de base de référence.", "No reference base."), "err");
    return;
  }
  const vide = B.report.filter(r => r.Statut === T("modèle", "template") && !r.Renseignees).length;
  const disc = Object.values(B.conc)
    .flat()
    .filter(c => c.nDif);
  const html = `<p>${T(`La base unique « ${esc(M.nom)} » comptera <b>${B.rows.length} lignes</b> (une par patient de la référence) et <b>${B.cols.length} colonnes</b> : ${M.cols.length} du modèle${B.cols.length - M.cols.length ? ` et ${B.cols.length - M.cols.length} hors modèle` : ""}. Identifiant : <code>${esc(B.key)}</code>.`, `The single base "${esc(M.nom)}" will have ${B.rows.length} rows and ${B.cols.length} columns. Key: ${esc(B.key)}.`)}</p>
    <ul>${vide ? `<li>${T(`${vide} colonne(s) du modèle restent vides`, `${vide} template column(s) stay empty`)}</li>` : ""}${disc.length ? `<li>${T(`${disc.length} contrôle(s) de concordance avec des désaccords (la première source l'emporte)`, `${disc.length} concordance check(s) with disagreements`)}</li>` : ""}${B.orphans.length ? `<li>${T("Identifiants absents de la référence, non repris : ", "IDs missing from the reference, not kept: ")}${B.orphans.map(o => `${esc(o.t)} (${o.n})`).join(", ")}</li>` : ""}</ul>
    <p class="small muted">${T("La base devient une nouvelle version des données ; les fichiers sources restent dans la version ", "The base becomes a new data version; sources stay in version ")}${esc(B.src.v)}. ${M.built ? T("Les corrections faites dans la base précédente sont réappliquées quand la cellule n'a pas changé.", "Corrections made in the previous base are re-applied when the cell did not change.") : ""}</p>`;
  const ok = await modal(
    M.built ? T("Reconstruire la base unique", "Rebuild the single base") : T("Créer la base unique", "Create the single base"),
    html,
    [
      { label: T("Annuler", "Cancel"), value: false },
      { label: M.built ? T("Reconstruire", "Rebuild") : T("Créer la base unique", "Create the single base"), primary: true, value: true }
    ]
  );
  if (!ok) return;
  const id = mdVersion(B);
  M.report = B.report;
  M.built = { v: id, d: nowISO(), sig: mdSig(), n: B.rows.length, nc: B.cols.length, key: B.key };
  mdLog(T(`base unique créée : version ${id}, ${B.rows.length} lignes, ${B.cols.length} colonnes`, `single base created: version ${id}`));
  if (typeof pfSave === "function") pfSave(true);
  renderModele();
}
function mdVersion(B) {
  const M = mdState();
  const S = dvState();
  if (!S.list.length) dvInit();
  const old = S.cur,
    id = dvNext();
  const name = M.nom;
  const prevCible = P.cible;
  const C = M.built && P.tables[name] ? dvCorrections([name], { [name]: { rows: B.rows, cols: B.cols } }) : { ok: [], conflit: [] };
  S.archives[old] = dvSnapshot();
  const srcFiles = (S.list.find(v => v.id === B.src.v) || {}).sources || [];
  const prevDico = new Map(P.dico.filter(d => d.Feuille === name).map(d => [d.Variable, d]));
  P.dico = P.dico.filter(d => d.Feuille !== name);
  P.tables = {};
  P.order = [];
  const rows = B.rows;
  Object.defineProperty(rows, "__cols", { value: B.cols, enumerable: false, configurable: true });
  addTable(name, rows);
  P.tables[name].cols = B.cols.slice();
  P.cible = name;
  P.cle = B.key;
  /* dictionnaire : repris de la source principale, avec la règle d'agrégation et l'origine */
  const R = MD_RULES();
  for (const r of B.report) {
    const col = r.Colonne;
    const L = M.src[col] || [];
    const h = !L.length ? mdHors(B.src).find(x => x.nom === col) : null;
    const first = L[0] || h;
    const sd = first ? dico(first.t, first.c) : null;
    const pd = prevDico.get(col);
    const d = Object.fromEntries(DICO_COLS.map(k => [k, (pd && pd[k]) ?? (sd && sd[k]) ?? null]));
    const tb = first && B.tbs.find(x => x.name === first.t);
    const nat = sd && sd.Nature;
    const rule = tb && tb.I.max > 1 ? mdRule(first.t, first.c, nat || mdNat(first.t, first.c, tb.t.rows)) : "";
    Object.assign(d, {
      Feuille: name,
      Variable: col,
      Source: first ? `${first.t}.${first.c}` : col === B.key ? T("identifiant d'appariement", "matching key") : "—",
      Statut: r.Statut
    });
    if (rule) {
      d.Regle_derivation = `${R[rule]} ${T("de", "of")} ${first.t}.${first.c} ${T("par patient", "per patient")}${M.ord[first.t] ? T(` (ordre : ${M.ord[first.t]})`, ` (order: ${M.ord[first.t]})`) : ""}`;
      if (rule === "n") {
        d.Nature = "continue";
        d.Type = "Nombre";
      }
      if (rule === "concat") {
        d.Nature = "texte";
        d.Valeurs_autorisees = null;
      }
    }
    /* P21 : libellé du modèle prioritaire ; le libellé d'une source au nom différent (« Sx », « V Poids ») n'est pas repris, il est gardé en description */
    if (!(pd && pd.Libelle_FR) && first && mdNorm(first.c) !== mdNorm(col)) {
      const sl = sd && sd.Libelle_FR;
      d.Libelle_FR = String(col).replace(/_/g, " ");
      if (!(pd && pd.Libelle_EN)) d.Libelle_EN = null;
      if (sl && mdNorm(sl) !== mdNorm(d.Libelle_FR))
        d.Description = [d.Description, T(`Libellé dans la source : ${sl}`, `Source label: ${sl}`)].filter(Boolean).join(" — ");
    }
    if (L.length > 1)
      d.Description = [d.Description, T(`Complétée par : ${mdSrcTxt(L.slice(1))}`, `Completed from: ${mdSrcTxt(L.slice(1))}`)]
        .filter(Boolean)
        .join(" — ");
    P.dico.push(d);
  }
  reindexDico();
  finalizeProject();
  /* tables sources gardées dans la nouvelle version, rôle « source archivée » (masquées par défaut) : agrégations longues et analyses par isolat restent possibles sans réimporter */
  const FRk = Object.fromEntries((P.fusionReport || []).filter(x => !x.ignored).map(x => [x.n, x.k]));
  for (const tb of B.tbs) {
    const st = B.src.tables[tb.name];
    if (!st || tb.name === name) continue;
    const rr = st.rows.map(r => ({ ...r }));
    Object.defineProperty(rr, "__cols", { value: st.cols.slice(), enumerable: false, configurable: true });
    const n2 = addTable(tb.name === name ? tb.name + "_source" : tb.name, rr);
    const t2 = P.tables[n2];
    t2.cols = st.cols.slice();
    t2.role = "archive";
    t2.key = FRk[tb.name] || (t2.cols.includes(B.key) ? B.key : null);
    t2.unique = false;
    P.dico.filter(d => d.Feuille === tb.name && !dico(n2, d.Variable)).forEach(d => P.dico.push({ ...d, Feuille: n2 }));
  }
  reindexDico();
  ensureDico();
  for (const k in COLVER) COLVER[k]++;
  if (typeof TK !== "undefined") TK = null;
  if (prevCible && prevCible !== name)
    (P.items || []).forEach(it => {
      if (it.level === prevCible) it.level = name;
    });
  let nCor = 0;
  C.ok.forEach(({ l, row }) => {
    const nr = P.tables[name].rows.find(x => String(x[P.cle]) === String(l.Cle));
    if (!nr) return;
    nr[l.Variable] = l.Nouvelle_valeur;
    nCor++;
    P.log.push({
      Date: nowISO(),
      Table: name,
      Cle: l.Cle,
      Variable: l.Variable,
      Ancienne_valeur: l.Ancienne_valeur,
      Nouvelle_valeur: l.Nouvelle_valeur,
      Source: T(`Réapplication sur la version ${id}`, `Re-applied on ${id}`),
      Note: T(`correction du ${String(l.Date).slice(0, 10)}`, `correction of ${String(l.Date).slice(0, 10)}`)
    });
    void row;
  });
  let nCalc = 0;
  (P.recodes || [])
    .filter(r => r.table === name)
    .forEach(r => {
      if (recodeApply(r.table, { s: r.src, s2: r.src2, m: r.method, p: r.param, n: r.name }, true)) nCalc++;
    });
  (P.calcs || [])
    .filter(d => !d.table || d.table === name)
    .forEach(def => {
      try {
        if (calcApply(def, true)) nCalc++;
      } catch (e) {
        /* variable calculée non applicable */
      }
    });
  S.cur = id;
  S.list.push({
    id,
    d: nowISO(),
    label: T(`Base unique « ${name} » (modèle de ${M.cols.length} colonnes)`, `Single base "${name}"`),
    sources: srcFiles,
    tables: dvTablesSummary(P),
    from: old,
    recalc: nCalc,
    reappl: nCor,
    conflits: C.conflit.length,
    modele: true
  });
  P.mode = "modele";
  ficheEvent(
    T(
      `Base unique « ${name} » créée : version ${id} (${B.rows.length} lignes, ${B.cols.length} colonnes) à partir de ${B.tbs.length} source(s) de la version ${B.src.v}${nCor ? ` ; ${nCor} correction(s) réappliquée(s)` : ""}${C.conflit.length ? ` ; ${C.conflit.length} correction(s) en conflit, non réappliquée(s)` : ""}`,
      `Single base "${name}" created: version ${id}`
    )
  );
  toast(
    T(
      `Base unique créée : version ${id} active (${B.rows.length} lignes, ${B.cols.length} colonnes). Les sources sont gardées comme « sources archivées » (masquées dans l'Explorateur, utilisables pour agréger une table longue).`,
      `Single base created: version ${id}; sources kept as archived tables.`
    ),
    "ok",
    8000
  );
  setBadge();
  updateNav();
  return id;
}

/* ---------- Modèle : dépôt d'un fichier vide, ou fabrication à partir des sources ---------- */
async function mdReadTemplate(file) {
  const sh = await readWorkbookFile(file);
  const names = Object.keys(sh).filter(n => !isStateSheet(n));
  const cand = names
    .map(n => {
      const rows = sh[n];
      const cols = [...(rows.__cols || [])];
      rows.forEach(r =>
        Object.keys(r).forEach(k => {
          if (!cols.includes(k)) cols.push(k);
        })
      );
      const gen = cols.filter(c => /^(Colonne_\d+|__EMPTY)/.test(c)).length;
      /* feuille d'en-têtes : beaucoup de colonnes nommées, peu de lignes ; une notice a peu de colonnes et un nom explicite */
      const score =
        cols.length - 3 * gen - (rows.length > 50 ? 5 : 0) - (/notice|lisez|readme|aide|instruction|consigne/i.test(n) ? 50 : 0);
      return { n, cols: cols.filter(c => !/^(Colonne_\d+|__EMPTY)/.test(c)), rows: rows.length, score };
    })
    .filter(x => x.cols.length);
  if (!cand.length) return null;
  cand.sort((a, b) => b.score - a.score);
  let pick = cand[0];
  if (cand.length > 1) {
    const r = await modal(
      T("Feuille du modèle", "Template sheet"),
      `<p>${T(`Le classeur « ${esc(file.name)} » contient ${cand.length} feuilles. Choisissez celle qui porte les en-têtes des colonnes du modèle (la feuille la plus probable est proposée).`, "Choose the sheet holding the template headers.")}</p>${cand.map((c, i) => `<label class="chk"><input type="radio" name="md-sh" value="${i}" ${i === 0 ? "checked" : ""}> <b>${esc(c.n)}</b> — ${c.cols.length} ${T("colonne(s)", "column(s)")}, ${c.rows} ${T("ligne(s)", "row(s)")} <span class="muted small">(${esc(c.cols.slice(0, 6).join(", "))}${c.cols.length > 6 ? "…" : ""})</span></label>`).join("")}`,
      [
        { label: T("Annuler", "Cancel"), value: null },
        { label: "OK", primary: true, value: ov => +(($("input[name=md-sh]:checked", ov) || {}).value || 0) }
      ],
      { noConfirm: true }
    );
    if (r === null || r === undefined) return null;
    pick = cand[r];
  }
  return { cols: pick.cols, n: pick.rows, nom: file.name + (cand.length > 1 ? ` › ${pick.n}` : "") };
}
/** Associations d'après une table de correspondance (colonne source ou table.colonne → colonne du modèle) : ajoutées aux associations existantes, journalisées. */
async function mdCorrImport(file) {
  const M = mdState();
  if (!M) return;
  const sh = await readWorkbookFile(file);
  const rows = Object.values(sh).find(r => r && r.length) || [];
  if (!rows.length) {
    toast(T("Table de correspondance vide.", "Empty correspondence table."), "warn");
    return;
  }
  const hs = [...(rows.__cols || Object.keys(rows[0]))];
  const nh = h => dNorm(h);
  const hT = hs.find(h => /^(table|feuille|fichier|source_table)$/.test(nh(h)));
  const hM = hs.find(h => /modele|template|cible|target|destination/.test(nh(h))) || hs.filter(h => h !== hT)[1];
  const hS =
    hs.find(h => h !== hM && h !== hT && /source|origine|colonne|variable|from/.test(nh(h))) || hs.filter(h => h !== hM && h !== hT)[0];
  if (!hS || !hM) {
    toast(T("Il faut au moins deux colonnes : colonne source → colonne du modèle.", "Need two columns: source → template."), "warn");
    return;
  }
  const tbs = mdTables(mdSrc());
  const mc = new Map(M.cols.map(c => [dNorm(c), c]));
  let ok = 0;
  const bad = [];
  for (const r of rows) {
    const sv = String(r[hS] ?? "").trim(),
      mv = String(r[hM] ?? "").trim();
    if (!sv || !mv) continue;
    const col = mc.get(dNorm(mv));
    if (!col) {
      bad.push(`${mv} (${T("absente du modèle", "not in template")})`);
      continue;
    }
    let tn = hT && !isMissing(r[hT]) ? String(r[hT]).trim() : null,
      cn = sv;
    const m = sv.match(/^(.+?)\.(.+)$/);
    if (!tn && m && tbs.some(t => dNorm(t.name) === dNorm(m[1]))) {
      tn = m[1];
      cn = m[2];
    }
    const hit = tbs
      .filter(t => !tn || dNorm(t.name) === dNorm(tn))
      .map(t => ({ t: t.name, c: t.t.cols.find(c => dNorm(c) === dNorm(cn)) }))
      .find(x => x.c);
    if (!hit) {
      bad.push(`${sv} (${T("introuvable dans les sources", "not found in sources")})`);
      continue;
    }
    const L = (M.src[col] = M.src[col] || []);
    if (L.some(x => x.t === hit.t && x.c === hit.c)) continue;
    const before = mdSrcTxt(L);
    L.push(hit);
    mdLog(T("table de correspondance", "correspondence table"), col, before, mdSrcTxt(L));
    ok++;
  }
  toast(
    T(
      `${ok} association(s) ajoutée(s) d'après « ${file.name} »${bad.length ? ` ; ${bad.length} ligne(s) non appliquée(s) : ${bad.slice(0, 4).join(", ")}${bad.length > 4 ? "…" : ""}` : ""}.`,
      `${ok} mapping(s) added.`
    ),
    bad.length ? "warn" : "ok",
    10000
  );
  return { ok, bad };
}
/** Étape « modèle » de l'assistant de fusion : avant l'appariement des identifiants. */
async function modeleAsk() {
  const empties = P.order.filter(n => !P.tables[n].rows.length && P.tables[n].cols.length);
  const html = `<p>${T("La fusion produit une base unique, une ligne par patient, au format d'un <b>modèle</b> : un fichier qui ne contient que les noms des colonnes de la base finale (Excel ou CSV, sans données).", "The merge produces a single base, one row per patient, following a <b>template</b>: a file holding only the final column names.")}</p>
    <fieldset><legend>${T("Modèle de la base finale", "Template of the final base")}</legend>
    ${empties.map((n, i) => `<label class="chk"><input type="radio" name="mda-m" value="t:${esc(n)}" ${i === 0 ? "checked" : ""}> ${T("Fichier modèle détecté parmi les fichiers déposés : ", "Template detected among the dropped files: ")}<b>${esc(n)}</b> (${P.tables[n].cols.length} ${T("colonnes", "columns")})</label>`).join("")}
    <label class="chk"><input type="radio" name="mda-m" value="file" ${empties.length ? "" : "checked"}> ${T("Déposer le fichier modèle : ", "Drop the template file: ")}<input type="file" id="mda-f" accept=".xlsx,.xls,.csv,.tsv,.txt"></label>
    <label class="chk"><input type="radio" name="mda-m" value="fab"> ${T("Je n'ai pas de modèle : le fabriquer à partir des colonnes des sources (après l'appariement des identifiants), puis le télécharger pour les fois suivantes", "No template: build it from the sources' columns, then download it")}</label></fieldset>`;
  const r = await modal(
    T("Fusion : modèle de la base finale", "Merge: template of the final base"),
    html,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Continuer", "Continue"),
        primary: true,
        value: ov => ({ m: ($("input[name=mda-m]:checked", ov) || {}).value, f: ($("#mda-f", ov).files || [])[0] })
      }
    ],
    {
      wide: true,
      onOpen: ov => {
        const f = $("#mda-f", ov);
        f.onchange = () => {
          const x = $("input[name=mda-m][value=file]", ov);
          if (x) x.checked = true;
        };
      }
    }
  );
  if (!r) return false;
  if (r.m && r.m.startsWith("t:")) {
    const n = r.m.slice(2);
    const cols = P.tables[n].cols.slice();
    delete P.tables[n];
    P.order = P.order.filter(x => x !== n);
    P.dico = P.dico.filter(d => d.Feuille !== n);
    reindexDico();
    P._lastFiles = (P._lastFiles || []).filter(f => f.replace(/\.[^.]+$/, "") !== n);
    mdNew(cols, "Base_" + n.replace(/modele|vide|template|empty/gi, "").replace(/^[_\s-]+|[_\s-]+$/g, "") || "Base_unique", n);
  } else if (r.m === "file") {
    if (!r.f) {
      toast(T("Choisissez le fichier modèle.", "Pick the template file."), "warn");
      return modeleAsk();
    }
    const tp = await mdReadTemplate(r.f);
    if (!tp) {
      toast(T("Aucune colonne lue dans ce fichier.", "No column read."), "err");
      return modeleAsk();
    }
    if (tp.n)
      toast(
        T(
          `Le modèle contient ${tp.n} ligne(s) : seules les colonnes sont reprises.`,
          `The template has ${tp.n} row(s): only the columns are used.`
        ),
        "warn",
        7000
      );
    mdNew(
      tp.cols,
      "Base_" +
        r.f.name
          .replace(/\.[^.]+$/, "")
          .replace(/modele|vide|template|empty/gi, "")
          .replace(/^[_\s-]+|[_\s-]+$/g, "") || "Base_unique",
      r.f.name
    );
  } else mdNew([], "Base_unique", "", true);
  return true;
}
/** Début d'une fusion : modèle, puis identifiants. */
async function fusionStart() {
  if (!(await modeleAsk())) {
    resetProject();
    renderProjet();
    return;
  }
  mdLog(
    P.modele.fab
      ? T("modèle à fabriquer à partir des sources", "template to build from the sources")
      : T(
          `modèle « ${P.modele.fichier} » : ${P.modele.cols.length} colonnes`,
          `template "${P.modele.fichier}": ${P.modele.cols.length} columns`
        )
  );
  await fusionWizard();
}
/** Fabriquer le modèle : choix des colonnes des sources (même nom = une seule colonne du modèle). */
async function mdFabricate() {
  const M = mdState() || mdNew([], "Base_unique", "", true);
  const src = mdSrc();
  const tbs = mdTables(src);
  const seen = new Map();
  tbs.forEach(tb =>
    tb.t.cols.forEach(c => {
      if (c === src.cle) return;
      const k = mdNorm(c);
      if (!seen.has(k)) seen.set(k, { c, from: [] });
      seen.get(k).from.push(tb.name);
    })
  );
  const L = [...seen.values()];
  const pre = new Set(M.cols.length ? M.cols.map(mdNorm) : (tbs.find(x => x.ref) || { t: { cols: [] } }).t.cols.map(mdNorm));
  const html = `<p>${T("Cochez les colonnes de la base finale. Une colonne présente sous le même nom dans plusieurs sources ne compte qu'une fois : elle sera reliée à chacune (concordance contrôlée). Les colonnes non cochées seront gardées « hors modèle ».", "Tick the final base's columns.")}</p>
    <label>${T("Nom de la base", "Base name")}<input id="mdf-n" value="${esc(M.nom)}"></label><div class="toolbar"><button class="btn xs" type="button" id="mdf-all">${T("Tout cocher", "Tick all")}</button><button class="btn xs" type="button" id="mdf-none">${T("Tout décocher", "Untick all")}</button></div>
    <div class="md-fab">${L.map((x, i) => `<label class="chk"><input type="checkbox" data-mdf="${i}" ${pre.has(mdNorm(x.c)) ? "checked" : ""}> <b>${esc(x.c)}</b> <span class="muted small">${esc(x.from.join(", "))}</span></label>`).join("")}</div>`;
  const r = await modal(
    T("Fabriquer le modèle", "Build the template"),
    html,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Créer le modèle", "Create the template"),
        primary: true,
        value: ov => ({
          nom: $("#mdf-n", ov).value,
          sel: $$("[data-mdf]", ov)
            .filter(c => c.checked)
            .map(c => L[+c.dataset.mdf].c)
        })
      }
    ],
    {
      wide: true,
      onOpen: ov => {
        $("#mdf-all", ov).onclick = () =>
          $$("[data-mdf]", ov).forEach(c => {
            c.checked = true;
          });
        $("#mdf-none", ov).onclick = () =>
          $$("[data-mdf]", ov).forEach(c => {
            c.checked = false;
          });
      }
    }
  );
  if (!r) return;
  if (!r.sel.length) {
    toast(T("Cochez au moins une colonne.", "Tick at least one column."), "warn");
    return;
  }
  M.cols = r.sel;
  M.nom = mdSafeName(r.nom);
  M.fab = true;
  M.src = {};
  M.how = {};
  mdAuto();
  mdLog(T(`modèle fabriqué à partir des sources : ${r.sel.length} colonnes`, `template built: ${r.sel.length} columns`));
  renderModele();
  toast(
    T("Modèle créé. Téléchargez-le (« Modèle vide ») pour les prochaines fusions.", "Template created. Download it for next merges."),
    "ok",
    7000
  );
}
async function mdLoadTemplateInView(file) {
  const tp = await mdReadTemplate(file);
  if (!tp) {
    toast(T("Aucune colonne lue dans ce fichier.", "No column read."), "err");
    return;
  }
  const M = mdState();
  if (
    M &&
    M.cols.length &&
    !(await modal(
      T("Remplacer le modèle", "Replace the template"),
      `<p>${T("Le modèle actuel et ses associations seront remplacés ; les associations des colonnes de même nom sont reprises.", "The current template will be replaced; same-name associations are kept.")}</p>`,
      [
        { label: T("Annuler", "Cancel"), value: false },
        { label: T("Remplacer", "Replace"), primary: true, value: true }
      ]
    ))
  )
    return;
  const old = M ? { src: M.src, how: M.how } : null;
  const N = mdNew(
    tp.cols,
    M && M.built
      ? M.nom
      : "Base_" +
          file.name
            .replace(/\.[^.]+$/, "")
            .replace(/modele|vide|template|empty/gi, "")
            .replace(/^[_\s-]+|[_\s-]+$/g, "") || "Base_unique",
    file.name
  );
  if (M) {
    Object.assign(N, { agg: M.agg, ord: M.ord, exclu: M.exclu, srcV: M.srcV, built: M.built, journal: M.journal });
    if (old)
      N.cols.forEach(c => {
        if (old.src[c] !== undefined && old.how[c] === "manuel") {
          N.src[c] = old.src[c];
          N.how[c] = "manuel";
        }
      });
  }
  mdAuto();
  mdLog(T(`modèle « ${file.name} » : ${tp.cols.length} colonnes`, `template "${file.name}": ${tp.cols.length} columns`));
  if (tp.n) toast(T("Lignes du modèle ignorées : seules les colonnes comptent.", "Template rows ignored."), "warn");
  renderModele();
}
function mdTemplateCSV() {
  const M = mdState();
  return csvOf([], M.cols);
}

/* ---------- Choisir la ou les sources d'une colonne (avec aperçu) ---------- */
async function mdPick(col) {
  const M = mdState();
  const src = mdSrc();
  const tbs = mdTables(src);
  const cur = (M.src[col] || []).map(x => ({ ...x }));
  const all = tbs.flatMap(tb => tb.t.cols.filter(c => c !== src.cle).map(c => ({ t: tb.name, c, same: mdNorm(c) === mdNorm(col) })));
  const html = `<div class="md-pick"><div><label>${T("Rechercher une colonne", "Search a column")}<input id="mdp-q" type="search" placeholder="${T("nom de colonne ou de fichier", "column or file name")}"></label>
      <div class="md-plist" id="mdp-l" role="listbox" aria-label="${T("Colonnes des sources", "Source columns")}">${tbs
        .map(
          tb => `<div class="md-pg"><div class="md-pgh">${esc(tb.name)} ${tb.ref ? `<span class="pill ok">${T("référence", "reference")}</span>` : ""}${tb.unique ? "" : ` <span class="pill warn">${T("plusieurs lignes par patient", "several rows per patient")}</span>`}</div>
        ${all
          .filter(x => x.t === tb.name)
          .map(
            x =>
              `<button type="button" class="md-po${x.same ? " same" : ""}" data-t="${esc(x.t)}" data-c="${esc(x.c)}" role="option">${esc(x.c)}${x.same ? ` <span class="pill">${T("même nom", "same name")}</span>` : ""}</button>`
          )
          .join("")}</div>`
        )
        .join("")}</div></div>
    <div><h4>${T("Aperçu", "Preview")}</h4><div id="mdp-pv" class="md-pvbox"><p class="muted small">${T("Survolez ou sélectionnez une colonne pour voir un extrait de ses cellules.", "Hover or select a column to see a sample of its cells.")}</p></div>
      <h4>${T("Sources retenues pour", "Sources kept for")} « ${esc(col)} »</h4><ol id="mdp-s" class="md-sel"></ol><p class="small muted">${T("La première source fournit la valeur ; les suivantes complètent ses cellules vides, et leur concordance avec la première est contrôlée.", "The first source provides the value; the next ones fill its gaps and their agreement is checked.")}</p></div></div>`;
  const draw = ov => {
    $("#mdp-s", ov).innerHTML =
      cur
        .map(
          (x, i) =>
            `<li><span><span class="pill">${i + 1}</span> ${esc(x.t)} : <b>${esc(x.c)}</b></span> <button type="button" class="btn xs" data-up="${i}" ${i ? "" : "disabled"} aria-label="${T("Monter", "Move up")}">↑</button><button type="button" class="btn xs" data-rm="${i}" aria-label="${T("Retirer", "Remove")} ${esc(x.c)}">✕</button></li>`
        )
        .join("") || `<li class="muted">${T("Aucune : la colonne restera vide.", "None: the column stays empty.")}</li>`;
    $$("[data-up]", ov).forEach(
      b =>
        (b.onclick = () => {
          const i = +b.dataset.up;
          [cur[i - 1], cur[i]] = [cur[i], cur[i - 1]];
          draw(ov);
        })
    );
    $$("[data-rm]", ov).forEach(
      b =>
        (b.onclick = () => {
          cur.splice(+b.dataset.rm, 1);
          draw(ov);
        })
    );
    $$(".md-po", ov).forEach(b => {
      const k = cur.findIndex(x => x.t === b.dataset.t && x.c === b.dataset.c);
      b.classList.toggle("on", k >= 0);
      if (k >= 0) b.dataset.ord = String(k + 1);
      else delete b.dataset.ord;
      b.setAttribute("aria-selected", k >= 0 ? "true" : "false");
    });
  };
  const show = (ov, t, c) => {
    const tb = tbs.find(x => x.name === t);
    $("#mdp-pv", ov).innerHTML = mdPreviewHTML(tb.t, c, src.cle);
  };
  const r = await modal(
    T(`Source de la colonne « ${col} »`, `Source of column "${col}"`),
    html,
    [
      { label: T("Annuler", "Cancel"), value: null },
      { label: T("Valider", "Confirm"), primary: true, value: () => cur.slice() }
    ],
    {
      wide: true,
      onOpen: ov => {
        draw(ov);
        $$(".md-po", ov).forEach(b => {
          b.onmouseenter = () => show(ov, b.dataset.t, b.dataset.c);
          b.onfocus = () => show(ov, b.dataset.t, b.dataset.c);
          /* V-A13 : un clic sur une source déjà retenue ne la retire plus (retrait explicite par ✕ dans la liste « Sources retenues ») */
          b.onclick = () => {
            const i = cur.findIndex(x => x.t === b.dataset.t && x.c === b.dataset.c);
            if (i >= 0)
              toast(
                T(
                  `Source déjà retenue (n° ${i + 1}) : utilisez ✕ dans « Sources retenues » pour la retirer.`,
                  `Already selected (no. ${i + 1}): use ✕ to remove it.`
                ),
                "info"
              );
            else cur.push({ t: b.dataset.t, c: b.dataset.c });
            show(ov, b.dataset.t, b.dataset.c);
            draw(ov);
          };
        });
        $("#mdp-q", ov).oninput = e => {
          const q = norm(e.target.value);
          $$(".md-po", ov).forEach(b => {
            b.hidden = q && !norm(b.dataset.c + " " + b.dataset.t).includes(q);
          });
        };
        const first = cur[0] || all.find(x => x.same);
        if (first) show(ov, first.t, first.c);
      }
    }
  );
  if (!r) return;
  const before = mdSrcTxt(M.src[col]),
    after = mdSrcTxt(r);
  if (before === after) return;
  M.src[col] = r;
  M.how[col] = r.length ? "manuel" : "vide";
  mdLog(T("association modifiée", "association changed"), col, before || T("(aucune)", "(none)"), after || T("(aucune)", "(none)"));
  MD_UI.sel = col;
  renderModele();
}

/* ---------- Schéma : sources → base unique ---------- */
/** Coupe un nom en deux lignes au plus (aux « _ », espaces ou tirets), chacune de k caractères au plus. */
function mdWrap(s, k) {
  s = String(s);
  if (s.length <= k) return [s];
  const parts = s.split(/(?<=[_\s\-.])/);
  let a = "";
  let i = 0;
  while (i < parts.length && (a + parts[i]).length <= k) a += parts[i++];
  if (!a) {
    a = s.slice(0, k);
    i = -1;
  }
  let b = i < 0 ? s.slice(k) : parts.slice(i).join("");
  if (b.length > k) b = b.slice(0, k - 1) + "…";
  return [a, b].filter(Boolean);
}
function mdDiagram(tbs, src) {
  const M = mdState();
  const FR = P.fusionReport || [];
  const sel = MD_UI.sel;
  const feed = sel ? new Set((M.src[sel] || []).map(x => x.t)) : null;
  const vias = [...new Set(FR.filter(x => x.via && tbs.some(t => t.name === x.n)).map(x => x.via))];
  const ign = FR.filter(x => x.ignored && !tbs.some(t => t.name === x.n) && !vias.includes(x.n));
  const items = tbs.map(tb => {
    const f = FR.find(x => x.n === tb.name && !x.ignored);
    return { tb, key: f ? f.k : src.cle, via: f && f.via, found: f ? f.found : tb.I.m.size, rows: f ? f.rows : tb.t.rows.length };
  });
  const n = items.length + ign.length;
  const R = 60,
    gap = 140,
    H = Math.max(300, n * gap + 20),
    W = 960,
    xS = 100,
    xV = 450,
    xT = 800,
    yT = H / 2,
    RT = 92;
  const cut = (s, k) => {
    s = String(s);
    return s.length > k ? s.slice(0, k - 1) + "…" : s;
  };
  const circle = (x, y, r, cls, name, lines, title) => {
    const nm = mdWrap(name, Math.floor(r / 3.8));
    const L = [...nm.map(t => [t, "md-t1"]), ...lines.filter(Boolean).map(t => [cut(t, Math.floor(r / 2.9)), "md-t2"])];
    const lh = 15,
      y0 = y - ((L.length - 1) * lh) / 2 + 4;
    return `<g class="md-n ${cls}"><title>${esc(title)}</title><circle cx="${x}" cy="${y}" r="${r}"/>${L.map(([t, c], i) => `<text x="${x}" y="${y0 + i * lh}" class="${c}">${esc(t)}</text>`).join("")}</g>`;
  };
  const arrow = (x1, y1, x2, y2, cls, lab) => {
    const cx = (x1 + x2) / 2,
      cy = (y1 + y2) / 2;
    const d = `M${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
    return `<g class="md-a ${cls}"><path d="${d}" marker-end="url(#md-arr)"/>${lab ? `<title>${esc(lab)}</title><text x="${x1 + 8}" y="${y1 - 7}" class="md-al" style="text-anchor:start">${esc(lab)}</text>` : ""}</g>`;
  }; /* étiquette au départ de la flèche, à hauteur de sa source : jamais superposée à une autre */
  const yOf = i => 10 + gap / 2 + i * gap;
  let svg = "";
  const viaPos = new Map();
  vias.forEach(v => {
    const i = items.findIndex(it => it.via === v);
    viaPos.set(v, { x: xV, y: yOf(i) });
  });
  const tIn = (y, k, nk) => yT + (nk > 1 ? (k - (nk - 1) / 2) * Math.min(30, (2 * RT * 0.7) / nk) : 0) + 0 * y;
  items.forEach((it, i) => {
    const y = yOf(i);
    const on = feed ? feed.has(it.tb.name) : true;
    const cls = `${it.tb.ref ? "ref" : ""} ${on ? "" : "dim"} ${feed && on ? "hot" : ""}`;
    const l3 = it.tb.ref
      ? T("référence", "reference")
      : it.tb.unique
        ? T("1 ligne / patient", "1 row / patient")
        : T(`${fmtN(it.tb.I.mean, 1)} lignes / patient`, `${fmtN(it.tb.I.mean, 1)} rows / patient`);
    svg += circle(
      xS,
      y,
      R,
      cls,
      it.tb.name,
      ["🔑 " + (it.key || "—"), l3],
      `${it.tb.name} — ${T("variable d'association", "linking variable")} : ${it.key}${it.via ? " " + T("via", "via") + " " + it.via : ""}`
    );
    const lab = it.tb.ref
      ? T(`${it.tb.I.m.size} patients`, `${it.tb.I.m.size} patients`)
      : `${it.found}/${it.rows} ${T("appariées", "matched")}`;
    const ty = tIn(y, i, items.length);
    const tx = xT - Math.sqrt(Math.max(0, RT * RT - (ty - yT) ** 2));
    if (it.via && viaPos.has(it.via)) {
      const p = viaPos.get(it.via);
      svg += arrow(xS + R, y, p.x - 52, p.y, cls, "") + arrow(p.x + 52, p.y, tx - 3, ty, cls, lab);
    } else svg += arrow(xS + R, y, tx - 3, ty, cls, lab);
  });
  ign.forEach((x, j) => {
    const y = yOf(items.length + j);
    svg += circle(xS, y, R - 12, "ign", x.n, [T("ignorée", "ignored")], `${x.n} — ${T("ignorée", "ignored")}`);
  });
  vias.forEach(v => {
    const p = viaPos.get(v);
    const f = FR.find(x => x.via === v) || {};
    svg += circle(
      p.x,
      p.y,
      52,
      "via",
      v,
      [T("correspondance", "key table"), f.k ? `${f.k} → ${T("réf.", "ref.")}` : ""],
      `${v} — ${T("table de correspondance des identifiants", "identifier key table")}`
    );
  });
  const nm = M ? M.nom : T("Base unique", "Single base");
  const ref = tbs.find(x => x.ref);
  svg += circle(
    xT,
    yT,
    RT,
    "tgt" + (M && M.built && !mdDirty() ? " built" : ""),
    nm,
    [
      M ? T(`modèle : ${M.cols.length} colonnes`, `template: ${M.cols.length} columns`) : "",
      `🔑 ${(M && M.built && M.built.key) || mdKeyGuess(src, tbs)}`,
      `${ref ? ref.I.m.size : "?"} ${T("patients", "patients")}`
    ],
    `${nm} — ${T("base unique, une ligne par patient", "single base, one row per patient")}`
  );
  if (sel)
    svg += `<text x="${xT}" y="${yT + RT + 22}" class="md-al md-selt">${esc(T(`colonne « ${sel} » : ${(M.src[sel] || []).length} source(s)`, `column "${sel}": ${(M.src[sel] || []).length} source(s)`))}</text>`;
  const alt = T(
    `Schéma de la fusion : ${items.map(it => `${it.tb.name} (variable d'association ${it.key}${it.via ? `, via ${it.via}` : ""}, ${it.found} lignes appariées sur ${it.rows})`).join(" ; ")} → ${nm}.`,
    `Merge diagram: ${items.map(it => `${it.tb.name} (key ${it.key})`).join("; ")} → ${nm}.`
  );
  return `<figure class="md-diag"><svg viewBox="0 0 ${W} ${Math.max(H, yT + RT + (sel ? 34 : 10))}" role="img" aria-label="${esc(alt)}"><defs><marker id="md-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>${svg}</svg>
    <figcaption class="small muted">${T("Chaque cercle est un fichier : son nom, sa variable d'association (🔑) et son nombre de lignes par patient. Les flèches mènent à la base unique et indiquent les lignes appariées. Cliquez sur une colonne du modèle pour voir les sources qui l'alimentent.", "Each circle is a file: name, linking variable (🔑) and rows per patient. Arrows lead to the single base. Click a template column to highlight its sources.")}</figcaption></figure>`;
}

/** Identifiant prévu de la base unique (avant sa création) : colonne du modèle reliée à l'identifiant de la référence. */
function mdKeyGuess(src, tbs) {
  const M = mdState();
  const ref = tbs.find(x => x.ref);
  if (!M || !ref) return src.cle;
  const refId = ((P.fusionReport || []).find(x => x.n === ref.name && !x.ignored) || {}).k || src.cle;
  return M.cols.find(col => (M.src[col] || []).some(x => x.t === ref.name && (x.c === refId || x.c === src.cle))) || src.cle;
}
/* ---------- Écran ---------- */
function renderModele() {
  const host = $("#v-modele");
  if (!host) return;
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  let M = mdState();
  const S = dvState();
  if (M && !M.srcV) {
    if (!S.list.length) dvInit();
    M.srcV = dvCur();
  }
  const src = mdSrc();
  const tbs = mdTables(src);
  const intro = `<p class="lead">${T("Réunit les fichiers du projet en une <b>base unique</b>, une ligne par patient, au format d'un <b>modèle</b> (fichier qui ne contient que les noms des colonnes). Chaque colonne du modèle est reliée à une colonne des sources : automatiquement quand le nom est le même, à la main sinon, avec un aperçu des cellules. Les choix restent modifiables ; la base se reconstruit et chaque changement est tracé.", "Brings the project's files into a <b>single base</b>, one row per patient, following a <b>template</b>.")}</p>`;
  if (!M || (!M.cols.length && !M.built)) {
    host.innerHTML =
      intro +
      (tbs.length < 2 && !(M && M.fab)
        ? `<p class="iv-note info">${T("Le projet ne compte qu'une table reliée par l'identifiant : la base est déjà unique. Vous pouvez quand même la mettre au format d'un modèle.", "The project has a single linked table: the base is already single.")}</p>`
        : "") +
      mdDiagram(tbs, src) +
      `<div class="two"><div class="card"><h3>${T("1. Déposer le modèle vide", "1. Drop the empty template")}</h3><p class="small">${T("Fichier Excel ou CSV dont la première ligne donne les noms des colonnes de la base finale (eCRF, registre, format du promoteur).", "Excel or CSV file whose first row gives the final column names.")}</p><label class="btn pri" tabindex="0" role="button">${T("Choisir le fichier modèle…", "Pick the template file…")}<input type="file" id="md-tf" accept=".xlsx,.xls,.csv,.tsv,.txt" hidden></label></div>
        <div class="card"><h3>${T("2. Ou fabriquer le modèle", "2. Or build the template")}</h3><p class="small">${T("Choisissez les colonnes parmi celles des sources ; le modèle obtenu se télécharge pour servir aux fusions suivantes.", "Pick columns among the sources'; the template can be downloaded for next merges.")}</p><button class="btn" id="md-fab">${T("Fabriquer le modèle…", "Build the template…")}</button></div></div>`;
    $("#md-tf", host).onchange = e => {
      if (e.target.files[0]) mdLoadTemplateInView(e.target.files[0]);
    };
    $("#md-fab", host).onclick = () => mdFabricate();
    return;
  }
  if (Object.keys(M.src).length < M.cols.length) mdAuto();
  const get = x => tbs.find(tb => tb.name === x.t);
  const hors = mdHors(src);
  const R = MD_RULES();
  const ref = tbs.find(x => x.ref);
  const keys = ref ? [...ref.I.m.keys()] : [];
  const nAuto = M.cols.filter(c => M.how[c] === "auto").length,
    nMan = M.cols.filter(c => M.how[c] === "manuel").length,
    nVide = M.cols.filter(c => !(M.src[c] || []).length).length;
  const multiSel = (tb, c, nat) =>
    `<select data-mdagg="${esc(mdK(tb.name, c))}" aria-label="${T("Règle d'agrégation", "Aggregation rule")} ${esc(tb.name)} : ${esc(c)}">${mdRulesFor(
      nat
    )
      .map(k => `<option value="${k}" ${mdRule(tb.name, c, nat) === k ? "selected" : ""}>${esc(R[k])}</option>`)
      .join("")}</select>`;
  const concCache = {};
  const concOf = col => concCache[col] || (concCache[col] = mdConc(col, src, tbs, keys));
  const status = M.built
    ? mdDirty()
      ? `<span class="pill warn">${T(`Choix modifiés depuis la version ${M.built.v} : reconstruisez la base`, `Choices changed since ${M.built.v}: rebuild`)}</span>`
      : `<span class="pill ok">${T(`Base unique créée : version ${M.built.v} (${M.built.n} lignes, ${M.built.nc} colonnes)`, `Single base: version ${M.built.v}`)}</span>`
    : `<span class="pill">${T("Base unique pas encore créée", "Single base not created yet")}</span>`;
  host.innerHTML =
    intro +
    `<div class="toolbar md-bar">${status}<span class="muted small">${T("Modèle", "Template")} : <b>${esc(M.fichier || (M.fab ? T("fabriqué à partir des sources", "built from the sources") : "—"))}</b> · ${M.cols.length} ${T("colonnes", "columns")} · ${T("sources de la version", "sources from version")} ${esc(src.v)}</span><span class="sp"></span>
      <button class="btn sm pri" id="md-go" ${M.built && !mdDirty() ? "disabled" : ""}>${M.built ? T("Reconstruire la base unique", "Rebuild the single base") : T("Créer la base unique", "Create the single base")}</button>
      <button class="btn sm" id="md-csv" ${M.built ? "" : "disabled"}>${T("Exporter la base (CSV)", "Export the base (CSV)")}</button><button class="btn sm" id="md-rep">${T("Rapport de correspondance", "Mapping report")}</button><button class="btn sm" id="md-tpl">${T("Modèle vide", "Empty template")}</button>
      <label class="btn sm" tabindex="0" role="button">${T("Changer de modèle…", "Change template…")}<input type="file" id="md-tf" accept=".xlsx,.xls,.ods,.csv,.tsv,.txt" hidden></label><label class="btn sm" tabindex="0" role="button" title="${T("Fichier à deux colonnes : colonne source (ou table.colonne) → colonne du modèle ; une troisième colonne « table » est acceptée", "Two columns: source column (or table.column) → template column")}">${T("Associer d'après une table de correspondance…", "Map from a correspondence table…")}<input type="file" id="md-corr" accept=".csv,.tsv,.txt,.xlsx,.xls,.ods" hidden></label>${M.fab ? `<button class="btn sm" id="md-fab">${T("Modifier les colonnes…", "Edit columns…")}</button>` : ""}</div>
    ${mdDiagram(tbs, src)}
    <div class="kpis"><div class="k"><b>${nAuto}</b><span>${T("associées automatiquement (même nom)", "auto-associated (same name)")}</span></div><div class="k"><b>${nMan}</b><span>${T("associées à la main", "associated manually")}</span></div><div class="k"><b>${nVide}</b><span>${T("sans source (resteront vides)", "without source (empty)")}</span></div><div class="k"><b>${hors.filter(h => h.garde).length}</b><span>${T("colonnes hors modèle gardées", "kept non-template columns")}</span></div></div>
    <details class="card" ${tbs.some(tb => !tb.unique) ? "open" : ""}><summary><b>${T("Sources et ordre des lignes", "Sources and row order")}</b></summary><table class="data"><thead><tr><th>${T("Fichier", "File")}</th><th class="r">${T("Lignes", "Rows")}</th><th class="r">${T("Patients", "Patients")}</th><th>${T("Lignes par patient", "Rows per patient")}</th><th>${T("Ordre chronologique (pour « première » et « dernière »)", "Chronological order (for first/last)")}</th></tr></thead><tbody>
      ${tbs
        .map(
          tb => `<tr><td><b>${esc(tb.name)}</b>${tb.ref ? ` <span class="pill ok">${T("référence", "reference")}</span>` : ""}</td><td class="r">${tb.t.rows.length}</td><td class="r">${tb.I.m.size}${tb.ref ? "" : ` / ${keys.length}`}</td><td>${tb.unique ? T("une", "one") : `${fmtN(tb.I.mean, 1)} ${T("en moyenne", "on average")}, ${tb.I.max} max`}</td>
        <td>${
          tb.unique
            ? `<span class="muted">—</span>`
            : `<select data-mdord="${esc(tb.name)}" aria-label="${T("Ordre des lignes de", "Row order of")} ${esc(tb.name)}"><option value="">${T("ordre du fichier", "file order")}</option>${tb.t.cols
                .filter(c => c !== src.cle && (mdNat(tb.name, c, tb.t.rows) === "date" || /date|heure|time|jour|dt_/i.test(c)))
                .map(c => `<option ${M.ord[tb.name] === c ? "selected" : ""}>${esc(c)}</option>`)
                .join("")}</select>`
        }</td></tr>`
        )
        .join("")}</tbody></table>
      <label class="chk small"><input type="checkbox" id="md-cpl" ${M.completer ? "checked" : ""}> ${T("Quand une colonne a plusieurs sources, compléter les cellules vides de la première avec les suivantes", "Fill the first source's gaps with the next ones")}</label></details>
    <h2>${T("Colonnes du modèle", "Template columns")}</h2>
    <div class="scroll"><table class="data md-t"><thead><tr><th>${T("Colonne du modèle", "Template column")}</th><th>${T("Source(s)", "Source(s)")}</th><th>${T("Aperçu des cellules", "Cell preview")}</th><th>${T("Une ligne par patient", "One row per patient")}</th><th>${T("Concordance", "Agreement")}</th></tr></thead><tbody>
    ${M.cols
      .map(col => {
        const L = M.src[col] || [];
        const first = L[0] && get(L[0]);
        const nat = first ? mdNat(first.name, L[0].c, first.t.rows) : "";
        const cc = L.length > 1 ? concOf(col) : [];
        return `<tr class="${MD_UI.sel === col ? "on" : ""}" data-mdrow="${esc(col)}"><td><button type="button" class="md-col" data-mdsel="${esc(col)}" aria-pressed="${MD_UI.sel === col}">${esc(col)}</button><div class="small muted">${M.how[col] === "auto" ? T("même nom", "same name") : M.how[col] === "manuel" ? T("choix manuel", "manual choice") : T("sans source", "no source")}</div><button type="button" class="btn xs" data-mdpick="${esc(col)}">${T("Changer la source…", "Change source…")}</button></td>
        <td>${L.length ? L.map((x, i) => `<div class="small">${i ? "+ " : ""}${esc(x.t)} : <b>${esc(x.c)}</b>${get(x) ? "" : ` <span class="pill err">${T("absente", "missing")}</span>`}</div>`).join("") : `<span class="pill warn">${T("aucune", "none")}</span>`}</td>
        <td>${first ? mdPreviewHTML(first.t, L[0].c, src.cle, true) : ""}</td>
        <td>${
          L.filter(x => get(x) && !get(x).unique)
            .map(x => `<div class="small">${esc(x.t)} : ${multiSel(get(x), x.c, nat || mdNat(x.t, x.c, get(x).t.rows))}</div>`)
            .join("") || `<span class="muted small">${L.length ? T("une ligne par patient", "one row per patient") : "—"}</span>`
        }</td>
        <td>${cc.map((c, j) => `<button type="button" class="btn xs" data-mdcc="${esc(col)}:${j}"><span class="pill ${VERD[c.st.verdict] || "muted"}" title="${esc(verdTip(c.st))}">${esc(c.st.verdict)}</span> ${esc(c.b.t.length > 22 ? c.b.t.slice(0, 21) + "…" : c.b.t)}${c.nDif ? ` · ${c.nDif} ${T("désaccord(s)", "disagreement(s)")}` : ""}</button>`).join(" ") || `<span class="muted small">—</span>`}</td>
</tr>`;
      })
      .join("")}</tbody></table></div>
    <details class="card" ${MD_UI.hors ? "open" : ""} id="md-hd"><summary><b>${T(`Colonnes hors modèle (${hors.length})`, `Columns not in the template (${hors.length})`)}</b> <span class="muted small">${T("présentes dans les sources mais pas dans le modèle : gardées après les colonnes du modèle", "kept after the template columns")}</span></summary>
      ${
        hors.length
          ? `<div class="scroll"><table class="data"><thead><tr><th>${T("Garder", "Keep")}</th><th>${T("Nom dans la base", "Name in the base")}</th><th>${T("Source", "Source")}</th><th>${T("Aperçu", "Preview")}</th><th>${T("Une ligne par patient", "One row per patient")}</th></tr></thead><tbody>
      ${hors
        .map(h => {
          const tb = get(h);
          const nat = mdNat(h.t, h.c, tb.t.rows);
          return `<tr><td><input type="checkbox" data-mdx="${esc(mdK(h.t, h.c))}" ${h.garde ? "checked" : ""} aria-label="${T("Garder", "Keep")} ${esc(h.nom)}"></td><td><b>${esc(h.nom)}</b></td><td class="small">${esc(h.t)} : ${esc(h.c)}</td><td>${mdPreviewHTML(tb.t, h.c, src.cle, true)}</td><td>${tb.unique ? `<span class="muted small">—</span>` : multiSel(tb, h.c, nat)}</td></tr>`;
        })
        .join("")}</tbody></table></div>`
          : `<p class="muted">${T("Toutes les colonnes des sources sont dans le modèle.", "All source columns are in the template.")}</p>`
      }</details>
    ${
      M.journal.length
        ? `<details class="card"><summary><b>${T(`Journal des associations (${M.journal.length})`, `Association log (${M.journal.length})`)}</b></summary><table class="data"><thead><tr><th>${T("Date", "Date")}</th><th>${T("Colonne", "Column")}</th><th>${T("Action", "Action")}</th><th>${T("Ancienne source", "Previous source")}</th><th>${T("Nouvelle source", "New source")}</th></tr></thead><tbody>${M.journal
            .slice()
            .reverse()
            .slice(0, 300)
            .map(
              j =>
                `<tr><td class="small">${esc(String(j.Date).slice(0, 16).replace("T", " "))}</td><td>${esc(j.Colonne)}</td><td>${esc(j.Action)}</td><td class="small">${esc(j.Ancienne_source)}</td><td class="small">${esc(j.Nouvelle_source)}</td></tr>`
            )
            .join("")}</tbody></table></details>`
        : ""
    }`;
  /* événements */
  $$("[data-mdsel]", host).forEach(
    b =>
      (b.onclick = () => {
        MD_UI.sel = MD_UI.sel === b.dataset.mdsel ? null : b.dataset.mdsel;
        renderModele();
        const nb = $(`[data-mdsel="${CSS.escape(b.dataset.mdsel)}"]`);
        if (nb) nb.focus({ preventScroll: true });
      })
  );
  $$("[data-mdpick]", host).forEach(b => (b.onclick = () => mdPick(b.dataset.mdpick)));
  $$("[data-mdagg]", host).forEach(
    s =>
      (s.onchange = () => {
        const [t, c] = mdSplit(s.dataset.mdagg);
        const old = M.agg[s.dataset.mdagg];
        M.agg[s.dataset.mdagg] = s.value;
        mdLog(T("règle d'agrégation", "aggregation rule"), `${t} : ${c}`, old ? R[old] : T("par défaut", "default"), R[s.value]);
        renderModele();
      })
  );
  $$("[data-mdord]", host).forEach(
    s =>
      (s.onchange = () => {
        M.ord[s.dataset.mdord] = s.value;
        mdLog(T("ordre des lignes", "row order"), s.dataset.mdord, "", s.value || T("ordre du fichier", "file order"));
        renderModele();
      })
  );
  $$("[data-mdx]", host).forEach(
    c =>
      (c.onchange = () => {
        if (c.checked) delete M.exclu[c.dataset.mdx];
        else M.exclu[c.dataset.mdx] = true;
        const [t, cc] = mdSplit(c.dataset.mdx);
        mdLog(
          c.checked
            ? T("colonne hors modèle gardée", "non-template column kept")
            : T("colonne hors modèle écartée", "non-template column dropped"),
          `${t} : ${cc}`
        );
        MD_UI.hors = true;
        renderModele();
      })
  );
  $$("[data-mdcc]", host).forEach(
    b =>
      (b.onclick = () => {
        const i = b.dataset.mdcc.lastIndexOf(":");
        const col = b.dataset.mdcc.slice(0, i);
        mdConcDialog(col, concOf(col)[+b.dataset.mdcc.slice(i + 1)]);
      })
  );
  const hd = $("#md-hd", host);
  if (hd)
    hd.ontoggle = () => {
      MD_UI.hors = hd.open;
    };
  $("#md-cpl", host).onchange = e => {
    M.completer = e.target.checked;
    mdLog(T("complétion par les sources suivantes : ", "completion by next sources: ") + (M.completer ? T("oui", "yes") : T("non", "no")));
    renderModele();
  };
  $("#md-go", host).onclick = () => mdCreate();
  $("#md-csv", host).onclick = () => mdExport();
  $("#md-rep", host).onclick = () => {
    const B = mdBuild();
    if (!B) return;
    download(`rapport_correspondance_${slug(M.nom)}.csv`, csvOf(B.report, MD_REPCOLS), "text/csv;charset=utf-8");
  };
  $("#md-tpl", host).onclick = () => download(`modele_vide_${slug(M.nom)}.csv`, mdTemplateCSV(), "text/csv;charset=utf-8");
  $("#md-tf", host).onchange = e => {
    if (e.target.files[0]) mdLoadTemplateInView(e.target.files[0]);
  };
  const mc = $("#md-corr", host);
  if (mc)
    mc.onchange = async e => {
      const f = e.target.files[0];
      e.target.value = "";
      if (f) {
        await mdCorrImport(f);
        renderModele();
      }
    };
  const fb = $("#md-fab", host);
  if (fb) fb.onclick = () => mdFabricate();
  labelize(host);
}
const MD_REPCOLS = [
  "Colonne",
  "Statut",
  "Source_principale",
  "Sources_complementaires",
  "Regle_agregation",
  "Renseignees",
  "Completees",
  "N",
  "Concordance",
  "Remarque"
];
function mdConcDialog(col, c) {
  if (!c) return;
  const st = c.st;
  modal(
    T(`Concordance pour « ${col} »`, `Agreement for "${col}"`),
    `<p>${esc(c.a.t)} : <b>${esc(c.a.c)}</b> ${T("comparée à", "compared with")} ${esc(c.b.t)} : <b>${esc(c.b.c)}</b> ${T("sur les mêmes patients", "on the same patients")}${c.type === "continue" ? T(` (tolérance ± ${fmtN(c.tol, 2)})`, ` (tolerance ± ${fmtN(c.tol, 2)})`) : c.type === "datetime_h" ? T(" (tolérance ± 24 h)", " (tolerance ± 24 h)") : ""}.</p>
    <div class="kpis"><div class="k"><b><span class="pill ${VERD[st.verdict] || "muted"}" title="${esc(verdTip(st))}">${esc(st.verdict)}</span></b><span>${T("verdict", "verdict")}</span></div><div class="k"><b>${st.n}</b><span>${T("paires comparables", "comparable pairs")}</span></div><div class="k"><b>${isFinite(st.within) ? fmtN(st.within, 1) + " %" : "—"}</b><span>${T("accord dans la tolérance", "agreement within tolerance")}</span></div><div class="k"><b>${isFinite(st.agreeIdx) ? fmtN(st.agreeIdx, 3) : "—"}</b><span>${c.type === "continue" ? T("CCC de Lin", "Lin's CCC") : c.type === "datetime_h" ? "—" : T("kappa de Cohen", "Cohen's kappa")}</span></div><div class="k"><b>${st.onlyS}</b><span>${T("cellules vides complétées possibles", "gaps the 2nd source can fill")}</span></div></div>
    ${c.nDif ? `<h4>${T(`Désaccords (${c.nDif})`, `Disagreements (${c.nDif})`)}</h4><div class="scroll" style="max-height:300px"><table class="data"><thead><tr><th>${T("Patient", "Patient")}</th><th>${esc(c.a.t)}</th><th>${esc(c.b.t)}</th></tr></thead><tbody>${c.dif.map(p => `<tr><td>${esc(p.k)}</td><td>${esc(p.r)}</td><td>${esc(p.s)}</td></tr>`).join("")}</tbody></table></div><p class="small muted">${T("La base unique garde la valeur de la première source ; corrigez au besoin dans l'Explorateur (corrections journalisées).", "The single base keeps the first source's value.")}</p>` : `<p>${T("Aucun désaccord.", "No disagreement.")}</p>`}`,
    [{ label: T("Fermer", "Close"), value: null }],
    { wide: true }
  );
}
function mdExport() {
  const M = mdState();
  if (!M || !M.built || !P.tables[M.nom]) return;
  const t = P.tables[M.nom];
  modal(
    T("Exporter la base unique", "Export the single base"),
    `<label class="chk"><input type="radio" name="mdx" value="all" checked> ${T(`Toutes les colonnes (${t.cols.length} : modèle puis hors modèle)`, `All columns (${t.cols.length})`)}</label><label class="chk"><input type="radio" name="mdx" value="tpl"> ${T(`Colonnes du modèle seulement (${M.cols.length}), dans l'ordre du modèle`, `Template columns only (${M.cols.length})`)}</label>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      { label: T("Exporter (CSV)", "Export (CSV)"), primary: true, value: ov => ($("input[name=mdx]:checked", ov) || {}).value }
    ]
  ).then(v => {
    if (!v) return;
    const cols = v === "tpl" ? M.cols.filter(c => t.cols.includes(c)) : t.cols;
    download(`${slug(M.nom)}_${dvCur()}.csv`, csvOf(t.rows, cols, M.nom), "text/csv;charset=utf-8");
  });
}
/** Phrase Méthodes. */
function mdMethodsText() {
  const M = mdState();
  if (!M || !M.built || P.cible !== M.nom) return "";
  const R = M.report || [];
  const src = mdSrc();
  const nS = mdTables(src).length;
  const multi = R.filter(r => r.Regle_agregation).length;
  const cc = R.filter(r => r.Concordance).length;
  const tcur = P.tables[P.cible];
  const vide = tcur
    ? M.cols.filter(c => tcur.cols.includes(c) && tcur.rows.every(r => isMissing(r[c]))).length
    : 0; /* recalculé sur l'état actuel de la base */
  return T(
    `La base d'analyse a été constituée en réunissant ${nS} fichier(s) source(s), appariés sur un identifiant commun, en une base unique d'une ligne par patient au format d'un modèle de ${M.cols.length} variables${multi ? ` ; ${multi} variable(s) issue(s) de sources à plusieurs lignes par patient ont été résumées par une règle d'agrégation documentée au dictionnaire` : ""}${cc ? ` ; ${cc} variable(s) présente(s) dans plusieurs sources ont fait l'objet d'un contrôle de concordance (accord dans une tolérance, coefficient de Lin ou kappa de Cohen)` : ""}${vide ? ` ; ${vide} variable(s) du modèle sans source sont restées vides` : ""}.`,
    `The analysis base was built by combining ${nS} source file(s), matched on a common identifier, into a single base with one row per patient following a ${M.cols.length}-variable template${multi ? `; ${multi} variable(s) from sources with several rows per patient were summarised by a documented aggregation rule` : ""}${cc ? `; ${cc} variable(s) present in several sources were checked for agreement` : ""}.`
  );
}
/** Dossier du projet et classeur. */
async function mdFolderSave() {
  const M = mdState();
  if (!M || !PF.h || !PF.ok || !P.fiche || PF.id !== P.fiche.id) return false;
  await pfWrite("fusion_modele/modele_vide.csv", new Blob([mdTemplateCSV()], { type: "text/csv" }));
  if (M.report) await pfWrite("fusion_modele/rapport_correspondance.csv", new Blob([csvOf(M.report, MD_REPCOLS)], { type: "text/csv" }));
  await pfWrite(
    "fusion_modele/journal_associations.csv",
    new Blob([csvOf(M.journal, ["Date", "Colonne", "Action", "Ancienne_source", "Nouvelle_source"])], { type: "text/csv" })
  );
  return true;
}
function mdSheets(add) {
  const M = mdState();
  if (!M) return;
  if (M.report) add("Correspondance_modele", sheetFromRows(M.report, MD_REPCOLS));
  if (M.journal.length)
    add("Journal_associations", sheetFromRows(M.journal, ["Date", "Colonne", "Action", "Ancienne_source", "Nouvelle_source"]));
}
