// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Interface des analyses (options à gauche, résultat en direct à droite,
   comme jamovi), propositions de tableaux, rendu « revue » et exports
   (Word au format revue, XLSX, CSV, presse-papiers, code R / Python).
   ===================================================================== */
const AN = { spec: null };
RESET_HOOKS.push(() => {
  AN.spec = null;
  AN.res = null;
});
/** Échappe une cellule en ne laissant passer que les balises <sub> produites par les analyses. */
const escSub = x => esc(x).replace(/&lt;(\/?)sub&gt;/g, "<$1sub>");
function defaultSpec(type) {
  const lvl = type === "mixed" ? levelsList().find(l => l !== P.cible) || P.cible : P.cible;
  return {
    id: uid("t"),
    kind: "table",
    type,
    level: lvl,
    vars: [],
    group: "",
    filters: [],
    opts: {
      dec: type === "mixed" ? 2 : SET.dec,
      showP: true,
      overall: true,
      missing: true,
      cont: "auto",
      ...(type === "winratio" ? { excl: true } : {}),
      ...(type === "desc" ? { ordTest: "mwu" } : {}),
      ...(type === "compare" ? { test: "welch" } : {}),
      /* Welch d'emblée (12/12/2026) ; « automatique » reste proposé */ ...(type === "predict" ? { v2: true } : {})
    },
    title: ANALYSES[type]
  };
}

/* ---------- Propositions (s'adaptent aux colonnes présentes) ---------- */
function completeness(t, c) {
  const r = P.tables[t].rows;
  return r.length ? r.filter(x => !isMissing(x[c])).length / r.length : 0;
}
function genericVars() {
  const tc = P.cible;
  const cols = P.tables[tc].cols.filter(c => c !== P.cle && !["id", "texte", "date"].includes(nature(tc, c)));
  const desc = cols.filter(c => completeness(tc, c) >= 0.5).slice(0, 25);
  const isGroup = c =>
    ["binaire", "nominale", "ordinale"].includes(nature(tc, c)) &&
    completeness(tc, c) >= 0.7 &&
    (n => n >= 2 && n <= 4)(
      new Set(
        P.tables[tc].rows
          .map(r => r[c])
          .filter(v => !isMissing(v))
          .map(String)
      ).size
    );
  const obj = c =>
    /crit[eè]re|outcome|principal|secondaire|endpoint|objectif|groupe|exposition/i.test(
      String((dico(tc, c) || {}).Objectif_protocole || "")
    );
  const outcomes = cols.filter(c => obj(c) && nature(tc, c) === "binaire" && completeness(tc, c) >= 0.7);
  const groups = [...outcomes, ...cols.filter(c => isGroup(c) && !outcomes.includes(c))];
  return {
    desc,
    groups,
    outcomes,
    cont: desc.filter(c => nature(tc, c) === "continue"),
    cat: desc.filter(c => ["binaire", "nominale", "ordinale"].includes(nature(tc, c)))
  };
}
/** Mesures répétées en format large : colonnes continues ou binaires partageant un préfixe et suivies d'un temps (Poids_J0, Poids_J7… ; PAS_T1, PAS_T2… ; Score_M3…). */
function widePatterns() {
  const tc = P.cible;
  const t = P.tables[tc];
  if (!t) return [];
  const re = /^(.*?)[_ .-]?(J|D|M|S|W|T|V|H|Jour|Mois|Visite|Semaine)?[_ .-]?(\d{1,3})$/i;
  const g = new Map();
  t.cols.forEach(c => {
    const n = nature(tc, c);
    if (n !== "continue" && n !== "binaire") return;
    const m = c.match(re);
    if (!m || !m[1] || m[1].length < 2) return;
    const k = m[1] + "|" + (m[2] || "").toUpperCase() + "|" + n;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push([+m[3], c]);
  });
  return [...g.entries()]
    .filter(([, a]) => a.length >= 2)
    .map(([k, a]) => ({ label: label(tc, k.split("|")[0]) || k.split("|")[0], cols: a.sort((x, y) => x[0] - y[0]).map(x => x[1]) }));
}
function proposals() {
  const has = (t, ...c) => P.tables[t] && c.every(x => P.tables[t].cols.includes(x));
  const tc = P.cible;
  const L = [];
  const pick = (t, cands) => cands.filter(c => P.tables[t] && P.tables[t].cols.includes(c));
  const pop = pick(tc, [
    "Age",
    "Sexe",
    "Poids",
    "IMC",
    "Charlson_score",
    "Immunodepression",
    "Provenance",
    "Caractere",
    "Type_peritonite",
    "Gravite",
    "Lactate",
    "Amines_initial",
    "Culture_LP",
    "Polymicrobien",
    "Admission_reanimation",
    "Support_VM",
    "Duree_hospit_totale_j"
  ]);
  if (pop.length)
    L.push({
      ...defaultSpec("desc"),
      vars: pop,
      title: T("Tableau 1 — Caractéristiques de la population", "Table 1 — Population characteristics"),
      why: T("Description standard de la population (format revue).", "Standard population description.")
    });
  if (has(tc, "Caractere") && pop.length)
    L.push({
      ...defaultSpec("desc"),
      vars: pop.filter(v => v !== "Caractere"),
      group: "Caractere",
      opts: { ...defaultSpec("desc").opts, smd: true },
      title: T("Caractéristiques selon le caractère communautaire ou associé aux soins", "Characteristics by acquisition"),
      why: T("Objectif secondaire du protocole (comparaison des deux types).", "Protocol secondary objective.")
    });
  if (has("Microbiologie", "Micro_organisme", "Famille", "Statut_pathogene")) {
    L.push({
      ...defaultSpec("freq"),
      level: "Microbiologie",
      vars: ["Micro_organisme"],
      group: "Famille",
      filters: [{ v: "Statut_pathogene", op: "=", val: "Pathogène" }],
      opts: { top: 8 },
      title: T("Micro-organismes pathogènes par famille", "Pathogens by family"),
      why: T("Critère principal, volet écologie : répartition des familles et espèces.", "Primary outcome, ecology.")
    });
    if (has("Microbiologie", "Classification_R"))
      L.push({
        ...defaultSpec("contingency"),
        level: "Microbiologie",
        vars: ["Classification_R"],
        group: "Famille",
        filters: [{ v: "Statut_pathogene", op: "=", val: "Pathogène" }],
        title: T("Profil de résistance (Magiorakos) par famille", "Resistance profile by family"),
        why: T("Critère principal : % MDR/XDR/PDR par famille.", "Primary outcome: % MDR by family.")
      });
    const sir = P.tables.Microbiologie.cols.filter(c => /^S_/.test(c));
    if (sir.length)
      L.push({
        ...defaultSpec("sir"),
        level: "Microbiologie",
        vars: sir,
        group: "Famille",
        filters: [{ v: "Statut_pathogene", op: "=", val: "Pathogène" }],
        title: T("Sensibilité aux antibiotiques par famille", "Susceptibility by family"),
        why: T("Profils de résistance détaillés (% R parmi les testés).", "Detailed resistance.")
      });
    if (has("Microbiologie", "Mecanisme_R"))
      L.push({
        ...defaultSpec("freq"),
        level: "Microbiologie",
        vars: ["Mecanisme_R"],
        group: "Famille",
        filters: [{ v: "Statut_pathogene", op: "=", val: "Pathogène" }],
        title: T("Mécanismes de résistance par famille", "Resistance mechanisms"),
        why: T("BLSE, SARM, ERV, carbapénémases.", "ESBL, MRSA, VRE.")
      });
  }
  const pres = pick(tc, [
    "Pres_enterobacterie",
    "Pres_BGN_NF",
    "Pres_enterocoque",
    "Pres_streptocoque",
    "Pres_anaerobie",
    "Pres_levure",
    "Pres_BMR",
    "Pres_BLSE",
    "Pres_EPC",
    "Pres_SARM",
    "Pres_ERV",
    "Polymicrobien"
  ]);
  if (pres.length)
    L.push({
      ...defaultSpec("props"),
      vars: pres,
      filters: has(tc, "Culture_LP") ? [{ v: "Culture_LP", op: "=", val: "Positive" }] : [],
      group: has(tc, "Caractere") ? "Caractere" : "",
      title: T("Familles microbiennes par évènement (cultures positives)", "Microbial families per event"),
      why: T("% d'évènements avec chaque famille, IC 95 %.", "% of events, 95% CI.")
    });
  if (has("Anti_infectieux", "Molecule", "Phase"))
    L.push({
      ...defaultSpec("freq"),
      level: "Anti_infectieux",
      vars: ["Molecule"],
      group: "Phase",
      title: T("Molécules anti-infectieuses par phase", "Anti-infectives by phase"),
      why: T("Description de l'antibiothérapie probabiliste et des adaptations.", "Empirical therapy and adaptations.")
    });
  const adq = pick(tc, ["Adequation_invitro"]).concat(
    P.tables.Adequation_detail
      ? ["Adequation_sens_A_phenotypes_attendus", "Adequation_sens_B_I_inactif"].filter(c => P.tables.Adequation_detail.cols.includes(c))
      : []
  );
  if (adq.length)
    L.push({
      ...defaultSpec("props"),
      vars: adq,
      group: has(tc, "Doute_blactamine") ? "Doute_blactamine" : "",
      title: T("Adéquation in vitro de l'antibiothérapie probabiliste", "In vitro adequacy"),
      why: T("Critère principal, volet adéquation, avec analyses de sensibilité.", "Primary outcome, adequacy.")
    });
  if (has(tc, "Adequation_invitro") && pop.length)
    L.push({
      ...defaultSpec("desc"),
      vars: pop,
      group: "Adequation_invitro",
      filters: [{ v: "Adequation_invitro", op: "parmi", val: "Adéquat|Non adéquat" }],
      title: T("Caractéristiques selon l'adéquation (exploratoire)", "Characteristics by adequacy (exploratory)"),
      why: T("Exploratoire : facteurs associés à la non-adéquation.", "Exploratory.")
    });
  if (has(tc, "Echec_traitement"))
    L.push({
      ...defaultSpec("logit"),
      group: "Echec_traitement",
      vars: pick(tc, [
        "Caractere",
        "Gravite",
        "Charlson_score",
        "Delai_diag_chir_h",
        "Pres_BMR",
        "Adequation_invitro",
        "Antifongique_probabiliste",
        "Chirurgie_initiale"
      ]),
      title: T("Facteurs associés à l'échec du traitement initial", "Factors associated with treatment failure"),
      why: T("Prévu au protocole (variables définies a priori).", "Planned in the protocol.")
    });
  // Propositions génériques (tout jeu de données) à partir du dictionnaire et du taux de remplissage
  const G = genericVars();
  const already = new Set(L.map(x => x.type + ":" + (x.group || "")));
  if (!pop.length && G.desc.length)
    L.unshift({
      ...defaultSpec("desc"),
      vars: G.desc,
      title: T("Tableau 1 — Caractéristiques de la population", "Table 1 — Population characteristics"),
      why: T("Variables du recueil renseignées à ≥ 50 % (choix modifiable).", "Target variables ≥ 50% complete.")
    });
  G.groups.slice(0, 2).forEach(g => {
    if (!already.has("desc:" + g))
      L.push({
        ...defaultSpec("desc"),
        vars: G.desc.filter(v => v !== g),
        group: g,
        opts: { ...defaultSpec("desc").opts, smd: true },
        title: T("Caractéristiques selon ", "Characteristics by ") + lcf(label(tc, g)),
        why: G.outcomes.includes(g)
          ? T("Critère du protocole (dictionnaire : Objectif_protocole).", "Protocol outcome.")
          : T("Variable de regroupement binaire bien renseignée.", "Well-filled binary grouping variable.")
      });
  });
  G.outcomes
    .filter(o => !already.has("logit:" + o))
    .slice(0, 1)
    .forEach(o => {
      const pred = G.desc.filter(v => v !== o && ["binaire", "continue"].includes(nature(tc, v))).slice(0, 6);
      if (pred.length)
        L.push({
          ...defaultSpec("logit"),
          group: o,
          vars: pred,
          title: T("Facteurs associés à ", "Factors associated with ") + lcf(label(tc, o)),
          why: T(
            "Régression logistique uni- et multivariée (garde-fou : ≥ 10 évènements par paramètre).",
            "Logistic regression with EPV guard."
          )
        });
    });
  P.order
    .filter(n => P.tables[n].role === "detail")
    .forEach(n => {
      if (L.some(x => x.level === n)) return;
      const c = P.tables[n].cols.find(c => c !== P.cle && nature(n, c) === "nominale");
      if (c)
        L.push({
          ...defaultSpec("freq"),
          level: n,
          vars: [c],
          opts: { top: 15 },
          title: T("Fréquences : ", "Frequencies: ") + label(n, c) + " (" + n + ")",
          why: T("Table de détail (plusieurs lignes par clé).", "Detail table.")
        });
    });
  widePatterns()
    .slice(0, 3)
    .forEach(w =>
      L.push({
        ...defaultSpec("long"),
        vars: w.cols,
        group: G.groups[0] || "",
        opts: { ...defaultSpec("long").opts, format: "wide", label: w.label },
        title: T("Évolution de ", "Change in ") + lcf(w.label) + (G.groups[0] ? T(" selon ", " by ") + lcf(label(tc, G.groups[0])) : ""),
        why: T("Mesures répétées détectées : ", "Repeated measures detected: ") + w.cols.join(", ") + "."
      })
    );
  survProposals(G).forEach(x => L.push(x));
  rocProposals(G).forEach(x => L.push(x));
  {
    const cnt = G.cont.find(
      c =>
        /duree|sejour|nombre|nb |compte|count|jours/.test(norm(c + " " + label(tc, c))) &&
        P.tables[tc].rows.every(r => isMissing(r[c]) || (Number.isInteger(num(r[c])) && num(r[c]) >= 0))
    );
    if (cnt) {
      const pred = G.desc
        .filter(v => v !== cnt && ["binaire", "continue"].includes(nature(tc, v)) && !/deces|suivi|date/.test(norm(v)))
        .sort((a, b) => completeness(tc, b) - completeness(tc, a))
        .slice(0, 4);
      if (pred.length)
        L.push({
          ...defaultSpec("reg"),
          outcome: cnt,
          vars: pred,
          opts: { ...defaultSpec("reg").opts, family: "negbin", dec: 2 },
          title:
            T("Facteurs associés à ", "Factors associated with ") +
            lcf(label(tc, cnt)) +
            T(" (binomiale négative)", " (negative binomial)"),
          why: T("Issue de comptage (jours, nombre d'évènements) : IRR bruts et ajustés.", "Count outcome: crude and adjusted IRR.")
        });
    }
  }
  L.push({
    ...defaultSpec("missing"),
    title: T("Données manquantes du recueil", "Missing data"),
    why: T("Exigence du plan d'analyse : manquants décrits pour chaque variable.", "Required by the analysis plan.")
  });
  const cand = P.order
    .filter(n => P.tables[n].role === "source" && P.tables[n].unique)
    .flatMap(n => P.tables[n].cols.filter(c => c !== P.cle && nature(n, c) === "continue").slice(0, 12));
  if (cand.length)
    L.push({
      ...defaultSpec("desc"),
      vars: cand,
      title: T("Variables candidates des sources", "Candidate source variables"),
      why: T("Distribution des variables supplémentaires disponibles.", "Distribution of extra variables.")
    });
  return L;
}

