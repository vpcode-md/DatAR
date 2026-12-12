// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Traçabilité des résultats et rapport téléchargeable.
   - Versionnage des résultats exploratoires : numéro E1, E2… , version, dates, historique des modifications
     (ce qui a changé), résultats retirés conservés, chronologie de l'exploration.
   - Gels des résultats définitifs : instantané daté et numéroté (tableaux calculés, figures en image, légendes,
     textes) qui ne bouge plus ; une modification ultérieure demande un nouveau gel.
   - Légendes des tableaux et des figures définitifs (saisie libre ; proposition par l'IA seulement si l'API est connectée).
   - Rapport en Markdown (archive .zip avec les figures en PNG) ou en Word : identification et fiche de l'étude,
     traçabilité (dates et versions), méthodologie simplifiée, textes, tableaux puis figures définitifs, et en option
     les résultats exploratoires en annexe.
   ===================================================================== */
const DATALAB_VERSION = "2026.12.11";
/** Branchement de l'IA (API de Claude) : absent tant que l'API n'est pas connectée ; l'option de légende par l'IA n'apparaît qu'ensuite. */
/* Fonctions LLM : branchées par l'onglet Paramètres (clé API validée) dans window.DATAR_AI ; window.DATALAB_AI reste accepté. */
const aiHook = () => (typeof window !== "undefined" && (window.DATAR_AI || window.DATALAB_AI)) || null;
const AIAPI = {
  connected: () => {
    const h = aiHook();
    return !!(h && h.connected && typeof h.legend === "function");
  },
  legend: ctx => aiHook().legend(ctx)
};
const META_KEYS = new Set(["id", "n", "ver", "created", "updated", "hist", "legende", "dv"]);
/** Spécification normalisée d'un résultat (sans méta-données ni valeurs internes « _ », clés triées) : sert à détecter une modification. */
function specNorm(it) {
  const clean = v => {
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === "object") {
      const o = {};
      Object.keys(v)
        .sort()
        .forEach(k => {
          if (k.startsWith("_")) return;
          const c = clean(v[k]);
          if (c === undefined || c === null || c === "" || (typeof c === "object" && !Array.isArray(c) && !Object.keys(c).length)) return;
          o[k] = c;
        });
      return o;
    }
    return v;
  };
  const o = {};
  Object.keys(it).forEach(k => {
    if (!META_KEYS.has(k)) o[k] = it[k];
  });
  if (typeof o.image === "string") o.image = "image:" + o.image.length + ":" + o.image.slice(-24);
  return JSON.stringify(clean(o));
}
const resLog = t => {
  P.resLog = P.resLog || [];
  P.resLog.push({ at: nowISO(), t });
  if (P.resLog.length > 2000) P.resLog.splice(0, P.resLog.length - 2000);
};
const eLab = it => `E${it.n || "?"}`;
/** Ce qui a changé entre deux versions (variables, groupe, issue, options, filtres, titre). */
function specDiff(a, b) {
  let A = {},
    B = {};
  try {
    A = JSON.parse(a || "{}");
    B = JSON.parse(b || "{}");
  } catch (e) {
    return "";
  }
  const out = [];
  const arr = (k, lab) => {
    const x = A[k] || [],
      y = B[k] || [];
    const add = y.filter(v => !x.includes(v)),
      rem = x.filter(v => !y.includes(v));
    if (add.length || rem.length) out.push(`${lab} : ${[...add.map(v => "+" + v), ...rem.map(v => "−" + v)].join(" ")}`);
  };
  arr("vars", T("variables", "variables"));
  ["title", "group", "outcome", "time", "level", "type", "ftype"].forEach(k => {
    if (JSON.stringify(A[k]) !== JSON.stringify(B[k]))
      out.push(
        `${{ title: T("titre", "title"), group: T("groupe", "group"), outcome: T("issue", "outcome"), time: T("temps", "time"), level: T("table", "table"), type: T("analyse", "analysis"), ftype: T("figure", "figure") }[k]} : ${A[k] ?? "—"} → ${B[k] ?? "—"}`
      );
  });
  const oa = A.opts || {},
    ob = B.opts || {};
  const ks = [...new Set([...Object.keys(oa), ...Object.keys(ob)])].filter(k => JSON.stringify(oa[k]) !== JSON.stringify(ob[k]));
  if (ks.length)
    out.push(
      T("options : ", "options: ") + ks.map(k => `${k} ${JSON.stringify(oa[k] ?? "—")} → ${JSON.stringify(ob[k] ?? "—")}`).join(", ")
    );
  if (JSON.stringify(A.filters || []) !== JSON.stringify(B.filters || [])) out.push(T("sous-population modifiée", "subset changed"));
  const other = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter(
    k =>
      !["vars", "title", "group", "outcome", "time", "level", "type", "ftype", "opts", "filters"].includes(k) &&
      JSON.stringify(A[k]) !== JSON.stringify(B[k])
  );
  if (other.length) out.push(T("autres réglages : ", "other settings: ") + other.join(", "));
  return out.join(" ; ");
}
/** Numérote, date et versionne les résultats exploratoires ; une modification de la spécification crée une nouvelle version. */
function versionItems() {
  if (!P.items) return;
  P.itemSeq = P.itemSeq || 0;
  const used = new Set();
  P.items.forEach(it => {
    if (it.n && used.has(it.n)) {
      it.n = null;
      it.hist = null;
      it.ver = null;
    }
    if (it.n) used.add(it.n);
  });
  P.itemSeq = Math.max(P.itemSeq, ...P.items.map(it => it.n || 0), ...(P.retires || []).map(x => x.n || 0));
  P.items.forEach(it => {
    const sig = specNorm(it);
    const now = nowISO();
    if (!it.n) {
      it.n = ++P.itemSeq;
      it.created = it.created || now;
      it.ver = 1;
      it.dv = it.dv || dvCur();
      it.updated = it.created;
      it.hist = [{ ver: 1, at: it.created, spec: sig, change: T("création", "created") }];
      resLog(T(`${eLab(it)} v1 créé : ${it.title || ""}`, `${eLab(it)} v1 created`));
      return;
    }
    it.hist = it.hist || [{ ver: it.ver || 1, at: it.created || now, spec: sig, change: T("création", "created") }];
    const last = it.hist[it.hist.length - 1];
    if (last.spec !== sig) {
      const ch = specDiff(last.spec, sig) || T("réglages modifiés", "settings changed");
      it.ver = (it.ver || last.ver || 1) + 1;
      it.updated = now;
      it.hist.push({ ver: it.ver, at: now, spec: sig, change: ch });
      if (it.hist.length > 100) it.hist.splice(1, it.hist.length - 100);
      resLog(T(`${eLab(it)} v${it.ver} : ${ch}`, `${eLab(it)} v${it.ver}: ${ch}`));
    }
  });
}
function retireItem(it) {
  versionItems();
  P.retires = P.retires || [];
  P.retires.push({
    id: it.id,
    n: it.n,
    kind: it.kind,
    title: it.title,
    ver: it.ver,
    created: it.created,
    hist: it.hist,
    retire: nowISO(),
    spec: specNorm(it)
  });
  resLog(T(`${eLab(it)} retiré : ${it.title || ""}`, `${eLab(it)} removed`));
}
function itemMetaHTML(it) {
  const h = it.hist || [];
  return `<span class="emeta"><b>${eLab(it)}</b> · v${it.ver || 1} · ${T("créé le", "created")} ${esc(
    String(it.created || "")
      .slice(0, 16)
      .replace("T", " ")
  )}${
    it.ver > 1
      ? ` · ${T("modifié le", "edited")} ${esc(
          String(it.updated || "")
            .slice(0, 16)
            .replace("T", " ")
        )}`
      : ""
  }</span>${h.length > 1 ? `<details class="ehist"><summary>${T(`Historique (${h.length} versions)`, `History (${h.length} versions)`)}</summary><ol>${h.map(x => `<li><b>v${x.ver}</b> <span class="muted small">${esc(String(x.at).slice(0, 16).replace("T", " "))}</span> — ${esc(x.change)}</li>`).join("")}</ol></details>` : ""}`;
}
function chronoHTML() {
  const L = (P.resLog || []).slice().reverse();
  const R = P.retires || [];
  return `<details class="card chrono"><summary><b>${T(`Chronologie de l'exploration (${(P.resLog || []).length} évènements)`, `Exploration timeline (${(P.resLog || []).length})`)}</b></summary>
   <ul class="fi-ev">${
     L.slice(0, 300)
       .map(x => `<li><span class="muted small">${esc(String(x.at).slice(0, 16).replace("T", " "))}</span> ${esc(x.t)}</li>`)
       .join("") || `<li class="muted">${T("Aucun évènement.", "No event.")}</li>`
   }</ul>
   ${R.length ? `<h4>${T(`Résultats retirés (${R.length}) — conservés pour la traçabilité`, `Removed results (${R.length})`)}</h4><ul>${R.map(x => `<li><b>E${x.n}</b> v${x.ver || 1} — ${esc(x.title || "")} <span class="muted small">(${T("retiré le", "removed")} ${esc(String(x.retire).slice(0, 16).replace("T", " "))})</span></li>`).join("")}</ul>` : ""}</details>`;
}

/* ---------- Gels des résultats définitifs ---------- */
const defItems = () => (P.definitif || []).map(id => P.items.find(x => x.id === id)).filter(Boolean);
/** Signature de l'état des résultats définitifs : un écart avec le dernier gel signale qu'il faut figer de nouveau. */
function gelSig() {
  const items = defItems();
  return JSON.stringify([
    items.map(it => [it.id, it.ver, ((P.frozen || {})[it.id] || {}).at || "", it.legende || ""]),
    P.textes.methodes,
    P.textes.resultats
  ]);
}
const lastGel = () => (P.gels || [])[(P.gels || []).length - 1] || null;
const gelStale = () => {
  const g = lastGel();
  return !g || g.sig !== gelSig();
};
async function creerGel() {
  versionItems();
  const items = defItems();
  if (!items.length) {
    toast(T("Aucun résultat définitif à figer.", "No final result."), "warn");
    return null;
  }
  if (!(await ensureComputed(items.map(frozenSpec), T("Calcul des analyses longues avant le gel", "Computing before freezing"))))
    return null;
  return withProgress(T("Gel des résultats définitifs", "Freezing final results"), async p => {
    const g = {
      n: (P.gels || []).length + 1,
      at: nowISO(),
      version: DATALAB_VERSION,
      data: dataSig(),
      items: [],
      textes: { methodes: P.textes.methodes, resultats: P.textes.resultats }
    };
    let nt = 0,
      nf = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      await p.tick(i / items.length, `${eLab(it)} — ${it.title || ""}`);
      const fr = frozenOf(it);
      const base = {
        id: it.id,
        n: it.n,
        ver: it.ver,
        created: it.created,
        updated: it.updated,
        frozenAt: fr.at,
        title: it.title,
        legende: it.legende || (it.kind === "figure" ? it.caption || "" : ""),
        kind: it.kind
      };
      if (it.kind === "table") {
        const R = defResult(it);
        g.items.push({
          ...base,
          num: ++nt,
          tags: [...(R.tags || [])],
          R: {
            title: R.title,
            cols: R.cols,
            rows: R.rows.map(r => ({ c: r.c, bold: !!r.bold, indent: !!r.indent, muted: !!r.muted, sep: !!r.sep })),
            notes: R.notes || [],
            tags: [...(R.tags || [])],
            error: R.error || null
          }
        });
      } else {
        let png = null,
          notes = "",
          w = 0,
          h = 0;
        if (it.ftype === "manual") png = safeImg(it.image);
        else {
          const r = await figImage(frozenSpec(it), "png");
          png = r.url;
          notes = r.fig.notes.join(" ");
          w = r.fig.layout.width;
          h = r.fig.layout.height;
        }
        g.items.push({
          ...base,
          num: ++nf,
          png,
          notes,
          w,
          h,
          tags: it.ftype === "manual" ? [] : [...(buildFigure(frozenSpec(it)).tags || [])]
        });
      }
    }
    g.sig = gelSig();
    g.dv = dvCur();
    P.gels = [...(P.gels || []), g];
    resLog(T(`Gel n° ${g.n} des résultats définitifs (${nt} tableau(x), ${nf} figure(s))`, `Freeze #${g.n}`));
    if (P.fiche) ficheEvent(T(`Résultats définitifs figés (gel n° ${g.n})`, `Final results frozen (#${g.n})`));
    return g;
  });
}

