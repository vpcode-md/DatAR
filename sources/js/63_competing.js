// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* ---------- Risques concurrents (lot 3, § 2.6) ----------
   Statut à trois modalités ou plus : évènement d'intérêt (opts.event), censure (opts.cens), les autres = évènements concurrents
   (ou opts.compet : liste « a;b »). Présentation « cif » : incidence cumulée d'Aalen-Johansen par groupe (pondérée si opts.wvar),
   IC 95 % par transformation log (erreur-type du jackknife infinitésimal, comme survfit), test de Gray (ρ = 0, stratifiable par opts.strata).
   Présentation « models » : modèle de Fine et Gray (sHR, IPCW comme survival::finegray, Breslow, erreurs robustes par sujet ou par grappe)
   et Cox cause-spécifique (évènement d'intérêt et évènement concurrent ; Efron ; pondéré, stratifié, erreurs robustes ou groupées). */
const CR_CENS_RE = /^(0|non|no|aucun|aucune|none|censur|cens|vivant|alive|perdu|lost|en vie|sans|event-free|ni l)/i;
function crLevels(data, rows, o) {
  let lv = [];
  try {
    lv = levelsOfVar(data, o.status, rows);
  } catch (e) {
    lv = [];
  }
  const L = lv.map(String);
  const cens = o.cens ? parseLevelSet(o.cens, L) : L.filter(l => CR_CENS_RE.test(l.trim()));
  const ev = o.event ? String(o.event) : "";
  const compet = o.compet
    ? parseLevelSet(o.compet, L).filter(l => l !== ev && !cens.includes(l))
    : L.filter(l => l !== ev && !cens.includes(l));
  return { lv: L, ev, cens, compet, ok: !!ev && L.includes(ev) && cens.length > 0 && compet.length > 0 };
}
function crData(spec, data, rows) {
  const o = spec.opts || {};
  const SD = survData(spec, data, rows);
  const C = crLevels(data, rows, o);
  const H = SD.H;
  const raw = rows.map(r => (isMissing(r[o.status]) ? null : String(r[o.status])));
  let m = raw.map(s => (s === null ? NaN : s === C.ev ? 1 : C.compet.includes(s) ? 2 : C.cens.includes(s) ? 0 : NaN));
  /* temps de survData : déjà tronqué à l'horizon ; un évènement au-delà de l'horizon devient une censure */
  const t0 =
    SD.mode === "dates"
      ? rows.map(r => {
          const a = dayNum(r[o.t0]),
            b = dayNum(r[o.t1]);
          return isFinite(a) && isFinite(b) ? (b - a) / (UNIT_DAYS[o.unit || "jours"] || 1) : NaN;
        })
      : rows.map(r => num(r[spec.time]));
  if (H) m = m.map((s, i) => (isFinite(t0[i]) && t0[i] > H ? 0 : s));
  const ok = SD.time.map((t, i) => isFinite(t) && (m[i] === 0 || m[i] === 1 || m[i] === 2));
  return { ...SD, m, C, ok, nOk: ok.filter(Boolean).length, nUncl: raw.filter((s, i) => s !== null && !isFinite(m[i])).length };
}
function crErr(R, C, o) {
  if (!o.status)
    return T("Choisissez la variable de statut (évènement d'intérêt, évènement concurrent, censure).", "Choose the status variable.");
  if (C.lv.length < 3)
    return T(
      "La variable de statut doit avoir au moins trois modalités (évènement d'intérêt, évènement concurrent, censure).",
      "The status variable needs at least three levels."
    );
  if (!C.ev) return T("Choisissez la modalité « évènement d'intérêt ».", "Choose the event-of-interest level.");
  if (!C.cens.length)
    return T("Indiquez la modalité « censure » (sujets sans évènement à la fin du suivi).", "Indicate the censoring level.");
  if (!C.compet.length)
    return T(
      "Aucune modalité « évènement concurrent » : toutes les modalités sont l'évènement d'intérêt ou la censure.",
      "No competing-event level."
    );
  return null;
}
const crCI = (F, se) => {
  if (!(F > 0) || !isFinite(se)) return [F, F];
  const z = S.qnorm(1 - SET.alpha / 2);
  const k = Math.exp((z * se) / F);
  return [F / k, Math.min(1, F * k)];
};
function aCrisk(spec) {
  const { data, rows } = prepare(spec);
  const R = baseRes(spec, data, rows);
  const o = (spec.opts = spec.opts || {});
  const d = o.dec ?? 1;
  if ((o.tmode || "duree") === "duree" ? !spec.time : !(o.t0 && o.t1)) {
    R.error = T(
      "Choisissez la variable de temps (durée), ou les deux dates (début et fin).",
      "Choose the time variable, or start and end dates."
    );
    return R;
  }
  const CD = crData(spec, data, rows);
  const e0 = crErr(R, CD.C, o);
  if (e0) {
    R.error = e0;
    return R;
  }
  R.tags.add("crisk");
  if (!CD.nOk) {
    R.error = T("Aucune observation avec un temps et un statut renseignés.", "No observation with both time and status.");
    return R;
  }
  const { time, m, C } = CD;
  const u = CD.unitLab ? " " + CD.unitLab : "";
  const ts = survTimes(o);
  const W = o.wvar ? rows.map(r => num(r[o.wvar])) : null;
  const STR = o.strata ? rows.map(r => (isMissing(r[o.strata]) ? null : String(r[o.strata]))) : null;
  const G = spec.group ? groupsOf(data, rows, spec.group) : null;
  const gl = G ? G.lv : [];
  const gOf = rows.map(r => (G ? G.of(r) : "Tous"));
  let idx = rows
    .map((_, i) => i)
    .filter(i => CD.ok[i] && (!W || (isFinite(W[i]) && W[i] > 0)) && (!STR || STR[i] !== null) && gOf[i] !== null);
  const nWx = W ? CD.nOk - idx.length : 0;
  const evLab = `${CD.stLabel} = ${C.ev}`,
    cpLab = C.compet.join(T(" ou ", " or "));
  const show = o.show && o.show !== "auto" ? o.show : spec.vars.length ? "models" : "cif";
  const lvls = G ? gl : ["Tous"];
  if (show === "cif") {
    R.cols = [
      G ? vLabel(data, spec.group) : T("Population", "Population"),
      "N",
      T("Évènement d'intérêt, n", "Event of interest, n"),
      T("Évènement concurrent, n", "Competing event, n"),
      ...ts.map(t => T(`Incidence cumulée à ${fmtN(t, 0)}${u}, % [IC 95 %]`, `Cumulative incidence at ${fmtN(t, 0)}${u}, % [95% CI]`))
    ];
    const C0 = pal();
    const traces = [];
    R.crisk = { groups: [] };
    const line = (lab, ix, col, bold) => {
      const f = M.ajCIF(
        ix.map(i => time[i]),
        ix.map(i => m[i]),
        { causes: [1, 2], w: W ? ix.map(i => W[i]) : null }
      );
      const cell = (a, c) => {
        const [lo, hi] = crCI(a.F[c], a.se[c]);
        return a.F[c] > 0 ? `${fmtN(100 * a.F[c], d)} [${fmtN(100 * lo, d)} ; ${fmtN(100 * hi, d)}]` : "0";
      };
      const ats = ts.map(t => f.at(t));
      R.rows.push({ c: [lab, String(f.n), String(f.events[0]), String(f.events[1]), ...ats.map(a => cell(a, 0))], bold });
      R.rows.push({
        c: [T(`   dont évènement concurrent (${cpLab})`, `   competing event (${cpLab})`), "", "", "", ...ats.map(a => cell(a, 1))],
        indent: true,
        muted: true
      });
      R.crisk.groups.push({ lab, n: f.n, ev: f.events, at: ats.map(a => ({ t: a.t, F: a.F, se: a.se })) });
      if (col) {
        const pts = f.curve().map(p => ({ t: p.t, F: p.F }));
        const xs = [0],
          y1 = [0],
          y2 = [0];
        pts.forEach(p => {
          xs.push(p.t);
          y1.push(100 * p.F[0]);
          y2.push(100 * p.F[1]);
        });
        const tmax = Math.max(...ix.map(i => time[i]));
        xs.push(tmax);
        y1.push(y1[y1.length - 1]);
        y2.push(y2[y2.length - 1]);
        traces.push({
          type: "scatter",
          mode: "lines",
          line: { shape: "hv", color: col, width: 2 },
          name: `${lab} — ${C.ev}`,
          x: xs,
          y: y1
        });
        traces.push({
          type: "scatter",
          mode: "lines",
          line: { shape: "hv", color: col, width: 1.5, dash: "dot" },
          name: `${lab} — ${cpLab}`,
          x: xs,
          y: y2
        });
      }
      return f;
    };
    if (G) {
      line(T("Ensemble", "Overall"), idx, null, true);
      gl.forEach((l, k) =>
        line(
          lvShow(data, spec.group, l),
          idx.filter(i => gOf[i] === l),
          C0[k % C0.length],
          false
        )
      );
    } else line(T("Ensemble", "Overall"), idx, C0[0], true);
    R.plots = [
      {
        name: T(
          `Incidence cumulée de ${evLab} (trait plein) et de l'évènement concurrent (pointillés)`,
          `Cumulative incidence of ${evLab} (solid) and of the competing event (dotted)`
        ),
        traces,
        layout: {
          xaxis: { title: { text: CD.tLabel + (CD.unitLab ? ` (${CD.unitLab})` : "") }, rangemode: "tozero" },
          yaxis: { title: { text: T("Incidence cumulée (%)", "Cumulative incidence (%)") }, rangemode: "tozero" }
        }
      }
    ];
    if (G && gl.length >= 2) {
      const gr = M.grayTest(
        idx.map(i => time[i]),
        idx.map(i => m[i]),
        idx.map(i => gOf[i]),
        STR ? idx.map(i => STR[i]) : null
      );
      if (isFinite(gr.chi2)) {
        R.p = gr.p;
        R.tags.add("gray");
        R.crisk.gray = { chi2: gr.chi2, df: gr.df, p: gr.p };
        R.notes.push(
          T(
            `Test de Gray${STR ? ` stratifié sur ${vLabel(data, o.strata)}` : ""} (comparaison des incidences cumulées de l'évènement d'intérêt) : χ²(${gr.df}) = ${fmtN(gr.chi2, 2)}, ${pEq(gr.p)}${W ? " ; test non pondéré (il n'est pas défini avec des poids : la comparaison pondérée repose sur le modèle de Fine et Gray)" : ""}.`,
            `Gray's test${STR ? " (stratified)" : ""}: χ²(${gr.df}) = ${fmtN(gr.chi2, 2)}, P ${fmtP(gr.p)}${W ? " (unweighted)" : ""}.`
          )
        );
      }
    }
    R.notes.push(
      T(
        `Incidence cumulée d'Aalen-Johansen${W ? `, pondérée par ${vLabel(data, o.wvar)}` : ""} ; IC 95 % par transformation logarithmique, erreur-type par jackknife infinitésimal (comme R survfit). Évènement d'intérêt : ${evLab} ; évènement(s) concurrent(s) : ${cpLab} ; censure : ${C.cens.join(", ")}. Le complément de Kaplan-Meier surestimerait l'incidence en présence d'évènements concurrents.`,
        `Aalen–Johansen cumulative incidence${W ? " (weighted)" : ""}; 95% CI on the log scale (infinitesimal jackknife SE, as R survfit). Event of interest: ${evLab}; competing: ${cpLab}; censored: ${C.cens.join(", ")}.`
      )
    );
  } else {
    const facs = [...(spec.group ? [spec.group] : []), ...spec.vars.filter(v => v !== spec.group)];
    if (!facs.length) {
      R.error = T("Choisissez au moins un facteur (ou un groupe) pour les modèles.", "Choose at least one factor (or a group).");
      return R;
    }
    const cols = [];
    for (const v of facs) {
      const dc = designCols(data, rows, v);
      dc.forEach(c => cols.push({ ...c, v }));
    }
    if (!cols.length) {
      R.error = T("Facteurs sans variabilité.", "Factors without variability.");
      return R;
    }
    const ix = idx.filter(i => cols.every(c => isFinite(c.x[i])));
    const nMiss = idx.length - ix.length;
    const X = ix.map(i => cols.map(c => c.x[i]));
    const se = W && (!o.se || o.se === "model") ? "robust" : o.se || "model";
    const CL = se === "cluster" && o.clvar ? ix.map(i => (isMissing(rows[i][o.clvar]) ? "NA" : String(rows[i][o.clvar]))) : null;
    const tt = ix.map(i => time[i]),
      mm = ix.map(i => m[i]),
      ww = W ? ix.map(i => W[i]) : null,
      ss = STR ? ix.map(i => STR[i]) : null;
    const names = cols.map(c => c.name);
    const fg = M.fineGray(tt, mm, X, { w: ww, strata: ss, cluster: CL, names });
    const cs1 = M.coxW({
      stop: tt,
      event: mm.map(s => +(s === 1)),
      X,
      w: ww,
      strata: ss,
      cluster: CL,
      robust: se === "robust",
      ties: o.ties || "efron",
      names
    });
    const cs2 = M.coxW({
      stop: tt,
      event: mm.map(s => +(s === 2)),
      X,
      w: ww,
      strata: ss,
      cluster: CL,
      robust: se === "robust",
      ties: o.ties || "efron",
      names
    });
    const hr = c => {
      const k = adec(c.ciLo, c.ciHi, 2);
      return `${fmtN(c.hr, k)} [${fmtN(c.ciLo, k)} ; ${fmtN(c.ciHi, k)}]`;
    };
    R.cols = [
      T("Facteur", "Factor"),
      T("sHR Fine-Gray [IC 95 %]", "Fine–Gray sHR [95% CI]"),
      "p",
      T(`HR cause-spécifique, ${C.ev} [IC 95 %]`, `Cause-specific HR, ${C.ev} [95% CI]`),
      "p",
      T(`HR cause-spécifique, ${cpLab} [IC 95 %]`, `Cause-specific HR, ${cpLab} [95% CI]`),
      "p"
    ];
    const cell = (f, j) => (f && !f.error && f.coefs ? [hr(f.coefs[j]), fmtP(f.coefs[j].p)] : [T("non estimable", "not estimable"), "—"]);
    cols.forEach((c, j) =>
      R.rows.push({ c: [c.name, ...cell(fg, j), ...cell(cs1, j), ...cell(cs2, j)], p: fg.coefs ? fg.coefs[j].p : NaN })
    );
    R.forest = fg.coefs ? fg.coefs.map(c => ({ name: c.name, or: c.hr, lo: c.ciLo, hi: c.ciHi })) : null;
    R.crisk = { fg, cs1, cs2, names };
    R.tags.add("finegray");
    R.tags.add("cox_cs");
    if (fg.coefs && spec.group) R.p = fg.coefs[0].p;
    const seTxt =
      se === "cluster" && o.clvar
        ? T(`erreurs-types groupées par ${vLabel(data, o.clvar)}`, `cluster-robust SE (${o.clvar})`)
        : se === "robust"
          ? T("erreurs-types robustes (sandwich)", "robust (sandwich) SE")
          : T("erreurs-types du modèle", "model-based SE");
    R.notes.push(
      T(
        `Modèle de Fine et Gray (risque de sous-distribution de ${evLab}) : les sujets ayant eu l'évènement concurrent restent dans l'ensemble à risque avec le poids G(t)/G(T) (inverse de la probabilité de censure, Kaplan-Meier de la censure${STR ? " par strate" : ""}), comme R survival::finegray suivi de coxph (ex æquo de Breslow) ; erreurs-types robustes ${CL ? `groupées par ${vLabel(data, o.clvar)}` : "par sujet"}. Le sHR décrit l'effet sur l'incidence cumulée ; il ne s'interprète pas comme un effet sur le risque instantané.`,
        `Fine–Gray model (subdistribution hazard of ${evLab}): IPCW as R survival::finegray + coxph (Breslow ties); robust SE ${CL ? "clustered" : "by subject"}. The sHR describes the effect on cumulative incidence.`
      )
    );
    R.notes.push(
      T(
        `Modèles de Cox cause-spécifiques (l'autre évènement est traité comme une censure ; ex æquo ${(o.ties || "efron") === "efron" ? "d'Efron" : "de Breslow"}${STR ? ` ; stratifiés sur ${vLabel(data, o.strata)}` : ""}${W ? ` ; pondérés par ${vLabel(data, o.wvar)}` : ""}) ; ${seTxt}. Modèles ajustés sur tous les facteurs (${fg.n ? `${cs1.n} sujets, ${cs1.events} évènements d'intérêt, ${cs2.events} évènements concurrents, ${fmtN(cs1.events / cols.length, 1)} évènements d'intérêt par paramètre` : ""}).`,
        `Cause-specific Cox models (the other event censored; ${o.ties || "efron"} ties${STR ? "; stratified" : ""}${W ? "; weighted" : ""}); ${seTxt}. Adjusted for all factors (${cs1.n} subjects, ${cs1.events} events of interest, ${cs2.events} competing events).`
      )
    );
    if (cs1.events / cols.length < 10)
      R.warnings.push(
        T("Moins de 10 évènements d'intérêt par paramètre : risque de sur-ajustement.", "Fewer than 10 events of interest per parameter.")
      );
    [fg, cs1, cs2].forEach(f => {
      if (f.error) R.warnings.push(T("Modèle non estimable : ", "Model not estimable: ") + f.error);
      else if (!f.converged) R.warnings.push(T("Un modèle n'a pas convergé.", "A model did not converge."));
    });
    if (nMiss)
      R.notes.push(T(`${nMiss} sujet(s) exclu(s) des modèles : facteur manquant.`, `${nMiss} subject(s) excluded: missing factor.`));
  }
  R.notes.push(T("Analyse exploratoire.", "Exploratory analysis."));
  if (nWx) R.notes.push(T(`${nWx} sujet(s) exclu(s) : poids manquant ou nul.`, `${nWx} subject(s) excluded: missing or zero weight.`));
  if (CD.H)
    R.notes.push(
      T(`Suivi tronqué à ${fmtN(CD.H, 0)}${u} (censure administrative au-delà).`, `Follow-up truncated at ${fmtN(CD.H, 0)}${u}.`)
    );
  if (CD.nOk < rows.length)
    R.notes.push(
      T(
        `${rows.length - CD.nOk} observation(s) exclue(s) : temps ou statut manquant${CD.nUncl ? ` (dont ${CD.nUncl} statut(s) non classé(s))` : ""}.`,
        `${rows.length - CD.nOk} observation(s) excluded (missing time or status).`
      )
    );
  if (R.filterText) R.notes.push(T("Sous-population : ", "Subset: ") + R.filterText);
  R.event = C.ev;
  return R;
}
/** Options de l'écran Tableaux pour les risques concurrents. */
function criskFields(o, data, spec, sel, nb) {
  let lv = [];
  try {
    lv = o.status ? levelsOfVar(data, o.status) : [];
  } catch (e) {
    lv = [];
  }
  const C = o.status ? crLevels(data, data.rows, o) : { cens: [], compet: [] };
  const opt = (k, L, def) =>
    `<select data-o="${k}"><option value="">${def}</option>${L.map(l => `<option value="${esc(l)}" ${String(o[k] ?? "") === String(l) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const cat = data.vars.filter(v => CATN(vNature(data, v.id)) || vNature(data, v.id) === "id"),
    num0 = data.vars.filter(v => vNature(data, v.id) === "continue");
  const sl = (k, lab, L) =>
    `<label>${lab}<select data-o="${k}"><option value="">${T("aucune", "none")}</option>${L.map(v => `<option value="${esc(v.id)}" ${o[k] === v.id ? "selected" : ""}>${esc(v.id)}</option>`).join("")}</select></label>`;
  return (
    sel(
      "show",
      T("Présentation", "Presentation"),
      [
        ["auto", T("automatique (modèles si des facteurs sont cochés)", "automatic")],
        ["cif", T("incidence cumulée par groupe (Aalen-Johansen, test de Gray)", "cumulative incidence by group (Aalen–Johansen, Gray)")],
        ["models", T("modèles : Fine-Gray et Cox cause-spécifiques", "models: Fine–Gray and cause-specific Cox")]
      ],
      "auto"
    ) +
    (lv.length
      ? `<label>${T("Évènement d'intérêt", "Event of interest")}${opt("event", lv, T("— à choisir —", "— choose —"))}</label>
      <label>${T("Censure (aucun évènement à la fin du suivi)", "Censoring (no event at end of follow-up)")}${opt("cens", lv, T("automatique", "automatic") + (C.cens.length ? ` (${esc(C.cens.join(", "))})` : ` (${T("non trouvée", "not found")})`))}</label>
      <p class="muted small">${T("Évènement(s) concurrent(s) : toutes les autres modalités", "Competing event(s): all other levels")}${C.compet.length && o.event ? ` (${esc(C.compet.join(", "))})` : ""}.</p>`
      : "") +
    `<label>${T("Incidence à (temps séparés par ;)", "Incidence at (times, ;-separated)")}<input data-o="times" value="${esc(o.times ?? "")}" placeholder="28 ; 90"></label>` +
    `<label>${T("Horizon : tronquer le suivi à", "Truncate follow-up at")}<input type="number" data-o="horizon" value="${o.horizon ?? ""}" style="width:80px"></label>` +
    `<fieldset class="ms"><legend>${T("Pondération, strates et erreurs-types", "Weights, strata and standard errors")}</legend>${sl("wvar", T("Poids (ex. poids du score de propension)", "Weights"), num0)}${sl("strata", T("Strates (ex. centre) : test de Gray stratifié, risque de base propre à chaque strate", "Strata (e.g. centre)"), cat)}
      <label>${T("Erreurs-types (modèles)", "Standard errors (models)")}<select data-o="se">${[
        ["model", T("du modèle (robustes si pondéré)", "model-based (robust if weighted)")],
        ["robust", T("robustes (sandwich)", "robust (sandwich)")],
        ["cluster", T("groupées (grappes)", "clustered")]
      ]
        .map(([k, l]) => `<option value="${k}" ${(o.se || "model") === k ? "selected" : ""}>${l}</option>`)
        .join("")}</select></label>${o.se === "cluster" ? sl("clvar", T("Variable de grappe", "Cluster variable"), cat) : ""}
      ${sel(
        "ties",
        T("Ex æquo (Cox cause-spécifique)", "Ties (cause-specific Cox)"),
        [
          ["efron", "Efron"],
          ["breslow", "Breslow"]
        ],
        "efron"
      )}</fieldset>` +
    nb("dec", T("Décimales", "Decimals"), 1)
  );
}
