// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Calcul en arrière-plan des analyses longues (Web Worker) avec barre de progression.
   Le worker exécute le même code que la page (bibliothèques jStat et UMAP + moteur de DatAR), reçoit une copie des
   données (renvoyée seulement si elles ont changé) et transmet l'avancement (suivi PG du moteur). La page reste
   utilisable, le calcul peut être annulé. En cas d'échec du worker, le calcul est refait sur la page (même résultat).
   ===================================================================== */
const AW = { w: null, url: null, sent: null, rows: null, id: 0, jobs: new Map(), failed: false };
function awSource() {
  const parts = [
    `self.window = self; const __n = () => {}; const __el = () => ({ style: {}, classList: { add: __n, remove: __n, toggle: __n }, setAttribute: __n, appendChild: __n, addEventListener: __n });
self.document = { addEventListener: __n, removeEventListener: __n, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: __el, body: __el(), documentElement: { lang: "fr" }, scripts: [] };`
  ];
  let app = null;
  for (const s of document.scripts) {
    const src = s.getAttribute("src") || "",
      txt = s.textContent || "";
    if (src) {
      if (/jstat|umap/i.test(src)) parts.push(`importScripts(${JSON.stringify(new URL(src, location.href).href)});`);
      continue;
    }
    if (/^\s*\/\* (jStat|UMAP) \*\//.test(txt)) parts.push(txt);
    else if (txt.includes("/* ==== 00_util.js ==== */")) app = txt;
  }
  if (!app) throw new Error("code de l'application introuvable");
  parts.push(
    app,
    `
const __packR = R => { const hid = {}; Object.getOwnPropertyNames(R).forEach(k => { const d = Object.getOwnPropertyDescriptor(R, k); if (!d.enumerable && k !== "length") hid[k] = d.value; }); return hid; };
const __clean = (v, seen = new WeakMap()) => { if (typeof v === "function") return undefined; if (!v || typeof v !== "object") return v; if (ArrayBuffer.isView(v)) return v; if (seen.has(v)) return seen.get(v);
  if (v instanceof Set) { const o = new Set(); seen.set(v, o); v.forEach(x => o.add(__clean(x, seen))); return o; } if (v instanceof Map) { const o = new Map(); seen.set(v, o); v.forEach((x, k) => o.set(k, __clean(x, seen))); return o; }
  const o = Array.isArray(v) ? [] : {}; seen.set(v, o); for (const k of Object.keys(v)) { const c = __clean(v[k], seen); if (c !== undefined) o[k] = c; } return o; };
self.onmessage = e => { const m = e.data;
  if (m.type === "data") { Object.keys(m.P).forEach(k => { P[k] = m.P[k]; }); Object.assign(SET, m.SET); Object.keys(COLVER).forEach(k => delete COLVER[k]); Object.assign(COLVER, m.COLVER); reindexDico(); return; }
  if (m.type === "call") { const F = { maskTable: (...a) => MK.maskTable(...a) }[m.name]; PG.start((f, l) => postMessage({ type: "prog", id: m.id, f, l })); let r; try { r = F(...m.args); } finally { PG.stop(); } postMessage({ type: "res", id: m.id, R: r, hid: {} }); return; }
  if (m.type === "run") { let R; PG.start((f, l) => postMessage({ type: "prog", id: m.id, f, l }));
    try { R = runAnalysis0(m.spec); } finally { PG.stop(); }
    const hid = __packR(R); try { postMessage({ type: "res", id: m.id, R, hid }); } catch (err) { postMessage({ type: "res", id: m.id, R: __clean(R), hid: __clean(hid) }); } } };`
  );
  return parts.join("\n;\n");
}
function awWorker() {
  if (AW.w) return AW.w;
  if (AW.failed || typeof Worker === "undefined") return null;
  try {
    if (!AW.url) AW.url = URL.createObjectURL(new Blob([awSource()], { type: "text/javascript" }));
    const w = new Worker(AW.url);
    AW.sent = null;
    AW.rows = null;
    w.onmessage = e => {
      const m = e.data;
      const j = AW.jobs.get(m.id);
      if (!j) return;
      if (m.type === "prog") j.onProgress(m.f, m.l);
      else if (m.type === "res") {
        AW.jobs.delete(m.id);
        j.resolve(awUnpack(m.R, m.hid));
      }
    };
    w.onerror = e => {
      e.preventDefault && e.preventDefault();
      const err = new Error(e.message || "worker");
      AW.jobs.forEach(j => j.reject(err));
      AW.jobs.clear();
      awKill();
      AW.failed = true;
    };
    AW.w = w;
    return w;
  } catch (e) {
    console.warn("Calcul en arrière-plan indisponible :", e);
    AW.failed = true;
    return null;
  }
}
function awKill() {
  if (AW.w) AW.w.terminate();
  AW.w = null;
  AW.sent = null;
  AW.rows = null;
}
/** Reconstitue les propriétés internes du résultat (modèle prédictif, SHAP) ; la fonction de prédiction est recréée. */
function awUnpack(R, hid) {
  Object.entries(hid || {}).forEach(([k, v]) =>
    Object.defineProperty(R, k, { value: v, enumerable: false, configurable: true, writable: true })
  );
  const Mo = R._model;
  if (Mo && !Mo.predictFn) {
    const LIN = Mo.LIN,
      TREE = Mo.TREE;
    Mo.predictFn = LIN
      ? Z =>
          Z.map(x => {
            const e = LIN.b0 + M.dot(LIN.beta, x);
            return Mo.bin ? 1 / (1 + Math.exp(-e)) : e;
          })
      : TREE && TREE.kind === "rf"
        ? Z => ML.rfPredict(TREE.m, Z)
        : Z => ML.gbPredict(TREE.m, Z);
  }
  return R;
}
/** Envoie les données au worker si elles ont changé (tables remplacées, cellules modifiées, dictionnaire, réglages). */
function awSync(w) {
  const key = dataVer() + "§" + JSON.stringify([P.cible, P.cle, P.order, P.dico, P.listes, SET]);
  const rows = P.order.map(n => P.tables[n] && P.tables[n].rows);
  if (AW.sent === key && AW.rows && AW.rows.length === rows.length && AW.rows.every((r, i) => r === rows[i])) return false;
  const P2 = {};
  Object.keys(P).forEach(k => {
    if (!["log", "frozen", "gels", "retires", "resLog"].includes(k)) P2[k] = P[k];
  });
  P2.log = [];
  w.postMessage({ type: "data", P: P2, SET: { ...SET }, COLVER: { ...COLVER } });
  AW.sent = key;
  AW.rows = rows;
  return true;
}
function awRun(spec, onProgress) {
  const w = awWorker();
  if (!w) return Promise.reject(new Error("worker indisponible"));
  const resent = awSync(w);
  if (resent) onProgress(null, T("Transmission des données au calcul en arrière-plan…", "Sending data to the background computation…"));
  const id = ++AW.id;
  return new Promise((resolve, reject) => {
    AW.jobs.set(id, { resolve, reject, onProgress });
    w.postMessage({ type: "run", id, spec: JSON.parse(JSON.stringify(spec)) });
  });
}
/** Fonction pure du moteur exécutée en arrière-plan avec progression ; repli sur la page si le worker est indisponible. null si annulé. */
async function awCall(name, args, title) {
  const local = { maskTable: (...a) => MK.maskTable(...a) }[name];
  return withProgress(
    title,
    async p => {
      const w = awWorker();
      if (!w) {
        p.set(null, T("Calcul sur la page…", "Computing on the page…"));
        await paint();
        return local(...args);
      }
      const id = ++AW.id;
      try {
        return await new Promise((resolve, reject) => {
          AW.jobs.set(id, { resolve: R => resolve(R), reject, onProgress: (f, l) => p.set(f, l || undefined) });
          w.postMessage({ type: "call", id, name, args });
        });
      } catch (e) {
        if (e && e.cancelled) return null;
        console.warn(e);
        p.set(null, T("Calcul sur la page…", "Computing on the page…"));
        await paint();
        return local(...args);
      }
    },
    { cancel: () => awCancel() }
  );
}
function awCancel() {
  const err = new Error("annulé");
  err.cancelled = true;
  AW.jobs.forEach(j => j.reject(err));
  AW.jobs.clear();
  awKill();
}
const anKey = spec => JSON.stringify(spec) + "§" + dataVer();
/** Analyse longue : calcul en arrière-plan avec barre de progression (résultat mis en cache comme runAnalysis).
 *  Renvoie null si l'utilisateur annule. Les analyses rapides sont calculées directement. */
async function runAnalysisAsync(spec, o = {}) {
  if ((spec.opts && spec.opts.useMI) || (!heavySpec(spec) && !((AN_MS.get(spec.type) || 0) > 500)))
    return runAnalysis(
      spec
    ); /* jeux imputés : calcul sur la page (ils ne sont pas transmis au calcul en arrière-plan) */ /* analyses lentes (> 0,5 s la dernière fois) : en arrière-plan, annulables */
  const c = cachedAnalysis(spec);
  if (c) return c;
  const k = anKey(spec);
  const title =
    o.title || T(`Calcul : ${spec.title || ANALYSES[spec.type] || ""}`, `Computing: ${spec.title || ANALYSES[spec.type] || ""}`);
  return withProgress(
    title,
    async p => {
      let R = null;
      try {
        R = await awRun(spec, (f, l) => p.set(f, l || undefined));
      } catch (e) {
        if (e && e.cancelled) return null;
        console.warn("Calcul en arrière-plan impossible, calcul sur la page :", e);
        p.set(null, T("Calcul sur la page (la fenêtre peut ne plus répondre quelques instants)…", "Computing on the page…"));
        await paint();
        R = runAnalysis0(spec);
      }
      anCacheSet(k, R);
      p.set(1, T("Terminé", "Done"));
      return R;
    },
    { cancel: () => awCancel() }
  );
}
/** Calcule à l'avance (en arrière-plan, avec progression) les analyses longues d'une liste d'éléments, avant un affichage ou un export.
 *  Renvoie false si l'utilisateur annule. */
async function ensureComputed(items, title) {
  const todo = [];
  const seen = new Set();
  (items || []).forEach(it => {
    if (!it) return;
    const sp =
      it.kind === "figure"
        ? it.an
          ? { ...it.an, filters: it.filters && it.filters.length ? it.filters : it.an.filters }
          : null
        : it.kind === "table" || !it.kind
          ? it
          : null;
    if (sp && heavySpec(sp) && !cachedAnalysis(sp)) {
      const k = anKey(sp);
      if (!seen.has(k)) {
        seen.add(k);
        todo.push(sp);
      }
    }
  });
  if (!todo.length) return true;
  let ok = true;
  await withProgress(
    title || T("Calcul des analyses longues", "Computing long analyses"),
    async p => {
      for (let i = 0; i < todo.length; i++) {
        if (p.cancelled) {
          ok = false;
          break;
        }
        p.range(i / todo.length, (i + 1) / todo.length);
        p.set(
          i / todo.length,
          T(`Analyse ${i + 1} sur ${todo.length} : ${todo[i].title || ANALYSES[todo[i].type] || ""}`, `Analysis ${i + 1} of ${todo.length}`)
        );
        const R = await runAnalysisAsync(todo[i]);
        if (R === null) {
          ok = false;
          break;
        }
      }
    },
    { cancel: () => awCancel() }
  );
  return ok;
}
