// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* ---------- Diagramme alluvial standardisé (Sankey ; lot 3, § 2.10) ----------
   Variable ordinale mesurée à 2 ou 3 temps (spec.vars, dans l'ordre), par groupe (spec.group, facultatif).
   Masses : poids individuels (opts.wvar) ; standardisation directe sur une strate (opts.stdBy, ex. centre) : chaque groupe est repondéré
   pour avoir la distribution des strates de la cohorte, m_i = w_i × (W_s / W) / (W_gs / W_g), en ne gardant que les strates qui contiennent
   tous les groupes. Les pourcentages sont calculés par groupe et par temps (valeurs manquantes en nœud « non renseigné » si opts.miss ≠ false). */
function sankeyMasses(data, rows, spec) {
  const o = spec.opts || {};
  const vars = (spec.vars || []).slice(0, 3);
  const miss = T("(non renseigné)", "(missing)");
  const keepMiss = o.miss !== false;
  let lv = [];
  vars.forEach(v => {
    const vi = varInfo(data, v);
    levels(
      vi.table,
      vi.col,
      rows.map(r => ({ [vi.col]: r[v] }))
    ).forEach(l => {
      if (!lv.includes(String(l))) lv.push(String(l));
    });
  });
  if (lv.length && lv.every(l => isFinite(num(l)))) lv.sort((a, b) => num(a) - num(b));
  const G = spec.group ? groupsOf(data, rows, spec.group) : null;
  const gl = G ? G.lv : [T("Ensemble", "All")];
  const gOf = i => (G ? G.of(rows[i]) : gl[0]);
  const W = o.wvar ? rows.map(r => num(r[o.wvar])) : rows.map(() => 1);
  let use = rows
    .map((_, i) => i)
    .filter(
      i => isFinite(W[i]) && W[i] > 0 && gOf(i) !== null && gl.includes(gOf(i)) && (keepMiss || vars.every(v => !isMissing(rows[i][v])))
    );
  const nW = o.wvar ? rows.length - rows.map((_, i) => i).filter(i => isFinite(W[i]) && W[i] > 0).length : 0;
  const m = W.slice();
  const info = { std: false, nEx: 0, sEx: [], strata: 0 };
  if (o.stdBy && G && gl.length >= 2) {
    const sOf = i => (isMissing(rows[i][o.stdBy]) ? null : String(rows[i][o.stdBy]));
    const n0 = use.length;
    use = use.filter(i => sOf(i) !== null);
    info.nMissS = n0 - use.length;
    const S0 = [...new Set(use.map(sOf))];
    const both = S0.filter(s => gl.every(g => use.some(i => sOf(i) === s && gOf(i) === g)));
    info.sEx = S0.filter(s => !both.includes(s));
    const n1 = use.length;
    use = use.filter(i => both.includes(sOf(i)));
    info.nEx = n1 - use.length;
    info.strata = both.length;
    const Wt = use.reduce((a, i) => a + W[i], 0);
    const Ws = new Map(),
      Wg = new Map(),
      Wgs = new Map();
    use.forEach(i => {
      const s = sOf(i),
        g = gOf(i);
      Ws.set(s, (Ws.get(s) || 0) + W[i]);
      Wg.set(g, (Wg.get(g) || 0) + W[i]);
      Wgs.set(g + "\u0001" + s, (Wgs.get(g + "\u0001" + s) || 0) + W[i]);
    });
    use.forEach(i => {
      const s = sOf(i),
        g = gOf(i);
      m[i] = (W[i] * (Ws.get(s) / Wt)) / (Wgs.get(g + "\u0001" + s) / Wg.get(g));
    });
    info.std = true;
  }
  const val = (i, v) => (isMissing(rows[i][v]) ? miss : String(rows[i][v]));
  const lvAll = keepMiss && use.some(i => vars.some(v => isMissing(rows[i][v]))) ? [...lv, miss] : lv;
  const groups = gl.map(g => {
    const ii = use.filter(i => gOf(i) === g);
    const tot = ii.reduce((a, i) => a + m[i], 0);
    const times = vars.map(v =>
      lvAll.map(l => {
        const mm = ii.filter(i => val(i, v) === l).reduce((a, i) => a + m[i], 0);
        return { l, m: mm, pct: tot ? (100 * mm) / tot : 0 };
      })
    );
    const links = vars.slice(1).map((v, k) => {
      const M0 = new Map();
      ii.forEach(i => {
        const key = val(i, vars[k]) + "\u0001" + val(i, v);
        M0.set(key, (M0.get(key) || 0) + m[i]);
      });
      return [...M0.entries()].map(([key, mm]) => {
        const [a, b] = key.split("\u0001");
        return { a, b, m: mm, pct: tot ? (100 * mm) / tot : 0 };
      });
    });
    return { g, n: ii.length, tot, times, links };
  });
  return { vars, lv: lvAll, miss, groups, info, nW, weighted: !!o.wvar, keepMiss };
}
const SANKEY_RAMP = ["#1a9850", "#66bd63", "#a6d96a", "#fee08b", "#fdae61", "#f46d43", "#d73027", "#a50026", "#67001f"];
function sankeyTraces(data, spec, SK) {
  const tr = [],
    ann = [];
  const K = SK.groups.length;
  const gap = 0.06;
  const wd = (1 - gap * (K - 1)) / K;
  const nT = SK.vars.length;
  const colOf = l =>
    l === SK.miss
      ? "#bdbdbd"
      : (() => {
          const L = SK.lv.filter(x => x !== SK.miss);
          const k = L.indexOf(l);
          const r = SANKEY_RAMP;
          return L.length <= 1 ? r[0] : r[Math.round((k * (Math.min(r.length, Math.max(L.length, 2)) - 1)) / (L.length - 1))];
        })();
  const rgba = (hex, a) => {
    const h = hex.replace("#", "");
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  };
  SK.groups.forEach((G0, gi) => {
    const nodes = [];
    const idx = new Map();
    G0.times.forEach((T0, k) => {
      const live = T0.filter(x => x.m > 0);
      const tot = live.reduce((a, x) => a + x.m, 0);
      const pad = 0.02 * Math.max(0, live.length - 1);
      let cum = 0;
      live.forEach(x => {
        const h = ((1 - pad) * x.m) / tot;
        idx.set(k + "\u0001" + x.l, nodes.length);
        nodes.push({
          label: `${x.l} (${fmtN(x.pct, 0)} %)`,
          color: colOf(x.l),
          x: nT === 1 ? 0.5 : 0.001 + (0.998 * k) / (nT - 1),
          y: Math.min(0.999, Math.max(0.001, cum + h / 2)),
          pct: x.pct
        });
        cum += h + 0.02;
      });
    });
    const src = [],
      tgt = [],
      val = [],
      lc = [],
      cd = [];
    G0.links.forEach((L0, k) =>
      L0.forEach(x => {
        const a = idx.get(k + "\u0001" + x.a),
          b = idx.get(k + 1 + "\u0001" + x.b);
        if (a === undefined || b === undefined || !(x.m > 0)) return;
        src.push(a);
        tgt.push(b);
        val.push(x.pct);
        lc.push(rgba(colOf(x.a), 0.45));
        cd.push(fmtN(x.pct, 1));
      })
    );
    const x0 = gi * (wd + gap);
    tr.push({
      type: "sankey",
      arrangement: "fixed",
      domain: { x: [x0, x0 + wd], y: [0.08, 0.92] },
      valueformat: ".1f",
      valuesuffix: " %",
      node: {
        label: nodes.map(n => n.label),
        color: nodes.map(n => n.color),
        x: nodes.map(n => n.x),
        y: nodes.map(n => n.y),
        pad: 6,
        thickness: 14,
        line: { color: "#555", width: 0.4 },
        hovertemplate: "%{label}<extra></extra>"
      },
      link: {
        source: src,
        target: tgt,
        value: val,
        color: lc,
        customdata: cd,
        hovertemplate: "%{source.label} → %{target.label} : %{customdata} %<extra></extra>"
      }
    });
    if (K > 1 || spec.group)
      ann.push({
        text: `<b>${esc(String(G0.g))}</b> (n = ${G0.n})`,
        x: x0 + wd / 2,
        y: 1,
        xref: "paper",
        yref: "paper",
        showarrow: false,
        font: { size: 11 }
      });
    SK.vars.forEach((v, k) =>
      ann.push({
        text: esc(vLabel(data, v)),
        x: x0 + wd * (nT === 1 ? 0.5 : k / (nT - 1)),
        y: 0.02,
        xref: "paper",
        yref: "paper",
        showarrow: false,
        xanchor: k === 0 ? "left" : k === nT - 1 ? "right" : "center",
        font: { size: 9 }
      })
    );
  });
  return { tr, ann };
}
function sankeyNotes(data, spec, SK) {
  const o = spec.opts || {};
  const n = [];
  n.push(
    T(
      `Pourcentages par ${spec.group ? "groupe et par " : ""}temps${SK.weighted ? `, masses pondérées par ${vLabel(data, o.wvar)}` : ""}${SK.info.std ? `, standardisées sur ${vLabel(data, o.stdBy)} (standardisation directe : chaque groupe est repondéré pour avoir la distribution de ${vLabel(data, o.stdBy)} de la cohorte ; ${SK.info.strata} strate(s) contenant tous les groupes)` : ""}. Flux colorés selon la catégorie de départ.`,
      `Percentages by ${spec.group ? "group and " : ""}time${SK.weighted ? ", weighted" : ""}${SK.info.std ? `, directly standardized on ${o.stdBy}` : ""}.`
    )
  );
  if (SK.info.std && SK.info.nEx)
    n.push(
      T(
        `${SK.info.nEx} sujet(s) exclu(s) : strate(s) ne contenant pas tous les groupes (${SK.info.sEx.join(", ")}).`,
        `${SK.info.nEx} subject(s) excluded: strata without all groups (${SK.info.sEx.join(", ")}).`
      )
    );
  if (SK.info.std && SK.info.nMissS)
    n.push(
      T(
        `${SK.info.nMissS} sujet(s) exclu(s) : ${vLabel(data, o.stdBy)} manquant.`,
        `${SK.info.nMissS} subject(s) excluded: missing stratum.`
      )
    );
  if (o.stdBy && !spec.group)
    n.push(T("Standardisation ignorée : choisissez des groupes à comparer.", "Standardization ignored: choose groups."));
  if (SK.nW) n.push(T(`${SK.nW} sujet(s) exclu(s) : poids manquant ou nul.`, `${SK.nW} subject(s) excluded: missing or zero weight.`));
  n.push(T(`N = ${SK.groups.map(g => (spec.group ? g.g + " : " : "") + g.n).join(" ; ")}.`, `N = ${SK.groups.map(g => g.n).join("; ")}.`));
  return n;
}
/** Code R ou Python du diagramme standardisé : mêmes masses que l'application (affichées par groupe, temps et catégorie), puis la figure. */
function sankeyCode(spec, lang, out, save) {
  const o = spec.opts || {};
  const data = getData(spec.level || P.cible);
  const rows = applyFilters(data.rows, spec.filters);
  const SK = sankeyMasses(data, rows, spec);
  const vs = SK.vars;
  const niv = SK.groups.map(g => String(g.g));
  const g = spec.group;
  if (lang === "R")
    return [
      `library(ggalluvial)   # diagramme alluvial standardisé : masses comme l'application`,
      `vars <- c(${vs.map(rs).join(", ")}); niv <- c(${niv.map(rs).join(", ")}); niveaux <- c(${SK.lv.map(rs).join(", ")}); d <- df`,
      SK.keepMiss
        ? `for (v in vars) d[[v]] <- ifelse(is.na(chr(d[[v]])), ${rs(SK.miss)}, chr(d[[v]]))`
        : `for (v in vars) d[[v]] <- chr(d[[v]]); d <- d[complete.cases(d[, vars]), ]`,
      `d$.w <- ${o.wvar ? `num(d[[${rs(o.wvar)}]])` : "1"}; d$.g <- ${g ? `chr(d[[${rs(g)}]])` : rs(niv[0])}; d <- d[is.finite(d$.w) & d$.w > 0 & !is.na(d$.g) & d$.g %in% niv, ]`,
      ...(SK.info.std
        ? [
            `d$.s <- chr(d[[${rs(o.stdBy)}]]); d <- d[!is.na(d$.s), ]; ok <- names(which(tapply(d$.g, d$.s, function(x) length(unique(x))) == length(niv))); d <- d[d$.s %in% ok, ]   # strates contenant tous les groupes`,
            `Ws <- tapply(d$.w, d$.s, sum) / sum(d$.w); Wg <- tapply(d$.w, d$.g, sum); Wgs <- tapply(d$.w, paste(d$.g, d$.s, sep = "|"), sum)`,
            `d$.m <- d$.w * Ws[d$.s] / (Wgs[paste(d$.g, d$.s, sep = "|")] / Wg[d$.g])   # standardisation directe : distribution des strates de la cohorte`
          ]
        : [`d$.m <- d$.w`]),
      `d$.m <- 100 * d$.m / ave(d$.m, d$.g, FUN = sum)`,
      `for (gg in niv) for (v in vars) { x <- d[d$.g == gg, ]; p <- tapply(x$.m, factor(x[[v]], levels = niveaux), sum); p[is.na(p)] <- 0; cat(gg, "|", v, "|", paste0(niveaux, " : ", fmt_n(p, 1), " %", collapse = " ; "), "\\n") }`,
      `agg <- aggregate(d$.m, by = c(list(.g = d$.g), lapply(setNames(vars, vars), function(v) d[[v]])), FUN = sum); names(agg)[ncol(agg)] <- ".m"; for (v in vars) agg[[v]] <- factor(agg[[v]], levels = niveaux)`,
      `p <- ggplot(agg, aes(y = .m, ${vs.map((v, i) => `axis${i + 1} = .data[[${rs(v)}]]`).join(", ")})) + geom_alluvium(aes(fill = .data[[${rs(vs[0])}]]), width = 1/8, alpha = .6) + geom_stratum(width = 1/8, fill = "grey95", colour = "grey30") +`,
      `  geom_text(stat = "stratum", aes(label = after_stat(stratum)), size = 2.3) + scale_x_discrete(limits = vars, expand = c(.08, .08)) + facet_wrap(~ .g) + labs(y = "%", fill = NULL) + theme_revue`,
      save
    ];
  return [
    `import plotly.graph_objects as go   # diagramme alluvial standardisé (Sankey) : masses comme l'application`,
    `vars_ = [${vs.map(ps).join(", ")}]; niv = [${niv.map(ps).join(", ")}]; niveaux = [${SK.lv.map(ps).join(", ")}]; d = df.copy()`,
    SK.keepMiss
      ? `for v in vars_: d[v] = chr_(d[v]).fillna(${ps(SK.miss)})`
      : `for v in vars_: d[v] = chr_(d[v])\nd = d.dropna(subset=vars_)`,
    `d["_w"] = ${o.wvar ? `num(d[${ps(o.wvar)}]).values` : "1.0"}; d["_g"] = ${g ? `chr_(d[${ps(g)}])` : ps(niv[0])}; d = d[d["_w"].notna() & (d["_w"] > 0) & d["_g"].isin(niv)].copy()`,
    ...(SK.info.std
      ? [
          `d["_s"] = chr_(d[${ps(o.stdBy)}]); d = d[d["_s"].notna()]; ok = d.groupby("_s")["_g"].nunique(); d = d[d["_s"].isin(ok[ok == len(niv)].index)].copy()   # strates contenant tous les groupes`,
          `Ws = d.groupby("_s")["_w"].sum() / d["_w"].sum(); Wg = d.groupby("_g")["_w"].sum(); Wgs = d.groupby(["_g", "_s"])["_w"].sum()`,
          `d["_m"] = d["_w"].values * d["_s"].map(Ws).values / (Wgs.reindex(list(zip(d["_g"], d["_s"]))).values / d["_g"].map(Wg).values)   # standardisation directe`
        ]
      : [`d["_m"] = d["_w"]`]),
    `d["_m"] = 100 * d["_m"] / d.groupby("_g")["_m"].transform("sum")`,
    `for gg in niv:`,
    `    for v in vars_:`,
    `        p = d[d["_g"] == gg].groupby(v)["_m"].sum().reindex(niveaux, fill_value=0); print(gg, "|", v, "|", " ; ".join(f"{l} : {fmt_n(p[l], 1)} %" for l in niveaux))`,
    `fig = go.Figure(); K = len(niv)`,
    `for k, gg in enumerate(niv):`,
    `    x = d[d["_g"] == gg]; labels, idx, src, tgt, val = [], {}, [], [], []`,
    `    for t, v in enumerate(vars_):`,
    `        for l in niveaux: idx[(t, l)] = len(labels); labels.append(f"{v} : {l}")`,
    `    for t in range(len(vars_) - 1):`,
    `        for (a, b), m in x.groupby([vars_[t], vars_[t + 1]])["_m"].sum().items(): src.append(idx[(t, a)]); tgt.append(idx[(t + 1, b)]); val.append(m)`,
    `    fig.add_trace(go.Sankey(domain=dict(x=[k / K + .01, (k + 1) / K - .01]), node=dict(label=labels, pad=6), link=dict(source=src, target=tgt, value=val)))`,
    `fig.write_html(${ps(out + ".html")})   # export image : fig.write_image(...) (nécessite kaleido)`
  ];
}
