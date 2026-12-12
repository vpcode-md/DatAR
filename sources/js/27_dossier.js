// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Dossier de projet : chaque projet enregistré peut être relié à un dossier local, où l'application range tout :
     projet_DatAR.json            fiche, versions, index (lisible par un humain ou un script)
     classeur/<projet>_complet.xlsx   état complet, versions archivées comprises (+ historique/ : une copie par jour)
     donnees/<Vn>_<date>/origine/     fichiers importés pour cette version
     donnees/<Vn>_<date>/travail/     tables de travail en CSV (état courant de la version active)
     journal/                     journal des modifications, journal du projet, explorations gardées
     exports/                     tout ce que l'application exporte (rapports, figures, tableaux, scripts…)
     matching_insee/              statut vital INSEE : journal des décisions, décisions par envoi, synthèse (sans nom)
     CONFIDENTIEL/                fichiers nominatifs et clés : table de correspondance, clé de masquage, envois et
                                  résultats INSEE, exports nominatifs. Jamais intégrés au classeur ; téléchargeables
                                  depuis Mes projets ; une copie téléchargée peut aussi être demandée à leur création.
   Chrome et Edge : accès en écriture (File System Access) ; le navigateur ne garde que le lien vers le dossier, aucune donnée.
   Firefox et Safari : lecture d'un dossier choisi à l'ouverture ; les enregistrements passent par les téléchargements.
   ===================================================================== */
const FS_OK = typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
const PF = { id: "", h: null, name: "", ok: false, last: "", saving: false, err: "", sig: "", ro: false };
const PF_MEM = new Map(); /* liens de la séance (secours si IndexedDB est indisponible) */
const pfIDB = () =>
  new Promise((res, rej) => {
    try {
      const r = indexedDB.open("datar", 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains("dossiers")) db.createObjectStore("dossiers");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) {
      rej(e);
    }
  });
