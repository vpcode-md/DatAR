// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Onglet « Mes projets » : liste de toutes les fiches enregistrées (registre de ce navigateur) et, pour le projet ouvert,
   inventaire complet — données et leurs versions, fusions, explorations et journal, analyses, résultats définitifs et gels,
   exports — avec les actions pour reprendre, modifier, comparer et réexporter. Ouverture d'un projet par son dossier
   (Chrome, Edge), par un dossier choisi (Firefox, lecture) ou par son classeur.
   ===================================================================== */
const PJL = { q: "" };
async function renderProjets() {
  const host = $("#v-projets");
  const reg = registreLire();
  const links = {};
  for (const x of reg) {
    const r = await pfGet(x.id);
    if (r) links[x.id] = r.name;
  }
  const q = norm(PJL.q || "");
  const L = reg.filter(x => !q || norm([x.acronyme, x.titre, (x.fiche || {}).porteur].join(" ")).includes(q));
  const openId = isRegistered() ? P.fiche.id : "";
  PJL.conf = isRegistered() && P.loaded && typeof ivConfList === "function" ? await ivConfList() : null;
  host.innerHTML = `<p class="lead">${T("Tous vos projets enregistrés, et pour le projet ouvert : ses données et leurs versions, fusions, explorations, analyses et exports.", "All your registered projects and, for the open project, its data versions, merges, explorations, analyses and exports.")}</p>
  ${typeof testPackHTML === "function" ? testPackHTML() : ""}<div id="sess-resume"></div>
  <div class="res-bar"><button class="btn pri sm" id="pl-new">${T("Nouveau projet", "New project")}</button><button class="btn sm" id="pl-dir">${T("Ouvrir un dossier de projet", "Open a project folder")}</button><button class="btn sm" id="pl-xl">${T("Ouvrir un classeur de projet", "Open a project workbook")}</button>
    <input id="pl-xlf" type="file" accept=".xlsx" hidden></div>
  ${FS_OK ? "" : `<p class="small warnd" style="padding:6px 10px">${T("Ce navigateur ne peut pas écrire dans un dossier : les projets s'ouvrent depuis leur dossier ou leur classeur, et s'enregistrent par Exports › Classeur complet (à replacer dans le dossier « classeur » du projet). Chrome ou Edge enregistrent automatiquement dans le dossier.", "This browser cannot write to a folder: open projects from their folder or workbook and save with Exports › Full workbook. Chrome or Edge save automatically.")}</p>`}
  ${isRegistered() && P.loaded ? projetOuvertHTML() : isRegistered() ? `<div class="card"><h2>${esc(projTitleLine())}</h2><p>${T("Fiche ouverte, sans données chargées.", "Sheet open, no data loaded.")}</p></div>` : P.loaded ? `<div class="card warnd"><p>${T("Le projet ouvert n'est pas enregistré : enregistrez sa fiche (onglet Projet) pour le retrouver ici et le relier à un dossier.", "The open project is not registered: register it (Project tab) to find it here and link a folder.")}</p><button class="btn sm" data-go="projet">${T("Enregistrer la fiche", "Register the sheet")}</button>${sessCardHTML()}</div>` : ""}
  <div class="card"><h2>${T("Tous les projets", "All projects")} (${reg.length})</h2>
   ${
     reg.length
       ? `<input id="pl-q" type="search" placeholder="${esc(T("Rechercher (acronyme, titre, porteur)", "Search"))}" value="${esc(PJL.q)}" aria-label="${esc(T("Rechercher un projet", "Search projects"))}">
   <table class="data"><thead><tr><th>${T("Acronyme", "Acronym")}</th><th>${T("Titre", "Title")}</th><th>${T("Porteur", "Lead")}</th><th>${T("Enregistré", "Registered")}</th><th>${T("Dernière activité", "Last activity")}</th><th>${T("Avancement", "Progress")}</th><th>${T("Plan d'analyse", "Analysis plan")}</th><th>${T("Dossier", "Folder")}</th><th></th></tr></thead><tbody>
   ${L.map(
     x => `<tr class="${x.id === openId ? "on" : ""}"><td><b>${esc(x.acronyme || "—")}</b>${x.id === openId ? ` <span class="pill ok">${T("ouvert", "open")}</span>` : ""}</td><td>${esc(x.titre)}</td><td>${esc((x.fiche || {}).porteur || "")}</td><td>${esc(String(x.date || "").slice(0, 10))}</td><td>${esc(
       String(x.maj || "")
         .slice(0, 16)
         .replace("T", " ")
     )}</td><td>${x.faites}/${x.total}</td><td>${(() => {
       const v = (((x.fiche || {}).sap || {}).versions || []).slice(-1)[0];
       return v
         ? `v${v.n} · ${esc(String(v.d).slice(0, 10))}`
         : (((x.fiche || {}).sap || {}).H || []).length
           ? `<span class="muted">${T("brouillon", "draft")}</span>`
           : "—";
     })()}</td><td>${links[x.id] ? `📁 ${esc(links[x.id])}` : x.fiche && x.fiche.dossier ? `<span class="muted">${esc(x.fiche.dossier)}</span>` : "—"}</td>
     <td class="nowrap">${x.id === openId ? "" : `<button class="btn xs pri" data-po="${esc(x.id)}">${T("Ouvrir", "Open")}</button> `}<button class="btn xs" data-pf="${esc(x.id)}">${T("Fiche", "Sheet")}</button> <button class="btn xs" data-pd="${esc(x.id)}" aria-label="${esc(T("Retirer de la liste : ", "Remove from list: ") + (x.acronyme || x.titre))}">✕</button></td></tr>`
   ).join("")}</tbody></table>
   <p class="small muted">${T("La liste est propre à ce navigateur et ne contient aucune donnée de patient. Retirer un projet de la liste ne touche ni à son dossier ni à ses fichiers.", "This list belongs to this browser and holds no patient data.")}</p>`
       : `<p class="muted">${T("Aucun projet enregistré. « Nouveau projet » ouvre la fiche ; vous pourrez ensuite relier le projet à un dossier.", "No registered project yet.")}</p>`
   }</div>`;
  bindProjets(host);
  sessResumeFill($("#sess-resume", host));
  sessBind(host, renderProjets);
}