/* ---------- Méthodologie simplifiée ---------- */
function methodsShort(tags, nRows) {
  const ks = [...new Set([...tags].map(kbKey).filter(k => k && !["desc", "wilson"].includes(k)))];
  const P1 = [];
  const F = FICHE();
  const e = F && !F.rapide ? F.etude || {} : {};
  if (isRegistered()) {
    const d = [optLab("nature", e.nature), optLab("temporalite", e.temporalite), optLab("design", e.design), optLab("centres", e.centres)]
      .filter(x => x && x !== "—")
      .map(x => lcL(x).replace(/ \(.*\)$/, ""));
    if (d.length) P1.push(T(`Étude ${d.join(", ")}.`, `Study: ${d.join(", ")}.`));
  }
  P1.push(
    T(
      `Analyses réalisées avec DatAR (version ${DATALAB_VERSION}), dans le navigateur, sur ${nRows} enregistrements de la table « ${P.cible} ».`,
      `Analyses run with DatAR ${DATALAB_VERSION} on ${nRows} records.`
    )
  );
  P1.push(
    T(
      "Variables quantitatives décrites par moyenne ± écart-type ou médiane [intervalle interquartile] selon la normalité ; variables qualitatives par effectif et pourcentage.",
      "Continuous: mean ± SD or median [IQR]; categorical: n (%)."
    )
  );
  if (ks.length)
    P1.push(T(`Tests et méthodes : ${ks.map(k => TKB[k].l).join(" ; ")}.`, `Tests and methods: ${ks.map(k => TKB[k].l).join("; ")}.`));
  P1.push(T(`Seuil de signification α = ${fmtN(SET.alpha, 2)}, tests bilatéraux.`, `Significance level α = ${SET.alpha}, two-sided.`));
  P1.push(
    [...tags].some(t => /^(mi|impute)$/.test(t))
      ? T(
          "Données manquantes : imputation multiple (équations chaînées), estimations combinées par les règles de Rubin.",
          "Missing data: multiple imputation (Rubin's rules)."
        )
      : T(
          "Analyses sur les données disponibles (cas complets) ; effectifs manquants indiqués dans les tableaux.",
          "Complete-case analyses."
        )
  );
  if ([...tags].some(t => /^padj_/.test(t)))
    P1.push(T("Comparaisons multiples : p ajustés (méthode indiquée sous les tableaux).", "Multiple comparisons: adjusted P values."));
  return P1.join(" ");
}