async function pfGet(id) {
  if (PF_MEM.has(id)) return PF_MEM.get(id);
  try {
    const db = await pfIDB();
    return await new Promise(res => {
      const q = db.transaction("dossiers").objectStore("dossiers").get(id);
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    });
  } catch (e) {
    return null;
  }
}
async function pfPut(id, rec) {
  PF_MEM.set(id, rec);
  try {
    const db = await pfIDB();
    await new Promise(res => {
      const tx = db.transaction("dossiers", "readwrite");
      tx.objectStore("dossiers").put(rec, id);
      tx.oncomplete = res;
      tx.onerror = res;
      tx.onabort = res;
    });
  } catch (e) {
    /* poignée non mémorisable : valable pour cette séance */
  }
}
async function pfDel(id) {
  PF_MEM.delete(id);
  try {
    const db = await pfIDB();
    await new Promise(res => {
      const tx = db.transaction("dossiers", "readwrite");
      tx.objectStore("dossiers").delete(id);
      tx.oncomplete = res;
      tx.onerror = res;
    });
  } catch (e) {}
}
async function pfPerm(h, ask) {
  try {
    const o = { mode: "readwrite" };
    if ((await h.queryPermission(o)) === "granted") return true;
    return ask ? (await h.requestPermission(o)) === "granted" : false;
  } catch (e) {
    return false;
  }
}
const pfSafe = s =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "fichier";
const pfIsConf = f => /^(CONFIDENTIEL|CLE_CONFIDENTIELLE)/i.test(String(f));
async function pfDir(path, create = true) {
  let d = PF.h;
  for (const p of path.split("/").filter(Boolean)) d = await d.getDirectoryHandle(p, { create });
  return d;
}
async function pfWrite(path, data) {
  const parts = path.split("/");
  const fn = parts.pop();
  const d = await pfDir(parts.join("/"));
  const fh = await d.getFileHandle(fn, { create: true });
  const w = await fh.createWritable();
  await w.write(data);
  await w.close();
}
async function pfExists(path) {
  try {
    const parts = path.split("/");
    const fn = parts.pop();
    const d = await pfDir(parts.join("/"), false);
    await d.getFileHandle(fn);
    return true;
  } catch (e) {
    return false;
  }
}
async function pfRead(dirH, path) {
  const parts = path.split("/");
  const fn = parts.pop();
  let d = dirH;
  for (const p of parts.filter(Boolean)) d = await d.getDirectoryHandle(p);
  return (await d.getFileHandle(fn)).getFile();
}
const pfClasseur = () => `classeur/${pfSafe(projName())}_complet.xlsx`;
const pfVerDir = v => `donnees/${v.id}_${String(v.d).slice(0, 10)}`;
function pfIndex() {
  const F = P.fiche || {};
  const S = dvState();
  return {
    format: "DatAR-projet",
    v: 1,
    application: "DatAR " + DATALAB_VERSION,
    id: F.id,
    acronyme: F.acronyme || "",
    titre: F.titre || "",
    porteur: F.porteur || "",
    enregistre: F.date || "",
    maj: nowISO(),
    classeur: pfClasseur(),
    versionActive: S.cur,
    versions: S.list.map(v => ({ ...v, dossier: pfVerDir(v) })),
    tables: dvTablesSummary(P),
    analyses: (P.items || []).length,
    definitif: (P.definitif || []).length,
    gels: (P.gels || []).length,
    explorations: (P.explos || []).length,
    exports: (P.exports || []).length,
    avertissement: "Ce dossier contient des données de recherche : conservez-le sur un espace autorisé pour des données de santé."
  };
}
/** Enregistre tout le projet dans son dossier (silencieux si rien n'a changé, sauf « force »). */
async function pfSave(force) {
  if (!PF.h || !PF.ok || PF.saving || !P.loaded || !isRegistered() || PF.id !== P.fiche.id) return false;
  const sig = workSig();
  if (!force && sig === PF.sig) return true;
  PF.saving = true;
  pfBadge();
  try {
    const wb = buildWorkbook();
    const blob = wbBlob(wb);
    const S = dvState();
    const day = nowISO().slice(0, 10);
    await pfWrite(pfClasseur(), blob);
    const hist = `classeur/historique/${pfSafe(projName())}_${day}.xlsx`;
    await pfWrite(hist, blob);
    await pfWrite("projet_DatAR.json", new Blob([JSON.stringify(pfIndex(), null, 2)], { type: "application/json" }));
    const cv = dvInfo(S.cur);
    if (cv) {
      for (const n of P.order)
        await pfWrite(
          `${pfVerDir(cv)}/travail/${pfSafe(n)}.csv`,
          new Blob([csvOf(P.tables[n].rows, P.tables[n].cols, n)], { type: "text/csv" })
        );
      for (const f of P._srcFiles || []) {
        const p = `${pfVerDir(cv)}/origine/${pfSafe(f.name)}`;
        if (!(await pfExists(p))) await pfWrite(p, f);
      }
    }
    for (const [id, snap] of Object.entries(S.archives)) {
      const v = dvInfo(id);
      if (!v) continue;
      for (const n of snap.order) {
        const p = `${pfVerDir(v)}/travail/${pfSafe(n)}.csv`;
        if (!(await pfExists(p))) await pfWrite(p, new Blob([csvOf(snap.tables[n].rows, snap.tables[n].cols, n)], { type: "text/csv" }));
      }
    }
    await pfWrite(
      "journal/journal_modifications.csv",
      new Blob([csvOf(P.log, ["Date", "Table", "Cle", "Variable", "Ancienne_valeur", "Nouvelle_valeur", "Source", "Note"])], {
        type: "text/csv"
      })
    );
    await pfWrite(
      "journal/journal_projet.csv",
      new Blob(
        [
          csvOf(
            ((P.fiche || {}).events || []).map(e => ({ Date: e.d, Evenement: e.t })),
            ["Date", "Evenement"]
          )
        ],
        { type: "text/csv" }
      )
    );
    if ((P.explos || []).length)
      await pfWrite(
        "journal/explorations.csv",
        new Blob([csvOf(exploAnnexRows(), ["Nom", "Table", "Variable", "Version", "Date", "N", "Manquants", "Anomalies", "Commentaire"])], {
          type: "text/csv"
        })
      );
    if (typeof ivFolderSave === "function") await ivFolderSave();
    if (typeof sapFolderSave === "function") await sapFolderSave();
    if (typeof mdFolderSave === "function") await mdFolderSave();
    PF.sig = sig;
    PF.last = nowISO();
    PF.err = "";
    markSaved();
    return true;
  } catch (e) {
    PF.err = String((e && e.message) || e);
    PF.ok = false;
    toast(T("Enregistrement dans le dossier du projet impossible : ", "Could not save to the project folder: ") + PF.err, "err", 9000);
    return false;
  } finally {
    PF.saving = false;
    pfBadge();
  }
}
/** Relier le projet ouvert à un dossier (choisi par l'utilisateur). */
async function pfLink() {
  if (!FS_OK) {
    toast(
      T(
        "Ce navigateur ne permet pas d'écrire dans un dossier : utilisez Chrome ou Edge, ou enregistrez le Classeur complet (Exports).",
        "This browser cannot write to a folder: use Chrome or Edge."
      ),
      "warn",
      9000
    );
    return false;
  }
  if (!isRegistered()) {
    toast(T("Enregistrez d'abord la fiche du projet (onglet Projet).", "Register the project sheet first."), "warn", 7000);
    return false;
  }
  let h;
  try {
    h = await window.showDirectoryPicker({ id: "datar", mode: "readwrite" });
  } catch (e) {
    return false;
  }
  if (!(await pfPerm(h, true))) {
    toast(T("Accès au dossier refusé.", "Folder access denied."), "err");
    return false;
  }
  try {
    const f = await pfRead(h, "projet_DatAR.json");
    const j = JSON.parse(await f.text());
    if (j.id && j.id !== P.fiche.id) {
      const ok = await modal(
        T("Dossier d'un autre projet", "Another project's folder"),
        `<p>${T(`Ce dossier contient déjà le projet « ${esc(j.acronyme || j.titre || j.id)} ». Choisissez un dossier vide ou propre à ${esc(projName())}.`, "This folder already holds another project.")}</p>`,
        [{ label: T("Choisir un autre dossier", "Pick another folder"), value: false, primary: true }]
      );
      return false;
    }
  } catch (e) {
    /* dossier neuf */
  }
  Object.assign(PF, { id: P.fiche.id, h, name: h.name, ok: true, sig: "", ro: false });
  await pfPut(P.fiche.id, { id: P.fiche.id, h, name: h.name, acronyme: P.fiche.acronyme, d: nowISO() });
  P.fiche.dossier = h.name;
  ficheEvent(T(`Projet relié au dossier « ${h.name} »`, `Project linked to folder "${h.name}"`));
  registreSave();
  const ok = await busy(T("Enregistrement du projet dans son dossier", "Saving the project to its folder"), () => pfSave(true));
  if (ok) sessLastSet(P.fiche.id, "dossier");
  if (ok)
    toast(
      T(`Projet enregistré dans le dossier « ${h.name} ». Il s'y met à jour automatiquement.`, `Project saved to "${h.name}".`),
      "ok",
      8000
    );
  return ok;
}
async function pfUnlink() {
  if (!PF.id) return;
  await pfDel(PF.id);
  if (P.fiche) {
    delete P.fiche.dossier;
    ficheEvent(T("Lien vers le dossier retiré (le dossier n'est pas touché)", "Folder link removed"));
    registreSave();
  }
  Object.assign(PF, { id: "", h: null, name: "", ok: false, sig: "" });
  pfBadge();
}
/** Ouvrir un projet depuis son dossier (lien mémorisé, ou dossier choisi). */
async function pfOpenHandle(h, expectId) {
  const f0 = await pfRead(h, "projet_DatAR.json").catch(() => null);
  let j = null;
  if (f0) {
    try {
      j = JSON.parse(await f0.text());
    } catch (e) {}
  }
  if (expectId && j && j.id && j.id !== expectId) {
    toast(T("Ce dossier contient un autre projet.", "This folder holds another project."), "err", 8000);
    return false;
  }
  let fx = null;
  if (j && j.classeur) fx = await pfRead(h, j.classeur).catch(() => null);
  if (!fx) {
    try {
      const d = await h.getDirectoryHandle("classeur");
      for await (const [n, e] of d.entries())
        if (e.kind === "file" && /_complet\.xlsx$/i.test(n)) {
          fx = await e.getFile();
          break;
        }
    } catch (e) {}
  }
  if (!fx) {
    toast(T("Aucun classeur de projet dans ce dossier (classeur/…_complet.xlsx).", "No project workbook in this folder."), "err", 8000);
    return false;
  }
  if (!(await confirmReplace())) return false;
  await busy(T(`Ouverture du projet « ${(j && j.acronyme) || h.name} »`, "Opening the project"), () => loadFiles([fx], true));
  P._srcFiles = [];
  if (!P.fiche || !P.fiche.id) return false;
  const w = await pfPerm(h, true);
  Object.assign(PF, { id: P.fiche.id, h, name: h.name, ok: w, ro: !w, sig: workSig(), last: (j && j.maj) || "" });
  await pfPut(P.fiche.id, { id: P.fiche.id, h, name: h.name, acronyme: P.fiche.acronyme, d: nowISO() });
  P.fiche.dossier = h.name;
  markSaved();
  sessLastSet(P.fiche.id, "dossier");
  afterLoad();
  ficheEvent(T(`Projet rouvert depuis le dossier « ${h.name} »`, `Project reopened from folder "${h.name}"`));
  pfBadge();
  return true;
}
async function pfOpen(id) {
  const rec = await pfGet(id);
  if (!rec || !rec.h) return false;
  if (!(await pfPerm(rec.h, true))) {
    toast(T("Accès au dossier refusé.", "Folder access denied."), "err");
    return false;
  }
  return pfOpenHandle(rec.h, id);
}
async function pfOpenPick() {
  if (FS_OK) {
    let h;
    try {
      h = await window.showDirectoryPicker({ id: "datar", mode: "readwrite" });
    } catch (e) {
      return false;
    }
    return pfOpenHandle(h);
  }
  /* Firefox, Safari : lecture d'un dossier choisi ; on prend le classeur du projet */
  const inp = document.createElement("input");
  inp.type = "file";
  inp.webkitdirectory = true;
  inp.multiple = true;
  const files = await new Promise(res => {
    inp.onchange = () => res([...inp.files]);
    inp.click();
  });
  if (!files.length) return false;
  const fx =
    files.find(f => /(^|\/)classeur\/[^/]*_complet\.xlsx$/i.test(f.webkitRelativePath || f.name)) ||
    files.find(f => /_complet\.xlsx$/i.test(f.name));
  if (!fx) {
    toast(T("Aucun classeur de projet (classeur/…_complet.xlsx) dans ce dossier.", "No project workbook in this folder."), "err", 8000);
    return false;
  }
  if (!(await confirmReplace())) return false;
  await busy(T("Ouverture du projet", "Opening the project"), () => loadFiles([fx], true));
  P._srcFiles = [];
  Object.assign(PF, { id: "", h: null, name: "", ok: false, ro: true });
  markSaved();
  afterLoad();
  pfBadge();
  toast(
    T(
      "Projet ouvert en lecture depuis le dossier. Ce navigateur ne peut pas y écrire : enregistrez avec Exports › Classeur complet et placez le fichier dans le dossier « classeur » du projet.",
      "Opened read-only: save with Exports › Full workbook and put it back in the project's classeur folder."
    ),
    "warn",
    12000
  );
  return true;
}
/** Fichier d'avertissement du sous-dossier CONFIDENTIEL/. */
async function pfConfReadme() {
  if (await pfExists("CONFIDENTIEL/LISEZ-MOI.txt")) return;
  await pfWrite(
    "CONFIDENTIEL/LISEZ-MOI.txt",
    new Blob(
      [
        [
          "FICHIERS CONFIDENTIELS — " + projName(),
          "",
          "Ce sous-dossier rassemble les fichiers nominatifs et les clés du projet : table de correspondance de la pseudonymisation, clé de masquage réversible,",
          "fichiers envoyés à l'INSEE (deces.matchid.io) et résultats reçus, exports nominatifs du statut vital.",
          "",
          "- Accès restreint aux seules personnes habilitées (porteur du projet) ; stockage sur un espace autorisé pour des données de santé.",
          "- Ne jamais transmettre ce sous-dossier avec les données pseudonymisées ni le joindre au dépôt d'une publication.",
          "- DatAR n'intègre aucun de ces fichiers au classeur du projet. Pour partager le projet sans eux, copiez le dossier sans CONFIDENTIEL/.",
          ""
        ].join("\r\n")
      ],
      { type: "text/plain" }
    )
  );
}
/** Exports : écrits dans exports/ du dossier du projet quand il est relié ; les fichiers confidentiels vont dans CONFIDENTIEL/
 *  (et sont aussi téléchargés si l'option « copie téléchargée » est cochée dans Mes projets). */
