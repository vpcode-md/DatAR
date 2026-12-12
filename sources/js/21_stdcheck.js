// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Vérification de la standardisation des formats : pour chaque colonne, détection des formats mélangés ou non
   standard, et correction proposée valeur par valeur (table ancienne valeur → nouvelle valeur), appliquée et
   journalisée par l'interface (onglet « Standardisation »). Règles : espaces et caractères invisibles, texte mal
   décodé (UTF-8 lu en Windows-1252), dates (formats mélangés, ordre jour/mois, dates invalides ou hors période,
   dates en toutes lettres, numéros de série Excel), nombres (séparateur décimal, milliers, unités, valeurs
   censurées « < 0,5 », texte, codes sentinelles 999, erreurs d'échelle ×10 à ×1000), modalités (casse, accents,
   codes oui/non, synonymes, fautes de frappe, valeurs hors liste), identifiants (casse, espaces, zéros).
   Vérifié sur un jeu volontairement désordonné : tests/moteur/gen_stdcheck.js.
   ===================================================================== */
const SC = (() => {
  const TT = typeof T === "function" ? T : a => a;
  const fin = Number.isFinite;
  const miss = v => v === null || v === undefined || String(v).trim() === "";
  const INVIS = /[   ​‌‍﻿\t]/;
  const normSp = s =>
    String(s)
      .replace(/[   ]/g, " ")
      .replace(/[​‌‍﻿]/g, "")
      .replace(/\t/g, " ")
      .replace(/ {2,}/g, " ")
      .trim();
  const fold = s =>
    normSp(s)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[.;:,!]+$/, "")
      .trim();
  /** Texte UTF-8 lu comme Windows-1252 / Latin-1 (« FÃ©minin », « dâ€™ ») : redécodage. */
  const CP = {
    "€": 0x80,
    "‚": 0x82,
    ƒ: 0x83,
    "„": 0x84,
    "…": 0x85,
    "†": 0x86,
    "‡": 0x87,
    ˆ: 0x88,
    "‰": 0x89,
    Š: 0x8a,
    "‹": 0x8b,
    Œ: 0x8c,
    Ž: 0x8e,
    "‘": 0x91,
    "’": 0x92,
    "“": 0x93,
    "”": 0x94,
    "•": 0x95,
    "–": 0x96,
    "—": 0x97,
    "˜": 0x98,
    "™": 0x99,
    š: 0x9a,
    "›": 0x9b,
    œ: 0x9c,
    ž: 0x9e,
    Ÿ: 0x9f
  };
  function fixMojibake(s) {
    if (!/[ÃÂâ][\u0080-ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/.test(s)) return null;
    const b = [];
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if (c < 256) b.push(c);
      else if (CP[ch] !== undefined) b.push(CP[ch]);
      else return null;
    }
    try {
      const t = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(b));
      return t !== s ? t : null;
    } catch (e) {
      return null;
    }
  }
  const lev = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };

  /* ---------------- dates ---------------- */
  const MOIS = {
    janv: 1,
    janvier: 1,
    jan: 1,
    fevr: 2,
    fevrier: 2,
    fev: 2,
    feb: 2,
    mars: 3,
    mar: 3,
    avr: 4,
    avril: 4,
    apr: 4,
    mai: 5,
    may: 5,
    juin: 6,
    jun: 6,
    juil: 7,
    juillet: 7,
    jul: 7,
    aout: 8,
    aug: 8,
    sept: 9,
    septembre: 9,
    sep: 9,
    oct: 10,
    octobre: 10,
    nov: 11,
    novembre: 11,
    dec: 12,
    decembre: 12
  };
  const valid = (y, m, d) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const z = new Date(Date.UTC(y, m - 1, d));
    return z.getUTCMonth() === m - 1 && z.getUTCDate() === d;
  };
  const iso = (y, m, d, tm) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}${tm ? " " + tm : ""}`;
  const TM =
    /^(?:[ T](\d{1,2})[:h](\d{2})(?::(\d{2})(?:[.,]\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/; /* secondes, millièmes et fuseau acceptés : 2023-12-18 07:25:00.000 */
  /** Lit une date ; renvoie { fmt (étiquette du format), a, b, y, tm, txt? } ou null. a/b : premiers champs (pour l'ordre jour/mois). */
  function readDate(s0) {
    const s = normSp(s0);
    let m;
    const tmOf = r => {
      const t = r.match(TM);
      if (!t) return undefined;
      return t[1] === undefined ? "" : `${t[1].padStart(2, "0")}:${t[2]}${t[3] ? ":" + t[3] : ""}`;
    };
    if ((m = s.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(.*)$/))) {
      const tm = tmOf(m[5]);
      if (tm === undefined) return null;
      return {
        fmt: `AAAA${m[2]}MM${m[2]}JJ${tm ? (tm.length > 5 ? " hh:mm:ss" : " hh:mm") : ""}`,
        y: +m[1],
        mo: +m[3],
        d: +m[4],
        tm,
        ymd: true
      };
    }
    if ((m = s.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(.*)$/))) {
      const tm = tmOf(m[5]);
      if (tm === undefined) return null;
      const y = m[4].length === 2 ? (+m[4] < 50 ? 2000 : 1900) + +m[4] : +m[4];
      return { fmt: `JJ${m[2]}MM${m[2]}${m[4].length === 2 ? "AA" : "AAAA"}${tm ? " hh:mm" : ""}`, a: +m[1], b: +m[3], y, tm };
    }
    if ((m = s.match(/^(\d{1,2})(?:er)?[ -]([a-zéèûô]+)\.?[ -](\d{4})(.*)$/i)) && MOIS[fold(m[2])]) {
      const tm = tmOf(m[4]);
      if (tm === undefined) return null;
      return { fmt: TT("en toutes lettres", "spelled out"), y: +m[3], mo: MOIS[fold(m[2])], d: +m[1], tm, ymd: true, txt: true };
    }
    if ((m = s.match(/^(\d{5})(?:\.\d+)?$/)) && +m[1] > 20000 && +m[1] < 80000) {
      const z = new Date((+m[1] - 25569) * 86400000);
      return {
        fmt: TT("numéro de série Excel", "Excel serial"),
        y: z.getUTCFullYear(),
        mo: z.getUTCMonth() + 1,
        d: z.getUTCDate(),
        tm: "",
        ymd: true
      };
    }
    if ((m = s.match(/^(\d{1,2})[/-](\d{4})$/))) return { fmt: "MM/AAAA", partial: true, y: +m[2], mo: +m[1] };
    return null;
  }

  /* ---------------- nombres ---------------- */
  /** Analyse une valeur numérique écrite : { v, dec: "virgule"|"point"|"entier", thou, unit, cens, pct } ou { text } si non numérique. */
  function readNum(s0) {
    if (typeof s0 === "number") return fin(s0) ? { v: s0, dec: Number.isInteger(s0) ? "entier" : "nombre", raw: false } : { text: true };
    let s = normSp(s0);
    const out = { raw: true };
    let m = s.match(/^([<>≤≥]=?|=<|=>)\s*(.+)$/);
    if (m) {
      out.cens = m[1].replace("=<", "≤").replace("=>", "≥").replace("<=", "≤").replace(">=", "≥");
      s = m[2];
    }
    m = s.match(/^([-+−]?[\d\s.,]*\d)\s*([a-zA-Zµμ°%/][\w°µμ/%.²³·-]*)$/);
    if (m) {
      s = m[1];
      out.unit = m[2].replace("μ", "µ");
      if (out.unit === "%") {
        out.pct = true;
      }
    }
    s = s.replace("−", "-");
    const sp = s.replace(/\s/g, "");
    if (s !== sp && /^-?\d{1,3}( \d{3})+([.,]\d+)?$/.test(s)) out.thou = "espace";
    let t = sp;
    if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t) || /^-?\d{1,3}(\.\d{3}){2,}$/.test(t)) {
      out.thou = "point";
      t = t.replace(/\./g, "").replace(",", ".");
      out.dec = "virgule";
    } else if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(t) || /^-?\d{1,3}(,\d{3}){2,}$/.test(t)) {
      out.thou = "virgule";
      t = t.replace(/,/g, "");
      out.dec = "point";
    } else if (/^[-+]?\d+[.,]$/.test(t)) {
      out.dec = "entier";
      out.trail = true;
      t = t.slice(0, -1);
    } else if (/^[-+]?\d+,\d+$/.test(t)) {
      out.dec = "virgule";
      t = t.replace(",", ".");
    } else if (/^[-+]?\d+\.\d+$/.test(t)) out.dec = "point";
    else if (/^[-+]?\d+$/.test(t)) out.dec = "entier";
    else if (/^[-+]?\d+(\.\d+)?e[-+]?\d+$/i.test(t)) out.dec = "scientifique";
    else return { text: true };
    out.v = Number(t);
    return fin(out.v) ? out : { text: true };
  }
  const UNITS = {
    mg: ["masse", 1e-3],
    g: ["masse", 1],
    kg: ["masse", 1000],
    µg: ["masse", 1e-6],
    mm: ["longueur", 0.1],
    cm: ["longueur", 1],
    m: ["longueur", 100],
    ml: ["volume", 1e-3],
    dl: ["volume", 0.1],
    l: ["volume", 1]
  };
  const decOf = x => {
    const s = String(x);
    const m = s.match(/\.(\d+)$/);
    return m ? m[1].length : 0;
  };
  const rnd = (x, d) => {
    const f = Math.pow(10, d);
    return Math.round(x * f) / f;
  };
  const fmtFr = x => String(x);

  /* ---------------- modalités ---------------- */
  const YES = new Set(["oui", "o", "yes", "y", "vrai", "true", "1", "x"]),
    NO = new Set(["non", "n", "no", "faux", "false", "0"]);
  const SEXH = new Set(["h", "m", "homme", "masculin", "male", "garcon", "hommes"]),
    SEXF = new Set(["f", "femme", "feminin", "female", "fille", "femmes"]);

  /** Variables biologiques à large étendue physiologique : jamais de correction ×/÷ 10 proposée. */
  const SC_WIDE =
    /cr[ée]at|ur[ée]e|\buree|bilirub|glyc|glucos|lactat|plaquet|platelet|\bplt\b|\bcrp\b|tropo|pa?o2\s*\/\s*fio2|\bp\/f\b|pafi|ferrit|procalc|\bpct\b|\bldh\b|\bck\b|\bcpk\b|asat|alat|\bggt\b|\bpal\b|bnp|d[-_ ]?dim|leuco|\bwbc\b|neutro|lympho|fibrin|ammon|myoglob|amylas|lipas|insulin|\btsh\b|natri|kali|bicar|calc[eé]m|phosph|magn[eé]s|alb[uo]m|prot[eé]in|h[eé]mogl|\bhb\b|vgm|tp\b|inr|tca|vs\b/i;
  /** Unités alternatives connues : conversion vers l'unité dominante (déduite de la médiane). */
  const SC_ALT = [
    {
      rx: /\bpa?o2\b(?!\s*\/)|pa?co2|\bpo2\b|\bpco2\b/i,
      lab: "kPa → mmHg × 7,50062",
      conv: (v, med) => (med > 30 && v < 20 ? Math.round(v * 7.50062 * 10) / 10 : null)
    },
    {
      rx: /glyc|glucos/i,
      lab: "g/L → mmol/L × 5,551",
      conv: (v, med) => (med > 3 && v >= 0.3 && v < 2.5 ? Math.round(v * 5.551 * 10) / 10 : null)
    },
    {
      rx: /cr[ée]at/i,
      lab: "mg/L → µmol/L × 8,84",
      conv: (v, med) => (med > 30 && v >= 2 && v < 15 && v < med / 4 ? Math.round(v * 8.84) : null)
    },
    {
      rx: /fio2/i,
      lab: "fraction ↔ %",
      conv: (v, med) =>
        med > 1 && v > 0 && v <= 1 ? Math.round(v * 1000) / 10 : med <= 1 && v >= 21 && v <= 100 ? Math.round(v * 10) / 1000 : null
    },
    {
      rx: /temp[eé]r|\btemp\b|\bt°/i,
      lab: "°F → °C",
      conv: (v, med) => (med >= 30 && med <= 43 && v >= 86 && v <= 113 ? Math.round((((v - 32) * 5) / 9) * 10) / 10 : null)
    }
  ];
  /** Erreur d'unité reconnue (motif connu) : taille en m ou en mm au lieu de cm, poids en g au lieu de kg. Sinon : valeur aberrante, sans proposition. */
  const SC_SCALE_UNIT = (nm, kk) =>
    (/taille|height|stature/i.test(nm) && (kk === -2 || kk === 1)) ||
    (/poids|weight|masse/i.test(nm) && kk === 3) ||
    (/longueur|length|p[ée]rim|circonf/i.test(nm) && (kk === -2 || kk === 1));
  /** Analyse d'une colonne. info : { name, nature, allowed (tableau), unit, min, max, isKey }. Retourne { issues, n, nOk, kind }. */
  function analyze(vals, info = {}) {
    const n = vals.length;
    const issues = [];
    const add = (code, sev, label, map, extra = {}) => {
      const ks = [...map.keys()];
      const cnt = vals.reduce((s, v) => s + (!miss(v) && map.has(String(v)) ? 1 : 0), 0);
      if (!cnt) return;
      issues.push({ code, sev, label, map, n: cnt, examples: ks.slice(0, 4).map(k => [k, map.get(k)]), ...extra });
    };
    const freq = new Map();
    vals.forEach(v => {
      if (!miss(v)) {
        const k = String(v);
        freq.set(k, (freq.get(k) || 0) + 1);
      }
    });
    const dist = [...freq.keys()];
    const nn = [...freq.values()].reduce((a, b) => a + b, 0);
    if (!nn) return { issues, n, nNonMiss: 0, kind: "vide" };
    // 1. espaces, caractères invisibles, texte mal décodé
    {
      const m1 = new Map(),
        m2 = new Map();
      dist.forEach(k => {
        if (typeof k === "string" && (k !== k.trim() || / {2,}/.test(k) || INVIS.test(k))) m1.set(k, normSp(k));
        const f = fixMojibake(k);
        if (f) m2.set(k, normSp(f));
      });
      add("espaces", "mineur", TT("Espaces en trop ou caractères invisibles", "Extra spaces or invisible characters"), m1, { auto: true });
      add("encodage", "majeur", TT("Texte mal décodé (UTF-8 lu en Windows-1252)", "Mis-decoded text (UTF-8 read as Windows-1252)"), m2, {
        auto: true
      });
    }
    const clean = k => {
      const f = fixMojibake(k);
      return normSp(f || k);
    };
    // 2. nature probable
    const nat = info.nature || "";
    const asD = dist.map(k => [k, readDate(clean(k))]);
    const nD = asD.reduce((s, [k, d]) => s + (d ? freq.get(k) : 0), 0);
    const asN = dist.map(k => [k, readNum(clean(k))]);
    const nN = asN.reduce((s, [k, r]) => s + (!r.text ? freq.get(k) : 0), 0);
    let kind =
      nat === "date" || (nat !== "continue" && nD >= 0.8 * nn && dist.some(k => /[-/.]/.test(k)))
        ? "date"
        : nat === "continue" || (!["binaire", "nominale", "ordinale"].includes(nat) && nN >= 0.9 * nn && dist.length > 10)
          ? "nombre"
          : info.isKey
            ? "identifiant"
            : ["binaire", "nominale", "ordinale"].includes(nat) || dist.length <= 30
              ? "modalite"
              : "texte";
    if (info.isKey) kind = "identifiant";
    if (kind === "date") {
      const fmts = new Map();
      asD.forEach(([k, d]) => {
        if (d && !d.partial) fmts.set(d.fmt, (fmts.get(d.fmt) || 0) + freq.get(k));
      });
      const slash = asD.filter(([, d]) => d && d.a !== undefined);
      const dm = slash.some(([, d]) => d.a > 12 && d.b <= 12),
        md = slash.some(([, d]) => d.b > 12 && d.a <= 12);
      const usOrder = md && !dm;
      const toIso = d => {
        if (d.a !== undefined) {
          const day = usOrder ? d.b : d.a,
            mo = usOrder ? d.a : d.b;
          return valid(d.y, mo, day) ? iso(d.y, mo, day, d.tm) : null;
        }
        return valid(d.y, d.mo, d.d) ? iso(d.y, d.mo, d.d, d.tm) : null;
      };
      const mStd = new Map(),
        mBad = new Map(),
        mRange = new Map(),
        mPart = new Map();
      const yMax = new Date().getUTCFullYear() + 1;
      asD.forEach(([k, d]) => {
        if (!d) {
          if (!miss(k)) mBad.set(k, null);
          return;
        }
        if (d.partial) {
          mPart.set(k, null);
          return;
        }
        const z = toIso(d);
        if (!z) {
          mBad.set(k, null);
          return;
        }
        if (d.y < 1900 || d.y > yMax) mRange.set(k, z);
        if (z !== k) mStd.set(k, z);
      });
      if (fmts.size > 1 || [...fmts.keys()].some(f => !/^AAAA-MM-JJ/.test(f)))
        add(
          "date_format",
          fmts.size > 1 ? "majeur" : "mineur",
          TT(
            `Dates : ${fmts.size > 1 ? "formats mélangés" : "format non standard"} (${[...fmts.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([f, c]) => `${f} : ${c}`)
              .join(" ; ")}) → AAAA-MM-JJ`,
            "Dates: mixed or non-standard formats → YYYY-MM-DD"
          ),
          mStd,
          { auto: true }
        );
      if (dm && md)
        issues.push({
          code: "date_ordre",
          sev: "bloquant",
          label: TT(
            "Dates : ordre jour/mois incohérent (certaines valeurs en JJ/MM, d'autres en MM/JJ) : à vérifier à la source",
            "Dates: inconsistent day/month order"
          ),
          map: new Map(slash.filter(([, d]) => d.b > 12).map(([k]) => [k, null])),
          n: slash.filter(([, d]) => d.b > 12).reduce((s, [k]) => s + freq.get(k), 0),
          examples: slash
            .filter(([, d]) => d.b > 12)
            .slice(0, 4)
            .map(([k]) => [k, null]),
          manual: true
        });
      else if (usOrder)
        issues.push({
          code: "date_us",
          sev: "majeur",
          label: TT(
            "Dates probablement au format américain MM/JJ (aucun jour > 12 en première position) : converties en conséquence",
            "Dates probably in US MM/DD order"
          ),
          map: new Map(),
          n: 0,
          examples: [],
          info: true
        });
      add(
        "date_invalide",
        "majeur",
        TT("Dates illisibles ou impossibles (ex. 31/02) : à corriger à la main (proposition : manquant)", "Unreadable or impossible dates"),
        mBad,
        { manual: true }
      );
      add(
        "date_partielle",
        "mineur",
        TT("Dates partielles (mois/année) : à compléter ou à garder dans une variable à part", "Partial dates (month/year)"),
        mPart,
        { manual: true }
      );
      add(
        "date_periode",
        "majeur",
        TT(`Dates hors période plausible (avant 1900 ou après ${yMax})`, "Dates outside plausible period"),
        mRange,
        { manual: true }
      );
    }
    if (kind === "nombre") {
      const R = asN.filter(([, r]) => !r.text);
      const decs = new Set(R.filter(([, r]) => r.raw && (r.dec === "virgule" || r.dec === "point")).map(([, r]) => r.dec));
      const units = new Map();
      R.forEach(([k, r]) => {
        if (r.unit && !r.pct) units.set(r.unit.toLowerCase(), (units.get(r.unit.toLowerCase()) || 0) + freq.get(k));
      });
      const mDec = new Map(),
        mThou = new Map(),
        mUnit = new Map(),
        mCens = new Map(),
        mTxt = new Map(),
        mPct = new Map();
      const uMain = [...units.entries()].sort((a, b) => b[1] - a[1])[0];
      const fam = [...units.keys()].map(u => UNITS[u]);
      const convertible = units.size > 1 && fam.every(f => f && f[0] === fam[0][0]);
      R.forEach(([k, r]) => {
        if (!r.raw) return;
        const base = r.v;
        if (r.cens) {
          mCens.set(k, base);
          return;
        }
        if (r.pct) {
          mPct.set(k, base);
          return;
        }
        if (r.unit) {
          if (units.size === 1) mUnit.set(k, base);
          else if (convertible) {
            const f = UNITS[r.unit.toLowerCase()][1] / UNITS[uMain[0]][1];
            mUnit.set(k, rnd(base * f, decOf(base) + Math.max(0, Math.round(-Math.log10(f)))));
          }
          return;
        }
        if (r.thou) {
          mThou.set(k, base);
          return;
        }
        if (decs.size > 1 || r.dec === "virgule" || r.dec === "entier" || r.dec === "point" || r.dec === "scientifique") {
          if (typeof k === "string") mDec.set(k, base);
        }
      });
      asN.forEach(([k, r]) => {
        if (r.text) mTxt.set(k, null);
      });
      const mTrail = new Map(R.filter(([k, r]) => r.trail && !r.unit && !r.cens).map(([k, r]) => [k, r.v]));
      add(
        "point_final",
        "mineur",
        TT(
          "Nombres écrits avec un séparateur final (« 35. ») : lus comme des nombres (35)",
          'Numbers with a trailing separator ("35.") read as numbers'
        ),
        mTrail,
        { auto: true }
      );
      if (decs.size > 1)
        add(
          "decimale",
          "majeur",
          TT("Séparateurs décimaux mélangés (virgule et point) : valeurs converties en nombres", "Mixed decimal separators"),
          new Map([...mDec].filter(([k]) => /[.,]/.test(k))),
          { auto: true }
        );
      add("milliers", "majeur", TT("Séparateurs de milliers (« 1 200 », « 1.200,5 ») : retirés", "Thousands separators"), mThou, {
        auto: true
      });
      if (units.size === 1)
        add(
          "unite",
          "mineur",
          TT(
            `Unité écrite dans la valeur (${uMain[0]}) : retirée${info.unit ? "" : " et reportée au dictionnaire"}`,
            "Unit written in the value"
          ),
          mUnit,
          { auto: true, unit: uMain[0] }
        );
      else if (convertible)
        add(
          "unite",
          "majeur",
          TT(
            `Unités différentes (${[...units.entries()].map(([u, c]) => `${u} : ${c}`).join(" ; ")}) : conversion en ${uMain[0]}`,
            "Different units: converted"
          ),
          mUnit,
          { auto: true, unit: uMain[0] }
        );
      else if (units.size > 1)
        issues.push({
          code: "unite_mixte",
          sev: "bloquant",
          label: TT(
            `Unités différentes non convertibles automatiquement (${[...units.entries()].map(([u, c]) => `${u} : ${c}`).join(" ; ")})`,
            "Different units"
          ),
          map: new Map(R.filter(([, r]) => r.unit).map(([k]) => [k, null])),
          n: R.filter(([, r]) => r.unit).reduce((s, [k]) => s + freq.get(k), 0),
          examples: R.filter(([, r]) => r.unit)
            .slice(0, 4)
            .map(([k]) => [k, null]),
          manual: true
        });
      add("pourcentage", "mineur", TT("Signe % dans la valeur : retiré (valeur en %)", "Percent sign removed"), mPct, { auto: true });
      add(
        "censure",
        "majeur",
        TT(
          "Valeurs censurées (« < 0,5 », « > 100 ») : proposition = valeur seuil ; à décider (seuil, manquant ou méthode adaptée)",
          "Censored values"
        ),
        mCens,
        {}
      );
      add(
        "texte_numerique",
        "majeur",
        TT("Texte dans une variable numérique (« non fait », « ? ») : proposition = manquant", "Text in a numeric variable"),
        mTxt,
        {}
      );
      // codes sentinelles et erreurs d'échelle
      const xs = [];
      vals.forEach(v => {
        if (miss(v)) return;
        const r = readNum(clean(String(v)));
        if (!r.text && !r.cens) xs.push(r.v * (r.unit && convertible ? UNITS[r.unit.toLowerCase()][1] / UNITS[uMain[0]][1] : 1));
      });
      xs.sort((a, b) => a - b);
      if (xs.length >= 10) {
        const q = p => xs[Math.floor(p * (xs.length - 1))];
        const q1 = q(0.25),
          q3 = q(0.75),
          med = q(0.5),
          iqr = q3 - q1 || Math.abs(med) * 0.1 || 1;
        const SENT = [99, 999, 9999, 99999, -1, -9, -99, -999, -9999, 888, 8888, 777, 7777];
        const mS = new Map();
        R.forEach(([k, r]) => {
          if (
            !r.cens &&
            SENT.includes(r.v) &&
            (freq.get(k) >= 2 || /^-?9+$|^-1$/.test(String(r.v))) &&
            (r.v > q3 + 5 * iqr || r.v < q1 - 5 * iqr || (fin(info.max) && r.v > info.max) || (fin(info.min) && r.v < info.min))
          )
            mS.set(k, null);
        });
        add(
          "sentinelle",
          "majeur",
          TT("Codes de données manquantes déguisés en nombres (999, −99…) : proposition = manquant", "Sentinel missing-value codes"),
          mS,
          {}
        );
        /* unités alternatives connues (kPa, g/L, mg/L, fraction, °F) : facteur exact proposé, jamais coché d'office */
        const nm = String(info.name || "") + " " + String(info.label || "");
        const unitDico = String(info.unit || "");
        const altU = SC_ALT.find(a => a.rx.test(nm));
        const mAlt = new Map();
        if (altU)
          R.forEach(([k, r]) => {
            if (r.cens || mS.has(k) || !(r.v > 0)) return;
            const z = altU.conv(r.v, med);
            if (z !== null && z !== undefined) mAlt.set(k, z);
          });
        if (mAlt.size && [...mAlt.keys()].reduce((a, k) => a + freq.get(k), 0) <= 0.25 * nn)
          add(
            "unite_alt",
            "majeur",
            TT(
              `Valeurs probablement dans une autre unité (${altU.lab}) : proposition = conversion (à vérifier, non cochée d'office)`,
              `Values probably in another unit (${altU.lab}): conversion proposed`
            ),
            mAlt,
            {}
          );
        const wide = SC_WIDE.test(nm) || /mol|\/\s*(l|dl|ml|µl|mm3)\b|g\/l|ui\/|iu\//i.test(unitDico);
        if (wide) {
          const mB = new Map();
          if (fin(info.min) || fin(info.max))
            R.forEach(([k, r]) => {
              if (r.cens || mS.has(k) || mAlt.has(k)) return;
              if ((fin(info.max) && r.v > info.max) || (fin(info.min) && r.v < info.min)) mB.set(k, r.v);
            });
          add(
            "hors_bornes",
            "majeur",
            TT(
              `Valeurs hors des bornes plausibles du dictionnaire (${fin(info.min) ? info.min : "—"} à ${fin(info.max) ? info.max : "—"}) : à vérifier à la source ; aucune correction proposée (variable biologique à large étendue)`,
              "Values outside plausible bounds: check at source; no fix proposed"
            ),
            mB,
            { manual: true, flagOnly: true }
          );
        } else if (med > 0 && q1 > 0 && q3 / q1 < 3) {
          const mSc = new Map(),
            mAb = new Map();
          let cnt = 0;
          const lq1 = Math.log10(q1),
            lq3 = Math.log10(q3),
            liqr = Math.max(lq3 - lq1, 0.02);
          const intShare = xs.filter(Number.isInteger).length / xs.length;
          R.forEach(([k, r]) => {
            if (r.cens || !(r.v > 0) || mS.has(k)) return;
            const L = Math.log10(r.v / med),
              kk = Math.round(L);
            const lv = Math.log10(r.v),
              lc = lv - kk,
              cv = r.v / Math.pow(10, kk);
            const inPl = fin(info.min) && fin(info.max) && cv >= info.min && cv <= info.max;
            const down = kk <= -1 && ((intShare >= 0.9 && !Number.isInteger(r.v)) || (fin(info.min) && r.v < info.min && inPl));
            const up = kk >= 1 && (lv > lq3 + 3 * liqr || (fin(info.max) && r.v > info.max && inPl));
            if (Math.abs(L - kk) < 0.35 && (up || down) && lc >= lq1 - liqr && lc <= lq3 + liqr) {
              if (mAlt.has(k)) return;
              const z = rnd(r.v / Math.pow(10, kk), decOf(r.v) + Math.max(0, kk));
              if (SC_SCALE_UNIT(nm, kk) && (!fin(info.min) || z >= info.min) && (!fin(info.max) || z <= info.max)) {
                mSc.set(k, z);
                cnt += freq.get(k);
              } else mAb.set(k, r.v);
            }
          });
          if (cnt && cnt <= 0.25 * nn)
            add(
              "echelle",
              "majeur",
              TT(
                `Erreurs d'unité probables (taille en m ou en mm au lieu de cm, poids en g au lieu de kg… ; médiane ${fmtFr(med)}) : proposition = conversion, à vérifier`,
                "Probable unit errors (height in m, weight in g…)"
              ),
              mSc,
              {}
            );
          add(
            "aberrante",
            "majeur",
            TT(
              `Valeurs aberrantes à vérifier (environ ×10 ou ÷10 par rapport à la médiane ${fmtFr(med)}) : aucune correction proposée — vérifiez à la source, puis saisissez la valeur ou laissez-la`,
              "Outlying values to check: no fix proposed"
            ),
            mAb,
            { manual: true, flagOnly: true }
          );
        }
      }
    }
    if (kind === "modalite" || kind === "identifiant") {
      const cur = dist.map(k => [k, clean(k)]);
      const fq = new Map();
      cur.forEach(([k, c]) => fq.set(c, (fq.get(c) || 0) + freq.get(k)));
      const al = (info.allowed || []).map(String);
      const byFold = new Map();
      [...fq.keys()].forEach(c => {
        const f = fold(c);
        if (!byFold.has(f)) byFold.set(f, []);
        byFold.get(f).push(c);
      });
      if (kind === "identifiant") {
        const mId = new Map();
        const pat = s => s.replace(/[A-Za-z]/g, "A").replace(/\d/g, "9");
        const pats = new Map();
        cur.forEach(([k, c]) => {
          const p = pat(c.toUpperCase());
          pats.set(p, (pats.get(p) || 0) + freq.get(k));
        });
        const main = [...pats.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const allUpper = cur.filter(([, c]) => c === c.toUpperCase()).length >= cur.length / 2;
        cur.forEach(([k, c]) => {
          let z = allUpper ? c.toUpperCase() : c;
          const p = pat(z);
          if (p !== main) {
            const dm = main.match(/9+$/),
              dp = p.match(/9+$/);
            if (dm && dp && main.slice(0, -dm[0].length) === p.slice(0, -dp[0].length) && dp[0].length < dm[0].length)
              z = z.replace(/\d+$/, d => d.padStart(dm[0].length, "0"));
          }
          if (z !== k) mId.set(k, z);
        });
        add(
          "identifiant",
          "majeur",
          TT(
            `Identifiants au format irrégulier (format principal ${main}) : casse, espaces et zéros initiaux harmonisés — vérifiez la concordance avec les autres tables`,
            "Irregular identifiers"
          ),
          mId,
          {}
        );
        const dup = [...fq.entries()].filter(([, c]) => c > 1);
        if (dup.length && (info.unique || info.dupCheck))
          issues.push({
            code: "doublon",
            sev: "bloquant",
            label: TT(`Identifiants en double (${dup.length})`, "Duplicate identifiers"),
            map: new Map(dup.map(([k]) => [k, null])),
            n: dup.reduce((s, x) => s + x[1], 0),
            examples: dup.slice(0, 4).map(([k]) => [k, null]),
            manual: true
          });
        return finish();
      }
      const canon = vs => {
        const inAl = vs.find(v => al.includes(v));
        if (inAl) return inAl;
        return vs.slice().sort((a, b) => fq.get(b) - fq.get(a))[0];
      };
      const mCase = new Map();
      byFold.forEach(vs => {
        if (vs.length < 2 && !(al.length && !al.includes(vs[0]) && al.find(a => fold(a) === fold(vs[0])))) return;
        const c0 = al.find(a => fold(a) === fold(vs[0])) || canon(vs);
        cur.forEach(([k, c]) => {
          if (vs.includes(c) && k !== c0) mCase.set(k, c0);
        });
      });
      add(
        "casse",
        "mineur",
        TT("Même modalité écrite de plusieurs façons (casse, accents, espaces)", "Same category written several ways"),
        mCase,
        { auto: true }
      );
      const mapped = c => mCase.get(c) ?? c;
      const keys = [...new Set(cur.map(([, c]) => mapped(c)))];
      const fk = keys.map(fold);
      // oui / non
      const isY = fk.filter(f => YES.has(f)),
        isN = fk.filter(f => NO.has(f));
      if ((new Set(isY).size > 1 || new Set(isN).size > 1) && isY.length + isN.length >= keys.length - 0) {
        const yes =
          al.find(a => YES.has(fold(a))) ||
          (keys.find(k => fold(k) === "oui")
            ? "Oui"
            : keys.filter(k => YES.has(fold(k))).sort((a, b) => (fq.get(b) || 0) - (fq.get(a) || 0))[0]);
        const no =
          al.find(a => NO.has(fold(a))) ||
          (keys.find(k => fold(k) === "non")
            ? "Non"
            : keys.filter(k => NO.has(fold(k))).sort((a, b) => (fq.get(b) || 0) - (fq.get(a) || 0))[0]);
        const mB = new Map();
        cur.forEach(([k, c]) => {
          const f = fold(mapped(c));
          const z = YES.has(f) ? yes : NO.has(f) ? no : null;
          if (z && z !== k && !mCase.has(k)) mB.set(k, z);
        });
        add(
          "oui_non",
          "majeur",
          TT(`Codes oui/non mélangés (${[...new Set(keys)].join(", ")}) → ${yes} / ${no}`, "Mixed yes/no codes"),
          mB,
          { auto: true }
        );
      }
      // sexe
      const sx = fk.filter(f => SEXH.has(f) || SEXF.has(f));
      if (/sex|genre/i.test(info.name || "") && sx.length >= keys.length - 0 && new Set(fk).size > 2) {
        const top = g => keys.filter(k => g.has(fold(k))).sort((a, b) => (fq.get(b) || 0) - (fq.get(a) || 0))[0];
        const hh = al.find(a => SEXH.has(fold(a))) || top(SEXH),
          ff = al.find(a => SEXF.has(fold(a))) || top(SEXF);
        const mX = new Map();
        cur.forEach(([k, c]) => {
          const f = fold(mapped(c));
          const z = SEXH.has(f) ? hh : SEXF.has(f) ? ff : null;
          if (z && z !== k && !mCase.has(k)) mX.set(k, z);
        });
        add("synonymes", "majeur", TT(`Synonymes mélangés (${keys.join(", ")}) → ${hh} / ${ff}`, "Mixed synonyms"), mX, {});
      }
      // fautes de frappe
      {
        const mT = new Map();
        const tot = keys.map(k => [k, cur.filter(([, c]) => mapped(c) === k).reduce((s, [kk]) => s + freq.get(kk), 0)]);
        const big = tot.filter(([, c]) => c >= 5);
        tot.forEach(([k, c]) => {
          const f = fold(k);
          if (c > 2 || f.length < 4 || (al.length && al.includes(k))) return;
          const cand = big.filter(([b, cb]) => b !== k && cb >= 5 * c && lev(f, fold(b)) <= (f.length >= 8 ? 2 : 1));
          if (cand.length === 1)
            cur.forEach(([kk, cc]) => {
              if (mapped(cc) === k) mT.set(kk, cand[0][0]);
            });
        });
        add("faute", "majeur", TT("Fautes de frappe probables (variante rare proche d'une modalité fréquente)", "Probable typos"), mT, {});
        /* variantes proches, quelle que soit leur fréquence (Orlea / Orlean, LeMan / LeMans, Brive / Brives) : à valider, jamais cochées d'office */
        const mV = new Map();
        const near = (a, b) => {
          const fa = fold(a),
            fb = fold(b);
          if (fa === fb) return false;
          const L = Math.min(fa.length, fb.length);
          if (L < 4) return false;
          if (lev(fa, fb) <= (L >= 8 ? 2 : 1)) return true;
          return Math.abs(fa.length - fb.length) === 1 && (fa.startsWith(fb) || fb.startsWith(fa));
        };
        const tk = tot.filter(([k]) => !mT.has(k) && !(al.length && al.includes(k))).sort((a, b) => b[1] - a[1]);
        const isNumK = k => /^[-+]?\d+([.,]\d+)?$/.test(k);
        tk.forEach(([k, c], i) => {
          if (isNumK(k)) return;
          const big2 = tk.slice(0, i).find(([b]) => !isNumK(b) && !mV.has(b) && near(k, b));
          if (big2)
            cur.forEach(([kk, cc]) => {
              if (mapped(cc) === k && !mT.has(kk)) mV.set(kk, big2[0]);
            });
        });
        add(
          "variante",
          "majeur",
          TT(
            "Variantes d'écriture proches (fautes de frappe probables) : regroupement proposé sous la forme la plus fréquente, à valider",
            "Close spelling variants: grouping proposed, to validate"
          ),
          mV,
          { manual: true }
        );
      }
      // zéros non significatifs (« 06 » → « 6 ») : valeur autorisée, ou présente sans zéro dans la colonne, ou codes tous numériques
      {
        const mZ = new Map();
        const allNum = keys.every(k => /^[-+]?\d+([.,]\d+)?$/.test(k));
        cur.forEach(([k, c]) => {
          const v = mapped(c);
          if (!/^0+\d+$/.test(v)) return;
          const z = String(Number(v));
          if ((al.length && al.includes(z)) || (!al.length && (keys.includes(z) || allNum))) mZ.set(k, z);
        });
        add(
          "zero_initial",
          "majeur",
          TT(
            "Zéros non significatifs (« 06 » pour 6) : proposition = valeur sans le zéro",
            'Leading zeros ("06" for 6): value without the zero'
          ),
          mZ,
          { auto: true }
        );
      }
      // hors liste
      if (al.length) {
        const fixedOf = k => {
          for (const is of issues) if (is.map.has(k) && is.map.get(k) !== null) return is.map.get(k);
          return null;
        };
        const mH = new Map();
        cur.forEach(([k, c]) => {
          const z = fixedOf(k) ?? mapped(c);
          if (!al.includes(z) && !al.some(a => fold(a) === fold(z))) mH.set(k, null);
        });
        add(
          "hors_liste",
          "majeur",
          TT(
            `Valeurs hors de la liste autorisée du dictionnaire (${al.join(", ")}) : à recoder à la main`,
            "Values not in the allowed list"
          ),
          mH,
          { manual: true }
        );
      }
    }
    return finish();
    function finish() {
      const bad = new Set();
      issues.forEach(is => is.map.forEach((_, k) => bad.add(k)));
      const nBad = vals.reduce((s, v) => s + (!miss(v) && bad.has(String(v)) ? 1 : 0), 0);
      return { issues, n, nNonMiss: nn, nOk: nn - nBad, kind };
    }
  }
  /** Noms de colonnes non standard (espaces, accents, caractères spéciaux, début par un chiffre) ; doublons à la casse près. */
  function colNames(cols) {
    const out = [];
    const seen = new Map();
    cols.forEach(c => {
      const f = fold(c);
      if (seen.has(f) && seen.get(f) !== c)
        out.push({ col: c, label: TT(`Nom proche de « ${seen.get(f)} » (casse ou accents)`, "Name close to another") });
      seen.set(f, c);
      if (/\s/.test(c) || /[^\w]/.test(c) || /^\d/.test(c) || /[^\x00-\x7f]/.test(c))
        out.push({
          col: c,
          label: TT(
            "Nom avec espaces, accents ou caractères spéciaux : risque d'erreur dans R, Python ou SQL (proposition : " +
              fold(c)
                .replace(/[^\w]+/g, "_")
                .replace(/^(\d)/, "_$1") +
              ")",
            "Name with spaces or special characters"
          )
        });
    });
    return out;
  }
  return { analyze, colNames, readDate, readNum, fixMojibake, normSp, fold, lev };
})();
if (typeof module !== "undefined") module.exports = SC;
