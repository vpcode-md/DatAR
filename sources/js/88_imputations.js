// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Imputation multiple réutilisable (lot 3, § 2.2) : « Générer M jeux imputés pour les analyses » (MICE de M.mice :
   régression avec appariement prédictif, logistique, polytomique), jeux gardés en mémoire et dans le classeur (feuille
   _IMPUTATIONS, format long id, m, variable, valeur). Les régressions (pondérées ou non), le score de propension et le win ratio
   proposent « Utiliser les M jeux imputés » : l'analyse est refaite dans chaque jeu et les estimations sont combinées par les règles
   de Rubin (degrés de liberté de Barnard et Rubin, fraction d'information manquante).
   ===================================================================== */
const MI_SHEET = "_IMPUTATIONS";
const miOn = () => !!(P.imputations && P.imputations.m && P.imputations.values && P.tables[P.imputations.table]);
/** Variables qui servent de critères de jugement (fiche) : exclues de l'imputation par défaut. */
function miOutcomeVars() {
  const F = typeof FICHE === "function" ? FICHE() : null;
  if (!F || F.rapide) return [];
  return [...((F.princ || {}).vars || []), ...(F.second || []).flatMap(s => s.vars || [])];
}
async function miDialog() {
  const tn = P.cible;
  const t = P.tables[tn];
  const outc = miOutcomeVars();
  const cand = t.cols
    .filter(c => c !== P.cle && ["continue", "binaire", "nominale", "ordinale"].includes(nature(tn, c)))
    .map(c => ({ c, miss: t.rows.filter(r => isMissing(r[c])).length, nat: nature(tn, c) }))
    .filter(x => x.miss < t.rows.length);
  const r = await modal(
    T("Générer des jeux imputés pour les analyses", "Generate imputed datasets"),
    `<p>${T("Les variables cochées sont imputées (MICE : appariement prédictif pour les numériques, logistique ou polytomique pour les qualitatives) ; toutes les variables listées servent de prédicteurs. Les critères de jugement de la fiche ne sont pas imputés par défaut.", "Ticked variables are imputed (MICE); all listed variables are predictors. Outcomes are not imputed by default.")}</p>
    <div class="md-fab">${cand.map(x => `<label class="chk"><input type="checkbox" data-miv="${esc(x.c)}" ${x.miss && !outc.includes(x.c) ? "checked" : ""}> ${esc(x.c)} <span class="muted small">(${x.nat}, ${x.miss} ${T("manquant(s)", "missing")}${outc.includes(x.c) ? T(", critère de jugement", ", outcome") : ""})</span></label>`).join("")}</div>
    <div class="row2"><label>${T("Nombre de jeux (M)", "Number of datasets (M)")}<input type="number" id="mi-m" value="20" min="2" max="100" style="width:80px"></label><label>${T("Graine", "Seed")}<input type="number" id="mi-seed" value="20261202" style="width:110px"></label><label>${T("Itérations", "Iterations")}<input type="number" id="mi-it" value="10" style="width:70px"></label></div>
    <p class="muted small" id="mi-warn"></p>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Générer", "Generate"),
        primary: true,
        value: ov => ({
          vars: $$("[data-miv]", ov)
            .filter(x => x.checked)
            .map(x => x.dataset.miv),
          all: $$("[data-miv]", ov).map(x => x.dataset.miv),
          m: num($("#mi-m", ov).value),
          seed: num($("#mi-seed", ov).value),
          it: num($("#mi-it", ov).value)
        })
      }
    ],
    {
      wide: true,
      onOpen: ov => {
        const upd = () => {
          const bad = $$("[data-miv]", ov)
            .filter(x => x.checked && outc.includes(x.dataset.miv))
            .map(x => x.dataset.miv);
          $("#mi-warn", ov).textContent = bad.length
            ? T(
                `Attention : ${bad.length > 1 ? `${bad.join(", ")} sont des critères` : `${bad.join(", ")} est un critère`} de jugement ; imputer l'issue est rarement souhaitable.`,
                "Warning: imputing outcomes is rarely advisable."
              )
            : "";
        };
        $$("[data-miv]", ov).forEach(x => (x.onchange = upd));
        upd();
      }
    }
  );
  if (!r || !r.vars.length) return null;
  return busy(T("Imputation multiple", "Multiple imputation"), () =>
    miGenerate(tn, r.vars, r.all, {
      m: Math.max(2, Math.min(100, Math.round(r.m) || 20)),
      seed: Math.round(r.seed) || 20261202,
      maxit: Math.max(1, Math.round(r.it) || 10)
    })
  );
}
function miGenerate(tn, impVars, allVars, o) {
  const t = P.tables[tn];
  const vars = allVars
    .map(c => {
      const nat = nature(tn, c);
      if (nat === "continue") return { c, type: "cont", x: t.rows.map(r => (isMissing(r[c]) ? NaN : num(r[c]))) };
      const lv = levels(tn, c, t.rows);
      const k = lv.length;
      return { c, lv, type: k <= 2 ? "bin" : "cat", k, x: t.rows.map(r => (isMissing(r[c]) ? NaN : lv.indexOf(String(r[c])))) };
    })
    .filter(v => (v.type === "cont" ? v.x.some(isFinite) : v.k >= 2));
  const sets = M.mice(
    vars.map(v => ({ x: v.x, type: v.type, k: v.k })),
    { m: o.m, seed: o.seed, maxit: o.maxit }
  );
  const values = {};
  vars.forEach((v, j) => {
    if (!impVars.includes(v.c)) return;
    const idx = v.x.map((x, i) => (isFinite(x) ? -1 : i)).filter(i => i >= 0);
    if (!idx.length) return;
    values[v.c] = {
      idx,
      keys: idx.map(i => t.rows[i][P.cle]),
      sets: sets.map(s => idx.map(i => (v.type === "cont" ? s[j][i] : v.lv[s[j][i]])))
    };
  });
  P.imputations = {
    at: nowISO(),
    table: tn,
    m: o.m,
    seed: o.seed,
    maxit: o.maxit,
    vars: Object.keys(values),
    predictors: vars.map(v => v.c),
    values,
    n: t.rows.length
  };
  if (P.fiche)
    ficheEvent(
      T(
        `Imputation multiple : ${o.m} jeux, ${Object.keys(values).length} variable(s) imputée(s), graine ${o.seed}`,
        `Multiple imputation: ${o.m} datasets`
      )
    );
  toast(
    T(
      `${o.m} jeux imputés générés (${Object.keys(values).length} variable(s), graine ${o.seed}). Les analyses proposent maintenant « Utiliser les jeux imputés ».`,
      `${o.m} imputed datasets generated.`
    ),
    "ok",
    8000
  );
  return P.imputations;
}
/** Exécute fn() avec la table remplacée par le jeu imputé k (copie des lignes), puis restaure. */
function miWith(k, fn) {
  const I = P.imputations;
  const t = P.tables[I.table];
  const orig = t.rows;
  const rows = orig.map(r => ({ ...r }));
  for (const [c, v] of Object.entries(I.values)) {
    const byKey = new Map(rows.map((r, i) => [String(r[P.cle]), i]));
    v.keys.forEach((key, j) => {
      const i = byKey.has(String(key)) ? byKey.get(String(key)) : v.idx[j];
      if (rows[i] && isMissing(rows[i][c])) rows[i][c] = v.sets[k][j];
    });
  }
  t.rows = rows;
  try {
    return fn();
  } finally {
    t.rows = orig;
  }
}
/** Analyse refaite dans chaque jeu imputé et combinée par Rubin : estimations (échelle log pour OR, IRR, WR) et variances. */
function miPooled(spec) {
  const I = P.imputations;
  const sp0 = JSON.parse(JSON.stringify(spec));
  delete sp0.opts.useMI;
  if (spec.type === "reg" || spec.type === "logit") sp0.opts.wforce = true;
  if (spec.type === "winratio" && !["boot", "bootcl"].includes(sp0.opts.ci)) sp0.opts.ci = sp0.opts.strata ? "bootcl" : "boot";
  const res = [];
  for (let k = 0; k < I.m; k++) res.push(miWith(k, () => runAnalysis0(sp0)));
  const bad = res.find(r => r.error);
  if (bad)
    return { ...res[0], error: T("Analyse impossible dans un jeu imputé : ", "Analysis failed in an imputed dataset: ") + bad.error };
  const z = qnorm975;
  const R0 = res[0];
  let terms = [],
    scale = "lin",
    dfcom = Infinity;
  if (R0.wmodel) {
    const fam = R0.wmodel.fam;
    scale = fam === "gaussian" ? "lin" : "log";
    terms = R0.wmodel.coefs.map((c, j) => ({
      name: c.name,
      est: res.map(r => r.wmodel.coefs[j].b),
      v: res.map(r => r.wmodel.coefs[j].se ** 2)
    }));
    dfcom = R0.wmodel.n - R0.wmodel.coefs.length - 1;
  } else if (R0.effect && spec.type === "ps") {
    const e = R0.effect;
    if (e.ordinal || isFinite(e.or)) {
      scale = "log";
      const se = r => (Math.log(r.effect.orHi) - Math.log(r.effect.orLo)) / (2 * z);
      terms.push({
        name: e.ordinal ? T("Rapport de cotes commun (ordinal)", "Common OR") : T("Rapport de cotes ajusté", "Adjusted OR"),
        est: res.map(r => Math.log(r.effect.or)),
        v: res.map(r => se(r) ** 2)
      });
    }
    if (!e.ordinal)
      terms.push({
        name: e.bin ? T("Différence de risque (points)", "Risk difference (points)") : T("Différence moyenne", "Mean difference"),
        est: res.map(r => (e.bin ? 100 : 1) * r.effect.diff),
        v: res.map(r => (((e.bin ? 100 : 1) * (r.effect.hi - r.effect.lo)) / (2 * z)) ** 2),
        lin: true
      });
  } else if (R0.wr && spec.type === "winratio") {
    scale = "log";
    terms.push({ name: "Win ratio", est: res.map(r => Math.log(r.wr.wr)), v: res.map(r => (r.wr.seLog || NaN) ** 2) });
  } else
    return {
      ...R0,
      error: T("Combinaison par Rubin non disponible pour cette analyse.", "Rubin pooling not available for this analysis.")
    };
  const R = {
    ...R0,
    cols: [
      T("Terme", "Term"),
      T("Estimation combinée [IC 95 %]", "Pooled estimate [95% CI]"),
      "p",
      T("ddl (Barnard-Rubin)", "df (Barnard–Rubin)"),
      T("Fraction d'information manquante", "Fraction of missing information")
    ],
    rows: [],
    tags: new Set([...(R0.tags || []), "mi_pool"]),
    notes: [],
    warnings: [...(R0.warnings || [])]
  };
  for (const tm of terms) {
    const pl = M.rubin(
      tm.est.map(x => [x]),
      tm.v.map(x => [x]),
      dfcom
    )[0];
    const lg = scale === "log" && !tm.lin;
    const f = x => (lg ? Math.exp(x) : x);
    const k = lg ? adec(f(pl.lo), f(pl.hi), 2) : 2;
    R.rows.push({
      c: [
        tm.name,
        `${fmtN(f(pl.b), k)} [${fmtN(f(pl.lo), k)} ; ${fmtN(f(pl.hi), k)}]`,
        fmtP(pl.p),
        isFinite(pl.df) ? fmtN(pl.df, 1) : "∞",
        fmtN(pl.fmi, 3)
      ],
      p: pl.p
    });
    tm.pool = pl;
  }
  R.p = terms[0] && terms[0].pool ? terms[0].pool.p : NaN;
  R.miPool = terms.map(t2 => ({ name: t2.name, ...t2.pool }));
  R.notes.push(
    T(
      `Analyse refaite dans chacun des ${I.m} jeux imputés (graine ${I.seed} ; variables imputées : ${I.vars.join(", ")}) et combinée par les règles de Rubin ; degrés de liberté de Barnard et Rubin ; fraction d'information manquante par terme.`,
      `Analysis repeated in each of the ${I.m} imputed datasets and pooled by Rubin's rules (Barnard–Rubin df).`
    ),
    ...(R0.notes || []).slice(0, 2).map(x => T("Jeu 1 : ", "Dataset 1: ") + x)
  );
  if (spec.type === "winratio" && R0.wr && !R0.wr.boot)
    R.warnings.push(
      T(
        "Win ratio : la variance intra-imputation vient du bootstrap ; choisissez un IC par bootstrap.",
        "Win ratio: within-imputation variance comes from the bootstrap."
      )
    );
  return R;
}
/** Feuille _IMPUTATIONS (format long) et relecture. */
function miSheetRows() {
  const I = P.imputations;
  if (!miOn()) return [];
  const out = [];
  for (const [c, v] of Object.entries(I.values))
    v.sets.forEach((s, k) => s.forEach((x, j) => out.push({ id: v.keys[j], m: k + 1, variable: c, valeur: x })));
  return out;
}
function miFromSheet(rows, meta) {
  if (!rows || !rows.length || !meta) return;
  const tn = meta.table;
  const t = P.tables[tn];
  if (!t) return;
  const values = {};
  for (const r of rows) {
    const c = r.variable;
    const k = +r.m - 1;
    if (!values[c]) values[c] = { keys: [], idx: [], sets: Array.from({ length: meta.m }, () => []), pos: new Map() };
    const v = values[c];
    const key = String(r.id);
    if (!v.pos.has(key)) {
      v.pos.set(key, v.keys.length);
      v.keys.push(r.id);
      v.idx.push(t.rows.findIndex(x => String(x[P.cle]) === key));
    }
    const isN = nature(tn, c) === "continue";
    v.sets[k][v.pos.get(key)] = isN ? num(r.valeur) : String(r.valeur);
  }
  Object.values(values).forEach(v => delete v.pos);
  P.imputations = { ...meta, values };
}

