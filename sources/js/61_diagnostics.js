// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Diagnostics des modèles (régressions linéaire, de Poisson, binomiale négative, logistique ; Cox) :
   - observations influentes : distance de Cook (> 4/n), levier (> 2p/n), résidus standardisés (|r| > 3), avec leur identifiant ;
   - linéaire : hétéroscédasticité (Breusch-Pagan studentisé) et, si elle est détectée, coefficients avec erreurs types robustes HC3 ;
   - graphiques : résidus contre valeurs prédites, Q-Q des résidus standardisés, distance de Cook, calibration (logistique),
     log(−log S) contre log t (Cox, hypothèse des risques proportionnels par groupe).
   Calculs du moteur (M.influence, M.bpTest, M.hc3) vérifiés contre R et statsmodels (tests/moteur/gen_diag.js).
   Les graphiques sont sous-échantillonnés (2 000 points au plus) pour garder des résultats légers dans le classeur.
   ===================================================================== */
const DIAG_MAXPTS = 2000;
const diagSample = n => {
  if (n <= DIAG_MAXPTS) return [...Array(n).keys()];
  const st = n / DIAG_MAXPTS;
  return Array.from({ length: DIAG_MAXPTS }, (_, k) => Math.floor(k * st));
};
/** o : { X (avec constante), y, mu, family: gaussian|binomial|poisson|negbin, theta?, ids (identifiants des lignes), names (colonnes de X sans constante), beta?, kind: lin|logit|count, d (décimales) } */
function modelDiagnostics(R, o) {
  const I = M.influence(o.X, o.y, o.mu, o.family, { theta: o.theta });
  if (!I || I.error) return null;
  const n = I.n,
    p = I.p;
  const cookT = 4 / n,
    levT = (2 * p) / n;
  const C = pal();
  const d = o.d ?? 2;
  const nCook = I.cook.filter(v => v > cookT).length,
    nLev = I.hat.filter(v => v > levT).length,
    nOut = I.rstd.filter(v => Math.abs(v) > 3).length;
  const rows = [
    [
      T("Observations influentes (distance de Cook > 4/n)", "Influential observations (Cook's distance > 4/n)"),
      `${nCook} / ${n}`,
      nCook
        ? T(
            `à vérifier (liste ci-dessous) ; Cook maximale ${fmtN(Math.max(...I.cook), 3)}`,
            `to check (list below); max Cook ${fmtN(Math.max(...I.cook), 3)}`
          )
        : T("aucune", "none")
    ],
    [
      T("Points à fort levier (> 2p/n)", "High-leverage points (> 2p/n)"),
      `${nLev} / ${n}`,
      nLev ? T("profils de facteurs atypiques", "atypical covariate patterns") : T("aucun", "none")
    ],
    [
      T("Résidus standardisés |r| > 3", "Standardised residuals |r| > 3"),
      `${nOut} / ${n}`,
      nOut > Math.max(1, 0.01 * n)
        ? T("plus que les ~0,3 % attendus : valeurs aberrantes ou loi mal choisie", "more than expected: outliers or wrong distribution")
        : T("conforme", "as expected")
    ]
  ];
  const out = { rows, warnings: [], extra: [], plots: [], nCook, n };
  if (o.kind === "lin") {
    const e = o.y.map((v, i) => v - o.mu[i]);
    const bp = M.bpTest(o.X, e);
    if (bp && !bp.error && isFinite(bp.p)) {
      rows.push([
        T("Homogénéité des variances (Breusch-Pagan studentisé)", "Homoscedasticity (studentised Breusch–Pagan)"),
        `χ²(${bp.df}) = ${fmtN(bp.LM, 2)}, ${pEq(bp.p)}`,
        bp.p < SET.alpha
          ? T("hétéroscédasticité : voir les erreurs types robustes HC3", "heteroscedasticity: see HC3 robust SEs")
          : T("non rejetée", "not rejected")
      ]);
      if (bp.p < SET.alpha && o.beta) {
        const H = M.hc3(o.X, o.y, o.beta, I.hat);
        if (H && !H.error) {
          const nm = ["(constante)", ...(o.names || [])];
          out.extra.push({
            title: T(
              "Coefficients avec erreurs types robustes (HC3) — hétéroscédasticité détectée",
              "Coefficients with HC3 robust standard errors — heteroscedasticity detected"
            ),
            cols: [T("Terme", "Term"), "β [IC 95 % HC3]", T("ES robuste", "Robust SE"), "p"],
            rows: H.coefs.map((c, j) => {
              const k = adec(c.lo, c.hi, d);
              return [nm[j] || `x${j}`, `${fmtN(c.b, k)} [${fmtN(c.lo, k)} ; ${fmtN(c.hi, k)}]`, fmtN(c.se, k + 1), fmtP(c.p)];
            })
          });
          out.warnings.push(
            T(
              `Hétéroscédasticité (Breusch-Pagan ${pEq(bp.p)}) : les IC classiques peuvent être trop étroits ou trop larges ; les IC robustes HC3 sont donnés sous le tableau (« Diagnostics du modèle »).`,
              `Heteroscedasticity (Breusch–Pagan ${pEq(bp.p)}): see HC3 robust CIs below.`
            )
          );
        }
      }
    }
    const ix = diagSample(n);
    out.plots.push({
      name: T("Résidus contre valeurs prédites", "Residuals vs fitted"),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: ix.map(i => o.mu[i]),
          y: ix.map(i => e[i]),
          text: ix.map(i => String(o.ids[i] ?? "")),
          marker: { color: C[0], size: 4, opacity: 0.6 },
          name: T("observations", "observations")
        },
        {
          type: "scatter",
          mode: "lines",
          x: [Math.min(...o.mu), Math.max(...o.mu)],
          y: [0, 0],
          line: { dash: "dot", color: "#888" },
          showlegend: false
        }
      ],
      layout: {
        xaxis: { title: { text: T("Valeur prédite", "Fitted value") } },
        yaxis: { title: { text: T("Résidu", "Residual") } },
        showlegend: false
      }
    });
  } else if (o.kind === "count") {
    const ix = diagSample(n);
    out.plots.push({
      name: T("Résidus de Pearson contre valeurs prédites", "Pearson residuals vs fitted"),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: ix.map(i => o.mu[i]),
          y: ix.map(i => I.pearson[i]),
          text: ix.map(i => String(o.ids[i] ?? "")),
          marker: { color: C[0], size: 4, opacity: 0.6 }
        },
        { type: "scatter", mode: "lines", x: [Math.min(...o.mu), Math.max(...o.mu)], y: [0, 0], line: { dash: "dot", color: "#888" } }
      ],
      layout: {
        xaxis: { title: { text: T("Valeur prédite (taux)", "Fitted value") }, type: "log" },
        yaxis: { title: { text: T("Résidu de Pearson", "Pearson residual") } },
        showlegend: false
      }
    });
  } else if (o.kind === "logit") {
    const ord = o.mu.map((v, i) => i).sort((a, b) => o.mu[a] - o.mu[b]);
    const G = Math.min(10, Math.max(3, Math.floor(n / 10)));
    const bx = [],
      by = [],
      lo = [],
      hi = [],
      nn = [];
    for (let g = 0; g < G; g++) {
      const s = ord.slice(Math.floor((g * n) / G), Math.floor(((g + 1) * n) / G));
      if (!s.length) continue;
      const k = s.filter(i => o.y[i] === 1).length;
      const w = S.wilson(k, s.length);
      bx.push(S.mean(s.map(i => o.mu[i])));
      by.push(k / s.length);
      lo.push(w[0]);
      hi.push(w[1]);
      nn.push(s.length);
    }
    const mx = Math.min(1, Math.max(...hi, ...bx) * 1.05);
    out.plots.push({
      name: T(`Calibration du modèle (${G} groupes de risque prédit)`, `Model calibration (${G} groups of predicted risk)`),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: bx,
          y: by,
          text: nn.map(v => `n = ${v}`),
          error_y: {
            type: "data",
            symmetric: false,
            array: by.map((v, i) => hi[i] - v),
            arrayminus: by.map((v, i) => v - lo[i]),
            color: C[0]
          },
          marker: { color: C[0], size: 8 },
          name: T("observé (IC 95 % de Wilson)", "observed (95% Wilson CI)")
        },
        {
          type: "scatter",
          mode: "lines",
          x: [0, mx],
          y: [0, mx],
          line: { dash: "dot", color: "#888" },
          name: T("calibration parfaite", "perfect calibration")
        }
      ],
      layout: {
        xaxis: { title: { text: T("Risque prédit (moyenne du groupe)", "Predicted risk (group mean)") }, range: [0, mx] },
        yaxis: { title: { text: T("Proportion observée", "Observed proportion") }, range: [0, mx] },
        legend: { orientation: "h", y: -0.2 }
      }
    });
  }
  if (o.kind === "lin") {
    const s = I.rstd.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const ix = diagSample(n);
    const q = ix.map(k => S.qnorm((k + 0.5) / n));
    out.plots.push({
      name: T("Q-Q des résidus standardisés", "Q–Q plot of standardised residuals"),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: q,
          y: ix.map(k => s[k][0]),
          text: ix.map(k => String(o.ids[s[k][1]] ?? "")),
          marker: { color: C[0], size: 4 }
        },
        {
          type: "scatter",
          mode: "lines",
          x: [Math.min(...q), Math.max(...q)],
          y: [Math.min(...q), Math.max(...q)],
          line: { dash: "dot", color: "#888" }
        }
      ],
      layout: {
        xaxis: { title: { text: T("Quantiles théoriques (loi normale)", "Theoretical quantiles (normal)") } },
        yaxis: { title: { text: T("Résidus standardisés", "Standardised residuals") } },
        showlegend: false
      }
    });
  }
  {
    const top = I.cook.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
    const keep = new Set(top.slice(0, 50).map(x => x[1]));
    diagSample(n).forEach(i => keep.add(i));
    const ix = [...keep].sort((a, b) => a - b);
    out.plots.push({
      name: T("Distance de Cook par observation", "Cook's distance by observation"),
      traces: [
        {
          type: "scatter",
          mode: "markers",
          x: ix.map(i => i + 1),
          y: ix.map(i => I.cook[i]),
          text: ix.map(i => String(o.ids[i] ?? "")),
          marker: { color: ix.map(i => (I.cook[i] > cookT ? C[1] || "#c0392b" : C[0])), size: 5 }
        },
        { type: "scatter", mode: "lines", x: [1, n], y: [cookT, cookT], line: { dash: "dot", color: "#888" } }
      ],
      layout: {
        xaxis: { title: { text: T("Observation (ordre d'analyse)", "Observation (analysis order)") } },
        yaxis: { title: { text: T("Distance de Cook", "Cook's distance") } },
        showlegend: false,
        annotations: [
          {
            x: n,
            y: cookT,
            xref: "x",
            yref: "y",
            text: "4/n",
            showarrow: false,
            xanchor: "right",
            yanchor: "bottom",
            font: { size: 11, color: "#666" }
          }
        ]
      }
    });
    const infl = top.filter(([v, i]) => v > cookT || I.hat[i] > levT || Math.abs(I.rstd[i]) > 3).slice(0, 20);
    if (infl.length)
      out.extra.push({
        title: T(`Observations à vérifier (${infl.length} plus influentes)`, `Observations to check (${infl.length} most influential)`),
        cols: [
          T("Identifiant", "ID"),
          T("Distance de Cook", "Cook's distance"),
          T("Levier", "Leverage"),
          T("Résidu standardisé", "Standardised residual"),
          T("Observé", "Observed"),
          T("Prédit", "Fitted")
        ],
        rows: infl.map(([v, i]) => [
          String(o.ids[i] ?? i + 1),
          fmtN(v, 3) + (v > cookT ? " *" : ""),
          fmtN(I.hat[i], 3) + (I.hat[i] > levT ? " *" : ""),
          fmtN(I.rstd[i], 2) + (Math.abs(I.rstd[i]) > 3 ? " *" : ""),
          fmtN(o.y[i], o.kind === "logit" ? 0 : d),
          fmtN(o.mu[i], o.kind === "logit" ? 3 : d)
        ])
      });
  }
  out.note = T(
    `Diagnostics : distance de Cook (seuil 4/n = ${fmtN(cookT, 3)}), levier (seuil 2p/n = ${fmtN(levT, 3)}), résidus de Pearson standardisés. Une observation influente n'est pas à supprimer d'office : vérifier sa saisie, puis comparer le modèle avec et sans elle (analyse de sensibilité).`,
    `Diagnostics: Cook's distance (threshold 4/n = ${fmtN(cookT, 3)}), leverage (2p/n = ${fmtN(levT, 3)}), standardised Pearson residuals. Check influential observations, then compare the model with and without them (sensitivity analysis).`
  );
  out.influent = top10ids(I, o.ids, cookT);
  return out;
}
const top10ids = (I, ids, cookT) =>
  I.cook
    .map((v, i) => [v, i])
    .filter(x => x[0] > cookT)
    .sort((a, b) => b[0] - a[0])
    .map(x => String(ids[x[1]] ?? x[1] + 1));
