// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Saisie assistée : reconnaissance de valeurs dans un texte collé ou
   dans une image (OCR Tesseract.js exécuté localement), validation
   manuelle rapide (surlignage par variable, clavier), écriture
   journalisée. Tableaux collés : correspondance des colonnes puis
   aperçu des conflits.
   ===================================================================== */
const SE = { key: null, scope: "missing", vars: [], text: "", cands: [], mode: "text", ocr: null, table: null };
const SYN = {
  age: ["age", "âge", "ans"],
  sexe: ["sexe", "sex", "genre"],
  poids: ["poids", "pds", "weight"],
  taille: ["taille", "height"],
  imc: ["imc", "bmi"],
  lactate: ["lactate", "lactates", "lactatemie", "lactatémie"],
  temperature: ["temperature", "température", "t°"],
  creat: ["creatinine", "créatinine", "creat"],
  charlson: ["charlson"],
  qsofa: ["qsofa"],
  gravite: ["choc septique", "sepsis"],
  diabete: ["diabete", "diabète", "dnid", "did"],
  hta: ["hta", "hypertension"],
  bpco: ["bpco", "bronchopneumopathie"],
  immunodepression: ["immunodepression", "immunodéprimé", "corticoides", "immunosuppresseur"],
  reintervention: ["reintervention", "réintervention", "reprise chirurgicale", "reprise"],
  deces: ["deces", "décès", "décédé"],
  statut: ["statut vital", "vivant", "décédé"],
  provenance: ["provenance", "mode d'entree", "mode d'entrée"]
};
const UNIT_RE = {
  kg: "kg",
  cm: "cm",
  "mmol/l": "mmol\\s*/\\s*l",
  "µmol/l": "[µu]mol\\s*/\\s*l",
  ans: "ans",
  h: "h(?:eures?)?",
  j: "j(?:ours?)?",
  "%": "%",
  mmhg: "mm\\s*hg",
  "g/l": "g\\s*/\\s*l",
  "g/dl": "g\\s*/\\s*dl"
};
/** Mots qui suivent un nombre (« 67 ans ») : le nombre est cherché avant eux, jamais après. */
const POSTFIX_SYN = new Set(["ans", "an", "years", "yo"]);
/** Fin de proposition : la valeur d'une variable ne déborde pas sur la suivante (« Poids : NC, taille 175 »). Virgule/point décimal entre chiffres exclus. */
const clauseCut = (W, from) => {
  const re = /\n|;|,(?!\d)|\.(?!\d)|\s-\s|\s–\s/g;
  re.lastIndex = from;
  const m = re.exec(W);
  return m ? W.slice(0, m.index) : W;
};
const NA_WORD = /^\s*(nc|nr|nd|na|n\/a|inconnu[e]?|non (connu|renseigne|precise|mesure|fait|realise)|absent du dossier|\?)\b/;
const MONTHS = {
  janvier: 1,
  fevrier: 2,
  février: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  août: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
  décembre: 12
};
function synonyms(table, v) {
  const d = dico(table, v) || {};
  const S0 = new Set(
    [
      v.replace(/_/g, " "),
      d.Libelle_FR,
      d.Libelle_EN,
      ...[d.Libelle_FR, d.Libelle_EN].filter(Boolean).map(l =>
        String(l)
          .replace(/\s*\([^)]*\)\s*/g, " ")
          .trim()
      )
    ]
      .filter(Boolean)
      .map(x => norm(x))
  ); /* libellé sans l'unité entre parenthèses : « Procalcitonine (ng/mL) » → « procalcitonine » */
  Object.entries(SYN).forEach(([k, arr]) => {
    if (norm(v).includes(k)) arr.forEach(a => S0.add(norm(a)));
  });
  if ((d.Nature || nature(table, v)) === "date")
    norm(v.replace(/_/g, " "))
      .split(/\s+/)
      .filter(w => w.length >= 5 && !["date", "heure", "jour"].includes(w))
      .forEach(w => S0.add(w));
  const res = [];
  String(d.Motifs_reconnaissance || "")
    .split(";")
    .map(s => s.trim())
    .filter(Boolean)
    .forEach(m => {
      if (/^\/.+\/[gimsuy]*$/.test(m)) {
        try {
          const mm = m.match(/^\/(.+)\/([a-z]*)$/);
          res.push(new RegExp(mm[1], mm[2].includes("i") ? mm[2] : mm[2] + "i"));
        } catch (e) {}
      } else S0.add(norm(m));
    });
  return { words: [...S0].filter(s => s.length >= 2).sort((a, b) => b.length - a.length), regexes: res };
}
/** Moment de mesure (J0, J1, H24, M6…). Une variable d'une série datée (Lactate, Lactate_J1, Lactate_J3) ne prend une valeur
 *  que si la proposition du texte cite son moment ; « admission », « entrée », « inclusion » valent J0. */