/** Bandeau des jeux imputés (écran Tableaux) et case « Utiliser les jeux imputés ». */
function miBarHTML(t) {
  if (!["reg", "logit", "ps", "winratio", "impute"].includes(t)) return "";
  const I = P.imputations;
  return `<div class="mi-bar small">${miOn() ? T(`Jeux imputés : <b>${I.m}</b> (${esc(I.vars.join(", "))} ; graine ${I.seed} ; ${esc(String(I.at).slice(0, 16).replace("T", " "))})`, `Imputed datasets: <b>${I.m}</b>`) : T("Aucun jeu imputé.", "No imputed datasets.")} <button class="btn xs" id="mi-gen">${miOn() ? T("Régénérer…", "Regenerate…") : T("Générer M jeux imputés pour les analyses…", "Generate M imputed datasets…")}</button>${miOn() ? ` <button class="btn xs" id="mi-del">${T("Oublier", "Forget")}</button>` : ""}</div>`;
}
function miBind(host, rerender) {
  const g = $("#mi-gen", host);
  if (g)
    g.onclick = async () => {
      await miDialog();
      rerender();
    };
  const d = $("#mi-del", host);
  if (d)
    d.onclick = () => {
      P.imputations = null;
      rerender();
    };
}
function miField(o) {
  return miOn()
    ? `<label class="chk"><input type="checkbox" data-o="useMI" ${o.useMI ? "checked" : ""}> ${T(`Utiliser les ${P.imputations.m} jeux imputés (règles de Rubin)`, `Use the ${P.imputations.m} imputed datasets (Rubin's rules)`)}</label>`
    : "";
}
