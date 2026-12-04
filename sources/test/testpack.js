/* =====================================================================
   VERSION DE TEST (construite par « python3 build.py --test pack.json ») : quatre projets d'étude synthétiques
   intégrés — données entièrement fictives — pour essayer toutes les fonctions de l'application, hors LLM.
   Ce module n'est pas inclus dans DatAR.html ni dans index.html.
   ===================================================================== */
const TESTPACK = (() => { try { const el = document.getElementById("datar-testpack"); return el ? JSON.parse(el.textContent) : null; } catch (e) { return null; } })();
/* fiches pré-enregistrées dans la liste « Mes projets » de ce navigateur (sans écraser un projet déjà enregistré) */
(() => { if (!TESTPACK) return; try { const K = "datalab.registre.v1"; const a = JSON.parse(localStorage.getItem(K) || "[]");
    for (const p of TESTPACK.projets) if (!a.some(x => x.id === p.id)) a.push(Object.assign({ id: p.id, acronyme: p.acronyme, titre: p.titre, date: p.fiche.date, maj: p.fiche.date, faites: 0, total: 0, fichier: p.classeurNom || "", fiche: p.fiche }, p.registre || {}, { test: true }));
    localStorage.setItem(K, JSON.stringify(a.slice(0, 50))); } catch (e) { /* stockage indisponible : les projets restent ouvrables depuis le cadre « Version de test » */ }
  const h = document.querySelector("header"); if (h) { const s = document.createElement("span"); s.className = "pill warn"; s.id = "hd-test"; s.textContent = "VERSION DE TEST — données synthétiques"; s.title = "Quatre projets fictifs intégrés, pour essayer l'application. Aucune donnée réelle."; const n = h.querySelector("#pname"); h.insertBefore(s, n); } })();
const tpBytes = b64 => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const tpFile = (x, type) => new File([tpBytes(x.b64)], x.nom, { type: type || "" });
/** Ouvre un projet du pack (appelé par Mes projets avant la recherche d'un dossier). Renvoie true si le projet fait partie du pack. */
/** Le plan d'analyse (rangé dans la fiche) est repris du registre : il survit à la réouverture d'un projet de test. */
function tpKeepSap(id) { const r = registreLire().find(x => x.id === id); if (P.fiche && P.fiche.id === id && r && r.fiche && r.fiche.sap && !P.fiche.sap) P.fiche.sap = r.fiche.sap; }
async function testPackOpen(id) { if (!TESTPACK) return false; const p = TESTPACK.projets.find(x => x.id === id); if (!p) return false;
  if (P.loaded && !(await confirmReplace())) return true; const fiche = JSON.parse(JSON.stringify(p.fiche));
  if (p.kind === "fusion") { const files = p.bruts.map(x => tpFile(x)); await busy(T("Lecture des fichiers bruts du projet de test", "Reading the test project's raw files"), () => loadFiles(files, true, { noTarget: true }));
    P.mode = "fusion"; P.fiche = fiche; tpKeepSap(id); ficheEvent(T("Projet de test ouvert : fusion des fichiers bruts", "Test project opened: merging raw files")); showImportNotes(); await fusionStart(); if (!P.fiche || P.fiche.id !== fiche.id) P.fiche = fiche; markSaved(); afterLoad(); go("controle");
    toast(T("FUSION-PAVM : quatre fichiers bruts chargés (eCRF, extraction du DPI, table de correspondance IPP, microbiologie). Suivez le guide de test, partie FUSION-PAVM.", "FUSION-PAVM: four raw files loaded."), "info", 12000); return true; }
  await busy(T(`Ouverture du projet de test ${p.acronyme}`, `Opening test project ${p.acronyme}`), () => loadFiles([new File([tpBytes(p.classeur)], p.classeurNom)], true)); P._srcFiles = []; tpKeepSap(id); markSaved(); afterLoad(); go("projets");
  toast(T(`${p.acronyme} ouvert (données synthétiques). Reliez-le à un dossier pour tester l'enregistrement automatique, ou utilisez le dossier projets_test/${p.acronyme} fourni.`, `${p.acronyme} opened.`), "ok", 9000); return true; }
