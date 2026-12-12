// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Statut vital (INSEE) : appariement des patients d'un projet au fichier des personnes décédées de l'INSEE
   (service deces.matchid.io), puis validation, patient par patient, par le porteur du projet.
   Reprend l'outil « Validation du matching décès INSEE » (comparaisons, niveaux de confiance, délai, actions
   groupées, raccourcis, synthèse) en l'intégrant au projet :
     1. Préparer l'envoi : identité prise dans les colonnes d'une table du projet et/ou dans un fichier d'identité
        séparé (jointure par l'identifiant d'étude). Seuls REF_DATAR (référence opaque), nom, prénoms, sexe, date et
        commune de naissance sont envoyés : ni l'identifiant d'étude, ni la date de chirurgie.
     2. Soumettre le fichier sur deces.matchid.io (manuellement : DatAR ne se connecte à rien).
     3. Charger le résultat : contrôle de la correspondance ligne à ligne (REF_DATAR ↔ sourceLineNumber) et de
        l'empreinte du fichier d'envoi.
     4. Valider : chaque décision est inscrite au journal (date, porteur du projet, patient, candidat, avant/après).
     5. Ajouter le statut vital aux données : nouvelle version des données (Vn), colonnes documentées au dictionnaire.
   Les fichiers nominatifs (envoi, résultat, exports nominatifs) sont des fichiers CONFIDENTIEL_ : rangés dans le
   sous-dossier CONFIDENTIEL/ du dossier du projet (ou téléchargés s'il n'y a pas de dossier). Le projet (classeur,
   journal) ne contient que des informations non nominatives : références, identifiants d'étude, identifiants INSEE,
   dates et lieux de décès, décisions.
   ===================================================================== */
const IV0 = () => ({
  step: "prep",
  table: "",
  src: "table",
  idFile: null,
  idKey: "",
  map: {},
  fmt: "dmy",
  R: null,
  send: null,
  D: null,
  session: false,
  UI: { filter: "review", q: "", sort: "conf", sel: null, view: "detail" }
});
const IV = IV0();
RESET_HOOKS.push(() => Object.assign(IV, IV0()));
function ivState() {
  if (!P.insee) P.insee = { envois: [], journal: [], cur: "" };
  P.insee.envois = P.insee.envois || [];
  P.insee.journal = P.insee.journal || [];
  return P.insee;
}
const ivEnv = id => ivState().envois.find(e => e.id === (id || ivState().cur)) || null;
const ivPorteur = () => String((P.fiche && P.fiche.porteur) || "").trim();
const IV_JCOLS = [
  "Date",
  "Operateur",
  "Envoi",
  "ID_etude",
  "Candidat_INSEE",
  "Action",
  "Statut_avant",
  "Statut_apres",
  "Confiance",
  "Date_deces_INSEE",
  "Detail"
];
function ivLog(o) {
  const S = ivState();
  S.journal.push(
    Object.assign(Object.fromEntries(IV_JCOLS.map(k => [k, ""])), { Date: nowISO(), Operateur: ivPorteur(), Envoi: S.cur || "" }, o)
  );
  if (S.journal.length > 50000) S.journal.splice(0, S.journal.length - 50000);
}

/* ---------- outils (repris de l'outil d'origine) ---------- */
const ivN = s =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]+/g, " ")
    .trim();
