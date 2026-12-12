// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Variables calculées : moteur (sans accès au DOM).
   - Formules entre variables : analyseur d'expressions maison (pas d'eval, interdit par la CSP) ;
     valeurs manquantes propagées ; fonctions usuelles (si, ln, racine, arrondi, jours, annees…).
   - Modèles prêts à l'emploi (IMC, surface corporelle, PAM, PaO2/FiO2, Cockcroft-Gault, CKD-EPI 2021…).
   - Scores par points construits à partir des variables.
   - Scores usuels d'anesthésie-réanimation, programmés d'après les publications d'origine :
     SOFA (Vincent 1996), IGS II / SAPS II (Le Gall 1993), EuroSCORE II (Nashef 2012), qSOFA (Seymour 2016),
     index de Lee / RCRI (Lee 1999), Charlson (Charlson 1987, 1994), CHA2DS2-VASc (Lip 2010).
   ===================================================================== */
const CALC = (() => {
  const TT = typeof T === "function" ? T : a => a;
  const isMiss = v => (typeof isMissing === "function" ? isMissing(v) : v === null || v === undefined || v === "");
  const toNum = v => {
    if (v === null || v === undefined) return NaN;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "number") return v;
    return typeof num === "function" ? num(v) : Number(String(v).replace(",", "."));
  };
  const nrm = s =>
    String(s ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[_\-–/().]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const YES = new Set(["oui", "o", "yes", "y", "true", "vrai", "1", "present", "presente", "positif", "positive", "x"]);
  const NO = new Set(["non", "n", "no", "false", "faux", "0", "absent", "absente", "negatif", "negative"]);
  /** Valeur logique d'une cellule : true, false ou null (manquante ou illisible). */
  function truth(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return isFinite(v) ? v !== 0 : null;
    const s = nrm(v);
    if (!s) return null;
    if (YES.has(s)) return true;
    if (NO.has(s)) return false;
    const x = toNum(v);
    return isFinite(x) ? x !== 0 : null;
  }

  /* ------------------------------------------------------------------ */
  /* Analyseur d'expressions                                              */
  /* ------------------------------------------------------------------ */
  const KW = {
    et: "and",
    and: "and",
    ou: "or",
    or: "or",
    non: "not",
    not: "not",
    vrai: "true",
    true: "true",
    faux: "false",
    false: "false"
  };
  function tokenize(src) {
    const s = String(src ?? "");
    const out = [];
    let i = 0;
    const err = m => {
      const e = new Error(m);
      e.pos = i;
      throw e;
    };
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(s[i + 1] || ""))) {
        const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i);
        out.push({ t: "num", v: parseFloat(m[0]), p: i });
        i += m[0].length;
        continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1,
          v = "";
        while (j < s.length && s[j] !== c) {
          v += s[j];
          j++;
        }
        if (j >= s.length) err(TT("Texte entre guillemets non fermé", "Unclosed string"));
        out.push({ t: "str", v, p: i });
        i = j + 1;
        continue;
      }
      if (c === "`") {
        let j = i + 1,
          v = "";
        while (j < s.length) {
          if (s[j] === "`") {
            if (s[j + 1] === "`") {
              v += "`";
              j += 2;
              continue;
            }
            break;
          }
          v += s[j];
          j++;
        }
        if (j >= s.length) err(TT("Nom de variable entre ` ` non fermé", "Unclosed `name`"));
        out.push({ t: "id", v, q: true, p: i });
        i = j + 1;
        continue;
      }
      if (c === "[") {
        const j = s.indexOf("]", i + 1);
        if (j < 0) err(TT("Nom de variable entre [ ] non fermé", "Unclosed [name]"));
        out.push({ t: "id", v: s.slice(i + 1, j), q: true, p: i });
        i = j + 1;
        continue;
      }
      const two = s.slice(i, i + 2);
      if (["<=", ">=", "!=", "<>", "==", "&&", "||"].includes(two)) {
        out.push({ t: "op", v: { "<>": "!=", "==": "=", "&&": "and", "||": "or" }[two] || two, p: i });
        i += 2;
        continue;
      }
      if ("≤≥≠".includes(c)) {
        out.push({ t: "op", v: { "≤": "<=", "≥": ">=", "≠": "!=" }[c], p: i });
        i++;
        continue;
      }
      if ("+-*/^(),<>=!×÷".includes(c)) {
        out.push({ t: "op", v: { "!": "not", "×": "*", "÷": "/" }[c] || c, p: i });
        i++;
        continue;
      }
      const m = s.slice(i).match(/^[A-Za-z_À-ɏ][A-Za-z0-9_.À-ɏ]*/);
      if (m) {
        const w = m[0];
        const k = KW[w.toLowerCase()];
        out.push(
          k ? (k === "true" || k === "false" ? { t: "bool", v: k === "true", p: i } : { t: "op", v: k, p: i }) : { t: "id", v: w, p: i }
        );
        i += w.length;
        continue;
      }
      err(TT(`Caractère inattendu « ${c} »`, `Unexpected character "${c}"`));
    }
    out.push({ t: "end", p: s.length });
    return out;
  }
  function parse(src) {
    const tk = tokenize(src);
    let k = 0;
    const peek = () => tk[k],
      next = () => tk[k++];
    const isOp = v => peek().t === "op" && peek().v === v;
    const err = m => {
      const e = new Error(m);
      e.pos = peek().p;
      throw e;
    };
    const expect = v => {
      if (!isOp(v)) err(TT(`« ${v} » attendu`, `"${v}" expected`));
      next();
    };
    function pOr() {
      let a = pAnd();
      while (isOp("or")) {
        next();
        a = { k: "or", a, b: pAnd() };
      }
      return a;
    }
    function pAnd() {
      let a = pNot();
      while (isOp("and")) {
        next();
        a = { k: "and", a, b: pNot() };
      }
      return a;
    }
    function pNot() {
      if (isOp("not")) {
        next();
        return { k: "not", a: pNot() };
      }
      return pCmp();
    }
    function pCmp() {
      const a = pAdd();
      if (peek().t === "op" && ["<", "<=", ">", ">=", "=", "!="].includes(peek().v)) {
        const op = next().v;
        return { k: "cmp", op, a, b: pAdd() };
      }
      return a;
    }
    function pAdd() {
      let a = pMul();
      while (isOp("+") || isOp("-")) {
        const op = next().v;
        a = { k: "bin", op, a, b: pMul() };
      }
      return a;
    }
    function pMul() {
      let a = pUn();
      while (isOp("*") || isOp("/")) {
        const op = next().v;
        a = { k: "bin", op, a, b: pUn() };
      }
      return a;
    }
    function pUn() {
      if (isOp("-")) {
        next();
        return { k: "neg", a: pUn() };
      }
      if (isOp("+")) {
        next();
        return pUn();
      }
      return pPow();
    }
    function pPow() {
      const a = pPrim();
      if (isOp("^")) {
        next();
        return { k: "bin", op: "^", a, b: pUn() };
      }
      return a;
    }
    function pPrim() {
      const t = peek();
      if (t.t === "num") {
        next();
        return { k: "lit", v: t.v };
      }
      if (t.t === "str") {
        next();
        return { k: "lit", v: t.v };
      }
      if (t.t === "bool") {
        next();
        return { k: "lit", v: t.v };
      }
      if (isOp("(")) {
        next();
        const e = pOr();
        expect(")");
        return e;
      }
      if (t.t === "id") {
        next();
        if (!t.q && isOp("(")) {
          next();
          const args = [];
          if (!isOp(")")) {
            args.push(pOr());
            while (isOp(",")) {
              next();
              args.push(pOr());
            }
          }
          expect(")");
          return { k: "fn", name: t.v, args, p: t.p };
        }
        return { k: "var", name: t.v, p: t.p };
      }
      if (t.t === "end") err(TT("Formule incomplète", "Incomplete formula"));
      err(TT(`« ${t.v} » inattendu`, `Unexpected "${t.v}"`));
    }
    const ast = pOr();
    if (peek().t !== "end") err(TT(`« ${peek().v} » inattendu`, `Unexpected "${peek().v}"`));
    return ast;
  }

  const numOrNull = v => {
    if (v === null || v === undefined) return null;
    const x = toNum(v);
    return isFinite(x) ? x : null;
  };
  const dOf = v => (v === null || v === undefined ? null : typeof toDate === "function" ? toDate(v) : null);
  const utcDays = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) / 864e5;
  const strict =
    f =>
    (...a) =>
      a.some(x => x === null) ? null : f(...a);
  const nums = (args, all) => {
    const v = args.map(numOrNull);
    if (all && v.some(x => x === null)) return null;
    return v.filter(x => x !== null);
  };
  /** Fonctions disponibles : nom → [nombre d'arguments (min, max), implémentation, aide]. « si » est évaluée paresseusement. */
  const FN = {
    si: [3, 3, null, "si(condition, valeur si vrai, valeur si faux)"],
    ln: [
      1,
      1,
      strict(x => {
        x = numOrNull(x);
        return x > 0 ? Math.log(x) : null;
      }),
      "ln(x) : logarithme népérien"
    ],
    log10: [
      1,
      1,
      strict(x => {
        x = numOrNull(x);
        return x > 0 ? Math.log10(x) : null;
      }),
      "log10(x)"
    ],
    exp: [
      1,
      1,
      strict(x => {
        x = numOrNull(x);
        return x === null ? null : Math.exp(x);
      }),
      "exp(x)"
    ],
    racine: [
      1,
      1,
      strict(x => {
        x = numOrNull(x);
        return x >= 0 ? Math.sqrt(x) : null;
      }),
      "racine(x)"
    ],
    abs: [
      1,
      1,
      strict(x => {
        x = numOrNull(x);
        return x === null ? null : Math.abs(x);
      }),
      "abs(x)"
    ],
    arrondi: [
      1,
      2,
      (x, d) => {
        x = numOrNull(x);
        if (x === null) return null;
        const n = d === undefined ? 0 : numOrNull(d);
        if (n === null) return null;
        const f = 10 ** n;
        return (Math.sign(x) * Math.floor(Math.abs(x) * f * (1 + 1e-12) + 0.5)) / f;
      },
      "arrondi(x, décimales)"
    ],
    min: [
      1,
      50,
      (...a) => {
        const v = nums(a, true);
        return v && v.length ? Math.min(...v) : null;
      },
      "min(a, b, …) : manquant si une valeur manque"
    ],
    max: [
      1,
      50,
      (...a) => {
        const v = nums(a, true);
        return v && v.length ? Math.max(...v) : null;
      },
      "max(a, b, …) : manquant si une valeur manque"
    ],
    somme: [
      1,
      100,
      (...a) => {
        const v = nums(a, true);
        return v ? v.reduce((s, x) => s + x, 0) : null;
      },
      "somme(a, b, …) : manquante si une valeur manque"
    ],
    moyenne: [
      1,
      100,
      (...a) => {
        const v = nums(a, true);
        return v && v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
      },
      "moyenne(a, b, …)"
    ],
    somme_dispo: [
      1,
      100,
      (...a) => {
        const v = nums(a, false);
        return v.length ? v.reduce((s, x) => s + x, 0) : null;
      },
      "somme_dispo(…) : somme des valeurs disponibles ; manquante si aucune n'est disponible"
    ],
    somme_dispo0: [
      1,
      100,
      (...a) => {
        const v = nums(a, false);
        return v.reduce((s, x) => s + x, 0);
      },
      "somme_dispo0(…) : somme des valeurs disponibles ; 0 si aucune n'est disponible"
    ],
    moyenne_dispo: [
      1,
      100,
      (...a) => {
        const v = nums(a, false);
        return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
      },
      "moyenne_dispo(…) : moyenne des valeurs disponibles ; manquante si aucune n'est disponible"
    ],
    nb_dispo: [1, 100, (...a) => a.filter(x => x !== null && x !== undefined).length, "nb_dispo(…) : nombre de valeurs renseignées"],
    manquant: [1, 1, x => x === null || x === undefined, "manquant(x) : vrai si x manque"],
    defaut: [2, 2, (x, d) => (x === null || x === undefined ? d : x), "defaut(x, valeur) : valeur si x manque"],
    entre: [
      3,
      3,
      strict((x, a, b) => {
        x = numOrNull(x);
        a = numOrNull(a);
        b = numOrNull(b);
        return x === null || a === null || b === null ? null : x >= a && x <= b;
      }),
      "entre(x, a, b) : a ≤ x ≤ b"
    ],
    jours: [
      2,
      2,
      strict((a, b) => {
        const x = dOf(a),
          y = dOf(b);
        return x && y ? Math.round((utcDays(y) - utcDays(x)) * 1e6) / 1e6 : null;
      }),
      "jours(date1, date2) : jours de date1 à date2"
    ],
    annees: [
      2,
      2,
      strict((a, b) => {
        const x = dOf(a),
          y = dOf(b);
        if (!x || !y) return null;
        let n = y.getFullYear() - x.getFullYear();
        if (y.getMonth() < x.getMonth() || (y.getMonth() === x.getMonth() && y.getDate() < x.getDate())) n--;
        return n;
      }),
      "annees(naissance, date) : âge révolu"
    ],
    oui: [1, 1, x => truth(x), "oui(x) : vrai si x vaut oui, 1, vrai…"]
  };
  const FN_ALIAS = {
    if: "si",
    log: "ln",
    sqrt: "racine",
    round: "arrondi",
    sum: "somme",
    mean: "moyenne",
    isna: "manquant",
    coalesce: "defaut",
    between: "entre",
    days: "jours",
    years: "annees",
    ans: "annees",
    yes: "oui"
  };
  const fnKey = n => {
    const k = nrm(n).replace(/ /g, "_");
    return FN[k] ? k : FN_ALIAS[k] || null;
  };

  /** Compile une formule pour une table : renvoie { f(row), vars, error }. */
  function compile(src, cols) {
    let ast;
    try {
      ast = parse(src);
    } catch (e) {
      return { error: e.message, pos: e.pos };
    }
    const byNorm = new Map();
    cols.forEach(c => {
      const k = nrm(c);
      if (!byNorm.has(k)) byNorm.set(k, c);
    });
    const used = new Set();
    let error = null;
    (function walk(n) {
      if (error || !n) return;
      if (n.k === "var") {
        const c = cols.includes(n.name) ? n.name : byNorm.get(nrm(n.name));
        if (!c) {
          error = TT(`Variable inconnue : « ${n.name} »`, `Unknown variable "${n.name}"`);
          return;
        }
        n.col = c;
        used.add(c);
      }
      if (n.k === "fn") {
        const k = fnKey(n.name);
        if (!k) {
          error = TT(`Fonction inconnue : « ${n.name} »`, `Unknown function "${n.name}"`);
          return;
        }
        const [lo, hi] = FN[k];
        if (n.args.length < lo || n.args.length > hi) {
          error = TT(`${k} : ${lo === hi ? lo : lo + " à " + hi} argument(s) attendu(s)`, `${k}: wrong number of arguments`);
          return;
        }
        n.fk = k;
        n.args.forEach(walk);
      }
      ["a", "b"].forEach(x => walk(n[x]));
    })(ast);
    if (error) return { error };
    const ev = (n, r) => {
      switch (n.k) {
        case "lit":
          return n.v;
        case "var": {
          const v = r[n.col];
          return isMiss(v) ? null : v;
        }
        case "neg": {
          const x = numOrNull(ev(n.a, r));
          return x === null ? null : -x;
        }
        case "bin": {
          const a = numOrNull(ev(n.a, r)),
            b = numOrNull(ev(n.b, r));
          if (a === null || b === null) return null;
          const y =
            n.op === "+" ? a + b : n.op === "-" ? a - b : n.op === "*" ? a * b : n.op === "/" ? (b === 0 ? null : a / b) : Math.pow(a, b);
          return y === null || !isFinite(y) ? null : y;
        }
        case "cmp": {
          const a = ev(n.a, r),
            b = ev(n.b, r);
          if (a === null || b === null) return null;
          const x = numOrNull(a),
            y = numOrNull(b);
          let c;
          if (x !== null && y !== null) c = x < y ? -1 : x > y ? 1 : 0;
          else {
            const s = nrm(a),
              t = nrm(b);
            if (n.op === "=" || n.op === "!=") c = s === t ? 0 : 1;
            else c = s.localeCompare(t);
          }
          return n.op === "<"
            ? c < 0
            : n.op === "<="
              ? c <= 0
              : n.op === ">"
                ? c > 0
                : n.op === ">="
                  ? c >= 0
                  : n.op === "="
                    ? c === 0
                    : c !== 0;
        }
        case "not": {
          const a = truth(ev(n.a, r));
          return a === null ? null : !a;
        }
        case "and": {
          const a = truth(ev(n.a, r));
          if (a === false) return false;
          const b = truth(ev(n.b, r));
          if (b === false) return false;
          return a === null || b === null ? null : true;
        }
        case "or": {
          const a = truth(ev(n.a, r));
          if (a === true) return true;
          const b = truth(ev(n.b, r));
          if (b === true) return true;
          return a === null || b === null ? null : false;
        }
        case "fn": {
          if (n.fk === "si") {
            const c = truth(ev(n.args[0], r));
            return c === null ? null : ev(n.args[c ? 1 : 2], r);
          }
          return FN[n.fk][2](...n.args.map(a => ev(a, r)));
        }
      }
    };
    return {
      f: r => {
        const v = ev(ast, r);
        return v === undefined ? null : v;
      },
      vars: [...used]
    };
  }
  /** Nom de variable à insérer dans une formule. */
  const q = c => "`" + String(c).replace(/`/g, "``") + "`";

  /* ------------------------------------------------------------------ */
  /* Unités                                                               */
  /* ------------------------------------------------------------------ */
  const U = {
    poids: [
      ["kg", "kg", 1, [2, 300]],
      ["g", "g", 0.001, [500, 300000]]
    ],
    taille: [
      ["cm", "cm", 1, [40, 230]],
      ["m", "m", 100, [0.4, 2.3]]
    ],
    creat: [
      ["umol", "µmol/L", 1, [15, 2500]],
      ["mgdl", "mg/dL", 88.4, [0.1, 25]]
    ],
    bili: [
      ["umol", "µmol/L", 1, [1.5, 900]],
      ["mgdl", "mg/dL", 17.1, [0.05, 50]]
    ],
    uree: [
      ["mmol", "mmol/L", 1, [1, 100]],
      ["bun", "BUN mg/dL", 0.357, [3, 280]],
      ["gl", "g/L", 16.65, [0.05, 6]]
    ],
    pao2: [
      ["mmhg", "mmHg", 1, [20, 700]],
      ["kpa", "kPa", 7.50062, [2.5, 95]]
    ],
    fio2: [
      ["frac", "fraction (0,21 à 1)", 1, [0.2, 1]],
      ["pct", "% (21 à 100)", 0.01, [20, 100]]
    ],
    pf: [
      ["mmhg", "mmHg", 1, [20, 700]],
      ["kpa", "kPa", 7.50062, [2.5, 95]]
    ],
    diurese: [
      ["ml", "mL/24 h", 1, [30, 15000]],
      ["l", "L/24 h", 1000, [0, 15]]
    ],
    temp: [
      ["c", "°C", 1, [25, 45]],
      ["f", "°F", null, [77, 113]]
    ],
    leuco: [
      ["gl", "G/L (10³/mm³)", 1, [0.05, 300]],
      ["mm3", "/mm³", 0.001, [50, 300000]]
    ],
    plaq: [
      ["gl", "G/L (10³/mm³)", 1, [1, 2000]],
      ["mm3", "/mm³", 0.001, [1000, 2000000]]
    ],
    mmol: [["mmol", "mmol/L", 1, null]],
    mmhg: [["mmhg", "mmHg", 1, null]],
    bpm: [["bpm", "/min", 1, null]],
    ans: [["ans", "ans", 1, null]],
    pct: [["pct", "%", 1, null]],
    gcs: [["pts", "points (3 à 15)", 1, null]],
    ugkgmin: [["ugkgmin", "µg/kg/min", 1, null]],
    mlmin: [["mlmin", "mL/min", 1, null]]
  };
  /** Convertit dans l'unité de référence (la première de la liste). */
  function toRef(kind, unit, x) {
    if (x === null) return null;
    if (kind === "temp" && unit === "f") return (x - 32) / 1.8;
    const u = (U[kind] || []).find(z => z[0] === unit);
    return u && u[2] !== null ? x * u[2] : x;
  }
  /** Propose l'unité d'après la médiane des valeurs. */
  function guessUnit(kind, values) {
    const L = U[kind] || [];
    if (L.length < 2) return L[0] ? L[0][0] : "";
    const v = values
      .map(numOrNull)
      .filter(x => x !== null)
      .sort((a, b) => a - b);
    if (!v.length) return L[0][0];
    const med = v[Math.floor(v.length / 2)];
    const hit = L.find(u => u[3] && med >= u[3][0] && med <= u[3][1]);
    return (hit || L[0])[0];
  }

  /* ------------------------------------------------------------------ */
  /* Modèles de formules                                                  */
  /* ------------------------------------------------------------------ */
  const TPL = [
    {
      id: "imc",
      lab: "Indice de masse corporelle (kg/m²)",
      name: "IMC",
      unit: "kg/m²",
      dec: 1,
      inputs: [
        { k: "poids", lab: "Poids", unit: "poids" },
        { k: "taille", lab: "Taille", unit: "taille" }
      ],
      build: (v, u) =>
        `${u.poids === "g" ? `(${q(v.poids)} / 1000)` : q(v.poids)} / (${u.taille === "m" ? q(v.taille) : `${q(v.taille)} / 100`})^2`
    },
    {
      id: "sc",
      lab: "Surface corporelle, Mosteller (m²)",
      name: "Surface_corporelle",
      unit: "m²",
      dec: 2,
      inputs: [
        { k: "poids", lab: "Poids", unit: "poids" },
        { k: "taille", lab: "Taille", unit: "taille" }
      ],
      build: (v, u) =>
        `racine(${u.taille === "m" ? `${q(v.taille)} * 100` : q(v.taille)} * ${u.poids === "g" ? `${q(v.poids)} / 1000` : q(v.poids)} / 3600)`
    },
    {
      id: "pam",
      lab: "Pression artérielle moyenne (mmHg)",
      name: "PAM",
      unit: "mmHg",
      dec: 0,
      inputs: [
        { k: "pas", lab: "Pression systolique", unit: "mmhg" },
        { k: "pad", lab: "Pression diastolique", unit: "mmhg" }
      ],
      build: v => `(${q(v.pas)} + 2 * ${q(v.pad)}) / 3`
    },
    {
      id: "pf",
      lab: "Rapport PaO2/FiO2 (mmHg)",
      name: "PaO2_FiO2",
      unit: "mmHg",
      dec: 0,
      inputs: [
        { k: "pao2", lab: "PaO2", unit: "pao2" },
        { k: "fio2", lab: "FiO2", unit: "fio2" }
      ],
      build: (v, u) =>
        `${u.pao2 === "kpa" ? `${q(v.pao2)} * 7.50062` : q(v.pao2)} / ${u.fio2 === "pct" ? `(${q(v.fio2)} / 100)` : q(v.fio2)}`
    },
    {
      id: "cg",
      lab: "Clairance de la créatinine, Cockcroft-Gault (mL/min)",
      name: "Clairance_CG",
      unit: "mL/min",
      dec: 1,
      inputs: [
        { k: "age", lab: "Âge (ans)", unit: "ans" },
        { k: "poids", lab: "Poids", unit: "poids" },
        { k: "creat", lab: "Créatinine", unit: "creat" },
        { k: "sexe", lab: "Sexe", sex: true }
      ],
      build: (v, u, fem) =>
        `(140 - ${q(v.age)}) * ${u.poids === "g" ? `(${q(v.poids)} / 1000)` : q(v.poids)} * si(${q(v.sexe)} = ${JSON.stringify(fem || "F")}, 0.85, 1) / (72 * ${u.creat === "mgdl" ? q(v.creat) : `(${q(v.creat)} / 88.4)`})`
    },
    {
      id: "ckdepi",
      lab: "DFG estimé, CKD-EPI 2021 (mL/min/1,73 m²)",
      name: "DFG_CKD_EPI",
      unit: "mL/min/1,73 m²",
      dec: 1,
      inputs: [
        { k: "age", lab: "Âge (ans)", unit: "ans" },
        { k: "creat", lab: "Créatinine", unit: "creat" },
        { k: "sexe", lab: "Sexe", sex: true }
      ],
      build: (v, u, fem) => {
        const c = u.creat === "mgdl" ? q(v.creat) : `(${q(v.creat)} / 88.4)`;
        const F = `si(${q(v.sexe)} = ${JSON.stringify(fem || "F")}, `;
        return `${F}142 * min(${c} / 0.7, 1)^(-0.241) * max(${c} / 0.7, 1)^(-1.2) * 0.9938^${q(v.age)} * 1.012, 142 * min(${c} / 0.9, 1)^(-0.302) * max(${c} / 0.9, 1)^(-1.2) * 0.9938^${q(v.age)})`;
      }
    },
    {
      id: "jours",
      lab: "Durée en jours entre deux dates",
      name: "Duree_jours",
      unit: "jours",
      dec: 2,
      inputs: [
        { k: "d1", lab: "Date de début", date: true },
        { k: "d2", lab: "Date de fin", date: true }
      ],
      build: v => `jours(${q(v.d1)}, ${q(v.d2)})`
    },
    {
      id: "age",
      lab: "Âge révolu à une date (ans)",
      name: "Age_calcule",
      unit: "ans",
      dec: 0,
      inputs: [
        { k: "d1", lab: "Date de naissance", date: true },
        { k: "d2", lab: "Date de référence", date: true }
      ],
      build: v => `annees(${q(v.d1)}, ${q(v.d2)})`
    },
    {
      id: "diff",
      lab: "Différence entre deux mesures (B − A)",
      name: "Delta",
      unit: "",
      dec: 2,
      inputs: [
        { k: "a", lab: "Mesure A (avant)" },
        { k: "b", lab: "Mesure B (après)" }
      ],
      build: v => `${q(v.b)} - ${q(v.a)}`
    },
    {
      id: "varrel",
      lab: "Variation relative en % (B − A) / A",
      name: "Variation_pct",
      unit: "%",
      dec: 1,
      inputs: [
        { k: "a", lab: "Mesure A (avant)" },
        { k: "b", lab: "Mesure B (après)" }
      ],
      build: v => `100 * (${q(v.b)} - ${q(v.a)}) / ${q(v.a)}`
    },
    {
      id: "ln",
      lab: "Logarithme népérien",
      name: "ln_",
      unit: "",
      dec: 3,
      inputs: [{ k: "a", lab: "Variable" }],
      build: v => `ln(${q(v.a)})`
    },
    { id: "libre", lab: "Formule libre", name: "Nouvelle_variable", unit: "", dec: 2, inputs: [], build: () => "" }
  ];
  const TPL_REF = {
    imc: "Poids (kg) / taille (m)².",
    sc: "Mosteller RD. N Engl J Med 1987;317:1098.",
    pam: "PAM = (PAS + 2 × PAD) / 3.",
    pf: "PaO2 (mmHg) / FiO2 (fraction).",
    cg: "Cockcroft DW, Gault MH. Nephron 1976;16:31-41 (créatinine en mg/dL ; × 0,85 chez la femme).",
    ckdepi: "Inker LA et al. N Engl J Med 2021;385:1737-49 (équation sans coefficient ethnique)."
  };

  /** Formule d'un score par points : lignes { v, op, val, pts } ; manquant = 0 point si missing0. */
  function pointsFormula(rows, missing0) {
    const parts = rows
      .filter(r => r.v && r.op && isFinite(toNum(r.pts)))
      .map(r => {
        const V = q(r.v);
        const lit = x => {
          const t = String(x ?? "").trim();
          return t !== "" && isFinite(toNum(t)) && !/^0\d/.test(t) ? String(toNum(t)) : JSON.stringify(t);
        };
        let c;
        if (r.op === "entre") {
          const [a, b] = String(r.val ?? "")
            .split(/[;]/)
            .map(s => s.trim());
          c = `entre(${V}, ${lit(a)}, ${lit(b)})`;
        } else if (r.op === "oui") c = `oui(${V})`;
        else c = `${V} ${{ "≤": "<=", "≥": ">=", "≠": "!=" }[r.op] || r.op} ${lit(r.val)}`;
        const p = String(toNum(r.pts));
        return missing0 ? `si(manquant(${V}), 0, si(${c}, ${p}, 0))` : `si(${c}, ${p}, 0)`;
      });
    return parts.length ? parts.join(" + ") : "";
  }

  /* ------------------------------------------------------------------ */
  /* Scores usuels                                                        */
  /* ------------------------------------------------------------------ */
  /* Types d'entrée : num (unité), bin (oui/non), cat (modalités → niveaux), sex (modalité « femme »). */
  const NAME = {
    age: /^(age|age ans|age a l inclusion|age inclusion)$|^age\b/,
    sexe: /^(sexe|sex|genre|gender)$/,
    poids: /^(poids|weight|pds)\b/,
    taille: /^(taille|height)\b/,
    fc: /^(fc|frequence cardiaque|freq card|hr|heart rate|pouls)\b/,
    pas: /^(pas|ta sys|pa sys|sbp|pression systolique|systolique)\b/,
    pam: /^(pam|map|tam|pa moy|pression arterielle moyenne)\b/,
    pad: /^(pad|ta dia|pa dia|dbp|pression diastolique|diastolique)\b/,
    temp: /^(temp|temperature)\b/,
    gcs: /(glasgow|^gcs)/,
    pao2: /^pao2$|^pa o2$/,
    fio2: /^fio2$/,
    pf: /^(pf|p f|pao2 fio2|rapport pf|ratio pf)\b/,
    vent: /(ventil|^vm$|intub|cpap|^vni$)/,
    diurese: /(diurese|urine|^uo$)/,
    uree: /(^uree|urea|^bun$)/,
    leuco: /(leuco|^gb$|wbc|globules blancs)/,
    k: /^(k|kaliemie|potassium)\b/,
    na: /^(na|natremie|sodium)\b/,
    hco3: /(hco3|bicar)/,
    bili: /bili/,
    creat: /^creat/,
    plaq: /(plaq|platel|^plt)/,
    nad: /(norad|norepi|noradrenaline|^ne$)/,
    adre: /^(adrenaline|epinephrine|adre)\b/,
    dopa: /^dopa/,
    dobu: /^dobu/,
    fr: /^(fr|frequence respiratoire|freq resp|rr|resp rate)\b/,
    dialyse: /dialys/,
    clairance: /(clairance|^cc$|^clcr)/,
    fevg: /(fevg|^fe$|lvef|ejection)/,
    paps: /(paps|^pap s|pression arterielle pulmonaire)/,
    nyha: /nyha/,
    urgence: /(urgence|urgency|priorite)/,
    geste: /(geste|poids de l intervention|weight of)/,
    admission: /(type d admission|admission|type adm)/,
    adm: /(type d admission|admission|type adm)/,
    urg: /(urgence|urgency|priorite)/,
    meta: /metasta/,
    hemato: /(hemopathie|hemato)/,
    sida: /(^sida|^vih|^hiv|^aids)/,
    arterio: /(arteriopathie|aomi)/,
    aomi: /(arteriopathie|aomi)/,
    mobilite: /mobilite/,
    redux: /(redux|reintervention|chirurgie cardiaque anterieure)/,
    bpco: /(bpco|copd|pulmonaire chronique|insuffisance respiratoire chronique)/,
    endoc: /endocardite/,
    critique: /(etat critique|critique preop|critical)/,
    insuline: /insulin/,
    ccs4: /^ccs/,
    idm: /(^idm|infarctus)/,
    aorte: /aorte/,
    icc: /(^icc|insuffisance cardiaque)/,
    avc: /(^avc|^ait|cerebrovasc)/,
    demence: /demence/,
    connect: /connectiv/,
    ulcere: /ulcere/,
    hemi: /hemipleg/,
    tumeur: /^(tumeur|cancer)/,
    leuc: /^leucemie/,
    lymph: /lymphome/,
    hta: /(^hta|hypertension arterielle)/,
    diab: /^diabet/,
    vasc: /(maladie vasculaire|vasculaire)/,
    coro: /(coronar|cardiopathie ischemique)/,
    chir: /(chirurgie a haut risque|haut risque)/,
    irc: /(^irc|insuffisance renale)/
  };
  /* Repérage des modalités (niveaux d'une variable qualitative) à partir de mots clés. */
  const LV = {
    adm: [
      ["prog", /(programm|reglee|elect|schedul)/],
      ["urg", /(urgen|non programm|unschedul)/],
      ["med", /(medic)/]
    ],
    nyha: [
      ["1", /^(1|i|nyha 1|nyha i|classe 1|classe i)$/],
      ["2", /^(2|ii|nyha 2|nyha ii|classe 2|classe ii)$/],
      ["3", /^(3|iii|nyha 3|nyha iii|classe 3|classe iii)$/],
      ["4", /^(4|iv|nyha 4|nyha iv|classe 4|classe iv)$/]
    ],
    urg: [
      ["elect", /(elect|programm|reglee)/],
      ["urgent", /^(urgent|urgente|semi urgent)/],
      ["emerg", /(urgence|emergen|extreme)/],
      ["salvage", /(sauvetage|salvage|rescue)/]
    ],
    geste: [
      ["cabg", /(pac isole|cabg isole|pontage isole|isolated cabg|cabg seul)/],
      ["one", /(un geste|1 geste|single|un seul)/],
      ["two", /(deux|2 gestes|two)/],
      ["three", /(trois|3 gestes|3 ou plus|three|plus de)/]
    ]
  };
  const SCORES = {
    sofa: {
      lab: "SOFA (défaillances d'organes)",
      name: "SOFA",
      ref: "Vincent JL et al. Intensive Care Med 1996;22:707-10.",
      max: 24,
      inputs: [
        { k: "pf", lab: "PaO2/FiO2 (si déjà calculé)", kind: "num", unit: "pf", opt: true },
        { k: "pao2", lab: "PaO2", kind: "num", unit: "pao2", opt: true },
        { k: "fio2", lab: "FiO2", kind: "num", unit: "fio2", opt: true },
        { k: "vent", lab: "Assistance respiratoire (ventilation, CPAP)", kind: "bin" },
        { k: "plaq", lab: "Plaquettes", kind: "num", unit: "plaq" },
        { k: "bili", lab: "Bilirubine", kind: "num", unit: "bili" },
        { k: "pam", lab: "Pression artérielle moyenne", kind: "num", unit: "mmhg" },
        { k: "dopa", lab: "Dopamine", kind: "num", unit: "ugkgmin", opt: true },
        { k: "dobu", lab: "Dobutamine (toute dose)", kind: "num", unit: "ugkgmin", opt: true },
        { k: "adre", lab: "Adrénaline", kind: "num", unit: "ugkgmin", opt: true },
        { k: "nad", lab: "Noradrénaline", kind: "num", unit: "ugkgmin", opt: true },
        { k: "gcs", lab: "Score de Glasgow", kind: "num", unit: "gcs" },
        { k: "creat", lab: "Créatinine", kind: "num", unit: "creat" },
        { k: "diurese", lab: "Diurèse des 24 h", kind: "num", unit: "diurese", opt: true }
      ],
      subs: [
        ["resp", "respiratoire"],
        ["coag", "coagulation"],
        ["foie", "hepatique"],
        ["cv", "cardiovasculaire"],
        ["snc", "neurologique"],
        ["rein", "renal"]
      ],
      compute(g, notes) {
        let pf = g("pf");
        if (pf === null) {
          const a = g("pao2"),
            f = g("fio2");
          pf = a !== null && f !== null && f > 0 ? a / f : null;
        }
        const vent = g.mapped("vent") ? g("vent") : null;
        if (!g.mapped("vent")) notes.add("Sans variable d'assistance respiratoire, les 3 et 4 points respiratoires ne sont pas attribués.");
        const resp = pf === null ? null : pf < 100 && vent ? 4 : pf < 200 && vent ? 3 : pf < 300 ? 2 : pf < 400 ? 1 : 0;
        const pl = g("plaq");
        const coag = pl === null ? null : pl < 20 ? 4 : pl < 50 ? 3 : pl < 100 ? 2 : pl < 150 ? 1 : 0;
        const b = g.raw("bili");
        const foie =
          b === null
            ? null
            : g.unit("bili") === "mgdl"
              ? b < 1.2
                ? 0
                : b < 2
                  ? 1
                  : b < 6
                    ? 2
                    : b < 12
                      ? 3
                      : 4
              : b < 20
                ? 0
                : b < 33
                  ? 1
                  : b < 102
                    ? 2
                    : b <= 204
                      ? 3
                      : 4;
        const pam = g("pam");
        const dz = x => {
          const v = g(x);
          return v === null ? 0 : v;
        };
        const dopa = dz("dopa"),
          dobu = dz("dobu"),
          adre = dz("adre"),
          nad = dz("nad");
        let cv = pam === null ? null : pam < 70 ? 1 : 0;
        const drug =
          dopa > 15 || adre > 0.1 || nad > 0.1
            ? 4
            : dopa > 5 || (adre > 0 && adre <= 0.1) || (nad > 0 && nad <= 0.1)
              ? 3
              : dopa > 0 || dobu > 0
                ? 2
                : 0;
        if (drug) cv = Math.max(cv ?? 0, drug);
        const gc = g("gcs");
        const snc = gc === null ? null : gc < 6 ? 4 : gc <= 9 ? 3 : gc <= 12 ? 2 : gc <= 14 ? 1 : 0;
        const c = g.raw("creat");
        let rein =
          c === null
            ? null
            : g.unit("creat") === "mgdl"
              ? c < 1.2
                ? 0
                : c < 2
                  ? 1
                  : c < 3.5
                    ? 2
                    : c < 5
                      ? 3
                      : 4
              : c < 110
                ? 0
                : c < 171
                  ? 1
                  : c < 300
                    ? 2
                    : c <= 440
                      ? 3
                      : 4;
        const uo = g("diurese");
        if (uo !== null) {
          const u = uo < 200 ? 4 : uo < 500 ? 3 : 0;
          rein = Math.max(rein ?? 0, u);
        }
        return { parts: { resp, coag, foie, cv, snc, rein } };
      }
    },
    igs2: {
      lab: "IGS II / SAPS II (gravité à l'admission en réanimation)",
      name: "IGS2",
      ref: "Le Gall JR, Lemeshow S, Saulnier F. JAMA 1993;270:2957-63.",
      max: 163,
      mort: true,
      inputs: [
        { k: "age", lab: "Âge (ans)", kind: "num", unit: "ans" },
        { k: "fc", lab: "Fréquence cardiaque (pire valeur)", kind: "num", unit: "bpm" },
        { k: "pas", lab: "Pression systolique (pire valeur)", kind: "num", unit: "mmhg" },
        { k: "temp", lab: "Température maximale", kind: "num", unit: "temp" },
        { k: "vent", lab: "Ventilation mécanique ou CPAP", kind: "bin" },
        { k: "pf", lab: "PaO2/FiO2 (si déjà calculé)", kind: "num", unit: "pf", opt: true },
        { k: "pao2", lab: "PaO2", kind: "num", unit: "pao2", opt: true },
        { k: "fio2", lab: "FiO2", kind: "num", unit: "fio2", opt: true },
        { k: "diurese", lab: "Diurèse des 24 h", kind: "num", unit: "diurese" },
        { k: "uree", lab: "Urée", kind: "num", unit: "uree" },
        { k: "leuco", lab: "Leucocytes", kind: "num", unit: "leuco" },
        { k: "k", lab: "Kaliémie", kind: "num", unit: "mmol" },
        { k: "na", lab: "Natrémie", kind: "num", unit: "mmol" },
        { k: "hco3", lab: "Bicarbonates", kind: "num", unit: "mmol" },
        { k: "bili", lab: "Bilirubine", kind: "num", unit: "bili" },
        { k: "gcs", lab: "Score de Glasgow", kind: "num", unit: "gcs" },
        { k: "meta", lab: "Cancer métastatique", kind: "bin" },
        { k: "hemato", lab: "Hémopathie maligne", kind: "bin" },
        { k: "sida", lab: "Sida", kind: "bin" },
        {
          k: "adm",
          lab: "Type d'admission",
          kind: "cat",
          levels: [
            ["prog", "Chirurgie programmée"],
            ["med", "Médicale"],
            ["urg", "Chirurgie non programmée"]
          ],
          lv: "adm"
        }
      ],
      compute(g, notes) {
        const a = g("age");
        const age = a === null ? null : a < 40 ? 0 : a < 60 ? 7 : a < 70 ? 12 : a < 75 ? 15 : a < 80 ? 16 : 18;
        const h = g("fc");
        const fc = h === null ? null : h < 40 ? 11 : h < 70 ? 2 : h < 120 ? 0 : h < 160 ? 4 : 7;
        const s = g("pas");
        const pas = s === null ? null : s < 70 ? 13 : s < 100 ? 5 : s < 200 ? 0 : 2;
        const t = g("temp");
        const temp = t === null ? null : t >= 39 ? 3 : 0;
        if (!g.mapped("vent"))
          notes.add("Sans variable de ventilation, le rapport PaO2/FiO2 n'est pas compté (patients considérés non ventilés).");
        const v = g.mapped("vent") ? g("vent") : false;
        let pf = g("pf");
        if (pf === null) {
          const x = g("pao2"),
            f = g("fio2");
          pf = x !== null && f !== null && f > 0 ? x / f : null;
        }
        const resp = v === null ? null : !v ? 0 : pf === null ? null : pf < 100 ? 11 : pf < 200 ? 9 : 6;
        const d = g("diurese");
        const diu = d === null ? null : d < 500 ? 11 : d < 1000 ? 4 : 0;
        const ur = g.raw("uree");
        const uree =
          ur === null
            ? null
            : g.unit("uree") === "bun"
              ? ur < 28
                ? 0
                : ur < 84
                  ? 6
                  : 10
              : (() => {
                  const m = g("uree");
                  return m < 10 ? 0 : m < 30 ? 6 : 10;
                })();
        const w = g("leuco");
        const leuco = w === null ? null : w < 1 ? 12 : w < 20 ? 0 : 3;
        const kk = g("k");
        const k = kk === null ? null : kk < 3 ? 3 : kk < 5 ? 0 : 3;
        const nn = g("na");
        const na = nn === null ? null : nn < 125 ? 5 : nn < 145 ? 0 : 1;
        const hc = g("hco3");
        const hco3 = hc === null ? null : hc < 15 ? 6 : hc < 20 ? 3 : 0;
        const b = g.raw("bili");
        const bili = b === null ? null : g.unit("bili") === "mgdl" ? (b < 4 ? 0 : b < 6 ? 4 : 9) : b < 68.4 ? 0 : b < 102.6 ? 4 : 9;
        const gc = g("gcs");
        const gcs = gc === null ? null : gc < 6 ? 26 : gc < 9 ? 13 : gc < 11 ? 7 : gc < 14 ? 5 : 0;
        const ch = [
          ["meta", 9],
          ["hemato", 10],
          ["sida", 17]
        ].map(([x, p]) => {
          const y = g.mapped(x) ? g(x) : false;
          return y === null ? null : y ? p : 0;
        });
        const chron = ch.some(x => x === null) ? null : Math.max(0, ...ch);
        const ad = g("adm");
        const adm = ad === null ? null : ({ prog: 0, med: 6, urg: 8 }[ad] ?? null);
        return { parts: { age, fc, pas, temp, resp, diu, uree, leuco, k, na, hco3, bili, gcs, chron, adm } };
      },
      mortality: s => {
        const lg = -7.7631 + 0.0737 * s + 0.9971 * Math.log(s + 1);
        return (100 * Math.exp(lg)) / (1 + Math.exp(lg));
      }
    },
    euroscore2: {
      lab: "EuroSCORE II (mortalité prédite en chirurgie cardiaque, %)",
      name: "EuroSCORE_II",
      ref: "Nashef SAM et al. Eur J Cardiothorac Surg 2012;41:734-45.",
      logistic: true,
      inputs: [
        { k: "age", lab: "Âge (ans)", kind: "num", unit: "ans" },
        { k: "sexe", lab: "Sexe", kind: "sex" },
        { k: "dialyse", lab: "Dialyse (quelle que soit la clairance)", kind: "bin" },
        { k: "clairance", lab: "Clairance de la créatinine (Cockcroft-Gault)", kind: "num", unit: "mlmin", opt: true },
        { k: "creat", lab: "ou créatinine (clairance calculée)", kind: "num", unit: "creat", opt: true },
        { k: "poids", lab: "et poids", kind: "num", unit: "poids", opt: true },
        { k: "arterio", lab: "Artériopathie extracardiaque", kind: "bin" },
        { k: "mobilite", lab: "Mobilité très réduite", kind: "bin" },
        { k: "redux", lab: "Chirurgie cardiaque antérieure", kind: "bin" },
        { k: "bpco", lab: "Pathologie pulmonaire chronique", kind: "bin" },
        { k: "endoc", lab: "Endocardite active", kind: "bin" },
        { k: "critique", lab: "État préopératoire critique", kind: "bin" },
        { k: "insuline", lab: "Diabète sous insuline", kind: "bin" },
        {
          k: "nyha",
          lab: "Classe NYHA",
          kind: "cat",
          levels: [
            ["1", "I"],
            ["2", "II"],
            ["3", "III"],
            ["4", "IV"]
          ],
          lv: "nyha"
        },
        { k: "ccs4", lab: "Angor CCS 4", kind: "bin" },
        { k: "fevg", lab: "FEVG", kind: "num", unit: "pct" },
        { k: "idm", lab: "Infarctus récent (≤ 90 jours)", kind: "bin" },
        { k: "paps", lab: "Pression artérielle pulmonaire systolique", kind: "num", unit: "mmhg" },
        {
          k: "urg",
          lab: "Urgence",
          kind: "cat",
          levels: [
            ["elect", "Programmée"],
            ["urgent", "Urgente"],
            ["emerg", "Urgence (extrême)"],
            ["salvage", "Sauvetage"]
          ],
          lv: "urg"
        },
        {
          k: "geste",
          lab: "Poids de l'intervention",
          kind: "cat",
          levels: [
            ["cabg", "PAC isolé"],
            ["one", "Un geste autre que PAC"],
            ["two", "Deux gestes"],
            ["three", "Trois gestes ou plus"]
          ],
          lv: "geste"
        },
        { k: "aorte", lab: "Chirurgie de l'aorte thoracique", kind: "bin" }
      ],
      compute(g, notes) {
        const B = (x, beta) => {
          const y = g.mapped(x) ? g(x) : false;
          return y === null ? null : y ? beta : 0;
        };
        const a = g("age");
        const age = a === null ? null : 0.0285181 * (a <= 60 ? 1 : a - 59);
        const sx = g("sexe");
        const sexe = sx === null ? null : sx ? 0.2196434 : 0;
        let cc = g("clairance");
        if (cc === null && g.mapped("creat") && g.mapped("poids")) {
          const cr = g("creat"),
            p = g("poids");
          if (cr !== null && p !== null && a !== null && sx !== null && cr > 0) cc = ((140 - a) * p * (sx ? 0.85 : 1)) / ((72 * cr) / 88.4);
        }
        const dia = g.mapped("dialyse") ? g("dialyse") : false;
        const rein = dia === null ? null : dia ? 0.6421508 : cc === null ? null : cc <= 50 ? 0.8592256 : cc <= 85 ? 0.303553 : 0;
        const ny = g("nyha");
        const nyha = ny === null ? null : { 1: 0, 2: 0.1070545, 3: 0.2958358, 4: 0.5597929 }[ny];
        const ef = g("fevg");
        const fevg = ef === null ? null : ef > 50 ? 0 : ef > 30 ? 0.3150652 : ef > 20 ? 0.8084096 : 0.9346919;
        const pp = g("paps");
        const paps = pp === null ? null : pp > 55 ? 0.3491475 : pp >= 31 ? 0.1788899 : 0;
        const ug = g("urg");
        const urg = ug === null ? null : { elect: 0, urgent: 0.3174673, emerg: 0.7039121, salvage: 1.362947 }[ug];
        const ge = g("geste");
        const geste = ge === null ? null : { cabg: 0, one: 0.0062118, two: 0.5521478, three: 0.9724533 }[ge];
        return {
          parts: {
            age,
            sexe,
            rein,
            arterio: B("arterio", 0.5360268),
            mobilite: B("mobilite", 0.2407181),
            redux: B("redux", 1.118599),
            bpco: B("bpco", 0.1886564),
            endoc: B("endoc", 0.6194522),
            critique: B("critique", 1.086517),
            insuline: B("insuline", 0.3542749),
            nyha,
            ccs4: B("ccs4", 0.2226147),
            fevg,
            idm: B("idm", 0.1528943),
            paps,
            urg,
            geste,
            aorte: B("aorte", 0.6527205)
          },
          b0: -5.324537
        };
      }
    },
    qsofa: {
      lab: "qSOFA (dépistage du sepsis)",
      name: "qSOFA",
      ref: "Seymour CW et al. JAMA 2016;315:762-74.",
      max: 3,
      inputs: [
        { k: "fr", lab: "Fréquence respiratoire", kind: "num", unit: "bpm" },
        { k: "pas", lab: "Pression systolique", kind: "num", unit: "mmhg" },
        { k: "gcs", lab: "Score de Glasgow", kind: "num", unit: "gcs" }
      ],
      compute(g) {
        const f = g("fr"),
          s = g("pas"),
          c = g("gcs");
        return {
          parts: {
            fr: f === null ? null : f >= 22 ? 1 : 0,
            pas: s === null ? null : s <= 100 ? 1 : 0,
            gcs: c === null ? null : c < 15 ? 1 : 0
          }
        };
      }
    },
    lee: {
      lab: "Index de Lee (RCRI, risque cardiaque péri-opératoire)",
      name: "Lee_RCRI",
      ref: "Lee TH et al. Circulation 1999;100:1043-9.",
      max: 6,
      inputs: [
        { k: "chir", lab: "Chirurgie à haut risque", kind: "bin" },
        { k: "coro", lab: "Cardiopathie ischémique", kind: "bin" },
        { k: "icc", lab: "Insuffisance cardiaque", kind: "bin" },
        { k: "avc", lab: "Antécédent d'AVC ou d'AIT", kind: "bin" },
        { k: "insuline", lab: "Diabète sous insuline", kind: "bin" },
        { k: "creat", lab: "Créatinine (> 177 µmol/L, 2 mg/dL)", kind: "num", unit: "creat", opt: true },
        { k: "irc", lab: "ou insuffisance rénale (oui/non)", kind: "bin", opt: true }
      ],
      compute(g) {
        const B = x => {
          const y = g.mapped(x) ? g(x) : false;
          return y === null ? null : y ? 1 : 0;
        };
        const c = g.raw("creat");
        const cr = g.mapped("creat") ? (c === null ? null : (g.unit("creat") === "mgdl" ? c > 2 : c > 177) ? 1 : 0) : null;
        const ir = g.mapped("irc") ? B("irc") : null;
        const rein = cr === 1 || ir === 1 ? 1 : cr === null && ir === null ? (g.mapped("creat") || g.mapped("irc") ? null : 0) : 0;
        return { parts: { chir: B("chir"), coro: B("coro"), icc: B("icc"), avc: B("avc"), insuline: B("insuline"), rein } };
      }
    },
    charlson: {
      lab: "Index de comorbidité de Charlson (avec l'âge si associé)",
      name: "Charlson",
      ref: "Charlson ME et al. J Chronic Dis 1987;40:373-83 ; J Clin Epidemiol 1994;47:1245-51 (âge).",
      inputs: [
        { k: "age", lab: "Âge (ans, facultatif)", kind: "num", unit: "ans", opt: true },
        ...[
          ["idm", "Infarctus du myocarde", 1],
          ["icc", "Insuffisance cardiaque", 1],
          ["aomi", "Artériopathie périphérique", 1],
          ["avc", "Maladie cérébrovasculaire", 1],
          ["demence", "Démence", 1],
          ["bpco", "Maladie pulmonaire chronique", 1],
          ["connect", "Connectivite", 1],
          ["ulcere", "Ulcère gastroduodénal", 1],
          ["foie1", "Hépatopathie légère", 1],
          ["diab1", "Diabète sans complication", 1],
          ["hemi", "Hémiplégie", 2],
          ["rein", "Insuffisance rénale modérée ou sévère", 2],
          ["diab2", "Diabète compliqué", 2],
          ["tumeur", "Tumeur solide", 2],
          ["leuc", "Leucémie", 2],
          ["lymph", "Lymphome", 2],
          ["foie3", "Hépatopathie modérée ou sévère", 3],
          ["meta", "Tumeur solide métastatique", 6],
          ["sida", "Sida", 6]
        ].map(([k, lab, w]) => ({ k, lab: `${lab} (${w})`, kind: "bin", w }))
      ],
      compute(g) {
        const W = Object.fromEntries(this.inputs.filter(x => x.w).map(x => [x.k, x.w]));
        const v = {};
        Object.keys(W).forEach(k => {
          const y = g.mapped(k) ? g(k) : false;
          v[k] = y === null ? null : y ? W[k] : 0;
        });
        /* hiérarchie : la forme sévère remplace la forme légère */
        if (v.foie3) v.foie1 = 0;
        if (v.diab2) v.diab1 = 0;
        if (v.meta) v.tumeur = 0;
        const a = g.mapped("age") ? g("age") : 0;
        v.age = a === null ? null : !g.mapped("age") ? 0 : a < 50 ? 0 : a < 60 ? 1 : a < 70 ? 2 : a < 80 ? 3 : 4;
        return { parts: v };
      }
    },
    chadsvasc: {
      lab: "CHA2DS2-VASc (risque thromboembolique de la fibrillation atriale)",
      name: "CHA2DS2_VASc",
      ref: "Lip GYH et al. Chest 2010;137:263-72.",
      max: 9,
      inputs: [
        { k: "age", lab: "Âge (ans)", kind: "num", unit: "ans" },
        { k: "sexe", lab: "Sexe", kind: "sex" },
        { k: "icc", lab: "Insuffisance cardiaque", kind: "bin" },
        { k: "hta", lab: "Hypertension artérielle", kind: "bin" },
        { k: "diab", lab: "Diabète", kind: "bin" },
        { k: "avc", lab: "AVC, AIT ou embolie", kind: "bin" },
        { k: "vasc", lab: "Maladie vasculaire", kind: "bin" }
      ],
      compute(g) {
        const B = (x, p) => {
          const y = g.mapped(x) ? g(x) : false;
          return y === null ? null : y ? p : 0;
        };
        const a = g("age"),
          s = g("sexe");
        return {
          parts: {
            age: a === null ? null : a >= 75 ? 2 : a >= 65 ? 1 : 0,
            sexe: s === null ? null : s ? 1 : 0,
            icc: B("icc", 1),
            hta: B("hta", 1),
            diab: B("diab", 1),
            avc: B("avc", 2),
            vasc: B("vasc", 1)
          }
        };
      }
    }
  };

  /** Propose une variable pour chaque entrée d'un score d'après les noms de colonnes. */
  function guessVar(key, cols) {
    const re = NAME[key];
    if (!re) return "";
    const c = cols.find(x => re.test(nrm(x)));
    return c || "";
  }
  function guessLevel(lvKey, value) {
    const s = nrm(value);
    const L = LV[lvKey] || [];
    const hit = L.find(([, re]) => re.test(s));
    return hit ? hit[0] : "";
  }
  const FEM = /^(f|femme|feminin|female|woman|w|2)$/;
  /**
   * Calcule un score pour toutes les lignes.
   * map : { clé d'entrée → { v: colonne, u: unité, yes: [modalités « oui »], lv: { modalité → niveau }, fem: modalité femme } }
   * opts : { missing: "strict" | "normal", subs: bool, mort: bool }
   */
  function computeScore(id, rows, map, opts = {}) {
    const S = SCORES[id];
    const notes = new Set();
    const out = [];
    const subsOut = {};
    const mortOut = [];
    let nMissComp = 0,
      nNull = 0;
    const inputs = Object.fromEntries(S.inputs.map(x => [x.k, x]));
    rows.forEach(r => {
      const raw = k => {
        const m = map[k];
        if (!m || !m.v) return null;
        const v = r[m.v];
        return isMiss(v) ? null : v;
      };
      const g = k => {
        const inp = inputs[k];
        const v = raw(k);
        if (v === null) return null;
        const m = map[k];
        if (inp.kind === "num") {
          const x = numOrNull(v);
          return x === null ? null : toRef(inp.unit, m.u || (U[inp.unit] || [[""]])[0][0], x);
        }
        if (inp.kind === "bin") {
          if (m.yes && m.yes.length)
            return m.yes.includes(String(v)) ? true : m.no && m.no.length && !m.no.includes(String(v)) ? null : false;
          return truth(v);
        }
        if (inp.kind === "sex") {
          const fem = m.fem !== undefined && m.fem !== "" ? String(v) === String(m.fem) : FEM.test(nrm(v));
          return fem;
        }
        if (inp.kind === "cat") {
          const l = (m.lv || {})[String(v)];
          return l === undefined || l === "" ? guessLevel(inp.lv, v) || null : l;
        }
        return v;
      };
      g.mapped = k => !!(map[k] && map[k].v);
      g.unit = k => (map[k] && map[k].u) || (U[inputs[k].unit] || [[""]])[0][0];
      g.raw = k => {
        const v = raw(k);
        return v === null ? null : numOrNull(v);
      };
      const R = S.compute(g, notes);
      const vals = Object.values(R.parts);
      const miss = vals.filter(x => x === null || x === undefined).length;
      if (miss) nMissComp++;
      let tot = null;
      if (!(opts.missing !== "normal" && miss) && miss < vals.length) tot = vals.reduce((s, x) => s + (x ?? 0), 0);
      if (S.logistic && tot !== null) {
        const lp = R.b0 + tot;
        tot = (100 * Math.exp(lp)) / (1 + Math.exp(lp));
      }
      if (tot === null) nNull++;
      out.push(tot);
      if (opts.subs && S.subs)
        S.subs.forEach(([k, nm]) => {
          (subsOut[nm] = subsOut[nm] || []).push(R.parts[k] ?? null);
        });
      if (opts.mort && S.mortality) mortOut.push(tot === null ? null : S.mortality(tot));
    });
    const unmapped = S.inputs.filter(x => !x.opt && !(map[x.k] && map[x.k].v)).map(x => x.lab);
    if (unmapped.length)
      notes.add(
        `Entrées non associées à une variable : ${unmapped.join(", ")} (${opts.missing === "normal" ? "comptées normales ou absentes" : "oui/non : comptées absentes ; mesures : score non calculé"}).`
      );
    return { values: out, subs: subsOut, mort: opts.mort && S.mortality ? mortOut : null, notes: [...notes], nMissComp, nNull };
  }

  /** Phrase pour le texte Méthodes, d'après les variables calculées du projet. */
  function methodsSentence(calcs, en) {
    if (!calcs || !calcs.length) return "";
    const sc = calcs.filter(c => c.kind === "score");
    const fo = calcs.filter(c => c.kind !== "score");
    const parts = [];
    if (sc.length) {
      const L = sc.map(c => {
        const S = SCORES[c.score];
        return S ? `${c.name} (${S.ref.replace(/\.$/, "")})` : c.name;
      });
      const miss = [...new Set(sc.map(c => (c.opts && c.opts.missing === "normal" ? "normal" : "strict")))];
      parts.push(
        T(
          `Les scores suivants ont été calculés à partir des variables recueillies : ${L.join(" ; ")}.`,
          `The following scores were computed from the recorded variables: ${L.join("; ")}.`
        )
      );
      parts.push(
        miss.length === 1
          ? miss[0] === "normal"
            ? T(
                "Une composante manquante a été considérée comme normale (0 point).",
                "A missing component was considered normal (0 points)."
              )
            : T(
                "Un score n'a pas été calculé lorsqu'une de ses composantes manquait.",
                "A score was not computed when one of its components was missing."
              )
          : T(
              "Le traitement des composantes manquantes est précisé dans le dictionnaire des données.",
              "Missing components were handled as stated in the data dictionary."
            )
      );
    }
    /* formules courtes : citées ; sinon une phrase de synthèse et un renvoi à l'annexe (tableau des variables dérivées, exportable) */
    const txt = fo.map(c => `${c.name} = ${c.rule}`).join(T(" ; ", "; "));
    if (fo.length && fo.length <= 5 && txt.length <= 400) parts.push(T(`Variables dérivées : ${txt}.`, `Derived variables: ${txt}.`));
    else if (fo.length)
      parts.push(
        T(
          `${fo.length} variables ont été dérivées des données recueillies (${fo
            .slice(0, 6)
            .map(c => c.name)
            .join(", ")}${fo.length > 6 ? "…" : ""}) ; leurs définitions figurent dans le tableau annexe des variables dérivées.`,
          `${fo.length} variables were derived from the recorded data (${fo
            .slice(0, 6)
            .map(c => c.name)
            .join(", ")}${fo.length > 6 ? "…" : ""}); their definitions are given in the supplementary table of derived variables.`
        )
      );
    return parts.join(" ");
  }

  return {
    parse,
    compile,
    truth,
    q,
    FN,
    U,
    toRef,
    guessUnit,
    TPL,
    TPL_REF,
    pointsFormula,
    SCORES,
    guessVar,
    guessLevel,
    computeScore,
    methodsSentence,
    nrm,
    FEM
  };
})();
if (typeof module !== "undefined") module.exports = CALC;
