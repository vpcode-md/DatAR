// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Figures (Plotly) au format revue : histogrammes avec moyenne ± ET,
   médiane, IQR et IC ; barres/points/boîtes/violons avec points
   individuels ; barres, camemberts, radar, alluvial, carte de chaleur,
   nuage de points, Bland-Altman, forest plot, UpSet, carte des
   manquants, chronologie d'exposition. Export PNG 300 dpi et SVG.
   ===================================================================== */
/* RGAA 1.1 / 1.2 (pré-audit du 12/12/2026) : chaque figure Plotly reçoit une alternative textuelle (rôle img, titre, type, nombre de séries) ;
   les valeurs restent accessibles par le tableau associé et les exports. */
function plotAlt(gd, data, layout) {
  try {
    const el = typeof gd === "string" ? document.getElementById(gd) : gd;
    if (!el || !el.setAttribute) return;
    if (data && !Array.isArray(data) && data.data) {
      layout = data.layout;
      data = data.data;
    }
    data = Array.isArray(data) ? data : [];
    const t =
      layout && layout.title
        ? String(typeof layout.title === "string" ? layout.title : layout.title.text || "")
            .replace(/<[^>]+>/g, " ")
            .trim()
        : "";
    const ty = [
      ...new Set(
        data.map(
          d =>
            ({
              bar: T("barres", "bars"),
              box: T("boîtes", "boxes"),
              violin: T("violons", "violins"),
              histogram: T("histogramme", "histogram"),
              heatmap: T("carte de chaleur", "heatmap"),
              pie: T("secteurs", "pie"),
              sankey: "Sankey"
            })[d.type] || T("points ou courbes", "points or lines")
        )
      )
    ];
    el.setAttribute("role", "img");
    el.setAttribute(
      "aria-label",
      (t ? t + ". " : "") +
        T(
          `Graphique en ${ty.join(", ")}, ${data.length} série(s). Les valeurs figurent dans le tableau ou l'export associés.`,
          `Chart (${ty.join(", ")}), ${data.length} series. Values are in the associated table or export.`
        )
    );
  } catch (e) {
    /* figure sans alternative */
  }
}
if (typeof Plotly !== "undefined" && !Plotly.__alt) {
  Plotly.__alt = true;
  for (const fn of ["newPlot", "react"]) {
    const o = Plotly[fn];
    if (typeof o === "function")
      Plotly[fn] = function (gd, data, layout) {
        const r = o.apply(this, arguments);
        plotAlt(gd, data, layout);
        return r;
      };
  }
}

const PAL = {
  cvd: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2", "#7a7a7a"],
  gray: ["#1f1f1f", "#6b6b6b", "#a3a3a3", "#cfcfcf", "#474747", "#8c8c8c", "#bdbdbd"]
};
const pal = () => PAL[SET.palette] || PAL.cvd;
const SIZES = {
  1: [85, T("1 colonne (85 mm)", "single column (85 mm)")],
  1.5: [114, T("1,5 colonne (114 mm)", "1.5 columns (114 mm)")],
  2: [174, T("2 colonnes (174 mm)", "double column (174 mm)")]
};
function jLayout(extra = {}) {
  const ax = {
    showline: true,
    linecolor: "#000",
    linewidth: 1,
    ticks: "outside",
    tickcolor: "#000",
    ticklen: 4,
    showgrid: false,
    zeroline: false,
    automargin: true,
    title: { font: { size: 11 } },
    tickfont: { size: 10 }
  };
  return {
    font: { family: SET.font + ", Helvetica, sans-serif", size: 10, color: "#000" },
    paper_bgcolor: "#fff",
    plot_bgcolor: "#fff",
    margin: { l: 56, r: 16, t: 34, b: 48 },
    xaxis: { ...ax },
    yaxis: { ...ax },
    legend: { orientation: "h", y: -0.22, x: 0, font: { size: 10 } },
    title: { font: { size: 11 }, x: 0, xanchor: "left" },
    hoverlabel: { font: { size: 11 } },
    ...extra
  };
}
const FIGS = i18nLazy(() => ({
  hist: T("Histogramme (moyenne ± ET, médiane, IQR, IC)", "Histogram (mean ± SD, median, IQR, CI)"),
  dist: T("Moyennes/médianes par groupe avec points individuels", "Group summaries with individual points"),
  bar: T("Diagramme en barres (effectifs ou %)", "Bar chart (counts or %)"),
  pie: T("Camembert / anneau", "Pie / donut"),
  radar: T("Radar (profils par groupe)", "Radar (profiles by group)"),
  alluvial: T("Diagramme alluvial (parcours)", "Alluvial diagram"),
  heatmap: T("Carte de chaleur", "Heat map"),
  scatter: T("Nuage de points", "Scatter plot"),
  ba: "Bland-Altman",
  forest: T("Forest plot (OR univariés)", "Forest plot (crude ORs)"),
  upset: T("Combinaisons (type UpSet)", "Combinations (UpSet)"),
  missmap: T("Carte des données manquantes", "Missing-data map"),
  timeline: T("Chronologie d'exposition", "Exposure timeline"),
  traj: T("Trajectoires (mesures répétées)", "Trajectories (repeated measures)"),
  km: T("Courbes de survie (Kaplan-Meier)", "Survival curves (Kaplan–Meier)"),
  roc: T("Courbes ROC", "ROC curves"),
  love: T("Équilibre des facteurs (score de propension, « Love plot »)", "Covariate balance (propensity score, Love plot)"),
  psdist: T("Distribution du score de propension (recouvrement)", "Propensity score distribution (overlap)"),
  flow: T("Diagramme de flux (STROBE / CONSORT)", "Flow diagram (STROBE / CONSORT)"),
  antab: T(
    "Figure d'une analyse (modèle, clusters, sous-groupes, win ratio, manquants)",
    "Figure from an analysis (model, clusters, subgroups, win ratio, missing data)"
  )
}));
/** Libère les graphiques Plotly d'une zone avant de la redessiner (évite l'accumulation d'écouteurs et de nœuds). */
/* purge différée : Plotly peut avoir un redessin de marges automatiques en attente ; purger tout de suite le ferait échouer (erreur « _redrawFromAutoMarginCount ») */
function purgePlots(host) {
  if (!host || !window.Plotly) return;
  host.querySelectorAll(".js-plotly-plot").forEach(el => {
    setTimeout(() => {
      try {
        if (!el.isConnected) Plotly.purge(el);
      } catch (e) {
        /* rien */
      }
    }, 1500);
  });
}
function defaultFig(ft) {
  return {
    id: uid("f"),
    kind: "figure",
    ftype: ft,
    level: P.cible,
    x: "",
    y: "",
    group: "",
    vars: [],
    filters: [],
    title: FIGS[ft],
    caption: "",
    opts: {
      size: "1.5",
      stat: "meansd",
      plot: "dot",
      points: true,
      ov_mean: true,
      ov_sd: true,
      ov_median: true,
      ov_iqr: false,
      ov_ci: false,
      mode: "pct",
      barmode: "group",
      donut: true,
      radar: "pct",
      hmode: "row"
    }
  };
}

/** Figures du score de propension (A28) : reprend les réglages de la dernière analyse « score de propension » (facteurs, sous-population, méthode,
 *  modalité exposée, troncature, caliper…) ou ceux de la figure précédente du même genre, au lieu de les réinitialiser. */
const PS_FIG_OPTS = ["method", "event", "trunc", "trmode", "trfix", "caliper", "quad", "psmiss", "psexcl", "ratio", "nstrat"];
function psFigSeed(spec, old) {
  if (!["love", "psdist"].includes(spec.ftype)) return spec;
  if (old && ["love", "psdist"].includes(old.ftype)) {
    PS_FIG_OPTS.forEach(k => {
      if (old.opts && old.opts[k] !== undefined) spec.opts[k] = old.opts[k];
    });
    return spec;
  }
  const cands = [
    ...(P.items || []).filter(it => it.kind === "table" && it.type === "ps"),
    ...(typeof AN !== "undefined" && AN.spec && AN.spec.type === "ps" ? [AN.spec] : [])
  ];
  const src = cands[cands.length - 1];
  if (!src) return spec;
  spec.level = src.level || spec.level;
  spec.group = src.group || spec.group;
  spec.vars = (src.vars || []).slice();
  spec.filters = JSON.parse(JSON.stringify(src.filters || []));
  PS_FIG_OPTS.forEach(k => {
    if ((src.opts || {})[k] !== undefined) spec.opts[k] = src.opts[k];
  });
  spec._seed = T(
    `Réglages repris de l'analyse « ${src.title || "score de propension"} »`,
    `Settings taken from "${src.title || "propensity score"}"`
  );
  return spec;
}
function figProposals() {
  const has = (t, ...c) => P.tables[t] && c.every(x => P.tables[t].cols.includes(x));
  const tc = P.cible;
  const L = [];
  const f = (ft, o) => ({ ...defaultFig(ft), ...o, opts: { ...defaultFig(ft).opts, ...(o.opts || {}) } });
  if (has(tc, "Age"))
    L.push(
      f("hist", {
        x: "Age",
        title: T("Distribution de l'âge", "Age distribution"),
        why: T("Histogramme avec moyenne ± ET et médiane.", "Histogram with mean ± SD and median.")
      })
    );
  if (has("Microbiologie", "Famille", "Classification_R"))
    L.push(
      f("heatmap", {
        level: "Microbiologie",
        x: "Famille",
        group: "Classification_R",
        filters: [{ v: "Statut_pathogene", op: "=", val: "Pathogène" }],
        title: T("Profil de résistance par famille", "Resistance profile by family"),
        why: T("Carte de chaleur famille × Magiorakos (% en ligne).", "Family × profile heat map.")
      })
    );
  if (has("Microbiologie", "Famille") && P.tables.Microbiologie.cols.some(c => /^S_/.test(c)))
    L.push(
      f("heatmap", {
        level: "Microbiologie",
        x: "Famille",
        vars: P.tables.Microbiologie.cols.filter(c => /^S_/.test(c) && c !== "S_fluconazole"),
        filters: [{ v: "Statut_pathogene", op: "=", val: "Pathogène" }],
        opts: { hmode: "sir" },
        title: T("Pourcentage de résistance par famille et molécule", "% resistant by family and agent"),
        why: T("Antibiogramme agrégé (% R parmi les testés).", "Aggregated antibiogram.")
      })
    );
  const pres = ["Pres_enterobacterie", "Pres_enterocoque", "Pres_streptocoque", "Pres_anaerobie", "Pres_levure", "Pres_BGN_NF"].filter(c =>
    has(tc, c)
  );
  if (pres.length >= 3)
    L.push(
      f("upset", {
        vars: pres,
        filters: has(tc, "Culture_LP") ? [{ v: "Culture_LP", op: "=", val: "Positive" }] : [],
        title: T("Combinaisons de familles par évènement", "Family combinations per event"),
        why: T("Co-occurrences dans les cultures polymicrobiennes.", "Co-occurrence in polymicrobial cultures.")
      })
    );
  if (pres.length >= 3 && has(tc, "Caractere"))
    L.push(
      f("radar", {
        vars: pres,
        group: "Caractere",
        title: T("Profil microbiologique selon le type de péritonite", "Microbial profile by type"),
        why: T("Radar des % de chaque famille par groupe.", "Radar of % by group.")
      })
    );
  const alv = ["Culture_LP", "Pres_BMR", "Adequation_invitro", "Admission_reanimation", "Statut_J30"].filter(c => has(tc, c));
  if (alv.length >= 2)
    L.push(
      f("alluvial", {
        vars: alv,
        title: T("Parcours des patients", "Patient pathways"),
        why: T("Alluvial : vous pouvez choisir et ordonner les variables.", "Alluvial: choose and order variables.")
      })
    );
  if (has(tc, "Duree_hospit_totale_j") && has(tc, "Adequation_invitro"))
    L.push(
      f("dist", {
        x: "Duree_hospit_totale_j",
        group: "Adequation_invitro",
        opts: { stat: "medianiqr", plot: "box" },
        title: T("Durée de séjour selon l'adéquation (exploratoire)", "Length of stay by adequacy"),
        why: T("Boîtes à moustaches avec points individuels.", "Box plots with points.")
      })
    );
  const G = genericVars();
  const has1 = ft => L.some(x => x.ftype === ft);
  if (!has1("hist") && G.cont[0])
    L.unshift(
      f("hist", {
        x: G.cont[0],
        title: T("Distribution : ", "Distribution: ") + label(tc, G.cont[0]),
        why: T("Histogramme avec moyenne ± ET et médiane.", "Histogram with mean ± SD and median.")
      })
    );
  if (!has1("dist") && G.cont[0] && G.groups[0])
    L.push(
      f("dist", {
        x: G.cont[0],
        group: G.groups[0],
        opts: { stat: "medianiqr", plot: "box" },
        title: label(tc, G.cont[0]) + T(" selon ", " by ") + lcf(label(tc, G.groups[0])),
        why: T("Boîtes et points individuels ; test selon la normalité.", "Box plot with individual points.")
      })
    );
  if (!has1("bar") && G.cat.find(c => nature(tc, c) !== "binaire")) {
    const c = G.cat.find(c => nature(tc, c) !== "binaire");
    L.push(
      f("bar", {
        x: c,
        group: G.groups.find(g => g !== c) || "",
        title: label(tc, c),
        why: T("Répartition des modalités (%).", "Distribution of levels (%).")
      })
    );
  }
  if (!has1("alluvial") && G.cat.length >= 3)
    L.push(
      f("alluvial", {
        vars: G.cat.slice(0, 4),
        title: T("Parcours / combinaisons de modalités", "Pathways"),
        why: T("Alluvial : choisissez et ordonnez les variables.", "Alluvial: choose and order variables.")
      })
    );
  if (!has1("scatter") && G.cont.length >= 2)
    L.push(
      f("scatter", {
        x: G.cont[0],
        y: G.cont[1],
        title: label(tc, G.cont[1]) + T(" en fonction de ", " vs ") + lcf(label(tc, G.cont[0])),
        why: T("Nuage de points avec droite de régression.", "Scatter with regression line.")
      })
    );
  if (!has1("forest") && G.outcomes[0])
    L.push(
      f("forest", {
        group: G.outcomes[0],
        vars: G.desc.filter(v => v !== G.outcomes[0]).slice(0, 6),
        title: T("Facteurs associés à ", "Factors associated with ") + lcf(label(tc, G.outcomes[0])) + T(" (OR bruts)", " (crude OR)"),
        why: T("Forest plot des rapports de cotes bruts.", "Forest plot of crude ORs.")
      })
    );
  L.push(
    f("missmap", {
      title: T("Carte des données manquantes du recueil", "Missing-data map"),
      why: T("Repérage visuel des blocs de variables non collectées.", "Spot non-collected blocks.")
    })
  );
  if (has(tc, "Echec_traitement"))
    L.push(
      f("forest", {
        group: "Echec_traitement",
        vars: ["Caractere", "Gravite", "Pres_BMR", "Adequation_invitro"].filter(c => has(tc, c)),
        title: T("Facteurs associés à l'échec (OR bruts)", "Factors associated with failure"),
        why: T("Forest plot des rapports de cotes univariés.", "Crude OR forest plot.")
      })
    );
  widePatterns()
    .slice(0, 2)
    .forEach(w =>
      L.push(
        f("traj", {
          vars: w.cols,
          group: G.groups[0] || "",
          opts: { format: "wide" },
          title: T("Évolution de ", "Change in ") + lcf(w.label),
          why: T("Mesures répétées détectées (colonnes ", "Repeated measures detected (") + w.cols.join(", ") + ").",
          why2: ""
        })
      )
    );
  L.push(
    f("flow", {
      group: G.groups[0] || "",
      title: T("Diagramme de flux de l'étude", "Study flow diagram"),
      why: T(
        "Effectifs à chaque étape (critères, données manquantes, groupes), format STROBE / CONSORT.",
        "Counts at each step, STROBE / CONSORT style."
      )
    })
  );
  {
    const rc = rocCandidates(G);
    if (rc)
      L.push(
        f("roc", {
          group: rc.o,
          vars: rc.mk,
          opts: { rocbest: true, dec: 1 },
          title: T("Courbes ROC : ", "ROC curves: ") + lcf(label(tc, rc.o)),
          why: T("Discrimination des marqueurs (AUC, seuil de Youden).", "Marker discrimination (AUC, Youden cut-off).")
        })
      );
  }
  {
    const sc = survCandidates();
    if (sc) {
      const g = G.groups.find(x => x !== sc.st && !/deces|statut/.test(norm(x))) || "";
      L.push(
        f("km", {
          time: sc.tv,
          group: g,
          opts: { tmode: "duree", status: sc.st, kmrisk: true, kmcens: true, kmp: true },
          title: T("Survie", "Survival") + (g ? T(" selon ", " by ") + lcf(label(tc, g)) : ""),
          why: T("Courbes de Kaplan-Meier avec effectifs à risque et log-rank.", "Kaplan–Meier curves with numbers at risk and log-rank.")
        })
      );
    }
  }
  if (has("Anti_infectieux", "Molecule", "Heure_debut_rel_T0_h", "Duree_j"))
    L.push(
      f("timeline", {
        level: "Anti_infectieux",
        group: "Molecule",
        x: "Heure_debut_rel_T0_h",
        y: "Duree_j",
        title: T("Exposition antibiotique autour de la chirurgie", "Antibiotic exposure around surgery"),
        why: T("% des évènements exposés, jour par jour.", "% exposed per day.")
      })
    );
  return L;
}

