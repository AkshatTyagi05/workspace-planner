/* Wall-mounted fittings (screens, whiteboards, team walls, proposed artwork), worked out from the plan each time it is drawn (never stored in it):
   AV screens and whiteboards in meeting rooms, team walls beside open collaboration areas.
   They only go on solid walls, clear of doors, columns and furniture; where nothing fits, nothing is drawn. */
function dtSolidWalls(plan) {                            // partitions that are not glass and not the outer wall
  return ((plan.arch && plan.arch.walls) || []).filter(w => w.kind !== 'exterior' && !['glass', 'exterior'].includes(dtWallType(plan, w))).map(w => ({ ...w, half: dtWallT(dtWallType(plan, w), w.kind) / 2 }));
}
function dtMount(plan, z, solid, len, depth, pref, order) {   // first clear place for a strip `len` long on the walls of a zone
  const r = z.rect, D = DT_STD.fittings, box = f => f.sh === 'c' ? { x: f.cx - f.r, y: f.cy - f.r, w: 2 * f.r, h: 2 * f.r } : f;
  const busy = [...(z.furn || []).map(box), ...(plan.cols || []).map(dtColBox), ...((plan.arch && plan.arch.doors) || []).filter(d => !d.missing).flatMap(d => [...(d.clear || []), { x: Math.min(d.x1, d.x2) - 0.1, y: Math.min(d.y1, d.y2) - 0.1, w: Math.abs(d.x2 - d.x1) + 0.2, h: Math.abs(d.y2 - d.y1) + 0.2 }])];
  for (const side of order) {
    const hz = side === 'N' || side === 'S', at = side === 'N' ? r.y : side === 'S' ? r.y + r.h : side === 'W' ? r.x : r.x + r.w, lo = hz ? r.x : r.y, hi = lo + (hz ? r.w : r.h), p = hz ? pref[0] : pref[1]; let best = null;
    solid.forEach(w => {
      const flat = hz ? Math.abs(w.y1 - w.y2) < 1e-6 && Math.abs(w.y1 - at) < 0.02 : Math.abs(w.x1 - w.x2) < 1e-6 && Math.abs(w.x1 - at) < 0.02; if (!flat) return;
      const a = Math.max(lo, hz ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2)) + 0.12, b = Math.min(hi, hz ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2)) - 0.12;
      for (let u = a; u + len <= b + 1e-6; u += 0.1) {
        const off = D.offset + w.half, s = { x: hz ? u : side === 'W' ? at + off : at - off - depth, y: hz ? side === 'N' ? at + off : at - off - depth : u, w: hz ? len : depth, h: hz ? depth : len };
        if (busy.some(q => dtOverlap(s, q))) continue; const c = Math.abs(u + len / 2 - p); if (!best || c < best.c - 1e-9) best = { c, s, side };
      }
    });
    if (best) return best;
  }
  return null;
}
function dtFittings(plan, only) {                        // [{zi, kind: 'av' | 'board' | 'team', box, side, prims}]
  const D = DT_STD.fittings, out = [], solid = dtSolidWalls(plan); if (!solid.length) return out;
  (plan.zones || []).forEach((z, zi) => {
    if (only != null && zi !== only) return;
    const tb = (z.furn || []).filter(f => /table/.test(f.t)).sort((a, b) => (b.w * b.h || b.r * b.r * 3) - (a.w * a.h || a.r * a.r * 3))[0], r = z.rect;
    const pref = tb ? [tb.sh === 'c' ? tb.cx : tb.x + tb.w / 2, tb.sh === 'c' ? tb.cy : tb.y + tb.h / 2] : [r.x + r.w / 2, r.y + r.h / 2], wide = tb && tb.sh !== 'c' ? tb.w >= tb.h : r.w >= r.h, ends = wide ? ['W', 'E'] : ['N', 'S'], sides = wide ? ['N', 'S'] : ['W', 'E'];
    const put = (kind, lens, depth, order) => { for (const l of lens) { const m = dtMount(plan, z, solid, l, depth, pref, order); if (m) { out.push({ zi, kind, box: m.s, side: m.side, prims: dtFitting(kind, m.s) }); return m.side; } } return null; };
    let used = null;
    if (D.avZones.includes(z.zid) && !(z.furn || []).some(f => /^(tv|av|media)$/.test(f.t))) used = put('av', [D.av], D.avDepth, [...ends, ...sides]);
    if (D.boardZones.includes(z.zid)) put('board', D.board, D.boardDepth, [...sides, ...ends].filter(q => q !== used));
    if (D.teamZones.includes(z.zid)) put('team', D.team, D.teamDepth, [...ends, ...sides]);
    if (D.artZones.includes(z.zid)) put('art', D.art, D.artDepth, [...sides, ...ends]);
  });
  return out;
}
function dtFitting(kind, b) {
  const hz = b.w >= b.h, L = 'F-FURN';
  if (kind === 'av') return [dtRect(b.x, b.y, b.w, b.h, L, { fill: '#222' })];
  if (kind === 'art') return [dtRect(b.x, b.y, b.w, b.h, L, { fill: '#fff' }), ...Array.from({ length: Math.floor((hz ? b.w : b.h) / 0.15) }, (_, i) => hz ? dtLine([b.x + i * 0.15, b.y + b.h], [b.x + i * 0.15 + 0.1, b.y], L) : dtLine([b.x, b.y + i * 0.15 + 0.1], [b.x + b.w, b.y + i * 0.15], L))];   // proposed artwork: hatched strip
  const m = hz ? dtLine([b.x, b.y + b.h / 2], [b.x + b.w, b.y + b.h / 2], L) : dtLine([b.x + b.w / 2, b.y], [b.x + b.w / 2, b.y + b.h], L);
  if (kind === 'board') return [dtRect(b.x, b.y, b.w, b.h, L, { fill: '#fff' }), m];
  const out = [dtRect(b.x, b.y, b.w, b.h, L, { fill: '#999' })], n = Math.round((hz ? b.w : b.h) / 0.6);   // team wall: panels
  for (let i = 1; i < n; i++) out.push(hz ? dtLine([b.x + i * b.w / n, b.y], [b.x + i * b.w / n, b.y + b.h], L) : dtLine([b.x, b.y + i * b.h / n], [b.x + b.w, b.y + i * b.h / n], L));
  return out;
}
