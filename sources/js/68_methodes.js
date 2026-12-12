// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Analyseur de méthodes : on colle la section « Methods » d'un article (en anglais ou en français) ;
   les termes de méthodologie et de statistique sont repérés à partir de l'index (23_methods_idx.js) et chacun
   ouvre sa fiche : définition, utilisation, interprétation, conditions de validité, repères. Tout est hors ligne ;
   avec un LLM vérifié, un terme absent de l'index peut être expliqué (aucune donnée du projet n'est envoyée).
   ===================================================================== */
const MA = { text: "", hits: null };
const MA_EXAMPLE =
  "This retrospective cohort study included adult patients admitted to the intensive care unit with sepsis. Continuous variables were compared with Student's t-test or the Mann-Whitney U test, and categorical variables with the chi-squared or Fisher's exact test. A propensity score was estimated by logistic regression and used for inverse probability of treatment weighting (IPTW) with stabilized weights; balance was assessed with standardized mean differences. The primary outcome, 28-day mortality, was analysed with a Cox proportional hazards model; the proportional hazards assumption was checked with Schoenfeld residuals. Missing data were handled by multiple imputation by chained equations (MICE). Discrimination was assessed with the area under the ROC curve and calibration with the Hosmer-Lemeshow test. A two-sided p value < 0.05 was considered significant; no correction for multiple comparisons was applied. An E-value was computed to assess the robustness to unmeasured confounding.";
