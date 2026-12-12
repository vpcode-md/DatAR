// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Paramètres de l'application (onglet « Paramètres ») : thème clair ou sombre, langue, réglages d'analyse,
   accès à un LLM par clé API (Claude, ou tout service compatible OpenAI, y compris un serveur local),
   avertissement et conditions d'utilisation (affiché au premier lancement), à propos.
   Les fonctions qui utilisent un LLM n'apparaissent que lorsque la clé a été vérifiée.
   Sans clé vérifiée, l'application ne fait aucune connexion réseau.
   ===================================================================== */
const DATAR_VERSION_LABEL = "DatAR — Données, Analyse et Recherche";
/** Textes des licences des bibliothèques intégrées : remplacé à la construction (build.py, audit L-05). */
const TP_LICENCES = null; /*TP_LICENCES*/
const APPCFG_KEY = "datar.parametres.v1",
  APPKEY_KEY = "datar.cle.v1",
  DISCLAIMER_VERSION = "2026-11-29";
const APPCFG = { theme: "clair", lang: "", disclaimer: "", llm: { provider: "anthropic", url: "", model: "", remember: false } };
const lsGet = k => {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch (e) {
    /* stockage indisponible */
  }
};
function appcfgLoad() {
  try {
    const s = JSON.parse(lsGet(APPCFG_KEY) || "{}");
    Object.assign(APPCFG, s, { llm: { ...APPCFG.llm, ...(s.llm || {}) } });
  } catch (e) {}
  if (isLang(APPCFG.lang))
    SET.lang =
      APPCFG.lang; /* clé API : jamais dans localStorage, que tout fichier HTML local peut lire dans Chrome (audit S-01, 11/12/2026) ; gardée pour l'onglet seulement (sessionStorage) */
  const old = lsGet(APPKEY_KEY);
  if (old) {
    try {
      sessionStorage.setItem(APPKEY_KEY, old);
    } catch (e) {}
    lsSet(APPKEY_KEY, null);
  }
  if (APPCFG.llm.remember) {
    try {
      LLM.key = sessionStorage.getItem(APPKEY_KEY) || "";
    } catch (e) {
      LLM.key = "";
    }
  }
}
function appcfgSave() {
  lsSet(APPCFG_KEY, JSON.stringify(APPCFG));
  lsSet(APPKEY_KEY, null);
  try {
    if (APPCFG.llm.remember && LLM.key) sessionStorage.setItem(APPKEY_KEY, LLM.key);
    else sessionStorage.removeItem(APPKEY_KEY);
  } catch (e) {
    /* stockage indisponible */
  }
}

/* ---------- Client LLM (aucun appel tant que l'utilisateur n'a pas demandé la vérification) ---------- */
const LLM_PROVIDERS = () => ({
  anthropic: { lab: "Claude (Anthropic)", url: "https://api.anthropic.com" },
  openai: {
    lab: T("Compatible OpenAI (OpenAI, Mistral, serveur local…)", "OpenAI-compatible (OpenAI, Mistral, local server…)"),
    url: "https://api.openai.com/v1"
  }
});
const LLM = {
  key: "",
  ok: false,
  models: [],
  checkedAt: "",
  error: "",
  busy: false,
  base() {
    const p = LLM_PROVIDERS()[APPCFG.llm.provider] || LLM_PROVIDERS().anthropic;
    return String(APPCFG.llm.url || p.url).replace(/\/+$/, "");
  },
  headers() {
    return APPCFG.llm.provider === "anthropic"
      ? {
          "x-api-key": LLM.key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
          "content-type": "application/json"
        }
      : { ...(LLM.key ? { authorization: "Bearer " + LLM.key } : {}), "content-type": "application/json" };
  },
  /** Vérifie l'adresse et la clé en demandant la liste des modèles. */
  async validate() {
    LLM.ok = false;
    LLM.error = "";
    LLM.busy = true;
    llmBind();
    try {
      const u = LLM.base();
      if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u + "/"))
        throw new Error(
          T(
            "adresse refusée : https:// obligatoire (ou http://localhost pour un serveur local)",
            "URL refused: https:// required (or http://localhost)"
          )
        );
      const r = await fetch(u + (APPCFG.llm.provider === "anthropic" ? "/v1/models" : "/models"), { headers: LLM.headers() });
      if (!r.ok) throw new Error(`HTTP ${r.status}${r.status === 401 || r.status === 403 ? T(" : clé refusée", " : key refused") : ""}`);
      const j = await r.json();
      LLM.models = ((j && j.data) || []).map(m => m.id || m.name).filter(Boolean);
      if (!APPCFG.llm.model && LLM.models.length) APPCFG.llm.model = LLM.models[0];
      if (!APPCFG.llm.model) throw new Error(T("aucun modèle disponible : indiquez son nom", "no model available: enter its name"));
      LLM.ok = true;
      LLM.checkedAt = nowISO();
    } catch (e) {
      LLM.error = String((e && e.message) || e);
    } finally {
      LLM.busy = false;
      llmBind();
    }
    return LLM.ok;
  },
  /** Une question, une réponse texte. TOUT envoi passe ici : garde-fou imposé (llmGuard) avant la moindre connexion.
   *  o.noData = true seulement pour un envoi qui ne contient aucune donnée du projet (terme de méthodologie) ; il est tout de même nettoyé. */
  async chat(system, user, maxTokens = 1200, o = {}) {
    if (!LLM.ok) throw new Error(T("LLM non vérifié", "LLM not verified"));
    user = llmGuard(user, o);
    system = llmScrub(system);
    const u = LLM.base();
    if (APPCFG.llm.provider === "anthropic") {
      const r = await fetch(u + "/v1/messages", {
        method: "POST",
        headers: LLM.headers(),
        body: JSON.stringify({ model: APPCFG.llm.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] })
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      return (j.content || [])
        .filter(c => c.type === "text")
        .map(c => c.text)
        .join("\n")
        .trim();
    }
    const r = await fetch(u + "/chat/completions", {
      method: "POST",
      headers: LLM.headers(),
      body: JSON.stringify({
        model: APPCFG.llm.model,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user }
        ]
      })
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return String(((j.choices || [])[0] || {}).message?.content || "").trim();
  }
};
const llmOn = () => LLM.ok;
/* ---------- Garde-fou de confidentialité des envois au LLM (05/12/2026) ----------
   1. Dès qu'un projet est chargé, un envoi est considéré comme contenant des données du projet, sauf déclaration contraire
      (o.noData) : il est REFUSÉ tant que la pseudonymisation renforcée n'est pas appliquée aux données actuelles.
   2. Tout texte envoyé, quel qu'il soit, est nettoyé : valeurs des colonnes identifiantes de toutes les tables (clé, identifiants,
      noms, NIR, téléphones, courriels détectés), dates complètes, courriels, numéros de téléphone, NIR et longues suites de chiffres.
   3. Chaque envoi est journalisé (taille, nombre de masquages), sans son contenu. */
