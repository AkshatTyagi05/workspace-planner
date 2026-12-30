/* ============================================================
   Workspace Planner — exports (PDF, DXF, CSV)
   ============================================================ */
const ascii = s => String(s ?? '')
  .replace(/[×]/g, 'x').replace(/[–—]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/m²/g, 'sqm').replace(/ft²/g, 'sqft')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/é/g, 'e').replace(/°/g, ' deg').replace(/→/g, '->').replace(/·/g, '-').replace(/[^\x20-\x7E]/g, '');
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

const isEntrance = d => d.kind === 'entry' || d.kind === 'vestibule' || d.kind === 'service';
const entranceMark = (plan, r) => typeof archEntranceMark === 'function' ? archEntranceMark(plan, r) : plan.ent;

/* ---------------- PDF ---------------- */
/* floors: every floor of the building ({ id, name, kind, plan }); adds a layout sheet and a BOQ per floor and a sheet with the checks between them */
function exportPDF(plan, S, floors) {
  const OT = v => (v === ((S.arch && S.arch.variant) || 'balanced') && plan.arch && plan.arch.cfg && plan.arch.cfg.variant === v) ? plan : OPT.plans[v];
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  const pr = plan.prog, P = pr.P, b = plan.bb, unitFt = S.unit === 'ft';
  const A = a => unitFt ? `${Math.round(a * 10.7639).toLocaleString()} sqft` : `${Math.round(a).toLocaleString()} sqm`;
  const dateStr = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

  // ---- Sheet 1: layout (A3 landscape) ----
  const layoutSheet = (plan, S) => {
  const pr = plan.prog, P = pr.P, b = plan.bb, fb = plan.floorKind ? floorBox(plan) : b;
  const PW = 420, PH = 297, M = 12, TB = 95;            // title block width
  const areaW = PW - 2 * M - TB - 6, areaH = PH - 2 * M - 14;
  const scales = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000];
  const scale = scales.find(s => fb.w * 1000 / s <= areaW && fb.h * 1000 / s <= areaH) || 2000;
  const k = 1000 / scale;                                // mm per metre
  const ox = M + (areaW - fb.w * k) / 2 - fb.x * k, oy = M + 4 + (areaH - fb.h * k) / 2 - fb.y * k;
  const X = x => ox + x * k, Y = y => oy + y * k;

  doc.setLineWidth(0.5); doc.setDrawColor(27, 36, 48); doc.rect(M - 4, M - 4, PW - 2 * M + 8, PH - 2 * M + 8);
  const shapes = plan.floorKind ? floorShapes(plan) : [], drawShapes = l => l.forEach(s => {   // site, parapet, bulkhead, pergola
    if (s.text != null) { doc.setFont('helvetica', 'bold'); doc.setFontSize(clamp(s.size * k * 2.4, 4.5, 8)); doc.setTextColor(...hexRGB(s.color)); doc.text(ascii(s.text), X(s.at[0]), Y(s.at[1]), { align: 'center', baseline: 'middle', angle: s.rot ? 90 : 0 }); return; }
    doc.setDrawColor(...hexRGB(s.color)); doc.setLineWidth(Math.max(0.15, s.w * k)); if (s.dash) doc.setLineDashPattern([1.4, 0.8], 0);
    if (s.fill) { doc.setFillColor(...hexRGB(s.fill)); const r = bbox(s.pts); doc.rect(X(r.x), Y(r.y), r.w * k, r.h * k, 'FD'); }
    else for (let i = 0; i + (s.closed ? 0 : 1) < s.pts.length; i++) { const q = s.pts[(i + 1) % s.pts.length]; doc.line(X(s.pts[i][0]), Y(s.pts[i][1]), X(q[0]), Y(q[1])); }
    doc.setLineDashPattern([], 0);
  });
  drawShapes(shapes.filter(s => s.fill));
  // corridors
  doc.setFillColor(244, 245, 247);
  plan.corridors.forEach(c => doc.rect(X(c.x), Y(c.y), c.w * k, c.h * k, 'F'));
  // zones
  plan.zones.forEach(z => {
    const r = z.rect;
    if (z.zid === 'SPARE') { doc.setFillColor(250, 250, 250); doc.setDrawColor(200, 205, 212); doc.setLineWidth(0.15); doc.setLineDashPattern([1, 0.8], 0); doc.rect(X(r.x), Y(r.y), r.w * k, r.h * k, 'FD'); doc.setLineDashPattern([], 0); return; }
    const col = CATS[z.cat] || { c: '#F3F4F6', s: '#9AA3AD' };
    doc.setFillColor(...hexRGB(col.c));
    if (z.enclosed) { doc.setDrawColor(43, 52, 64); doc.setLineWidth(Math.max(0.35, 0.12 * k)); doc.rect(X(r.x), Y(r.y), r.w * k, r.h * k, 'FD'); }
    else { doc.setDrawColor(...hexRGB(col.s)); doc.setLineWidth(0.2); doc.setLineDashPattern([1.2, 0.8], 0); doc.rect(X(r.x), Y(r.y), r.w * k, r.h * k, 'FD'); doc.setLineDashPattern([], 0); }
  });
  // furniture
  doc.setDrawColor(89, 99, 110); doc.setLineWidth(0.08);
  plan.zones.forEach(z => (z.furn || []).forEach(f => {
    if (f.sh === 'c') { doc.setFillColor(255, 255, 255); doc.circle(X(f.cx), Y(f.cy), f.r * k, 'FD'); }
    else {
      if (f.t === 'screen') doc.setFillColor(89, 99, 110); else if (/pod/.test(f.t)) doc.setFillColor(232, 238, 247); else doc.setFillColor(255, 255, 255);
      if (f.sh === 'rr') doc.roundedRect(X(f.x), Y(f.y), f.w * k, f.h * k, Math.min(f.w, f.h) * k / 2, Math.min(f.w, f.h) * k / 2, 'FD');
      else doc.rect(X(f.x), Y(f.y), f.w * k, f.h * k, 'FD');
    }
  }));
  // architectural layer: balconies, door openings + swings (only when present)
  const AR = plan.arch;
  if (AR) {
    (AR.envelope && AR.envelope.balconies || []).forEach(bl => {
      doc.setFillColor(238, 243, 232); doc.setDrawColor(91, 127, 58); doc.setLineWidth(0.15); doc.rect(X(bl.rect.x), Y(bl.rect.y), bl.rect.w * k, bl.rect.h * k, 'FD');
      doc.setDrawColor(63, 95, 40); doc.setLineWidth(bl.rail === 'parapet' ? 0.6 : 0.35);
      for (let i = 0; i + 1 < bl.railPts.length; i++) doc.line(X(bl.railPts[i][0]), Y(bl.railPts[i][1]), X(bl.railPts[i + 1][0]), Y(bl.railPts[i + 1][1]));
    });
    (AR.doors || []).forEach(d => {
      if (d.missing || typeof archDoorShapes !== 'function') return;
      const sh = archDoorShapes(d), col = d.kind === 'exit' || d.fire ? [46, 139, 87] : isEntrance(d) ? [31, 95, 191] : [43, 52, 64];
      if (d.kind !== 'opening') { doc.setDrawColor(255, 255, 255); doc.setLineWidth(Math.max(0.5, 0.14 * k)); doc.line(X(sh.gap[0]), Y(sh.gap[1]), X(sh.gap[2]), Y(sh.gap[3])); }
      doc.setDrawColor(...col); doc.setLineWidth(0.12);
      sh.leaves.forEach(l => doc.line(X(l[0]), Y(l[1]), X(l[2]), Y(l[3])));
      sh.leaves.forEach(l => {                                   // swing arc as a polyline (jsPDF has no arc primitive)
        const r = Math.hypot(l[2] - l[0], l[3] - l[1]), a1 = Math.atan2(l[3] - l[1], l[2] - l[0]);
        const e = d.leaves === 2 ? [(d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2] : (d.hingeEnd ? [d.x1, d.y1] : [d.x2, d.y2]);
        let a0 = Math.atan2(e[1] - l[1], e[0] - l[0]), da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        doc.setLineDashPattern([0.6, 0.4], 0);
        for (let i = 0; i < 8; i++) { const p = a0 + da * i / 8, q = a0 + da * (i + 1) / 8; doc.line(X(l[0] + r * Math.cos(p)), Y(l[1] + r * Math.sin(p)), X(l[0] + r * Math.cos(q)), Y(l[1] + r * Math.sin(q))); }
        doc.setLineDashPattern([], 0);
      });
      if (sh.slide) sh.slide.concat(sh.pocket || []).forEach(l => doc.line(X(l[0]), Y(l[1]), X(l[2]), Y(l[3])));
    });
  }
  // exclusions (typed)
  plan.cores.forEach(c => {
    const t = EXCL[c.type] || EXCL.core;
    doc.setFillColor(...hexRGB(t.c)); doc.setDrawColor(...hexRGB(t.k)); doc.setLineWidth(0.4); doc.rect(X(c.x), Y(c.y), c.w * k, c.h * k, 'FD');
    doc.setLineWidth(0.1);
    if (c.type === 'lift' || c.type === 'shaft' || c.type === 'core') { doc.line(X(c.x), Y(c.y), X(c.x + c.w), Y(c.y + c.h)); doc.line(X(c.x + c.w), Y(c.y), X(c.x), Y(c.y + c.h)); }
    if (c.type === 'stair') { const hz = c.w >= c.h; for (let s = 0.3; s < (hz ? c.w : c.h) - 0.05; s += 0.3) hz ? doc.line(X(c.x + s), Y(c.y), X(c.x + s), Y(c.y + c.h)) : doc.line(X(c.x), Y(c.y + s), X(c.x + c.w), Y(c.y + s)); }
    const fs = Math.max(4, Math.min(8, c.w * k / (t.s.length * 0.45), c.h * k / 1.6));
    doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); doc.setTextColor(...hexRGB(t.k)); doc.text(t.s, X(c.x + c.w / 2), Y(c.y + c.h / 2), { align: 'center', baseline: 'middle' });
  });
  // structural columns
  doc.setFillColor(43, 52, 64);
  (plan.cols || []).forEach(c => c.shape === 'circ' ? doc.circle(X(c.x), Y(c.y), c.w / 2 * k, 'F') : doc.rect(X(c.x - c.w / 2), Y(c.y - c.d / 2), c.w * k, c.d * k, 'F'));
  // outline
  doc.setDrawColor(27, 36, 48); doc.setLineWidth(0.9);
  plan.pts.forEach((p, i) => { const q = plan.pts[(i + 1) % plan.pts.length]; doc.line(X(p[0]), Y(p[1]), X(q[0]), Y(q[1])); });
  drawShapes(shapes.filter(s => !s.fill));
  // entrance: the foyer walls and the opening in the outline are drawn over it
  if (AR) {
    const LY = archLayers(plan).openings, ln = (l, w) => { doc.setLineWidth(w); doc.line(X(l.x1), Y(l.y1), X(l.x2), Y(l.y2)); };
    if (LY.foyer) { doc.setFillColor(...(LY.foyer.kind === 'recess' ? [255, 255, 255] : [232, 240, 251])); doc.rect(X(LY.foyer.x), Y(LY.foyer.y), LY.foyer.w * k, LY.foyer.h * k, 'F'); }
    doc.setDrawColor(255, 255, 255); arMouth(plan).forEach(l => ln(l, 1.1)); LY.entrance.filter(d => d.kind !== 'vestibule' && !(LY.foyer && LY.foyer.kind === 'recess' && d.kind === 'entry')).forEach(d => ln(d, 1.1));
    doc.setDrawColor(27, 36, 48); LY.foyerWalls.forEach(l => ln(l, Math.max(0.35, 0.12 * k)));
    doc.setDrawColor(31, 95, 191); LY.entrance.forEach(d => { const s = archDoorShapes(d); s.leaves.concat(s.slide || []).forEach(l => ln({ x1: l[0], y1: l[1], x2: l[2], y2: l[3] }, 0.25)); });
  }
  // labels
  doc.setTextColor(27, 36, 48);
  plan.zones.forEach(z => {
    const r = z.rect, wmm = r.w * k, hmm = r.h * k; if (wmm < 6 || hmm < 4) return;
    const vertical = hmm > wmm * 1.6 && wmm < 14;
    const fs = Math.max(4.5, Math.min(9, Math.min(wmm, hmm) / (vertical ? 2.2 : 3.2)));
    const cx = X(r.x + r.w / 2), cy = Y(r.y + r.h / 2), a = r.w * r.h;
    const sub = z.zid === 'Z-01' ? `${z.placedN} desks | ${A(a)}` : (['Z-06', 'Z-07', 'Z-08', 'Z-12', 'Z-13'].includes(z.zid) ? `${z.placedN} seats | ${A(a)}` : A(a));
    const opts = { align: 'center', baseline: 'middle', angle: vertical ? 90 : 0 };
    doc.setFont('helvetica', 'bold'); doc.setFontSize(fs);
    if (vertical) { doc.text(ascii(z.label), cx - fs * 0.15, cy, opts); doc.setFont('helvetica', 'normal'); doc.setFontSize(fs * 0.8); doc.text(ascii(sub), cx + fs * 0.35, cy, opts); }
    else { doc.text(ascii(z.label), cx, cy - fs * 0.2, opts); doc.setFont('helvetica', 'normal'); doc.setFontSize(fs * 0.8); doc.text(ascii(sub), cx, cy + fs * 0.32, opts); }
  });
  // entrance
  if (plan.floorKind !== 'terrace') { const e = AR ? entranceMark(plan, 3 / k) : plan.ent; doc.setFillColor(31, 95, 191); doc.circle(X(e[0]), Y(e[1]), 3, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('E', X(e[0]), Y(e[1]), { align: 'center', baseline: 'middle' }); }
  // overall dimensions
  doc.setTextColor(94, 107, 122); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setDrawColor(94, 107, 122); doc.setLineWidth(0.15);
  const dimY = Y(b.y) - 5, dimX = X(b.x) - 5, Lstr = v => unitFt ? `${(v / 0.3048).toFixed(1)} ft` : `${v.toFixed(2)} m`;
  doc.line(X(b.x), dimY, X(b.x + b.w), dimY); doc.line(X(b.x), dimY - 1.5, X(b.x), dimY + 1.5); doc.line(X(b.x + b.w), dimY - 1.5, X(b.x + b.w), dimY + 1.5);
  doc.text(Lstr(b.w), X(b.x + b.w / 2), dimY - 1.5, { align: 'center' });
  doc.line(dimX, Y(b.y), dimX, Y(b.y + b.h)); doc.line(dimX - 1.5, Y(b.y), dimX + 1.5, Y(b.y)); doc.line(dimX - 1.5, Y(b.y + b.h), dimX + 1.5, Y(b.y + b.h));
  doc.text(Lstr(b.h), dimX - 1.5, Y(b.y + b.h / 2), { align: 'center', angle: 90 });
  // scale bar
  const sbY = PH - M - 4, sbX = M + 4, seg = scale <= 100 ? 1 : scale <= 250 ? 2 : scale <= 500 ? 5 : 10;
  for (let i = 0; i < 5; i++) { doc.setFillColor(i % 2 ? 255 : 27, i % 2 ? 255 : 36, i % 2 ? 255 : 48); doc.setDrawColor(27, 36, 48); doc.rect(sbX + i * seg * k, sbY, seg * k, 1.6, 'FD'); }
  doc.setTextColor(27, 36, 48); doc.setFontSize(7);
  for (let i = 0; i <= 5; i++) doc.text(`${i * seg}`, sbX + i * seg * k, sbY - 1, { align: 'center' });
  doc.text(`m   Scale 1:${scale} @ A3`, sbX + 5 * seg * k + 3, sbY + 1.4);

  // title block
  const tx = PW - M - TB, ty = M;
  doc.setDrawColor(27, 36, 48); doc.setLineWidth(0.4); doc.line(tx - 3, M - 4, tx - 3, PH - M + 4);
  doc.setTextColor(31, 95, 191); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('WORKSPACE PLANNING LAYOUT', tx, ty + 4);
  doc.setTextColor(27, 36, 48); doc.setFontSize(15); doc.text(doc.splitTextToSize(ascii(S.project.name), TB - 4), tx, ty + 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(94, 107, 122);
  doc.text(`${dateStr}  |  Concept layout - not for construction`, tx, ty + 24);
  const kv = [
    ['Planned headcount', `${P.hc}`], ['Work style', STYLES[S.profile.style].label], ['Workstations', `${plan.desksPlaced} of ${plan.desksReq}`],
    ['Desk-sharing ratio', `${S.profile.sharing}`], ['Workstation size', `${S.profile.deskW * 1000} x ${S.profile.deskD * 1000} mm`],
    ['Gross floor area', A(pr.area.gross)], ['Usable area', `${A(pr.usable)} (${Math.round(pr.area.eff * 100)}%)`], ['Program (gross)', A(pr.gross)], ['Area per person', unitFt ? `${Math.round(pr.densityAvail * 10.7639)} sqft` : `${pr.densityAvail.toFixed(1)} sqm`],
    ['Benchmark', ascii(BENCH.find(x => x.id === S.profile.region).name)]
  ];
  let yy = ty + 32; doc.setFontSize(8.5);
  kv.forEach(([a, v]) => { doc.setTextColor(94, 107, 122); doc.text(a, tx, yy); doc.setTextColor(27, 36, 48); doc.setFont('helvetica', 'bold'); doc.text(doc.splitTextToSize(v, 46)[0], tx + TB - 4, yy, { align: 'right' }); doc.setFont('helvetica', 'normal'); yy += 5.6; });
  // legend
  yy += 4; doc.setFont('helvetica', 'bold'); doc.setTextColor(27, 36, 48); doc.text('LEGEND', tx, yy); yy += 5; doc.setFont('helvetica', 'normal');
  const counts = {}; plan.zones.forEach(z => { if (z.zid !== 'SPARE') counts[z.zid] = (counts[z.zid] || 0) + z.rect.w * z.rect.h; });
  ZONES.filter(z => counts[z.id]).forEach(z => {
    if (yy > PH - M - 26) return;
    doc.setFillColor(...hexRGB(CATS[z.cat].c)); doc.setDrawColor(...hexRGB(CATS[z.cat].s)); doc.setLineWidth(0.2); doc.rect(tx, yy - 2.6, 4, 3, 'FD');
    doc.setTextColor(27, 36, 48); doc.setFontSize(7.5); doc.text(ascii(`${z.id}  ${z.short}`), tx + 6, yy); doc.setTextColor(94, 107, 122); doc.text(A(counts[z.id]), tx + TB - 4, yy, { align: 'right' }); yy += 4.4;
  });
  doc.setTextColor(27, 36, 48);
  [...new Set(plan.cores.map(c => EXCL[c.type] ? c.type : 'core'))].forEach(t => { if (yy > PH - M - 18) return; doc.setFillColor(...hexRGB(EXCL[t].c)); doc.setDrawColor(...hexRGB(EXCL[t].k)); doc.rect(tx, yy - 2.6, 4, 3, 'FD'); doc.text(ascii(EXCL[t].n) + ' (excluded)', tx + 6, yy); yy += 4.4; });
  if ((plan.cols || []).length) { doc.setFillColor(43, 52, 64); doc.rect(tx + 1, yy - 2.1, 2, 2, 'F'); doc.text(`Structural column (${plan.cols.length})`, tx + 6, yy); yy += 4.4; }
  doc.setFillColor(244, 245, 247); doc.rect(tx, yy - 2.6, 4, 3, 'F'); doc.text('Corridor / primary circulation', tx + 6, yy);
  if (AR && yy <= PH - M - 22) { yy += 4.4; doc.setDrawColor(43, 52, 64); doc.setLineWidth(0.2); doc.line(tx, yy, tx + 4, yy); doc.line(tx, yy, tx, yy - 3); doc.text('Door + swing (green = fire exit, blue = entrance)', tx + 6, yy); }
  if (AR && (AR.envelope.balconies || []).length && yy <= PH - M - 18) { yy += 4.4; doc.setFillColor(238, 243, 232); doc.setDrawColor(91, 127, 58); doc.rect(tx, yy - 2.6, 4, 3, 'FD'); doc.text('Balcony / terrace (outside usable area)', tx + 6, yy); }
  doc.setFontSize(7); doc.setTextColor(94, 107, 122);
  doc.text(doc.splitTextToSize('Solid outline = enclosed room. Dashed outline = open zone. Verify against site survey, fire egress and local codes.', TB - 4), tx, PH - M - 6);
  };
  const multi = floors && floors.length > 1, named = f => ({ ...S, project: { ...S.project, name: `${S.project.name || 'Workspace'} - ${f.name}` } });
  if (multi) floors.forEach((f, i) => { if (i) doc.addPage('a3', 'landscape'); layoutSheet(f.plan, { ...named(f), profile: { ...S.profile, ...flPeopleOf(S, floorList(S).find(x => x.id === f.id)) } }); }); else layoutSheet(plan, S);
  const AR = plan.arch, open = multi ? floors.find(f => f.plan === plan) : null;

  // ---- Sheet 2: summary & benchmarks (A4 portrait) ----
  doc.addPage('a4', 'portrait');
  const head = (t, sub) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(27, 36, 48); doc.text(t, 14, 18); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(94, 107, 122); doc.text(ascii(sub), 14, 24); };
  const th = { fillColor: [31, 95, 191], textColor: 255, fontStyle: 'bold' };
  if (multi) {
    const r = floorStackReport(floors);
    head('Floors of the Building', `${S.project.name}  |  ${dateStr}`);
    doc.autoTable({ startY: 30, head: [['Level', 'Floor', 'Kind', 'Desks', 'Rooms', 'Stairs / lifts reached', 'Issues']], headStyles: th, styles: { fontSize: 9 }, body: floors.map((f, i) => [f.level, ascii(f.name), FLOOR_KINDS[f.kind], f.plan.desksPlaced, f.plan.zones.filter(z => z.enclosed).length, `${r.floors[i].stairs} / ${r.floors[i].lifts}`, r.errors.filter(e => e.floor === f.id).length]) });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(27, 36, 48); doc.text('Checks between floors', 14, doc.lastAutoTable.finalY + 12);
    const rows = [...r.errors.map(e => ['Error', ascii(e.msg)]), ...r.warnings.map(e => ['Note', ascii(e.msg)])];
    doc.autoTable({ startY: doc.lastAutoTable.finalY + 16, head: [['Severity', 'Detail']], headStyles: th, styles: { fontSize: 8 }, columnStyles: { 0: { cellWidth: 20 } }, body: rows.length ? rows : [['OK', 'Stairs and lifts line up and every floor is reached from the ground entrance.']] });
    doc.addPage('a4', 'portrait');
  }
  head('Workspace Planning Summary', `${S.project.name}${open ? ' - ' + open.name : ''}  |  ${dateStr}`);
  const bm = BENCH.find(x => x.id === S.profile.region);
  const status = pr.densityProg < bm.lo ? 'Denser than benchmark' : pr.densityProg > bm.hi ? 'More generous than benchmark' : 'Within benchmark';
  doc.autoTable({ startY: 30, head: [['Metric', 'Value', 'Benchmark / note']], headStyles: th, styles: { fontSize: 9 }, body: [
    ['Headcount today / planned', `${S.profile.hc} / ${P.hc}`, `${S.profile.growth}% growth buffer`],
    ['Work style', STYLES[S.profile.style].label, ascii(STYLES[S.profile.style].desc)],
    ['Workstations (required / placed)', `${plan.desksReq} / ${plan.desksPlaced}`, `Sharing ratio ${S.profile.sharing} (hybrid norm 0.6-0.8)`],
    ['Gross floor area', A(pr.area.gross), ''],
    ['Less exclusions + columns', A(pr.area.exclTotal + pr.area.colTotal), `${S.floor.cores.length} exclusion areas, ${pr.area.colQty} columns`],
    ['Usable floor area', A(pr.usable), `Floor-plate efficiency ${Math.round(pr.area.eff * 100)}% (typical 80-88%)`],
    ['Net program area', A(pr.net), ''],
    ['Gross program (incl. circulation)', A(pr.gross), `${S.profile.circ}% circulation (norm 25-40%)`],
    ['Space utilisation', `${Math.round(pr.fit * 100)}%`, pr.fit <= 1 ? 'Fits floor plate' : 'Over capacity'],
    ['Program area per person', unitFt ? `${Math.round(pr.densityProg * 10.7639)} sqft` : `${pr.densityProg.toFixed(1)} sqm`, `${ascii(bm.name)}: ${bm.lo}-${bm.hi} sqm (${status})`],
    ['Meeting seats per 100 people', `${Math.round(pr.meetSeats / P.hc * 100)}`, 'Hybrid norm 25-40'],
    ['Collaboration : focus area', `${Math.round(pr.collabArea / (pr.collabArea + pr.focusArea || 1) * 100)} : ${Math.round(pr.focusArea / (pr.collabArea + pr.focusArea || 1) * 100)}`, '40:60 traditional -> 60:40 agile']
  ] });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(27, 36, 48);
  doc.text('Global benchmarks - usable area per person', 14, doc.lastAutoTable.finalY + 12);
  doc.autoTable({ startY: doc.lastAutoTable.finalY + 16, head: [['Region', 'Range (sqm)', 'Typical (sqm)', 'Typical (sqft)', 'Typical desk']], headStyles: th, styles: { fontSize: 9 },
    body: BENCH.map(x => [ascii(x.name), `${x.lo} - ${x.hi}`, x.typ, Math.round(x.typ * 10.7639), `${x.desk[0] * 1000} x ${x.desk[1] * 1000}`]),
    didParseCell: d => { if (d.section === 'body' && BENCH[d.row.index].id === S.profile.region) d.cell.styles.fillColor = [230, 238, 251]; } });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
  doc.text('Best-practice planning metrics', 14, doc.lastAutoTable.finalY + 12);
  doc.autoTable({ startY: doc.lastAutoTable.finalY + 16, head: [['Metric', 'Benchmark', 'Notes']], headStyles: th, styles: { fontSize: 8.5 }, body: PRACTICES.map(r => r.map(ascii)) });
  doc.setFontSize(7.5); doc.setTextColor(94, 107, 122);
  doc.text('Benchmarks are indicative, compiled from public industry guidance (BCO, JLL, CBRE, Cushman & Wakefield, Knight Frank, BIFMA/EN). Validate locally.', 14, 290);

  // ---- Sheet 3: space program ----
  doc.addPage('a4', 'portrait');
  head('Space Program', 'Net areas by zone, consolidated from the Workspace Furniture Requirements Matrix');
  const body = pr.rows.filter(r => r.on).map(r => [r.z.id, ascii(r.z.name), ascii(r.z.cat), r.qty, r.seats || '', A(r.unit), A(r.area), `${(r.area / pr.net * 100).toFixed(1)}%`]);
  body.push(['', 'Net program', '', '', '', '', A(pr.net), '100%'], ['', `Circulation (${S.profile.circ}%)`, '', '', '', '', A(pr.circ), ''], ['', 'Gross required', '', '', '', '', A(pr.gross), ''], ['', 'Usable available', '', '', '', '', A(pr.usable), '']);
  doc.autoTable({ startY: 30, head: [['Zone', 'Area', 'Category', 'Qty', 'Seats', 'Size each', 'Net area', '%']], headStyles: th, styles: { fontSize: 8.5 },
    columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
    didParseCell: d => { if (d.section === 'body' && d.row.index >= body.length - 4) d.cell.styles.fontStyle = 'bold'; } });
  // area statement: gross -> exclusions -> columns -> usable
  const st = pr.area, pc = a => st.gross ? `${(a / st.gross * 100).toFixed(1)}%` : '';
  const A2 = a => unitFt ? `${(a * 10.7639).toFixed(1)} sqft` : `${a.toFixed(2)} sqm`;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(27, 36, 48);
  doc.text('Area statement - exclusions from usable area', 14, doc.lastAutoTable.finalY + 12);
  const sb = [['Gross floor area', '', '', A(st.gross), '100%']];
  st.exclRows.forEach(r => sb.push([ascii(r.name), r.n, '', A(r.area), pc(r.area)]));
  st.colRows.filter(r => r.qty).forEach(r => sb.push([ascii(`Columns ${r.tag} - ${r.mat}, ${r.shape === 'circ' ? 'circular dia ' + Math.round(r.w * 1000) : 'rectangular ' + Math.round(r.w * 1000) + ' x ' + Math.round(r.d * 1000)} mm, ${COL_PLACE[r.place]}`), r.qty, A2(r.each), A2(r.area), pc(r.area)]));
  sb.push(['Total excluded', '', '', A(st.exclTotal + st.colTotal), pc(st.exclTotal + st.colTotal)], ['Net usable area', '', '', A(st.usable), pc(st.usable)]);
  doc.autoTable({ startY: doc.lastAutoTable.finalY + 16, head: [['Item', 'Qty', 'Each', 'Area', '% of gross']], headStyles: th, styles: { fontSize: 8.5 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } }, body: sb,
    didParseCell: d => { if (d.section === 'body' && (d.row.index === 0 || d.row.index >= sb.length - 2)) d.cell.styles.fontStyle = 'bold'; } });

  // ---- Sheet 4+: furniture BOQ ----
  doc.addPage('a4', 'portrait');
  head(`Furniture Bill of Quantities${open ? ' - ' + ascii(open.name) : ''}`, 'Counted from the generated layout; product lines mapped from the requirements matrix');
  const items = boq(plan), boqRows = items => { const rows = [];
  let cur = '';
  items.forEach(i => {
    if (i.zid !== cur) { cur = i.zid; const z = ZONES.find(x => x.id === cur) || BOQ_OTHER; rows.push([{ content: ascii(`${cur}  ${z.name}`), colSpan: 3, styles: { fillColor: [238, 241, 245], fontStyle: 'bold' } }]); }
    rows.push([ascii(i.name), `${i.dims} mm`, { content: i.qty, styles: { halign: 'right' } }]);
  });
  return rows; }, rows = boqRows(items);
  doc.autoTable({ startY: 30, head: [['Product', 'Nominal size', 'Qty']], headStyles: th, styles: { fontSize: 8.5 }, body: rows });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(27, 36, 48);
  doc.text('Zone specifications', 14, doc.lastAutoTable.finalY + 12);
  const used = [...new Set(items.map(i => i.zid))];
  doc.autoTable({ startY: doc.lastAutoTable.finalY + 16, head: [['Zone', 'Product lines', 'Key dimensions & specifications']], headStyles: th, styles: { fontSize: 7.5, cellPadding: 1.6 },
    columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 70 } },
    body: ZONES.filter(z => used.includes(z.id)).map(z => [ascii(`${z.id} ${z.name}`), ascii(z.prod.map(p => '- ' + p).join('\n')), ascii(z.spec)]) });

  if (multi) floors.filter(f => f !== open).forEach(f => {
    const l = boq(f.plan); if (!l.length) return; doc.addPage('a4', 'portrait'); head(`Furniture Bill of Quantities - ${ascii(f.name)}`, 'Counted from the generated layout of this floor');
    doc.autoTable({ startY: 30, head: [['Product', 'Nominal size', 'Qty']], headStyles: th, styles: { fontSize: 8.5 }, body: boqRows(l) });
  });

  // ---- Architectural checks & metrics (when the architectural layer ran) ----
  if (AR && AR.diag && AR.metrics) {
    doc.addPage('a4', 'portrait');
    const m = AR.metrics, preset = (typeof CODE_PRESETS !== 'undefined' && CODE_PRESETS[AR.cfg.code]) ? CODE_PRESETS[AR.cfg.code].label : AR.cfg.code;
    head('Architectural Checks & Metrics', `Layout variant: ${(typeof LAYOUT_VARIANTS !== 'undefined' && LAYOUT_VARIANTS[AR.cfg.variant] || {}).label || AR.cfg.variant}  |  Code preset: ${preset}`);
    doc.autoTable({ startY: 30, head: [['Metric', 'Value']], headStyles: th, styles: { fontSize: 9 }, columnStyles: { 1: { halign: 'right' } }, body: [
      ['Gross floor area', A(m.gross_m2)], ['Usable area', A(m.usable_m2)], ['Net usable (usable - primary circulation)', A(m.net_usable_m2)],
      ['Primary circulation (corridors)', `${A(m.circulation.primary_m2)} (${m.circulation.primary_pct}%)`], ['Secondary circulation (desk aisles, est.)', A(m.circulation.secondary_m2)],
      ['Circulation total / usable', `${m.circulation.pct_of_usable}%`], ['Balconies / terraces', `${m.balcony.count} | ${A(m.balcony.m2)} (${m.balcony.pct_of_gross}% of gross)`],
      ['Seats: desks / meeting / training / cafe / lounge', `${m.seats.desks} / ${m.seats.meeting} / ${m.seats.training} / ${m.seats.cafe} / ${m.seats.lounge}`],
      ['Doors (all kinds)', `${m.doors.total}  (${Object.entries(m.doors.by_kind).map(([a, b]) => `${a} ${b}`).join(', ')})`],
      ['Exits | longest travel to an exit', `${m.egress.exits} | ${m.egress.max_travel_m} m${m.egress.limit_m ? ` (limit ${m.egress.limit_m} m)` : ''}`],
      ['Power / data points (est.)', `${m.power_data.total}`], ['Furniture items | BOQ lines', `${m.furniture.items} | ${m.furniture.boq_lines}`]
    ].map(r => r.map(ascii)) });
    const rows = [...AR.diag.errors, ...AR.diag.warnings, ...AR.diag.info].slice(0, 80).map(e => [e.sev === 'error' ? 'Error' : e.sev === 'warning' ? 'Warning' : 'Info', ascii(e.code.replace(/_/g, ' ')), ascii(e.msg)]);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(27, 36, 48);
    doc.text(`Checks: ${AR.diag.counts.errors} errors, ${AR.diag.counts.warnings} warnings`, 14, doc.lastAutoTable.finalY + 12);
    doc.autoTable({ startY: doc.lastAutoTable.finalY + 16, head: [['Severity', 'Check', 'Detail']], headStyles: th, styles: { fontSize: 7.5, cellPadding: 1.4 }, columnStyles: { 0: { cellWidth: 18 }, 1: { cellWidth: 34 } },
      body: rows.length ? rows : [['OK', 'all checks', 'No errors or warnings.']],
      didParseCell: d => { if (d.section === 'body' && d.column.index === 0) d.cell.styles.textColor = d.cell.raw === 'Error' ? [192, 57, 43] : d.cell.raw === 'Warning' ? [166, 120, 0] : [94, 107, 122]; } });
  }

  // ---- Layout options compared (when Step 5 has generated them) ----
  const OL = typeof OPT !== 'undefined' && OPT.plans && typeof OPTION_VARIANTS !== 'undefined' ? OPTION_VARIANTS.filter(v => OPT.plans[v]) : [];
  if (OL.length >= 2) {
    doc.addPage('a4', 'landscape');
    const cur = (S.arch && S.arch.variant) || 'balanced';
    head('Layout Options', `${OL.length} layouts generated from the same inputs. In use: ${(LAYOUT_VARIANTS[cur] || {}).label || cur}.`);
    const cw = (297 - 28 - 2 * 8) / 3, ch = 58;
    OL.forEach((v, n) => {
      const i = n % 6; if (n && !i) { doc.addPage('a4', 'landscape'); head('Layout Options (continued)', `${OL.length} layouts generated from the same inputs.`); }   // six to a sheet
      const p = OT(v), V = LAYOUT_VARIANTS[v] || { label: v }, cx = 14 + (i % 3) * (cw + 8), cy = 32 + Math.floor(i / 3) * (ch + 26);
      const b = p.bb, kk = Math.min(cw / b.w, (ch - 4) / b.h), ox = cx + (cw - b.w * kk) / 2, oy = cy + (ch - 4 - b.h * kk) / 2;
      const Xo = x => ox + (x - b.x) * kk, Yo = y => oy + (y - b.y) * kk;
      doc.setDrawColor(v === cur ? 31 : 226, v === cur ? 95 : 230, v === cur ? 191 : 235); doc.setLineWidth(v === cur ? 0.6 : 0.2); doc.rect(cx - 2, cy - 2, cw + 4, ch + 22);
      doc.setFillColor(221, 226, 232); p.corridors.forEach(c => doc.rect(Xo(c.x), Yo(c.y), c.w * kk, c.h * kk, 'F'));
      p.zones.forEach(z => { if (z.zid === 'SPARE' || !CATS[z.cat]) return; doc.setFillColor(...hexRGB(CATS[z.cat].c)); doc.setDrawColor(...(z.enclosed ? [43, 52, 64] : hexRGB(CATS[z.cat].s))); doc.setLineWidth(z.enclosed ? 0.15 : 0.08); doc.rect(Xo(z.rect.x), Yo(z.rect.y), z.rect.w * kk, z.rect.h * kk, 'FD'); });
      doc.setFillColor(89, 99, 110); p.cores.forEach(c => doc.rect(Xo(c.x), Yo(c.y), c.w * kk, c.h * kk, 'F'));
      doc.setDrawColor(27, 36, 48); doc.setLineWidth(0.4); for (let j = 0; j < p.pts.length; j++) { const q = p.pts[j], r = p.pts[(j + 1) % p.pts.length]; doc.line(Xo(q[0]), Yo(q[1]), Xo(r[0]), Yo(r[1])); }
      doc.setDrawColor(31, 95, 191); doc.setLineWidth(1.1); (p.arch && p.arch.doors || []).filter(d => d.kind === 'entry' || d.kind === 'service').forEach(d => doc.line(Xo(d.x1), Yo(d.y1), Xo(d.x2), Yo(d.y2)));
      const m = p.arch && p.arch.metrics, d = p.arch && p.arch.diag;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(27, 36, 48); doc.text(ascii(`${OPTION_VARIANTS.indexOf(v) + 1}. ` + V.label + (v === cur ? '  (in use)' : '')), cx, cy + ch + 3);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(94, 107, 122);
      doc.text(ascii((V.blurb || '') + (typeof archCoreNote === 'function' && archCoreNote(p) ? ` Stairs, lifts, WCs: ${archCoreNote(p)}.` : '')), cx, cy + ch + 7.5, { maxWidth: cw });
      doc.text(ascii(`${p.desksPlaced}/${p.desksReq} desks | ${m ? m.seats.total : '-'} seats | ${m ? m.circulation.pct_of_usable : '-'}% circulation | ${m ? m.egress.max_travel_m : '-'} m to exit | ${d ? d.counts.errors : 0} issues`), cx, cy + ch + 15.5, { maxWidth: cw });
    });
  }

  // page numbers
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(94, 107, 122); const w = doc.internal.pageSize.getWidth(), hh = doc.internal.pageSize.getHeight(); doc.text(`Page ${i} of ${n}`, w - 14, hh - 6, { align: 'right' }); }
  download(fname('pdf'), doc.output('blob'), 'application/pdf');
}