/** Survie : une durée (délai, suivi, survie) et un statut (décès, évènement, récidive) dans la table cible. */
function survCandidates() {
  const tc = P.cible;
  const t = P.tables[tc];
  if (!t) return null;
  const lab = c => norm(c + " " + (label(tc, c) || ""));
  const tv = t.cols.find(c => nature(tc, c) === "continue" && /suivi|delai|survie|follow|time to|duree de vie/.test(lab(c)));
  const sts = t.cols.filter(
    c => nature(tc, c) === "binaire" && /deces|statut vital|evenement|recidive|rechute|survenue|death|event/.test(lab(c))
  );
  const st = sts.find(c => /90|1 an|365|fin/.test(lab(c))) || sts[0];
  return tv && st ? { tv, st } : null;
}
/** ROC : une issue binaire du protocole et des marqueurs numériques bien renseignés (score, lactate, CRP…). */
function rocCandidates(G) {
  const tc = P.cible;
  const o =
    G.outcomes[0] ||
    G.groups.find(
      g => nature(tc, g) === "binaire" && /deces|mort|echec|complication|evenement|infection/.test(norm(g + " " + label(tc, g)))
    );
  if (!o) return null;
  const mk = G.cont
    .filter(c => c !== o && /score|lactate|crp|pct|procalci|marqueur|biomarq|taux|sofa|apache|igs|saps/.test(norm(c + " " + label(tc, c))))
    .sort((a, b) => completeness(tc, b) - completeness(tc, a))
    .slice(0, 2);
  return mk.length ? { o, mk } : null;
}
function rocProposals(G) {
  const c = rocCandidates(G);
  if (!c) return [];
  const tc = P.cible;
  return [
    {
      ...defaultSpec("roc"),
      group: c.o,
      vars: c.mk,
      opts: { ...defaultSpec("roc").opts, dec: 1 },
      title:
        T("Performance de ", "Accuracy of ") +
        c.mk.map(m => lcf(label(tc, m))).join(T(" et ", " and ")) +
        T(" pour ", " for ") +
        lcf(label(tc, c.o)),
      why: T("Courbe ROC, AUC (DeLong), seuil de Youden, Se, Sp, VPP, VPN.", "ROC curve, AUC (DeLong), Youden cut-off, Se, Sp, PPV, NPV.")
    }
  ];
}
function survProposals(G) {
  const c = survCandidates();
  if (!c) return [];
  const tc = P.cible;
  const g = G.groups.find(x => x !== c.st && !/deces|statut/.test(norm(x))) || "";
  const base = {
    ...defaultSpec("surv"),
    time: c.tv,
    opts: { ...defaultSpec("surv").opts, tmode: "duree", status: c.st, times: "28 ; 90", dec: 1 }
  };
  const out = [
    {
      ...base,
      group: g,
      opts: { ...base.opts, show: "km" },
      title: T("Survie selon ", "Survival by ") + (g ? lcf(label(tc, g)) : T("le groupe", "group")),
      why:
        T("Durée et statut détectés : ", "Duration and status detected: ") +
        `${c.tv}, ${c.st}. ` +
        T("Kaplan-Meier et log-rank.", "Kaplan–Meier and log-rank.")
    }
  ];
  const rows = P.tables[tc].rows;
  const ev = rows.filter(r => String(r[c.st]) === mainLevel(getData(tc), c.st, rows)).length;
  const room = Math.max(0, Math.floor(ev / 10) - (g ? 1 : 0));
  const cov = G.desc
    .filter(
      v => v !== c.st && v !== c.tv && v !== g && ["binaire", "continue"].includes(nature(tc, v)) && !/deces|suivi|date/.test(norm(v))
    )
    .sort((a, b) => completeness(tc, b) - completeness(tc, a))
    .slice(0, Math.min(4, room));
  if (cov.length)
    out.push({
      ...base,
      group: g,
      vars: cov,
      opts: { ...base.opts, show: "cox" },
      title: T("Facteurs associés à ", "Factors associated with ") + lcf(label(tc, c.st)) + T(" (modèle de Cox)", " (Cox model)"),
      why: T("HR bruts et ajustés ; garde-fou : 10 évènements par paramètre.", "Crude and adjusted HR; 10 events per parameter guard.")
    });
  return out;
}

