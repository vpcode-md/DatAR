// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   « Exécuter et comparer » : exécute dans le navigateur le script R (webR) ou Python (Pyodide) généré par l'application,
   sur le classeur complet du projet, puis compare les nombres affichés par le script à ceux de l'application.
   - Les moteurs R et Python ne sont pas embarqués (plus de 50 Mo chacun) : ils sont téléchargés depuis leurs sites officiels,
     au premier usage et après accord explicite, avec les paquets dont le script a besoin.
   - Les données ne quittent pas le poste : le classeur est écrit dans le système de fichiers virtuel du navigateur, et le
     script s'exécute localement. Seuls les moteurs et paquets sont téléchargés.
   ===================================================================== */
const RUNENG = i18nLazy(() => ({
  R: { name: "webR 0.6.1", base: "https://webr.r-wasm.org/v0.6.1/", repo: "https://repo.r-wasm.org/", size: T("environ 40 Mo, plus les paquets R utilisés par le script (readxl, dplyr, survival…), 5 à 60 Mo", "about 40 MB plus the R packages the script uses") },
  py: { name: "Pyodide 0.27.7", base: "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/", size: T("environ 15 Mo, plus numpy, pandas, scipy, statsmodels, matplotlib et openpyxl, environ 60 Mo", "about 15 MB plus numpy, pandas, scipy, statsmodels, matplotlib and openpyxl, about 60 MB") } }));