/* ---------- Modèle du rapport ---------- */
async function reportModel(g, o) {
  const F = FICHE();
  const reg = isRegistered();
  const items = g.items;
  const tags = new Set(items.flatMap(x => x.tags || []));
  const m = { titre: reg ? F.titre : P.name, acronyme: reg ? F.acronyme : "", genere: nowISO(), gel: g, sections: [] };
  const kv = [];
  if (reg) {
    const e = F.etude || {};
    const add = (k, v) => {
      if (v && String(v).trim() && v !== "—") kv.push([k, String(v)]);
    };
    add(T("Titre", "Title"), F.titre);
    add(T("Acronyme", "Acronym"), F.acronyme);
    add(T("Date d'enregistrement", "Registration date"), String(F.date).slice(0, 10));
    add(T("Porteur, équipe", "Investigator"), F.porteur);
    add(T("Objectif principal", "Primary objective"), F.objectif);
    add(
      T("Critère de jugement principal", "Primary endpoint"),
      F.princ.texte + ((F.princ.vars || []).length ? ` (${F.princ.vars.join(", ")})` : "")
    );
    (F.second || []).forEach((s, i) =>
      add(
        T(`Critère secondaire ${i + 1}`, `Secondary endpoint ${i + 1}`),
        s.texte + ((s.vars || []).length ? ` (${s.vars.join(", ")})` : "")
      )
    );
    add(T("Méthode statistique prévue a priori", "Pre-specified method"), F.sansMethode ? T("aucune définie a priori", "none") : F.methode);
    add(T("Nature de l'étude", "Nature"), optLab("nature", e.nature));
    add(T("Temporalité", "Timing"), optLab("temporalite", e.temporalite));
    add(T("Schéma", "Design"), optLab("design", e.design));
    add(T("Centres", "Centres"), optLab("centres", e.centres));
    add(T("Unité d'analyse", "Unit"), optLab("unite", e.unite));
    add(T("Population", "Population"), optLab("population", e.population));
    add(T("Type de données", "Data"), (e.donnees || []).map(x => optLab("donnees", x)).join(" ; "));
    const h = F.hyp || {};
    if (h.type)
      add(T("Hypothèse", "Hypothesis"), `${optLab("hypothese", h.type)}${h.marge ? ` ; ${T("marge", "margin")} ${h.marge}` : ""}`);
    add(T("Risque α et formulation", "Alpha"), h.type ? `${h.alpha || "0,05"} ${h.lateralite || ""}` : "");
    add(T("Puissance", "Power"), h.puissance);
    add(T("Effectif prévu", "Planned n"), h.nPrevu);
    add(T("Facteurs d'ajustement prévus", "Confounders"), F.confusion);
    add(T("Sous-groupes prévus", "Subgroups"), F.sousGroupes);
    add(T("Gestion des données manquantes prévue", "Missing data plan"), F.manquants);
    add(T("Cadre réglementaire", "Regulatory"), F.reglementaire);
    const gl = GUIDELINE();
    add(T("Recommandations de rédaction", "Reporting guideline"), gl);
  }
  m.fiche = kv;
  m.nonEnregistre = !reg;
  m.trace = {
    version: g.version,
    gel: g.n,
    gelAt: g.at,
    gels: (P.gels || []).map(x => [x.n, x.at]),
    rows: items.map(x => [
      x.kind === "table" ? T(`Tableau ${x.num}`, `Table ${x.num}`) : T(`Figure ${x.num}`, `Figure ${x.num}`),
      `E${x.n}`,
      x.title || "",
      `v${x.ver || 1}`,
      String(x.created || "")
        .slice(0, 16)
        .replace("T", " "),
      String(x.updated || x.created || "")
        .slice(0, 16)
        .replace("T", " "),
      String(x.frozenAt || "")
        .slice(0, 16)
        .replace("T", " ")
    ])
  };
  m.methodo = methodsShort(tags, (P.tables[P.cible] || { rows: [] }).rows.length);
  m.textes = o.textes !== false ? g.textes : null;
  m.tables = items.filter(x => x.kind === "table");
  m.figures = items.filter(x => x.kind === "figure");
  if (o.codeR || o.codePy) {
    const specs = items
      .map(x => {
        const it = P.items.find(y => y.id === x.id);
        return it ? frozenSpec(it) : null;
      })
      .filter(it => it && it.ftype !== "manual" && it.type !== "manual");
    const ex = o.annexe ? P.items.filter(it => it.ftype !== "manual" && it.type !== "manual" && !specs.some(s => s.id === it.id)) : [];
    m.code = {
      inline: o.codeInline !== false,
      R: o.codeR ? scriptFor([...specs, ...ex], "R") : null,
      py: o.codePy ? scriptFor([...specs, ...ex], "py") : null
    };
  }
  if (o.qualite) m.qualite = qualiteTables();
  if (o.checklist && typeof clTable === "function") m.checklist = clTable();
  if (o.sap && typeof sapReport === "function") m.sap = sapReport();
  if (o.annexe) {
    versionItems();
    const all = P.items.slice();
    m.annexe = { chrono: (P.resLog || []).slice(), retires: (P.retires || []).slice(), items: [] };
    if (!(await ensureComputed(all, T("Calcul des résultats exploratoires pour l'annexe", "Computing exploratory results")))) return null;
    for (const it of all) {
      const base = {
        n: it.n,
        ver: it.ver,
        title: it.title,
        kind: it.kind,
        created: it.created,
        updated: it.updated,
        hist: (it.hist || []).map(h => ({ ver: h.ver, at: h.at, change: h.change })),
        def: (P.definitif || []).includes(it.id)
      };
      if (it.kind === "table") {
        const R = runAnalysis(it);
        m.annexe.items.push({ ...base, R: { title: R.title, cols: R.cols, rows: R.rows, notes: R.notes || [], error: R.error } });
      } else {
        let png = null,
          notes = "";
        try {
          if (it.ftype === "manual") png = safeImg(it.image);
          else {
            const r = await figImage(it, "png");
            png = r.url;
            notes = r.fig.notes.join(" ");
          }
        } catch (e) {
          notes = String(e.message || e);
        }
        m.annexe.items.push({ ...base, png, notes });
      }
    }
  }
  return m;
}

