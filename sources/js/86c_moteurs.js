// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Moteurs R (webR) et Python (Pyodide) de « Exécuter et comparer », isolés de la page (audit S-03, 11/12/2026).
   - Les moteurs tournent dans un cadre (iframe) « sandbox » sans « allow-same-origin » : origine opaque, aucun accès au
     document de DatAR, à son stockage (sauvegardes, paramètres) ni à ses données ; le cadre ne reçoit que le classeur et le script.
   - Sa propre politique de sécurité (CSP) restreint les connexions :
       · pack moteurs (hors ligne) : aucune connexion ; les fichiers viennent du pack, vérifiés un par un (SHA-256) contre la
         référence intégrée à cette version de DatAR (PACK_REF) ;
       · téléchargement : seulement les sites officiels des moteurs et de leurs paquets.
   - Dans le cadre, les adresses « https://pack.datar.invalid/… » sont redirigées vers les fichiers du pack (fetch, XMLHttpRequest,
     importScripts, y compris dans les workers des moteurs).
   ===================================================================== */
const PACK_REF = null; /*PACK_REF*/ /* remplacé à la construction par le manifeste du pack publié avec cette version */
const PACK_BASE = "https://pack.datar.invalid/";
const ENG_CDN = {
  R: "https://webr.r-wasm.org/v0.6.1/",
  repo: "https://repo.r-wasm.org/",
  py: "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/"
};
const ENG = { frame: null, mode: "", ready: null, seq: 0, wait: new Map(), pack: null, packInfo: null };

/** Code exécuté dans le cadre isolé et dans les workers : redirection des adresses du pack vers les fichiers chargés. */
const ENG_SHIM = `const __B = ${JSON.stringify(PACK_BASE)}; let __BL = self.__BL || {};
/* fichier absent du pack : adresse blob révoquée (échec réseau, comme un 404) pour laisser le moteur essayer une autre source (ex. PACKAGES.rds puis PACKAGES) */
const __NF = (() => { const u = URL.createObjectURL(new Blob([])); URL.revokeObjectURL(u); return u; })(); self.__MISS = self.__MISS || [];
const __m = u => { u = String(u && u.url !== undefined ? u.url : u); if (!u.startsWith(__B)) return u; const k = decodeURIComponent(u.slice(__B.length).split(/[?#]/)[0]); if (__BL[k]) return __BL[k]; self.__MISS.push(k); return __NF; };
{ const XO = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...a) { const v = __m(u); return XO.call(this, v !== String(u) && /^head$/i.test(m) ? "GET" : m, v, ...a); }; /* blob: n'accepte que GET */
  const F = self.fetch.bind(self); self.fetch = (u, o) => { const v = __m(u); if (v === __NF) return Promise.resolve(new Response(null, { status: 404, statusText: "absent du pack moteurs" })); return F(typeof u === "object" && u.url !== undefined && v === u.url ? u : v, o); };
  if (typeof importScripts === "function") { const IS = importScripts; self.importScripts = (...u) => IS(...u.map(__m)); } }`;

/** Runner Python (worker du cadre). */
const ENG_PY = `let py = null, extraOk = false;
self.onmessage = async e => { const m = e.data; if (m.t === "bl") { __BL = m.bl; return; } if (m.t !== "run") return; const say = s => postMessage({ t: "say", id: m.id, s });
  try { if (!py) { say(m.L.py0); importScripts(m.idx + "pyodide.js"); py = await loadPyodide({ indexURL: m.idx }); }
    const out = [], err = []; py.setStdout({ batched: s => out.push(s) }); py.setStderr({ batched: s => err.push(s) });
    say(m.L.py1); await py.loadPackage(["numpy", "pandas", "micropip"]);
    const need = ["openpyxl"]; if (/(^|\\n)\\s*(import|from)\\s+plotly/.test(m.code)) need.push("plotly");
    if (!extraOk || need.includes("plotly")) { const urls = m.extra ? m.extra.filter(x => need.some(n => x.w.startsWith(n + "-") || (n === "openpyxl" && x.w.startsWith("et_xmlfile-")) || (n === "plotly" && x.w.startsWith("tenacity-")))).map(x => m.idx + "extra/" + x.w) : need;
      await py.runPythonAsync("import micropip\\nawait micropip.install(" + JSON.stringify(urls) + (m.extra ? ", deps=False" : "") + ")"); extraOk = true; }
    await py.loadPackagesFromImports(m.code);
    try { py.FS.mkdirTree("/home/pyodide/datar"); } catch (x) { } py.FS.writeFile("/home/pyodide/datar/" + m.fname, new Uint8Array(m.bytes));
    say(m.L.py2);
    const mpl = /matplotlib|seaborn|plotnine/.test(m.code) ? 'import matplotlib\\nmatplotlib.use("Agg")\\n' : ""; /* le préfixe n'importe matplotlib que si le script s'en sert (sinon paquet non chargé) */
    try { await py.runPythonAsync('import os\\nos.chdir("/home/pyodide/datar")\\n' + mpl + m.code); } catch (x) { err.push(String(x && x.message || x)); }
    postMessage({ t: "res", id: m.id, out: out.join("\\n"), err: err.join("\\n") }); }
  catch (x) { postMessage({ t: "res", id: m.id, out: "", err: String(x && x.message || x), fatal: true }); } };`;

