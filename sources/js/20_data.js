// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Modèle de projet générique : tables, dictionnaire, listes,
   correspondances, journal des modifications, export / état.
   Format attendu (facultatif sauf les tables) :
     _PROJET (Cle/Valeur : Nom, Table_cible, Cle, Tables_sources, Tables_detail, Langue)
     Dictionnaire (colonnes standard DICO_COLS), Listes, Concordance_def, Concordance_paires,
     Protocole (Section/Texte), Meta (Cle/Valeur), Flux, _ETAT_APP (état JSON de l'application).
   ===================================================================== */
const DICO_COLS = [
  "Feuille",
  "Variable",
  "Libelle_FR",
  "Libelle_EN",
  "Description",
  "Type",
  "Nature",
  "Unite",
  "Valeurs_autorisees",
  "Min_plausible",
  "Max_plausible",
  "Source",
  "Regle_derivation",
  "Statut",
  "Lieu_recueil_suggere",
  "Objectif_protocole",
  "Motifs_reconnaissance",
  "Commentaire"
];
const SPECIAL = new Set([
  "_IMPUTATIONS",
  "_PROJET",
  "Dictionnaire",
  "Listes",
  "Concordance_def",
  "Concordance_paires",
  "Protocole",
  "Meta",
  "_ETAT_APP",
  "Validation_fusion",
  "Journal_modifications",
  "Correspondances",
  "Journal_statut_vital",
  "Plan_analyse",
  "Correspondance_modele",
  "Journal_associations",
  "Journal_OCR"
]);
/* « nominale » est la clé interne historique (classeurs, tests) ; elle s'affiche et s'exporte « catégorielle » depuis le 05/12/2026. */
const MESURES = i18nLazy(() => ({
  continue: T("Continue", "Continuous"),
  ordinale: T("Ordinale", "Ordinal"),
  nominale: T("Catégorielle", "Categorical"),
  binaire: T("Binaire", "Binary"),
  date: T("Date", "Date"),
  id: T("Identifiant", "Identifier"),
  texte: T("Texte libre", "Free text"),
  duree: T("Durée / délai", "Duration / delay"),
  comptage: T("Comptage", "Count"),
  pourcentage: T("Pourcentage", "Percentage"),
  heure: T("Heure", "Time of day"),
  multiple: T("Réponses multiples", "Multiple responses")
}));
/** Types ajoutés le 05/12/2026 : leur comportement dans les calculs est celui du type de base (une durée, un comptage, un pourcentage
 *  s'analysent comme des variables continues ; une heure et des réponses multiples ne sont pas analysées directement).
 *  nature() renvoie le type de base (calculs) ; natureFine() le type détaillé (affichage, suggestions, contrôles). */
const NAT_BASE = { duree: "continue", comptage: "continue", pourcentage: "continue", heure: "texte", multiple: "texte" };

const P = {
  name: "",
  cible: "",
  cle: "",
  tables: {},
  order: [],
  dico: [],
  listes: {},
  conc: { defs: [], pairs: {} },
  mappings: [],
  validations: {},
  log: [],
  items: [],
  definitif: [],
  protocole: [],
  meta: [],
  textes: { methodes: "", resultats: "", methodesAuto: true, resultatsAuto: true },
  ecartees: {},
  loaded: false,
  fiche: null
};

/* ---------- Lecture des fichiers ---------- */
/** Date ISO depuis un numéro de série Excel (jour, ou jour + heure, ou heure seule). */
function serialISO(v) {
  const ms = Math.round((v - 25569) * 86400000);
  const d = new Date(ms);
  const p2 = x => String(x).padStart(2, "0");
  const hm = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  if (v >= 0 && v < 1) return hm;
  const day = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  return Math.abs(v - Math.round(v)) > 1 / 86400 ? `${day} ${hm}` : day;
}
/** Lignes d'une feuille + en-têtes conservés (rows.__cols), y compris pour une feuille sans données (modèle de recueil vide).
 *  En-têtes nettoyés (espaces), vides nommés Colonne_N, doublons suffixés (_2, _3…) ; cellules date Excel converties en ISO ;
 *  textes rognés ; lignes entièrement vides ignorées. */
function sheetRows(ws) {
  const mk = (rows, cols, renamed) => {
    Object.defineProperty(rows, "__cols", { value: cols, enumerable: false });
    Object.defineProperty(rows, "__renamed", { value: renamed || [], enumerable: false });
    return rows;
  };
  if (!ws || !ws["!ref"]) return mk([], []);
  const fixDate = c => {
    if (!c) return;
    if (c.t === "n" && c.z && XLSX.SSF.is_date(c.z)) {
      c.v = serialISO(c.v);
      c.t = "s";
      delete c.w;
      c.z = "General";
    } /* SheetJS 0.20 : un format de date restant ferait relire le texte comme date (→ null) */
    else if (c.t === "d" && c.v instanceof Date) {
      c.v = isoDate(c.v);
      c.t = "s";
      delete c.w;
      c.z = "General";
    }
  };
  if (Array.isArray(ws["!data"])) {
    for (const row of ws["!data"]) if (row) for (const c of row) fixDate(c);
  } /* feuille lue en mode dense */
  else
    for (const k in ws) {
      if (k[0] !== "!") fixDate(ws[k]);
    }
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true, blankrows: false });
  const head0 = (aoa[0] || []).map(h => (h === null || h === undefined ? "" : String(h).replace(/\s+/g, " ").trim()));
  let width = head0.length;
  for (let i = 1; i < aoa.length; i++) if (aoa[i].length > width) width = aoa[i].length;
  const cols = [],
    seen = new Set(),
    renamed = [];
  for (let j = 0; j < width; j++) {
    let h = head0[j] || "";
    let hasData = false;
    for (let i = 1; i < aoa.length && !hasData; i++) {
      const v = aoa[i][j];
      if (v !== null && v !== undefined && String(v).trim() !== "") hasData = true;
    }
    if (!h && !hasData) {
      cols.push(null);
      continue;
    }
    if (!h) {
      h = "Colonne_" + (j + 1);
      renamed.push(T(`colonne ${j + 1} sans en-tête → ${h}`, `column ${j + 1} without header → ${h}`));
    }
    let k = h,
      i = 2;
    while (seen.has(k)) k = h + "_" + i++;
    if (k !== h) renamed.push(T(`en-tête « ${h} » en double → ${k}`, `duplicate header "${h}" → ${k}`));
    seen.add(k);
    cols.push(k);
  }
  const rows = [];
  const pool = cols.map(() => new Map());
  for (let i = 1; i < aoa.length; i++) {
    const r = aoa[i];
    const o = {};
    let any = false;
    for (let j = 0; j < cols.length; j++) {
      const c = cols[j];
      if (c === null) continue;
      let v = r[j];
      if (v === undefined) v = null;
      if (typeof v === "string") {
        v = v.trim();
        if (v === "") v = null;
        else v = internVal(pool[j], v);
      }
      if (v !== null) any = true;
      o[c] = v;
    }
    if (any) rows.push(o);
    aoa[i] = null;
  }
  return mk(
    rows,
    cols.filter(c => c !== null),
    renamed
  );
}
/** Décodage d'un fichier texte : BOM UTF-8/UTF-16, UTF-8 strict, sinon Windows-1252 (export CSV d'Excel français). */
function decodeText(buf) {
  const b = new Uint8Array(buf);
  if (b.length >= 2 && b[0] === 0x50 && b[1] === 0x4b)
    throw new Error(
      T(
        "ce fichier n'est pas un texte CSV (classeur Excel, document Word ou archive ZIP renommé ?)",
        "not a CSV text file (renamed Excel/Word/ZIP file?)"
      )
    );
  if (b[0] === 0xff && b[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(b.subarray(2)), enc: "UTF-16" };
  if (b[0] === 0xfe && b[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(b.subarray(2)), enc: "UTF-16" };
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { text: new TextDecoder("utf-8").decode(b.subarray(3)), enc: "UTF-8" };
  let z0 = 0,
    z1 = 0;
  const m = Math.min(b.length, 2000);
  for (let i = 0; i < m; i++) if (!b[i]) i % 2 ? z1++ : z0++;
  if (m > 20 && z1 > m / 6 && z0 < m / 50) return { text: new TextDecoder("utf-16le").decode(b), enc: "UTF-16" };
  if (m > 20 && z0 > m / 6 && z1 < m / 50) return { text: new TextDecoder("utf-16be").decode(b), enc: "UTF-16" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(b), enc: "UTF-8" };
  } catch (e) {
    return { text: new TextDecoder("windows-1252").decode(b), enc: "Windows-1252" };
  }
}
/** Séparateur : celui qui donne le même nombre de champs (hors guillemets) sur les 40 premières lignes, en-tête compris. */
function detectSep(text) {
  const lines = [];
  let cur = "",
    q = false;
  for (let i = 0; i < text.length && lines.length < 40; i++) {
    const ch = text[i];
    if (ch === '"') q = !q;
    if (!q && (ch === "\n" || ch === "\r")) {
      if (cur.trim()) lines.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim() && lines.length < 40) lines.push(cur);
  if (!lines.length) return ",";
  const count = (l, s) => {
    let n = 0,
      qq = false;
    for (const ch of l) {
      if (ch === '"') qq = !qq;
      else if (!qq && ch === s) n++;
    }
    return n;
  };
  let best = ",",
    bs = -1;
  for (const [s, pri] of [
    [";", 4],
    ["\t", 3],
    [",", 2],
    ["|", 1]
  ]) {
    const cs = lines.map(l => count(l, s));
    const freq = new Map();
    cs.forEach(c => {
      if (c > 0) freq.set(c, (freq.get(c) || 0) + 1);
    });
    if (!freq.size) continue;
    const [mode, nm] = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const score = (nm / lines.length) * 100 + (cs[0] === mode ? 10 : 0) + pri / 10;
    if (score > bs) {
      bs = score;
      best = s;
    }
  }
  return best;
}
async function readWorkbookFile(file) {
  const buf = await file.arrayBuffer();
  const name = file.name;
  const info = {};
  if (/\.z?sav$/i.test(name)) return { [name.replace(/\.[^.]+$/, "")]: await FMT.readSav(buf) };
  if (/\.dta$/i.test(name)) return { [name.replace(/\.[^.]+$/, "")]: FMT.readDta(buf) };
  if (/\.json$/i.test(name)) {
    /* JSON : tableau d'objets (une table) ou objet { table: [ … ] } (plusieurs tables) */
    let j;
    try {
      j = JSON.parse(decodeText(buf).text);
    } catch (e) {
      throw new Error(T(`« ${name} » : JSON illisible (${e.message})`, `"${name}": unreadable JSON`));
    }
    const mkRows = a => {
      const rows = (Array.isArray(a) ? a : [])
        .filter(x => x && typeof x === "object" && !Array.isArray(x))
        .map(x =>
          Object.fromEntries(
            Object.entries(x).map(([k, v]) => [k, v === undefined ? null : typeof v === "object" && v !== null ? JSON.stringify(v) : v])
          )
        );
      const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
      rows.forEach(r =>
        cols.forEach(c => {
          if (!(c in r)) r[c] = null;
        })
      );
      Object.defineProperty(rows, "__cols", { value: cols, enumerable: false });
      Object.defineProperty(rows, "__renamed", { value: [], enumerable: false });
      return rows;
    };
    if (Array.isArray(j)) return { [name.replace(/\.[^.]+$/, "")]: mkRows(j) };
    const out = {};
    for (const [k, v] of Object.entries(j || {})) if (Array.isArray(v)) out[k] = mkRows(v);
    return out;
  }
  if (/\.(csv|tsv|txt)$/i.test(name)) {
    const { text, enc } = decodeText(buf);
    const sep = detectSep(text);
    info.enc = enc;
    info.sep = sep;
    const rows = csvRows(
      text,
      sep
    ); /* lecteur CSV propre : SheetJS échouait au-delà d'environ 10 millions de cellules (audit P-01, 11/12/2026) */
    Object.defineProperty(rows, "__info", { value: info, enumerable: false });
    return { [name.replace(/\.[^.]+$/, "")]: rows };
  }
  let wb;
  try {
    wb = XLSX.read(buf, { type: "array", cellDates: false, cellNF: true, dense: true });
  } catch (e) {
    throw new Error(readErrText(e, name, buf.byteLength, true));
  }
  const out = {};
  for (const sn of wb.SheetNames) {
    try {
      out[sn] = sheetRows(wb.Sheets[sn]);
    } catch (e) {
      throw new Error(readErrText(e, name, buf.byteLength, true));
    }
  }
  return out;
}
/** Message clair quand la lecture échoue faute de mémoire ou de taille (au lieu d'une erreur technique du navigateur). */
function readErrText(e, name, bytes, xlsx) {
  const m = String((e && e.message) || e);
  const big = e instanceof RangeError || /memory|allocation|too many|Invalid array length|Invalid string length/i.test(m);
  if (!big) return T(`« ${name} » illisible : ${m}`, `"${name}" unreadable: ${m}`);
  return T(
    `« ${name} » (${fmtN(bytes / 1e6, 0)} Mo) est trop volumineux pour la mémoire du navigateur${xlsx ? ". Enregistrez-le au format CSV, plus compact à lire, ou" : " :"} réduisez-le (colonnes ou lignes inutiles), fermez les autres onglets et réessayez. DatAR est testé jusqu'à 500 000 lignes × 25 colonnes en CSV.`,
    `"${name}" (${fmtN(bytes / 1e6, 0)} MB) is too large for the browser's memory${xlsx ? ": save it as CSV or" : ":"} reduce it, close other tabs and retry.`
  );
}
/** Partage des valeurs répétées d'une colonne (audit P-02) : une seule chaîne en mémoire pour toutes les cellules identiques
 *  (modalités, valeurs arrondies, dates). Au-delà de 50 000 valeurs distinctes (identifiants, mesures fines), la colonne n'est plus mise en commun. */
function internVal(m, v) {
  if (typeof v !== "string" || m.off) return v;
  const x = m.get(v);
  if (x !== undefined) return x;
  if (m.size >= 50000) {
    m.off = true;
    m.clear();
    return v;
  }
  m.set(v, v);
  return v;
}
/** Lecture d'un CSV (RFC 4180 : guillemets, guillemets doublés, retours à la ligne dans un champ, CRLF) en lignes nommées,
 *  avec les mêmes règles que sheetRows : en-têtes nettoyés, vides nommés Colonne_N s'ils ont des données, doublons suffixés,
 *  textes rognés, cellules vides = null, lignes entièrement vides ignorées. Aucune valeur n'est convertie ici. */
function csvRows(text, sep) {
  const S = sep || ",",
    L = text.length;
  let i = 0;
  const rec = () => {
    const out = [];
    let f = "",
      q = false,
      any = false;
    while (i < L) {
      const ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            f += '"';
            i += 2;
            continue;
          }
          q = false;
          i++;
          continue;
        }
        f += ch;
        i++;
        continue;
      }
      if (ch === '"' && f === "") {
        q = true;
        any = true;
        i++;
        continue;
      }
      if (ch === S) {
        out.push(f);
        f = "";
        any = true;
        i++;
        continue;
      }
      if (ch === "\r" || ch === "\n") {
        i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
        out.push(f);
        return out;
      }
      f += ch;
      any = true;
      i++;
    }
    if (any || f !== "" || out.length) {
      out.push(f);
      return out;
    }
    return null;
  };
  let head = null;
  while (i < L && !head) {
    const r = rec();
    if (r && r.some(x => x.trim() !== "")) head = r;
  }
  head = head || [];
  const raw = [];
  let width = head.length;
  for (let r = rec(); r; r = i < L || r ? rec() : null) {
    if (r.length > width) width = r.length;
    let any = false;
    for (let j = 0; j < r.length; j++) {
      const v = r[j].trim();
      r[j] = v === "" ? null : v;
      if (r[j] !== null) any = true;
    }
    if (any) raw.push(r);
    if (i >= L) break;
  }
  const head0 = head.map(h => String(h).replace(/\s+/g, " ").trim());
  const cols = [],
    seen = new Set(),
    renamed = [];
  for (let j = 0; j < width; j++) {
    let h = head0[j] || "";
    if (!h) {
      let has = false;
      for (let k = 0; k < raw.length && !has; k++) if (raw[k][j] != null) has = true;
      if (!has) {
        cols.push(null);
        continue;
      }
      h = "Colonne_" + (j + 1);
      renamed.push(T(`colonne ${j + 1} sans en-tête → ${h}`, `column ${j + 1} without header → ${h}`));
    }
    let k = h,
      n = 2;
    while (seen.has(k)) k = h + "_" + n++;
    if (k !== h) renamed.push(T(`en-tête « ${h} » en double → ${k}`, `duplicate header "${h}" → ${k}`));
    seen.add(k);
    cols.push(k);
  }
  const rows = new Array(raw.length);
  const pool = cols.map(() => new Map());
  for (let k = 0; k < raw.length; k++) {
    const r = raw[k];
    const o = {};
    for (let j = 0; j < cols.length; j++) {
      const c = cols[j];
      if (c === null) continue;
      const v = r[j];
      o[c] = v === undefined ? null : internVal(pool[j], v);
    }
    rows[k] = o;
    raw[k] = null;
  }
  Object.defineProperty(rows, "__cols", { value: cols.filter(c => c !== null), enumerable: false });
  Object.defineProperty(rows, "__renamed", { value: renamed, enumerable: false });
  return rows;
}
/** Nom de feuille Excel sûr et unique (31 caractères, sans : \ / ? * [ ]). */
function safeSheetName(name, used) {
  let b =
    String(name)
      .replace(/[:\\\/?*\[\]]/g, "_")
      .replace(/^'+|'+$/g, "")
      .trim() || "Feuille";
  b = b.slice(0, 31);
  let k = b,
    i = 2;
  while (used.has(k.toLowerCase())) {
    const suf = "~" + i++;
    k = b.slice(0, 31 - suf.length) + suf;
  }
  used.add(k.toLowerCase());
  return k;
}
/** Correspondance table → nom de feuille du classeur complet (déterministe : réutilisée par le code R/Python). */
function sheetMap() {
  const used = new Set([
    "journal_ocr",
    "correspondance_modele",
    "journal_associations",
    "plan_analyse",
    "dictionnaire",
    "listes",
    "validation_fusion",
    "journal_modifications",
    "concordance_def",
    "concordance_paires",
    "protocole",
    "meta",
    "_projet",
    "_etat_app",
    "journal_statut_vital"
  ]);
  const m = {};
  for (const n of [P.cible, ...P.order.filter(n => n !== P.cible)]) if (n) m[n] = safeSheetName(n, used);
  return m;
}
function kv(rows) {
  const o = {};
  (rows || []).forEach(r => {
    const k = r.Cle ?? r.cle ?? r.Key ?? Object.values(r)[0];
    const v = r.Valeur ?? r.valeur ?? r.Value ?? Object.values(r)[1];
    if (k != null) o[String(k)] = v;
  });
  return o;
}