function projetOuvertHTML() {
  const S = dvState();
  const items = P.items || [];
  const def = P.definitif || [];
  const ex = (P.exports || []).slice().reverse();
  const gels = P.gels || [];
  const bySrc = {};
  (P.log || []).forEach(l => {
    const k = l.Source || T("autre", "other");
    bySrc[k] = (bySrc[k] || 0) + 1;
  });
  const val = Object.values(P.validations || {});
  const vc = st => val.filter(v => v.statut === st).length;
  const FR = (P.fusionReport || []).filter(x => !x.ignored);
  const sessC = !(PF.h && PF.id === P.fiche.id && PF.ok) ? sessCardHTML() : "";
  const dossier =
    PF.h && PF.id === P.fiche.id
      ? `<p>📁 <b>${esc(PF.name)}</b> — ${PF.ok ? T(`enregistrement automatique ; dernier enregistrement ${PF.last ? esc(PF.last.slice(0, 16).replace("T", " ")) : "—"}`, `auto-save; last ${PF.last ? esc(PF.last.slice(0, 16).replace("T", " ")) : "—"}`) : T("accès à rétablir", "access needed")}</p>
     <div class="res-bar">${PF.ok ? `<button class="btn sm" id="po-save">${T("Enregistrer maintenant", "Save now")}</button>` : `<button class="btn sm pri" id="po-perm">${T("Rétablir l'accès au dossier", "Restore folder access")}</button>`}<button class="btn sm" id="po-link">${T("Changer de dossier", "Change folder")}</button><button class="btn sm" id="po-unl">${T("Retirer le lien", "Unlink")}</button></div>
     <details class="iv-conf"><summary><b>${T("Fichiers confidentiels", "Confidential files")}</b> (CONFIDENTIEL/ : ${(PJL.conf || []).filter(f => f.n !== "LISEZ-MOI.txt").length})</summary>${PJL.conf ? ivConfHTML(PJL.conf) : ""}
       <label class="chk"><input type="checkbox" id="po-cdl" ${typeof APPCFG !== "undefined" && APPCFG.confDl ? "checked" : ""}> ${T("Télécharger aussi une copie de chaque fichier confidentiel à sa création", "Also download a copy of each confidential file when created")}</label></details>`
      : PF.ro
        ? `<p class="warnd small" style="padding:6px">${T("Ouvert en lecture depuis un dossier : enregistrez par Exports › Classeur complet.", "Opened read-only from a folder.")}</p>`
        : `<p>${T("Pas encore de dossier : reliez le projet à un dossier pour y retrouver automatiquement données, versions, analyses et exports à chaque lancement.", "No folder yet: link one to find everything again at each launch.")}</p><div class="res-bar"><button class="btn sm pri" id="po-link" ${FS_OK ? "" : "disabled"}>${T("Relier à un dossier", "Link a folder")}</button>${FS_OK ? "" : `<span class="small muted">${T("(Chrome ou Edge)", "(Chrome or Edge)")}</span>`}</div>`;
  return `<div class="card pj-open"><h2>${esc(projTitleLine())} <span class="pill ok">${T("ouvert", "open")}</span></h2>
   <p class="small muted">${T("Porteur", "Lead")} : ${esc(P.fiche.porteur || "—")} · ${T("enregistré le", "registered")} ${esc(String(P.fiche.date || "").slice(0, 10))} · <button class="btn xs" data-go="projet">${T("Fiche et suivi", "Sheet and progress")}</button></p>
   <h3>${T("Dossier du projet", "Project folder")}</h3>${dossier}${sessC}
   <h3>${T("Données et versions", "Data and versions")}</h3>
   <table class="data"><thead><tr><th>${T("Version", "Version")}</th><th>${T("Date", "Date")}</th><th>${T("Nom", "Label")}</th><th>${T("Fichiers", "Files")}</th><th>${T("Tables (lignes)", "Tables (rows)")}</th><th></th></tr></thead><tbody>
   ${S.list
     .slice()
     .reverse()
     .map(v => {
       const act = v.id === S.cur;
       const tb = act ? dvTablesSummary(P) : v.tables || {};
       return `<tr class="${act ? "on" : ""}"><td><b>${esc(v.id)}</b>${act ? ` <span class="pill ok">${T("active", "active")}</span>` : ""}</td><td>${esc(String(v.d).slice(0, 16).replace("T", " "))}</td><td>${esc(v.label || "")}${v.from ? `<div class="small muted">${T(`depuis ${esc(v.from)} : ${v.reappl || 0} correction(s) réappliquée(s), ${v.recalc || 0} variable(s) recalculée(s)${v.conflits ? `, ${v.conflits} conflit(s)` : ""}`, `from ${esc(v.from)}`)}</div>` : ""}</td><td class="small">${esc((v.sources || []).join(", ") || "—")}</td><td class="small">${Object.entries(
         tb
       )
         .map(([n, t]) => `${esc(n)} (${t.n})`)
         .join(", ")}</td>
     <td class="nowrap">${act ? "" : `<button class="btn xs" data-dva="${esc(v.id)}">${T("Rendre active", "Activate")}</button> <button class="btn xs" data-dvc="${esc(v.id)}">${T("Comparer à l'active", "Compare to active")}</button> `}<button class="btn xs" data-dvx="${esc(v.id)}">${T("Exporter (XLSX)", "Export (XLSX)")}</button></td></tr>`;
     })
     .join("")}</tbody></table>
   <div class="res-bar"><button class="btn sm" id="po-nv">${T("Importer une nouvelle version des données", "Import a new data version")}</button><input id="po-nvf" type="file" multiple accept=".xlsx,.xls,.csv,.tsv,.txt,.sav,.zsav,.dta" hidden></div>
   <h3>${T("Fusions", "Merges")}</h3>
   ${FR.length ? `<p>${FR.map(x => `<b>${esc(x.n)}</b> : ${x.found}/${x.rows} ${T("lignes appariées", "rows matched")}`).join(" · ")}</p>` : `<p class="muted small">${T("Pas de fusion dans ce projet.", "No merge in this project.")}</p>`}
   ${val.length ? `<p class="small">${T(`Correspondances contrôlées : ${val.length} (validées ${vc("Validée")}, à revoir ${vc("À revoir")}, rejetées ${vc("Rejetée")}).`, `Checked mappings: ${val.length}.`)}</p>` : ""}
   ${FR.length || val.length ? `<div class="res-bar"><button class="btn sm" data-go="controle">${T("Contrôle de fusion", "Fusion control")}</button>${FR.length ? `<button class="btn sm" id="po-fr">${T("Rapport d'appariement", "Matching report")}</button>` : ""}</div>` : ""}
   ${inseeOn() && P.insee && (P.insee.envois || []).length ? `<h3>${T("Statut vital (INSEE)", "Vital status (INSEE)")}</h3><ul class="small">${P.insee.envois.map(e => `<li>${ivEnvLine(e)}</li>`).join("")}</ul><div class="res-bar"><button class="btn sm" data-go="insee">${T("Statut vital (INSEE)", "Vital status (INSEE)")}</button></div>` : ""}
   <h3>${T("Explorations et journal des modifications", "Explorations and change log")}</h3>
   <div id="po-xl">${exploListHTML(false)}</div>
   <p class="small">${T("Journal des modifications", "Change log")} : ${(P.log || []).length} ${T("ligne(s)", "row(s)")}${
     Object.keys(bySrc).length
       ? " — " +
         Object.entries(bySrc)
           .sort((a, b) => b[1] - a[1])
           .slice(0, 8)
           .map(([k, n]) => `${esc(k)} ${n}`)
           .join(" · ")
       : ""
   }</p>
   <div class="res-bar"><button class="btn sm" data-go="explorer">${T("Explorateur", "Explorer")}</button><button class="btn sm" id="po-log" ${(P.log || []).length ? "" : "disabled"}>${T("Journal (CSV)", "Log (CSV)")}</button></div>
   <h3>${T("Analyses", "Analyses")}</h3>
   ${
     items.length
       ? `<table class="data"><thead><tr><th>${T("Élément", "Item")}</th><th>${T("Titre", "Title")}</th><th>${T("Version", "Version")}</th><th>${T("Données", "Data")}</th><th>${T("Statut", "Status")}</th><th></th></tr></thead><tbody>
   ${items
     .map(
       it => `<tr><td>${esc(eLab(it))} <span class="small muted">${it.kind === "table" ? T("tableau", "table") : T("figure", "figure")}</span></td><td>${esc(it.title || (it.kind === "table" ? ANALYSES[it.type] || it.type : it.ftype) || "")}</td><td>v${it.ver || 1} · ${esc(String(it.updated || it.created || "").slice(0, 10))}</td><td>${esc(it.dv || "—")}${it.dv && it.dv !== S.cur ? ` <span class="pill warn">${T(`recalculé sur ${esc(S.cur)}`, `now on ${esc(S.cur)}`)}</span>` : ""}</td><td>${def.includes(it.id) ? `<span class="pill ok">${T("définitif", "final")}</span>${isStale(it) ? ` <span class="pill warn">${T("dépassé", "outdated")}</span>` : ""}` : T("exploratoire", "exploratory")}</td>
     <td><button class="btn xs" data-pit="${esc(it.id)}">${T("Ouvrir", "Open")}</button></td></tr>`
     )
     .join("")}</tbody></table>`
       : `<p class="muted small">${T("Aucun tableau ni figure retenu.", "No item kept yet.")}</p>`
   }
   <div class="res-bar"><button class="btn sm" data-go="explo">${T("Résultats exploratoires", "Exploratory results")}</button><button class="btn sm" data-go="def">${T("Résultats définitifs et rapport", "Final results and report")}</button></div>
   ${gels.length ? `<p class="small">${T("Gels", "Freezes")} : ${gels.map(g => `n° ${g.n} (${esc(String(g.at).slice(0, 10))}${g.dv ? ", " + T("données", "data") + " " + esc(g.dv) : ""})`).join(" · ")}</p>` : ""}
   <h3>${T("Exports", "Exports")} (${ex.length})</h3>
   ${
     ex.length
       ? `<table class="data"><thead><tr><th>${T("Date", "Date")}</th><th>${T("Fichier", "File")}</th><th>${T("Taille", "Size")}</th><th>${T("Données", "Data")}</th></tr></thead><tbody>${ex
           .slice(0, 40)
           .map(
             e =>
               `<tr><td>${esc(String(e.d).slice(0, 16).replace("T", " "))}</td><td>${esc(e.f)}</td><td>${e.o ? (e.o < 1024 ? e.o + " o" : fmtN(e.o / 1024, 0) + " ko") : ""}</td><td>${esc(e.dv || "")}</td></tr>`
           )
           .join("")}</tbody></table>${ex.length > 40 ? `<p class="small muted">… ${ex.length - 40} ${T("autres", "more")}</p>` : ""}`
       : `<p class="muted small">${T("Aucun export pour l'instant.", "No export yet.")}</p>`
   }
   <div class="res-bar"><button class="btn sm pri" id="po-all">${T("Réexporter le Classeur complet", "Re-export the full workbook")}</button><button class="btn sm" data-go="exports">${T("Autres exports", "Other exports")}</button></div></div>`;
}

