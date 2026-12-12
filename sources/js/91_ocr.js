// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Saisie assistée › Image : file d'attente OCR, image par image, qui tourne en arrière-plan.
   Deux moteurs, tous deux hors ligne :
   - lecture médicale (moteur OCR-Medical, modules repris tels quels dans ocr_medical/) : redressement, tableaux datés,
     tickets de gaz du sang, formulaires, contrôles de cohérence ; bornes plausibles du dictionnaire DatAR ;
   - lecture rapide (ancien moteur : Tesseract seul, français) : texte, puis recherche des variables dans le texte.
   Conversion des documents en images : PDF (une image par page), TIFF (une par page), HEIC si le navigateur sait le lire,
   rotation d'un quart de tour. Aucune image n'est conservée dans le projet : seuls les valeurs validées, leur origine
   (nom de l'image, empreinte SHA-256, colonne, confiance, alerte) et le journal OCR le sont.
   ===================================================================== */
const OQ = {
  items: [],
  running: false,
  paused: false,
  cur: null,
  eng: "medical",
  lang: "fra+eng",
  sel: null,
  seq: 0,
  rapid: null,
  cancel: null,
  durs: [],
  refDate: "",
  labOrig: null
};
RESET_HOOKS.push(() => ocrClear(true));
const OCR_LOADED = {};
/** Charge un bloc de script embarqué (bibliothèques lourdes : seulement quand on s'en sert). */
function ocrLoad(id) {
  if (OCR_LOADED[id]) return OCR_LOADED[id];
  const el = document.getElementById(id);
  if (!el) return Promise.resolve(false);
  return (OCR_LOADED[id] = new Promise(res => {
    const s = document.createElement("script");
    s.src = URL.createObjectURL(new Blob([el.textContent], { type: "text/javascript" }));
    s.onload = () => res(true);
    s.onerror = () => res(false);
    document.head.appendChild(s);
  }));
}
const ocrMedAvailable = () =>
  ["ocrm-imgproc", "ocrm-layout", "ocrm-domain", "ocrm-pipeline", "ocr-eng"].every(id => document.getElementById(id));
async function ocrMedLoad() {
  if (window.Pipeline && window.Domain) return true;
  if (!(await loadTesseract())) return false;
  for (const id of ["ocrm-imgproc", "ocrm-layout", "ocrm-domain", "ocrm-pipeline"]) if (!(await ocrLoad(id))) return false;
  window.Pipeline.workerSource = () =>
    ocrResources().worker; /* worker unique de DatAR : modèles fra et eng servis depuis la page, réseau refusé */
  return true;
}

/* ---------- Conversion des documents en images ---------- */
const OCR_EXT = /\.(png|jpe?g|webp|gif|bmp|avif|pdf|tiff?|heic|heif)$/i;
async function ocrConvert(file, onStep) {
  const n = file.name || "image";
  const ext = (n.match(/\.([^.]+)$/) || [])[1] || "";
  const type = (file.type || "").toLowerCase();
  if (/pdf/i.test(ext) || type === "application/pdf") {
    if (!(await ocrLoad("cv-pdf")) || !window.pdfjsLib) throw new Error(T("lecteur PDF absent de cette version", "PDF reader missing"));
    /* worker passé directement (workerPort) : depuis un fichier local, une adresse blob: serait vue comme d'une autre origine */
    if (!pdfjsLib.GlobalWorkerOptions.workerPort)
      pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(
        URL.createObjectURL(new Blob([document.getElementById("cv-pdfw").textContent], { type: "text/javascript" }))
      );
    const doc = await pdfjsLib.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      isEvalSupported: false,
      disableFontFace: false
    }).promise;
    const out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      onStep && onStep(T(`conversion de la page ${p}/${doc.numPages}`, `converting page ${p}/${doc.numPages}`));
      const pg = await doc.getPage(p);
      const vp0 = pg.getViewport({ scale: 1 });
      const sc = Math.min(3, 3300 / Math.max(vp0.width, vp0.height));
      const vp = pg.getViewport({ scale: sc });
      const cv = document.createElement("canvas");
      cv.width = Math.round(vp.width);
      cv.height = Math.round(vp.height);
      const g = cv.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: g, viewport: vp }).promise;
      out.push({ blob: await new Promise(r => cv.toBlob(r, "image/png")), page: p, pages: doc.numPages, conv: "PDF" });
    }
    await doc.destroy();
    return out;
  }
  if (/tiff?/i.test(ext) || type === "image/tiff") {
    if (!(await ocrLoad("cv-pako")) || !(await ocrLoad("cv-utif")) || !window.UTIF)
      throw new Error(T("lecteur TIFF absent de cette version", "TIFF reader missing"));
    const buf = await file.arrayBuffer();
    const ifds = UTIF.decode(buf);
    const pages = ifds.filter(f => f.t256 && f.t257);
    const out = [];
    for (let i = 0; i < pages.length; i++) {
      UTIF.decodeImage(buf, pages[i]);
      const rgba = UTIF.toRGBA8(pages[i]);
      const cv = document.createElement("canvas");
      cv.width = pages[i].width;
      cv.height = pages[i].height;
      cv.getContext("2d").putImageData(
        new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), cv.width, cv.height),
        0,
        0
      );
      out.push({ blob: await new Promise(r => cv.toBlob(r, "image/png")), page: i + 1, pages: pages.length, conv: "TIFF" });
    }
    return out;
  }
  /* images : décodage par le navigateur (orientation EXIF appliquée) ; HEIC lu seulement par les navigateurs qui le savent (Safari) */
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (e) {
    bmp = null;
  }
  if (!bmp)
    throw new Error(
      /heic|heif/i.test(ext + type)
        ? T(
            "format HEIC non lu par ce navigateur : ouvrez l'image dans Aperçu (Fichier › Exporter › JPEG) ou utilisez Safari",
            "HEIC not readable by this browser: export it as JPEG"
          )
        : T("image illisible ou format non pris en charge", "unreadable image")
    );
  const big = Math.max(bmp.width, bmp.height) > 4200;
  const conv = /heic|heif/i.test(ext + type) ? "HEIC" : big ? T("réduite", "downscaled") : "";
  if (!conv) {
    bmp.close && bmp.close();
    return [{ blob: file, page: 1, pages: 1, conv: "" }];
  }
  const k = big ? 4200 / Math.max(bmp.width, bmp.height) : 1;
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close && bmp.close();
  return [{ blob: await new Promise(r => cv.toBlob(r, "image/png")), page: 1, pages: 1, conv }];
}
async function ocrRotate(blob, q) {
  if (!q) return blob;
  const bmp = await createImageBitmap(blob);
  const cv = document.createElement("canvas");
  const s = q % 2;
  cv.width = s ? bmp.height : bmp.width;
  cv.height = s ? bmp.width : bmp.height;
  const g = cv.getContext("2d");
  g.translate(cv.width / 2, cv.height / 2);
  g.rotate((q * Math.PI) / 2);
  g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  bmp.close && bmp.close();
  return new Promise(r => cv.toBlob(r, "image/png"));
}
async function ocrThumb(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = 96 / Math.max(bmp.width, bmp.height);
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bmp.width * k));
    cv.height = Math.max(1, Math.round(bmp.height * k));
    cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    const w = bmp.width,
      h = bmp.height;
    bmp.close && bmp.close();
    return { url: cv.toDataURL("image/jpeg", 0.7), w, h };
  } catch (e) {
    return { url: "", w: 0, h: 0 };
  }
}
async function ocrHash(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  try {
    const d = await crypto.subtle.digest("SHA-256", b);
    return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
  } catch (e) {
    let s = "";
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return MK.sha256(s);
  }
}