/** Charge un ou plusieurs fichiers. replace = nouveau projet ; sinon ajout de tables sources. */
async function loadFiles(files, replace, opts = {}) {
  const sheets = {};
  const multi = files.length > 1;
  let fi = 0;
  for (const f of files) {
    await progTick(
      (0.6 * fi) / files.length,
      T(
        `Lecture de « ${f.name} »${files.length > 1 ? ` (${fi + 1}/${files.length})` : ""}${f.size > 5e6 ? ` — ${fmtN(f.size / 1e6, 0)} Mo` : ""}`,
        `Reading "${f.name}"`
      )
    );
    fi++;
    const base = f.name.replace(/\.[^.]+$/, "");
    const sh = await readWorkbookFile(f);
    const names = Object.keys(sh);
    const data = names.filter(n => !isStateSheet(n));
    for (const sn of names) {
      let nm = sn;
      if (multi && !isStateSheet(sn)) nm = data.length === 1 ? base : base + "_" + sn;
      let k = nm,
        i = 2;
      while (sheets[k]) k = nm + "_" + i++;
      sheets[k] = sh[sn];
    }
  }
  const rcNotes = [];
  for (const [dn, drows] of Object.entries(sheets)) {
    if (!FMT.isRedcapDico(drows)) continue;
    const idv = String(drows[0]?.[(drows.__cols || []).find(c => /Variable \/ Field Name/i.test(c))] ?? "").trim();
    const targets = Object.keys(sheets).filter(
      n => n !== dn && !SPECIAL.has(n) && (sheets[n].__cols || []).includes(idv) && !FMT.isRedcapDico(sheets[n])
    );
    if (!targets.length) continue;
    delete sheets[dn];
    for (const tn of targets) {
      const r = FMT.redcap(drows, sheets[tn], tn);
      delete sheets[tn];
      Object.assign(sheets, r.tables);
      rcNotes.push(...r.notes);
    }
  }
  if (replace) {
    const keepF = P.fiche;
    resetProject();
    P.fiche = keepF;
  }
  P._lastFiles = [...(P._lastFiles || []).filter(() => !replace), ...files.map(f => f.name)];
  P._srcFiles = [
    ...(P._srcFiles || []).filter(() => !replace),
    ...files
  ]; /* la fiche du projet enregistré est gardée ; celle du classeur relu la remplace s'il en contient une */
  const proj = kv(sheets._PROJET);
  if (proj.Correspondance_feuilles) {
    try {
      const m = JSON.parse(proj.Correspondance_feuilles);
      const back = {};
      for (const [t, sh] of Object.entries(m)) if (sheets[sh] && t !== sh) back[sh] = t;
      for (const [sh, t] of Object.entries(back)) {
        sheets[t] = sheets[sh];
        delete sheets[sh];
      }
    } catch (e) {
      /* ancien format : noms de feuilles = noms de tables */
    }
  }
  const notes = [];
  for (const [sn, rows] of Object.entries(sheets)) {
    if (isStateSheet(sn)) continue;
    const inf = rows.__info;
    if (inf && inf.enc === "Windows-1252") notes.push(T(`« ${sn} » : encodage Windows-1252 détecté`, `"${sn}": Windows-1252 encoding`));
    if (inf && inf.enc === "UTF-16") notes.push(T(`« ${sn} » : encodage UTF-16`, `"${sn}": UTF-16`));
    if (inf && inf.sep)
      notes.push(
        T(
          `« ${sn} » : séparateur « ${inf.sep === "\t" ? "tabulation" : inf.sep} »`,
          `"${sn}": separator "${inf.sep === "\t" ? "tab" : inf.sep}"`
        )
      );
    (rows.__renamed || []).forEach(x => notes.push(`« ${sn} » : ${x}`));
  }
  notes.push(...rcNotes);
  for (const [sn, rows] of Object.entries(sheets))
    if (rows.__dico)
      notes.push(
        T(`« ${sn} » : étiquettes de variables et de valeurs reprises au dictionnaire`, `"${sn}": variable and value labels imported`)
      );
  P._importNotes = notes;
  const isPack = Object.keys(sheets).some(n => n === "_PROJET" || /^_ETAT_APP/.test(n) || DV_SHEET.test(n));
  const ALWAYS = new Set(["_PROJET", "Dictionnaire", "Listes"]);
  const nSh = Object.keys(sheets).length;
  let si = 0;
  for (const [sn, rows] of Object.entries(sheets)) {
    si++;
    if (ALWAYS.has(sn) || /^_ETAT_APP/.test(sn) || DV_SHEET.test(sn) || (isPack && SPECIAL.has(sn))) continue;
    if (!rows.length && !replace) continue;
    await progTick(
      0.6 + (0.35 * (si - 1)) / nSh,
      T(`Table « ${sn} » : ${fmtN(rows.length, 0)} lignes — types des variables et dictionnaire`, `Table "${sn}": variable types`)
    );
    const tn = addTable(sn, rows);
    if (rows.__dico) mergeDico(rows.__dico.map(d => ({ ...d, Feuille: tn })));
  }
  if (sheets.Dictionnaire) {
    if (isPack || dicoIsNative(sheets.Dictionnaire)) mergeDico(sheets.Dictionnaire);
    else {
      const rep = dicoImport(sheets.Dictionnaire, null, { source: T("feuille Dictionnaire", "Dictionary sheet") });
      P._importNotes.push(
        T(
          `Dictionnaire importé : ${rep.matched} variable(s) documentée(s)${rep.orphans.length ? ` ; ${rep.orphans.length} entrée(s) sans colonne correspondante, non créées (${rep.orphans.slice(0, 5).join(", ")}${rep.orphans.length > 5 ? "…" : ""})` : ""}${rep.ignored.length ? ` ; colonnes ignorées : ${rep.ignored.join(", ")}` : ""}.`,
          `Dictionary imported: ${rep.matched} variable(s); ${rep.orphans.length} orphan entr(ies) not created.`
        )
      );
    }
  }
  if (sheets.Listes) {
    const L = sheets.Listes;
    const cols = L.length ? Object.keys(L[0]) : [];
    cols.forEach(c => {
      P.listes[c] = L.map(r => r[c])
        .filter(v => !isMissing(v))
        .map(String);
    });
  }
  if (isPack && sheets.Concordance_def) P.conc.defs = sheets.Concordance_def.map(d => ({ ...d, origine: "paquet" }));
  if (isPack && sheets.Concordance_paires) {
    P.conc.pairs = {};
    for (const r of sheets.Concordance_paires) (P.conc.pairs[r.ID] = P.conc.pairs[r.ID] || []).push(r);
  }
  if (isPack && sheets.Journal_modifications && replace) P.log = sheets.Journal_modifications.map(r => ({ ...r }));
  if (isPack && sheets.Protocole) P.protocole = sheets.Protocole;
  if (isPack && sheets.Meta) P.meta = sheets.Meta;
  if (proj.Nom) P.name = proj.Nom;
  if (proj.Langue) SET.lang = isLang(proj.Langue) ? proj.Langue : "fr";
  if (proj.Table_cible && P.tables[proj.Table_cible]) P.cible = proj.Table_cible;
  if (proj.Cle) P.cle = proj.Cle;
  const roles = (s, r) =>
    String(s || "")
      .split(/[;,]/)
      .map(x => x.trim())
      .filter(Boolean)
      .forEach(t => {
        if (P.tables[t]) P.tables[t].role = r;
      });
  roles(proj.Tables_sources, "source");
  roles(proj.Tables_detail, "detail");
  const etat = Object.keys(sheets)
    .filter(s => /^_ETAT_APP/.test(s))
    .sort();
  if (etat.length) restoreState(etat.map(s => sheets[s].map(r => r.json ?? Object.values(r)[0]).join("")).join(""));
  if (P._miMeta && sheets[MI_SHEET] && typeof miFromSheet === "function") {
    try {
      miFromSheet(sheets[MI_SHEET], P._miMeta);
    } catch (e) {
      console.warn("imputations", e);
    }
  }
  delete P._miMeta;
  dvReadSheets(sheets);
  if (isPack) P._srcFiles = (P._srcFiles || []).filter(f => !files.includes(f));
  if (opts.noTarget) return;
  if (!P.cible || !P.tables[P.cible]) await chooseTarget();
  finalizeProject();
}
function resetProject() {
  Object.assign(P, {
    name: "",
    cible: "",
    cle: "",
    tables: {},
    order: [],
    dico: [],
    listes: {},
    conc: { defs: [], pairs: {} },
    mappings: [],
    validations: {},
    log: [],
    items: [],
    definitif: [],
    protocole: [],
    meta: [],
    textes: { methodes: "", resultats: "", methodesAuto: true, resultatsAuto: true },
    ecartees: {},
    loaded: false,
    recodes: [],
    reshapes: [],
    aggs: [],
    fusionReport: null,
    modele: null,
    ocr: null,
    coh: null,
    subpops: [],
    dicoImport: null,
    deleted: [],
    imputations: null,
    mode: "",
    _importNotes: [],
    _savedSig: null,
    frozen: {},
    fiche: null,
    itemSeq: 0,
    retires: [],
    gels: [],
    resLog: [],
    calcs: [],
    anon: null,
    dv: null,
    exports: [],
    explos: [],
    insee: null,
    checklist: null,
    _lastFiles: [],
    _srcFiles: []
  });
  RESET_HOOKS.forEach(f => {
    try {
      f();
    } catch (e) {
      console.error(e);
    }
  });
}
/** Fonctions de remise à zéro des vues (enregistrées par chaque module). */
const RESET_HOOKS = [];
RESET_HOOKS.push(() => {
  SET.welch = true;
}); /* nouveau projet : Welch par défaut ; un classeur relu restaure son propre réglage (_ETAT_APP) */
/** Signature du travail (hors données brutes, tracées par le journal) : sert à prévenir avant de perdre un travail non exporté. */
function workSig() {
  try {
    return (
      stateJSON() +
      "|" +
      JSON.stringify(P.dico) +
      "|" +
      P.log.length +
      "|" +
      P.order.join(",") +
      "|" +
      P.order.map(n => P.tables[n].cols.length).join(",")
    );
  } catch (e) {
    return String(Math.random());
  }
}
function markSaved() {
  P._savedSig = workSig();
}
function isDirty() {
  return !!P.loaded && P._savedSig !== null && workSig() !== P._savedSig;
}
function addTable(name, rows) {
  let n = name;
  let i = 2;
  while (P.tables[n]) n = name + "_" + i++;
  const cols = [...(rows.__cols || [])];
  rows.forEach(r =>
    Object.keys(r).forEach(k => {
      if (!cols.includes(k)) cols.push(k);
    })
  );
  rows.forEach(r =>
    cols.forEach(c => {
      if (!(c in r)) r[c] = null;
    })
  );
  P.tables[n] = { name: n, rows, cols, role: "source", key: null };
  P.order.push(n);
  return n;
}
function addRowId(t) {
  const k = "ID_ligne";
  t.rows.forEach((r, i) => {
    r[k] = String(i + 1).padStart(String(t.rows.length).length, "0");
  });
  t.cols = [k, ...t.cols.filter(c => c !== k)];
  P.cle = k;
}
const ID_NAME_RE =
  /(^|[_\s.-])(id|ipp|iep|nip|nda|num|numero|n°|no|code|cle|clé|key|patient|sujet|inclusion|dossier|sejour|séjour)($|[_\s.-])|^id/i;