/* ---------------- DXF (R12, mm, layered) ---------------- */
/* opts.layers: undefined → the original layer set plus ENTRANCE / DOORS / WINDOWS / BALCONY / CIRCULATION / DIMENSIONS;
                'cad' → one clean layer per element group: WALLS, ENTRANCE, DOORS, WINDOWS, BALCONY, CIRCULATION, FURNITURE,
                        DIMENSIONS, LABELS (+ CORES, COLUMNS, ZONES) */
function exportDXF(plan, S, opts) {
  opts = opts || {};
  const cad = opts.layers === 'cad', AR = plan.arch || null;
  const CADMAP = n => n === 'A-FLOOR-OUTLINE' || n === 'A-WALL-PARTITION' ? 'WALLS' : n === 'A-CORRIDOR' ? 'CIRCULATION' : n === 'A-AREA-BOUNDARY' || n === 'A-SPARE' ? 'ZONES'
    : n === 'A-ANNO-TEXT' || /^A-ZONE-/.test(n) ? 'LABELS' : n === 'S-COLS' ? 'COLUMNS' : /^A-EXCL-|^A-CORE$/.test(n) ? 'CORES' : /^F-/.test(n) ? 'FURNITURE' : n;
  const LN = n => cad ? CADMAP(n) : n;
  const out = [], add = (...a) => { for (let i = 0; i < a.length; i += 2) { out.push(String(a[i])); out.push(String(a[i + 1])); } };
  const b = plan.bb, maxY = b.y + b.h;
  const mm = v => (v * 1000).toFixed(1), X = x => mm(x), Y = y => mm(maxY - y);
  const layers = new Map([['A-FLOOR-OUTLINE', 7], ['A-CORE', 8], ['A-WALL-PARTITION', 7], ['A-CORRIDOR', 9], ['A-AREA-BOUNDARY', 253], ['A-ANNO-TEXT', 7], ['A-SPARE', 9]]);
  plan.zones.forEach(z => { if (z.zid !== 'SPARE') layers.set(`A-ZONE-${z.zid.replace('-', '')}`, z.cat ? CATS[z.cat].aci : 8); });
  const exL = c => `A-EXCL-${(EXCL[c.type] ? c.type : 'core').toUpperCase()}`;
  plan.cores.forEach(c => layers.set(exL(c), (EXCL[c.type] || EXCL.core).aci));
  if ((plan.cols || []).length) layers.set('S-COLS', 7);
  Object.values(FURN).forEach(f => layers.set(f.g, { 'F-WORKSTATION': 5, 'F-SEATING': 1, 'F-STORAGE': 30, 'F-TABLES': 3, 'F-SOFT': 6, 'F-PODS': 4, 'F-EQUIP': 2 }[f.g] || 7));
  if (cad) {   // fold the detailed layers into the clean CAD set (first colour wins)
    const m = new Map([['WALLS', 7], ['ENTRANCE', 5], ['DOORS', 2], ['WINDOWS', 4], ['BALCONY', 3], ['CIRCULATION', 9], ['FURNITURE', 30], ['DIMENSIONS', 1], ['LABELS', 7]]);
    layers.forEach((c, n) => { const k = CADMAP(n); if (!m.has(k)) m.set(k, c); });
    layers.clear(); m.forEach((c, n) => layers.set(n, c));
  } else if (AR) [['ENTRANCE', 5], ['DOORS', 2], ['WINDOWS', 4], ['BALCONY', 3], ['CIRCULATION', 9], ['DIMENSIONS', 1]].forEach(([n, c]) => layers.set(n, c));

  if (plan.floorKind) floorShapes(plan).forEach(s => { if (!layers.has(s.layer)) layers.set(s.layer, { SITE: 32, PARAPET: 3, BULKHEAD: 7, PERGOLA: 30, DRAINAGE: 4 }[s.layer]); });
  add(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 9, '$EXTMIN', 10, X(b.x), 20, '0.0', 9, '$EXTMAX', 10, X(b.x + b.w), 20, mm(b.h), 0, 'ENDSEC');
  add(0, 'SECTION', 2, 'TABLES');
  add(0, 'TABLE', 2, 'LTYPE', 70, 2);
  add(0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0');
  add(0, 'LTYPE', 2, 'DASHED', 70, 0, 3, 'Dashed __ __', 72, 65, 73, 2, 40, '450.0', 49, '300.0', 49, '-150.0');
  add(0, 'ENDTAB');
  add(0, 'TABLE', 2, 'LAYER', 70, layers.size);
  layers.forEach((col, name) => add(0, 'LAYER', 2, name, 70, 0, 62, col, 6, name === 'A-AREA-BOUNDARY' || name === 'A-SPARE' || name === 'ZONES' ? 'DASHED' : 'CONTINUOUS'));
  add(0, 'ENDTAB');
  add(0, 'TABLE', 2, 'STYLE', 70, 1, 0, 'STYLE', 2, 'STANDARD', 70, 0, 40, '0.0', 41, '1.0', 50, '0.0', 71, 0, 42, '250.0', 3, 'txt', 4, '', 0, 'ENDTAB');
  add(0, 'ENDSEC');

  add(0, 'SECTION', 2, 'ENTITIES');
  const poly = (layer, pts, closed = true) => {
    layer = LN(layer);
    add(0, 'POLYLINE', 8, layer, 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, closed ? 1 : 0);
    pts.forEach(p => add(0, 'VERTEX', 8, layer, 10, X(p[0]), 20, Y(p[1]), 30, '0.0'));
    add(0, 'SEQEND', 8, layer);
  };
  const rect = (layer, r) => poly(layer, [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]);
  const circle = (layer, cx, cy, r) => add(0, 'CIRCLE', 8, LN(layer), 10, X(cx), 20, Y(cy), 30, '0.0', 40, mm(r));
  const text = (layer, x, y, hgt, s, rot) => add(0, 'TEXT', 8, LN(layer), 10, X(x), 20, Y(y), 30, '0.0', 40, mm(hgt), 1, ascii(s), 50, rot || 0, 72, 1, 73, 2, 11, X(x), 21, Y(y), 31, '0.0');
  const line = (layer, x1, y1, x2, y2) => add(0, 'LINE', 8, LN(layer), 10, X(x1), 20, Y(y1), 30, '0.0', 11, X(x2), 21, Y(y2), 31, '0.0');
  // ARC angles are counter-clockwise in DXF space (y up); pick the 90° sweep from the closed leaf to the open one
  const arc = (layer, cx, cy, r, p, q) => {
    const ang = pt => (Math.atan2(-(pt[1] - cy), pt[0] - cx) * 180 / Math.PI + 360) % 360, a = ang(p), b = ang(q);
    const [s0, s1] = ((b - a + 360) % 360) <= 180 ? [a, b] : [b, a];
    add(0, 'ARC', 8, LN(layer), 10, X(cx), 20, Y(cy), 30, '0.0', 40, mm(r), 50, s0.toFixed(3), 51, s1.toFixed(3));
  };

  if (!(cad && AR)) poly('A-FLOOR-OUTLINE', plan.pts);   // in CAD mode the exterior walls come from the wall model (with openings)
  plan.cores.forEach(c => {
    const L = exL(c), t = EXCL[c.type] || EXCL.core;
    rect(L, c);
    if (c.type === 'lift' || c.type === 'shaft' || !EXCL[c.type] || c.type === 'core') { poly(L, [[c.x, c.y], [c.x + c.w, c.y + c.h]], false); poly(L, [[c.x + c.w, c.y], [c.x, c.y + c.h]], false); }
    if (c.type === 'stair') { const hz = c.w >= c.h; for (let s = 0.3; s < (hz ? c.w : c.h) - 0.05; s += 0.3) poly(L, hz ? [[c.x + s, c.y], [c.x + s, c.y + c.h]] : [[c.x, c.y + s], [c.x + c.w, c.y + s]], false); }
    text(L, c.x + c.w / 2, c.y + c.h / 2, clamp(Math.min(c.w / (t.s.length * 0.8), c.h / 3), 0.15, 0.6), t.s);
  });
  (plan.cols || []).forEach(c => c.shape === 'circ' ? circle('S-COLS', c.x, c.y, c.w / 2) : rect('S-COLS', colRect(c)));
  plan.corridors.forEach(c => rect('A-CORRIDOR', c));
  plan.zones.forEach(z => {
    const r = z.rect;
    if (z.zid === 'SPARE') { rect('A-SPARE', r); text('A-ANNO-TEXT', r.x + r.w / 2, r.y + r.h / 2, 0.35, 'FLEX / EXPANSION'); return; }
    rect(cad && AR ? 'ZONES' : z.enclosed ? 'A-WALL-PARTITION' : 'A-AREA-BOUNDARY', r);
    const zl = `A-ZONE-${z.zid.replace('-', '')}`;
    const fs = clamp(Math.min(r.w, r.h) / 7, 0.2, 0.45), rot = r.h > r.w * 1.6 && r.w < 4 ? 90 : 0;
    const off = rot ? [fs * 0.7, 0] : [0, fs * 0.7];
    text(zl, r.x + r.w / 2 - off[0], r.y + r.h / 2 - off[1], fs, z.label.toUpperCase(), rot);
    const a = r.w * r.h, sub = z.zid === 'Z-01' ? `${z.placedN} DESKS - ${a.toFixed(1)} SQM` : `${a.toFixed(1)} SQM`;
    text(zl, r.x + r.w / 2 + off[0], r.y + r.h / 2 + off[1], fs * 0.75, sub, rot);
    (z.furn || []).forEach(f => {
      const L = (FURN[f.t] || { g: 'F-EQUIP' }).g;
      if (f.sh === 'c') circle(L, f.cx, f.cy, f.r); else rect(L, f);
    });
  });
  if (plan.floorKind !== 'terrace') { const e = AR ? entranceMark(plan, 0.5) : plan.ent, EL = AR ? 'ENTRANCE' : 'A-ANNO-TEXT'; circle(EL, e[0], e[1], 0.5); text(EL, e[0], e[1], 0.4, 'E'); }
  if (plan.floorKind) floorShapes(plan).forEach(s => s.text != null ? text(s.layer, s.at[0], s.at[1], s.size, s.text, s.rot ? 90 : 0) : poly(s.layer, s.pts, s.closed));
  text('A-ANNO-TEXT', b.x, b.y - 1.5, 0.6, `${S.project.name} - Workspace planning layout - ${plan.prog.P.hc} people - ${plan.desksPlaced} desks`);
  // ---- architectural layers ----
  if (AR) {
    (AR.walls || []).filter(w => cad || w.kind === 'entrance').forEach(w => line(w.kind === 'entrance' ? 'ENTRANCE' : 'WALLS', w.x1, w.y1, w.x2, w.y2));
    const edges = typeof arEdges === 'function' ? arEdges(plan.pts) : [];
    ((AR.envelope && AR.envelope.glazing) || []).forEach(g => {
      const ed = edges[g.edge], o = 0.1, nx = ed ? -ed.nx * o : 0, ny = ed ? -ed.ny * o : 0;
      line('WINDOWS', g.x1, g.y1, g.x2, g.y2); line('WINDOWS', g.x1 + nx, g.y1 + ny, g.x2 + nx, g.y2 + ny);
    });
    (AR.doors || []).forEach(d => {
      if (d.missing || typeof archDoorShapes !== 'function') return;
      const sh = archDoorShapes(d), DL = isEntrance(d) ? 'ENTRANCE' : 'DOORS';
      sh.leaves.forEach(l => {
        line(DL, l[0], l[1], l[2], l[3]);
        const ce = d.leaves === 2 ? [(d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2] : (d.hingeEnd ? [d.x1, d.y1] : [d.x2, d.y2]);
        arc(DL, l[0], l[1], Math.hypot(l[2] - l[0], l[3] - l[1]), ce, [l[2], l[3]]);
      });
      if (sh.slide) sh.slide.concat(sh.pocket || []).forEach(l => line(DL, l[0], l[1], l[2], l[3]));
      if (d.kind === 'opening') line('DOORS', d.x1, d.y1, d.x2, d.y2);
      if (d.kind === 'exit') text('DOORS', (d.x1 + d.x2) / 2 - d.nx * 0.6, (d.y1 + d.y2) / 2 - d.ny * 0.6, 0.25, 'EXIT');
    });
    ((AR.envelope && AR.envelope.balconies) || []).forEach(bl => {
      rect('BALCONY', bl.rect); poly('BALCONY', bl.railPts, false); if (bl.railBand) poly('BALCONY', bl.railBand);
      text(cad ? 'LABELS' : 'BALCONY', bl.rect.x + bl.rect.w / 2, bl.rect.y + bl.rect.h / 2, clamp(Math.min(bl.rect.w, bl.rect.h) / 5, 0.15, 0.35), `${bl.kind.toUpperCase()} ${bl.area.toFixed(1)} SQM`);
    });
    ((AR.circulation && AR.circulation.paths) || []).forEach(p => { if (p.pts.length > 1) poly('CIRCULATION', p.pts, false); });
    (plan.corridors || []).forEach(k => text(cad ? 'DIMENSIONS' : 'DIMENSIONS', k.x + k.w / 2, k.y + k.h / 2, 0.2, `${Math.round((k.clear ?? Math.min(k.w, k.h)) * 1000)} CLR`, k.h > k.w ? 90 : 0));
    // overall dimensions
    const dy = b.y - 0.8, dx = b.x - 0.8;
    line('DIMENSIONS', b.x, dy, b.x + b.w, dy); line('DIMENSIONS', b.x, dy - 0.2, b.x, dy + 0.2); line('DIMENSIONS', b.x + b.w, dy - 0.2, b.x + b.w, dy + 0.2);
    text('DIMENSIONS', b.x + b.w / 2, dy - 0.35, 0.3, `${Math.round(b.w * 1000)}`);
    line('DIMENSIONS', dx, b.y, dx, b.y + b.h); line('DIMENSIONS', dx - 0.2, b.y, dx + 0.2, b.y); line('DIMENSIONS', dx - 0.2, b.y + b.h, dx + 0.2, b.y + b.h);
    text('DIMENSIONS', dx - 0.35, b.y + b.h / 2, 0.3, `${Math.round(b.h * 1000)}`, 90);
  }
  add(0, 'ENDSEC', 0, 'EOF');
  return out.join('\r\n');
}

/* ---------------- CSV BOQ ---------------- */
function exportCSV(plan) {
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  const lines = [['Zone ID', 'Zone', 'Product', 'Nominal size (mm)', 'Qty', 'Zone specification'].map(q).join(',')];
  boq(plan).forEach(i => { const z = ZONES.find(x => x.id === i.zid) || BOQ_OTHER; lines.push([i.zid, z.name, i.name, i.dims, i.qty, z.spec].map(q).join(',')); });
  return '﻿' + lines.join('\r\n');
}

/* ---------------- Layered SVG (groups / Inkscape layers per element type) ---------------- */
function exportSVGLayered(plan, S, vb) {
  const b = plan.bb, AR = plan.arch || null; vb = vb || (AR ? [b.x - 3.5, b.y - 3.5, b.w + 7, b.h + 7] : [b.x - 2, b.y - 2, b.w + 4, b.h + 4]);
  const x3 = v => Math.round(v * 1000) / 1000, e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ft = S && S.unit === 'ft', A2 = a => ft ? `${Math.round(a * 10.7639).toLocaleString()} ft²` : `${Math.round(a).toLocaleString()} m²`;
  const L = (id, body) => `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}">${body}</g>`;
  const fsB = Math.max(b.w, b.h) / 90;
  let zones = `<polygon points="${plan.pts.map(p => p.map(x3).join(',')).join(' ')}" fill="#FFFFFF"/>`;
  plan.zones.forEach(z => {
    const r = z.rect, col = z.cat && CATS[z.cat] ? CATS[z.cat] : { c: '#F3F4F6', s: '#9AA3AD' };
    zones += z.zid === 'SPARE' ? `<rect x="${x3(r.x)}" y="${x3(r.y)}" width="${x3(r.w)}" height="${x3(r.h)}" fill="#FAFAFA" stroke="#C9CED6" stroke-width="0.04" stroke-dasharray="0.3 0.2"/>`
      : `<rect x="${x3(r.x)}" y="${x3(r.y)}" width="${x3(r.w)}" height="${x3(r.h)}" fill="${col.c}" fill-opacity="${z.enclosed ? 0.85 : 0.55}" stroke="${z.enclosed ? 'none' : col.s}" stroke-width="0.05" ${z.enclosed ? '' : 'stroke-dasharray="0.35 0.2"'}/>`;
  });
  let circ = plan.corridors.map(c => `<rect x="${x3(c.x)}" y="${x3(c.y)}" width="${x3(c.w)}" height="${x3(c.h)}" fill="#F4F5F7"/>`).join('');
  if (AR) (AR.circulation.paths || []).forEach(p => circ += `<polyline points="${p.pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="#2E8B57" stroke-width="0.06" stroke-dasharray="0.3 0.15"/>`);
  let walls = '';
  if (AR && AR.walls) AR.walls.forEach(w => walls += `<line x1="${x3(w.x1)}" y1="${x3(w.y1)}" x2="${x3(w.x2)}" y2="${x3(w.y2)}" stroke="#1B2430" stroke-width="${w.kind === 'exterior' ? 0.3 : 0.12}" stroke-linecap="square"/>`);
  else { walls += `<polygon points="${plan.pts.map(p => p.map(x3).join(',')).join(' ')}" fill="none" stroke="#1B2430" stroke-width="0.3"/>`; plan.zones.filter(z => z.enclosed && z.zid !== 'SPARE').forEach(z => walls += `<rect x="${x3(z.rect.x)}" y="${x3(z.rect.y)}" width="${x3(z.rect.w)}" height="${x3(z.rect.h)}" fill="none" stroke="#2B3440" stroke-width="0.12"/>`); }
  let win = '', doors = '', bal = '', entr = '';
  if (AR) {
    const edges = typeof arEdges === 'function' ? arEdges(plan.pts) : [];
    ((AR.envelope && AR.envelope.glazing) || []).forEach(g => { const ed = edges[g.edge], nx = ed ? -ed.nx * 0.1 : 0, ny = ed ? -ed.ny * 0.1 : 0; win += `<line x1="${x3(g.x1)}" y1="${x3(g.y1)}" x2="${x3(g.x2)}" y2="${x3(g.y2)}" stroke="#4A90C2" stroke-width="0.06"/><line x1="${x3(g.x1 + nx)}" y1="${x3(g.y1 + ny)}" x2="${x3(g.x2 + nx)}" y2="${x3(g.y2 + ny)}" stroke="#4A90C2" stroke-width="0.04"/>`; });
    if (typeof archSVG === 'function') {
      const only = AR.envelope.balconies; AR.envelope.balconies = [];
      try { doors = archSVG(plan, { markers: false, only: 'doors' }); entr = archSVG(plan, { markers: false, only: 'entrance' }); } finally { AR.envelope.balconies = only; }
      bal = archSVG({ ...plan, arch: { ...AR, doors: [], diag: null } }, { markers: false, only: 'doors' });
    }
  }
  const cores = plan.cores.map(c => { const t = EXCL[c.type] || EXCL.core; return `<rect x="${x3(c.x)}" y="${x3(c.y)}" width="${x3(c.w)}" height="${x3(c.h)}" fill="${t.c}" stroke="${t.k}" stroke-width="0.12"/><text x="${x3(c.x + c.w / 2)}" y="${x3(c.y + c.h / 2)}" font-size="${x3(clamp(Math.min(c.w / (t.s.length * 0.62), c.h / 2.2), 0.15, 0.9))}" text-anchor="middle" dominant-baseline="middle" fill="${t.k}" font-weight="700">${t.s}</text>`; }).join('');
  const cols = (plan.cols || []).map(c => c.shape === 'circ' ? `<circle cx="${x3(c.x)}" cy="${x3(c.y)}" r="${x3(c.w / 2)}" fill="#2B3440"/>` : `<rect x="${x3(c.x - c.w / 2)}" y="${x3(c.y - c.d / 2)}" width="${x3(c.w)}" height="${x3(c.d)}" fill="#2B3440"/>`).join('');
  let furn = '';
  plan.zones.forEach(z => (z.furn || []).forEach(f => furn += f.sh === 'c' ? `<circle cx="${x3(f.cx)}" cy="${x3(f.cy)}" r="${x3(f.r)}" fill="#fff" stroke="#59636E" stroke-width="0.025"/>`
    : `<rect x="${x3(f.x)}" y="${x3(f.y)}" width="${x3(f.w)}" height="${x3(f.h)}" ${f.sh === 'rr' ? `rx="${x3(Math.min(f.w, f.h) / 2)}"` : ''} fill="${/pod/.test(f.t) ? '#E8EEF7' : f.t === 'screen' ? '#59636E' : '#fff'}" stroke="#59636E" stroke-width="0.025"/>`));
  const dy = b.y - 0.8, dx = b.x - 0.8, ds = 'stroke="#5E6B7A" stroke-width="0.04"';
  let dims = `<line x1="${x3(b.x)}" y1="${x3(dy)}" x2="${x3(b.x + b.w)}" y2="${x3(dy)}" ${ds}/><line x1="${x3(b.x)}" y1="${x3(dy - 0.2)}" x2="${x3(b.x)}" y2="${x3(dy + 0.2)}" ${ds}/><line x1="${x3(b.x + b.w)}" y1="${x3(dy - 0.2)}" x2="${x3(b.x + b.w)}" y2="${x3(dy + 0.2)}" ${ds}/><text x="${x3(b.x + b.w / 2)}" y="${x3(dy - 0.25)}" font-size="${x3(fsB * 0.7)}" text-anchor="middle" fill="#5E6B7A">${ft ? (b.w / 0.3048).toFixed(1) + ' ft' : b.w.toFixed(2) + ' m'}</text>`
    + `<line x1="${x3(dx)}" y1="${x3(b.y)}" x2="${x3(dx)}" y2="${x3(b.y + b.h)}" ${ds}/><line x1="${x3(dx - 0.2)}" y1="${x3(b.y)}" x2="${x3(dx + 0.2)}" y2="${x3(b.y)}" ${ds}/><line x1="${x3(dx - 0.2)}" y1="${x3(b.y + b.h)}" x2="${x3(dx + 0.2)}" y2="${x3(b.y + b.h)}" ${ds}/><text x="${x3(dx - 0.25)}" y="${x3(b.y + b.h / 2)}" font-size="${x3(fsB * 0.7)}" text-anchor="middle" fill="#5E6B7A" transform="rotate(-90 ${x3(dx - 0.25)} ${x3(b.y + b.h / 2)})">${ft ? (b.h / 0.3048).toFixed(1) + ' ft' : b.h.toFixed(2) + ' m'}</text>`;
  plan.corridors.forEach(k => { const cx = k.x + k.w / 2, cy = k.y + k.h / 2, v = k.h > k.w; dims += `<text x="${x3(cx)}" y="${x3(cy)}" font-size="${x3(Math.min(0.35, Math.min(k.w, k.h) * 0.3))}" text-anchor="middle" dominant-baseline="middle" fill="#8A94A0"${v ? ` transform="rotate(-90 ${x3(cx)} ${x3(cy)})"` : ''}>${Math.round((k.clear ?? Math.min(k.w, k.h)) * 1000)} clr</text>`; });
  let labels = '';
  plan.zones.forEach(z => {
    const r = z.rect, fs = clamp(Math.min(r.w, r.h) / 6, 0.22, fsB * 0.9), a = r.w * r.h;
    const sub = z.zid === 'Z-01' ? `${z.placedN} desks · ${A2(a)}` : (z.seats && ['Z-06', 'Z-07', 'Z-08', 'Z-12', 'Z-13'].includes(z.zid) ? `${z.placedN} seats · ${A2(a)}` : A2(a));
    const rot = r.h > r.w * 1.6 && r.w < 4 ? ` transform="rotate(-90 ${x3(r.x + r.w / 2)} ${x3(r.y + r.h / 2)})"` : '';
    labels += `<g${rot}><text x="${x3(r.x + r.w / 2)}" y="${x3(r.y + r.h / 2 - fs * 0.15)}" font-size="${x3(fs)}" text-anchor="middle" font-weight="700" fill="#1B2430">${e(z.label)}</text><text x="${x3(r.x + r.w / 2)}" y="${x3(r.y + r.h / 2 + fs)}" font-size="${x3(fs * 0.8)}" text-anchor="middle" fill="#3A4552">${e(sub)}</text></g>`;
  });
  const er = Math.max(b.w, b.h) / 60, en = AR ? entranceMark(plan, er) : plan.ent, mark = `<circle cx="${x3(en[0])}" cy="${x3(en[1])}" r="${x3(er)}" fill="#1F5FBF"/><text x="${x3(en[0])}" y="${x3(en[1])}" font-size="${x3(er * 1.1)}" fill="#fff" text-anchor="middle" dominant-baseline="central" font-weight="700">E</text>`;
  if (plan.floorKind !== 'terrace') { if (AR) entr += mark; else labels += mark; }
  const extra = plan.floorKind ? [...new Set(floorShapes(plan).map(s => s.layer))].map(n => L(n, floorSVG(plan, n))).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="${vb.map(x3).join(' ')}" width="${x3(vb[2] * 20)}" height="${x3(vb[3] * 20)}" font-family="Arial, sans-serif">`
    + L('ZONES', zones) + L('CIRCULATION', circ) + L('BALCONY', bal) + L('FURNITURE', furn) + L('CORES', cores) + L('COLUMNS', cols)
    + L('WALLS', walls) + L('WINDOWS', win) + (AR ? L('ENTRANCE', entr) : '') + L('DOORS', doors) + L('DIMENSIONS', dims) + L('LABELS', labels) + extra + '</svg>';
}

/* ---------------- All floors in one file: each floor keeps its own set of layers ---------------- */
/* Floors stand side by side from the lowest to the highest; dx is the shift of each one to the right */
function floorOffsets(floors) {
  let x = 0; return floors.map((f, i) => { const b = floorBox(f.plan); if (!i) { x = b.x + b.w + 8; return 0; } const dx = arR2(x - b.x); x = dx + b.x + b.w + 8; return dx; });
}
/* layer prefix from the floor id: R12 allows A-Z 0-9 $ - _ and 31 characters */
function floorPrefixes(floors) {
  const used = new Set(); return floors.map(f => { const b = f.id.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 10) || 'FLOOR'; let p = b, n = 2; while (used.has(p)) p = b.slice(0, 8) + n++; used.add(p); return p + '_'; });
}
const floorNamed = (S, f) => ({ ...S, project: { ...S.project, name: `${S.project.name || 'Workspace'} - ${f.name}` } });
function exportDXFFloors(floors, S, opts) {
  const pre = floorPrefixes(floors), dx = floorOffsets(floors), layers = [], ents = []; let head = null, x0 = Infinity, x1 = -Infinity, y1 = 0;
  floors.forEach((f, i) => {
    const t = exportDXF(f.plan, floorNamed(S, f), opts).split('\r\n'), g = []; for (let k = 0; k + 1 < t.length; k += 2) g.push([t[k], t[k + 1]]);
    const is = (a, c, v) => a && a[0] === c && a[1] === v, en = g.findIndex((a, k) => is(a, '0', 'SECTION') && is(g[k + 1], '2', 'ENTITIES')), la = g.findIndex((a, k) => is(a, '0', 'TABLE') && is(g[k + 1], '2', 'LAYER')), le = g.findIndex((a, k) => k > la && is(a, '0', 'ENDTAB'));
    g.slice(la + 3, le).forEach(([c, v]) => layers.push([c, c === '2' ? pre[i] + v : v]));
    let type = ''; g.slice(en + 2, g.length - 2).forEach(([c, v]) => { if (c === '0') type = v; ents.push([c, c === '8' ? pre[i] + v : (c === '10' || c === '11') && type !== 'POLYLINE' ? (+v + dx[i] * 1000).toFixed(1) : v]); });
    const b = f.plan.bb; x0 = Math.min(x0, b.x + dx[i]); x1 = Math.max(x1, b.x + b.w + dx[i]); y1 = Math.max(y1, b.h);
    if (!head) head = { a: g.slice(0, la + 2), b: g.slice(le, en + 2) };
  });
  const ext = (k, v) => { const i = head.a.findIndex(a => a[1] === k); head.a[i + 1] = ['10', (v[0] * 1000).toFixed(1)]; head.a[i + 2] = ['20', (v[1] * 1000).toFixed(1)]; };
  ext('$EXTMIN', [x0, 0]); ext('$EXTMAX', [x1, y1]);
  return [...head.a, ['70', String(layers.filter(a => a[0] === '0').length)], ...layers, ...head.b, ...ents, ['0', 'ENDSEC'], ['0', 'EOF']].map(a => a.join('\r\n')).join('\r\n');
}
function exportSVGFloors(floors, S) {
  const dx = floorOffsets(floors), e = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), bs = floors.map((f, i) => { const b = floorBox(f.plan); return { ...b, x: b.x + dx[i] }; }), u = unionBox(bs), vb = [u.x - 3.5, u.y - 5.5, u.w + 7, u.h + 9].map(arR3), ids = floorPrefixes(floors);
  const body = floors.map((f, i) => {
    const t = exportSVGLayered(f.plan, S), inner = t.slice(t.indexOf('>') + 1, t.lastIndexOf('</svg>')).replace(/<g id="([A-Z]+)" inkscape:groupmode/g, (_, n) => `<g id="${ids[i]}${n}" inkscape:groupmode`), b = floorBox(f.plan);
    return `<g id="FLOOR_${ids[i].slice(0, -1)}" inkscape:groupmode="layer" inkscape:label="${e(f.name)}" transform="translate(${arR3(dx[i])} 0)"><text x="${arR3(b.x)}" y="${arR3(b.y - 2.6)}" font-size="1.2" font-weight="700" fill="#1B2430">${e(f.name)}</text>${inner}</g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="${vb.join(' ')}" width="${arR3(vb[2] * 20)}" height="${arR3(vb[3] * 20)}" font-family="Arial, sans-serif">${body}</svg>`;
}
function exportCSVFloors(floors) {                           // the single-floor columns with the floor in front
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  return '\ufeff' + floors.flatMap((f, i) => exportCSV(f.plan).slice(1).split('\r\n').slice(i ? 1 : 0).map((l, k) => q(!i && !k ? 'Floor' : f.name) + ',' + l)).join('\r\n');
}

/* Machine-readable architectural report (diagnostics, metrics, doors, corridors, balconies) */
function exportArchJSON(plan) { const r = typeof archReport === 'function' ? archReport(plan) : null; return JSON.stringify(r || { error: 'The architectural layer is not available for this plan.' }, null, 2); }
