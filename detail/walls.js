/* Double-line walls with clean joints, glazed fronts, doors and hatched columns. Reads plan.arch (walls, doors). */
const dtOnOutline = (plan, x, y) => (plan.pts || []).some((a, i) => { const b = plan.pts[(i + 1) % plan.pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) return false; const u = ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l; return u > -0.03 && u < l + 0.03 && Math.abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / l < 0.03; });
const dtColBox = c => c.shape === 'circ' ? { x: c.x - c.w / 2, y: c.y - c.w / 2, w: c.w, h: c.w } : typeof colRect === 'function' ? colRect(c) : c;
const dtOnRect = (w, r) => (Math.abs(w.y1 - w.y2) < 1e-6
    ? (Math.abs(w.y1 - r.y) < 0.02 || Math.abs(w.y1 - r.y - r.h) < 0.02) && (w.x1 + w.x2) / 2 > r.x && (w.x1 + w.x2) / 2 < r.x + r.w
    : (Math.abs(w.x1 - r.x) < 0.02 || Math.abs(w.x1 - r.x - r.w) < 0.02) && (w.y1 + w.y2) / 2 > r.y && (w.y1 + w.y2) / 2 < r.y + r.h);
const dtGlassWall = (plan, w) => w.kind === 'partition' && (plan.zones || []).some(z => z.enclosed && DT_STD.glazedZones.includes(z.zid) && dtOnRect(w, z.rect));
const dtOuterWall = (plan, w) => dtOnOutline(plan, w.x1, w.y1) && dtOnOutline(plan, w.x2, w.y2) && dtOnOutline(plan, (w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);   // the outer wall is already there
const dtDoubleWall = (plan, w) => w.kind === 'shared' && (plan.zones || []).some(z => z.enclosed && DT_STD.double.zones.includes(z.zid) && dtOnRect(w, z.rect));
function dtWallType(plan, w) {
  if (w.kind === 'exterior' || dtOuterWall(plan, w)) return 'exterior';
  const zs = (plan.zones || []).filter(z => z.enclosed && dtOnRect(w, z.rect)), own = zs.map(z => z.wallType).find(Boolean), light = w.kind === 'shared' ? 'shared' : 'partition';
  if (own) return own === 'light' ? light : ['block', 'double', 'glass'].includes(own) ? own : light;
  return dtGlassWall(plan, w) ? 'glass' : dtDoubleWall(plan, w) ? 'double' : zs.some(z => DT_STD.block.zones.includes(z.zid)) ? 'block' : light;
}
const dtWallT = (type, kind) => type === 'double' ? DT_STD.double.t : type === 'block' ? DT_STD.block.t : DT_STD.wall[type] || DT_STD.wall[kind] || 0.1;
function dtWallRects(plan, rounds) {                     // inner walls as rectangles; ends that run into a rounded corner are cut back
  rounds = rounds || dtRoundCorners(plan);
  return ((plan.arch && plan.arch.walls) || []).filter(w => w.kind !== 'exterior' && !dtOuterWall(plan, w)).flatMap(w => {
    const type = dtWallType(plan, w), t = dtWallT(type, w.kind), hz = Math.abs(w.y1 - w.y2) < 1e-6, vt = Math.abs(w.x1 - w.x2) < 1e-6; if (!hz && !vt) return [];
    let a = hz ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2), b = hz ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2); const caps = [];
    rounds.forEach(c => { if (!c.walls.includes(w)) return; const e = hz ? c.at[0] : c.at[1]; if (Math.abs(e - a) < 0.02) { a += c.r; caps.push(a); } else { b -= c.r; caps.push(b); } });
    return [{ w, type, t, hz, caps, rc: hz ? { x: a, y: w.y1 - t / 2, w: b - a, h: t } : { x: w.x1 - t / 2, y: a, w: t, h: b - a } }];
  });
}
function dtWalls(plan) {
  const A = plan.arch || {}, solid = [], glass = [], out = [], mid = [], rounds = dtRoundCorners(plan), rects = new Map(dtWallRects(plan, rounds).map(q => [q.w, q])), caps = [];
  (A.walls || []).filter(w => w.kind !== 'exterior' && !dtOuterWall(plan, w)).forEach(w => {
    const type = dtWallType(plan, w), t = dtWallT(type, w.kind), hz = Math.abs(w.y1 - w.y2) < 1e-6, vt = Math.abs(w.x1 - w.x2) < 1e-6;
    if (!hz && !vt) {                                        // angled outline edge
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l * t / 2, ny = dx / l * t / 2;
      out.push({ k: 'p', close: true, layer: 'A-WALL', pts: [[w.x1 + nx, w.y1 + ny], [w.x2 + nx, w.y2 + ny], [w.x2 - nx, w.y2 - ny], [w.x1 - nx, w.y1 - ny]] }); return;
    }
    const q = rects.get(w), rc = q.rc; if (type !== 'glass') q.caps.forEach(e => caps.push([hz, e, hz ? w.y1 : w.x1, t]));
    (type === 'glass' ? glass : solid).push(rc); if (type === 'double') mid.push(q.caps.length ? hz ? dtLine([rc.x, w.y1], [rc.x + rc.w, w.y1], 'A-WALL', 'thin') : dtLine([w.x1, rc.y], [w.x1, rc.y + rc.h], 'A-WALL', 'thin') : dtLine([w.x1, w.y1], [w.x2, w.y2], 'A-WALL', 'thin'));
  });
  out.push(...dtEnvelope(plan));
  const cap = ([a, b]) => caps.some(([hz, e, c, t]) => hz ? Math.abs(a[0] - e) < 2e-3 && Math.abs(b[0] - e) < 2e-3 && Math.abs((a[1] + b[1]) / 2 - c) < t / 2 : Math.abs(a[1] - e) < 2e-3 && Math.abs(b[1] - e) < 2e-3 && Math.abs((a[0] + b[0]) / 2 - c) < t / 2);   // no line across the wall where an arc carries on
  dtUnion(solid).forEach(([a, b]) => { if (!caps.length || !cap([a, b])) out.push(dtLine(a, b, 'A-WALL')); });
  rounds.forEach(c => out.push(...dtRoundWall(c, dtWallT(c.type, c.kind))));
  out.push(...mid);
  glass.forEach(r => {
    out.push(dtRect(r.x, r.y, r.w, r.h, 'A-GLASS'));
    const hz = r.w > r.h, n = Math.max(1, Math.round((hz ? r.w : r.h) / 1.2));
    out.push(hz ? dtLine([r.x, r.y + r.h / 2], [r.x + r.w, r.y + r.h / 2], 'A-GLASS') : dtLine([r.x + r.w / 2, r.y], [r.x + r.w / 2, r.y + r.h], 'A-GLASS'));
    for (let i = 0; i <= n; i++) out.push(hz ? dtRect(r.x + i * (r.w - 0.05) / n, r.y, 0.05, r.h, 'A-WALL', { pen: 'med' }) : dtRect(r.x, r.y + i * (r.h - 0.05) / n, r.w, 0.05, 'A-WALL', { pen: 'med' }));
  });
  return out;
}
const dtDoors = plan => ((plan.arch && plan.arch.doors) || []).flatMap(dtDoor);
const dtFireRating = d => typeof d.fireRating === 'number' ? d.fireRating : d.kind === 'exit' || d.fire || /fire/.test(d.openingType || '') ? DT_STD.fireDoor.exit : (d.kind !== 'opening' && DT_STD.fireDoor[d.coreType]) || 0;   // minutes, provisional
const dtFireDoor = d => dtFireRating(d) > 0;
function dtDoor(d) {
  const out = [];
  if (d.missing || typeof archDoorShapes !== 'function') return out;
  if (d.kind === 'opening') return [{ ...dtLine([d.x1, d.y1], [d.x2, d.y2], 'A-DOOR', 'thin'), dash: '4 3' }];
  {
    const s = archDoorShapes(d), fire = dtFireDoor(d), th = fire ? 0.06 : 0.04, [x1, y1, x2, y2] = s.gap;
    const jw = Math.abs(y1 - y2) < 1e-6 ? [0.07, 0.12] : [0.12, 0.07];
    [[x1, y1], [x2, y2]].forEach(([x, y]) => out.push(dtRect(x - jw[0] / 2, y - jw[1] / 2, jw[0], jw[1], 'A-DOOR', { fill: '#000' })));   // jambs, along the wall
    s.leaves.forEach(([hx, hy, ox, oy]) => {
      const l = Math.hypot(ox - hx, oy - hy), nx = -(oy - hy) / l * th, ny = (ox - hx) / l * th, ex = Math.abs(y1 - y2) < 1e-6 ? (hx - x1 < x2 - hx ? 1 : -1) : 0, ey = ex ? 0 : (hy - y1 < y2 - hy ? 1 : -1);
      out.push({ k: 'p', close: true, layer: 'A-DOOR', ...(fire ? { fill: '#000' } : {}), pts: [[hx, hy], [ox, oy], [ox + nx, oy + ny], [hx + nx, hy + ny]] });
      const a0 = Math.atan2(oy - hy, ox - hx); let da = Math.atan2(ey, ex) - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
      out.push({ k: 'p', layer: 'A-DOOR', pen: 'thin', pts: Array.from({ length: 13 }, (_, i) => [hx + l * Math.cos(a0 + da * i / 12), hy + l * Math.sin(a0 + da * i / 12)]) });
    });
    (s.slide || []).forEach(l => out.push(dtLine([l[0], l[1]], [l[2], l[3]], 'A-DOOR')));
    (s.pocket || []).forEach(l => out.push({ ...dtLine([l[0], l[1]], [l[2], l[3]], 'A-DOOR', 'thin'), dash: '4 3' }));
  }
  return out;
}
function dtColumns(plan) {
  const out = [];
  (plan.cols || []).forEach(c => {
    const r = dtColBox(c), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    if (c.shape === 'circ' || c.shape === 'circle' || c.shape === 'round') { out.push(dtCircle(cx, cy, r.w / 2, 'S-COLS', { fill: DT_STD.column })); return; }
    out.push(dtRect(r.x, r.y, r.w, r.h, 'S-COLS', { fill: DT_STD.column }));
    for (let d = 0.08; d < r.w + r.h; d += 0.08) out.push(dtLine([r.x + Math.min(d, r.w), r.y + Math.max(0, d - r.w)], [r.x + Math.max(0, d - r.h), r.y + Math.min(d, r.h)], 'S-COLS', 'thin'));
  });
  return out;
}
/* Outer wall: two mitred lines around the floor outline (outward), window frames along it, openings at entry doors. */
function dtOffset(pts, d) {
  let area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const sg = area > 0 ? 1 : -1, n = pts.length;
  const edge = i => { const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = sg * (b[1] - a[1]) / l, ny = -sg * (b[0] - a[0]) / l; return { a: [a[0] + nx * d, a[1] + ny * d], u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; };
  return pts.map((_, i) => { const p = edge((i + n - 1) % n), q = edge(i), den = p.u[0] * q.u[1] - p.u[1] * q.u[0];
    if (Math.abs(den) < 1e-9) return q.a; const t = ((q.a[0] - p.a[0]) * q.u[1] - (q.a[1] - p.a[1]) * q.u[0]) / den; return [p.a[0] + p.u[0] * t, p.a[1] + p.u[1] * t]; });
}
function dtMullions(l) {                                  // equal bays: the preferred module whose bays come closest to its nominal size
  const c = DT_STD.facade.module.map(m => { const n = Math.max(1, Math.round(l / m)); return { n, e: Math.abs(l / n - m) / m }; });
  return c[1].e < c[0].e - 0.02 ? c[1].n : c[0].n;
}
function dtEnvelope(plan) {
  if (plan.floorKind === 'terrace') return [];             // a roof has a parapet instead (site.js)
  const t = DT_STD.wall.exterior, out = [], A = plan.arch || {};
  const doors = (A.doors || []).filter(d => !d.missing);
  const rings = [plan.pts, dtOffset(plan.pts, t)], panes = (A.envelope && A.envelope.glazing) || [];
  plan.pts.forEach((a, i) => {
    const b = plan.pts[(i + 1) % plan.pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) return;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], along = (x, y) => (x - a[0]) * u[0] + (y - a[1]) * u[1], off = (x, y) => Math.abs((x - a[0]) * u[1] - (y - a[1]) * u[0]);
    const gaps = doors.filter(d => off(d.x1, d.y1) < 0.06 && off(d.x2, d.y2) < 0.06).map(d => [along(d.x1, d.y1), along(d.x2, d.y2)].sort((p, q) => p - q));
    let sv = [[0, L]]; const n = (() => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = [u[1], -u[0]]; return typeof pip === 'function' && pip([m[0] + q[0] * 0.05, m[1] + q[1] * 0.05], plan.pts) ? [-q[0], -q[1]] : q; })();   // solid stretches of this side get a masonry hatch
    [...gaps, ...panes.filter(g => off(g.x1, g.y1) < 0.06 && off(g.x2, g.y2) < 0.06).map(g => [along(g.x1, g.y1), along(g.x2, g.y2)].sort((p, q) => p - q))].forEach(([g0, g1]) => { sv = sv.flatMap(([p, q]) => g1 <= p || g0 >= q ? [[p, q]] : [[p, g0], [g1, q]].filter(([m, k]) => k - m > 0.02)); });
    sv.forEach(([p, q]) => { for (let v = p - t + DT_STD.facade.hatch; v < q; v += DT_STD.facade.hatch) { const d0 = Math.max(0, p - v), d1 = Math.min(t, q - v); if (d1 - d0 > 0.02) out.push(dtLine([a[0] + u[0] * (v + d0) + n[0] * d0, a[1] + u[1] * (v + d0) + n[1] * d0], [a[0] + u[0] * (v + d1) + n[0] * d1, a[1] + u[1] * (v + d1) + n[1] * d1], 'A-WALL', 'thin')); } });
    rings.forEach(ring => {
      const s = ring[i], e = ring[(i + 1) % ring.length], s0 = along(s[0], s[1]), s1 = along(e[0], e[1]);
      let iv = [[s0, s1]];
      gaps.forEach(([g0, g1]) => { iv = iv.flatMap(([p, q]) => g1 <= p || g0 >= q ? [[p, q]] : [[p, g0], [g1, q]].filter(([m, n]) => n - m > 1e-3)); });
      const at = v => [s[0] + u[0] * (v - s0), s[1] + u[1] * (v - s0)];
      iv.forEach(([p, q]) => out.push(dtLine(at(p), at(q), 'A-WALL')));
    });
  });
  ((A.envelope && A.envelope.glazing) || []).forEach(g => {
    const l = Math.hypot(g.x2 - g.x1, g.y2 - g.y1); if (l < 1e-6) return;   // any direction, so angled facades get their windows too
    let nx = -(g.y2 - g.y1) / l, ny = (g.x2 - g.x1) / l; const cx = (g.x1 + g.x2) / 2, cy = (g.y1 + g.y2) / 2;
    if (typeof pip === 'function' && pip([cx + nx * 0.05, cy + ny * 0.05], plan.pts)) { nx = -nx; ny = -ny; }
    const off = (x, y, d) => [x + nx * d, y + ny * d];
    out.push(dtLine(off(g.x1, g.y1, t / 2), off(g.x2, g.y2, t / 2), 'A-GLASS'));
    const ux = (g.x2 - g.x1) / l, uy = (g.y2 - g.y1) / l, m = DT_STD.facade.mullion / 2, k = dtMullions(l);
    for (let i = 1; i < k; i++) { const x = g.x1 + ux * l * i / k, y = g.y1 + uy * l * i / k; out.push({ k: 'p', close: true, layer: 'A-WALL', pen: 'med', pts: [[x - ux * m, y - uy * m], [x + ux * m, y + uy * m], off(x + ux * m, y + uy * m, t), off(x - ux * m, y - uy * m, t)] }); }
    [[g.x1, g.y1], [g.x2, g.y2]].forEach(([x, y]) => out.push(dtLine([x, y], off(x, y, t), 'A-WALL', 'med')));
  });
  return out;
}
