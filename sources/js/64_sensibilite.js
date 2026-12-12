// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Analyses de sensibilité en un clic : à partir d'une analyse (onglet Tableaux ou résultats exploratoires), l'application
   propose les variantes pertinentes, les ajoute aux résultats (liées à l'analyse principale) et compare les estimations :
     - imputation multiple ↔ cas complets (régressions logistique, linéaire, de comptage ; Cox) ;
     - sans les observations influentes (distance de Cook > 4/n, d'après les diagnostics du modèle) ;
     - sans les valeurs extrêmes (< 1er ou > 99e percentile) des variables continues du modèle ;
     - score de propension : autre méthode (appariement, IPTW, recouvrement, AIPW), poids tronqués, termes quadratiques ;
     - comparaison de groupes : tests non paramétriques ou de Welch imposés.
   Chaque variante est un élément ordinaire (version, gel, rapport, code R et Python) qui porte « sens: { of, kind, label } ».
   ===================================================================== */
const SENS_LBL = () => ({
  mi: T("imputation multiple", "multiple imputation"),
  cc: T("cas complets", "complete cases"),
  infl: T("sans les observations influentes", "without influential observations"),
  ext: T("sans les valeurs extrêmes", "without extreme values"),
  np: T("tests non paramétriques", "non-parametric tests"),
  welch: T("test de Welch", "Welch test"),
  auto: T("choix automatique du test", "automatic test choice"),
  trunc: T("poids tronqués", "truncated weights"),
  quad: T("score avec termes quadratiques", "score with quadratic terms"),
  eval: T("cas évaluables", "evaluable cases"),
  high: T("hypothèse haute (meilleur cas)", "high-bound (best case)"),
  low: T("hypothèse basse (pire cas)", "low-bound (worst case)")
});
const isCox = sp =>
  sp.type === "surv" && ((sp.opts || {}).show === "cox" || (((sp.opts || {}).show || "auto") === "auto" && (sp.vars || []).length > 0));
/** Variantes applicables à une analyse (spec) dont le résultat R est déjà calculé. */
function sensVariants(spec, R) {
  const V = [];
  const o = spec.opts || {};
  const t = spec.type;
  const L = SENS_LBL();
  if (!R || R.error) return V;
  const model = ["logit", "reg"].includes(t) || isCox(spec);
  if (model) {
    if (!o.mi)
      V.push({
        kind: "mi",
        short: L.mi,
        label: T(
          "Imputation multiple des facteurs manquants, au lieu de l'analyse en cas complets",
          "Multiple imputation of missing predictors instead of complete-case analysis"
        ),
        mk: s => {
          s.opts.mi = true;
        }
      });
    else
      V.push({
        kind: "cc",
        short: L.cc,
        label: T("Analyse en cas complets, sans imputation", "Complete-case analysis, without imputation"),
        mk: s => {
          s.opts.mi = false;
        }
      });
  }
  const infl = R.diag && R.diag.influent ? R.diag.influent.slice(0, 40) : [];
  if (infl.length && P.cle)
    V.push({
      kind: "infl",
      short: L.infl,
      label: T(
        `Sans les ${infl.length} observation(s) influente(s) (distance de Cook > 4/n) : ${infl.slice(0, 8).join(", ")}${infl.length > 8 ? "…" : ""}`,
        `Without the ${infl.length} influential observation(s) (Cook > 4/n)`
      ),
      mk: s => {
        s.filters = [...(s.filters || []), ...infl.map(id => ({ v: P.cle, op: "≠", val: id }))];
      }
    });
  if (!o.mi && ["logit", "reg", "compare", "ps"].concat(isCox(spec) ? ["surv"] : []).includes(t)) {
    const { data, rows } = prepare(spec);
    const cand = [...new Set([...(t === "reg" ? [spec.outcome] : []), ...(spec.vars || [])])].filter(
      v => v && v !== spec.group && vNature(data, v) === "continue"
    );
    const lim = cand
      .map(v => {
        const x = rows.map(r => num(r[v])).filter(isFinite);
        if (x.length < 20) return null;
        return { v, lo: S.quantile(x, 0.01), hi: S.quantile(x, 0.99) };
      })
      .filter(Boolean);
    if (lim.length)
      V.push({
        kind: "ext",
        short: L.ext,
        label: T(
          `Sans les valeurs extrêmes (< 1er ou > 99e percentile) de : ${lim.map(l => vLabel(data, l.v)).join(", ")}`,
          `Without extreme values (< 1st or > 99th percentile) of: ${lim.map(l => vLabel(data, l.v)).join(", ")}`
        ),
        mk: s => {
          s.filters = [
            ...(s.filters || []),
            ...lim.flatMap(l => [
              { v: l.v, op: "≥", val: String(+l.lo.toPrecision(10)) },
              { v: l.v, op: "≤", val: String(+l.hi.toPrecision(10)) }
            ])
          ];
        }
      });
  }
  if (t === "compare" && (!o.test || ["auto", "welch", "welch_anova"].includes(o.test))) {
    const { data, rows } = prepare(spec);
    const G = groupsOf(data, rows, spec.group);
    const two = G && G.lv.length === 2;
    const isW = o.test === "welch" || o.test === "welch_anova";
    V.push({
      kind: "np",
      short: L.np,
      label: two
        ? T("Test de Mann-Whitney pour toutes les variables", "Mann–Whitney test for all variables")
        : T("Test de Kruskal-Wallis pour toutes les variables", "Kruskal–Wallis test for all variables"),
      mk: s => {
        s.opts.test = two ? "mwu" : "kruskal";
      }
    });
    if (!isW)
      V.push({
        kind: "welch",
        short: L.welch,
        label: two
          ? T("Test t de Welch pour toutes les variables (variances non supposées égales)", "Welch t test for all variables")
          : T("ANOVA de Welch pour toutes les variables", "Welch ANOVA for all variables"),
        mk: s => {
          s.opts.test = two ? "welch" : "welch_anova";
        }
      });
    else
      V.push({
        kind: "auto",
        short: L.auto,
        label: T(
          "Choix du test d'après la normalité et l'homogénéité des variances (Student, Welch ou non paramétrique)",
          "Test chosen from normality and variance homogeneity"
        ),
        mk: s => {
          s.opts.test = "auto";
        }
      });
  } /* Welch par défaut (12/12/2026) : la variante est alors le choix automatique */
  if (t === "props" && !o.bw) {
    const { data, rows } = prepare(spec);
    const IND = /ind[ée]termin|non [ée]valu|inconnu|ne sait pas|\bnsp\b|unknown|indeterminate|douteu/i;
    const ind = [
      ...new Set(
        spec.vars.flatMap(v => {
          const vi = varInfo(data, v);
          return levels(
            vi.table,
            vi.col,
            rows.map(r => ({ [vi.col]: r[v] }))
          ).filter(l => IND.test(String(l)));
        })
      )
    ].map(String);
    const nMiss = spec.vars.reduce((a, v) => a + rows.filter(r => isMissing(r[v])).length, 0);
    const it = ind.length ? T(` et la modalité « ${ind.join(" », « ")} »`, ` and level ${ind.join(", ")}`) : "";
    if (ind.length)
      V.push({
        kind: "eval",
        short: L.eval,
        label: T(
          `Cas évaluables seulement (modalité « ${ind.join(" », « ")} » exclue)`,
          `Evaluable cases only (${ind.join(", ")} excluded)`
        ),
        mk: s => {
          s.opts.bw = "eval";
          s.opts.indet = ind.join(";");
        }
      });
    if (ind.length || nMiss) {
      V.push({
        kind: "high",
        short: L.high,
        label: T(
          `Hypothèse haute : données manquantes${it} comptées comme la modalité étudiée`,
          `High-bound assumption: missing${it} counted as the level`
        ),
        mk: s => {
          s.opts.bw = "high";
          s.opts.indet = ind.join(";");
        }
      });
      V.push({
        kind: "low",
        short: L.low,
        label: T(
          `Hypothèse basse : données manquantes${it} comptées comme une autre modalité`,
          `Low-bound assumption: missing${it} counted as another level`
        ),
        mk: s => {
          s.opts.bw = "low";
          s.opts.indet = ind.join(";");
        }
      });
    }
  }
  if (t === "ps") {
    const m0 = PSMETH[o.method] ? o.method : "match";
    ["match", "iptw", "overlap", "aipw"]
      .filter(m => m !== m0)
      .forEach(m =>
        V.push({
          kind: "ps_" + m,
          short: {
            match: T("appariement", "matching"),
            iptw: "IPTW",
            overlap: T("poids de recouvrement", "overlap weights"),
            aipw: "AIPW"
          }[m],
          label: T("Autre méthode : ", "Other method: ") + PSMETH[m],
          mk: s => {
            s.opts.method = m;
          }
        })
      );
    if (["iptw", "att", "atc", "strat"].includes(m0) && !(num(o.trunc) > 0))
      V.push({
        kind: "trunc",
        short: L.trunc,
        label: T("Poids tronqués aux 1er et 99e percentiles", "Weights truncated at the 1st and 99th percentiles"),
        mk: s => {
          s.opts.trunc = 1;
        }
      });
    if (!o.quad)
      V.push({
        kind: "quad",
        short: L.quad,
        label: T("Modèle du score avec termes quadratiques des variables continues", "Score model with quadratic terms"),
        mk: s => {
          s.opts.quad = true;
        }
      });
  }
  return V;
}
const sensClean = it => {
  const s = JSON.parse(JSON.stringify(it));
  ["id", "n", "ver", "hist", "created", "updated", "legende", "sens", "kind"].forEach(k => delete s[k]);
  s.opts = s.opts || {};
  return s;
};
/** Boîte de dialogue : choisir les variantes, les ajouter aux résultats, puis afficher la comparaison. */
async function sensDialog(spec) {
  const R = await runAnalysisAsync(spec);
  if (!R || R.error) {
    toast(T("Calculez d'abord une analyse valide.", "Run a valid analysis first."), "warn");
    return;
  }
  const V = sensVariants(spec, R);
  if (!V.length) {
    await modal(
      T("Analyses de sensibilité", "Sensitivity analyses"),
      `<p>${T("Aucune variante automatique pour ce type d'analyse. Les analyses de sensibilité sont proposées pour les régressions (logistique, linéaire, de comptage), le modèle de Cox, le score de propension et la comparaison de groupes.", "No automatic variant for this analysis type.")}</p>`
    );
    return;
  }
  const v = await modal(
    T("Analyses de sensibilité", "Sensitivity analyses"),
    `<p>${T("Variantes de l'analyse principale à calculer. Chacune est ajoutée aux résultats exploratoires, liée à l'analyse principale, puis un tableau compare les estimations.", "Variants of the main analysis to compute; each is added to exploratory results and compared.")}</p>
    <div class="opts">${V.map((x, i) => `<label class="chk"><input type="checkbox" data-sv="${i}" checked> ${esc(x.label)}</label>`).join("")}</div>
    <p class="small muted">${T("Une analyse de sensibilité vérifie que la conclusion ne dépend pas d'un choix d'analyse ; prévue dans la fiche du projet, elle se rapporte dans l'article (STROBE 12e, CONSORT 18).", "A sensitivity analysis checks that conclusions do not depend on an analytic choice.")}</p>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Calculer et comparer", "Compute and compare"),
        value: ov => [...ov.querySelectorAll("[data-sv]")].filter(c => c.checked).map(c => +c.dataset.sv),
        primary: true
      }
    ]
  );
  if (!v || !v.length) return;
  let parent = spec.id ? P.items.find(x => x.id === spec.id) : null;
  if (!parent) {
    parent = JSON.parse(JSON.stringify(spec));
    parent.id = uid("t");
    parent.kind = "table";
    parent.created = nowISO();
    P.items.push(parent);
    if (typeof AN !== "undefined" && AN.spec === spec) AN.spec = parent;
  }
  if (parent.sens) {
    toast(
      T("Cette analyse est déjà une variante : lancez les sensibilités depuis l'analyse principale.", "This is already a variant."),
      "warn"
    );
    return;
  }
  const base = sensClean(parent);
  const tit = parent.title || ANALYSES[parent.type];
  const made = [];
  for (const i of v) {
    const x = V[i];
    const s = sensClean(base);
    x.mk(s);
    s.id = uid("t");
    s.kind = "table";
    s.created = nowISO();
    s.title = `${tit} — ${T("sensibilité", "sensitivity")} : ${x.short}`;
    s.sens = { of: parent.id, kind: x.kind, label: x.label };
    if (P.items.some(it => it.sens && it.sens.of === parent.id && it.sens.kind === x.kind)) continue;
    P.items.push(s);
    made.push(s);
  }
  versionItems();
  setBadge();
  if (made.length)
    resLog(
      T(
        `${made.length} analyse(s) de sensibilité ajoutée(s) pour ${eLab(parent)} : ${made.map(m => m.sens.kind).join(", ")}`,
        `${made.length} sensitivity analyses added for ${eLab(parent)}`
      )
    );
  await busy(T("Calcul des analyses de sensibilité", "Computing sensitivity analyses"), async () => {
    for (const s of made) await runAnalysisAsync(s);
  });
  toast(
    T(`${made.length} analyse(s) de sensibilité ajoutée(s) aux résultats exploratoires.`, `${made.length} sensitivity analyses added.`),
    "ok",
    7000
  );
  return sensCompareDialog(parent.id);
}
/** Estimation principale d'un résultat, par ligne (facteur ou variable). */
function sensEstimates(it, R) {
  const out = new Map();
  if (!R || R.error) return out;
  const t = it.type;
  const nUsed = R.nUsed ?? R.n;
  if (t === "ps" && R.effect) {
    const e = R.effect;
    const k = adec(e.lo, e.hi, 1);
    out.set(
      T("Effet de l'exposition", "Exposure effect"),
      e.bin
        ? isFinite(e.or)
          ? T(
              `DR ${fmtN(100 * e.diff, 1)} % [${fmtN(100 * e.lo, 1)} ; ${fmtN(100 * e.hi, 1)}] ; OR ${fmtN(e.or, 2)} [${fmtN(e.orLo, 2)} ; ${fmtN(e.orHi, 2)}] ; p ${fmtP(e.pOr ?? e.p)}`,
              `RD ${fmtN(100 * e.diff, 1)}% ; OR ${fmtN(e.or, 2)} ; P ${fmtP(e.pOr ?? e.p)}`
            )
          : T(
              `DR ${fmtN(100 * e.diff, 1)} % [${fmtN(100 * e.lo, 1)} ; ${fmtN(100 * e.hi, 1)}] ; p ${fmtP(e.p)}`,
              `RD ${fmtN(100 * e.diff, 1)}% ; P ${fmtP(e.p)}`
            )
        : `${fmtN(e.diff, k)} [${fmtN(e.lo, k)} ; ${fmtN(e.hi, k)}] ; p ${fmtP(e.p)}`
    );
  } else if (t === "props")
    R.rows.filter(r => r.c && r.c.length > 1 && r.c[1]).forEach(r => out.set(stripTags(r.c[0]), r.c.slice(1).join(" | ")));
  else if (t === "compare") {
    const ti = R.cols.indexOf(T("Test", "Test")),
      pi = R.cols.indexOf("p");
    R.rows.forEach(r => out.set(stripTags(r.c[0]), `${stripTags(r.c[ti] || "")} ; p ${r.c[pi] || "—"}`));
  } else
    R.rows.forEach(r => {
      const c = r.c;
      if (!c || c.length < 5) return;
      const adj = c[3] && c[3] !== "—";
      out.set(stripTags(c[0]), adj ? `${c[3]} ; p ${c[4]}` : `${c[1]} ; p ${c[2]}${c[1] !== "—" ? T(" (brut)", " (crude)") : ""}`);
    });
  out.set("__n", isFinite(nUsed) ? String(nUsed) : "—");
  return out;
}
/** Tableau comparatif : analyse principale et ses variantes. */
function sensCompareTable(parentId) {
  const parent = P.items.find(x => x.id === parentId);
  if (!parent) return null;
  const kids = P.items.filter(x => x.sens && x.sens.of === parentId);
  if (!kids.length) return null;
  const all = [parent, ...kids];
  const E = all.map(it => sensEstimates(it, runAnalysis(it)));
  const labels = [...new Set(E.flatMap(m => [...m.keys()]))].filter(k => k !== "__n");
  const R0 = runAnalysis(parent);
  const effCol =
    parent.type === "ps"
      ? T("Effet", "Effect")
      : parent.type === "compare"
        ? T("Test ; p", "Test; P")
        : (R0.cols[3] || "").replace(/ \(imputation multiple\)/, "");
  const cols = [T("Analyse", "Analysis"), "N", ...labels];
  const rows = all.map((it, k) => [
    k ? it.sens.label : T("Analyse principale", "Main analysis") + ` (${eLab(it)})`,
    E[k].get("__n") || "—",
    ...labels.map(l => E[k].get(l) || "—")
  ]);
  return {
    parent,
    kids,
    cols,
    rows,
    effCol,
    title: T(
      `Analyses de sensibilité — ${parent.title || ANALYSES[parent.type]}`,
      `Sensitivity analyses — ${parent.title || ANALYSES[parent.type]}`
    )
  };
}
async function sensCompareDialog(parentId) {
  const C = sensCompareTable(parentId);
  if (!C) {
    toast(T("Pas encore d'analyse de sensibilité pour cet élément.", "No sensitivity analysis yet."), "info");
    return;
  }
  const html = `<p class="small muted">${T(`Estimation retenue : ${esc(C.effCol || "estimation ajustée")} (à défaut, l'estimation brute) avec son p ; N = observations analysées. Une conclusion robuste garde le même sens et un ordre de grandeur voisin dans toutes les lignes.`, "Estimate shown with its P; N = analysed observations.")}</p>
    <div class="scroll"><table class="data"><thead><tr>${C.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${C.rows.map((r, i) => `<tr${i ? "" : ' class="on"'}>${r.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const v = await modal(
    C.title,
    html,
    [
      { label: T("Fermer", "Close"), value: null },
      { label: T("Ajouter ce tableau aux résultats", "Add this table to results"), value: "add", primary: true }
    ],
    { wide: true }
  );
  if (v !== "add") return;
  const tsv = [C.cols, ...C.rows].map(r => r.map(x => String(x).replace(/\t/g, " ")).join("\t")).join("\n");
  const it = {
    ...defaultSpec("manual"),
    id: uid("t"),
    kind: "table",
    created: nowISO(),
    title: C.title,
    text: tsv,
    notes: T(
      `Analyse principale ${eLab(C.parent)} et ${C.kids.length} analyse(s) de sensibilité (${C.kids.map(k => eLab(k)).join(", ")}).`,
      `Main analysis and ${C.kids.length} sensitivity analyses.`
    ),
    sensTable: parentId
  };
  P.items.push(it);
  versionItems();
  setBadge();
  resLog(T(`Tableau comparatif des sensibilités ajouté pour ${eLab(C.parent)}`, "Sensitivity comparison table added"));
  toast(T("Tableau comparatif ajouté aux résultats exploratoires.", "Comparison table added."), "ok");
  if (CUR === "explo") renderExplo();
}
/** Phrase de méthodes : analyses de sensibilité réalisées. */
function sensMethodsText(items) {
  const k = items.filter(it => it.sens);
  if (!k.length) return "";
  const PH = {
    mi: T(
      "imputation multiple des facteurs manquants à la place de l'analyse en cas complets",
      "multiple imputation of missing predictors instead of complete-case analysis"
    ),
    cc: T("analyse en cas complets", "complete-case analysis"),
    infl: T(
      "exclusion des observations influentes (distance de Cook > 4/n)",
      "exclusion of influential observations (Cook's distance > 4/n)"
    ),
    ext: T(
      "exclusion des valeurs extrêmes (< 1er ou > 99e percentile) des variables continues",
      "exclusion of extreme values (< 1st or > 99th percentile) of continuous variables"
    ),
    np: T("tests non paramétriques", "non-parametric tests"),
    welch: T("tests de Welch", "Welch tests"),
    auto: T("choix automatique du test selon la normalité", "automatic test choice by normality"),
    trunc: T("troncature des poids aux 1er et 99e percentiles", "weight truncation at the 1st and 99th percentiles"),
    quad: T("termes quadratiques dans le modèle du score de propension", "quadratic terms in the propensity score model"),
    eval: T("restriction aux cas évaluables", "restriction to evaluable cases"),
    high: T("hypothèse haute (manquants et indéterminables comptés comme la modalité étudiée)", "high-bound assumption"),
    low: T("hypothèse basse (manquants et indéterminables comptés comme une autre modalité)", "low-bound assumption")
  };
  const L = [
    ...new Set(
      k.map(it =>
        /^ps_/.test(it.sens.kind)
          ? T("score de propension par ", "propensity score by ") + (PSMETH[it.sens.kind.slice(3)] || it.sens.kind.slice(3))
          : PH[it.sens.kind] || it.sens.label
      )
    )
  ];
  return T(
    `Des analyses de sensibilité ont été réalisées pour éprouver la robustesse des résultats principaux : ${L.join(" ; ")}.`,
    `Sensitivity analyses were performed to test the robustness of the main results: ${L.join("; ")}.`
  );
}
