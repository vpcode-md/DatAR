// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* ---------- Sensibilité « retrait de chaque grappe à tour de rôle » (leave-one-cluster-out, lot 3, § 2.8) ----------
   opts.loco = variable de grappe (ex. centre). L'analyse principale est entièrement refaite sans chaque grappe (score de propension,
   poids et critère recalculés) ; tableau et graphique en points avec la ligne de référence de l'estimation globale.
   Types : score de propension (avec issue), win ratio, risques concurrents (modèles), régressions pondérées / à erreurs robustes. */
const LOCO_TYPES = ["ps", "winratio", "crisk", "reg", "logit"];
/** Estimation principale (échelle, IC) d'un résultat, ou null. */
function locoEst(spec, R) {
  if (!R || R.error) return null;
  const z = qnorm975;
  if (spec.type === "ps" && R.effect) {
    const e = R.effect;
    if (e.ordinal) return { est: e.or, lo: e.orLo, hi: e.orHi, ratio: true, lab: T("OR commun (odds proportionnels)", "Common OR") };
    if (e.bin && R.evalueObj && R.evalueObj.how === "rr" && isFinite(R.evalueObj.lo))
      return { est: R.evalueObj.rr, lo: R.evalueObj.lo, hi: R.evalueObj.hi, ratio: true, lab: T("Risque relatif", "Risk ratio") };
    if (e.bin)
      return {
        est: 100 * e.diff,
        lo: 100 * e.lo,
        hi: 100 * e.hi,
        ratio: false,
        lab: T("Différence de risque (points)", "Risk difference (points)")
      };
    return { est: e.diff, lo: e.lo, hi: e.hi, ratio: false, lab: T("Différence moyenne", "Mean difference") };
  }
  if (spec.type === "winratio" && R.wr && isFinite(R.wr.wr))
    return { est: R.wr.wr, lo: R.wr.wrLo, hi: R.wr.wrHi, ratio: true, lab: "Win ratio" };
  if (spec.type === "crisk" && R.crisk && R.crisk.fg && R.crisk.fg.coefs) {
    const c = R.crisk.fg.coefs[0];
    return { est: c.hr, lo: c.ciLo, hi: c.ciHi, ratio: true, lab: T("sHR de Fine-Gray", "Fine–Gray sHR") + " (" + c.name + ")" };
  }
  if ((spec.type === "reg" || spec.type === "logit") && R.wmodel && R.wmodel.coefs && R.wmodel.coefs[0]) {
    const c = R.wmodel.coefs[0];
    const lin = R.wmodel.fam === "gaussian";
    return lin
      ? { est: c.b, lo: c.b - z * c.se, hi: c.b + z * c.se, ratio: false, lab: "β (" + (c.name || "") + ")" }
      : {
          est: Math.exp(c.b),
          lo: Math.exp(c.b - z * c.se),
          hi: Math.exp(c.b + z * c.se),
          ratio: true,
          lab: (R.wmodel.fam === "binomial" ? "OR" : "RR") + " (" + (c.name || "") + ")"
        };
  }
  return null;
}
/** Ajoute au résultat R le tableau et la figure du retrait de chaque grappe. */
function locoAdd(R, spec) {
  const o = spec.opts || {};
  const cv = o.loco;
  const { data, rows } = prepare(spec);
  if (!data.vars.some(v => v.id === cv)) return;
  const E0 = locoEst(spec, R);
  if (!E0) {
    R.warnings.push(
      T(
        "Retrait de chaque grappe : pas d'estimation principale pour cette analyse (choisissez un critère, ou des modèles).",
        "Leave-one-cluster-out: no main estimate for this analysis."
      )
    );
    return;
  }
  const lv = [
    ...new Set(
      rows
        .map(r => r[cv])
        .filter(v => !isMissing(v))
        .map(String)
    )
  ].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  if (lv.length < 3) {
    R.warnings.push(
      T(
        `Retrait de chaque grappe : ${vLabel(data, cv)} n'a que ${lv.length} modalité(s) (au moins 3 nécessaires).`,
        "Leave-one-cluster-out: fewer than 3 clusters."
      )
    );
    return;
  }
  if (lv.length > 60) {
    R.warnings.push(
      T(
        `Retrait de chaque grappe : ${lv.length} grappes, au-delà de 60 (non calculé).`,
        "Leave-one-cluster-out: more than 60 clusters (not computed)."
      )
    );
    return;
  }
  const boot = spec.type === "winratio" && /boot/.test(o.ci || "");
  const pg = typeof PG !== "undefined" ? PG.task(T("Retrait de chaque grappe", "Leave-one-cluster-out"), lv.length) : null;
  const res = lv.map((g, k) => {
    if (pg) PG.step(pg, k);
    const s = JSON.parse(JSON.stringify(spec));
    delete s.opts.loco;
    delete s.opts.useMI;
    s._excl = { v: cv, val: g };
    if (boot) s.opts.B = Math.min(num(o.B) || 2000, 200);
    const r = runAnalysis0(s);
    return { g, nOut: rows.filter(x => String(x[cv]) === g).length, E: locoEst(s, r), err: r.error || null };
  });
  const nul = E0.ratio ? 1 : 0;
  const k = E0.ratio ? adec(E0.lo, E0.hi, 2) : adec(E0.lo, E0.hi, 2);
  const cell = E => (E ? `${fmtN(E.est, k)} [${fmtN(E.lo, k)} ; ${fmtN(E.hi, k)}]` : "—");
  const rel = E =>
    !E
      ? "—"
      : E0.ratio
        ? `${E.est >= E0.est ? "+" : "−"}${fmtN(Math.abs(100 * (E.est / E0.est - 1)), 1)} %`
        : `${E.est >= E0.est ? "+" : "−"}${fmtN(Math.abs(E.est - E0.est), k)}`;
  const side = E => E && (E0.est - nul) * (E.est - nul) > 0,
    sig = E => E && (E.lo > nul || E.hi < nul);
  R.extra = R.extra || [];
  R.extra.push({
    title: T(
      `Sensibilité : retrait de chaque ${vLabel(data, cv)} à tour de rôle (${E0.lab})`,
      `Leave-one-cluster-out by ${vLabel(data, cv)} (${E0.lab})`
    ),
    cols: [
      T("Grappe retirée", "Cluster removed"),
      T("Observations retirées", "Observations removed"),
      `${E0.lab} [IC 95 %]`,
      E0.ratio ? T("Écart relatif à l'estimation globale", "Relative change") : T("Écart à l'estimation globale", "Change")
    ],
    rows: [
      [T("Aucune (analyse principale)", "None (main analysis)"), "0", cell(E0), ""],
      ...res.map(x => [
        String(x.g),
        String(x.nOut),
        x.E ? cell(x.E) : T("non estimable", "not estimable") + (x.err ? ` (${x.err})` : ""),
        rel(x.E)
      ])
    ]
  });
  const ok = res.filter(x => x.E);
  const lo = Math.min(...ok.map(x => x.E.est)),
    hi = Math.max(...ok.map(x => x.E.est));
  R.loco = {
    v: cv,
    E0,
    res: res.map(x => ({ g: x.g, nOut: x.nOut, est: x.E ? x.E.est : NaN, lo: x.E ? x.E.lo : NaN, hi: x.E ? x.E.hi : NaN }))
  };
  R.notes.push(
    T(
      `Sensibilité au retrait de chaque ${vLabel(data, cv)} (${lv.length} grappes ; analyse entièrement refaite à chaque fois${spec.type === "ps" ? ", score de propension et poids recalculés" : ""}${boot ? " ; IC bootstrap à 200 réplicats" : ""}) : ${E0.lab} de ${fmtN(lo, k)} à ${fmtN(hi, k)} (global ${fmtN(E0.est, k)}) ; même sens que l'estimation globale dans ${ok.filter(side).length}/${ok.length} cas ; IC excluant ${E0.ratio ? "1" : "0"} dans ${ok.filter(sig).length}/${ok.length} cas${ok.length < res.length ? ` ; ${res.length - ok.length} non estimable(s)` : ""}.`,
      `Leave-one-cluster-out by ${vLabel(data, cv)} (${lv.length} clusters): ${E0.lab} from ${fmtN(lo, k)} to ${fmtN(hi, k)} (overall ${fmtN(E0.est, k)}); same direction in ${ok.filter(side).length}/${ok.length}; CI excluding the null in ${ok.filter(sig).length}/${ok.length}.`
    )
  );
  R.tags.add("loco");
  const C = pal();
  const ys = ok.map(x => String(x.g));
  R.plots = R.plots || [];
  R.plots.push({
    name: T(`Retrait de chaque ${vLabel(data, cv)} : ${E0.lab}`, `Leave-one-cluster-out: ${E0.lab}`),
    traces: [
      {
        type: "scatter",
        mode: "markers",
        name: T("Sans la grappe", "Without the cluster"),
        y: ys,
        x: ok.map(x => x.E.est),
        error_x: {
          type: "data",
          symmetric: false,
          array: ok.map(x => x.E.hi - x.E.est),
          arrayminus: ok.map(x => x.E.est - x.E.lo),
          visible: true
        },
        marker: { color: C[0], size: 8 }
      },
      {
        type: "scatter",
        mode: "lines",
        name: T(`Estimation globale (${fmtN(E0.est, k)})`, "Overall estimate"),
        x: [E0.est, E0.est],
        y: [ys[0], ys[ys.length - 1]],
        line: { color: C[1], width: 2 }
      },
      {
        type: "scatter",
        mode: "lines",
        name: T("Absence d'effet", "No effect"),
        x: [nul, nul],
        y: [ys[0], ys[ys.length - 1]],
        line: { color: "#888", dash: "dot", width: 1 }
      }
    ],
    layout: {
      xaxis: { title: { text: E0.lab }, type: E0.ratio ? "log" : "linear" },
      yaxis: {
        title: { text: T(`${vLabel(data, cv)} retiré(e)`, `${vLabel(data, cv)} removed`) },
        type: "category",
        autorange: "reversed"
      },
      margin: { l: 120 }
    }
  });
}
/** Champ d'options (écran Tableaux) : variable de grappe à retirer tour à tour. */
function locoField(t, o, data) {
  if (!LOCO_TYPES.includes(t) || !data) return "";
  const cat = data.vars.filter(v => CATN(vNature(data, v.id)) || vNature(data, v.id) === "id");
  return `<label>${T("Sensibilité : retirer chaque grappe à tour de rôle (analyse refaite sans elle)", "Sensitivity: leave each cluster out in turn")}<select data-o="loco"><option value="">${T("non", "no")}</option>${cat.map(v => `<option value="${esc(v.id)}" ${o.loco === v.id ? "selected" : ""}>${esc(v.id)}</option>`).join("")}</select></label>`;
}
/** Scripts R et Python : le bloc de l'analyse est relancé sans chaque grappe. */
function locoWrap(spec, lang, code) {
  const o = spec.opts || {};
  if (!o.loco || !LOCO_TYPES.includes(spec.type) || spec.kind === "figure") return code;
  const v = o.loco;
  if (lang === "R")
    return [
      code,
      `# Sensibilité : retrait de chaque grappe (${v}) à tour de rôle — l'analyse ci-dessus est refaite sans chaque grappe`,
      `df_tout <- df; grappe_ <- chr(df_tout[[${rs(v)}]])`,
      `for (.g_out in sort(unique(na.omit(grappe_)))) { cat("\\n=== Sans ${v.replace(/"/g, "")} =", .g_out, "===\\n"); df <- df_tout[is.na(grappe_) | grappe_ != .g_out, , drop = FALSE]`,
      code
        .split("\n")
        .map(l => "  " + l)
        .join("\n"),
      `}`,
      `df <- df_tout`
    ].join("\n");
  return [
    code,
    `# Sensibilité : retrait de chaque grappe (${v}) à tour de rôle — l'analyse ci-dessus est refaite sans chaque grappe`,
    `df_tout = df.copy(); grappe_ = chr_(df_tout[${ps(v)}])`,
    `for g_out in sorted(grappe_.dropna().unique()):`,
    `    print(f"\\n=== Sans ${v.replace(/"/g, "")} = {g_out} ===")`,
    `    df = df_tout[grappe_.isna() | (grappe_ != g_out)].copy()`,
    code
      .split("\n")
      .map(l => "    " + l)
      .join("\n"),
    `df = df_tout`
  ].join("\n");
}