/** Noms d'identifiants, y compris en camelCase (encounterId, patientNumber, NumSejour) et les codes hospitaliers (IPP, IEP, NDA, NIP). */
const ID_CAMEL_RE = /[a-z0-9](Id|ID|Num|Number|Nr|No|Ipp|IPP|Iep|IEP|Nda|NDA|Nip|NIP)$/;
function isIdName(c) {
  return ID_NAME_RE.test(c) || ID_CAMEL_RE.test(c) || /^(IPP|IEP|NDA|NIP|Num)([A-Z_.\s-]|$)/.test(c);
}
/** Profil d'une colonne candidate identifiant : remplissage, unicité, doublons, manquants, dates ou décimaux (pénalisés). */
function keyProfile(t, c) {
  const n = t.rows.length;
  const v = [];
  let miss = 0;
  for (const r of t.rows) {
    const x = r[c];
    if (isMissing(x)) miss++;
    else v.push(String(x).trim());
  }
  const u = new Set(v).size;
  const smp = v.slice(0, 200);
  const dateLike =
    /date|time|heure|horo|chart|d[ée]but|fin\b|_dt$|^dt_/i.test(c) ||
    (smp.length > 0 && smp.filter(x => /\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}:\d{2}/.test(x)).length >= 0.8 * smp.length);
  const decimal =
    smp.length > 0 &&
    smp.filter(x => isFinite(num(x))).length >= 0.8 * smp.length &&
    smp.some(x => isFinite(num(x)) && !Number.isInteger(num(x)));
  const idName = isIdName(c) && !dateLike;
  return {
    c,
    n,
    fill: n ? v.length / n : 0,
    uniq: v.length ? u / v.length : 0,
    dup: v.length - u,
    miss,
    dateLike,
    decimal,
    idName,
    score: (idName ? 2 : 0) + (v.length ? u / v.length : 0) * (n ? v.length / n : 0) - (dateLike ? 1.5 : 0) - (decimal ? 1 : 0)
  };
}
function keyStateTxt(k) {
  const parts = [
    k.dup ? T(`${k.dup} doublon(s)`, `${k.dup} duplicate(s)`) : T("unique", "unique"),
    ...(k.miss ? [T(`${k.miss} manquant(s)`, `${k.miss} missing`)] : [])
  ];
  return parts.join(", ") + (k.idName ? "" : T(" · nom non reconnu comme identifiant", " · name not recognised as an ID"));
}
/** Colonnes candidates comme identifiant, chacune avec son état (unique, doublons, manquants) ; proposée par défaut : un nom d'identifiant presque unique, sinon une colonne unique non numérique. */
function keyGuess(t) {
  const n = t.rows.length;
  const all = n ? t.cols.map(c => keyProfile(t, c)) : [];
  const cand = all.filter(k => (k.idName ? k.uniq >= 0.5 : k.uniq >= 0.98 && k.fill >= 0.98)).sort((a, b) => b.score - a.score);
  const best =
    (
      cand.find(k => k.idName && k.uniq >= 0.95 && k.fill >= 0.95) ||
      cand.find(k => k.uniq === 1 && k.fill === 1 && !k.dateLike && !k.decimal && !t.rows.every(r => isFinite(num(r[k.c])))) ||
      cand.find(k => k.uniq === 1 && k.fill === 1 && !k.dateLike && !k.decimal) ||
      {}
    ).c || null;
  return { cand: cand.map(k => k.c), prof: cand, best };
}
async function chooseTarget() {
  const names = P.order;
  if (!names.length) return;
  const html = `<p>${T("Aucune feuille _PROJET : choisissez la table cible (le recueil à compléter) et sa clé d'identification.", "No _PROJET sheet: choose the target table and its key.")}</p>
   <label>${T("Table cible", "Target table")} <select id="ct">${names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("")}</select></label>
   <label>${T("Colonne clé", "Key column")} <select id="ck"></select></label><p class="muted small">${T("Chaque colonne candidate est présentée avec son état : une clé avec des doublons ou des manquants reste utilisable, mais ces lignes seront signalées (Standardisation et Contrôle de fusion › Cohérence).", "Each candidate is shown with its state; duplicates and missing values will be flagged.")}</p>`;
  const fillKeys = ov => {
    const t = P.tables[$("#ct", ov).value];
    const { cand, best } = keyGuess(t);
    const prof = keyGuess(t).prof;
    $("#ck", ov).innerHTML =
      prof
        .map(k => `<option value="${esc(k.c)}" ${k.c === best ? "selected" : ""}>${esc(k.c)} — ${esc(keyStateTxt(k))}</option>`)
        .join("") +
      `<option value="__new" ${best ? "" : "selected"}>${T("(créer un identifiant : ID_ligne = n° de ligne)", "(create ID_row = row number)")}</option>`;
  };
  const r = await modal(
    T("Structure du projet", "Project structure"),
    html,
    [{ label: "OK", primary: true, value: ov => [$("#ct", ov).value, $("#ck", ov).value] }],
    {
      onOpen: ov => {
        fillKeys(ov);
        $("#ct", ov).addEventListener("change", () => fillKeys(ov));
      }
    }
  );
  if (r) {
    P.cible = r[0];
    P.cle = r[1];
  } else {
    P.cible = names[0];
    P.cle = keyGuess(P.tables[names[0]]).best || "__new";
  }
  if (P.cle === "__new") addRowId(P.tables[P.cible]);
}
function finalizeProject() {
  const t = P.tables[P.cible];
  if (!t) return;
  t.role = "cible";
  if (!P.cle || !t.cols.includes(P.cle)) P.cle = t.cols[0];
  for (const tb of Object.values(P.tables)) {
    tb.key = tb.cols.includes(P.cle) ? P.cle : null;
    const ks = tb.key ? tb.rows.map(r => r[tb.key]).filter(v => !isMissing(v)) : [];
    tb.unique = tb.key ? new Set(ks).size === ks.length : false; /* identifiants manquants (orphelins) ignorés */
    if (tb.role === "source" && tb.key && !tb.unique) tb.role = "detail";
    if (!tb.key && tb.role !== "cible") tb.role = "autre";
  }
  if (!P.name) P.name = T("Projet ", "Project ") + P.cible;
  ensureDico();
  P.loaded = true;
  recalcDerived();
  dvInit();
}

