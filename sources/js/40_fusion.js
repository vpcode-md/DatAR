// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Contrôle de la fusion : correspondances (pré-calculées ou créées),
   score de compatibilité, petits écarts, décisions, complétion du
   recueil ; contrôles de cohérence ; agrégation de tables longues ;
   variables candidates.
   ===================================================================== */
const YES = new Set(["oui", "yes", "o", "y", "1", "true", "vrai", "+", "present", "positif", "positive"]);
const NO = new Set(["non", "no", "n", "0", "false", "faux", "-", "absent", "negatif", "negative"]);
function harmon(v) {
  if (isMissing(v)) return null;
  const s = norm(v);
  if (YES.has(s)) return "Oui";
  if (NO.has(s)) return "Non";
  return String(v).trim();
}

/** Statistiques de concordance d'une liste de paires {r, s} selon le type. */
function concStats(type, tol, pairs) {
  const both = pairs.filter(p => !isMissing(p.r) && !isMissing(p.s));
  const out = {
    N: pairs.length,
    n: both.length,
    onlyR: pairs.filter(p => !isMissing(p.r) && isMissing(p.s)).length,
    onlyS: pairs.filter(p => isMissing(p.r) && !isMissing(p.s)).length
  };
  if (type === "continue" || type === "datetime_h") {
    const d = both.map(p => (type === "datetime_h" ? (toDate(p.r) - toDate(p.s)) / 3.6e6 : num(p.r) - num(p.s))).filter(isFinite);
    const t = isFinite(num(tol)) ? num(tol) : 0;
    out.n = d.length;
    const eq = d.filter(x => Math.abs(x) < 1e-9).length,
      small = d.filter(x => Math.abs(x) >= 1e-9 && Math.abs(x) <= t + 1e-9).length,
      large = d.length - eq - small;
    Object.assign(out, {
      eq,
      small,
      large,
      within: d.length ? (100 * (eq + small)) / d.length : NaN,
      wci: S.wilson(eq + small, d.length).map(x => 100 * x),
      medAbs: S.median(d.map(Math.abs))
    });
    if (type === "continue") {
      const x = both.map(p => num(p.r)),
        y = both.map(p => num(p.s));
      out.lin = S.lin(x, y);
      out.ba = S.blandAltman(x, y);
      out.agreeIdx = out.lin.ccc;
    } else {
      out.ba = { bias: S.mean(d), sdDiff: S.sd(d), loaLo: S.mean(d) - 1.96 * S.sd(d), loaHi: S.mean(d) + 1.96 * S.sd(d), n: d.length };
      out.agreeIdx = NaN;
    }
    const idx = out.agreeIdx;
    out.verdict = !out.n
      ? "Non évaluable"
      : out.within >= 90 && (!isFinite(idx) || idx >= 0.9)
        ? "Compatible"
        : out.within >= 70 || idx >= 0.7
          ? "À vérifier"
          : "Incompatible";
  } else {
    const a = both.map(p => harmon(p.r)),
      b = both.map(p => harmon(p.s));
    const k = S.kappa(a, b);
    const ag = a.filter((x, i) => x === b[i]).length;
    Object.assign(out, {
      kappa: k,
      eq: ag,
      small: 0,
      large: a.length - ag,
      within: a.length ? (100 * ag) / a.length : NaN,
      wci: S.wilson(ag, a.length).map(x => 100 * x),
      agreeIdx: k.kappa
    });
    const cats = [...new Set([...a, ...b])];
    out.cats = cats;
    out.cm = cats.map(r => cats.map(c => a.filter((x, i) => x === r && b[i] === c).length));
    out.verdict = !out.n
      ? "Non évaluable"
      : out.within >= 95 && k.kappa >= 0.8
        ? "Compatible"
        : k.kappa >= 0.6 || out.within >= 85
          ? "À vérifier"
          : "Incompatible";
  }
  return out;
}
/** Infobulle : critère du statut de concordance (V-A12) et valeurs observées. */
function verdTip(st) {
  if (!st) return "";
  const cat = st.kappa !== undefined;
  const ci = st.wci && isFinite(st.wci[0]) ? ` [IC 95 % ${fmtN(st.wci[0], 1)} ; ${fmtN(st.wci[1], 1)}]` : "";
  const rule = cat
    ? T(
        "Compatible : accord ≥ 95 % et κ ≥ 0,8 ; à vérifier : κ ≥ 0,6 ou accord ≥ 85 % ; sinon incompatible.",
        "Compatible: agreement ≥ 95% and κ ≥ 0.8; check: κ ≥ 0.6 or agreement ≥ 85%; otherwise incompatible."
      )
    : T(
        "Compatible : ≥ 90 % des paires dans la tolérance et CCC de Lin ≥ 0,9 ; à vérifier : ≥ 70 % ou CCC ≥ 0,7 ; sinon incompatible.",
        "Compatible: ≥ 90% of pairs within tolerance and Lin's CCC ≥ 0.9; check: ≥ 70% or CCC ≥ 0.7; otherwise incompatible."
      );
  const obs = !st.n
    ? T("Aucune paire comparable.", "No comparable pair.")
    : cat
      ? T(
          `Observé : accord ${fmtN(st.within, 1)} %${ci}, κ = ${fmtN(st.kappa.kappa, 2)} (${st.n} paires).`,
          `Observed: agreement ${fmtN(st.within, 1)}%${ci}, κ = ${fmtN(st.kappa.kappa, 2)} (${st.n} pairs).`
        )
      : T(
          `Observé : ${fmtN(st.within, 1)} % dans la tolérance${ci}${isFinite(st.agreeIdx) ? `, CCC = ${fmtN(st.agreeIdx, 2)}` : ""} (${st.n} paires).`,
          `Observed: ${fmtN(st.within, 1)}% within tolerance${ci}${isFinite(st.agreeIdx) ? `, CCC = ${fmtN(st.agreeIdx, 2)}` : ""} (${st.n} pairs).`
        );
  return rule + " " + obs;
}
function allMappings() {
  const kc = P.cle;
  const pre = P.conc.defs.map(d => ({
    id: d.ID,
    cible: d.Variable_recueil,
    sourceLabel: d.Source_comparee,
    desc: d.Description,
    type: d.Type,
    tol: d.Tolerance,
    unite: d.Unite,
    origine: "paquet",
    pairs: () =>
      (P.conc.pairs[d.ID] || []).map(p => {
        const k = p[kc] ?? p.ID_evenement ?? p.Cle;
        return { k, r: p.Valeur_recueil, now: currentTarget(k, d.Variable_recueil, p.Valeur_recueil), s: p.Valeur_source };
      })
  }));
  const app = P.mappings.map(m => ({ ...m, sourceLabel: m.source + " : " + m.col, origine: "application", pairs: () => mappingPairs(m) }));
  const fm = typeof mdMappings === "function" ? mdMappings() : [];
  return [...pre, ...app, ...fm];
}
/** Valeur d'origine d'une cellule du recueil (avant toute correction journalisée) : la concordance est calculée sur les données d'origine,
 *  sinon chaque « Prendre la source » rapprocherait artificiellement les deux bases. */