/* ---------- File d'attente ---------- */
async function ocrAdd(files) {
  const L = [...files].filter(f => OCR_EXT.test(f.name || "") || /^image\//.test(f.type) || f.type === "application/pdf");
  const rej = files.length - L.length;
  if (rej)
    toast(
      T(
        `${rej} fichier(s) ignoré(s) : formats lus — images (PNG, JPEG, WebP, BMP, GIF, AVIF, HEIC selon le navigateur), PDF et TIFF.`,
        `${rej} file(s) ignored.`
      ),
      "warn",
      7000
    );
  for (const f of L) {
    const it = { id: ++OQ.seq, name: f.name, file: f, status: "conv", step: T("conversion", "converting"), pct: 0, eng: OQ.eng, rot: 0 };
    OQ.items.push(it);
    ocrRefresh();
    try {
      const pages = await ocrConvert(f, s => {
        it.step = s;
        ocrRefresh();
      });
      OQ.items.splice(
        OQ.items.indexOf(it),
        1,
        ...pages.map(p => ({
          id: p.page === 1 ? it.id : ++OQ.seq,
          name: f.name + (p.pages > 1 ? ` — p. ${p.page}/${p.pages}` : ""),
          src: f.name,
          page: p.page,
          blob: p.blob,
          conv: p.conv,
          status: "wait",
          step: "",
          pct: 0,
          eng: OQ.eng,
          rot: 0
        }))
      );
      for (const x of OQ.items.filter(x => x.blob && !x.thumb)) {
        const th = await ocrThumb(x.blob);
        x.thumb = th.url;
        x.w = th.w;
        x.h = th.h;
      }
    } catch (e) {
      it.status = "err";
      it.step = String(e.message || e);
      it.file = null;
    }
    ocrRefresh();
  }
  if (!OQ.running && !OQ.paused) ocrRun();
}
const ocrNext = () => OQ.items.find(x => x.status === "wait");
async function ocrRun() {
  if (OQ.running) return;
  OQ.running = true;
  OQ.paused = false;
  ocrRefresh();
  const t0 = OQ.items.filter(x => x.status === "wait").length;
  try {
    let it;
    while (!OQ.paused && (it = ocrNext())) await ocrOne(it);
  } finally {
    OQ.running = false;
    OQ.cur = null;
    if (OQ.rapid) {
      try {
        await OQ.rapid.terminate();
      } catch (e) {
        /* déjà arrêté */
      }
      OQ.rapid = null;
    }
    ocrRefresh();
    const done = OQ.items.filter(x => x.status === "done").length;
    if (t0 && !OQ.paused)
      toast(
        T(`OCR terminé : ${done} image(s) lue(s). Validez les valeurs dans Saisie assistée › Image.`, `OCR finished: ${done} image(s).`),
        "ok",
        8000
      );
  }
}
function ocrDomainBounds() {
  /* bornes plausibles du dictionnaire DatAR → contrôles du moteur, pour les examens reconnus par son lexique */
  const D = window.Domain;
  if (!D) return 0;
  if (!OQ.labOrig) OQ.labOrig = { ...D.LAB_PLAUSIBLE };
  const lab = { ...OQ.labOrig };
  let n = 0;
  const lex = new Map(D.LEXICON.map(l => [D.key(l), l]));
  for (const d of P.dico || []) {
    const lo = num(d.Min_plausible),
      hi = num(d.Max_plausible);
    if (!isFinite(lo) && !isFinite(hi)) continue;
    for (const k of [D.key(d.Variable || ""), D.key(d.Libelle_FR || "")]) {
      const L = k && lex.get(k);
      if (L) {
        lab[L] = [isFinite(lo) ? lo : -Infinity, isFinite(hi) ? hi : Infinity];
        n++;
        break;
      }
    }
  }
  D.LAB_PLAUSIBLE = lab;
  return n;
}
async function ocrOne(it) {
  OQ.cur = it;
  it.status = "run";
  it.pct = 1;
  it.t0 = performance.now();
  it.step = T("préparation", "preparing");
  ocrRefresh();
  let cancel;
  const stop = new Promise((_, rej) => {
    cancel = () => rej(new Error("__annule"));
  });
  OQ.cancel = cancel;
  try {
    const blob = await ocrRotate(it.blob, it.rot);
    it.hash = await ocrHash(blob);
    const bump = p => {
      if (p > it.pct) {
        it.pct = Math.min(99, p);
        ocrRefresh();
      }
    };
    if (it.eng === "medical") {
      if (!(await ocrMedLoad())) throw new Error(T("moteur de lecture médicale absent de cette version", "medical engine missing"));
      it.nb = ocrDomainBounds();
      if (!Pipeline.engine || Pipeline.engine.lang !== OQ.lang) {
        it.step = T("démarrage du moteur", "starting engine");
        ocrRefresh();
        await Promise.race([
          Pipeline.initEngine({ lang: OQ.lang, workers: Math.min(4, navigator.hardwareConcurrency || 2) }, m => {
            it.step = m.status;
            bump(1 + 4 * (m.progress || 0));
          }),
          stop
        ]);
      }
      let phase = [5, 60];
      Pipeline.onLog = (i, m) => {
        if (m.status === "recognizing text" && isFinite(m.progress)) bump(phase[0] + (phase[1] - phase[0]) * m.progress);
      };
      const img = await Pipeline.loadImage(blob);
      const r = await Promise.race([
        ocrQuiet(
          Pipeline.processImage(img, it.name, { mode: "auto" }, s => {
            it.step = s;
            if (/^Analyse de la sc/.test(s)) bump(3);
            else if (/^OCR/.test(s)) {
              phase = [5, 60];
              bump(5);
            } else if (/mise en page/.test(s)) {
              phase = [62, 66];
              bump(62);
            } else if (/Seconde passe/.test(s)) {
              phase = [66, 97];
              bump(66);
            }
            ocrRefresh();
          })
        ),
        stop
      ]);
      it.res = {
        kind: "medical",
        records: r.records.map(({ box, ...x }) => ({ ...x })),
        warnings: r.warnings.slice(),
        scene: r.sceneKind,
        patient: r.patient || "",
        rotated: r.rotated || 0,
        texts: r.units.flatMap(u => (u.texts || []).map(t => t.text)).filter(Boolean),
        tickets: r.units.filter(u => u.ticket).length
      };
      Pipeline.onLog = null;
    } else {
      if (!(await loadTesseract())) throw new Error(T("moteur OCR absent de cette version", "OCR engine missing"));
      if (!OQ.rapid) {
        it.step = T("démarrage du moteur", "starting engine");
        ocrRefresh();
        const R0 = ocrResources();
        OQ.rapid = await Promise.race([
          ocrQuiet(
            Tesseract.createWorker("fra", 1, {
              workerPath: R0.worker,
              corePath: R0.core,
              langPath: R0.lang,
              workerBlobURL: false,
              cacheMethod: "none",
              logger: m => {
                if (OQ.cur && m.status === "recognizing text") {
                  OQ.cur.step = T("lecture du texte", "reading text");
                  bump(5 + 93 * (m.progress || 0));
                }
              }
            })
          ),
          stop
        ]);
      }
      const { data } = await Promise.race([ocrQuiet(OQ.rapid.recognize(blob)), stop]);
      let text = "";
      const words = [];
      (data.lines || []).forEach(l => {
        (l.words || []).forEach(w => {
          const s = text.length;
          text += w.text + " ";
          words.push({ s, e: s + w.text.length, b: w.bbox, c: w.confidence });
        });
        text += "\n";
      });
      it.res = { kind: "rapid", text, words, w: data.imageWidth || it.w, h: data.imageHeight || it.h };
    }
    if (it.rot) {
      it.blob = blob;
      it.rot = 0;
      const th = await ocrThumb(blob);
      it.thumb = th.url;
      it.w = th.w;
      it.h = th.h;
    }
    it.status = "done";
    it.pct = 100;
    it.step = "";
    it.dur = (performance.now() - it.t0) / 1000;
    OQ.durs.push({ e: it.eng, d: it.dur });
    if (!OQ.sel) OQ.sel = it.id;
    ocrJournal(it, "lecture", it.res.kind === "medical" ? it.res.records.length : (it.res.words || []).length, 0);
  } catch (e) {
    const ann = String(e && e.message) === "__annule";
    it.status = ann ? "cancel" : "err";
    it.step = ann ? T("annulée", "cancelled") : String((e && e.message) || e);
    it.pct = 0;
    if (it.eng === "medical" && window.Pipeline && Pipeline.engine) {
      const E = Pipeline.engine;
      Pipeline.engine = null;
      if (E.kill) E.kill();
      else
        E.workers.forEach(x => {
          try {
            x.terminate();
          } catch (er) {
            /* arrêt */
          }
        });
    }
    if (it.eng !== "medical" && OQ.rapid) {
      try {
        OQ.rapid.terminate();
      } catch (er) {
        /* arrêt */
      }
      OQ.rapid = null;
    }
  } finally {
    OQ.cancel = null;
    if (window.Pipeline) Pipeline.onLog = null;
    ocrRefresh();
  }
}
/** Promesse abandonnée par une annulation (course avec « stop ») : son rejet tardif (moteur arrêté) ne doit pas remonter comme erreur non gérée. */
function ocrQuiet(pr) {
  if (pr && typeof pr.catch === "function")
    pr.catch(() => {
      /* lecture annulée : rejet attendu */
    });
  return pr;
}
function ocrClear(all) {
  if (all) {
    if (OQ.cancel) OQ.cancel();
    OQ.paused = true;
    OQ.items = [];
    OQ.sel = null;
    OQ.durs = [];
    setTimeout(() => {
      if (!OQ.running) OQ.paused = false;
    }, 0);
  } else OQ.items = OQ.items.filter(x => !["done", "err", "cancel"].includes(x.status) || x.id === OQ.sel);
  ocrRefresh();
}
function ocrJournal(it, action, nLu, nEcrit) {
  if (!P.ocr) P.ocr = { journal: [] };
  P.ocr.journal.push({
    Date: nowISO(),
    Image: it.name,
    SHA256: it.hash || "",
    Moteur: it.eng === "medical" ? T("lecture médicale", "medical") : T("lecture rapide", "fast"),
    Conversion: it.conv || "",
    Action: action,
    Valeurs_lues: nLu,
    Valeurs_ecrites: nEcrit,
    Duree_s: it.dur ? Math.round(it.dur) : ""
  });
  if (P.ocr.journal.length > 2000) P.ocr.journal.splice(0, P.ocr.journal.length - 2000);
}

/* ---------- Progression : écran et indicateur permanent ---------- */
function ocrStats() {
  const N = OQ.items.filter(x => x.status !== "conv").length;
  const done = OQ.items.filter(x => ["done", "err", "cancel"].includes(x.status)).length;
  const cur = OQ.cur;
  const wait = OQ.items.filter(x => x.status === "wait").length;
  const pct = N ? Math.round((100 * (done + (cur ? cur.pct / 100 : 0))) / N) : 0;
  const avg = e => {
    const d = OQ.durs.filter(x => x.e === e).map(x => x.d);
    return d.length ? d.reduce((a, b) => a + b, 0) / d.length : e === "medical" ? 60 : 8;
  };
  const eta = OQ.running
    ? (cur ? avg(cur.eng) * (1 - cur.pct / 100) : 0) + OQ.items.filter(x => x.status === "wait").reduce((a, x) => a + avg(x.eng), 0)
    : 0;
  return { N, done, wait, pct, eta, cur };
}
const ocrDurTxt = s =>
  s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, "0")}`;
function ocrRefresh() {
  const S = ocrStats();
  const ind = $("#hd-ocr");
  if (ind) {
    /* indicateur visible seulement quand une lecture a été demandée : en cours, en pause, pages en préparation ou résultats à valider ; jamais vide */
    const conv = OQ.items.some(x => x.status === "conv");
    const unseen = OQ.items.some(x => x.status === "done" && x.res && !x.seen);
    ind.textContent = OQ.running
      ? T(`OCR ${S.done}/${S.N} · ${S.pct} %`, `OCR ${S.done}/${S.N} · ${S.pct}%`)
      : OQ.paused && S.wait
        ? T(`OCR en pause · ${S.wait} en attente`, `OCR paused · ${S.wait} waiting`)
        : conv
          ? T("OCR : préparation des pages", "OCR: preparing pages")
          : unseen
            ? T("OCR terminé : à valider", "OCR done: to validate")
            : "";
    ind.hidden = !ind.textContent;
    ind.title = T("File d'attente OCR (Saisie assistée › Image)", "OCR queue");
    ind.className = "pill " + (OQ.running ? "info" : "ok");
  }
  const host = $("#oq");
  if (!host || !host.isConnected) return;
  $("#oq-bar").value = S.pct;
  $("#oq-bar").textContent = S.pct + " %";
  $("#oq-sum").textContent = !S.N
    ? T("Aucune image dans la file.", "Queue empty.")
    : T(
        `${S.done} / ${S.N} image(s) traitée(s) · ${S.pct} %${OQ.running ? ` · environ ${ocrDurTxt(S.eta)} restantes` : ""}${OQ.paused && S.wait ? " · en pause" : ""}`,
        `${S.done} / ${S.N} done · ${S.pct}%`
      );
  $("#oq-go").hidden = OQ.running || !S.wait;
  $("#oq-pause").hidden = !OQ.running;
  $("#oq-cancel").hidden = !OQ.running;
  const L = $("#oq-list");
  const ids = OQ.items.map(x => x.id + ":" + x.status + ":" + (x.res ? 1 : 0)).join(",");
  if (L.dataset.ids !== ids) {
    L.dataset.ids = ids;
    L.innerHTML = OQ.items.map(ocrItemHTML).join("");
    ocrBindItems(L);
  } else
    OQ.items.forEach(x => {
      const li = $(`[data-oq="${x.id}"]`, L);
      if (!li) return;
      const st = OCR_ST()[x.status];
      $(".oq-st", li).className = "oq-st pill " + st[1];
      $(".oq-st", li).textContent = st[0];
      $(".oq-step", li).textContent = ocrStepTxt(x);
      const pb = $("progress", li);
      pb.value = x.pct;
      pb.hidden = !["run", "conv"].includes(x.status);
      li.classList.toggle("sel", x.id === OQ.sel);
      $$("button[data-oqrot],button[data-oqrm]", li).forEach(b => {
        b.disabled = x.status === "run";
      });
    });
}
const OCR_ST = () => ({
  conv: [T("conversion", "converting"), "info"],
  wait: [T("en attente", "waiting"), ""],
  run: [T("lecture", "reading"), "info"],
  done: [T("lue", "read"), "ok"],
  err: [T("erreur", "error"), "err"],
  cancel: [T("annulée", "cancelled"), "warn"]
});
const ocrStepTxt = x =>
  x.status === "done"
    ? (x.res.kind === "medical"
        ? T(
            `${x.res.records.length} valeur(s) structurée(s)${x.res.warnings.length ? `, ${x.res.warnings.length} alerte(s)` : ""} · ${ocrDurTxt(x.dur)}`,
            `${x.res.records.length} value(s) · ${ocrDurTxt(x.dur)}`
          )
        : T(`${x.res.words.length} mot(s) · ${ocrDurTxt(x.dur)}`, `${x.res.words.length} word(s) · ${ocrDurTxt(x.dur)}`)) +
      (x.written ? T(` · ${x.written} écrite(s) dans le projet`, ` · ${x.written} written`) : "")
    : x.status === "run"
      ? `${x.step || ""} · ${x.pct} %`
      : x.step || "";
function ocrItemHTML(x) {
  const st = OCR_ST()[x.status];
  return `<li data-oq="${x.id}" class="${x.id === OQ.sel ? "sel" : ""}">${x.thumb ? `<img src="${x.thumb}" alt="">` : `<span class="oq-ph" aria-hidden="true">…</span>`}<div class="oq-m"><button type="button" class="oq-n" data-oqsel="${x.id}" ${x.status === "done" ? "" : "disabled"}>${esc(x.name)}</button>
    <div class="small"><span class="oq-st pill ${st[1]}">${st[0]}</span> <span class="muted">${x.eng === "medical" ? T("médicale", "medical") : T("rapide", "fast")}${x.conv ? ` · ${esc(x.conv)}` : ""}</span> <span class="oq-step muted">${esc(ocrStepTxt(x))}</span></div>
    <progress max="100" value="${x.pct}" ${["run", "conv"].includes(x.status) ? "" : "hidden"} aria-label="${T("Progression de", "Progress of")} ${esc(x.name)}"></progress></div>
    <div class="oq-a">${x.status === "wait" ? `<button type="button" class="btn xs" data-oqrot="${x.id}" title="${T("Tourner d'un quart de tour", "Rotate 90°")}" aria-label="${T("Tourner", "Rotate")} ${esc(x.name)}">↻</button>` : ""}${["err", "cancel"].includes(x.status) && x.blob ? `<button type="button" class="btn xs" data-oqre="${x.id}">${T("Relancer", "Retry")}</button>` : ""}${x.status === "done" && x.conv ? `<button type="button" class="btn xs" data-oqdl="${x.id}" title="${T("Télécharger l'image convertie", "Download converted image")}">PNG</button>` : ""}${x.status !== "run" ? `<button type="button" class="btn xs" data-oqrm="${x.id}" aria-label="${T("Retirer", "Remove")} ${esc(x.name)}">✕</button>` : ""}</div></li>`;
}
function ocrBindItems(L) {
  $$("[data-oqsel]", L).forEach(
    b =>
      (b.onclick = () => {
        OQ.sel = +b.dataset.oqsel;
        renderSaisie();
      })
  );
  $$("[data-oqrot]", L).forEach(
    b =>
      (b.onclick = () => {
        const x = OQ.items.find(y => y.id === +b.dataset.oqrot);
        x.rot = (x.rot + 1) % 4;
        const im = $(`[data-oq="${x.id}"] img`, L);
        if (im) im.style.transform = `rotate(${90 * x.rot}deg)`;
      })
  );
  $$("[data-oqre]", L).forEach(
    b =>
      (b.onclick = () => {
        const x = OQ.items.find(y => y.id === +b.dataset.oqre);
        if (!x.blob) return;
        x.status = "wait";
        x.step = "";
        x.eng = OQ.eng;
        ocrRefresh();
        if (!OQ.running) ocrRun();
      })
  );
  $$("[data-oqrm]", L).forEach(
    b =>
      (b.onclick = () => {
        OQ.items = OQ.items.filter(y => y.id !== +b.dataset.oqrm);
        if (OQ.sel === +b.dataset.oqrm) OQ.sel = null;
        renderSaisie();
      })
  );
  $$("[data-oqdl]", L).forEach(
    b =>
      (b.onclick = () => {
        const x = OQ.items.find(y => y.id === +b.dataset.oqdl);
        download(x.name.replace(/\.[^.]+(\s—.*)?$/, "") + (x.page ? `_p${x.page}` : "") + ".png", x.blob);
      })
  );
}

/* ---------- Écran : Saisie assistée › Image ---------- */
function renderOcr(host) {
  const med = ocrMedAvailable();
  if (!med && OQ.eng === "medical") OQ.eng = "rapid";
  host.innerHTML = `<p class="lead">${T("Photos, captures d'écran, PDF ou TIFF de documents de soins. La lecture se fait entièrement hors ligne, dans le navigateur : aucune image n'est envoyée ni conservée. Les images sont traitées une à une dans une file d'attente qui continue pendant que vous travaillez ailleurs ; chaque valeur est relue et validée avant d'être écrite dans le projet.", "Photos, screenshots, PDF or TIFF of care documents, read fully offline. Images are processed one by one in a queue that keeps running while you work elsewhere; every value is reviewed before being written.")}</p>
    <div class="oq-cfg"><div class="seg" role="group" aria-label="${T("Moteur de lecture", "Reading engine")}"><button type="button" data-oqe="medical" class="${OQ.eng === "medical" ? "on" : ""}" ${med ? "" : "disabled"}>${T("Lecture médicale", "Medical reading")}</button><button type="button" data-oqe="rapid" class="${OQ.eng === "rapid" ? "on" : ""}">${T("Lecture rapide", "Fast reading")}</button></div>
      <span class="small muted">${OQ.eng === "medical" ? T("tableaux de résultats datés, tickets de gaz du sang, formulaires, texte ; contrôles de cohérence et bornes plausibles du dictionnaire DatAR ; environ une minute par image", "dated result tables, blood-gas tickets, forms, text; about a minute per image") : T("ancien moteur : texte brut en quelques secondes, puis recherche des variables dans le texte (comptes rendus, courriers)", "previous engine: raw text in seconds, then variable search in the text")}</span>
      ${OQ.eng === "medical" ? `<label class="small">${T("Langues", "Languages")} <select id="oq-lang"><option value="fra+eng" ${OQ.lang === "fra+eng" ? "selected" : ""}>${T("français et anglais (plus exact sur les écrans)", "French and English")}</option><option value="fra" ${OQ.lang === "fra" ? "selected" : ""}>${T("français seul (plus rapide)", "French only (faster)")}</option></select></label>` : ""}</div>
    <div class="oq-drop" id="oq-drop" tabindex="0" role="button" aria-label="${T("Ajouter des images ou des PDF à la file d'attente", "Add images or PDFs to the queue")}"><b>${T("Déposez des images ou des PDF ici", "Drop images or PDFs here")}</b> <span class="muted small">${T("ou cliquez pour les choisir (plusieurs à la fois) — PNG, JPEG, WebP, BMP, GIF, AVIF, PDF (une image par page), TIFF (une par page), HEIC selon le navigateur", "or click to pick several — PNG, JPEG, WebP, PDF, TIFF…")}</span><input type="file" id="oq-f" multiple accept="image/*,.pdf,.tif,.tiff,.heic,.heif" hidden></div>
    ${typeof ocrEmbedded === "function" && !ocrEmbedded() ? `<p class="warnd small" style="padding:6px 10px">${T("La lecture d'images (OCR) n'est disponible que dans la version locale de l'application (fichier DatAR.html) : cette version hébergée n'embarque pas les moteurs de lecture.", "Image reading (OCR) is only available in the local version (DatAR.html).")}</p>` : ""}
    <section id="oq" class="card" aria-label="${T("File d'attente OCR", "OCR queue")}"><div class="oq-head"><progress id="oq-bar" max="100" value="0" aria-label="${T("Progression de la file d'attente", "Queue progress")}"></progress><span id="oq-sum" class="small" role="status"></span><span class="sp"></span>
      <button class="btn sm pri" id="oq-go" type="button">${T("Lancer / reprendre", "Start / resume")}</button><button class="btn sm" id="oq-pause" type="button">${T("Pause après cette image", "Pause after this image")}</button><button class="btn sm" id="oq-cancel" type="button">${T("Annuler l'image en cours", "Cancel current image")}</button><button class="btn sm" id="oq-clr" type="button">${T("Retirer les images traitées", "Remove processed images")}</button></div>
      <ol id="oq-list" class="oq-list"></ol></section>
    <div id="oq-res"></div>`;
  $$("[data-oqe]", host).forEach(
    b =>
      (b.onclick = () => {
        OQ.eng = b.dataset.oqe;
        OQ.items
          .filter(x => x.status === "wait")
          .forEach(x => {
            x.eng = OQ.eng;
          });
        renderSaisie();
      })
  );
  const lg = $("#oq-lang", host);
  if (lg)
    lg.onchange = () => {
      OQ.lang = lg.value;
    };
  const dz = $("#oq-drop", host),
    fi = $("#oq-f", host);
  dz.onclick = () => fi.click();
  dz.onkeydown = e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fi.click();
    }
  };
  dz.ondragover = e => {
    e.preventDefault();
    dz.classList.add("over");
  };
  dz.ondragleave = () => dz.classList.remove("over");
  dz.ondrop = e => {
    e.preventDefault();
    dz.classList.remove("over");
    ocrAdd(e.dataTransfer.files);
  };
  fi.onchange = () => {
    ocrAdd(fi.files);
    fi.value = "";
  };
  $("#oq-go", host).onclick = () => {
    OQ.paused = false;
    ocrRun();
  };
  $("#oq-pause", host).onclick = () => {
    OQ.paused = true;
    toast(T("La file s'arrêtera après l'image en cours.", "Queue will pause after the current image."), "info");
    ocrRefresh();
  };
  $("#oq-cancel", host).onclick = () => {
    if (OQ.cancel) OQ.cancel();
  };
  $("#oq-clr", host).onclick = () => ocrClear(false);
  ocrRefresh();
  const it = OQ.items.find(x => x.id === OQ.sel && x.status === "done");
  if (it) {
    it.seen = true;
    ocrResult($("#oq-res", host), it);
    ocrRefresh();
  }
}

/* ---------- Résultats d'une image ---------- */
function ocrResult(host, it) {
  if (it.res.kind === "rapid") {
    SE.ocrSrc = T("OCR rapide", "Fast OCR") + ` (${it.name})`;
    host.innerHTML = `<h3>${esc(it.name)} <span class="pill">${T("lecture rapide", "fast reading")}</span></h3><div class="se"><div class="se-l"><div class="ocr-wrap"><img id="oc-img" alt="${esc(it.name)}"><canvas id="oc-cv"></canvas></div><details><summary>${T("Texte reconnu (modifiable avant analyse)", "Recognised text (editable)")}</summary><textarea id="oc-txt" rows="8" aria-label="${T("Texte reconnu", "Recognised text")}"></textarea><button class="btn sm" id="oc-re">${T("Relancer l'analyse", "Re-analyse")}</button></details><div id="se-hl" class="hl"></div></div><div class="se-r" id="se-fields"></div></div>`;
    $("#oc-img", host).src = URL.createObjectURL(it.blob);
    SE.text = it.res.text;
    SE.ocr = { words: it.res.words, w: it.res.w, h: it.res.h };
    $("#oc-txt", host).value = it.res.text;
    const go = () => {
      SE.cands = extract(SE.text, SE.table, seVars());
      drawValidation(true);
      drawOcrBoxes(-1);
    };
    $("#oc-img", host).onload = () => drawOcrBoxes(-1);
    $("#oc-re", host).onclick = () => {
      SE.text = $("#oc-txt", host).value;
      go();
    };
    go();
    return;
  }
  /* lecture médicale : valeurs structurées → variables du projet */
  const R = it.res;
  const t = P.tables[SE.table];
  const k0 = t.key || P.cle;
  const ri = t.rows.findIndex(x => String(x[k0]) === String(SE.key));
  const row = t.rows[ri] || {};
  const dates = t.cols.filter(c => nature(SE.table, c) === "date");
  if (!OQ.refDate || !dates.includes(OQ.refDate)) OQ.refDate = dates.find(c => /admi|entr|inclu|hospit|j0/i.test(c)) || dates[0] || "";
  if (!it.map || it.mapFor !== `${SE.table}|${SE.key}|${OQ.refDate}`) {
    it.map = ocrSuggest(R.records, SE.table, row, OQ.refDate);
    it.mapFor = `${SE.table}|${SE.key}|${OQ.refDate}`;
  }
  const vars = t.cols.filter(c => c !== k0);
  const opts = sel =>
    `<option value="">${T("— ne pas écrire —", "— skip —")}</option>` +
    vars
      .map(
        c =>
          `<option value="${esc(c)}" ${c === sel ? "selected" : ""}>${esc(c)}${label(SE.table, c) !== c ? " · " + esc(label(SE.table, c)) : ""}</option>`
      )
      .join("");
  const nOk = it.map.filter(m => m.ok).length;
  host.innerHTML = `<h3>${esc(it.name)} <span class="pill">${T("lecture médicale", "medical reading")}</span> <span class="muted small">${esc(R.scene || "")}${R.rotated ? "" : ""} · ${ocrDurTxt(it.dur)} · SHA-256 ${esc((it.hash || "").slice(0, 12))}…</span></h3>
    ${R.patient ? `<p class="iv-note warn">${T(`Nom lu sur l'image : « ${esc(R.patient)} ». Vérifiez qu'il s'agit bien de l'enregistrement ${esc(SE.key)} avant d'écrire (le nom n'est pas enregistré).`, `Name read: "${esc(R.patient)}". Check it matches record ${esc(SE.key)}.`)}</p>` : ""}
    ${
      R.warnings.length
        ? `<details class="iv-note warn" open><summary><b>${T(`Alertes du moteur (${R.warnings.length})`, `Engine alerts (${R.warnings.length})`)}</b></summary><ul class="small">${R.warnings
            .slice(0, 50)
            .map(w => `<li>${esc(w)}</li>`)
            .join("")}</ul></details>`
        : ""
    }
    ${
      R.records.length
        ? `<div class="toolbar"><label class="small">${T("Date de référence (J0) pour les séries datées", "Reference date (D0) for dated series")} <select id="oq-ref"><option value="">${T("aucune", "none")}</option>${dates.map(c => `<option ${c === OQ.refDate ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label><span class="muted small">${OQ.refDate && row[OQ.refDate] ? T(`J0 = ${esc(row[OQ.refDate])}`, `D0 = ${esc(row[OQ.refDate])}`) : ""}</span><span class="sp"></span><span class="small">${T(`Enregistrement : <b>${esc(SE.key)}</b> (table ${esc(SE.table)})`, `Record: <b>${esc(SE.key)}</b>`)}</span></div>
      <div class="scroll"><table class="data oq-rec"><caption class="sr">${T("Valeurs lues et variables du projet", "Values read and project variables")}</caption><thead><tr><th>${T("Écrire", "Write")}</th><th>${T("Lu sur l'image", "Read")}</th><th>${T("Colonne (date)", "Column (date)")}</th><th>${T("Valeur", "Value")}</th><th>${T("Confiance", "Confidence")}</th><th>${T("Variable du projet", "Project variable")}</th><th>${T("Contrôles", "Checks")}</th></tr></thead><tbody>
      ${R.records
        .map((r, i) => {
          const m = it.map[i];
          const cur = m.v && !isMissing(row[m.v]) ? row[m.v] : null;
          const bad = m.v ? ocrCheck(SE.table, m.v, m.val) : "";
          return `<tr data-oqr="${i}" class="${r.check || bad ? "warnrow" : ""}"><td><input type="checkbox" class="oq-ok" ${m.ok ? "checked" : ""} aria-label="${T("Écrire", "Write")} ${esc(r.row)} ${esc(r.col)}"></td><td><b>${esc(r.row)}</b>${r.rowRaw && r.rowRaw !== r.row ? `<div class="muted small">${T("lu", "read")} : ${esc(r.rowRaw)}</div>` : ""}<div class="muted small">${esc(r.section || "")}</div></td><td class="small">${esc(r.col || "")}</td>
          <td><input class="oq-v" value="${esc(m.val)}" aria-label="${T("Valeur", "Value")} ${esc(r.row)}" size="8"> ${r.unit ? `<span class="muted small">${esc(r.unit)}</span>` : ""} ${r.flag ? `<span class="pill ${r.flag === "H" ? "err" : "info"}">${r.flag === "H" ? "↑" : "↓"}</span>` : ""}${r.ref ? `<div class="muted small">${T("borne", "range")} ${esc(r.ref)}</div>` : ""}</td>
          <td><span class="conf ${r.conf >= 85 ? "hi" : r.conf >= 70 ? "mid" : "lo"}">${isFinite(r.conf) ? Math.round(r.conf) + " %" : "—"}</span></td>
          <td><select class="oq-var" aria-label="${T("Variable du projet pour", "Project variable for")} ${esc(r.row)}">${opts(m.v)}</select>${m.why ? `<div class="muted small">${esc(m.why)}</div>` : ""}</td>
          <td class="small">${r.check ? `<div class="pill warn">${esc(r.check)}</div>` : ""}${bad ? `<div class="pill err">${esc(bad)}</div>` : ""}${cur !== null && String(cur) !== String(m.val) ? `<div class="pill warn">${T("valeur actuelle", "current value")} : ${esc(cur)}</div>` : ""}${m.dup ? `<div class="pill warn">${T("variable déjà choisie plus haut", "variable already used above")}</div>` : ""}</td></tr>`;
        })
        .join("")}</tbody></table></div>
      <div class="res-bar"><button class="btn pri" id="oq-write" type="button">${T(`Écrire les valeurs cochées dans ${esc(SE.key)}`, `Write ticked values to ${esc(SE.key)}`)}</button><span id="oq-n" class="small">${T(`${nOk} cochée(s)`, `${nOk} ticked`)}</span><button class="btn sm" id="oq-csv" type="button">${T("Exporter les valeurs lues (CSV)", "Export values read (CSV)")}</button><button class="btn sm" id="oq-det" type="button">${T("Ajouter à une table de détail…", "Add to a detail table…")}</button></div>
      <p class="small muted">${T(`Cochées d'office : variable reconnue, confiance ≥ 70 %, sans alerte du moteur, dans les bornes plausibles du dictionnaire et cellule vide. Le moteur se trompe sur environ une valeur sur quinze : relisez avant d'écrire. ${it.nb ? `Bornes du dictionnaire DatAR transmises au moteur pour ${it.nb} examen(s) de son lexique.` : ""}`, "Pre-ticked: known variable, confidence ≥ 70%, no alert, within dictionary bounds, empty cell. Review before writing.")}</p>`
        : `<p class="muted">${T("Aucune valeur structurée (tableau, ticket ou formulaire) reconnue sur cette image.", "No structured value recognised.")}</p>`
    }
    ${R.texts.length ? `<details ${R.records.length ? "" : "open"}><summary><b>${T("Texte reconnu", "Recognised text")}</b> <span class="muted small">${T("chercher les variables du projet dans le texte, comme pour un texte collé", "search the project variables in the text")}</span></summary><textarea id="oq-txt" rows="8" aria-label="${T("Texte reconnu", "Recognised text")}">${esc(R.texts.join("\n\n"))}</textarea><button class="btn sm" id="oq-tx" type="button">${T("Chercher les variables dans ce texte", "Search variables in this text")}</button><div class="se"><div class="se-l"><div id="se-hl" class="hl"></div></div><div class="se-r" id="se-fields"></div></div></details>` : ""}`;
  const rf = $("#oq-ref", host);
  if (rf)
    rf.onchange = () => {
      OQ.refDate = rf.value;
      it.map = null;
      ocrResult(host, it);
    };
  const sync = () => {
    $$("tr[data-oqr]", host).forEach(tr => {
      const m = it.map[+tr.dataset.oqr];
      m.ok = $(".oq-ok", tr).checked;
      m.v = $(".oq-var", tr).value;
      m.val = $(".oq-v", tr).value;
    });
    const n = it.map.filter(m => m.ok).length;
    const o = $("#oq-n", host);
    if (o) o.textContent = T(`${n} cochée(s)`, `${n} ticked`);
  };
  $$("tr[data-oqr]", host).forEach(tr => {
    $(".oq-ok", tr).onchange = sync;
    $(".oq-v", tr).onchange = () => {
      sync();
      ocrResult(host, it);
    };
    $(".oq-var", tr).onchange = () => {
      sync();
      const m = it.map[+tr.dataset.oqr];
      m.why = T("choix manuel", "manual choice");
      ocrDup(it.map);
      ocrResult(host, it);
    };
  });
  const wr = $("#oq-write", host);
  if (wr)
    wr.onclick = () => {
      sync();
      ocrWrite(it);
    };
  const cs = $("#oq-csv", host);
  if (cs) cs.onclick = () => download(`ocr_${slug(it.name)}.csv`, csvOf(ocrLong(it), OCR_LONG), "text/csv;charset=utf-8");
  const dt = $("#oq-det", host);
  if (dt) dt.onclick = () => ocrDetail(it);
  const tx = $("#oq-tx", host);
  if (tx)
    tx.onclick = () => {
      SE.text = $("#oq-txt", host).value;
      SE.ocr = null;
      SE.ocrSrc = T("OCR médical, texte", "Medical OCR, text") + ` (${it.name})`;
      SE.cands = extract(SE.text, SE.table, seVars());
      drawValidation(false);
    };
  labelize(host);
}
/** Propose la variable du projet de chaque valeur lue (nom, libellé, synonymes ; série datée selon J0), et la case cochée d'office. */
function ocrSuggest(recs, table, row, ref) {
  const t = P.tables[table];
  const k0 = t.key || P.cle;
  const vars = t.cols.filter(c => c !== k0 && !["id", "texte"].includes(nature(table, c)));
  const j0 = ref && toDate(row[ref]);
  const out = recs.map(r => {
    let best = "",
      sc = 0;
    const lab = r.row || r.rowRaw || "";
    for (const c of vars) {
      const s = Math.max(
        nameSim(lab, c),
        nameSim(lab, label(table, c)),
        ...((synonyms(table, c) || {}).words || []).map(y => nameSim(lab, y))
      );
      if (s > sc) {
        sc = s;
        best = c;
      }
    }
    let v = sc >= 0.62 ? best : "";
    let why = v ? T(`proche de « ${label(table, v)} » (${Math.round(100 * sc)} %)`, `close to "${label(table, v)}"`) : "";
    const dm = String(r.col || r.date || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const d = dm ? new Date(+dm[3], +dm[2] - 1, +dm[1]) : null;
    if (v && d && j0) {
      const k = Math.round((d - new Date(j0.getFullYear(), j0.getMonth(), j0.getDate())) / 864e5);
      const base = v.replace(/_J\d+$/i, "");
      const ser = t.cols.find(c => new RegExp("^" + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "_J" + k + "$", "i").test(c));
      if (k > 0 && ser) {
        v = ser;
        why += T(` · J${k}`, ` · D${k}`);
      } else if (k === 0) {
        v = t.cols.includes(base) ? base : v;
        why += " · J0";
      } else if (k !== 0) {
        why += T(` · J${k} : pas de variable pour ce jour`, ` · D${k}: no variable for this day`);
        v = "";
      }
    }
    const val = r.num !== null && r.num !== undefined && isFinite(r.num) ? String(r.num) : String(r.value ?? "");
    return { v, why, val, ok: false, conf: r.conf, check: r.check };
  });
  ocrDup(out);
  out.forEach(m => {
    m.ok = !!m.v && !m.dup && !m.check && (m.conf ?? 0) >= 70 && !ocrCheck(table, m.v, m.val) && isMissing(row[m.v]);
  });
  return out;
}
function ocrDup(map) {
  const seen = new Set();
  map.forEach(m => {
    m.dup = !!m.v && seen.has(m.v);
    if (m.v) seen.add(m.v);
    if (m.dup) m.ok = false;
  });
}
/** Contrôle avec le dictionnaire DatAR : bornes plausibles, valeurs autorisées, type. */
function ocrCheck(table, v, val) {
  if (!v || isMissing(val)) return "";
  const bad = validateValue(table, v, val);
  if (bad) return T("dictionnaire DatAR : ", "DatAR dictionary: ") + bad;
  const d = dico(table, v) || {};
  const x = num(val);
  if (
    isFinite(x) &&
    ((isFinite(num(d.Min_plausible)) && x < num(d.Min_plausible)) || (isFinite(num(d.Max_plausible)) && x > num(d.Max_plausible)))
  )
    return T(`hors bornes plausibles DatAR (${d.Min_plausible ?? "—"} à ${d.Max_plausible ?? "—"})`, `outside DatAR bounds`);
  return "";
}
function ocrWrite(it) {
  const t = P.tables[SE.table];
  const k0 = t.key || P.cle;
  const ri = t.rows.findIndex(x => String(x[k0]) === String(SE.key));
  if (ri < 0) {
    toast(T("Enregistrement introuvable : créez-le d'abord.", "Record not found."), "err");
    return;
  }
  let n = 0,
    rej = 0;
  it.map.forEach((m, i) => {
    if (!m.ok || !m.v) return;
    const bad = validateValue(SE.table, m.v, m.val);
    if (bad) {
      rej++;
      m.ok = false;
      return;
    }
    const r = it.res.records[i];
    const d = dico(SE.table, m.v);
    const v = d && (NAT_BASE[d.Nature] || d.Nature) === "continue" && isFinite(num(m.val)) ? num(m.val) : m.val;
    const note = T(
      `image « ${it.name} » (SHA-256 ${String(it.hash).slice(0, 12)}…) ; lu « ${r.row} » ${r.col ? "à " + r.col : ""} ; confiance ${Math.round(r.conf)} %${r.check ? " ; alerte : " + r.check : ""}${ocrCheck(SE.table, m.v, m.val) ? " ; " + ocrCheck(SE.table, m.v, m.val) : ""}`,
      `image "${it.name}"; read "${r.row}" ${r.col || ""}; confidence ${Math.round(r.conf)}%`
    );
    if (setCell(SE.table, ri, m.v, v, T("OCR médical", "Medical OCR"), note)) {
      n++;
      m.ok = false;
      m.written = true;
    }
  });
  it.written = (it.written || 0) + n;
  ocrJournal(it, T(`écriture dans ${SE.key}`, `write to ${SE.key}`), it.res.records.length, n);
  toast(
    T(
      `${n} valeur(s) écrite(s) dans ${SE.key} (journalisées)${rej ? ` ; ${rej} refusée(s) par le dictionnaire` : ""}.`,
      `${n} value(s) written${rej ? `; ${rej} rejected` : ""}.`
    ),
    rej ? "warn" : "ok",
    7000
  );
  it.map = null;
  renderSaisie();
}
const OCR_LONG = [
  "Image",
  "SHA256",
  "Section",
  "Libelle",
  "Libelle_lu",
  "Colonne",
  "Valeur",
  "Unite",
  "Fleche",
  "Borne",
  "Confiance",
  "Alerte",
  "Variable",
  "Controle_DatAR"
];
function ocrLong(it) {
  return it.res.records.map((r, i) => {
    const m = (it.map || [])[i] || {};
    return {
      Image: it.name,
      SHA256: it.hash,
      Section: r.section || "",
      Libelle: r.row,
      Libelle_lu: r.rowRaw || "",
      Colonne: r.col || "",
      Valeur: m.val ?? r.value,
      Unite: r.unit || "",
      Fleche: r.flag || "",
      Borne: r.ref || "",
      Confiance: isFinite(r.conf) ? Math.round(r.conf) : "",
      Alerte: r.check || "",
      Variable: m.v || "",
      Controle_DatAR: m.v ? ocrCheck(SE.table, m.v, m.val) : ""
    };
  });
}
/** Ajoute toutes les valeurs lues (une ligne par examen et par date) à une table de détail reliée par l'identifiant. */
async function ocrDetail(it) {
  const name0 = "OCR_resultats";
  const ex = P.order.filter(n => P.tables[n] && !P.tables[n].unique && P.tables[n].cols.includes(P.cle));
  const r = await modal(
    T("Ajouter à une table de détail", "Add to a detail table"),
    `<p>${T(`Les ${it.res.records.length} valeur(s) lue(s) sont ajoutées, une ligne par examen et par date, à une table reliée à l'enregistrement <b>${esc(SE.key)}</b> par ${esc(P.cle)}. Les colonnes Date, Examen, Valeur, Unité, Flèche, Borne, Confiance, Alerte et Image gardent l'origine de chaque valeur.`, `The values are added, one row per test and date, to a detail table linked to ${esc(SE.key)}.`)}</p>
    <label>${T("Table", "Table")}<select id="od-t"><option value="">${T(`nouvelle table « ${name0} »`, `new table "${name0}"`)}</option>${ex
      .filter(n => P.tables[n].cols.includes("Examen"))
      .map(n => `<option ${n === name0 ? "selected" : ""}>${esc(n)}</option>`)
      .join(
        ""
      )}</select></label><label class="chk"><input type="checkbox" id="od-ok" checked> ${T("seulement les valeurs sans alerte du moteur", "only values without engine alert")}</label>`,
    [
      { label: T("Annuler", "Cancel"), value: null },
      { label: T("Ajouter", "Add"), primary: true, value: ov => ({ t: $("#od-t", ov).value, ok: $("#od-ok", ov).checked }) }
    ]
  );
  if (!r) return;
  const keyVal =
    SE.table === P.cible
      ? SE.key
      : ((P.tables[SE.table].rows.find(x => String(x[P.tables[SE.table].key || P.cle]) === String(SE.key)) || {})[P.cle] ?? SE.key);
  const rows = ocrLong(it)
    .filter((x, i) => !r.ok || !it.res.records[i].check)
    .map(x => {
      const dm = String(x.Colonne).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}:\d{2}))?/);
      return {
        [P.cle]: keyVal,
        Date: dm ? `${dm[3]}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}${dm[4] ? " " + dm[4] : ""}` : x.Colonne,
        Examen: x.Libelle,
        Valeur: isFinite(num(x.Valeur)) ? num(x.Valeur) : x.Valeur,
        Unite: x.Unite,
        Fleche: x.Fleche,
        Borne: x.Borne,
        Confiance: x.Confiance,
        Alerte: x.Alerte,
        Image: x.Image,
        SHA256: String(x.SHA256).slice(0, 16)
      };
    });
  if (!rows.length) {
    toast(T("Aucune valeur à ajouter.", "Nothing to add."), "warn");
    return;
  }
  const cols = [P.cle, "Date", "Examen", "Valeur", "Unite", "Fleche", "Borne", "Confiance", "Alerte", "Image", "SHA256"];
  let tn = r.t;
  if (!tn) {
    tn = name0;
    let i = 2;
    while (P.tables[tn]) tn = name0 + "_" + i++;
    Object.defineProperty(rows, "__cols", { value: cols, enumerable: false });
    addTable(tn, rows);
    P.tables[tn].cols = cols.slice();
    finalizeProject();
  } else {
    const tb = P.tables[tn];
    rows.forEach(x => {
      const o = Object.fromEntries(tb.cols.map(c => [c, x[c] ?? null]));
      tb.rows.push(o);
    });
    finalizeProject();
  }
  for (const x of rows)
    P.log.push({
      Date: nowISO(),
      Table: tn,
      Cle: keyVal,
      Variable: "(ligne ajoutée)",
      Ancienne_valeur: "",
      Nouvelle_valeur: `${x.Examen} ${x.Date} = ${x.Valeur}`,
      Source: T("OCR médical", "Medical OCR"),
      Note: T(`image « ${it.name} » ; confiance ${x.Confiance} %`, `image "${it.name}"`)
    });
  for (const k in COLVER) COLVER[k]++;
  if (typeof TK !== "undefined") TK = null;
  ocrJournal(
    it,
    T(`${rows.length} ligne(s) ajoutée(s) à ${tn}`, `${rows.length} row(s) added to ${tn}`),
    it.res.records.length,
    rows.length
  );
  it.written = (it.written || 0) + rows.length;
  ficheEvent(
    T(`OCR : ${rows.length} ligne(s) ajoutée(s) à la table ${tn} depuis « ${it.name} »`, `OCR: ${rows.length} row(s) added to ${tn}`)
  );
  updateNav();
  setBadge();
  toast(T(`${rows.length} ligne(s) ajoutée(s) à la table ${tn}.`, `${rows.length} row(s) added to ${tn}.`), "ok", 6000);
  renderSaisie();
}
document.addEventListener("click", e => {
  if (e.target && e.target.closest && e.target.closest("#hd-ocr")) {
    SE.mode = "ocr";
    go("saisie");
  }
});