/* ---------- Dictionnaire ---------- */
const dkey = (f, v) => f + "\u0001" + v;
let DIDX = new Map();
function reindexDico() {
  DIDX = new Map(P.dico.map(d => [dkey(d.Feuille, d.Variable), d]));
}
/** Fusion d'entrées au format DatAR : un champ absent ou vide ne remplace jamais une valeur existante. */
function mergeDico(rows) {
  rows.forEach(r => {
    const d = {};
    DICO_COLS.forEach(c => (d[c] = r[c] ?? null));
    if (!d.Variable) return;
    d.Feuille = d.Feuille || P.cible || "";
    const k = dkey(d.Feuille, d.Variable);
    const ex = P.dico.find(x => dkey(x.Feuille, x.Variable) === k);
    if (ex)
      DICO_COLS.forEach(c => {
        if (!isMissing(d[c]) && String(d[c]).trim() !== "") ex[c] = d[c];
      });
    else P.dico.push(d);
  });
  reindexDico();
}
/* ---------- Import d'un dictionnaire quelconque (colonnes non standard) ----------
   Appariement des en-têtes (Libellé → Libelle_FR, Codage → Valeurs_autorisees, Type → Nature…), des noms de variables
   (avec ou sans la feuille, à la casse et aux accents près, listes « a / b », plages « a…b » et « x___1..4 »),
   valeurs autorisées normalisées (« 0=non ; 1=oui », « 1 à 5 », « 0/1 », « 3 ou 4 ») ; entrées sans colonne signalées, jamais créées. */
