/* =====================================================================
 * imgproc.js — traitement d'image en JavaScript pur (aucune dépendance)
 * Stratégies reprises de la littérature / projets open-source :
 *  - normalisation de fond (type "background division", ocrmypdf/unpaper)
 *  - binarisation de Sauvola (image intégrale, cf. doxa / scikit-image)
 *  - estimation de l'inclinaison par profil de projection (Postl, utilisé
 *    par Leptonica/Tesseract), étendue ici en "champ d'inclinaison" pour
 *    corriger la perspective (photo d'écran prise de biais)
 *  - détection des filets de tableau par ouverture morphologique 1D
 *    (stratégie img2table / camelot "lattice")
 *  - segmentation de feuilles/tickets sur fond coloré (masque papier)
 * ===================================================================== */
(function (root) {
  'use strict';
  const IP = {};

  // ---------- structures : {w, h, d: Float32Array (0..255)} ----------
  IP.make = (w, h, fill = 0) => {
    const d = new Float32Array(w * h);
    if (fill) d.fill(fill);
    return { w, h, d };
  };

  IP.fromImageData = (id) => {
    const { width: w, height: h, data } = id;
    const r = IP.make(w, h), g = IP.make(w, h), b = IP.make(w, h);
    for (let i = 0, j = 0; i < w * h; i++, j += 4) {
      r.d[i] = data[j]; g.d[i] = data[j + 1]; b.d[i] = data[j + 2];
    }
    return { r, g, b, w, h };
  };

  IP.luma = (rgb) => {
    const out = IP.make(rgb.w, rgb.h);
    for (let i = 0; i < out.d.length; i++) out.d[i] = 0.299 * rgb.r.d[i] + 0.587 * rgb.g.d[i] + 0.114 * rgb.b.d[i];
    return out;
  };

  IP.toImageData = (img, ImageDataCtor) => {
    const Ctor = ImageDataCtor || root.ImageData;
    const id = new Ctor(img.w, img.h);
    for (let i = 0, j = 0; i < img.d.length; i++, j += 4) {
      const v = img.d[i] < 0 ? 0 : img.d[i] > 255 ? 255 : img.d[i];
      id.data[j] = id.data[j + 1] = id.data[j + 2] = v; id.data[j + 3] = 255;
    }
    return id;
  };

  IP.binToImageData = (bin, w, h, ImageDataCtor) => {
    const Ctor = ImageDataCtor || root.ImageData;
    const id = new Ctor(w, h);
    for (let i = 0, j = 0; i < bin.length; i++, j += 4) {
      const v = bin[i] ? 0 : 255;
      id.data[j] = id.data[j + 1] = id.data[j + 2] = v; id.data[j + 3] = 255;
    }
    return id;
  };

  // ---------- redimensionnement ----------
  IP.resize = (img, nw, nh) => {
    nw = Math.max(1, Math.round(nw)); nh = Math.max(1, Math.round(nh));
    const out = IP.make(nw, nh);
    const sx = img.w / nw, sy = img.h / nh;
    if (sx > 1.5 || sy > 1.5) { // réduction : moyenne par zone
      const ii = IP.integral(img);
      for (let y = 0; y < nh; y++) {
        const y0 = Math.floor(y * sy), y1 = Math.min(img.h, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
        for (let x = 0; x < nw; x++) {
          const x0 = Math.floor(x * sx), x1 = Math.min(img.w, Math.max(x0 + 1, Math.floor((x + 1) * sx)));
          out.d[y * nw + x] = IP.rectSum(ii, img.w, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
        }
      }
      return out;
    }
    // agrandissement : bicubique (Catmull-Rom) pour garder des contours nets
    const W = img.w, H = img.h, s = img.d;
    const cub = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const px = (x, y) => s[(y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)];
    for (let y = 0; y < nh; y++) {
      const fy = (y + 0.5) * sy - 0.5, iy = Math.floor(fy), ty = fy - iy;
      for (let x = 0; x < nw; x++) {
        const fx = (x + 0.5) * sx - 0.5, ix = Math.floor(fx), tx = fx - ix;
        const c = [];
        for (let k = -1; k <= 2; k++) c.push(cub(px(ix - 1, iy + k), px(ix, iy + k), px(ix + 1, iy + k), px(ix + 2, iy + k), tx));
        out.d[y * nw + x] = cub(c[0], c[1], c[2], c[3], ty);
      }
    }
    return out;
  };

  // ---------- image intégrale ----------
  IP.integral = (img) => {
    const W = img.w + 1, ii = new Float64Array(W * (img.h + 1));
    for (let y = 0; y < img.h; y++) {
      let row = 0;
      for (let x = 0; x < img.w; x++) {
        row += img.d[y * img.w + x];
        ii[(y + 1) * W + x + 1] = ii[y * W + x + 1] + row;
      }
    }
    return ii;
  };
  IP.integralSq = (img) => {
    const W = img.w + 1, ii = new Float64Array(W * (img.h + 1));
    for (let y = 0; y < img.h; y++) {
      let row = 0;
      for (let x = 0; x < img.w; x++) {
        const v = img.d[y * img.w + x]; row += v * v;
        ii[(y + 1) * W + x + 1] = ii[y * W + x + 1] + row;
      }
    }
    return ii;
  };
  IP.rectSum = (ii, w, x0, y0, x1, y1) => {
    const W = w + 1;
    return ii[y1 * W + x1] - ii[y0 * W + x1] - ii[y1 * W + x0] + ii[y0 * W + x0];
  };

  IP.boxBlur = (img, r) => {
    if (r < 1) return { w: img.w, h: img.h, d: img.d.slice() };
    const ii = IP.integral(img), out = IP.make(img.w, img.h);
    for (let y = 0; y < img.h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(img.h, y + r + 1);
      for (let x = 0; x < img.w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(img.w, x + r + 1);
        out.d[y * img.w + x] = IP.rectSum(ii, img.w, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
      }
    }
    return out;
  };

  // flou gaussien séparable (sigma en pixels)
  IP.gaussian = (img, sigma) => {
    if (sigma <= 0.05) return { w: img.w, h: img.h, d: img.d.slice() };
    const r = Math.ceil(sigma * 3), k = new Float32Array(2 * r + 1);
    let s = 0;
    for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
    for (let i = 0; i < k.length; i++) k[i] /= s;
    const { w, h } = img, tmp = new Float32Array(w * h), out = IP.make(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i; a += img.d[y * w + xx] * k[i + r]; }
      tmp[y * w + x] = a;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 0;
      for (let i = -r; i <= r; i++) { const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i; a += tmp[yy * w + x] * k[i + r]; }
      out.d[y * w + x] = a;
    }
    return out;
  };

  // filtre max/min 1D (van Herk / Gil-Werman) appliqué séparément
  function minmax1D(src, dst, n, stride, off, r, isMax) {
    // version simple O(n·r) suffisante pour r modéré, en fenêtre glissante par blocs
    const L = 2 * r + 1, g = new Float32Array(n + L), hh = new Float32Array(n + L);
    const pad = isMax ? -Infinity : Infinity, op = isMax ? Math.max : Math.min;
    const N = n + 2 * r; const ext = new Float32Array(N);
    for (let i = 0; i < N; i++) { const j = i - r; ext[i] = j < 0 || j >= n ? pad : src[off + j * stride]; }
    for (let i = 0; i < N; i++) g[i] = i % L === 0 ? ext[i] : op(g[i - 1], ext[i]);
    for (let i = N - 1; i >= 0; i--) hh[i] = (i % L === L - 1 || i === N - 1) ? ext[i] : op(hh[i + 1], ext[i]);
    for (let j = 0; j < n; j++) dst[off + j * stride] = op(hh[j], g[j + L - 1]);
  }
  IP.morph = (img, rx, ry, isMax) => {
    const { w, h } = img, tmp = new Float32Array(w * h), out = IP.make(w, h);
    for (let y = 0; y < h; y++) minmax1D(img.d, tmp, w, 1, y * w, rx, isMax);
    for (let x = 0; x < w; x++) minmax1D(tmp, out.d, h, w, x, ry, isMax);
    return out;
  };

  // ---------- statistiques ----------
  IP.percentile = (arr, p, step = 7) => {
    const s = [];
    for (let i = 0; i < arr.length; i += step) s.push(arr[i]);
    s.sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * s.length)))];
  };

  /* Normalisation du fond : estime le fond clair (fermeture = max puis
   * lissage) et divise. Supprime dégradés, reflets d'écran et l'essentiel
   * des franges de moiré basse fréquence. */
  IP.normalizeBackground = (img, r) => {
    const bg = IP.boxBlur(IP.morph(img, r, r, true), r);
    const out = IP.make(img.w, img.h);
    for (let i = 0; i < out.d.length; i++) out.d[i] = 255 * img.d[i] / Math.max(bg.d[i], 1);
    // étirement de contraste robuste
    const lo = IP.percentile(out.d, 0.01), hi = IP.percentile(out.d, 0.92);
    const k = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < out.d.length; i++) { const v = (out.d[i] - lo) * k; out.d[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
    return out;
  };

  /* Normalisation locale du contraste (cf. OCRopus nlbin) : chaque pixel est
   * ramené entre l'encre la plus sombre et le fond du voisinage. Les textes
   * gris clair deviennent noirs ; le plancher « floor » évite d'amplifier
   * le moiré dans les zones sans texte. */
  IP.localContrast = (img, r, floor = 40) => {
    const bg = IP.boxBlur(IP.morph(img, r, r, true), r);
    const mn = IP.boxBlur(IP.morph(img, r, r, false), r);
    const out = IP.make(img.w, img.h);
    for (let i = 0; i < out.d.length; i++) {
      const rng = Math.max(bg.d[i] - mn.d[i], floor);
      const v = 255 * (img.d[i] - (bg.d[i] - rng)) / rng;
      out.d[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    return out;
  };

  /* Binarisation de Sauvola : t = m·(1 + k·(s/R − 1)) */
  IP.sauvola = (img, r = 15, k = 0.25, R = 128) => {
    const ii = IP.integral(img), i2 = IP.integralSq(img), { w, h } = img;
    const bin = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), n = (x1 - x0) * (y1 - y0);
        const m = IP.rectSum(ii, w, x0, y0, x1, y1) / n;
        const v = IP.rectSum(i2, w, x0, y0, x1, y1) / n - m * m;
        const t = m * (1 + k * (Math.sqrt(Math.max(0, v)) / R - 1));
        bin[y * w + x] = img.d[y * w + x] < t && img.d[y * w + x] < 200 ? 1 : 0;
      }
    }
    return bin;
  };

  IP.otsu = (img) => {
    const hist = new Float64Array(256);
    for (let i = 0; i < img.d.length; i++) hist[Math.max(0, Math.min(255, img.d[i] | 0))]++;
    const tot = img.d.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break;
      sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; th = t; }
    }
    return th;
  };

  // ---------- composantes connexes (union-find, 8-connexité) ----------
  IP.components = (bin, w, h, maxComp = 200000) => {
    const lab = new Int32Array(w * h), parent = [0];
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    let next = 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!bin[i]) continue;
      const nb = [];
      if (x > 0 && lab[i - 1]) nb.push(lab[i - 1]);
      if (y > 0) {
        if (lab[i - w]) nb.push(lab[i - w]);
        if (x > 0 && lab[i - w - 1]) nb.push(lab[i - w - 1]);
        if (x < w - 1 && lab[i - w + 1]) nb.push(lab[i - w + 1]);
      }
      if (!nb.length) { if (next > maxComp) continue; parent.push(next); lab[i] = next++; }
      else {
        let m = find(nb[0]);
        for (const n of nb) { const r = find(n); if (r < m) { parent[m] = r; m = r; } else if (r !== m) parent[r] = m; }
        lab[i] = m;
      }
    }
    const boxes = new Map();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const l = lab[y * w + x]; if (!l) continue;
      const r = find(l); lab[y * w + x] = r;
      let b = boxes.get(r);
      if (!b) { b = { x0: x, y0: y, x1: x, y1: y, n: 0, id: r }; boxes.set(r, b); }
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; b.n++;
    }
    return { labels: lab, boxes: [...boxes.values()] };
  };

  /* Hauteur typique des caractères (médiane des hauteurs de composantes
   * « lettre ») → facteur d'échelle pour viser ~30 px (optimum Tesseract) */
  IP.textHeight = (img) => {
    // encre = nettement plus sombre que le fond normalisé (robuste au texte gris clair)
    const bin = new Uint8Array(img.w * img.h);
    for (let i = 0; i < bin.length; i++) bin[i] = img.d[i] < 190 ? 1 : 0;
    const { boxes } = IP.components(bin, img.w, img.h);
    const hs = boxes.filter(b => {
      const bh = b.y1 - b.y0 + 1, bw = b.x1 - b.x0 + 1;
      return bh >= 5 && bh < img.h / 8 && bw < bh * 3 && b.n > 6 && b.n < bw * bh * 0.95;
    }).map(b => b.y1 - b.y0 + 1).sort((a, b) => a - b);
    if (hs.length < 10) return null;
    return hs[Math.floor(hs.length * 0.75)];
  };

  /* ---------- champ d'inclinaison (perspective) ----------
   * Pour chaque bande horizontale on cherche l'angle qui maximise
   * l'énergie du profil de projection (méthode de Postl). On ajuste
   * ensuite pente(y) = a + b·y : des lignes de texte qui convergent vers
   * un point de fuite (photo d'écran de biais) suivent exactement ce
   * modèle. b = 0 ⇒ simple rotation. */
  IP.estimateSkewField = (bin, w, h, opts = {}) => {
    const maxA = opts.maxAngle || 7, x0 = w / 2;
    const pts = [];
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (bin[y * w + x]) pts.push(x, y);
    const nb = opts.bands || 7, res = [];
    const bandH = h / nb;
    const scoreAt = (sub, t, y0b, y1b) => {
      const H = Math.ceil(y1b - y0b + 2 * w * Math.abs(t)) + 4, hist = new Float32Array(H);
      const off = -y0b + w * Math.abs(t) + 2;
      for (let i = 0; i < sub.length; i += 2) {
        const yy = Math.round(sub[i + 1] - t * (sub[i] - x0) + off);
        if (yy >= 0 && yy < H) hist[yy]++;
      }
      let s = 0; for (let i = 1; i < H; i++) { const d = hist[i] - hist[i - 1]; s += d * d; }
      return s;
    };
    const fitBand = (y0b, y1b) => {
      const sub = [];
      for (let i = 0; i < pts.length; i += 2) if (pts[i + 1] >= y0b && pts[i + 1] < y1b) sub.push(pts[i], pts[i + 1]);
      if (sub.length < 400) return null;
      let best = -1, bt = 0; const scores = [];
      for (let a = -maxA; a <= maxA + 1e-9; a += 0.25) {
        const t = Math.tan(a * Math.PI / 180), s = scoreAt(sub, t, y0b, y1b); scores.push(s);
        if (s > best) { best = s; bt = a; }
      }
      for (let a = bt - 0.25; a <= bt + 0.25 + 1e-9; a += 0.025) {
        const s = scoreAt(sub, Math.tan(a * Math.PI / 180), y0b, y1b);
        if (s > best) { best = s; bt = a; }
      }
      scores.sort((p, q) => p - q);
      const med = scores[scores.length >> 1] || 1;
      // y du centre de bande ramené à l'abscisse x0 (≈ centre)
      return { y: (y0b + y1b) / 2, t: Math.tan(bt * Math.PI / 180), angle: bt, weight: Math.max(0, best / med - 1), n: sub.length };
    };
    for (let k = 0; k < nb; k++) {
      const r = fitBand(Math.max(0, (k - 0.25) * bandH), Math.min(h, (k + 1.25) * bandH));
      if (r && r.weight > 0.05) res.push(r);
    }
    const glob = fitBand(0, h);
    let a = glob ? glob.t : 0, b = 0;
    if (res.length >= 3 && !opts.rotationOnly) {
      // moindres carrés pondérés robustes (2 passes, rejet des aberrants)
      let use = res.slice();
      for (let pass = 0; pass < 2; pass++) {
        let sw = 0, sy = 0, st = 0, syy = 0, syt = 0;
        for (const r of use) { const ww = Math.sqrt(r.weight * r.n); sw += ww; sy += ww * r.y; st += ww * r.t; syy += ww * r.y * r.y; syt += ww * r.y * r.t; }
        const den = sw * syy - sy * sy;
        if (Math.abs(den) < 1e-9) break;
        b = (sw * syt - sy * st) / den; a = (st - b * sy) / sw;
        const resid = use.map(r => Math.abs(r.t - (a + b * r.y)));
        const tol = Math.max(0.006, 2.5 * resid.slice().sort((p, q) => p - q)[resid.length >> 1]);
        const keep = use.filter((r, i) => resid[i] <= tol);
        if (keep.length < 3 || keep.length === use.length) break;
        use = keep;
      }
      // garde-fou : le point de fuite doit rester loin hors de l'image
      const maxB = 1 / (1.2 * w);
      if (Math.abs(b) > maxB) b = Math.sign(b) * maxB;
      // si la variation de pente sur la hauteur est négligeable → rotation pure
      if (Math.abs(b * h) < 0.0035) { b = 0; a = glob ? glob.t : a; }
    }
    return { x0, a, b, bands: res, globalAngle: glob ? glob.angle : 0 };
  };

  /* redressement : ligne de texte d'ordonnée v (au centre) devient horizontale */
  IP.rectify = (img, f, scale = 1) => {
    const { w, h } = img, out = IP.make(w, h, 255);
    const x0 = f.x0 * scale, a = f.a, b = f.b / scale;
    if (Math.abs(a) < 1e-4 && Math.abs(b) < 1e-9) return { w, h, d: img.d.slice() };
    for (let v = 0; v < h; v++) {
      const s = a + b * v;
      for (let u = 0; u < w; u++) {
        const sy = v + s * (u - x0), iy = Math.floor(sy), ty = sy - iy;
        if (iy < 0 || iy >= h - 1) continue;
        out.d[v * w + u] = img.d[iy * w + u] * (1 - ty) + img.d[(iy + 1) * w + u] * ty;
      }
    }
    return out;
  };
  IP.rectifyRGB = (rgb, f, scale = 1) => ({ r: IP.rectify(rgb.r, f, scale), g: IP.rectify(rgb.g, f, scale), b: IP.rectify(rgb.b, f, scale), w: rgb.w, h: rgb.h });

  /* ---------- filets de tableau ----------
   * Ouverture morphologique 1D sur l'image binaire « encre faible » :
   * ne survivent que les segments horizontaux (resp. verticaux) longs. */
  IP.detectRules = (img, opts = {}) => {
    const { w, h } = img;
    // seuil permissif : les filets d'IHM sont souvent gris clair
    const bg = IP.boxBlur(IP.morph(img, 6, 6, true), 6);
    const ink = new Uint8Array(w * h);
    for (let i = 0; i < ink.length; i++) ink[i] = img.d[i] < bg.d[i] * (opts.ratio || 0.86) ? 1 : 0;
    const minH = opts.minH || Math.max(60, Math.round(w * 0.05));
    const minV = opts.minV || Math.max(40, Math.round(h * 0.04));
    const hRows = [], vCols = [];
    // horizontaux : par ligne, longueur max des segments (tolérance de trous de 3 px)
    const hCover = new Float32Array(h);
    for (let y = 0; y < h; y++) {
      let run = 0, gap = 0, tot = 0;
      for (let x = 0; x < w; x++) {
        if (ink[y * w + x] || (y > 0 && ink[(y - 1) * w + x] && ink[Math.min(h - 1, y + 1) * w + x])) { run += 1 + gap; gap = 0; }
        else if (run && gap < 3) gap++;
        else { if (run >= minH) tot += run; run = 0; gap = 0; }
      }
      if (run >= minH) tot += run;
      hCover[y] = tot;
    }
    const vCover = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let run = 0, gap = 0, tot = 0;
      for (let y = 0; y < h; y++) {
        if (ink[y * w + x]) { run += 1 + gap; gap = 0; }
        else if (run && gap < 3) gap++;
        else { if (run >= minV) tot += run; run = 0; gap = 0; }
      }
      if (run >= minV) tot += run;
      vCover[x] = tot;
    }
    const peaks = (cov, n, thr) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        if (cov[i] < thr) continue;
        let j = i; while (j + 1 < n && cov[j + 1] >= thr) j++;
        let bi = i; for (let k = i; k <= j; k++) if (cov[k] > cov[bi]) bi = k;
        out.push({ pos: (i + j) / 2, len: cov[bi], width: j - i + 1 });
        i = j;
      }
      return out.filter(p => p.width <= 12);
    };
    return {
      h: peaks(hCover, h, Math.max(minH, w * (opts.hFrac || 0.25))),
      v: peaks(vCover, w, Math.max(minV, h * (opts.vFrac || 0.2))),
      hCover, vCover
    };
  };

  /* ---------- suppression des filets (traits pleins ou pointillés) ----------
   * fermeture horizontale (relie les pointillés) → ouverture longue (garde
   * les structures longues) → on retire ce qui est épais (lignes de texte
   * fusionnées) → on blanchit les pixels d'encre du masque. Les positions
   * des filets servent ensuite à délimiter lignes et colonnes. */
  IP.removeRules = (img, Hs, thr = 190, tK = 0.15) => {
    const { w, h } = img;
    const ink = IP.make(w, h);
    for (let i = 0; i < ink.d.length; i++) ink.d[i] = img.d[i] < thr ? 1 : 0;
    const r = Math.max(2, Math.round(0.35 * Hs)), L = Math.max(20, Math.round(2.5 * Hs)), t = Math.max(2, Math.round(tK * Hs));
    const mk = (horiz) => {
      const close = horiz ? IP.morph(IP.morph(ink, r, 0, true), r, 0, false) : IP.morph(IP.morph(ink, 0, r, true), 0, r, false);
      const open = horiz ? IP.morph(IP.morph(close, L, 0, false), L, 0, true) : IP.morph(IP.morph(close, 0, L, false), 0, L, true);
      const tv = Math.max(2, Math.round(0.15 * Hs)); // filets verticaux : toujours fins (sinon les débuts de mots alignés passent pour un filet)
      const thick = horiz ? IP.morph(IP.morph(open, 0, t, false), 0, t, true) : IP.morph(IP.morph(open, tv, 0, false), tv, 0, true);
      const m = new Uint8Array(w * h);
      for (let i = 0; i < m.length; i++) m[i] = open.d[i] > 0.5 && thick.d[i] < 0.5 ? 1 : 0;
      return m;
    };
    const hm = mk(true), vm = mk(false);
    // positions (profils)
    const hp = new Float32Array(h), vp = new Float32Array(w);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (hm[i]) hp[y]++; if (vm[i]) vp[x]++; }
    const peaks = (p, n, thr2) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        if (p[i] < thr2) continue;
        let j = i; while (j + 1 < n && p[j + 1] >= thr2 * 0.5) j++;
        let bi = i; for (let k = i; k <= j; k++) if (p[k] > p[bi]) bi = k;
        out.push({ pos: bi, len: p[bi], width: j - i + 1 }); i = j;
      }
      return out;
    };
    const rules = { h: peaks(hp, h, Math.max(5 * Hs, w * 0.15)), v: peaks(vp, w, Math.max(4 * Hs, h * 0.12)) };
    // effacement (masque dilaté de 2 px)
    const out = { w, h, d: img.d.slice() };
    const m = IP.make(w, h); for (let i = 0; i < m.d.length; i++) m.d[i] = hm[i] | vm[i];
    const md = IP.morph(m, 1, 1, true);
    for (let i = 0; i < out.d.length; i++) if (md.d[i] > 0.5 && img.d[i] < 235) out.d[i] = 255;
    return { img: out, rules };
  };

  /* capture d'écran native ? (aplats parfaits : pixels voisins identiques ; une photo a toujours du bruit) */
  IP.isNative = (g) => {
    let eq = 0, n = 0;
    for (let y = 2; y < g.h; y += 5) for (let x = 1; x < g.w; x += 2) { n++; if (Math.abs(g.d[y * g.w + x] - g.d[y * g.w + x - 1]) < 0.5) eq++; }
    return n > 0 && eq / n > 0.8;
  };

  /* ---------- cases de formulaire : rectangles à bordure fine ----------
   * segments horizontaux fins et longs, appariés haut/bas (mêmes extrémités),
   * validés par leurs deux bords verticaux. */
  IP.findBoxes = (img, Hs, thr = 225) => {
    const { w, h, d } = img, minL = Math.round(18 * Hs), segs = [];
    for (let y = 1; y < h - 1; y++) {
      let x = 0;
      while (x < w) {
        if (d[y * w + x] >= thr) { x++; continue; }
        let x1 = x, thick = 0;
        while (x1 < w && d[y * w + x1] < thr) { if (y >= 4 && y + 4 < h && d[(y - 4) * w + x1] < thr && d[(y + 4) * w + x1] < thr) thick++; x1++; }
        if (x1 - x >= minL && thick < (x1 - x) * 0.1) {
          const m = segs.find(sg => y - sg.yb <= 2 && Math.abs(sg.x0 - x) <= 5 && Math.abs(sg.x1 - x1) <= 5);
          if (m) m.yb = y; else segs.push({ yt: y, yb: y, x0: x, x1 });
        }
        x = x1 + 1;
      }
    }
    const vEdge = (x, y0, y1) => { let n = 0; for (let y = y0; y <= y1; y++) { let dk = false; for (let k = -3; k <= 3 && !dk; k++) { const xx = x + k; if (xx >= 0 && xx < w && d[y * w + xx] < thr) dk = true; } if (dk) n++; } return n / Math.max(1, y1 - y0 + 1); };
    const boxes = [];
    for (const a of segs) {
      let best = null;
      for (const b of segs) {
        const dy = b.yt - a.yb;
        if (dy < 1.1 * Hs || dy > 16 * Hs || Math.abs(a.x0 - b.x0) > 6 || Math.abs(a.x1 - b.x1) > 6) continue;
        if (!best || b.yt < best.yt) best = b;
      }
      if (!best) continue;
      if (vEdge(a.x0, a.yb + 2, best.yt - 2) < 0.8 || vEdge(a.x1 - 1, a.yb + 2, best.yt - 2) < 0.8) continue;
      boxes.push({ x0: a.x0, x1: a.x1, y0: a.yb, y1: best.yt });
    }
    return boxes;
  };

  /* ---------- orientation : lignes de texte horizontales ou verticales ? ----------
   * L'énergie du profil de projection (somme des carrés des variations) est
   * forte dans le sens perpendiculaire aux lignes de texte. */
  IP.textAxis = (rgb) => {
    const k = Math.min(1, 900 / Math.max(rgb.w, rgb.h));
    const g = IP.resize(IP.luma(rgb), rgb.w * k, rgb.h * k);
    const n = IP.normalizeBackground(g, 10);
    const { w, h } = n, rows = new Float32Array(h), cols = new Float32Array(w);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (n.d[y * w + x] < 150) { rows[y]++; cols[x]++; }
    const en = (p) => { let s2 = 0, t = 0; for (let i = 1; i < p.length; i++) { const d = p[i] - p[i - 1]; s2 += d * d; t += p[i]; } return t ? s2 / t : 0; };
    return { rowE: en(rows), colE: en(cols) };
  };
  IP.rotate90 = (rgb, cw) => {
    const W = rgb.h, H = rgb.w, out = { r: IP.make(W, H), g: IP.make(W, H), b: IP.make(W, H), w: W, h: H };
    for (const ch of ['r', 'g', 'b']) { const s2 = rgb[ch].d, d = out[ch].d;
      for (let y = 0; y < rgb.h; y++) for (let x = 0; x < rgb.w; x++) { const nx = cw ? rgb.h - 1 - y : y, ny = cw ? x : rgb.w - 1 - x; d[ny * W + nx] = s2[y * rgb.w + x]; } }
    return out;
  };

  /* ---------- tickets / feuilles posés sur un fond coloré ----------
   * masque « papier » = clair et peu saturé ; composantes hautes. */
  IP.findPaperSheets = (rgb) => {
    const s = Math.min(1, 1000 / Math.max(rgb.w, rgb.h));
    const w = Math.round(rgb.w * s), h = Math.round(rgb.h * s);
    const R = IP.resize(rgb.r, w, h), G = IP.resize(rgb.g, w, h), B = IP.resize(rgb.b, w, h);
    const mask = new Uint8Array(w * h), V = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) V[i] = Math.max(R.d[i], G.d[i], B.d[i]);
    const vHi = IP.percentile(V, 0.97);
    let nSat = 0;
    for (let i = 0; i < w * h; i++) {
      const mx = V[i], mn = Math.min(R.d[i], G.d[i], B.d[i]), sat = mx > 0 ? (mx - mn) / mx : 0;
      if (sat > 0.2) nSat++;
      mask[i] = (sat < 0.14 && mx > vHi * 0.72) ? 1 : 0;
    }
    // fond : coloré (bois, table) ou sombre (bureau noir) ; sinon capture d'écran / scan → pas de découpe
    let nDark = 0, nPaper = 0; for (let i = 0; i < w * h; i++) { if (V[i] < vHi * 0.3) nDark++; nPaper += mask[i]; }
    if (nSat < w * h * 0.12) return []; // (un fond sombre ressemble trop au cadre d'un écran photographié)
    // 1) séparation des feuilles côte à côte : vallées du profil colonne
    const prof = new Float32Array(w);
    for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < h; y++) n += mask[y * w + x]; prof[x] = n / h; }
    const sm = new Float32Array(w); for (let x = 0; x < w; x++) { let a = 0, n = 0; for (let k = -1; k <= 1; k++) if (x + k >= 0 && x + k < w) { a += prof[x + k]; n++; } sm[x] = a / n; }
    const on = [...sm].filter(v => v > 0.15).sort((p, q) => p - q), med = on.length ? on[on.length >> 1] : 0;
    const segs = []; let st = -1;
    for (let x = 0; x <= w; x++) {
      // creux étroit et marqué entre deux tickets qui se touchent presque
      const notch = x < w && sm[x] < med * 0.62 && x > 8 && x < w - 9 && sm[x - 8] > med * 0.85 && sm[x + 8] > med * 0.85;
      const inP = x < w && sm[x] > Math.max(0.12, med * 0.55) && !notch;
      if (inP && st < 0) st = x; else if (!inP && st >= 0) { if (x - st > w * 0.03) segs.push([st, x]); st = -1; }
    }
    // tickets jointifs : un bloc bien plus large qu'un ticket est découpé aux creux d'encre/papier
    const ink = new Float32Array(w);
    for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < h; y++) if (V[y * w + x] < vHi * 0.5 && mask[y * w + x] === 0) n++; ink[x] = n / h; }
    const heightOf = (xa, xb) => { let y0 = h, y1 = 0; for (let y = 0; y < h; y++) { let n = 0; for (let x = xa; x < xb; x++) n += mask[y * w + x]; if (n > (xb - xa) * 0.5) { if (y < y0) y0 = y; y1 = y; } } return Math.max(0, y1 - y0); };
    const widths = segs.map(([a, b]) => b - a), aspects = segs.map(([a, b]) => heightOf(a, b) / Math.max(1, b - a));
    const singles = widths.filter((wd, i) => aspects[i] > 2.3);
    const refW = singles.length ? singles.sort((p, q) => p - q)[singles.length >> 1] : null;
    const split = [];
    segs.forEach(([xa, xb], i) => {
      const wd = xb - xa, hh = heightOf(xa, xb);
      // découpe seulement si un ticket isolé de la même photo donne la largeur de référence
      const n = refW ? Math.round(wd / refW) : 1;
      if (n < 2 || n > 12 || aspects[i] > 2.3 || hh < h * 0.3) { split.push([xa, xb]); return; }
      let prev = xa;
      for (let k = 1; k < n; k++) {
        const nom = xa + k * wd / n, r = Math.round(0.3 * wd / n);
        let best = Math.round(nom), bv = 1e9;
        for (let x = Math.max(prev + 5, Math.round(nom - r)); x <= Math.min(xb - 5, Math.round(nom + r)); x++) { const v = sm[x] + 0.5 * Math.abs(x - nom) / r * 0.1; if (v < bv) { bv = v; best = x; } }
        split.push([prev, best]); prev = best + 1;
      }
      split.push([prev, xb]);
    });
    segs.length = 0; segs.push(...split);
    const sheets = [];
    for (const [xa, xb] of segs) {
      // 2) dans chaque bande : plus grande composante (après fermeture) + orientation par ACP
      const sw = xb - xa, sub = { w: sw, h, d: new Float32Array(sw * h) };
      for (let y = 0; y < h; y++) for (let x = 0; x < sw; x++) sub.d[y * sw + x] = mask[y * w + x + xa];
      const cl = IP.morph(IP.morph(sub, 2, 3, true), 2, 3, false);
      const bin = new Uint8Array(sw * h); for (let i = 0; i < bin.length; i++) bin[i] = cl.d[i] > 0.5 ? 1 : 0;
      const { boxes, labels } = IP.components(bin, sw, h);
      const bb = boxes.filter(b => b.n > w * h * 0.005).sort((p, q) => q.n - p.n)[0];
      if (!bb || (bb.y1 - bb.y0) < h * 0.2) continue;
      let sx = 0, sy = 0, n = 0;
      for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) if (labels[y * sw + x] === bb.id) { sx += x; sy += y; n++; }
      const cx = sx / n, cy = sy / n; let cxx = 0, cyy = 0, cxy = 0;
      for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) if (labels[y * sw + x] === bb.id) { const dx = x - cx, dy = y - cy; cxx += dx * dx; cyy += dy * dy; cxy += dx * dy; }
      let tilt = 0.5 * Math.atan2(2 * cxy, cxx - cyy) - Math.PI / 2;
      while (tilt < -Math.PI / 2) tilt += Math.PI; while (tilt > Math.PI / 2) tilt -= Math.PI;
      if (Math.abs(tilt) > Math.PI / 4) tilt = 0;
      const c = Math.cos(-tilt), si = Math.sin(-tilt);
      // extents robustes (quantiles) pour ignorer les coins déchirés
      const us = [], vs = [];
      for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) if (labels[y * sw + x] === bb.id) { const dx = x - cx, dy = y - cy; us.push(dx * c - dy * si); vs.push(dx * si + dy * c); }
      us.sort((p, q) => p - q); vs.sort((p, q) => p - q);
      const q = (a, f) => a[Math.min(a.length - 1, Math.floor(f * a.length))];
      const fill = n / Math.max(1, (q(us, 0.998) - q(us, 0.002)) * (q(vs, 0.9995) - q(vs, 0.0005)));
      sheets.push({ fill, aspect: (q(vs, 0.9995) - q(vs, 0.0005)) / Math.max(1, q(us, 0.998) - q(us, 0.002)), cx: (cx + xa) / s, cy: cy / s, tilt, u0: q(us, 0.002) / s, u1: q(us, 0.998) / s, v0: q(vs, 0.0005) / s, v1: q(vs, 0.9995) / s, area: n / (s * s),
        bbox: { x0: (bb.x0 + xa) / s, y0: bb.y0 / s, x1: (bb.x1 + xa) / s, y1: bb.y1 / s } });
    }
    return sheets.sort((p, q) => p.cx - q.cx);
  };

  /* extrait une feuille (rectangle tourné) de l'image couleur */
  IP.extractSheet = (rgb, sh, margin = -4) => {
    const W = Math.round(sh.u1 - sh.u0 - 2 * margin), H = Math.round(sh.v1 - sh.v0 - 2 * margin);
    const c = Math.cos(sh.tilt), s = Math.sin(sh.tilt);
    const out = { r: IP.make(W, H), g: IP.make(W, H), b: IP.make(W, H), w: W, h: H };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x + sh.u0 + margin, v = y + sh.v0 + margin;
      const X = sh.cx + u * c - v * s, Y = sh.cy + u * s + v * c;
      const ix = Math.floor(X), iy = Math.floor(Y), tx = X - ix, ty = Y - iy;
      if (ix < 0 || iy < 0 || ix >= rgb.w - 1 || iy >= rgb.h - 1) { out.r.d[y * W + x] = out.g.d[y * W + x] = out.b.d[y * W + x] = 255; continue; }
      for (const ch of ['r', 'g', 'b']) {
        const d = rgb[ch].d, i = iy * rgb.w + ix;
        out[ch].d[y * W + x] = d[i] * (1 - tx) * (1 - ty) + d[i + 1] * tx * (1 - ty) + d[i + rgb.w] * (1 - tx) * ty + d[i + rgb.w + 1] * tx * ty;
      }
    }
    return out;
  };

  IP.cropRGB = (rgb, x0, y0, x1, y1) => {
    x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0));
    x1 = Math.min(rgb.w, Math.round(x1)); y1 = Math.min(rgb.h, Math.round(y1));
    const W = x1 - x0, H = y1 - y0, out = { r: IP.make(W, H), g: IP.make(W, H), b: IP.make(W, H), w: W, h: H };
    for (const ch of ['r', 'g', 'b']) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[ch].d[y * W + x] = rgb[ch].d[(y + y0) * rgb.w + x + x0];
    return out;
  };
  IP.resizeRGB = (rgb, nw, nh) => ({ r: IP.resize(rgb.r, nw, nh), g: IP.resize(rgb.g, nw, nh), b: IP.resize(rgb.b, nw, nh), w: Math.round(nw), h: Math.round(nh) });

  IP.rgbToImageData = (rgb, ImageDataCtor) => {
    const Ctor = ImageDataCtor || root.ImageData, id = new Ctor(rgb.w, rgb.h);
    for (let i = 0, j = 0; i < rgb.w * rgb.h; i++, j += 4) {
      id.data[j] = rgb.r.d[i]; id.data[j + 1] = rgb.g.d[i]; id.data[j + 2] = rgb.b.d[i]; id.data[j + 3] = 255;
    }
    return id;
  };

  /* couleur dominante de l'encre dans une boîte (pour ↑ rouge / ↓ bleu) */
  IP.inkColor = (rgb, box) => {
    let r = 0, g = 0, b = 0, n = 0;
    const x0 = Math.max(0, box.x0 | 0), x1 = Math.min(rgb.w, box.x1 | 0), y0 = Math.max(0, box.y0 | 0), y1 = Math.min(rgb.h, box.y1 | 0);
    const L = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * rgb.w + x; L.push([rgb.r.d[i] + rgb.g.d[i] + rgb.b.d[i], i]); }
    if (!L.length) return null;
    L.sort((p, q) => p[0] - q[0]);
    const k = Math.max(1, Math.floor(L.length * 0.15)); // 15 % les plus sombres = encre
    for (let j = 0; j < k; j++) { const i = L[j][1]; r += rgb.r.d[i]; g += rgb.g.d[i]; b += rgb.b.d[i]; n++; }
    return { r: r / n, g: g / n, b: b / n };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = IP;
  else root.IP = IP;
})(typeof self !== 'undefined' ? self : this);

