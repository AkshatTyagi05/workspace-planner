/* Primitives. Everything the detail layer draws is one of:
   {k:'p', pts:[[x,y]..], close, layer, pen, fill}   {k:'c', c:[x,y], r, layer, pen, fill}   {k:'t', at:[x,y], text, h, rot, anchor, bold, layer} */
const dtLine = (a, b, layer, pen) => ({ k: 'p', pts: [a, b], layer, pen });
const dtRect = (x, y, w, h, layer, o) => ({ k: 'p', pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], close: true, layer, ...(o || {}) });
const dtCircle = (x, y, r, layer, o) => ({ k: 'c', c: [x, y], r, layer, ...(o || {}) });
const dtText = (x, y, text, h, o) => ({ k: 't', at: [x, y], text: String(text), h, anchor: 'middle', layer: 'A-TEXT', ...(o || {}) });
function dtRounded(x, y, w, h, r, layer, o) {
  r = Math.max(0, Math.min(r, w / 2, h / 2)); const pts = [];
  [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].forEach(([cx, cy, a0]) => {
    for (let i = 0, n = r > 0.25 ? 9 : 3; i <= n; i++) { const a = (a0 + i * 90 / n) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  });
  return { k: 'p', pts, close: true, layer, ...(o || {}) };
}
const dtOverlap = (a, b, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
/* Outline of a union of axis-aligned rectangles, so wall joints come out clean in SVG and DXF alike. */
function dtUnion(rects) {
  const r4 = v => Math.round(v * 1e4) / 1e4, uniq = a => [...new Set(a.map(r4))].sort((p, q) => p - q);
  const xs = uniq(rects.flatMap(r => [r.x, r.x + r.w])), ys = uniq(rects.flatMap(r => [r.y, r.y + r.h]));
  const ix = new Map(xs.map((v, i) => [v, i])), iy = new Map(ys.map((v, i) => [v, i]));
  const on = new Set();
  rects.forEach(r => { for (let i = ix.get(r4(r.x)); i < ix.get(r4(r.x + r.w)); i++) for (let j = iy.get(r4(r.y)); j < iy.get(r4(r.y + r.h)); j++) on.add(i + ',' + j); });
  const has = (i, j) => on.has(i + ',' + j), out = [];
  const sweep = (n, m, edge, make) => { for (let a = 0; a < n; a++) { let s = null; for (let b = 0; b <= m; b++) { const e = b < m && edge(a, b); if (e && s === null) s = b; if (!e && s !== null) { out.push(make(a, s, b)); s = null; } } } };
  sweep(ys.length, xs.length - 1, (j, i) => has(i, j) !== has(i, j - 1), (j, a, b) => [[xs[a], ys[j]], [xs[b], ys[j]]]);
  sweep(xs.length, ys.length - 1, (i, j) => has(i, j) !== has(i - 1, j), (i, a, b) => [[xs[i], ys[a]], [xs[i], ys[b]]]);
  return out;
}