const dNorm = s =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s.-]+/g, "_");
const DICO_SYN = [
  [/^(feuille|table|sheet|onglet|fichier)$/, "Feuille"],
  [/^(variable|variables|nom|name|colonne|column|champ|field|nom_(de_)?(la_)?variable|var|code_variable)$/, "Variable"],
  [/^(libelle|libelle_fr|label|intitule|libelle_francais|label_fr|nom_complet)$/, "Libelle_FR"],
  [/^(libelle_en|label_en|english|libelle_anglais)$/, "Libelle_EN"],
  [/^(description|definition|commentaire_variable)$/, "Description"],
  [/^(nature|mesure|type_de_mesure|measure|type_mesure)$/, "Nature"],
  [/^(type|format|type_variable)$/, "Type"],
  [/^(unite|unit|units|unites)$/, "Unite"],
  [/^(codage|code|codes|valeurs_autorisees|valeurs|modalites|levels|coding|categories|liste|valeurs_possibles)$/, "Valeurs_autorisees"],
  [/^(min_plausible|min|minimum|borne_inf|borne_basse)$/, "Min_plausible"],
  [/^(max_plausible|max|maximum|borne_sup|borne_haute)$/, "Max_plausible"]
];
const NAT_SYN = {
  continue: "continue",
  continu: "continue",
  numerique: "continue",
  nombre: "continue",
  quantitative: "continue",
  quantitatif: "continue",
  numeric: "continue",
  continuous: "continue",
  binaire: "binaire",
  oui_non: "binaire",
  binary: "binaire",
  dichotomique: "binaire",
  nominale: "nominale",
  nominal: "nominale",
  categorielle: "nominale",
  categoriel: "nominale",
  categorie: "nominale",
  categorielle_ordonnee: "ordinale",
  ordonnee: "ordinale",
  continue_: "continue",
  identification: "id",
  duree: "duree",
  delai: "duree",
  duration: "duree",
  comptage: "comptage",
  count: "comptage",
  pourcentage: "pourcentage",
  percentage: "pourcentage",
  pourcent: "pourcentage",
  heure: "heure",
  time_of_day: "heure",
  multiple: "multiple",
  reponses_multiples: "multiple",
  choix_multiple: "multiple",
  multiple_responses: "multiple",
  qualitative: "nominale",
  qualitatif: "nominale",
  liste: "nominale",
  categorical: "nominale",
  ordinale: "ordinale",
  ordinal: "ordinale",
  date: "date",
  texte: "texte",
  text: "texte",
  libre: "texte",
  id: "id",
  identifiant: "id",
  identifier: "id"
};
function dicoHeaderMap(headers) {
  const used = new Set();
  const out = {};
  headers.forEach(h => {
    const n = dNorm(h);
    let t = DICO_COLS.find(c => dNorm(c) === n) || (DICO_SYN.find(([re]) => re.test(n)) || [])[1] || null;
    if (t && used.has(t)) t = null;
    if (t) used.add(t);
    out[h] = t;
  });
  return out;
}
/** « 0=non ; 1=oui » → « 0=non;1=oui » ; « 1 à 5 » → « 1;2;3;4;5 » ; « 0/1 » → « 0;1 » ; « 3 ou 4 » → « 3;4 ». */
function normAllowed(v) {
  if (isMissing(v)) return null;
  let s = String(v).trim();
  if (!s) return null;
  const parts = s.split(/\s*[;|]\s*|\s*,\s*(?=\S+\s*=)/).filter(Boolean);
  const out = [];
  for (const p0 of parts) {
    const p = p0.trim();
    let m;
    if ((m = p.match(/^(-?\d+)\s*(?:à|a|-|–|to)\s*(-?\d+)$/i)) && +m[2] > +m[1] && +m[2] - +m[1] <= 60) {
      for (let k = +m[1]; k <= +m[2]; k++) out.push(String(k));
      continue;
    }
    if ((m = p.match(/^(-?\d+)\s*\/\s*(-?\d+)$/))) {
      out.push(m[1], m[2]);
      continue;
    }
    if ((m = p.match(/^(\S+)\s+ou\s+(\S+)$/i)) && !/=/.test(p)) {
      out.push(m[1], m[2]);
      continue;
    }
    out.push(p.replace(/\s*=\s*/, "="));
  }
  return out.length ? [...new Set(out)].join(";") : null;
}
/** Colonnes visées par un nom de variable du dictionnaire importé. */
function dicoExpandVar(name, cols) {
  const nm = String(name ?? "").trim();
  if (!nm) return [];
  const byN = new Map(cols.map(c => [dNorm(c), c]));
  const one = x => byN.get(dNorm(x));
  if (one(nm)) return [one(nm)];
  const out = [];
  for (const part of nm.split(/\s*,\s*|\s+\/\s+|\s*\/\s*(?=[A-Za-z_])/).filter(Boolean)) {
    let m;
    if (one(part)) {
      out.push(one(part));
      continue;
    }
    if ((m = part.match(/^(.+?)\s*(?:…|\.\.\.?)\s*(.+)$/))) {
      const a = one(m[1]),
        b = one(m[2]);
      if (a && b) {
        const i = cols.indexOf(a),
          j = cols.indexOf(b);
        if (i >= 0 && j >= i) {
          out.push(...cols.slice(i, j + 1));
          continue;
        }
      }
      const r = m[1].match(/^(.*?)(\d+)$/);
      if (r && /^\d+$/.test(m[2])) {
        for (let k = +r[2]; k <= +m[2]; k++) {
          const c = one(r[1] + k);
          if (c) out.push(c);
        }
        continue;
      }
    }
    const q = part.match(/^(.*?)(\d+)\.\.(\d+)$/);
    if (q) {
      for (let k = +q[2]; k <= +q[3]; k++) {
        const c = one(q[1] + k);
        if (c) out.push(c);
      }
    }
  }
  return [...new Set(out)];
}
/** Applique un dictionnaire importé : renvoie { map, ignored, matched, entries, orphans }. hmap : en-tête → champ (null = ignoré). */
function dicoImport(rows, hmap, o = {}) {
  const headers = rows.length
    ? Object.keys(rows[0])
        .concat([...new Set(rows.flatMap(r => Object.keys(r)))])
        .filter((h, i, a) => a.indexOf(h) === i)
    : [];
  hmap = hmap || dicoHeaderMap(headers);
  const ignored = headers.filter(h => !hmap[h]);
  const rep = { map: hmap, ignored, matched: 0, entries: 0, orphans: [] };
  const vh = headers.find(h => hmap[h] === "Variable");
  if (!vh) return { ...rep, error: T("Aucune colonne ne donne le nom des variables.", "No column gives variable names.") };
  const fh = headers.find(h => hmap[h] === "Feuille");
  const tabs = Object.values(P.tables);
  const natCol = headers.find(h => hmap[h] === "Nature"),
    typCol = headers.find(h => hmap[h] === "Type");
  /* une colonne « Type » qui contient des natures (continue, binaire…) sert de Nature */
  const typIsNat = typCol && !natCol && rows.filter(r => !isMissing(r[typCol])).every(r => NAT_SYN[dNorm(r[typCol])]);
  for (const r of rows) {
    const vn = r[vh];
    if (isMissing(vn)) continue;
    rep.entries++;
    const ft = fh && !isMissing(r[fh]) ? tabs.find(t => dNorm(t.name) === dNorm(r[fh])) : null;
    const pool = ft ? [ft] : P.cible && P.tables[P.cible] ? [P.tables[P.cible], ...tabs.filter(t => t.name !== P.cible)] : tabs;
    let hits = [];
    for (const t of pool) {
      const cs = dicoExpandVar(vn, t.cols);
      if (cs.length) {
        hits = cs.map(c => [t.name, c]);
        break;
      }
    }
    if (!hits.length) {
      rep.orphans.push(String(vn));
      continue;
    }
    const fields = {};
    headers.forEach(h => {
      const f = hmap[h];
      if (!f || f === "Variable" || f === "Feuille") return;
      let v = r[h];
      if (isMissing(v) || String(v).trim() === "") return;
      if (f === "Valeurs_autorisees") v = normAllowed(v);
      if (f === "Nature" || (f === "Type" && typIsNat)) {
        const n = NAT_SYN[dNorm(v)];
        if (n) {
          fields.Nature = n;
          return;
        }
        if (f === "Nature") return;
      }
      if (v !== null) fields[f] = v;
    });
    for (const [tn, c] of hits) {
      rep.matched++;
      let d = dico(tn, c);
      if (!d) {
        d = Object.fromEntries(DICO_COLS.map(k => [k, null]));
        Object.assign(d, { Feuille: tn, Variable: c, Statut: "Importée" });
        P.dico.push(d);
        reindexDico();
      }
      Object.entries(fields).forEach(([f, v]) => {
        d[f] = v;
      });
      if (d.Statut === "Inférée" || !d.Statut) d.Statut = "Importée";
    }
  }
  reindexDico();
  P.dicoImport = { at: nowISO(), source: o.source || "", orphans: rep.orphans, ignored: rep.ignored, matched: rep.matched };
  return rep;
}
/** Un dictionnaire au format DatAR (export de l'application) garde toutes ses entrées ; sinon import avec appariement des en-têtes et des noms. */
function dicoIsNative(rows) {
  const h = rows.length ? Object.keys(rows[0]) : [];
  return h.includes("Feuille") && h.includes("Variable") && (h.includes("Libelle_FR") || h.includes("Nature"));
}
function dico(table, v) {
  return DIDX.get(dkey(table, v)) || null;
}
function ensureDico() {
  reindexDico();
  for (const t of Object.values(P.tables))
    for (const c of t.cols) {
      let d = dico(t.name, c);
      if (!d) {
        d = Object.fromEntries(DICO_COLS.map(k => [k, null]));
        Object.assign(d, {
          Feuille: t.name,
          Variable: c,
          Libelle_FR: c.replace(/_/g, " "),
          Statut: "Inférée",
          Source: t.role === "cible" ? "—" : t.name
        });
        P.dico.push(d);
      }
      if (d.Commentaire === TYPE_CHK_OLD) d.Commentaire = TYPE_CHK;
      if (d.Nature && !MESURES[d.Nature] && NAT_SYN[dNorm(d.Nature)])
        d.Nature = NAT_SYN[dNorm(d.Nature)]; /* « categorielle », « catégoriel »… */
      if (!d.Nature || !MESURES[d.Nature]) {
        if (d.Nature && !d.Commentaire) d.Commentaire = "Nature d'origine : " + d.Nature;
        const vals = t.rows.map(r => r[c]);
        d.Nature = inferNature(vals, d, c, t);
        if (
          (d.Nature === "nominale" || d.Nature === "ordinale") &&
          !allowed(d) &&
          vals.some(x => !isMissing(x)) &&
          vals.every(x => isMissing(x) || isFinite(num(x))) &&
          !d.Commentaire
        )
          d.Commentaire = TYPE_CHK;
      }
      if (!d.Libelle_FR) d.Libelle_FR = d.Description || c.replace(/_/g, " ");
    }
  reindexDico();
}
/* noms évoquant une durée, un comptage, un pourcentage (types proposés à l'import, modifiables au Dictionnaire) */
const DUR_NAME_RE =
  /d[ée]lai|dur[ée]e|_h$|_j$|_min$|_jours?$|_heures?$|\bjours?\b|\bheures?\b|\bdms\b|\blos\b|length of stay|anciennet[ée]|temps_|duration|delay/i;
const CNT_NAME_RE = /^nb_|^n_|_nb$|^nbre|nombre d|count|n_episodes|_episodes$/i;
const PCT_NAME_RE = /pct|pourcent|percent|%|spo2|sao2|sat_?o2|fevg|lvef|h[ée]matocrite|\btp\b|_pct$/i;
const ORD_NAME_RE =
  /score|asa|mallampati|cormack|rankin|\bmrs|glasgow|gcs|nyha|stade|stage|grade|classe|class\b|[ée]chelle|\beva\b|\bnrs\b|niveau|apgar|ecog|child|killip|braden|kdigo|\bcfs\b|force|douleur|pain|likert|satisfaction|s[ée]v[ée]rit[ée]|severity|nb_|nombre|count/i;
/** Variables dont le type a été déduit de codes entiers peu nombreux : à vérifier par l'utilisateur. */
const TYPE_CHK = "Type déduit de codes entiers peu nombreux : à vérifier (catégorielle, ordinale ou continue)";
const TYPE_CHK_OLD =
  "Type déduit de codes entiers peu nombreux : à vérifier (nominale, ordinale ou continue)"; /* classeurs antérieurs au 05/12/2026 */