/* ---------- Construction des traces ---------- */
/** Étapes du diagramme de flux : sources (fusion), base, critères (sous-population), données manquantes, groupes. */
function flowSteps(spec, data) {
  const out = { sources: [], main: [], groups: [], notes: [] };
  const unit = T("enregistrements", "records");
  if (spec.level === P.cible && P.fusionReport && P.mode === "fusion")
    (P.fusionReport || [])
      .filter(x => !x.ignored)
      .forEach(x =>
        out.sources.push(
          T(
            `${x.n} : ${x.rows} lignes ; ${x.found} appariées${x.miss ? `, ${x.miss} orphelines` : ""}${x.empty ? `, ${x.empty} sans identifiant` : ""}`,
            `${x.n}: ${x.rows} rows; ${x.found} matched`
          )
        )
      );
  let rows = data.rows;
  out.main.push({
    txt: T(
      `${spec.level === P.cible ? "Base d'analyse" : `Table ${spec.level}`} : ${rows.length} ${unit}`,
      `${spec.level}: ${rows.length} ${unit}`
    )
  });
  (spec.filters || []).forEach(f => {
    const keep = applyFilters(rows, [f]);
    const k = rows.length - keep.length;
    out.main[out.main.length - 1].excl = f.lab
      ? T(`Exclus : ${f.lab} (n = ${k})`, `Excluded: ${f.lab} (n = ${k})`)
      : T(
          `Exclus (critère « ${filterText(data, [f])} » non rempli) : n = ${k}`,
          `Excluded (criterion "${filterText(data, [f])}" not met): n = ${k}`
        );
    rows = keep;
    out.main.push({ txt: T(`${rows.length} ${unit} retenus`, `${rows.length} ${unit} retained`) });
  });
  if ((spec.vars || []).length) {
    const keep = rows.filter(r => spec.vars.every(v => !isMissing(r[v])));
    const k = rows.length - keep.length;
    if (k) {
      out.main[out.main.length - 1].excl = T(
        `Données manquantes (${spec.vars.map(v => vLabel(data, v)).join(", ")}) : n = ${k}`,
        `Missing data (${spec.vars.join(", ")}): n = ${k}`
      );
      rows = keep;
      out.main.push({ txt: T(`Analysés : ${rows.length} ${unit}`, `Analysed: ${rows.length} ${unit}`) });
    } else out.main[out.main.length - 1].txt += T(" (aucune donnée manquante)", " (no missing data)");
  }
  if (spec.group) {
    const G = groupsOf(data, rows, spec.group);
    const miss = rows.filter(r => G.of(r) === null).length;
    if (miss) {
      out.main[out.main.length - 1].excl = T(
        `${vLabel(data, spec.group)} non renseigné : n = ${miss}`,
        `Missing ${spec.group}: n = ${miss}`
      );
      out.main.push({ txt: T(`${rows.length - miss} ${unit}`, `${rows.length - miss} ${unit}`) });
    }
    G.lv.forEach(l => out.groups.push({ lab: `${vLabel(data, spec.group)} : ${l}`, n: `n = ${rows.filter(r => G.of(r) === l).length}` }));
  }
  out.notes.push(
    T(
      "Effectifs calculés à partir des données du projet, des critères de la sous-population (dans l'ordre) et des variables indispensables.",
      "Counts from project data, subset criteria (in order) and required variables."
    )
  );
  return out;
}
/** Pas « rond » (1, 2, 5 × 10ⁿ) pour les graduations. */
function niceStep(x) {
  if (!(x > 0)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
}
function wrapLab(t, n) {
  const w = String(t).split(/\s+/);
  const L = [""];
  w.forEach(x => {
    if ((L[L.length - 1] + " " + x).trim().length > n && L[L.length - 1]) L.push(x);
    else L[L.length - 1] = (L[L.length - 1] + " " + x).trim();
  });
  return L.slice(0, 3).join("<br>");
}
function buildFigure(spec) {
  const data = getData(spec.level || P.cible);
  const rows = applyFilters(data.rows, spec.filters);
  const o = spec.opts || {};
  const C = pal();
  const L = jLayout();
  const G =
    spec.group && !["forest", "heatmap", "timeline", "ba", "scatter", "km", "roc", "love", "psdist", "flow", "antab"].includes(spec.ftype)
      ? groupsOf(data, rows, spec.group)
      : null;
  const glev = G ? G.lv : [null];
  const sub = g => (g === null ? rows : rows.filter(r => G.of(r) === g));
  const tr = [];
  let lay = { ...L, title: { ...L.title, text: spec.title || "" } };
  const notes = [];
  const tags = new Set();
  const xl = spec.x ? vLabel(data, spec.x) + (vUnitX(data, spec.x) ? ` (${vUnitX(data, spec.x)})` : "") : "";
  switch (spec.ftype) {
    case "hist": {
      const all = rows.map(r => num(r[spec.x])).filter(isFinite);
      const bins = o.bins || S.fdBins(all);
      glev.forEach((g, i) => {
        const x = sub(g)
          .map(r => num(r[spec.x]))
          .filter(isFinite);
        tr.push({
          type: "histogram",
          x,
          name: g ?? xl,
          nbinsx: bins,
          marker: { color: C[i % C.length], line: { color: "#fff", width: 1 } },
          opacity: G ? 0.6 : 1
        });
      });
      const D = S.describe(all);
      const vline = (x, dash, txt, w = 1.3) => ({
        type: "line",
        x0: x,
        x1: x,
        yref: "paper",
        y0: 0,
        y1: 1,
        line: { color: "#000", width: w, dash }
      });
      const shapes = [],
        ann = [];
      if (o.ov_iqr)
        shapes.push({ type: "rect", x0: D.q1, x1: D.q3, yref: "paper", y0: 0, y1: 1, fillcolor: "rgba(0,0,0,0.08)", line: { width: 0 } });
      if (o.ov_ci)
        shapes.push({
          type: "rect",
          x0: D.ciLo,
          x1: D.ciHi,
          yref: "paper",
          y0: 0,
          y1: 1,
          fillcolor: "rgba(37,125,224,0.18)",
          line: { width: 0 }
        });
      if (o.ov_mean) {
        shapes.push(vline(D.mean, "solid"));
        ann.push({
          x: D.mean,
          yref: "paper",
          y: 1.02,
          text: T("moyenne", "mean") + " ",
          xanchor: "right",
          showarrow: false,
          font: { size: 9 }
        });
      }
      if (o.ov_sd) {
        shapes.push(vline(D.mean - D.sd, "dot", "", 1));
        shapes.push(vline(D.mean + D.sd, "dot", "", 1));
      }
      if (o.ov_median) {
        shapes.push(vline(D.median, "dash"));
        ann.push({
          x: D.median,
          yref: "paper",
          y: 1.02,
          text: " " + T("médiane", "median"),
          xanchor: "left",
          showarrow: false,
          font: { size: 9 }
        });
      }
      lay = {
        ...lay,
        barmode: "overlay",
        shapes,
        annotations: ann,
        xaxis: { ...L.xaxis, title: { text: xl } },
        yaxis: { ...L.yaxis, title: { text: T("Effectif", "Count") } },
        showlegend: !!G
      };
      notes.push(
        T(
          `Trait plein : moyenne (${fmtN(D.mean, 1)}) ; pointillés : ± 1 ET (${fmtN(D.sd, 1)}) ; tirets : médiane (${fmtN(D.median, 1)})`,
          `Solid: mean (${fmtN(D.mean, 1)}); dotted: ± 1 SD; dashed: median (${fmtN(D.median, 1)})`
        ) +
          (o.ov_iqr ? T(" ; zone grise : IQR", "; grey band: IQR") : "") +
          (o.ov_ci ? T(" ; zone bleue : IC 95 % de la moyenne", "; blue band: 95% CI of mean") : "") +
          T(`. Classes : règle de Freedman-Diaconis (n = ${D.n}).`, `. Bins: Freedman–Diaconis (n = ${D.n}).`)
      );
      break;
    }
    case "dist": {
      const st = o.stat || "meansd";
      const plot = o.plot || "dot";
      const groups = G ? glev : [null];
      groups.forEach((g, i) => {
        const x = sub(g)
          .map(r => num(r[spec.x]))
          .filter(isFinite);
        const D = S.describe(x);
        const name = g ?? xl;
        const col = C[i % C.length];
        if (plot === "box" || plot === "violin")
          tr.push({
            type: plot,
            y: x,
            name,
            x: x.map(() => name),
            boxpoints: o.points ? "all" : "suspectedoutliers",
            points: o.points ? "all" : "outliers",
            jitter: 0.35,
            pointpos: 0,
            marker: { color: col, size: 4, opacity: 0.55, outliercolor: "#d1495b" },
            line: { color: "#000", width: 1 },
            fillcolor: "rgba(0,0,0,0)",
            box: { visible: plot === "violin" },
            meanline: { visible: true },
            showlegend: false
          });
        else {
          let c, lo, hi;
          if (st === "medianiqr") {
            c = D.median;
            lo = D.q1;
            hi = D.q3;
          } else {
            c = D.mean;
            const e = st === "meansd" ? D.sd : st === "meansem" ? D.sem : null;
            lo = e !== null ? c - e : D.ciLo;
            hi = e !== null ? c + e : D.ciHi;
          }
          if (o.points) {
            const rng = S.rng(17 + i);
            tr.push({
              type: "scatter",
              mode: "markers",
              x: x.map(() => i + (rng() - 0.5) * 0.4),
              y: x,
              marker: { color: col, size: 4, opacity: 0.45 },
              showlegend: false,
              hoverinfo: "y"
            });
          }
          if (plot === "bar")
            tr.push({
              type: "bar",
              x: [i],
              y: [c],
              width: 0.55,
              marker: { color: col, opacity: o.points ? 0.35 : 0.9, line: { color: "#000", width: 1 } },
              error_y: { type: "data", symmetric: false, array: [hi - c], arrayminus: [c - lo], color: "#000", thickness: 1.2, width: 6 },
              showlegend: false,
              hovertemplate: `${esc(name)}: %{y:.2f}<extra></extra>`
            });
          else
            tr.push({
              type: "scatter",
              mode: "markers",
              x: [i],
              y: [c],
              marker: { color: "#000", size: 9, symbol: "diamond" },
              error_y: { type: "data", symmetric: false, array: [hi - c], arrayminus: [c - lo], color: "#000", thickness: 1.5, width: 8 },
              showlegend: false,
              hovertemplate: `${esc(name)}: %{y:.2f}<extra></extra>`
            });
        }
      });
      if (plot !== "box" && plot !== "violin")
        lay.xaxis = {
          ...L.xaxis,
          tickvals: groups.map((_, i) => i),
          ticktext: groups.map(g => g ?? ""),
          range: [-0.6, groups.length - 0.4]
        };
      lay.yaxis = { ...L.yaxis, title: { text: xl } };
      const stl = {
        meansd: T("moyenne ± ET", "mean ± SD"),
        meansem: T("moyenne ± erreur standard", "mean ± SEM"),
        meanci: T("moyenne et IC 95 %", "mean and 95% CI"),
        medianiqr: T("médiane et intervalle interquartile", "median and IQR")
      }[st];
      notes.push(
        plot === "box"
          ? T(
              "Boîtes : médiane et IQR ; moustaches : 1,5 IQR ; points rouges : valeurs atypiques.",
              "Boxes: median and IQR; whiskers: 1.5 IQR."
            )
          : plot === "violin"
            ? T("Violons : densité ; boîte intérieure : médiane et IQR.", "Violins: density; inner box: median and IQR.")
            : T(`Losanges/barres : ${stl}.`, `Diamonds/bars: ${stl}.`)
      );
      if (o.points)
        notes.push(T("Points : valeurs individuelles (dispersion horizontale aléatoire).", "Dots: individual values (random jitter)."));
      if (G && G.lv.length >= 2) {
        const gN = G.lv.map(g =>
          sub(g)
            .map(r => num(r[spec.x]))
            .filter(isFinite)
        );
        const dec = decide(true, gN);
        let tst, tn;
        if (dec.normal) {
          const mt = meanTestFor(gN);
          tst = mt;
          tn = mt.test;
          tags.add("levene");
        } else {
          tst = G.lv.length === 2 ? S.mannWhitney(gN[0], gN[1]) : S.kruskal(gN);
          tn = G.lv.length === 2 ? "mwu" : "kruskal";
        }
        tags.add(tn);
        tags.add("shapiro");
        notes.push(`${testName(tn)} : p ${fmtP(tst.p).startsWith("<") ? "" : "= "}${fmtP(tst.p)}.`);
      }
      break;
    }
    case "traj": {
      const fmt = o.format || "wide";
      const sp = {
        type: "long",
        level: spec.level,
        vars: fmt === "wide" ? spec.vars : spec.y ? [spec.y] : [],
        time: fmt === "long" ? spec.x : "",
        group: spec.group,
        filters: spec.filters,
        opts: { format: fmt, method: o.method || "auto" }
      };
      if ((fmt === "wide" && sp.vars.length < 2) || (fmt === "long" && (!sp.time || !sp.vars.length))) {
        notes.push(
          fmt === "wide"
            ? T("Cochez au moins deux colonnes de mesure (une par temps).", "Tick at least two measurement columns.")
            : T("Choisissez la variable temps et la mesure.", "Choose time and outcome.")
        );
        break;
      }
      const Ld = longData(sp, fmt === "wide" ? null : sp.vars[0]);
      const grs = Ld.G ? Ld.G.lv : [null];
      const xs = Ld.timeNum ? Ld.times.map(t => Ld.timeNum.get(t)) : Ld.times.map((_, i) => i);
      const st = o.tstat || "meanci";
      const dodge = grs.length > 1 && !Ld.timeNum ? 0.08 : 0;
      if (o.spaghetti !== false) {
        grs.forEach((g, gi) => {
          const ss = Ld.subj.filter(x => g === null || x.g === g).slice(0, 150);
          ss.forEach(x => {
            const pts = Ld.times.map((t, i) => [xs[i], x.m.get(t)]).filter(q => q[1] !== undefined && q[1] !== null);
            if (pts.length < 2) return;
            tr.push({
              type: "scatter",
              mode: "lines",
              x: pts.map(q => q[0] + (gi - (grs.length - 1) / 2) * dodge),
              y: pts.map(q => q[1]),
              line: { color: C[gi % C.length], width: 0.6 },
              opacity: 0.25,
              hoverinfo: "skip",
              showlegend: false
            });
          });
        });
      }
      grs.forEach((g, gi) => {
        const ss = Ld.subj.filter(x => g === null || x.g === g);
        const ctr = [],
          lo = [],
          hi = [],
          nn = [];
        Ld.times.forEach(t => {
          const a = ss.map(x => x.m.get(t)).filter(v => v !== undefined && v !== null);
          const D = S.describe(a);
          nn.push(a.length);
          if (Ld.bin) {
            const k = a.filter(v => v === 1).length;
            const w = S.wilson(k, a.length);
            ctr.push(a.length ? (100 * k) / a.length : null);
            lo.push(100 * w[0]);
            hi.push(100 * w[1]);
          } else if (st === "medianiqr") {
            ctr.push(D.n ? D.median : null);
            lo.push(D.q1);
            hi.push(D.q3);
          } else if (st === "meansd") {
            ctr.push(D.n ? D.mean : null);
            lo.push(D.mean - D.sd);
            hi.push(D.mean + D.sd);
          } else {
            ctr.push(D.n ? D.mean : null);
            lo.push(D.ciLo);
            hi.push(D.ciHi);
          }
        });
        tr.push({
          type: "scatter",
          mode: "lines+markers",
          name: g ?? Ld.label,
          x: xs.map(v => v + (gi - (grs.length - 1) / 2) * dodge),
          y: ctr,
          line: { color: C[gi % C.length], width: 2 },
          marker: { color: C[gi % C.length], size: 7 },
          error_y: {
            type: "data",
            symmetric: false,
            array: ctr.map((c, i) => (isFinite(hi[i]) && c !== null ? hi[i] - c : null)),
            arrayminus: ctr.map((c, i) => (isFinite(lo[i]) && c !== null ? c - lo[i] : null)),
            color: C[gi % C.length],
            thickness: 1.2,
            width: 5
          },
          text: nn.map(n => "n = " + n),
          hovertemplate: `${esc(g ?? "")} %{x} : %{y:.2f} (%{text})<extra></extra>`
        });
      });
      lay.xaxis = {
        ...L.xaxis,
        title: { text: fmt === "long" ? vLabel(Ld.data, spec.x) : T("Temps", "Time") },
        ...(Ld.timeNum ? {} : { tickvals: xs, ticktext: Ld.times, range: [-0.4, xs.length - 0.6] })
      };
      lay.yaxis = { ...L.yaxis, title: { text: Ld.bin ? `% ${Ld.ev}` : Ld.label } };
      lay.showlegend = grs.length > 1;
      notes.push(
        Ld.bin
          ? T("Points : % de sujets avec l'évènement ; barres : IC 95 % de Wilson.", "Points: % with event; bars: Wilson 95% CI.")
          : T(
              `Points : ${{ meanci: "moyenne et IC 95 %", meansd: "moyenne ± ET", medianiqr: "médiane et IQR" }[st]} à chaque temps${o.spaghetti !== false ? " ; lignes fines : profils individuels (150 premiers sujets par groupe au plus)" : ""}.`,
              `Points: ${st} per time point${o.spaghetti !== false ? "; thin lines: individual profiles" : ""}.`
            )
      );
      if (o.tests !== false) {
        const Rl = aLong(sp);
        (Rl.tests || []).forEach(x => notes.push(`${x.label} : p ${fmtP(x.p).startsWith("<") ? "" : "= "}${fmtP(x.p)}.`));
        (Rl.tags || new Set()).forEach(t => tags.add(t));
      }
      (Ld.warn || []).forEach(w => notes.push("⚠ " + w));
      break;
    }
    case "bar": {
      const vi = varInfo(data, spec.x);
      const lv = levels(
        vi.table,
        vi.col,
        rows.map(r => ({ [vi.col]: r[spec.x] }))
      );
      const pct = o.mode !== "count";
      glev.forEach((g, i) => {
        const s = sub(g).filter(r => !isMissing(r[spec.x]));
        const k = lv.map(l => s.filter(r => String(r[spec.x]) === l).length);
        const ci = k.map(v => S.wilson(v, s.length).map(x => 100 * x));
        tr.push({
          type: "bar",
          x: lv,
          y: pct ? k.map(v => (100 * v) / (s.length || 1)) : k,
          name: g ?? xl,
          marker: { color: C[i % C.length], line: { color: "#fff", width: 1 } },
          text: k.map((v, j) => (pct ? `${fmtN((100 * v) / (s.length || 1), 0)} %` : String(v))),
          textposition: "outside",
          cliponaxis: false,
          error_y:
            pct && o.ci !== false && o.barmode !== "stack"
              ? {
                  type: "data",
                  symmetric: false,
                  array: ci.map((c, j) => c[1] - (100 * k[j]) / (s.length || 1)),
                  arrayminus: ci.map((c, j) => (100 * k[j]) / (s.length || 1) - c[0]),
                  color: "#000",
                  thickness: 1,
                  width: 4
                }
              : undefined
        });
      });
      lay = {
        ...lay,
        barmode: o.barmode === "stack" ? "stack" : "group",
        xaxis: { ...L.xaxis, title: { text: xl } },
        yaxis: { ...L.yaxis, title: { text: pct ? "%" : T("Effectif", "Count") } },
        showlegend: !!G
      };
      if (pct) {
        notes.push(
          T(
            "Pourcentages sur les données disponibles ; barres d'erreur : IC 95 % de Wilson.",
            "Percentages of available data; error bars: Wilson 95% CI."
          )
        );
        tags.add("wilson");
      }
      break;
    }
    case "pie": {
      const vi = varInfo(data, spec.x);
      const lv = levels(
        vi.table,
        vi.col,
        rows.map(r => ({ [vi.col]: r[spec.x] }))
      );
      const s = rows.filter(r => !isMissing(r[spec.x]));
      tr.push({
        type: "pie",
        labels: lv,
        values: lv.map(l => s.filter(r => String(r[spec.x]) === l).length),
        hole: o.donut ? 0.5 : 0,
        marker: { colors: lv.map((_, i) => C[i % C.length]), line: { color: "#fff", width: 2 } },
        textinfo: "label+percent",
        sort: false,
        direction: "clockwise"
      });
      lay = { ...lay, showlegend: false, margin: { l: 20, r: 20, t: 40, b: 20 } };
      notes.push(
        T(
          `n = ${s.length} (données disponibles). Les camemberts se lisent mal au-delà de 5 modalités : préférez alors un diagramme en barres.`,
          `n = ${s.length}. Prefer bars beyond 5 levels.`
        )
      );
      break;
    }
    case "radar": {
      const vars = spec.vars;
      const contMode = vars.every(v => vNature(data, v) === "continue");
      glev.forEach((g, i) => {
        const s = sub(g);
        const r = vars.map(v => {
          if (contMode) {
            const all = rows.map(x => num(x[v])).filter(isFinite);
            const m = S.mean(s.map(x => num(x[v])).filter(isFinite));
            const mn = minMax(all)[0],
              mx = minMax(all)[1];
            return mx > mn ? (100 * (m - mn)) / (mx - mn) : 0;
          }
          const ml = mainLevel(data, v, rows);
          const nn = s.filter(x => !isMissing(x[v]));
          return nn.length ? (100 * nn.filter(x => String(x[v]) === ml).length) / nn.length : 0;
        });
        tr.push({
          type: "scatterpolar",
          r: [...r, r[0]],
          theta: [...vars.map(v => vLabel(data, v)), vLabel(data, vars[0])],
          name: g ?? T("Tous", "All"),
          fill: "toself",
          line: { color: C[i % C.length], width: 2 },
          fillcolor: C[i % C.length] + "22"
        });
      });
      lay = {
        ...lay,
        polar: {
          radialaxis: {
            range: [0, 100],
            ticksuffix: " %",
            tickvals: [0, 50, 100],
            tickfont: { size: 8, color: "#555" },
            angle: 90,
            tickangle: 90,
            linecolor: "#999",
            gridcolor: "#ddd",
            layer: "below traces"
          },
          angularaxis: { tickfont: { size: 9 }, linecolor: "#000" }
        },
        showlegend: true
      };
      notes.push(
        contMode
          ? T(
              "Axes : moyenne du groupe rapportée à l'étendue min–max de l'échantillon (0–100 %).",
              "Axes: group mean scaled to the sample min–max range."
            )
          : T("Axes : % de la modalité principale (Oui) parmi les données disponibles.", "Axes: % of the main level among available data.")
      );
      break;
    }
    case "alluvial": {
      if (o.amode === "sankey") {
        if (spec.vars.length < 2 || spec.vars.length > 3) {
          notes.push(
            T(
              "Diagramme standardisé : choisissez la même variable mesurée à 2 ou 3 temps, dans l'ordre (ex. mRS avant, à la sortie, à J90).",
              "Standardized diagram: choose 2 or 3 time points."
            )
          );
          break;
        }
        const SK = sankeyMasses(data, rows, spec);
        const S2 = sankeyTraces(data, spec, SK);
        tr.push(...S2.tr);
        lay = { ...lay, annotations: [...(lay.annotations || []), ...S2.ann], margin: { l: 20, r: 20, t: 60, b: 30 } };
        notes.push(...sankeyNotes(data, spec, SK));
        tags.add("sankey");
        break;
      }
      const vars = spec.vars.slice(0, 6);
      if (vars.length < 2) {
        notes.push(
          T("Choisissez de 2 à 6 variables qualitatives, dans l'ordre du parcours.", "Choose 2–6 categorical variables in order.")
        );
        break;
      }
      const colorVar = o.colorBy && vars.includes(o.colorBy) ? o.colorBy : vars[0];
      const cvLv = (() => {
        const vi = varInfo(data, colorVar);
        return levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[colorVar] }))
        );
      })();
      const miss = T("(non renseigné)", "(missing)");
      const val = (r, v) => (isMissing(r[v]) ? miss : String(r[v]));
      tr.push({
        type: "parcats",
        dimensions: vars.map(v => {
          const vi = varInfo(data, v);
          const lv = levels(
            vi.table,
            vi.col,
            rows.map(r => ({ [vi.col]: r[v] }))
          );
          const vals = rows.map(r => val(r, v));
          const ord = [...lv, ...(vals.includes(miss) ? [miss] : [])];
          return {
            label: (l => (l.length > 22 ? l.slice(0, 21) + "…" : l))(vLabel(data, v)),
            values: vals,
            categoryorder: "array",
            categoryarray: ord
          };
        }),
        line: (() => {
          const K = cvLv.length + 1;
          const cols = [...cvLv.map((_, i) => C[i % C.length]), "#bdbdbd"];
          const cs = [];
          cols.forEach((c, i) => {
            cs.push([i / K, c]);
            cs.push([(i + 1) / K, c]);
          });
          return {
            color: rows.map(r => {
              const k = cvLv.indexOf(val(r, colorVar));
              return (k < 0 ? K - 1 : k) + 0.5;
            }),
            cmin: 0,
            cmax: K,
            colorscale: cs,
            shape: "hspline"
          };
        })(),
        hoveron: "color",
        arrangement: "freeform",
        labelfont: { size: 10 },
        tickfont: { size: 9 }
      });
      lay = { ...lay, margin: { l: 90, r: 90, t: 50, b: 20 } };
      notes.push(
        T(
          `Flux colorés selon « ${vLabel(data, colorVar)} ». Les catégories peuvent être réordonnées à la souris. N = ${rows.length}.`,
          `Flows coloured by “${vLabel(data, colorVar)}”. N = ${rows.length}.`
        )
      );
      break;
    }
    case "heatmap": {
      if ((o.hmode || "row") === "sir") {
        const g = spec.x;
        const gl = (groupsOf(data, rows, g) || { lv: [] }).lv;
        const mols = spec.vars || [];
        const z = [],
          txt = [];
        gl.forEach(l => {
          const s = rows.filter(r => String(r[g]) === l);
          z.push(
            mols.map(m => {
              const t = s.map(r => String(r[m] ?? "")).filter(x => ["S", "I", "R"].includes(x));
              return t.length >= 5 ? (100 * t.filter(x => x === "R").length) / t.length : null;
            })
          );
          txt.push(
            mols.map(m => {
              const t = s.map(r => String(r[m] ?? "")).filter(x => ["S", "I", "R"].includes(x));
              return t.length >= 5 ? `${fmtN((100 * t.filter(x => x === "R").length) / t.length, 0)} %<br>n=${t.length}` : "—";
            })
          );
        });
        tr.push({
          type: "heatmap",
          z,
          x: mols.map(m => vLabel(data, m).replace(/^Sensibilité /, "")),
          y: gl,
          text: txt,
          texttemplate: "%{text}",
          colorscale: [
            [0, "#f4f8fd"],
            [1, "#0b4f9c"]
          ],
          zmin: 0,
          zmax: 100,
          colorbar: { title: { text: "% R" }, thickness: 10 },
          hoverongaps: false
        });
        notes.push(
          T(
            "% résistant parmi les isolats testés ; « — » : moins de 5 isolats testés.",
            "% resistant among tested isolates; “—”: < 5 tested."
          )
        );
      } else {
        const xi = varInfo(data, spec.x),
          yi = varInfo(data, spec.group);
        const xl2 = levels(
            xi.table,
            xi.col,
            rows.map(r => ({ [xi.col]: r[spec.x] }))
          ),
          yl = levels(
            yi.table,
            yi.col,
            rows.map(r => ({ [yi.col]: r[spec.group] }))
          );
        const z = xl2.map(a => {
          const s = rows.filter(r => String(r[spec.x]) === a && !isMissing(r[spec.group]));
          return yl.map(b => (s.length ? (100 * s.filter(r => String(r[spec.group]) === b).length) / s.length : null));
        });
        tr.push({
          type: "heatmap",
          z,
          x: yl,
          y: xl2,
          text: z.map(r => r.map(v => (v === null ? "" : fmtN(v, 0) + " %"))),
          texttemplate: "%{text}",
          colorscale: [
            [0, "#f4f8fd"],
            [1, "#0b4f9c"]
          ],
          zmin: 0,
          zmax: 100,
          colorbar: { title: { text: "%" }, thickness: 10 }
        });
        notes.push(T(`% en ligne (${vLabel(data, spec.x)}).`, `Row % (${vLabel(data, spec.x)}).`));
        lay.xaxis = { ...L.xaxis, title: { text: vLabel(data, spec.group) } };
      }
      lay.yaxis = { ...L.yaxis, autorange: "reversed", showline: false, ticks: "" };
      lay.xaxis = { ...lay.xaxis, showline: false, ticks: "", side: "bottom" };
      break;
    }
    case "scatter": {
      const G2 = spec.group ? groupsOf(data, rows, spec.group) : null;
      (G2 ? G2.lv : [null]).forEach((g, i) => {
        const s = g === null ? rows : rows.filter(r => G2.of(r) === g);
        const pts = s.map(r => [num(r[spec.x]), num(r[spec.y])]).filter(([a, b]) => isFinite(a) && isFinite(b));
        tr.push({
          type: "scatter",
          mode: "markers",
          x: pts.map(p => p[0]),
          y: pts.map(p => p[1]),
          name: g ?? "",
          marker: { color: C[i % C.length], size: 6, opacity: 0.7, line: { color: "#fff", width: 0.5 } }
        });
      });
      const pts = rows.map(r => [num(r[spec.x]), num(r[spec.y])]).filter(([a, b]) => isFinite(a) && isFinite(b));
      if (o.trend !== false && pts.length > 3) {
        const mx = S.mean(pts.map(p => p[0])),
          my = S.mean(pts.map(p => p[1]));
        const b = S.sum(pts.map(p => (p[0] - mx) * (p[1] - my))) / S.sum(pts.map(p => (p[0] - mx) ** 2));
        const xs = [...minMax(pts.map(p => p[0]))];
        tr.push({
          type: "scatter",
          mode: "lines",
          x: xs,
          y: xs.map(x => my + b * (x - mx)),
          line: { color: "#000", width: 1.5 },
          name: T("droite des moindres carrés", "least-squares line")
        });
      }
      const cr = aCorr({ type: "corr", level: spec.level, vars: [spec.x, spec.y], filters: spec.filters, opts: { method: "spearman" } });
      notes.push(T("ρ de Spearman : ", "Spearman ρ: ") + (cr.rows[1]?.c[1] || "—"));
      tags.add("spearman");
      lay = {
        ...lay,
        xaxis: { ...L.xaxis, title: { text: xl } },
        yaxis: { ...L.yaxis, title: { text: vLabel(data, spec.y) } },
        showlegend: !!G2
      };
      break;
    }
    case "ba": {
      const pr = rows.map(r => [num(r[spec.x]), num(r[spec.y])]).filter(([a, b]) => isFinite(a) && isFinite(b));
      const m = pr.map(p => (p[0] + p[1]) / 2),
        d = pr.map(p => p[0] - p[1]);
      const ba = S.blandAltman(
        pr.map(p => p[0]),
        pr.map(p => p[1])
      );
      tr.push({ type: "scatter", mode: "markers", x: m, y: d, marker: { color: C[0], size: 6, opacity: 0.7 }, showlegend: false });
      const hl = (y, dash) => ({ type: "line", xref: "paper", x0: 0, x1: 1, y0: y, y1: y, line: { color: "#000", width: 1.2, dash } });
      lay = {
        ...lay,
        shapes: [hl(ba.bias, "solid"), hl(ba.loaLo, "dash"), hl(ba.loaHi, "dash")],
        xaxis: { ...L.xaxis, title: { text: T("Moyenne des deux mesures", "Mean of both measures") } },
        yaxis: { ...L.yaxis, title: { text: `${vLabel(data, spec.x)} − ${vLabel(data, spec.y)}` } }
      };
      notes.push(
        T(
          `Biais ${fmtN(ba.bias, 2)} ; limites d'agrément à 95 % ${fmtN(ba.loaLo, 2)} à ${fmtN(ba.loaHi, 2)} (n = ${ba.n}).`,
          `Bias ${fmtN(ba.bias, 2)}; 95% limits of agreement ${fmtN(ba.loaLo, 2)} to ${fmtN(ba.loaHi, 2)} (n = ${ba.n}).`
        )
      );
      tags.add("bland_altman");
      break;
    }
    case "forest": {
      const R = aLogit({ type: "logit", level: spec.level, group: spec.group, vars: spec.vars, filters: spec.filters, opts: spec.opts });
      const F = (R.forest || []).filter(f => isFinite(f.or) && isFinite(f.lo) && isFinite(f.hi));
      const y = F.map((_, i) => F.length - i);
      tr.push({
        type: "scatter",
        mode: "markers",
        x: F.map(f => f.or),
        y,
        marker: { color: "#000", size: 8, symbol: "square" },
        error_x: {
          type: "data",
          symmetric: false,
          array: F.map(f => f.hi - f.or),
          arrayminus: F.map(f => f.or - f.lo),
          color: "#000",
          thickness: 1.2,
          width: 0
        },
        showlegend: false,
        hovertemplate: "OR %{x:.2f}<extra></extra>"
      });
      lay = {
        ...lay,
        xaxis: {
          ...L.xaxis,
          type: "log",
          title: { text: T("Rapport de cotes brut (IC 95 %, échelle log)", "Crude odds ratio (95% CI, log scale)") }
        },
        yaxis: { ...L.yaxis, tickvals: y, ticktext: F.map(f => f.name), showline: false, ticks: "" },
        shapes: [{ type: "line", x0: 1, x1: 1, yref: "paper", y0: 0, y1: 1, line: { color: "#000", width: 1, dash: "dash" } }],
        margin: { ...L.margin, l: 200 }
      };
      notes.push(
        T(
          `Issue : ${vLabel(data, spec.group)}. Régression logistique univariée, IC de Wald.`,
          `Outcome: ${vLabel(data, spec.group)}. Univariable logistic regression, Wald CI.`
        )
      );
      tags.add("logit");
      break;
    }
    case "km": {
      const SD = survData(spec, data, rows);
      const KG = spec.group ? groupsOf(data, rows, spec.group) : null;
      const lv = KG ? KG.lv : [null];
      const ok = SD.time.map((t, i) => isFinite(t) && (SD.status[i] === 0 || SD.status[i] === 1) && (!KG || KG.of(rows[i]) !== null));
      const cum = o.kmscale === "cuminc";
      const k100 = o.kmpct !== false ? 100 : 1;
      const tf = v => (cum ? 1 - v : v) * k100;
      const tmax = Math.max(0, ...SD.time.filter((t, i) => ok[i]));
      const fits = [];
      lv.forEach((g, i) => {
        const idx = SD.time.map((_, j) => j).filter(j => ok[j] && (g === null || KG.of(rows[j]) === g));
        const f = M.km(
          idx.map(j => SD.time[j]),
          idx.map(j => SD.status[j])
        );
        fits.push({ g, f, idx });
        const col = C[i % C.length];
        const xs = [0, ...f.time],
          ys = [1, ...f.surv].map(tf);
        const nm = g ?? T("Ensemble", "All");
        if (o.kmci) {
          const lo = [1, ...f.lower].map(v => (isFinite(v) ? tf(v) : null)),
            hi = [1, ...f.upper].map(v => (isFinite(v) ? tf(v) : null));
          tr.push({
            type: "scatter",
            mode: "lines",
            x: xs,
            y: cum ? lo : hi,
            line: { shape: "hv", width: 0 },
            showlegend: false,
            hoverinfo: "skip",
            connectgaps: false
          });
          tr.push({
            type: "scatter",
            mode: "lines",
            x: xs,
            y: cum ? hi : lo,
            line: { shape: "hv", width: 0 },
            fill: "tonexty",
            fillcolor: col + "33",
            showlegend: false,
            hoverinfo: "skip",
            connectgaps: false
          });
        }
        tr.push({
          type: "scatter",
          mode: "lines",
          x: xs,
          y: ys,
          name: nm,
          line: { shape: "hv", color: col, width: 1.6 },
          hovertemplate: `${nm}<br>t = %{x}<br>%{y:.1f}<extra></extra>`
        });
        if (o.kmcens !== false) {
          const ct = [],
            cy = [];
          f.time.forEach((t, j) => {
            if (f.ncens[j]) {
              ct.push(t);
              cy.push(tf(f.surv[j]));
            }
          });
          if (ct.length)
            tr.push({
              type: "scatter",
              mode: "markers",
              x: ct,
              y: cy,
              marker: { symbol: "line-ns-open", size: 7, color: col, line: { width: 1.2, color: col } },
              showlegend: false,
              hoverinfo: "skip"
            });
        }
      });
      const step = niceStep(tmax / 5);
      const ticks = [];
      for (let t = 0; t <= tmax + 1e-9; t += step) ticks.push(+t.toFixed(6));
      const ul = SD.unitLab ? ` (${SD.unitLab})` : "";
      lay = {
        ...lay,
        xaxis: {
          ...L.xaxis,
          range: [0, tmax * 1.02 || 1],
          tickvals: ticks,
          title: { text: (o.xlab || T("Temps depuis l'inclusion", "Time since inclusion")) + ul }
        },
        legend: {
          x: 0.02,
          xanchor: "left",
          y: cum ? 0.98 : 0.02,
          yanchor: cum ? "top" : "bottom",
          orientation: "v",
          bgcolor: "rgba(255,255,255,0.7)",
          traceorder: "normal",
          font: { size: 9 }
        },
        yaxis: {
          ...L.yaxis,
          range: [0, 1.02 * k100],
          title: {
            text: cum
              ? T("Incidence cumulée", "Cumulative incidence") + (k100 === 100 ? " (%)" : "")
              : T("Probabilité de survie", "Survival probability") + (k100 === 100 ? " (%)" : "")
          }
        }
      };
      const ann = [];
      if (o.kmrisk !== false) {
        const nb = lv.length;
        const rowH = 14;
        lay.margin = { ...L.margin, b: 74 + rowH * (nb + 1), l: Math.max(L.margin.l, KG ? 90 : 56) };
        ann.push({
          xref: "paper",
          yref: "paper",
          x: 0,
          y: 0,
          yshift: -62,
          xanchor: "left",
          xshift: -Math.max(L.margin.l, KG ? 90 : 56) + 4,
          text: `<b>${T("Effectifs à risque", "Number at risk")}</b>`,
          showarrow: false,
          font: { size: 9 },
          align: "right"
        });
        fits.forEach((F, i) => {
          const nr = M.atRisk(
            F.idx.map(j => SD.time[j]),
            F.idx.map(j => SD.status[j]),
            ticks
          );
          ann.push({
            xref: "paper",
            yref: "paper",
            x: 0,
            y: 0,
            yshift: -62 - rowH * (i + 1),
            xanchor: "right",
            xshift: -8,
            text: esc(String(F.g ?? T("Ensemble", "All"))).slice(0, 18),
            showarrow: false,
            font: { size: 9, color: C[i % C.length] }
          });
          ticks.forEach((t, j) =>
            ann.push({
              xref: "x",
              yref: "paper",
              x: t,
              y: 0,
              yshift: -62 - rowH * (i + 1),
              text: String(nr[j]),
              showarrow: false,
              font: { size: 9 }
            })
          );
        });
        lay.height =
          Math.round(Math.round(((SIZES[o.size || "1.5"] || SIZES["1.5"])[0] / 25.4) * 96) * (o.ratio || 0.72)) + rowH * (nb + 1);
      }
      if (KG && lv.length >= 2 && o.kmp !== false) {
        const idx = SD.time.map((_, j) => j).filter(j => ok[j]);
        const lr = M.logrank(
          idx.map(j => SD.time[j]),
          idx.map(j => SD.status[j]),
          idx.map(j => KG.of(rows[j]))
        );
        ann.push({
          xref: "paper",
          yref: "paper",
          x: 0.98,
          y: cum ? 0.98 : 0.02,
          xanchor: "right",
          yanchor: cum ? "top" : "bottom",
          text: T("Log-rank : ", "Log-rank: ") + pEq(lr.p),
          showarrow: false,
          font: { size: 10 }
        });
        tags.add("logrank");
        notes.push(
          T(
            `Test du log-rank : χ²(${lr.df}) = ${fmtN(lr.chi2, 2)}, ${pEq(lr.p)}.`,
            `Log-rank test: χ²(${lr.df}) = ${fmtN(lr.chi2, 2)}, ${pEq(lr.p)}.`
          )
        );
      }
      lay.annotations = ann;
      tags.add("km");
      notes.push(
        T(
          `Courbes de Kaplan-Meier${o.kmci ? " (zones : IC 95 %)" : ""} ; traits verticaux : censures. Évènement : ${SD.stLabel} = ${SD.ev} ; ${fits.reduce((s2, F) => s2 + F.f.n, 0)} sujets, ${fits.reduce((s2, F) => s2 + F.f.events, 0)} évènements.${SD.H ? ` Suivi tronqué à ${fmtN(SD.H, 0)}${SD.unitLab ? " " + SD.unitLab : ""}.` : ""}`,
          `Kaplan–Meier curves${o.kmci ? " (bands: 95% CI)" : ""}; ticks: censored. Event: ${SD.stLabel} = ${SD.ev}; ${fits.reduce((s2, F) => s2 + F.f.n, 0)} subjects, ${fits.reduce((s2, F) => s2 + F.f.events, 0)} events.`
        )
      );
      break;
    }
    case "roc": {
      const { ev, y } = rocData(spec, data, rows);
      const pct = o.rocpct ? 100 : 1;
      spec.vars.forEach((v, i) => {
        const f = M.roc(
          rows.map(r => num(r[v])),
          y,
          o.dir || "auto"
        );
        if (f.error) return;
        const col = C[i % C.length];
        const pts = f.pts.map(p => [1 - p.sp, p.se]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        tr.push({
          type: "scatter",
          mode: "lines",
          x: pts.map(p => p[0] * pct),
          y: pts.map(p => p[1] * pct),
          name: `${vLabel(data, v)} (AUC ${fmtN(f.auc, 2)} [${fmtN(f.ciLo, 2)} ; ${fmtN(f.ciHi, 2)}])`,
          line: { color: col, width: 1.6, shape: "hv" },
          hovertemplate: "1 − Sp %{x:.2f}<br>Se %{y:.2f}<extra></extra>"
        });
        if (o.rocbest !== false && f.best)
          tr.push({
            type: "scatter",
            mode: "markers+text",
            x: [(1 - f.best.sp) * pct],
            y: [f.best.se * pct],
            marker: { color: col, size: 7, symbol: "circle-open", line: { width: 1.5, color: col } },
            text: [`${f.dir === "lower" ? "≤" : "≥"} ${fmtN(f.best.t, o.dec ?? 2)}`],
            textposition: "bottom right",
            textfont: { size: 9, color: col },
            showlegend: false,
            hoverinfo: "skip"
          });
        notes.push(
          T(
            `${vLabel(data, v)} : AUC ${fmtN(f.auc, 2)} [IC 95 % ${fmtN(f.ciLo, 2)} ; ${fmtN(f.ciHi, 2)}] (DeLong) ; ${f.n1} malades, ${f.n0} non-malades${f.best ? ` ; seuil de Youden ${f.dir === "lower" ? "≤" : "≥"} ${fmtN(f.best.t, o.dec ?? 2)} (Se ${fmtN(100 * f.best.se, 1)} %, Sp ${fmtN(100 * f.best.sp, 1)} %)` : ""}.`,
            `${vLabel(data, v)}: AUC ${fmtN(f.auc, 2)} [${fmtN(f.ciLo, 2)}; ${fmtN(f.ciHi, 2)}] (DeLong).`
          )
        );
      });
      const ax = t => ({ ...L.xaxis, range: [0, 1.0 * pct], title: { text: t }, constrain: "domain" });
      lay = {
        ...lay,
        xaxis: ax(T("1 − spécificité", "1 − specificity") + (pct === 100 ? " (%)" : "")),
        yaxis: { ...ax(T("Sensibilité", "Sensitivity") + (pct === 100 ? " (%)" : "")), scaleanchor: "x", scaleratio: 1 },
        shapes: [{ type: "line", x0: 0, y0: 0, x1: pct, y1: pct, line: { color: "#999", width: 1, dash: "dot" } }],
        legend: { x: 0.98, xanchor: "right", y: 0.02, yanchor: "bottom", bgcolor: "rgba(255,255,255,0.8)", font: { size: 9 } }
      };
      const Wr = Math.round(((SIZES[o.size || "1.5"] || SIZES["1.5"])[0] / 25.4) * 96);
      lay.height = Math.round(Wr * 0.92);
      notes.push(
        T(
          `Référence : ${vLabel(data, spec.group)} = ${ev}. Ligne pointillée : test non informatif (AUC = 0,5)${o.rocbest !== false ? " ; cercles : seuil de Youden" : ""}.`,
          `Reference: ${vLabel(data, spec.group)} = ${ev}. Dotted line: AUC = 0.5${o.rocbest !== false ? "; circles: Youden cut-off" : ""}.`
        )
      );
      tags.add("roc");
      break;
    }
    case "antab": {
      if (!spec.an) {
        notes.push(
          T(
            "Créez cette figure depuis le résultat d'une analyse (bouton « Envoyer aux figures »).",
            "Create this figure from an analysis result."
          )
        );
        break;
      }
      const R0 = runAnalysis({ ...spec.an, filters: spec.filters && spec.filters.length ? spec.filters : spec.an.filters });
      if (R0.error) {
        notes.push(R0.error);
        break;
      }
      const PL = (R0.plots || [])[o.plot || 0];
      if (!PL) {
        notes.push(T("Figure non disponible pour ce résultat.", "No figure for this result."));
        break;
      }
      PL.traces.forEach(t2 => tr.push(t2));
      lay = {
        ...lay,
        ...PL.layout,
        xaxis: { ...L.xaxis, ...(PL.layout.xaxis || {}) },
        yaxis: { ...L.yaxis, ...(PL.layout.yaxis || {}) },
        margin: { ...L.margin, ...(PL.layout.margin || {}) },
        legend: { ...L.legend }
      };
      if (PL.layout.height) lay.height = PL.layout.height;
      notes.push(R0.notes[0] || "");
      (R0.tags || []).forEach(x => tags.add(x));
      break;
    }
    case "love": {
      const R0 = aPS({ type: "ps", level: spec.level, group: spec.group, vars: spec.vars, filters: spec.filters, opts: spec.opts });
      let B = R0.balance || [];
      if ((spec.opts || {}).lgroup) {
        const M0 = new Map();
        B.forEach(b => {
          const k = b.v ? vLabel(data, b.v) : String(b.name).split(/ = | : /)[0];
          const c = M0.get(k);
          if (!c) M0.set(k, { name: k, before: Math.abs(b.before), after: Math.abs(b.after) });
          else {
            c.before = Math.max(c.before, Math.abs(b.before));
            c.after = Math.max(c.after, Math.abs(b.after));
          }
        });
        B = [...M0.values()];
        notes.push(T("Modalités d'une même variable regroupées : DMS maximale.", "Levels of a variable grouped: maximum SMD."));
      }
      const yy = B.map((_, i) => B.length - i);
      if (R0.error) notes.push(R0.error);
      tr.push({
        type: "scatter",
        mode: "markers",
        x: B.map(b => Math.abs(b.before)),
        y: yy,
        name: T("avant", "before"),
        marker: { symbol: "circle-open", size: 8, color: C[1], line: { width: 1.5, color: C[1] } },
        hovertemplate: "%{x:.3f}<extra></extra>"
      });
      tr.push({
        type: "scatter",
        mode: "markers",
        x: B.map(b => Math.abs(b.after)),
        y: yy,
        name: T("après", "after"),
        marker: { symbol: "circle", size: 8, color: C[0] },
        hovertemplate: "%{x:.3f}<extra></extra>"
      });
      lay = {
        ...lay,
        xaxis: {
          ...L.xaxis,
          rangemode: "tozero",
          title: { text: T("Différence moyenne standardisée (valeur absolue)", "Absolute standardized mean difference") }
        },
        yaxis: { ...L.yaxis, tickvals: yy, ticktext: B.map(b => b.name), showline: false, ticks: "" },
        shapes: [{ type: "line", x0: 0.1, x1: 0.1, yref: "paper", y0: 0, y1: 1, line: { color: "#000", width: 1, dash: "dash" } }],
        margin: { ...L.margin, l: 200 },
        legend: { ...L.legend },
        height: Math.max(L.height || 420, 14 * B.length + 140)
      };
      notes.push(
        T(
          `Exposition : ${vLabel(data, spec.group)}. ${PSMETH[(spec.opts || {}).method || "match"]}. Ligne pointillée : seuil de 0,1.`,
          `Exposure: ${vLabel(data, spec.group)}. ${PSMETH[(spec.opts || {}).method || "match"]}. Dashed line: 0.1 threshold.`
        )
      );
      tags.add("ps_" + ((spec.opts || {}).method || "match"));
      break;
    }
    case "psdist": {
      const R0 = aPS({ type: "ps", level: spec.level, group: spec.group, vars: spec.vars, filters: spec.filters, opts: spec.opts });
      if (R0.error) {
        notes.push(R0.error);
        break;
      }
      const V = R0._psvals;
      const B = 20;
      const bin = v => Math.min(B - 1, Math.floor(v * B));
      const hist = (g, wt) => {
        const h = new Array(B).fill(0);
        V.ps.forEach((p, i) => {
          if (V.t[i] === g) h[bin(p)] += wt ? V.w[i] : 1;
        });
        return h;
      };
      const xs = Array.from({ length: B }, (_, k) => (k + 0.5) / B);
      const meth = (spec.opts || {}).method || "match";
      const wOn = !["adjust", "aipw"].includes(meth);
      tr.push({
        type: "bar",
        x: xs,
        y: hist(1),
        name: T("exposés", "exposed"),
        marker: { color: C[0], opacity: wOn ? 0.35 : 0.8 },
        width: 1 / B,
        hovertemplate: "%{y:.0f}<extra></extra>"
      });
      tr.push({
        type: "bar",
        x: xs,
        y: hist(0).map(v => -v),
        name: T("non exposés", "unexposed"),
        marker: { color: C[1], opacity: wOn ? 0.35 : 0.8 },
        width: 1 / B,
        hovertemplate: "%{y:.0f}<extra></extra>"
      });
      if (wOn) {
        tr.push({
          type: "scatter",
          mode: "lines",
          line: { shape: "hvh", color: C[0], width: 2 },
          x: xs,
          y: hist(1, true),
          name: T("exposés, pondérés", "exposed, weighted")
        });
        tr.push({
          type: "scatter",
          mode: "lines",
          line: { shape: "hvh", color: C[1], width: 2 },
          x: xs,
          y: hist(0, true).map(v => -v),
          name: T("non exposés, pondérés", "unexposed, weighted")
        });
      }
      lay = {
        ...lay,
        barmode: "overlay",
        xaxis: { ...L.xaxis, range: [0, 1], title: { text: T("Score de propension", "Propensity score") } },
        yaxis: {
          ...L.yaxis,
          title: { text: T("Effectif (exposés ↑, non exposés ↓)", "Count (exposed ↑, unexposed ↓)") },
          ...(() => {
            const mx = Math.max(1, ...tr.flatMap(t => t.y.map(Math.abs)));
            const raw = mx / 3,
              p10 = Math.pow(10, Math.floor(Math.log10(raw)));
            const st = [1, 2, 5, 10].map(k => k * p10).find(v => v >= raw) || raw;
            const tv = [];
            for (let v = -Math.ceil(mx / st) * st; v <= mx + 1e-9; v += st) tv.push(+v.toFixed(10));
            return { tickvals: tv, ticktext: tv.map(v => fmtN(Math.abs(v), 0)) };
          })()
        },
        legend: { ...L.legend }
      };
      notes.push(
        T(
          `Exposition : ${vLabel(data, spec.group)}. ${PSMETH[meth]}. Barres : effectifs bruts ; lignes : effectifs pondérés. Un bon recouvrement se traduit par des distributions qui se chevauchent sur tout l'intervalle.`,
          `Exposure: ${vLabel(data, spec.group)}. ${PSMETH[meth]}. Bars: raw counts; lines: weighted counts.`
        )
      );
      tags.add("ps_" + meth);
      break;
    }
    case "flow": {
      const F = flowSteps(spec, data);
      const sh = [],
        an = [];
      const wrapAll = (t, n) => {
        const L2 = [""];
        String(t)
          .split(/\s+/)
          .forEach(x => {
            if ((L2[L2.length - 1] + " " + x).trim().length > n && L2[L2.length - 1]) L2.push(x);
            else L2[L2.length - 1] = (L2[L2.length - 1] + " " + x).trim();
          });
        return L2;
      };
      const box = (x, y, w, lines, main) => {
        const h = 4 + lines.length * 4.2;
        sh.push({
          type: "rect",
          x0: x - w / 2,
          x1: x + w / 2,
          y0: y - h / 2,
          y1: y + h / 2,
          line: { color: "#000", width: 1 },
          fillcolor: main ? "#fff" : "#f2f2f2"
        });
        an.push({ x, y, text: lines.map(esc).join("<br>"), showarrow: false, font: { size: 9 }, align: "center" });
        return h;
      };
      const arrow = (x0, y0, x1, y1) =>
        an.push({
          x: x1,
          y: y1,
          ax: x0,
          ay: y0,
          axref: "x",
          ayref: "y",
          xref: "x",
          yref: "y",
          text: "",
          showarrow: true,
          arrowhead: 2,
          arrowsize: 1,
          arrowwidth: 1,
          arrowcolor: "#000"
        });
      const xm = 32,
        xs = 76,
        wm = 44,
        ws = 40,
        gap = 7;
      let y = 0;
      if (F.sources.length) {
        const n = F.sources.length;
        const w = Math.min(30, 96 / n - 2);
        let hmax = 0;
        const xsrc = F.sources.map((_, i) => 50 + (i - (n - 1) / 2) * (w + 2));
        F.sources.forEach((s2, i) => {
          hmax = Math.max(hmax, 4 + wrapAll(s2, Math.round(w * 0.9)).length * 4.2);
        });
        F.sources.forEach((s2, i) => box(xsrc[i], y, w, wrapAll(s2, Math.round(w * 0.9)), true));
        const yb = y - hmax / 2;
        y -= hmax + gap * 2;
        const h0 = 4 + wrapAll(F.main[0].txt, 36).length * 4.2;
        xsrc.forEach(x => arrow(x, yb, xm, y + h0 / 2));
      }
      F.main.forEach((m, i) => {
        const h = box(xm, y, wm, wrapAll(m.txt, 36), true);
        const last = i === F.main.length - 1;
        if (!last) {
          const hn = 4 + wrapAll(F.main[i + 1].txt, 36).length * 4.2;
          const he = m.excl ? 4 + wrapAll(m.excl, 34).length * 4.2 : 0;
          const step = Math.max(h / 2 + hn / 2 + gap * 2, h / 2 + he + gap + hn / 2);
          const ny = y - step;
          if (m.excl) {
            const ye = y - h / 2 - (step - h / 2 - hn / 2) / 2;
            box(xs, ye, ws, wrapAll(m.excl, 34), false);
            sh.push({ type: "line", x0: xm, x1: xm, y0: y - h / 2, y1: ny + hn / 2, line: { color: "#000", width: 1 } });
            arrow(xm, ye, xs - ws / 2, ye);
          }
          arrow(xm, y - h / 2, xm, ny + hn / 2);
          y = ny;
        } else if (F.groups.length) {
          const n = F.groups.length;
          const w = Math.min(30, 96 / n - 2);
          const ny = y - h / 2 - gap * 2 - 7;
          F.groups.forEach((g, k) => {
            const x = 50 + (k - (n - 1) / 2) * (w + 2);
            const hg = box(x, ny, w, [...wrapAll(g.lab, Math.round(w * 0.9)), g.n], true);
            arrow(xm, y - h / 2, x, ny + hg / 2);
          });
          y = ny;
        }
      });
      const ymin = y - 14;
      lay = {
        ...lay,
        xaxis: { visible: false, range: [0, 100], fixedrange: true },
        yaxis: { visible: false, range: [ymin, 12], fixedrange: true },
        shapes: sh,
        annotations: an,
        margin: { l: 8, r: 8, t: 34, b: 8 },
        showlegend: false
      };
      const Wf = Math.round(((SIZES[o.size || "1.5"] || SIZES["1.5"])[0] / 25.4) * 96);
      lay.height = Math.round(Math.max(220, (((12 - ymin) * Wf) / 100) * 0.75));
      tr.push({ type: "scatter", x: [0], y: [0], mode: "markers", marker: { opacity: 0 }, hoverinfo: "skip" });
      notes.push(...F.notes);
      tags.add("flow");
      break;
    }
    case "upset": {
      const vars = spec.vars;
      const combos = new Map();
      rows.forEach(r => {
        const k = vars.filter(v => String(r[v]) === mainLevel(data, v, rows));
        if (k.length) combos.set(k.join("|"), (combos.get(k.join("|")) || 0) + 1);
      });
      const top = [...combos.entries()].sort((a, b) => b[1] - a[1]).slice(0, o.top || 12);
      const xs = top.map((_, i) => i);
      tr.push({
        type: "bar",
        x: xs,
        y: top.map(t => t[1]),
        marker: { color: C[0] },
        text: top.map(t => String(t[1])),
        textposition: "outside",
        cliponaxis: false,
        yaxis: "y",
        showlegend: false,
        hovertemplate: "%{y}<extra></extra>"
      });
      vars.forEach((v, j) => {
        tr.push({
          type: "scatter",
          mode: "markers",
          x: xs,
          y: xs.map(() => j),
          yaxis: "y2",
          marker: { size: 9, color: top.map(t => (t[0].split("|").includes(v) ? "#000" : "#e0e0e0")) },
          showlegend: false,
          hoverinfo: "skip"
        });
      });
      top.forEach((t, i) => {
        const ys = t[0].split("|").map(v => vars.indexOf(v));
        if (ys.length > 1)
          tr.push({
            type: "scatter",
            mode: "lines",
            x: [i, i],
            y: [Math.min(...ys), Math.max(...ys)],
            yaxis: "y2",
            line: { color: "#000", width: 2 },
            showlegend: false,
            hoverinfo: "skip"
          });
      });
      lay = {
        ...lay,
        xaxis: { ...L.xaxis, showticklabels: false, showline: false, ticks: "" },
        yaxis: { ...L.yaxis, domain: [0.45, 1], title: { text: T("Effectif", "Count") } },
        yaxis2: {
          ...L.yaxis,
          domain: [0, 0.4],
          tickvals: vars.map((_, j) => j),
          ticktext: vars.map(v => vLabel(data, v)),
          showline: false,
          ticks: "",
          autorange: "reversed"
        },
        margin: { ...L.margin, l: 150 }
      };
      notes.push(
        T(
          "Barres : nombre d'évènements présentant exactement la combinaison marquée en noir.",
          "Bars: events with exactly the combination marked in black."
        )
      );
      break;
    }
    case "missmap": {
      const vars = (spec.vars.length ? spec.vars : data.vars.map(v => v.id)).slice(0, 150);
      const rs = rows.slice(0, 1500);
      tr.push({
        type: "heatmap",
        z: vars.map(v => rs.map(r => (isMissing(r[v]) ? 1 : 0))),
        y: vars,
        x: rs.map((_, i) => i + 1),
        colorscale: [
          [0, "#257de0"],
          [0.5, "#257de0"],
          [0.5, "#f1f1f1"],
          [1, "#f1f1f1"]
        ],
        showscale: false,
        hovertemplate: "%{y} · " + T("ligne", "row") + " %{x}<extra></extra>"
      });
      lay = {
        ...lay,
        xaxis: { ...L.xaxis, title: { text: T("Lignes", "Rows") }, showline: false },
        yaxis: { ...L.yaxis, tickfont: { size: 7 }, autorange: "reversed", showline: false, ticks: "" },
        margin: { ...L.margin, l: 170 },
        height: Math.max(300, 9 * vars.length + 80)
      };
      notes.push(T("Bleu : renseigné ; gris clair : manquant.", "Blue: present; light grey: missing."));
      break;
    }
    case "timeline": {
      const g = spec.group;
      const gl = g ? (groupsOf(data, rows, g) || { lv: [] }).lv.slice(0, 7) : [];
      const keys = new Set(P.tables[P.cible].rows.map(r => r[P.cle]));
      const days = Array.from({ length: (o.dmax ?? 14) - (o.dmin ?? -2) + 1 }, (_, i) => (o.dmin ?? -2) + i);
      gl.forEach((l, i) => {
        const s = rows.filter(r => String(r[g]) === l);
        tr.push({
          type: "scatter",
          mode: "lines+markers",
          x: days,
          y: days.map(
            d =>
              (100 *
                new Set(s.filter(r => num(r[spec.x]) <= 24 * (d + 1) && num(r[spec.x]) + 24 * num(r[spec.y]) >= 24 * d).map(r => r[P.cle]))
                  .size) /
              keys.size
          ),
          name: l,
          line: { color: C[i % C.length], width: 2 },
          marker: { size: 4 }
        });
      });
      lay = {
        ...lay,
        xaxis: { ...L.xaxis, title: { text: T("Jour relatif à la référence (T0)", "Day relative to T0") }, dtick: 2 },
        yaxis: { ...L.yaxis, title: { text: T(`% des ${keys.size} évènements`, `% of ${keys.size} events`) } },
        shapes: [{ type: "line", x0: 0, x1: 0, yref: "paper", y0: 0, y1: 1, line: { color: "#000", width: 1, dash: "dash" } }]
      };
      notes.push(T("Proportion d'évènements exposés chaque jour (début et durée de chaque ligne).", "Share of events exposed each day."));
      break;
    }
  }
  const f = spec.filters && spec.filters.length ? filterText(data, spec.filters) : "";
  if (f) {
    notes.push(T("Sous-population : ", "Subset: ") + f);
    tags.add("filter");
  }
  if (spec.ftype === "alluvial") lay.margin = { ...lay.margin, t: 86, l: 20, r: 20 };
  if (spec.ftype === "timeline") {
    lay.legend = { orientation: "v", x: 1.02, y: 1, xanchor: "left", font: { size: 9 } };
    lay.margin = { ...lay.margin, r: 150 };
  }
  const hasData = tr.some(
    t =>
      (t.x && t.x.some(v => v !== null && v !== undefined && (typeof v !== "number" || isFinite(v))) && t.type !== "scatter") ||
      (t.type === "scatter" &&
        t.x &&
        t.y &&
        t.x.some(
          (v, i) =>
            v !== null &&
            v !== undefined &&
            (typeof v !== "number" || isFinite(v)) &&
            t.y[i] !== null &&
            t.y[i] !== undefined &&
            (typeof t.y[i] !== "number" || isFinite(t.y[i]))
        )) ||
      (t.y && t.y.length && t.type !== "scatter") ||
      (t.values && t.values.length) ||
      (t.z && t.z.length) ||
      (t.r && t.r.some(isFinite)) ||
      (t.dimensions && t.dimensions.length && t.dimensions[0].values.length) ||
      (t.type === "sankey" && t.link && t.link.value && t.link.value.some(v => v > 0))
  );
  if (!hasData) {
    lay.annotations = [
      ...(lay.annotations || []),
      {
        text:
          T("Aucune donnée disponible pour ces variables", "No data available for these variables") +
          (rows.length ? "" : T(" (sous-population vide)", " (empty subset)")),
        xref: "paper",
        yref: "paper",
        x: 0.5,
        y: 0.5,
        showarrow: false,
        font: { size: 12, color: "#777" }
      }
    ];
    lay.xaxis = { ...lay.xaxis, visible: false };
    lay.yaxis = { ...lay.yaxis, visible: false };
    lay.shapes = [];
    notes.unshift(
      T(
        "⚠ Aucune donnée : vérifiez que les variables choisies sont renseignées (onglet Explorateur).",
        "⚠ No data: check that the chosen variables are filled."
      )
    );
  }
  const mm = (SIZES[o.size || "1.5"] || SIZES["1.5"])[0];
  const W = Math.round((mm / 25.4) * 96);
  lay.width = W;
  lay.height = lay.height || Math.round(W * (o.ratio || 0.72));
  if (spec.ftype === "alluvial") {
    lay.width = Math.max(lay.width, Math.round((174 / 25.4) * 96));
    lay.height = Math.max(lay.height, 420);
  }
  return { traces: tr, layout: dlMark(lay), notes, tags, n: rows.length };
}
async function figImage(spec, fmt = "png") {
  const fig = buildFigure(spec);
  const tmp = document.createElement("div");
  tmp.style.cssText = "position:fixed;left:-9999px;top:0";
  document.body.appendChild(tmp);
  await Plotly.newPlot(tmp, fig.traces, fig.layout, { staticPlot: true });
  const url = await Plotly.toImage(tmp, {
    format: fmt,
    width: fig.layout.width,
    height: fig.layout.height,
    scale: fmt === "png" ? 300 / 96 : 1
  });
  Plotly.purge(tmp);
  tmp.remove();
  return { url, fig };
}
const dataURLtoBlob = u => {
  if (u.startsWith("data:image/svg+xml,")) return new Blob([decodeURIComponent(u.split(",")[1])], { type: "image/svg+xml" });
  const [h, b] = u.split(",");
  const bin = atob(b);
  const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: h.slice(5).split(";")[0] });
};