async function pfExport(filename, blob) {
  if (!PF.h || !PF.ok || !P.fiche || PF.id !== P.fiche.id) return false;
  if (pfIsConf(filename)) {
    try {
      const path = "CONFIDENTIEL/" + pfSafe(filename);
      await pfWrite(path, blob);
      await pfConfReadme();
      if (P.fiche) ficheEvent(T(`Fichier confidentiel rangé dans le dossier du projet : ${path}`, `Confidential file stored: ${path}`));
      const also = typeof APPCFG !== "undefined" && APPCFG.confDl;
      if (also) await download0(filename, blob);
      toast(
        T(
          `Fichier confidentiel enregistré dans le dossier du projet : ${path}${also ? " (et téléchargé)" : ""}. Il reste téléchargeable depuis Mes projets.`,
          `Confidential file saved to ${path}.`
        ),
        "ok",
        8000
      );
      return true;
    } catch (e) {
      PF.err = String((e && e.message) || e);
      return false;
    }
  }
  try {
    const isCl = /_complet\.xlsx$/i.test(filename);
    const path = isCl ? pfClasseur() : `exports/${nowISO().slice(0, 10)}/${pfSafe(filename)}`;
    await pfWrite(path, blob);
    if (isCl) await pfSave(true);
    toast(T(`Enregistré dans le dossier du projet : ${path}`, `Saved to the project folder: ${path}`), "ok", 6000);
    return true;
  } catch (e) {
    PF.err = String((e && e.message) || e);
    return false;
  }
}
/** Indicateur d'en-tête. */
function pfBadge() {
  const b = $("#hd-pf");
  if (!b) return;
  if (!PF.h && !PF.ro) {
    if (!P.loaded) {
      b.textContent = "";
      b.hidden = true;
      return;
    }
    b.hidden = false;
    const on = typeof sessIsOn === "function" && sessIsOn();
    b.textContent = on
      ? T(
          `Sauvegarde navigateur${SESS.last ? " · " + SESS.last.slice(11, 16) : ""}`,
          `Browser backup${SESS.last ? " · " + SESS.last.slice(11, 16) : ""}`
        )
      : T("Sauvegarde : classeur à exporter", "Backup: export the workbook");
    b.title = on
      ? T("Projet sauvegardé dans ce navigateur (Mes projets pour l'oublier)", "Backed up in this browser")
      : T(
          "Ni dossier ni sauvegarde du navigateur : exportez le classeur complet, ou reliez un dossier (Mes projets)",
          "No folder nor browser backup"
        );
    b.className = "pill " + (on ? "ok" : "warn");
    return;
  }
  b.hidden = false;
  b.title = "";
  b.textContent = PF.ro
    ? T("Dossier : lecture seule", "Folder: read-only")
    : PF.saving
      ? T(`Dossier ${PF.name} : enregistrement…`, `Folder ${PF.name}: saving…`)
      : PF.ok
        ? T(
            `Dossier ${PF.name} · enregistré ${PF.last ? PF.last.slice(11, 16) : ""}`,
            `Folder ${PF.name} · saved ${PF.last ? PF.last.slice(11, 16) : ""}`
          )
        : T(`Dossier ${PF.name} : accès à rétablir`, `Folder ${PF.name}: access needed`);
  b.className = "pill " + (PF.ok ? "ok" : "warn");
}
/* Enregistrement automatique : toutes les 30 s si le travail a changé. */
setInterval(() => {
  if (PF.ok && !PF.saving && P.loaded && workSig() !== PF.sig)
    pfSave(false).then(ok => {
      if (ok) sessLastSet(P.fiche.id, "dossier");
    });
}, 30000);