const RUNST = { ok: {}, R: null, py: null };
/** Paquets R appelés par un script : library(x), require(x), requireNamespace("x"), x:: (hors paquets de base). */
function runRPkgs(code) { const base = new Set(["base", "stats", "utils", "graphics", "grDevices", "methods", "grid", "splines", "stats4", "tools", "parallel", "compiler", "datasets", "webr"]);
  const s = new Set(); for (const re of [/library\(\s*["']?([A-Za-z][\w.]*)/g, /require\(\s*["']?([A-Za-z][\w.]*)/g, /requireNamespace\(\s*["']([A-Za-z][\w.]*)/g, /\b([A-Za-z][\w.]*)::/g]) { let m; while ((m = re.exec(code))) s.add(m[1]); }
  return [...s].filter(p => !base.has(p)); }
async function runConsent(lang) { if (RUNST.ok[lang]) return true; const E = RUNENG[lang];
  const v = await modal(T(`Exécuter le script ${lang === "R" ? "R" : "Python"} dans l'application`, `Run the ${lang === "R" ? "R" : "Python"} script in the app`),
    `<p>${T(`Le moteur <b>${E.name}</b> n'est pas inclus dans DatAR. Pour exécuter le script ici, il sera téléchargé depuis son site officiel (<code>${E.base}</code>) : ${E.size}. Une connexion Internet est nécessaire la première fois.`, `The ${E.name} engine will be downloaded from ${E.base} (${E.size}).`)}</p>
     <p><b>${T("Vos données ne sont pas envoyées.", "Your data are not sent.")}</b> ${T("Le classeur du projet est écrit dans la mémoire du navigateur et le script s'exécute sur ce poste. Seuls le moteur et les paquets sont téléchargés.", "The workbook stays in the browser's memory; the script runs on this computer.")}</p>
     <p class="muted small">${T("L'accord vaut pour cette session ; le téléchargement est noté au journal du projet.", "Consent lasts for this session and is logged.")}</p>`,
    [{ label: T("Annuler", "Cancel"), value: false }, { label: T("Télécharger le moteur et exécuter", "Download the engine and run"), primary: true, value: true }]);
  if (v) { RUNST.ok[lang] = true; if (P.loaded) P.log.push({ Date: nowISO(), Table: "—", Cle: "—", Variable: "(moteur " + lang + ")", Ancienne_valeur: "", Nouvelle_valeur: E.name + " " + T("téléchargé pour exécuter un script généré", "downloaded to run a generated script"), Source: T("Exécuter et comparer", "Run and compare"), Note: E.base }); }
  return !!v; }
async function runLoadR(say) { if (RUNST.R) return RUNST.R; const E = RUNENG.R; say(T("Téléchargement de webR…", "Downloading webR…"));
  const { WebR } = await import(E.base + "webr.mjs"); /* canal PostMessage hors isolement cross-origin (fichier local) : le canal SharedArrayBuffer exigerait des en-têtes COOP/COEP */
  const w = new WebR({ baseUrl: E.base, repoUrl: E.repo, channelType: globalThis.crossOriginIsolated ? 0 : 3 }); await w.init(); RUNST.R = w; return w; }
async function runLoadPy(say) { if (RUNST.py) return RUNST.py; const E = RUNENG.py; say(T("Téléchargement de Pyodide…", "Downloading Pyodide…"));
  const m = await import(E.base + "pyodide.mjs"); const py = await m.loadPyodide({ indexURL: E.base }); RUNST.py = py; return py; }
/** Exécute le code ; renvoie { out, err }. */
async function runScript(lang, code, say) {
  const wb = buildWorkbook(); const bytes = new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true })); const fname = slug(projName()) + "_complet.xlsx";
  if (lang === "R") { const w = await runLoadR(say); const pk = runRPkgs(code); if (pk.length) { say(T(`Installation des paquets R : ${pk.join(", ")}…`, `Installing R packages: ${pk.join(", ")}…`)); await w.installPackages(pk, { quiet: true }); }
    try { await w.FS.mkdir("/home/web_user/datar"); } catch (e) { /* existe */ } await w.FS.writeFile("/home/web_user/datar/" + fname, bytes);
    say(T("Exécution du script R…", "Running the R script…")); const sh = await new w.Shelter();
    try { const r = await sh.captureR(`setwd("/home/web_user/datar"); options(width = 200); grDevices::pdf(NULL)\n` + code, { withAutoprint: true, captureStreams: true, captureConditions: false });
      return { out: r.output.filter(o => o.type === "stdout" || o.type === "message").map(o => String(o.data)).join("\n"), err: r.output.filter(o => o.type === "stderr").map(o => String(o.data)).join("\n") }; }
    catch (e) { return { out: "", err: String(e && e.message || e) }; } finally { sh.purge(); } }
  const py = await runLoadPy(say); const out = [], err = []; py.setStdout({ batched: s => out.push(s) }); py.setStderr({ batched: s => err.push(s) });
  say(T("Chargement des paquets Python…", "Loading Python packages…")); await py.loadPackage(["numpy", "pandas", "openpyxl", "micropip"]); await py.loadPackagesFromImports(code);
  try { py.FS.mkdir("/home/pyodide/datar"); } catch (e) { /* existe */ } py.FS.writeFile("/home/pyodide/datar/" + fname, bytes);
  say(T("Exécution du script Python…", "Running the Python script…"));
  try { await py.runPythonAsync(`import os, matplotlib\nmatplotlib.use("Agg")\nos.chdir("/home/pyodide/datar")\n` + code); } catch (e) { err.push(String(e && e.message || e)); }
  return { out: out.join("\n"), err: err.join("\n") }; }
/** Nombres de l'application (cellules du tableau) retrouvés dans la sortie du script. Les entiers de 0 à 9 sont ignorés (trop fréquents pour être probants). */
function runCompare(R, text) { const cells = []; (R && R.rows || []).forEach(r => (r.c || []).forEach(c => cells.push(String(c ?? "").replace(/<[^>]+>/g, " "))));
  const toks = s => (s.match(/[−-]?\d+(?:[   ]\d{3})*(?:[.,]\d+)?/g) || []).map(x => x.replace(/[   ]/g, "").replace("−", "-").replace(",", "."));
  const want = [...new Set(cells.flatMap(toks))].filter(x => !/^-?\d$/.test(x)); const have = new Set(toks(String(text)));
  const hv = [...have].map(Number).filter(isFinite);
  const found = want.filter(x => { if (have.has(x)) return true; const d = (x.split(".")[1] || "").length; const v = Number(x); const tol = 0.5 * Math.pow(10, -d) + 1e-12; return hv.some(h => Math.abs(h - v) <= tol); });
  return { n: want.length, k: found.length, miss: want.filter(x => !found.includes(x)) }; }
async function runAndCompare(spec, lang, code) {
  if (!P.loaded) { toast(T("Ouvrez d'abord un projet.", "Open a project first."), "warn"); return; } if (!(await runConsent(lang))) return;
  const ov = document.createElement("div"); ov.className = "ov"; ov.innerHTML = `<div class="dlg wide" role="dialog" aria-modal="true" aria-label="${T("Exécuter et comparer", "Run and compare")}"><h3>${T("Exécuter et comparer", "Run and compare")} — ${lang === "R" ? "R" : "Python"}</h3><div class="dlg-b"><p role="status" class="run-st">${T("Préparation…", "Preparing…")}</p><div class="run-res"></div></div><div class="dlg-f"><button class="btn pri" data-x>${T("Fermer", "Close")}</button></div></div>`;
  document.body.appendChild(ov); const st = $(".run-st", ov), box = $(".run-res", ov); $("[data-x]", ov).onclick = () => ov.remove(); const say = s => { st.textContent = s; };
  let res; const t0 = performance.now(); try { res = await runScript(lang, code, say); } catch (e) { say(T("Échec : ", "Failed: ") + (e && e.message || e) + T(" — vérifiez la connexion Internet (premier chargement du moteur).", " — check the Internet connection.")); return; }
  const sec = ((performance.now() - t0) / 1000).toFixed(0); const R = spec && spec.kind !== "figure" ? runAnalysis(spec) : null; const C = R ? runCompare(R, res.out) : null;
  const verdict = !C || !C.n ? `<p class="muted">${T("Pas de tableau de nombres à comparer (figure ou analyse sans valeur chiffrée) : vérifiez la sortie ci-dessous.", "No numbers to compare: check the output below.")}</p>`
    : `<p class="pill ${C.k === C.n ? "ok" : C.k >= 0.9 * C.n ? "warn" : "err"}">${T(`${C.k} valeur(s) sur ${C.n} du tableau de l'application retrouvée(s) dans la sortie du script`, `${C.k} of ${C.n} values of the app's table found in the script output`)}</p>${C.miss.length ? `<p class="small">${T("Non retrouvées (arrondi, autre mise en forme ou écart à examiner) : ", "Not found: ")}${C.miss.slice(0, 30).map(esc).join(" · ")}${C.miss.length > 30 ? " …" : ""}</p>` : ""}`;
  say(T(`Terminé en ${sec} s.`, `Done in ${sec} s.`));
  box.innerHTML = verdict + (res.err ? `<details open><summary>${T("Messages d'erreur ou d'avertissement", "Errors and warnings")}</summary><pre class="code" tabindex="0">${esc(res.err.slice(0, 20000))}</pre></details>` : "") + `<details ${C && C.k === C.n ? "" : "open"}><summary>${T("Sortie du script", "Script output")}</summary><pre class="code" tabindex="0">${esc(res.out.slice(0, 60000))}</pre></details>`;
  if (P.loaded) P.log.push({ Date: nowISO(), Table: "—", Cle: "—", Variable: "(script " + lang + ")", Ancienne_valeur: "", Nouvelle_valeur: C && C.n ? `${C.k}/${C.n}` : "—", Source: T("Exécuter et comparer", "Run and compare"), Note: (spec && spec.title) || "" }); }