function originalValues(col) {
  const m = new Map();
  for (const l of P.log)
    if (l.Table === P.cible && l.Variable === col && !m.has(String(l.Cle)))
      m.set(String(l.Cle), l.Ancienne_valeur === "" ? null : l.Ancienne_valeur);
  return m;
}
const isCat = type => type !== "continue" && type !== "datetime_h";
/** Valeur ramenée à la modalité autorisée du recueil (« oui » → « Oui ») quand le dictionnaire en donne la liste. */
function toAllowed(table, col, v) {
  const al = allowed(dico(table, col));
  if (!al || isMissing(v)) return v;
  const h = harmon(v),
    nv = norm(v);
  return al.find(a => a === v) ?? al.find(a => norm(a) === nv) ?? al.find(a => harmon(a) === h) ?? v;
}
/** Valeur actuelle dans le recueil (tient compte des corrections faites dans l'application). */
let TK = null;
function targetIndex() {
  if (!TK || TK.n !== P.tables[P.cible].rows.length) {
    TK = { n: P.tables[P.cible].rows.length, m: new Map(P.tables[P.cible].rows.map((r, i) => [String(r[P.cle]), i])) };
  }
  return TK.m;
}
function currentTarget(k, col, fallback) {
  const i = targetIndex().get(String(k));
  const t = P.tables[P.cible];
  return i !== undefined && t.cols.includes(col) ? t.rows[i][col] : fallback;
}
function mappingPairs(m) {
  const tc = P.tables[P.cible],
    ts = P.tables[m.source];
  if (!ts) return [];
  const sm = new Map();
  ts.rows.forEach(r => {
    if (!isMissing(r[P.cle])) sm.set(String(r[P.cle]), r);
  });
  const orig = originalValues(m.cible);
  return tc.rows.map(r => {
    const k = r[P.cle];
    const s = isMissing(k) ? null : sm.get(String(k));
    const ks = String(k);
    return { k, r: orig.has(ks) ? orig.get(ks) : r[m.cible], now: r[m.cible], s: s ? s[m.col] : null };
  });
}
function computeAllConc() {
  P.conc.stats = {};
  for (const m of allMappings()) {
    const st = concStats(m.type, m.tol, m.pairs());
    P.conc.stats[m.id] = {
      ...st,
      within: isFinite(st.within) ? Math.round(st.within * 10) / 10 : "",
      agreeIdx: isFinite(st.agreeIdx) ? Math.round(st.agreeIdx * 1000) / 1000 : ""
    };
  }
}