/* ---------- Reprise après rechargement de la page ----------
   1. Projet relié à un dossier : reprise depuis le dossier (déjà enregistré automatiquement).
   2. Sinon, sauvegarde facultative dans ce navigateur, activée projet par projet (elle y stocke les données) ; bouton d'oubli.
   3. Rappel non bloquant d'export après 30 min de travail ou 500 modifications journalisées sans sauvegarde. */
const SESS = { last: "", sig: "", saving: false, remind: Date.now(), logAt: 0, key: null, salt: null };
const SESS_OPT = "datar.session.optin",
  SESS_LAST = "datar.session.derniere";
const sessId = () => (typeof isRegistered === "function" && isRegistered() ? P.fiche.id : "rapide");
function sessOptIns() {
  try {
    const a = JSON.parse(localStorage.getItem(SESS_OPT) || "[]");
    return Array.isArray(a) ? a : [];
  } catch (e) {
    return [];
  }
}
function sessIsOn(id) {
  return sessOptIns().includes(id || sessId());
}
function sessSetOn(on, id) {
  id = id || sessId();
  try {
    const a = sessOptIns().filter(x => x !== id);
    if (on) a.push(id);
    localStorage.setItem(SESS_OPT, JSON.stringify(a));
  } catch (e) {
    /* stockage indisponible */
  }
}
function sessLastSet(id, how) {
  try {
    localStorage.setItem(SESS_LAST, JSON.stringify({ id, how, at: nowISO(), name: projName() }));
  } catch (e) {}
}
function sessLastGet() {
  try {
    return JSON.parse(localStorage.getItem(SESS_LAST) || "null");
  } catch (e) {
    return null;
  }
}
const sessIDB = () =>
  new Promise((res, rej) => {
    try {
      const r = indexedDB.open("datar-sessions", 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains("sessions")) r.result.createObjectStore("sessions");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) {
      rej(e);
    }
  });
