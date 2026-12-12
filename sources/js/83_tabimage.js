// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Tableaux en image (PNG ou SVG), au format revue (trois filets), comme les figures ; marque « DL » discrète.
   Marque DatAR : un « DA » de quelques pixels, presque transparent, dans le coin supérieur droit des figures
   et des tableaux (écran, images, Word) ; invisible à l'œil non averti, retrouvable quand on sait où regarder.
   ===================================================================== */
const DL_MARK = {
  text: "DA",
  name: "datalab-mark",
  xref: "paper",
  yref: "paper",
  x: 1,
  y: 1,
  xanchor: "right",
  yanchor: "bottom",
  yshift: 1,
  showarrow: false,
  font: { size: 6, color: "rgba(110,110,110,0.14)", family: "Arial" }
};
function dlMark(layout) {
  const L = layout || {};
  return { ...L, annotations: [...(L.annotations || []).filter(a => a.name !== "datalab-mark"), DL_MARK] };
}
/** Plan de dessin d'un tableau : opérations communes au SVG et au PNG. */
function tablePlan(R, numLabel) {
  const cv = document.createElement("canvas").getContext("2d");
  const F = 12,
    FN = 10,
    pad = 8,
    rh = 20,
    gap = 18;
  const meas = (t, bold, size = F) => {
    cv.font = `${bold ? "bold " : ""}${size}px Arial`;
    return cv.measureText(String(t)).width;
  };
  const rows = [R.cols.map(stripTags), ...R.rows.map(r => r.c.map(x => stripTags(x ?? "")))];
  const nC = R.cols.length;
  const bold = ri => ri === 0 || !!(R.rows[ri - 1] && R.rows[ri - 1].bold);
  const ind = ri => (ri > 0 && R.rows[ri - 1] && R.rows[ri - 1].indent ? 14 : 0);
  const cw = Array.from(
    { length: nC },
    (_, j) => Math.max(...rows.map((r, ri) => meas(r[j] ?? "", bold(ri)) + (j === 0 ? ind(ri) : 0))) + gap
  );
  const W = Math.ceil(cw.reduce((a, b) => a + b, 0) + 2 * pad);
  const ops = [];
  let y = pad;
  const title = (numLabel ? numLabel + ". " : "") + (numLabel ? cleanTitle(R.title) : R.title);
  const wrap = (t, size, maxW) => {
    const words = String(t).split(/\s+/);
    const lines = [];
    let cur = "";
    words.forEach(w => {
      const s = cur ? cur + " " + w : w;
      if (meas(s, false, size) > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else cur = s;
    });
    if (cur) lines.push(cur);
    return lines;
  };
  wrap(title, F, W - 2 * pad).forEach(l => {
    y += F + 4;
    ops.push({ t: "text", x: pad, y, s: l, size: F, bold: !!numLabel && l === wrap(title, F, W - 2 * pad)[0] ? false : false });
  });
  y += 8;
  ops.push({ t: "line", x1: pad, x2: W - pad, y: y, w: 1.2 });
  rows.forEach((r, ri) => {
    const yy = y + rh * (ri + 1) - 6;
    let x = pad;
    r.forEach((c, j) => {
      if (j === 0) ops.push({ t: "text", x: x + 4 + ind(ri), y: yy, s: c, size: F, bold: bold(ri) });
      else ops.push({ t: "text", x: x + cw[j] / 2, y: yy, s: c, size: F, bold: bold(ri), anchor: "middle" });
      x += cw[j];
    });
    if (ri === 0) ops.push({ t: "line", x1: pad, x2: W - pad, y: y + rh + 2, w: 0.8 });
  });
  y += rh * rows.length + 6;
  ops.push({ t: "line", x1: pad, x2: W - pad, y, w: 1.2 });
  (R.notes || []).forEach(n =>
    wrap(stripTags(n), FN, W - 2 * pad).forEach(l => {
      y += FN + 4;
      ops.push({ t: "text", x: pad, y, s: l, size: FN, color: "#444" });
    })
  );
  y += pad;
  ops.push({ t: "text", x: W - 3, y: 7, s: "DA", size: 6, color: "rgba(110,110,110,0.14)", anchor: "end" });
  return { W, H: Math.ceil(y), ops };
}
function tableSVG(R, numLabel) {
  const { W, H, ops } = tablePlan(R, numLabel);
  const e = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${ops.map(o => (o.t === "line" ? `<line x1="${o.x1}" x2="${o.x2}" y1="${o.y}" y2="${o.y}" stroke="#000" stroke-width="${o.w}"/>` : `<text x="${o.x.toFixed(1)}" y="${o.y.toFixed(1)}" font-size="${o.size}"${o.bold ? ' font-weight="bold"' : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.color || "#000"}">${e(o.s)}</text>`)).join("")}</svg>`;
}
function tablePNG(R, numLabel, scale = 2) {
  const { W, H, ops } = tablePlan(R, numLabel);
  const c = document.createElement("canvas");
  c.width = W * scale;
  c.height = H * scale;
  const g = c.getContext("2d");
  g.scale(scale, scale);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  ops.forEach(o => {
    if (o.t === "line") {
      g.strokeStyle = "#000";
      g.lineWidth = o.w;
      g.beginPath();
      g.moveTo(o.x1, o.y);
      g.lineTo(o.x2, o.y);
      g.stroke();
    } else {
      g.font = `${o.bold ? "bold " : ""}${o.size}px Arial`;
      g.fillStyle = o.color || "#000";
      g.textAlign = o.anchor === "middle" ? "center" : o.anchor === "end" ? "right" : "left";
      g.fillText(String(o.s), o.x, o.y);
    }
  });
  return c.toDataURL("image/png");
}
async function downloadTableImage(R, fmt, name, numLabel) {
  if (!R || R.error) {
    toast(T("Tableau indisponible.", "Table unavailable."), "warn");
    return;
  }
  if (fmt === "svg") await download(name + ".svg", new Blob([tableSVG(R, numLabel)], { type: "image/svg+xml" }));
  else await download(name + ".png", dataURLtoBlob(tablePNG(R, numLabel)));
}
