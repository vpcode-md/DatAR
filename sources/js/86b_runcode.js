// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   « Exécuter et comparer » : exécute dans le navigateur le script R (webR) ou Python (Pyodide) généré par l'application,
   sur le classeur complet du projet, puis compare les nombres affichés par le script à ceux de l'application.
   - Les moteurs R et Python ne sont pas embarqués (plus de 50 Mo chacun) : ils viennent du pack moteurs publié avec chaque version
     (hors ligne, vérifié) ou sont téléchargés depuis leurs sites officiels, au premier usage et après accord explicite.
   - Ils tournent dans un cadre isolé (86c_moteurs.js) qui n'a accès ni au document ni au stockage de DatAR.
   - Les données ne quittent pas le poste : le classeur est écrit dans le système de fichiers virtuel du navigateur, et le
     script s'exécute localement. Seuls les moteurs et paquets sont téléchargés.
   ===================================================================== */
const RUNENG = i18nLazy(() => ({
  R: {
    name: "webR 0.6.1",
    base: "https://webr.r-wasm.org/v0.6.1/",
    repo: "https://repo.r-wasm.org/",
    size: T(
      "environ 40 Mo, plus les paquets R utilisés par le script (readxl, dplyr, survival…), 5 à 60 Mo",
      "about 40 MB plus the R packages the script uses"
    )
  },
  py: {
    name: "Pyodide 0.27.7",
    base: "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/",
    size: T(
      "environ 15 Mo, plus numpy, pandas, scipy, statsmodels, matplotlib et openpyxl, environ 60 Mo",
      "about 15 MB plus numpy, pandas, scipy, statsmodels, matplotlib and openpyxl, about 60 MB"
    )
  }
}));
const RUNST = { ok: {} };
/** Paquets R appelés par un script : library(x), require(x), requireNamespace("x"), x:: (hors paquets de base). */
function runRPkgs(code) {
  const base = new Set([
    "base",
    "stats",
    "utils",
    "graphics",
    "grDevices",
    "methods",
    "grid",
    "splines",
    "stats4",
    "tools",
    "parallel",
    "compiler",
    "datasets",
    "webr"
  ]);
  const s = new Set();
  for (const re of [
    /library\(\s*["']?([A-Za-z][\w.]*)/g,
    /require\(\s*["']?([A-Za-z][\w.]*)/g,
    /requireNamespace\(\s*["']([A-Za-z][\w.]*)/g,
    /\b([A-Za-z][\w.]*)::/g
  ]) {
    let m;
    while ((m = re.exec(code))) s.add(m[1]);
  }
  return [...s].filter(p => !base.has(p));
}
async function runConsent(lang) {
  if (RUNST.ok[lang]) return true;
  const E = RUNENG[lang];
  const ref = !!(PACK_REF && PACK_REF.files);
  const v = await modal(
    T(
      `Exécuter le script ${lang === "R" ? "R" : "Python"} dans l'application`,
      `Run the ${lang === "R" ? "R" : "Python"} script in the app`
    ),
    `<p>${T(`Le moteur <b>${E.name}</b> n'est pas inclus dans DatAR. Deux possibilités :`, `The ${E.name} engine is not included in DatAR. Two options:`)}</p>
     <ul><li>${ENG.packInfo ? T(`<b>pack moteurs chargé</b> (${esc(ENG.packInfo.name)}, ${ENG.packInfo.mo} Mo, vérifié) : exécution hors ligne, aucune connexion ;`, `<b>engine pack loaded</b>: offline run;`) : ref ? T("<b>pack moteurs</b> (fichier .zip publié avec cette version de DatAR) : exécution hors ligne, aucune connexion ; chaque fichier est vérifié avant usage ;", "<b>engine pack</b> (zip published with this DatAR version): offline, verified;") : T("<b>pack moteurs</b> : non disponible pour cette construction de DatAR (seules les versions publiées en ont un) ;", "<b>engine pack</b>: not available for this build;")}</li>
     <li>${T(`<b>téléchargement</b> depuis le site officiel (<code>${E.base}</code>) : ${E.size}.`, `<b>download</b> from ${E.base} (${E.size}).`)}</li></ul>
     <p><b>${T("Vos données ne sont pas envoyées.", "Your data are not sent.")}</b> ${T("Le moteur tourne dans un cadre isolé de DatAR : il ne reçoit que le classeur du projet et le script, n'a accès ni aux autres données ni au stockage du navigateur, et ne peut se connecter qu'aux sites officiels des moteurs (téléchargement) ou à rien du tout (pack).", "The engine runs in a frame isolated from DatAR; it only receives the workbook and the script.")}</p>
     <p class="muted small">${T("L'accord vaut pour cette session ; il est noté au journal du projet.", "Consent lasts for this session and is logged.")}</p>`,
    [
      { label: T("Annuler", "Cancel"), value: false },
      ...(ENG.packInfo
        ? [{ label: T("Exécuter avec le pack", "Run with the pack"), primary: true, value: "pack" }]
        : ref
          ? [{ label: T("Choisir le pack moteurs…", "Choose the engine pack…"), primary: true, value: "pick" }]
          : []),
      { label: T("Télécharger le moteur et exécuter", "Download the engine and run"), primary: !ENG.packInfo && !ref, value: "cdn" }
    ]
  );
  if (!v) return false;
  if (v === "pick") {
    const inf = await packPick();
    if (!inf) return false;
  }
  if (v === "cdn" && ENG.packInfo) {
    ENG.packInfo = null;
    ENG.pack = null;
    if (ENG.frame) {
      ENG.frame.remove();
      ENG.frame = null;
      ENG.mode = "";
    }
  }
  RUNST.ok[lang] = true;
  if (P.loaded)
    P.log.push({
      Date: nowISO(),
      Table: "—",
      Cle: "—",
      Variable: "(moteur " + lang + ")",
      Ancienne_valeur: "",
      Nouvelle_valeur: ENG.packInfo
        ? E.name + T(" depuis le pack moteurs (hors ligne)", " from the engine pack")
        : E.name + " " + T("téléchargé pour exécuter un script généré", "downloaded to run a generated script"),
      Source: T("Exécuter et comparer", "Run and compare"),
      Note: ENG.packInfo ? ENG.packInfo.name : E.base
    });
  return true;
}
/** Exécute le code dans le cadre isolé des moteurs (86c_moteurs.js) ; renvoie { out, err }. */
async function runScript(lang, code, say) {
  const wb = buildWorkbook();
  const bytes = new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true }));
  const fname = slug(projName()) + "_complet.xlsx";
  const r = await engRun(lang, code, bytes, fname, lang === "R" ? runRPkgs(code) : [], say);
  if (r.fatal) throw new Error(r.err);
  return r;
}
/** Nombres de l'application (cellules du tableau) retrouvés dans la sortie du script. Les entiers de 0 à 9 sont ignorés (trop fréquents pour être probants). */
function runCompare(R, text) {
  const cells = [];
  ((R && R.rows) || []).forEach(r => (r.c || []).forEach(c => cells.push(String(c ?? "").replace(/<[^>]+>/g, " "))));
  const toks = s =>
    (s.match(/[−-]?\d+(?:[   ]\d{3})*(?:[.,]\d+)?/g) || []).map(x => x.replace(/[   ]/g, "").replace("−", "-").replace(",", "."));
  const want = [...new Set(cells.flatMap(toks))].filter(x => !/^-?\d$/.test(x));
  const have = new Set(toks(String(text)));
  const hv = [...have].map(Number).filter(isFinite);
  const found = want.filter(x => {
    if (have.has(x)) return true;
    const d = (x.split(".")[1] || "").length;
    const v = Number(x);
    const tol = 0.5 * Math.pow(10, -d) + 1e-12;
    return hv.some(h => Math.abs(h - v) <= tol);
  });
  return { n: want.length, k: found.length, miss: want.filter(x => !found.includes(x)) };
}
async function runAndCompare(spec, lang, code) {
  if (!P.loaded) {
    toast(T("Ouvrez d'abord un projet.", "Open a project first."), "warn");
    return;
  }
  if (!(await runConsent(lang))) return;
  const ov = document.createElement("div");
  ov.className = "ov";
  ov.innerHTML = `<div class="dlg wide" role="dialog" aria-modal="true" aria-label="${T("Exécuter et comparer", "Run and compare")}"><h3>${T("Exécuter et comparer", "Run and compare")} — ${lang === "R" ? "R" : "Python"}</h3><div class="dlg-b"><p role="status" class="run-st">${T("Préparation…", "Preparing…")}</p><div class="run-res"></div></div><div class="dlg-f"><button class="btn pri" data-x>${T("Fermer", "Close")}</button></div></div>`;
  document.body.appendChild(ov);
  const st = $(".run-st", ov),
    box = $(".run-res", ov);
  $("[data-x]", ov).onclick = () => ov.remove();
  const say = s => {
    st.textContent = s;
  };
  let res;
  const t0 = performance.now();
  try {
    res = await runScript(lang, code, say);
  } catch (e) {
    say(
      T("Échec : ", "Failed: ") +
        ((e && e.message) || e) +
        (ENG.packInfo ? "" : T(" — vérifiez la connexion Internet (premier chargement du moteur).", " — check the Internet connection."))
    );
    return;
  }
  const sec = ((performance.now() - t0) / 1000).toFixed(0);
  const R = spec && spec.kind !== "figure" ? runAnalysis(spec) : null;
  const C = R ? runCompare(R, res.out) : null;
  const verdict =
    !C || !C.n
      ? `<p class="muted">${T("Pas de tableau de nombres à comparer (figure ou analyse sans valeur chiffrée) : vérifiez la sortie ci-dessous.", "No numbers to compare: check the output below.")}</p>`
      : `<p class="pill ${C.k === C.n ? "ok" : C.k >= 0.9 * C.n ? "warn" : "err"}">${T(`${C.k} valeur(s) sur ${C.n} du tableau de l'application retrouvée(s) dans la sortie du script`, `${C.k} of ${C.n} values of the app's table found in the script output`)}</p>${C.miss.length ? `<p class="small">${T("Non retrouvées (arrondi, autre mise en forme ou écart à examiner) : ", "Not found: ")}${C.miss.slice(0, 30).map(esc).join(" · ")}${C.miss.length > 30 ? " …" : ""}</p>` : ""}`;
  say(T(`Terminé en ${sec} s.`, `Done in ${sec} s.`));
  box.innerHTML =
    verdict +
    (res.err
      ? `<details open><summary>${T("Messages d'erreur ou d'avertissement", "Errors and warnings")}</summary><pre class="code" tabindex="0">${esc(res.err.slice(0, 20000))}</pre></details>`
      : "") +
    `<details ${C && C.k === C.n ? "" : "open"}><summary>${T("Sortie du script", "Script output")}</summary><pre class="code" tabindex="0">${esc(res.out.slice(0, 60000))}</pre></details>`;
  if (P.loaded)
    P.log.push({
      Date: nowISO(),
      Table: "—",
      Cle: "—",
      Variable: "(script " + lang + ")",
      Ancienne_valeur: "",
      Nouvelle_valeur: C && C.n ? `${C.k}/${C.n}` : "—",
      Source: T("Exécuter et comparer", "Run and compare"),
      Note: (spec && spec.title) || ""
    });
}
