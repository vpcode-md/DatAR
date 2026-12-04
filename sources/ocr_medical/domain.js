/* =====================================================================
 * domain.js — connaissances métier (biologie / réanimation)
 *  - lexique des libellés + correction floue (distance de Levenshtein)
 *  - lecture des tickets d'analyseurs de gaz du sang (RAPIDPoint, ABL…)
 *  - normalisation des valeurs (virgule, O→0, flèches ↑↓, « < 0.5 »)
 *  - contrôles de cohérence : bornes physiologiques, Henderson-Hasselbalch,
 *    somme de la CO-oxymétrie, totaux des bilans entrées/sorties
 * ===================================================================== */
(function (root) {
  'use strict';
  const D = {};

  // ---------- outils texte ----------
  D.strip = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  D.lev = (a, b) => {
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = new Array(b.length + 1), cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      [prev, cur] = [cur, prev];
    }
    return prev[b.length];
  };
  // classes de caractères confondus par l'OCR (0/o, 1/l/i, 2/z, 5/s, 8/b)
  D.ckey = (s) => D.key(s).replace(/0/g, 'o').replace(/[1i]/g, 'l').replace(/2/g, 'z').replace(/5/g, 's').replace(/8/g, 'b');
  D.sim = (a, b) => { a = D.ckey(a); b = D.ckey(b); const m = Math.max(a.length, b.length); return m ? 1 - D.lev(a, b) / m : 1; };
  D.key = (s) => D.strip(s).replace(/[^a-z0-9]/g, '');

  /* corrections mémorisées par l'utilisateur (libellés et valeurs texte), appliquées aux images suivantes */
  D.USER = { labels: {}, values: {} };

  /* ---------- lexique des libellés de laboratoire / réanimation ---------- */
  D.LEXICON = [
    // gaz du sang (CyberLab et équivalents)
    'Observation gazométrie', 'Nature du prélèvement', 'Température du patient', 'pH (corrigé par la température)',
    'pO2 (corrigé par la température)', 'pCO2 (corrigé par la température)', 'pO2(A-a)(corrigé par la température)',
    'Bicarbonates (c)', 'Excès de bases (ecf) (c)', 'Contenu total en CO2 (c)', 'Hémoglobine', 'Saturation en O2',
    'Oxyhémoglobine', 'Carboxyhémoglobine', 'Methémoglobine', 'Hémoglobine réduite', 'Teneur en O2 (c)', 'Fio2', 'Ca2+',
    'Sodium sur sang artériel', 'Potassium sur sang artériel', 'Chlore sur sang artériel', 'Glucose sur sang artériel',
    'Acide lactique sur sang artériel', 'BIOCHIMIE URGENTE SANG TOTAL',
    // biochimie
    'BIOCHIMIE GENERALE', 'BIOCHIMIE COURANTE SANG', 'Sodium', 'Potassium', 'Chlore', 'Bicarbonates', 'Protéines', 'Albumine', 'Urée',
    'Créatinine', 'DFGe(CKD-EPI)Form.de Levey AS', 'Osmolarité calculée', 'Calcium', 'Phosphore', 'Magnésium',
    'Phosphatases alcalines', 'Bilirubine totale', 'Bilirubine conjuguée', 'Gamma GT', 'TGO', 'TGP', 'ASAT', 'ALAT', 'LDH', 'Lipase',
    'Créatine kinase (Sérum/Plasma)', 'Troponine I', 'Troponine T', 'C Réactive protéine (Sérum/Plasma)', 'Procalcitonine',
    'NT-PROBNP (Peptide natriurétique)', 'EXPLORATION DU MÉTABOLISME GLU', 'Glucose (Sérum/Plasma)', 'Acide urique', 'Triglycérides', 'Cholestérol total',
    // hémostase
    'HEMOSTASE', 'CONTEXTE - TRAITEMENTS', 'Traitement anticoagulant', 'BILAN D HEMOSTASE STANDARD', 'Temps de Quick (témoin)',
    'Temps de Quick (patient)', 'Taux de Prothrombine', 'INR', 'TCA (témoin)', 'TCA (patient)', 'Ratio du TCA (M/T)', 'Fibrinogène',
    'PRODUITS DÉGRADATION FIBRINE', 'D-Dimères FEU (Plasma pauvre en plaquettes)', 'COMMENTAIRES D HEMOSTASE', 'Commentaire', 'Anti-Xa',
    // hématologie
    'Leucocytes', 'Hématies', 'Hématocrite', 'VGM', 'TCMH', 'CCMH', 'Plaquettes', 'Polynucléaires neutrophiles', 'Lymphocytes', 'Monocytes',
    // ICCA : médicaments, bilans
    'E/ Hydratation IV', 'E/ Exp volémique', 'E/ Nut. Parentérale', 'E/ Nut. Entérale', 'E/ Apports eau', 'E/ Médicaments',
    'E/ Chimiothérapies', 'E/ IVSE', 'E/ Produits sanguins', 'E/ Apports EER', 'S/ Pertes LCR', 'S/ Pertes gastriques',
    'S/ Pertes Iléo-coliques', 'S/ Drains, Lames', 'S/ Pertes thoraciques', 'S/ Pertes diverses', 'S/ Diurèse', 'S/ Perte UF (EER)',
    'S/ Pertes Insensibles', 'E/ TOTAL APPORTS', 'S/ TOTAL PERTES', '= Bilan E-S (/24h)', 'Calc Prise kcal (total,bilan,%)', 'Calc Prise g (total,bilan,%)',
  ];
  D.DRUGS = ['midazolam', 'propofol', 'sufentanil', 'noradrenaline', 'adrenaline', 'dobutamine', 'ketamine', 'remifentanil', 'morphine', 'paracetamol',
    'amoxicilline', 'clavulanique', 'augmentin', 'digoxine', 'enoxaparine', 'lovenox', 'magnesium', 'sulfate', 'glucose', 'phosphate', 'disodique',
    'heparine', 'insuline', 'furosemide', 'eliquis', 'apixaban', 'sertraline', 'lorazepam', 'levothyrox', 'neurontin', 'sotalol', 'allopurinol', 'izalgi',
    'continu', 'besoin', 'bitartrate', 'isofundine', 'cefotaxime', 'piperacilline', 'tazobactam', 'vancomycine', 'gentamicine', 'amikacine'];

  D.bestLabel = (raw, minSim = 0.78) => {
    // débris d'icônes / de bordures en tête et en fin de libellé (« | FC (bpm) », « @ TOF », « ⊞ »)
    let txt = (raw || '').replace(/^(?:[|!@#®©&¢«»“”'`*~_\]\[{}]+\s*)+/, '').replace(/^[+=±][\s]*(?=\.)/, '').replace(/\s*[>»▶|®©@]+$/, '').trim();
    // case à cocher / icône en tête lue comme « O », « D », « [] », « C) » : on essaie avec et sans
    const variants = [txt];
    const m = txt.match(/^([\[\]|()OoDCcQ0□■☐_:;,.'"`~¢©-]{1,3})\s*(.+)$/);
    if (m) variants.push(m[2]);
    if (/^[OoDCcQ0(\[|]/.test(txt) && txt.length > 3) variants.push(txt.slice(1));
    let best = null, bs = 0, second = 0, bv = txt;
    for (const v of variants) for (const lab of D.LEXICON) {
      const s2 = D.sim(v, lab);
      if (s2 > bs) { if (best !== lab) second = Math.max(second, bs); bs = s2; best = lab; bv = v; } else if (lab !== best && s2 > second) second = s2;
    }
    // libellés longs tronqués / suivis de bruit : comparaison sur le préfixe
    if (bs < minSim) for (const v of variants) for (const lab of D.LEXICON) {
      const k = D.ckey(lab), t = D.ckey(v);
      if (k.length >= 6 && t.length >= k.length * 0.6 && t.length <= k.length * 1.35) { const s2 = 1 - D.lev(t.slice(0, k.length), k) / k.length; if (s2 > bs && s2 >= 0.85) { bs = s2 * 0.98; best = lab; bv = v; } }
    }
    // … ou sur le suffixe (début du libellé perdu : « du TCA (M/T) » → « Ratio du TCA (M/T) »)
    if (bs < minSim) for (const v of variants) for (const lab of D.LEXICON) {
      const k = D.ckey(lab), t = D.ckey(v);
      if (t.length >= 6 && t.length >= k.length * 0.5 && t.length < k.length) { const s2 = 1 - D.lev(k.slice(-t.length), t) / t.length; if (s2 > bs && s2 >= 0.88) { bs = s2 * 0.97; best = lab; bv = v; } }
    }
    const ok = bs >= minSim || (bs >= 0.7 && bs - second >= 0.15);
    return ok ? { label: best, score: bs, raw: txt } : { label: bv, score: bs, raw: txt };
  };

  /* ---------- unités (cellules texte des feuilles de soins) ---------- */
  D.UNITS = ['mL/h', 'mg/h', 'µg/h', 'µg/kg/min', 'mg/kg/h', 'µg/kg/h', 'UI/h', 'mmol/h', 'mmol/24', 'heures', 'mL', 'mg', 'µg', 'g', 'IV', 'SC', 'PO', 'UI', 'mmol/L', 'g/L', 'g/dL', 'mmHg', 'kPa', '%'];
  // « pg/kg/min » → « µg/kg/min », « ml/h » → « mL/h », « H9/kg/min) » → « µg/kg/min) »
  D.fixUnitToken = (tok) => {
    tok = tok.replace(/[|¦]+$/, '');
    const m = tok.match(/^(\(?)(.*?)(\)?[),.;]*)$/); if (!m) return tok;
    const core = m[2]; if (!core || /^\d+([.,]\d+)?$/.test(core) || core.length < 2) return tok;
    let best = null, bs = 0;
    for (const u of D.UNITS) {
      if (u.length < 2) continue;
      const a = core.toLowerCase().replace(/^[pµuh][1l]?[g9]?(?=\/|$)/, 'µg').replace(/^[pµu]g/, 'µg'), b = u.toLowerCase();
      const sc = 1 - D.lev(a, b) / Math.max(a.length, b.length);
      if (sc > bs) { bs = sc; best = u; }
    }
    if (best && bs >= 0.75 && core.includes('/') === best.includes('/')) return m[1] + best + m[3];
    return tok;
  };
  D.fixTextCell = (t) => {
    t = (t || '').replace(/[}\]]/g, ')').replace(/[{\[]/g, '(').replace(/(^|[\s(])[pu]g(?=\/|\b)/g, '$1µg').replace(/\s\|(?=\s|$)/g, '').replace(/\s+\)/g, ')');
    let toks = t.split(/\s+/).filter(Boolean).map(D.fixUnitToken);
    // bruit en fin de cellule : courts jetons sans chiffre ni unité connue (bord de grille, moiré)
    while (toks.length > 1) {
      const last = toks[toks.length - 1];
      if (/\d/.test(last) || D.UNITS.includes(last.replace(/[()]/g, '')) || /^\(?[A-Z]{2,}\)?$/.test(last) && last.length > 3) break;
      if (last.length <= 3 || /^[|\\\/\-—_~=+*.,;:'"`«»]+$/.test(last)) toks.pop(); else break;
    }
    let out = toks.join(' ').replace(/\s+\)/g, ')').replace(/\(\s+/g, '(');
    // débits : « 2 mh », « 2 m/h », « 2 muh », « 2 mLh » → « 2 mL/h » ; « (15 pgh) » → « (15 µg/h) »
    out = out.replace(/^[Ss][s5]?(?=\s*m[lL][\/)])/, '5').replace(/\b(m[gLl]|µg|kg)[\/)]([Ahn])\b/g, '$1/h').replace(/^B(\d)/, 'B $1').replace(/(\d)\s*(?:m[luLI1]?\/?h|ml\/h|mL\/h)\b/g, '$1 mL/h')
      .replace(/(\(\d+(?:,\d+)?)\s*[pµu][gq9a]?[\/]?[hn]?[a-z]?\)/g, '$1 µg/h)')
      .replace(/\(\s*[#*]\s*(\d)/g, '(+$1').replace(/\(\+(\d+) \d mL\)/g, '(+$1 mL)').replace(/(\d) mL\/h\s*G(\d)/g, '$1 mL/h (+$2');
    return out;
  };

  /* ---------- valeurs ---------- */
  // confusions OCR classiques dans un contexte numérique
  D.fixNumeric = (t) => t.replace(/[Oo°]/g, '0').replace(/[Il|!]/g, '1').replace(/[Ss](?=\d|$)/g, '5').replace(/[Bb](?=\d)/g, '8').replace(/[Zz]/g, '2').replace(/[—–~_]/g, '-').replace(/,/g, '.');
  D.RE_NUM = /^[<>≤≥]?[+-]?\d+(?:[.,]\d+)?$/;

  /* Analyse une cellule de résultat : « ↓ 69.6 », « ↑ 8.1 », « <0.5 », « 84 (506) »
   * La flèche est souvent lue comme 4, J, l, |, T, t, f, + … : on la repère
   * comme petit jeton isolé AVANT la valeur ; sa couleur (rouge = haut,
   * bleu = bas) est confirmée par l'image quand elle est disponible. */
  D.parseCell = (text, opts = {}) => {
    const raw = (text || '').trim();
    if (!raw) return { raw, value: null };
    const toks = raw.split(/\s+/).filter(t => !/^[;:,.'"`«»“”_~=*]+$/.test(t)).map(t => /^[—–~]$/.test(t) ? '-' : t);
    while (toks.length > 1 && /^[|!\]\[{}]+$/.test(toks[toks.length - 1])) toks.pop();
    const NUM = /^([<>≤≥]?)([+-]?\d+(?:\.\d+)?)(?:\((\d+(?:\.\d+)?)\)?)?%?$/;
    const norm = toks.map(t => D.fixNumeric(t.replace(/[|!\]\[]$/, '')));
    // nombre principal : le premier qui n'est pas un chiffre isolé suivi d'un autre nombre (flèche lue « 1 » ou « 4 »)
    let ni = -1;
    for (let i = 0; i < norm.length; i++) {
      if (!NUM.test(norm[i])) continue;
      const single = /^\d$/.test(norm[i]) && toks[i].length === 1;
      const nextNum = i + 1 < norm.length && NUM.test(norm[i + 1]);
      if (single && nextNum) continue;
      ni = i; break;
    }
    // signe séparé : « - 2.7 », « < 0.5 »
    if (ni > 0 && /^[<>≤≥-]$/.test(toks[ni - 1]) && !/^[<>≤≥-]/.test(norm[ni])) { norm[ni] = toks[ni - 1] + norm[ni]; }
    if (ni < 0) return { raw, value: raw, flag: null, glyph: null, isNum: false };
    const m = norm[ni].match(NUM);
    // flèches : petits jetons avant la valeur
    const pre = toks.slice(0, ni).filter(t => t.length <= 2 && !/^[<>≤≥-]$/.test(t));
    const junkBefore = toks.slice(0, ni).filter(t => t.length > 2).length;
    let flag = null;
    const UP = /[↑⬆TtfF+†ÎÏ1]/, DOWN = /[↓⬇4JjlI|!\]\[{}i]/;
    if (pre.some(t => /↑/.test(t))) flag = 'H';
    else if (pre.some(t => /↓/.test(t))) flag = 'L';
    else if (pre.some(t => UP.test(t))) flag = pre.some(t => DOWN.test(t) && !UP.test(t)) ? '?' : 'H';
    else if (pre.some(t => DOWN.test(t))) flag = 'L';
    else if (pre.length) flag = '?';
    // cumul ICCA « 84 (506) »
    let cumul = m[3] ? parseFloat(m[3]) : null;
    if (cumul === null && ni + 1 < toks.length) { const c = D.fixNumeric(toks[ni + 1]).match(/^\((\d+(?:\.\d+)?)\)?$/); if (c) cumul = parseFloat(c[1]); }
    const trailing = toks.slice(ni + 1).filter(t => !/^\(?\d/.test(t)).length;
    return { raw, value: m[1] + m[2], num: parseFloat(m[2]), cmp: m[1] || null, cumul, flag, glyph: pre.join('') || null, isNum: true, junk: junkBefore + trailing };
  };
  // cellule « purement numérique » (avec flèche éventuelle), pour typer une colonne
  D.isPureNumeric = (t) => /^(\S{1,2}\s)?\s?[<>≤≥]?\s?[+-]?\d+(?:[.,]\d+)?%?(\s?\(\d+\))?$/.test((t || '').trim());

  /* bornes de référence « 7.35 - 7.45 », « > 70 », « < 2 », « 0 - 5 » */
  D.parseRange = (t) => {
    if (!t) return null;
    const s = D.fixNumeric(t.replace(/\s+/g, ''));
    let m = s.match(/^(-?\d+(?:\.\d+)?)-(?:\+)?(-?\d+(?:\.\d+)?)$/);
    if (!m) { const two = D.fixNumeric(t).trim().match(/^(-?\d+(?:\.\d+)?)\s*[-=~—–]?\s+\+?(-?\d+(?:\.\d+)?)$/); if (two) m = two; }
    if (m) return { lo: parseFloat(m[1]), hi: parseFloat(m[2]) };
    m = s.match(/^([<>])=?(\d+(?:\.\d+)?)$/);
    if (m) return m[1] === '<' ? { lo: -Infinity, hi: parseFloat(m[2]) } : { lo: parseFloat(m[2]), hi: Infinity };
    return null;
  };

  /* ---------- plages physiologiquement plausibles ---------- */
  D.PLAUSIBLE = {
    'pH': [6.6, 7.9], 'pCO2': [10, 150], 'pO2': [15, 700], 'HCO3-act': [3, 60], 'BE(ecf)': [-35, 35], 'ctCO2': [3, 60],
    'tHb': [3, 25], 'sO2': [20, 100], 'FO2Hb': [20, 100], 'FCOHb': [0, 40], 'FMetHb': [0, 40], 'FHHb': [0, 80], 'ctO2(a)': [1, 15],
    'pH(T)': [6.6, 7.9], 'pCO2(T)': [10, 150], 'pO2(T)': [15, 700], 'Na+': [100, 180], 'K+': [1.5, 9], 'Ca++': [0.4, 2.5], 'Cl-': [60, 140],
    'Glu': [0.5, 60], 'Lac': [0.1, 30], 'Température': [25, 43], 'FIO2': [21, 100],
  };

  D.LAB_PLAUSIBLE = {
    'Température du patient': [30, 43], 'pH (corrigé par la température)': [6.7, 7.9], 'pO2 (corrigé par la température)': [15, 700],
    'pCO2 (corrigé par la température)': [8, 150], 'Bicarbonates (c)': [3, 60], 'Excès de bases (ecf) (c)': [-35, 35], 'Contenu total en CO2 (c)': [3, 60],
    'Hémoglobine': [3, 25], 'Saturation en O2': [20, 100], 'Oxyhémoglobine': [20, 100], 'Carboxyhémoglobine': [0, 40], 'Methémoglobine': [0, 40],
    'Hémoglobine réduite': [0, 80], 'Teneur en O2 (c)': [1, 15], 'Fio2': [21, 100], 'Ca2+': [0.4, 2.5], 'Sodium sur sang artériel': [100, 180],
    'Potassium sur sang artériel': [1.5, 9], 'Chlore sur sang artériel': [60, 140], 'Glucose sur sang artériel': [0.5, 60], 'Acide lactique sur sang artériel': [0.1, 30],
    'Sodium': [100, 180], 'Potassium': [1.5, 9], 'Chlore': [60, 140], 'Bicarbonates': [3, 60], 'Protéines': [20, 120], 'Albumine': [5, 70], 'Urée': [0.5, 80],
    'Créatinine': [10, 2000], 'Calcium': [1, 4.5], 'Phosphore': [0.1, 5], 'Magnésium': [0.2, 3], 'Taux de Prothrombine': [5, 150], 'Fibrinogène': [0.2, 15],
    'Temps de Quick (témoin)': [8, 20], 'Temps de Quick (patient)': [8, 150], 'TCA (témoin)': [15, 45], 'TCA (patient)': [15, 200], 'Ratio du TCA (M/T)': [0.5, 8],
  };
  /* bornes de référence usuelles (celles affichées par le laboratoire sur les écrans fournis) :
   * utilisées seulement quand la colonne « Borne » de l'image n'a pas pu être lue */
  D.REF_RANGES = {
    'pH (corrigé par la température)': [7.35, 7.45], 'pO2 (corrigé par la température)': [70, Infinity], 'pCO2 (corrigé par la température)': [35, 48],
    'Bicarbonates (c)': [22, 29], 'Excès de bases (ecf) (c)': [-2.5, 2.5], 'Contenu total en CO2 (c)': [23.3, 29.7], 'Hémoglobine': [13, 17.5],
    'Saturation en O2': [94, 98], 'Oxyhémoglobine': [90, 95], 'Carboxyhémoglobine': [-Infinity, 2], 'Methémoglobine': [-Infinity, 1.5], 'Hémoglobine réduite': [0, 5],
    'Teneur en O2 (c)': [8.4, 9.9], 'Ca2+': [1.15, 1.35], 'Sodium sur sang artériel': [136, 145], 'Potassium sur sang artériel': [3.4, 4.5], 'Chlore sur sang artériel': [98, 107],
    'Glucose sur sang artériel': [3.9, 5.9], 'Sodium': [136, 145], 'Potassium': [3.4, 4.5], 'Chlore': [98, 107], 'Bicarbonates': [20, 31], 'Protéines': [64, 83], 'Albumine': [41, 54],
    'Urée': [3.2, 8.2], 'Créatinine': [55, 118], 'Calcium': [2.2, 2.55], 'Phosphore': [0.81, 1.45], 'Magnésium': [0.66, 1.07], 'Phosphatases alcalines': [46, 116],
    'Bilirubine totale': [3, 19], 'Gamma GT': [0, 73], 'TGO': [13, 40], 'TGP': [-Infinity, 40], 'Créatine kinase (Sérum/Plasma)': [46, 171], 'C Réactive protéine (Sérum/Plasma)': [0, 5],
    'NT-PROBNP (Peptide natriurétique)': [0, 300], 'Taux de Prothrombine': [70, 100], 'Ratio du TCA (M/T)': [0.8, 1.2], 'Fibrinogène': [2, 4],
  };
  D.plausible = (label, v) => { const r = D.LAB_PLAUSIBLE[label]; return !r || v === null || isNaN(v) || (v >= r[0] && v <= r[1]); };

  /* affectation unique des libellés d'un tableau : un libellé du lexique ne
   * peut servir qu'à une ligne (évite pO2 / pCO2 confondus) */
  D.assignLabels = (rows) => {
    const cands = [];
    rows.forEach((r, i) => {
      const raw = r.label || '';
      const scores = D.LEXICON.map(lab => ({ lab, s: Math.max(D.bestLabel(raw).label === lab ? D.bestLabel(raw).score : 0, D.sim(raw, lab)) }));
      scores.sort((a, b) => b.s - a.s);
      scores.slice(0, 4).forEach(c => cands.push({ i, lab: c.lab, s: c.s }));
    });
    cands.sort((a, b) => b.s - a.s);
    const usedRow = new Set(), usedLab = new Set(), out = {};
    for (const c of cands) {
      if (usedRow.has(c.i) || usedLab.has(c.lab) || c.s < 0.7) continue;
      usedRow.add(c.i); usedLab.add(c.lab); out[c.i] = c;
    }
    return out;
  };

  /* ---------- tickets de gaz du sang (RAPIDPoint 500 et similaires) ---------- */
  // alias tolérants aux erreurs d'OCR (indices, subscripts, « O » / « 0 »)
  D.BG_PARAMS = [
    ['pH', ['ph']], ['pCO2', ['pco2', 'pco', 'pcoz', 'pc02']], ['pO2', ['po2', 'poz', 'p02']],
    ['HCO3-act', ['hco3act', 'hcoact', 'hco3-act', 'hco3', 'hcozact']], ['BE(ecf)', ['beecf', 'be(ecf)', 'beef', 'be']],
    ['ctCO2', ['ctco2', 'ctco', 'ctcoz']], ['tHb', ['thb']], ['sO2', ['so2', 'soz', 's02']], ['FO2Hb', ['fo2hb', 'fohb', 'fozhb']],
    ['FCOHb', ['fcohb']], ['FMetHb', ['fmethb']], ['FHHb', ['fhhb']], ['ctO2(a)', ['cto2a', 'ctoa', 'ctozа', 'cto2(a)', 'ctoza']],
    ['Na+', ['na', 'na+']], ['K+', ['k', 'k+']], ['Ca++', ['ca', 'ca++']], ['Cl-', ['cl', 'cl-', 'ci']],
    ['Glu', ['glu']], ['Lac', ['lac']], ['Température', ['temperature', 'temp']], ['FIO2', ['fio2', 'fi02', 'fio', 'fioz']],
    ['tHb', ['thb']],
  ];
  const BG_UNITS = /^(mmhg|mmol\/?l|g\/?dl|%|°c|c|kpa|mg\/?dl)$/i;

  D.isBloodGasTicket = (text) => /rapid\s*point|acide\s*\/?\s*base|co-?oxim|oxygenation|gazom|electrolyt|abl\s?\d{3}/i.test(D.strip(text));

  D.parseBloodGasTicket = (lines) => {
    const out = { kind: 'ticket-gaz', fields: {}, params: {}, label: '', warnings: [] };
    let section = '';
    const pending = [];
    const txt = lines.map(l => l.text);
    // étiquette manuscrite : ce qui précède le nom de l'appareil
    const devIdx = txt.findIndex(t => /rapid|point|abl|gem/i.test(t));
    if (devIdx > 0) out.label = txt.slice(0, devIdx).join(' ').replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const t of txt) {
      const ts = D.strip(t);
      // en-têtes de section
      if (/corrig/.test(ts)) { const m = t.match(/(\d{2}[.,]\d)\s*°?/); if (m) out.fields['Temp. correction'] = m[1].replace(',', '.'); pending.push({ hdr: true, text: t }); continue; }
      if (/^\s*(acide|co-?\s*oxi|oxyg|electro|[ée]lectro|m[ée]tabo)/i.test(t)) { pending.push({ hdr: true, text: t }); continue; }
      // champs d'identification
      let m;
      // date (séparateurs « . », « / », espaces, lus de façon variable) et heure en fin de ligne
      if ((m = D.fixNumeric(t).match(/(\d{1,2})\s*[.\/\s]\s*(\d{1,2})\s*[.\/\s]\s*(\d{4}|\d{3}\S)/))) {
        const yr = /^\d{4}$/.test(m[3]) ? m[3] : '20' + m[3].slice(2, 3) + '?';
        const date = `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${yr}`;
        if (/naiss/i.test(ts)) out.fields['Date naissance'] = date;
        else {
          if (!out.fields.Date) out.fields.Date = date;
          const h = t.slice(m.index + m[0].length).match(/(\d{1,2})\s*[:.;]\s*(\d{2})/);
          if (h && !out.fields.Heure) out.fields.Heure = `${h[1].padStart(2, '0')}:${h[2]}`;
        }
        continue;
      }
      if (!out.fields.Heure && (m = t.match(/^\s*(\d{1,2})\s*:\s*(\d{2})\s*$/))) { out.fields.Heure = `${m[1].padStart(2, '0')}:${m[2]}`; continue; }
      if ((m = t.match(/^\s*ID\s*patient\s*:?\s*(\S+)/i))) { out.fields['ID patient'] = D.fixNumeric(m[1]); continue; }
      if ((m = t.match(/^\s*ID\s*analy\w*\s*:?\s*(\S+)/i))) { out.fields['ID analyseur'] = m[1]; continue; }
      if ((m = t.match(/^\s*Nom\s+(.+)$/i))) { out.fields.Nom = m[1].trim(); continue; }
      if ((m = t.match(/^\s*Pr[ée]nom\s+(.+)$/i))) { out.fields['Prénom'] = m[1].trim(); continue; }
      if ((m = t.match(/^\s*Op[ée]rateur\s+(.+)$/i))) { out.fields['Opérateur'] = m[1].trim(); continue; }
      if ((m = t.match(/^\s*Sexe\s+(.+)$/i))) { out.fields.Sexe = m[1].trim(); continue; }
      if (/^\s*echantillon/i.test(ts)) { out.fields['Échantillon'] = t.trim(); continue; }
      // paramètre  valeur  [unité] : collecte, l'affectation se fait par section (gabarit)
      const toks = t.trim().split(/\s+/);
      const numIdx = toks.findIndex((x, i) => D.RE_NUM.test(D.fixNumeric(x).replace(/[^\d.,<>+-]/g, '')) && /\d/.test(x) && (i > 0 || toks.length === 1 || /^\d/.test(x)));
      const hdrLike = numIdx < 0 && /[A-Za-z]{2}/.test(t) && t.replace(/[^A-Z]/g, '').length >= 2;
      if (hdrLike) { pending.push({ hdr: true, text: t }); continue; }
      if (numIdx < 0) continue;
      let lab = toks.slice(0, numIdx).join('');
      let val = D.fixNumeric(toks[numIdx]).replace(/[^\d.<>+-]/g, '');
      if (/[-—–~]$/.test(lab) || (numIdx > 0 && /^[-—–~]$/.test(toks[numIdx - 1]))) { val = '-' + val.replace(/^-/, ''); lab = lab.replace(/[-—–~]+$/, ''); }
      pending.push({ lab, val, unit: toks.slice(numIdx + 1).join(''), raw: t.trim(), lowBox: false });
    }
    D.assignTicketParams(out, pending);
    // heure de prélèvement : si la ligne date/heure a été coupée, première heure isolée de l'en-tête
    if (!out.fields.Heure) for (const t of txt.slice(0, 14)) { const m = t.match(/\b([01]?\d|2[0-3])\s*:\s*([0-5]\d)\b/); if (m) { out.fields.Heure = `${m[1].padStart(2, '0')}:${m[2]}`; break; } }
    // « 16907 » : deux-points lu comme un chiffre, sur la ligne qui suit « ECHANTILLON » (ligne date + heure)
    if (!out.fields.Heure) {
      const ei = txt.findIndex(t => /chant|arter/i.test(t));
      for (const t of txt.slice(Math.max(0, ei), Math.max(0, ei) + 3)) {
        const toks = t.trim().split(/\s+/), last = (toks[toks.length - 1] || '').replace(/[^0-9]/g, '');
        if (/^\d{4,5}$/.test(last) && toks.length >= 2) { const hh = +last.slice(0, 2), mm = +last.slice(-2); if (hh < 24 && mm < 60) { out.fields.Heure = `${last.slice(0, 2)}:${last.slice(-2)}`; out.fields['Heure (reconstituée)'] = 'oui'; break; } }
      }
    }
    D.checkBloodGas(out);
    return out;
  };

  /* gabarit RAPIDPoint 500 (et analyseurs similaires) : sections, ordre, décimales */
  D.TICKET_TEMPLATE = [
    { id: 'AB', kw: ['acidebase', 'acide'], params: [['pH', 3], ['pCO2', 1], ['pO2', 1], ['HCO3-act', 1], ['BE(ecf)', 1], ['ctCO2', 1]] },
    { id: 'COOX', kw: ['cooximetrie', 'oximetrie'], params: [['tHb', 1], ['sO2', 1], ['FO2Hb', 1], ['FCOHb', 1], ['FMetHb', 1], ['FHHb', 1]] },
    { id: 'OXY', kw: ['oxygenation'], params: [['ctO2(a)', 1]] },
    { id: 'CORR', kw: ['corrige'], params: [['pH(T)', 3], ['pCO2(T)', 1], ['pO2(T)', 1]] },
    { id: 'ELEC', kw: ['electrolytes'], params: [['Na+', 1], ['K+', 2], ['Ca++', 2], ['Cl-', 0]] },
    { id: 'MET', kw: ['metabolites'], params: [['Glu', 1], ['Lac', 2]] },
    { id: 'FOOT', kw: ['sexe'], params: [['Température', 1], ['FIO2', 1]] },
  ];
  const DEC = {}; D.TICKET_TEMPLATE.forEach(sec => sec.params.forEach(([k, d]) => DEC[k] = d));
  // rétablit la virgule perdue selon le format connu du paramètre (« 979 » → « 97.9 »)
  D.repairDecimal = (name, v) => {
    const d = DEC[name]; if (d === undefined || !v) return v;
    const neg = v.startsWith('-'), x = v.replace(/^-/, '');
    if (d > 0 && /^\d+$/.test(x) && x.length > d) return (neg ? '-' : '') + x.slice(0, -d) + '.' + x.slice(-d);
    if (d === 0 && /^\d+\.\d$/.test(x) && D.PLAUSIBLE[name] && parseFloat(x) < D.PLAUSIBLE[name][0]) return (neg ? '-' : '') + x.replace('.', '');
    return v;
  };
  D.labelScore = (lab, name) => {
    const k = D.key(lab); let best = 0;
    for (const [nm, aliases] of D.BG_PARAMS) if (nm === name || nm === name.replace('(T)', '')) for (const a of aliases) best = Math.max(best, 1 - D.lev(k, a) / Math.max(k.length, a.length, 1));
    if (/\(t\)|t\)$/i.test(lab) !== /\(T\)/.test(name) && /\(t/i.test(lab)) best *= 0.8;
    return best;
  };
  D.assignTicketParams = (out, items) => {
    // 1) découpage en sections (en-têtes reconnus, sinon avancée séquentielle)
    const T = D.TICKET_TEMPLATE; let si = -1; const bySec = T.map(() => []);
    // on ignore tout ce qui précède la 1re section (ACIDE/BASE) ou le 1er « pH » : bloc d'identification
    {
      const k0 = (t) => D.key(t);
      let start = items.findIndex(it => it.hdr && /acid|base/.test(k0(it.text)));
      const ph = items.findIndex(it => !it.hdr && /^p?h$|^ph/.test(k0(it.lab || '')) && /^7[.,]?\d/.test(it.val || ''));
      if (start < 0 || (ph >= 0 && ph < start)) start = ph >= 0 ? ph : start;
      if (start > 0) items = items.slice(start);
      items = items.filter(it => it.hdr || !/rapid|point|patient|analy|id$/i.test(D.key(it.lab || '')) && !/^\d{7,}$/.test((it.val || '').replace('.', '')));
    }
    const secOf = (txt) => { const k = D.key(txt); let best = -1, bs = 0; T.forEach((sec, i) => sec.kw.forEach(kw => { const s2 = 1 - D.lev(k.slice(0, kw.length), kw) / kw.length; if (s2 > bs) { bs = s2; best = i; } })); return bs >= 0.6 ? best : -1; };
    for (const it of items) {
      if (it.hdr) {
        const f = secOf(it.text);
        if (f > si) si = f; else if (f < 0 && si >= 0 && bySec[si].length) si = Math.min(si + 1, T.length - 2);
        else if (f < 0 && si < 0) si = 0;
        continue;
      }
      // lignes de pied (Température, FIO2) reconnues par libellé
      const lk = D.key(it.lab);
      if (/temp/.test(lk)) { bySec[T.length - 1].push({ ...it, force: 'Température' }); continue; }
      if ((/^f.?[i1l].?[o0]/.test(lk) || /^f[o0]2?$/.test(lk) || /^f[i1l]?[o0][z2]?$/.test(lk)) && lk.length <= 5) { bySec[T.length - 1].push({ ...it, force: 'FIO2' }); continue; }
      if (si < 0) si = 0;
      bySec[Math.min(si, T.length - 2)].push(it);
    }
    // 2) dans chaque section : libellé si sûr, sinon position
    T.forEach((sec, i) => {
      const its = bySec[i]; if (!its.length) return;
      const names = sec.params.map(p => p[0]);
      const assigned = new Map();
      for (const it of its) {
        if (it.force) { assigned.set(it, it.force); continue; }
        let bn = null, bs = 0; for (const n of names) { const sc = D.labelScore(it.lab, n); if (sc > bs) { bs = sc; bn = n; } }
        if (bs >= 0.67 && ![...assigned.values()].includes(bn)) assigned.set(it, bn);
      }
      // position : les lignes non affectées prennent les paramètres libres dans l'ordre, en respectant l'ordre relatif
      const free = its.filter(it => !assigned.has(it));
      if (free.length) {
        for (const it of free) {
          const idx = its.indexOf(it);
          const before = its.slice(0, idx).filter(x => assigned.has(x)).map(x => names.indexOf(assigned.get(x))).filter(x => x >= 0);
          const after = its.slice(idx + 1).filter(x => assigned.has(x)).map(x => names.indexOf(assigned.get(x))).filter(x => x >= 0);
          const lo = before.length ? Math.max(...before) + 1 : 0, hi = after.length ? Math.min(...after) - 1 : names.length - 1;
          const used = new Set(assigned.values());
          const cands = names.slice(lo, hi + 1).filter(n => !used.has(n));
          // nombre de lignes libres entre ces bornes : affectation dans l'ordre
          if (cands.length) assigned.set(it, cands[0]);
        }
      }
      for (const it of its) {
        const name = assigned.get(it); if (!name || out.params[name]) continue;
        // seul l'excès de base peut être négatif (le « ⁻ » de « Cl⁻ » est souvent lu comme un signe)
        let v = D.repairDecimal(name, name === 'BE(ecf)' ? it.val : String(it.val).replace(/^-/, ''));
        // hors plage plausible : virgule déplacée (« 355.0 » °C → « 35.5 »), en gardant le nombre de décimales du paramètre
        const pr = D.PLAUSIBLE[name], fv = parseFloat(v);
        if (pr && !isNaN(fv) && (fv < pr[0] || fv > pr[1])) {
          const digits = v.replace(/[^0-9]/g, ''), dec = DEC[name] ?? 1;
          for (let cut = 1; cut < digits.length; cut++) { const c2 = parseFloat(digits.slice(0, cut) + '.' + digits.slice(cut)); if (c2 >= pr[0] && c2 <= pr[1]) { v = (v.startsWith('-') ? '-' : '') + c2.toFixed(dec); break; } }
        }
        out.params[name] = { value: v, unit: it.unit, raw: it.raw, section: sec.id, byPosition: D.labelScore(it.lab, name) < 0.67 && !it.force };
      }
    });
  };

  /* relations physiques entre paramètres d'un gaz du sang : servent à signaler les lectures
   * suspectes ET à départager deux lectures différentes d'un même ticket */
  D.BG_RELATIONS = [
    { name: 'Henderson-Hasselbalch', keys: ['pH', 'pCO2', 'HCO3-act'], err: (v) => Math.abs(0.0307 * v.pCO2 * Math.pow(10, v.pH - 6.1) - v['HCO3-act']) / v['HCO3-act'], tol: 0.08 },
    { name: 'ctCO2 = HCO3 + 0,0307·pCO2', keys: ['ctCO2', 'HCO3-act', 'pCO2'], err: (v) => Math.abs(v['HCO3-act'] + 0.0307 * v.pCO2 - v.ctCO2), tol: 0.35 },
    { name: 'somme CO-oxymétrie = 100 %', keys: ['FO2Hb', 'FCOHb', 'FMetHb', 'FHHb'], err: (v) => Math.abs(v.FO2Hb + v.FCOHb + v.FMetHb + v.FHHb - 100), tol: 0.6 },
    { name: 'sO2 = FO2Hb/(FO2Hb+FHHb)', keys: ['sO2', 'FO2Hb', 'FHHb'], err: (v) => Math.abs(100 * v.FO2Hb / (v.FO2Hb + v.FHHb) - v.sO2), tol: 0.6 },
    { name: 'ctO2 = f(tHb, FO2Hb, pO2)', keys: ['ctO2(a)', 'tHb', 'FO2Hb', 'pO2'], err: (v) => Math.abs(v.tHb * 0.6206 * v.FO2Hb / 100 + 0.00138 * v.pO2 - v['ctO2(a)']), tol: 0.35 },
    { name: 'pH(T) proche de pH', keys: ['pH', 'pH(T)'], err: (v) => Math.abs(v.pH - v['pH(T)']), tol: 0.06 },
    { name: 'pCO2(T) proche de pCO2', keys: ['pCO2', 'pCO2(T)'], err: (v) => Math.abs(v.pCO2 - v['pCO2(T)']) / v.pCO2, tol: 0.15 },
    { name: 'pO2(T) proche de pO2', keys: ['pO2', 'pO2(T)'], err: (v) => Math.abs(v.pO2 - v['pO2(T)']) / v.pO2, tol: 0.12 },
  ];
  D.bgPenalty = (vals, onlyKey) => {
    let pen = 0;
    for (const [k, [lo, hi]] of Object.entries(D.PLAUSIBLE)) if ((!onlyKey || k === onlyKey) && vals[k] !== undefined && !isNaN(vals[k]) && (vals[k] < lo || vals[k] > hi)) pen += 2;
    for (const r of D.BG_RELATIONS) {
      if (onlyKey && !r.keys.includes(onlyKey)) continue;
      if (!r.keys.every(k => vals[k] !== undefined && !isNaN(vals[k]))) continue;
      const e = r.err(vals); if (!(e <= r.tol)) pen += 1 + Math.min(1, e / (r.tol * 10));
    }
    return pen;
  };
  /* fusion de deux lectures du même ticket (deux modes de segmentation) :
   * accord → valeur confirmée ; désaccord → la valeur cohérente avec les autres paramètres l'emporte */
  D.mergeTickets = (t1, t2) => {
    const out = t1, nums = {};
    for (const k of Object.keys(t2.fields)) if (!out.fields[k]) out.fields[k] = t2.fields[k];
    if (t2.fields.Heure && out.fields['Heure (reconstituée)'] && !t2.fields['Heure (reconstituée)']) { out.fields.Heure = t2.fields.Heure; delete out.fields['Heure (reconstituée)']; }
    if (!out.label && t2.label) out.label = t2.label;
    const names = [...new Set([...Object.keys(t1.params), ...Object.keys(t2.params)])];
    for (const k of names) { const a = t1.params[k], b = t2.params[k]; if (!a && b) out.params[k] = { ...b, pass: 2 }; else if (a && b && a.value === b.value) a.agreed = true; }
    for (const k of names) nums[k] = parseFloat(out.params[k].value);
    const conflicts = names.filter(k => t1.params[k] && t2.params[k] && t1.params[k].value !== t2.params[k].value);
    for (let round = 0; round < 2; round++) for (const k of conflicts) {
      const a = t1.params[k].value, b = t2.params[k].value;
      const pa = D.bgPenalty({ ...nums, [k]: parseFloat(a) }, k), pb = D.bgPenalty({ ...nums, [k]: parseFloat(b) }, k);
      const pick = pb < pa - 0.2 ? b : a;
      nums[k] = parseFloat(pick); out.params[k].value = pick; out.params[k].alt = pick === a ? b : a;
      out.params[k].resolved = Math.abs(pa - pb) > 0.2;
    }
    out.warnings = []; for (const k of names) delete out.params[k].suspect;
    D.checkBloodGas(out);
    for (const k of conflicts) if (!out.params[k].resolved) { out.params[k].suspect = out.params[k].suspect || `deux lectures : ${out.params[k].value} ou ${out.params[k].alt}`; out.warnings.push(`${k} : deux lectures possibles (${out.params[k].value} / ${out.params[k].alt})`); }
    return out;
  };
  /* étiquettes de la série (manuscrites, non lisibles) proposées d'après l'ordre chronologique */
  D.seriesLabels = (n) => n < 3 ? [] : ['TAG', ...Array.from({ length: n - 2 }, (_, i) => 'T' + i * 10), 'TPC'];

  /* contrôles de cohérence : signalent les lectures suspectes */
  D.checkBloodGas = (r) => {
    const p = (k) => r.params[k] ? parseFloat(r.params[k].value) : null;
    for (const [k, [lo, hi]] of Object.entries(D.PLAUSIBLE)) {
      const v = p(k);
      if (v !== null && (v < lo || v > hi)) { r.params[k].suspect = `hors plage plausible (${lo}–${hi})`; r.warnings.push(`${k} = ${v} : hors plage plausible`); }
    }
    // Henderson-Hasselbalch : HCO3 = 0.0307 × pCO2 × 10^(pH − 6.1)
    const ph = p('pH'), pc = p('pCO2'), hc = p('HCO3-act');
    if (ph && pc && hc) {
      const calc = 0.0307 * pc * Math.pow(10, ph - 6.1);
      if (Math.abs(calc - hc) / hc > 0.08) {
        r.warnings.push(`Incohérence pH / pCO2 / HCO3 (HCO3 calculé ${calc.toFixed(1)} vs lu ${hc}) : vérifier l'une des trois valeurs`);
        for (const k of ['pH', 'pCO2', 'HCO3-act']) r.params[k].suspect = r.params[k].suspect || 'incohérence Henderson-Hasselbalch';
      }
    }
    // CO-oxymétrie : FO2Hb + FCOHb + FMetHb + FHHb ≈ 100 %
    const f = ['FO2Hb', 'FCOHb', 'FMetHb', 'FHHb'].map(p);
    if (f.every(x => x !== null)) {
      const s = f.reduce((a, b) => a + b, 0);
      if (Math.abs(s - 100) > 0.6) { r.warnings.push(`CO-oxymétrie : somme des fractions = ${s.toFixed(1)} % (≠ 100)`); ['FO2Hb', 'FCOHb', 'FMetHb', 'FHHb'].forEach(k => r.params[k].suspect = r.params[k].suspect || 'somme CO-oxymétrie ≠ 100 %'); }
    }
    const vv = {}; for (const k of Object.keys(r.params)) vv[k] = p(k);
    for (const rel of D.BG_RELATIONS.slice(1, 2).concat(D.BG_RELATIONS.slice(4))) {
      if (!rel.keys.every(k => vv[k] !== null && vv[k] !== undefined && !isNaN(vv[k]))) continue;
      if (!(rel.err(vv) <= rel.tol)) { r.warnings.push(`Incohérence : ${rel.name}`); rel.keys.forEach(k => r.params[k].suspect = r.params[k].suspect || `incohérence (${rel.name})`); }
    }
    // sO2 ≈ FO2Hb / (FO2Hb + FHHb)
    const so2 = p('sO2'), o2 = p('FO2Hb'), hh = p('FHHb');
    if (so2 && o2 && hh !== null) {
      const c = 100 * o2 / (o2 + hh);
      if (Math.abs(c - so2) > 0.6) { r.warnings.push(`sO2 lu ${so2} vs calculé ${c.toFixed(1)}`); r.params.sO2.suspect = r.params.sO2.suspect || 'sO2 ≠ FO2Hb/(FO2Hb+FHHb)'; }
    }
  };

  /* ---------- interprétation des tableaux (labo, feuilles horaires) ---------- */
  D.interpretTable = (t, ctx = {}) => {
    const dataCols = t.columns.map((c, i) => ({ ...c, i })).filter(c => !c.ref);
    const borneCol = t.columns.findIndex(c => c.ref && /born|norm|r[ée]f|interv/i.test(c.key));
    const unitCol = t.columns.findIndex(c => c.ref && /unit/i.test(c.key));
    const records = [];
    let section = '';
    // colonnes numériques (labo) vs textuelles (feuilles de soins : « 2 mL/h (4 mg/h) »)
    const numShare = {};
    for (const c of dataCols) {
      const vals = t.rows.map(r => r.cells[c.i].text).filter(Boolean);
      const pure = vals.filter(v => D.isPureNumeric(v) || (D.parseCell(v).isNum && D.parseCell(v).junk <= 1 && v.length < 14));
      numShare[c.i] = vals.length ? pure.length / vals.length : 0;
    }
    const uniq = D.assignLabels(t.rows);
    t.rows.forEach((r, ri) => {
      const b = D.bestLabel(r.label);
      r._lab = uniq[ri] && (uniq[ri].lab === b.label || uniq[ri].s >= 0.7) ? { label: uniq[ri].lab, score: uniq[ri].s } : (uniq[ri] ? b : (b.score >= 0.78 && Object.values(uniq).some(u => u.lab === b.label) ? { label: b.raw, score: 0.5 } : b));
    });
    for (const r of t.rows) {
      const ul = D.USER.labels[D.key(r.label)];
      if (ul) r._lab = { label: ul, score: 1, user: true };
      const lab = r._lab;
      r.labelFixed = lab.label; r.labelScore = lab.score;
      const nonEmpty = r.cells.filter(c => c.text).length;
      if (!nonEmpty && /^[A-ZÉÈ =/'-]{6,}$/.test(lab.label)) { section = lab.label; r.section = true; continue; }
      let range = borneCol >= 0 ? D.parseRange(r.cells[borneCol].text) : null, rangeSrc = range ? 'image' : null;
      const rr0 = D.REF_RANGES[lab.label];
      // borne lue aberrante (photo) ou absente : borne usuelle du paramètre
      if (rr0 && (!range || !(range.lo <= rr0[1] && range.hi >= rr0[0]))) { range = { lo: rr0[0], hi: rr0[1] }; rangeSrc = 'usuelle'; }
      const unit = unitCol >= 0 ? r.cells[unitCol].text : '';
      for (const c of dataCols) {
        const cell = r.cells[c.i];
        if (!cell.text) continue;
        const pc = (numShare[c.i] >= 0.5 || D.isPureNumeric(cell.text)) ? D.parseCell(cell.text) : { raw: cell.text, value: D.fixTextCell(cell.text), isNum: false };
        if (!pc.isNum && pc.value && D.USER.values[pc.value]) pc.value = D.USER.values[pc.value];
        // couleur de la flèche (rouge = ↑, bleu/noir = ↓)
        if (pc.glyph && !/[↑↓]/.test(pc.glyph) && ctx.colorOf && cell.words[0]) {
          const col = ctx.colorOf(cell.words[0]);
          if (col) { const red = col.r - Math.max(col.g, col.b); pc.color = col; if (red > 35) pc.flag = 'H'; else if (pc.flag === '?' || pc.flag === 'H' && red < 10) pc.flag = 'L'; }
        }
        // cohérence avec la borne : la flèche affichée par le logiciel découle de la borne,
        // la borne lue fait donc foi quand l'image de la flèche est ambiguë
        let check = null;
        if (pc.isNum && range && !pc.cmp) {
          const exp = pc.num < range.lo ? 'L' : pc.num > range.hi ? 'H' : null;
          if (pc.flag === '?' || !pc.flag) { if (exp) pc.flagInferred = true; pc.flag = exp; }
          else if (exp !== pc.flag && rangeSrc === 'usuelle' && !exp) { /* flèche lue, borne locale inconnue : on garde la flèche de l'image */ }
          else if (exp !== pc.flag) { check = `flèche ${pc.flag === 'H' ? '↑' : '↓'} lue, mais valeur ${exp ? (exp === 'H' ? 'au-dessus' : 'en dessous') : 'dans'} de la borne : à vérifier`; if (exp) pc.flag = exp; }
        }
        if (pc.isNum && !D.plausible(lab.label, pc.num)) check = (check ? check + ' · ' : '') + 'valeur hors plage plausible : relire';
        records.push({
          section, row: lab.label, rowRaw: r.label, col: c.key, value: pc.isNum && pc.cumul !== null && pc.cumul !== undefined ? `${pc.value} (${pc.cumul})` : pc.value, num: pc.isNum ? pc.num : null, flag: pc.flag || null,
          cumul: pc.cumul ?? null, unit, ref: borneCol >= 0 ? r.cells[borneCol].text : '', conf: cell.conf, check, box: cell.box
        });
      }
    }
    // contrôles de sommes (bilans entrées / sorties ICCA)
    D.checkSums(t, records);
    return records;
  };

  D.checkSums = (t, records) => {
    const byRow = {}; for (const r of records) (byRow[r.row] = byRow[r.row] || {})[r.col] = r;
    const tot = byRow['E/ TOTAL APPORTS'];
    if (!tot) return;
    const inputs = Object.keys(byRow).filter(k => /^E\/ (?!TOTAL)/.test(k));
    for (const col of Object.keys(tot)) {
      const s = inputs.reduce((a, k) => a + (byRow[k][col] && byRow[k][col].num !== null ? byRow[k][col].num : 0), 0);
      if (tot[col].num !== null && Math.abs(s - tot[col].num) > 0.5) tot[col].check = `somme des apports = ${s} ≠ ${tot[col].num}`;
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else root.Domain = D;
})(typeof self !== 'undefined' ? self : this);