const ivNs = s => s.replace(/ /g, "");
function ivLev(a, b) {
  if (a === b) return 0;
  const m = a.length,
    n = b.length;
  if (!m || !n) return m || n;
  let p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const c = [i];
    for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[n];
}
const ivP2 = n => String(n).padStart(2, "0");
const IV_DAY = 864e5;
const ivClean = s => (s === null || s === undefined ? "" : String(s).replace(/ /g, " ").replace(/\s+/g, " ").trim());
function ivMk(y, m, d) {
  if (!(y > 1800 && y < 2200)) return null;
  if (!m) return { y, m: 0, d: 0, t: null };
  if (m < 1 || m > 12) return null;
  if (!d) return { y, m, d: 0, t: null };
  if (d < 1 || d > 31) return null;
  const t = Date.UTC(y, m - 1, d);
  if (new Date(t).getUTCMonth() !== m - 1) return null;
  return { y, m, d, t };
}
/** Date (y, m, d ; t en ms UTC si complète) à partir d'une valeur du projet ou d'un fichier : Date, numéro de série Excel, AAAAMMJJ, JJ/MM/AAAA, AAAA-MM-JJ, MM/AAAA. */
function ivDate(v, fmt) {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return isNaN(v) ? null : ivMk(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === "number") {
    if (v > 20000 && v < 80000) {
      const d = toDate(v);
      return d ? ivMk(d.getFullYear(), d.getMonth() + 1, d.getDate()) : null;
    }
    if (v > 18000000 && v < 22001232) return ivDate(String(Math.round(v)), fmt);
    return null;
  }
  const s = String(v).trim();
  let m;
  if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) return ivMk(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2}|\d{4})(?:\s|$|T)/.exec(s))) {
    let y = +m[3];
    if (m[3].length === 2) {
      const cur = new Date().getFullYear() % 100;
      y += y > cur ? 1900 : 2000;
    }
    return fmt === "mdy" ? ivMk(y, +m[1], +m[2]) : ivMk(y, +m[2], +m[1]);
  }
  if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return ivMk(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[-\/.](\d{4})$/.exec(s))) return ivMk(+m[2], +m[1], 0);
  if ((m = /^(\d{4})$/.exec(s))) return ivMk(+m[1], 0, 0);
  return null;
}
const ivFR = o => (!o ? "" : (o.d ? ivP2(o.d) + "/" : "") + (o.m ? ivP2(o.m) + "/" : "") + o.y);
const ivISO = o => (o && o.d ? `${o.y}-${ivP2(o.m)}-${ivP2(o.d)}` : "");
function ivISO8(s) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(s || "").trim());
  if (!m) return null;
  const y = +m[1],
    mo = +m[2],
    d = +m[3];
  return { y, m: mo, d, t: mo && d ? Date.UTC(y, mo - 1, d) : null };
}
function ivSex(s) {
  s = ivN(s);
  if (!s) return "";
  if (/^(M|H|HOMME|MASCULIN|MALE|1)$/.test(s)) return "M";
  if (/^(F|FEMME|FEMININ|FEMALE|2)$/.test(s)) return "F";
  return "";
}
function ivYears(a, b) {
  const A = new Date(a),
    B = new Date(b);
  let y = B.getUTCFullYear() - A.getUTCFullYear();
  if (B.getUTCMonth() < A.getUTCMonth() || (B.getUTCMonth() === A.getUTCMonth() && B.getUTCDate() < A.getUTCDate())) y--;
  return y;
}
function ivSplit(l, sep) {
  const r = [];
  let f = "",
    q = false,
    start = true;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (start && ch === '"') {
      q = true;
      start = false;
      continue;
    }
    start = false;
    if (q) {
      if (ch === '"') {
        if (l[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += ch;
    } else if (ch === sep) {
      r.push(f);
      f = "";
      start = true;
    } else f += ch;
  }
  r.push(f);
  return r;
}
function ivTable(text) {
  const L = String(text)
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter(l => l.trim() !== "");
  if (!L.length) throw new Error(T("Fichier vide", "Empty file"));
  const sep = detectSep(L.slice(0, 40).join("\n"));
  const rows = L.map(l => ivSplit(l, sep));
  return { sep, header: rows[0].map(h => ivClean(h).replace(/^﻿/, "")), rows: rows.slice(1), lines: L };
}
async function ivSha(text) {
  try {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
  } catch (e) {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return "djb2-" + (h >>> 0).toString(16);
  }
}
const ivCsvQ = v => {
  v = String(v ?? "");
  return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
};
const ivRef = (env, line) => `${env}-${String(line).padStart(4, "0")}`;
/** Date de point : fin du mois du dernier fichier INSEE consulté (« 2026-m09 » → 30/09/2026 ; « 2025 » → 31/12/2025). */
function ivPoint(src) {
  const s = String(src || "");
  let m;
  if ((m = /^(\d{4})-m(\d{2})/.exec(s))) {
    const d = new Date(Date.UTC(+m[1], +m[2], 0));
    return d.toISOString().slice(0, 10);
  }
  if ((m = /^(\d{4})$/.exec(s))) return `${m[1]}-12-31`;
  return "";
}

/* ---------- comparaisons (outil d'origine) ---------- */
function ivCmpLast(a, b) {
  a = ivN(a);
  b = ivN(b);
  if (!a || !b) return "diff";
  if (ivNs(a) === ivNs(b)) return "exact";
  if (a.includes(b) || b.includes(a)) return "partiel";
  return ivLev(ivNs(a), ivNs(b)) <= 1 ? "proche" : "diff";
}
function ivCmpFirst(c0, L0) {
  const c = ivN(c0);
  const L = String(L0 || "")
    .split(",")
    .map(ivN)
    .filter(Boolean);
  if (!c || !L.length) return "diff";
  if (ivNs(L[0]) === ivNs(c)) return "exact";
  if (L.some(x => ivNs(x) === ivNs(c))) return "inclus";
  const c1 = c.split(" ")[0],
    l1 = L[0].split(" ")[0];
  if (c1 === l1 || ivNs(L.slice(0, c.split(" ").length).join("")) === ivNs(c)) return "partiel";
  if (ivLev(ivNs(c), ivNs(L[0])) <= 1) return "proche";
  return "diff";
}
function ivCmpDob(p, ib) {
  if (!p || !ib) return "diff";
  if (!p.d || !p.m) return ib.y === p.y && (!p.m || ib.m === p.m) ? "partiel" : "diff";
  const dm = ib.d === p.d,
    mm = ib.m === p.m,
    ym = ib.y === p.y;
  if (dm && mm && ym) return "exact";
  if (ym && ib.d === p.m && ib.m === p.d) return "partiel";
  if (ym && (!ib.m || !ib.d)) return "partiel";
  if (dm + mm + ym >= 2) return "partiel";
  return "diff";
}
const IV_LBL = () => ({
  exact: T("identique", "identical"),
  inclus: T("2e prénom", "2nd name"),
  partiel: T("partiel", "partial"),
  proche: T("proche", "close"),
  diff: T("différent", "different")
});
const ivCls = r => (r === "exact" ? "iv-ex" : r === "diff" ? "iv-df" : "iv-pa");
const IV_RANK = { Forte: 3, Moyenne: 2, Faible: 1 };
const IV_CONF = () => ({ Forte: T("Forte", "High"), Moyenne: T("Moyenne", "Medium"), Faible: T("Faible", "Low") });
const IV_ST = () => ({
  review: T("À revoir", "To review"),
  valid: T("Décès validé", "Death validated"),
  rejected: T("Aucun ne correspond", "No match"),
  none: T("Sans candidat", "No candidate")
});

/* ---------- 1. préparation de l'envoi ---------- */
const IV_FIELDS = () => [
  {
    k: "nom",
    lbl: T("Nom de naissance", "Birth name"),
    req: true,
    re: /^(nom|noms|name|last ?name|surname|nom (de |d )?(naissance|famille|jeune fille)|nom patient|patient nom|nom naissance)( |$)/,
    not: /prenom|first|usage|utilis|soignant|medecin|praticien|operateur|chirurgien|fichier|centre|service/
  },
  { k: "prenom", lbl: T("Prénom(s)", "First name(s)"), req: true, re: /(^| )(prenom|prenoms|first ?name|given ?name)( |$)/ },
  {
    k: "ddn",
    lbl: T("Date de naissance", "Date of birth"),
    req: true,
    date: true,
    re: /(^| )(ddn|naissance|ne le|nee le|birth ?date|date of birth|dob|dn)( |$)/,
    not: /lieu|commune|ville|pays|city|place/
  },
  { k: "sexe", lbl: T("Sexe", "Sex"), re: /^(sexe|sex|genre|gender)( |$)/ },
  {
    k: "lieu",
    lbl: T("Commune de naissance", "Place of birth"),
    re: /(lieu|commune|ville) (de )?naissance|birth ?(place|city)|place of birth/
  },
  {
    k: "ref",
    lbl: T("Date de référence du délai (chirurgie, inclusion…) — non envoyée", "Reference date (surgery, inclusion…) — not sent"),
    date: true,
    local: true,
    re: /chir|oper|interv|proced|inclusion|randomi|admission|entree|sejour|date/,
    not: /naiss|birth|ddn|dob|deces|death|fin|sortie|idm|avc/
  }
];
function ivColOpts() {
  const t = P.tables[IV.table];
  const o = t ? t.cols.map(c => ({ v: "t:" + c, l: c, g: IV.table })) : [];
  if (IV.idFile) IV.idFile.cols.forEach(c => o.push({ v: "f:" + c, l: c, g: IV.idFile.name }));
  return o;
}
function ivGuess() {
  const used = new Set();
  const m = {};
  const opts = ivColOpts();
  const pref = IV.src === "file" ? ["f:", "t:"] : ["t:", "f:"];
  IV_FIELDS().forEach(f => {
    let hit = "";
    for (const p of f.k === "ref" ? ["t:", "f:"] : pref) {
      const o = opts.find(x => x.v.startsWith(p) && !used.has(x.v) && f.re.test(identName(x.l)) && !(f.not && f.not.test(identName(x.l))));
      if (o) {
        hit = o.v;
        break;
      }
    }
    m[f.k] = hit;
    if (hit) used.add(hit);
  });
  IV.map = m;
}
const ivKeyCol = () => {
  const t = P.tables[IV.table];
  return t ? t.key || P.cle : P.cle;
};
function ivGetter() {
  const idx = IV.idFile && IV.idKey ? new Map(IV.idFile.rows.map(r => [String(r[IV.idKey] ?? "").trim(), r])) : null;
  return (r, spec) => {
    if (!spec) return null;
    const s = spec.slice(0, 1),
      c = spec.slice(2);
    if (s === "t") return r[c] ?? null;
    if (!idx) return null;
    const fr = idx.get(String(r[ivKeyCol()] ?? "").trim());
    return fr ? (fr[c] ?? null) : null;
  };
}
function ivCohort() {
  const t = P.tables[IV.table];
  if (!t) return [];
  const key = ivKeyCol();
  const g = ivGetter();
  const idx = IV.idFile && IV.idKey ? new Set(IV.idFile.rows.map(r => String(r[IV.idKey] ?? "").trim())) : null;
  return t.rows.map((r, i) => {
    const id = isMissing(r[key]) ? "" : String(r[key]).trim();
    const v = k => g(r, IV.map[k]);
    const p = {
      id,
      i,
      nom: ivClean(v("nom")),
      prenom: ivClean(v("prenom")),
      ddnRaw: v("ddn"),
      sexe: ivSex(v("sexe")),
      sexeRaw: ivClean(v("sexe")),
      lieu: ivClean(v("lieu")),
      refRaw: v("ref"),
      inFile: idx ? idx.has(id) : true
    };
    p.ddn = ivDate(p.ddnRaw, IV.fmt);
    p.ok = !!(p.id && p.nom && p.prenom && p.ddn);
    return p;
  });
}
function ivChecks(C) {
  const out = [];
  const ids = new Map();
  C.forEach(p => {
    if (p.id) ids.set(p.id, (ids.get(p.id) || 0) + 1);
  });
  const noId = C.filter(p => !p.id).length,
    dupId = [...ids.values()].filter(n => n > 1).length,
    noFile = IV.idFile ? C.filter(p => p.id && !p.inFile).length : 0;
  const noNom = C.filter(p => p.id && !p.nom).length,
    noPre = C.filter(p => p.id && !p.prenom).length,
    noDdn = C.filter(p => p.id && isMissing(p.ddnRaw)).length,
    badDdn = C.filter(p => p.id && !isMissing(p.ddnRaw) && !p.ddn).length;
  const partial = C.filter(p => p.ddn && !p.ddn.d).length;
  const idk = new Map();
  C.filter(p => p.ok).forEach(p => {
    const k = ivNs(ivN(p.nom)) + "|" + ivNs(ivN(p.prenom)) + "|" + ivISO(p.ddn);
    idk.set(k, (idk.get(k) || 0) + 1);
  });
  const dupIdent = [...idk.values()].filter(n => n > 1).length;
  const refBad = IV.map.ref ? C.filter(p => p.id && !isMissing(p.refRaw) && !(ivDate(p.refRaw, IV.fmt) || {}).t).length : 0;
  const refMiss = IV.map.ref ? C.filter(p => p.id && isMissing(p.refRaw)).length : 0;
  const add = (n, sev, fr, en) => {
    if (n) out.push({ n, sev, t: T(fr, en) });
  };
  add(noId, "warn", "ligne(s) sans identifiant d'étude : non envoyées", "row(s) without study ID: not sent");
  add(dupId, "err", "identifiant(s) d'étude en double dans la table", "duplicated study ID(s)");
  add(noFile, "warn", "patient(s) absent(s) du fichier d'identité : non envoyés", "patient(s) missing from the identity file: not sent");
  add(noNom, "warn", "nom manquant : non envoyé(s)", "missing name: not sent");
  add(noPre, "warn", "prénom manquant : non envoyé(s)", "missing first name: not sent");
  add(noDdn, "warn", "date de naissance manquante : non envoyé(s)", "missing date of birth: not sent");
  add(badDdn, "err", "date de naissance illisible (vérifiez le format des dates) : non envoyée(s)", "unreadable date of birth: not sent");
  add(partial, "info", "date de naissance incomplète (année ou mois seuls) : envoyée(s) telle(s) quelle(s)", "partial date of birth");
  add(
    dupIdent,
    "info",
    "identité(s) en double (même nom, prénom et date de naissance) : deux séjours du même patient ?",
    "duplicated identity"
  );
  add(refMiss, "info", "date de référence manquante : le délai ne sera pas calculé pour ce(s) patient(s)", "missing reference date");
  add(refBad, "warn", "date de référence illisible", "unreadable reference date");
  return out;
}
async function ivLoadIdFile(file) {
  try {
    const sh = await readWorkbookFile(file);
    const n = Object.keys(sh)[0];
    const rows = sh[n] || [];
    const cols = rows.length ? Object.keys(rows[0]) : [];
    rows.forEach(r =>
      cols.forEach(c => {
        if (!(c in r)) r[c] = null;
      })
    );
    const t = P.tables[IV.table];
    const keys = new Set(t ? t.rows.map(r => String(r[ivKeyCol()] ?? "").trim()) : []);
    let best = "",
      bs = 0;
    cols.forEach(c => {
      const s = rows.filter(r => keys.has(String(r[c] ?? "").trim())).length;
      if (s > bs) {
        bs = s;
        best = c;
      }
    });
    IV.idFile = { name: file.name, rows, cols };
    IV.idKey = best || cols[0] || "";
    IV.src = "file";
    ivGuess();
    toast(
      T(
        `Fichier d'identité chargé : ${rows.length} lignes ; ${bs} identifiants retrouvés dans la table ${IV.table} (colonne ${IV.idKey}). Il reste en mémoire : il n'est copié ni dans le projet ni dans son dossier.`,
        `Identity file loaded: ${rows.length} rows, ${bs} IDs matched.`
      ),
      bs ? "ok" : "warn",
      9000
    );
  } catch (e) {
    toast(T("Lecture du fichier d'identité impossible : ", "Cannot read the identity file: ") + (e.message || e), "err", 8000);
  }
}
async function ivCreateSend() {
  const C = ivCohort();
  const ok = C.filter(p => p.ok && p.inFile);
  const ids = new Map();
  C.forEach(p => {
    if (p.id) ids.set(p.id, (ids.get(p.id) || 0) + 1);
  });
  if ([...ids.values()].some(n => n > 1)) {
    toast(
      T(
        "Des identifiants d'étude sont en double dans la table : corrigez-les d'abord (chaque patient doit avoir un identifiant unique).",
        "Duplicated study IDs: fix them first."
      ),
      "err",
      9000
    );
    return;
  }
  if (!ok.length) {
    toast(
      T("Aucun patient envoyable : vérifiez le choix des colonnes (nom, prénom, date de naissance).", "No patient to send."),
      "err",
      8000
    );
    return;
  }
  if (!ivPorteur()) {
    toast(
      T("Renseignez le porteur du projet dans la fiche (onglet Projet) : c'est lui qui valide.", "Fill in the project lead first."),
      "warn",
      8000
    );
    return;
  }
  const S = ivState();
  const id = "E" + (Math.max(0, ...S.envois.map(e => +String(e.id).slice(1) || 0)) + 1);
  const lieu = !!IV.map.lieu;
  const H = ["REF_DATAR", "NOM", "PRENOMS", "SEXE", "DATE_NAISSANCE", ...(lieu ? ["COMMUNE_NAISSANCE"] : [])];
  const lines = [H.join(";")];
  const map = {};
  const rows = [];
  ok.forEach((p, k) => {
    const ref = ivRef(id, k + 1);
    map[ref] = p.id;
    const r = [ref, p.nom.toUpperCase(), p.prenom, p.sexe, ivFR(p.ddn), ...(lieu ? [p.lieu] : [])];
    rows.push(r);
    lines.push(r.map(ivCsvQ).join(";"));
  });
  const text = lines.join("\r\n") + "\r\n";
  const sha = await ivSha(text);
  const day = nowISO().slice(0, 10);
  const fn = `CONFIDENTIEL_INSEE_envoi_${pfSafe(projName())}_${id}_${day}.csv`;
  const refT = P.tables[IV.table];
  const champs = Object.fromEntries(
    Object.entries(IV.map).map(([k, v]) => [
      k,
      v ? (v[0] === "t" ? `${IV.table} › ${v.slice(2)}` : `${T("fichier d'identité", "identity file")} › ${v.slice(2)}`) : ""
    ])
  );
  const env = {
    id,
    d: nowISO(),
    table: IV.table,
    cle: ivKeyCol(),
    source: IV.idFile
      ? C.some(p => p.id) && Object.values(IV.map).some(v => v && v[0] === "t" && v !== IV.map.ref)
        ? "mixte"
        : "fichier"
      : "table",
    fichierIdentite: IV.idFile ? IV.idFile.name : "",
    champs,
    refCol: IV.map.ref && IV.map.ref[0] === "t" ? IV.map.ref.slice(2) : "",
    refFile:
      IV.map.ref && IV.map.ref[0] === "f"
        ? Object.fromEntries(ok.map(p => [p.id, ivISO(ivDate(p.refRaw, IV.fmt))]).filter(x => x[1]))
        : null,
    fmt: IV.fmt,
    n: ok.length,
    nExclus: C.filter(p => p.id).length - ok.length,
    exclus: C.filter(p => p.id && !(p.ok && p.inFile)).map(p => p.id),
    fichier: fn,
    sha,
    map,
    colonnes: H,
    version: dvCur(),
    soumis: "",
    resultats: [],
    dec: {},
    com: {},
    val: {},
    integre: []
  };
  void refT;
  S.envois.push(env);
  S.cur = id;
  ivLog({
    Envoi: id,
    Action: T("Création du fichier d'envoi", "Submission file created"),
    Detail: T(
      `${env.n} patient(s) envoyé(s), ${env.nExclus} non envoyé(s) ; table ${env.table} (${dvCur()}) ; identité : ${env.source === "table" ? "colonnes de la table" : env.source === "fichier" ? `fichier d'identité ${env.fichierIdentite}` : `table et fichier d'identité ${env.fichierIdentite}`} ; colonnes envoyées : ${H.join(", ")} ; SHA-256 ${sha}`,
      `${env.n} sent; SHA-256 ${sha}`
    )
  });
  ficheEvent(
    T(`Statut vital INSEE : fichier d'envoi ${id} créé (${env.n} patients)`, `Vital status: submission ${id} created (${env.n} patients)`)
  );
  IV.send = { env: id, name: fn, text, rows, H };
  IV.R = null;
  IV.D = null;
  await download(fn, text, "text/csv;charset=utf-8");
  IV.step = "submit";
  renderInsee();
}

/* ---------- fichiers confidentiels (dossier du projet ou mémoire) ---------- */
async function ivReadConf(name) {
  if (!(typeof PF !== "undefined" && PF.h && PF.ok)) return null;
  try {
    const f = await pfRead(PF.h, "CONFIDENTIEL/" + pfSafe(name));
    return await f.text();
  } catch (e) {
    return null;
  }
}
async function ivEnsureSend(env) {
  if (IV.send && IV.send.env === env.id) return true;
  const text = await ivReadConf(env.fichier);
  if (!text) return false;
  return ivUseSend(env, text, env.fichier, true);
}
async function ivUseSend(env, text, name, quiet) {
  const sha = await ivSha(text);
  if (sha !== env.sha) {
    if (!quiet)
      toast(
        T(
          `Ce fichier n'est pas le fichier d'envoi ${env.id} : son empreinte diffère de celle enregistrée à sa création.`,
          "This is not the submission file (fingerprint differs)."
        ),
        "err",
        9000
      );
    ivLog({ Envoi: env.id, Action: T("Fichier d'envoi refusé (empreinte différente)", "Submission file rejected"), Detail: name });
    return false;
  }
  const tb = ivTable(text);
  IV.send = { env: env.id, name, text, rows: tb.rows, H: tb.header };
  return true;
}

/* ---------- 3. résultat matchID ---------- */
async function ivLoadResult(file) {
  let text;
  try {
    text = decodeText(await file.arrayBuffer()).text;
  } catch (e) {
    toast(T("Lecture impossible.", "Cannot read."), "err");
    return;
  }
  let tb;
  try {
    tb = ivTable(text);
  } catch (e) {
    toast(e.message, "err");
    return;
  }
  const s = tb.header.indexOf("sourceLineNumber");
  if (s < 0) {
    toast(
      T(
        "Ce fichier n'a pas de colonne « sourceLineNumber » : ce n'est pas un résultat d'appariement matchID.",
        "Not a matchID result (no sourceLineNumber)."
      ),
      "err",
      9000
    );
    return;
  }
  const ir = tb.header.slice(0, s).findIndex(h => /^REF_DATAR$/i.test(h));
  if (ir < 0) {
    toast(
      T(
        "Colonne REF_DATAR absente : ce résultat ne provient pas d'un fichier d'envoi préparé par DatAR. Préparez l'envoi à l'étape 1 puis soumettez ce fichier-là.",
        "REF_DATAR missing: not a DatAR submission."
      ),
      "err",
      10000
    );
    return;
  }
  const pref = (tb.rows.map(r => String(r[ir] || "")).find(x => /^E\d+-\d+$/.test(x)) || "").split("-")[0];
  const env = ivEnv(pref);
  if (!env) {
    toast(T(`Ce résultat correspond à l'envoi ${pref || "?"}, inconnu dans ce projet.`, `Unknown submission ${pref || "?"}.`), "err", 9000);
    return;
  }
  ivState().cur = env.id;
  const sha = await ivSha(text);
  let decal = 0,
    inconnu = 0,
    maxL = 0;
  tb.rows.forEach(r => {
    const line = +r[s] || 0;
    if (line > maxL) maxL = line;
    const ref = String(r[ir] || "");
    if (!(ref in env.map)) inconnu++;
    else if (ref !== ivRef(env.id, line)) decal++;
  });
  await ivEnsureSend(env);
  let diffId = 0,
    cmpN = 0;
  if (IV.send && IV.send.env === env.id) {
    const seen = new Set();
    tb.rows.forEach(r => {
      const line = +r[s];
      if (!line || seen.has(line)) return;
      seen.add(line);
      const sr = IV.send.rows[line - 1];
      if (!sr) return;
      cmpN++;
      const a = ivNs(ivN(r.slice(1, Math.min(s, 5)).join(" "))),
        b = ivNs(ivN(sr.slice(1, 5).join(" ")));
      if (!(a === b || ivLev(a, b) <= Math.max(2, a.length * 0.05))) diffId++;
    });
  }
  const ic = tb.header.findIndex((h, k) => h === "id" && k > s),
    isrc = tb.header.findIndex((h, k) => h === "source" && k > s);
  const nCand = tb.rows.filter(r => (r[ic] || "").trim()).length;
  const lastSrc = tb.rows.map(r => r[isrc] || "").reduce((a, b) => (b > a ? b : a), "");
  const W = [];
  if (decal)
    W.push({
      sev: "err",
      t: T(
        `${decal} ligne(s) dont la référence ne correspond pas au numéro de ligne : fichier trié ou modifié avant la soumission ? Les décisions ne sont pas fiables : resoumettez le fichier d'envoi tel quel.`,
        `${decal} shifted row(s).`
      )
    });
  if (inconnu)
    W.push({
      sev: "err",
      t: T(`${inconnu} ligne(s) avec une référence inconnue de l'envoi ${env.id}.`, `${inconnu} unknown reference(s).`)
    });
  if (maxL < env.n)
    W.push({
      sev: "warn",
      t: T(
        `Le résultat s'arrête à la ligne ${maxL} sur ${env.n} envoyées : les patients suivants seront « sans candidat ».`,
        `Result stops at line ${maxL} of ${env.n}.`
      )
    });
  if (diffId && cmpN)
    W.push({
      sev: diffId / cmpN > 0.1 ? "err" : "warn",
      t: T(
        `${diffId} identité(s) sur ${cmpN} diffèrent entre le résultat et le fichier d'envoi.`,
        `${diffId} of ${cmpN} identities differ from the submission.`
      )
    });
  if (!(IV.send && IV.send.env === env.id))
    W.push({
      sev: "info",
      t: T(
        "Fichier d'envoi non disponible : les identités sont lues dans le résultat (accents parfois abîmés). Chargez le fichier d'envoi pour une comparaison exacte.",
        "Submission file not available: identities read from the result."
      )
    });
  const blocking = decal || inconnu;
  if (blocking) {
    const go = await modal(
      T("Résultat incohérent avec l'envoi", "Result inconsistent with the submission"),
      `<ul>${W.map(w => `<li class="${w.sev === "err" ? "iv-err" : ""}">${w.t}</li>`).join("")}</ul><p>${T("Continuer quand même ? Chaque décision restera tracée avec cet avertissement.", "Continue anyway?")}</p>`,
      [
        { label: T("Annuler", "Cancel"), value: false },
        { label: T("Continuer", "Continue"), value: true, primary: true }
      ]
    );
    if (!go) return;
  }
  const fn = /^CONFIDENTIEL/i.test(file.name) ? file.name : `CONFIDENTIEL_INSEE_resultat_${env.id}_${file.name}`;
  if (typeof PF !== "undefined" && PF.h && PF.ok) {
    try {
      if (!(await pfExists("CONFIDENTIEL/" + pfSafe(fn)))) {
        await pfWrite("CONFIDENTIEL/" + pfSafe(fn), file);
        await pfConfReadme();
      }
    } catch (e) {}
  }
  if (!env.resultats.some(x => x.sha === sha)) {
    env.resultats.push({
      d: nowISO(),
      fichier: fn,
      original: file.name,
      sha,
      lignes: tb.rows.length,
      candidats: nCand,
      dernierFichierINSEE: lastSrc,
      decales: decal,
      inconnues: inconnu,
      identitesDiff: diffId
    });
    ivLog({
      Envoi: env.id,
      Action: T("Chargement du résultat matchID", "matchID result loaded"),
      Detail: T(
        `${file.name} : ${tb.rows.length} lignes, ${nCand} candidat(s), dernier fichier INSEE ${lastSrc || "?"} ; ${decal} ligne(s) décalée(s), ${inconnu} référence(s) inconnue(s) ; SHA-256 ${sha}`,
        `${file.name}: ${nCand} candidates`
      )
    });
    if (!env.soumis) env.soumis = nowISO().slice(0, 10);
  }
  IV.R = { env: env.id, name: file.name, text, tb, sha, W };
  IV.D = ivBuild(env);
  ivReuse(env);
  IV.UI = { filter: "review", q: "", sort: "conf", sel: null, view: "detail" };
  IV.step = "valid";
  renderInsee();
}
function ivBuild(env) {
  const tb = IV.R.tb,
    h = tb.header,
    s = h.indexOf("sourceLineNumber");
  const H = {};
  h.forEach((x, i) => {
    if (i > s) H[x] = i;
  });
  const g = (r, k) => (H[k] !== undefined ? (r[H[k]] || "").trim() : "");
  const t = P.tables[env.table];
  const key = env.cle;
  const byKey = new Map(t ? t.rows.map(r => [String(r[key] ?? "").trim(), r]) : []);
  const send = IV.send && IV.send.env === env.id ? IV.send : null;
  const sh = send ? send.H : h.slice(0, s);
  const ci = k => sh.findIndex(x => x.toUpperCase() === k);
  const echo = new Map();
  tb.rows.forEach(r => {
    const l = +r[s];
    if (l && !echo.has(l)) echo.set(l, r.slice(0, s));
  });
  const byId = {},
    cands = {},
    cohort = [];
  Object.entries(env.map).forEach(([ref, id]) => {
    const line = +ref.split("-")[1];
    const src = send ? send.rows[line - 1] : echo.get(line);
    const f = k => (src ? ivClean(src[ci(k)]) : "");
    const row = byKey.get(id);
    const refv = env.refCol && row ? row[env.refCol] : env.refFile ? env.refFile[id] : null;
    const chir = ivDate(refv, env.fmt);
    const p = {
      id,
      ref,
      line,
      nom: f("NOM"),
      prenom: f("PRENOMS"),
      ddnRaw: f("DATE_NAISSANCE"),
      sexe: ivSex(f("SEXE")),
      lieu: f("COMMUNE_NAISSANCE"),
      chir: chir && chir.t ? chir : null,
      chirRaw: refv === null || refv === undefined ? "" : chir && chir.t ? ivFR(chir) : String(refv),
      absent: !row
    };
    p.ddn = ivDate(p.ddnRaw, "dmy");
    p.age = p.ddn && p.ddn.t && p.chir ? ivYears(p.ddn.t, p.chir.t) : null;
    byId[id] = p;
    cohort.push(p);
  });
  let lastSrc = "";
  tb.rows.forEach(r => {
    const l = +r[s];
    const id = env.map[ivRef(env.id, l)];
    if (!id || !g(r, "id") || !byId[id]) return;
    const p = byId[id];
    const birth = ivISO8(g(r, "birth.date")),
      death = ivISO8(g(r, "death.date"));
    let sc = {};
    try {
      sc = JSON.parse(g(r, "scores") || "{}");
    } catch (e) {}
    const c = {
      key: id + "|" + g(r, "id"),
      inseeId: g(r, "id"),
      last: g(r, "name.last"),
      first: g(r, "name.first"),
      sex: g(r, "sex"),
      birth,
      birthCity: g(r, "birth.city"),
      birthDep: g(r, "birth.departmentCode"),
      birthCountry: g(r, "birth.country"),
      death,
      deathCity: g(r, "death.city"),
      deathDep: g(r, "death.departmentCode"),
      deathAge: g(r, "death.age"),
      source: g(r, "source"),
      score: parseFloat(g(r, "score")) || null,
      multi: sc.multiMatch || 1,
      valid0: g(r, "valid")
    };
    if (c.source > lastSrc) lastSrc = c.source;
    c.cLast = ivCmpLast(p.nom, c.last);
    c.cFirst = ivCmpFirst(p.prenom, c.first);
    c.cDob = ivCmpDob(p.ddn, c.birth);
    c.cSex = p.sexe && c.sex ? (p.sexe === c.sex ? "exact" : "diff") : null;
    const fo = c.cFirst !== "diff",
      lo = c.cLast !== "diff";
    c.conf =
      c.cDob === "exact" && fo && lo ? "Forte" : (c.cDob === "exact" && lo) || (c.cDob === "partiel" && fo && lo) ? "Moyenne" : "Faible";
    if (c.cSex === "diff" && c.conf === "Forte") c.conf = "Moyenne";
    c.delay = p.chir && death && death.t ? Math.round((death.t - p.chir.t) / IV_DAY) : null;
    (cands[id] = cands[id] || []).push(c);
  });
  const seen = {};
  const dk = p => ivNs(ivN(p.nom)) + "|" + ivNs(ivN(p.prenom)) + "|" + p.ddnRaw;
  cohort.forEach(p => (seen[dk(p)] = seen[dk(p)] || []).push(p.id));
  cohort.forEach(p => (p.dups = seen[dk(p)].filter(x => x !== p.id)));
  Object.values(cands).forEach(cs => cs.sort((a, b) => IV_RANK[b.conf] - IV_RANK[a.conf] || (b.score || 0) - (a.score || 0)));
  cohort.sort((a, b) => a.line - b.line);
  return { env: env.id, cohort, byId, cands, lastSrc };
}
/** Décisions déjà prises (envois précédents, ou colonne valid du fichier) : reprises et tracées. */
function ivReuse(env) {
  const D = IV.D;
  let n = 0;
  const prev = ivState().envois.filter(e => e.id !== env.id);
  Object.values(D.cands)
    .flat()
    .forEach(c => {
      if (env.dec[c.key]) return;
      const pe = prev
        .slice()
        .reverse()
        .find(e => e.dec && e.dec[c.key]);
      let v = pe ? pe.dec[c.key] : null,
        from = pe ? pe.id : "";
      if (!v && /^(true|1|oui|vrai)$/i.test(c.valid0)) {
        v = "v";
        from = T("colonne valid du fichier", "valid column");
      } else if (!v && /^(false|0|non|faux)$/i.test(c.valid0)) {
        v = "r";
        from = T("colonne valid du fichier", "valid column");
      }
      if (!v) return;
      const pid = c.key.split("|")[0];
      const st0 = ivStatus(pid);
      env.dec[c.key] = v;
      n++;
      ivLog({
        Envoi: env.id,
        ID_etude: pid,
        Candidat_INSEE: c.inseeId,
        Action: v === "v" ? T("Validation reprise", "Validation reused") : T("Rejet repris", "Rejection reused"),
        Statut_avant: IV_ST()[st0],
        Statut_apres: IV_ST()[ivStatus(pid)],
        Confiance: c.conf,
        Date_deces_INSEE: ivISO(c.death),
        Detail: T(`décision reprise (${from})`, `reused (${from})`)
      });
    });
  Object.keys(D.byId).forEach(pid => ivSync(env, pid));
  if (n)
    toast(
      T(`${n} décision(s) déjà prise(s) reprise(s) : vérifiez-les au besoin (journal).`, `${n} earlier decision(s) reused.`),
      "info",
      8000
    );
}

/* ---------- 4. validation ---------- */
function ivStatus(id) {
  const env = ivEnv(IV.D && IV.D.env);
  const cs = (IV.D && IV.D.cands[id]) || [];
  if (!cs.length) return "none";
  if (cs.some(c => env.dec[c.key] === "v")) return "valid";
  if (cs.every(c => env.dec[c.key] === "r")) return "rejected";
  return "review";
}
const ivValidated = id => {
  const env = ivEnv(IV.D.env);
  return (IV.D.cands[id] || []).find(c => env.dec[c.key] === "v") || null;
};
const ivBest = id => {
  const cs = IV.D.cands[id] || [];
  return cs.length ? cs[0].conf : null;
};
function ivSync(env, id) {
  const v = ivValidated(id);
  const st = ivStatus(id);
  if (v)
    env.val[id] = {
      i: v.inseeId,
      dd: ivISO(v.death),
      city: v.deathCity,
      dep: v.deathDep,
      age: v.deathAge,
      src: v.source,
      conf: v.conf,
      delay: v.delay
    };
  else delete env.val[id];
  env.st = env.st || {};
  env.st[id] = st;
}
async function ivSession() {
  if (IV.session) return true;
  const who = ivPorteur();
  if (!who) {
    toast(
      T(
        "Renseignez le porteur du projet dans la fiche (onglet Projet) : la validation est faite en son nom.",
        "Fill in the project lead first."
      ),
      "warn",
      8000
    );
    return false;
  }
  const ok = await modal(
    T("Validation des décès", "Death validation"),
    `<p>${T(`La validation est faite par le <b>porteur du projet</b> : <b>${esc(who)}</b>. Chaque décision sera inscrite au journal à son nom, avec la date et l'heure.`, `Validation is done by the project lead: <b>${esc(who)}</b>.`)}</p><p class="small muted">${T("Si ce n'est pas vous, fermez cette fenêtre : le porteur se modifie dans la fiche du projet (onglet Projet).", "If this is not you, close this window.")}</p>`,
    [
      { label: T("Annuler", "Cancel"), value: false },
      { label: T(`Je suis ${who}, je valide`, `I am ${who}`), value: true, primary: true }
    ]
  );
  if (!ok) return false;
  IV.session = true;
  ivLog({
    Envoi: IV.D ? IV.D.env : ivState().cur,
    Action: T("Début de séance de validation", "Validation session started"),
    Detail: T(`par le porteur du projet (${who}), attesté à l'écran`, `by the project lead (${who})`)
  });
  return true;
}
async function ivAct(id, fn, action, extra = {}) {
  if (!(await ivSession())) return;
  const env = ivEnv(IV.D.env);
  const st0 = ivStatus(id);
  const before = { ...env.dec };
  fn(env);
  const ch = (IV.D.cands[id] || []).filter(c => before[c.key] !== env.dec[c.key]);
  ivSync(env, id);
  const st1 = ivStatus(id);
  const v = ivValidated(id);
  if (!ch.length && st0 === st1) {
    ivAfter(id, extra.stay);
    return;
  }
  ivLog({
    Envoi: env.id,
    ID_etude: id,
    Candidat_INSEE: extra.c ? extra.c.inseeId : ch.map(c => c.inseeId).join(" "),
    Action: action,
    Statut_avant: IV_ST()[st0],
    Statut_apres: IV_ST()[st1],
    Confiance: extra.c ? extra.c.conf : "",
    Date_deces_INSEE: v ? ivISO(v.death) : "",
    Detail: extra.detail || (ch.length > 1 ? T(`${ch.length} candidat(s) modifié(s)`, `${ch.length} candidates changed`) : "")
  });
  ivAfter(id, extra.stay);
}
function ivDecide(id, key, val) {
  const c = (IV.D.cands[id] || []).find(x => x.key === key);
  return ivAct(
    id,
    env => {
      const cs = IV.D.cands[id] || [];
      if (val === "v")
        cs.forEach(x => {
          env.dec[x.key] = x.key === key ? "v" : "r";
        });
      else if (val === "r") env.dec[key] = "r";
      else delete env.dec[key];
    },
    val === "v" ? T("Validé", "Validated") : val === "r" ? T("Rejeté", "Rejected") : T("Décision annulée", "Decision undone"),
    {
      c,
      stay: !val,
      detail: val === "v" && (IV.D.cands[id] || []).length > 1 ? T("autres candidats rejetés", "other candidates rejected") : ""
    }
  );
}
const ivRejectAll = id =>
  ivAct(
    id,
    env =>
      (IV.D.cands[id] || []).forEach(c => {
        env.dec[c.key] = "r";
      }),
    T("Aucun ne correspond", "None matches")
  );
const ivResetP = id =>
  ivAct(
    id,
    env =>
      (IV.D.cands[id] || []).forEach(c => {
        delete env.dec[c.key];
      }),
    T("Réinitialisé", "Reset"),
    { stay: true }
  );
async function ivBulk(kind) {
  if (!IV.D || !(await ivSession())) return;
  const env = ivEnv(IV.D.env);
  const all = Object.values(IV.D.cands)
    .flat()
    .filter(c => !env.dec[c.key]);
  const L = kind === "weak" ? all.filter(c => c.conf === "Faible") : all.filter(c => c.delay !== null && c.delay < 0);
  if (!L.length) {
    toast(
      kind === "weak"
        ? T("Aucun candidat « Faible » non décidé.", "No undecided low candidate.")
        : T("Aucun décès antérieur à la date de référence non décidé.", "No undecided death before the reference date."),
      "info"
    );
    return;
  }
  const lab =
    kind === "weak"
      ? T(`Rejeter ${L.length} candidat(s) de confiance « Faible » (date de naissance discordante) ?`, `Reject ${L.length} low candidates?`)
      : T(
          `Rejeter ${L.length} candidat(s) décédé(s) avant la date de référence ?`,
          `Reject ${L.length} candidates who died before the reference date?`
        );
  if (
    !(await modal(
      T("Action groupée", "Bulk action"),
      `<p>${lab}</p><p class="small muted">${T("Chaque rejet est inscrit au journal.", "Each rejection is logged.")}</p>`,
      [
        { label: T("Annuler", "Cancel"), value: false },
        { label: T("Rejeter", "Reject"), value: true, primary: true }
      ]
    ))
  )
    return;
  const act =
    kind === "weak"
      ? T("Rejet groupé (confiance faible)", "Bulk rejection (low)")
      : T("Rejet groupé (décès antérieur à la référence)", "Bulk rejection (death before reference)");
  L.forEach(c => {
    const pid = c.key.split("|")[0];
    const st0 = ivStatus(pid);
    env.dec[c.key] = "r";
    ivSync(env, pid);
    ivLog({
      Envoi: env.id,
      ID_etude: pid,
      Candidat_INSEE: c.inseeId,
      Action: act,
      Statut_avant: IV_ST()[st0],
      Statut_apres: IV_ST()[ivStatus(pid)],
      Confiance: c.conf,
      Date_deces_INSEE: ""
    });
  });
  IV.UI.sel = null;
  renderInsee();
  toast(T(`${L.length} candidat(s) rejeté(s).`, `${L.length} rejected.`), "ok");
}
function ivComment(id, v) {
  const env = ivEnv(IV.D.env);
  const old = env.com[id] || "";
  if (old === v) return;
  if (v) env.com[id] = v;
  else delete env.com[id];
  ivLog({
    Envoi: env.id,
    ID_etude: id,
    Action: T("Commentaire", "Comment"),
    Statut_avant: IV_ST()[ivStatus(id)],
    Statut_apres: IV_ST()[ivStatus(id)],
    Detail: v
  });
}
function ivFiltered() {
  const q = ivN(IV.UI.q),
    qr = IV.UI.q.trim();
  const D = IV.D;
  let a = D.cohort.filter(p => {
    const st = ivStatus(p.id);
    if (IV.UI.filter === "cand" && st === "none") return false;
    if (IV.UI.filter !== "all" && IV.UI.filter !== "cand" && st !== IV.UI.filter) return false;
    if (q || qr) {
      const hay = ivN(p.nom + " " + p.prenom + " " + p.id);
      if (!(hay.includes(q) || String(p.ddnRaw).includes(qr) || p.id.includes(qr) || p.ref.includes(qr))) return false;
    }
    return true;
  });
  if (IV.UI.sort === "conf") a.sort((x, y) => (IV_RANK[ivBest(y.id)] || 0) - (IV_RANK[ivBest(x.id)] || 0) || x.line - y.line);
  else if (IV.UI.sort === "chir") a.sort((x, y) => (x.chir ? x.chir.t : 9e15) - (y.chir ? y.chir.t : 9e15) || x.line - y.line);
  else a.sort((x, y) => x.line - y.line);
  return a;
}
function ivCounts() {
  const c = { all: IV.D.cohort.length, cand: 0, review: 0, valid: 0, rejected: 0, none: 0 };
  IV.D.cohort.forEach(p => {
    const s = ivStatus(p.id);
    c[s]++;
    if (s !== "none") c.cand++;
  });
  return c;
}
/** Synthèse post-référence : décès ≤ J30, J90, 1 an parmi les patients dont le recul (jusqu'à la date de point) suffit. */
function ivPostop(point) {
  const pt = point ? Date.parse(point + "T00:00:00Z") : null;
  const o = { deaths: [], noRef: 0, neg: 0, h: {} };
  [30, 90, 365].forEach(h => (o.h[h] = { d: 0, n: 0 }));
  IV.D.cohort.forEach(p => {
    const v = ivValidated(p.id);
    const st = ivStatus(p.id);
    if (v) {
      o.deaths.push({ p, v });
      if (v.delay === null) o.noRef++;
      else if (v.delay < 0) o.neg++;
    }
    if (!p.chir || st === "review") return;
    [30, 90, 365].forEach(h => {
      if (v && v.delay !== null && v.delay >= 0 && v.delay <= h) {
        o.h[h].d++;
        o.h[h].n++;
      } else if (v && v.delay !== null && v.delay > h) o.h[h].n++;
      else if (!v && pt && (pt - p.chir.t) / IV_DAY >= h) o.h[h].n++;
    });
  });
  o.deaths.sort((a, b) => (a.v.delay ?? 9e9) - (b.v.delay ?? 9e9));
  return o;
}

/* ---------- 5. intégration aux données : nouvelle version ---------- */
const IV_COLS = [
  "Statut_vital_INSEE",
  "Deces_INSEE",
  "Date_deces_INSEE",
  "Date_point_INSEE",
  "Suivi_INSEE_j",
  "Delai_deces_INSEE_j",
  "Deces_J30_INSEE",
  "Deces_J90_INSEE",
  "Deces_1an_INSEE"
];
function ivDicoEntries(env, point) {
  const src = `INSEE, fichier des personnes décédées (deces.matchid.io), envoi ${env.id}`;
  const ref = env.refCol
    ? `${env.table}.${env.refCol}`
    : env.refFile
      ? T("date de référence du fichier d'identité", "identity-file reference date")
      : "";
  return {
    Statut_vital_INSEE: [
      T("Statut vital (INSEE)", "Vital status (INSEE)"),
      "nominale",
      T(
        "« Décédé (INSEE) » si un candidat a été validé ; « Non retrouvé au fichier des décès » si aucun candidat ou tous rejetés ; « À revoir » si la validation n'est pas terminée ; « Non recherché » si le patient n'a pas été envoyé (identité incomplète).",
        "Vital status"
      )
    ],
    Deces_INSEE: [
      T("Décès retrouvé au fichier INSEE (1 = oui)", "Death found (1 = yes)"),
      "binaire",
      T(`1 si décès validé, 0 si non retrouvé à la date de point (${point}), vide si à revoir ou non recherché.`, "1/0")
    ],
    Date_deces_INSEE: [
      T("Date de décès (INSEE)", "Date of death (INSEE)"),
      "date",
      T("Date de décès du candidat validé.", "Validated death date")
    ],
    Date_point_INSEE: [
      T("Date de point du statut vital", "Vital status cut-off date"),
      "date",
      T("Fin du mois du dernier fichier INSEE consulté par matchID (modifiable à l'intégration).", "End of the last INSEE monthly file")
    ],
    Suivi_INSEE_j: [
      T("Durée de suivi du statut vital (jours)", "Vital status follow-up (days)"),
      "continue",
      T(
        `Du ${ref || "point de départ"} au décès, ou à la date de point si non retrouvé. Avec Deces_INSEE, sert à la survie (Kaplan-Meier, Cox).`,
        "Follow-up"
      )
    ],
    Delai_deces_INSEE_j: [
      T("Délai jusqu'au décès (jours)", "Time to death (days)"),
      "continue",
      T(`Date de décès − ${ref || "date de référence"} ; négatif si le décès validé est antérieur (à vérifier).`, "Time to death")
    ],
    Deces_J30_INSEE: [
      T("Décès à J30 (INSEE)", "Death at D30 (INSEE)"),
      "binaire",
      T(
        "1 si décès ≤ 30 j après la référence ; 0 si vivant avec au moins 30 j de recul (ou décès plus tardif) ; vide si recul insuffisant, référence manquante ou statut inconnu.",
        "D30"
      )
    ],
    Deces_J90_INSEE: [T("Décès à J90 (INSEE)", "Death at D90 (INSEE)"), "binaire", T("Comme Deces_J30_INSEE, à 90 jours.", "D90")],
    Deces_1an_INSEE: [T("Décès à 1 an (INSEE)", "Death at 1 year (INSEE)"), "binaire", T("Comme Deces_J30_INSEE, à 365 jours.", "1 year")]
  };
}
function ivValues(env, p, point) {
  const id = String(p.id);
  const pt = Date.parse(point + "T00:00:00Z");
  const st = env.st ? env.st[id] : null;
  const v = env.val[id];
  const sent = p.sent;
  const ref = p.ref ? p.ref.t : null;
  const o = Object.fromEntries(IV_COLS.map(c => [c, null]));
  o.Date_point_INSEE = point;
  if (!sent) {
    o.Statut_vital_INSEE = T("Non recherché", "Not searched");
    o.Date_point_INSEE = null;
    return o;
  }
  if (!st || st === "review") {
    o.Statut_vital_INSEE = T("À revoir", "To review");
    return o;
  }
  if (v && v.dd) {
    const dt = Date.parse(v.dd + "T00:00:00Z");
    o.Statut_vital_INSEE = T("Décédé (INSEE)", "Deceased (INSEE)");
    o.Deces_INSEE = 1;
    o.Date_deces_INSEE = v.dd;
    if (ref !== null) {
      const dl = Math.round((dt - ref) / IV_DAY);
      o.Delai_deces_INSEE_j = dl;
      o.Suivi_INSEE_j = dl < 0 ? null : dl;
      [
        [30, "Deces_J30_INSEE"],
        [90, "Deces_J90_INSEE"],
        [365, "Deces_1an_INSEE"]
      ].forEach(([h, c]) => {
        o[c] = dl < 0 ? null : dl <= h ? 1 : 0;
      });
    }
    return o;
  }
  o.Statut_vital_INSEE = T("Non retrouvé au fichier des décès", "Not found in the death file");
  o.Deces_INSEE = 0;
  if (ref !== null) {
    const fu = Math.round((pt - ref) / IV_DAY);
    o.Suivi_INSEE_j = fu >= 0 ? fu : null;
    [
      [30, "Deces_J30_INSEE"],
      [90, "Deces_J90_INSEE"],
      [365, "Deces_1an_INSEE"]
    ].forEach(([h, c]) => {
      o[c] = fu >= h ? 0 : null;
    });
  }
  return o;
}
async function ivIntegrate() {
  const env = ivEnv();
  if (!env) return;
  const t = P.tables[env.table];
  if (!t) {
    toast(T(`La table ${env.table} n'existe pas dans la version active des données.`, "Table missing in the active version."), "err", 8000);
    return;
  }
  if (!(await ivSession())) return;
  const n = Object.keys(env.map).length;
  const st = env.st || {};
  const nRev = Object.values(env.map).filter(id => !st[id] || st[id] === "review").length;
  const nDec = Object.keys(env.val).length;
  const last = (env.resultats[env.resultats.length - 1] || {}).dernierFichierINSEE || "";
  const pt0 = ivPoint(last) || nowISO().slice(0, 10);
  const nv = dvNext();
  const body = `<p>${T(`Une nouvelle version des données <b>${nv}</b> va être créée à partir de la version active <b>${esc(dvCur())}</b> : la table <b>${esc(env.table)}</b> reçoit les colonnes du statut vital (${IV_COLS.map(c => `<code>${c}</code>`).join(", ")}). ${esc(dvCur())} reste disponible (Mes projets).`, `A new data version <b>${nv}</b> will be created with the vital status columns.`)}</p>
    <div class="kpis"><div class="k"><b>${n}</b><span>${T("patients envoyés", "sent")}</span></div><div class="k"><b>${nDec}</b><span>${T("décès validés", "validated deaths")}</span></div><div class="k"><b>${nRev}</b><span>${T("à revoir", "to review")}</span></div><div class="k"><b>${env.exclus.length}</b><span>${T("non recherchés", "not searched")}</span></div></div>
    ${nRev ? `<p class="iv-err">${T(`${nRev} patient(s) restent à revoir (ou leur résultat n'a pas été chargé) : leur statut sera « À revoir », sans valeur pour les indicateurs de décès.`, `${nRev} patient(s) still to review.`)}</p>` : ""}
    <label>${T("Date de point (statut vital connu jusqu'à cette date)", "Cut-off date")}<input type="date" id="iv-pt" value="${pt0}"></label><p class="small muted">${T(`Par défaut : fin du mois du dernier fichier INSEE interrogé (${esc(last || "inconnu")}). Les décès sont enregistrés par l'INSEE avec quelques semaines de délai : en cas de doute, avancez la date de point.`, "Default: end of the last INSEE file month.")}</p>
    <label>${T("Libellé de la version", "Version label")}<input id="iv-lab" value="${esc(T(`Statut vital INSEE (envoi ${env.id}, fichier ${last || "?"})`, `INSEE vital status (${env.id})`))}"></label>`;
  const ok = await modal(T("Ajouter le statut vital aux données", "Add the vital status to the data"), body, [
    { label: T("Annuler", "Cancel"), value: false },
    {
      label: T(`Créer ${nv}`, `Create ${nv}`),
      value: ov => ({ pt: ov.querySelector("#iv-pt").value, lab: ov.querySelector("#iv-lab").value }),
      primary: true
    }
  ]);
  if (!ok) return;
  const point = /^\d{4}-\d{2}-\d{2}$/.test(ok.pt) ? ok.pt : pt0;
  const lab = String(ok.lab || "").trim() || "Statut vital INSEE";
  const key = t.key || P.cle;
  const refRow = r => {
    if (env.refCol && t.cols.includes(env.refCol)) return ivDate(r[env.refCol], env.fmt);
    if (env.refFile) return ivDate(env.refFile[String(r[key] ?? "").trim()], "dmy");
    return null;
  };
  const rows = t.rows.map(r => ({ ...r }));
  const cols = [...t.cols];
  IV_COLS.forEach(c => {
    if (!cols.includes(c)) cols.push(c);
  });
  const sent = new Set(Object.values(env.map));
  let nD = 0;
  rows.forEach(r => {
    const id = isMissing(r[key]) ? "" : String(r[key]).trim();
    const rf = refRow(r);
    const vals = ivValues(env, { id, ref: rf && rf.t ? rf : null, sent: sent.has(id) }, point);
    Object.assign(r, vals);
    if (vals.Deces_INSEE === 1) nD++;
  });
  const id = dvApply({ [env.table]: { rows, cols } }, [`INSEE ${env.id} (${last || "?"})`], lab, {}, { ok: [], conflit: [] }, [], []);
  const DE = ivDicoEntries(env, point);
  for (const [c, [lib, nat, rule]] of Object.entries(DE)) {
    const d =
      dico(env.table, c) ||
      (P.dico.push(
        Object.fromEntries(
          DICO_COLS.map(k => [k, null]).concat([
            ["Feuille", env.table],
            ["Variable", c]
          ])
        )
      ),
      reindexDico(),
      dico(env.table, c));
    Object.assign(d, {
      Libelle_FR: lib,
      Nature: nat,
      Type: nat === "continue" || nat === "binaire" ? "Nombre" : nat === "date" ? "Date" : "Texte",
      Unite: /_j$/.test(c) ? "jours" : null,
      Statut: "Dérivée",
      Source: "INSEE (matchID)",
      Regle_derivation: rule,
      Valeurs_autorisees: nat === "binaire" ? "0|1" : null
    });
  }
  reindexDico();
  Object.entries(env.val).forEach(([pid, v]) =>
    P.log.push({
      Date: nowISO(),
      Table: env.table,
      Cle: pid,
      Variable: "Date_deces_INSEE",
      Ancienne_valeur: "",
      Nouvelle_valeur: v.dd,
      Source: T(`Statut vital INSEE, envoi ${env.id} (${id})`, `INSEE vital status ${env.id} (${id})`),
      Note: T(
        `candidat INSEE ${v.i}, fichier ${v.src || "?"}, confiance ${v.conf || "?"}, validé par ${ivPorteur()}`,
        `INSEE candidate ${v.i}`
      )
    })
  );
  env.integre.push({ version: id, d: nowISO(), point, deces: nD, aRevoir: nRev });
  ivLog({
    Envoi: env.id,
    Action: T("Intégration aux données", "Added to the data"),
    Detail: T(
      `version ${id} (« ${lab} ») ; date de point ${point} ; ${nD} décès ; ${nRev} à revoir ; ${env.exclus.length} non recherché(s)`,
      `version ${id}`
    )
  });
  ficheEvent(
    T(
      `Statut vital INSEE (envoi ${env.id}) ajouté aux données : version ${id}, ${nD} décès, date de point ${point}`,
      `INSEE vital status added: ${id}`
    )
  );
  toast(
    T(`Version ${id} créée : colonnes du statut vital ajoutées à ${env.table}, documentées au dictionnaire.`, `Version ${id} created.`),
    "ok",
    9000
  );
  updateNav();
  renderInsee();
}

/* ---------- exports ---------- */
const ivJournalCSV = () => csvOf(ivState().journal, IV_JCOLS);
async function ivExportCohort() {
  const env = ivEnv(IV.D.env);
  const lb = IV_ST();
  const H = [
    "ID_etude",
    "REF_DATAR",
    "nom",
    "prenoms",
    "sexe",
    "date_naissance",
    "date_reference",
    "statut",
    "deces",
    "date_deces",
    "lieu_deces",
    "departement_deces",
    "age_deces",
    "delai_j",
    "insee_id",
    "insee_nom",
    "insee_prenoms",
    "insee_date_naissance",
    "insee_fichier",
    "nb_candidats",
    "commentaire"
  ];
  const out = [H.join(";")];
  IV.D.cohort.forEach(p => {
    const st = ivStatus(p.id),
      v = ivValidated(p.id),
      cs = IV.D.cands[p.id] || [];
    out.push(
      [
        p.id,
        p.ref,
        p.nom,
        p.prenom,
        p.sexe,
        p.ddnRaw,
        p.chir ? ivFR(p.chir) : p.chirRaw,
        lb[st],
        st === "valid" ? 1 : st === "review" ? "" : 0,
        v ? ivFR(v.death) : "",
        v ? v.deathCity : "",
        v ? v.deathDep : "",
        v ? v.deathAge : "",
        v && v.delay !== null ? v.delay : "",
        v ? v.inseeId : "",
        v ? v.last : "",
        v ? v.first : "",
        v ? ivFR(v.birth) : "",
        v ? v.source : "",
        cs.length,
        env.com[p.id] || ""
      ]
        .map(ivCsvQ)
        .join(";")
    );
  });
  await download(
    `CONFIDENTIEL_INSEE_statut_vital_${pfSafe(projName())}_${env.id}_${nowISO().slice(0, 10)}.csv`,
    "﻿" + out.join("\r\n"),
    "text/csv;charset=utf-8"
  );
  ivLog({ Envoi: env.id, Action: T("Export de la cohorte avec statut vital (nominatif)", "Cohort export (identifying)") });
}
async function ivExportMatchid() {
  const env = ivEnv(IV.D.env);
  const t = IV.R.tb,
    sep = t.sep,
    h = t.header;
  const s = h.indexOf("sourceLineNumber");
  const iv = h.lastIndexOf("valid"),
    ic = h.lastIndexOf("checked"),
    iid = h.findIndex((x, k) => x === "id" && k > s);
  const q = v => {
    v = String(v ?? "");
    return v.includes(sep) || v.includes('"') || /^0\d/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  const out = [iv < 0 ? t.lines[0] + sep + "valid" + sep + "checked" : t.lines[0]];
  t.rows.forEach((r, k) => {
    const pid = env.map[ivRef(env.id, +r[s])];
    const key = pid && (r[iid] || "").trim() ? pid + "|" + r[iid].trim() : null;
    const d = key ? env.dec[key] : null;
    const valid = d === "v" ? "true" : d === "r" ? "false" : "",
      checked = d ? "true" : "";
    if (iv < 0) {
      out.push(t.lines[k + 1] + sep + valid + sep + checked);
      return;
    }
    if (!key) {
      out.push(t.lines[k + 1]);
      return;
    }
    const f = [...r];
    f[iv] = valid;
    if (ic >= 0) f[ic] = checked;
    out.push(f.map(q).join(sep));
  });
  await download(`CONFIDENTIEL_INSEE_resultat_valide_${env.id}_${nowISO().slice(0, 10)}.csv`, out.join("\r\n"), "text/csv;charset=utf-8");
  ivLog({ Envoi: env.id, Action: T("Export du fichier matchID validé (nominatif)", "Validated matchID export") });
}

/* ---------- rendu ---------- */
function ivCell(val, res) {
  return `<span class="${ivCls(res)}">${esc(val)}</span>${res && res !== "exact" ? `<span class="iv-tag ${ivCls(res)}">${IV_LBL()[res]}</span>` : ""}`;
}
function ivDelayTxt(c, p) {
  if (!c.death) return "—";
  if (c.delay === null)
    return `<span class="small muted">${p.chirRaw ? T("date de référence : ", "reference: ") + esc(p.chirRaw) : T("pas de date de référence", "no reference date")}</span>`;
  const neg = c.delay < 0,
    mo = fmtN(Math.abs(c.delay) / 30.44, 1);
  return `<b class="${neg ? "iv-err" : ""}">${neg ? "" : "J+"}${c.delay} j</b> <span class="small muted">(${neg ? "− " : ""}${mo} ${T("mois", "months")})</span>${neg ? `<div class="small iv-err">${T("décès avant la date de référence", "death before the reference date")}</div>` : ""}`;
}
function ivDetailHTML() {
  const D = IV.D;
  const p = D.byId[IV.UI.sel];
  if (!p) return `<p class="muted">${T("Sélectionnez un patient.", "Select a patient.")}</p>`;
  const env = ivEnv(D.env);
  const cs = D.cands[p.id] || [],
    st = ivStatus(p.id);
  const sexL = s => (s === "M" ? T("Homme", "Male") : s === "F" ? T("Femme", "Female") : esc(s || "—"));
  let notes = "";
  if (p.dups.length)
    notes += `<p class="iv-note">${T(`Identité présente plusieurs fois dans l'envoi (identifiants ${[p.id, ...p.dups].map(esc).join(", ")}) : deux séjours du même patient ?`, "Identity present several times.")}</p>`;
  if (!p.chir)
    notes += `<p class="iv-note info">${T(`Pas de date de référence exploitable (« ${esc(p.chirRaw || "vide")} ») : le délai ne peut pas être calculé.`, "No usable reference date.")}</p>`;
  if (!p.ddn)
    notes += `<p class="iv-note iv-err">${T(`Date de naissance non reconnue (« ${esc(p.ddnRaw)} »).`, "Unreadable date of birth.")}</p>`;
  if (p.absent)
    notes += `<p class="iv-note info">${T(`Identifiant absent de la table ${esc(env.table)} dans la version active.`, "ID missing from the active version.")}</p>`;
  if (cs.length && cs.every(c => c.conf === "Faible"))
    notes += `<p class="iv-note info">${T("Homonymes de nom uniquement : aucun candidat ne partage la date de naissance.", "Name homonyms only.")}</p>`;
  let body;
  if (!cs.length)
    body = `<div class="iv-nocand">${T("Aucun candidat retourné par l'appariement INSEE pour ce patient : il sera intégré comme <b>non retrouvé au fichier des décès</b> (vivant présumé à la date de point).", "No candidate: will be <b>not found in the death file</b>.")}</div>`;
  else {
    const cc = c => (env.dec[c.key] === "v" ? "iv-cv" : env.dec[c.key] === "r" ? "iv-cr" : "");
    const CF = IV_CONF();
    const head = cs
      .map(
        (
          c,
          i
        ) => `<th class="${cc(c)}"><div>${T("Candidat", "Candidate")} ${i + 1} <span class="iv-b iv-${c.conf}">${CF[c.conf]}</span>${env.dec[c.key] === "v" ? ` <span class="pill ok">${T("validé", "validated")}</span>` : env.dec[c.key] === "r" ? ` <span class="pill err">${T("rejeté", "rejected")}</span>` : ""}</div>
      <div class="iv-acts">${env.dec[c.key] === "v" ? `<button class="btn xs" data-iva="undo" data-k="${esc(c.key)}">${T("Annuler", "Undo")}</button>` : `<button class="btn xs iv-okb" data-iva="v" data-k="${esc(c.key)}" title="${T("Touche", "Key")} ${i + 1}">✓ ${T("Valider", "Validate")}</button>`}${env.dec[c.key] === "r" ? `<button class="btn xs" data-iva="undo" data-k="${esc(c.key)}">${T("Annuler", "Undo")}</button>` : `<button class="btn xs iv-kob" data-iva="r" data-k="${esc(c.key)}">✕ ${T("Rejeter", "Reject")}</button>`}</div></th>`
      )
      .join("");
    const R = (l, c0, fn) =>
      `<tr><th scope="row">${l}</th><td class="iv-c0">${c0}</td>${cs.map(c => `<td class="${cc(c)}">${fn(c)}</td>`).join("")}</tr>`;
    body = `<div class="scroll"><table class="data iv-cmp"><thead><tr><th></th><th class="iv-c0">${T("Patient (envoi)", "Patient (sent)")}<div class="small muted">${esc(p.ref)}</div></th>${head}</tr></thead><tbody>
      ${R(T("Nom", "Name"), esc(p.nom), c => ivCell(c.last, c.cLast))}${R(T("Prénom(s)", "First name(s)"), esc(p.prenom), c => ivCell(c.first, c.cFirst))}
      ${R(T("Date de naissance", "Date of birth"), `<span class="code">${esc(p.ddn ? ivFR(p.ddn) : p.ddnRaw)}</span>`, c => `<span class="code">${ivCell(ivFR(c.birth), c.cDob)}</span>`)}
      ${R(T("Sexe", "Sex"), sexL(p.sexe), c => (c.cSex ? ivCell(sexL(c.sex), c.cSex) : sexL(c.sex)))}
      ${R(T("Lieu de naissance", "Place of birth"), esc(p.lieu || "—"), c => esc(c.birthCity || "") + (c.birthDep ? ` <span class="small muted">(${esc(c.birthDep)})</span>` : "") + (c.birthCountry && c.birthCountry !== "France" ? ` <span class="small muted">${esc(c.birthCountry)}</span>` : ""))}
      ${R(T("Date de référence", "Reference date"), `<span class="code">${esc(p.chirRaw || "—")}</span>${p.age !== null ? ` <span class="small muted">(${p.age} ${T("ans", "y")})</span>` : ""}`, () => "")}
      ${R(T("Date de décès", "Date of death"), "", c => `<b class="code">${esc(ivFR(c.death))}</b>`)}${R(T("Délai référence → décès", "Reference → death"), "", c => ivDelayTxt(c, p))}
      ${R(T("Lieu de décès", "Place of death"), "", c => esc(c.deathCity || "") + (c.deathDep ? ` <span class="small muted">(${esc(c.deathDep)})</span>` : ""))}${R(T("Âge au décès", "Age at death"), "", c => (c.deathAge ? esc(c.deathAge) + " " + T("ans", "y") : "—"))}
      ${R(T("Score matchID", "matchID score"), "", c => `<span class="code">${c.score ?? "—"}</span>${c.multi > 1 ? ` <span class="small muted">${c.multi} ${T("homonymes", "homonyms")}</span>` : ""}`)}${R(T("Fichier INSEE", "INSEE file"), "", c => `<span class="small code">${esc(c.source)} · ${esc(c.inseeId)}</span>`)}
      </tbody></table></div>`;
  }
  return `<div class="iv-ph"><div><h3>${esc(p.nom)} ${esc(p.prenom)}</h3><div class="small muted">${T("Identifiant d'étude", "Study ID")} <b>${esc(p.id)}</b> · ${T("né(e) le", "born")} <b>${esc(p.ddn ? ivFR(p.ddn) : p.ddnRaw)}</b> · ${T("référence", "reference")} <b>${esc(p.chirRaw || "—")}</b> · <span class="pill ${st === "valid" ? "ok" : st === "review" ? "warn" : "muted"}">${IV_ST()[st]}</span></div></div>
    <div class="res-bar">${cs.length && st !== "rejected" ? `<button class="btn sm iv-kob" data-iva="rall" title="${T("Touche 0 ou X", "Key 0 or X")}">${T("Aucun ne correspond", "None matches")}</button>` : ""}${cs.length && st !== "review" ? `<button class="btn sm" data-iva="reset" title="${T("Touche U", "Key U")}">${T("Réinitialiser", "Reset")}</button>` : ""}<button class="btn sm" data-iva="next" title="${T("Touche N", "Key N")}">${T("Suivant à revoir →", "Next to review →")}</button></div></div>
    ${notes}${body}<label class="iv-com">${T("Commentaire (journal et export)", "Comment (log and export)")}<textarea id="iv-com" rows="2" placeholder="${T("ex. décès confirmé dans le dossier patient…", "e.g. death confirmed in the patient record…")}">${esc(env.com[p.id] || "")}</textarea></label>
    <p class="small muted iv-keys"><kbd>↑</kbd><kbd>↓</kbd> ${T("ou", "or")} <kbd>K</kbd><kbd>J</kbd> ${T("naviguer", "move")} · <kbd>1</kbd>…<kbd>9</kbd> ${T("valider le candidat n", "validate candidate n")} · <kbd>0</kbd>/<kbd>X</kbd> ${T("aucun ne correspond", "none matches")} · <kbd>U</kbd> ${T("réinitialiser", "reset")} · <kbd>N</kbd> ${T("suivant à revoir", "next to review")}</p>`;
}
function ivSummaryHTML() {
  const env = ivEnv(IV.D.env);
  const last = IV.D.lastSrc;
  const point = ivPoint(last);
  const o = ivPostop(point);
  const c = ivCounts();
  const dl = o.deaths
    .map(x => x.v.delay)
    .filter(d => d !== null && d >= 0)
    .sort((a, b) => a - b);
  const med = dl.length ? (dl.length % 2 ? dl[(dl.length - 1) / 2] : Math.round((dl[dl.length / 2 - 1] + dl[dl.length / 2]) / 2)) : null;
  const hh = h => `${o.h[h].d} / ${o.h[h].n}${o.h[h].n ? ` <span class="small muted">(${fmtPct(o.h[h].d, o.h[h].n)} %)</span>` : ""}`;
  return `<div class="iv-ph"><div><h3>${T("Synthèse de la mortalité", "Mortality summary")}</h3><div class="small muted">${T("Décès validés uniquement", "Validated deaths only")} · ${T("dernier fichier INSEE", "last INSEE file")} <b>${esc(last || "?")}</b> · ${T("date de point", "cut-off")} <b>${esc(point || "?")}</b></div></div><div class="res-bar"><button class="btn sm" id="iv-back">${T("← Retour à la validation", "← Back")}</button></div></div>
    ${c.review ? `<p class="iv-note">${T(`${c.review} patient(s) restent à revoir : chiffres provisoires (ils sont exclus des dénominateurs).`, `${c.review} still to review: provisional figures.`)}</p>` : ""}
    <div class="kpis"><div class="k"><b>${o.deaths.length}</b><span>${T("décès validés", "validated deaths")}</span></div><div class="k"><b>${hh(30)}</b><span>${T("décès ≤ J30 / patients avec ≥ 30 j de recul", "deaths ≤ D30 / patients with ≥ 30 d follow-up")}</span></div><div class="k"><b>${hh(90)}</b><span>${T("≤ J90 / recul ≥ 90 j", "≤ D90")}</span></div><div class="k"><b>${hh(365)}</b><span>${T("≤ 1 an / recul ≥ 1 an", "≤ 1 year")}</span></div><div class="k"><b>${med !== null ? med + " j" : "—"}</b><span>${T("délai médian référence → décès", "median time to death")}</span></div><div class="k"><b>${o.noRef}</b><span>${T("décès sans date de référence", "deaths without reference date")}</span></div></div>
    ${o.neg ? `<p class="iv-note iv-err">${T(`${o.neg} décès validé(s) antérieur(s) à la date de référence : à vérifier.`, `${o.neg} validated death(s) before the reference date.`)}</p>` : ""}
    <p class="small muted">${T("Le dénominateur ne compte que les patients dont le recul jusqu'à la date de point couvre l'horizon (ou décédés avant) : un patient opéré il y a moins d'un an n'entre pas dans le taux à 1 an. Pour l'analyse, préférez la survie (Kaplan-Meier) avec Suivi_INSEE_j et Deces_INSEE, créés à l'intégration.", "Denominators only include patients with enough follow-up.")}</p>
    <div class="scroll"><table class="data"><thead><tr><th>${T("Patient", "Patient")}</th><th>${T("Identifiant", "ID")}</th><th>${T("Référence", "Reference")}</th><th>${T("Décès", "Death")}</th><th>${T("Délai", "Delay")}</th><th>${T("Lieu de décès", "Place of death")}</th></tr></thead><tbody>
    ${o.deaths.length ? o.deaths.map(({ p, v }) => `<tr data-ivp="${esc(p.id)}" style="cursor:pointer"><td><b>${esc(p.nom)}</b> ${esc(p.prenom)}</td><td>${esc(p.id)}</td><td class="code">${esc(p.chirRaw || "—")}</td><td class="code">${esc(ivFR(v.death))}</td><td>${v.delay !== null ? `<span class="${v.delay < 0 ? "iv-err" : ""}">${v.delay} j</span>` : "—"}</td><td>${esc(v.deathCity)} ${v.deathDep ? `<span class="small muted">(${esc(v.deathDep)})</span>` : ""}</td></tr>`).join("") : `<tr><td colspan="6" class="muted">${T("Aucun décès validé pour l'instant.", "No validated death yet.")}</td></tr>`}</tbody></table></div>
    <p class="small muted">${T(`Envoi ${env.id} : ${env.n} patient(s) envoyé(s), ${env.exclus.length} non recherché(s) (identité incomplète).`, `Submission ${env.id}.`)}</p>`;
}
function ivValidHTML() {
  const D = IV.D;
  const c = ivCounts();
  const pct = c.cand ? Math.round((100 * (c.cand - c.review)) / c.cand) : 100;
  const arr = ivFiltered();
  if (IV.UI.sel === null || !arr.some(p => p.id === IV.UI.sel))
    IV.UI.sel = arr.length ? arr[0].id : IV.UI.view === "detail" ? null : IV.UI.sel;
  const TB = [
    ["review", T("À revoir", "To review")],
    ["valid", T("Validés", "Validated")],
    ["rejected", T("Rejetés", "Rejected")],
    ["cand", T("Avec candidat", "With candidate")],
    ["none", T("Sans candidat", "No candidate")],
    ["all", T("Tous", "All")]
  ];
  const CF = IV_CONF();
  const env = ivEnv(D.env);
  const list = arr.length
    ? arr
        .map(p => {
          const st = ivStatus(p.id),
            cs = D.cands[p.id] || [],
            v = ivValidated(p.id);
          const right =
            st === "valid"
              ? `<span class="pill ok">${v.delay !== null ? "J+" + v.delay : "†"}</span>`
              : cs.length
                ? `<span class="iv-b iv-${cs[0].conf}">${CF[cs[0].conf]}</span>`
                : "";
          return `<li class="${IV.UI.sel === p.id ? "on" : ""}" data-ivp="${esc(p.id)}" tabindex="0"><span class="iv-dot iv-${st}" title="${IV_ST()[st]}"></span><span class="iv-li"><b>${esc(p.nom)} ${esc(p.prenom)}</b><span class="small muted">${esc(p.id)} · ${T("né(e)", "b.")} ${esc(p.ddn ? ivFR(p.ddn) : p.ddnRaw)} · ${T("réf.", "ref.")} ${esc(p.chirRaw || "—")}${cs.length ? ` · ${cs.length} ${T("cand.", "cand.")}` : ""}</span></span>${right}</li>`;
        })
        .join("")
    : `<li class="muted" style="cursor:default">${IV.UI.filter === "review" ? T("Plus rien à revoir. Consultez la synthèse, puis ajoutez le statut vital aux données (étape 5).", "Nothing left to review.") : T("Aucun patient.", "No patient.")}</li>`;
  return `${(IV.R.W || []).length ? `<div class="card warnd">${IV.R.W.map(w => `<p class="${w.sev === "err" ? "iv-err" : "small"}">${w.t}</p>`).join("")}</div>` : ""}
    <div class="kpis"><div class="k"><b>${c.all}</b><span>${T("patients envoyés", "patients sent")}</span></div><div class="k"><b>${c.cand}</b><span>${T("avec ≥ 1 candidat", "with ≥ 1 candidate")}</span></div><div class="k"><b>${c.review}</b><span>${T("à revoir", "to review")} · ${pct} % ${T("traité", "done")}</span><span class="mbar"><i style="width:${pct}%"></i></span></div><div class="k"><b>${c.valid}</b><span>${T("décès validés", "validated deaths")}</span></div><div class="k"><b>${c.rejected}</b><span>${T("candidats tous rejetés", "all rejected")}</span></div></div>
    <div class="toolbar"><div class="seg" role="group" aria-label="${T("Filtre", "Filter")}">${TB.map(([k, l]) => `<button data-ivf="${k}" class="${IV.UI.filter === k ? "on" : ""}">${l} <b>${c[k]}</b></button>`).join("")}</div>
      <input id="iv-q" type="search" placeholder="${T("Rechercher (nom, identifiant, date)", "Search")}" value="${esc(IV.UI.q)}" aria-label="${T("Rechercher", "Search")}"><select id="iv-sort" aria-label="${T("Tri", "Sort")}"><option value="conf" ${IV.UI.sort === "conf" ? "selected" : ""}>${T("Tri : confiance", "Sort: confidence")}</option><option value="line" ${IV.UI.sort === "line" ? "selected" : ""}>${T("Tri : ordre d'envoi", "Sort: submission order")}</option><option value="chir" ${IV.UI.sort === "chir" ? "selected" : ""}>${T("Tri : date de référence", "Sort: reference date")}</option></select>
      <button class="btn sm" id="iv-bw">${T("Rejeter les « Faible »", "Reject low")}</button><button class="btn sm" id="iv-bb">${T("Rejeter les décès antérieurs à la référence", "Reject deaths before reference")}</button><button class="btn sm ${IV.UI.view === "summary" ? "pri" : ""}" id="iv-sum">${T("Synthèse", "Summary")}</button>
      <button class="btn sm" id="iv-xc">${T("Exporter la cohorte (CSV nominatif)", "Export cohort (identifying CSV)")}</button><button class="btn sm" id="iv-xm">${T("Exporter le fichier matchID validé", "Export validated matchID file")}</button></div>
    <div class="iv-val"><ul class="vlist iv-list" id="iv-list" aria-label="${T("Patients", "Patients")}">${list}</ul><div class="card iv-det" id="iv-det">${IV.UI.view === "summary" ? ivSummaryHTML() : ivDetailHTML()}</div></div>
    <p class="small muted">${T(`Validation au nom du porteur du projet : <b>${esc(ivPorteur() || "?")}</b>. Chaque décision est inscrite au journal (onglet Journal), enregistré dans le projet et, s'il est relié, dans le dossier du projet (matching_insee/).`, `Validation by the project lead: <b>${esc(ivPorteur())}</b>.`)} ${esc(env.id)}</p>`;
}
function ivEnvLine(e) {
  const st = e.st || {};
  const nv = Object.keys(e.val || {}).length,
    nr = Object.values(e.map).filter(id => st[id] === "review" || !st[id]).length;
  const ig = e.integre[e.integre.length - 1];
  return `${esc(e.id)} · ${esc(String(e.d).slice(0, 10))} · ${e.n} ${T("patients", "patients")} · ${e.resultats.length ? T(`résultat chargé (${esc(e.resultats[e.resultats.length - 1].dernierFichierINSEE || "?")})`, "result loaded") : T("en attente du résultat", "awaiting result")} · ${nv} ${T("décès validé(s)", "validated death(s)")}${e.resultats.length ? ` · ${nr} ${T("à revoir", "to review")}` : ""}${ig ? ` · ${T("intégré en", "added in")} ${esc(ig.version)}` : ""}`;
}
async function renderInsee() {
  const host = $("#v-insee");
  if (!host) return;
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const S = ivState();
  if (!IV.table || !P.tables[IV.table]) IV.table = P.cible;
  if (!Object.keys(IV.map).length) ivGuess();
  const env = ivEnv();
  if (IV.D && (!env || IV.D.env !== env.id)) {
    IV.D = null;
    IV.R = null;
  }
  const steps = [
    ["prep", T("1. Préparer l'envoi", "1. Prepare")],
    ["submit", T("2. Soumettre à l'INSEE", "2. Submit")],
    ["result", T("3. Charger le résultat", "3. Load the result")],
    ["valid", T("4. Valider", "4. Validate")],
    ["integ", T("5. Ajouter aux données", "5. Add to the data")],
    ["journal", T("Journal", "Log")]
  ];
  const reg = isRegistered(),
    who = ivPorteur();
  let body = "";
  if (IV.step === "prep") {
    const t = P.tables[IV.table];
    const C = ivCohort();
    const chk = ivChecks(C);
    const nOk = C.filter(p => p.ok && p.inFile).length;
    const opts = ivColOpts();
    const sel = f =>
      `<select data-ivm="${f.k}" aria-label="${esc(f.lbl)}"><option value="">${f.req ? T("— choisir —", "— choose —") : T("— aucune —", "— none —")}</option>${[
        ...new Set(opts.map(o => o.g))
      ]
        .map(
          g =>
            `<optgroup label="${esc(g)}">${opts
              .filter(o => o.g === g)
              .map(o => `<option value="${esc(o.v)}" ${IV.map[f.k] === o.v ? "selected" : ""}>${esc(o.l)}</option>`)
              .join("")}</optgroup>`
        )
        .join("")}</select>`;
    const ex = f => {
      const v = IV.map[f.k];
      if (!v) return "";
      const g = ivGetter();
      const vals = t.rows.map(r => g(r, v)).filter(x => !isMissing(x));
      if (f.date) {
        const okn = vals.filter(x => ivDate(x, IV.fmt)).length;
        return `<span class="small ${okn === vals.length ? "okline" : "iv-err"}">${okn}/${vals.length} ${T("dates reconnues", "dates read")}</span>`;
      }
      return `<span class="small muted">${vals.length}/${t.rows.length} ${T("renseignés", "filled")}</span>`;
    };
    let kk = 0;
    C.forEach(p => {
      p.k = p.ok && p.inFile ? ++kk : 0;
    });
    const prev = C.filter(p => p.id).slice(0, 5);
    body = `<div class="card"><h3>${T("Patients et identité", "Patients and identity")}</h3>
      <div class="row2"><label>${T("Table des patients", "Patients table")}<select id="iv-t">${P.order.map(n => `<option value="${esc(n)}" ${n === IV.table ? "selected" : ""}>${esc(n)} (${P.tables[n].rows.length})</option>`).join("")}</select></label>
        <label>${T("Identifiant d'étude", "Study ID")}<input value="${esc(ivKeyCol())}" disabled></label>
        <label>${T("Format des dates écrites en texte", "Text date format")}<select id="iv-fmt"><option value="dmy" ${IV.fmt === "dmy" ? "selected" : ""}>${T("jour/mois/année", "day/month/year")}</option><option value="mdy" ${IV.fmt === "mdy" ? "selected" : ""}>${T("mois/jour/année", "month/day/year")}</option></select></label></div>
      <p class="small muted">${T("Les noms peuvent venir des colonnes de la table (avant pseudonymisation) ou d'un <b>fichier d'identité séparé</b> (identifiant d'étude, nom, prénoms, date de naissance…), joint par l'identifiant d'étude. Le fichier d'identité reste en mémoire le temps de la séance : il n'est copié ni dans le projet, ni dans son dossier.", "Names come from the table columns or from a separate identity file joined on the study ID.")}</p>
      <div class="row2"><label class="btn sm">${T("Charger un fichier d'identité…", "Load an identity file…")}<input type="file" id="iv-idf" accept=".csv,.tsv,.txt,.xlsx,.xls,.sav,.dta" hidden></label>${IV.idFile ? `<span class="pill">${esc(IV.idFile.name)} · ${IV.idFile.rows.length} ${T("lignes", "rows")}</span><label>${T("Colonne identifiant du fichier", "ID column of the file")}<select id="iv-idk">${IV.idFile.cols.map(c => `<option ${c === IV.idKey ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label><button class="btn xs" id="iv-idx">${T("Retirer", "Remove")}</button>` : ""}</div>
      <div class="form">${IV_FIELDS()
        .map(
          f =>
            `<label>${esc(f.lbl)} ${f.req ? `<span class="pill warn">${T("obligatoire", "required")}</span>` : ""}${sel(f)}${ex(f)}</label>`
        )
        .join("")}</div></div>
      <div class="card"><h3>${T("Contrôles avant l'envoi", "Checks")}</h3><p><b>${nOk}</b> ${T(`patient(s) sur ${C.length} seront envoyés.`, `of ${C.length} patients will be sent.`)}</p>${chk.length ? `<ul class="iv-chk">${chk.map(x => `<li class="${x.sev === "err" ? "iv-err" : x.sev === "warn" ? "" : "muted"}"><b>${x.n}</b> ${x.t}</li>`).join("")}</ul>` : `<p class="okline">${T("Aucun problème détecté.", "No issue.")}</p>`}
        <h4>${T("Aperçu (5 premières lignes, telles qu'elles seront envoyées)", "Preview")}</h4><div class="scroll"><table class="data"><thead><tr><th>REF_DATAR</th><th>NOM</th><th>PRENOMS</th><th>SEXE</th><th>DATE_NAISSANCE</th>${IV.map.lieu ? "<th>COMMUNE_NAISSANCE</th>" : ""}<th class="muted">${T("non envoyé : identifiant, date de référence", "not sent: ID, reference date")}</th></tr></thead><tbody>${prev.map(p => `<tr><td class="code">${p.k ? "E?-" + String(p.k).padStart(4, "0") : "—"}</td><td>${esc(p.nom.toUpperCase())}</td><td>${esc(p.prenom)}</td><td>${esc(p.sexe)}${p.sexeRaw && !p.sexe ? ` <span class="iv-err">${esc(p.sexeRaw)} ?</span>` : ""}</td><td class="${p.ddn ? "" : "iv-err"}">${esc(p.ddn ? ivFR(p.ddn) : (p.ddnRaw ?? "—"))}</td>${IV.map.lieu ? `<td>${esc(p.lieu)}</td>` : ""}<td class="muted">${esc(p.id)} · ${esc(ivFR(ivDate(p.refRaw, IV.fmt)) || String(p.refRaw ?? "—"))}</td></tr>`).join("")}</tbody></table></div>
        <p class="small muted">${T("Sont envoyés : une référence opaque (REF_DATAR), le nom, les prénoms, le sexe, la date et la commune de naissance. L'identifiant d'étude et la date de référence restent dans DatAR. Le fichier est nommé CONFIDENTIEL_… ; s'il n'y a pas de dossier de projet relié, il est téléchargé.", "Only an opaque reference and the identity are sent.")}</p>
        <div class="res-bar"><button class="btn pri" id="iv-mk" ${nOk && reg && who ? "" : "disabled"}>${T("Créer le fichier d'envoi", "Create the submission file")}</button>${!reg || !who ? `<span class="small iv-err">${T("Enregistrez la fiche du projet et son porteur (onglet Projet) : la validation est faite en son nom.", "Register the project and its lead first.")}</span>` : ""}</div></div>`;
  } else if (IV.step === "submit") {
    body = env
      ? `<div class="card"><h3>${T(`Soumettre l'envoi ${esc(env.id)} sur deces.matchid.io`, `Submit ${esc(env.id)} on deces.matchid.io`)}</h3>
      <p>${T("DatAR ne se connecte à aucun service : la soumission se fait par vous, dans votre navigateur.", "DatAR connects to nothing: you submit the file yourself.")}</p>
      <ol class="iv-ol"><li>${T(`Ouvrez <b>deces.matchid.io</b>, rubrique <b>Appariement</b> (<a href="https://deces.matchid.io/link" target="_blank" rel="noopener noreferrer">deces.matchid.io/link</a>).`, "Open deces.matchid.io, Matching section.")}</li>
        <li>${T(`Déposez le fichier <code>${esc(env.fichier)}</code> ${typeof PF !== "undefined" && PF.ok ? "(dossier du projet, sous-dossier <b>CONFIDENTIEL/</b>)" : "(téléchargé)"} sans l'ouvrir ni le modifier dans Excel : DatAR vérifie au retour que les lignes n'ont pas bougé.`, `Upload <code>${esc(env.fichier)}</code> unchanged.`)}</li>
        <li>${T("Faites correspondre les colonnes : NOM → nom, PRENOMS → prénoms, DATE_NAISSANCE → date de naissance (format JJ/MM/AAAA), SEXE → sexe, COMMUNE_NAISSANCE → lieu de naissance s'il est présent. REF_DATAR n'est pas à apparier : il est recopié dans le résultat.", "Map the columns: NOM → last name, PRENOMS → first names, DATE_NAISSANCE → birth date (DD/MM/YYYY), SEXE → sex.")}</li>
        <li>${T("Lancez l'appariement, puis téléchargez le résultat (CSV, une ligne par candidat).", "Run it and download the result (CSV).")}</li><li>${T("Revenez ici, étape 3.", "Come back here, step 3.")}</li></ol>
      <p class="small muted">${T("matchID indique chiffrer les fichiers transmis et les effacer après traitement. Vérifiez que cette transmission est prévue par le cadre réglementaire de votre étude (information des patients, MR-004 ou autorisation) et par votre DPO.", "Check that this transmission is covered by your study's regulatory framework.")}</p>
      <div class="row2"><label>${T("Date de soumission", "Submission date")}<input type="date" id="iv-sd" value="${esc(env.soumis || nowISO().slice(0, 10))}"></label><button class="btn sm" id="iv-sm">${T("Noter la soumission", "Record the submission")}</button>${env.soumis ? `<span class="pill ok">${T("soumis le", "submitted")} ${esc(env.soumis)}</span>` : ""}<button class="btn sm" id="iv-dl">${T("Télécharger le fichier d'envoi", "Download the submission file")}</button><button class="btn sm pri" id="iv-go3">${T("Étape suivante", "Next step")}</button></div></div>`
      : `<p class="muted">${T("Créez d'abord un fichier d'envoi (étape 1).", "Create a submission first.")}</p>`;
  } else if (IV.step === "result") {
    body = env
      ? `<div class="card"><h3>${T(`Résultat de l'appariement — envoi ${esc(env.id)}`, `Matching result — ${esc(env.id)}`)}</h3>
      <p>${T("Choisissez le fichier CSV renvoyé par matchID. DatAR vérifie qu'il correspond bien à l'envoi (référence REF_DATAR de chaque ligne, numéros de ligne, identités), puis le range dans CONFIDENTIEL/ du dossier du projet.", "Choose the CSV returned by matchID.")}</p>
      <div class="row2"><label class="btn pri">${T("Charger le résultat matchID…", "Load the matchID result…")}<input type="file" id="iv-rf" accept=".csv,.txt,.tsv" hidden></label>${IV.send && IV.send.env === env.id ? `<span class="pill ok">${T("fichier d'envoi disponible (empreinte vérifiée)", "submission file available")}</span>` : `<label class="btn sm">${T("Fichier d'envoi (facultatif, pour comparer les identités)…", "Submission file (optional)…")}<input type="file" id="iv-sf" accept=".csv,.txt" hidden></label>`}</div>
      ${
        env.resultats.length
          ? `<h4>${T("Résultats déjà chargés", "Results already loaded")}</h4><table class="data"><thead><tr><th>${T("Date", "Date")}</th><th>${T("Fichier", "File")}</th><th>${T("Lignes", "Rows")}</th><th>${T("Candidats", "Candidates")}</th><th>${T("Dernier fichier INSEE", "Last INSEE file")}</th><th>${T("Contrôles", "Checks")}</th><th></th></tr></thead><tbody>${env.resultats.map((r, k) => `<tr><td>${esc(String(r.d).slice(0, 16))}</td><td class="small">${esc(r.fichier)}</td><td>${r.lignes}</td><td>${r.candidats}</td><td>${esc(r.dernierFichierINSEE || "?")}</td><td class="small">${r.decales || r.inconnues ? `<span class="iv-err">${r.decales} ${T("décalée(s)", "shifted")}, ${r.inconnues} ${T("inconnue(s)", "unknown")}</span>` : `<span class="okline">${T("lignes concordantes", "rows consistent")}</span>`}</td><td>${typeof PF !== "undefined" && PF.ok ? `<button class="btn xs" data-ivr="${k}">${T("Reprendre la validation", "Resume validation")}</button>` : ""}</td></tr>`).join("")}</tbody></table>
        ${typeof PF !== "undefined" && PF.ok ? "" : `<p class="small muted">${T("Pour reprendre une validation, rechargez le même fichier de résultat : les décisions déjà prises sont conservées dans le projet.", "To resume, reload the same result file: decisions are kept in the project.")}</p>`}`
          : ""
      }</div>`
      : `<p class="muted">${T("Créez d'abord un fichier d'envoi (étape 1).", "Create a submission first.")}</p>`;
  } else if (IV.step === "valid") {
    body = IV.D
      ? ivValidHTML()
      : `<div class="card"><p>${T("Chargez d'abord le résultat de l'appariement (étape 3).", "Load the result first (step 3).")}</p>${env && env.resultats.length && typeof PF !== "undefined" && PF.ok ? `<button class="btn sm pri" data-ivr="${env.resultats.length - 1}">${T("Recharger le dernier résultat depuis le dossier", "Reload the last result from the folder")}</button>` : `<button class="btn sm" data-ivs="result">${T("Étape 3", "Step 3")}</button>`}</div>`;
  } else if (IV.step === "integ") {
    body = env
      ? `<div class="card"><h3>${T("Ajouter le statut vital aux données", "Add the vital status to the data")}</h3>
      <p>${T(`Crée une <b>nouvelle version des données</b> (traçabilité : la version actuelle reste disponible et comparable) où la table <b>${esc(env.table)}</b> reçoit, pour chaque patient :`, `Creates a new data version where <b>${esc(env.table)}</b> receives:`)}</p>
      <table class="data"><thead><tr><th>${T("Colonne", "Column")}</th><th>${T("Contenu", "Content")}</th></tr></thead><tbody>${Object.entries(
        ivDicoEntries(env, "…")
      )
        .map(([c, [l, , r]]) => `<tr><td class="code">${c}</td><td><b>${esc(l)}</b><div class="small muted">${esc(r)}</div></td></tr>`)
        .join("")}</tbody></table>
      <p class="small muted">${T("Les colonnes sont décrites au dictionnaire (Statut : dérivée ; Source : INSEE), chaque décès est inscrit au journal des modifications, et l'intégration à la fiche du projet. Après une nouvelle interrogation de l'INSEE (nouvel envoi), recommencez : les décisions déjà prises sont reprises.", "Columns are documented in the dictionary; deaths are logged.")}</p>
      ${env.integre.length ? `<p>${env.integre.map(x => `<span class="pill ok">${esc(x.version)} · ${esc(String(x.d).slice(0, 10))} · ${T("date de point", "cut-off")} ${esc(x.point)} · ${x.deces} ${T("décès", "deaths")}</span>`).join(" ")}</p>` : ""}
      <button class="btn pri" id="iv-int" ${env.resultats.length ? "" : "disabled"}>${T("Créer la nouvelle version avec le statut vital…", "Create the new version…")}</button>${env.resultats.length ? "" : `<span class="small muted"> ${T("(résultat à charger d'abord)", "(load a result first)")}</span>`}</div>`
      : `<p class="muted">${T("Créez d'abord un fichier d'envoi (étape 1).", "Create a submission first.")}</p>`;
  } else if (IV.step === "journal") {
    const J = S.journal.slice().reverse();
    const conf = await ivConfList();
    body = `<div class="card"><h3>${T("Journal des décisions", "Decision log")}</h3><p class="small muted">${T("Toutes les actions de l'onglet (envois, chargements, séances, décisions, commentaires, intégrations), datées et au nom du porteur du projet. Sans nom de patient : identifiant d'étude et identifiant INSEE du candidat. Enregistré dans le Classeur complet (feuille Journal_statut_vital) et, s'il est relié, dans le dossier du projet (matching_insee/journal_decisions.csv).", "All actions, dated, by the project lead, without patient names.")}</p>
      <div class="res-bar"><button class="btn sm" id="iv-jx">${T("Télécharger le journal (CSV)", "Download the log (CSV)")}</button><span class="small muted">${S.journal.length} ${T("entrée(s)", "entries")}</span></div>
      <div class="scroll" style="max-height:480px" tabindex="0" role="region" aria-label="${T("Journal des décisions", "Decision log")}"><table class="data"><thead><tr>${IV_JCOLS.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${
        J.slice(0, 400)
          .map(j => `<tr>${IV_JCOLS.map(c => `<td class="small">${esc(j[c])}</td>`).join("")}</tr>`)
          .join("") || `<tr><td colspan="${IV_JCOLS.length}" class="muted">${T("Aucune entrée.", "No entry.")}</td></tr>`
      }</tbody></table></div></div>
      <div class="card"><h3>${T("Fichiers confidentiels du projet", "Confidential files")}</h3>${conf === null ? `<p class="small muted">${T("Pas de dossier de projet relié (ou navigateur sans accès en écriture) : les fichiers CONFIDENTIEL_ ont été téléchargés. Rangez-les ensemble dans un dossier à accès restreint.", "No project folder: confidential files were downloaded.")}</p>` : ivConfHTML(conf)}</div>`;
  }
  host.innerHTML = `<p class="lead">${T("Retrouver le statut vital des patients du projet par appariement au fichier des personnes décédées de l'INSEE (deces.matchid.io), valider chaque décès candidat, puis l'ajouter aux données dans une nouvelle version. Toutes les décisions sont tracées.", "Find the patients' vital status by matching with the INSEE death file (deces.matchid.io), validate each candidate, then add it to the data in a new version. All decisions are logged.")}</p>
    ${!reg || !who ? `<div class="card warnd"><p>${T("La validation est faite par le <b>porteur du projet</b> : enregistrez la fiche du projet et renseignez son porteur (onglet Projet).", "Validation is done by the project lead: register the project and fill in its lead (Project tab).")}</p><button class="btn sm" data-go="projet">${T("Fiche du projet", "Project sheet")}</button></div>` : `<p class="small">${T("Validation par le porteur du projet :", "Validation by the project lead:")} <b>${esc(who)}</b></p>`}
    ${S.envois.length ? `<div class="toolbar"><label>${T("Envoi", "Submission")}<select id="iv-env">${S.envois.map(e => `<option value="${esc(e.id)}" ${e.id === S.cur ? "selected" : ""}>${ivEnvLine(e)}</option>`).join("")}</select></label></div>` : ""}
    <div class="subtabs" role="tablist">${steps.map(([k, l]) => `<button class="st ${IV.step === k ? "on" : ""}" role="tab" aria-selected="${IV.step === k}" data-ivs="${k}">${l}</button>`).join("")}</div>${body}`;
  ivBind(host);
  labelize(host);
}
async function ivConfList() {
  if (!(typeof PF !== "undefined" && PF.h && PF.ok)) return null;
  try {
    const d = await PF.h.getDirectoryHandle("CONFIDENTIEL");
    const out = [];
    for await (const [n, e] of d.entries())
      if (e.kind === "file") {
        const f = await e.getFile();
        out.push({ n, s: f.size, m: f.lastModified });
      }
    return out.sort((a, b) => a.n.localeCompare(b.n));
  } catch (e) {
    return [];
  }
}
function ivConfHTML(L) {
  if (!L.length) return `<p class="small muted">${T("Le sous-dossier CONFIDENTIEL/ est vide.", "CONFIDENTIAL/ is empty.")}</p>`;
  return `<p class="small muted">${T("Sous-dossier CONFIDENTIEL/ du dossier du projet : fichiers nominatifs et clés (table de correspondance, clé de masquage, envois et résultats INSEE). Ils ne sont jamais intégrés au classeur.", "CONFIDENTIEL/ subfolder.")}</p><table class="data"><thead><tr><th>${T("Fichier", "File")}</th><th>${T("Taille", "Size")}</th><th>${T("Modifié", "Modified")}</th><th></th></tr></thead><tbody>${L.map(f => `<tr><td class="small">${esc(f.n)}</td><td class="small">${fmtN(f.s / 1024, 0)} ko</td><td class="small">${new Date(f.m).toISOString().slice(0, 16).replace("T", " ")}</td><td><button class="btn xs" data-pcd="${esc(f.n)}">${T("Télécharger", "Download")}</button></td></tr>`).join("")}</tbody></table>`;
}
async function ivConfDownload(n) {
  try {
    const f = await pfRead(PF.h, "CONFIDENTIEL/" + n);
    await download0(n, f);
  } catch (e) {
    toast(T("Lecture impossible : ", "Cannot read: ") + (e.message || e), "err");
  }
}
function ivBind(host) {
  const rr = () => renderInsee();
  $$("[data-ivs]", host).forEach(
    b =>
      (b.onclick = () => {
        IV.step = b.dataset.ivs;
        rr();
      })
  );
  $$("[data-go]", host).forEach(b => (b.onclick = () => go(b.dataset.go)));
  const E = $("#iv-env", host);
  if (E)
    E.onchange = () => {
      ivState().cur = E.value;
      IV.D = null;
      IV.R = null;
      rr();
    };
  const t = $("#iv-t", host);
  if (t)
    t.onchange = () => {
      IV.table = t.value;
      IV.map = {};
      ivGuess();
      rr();
    };
  const fm = $("#iv-fmt", host);
  if (fm)
    fm.onchange = () => {
      IV.fmt = fm.value;
      rr();
    };
  $$("[data-ivm]", host).forEach(
    s =>
      (s.onchange = () => {
        IV.map[s.dataset.ivm] = s.value;
        rr();
      })
  );
  const idf = $("#iv-idf", host);
  if (idf)
    idf.onchange = async () => {
      const f = idf.files[0];
      idf.value = "";
      if (f) {
        await ivLoadIdFile(f);
        rr();
      }
    };
  const idk = $("#iv-idk", host);
  if (idk)
    idk.onchange = () => {
      IV.idKey = idk.value;
      rr();
    };
  const idx = $("#iv-idx", host);
  if (idx)
    idx.onclick = () => {
      IV.idFile = null;
      IV.idKey = "";
      IV.src = "table";
      Object.keys(IV.map).forEach(k => {
        if (String(IV.map[k]).startsWith("f:")) IV.map[k] = "";
      });
      ivGuess();
      rr();
    };
  const mk = $("#iv-mk", host);
  if (mk) mk.onclick = () => ivCreateSend();
  const sm = $("#iv-sm", host);
  if (sm)
    sm.onclick = () => {
      const env = ivEnv();
      const d = $("#iv-sd", host).value;
      env.soumis = d;
      ivLog({
        Envoi: env.id,
        Action: T("Soumission à matchID notée", "Submission recorded"),
        Detail: T(`soumis le ${d}`, `submitted ${d}`)
      });
      ficheEvent(T(`Statut vital INSEE : envoi ${env.id} soumis à matchID le ${d}`, `Submission ${env.id} sent on ${d}`));
      rr();
    };
  const dl = $("#iv-dl", host);
  if (dl)
    dl.onclick = async () => {
      const env = ivEnv();
      if (IV.send && IV.send.env === env.id) {
        await download0(env.fichier, new Blob([IV.send.text], { type: "text/csv" }));
        return;
      }
      const tx = await ivReadConf(env.fichier);
      if (tx) await download0(env.fichier, new Blob([tx], { type: "text/csv" }));
      else
        toast(
          T(
            "Fichier d'envoi non disponible dans cette séance (il a été téléchargé lors de sa création).",
            "Submission file not available in this session."
          ),
          "warn",
          8000
        );
    };
  const g3 = $("#iv-go3", host);
  if (g3)
    g3.onclick = () => {
      IV.step = "result";
      rr();
    };
  const rf = $("#iv-rf", host);
  if (rf)
    rf.onchange = async () => {
      const f = rf.files[0];
      rf.value = "";
      if (f) await busy(T("Lecture du résultat matchID", "Reading the matchID result"), () => ivLoadResult(f));
    };
  const sf = $("#iv-sf", host);
  if (sf)
    sf.onchange = async () => {
      const f = sf.files[0];
      sf.value = "";
      if (!f) return;
      const env = ivEnv();
      const tx = decodeText(await f.arrayBuffer()).text;
      if (await ivUseSend(env, tx, f.name)) {
        toast(T("Fichier d'envoi reconnu (empreinte identique).", "Submission file recognised."), "ok");
        if (IV.R) {
          IV.D = ivBuild(env);
          Object.keys(IV.D.byId).forEach(pid => ivSync(env, pid));
        }
      }
      rr();
    };
  $$("[data-ivr]", host).forEach(
    b =>
      (b.onclick = async () => {
        const env = ivEnv();
        const r = env.resultats[+b.dataset.ivr];
        const tx = await ivReadConf(r.fichier);
        if (!tx) {
          toast(T("Fichier de résultat introuvable dans CONFIDENTIEL/.", "Result file not found."), "err");
          return;
        }
        await busy(T("Lecture du résultat matchID", "Reading"), () =>
          ivLoadResult(new File([tx], r.original || r.fichier, { type: "text/csv" }))
        );
      })
  );
  const it = $("#iv-int", host);
  if (it) it.onclick = () => ivIntegrate();
  const jx = $("#iv-jx", host);
  if (jx)
    jx.onclick = () =>
      download(`journal_statut_vital_${pfSafe(projName())}_${nowISO().slice(0, 10)}.csv`, ivJournalCSV(), "text/csv;charset=utf-8");
  $$("[data-pcd]", host).forEach(b => (b.onclick = () => ivConfDownload(b.dataset.pcd)));
  if (IV.step !== "valid" || !IV.D) return;
  $$("[data-ivf]", host).forEach(
    b =>
      (b.onclick = () => {
        IV.UI.filter = b.dataset.ivf;
        IV.UI.view = "detail";
        IV.UI.sel = null;
        rr();
      })
  );
  $$("[data-ivp]", host).forEach(li => {
    li.onclick = () => {
      IV.UI.sel = li.dataset.ivp;
      if (IV.UI.view === "summary") {
        IV.UI.view = "detail";
        if (!ivFiltered().some(p => p.id === IV.UI.sel)) IV.UI.filter = "all";
      }
      rr();
    };
    li.onkeydown = e => {
      if (e.key === "Enter") li.click();
    };
  });
  const q = $("#iv-q", host);
  if (q)
    q.oninput = debounce(() => {
      IV.UI.q = q.value;
      IV.UI.sel = null;
      rr();
      setTimeout(() => {
        const z = $("#iv-q");
        if (z) {
          z.focus();
          z.setSelectionRange(z.value.length, z.value.length);
        }
      }, 0);
    }, 250);
  const so = $("#iv-sort", host);
  if (so)
    so.onchange = () => {
      IV.UI.sort = so.value;
      rr();
    };
  const sum = $("#iv-sum", host);
  if (sum)
    sum.onclick = () => {
      IV.UI.view = IV.UI.view === "summary" ? "detail" : "summary";
      rr();
    };
  const bk = $("#iv-back", host);
  if (bk)
    bk.onclick = () => {
      IV.UI.view = "detail";
      rr();
    };
  const bw = $("#iv-bw", host);
  if (bw) bw.onclick = () => ivBulk("weak");
  const bb = $("#iv-bb", host);
  if (bb) bb.onclick = () => ivBulk("before");
  const xc = $("#iv-xc", host);
  if (xc) xc.onclick = () => ivExportCohort();
  const xm = $("#iv-xm", host);
  if (xm) xm.onclick = () => ivExportMatchid();
  $$("[data-iva]", host).forEach(
    b =>
      (b.onclick = () => {
        const a = b.dataset.iva,
          id = IV.UI.sel;
        if (a === "v" || a === "r") ivDecide(id, b.dataset.k, a);
        else if (a === "undo") ivDecide(id, b.dataset.k, null);
        else if (a === "rall") ivRejectAll(id);
        else if (a === "reset") ivResetP(id);
        else if (a === "next") ivNext();
      })
  );
  const com = $("#iv-com", host);
  if (com)
    com.onchange = async () => {
      if (!(await ivSession())) {
        com.value = ivEnv(IV.D.env).com[IV.UI.sel] || "";
        return;
      }
      ivComment(IV.UI.sel, com.value.trim());
    };
  const sel = $("#iv-list li.on", host);
  if (sel) sel.scrollIntoView({ block: "nearest" });
}
function ivAfter(id, stay) {
  const before = ivFiltered().map(p => p.id);
  const idx = before.indexOf(id);
  renderInsee().then(() => {
    const after = ivFiltered().map(p => p.id);
    if (!stay && !after.includes(id) && IV.UI.view === "detail") {
      IV.UI.sel = after.length ? after[Math.min(Math.max(idx, 0), after.length - 1)] : null;
      renderInsee();
    }
  });
}
function ivNext() {
  const all = IV.D.cohort.filter(p => ivStatus(p.id) === "review");
  if (!all.length) {
    toast(T("Plus aucun patient à revoir.", "Nothing left to review."), "info");
    return;
  }
  const cur = IV.D.byId[IV.UI.sel];
  const n = all.find(p => cur && p.line > cur.line) || all[0];
  IV.UI.sel = n.id;
  IV.UI.view = "detail";
  if (!ivFiltered().some(p => p.id === n.id)) IV.UI.filter = "review";
  renderInsee();
}
function ivMove(d) {
  const a = ivFiltered();
  if (!a.length) return;
  let i = a.findIndex(p => p.id === IV.UI.sel);
  i = Math.max(0, Math.min(a.length - 1, i + d));
  IV.UI.sel = a[i].id;
  renderInsee();
}
document.addEventListener("keydown", e => {
  if (typeof CUR === "undefined" || CUR !== "insee" || IV.step !== "valid" || !IV.D || IV.UI.view !== "detail") return;
  if (e.target.matches("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey || document.querySelector(".ov")) return;
  const k = e.key.toLowerCase(),
    cs = IV.D.cands[IV.UI.sel] || [];
  if (k === "arrowdown" || k === "j") {
    ivMove(1);
    e.preventDefault();
  } else if (k === "arrowup" || k === "k") {
    ivMove(-1);
    e.preventDefault();
  } else if (/^[1-9]$/.test(k) && cs[+k - 1]) ivDecide(IV.UI.sel, cs[+k - 1].key, "v");
  else if ((k === "0" || k === "x") && cs.length) ivRejectAll(IV.UI.sel);
  else if (k === "u" && cs.length) ivResetP(IV.UI.sel);
  else if (k === "n") ivNext();
});

/* ---------- dossier du projet : fichiers non nominatifs du matching ---------- */
async function ivFolderSave() {
  const S = P.insee;
  if (!S || !(S.envois || []).length) return;
  await pfWrite("matching_insee/journal_decisions.csv", new Blob([ivJournalCSV()], { type: "text/csv" }));
  for (const e of S.envois)
    await pfWrite(
      `matching_insee/${pfSafe(e.id)}_decisions.json`,
      new Blob(
        [
          JSON.stringify(
            {
              format: "DatAR-statut-vital",
              v: 1,
              projet: (P.fiche || {}).acronyme || projName(),
              porteur: ivPorteur(),
              envoi: e,
              avertissement:
                "Sans nom de patient : identifiants d'étude, références d'envoi (REF_DATAR), identifiants INSEE des candidats et décisions. Les fichiers nominatifs sont dans CONFIDENTIEL/."
            },
            null,
            1
          )
        ],
        { type: "application/json" }
      )
    );
  const syn = S.envois.map(e => {
    const st = e.st || {};
    const ids = Object.values(e.map);
    return {
      Envoi: e.id,
      Cree_le: String(e.d).slice(0, 10),
      Table: e.table,
      Version_source: e.version,
      Envoyes: e.n,
      Non_recherches: e.exclus.length,
      Soumis_le: e.soumis,
      Resultats_charges: e.resultats.length,
      Dernier_fichier_INSEE: (e.resultats[e.resultats.length - 1] || {}).dernierFichierINSEE || "",
      Deces_valides: Object.keys(e.val).length,
      A_revoir: e.resultats.length ? ids.filter(id => !st[id] || st[id] === "review").length : "",
      Sans_candidat: ids.filter(id => st[id] === "none").length,
      Tous_rejetes: ids.filter(id => st[id] === "rejected").length,
      Integre: e.integre.map(x => x.version).join(" ")
    };
  });
  await pfWrite("matching_insee/synthese.csv", new Blob([csvOf(syn, Object.keys(syn[0]))], { type: "text/csv" }));
}