/* ---------- Écran des figures ---------- */
const FG = { spec: null };
RESET_HOOKS.push(() => {
  FG.spec = null;
});
function renderFigures() {
  const host = $("#v-figures");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const props = figProposals();
  if (!FG.spec || (FG.spec.ftype !== "manual" && !P.tables[FG.spec.level]))
    FG.spec = props[0] ? JSON.parse(JSON.stringify(props[0])) : defaultFig("hist");
  purgePlots(host);
  host.innerHTML = `<div class="an"><aside class="an-opt"><h3>${T("Figure", "Figure")}</h3><select id="fg-type">${Object.entries(FIGS)
    .map(([k, v]) => `<option value="${k}" ${FG.spec.ftype === k ? "selected" : ""}>${esc(v)}</option>`)
    .join("")}</select>
    <div id="fg-form"></div><details class="props" open><summary>${T("Figures proposées", "Suggested figures")} (${props.length})</summary>${props.map((p, i) => `<button class="prop" data-p="${i}"><b>${esc(p.title)}</b><span>${esc(p.why || "")}</span></button>`).join("")}</details>
    <details class="props"><summary>${T("Ajouter une figure manuelle (image)", "Add a manual figure (image)")}</summary><label>${T("Titre", "Title")}<input id="mf-t"></label><label>${T("Légende", "Caption")}<textarea id="mf-c" rows="2"></textarea></label><label class="btn sm" tabindex="0" role="button">${T("Choisir une image (PNG, JPG, SVG)", "Choose an image")}<input type="file" id="mf-f" accept="image/*" hidden></label></details></aside>
    <section class="an-res"><div class="res-bar"><button class="btn pri" id="fg-add">${T("Ajouter aux résultats exploratoires", "Add to exploratory results")}</button><button class="btn sm" id="fg-png">PNG 300 dpi</button><button class="btn sm" id="fg-svg">SVG</button><button class="btn sm" id="fg-r">${T("Code R", "R code")}</button><button class="btn sm" id="fg-py">${T("Code Python", "Python code")}</button></div>
    <div class="paper"><div id="fg-plot"></div><div id="fg-notes" class="jn"></div></div></section></div>`;
  $("#fg-type").onchange = e => {
    const old = FG.spec;
    FG.spec = {
      ...defaultFig(e.target.value),
      level: old.level,
      x: old.x,
      y: old.y,
      group: old.group,
      vars: old.vars,
      filters: old.filters
    };
    psFigSeed(FG.spec, old);
    renderFigures();
  };
  $$(".prop[data-p]", host).forEach(
    b =>
      (b.onclick = () => {
        FG.spec = presetWithFilters(FG.spec, props[+b.dataset.p]);
        renderFigures();
      })
  );
  const draw = debounce(async () => {
    if (needsCompute([{ ...FG.spec, kind: "figure" }])) {
      const sp0 = JSON.stringify(FG.spec);
      if (
        !(await ensureComputed([{ ...FG.spec, kind: "figure" }], T("Calcul de l'analyse de la figure", "Computing the figure's analysis")))
      )
        return;
      if (CUR !== "figures" || JSON.stringify(FG.spec) !== sp0 || !$("#fg-plot")) return;
    }
    const f = buildFigure(FG.spec);
    Plotly.react($("#fg-plot"), f.traces, f.layout, {
      displaylogo: false,
      responsive: false,
      modeBarButtonsToRemove: ["toImage", "select2d", "lasso2d"]
    });
    $("#fg-notes").innerHTML = f.notes.map(n => `<p>${esc(n)}</p>`).join("");
  }, 150);
  figForm($("#fg-form"), FG.spec, draw);
  draw();
  $("#fg-add").onclick = () => {
    const it = JSON.parse(JSON.stringify(FG.spec));
    it.id = uid("f");
    it.created = nowISO();
    P.items.push(it);
    toast(T("Ajoutée aux résultats exploratoires.", "Added."), "ok");
    setBadge();
  };
  $("#fg-png").onclick = async () => {
    const { url } = await figImage(FG.spec, "png");
    download(slug(FG.spec.title) + ".png", dataURLtoBlob(url));
  };
  $("#fg-svg").onclick = async () => {
    const { url } = await figImage(FG.spec, "svg");
    download(slug(FG.spec.title) + ".svg", dataURLtoBlob(url));
  };
  $("#fg-r").onclick = () => showCode(FG.spec, "R");
  $("#fg-py").onclick = () => showCode(FG.spec, "py");
  $("#mf-f").onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      P.items.push({
        id: uid("m"),
        kind: "figure",
        ftype: "manual",
        title: $("#mf-t").value || f.name,
        caption: $("#mf-c").value,
        image: rd.result,
        created: nowISO()
      });
      toast(T("Figure manuelle ajoutée.", "Manual figure added."), "ok");
      setBadge();
    };
    rd.readAsDataURL(f);
  };
}
function figForm(host, spec, onChange) {
  const data = getData(spec.level || P.cible);
  const ft = spec.ftype;
  const o = (spec.opts = spec.opts || {});
  const need = {
    hist: ["x:cont", "group:cat?"],
    dist: ["x:cont", "group:cat?"],
    bar: ["x:cat", "group:cat?"],
    pie: ["x:cat"],
    radar: ["vars:any", "group:cat?"],
    alluvial: o.amode === "sankey" ? ["vars:cat", "group:cat?"] : ["vars:cat"],
    heatmap: ["x:cat", o.hmode === "sir" ? "vars:cat" : "group:cat"],
    scatter: ["x:cont", "y:cont", "group:cat?"],
    ba: ["x:cont", "y:cont"],
    forest: ["group:cat", "vars:any"],
    upset: ["vars:cat"],
    missmap: ["vars:any?"],
    timeline: ["group:cat", "x:cont", "y:cont"],
    traj: (o.format || "wide") === "wide" ? ["vars:contbin", "group:cat?"] : ["x:any", "y:contbin", "group:cat?"],
    km: ["group:cat?"],
    roc: ["group:cat", "vars:cont"],
    love: ["group:cat", "vars:any"],
    psdist: ["group:cat", "vars:any"],
    flow: ["vars:any?", "group:cat?"],
    antab: []
  }[ft];
  const labs = {
    x: ft === "traj" ? T("Variable temps (visite, jour…)", "Time variable") : T("Variable (axe X)", "Variable (X)"),
    y: ft === "traj" ? T("Mesure", "Outcome") : T("Variable (axe Y / durée)", "Variable (Y / duration)"),
    group:
      ft === "flow"
        ? T("Groupes de comparaison", "Comparison groups")
        : ft === "forest"
          ? T("Issue binaire", "Binary outcome")
          : ft === "roc"
            ? T("Référence : malade oui / non", "Reference standard")
            : ft === "love"
              ? T("Exposition (binaire)", "Exposure (binary)")
              : ft === "heatmap"
                ? T("Variable en colonne", "Column variable")
                : T("Groupe / couleur", "Group / colour"),
    vars:
      ft === "flow"
        ? T("Variables indispensables à l'analyse (exclusion si manquantes)", "Variables required for analysis (excluded if missing)")
        : ft === "roc"
          ? T("Marqueur(s) numériques", "Numeric marker(s)")
          : ft === "love"
            ? T("Facteurs de confusion", "Confounders")
            : ft === "alluvial"
              ? T("Variables du parcours (dans l'ordre de sélection)", "Pathway variables (in selection order)")
              : ft === "traj"
                ? T("Mesures répétées : une colonne par temps (ordre de la table)", "One column per time point")
                : T("Variables", "Variables")
  };
  const flt = k =>
    k === "cont"
      ? CONTN
      : k === "cat"
        ? CATN
        : k === "contbin"
          ? n => CONTN(n) || n === "binaire"
          : k === "any"
            ? n => n !== "texte"
            : null;
  host.innerHTML = `<label>${T("Titre", "Title")}<input id="ff-title" value="${esc(spec.title)}"></label><label>${T("Légende (facultative)", "Caption (optional)")}<textarea id="ff-cap" rows="2">${esc(spec.caption || "")}</textarea></label>
    <label>${T("Niveau d'analyse (table)", "Analysis level")}<select id="ff-level">${levelsList()
      .map(l => `<option value="${esc(l)}" ${l === spec.level ? "selected" : ""}>${esc(l)}</option>`)
      .join("")}</select></label>
    ${ft === "traj" ? `<label>${T("Format des données", "Data layout")}<select data-o="format"><option value="wide" ${(o.format || "wide") === "wide" ? "selected" : ""}>${T("large : une colonne par temps", "wide")}</option><option value="long" ${o.format === "long" ? "selected" : ""}>${T("long : une ligne par mesure", "long")}</option></select></label>` : ""}
    ${ft === "km" ? survForm(data, spec, o, "ff") : ""}
    ${need
      .map(n => {
        const [k, ty] = n.split(":");
        const typ = ty.replace("?", "");
        return k === "vars"
          ? `<label>${labs.vars}</label>${varPicker(data, spec.vars, true, flt(typ), "ff-vars")}`
          : `<label>${labs[k]}${ty.endsWith("?") ? T(" (facultatif)", " (optional)") : ""}</label>${varPicker(data, spec[k], false, flt(typ), "ff-" + k)}`;
      })
      .join("")}
    ${ft === "alluvial" && o.amode !== "sankey" ? `<div class="muted">${T("Ordre actuel : ", "Current order: ")}${spec.vars.map(esc).join(" → ") || "—"}</div><label>${T("Colorer selon", "Colour by")}<select data-o="colorBy">${spec.vars.map(v => `<option ${o.colorBy === v ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>` : ""}
    ${subpopBarHTML(data, spec, "ff")}
    <div class="opts">${figOpts(ft, o, data, spec)}</div>`;
  $("#ff-title").oninput = e => {
    spec.title = e.target.value;
    onChange();
  };
  $("#ff-cap").oninput = e => {
    spec.caption = e.target.value;
  };
  $("#ff-level").onchange = e => {
    spec.level = e.target.value;
    spec.x = spec.y = spec.group = "";
    spec.vars = [];
    spec.filters = [];
    figForm(host, spec, onChange);
    onChange();
  };
  ["x", "y", "group"].forEach(k => {
    const el = $("#ff-" + k);
    if (el)
      el.onchange = () => {
        spec[k] = el.value;
        if (k === "group" && (ft === "love" || ft === "psdist")) {
          delete o.event;
          figForm(host, spec, onChange);
        }
        onChange();
      };
  });
  if ($("#ff-vars"))
    bindPicker($("#ff-vars"), v => {
      const keep = spec.vars.filter(x => v.includes(x));
      spec.vars = [...keep, ...v.filter(x => !keep.includes(x))];
      if (ft === "alluvial") figForm(host, spec, onChange);
      onChange();
    });
  if (ft === "km")
    bindSurvForm(
      host,
      spec,
      o,
      "ff",
      () => {
        figForm(host, spec, onChange);
        onChange();
      },
      onChange
    );
  $("#ff-filt").onclick = async () => {
    const f = await filterDialog(data, spec.filters);
    if (f) {
      spec.filters = f;
      figForm(host, spec, onChange);
      onChange();
    }
  };
  subpopBind(host, data, spec, "ff", () => {
    figForm(host, spec, onChange);
    onChange();
  });
  $$("[data-o]", host).forEach(
    inp =>
      (inp.onchange = () => {
        const k = inp.dataset.o;
        o[k] = inp.type === "checkbox" ? inp.checked : inp.type === "number" ? num(inp.value) : inp.value;
        if (k === "hmode" || k === "format" || k === "amode" || (k === "method" && (ft === "love" || ft === "psdist"))) {
          if (k === "format") {
            spec.vars = [];
            spec.x = spec.y = "";
          }
          figForm(host, spec, onChange);
        }
        onChange();
      })
  );
}
function figOpts(ft, o, data, spec) {
  const cb = (k, l, def = true) =>
    `<label class="chk"><input type="checkbox" data-o="${k}" ${(o[k] ?? def) ? "checked" : ""}> ${l}</label>`;
  const sel = (k, l, opts, def) =>
    `<label>${l}<select data-o="${k}">${opts.map(([v, lab]) => `<option value="${v}" ${(o[k] ?? def) === v ? "selected" : ""}>${lab}</option>`).join("")}</select></label>`;
  const size = sel(
    "size",
    T("Format revue", "Journal size"),
    Object.entries(SIZES).map(([k, v]) => [k, v[1]]),
    "1.5"
  );
  switch (ft) {
    case "hist":
      return (
        cb("ov_mean", T("Moyenne", "Mean")) +
        cb("ov_sd", "± 1 ET") +
        cb("ov_median", T("Médiane", "Median")) +
        cb("ov_iqr", T("Intervalle interquartile", "IQR"), false) +
        cb("ov_ci", T("IC 95 % de la moyenne", "95% CI of mean"), false) +
        `<label>${T("Nombre de classes (vide = Freedman-Diaconis)", "Bins (empty = Freedman–Diaconis)")}<input type="number" data-o="bins" value="${o.bins || ""}" style="width:80px"></label>` +
        size
      );
    case "dist":
      return (
        sel(
          "plot",
          T("Représentation", "Geometry"),
          [
            ["dot", T("point + barres d'erreur", "point + error bars")],
            ["bar", T("barres + erreur", "bars + error")],
            ["box", T("boîte à moustaches", "box plot")],
            ["violin", T("violon", "violin")]
          ],
          "dot"
        ) +
        sel(
          "stat",
          T("Résumé", "Summary"),
          [
            ["meansd", T("moyenne ± ET", "mean ± SD")],
            ["meansem", T("moyenne ± erreur standard", "mean ± SEM")],
            ["meanci", T("moyenne (IC 95 %)", "mean (95% CI)")],
            ["medianiqr", T("médiane [IQR]", "median [IQR]")]
          ],
          "meansd"
        ) +
        cb("points", T("Points individuels", "Individual points")) +
        size
      );
    case "bar":
      return (
        sel(
          "mode",
          T("Échelle", "Scale"),
          [
            ["pct", "%"],
            ["count", T("effectifs", "counts")]
          ],
          "pct"
        ) +
        sel(
          "barmode",
          T("Disposition", "Layout"),
          [
            ["group", T("côte à côte", "grouped")],
            ["stack", T("empilées", "stacked")]
          ],
          "group"
        ) +
        cb("ci", T("IC 95 % (Wilson)", "95% CI (Wilson)")) +
        size
      );
    case "pie":
      return cb("donut", T("Anneau", "Donut")) + size;
    case "alluvial": {
      const cat = data ? data.vars.filter(v => CATN(vNature(data, v.id))) : [],
        num0 = data ? data.vars.filter(v => vNature(data, v.id) === "continue") : [];
      const sl = (k, lab, L) =>
        `<label>${lab}<select data-o="${k}"><option value="">${T("aucune", "none")}</option>${L.map(v => `<option value="${esc(v.id)}" ${o[k] === v.id ? "selected" : ""}>${esc(v.id)}</option>`).join("")}</select></label>`;
      return (
        sel(
          "amode",
          T("Représentation", "Display"),
          [
            ["parcats", T("parcours (catégories parallèles, 2 à 6 variables)", "pathways (parallel categories)")],
            [
              "sankey",
              T(
                "évolution d'une variable ordinale à 2 ou 3 temps (Sankey, poids, standardisation)",
                "ordinal variable at 2–3 times (Sankey, weights, standardization)"
              )
            ]
          ],
          "parcats"
        ) +
        (o.amode === "sankey"
          ? sl("wvar", T("Masses pondérées par (ex. poids du score de propension)", "Weight masses by"), num0) +
            sl(
              "stdBy",
              T("Standardisation directe sur (ex. centre ; nécessite des groupes)", "Direct standardization on (needs groups)"),
              cat
            ) +
            cb("miss", T("Valeurs manquantes en nœud « non renseigné »", "Missing values as a node"), true)
          : "") +
        size
      );
    }
    case "heatmap":
      return (
        sel(
          "hmode",
          T("Contenu", "Content"),
          [
            ["row", T("% en ligne (2 variables)", "row % (2 variables)")],
            ["sir", T("% R par famille et molécule (S/I/R)", "% R by group and agent")]
          ],
          "row"
        ) + size
      );
    case "scatter":
      return cb("trend", T("Droite des moindres carrés", "Least-squares line")) + size;
    case "traj":
      return (
        sel(
          "tstat",
          T("Résumé par temps", "Summary per time"),
          [
            ["meanci", T("moyenne et IC 95 %", "mean and 95% CI")],
            ["meansd", T("moyenne ± ET", "mean ± SD")],
            ["medianiqr", T("médiane et IQR", "median and IQR")]
          ],
          "meanci"
        ) +
        cb("spaghetti", T("Profils individuels", "Individual profiles")) +
        cb("tests", T("Tests (sous la figure)", "Tests (below the figure)")) +
        size
      );
    case "psdist":
    case "love":
      return (
        sel("method", T("Méthode", "Method"), Object.entries(PSMETH), "match") +
        (data && spec ? levelSel("event", T("Modalité « exposé » (les autres = référence)", "Exposed level"), data, spec.group, o) : "") +
        (["iptw", "att", "atc", "strat"].includes(o.method)
          ? `<label>${T("Tronquer les poids aux percentiles (ex. 1 ; vide = non)", "Truncate weights at percentiles")}<input data-o="trunc" value="${esc(o.trunc ?? "")}" style="width:80px"></label>`
          : "") +
        `<label>${T("Caliper (× ET du logit)", "Caliper (× SD of logit)")}<input data-o="caliper" value="${esc(o.caliper ?? "0,2")}" style="width:80px"></label>` +
        (spec && spec.ftype === "love"
          ? cb("lgroup", T("Regrouper les modalités d'une même variable (DMS maximale)", "Group levels of a variable (max SMD)"), false)
          : "") +
        (spec && spec._seed ? `<p class="muted small">${esc(spec._seed)}</p>` : "") +
        size
      );
    case "roc":
      return (
        `<label>${T("Modalité « malade »", "Diseased level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` +
        sel(
          "dir",
          T("Sens", "Direction"),
          [
            ["auto", T("automatique", "automatic")],
            ["higher", T("valeurs élevées = positif", "high = positive")],
            ["lower", T("valeurs basses = positif", "low = positive")]
          ],
          "auto"
        ) +
        cb("rocbest", T("Seuil de Youden", "Youden cut-off")) +
        cb("rocpct", T("Axes en %", "Axes in %"), false) +
        size
      );
    case "km":
      return (
        sel(
          "kmscale",
          T("Échelle", "Scale"),
          [
            ["surv", T("probabilité de survie", "survival probability")],
            ["cuminc", T("incidence cumulée (1 − survie)", "cumulative incidence")]
          ],
          "surv"
        ) +
        cb("kmpct", T("En %", "As %")) +
        cb("kmci", T("IC 95 % (zones)", "95% CI (bands)"), false) +
        cb("kmcens", T("Marques de censure", "Censoring marks")) +
        cb("kmrisk", T("Effectifs à risque sous la figure", "Number at risk table")) +
        cb("kmp", T("p du log-rank (si groupes)", "Log-rank P (if groups)")) +
        `<label>${T("Modalité « évènement »", "Event level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label><label>${T("Horizon : tronquer le suivi à", "Truncate follow-up at")}<input type="number" data-o="horizon" value="${o.horizon ?? ""}" style="width:80px"></label><label>${T("Titre de l'axe du temps", "Time axis title")}<input data-o="xlab" value="${esc(o.xlab || "")}" placeholder="${T("Temps depuis l'inclusion", "Time since inclusion")}"></label>` +
        size
      );
    case "timeline":
      return (
        `<label>${T("Jours affichés (de ; à)", "Days (from; to)")}<input data-o="dmin" type="number" value="${o.dmin ?? -2}" style="width:70px"><input data-o="dmax" type="number" value="${o.dmax ?? 14}" style="width:70px"></label>` +
        size
      );
    default:
      return size;
  }
}