/** Dictionnaire tel qu'il est exporté : la clé interne « nominale » devient « categorielle ». */
const dicoExport = () => P.dico.map(d => (d.Nature === "nominale" ? { ...d, Nature: "categorielle" } : d));
/** Type de mesure : continue, ordinale, catégorielle (clé « nominale »), binaire, date, id, texte. */
function inferNature(vals, d, name, t) {
  const n0 = String(d?.Nature || "").toLowerCase();
  const typ = String(d?.Type || "").toLowerCase();
  if (n0.startsWith("binaire")) return "binaire";
  if (n0.startsWith("cat") || n0.startsWith("nominale")) return "nominale";
  if (n0.startsWith("ordinale")) return "ordinale";
  if (n0.startsWith("continue")) return "continue";
  if (n0.startsWith("date")) return "date";
  if (n0.startsWith("texte") || n0.startsWith("id"))
    return (t && name === P.cle) || (/identifiant|^id/.test(n0) && /^id[_ ]|_id$|^ID|^IPP|^IEP|^NIP/i.test(name)) ? "id" : "texte";
  if (typ.startsWith("liste")) {
    const al = allowed(d);
    return al && al.filter(x => !["NA", "Inconnu"].includes(x)).length === 2 ? "binaire" : "nominale";
  }
  if (typ.startsWith("entier") || typ.startsWith("nombre") || typ.startsWith("formule") || typ.startsWith("score")) return "continue";
  if (typ.startsWith("date")) return "date";
  const v = vals.filter(x => !isMissing(x));
  if (!v.length) return "nominale";
  if (
    name === P.cle ||
    (/^id[_ ]|_id$|^ID/.test(name) && new Set(v).size === v.length) ||
    (isIdName(name) &&
      !/date|time|heure|d[ée]but|fin\b/i.test(name) &&
      v.every(x => !isFinite(num(x)) || Number.isInteger(num(x))) &&
      new Set(v.map(String)).size >= 0.9 * v.length)
  )
    return "id";
  if (v.every(x => isFinite(num(x)))) {
    const u = new Set(v.map(num));
    if (u.size <= 2) return "binaire";
    /* codes entiers peu nombreux (1/2/3, ASA, Mallampati, centre…) : nominale ou ordinale, à vérifier (bandeau « types à vérifier ») */
    if (CNT_NAME_RE.test(name + " " + (d?.Libelle_FR || "")) && v.every(x => num(x) >= 0 && Number.isInteger(num(x)))) return "comptage";
    if (u.size < 10 && [...u].every(Number.isInteger) && v.length >= 3 * u.size)
      return ORD_NAME_RE.test(name + " " + (d?.Libelle_FR || "")) ? "ordinale" : "nominale";
    const nm = name + " " + (d?.Libelle_FR || "");
    const xs = v.map(num);
    if (DUR_NAME_RE.test(nm) && xs.every(x => x >= 0)) return "duree";
    if (PCT_NAME_RE.test(nm) && xs.every(x => x >= 0 && x <= 100)) return "pourcentage";
    return "continue";
  }
  if (v.every(x => /^\s*\d{1,2}[:h]\d{2}(:\d{2}([.,]\d+)?)?\s*$/.test(String(x)))) return "heure";
  {
    const sv = v.map(String);
    const sep = /\s*[;|+]\s*|\s*,\s*(?=\D)/;
    const withSep = sv.filter(x => /[;|+]/.test(x)).length;
    if (withSep >= Math.max(2, 0.2 * sv.length)) {
      const tok = new Set(
        sv.flatMap(x =>
          x
            .split(sep)
            .map(t => t.trim())
            .filter(Boolean)
        )
      );
      if (tok.size <= 30 && tok.size <= new Set(sv).size + 5) return "multiple";
    }
  }
  if (v.every(x => toDate(x) && /\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}/.test(String(x)))) return "date";
  const u = new Set(v.map(String)).size;
  if (u <= 2) return "binaire";
  if (u <= Math.max(12, Math.min(40, v.length / 5))) return "nominale";
  return u / v.length > 0.9 ? "id" : "texte";
}
/** Valeurs autorisées : séparées par « | », « ; » ou « , » ; format « code=libellé » accepté (le code sert au contrôle, le libellé à l'affichage). */
function allowedRaw(d) {
  if (!d || isMissing(d.Valeurs_autorisees)) return null;
  const t = String(d.Valeurs_autorisees);
  const sep = t.includes("|") ? "|" : t.includes(";") ? ";" : ",";
  const a = t
    .split(sep)
    .map(s => s.trim())
    .filter(Boolean);
  return a.length ? a : null;
}
function allowed(d) {
  const a = allowedRaw(d);
  return a
    ? a.map(s => {
        const m = s.match(/^([^=]+?)\s*=\s*(.+)$/);
        return m ? m[1].trim() : s;
      })
    : null;
}
function allowedLabels(d) {
  const a = allowedRaw(d);
  const m = new Map();
  (a || []).forEach(s => {
    const x = s.match(/^([^=]+?)\s*=\s*(.+)$/);
    if (x) m.set(x[1].trim(), x[2].trim());
  });
  return m;
}
/** Libellé d'affichage d'une modalité codée (« 1 » → « homme » si le dictionnaire dit « 1=homme »). */
function lvLabel(table, v, code) {
  const m = allowedLabels(dico(table, v));
  const s = String(code ?? "");
  return m.has(s) ? m.get(s) : s;
}
function natureFine(table, v) {
  return (dico(table, v) || {}).Nature || "nominale";
}
function nature(table, v) {
  const n = natureFine(table, v);
  return NAT_BASE[n] || n;
}
function label(table, v) {
  const d = dico(table, v);
  if (!d) return v;
  return (SET.lang === "en" ? d.Libelle_EN || d.Libelle_FR : d.Libelle_FR || d.Libelle_EN) || v;
}
function unitOf(table, v) {
  const d = dico(table, v);
  return d && d.Unite ? String(d.Unite) : "";
}
function levels(table, v, rows) {
  const d = dico(table, v);
  const al = allowed(d);
  const present = [
    ...new Set(
      (rows || P.tables[table].rows)
        .map(r => r[v])
        .filter(x => !isMissing(x))
        .map(String)
    )
  ];
  if (al) return [...al.filter(a => present.includes(a)), ...present.filter(p => !al.includes(p)).sort()];
  return present.sort((a, b) => (isFinite(num(a)) && isFinite(num(b)) ? num(a) - num(b) : a.localeCompare(b, "fr")));
}

/* ---------- Données d'analyse (jointures sur la clé) ---------- */
/** Niveaux d'analyse : la table cible (+ tables sources à clé unique jointes) ou une table de détail (+ variables de la cible). */
function levelsList() {
  return [P.cible, ...P.order.filter(n => P.tables[n].role === "detail")];
}
function getData(level) {
  const tc = P.tables[P.cible];
  const kmap = rows => {
    const m = new Map();
    for (const r of rows) {
      const k = r[P.cle];
      if (!isMissing(k)) m.set(String(k), r);
    }
    return m;
  };
  const kget = (m, k) => (isMissing(k) ? undefined : m.get(String(k)));
  const byKey = kmap(tc.rows);
  const vars = [];
  if (level === P.cible) {
    const srcs = P.order.filter(n => P.tables[n].role === "source" && P.tables[n].unique);
    const maps = srcs.map(n => kmap(P.tables[n].rows));
    tc.cols.forEach(c => vars.push({ id: c, table: P.cible, col: c }));
    const used = new Set(tc.cols);
    const ids = srcs.map(n =>
      P.tables[n].cols
        .filter(c => c !== P.cle)
        .map(c => {
          const id = used.has(c) ? n + ":" + c : c;
          used.add(id);
          return [c, id];
        })
    );
    srcs.forEach((n, j) => ids[j].forEach(([c, id]) => vars.push({ id, table: n, col: c })));
    const rows = tc.rows.map((r, i) => {
      const o = { __i: i };
      tc.cols.forEach(c => (o[c] = r[c]));
      srcs.forEach((n, j) => {
        const s = kget(maps[j], r[P.cle]) || {};
        ids[j].forEach(([c, id]) => {
          o[id] = s[c] ?? null;
        });
      });
      return o;
    });
    return { rows, vars, level };
  }
  const td = P.tables[level];
  td.cols.forEach(c => vars.push({ id: c, table: level, col: c }));
  tc.cols.filter(c => c !== P.cle && !td.cols.includes(c)).forEach(c => vars.push({ id: P.cible + ":" + c, table: P.cible, col: c }));
  const rows = td.rows.map((r, i) => {
    const o = { __i: i, ...r };
    const t = kget(byKey, r[P.cle]) || {};
    tc.cols.filter(c => c !== P.cle && !td.cols.includes(c)).forEach(c => (o[P.cible + ":" + c] = t[c] ?? null));
    return o;
  });
  return { rows, vars, level };
}
const varInfo = (data, id) => data.vars.find(v => v.id === id) || { id, table: data.level, col: id };
const vLabel = (data, id) => {
  const v = varInfo(data, id);
  return label(v.table, v.col);
};
const vNature = (data, id) => {
  const v = varInfo(data, id);
  return nature(v.table, v.col);
};
const vNatureFine = (data, id) => {
  const v = varInfo(data, id);
  return natureFine(v.table, v.col);
};
const vUnit = (data, id) => {
  const v = varInfo(data, id);
  return unitOf(v.table, v.col);
};
/** Unité à afficher après le libellé : vide si le libellé la contient déjà (A23, « IMC (kg/m²), kg/m² »). */
const vUnitX = (data, id) => {
  const u = vUnit(data, id);
  if (!u) return u;
  const l = String(vLabel(data, id)).toLowerCase().replace(/\s+/g, ""),
    k = String(u).toLowerCase().replace(/\s+/g, "");
  return l.includes(k) ? "" : u;
};

/* ---------- Filtres (sous-populations) ---------- */
/** Égalité tolérante : comparaison numérique si les deux valeurs sont des nombres (« 82,5 » = 82.5), sinon textuelle (espaces ignorés). */
const eqv = (a, b) => {
  if (isMissing(a)) return false;
  const x = num(a),
    y = num(b);
  return isFinite(x) && isFinite(y) ? x === y : String(a).trim() === String(b ?? "").trim();
};
const OPS = {
  "=": (a, b) => eqv(a, b),
  "≠": (a, b) => !isMissing(a) && !eqv(a, b),
  "<": (a, b) => num(a) < num(b),
  "≤": (a, b) => num(a) <= num(b),
  ">": (a, b) => num(a) > num(b),
  "≥": (a, b) => num(a) >= num(b),
  renseigné: a => !isMissing(a),
  manquant: a => isMissing(a),
  parmi: (a, b) =>
    String(b)
      .split("|")
      .some(s => eqv(a, s))
};
function applyFilters(rows, filters) {
  return (filters || []).length ? rows.filter(r => filters.every(f => (OPS[f.op] ? OPS[f.op](r[f.v], f.val) : true))) : rows;
}
function filterText(data, filters) {
  return (filters || [])
    .map(
      f =>
        `${vLabel(data, f.v)} ${f.op === "parmi" ? T("parmi", "in") : f.op}${
          ["renseigné", "manquant"].includes(f.op)
            ? ""
            : " " +
              (f.op === "parmi"
                ? String(f.val ?? "")
                    .split("|")
                    .join(", ")
                : f.val)
        }`
    )
    .join(T(" et ", " and "));
}