/** Ajoute les diagnostics à un résultat (contrôles, avertissements, tableaux et figures). */
function attachDiagnostics(R, D) {
  if (!D) return;
  R.diag = { n: D.n, nCook: D.nCook, influent: D.influent };
  if (R.checks && R.checks.cols && R.checks.cols.length === 3) R.checks.rows.push(...D.rows);
  else
    R.checks = {
      title: T("Conditions d'application et diagnostics", "Assumption checks and diagnostics"),
      cols: [T("Vérification", "Check"), T("Valeur", "Value"), T("Conclusion", "Conclusion")],
      rows: D.rows
    };
  R.warnings.push(...D.warnings);
  R.extra = [...(R.extra || []), ...D.extra];
  R.plots = [...(R.plots || []), ...D.plots];
  R.notes.push(D.note);
  R.tags.add("diag");
}
/** Cox : log(−log S(t)) contre log(t) par groupe (courbes parallèles si les risques sont proportionnels). */
function coxLogLogPlot(time, status, grp, labels) {
  const C = pal();
  const traces = [];
  const lv = [...new Set(grp.filter(g => g !== null && g !== undefined))];
  lv.forEach((g, k) => {
    const ix = grp.map((v, i) => (v === g ? i : -1)).filter(i => i >= 0 && isFinite(time[i]) && time[i] > 0);
    if (ix.length < 5) return;
    const f = M.km(
      ix.map(i => time[i]),
      ix.map(i => status[i])
    );
    const x = [],
      y = [];
    f.time.forEach((t, j) => {
      const s = f.surv[j];
      if (t > 0 && s > 0 && s < 1) {
        x.push(Math.log(t));
        y.push(Math.log(-Math.log(s)));
      }
    });
    if (x.length > 1)
      traces.push({
        type: "scatter",
        mode: "lines",
        line: { shape: "hv", color: C[k % C.length] },
        x,
        y,
        name: labels ? labels(g) : String(g)
      });
  });
  if (traces.length < 2) return null;
  return {
    name: T("Risques proportionnels : log(−log S(t)) selon log(t)", "Proportional hazards: log(−log S(t)) vs log(t)"),
    traces,
    layout: { xaxis: { title: { text: "log(t)" } }, yaxis: { title: { text: "log(−log S(t))" } }, legend: { orientation: "h", y: -0.2 } }
  };
}