let LLM_IDS = null,
  LLM_IDSIG = "";
function llmIdSet() {
  const sig = typeof anonSig === "function" && P.loaded ? anonSig() + "|" + P.log.length : "";
  if (LLM_IDS && sig === LLM_IDSIG) return LLM_IDS;
  const S = new Set();
  if (P.loaded)
    for (const n of P.order) {
      const t = P.tables[n];
      for (const c of t.cols) {
        let id = false;
        try {
          id = c === P.cle || nature(n, c) === "id" || !!detectIdent({ ...t, name: n }, c);
        } catch (e) {
          id = c === P.cle;
        }
        if (id)
          for (const r of t.rows) {
            const v = r[c];
            if (isMissing(v)) continue;
            const x = String(v).trim().toLowerCase();
            if (x.length >= 3) S.add(x);
            x.split(/[\s,;]+/).forEach(w => {
              if (w.length >= 3 && !/^\d{1,4}$/.test(w)) S.add(w);
            });
          }
      }
    }
  LLM_IDS = S;
  LLM_IDSIG = sig;
  return S;
}
function llmScrub(text) {
  let n = 0;
  const ids = llmIdSet();
  let s = String(text ?? "");
  const rep = (re, tag) => {
    s = s.replace(re, () => {
      n++;
      return tag;
    });
  };
  rep(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[COURRIEL]");
  rep(/\b[12][\s.]?\d{2}[\s.]?\d{2}[\s.]?(\d{2}|2[AB])[\s.]?\d{3}[\s.]?\d{3}([\s.]?\d{2})?\b/gi, "[NIR]");
  rep(/(\+33[\s.]?|\b0)[1-9]([\s.-]?\d{2}){4}\b/g, "[TÉLÉPHONE]");
  rep(/\b\d{1,2}[\/.-]\d{1,2}[\/.-](\d{4}|\d{2})\b|\b\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?\b/g, "[DATE]");
  rep(/\b\d{6,}\b/g, "[NUMÉRO]");
  if (ids.size)
    s = s.replace(/[\p{L}\p{N}][\p{L}\p{N}_.'’-]*/gu, w => {
      const k = w.toLowerCase();
      if (ids.has(k) && !/^\d+([.,]\d+)?$/.test(k)) {
        n++;
        return "[ID]";
      }
      return w;
    });
  llmScrub.last = n;
  return s;
}
function llmGuard(user, o = {}) {
  if (P.loaded && !o.noData && !anonReady())
    throw new Error(
      T(
        "envoi refusé : les données du projet ne partent vers un LLM qu'après la pseudonymisation renforcée des données actuelles (onglet Pseudonymisation, étape « Renforcer »).",
        "sending refused: project data go to an LLM only after reinforced pseudonymisation of the current data."
      )
    );
  const out = llmScrub(user);
  const k = llmScrub.last || 0;
  if (P.loaded)
    P.log.push({
      Date: nowISO(),
      Table: "—",
      Cle: "—",
      Variable: "(envoi LLM)",
      Ancienne_valeur: "",
      Nouvelle_valeur: `${out.length} caractères${k ? `, ${k} élément(s) masqué(s)` : ""}`,
      Source: o.noData ? "LLM (sans données du projet)" : "LLM (données pseudonymisées)",
      Note: `${APPCFG.llm.provider} ${APPCFG.llm.model}`
    });
  return out;
}
const LLM_SYS = () =>
  T(
    "Tu assistes un médecin chercheur qui analyse des données de recherche clinique avec l'application DatAR. Réponds en français, de façon précise et concise. N'invente jamais de résultat chiffré : si une information manque, dis-le.",
    "You assist a physician researcher analysing clinical research data with the DatAR application. Answer in English, precisely and concisely. Never invent numerical results: say so if information is missing."
  );
/** Branche ou retire les fonctions LLM dans l'interface. */
function llmBind() {
  if (LLM.ok)
    window.DATAR_AI = {
      connected: true,
      legend: async o =>
        LLM.chat(
          LLM_SYS(),
          T(
            "Rédige une légende d'une à trois phrases, au style d'un article médical, pour ce ",
            "Write a one-to-three sentence caption, in medical-journal style, for this "
          ) +
            (o.type === "table" ? T("tableau", "table") : T("figure", "figure")) +
            T(
              ". Ne donne aucune interprétation causale ni chiffre absent des données.\n\n",
              ". Give no causal interpretation and no number not shown.\n\n"
            ) +
            JSON.stringify(o).slice(0, 12000),
          400
        )
    };
  else if (window.DATAR_AI) delete window.DATAR_AI;
  try {
    buildNav();
    updateNav();
    applyHeader();
  } catch (e) {
    /* démarrage */
  }
}

/* ---------- Thème et en-tête ---------- */
function applyTheme() {
  document.documentElement.classList.toggle("dark", APPCFG.theme === "sombre");
}
function applyHeader() {
  const tg = $("#hd-tag");
  if (tg) tg.textContent = T("Données, Analyse et Recherche", "Data, Analysis & Research");
  const n = $("#hd-net");
  if (!n) return;
  if (n.dataset.hosted === "1") {
    n.textContent = T("version hébergée · données traitées sur ce poste", "hosted version · data processed on this computer");
    return;
  } /* la limite de l'OCR est expliquée dans Saisie assistée, là où on le demande */
  n.textContent = LLM.ok
    ? T(
        "Fonctionne sans Internet · LLM activé : seules ses requêtes utilisent Internet",
        "Works without Internet · LLM on: only its requests use the Internet"
      )
    : T("Fonctionne sans Internet · données traitées sur ce poste", "Works without Internet · data processed on this computer");
  document.documentElement.lang = SET.lang;
}

/* ---------- Avertissement ---------- */
function disclaimerHTML() {
  return T(
    `<p><b>DatAR est un outil d'analyse de données à but non lucratif, destiné à la recherche clinique et à l'évaluation des soins.</b> Il est conçu pour être installé sur les ordinateurs des services de soins afin de faciliter l'exploitation des données médicales dans un but altruiste et éthique : mieux comprendre les phénomènes cliniques pour améliorer les soins. Il ne génère aucun revenu.</p>
  <ol><li><b>Responsabilité des données.</b> Les données traitées avec DatAR, en particulier lorsqu'elles sont d'origine médicale, restent sous la seule responsabilité de l'utilisateur et de son établissement (responsable de traitement). L'utilisateur veille au respect du RGPD et de la loi Informatique et Libertés, des formalités requises (méthodologies de référence, autorisations), de l'information des patients et des règles de son établissement (délégué à la protection des données, sécurité des systèmes d'information).</li>
  <li><b>Aucune responsabilité du développeur.</b> Le développeur ne peut en aucun cas être tenu responsable d'une fuite, d'une perte, d'une divulgation ou d'un usage inapproprié des données, ni des conséquences d'une erreur de manipulation ou d'une décision prise à partir des résultats, dans les limites permises par la loi.</li>
  <li><b>Usages interdits.</b> DatAR ne doit jamais servir à participer à une fuite de données, ni à extraire, transférer, divulguer, vendre ou ré-identifier des données de santé. Sa seule finalité est la meilleure compréhension des phénomènes cliniques pour améliorer les soins.</li>
  <li><b>Traitement local.</b> Les données sont traitées dans le navigateur, sur ce poste ; rien n'est envoyé sur Internet. Seule exception : un LLM que l'utilisateur choisit d'activer avec sa propre clé API ; seules les informations transmises par les fonctions LLM quittent alors le poste, sous sa responsabilité, et les fonctions qui exploitent la base exigent d'abord la pseudonymisation renforcée. Vérifiez le cadre contractuel du service (conservation des données, hébergement de données de santé).</li>
  <li><b>Pas un dispositif médical.</b> DatAR est un outil de recherche et de statistique. Ses scores, modèles et calculateurs sont indicatifs et ne doivent pas fonder seuls une décision diagnostique ou thérapeutique individuelle.</li>
  <li><b>Aucune garantie.</b> Le logiciel est fourni « en l'état », sans garantie d'exactitude ni d'adéquation à un usage particulier. Les résultats, textes et scripts produits doivent être vérifiés et relus par l'utilisateur, idéalement avec un méthodologiste.</li>
  <li><b>Sécurité du poste.</b> Verrouillez la session, enregistrez les exports uniquement sur les espaces sécurisés de l'établissement et supprimez ceux qui ne sont plus utiles.</li>
  <li><b>Licence.</b> DatAR est un logiciel libre distribué sous la Licence publique de l'Union européenne (EUPL 1.2), dont les clauses de garantie et de responsabilité s'appliquent.</li></ol>`,
    `<p><b>DatAR is a non-profit data analysis tool for clinical research and care evaluation.</b> It was designed to be installed on computers available in care units, to make the analysis of medical data easier for altruistic and ethical purposes: a better understanding of clinical phenomena in order to improve care. It generates no income.</p>
  <ol><li><b>Responsibility for the data.</b> Data processed with DatAR, in particular data of medical origin, remain under the sole responsibility of the user and of their institution (data controller). The user ensures compliance with the GDPR and national law, with the required authorisations or reference methodologies, with patient information, and with the rules of their institution (data protection officer, information security).</li>
  <li><b>No liability of the developer.</b> Under no circumstances can the developer be held liable for any leak, loss, disclosure or misuse of data, nor for the consequences of handling errors or of decisions taken on the basis of the results, within the limits allowed by law.</li>
  <li><b>Prohibited uses.</b> DatAR must never be used to take part in a data leak, nor to extract, transfer, disclose, sell or re-identify health data. Its sole purpose is a better understanding of clinical phenomena to improve care.</li>
  <li><b>Local processing.</b> Data are processed in the browser on this computer; nothing is sent over the Internet. The only exception is an LLM that the user chooses to enable with their own API key: only the information sent by the LLM functions then leaves the computer, under the user's responsibility; functions that use the database require the reinforced pseudonymisation first. Check the contractual framework of the service (data retention, hosting of health data).</li>
  <li><b>Not a medical device.</b> DatAR is a research and statistics tool. Its scores, models and calculators are indicative and must not be used alone for an individual diagnostic or therapeutic decision.</li>
  <li><b>No warranty.</b> The software is provided "as is", without warranty of accuracy or fitness for a purpose. Results, generated texts and scripts must be checked and reviewed by the user, ideally with a methodologist.</li>
  <li><b>Security of the workstation.</b> Lock the session, store exports only on the secure spaces of the institution, and delete exports that are no longer needed.</li>
  <li><b>Licence.</b> DatAR is open-source software distributed under the European Union Public Licence (EUPL 1.2), whose warranty and liability clauses apply.</li></ol>`
  );
}
async function showDisclaimer(first) {
  const v = await modal(
    T("Avertissement et conditions d'utilisation", "Disclaimer and terms of use"),
    disclaimerHTML() +
      (first
        ? `<p class="small muted">${T("Ce message s'affiche au premier lancement ; il reste consultable dans Paramètres et dans l'Aide.", "Shown at first launch; available again in Settings and Help.")}</p>`
        : ""),
    [{ label: first ? T("J'ai lu et j'accepte", "I have read and accept") : T("Fermer", "Close"), value: "ok", primary: true }],
    { wide: true }
  );
  if (first && v === "ok") {
    APPCFG.disclaimer = DISCLAIMER_VERSION;
    appcfgSave();
  }
}

/* ---------- Onglet Paramètres ---------- */
function renderParams() {
  const host = $("#v-params");
  const L = APPCFG.llm;
  const PR = LLM_PROVIDERS();
  const s = SET;
  /* Présentation : sections groupées, une ligne par réglage (libellé et aide à gauche, contrôle à droite), portée de l'enregistrement indiquée.
     Les identifiants des contrôles (pm-*, st-*) sont inchangés : bindSettings() et les tests les utilisent. */
  const BRW = `<span class="set-scope" title="${T("Gardé dans ce navigateur, pour tous les projets", "Kept in this browser, for all projects")}">${T("Ce navigateur", "This browser")}</span>`;
  const PRJ = `<span class="set-scope prj" title="${T("Enregistré dans le classeur du projet et repris à sa réouverture", "Saved in the project workbook and restored when it is reopened")}">${T("Avec le projet", "With the project")}</span>`;
  const row = (id, lab, help, ctl) =>
    `<div class="set-row"><div class="set-lab"><label${id ? ` for="${id}"` : ""}>${lab}</label>${help ? `<p class="set-help">${help}</p>` : ""}</div><div class="set-ctl">${ctl}</div></div>`;
  const opt = (v, cur, lab) => `<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${lab}</option>`;
  const sw = (PAL[s.palette] || PAL.cvd)
    .slice(0, 6)
    .map(c => `<i style="background:${c}"></i>`)
    .join("");
  const st = LLM.ok
    ? `<span class="pill ok">${T(`Activé — clé vérifiée le ${esc(LLM.checkedAt)}`, `On — key verified on ${esc(LLM.checkedAt)}`)}</span>`
    : LLM.error
      ? `<span class="pill err">${esc(T("Échec : ", "Failed: ") + LLM.error)}</span>`
      : `<span class="pill muted">${T("Inactif : aucune connexion", "Off: no connection")}</span>`;
  host.innerHTML = `<div class="set-wrap">
  <div class="set-top"><h1>${T("Paramètres", "Settings")}</h1>
    <p class="lead">${T("DatAR fonctionne sans Internet ; seul un LLM, si vous l'activez avec votre clé, utilise une connexion. Une étiquette indique où chaque section est gardée :", "DatAR works without the Internet; only an LLM you enable with your key uses a connection. A label shows where each section is kept:")}<br>${BRW} ${T("pour tous vos projets, dans ce navigateur ;", "for all your projects, in this browser;")} ${PRJ} ${T("dans le classeur complet, repris à sa réouverture.", "in the full workbook, restored when it is reopened.")}</p>
    <nav class="set-toc" aria-label="${T("Sections des paramètres", "Settings sections")}">${[
      ["set-app", T("Apparence", "Appearance")],
      ["set-stat", T("Analyses", "Analyses")],
      ["set-fig", T("Figures et exports", "Figures and exports")],
      ["set-priv", T("Confidentialité", "Privacy")],
      ["set-llm", "LLM"],
      ["set-about", T("À propos", "About")]
    ]
      .map(([k, l]) => `<a href="#${k}" data-sett="${k}">${l}</a>`)
      .join("")}</nav></div>

  <section class="card set-card" id="set-app"><div class="set-h"><h2>${T("Apparence et langue", "Appearance and language")}</h2>${BRW}</div>
    ${row(
      "",
      T("Thème", "Theme"),
      T("Les figures gardent un fond blanc, prêt pour une publication.", "Figures keep a white background, ready for publication."),
      `<div class="set-seg pm-th" role="radiogroup" aria-label="${T("Thème", "Theme")}">${[
        ["clair", T("Clair", "Light"), "☀"],
        ["sombre", T("Sombre", "Dark"), "☾"]
      ]
        .map(([v, l, ic]) => {
          const on = (APPCFG.theme === "sombre") === (v === "sombre");
          return `<label class="seg-opt${on ? " on" : ""}"><input type="radio" class="seg-in" name="pm-th" value="${v}" ${on ? "checked" : ""}><span aria-hidden="true" class="seg-ic">${ic}</span><span>${l}</span></label>`;
        })
        .join("")}</div>`
    )}
    ${row("pm-lang", T("Langue", "Language"), T("Interface, tableaux, figures, textes Méthodes et Résultats, scripts.", "Interface, tables, figures, Methods and Results texts, scripts."), `<select id="pm-lang">${LANGS.map(([v, l]) => opt(v, s.lang, l)).join("")}</select>`)}</section>

  <section class="card set-card" id="set-stat"><div class="set-h"><h2>${T("Analyses statistiques", "Statistical analyses")}</h2>${PRJ}</div>
    ${row(
      "st-welch",
      T("Comparaison de moyennes", "Comparison of means"),
      T(
        "« Welch toujours » (réglage par défaut des nouveaux projets) ne suppose jamais l'égalité des variances, et évite de choisir le test d'après un test préalable. « Automatique » : Student ou ANOVA si les variances sont jugées homogènes (test de Levene), Welch sinon. Un projet enregistré garde son réglage.",
        "« Always Welch » (default for new projects) never assumes equal variances. Automatic: Student or ANOVA if variances are homogeneous (Levene), otherwise Welch."
      ),
      `<select id="st-welch">${opt("0", s.welch ? "1" : "0", T("Automatique (Levene)", "Automatic (Levene)"))}${opt("1", s.welch ? "1" : "0", T("Welch toujours", "Always Welch"))}</select>`
    )}
    ${row("st-alpha", T("Seuil de significativité α", "Significance level α"), T("Une valeur de p inférieure à α est jugée significative (0,05 par défaut ; entre 0,001 et 0,2).", "P below α is deemed significant (0.05 by default)."), `<input id="st-alpha" type="number" step="0.01" min="0.001" max="0.2" value="${s.alpha}" class="set-num">`)}
    ${row("st-dec", T("Décimales", "Decimals"), T("Moyennes, médianes et écarts-types des tableaux (0 à 4). Les p et les rapports gardent leurs propres règles d'arrondi.", "Means, medians and SDs in tables (0 to 4)."), `<input id="st-dec" type="number" min="0" max="4" value="${s.dec}" class="set-num">`)}
    ${row("st-smd", T("Différence standardisée (DMS)", "Standardised difference (SMD)"), T("Ajoute la DMS aux tableaux descriptifs à deux groupes (utile en observationnel, avant un score de propension).", "Adds the SMD to two-group descriptive tables."), `<select id="st-smd">${opt("0", s.smd ? "1" : "0", T("Non", "No"))}${opt("1", s.smd ? "1" : "0", T("Oui", "Yes"))}</select>`)}</section>

  <section class="card set-card" id="set-fig"><div class="set-h"><h2>${T("Figures et exports", "Figures and exports")}</h2>${PRJ}</div>
    ${row("st-pal", T("Palette des figures", "Figure palette"), `<span class="set-sw" aria-hidden="true">${sw}</span>`, `<select id="st-pal">${opt("cvd", s.palette, T("Lisible par les daltoniens", "Colour-blind safe"))}${opt("gray", s.palette, T("Niveaux de gris (impression)", "Greyscale (print)"))}</select>`)}
    ${row("st-font", T("Police des exports", "Export font"), `<span class="set-font" style="font-family:'${esc(s.font)}'">${T("Tableau 1. Caractéristiques des patients", "Table 1. Patient characteristics")}</span>`, `<select id="st-font">${["Arial", "Helvetica", "Times New Roman", "Calibri"].map(f => opt(f, s.font, f)).join("")}</select>`)}
    ${row("st-sep", T("Séparateur des CSV", "CSV separator"), T("« ; » pour Excel en français, « , » pour les logiciels anglophones et R / Python par défaut.", "“;” for French Excel, “,” for English software."), `<select id="st-sep">${opt(";", s.csvSep, T("; (Excel français)", "; (French Excel)"))}${opt(",", s.csvSep, ", (international)")}${opt("\t", s.csvSep, T("tabulation", "tab"))}</select>`)}</section>

  <section class="card set-card" id="set-priv"><div class="set-h"><h2>${T("Confidentialité", "Privacy")}</h2>${PRJ}</div>
    ${row("st-reg", T("Mémoriser les fiches projet", "Remember project sheets"), T("Garde dans ce navigateur la liste des projets et leur fiche (titre, objectifs, plan) pour « Mes projets ». Aucune donnée de patient n'y est écrite.", "Keeps project sheets in this browser for “My projects”. No patient data."), `<select id="st-reg">${opt("1", s.registre === false ? "0" : "1", T("Oui", "Yes"))}${opt("0", s.registre === false ? "0" : "1", T("Non", "No"))}</select>`)}
    <p class="set-note">${T("Le traitement des données a lieu entièrement dans ce navigateur : aucun fichier n'est envoyé. La sauvegarde de session de chaque projet se règle dans « Mes projets ».", "All processing happens in this browser: no file is sent. Session backup is set per project in “My projects”.")}</p></section>

  <section class="card set-card" id="set-llm"><div class="set-h"><h2>${T("Accès à un LLM", "Access to an LLM")} <span class="muted set-opt">${T("facultatif", "optional")}</span></h2>${BRW}</div>
    <div class="set-status"><span>${T("État", "Status")}</span><span id="pm-st" role="status">${st}</span></div>
    <p class="set-help">${T("Avec une clé API vérifiée apparaissent : légendes proposées, explication des termes inconnus de l'analyseur de méthodes, assistant d'analyse. L'assistant, qui exploite la base, n'est accessible qu'après la pseudonymisation renforcée. Tant que la clé n'est pas vérifiée, ces fonctions restent cachées et aucune connexion n'est faite.", "With a verified API key, helper functions appear. The analysis assistant requires the reinforced pseudonymisation first. Without a verified key, nothing is shown and no connection is made.")}</p>
    <div class="set-grid">
      <label>${T("Service", "Service")}<select id="pm-pv">${Object.entries(PR)
        .map(([k, p]) => `<option value="${k}" ${k === L.provider ? "selected" : ""}>${esc(p.lab)}</option>`)
        .join("")}</select></label>
      <label>${T("Adresse de l'API", "API URL")}<input id="pm-url" value="${esc(L.url)}" placeholder="${esc((PR[L.provider] || PR.anthropic).url)}"></label>
      <label>${T("Clé API", "API key")}<input id="pm-key" type="password" autocomplete="off" value="${esc(LLM.key)}"></label>
      <label>${T("Modèle", "Model")}<input id="pm-mod" list="pm-mods" value="${esc(L.model)}" placeholder="${T("rempli après vérification", "filled after checking")}"><datalist id="pm-mods">${LLM.models.map(m => `<option value="${esc(m)}">`).join("")}</datalist></label></div>
    <label class="chk set-chk"><input type="checkbox" id="pm-rem" ${L.remember ? "checked" : ""}> ${T("Garder la clé si la page est rechargée dans cet onglet (elle n'est jamais enregistrée sur le disque et disparaît à la fermeture de l'onglet)", "Keep the key if this tab is reloaded (never written to disk; forgotten when the tab closes)")}</label>
    <div class="res-bar"><button class="btn pri" id="pm-chk" ${LLM.busy ? "disabled" : ""}>${T("Vérifier la clé", "Check the key")}</button>${LLM.ok ? `<button class="btn" id="pm-off">${T("Désactiver le LLM", "Turn the LLM off")}</button>` : ""}</div>
    <p class="set-note">${T("La clé n'est jamais écrite dans le projet ni dans les exports. Pour un serveur local (Ollama, LM Studio…), choisissez « Compatible OpenAI » et une adresse http://localhost:port/v1.", "The key is never written in the project or exports. For a local server (Ollama, LM Studio…), choose OpenAI-compatible and http://localhost:port/v1.")}</p></section>

  <section class="card set-card" id="set-about"><div class="set-h"><h2>${T("À propos", "About")}</h2></div>
    <p><b>DatAR — ${esc(T("Données, Analyse et Recherche", "Data, Analysis & Research"))}</b> — ${T("version", "version")} ${esc(DATALAB_VERSION)} — Dr Vincent Pey.</p>
    <p class="set-help">${T("Logiciel libre (licence EUPL 1.2), à but non lucratif. Fonctionne sans Internet, sous Windows, macOS et Linux, dans Chrome, Edge ou Firefox.", "Free software (EUPL 1.2), non-profit. Works without the Internet on Windows, macOS and Linux, in Chrome, Edge or Firefox.")}</p>
    ${TP_LICENCES ? `<details class="set-help"><summary>${T(`Licences des bibliothèques intégrées (${TP_LICENCES.length})`, `Licences of the bundled libraries (${TP_LICENCES.length})`)}</summary>${TP_LICENCES.map(l => `<details><summary>${esc(l.nom)} ${esc(l.version)} — ${esc(l.licence)}</summary><pre class="code" tabindex="0" style="white-space:pre-wrap;max-height:240px;overflow:auto">${esc(l.texte || "")}</pre></details>`).join("")}</details>` : ""}
    <div class="res-bar"><button class="btn" id="pm-errlog">${T(`Exporter le journal technique (${ERRLOG.length} erreur(s))`, `Export the technical log (${ERRLOG.length} error(s))`)}</button></div>
    <p class="set-help">${T("Pour une demande d'assistance : version, navigateur et erreurs survenues depuis l'ouverture de la page. Relisez-le avant de l'envoyer : un message d'erreur peut citer un nom de fichier ou de colonne.", "For a support request: version, browser and errors since the page was opened. Review it before sending.")}</p>
    <div class="res-bar"><button class="btn" id="pm-disc">${T("Lire l'avertissement et les conditions d'utilisation", "Read the disclaimer and terms of use")}</button>${APPCFG.disclaimer ? `<span class="pill ok">${T(`Accepté le ${esc(APPCFG.disclaimer)}`, `Accepted (${esc(APPCFG.disclaimer)})`)}</span>` : ""}</div></section>
  </div>`;
  $$("input[name=pm-th]", host).forEach(
    r =>
      (r.onchange = e => {
        APPCFG.theme = e.target.value;
        appcfgSave();
        applyTheme();
        $$(".pm-th .seg-opt", host).forEach(l => l.classList.toggle("on", $("input", l).checked));
      })
  );
  $("#pm-lang").onchange = e => {
    SET.lang = e.target.value;
    APPCFG.lang = SET.lang;
    appcfgSave();
    buildNav();
    applyHeader();
    renderCurrent();
  };
  bindSettings();
  const el = $("#pm-errlog", host);
  if (el)
    el.onclick = () =>
      download(
        `DatAR_journal_technique_${nowISO().slice(0, 10)}.json`,
        JSON.stringify(
          { application: "DatAR " + DATALAB_VERSION, date: nowISO(), navigateur: navigator.userAgent, langue: SET.lang, erreurs: ERRLOG },
          null,
          1
        ),
        "application/json"
      );
  /* aperçus : palette et police mis à jour sans quitter l'écran */
  ["st-pal", "st-font"].forEach(id => {
    const e = $("#" + id, host);
    const f = e.onchange;
    e.onchange = () => {
      if (f) f();
      renderParams();
      const n = $("#" + id);
      if (n) n.focus();
    };
  });
  $$("[data-sett]", host).forEach(
    a =>
      (a.onclick = e => {
        e.preventDefault();
        const t = $("#" + a.dataset.sett, host);
        if (t) {
          t.scrollIntoView({ behavior: "smooth", block: "start" });
          const h = $("h2", t);
          if (h) {
            h.tabIndex = -1;
            h.focus({ preventScroll: true });
          }
        }
      })
  );
  const inval = () => {
    if (LLM.ok) {
      LLM.ok = false;
      llmBind();
    }
  };
  $("#pm-pv").onchange = e => {
    APPCFG.llm.provider = e.target.value;
    APPCFG.llm.url = "";
    APPCFG.llm.model = "";
    LLM.models = [];
    inval();
    appcfgSave();
    renderParams();
  };
  $("#pm-url").onchange = e => {
    APPCFG.llm.url = e.target.value.trim();
    inval();
    appcfgSave();
  };
  $("#pm-mod").onchange = e => {
    APPCFG.llm.model = e.target.value.trim();
    appcfgSave();
  };
  $("#pm-key").onchange = e => {
    LLM.key = e.target.value.trim();
    inval();
    appcfgSave();
  };
  $("#pm-rem").onchange = e => {
    APPCFG.llm.remember = e.target.checked;
    appcfgSave();
  };
  $("#pm-chk").onclick = async () => {
    LLM.key = $("#pm-key").value.trim();
    APPCFG.llm.url = $("#pm-url").value.trim();
    APPCFG.llm.model = $("#pm-mod").value.trim();
    appcfgSave();
    $("#pm-st").innerHTML = `<span class="pill muted">${T("Vérification…", "Checking…")}</span>`;
    const ok = await LLM.validate();
    appcfgSave();
    toast(
      ok
        ? T("Clé vérifiée : fonctions LLM activées.", "Key verified: LLM functions on.")
        : T("Vérification impossible : ", "Check failed: ") + LLM.error,
      ok ? "ok" : "err",
      7000
    );
    renderParams();
  };
  const off = $("#pm-off");
  if (off)
    off.onclick = () => {
      LLM.ok = false;
      llmBind();
      renderParams();
    };
  $("#pm-disc").onclick = () => showDisclaimer(false);
}

/* ---------- Assistant d'analyse (exploite la base : pseudonymisation renforcée obligatoire) ---------- */
function anonReady() {
  return !!(P.anon && P.anon.at && P.anon.sig === anonSig());
}
function assistantCardHTML() {
  if (!llmOn()) return "";
  if (!anonReady())
    return `<div class="card warnd"><h3>${T("Assistant d'analyse (LLM)", "Analysis assistant (LLM)")}</h3><p>${T("L'assistant exploite la base : il exige d'abord la <b>pseudonymisation renforcée</b> (onglet Pseudonymisation, étape « Renforcer »), appliquée aux données actuelles.", "The assistant uses the database: apply the <b>reinforced pseudonymisation</b> first (Pseudonymisation tab).")}</p><button class="btn sm" id="as-go">${T("Aller à la pseudonymisation", "Go to pseudonymisation")}</button></div>`;
  return `<div class="card"><h3>${T("Assistant d'analyse (LLM)", "Analysis assistant (LLM)")}</h3><p class="small muted">${T("Le LLM reçoit la fiche de structure (niveau 1 : aucune ligne de patient, petits effectifs masqués) et votre question ; il propose un plan ou du code que vous exécutez ici. Réponse à vérifier.", "The LLM receives the level-1 structure sheet (no patient row) and your question. Check the answer.")}</p>
    <textarea id="as-q" rows="3" style="width:100%" placeholder="${T("Ex. : quelles analyses pour comparer la mortalité selon la stratégie, en tenant compte de la gravité ?", "E.g. which analyses to compare mortality by strategy, accounting for severity?")}"></textarea>
    <div class="res-bar"><button class="btn pri sm" id="as-send">${T("Envoyer au LLM", "Send to the LLM")}</button></div><div id="as-out" aria-live="polite"></div></div>`;
}
function bindAssistant(host) {
  const g = $("#as-go", host);
  if (g) g.onclick = () => go("pseudo");
  const b = $("#as-send", host);
  if (!b) return;
  b.onclick = async () => {
    const q = $("#as-q").value.trim();
    if (!q) return;
    if (!anonReady()) {
      toast(
        T(
          "Les données ont changé depuis la pseudonymisation renforcée : appliquez-la de nouveau avant l'envoi.",
          "Data changed since the reinforced pseudonymisation: apply it again."
        ),
        "warn"
      );
      go("pseudo");
      return;
    }
    const md = apiLevel1Text();
    const out = $("#as-out");
    out.innerHTML = `<p role="status">${T("Envoi…", "Sending…")}</p>`;
    try {
      const a = await LLM.chat(LLM_SYS(), md + "\n\n" + T("Question : ", "Question: ") + q, 1500);
      out.innerHTML = `<pre class="code" tabindex="0" style="white-space:pre-wrap">${esc(a)}</pre><p class="small muted">${T("Réponse générée par un LLM, à vérifier ; aucun résultat ne doit être repris sans être recalculé ici.", "LLM answer, to be checked.")}</p>`;
      P.log.push({
        Date: nowISO(),
        Table: APIM.table || P.cible,
        Cle: "—",
        Variable: "—",
        Ancienne_valeur: "",
        Nouvelle_valeur: "(fiche de structure envoyée au LLM)",
        Source: "Assistant LLM",
        Note: `${APPCFG.llm.provider} ${APPCFG.llm.model}`
      });
    } catch (e) {
      out.innerHTML = `<p class="pill err" role="alert">${esc(String(e.message || e))}</p>`;
    }
  };
}

/* ---------- Démarrage ---------- */
function discBanner() {
  const m = $("#main");
  if (!m || $("#disc-ban") || APPCFG.disclaimer === DISCLAIMER_VERSION) return;
  m.insertAdjacentHTML(
    "afterbegin",
    `<div id="disc-ban" class="card warnd" role="region" aria-label="${T("Avertissement", "Disclaimer")}"><b>${T("Avertissement.", "Disclaimer.")}</b> ${T("DatAR est un outil de recherche à but non lucratif. Les données traitées, en particulier médicales, restent sous la responsabilité de l'utilisateur et de son établissement ; le développeur ne peut être tenu responsable d'une fuite de données. DatAR ne doit jamais servir à une fuite de données, seulement à mieux comprendre les phénomènes cliniques pour améliorer les soins.", "DatAR is a non-profit research tool. Processed data, in particular medical data, remain the responsibility of the user and their institution; the developer cannot be held liable for any data leak. DatAR must never be used to leak data, only to better understand clinical phenomena to improve care.")}
    <div class="res-bar"><button class="btn sm" id="disc-read">${T("Lire l'avertissement complet", "Read the full disclaimer")}</button><button class="btn pri sm" id="disc-ok">${T("J'ai lu et j'accepte", "I have read and accept")}</button></div></div>`
  );
  $("#disc-read").onclick = () => showDisclaimer(false);
  $("#disc-ok").onclick = () => {
    APPCFG.disclaimer = DISCLAIMER_VERSION;
    appcfgSave();
    $("#disc-ban").remove();
  };
}
function appInit() {
  appcfgLoad();
  applyTheme();
  applyHeader();
  discBanner();
}