const TAG_RE = /(?:^|[^a-z0-9])(?:(j|jour|d|day|mois|m)\s*\+?\s*(\d{1,3})|h\+?(\d{1,3}))(?![0-9a-z])/g;
const BASE_WORDS = /(?:^|[^a-z])(admission|entree|inclusion|baseline|arrivee)(?![a-z])/;
const tagsIn = str => {
  const S = norm(str),
    out = new Set();
  let m;
  TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(S))) out.add(m[3] != null ? "h" + +m[3] : (/^(mois|m)$/.test(m[1]) ? "m" : "j") + +m[2]);
  if (BASE_WORDS.test(S)) out.add("j0");
  return out;
};
const tagBase = v => norm(v).replace(TAG_RE, " ").replace(/\s+/g, " ").trim();
/** Moment d'une variable : celui de son nom, sinon celui de son libellé ; et la série à laquelle elle appartient. */
function varMoment(table, v) {
  const d = dico(table, v) || {};
  let t = [...tagsIn(v.replace(/_/g, " "))][0];
  if (!t) t = [...tagsIn(d.Libelle_FR || "")][0] || [...tagsIn(d.Libelle_EN || "")][0] || null;
  const b = tagBase(v.replace(/_/g, " "));
  const cols = (P.tables[table] && P.tables[table].cols) || [];
  const family = b.length >= 2 && cols.some(c => c !== v && tagBase(c.replace(/_/g, " ")) === b);
  return { tag: t, family };
}
/** Début de proposition à sauter avant la valeur : « J1 : », « à l'admission : », « à 8 h 30 : »… (sinon « J1 » serait lu comme la valeur 1). */
const LEAD_TAG =
  /^\s*(?:(?:a|au|de|du|le|la|en|l')\s*)*(?:(?:j|jour|d|day|mois|m)\s*\+?\s*\d{1,3}|h\+?\d{1,3}|(?:admission|entree|inclusion|arrivee)|\d{1,2}\s*h\s*\d{0,2})(?![0-9a-z])\s*[:=]?\s*/;
/** Recherche, dans un texte, des valeurs candidates pour chaque variable. */
function extract(text, table, vars) {
  const N = normKeep(text);
  const map = j => j;
  const out = []; /* normalisation caractère par caractère : positions identiques au texte d'origine */
  for (const v of vars) {
    const d = dico(table, v) || {};
    const nat = d.Nature || nature(table, v);
    const al = allowed(d);
    const syn = synonyms(table, v);
    const cands = [];
    const VM = varMoment(table, v);
    const occ = [];
    syn.words.forEach(w => {
      const re = new RegExp("(^|[^a-z0-9])(" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")(?=[^a-z0-9]|$)", "g");
      let m;
      while ((m = re.exec(N))) occ.push({ s: m.index + m[1].length, e: m.index + m[1].length + m[2].length, w });
    });
    syn.regexes.forEach(re => {
      const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
      let m;
      while ((m = g.exec(text)))
        cands.push({
          v,
          value: (m[1] ?? m[0]).trim(),
          conf: 0.85,
          s: m.index,
          e: m.index + m[0].length,
          reason: T("motif du dictionnaire", "dictionary pattern")
        });
    });
    for (const o of occ) {
      const winN = N.slice(o.e, o.e + 60);
      const sepM = winN.match(/^\s*[:=]\s*/);
      let off = sepM ? sepM[0].length : 0;
      const W = clauseCut(winN, off);
      const base = sepM ? 0.8 : 0.6;
      const before = N.slice(Math.max(0, o.s - 18), o.s);
      /* Moment cité dans la proposition (avant le libellé, le libellé lui-même, après) comparé au moment de la variable */
      const bef = N.slice(Math.max(0, o.s - 40), o.s);
      const bc = bef.search(/[^\n;,.]*$/);
      const ctx = tagsIn(bef.slice(bc) + " " + o.w + " " + W);
      let adj = 0,
        cap = 1,
        why = "";
      if (VM.tag) {
        if (ctx.size && !ctx.has(VM.tag)) continue;
        if (!ctx.size && VM.tag !== "j0") {
          if (VM.family) continue;
          cap = 0.55;
          why = T("moment non précisé", "time point not stated");
        }
        if (ctx.has(VM.tag)) {
          adj = 0.05;
          why = VM.tag.toUpperCase();
        }
      } else if (ctx.size && VM.family) continue;
      if (VM.family && VM.tag === "j0" && !ctx.size) {
        cap = 0.55;
        why = T("moment non précisé", "time point not stated");
      }
      const lt = W.slice(off).match(LEAD_TAG);
      if (lt) off += lt[0].length;
      const c0 = cands.length;
      if (nat === "continue" && POSTFIX_SYN.has(o.w)) {
        const mb = before.match(/(-?\d+(?:[.,]\d+)?)\s*$/);
        if (mb) cands.push({ v, value: num(mb[1]), conf: 0.85, s: map(o.s - mb[0].length), e: map(o.e), reason: `« ${mb[1]} ${o.w} »` });
        continue;
      }
      if (NA_WORD.test(W.slice(off))) continue; /* « Poids : NC » : donnée explicitement absente, rien à proposer */
      if (nat === "continue") {
        const m = W.slice(off).match(/^[^\d-]{0,12}(-?\d+(?:[.,]\d+)?)\s*([a-zµ°%/ ]{0,8})/);
        if (m) {
          const val = num(m[1]);
          const u = norm(d.Unite || "");
          const uOk = u && UNIT_RE[u] && new RegExp("^" + UNIT_RE[u]).test(m[2].trim());
          const sIdx = o.e + W.indexOf(m[1], off);
          cands.push({
            v,
            value: val,
            conf: Math.min(0.95, base + (uOk ? 0.15 : 0)),
            s: map(o.s),
            e: map(sIdx + m[1].length),
            reason: `« ${o.w} »${uOk ? " + " + T("unité", "unit") : ""}`
          });
        }
      } else if (nat === "date") {
        const dd = findDate(W.slice(off));
        if (dd) cands.push({ v, value: dd.iso, conf: base, s: map(o.s), e: map(o.e + off + dd.end), reason: `« ${o.w} »` });
      } else if (nat === "binaire" || (al && al.length)) {
        const lv = al || ["Oui", "Non"];
        let found = null;
        const yn = l => /^(oui|non|yes|no)$/i.test(norm(l));
        const END = "(?=\\s*($|[)\\]]|\\b(et|mais|ni|ou)\\b))";
        for (const l of lv) {
          const ln = norm(l);
          const i = W.search(new RegExp("(^|[^a-z0-9])" + ln.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (yn(l) ? END : "(?=[^a-z0-9]|$)")));
          if (i >= 0 && i < 40) {
            found = { l, i: i + (W[i] === " " ? 1 : 0), len: ln.length };
            break;
          }
        }
        if (!found && lv.includes("Oui") && lv.includes("Non")) {
          const y = W.match(new RegExp("^\\s*[:=]?\\s*(oui|yes|present|présent|positif|\\+)" + END));
          const n = W.match(new RegExp("^\\s*[:=]?\\s*(non|no|absent|negatif|négatif|-)" + END));
          if (y) found = { l: "Oui", i: W.indexOf(y[1]), len: y[1].length };
          else if (n) found = { l: "Non", i: W.indexOf(n[1]), len: n[1].length };
          else if (/(pas d[e']|absence d[e']|sans|aucun[e]?|ni)\s*$/.test(before))
            cands.push({
              v,
              value: "Non",
              conf: 0.6,
              s: map(o.s - (before.length - before.search(/(pas d[e']|absence d[e']|sans|aucun[e]?|ni)\s*$/))),
              e: map(o.e),
              reason: T("négation avant le libellé", "negation before label")
            });
          else
            cands.push({
              v,
              value: "Oui",
              conf: 0.35,
              s: map(o.s),
              e: map(o.e),
              reason: T("libellé cité sans négation (à vérifier)", "label without negation (check)")
            });
        }
        if (found)
          cands.push({ v, value: found.l, conf: base + 0.05, s: map(o.s), e: map(o.e + found.i + found.len), reason: `« ${o.w} »` });
      } else {
        const raw = text.slice(map(o.e), map(o.e) + 120);
        const sm = raw.match(/^\s*[:=]\s*/);
        const o2 = sm ? sm[0].length : 0;
        const cut = raw
          .slice(o2)
          .split(/\n|;|\.(?=\s|$)/)[0]
          .trim();
        if (cut && !NA_WORD.test(norm(cut)))
          cands.push({
            v,
            value: cut.slice(0, 120),
            conf: sm ? 0.7 : 0.5,
            s: map(o.s),
            e: map(o.e) + o2 + cut.length,
            reason: `« ${o.w} »`
          });
      }
      for (let k = c0; k < cands.length; k++) {
        cands[k].conf = Math.min(cap, cands[k].conf + adj);
        if (why) cands[k].reason += ` · ${why}`;
      }
    }
    if (nat === "continue" && d.Unite && UNIT_RE[norm(d.Unite)] && !cands.length && !VM.family) {
      const re = new RegExp("(-?\\d+(?:[.,]\\d+)?)\\s*" + UNIT_RE[norm(d.Unite)] + "(?![a-z])", "gi");
      let m;
      while ((m = re.exec(text)))
        cands.push({ v, value: num(m[1]), conf: 0.4, s: m.index, e: m.index + m[0].length, reason: T("unité seule", "unit only") });
    }
    if (al && !cands.length)
      al.filter(l => l.length > 3 && !["Oui", "Non", "NA", "Inconnu", "Autre"].includes(l)).forEach(l => {
        const i = N.indexOf(norm(l));
        if (i >= 0)
          cands.push({
            v,
            value: l,
            conf: 0.4,
            s: map(i),
            e: map(i + norm(l).length),
            reason: T("modalité citée dans le texte", "level mentioned")
          });
      });
    if (cands.length) {
      cands.sort((a, b) => b.conf - a.conf);
      const uniq = [...new Set(cands.map(c => String(c.value)))];
      out.push({ ...cands[0], alts: uniq.slice(1, 4), conflict: uniq.length > 1, nat, al });
    }
  }
  return out;
}
const normKeep = s =>
  [...String(s)]
    .map(ch =>
      (
        ch
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase() || ch
      ).charAt(0)
    )
    .join("");
/** Table de correspondance des positions entre texte normalisé et texte d'origine (même longueur sauf ligatures). */
function buildNormMap(text) {
  const idx = [];
  let acc = "";
  for (let i = 0; i < text.length; i++) {
    const n = norm(text[i]) || (text[i] === " " || text[i] === "\n" ? text[i] : "");
    for (let k = 0; k < Math.max(1, n.length); k++) idx.push(i);
    acc += n;
  }
  return j => idx[Math.min(j, idx.length - 1)] ?? text.length;
}
function findDate(s) {
  const ok = (y, mo, d) => {
    const D = new Date(y, mo - 1, d);
    return D.getFullYear() === y && D.getMonth() === mo - 1 && D.getDate() === d ? isoDate(D) : null;
  }; /* le 31/02 n'est pas reporté au 2 mars */
  let m = s.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  if (m && m.index < 30) {
    let y = +m[3];
    if (y < 100) y += y < 50 ? 2000 : 1900;
    const iso = ok(y, +m[2], +m[1]);
    return iso ? { iso, end: m.index + m[0].length } : null;
  }
  m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m && m.index < 30) {
    const iso = ok(+m[1], +m[2], +m[3]);
    return iso ? { iso, end: m.index + m[0].length } : null;
  }
  m = s.match(/(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/);
  if (m && MONTHS[m[2]] && m.index < 30) {
    const iso = ok(+m[3], MONTHS[m[2]], +m[1]);
    return iso ? { iso, end: m.index + m[0].length } : null;
  }
  return null;
}

/** Raccourcis de la saisie : Ctrl sous Windows/Linux ; ⌘ sur Mac, où Ctrl+→/← change de bureau (Mission Control). */
const IS_MAC = /mac|iphone|ipad/i.test(
  (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || ""
);
const KB = IS_MAC ? { mod: "⌘", nx: "⌘ + ⇧ + →", pv: "⌘ + ⇧ + ←" } : { mod: "Ctrl", nx: "Ctrl + →", pv: "Ctrl + ←" };
const kbOk = e => e.key === "Enter" && (e.ctrlKey || e.metaKey);
const kbStep = e =>
  (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
  (IS_MAC ? e.metaKey && e.shiftKey && !e.altKey && !e.ctrlKey : e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey)
    ? e.key === "ArrowRight"
      ? 1
      : -1
    : 0;
function renderSaisie() {
  const host = $("#v-saisie");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  SE.table = SE.table && P.tables[SE.table] ? SE.table : P.cible;
  const t = P.tables[SE.table];
  const keys = t.rows.map(r => r[t.key || P.cle]);
  if (!SE.key || !keys.map(String).includes(String(SE.key))) SE.key = keys[0];
  host.innerHTML = `<div class="se-top"><label>${T("Table", "Table")}<select id="se-t">${P.order
    .filter(n => P.tables[n].key && (P.tables[n].unique || !P.tables[n].rows.length))
    .map(n => `<option ${n === SE.table ? "selected" : ""}>${esc(n)}</option>`)
    .join("")}</select></label>
     <label>${T("Enregistrement", "Record")} <span><button class="btn xs" id="se-prev" title="${T("précédent", "previous")} (${KB.pv})" aria-keyshortcuts="${IS_MAC ? "Meta+Shift+ArrowLeft" : "Control+ArrowLeft"}">‹</button><input id="se-k" list="se-keys" value="${esc(SE.key)}" style="width:150px"><datalist id="se-keys">${keys
       .slice(0, 3000)
       .map(k => `<option value="${esc(k)}">`)
       .join(
         ""
       )}</datalist><button class="btn xs" id="se-next" title="${T("suivant", "next")} (${KB.nx})" aria-keyshortcuts="${IS_MAC ? "Meta+Shift+ArrowRight" : "Control+ArrowRight"}">›</button><button class="btn xs" id="se-new">${T("+ nouvel enregistrement", "+ new record")}</button></span></label>
     <label>${T("Variables cherchées", "Target variables")}<select id="se-scope"><option value="missing" ${SE.scope === "missing" ? "selected" : ""}>${T("non renseignées pour cet enregistrement", "missing for this record")}</option><option value="all" ${SE.scope === "all" ? "selected" : ""}>${T("toutes", "all")}</option><option value="nc" ${SE.scope === "nc" ? "selected" : ""}>${T("non collectées (onglet dédié)", "non-collected")}</option></select></label>
     <div class="seg"><button class="${SE.mode === "text" ? "on" : ""}" data-m="text">${T("Texte collé", "Pasted text")}</button><button class="${SE.mode === "table" ? "on" : ""}" data-m="table">${T("Tableau collé", "Pasted table")}</button><button class="${SE.mode === "ocr" ? "on" : ""}" data-m="ocr">${T("Image (OCR)", "Image (OCR)")}</button></div></div>
   <div id="se-body"></div>`;
  $("#se-t").onchange = e => {
    SE.table = e.target.value;
    SE.key = null;
    renderSaisie();
  };
  $("#se-k").onchange = e => {
    SE.key = e.target.value;
    SE.cands = [];
    renderSaisie();
  };
  const step = dlt => {
    const i = keys.map(String).indexOf(String(SE.key));
    SE.key = keys[Math.max(0, Math.min(keys.length - 1, i + dlt))];
    SE.cands = [];
    SE.text = "";
    renderSaisie();
  };
  $("#se-new").onclick = async () => {
    const k0 = t.key || P.cle;
    const nums = keys.map(k => parseInt(String(k).replace(/\D/g, ""), 10)).filter(isFinite);
    const sug = String((nums.length ? minMax(nums)[1] : 0) + 1).padStart(4, "0");
    const id = await modal(T("Nouvel enregistrement", "New record"), `<label>${esc(k0)}<input id="nr-k" value="${esc(sug)}"></label>`, [
      { label: T("Annuler", "Cancel"), value: null },
      { label: T("Créer", "Create"), primary: true, value: ov => $("#nr-k", ov).value.trim() }
    ]);
    if (!id) return;
    if (keys.map(String).includes(id)) {
      toast(T("Cet identifiant existe déjà.", "This ID already exists."), "err");
      return;
    }
    const row = Object.fromEntries(t.cols.map(c => [c, null]));
    row[k0] = id;
    t.rows.push(row);
    TK = null;
    P.log.push({
      Date: nowISO(),
      Table: SE.table,
      Cle: id,
      Variable: k0,
      Ancienne_valeur: "",
      Nouvelle_valeur: id,
      Source: "Création d'enregistrement",
      Note: ""
    });
    SE.key = id;
    SE.cands = [];
    SE.text = "";
    renderSaisie();
  };
  $("#se-prev").onclick = () => step(-1);
  $("#se-next").onclick = () => step(1);
  SE.step = step;
  document.onkeydown = e => {
    if (!$("#v-saisie").classList.contains("on")) return;
    const st = kbStep(e);
    if (st) {
      e.preventDefault();
      step(st);
    }
  }; /* remplacé par drawValidation, qui ajoute la validation */
  $("#se-scope").onchange = e => {
    SE.scope = e.target.value;
    renderSaisie();
  };
  $$(".seg button", host).forEach(
    b =>
      (b.onclick = () => {
        SE.mode = b.dataset.m;
        renderSaisie();
      })
  );
  ({ text: seText, table: seTable, ocr: renderOcr })[SE.mode]($("#se-body"));
}
function seVars() {
  const t = P.tables[SE.table];
  const r = t.rows.find(x => String(x[t.key || P.cle]) === String(SE.key)) || {};
  let v = t.cols.filter(
    c =>
      (c !== (t.key || P.cle) && !["id", "texte"].includes(nature(SE.table, c))) ||
      (["texte"].includes(nature(SE.table, c)) && /lieu|commentaire|organe/i.test(c))
  );
  if (SE.scope === "missing") v = v.filter(c => isMissing(r[c]));
  if (SE.scope === "nc" && SE.table === P.cible) {
    const L = ncList().map(x => x.c);
    v = v.filter(c => L.includes(c));
  }
  return v.filter(c => !DERIVED.some(d => d.col === c));
}
function seText(host) {
  host.innerHTML = `<div class="se"><div class="se-l"><textarea id="se-txt" rows="14" placeholder="${T("Collez ici un compte rendu, un courrier, une observation…", "Paste a report or letter here…")}">${esc(SE.text)}</textarea>
     <div class="res-bar"><button class="btn pri" id="se-go">${T("Analyser le texte", "Analyse text")}</button><span class="muted">${T("Aucun texte n'est enregistré : seuls la valeur validée et un court extrait sont journalisés.", "Text is not stored.")}</span></div><div id="se-hl" class="hl"></div></div>
     <div class="se-r" id="se-fields"><p class="muted">${T("Les valeurs reconnues s'afficheront ici pour validation.", "Recognised values will appear here.")}</p></div></div>`;
  $("#se-go").onclick = () => {
    if (isMissing(SE.key)) {
      toast(T("Créez d'abord un enregistrement (+ nouvel enregistrement).", "Create a record first."), "warn");
      return;
    }
    SE.text = $("#se-txt").value;
    SE.cands = extract(SE.text, SE.table, seVars());
    drawValidation();
  };
  if (SE.cands.length) drawValidation();
}
const HLC = ["#cfe3fb", "#fde1cf", "#c9f1e5", "#fcebbf", "#fbd5e6", "#ddd5fb"];
function drawValidation(ocrWords) {
  const t = P.tables[SE.table];
  const ri = t.rows.findIndex(x => String(x[t.key || P.cle]) === String(SE.key));
  const row = t.rows[ri] || {};
  const text = SE.text;
  const C = SE.cands;
  const spans = C.map((c, i) => ({ ...c, i })).sort((a, b) => a.s - b.s);
  let html = "",
    pos = 0;
  spans.forEach(sp => {
    if (sp.s < pos) return;
    html +=
      esc(text.slice(pos, sp.s)) +
      `<mark data-i="${sp.i}" style="background:${HLC[sp.i % HLC.length]}" title="${esc(sp.v)}">${esc(text.slice(sp.s, sp.e))}</mark>`;
    pos = sp.e;
  });
  html += esc(text.slice(pos));
  const hl = $("#se-hl");
  if (hl) hl.innerHTML = html.replace(/\n/g, "<br>");
  $("#se-fields").innerHTML = C.length
    ? `<div class="fields">${C.map((c, i) => {
        const cur = row[c.v];
        const conflictCur = !isMissing(cur) && String(cur) !== String(c.value);
        const bad = validateValue(SE.table, c.v, c.value);
        return `<div class="fld" data-i="${i}" style="border-left:6px solid ${HLC[i % HLC.length]}"><label class="chk"><input type="checkbox" class="acc" ${c.conf >= 0.6 && !c.conflict && !conflictCur && !bad ? "checked" : ""}> <b>${esc(c.v)}</b> <span class="muted">${esc(label(SE.table, c.v))}</span></label>
        <div class="fv">${c.al ? `<select class="val">${["", ...c.al].map(a => `<option ${String(c.value) === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select>` : `<input class="val" value="${esc(c.value)}">`}
          <span class="conf ${c.conf >= 0.75 ? "hi" : c.conf >= 0.5 ? "mid" : "lo"}">${fmtN(100 * c.conf, 0)} %</span></div>
        <div class="muted small">${esc(c.reason)}${c.alts && c.alts.length ? ` · ${T("autres candidats", "other candidates")} : ${c.alts.map(esc).join(", ")}` : ""}</div>
        ${conflictCur ? `<div class="pill warn">${T("valeur actuelle", "current value")} : ${esc(cur)}</div>` : ""} ${bad ? `<div class="pill err">${esc(bad)}</div>` : ""}</div>`;
      }).join("")}</div>
      <div class="res-bar"><button class="btn pri" id="se-ok">${T("Valider la sélection", "Validate selection")} (${KB.mod} + ${T("Entrée", "Enter")})</button><button class="btn sm" id="se-all">${T("Tout cocher", "Check all")}</button><button class="btn sm" id="se-none">${T("Tout décocher", "Uncheck all")}</button><button class="btn sm" id="se-nx">${T("Suivant", "Next")} (Ctrl+→)</button></div>`
    : `<p class="muted">${T("Aucune valeur reconnue pour les variables cherchées. Complétez le dictionnaire (libellés, motifs de reconnaissance) ou élargissez la portée.", "No value recognised.")}</p>`;
  $$(".fld", $("#se-fields")).forEach(f => {
    f.onmouseenter = () => {
      $$("mark").forEach(m => m.classList.toggle("focus", m.dataset.i === f.dataset.i));
      if (ocrWords) drawOcrBoxes(+f.dataset.i);
    };
  });
  $$("mark").forEach(
    m =>
      (m.onclick = () => {
        const f = $(`.fld[data-i="${m.dataset.i}"]`);
        if (f) {
          f.scrollIntoView({ block: "nearest" });
          f.classList.add("flash");
          setTimeout(() => f.classList.remove("flash"), 900);
        }
      })
  );
  const commit = () => {
    if (ri < 0) {
      toast(T("Enregistrement introuvable : créez-le d'abord.", "Record not found."), "err");
      return;
    }
    let n = 0,
      rej = 0;
    const done = [];
    $$(".fld", $("#se-fields")).forEach(f => {
      if (!$(".acc", f).checked) return;
      const c = C[+f.dataset.i];
      const v = $(".val", f).value;
      const d = dico(SE.table, c.v);
      const bad2 = validateValue(SE.table, c.v, v);
      if (bad2) {
        rej++;
        f.classList.add("bad");
        if (!$(".pill.err", f)) f.insertAdjacentHTML("beforeend", `<div class="pill err">${esc(bad2)}</div>`);
        $(".acc", f).checked = false;
        return;
      } /* valeur (éventuellement corrigée à la main) revalidée */
      if (
        setCell(
          SE.table,
          ri,
          c.v,
          d && (NAT_BASE[d.Nature] || d.Nature) === "continue" && isFinite(num(v)) ? num(v) : v,
          SE.mode === "ocr" ? SE.ocrSrc || "OCR" : "Texte collé",
          `${T("extrait", "excerpt")} « ${text.slice(c.s, Math.min(c.e, c.s + 60)).replace(/\s+/g, " ")} » ; ${T("confiance", "confidence")} ${Math.round(100 * c.conf)} %`
        )
      ) {
        n++;
        done.push(f);
      }
    });
    if (rej) {
      toast(
        `${n} ${T("valeur(s) enregistrée(s) ;", "saved;")} ${rej} ${T("refusée(s) (hors liste, hors bornes ou non numérique) : corrigez-les ou décochez-les.", "rejected (invalid): fix or untick.")}`,
        "warn",
        7000
      );
      done.forEach(f => f.remove());
      return;
    }
    toast(`${n} ${T("valeur(s) enregistrée(s) (journalisées).", "value(s) saved (logged).")}`, "ok");
    SE.cands = [];
    SE.text = "";
    renderSaisie();
  };
  if ($("#se-ok")) {
    $("#se-ok").onclick = commit;
    $("#se-all").onclick = () => $$(".acc").forEach(x => (x.checked = true));
    $("#se-none").onclick = () => $$(".acc").forEach(x => (x.checked = false));
    $("#se-nx").onclick = () => SE.step(1);
  }
  document.onkeydown = e => {
    if (!$("#v-saisie").classList.contains("on")) return;
    if (kbOk(e) && $("#se-ok")) {
      e.preventDefault();
      commit();
      return;
    }
    const st = kbStep(e);
    if (st) {
      e.preventDefault();
      SE.step(st);
    }
  };
}
function seTable(host) {
  host.innerHTML = `<p class="lead">${T("Import dans la table cible « " + esc(P.cible) + " ». ", "Import into target table. ")}${T("Collez un tableau (copié depuis Excel, Word ou un logiciel) avec une ligne d'en-tête. Les colonnes sont rapprochées des variables par leur nom ; vérifiez la correspondance, puis l'aperçu signale les nouvelles valeurs et les conflits avant écriture.", "Paste a table with a header row.")}</p>
    <textarea id="st-txt" rows="8" placeholder="${T("Colonnes séparées par des tabulations ou des points-virgules", "Tab- or semicolon-separated")}"></textarea><label class="chk"><input type="checkbox" id="st-auto" checked> ${T("Détecter la ligne d'en-tête automatiquement", "Detect header row automatically")}</label><button class="btn pri" id="st-go">${T("Analyser", "Analyse")}</button><div id="st-map"></div><div id="nc-prev"></div>`;
  $("#st-go").onclick = () => {
    const lines = $("#st-txt")
      .value.split(/\r?\n/)
      .filter(l => l.trim());
    if (lines.length < 2) {
      toast(T("Il faut une ligne d'en-tête et au moins une ligne.", "Need a header and a row."), "err");
      return;
    }
    const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
    const t = P.tables[P.cible];
    const cells0 = lines[0].split(sep).map(s => s.trim());
    /* sans ligne d'en-tête (1re cellule = identifiant connu, ou cellules numériques), la 1re ligne est une donnée : elle n'est pas perdue */
    const keysSet = new Set(t.rows.map(r => String(r[t.key || P.cle])));
    const looksData = keysSet.has(cells0[0]) || cells0.filter(c => isFinite(num(c))).length > cells0.length / 2;
    const hasHead = $("#st-auto") && !$("#st-auto").checked ? true : !looksData;
    const head = hasHead ? cells0 : cells0.map((_, j) => (j === 0 ? t.key || P.cle : T("Colonne ", "Column ") + (j + 1)));
    const rows = (hasHead ? lines.slice(1) : lines).map(l => l.split(sep).map(s => s.trim()));
    if (!hasHead)
      toast(
        T(
          "Première ligne lue comme une donnée (pas d'en-tête détecté) : associez chaque colonne à une variable.",
          "First line read as data (no header)."
        ),
        "info",
        7000
      );
    const guess = h => {
      let best = "",
        sc = 0;
      t.cols.forEach(c => {
        const s = Math.max(nameSim(h, c), nameSim(h, label(P.cible, c)));
        if (s > sc) {
          sc = s;
          best = c;
        }
      });
      return sc >= 0.55 ? best : "";
    };
    $("#st-map").innerHTML =
      `<table class="data"><thead><tr><th>${T("Colonne collée", "Pasted column")}</th><th>${T("Exemple", "Example")}</th><th>${T("Variable du projet", "Project variable")}</th></tr></thead><tbody>${head
        .map((h, j) => {
          const g = h === (t.key || P.cle) ? h : guess(h);
          return `<tr><td>${esc(h)}</td><td class="muted">${esc(rows[0][j] ?? "")}</td><td><select data-j="${j}"><option value="">${T("(ignorer)", "(ignore)")}</option>${t.cols.map(c => `<option value="${esc(c)}" ${c === g ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></td></tr>`;
        })
        .join("")}</tbody></table><button class="btn pri" id="st-prev">${T("Aperçu de l'import", "Preview import")}</button>`;
    $("#st-prev").onclick = () => {
      const m = $$("#st-map select").map(s => s.value);
      if (!m.includes(t.key || P.cle)) {
        toast(T("Associez une colonne à la clé ", "Map a column to the key ") + (t.key || P.cle), "err");
        return;
      }
      const objs = rows.map(r => Object.fromEntries(m.map((c, j) => [c, r[j]]).filter(([c]) => c)));
      previewImport(objs, T("Tableau collé", "Pasted table"), $("#nc-prev"));
    };
  };
}
/** OCR entièrement hors ligne : bibliothèque Tesseract.js 5.1.1, worker, cœur WebAssembly (SIMD, LSTM) et modèles français et anglais
 *  (4.0.0_best_int) sont intégrés à la version locale (blocs <script type="application/x-datalab-ocr">) et chargés depuis la mémoire
 *  par des adresses blob: ; aucune connexion n'est faite et l'image reste dans le navigateur. */
const OCR_SIMD = (() => {
  try {
    return (
      typeof WebAssembly === "object" &&
      WebAssembly.validate(
        new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])
      )
    );
  } catch (e) {
    return false;
  }
})();
let OCR_RES = null;
function ocrEmbedded() {
  return ["ocr-lib", "ocr-worker", "ocr-core", "ocr-fra"].every(id => document.getElementById(id));
}
function ocrResources() {
  if (OCR_RES) return OCR_RES;
  const txt = id => document.getElementById(id).textContent;
  /* un seul script de worker : interception de la lecture du modèle de langue (servi depuis la mémoire), puis le cœur WebAssembly
     (TesseractCore déjà défini : pas d'importScripts, impossible depuis une page locale), puis le worker Tesseract */
  const langs = {};
  for (const l of ["fra", "eng"]) {
    const el = document.getElementById("ocr-" + l);
    if (el) langs[l] = el.textContent.trim();
  }
  const pre = `(() => { const L = ${JSON.stringify(langs)};
    self.fetch = (u, o) => { const m = String(u).split("?")[0].match(/\\/(\\w+)\\.traineddata(\\.gz)?$/); if (m && L[m[1]]) { const bin = atob(L[m[1]]); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return Promise.resolve(new Response(a, { status: 200 })); }
      return Promise.reject(new Error("DatAR hors ligne : aucune connexion autorisée (" + u + ")")); }; })();`;
  const wk = URL.createObjectURL(new Blob([pre, "\n;\n", txt("ocr-core"), "\n;\n", txt("ocr-worker")], { type: "text/javascript" }));
  OCR_RES = {
    lib: URL.createObjectURL(new Blob([txt("ocr-lib")], { type: "text/javascript" })),
    worker: wk,
    core: "tesseract-core-integre.js",
    lang: "https://hors-ligne.invalid/tessdata"
  };
  return OCR_RES;
}
async function loadTesseract() {
  if (window.Tesseract) return true;
  if (!ocrEmbedded()) return false;
  return new Promise(res => {
    const s = document.createElement("script");
    s.src = ocrResources().lib;
    s.onload = () => res(!!window.Tesseract);
    s.onerror = () => res(false);
    document.head.appendChild(s);
  });
}
function drawOcrBoxes(focus) {
  const img = $("#oc-img"),
    cv = $("#oc-cv");
  if (!img || !cv || !SE.ocr) return;
  const k = img.clientWidth / (SE.ocr.w || img.naturalWidth || 1);
  cv.width = img.clientWidth;
  cv.height = img.clientHeight;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, cv.width, cv.height);
  SE.ocr.words.forEach(w => {
    if (w.c < 70) {
      g.setLineDash([4, 3]);
      g.strokeStyle = "#f47230";
      g.lineWidth = 1;
      g.strokeRect(w.b.x0 * k, w.b.y0 * k, (w.b.x1 - w.b.x0) * k, (w.b.y1 - w.b.y0) * k);
    }
  });
  SE.cands.forEach((c, i) => {
    SE.ocr.words
      .filter(w => w.e > c.s && w.s < c.e)
      .forEach(w => {
        g.setLineDash([]);
        g.fillStyle = HLC[i % HLC.length] + (i === focus ? "cc" : "66");
        g.fillRect(w.b.x0 * k, w.b.y0 * k, (w.b.x1 - w.b.x0) * k, (w.b.y1 - w.b.y0) * k);
        if (i === focus) {
          g.strokeStyle = "#000";
          g.lineWidth = 2;
          g.strokeRect(w.b.x0 * k, w.b.y0 * k, (w.b.x1 - w.b.x0) * k, (w.b.y1 - w.b.y0) * k);
        }
      });
  });
}
