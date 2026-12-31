/* SVG and DXF writers, plus the public API: Detail.svg(plan, sheet, meta), Detail.dxf(plan, sheet, meta). */
const dtEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dtN = v => Math.round(v * 1000) / 1000;
/* dy centres the capitals on the point: browsers round the built-in baselines at these small sizes, and some viewers ignore them */
const dtSVGText = p => `<text x="${dtN(p.at[0])}" y="${dtN(p.at[1])}" font-size="${dtN(p.h * 1.35)}" text-anchor="${p.anchor}" dy="${dtN(p.h * 0.486)}" text-rendering="geometricPrecision" fill="${p.color || '#000'}"${p.bold ? ' font-weight="bold"' : ''}${p.halo ? ` paint-order="stroke" stroke="#fff" stroke-linejoin="round" stroke-width="${dtN(p.h * 0.45)}"` : ''}${p.rot ? ` transform="rotate(${p.rot} ${dtN(p.at[0])} ${dtN(p.at[1])})"` : ''}>${dtEsc(p.text)}</text>`;
function dtToSVG(d) {
  const { view: v, paper } = d, k = v.w / paper[0];
  let h = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${dtN(v.x)} ${dtN(v.y)} ${dtN(v.w)} ${dtN(v.h)}" width="${paper[0]}mm" height="${paper[1]}mm" font-family="Arial, sans-serif"><rect x="${dtN(v.x)}" y="${dtN(v.y)}" width="${dtN(v.w)}" height="${dtN(v.h)}" fill="#fff"/>`;
  d.prims.forEach(p => {
    const L = DT_STD.layers[p.layer] || DT_STD.layers['A-TEXT'];
    if (p.k === 't') { h += dtSVGText(p); return; }
    const stroke = p.pen === 'none' ? 'none' : p.stroke || L[2], sw = dtN((DT_STD.pens[p.pen || L[1]] || 0.1) * k * 1000) / 1000, at = `fill="${p.fill || 'none'}" stroke="${stroke}" stroke-width="${(sw).toFixed(4)}"${p.dash ? ` stroke-dasharray="${p.dash.split(' ').map(v => dtN(v * k * 0.25)).join(' ')}"` : ''}`;
    if (p.k === 'c') h += `<circle cx="${dtN(p.c[0])}" cy="${dtN(p.c[1])}" r="${dtN(p.r)}" ${at}/>`;
    else h += `<path d="M${p.pts.map(q => dtN(q[0]) + ' ' + dtN(q[1])).join('L')}${p.close ? 'Z' : ''}" ${at} stroke-linecap="square"/>`;
  });
  return h + '</svg>';
}
function dtToDXF(d) {                                     // ASCII R12, millimetres, y up
  const out = [], add = (...a) => { for (let i = 0; i < a.length; i += 2) out.push(a[i], a[i + 1]); }, top = d.view.y + d.view.h;
  const X = x => (x * 1000).toFixed(1), Y = y => ((top - y) * 1000).toFixed(1);
  add(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
  const used = new Set(d.prims.map(p => p.layer)), names = Object.keys(DT_STD.layers).filter(n => !DT_STD.siteLayers.includes(n) || used.has(n)), groups = [], blocks = new Map(), look = p => [...(p.aci ? [62, p.aci] : []), ...(p.dash ? [6, 'DASHED'] : [])], text = v => String(v).replace(/±/g, '%%p').replace(/[^\x20-\x7e]/g, '?');
  d.prims.forEach(p => { const g = groups[groups.length - 1]; if (p.b && g && g.b === p.b) g.list.push(p); else groups.push({ b: p.b, list: [p] }); });
  groups.forEach(g => {                                   // each furniture item becomes a block reference; equal items share one definition
    if (!g.b) return; g.list = g.list.map(p => p.k === 'c' ? { ...p, c: [p.c[0] - g.b.x, p.c[1] - g.b.y] } : { ...p, pts: p.pts.map(q => [q[0] - g.b.x, q[1] - g.b.y]) });
    const r = v => Math.round(v * 1e4) || 0, key = g.b.t + g.list.map(p => p.layer + (p.close ? 1 : 0) + (p.k === 'c' ? [r(p.c[0]), r(p.c[1]), r(p.r)] : p.pts.map(q => [r(q[0]), r(q[1])]))).join('|'); if (!blocks.has(key)) blocks.set(key, { name: `${g.b.t.toUpperCase().replace(/[^A-Z0-9]/g, '')}_${blocks.size + 1}`, list: g.list }); g.name = blocks.get(key).name;
  });
  const draw = (p, X, Y) => {
    if (p.k === 't') { const h = p.anchor === 'start' ? 0 : p.anchor === 'end' ? 2 : 1; add(0, 'TEXT', 8, p.layer, 10, X(p.at[0]), 20, Y(p.at[1]), 40, (p.h * 1000).toFixed(1), 1, text(p.text), 50, -(p.rot || 0), 72, h, 73, 2, 11, X(p.at[0]), 21, Y(p.at[1])); return; }
    if (p.pen === 'none') return;
    if (p.k === 'c') { add(0, 'CIRCLE', 8, p.layer, ...look(p), 10, X(p.c[0]), 20, Y(p.c[1]), 40, (p.r * 1000).toFixed(1)); return; }
    const pts = p.close ? [...p.pts, p.pts[0]] : p.pts;
    for (let i = 0; i + 1 < pts.length; i++) { const x1 = X(pts[i][0]), y1 = Y(pts[i][1]), x2 = X(pts[i + 1][0]), y2 = Y(pts[i + 1][1]); if (x1 !== x2 || y1 !== y2) add(0, 'LINE', 8, p.layer, ...look(p), 10, x1, 20, y1, 11, x2, 21, y2); }
  };
  add(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 2, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0', 0, 'LTYPE', 2, 'DASHED', 70, 0, 3, 'Dashed', 72, 65, 73, 2, 40, '300.0', 49, '200.0', 49, '-100.0', 0, 'ENDTAB', 0, 'TABLE', 2, 'LAYER', 70, names.length);
  names.forEach(n => add(0, 'LAYER', 2, n, 70, 0, 62, DT_STD.layers[n][0], 6, 'CONTINUOUS'));
  add(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS');
  blocks.forEach(b => { add(0, 'BLOCK', 8, '0', 2, b.name, 70, 0, 10, '0.0', 20, '0.0', 30, '0.0', 3, b.name, 1, ''); b.list.forEach(p => draw(p, v => (v * 1000).toFixed(1), v => (-v * 1000).toFixed(1))); add(0, 'ENDBLK', 8, '0'); });
  add(0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  groups.forEach(g => { if (g.name) add(0, 'INSERT', 8, 'F-FURN', 2, g.name, 10, X(g.b.x), 20, Y(g.b.y)); else g.list.forEach(p => draw(p, X, Y)); });
  add(0, 'ENDSEC', 0, 'EOF');
  return out.join('\n');
}
const Detail = {
  sheets: DT_SHEETS,
  toilets: dtToiletCount,                                // fittings the headcount asks for against those drawn
  build: dtBuild,
  svg: (plan, sheet, meta) => dtToSVG(dtBuild(plan, sheet, meta)),
  dxf: (plan, sheet, meta) => dtToDXF(dtBuild(plan, sheet, meta))
};
if (typeof window !== 'undefined') window.Detail = Detail;