function bindProjets(host) {
  $$("[data-go]", host).forEach(b => (b.onclick = () => go(b.dataset.go)));
  if (typeof testPackBind === "function") testPackBind(host);
  $("#pl-new").onclick = async () => {
    if (P.loaded && !(await confirmReplace())) return;
    if (P.loaded) {
      resetProject();
      setBadge();
    }
    P.fiche = null;
    const F = await ficheDialog();
    if (F) {
      updateNav();
      renderProjets();
    }
  };
  $("#pl-dir").onclick = async () => {
    if (await pfOpenPick()) {
      go("projets");
    }
  };
  $("#pl-xl").onclick = () => $("#pl-xlf").click();
  $("#pl-xlf").onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!(await confirmReplace())) return;
    await busy(T("Ouverture du classeur", "Opening the workbook"), () => loadFiles([f], true));
    P._srcFiles = [];
    markSaved();
    afterLoad();
    go("projets");
  };
  const q = $("#pl-q", host);
  if (q)
    q.oninput = debounce(() => {
      PJL.q = q.value;
      renderProjets().then(() => {
        const q2 = $("#pl-q");
        if (q2) {
          q2.focus();
          q2.setSelectionRange(q2.value.length, q2.value.length);
        }
      });
    });
  $$("[data-po]", host).forEach(
    b =>
      (b.onclick = async () => {
        const id = b.dataset.po;
        const x = registreLire().find(r => r.id === id);
        if (typeof testPackOpen === "function" && (await testPackOpen(id))) return; /* version de test : projets intégrés */
        if (FS_OK && (await pfGet(id))) {
          if (await pfOpen(id)) {
            go("projets");
            return;
          }
        }
        const v = await modal(
          T(`Ouvrir ${x ? x.acronyme || x.titre : ""}`, "Open"),
          `<p>${T(`Choisissez le dossier du projet${x && x.fiche && x.fiche.dossier ? ` (« ${esc(x.fiche.dossier)} »)` : ""} ou son Classeur complet${x && x.fichier ? ` (« ${esc(x.fichier)} »)` : ""}.`, "Pick the project folder or its full workbook.")}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: null },
            { label: T("Choisir le classeur", "Pick the workbook"), value: "xl" },
            { label: T("Choisir le dossier", "Pick the folder"), value: "dir", primary: true }
          ]
        );
        if (v === "dir") {
          if (await pfOpenPick()) {
            if (P.fiche && P.fiche.id !== id)
              toast(
                T("Attention : ce dossier contient un autre projet que celui demandé.", "Warning: this folder holds another project."),
                "warn",
                8000
              );
            go("projets");
          }
        } else if (v === "xl") {
          const inp = document.createElement("input");
          inp.type = "file";
          inp.accept = ".xlsx";
          inp.onchange = async () => {
            const f = inp.files[0];
            if (!f || !(await confirmReplace())) return;
            await busy(T("Ouverture du classeur", "Opening the workbook"), () => loadFiles([f], true));
            P._srcFiles = [];
            markSaved();
            afterLoad();
            if (!P.fiche || P.fiche.id !== id)
              toast(
                T(
                  "Attention : ce classeur appartient à un autre projet que celui demandé.",
                  "Warning: this workbook belongs to another project."
                ),
                "warn",
                8000
              );
            go("projets");
          };
          inp.click();
        }
      })
  );
  $$("[data-pf]", host).forEach(
    b =>
      (b.onclick = async () => {
        const x = registreLire().find(r => r.id === b.dataset.pf);
        if (!x) return;
        const F = x.fiche || {};
        await modal(
          T(`Fiche ${x.acronyme || ""}`, "Sheet"),
          `<p><b>${esc(F.titre || x.titre)}</b></p><p>${T("Porteur", "Lead")} : ${esc(F.porteur || "—")}</p><p>${T("Objectif", "Objective")} : ${esc(F.objectif || "—")}</p><p>${T("Critère principal", "Primary endpoint")} : ${esc((F.princ || {}).texte || "—")}</p>${
            (F.events || []).length
              ? `<details><summary>${T("Journal du projet", "Project log")} (${F.events.length})</summary><ul class="fi-ev">${F.events
                  .slice()
                  .reverse()
                  .slice(0, 40)
                  .map(e => `<li>${esc(String(e.d).slice(0, 16).replace("T", " "))} — ${esc(e.t)}</li>`)
                  .join("")}</ul></details>`
              : ""
          }`,
          [{ label: T("Fermer", "Close"), value: null }]
        );
      })
  );
  $$("[data-pd]", host).forEach(
    b =>
      (b.onclick = async () => {
        const x = registreLire().find(r => r.id === b.dataset.pd);
        if (!x) return;
        const ok = await modal(
          T("Retirer de la liste", "Remove from list"),
          `<p>${T(`Retirer « ${esc(x.acronyme || x.titre)} » de la liste de ce navigateur ? Son dossier et ses fichiers ne sont pas touchés ; vous pourrez le rouvrir par « Ouvrir un dossier de projet ».`, "Remove from this browser's list? Its folder and files are untouched.")}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: false },
            { label: T("Retirer", "Remove"), value: true, primary: true }
          ]
        );
        if (ok) {
          registreSuppr(x.id);
          await pfDel(x.id);
          renderProjets();
        }
      })
  );
  if (!isRegistered() || !P.loaded) return;
  const rr = () => renderProjets();
  const L = $("#po-link", host);
  if (L)
    L.onclick = async () => {
      if (await pfLink()) rr();
    };
  const U = $("#po-unl", host);
  if (U)
    U.onclick = async () => {
      const ok = await modal(
        T("Retirer le lien", "Unlink"),
        `<p>${T("Le projet ne s'enregistrera plus dans ce dossier. Le dossier et son contenu ne sont pas touchés.", "The project will no longer save to this folder; nothing is deleted.")}</p>`,
        [
          { label: T("Annuler", "Cancel"), value: false },
          { label: T("Retirer le lien", "Unlink"), value: true, primary: true }
        ]
      );
      if (ok) {
        await pfUnlink();
        rr();
      }
    };
  $$("[data-pcd]", host).forEach(b => (b.onclick = () => ivConfDownload(b.dataset.pcd)));
  const CD = $("#po-cdl", host);
  if (CD)
    CD.onchange = () => {
      APPCFG.confDl = CD.checked;
      appcfgSave();
    };
  const Sv = $("#po-save", host);
  if (Sv)
    Sv.onclick = async () => {
      if (await busy(T("Enregistrement dans le dossier", "Saving to the folder"), () => pfSave(true))) {
        toast(T("Projet enregistré dans son dossier.", "Saved."), "ok");
        rr();
      }
    };
  const Pm = $("#po-perm", host);
  if (Pm)
    Pm.onclick = async () => {
      if (await pfPerm(PF.h, true)) {
        PF.ok = true;
        await pfSave(true);
        rr();
      }
    };
  $("#po-nv", host).onclick = () => $("#po-nvf", host).click();
  $("#po-nvf", host).onchange = async e => {
    const fs = [...e.target.files];
    e.target.value = "";
    if (!fs.length) return;
    const id = await dvImportDialog(fs);
    if (id) {
      if (PF.ok) await pfSave(true);
      rr();
    }
  };
  $$("[data-dva]", host).forEach(
    b =>
      (b.onclick = async () => {
        const id = b.dataset.dva;
        const ok = await modal(
          T("Changer de version active", "Change active version"),
          `<p>${T(`Rendre active la version ${esc(dvLabel(id))} ? Les analyses se recalculent sur elle ; la version actuelle reste archivée et peut être réactivée.`, "Make this version active? Analyses recompute on it.")}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: false },
            { label: T("Rendre active", "Activate"), value: true, primary: true }
          ]
        );
        if (ok && (await busy(T("Changement de version", "Switching version"), () => dvActivate(id)))) {
          toast(T(`Version ${id} active.`, `Version ${id} active.`), "ok");
          rr();
        }
      })
  );
  $$("[data-dvc]", host).forEach(b => (b.onclick = () => dvCompareDialog(b.dataset.dvc, dvCur())));
  $$("[data-dvx]", host).forEach(
    b =>
      (b.onclick = () => {
        const d = dvData(b.dataset.dvx);
        if (!d) return;
        const wb = XLSX.utils.book_new();
        const used = new Set();
        d.order.forEach(n => XLSX.utils.book_append_sheet(wb, sheetFromRows(d.tables[n].rows, d.tables[n].cols), safeSheetName(n, used)));
        download(`${slug(projName())}_donnees_${b.dataset.dvx}.xlsx`, wbBlob(wb));
      })
  );
  const xl = $("#po-xl", host);
  if (xl) bindExploList(xl, rr);
  const lg = $("#po-log", host);
  if (lg)
    lg.onclick = () =>
      download(
        slug(projName()) + "_journal_modifications.csv",
        csvOf(P.log, ["Date", "Table", "Cle", "Variable", "Ancienne_valeur", "Nouvelle_valeur", "Source", "Note"]),
        "text/csv"
      );
  const fr = $("#po-fr", host);
  if (fr) fr.onclick = () => showFusionReport();
  $$("[data-pit]", host).forEach(
    b =>
      (b.onclick = () => {
        const id = b.dataset.pit;
        go(P.definitif.includes(id) ? "def" : "explo");
        setTimeout(() => {
          const el = document.getElementById("it-" + id) || document.querySelector(`[data-id="${CSS.escape(id)}"]`);
          if (el) {
            el.scrollIntoView({ block: "start" });
            el.classList.add("flash");
            setTimeout(() => el.classList.remove("flash"), 1600);
          }
        }, 150);
      })
  );
  $("#po-all", host).onclick = () => exportAll();
}
