// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Interface des analyses avancées : blocs de formulaire, concepteur de critères hiérarchiques, figures intégrées aux
   résultats, ajout des groupes ou des variables imputées à la base, constructeur de critères composites (Explorateur).
   ===================================================================== */
const ANYN = n => n !== "id" && n !== "texte" && n !== "date";
/** Bloc spécifique placé avant le choix des variables. */
function advFormHTML(data, spec, o) {
  const t = spec.type;
  const outPick = (lab, f = n => CONTN(n) || n === "binaire") =>
    `<label>${lab}</label>${varPicker(data, spec.outcome || "", false, f, "sf-out")}`;
  if (t === "select" || t === "predict")
    return outPick(T("Issue (binaire → logistique ; numérique → linéaire)", "Outcome (binary → logistic; numeric → linear)"));
  if (t === "subgroup")
    return (
      `<label>${T("Type d'issue", "Outcome type")}<select id="sf-kind"><option value="std" ${o.kind !== "surv" ? "selected" : ""}>${T("binaire ou numérique", "binary or numeric")}</option><option value="surv" ${o.kind === "surv" ? "selected" : ""}>${T("survie (délai et statut)", "survival (time and status)")}</option></select></label>` +
      (o.kind === "surv" ? survForm(data, spec, o, "sf") : outPick(T("Issue", "Outcome")))
    );
  if (t === "impute")
    return `<label>${T("Variables à imputer (vide = toutes les variables incomplètes du modèle)", "Variables to impute (empty = all incomplete)")}</label>${varPicker(data, o.targets || [], true, ANYN, "sf-targets")}`;
  if (t === "winratio")
    return `<div class="wr-ed"><label>${T("Concepteur du critère hiérarchique (du plus important au moins important)", "Hierarchical endpoint designer (most to least important)")}</label><div id="sf-comps"></div></div>`;
  return "";
}
function bindAdvForm(host, data, spec, o, redraw, onChange) {
  const t = spec.type;
  const out = $("#sf-out", host);
  if (out)
    out.onchange = e => {
      spec.outcome = e.target.value;
      onChange();
    };
  const k = $("#sf-kind", host);
  if (k)
    k.onchange = e => {
      o.kind = e.target.value;
      redraw();
      onChange();
    };
  if (t === "subgroup" && o.kind === "surv") bindSurvForm(host, spec, o, "sf", redraw, onChange);
  const tg = $("#sf-targets", host);
  if (tg)
    bindPicker(tg, v => {
      o.targets = v;
      onChange();
    });
  if (t === "winratio") compEditor($("#sf-comps", host), data, (o.comps = o.comps || []), ["tte", "bin", "num", "ord"], onChange);
}
/** Éditeur de composantes (win ratio, rang global) : une ligne par niveau, réordonnable. */
/** Niveau « délai » terminal : coché par défaut quand la variable ou le libellé évoque un décès. */
// Le caractère terminal n'est appliqué que s'il a été posé explicitement (c.term) : une analyse enregistrée avant cette option garde son calcul d'origine.
function wrTermOf(c) {
  return c.term === true;
}
// Proposition à la saisie : la composante délai-évènement porte sur le décès → cochée d'office (modifiable).
function wrTermGuess(c, data) {
  const txt = [c.v, c.t, c.label, c.v ? vLabel(data, c.v) : ""].join(" ");
  return /d[ée]c[eè]s|deces|death|mort|dead|died|survie|vital/i.test(txt);
}
function compEditor(host, data, comps, kinds, onChange) {
  const vs = f =>
    `<option value="">—</option>` +
    data.vars
      .filter(v => f(vNature(data, v.id)))
      .map(v => `<option value="${esc(v.id)}">${esc(v.id)} — ${esc(vLabel(data, v.id)).slice(0, 40)}</option>`)
      .join("");
  const draw = () => {
    host.innerHTML =
      comps
        .map(
          (
            c,
            i
          ) => `<div class="comp" data-i="${i}"><div class="comp-h"><b>${i + 1}.</b><select data-k="kind" aria-label="${T("Type de composante", "Component type")}">${kinds.map(k => `<option value="${k}" ${c.kind === k ? "selected" : ""}>${esc(WRKIND[k] || k)}</option>`).join("")}</select>
        <button class="btn xs" data-a="up" aria-label="${T("Monter", "Move up")}" ${i ? "" : "disabled"}>↑</button><button class="btn xs" data-a="down" aria-label="${T("Descendre", "Move down")}" ${i < comps.length - 1 ? "" : "disabled"}>↓</button><button class="btn xs" data-a="del" aria-label="${T("Retirer", "Remove")}">✕</button></div>
      <label>${c.kind === "tte" ? T("Statut (évènement survenu ?)", "Status (event occurred?)") : T("Variable", "Variable")}<select data-k="v">${vs(c.kind === "tte" || c.kind === "bin" ? CATN : c.kind === "ord" ? n => CATN(n) || CONTN(n) : CONTN)}</select></label>
      ${c.kind === "tte" ? `<label>${T("Délai jusqu'à l'évènement ou aux dernières nouvelles", "Time to event or last follow-up")}<select data-k="t">${vs(CONTN)}</select></label>` : ""}
      ${c.kind === "tte" || c.kind === "bin" ? `<label>${T("Modalité « évènement »", "Event level")}<input data-k="level" value="${esc(c.level || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` : ""}
      ${c.kind === "num" || c.kind === "ord" ? `<label>${T("Sens", "Direction")}<select data-k="hb"><option value="1" ${c.hb !== false ? "selected" : ""}>${T("plus élevé = meilleur", "higher = better")}</option><option value="0" ${c.hb === false ? "selected" : ""}>${T("plus bas = meilleur", "lower = better")}</option></select></label>` : ""}
      ${c.kind === "num" ? `<label>${T("Marge d'égalité (différence cliniquement non pertinente)", "Tie margin (clinically irrelevant difference)")}<input data-k="margin" value="${esc(c.margin ?? "")}" inputmode="decimal" style="width:90px"></label>` : ""}
      ${c.kind === "tte" ? `<label class="chk"><input type="checkbox" data-k="term" ${wrTermOf(c) ? "checked" : ""}> ${T("Évènement terminal (décès) : deux patients ayant eu l'évènement ne sont départagés que par le délai", "Terminal event (death): two patients with the event are compared by time only")}</label>` : ""}</div>`
        )
        .join("") + `<button class="btn sm" data-a="add">${T("+ Ajouter un niveau", "+ Add a level")}</button>`;
    $$(".comp", host).forEach(el => {
      const i = +el.dataset.i,
        c = comps[i];
      $$("[data-k]", el).forEach(inp => {
        const k = inp.dataset.k;
        if (inp.tagName === "SELECT" && k !== "kind" && k !== "hb") inp.value = c[k] || "";
        if (k === "hb") inp.value = c.hb === false ? "0" : "1";
        inp.onchange = () => {
          c[k] = k === "hb" ? inp.value === "1" : k === "term" ? inp.checked : inp.value;
          if (k === "term") c.termUser = true;
          if ((k === "v" || k === "t") && c.kind === "tte" && !c.termUser) {
            c.term = wrTermGuess(c, data);
            draw();
          }
          if (k === "kind") {
            delete c.t;
            draw();
          }
          onChange();
        };
      });
      $$("[data-a]", el).forEach(
        b =>
          (b.onclick = () => {
            const a = b.dataset.a;
            if (a === "del") comps.splice(i, 1);
            else {
              const j = a === "up" ? i - 1 : i + 1;
              [comps[i], comps[j]] = [comps[j], comps[i]];
            }
            draw();
            onChange();
          })
      );
    });
    $('[data-a="add"]', host).onclick = () => {
      comps.push({ kind: comps.length ? "num" : "tte" });
      draw();
      onChange();
    };
  };
  draw();
}
/** Hyperparamètres de la forêt aléatoire et du boosting : tous réglables ; champ vide = valeur par défaut (affichée en grisé, voir predDefaults). */
function hyperFields(m, o) {
  const v2 = !!o.v2;
  const f = (k, l, ph, help) =>
    `<label title="${esc(help)}">${l}<input data-o="${k}" value="${esc(o[k] ?? "")}" placeholder="${esc(ph)}" inputmode="decimal" style="width:80px"></label>`;
  const auto = T("auto", "auto");
  const body =
    m === "rf"
      ? f(
          "ntrees",
          T("Nombre d'arbres", "Number of trees"),
          v2 ? "500" : "300",
          T(
            "Plus d'arbres stabilise les prédictions sans sur-apprentissage ; au-delà de 500, le gain est faible.",
            "More trees stabilise predictions; little gain beyond 500."
          )
        ) +
        f(
          "mtry",
          T("Variables tirées par nœud", "Variables per split (mtry)"),
          auto + " (√p / p÷3)",
          T(
            "Par défaut √p pour une issue binaire, p/3 pour une issue continue. Plus petit = arbres plus différents.",
            "Default √p (binary) or p/3 (continuous)."
          )
        ) +
        f(
          "minLeaf",
          T("Observations minimales par feuille", "Minimum observations per leaf"),
          v2 ? "5" : auto,
          T(
            "Plus grand = arbres plus simples et probabilités mieux calibrées ; 5 convient aux petits effectifs.",
            "Larger = simpler trees, better calibrated probabilities."
          )
        ) +
        f(
          "maxDepth",
          T("Profondeur maximale (vide = illimitée)", "Maximum depth (empty = unlimited)"),
          "—",
          T(
            "Limiter la profondeur réduit le sur-apprentissage ; la forêt fonctionne bien sans limite.",
            "Limiting depth reduces overfitting."
          )
        )
      : `<label class="chk" title="${esc(T("Le nombre d'arbres est choisi par validation croisée (au plus la valeur ci-dessous) : protège contre le sur-apprentissage.", "The number of trees is chosen by cross-validation."))}"><input type="checkbox" data-o="es" ${(o.es ?? v2) ? "checked" : ""}> ${T("Arrêt précoce (nombre d'arbres choisi par validation croisée)", "Early stopping (number of trees by cross-validation)")}</label>` +
        f(
          "ntrees",
          T("Nombre d'arbres (maximum si arrêt précoce)", "Number of trees (maximum with early stopping)"),
          v2 ? "500" : "200",
          T("Avec l'arrêt précoce, valeur maximale essayée.", "With early stopping, the maximum tried.")
        ) +
        f(
          "eta",
          T("Taux d'apprentissage", "Learning rate (eta)"),
          v2 ? "0,05" : "0,1",
          T(
            "Plus petit = apprentissage plus prudent, mais plus d'arbres nécessaires (0,01 à 0,1).",
            "Smaller = more cautious, more trees needed (0.01–0.1)."
          )
        ) +
        f(
          "depth",
          T("Profondeur des arbres", "Tree depth"),
          "3",
          T(
            "2 à 4 pour des données cliniques ; plus profond = plus d'interactions, plus de risque de sur-apprentissage.",
            "2–4 for clinical data."
          )
        ) +
        `<details class="hyp-adv"><summary>${T("Régularisation et tirages (réglages avancés)", "Regularisation and sampling (advanced)")}</summary><div class="hyp-g">` +
        f(
          "mcw",
          T("Poids minimal par feuille", "Minimum child weight"),
          "1",
          T("Plus grand = feuilles plus peuplées, modèle plus simple.", "Larger = simpler model.")
        ) +
        f("lambda", "λ (L2)", "1", T("Pénalisation des valeurs des feuilles (régularisation).", "L2 penalty on leaf values.")) +
        f("gamma", "γ", "0", T("Gain minimal pour couper un nœud ; > 0 élague les coupures peu utiles.", "Minimum gain to split.")) +
        f(
          "subsample",
          T("Part des lignes par arbre", "Row subsample"),
          v2 ? "0,8" : "1",
          T(
            "Tirage d'une partie des patients pour chaque arbre (0,5 à 1) : réduit le sur-apprentissage.",
            "Fraction of rows per tree (0.5–1)."
          )
        ) +
        f(
          "colsample",
          T("Part des variables par arbre", "Column subsample"),
          v2 ? "0,8" : "1",
          T("Tirage d'une partie des variables pour chaque arbre (0,5 à 1).", "Fraction of variables per tree (0.5–1).")
        ) +
        `</div></details>`;
  return `<fieldset class="ms hyp"><legend>${T("Hyperparamètres", "Hyperparameters")} <span class="muted small">${T("(vide = valeur par défaut, en grisé)", "(empty = default, in grey)")}</span></legend><div class="hyp-g">${body}</div>
    ${f("seed", T("Graine aléatoire", "Random seed"), "20240101", T("Même graine = mêmes résultats ; changez-la pour vérifier la stabilité.", "Same seed = same results."))}
    <button type="button" class="btn xs" data-hyp-reset="${m}">${T("Valeurs par défaut", "Defaults")}</button></fieldset>`;
}
/** Options des analyses avancées. */
function advOptFields(t, o, cb, nb, sel) {
  switch (t) {
    case "select": {
      const m = o.method || "step";
      return (
        sel("method", T("Méthode", "Method"), Object.entries(SELMETH), "step") +
        (m === "step"
          ? sel(
              "direction",
              T("Sens", "Direction"),
              [
                ["backward", T("descendante (backward)", "backward")],
                ["forward", T("ascendante (forward)", "forward")],
                ["both", T("mixte", "both")]
              ],
              "backward"
            ) +
            sel(
              "crit",
              T("Critère", "Criterion"),
              [
                ["aic", "AIC"],
                ["bic", "BIC"],
                ["p", T("valeur de p", "P value")]
              ],
              "aic"
            ) +
            (o.crit === "p"
              ? `<label>${T("p d'entrée", "P to enter")}<input data-o="pEnter" value="${esc(o.pEnter ?? "0,05")}" style="width:70px"></label><label>${T("p de sortie", "P to remove")}<input data-o="pRemove" value="${esc(o.pRemove ?? "0,05")}" style="width:70px"></label>`
              : "")
          : "") +
        (m === "enet"
          ? `<label>${T("α (0 = ridge, 1 = lasso)", "α (0 = ridge, 1 = lasso)")}<input data-o="alpha" value="${esc(o.alpha ?? "0,5")}" style="width:70px"></label>`
          : "") +
        (m === "lasso" || m === "enet"
          ? sel(
              "lrule",
              T("Choix de λ", "λ rule"),
              [
                ["1se", T("λ_1se (plus parcimonieux)", "λ_1se (sparser)")],
                ["min", T("λ_min (meilleure déviance)", "λ_min")]
              ],
              "1se"
            )
          : "") +
        (m !== "rfe"
          ? nb("boot", T("Stabilité : rééchantillons bootstrap (0 = non)", "Stability: bootstrap resamples (0 = none)"), 0)
          : "") +
        `<label>${T("Modalité « évènement » (issue binaire)", "Event level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` +
        nb("dec", T("Décimales (β)", "Decimals (β)"), 2)
      );
    }
    case "predict": {
      const m = o.model || "lasso";
      const pen = ["ridge", "lasso", "enet"].includes(m),
        trees = m === "rf" || m === "gb";
      return (
        sel("model", T("Modèle", "Model"), Object.entries(PREDMOD), "lasso") +
        nb("k", T("Plis de validation croisée", "Cross-validation folds"), 10) +
        (pen
          ? cb(
              "scale",
              T(
                "Centrer et réduire les prédicteurs (recommandé : sinon la pénalisation dépend des unités)",
                "Standardise predictors (recommended)"
              ),
              true
            ) + nb("cvrep", T("Répétitions de la validation croisée de λ (plis tirés à nouveau)", "Repeats of the λ cross-validation"), 1)
          : trees
            ? `<p class="muted small">${T("Arbres : centrage et réduction inutiles (les coupures ne dépendent pas de l'échelle).", "Trees: no standardisation needed.")}</p>`
            : cb(
                "scale",
                T(
                  "Effets pour 1 écart-type (variables continues centrées-réduites)",
                  "Effects per 1 SD (standardised continuous predictors)"
                ),
                false
              )) +
        (m === "enet" || trees
          ? cb(
              "grid",
              m === "enet"
                ? T("Recherche par grille de α (0 ; 0,25 ; 0,5 ; 0,75 ; 1), par validation croisée", "Grid search of α by cross-validation")
                : m === "rf"
                  ? T(
                      "Recherche par grille (variables par nœud × observations par feuille, erreur hors sac)",
                      "Grid search (mtry × min leaf, out-of-bag)"
                    )
                  : T(
                      "Recherche par grille (profondeur × taux × poids par feuille, validation croisée)",
                      "Grid search (depth × rate × child weight, cross-validation)"
                    ),
              false
            )
          : "") +
        sel(
          "recal",
          T("Recalibration des probabilités (issue binaire)", "Probability recalibration (binary outcome)"),
          [
            ["none", T("aucune", "none")],
            ["logistic", T("logistique (Platt)", "logistic (Platt)")],
            ["isotonic", T("isotonique", "isotonic")]
          ],
          "none"
        ) +
        (m === "enet"
          ? `<label>${T("α (0 = ridge, 1 = lasso)", "α")}<input data-o="alpha" value="${esc(o.alpha ?? "0,5")}" style="width:70px"></label>`
          : "") +
        (["ridge", "lasso", "enet"].includes(m)
          ? sel(
              "lrule",
              T("Choix de λ", "λ rule"),
              [
                ["min", "λ_min"],
                ["1se", "λ_1se"]
              ],
              "min"
            )
          : "") +
        (m === "rf" || m === "gb" ? hyperFields(m, o) : "") +
        `<label>${T("Modalité « évènement » (issue binaire)", "Event level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label>` +
        nb("dec", T("Décimales", "Decimals"), 2) +
        `<fieldset class="ms"><legend>${T("Exploitation du modèle", "Using the model")}</legend>` +
        cb("shap", T("Explications SHAP", "SHAP explanations"), true) +
        cb("pdp", T("Dépendance partielle", "Partial dependence"), true) +
        cb("dca", T("Courbe de décision (issue binaire)", "Decision curve (binary outcome)"), true) +
        (["glm", "firth", "ridge", "lasso", "enet"].includes(m)
          ? cb("points", T("Score à points et nomogramme (issue binaire)", "Points score and nomogram (binary outcome)"), true) +
            nb("ptsMax", T("Points maximum du score", "Maximum score points"), 20)
          : "") +
        `</fieldset>`
      );
    }
    case "cluster": {
      const ms = o.methods || ["kmeans"];
      return (
        `<fieldset class="ms"><legend>${T("Méthodes (la première sert au profil des groupes)", "Methods (first one drives the profile)")}</legend>${Object.entries(
          CLMETH
        )
          .map(
            ([k, v]) =>
              `<label class="chk"><input type="checkbox" data-m="${k}" ${ms.includes(k) ? "checked" : ""}> ${esc(v)}${ms[0] === k ? T(" (principale)", " (main)") : ""}</label>`
          )
          .join("")}</fieldset>` +
        `<label>${T("Nombre de groupes (vide = automatique)", "Number of clusters (empty = automatic)")}<input data-o="k" value="${esc(o.k ?? "")}" style="width:70px"></label>` +
        nb("kmax", T("Nombre maximal testé", "Maximum tested"), 8) +
        (ms.includes("hclust")
          ? sel(
              "linkage",
              T("Lien (hiérarchique)", "Linkage"),
              [
                ["ward", "Ward"],
                ["complete", T("complet", "complete")],
                ["average", T("moyen", "average")],
                ["single", T("simple", "single")]
              ],
              "ward"
            )
          : "") +
        (ms.includes("dbscan")
          ? `<label>ε (DBSCAN, ${T("vide = auto", "empty = auto")})<input data-o="eps" value="${esc(o.eps ?? "")}" style="width:70px"></label>` +
            nb("minPts", T("Points minimum (DBSCAN)", "Min points (DBSCAN)"), 5)
          : "") +
        sel(
          "proj",
          T("Projection", "Projection"),
          [
            ["both", T("ACP et UMAP", "PCA and UMAP")],
            ["pca", T("ACP seule", "PCA only")],
            ["umap", T("UMAP seule", "UMAP only")]
          ],
          "both"
        ) +
        nb("stab", T("Stabilité : rééchantillons bootstrap (0 = non)", "Stability: bootstrap resamples (0 = none)"), 0) +
        nb("dec", T("Décimales", "Decimals"), 1)
      );
    }
    case "impute":
      return (
        nb("low", T("Seuil bas : % manquant pour accepter les cas complets", "Low threshold (% missing)"), 5) +
        nb("high", T("Seuil haut : % manquant au-delà duquel on n'impute pas", "High threshold (% missing)"), 40) +
        `<label>${T("Corrélation minimale d'un prédicteur", "Minimum predictor correlation")}<input data-o="mincor" value="${esc(o.mincor ?? "0,1")}" style="width:70px"></label><label>${T("Part minimale de cas utilisables", "Minimum usable cases")}<input data-o="minpuc" value="${esc(o.minpuc ?? "0,25")}" style="width:70px"></label>` +
        nb("m", T("Nombre d'imputations", "Number of imputations"), 5) +
        cb("all", T("Imputer aussi les variables sous le seuil bas", "Also impute below the low threshold"), false) +
        nb("dec", T("Décimales", "Decimals"), 1)
      );
    case "subgroup":
      return (
        `<label>${T("Modalité « traitée » (vide = auto)", "Treated level (empty = auto)")}<input data-o="trt" value="${esc(o.trt || "")}"></label><label>${T("Modalité « évènement » (issue binaire)", "Event level")}<input data-o="event" value="${esc(o.event || "")}" placeholder="${T("auto (Oui)", "auto (Yes)")}"></label><label>${T("Seuil d'une variable continue (une seule variable ; vide = médiane)", "Cut-off for a continuous variable (empty = median)")}<input data-o="cut" value="${esc(o.cut ?? "")}" style="width:80px"></label>` +
        nb("dec", T("Décimales", "Decimals"), 2)
      );
    case "winratio": {
      const vs = typeof AN !== "undefined" && AN.spec ? getData(AN.spec.level || P.cible) : null;
      const opt = (k, f) =>
        `<select data-o="${k}"><option value="">${T("aucune", "none")}</option>${
          vs
            ? vs.vars
                .filter(v => f(vNature(vs, v.id)))
                .map(v => `<option value="${esc(v.id)}" ${o[k] === v.id ? "selected" : ""}>${esc(v.id)}</option>`)
                .join("")
            : ""
        }</select>`;
      return (
        `<label>${T("Modalité « traitée » (vide = auto)", "Treated level (empty = auto)")}<input data-o="trt" value="${esc(o.trt || "")}"></label>` +
        `<label>${T("Poids (ex. poids du score de propension enregistrés comme variable)", "Weights (e.g. saved propensity weights)")}${opt("wvar", n => n === "continue")}</label><label>${T("Stratifier sur (ex. centre)", "Stratify on (e.g. centre)")}${opt("strata", n => CATN(n) || n === "id")}</label>` +
        `<label class="chk"><input type="checkbox" data-o="excl" ${o.excl ? "checked" : ""}> ${T("Exclure les patients non classables (composante nécessaire manquante)", "Exclude unclassifiable patients")}</label>` +
        `<label>${T("Intervalles de confiance", "Confidence intervals")}<select data-o="ci">${[
          ["auto", T("automatique (asymptotique si ni poids ni strates, sinon bootstrap en grappes)", "automatic")],
          ["asym", T("asymptotiques (Bebu-Lachin)", "asymptotic")],
          ["boot", T("bootstrap simple", "simple bootstrap")],
          ["bootcl", T("bootstrap en grappes (strates rééchantillonnées)", "cluster bootstrap")]
        ]
          .map(([v, l]) => `<option value="${v}" ${(o.ci || "auto") === v ? "selected" : ""}>${l}</option>`)
          .join("")}</select></label>` +
        `<label>${T("Réplicats bootstrap", "Bootstrap replicates")}<input type="number" data-o="B" value="${o.B ?? 500}" style="width:80px"></label><label>${T("Graine", "Seed")}<input type="number" data-o="seed" value="${o.seed ?? 20261202}" style="width:110px"></label>` +
        `<label class="chk"><input type="checkbox" data-o="support" ${o.support ? "checked" : ""}> ${T("Analyses de soutien (win ratio non stratifié, ANCOVA de rang pondérée, chaque composante)", "Supporting analyses")}</label>` +
        (typeof miField === "function" ? miField(o) : "")
      );
    }
    default:
      return "";
  }
}
function bindAdvOpts(host, spec, o, redraw, onChange) {
  $$("[data-m]", host).forEach(
    cbx =>
      (cbx.onchange = () => {
        const k = cbx.dataset.m;
        let ms = (o.methods || ["kmeans"]).filter(x => x !== k);
        if (cbx.checked) ms.push(k);
        if (!ms.length) ms = ["kmeans"];
        o.methods = ms;
        redraw();
        onChange();
      })
  );
}
/** Figures et boutons sous un résultat avancé. */
function advResultExtras(host, R, spec) {
  if (!R || R.error) return;
  const box = document.createElement("div");
  box.className = "adv-x";
  const parts = [];
  if (R.cluster)
    parts.push(`<button class="btn sm" id="ax-cl">${T("Ajouter les groupes comme variable", "Add clusters as a variable")}</button>`);
  if (R.impute)
    parts.push(
      `<button class="btn sm" id="ax-imp">${T("Ajouter les variables imputées (1er jeu)", "Add imputed variables (1st dataset)")}</button>`
    );
  if (R._model)
    parts.push(
      `<button class="btn sm" id="ax-calc" aria-expanded="false">${R._model.bin ? T("Calculateur de risque", "Risk calculator") : T("Calculateur de prédiction", "Prediction calculator")}</button>`
    );
  if (R.tripod) parts.push(`<button class="btn sm" id="ax-trip">${T("Rapport TRIPOD", "TRIPOD report")}</button>`);
  const SA = R._shapAll,
    nAll = SA ? SA.X.length : 0;
  const shMore = SA && SA.kind !== "lin" && R.shapN < nAll && typeof Worker !== "undefined";
  if (shMore)
    parts.push(
      `<span class="shap-more">${T(`SHAP : ${R.shapN} patients sur ${nAll}.`, `SHAP: ${R.shapN} of ${nAll} patients.`)} <label>${T("Patients à expliquer", "Patients to explain")} <select id="ax-shn">${[
        200, 1000, 5000, 20000
      ]
        .filter(v => v > R.shapN && v < nAll)
        .map(v => `<option value="${v}">${v}</option>`)
        .join(
          ""
        )}<option value="${nAll}">${T("tous", "all")} (${nAll})</option></select></label> <button class="btn sm" id="ax-shb">${T("Expliquer davantage de patients", "Explain more patients")}</button> <progress id="ax-shp" max="1" value="0" hidden></progress> <span id="ax-sht" class="muted" aria-live="polite"></span></span>`
    );
  const extra = (R.extra || [])
    .map(
      e =>
        `<details class="checks"${/points|Risque selon/.test(e.title) ? " open" : ""}><summary>${esc(e.title)}</summary><table class="data"><thead><tr>${e.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${e.rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></details>`
    )
    .join("");
  box.innerHTML =
    (parts.length ? `<div class="res-bar">${parts.join("")}</div>` : "") +
    `<div id="ax-calcbox" hidden></div>` +
    extra +
    (R.plots || [])
      .map(
        (p, i) =>
          `<figure class="ax-fig"><figcaption>${esc(p.name)} <button class="btn xs" data-fig="${i}">${T("Envoyer aux figures", "Send to figures")}</button></figcaption><div class="ax-plot" id="ax-p${i}"></div></figure>`
      )
      .join("");
  host.appendChild(box);
  (R.plots || []).forEach((p, i) => {
    const L = jLayout();
    try {
      Plotly.newPlot(
        $("#ax-p" + i, box),
        p.traces,
        {
          ...dlMark(L),
          ...p.layout,
          annotations: [...(p.layout.annotations || []), DL_MARK],
          xaxis: { ...L.xaxis, ...(p.layout.xaxis || {}) },
          yaxis: { ...L.yaxis, ...(p.layout.yaxis || {}) },
          margin: { ...L.margin, ...(p.layout.margin || {}) },
          height: p.layout.height || 380
        },
        { displaylogo: false, responsive: true }
      );
    } catch (e) {
      /* Plotly absent */
    }
  });
  $$("[data-fig]", box).forEach(
    b =>
      (b.onclick = () => {
        const i = +b.dataset.fig;
        const f = {
          ...defaultFig("antab"),
          level: spec.level,
          title: R.plots[i].name,
          an: JSON.parse(JSON.stringify(spec)),
          opts: { ...defaultFig("antab").opts, plot: i }
        };
        P.items.push({ ...f, id: uid("f"), created: nowISO() });
        setBadge();
        toast(T("Figure ajoutée aux résultats exploratoires.", "Figure added to exploratory results."), "ok");
      })
  );
  const cl = $("#ax-cl", box);
  if (cl)
    cl.onclick = async () => {
      const C = R.cluster;
      const t = P.tables[C.level];
      let name = `Groupe_${C.method}`;
      let k = 2;
      while (t.cols.includes(name)) name = `Groupe_${C.method}_${k++}`;
      const nm = await askText(T("Nom de la nouvelle variable", "New variable name"), name);
      if (!nm) return;
      if (t.cols.includes(nm)) {
        toast(T("Ce nom existe déjà.", "Name exists."), "err");
        return;
      }
      t.cols.push(nm);
      t.rows.forEach(r => {
        r[nm] = null;
      });
      C.rowIdx.forEach((ri, q) => {
        t.rows[ri][nm] = C.labels[q] ? `G${C.labels[q]}` : T("bruit", "noise");
      });
      const regle = `Groupe obtenu par ${CLMETH[C.method]} sur ${spec.vars.join(", ")} (${C.k} groupes, graine fixe)`;
      addColumn(C.level, nm, null, {
        Libelle_FR: nm.replace(/_/g, " "),
        Description: regle,
        Regle_derivation: regle,
        Source: "Dérivée (application)",
        Statut: "Dérivée",
        Nature: "nominale",
        Type: "Liste",
        Valeurs_autorisees: Array.from({ length: C.k }, (_, i) => `G${i + 1}`).join("|")
      });
      P.log.push({
        Date: nowISO(),
        Table: C.level,
        Cle: "—",
        Variable: nm,
        Ancienne_valeur: "",
        Nouvelle_valeur: "(variable créée)",
        Source: "Classification",
        Note: regle
      });
      (P.recodes = P.recodes || []).push({ table: C.level, name: nm, method: "cluster", param: regle });
      toast(
        T(
          `Variable « ${nm} » ajoutée : utilisable comme groupe dans tous les tableaux et figures (sous-groupes, survie…).`,
          `Variable "${nm}" added.`
        ),
        "ok",
        7000
      );
    };
  const ca = $("#ax-calc", box);
  if (ca)
    ca.onclick = () => {
      const cb2 = $("#ax-calcbox", box);
      const open = cb2.hidden;
      cb2.hidden = !open;
      ca.setAttribute("aria-expanded", String(open));
      if (open && !cb2.dataset.done) {
        cb2.dataset.done = "1";
        calcPanel(cb2, R._model);
      }
    };
  const tp = $("#ax-trip", box);
  if (tp) tp.onclick = () => tripodDialog(R, spec);
  const shb = $("#ax-shb", box);
  if (shb) {
    const sel = $("#ax-shn", box),
      info = $("#ax-sht", box),
      pg = $("#ax-shp", box);
    const Mo = R._model;
    const cores = Math.max(1, Math.min(navigator.hardwareConcurrency || 4, 8));
    const t0 = performance.now();
    PT.shapTrees(Mo.TREE.m, SA.kind, [SA.X[SA.perm[0]]]);
    const perRow = (performance.now() - t0) / 1000;
    const est = () => {
      const k = +sel.value;
      const sec = (perRow * k) / cores;
      info.textContent = T(
        `durée estimée ≈ ${sec < 90 ? fmtN(Math.max(1, sec), 0) + " s" : fmtN(sec / 60, 0) + " min"} (${cores} cœurs)`,
        `estimated ≈ ${fmtN(sec, 0)} s (${cores} cores)`
      );
    };
    sel.onchange = est;
    est();
    shb.onclick = async () => {
      const k = +sel.value;
      const pick = SA.perm.slice(0, k).sort((a, b) => a - b);
      const Xs = pick.map(i => SA.X[i]);
      shb.disabled = true;
      sel.disabled = true;
      pg.hidden = false;
      const t1 = performance.now();
      try {
        const vals = await PT.shapTreesAsync(Mo.TREE.m, SA.kind, Xs, {
          onProgress: (d, n) => {
            pg.value = d / n;
            info.textContent = T(`${d} / ${n} patients…`, `${d} / ${n} patients…`);
          }
        });
        const so = shapOutputs(vals, Xs, Mo.nms, SA.scale, pal());
        const ie = R.extra.findIndex(e => /SHAP/.test(e.title));
        if (ie >= 0) R.extra[ie] = so.table;
        const ip = R.plots.findIndex(p => /^Importance SHAP|^SHAP importance/.test(p.name));
        if (ip >= 0) {
          R.plots[ip] = so.plots[0];
          R.plots[ip + 1] = so.plots[1];
        }
        const iN = R.notes.findIndex(x => /Shapley/.test(x));
        if (iN >= 0) R.notes[iN] = shapNote(SA.kind, k, nAll, SA.scale, Mo.base);
        R.shapN = k;
        toast(
          T(`SHAP calculés pour ${k} patients en ${fmtN((performance.now() - t1) / 1000, 0)} s.`, `SHAP computed for ${k} patients.`),
          "ok",
          6000
        );
        const parent = box.parentNode;
        box.remove();
        advResultExtras(parent, R, spec);
        const nt = [...(parent.querySelectorAll(".notes li, .note, p") || [])].find(el => /Shapley/.test(el.textContent));
        if (nt && iN >= 0) nt.textContent = R.notes[iN];
      } catch (err) {
        toast(T("Calcul SHAP interrompu : ", "SHAP computation failed: ") + err, "err");
        shb.disabled = false;
        sel.disabled = false;
        pg.hidden = true;
      }
    };
  }
  const im = $("#ax-imp", box);
  if (im)
    im.onclick = () => {
      const I = R.impute;
      const t = P.tables[I.level];
      const made = [];
      I.vars.forEach(x => {
        let nm = x.v.replace(/^.*:/, "") + "_imp";
        let k = 2;
        while (t.cols.includes(nm)) nm = x.v.replace(/^.*:/, "") + "_imp" + k++;
        t.cols.push(nm);
        t.rows.forEach(r => {
          r[nm] = null;
        });
        I.rowIdx.forEach((ri, q) => {
          const v = x.values[q];
          t.rows[ri][nm] = x.type === "cont" ? Math.round(v * 1e6) / 1e6 : x.lv[v];
        });
        const regle = `${x.v} complété par imputation multiple (équations chaînées, 1er jeu imputé)`;
        addColumn(I.level, nm, null, {
          Libelle_FR: nm.replace(/_/g, " "),
          Description: regle,
          Regle_derivation: regle,
          Source: "Dérivée (application)",
          Statut: "Dérivée",
          Nature: x.type === "cont" ? "continue" : x.type === "bin" ? "binaire" : "nominale",
          Type: x.type === "cont" ? "Nombre" : "Liste",
          Valeurs_autorisees: x.lv ? x.lv.join("|") : null
        });
        P.log.push({
          Date: nowISO(),
          Table: I.level,
          Cle: "—",
          Variable: nm,
          Ancienne_valeur: "",
          Nouvelle_valeur: "(variable créée)",
          Source: "Imputation",
          Note: regle
        });
        (P.recodes = P.recodes || []).push({ table: I.level, name: nm, method: "impute", param: regle });
        made.push(nm);
      });
      toast(
        T(
          `${made.length} variable(s) ajoutée(s) : ${made.join(", ")}. Pour l'inférence, préférez l'option « imputation multiple » des régressions.`,
          `${made.length} variable(s) added.`
        ),
        "ok",
        8000
      );
    };
}
async function askText(title, def) {
  const r = await modal(title, `<label>${esc(title)}<input id="at-v" value="${esc(def)}"></label>`, [
    { label: T("Annuler", "Cancel"), value: null },
    { label: "OK", primary: true, value: ov => $("#at-v", ov).value.trim() }
  ]);
  return r && /^[A-Za-z_][\w]*$/.test(r) ? r : r ? (toast(T("Nom invalide (lettres, chiffres, _).", "Invalid name."), "err"), null) : null;
}

/* ---------- Constructeur de critères composites (Explorateur) ---------- */
const EPTYPES = {
  any: T("composite : au moins un évènement (Oui / Non)", "composite: any event (Yes/No)"),
  first: T("délai jusqu'au premier évènement (survie)", "time to first event (survival)"),
  free: T("jours vivant et sans X (jours sans ventilation, hors hôpital…)", "days alive and free of X (ventilator-free, out of hospital…)"),
  door: T("classement ordinal par règles (DOOR)", "rule-based ordinal ranking (DOOR)"),
  weighted: T("score pondéré", "weighted score"),
  rank: T("rang global hiérarchique (Felker)", "hierarchical global rank (Felker)")
};
async function endpointDialog(table) {
  const tname = table || P.cible;
  const data = getData(tname === P.cible ? P.cible : tname);
  const st = { type: "any", comps: [{}], name: "Critere_composite", H: 28, dv: "0" };
  const opts = f =>
    `<option value="">—</option>` +
    data.vars
      .filter(v => !f || f(vNature(data, v.id)))
      .map(v => `<option value="${esc(v.id)}">${esc(v.id)}</option>`)
      .join("");
  const body = ov => {
    const h = $("#ep-body", ov);
    const t = st.type;
    const rowHTML = (c, i) => {
      const v = `<select data-c="v" data-i="${i}" aria-label="${T("Variable", "Variable")}">${opts(t === "weighted" || t === "door" ? null : CATN)}</select>`;
      if (t === "any")
        return `<div class="comp">${v}<input data-c="level" data-i="${i}" placeholder="${T("modalité évènement (auto : Oui)", "event level (auto: Yes)")}" value="${esc(c.level || "")}"></div>`;
      if (t === "first")
        return `<div class="comp">${v}<input data-c="level" data-i="${i}" placeholder="${T("modalité évènement", "event level")}" value="${esc(c.level || "")}"><select data-c="t" data-i="${i}" aria-label="${T("Délai de l'évènement", "Event time")}">${opts(CONTN)}</select></div>`;
      if (t === "door")
        return `<div class="comp"><b>${i + 1}.</b> ${T("si", "if")} ${v}<select data-c="op" data-i="${i}" aria-label="${T("Opérateur", "Operator")}">${["=", "≠", "≥", ">", "≤", "<"].map(x => `<option ${c.op === x ? "selected" : ""}>${x}</option>`).join("")}</select><input data-c="val" data-i="${i}" placeholder="${T("valeur", "value")}" value="${esc(c.val || "")}"><input data-c="label" data-i="${i}" placeholder="${T("libellé du rang", "rank label")}" value="${esc(c.label || "")}"></div>`;
      if (t === "weighted")
        return `<div class="comp">${v}<input data-c="w" data-i="${i}" placeholder="${T("poids", "weight")}" value="${esc(c.w ?? "1")}" style="width:70px"><input data-c="level" data-i="${i}" placeholder="${T("modalité comptée 1 (qualitatives)", "level counted as 1")}" value="${esc(c.level || "")}"></div>`;
      return "";
    };
    if (t === "free")
      h.innerHTML = `<label>${T("Décès (variable Oui/Non)", "Death (Yes/No)")}<select id="ep-death">${opts(CATN)}</select></label><label>${T("Jour du décès (facultatif)", "Day of death (optional)")}<select id="ep-dday">${opts(CONTN)}</select></label><label>${T("Nombre de jours avec X (ventilation, hospitalisation…)", "Number of days with X")}<select id="ep-days">${opts(CONTN)}</select></label><label>${T("Horizon (jours)", "Horizon (days)")}<input id="ep-H" value="${st.H}" style="width:70px"></label><label>${T("Valeur attribuée au décès", "Value for death")}<select id="ep-dv"><option value="0">0</option><option value="-1">−1 (${T("pire que tout survivant", "worse than any survivor")})</option></select></label>`;
    else if (t === "rank") {
      h.innerHTML = `<div id="ep-comps"></div>`;
      compEditor($("#ep-comps", h), data, st.comps, ["tte", "bin", "num", "ord"], () => {});
    } else
      h.innerHTML =
        (t === "door"
          ? `<p class="muted">${T("Règles du pire au meilleur devenir : le premier rang dont la condition est vraie est attribué ; les patients sans aucune condition reçoivent le meilleur rang.", "Rules from worst to best; first matching rule assigns the rank.")}</p>`
          : "") +
        st.comps.map(rowHTML).join("") +
        `<button class="btn sm" id="ep-add">${t === "door" ? T("+ Ajouter une règle", "+ Add a rule") : T("+ Ajouter une composante", "+ Add a component")}</button>` +
        (t === "first"
          ? `<label>${T("Durée de suivi (censure)", "Follow-up time (censoring)")}<select id="ep-fu">${opts(CONTN)}</select></label>`
          : "") +
        (t === "door"
          ? `<label>${T("Libellé du meilleur rang", "Best rank label")}<input id="ep-best" value="${esc(st.best || T("aucun évènement", "no event"))}"></label>`
          : "");
    $$("[data-c]", h).forEach(el => {
      const c = st.comps[+el.dataset.i];
      if (el.tagName === "SELECT" && el.dataset.c !== "op") el.value = c[el.dataset.c] || "";
      el.onchange = el.oninput = () => {
        c[el.dataset.c] = el.value;
      };
    });
    const add = $("#ep-add", h);
    if (add)
      add.onclick = () => {
        st.comps.push({});
        body(ov);
      };
  };
  const html = `<label>${T("Type de critère", "Endpoint type")}<select id="ep-type">${Object.entries(EPTYPES)
    .map(([k, v]) => `<option value="${k}">${esc(v)}</option>`)
    .join(
      ""
    )}</select></label><div id="ep-body"></div><label>${T("Nom de la nouvelle variable", "New variable name")}<input id="ep-name" value="${st.name}"></label>
    <p class="muted">${T("La variable est ajoutée à la table, documentée au dictionnaire (règle de construction) et analysable partout : tableaux, survie, sous-groupes, figures.", "The variable is added and documented.")}</p>`;
  const r = await modal(
    T("Créer un critère de jugement composite", "Build a composite endpoint"),
    html,
    [
      { label: T("Annuler", "Cancel"), value: null },
      {
        label: T("Créer", "Create"),
        primary: true,
        value: ov => {
          st.name = $("#ep-name", ov).value.trim();
          if (st.type === "free")
            Object.assign(st, {
              death: $("#ep-death", ov).value,
              dday: $("#ep-dday", ov).value,
              days: $("#ep-days", ov).value,
              H: num($("#ep-H", ov).value),
              dv: $("#ep-dv", ov).value
            });
          if (st.type === "first") st.fu = $("#ep-fu", ov).value;
          if (st.type === "door") st.best = $("#ep-best", ov).value;
          return st;
        }
      }
    ],
    {
      wide: true,
      onOpen: ov => {
        $("#ep-type", ov).onchange = e => {
          st.type = e.target.value;
          st.comps = st.type === "rank" ? [{ kind: "tte" }] : [{}];
          body(ov);
        };
        body(ov);
      }
    }
  );
  if (!r) return;
  const res = buildEndpoint(tname, data, r);
  if (res) {
    toast(res, "ok", 7000);
    EX.sel = r.name;
    renderExplorer();
  }
}
/** Construit la variable composite (fonction pure sur les données du niveau, puis ajout à la table). */
function buildEndpoint(tname, data, st) {
  const t = P.tables[tname];
  const rows = data.rows;
  const n = rows.length;
  if (!/^[A-Za-z_]\w*$/.test(st.name || "") || t.cols.includes(st.name)) {
    toast(T("Nom invalide ou déjà utilisé.", "Invalid or existing name."), "err");
    return null;
  }
  const evOf = (v, lev) => {
    const L = lev || mainLevel(data, v, rows);
    return rows.map(r => (isMissing(r[v]) ? NaN : +(String(r[v]) === L)));
  };
  const comps = (st.comps || []).filter(c => c.v);
  let vals,
    nature = "continue",
    allowedV = null,
    regle,
    extra = null;
  if (st.type === "any") {
    if (!comps.length) return toastNull();
    vals = EP.anyEvent(comps.map(c => evOf(c.v, c.level))).map(x => (isFinite(x) ? (x ? "Oui" : "Non") : null));
    nature = "binaire";
    allowedV = "Oui|Non";
    regle = `Oui si au moins un de : ${comps.map(c => `${c.v} = ${c.level || mainLevel(data, c.v, rows)}`).join(", ")} ; Non si tous absents ; manquant sinon`;
  } else if (st.type === "first") {
    if (!comps.length || !st.fu) return toastNull();
    const F = EP.firstEvent(
      comps.map(c => ({ ev: evOf(c.v, c.level), t: rows.map(r => num(r[c.t])) })),
      rows.map(r => num(r[st.fu]))
    );
    vals = F.t.map(x => (isFinite(x) ? x : null));
    extra = { name: st.name + "_evt", vals: F.ev.map(x => (isFinite(x) ? (x ? "Oui" : "Non") : null)) };
    regle = `Délai jusqu'au premier de : ${comps.map(c => `${c.v} (délai ${c.t || "?"})`).join(", ")} ; censure à ${st.fu}`;
  } else if (st.type === "free") {
    if (!st.death || !st.days) return toastNull();
    vals = EP.freeDays(
      evOf(st.death),
      rows.map(r => num(r[st.days])),
      st.H || 28,
      { deathValue: num(st.dv) || 0, deathDay: st.dday ? rows.map(r => num(r[st.dday])) : null }
    ).map(x => (isFinite(x) ? x : null));
    regle = `Jours vivant et sans ${st.days} sur ${st.H || 28} jours ; décès avant l'horizon = ${num(st.dv) || 0}`;
  } else if (st.type === "door") {
    if (!comps.length) return toastNull();
    const test = c => i => {
      const x = rows[i][c.v];
      if (isMissing(x)) return null;
      const op = c.op || "=";
      return OPS[op] ? OPS[op](x, c.val) : false;
    };
    const lab = comps.map((c, i) => c.label || `${c.v} ${c.op || "="} ${c.val}`);
    const best = st.best || "aucun évènement";
    const o2 = EP.ordinal(
      n,
      comps.map(c => ({ test: test(c) })),
      best
    );
    const L = [...lab, best].map((l, i) => `${i + 1} : ${l}`);
    vals = o2.map(k => (k ? L[k - 1] : null));
    nature = "ordinale";
    allowedV = L.join("|");
    regle = `DOOR (1 = pire) : ${L.join(" ; ")}`;
  } else if (st.type === "weighted") {
    if (!comps.length) return toastNull();
    const xs = comps.map(c => (vNature(data, c.v) === "continue" ? rows.map(r => num(r[c.v])) : evOf(c.v, c.level)));
    vals = EP.weighted(
      xs,
      comps.map(c => num(c.w) || 1)
    ).map(x => (isFinite(x) ? Math.round(x * 1e6) / 1e6 : null));
    regle = `Score = ${comps.map(c => `${num(c.w) || 1} × ${c.v}${vNature(data, c.v) === "continue" ? "" : ` (= ${c.level || mainLevel(data, c.v, rows)})`}`).join(" + ")}`;
  } else {
    const C0 = wrComps(data, rows, st.comps || []);
    if (!C0.length) return toastNull();
    vals = EP.globalRank(C0, n);
    regle = `Rang global hiérarchique (1 = pire ; égalités au rang moyen) : ${C0.map(c => c.label).join(" > ")}`;
  }
  const put = (nm, vv, nat, al) => {
    t.cols.push(nm);
    t.rows.forEach(r => {
      r[nm] = null;
    });
    rows.forEach((r, q) => {
      t.rows[r.__i][nm] = vv[q];
    });
    addColumn(tname, nm, null, {
      Libelle_FR: nm.replace(/_/g, " "),
      Description: regle,
      Regle_derivation: regle,
      Source: "Dérivée (application)",
      Statut: "Dérivée",
      Nature: nat,
      Type: al ? "Liste" : "Nombre",
      Valeurs_autorisees: al
    });
  };
  put(st.name, vals, nature, allowedV);
  if (extra) put(extra.name, extra.vals, "binaire", "Oui|Non");
  P.log.push({
    Date: nowISO(),
    Table: tname,
    Cle: "—",
    Variable: st.name,
    Ancienne_valeur: "",
    Nouvelle_valeur: "(variable créée)",
    Source: "Critère composite",
    Note: regle
  });
  (P.recodes = P.recodes || []).push({ table: tname, name: st.name, method: "composite:" + st.type, param: regle });
  const filled = vals.filter(v => v !== null && v !== undefined).length;
  return T(
    `Variable « ${st.name} » créée (${filled} valeur(s))${extra ? ` avec « ${extra.name} » (statut)` : ""}. Règle écrite au dictionnaire.`,
    `Variable "${st.name}" created.`
  );
}
function toastNull() {
  toast(T("Critère incomplet : choisissez les composantes.", "Incomplete endpoint."), "err");
  return null;
}

/* ---------- calculateur de prédiction (modèle en mémoire) ---------- */
function calcPanel(host, Mo) {
  const inp = Mo.terms
    .map((t, i) =>
      t.type === "cont"
        ? `<label>${esc(t.name.replace(/ \(par .*\)$/, ""))}${t.unit ? ` (${esc(t.unit)})` : ""}<input type="text" inputmode="decimal" data-ci="${i}" placeholder="${T("valeur", "value")}" style="width:110px"></label>`
        : `<label>${esc(t.name)}<select data-ci="${i}"><option value="">${T("— non renseigné —", "— missing —")}</option>${t.levels.map((l, k) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>`
    )
    .join("");
  host.innerHTML = `<div class="card calc"><h4>${Mo.bin ? T("Calculateur de risque", "Risk calculator") : T("Calculateur de prédiction", "Prediction calculator")} — ${esc(PREDMOD[Mo.mod])}</h4><div class="opts">${inp}</div><p class="calc-out" aria-live="polite"></p><div class="calc-plot"></div>
    <p class="muted">${T("Outil d'exploration : le modèle n'a été validé que par validation croisée sur ces données ; une validation externe est nécessaire avant tout usage clinique.", "Exploration tool: internal validation only; external validation required before clinical use.")}</p></div>`;
  const out = $(".calc-out", host),
    pl = $(".calc-plot", host);
  const update = () => {
    const x = [];
    const vals = [];
    let missing = false;
    Mo.terms.forEach((t, i) => {
      const el = $(`[data-ci="${i}"]`, host);
      if (t.type === "cont") {
        const v = num(el.value);
        if (!isFinite(v)) missing = true;
        x.push(isFinite(v) ? v : NaN);
        vals.push(isFinite(v) ? v : null);
      } else {
        const k = el.value === "" ? -1 : +el.value;
        if (k < 0) missing = true;
        t.levels.slice(1).forEach((_, j) => x.push(k < 0 ? NaN : +(k === j + 1)));
        vals.push(k < 0 ? null : k);
      }
    });
    if (missing && Mo.LIN) {
      out.textContent = T(
        "Renseignez toutes les variables (le modèle de régression n'accepte pas de valeur manquante).",
        "Fill in all variables."
      );
      pl.innerHTML = "";
      return;
    }
    const pr = Mo.predictFn([x])[0];
    let txt = Mo.bin
      ? T(`Risque prédit de « ${Mo.ev} » : ${fmtN(100 * pr, 1)} %`, `Predicted risk: ${fmtN(100 * pr, 1)}%`)
      : T(`Valeur prédite : ${fmtN(pr, 2)}`, `Predicted value: ${fmtN(pr, 2)}`);
    if (Mo.PS && !missing) {
      const sc = Mo.PS.scoreOf(Mo.PTerms.map((t, i) => (t.type === "cont" ? vals[i] : vals[i])));
      const rk = Mo.PS.risk.find(q => q.pts === sc);
      txt += T(` ; score à points : ${sc} point(s), risque associé ${rk ? fmtN(100 * rk.p, 1) + " %" : "—"}`, `; points: ${sc}`);
    }
    if (missing) txt += T(" (valeurs manquantes orientées par les arbres)", " (missing values routed by the trees)");
    out.textContent = txt;
    const SH = Mo.LIN ? PT.shapLinear(Mo.LIN.b0, Mo.LIN.beta, [x], Mo.mu) : PT.shapTrees(Mo.TREE.m, Mo.TREE.kind, [x]);
    const v = SH.vals[0];
    const ord = v
      .map((_, j) => j)
      .sort((a, b) => Math.abs(v[b]) - Math.abs(v[a]))
      .slice(0, 10)
      .reverse();
    try {
      const L = jLayout();
      Plotly.react(
        pl,
        [
          {
            type: "bar",
            orientation: "h",
            x: ord.map(j => v[j]),
            y: ord.map(j => Mo.nms[j]),
            marker: { color: ord.map(j => (v[j] >= 0 ? "#b2182b" : "#2166ac")) },
            hovertemplate: "%{x:.3f}<extra></extra>"
          }
        ],
        {
          ...L,
          title: {
            text: T(`Contributions SHAP pour ce patient (base ${fmtN(SH.base, 3)})`, `SHAP contributions (base ${fmtN(SH.base, 3)})`),
            font: { size: 13 }
          },
          xaxis: { ...L.xaxis, title: { text: "SHAP" }, zeroline: true },
          yaxis: { ...L.yaxis, automargin: true },
          margin: { ...L.margin, l: 220 },
          height: 300
        },
        { displaylogo: false, responsive: true }
      );
    } catch (e) {
      /* Plotly absent */
    }
  };
  $$("[data-ci]", host).forEach(el => {
    el.oninput = update;
    el.onchange = update;
  });
  Mo.terms.forEach((t, i) => {
    const el = $(`[data-ci="${i}"]`, host);
    if (t.type === "cat") el.value = "0";
    else {
      const j = Mo.nms.findIndex(nm => nm === t.name || nm.startsWith(t.name));
      const m0 = j >= 0 ? Mo.mu[j] : NaN;
      if (isFinite(m0)) el.value = fmtN(m0, 1);
    }
  });
  update();
}

/* ---------- rapport TRIPOD (TRIPOD+AI 2024) ---------- */
function tripodItems(R, spec) {
  const t = R.tripod;
  const perf = t.perf.map(r => `${r[0]} : ${r[2]} (apparente ${r[1]})`).join(" ; ");
  const ok = T("Rempli", "Filled"),
    part = T("Partiel", "Partial"),
    todo = T("À compléter", "To complete");
  return [
    [
      "1",
      T("Titre", "Title"),
      T(
        `Préciser qu'il s'agit du développement et de la validation interne d'un modèle prédictif (${t.model}) de ${t.outcome}, et la population.`,
        "State development and internal validation, model, outcome and population."
      ),
      todo
    ],
    [
      "2",
      T("Résumé", "Abstract"),
      T("Résumé structuré selon TRIPOD+AI pour les résumés.", "Structured abstract (TRIPOD+AI for abstracts)."),
      todo
    ],
    [
      "3",
      T("Contexte et objectifs", "Background and objectives"),
      T(
        "Justification clinique, utilisateurs visés, objectif : développement et validation interne.",
        "Clinical rationale, intended users and objective."
      ),
      todo
    ],
    [
      "4",
      T("Source des données", "Source of data"),
      T(
        `Table ${t.level} du projet ${P.name} (${t.nRows} lignes)${t.filter ? ` ; sous-population : ${t.filter}` : ""}. Préciser le type d'étude, les dates et les centres.`,
        `Table ${t.level}.`
      ),
      part
    ],
    [
      "5",
      T("Participants", "Participants"),
      T(
        `${t.n} participants analysés${t.filter ? ` (critère : ${t.filter})` : ""}. Préciser les critères d'éligibilité et le contexte de soins.`,
        `${t.n} participants.`
      ),
      part
    ],
    [
      "6",
      T("Issue", "Outcome"),
      T(`${t.outcome}${t.bin ? "" : " (variable numérique)"}. Préciser la définition, le moment de mesure et l'insu.`, t.outcome),
      part
    ],
    [
      "7",
      T("Prédicteurs", "Predictors"),
      T(
        `${t.preds.length} prédicteurs : ${t.preds.join(", ")} (${t.params} paramètres). Préciser leur définition et leur moment de mesure.`,
        t.preds.join(", ")
      ),
      part
    ],
    [
      "8",
      T("Taille d'échantillon", "Sample size"),
      T(
        `${t.n} participants${t.bin ? `, ${t.events} évènements` : ""} ; ${fmtN(t.epp, 1)} ${t.bin ? "évènements" : "observations"} par paramètre${t.epp < 10 ? " (inférieur à 10 : risque de sur-apprentissage ; justifier, par exemple selon Riley et al.)" : ""}.`,
        `${t.n} participants.`
      ),
      ok
    ],
    ["9", T("Données manquantes", "Missing data"), t.missing, ok],
    [
      "10",
      T("Méthodes d'analyse", "Analytical methods"),
      T(
        `${t.model} ; validation interne : ${lcL(t.perfLabel)} ; réglages repris dans les scripts R et Python exportés.`,
        `${t.model}; internal validation: ${t.perfLabel}.`
      ),
      ok
    ],
    [
      "11",
      T("Mesures de performance", "Performance measures"),
      t.bin
        ? T(
            "Discrimination (AUC avec IC de DeLong), calibration (pente, intercept, courbe par déciles), score de Brier" +
              (t.dca ? ", utilité clinique (courbe de décision)" : "") +
              ".",
            "AUC, calibration, Brier" + (t.dca ? ", decision curve" : "")
          )
        : T("R², racine de l'erreur quadratique moyenne, erreur absolue moyenne.", "R², RMSE, MAE."),
      ok
    ],
    [
      "12",
      T("Équité et sous-groupes", "Fairness and subgroups"),
      T(
        "Décrire la performance dans les sous-groupes pertinents (sexe, âge, centre…) : analyse « Sous-groupes » ou filtres.",
        "Report performance in relevant subgroups."
      ),
      todo
    ],
    [
      "13",
      T("Partage du modèle et du code", "Model and code availability"),
      T(
        "Scripts R et Python reproduisant l'analyse exportables (bouton Code) ; préciser l'accès aux données.",
        "R and Python scripts exportable."
      ),
      part
    ],
    [
      "14",
      T("Participants (résultats)", "Participants (results)"),
      T(
        `${t.n} participants${t.bin ? ` dont ${t.events} évènements (${fmtN((100 * t.events) / t.n, 1)} %)` : ""} ; ajouter un diagramme de flux (Figures › Diagramme de flux).`,
        `${t.n} participants.`
      ),
      part
    ],
    [
      "15",
      T("Présentation du modèle", "Model presentation"),
      [
        R._model && R._model.LIN
          ? T("coefficients complets (constante comprise) dans le tableau", "full coefficients")
          : T("importance des prédicteurs", "predictor importance"),
        t.shap ? T("valeurs SHAP", "SHAP values") : "",
        t.points ? T("score à points et nomogramme", "points score and nomogram") : ""
      ]
        .filter(Boolean)
        .join(", ") + ".",
      ok
    ],
    ["16", T("Performance du modèle", "Model performance"), perf + ".", ok],
    [
      "17",
      T("Validation externe", "External validation"),
      T("Non réalisée : à prévoir sur une population, une période ou des centres différents avant tout usage clinique.", "Not performed."),
      todo
    ],
    [
      "18",
      T("Interprétation et limites", "Interpretation and limitations"),
      (isFinite(t.slope) && t.slope < 0.8
        ? T(
            `Pente de calibration en validation interne ${fmtN(t.slope, 2)} < 0,8 : sur-apprentissage, prédictions trop extrêmes. `,
            "Calibration slope < 0.8. "
          )
        : "") + T("Discuter les biais de sélection, de mesure et la transportabilité.", "Discuss biases and transportability."),
      part
    ],
    [
      "19",
      T("Utilité clinique", "Clinical usefulness"),
      t.dca
        ? T("Courbe de décision fournie : indiquer les seuils de décision pertinents et le bénéfice net.", "Decision curve provided.")
        : T("Préciser l'usage clinique prévu (seuil de décision).", "Specify intended use."),
      t.dca ? part : todo
    ],
    ["20", T("Enregistrement, financement, conflits d'intérêts", "Registration, funding, conflicts"), T("À déclarer.", "To declare."), todo]
  ];
}
async function tripodDialog(R, spec) {
  const it = tripodItems(R, spec);
  const md =
    `# ${T("Liste TRIPOD+AI pré-remplie", "Pre-filled TRIPOD+AI checklist")} — ${R.tripod.model}, ${R.tripod.outcome}\n\n| N° | ${T("Élément", "Item")} | ${T("Contenu", "Content")} | ${T("Statut", "Status")} |\n|---|---|---|---|\n` +
    it.map(r => `| ${r.map(x => String(x).replace(/\|/g, "/")).join(" | ")} |`).join("\n") +
    `\n\n${T("Référence : Collins GS et al. TRIPOD+AI statement. BMJ 2024;385:e078378.", "Reference: Collins GS et al. BMJ 2024;385:e078378.")}\n`;
  const r = await modal(
    T("Rapport TRIPOD+AI (pré-rempli)", "TRIPOD+AI report (pre-filled)"),
    `<p class="muted">${T("Éléments remplis automatiquement à partir de l'analyse ; ceux marqués « À compléter » relèvent des auteurs. Liste condensée des 27 éléments de TRIPOD+AI (2024).", "Automatically filled where possible; condensed TRIPOD+AI items.")}</p><table class="data"><thead><tr><th>N°</th><th>${T("Élément", "Item")}</th><th>${T("Contenu", "Content")}</th><th>${T("Statut", "Status")}</th></tr></thead><tbody>${it.map(rw => `<tr>${rw.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
    [
      { label: T("Copier", "Copy"), value: "copy" },
      { label: T("Télécharger (.md)", "Download (.md)"), primary: true, value: "dl" },
      { label: T("Fermer", "Close"), value: null }
    ],
    { wide: true }
  );
  if (r === "copy") copyText(md);
  if (r === "dl") download(slug("TRIPOD " + R.tripod.model) + ".md", md, "text/markdown");
  return md;
}