/* ---------- Rendu Markdown ---------- */
function mdEsc(s) {
  return String(s ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}
function mdTable(R) {
  if (R.error) return `> ${R.error}\n`;
  const L = [`| ${R.cols.map(mdEsc).join(" | ")} |`, `|${R.cols.map((_, i) => (i ? ":---:" : ":---")).join("|")}|`];
  R.rows.forEach(r =>
    L.push(
      `| ${r.c
        .map((x, i) => {
          let v = mdEsc(x);
          if (i === 0 && r.indent) v = "&emsp;" + v;
          if (r.bold && v) v = `**${v}**`;
          return v;
        })
        .join(" | ")} |`
    )
  );
  return L.join("\n") + "\n" + (R.notes || []).map(n => `\n*${mdEsc(n)}*`).join("") + "\n";
}
function reportMD(m) {
  const L = [];
  const files = [];
  L.push(
    `# ${m.titre}${m.acronyme ? ` (${m.acronyme})` : ""}`,
    "",
    `*${T("Rapport des résultats définitifs", "Final results report")} — ${T("gel n°", "freeze #")} ${m.gel.n} ${T("du", "of")} ${String(m.gel.at).slice(0, 16).replace("T", " ")} — ${T("généré le", "generated")} ${m.genere.slice(0, 16).replace("T", " ")} — DatAR ${m.trace.version}*`,
    ""
  );
  L.push(`## 1. ${T("Identification et enregistrement de l'étude", "Study identification and registration")}`, "");
  if (m.nonEnregistre)
    L.push(`> ${T("Projet non enregistré (usage rapide) : fiche d'étude non renseignée.", "Project not registered.")}`, "");
  else {
    L.push(
      `| ${T("Élément", "Item")} | ${T("Valeur", "Value")} |`,
      "|:---|:---|",
      ...m.fiche.map(([k, v]) => `| ${mdEsc(k)} | ${mdEsc(v)} |`),
      ""
    );
  }
  L.push(
    `## 2. ${T("Traçabilité des analyses", "Analysis traceability")}`,
    "",
    `${T("Version de DatAR", "DatAR version")} : ${m.trace.version}. ${T("Gel", "Freeze")} n° ${m.trace.gel} ${T("du", "of")} ${String(m.trace.gelAt).slice(0, 16).replace("T", " ")}${
      m.trace.gels.length > 1
        ? ` (${T("gels précédents", "previous freezes")} : ${m.trace.gels
            .slice(0, -1)
            .map(([n, a]) => `n° ${n} ${T("du", "of")} ${String(a).slice(0, 10)}`)
            .join(", ")})`
        : ""
    }.`,
    "",
    `| ${T("Élément", "Item")} | ${T("Résultat", "Result")} | ${T("Titre", "Title")} | ${T("Version", "Version")} | ${T("Créé le", "Created")} | ${T("Version du", "Version date")} | ${T("Figé le", "Frozen")} |`,
    "|:---|:---|:---|:---:|:---:|:---:|:---:|",
    ...m.trace.rows.map(r => `| ${r.map(mdEsc).join(" | ")} |`),
    ""
  );
  L.push(`## 3. ${T("Méthodologie simplifiée", "Simplified methodology")}`, "", m.methodo, "");
  let s = 4;
  if (m.textes) {
    L.push(
      `## ${s++}. ${T("Méthodes statistiques", "Statistical analysis")}`,
      "",
      ...String(m.textes.methodes || "")
        .split(/\n\n+/)
        .flatMap(t => [t, ""]),
      `## ${s++}. ${T("Résultats", "Results")}`,
      "",
      ...String(m.textes.resultats || "")
        .split(/\n\n+/)
        .flatMap(t => [t, ""])
    );
  }
  if (m.tables.length) {
    L.push(`## ${s++}. ${T("Tableaux définitifs", "Final tables")}`, "");
    m.tables.forEach(x => {
      L.push(`### ${T("Tableau", "Table")} ${x.num}. ${mdEsc(cleanTitle(x.R.title || x.title))}`, "", mdTable(x.R));
      if (x.legende) L.push(`**${T("Légende", "Legend")}.** ${x.legende}`, "");
      L.push(`<sub>E${x.n} v${x.ver} — ${T("figé le", "frozen")} ${String(x.frozenAt).slice(0, 16).replace("T", " ")}</sub>`, "");
    });
  }
  if (m.figures.length) {
    L.push(`## ${s++}. ${T("Figures définitives", "Final figures")}`, "");
    m.figures.forEach(x => {
      const fn = `figures/figure_${x.num}.png`;
      if (x.png) files.push([fn, x.png]);
      L.push(
        `### Figure ${x.num}. ${mdEsc(cleanTitle(x.title || ""))}`,
        "",
        x.png ? `![Figure ${x.num}](${fn})` : `> ${T("Image indisponible.", "Image unavailable.")}`,
        ""
      );
      if (x.legende) L.push(`**${T("Légende", "Legend")}.** ${x.legende}`, "");
      if (x.notes) L.push(`*${mdEsc(x.notes)}*`, "");
      L.push(`<sub>E${x.n} v${x.ver} — ${T("figé le", "frozen")} ${String(x.frozenAt).slice(0, 16).replace("T", " ")}</sub>`, "");
    });
  }
  if (m.qualite) {
    L.push(`## ${T("Annexe", "Appendix")} — ${T("qualité des données", "data quality")}`, "");
    m.qualite.forEach(R => L.push(`### ${mdEsc(R.title)}`, "", mdTable(R)));
  }
  if (m.sap) {
    L.push(
      `## ${T("Annexe", "Appendix")} — ${mdEsc(m.sap.table.title)}`,
      "",
      mdTable(m.sap.table),
      "",
      ...m.sap.table.notes.map(n => `*${mdEsc(n)}*`),
      "",
      `### ${T("Texte Méthodes prévu", "Planned Methods text")}`,
      "",
      m.sap.meth,
      "",
      `### ${mdEsc(m.sap.versions.title)}`,
      "",
      mdTable(m.sap.versions),
      ""
    );
  }
  if (m.checklist) {
    L.push(
      `## ${T("Annexe", "Appendix")} — ${mdEsc(m.checklist.title)}`,
      "",
      mdTable(m.checklist),
      "",
      ...m.checklist.notes.map(n => `*${mdEsc(n)}*`),
      ""
    );
  }
  if (m.annexe) {
    const A = m.annexe;
    L.push(
      `## ${T("Annexe", "Appendix")} — ${T("résultats exploratoires", "exploratory results")}`,
      "",
      T(
        "Tous les résultats de l'exploration, dans leur dernière version, avec leur historique. Ils sont exploratoires : seuls les résultats définitifs ci-dessus engagent les conclusions.",
        "All exploratory results with their history; exploratory only."
      ),
      ""
    );
    L.push(
      `### ${T("Chronologie", "Timeline")}`,
      "",
      ...A.chrono.map(c => `- ${String(c.at).slice(0, 16).replace("T", " ")} — ${c.t}`),
      ""
    );
    A.items.forEach(x => {
      L.push(
        `### E${x.n} (v${x.ver}) — ${mdEsc(x.title || "")}${x.def ? ` — *${T("retenu en définitif", "selected as final")}*` : ""}`,
        "",
        `${T("Créé le", "Created")} ${String(x.created || "")
          .slice(0, 16)
          .replace(
            "T",
            " "
          )}${x.ver > 1 ? ` ; ${T("dernière modification", "last edit")} ${String(x.updated).slice(0, 16).replace("T", " ")}` : ""}.`,
        ""
      );
      if (x.hist.length > 1) L.push(...x.hist.map(h => `- v${h.ver} (${String(h.at).slice(0, 16).replace("T", " ")}) : ${h.change}`), "");
      if (x.kind === "table") L.push(mdTable(x.R));
      else {
        const fn = `figures/annexe_E${x.n}.png`;
        if (x.png) {
          files.push([fn, x.png]);
          L.push(`![E${x.n}](${fn})`, "");
        }
        if (x.notes) L.push(`*${mdEsc(x.notes)}*`, "");
      }
    });
    if (A.retires.length)
      L.push(
        `### ${T("Résultats retirés", "Removed results")}`,
        "",
        ...A.retires.map(
          x =>
            `- E${x.n} v${x.ver || 1} — ${x.title || ""} (${T("créé le", "created")} ${String(x.created || "").slice(0, 10)}, ${T("retiré le", "removed")} ${String(x.retire).slice(0, 10)})`
        ),
        ""
      );
  }
  if (m.code && m.code.inline) {
    if (m.code.R)
      L.push(
        `## ${T("Code R", "R code")}`,
        "",
        T("Script qui reproduit les résultats ci-dessus à partir du classeur complet exporté.", "Script reproducing the results."),
        "",
        "```r",
        m.code.R,
        "```",
        ""
      );
    if (m.code.py)
      L.push(
        `## ${T("Code Python", "Python code")}`,
        "",
        T("Script qui reproduit les résultats ci-dessus à partir du classeur complet exporté.", "Script reproducing the results."),
        "",
        "```python",
        m.code.py,
        "```",
        ""
      );
  }
  return { md: L.join("\n"), files };
}

/* ---------- Rendu Word ---------- */
async function reportDOCX(m) {
  const D = docx;
  const font = "Arial";
  const run = (t, o = {}) => new D.TextRun({ text: String(t ?? ""), font, size: 22, ...o });
  const para = (t, o = {}) => new D.Paragraph({ spacing: { after: 140, line: 320 }, children: [run(t, o)] });
  const h1 = t =>
    new D.Paragraph({
      heading: D.HeadingLevel.HEADING_1,
      spacing: { before: 320, after: 140 },
      keepNext: true,
      children: [run(t, { size: 28, bold: true })]
    });
  const h2 = t =>
    new D.Paragraph({
      heading: D.HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 120 },
      keepNext: true,
      children: [run(t, { size: 24, bold: true })]
    });
  const kvRow = (k, v) => new D.Paragraph({ spacing: { after: 80 }, children: [run(k + " : ", { bold: true }), run(v)] });
  const small = t => new D.Paragraph({ spacing: { after: 120 }, children: [run(t, { size: 16, color: "666666" })] });
  const img = (png, w, h, maxW = 600) => {
    const bytes = Uint8Array.from(atob(png.split(",")[1]), c => c.charCodeAt(0));
    const ratio = w && h ? h / w : 0.7;
    return new D.Paragraph({
      children: [
        new D.ImageRun({
          type: png.includes("image/jpeg") ? "jpg" : "png",
          data: bytes,
          transformation: { width: maxW, height: Math.round(maxW * ratio) }
        })
      ]
    });
  };
  const ch = [
    new D.Paragraph({ spacing: { after: 120 }, children: [run(m.titre, { size: 32, bold: true })] }),
    ...(m.acronyme ? [para(m.acronyme, { bold: true, size: 26 })] : []),
    para(
      `${T("Rapport des résultats définitifs", "Final results report")} — ${T("gel n°", "freeze #")} ${m.gel.n} ${T("du", "of")} ${String(m.gel.at).slice(0, 16).replace("T", " ")} — ${T("généré le", "generated")} ${m.genere.slice(0, 16).replace("T", " ")} — DatAR ${m.trace.version}`,
      { italics: true, size: 18 }
    )
  ];
  ch.push(h1(T("1. Identification et enregistrement de l'étude", "1. Study identification and registration")));
  if (m.nonEnregistre)
    ch.push(para(T("Projet non enregistré (usage rapide) : fiche d'étude non renseignée.", "Project not registered."), { italics: true }));
  else m.fiche.forEach(([k, v]) => ch.push(kvRow(k, v)));
  ch.push(
    h1(T("2. Traçabilité des analyses", "2. Analysis traceability")),
    para(
      `${T("Version de DatAR", "DatAR version")} : ${m.trace.version}. ${T("Gel", "Freeze")} n° ${m.trace.gel} ${T("du", "of")} ${String(m.trace.gelAt).slice(0, 16).replace("T", " ")}.`
    )
  );
  ch.push(
    ...docxTable({
      title: T("Dates et versions des résultats définitifs", "Dates and versions of final results"),
      cols: [
        T("Élément", "Item"),
        T("Résultat", "Result"),
        T("Titre", "Title"),
        T("Version", "Version"),
        T("Créé le", "Created"),
        T("Version du", "Version date"),
        T("Figé le", "Frozen")
      ],
      rows: m.trace.rows.map(c => ({ c })),
      notes: []
    })
  );
  ch.push(h1(T("3. Méthodologie simplifiée", "3. Simplified methodology")), para(m.methodo));
  let s = 4;
  if (m.textes) {
    ch.push(
      h1(`${s++}. ${T("Méthodes statistiques", "Statistical analysis")}`),
      ...String(m.textes.methodes || "")
        .split(/\n\n+/)
        .filter(Boolean)
        .map(t => para(t)),
      h1(`${s++}. ${T("Résultats", "Results")}`),
      ...String(m.textes.resultats || "")
        .split(/\n\n+/)
        .filter(Boolean)
        .map(t => para(t))
    );
  }
  if (m.tables.length) {
    ch.push(h1(`${s++}. ${T("Tableaux définitifs", "Final tables")}`));
    m.tables.forEach(x => {
      ch.push(...docxTable({ ...x.R, rows: x.R.rows }, T(`Tableau ${x.num}`, `Table ${x.num}`)));
      if (x.legende)
        ch.push(
          new D.Paragraph({
            spacing: { before: 80 },
            children: [run(T("Légende. ", "Legend. "), { bold: true, size: 18 }), run(x.legende, { size: 18 })]
          })
        );
      ch.push(small(`E${x.n} v${x.ver} — ${T("figé le", "frozen")} ${String(x.frozenAt).slice(0, 16).replace("T", " ")}`));
    });
  }
  if (m.figures.length) {
    ch.push(h1(`${s++}. ${T("Figures définitives", "Final figures")}`));
    m.figures.forEach(x => {
      if (x.png) ch.push(img(x.png, x.w, x.h));
      ch.push(
        new D.Paragraph({
          spacing: { before: 100 },
          children: [
            run(`Figure ${x.num}. `, { bold: true, size: 20 }),
            run(`${cleanTitle(x.title || "")}. ${x.legende || ""} ${x.notes || ""}`.trim(), { size: 20 })
          ]
        }),
        small(`E${x.n} v${x.ver} — ${T("figé le", "frozen")} ${String(x.frozenAt).slice(0, 16).replace("T", " ")}`)
      );
    });
  }
  if (m.qualite) {
    ch.push(new D.Paragraph({ children: [new D.PageBreak()] }), h1(T("Annexe — qualité des données", "Appendix — data quality")));
    m.qualite.forEach(R => {
      ch.push(h2(R.title), ...docxTable(R));
    });
  }
  if (m.sap) {
    ch.push(
      new D.Paragraph({ children: [new D.PageBreak()] }),
      h1(T("Annexe — ", "Appendix — ") + m.sap.table.title),
      ...docxTable(m.sap.table),
      h2(T("Texte Méthodes prévu", "Planned Methods text")),
      para(m.sap.meth),
      h2(m.sap.versions.title),
      ...docxTable(m.sap.versions)
    );
  }
  if (m.checklist) {
    ch.push(
      new D.Paragraph({ children: [new D.PageBreak()] }),
      h1(T("Annexe — ", "Appendix — ") + m.checklist.title),
      ...docxTable(m.checklist)
    );
  }
  if (m.annexe) {
    const A = m.annexe;
    ch.push(
      new D.Paragraph({ children: [new D.PageBreak()] }),
      h1(T("Annexe — résultats exploratoires", "Appendix — exploratory results")),
      para(
        T(
          "Tous les résultats de l'exploration, dans leur dernière version, avec leur historique. Ils sont exploratoires : seuls les résultats définitifs engagent les conclusions.",
          "Exploratory only."
        ),
        { italics: true }
      )
    );
    ch.push(
      h2(T("Chronologie", "Timeline")),
      ...A.chrono.map(
        c =>
          new D.Paragraph({
            spacing: { after: 40 },
            children: [run(String(c.at).slice(0, 16).replace("T", " ") + " — ", { size: 18, color: "666666" }), run(c.t, { size: 18 })]
          })
      )
    );
    for (const x of A.items) {
      ch.push(
        h2(`E${x.n} (v${x.ver}) — ${x.title || ""}${x.def ? T(" — retenu en définitif", " — selected as final") : ""}`),
        small(
          `${T("Créé le", "Created")} ${String(x.created || "")
            .slice(0, 16)
            .replace(
              "T",
              " "
            )}${x.ver > 1 ? ` ; ${T("dernière modification", "last edit")} ${String(x.updated).slice(0, 16).replace("T", " ")}` : ""}`
        ),
        ...(x.hist.length > 1
          ? x.hist.map(
              h =>
                new D.Paragraph({
                  spacing: { after: 30 },
                  children: [run(`v${h.ver} (${String(h.at).slice(0, 16).replace("T", " ")}) : ${h.change}`, { size: 18 })]
                })
            )
          : [])
      );
      if (x.kind === "table") ch.push(...(x.R.error ? [para(x.R.error)] : docxTable(x.R)));
      else if (x.png) ch.push(img(x.png, 0, 0, 480));
    }
    if (A.retires.length)
      ch.push(
        h2(T("Résultats retirés", "Removed results")),
        ...A.retires.map(x =>
          para(
            `E${x.n} v${x.ver || 1} — ${x.title || ""} (${T("créé le", "created")} ${String(x.created || "").slice(0, 10)}, ${T("retiré le", "removed")} ${String(x.retire).slice(0, 10)})`,
            { size: 18 }
          )
        )
      );
  }
  if (m.code && m.code.inline) {
    const mono = t =>
      new D.Paragraph({ spacing: { after: 0, line: 240 }, children: [new D.TextRun({ text: t || " ", font: "Courier New", size: 16 })] });
    if (m.code.R)
      ch.push(
        new D.Paragraph({ children: [new D.PageBreak()] }),
        h1(T("Code R", "R code")),
        para(T("Script qui reproduit les résultats à partir du classeur complet exporté.", "Script reproducing the results."), {
          italics: true
        }),
        ...m.code.R.split("\n").map(mono)
      );
    if (m.code.py)
      ch.push(
        new D.Paragraph({ children: [new D.PageBreak()] }),
        h1(T("Code Python", "Python code")),
        para(T("Script qui reproduit les résultats à partir du classeur complet exporté.", "Script reproducing the results."), {
          italics: true
        }),
        ...m.code.py.split("\n").map(mono)
      );
  }
  return docxBlob(ch);
}

