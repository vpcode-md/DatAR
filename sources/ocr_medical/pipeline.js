/* =====================================================================
 * pipeline.js — moteur OCR hors ligne + chaîne de traitement
 * Tesseract 5 (LSTM) compilé en WebAssembly (tesseract.js), entièrement
 * embarqué dans la page : moteur, script du worker et modèles fra/eng
 * sont décodés depuis la page elle-même → aucun accès réseau.
 * ===================================================================== */
(function (root) {
  'use strict';
  const P = {};
  const IP = root.IP, Layout = root.Layout, Domain = root.Domain;

  // ---------- ressources embarquées ----------
  const b64ToBytes = (b64) => { const s = atob(b64.replace(/\s+/g, '')); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const embedded = (id) => { const el = document.getElementById(id); return el ? el.textContent.trim() : null; };

  let workerURL = null;
  P.workerSource = () => {
    if (workerURL) return workerURL;
    const core = new TextDecoder().decode(b64ToBytes(embedded('v-core')));
    const wk = new TextDecoder().decode(b64ToBytes(embedded('v-worker')));
    const langs = {};
    for (const l of ['fra', 'eng']) { const d = embedded('v-lang-' + l); if (d) langs[l] = d; }
    // interception de fetch dans le worker : les modèles sont servis depuis la page
    const shim = `
      self.__LANGS = ${JSON.stringify(langs)};
      (function(){
        const of = self.fetch ? self.fetch.bind(self) : null;
        self.fetch = function(url, o){
          const m = String(url).match(/offline\\.invalid\\/tessdata\\/(\\w+)\\.traineddata/);
          if (m && self.__LANGS[m[1]]) {
            const s = atob(self.__LANGS[m[1]]); const u = new Uint8Array(s.length);
            for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
            return Promise.resolve(new Response(u, {status: 200}));
          }
          return Promise.reject(new Error('Accès réseau bloqué (application hors ligne) : ' + url));
        };
      })();\n`;
    workerURL = URL.createObjectURL(new Blob([core, '\n;\n', shim, wk], { type: 'application/javascript' }));
    return workerURL;
  };

  // ---------- pool de workers Tesseract ----------
  P.engine = null;
  P.initEngine = async (opts = {}, onProgress = () => {}) => {
    if (P.engine && P.engine.lang === (opts.lang || 'fra+eng')) return P.engine;
    if (P.engine) await Promise.all(P.engine.workers.map(w => w.terminate()));
    const n = Math.max(1, Math.min(opts.workers || 2, (navigator.hardwareConcurrency || 2), 8));
    const lang = opts.lang || 'fra+eng';
    const workers = [];
    for (let i = 0; i < n; i++) {
      onProgress({ status: `Démarrage du moteur OCR ${i + 1}/${n}`, progress: i / n });
      workers.push(await Tesseract.createWorker(lang, 1, {
        workerPath: P.workerSource(), workerBlobURL: false, corePath: 'embedded.js',
        langPath: 'https://offline.invalid/tessdata', cacheMethod: 'none', gzip: true,
        logger: (m) => { if (P.onLog) P.onLog(i, m); }
      }));
    }
    const queue = []; const free = workers.slice(); const busy = new Set(); const E = { workers, lang, dead: false };
    const run = (fn) => new Promise((res, rej) => { if (E.dead) return; queue.push({ fn, res, rej }); pump(); });
    /* Arrêt du moteur (lecture annulée). Tesseract.js 5 envoie ses commandes de façon asynchrone : une commande adressée à un
     * worker déjà arrêté produit un rejet non géré. On n'arrête donc un worker qu'une fois sa commande en cours terminée,
     * on ne lui en envoie plus de nouvelle, et les tâches abandonnées ne se règlent plus (aucune erreur ne remonte). */
    const term = (w) => { if (w.__arrete) return; w.__arrete = true; try { Promise.resolve(w.terminate()).catch(() => {}); } catch (e) { /* déjà arrêté */ } };
    const pump = () => {
      while (!E.dead && free.length && queue.length) {
        const w = free.pop(), job = queue.shift(); busy.add(w);
        job.fn(w, () => E.dead).then(r => { if (!E.dead) job.res(r); }, e => { if (!E.dead) job.rej(e); })
          .finally(() => { busy.delete(w); if (E.dead) term(w); else { free.push(w); pump(); } });
      }
    };
    E.run = run;
    E.kill = () => { E.dead = true; queue.length = 0; free.splice(0).forEach(term); busy.forEach(w => setTimeout(() => term(w), 30000)); };
    P.engine = E;
    return P.engine;
  };

  P.recognize = async (canvas, params) => {
    if (!P.engine) return new Promise(() => {}); // moteur arrêté par une annulation : le traitement abandonné reste en attente, sans erreur
    return P.engine.run(async (w, dead) => {
      await w.setParameters(Object.assign({ preserve_interword_spaces: '1', user_defined_dpi: '300', tessedit_char_whitelist: '' }, params));
      // Moteur arrêté pendant le réglage : la lecture n'est pas lancée
      if (dead()) throw new Error('moteur arrêté'); // rejet absorbé par la file : rien ne remonte
      const { data } = await w.recognize(canvas, {}, { blocks: true, text: true });
      const words = [];
      for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const wd of l.words) {
        if (!wd.text || !wd.text.trim()) continue;
        words.push({ text: wd.text.trim(), conf: Math.round(wd.confidence), x0: wd.bbox.x0, y0: wd.bbox.y0, x1: wd.bbox.x1, y1: wd.bbox.y1, line: l.bbox });
      }
      return { words, text: data.text };
    });
  };

  /* OCR par tuiles chevauchantes : Tesseract binarise chaque tuile avec son
   * propre seuil (Otsu) — indispensable sur les photos d'écran (moiré,
   * contraste variable). Les doublons des zones de recouvrement sont
   * éliminés en gardant le mot le plus central / le plus confiant. */
  P.recognizeTiled = async (canvas, params, tw, th, ov = 0.2, up = 1) => {
    const W = canvas.width, H = canvas.height;
    if (W <= tw * 1.15 && H <= th * 1.15 && up === 1) return (await P.recognize(canvas, params)).words.map(w => ({ ...w, inner: true }));
    const nx = Math.max(1, Math.ceil((W - tw * ov) / (tw * (1 - ov)))), ny = Math.max(1, Math.ceil((H - th * ov) / (th * (1 - ov))));
    const stepX = nx > 1 ? (W - tw) / (nx - 1) : 0, stepY = ny > 1 ? (H - th) / (ny - 1) : 0;
    const jobs = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = Math.round(i * stepX), y = Math.round(j * stepY), w = Math.min(tw, W - x), h = Math.min(th, H - y);
      // agrandissement de la tuile au moment de l'OCR (petites polices) sans alourdir l'image de travail
      const c = P.canvasOf(Math.round(w * up), Math.round(h * up)), cx2 = c.getContext('2d'); cx2.imageSmoothingQuality = 'high'; cx2.drawImage(canvas, x, y, w, h, 0, 0, c.width, c.height);
      jobs.push(P.recognize(c, params).then(r => r.words.map(w0 => ({ ...w0, x0: w0.x0 / up, x1: w0.x1 / up, y0: w0.y0 / up, y1: w0.y1 / up })).map(wd => {
        const m = 6, inner = wd.x0 > m && wd.y0 > m && wd.x1 < w - m && wd.y1 < h - m;
        const dc = Math.hypot((wd.x0 + wd.x1) / 2 - w / 2, (wd.y0 + wd.y1) / 2 - h / 2) / Math.hypot(w, h);
        return { ...wd, x0: wd.x0 + x, x1: wd.x1 + x, y0: wd.y0 + y, y1: wd.y1 + y, inner, dc };
      })));
    }
    const all = (await Promise.all(jobs)).flat();
    all.sort((a, b) => (b.inner - a.inner) || (a.dc - b.dc) || (b.conf - a.conf));
    const keep = [];
    const area = (w) => (w.x1 - w.x0) * (w.y1 - w.y0);
    for (const w of all) {
      const clash = keep.some(k => { const ix = Math.min(w.x1, k.x1) - Math.max(w.x0, k.x0), iy = Math.min(w.y1, k.y1) - Math.max(w.y0, k.y0); return ix > 0 && iy > 0 && ix * iy > 0.3 * Math.min(area(w), area(k)); });
      if (!clash) keep.push(w);
    }
    return keep;
  };

  // ---------- canvas utilitaires ----------
  P.canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  P.loadImage = (src) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img); img.onerror = () => rej(new Error('Image illisible'));
    img.src = typeof src === 'string' ? src : URL.createObjectURL(src);
  });
  P.imageToRGB = (img, maxSide = 3600) => {
    const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = P.canvasOf(Math.round(img.naturalWidth * s), Math.round(img.naturalHeight * s));
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height);
    return IP.fromImageData(ctx.getImageData(0, 0, c.width, c.height));
  };
  P.grayToCanvas = (g) => { const c = P.canvasOf(g.w, g.h); c.getContext('2d').putImageData(IP.toImageData(g), 0, 0); return c; };
  P.rgbToCanvas = (rgb) => { const c = P.canvasOf(rgb.w, rgb.h); c.getContext('2d').putImageData(IP.rgbToImageData(rgb), 0, 0); return c; };
  P.binToCanvas = (bin, w, h) => { const c = P.canvasOf(w, h); c.getContext('2d').putImageData(IP.binToImageData(bin, w, h), 0, 0); return c; };

  /* ---------- prétraitement d'une « unité » (page, ticket…) ---------- */
  P.preprocess = (rgb, o = {}) => {
    const t0 = performance.now();
    let g = IP.luma(rgb);
    // anti-moiré / débruitage léger avant tout
    const native = IP.isNative(g);
    if (native && o.denoiseForced === undefined) o = { ...o, denoise: 0 };
    if (o.denoise !== 0) g = IP.gaussian(g, o.denoise ?? 0.7);
    // échelle : hauteur de caractère visée ≈ 30 px
    const g0 = IP.normalizeBackground(g, 12);
    const th = IP.textHeight(g0) || 12;
    const target = o.targetHeight || 30;
    let scale = Math.min(o.maxScale || 4, Math.max(1, target / th));
    const maxPix = o.maxPixels || 14e6;
    if (g.w * g.h * scale * scale > maxPix) scale = Math.max(1, Math.sqrt(maxPix / (g.w * g.h)));
    const gs = scale > 1.05 ? IP.resize(g, g.w * scale, g.h * scale) : g;
    const Hs = th * scale;
    const gn = IP.normalizeBackground(gs, Math.max(8, Math.round(Hs * 0.9)));
    // champ d'inclinaison estimé sur une version réduite
    const ks = Math.min(1, 1400 / gn.w), small = ks < 1 ? IP.resize(gn, gn.w * ks, gn.h * ks) : gn;
    const sb = new Uint8Array(small.w * small.h); for (let i = 0; i < sb.length; i++) sb[i] = small.d[i] < 190 ? 1 : 0;
    const field = o.deskew === false ? { x0: small.w / 2, a: 0, b: 0, bands: [] } : IP.estimateSkewField(sb, small.w, small.h, { rotationOnly: o.rotationOnly });
    const gr = IP.rectify(gn, field, 1 / ks);
    const fieldBig = { x0: field.x0 / ks, a: field.a, b: field.b * ks };
    const grRaw = gr;
    const grL = !o.lcn ? gr : IP.localContrast(gr, Math.max(6, Math.round(Hs * (o.lcnR || 0.75))), o.lcnFloor || 40);
    // binarisation optionnelle
    // filets de tableau : détection + effacement avant OCR
    // capture d'écran native (fond blanc pur) : les filets gris clair deviennent détectables
    let nWhite = 0; for (let i = 0; i < grL.d.length; i += 7) if (grL.d[i] >= 250) nWhite++;
    const clean = nWhite / (grL.d.length / 7) > 0.55;
    const rr = IP.removeRules(grL, Hs, o.lcn ? 170 : clean ? 236 : 200, native ? 0.45 : 0.15);
    const rules = rr.rules;
    const grO = o.removeRules === false ? grL : rr.img;
    let bin = null;
    if (o.binarize) { bin = IP.sauvola(grO, Math.max(10, Math.round(Hs * 1.2)), o.sauvolaK || 0.2); }
    // correspondance coordonnées traitées → image de l'unité (pour la couleur des flèches)
    const toUnit = (x, y) => { const s = fieldBig.a + fieldBig.b * y; return { x: x / scale, y: (y + s * (x - fieldBig.x0)) / scale }; };
    const boxes = native ? IP.findBoxes(grL, Hs) : [];
    return { native, boxes, clean, gray: grO, grayRaw: grRaw, refine: grL, bin, scale, textHeight: th, Hs, field: fieldBig, skewDeg: Math.atan(field.a) * 180 / Math.PI, keystone: field.b, rules, toUnit, ms: performance.now() - t0 };
  };

  /* ---------- seconde passe : ré-OCR ciblé des cellules ----------
   * - en-têtes de colonne (dates/heures) illisibles
   * - libellés vides ou non reconnus par le lexique
   * - valeurs douteuses (confiance faible, format non numérique, cellule
   *   vide mais contenant de l'encre)
   * Chaque zone est recadrée depuis l'image normalisée SANS effacement des
   * filets, puis lue en mode « ligne unique » (PSM 7). */
  P.cropCanvas = (g, box, pad = 12, up = 1) => {
    if (up !== 1) { const c0 = P.cropCanvas(g, box, 0, 1); if (!c0) return null; const c = P.canvasOf(Math.round(c0.width * up) + 2 * pad, Math.round(c0.height * up) + 2 * pad), ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(c0, pad, pad, c0.width * up, c0.height * up); c.ink = c0.ink; c.rowsInk = c0.rowsInk; c.box = c0.box; return c; }
    if (![box.x0, box.x1, box.y0, box.y1].every(Number.isFinite)) return null;
    const x0 = Math.max(0, Math.floor(box.x0)), y0 = Math.max(0, Math.floor(box.y0));
    const x1 = Math.min(g.w, Math.ceil(box.x1)), y1 = Math.min(g.h, Math.ceil(box.y1));
    const w = x1 - x0, h = y1 - y0; if (w < 4 || h < 4) return null;
    const c = P.canvasOf(w + 2 * pad, h + 2 * pad), ctx = c.getContext('2d');
    const id = ctx.createImageData(w, h);
    let ink = 0, rowsInk = 0;
    for (let y = 0; y < h; y++) { let ri = 0; for (let x = 0; x < w; x++) {
      const v = g.d[(y + y0) * g.w + x + x0], j = 4 * (y * w + x);
      id.data[j] = id.data[j + 1] = id.data[j + 2] = v; id.data[j + 3] = 255; if (v < 150) { ink++; ri++; }
    } if (ri) rowsInk++; }
    c.rowsInk = rowsInk;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.putImageData(id, pad, pad);
    c.ink = ink; c.box = { x0, y0, x1, y1 };
    return c;
  };
  /* recadrage en niveaux de gris, agrandi (bicubique) puis légèrement flouté : optimum mesuré
   * pour les petites polices bitmap des captures d'écran (×4 au total + flou 1 px) */
  P.cropGray = (g, box, up = 1, blur = 0, pad = 16, trim = false) => {
    const x0 = Math.max(0, Math.round(box.x0)), y0 = Math.max(0, Math.round(box.y0)), x1 = Math.min(g.w, Math.round(box.x1)), y1 = Math.min(g.h, Math.round(box.y1));
    const w = x1 - x0, h = y1 - y0; if (w < 6 || h < 6) return null;
    let sub = IP.make(w, h), ink = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = g.d[(y + y0) * g.w + x + x0]; sub.d[y * w + x] = v; if (v < 150) ink++; }
    if (ink < 6) return { ink };
    if (trim) {
      // restes de filets en bordure : lignes/colonnes presque entièrement sombres près des bords
      const rowDark = (y) => { let n = 0; for (let x = 0; x < w; x++) if (sub.d[y * w + x] < 215) n++; return n / w; };
      const colDark = (x) => { let n = 0; for (let y = 0; y < h; y++) if (sub.d[y * w + x] < 200) n++; return n / h; };
      // (seuils élevés : le fût d'un chiffre aligné à droite ne doit pas passer pour un filet)
      let t0 = 0, b0 = h, l0 = 0, r0 = w; const m = Math.min(14, Math.floor(Math.min(w, h) / 4));
      for (let k = 0; k < m; k++) { if (rowDark(k) > 0.45) t0 = k + 1; if (rowDark(h - 1 - k) > 0.45) b0 = h - 1 - k; if (colDark(k) > 0.9) l0 = k + 1; if (colDark(w - 1 - k) > 0.9) r0 = w - 1 - k; }
      if (t0) t0 = Math.min(h, t0 + 1); if (l0) l0 = Math.min(w, l0 + 1); if (b0 < h) b0--; if (r0 < w) r0--;
      if (t0 || l0 || b0 < h || r0 < w) { const nw = r0 - l0, nh = b0 - t0; if (nw < 6 || nh < 6) return { ink: 0 }; const s2 = IP.make(nw, nh); ink = 0; for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const v = sub.d[(y + t0) * w + x + l0]; s2.d[y * nw + x] = v; if (v < 150) ink++; } sub = s2; if (ink < 6) return { ink }; }
    }
    if (up > 1.05) sub = IP.resize(sub, sub.w * up, sub.h * up);
    if (blur) sub = IP.gaussian(sub, blur);
    const c = P.canvasOf(sub.w + 2 * pad, sub.h + 2 * pad), ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.putImageData(IP.toImageData(sub), pad, pad);
    c.ink = ink; return c;
  };
  const ocrText = async (c, psm, wl) => {
    const r = await P.recognize(c, { tessedit_pageseg_mode: psm, tessedit_char_whitelist: wl || '' });
    const conf = r.words.length ? Math.min(...r.words.map(w => w.conf)) : 0;
    return { text: r.words.map(w => w.text).join(' ').trim(), conf, words: r.words };
  };
  // nettoie les ombres de filets verticaux restés en bord de zone (« | », « [ »)
  const trimEdges = (t) => t.replace(/^[|\[\]{}!¦]+\s*/, '').replace(/\s*[|\[\]{}!¦]+$/, '').trim();

  const fullVal = (pc) => pc.cumul !== null && pc.cumul !== undefined ? `${pc.value} (${pc.cumul})` : pc.value;
  P.refineTable = async (u, t, colorOfBox) => {
    const g = u.pre.refine, Hm = t.Hm, jobs = [];
    const dataCols = t.columns.map((c, i) => ({ c, i })).filter(o => !o.c.ref);
    // 1) en-têtes
    for (const { c } of dataCols) {
      if (c.date && c.time && !/\?/.test(c.date)) continue;
      const cv = P.cropCanvas(g, { x0: c.x0 - 0.6 * Hm, x1: c.x0 + 9 * Hm, y0: t.hdrBox.y0 - 0.4 * Hm, y1: t.hdrBox.y1 + 0.4 * Hm });
      if (!cv) continue;
      jobs.push(ocrText(cv, '6', '0123456789/:.').then(r => {
        const txt = r.text.replace(/\s+/g, ' ');
        const dm = txt.match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/), tm = txt.match(/\b(\d{1,2})[:.](\d{2})\b(?![\/.]\d)/);
        if (dm && (!c.date || /\?/.test(c.date))) c.date = `${dm[1].padStart(2, '0')}/${dm[2].padStart(2, '0')}/${dm[3]}`;
        if (tm && !c.time) c.time = `${tm[1].padStart(2, '0')}:${tm[2]}`;
        c.key = [c.date, c.time].filter(Boolean).join(' ');
      }));
    }
    // type de colonne : majoritairement numérique ?
    const numericCol = dataCols.map(({ i }) => {
      const vals = t.rows.map(r => r.cells[i].text).filter(Boolean);
      const n = vals.filter(v => Domain.isPureNumeric(v) || (Domain.parseCell(v).isNum && Domain.parseCell(v).junk <= 1 && v.length < 14)).length;
      return vals.length ? n / vals.length : 0;
    });
    // vrais filets de grille : couvrent une grande partie de la largeur (pas des alignements de texte)
    const lens = u.pre.rules.h.map(q => q.len).sort((a, b) => b - a), refLen = lens.length ? lens[Math.min(lens.length - 1, 5)] : 0;
    const hRules = u.pre.rules.h.filter(q => q.len >= 0.3 * g.w && q.len >= 0.6 * refLen);
    // bas de l'en-tête : filet épais parfois partiellement détecté, sinon limite synthétique sous le texte d'en-tête
    if (t.hdrBox) {
      const near = u.pre.rules.h.filter(q => q.len >= 0.1 * g.w && Math.abs(q.pos - t.hdrBox.y1) < 1.2 * Hm).sort((a, b) => b.pos - a.pos)[0];
      const hb = near || { pos: t.hdrBox.y1 + 0.3 * Hm, len: g.w, width: 2 };
      for (let k = hRules.length - 1; k >= 0; k--) if (Math.abs(hRules[k].pos - hb.pos) < 1.2 * Hm) hRules.splice(k, 1);
      hRules.push({ ...hb, hdr: true }); hRules.sort((a, b) => a.pos - b.pos);
    }
    const hR = hRules.map(q => q.pos);
    const band = (cyv) => {
      const up2 = hRules.filter(q => q.pos < cyv - 0.2 * Hm), dn = hRules.filter(q => q.pos > cyv + 0.2 * Hm);
      const a = up2.length ? up2[up2.length - 1] : null, b = dn.length ? dn[0] : null;
      if (!a || !b || b.pos - a.pos > 14 * Hm) return null;
      return { top: a.pos - (a.hdr ? (a.width || 2) : 0), bot: b.pos + 1 };
    };
    const vLongR = u.pre.rules.v.filter(q => q.len >= 0.2 * g.h), vLong = vLongR.map(q => q.pos);
    const labXs = t.rows.filter(r => r.labelWords && r.labelWords.length).map(r => Math.min(...r.labelWords.map(w => w.x0))).sort((a, b) => a - b);
    const lab0 = labXs.length ? labXs[Math.floor(labXs.length * 0.1)] : (t.labelX || 0);
    const widths = dataCols.map(o => o.c.end - o.c.start).filter(Number.isFinite).sort((a, b) => a - b);
    const colW = widths.length ? widths[widths.length >> 1] : 8 * Hm;
    const grid = !!u.pre.native && hR.length >= 3 && widths.length >= 2;
    const gUp = Math.min(3, Math.max(1, 4 / u.pre.scale));
    t.dbg = { grid, lab0, vLong, col0: dataCols[0].c.start, gUp, Hm, nH: hRules.length };
    if (grid) {
      // capture native : les lignes du tableau sont les bandes de la grille elle-même
      const cyRef = (r) => { const ys = r.cells.flatMap(c => c.words || []).map(w => (w.y0 + w.y1) / 2).sort((a, b) => a - b); return ys.length ? ys[ys.length >> 1] : r.mainCy; };
      const hbR = hRules.find(q => q.hdr);
      const yMax = Math.max(...t.rows.map(r => r.y1)) + 2 * Hm, yMin = (hbR ? hbR.pos : t.hdrBox.y1) - 1;
      const bands = [];
      for (let k = 0; k + 1 < hRules.length; k++) { const a = hRules[k], b = hRules[k + 1]; if (a.pos < yMin || b.pos > yMax || b.pos - a.pos < 0.9 * Hm || b.pos - a.pos > 14 * Hm) continue; bands.push({ a, b, rows: [] }); }
      const loose = [];
      for (const r of t.rows) { const c = cyRef(r); const bd = bands.find(q => c > q.a.pos && c < q.b.pos); if (bd) bd.rows.push(r); else loose.push(r); }
      const merged = bands.map(bd => {
        const rs = bd.rows, mid = (bd.a.pos + bd.b.pos) / 2;
        const base = rs[0] || { label: '', labelWords: [], cells: t.columns.map(() => ({ text: '', words: [], conf: null, box: null })), labelArea: { x0: lab0, x1: dataCols[0].c.start, y0: bd.a.pos, y1: bd.b.pos } };
        for (const o of rs.slice(1)) {
          base.label = (base.label + ' ' + o.label).trim(); base.labelWords = [...(base.labelWords || []), ...(o.labelWords || [])];
          o.cells.forEach((c, ci) => { if (c.text) { base.cells[ci].text = (base.cells[ci].text + ' ' + c.text).trim(); base.cells[ci].words = [...base.cells[ci].words, ...c.words]; } });
        }
        // mots du libellé situés hors de la bande (texte d'en-tête fusionné) : écartés
        const inB = (base.labelWords || []).filter(w => (w.y0 + w.y1) / 2 > bd.a.pos && (w.y0 + w.y1) / 2 < bd.b.pos);
        if (inB.length !== (base.labelWords || []).length) { base.labelWords = inB; base.label = inB.map(w => w.text).join(' '); base.hdrMerged = true; }
        base.y0 = bd.a.pos; base.y1 = bd.b.pos; base.mainCy = mid; base.single = bd.b.pos - bd.a.pos < 2.6 * Hm;
        if (!base.labelArea) base.labelArea = { x0: lab0, x1: dataCols[0].c.start, y0: bd.a.pos, y1: bd.b.pos };
        return base;
      });
      t.rows = [...merged, ...loose].sort((p, q) => p.mainCy - q.mainCy);
    }
    if (!grid && root.__EXP && root.__EXP.photoStrip !== false || (!grid && !(root.__EXP))) {
      // photo d'écran : chaque rangée d'une seule ligne est relue en entier (plus de contexte qu'une cellule isolée)
      const lastC = dataCols[dataCols.length - 1].c, xEnd = Math.min(g.w, Number.isFinite(lastC.end) ? lastC.end : lastC.x0 + 12 * Hm);
      const pre = [];
      for (const r of t.rows) {
        if (!r.single || !r.labelArea || !Number.isFinite(r.mainCy)) continue;
        const need = Domain.bestLabel(r.label).score < 0.86 || dataCols.some(({ i }, k) => { const c = r.cells[i]; return numericCol[k] >= 0.5 && (!c.text ? false : (!Domain.isPureNumeric(c.text) || (c.conf ?? 0) < 80)); });
        if (!need) continue;
        const X0 = Math.max(0, r.labelArea.x0 - 0.5 * Hm);
        const cv = P.cropGray(g, { x0: X0, x1: xEnd, y0: r.mainCy - 0.85 * Hm, y1: r.mainCy + 0.85 * Hm }, 1.5, 0, 16);
        if (!cv || !cv.getContext) continue;
        pre.push(P.recognize(cv, { tessedit_pageseg_mode: '7' }).then(res => {
          const labW = [], per = dataCols.map(() => []);
          for (const w of res.words) { if (w.conf < 30) continue; const xa = (w.x0 - 16) / 1.5 + X0, xc = ((w.x0 + w.x1) / 2 - 16) / 1.5 + X0; if (xc < dataCols[0].c.start) { labW.push(w); continue; } const k2 = dataCols.findIndex(o => xa + 0.3 * Hm >= o.c.start && xa + 0.3 * Hm < o.c.end); if (k2 >= 0 && xa < dataCols[k2].c.x0 + 10 * Hm) per[k2].push(w); }
          const lt = labW.map(w => w.text).join(' ');
          if (Domain.bestLabel(lt).score > Domain.bestLabel(r.label).score + 0.02) { r.label = lt; r.labelRefined = lt; }
          dataCols.forEach(({ i }, k2) => {
            if (numericCol[k2] < 0.5 || !per[k2].length) return;
            const cell = r.cells[i], t2 = per[k2].map(w => w.text).join(' '), c2 = Math.min(...per[k2].map(w => w.conf));
            const q2 = Domain.parseCell(t2), q1 = Domain.parseCell(cell.text), lab = Domain.bestLabel(r.label).label;
            if (!q2.isNum || q2.junk || !Domain.plausible(lab, q2.num)) return;
            const oldOk = q1.isNum && !q1.junk && Domain.plausible(lab, q1.num);
            if (oldOk && (cell.conf ?? 0) >= c2) return;
            cell.refined = { from: cell.text, strip: true }; cell.text = t2; cell.conf = c2;
          });
        }).catch(() => {}));
      }
      await Promise.all(pre);
    }
    // tableau à libellés connus du lexique (labo) ou inconnus (feuilles de médicaments) ?
    const lexShare = t.rows.filter(r => Domain.bestLabel(r.label).score >= 0.78).length / Math.max(1, t.rows.length);
    const unknownLabels = lexShare < 0.5;
    for (const r of t.rows) {
      // 2) libellés
      const lab = Domain.bestLabel(r.label);
      const gb = grid ? band(r.mainCy) : null;
      if (gb && r.labelArea && (unknownLabels || lab.score < 0.86)) {
        // bord gauche = début des libellés du tableau (zone commune), calé sur un filet vertical long s'il y en a un juste avant
        const lv = vLongR.filter(q => q.pos <= lab0 - 0.4 * Hm && q.pos > lab0 - 4 * Hm).sort((p2, q2) => q2.len - p2.len);
        const lx = lv.length ? lv[0].pos + 4 : lab0 - 1.5 * Hm;
        const cv = P.cropGray(g, { x0: lx - 6, x1: dataCols[0].c.start + 2, y0: gb.top, y1: gb.bot }, gUp, 1.0, 16, true);
        if (cv && cv.getContext) jobs.push(P.recognize(cv, { tessedit_pageseg_mode: '6' }).then(res => {
          const ws = res.words.filter(w => w.conf >= 30 && !(w.text.length <= 2 && !/[A-Za-z0-9]/.test(w.text)) && !(w.text.length === 1 && w.conf < 60));
          const txt = ws.map(w => w.text).join(' ').replace(/^(?:[|\[\]©®@&#+*]+\s*)+/, '').replace(/(?:\s*[|\[\]©®@&#]+)+$/, '').trim();
          const cand = Domain.bestLabel(txt);
          const keepOld = r.label && txt.length < 0.7 * r.label.length && !r.hdrMerged;
          if (txt.length >= 3 && !keepOld && (unknownLabels || cand.score > lab.score + 0.02)) { r.labelRefined = txt; r.label = txt; }
        }));
      } else if ((!r.label || lab.score < 0.86) && r.labelArea) {
        const a = r.labelArea, cy0 = r.mainCy;
        const box = r.single ? { x0: a.x0, x1: a.x1, y0: cy0 - 0.75 * Hm, y1: cy0 + 0.75 * Hm } : a;
        const cv = P.cropCanvas(g, box, 12, unknownLabels ? Math.min(2, Math.max(1, 28 / Hm)) : 1);
        if (cv && cv.ink > 15) jobs.push(ocrText(cv, r.single ? '7' : '6').then(res => {
          const txt = unknownLabels ? res.words.filter(w => w.conf >= 40).map(w => w.text).join(' ').replace(/^[|\[\]©®@&]+\s*/, '').trim() : res.text.replace(/\n/g, ' ').trim();
          const cand = Domain.bestLabel(txt);
          const mc = (ws) => ws && ws.length ? ws.reduce((a, w) => a + w.conf, 0) / ws.length : 0;
          const better = cand.score > lab.score + 0.02 || (!r.label && txt.length > 2) ||
            (unknownLabels && lab.score < 0.78 && cand.score < 0.78 && mc(res.words) > mc(r.labelWords) + 8 && txt.length >= r.label.length * 0.7);
          if (txt && better) { r.labelRefined = txt; r.label = txt; }
        }));
      }
      // 3) valeurs
      // bande d'une seule ligne : toute la rangée est relue d'un coup (une longue ligne donne plus de contexte
      // au moteur que des cellules de 2 chiffres), filets verticaux effacés, mots réaffectés aux colonnes
      const sb = grid ? band(r.mainCy) : null;
      if (sb && sb.bot - sb.top < 3.2 * Hm) {
        r.strip = true;
        const lastC = dataCols[dataCols.length - 1].c, X0 = Math.round(dataCols[0].c.start), X1 = Math.min(g.w, Math.round(Number.isFinite(lastC.end) ? lastC.end : lastC.start + colW));
        const Y0 = Math.max(0, Math.round(sb.top)), Y1 = Math.min(g.h, Math.round(sb.bot)), W = X1 - X0, H = Y1 - Y0;
        if (W > 20 && H > 8) {
          let sub = IP.make(W, H), ink = 0;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sub.d[y * W + x] = g.d[(y + Y0) * g.w + x + X0];
          for (const { c } of dataCols) for (const xb of [c.start, c.end]) if (Number.isFinite(xb)) for (let dx = -4; dx <= 4; dx++) { const x = Math.round(xb) - X0 + dx; if (x >= 0 && x < W) for (let y = 0; y < H; y++) sub.d[y * W + x] = 255; }
          for (const y of [0, 1, 2, 3, 4, 5, H - 6, H - 5, H - 4, H - 3, H - 2, H - 1]) { if (y < 0 || y >= H) continue; let n = 0; for (let x = 0; x < W; x++) if (sub.d[y * W + x] < 200) n++; if (n > 0.3 * W) for (let x = 0; x < W; x++) sub.d[y * W + x] = 255; }
          for (let i2 = 0; i2 < sub.d.length; i2++) if (sub.d[i2] < 150) ink++;
          if (ink >= 6) {
            const pad = 16; sub = IP.gaussian(IP.resize(sub, W * gUp, H * gUp), 1.0);
            const cv = P.canvasOf(sub.w + 2 * pad, sub.h + 2 * pad), ctx = cv.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.putImageData(IP.toImageData(sub), pad, pad);
            jobs.push(P.recognize(cv, { tessedit_pageseg_mode: '7' }).then(res => {
              const per = dataCols.map(() => []);
              for (const w of res.words) { if (w.conf < 30 || /^[|\\\/_~—–-]+$/.test(w.text)) continue; const xc = ((w.x0 + w.x1) / 2 - pad) / gUp + X0; const k2 = dataCols.findIndex(o => xc >= o.c.start && xc < (Number.isFinite(o.c.end) ? o.c.end : o.c.start + colW)); if (k2 >= 0) per[k2].push(w); }
              dataCols.forEach(({ i }, k2) => {
                const cell = r.cells[i], ws = per[k2]; if (!ws.length) return;
                const t2 = ws.map(w => w.text).join(' ').replace(/[}\]]/g, ')').replace(/[{\[]/g, '(').trim();
                const oldNum = Domain.isPureNumeric(cell.text) && !/^\S{1,2}\s/.test(cell.text), newNum = Domain.isPureNumeric(t2);
                if (oldNum && (cell.conf ?? 0) >= 80) return;
                if (numericCol[k2] >= 0.5 && oldNum && !newNum) return;
                cell.refined = { from: cell.text, strip: true }; cell.text = t2; cell.conf = Math.min(...ws.map(w => w.conf));
              });
            }));
          } else dataCols.forEach(({ i }) => { const cell = r.cells[i]; if (cell.text && (cell.conf ?? 0) < 60) { cell.text = ''; cell.words = []; } });
        }
      }
      dataCols.forEach(({ c, i }, k) => {
        const cell = r.cells[i];
        if (r.strip) return;
        if (grid) {
          // capture native : chaque cellule de la grille est relue isolément
          const left = c.start, right = Number.isFinite(c.end) ? c.end : c.start + colW;
          const bd = band(r.mainCy); if (!bd) return;
          // valeur numérique déjà lue avec une bonne confiance : on la garde (la relecture isolée de 2 chiffres est moins fiable)
          if (Domain.isPureNumeric(cell.text) && !/^\S{1,2}\s/.test(cell.text) && (cell.conf ?? 0) >= 80) return;
          const cv = P.cropGray(g, { x0: left - 2, x1: right + 2, y0: bd.top, y1: bd.bot }, gUp, 1.0, 16, true);
          if (!cv) return;
          if (!cv.getContext) { if (cell.text && cv.ink < 3) { cell.text = ''; cell.words = []; } return; }
          jobs.push(P.recognize(cv, { tessedit_pageseg_mode: bd.bot - bd.top < 3.2 * Hm ? '7' : '6' }).then(res => {
            const ws = res.words.filter(w => w.conf >= 30 && !/^[|\\\/_~—–-]+$/.test(w.text) && !(w.text.length === 1 && /[^0-9BSsgGhMUI]/.test(w.text) && w.conf < 80));
            let txt = ws.map(w => w.text).join(' ').replace(/[}\]]/g, ')').replace(/[{\[]/g, '(').trim();
            if (!txt) return;
            if (numericCol[k] >= 0.5 && !Domain.isPureNumeric(txt) && txt.length <= 8) {
              return P.recognize(cv, { tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.()/<>+-' }).then(r2 => {
                const t2 = r2.words.map(w => w.text).join(' ').trim();
                const fin = Domain.isPureNumeric(t2) ? t2 : (Domain.isPureNumeric(cell.text) ? cell.text : txt);
                cell.refined = { from: cell.text, grid: true }; cell.text = fin; cell.conf = r2.words.length ? Math.min(...r2.words.map(w => w.conf)) : 0;
              });
            }
            const isNumOld = Domain.isPureNumeric(cell.text), isNumNew = Domain.isPureNumeric(txt);
            if (numericCol[k] >= 0.5 && isNumOld && !isNumNew) return;
            cell.refined = { from: cell.text, grid: true }; cell.text = txt; cell.conf = Math.min(...ws.map(w => w.conf));
          }));
          return;
        }
        const pc = Domain.parseCell(cell.text);
        // cellule numérique : colonne majoritairement numérique, ou ligne de résultats chiffrés (tableau mixte)
        const rowNumeric = dataCols.filter(o => Domain.isPureNumeric(r.cells[o.i].text)).length >= Math.max(1, dataCols.filter(o => r.cells[o.i].text).length * 0.5);
        const isNumCol = numericCol[k] >= 0.5 || (rowNumeric && t.columns[i].date);
        const rowLab = Domain.bestLabel(r.label).label;
        const implausible = isNumCol && pc.isNum && !Domain.plausible(rowLab, pc.num);
        const suspicious = implausible || !cell.text || (cell.conf !== null && cell.conf < 80) || (isNumCol && (!pc.isNum || pc.junk > 0 || !Domain.isPureNumeric(cell.text)));
        // flèche ↑/↓ : encre verticale à gauche de l'alignement de la colonne, couleur rouge = haut
        const vcy = (cell.cy && pc.isNum && !pc.junk) ? cell.cy : (r.mainCy || cell.cy);
        const lineOk = r.single || isNumCol;
        if (isNumCol && lineOk && cell.text && t.columns[i].date && colorOfBox) {
          const ya = vcy - 0.75 * Hm, yb = vcy + 0.75 * Hm;
          const cvA0 = P.cropCanvas(g, { x0: c.start + 0.2 * Hm, x1: c.x0 + 0.4 * Hm, y0: ya, y1: yb }, 0);
          if (cvA0 && cvA0.ink > 0.03 * Hm * Hm && cvA0.rowsInk > 0.5 * Hm) {
            const col = colorOfBox(cvA0.box), vb = cell.box ? colorOfBox(cell.box) : null;
            const red = (q) => q ? q.r - Math.max(q.g, q.b) : 0;
            const g2 = col && red(col) > 35 && red(col) - red(vb) > 25 ? '↑' : '↓';
            cell.text = g2 + ' ' + (pc.isNum ? fullVal(pc) : cell.text);
          } else if (pc.isNum && pc.glyph && cvA0 && cvA0.ink < 0.02 * Hm * Hm) {
            cell.text = fullVal(pc); // pas de flèche réelle dans l'image : le « 1 » / « J » était du bruit
          }
        }
        // cellule texte multi-lignes (feuille de soins) : relecture du bloc entier, on garde la plus « conforme »
        if (!isNumCol && !r.single && cell.text && cell.area) {
          const ar = { x0: c.start + 0.15 * Hm, x1: Math.min(c.end, c.start + 14 * Hm) - 0.15 * Hm, y0: r.y0 - 0.1 * Hm, y1: r.y1 + 0.1 * Hm };
          const cvB = P.cropCanvas(g, ar, 12, Math.min(2, Math.max(1, 28 / Hm)));
          if (cvB && cvB.ink > 20) jobs.push(ocrText(cvB, '6').then(res => {
            const q = (txt, confs) => { const toks = txt.split(/\s+/).filter(Boolean); const units = toks.filter(x => D_UNIT(x)).length; const nums = toks.filter(x => /\d/.test(x)).length; const junk = toks.filter(x => !/\d/.test(x) && !D_UNIT(x) && x.length <= 3).length; return confs + 8 * units + 4 * nums - 12 * junk; };
            const D_UNIT = (x) => Domain.UNITS.includes(Domain.fixUnitToken(x).replace(/[()),.;]/g, ''));
            const mc = (ws) => ws.length ? ws.reduce((a, w) => a + w.conf, 0) / ws.length : 0;
            const newT = res.words.map(w => w.text).join(' ');
            const nOld = cell.text.split(/\s+/).length, nNew = newT.split(/\s+/).length;
            if (newT && nNew <= nOld + 2 && !/["“”«»]/.test(newT) && q(newT, mc(res.words)) > q(cell.text, mc(cell.words)) + 5) { cell.refined = { from: cell.text }; cell.text = newT; }
          }));
          return;
        }
        if (!suspicious || !lineOk) return;
        const y0 = vcy - 0.75 * Hm, y1 = vcy + 0.75 * Hm;
        // zone de la flèche (à gauche de l'alignement de l'en-tête) et zone de la valeur
        const split = c.x0 + 0.4 * Hm;
        const xEnd = Math.min(c.end - 0.2 * Hm, c.x0 + 12 * Hm);
        const cvV = P.cropCanvas(g, { x0: split, x1: xEnd, y0, y1 }, 12, 1.5);
        if (!cvV || cvV.ink < 12) return;
        const cvA = P.cropCanvas(g, { x0: c.start + 0.2 * Hm, x1: split, y0, y1 }, 0);
        const cvV1 = P.cropCanvas(g, { x0: split, x1: xEnd, y0, y1 });
        jobs.push(Promise.all([ocrText(cvV, '7', isNumCol ? '0123456789.,-<>+()' : ''), isNumCol ? ocrText(cvV, '7') : null, isNumCol && cvV1 ? ocrText(cvV1, '7', '0123456789.,-<>+()') : null]).then(([a, b, c3]) => {
          const cands = [a, b, c3].filter(Boolean).map(x => ({ ...x, text: trimEdges(x.text) })).filter(x => x.text);
          if (!cands.length) return;
          const scoreOf = (x) => { const q = Domain.parseCell(x.text); return (q.isNum ? 100 - 30 * (q.junk || 0) - (Domain.plausible(rowLab, q.num) ? 0 : 90) : 0) + x.conf; };
          cands.sort((p, q) => scoreOf(q) - scoreOf(p));
          const best = cands[0];
          if (isNumCol && !Domain.parseCell(best.text).isNum && cell.text) return; // ne jamais remplacer par du non-numérique
          // ne pas perdre d'information : une valeur bien formée n'est pas remplacée par une lecture plus courte (« 44 (550) » → « 44 »)
          const nd = (x) => (x.match(/\d/g) || []).length;
          if (pc.isNum && !pc.junk && nd(best.text) < nd(cell.text.replace(/^\S{1,2}\s/, ''))) return;
          const old = scoreOf({ text: pc.isNum && !pc.junk ? fullVal(pc) : cell.text, conf: cell.conf || 0 }) - (pc.junk ? 50 : 0);
          if (scoreOf(best) <= old && cell.text) return;
          // flèche : encre dans la zone gauche → couleur (rouge = haut)
          let glyph = '';
          if (cvA && cvA.ink > 0.04 * Hm * Hm && cvA.rowsInk > 0.55 * Hm && colorOfBox) {
            const col = colorOfBox(cvA.box);
            glyph = col && col.r - Math.max(col.g, col.b) > 35 ? '↑' : '↓';
          } else if (pc.flag === 'H') glyph = '↑'; else if (pc.flag === 'L') glyph = '↓';
          cell.refined = { from: cell.text, conf: best.conf };
          cell.text = (glyph ? glyph + ' ' : '') + best.text;
          cell.conf = best.conf;
        }));
      });
    }
    await Promise.all(jobs);
    if (grid) t.rows = t.rows.filter(r => (r.label && /[A-Za-zÀ-ÿ]{2}/.test(r.label)) || r.cells.some(c => c.text));
  };

  /* ---------- orientation de la page ---------- */
  P.detectRotation = async (rgb) => {
    const k = Math.min(1, 900 / Math.max(rgb.w, rgb.h));
    const g = IP.normalizeBackground(IP.resize(IP.luma(rgb), rgb.w * k, rgb.h * k), 10);
    const bin = new Uint8Array(g.w * g.h); for (let i = 0; i < bin.length; i++) bin[i] = g.d[i] < 150 ? 1 : 0;
    const { boxes } = IP.components(bin, g.w, g.h);
    // densité de « caractères » (petites composantes) par case
    const cell = 30, gw = Math.ceil(g.w / cell), gh = Math.ceil(g.h / cell), dens = new Float32Array(gw * gh);
    for (const b of boxes) { const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1; if (bw <= 25 && bh <= 25 && b.n >= 4) dens[Math.floor((b.y0 + b.y1) / 2 / cell) * gw + Math.floor((b.x0 + b.x1) / 2 / cell)]++; }
    const ww = Math.max(1, Math.round(gw / 3)), wh = Math.max(1, Math.round(gh / 3));
    let best = -1, bx = 0, by = 0;
    for (let y = 0; y + wh <= gh; y++) for (let x = 0; x + ww <= gw; x++) { let s2 = 0; for (let j = 0; j < wh; j++) for (let i = 0; i < ww; i++) s2 += dens[(y + j) * gw + x + i]; if (s2 > best) { best = s2; bx = x; by = y; } }
    const box = { x0: bx * cell / k, y0: by * cell / k, x1: Math.min(rgb.w, (bx + ww) * cell / k), y1: Math.min(rgb.h, (by + wh) * cell / k) };
    const crop = IP.cropRGB(rgb, box.x0, box.y0, box.x1, box.y1);
    const n0 = IP.normalizeBackground(IP.luma(crop), 12);
    // échantillon limité à ~1,2 Mpx après agrandissement (le test d'orientation doit rester rapide)
    const th = IP.textHeight(n0) || 12, up = Math.min(3, Math.max(1, 28 / th), Math.max(1, Math.sqrt(1.2e6 / (crop.w * crop.h))));
    const prep = (img) => { const gg = IP.normalizeBackground(IP.luma(img), 12); const gs = up > 1.05 ? IP.resize(gg, gg.w * up, gg.h * up) : gg; return P.grayToCanvas(gs); };
    const count = async (img) => { const r = await P.recognize(prep(img), { tessedit_pageseg_mode: '11' }); return r.words.filter(x => x.conf > 75 && /[A-Za-z0-9]{3}/.test(x.text)).length; };
    const c0 = await count(crop);
    if (c0 >= 15) return 0;
    const [cp, cm] = await Promise.all([count(IP.rotate90(crop, true)), count(IP.rotate90(crop, false))]);
    const m = Math.max(cp, cm);
    if (m >= 8 && m > 1.5 * c0) return cp >= cm ? 90 : -90;
    return 0;
  };

  /* ---------- traitement complet d'une image ---------- */
  P.processImage = async (img, name, o = {}, onStep = () => {}) => {
    if (root.__EXP) o = Object.assign({}, o, root.__EXP);
    let rgb = P.imageToRGB(img);
    const result = { name, width: rgb.w, height: rgb.h, units: [], records: [], warnings: [] };
    const T = { start: performance.now() }; result.timing = T;
    onStep('Analyse de la scène');
    // orientation : test par l'OCR sur la zone la plus dense en caractères (0°, puis ±90° si la lecture est mauvaise)
    let rgbO = rgb;
    if (o.orientation !== false) {
      const rot = await P.detectRotation(rgb);
      if (rot) { rgbO = IP.rotate90(rgb, rot > 0); result.rotated = rot; }
    }
    const rgb0 = rgb; rgb = rgbO; result.width = rgb.w; result.height = rgb.h;
    // feuilles / tickets posés sur un fond (photo de bureau)
    let sheets = o.mode === 'page' ? [] : IP.findPaperSheets(rgb);
    const area = rgb.w * rgb.h;
    // feuilles crédibles : rectangles pleins (tickets, pages) — pas une zone claire d'écran
    sheets = sheets.filter(sh => sh.fill > 0.85);
    if (sheets.length === 1 && sheets[0].area > 0.6 * area) sheets = [];
    result.sheetStats = IP.findPaperSheets.last = sheets.map(s => ({ fill: +s.fill.toFixed(2), aspect: +s.aspect.toFixed(2) }));
    let units;
    if (sheets.length) units = sheets.map((sh, i) => ({ id: i, rgb: IP.extractSheet(rgb, sh), sheet: sh, kind: 'feuille' }));
    else units = [{ id: 0, rgb, sheet: null, kind: 'page' }];
    result.sceneKind = (sheets.length ? `${sheets.length} feuille(s)/ticket(s) détecté(s)` : 'page / écran') + (result.rotated ? ` · image pivotée de ${result.rotated}°` : '');

    T.scene = performance.now();
    // prétraitement + OCR (en parallèle sur le pool)
    await Promise.all(units.map(async (u, i) => {
      const pp = P.preprocess(u.rgb, { lcn: !!u.sheet, removeRules: false, denoise: u.sheet ? 0 : 0.7, ...o, rotationOnly: !!u.sheet });
      u.pre = pp;
      onStep(`OCR ${i + 1}/${units.length}`);
      const canvas = pp.bin ? P.binToCanvas(pp.bin, pp.gray.w, pp.gray.h) : P.grayToCanvas(pp.gray);
      u.canvas = canvas;
      const psm = o.psm || (u.sheet ? '6' : '11');
      const tw = Math.round(pp.Hs * (o.tileW || 45)), th = Math.round(pp.Hs * (o.tileH || 26));
      // échelle plafonnée par la mémoire : on complète par un agrandissement des tuiles
      const up = Math.min(2, Math.max(1, (o.targetHeight || 30) / Math.max(1, pp.Hs)));
      pp.tileUp = up;
      const second = (u.sheet && o.secondPass !== false) ? P.recognize(canvas, { tessedit_pageseg_mode: '4' }) : null;
      u.words = (u.sheet && o.ticketWhole) ? (await P.recognize(canvas, { tessedit_pageseg_mode: psm })).words : await P.recognizeTiled(canvas, { tessedit_pageseg_mode: psm }, tw, th, 0.2, up > 1.15 ? up : 1);
      if (second) u.words2 = (await second).words;
    }));
    T.ocr1 = performance.now();

    onStep('Analyse de la mise en page');
    for (const u of units) {
      const lay = Layout.analyze(u.words, u.pre.rules, u.pre.boxes);
      u.layout = lay;
      const allText = lay.lines.map(l => l.text).join('\n');
      const colorOf = (w) => {
        const a = u.pre.toUnit(w.x0, w.y0), b = u.pre.toUnit(w.x1, w.y1);
        return IP.inkColor(u.rgb, { x0: a.x, y0: a.y, x1: b.x, y1: b.y });
      };
      if (o.mode !== 'table' && o.mode !== 'text' && Domain.isBloodGasTicket(allText) && !lay.regions.some(r => r.type === 'table' && r.mode === 'anchored')) {
        u.ticket = Domain.parseBloodGasTicket(lay.lines);
        if (u.words2 && u.words2.length > 20) { try { u.ticket = Domain.mergeTickets(u.ticket, Domain.parseBloodGasTicket(Layout.analyze(u.words2, u.pre.rules, []).lines)); } catch (e) { console.warn('double lecture ignorée', e); } }
        u.kind = 'ticket de gaz du sang';
      }
      // patient affiché en tête d'écran (pour regrouper les images d'un même patient)
      if (!u.ticket && !result.patient) {
        const STOP = /^(CONSULTATION|RANGUEIL|REA|POLY|CHU|AVERTISSEMENT|ANESTHESIE|PHILIPS|BIOCHIMIE|HEMOSTASE|DOSSIER|SURVEILLANCE|TOULOUSE|TYPE|FINAL)$/;
        for (const l of lay.lines) { if (l.cy > 0.25 * u.pre.gray.h) break; const m = l.text.match(/(?:^|[^A-Za-zÀ-ÿ])([A-ZÉÈÀÇ]{3,}(?:[ -][A-ZÉÈÀÇ]{3,}){1,2})(?![a-zà-ÿ])/); if (m && !m[1].split(/[ -]/).some(wd => STOP.test(wd))) { result.patient = m[1]; break; } }
      }
      u.tables = lay.regions.filter(r => r.type === 'table' && (o.mode !== 'text'));
      if (u.ticket) {
        // étiquette manuscrite : gardée seulement si elle ressemble à un code court (T0, T10, TPC…)
        const lb = (u.ticket.label || '').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).filter(x => /^[A-Z]{0,3}\d{0,3}$/.test(x) && x.length >= 2);
        u.ticket.label = lb.length ? lb[lb.length - 1] : '';
      }
      u.texts = u.ticket ? [] : lay.regions.filter(r => r.type === 'text' || (o.mode === 'text' && r.type === 'table'));
      if (o.mode === 'text') u.tables = [];
      u.records = [];
      const colorOfBox = (b) => { const a = u.pre.toUnit(b.x0, b.y0), c = u.pre.toUnit(b.x1, b.y1); return IP.inkColor(u.rgb, { x0: a.x, y0: a.y, x1: c.x, y1: c.y }); };
      if (o.refine !== false) {
        onStep('Seconde passe (cellules douteuses)');
        for (const t of u.tables) if (t.mode === 'anchored') { try { await P.refineTable(u, t, colorOfBox); } catch (e) { console.warn('seconde passe ignorée', e); } }
        // formulaires : relecture de la case valeur (vide ou peu sûre) à droite du libellé
        const forms = u.tables.filter(t => t.mode === 'form');
        await Promise.all(forms.flatMap(t => t.rows.filter(r => r.boxArea).map(async (r) => {
          const b = r.boxArea, Hm = t.Hm, multi = b.y1 - b.y0 > 2.4 * Hm;
          const cv = P.cropGray(u.pre.refine, { x0: b.x0 + 4, x1: b.x1 - 4, y0: b.y0 + 3, y1: b.y1 - 3 }, Math.min(2.5, Math.max(1, 30 / Hm)), 0.6);
          if (!cv || !cv.getContext) { if (cv && cv.ink < 3) r.cells[0].text = ''; return; }
          try {
            const res = await P.recognize(cv, { tessedit_pageseg_mode: multi ? '6' : '7' });
            const ws = res.words.filter(w => w.conf >= 25);
            const txt = multi ? (res.text || '').split('\n').map(x => x.trim()).filter(Boolean).join('\n') : ws.map(w => w.text).join(' ');
            const mc = ws.length ? ws.reduce((a, w) => a + w.conf, 0) / ws.length : 0;
            if (txt && mc >= 55) { r.cells[0].refined = { from: r.cells[0].text }; r.cells[0].text = txt.replace(/^[|\[\]]+\s*/, '').replace(/\s*[|\[\]]+$/, ''); r.cells[0].conf = Math.round(Math.min(...ws.map(w => w.conf))); }
          } catch (e) { /* facultatif */ }
        })));
        await Promise.all(forms.flatMap(t => t.rows.filter(r => !r.boxArea && r.single && (!r.cells[0].text || (r.cells[0].conf ?? 0) < 80)).map(async (r) => {
          const Hm = t.Hm, vx = t.columns[0].x0;
          const others = forms.filter(o => o !== t && o.box.x0 > vx + 3 * Hm).map(o => o.box.x0);
          const xEnd = Math.min(vx + 30 * Hm, ...others.map(x => x - Hm), u.pre.refine.w);
          const cv = P.cropCanvas(u.pre.refine, { x0: vx - 0.5 * Hm, x1: xEnd, y0: r.mainCy - 0.75 * Hm, y1: r.mainCy + 0.75 * Hm }, 12, Math.min(2, Math.max(1, 28 / Hm)));
          if (!cv || cv.ink < 10) return;
          try {
            const res = await P.recognize(cv, { tessedit_pageseg_mode: '7' });
            const txt = res.words.filter(w => w.conf >= 50).map(w => w.text).join(' ').replace(/^[|\[\]*]+\s*/, '').replace(/\s*[|\[\]]+$/, '').trim();
            const conf = res.words.length ? Math.min(...res.words.map(w => w.conf)) : 0;
            if (txt && (!r.cells[0].text || conf > (r.cells[0].conf ?? 0))) { r.cells[0].refined = { from: r.cells[0].text }; r.cells[0].text = txt; r.cells[0].conf = conf; }
          } catch (e) { /* facultatif */ }
        })));
      }
      // texte libre : relecture de chaque bloc en mode « colonne de texte » (PSM 4)
      if (o.refine !== false && !u.ticket) {
        const Hm = lay.Hm;
        await Promise.all(u.texts.filter(t => t.lines.length >= 2 || t.text.length > 25).map(async (t) => {
          const cv = P.cropCanvas(u.pre.refine, { x0: t.box.x0 - 0.6 * Hm, x1: t.box.x1 + 0.6 * Hm, y0: t.box.y0 - 0.4 * Hm, y1: t.box.y1 + 0.4 * Hm });
          if (!cv) return;
          try {
            const r = await P.recognize(cv, { tessedit_pageseg_mode: '4' });
            const mc = (ws) => ws.length ? ws.reduce((a, w) => a + w.conf, 0) / ws.length : 0;
            const before = mc(lay.lines.flatMap(l => l.words).filter(w => w.x0 >= t.box.x0 - 2 && w.x1 <= t.box.x1 + 2 && w.y0 >= t.box.y0 - 2 && w.y1 <= t.box.y1 + 2));
            const txt = (r.text || '').split('\n').map(x => x.trim()).filter(Boolean);
            if (txt.length && mc(r.words) > before + 3 && r.words.length >= 0.8 * t.text.split(/\s+/).length) { t.textOCR1 = t.text; t.text = txt.join('\n'); t.lines = txt; t.conf = Math.round(mc(r.words)); }
          } catch (e) { /* relecture facultative */ }
        }));
      }
      for (const t of u.tables) {
        if (u.ticket && (t.mode === 'stream' || t.mode === 'form')) { t.hidden = true; continue; }
        if (t.mode === 'form') {
          t.records = t.rows.map(r => ({ section: 'Formulaire', row: r.label, rowRaw: r.label, col: 'Valeur', value: r.cells[0].text, conf: r.cells[0].conf, box: r.cells[0].box, flag: null, unit: '', ref: '' }));
          u.records.push(...t.records); continue;
        }
        t.records = Domain.interpretTable(t, { colorOf });
        u.records.push(...t.records);
      }
    }

    T.end = performance.now();
    // consolidation des tickets : paramètres × heures
    const tickets = units.filter(u => u.ticket);
    if (tickets.length) {
      // les tickets d'une même photo concernent le même patient : les champs illisibles prennent la valeur majoritaire
      for (const f of ['ID patient', 'Nom', 'Prénom', 'Date', 'Date naissance', 'Sexe']) {
        const cnt = {}; tickets.forEach(u => { let v = u.ticket.fields[f]; if (v && (f === 'Nom' || f === 'Prénom')) v = u.ticket.fields[f] = v.replace(/[^A-Za-zÀ-ÿ' -]/g, '').trim(); if (v) cnt[v] = (cnt[v] || 0) + 1; });
        const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
        if (best && (best[1] >= 2 || tickets.length === 1)) tickets.forEach(u => { if (u.ticket.fields[f] !== best[0] && (best[1] > tickets.length / 2 || !u.ticket.fields[f])) u.ticket.fields[f] = best[0]; });
      }
      const cols = tickets.map(u => ({ key: u.ticket.fields.Heure || `ticket ${u.id + 1}`, label: /^(TAG|TPC|T\d{1,2})$/.test(u.ticket.label || '') ? u.ticket.label : '', unit: u }));
      // étiquettes manuscrites : proposées d'après l'ordre chronologique (TAG, T0, T10 … TPC), modifiables
      if (cols.every(c => /^\d\d:\d\d$/.test(c.key)) && new Set(cols.map(c => c.key)).size === cols.length) {
        const seq = Domain.seriesLabels(cols.length), order = cols.slice().sort((a, b) => a.key.localeCompare(b.key));
        order.forEach((c, i) => { if (seq[i]) { c.label = seq[i]; c.labelGuess = true; } });
      }
      result.ticketTable = { cols, params: Object.keys(Domain.PLAUSIBLE) };
      for (const c of cols) for (const [k, v] of Object.entries(c.unit.ticket.params))
        result.records.push({ section: 'Gaz du sang', row: k, col: c.key, value: v.value, unit: v.unit, check: v.suspect || null, flag: null, conf: null, source: c.label, agreed: !!v.agreed,
          patient: c.unit.ticket.fields['ID patient'] || c.unit.ticket.fields.Nom || '', patientName: [c.unit.ticket.fields.Nom, c.unit.ticket.fields['Prénom']].filter(Boolean).join(' '), date: c.unit.ticket.fields.Date || '' });
      tickets.forEach(u => u.ticket.warnings.forEach(w => result.warnings.push(`[${u.ticket.fields.Heure || 'ticket ' + (u.id + 1)}] ${w}`)));
    }
    for (const u of units) result.records.push(...u.records);
    // libération mémoire : on ne garde que des images d'affichage réduites (8 bits)
    for (const u of units) {
      const ds = Math.min(1, 1800 / Math.max(u.canvas.width, u.canvas.height));
      const dc = P.canvasOf(Math.round(u.canvas.width * ds), Math.round(u.canvas.height * ds));
      dc.getContext('2d').drawImage(u.canvas, 0, 0, dc.width, dc.height);
      u.disp = dc; u.dispScale = ds;
      const ss = Math.min(1, 1800 / Math.max(u.rgb.w, u.rgb.h));
      u.src = P.rgbToCanvas(ss < 1 ? IP.resizeRGB(u.rgb, u.rgb.w * ss, u.rgb.h * ss) : u.rgb);
      u.procSize = { w: u.canvas.width, h: u.canvas.height };
      delete u.rgb; delete u.canvas;
      for (const k of ['gray', 'grayRaw', 'refine', 'bin']) delete u.pre[k];
    }
    for (const r of result.records) if (r.check) result.warnings.push(`${r.row} @ ${r.col} : ${r.check}`);
    result.units = units;
    return result;
  };

  root.Pipeline = P;
})(typeof self !== 'undefined' ? self : this);

