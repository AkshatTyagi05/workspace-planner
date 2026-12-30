/* PDF writer for the drawing sheets: vector lines and real text, one page per sheet at true paper size. Uses the jsPDF library the app already loads. */
const DT_RGB = c => { if (/^#[0-9a-f]{3}$/i.test(c)) c = '#' + [...c.slice(1)].map(q => q + q).join(''); return /^#[0-9a-f]{6}$/i.test(c) ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : [0, 0, 0]; };
const DT_PDF_TEXT = s => String(s).replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7e\u00a0-\u00ff]/g, '?');   // the built-in PDF fonts only hold Latin-1
function dtToPDF(sheets, jsPDF) {                        // sheets: results of Detail.build
  let doc = null; const n = v => Math.round(v * 1000) / 1000;
  sheets.forEach((d, si) => {
    const [W, H] = d.paper, v = d.view, s = W / v.w, X = x => n((x - v.x) * s), Y = y => n((y - v.y) * s);
    if (!doc) doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H], compress: true }); else doc.addPage([W, H], 'landscape');
    if (doc.outline && doc.outline.add) doc.outline.add(null, d.title || DT_SHEETS[d.sheet], { pageNumber: si + 1 });
    doc.setLineCap(0); doc.setLineJoin(0);
    d.prims.forEach(p => {
      const L = DT_STD.layers[p.layer] || DT_STD.layers['A-TEXT'];
      if (p.k === 't') {
        const mm = p.h * 1.35 * s, a = (p.rot || 0) * Math.PI / 180, text = DT_PDF_TEXT(p.text); if (!text || !(mm > 0)) return; doc.setFont('helvetica', p.bold ? 'bold' : 'normal'); doc.setFontSize(mm * 72 / 25.4);
        const w = doc.getTextWidth(text) * (p.anchor === 'start' ? 0 : p.anchor === 'end' ? 1 : 0.5), dn = mm * 0.36, x = X(p.at[0]) - w * Math.cos(a) - dn * Math.sin(a), y = Y(p.at[1]) - w * Math.sin(a) + dn * Math.cos(a), o = { angle: -(p.rot || 0) };
        if (p.halo) { doc.setDrawColor(255, 255, 255); doc.setLineWidth(n(mm * 0.3)); doc.setLineDashPattern([], 0); doc.text(text, x, y, { ...o, renderingMode: 'stroke' }); }
        doc.setTextColor(0, 0, 0); doc.text(text, x, y, { ...o, renderingMode: 'fill' }); return;
      }
      const fill = p.fill && p.fill !== 'none', line = p.pen !== 'none', how = fill ? line ? 'FD' : 'F' : 'S'; if (!fill && !line) return;
      if (line) { doc.setDrawColor(...DT_RGB(p.stroke || L[2])); doc.setLineWidth(DT_STD.pens[p.pen || L[1]] || 0.1); doc.setLineDashPattern(p.dash ? p.dash.split(' ').map(q => +q * 0.25) : [], 0); } if (fill) doc.setFillColor(...DT_RGB(p.fill));
      if (p.k === 'c') { doc.circle(X(p.c[0]), Y(p.c[1]), n(p.r * s), how); return; }
      const q = p.pts.map(e => [X(e[0]), Y(e[1])]); if (q.length < 2) return;
      if (q.length === 2 && !p.close) doc.line(q[0][0], q[0][1], q[1][0], q[1][1]); else doc.lines(q.slice(1).map((e, i) => [n(e[0] - q[i][0]), n(e[1] - q[i][1])]), q[0][0], q[0][1], [1, 1], how, !!p.close);
    });
  });
  return doc;
}
Detail.pdf = (plan, sheet, meta, jsPDF) => dtToPDF([dtBuild(plan, sheet, meta)], jsPDF || window.jspdf.jsPDF);
Detail.pdfOf = (sheets, jsPDF) => dtToPDF(sheets, jsPDF || window.jspdf.jsPDF);