const CT = { sel: null, sub: "corr" };
function renderControle() {
  const host = $("#v-controle");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  purgePlots(host);
  const tabs = [
    ["corr", T("Correspondances", "Mappings")],
    ["sugg", T("Suggestions automatiques", "Suggestions")],
    ["coh", T("Contrôles de cohérence", "Consistency checks")],
    ["agg", T("Agréger une table longue", "Aggregate a long table")]
  ];
  host.innerHTML = `<div class="subtabs">${tabs.map(([k, l]) => `<button class="st ${CT.sub === k ? "on" : ""}" data-k="${k}">${l}</button>`).join("")}</div><div id="ct-body"></div>`;
  $$(".st", host).forEach(
    b =>
      (b.onclick = () => {
        CT.sub = b.dataset.k;
        renderControle();
      })
  );
  ({ corr: renderCorr, sugg: renderSugg, coh: renderCoh, agg: renderAgg })[CT.sub]($("#ct-body"));
}
const VERD = { Compatible: "ok", "À vérifier": "warn", Incompatible: "err", "Non évaluable": "muted" };
function renderCorr(host) {
  const ms = allMappings();
  computeAllConc();
  host.innerHTML = `<p class="lead">${T("Chaque ligne compare une variable du recueil à une autre source pour les mêmes identifiants. La <b>compatibilité</b> est la proportion de paires identiques ou dans la tolérance (IC 95 % de Wilson) ; elle est complétée par la concordance de Lin (continues) ou le kappa de Cohen (catégorielles). Les <b>petits écarts</b> (non nuls mais dans la tolérance) signalent souvent un arrondi, une unité ou une fenêtre temporelle.", "Each row compares a target variable with another source for the same IDs.")}</p>
   <div class="scroll"><table class="data"><thead><tr><th>ID</th><th>${T("Variable du recueil", "Target variable")}</th><th>${T("Source comparée", "Compared source")}</th><th class="r">${T("Paires", "Pairs")}</th><th class="r">${T("Identiques", "Equal")}</th><th class="r">${T("Petits écarts", "Small gaps")}</th><th class="r">${T("Grands écarts", "Large gaps")}</th><th class="r">${T("Compatibilité (IC 95 %)", "Compatibility (95% CI)")}</th><th class="r">CCC / κ</th><th>${T("Verdict suggéré", "Suggested")}</th><th>${T("Décision", "Decision")}</th></tr></thead>
   <tbody>${ms
     .map(m => {
       const s = P.conc.stats[m.id];
       const st = concStats(m.type, m.tol, m.pairs());
       const v = P.validations[m.id] || {};
       return `<tr class="${CT.sel === m.id ? "on" : ""}" data-id="${esc(m.id)}"><td>${esc(m.id)}</td><td>${esc(m.cible)}</td><td>${esc(m.sourceLabel)}</td><td class="r">${st.n}</td><td class="r">${st.eq ?? "—"}</td><td class="r ${st.small ? "hl" : ""}">${st.small ?? "—"}</td><td class="r ${st.large ? "hlr" : ""}">${st.large ?? "—"}</td>
       <td class="r">${isFinite(st.within) ? `${fmtN(st.within)} % (${fmtN(st.wci[0])}–${fmtN(st.wci[1])})` : "—"}</td><td class="r">${isFinite(st.agreeIdx) ? fmtN(st.agreeIdx, 3) : "—"}</td>
       <td><span class="pill ${VERD[st.verdict]}" title="${esc(verdTip(st))}">${esc(st.verdict)}</span></td><td><span class="pill ${v.statut === "Validée" ? "ok" : v.statut === "Rejetée" ? "err" : v.statut ? "warn" : "muted"}">${esc(v.statut || T("À décider", "Pending"))}</span></td></tr>`;
     })
     .join("")}</tbody></table></div>
   <div id="corr-det"></div>`;
  $$("tbody tr", host).forEach(
    tr =>
      (tr.onclick = () => {
        CT.sel = tr.dataset.id;
        renderCorr(host);
      })
  );
  if (CT.sel)
    renderCorrDetail(
      $("#corr-det"),
      ms.find(m => m.id === CT.sel)
    );
}
function renderCorrDetail(host, m) {
  if (!m) return;
  const pairs = m.pairs();
  const st = concStats(m.type, m.tol, pairs);
  const v = P.validations[m.id] || {};
  const diffs = pairs
    .filter(p => !isMissing(p.r) && !isMissing(p.s))
    .map(p => ({
      ...p,
      d:
        m.type === "continue"
          ? num(p.r) - num(p.s)
          : m.type === "datetime_h"
            ? (toDate(p.r) - toDate(p.s)) / 3.6e6
            : harmon(p.r) === harmon(p.s)
              ? 0
              : NaN
    }))
    .filter(p => (isCat(m.type) ? isNaN(p.d) : Math.abs(p.d) > 1e-9))
    .sort((a, b) => Math.abs(a.d || 0) - Math.abs(b.d || 0));
  const nFix = diffs.filter(p => String(p.now ?? "") !== String(p.r ?? "")).length;
  const tol = num(m.tol);
  host.innerHTML = `<div class="card"><h3>${esc(m.id)} — ${esc(m.cible)} ↔ ${esc(m.sourceLabel)}</h3><p class="muted">${esc(m.desc || "")} ${m.unite ? "· " + T("unité", "unit") + " : " + esc(m.unite) : ""} ${isFinite(tol) ? "· " + T("tolérance", "tolerance") + " ±" + esc(m.tol) : ""}</p>
    <div class="two"><div><table class="kv">
      <tr><th>${T("Paires complètes", "Complete pairs")}</th><td>${st.n} / ${st.N} (${T("recueil seul", "target only")} ${st.onlyR}, ${T("source seule", "source only")} ${st.onlyS})</td></tr>
      <tr><th>${T("Compatibilité", "Compatibility")}</th><td>${isFinite(st.within) ? fmtN(st.within) + " % [" + fmtN(st.wci[0]) + " ; " + fmtN(st.wci[1]) + "]" : "—"}</td></tr>
      ${st.lin ? `<tr><th>${T("Concordance de Lin (CCC)", "Lin's CCC")}</th><td>${fmtN(st.lin.ccc, 3)} [${fmtN(st.lin.ciLo, 3)} ; ${fmtN(st.lin.ciHi, 3)}] · r = ${fmtN(st.lin.r, 3)}</td></tr>` : ""}
      ${st.ba && st.ba.n ? `<tr><th>Bland-Altman</th><td>${T("biais", "bias")} ${fmtN(st.ba.bias, 2)} ; ${T("limites", "limits")} ${fmtN(st.ba.loaLo, 2)} ${T("à", "to")} ${fmtN(st.ba.loaHi, 2)}</td></tr>` : ""}
      ${st.kappa ? `<tr><th>Kappa de Cohen</th><td>${fmtN(st.kappa.kappa, 3)} [${fmtN(st.kappa.ciLo, 3)} ; ${fmtN(st.kappa.ciHi, 3)}]</td></tr>` : ""}
      ${st.medAbs !== undefined ? `<tr><th>${T("Écart absolu médian", "Median absolute gap")}</th><td>${fmtN(st.medAbs, 2)}</td></tr>` : ""}
      <tr><th>${T("Verdict suggéré", "Suggested verdict")}</th><td><span class="pill ${VERD[st.verdict]}" title="${esc(verdTip(st))}">${esc(st.verdict)}</span> <span class="small muted">${esc(verdTip(st))}</span></td></tr></table>
      <div class="decide"><label>${T("Décision", "Decision")}<select id="cd-s">${["", "Validée", "À revoir", "Rejetée"].map(o => `<option ${v.statut === o ? "selected" : ""} value="${o}">${o || T("À décider", "Pending")}</option>`).join("")}</select></label>
        <label>${T("Commentaire", "Comment")}<textarea id="cd-c" rows="2">${esc(v.commentaire || "")}</textarea></label><button class="btn pri" id="cd-ok">${T("Enregistrer la décision", "Save decision")}</button>
        ${m.origine === "application" ? `<button class="btn" id="cd-fill">${T("Compléter les valeurs manquantes du recueil", "Fill missing target values")}</button><button class="btn" id="cd-del">${T("Supprimer la correspondance", "Delete mapping")}</button>` : ""}</div></div>
      <div id="cd-plot" class="plot-md"></div></div>
    <h4>${T("Paires discordantes", "Discordant pairs")} (${diffs.length}) — ${T("petits écarts en premier", "small gaps first")}${nFix ? ` · ${nFix} ${T("corrigée(s) depuis", "corrected since")}` : ""}</h4>
    <p class="muted small">${T("Les indicateurs ci-dessus portent sur les valeurs d'origine du recueil (avant corrections), pour ne pas surestimer la concordance.", "Statistics use the original target values (before corrections).")}</p>
    <div class="scroll" style="max-height:320px"><table class="data"><thead><tr><th>${esc(P.cle)}</th><th>${T("Recueil (origine)", "Target (original)")}</th><th>${T("Recueil (actuel)", "Target (current)")}</th><th>${T("Source", "Source")}</th><th class="r">${T("Écart", "Gap")}</th><th></th></tr></thead>
    <tbody>${diffs
      .slice(0, 400)
      .map(p => {
        const smallGap = isFinite(p.d) && Math.abs(p.d) <= tol + 1e-9;
        const fixed = String(p.now ?? "") !== String(p.r ?? "");
        return `<tr class="${smallGap ? "hlrow" : ""}"><td>${esc(p.k)}</td><td>${esc(p.r)}</td><td>${fixed ? `<b>${esc(p.now)}</b>` : `<span class="muted">=</span>`}</td><td>${esc(p.s)}</td><td class="r">${isFinite(p.d) ? fmtN(p.d, 2) : "≠"}</td>
      <td>${smallGap ? `<span class="pill warn">${T("petit écart", "small gap")}</span>` : ""} <button class="btn xs" data-take="${esc(p.k)}" data-v="${esc(p.s)}">${T("Prendre la source", "Use source")}</button></td></tr>`;
      })
      .join("")}</tbody></table></div></div>`;
  $("#cd-ok").onclick = () => {
    P.validations[m.id] = { statut: $("#cd-s").value, commentaire: $("#cd-c").value, date: nowISO() };
    toast(T("Décision enregistrée.", "Decision saved."), "ok");
    renderControle();
  };
  if ($("#cd-fill")) $("#cd-fill").onclick = () => fillFromMapping(m);
  if ($("#cd-del"))
    $("#cd-del").onclick = () => {
      P.mappings = P.mappings.filter(x => x.id !== m.id);
      delete P.validations[m.id];
      CT.sel = null;
      renderControle();
    };
  $$("[data-take]", host).forEach(
    b =>
      (b.onclick = () => {
        const i = targetIndex().get(String(b.dataset.take));
        if (i === undefined || !P.tables[P.cible].cols.includes(m.cible)) {
          toast(T("Variable absente du recueil.", "Variable not in target."), "err");
          return;
        }
        setCell(
          P.cible,
          i,
          m.cible,
          m.type === "continue" && isFinite(num(b.dataset.v)) ? num(b.dataset.v) : toAllowed(P.cible, m.cible, b.dataset.v),
          "Correspondance " + m.id,
          m.sourceLabel
        );
        toast(T("Valeur remplacée (journalisée).", "Value replaced (logged)."), "ok");
        renderControle();
      })
  );
  concPlot($("#cd-plot"), m, pairs, st);
}
function concPlot(el, m, pairs, st) {
  const lay = jLayout({ height: 300, margin: { l: 50, r: 12, t: 26, b: 44 } });
  if (m.type === "continue") {
    const pr = pairs.filter(p => isFinite(num(p.r)) && isFinite(num(p.s)));
    const x = pr.map(p => (num(p.r) + num(p.s)) / 2),
      y = pr.map(p => num(p.r) - num(p.s));
    const tol = num(m.tol);
    const col = y.map(d => (Math.abs(d) < 1e-9 ? "#9aa5b1" : Math.abs(d) <= tol + 1e-9 ? "#f2a600" : "#d1495b"));
    const xr = [...minMax(x)];
    const hl = (yv, dash, c) => ({
      type: "scatter",
      mode: "lines",
      x: xr,
      y: [yv, yv],
      line: { color: c, dash, width: 1.2 },
      hoverinfo: "skip"
    });
    Plotly.react(
      el,
      [
        {
          type: "scatter",
          mode: "markers",
          x,
          y,
          marker: { color: col, size: 6, opacity: 0.8 },
          text: pr.map(p => String(p.k)),
          hovertemplate: "%{text}<br>moy. %{x:.2f} · écart %{y:.2f}<extra></extra>"
        },
        hl(st.ba.bias, "solid", "#222"),
        hl(st.ba.loaLo, "dash", "#555"),
        hl(st.ba.loaHi, "dash", "#555")
      ],
      {
        ...lay,
        showlegend: false,
        title: { text: "Bland-Altman", font: { size: 12 } },
        xaxis: { ...lay.xaxis, title: T("Moyenne des deux mesures", "Mean of both") },
        yaxis: { ...lay.yaxis, title: T("Recueil − source", "Target − source") }
      },
      { displaylogo: false, responsive: true }
    );
  } else if (isCat(m.type) && st.cm) {
    Plotly.react(
      el,
      [
        {
          type: "heatmap",
          z: st.cm,
          x: st.cats.map(c => "S: " + c),
          y: st.cats.map(c => "R: " + c),
          colorscale: [
            [0, "#f4f8fd"],
            [1, "#257de0"]
          ],
          showscale: false,
          text: st.cm,
          texttemplate: "%{text}",
          hovertemplate: "%{y} / %{x} : %{z}<extra></extra>"
        }
      ],
      { ...lay, title: { text: T("Matrice de confusion", "Confusion matrix"), font: { size: 12 } } },
      { displaylogo: false, responsive: true }
    );
  } else if (m.type === "datetime_h") {
    const d = pairs
      .map(p => (toDate(p.r) - toDate(p.s)) / 3.6e6)
      .filter(isFinite)
      .map(v => Math.max(-96, Math.min(96, v)));
    Plotly.react(
      el,
      [{ type: "histogram", x: d, marker: { color: "#257de0" }, xbins: { size: 2 } }],
      {
        ...lay,
        title: { text: T("Écart en heures (borné à ± 96 h)", "Gap in hours (capped ± 96 h)"), font: { size: 12 } },
        xaxis: { ...lay.xaxis, title: "h" }
      },
      { displaylogo: false, responsive: true }
    );
  }
}
function fillFromMapping(m) {
  const tc = P.tables[P.cible];
  if (!tc.cols.includes(m.cible)) addColumn(P.cible, m.cible, null, { Statut: "Ajoutée", Source: m.source });
  let n = 0;
  mappingPairs(m).forEach((p, i) => {
    if (isMissing(tc.rows[i][m.cible]) && !isMissing(p.s)) {
      setCell(P.cible, i, m.cible, m.type === "continue" ? p.s : toAllowed(P.cible, m.cible, p.s), "Correspondance " + m.id, m.sourceLabel);
      n++;
    }
  });
  toast(`${n} ${T("valeur(s) complétée(s) depuis la source (journalisées).", "value(s) filled (logged).")}`, "ok");
  renderControle();
}