const maL = a => TX(a[0], a[1]);
function maCard(e) {
  const row = (l, v) => (v && v !== "—" ? `<dt>${l}</dt><dd>${esc(maL([v[0] ?? v, v[1] ?? v]))}</dd>` : "");
  return `<div class="ma-card" id="ma-${e.k}"><h3>${esc(maL(e.n))} <span class="pill muted">${esc(maL(MCAT[e.c]))}</span></h3><dl class="kb">
    ${row(T("Définition", "Definition"), e.d)}${row(T("Utilisation", "Use"), e.u)}${row(T("Interprétation", "Interpretation"), e.i)}${e.v && e.v[0] !== "—" ? row(T("Validité et pièges", "Validity and pitfalls"), e.v) : ""}${e.s && e.s[0] !== "—" ? row(T("Repères", "Benchmarks"), e.s) : ""}</dl>
    ${e.kb && TKB[e.kb] ? `<button class="btn xs" data-makb="${e.kb}">${T("Fiche détaillée du test", "Detailed test sheet")}</button>` : ""}</div>`;
}
function renderMethodes() {
  const host = $("#v-methodes");
  host.innerHTML = `<p class="lead">${T("Collez la section « Méthodes » d'un article, en anglais ou en français : les termes de méthodologie et de statistique sont repérés et chacun a sa fiche (définition, utilisation, interprétation, validité, repères). Tout fonctionne hors ligne.", "Paste the Methods section of an article, in English or French: methodological and statistical terms are detected, each with a sheet (definition, use, interpretation, validity, benchmarks). Works offline.")}</p>
  <div class="card"><label class="blk">${T("Texte des méthodes", "Methods text")}<textarea id="ma-t" rows="8" spellcheck="false">${esc(MA.text)}</textarea></label>
    <div class="res-bar"><button class="btn pri" id="ma-go">${T("Analyser", "Analyse")}</button><button class="btn sm" id="ma-ex">${T("Exemple (texte fictif)", "Example (fictitious text)")}</button><span class="muted small">${MIDX.length} ${T("notions dans l'index", "concepts in the index")}</span></div></div>
  <div id="ma-out"></div>
  ${llmOn() ? `<div class="card"><h3>${T("Terme absent de l'index : demander au LLM", "Term not in the index: ask the LLM")}</h3><p class="small muted">${T("Seul le terme et la phrase où il apparaît sont envoyés ; aucune donnée du projet.", "Only the term and its sentence are sent; no project data.")}</p><div class="res-bar"><input id="ma-q" size="40" aria-label="${T("Terme à expliquer", "Term to explain")}"><button class="btn sm" id="ma-ask">${T("Expliquer", "Explain")}</button></div><div id="ma-ans" aria-live="polite"></div></div>` : ""}`;
  $("#ma-t").oninput = e => {
    MA.text = e.target.value;
  };
  $("#ma-ex").onclick = () => {
    MA.text = MA_EXAMPLE;
    $("#ma-t").value = MA.text;
    maRun();
  };
  $("#ma-go").onclick = () => {
    MA.text = $("#ma-t").value;
    maRun();
  };
  const ask = $("#ma-ask");
  if (ask)
    ask.onclick = async () => {
      const q = $("#ma-q").value.trim();
      if (!q) return;
      const sent = (MA.text.split(/(?<=[.!?])\s+/).find(x => x.toLowerCase().includes(q.toLowerCase())) || "").slice(0, 600);
      $("#ma-ans").innerHTML = `<p role="status">${T("Envoi…", "Sending…")}</p>`;
      try {
        const a = await LLM.chat(
          LLM_SYS(),
          T(
            `Explique le terme de méthodologie « ${q} »${sent ? ` tel qu'il est employé dans : « ${sent} »` : ""}. Donne : définition, utilisation, interprétation, conditions de validité et pièges, repères chiffrés usuels.`,
            `Explain the methodological term "${q}"${sent ? ` as used in: "${sent}"` : ""}. Give: definition, use, interpretation, validity and pitfalls, usual benchmarks.`
          ),
          900,
          { noData: true }
        );
        $("#ma-ans").innerHTML =
          `<pre class="code" style="white-space:pre-wrap" tabindex="0">${esc(a)}</pre><p class="small muted">${T("Réponse d'un LLM, à vérifier.", "LLM answer, to be checked.")}</p>`;
      } catch (e) {
        $("#ma-ans").innerHTML = `<p class="pill err" role="alert">${esc(String(e.message || e))}</p>`;
      }
    };
  if (MA.text && MA.hits) maRun();
}
function maRun() {
  const out = $("#ma-out");
  const hits = methodFind(MA.text);
  MA.hits = hits;
  if (!MA.text.trim()) {
    out.innerHTML = "";
    return;
  }
  if (!hits.length) {
    out.innerHTML = `<p class="muted">${T("Aucun terme de l'index repéré.", "No indexed term found.")}</p>`;
    return;
  }
  let html = "",
    pos = 0;
  hits.forEach(h => {
    html +=
      esc(MA.text.slice(pos, h.start)) + `<button class="ma-hl" data-mak="${h.e.k}" title="${esc(maL(h.e.n))}">${esc(h.text)}</button>`;
    pos = h.end;
  });
  html += esc(MA.text.slice(pos));
  const uniq = [...new Map(hits.map(h => [h.e.k, h.e])).values()];
  const byCat = Object.keys(MCAT)
    .map(c => [c, uniq.filter(e => e.c === c)])
    .filter(([, L]) => L.length);
  out.innerHTML = `<div class="card"><h3>${T(`${uniq.length} notion(s) repérée(s)`, `${uniq.length} concept(s) found`)}</h3><div class="ma-text">${html}</div>
    <p class="small muted">${T("Cliquez sur un terme surligné pour aller à sa fiche.", "Click a highlighted term to go to its sheet.")}</p></div>
    ${byCat.map(([c, L]) => `<div class="card"><h2>${esc(maL(MCAT[c]))}</h2><div class="ma-grid">${L.map(maCard).join("")}</div></div>`).join("")}`;
  $$("[data-mak]", out).forEach(
    b =>
      (b.onclick = () => {
        const el = $("#ma-" + b.dataset.mak);
        if (el) {
          el.scrollIntoView({ block: "center" });
          el.classList.add("flash");
          setTimeout(() => el.classList.remove("flash"), 1200);
        }
      })
  );
  $$("[data-makb]", out).forEach(b => (b.onclick = () => kbOpen(b.dataset.makb)));
}
