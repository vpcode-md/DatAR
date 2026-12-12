// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Confidentialité des envois vers une API (Claude ou autre) : masquage réversible par une clé locale.
   - identifiants → jetons HMAC-SHA-256 (clé secrète) ; table jeton → identifiant gardée dans la clé ;
   - modalités → codes « V03_2 » (ordre aléatoire, ou conservé pour les variables ordinales) ;
   - dates → décalage aléatoire par patient (intervalles conservés) ;
   - variables numériques → transformation affine secrète x' = a·x + b (a > 0) : p, corrélations, rangs, AUC,
     OR des variables qualitatives inchangés ; moyennes, écarts-types et coefficients restitués exactement ;
   - noms de variables → alias V01, V02… ; ordre des lignes mélangé.
   C'est une pseudonymisation (RGPD : données personnelles tant que la clé existe), pas une anonymisation.
   Vérifié : restitution exacte des données et des statistiques (moteur et statsmodels), tests/moteur/gen_mask.js.
   ===================================================================== */
const MK = (() => {
  const PGX = typeof PG !== "undefined" ? PG : { task: () => null, step() {}, done() {}, note() {} };
  const num = v => {
    if (typeof v === "number") return v;
    const s = String(v ?? "")
      .trim()
      .replace(/\s/g, "")
      .replace(",", ".");
    return s === "" ? NaN : Number(s);
  };
  const TT = typeof T === "function" ? T : a => a;
  /* ---------------- SHA-256 et HMAC (FIPS 180-4, RFC 2104) ---------------- */
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
    0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
    0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
    0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
    0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  function sha256(msg) {
    const l = msg.length;
    const nb = ((l + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(nb);
    m.set(msg);
    m[l] = 0x80;
    const bits = l * 8;
    for (let i = 0; i < 8; i++) m[nb - 1 - i] = i < 4 ? (bits >>> (8 * i)) & 255 : Math.floor(bits / 2 ** (8 * i)) & 255;
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const W = new Uint32Array(64);
    const rot = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < nb; o += 64) {
      for (let t = 0; t < 16; t++) W[t] = (m[o + 4 * t] << 24) | (m[o + 4 * t + 1] << 16) | (m[o + 4 * t + 2] << 8) | m[o + 4 * t + 3];
      for (let t = 16; t < 64; t++) {
        const s0 = rot(W[t - 15], 7) ^ rot(W[t - 15], 18) ^ (W[t - 15] >>> 3),
          s1 = rot(W[t - 2], 17) ^ rot(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = rot(e, 6) ^ rot(e, 11) ^ rot(e, 25),
          ch = (e & f) ^ (~e & g),
          t1 = (h + S1 + ch + K[t] + W[t]) | 0,
          S0 = rot(a, 2) ^ rot(a, 13) ^ rot(a, 22),
          mj = (a & b) ^ (a & c) ^ (b & c),
          t2 = (S0 + mj) | 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      H[0] += a;
      H[1] += b;
      H[2] += c;
      H[3] += d;
      H[4] += e;
      H[5] += f;
      H[6] += g;
      H[7] += h;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
      out[4 * i] = H[i] >>> 24;
      out[4 * i + 1] = (H[i] >>> 16) & 255;
      out[4 * i + 2] = (H[i] >>> 8) & 255;
      out[4 * i + 3] = H[i] & 255;
    }
    return out;
  }
  const enc = s => new TextEncoder().encode(String(s));
  const hex = u => Array.from(u, b => b.toString(16).padStart(2, "0")).join("");
  const unhex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
  function hmac(keyBytes, msgBytes) {
    let k = keyBytes.length > 64 ? sha256(keyBytes) : keyBytes;
    const kp = new Uint8Array(64);
    kp.set(k);
    const ip = kp.map(b => b ^ 0x36),
      op = kp.map(b => b ^ 0x5c);
    const inner = new Uint8Array(64 + msgBytes.length);
    inner.set(ip);
    inner.set(msgBytes, 64);
    const ih = sha256(inner);
    const outer = new Uint8Array(96);
    outer.set(op);
    outer.set(ih, 64);
    return sha256(outer);
  }
  const hmacHex = (keyHex, s) => hex(hmac(unhex(keyHex), enc(s)));
  /** Nombre pseudo-aléatoire uniforme [0, 1) dérivé de la clé et d'une étiquette (reproductible avec la même clé). */
  const u01 = (keyHex, label) => {
    const h = hmac(unhex(keyHex), enc(label));
    return (((h[0] << 24) >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3]) / 4294967296;
  };
  function newKey() {
    const b = new Uint8Array(32);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(b);
    else {
      const c = require("crypto");
      b.set(c.randomBytes(32));
    }
    return hex(b);
  }
  const sig = (x, d) => parseFloat(Number(x).toPrecision(d));
  const decOf = v => {
    const s = String(v).trim().replace(",", ".");
    const m = s.match(/\.(\d+)$/);
    return m ? Math.min(8, m[1].length) : 0;
  };
  const roundTo = (x, d) => {
    const f = Math.pow(10, d);
    return Math.round(x * f) / f;
  };
  /* ---------------- dates ---------------- */
  /** Dates : AAAA-MM-JJ, AAAA/MM/JJ, JJ/MM/AAAA, JJ-MM-AAAA, JJ.MM.AAAA, JJ/MM/AA (pivot 50), avec heure éventuelle ; dates Excel (numéro de série).
   *  Le format d'origine est conservé (ordre, séparateur, zéros, année sur 2 ou 4 chiffres, heure). */
  const TIME = /^(?:[ T]\d{1,2}[:h]\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
  const mkD = (y, mo, d, f) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || !TIME.test(f.rest)) return null;
    const t = Date.UTC(y, mo - 1, d);
    const z = new Date(t);
    if (z.getUTCMonth() !== mo - 1 || z.getUTCDate() !== d) return null;
    return { t, f };
  };
  const parseDate = s => {
    const str = String(s).trim();
    let m;
    if ((m = str.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(.*)$/)))
      return mkD(+m[1], +m[3], +m[4], { o: "ymd", sep: m[2], pm: m[3].length === 2, pd: m[4].length === 2, rest: m[5] });
    if ((m = str.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(.*)$/))) {
      const y2 = m[4].length === 2;
      return mkD(y2 ? (+m[4] < 50 ? 2000 : 1900) + +m[4] : +m[4], +m[3], +m[1], {
        o: "dmy",
        sep: m[2],
        pd: m[1].length === 2,
        pm: m[3].length === 2,
        y2,
        rest: m[5]
      });
    }
    if ((m = str.match(/^(\d{5})(\.\d+)?$/)) && +m[1] > 20000 && +m[1] < 80000)
      return { t: (+m[1] - 25569) * 86400000, f: { o: "serial", rest: m[2] || "" } };
    return null;
  };
  const p2 = (v, on) => (on ? String(v).padStart(2, "0") : String(v));
  const fmtDate = (t, f) => {
    if (f.o === "serial") return String(Math.round(t / 86400000) + 25569) + f.rest;
    const z = new Date(t),
      y = z.getUTCFullYear(),
      mo = z.getUTCMonth() + 1,
      d = z.getUTCDate();
    return (
      (f.o === "ymd"
        ? `${y}${f.sep}${p2(mo, f.pm)}${f.sep}${p2(d, f.pd)}`
        : `${p2(d, f.pd)}${f.sep}${p2(mo, f.pm)}${f.sep}${f.y2 ? String(y % 100).padStart(2, "0") : y}`) + f.rest
    );
  };
  /** style : zéros initiaux du jour et du mois propres à la colonne (sinon déduits de la valeur). */
  const shiftDate = (s, days, style) => {
    const p = parseDate(s);
    if (!p) return null;
    if (style && p.f.o !== "serial") {
      if (style.pd !== null) p.f.pd = style.pd;
      if (style.pm !== null) p.f.pm = style.pm;
    }
    return fmtDate(p.t + days * 86400000, p.f);
  };
  /** Zéros initiaux d'une colonne de dates : vrai si une valeur < 10 en a, faux si une valeur < 10 n'en a pas, inconnu sinon. */
  const padStyle = vals => {
    let pd = null,
      pm = null;
    for (const v of vals) {
      const m = String(v ?? "")
        .trim()
        .match(/^(?:\d{4}[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4})/);
      if (!m) continue;
      const dd = m[2] ?? m[3],
        mm = m[1] ?? m[4];
      if (+dd < 10) pd = pd === null ? dd.length === 2 : pd && dd.length === 2;
      if (+mm < 10) pm = pm === null ? mm.length === 2 : pm && mm.length === 2;
    }
    return { pd: pd ?? true, pm: pm ?? true };
  };
  /** Décalage d'un patient (jours, entier dans [−D, D]) ; sans identifiant : décalage global. */
  const shiftOf = (keyHex, id, D) =>
    Math.floor(u01(keyHex, id === null || id === undefined ? "date|global" : "date|" + id) * (2 * D + 1)) - D;

  /** Masque une table. vars : [{ col, label, nature, kind }] avec kind ∈ token | affine | codes | codes_ord | date | keep | drop.
   *  idCol : colonne identifiant (jetons et décalage des dates par patient). Retourne { rows, aliases, schema, key, check }. */
  function maskTable(rows, vars, o = {}) {
    const keyHex = o.keyHex || newKey();
    const D = o.dateDays ?? 180;
    const out = vars.filter(v => v.kind !== "drop");
    const key = {
      format: "DatAR-cle-masquage",
      v: 1,
      created: o.now || new Date().toISOString(),
      project: o.project || "",
      table: o.table || "",
      secret: keyHex,
      idCol: o.idCol || null,
      dateDays: D,
      vars: [],
      ids: {}
    };
    const nm = out.length;
    const ord = out.map((_, i) => i).sort((a, b) => u01(keyHex, "alias|" + out[a].col) - u01(keyHex, "alias|" + out[b].col));
    const w = String(nm).length < 2 ? 2 : String(nm).length;
    ord.forEach((i, q) => {
      out[i].alias = "V" + String(q + 1).padStart(w, "0");
    });
    const tc = new Map();
    const tok = v => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      const s0 = String(v).trim();
      let t = tc.get(s0);
      if (!t) {
        t = "P" + hmacHex(keyHex, "id|" + s0).slice(0, 12);
        tc.set(s0, t);
        key.ids[t] = s0;
      }
      return t;
    };
    const sc = new Map();
    const shiftC = id => {
      const k = id === null ? "\u0000" : id;
      let v = sc.get(k);
      if (v === undefined) {
        v = shiftOf(keyHex, id, D);
        sc.set(k, v);
      }
      return v;
    };
    for (const v of out) {
      const kv = { col: v.col, alias: v.alias, label: v.label || v.col, nature: v.nature || "", kind: v.kind };
      if (v.kind === "affine") {
        const x = rows.map(r => num(r[v.col])).filter(Number.isFinite);
        const m = x.reduce((a, b) => a + b, 0) / (x.length || 1);
        const sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, x.length - 1)) || 1;
        kv.a = sig(Math.exp(Math.log(0.5) + u01(keyHex, "a|" + v.col) * Math.log(4)), 6);
        kv.b = sig((u01(keyHex, "b|" + v.col) - 0.5) * 20 * sd, 4) || 1;
        kv.dec = Math.max(
          0,
          ...rows
            .map(r => r[v.col])
            .filter(z => Number.isFinite(num(z)))
            .map(decOf)
        );
      }
      if (v.kind === "codes" || v.kind === "codes_ord") {
        const lv =
          v.levels ||
          [
            ...new Set(
              rows
                .map(r => r[v.col])
                .filter(z => z !== null && z !== undefined && String(z).trim() !== "")
                .map(z => String(z).trim())
            )
          ].sort();
        const perm = lv.map((_, k) => k);
        if (v.kind === "codes") perm.sort((a, b) => u01(keyHex, "lv|" + v.col + "|" + lv[a]) - u01(keyHex, "lv|" + v.col + "|" + lv[b]));
        kv.codes = {};
        perm.forEach((k, q) => {
          kv.codes[lv[k]] = `${v.alias}_${q + 1}`;
        });
      }
      if (v.kind === "date") kv.style = padStyle(rows.map(r => r[v.col]));
      key.vars.push(kv);
    }
    const idv = key.vars.find(v => v.col === key.idCol);
    key.idAlias = idv ? idv.alias : null;
    const pgM = PGX.task(TT("Masquage", "Masking"), 10, false);
    PGX.step(pgM, 1, 5);
    const pgR = PGX.task(TT("Masquage des lignes", "Masking rows"), rows.length, false);
    const masked = rows.map((r, ri) => {
      if ((ri & 1023) === 0) PGX.step(pgR, ri);
      const id = key.idCol ? (r[key.idCol] === null || r[key.idCol] === undefined ? null : String(r[key.idCol]).trim()) : null;
      const m = {};
      for (const kv of key.vars) {
        const x = r[kv.col];
        if (x === null || x === undefined || String(x).trim() === "") {
          m[kv.alias] = null;
          continue;
        }
        if (kv.kind === "token") m[kv.alias] = tok(x);
        else if (kv.kind === "affine") {
          const z = num(x);
          m[kv.alias] = Number.isFinite(z) ? sig(kv.a * z + kv.b, 15) : null;
        } else if (kv.kind === "codes" || kv.kind === "codes_ord") m[kv.alias] = kv.codes[String(x).trim()] ?? null;
        else if (kv.kind === "date") m[kv.alias] = shiftDate(x, shiftC(key.idCol ? id : null), kv.style);
        else m[kv.alias] = x;
      }
      return m;
    });
    PGX.step(pgM, 6, 1);
    PGX.note(pgM, TT("Mélange des lignes", "Shuffling rows"));
    const ru = masked.map((_, i) => u01(keyHex, "row|" + i));
    const perm = masked.map((_, i) => i).sort((a, b) => ru[a] - ru[b]);
    const rowsM = perm.map(i => masked[i]);
    const aliases = ord.map(i => out[i].alias);
    const schema = aliases.map(al => {
      const kv = key.vars.find(v => v.alias === al);
      return { alias: al, nature: kv.nature, kind: kv.kind, levels: kv.codes ? Object.values(kv.codes).sort() : null };
    });
    // vérification : la restitution redonne exactement les données d'origine
    PGX.step(pgM, 7, 3);
    PGX.note(pgM, TT("Vérification de la restitution de chaque cellule", "Checking that every cell can be restored"));
    const back = restoreRows(rowsM, key);
    let bad = 0;
    const orig = perm.map(i => rows[i]);
    back.forEach((b, i) => {
      for (const kv of key.vars) {
        const x0 = orig[i][kv.col],
          x1 = b[kv.col];
        const e0 = x0 === null || x0 === undefined || String(x0).trim() === "";
        if (e0 && (x1 === null || x1 === undefined)) continue;
        if (kv.kind === "affine") {
          if (!(Number.isFinite(num(x0)) ? Math.abs(num(x0) - x1) < 1e-9 * Math.max(1, Math.abs(num(x0))) : x1 === null)) bad++;
        } else if (kv.kind === "date") {
          const p0 = parseDate(x0),
            p1 = x1 === null ? null : parseDate(x1);
          if (p0 ? !(p1 && p1.t === p0.t) : x1 !== null) bad++;
        } /* date : même jour (le format d'une colonne aux zéros mélangés est harmonisé) */
        else if (kv.kind !== "keep" && String(x0).trim() !== String(x1)) bad++;
      }
    });
    PGX.done(pgM);
    return { rows: rowsM, aliases, schema, key, check: { cells: back.length * key.vars.length, mismatches: bad } };
  }

  /** Restitution d'une table renvoyée : colonnes dont l'en-tête est un alias, et toute cellule contenant un code ou un jeton. */
  function restoreRows(rows, key) {
    const byAlias = new Map(key.vars.map(v => [v.alias, v]));
    const codeMap = new Map();
    key.vars.forEach(v => {
      if (v.codes) Object.entries(v.codes).forEach(([o, c]) => codeMap.set(c, o));
    });
    const idA = key.idAlias;
    const sc = new Map();
    const shiftC = id => {
      const k = id === null ? "\u0000" : id;
      let v = sc.get(k);
      if (v === undefined) {
        v = shiftOf(key.secret, id, key.dateDays);
        sc.set(k, v);
      }
      return v;
    };
    return rows.map(r => {
      const id = idA && r[idA] !== undefined && r[idA] !== null ? (key.ids[String(r[idA])] ?? null) : null;
      const o = {};
      for (const [h, x] of Object.entries(r)) {
        const kv = byAlias.get(h);
        const name = kv ? kv.col : restoreText(h, key);
        if (x === null || x === undefined || String(x).trim() === "") {
          o[name] = null;
          continue;
        }
        if (kv && kv.kind === "affine") {
          const z = num(x);
          o[name] = Number.isFinite(z) ? roundTo((z - kv.b) / kv.a, kv.dec) : x;
        } else if (kv && kv.kind === "date")
          o[name] =
            key.idCol && id === null ? `${x} (décalée : identifiant absent)` : shiftDate(x, -shiftC(key.idCol ? id : null), kv.style);
        else if (kv && kv.kind === "token") o[name] = key.ids[String(x)] ?? x;
        else if (typeof x === "string" && codeMap.has(x.trim())) o[name] = codeMap.get(x.trim());
        else o[name] = typeof x === "string" ? restoreText(x, key) : x;
      }
      return o;
    });
  }
  /** Restitution d'un texte : codes de modalités, alias de variables (avec le libellé), jetons d'identifiants. */
  function restoreText(s, key, o = {}) {
    const codeMap = new Map();
    key.vars.forEach(v => {
      if (v.codes) Object.entries(v.codes).forEach(([lv, c]) => codeMap.set(c, `${o.labels ? v.label : v.col} = ${lv}`));
    });
    const al = new Map(key.vars.map(v => [v.alias, o.labels ? v.label : v.col]));
    return String(s)
      .replace(/\bV\d{2,4}_\d+\b/g, c => codeMap.get(c) ?? c)
      .replace(/\bV\d{2,4}\b/g, a => al.get(a) ?? a)
      .replace(/\bP[0-9a-f]{12}\b/g, t => key.ids[t] ?? t);
  }
  /** Statistique calculée sur les données masquées → valeur exacte. kind : level | scale | variance | slope | logslope | ratio | invariant. */
  function restoreStat(kind, vals, key, aliasY, aliasX) {
    const V = a => key.vars.find(v => v.alias === a);
    const y = aliasY ? V(aliasY) : null,
      x = aliasX ? V(aliasX) : null;
    const ay = y && y.kind === "affine" ? y.a : 1,
      by = y && y.kind === "affine" ? y.b : 0,
      ax = x && x.kind === "affine" ? x.a : 1;
    return vals.map(v => {
      switch (kind) {
        case "level":
          return (v - by) / ay;
        case "scale":
          return v / ay;
        case "variance":
          return v / (ay * ay);
        case "slope":
          return (v * ax) / ay;
        case "logslope":
          return v * ax;
        case "ratio":
          return Math.exp(Math.log(v) * ax);
        default:
          return v;
      }
    });
  }

  /* ---------------- niveau 1 : fiche de structure (aucune donnée individuelle) ---------------- */
  /** vars : [{ name, label, nature, values }] ; o.minCell : effectifs < minCell masqués ; o.minmax : afficher min et max. */
  function structureSheet(vars, o = {}) {
    const minCell = o.minCell ?? 5;
    const f = o.fmt || (x => String(x));
    const cnt = k => (k > 0 && k < minCell ? `< ${minCell}` : String(k));
    const lines = [];
    for (const v of vars) {
      const nm = o.alias ? v.alias : v.name;
      const miss = v.values.filter(x => x === null || x === undefined || String(x).trim() === "").length;
      const n = v.values.length - miss;
      let desc = "";
      if (v.nature === "continue") {
        const x = v.values
          .map(num)
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
        if (x.length >= minCell) {
          const q = p => x[Math.min(x.length - 1, Math.floor(p * (x.length - 1)))];
          const m = x.reduce((a, b) => a + b, 0) / x.length;
          const sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, x.length - 1));
          desc = `moyenne ${f(m)}, écart-type ${f(sd)}, médiane ${f(q(0.5))} [${f(q(0.25))} ; ${f(q(0.75))}]${o.minmax ? `, min ${f(x[0])}, max ${f(x[x.length - 1])}` : ""}`;
        } else desc = `effectif < ${minCell} : non décrit`;
      } else if (["binaire", "nominale", "ordinale"].includes(v.nature)) {
        const tab = new Map();
        v.values.forEach(z => {
          if (z === null || z === undefined || String(z).trim() === "") return;
          const k = String(z).trim();
          tab.set(k, (tab.get(k) || 0) + 1);
        });
        desc =
          tab.size > 30
            ? `${tab.size} modalités (non listées)`
            : [...tab.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([k, c]) => `${o.alias && v.codes ? v.codes[k] : k} : ${cnt(c)}`)
                .join(" ; ");
      } else if (v.nature === "date") desc = TT("date (valeurs non transmises)", "date (values not sent)");
      else desc = TT("texte ou identifiant (valeurs non transmises)", "text or identifier (values not sent)");
      lines.push({ name: nm, label: o.alias ? "" : v.label || "", nature: v.nature, n, miss, desc });
    }
    return lines;
  }
  /** Constante d'une régression ajustée sur données masquées : linéaire (Y transformée) β0 = (β0' + Σ β'_j b_j − b_Y) / a_Y ;
   *  logistique ou autre lien (Y non transformée) β0 = β0' + Σ β'_j b_j ; coefs : [[alias du facteur, β' masqué], …] (facteurs numériques transformés). */
  function restoreIntercept(b0m, coefs, key, aliasY) {
    const V = a => key.vars.find(v => v.alias === a);
    const y = aliasY ? V(aliasY) : null;
    let s0 = b0m;
    for (const [al, b] of coefs) {
      const x = V(al);
      if (x && x.kind === "affine") s0 += b * x.b;
    }
    return y && y.kind === "affine" ? (s0 - y.b) / y.a : s0;
  }
  return {
    sha256: m => hex(sha256(enc(m))),
    hmacHex,
    u01,
    newKey,
    maskTable,
    restoreRows,
    restoreText,
    restoreStat,
    restoreIntercept,
    structureSheet,
    parseDate,
    shiftOf,
    shiftDate
  };
})();
if (typeof module !== "undefined") module.exports = MK;