/* ---------- Modifications (journal) ---------- */
/** Version de chaque colonne (incrémentée à chaque modification) : invalide seulement le profil de la colonne modifiée. */
const COLVER = {};
function setCell(tableName, rowIdx, col, value, source = "Saisie manuelle", note = "") {
  const t = P.tables[tableName];
  const r = t.rows[rowIdx];
  const old = r[col];
  const nv = value === "" || value === undefined ? null : value;
  if (String(old ?? "") === String(nv ?? "")) return false;
  r[col] = nv;
  COLVER[tableName + "\u0001" + col] = (COLVER[tableName + "\u0001" + col] || 0) + 1;
  P.log.push({
    Date: nowISO(),
    Table: tableName,
    Cle: r[t.key || P.cle] ?? rowIdx,
    Variable: col,
    Ancienne_valeur: old ?? "",
    Nouvelle_valeur: nv ?? "",
    Source: source,
    Note: note
  });
  if (tableName === P.cible) recalcDerived(rowIdx);
  return true;
}
function addColumn(tableName, col, valuesByKey, dicoEntry) {
  const t = P.tables[tableName];
  if (!t.cols.includes(col)) t.cols.push(col);
  t.rows.forEach(r => {
    const k = r[t.key || P.cle];
    r[col] = valuesByKey ? ((isMissing(k) ? undefined : (valuesByKey.get(String(k)) ?? valuesByKey.get(k))) ?? null) : (r[col] ?? null);
  });
  if (dicoEntry) {
    const d = Object.fromEntries(DICO_COLS.map(k => [k, null]));
    Object.assign(d, dicoEntry, { Feuille: tableName, Variable: col });
    const ex = dico(tableName, col);
    if (ex) Object.assign(ex, dicoEntry);
    else P.dico.push(d);
    reindexDico();
  }
}
function validateValue(table, col, v) {
  if (isMissing(v)) return null;
  const d = dico(table, col);
  if (!d) return null;
  const nat = d.Nature;
  const al = allowed(d);
  if (al && !al.includes(String(v))) return T("Valeur hors liste autorisée", "Value not in allowed list");
  if (nat === "continue" && !isFinite(num(v))) return T("Valeur non numérique", "Not numeric");
  const lo = num(d.Min_plausible),
    hi = num(d.Max_plausible);
  if (isFinite(lo) && num(v) < lo) return T("Inférieure au minimum plausible", "Below plausible minimum");
  if (isFinite(hi) && num(v) > hi) return T("Supérieure au maximum plausible", "Above plausible maximum");
  if (nat === "date" && !toDate(v)) return T("Date illisible", "Unreadable date");
  if (["duree", "comptage", "pourcentage"].includes(nat) && !isFinite(num(v))) return T("Valeur non numérique", "Not numeric");
  if (nat === "pourcentage" && (num(v) < 0 || num(v) > 100)) return T("Pourcentage hors de 0 à 100", "Percentage outside 0–100");
  if ((nat === "duree" || nat === "comptage") && num(v) < 0) return T("Valeur négative", "Negative value");
  if (nat === "comptage" && !Number.isInteger(num(v))) return T("Comptage non entier", "Count not an integer");
  if (nat === "heure" && !/^\s*\d{1,2}[:h]\d{2}(:\d{2}([.,]\d+)?)?\s*$/.test(String(v)))
    return T("Heure illisible (HH:MM)", "Unreadable time (HH:MM)");
  return null;
}

/* ---------- Variables calculées (règles strictes : tous les items requis) ---------- */
const DERIVED = [
  {
    col: "IMC",
    need: ["Poids", "Taille"],
    f: r => {
      const p = num(r.Poids),
        t = num(r.Taille);
      return p > 0 && t > 0 ? Math.round((p / (t / 100) ** 2) * 10) / 10 : null;
    }
  },
  { col: "MPI_age_sup50", need: ["Age"], f: r => (isFinite(num(r.Age)) ? (num(r.Age) > 50 ? "Oui" : "Non") : null) },
  { col: "MPI_sexe_F", need: ["Sexe"], f: r => (isMissing(r.Sexe) ? null : r.Sexe === "F" ? "Oui" : "Non") },
  {
    col: "MPI_total",
    need: [
      "MPI_age_sup50",
      "MPI_sexe_F",
      "MPI_defaillance_organe",
      "MPI_neoplasie",
      "MPI_duree_evolution_sup24h",
      "MPI_origine_non_colique",
      "MPI_dissemination_generalisee",
      "MPI_exsudat"
    ],
    f: r => {
      const w = {
        MPI_age_sup50: 5,
        MPI_sexe_F: 5,
        MPI_defaillance_organe: 7,
        MPI_neoplasie: 4,
        MPI_duree_evolution_sup24h: 4,
        MPI_origine_non_colique: 4,
        MPI_dissemination_generalisee: 6
      };
      let s = 0;
      for (const [k, p] of Object.entries(w)) s += r[k] === "Oui" ? p : 0;
      s += { Clair: 0, "Trouble/purulent": 6, "Fécal/putride": 12 }[r.MPI_exsudat] ?? 0;
      return s;
    }
  },
  {
    col: "Dupont_total",
    need: ["Dupont_sexe_F", "Dupont_ATB_anterieure", "Dupont_sus_meso", "Dupont_hemodyn"],
    f: r => ["Dupont_sexe_F", "Dupont_ATB_anterieure", "Dupont_sus_meso", "Dupont_hemodyn"].filter(k => r[k] === "Oui").length
  },
  {
    col: "Clavien_Dindo_max",
    need: ["Nb_compl_I", "Nb_compl_II", "Nb_compl_IIIa", "Nb_compl_IIIb", "Nb_compl_IVa", "Nb_compl_IVb", "Nb_compl_V"],
    f: r => {
      const g = ["V", "IVb", "IVa", "IIIb", "IIIa", "II", "I"];
      for (const x of g) if (num(r["Nb_compl_" + x]) >= 1) return x;
      return "0 (aucune)";
    }
  },
  {
    col: "CCI_score",
    need: ["Nb_compl_I", "Nb_compl_II", "Nb_compl_IIIa", "Nb_compl_IIIb", "Nb_compl_IVa", "Nb_compl_IVb", "Nb_compl_V"],
    f: r => {
      if (num(r.Nb_compl_V) >= 1) return 100;
      const w = { I: 300, II: 1750, IIIa: 2750, IIIb: 4550, IVa: 7200, IVb: 8550 };
      let s = 0;
      for (const [k, v] of Object.entries(w)) s += (num(r["Nb_compl_" + k]) || 0) * v;
      return Math.round((Math.sqrt(s) / 2) * 10) / 10;
    }
  }
];
function recalcDerived(onlyRow) {
  const t = P.tables[P.cible];
  if (!t) return;
  for (const d of DERIVED) {
    if (!t.cols.includes(d.col) || !d.need.every(c => t.cols.includes(c))) continue;
    const rows = onlyRow === undefined ? t.rows : [t.rows[onlyRow]];
    rows.forEach(r => {
      r[d.col] = d.need.every(c => !isMissing(r[c])) ? d.f(r) : null;
    });
  }
}