/* ---------- Rendu HTML d'un résultat ---------- */
const cleanTitle = t => String(t || "").replace(/^\s*(Tableau|Table|Figure|Fig\.)\s*\d+\s*[—–:.\-]\s*/i, "");
function resHTML(R, numLabel) {
  if (R.error) return `<div class="issues"><div>⚠ ${esc(R.error)}</div></div>`;
  const head = `<caption><b>${numLabel ? esc(numLabel) + ". " : ""}</b>${esc(numLabel ? cleanTitle(R.title) : R.title)}</caption>`;
  return `<table class="jt">${head}<thead><tr>${R.cols.map((c, i) => `<th class="${i ? "c" : ""}">${esc(c)}</th>`).join("")}</tr></thead><tbody>${R.rows.map(r => `<tr class="${r.bold ? "b" : ""} ${r.sep ? "sep" : ""} ${r.muted ? "mu" : ""}">${r.c.map((x, i) => `<td class="${i ? "c" : ""} ${i === 0 && r.indent ? "ind" : ""}">${i === 0 ? esc(x) : escSub(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>
   ${R.notes.length ? `<div class="jn">${R.notes.map(n => `<p>${esc(n)}</p>`).join("")}</div>` : ""}${(R.warnings || []).map(w => `<div class="issues"><div>⚠ ${esc(w)}</div></div>`).join("")}
   ${R.checks && R.checks.rows.length ? `<details class="checks"><summary>${esc(R.checks.title)}</summary><table class="data"><thead><tr>${R.checks.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${R.checks.rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></details>` : ""}${qcHTML(R)}`;
}
const stripTags = s =>
  String(s)
    .replace(/<sub>(.*?)<\/sub>/g, "_$1")
    .replace(/<[^>]+>/g, "");
function resRows(R) {
  return [R.cols, ...R.rows.map(r => r.c.map((x, i) => (i === 0 && r.indent ? "   " : "") + stripTags(x)))];
}
function resTSV(R) {
  return [R.title, ...resRows(R).map(r => r.join("\t")), ...R.notes].join("\n");
}
function resXLSX(R) {
  const aoa = [[R.title], ...resRows(R), [], ...R.notes.map(n => [n])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Tableau");
  return wbBlob(wb);
}

/* ---------- Tableau Word au format revue (trois filets horizontaux) ---------- */
function docxTable(R, numLabel) {
  const D = docx;
  const font = "Arial";
  const sz = 18;
  const rule = { style: D.BorderStyle.SINGLE, size: 8, color: "000000" },
    none = { style: D.BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const rows = resRows(R);
  const nC = rows[0].length;
  const cell = (txt, i, isHead, isLast, bold) =>
    new D.TableCell({
      children: [
        new D.Paragraph({
          alignment: i ? D.AlignmentType.CENTER : D.AlignmentType.LEFT,
          children: [new D.TextRun({ text: String(txt).replace(/^ {3}/, ""), font, size: sz, bold })],
          indent: !isHead && i === 0 && /^ {3}/.test(txt) ? { left: 240 } : undefined
        })
      ],
      borders: { top: isHead ? rule : none, bottom: isHead || isLast ? rule : none, left: none, right: none },
      margins: { top: 30, bottom: 30, left: 80, right: 80 }
    });
  const trs = rows.map(
    (r, ri) =>
      new D.TableRow({
        tableHeader: ri === 0,
        children: r.map((x, i) => cell(x, i, ri === 0, ri === rows.length - 1, ri === 0 || (R.rows[ri - 1] && R.rows[ri - 1].bold)))
      })
  );
  const W = 9638;
  const first = Math.round(W * (nC > 4 ? 0.32 : 0.42));
  const other = Math.round((W - first) / Math.max(1, nC - 1));
  const table = new D.Table({ rows: trs, width: { size: W, type: D.WidthType.DXA }, columnWidths: [first, ...Array(nC - 1).fill(other)] });
  return [
    new D.Paragraph({
      spacing: { before: 240, after: 120 },
      keepNext: true,
      children: [
        new D.TextRun({ text: numLabel ? numLabel + ". " : "", font, size: 20, bold: true }),
        new D.TextRun({ text: numLabel ? cleanTitle(R.title) : R.title, font, size: 20 })
      ]
    }),
    table,
    ...R.notes.map(
      n => new D.Paragraph({ spacing: { before: 60 }, children: [new D.TextRun({ text: n, font, size: 16, italics: false })] })
    ),
    new D.Paragraph({
      alignment: D.AlignmentType.RIGHT,
      spacing: { before: 0, after: 0 },
      children: [new D.TextRun({ text: "DA", font, size: 4, color: "EEEEEE" })]
    })
  ]; /* marque DatAR : 2 points, gris très clair */
}
async function docxBlob(children, landscape) {
  const D = docx;
  const doc = new D.Document({
    styles: { default: { document: { run: { font: "Arial", size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            size: landscape ? { width: 11906, height: 16838, orientation: D.PageOrientation.LANDSCAPE } : { width: 11906, height: 16838 },
            margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 }
          }
        },
        children
      }
    ]
  });
  return D.Packer.toBlob(doc);
}

/* ---------- Écran des analyses ---------- */
/* ---------- Choix de l'analyse : panneau classé par objectif, recherche, suggestions (05/12/2026) ---------- */
/** [objectif, [type, « quand l'utiliser », variables attendues]] ; chaque type d'ANALYSES apparaît une fois. */
const ANA_GROUPS = i18nLazy(() => [
  [
    T("Décrire", "Describe"),
    [
      [
        "desc",
        T("Caractéristiques de la population, globalement et par groupe", "Population characteristics, overall and by group"),
        T("toutes variables ; groupe facultatif", "any variables; optional group")
      ],
      [
        "freq",
        T("Effectifs et pourcentages, avec catégories emboîtées", "Counts and percentages, nested"),
        T("catégorielles ou binaires", "categorical or binary")
      ],
      [
        "props",
        T("Proportions et leur intervalle de confiance", "Proportions with confidence interval"),
        T("binaires ou catégorielles", "binary or categorical")
      ],
      ["sir", T("Profil S/I/R par germe et antibiotique", "S/I/R profile by organism and antibiotic"), T("colonnes S/I/R", "S/I/R columns")]
    ]
  ],
  [
    T("Comparer des groupes", "Compare groups"),
    [
      [
        "compare",
        T("Moyennes ou médianes entre 2 groupes ou plus", "Means or medians between 2+ groups"),
        T("continues + groupe", "continuous + group")
      ],
      [
        "contingency",
        T("Croiser deux variables qualitatives (χ², Fisher)", "Cross two categorical variables"),
        T("2 catégorielles ou binaires", "2 categorical or binary")
      ],
      [
        "daily",
        T("Une mesure répétée jour par jour, comparée entre groupes", "A daily repeated measure compared between groups"),
        T("colonnes X_J1 … X_J7 + groupe", "X_J1 … X_J7 columns + group")
      ],
      [
        "subgroup",
        T("Effet du traitement selon des sous-groupes (interaction)", "Treatment effect across subgroups"),
        T("critère + groupe + sous-groupes", "outcome + group + subgroups")
      ],
      [
        "winratio",
        T("Critère hiérarchique (décès, puis hospitalisation…)", "Hierarchical endpoint"),
        T("composantes ordonnées + groupe", "ordered components + group")
      ]
    ]
  ],
  [
    T("Relier des variables", "Relate variables"),
    [
      [
        "corr",
        T("Force du lien entre variables continues", "Strength of association between continuous variables"),
        T("2 continues ou plus", "2+ continuous")
      ],
      [
        "reg",
        T("Expliquer une variable continue ou un comptage", "Explain a continuous outcome or a count"),
        T("critère continu ou comptage + facteurs", "continuous or count outcome + factors")
      ],
      [
        "logit",
        T("Expliquer un critère binaire (odds ratios)", "Explain a binary outcome (odds ratios)"),
        T("critère binaire + facteurs", "binary outcome + factors")
      ],
      [
        "concord",
        T("Accord entre deux mesures ou deux observateurs", "Agreement between two measures or raters"),
        T("2 variables de même nature", "2 variables of the same type")
      ]
    ]
  ],
  [
    T("Délai jusqu'à un évènement", "Time to event"),
    [
      [
        "surv",
        T("Survie : courbes, log-rank, modèle de Cox", "Survival: curves, log-rank, Cox"),
        T("délai + évènement (binaire)", "time + event (binary)")
      ],
      [
        "crisk",
        T("Plusieurs évènements possibles en concurrence", "Several competing events"),
        T("délai + type d'évènement", "time + event type")
      ]
    ]
  ],
  [
    T("Mesures répétées", "Repeated measures"),
    [
      [
        "long",
        T("Évolution d'une mesure dans le temps", "Change of a measure over time"),
        T("mesures répétées (format large ou long)", "repeated measures")
      ],
      [
        "mixed",
        T("Modèle mixte, GEE, pente aléatoire", "Mixed model, GEE, random slope"),
        T("format long + identifiant", "long format + identifier")
      ]
    ]
  ],
  [
    T("Diagnostic et prédiction", "Diagnosis and prediction"),
    [
      [
        "roc",
        T("Performance d'un score ou d'un marqueur (AUC, seuil)", "Accuracy of a score or marker"),
        T("marqueur continu + statut binaire", "continuous marker + binary status")
      ],
      [
        "predict",
        T("Construire et valider un modèle de prédiction", "Build and validate a prediction model"),
        T("critère + candidats", "outcome + candidates")
      ],
      [
        "select",
        T("Choisir les variables d'un modèle", "Choose the variables of a model"),
        T("critère + candidats", "outcome + candidates")
      ],
      [
        "cluster",
        T("Trouver des groupes de patients semblables", "Find groups of similar patients"),
        T("continues (et catégorielles)", "continuous (and categorical)")
      ]
    ]
  ],
  [
    T("Biais et données manquantes", "Bias and missing data"),
    [
      [
        "ps",
        T("Équilibrer les groupes d'une étude observationnelle", "Balance groups of an observational study"),
        T("traitement binaire + facteurs de confusion", "binary treatment + confounders")
      ],
      ["missing", T("Où sont les données manquantes", "Where data are missing"), T("toutes variables", "any variables")],
      [
        "impute",
        T("Mécanisme des manquants et imputation multiple", "Missingness mechanism and multiple imputation"),
        T("variables à imputer", "variables to impute")
      ]
    ]
  ],
  [
    T("Planifier et saisir", "Plan and enter"),
    [
      ["power", T("Nombre de sujets nécessaires, puissance", "Sample size, power"), T("hypothèses chiffrées", "numerical assumptions")],
      ["manual", T("Mettre en forme un tableau collé", "Format a pasted table"), T("tableau copié", "copied table")]
    ]
  ]
]);
/** Ouvre le panneau de choix de l'analyse ; renvoie le type choisi ou null. */
async function anaPicker(cur, props) {
  const sug = [...new Set((props || []).map(p => p.type))].filter(k => ANALYSES[k]).slice(0, 6);
  const card = ([k, why, need]) =>
    `<button type="button" class="ana-c${k === cur ? " on" : ""}" data-ak="${k}" aria-pressed="${k === cur}"><b>${esc(ANALYSES[k])}</b><span>${esc(why)}</span><span class="muted small">${T("Variables", "Variables")} : ${esc(need)}</span>${sug.includes(k) ? `<span class="ana-s">${T("suggéré pour vos données", "suggested for your data")}</span>` : ""}</button>`;
  const all = ANA_GROUPS.flatMap(g => g[1]);
  const body = `<input type="search" id="ana-q" placeholder="${T("Rechercher : survie, odds ratio, Kaplan, appariement…", "Search: survival, odds ratio, matching…")}" aria-label="${T("Rechercher une analyse", "Search an analysis")}">
    ${sug.length ? `<h4 class="ana-h">${T("Suggérées d'après vos variables", "Suggested from your variables")}</h4><div class="ana-g">${sug.map(k => card(all.find(x => x[0] === k) || [k, "", ""])).join("")}</div>` : ""}
    ${ANA_GROUPS.map(([g, L]) => `<section class="ana-sec"><h4 class="ana-h">${esc(g)}</h4><div class="ana-g">${L.map(card).join("")}</div></section>`).join("")}<p class="muted small" id="ana-n" aria-live="polite"></p>`;
  return modal(
    T("Choisir une analyse", "Choose an analysis"),
    body,
    [
      { label: T("Annuler", "Cancel"), value: null },
      { label: "ok", value: ov => ov.dataset.pick || null }
    ],
    {
      wide: true,
      noConfirm: true,
      onOpen: ov => {
        const okb = $$(".dlg-f .btn", ov)[1];
        okb.hidden = true;
        ov.addEventListener("click", e => {
          const c = e.target.closest("[data-ak]");
          if (!c) return;
          ov.dataset.pick = c.dataset.ak;
          okb.click();
        });
        const q = $("#ana-q", ov);
        q.oninput = () => {
          const v = norm(q.value);
          let n = 0;
          $$(".ana-c", ov).forEach(c => {
            const ok = !v || norm(c.textContent + " " + (ANA_KW[c.dataset.ak] || "")).includes(v);
            c.hidden = !ok;
            if (ok) n++;
          });
          $$(".ana-sec, .ana-g", ov).forEach(x => {
            if (x.classList.contains("ana-sec")) x.hidden = !$$(".ana-c", x).some(c => !c.hidden);
          });
          $("#ana-n", ov).textContent = v ? T(`${n} analyse(s)`, `${n} analysis(es)`) : "";
        };
        setTimeout(() => q.focus(), 0);
      }
    }
  );
}
/** Mots-clés de recherche (tests et méthodes produits par chaque analyse). */
const ANA_KW = {
  desc: "tableau 1 moyenne médiane écart-type table one",
  compare: "student welch mann-whitney wilcoxon anova kruskal t test",
  contingency: "chi2 khi-deux fisher mcnemar tendance",
  props: "wilson clopper intervalle pourcentage",
  freq: "effectifs pourcentages",
  corr: "pearson spearman kendall",
  logit: "odds ratio OR logistique multivariée",
  concord: "kappa bland-altman ICC accord",
  long: "friedman repeated anova mesures répétées",
  daily: "holm jour",
  surv: "kaplan-meier log-rank cox hazard ratio HR",
  crisk: "fine-gray gray aalen-johansen incidence cumulée",
  roc: "auc youden sensibilité spécificité DeLong",
  reg: "linéaire poisson binomiale négative coefficient",
  ps: "appariement pondération IPTW SMD propension",
  select: "stepwise lasso rfe aic",
  predict: "firth ridge forêt boosting calibration",
  cluster: "k-means acp pca umap",
  impute: "mice imputation multiple little",
  subgroup: "interaction forest plot",
  winratio: "win ratio door finkelstein",
  mixed: "gee lmm glmm mixte aléatoire",
  power: "taille échantillon puissance sujets",
  manual: "coller",
  missing: "manquants",
  sir: "antibiogramme résistance"
};
function renderTables() {
  const host = $("#v-tables");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const props = proposals();
  if (!AN.spec || (AN.spec.type !== "manual" && !P.tables[AN.spec.level]))
    AN.spec = props[0] ? JSON.parse(JSON.stringify(props[0])) : defaultSpec("desc");
  host.innerHTML = `<div class="an">
   <aside class="an-opt"><h3>${T("Analyse", "Analysis")}</h3>
     <button type="button" class="btn ana-pick" id="an-pick" aria-haspopup="dialog" title="${T("Toutes les analyses, classées par objectif, avec recherche", "All analyses by objective, with search")}"><span class="muted small">${T("Analyse choisie", "Chosen analysis")}</span><b>${esc(ANALYSES[AN.spec.type] || "")}</b><span class="small">${T("Changer d'analyse…", "Change analysis…")}</span></button>
     <label class="small">${T("Accès direct", "Direct access")} <select id="an-type">${ANA_GROUPS.map(([g, L]) => `<optgroup label="${esc(g)}">${L.map(([k]) => `<option value="${k}" ${AN.spec.type === k ? "selected" : ""}>${esc(ANALYSES[k])}</option>`).join("")}</optgroup>`).join("")}</select></label>
     <div class="an-help"><button type="button" class="btn xs pri" id="an-guide">${T("Quel test choisir ?", "Which test?")}</button>${typeInfoBtn(AN.spec.type)}</div>${advBannerHTML(AN.spec.type)}
     <div id="an-mi">${typeof miBarHTML === "function" ? miBarHTML(AN.spec.type) : ""}</div><div id="an-form"></div>
     <details class="props" ${P.items.length ? "" : "open"}><summary>${T("Tableaux proposés", "Suggested tables")} (${props.length})</summary>${props.map((p, i) => `<button class="prop" data-p="${i}"><b>${esc(p.title)}</b><span>${esc(p.why || "")}</span></button>`).join("")}</details>
   </aside>
   <section class="an-res"><div class="res-bar"><button class="btn pri" id="an-add">${T("Ajouter aux résultats exploratoires", "Add to exploratory results")}</button>
     <button class="btn sm" id="an-docx">Word</button><button class="btn sm" id="an-png" title="${T("Tableau en image PNG", "Table as PNG image")}">PNG</button><button class="btn sm" id="an-svg" title="${T("Tableau en image SVG", "Table as SVG image")}">SVG</button><button class="btn sm" id="an-xlsx">XLSX</button><button class="btn sm" id="an-copy">${T("Copier", "Copy")}</button>
     <button class="btn sm" id="an-sens" title="${T("Variantes de l'analyse (imputation, observations influentes, valeurs extrêmes, autre méthode…) et tableau comparatif", "Analysis variants and comparison table")}">${T("Sensibilité…", "Sensitivity…")}</button>
     <button class="btn sm" id="an-r">${T("Code R", "R code")}</button><button class="btn sm" id="an-py">${T("Code Python", "Python code")}</button></div>
     <div id="an-out" class="paper"></div></section></div>`;
  $("#an-pick").onclick = async () => {
    const k = await anaPicker(AN.spec.type, props);
    if (!k || k === AN.spec.type) return;
    const sel = $("#an-type");
    sel.value = k;
    sel.onchange({ target: sel });
  };
  $("#an-type").onchange = e => {
    const k = e.target.value;
    const old = AN.spec;
    AN.spec =
      k === "mixed" && old.type !== "mixed"
        ? defaultSpec(k)
        : { ...defaultSpec(k), level: old.level, vars: k === "manual" ? [] : old.vars, group: old.group, filters: old.filters };
    renderTables();
  };
  $$(".prop", host).forEach(
    b =>
      (b.onclick = () => {
        AN.spec = presetWithFilters(AN.spec, props[+b.dataset.p]);
        renderTables();
      })
  );
  $("#an-guide").onclick = () =>
    guideDialog(g => {
      const old = AN.spec;
      const d0 = defaultSpec(g.a);
      AN.spec = {
        ...d0,
        level: old.level,
        vars: g.a === "manual" ? [] : old.vars,
        group: old.group,
        filters: old.filters,
        opts: { ...d0.opts, ...(g.o || {}) }
      };
      renderTables();
      toast(T(`Analyse préparée : ${ANALYSES[g.a]}. Choisissez ou vérifiez les variables.`, `Analysis set: ${ANALYSES[g.a]}.`), "ok");
    });
  const ti = $("#an-tinfo");
  if (ti) ti.onclick = () => typeInfoOpen(AN.spec.type);
  specForm($("#an-form"), AN.spec, () => drawRes());
  if (typeof miBind === "function") miBind($("#an-mi"), () => renderTables());
  const compute = R0 => {
    AN.res = R0 || runAnalysis(AN.spec);
    const out = $("#an-out");
    purgePlots(out);
    out.innerHTML =
      critBadge(AN.spec) +
      (typeof sapBadge === "function" ? sapBadge({ kind: "table", ...AN.spec }) : "") +
      resHTML(AN.res) +
      testsUsedHTML(AN.res);
    advResultExtras(out, AN.res, AN.spec);
    if (AN.spec.type === "ps") psExtras(out, AN.res, AN.spec);
  };
  /* analyses lourdes sur de grands effectifs : calcul à la demande (pas à chaque modification du formulaire) */
  const bigN = () => {
    const t = P.tables[AN.spec.level || P.cible];
    return !!t && t.rows.length > 20000 && !["power", "manual"].includes(AN.spec.type);
  };
  /* calcul automatique tant que le dernier calcul de ce type a pris moins de 0,5 s ; sinon bouton « Calculer » (résultats en cache par signature) */
  const lastMs = () => AN_MS.get(AN.spec.type) || 0;
  const autoOK = () => AN.autoTypes && AN.autoTypes[AN.spec.type];
  const manual = () => !cachedAnalysis(AN.spec) && (heavySpec(AN.spec) || (lastMs() > 500 && !autoOK()));
  const drawRes = debounce(() => {
    if (!manual())
      return bigN() && !cachedAnalysis(AN.spec)
        ? busy(T(`Calcul : ${ANALYSES[AN.spec.type] || ""}`, `Computing: ${ANALYSES[AN.spec.type] || ""}`), () => compute())
        : compute();
    const why = heavySpec(AN.spec)
      ? T(
          "Analyse longue sur ce volume de données (imputation, modèles mixtes, forêts, boosting, clusters, bootstrap : de quelques secondes à une minute).",
          "Long analysis on this data size."
        )
      : T(
          `Le dernier calcul de ce type a pris ${fmtN(lastMs() / 1000, 1)} s : il n'est plus relancé à chaque modification.`,
          `The last computation of this type took ${fmtN(lastMs() / 1000, 1)} s: it is no longer re-run on every change.`
        );
    $("#an-out").innerHTML =
      `<div class="paper"><p>${why} ${T("Réglez le formulaire, puis lancez le calcul.", "Set the form, then run.")}</p><button class="btn pri" id="an-run">${T("Calculer", "Compute")}</button>${heavySpec(AN.spec) ? "" : ` <label class="chk"><input type="checkbox" id="an-auto"> ${T("Recalculer automatiquement à chaque modification", "Recompute automatically on every change")}</label>`}</div>`;
    const au = $("#an-auto");
    if (au)
      au.onchange = () => {
        AN.autoTypes = { ...(AN.autoTypes || {}), [AN.spec.type]: au.checked };
        if (au.checked) drawRes();
      };
    $("#an-run").onclick = async () => {
      const sp0 = JSON.stringify(AN.spec);
      $("#an-out").innerHTML =
        `<p class="muted" role="status">${T("Calcul en cours : l'avancement s'affiche en haut de la page ; vous pouvez continuer à travailler ailleurs dans l'application.", "Computing: progress is shown at the top of the page.")}</p>`;
      const R = await runAnalysisAsync(AN.spec);
      if (CUR !== "tables" || !$("#an-out")) return;
      if (!R) {
        toast(T("Calcul annulé.", "Computation cancelled."), "warn");
        drawRes();
        return;
      }
      if (JSON.stringify(AN.spec) !== sp0) {
        drawRes();
        return;
      }
      compute(R);
    };
  }, 120);
  drawRes();
  $("#an-add").onclick = () => {
    const it = JSON.parse(JSON.stringify(AN.spec));
    it.id = uid("t");
    it.kind = "table";
    it.created = nowISO();
    P.items.push(it);
    toast(T("Ajouté aux résultats exploratoires.", "Added to exploratory results."), "ok");
    setBadge();
  };
  $("#an-docx").onclick = async () => {
    const R = await runAnalysisAsync(AN.spec);
    if (!R) return;
    download(slug(R.title) + ".docx", await docxBlob(docxTable(R), R.cols.length > 5));
  };
  $("#an-xlsx").onclick = async () => {
    const R = await runAnalysisAsync(AN.spec);
    if (!R) return;
    download(slug(R.title) + ".xlsx", resXLSX(R));
  };
  $("#an-png").onclick = async () => {
    const R = await runAnalysisAsync(AN.spec);
    if (R) downloadTableImage(R, "png", slug(R.title));
  };
  $("#an-svg").onclick = async () => {
    const R = await runAnalysisAsync(AN.spec);
    if (R) downloadTableImage(R, "svg", slug(R.title));
  };
  $("#an-copy").onclick = async () => {
    const R = await runAnalysisAsync(AN.spec);
    if (R) copyText(resTSV(R));
  };
  $("#an-sens").onclick = () => sensDialog(AN.spec);
  $("#an-r").onclick = () => showCode(AN.spec, "R");
  $("#an-py").onclick = () => showCode(AN.spec, "py");
}

/* ---------- Formulaire d'options générique (tableaux et figures) ---------- */
function varPicker(data, selected, multi, filter, id) {
  const vs = data.vars.filter(v => !filter || filter(vNature(data, v.id), vNatureFine(data, v.id)));
  /* variables de nature « texte » contenant en fait des nombres : signalées au lieu d'être exclues en silence */
  const txtNum = filter
    ? data.vars.filter(
        v =>
          !vs.includes(v) &&
          vNature(data, v.id) === "texte" &&
          (() => {
            const x = data.rows
              .slice(0, 300)
              .map(r => r[v.id])
              .filter(y => !isMissing(y));
            return x.length > 0 && x.every(y => isFinite(num(y)));
          })()
      )
    : [];
  const txtNote = txtNum.length
    ? `<p class="muted small vp-note">${T(
        `${txtNum.length} variable(s) ignorée(s) (nature texte, valeurs numériques) : ${txtNum
          .slice(0, 4)
          .map(v => esc(v.id))
          .join(", ")}${txtNum.length > 4 ? "…" : ""} — changez leur nature au Dictionnaire (« continue ») pour les analyser.`,
        `${txtNum.length} variable(s) ignored (text nature with numeric values).`
      )}</p>`
    : "";
  if (!multi)
    return `<select id="${id}"><option value="">—</option>${vs.map(v => `<option value="${esc(v.id)}" ${selected === v.id ? "selected" : ""}>${esc(v.id)} — ${esc(vLabel(data, v.id)).slice(0, 50)}</option>`).join("")}</select>${txtNote}`;
  return `<div class="vp" id="${id}"><input type="search" class="vp-q" placeholder="${T("filtrer", "filter")}"><div class="vp-l">${vs.map(v => `<label class="vp-i" data-s="${esc(norm(v.id + " " + vLabel(data, v.id)))}"><input type="checkbox" value="${esc(v.id)}" ${selected.includes(v.id) ? "checked" : ""}><button type="button" class="nb-e" data-nt="${esc(v.table)}" data-nc="${esc(v.col)}" aria-label="${esc(T(`Type de mesure de ${v.id} : ${MESURES[vNatureFine(data, v.id)] || ""}. Modifier`, `Type of ${v.id}: change`))}" title="${T("Changer le type de mesure (repris dans le Dictionnaire)", "Change the type (also in the Dictionary)")}">${badge(vNatureFine(data, v.id))}</button> <span>${esc(v.id)}</span></label>`).join("")}</div>
    <div class="vp-a"><button class="btn xs" data-a="all">${T("tout", "all")}</button><button class="btn xs" data-a="none">${T("aucun", "none")}</button><span class="muted vp-n">${selected.filter(x => vs.some(v => v.id === x)).length} ${T("sélectionnée(s)", "selected")}</span></div></div>${txtNote}`;
}
/** Changer le type de mesure d'une variable depuis Tableaux ou Figures : même effet que dans le Dictionnaire (journal, statut Vérifiée). */
async function natureEdit(table, col, where) {
  const d = dico(table, col);
  if (!d) return false;
  const cur = d.Nature;
  const v = await modal(
    T(`Type de mesure de « ${col} »`, `Type of "${col}"`),
    `<fieldset class="nat-r"><legend class="small">${esc(label(table, col))}</legend>${Object.entries(MESURES)
      .map(
        ([k, l]) =>
          `<label class="chk"><input type="radio" name="nat-r" value="${k}" ${k === cur ? "checked" : ""}> ${badge(k)} ${esc(l)}</label>`
      )
      .join(
        ""
      )}</fieldset><p class="muted small">${T("Le changement est repris dans le Dictionnaire et journalisé ; les tests proposés en dépendent.", "The change goes to the Dictionary and is logged.")}</p>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Appliquer", "Apply"),
        primary: true,
        value: ov => {
          const r = $("input[name=nat-r]:checked", ov);
          return r ? r.value : null;
        }
      }
    ]
  );
  if (!v || v === cur) return false;
  d.Nature = v;
  dicoNatureSet(d, cur, where);
  if (typeof sessTouch === "function") sessTouch();
  toast(T(`« ${col} » : ${MESURES[v]}.`, `"${col}": ${MESURES[v]}.`), "ok");
  return true;
}
function bindPicker(el, onChange) {
  if (!el) return;
  const q = $(".vp-q", el);
  q.oninput = () => {
    const s = norm(q.value);
    $$(".vp-i", el).forEach(i => (i.style.display = !s || i.dataset.s.includes(s) ? "" : "none"));
  };
  const cnt = () => {
    const n = $(".vp-n", el);
    if (n) n.textContent = `${$$("input[type=checkbox]:checked", el).length} ${T("sélectionnée(s)", "selected")}`;
  };
  $$("input[type=checkbox]", el).forEach(
    cb =>
      (cb.onchange = () => {
        cnt();
        onChange($$("input[type=checkbox]:checked", el).map(x => x.value));
      })
  );
  $$(".nb-e", el).forEach(
    b =>
      (b.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        if (await natureEdit(b.dataset.nt, b.dataset.nc, T("Tableaux", "Tables"))) renderCurrent();
      })
  );
  $$("[data-a]", el).forEach(
    b =>
      (b.onclick = () => {
        $$(".vp-i", el).forEach(i => {
          if (i.style.display !== "none") $("input", i).checked = b.dataset.a === "all";
        });
        cnt();
        onChange($$("input[type=checkbox]:checked", el).map(x => x.value));
      })
  );
}
const CATN = n => ["binaire", "nominale", "ordinale"].includes(n);
const CONTN = n => n === "continue";
/** Tableau descriptif : choix des groupes (modalités) présentés et comparés ; tous par défaut. */
function descLevelsHTML(data, spec, o) {
  let lv = [];
  try {
    lv = (groupsOf(data, data.rows, spec.group) || { lv: [] }).lv;
  } catch (e) {
    lv = [];
  }
  if (lv.length < 2) return "";
  const sel = Array.isArray(o.levels) && o.levels.length ? o.levels : lv;
  return `<fieldset class="ms"><legend>${T("Groupes présentés et comparés (colonnes)", "Groups shown and compared")}</legend>${lv.map(l => `<label class="chk"><input type="checkbox" data-dlv value="${esc(l)}" ${sel.includes(l) ? "checked" : ""}> ${esc(l)}</label>`).join("")}<p class="muted small">${T("Décochez des groupes pour ne comparer que ceux qui vous intéressent ; la colonne « cohorte globale » garde toute la population. Un sous-groupe d'intérêt se définit aussi par « Sous-population ».", "Uncheck groups to compare only some of them.")}</p></fieldset>`;
}
function specForm(host, spec, onChange) {
  const data = getData(spec.level || P.cible);
  const t = spec.type;
  const o = (spec.opts = spec.opts || {});
  const varsCfg = {
    desc: [true, null, T("Variables", "Variables")],
    compare: [true, CONTN, T("Variables continues", "Continuous variables")],
    contingency: [false, CATN, T("Variable en ligne", "Row variable")],
    props: [true, CATN, T("Variables qualitatives", "Categorical variables")],
    freq: [
      false,
      (n, f) => CATN(n) || f === "multiple",
      T("Variable (catégorielle ou réponses multiples)", "Variable (categorical or multiple responses)")
    ],
    sir: [true, CATN, T("Colonnes S/I/R", "S/I/R columns")],
    missing: [true, null, T("Variables (vide = toutes)", "Variables (empty = all)")],
    corr: [true, CONTN, T("Variables continues", "Continuous variables")],
    logit: [true, n => n !== "id" && n !== "texte" && n !== "date", T("Facteurs", "Predictors")],
    concord: [false, null, T("Variable A", "Variable A")],
    surv: [
      true,
      n => n !== "id" && n !== "texte" && n !== "date",
      T("Facteurs du modèle de Cox (facultatif)", "Cox model covariates (optional)")
    ],
    crisk: [
      true,
      n => n !== "id" && n !== "texte" && n !== "date",
      T("Facteurs des modèles de Fine-Gray et de Cox (facultatif)", "Model covariates (optional)")
    ],
    roc: [true, n => CONTN(n) || n === "ordinale", T("Marqueur(s) ou score(s) numériques", "Numeric marker(s) or score(s)")],
    reg: [true, n => n !== "id" && n !== "texte" && n !== "date", T("Facteurs", "Predictors")],
    mixed: [
      true,
      n => n !== "id" && n !== "texte" && n !== "date",
      T("Facteurs d'ajustement (facultatif)", "Adjustment covariates (optional)")
    ],
    select: [true, ANYN, T("Variables candidates", "Candidate variables")],
    predict: [true, ANYN, T("Prédicteurs", "Predictors")],
    cluster: [true, n => CONTN(n) || CATN(n), T("Variables de classification", "Clustering variables")],
    impute: [true, ANYN, T("Variables du modèle d'imputation (à imputer et prédicteurs possibles)", "Imputation model variables")],
    subgroup: [true, n => CONTN(n) || CATN(n), T("Variables définissant les sous-groupes", "Subgroup-defining variables")],
    winratio: null,
    ps: [true, n => n !== "id" && n !== "texte" && n !== "date", T("Facteurs de confusion (modèle du score)", "Confounders (score model)")],
    daily: [
      true,
      n => CONTN(n) || n === "ordinale",
      T("Colonnes jour par jour (X_J1, X_J2… ; toutes les familles cochées)", "Day columns (X_J1, X_J2…)")
    ],
    long: [
      true,
      n => CONTN(n) || n === "binaire",
      (o.format || (spec.time ? "long" : "wide")) === "wide"
        ? T("Mesures répétées : une colonne par temps (ordre de la table)", "Repeated measures: one column per time point")
        : T("Mesure(s) (une ligne par sujet et par temps)", "Outcome(s)")
    ]
  }[t];
  const grpLab = {
    crisk: T("Grouper par (facultatif ; premier facteur des modèles)", "Group by (optional)"),
    daily: T("Groupes comparés (deux modalités)", "Compared groups (two levels)"),
    desc: T("Grouper par (facultatif)", "Group by (optional)"),
    compare: T("Variable de groupe", "Grouping variable"),
    contingency: T("Variable en colonne", "Column variable"),
    props: T("Grouper par (facultatif)", "Group by"),
    freq: T("Emboîter dans (facultatif)", "Nest within"),
    sir: T("Grouper par", "Group by"),
    missing: T("Grouper par (facultatif)", "Group by"),
    logit: T("Issue binaire", "Binary outcome"),
    concord: T("Variable B", "Variable B"),
    long: T("Groupe (facultatif, constant par sujet)", "Group (optional)"),
    surv: T("Comparer les groupes (facultatif)", "Compare groups (optional)"),
    roc: T("Référence : malade oui / non", "Reference standard (diseased yes / no)"),
    ps: T("Exposition ou traitement (binaire)", "Exposure or treatment (binary)"),
    mixed: T("Groupe comparé (facultatif, constant par sujet)", "Compared group (optional)"),
    subgroup: T("Traitement ou exposition (binaire)", "Treatment or exposure (binary)"),
    winratio: T("Groupe comparé (traitement, binaire)", "Compared group (treatment, binary)")
  }[t];
  if (t === "power") {
    powerForm(host, spec, onChange);
    return;
  }
  if (t === "manual") {
    host.innerHTML = `<label>${T("Titre", "Title")}<input id="sf-title" value="${esc(spec.title)}"></label><label>${T("Collez un tableau (Excel, Word : tabulations)", "Paste a table (tab-separated)")}<textarea id="sf-text" rows="10">${esc(spec.text || "")}</textarea></label><label>${T("Notes", "Notes")}<textarea id="sf-notes" rows="2">${esc(spec.notes || "")}</textarea></label>`;
    ["title", "text", "notes"].forEach(
      k =>
        ($("#sf-" + k).oninput = e => {
          spec[k] = e.target.value;
          onChange();
        })
    );
    return;
  }
  host.innerHTML = `<label>${T("Titre", "Title")}<input id="sf-title" value="${esc(spec.title)}"></label>
    <label>${T("Niveau d'analyse (table)", "Analysis level (table)")}<select id="sf-level">${levelsList()
      .map(l => `<option value="${esc(l)}" ${l === spec.level ? "selected" : ""}>${esc(l)}</option>`)
      .join("")}</select></label>
    ${
      t === "long"
        ? `<label>${T("Format des données", "Data layout")}<select id="sf-fmt"><option value="wide" ${(o.format || (spec.time ? "long" : "wide")) === "wide" ? "selected" : ""}>${T("large : une colonne par temps (J0, J7…)", "wide: one column per time")}</option><option value="long" ${(o.format || (spec.time ? "long" : "wide")) === "long" ? "selected" : ""}>${T("long : une ligne par mesure (sujet, temps, valeur)", "long: one row per measure")}</option></select></label>
      ${(o.format || (spec.time ? "long" : "wide")) === "long" ? `<label>${T("Variable temps (visite, jour…)", "Time variable")}</label>${varPicker(data, spec.time || "", false, n => n !== "texte", "sf-time")}<p class="muted small">${T("Sujet : colonne clé du projet", "Subject: project key")} (${esc(P.cle)}).</p>` : ""}`
        : ""
    }
    ${t === "surv" || t === "crisk" ? survForm(data, spec, o, "sf") : ""}${t === "reg" ? regForm(data, spec, o) : ""}${t === "mixed" ? `<label>${T("Issue (mesure répétée : numérique, binaire ou comptage)", "Outcome (repeated: numeric, binary or count)")}</label>${varPicker(data, spec.outcome || "", false, n => CONTN(n) || n === "binaire", "sf-out")}<label>${T("Temps (numérique : jour, semaine, mois…)", "Time (numeric)")}</label>${varPicker(data, spec.time || "", false, n => CONTN(n) || n === "ordinale", "sf-time")}<p class="muted small">${T("Une ligne par sujet et par mesure (table de détail, ou table créée par « Restructurer » dans l'Explorateur) ; sujet : ", "One row per subject and measure; subject: ")}${esc(P.cle)}.</p>` : ""}${t === "ps" ? `<label>${T("Issue à comparer (facultatif)", "Outcome to compare (optional)")}</label>${varPicker(data, spec.outcome || "", false, n => CATN(n) || CONTN(n), "sf-out")}` : ""}
    ${advFormHTML(data, spec, o)}
    ${varsCfg ? `<label>${varsCfg[2]}</label>${varPicker(data, varsCfg[0] ? spec.vars : spec.vars[0], varsCfg[0], varsCfg[1], "sf-vars")}` : ""}
    ${grpLab ? `<label>${grpLab}</label>${varPicker(data, spec.group, false, t === "concord" ? null : n => CATN(n), "sf-group")}` : ""}
    ${subpopBarHTML(data, spec, "sf")}
    ${t === "desc" && spec.group ? descLevelsHTML(data, spec, o) : ""}
    <div class="opts">${optFields(t, o, data, spec)}${typeof locoField === "function" ? locoField(t, o, data) : ""}</div>`;
  $("#sf-title").oninput = e => {
    spec.title = e.target.value;
    onChange();
  };
  $("#sf-level").onchange = e => {
    spec.level = e.target.value;
    spec.vars = [];
    spec.group = "";
    spec.filters = [];
    specForm(host, spec, onChange);
    onChange();
  };
  if (varsCfg && varsCfg[0])
    bindPicker($("#sf-vars"), v => {
      spec.vars = v;
      onChange();
    });
  else if (varsCfg)
    $("#sf-vars").onchange = e => {
      spec.vars = e.target.value ? [e.target.value] : [];
      if (t === "contingency") {
        delete o.rlev;
        specForm(host, spec, onChange);
      }
      onChange();
    };
  if (["select", "predict", "cluster", "impute", "subgroup", "winratio"].includes(t)) {
    bindAdvForm(host, data, spec, o, () => specForm(host, spec, onChange), onChange);
    bindAdvOpts(host, spec, o, () => specForm(host, spec, onChange), onChange);
  }
  if (grpLab)
    $("#sf-group").onchange = e => {
      spec.group = e.target.value;
      if (t === "desc") {
        o.levels = [];
        specForm(host, spec, onChange);
      }
      if (t === "ps" || t === "contingency") {
        delete o.event;
        delete o.clev;
        specForm(host, spec, onChange);
      }
      onChange();
    };
  if (t === "long") {
    $("#sf-fmt").onchange = e => {
      o.format = e.target.value;
      spec.vars = [];
      if (o.format === "wide") spec.time = "";
      specForm(host, spec, onChange);
      onChange();
    };
    const tm = $("#sf-time");
    if (tm)
      tm.onchange = e => {
        spec.time = e.target.value;
        onChange();
      };
  }
  if (t === "ps")
    $("#sf-out", host).onchange = e => {
      spec.outcome = e.target.value;
      delete o.otreat;
      delete o.oevent;
      specForm(host, spec, onChange);
      onChange();
    };
  if (t === "mixed") {
    $("#sf-out", host).onchange = e => {
      spec.outcome = e.target.value;
      onChange();
    };
    $("#sf-time", host).onchange = e => {
      spec.time = e.target.value;
      onChange();
    };
  }
  if (t === "reg") {
    $("#sf-fam", host).onchange = e => {
      o.family = e.target.value;
      specForm(host, spec, onChange);
      onChange();
    };
    $("#sf-out", host).onchange = e => {
      spec.outcome = e.target.value;
      onChange();
    };
    const of = $("#sf-off", host);
    if (of)
      of.onchange = e => {
        o.offset = e.target.value;
        onChange();
      };
  }
  if (t === "surv" || t === "crisk")
    bindSurvForm(
      host,
      spec,
      o,
      "sf",
      () => {
        specForm(host, spec, onChange);
        onChange();
      },
      onChange
    );
  kbDecorate(host, spec);
  $$("[data-dlv]", host).forEach(
    c =>
      (c.onchange = () => {
        const all = $$("[data-dlv]", host);
        const on = all.filter(x => x.checked).map(x => x.value);
        o.levels = on.length === all.length ? [] : on;
        onChange();
      })
  );
  $("#sf-filt").onclick = async () => {
    const f = await filterDialog(data, spec.filters);
    if (f) {
      spec.filters = f;
      specForm(host, spec, onChange);
      onChange();
    }
  };
  subpopBind(host, data, spec, "sf", () => {
    specForm(host, spec, onChange);
    onChange();
  });
  $$("[data-hyp-reset]", host).forEach(
    b =>
      (b.onclick = () => {
        ["ntrees", "mtry", "minLeaf", "maxDepth", "eta", "depth", "mcw", "lambda", "gamma", "subsample", "colsample", "seed", "es"].forEach(
          k => delete o[k]
        );
        specForm(host, spec, onChange);
        onChange();
      })
  );
  $$(".opts [data-o]", host).forEach(
    inp =>
      (inp.onchange = () => {
        const k = inp.dataset.o;
        o[k] = inp.type === "checkbox" ? inp.checked : inp.type === "number" ? num(inp.value) : inp.value;
        if (
          (t === "ps" && (k === "method" || k === "otreat" || k === "trmode" || k === "outcomes2")) ||
          ((t === "reg" || t === "logit") && ["se", "wvar", "fe"].includes(k)) ||
          k === "mi" ||
          (t === "mixed" && k === "model") ||
          (t === "select" && (k === "method" || k === "crit")) ||
          (t === "predict" && k === "model") ||
          (t === "crisk" && ["se", "event", "cens", "show"].includes(k))
        )
          specForm(host, spec, onChange);
        onChange();
      })
  );
}
/** Score de propension : champs de l'issue selon sa nature (binaire : modalité ; ordinale ou multi-modalités : traitement explicite). */
function psOutcomeFields(o, data, spec, sel) {
  if (!data || !spec || !spec.outcome) return "";
  let nat = "",
    lv = [];
  try {
    nat = vNature(data, spec.outcome);
    lv = nat === "continue" ? [] : levelsOfVar(data, spec.outcome);
  } catch (e) {
    return "";
  }
  if (nat === "continue") return "";
  if (lv.length <= 2) return levelSel("oevent", T("Modalité « évènement » de l'issue", "Outcome event level"), data, spec.outcome, o);
  const numeric = lv.every(l => isFinite(num(l)));
  const ordi = nat === "ordinale" || (numeric && nat !== "nominale");
  const opts = [
    ["", T("— à choisir —", "— choose —")],
    ...(ordi ? [["ord", T("modèle ordinal à odds proportionnels (recommandé)", "proportional-odds ordinal model (recommended)")]] : []),
    ...(numeric ? [["cont", T("score numérique (différence de moyennes)", "numeric score (mean difference)")]] : []),
    ["dich", T("dichotomiser au seuil choisi", "dichotomise at a chosen cut-off")]
  ];
  return (
    sel(
      "otreat",
      T(
        `Traitement de l'issue (${lv.length} modalités : ${lv.slice(0, 8).join(", ")}${lv.length > 8 ? "…" : ""})`,
        `Outcome handling (${lv.length} levels)`
      ),
      opts,
      ""
    ) +
    (o.otreat === "dich"
      ? `<label>${T("Modalités comptées comme évènement (ex. 1 ; 1;2 ; ≥ 3)", "Levels counted as the event (e.g. 1; 1;2; >= 3)")}<input data-o="oevent" value="${esc(o.oevent || "")}" style="width:110px"></label>`
      : "")
  );
}
/** Préréglage (tableau ou figure proposé) : ses conditions s'ajoutent à la sous-population en cours (ET) au lieu de la remplacer. */
function presetWithFilters(cur, preset) {
  const sp = JSON.parse(JSON.stringify(preset));
  const prev = (cur && cur.filters) || [];
  if (!prev.length) return sp;
  const lv = x => x.level || P.cible;
  if (lv(cur) === lv(sp)) {
    const seen = new Set((sp.filters || []).map(f => JSON.stringify(f)));
    sp.filters = [...(sp.filters || []), ...prev.filter(f => !seen.has(JSON.stringify(f)))];
  } else
    toast(
      T(
        `Ce préréglage porte sur la table « ${lv(sp)} » : la sous-population en cours (${filterText(getData(lv(cur)), prev)}) n'a pas pu lui être ajoutée.`,
        "This preset uses another table: the current subset could not be added."
      ),
      "warn",
      8000
    );
  return sp;
}
/** Pondération, effets fixes de strate, erreurs-types robustes ou groupées (régressions linéaire, logistique, Poisson). */
function wFields(o, data) {
  if (!data) return "";
  const vs = data.vars;
  const num0 = vs.filter(v => vNature(data, v.id) === "continue"),
    cat = vs.filter(v => CATN(vNature(data, v.id)) || vNature(data, v.id) === "id");
  const sl = (k, lab, L) =>
    `<label>${lab}<select data-o="${k}"><option value="">${T("aucune", "none")}</option>${L.map(v => `<option value="${esc(v.id)}" ${o[k] === v.id ? "selected" : ""}>${esc(v.id)}</option>`).join("")}</select></label>`;
  return `<fieldset class="ms"><legend>${T("Pondération, strates et erreurs-types", "Weights, strata and standard errors")}</legend>${sl("wvar", T("Poids (ex. poids du score de propension)", "Weights (e.g. propensity weights)"), num0)}${sl("fe", T("Effets fixes de strate (ex. centre)", "Stratum fixed effects (e.g. centre)"), cat)}
    <label>${T("Erreurs-types", "Standard errors")}<select data-o="se">${Object.entries(SE_TXT())
      .map(([k, l]) => `<option value="${k}" ${(o.se || "model") === k ? "selected" : ""}>${esc(l)}</option>`)
      .join("")}</select></label>${o.se === "cluster" ? sl("clvar", T("Variable de grappe", "Cluster variable"), cat) : ""}
    <p class="muted small">${T("Si l'une de ces options est choisie, le tableau présente le modèle pondéré (tous les facteurs ensemble).", "When set, the table shows the weighted model.")}</p></fieldset>`;
}
const PADJ_OPTS = [
  ["none", T("aucune", "none")],
  ["holm", "Holm"],
  ["BH", T("Benjamini-Hochberg (taux de fausses découvertes)", "Benjamini–Hochberg (FDR)")],
  ["bonferroni", "Bonferroni"]
];
/** Liste déroulante des modalités d'une variable (vide = automatique, seulement si la modalité positive est évidente). */
function levelSel(k, lab, data, id, o, hint) {
  let lv = [];
  try {
    lv = id ? levelsOfVar(data, id) : [];
  } catch (e) {
    lv = [];
  }
  const auto = stdPosLevel(lv);
  if (!lv.length || lv.length > 30)
    return `<label>${lab}<input data-o="${k}" value="${esc(o[k] || "")}" placeholder="${auto ? T("auto", "auto") + " (" + esc(auto) + ")" : ""}"></label>`;
  return `<label>${lab}<select data-o="${k}"><option value="">${auto ? T("automatique", "automatic") + " (" + esc(auto) + ")" : T("— à choisir —", "— choose —")}</option>${lv.map(l => `<option value="${esc(l)}" ${String(o[k] ?? "") === String(l) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>${hint ? `<span class="muted small">${hint}</span>` : ""}</label>`;
}
function optFields(t, o, data, spec) {
  const miFields = () =>
    `<label class="chk"><input type="checkbox" data-o="mi" ${o.mi ? "checked" : ""}> ${T("Modèle ajusté avec imputation multiple des facteurs manquants", "Adjusted model with multiple imputation of missing predictors")}</label>${o.mi ? `<label>${T("Nombre d'imputations", "Number of imputations")}<input type="number" data-o="mim" value="${o.mim ?? 20}" style="width:80px"></label>` : ""}`;
  const cb = (k, l, def = true) =>
    `<label class="chk"><input type="checkbox" data-o="${k}" ${(o[k] ?? def) ? "checked" : ""}> ${l}</label>`;
  const nb = (k, l, def) => `<label>${l}<input type="number" data-o="${k}" value="${o[k] ?? def}" style="width:80px"></label>`;
  const sel = (k, l, opts, def) =>
    `<label>${l}<select data-o="${k}">${opts.map(([v, lab]) => `<option value="${v}" ${(o[k] ?? def) === v ? "selected" : ""}>${lab}</option>`).join("")}</select></label>`;
  switch (t) {
    case "desc":
      return (
        (data
          ? `<label>${T("Pondérer par (ex. poids du score de propension)", "Weight by (e.g. propensity weights)")}<select data-o="wvar"><option value="">${T("aucune pondération", "no weighting")}</option>${data.vars
              .filter(v => vNature(data, v.id) === "continue")
              .map(v => `<option value="${esc(v.id)}" ${o.wvar === v.id ? "selected" : ""}>${esc(v.id)}</option>`)
              .join("")}</select></label>`
          : "") +
        sel("padj", T("Correction des p pour comparaisons multiples", "P adjustment for multiple comparisons"), PADJ_OPTS, "none") +
        sel(
          "ordTest",
          T("Variables ordinales (3 modalités ou plus)", "Ordinal variables (3+ levels)"),
          [
            ["mwu", T("Mann-Whitney / Kruskal-Wallis sur les rangs (ordre pris en compte)", "Mann–Whitney / Kruskal–Wallis on ranks")],
            ["trend", T("tendance de Cochran-Armitage (2 groupes)", "Cochran–Armitage trend (2 groups)")],
            ["chi2", T("χ² ou Fisher (ordre ignoré)", "χ² or Fisher (order ignored)")]
          ],
          "chi2"
        ) +
        cb("overall", T("Colonne « cohorte globale »", "Overall column")) +
        cb("showP", T("Tests et valeurs de p (si groupe)", "Tests and P values")) +
        cb(
          "effect",
          T("Taille d'effet (d de Cohen, r bisérial de rang, η², ε², V de Cramér)", "Effect size (d, rank-biserial r, η², ε², Cramér's V)"),
          false
        ) +
        cb("smd", T("Différence moyenne standardisée (2 groupes)", "SMD (2 groups)"), false) +
        cb("missing", T("Lignes de données manquantes", "Missing rows")) +
        sel(
          "cont",
          T("Variables continues", "Continuous"),
          [
            ["auto", T("selon la normalité (protocole)", "by normality")],
            ["mean", T("moyenne ± ET", "mean ± SD")],
            ["median", T("médiane [IQR]", "median [IQR]")]
          ],
          "auto"
        ) +
        nb("dec", T("Décimales", "Decimals"), SET.dec)
      );
    case "compare":
      return (
        sel(
          "test",
          T("Test", "Test"),
          [
            ["auto", T("automatique", "automatic")],
            ["student", "Student"],
            ["welch", "Welch"],
            ["mwu", "Mann-Whitney"],
            ["anova", "ANOVA"],
            ["welch_anova", T("ANOVA de Welch", "Welch ANOVA")],
            ["kruskal", "Kruskal-Wallis"]
          ],
          "auto"
        ) +
        sel(
          "posthoc",
          T("Comparaisons deux à deux (3 groupes ou plus)", "Pairwise comparisons (3+ groups)"),
          [
            ["sig", T("si le test global est significatif", "if the global test is significant")],
            ["always", T("toujours", "always")],
            ["none", T("aucune", "none")]
          ],
          "sig"
        ) +
        sel(
          "phadj",
          T("Ajustement du test de Dunn", "Dunn adjustment"),
          PADJ_OPTS.filter(x => x[0] !== "none"),
          "holm"
        ) +
        sel("padj", T("Correction des p entre variables", "P adjustment across variables"), PADJ_OPTS, "none") +
        nb("dec", T("Décimales", "Decimals"), 2)
      );
    case "contingency":
      return (
        sel(
          "pct",
          T("Pourcentages", "Percentages"),
          [
            ["col", T("en colonne", "column")],
            ["row", T("en ligne", "row")]
          ],
          "col"
        ) +
        (data && spec
          ? levelSel(
              "rlev",
              T("Modalité d'intérêt de la variable en ligne (rapport de cotes)", "Row level of interest (odds ratio)"),
              data,
              spec.vars[0],
              o
            ) +
            levelSel(
              "clev",
              T("Groupe comparé (colonne) ; l'autre groupe sert de référence", "Compared column group (the other is the reference)"),
              data,
              spec.group,
              o
            )
          : "")
      );
    case "freq":
      return nb("top", T("Afficher les N premières modalités (0 = toutes)", "Top N levels (0 = all)"), 0);
    case "sir":
      return cb("hideEmpty", T("Masquer les molécules non testées", "Hide untested agents"));
    case "corr":
      return sel(
        "method",
        T("Méthode", "Method"),
        [
          ["spearman", "Spearman"],
          ["pearson", "Pearson"]
        ],
        "spearman"
      );
    case "logit":
      return (
        `<label>${T("Modalité « évènement »", "Event level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` +
        (wModelOn(o) ? "" : miFields()) +
        wFields(o, data) +
        miField(o)
      );
    case "concord":
      return `<label>${T("Tolérance (même unité)", "Tolerance (same unit)")}<input data-o="tol" value="${esc(o.tol ?? "")}" style="width:80px"></label>`;
    case "long":
      return (
        sel(
          "method",
          T("Méthode", "Method"),
          [
            ["auto", T("automatique (selon le plan et la normalité)", "automatic")],
            ["paired_t", T("t apparié (2 temps)", "paired t (2 times)")],
            ["wilcoxon", T("Wilcoxon apparié (2 temps)", "Wilcoxon (2 times)")],
            ["rm_anova", T("ANOVA à mesures répétées", "RM ANOVA")],
            ["friedman", "Friedman"],
            ["lmm", T("modèle mixte, temps en facteur", "mixed model, time as factor")],
            ["lmm_slope", T("modèle mixte, temps continu (pente)", "mixed model, linear time")]
          ],
          "auto"
        ) +
        sel(
          "cont",
          T("Présentation (continues)", "Presentation"),
          [
            ["auto", T("selon la normalité", "by normality")],
            ["mean", T("moyenne ± ET", "mean ± SD")],
            ["median", T("médiane [IQR]", "median [IQR]")]
          ],
          "auto"
        ) +
        ((o.format || "wide") === "wide"
          ? `<label>${T("Nom de la mesure", "Measure name")}<input data-o="label" value="${esc(o.label || "")}" placeholder="${T("Mesure", "Measure")}"></label>`
          : "") +
        nb("dec", T("Décimales", "Decimals"), SET.dec)
      );
    case "reg":
      return (wModelOn(o) ? "" : miFields()) + wFields(o, data) + miField(o) + nb("dec", T("Décimales (β)", "Decimals (β)"), 2);
    case "mixed": {
      const md = o.model || "lmm_rs";
      return (
        sel("model", T("Modèle", "Model"), Object.entries(MXMOD), "lmm_rs") +
        (md !== "lmm_rs"
          ? sel(
              "family",
              T("Famille (lien)", "Family (link)"),
              md === "gee"
                ? [
                    ["auto", T("automatique (binaire → logistique, sinon gaussienne)", "automatic")],
                    ["gaussian", T("gaussienne (identité)", "gaussian (identity)")],
                    ["binomial", T("binomiale (logit)", "binomial (logit)")],
                    ["poisson", T("Poisson (log, comptages)", "Poisson (log, counts)")]
                  ]
                : [
                    ["auto", T("automatique (binaire → logistique, sinon Poisson)", "automatic")],
                    ["binomial", T("binomiale (logit)", "binomial (logit)")],
                    ["poisson", T("Poisson (log, comptages)", "Poisson (log, counts)")]
                  ],
              "auto"
            )
          : "") +
        (md === "gee"
          ? sel(
              "corstr",
              T("Corrélation de travail", "Working correlation"),
              [
                ["exchangeable", T("échangeable", "exchangeable")],
                ["independence", T("indépendante", "independence")]
              ],
              "exchangeable"
            )
          : "") +
        (md === "glmm" ? nb("nagq", T("Points de quadrature (adaptative)", "Quadrature points (adaptive)"), 15) : "") +
        `<label>${T("Modalité « évènement » (issue binaire)", "Event level (binary outcome)")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` +
        (md !== "lmm_rs"
          ? cb("tcat", T("Temps en facteur (un effet par temps) plutôt que linéaire", "Time as a factor rather than linear"), false)
          : "") +
        cb("inter", T("Interaction temps × groupe (si un groupe est choisi)", "Time × group interaction (if a group is chosen)"), true) +
        nb("dec", T("Décimales (β)", "Decimals (β)"), 2)
      );
    }
    case "ps":
      return (
        sel("method", T("Méthode", "Method"), Object.entries(PSMETH), "match") +
        (data && spec
          ? levelSel("event", T("Modalité « exposé » (les autres = référence)", "Exposed level (others = reference)"), data, spec.group, o)
          : `<label>${T("Modalité « exposé »", "Exposed level")}<input data-o="event" value="${esc(o.event || "")}"></label>`) +
        ((o.method || "match") === "match"
          ? `<label>${T("Caliper (× ET du logit du score)", "Caliper (× SD of logit)")}<input data-o="caliper" value="${esc(o.caliper ?? "0,2")}" style="width:80px"></label>` +
            sel(
              "ratio",
              T("Non-exposés par exposé", "Controls per exposed"),
              [
                ["1", "1:1"],
                ["2", "1:2"],
                ["3", "1:3"],
                ["4", "1:4"]
              ],
              "1"
            )
          : ["iptw", "att", "atc", "strat", "overlap"].includes(o.method)
            ? sel(
                "trmode",
                T("Troncature des poids", "Weight truncation"),
                [
                  ["", T("percentiles saisis (ci-dessous)", "percentiles below")],
                  ["none", T("aucune", "none")],
                  ["p1", T("percentiles 1–99", "1st–99th percentiles")],
                  ["p5", T("percentiles 5–95", "5th–95th percentiles")],
                  ["fixe", T("seuil fixe (plafond)", "fixed cap")]
                ],
                ""
              ) +
              (!o.trmode
                ? `<label>${T("Tronquer les poids aux percentiles (ex. 1 ; vide = non)", "Truncate weights at percentiles (e.g. 1)")}<input data-o="trunc" value="${esc(o.trunc ?? "")}" style="width:80px"></label>`
                : o.trmode === "fixe"
                  ? `<label>${T("Poids maximal", "Maximum weight")}<input data-o="trfix" value="${esc(o.trfix ?? "10")}" style="width:80px"></label>`
                  : "")
            : "") +
        sel(
          "psmiss",
          T("Facteurs manquants", "Missing covariates"),
          [
            ["complete", T("cas complets (n exclus affiché)", "complete cases")],
            ["indicator", T("méthode de l'indicateur", "missing-indicator method")]
          ],
          "complete"
        ) +
        (data
          ? `<label>${T("Variable exclue volontairement du score (ajustée ensuite)", "Variable deliberately excluded from the score")}<select data-o="psexcl"><option value="">${T("aucune", "none")}</option>${data.vars.map(v => `<option value="${esc(v.id)}" ${o.psexcl === v.id ? "selected" : ""}>${esc(v.id)}</option>`).join("")}</select></label>`
          : "") +
        (o.method === "strat"
          ? sel(
              "nstrat",
              T("Nombre de strates", "Number of strata"),
              [
                ["3", "3"],
                ["4", "4"],
                ["5", "5"],
                ["10", "10"]
              ],
              "5"
            )
          : "") +
        `<label class="chk"><input type="checkbox" data-o="quad" ${o.quad ? "checked" : ""}> ${T("Termes quadratiques des variables continues dans le modèle du score", "Quadratic terms for continuous variables")}</label>` +
        psOutcomeFields(o, data, spec, sel) +
        `<label>${T("Autres critères analysés avec le même score (noms séparés par ;)", "Other endpoints with the same score (;-separated)")}<input data-o="outcomes2" value="${esc(o.outcomes2 || "")}" placeholder="${T("ex. complication_severe ; duree_sejour", "e.g. complication; los")}"></label>` +
        (o.outcomes2
          ? sel(
              "madj",
              T("Correction pour la multiplicité", "Multiplicity correction"),
              [
                ["holm", "Holm"],
                ["BH", T("Benjamini-Hochberg", "Benjamini–Hochberg")],
                ["none", T("aucune (à justifier)", "none")]
              ],
              "holm"
            )
          : "") +
        miField(o) +
        nb("dec", T("Décimales", "Decimals"), 2)
      );
    case "roc":
      return (
        `<label>${T("Modalité « malade »", "Diseased level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` +
        sel(
          "dir",
          T("Sens", "Direction"),
          [
            ["auto", T("automatique (selon les médianes)", "automatic (by medians)")],
            ["higher", T("valeurs élevées = positif", "high values = positive")],
            ["lower", T("valeurs basses = positif", "low values = positive")]
          ],
          "auto"
        ) +
        `<label>${T("Seuil imposé (un seul marqueur ; vide = Youden)", "Fixed cut-off (single marker; empty = Youden)")}<input data-o="cut" value="${esc(o.cut ?? "")}" style="width:90px"></label>` +
        nb("dec", T("Décimales du seuil", "Cut-off decimals"), 2)
      );
    case "crisk":
      return criskFields(o, data, spec, sel, nb);
    case "surv":
      return (
        sel(
          "show",
          T("Présentation", "Presentation"),
          [
            ["auto", T("automatique (Cox si des facteurs sont cochés)", "automatic")],
            ["km", T("survie par groupe (Kaplan-Meier, log-rank)", "survival by group (KM, log-rank)")],
            ["cox", T("modèle de Cox (HR bruts et ajustés)", "Cox model (crude and adjusted HR)")]
          ],
          "auto"
        ) +
        `<label>${T("Modalité « évènement »", "Event level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` +
        `<label>${T("Survie à (temps séparés par ;)", "Survival at (times, ;-separated)")}<input data-o="times" value="${esc(o.times ?? "")}" placeholder="28 ; 90"></label>` +
        `<label>${T("Horizon : tronquer le suivi à", "Truncate follow-up at")}<input type="number" data-o="horizon" value="${o.horizon ?? ""}" style="width:80px"></label>` +
        miFields() +
        nb("dec", T("Décimales", "Decimals"), 2)
      );
    default:
      return advOptFields(t, o, cb, nb, sel);
  }
}
/** Formulaire du calcul du nombre de sujets nécessaires (aucune donnée requise). */
function powerForm(host, spec, onChange) {
  const o = (spec.opts = spec.opts || {});
  const ds = o.design || "means";
  const mode = o.pmode || "n";
  const ni = /^ni_/.test(ds);
  const prec = /^prec/.test(ds);
  const f = (k, l, ph = "") =>
    `<label>${l}<input data-p="${k}" value="${esc(o[k] ?? "")}" placeholder="${esc(ph)}" inputmode="decimal"></label>`;
  const fields = {
    means:
      f("delta", T("Différence attendue entre les moyennes", "Expected mean difference"), "5") +
      f("sd", T("Écart-type commun", "Common SD"), "10"),
    props:
      f("p1", T("Proportion attendue, groupe 1 (%)", "Expected proportion, group 1 (%)"), "30") +
      f("p2", T("Proportion attendue, groupe 2 (%)", "Expected proportion, group 2 (%)"), "50") +
      `<label class="chk"><input type="checkbox" data-p="cc" ${o.cc ? "checked" : ""}> ${T("Correction de continuité (Fleiss)", "Continuity correction (Fleiss)")}</label>`,
    surv:
      f("hr", T("Rapport des risques (HR) attendu", "Expected hazard ratio"), "0,7") +
      f("pev", T("Sujets ayant l'évènement pendant le suivi (%)", "Subjects with the event during follow-up (%)"), "40"),
    corr: f("r", T("Corrélation attendue", "Expected correlation"), "0,3"),
    prec_prop:
      f("p1", T("Proportion attendue (%)", "Expected proportion (%)"), "20") +
      f("half", T("Demi-largeur souhaitée de l'IC 95 % (points de %)", "Desired 95% CI half-width (% points)"), "5"),
    prec_mean:
      f("sd", T("Écart-type attendu", "Expected SD"), "10") +
      f("half", T("Demi-largeur souhaitée de l'IC 95 %", "Desired 95% CI half-width"), "2"),
    ni_props:
      f("p1", T("Succès attendu, référence (%)", "Expected success, reference (%)"), "80") +
      f("p2", T("Succès attendu, nouveau traitement (%)", "Expected success, new treatment (%)"), "80") +
      f("margin", T("Marge de non-infériorité (points de %)", "Non-inferiority margin (% points)"), "10"),
    ni_means:
      f("delta", T("Différence attendue (nouveau − référence)", "Expected difference (new − reference)"), "0") +
      f("sd", T("Écart-type commun", "Common SD"), "10") +
      f("margin", T("Marge de non-infériorité", "Non-inferiority margin"), "4")
  }[ds];
  host.innerHTML = `<label>${T("Titre", "Title")}<input id="sf-title" value="${esc(spec.title)}"></label>
    <label>${T("Plan d'étude", "Design")}<select id="pw-des">${Object.entries(PWDES)
      .map(([k, v]) => `<option value="${k}" ${ds === k ? "selected" : ""}>${esc(v)}</option>`)
      .join("")}</select></label>
    ${prec ? "" : `<label>${T("Calculer", "Compute")}<select id="pw-mode"><option value="n" ${mode === "n" ? "selected" : ""}>${T("le nombre de sujets nécessaires", "the required sample size")}</option><option value="power" ${mode === "power" ? "selected" : ""}>${T("la puissance pour un effectif donné", "the power for a given size")}</option></select></label>`}
    ${fields}
    ${prec ? "" : f("alpha", ni ? T("Risque α (unilatéral)", "α (one-sided)") : T("Risque α", "α level"), ni ? "0,025" : "0,05")}
    ${!prec && !ni && ds !== "surv" ? `<label>${T("Test", "Test")}<select data-p="sides"><option value="2" ${num(o.sides) !== 1 ? "selected" : ""}>${T("bilatéral", "two-sided")}</option><option value="1" ${num(o.sides) === 1 ? "selected" : ""}>${T("unilatéral", "one-sided")}</option></select></label>` : ""}
    ${prec ? "" : mode === "power" ? f("n1", ds === "surv" ? T("Nombre d'évènements disponibles", "Available events") : ds === "corr" ? T("Nombre de sujets", "Sample size") : T("Effectif du groupe 1", "Group 1 size"), "100") : f("power", T("Puissance visée (%)", "Target power (%)"), "80")}
    ${prec || ds === "corr" ? "" : f("ratio", T("Rapport des effectifs (groupe 2 / groupe 1)", "Allocation ratio (group 2 / group 1)"), "1")}
    ${f("drop", T("Perdus de vue attendus (%)", "Expected drop-outs (%)"), "0")}`;
  $("#sf-title", host).oninput = e => {
    spec.title = e.target.value;
    onChange();
  };
  $("#pw-des", host).onchange = e => {
    o.design = e.target.value;
    powerForm(host, spec, onChange);
    onChange();
  };
  const pm = $("#pw-mode", host);
  if (pm)
    pm.onchange = e => {
      o.pmode = e.target.value;
      powerForm(host, spec, onChange);
      onChange();
    };
  $$("[data-p]", host).forEach(inp => {
    const h = () => {
      o[inp.dataset.p] = inp.type === "checkbox" ? inp.checked : inp.value;
      onChange();
    };
    inp.oninput = h;
    inp.onchange = h;
  });
}
/** Calculateur accessible depuis l'accueil, sans projet chargé. */
async function powerDialog() {
  const spec = { type: "power", kind: "table", title: ANALYSES.power, opts: { design: "means" } };
  await modal(
    T("Nombre de sujets nécessaires", "Sample size"),
    `<div class="pwd"><div id="pwd-f"></div><div id="pwd-r" class="paper"></div></div>`,
    [{ label: T("Fermer", "Close"), value: null }],
    {
      wide: true,
      onOpen: ov => {
        const draw = () => {
          $("#pwd-r", ov).innerHTML = resHTML(aPower(spec));
        };
        powerForm($("#pwd-f", ov), spec, draw);
        draw();
      }
    }
  );
}
/** Bloc « modèle et issue » des régressions. */
function regForm(data, spec, o) {
  const fam = regFam(data, spec, o);
  return `<label>${T("Modèle", "Model")}<select id="sf-fam">${Object.entries(REGFAM)
    .map(([k, v]) => `<option value="${k}" ${fam === k ? "selected" : ""}>${esc(v)}</option>`)
    .join("")}</select></label>
    <label>${fam === "linear" ? T("Variable à expliquer (numérique)", "Outcome (numeric)") : fam === "ordinal" ? T("Variable à expliquer (ordinale : catégories ordonnées)", "Outcome (ordinal)") : T("Variable à expliquer (nombre d'évènements)", "Outcome (count)")}</label>${varPicker(data, spec.outcome || "", false, fam === "ordinal" ? n => CATN(n) || CONTN(n) : CONTN, "sf-out")}
    ${fam !== "linear" && fam !== "ordinal" ? `<label>${T("Durée d'exposition (facultatif, décalage log)", "Exposure time (optional, log offset)")}</label>${varPicker(data, o.offset || "", false, CONTN, "sf-off")}` : ""}`;
}
/** Bloc « temps et statut » des analyses et figures de survie. */
function survForm(data, spec, o, px) {
  const mode = o.tmode || "duree";
  const isDate = n => n === "date";
  const isCont = n => n === "continue";
  return `<label>${T("Temps de survie", "Survival time")}<select id="${px}-tmode"><option value="duree" ${mode === "duree" ? "selected" : ""}>${T("une variable de durée (délai jusqu'à l'évènement ou aux dernières nouvelles)", "a duration variable")}</option><option value="dates" ${mode === "dates" ? "selected" : ""}>${T("deux dates : début (inclusion) et fin (évènement ou dernières nouvelles)", "two dates: start and end")}</option></select></label>
    ${
      mode === "duree"
        ? `<label>${T("Variable de durée", "Duration variable")}</label>${varPicker(data, spec.time || "", false, isCont, px + "-time")}`
        : `<label>${T("Date de début", "Start date")}</label>${varPicker(data, o.t0 || "", false, isDate, px + "-t0")}<label>${T("Date de fin (évènement ou dernières nouvelles)", "End date")}</label>${varPicker(data, o.t1 || "", false, isDate, px + "-t1")}
        <label>${T("Unité", "Unit")}<select id="${px}-unit">${["jours", "semaines", "mois", "annees"].map(u => `<option value="${u}" ${(o.unit || "jours") === u ? "selected" : ""}>${unitName(u)}</option>`).join("")}</select></label>`
    }
    <label>${spec.type === "crisk" ? T("Statut (évènement d'intérêt, évènement concurrent, censure)", "Status (event of interest, competing event, censoring)") : T("Statut : l'évènement est-il survenu ?", "Status: did the event occur?")}</label>${varPicker(data, o.status || "", false, n => CATN(n), px + "-status")}`;
}
function bindSurvForm(host, spec, o, px, redraw, onChange) {
  $(`#${px}-tmode`, host).onchange = e => {
    o.tmode = e.target.value;
    redraw();
  };
  const tm = $(`#${px}-time`, host);
  if (tm)
    tm.onchange = e => {
      spec.time = e.target.value;
      onChange();
    };
  ["t0", "t1"].forEach(k => {
    const el = $(`#${px}-${k}`, host);
    if (el)
      el.onchange = e => {
        o[k] = e.target.value;
        onChange();
      };
  });
  const un = $(`#${px}-unit`, host);
  if (un)
    un.onchange = e => {
      o.unit = e.target.value;
      onChange();
    };
  $(`#${px}-status`, host).onchange = e => {
    o.status = e.target.value;
    o.event = "";
    delete o.cens;
    delete o.compet;
    redraw();
  };
}