/** Document du cadre isolé. */
function engDoc(mode) {
  const pack = mode === "pack";
  const csp = pack
    ? "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src blob: data:; img-src blob: data:; style-src 'unsafe-inline'; font-src data: blob:"
    : "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://webr.r-wasm.org https://cdn.jsdelivr.net/pyodide/; worker-src blob: https://webr.r-wasm.org; connect-src blob: data: https://webr.r-wasm.org https://repo.r-wasm.org https://cdn.jsdelivr.net/pyodide/ https://pypi.org https://files.pythonhosted.org; img-src blob: data:; style-src 'unsafe-inline'; font-src data: blob:";
  const boot = `${ENG_SHIM}
/* origine opaque : location.origin vaut « null », que webR passe comme base à new URL() */
{ const U = URL; self.URL = new Proxy(U, { construct(t, a) { if (a.length > 1 && String(a[1]) === "null") a = [a[0], "https://cadre.datar.invalid/"]; return new t(...a); } }); }
let MODE = ${JSON.stringify(mode)}, R = null, PYW = null; const PEND = new Map(); const EXT = { wasm: "application/wasm", js: "text/javascript", mjs: "text/javascript", json: "application/json" };
const send = m => parent.postMessage(m, "*");
const PYSRC = ${JSON.stringify(ENG_PY)};
function pyWorker() { if (PYW) return PYW; PYW = new Worker(URL.createObjectURL(new Blob(["self.__BL = " + JSON.stringify(__BL) + ";\\n" + ${JSON.stringify(ENG_SHIM)} + "\\n" + PYSRC], { type: "text/javascript" })));
  PYW.onmessage = e => { const m = e.data; if (m.t === "say") send(m); else if (m.t === "res") send(m); }; PYW.onerror = e => send({ t: "res", id: -1, out: "", err: String(e.message || e), fatal: true }); return PYW; }
async function loadR(L, id) { if (R) return R; send({ t: "say", id, s: L.r0 });
  const base = MODE === "pack" ? __B + "webr/" : ${JSON.stringify(ENG_CDN.R)}; const repo = MODE === "pack" ? __B + "repo/" : ${JSON.stringify(ENG_CDN.repo)};
  const { WebR } = await import(MODE === "pack" ? __BL["webr/webr.mjs"] : base + "webr.mjs");
  R = new WebR({ baseUrl: base, repoUrl: repo, channelType: 3 }); await R.init(); return R; }
async function runR(m) { const L = m.L, w = await loadR(L, m.id);
  if (m.pk.length) { send({ t: "say", id: m.id, s: L.r1 + m.pk.join(", ") + "…" }); await w.installPackages(m.pk, { quiet: true }); }
  try { await w.FS.mkdir("/home/web_user/datar"); } catch (e) { } await w.FS.writeFile("/home/web_user/datar/" + m.fname, new Uint8Array(m.bytes));
  send({ t: "say", id: m.id, s: L.r2 }); const sh = await new w.Shelter();
  try { const r = await sh.captureR('setwd("/home/web_user/datar"); options(width = 200); grDevices::pdf(NULL)\\n' + m.code, { withAutoprint: true, captureStreams: true, captureConditions: false });
    return { out: r.output.filter(o => o.type === "stdout" || o.type === "message").map(o => String(o.data)).join("\\n"), err: r.output.filter(o => o.type === "stderr").map(o => String(o.data)).join("\\n") }; }
  catch (e) { return { out: "", err: String(e && e.message || e) }; } finally { sh.purge(); } }
const missNote = () => self.__MISS.length ? " (fichiers absents du pack moteurs : " + [...new Set(self.__MISS)].slice(0, 8).join(", ") + ")" : "";
self.addEventListener("message", async e => { if (e.source !== parent) return; const m = e.data || {};
  if (m.t === "init") { if (m.files) { const bl = {}; for (const [k, buf] of Object.entries(m.files)) bl[k] = URL.createObjectURL(new Blob([buf], { type: EXT[k.split(".").pop()] || "application/octet-stream" }));
      if (bl["webr/webr-worker.js"]) { const txt = await (await fetch(bl["webr/webr-worker.js"])).text(); bl["webr/webr-worker.js"] = URL.createObjectURL(new Blob(["self.__BL = " + JSON.stringify(bl) + ";\\n" + ${JSON.stringify(ENG_SHIM)} + "\\n" + txt], { type: "text/javascript" })); }
      __BL = bl; } send({ t: "inited" }); return; }
  if (m.t !== "run") return;
  try { if (m.lang === "R") { const r = await runR(m); send({ t: "res", id: m.id, ...r }); }
    else { const w = pyWorker(); w.postMessage({ t: "bl", bl: __BL }); w.postMessage({ ...m, idx: MODE === "pack" ? __B + "pyodide/" : ${JSON.stringify(ENG_CDN.py)} }, [m.bytes]); } }
  catch (x) { send({ t: "res", id: m.id, out: "", err: String(x && x.message || x) + missNote(), fatal: true }); } });
send({ t: "ready" });`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"></head><body><script>${boot}<\/script></body></html>`;
}
function engMsg(e) {
  if (!ENG.frame || e.source !== ENG.frame.contentWindow) return;
  const m = e.data || {};
  if (m.t === "ready" && ENG.onReady) ENG.onReady();
  else if (m.t === "inited" && ENG.onInit) ENG.onInit();
  else if (m.t === "say") {
    const w = ENG.wait.get(m.id);
    if (w) w.say(m.s);
  } else if (m.t === "res") {
    const ids = m.id === -1 ? [...ENG.wait.keys()] : [m.id];
    ids.forEach(id => {
      const w = ENG.wait.get(id);
      if (w) {
        ENG.wait.delete(id);
        w.res({ out: m.out || "", err: m.err || "", fatal: !!m.fatal });
      }
    });
  }
}
/** Cadre isolé prêt pour un mode (« pack » ou « cdn ») ; un changement de mode le recrée. */
async function engFrame(mode) {
  if (ENG.frame && ENG.mode === mode) return ENG.ready;
  if (ENG.frame) {
    ENG.frame.remove();
    ENG.frame = null;
  }
  window.removeEventListener("message", engMsg);
  window.addEventListener("message", engMsg);
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", "allow-scripts");
  f.setAttribute("aria-hidden", "true");
  f.setAttribute("tabindex", "-1");
  f.title = "moteurs";
  f.style.cssText = "position:absolute;width:0;height:0;border:0;left:-9999px";
  ENG.frame = f;
  ENG.mode = mode;
  ENG.ready = new Promise((res, rej) => {
    const t = setTimeout(
      () => rej(new Error(T("le cadre isolé des moteurs ne répond pas", "the isolated engine frame does not respond"))),
      20000
    );
    ENG.onReady = () => {
      clearTimeout(t);
      const files = mode === "pack" && ENG.pack ? ENG.pack : null;
      ENG.onInit = res;
      if (files) {
        const tr = Object.values(files);
        f.contentWindow.postMessage({ t: "init", files }, "*", tr);
        ENG.pack = null; /* transférés au cadre : plus de copie dans la page */
      } else f.contentWindow.postMessage({ t: "init" }, "*");
    };
  });
  f.srcdoc = engDoc(mode);
  document.body.appendChild(f);
  return ENG.ready;
}
/** Exécute un script dans le cadre isolé ; renvoie { out, err }. */
async function engRun(lang, code, bytes, fname, pk, say) {
  const mode = ENG.packInfo ? "pack" : "cdn";
  await engFrame(mode);
  const id = ++ENG.seq;
  const L = {
    r0:
      mode === "pack"
        ? T("Démarrage de webR (pack moteurs)…", "Starting webR (engine pack)…")
        : T("Téléchargement de webR…", "Downloading webR…"),
    r1: T("Installation des paquets R : ", "Installing R packages: "),
    r2: T("Exécution du script R…", "Running the R script…"),
    py0:
      mode === "pack"
        ? T("Démarrage de Pyodide (pack moteurs)…", "Starting Pyodide (engine pack)…")
        : T("Téléchargement de Pyodide…", "Downloading Pyodide…"),
    py1: T("Chargement des paquets Python…", "Loading Python packages…"),
    py2: T("Exécution du script Python…", "Running the Python script…")
  };
  const extra = mode === "pack" ? ENG.packInfo.extra || [] : null;
  return new Promise(res => {
    ENG.wait.set(id, { say, res });
    ENG.frame.contentWindow.postMessage({ t: "run", id, lang, code, fname, bytes: bytes.buffer, pk, L, extra }, "*", [bytes.buffer]);
  });
}

