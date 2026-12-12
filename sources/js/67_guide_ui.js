// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Aide au choix des tests dans l'onglet Tableaux : bouton « Quel test choisir ? » (guide par objectif et type de
   variable, adapté à la fiche du projet et aux variables choisies), fiche de l'analyse sélectionnée, bouton « i »
   à côté des choix de test ou de modèle, et liste des tests effectivement utilisés sous chaque résultat.
   ===================================================================== */
/** Fiches liées à un type d'analyse. */
function kbForType(t) {
  return Object.keys(TKB).filter(k => TKB[k].a === t);
}
function typeInfoBtn(t) {
  const ks = kbForType(t);
  if (!ks.length) return "";
  return `<button type="button" class="btn xs" id="an-tinfo" aria-label="${esc(T("Tests et méthodes de cette analyse", "Tests used by this analysis"))}">${T("Tests de cette analyse", "Tests of this analysis")}</button>`;
}
function typeInfoOpen(t) {
  const ks = kbForType(t);
  modal(
    ANALYSES[t] || t,
    `<p class="muted">${T("Tests et méthodes que l'application peut employer dans cette analyse ; « i » ouvre la fiche de chacun (description, intérêt, situations d'usage et contre-indications, seuils habituels, interprétation).", "Tests this analysis may use; click i for details.")}</p>
  <ul class="kb-list">${ks.map(k => `<li>${kbChip(k)}<div class="muted small">${esc(kbE(k).q)}</div></li>`).join("")}</ul>`,
    [{ label: T("Fermer", "Close"), value: null, primary: true }],
    { wide: true }
  );
}
/** Tests effectivement utilisés dans un résultat (d'après ses étiquettes de méthode). */
function testsUsedHTML(R) {
  if (!R || !R.tags) return "";
  const ks = [...new Set([...(R.tags || [])].map(kbKey).filter(Boolean))].filter(
    k => !["desc"].includes(k) || (R.tags.size || R.tags.length) === 1
  );
  return ks.length
    ? `<div class="tests-used"><span class="muted">${T("Tests et méthodes utilisés :", "Tests used:")}</span> ${ks.map(kbChip).join(" ")}</div>`
    : "";
}
/** « i » à côté des listes de choix de test, de modèle ou de méthode du formulaire. */
function kbDecorate(host, spec) {
  const t = spec.type;
  const keyFor = (name, v) => {
    if (!v || v === "auto" || v === "none") return null;
    if (name === "test" || (t === "corr" && name === "method")) return kbKey(v);
    if (name === "padj" || name === "phadj") return "padj";
    if (t === "predict" && name === "model") return kbKey("pred_" + v);
    if (t === "select" && name === "method") return kbKey("sel_" + v);
    if (t === "mixed" && name === "model") return kbKey("mx_" + v);
    if (t === "ps" && name === "method") return kbKey("ps_" + v);
    if (name === "family" || name === "fam") return kbKey("reg_" + v);
    return null;
  };
  const sels = [...host.querySelectorAll("select[data-o]"), ...(host.querySelector("#sf-fam") ? [host.querySelector("#sf-fam")] : [])];
  sels.forEach(s => {
    const name = s.dataset.o || "fam";
    const upd = () => {
      let b = s.parentElement.querySelector(":scope > .kbi");
      const k = keyFor(name, s.value);
      if (!k) {
        if (b) b.remove();
        return;
      }
      if (!b) {
        s.insertAdjacentHTML("afterend", kbBtn(k));
        b = s.parentElement.querySelector(":scope > .kbi");
      } else {
        b.dataset.kb = k;
        b.title = kbE(k).l;
        b.setAttribute("aria-label", T("Fiche du test : ", "About: ") + kbE(k).l);
      }
    };
    upd();
    s.addEventListener("change", upd);
  });
}
/** Suggestion d'après les variables choisies dans le formulaire. */
function suggestFromVars(spec) {
  try {
    const data = getData(spec.level || P.cible);
    const v = (spec.vars || [])[0],
      g = spec.group;
    if (!v) return null;
    const nv = vNature(data, v);
    const out = [];
    const nlev = x => {
      const vi = varInfo(data, x);
      return levels(
        vi.table,
        vi.col,
        data.rows.map(r => ({ [vi.col]: r[x] }))
      ).length;
    };
    const lab = x => vLabel(data, x);
    const cont = n => n === "continue";
    const cat = n => ["binaire", "nominale", "ordinale"].includes(n);
    if (g) {
      const ng = vNature(data, g);
      const k = nlev(g);
      if (cont(nv) && cat(ng))
        out.push({
          t: T(`${lab(v)} (quantitative) selon ${lab(g)} (${k} groupes)`, `${lab(v)} by ${lab(g)}`),
          k: k === 2 ? ["welch", "student", "mwu", "shapiro"] : ["anova", "welch_anova", "kruskal", "tukey", "dunn"],
          why: T(
            "Test paramétrique si la distribution est à peu près normale dans chaque groupe (ou grands effectifs), sinon non paramétrique ; le mode « automatique » applique cette règle variable par variable.",
            "Parametric if roughly normal, else rank-based."
          )
        });
      else if (nv === "ordinale" && cat(ng))
        out.push({
          t: T(`${lab(v)} (ordinale) selon ${lab(g)}`, `${lab(v)} (ordinal) by ${lab(g)}`),
          k: k === 2 ? ["mwu"] : ["kruskal", "dunn"],
          why: T("Variable ordinale : tests de rangs.", "Ordinal: rank tests.")
        });
      else if (cat(nv) && cat(ng))
        out.push({
          t: T(`${lab(v)} (qualitative) selon ${lab(g)}`, `${lab(v)} by ${lab(g)}`),
          k: ["chi2", "fisher", "cramer"],
          why: T("χ² si les effectifs attendus sont ≥ 5, sinon Fisher exact (choix automatique).", "Chi-square or Fisher (automatic).")
        });
    } else if (spec.vars.length >= 2 && cont(nv) && cont(vNature(data, spec.vars[1])))
      out.push({
        t: T(`${lab(v)} et ${lab(spec.vars[1])} (quantitatives)`, `${lab(v)} and ${lab(spec.vars[1])}`),
        k: ["spearman", "pearson"],
        why: T("Spearman par défaut (robuste) ; Pearson si la relation est linéaire et sans valeurs extrêmes.", "Spearman by default.")
      });
    if (spec.outcome) {
      const no = vNature(data, spec.outcome);
      out.push({
        t: T(`Issue ${lab(spec.outcome)} (${no})`, `Outcome ${lab(spec.outcome)}`),
        k: no === "binaire" ? ["logit", "firth"] : no === "continue" ? ["reg_linear"] : ["reg_poisson"],
        why: T("Le type de l'issue détermine la famille de régression.", "The outcome type drives the regression family.")
      });
    }
    return out.length ? out : null;
  } catch (e) {
    return null;
  }
}
/** Objectifs mis en avant d'après la fiche du projet. */
function guideFocus() {
  const F = FICHE();
  if (!F || F.rapide) return new Set();
  const e = F.etude || {};
  const d = new Set(e.donnees || []);
  const s = new Set();
  if (d.has("longitudinales") || d.has("appariees") || ["castemoins_app", "essai_croise", "avant_apres"].includes(e.design))
    s.add("apparie");
  if (d.has("survie")) s.add("survie");
  if (e.nature === "rct") {
    s.add("comparer");
    s.add("ajuster");
  }
  if (["obs", "nonrand"].includes(e.nature) || ["cohorte", "castemoins", "registre"].includes(e.design)) {
    s.add("ajuster");
    s.add("causal");
  }
  if (e.nature === "diag") s.add("diag");
  if (e.nature === "predictif") s.add("predire");
  if (d.has("comptages")) s.add("ajuster");
  if (e.temporalite === "retro") s.add("manquants");
  return s;
}
async function guideDialog(onPick) {
  const G = GUIDE();
  const OBJ = GUIDE_OBJ();
  const foc = guideFocus();
  const sug = AN.spec ? suggestFromVars(AN.spec) : null;
  const adv = AN.spec ? projAdvice().filter(a => a.scope.includes("*") || a.scope.includes(AN.spec.type)) : projAdvice();
  let chosen = null;
  const rows = obj => G.map((g, i) => ({ g, i })).filter(x => !obj || x.g.obj === obj);
  const table =
    obj => `<table class="data guide"><thead><tr><th>${T("Objectif", "Goal")}</th><th>${T("Variable étudiée", "Variable studied")}</th><th>${T("Structure", "Structure")}</th><th>${T("Tests ou méthodes", "Tests or methods")}</th><th>${T("Analyse", "Analysis")}</th></tr></thead><tbody>
    ${rows(obj)
      .map(
        ({ g, i }) =>
          `<tr class="${foc.has(g.obj) ? "focus" : ""}"><td>${esc((OBJ.find(o => o[0] === g.obj) || [, g.obj])[1])}${foc.has(g.obj) ? ` <span class="pill ok">${T("adapté à ce projet", "fits this project")}</span>` : ""}</td><td>${esc(g.y)}</td><td>${esc(g.x)}</td><td>${g.k.map(kbChip).join(" ")}</td><td><button type="button" class="btn xs" data-ga="${i}">${T("Configurer", "Set up")}</button><div class="muted small">${esc(ANALYSES[g.a] || "")}</div></td></tr>`
      )
      .join("")}</tbody></table>`;
  const html = `<p class="muted">${T("Choisissez l'objectif de l'analyse : le tableau indique, selon le type de la variable étudiée et la structure des données, les tests habituellement recommandés. « i » ouvre la fiche de chaque test ; « Configurer » prépare l'analyse correspondante.", "Pick the goal; click i for test details and Set up to configure the analysis.")}</p>
   ${sug ? `<div class="card guide-sug"><b>${T("D'après les variables choisies dans le formulaire", "From the variables selected")}</b><ul>${sug.map(s => `<li>${esc(s.t)} : ${s.k.map(kbChip).join(" ")}<div class="muted small">${esc(s.why)}</div></li>`).join("")}</ul></div>` : ""}
   ${adv.length ? `<details class="card" open><summary><b>${T(`Repères liés au projet ${projName()}`, `Project points (${projName()})`)}</b></summary><ul>${adv.map(a => `<li>${esc(a.t)} ${(a.kb || []).map(kbChip).join(" ")}</li>`).join("")}</ul></details>` : ""}
   <label>${T("Objectif", "Goal")}<select id="gd-obj"><option value="">${T("tous les objectifs", "all goals")}</option>${OBJ.map(([v, l]) => `<option value="${v}">${esc(l)}${foc.has(v) ? " ★" : ""}</option>`).join("")}</select></label>
   <div id="gd-tab">${table("")}</div>
   <p class="muted small">${T("Règles générales : variable quantitative et normalité → tests paramétriques ; asymétrie, petits effectifs ou variable ordinale → tests de rangs ; mêmes sujets mesurés plusieurs fois → tests appariés ou modèles pour mesures répétées ; plusieurs tests → correction des p ou présentation exploratoire.", "General rules.")}</p>`;
  const bindRows = ov =>
    $$("[data-ga]", ov).forEach(
      b =>
        (b.onclick = () => {
          chosen = G[+b.dataset.ga];
          const f = ov.querySelector(".dlg-f [data-i]");
          if (f) f.click();
        })
    );
  await modal(T("Quel test choisir ?", "Which test?"), html, [{ label: T("Fermer", "Close"), value: null, primary: true }], {
    wide: true,
    onOpen: ov => {
      bindRows(ov);
      $("#gd-obj", ov).onchange = e => {
        $("#gd-tab", ov).innerHTML = table(e.target.value);
        bindRows(ov);
      };
    }
  });
  if (chosen && onPick) onPick(chosen);
  return chosen;
}
