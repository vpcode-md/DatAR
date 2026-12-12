// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Pseudonymisation : détection des colonnes identifiantes, actions par
   colonne (code cohérent entre tables, suppression, généralisation,
   décalage des dates par individu, masquage dans le texte libre),
   table de correspondance séparée, indicateur de k-anonymat.
   NB : tant qu'une table de correspondance existe, il s'agit d'une
   pseudonymisation (RGPD, considérant 26), pas d'une anonymisation.
   ===================================================================== */
const PS = { plan: {}, prefix: "ID", shiftEntity: "", shiftDays: 30, qi: [] };
/* Détection sur l'intitulé normalisé (minuscules, sans accents, ponctuation → espaces) : « Date de naissance », « Né(e) le », « Nom patient », « Tél. »… */
const IDENT_RE = [
  [/(^| )(prenom|prenoms|firstname|first name|given name)( |$)/, "prenom"],
  [/(^| )(prescripteur|medecin|praticien|operateur|chirurgien|anesthesiste|infirmier|infirmiere|interne|soignant)( |$)/, "nom de soignant"],
  [/(^| )(ddn|naissance|ne le|nee le|ne e le|birth ?date|date of birth|dob|dateofbirth|birthday)( |$)/, "date de naissance"],
  [
    /^(nom|noms|name|surname|lastname|last name|patient name|nom prenom|identite|identite patient|nom patient|patient nom)( |$)|(^| )nom (de |d )?(naissance|usage|famille|patient|epouse|jeune fille|marital)( |$)/,
    "nom"
  ],
  [/^(patient|patiente|malade|sujet nom)$/, "identité du patient (nom ou numéro)"],
  [
    /(^| )(ipp|nip|nda|iep|mrn|lifetimenumber|encounternumber|patient id|id patient|numero (de )?(sejour|dossier|patient|venue)|num (sejour|dossier|patient)|n (sejour|dossier))( |$)/,
    "identifiant hospitalier"
  ],
  [/(^| )(nir|n secu|num secu|no secu|secu|insee|ssn|securite sociale|numero (de )?securite sociale|matricule)( |$)/, "NIR"],
  [/(^| )(adresse|address|rue|street|domicile|voie)( |$)/, "adresse"],
  [/(^| )(code postal|cp|zip|zipcode|postcode|postal code)( |$)/, "code postal"],
  [/(^| )(tel|telephone|phone|mobile|portable|gsm|fax)( |$)/, "téléphone"],
  [/(^| )(e ?mail|mail|courriel|adresse electronique)( |$)/, "courriel"],
  [/(^| )(ville|commune|city|lieu de naissance|localite)( |$)/, "commune"]
];
const identName = c =>
  norm(c)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const NIR_RE = /\b[12][\s.]?\d{2}[\s.]?(?:0[1-9]|1[0-2]|[2-9]\d)[\s.]?(?:\d{2}|2[AB])[\s.]?\d{3}[\s.]?\d{3}(?:[\s.]?\d{2})?\b/gi;