/* ---------- Pack moteurs : fichier .zip publié avec chaque version, chargé depuis le disque, vérifié fichier par fichier ---------- */
const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join("");
/** Lit et vérifie un pack ; ne garde que les fichiers référencés par PACK_REF et conformes. */
async function packLoad(file, prog) {
  if (!PACK_REF || !PACK_REF.files)
    throw new Error(
      T(
        "cette version de DatAR ne contient pas la référence d'un pack moteurs (construction locale) : utilisez le DatAR.html et le pack d'une même version publiée.",
        "this DatAR build has no engine pack reference: use DatAR.html and the pack from the same release."
      )
    );
  const zip = await JSZip.loadAsync(file);
  const files = {};
  const names = Object.keys(PACK_REF.files);
  let k = 0,
    bytes = 0;
  const bad = [];
  for (const n of names) {
    const e = zip.file(n);
    if (!e) {
      bad.push(T(`absent : ${n}`, `missing: ${n}`));
      continue;
    }
    const buf = await e.async("arraybuffer");
    const h = hex(await crypto.subtle.digest("SHA-256", buf));
    if (h !== PACK_REF.files[n].sha256) {
      bad.push(T(`empreinte différente : ${n}`, `hash mismatch: ${n}`));
      continue;
    }
    files[n] = buf;
    bytes += buf.byteLength;
    if (prog && ++k % 20 === 0) await prog(k / names.length, n);
  }
  if (bad.length)
    throw new Error(
      T(
        `pack moteurs refusé (${bad.length} fichier(s) non conformes à la référence de cette version) : `,
        `engine pack rejected (${bad.length} file(s)): `
      ) + bad.slice(0, 5).join(" ; ")
    );
  ENG.pack = files;
  ENG.packInfo = {
    name: file.name,
    n: names.length,
    mo: Math.round(bytes / 1e6),
    extra: PACK_REF.extra || [],
    webr: PACK_REF.webr,
    pyodide: PACK_REF.pyodide,
    rPackages: PACK_REF.rPackages || []
  };
  if (ENG.frame) {
    ENG.frame.remove();
    ENG.frame = null;
    ENG.mode = "";
  } /* le cadre sera recréé en mode pack */
  return ENG.packInfo;
}
/** Choix du fichier du pack (bouton). */
function packPick() {
  return new Promise(res => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = ".zip";
    i.onchange = async () => {
      const f = i.files[0];
      if (!f) return res(null);
      try {
        const inf = await busy(T("Vérification du pack moteurs", "Checking the engine pack"), () => packLoad(f, (x, n) => progTick(x, n)));
        toast(T(`Pack moteurs vérifié : ${inf.n} fichiers, ${inf.mo} Mo.`, `Engine pack verified: ${inf.n} files.`), "ok", 6000);
        if (P.loaded)
          P.log.push({
            Date: nowISO(),
            Table: "—",
            Cle: "—",
            Variable: "(pack moteurs)",
            Ancienne_valeur: "",
            Nouvelle_valeur: `${f.name} (${inf.n} fichiers vérifiés)`,
            Source: T("Exécuter et comparer", "Run and compare"),
            Note: `webR ${inf.webr || ""} · Pyodide ${inf.pyodide || ""}`
          });
        res(inf);
      } catch (e) {
        toast(T("Pack moteurs : ", "Engine pack: ") + (e.message || e), "err", 12000);
        res(null);
      }
    };
    i.click();
  });
}