/** Cadre « Version de test » de Mes projets : projets du pack et fichiers d'essai à télécharger. */
function testPackHTML() { if (!TESTPACK) return ""; const files = [];
  TESTPACK.projets.forEach(p => { if (p.nouvelleVersion) files.push([p.acronyme, p.nouvelleVersion, T("nouvelle extraction (Mes projets › Importer une nouvelle version des données)", "new extraction")]);
    (p.comptesRendus || []).forEach(x => files.push([p.acronyme, x, /\.png$/i.test(x.nom) ? T("image pour l'OCR (Saisie assistée)", "image for OCR") : T("compte rendu à coller (Saisie assistée)", "report to paste")]));
    (p.insee || []).forEach(x => files.push([p.acronyme, x, /identites/.test(x.nom) ? T("fichier d'identité fictif (Statut vital, étape 1)", "fictitious identity file") : T("faux résultat matchID de l'envoi E1 (Statut vital, étape 3)", "fake matchID result")]));
    if (p.kind === "fusion") p.bruts.forEach(x => files.push([p.acronyme, x, T("fichier brut à fusionner", "raw file to merge")])); });
  return `<div class="card warnd" id="tp-card"><h3>${T("Version de test : 4 projets synthétiques", "Test version: 4 synthetic projects")}</h3><p class="small">${T("Toutes les données sont fictives. Ouvrez un projet dans la liste ci-dessous (bouton « Ouvrir ») ; le guide de test (GUIDE_DE_TEST.md, à côté de ce fichier) décrit, projet par projet, ce qu'il faut essayer et ce qu'on doit observer.", "All data are fictitious.")}</p>
    <table class="data"><thead><tr><th>${T("Projet", "Project")}</th><th>${T("Ouvrir", "Open")}</th><th>${T("Ce qu'il permet de tester", "What it tests")}</th></tr></thead><tbody>${TESTPACK.projets.map(p => `<tr><td><b>${esc(p.acronyme)}</b><div class="small muted">${esc(p.titre)}</div></td><td><button class="btn xs pri" data-tpo="${esc(p.id)}">${T("Ouvrir", "Open")}</button></td><td class="small">${esc(TP_ROLE[p.acronyme] || "")}</td></tr>`).join("")}</tbody></table>
    <details><summary>${T(`Fichiers d'essai (${files.length})`, `Test files (${files.length})`)}</summary><table class="data"><tbody>${files.map(([a, x, r], k) => `<tr><td>${esc(a)}</td><td class="small">${esc(x.nom)}</td><td class="small muted">${esc(r)}</td><td><button class="btn xs" data-tpf="${k}">${T("Télécharger", "Download")}</button></td></tr>`).join("")}</tbody></table></details></div>`; }
const TP_ROLE = { "SEPSIS-LAC": "Cohorte : anomalies à corriger, Tableau 1, régression logistique, survie, score de propension, modèle mixte, explorations gardées, nouvelle version des données (extraction de mars).",
  "FUSION-PAVM": "Fusion multisource : eCRF + DPI (CSV Windows-1252, formats de dates hétérogènes, identités fictives à pseudonymiser) + table de correspondance (un doublon) + microbiologie ; concordance et Bland-Altman.",
  "CARDIO-RCT": "Essai randomisé : SPSS avec étiquettes, Stata long, EuroSCORE II, GEE, win ratio, CONSORT ; statut vital INSEE (fichier d'identité et faux résultat matchID).",
  "DIAG-PCT": "Étude diagnostique : export REDCap (instrument répété), ROC/DeLong, kappa, Bland-Altman ; saisie assistée (comptes rendus, OCR d'une image)." };
function testPackBind(host) { if (!TESTPACK) return; $$("[data-tpo]", host).forEach(b => b.onclick = () => testPackOpen(b.dataset.tpo));
  const files = []; TESTPACK.projets.forEach(p => { if (p.nouvelleVersion) files.push(p.nouvelleVersion); (p.comptesRendus || []).forEach(x => files.push(x)); (p.insee || []).forEach(x => files.push(x)); if (p.kind === "fusion") p.bruts.forEach(x => files.push(x)); });
  $$("[data-tpf]", host).forEach(b => b.onclick = () => { const x = files[+b.dataset.tpf]; download0(x.nom, new Blob([tpBytes(x.b64)])); }); }