/* ---------- Boîte de téléchargement ---------- */
async function reportDialog() {
  versionItems();
  const items = defItems();
  if (!items.length) {
    toast(T("Aucun résultat définitif : envoyez des éléments depuis « Résultats exploratoires ».", "No final result."), "warn");
    return;
  }
  const gels = P.gels || [];
  const stale = gelStale();
  const html = `<p>${T("Le rapport reprend un gel des résultats définitifs (instantané daté qui ne bouge plus).", "The report uses a freeze of the final results.")}</p>
   <fieldset><legend>${T("Format", "Format")}</legend><label class="chk"><input type="radio" name="rp-f" value="docx" checked> ${T("Word (.docx)", "Word (.docx)")}</label><label class="chk"><input type="radio" name="rp-f" value="md"> ${T("Markdown (archive .zip : rapport .md et figures en PNG)", "Markdown (.zip with PNG figures)")}</label></fieldset>
   <fieldset><legend>${T("Gel utilisé", "Freeze")}</legend>${stale ? `<label class="chk"><input type="radio" name="rp-g" value="new" checked> <b>${T(`Figer maintenant (gel n° ${gels.length + 1})`, `Freeze now (#${gels.length + 1})`)}</b>${gels.length ? ` — ${T("les résultats ont changé depuis le dernier gel", "results changed since the last freeze")}` : ""}</label>` : ""}
     ${gels
       .slice()
       .reverse()
       .map(
         (g, i) =>
           `<label class="chk"><input type="radio" name="rp-g" value="${g.n}" ${!stale && i === 0 ? "checked" : ""}> ${T("Gel", "Freeze")} n° ${g.n} ${T("du", "of")} ${esc(String(g.at).slice(0, 16).replace("T", " "))} (${g.items.length} ${T("élément(s)", "item(s)")})</label>`
       )
       .join("")}</fieldset>
   <label class="chk"><input type="checkbox" id="rp-t" checked> ${T("Inclure le texte Méthodes complet et le texte Résultats", "Include full Methods and Results texts")}</label>
   <label class="chk"><input type="checkbox" id="rp-q" ${(P.explos || []).length || dvState().list.length > 1 ? "checked" : ""}> ${T("Ajouter en annexe la qualité des données (versions des données et explorations gardées)", "Append data quality (data versions and kept explorations)")}</label>
   ${typeof sapLast === "function" && sapLast() ? `<label class="chk"><input type="checkbox" id="rp-sap" checked> ${T(`Ajouter en annexe le plan d'analyse statistique (version ${sapLast().n} du ${String(sapLast().d).slice(0, 10)}) et ses versions`, `Append the statistical analysis plan (version ${sapLast().n}) and its versions`)}</label>` : ""}
   <label class="chk"><input type="checkbox" id="rp-cl" ${P.checklist && P.checklist.report !== false ? "checked" : ""}> ${T("Ajouter en annexe la liste de contrôle (STROBE, CONSORT, STARD ou TRIPOD)", "Append the reporting checklist")}</label>
   <label class="chk"><input type="checkbox" id="rp-a"> ${T("Ajouter en annexe tous les résultats exploratoires (avec leur historique de versions et la chronologie)", "Append all exploratory results (with history)")}</label>
   <fieldset><legend>${T("Code (facultatif)", "Code (optional)")}</legend><label class="chk"><input type="checkbox" id="rp-cr"> ${T("Code R", "R code")}</label><label class="chk"><input type="checkbox" id="rp-cp"> ${T("Code Python", "Python code")}</label>
     <label>${T("Où", "Where")}<select id="rp-cw"><option value="both">${T("dans le rapport et en fichiers à part", "in the report and as separate files")}</option><option value="files">${T("en fichiers à part seulement", "separate files only")}</option></select></label>
     <p class="muted small">${T("Le code reproduit les résultats du rapport (et les résultats exploratoires si l'annexe est ajoutée) à partir du classeur complet exporté.", "The code reproduces the report's results from the exported workbook.")}</p></fieldset>`;
  const c = await modal(T("Télécharger le rapport des résultats", "Download the results report"), html, [
    { label: T("Annuler", "Cancel"), value: null },
    {
      label: T("Télécharger", "Download"),
      primary: true,
      value: ov => ({
        f: ($("input[name=rp-f]:checked", ov) || {}).value,
        g: ($("input[name=rp-g]:checked", ov) || {}).value,
        t: $("#rp-t", ov).checked,
        a: $("#rp-a", ov).checked,
        q: $("#rp-q", ov).checked,
        cl: $("#rp-cl", ov).checked,
        sap: !!($("#rp-sap", ov) && $("#rp-sap", ov).checked),
        cr: $("#rp-cr", ov).checked,
        cp: $("#rp-cp", ov).checked,
        cw: $("#rp-cw", ov).value
      })
    }
  ]);
  if (!c) return;
  let g = null;
  if (c.g === "new" || !c.g) {
    g = await creerGel();
    if (!g) return;
    renderDef();
  } else g = gels.find(x => String(x.n) === String(c.g));
  const m = await reportModel(g, {
    textes: c.t,
    annexe: c.a,
    qualite: c.q,
    checklist: c.cl,
    sap: c.sap,
    codeR: c.cr,
    codePy: c.cp,
    codeInline: c.cw !== "files"
  });
  if (!m) return;
  const base = slug(projName()) + `_rapport_gel${g.n}`;
  await busy(T("Mise en forme du rapport", "Formatting the report"), async () => {
    if (c.f === "md") {
      const R = reportMD(m);
      const z = new JSZip();
      z.file(base + ".md", R.md);
      R.files.forEach(([fn, url]) => z.file(fn, url.split(",")[1], { base64: true }));
      if (m.code && m.code.R) z.file(base + ".R", m.code.R);
      if (m.code && m.code.py) z.file(base + ".py", m.code.py);
      await download(base + ".zip", await z.generateAsync({ type: "blob" }));
    } else {
      await download(base + ".docx", await reportDOCX(m));
      if (m.code && m.code.R) await download(base + ".R", new Blob([m.code.R], { type: "text/plain" }));
      if (m.code && m.code.py) await download(base + ".py", new Blob([m.code.py], { type: "text/plain" }));
    }
  });
  resLog(
    T(
      `Rapport téléchargé (${c.f === "md" ? "Markdown" : "Word"}, gel n° ${g.n}${c.a ? ", avec annexe exploratoire" : ""})`,
      `Report downloaded (#${g.n})`
    )
  );
  if (P.fiche) {
    ficheMark("export_auto");
    ficheEvent(T(`Rapport des résultats téléchargé (gel n° ${g.n})`, "Results report downloaded"));
  }
}