/* ---------- Suggestions automatiques ---------- */
function nameSim(a, b) {
  const ta = new Set(
      norm(a)
        .split(" ")
        .filter(x => x.length > 1)
    ),
    tb = new Set(
      norm(b)
        .split(" ")
        .filter(x => x.length > 1)
    );
  const inter = [...ta].filter(x => tb.has(x) || [...tb].some(y => y.startsWith(x) || x.startsWith(y))).length;
  const jac = inter / Math.max(1, new Set([...ta, ...tb]).size);
  const s1 = norm(a).replace(/ /g, ""),
    s2 = norm(b).replace(/ /g, "");
  const lev = 1 - levenshtein(s1, s2) / Math.max(s1.length, s2.length, 1);
  return Math.max(jac, lev);
}
function levenshtein(a, b) {
  const m = a.length,
    n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function suggestions() {
  const tc = P.tables[P.cible];
  const srcs = P.order.filter(n => P.tables[n].role === "source" && P.tables[n].unique);
  const out = [];
  const used = new Set(P.mappings.map(m => m.source + ":" + m.col));
  for (const tv of tc.cols.filter(c => c !== P.cle)) {
    const natT = nature(P.cible, tv);
    if (natT === "id" || natT === "texte") continue;
    const cands = [];
    for (const sn of srcs)
      for (const sc of P.tables[sn].cols.filter(c => c !== P.cle)) {
        if (used.has(sn + ":" + sc)) continue;
        const natS = nature(sn, sc);
        const compat =
          natT === natS ||
          (["binaire", "nominale", "ordinale"].includes(natT) && ["binaire", "nominale", "ordinale"].includes(natS)) ||
          (natT === "continue" && natS === "continue");
        if (!compat) continue;
        const ns = Math.max(nameSim(tv, sc), nameSim(label(P.cible, tv), label(sn, sc)));
        const type = natT === "continue" ? "continue" : natT === "date" ? "datetime_h" : "categorielle";
        const m = { source: sn, col: sc, cible: tv, type, tol: type === "continue" ? null : type === "datetime_h" ? 24 : null };
        if (type === "continue") {
          const x = tc.rows.map(r => num(r[tv])).filter(isFinite);
          m.tol = x.length > 1 ? Math.round(0.05 * (S.quantile(x, 0.75) - S.quantile(x, 0.25) || S.sd(x)) * 100) / 100 : 0;
        }
        const st = concStats(type, m.tol, mappingPairs(m));
        const valScore =
          st.n >= 10
            ? isFinite(st.agreeIdx)
              ? Math.max(0, st.agreeIdx) * 0.5 + st.within / 200
              : type === "continue" || type === "datetime_h"
                ? st.within / 100
                : null
            : null; // kappa non calculable (variable constante) : l'accord brut n'est pas informatif
        const score = valScore === null ? ns * 0.6 : 0.3 * ns + 0.7 * valScore;
        const homonym = norm(tv) === norm(sc); /* même nom : toujours proposé, même discordant (c'est justement à contrôler) */
        if (score >= 0.35 || homonym) cands.push({ ...m, ns, valScore, score, n: st.n, within: st.within, homonym });
      }
    cands.sort((a, b) => b.homonym - a.homonym || b.score - a.score);
    cands.slice(0, 3).forEach(c => out.push(c));
  }
  return out.sort((a, b) => b.score - a.score);
}
function renderSugg(host) {
  const srcs = P.order.filter(n => P.tables[n].role === "source" && P.tables[n].unique);
  if (!srcs.length) {
    host.innerHTML = `<p class="lead">${T("Aucune table source à clé unique. Ajoutez un fichier (onglet Projet) ou agrégez une table longue.", "No unique-key source table.")}</p>`;
    return;
  }
  host.innerHTML = `<p class="lead">${T("Pour chaque variable du recueil, les colonnes des tables sources sont classées par un score combinant la ressemblance des noms et libellés (30 %) et l'accord des valeurs sur les mêmes identifiants (70 %, si au moins 10 paires). Sans paires comparables (variable vide dans le recueil), seul le nom compte et le score est plafonné à 0,6. Rien n'est appliqué sans votre validation.", "Columns ranked by name similarity (30%) and value agreement (70%).")}</p><div id="sg-tab"><p class="muted">${T("Calcul…", "Computing…")}</p></div>`;
  const tcols = P.tables[P.cible].cols.filter(c => c !== P.cle);
  host.insertAdjacentHTML(
    "beforeend",
    `<details class="card"><summary><b>${T("Créer une correspondance à la main", "Create a mapping manually")}</b></summary><div class="form grid3">
    <label>${T("Variable du recueil", "Target variable")}<select id="mm-t">${tcols.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select></label>
    <label>${T("Table source", "Source table")}<select id="mm-s">${srcs.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join("")}</select></label>
    <label>${T("Colonne source", "Source column")}<select id="mm-c"></select></label>
    <label>${T("Type", "Type")}<select id="mm-ty"><option value="continue">${T("continue", "continuous")}</option><option value="categorielle">${T("catégorielle / binaire", "categorical / binary")}</option><option value="datetime_h">${T("date-heure (écart en h)", "date-time (gap in h)")}</option></select></label>
    <label>${T("Tolérance", "Tolerance")}<input id="mm-tol" value="0"></label></div><button class="btn pri" id="mm-go">${T("Créer", "Create")}</button></details>`
  );
  const fillC = () => {
    const t = P.tables[$("#mm-s").value];
    $("#mm-c").innerHTML = t
      ? t.cols
          .filter(c => c !== P.cle)
          .map(c => `<option value="${esc(c)}">${esc(c)}</option>`)
          .join("")
      : "";
  };
  const fillTy = () => {
    const n = nature(P.cible, $("#mm-t").value);
    $("#mm-ty").value = n === "continue" ? "continue" : n === "date" ? "datetime_h" : "categorielle";
  };
  $("#mm-s").onchange = fillC;
  $("#mm-t").onchange = fillTy;
  fillC();
  fillTy();
  $("#mm-go").onclick = () => {
    const c = {
      cible: $("#mm-t").value,
      source: $("#mm-s").value,
      col: $("#mm-c").value,
      type: $("#mm-ty").value,
      tol: num($("#mm-tol").value)
    };
    if (!c.col) return;
    let k = P.mappings.length + 1,
      id;
    do {
      id = "A" + String(k++).padStart(2, "0");
    } while (P.mappings.some(x => x.id === id) || P.conc.defs.some(x => x.ID === id));
    P.mappings.push({
      id,
      ...c,
      tol: isFinite(c.tol) ? c.tol : null,
      desc: T("Créée à la main", "Created manually"),
      unite: unitOf(P.cible, c.cible)
    });
    P.validations[id] = { statut: "À revoir", commentaire: "", date: nowISO() };
    CT.sub = "corr";
    CT.sel = id;
    renderControle();
  };
  setTimeout(() => {
    const sg = suggestions();
    $("#sg-tab").innerHTML = sg.length
      ? `<div class="scroll"><table class="data"><thead><tr><th>${T("Variable du recueil", "Target")}</th><th>${T("Colonne proposée", "Proposed column")}</th><th class="r">${T("Score", "Score")}</th><th class="r">${T("Nom", "Name")}</th><th class="r">${T("Valeurs", "Values")}</th><th class="r">${T("Paires", "Pairs")}</th><th></th></tr></thead><tbody>
    ${sg
      .map(
        (
          c,
          i
        ) => `<tr><td>${esc(c.cible)}</td><td>${esc(c.source)} : ${esc(c.col)}<div class="muted">${esc(label(c.source, c.col))}</div></td><td class="r"><b>${fmtN(c.score, 2)}</b>${c.homonym ? ` <span class="pill warn">${T("même nom", "same name")}</span>` : ""}</td><td class="r">${fmtN(c.ns, 2)}</td><td class="r">${c.valScore === null ? "—" : fmtN(c.valScore, 2)}</td><td class="r">${c.n}</td>
      <td><button class="btn xs" data-i="${i}">${T("Créer la correspondance", "Create mapping")}</button></td></tr>`
      )
      .join("")}</tbody></table></div>`
      : `<p class="muted">${T("Aucune suggestion au-dessus du seuil.", "No suggestion above threshold.")}</p>`;
    $$("[data-i]", $("#sg-tab")).forEach(
      b =>
        (b.onclick = () => {
          const c = sg[+b.dataset.i];
          let k = P.mappings.length + 1,
            id;
          do {
            id = "A" + String(k++).padStart(2, "0");
          } while (P.mappings.some(x => x.id === id) || P.conc.defs.some(x => x.ID === id));
          P.mappings.push({
            id,
            cible: c.cible,
            source: c.source,
            col: c.col,
            type: c.type,
            tol: c.tol,
            desc: T("Créée à partir des suggestions (score ", "Created from suggestions (score ") + fmtN(c.score, 2) + ")",
            unite: unitOf(P.cible, c.cible)
          });
          P.validations[id] = { statut: "À revoir", commentaire: "", date: nowISO() };
          CT.sub = "corr";
          CT.sel = id;
          renderControle();
        })
    );
  }, 30);
}

/* ---------- Contrôles de cohérence ----------
   Règles génériques (toujours actives) : identifiants, valeurs hors liste ou hors bornes, chronologie de paires de dates déclarées
   (A ≤ B, proposées d'après les noms), durées calculées négatives ou trop longues.
   Règles métier propres à un projet : bibliothèque activable projet par projet (P.coh.lib), jamais appliquées d'office. */
const RULES = [
  {
    id: "dup",
    lib: T("Identifiants en double", "Duplicate keys"),
    need: [],
    f: rows => {
      const seen = new Map();
      rows.forEach((r, i) => {
        if (isMissing(r[P.cle])) return;
        const k = String(r[P.cle]);
        const a = seen.get(k);
        if (a) a.push(i);
        else seen.set(k, [i]);
      });
      return [...seen.values()].filter(v => v.length > 1).flat();
    }
  },
  {
    id: "nokey",
    lib: T("Lignes sans identifiant", "Rows without ID"),
    need: [],
    f: rows => rows.map((r, i) => (isMissing(r[P.cle]) ? i : -1)).filter(i => i >= 0)
  },
  {
    id: "list",
    lib: T("Valeurs hors liste ou hors bornes plausibles", "Out-of-list or implausible values"),
    need: [],
    f: rows => rows.map((r, i) => (P.tables[P.cible].cols.some(c => validateValue(P.cible, c, r[c])) ? i : -1)).filter(i => i >= 0)
  }
];
/** Bibliothèque de règles métier, activables par projet (aucune n'est active par défaut). */
const RULES_LIB = [
  {
    id: "poly",
    lib: T("Polymicrobien incohérent avec le nombre de germes", "Polymicrobial vs number of pathogens"),
    need: ["Polymicrobien", "Nb_germes"],
    f: rows =>
      rows
        .map((r, i) =>
          !isMissing(r.Polymicrobien) && isFinite(num(r.Nb_germes)) && (r.Polymicrobien === "Oui") !== num(r.Nb_germes) >= 2 ? i : -1
        )
        .filter(i => i >= 0)
  },
  {
    id: "amino",
    lib: T("Aminoside probabiliste sans antibiothérapie probabiliste", "Aminoglycoside without empirical therapy"),
    need: ["Aminoside_probabiliste", "ATB_probabiliste"],
    f: rows => rows.map((r, i) => (r.Aminoside_probabiliste === "Oui" && r.ATB_probabiliste !== "Oui" ? i : -1)).filter(i => i >= 0)
  },
  {
    id: "reint",
    lib: T("Réintervention = Non mais nombre de réinterventions > 0", "Reoperation No but count > 0"),
    need: ["Reintervention", "Nb_reinterventions"],
    f: rows => rows.map((r, i) => (r.Reintervention === "Non" && num(r.Nb_reinterventions) > 0 ? i : -1)).filter(i => i >= 0)
  },
  {
    id: "j30",
    lib: T("Décédé à J30 mais vivant à J90", "Dead at D30 but alive at D90"),
    need: ["Statut_J30", "Statut_J90"],
    f: rows => rows.map((r, i) => (r.Statut_J30 === "Décédé" && r.Statut_J90 === "Vivant" ? i : -1)).filter(i => i >= 0)
  },
  {
    id: "hcai",
    lib: T("Sous-type HCAI renseigné pour une péritonite communautaire", "HCAI subtype for community-acquired"),
    need: ["Caractere", "Sous_type_HCAI"],
    f: rows =>
      rows
        .map((r, i) => (r.Caractere === "Communautaire" && !isMissing(r.Sous_type_HCAI) && r.Sous_type_HCAI !== "NA" ? i : -1))
        .filter(i => i >= 0)
  }
];
/** Date lue quel que soit le format (convertie AAAA-MM-JJ, JJ/MM/AAAA, numéro de série Excel, objet Date). */
function cohDate(v) {
  if (isMissing(v)) return null;
  const d = toDate(v);
  if (d && !isNaN(d)) return d;
  if (typeof SC !== "undefined") {
    const r = SC.readDate(String(v));
    if (r && !r.partial && r.y) {
      const mo = r.a !== undefined ? r.b : r.mo,
        dd = r.a !== undefined ? r.a : r.d;
      const z = new Date(r.y, mo - 1, dd);
      return isNaN(z) ? null : z;
    }
  }
  return null;
}
function cohDateCols(t) {
  return t.cols.filter(c => {
    const d = dico(t.name, c) || {};
    if (d.Nature === "date") return true;
    if (!/dat|date|jour|heure|time|dt_|_dt|ddn/i.test(c)) return false;
    const v = t.rows
      .map(r => r[c])
      .filter(x => !isMissing(x))
      .slice(0, 50);
    return v.length && v.filter(x => cohDate(x)).length >= 0.8 * v.length;
  });
}
/** Paires (A ≤ B) proposées d'après les noms : début/fin d'un même nom, entrée/admission → sortie, intubation → extubation, ACR → sortie / LATA / extubation. */
const COH_PAIRS = [
  [/d[ée]but|start|deb\b/i, /fin\b|_fin|end\b|stop/i, true],
  [/admission|entr[ée]e|\badm\b/i, /sortie|discharge/i],
  [/admission|entr[ée]e|\badm\b/i, /intervention|chir|op[ée]ration/i],
  [/intubation|\biot\b/i, /extubation/i],
  [/\bacr\b|_acr|arr[eê]t.?card|cardiac.?arrest|\bac\b/i, /sortie|discharge|lata|extubation|d[ée]c[eè]s|death/i],
  [/naissance|\bddn\b|birth/i, /admission|entr[ée]e|inclusion|intervention|sortie/i],
  [/inclusion/i, /sortie|d[ée]c[eè]s|fin_suivi|dernier/i]
];
function cohSuggestPairs(t) {
  const D = cohDateCols(t);
  const out = [];
  const stem = c => c.toLowerCase().replace(/d[ée]but|start|fin|end|stop|date|_+/g, "");
  D.forEach(a =>
    D.forEach(b => {
      if (a === b) return;
      for (const [ra, rb, same] of COH_PAIRS) {
        if (!ra.test(a) || !rb.test(b) || ra.test(b)) continue;
        if (same && stem(a) !== stem(b)) continue;
        if (!out.some(p => p[0] === a && p[1] === b)) out.push([a, b]);
      }
    })
  );
  return out;
}
function cohState() {
  P.coh = P.coh || {};
  const c = P.coh;
  if (!Array.isArray(c.pairs)) c.pairs = null;
  if (!Array.isArray(c.lib)) c.lib = [];
  if (!isFinite(c.durMax)) c.durMax = 365;
  return c;
}
function cohPairs(t) {
  const c = cohState();
  if (c.pairs === null) c.pairs = cohSuggestPairs(t).map(([a, b]) => ({ a, b, auto: true }));
  return c.pairs.filter(p => t.cols.includes(p.a) && t.cols.includes(p.b));
}
function cohRun(t) {
  const c = cohState();
  const res = RULES.map(r => ({ ...r, idx: r.f(t.rows) }));
  cohPairs(t).forEach(p =>
    res.push({
      id: "chrono:" + p.a + ">" + p.b,
      lib: T(`Chronologie : ${p.a} postérieure à ${p.b}`, `Chronology: ${p.a} after ${p.b}`),
      pair: p,
      idx: t.rows
        .map((r, i) => {
          const A = cohDate(r[p.a]),
            B = cohDate(r[p.b]);
          return A && B && A > B ? i : -1;
        })
        .filter(i => i >= 0)
    })
  );
  const durCols = t.cols.filter(
    col => /dur[ée]e|d[ée]lai|duration|delay|_j$|_jours?$|los\b/i.test(col) && vNatureSafe(t.name, col) === "continue"
  );
  if (durCols.length)
    res.push({
      id: "dur",
      lib: T(
        `Durées calculées négatives ou supérieures à ${c.durMax} jours (${durCols.join(", ")})`,
        `Durations negative or above ${c.durMax} days`
      ),
      idx: t.rows
        .map((r, i) =>
          durCols.some(col => {
            const v = num(r[col]);
            return isFinite(v) && (v < 0 || v > c.durMax);
          })
            ? i
            : -1
        )
        .filter(i => i >= 0)
    });
  RULES_LIB.filter(r => c.lib.includes(r.id) && r.need.every(x => t.cols.includes(x))).forEach(r =>
    res.push({ ...r, idx: r.f(t.rows), metier: true })
  );
  return res;
}
function vNatureSafe(tn, col) {
  const d = dico(tn, col);
  if (d && d.Nature) return NAT_BASE[d.Nature] || d.Nature;
  const v = P.tables[tn].rows
    .map(r => r[col])
    .filter(x => !isMissing(x))
    .slice(0, 50);
  return v.length && v.every(x => isFinite(num(x))) ? "continue" : "texte";
}
function renderCoh(host) {
  const t = P.tables[P.cible];
  const c = cohState();
  const res = cohRun(t);
  const D = cohDateCols(t);
  const pairs = cohPairs(t);
  host.innerHTML = `<p class="lead">${T("Règles génériques : identifiants, valeurs hors liste ou hors bornes plausibles du dictionnaire, chronologie des dates (A doit précéder B), durées calculées. Les règles métier d'un projet se choisissent dans la bibliothèque ci-dessous ; aucune n'est appliquée d'office.", "Generic rules plus optional domain rules.")}</p>
   <table class="data"><thead><tr><th>${T("Règle", "Rule")}</th><th class="r">${T("Lignes concernées", "Rows")}</th><th>${T("Identifiants (extrait)", "IDs (sample)")}</th></tr></thead><tbody>
   ${res
     .map(
       r =>
         `<tr><td>${esc(r.lib)}${r.metier ? ` <span class="pill muted">${T("règle métier", "domain rule")}</span>` : ""}</td><td class="r ${r.idx.length ? "hlr" : ""}">${r.idx.length}</td><td class="muted">${r.idx
           .slice(0, 12)
           .map(i => esc(t.rows[i][P.cle]))
           .join(", ")}${r.idx.length > 12 ? " …" : ""}</td></tr>`
     )
     .join("")}</tbody></table>
   <p><button class="btn" id="coh-x">${T("Exporter la liste des anomalies (CSV)", "Export anomalies (CSV)")}</button></p>
   <details class="checks" ${pairs.length ? "" : "open"}><summary>${T(`Chronologie des dates : ${pairs.length} paire(s) contrôlée(s)`, `Date chronology: ${pairs.length} pair(s)`)}</summary>
   <p class="muted small">${T("Chaque paire « A ≤ B » signale les lignes où la date A est postérieure à la date B (dates converties ou non). Les paires marquées « proposée » ont été déduites des noms de colonnes ; retirez celles qui ne s'appliquent pas.", "Each A ≤ B pair flags rows where A is after B.")}</p>
   <ul class="plain">${pairs.map((p, k) => `<li><code>${esc(p.a)}</code> ≤ <code>${esc(p.b)}</code> ${p.auto ? `<span class="pill muted">${T("proposée", "suggested")}</span>` : ""} <button class="btn xs" data-cohrm="${k}" aria-label="${esc(T("Retirer la paire", "Remove pair") + " " + p.a + " ≤ " + p.b)}">✕</button></li>`).join("") || `<li class="muted">${T("Aucune paire.", "No pair.")}</li>`}</ul>
   ${D.length >= 2 ? `<div class="form grid3"><label>${T("Date A (antérieure)", "Date A (earlier)")}<select id="coh-a">${D.map(x => `<option>${esc(x)}</option>`).join("")}</select></label><label>${T("Date B (postérieure)", "Date B (later)")}<select id="coh-b">${D.map((x, k) => `<option ${k === 1 ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label><div><button class="btn sm" id="coh-add">${T("Ajouter la paire", "Add pair")}</button> <button class="btn sm" id="coh-sugg">${T("Reproposer d'après les noms", "Re-suggest from names")}</button></div></div>` : `<p class="muted">${T("Moins de deux colonnes de dates reconnues dans la table cible.", "Fewer than two date columns.")}</p>`}
   <label>${T("Durée maximale plausible (jours)", "Maximum plausible duration (days)")}<input type="number" id="coh-dmax" value="${c.durMax}" style="width:90px"></label></details>
   <details class="checks"><summary>${T(`Bibliothèque de règles métier (${c.lib.length} active(s))`, `Domain rule library (${c.lib.length} active)`)}</summary><p class="muted small">${T("Ces règles viennent d'autres projets : cochez celles qui s'appliquent au vôtre. Elles ne s'exécutent que si leurs colonnes existent.", "Rules from other projects: tick those that apply.")}</p>
   ${RULES_LIB.map(r => {
     const ok = r.need.every(x => t.cols.includes(x));
     return `<label class="chk"><input type="checkbox" data-cohlib="${r.id}" ${c.lib.includes(r.id) ? "checked" : ""}> ${esc(r.lib)} <span class="muted small">(${r.need.join(", ")}${ok ? "" : T(" — colonnes absentes", " — columns missing")})</span></label>`;
   }).join("")}</details>`;
  $("#coh-x").onclick = () => {
    const rows = res.flatMap(r => r.idx.map(i => ({ Regle: r.lib, [P.cle]: t.rows[i][P.cle] })));
    download("anomalies_coherence.csv", csvOf(rows, ["Regle", P.cle]), "text/csv");
  };
  $$("[data-cohrm]", host).forEach(
    b =>
      (b.onclick = () => {
        const p = pairs[+b.dataset.cohrm];
        c.pairs = c.pairs.filter(x => x !== p);
        renderCoh(host);
      })
  );
  const add = $("#coh-add", host);
  if (add)
    add.onclick = () => {
      const a = $("#coh-a").value,
        b = $("#coh-b").value;
      if (a === b) {
        toast(T("Choisissez deux dates différentes.", "Choose two different dates."), "warn");
        return;
      }
      if (!c.pairs.some(x => x.a === a && x.b === b)) c.pairs.push({ a, b });
      renderCoh(host);
    };
  const sg = $("#coh-sugg", host);
  if (sg)
    sg.onclick = () => {
      cohSuggestPairs(t).forEach(([a, b]) => {
        if (!c.pairs.some(x => x.a === a && x.b === b)) c.pairs.push({ a, b, auto: true });
      });
      renderCoh(host);
    };
  $("#coh-dmax", host).onchange = e => {
    const v = num(e.target.value);
    if (isFinite(v) && v > 0) c.durMax = v;
    renderCoh(host);
  };
  $$("[data-cohlib]", host).forEach(
    cb =>
      (cb.onchange = () => {
        c.lib = cb.checked ? [...new Set([...c.lib, cb.dataset.cohlib])] : c.lib.filter(x => x !== cb.dataset.cohlib);
        renderCoh(host);
      })
  );
}

/* ---------- Agrégation d'une table longue (ex. export ICCA brut) ---------- */
function renderAgg(host) {
  const longs = P.order.filter(n => P.tables[n].role !== "cible");
  host.innerHTML = `<p class="lead">${T("Transforme une table « longue » (plusieurs lignes par identifiant : mesures horodatées, prescriptions…) en une variable par identifiant, dans une fenêtre autour d'une date de référence du recueil. La règle est documentée au dictionnaire et reproduite dans les scripts R/Python.", "Turns a long table into one variable per ID around a reference date.")}</p>
   <div class="form grid3">
    <label>${T("Table longue", "Long table")}<select id="ag-t">${longs.map(n => `<option>${esc(n)}</option>`).join("")}</select></label>
    <label>${T("Colonne identifiant (= clé du recueil)", "ID column")}<select id="ag-k"></select></label>
    <label>${T("Colonne date/heure de la mesure (ou début)", "Time column (or start)")}<select id="ag-time"></select></label>
    <label>${T("Colonne date de fin (durées)", "End column (durations)")}<select id="ag-end"><option value="">—</option></select></label>
    <label>${T("Colonne concept (facultatif)", "Concept column (optional)")}<select id="ag-c"><option value="">—</option></select></label>
    <label>${T("Valeur du concept à retenir", "Concept value")}<input id="ag-cv" placeholder="ex. Lactate"></label>
    <label>${T("Colonne valeur", "Value column")}<select id="ag-v"></select></label>
    <label>${T("Date de référence (recueil)", "Reference date (target)")}<select id="ag-ref">${P.tables[P.cible].cols
      .filter(c => nature(P.cible, c) === "date" || /date|t0/i.test(c))
      .map(c => `<option>${esc(c)}</option>`)
      .join("")}</select></label>
    <label>${T("Fenêtre (heures) : début ; fin", "Window (hours): start; end")}<input id="ag-w" value="-24 ; 24"></label>
    <label>${T("Fonction", "Function")}<select id="ag-f"><option value="proche">${T("valeur la plus proche de la référence", "nearest to reference")}</option><option value="premier">${T("première", "first")}</option><option value="dernier">${T("dernière", "last")}</option><option value="min">min</option><option value="max">max</option><option value="moyenne">${T("moyenne", "mean")}</option><option value="n">${T("nombre de mesures", "count")}</option><option value="oui">${T("présence (Oui/Non)", "presence (Yes/No)")}</option><option value="duree">${T("durée cumulée (h, réunion des intervalles)", "cumulative duration (h)")}</option></select></label>
    <label>${T("Bornes plausibles (min ; max)", "Plausible range (min; max)")}<input id="ag-b" placeholder="ex. 0 ; 30"></label>
    <label>${T("Nom de la nouvelle variable", "New variable name")}<input id="ag-n" value="Nouvelle_variable"></label></div>
   <button class="btn pri" id="ag-go">${T("Calculer et ajouter comme variable candidate", "Compute and add as candidate")}</button><div id="ag-res"></div>`;
  const fill = () => {
    const t = P.tables[$("#ag-t").value];
    if (!t) return;
    const opts = t.cols.map(c => `<option>${esc(c)}</option>`).join("");
    $("#ag-k").innerHTML = opts;
    $("#ag-time").innerHTML = opts;
    $("#ag-v").innerHTML = opts;
    $("#ag-c").innerHTML = `<option value="">—</option>` + opts;
    $("#ag-end").innerHTML = `<option value="">—</option>` + opts;
    const guess = (sel, re) => {
      const c = t.cols.find(x => re.test(x));
      if (c) $(sel).value = c;
    };
    guess("#ag-k", new RegExp("^" + P.cle + "$|id", "i"));
    guess("#ag-time", /time|date|debut|start|heure/i);
    guess("#ag-v", /value|valeur/i);
    guess("#ag-c", /concept|analyte|libel|label|classe/i);
    guess("#ag-end", /fin|end/i);
  };
  $("#ag-t").onchange = fill;
  fill();
  $("#ag-go").onclick = () => {
    const spec = {
      table: $("#ag-t").value,
      key: $("#ag-k").value,
      time: $("#ag-time").value,
      end: $("#ag-end").value,
      concept: $("#ag-c").value,
      cval: $("#ag-cv").value.trim(),
      value: $("#ag-v").value,
      ref: $("#ag-ref").value,
      w: $("#ag-w").value.split(/[;,]/).map(num),
      f: $("#ag-f").value,
      bounds: $("#ag-b").value.split(/[;,]/).map(num),
      name: $("#ag-n").value.trim()
    };
    const r = aggregateLong(spec);
    if (!r) return;
    $("#ag-res").innerHTML =
      `<p class="okline">${r.filled} / ${r.total} ${T("identifiants renseignés", "IDs filled")} (${r.nonzero} ${T("non nuls", "non-zero")}). ${T("Variable ajoutée à la table « Variables_derivees » (rôle source) : examinez-la dans l'onglet Variables candidates.", "Added to « Variables_derivees ».")}</p>${r.skipT ? `<div class="issues"><div>⚠ ${r.skipT} ${T("ligne(s) ignorée(s) faute de date de mesure ou de date de référence lisible (nécessaires pour cette fonction ou la fenêtre choisie).", "row(s) skipped: missing measurement or reference date.")}</div></div>` : ""}`;
  };
}
function aggregateLong(s) {
  const t = P.tables[s.table];
  const tc = P.tables[P.cible];
  if (!s.name || !/^[A-Za-z_][\w]*$/.test(s.name)) {
    toast(T("Nom de variable invalide (lettres, chiffres, _).", "Invalid name."), "err");
    return null;
  }
  const ref = new Map(tc.rows.map(r => [String(r[P.cle]), toDate(r[s.ref])]));
  const [a, b] = [isFinite(s.w[0]) ? s.w[0] : -Infinity, isFinite(s.w[1]) ? s.w[1] : Infinity];
  const [lo, hi] = [s.bounds[0], s.bounds[1]];
  const groups = new Map();
  // les dates ne sont exigées que si la fonction en dépend (plus proche, première, dernière, durée) ou si une fenêtre est fixée
  const needT = ["proche", "premier", "dernier", "duree"].includes(s.f) || isFinite(s.w[0]) || isFinite(s.w[1]);
  let skipT = 0;
  for (const r of t.rows) {
    if (s.concept && s.cval && String(r[s.concept]) !== s.cval) continue;
    if (isMissing(r[s.key])) continue;
    const k = String(r[s.key]);
    let dh = 0,
      dhe = 0;
    if (needT) {
      const t0 = ref.get(k);
      const tm = toDate(r[s.time]);
      if (!t0 || !tm) {
        skipT++;
        continue;
      }
      dh = (tm - t0) / 3.6e6;
      const te = s.end ? toDate(r[s.end]) : null;
      dhe = te ? (te - t0) / 3.6e6 : dh;
      if (s.f === "duree" ? dhe < a || dh > b : dh < a || dh > b) continue;
    }
    const v = num(r[s.value]);
    if (s.f !== "oui" && s.f !== "n" && s.f !== "duree" && (!isFinite(v) || (isFinite(lo) && v < lo) || (isFinite(hi) && v > hi))) continue;
    (groups.get(k) || groups.set(k, []).get(k)).push({ dh, dhe, v });
  }
  const out = new Map();
  for (const [k, g] of groups) {
    let val = null;
    const vs = g.map(x => x.v).filter(isFinite);
    switch (s.f) {
      case "proche":
        val = g.filter(x => isFinite(x.v)).sort((x, y) => Math.abs(x.dh) - Math.abs(y.dh))[0]?.v ?? null;
        break;
      case "premier":
        val = g.filter(x => isFinite(x.v)).sort((x, y) => x.dh - y.dh)[0]?.v ?? null;
        break;
      case "dernier":
        val = g.filter(x => isFinite(x.v)).sort((x, y) => y.dh - x.dh)[0]?.v ?? null;
        break;
      case "min":
        val = vs.length ? minMax(vs)[0] : null;
        break;
      case "max":
        val = vs.length ? minMax(vs)[1] : null;
        break;
      case "moyenne":
        val = vs.length ? Math.round(S.mean(vs) * 100) / 100 : null;
        break;
      case "n":
        val = g.length;
        break;
      case "oui":
        val = "Oui";
        break;
      case "duree": {
        const iv = g
          .map(x => [Math.max(x.dh, a), Math.min(x.dhe, b)])
          .filter(x => x[1] > x[0])
          .sort((x, y) => x[0] - y[0]);
        let tot = 0,
          cur = null;
        for (const x of iv) {
          if (!cur || x[0] > cur[1]) {
            if (cur) tot += cur[1] - cur[0];
            cur = [...x];
          } else cur[1] = Math.max(cur[1], x[1]);
        }
        if (cur) tot += cur[1] - cur[0];
        val = Math.round(tot * 10) / 10;
        break;
      }
    }
    out.set(k, val);
  }
  const present = new Set(t.rows.map(r => String(r[s.key])));
  if (s.f === "oui" || s.f === "n" || s.f === "duree")
    tc.rows.forEach(r => {
      const k = String(r[P.cle]);
      if (!out.has(k) && present.has(k)) out.set(k, s.f === "oui" ? "Non" : 0);
    });
  let dv = P.tables.Variables_derivees;
  if (!dv) {
    addTable(
      "Variables_derivees",
      tc.rows.map(r => ({ [P.cle]: r[P.cle] }))
    );
    dv = P.tables.Variables_derivees;
    dv.role = "source";
    dv.key = P.cle;
    dv.unique = true;
  }
  const fl = {
    proche: "valeur la plus proche de la référence",
    premier: "première valeur",
    dernier: "dernière valeur",
    min: "minimum",
    max: "maximum",
    moyenne: "moyenne",
    n: "nombre de mesures",
    oui: "présence",
    duree: "durée cumulée (réunion des intervalles)"
  }[s.f];
  const regle = `${fl} de ${s.table}.${s.value}${s.concept && s.cval ? ` (${s.concept} = ${s.cval})` : ""} dans [${s.ref} ${a >= 0 ? "+" : ""}${a} h ; ${s.ref} ${b >= 0 ? "+" : ""}${b} h]${isFinite(lo) || isFinite(hi) ? ` ; bornes ${lo} à ${hi}` : ""}`;
  addColumn("Variables_derivees", s.name, out, {
    Libelle_FR: s.name.replace(/_/g, " "),
    Description: regle,
    Regle_derivation: regle,
    Source: s.table,
    Statut: "Candidate",
    Nature: s.f === "oui" ? "binaire" : "continue",
    Type: s.f === "oui" ? "Liste" : "Nombre",
    Valeurs_autorisees: s.f === "oui" ? "Oui, Non" : null
  });
  (P.aggs = P.aggs || []).push(s);
  TK = null;
  const vals = [...out.values()];
  return {
    filled: vals.filter(v => !isMissing(v)).length,
    nonzero: vals.filter(v => !isMissing(v) && v !== 0 && v !== "Non").length,
    total: tc.rows.length,
    skipT
  };
}

/* ---------- Variables candidates (colonnes des sources non intégrées au recueil) ---------- */
function renderCandidats() {
  const host = $("#v-candidats");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  purgePlots(host);
  const tc = P.tables[P.cible];
  const mapped = new Set(P.mappings.map(m => m.source + ":" + m.col));
  const srcs = P.order.filter(n => P.tables[n].role === "source" && P.tables[n].unique);
  const list = srcs.flatMap(n =>
    P.tables[n].cols.filter(c => c !== P.cle && !mapped.has(n + ":" + c) && !tc.cols.includes(c)).map(c => ({ n, c }))
  );
  host.innerHTML = `<p class="lead">${T("Variables disponibles dans les sources mais absentes du recueil. Pour chacune : définition, fenêtre, unité, type, complétude, distribution et valeurs atypiques. Ajoutez au recueil celles qui servent les objectifs du protocole ; écartez les autres en notant la raison.", "Source variables not in the target.")}</p>
   <div class="toolbar"><label>${T("Source", "Source")}<select id="cd-src"><option value="">${T("toutes", "all")}</option>${srcs.map(n => `<option>${esc(n)}</option>`).join("")}</select></label>
   <label>${T("Trier par", "Sort by")}<select id="cd-sort"><option value="c">${T("complétude", "completeness")}</option><option value="n">${T("nom", "name")}</option></select></label></div><div class="cards" id="cd-list"></div>`;
  const draw = () => {
    const src = $("#cd-src").value;
    let L = list.filter(x => !src || x.n === src).map(x => ({ ...x, p: profile(x.n, x.c) }));
    L.sort($("#cd-sort").value === "c" ? (a, b) => a.p.pmiss - b.p.pmiss : (a, b) => a.c.localeCompare(b.c));
    $("#cd-list").innerHTML =
      L.map((x, i) => {
        const d = x.p.dico || {};
        const ec = P.ecartees[x.n + ":" + x.c];
        const D = x.p.desc;
        return `<article class="vcard ${ec ? "dim" : ""}"><header>${badge(x.p.nat)} <b>${esc(x.c)}</b> <span class="muted">${esc(x.n)}</span></header>
        <p>${esc(label(x.n, x.c))}</p><p class="def">${esc(d.Description || T("Pas de définition au dictionnaire.", "No definition."))}</p>
        <dl><dt>${T("Unité", "Unit")}</dt><dd>${esc(d.Unite || "—")}</dd><dt>${T("Règle / fenêtre", "Rule / window")}</dt><dd>${esc(d.Regle_derivation || "—")}</dd>
        <dt>${T("Complétude", "Completeness")}</dt><dd>${x.p.n} / ${x.p.N} (${fmtN(100 * (1 - x.p.pmiss))} %)</dd>
        ${D && D.n ? `<dt>${T("Moy. ± ET", "Mean ± SD")}</dt><dd>${fmtN(D.mean, 2)} ± ${fmtN(D.sd, 2)}</dd><dt>${T("Méd. [IQR]", "Med [IQR]")}</dt><dd>${fmtN(D.median, 2)} [${fmtN(D.q1, 2)} ; ${fmtN(D.q3, 2)}]</dd><dt>Min ; Max</dt><dd>${fmtN(D.min, 2)} ; ${fmtN(D.max, 2)}</dd><dt>${T("Atypiques", "Outliers")}</dt><dd>${D.outliers} (${T("extrêmes", "extreme")} ${D.extremes})</dd>` : ""}
        ${
          x.p.counts
            ? `<dt>${T("Répartition", "Distribution")}</dt><dd>${x.p.counts
                .slice(0, 4)
                .map(([k, c]) => `${esc(k)} ${fmtPct(c, x.p.n)} %`)
                .join(" · ")}</dd>`
            : ""
        }</dl>
        ${x.p.issues.length ? `<div class="issues">${x.p.issues.map(s => `<div>⚠ ${esc(s)}</div>`).join("")}</div>` : ""}
        <div class="mini" id="cdp-${i}"></div>
        <footer><button class="btn sm pri" data-add="${i}">${T("Ajouter au recueil", "Add to target")}</button><button class="btn sm" data-ec="${i}">${ec ? T("Réintégrer", "Restore") : T("Écarter", "Dismiss")}</button>${ec ? `<span class="muted">${esc(ec)}</span>` : ""}</footer></article>`;
      }).join("") || `<p class="muted">${T("Aucune variable candidate.", "No candidate.")}</p>`;
    L.forEach((x, i) =>
      miniPlot(
        $("#cdp-" + i),
        x.p,
        P.tables[x.n].rows.map(r => r[x.c])
      )
    );
    $$("[data-add]").forEach(
      b =>
        (b.onclick = () => {
          const x = L[+b.dataset.add];
          const src = P.tables[x.n];
          const vals = new Map(src.rows.filter(r => !isMissing(r[P.cle])).map(r => [String(r[P.cle]), r[x.c]]));
          const d = dico(x.n, x.c) || {};
          addColumn(P.cible, x.c, vals, {
            ...Object.fromEntries(DICO_COLS.map(k => [k, d[k] ?? null])),
            Statut: "Ajoutée depuis " + x.n,
            Source: x.n
          });
          P.log.push({
            Date: nowISO(),
            Table: P.cible,
            Cle: "—",
            Variable: x.c,
            Ancienne_valeur: "",
            Nouvelle_valeur: "(colonne ajoutée)",
            Source: x.n,
            Note: d.Regle_derivation || ""
          });
          toast(T("Variable ajoutée au recueil : ", "Added: ") + x.c, "ok");
          renderCandidats();
        })
    );
    $$("[data-ec]").forEach(
      b =>
        (b.onclick = async () => {
          const x = L[+b.dataset.ec];
          const k = x.n + ":" + x.c;
          if (P.ecartees[k]) {
            delete P.ecartees[k];
            draw();
            return;
          }
          const r = await modal(
            T("Écarter la variable", "Dismiss"),
            `<label>${T("Raison", "Reason")}<input id="ec-r" placeholder="${T("ex. hors objectifs, trop de manquants, unité douteuse", "e.g. out of scope")}"></label>`,
            [
              { label: T("Annuler", "Cancel"), value: null },
              { label: "OK", primary: true, value: ov => $("#ec-r", ov).value || "—" }
            ]
          );
          if (r) {
            P.ecartees[k] = r;
            draw();
          }
        })
    );
  };
  $("#cd-src").onchange = draw;
  $("#cd-sort").onchange = draw;
  draw();
}