/* ---------- Export ---------- */
/** Feuille XLSX ; si la table est donnée, les colonnes continues sont écrites en nombres (et non en texte « 66,8 »). */
function sheetFromRows(rows, cols, table) {
  const numCols = new Set(table ? cols.filter(c => nature(table, c) === "continue") : []);
  const conv = (c, v) => {
    if (v === null || v === undefined) return null;
    if (numCols.has(c) && typeof v === "string") {
      const x = num(v);
      return isFinite(x) ? x : v;
    }
    return v;
  };
  /* tableau de tableaux en mode dense : pas d'objet intermédiaire par ligne ni de propriété par cellule (classeurs de plusieurs millions de cellules, audit P-01) */
  const aoa = new Array(rows.length + 1);
  aoa[0] = cols.slice();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i],
      a = new Array(cols.length);
    for (let j = 0; j < cols.length; j++) a[j] = conv(cols[j], r[cols[j]]);
    aoa[i + 1] = a;
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa, { dense: true });
  ws["!cols"] = cols.map(c => ({ wch: Math.min(40, Math.max(8, c.length + 2)) }));
  return ws;
}
function mappingRows() {
  const all = [
    ...P.conc.defs.map(d => ({
      ID: d.ID,
      Variable_cible: d.Variable_recueil,
      Source: d.Source_comparee,
      Type: d.Type,
      Tolerance: d.Tolerance,
      Origine: "Pré-calculée"
    })),
    ...P.mappings.map(m => ({
      ID: m.id,
      Variable_cible: m.cible,
      Source: m.source + " : " + m.col,
      Type: m.type,
      Tolerance: m.tol,
      Origine: "Créée dans l'application"
    }))
  ];
  return all.map(r => {
    const st = P.conc.stats?.[r.ID] || {};
    const v = P.validations[r.ID] || {};
    return {
      ...r,
      N_paires: st.n ?? "",
      Compatibilite_pct: st.within ?? "",
      CCC_ou_kappa: st.agreeIdx ?? "",
      Verdict_suggere: st.verdict ?? "",
      Decision: v.statut || "",
      Commentaire: v.commentaire || "",
      Date_decision: v.date || ""
    };
  });
}
function stateJSON() {
  if (typeof versionItems === "function") versionItems();
  return JSON.stringify({
    v: 1,
    dv: P.dv ? { cur: P.dv.cur, list: P.dv.list } : null,
    exports: P.exports || [],
    explos: P.explos || [],
    insee: P.insee || null,
    checklist: P.checklist || null,
    modele: P.modele || null,
    ocr: P.ocr || null,
    coh: P.coh || null,
    subpops: P.subpops || [],
    dicoImport: P.dicoImport || null,
    imputations: P.imputations ? { ...P.imputations, values: undefined } : null,
    calcs: P.calcs || [],
    anon: P.anon || null,
    fiche: P.fiche || null,
    itemSeq: P.itemSeq || 0,
    retires: P.retires || [],
    gels: P.gels || [],
    resLog: P.resLog || [],
    settings: SET,
    mappings: P.mappings,
    validations: P.validations,
    items: P.items,
    definitif: P.definitif,
    frozen: P.frozen || {},
    textes: P.textes,
    ecartees: P.ecartees,
    recodes: P.recodes || [],
    reshapes: P.reshapes || [],
    aggs: P.aggs || [],
    name: P.name,
    mode: P.mode || "",
    fusionReport: P.fusionReport || null,
    roles: Object.fromEntries(Object.values(P.tables).map(t => [t.name, t.role]))
  });
}
function restoreState(json) {
  try {
    const s = JSON.parse(json);
    P.dv = s.dv ? { cur: s.dv.cur, list: s.dv.list || [], archives: {} } : null;
    P.exports = s.exports || [];
    P.explos = s.explos || [];
    P.insee = s.insee || null;
    P.checklist = s.checklist || null;
    P.modele = s.modele || null;
    P.ocr = s.ocr || null;
    P.coh = s.coh || null;
    P.subpops = s.subpops || [];
    P.dicoImport = s.dicoImport || null;
    P._miMeta = s.imputations || null;
    P.calcs = s.calcs || [];
    P.anon = s.anon || null;
    if (s.fiche) P.fiche = s.fiche;
    P.itemSeq = s.itemSeq || 0;
    P.retires = s.retires || [];
    P.gels = s.gels || [];
    P.resLog = s.resLog || [];
    Object.assign(SET, s.settings || {});
    P.mappings = s.mappings || [];
    P.validations = s.validations || {};
    P.items = s.items || [];
    P.definitif = s.definitif || [];
    P.frozen = s.frozen || {};
    P.textes = s.textes || P.textes;
    P.ecartees = s.ecartees || {};
    P.recodes = s.recodes || [];
    P.reshapes = s.reshapes || [];
    P.aggs = s.aggs || [];
    P.mode = s.mode || "";
    P.fusionReport = s.fusionReport || null;
    P._roles = s.roles || {};
    Object.entries(P._roles).forEach(([n, r]) => {
      if (P.tables[n]) P.tables[n].role = r;
    });
  } catch (e) {
    toast(T("État de l'application illisible : ignoré.", "App state unreadable: ignored."), "warn");
  }
}
function buildWorkbook(opts = {}) {
  const wb = XLSX.utils.book_new();
  const add = (name, ws) => XLSX.utils.book_append_sheet(wb, ws, name);
  const SM = sheetMap();
  const names = [P.cible, ...P.order.filter(n => n !== P.cible)];
  for (const n of names) {
    const t = P.tables[n];
    add(SM[n], sheetFromRows(t.rows, t.cols, n));
  }
  add("Dictionnaire", sheetFromRows(dicoExport(), DICO_COLS));
  if (typeof miOn === "function" && miOn()) add(MI_SHEET, sheetFromRows(miSheetRows(), ["id", "m", "variable", "valeur"]));
  if (Object.keys(P.listes).length) {
    const L = P.listes;
    const mx = Math.max(...Object.values(L).map(a => a.length));
    const rows = Array.from({ length: mx }, (_, i) => Object.fromEntries(Object.keys(L).map(k => [k, L[k][i] ?? null])));
    add("Listes", sheetFromRows(rows, Object.keys(L)));
  }
  add(
    "Validation_fusion",
    sheetFromRows(mappingRows(), [
      "ID",
      "Variable_cible",
      "Source",
      "Type",
      "Tolerance",
      "Origine",
      "N_paires",
      "Compatibilite_pct",
      "CCC_ou_kappa",
      "Verdict_suggere",
      "Decision",
      "Commentaire",
      "Date_decision"
    ])
  );
  add(
    "Journal_modifications",
    sheetFromRows(P.log, ["Date", "Table", "Cle", "Variable", "Ancienne_valeur", "Nouvelle_valeur", "Source", "Note"])
  );
  if (P.insee && (P.insee.journal || []).length && typeof IV_JCOLS !== "undefined")
    add("Journal_statut_vital", sheetFromRows(P.insee.journal, IV_JCOLS));
  if (typeof mdSheets === "function") mdSheets(add);
  if (P.ocr && P.ocr.journal && P.ocr.journal.length)
    add(
      "Journal_OCR",
      sheetFromRows(P.ocr.journal, [
        "Date",
        "Image",
        "SHA256",
        "Moteur",
        "Conversion",
        "Action",
        "Valeurs_lues",
        "Valeurs_ecrites",
        "Duree_s"
      ])
    );
  {
    const sr = typeof sapSheetRows === "function" ? sapSheetRows() : null;
    if (sr && sr.length) add("Plan_analyse", sheetFromRows(sr, SAP_COLS));
  }
  if (P.conc.defs.length) {
    add(
      "Concordance_def",
      sheetFromRows(P.conc.defs, ["ID", "Variable_recueil", "Source_comparee", "Description", "Type", "Tolerance", "Unite"])
    );
    const pp = Object.values(P.conc.pairs).flat();
    add("Concordance_paires", sheetFromRows(pp, Object.keys(pp[0] || { ID: 1, Valeur_recueil: 1, Valeur_source: 1 })));
  }
  if (P.protocole.length) {
    const pc = [];
    P.protocole.forEach(r =>
      Object.keys(r).forEach(k => {
        if (!pc.includes(k)) pc.push(k);
      })
    );
    add("Protocole", sheetFromRows(P.protocole, pc));
  }
  if (P.meta.length) add("Meta", sheetFromRows(P.meta, ["Cle", "Valeur"]));
  const FI = P.fiche && !P.fiche.rapide ? P.fiche : null;
  add(
    "_PROJET",
    sheetFromRows(
      [
        ["Nom", P.name],
        ...(FI
          ? [
              ["Acronyme", FI.acronyme],
              ["Titre", FI.titre],
              ["Date_enregistrement", FI.date],
              ["Objectif", FI.objectif],
              ["Critere_principal", FI.princ.texte],
              ["Criteres_secondaires", (FI.second || []).map(x => x.texte).join(" ; ")],
              ["Methode_a_priori", FI.sansMethode ? "aucune" : FI.methode]
            ]
          : []),
        ["Table_cible", P.cible],
        ["Cle", P.cle],
        ["Tables_sources", P.order.filter(n => P.tables[n].role === "source").join(" ; ")],
        ["Tables_detail", P.order.filter(n => P.tables[n].role === "detail").join(" ; ")],
        ["Langue", SET.lang],
        ["Correspondance_feuilles", JSON.stringify(SM)],
        ["Exporte_le", nowISO()]
      ].map(([Cle, Valeur]) => ({ Cle, Valeur })),
      ["Cle", "Valeur"]
    )
  );
  if (opts.state !== false) {
    const js = stateJSON();
    const chunks = js.match(/[\s\S]{1,30000}/g) || [""];
    add(
      "_ETAT_APP",
      sheetFromRows(
        chunks.map(c => ({ json: c })),
        ["json"]
      )
    );
    dvSheets(add);
  }
  return wb;
}
const wbBlob = wb => {
  let a;
  try {
    a = XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true });
  } catch (e) {
    if (e instanceof RangeError || /array length|string length|memory|too many/i.test(String(e && e.message)))
      throw new Error(
        T(
          "projet trop volumineux pour un classeur Excel unique dans le navigateur : exportez les tables en CSV (onglet Exports) ; un dossier de projet (Mes projets) les enregistre aussi en CSV.",
          "project too large for a single Excel workbook in the browser: export the tables as CSV (Exports tab)."
        )
      );
    throw e;
  }
  return new Blob([a], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
};
/** CSV : décimales à la virgule si le séparateur est « ; » (Excel français) ; cellules commençant par = + @ (ou - non numérique) préfixées d'une apostrophe (injection de formules). */
function csvOf(rows, cols, table) {
  const sep = SET.csvSep;
  const decComma = sep === ";";
  const numCols = new Set(table ? cols.filter(c => nature(table, c) === "continue") : []);
  const q = (v, c) => {
    if (v === null || v === undefined) return "";
    let s;
    if (typeof v === "number") s = isFinite(v) ? (decComma ? String(v).replace(".", ",") : String(v)) : "";
    else {
      s = String(v);
      if (numCols.has(c)) {
        const x = num(s);
        if (isFinite(x)) s = decComma ? String(x).replace(".", ",") : String(x);
      }
      if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && !isFinite(num(s)))) s = "'" + s;
    }
    return /[";\n\r,\t]/.test(s) || s.includes(sep) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const out = [cols.map(c => q(c)).join(sep)];
  for (const r of rows) out.push(cols.map(c => q(r[c], c)).join(sep));
  return "\uFEFF" + out.join("\r\n");
}
async function exportAll() {
  const blob = await busy(
    T("Préparation du classeur complet (données, dictionnaire, journal, projet)", "Building the full workbook"),
    async p => {
      await p.tick(null, T("Écriture des feuilles", "Writing sheets"));
      const wb = buildWorkbook();
      await p.tick(null, T("Compression du fichier .xlsx", "Compressing the .xlsx file"));
      return wbBlob(wb);
    }
  );
  const fn = slug(projName()) + "_complet.xlsx";
  const ok = await download(fn, blob);
  if (ok !== false) {
    markSaved();
    if (P.fiche) {
      P.fiche.marks = P.fiche.marks || {};
      P.fiche.marks.fichier = fn;
      ficheMark("export_auto");
      ficheEvent(T("Classeur complet exporté : ", "Full workbook exported: ") + fn);
    }
  }
}
async function exportZip(kind) {
  return busy(T("Préparation de l'archive .zip", "Building the .zip archive"), () => exportZip0(kind));
}
async function exportZip0(kind) {
  const zip = new JSZip();
  const names = [P.cible, ...P.order.filter(n => n !== P.cible)];
  if (kind === "csv") {
    for (const [i, n] of names.entries()) {
      await progTick((0.8 * i) / names.length, T(`Table « ${n} » (${i + 1}/${names.length})`, `Table "${n}"`));
      zip.file(slug(n) + ".csv", csvOf(P.tables[n].rows, P.tables[n].cols, n));
    }
    zip.file("Dictionnaire.csv", csvOf(P.dico, DICO_COLS));
    zip.file(
      "Journal_modifications.csv",
      csvOf(P.log, ["Date", "Table", "Cle", "Variable", "Ancienne_valeur", "Nouvelle_valeur", "Source", "Note"])
    );
  } else {
    for (const [i, n] of names.entries()) {
      await progTick((0.8 * i) / names.length, T(`Table « ${n} » (${i + 1}/${names.length})`, `Table "${n}"`));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, sheetFromRows(P.tables[n].rows, P.tables[n].cols, n), safeSheetName(n, new Set()));
      zip.file(slug(n) + ".xlsx", XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true }));
    }
    const wd = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wd, sheetFromRows(dicoExport(), DICO_COLS), "Dictionnaire");
    zip.file("Dictionnaire.xlsx", XLSX.write(wd, { bookType: "xlsx", type: "array", compression: true }));
  }
  await progTick(0.85, T("Compression de l'archive", "Compressing the archive"));
  await download(
    slug(projName()) + (kind === "csv" ? "_csv_par_feuille.zip" : "_xlsx_par_feuille.zip"),
    await zip.generateAsync({ type: "blob", compression: "DEFLATE" })
  );
}
