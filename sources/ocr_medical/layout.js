/* =====================================================================
 * layout.js — comprendre la structure de la page à partir des mots OCR
 *   mots → lignes → segments → { tableaux | blocs de texte libre }
 * Stratégies :
 *  - tableaux « ancrés » : une ligne d'en-tête contenant ≥2 dates/heures
 *    (résultats de labo, feuilles de surveillance horaires) définit les
 *    colonnes ; la colonne de libellés est à gauche ; « Borne », « Unité »
 *    sont reconnues comme colonnes de référence.
 *  - tableaux « flux » (stream, à la Camelot/Tabula) : alignement des
 *    débuts de segments sur plusieurs lignes consécutives.
 *  - filets détectés dans l'image (lattice) : bornes de lignes/colonnes.
 *  - le reste = texte libre, regroupé en paragraphes.
 * ===================================================================== */
(function (root) {
  'use strict';
  const L = {};

  const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };
  const cy = (b) => (b.y0 + b.y1) / 2;
  const cx = (b) => (b.x0 + b.x1) / 2;

  L.RE_DATE = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/;
  L.RE_TIME = /^(\d{1,2})[:hH](\d{2})$/;

  /* nettoyage léger des confusions classiques dans les jetons date/heure */
  L.fixDigits = (t) => t.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/[S]/g, '5').replace(/[B]/g, '8');
  L.asDate = (t) => { const m = L.fixDigits(t.replace(/[,;]$/, '')).match(L.RE_DATE); return m && +m[1] <= 31 && +m[2] <= 12 ? `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3].length === 2 ? '20' + m[3] : m[3]}` : null; };
  L.asTime = (t) => { const m = L.fixDigits(t.replace(/[,;]$/, '')).match(L.RE_TIME); return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null; };

  /* ---------- mots → lignes ---------- */
  L.buildLines = (words) => {
    const ws = words.filter(w => w.text && w.text.trim()).slice().sort((a, b) => cy(a) - cy(b));
    // hauteur de référence : mots fiables uniquement (le bruit produit des boîtes géantes)
    const good = ws.filter(w => w.conf >= 70 && w.text.length >= 2 && /[A-Za-z0-9]/.test(w.text));
    const Hm = median((good.length > 10 ? good : ws).map(w => w.y1 - w.y0)) || 10;
    const lines = [];
    for (const w of ws) {
      const c = cy(w), h = w.y1 - w.y0;
      let best = null, bd = 1e9;
      for (let i = lines.length - 1; i >= 0 && i >= lines.length - 12; i--) {
        const ln = lines[i], d = Math.abs(ln.cy - c);
        // pas de chevauchement horizontal avec un mot déjà présent
        if (d < Math.min(0.5 * Hm, 0.6 * Math.max(h, ln.h)) && d < bd && !ln.words.some(o => o.x0 < w.x1 - 2 && w.x0 < o.x1 - 2)) { bd = d; best = ln; }
      }
      if (best) { best.words.push(w); best.cy = median(best.words.map(cy)); best.h = median(best.words.map(o => o.y1 - o.y0)); }
      else lines.push({ words: [w], cy: c, h });
    }
    for (const ln of lines) {
      ln.words.sort((a, b) => a.x0 - b.x0);
      ln.x0 = Math.min(...ln.words.map(w => w.x0)); ln.x1 = Math.max(...ln.words.map(w => w.x1));
      ln.y0 = Math.min(...ln.words.map(w => w.y0)); ln.y1 = Math.max(...ln.words.map(w => w.y1));
      ln.text = ln.words.map(w => w.text).join(' ');
    }
    lines.sort((a, b) => a.cy - b.cy);
    return { lines, Hm };
  };

  /* ---------- ligne → segments (cellules candidates) ---------- */
  L.segments = (ln, Hm, vRules = [], gapK = 1.25) => {
    const segs = []; let cur = null;
    for (const w of ln.words) {
      const ruleBetween = cur && vRules.some(x => x > cur.x1 - 1 && x < w.x0 + 1);
      if (!cur || w.x0 - cur.x1 > gapK * Hm || ruleBetween) { cur = { words: [w], x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1 }; segs.push(cur); }
      else { cur.words.push(w); cur.x1 = Math.max(cur.x1, w.x1); cur.y0 = Math.min(cur.y0, w.y0); cur.y1 = Math.max(cur.y1, w.y1); }
    }
    for (const s of segs) s.text = s.words.map(w => w.text).join(' ');
    return segs;
  };

  /* ---------- jetons « clé de colonne » (date, heure) — lecture tolérante ---------- */
  L.dateLike = (t) => {
    const c = L.fixDigits(t.replace(/^[^\dOoIl|]+/, '').replace(/[^\dOoIl|]+$/, ''));
    let m = c.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (m) return { d: m[1].padStart(2, '0'), m: m[2].padStart(2, '0'), y: m[3].length === 2 ? '20' + m[3] : m[3] };
    m = c.match(/^(\d{1,2})[\/.\-](\d{4})$/); // jour illisible
    if (m) return { d: '??', m: m[1].padStart(2, '0'), y: m[2] };
    return null;
  };
  L.timeLike = (t) => {
    const c = L.fixDigits(t.replace(/^[^\dOoIl|]+/, '').replace(/[^\dOoIl|]+$/, ''));
    const m = c.match(/^(\d{1,2})[:hH](\d{2})$/);
    return m && +m[2] < 60 && +m[1] < 30 ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
  };
  L.columnAnchors = (ln) => {
    const out = [];
    for (const w of ln.words) {
      const d = L.dateLike(w.text), t = !d && L.timeLike(w.text);
      if (d) out.push({ kind: 'date', d, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, w });
      else if (t) out.push({ kind: 'time', t, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, w });
    }
    return out;
  };
  // date « majoritaire » pour corriger un jour/année mal lu (13/11/2072 → 13/11/2025 ?) : on garde la lecture,
  // mais une année aberrante est remplacée par l'année la plus fréquente de l'en-tête
  const fixYear = (ds) => {
    const ys = {}; ds.forEach(d => ys[d.y] = (ys[d.y] || 0) + 1);
    const best = Object.entries(ys).sort((a, b) => b[1] - a[1])[0][0];
    ds.forEach(d => { if (+d.y < 1990 || +d.y > 2099) d.y = best; if (+d.d > 31 && d.d[0] !== '?') d.d = '?' + d.d[1]; });
  };

  const RE_REFCOL = /^(bornes?|normes?|unit[ée]s?|unite|r[ée]f[ée]rences?|valeurs?|intervalle)$/i;

  /* ---------- tableaux ancrés sur un en-tête de dates / heures ---------- */
  /* indices d'en-tête de colonne : date, heure (y compris « 1452 »), statut
   * (« Final »), n° de demande (« A263299033 »). Une colonne = un groupe de
   * ces indices alignés verticalement. */
  L.headerCues = (ln) => ln.words.map(w => {
    const d = L.dateLike(w.text); if (d) return { kind: 'date', d, w };
    const t = L.timeLike(w.text); if (t) return { kind: 'time', t, w };
    const c = L.fixDigits(w.text.replace(/[^0-9A-Za-z:]/g, ''));
    const m4 = c.match(/^([01]\d|2[0-3])([0-5]\d)$/); if (m4) return { kind: 'time4', t: `${m4[1]}:${m4[2]}`, w };
    if (/^(final|partiel|valid[ée]?|provisoire|encours)$/i.test(w.text.replace(/[^A-Za-zé]/g, ''))) return { kind: 'status', w };
    if (/^[A-Z]\d{7,}$/.test(w.text.replace(/[^A-Z0-9]/g, ''))) return { kind: 'id', w };
    return null;
  }).filter(Boolean).map(c => ({ ...c, x0: c.w.x0, x1: c.w.x1, y0: c.w.y0, y1: c.w.y1 }));

  /* Série horaire régulière (feuille de surveillance) : comble les colonnes
   * dont l'en-tête est illisible, par interpolation / extrapolation. */
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const fromMin = (m) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;
  L.nextDay = (d) => { const [dd, mm, yy] = d.split('/').map(Number); const t = new Date(Date.UTC(yy, mm - 1, dd + 1)); return `${String(t.getUTCDate()).padStart(2, '0')}/${String(t.getUTCMonth() + 1).padStart(2, '0')}/${t.getUTCFullYear()}`; };
  const absMin = (c) => { if (!c.date || /\?/.test(c.date)) return toMin(c.time); const [dd, mm, yy] = c.date.split('/').map(Number); return Date.UTC(yy, mm - 1, dd) / 60000 + toMin(c.time); };
  L.completeTimeSeries = (cols, lines, li, Hm) => {
    const tc = cols.filter(c => c.time && !c.ref);
    if (tc.length < 4 || tc.length < cols.length * 0.7) return;
    const pairs = [];
    for (let i = 1; i < tc.length; i++) pairs.push({ dx: tc[i].x0 - tc[i - 1].x0, dt: absMin(tc[i]) - absMin(tc[i - 1]) });
    const unit = pairs.filter(p => p.dt > 0).map(p => p.dx / p.dt).sort((a, b) => a - b);
    if (!unit.length) return;
    const pxPerMin = unit[unit.length >> 1];
    const step = Math.min(...pairs.filter(p => p.dt > 0).map(p => p.dt));
    const dx = step * pxPerMin;
    if (!(dx > 2 * Hm) || !(step > 0)) return; // garde-fou
    // régularité : les écarts doivent être des multiples du pas
    if (!pairs.every(p => p.dt > 0 && Math.abs(p.dx - p.dt * pxPerMin) < 0.25 * dx)) return;
    const fromAbs = (m, ref) => { if (!ref.date || /\?/.test(ref.date)) return { date: ref.date || null, time: fromMin(m) }; const t = new Date(m * 60000); return { date: `${String(t.getUTCDate()).padStart(2, '0')}/${String(t.getUTCMonth() + 1).padStart(2, '0')}/${t.getUTCFullYear()}`, time: fromMin(t.getUTCHours() * 60 + t.getUTCMinutes()) }; };
    const mk = (x0, m, ref) => { const q = fromAbs(m, ref); return { key: [q.date, q.time].filter(Boolean).join(' '), date: q.date, time: q.time, x0, x1: x0 + 3 * Hm, cues: ['interp'], interpolated: true }; };
    // trous internes
    for (let i = tc.length - 1; i > 0; i--) {
      const n = Math.round((absMin(tc[i]) - absMin(tc[i - 1])) / step);
      if (n > 30) continue;
      for (let k = n - 1; k >= 1; k--) cols.splice(cols.indexOf(tc[i - 1]) + 1, 0, mk(tc[i - 1].x0 + k * dx, absMin(tc[i - 1]) + k * step, tc[i - 1]));
    }
    // extrapolation à droite tant que des mots existent sous l'en-tête
    const below = lines.slice(li + 1, li + 40).flatMap(l => l.words).filter(w => w.conf >= 50);
    const maxX = below.length ? Math.max(...below.map(w => w.x1)) : 0;
    let last = cols.filter(c => c.time && !c.ref).pop();
    const refStart = cols.find(c => c.ref) ? cols.find(c => c.ref).x0 : Infinity;
    let guard = 0;
    while (last && guard++ < 48 && last.x0 + dx + 0.6 * dx < Math.min(maxX + 0.2 * dx, refStart)) {
      const nc = mk(last.x0 + dx, absMin(last) + step, last);
      cols.splice(cols.indexOf(last) + 1, 0, nc); last = nc;
    }
    cols.sort((a, b) => a.x0 - b.x0);
  };

  L.findAnchoredTables = (lines, Hm, rules) => {
    const tables = [], used = new Set();
    for (let li = 0; li < lines.length; li++) {
      if (used.has(li)) continue;
      const a0 = L.columnAnchors(lines[li]);
      if (!a0.length) continue;
      const band = [];
      for (let k = li; k < lines.length && lines[k].cy - lines[li].cy < 4.2 * Hm; k++) if (!used.has(k)) band.push(k);
      const cues = band.flatMap(k => L.headerCues(lines[k]).map(c => ({ ...c, k })));
      cues.sort((p, q) => p.x0 - q.x0);
      const groups = [];
      for (const c of cues) {
        const g = groups.find(g => Math.abs(g.x0 - c.x0) < 2.5 * Hm);
        if (g) { g.items.push(c); g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); } else groups.push({ x0: c.x0, x1: c.x1, items: [c] });
      }
      groups.sort((p, q) => p.x0 - q.x0);
      const strong = groups.filter(g => g.items.length >= 2 && g.items.some(c => c.kind === 'date' || c.kind === 'time' || c.kind === 'time4'));
      // (a) une ligne avec ≥2 dates (ou ≥2 heures) bien espacées
      const sameLine = (kind) => a0.filter(a => a.kind === kind).filter((a, i, arr) => i === 0 || a.x0 - arr[i - 1].x1 > 2 * Hm).length >= 2;
      const okA = sameLine('date') || sameLine('time');
      const okB = strong.length >= 2;
      if (!okA && !okB) continue;
      // colonnes retenues : groupes contenant une date/heure (et pas un simple texte isolé)
      const isDT = (g) => g.items.some(c => ['date', 'time', 'time4'].includes(c.kind));
      let colGroups = groups.filter(g => (isDT(g) && (g.items.length >= 2 || g.items.some(c => c.kind !== 'time4'))) ||
        // colonne dont la date est illisible mais portant « Final » + n° de demande
        (!isDT(g) && g.items.length >= 2 && groups.filter(isDT).length >= 2));
      // feuille horaire : les colonnes sont des heures ; une date isolée (barre latérale, titre) n'est pas une colonne
      const withTime = colGroups.filter(g => g.items.some(c => c.kind === 'time' || c.kind === 'time4')).length;
      // … sauf si sa date est sur la même ligne que les dates des autres colonnes (heure simplement illisible)
      const hasT = (g) => g.items.some(c => c.kind === 'time' || c.kind === 'time4');
      const firstT = colGroups.find(hasT);
      if (withTime >= 3) colGroups = colGroups.filter(g => hasT(g) ||
        (g.x0 > firstT.x0 && g.items.some(c => c.kind === 'date' && colGroups.some(o => o !== g && o.items.some(c2 => c2.kind === 'date' && c2.k === c.k)))));
      if (colGroups.length < 2) continue;
      const dates = colGroups.flatMap(g => g.items.filter(c => c.kind === 'date').map(c => c.d));
      if (dates.length) fixYear(dates);
      const cols = colGroups.map(g => {
        const d = g.items.find(c => c.kind === 'date'), t = g.items.find(c => c.kind === 'time') || g.items.find(c => c.kind === 'time4');
        const date = d ? `${d.d.d}/${d.d.m}/${d.d.y}` : null, time = t ? t.t : null;
        return { key: [date, time].filter(Boolean).join(' '), date, time, x0: g.x0, x1: g.x1, cues: g.items.map(c => c.kind) };
      });
      // série horaire datée une seule fois (25/11/2026 au-dessus de 00:00) : la date vaut pour toutes les heures
      // séries horaires : chaque heure prend la date affichée au-dessus d'elle ou à sa gauche ;
      // au passage de minuit (heure qui recule) on passe au jour suivant
      if (cols.filter(c => c.time).length >= 3 && cols.some(c => c.date)) {
        cols.sort((a, b) => a.x0 - b.x0);
        let cur = null, prevT = null;
        for (const c of cols) {
          if (c.date && !/\?/.test(c.date)) cur = c.date;
          else if (c.time && prevT !== null && toMin(c.time) < toMin(prevT) && cur) cur = L.nextDay(cur);
          if (c.time && cur) { c.date = cur; c.key = cur + ' ' + c.time; }
          if (c.time) prevT = c.time;
        }
      }
      L.completeTimeSeries(cols, lines, li, Hm);
      const hdr = [...new Set(colGroups.flatMap(g => g.items.map(c => c.k)))].sort((p, q) => p - q);
      hdr.forEach(k => used.add(k));
      const t = L.buildAnchoredTable(lines, hdr, cols, Hm, rules);
      if (t) t.lineIdx.forEach(k => used.add(k));
      tables.push(t);
    }
    return tables.filter(t => t && t.rows.length >= 2 && t.rows.some(r => r.cells.some(c => c.text)));
  };

  L.buildAnchoredTable = (lines, hdrIdx, anc, Hm, rules) => {
    const li = hdrIdx[hdrIdx.length - 1];
    const hdrY = Math.min(...hdrIdx.map(k => lines[k].y0));
    const vR = (rules && rules.v || []).map(r => r.pos);
    // date de contexte au-dessus (feuilles horaires : 25/11/2026 au-dessus de 00:00)
    let ctxDate = null;
    if (anc.every(c => !c.date)) {
      for (let k = hdrIdx[0] - 1; k >= Math.max(0, hdrIdx[0] - 3); k--) for (const w of lines[k].words) { const d = L.dateLike(w.text); if (d && !ctxDate) ctxDate = `${d.d}/${d.m}/${d.y}`; }
    }
    // colonnes de référence (Borne, Unité) à droite, un peu sous l'en-tête
    const refCols = [];
    let lastHdrLine = li;
    for (let k = Math.max(0, hdrIdx[0] - 1); k < Math.min(lines.length, li + 10); k++) {
      if (lines[k].cy - lines[li].cy > 12 * Hm) break;
      for (const w of lines[k].words) {
        const t = w.text.replace(/[^A-Za-zéÉ]/g, '');
        if (RE_REFCOL.test(t) && w.x0 > anc[anc.length - 1].x1 && !refCols.some(r => Math.abs(r.x0 - w.x0) < 2 * Hm)) {
          refCols.push({ key: /^b|^n|^r|^v|^i/i.test(t) ? 'Borne' : 'Unité', ref: true, x0: w.x0, x1: w.x1, line: k });
          lastHdrLine = Math.max(lastHdrLine, k);
        }
      }
    }
    refCols.sort((a, b) => a.x0 - b.x0);
    const cols = anc.map(a => ({ ...a, extra: [] })).concat(refCols.map(r => ({ ...r, extra: [] })));
    for (const c of cols) if (!c.ref && !c.date && ctxDate) { c.date = ctxDate; }
    // lignes d'en-tête complémentaires (« Final », n° de demande) sous les ancres
    for (let k = li + 1; k < Math.min(lines.length, li + 4); k++) {
      if (lines[k].cy - lines[li].cy > 4 * Hm) break;
      const ws = lines[k].words.filter(w => w.x0 >= cols[0].x0 - 2 * Hm);
      const labelish = lines[k].words.some(w => w.x1 < cols[0].x0 - 2 * Hm && /[A-Za-zÀ-ÿ]{4}/.test(w.text));
      if (labelish) break;
      if (ws.length && ws.every(w => /^(final|partiel|valid|en cours|[A-Z]?\d{6,}|[A-Z]\d+)/i.test(w.text.replace(/^[^A-Za-z0-9]+/, '')) || w.conf < 50)) {
        for (const w of ws) { const c = cols.find(c => Math.abs(c.x0 - w.x0) < 3 * Hm); if (c && w.conf >= 50) c.extra.push(w.text); }
        lastHdrLine = Math.max(lastHdrLine, k);
      }
    }
    // bornes des colonnes (alignement gauche de l'en-tête, filet vertical proche)
    for (const c of cols) {
      let s0 = c.x0 - 1.2 * Hm;
      const near = vR.filter(x => x < c.x0 + 0.3 * Hm && x > c.x0 - 3 * Hm);
      if (near.length) s0 = Math.max(...near);
      c.start = s0;
    }
    for (let i = 0; i < cols.length; i++) cols[i].end = i + 1 < cols.length ? cols[i + 1].start : Infinity;
    // corps
    const body = [];
    let lastY = lines[lastHdrLine].cy;
    for (let k = lastHdrLine + 1; k < lines.length; k++) {
      const ln = lines[k];
      if (ln.cy - lastY > 6 * Hm) break;
      const a = L.columnAnchors(ln); if (a.length >= 2 && a.filter(x => x.kind === a[0].kind).length >= 2 && a.some((x, i) => i > 0 && x.x0 - a[i - 1].x1 > 2 * Hm)) break;
      body.push(k);
      if (ln.words.some(w => w.conf >= 60)) lastY = ln.cy;
    }
    // zone des libellés
    const labelStarts = [];
    for (const k of body) {
      const segs = L.segments(lines[k], Hm, vR).filter(sg => sg.x1 < cols[0].start + 0.3 * Hm && /[A-Za-zÀ-ÿ]{3}/.test(sg.text));
      if (segs.length) labelStarts.push(segs[segs.length - 1].x0);
    }
    let labelX = 0;
    if (labelStarts.length) {
      const bins = new Map();
      for (const x of labelStarts) { const bb = Math.round(x / Hm); bins.set(bb, (bins.get(bb) || 0) + 1); }
      // colonne de libellés = l'alignement le plus à droite (le plus proche des données) ayant un soutien suffisant ;
      // un menu latéral plus à gauche, présent sur toutes les lignes, ne doit pas l'emporter
      const sup = [...bins.keys()].map(k2 => ({ k2, tot: bins.get(k2) + (bins.get(k2 - 1) || 0) * 0.5 + (bins.get(k2 + 1) || 0) * 0.5 }));
      const mx = Math.max(...sup.map(o => o.tot));
      const okB = sup.filter(o => o.tot >= Math.max(3, 0.3 * mx)).sort((p2, q2) => q2.k2 - p2.k2);
      let bb = okB.length ? okB[0].k2 : sup.sort((p2, q2) => q2.tot - p2.tot)[0].k2;
      const cand = labelStarts.filter(x => Math.abs(x / Hm - bb) <= 2.5);
      labelX = Math.min(...cand) - 1.2 * Hm;
    }
    // filet vertical bordant la colonne des libellés : il fixe le début de la zone (le menu à sa gauche est exclu)
    {
      let bestR = null, bestN = 0;
      for (const x of vR) {
        if (x < cols[0].start - 35 * Hm || x > cols[0].start - 3 * Hm) continue;
        const n = body.filter(k => lines[k].words.some(w => w.x0 >= x && w.x0 < x + 3 * Hm && w.x1 < cols[0].start && /[A-Za-zÀ-ÿ.]/.test(w.text))).length;
        if (n > bestN || (n === bestN && bestR !== null && x < bestR)) { bestN = n; bestR = x; }
      }
      if (bestR !== null && bestR < labelX && bestN >= Math.max(3, body.length * 0.2)) labelX = bestR + 0.1 * Hm; // seulement pour élargir une zone tronquée
    }
    const items = body.map(k => {
      const ln = lines[k];
      const lab = ln.words.filter(w => w.x0 >= labelX && w.x1 <= cols[0].start + 0.5 * Hm);
      const vals = ln.words.filter(w => cx(w) >= cols[0].start);
      return { k, ln, lab, vals, cy: ln.cy };
    }).filter(it => it.lab.length || it.vals.length);
    const labText = (ws) => ws.map(w => w.text).join(' ').trim();
    const realLab = (ws) => /[A-Za-zÀ-ÿ]{2}/.test(labText(ws)) && ws.some(w => w.conf >= 40);
    const realVal = (ws) => ws.some(w => w.conf >= 55 && /[0-9A-Za-z]/.test(w.text));
    // segmentation en lignes logiques
    const hR = (rules && rules.h || []).map(r => r.pos).filter(y => y > hdrY);
    const bodyTop = items.length ? items[0].ln.y0 : 0, bodyBot = items.length ? items[items.length - 1].ln.y1 : 0;
    const rulesInBody = hR.filter(y => y > bodyTop - Hm && y < bodyBot + Hm);
    const useRules = rulesInBody.length >= Math.max(3, items.length * 0.25);
    const rows = [];
    if (useRules) {
      const bands = [bodyTop - 2 * Hm, ...rulesInBody, bodyBot + 2 * Hm].sort((p, q) => p - q);
      for (let i = 0; i + 1 < bands.length; i++) {
        const itsAll = items.filter(it => it.cy >= bands[i] && it.cy < bands[i + 1]);
        if (!itsAll.length) continue;
        // filets manquants : dans une bande, un nouveau libellé à un pas de ligne franc ouvre une nouvelle ligne
        const groupsB = [[itsAll[0]]];
        for (let k = 1; k < itsAll.length; k++) {
          const it = itsAll[k], prevG = groupsB[groupsB.length - 1];
          const prevLab = prevG.filter(x => realLab(x.lab)).map(x => labText(x.lab)).join(' ');
          const t2 = labText(it.lab);
          const newRow = realLab(it.lab) && it.cy - prevG[prevG.length - 1].cy >= 1.55 * Hm && /^[A-ZÀ-Ý0-9.=+#&\[]/.test(t2.replace(/^[^A-Za-zÀ-ÿ0-9.=]+(?=[A-ZÀ-Ý.])/, '')) &&
            !(prevLab.split('(').length > prevLab.split(')').length) && !/\b(de|du|en|et|sur|si|à)$/i.test(prevLab) && prevLab.length > 0;
          if (newRow) groupsB.push([it]); else prevG.push(it);
        }
        for (const its of groupsB) {
        const lab = its.flatMap(it => it.lab);
        if (!realLab(lab) && !its.some(it => realVal(it.vals))) continue;
        const labIt = its.find(it => realLab(it.lab)) || its.find(it => realVal(it.vals)) || its[0];
        rows.push({ labWords: lab, label: labText(lab), y0: Math.min(...its.map(it => it.ln.y0)), y1: Math.max(...its.map(it => it.ln.y1)), its, multi: true, mainCy: labIt.cy, labCy: realLab(labIt.lab) ? labIt.cy : null });
        }
      }
    } else {
      // pas typique des lignes porteuses d'un libellé
      const labCys = items.filter(it => realLab(it.lab)).map(it => it.cy);
      const gaps = labCys.slice(1).map((y, i) => y - labCys[i]).filter(g => g > 0.8 * Hm);
      const P = median(gaps) || 2.5 * Hm;
      for (const it of items) {
        const hasLab = realLab(it.lab), hasVal = realVal(it.vals);
        if (!hasLab && !hasVal) continue;
        const prev = rows[rows.length - 1];
        const gap = prev ? it.cy - prev.mainCy : 1e9;
        const t = labText(it.lab);
        let contin = false;
        if (prev && gap < 0.62 * P) {
          if (!hasLab) contin = true;
          else if (!prev.label) contin = true;
          else if (/^[a-zà-ÿ(]/.test(t) || (prev.label.split('(').length > prev.label.split(')').length) || /\b(de|du|en|et|sur|si)$/i.test(prev.label)) contin = true;
        }
        if (contin) {
          prev.its.push(it); if (hasLab) { prev.labWords.push(...it.lab); prev.label = labText(prev.labWords); if (!prev.labCy) prev.mainCy = it.cy; }
          prev.y1 = Math.max(prev.y1, it.ln.y1); prev.y0 = Math.min(prev.y0, it.ln.y0);
        } else rows.push({ labWords: hasLab ? it.lab.slice() : [], label: hasLab ? t : '', y0: it.ln.y0, y1: it.ln.y1, its: [it], mainCy: it.cy, labCy: hasLab ? it.cy : null });
      }
      // ligne « mono-ligne » typique ? → dans chaque cellule, on ne garde que la ligne principale
      const multi = median(rows.map(r => r.its.filter(it => realVal(it.vals) || realLab(it.lab)).length)) > 1;
      rows.forEach(r => r.multi = multi);
    }
    // colonnes de référence déduites du contenu quand l'en-tête « Borne / Unité » est illisible
    if (!cols.some(c => c.ref)) {
      const last = cols[cols.length - 1];
      const far = rows.flatMap(r => r.its.flatMap(it => it.vals)).filter(w => w.x0 > last.x0 + 10 * Hm && w.conf >= 40);
      const xs = far.map(w => w.x0).sort((a, b) => a - b);
      const cl = [];
      for (const x of xs) { const c = cl[cl.length - 1]; if (c && x - c.max < 3 * Hm) { c.max = x; c.n++; } else cl.push({ min: x, max: x, n: 1 }); }
      const RANGE = /^[<>]?\d+([.,]\d+)?$|^-$|^[<>]$/, UNIT = /^(mmol\/?l|mmhg|g\/?dl|g\/?l|%|°c|sec|s|ng\/?l|ng\/?ml|ui\/?l|µmol\/?l|pmol\/?l|mg\/?l|ml\/min.*|kpa)$/i;
      for (const c of cl) {
        const ws = far.filter(w => w.x0 >= c.min - 0.5 * Hm && w.x0 <= c.max + 0.5 * Hm);
        const rowsWith = new Set(ws.map(w => rows.findIndex(r => r.its.some(it => it.vals.includes(w))))).size;
        if (rowsWith < Math.max(3, rows.length * 0.25)) continue;
        const nUnit = ws.filter(w => UNIT.test(w.text.replace(/[^A-Za-z0-9%°/µ.]/g, ''))).length;
        const nRange = ws.filter(w => RANGE.test(w.text.replace(/,/g, '.'))).length;
        const key = nUnit > nRange ? 'Unité' : 'Borne';
        if (cols.some(k => k.key === key)) continue;
        cols.push({ key, ref: true, x0: c.min, x1: c.max, start: c.min - 0.8 * Hm, extra: ['(déduite du contenu)'] });
      }
      cols.sort((a, b) => a.start - b.start);
      for (let i = 0; i < cols.length; i++) cols[i].end = i + 1 < cols.length ? cols[i + 1].start : Infinity;
    }
    // cellules
    const outRows = rows.map(r => {
      const contentLines = r.its.filter(it => realVal(it.vals) || realLab(it.lab)).length;
      const cells = cols.map(() => []);
      const mainCy = r.labCy || r.mainCy;
      for (const it of r.its) for (const w of it.vals) {
        if (!r.multi && Math.abs(cy(w) - mainCy) > 0.75 * Hm && r.its.length > 1) {
          // mot d'une autre ligne physique : seulement s'il est fiable et que la cellule est vide
          if (w.conf < 70) continue;
        }
        const x = Math.min(w.x0 + 0.3 * Hm, cx(w));
        let ci = cols.findIndex(c => x >= c.start && x < c.end);
        if (ci < 0) ci = x < cols[0].start ? 0 : cols.length - 1;
        cells[ci].push(w);
      }
      return {
        label: r.label, labelWords: r.labWords, y0: r.y0, y1: r.y1, multi: r.multi, mainCy, single: contentLines <= 1,
        cells: cells.map((ws, ci) => {
          const col = cols[ci];
          // colonne très large (écran de labo) : seuls les mots proches de l'alignement de l'en-tête font partie de la cellule
          if (Number.isFinite(col.end) ? col.end - col.start > 22 * Hm : true) ws = ws.filter(w => w.x0 < col.x0 + 10 * Hm);
          // mots fantômes (moiré) : faible confiance à côté d'un mot fiable
          if (contentLines <= 1 && ws.some(w => w.conf >= 75)) ws = ws.filter(w => w.conf >= 40 || /^[↑↓|4J]$/.test(w.text));
          ws.sort((a, b) => (Math.abs(cy(a) - cy(b)) < 0.5 * Hm ? a.x0 - b.x0 : cy(a) - cy(b)));
          return {
            text: ws.map(w => w.text).join(' '), words: ws, conf: ws.length ? Math.min(...ws.map(w => w.conf)) : null, cy: ws.length ? median(ws.map(cy)) : null,
            box: ws.length ? { x0: Math.min(...ws.map(w => w.x0)), y0: Math.min(...ws.map(w => w.y0)), x1: Math.max(...ws.map(w => w.x1)), y1: Math.max(...ws.map(w => w.y1)) } : null,
            area: { x0: cols[ci].start, x1: Math.min(cols[ci].end, cols[ci].start + 12 * Hm), y0: r.y0 - 0.3 * Hm, y1: r.y1 + 0.3 * Hm }
          };
        }),
        labelArea: { x0: labelX, x1: cols[0].start, y0: r.y0 - 0.3 * Hm, y1: r.y1 + 0.3 * Hm }
      };
    });
    const allLines = new Set([...hdrIdx, ...body]);
    for (let k = li; k <= lastHdrLine; k++) allLines.add(k);
    const ls = [...allLines].map(k => lines[k]);
    return {
      type: 'table', mode: 'anchored', Hm,
      columns: cols.map(c => ({ key: c.key, date: c.date || null, time: c.time || null, ref: !!c.ref, extra: c.extra || [], start: c.start, end: c.end, x0: c.x0, x1: c.x1 })),
      hdrBox: { y0: Math.min(...hdrIdx.map(k => lines[k].y0)), y1: Math.max(...hdrIdx.map(k => lines[k].y1)) },
      rows: outRows, lineIdx: [...allLines], labelX, usedRules: useRules,
      box: { x0: Math.max(0, labelX), y0: Math.min(...ls.map(l => l.y0)), x1: Math.max(...ls.map(l => l.x1)), y1: Math.max(...ls.map(l => l.y1)) }
    };
  };

  /* ---------- tableaux « flux » (sans en-tête date/heure) ---------- */
  L.findStreamTables = (lines, Hm, usedLines, rules) => {
    const vR = (rules && rules.v || []).map(r => r.pos);
    const segOf = lines.map(ln => L.segments(ln, Hm, vR));
    const cand = lines.map((ln, i) => !usedLines.has(i) && segOf[i].length >= 2);
    const tables = [];
    let i = 0;
    while (i < lines.length) {
      if (!cand[i]) { i++; continue; }
      let j = i;
      while (j + 1 < lines.length && cand[j + 1] && lines[j + 1].cy - lines[j].cy < 3.5 * Hm) j++;
      // de la prose à côté d'un menu n'est pas un tableau : cellules courtes exigées
      const segLens = []; for (let k = i; k <= j; k++) segOf[k].forEach(sg => segLens.push(sg.text.length));
      const prose = segLens.filter(n => n > 45).length >= Math.max(1, (j - i + 1) * 0.3);
      if (j - i + 1 >= 3 && !prose) {
        const idx = []; for (let k = i; k <= j; k++) idx.push(k);
        const t = L.buildStreamTable(lines, idx, segOf, Hm);
        if (t) tables.push(t);
      }
      i = j + 1;
    }
    return tables;
  };

  L.buildStreamTable = (lines, idx, segOf, Hm) => {
    // colonnes : regroupement des débuts de segments (alignement gauche)
    const xs = [];
    for (const k of idx) for (const s of segOf[k]) xs.push(s.x0);
    xs.sort((a, b) => a - b);
    const clusters = [];
    for (const x of xs) {
      const c = clusters[clusters.length - 1];
      if (c && x - c.max < 1.2 * Hm) { c.n++; c.max = x; c.sum += x; } else clusters.push({ min: x, max: x, n: 1, sum: x });
    }
    const minSupport = Math.max(2, Math.ceil(idx.length * 0.3));
    const cols = clusters.filter(c => c.n >= minSupport).map(c => ({ start: c.min - 0.5 * Hm }));
    if (cols.length < 2) return null;
    for (let i = 0; i < cols.length; i++) { cols[i].end = i + 1 < cols.length ? cols[i + 1].start : Infinity; cols[i].key = 'C' + (i + 1); }
    const rows = idx.map(k => {
      const cells = cols.map(() => []);
      for (const w of lines[k].words) {
        let ci = cols.findIndex(c => w.x0 >= c.start && w.x0 < c.end); if (ci < 0) ci = 0; cells[ci].push(w);
      }
      return { label: cells[0].map(w => w.text).join(' '), y0: lines[k].y0, y1: lines[k].y1,
        cells: cells.slice(1).map(ws => ({ text: ws.map(w => w.text).join(' '), words: ws, conf: ws.length ? Math.min(...ws.map(w => w.conf)) : null })) };
    });
    const ls = idx.map(k => lines[k]);
    return { type: 'table', mode: 'stream', columns: cols.slice(1).map(c => ({ key: c.key, start: c.start, end: c.end })), rows, lineIdx: idx,
      box: { x0: Math.min(...ls.map(l => l.x0)), y0: Math.min(...ls.map(l => l.y0)), x1: Math.max(...ls.map(l => l.x1)), y1: Math.max(...ls.map(l => l.y1)) } };
  };

  /* ---------- formulaires : couples « libellé → valeur » ----------
   * Une colonne de valeurs = bords gauches alignés (±2 Hm) sur ≥3 lignes,
   * chacune précédée d'un libellé. Les couples sont retenus par ordre de
   * soutien (une même zone ne sert qu'une fois : libellé OU valeur). Une
   * valeur peut couvrir plusieurs lignes (zone de texte), au-dessus et
   * au-dessous de la ligne du libellé. */
  L.findForms = (lines, Hm, used) => {
    const segL = lines.map((ln, i) => used.has(i) ? [] : L.segments(ln, Hm, [], 2.2).map(sg => ({ ...sg, li: i })));
    const labelish = (t) => /[A-Za-zÀ-ÿ]{3}/.test(t) && t.length <= 70 && !/^[-–•]/.test(t.trim());
    const pairs = [];
    // valeur = segment suivant, prolongé des segments proches (mot perdu par l'OCR dans une phrase)
    const extend = (ss, j) => { let b = ss[j], k = j; while (k + 1 < ss.length && ss[k + 1].x0 - b.x1 < 4 * Hm) { const n2 = ss[++k]; b = { ...b, words: [...b.words, ...n2.words], x1: n2.x1, y0: Math.min(b.y0, n2.y0), y1: Math.max(b.y1, n2.y1), text: b.text + ' ' + n2.text, li: b.li, x0: b.x0 }; } return { b, k }; };
    segL.forEach(ss => { for (let i = 0; i + 1 < ss.length; i++) if (labelish(ss[i].text) && ss[i + 1].x0 - ss[i].x1 >= 1.8 * Hm) { const { b, k } = extend(ss, i + 1); pairs.push({ a: ss[i], b, bParts: ss.slice(i + 1, k + 1), terminal: k + 1 === ss.length || !(labelish(ss[k].text) && ss[k + 1].x0 - ss[k].x1 >= 1.8 * Hm) }); } });
    // regroupement par colonne de valeurs
    const groups = [];
    for (const p of pairs.sort((x, y) => x.b.x0 - y.b.x0)) {
      const g = groups.find(g => Math.abs(g.x - p.b.x0) < 2 * Hm);
      if (g) { g.items.push(p); g.x = (g.x * (g.items.length - 1) + p.b.x0) / g.items.length; } else groups.push({ x: p.b.x0, items: [p] });
    }
    // priorité aux colonnes dont les valeurs terminent la ligne (un menu latéral suivi du libellé n'est pas un couple)
    groups.forEach(g => g.score = g.items.filter(p => p.terminal).length + 0.25 * g.items.length);
    groups.sort((x, y) => y.score - x.score);
    const usedSeg = new Set(), key = (sg) => sg.li + ':' + Math.round(sg.x0);
    const forms = [];
    for (const g of groups) {
      if (g.items.length < 3) continue;
      // une colonne déjà retenue comme colonne de libellés ne peut pas être une colonne de valeurs
      if (forms.some(f => f.lx !== undefined && Math.abs(g.x - (f.lx + 3 * Hm)) < 3 * Hm)) continue;
      let ok = g.items.filter(p => !usedSeg.has(key(p.a)) && !usedSeg.has(key(p.b)) && !(p.bParts || []).some(sg => usedSeg.has(key(sg))));
      // libellés alignés (à gauche ou à droite) : un menu latéral apparié par hasard est écarté
      const med = (arr) => arr.slice().sort((x, y) => x - y)[arr.length >> 1];
      if (ok.length >= 3) {
        const lx0 = med(ok.map(p => p.a.x0)), lx1 = med(ok.map(p => p.a.x1));
        const nL = ok.filter(p => Math.abs(p.a.x0 - lx0) < 3 * Hm).length, nR = ok.filter(p => Math.abs(p.a.x1 - lx1) < 3 * Hm).length;
        ok = nL >= nR ? ok.filter(p => Math.abs(p.a.x0 - lx0) < 3 * Hm) : ok.filter(p => Math.abs(p.a.x1 - lx1) < 3 * Hm);
        g.lx = nL >= nR ? lx0 - 3 * Hm : Math.min(...ok.map(p => p.a.x0)) - Hm;
      }
      if (ok.length < 3) continue;
      ok.forEach(p => { usedSeg.add(key(p.a)); usedSeg.add(key(p.b)); (p.bParts || []).forEach(sg => usedSeg.add(key(sg))); });
      forms.push({ x: g.x, lx: g.lx, items: ok.sort((p, q) => p.a.li - q.a.li) });
    }
    // valeurs multi-lignes : segments sans libellé alignés sur la colonne de valeurs, contigus
    const lineUsed = new Set();
    for (const f of forms) {
      const owned = new Set(f.items.map(p => p.b.li));
      for (const p of f.items) {
        if (!p.b) continue;
        p.lines = [p.b];
        for (const dir of [-1, 1]) {
          let last = p.b;
          for (let k = p.b.li + dir; k >= 0 && k < lines.length; k += dir) {
            if (owned.has(k) || used.has(k)) break;
            const cand = segL[k].find(sg => Math.abs(sg.x0 - f.x) < 1.5 * Hm && !usedSeg.has(key(sg)));
            const other = segL[k].some(sg => sg.x1 < f.x - Hm && sg.x0 >= f.lx && labelish(sg.text) && usedSeg.has(key(sg)));
            if (!cand || other) break;
            const gap = dir > 0 ? cand.y0 - last.y1 : last.y0 - cand.y1;
            if (gap > 1.6 * Hm) break;
            usedSeg.add(key(cand)); owned.add(k);
            if (dir < 0) p.lines.unshift(cand); else p.lines.push(cand);
            last = cand;
          }
        }
      }
      f.items.forEach(p => { lineUsed.add(p.a.li); (p.lines || []).forEach(sg => lineUsed.add(sg.li)); });
    }
    // libellés alignés sur ceux du formulaire mais dont la valeur n'a pas été lue : ligne à relire
    for (const f of forms) {
      const lx = f.items.map(p => p.a.x0).sort((a, b) => a - b)[f.items.length >> 1];
      const ys = f.items.map(p => p.a.cy || (p.a.y0 + p.a.y1) / 2), y0f = Math.min(...ys) - 3 * Hm, y1f = Math.max(...ys) + 3 * Hm;
      segL.forEach((ss, li) => {
        if (used.has(li)) return;
        const a = ss.find(sg => Math.abs(sg.x0 - lx) < 1.5 * Hm && labelish(sg.text) && !usedSeg.has(key(sg)));
        if (!a || a.x1 > f.x - Hm || (a.y0 + a.y1) / 2 < y0f || (a.y0 + a.y1) / 2 > y1f) return;
        if (ss.some(sg => Math.abs(sg.x0 - f.x) < 2 * Hm)) return;
        usedSeg.add(key(a)); f.items.push({ a, b: null, lines: [] });
      });
      f.items.sort((p, q) => p.a.li - q.a.li);
    }
    const clean = (t) => t.replace(/^[+*±⊕\s]+/, '').replace(/^\*\s*/, '').trim();
    const regions = forms.map(f => {
      const rows = f.items.map(p => {
        if (!p.lines || !p.lines.length) return { label: clean(p.a.text), labelWords: p.a.words, y0: p.a.y0, y1: p.a.y1, single: true, mainCy: (p.a.y0 + p.a.y1) / 2,
          cells: [{ text: '', words: [], conf: null, box: null }] };
        const ws = p.lines.flatMap(sg => sg.words);
        return { label: clean(p.a.text), labelWords: p.a.words, y0: Math.min(p.a.y0, ...p.lines.map(sg => sg.y0)), y1: Math.max(p.a.y1, ...p.lines.map(sg => sg.y1)), single: p.lines.length === 1, mainCy: (p.a.y0 + p.a.y1) / 2,
          cells: [{ text: p.lines.map(sg => clean(sg.text)).join('\n'), words: ws, conf: ws.length ? Math.min(...ws.map(w => w.conf)) : null,
            box: { x0: Math.min(...p.lines.map(sg => sg.x0)), y0: Math.min(...p.lines.map(sg => sg.y0)), x1: Math.max(...p.lines.map(sg => sg.x1)), y1: Math.max(...p.lines.map(sg => sg.y1)) } }] };
      });
      const all = f.items.flatMap(p => [p.a, ...(p.lines || [])]);
      return { type: 'table', mode: 'form', Hm, columns: [{ key: 'Valeur', start: f.x - Hm, end: Infinity, x0: f.x }], rows,
        box: { x0: Math.min(...all.map(sg => sg.x0)), y0: Math.min(...all.map(sg => sg.y0)), x1: Math.max(...all.map(sg => sg.x1)), y1: Math.max(...all.map(sg => sg.y1)) },
        segKeys: [...usedSeg] };
    });
    return { regions, usedSeg, lineUsed };
  };

  /* ---------- texte libre : paragraphes ---------- */
  L.textBlocks = (lines, Hm, usedLines, usedWords) => {
    // chaque ligne libre est découpée en segments (colonnes d'interface, panneaux)
    const segs = [];
    // en prose un mot perdu par l'OCR élargit un espace : seuil plus large que pour les tableaux
    lines.forEach((l, i) => { if (!usedLines.has(i)) { const ws = usedWords ? l.words.filter(w => !usedWords.has(w)) : l.words; if (!ws.length) return; for (const sg of L.segments({ ...l, words: ws }, Hm, [], 2.6)) segs.push(sg); } });
    segs.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const blocks = [];
    for (const sg of segs) {
      // rattache au bloc dont la dernière ligne est juste au-dessus et alignée à gauche (ou chevauchante)
      let best = null, bd = 1e9;
      for (const b of blocks) {
        const last = b.segs[b.segs.length - 1];
        const dy = sg.y0 - last.y1;
        if (dy < -0.5 * Hm || dy > 1.4 * Hm) continue;
        const alignL = Math.abs(sg.x0 - b.x0) < 3 * Hm;
        const overlap = Math.min(sg.x1, b.x1) - Math.max(sg.x0, b.x0) > 0.5 * Math.min(sg.x1 - sg.x0, b.x1 - b.x0);
        if (!(alignL || overlap)) continue;
        const d = dy + Math.abs(sg.x0 - b.x0) / Hm;
        if (d < bd) { bd = d; best = b; }
      }
      if (!best) { best = { segs: [], x0: sg.x0, x1: sg.x1, y0: sg.y0, y1: sg.y1 }; blocks.push(best); }
      best.segs.push(sg); best.x0 = Math.min(best.x0, sg.x0); best.x1 = Math.max(best.x1, sg.x1); best.y1 = Math.max(best.y1, sg.y1);
    }
    return blocks.filter(b => b.segs.some(s => /[A-Za-zÀ-ÿ0-9]{2}/.test(s.text))).map(b => ({ type: 'text', text: b.segs.map(s => s.text).join('\n'), lines: b.segs.map(s => s.text),
      conf: median(b.segs.flatMap(s => s.words.map(w => w.conf))), box: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 } }));
  };

  /* ---------- point d'entrée ---------- */
  /* bruit : traits pointillés lus comme « ——— », textures de moiré lues comme
   * mots à très faible confiance */
  L.cleanWords = (words) => words.filter(w => {
    const t = w.text;
    if (/^[-—–_=~.·•:,'"`|\\/<>»«*+°]{2,}$/.test(t)) return false;
    if (w.conf < 15) return false;
    if (w.conf < 45 && !/[0-9A-Za-zÀ-ÿµ]/.test(t)) return false;
    if (w.conf < 35 && t.length <= 2 && !/^[A-Za-zÀ-ÿ0-9]+$/.test(t)) return false;
    return true;
  });

  /* ---------- formulaires à cases : chaque case détectée dans l'image = une valeur,
   * son libellé = le texte le plus proche à sa gauche, sur sa hauteur ---------- */
  L.boxForms = (lines, Hm, boxes, anchored) => {
    const inTable = (b) => anchored.some(t => b.x0 < t.box.x1 && b.x1 > t.box.x0 && b.y0 < t.box.y1 && b.y1 > t.box.y0 && (Math.min(b.y1, t.box.y1) - Math.max(b.y0, t.box.y0)) > 0.5 * (b.y1 - b.y0));
    const bx = (boxes || []).filter(b => !inTable(b));
    if (!bx.length) return { region: null, taken: new Set() };
    const inside = (w, b) => cx(w) > b.x0 && cx(w) < b.x1 && cy(w) > b.y0 - 2 && cy(w) < b.y1 + 2;
    const segs = [];
    lines.forEach((ln, li) => { const ws = ln.words.filter(w => !bx.some(b => inside(w, b))); if (ws.length) for (const sg of L.segments({ words: ws }, Hm, [], 2.2)) segs.push(sg); });
    const labelish = (t) => /[A-Za-zÀ-ÿ]{3}/.test(t) && t.length <= 80;
    const rows = [], taken = new Set(), usedLab = new Set();
    for (const b of bx.slice().sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0)) {
      let best = null, bd = 1e9;
      for (const sg of segs) {
        if (usedLab.has(sg) || !labelish(sg.text) || sg.x1 > b.x0 + Hm) continue;
        const c = (sg.y0 + sg.y1) / 2; if (c < b.y0 - 0.3 * Hm || c > b.y1 + 0.3 * Hm) continue;
        const gap = b.x0 - sg.x1; if (gap > 75 * Hm) continue;
        if (bx.some(o => o !== b && o.x0 > sg.x1 - Hm && o.x1 < b.x0 + Hm && o.y0 < c && o.y1 > c)) continue; // une autre case entre les deux
        // case d'une seule ligne : le libellé est sur la ligne ; grande case : libellé n'importe où sur sa hauteur
        if (gap < bd) { bd = gap; best = sg; }
      }
      if (!best) continue;
      usedLab.add(best);
      const ws = lines.flatMap(l => l.words).filter(w => inside(w, b));
      const byLine = []; ws.sort((p, q) => cy(p) - cy(q) || p.x0 - q.x0).forEach(w => { const l = byLine[byLine.length - 1]; if (l && Math.abs(cy(l[0]) - cy(w)) < 0.6 * Hm) l.push(w); else byLine.push([w]); });
      byLine.forEach(l => l.sort((p, q) => p.x0 - q.x0));
      best.words.forEach(w => taken.add(w)); ws.forEach(w => taken.add(w));
      rows.push({ label: best.text.replace(/^[+*!±⊕\s]+/, '').replace(/[\s*:]+$/, '').trim(), labelWords: best.words, y0: Math.min(best.y0, b.y0), y1: Math.max(best.y1, b.y1), single: b.y1 - b.y0 < 2.4 * Hm, mainCy: (b.y0 + b.y1) / 2, boxArea: b,
        cells: [{ text: byLine.map(l => l.map(w => w.text).join(' ')).join('\n'), words: ws, conf: ws.length ? Math.min(...ws.map(w => w.conf)) : null, box: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 } }] });
    }
    if (rows.length < 2) return { region: null, taken: new Set() };
    return { taken, region: { type: 'table', mode: 'form', boxed: true, Hm, columns: [{ key: 'Valeur', start: 0, end: Infinity, x0: 0 }], rows,
      box: { x0: Math.min(...rows.map(r => r.labelWords[0].x0)), y0: Math.min(...rows.map(r => r.y0)), x1: Math.max(...rows.map(r => r.boxArea.x1)), y1: Math.max(...rows.map(r => r.y1)) } } };
  };

  L.analyze = (words, rules, boxes) => {
    const built = L.buildLines(L.cleanWords(words)), Hm = built.Hm;
    const lines0 = built.lines;
    const anchored = L.findAnchoredTables(lines0, Hm, rules);
    const used = new Set(); anchored.forEach(t => t.lineIdx.forEach(k => used.add(k)));
    const bf = L.boxForms(lines0.filter((l, i) => !used.has(i)), Hm, boxes, anchored);
    // les mots pris par les cases (libellés et contenus) sortent du flux
    const lines = lines0.map(l => ({ ...l, words: l.words.filter(w => !bf.taken.has(w)) }));
    const fm = L.findForms(lines, Hm, used);
    const usedWords = new Set([...bf.taken, ...fm.regions.flatMap(r => r.rows.flatMap(rw => [...rw.labelWords, ...rw.cells[0].words]))]);
    const usedStream = new Set(used); lines0.forEach((l, i) => { if (l.words.every(w => usedWords.has(w))) usedStream.add(i); });
    const linesLeft = lines0.map(l => ({ ...l, words: l.words.filter(w => !usedWords.has(w)) }));
    const stream = L.findStreamTables(linesLeft, Hm, new Set([...usedStream, ...linesLeft.map((l, i) => l.words.length ? -1 : i)]), rules);
    stream.forEach(t => t.lineIdx.forEach(k => usedStream.add(k)));
    const texts = L.textBlocks(lines0, Hm, usedStream, usedWords);
    return { lines: lines0, Hm, regions: [...anchored, ...(bf.region ? [bf.region] : []), ...fm.regions, ...stream, ...texts].sort((a, b) => a.box.y0 - b.box.y0) };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  else root.Layout = L;
})(typeof self !== 'undefined' ? self : this);

