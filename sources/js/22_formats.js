// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Formats d'import supplémentaires : SPSS (.sav, .zsav), Stata (.dta 113-119), REDCap (données + dictionnaire).
   Les étiquettes de variables deviennent les libellés du dictionnaire ; les étiquettes de valeurs remplacent les codes
   (valeurs sans étiquette conservées telles quelles) ; dates SPSS/Stata converties en ISO ; valeurs manquantes utilisateur → manquantes.
   ===================================================================== */
const FMT = (() => {
  const p2 = x => String(x).padStart(2, "0");
  const isoMs = (ms, withTime) => {
    const d = new Date(ms);
    if (!isFinite(d)) return null;
    const day = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
    if (!withTime) return day;
    const h = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
    return h === "00:00" && d.getUTCSeconds() === 0 ? day : `${day} ${h}`;
  };
  /** Décodeur : encodage déclaré ; à défaut (ou pour les anciens formats), UTF-8 strict puis Windows-1252 chaîne par chaîne. */
  const decoder = enc => {
    if (!enc || /^(windows-1252|auto)$/i.test(enc)) {
      const u = new TextDecoder("utf-8", { fatal: true }),
        w = new TextDecoder("windows-1252");
      return {
        decode: b => {
          try {
            return u.decode(b);
          } catch (e) {
            return w.decode(b);
          }
        }
      };
    }
    try {
      return new TextDecoder(enc);
    } catch (e) {
      return decoder("auto");
    }
  };
  const trimEnd = s => s.replace(/[\s\0]+$/, "");
  /** Construit lignes + dictionnaire à partir de variables décodées. vars : [{ name, label, labels: Map|null, kind: "num"|"str"|"date"|"datetime"|"time" }]. */
  function finish(vars, cols, fileLabel) {
    const n = cols.length ? cols[0].length : 0;
    const rows = new Array(n);
    const names = [];
    const used = new Set();
    vars.forEach(v => {
      let k = v.name,
        i = 2;
      while (used.has(k)) k = v.name + "_" + i++;
      used.add(k);
      names.push(k);
    });
    for (let i = 0; i < n; i++) {
      const o = {};
      for (let j = 0; j < vars.length; j++) {
        let x = cols[j][i];
        const v = vars[j];
        if (x === null || x === undefined || (typeof x === "number" && !isFinite(x))) x = null;
        else if (v.labels && v.labels.has(x)) x = v.labels.get(x);
        else if (v.kind === "date") x = isoMs(v.toMs(x), false);
        else if (v.kind === "datetime") x = isoMs(v.toMs(x), true);
        else if (v.kind === "time") {
          const s = Math.round(x);
          x = `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}`;
        } else if (typeof x === "string") {
          x = x.trim();
          if (!x) x = null;
        }
        o[names[j]] = x;
      }
      rows[i] = o;
    }
    Object.defineProperty(rows, "__cols", { value: names, enumerable: false });
    const dicoRows = vars.map((v, j) => {
      const lab = v.labels ? [...new Set([...v.labels.values()].map(String))] : null;
      return {
        Variable: names[j],
        Libelle_FR: v.label || null,
        Description: v.label || null,
        Type: lab ? "Liste" : v.kind === "date" || v.kind === "datetime" ? "Date" : null,
        Nature: v.kind === "date" || v.kind === "datetime" ? "date" : null,
        Valeurs_autorisees: lab
          ? [
              ...new Set([
                ...lab,
                ...rows
                  .map(r => r[names[j]])
                  .filter(x => x !== null)
                  .map(String)
              ])
            ].join("|")
          : null,
        Source: v.src || null
      };
    });
    Object.defineProperty(rows, "__dico", { value: dicoRows, enumerable: false });
    if (fileLabel) Object.defineProperty(rows, "__label", { value: fileLabel, enumerable: false });
    return rows;
  }

  /* ---------------- SPSS ---------------- */
  const SPSS_EPOCH = 12219379200; // secondes entre 1582-10-14 et 1970-01-01
  const SPSS_DATE = new Set([20, 23, 24, 28, 29, 30, 38, 39]),
    SPSS_DT = new Set([22, 41, 86]),
    SPSS_TIME = new Set([21, 25, 85]);
  async function inflateZlib(bytes) {
    const ds = new DecompressionStream("deflate");
    const b = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(b);
  }
  async function readSav(buf) {
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    const magic = String.fromCharCode(...u8.subarray(0, 4));
    if (magic !== "$FL2" && magic !== "$FL3") throw new Error(T("fichier SPSS illisible (signature absente)", "unreadable SPSS file"));
    let le = true;
    {
      const lc = dv.getInt32(64, true);
      if (lc !== 2 && lc !== 3) le = false;
    }
    const i32 = o => dv.getInt32(o, le),
      f64 = o => dv.getFloat64(o, le),
      i64 = o => Number(dv.getBigInt64(o, le));
    const compression = i32(72);
    const ncases = i32(80);
    const bias = f64(84);
    const fileLabelRaw = u8.subarray(105, 169);
    let off = 176;
    const slots = [];
    const vlab = [];
    let enc = null,
      charCode = null,
      longNames = null,
      vls = {};
    let sysmis = -Number.MAX_VALUE;
    const raw = (o, n) => u8.subarray(o, o + n);
    while (off < u8.length) {
      const rt = i32(off);
      off += 4;
      if (rt === 2) {
        const type = i32(off),
          hasLab = i32(off + 4),
          nmiss = i32(off + 8),
          print = i32(off + 12);
        const name = raw(off + 20, 8);
        off += 28;
        let label = null;
        if (hasLab) {
          const L = i32(off);
          off += 4;
          label = raw(off, L);
          off += Math.ceil(L / 4) * 4;
        }
        const miss = [];
        const nm = Math.abs(nmiss);
        for (let k = 0; k < nm; k++) miss.push(f64(off + 8 * k));
        off += 8 * nm;
        slots.push({ type, name, label, nmiss, miss, fmt: (print >> 16) & 0xff });
      } else if (rt === 3) {
        const n = i32(off);
        off += 4;
        const tab = [];
        for (let k = 0; k < n; k++) {
          const valB = raw(off, 8),
            val = f64(off);
          const L = u8[off + 8];
          const lab = raw(off + 9, L);
          off += Math.ceil((9 + L) / 8) * 8;
          tab.push({ val, valB, lab });
        }
        if (i32(off) !== 4) throw new Error("SPSS : enregistrement 4 attendu");
        off += 4;
        const nv = i32(off);
        off += 4;
        const idx = [];
        for (let k = 0; k < nv; k++) idx.push(i32(off + 4 * k));
        off += 4 * nv;
        vlab.push({ tab, idx });
      } else if (rt === 6) {
        const n = i32(off);
        off += 4 + 80 * n;
      } else if (rt === 7) {
        const sub = i32(off),
          size = i32(off + 4),
          count = i32(off + 8);
        off += 12;
        const data = raw(off, size * count);
        if (sub === 3) charCode = new DataView(buf, off, size * count).getInt32(28, le);
        else if (sub === 4) sysmis = f64(off);
        else if (sub === 13) longNames = data;
        else if (sub === 14) vls = data;
        else if (sub === 20) enc = new TextDecoder("ascii").decode(data).trim();
        off += size * count;
      } else if (rt === 999) {
        off += 4;
        break;
      } else throw new Error(T(`fichier SPSS : enregistrement inconnu (${rt})`, `SPSS: unknown record ${rt}`));
    }
    const encName =
      enc ||
      (charCode === 65001
        ? "utf-8"
        : charCode === 1252 || charCode === 2
          ? "auto"
          : charCode === 28591
            ? "iso-8859-1"
            : charCode
              ? "windows-" + charCode
              : "auto");
    const td = decoder(encName);
    const str = b => trimEnd(td.decode(b));
    // variables (une par emplacement non continuation), noms longs, chaînes très longues
    const V = [];
    slots.forEach((s, k) => {
      if (s.type !== -1)
        V.push({ ...s, slot: k, nslot: s.type > 0 ? Math.ceil(s.type / 8) : 1, short: str(s.name), label: s.label ? str(s.label) : null });
    });
    if (longNames) {
      const m = new Map(
        str(longNames)
          .split("\t")
          .map(x => x.split("="))
          .filter(x => x.length === 2)
      );
      V.forEach(v => {
        if (m.has(v.short)) v.long = m.get(v.short);
      });
    }
    const vlsMap = new Map();
    if (vls && vls.length)
      str(vls)
        .split(/\0?\t/)
        .map(x => x.replace(/\0/g, "").split("="))
        .filter(x => x.length === 2)
        .forEach(([k, w]) => vlsMap.set(k, +w));
    // valeurs étiquetées : index d'emplacement (1-based) → variable
    const bySlot = new Map(V.map(v => [v.slot + 1, v]));
    vlab.forEach(({ tab, idx }) =>
      idx.forEach(ix => {
        const v = bySlot.get(ix);
        if (!v) return;
        v.labels = v.labels || new Map();
        tab.forEach(t => v.labels.set(v.type === 0 ? t.val : str(t.valB), str(t.lab)));
      })
    );
    // données brutes par emplacement
    const nsl = slots.length;
    let data;
    if (compression === 0) data = u8.subarray(off);
    else if (compression === 2) {
      const ztOfs = i64(off + 8),
        ztLen = i64(off + 16);
      const nb = dv.getInt32(ztOfs + 20, le);
      const parts = [];
      let tot = 0;
      for (let b = 0; b < nb; b++) {
        const e = ztOfs + 24 + 24 * b;
        const cOfs = i64(e + 8),
          cSize = dv.getInt32(e + 20, le);
        const p = await inflateZlib(u8.subarray(cOfs, cOfs + cSize));
        parts.push(p);
        tot += p.length;
      }
      data = new Uint8Array(tot);
      let q = 0;
      for (const p of parts) {
        data.set(p, q);
        q += p.length;
      }
      void ztLen;
    } else data = u8.subarray(off);
    const ddv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const cellsNum = [],
      cellsStr = []; // par emplacement : Float64Array ou tableau d'octets
    const nc = ncases >= 0 ? ncases : Infinity;
    const outN = [];
    for (let k = 0; k < nsl; k++) outN.push(slots[k].type === 0 ? [] : null);
    const outS = [];
    for (let k = 0; k < nsl; k++) outS.push(slots[k].type !== 0 ? [] : null);
    if (compression === 0) {
      let p = 0;
      for (let c = 0; c < nc && p + 8 * nsl <= data.length; c++)
        for (let k = 0; k < nsl; k++) {
          if (outN[k]) outN[k].push(ddv.getFloat64(p, le));
          else outS[k].push(data.subarray(p, p + 8));
          p += 8;
        }
    } else {
      let p = 0,
        k = 0,
        c = 0;
      const SP = new Uint8Array(8).fill(32);
      let done = false;
      while (!done && p + 8 <= data.length && c < nc) {
        const cmd = data.subarray(p, p + 8);
        p += 8;
        for (let q = 0; q < 8 && !done; q++) {
          const b = cmd[q];
          if (b === 0) continue;
          if (b === 252) {
            done = true;
            break;
          }
          let vNum = null,
            vStr = null;
          if (b === 253) {
            if (outN[k]) vNum = ddv.getFloat64(p, le);
            else vStr = data.subarray(p, p + 8);
            p += 8;
          } else if (b === 254) vStr = SP;
          else if (b === 255) vNum = NaN;
          else vNum = b - bias;
          if (outN[k]) outN[k].push(vNum ?? NaN);
          else outS[k].push(vStr || SP);
          if (++k === nsl) {
            k = 0;
            if (++c >= nc) {
              done = true;
              break;
            }
          }
        }
      }
    }
    const nRows = outN.concat(outS).find(a => a)?.length || 0;
    // assemblage des variables (fusion des segments de chaînes très longues)
    const vars = [],
      cols = [];
    for (let j = 0; j < V.length; j++) {
      const v = V[j];
      const w = vlsMap.get(v.short);
      let segs = [v];
      if (w) {
        const ns = Math.ceil(w / 252);
        segs = V.slice(j, j + ns);
        j += ns - 1;
      }
      const name = v.long || v.short;
      if (v.type === 0) {
        const a = outN[v.slot];
        const mv = v.miss;
        const isMiss = x => {
          if (!isFinite(x) || x === sysmis || x <= -1.7976931348623157e308) return true;
          if (v.nmiss > 0) return mv.includes(x);
          if (v.nmiss === -2) return x >= mv[0] && x <= mv[1];
          if (v.nmiss === -3) return (x >= mv[0] && x <= mv[1]) || x === mv[2];
          return false;
        };
        const col = new Array(nRows);
        for (let i = 0; i < nRows; i++) {
          const x = a[i];
          col[i] = isMiss(x) ? null : x;
        }
        const kind = SPSS_DATE.has(v.fmt)
          ? "date"
          : SPSS_DT.has(v.fmt)
            ? "datetime"
            : SPSS_TIME.has(v.fmt) && v.fmt !== 85
              ? "time"
              : "num";
        vars.push({ name, label: v.label, labels: v.labels || null, kind, toMs: x => (x - SPSS_EPOCH) * 1000, src: "SPSS" });
        cols.push(col);
      } else {
        const col = new Array(nRows);
        for (let i = 0; i < nRows; i++) {
          const pieces = [];
          for (const s of segs) {
            const len = s.type;
            const nsl2 = Math.ceil(len / 8);
            const bytes = new Uint8Array(nsl2 * 8);
            for (let q = 0; q < nsl2; q++) bytes.set(outS[s.slot + q][i], 8 * q);
            pieces.push(bytes.subarray(0, segs.length > 1 ? Math.min(255, len) : len));
          }
          let tot = 0;
          pieces.forEach(x => (tot += x.length));
          const all = new Uint8Array(tot);
          let q = 0;
          pieces.forEach(x => {
            all.set(x, q);
            q += x.length;
          });
          const s = trimEnd(td.decode(w ? all.subarray(0, w) : all));
          col[i] = s === "" ? null : s;
          if (v.miss.length && v.nmiss > 0 && v.miss.length) {
            /* manquants utilisateur des chaînes (rares) ignorés */
          }
        }
        vars.push({ name, label: v.label, labels: v.labels || null, kind: "str", src: "SPSS" });
        cols.push(col);
      }
    }
    return finish(vars, cols, str(fileLabelRaw));
  }

  /* ---------------- Stata ---------------- */
  const STATA_EPOCH = Date.UTC(1960, 0, 1);
  function readDta(buf) {
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    const head = new TextDecoder("latin1").decode(u8.subarray(0, 64));
    const vars = [],
      cols = [];
    let N,
      K,
      le,
      release,
      fileLabel = "";
    const cstr = (b, td) => {
      const z = b.indexOf(0);
      return (td || decoder("windows-1252")).decode(z >= 0 ? b.subarray(0, z) : b).trim();
    };
    let types, names, fmts, lblNames, vlabels, dataOfs, vlOfs, strlOfs, td;
    if (head.startsWith("<stata_dta>")) {
      const find = (tag, from = 0) => {
        const t = new TextEncoder().encode(tag);
        outer: for (let i = from; i < u8.length - t.length; i++) {
          for (let j = 0; j < t.length; j++) if (u8[i + j] !== t[j]) continue outer;
          return i + t.length;
        }
        return -1;
      };
      release = +head.match(/<release>(\d+)<\/release>/)[1];
      le = /<byteorder>LSF/.test(head);
      td = decoder(release >= 118 ? "utf-8" : "windows-1252");
      let o = find("<K>");
      K = release === 119 ? dv.getUint32(o, le) : dv.getUint16(o, le);
      o = find("<N>", o);
      N = release >= 118 ? Number(dv.getBigUint64(o, le)) : dv.getUint32(o, le);
      o = find("<label>", o);
      const ll = release >= 118 ? dv.getUint16(o, le) : u8[o];
      fileLabel = td.decode(u8.subarray(o + (release >= 118 ? 2 : 1), o + (release >= 118 ? 2 : 1) + ll)).trim();
      const mo = find("<map>");
      const map = [];
      for (let k = 0; k < 14; k++) map.push(Number(dv.getBigUint64(mo + 8 * k, le)));
      const nl = release >= 118 ? 129 : 33,
        fl = release >= 118 ? 57 : 49,
        vl = release >= 118 ? 321 : 81;
      o = map[2] + "<variable_types>".length;
      types = [];
      for (let k = 0; k < K; k++) types.push(dv.getUint16(o + 2 * k, le));
      o = map[3] + "<varnames>".length;
      names = [];
      for (let k = 0; k < K; k++) names.push(cstr(u8.subarray(o + nl * k, o + nl * (k + 1)), td));
      o = map[5] + "<formats>".length;
      fmts = [];
      for (let k = 0; k < K; k++) fmts.push(cstr(u8.subarray(o + fl * k, o + fl * (k + 1)), td));
      o = map[6] + "<value_label_names>".length;
      lblNames = [];
      for (let k = 0; k < K; k++) lblNames.push(cstr(u8.subarray(o + nl * k, o + nl * (k + 1)), td));
      o = map[7] + "<variable_labels>".length;
      vlabels = [];
      for (let k = 0; k < K; k++) vlabels.push(cstr(u8.subarray(o + vl * k, o + vl * (k + 1)), td));
      dataOfs = map[9] + "<data>".length;
      strlOfs = map[10] + "<strls>".length;
      vlOfs = map[11] + "<value_labels>".length;
    } else {
      release = u8[0];
      if (release < 110 || release > 115)
        throw new Error(
          T(
            `version Stata non prise en charge (${release}) : enregistrez au format Stata 7 ou plus récent`,
            `unsupported Stata version ${release}`
          )
        );
      le = u8[1] === 2;
      td = decoder("windows-1252");
      K = dv.getUint16(4, le);
      N = dv.getInt32(6, le);
      fileLabel = cstr(u8.subarray(10, 91), td);
      let o = 109;
      const map1 =
        release <= 110
          ? { 98: 65530, 105: 65529, 108: 65528, 102: 65527, 100: 65526 }
          : { 251: 65530, 252: 65529, 253: 65528, 254: 65527, 255: 65526 };
      types = [];
      for (let k = 0; k < K; k++) {
        const t = u8[o + k];
        types.push(map1[t] || (release <= 110 ? t - 127 : t));
      }
      o += K;
      names = [];
      for (let k = 0; k < K; k++) names.push(cstr(u8.subarray(o + 33 * k, o + 33 * (k + 1)), td));
      o += 33 * K;
      o += 2 * (K + 1);
      const fl = release <= 113 ? 12 : 49;
      fmts = [];
      for (let k = 0; k < K; k++) fmts.push(cstr(u8.subarray(o + fl * k, o + fl * (k + 1)), td));
      o += fl * K;
      lblNames = [];
      for (let k = 0; k < K; k++) lblNames.push(cstr(u8.subarray(o + 33 * k, o + 33 * (k + 1)), td));
      o += 33 * K;
      vlabels = [];
      for (let k = 0; k < K; k++) vlabels.push(cstr(u8.subarray(o + 81 * k, o + 81 * (k + 1)), td));
      o += 81 * K;
      const lw = release <= 109 ? 2 : 4;
      while (true) {
        const t = u8[o];
        const len = lw === 2 ? dv.getInt16(o + 1, le) : dv.getInt32(o + 1, le);
        o += 1 + lw;
        if (t === 0 && len === 0) break;
        o += len;
      }
      dataOfs = o;
      vlOfs = null;
      strlOfs = null;
    }
    const width = t => (t <= 2045 ? t : t === 32768 ? (release === 117 ? 8 : 8) : { 65526: 8, 65527: 4, 65528: 4, 65529: 2, 65530: 1 }[t]);
    const rec = types.reduce((s, t) => s + width(t), 0);
    if (vlOfs === null) vlOfs = dataOfs + rec * N;
    // strL
    const strl = new Map();
    if (strlOfs !== null && types.includes(32768)) {
      let o = strlOfs;
      const G = [71, 83, 79];
      while (u8[o] === G[0] && u8[o + 1] === G[1] && u8[o + 2] === G[2]) {
        const v = dv.getUint32(o + 3, le);
        const ob = release === 117 ? dv.getUint32(o + 7, le) : Number(dv.getBigUint64(o + 7, le));
        const p = o + (release === 117 ? 11 : 15);
        const t = u8[p];
        const len = dv.getUint32(p + 1, le);
        const b = u8.subarray(p + 5, p + 5 + len);
        strl.set(v + ":" + ob, t === 130 ? cstr(b, td) : td.decode(b));
        o = p + 5 + len;
      }
    }
    // étiquettes de valeurs
    const vlt = new Map();
    {
      let o = vlOfs;
      const lbl = new TextEncoder().encode("<lbl>");
      const newF = release >= 117;
      const nl = release >= 118 ? 129 : 33;
      while (o < u8.length - 8) {
        if (newF) {
          if (!lbl.every((c, j) => u8[o + j] === c)) break;
          o += 5;
        }
        const len = dv.getInt32(o, le);
        if (!newF && (len <= 0 || o + 4 + len > u8.length)) break;
        const nm = cstr(u8.subarray(o + 4, o + 4 + nl), td);
        let p = o + 4 + nl + 3;
        const n = dv.getInt32(p, le),
          txl = dv.getInt32(p + 4, le);
        p += 8;
        const offs = [],
          vals = [];
        for (let k = 0; k < n; k++) offs.push(dv.getInt32(p + 4 * k, le));
        p += 4 * n;
        for (let k = 0; k < n; k++) vals.push(dv.getInt32(p + 4 * k, le));
        p += 4 * n;
        const txt = u8.subarray(p, p + txl);
        const m = new Map();
        for (let k = 0; k < n; k++) m.set(vals[k], cstr(txt.subarray(offs[k]), td));
        vlt.set(nm, m);
        o = p + txl + (newF ? 6 : 0);
      }
    }
    // données
    const offs = [];
    let acc = 0;
    types.forEach(t => {
      offs.push(acc);
      acc += width(t);
    });
    for (let k = 0; k < K; k++) {
      const t = types[k];
      const col = new Array(N);
      const base = dataOfs + offs[k];
      for (let i = 0; i < N; i++) {
        const o = base + rec * i;
        let x;
        if (t <= 2045) x = cstr(u8.subarray(o, o + t), td) || null;
        else if (t === 32768) {
          const v = release === 117 ? dv.getUint32(o, le) : dv.getUint16(o, le);
          const ob = release === 117 ? dv.getUint32(o + 4, le) : dv.getUint32(o + 2, le) + 2 ** 32 * dv.getUint16(o + 6, le);
          x = v === 0 && ob === 0 ? null : (strl.get(v + ":" + ob) ?? null);
        } else if (t === 65526) {
          x = dv.getFloat64(o, le);
          if (x > 8.988465674311579e307) x = null;
        } else if (t === 65527) {
          x = dv.getFloat32(o, le);
          if (x > 1.7014117331926443e38) x = null;
          else x = +x.toPrecision(7);
        } else if (t === 65528) {
          x = dv.getInt32(o, le);
          if (x > 2147483620) x = null;
        } else if (t === 65529) {
          x = dv.getInt16(o, le);
          if (x > 32740) x = null;
        } else {
          x = dv.getInt8(o);
          if (x > 100) x = null;
        }
        col[i] = x;
      }
      const f = fmts[k] || "";
      const kind =
        /^%-?t?d/.test(f) && !/^%-?t[cC]/.test(f) ? "date" : /^%-?t[cC]/.test(f) ? "datetime" : t <= 2045 || t === 32768 ? "str" : "num";
      vars.push({
        name: names[k],
        label: vlabels[k] || null,
        labels: (lblNames[k] && vlt.get(lblNames[k])) || null,
        kind,
        toMs: kind === "date" ? x => STATA_EPOCH + x * 864e5 : x => STATA_EPOCH + x,
        src: "Stata"
      });
      cols.push(col);
    }
    return finish(vars, cols, fileLabel);
  }

  /* ---------------- REDCap ---------------- */
  const stripHtml = s =>
    String(s ?? "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\s+/g, " ")
      .trim();
  const RC_F = ["Variable / Field Name", "Form Name", "Field Type", "Field Label", "Choices, Calculations, OR Slider Labels"];
  const hcol = (cols, name) => cols.find(c => c.replace(/^﻿/, "").trim().toLowerCase() === name.toLowerCase());
  function isRedcapDico(rows) {
    const c = rows.__cols || [];
    return !!hcol(c, RC_F[0]) && !!hcol(c, RC_F[2]);
  }
  function parseChoices(s) {
    const m = new Map();
    String(s ?? "")
      .split("|")
      .forEach(x => {
        const k = x.indexOf(",");
        if (k > 0) m.set(x.slice(0, k).trim(), stripHtml(x.slice(k + 1)));
      });
    return m;
  }
  /** Applique un dictionnaire REDCap à un export « données brutes » (CSV). Retourne { tables: {nom: rows}, notes }. */
  function redcap(dicoRows, dataRows, base) {
    const dc = dicoRows.__cols;
    const g = n => hcol(dc, n);
    const F = {};
    const order = [];
    const cV = g(RC_F[0]),
      cForm = g(RC_F[1]),
      cT = g(RC_F[2]),
      cL = g(RC_F[3]),
      cCh = g(RC_F[4]),
      cVal = g("Text Validation Type OR Show Slider Number"),
      cMin = g("Text Validation Min"),
      cMax = g("Text Validation Max"),
      cNote = g("Field Note");
    for (const r of dicoRows) {
      const v = String(r[cV] ?? "").trim();
      if (!v) continue;
      F[v] = {
        v,
        form: r[cForm],
        type: String(r[cT] ?? "").toLowerCase(),
        label: stripHtml(r[cL]),
        ch: parseChoices(r[cCh]),
        val: String(r[cVal] ?? "").toLowerCase(),
        min: r[cMin],
        max: r[cMax],
        note: stripHtml(r[cNote])
      };
      order.push(v);
    }
    const idVar = order[0];
    const cols = dataRows.__cols || Object.keys(dataRows[0] || {});
    const notes = [];
    const conv = {};
    const dicoOut = [];
    const yn = { 1: "Oui", 0: "Non" };
    for (const c of cols) {
      const m = c.match(/^(.+)___(.+)$/);
      const f = F[c] || (m && F[m[1]] && F[m[1]].type === "checkbox" ? F[m[1]] : null);
      if (!f) {
        if (/^redcap_/.test(c))
          dicoOut.push({
            Variable: c,
            Libelle_FR:
              {
                redcap_event_name: "Évènement REDCap",
                redcap_repeat_instrument: "Instrument répété",
                redcap_repeat_instance: "Instance",
                redcap_data_access_group: "Groupe d'accès"
              }[c] || c,
            Source: "REDCap"
          });
        else if (/_complete$/.test(c)) {
          conv[c] = x => ({ 0: "Incomplet", 1: "Non vérifié", 2: "Complet" })[x] ?? x;
          dicoOut.push({
            Variable: c,
            Libelle_FR: "Statut du formulaire " + c.replace(/_complete$/, ""),
            Type: "Liste",
            Valeurs_autorisees: "Incomplet|Non vérifié|Complet",
            Source: "REDCap"
          });
        }
        continue;
      }
      const d = {
        Variable: c,
        Libelle_FR: f.label || c,
        Description: f.note || null,
        Source: "REDCap (" + (f.form || "") + ")",
        Commentaire: "Type REDCap : " + f.type + (f.val ? " / " + f.val : "")
      };
      if (m && f.type === "checkbox") {
        const lab = f.ch.get(m[2]) ?? m[2];
        conv[c] = x => yn[String(x)] ?? x;
        Object.assign(d, { Libelle_FR: `${f.label} : ${lab}`, Type: "Liste", Valeurs_autorisees: "Oui|Non", Nature: "binaire" });
      } else if (["radio", "dropdown"].includes(f.type)) {
        conv[c] = x => f.ch.get(String(x)) ?? x;
        Object.assign(d, { Type: "Liste", Valeurs_autorisees: [...f.ch.values()].join("|") });
      } else if (f.type === "yesno") {
        conv[c] = x => yn[String(x)] ?? x;
        Object.assign(d, { Type: "Liste", Valeurs_autorisees: "Oui|Non", Nature: "binaire" });
      } else if (f.type === "truefalse") {
        conv[c] = x => ({ 1: "Vrai", 0: "Faux" })[String(x)] ?? x;
        Object.assign(d, { Type: "Liste", Valeurs_autorisees: "Vrai|Faux", Nature: "binaire" });
      } else if (f.type === "calc" || f.type === "slider" || /^(integer|number|float)/.test(f.val))
        Object.assign(d, { Type: "Nombre", Nature: "continue", Min_plausible: f.min ?? null, Max_plausible: f.max ?? null });
      else if (/^date/.test(f.val)) {
        Object.assign(d, { Type: "Date", Nature: "date" });
        conv[c] = x => {
          const s = String(x).trim();
          const a = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(.*)$/);
          if (!a) return s;
          return /_dmy/.test(f.val)
            ? `${a[3]}-${p2(a[2])}-${p2(a[1])}${a[4]}`
            : /_mdy/.test(f.val)
              ? `${a[3]}-${p2(a[1])}-${p2(a[2])}${a[4]}`
              : s;
        };
      } else if (/^time/.test(f.val)) Object.assign(d, { Type: "Texte" });
      else if (f.type === "descriptive" || f.type === "file") continue;
      dicoOut.push(d);
    }
    for (const r of dataRows)
      for (const [c, f] of Object.entries(conv)) {
        const x = r[c];
        if (x !== null && x !== undefined && String(x).trim() !== "") r[c] = f(String(x).trim());
      }
    // instruments répétés → tables de détail ; évènements multiples → table de détail par évènement
    const rep = cols.includes("redcap_repeat_instrument");
    const ev = cols.includes("redcap_event_name");
    const tables = {};
    const formOf = c => {
      const m = c.match(/^(.+)___/);
      const f = F[c] || (m && F[m[1]]);
      return f ? f.form : null;
    };
    const pick = (rows, keep) => {
      const out = rows.map(r => {
        const o = {};
        keep.forEach(c => (o[c] = r[c] ?? null));
        return o;
      });
      Object.defineProperty(out, "__cols", { value: keep, enumerable: false });
      return out;
    };
    const nonEmpty = (rows, c) => rows.some(r => r[c] !== null && r[c] !== undefined && String(r[c]).trim() !== "");
    const baseRows = rep ? dataRows.filter(r => !r.redcap_repeat_instrument) : dataRows;
    const repForms = rep ? [...new Set(dataRows.map(r => r.redcap_repeat_instrument).filter(Boolean))] : [];
    const repCols = new Set(cols.filter(c => repForms.includes(formOf(c)) || repForms.some(f => c === f + "_complete")));
    const mainCols = cols
      .filter(c => !repCols.has(c) && c !== "redcap_repeat_instrument" && c !== "redcap_repeat_instance")
      .filter(c => c === idVar || c === "redcap_event_name" || nonEmpty(baseRows, c));
    const mainName = base;
    tables[mainName] = pick(baseRows, mainCols);
    if (ev && new Set(baseRows.map(r => r[idVar])).size < baseRows.length)
      notes.push(
        T(
          `« ${mainName} » : plusieurs évènements REDCap par patient (table de détail ; une ligne par patient et évènement)`,
          `"${mainName}": several events per record (detail table)`
        )
      );
    for (const f of repForms) {
      const rr = dataRows.filter(r => r.redcap_repeat_instrument === f);
      const kc = [
        idVar,
        ...(ev ? ["redcap_event_name"] : []),
        "redcap_repeat_instance",
        ...cols.filter(c => repCols.has(c) && (formOf(c) === f || c === f + "_complete"))
      ];
      tables[base + "_" + f] = pick(rr, kc);
      notes.push(
        T(
          `instrument répété « ${f} » : table « ${base}_${f} » (${rr.length} ligne(s))`,
          `repeating instrument "${f}": table "${base}_${f}"`
        )
      );
    }
    for (const [n, rows] of Object.entries(tables))
      Object.defineProperty(rows, "__dico", { value: dicoOut.filter(d => rows.__cols.includes(d.Variable)), enumerable: false });
    notes.push(
      T(
        `REDCap : dictionnaire appliqué (${order.length} champs ; codes remplacés par les libellés ; identifiant « ${idVar} »)`,
        `REDCap: dictionary applied (${order.length} fields; id "${idVar}")`
      )
    );
    return { tables, notes, idVar };
  }
  return { readSav, readDta, redcap, isRedcapDico, isoMs };
})();
if (typeof module !== "undefined") module.exports = FMT;
