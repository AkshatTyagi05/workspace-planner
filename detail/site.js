/* What only a ground floor or a terrace has: the site around the building, and the roof surface. Shapes come from floorShapes (floors.js), so the
   screen, SVG, DXF and PDF agree; paving, planting and drains are worked out here from the plan each time and never stored in it. */
const dtShapePrims = list => list.map(s => s.text != null
  ? dtText(s.at[0], s.at[1], s.text, s.size / 1.35, { layer: s.layer, color: s.color, rot: s.rot ? -90 : 0, bold: true, halo: true })
  : { k: 'p', pts: s.pts, close: s.closed, layer: s.layer, pen: s.w >= 0.1 ? 'thick' : s.w >= 0.04 ? 'med' : 'thin', stroke: s.color, ...(s.fill ? { fill: s.fill } : {}), ...(s.dash ? { dash: '6 3' } : {}) });
const dtPtsBox = pts => { const x = pts.map(p => p[0]), y = pts.map(p => p[1]), a = Math.min(...x), b = Math.min(...y); return { x: a, y: b, w: Math.max(...x) - a, h: Math.max(...y) - b }; };
const dtGrown = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });
const dtRing = (pts, step, fn) => pts.forEach((a, i) => {   // evenly spaced points on every side of a closed outline: fn(x, y, ux, uy)
  const b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) return; const n = Math.max(1, Math.round(L / step));
  for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; fn(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / L, (b[1] - a[1]) / L); }
});
function dtPlant(x, y, r) {                              // scalloped crown with a stem
  return [{ k: 'p', close: true, layer: 'L-PLNT', fill: '#eef5e8', pts: Array.from({ length: 20 }, (_, i) => { const a = Math.PI * i / 10, q = i % 2 ? r * 0.82 : r; return [x + q * Math.cos(a), y + q * Math.sin(a)]; }) }, dtCircle(x, y, r * 0.12, 'L-PLNT')];
}
const dtTree = (x, y, r) => [...dtPlant(x, y, r), ...[0, 1, 2, 3, 4, 5].map(i => { const a = Math.PI * i / 3 + 0.3; return dtLine([x + r * 0.2 * Math.cos(a), y + r * 0.2 * Math.sin(a)], [x + r * 0.7 * Math.cos(a), y + r * 0.7 * Math.sin(a)], 'L-PLNT'); })];
/* under: below rooms and furniture; over: above the walls. zi: the area a line belongs to. plain: outlines only, without ground patterns and planting */
function dtSite(plan, k, plain) {
  const under = [], over = [], shapes = dtShapePrims(floorShapes(plan)), terrace = plan.floorKind === 'terrace', solid = [...(plan.cores || []), ...(plan.cols || []).map(dtColBox)];
  const ways = ((plan.arch && plan.arch.doors) || []).filter(d => !d.missing).map(d => dtGrown(dtPtsBox([[d.x1, d.y1], [d.x2, d.y2]]), 1.2));   // nothing is planted in front of a door
  if (!terrace) {
    const s = floorSite(plan);
    if (s) {
      const wall = dtOffset(plan.pts, DT_STD.wall.exterior), keep = [...dtTextBoxes(shapes), ...shapes.filter(p => p.k === 'p' && p.close).map(p => dtPtsBox(p.pts))];
      const g = s.gate, m = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2], hz = Math.abs(g.a[1] - g.b[1]) < 1e-6, c = [s.box.x + s.box.w / 2, s.box.y + s.box.h / 2], n = hz ? [0, m[1] < c[1] ? 1 : -1] : [m[0] < c[0] ? 1 : -1, 0], t = hz ? [1, 0] : [0, 1];   // n: into the site
      const at = (u, v) => [m[0] + t[0] * u + n[0] * v, m[1] + t[1] * u + n[1] * v], arrows = [];
      if (!plain && s.clear >= 1.2) [[-1, 1], [1, -1]].forEach(([q, dir]) => {   // in on one side of the gate, out on the other
        const u = q * g.width * 0.36, len = Math.min(1.2, s.clear * 0.4), v0 = 0.3, tip = dir > 0 ? v0 + len : v0, tail = dir > 0 ? v0 : v0 + len, neck = tip - dir * 0.45, a = Math.min(0.2, g.width * 0.08);
        arrows.push(dtLine(at(u, tail), at(u, neck), 'SITE', 'med'), { k: 'p', close: true, layer: 'SITE', fill: '#7A5C2E', pts: [at(u - a, neck), at(u + a, neck), at(u, tip)] });
      });
      const posts = [g.a, g.b].map(p => dtRect(p[0] - 0.15, p[1] - 0.15, 0.3, 0.3, 'SITE', { fill: '#7A5C2E' })), trees = [], r = Math.min(1.1, s.setback * 0.3), lane = [at(-g.width / 2 - 0.4, 0), at(g.width / 2 + 0.4, s.clear)];
      if (!plain && r >= 0.3) dtRing(dtPoly(dtGrown(s.box, -r - 0.25)), 5.5, (x, y) => { const b = { x: x - r, y: y - r, w: 2 * r, h: 2 * r }; if (![...keep, dtPtsBox(lane)].some(q => dtOverlap(q, b, 0.15))) trees.push({ x, y, b }); });
      if (!plain) under.push(...dtHatch([dtPoly(s.box)], [wall, ...keep, ...trees.map(q => q.b)], [{ a: 0, s: 0.9 }, { a: 90, s: 0.9 }], k, { layer: 'L-HARD' }));
      under.push(...shapes, ...posts, ...arrows, ...trees.flatMap(q => dtTree(q.x, q.y, r)));
    } else under.push(...shapes);
  }
  if (!plain) (plan.zones || []).forEach((z, zi) => {
    const r = z.rect, furn = (z.furn || []).map(dtBox), holes = [...solid.filter(q => dtOverlap(q, r)), ...furn], tag = l => l.map(p => ({ ...p, zi })), paint = pat => under.push(...tag(dtHatch([plan.pts, dtPoly(r)], holes, pat, k, { layer: 'L-HARD' })));
    if (z.role === 'landscape' || z.use === 'garden') {
      const e = Math.min(r.w, r.h) > 0.7 ? 0.1 : 0.04, step = Math.max(1.1, Math.sqrt(r.w * r.h / 60)), size = Math.min(0.42, Math.min(r.w, r.h) / 2 - e - 0.06); under.push(...tag([0, 0.08].map(o => dtRect(r.x + e + o, r.y + e + o, r.w - 2 * (e + o), r.h - 2 * (e + o), 'L-PLNT', { pen: 'thin' }))));   // edge of the bed
      if (size < 0.12) return; const nx = Math.max(1, Math.floor((r.w - 2 * e) / step)), ny = Math.max(1, Math.floor((r.h - 2 * e) / step));
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const q = size * [1, 0.75, 0.88][(i + 2 * j) % 3], x = r.x + r.w * (i + 0.5) / nx, y = r.y + r.h * (j + 0.5) / ny, b = { x: x - q, y: y - q, w: 2 * q, h: 2 * q }; if (!holes.some(h => dtOverlap(h, b, 0.05)) && !ways.some(h => dtOverlap(h, b)) && dtInsideAll(plan, b)) under.push(...tag(dtPlant(x, y, q))); }
    } else if (terrace && (z.role === 'deck' || z.role === 'pergola')) paint([{ a: r.w >= r.h ? 0 : 90, s: 0.3 }]);
    else if (terrace && z.role === 'maintenance') paint([{ a: 0, s: 0.6 }, { a: 90, s: 0.6 }]);
    else if (z.role === 'reception_lobby') {                 // return of the feature desk, towards the wall behind it
      const d = furn.find(f => f.t === 'rdesk'), w = furn.find(f => f.t === 'backdrop'); if (!d || !w) return; const tall = d.h > d.w, len = tall ? d.h : d.w; if (len < 1.9) return;
      const after = tall ? w.x > d.x : w.y > d.y, a = tall ? (after ? d.x + d.w : w.x + w.w) : (after ? d.y + d.h : w.y + w.h), gap = (tall ? (after ? w.x : d.x) : (after ? w.y : d.y)) - a, q = Math.min(0.7, gap - 0.35); if (q < 0.3) return;   // room to walk in behind it
      const p = after ? a : a + gap - q; over.push(...tag([tall ? dtRect(p, d.y, q, 0.5, 'F-FURN') : dtRect(d.x, p, 0.5, q, 'F-FURN')]));
    }
  });
  if (terrace) {
    if (plan.roof) {
      const line = (d, o) => ({ k: 'p', close: true, layer: 'PARAPET', pts: d > 0 ? flInset(plan.pts, d) : dtOffset(plan.pts, -d), pen: 'thin', ...o });
      if (plan.roof.rail === 'parapet') { over.push(line(-0.05), line(0.25)); dtRing(plan.pts, 1.5, (x, y, ux, uy) => { const s = pip([x - uy * 0.1, y + ux * 0.1], plan.pts) ? 1 : -1; over.push(dtLine([x + uy * 0.05 * s, y - ux * 0.05 * s], [x - uy * 0.25 * s, y + ux * 0.25 * s], 'PARAPET', 'thin')); }); }   // coping, wider than the wall on both sides, with its joints
      else dtRing(plan.pts, 1.5, (x, y) => over.push(dtCircle(x, y, 0.05, 'PARAPET', { fill: '#3F5F28' })));   // railing posts
      dtRing(flInset(plan.pts, 0.42), 8, (x, y) => over.push(dtCircle(x, y, 0.12, 'DRAINAGE', { fill: '#fff' }), dtLine([x - 0.085, y - 0.085], [x + 0.085, y + 0.085], 'DRAINAGE'), dtLine([x + 0.085, y - 0.085], [x - 0.085, y + 0.085], 'DRAINAGE')));   // floor drains on the gutter line
    }
    over.push(...shapes);
  }
  return { under, over };
}