const PHONE_RE = /(?:\+33[\s.]?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g;
const MAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/g;
function detectIdent(t, c) {
  const nm = identName(c);
  for (const [re, kind] of IDENT_RE) if (re.test(nm)) return kind;
  const v = t.rows
    .map(r => r[c])
    .filter(x => !isMissing(x))
    .slice(0, 400)
    .map(String);
  if (!v.length) return c === P.cle ? "identifiant (clé de liaison)" : null;
  const share = re =>
    v.filter(x => {
      re.lastIndex = 0;
      return re.test(x);
    }).length / v.length;
  if (share(/^\s*[12][\s.]?\d{2}[\s.]?\d{2}[\s.]?(\d{2}|2[AB])[\s.]?\d{3}[\s.]?\d{3}([\s.]?\d{2})?\s*$/i) > 0.5) return "NIR probable";
  if (share(/^\s*(\+33[\s.]?|0)[1-9]([\s.-]?\d{2}){4}\s*$/) > 0.5) return "téléphone probable";
  if (share(/@/) > 0.5) return "courriel probable";
  const nat = nature(t.name, c);
  if ((nat === "texte" || nat === "nominale") && v.some(x => x.length > 40)) return "texte libre (à masquer)";
  if (c === P.cle || nat === "id") return "identifiant (clé de liaison)";
  // valeurs ressemblant à des noms propres : mots alphabétiques capitalisés, très variés
  const u = new Set(v).size;
  if (v.length >= 10 && u / v.length > 0.6 && share(/^[A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]+( [A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]+){0,3}$/) > 0.8)
    return "nom probable (à vérifier)";
  if (share(NIR_RE) > 0.2 || share(PHONE_RE) > 0.2 || share(MAIL_RE) > 0.2) return "texte libre (à masquer)";
  return null;
}
function renderPseudo() {
  const host = $("#v-pseudo");
  if (!P.loaded) {
    host.innerHTML = emptyState();
    return;
  }
  const cols = [];
  P.order.forEach(n =>
    P.tables[n].cols.forEach(c => {
      const k = n + "\u0001" + c;
      const det = detectIdent(P.tables[n], c);
      if (!(k in PS.plan))
        PS.plan[k] = det
          ? /date de naissance/.test(det)
            ? "annee"
            : /texte/.test(det)
              ? "masquer"
              : /identité du patient|nom probable/.test(det)
                ? "coder"
                : /nom|prenom|adresse|téléphone|courriel|NIR|soignant|commune|code postal/.test(det)
                  ? "supprimer"
                  : "coder"
          : "garder";
      cols.push({ n, c, det });
    })
  );
  const shown = cols.filter(x => x.det || PS.plan[x.n + "\u0001" + x.c] !== "garder");
  const ACT = {
    garder: T("Garder", "Keep"),
    coder: T("Remplacer par un code", "Replace by code"),
    supprimer: T("Supprimer la colonne", "Drop column"),
    annee: T("Généraliser : année seule", "Generalise: year only"),
    age: T("Généraliser : âge en années", "Generalise: age"),
    decaler: T("Décaler les dates (par individu)", "Shift dates (per individual)"),
    masquer: T("Masquer noms et numéros dans le texte", "Mask names/numbers in text")
  };
  host.innerHTML = `<p class="lead">${T("Préparez un jeu de données partageable. Les colonnes identifiantes détectées automatiquement sont listées ; vérifiez chaque action. La <b>table de correspondance</b> (code ↔ valeur d'origine) est exportée à part, à conserver de façon sécurisée et séparée (MR-004). Tant qu'elle existe, les données restent <b>pseudonymisées</b> au sens du RGPD et non anonymes.", "Prepare a shareable dataset.")}</p>
   <div class="toolbar"><label>${T("Préfixe des codes", "Code prefix")}<input id="ps-pre" value="${esc(PS.prefix)}" style="width:90px"></label>
   <label>${T("Décalage des dates : individu repéré par", "Date shift: individual key")}<select id="ps-ent"><option value="">—</option>${cols
     .filter(x => PS.plan[x.n + "\u0001" + x.c] === "coder" || x.c === P.cle)
     .map(
       x =>
         `<option value="${esc(x.n + "\u0001" + x.c)}" ${PS.shiftEntity === x.n + "\u0001" + x.c ? "selected" : ""}>${esc(x.n + " · " + x.c)}</option>`
     )
     .join("")}</select></label>
   <label>${T("Amplitude (± jours)", "Range (± days)")}<input id="ps-d" type="number" value="${PS.shiftDays}" style="width:80px"></label>
   <button class="btn sm" id="ps-addc">+ ${T("autre colonne", "other column")}</button></div>
   <table class="data"><thead><tr><th>Table</th><th>${T("Colonne", "Column")}</th><th>${T("Détection", "Detected")}</th><th>${T("Exemple (masqué)", "Example (masked)")}</th><th>${T("Action", "Action")}</th></tr></thead><tbody>
   ${shown
     .map(x => {
       const k = x.n + "\u0001" + x.c;
       const ex = P.tables[x.n].rows.find(r => !isMissing(r[x.c]));
       const sv = ex ? String(ex[x.c]) : "";
       return `<tr><td>${esc(x.n)}</td><td><b>${esc(x.c)}</b></td><td>${x.det ? `<span class="pill warn">${esc(x.det)}</span>` : ""}</td><td class="muted">${esc(sv.slice(0, 2) + "•".repeat(Math.max(0, Math.min(10, sv.length - 2))))}</td>
     <td><select data-k="${esc(k)}">${Object.entries(ACT)
       .map(([a, l]) => `<option value="${a}" ${PS.plan[k] === a ? "selected" : ""}>${l}</option>`)
       .join("")}</select></td></tr>`;
     })
     .join("")}</tbody></table>
   <h3>${T("Risque de ré-identification (k-anonymat)", "Re-identification risk (k-anonymity)")}</h3>
   <p class="muted">${T("Choisissez les quasi-identifiants de la table cible (âge, sexe, dates, commune…). k = taille de la plus petite classe d'individus partageant la même combinaison ; k < 5 signale des individus potentiellement ré-identifiables.", "Choose quasi-identifiers; k < 5 flags risk.")}</p>
   ${varPicker(getData(P.cible), PS.qi, true, null, "ps-qi")}<div id="ps-k"></div>
   <div class="res-bar"><button class="btn pri" id="ps-go">${T("Générer le jeu pseudonymisé et la table de correspondance", "Generate pseudonymised dataset and key table")}</button><label class="chk"><input type="checkbox" id="ps-apply" ${PS.apply ? "checked" : ""}> ${T("Remplacer aussi les données du projet en cours", "Also replace data in the current project")}</label></div>`;
  $("#ps-pre").onchange = e => (PS.prefix = e.target.value.trim() || "ID");
  $("#ps-ent").onchange = e => (PS.shiftEntity = e.target.value);
  $("#ps-d").onchange = e => (PS.shiftDays = Math.max(1, num(e.target.value) || 30));
  $$("select[data-k]", host).forEach(
    s =>
      (s.onchange = () => {
        PS.plan[s.dataset.k] = s.value;
      })
  );
  $("#ps-addc").onclick = async () => {
    const opts = cols.filter(x => !shown.includes(x));
    const r = await modal(
      T("Ajouter une colonne", "Add a column"),
      `<select id="ps-o">${opts.map(x => `<option value="${esc(x.n + "\u0001" + x.c)}">${esc(x.n + " · " + x.c)}</option>`).join("")}</select>`,
      [{ label: "OK", primary: true, value: ov => $("#ps-o", ov).value }]
    );
    if (r) {
      PS.plan[r] = "coder";
      renderPseudo();
    }
  };
  const kcalc = () => {
    const rows = P.tables[P.cible].rows;
    if (!PS.qi.length) {
      $("#ps-k").innerHTML = "";
      return;
    }
    const m = new Map();
    rows.forEach(r => {
      const k = PS.qi.map(q => String(r[q] ?? "∅")).join("|");
      m.set(k, (m.get(k) || 0) + 1);
    });
    const sizes = [...m.values()];
    const k = minMax(sizes)[0];
    const risky = sizes.filter(s => s < 5).reduce((a, b) => a + b, 0);
    $("#ps-k").innerHTML =
      `<p class="${k < 5 ? "issues" : "okline"}">k = <b>${k}</b> · ${m.size} ${T("combinaisons", "combinations")} · ${risky} ${T("individu(s) dans une classe de taille < 5", "individual(s) in classes < 5")} (${fmtPct(risky, rows.length)} %). ${k < 5 ? T("Généralisez (classes d'âge, année seule) ou retirez un quasi-identifiant.", "Generalise or drop a quasi-identifier.") : ""}</p>`;
  };
  bindPicker($("#ps-qi"), v => {
    PS.qi = v;
    kcalc();
  });
  kcalc();
  $("#ps-apply").onchange = e => {
    PS.apply = e.target.checked;
  };
  $("#ps-go").onclick = () => {
    const ap = $("#ps-apply").checked;
    PS.apply = ap;
    return busy(T("Pseudonymisation…", "Pseudonymising…"), () => runPseudo(ap)).catch(e => {
      console.error(e);
      toast(T("Pseudonymisation impossible : ", "Pseudonymisation failed: ") + (e.message || e), "err", 9000);
    });
  };
  host.insertAdjacentHTML("afterbegin", `<h2>${T("Étape 1 — Pseudonymiser les identifiants", "Step 1 — Pseudonymise identifiers")}</h2>`);
  host.insertAdjacentHTML("beforeend", anonCardHTML());
  bindAnon(host);
}
/** Tirages aléatoires cryptographiques par lots (getRandomValues est limité à 65 536 octets par appel, soit 16 384 entiers). */
function randU32(n, signed) {
  const a = signed ? new Int32Array(n) : new Uint32Array(n);
  for (let i = 0; i < n; i += 16384) crypto.getRandomValues(a.subarray(i, Math.min(n, i + 16384)));
  return a;
}
function shuffledCodes(values, prefix) {
  // codes attribués dans un ordre aléatoire (crypto) pour ne rien révéler de l'ordre d'origine
  const u = [...new Set(values.filter(v => !isMissing(v)).map(String))];
  const a = randU32(u.length);
  const order = u
    .map((v, i) => [v, a[i]])
    .sort((x, y) => x[1] - y[1])
    .map(x => x[0]);
  const w = String(order.length).length + 1;
  const sep = /[-_.\s]$/.test(prefix) ? "" : "-";
  return new Map(order.map((v, i) => [v, `${prefix}${sep}${String(i + 1).padStart(Math.max(4, w), "0")}`]));
}
async function runPseudo(applyHere) {
  const plan = Object.entries(PS.plan)
    .filter(([, a]) => a !== "garder")
    .map(([k, a]) => {
      const [n, c] = k.split("\u0001");
      return { n, c, a };
    })
    .filter(x => P.tables[x.n]);
  if (!plan.length) {
    toast(T("Aucune action définie.", "No action."), "warn");
    return;
  }
  await progTick(0.03, T("Copie des tables", "Copying tables"));
  const tables = Object.fromEntries(P.order.map(n => [n, { cols: [...P.tables[n].cols], rows: P.tables[n].rows.map(r => ({ ...r })) }]));
  // un même dictionnaire de codes pour toutes les colonnes codées partageant les mêmes valeurs (cohérence entre tables)
  await progTick(0.12, T("Codage des identifiants", "Coding identifiers"));
  const codeCols = plan.filter(x => x.a === "coder");
  const pool = codeCols.flatMap(x => P.tables[x.n].rows.map(r => r[x.c]));
  const codes = shuffledCodes(pool, PS.prefix);
  const where = new Map();
  codeCols.forEach(x => {
    const lab = x.n + "." + x.c;
    P.tables[x.n].rows.forEach(r => {
      const v = r[x.c];
      if (isMissing(v)) return;
      const k = String(v);
      let st = where.get(k);
      if (!st) where.set(k, (st = new Set()));
      st.add(lab);
    });
  }); /* une seule passe (et non codes × lignes) */
  const corr = [...codes.entries()].map(([orig, code]) => ({
    Code: code,
    Valeur_origine: orig,
    Colonnes: [...(where.get(orig) || [])].join(" ; ")
  }));
  // décalage des dates par individu
  let shift = null;
  if (plan.some(x => x.a === "decaler")) {
    const [en, ec] = (PS.shiftEntity || "").split("\u0001");
    if (!en || !P.tables[en]) {
      toast(
        T("Choisissez la colonne identifiant l'individu pour le décalage des dates.", "Choose the individual key for date shifting."),
        "err"
      );
      return;
    }
    shift = new Map();
    const ids = [...new Set(P.order.flatMap(n => (P.tables[n].cols.includes(ec) ? P.tables[n].rows.map(r => String(r[ec])) : [])))];
    const a = randU32(ids.length, true);
    ids.forEach((id, i) => {
      let d = a[i] % (PS.shiftDays + 1);
      if (d === 0) d = 1;
      shift.set(id, d);
    });
    PS._shiftCol = ec;
  }
  // valeurs à masquer dans les textes libres : toutes les valeurs des colonnes codées, supprimées ou généralisées ; comparaison mot à mot,
  // sans tenir compte de la casse ni des accents (« Martin » est masqué si la colonne contient « MARTIN »)
  await progTick(0.25, T("Préparation du masquage des textes libres", "Preparing free-text masking"));
  const tokKey = w => norm(w).replace(/[’']/g, "'");
  const secretMap = new Map();
  plan
    .filter(x => x.a !== "masquer" && x.a !== "garder")
    .forEach(x =>
      P.tables[x.n].rows.forEach(r => {
        const v = r[x.c];
        if (isMissing(v)) return;
        const sv = String(v);
        const code = x.a === "coder" ? codes.get(sv) : null;
        const parts = sv.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
        if (parts.length === 1) {
          const k = tokKey(parts[0]);
          if (k.length >= 2 && !secretMap.has(k)) secretMap.set(k, code || "[MASQUÉ]");
        } else
          parts.forEach(p => {
            const k = tokKey(p);
            if (k.length >= 3 && !secretMap.has(k)) secretMap.set(k, "[MASQUÉ]");
          });
      })
    );
  const maskText = s =>
    String(s)
      .replace(NIR_RE, "[NIR]")
      .replace(MAIL_RE, "[COURRIEL]")
      .replace(PHONE_RE, "[TÉL]")
      .replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-](19|20)\d{2}\b/g, "[DATE]")
      .replace(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu, w => {
        const k = tokKey(w);
        return secretMap.has(k) ? secretMap.get(k) : w;
      });
  // décalage des dates : individu retrouvé directement, ou via la clé du projet ; sinon la date est retirée (jamais laissée en clair)
  const viaKey = new Map();
  if (shift) {
    const [en, ec] = (PS.shiftEntity || "").split("\u0001");
    const te = P.tables[en];
    if (te && te.cols.includes(P.cle))
      te.rows.forEach(r => {
        if (!isMissing(r[P.cle])) viaKey.set(String(r[P.cle]), String(r[ec]));
      });
  }
  let dropped = 0;
  let pqi = 0;
  for (const x of plan) {
    const t = tables[x.n];
    await progTick(0.32 + (0.36 * pqi++) / plan.length, T(`Colonne « ${x.c} » (${x.n}) : ${x.a}`, `Column "${x.c}": ${x.a}`));
    if (x.a === "supprimer") {
      t.cols = t.cols.filter(c => c !== x.c);
      t.rows.forEach(r => delete r[x.c]);
      continue;
    }
    t.rows.forEach((r, ri) => {
      const v = r[x.c];
      if (isMissing(v)) return;
      if (x.a === "coder") r[x.c] = codes.get(String(v));
      else if (x.a === "annee") {
        const d = toDate(v);
        r[x.c] = d ? d.getFullYear() : null;
      } else if (x.a === "age") {
        const d = toDate(v);
        const ref = toDate(r.Date_intervention || r.Date_admission) || new Date();
        r[x.c] = d ? Math.floor((ref - d) / (365.25 * 864e5)) : null;
      } else if (x.a === "decaler") {
        const d = toDate(v);
        const src = P.tables[x.n].rows[ri];
        const ind = P.tables[x.n].cols.includes(PS._shiftCol) ? String(src[PS._shiftCol]) : viaKey.get(String(src[P.cle]));
        const k = ind !== undefined ? shift.get(ind) : undefined;
        if (d && k)
          r[x.c] =
            isoDate(new Date(d.getTime() + k * 864e5)) + (/\d{2}:\d{2}/.test(String(v)) ? " " + String(v).match(/\d{2}:\d{2}/)[0] : "");
        else {
          r[x.c] = null;
          dropped++;
        }
      } else if (x.a === "masquer") r[x.c] = maskText(v);
    });
  }
  if (dropped)
    toast(
      T(
        `${dropped} date(s) sans individu identifiable (ni la colonne choisie ni la clé du projet) : retirées plutôt que laissées en clair.`,
        `${dropped} date(s) without individual: removed.`
      ),
      "warn",
      8000
    );
  // contrôle final : recherche d'identifiants directs résiduels dans les colonnes conservées
  const hasMasked = [...secretMap.values()].some(v => v === "[MASQUÉ]");
  const residual = [];
  let pri = 0;
  for (const n of P.order) {
    const t = tables[n];
    await progTick(
      0.7 + (0.12 * pri++) / P.order.length,
      T(`Contrôle final : identifiants résiduels dans « ${n} »`, `Final check: residual identifiers in "${n}"`)
    );
    for (const c of t.cols) {
      if (plan.some(x => x.n === n && x.c === c)) continue;
      let hit = 0,
        ex = "";
      const seen = new Map(); /* valeurs répétées : un seul examen par valeur distincte */
      for (const r of t.rows) {
        const v = r[c];
        if (isMissing(v) || typeof v === "number") continue;
        const sv = String(v);
        let bad = seen.get(sv);
        if (bad === undefined) {
          bad = false;
          if (sv.length >= 6 && /\d{2}/.test(sv)) {
            NIR_RE.lastIndex = 0;
            PHONE_RE.lastIndex = 0;
            bad = NIR_RE.test(sv) || PHONE_RE.test(sv);
          }
          if (!bad && sv.includes("@")) {
            MAIL_RE.lastIndex = 0;
            bad = MAIL_RE.test(sv);
          }
          if (!bad && hasMasked) {
            const toks = sv.match(/[\p{L}][\p{L}\p{N}'’-]*/gu) || [];
            bad = toks.some(w => {
              const k = tokKey(w);
              return k.length >= 3 && secretMap.get(k) === "[MASQUÉ]";
            });
          }
          if (seen.size < 200000) seen.set(sv, bad);
        }
        if (bad) {
          hit++;
          if (!ex) ex = sv.slice(0, 40);
        }
      }
      if (hit) residual.push({ n, c, hit, ex });
    }
  }
  if (residual.length) {
    const go = await modal(
      T("Identifiants possibles dans des colonnes conservées", "Possible identifiers left"),
      `<p>${T("Ces colonnes, laissées telles quelles, contiennent des valeurs qui ressemblent à des identifiants directs (NIR, téléphone, courriel) ou à des noms présents dans les colonnes traitées :", "These kept columns contain values that look like direct identifiers:")}</p><table class="data"><thead><tr><th>Table</th><th>${T("Colonne", "Column")}</th><th class="r">${T("Lignes", "Rows")}</th></tr></thead><tbody>${residual.map(x => `<tr><td>${esc(x.n)}</td><td><b>${esc(x.c)}</b></td><td class="r">${x.hit}</td></tr>`).join("")}</tbody></table><p>${T("Revenez au plan pour leur attribuer une action (masquer, coder ou supprimer), ou exportez en connaissance de cause.", "Go back and set an action, or export anyway.")}</p>`,
      [
        { label: T("Revenir au plan", "Back to plan"), value: false, primary: true },
        { label: T("Exporter quand même", "Export anyway"), value: true }
      ],
      { wide: true }
    );
    if (!go) {
      residual.forEach(x => {
        const k = x.n + "\u0001" + x.c;
        if (PS.plan[k] === undefined || PS.plan[k] === "garder") PS.plan[k] = "masquer";
      });
      renderPseudo();
      toast(
        T(
          "Colonnes ajoutées au plan avec l'action « masquer » : vérifiez puis relancez.",
          "Columns added to the plan (mask): check and rerun."
        ),
        "info",
        7000
      );
      return;
    }
  }
  await progTick(0.84, T("Écriture des classeurs (données pseudonymisées, correspondance)", "Writing workbooks"));
  const wb = XLSX.utils.book_new();
  const usedSh = new Set(["dictionnaire", "pseudonymisation"]);
  P.order.forEach(n => XLSX.utils.book_append_sheet(wb, sheetFromRows(tables[n].rows, tables[n].cols), safeSheetName(n, usedSh)));
  const dicoKept = P.dico.filter(d => !plan.find(x => x.a === "supprimer" && x.n === d.Feuille && x.c === d.Variable));
  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(
      dicoKept.map(d => (d.Nature === "nominale" ? { ...d, Nature: "categorielle" } : d)),
      DICO_COLS
    ),
    "Dictionnaire"
  );
  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(
      plan.map(x => ({ Table: x.n, Colonne: x.c, Action: x.a })),
      ["Table", "Colonne", "Action"]
    ),
    "Pseudonymisation"
  );
  const wk = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wk, sheetFromRows(corr, ["Code", "Valeur_origine", "Colonnes"]), "Correspondance");
  if (shift)
    XLSX.utils.book_append_sheet(
      wk,
      sheetFromRows(
        [...shift.entries()].map(([k, d]) => ({ Individu: k, Code: codes.get(k) || "", Decalage_jours: d })),
        ["Individu", "Code", "Decalage_jours"]
      ),
      "Decalage_dates"
    );
  XLSX.utils.book_append_sheet(
    wk,
    sheetFromRows(
      [
        {
          Cle: "Avertissement",
          Valeur:
            "Table de correspondance : à conserver séparément, accès restreint (MR-004). Ne jamais la transmettre avec le jeu pseudonymisé."
        },
        { Cle: "Genere_le", Valeur: nowISO() }
      ],
      ["Cle", "Valeur"]
    ),
    "Lisez-moi"
  );
  await download(slug(projName()) + "_pseudonymise.xlsx", wbBlob(wb));
  await download("CONFIDENTIEL_correspondance_" + slug(projName()) + ".xlsx", wbBlob(wk));
  await progTick(0.95, T("Application au projet", "Applying to the project"));
  if (applyHere) {
    P.order.forEach(n => {
      P.tables[n].rows = tables[n].rows;
      P.tables[n].cols = tables[n].cols;
    });
    // le journal, le rapport d'appariement, les paires de concordance et les commentaires ne doivent plus contenir les valeurs d'origine
    const act = new Map(plan.map(x => [x.n + "\u0001" + x.c, x.a]));
    const keyAct = plan.find(x => x.c === P.cle && x.a === "coder");
    const tr = (n, c, v) => {
      if (isMissing(v)) return v;
      const a = act.get(n + "\u0001" + c);
      if (a === "coder") return codes.get(String(v)) ?? "[MASQUÉ]";
      if (a === "supprimer" || a === "annee" || a === "age" || a === "decaler") return "[retiré]";
      return maskText(v);
    };
    P.log = P.log.map(l => ({
      ...l,
      Cle: keyAct ? (codes.get(String(l.Cle)) ?? l.Cle) : maskText(l.Cle ?? ""),
      Ancienne_valeur: tr(l.Table, l.Variable, l.Ancienne_valeur),
      Nouvelle_valeur: tr(l.Table, l.Variable, l.Nouvelle_valeur),
      Note: maskText(l.Note ?? "")
    }));
    if (P.fusionReport)
      P.fusionReport = P.fusionReport.map(x => ({
        ...x,
        orphans: (x.orphans || []).map(o => codes.get(String(o)) ?? "[MASQUÉ]"),
        ambig: (x.ambig || []).map(o => codes.get(String(o)) ?? "[MASQUÉ]")
      }));
    for (const id of Object.keys(P.conc.pairs || {}))
      P.conc.pairs[id] = P.conc.pairs[id].map(q => {
        const o = { ...q };
        for (const k of Object.keys(o))
          if (/^(cle|id|ID_evenement)$/i.test(k) || k === P.cle) o[k] = codes.get(String(o[k])) ?? maskText(o[k] ?? "");
        return o;
      });
    for (const v of Object.values(P.validations || {})) if (v.commentaire) v.commentaire = maskText(v.commentaire);
    for (const t of Object.values(P.ecartees || {})) void t;
    P.log.push({
      Date: nowISO(),
      Table: "*",
      Cle: "—",
      Variable: "*",
      Ancienne_valeur: "",
      Nouvelle_valeur: "(pseudonymisation appliquée)",
      Source: "Pseudonymisation",
      Note: plan.map(x => x.n + "." + x.c + "=" + x.a).join(" ; ")
    });
    TK = null;
    finalizeProject();
    toast(T("Données du projet pseudonymisées.", "Project data pseudonymised."), "ok");
  } else toast(T("Jeu pseudonymisé et table de correspondance générés.", "Generated."), "ok");
}