/* ---------- Légende par l'IA (seulement si l'API est connectée) ---------- */
async function aiLegend(it) {
  if (!AIAPI.connected()) return;
  const R = it.kind === "table" ? defResult(it) : null;
  try {
    const txt = await AIAPI.legend({
      contexte: projectContextMD({ titre: false }),
      titre: it.title,
      type: it.kind,
      tableau: R ? { colonnes: R.cols, lignes: R.rows.map(r => r.c), notes: R.notes } : null,
      figure: it.kind === "figure" ? { titre: it.title, notes: it.caption || "" } : null
    });
    if (txt) {
      it.legende = String(txt).trim();
      renderDef();
      toast(T("Légende proposée : relisez-la et modifiez-la au besoin.", "Legend proposed: please review."), "ok");
    }
  } catch (e) {
    toast(T("Proposition de légende impossible : ", "Legend failed: ") + (e.message || e), "err");
  }
}

/** Annexe « qualité des données » : versions des données et explorations gardées, en tableaux au format du rapport. */
function qualiteTables() {
  const out = [];
  const S = dvState();
  if (S.list.length)
    out.push({
      title: T("Versions des données", "Data versions"),
      cols: [
        T("Version", "Version"),
        T("Date", "Date"),
        T("Nom", "Label"),
        T("Fichiers", "Files"),
        T("Tables (lignes)", "Tables (rows)"),
        T("Reprise", "Carried over")
      ],
      rows: S.list.map(v => ({
        c: [
          v.id + (v.id === S.cur ? T(" (active)", " (active)") : ""),
          String(v.d).slice(0, 10),
          v.label || "",
          (v.sources || []).join(", "),
          Object.entries(v.id === S.cur ? dvTablesSummary(P) : v.tables || {})
            .map(([n, t]) => `${n} (${t.n})`)
            .join(", "),
          v.from
            ? T(
                `${v.reappl || 0} correction(s) réappliquée(s), ${v.recalc || 0} variable(s) recalculée(s)${v.conflits ? `, ${v.conflits} conflit(s)` : ""}`,
                `${v.reappl || 0} corrections re-applied`
              )
            : ""
        ]
      })),
      notes: []
    });
  const X = P.explos || [];
  if (X.length)
    out.push({
      title: T("Explorations gardées", "Kept explorations"),
      cols: [
        T("Nom", "Name"),
        T("Variable", "Variable"),
        T("Données", "Data"),
        T("Date", "Date"),
        "N",
        T("Manquants", "Missing"),
        T("Anomalies", "Issues"),
        T("Commentaire", "Comment")
      ],
      rows: X.map(x => ({
        c: [
          x.name,
          `${x.table} › ${x.col}`,
          x.dv || "",
          String(x.d).slice(0, 10),
          String(x.m.N ?? ""),
          String(x.m.miss ?? ""),
          (x.m.issues || []).join(" ; "),
          x.comment || ""
        ]
      })),
      notes: []
    });
  return out;
}