async function sessOp(mode, f) {
  try {
    const db = await sessIDB();
    return await new Promise(res => {
      const tx = db.transaction("sessions", mode);
      const st = tx.objectStore("sessions");
      const q = f(st);
      tx.oncomplete = () => res(q && "result" in q ? q.result : true);
      tx.onerror = () => res(null);
      tx.onabort = () => res(null);
    });
  } catch (e) {
    return null;
  }
}
const sessGet = id => sessOp("readonly", st => st.get(id));
const sessDel = id => sessOp("readwrite", st => st.delete(id));
const sessAll = () => sessOp("readonly", st => st.getAll());
/* Chiffrement des sauvegardes du navigateur (audit S-01, 11/12/2026). Dans Chrome, toutes les pages ouvertes depuis le disque partagent
   le même stockage : une sauvegarde en clair serait lisible par n'importe quel fichier HTML local. AES-GCM 256 bits, clé dérivée
   du mot de passe (PBKDF2-SHA-256, 310 000 itérations, sel aléatoire) ; la clé ne vit qu'en mémoire, le temps de la séance. */
const SESS_ITER = 310000;
/** Sauvegarde chiffrée possible dans ce navigateur ? Il faut WebCrypto et IndexedDB ; Safari les refuse à une page ouverte depuis le disque. */
async function sessAvailable() {
  if (typeof crypto === "undefined" || !crypto.subtle) return false;
  /* essai d'écriture réel : certains navigateurs ouvrent la base mais refusent d'y écrire */
  if ((await sessOp("readwrite", st => st.put({ id: "__essai", data: new ArrayBuffer(1) }, "__essai"))) === null) return false;
  await sessDel("__essai");
  return true;
}
async function sessDerive(pw, salt, iter) {
  const k0 = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: iter || SESS_ITER, hash: "SHA-256" },
    k0,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
async function sessSetKey(pw) {
  SESS.salt = crypto.getRandomValues(new Uint8Array(16));
  SESS.key = await sessDerive(pw, SESS.salt);
}
/** Demande le mot de passe (deux fois s'il est nouveau) ; null si annulé. */
async function sessAskPw(isNew, lead) {
  let msg = "";
  for (;;) {
    const v = await modal(
      T("Mot de passe de la sauvegarde", "Backup password"),
      `<p>${esc(lead || "")}${esc(msg)}${isNew ? T("Au moins 8 caractères. Il n'est enregistré nulle part : s'il est perdu, la sauvegarde ne peut plus être relue (le dossier du projet et les classeurs exportés ne sont pas concernés).", "At least 8 characters. It is stored nowhere: if lost, the backup cannot be read.") : ""}</p>
      <label class="fl-l">${T("Mot de passe", "Password")} <input type="password" id="sp-1" autocomplete="${isNew ? "new-password" : "current-password"}"></label>${isNew ? `<label class="fl-l">${T("Confirmation", "Confirm")} <input type="password" id="sp-2" autocomplete="new-password"></label>` : ""}`,
      [
        { label: T("Annuler", "Cancel"), value: null },
        {
          label: T("Valider", "OK"),
          primary: true,
          value: ov => ({ a: $("#sp-1", ov).value, b: isNew ? $("#sp-2", ov).value : $("#sp-1", ov).value })
        }
      ],
      {
        noConfirm: true,
        onOpen: ov => {
          const i = $("#sp-1", ov);
          if (i) i.focus();
        }
      }
    );
    if (!v) return null;
    if (isNew && v.a.length < 8) {
      msg = T("Trop court (8 caractères au moins). ", "Too short. ");
      continue;
    }
    if (v.a !== v.b) {
      msg = T("Les deux saisies diffèrent. ", "Entries differ. ");
      continue;
    }
    if (!v.a) {
      msg = "";
      continue;
    }
    return v.a;
  }
}
async function sessSave(force) {
  if (!P.loaded || !sessIsOn() || SESS.saving) return false;
  const sig = workSig();
  if (!force && sig === SESS.sig) return true;
  SESS.saving = true;
  if (!SESS.key) {
    SESS.saving = false;
    pfBadge();
    return false;
  } /* pas de mot de passe dans cette séance : rien n'est écrit en clair */
  try {
    const plain = new Uint8Array(await wbBlob(buildWorkbook()).arrayBuffer());
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, SESS.key, plain);
    const ok = await sessOp("readwrite", st =>
      st.put(
        {
          id: sessId(),
          name: projName(),
          at: nowISO(),
          data: ct /* ArrayBuffer et non Blob : Safari refuse les Blob dans IndexedDB en navigation privée ou éphémère */,
          enc: { v: 1, alg: "AES-GCM", kdf: "PBKDF2-SHA-256", iter: SESS_ITER, salt: Array.from(SESS.salt), iv: Array.from(iv) },
          rows: P.order.reduce((a, n) => a + P.tables[n].rows.length, 0)
        },
        sessId()
      )
    );
    if (ok !== null) {
      SESS.sig = sig;
      SESS.last = nowISO();
      sessLastSet(sessId(), "navigateur");
    }
    return ok !== null;
  } catch (e) {
    return false;
  } finally {
    SESS.saving = false;
    pfBadge();
  }
}
async function sessForget(id) {
  id = id || sessId();
  await sessDel(id);
  sessSetOn(false, id);
  if (id === sessId()) {
    SESS.last = "";
    SESS.sig = "";
  }
  pfBadge();
}
async function sessResume(id, pw) {
  const rec = await sessGet(id);
  const raw = rec && (rec.data || rec.blob); /* data : ArrayBuffer (depuis le 12/12/2026) ; blob : sauvegardes plus anciennes */
  if (!raw) {
    toast(T("Sauvegarde introuvable.", "Backup not found."), "warn");
    return false;
  }
  if (P.loaded && !(await confirmReplace())) return false;
  let blob = raw instanceof Blob ? raw : new Blob([raw]),
    key = null,
    salt = null;
  if (rec.enc) {
    for (let tries = 0; ; tries++) {
      const p = pw !== undefined ? pw : await sessAskPw(false, tries ? T("Mot de passe incorrect. ", "Wrong password. ") : "");
      if (p === null) return false;
      salt = new Uint8Array(rec.enc.salt);
      key = await sessDerive(p, salt, rec.enc.iter);
      try {
        blob = new Blob([await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(rec.enc.iv) }, key, await blob.arrayBuffer())]);
        break;
      } catch (e) {
        if (pw !== undefined) {
          toast(T("Mot de passe incorrect.", "Wrong password."), "err");
          return false;
        }
      }
    }
  }
  const f = new File([blob], pfSafe(rec.name || "session") + "_complet.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
  await busy(T("Reprise de la session", "Resuming the session"), () => loadFiles([f], true));
  P._srcFiles = [];
  SESS.sig = workSig();
  SESS.last = rec.at;
  if (key) {
    SESS.key = key;
    SESS.salt = salt;
  }
  markSaved();
  afterLoad();
  if (!rec.enc) {
    /* ancienne sauvegarde en clair : la chiffrer maintenant (recommandé) */ const p = await sessAskPw(
      true,
      T(
        "Cette sauvegarde avait été écrite sans chiffrement. Choisissez un mot de passe pour la chiffrer ; l'ancienne copie en clair sera remplacée. ",
        "This backup was not encrypted. Choose a password to encrypt it. "
      )
    );
    if (p !== null) {
      await sessSetKey(p);
      sessSetOn(true);
      await sessSave(true);
      toast(T("Sauvegarde du navigateur chiffrée.", "Browser backup encrypted."), "ok");
    } else
      toast(
        T(
          "La sauvegarde reste en clair dans ce navigateur : chiffrez-la (Mes projets) ou oubliez-la.",
          "The backup stays unencrypted in this browser."
        ),
        "warn",
        9000
      );
  }
  if (P.fiche)
    ficheEvent(
      T(
        `Session reprise depuis la sauvegarde du navigateur du ${String(rec.at).slice(0, 16).replace("T", " à ")}`,
        "Session resumed from the browser backup"
      )
    );
  toast(T("Session reprise.", "Session resumed."), "ok");
  return true;
}
/** Bandeau de reprise (Accueil, Mes projets) : dernier projet relié à un dossier, sauvegardes de ce navigateur. */
async function sessResumeFill(el) {
  if (!el || P.loaded) return;
  const L = sessLastGet();
  const items = [];
  if (L && L.how === "dossier" && FS_OK) {
    const rec = await pfGet(L.id);
    if (rec && rec.h)
      items.push(
        `<li>📁 ${T(`Projet « ${esc(rec.acronyme || L.name || rec.name)} » (dossier « ${esc(rec.name)} », enregistré le ${esc(String(L.at).slice(0, 16).replace("T", " à "))})`, `Project "${esc(rec.acronyme || rec.name)}" (folder "${esc(rec.name)}")`)} <button class="btn xs pri" data-sr-dir="${esc(L.id)}">${T("Reprendre depuis le dossier", "Resume from folder")}</button></li>`
      );
  }
  const all = (await sessAll()) || [];
  all
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .forEach(r =>
      items.push(
        `<li>💾 ${T(`Session « ${esc(r.name)} » du ${esc(String(r.at).slice(0, 16).replace("T", " à "))} (${r.rows} ligne(s)${r.enc ? ", chiffrée" : ", non chiffrée : à chiffrer"})`, `Session "${esc(r.name)}" of ${esc(String(r.at).slice(0, 16))}`)} <button class="btn xs pri" data-sr-nav="${esc(r.id)}">${T("Reprendre la session", "Resume session")}</button> <button class="btn xs" data-sr-del="${esc(r.id)}">${T("Oublier", "Forget")}</button></li>`
      )
    );
  if (!items.length) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML = `<div class="card warnd"><h3>${T("Reprendre le travail", "Resume work")}</h3><ul class="plain">${items.join("")}</ul><p class="muted small">${T("Les sauvegardes du navigateur contiennent les données du projet : « Oublier » les efface de ce navigateur (le dossier et les classeurs exportés ne sont pas touchés).", "Browser backups hold project data: Forget erases them from this browser.")}</p></div>`;
  $$("[data-sr-dir]", el).forEach(b => (b.onclick = () => pfOpen(b.dataset.srDir)));
  $$("[data-sr-nav]", el).forEach(b => (b.onclick = () => sessResume(b.dataset.srNav)));
  $$("[data-sr-del]", el).forEach(
    b =>
      (b.onclick = async () => {
        const ok = await modal(
          T("Oublier la sauvegarde", "Forget backup"),
          `<p>${T("La sauvegarde de ce navigateur sera effacée définitivement. Le dossier du projet et les classeurs exportés ne sont pas touchés.", "The browser backup will be erased.")}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: false },
            { label: T("Oublier", "Forget"), value: true, primary: true }
          ]
        );
        if (ok) {
          await sessForget(b.dataset.srDir || b.dataset.srDel);
          sessResumeFill(el);
        }
      })
  );
}
/** Réglage de la sauvegarde du navigateur pour le projet ouvert (Mes projets). */
function sessCardHTML() {
  if (!P.loaded) return "";
  const on = sessIsOn();
  return `<div class="sess-c"><label class="chk"><input type="checkbox" id="sess-on" ${on ? "checked" : ""}> ${T("Sauvegarder aussi ce projet dans ce navigateur (reprise après un rechargement de la page)", "Also back up this project in this browser")}</label>
  <span class="muted small">${on ? T(`Dernière sauvegarde : ${SESS.last ? esc(SESS.last.slice(0, 16).replace("T", " à ")) : "en cours"}.`, `Last backup: ${SESS.last ? esc(SESS.last.slice(0, 16)) : "pending"}.`) : T("Désactivée : les données ne sont pas copiées dans le navigateur. Le dossier du projet ou le classeur complet exporté restent la référence.", "Off: data are not copied into the browser.")}</span>${on && !SESS.key ? ` <span class="pill warn">${T("en pause : mot de passe non saisi dans cette séance", "paused: no password in this session")}</span> <button class="btn xs" id="sess-pw">${T("Saisir le mot de passe", "Enter password")}</button>` : ""}${on ? ` <button class="btn xs" id="sess-forget">${T("Oublier la sauvegarde du navigateur", "Forget browser backup")}</button>` : ""}</div>`;
}
function sessBind(host, rerender) {
  const cb = $("#sess-on", host);
  if (cb)
    cb.onchange = async () => {
      if (cb.checked && !(await sessAvailable())) {
        cb.checked = false;
        toast(
          T(
            "Sauvegarde du navigateur indisponible ici : ce navigateur n'autorise pas le stockage chiffré pour une page ouverte depuis le disque (c'est le cas de Safari). Reliez le projet à un dossier ou exportez le classeur complet.",
            "Browser backup unavailable here: this browser does not allow encrypted storage for a page opened from disk (e.g. Safari). Link the project to a folder or export the complete workbook."
          ),
          "warn",
          10000
        );
        return;
      }
      if (cb.checked) {
        const ok = await modal(
          T("Sauvegarde dans le navigateur", "Browser backup"),
          `<p>${T("Une copie complète du projet, données comprises, sera gardée dans ce navigateur et mise à jour toutes les 20 secondes après une modification. Elle est chiffrée (AES-256) avec un mot de passe que vous allez choisir : sans lui, personne ne peut la relire, pas même vous. N'activez cette option que sur un poste autorisé pour des données de santé. Vous pourrez l'oublier à tout moment.", "A full copy of the project, data included, will be kept in this browser. Only enable this on a computer authorised for health data.")}</p>`,
          [
            { label: T("Annuler", "Cancel"), value: false },
            { label: T("Activer", "Enable"), value: true, primary: true }
          ]
        );
        if (!ok) {
          cb.checked = false;
          return;
        }
        const p = await sessAskPw(true, "");
        if (p === null) {
          cb.checked = false;
          return;
        }
        await sessSetKey(p);
        sessSetOn(true);
        await sessSave(true);
      } else await sessForget();
      rerender();
    };
  const fg = $("#sess-forget", host);
  if (fg)
    fg.onclick = async () => {
      await sessForget();
      rerender();
    };
  const pw = $("#sess-pw", host);
  if (pw)
    pw.onclick = async () => {
      const p = await sessAskPw(
        true,
        T(
          "La sauvegarde de ce projet sera de nouveau écrite, chiffrée avec ce mot de passe. ",
          "The backup will be written again, encrypted with this password. "
        )
      );
      if (p === null) return;
      await sessSetKey(p);
      await sessSave(true);
      rerender();
    };
}
setInterval(() => {
  if (P.loaded && sessIsOn() && !SESS.saving && workSig() !== SESS.sig) sessSave(false);
  /* rappel d'export : 30 min ou 500 modifications sans dossier ni sauvegarde */
  if (P.loaded && !PF.ok && isDirty() && (Date.now() - SESS.remind > 30 * 60000 || (P.log || []).length - SESS.logAt >= 500)) {
    SESS.remind = Date.now();
    SESS.logAt = (P.log || []).length;
    toast(
      T(
        "Pensez à sauvegarder : Exports › Classeur complet, ou reliez le projet à un dossier (Mes projets). Un rechargement de la page perdrait le travail non sauvegardé.",
        "Remember to save: export the complete workbook or link a folder."
      ),
      "warn",
      12000
    );
  }
}, 20000);
