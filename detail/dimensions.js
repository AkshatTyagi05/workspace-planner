/* Dimension sheet: outline and core dimensions, a chain through every row of rooms (EQ where rooms repeat), and supplied levels, ramps,
   raised floors and site notes. Every figure is measured from the plan's own geometry; nothing is drawn for data the plan does not hold.
   Optional project data, S.floor.annot (metres in plan coordinates, levels in mm):
   { verified: true, levels: [{x, y, mm, label}], ramps: [{x, y, w, h, from, to, dir: 'N'|'E'|'S'|'W'}], raised: [{x, y, w, h, mm}], notes: [{x, y, text}] } */
const dtMM = v => Math.round(v * 1000);
const dtBoxOf = (x, y, w, h) => ({ x: x - w / 2, y: y - h / 2, w, h });
const dtNumBox = (hz, m, at, text, h) => { const w = String(text).length * 0.78 * h; return hz ? dtBoxOf(m, at - h * 0.8, w, h * 1.3) : dtBoxOf(at - h * 0.8, m, h * 1.3, w); };
function dtRuns(rooms, hz) {                             // rows of touching rooms of the same depth: [[room, ...], ...]
  const g = new Map(), a = r => hz ? r.x : r.y, l = r => hz ? r.w : r.h;
  rooms.forEach(z => { const r = z.rect, key = `${Math.round((hz ? r.y : r.x) * 40)}|${Math.round((hz ? r.h : r.w) * 40)}`; (g.get(key) || g.set(key, []).get(key)).push(z); });
  const out = [];
  g.forEach(list => { list.sort((p, q) => a(p.rect) - a(q.rect)); let run = []; list.forEach(z => { const e = run[run.length - 1]; if (e && Math.abs(a(z.rect) - a(e.rect) - l(e.rect)) > 0.03) { out.push(run); run = []; } run.push(z); }); if (run.length) out.push(run); });
  return out;
}
function dtEqual(vals) {                                 // stretches of three or more equal spaces: [[first, last], ...]
  const out = []; for (let i = 0; i + 1 < vals.length;) { let j = i; while (j + 2 < vals.length && Math.abs((vals[j + 2] - vals[j + 1]) - (vals[i + 1] - vals[i])) < 0.005) j++; if (j - i >= 2) out.push([i, j]); i = j + 1; }
  return out;
}
function dtCoreDims(plan, k) {                           // around each group of touching cores
  const out = [], boxes = [], h = DT_STD.text.dim * k, left = new Set(plan.cores || []), near = 0.12, far = 0.12 + 1.6 * h;
  while (left.size) {
    const g = [[...left][0]]; left.delete(g[0]); for (let i = 0; i < g.length; i++) [...left].forEach(q => { if (dtOverlap(g[i], q, 0.05)) { g.push(q); left.delete(q); } });
    const x0 = Math.min(...g.map(c => c.x)), y0 = Math.min(...g.map(c => c.y)), x1 = Math.max(...g.map(c => c.x + c.w)), y1 = Math.max(...g.map(c => c.y + c.h)), seen = new Set();
    [[true, g.filter(c => c.y < y0 + 0.02), y0 - near, x0, x1], [true, g.filter(c => c.y + c.h > y1 - 0.02), y1 + far, x0, x1], [false, g.filter(c => c.x < x0 + 0.02), x0 - near, y0, y1], [false, g.filter(c => c.x + c.w > x1 - 0.02), x1 + far, y0, y1]].forEach(([hz, cs, at, a, b]) => {
      const v = [...new Set([a, b, ...cs.flatMap(c => hz ? [c.x, c.x + c.w] : [c.y, c.y + c.h])].map(q => Math.round(q * 1000) / 1000))].sort((p, q) => p - q), key = hz + v.join(); if (seen.has(key)) return; seen.add(key);
      out.push(...dtChain(v, at, hz, k)); boxes.push(hz ? { x: a, y: at - 1.5 * h, w: b - a, h: 1.8 * h } : { x: at - 1.5 * h, y: a, w: 1.8 * h, h: b - a });
    });
  }
  return { prims: out, boxes };
}
function dtEdgeDims(plan, k) {                           // each side of an outline that is not a plain rectangle, sloping sides along their length
  const out = [], p = plan.pts || [], h = DT_STD.text.dim * k; if (p.length <= 4 && p.every((a, i) => { const b = p[(i + 1) % p.length]; return Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6; })) return out;
  const arcs = dtArcs(p), curved = new Set(arcs.flatMap(c => Array.from({ length: c.n }, (_, i) => (c.from + i) % p.length)));
  arcs.forEach(c => { const m = p[(c.from + Math.floor(c.n / 2)) % p.length], l = Math.hypot(m[0] - c.c[0], m[1] - c.c[1]) || 1, u = [(m[0] - c.c[0]) / l, (m[1] - c.c[1]) / l], s = typeof pip === 'function' && pip([m[0] + u[0] * 0.3, m[1] + u[1] * 0.3], p) ? -1 : 1, q = d => [m[0] + u[0] * s * d, m[1] + u[1] * s * d], o = DT_STD.wall.exterior; out.push(dtLine(q(o), q(o + 4 * k), 'A-DIMS'), dtText(...q(o + 4 * k + 1.8 * h), `R ${dtMM(c.r)}`, h, { layer: 'A-DIMS', halo: true })); });   // curved sides by their radius
  p.forEach((a, i) => {
    if (curved.has(i)) return;
    const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), flat = Math.abs(a[1] - b[1]) < 1e-6, up = Math.abs(a[0] - b[0]) < 1e-6; if (l < 0.3 || (flat && l > plan.bb.w - 0.01) || (up && l > plan.bb.h - 0.01)) return;   // a full side is already the overall figure
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; let n = [u[1], -u[0]]; if (typeof pip === 'function' && pip([(a[0] + b[0]) / 2 + n[0] * 0.05, (a[1] + b[1]) / 2 + n[1] * 0.05], p)) n = [-n[0], -n[1]];
    const o = DT_STD.wall.exterior + 1.5 * k, A = [a[0] + n[0] * o, a[1] + n[1] * o], B = [b[0] + n[0] * o, b[1] + n[1] * o], m = o + h * 0.9; let rot = Math.atan2(u[1], u[0]) * 180 / Math.PI; if (rot > 90) rot -= 180; if (rot <= -90) rot += 180; if (Math.abs(rot - 90) < 1e-6) rot = -90;
    out.push(dtLine(A, B, 'A-DIMS')); [A, B].forEach(q => out.push(dtLine([q[0] - (u[0] - n[0]) * h * 0.4, q[1] - (u[1] - n[1]) * h * 0.4], [q[0] + (u[0] - n[0]) * h * 0.4, q[1] + (u[1] - n[1]) * h * 0.4], 'A-DIMS', 'med')));
    out.push(dtText((a[0] + b[0]) / 2 + n[0] * m, (a[1] + b[1]) / 2 + n[1] * m, dtMM(l), Math.min(h, l / 3), { layer: 'A-DIMS', rot }));
  });
  return out;
}
function dtTextBoxes(prims) { return prims.filter(p => p.k === 't').map(p => { const w = (String(p.text).length * 0.92 + 0.5) * p.h, h = p.h * 2; return p.rot ? dtBoxOf(p.at[0], p.at[1], h, w) : dtBoxOf(p.at[0], p.at[1], w, h); }); }
/* Rooms: one chain along each row, one depth per row. Lines keep clear of names, door swings and columns where the room allows it.
   Returns {prims, dims: [{zi, axis, mm, eq}], skipped: [zi]} */
function dtRoomDims(plan, k, tagPrims) {
  const out = [], dims = [], skipped = [], h = DT_STD.text.dim * k, Z = plan.zones || [], pool = Z.filter(z => z.enclosed && z.zid !== 'SPARE'), idx = new Map(Z.map((z, i) => [z, i]));
  const soft = dtTagBusy(plan).filter(o => o[1] < 6), tags = dtTextBoxes(tagPrims || []), texts = [], lines = [], left = new Set(pool), all = [true, false].flatMap(hz => dtRuns(pool, hz).map(r => ({ hz, r }))), alone = new Set(), wall = 0.18;
  const cost = (line, tx) => { let s = 0; soft.forEach(o => { if (dtOverlap(line, o[0])) s += 0.5; tx.forEach(t => { if (dtOverlap(t, o[0])) s += 2; }); }); tags.forEach(t => { if (dtOverlap(line, t)) s += 12; tx.forEach(q => { if (dtOverlap(q, t)) s += 30; }); }); texts.forEach(t => { if (dtOverlap(line, t)) s += 30; tx.forEach(q => { if (dtOverlap(q, t)) s += 30; }); }); lines.forEach(l => { tx.forEach(q => { if (dtOverlap(q, l)) s += 30; }); }); return s; };
  const thin = (hz, a, b, at) => hz ? { x: a, y: at - 0.01, w: b - a, h: 0.02 } : { x: at - 0.01, y: a, w: 0.02, h: b - a };
  while (left.size) {
    let best = null;                                      // the longest row still without a chain
    all.forEach(({ hz, r }) => { let part = []; [...r, null].forEach(z => { if (z && left.has(z) && !(alone.has(z) && part.length) && !(part.length && alone.has(part[0]))) { part.push(z); return; } if (part.length && (!best || part.length > best.r.length)) best = { hz, r: part }; part = z && left.has(z) ? [z] : []; }); });
    const { hz, r } = best, A = q => hz ? q.x : q.y, W = q => hz ? q.w : q.h, r0 = r[0].rect, c0 = hz ? r0.y : r0.x, c1 = c0 + (hz ? r0.h : r0.w), vals = [A(r0), ...r.map(z => A(z.rect) + W(z.rect))]; r.forEach(z => left.delete(z));
    const eq = dtEqual(vals), isEq = i => eq.some(([p, q]) => i >= p && i <= q), label = (mm, i) => isEq(i) ? 'EQ' : mm, midOf = (p, q) => { const i = (p + q) >> 1; return (vals[i] + vals[i + 1]) / 2; }; let pick = null;   // the overall figure stands in the middle room, off the partitions
    for (let at = c0 + wall + 1.5 * h + (eq.length ? 2.2 * h : 0); at <= c1 - wall; at += 0.1) {
      const tx = r.map((z, i) => dtNumBox(hz, (vals[i] + vals[i + 1]) / 2, at, label(dtMM(vals[i + 1] - vals[i]), i), Math.min(h, (vals[i + 1] - vals[i]) / 3))), ov = eq.map(([p, q]) => dtNumBox(hz, midOf(p, q), at - 2.2 * h, `${dtMM(vals[q + 1] - vals[p])} = ${q - p + 1} EQ`, h));
      const s = cost(thin(hz, vals[0], vals[vals.length - 1], at), [...tx, ...ov]) + (eq.length ? cost(thin(hz, vals[0], vals[vals.length - 1], at - 2.2 * h), []) : 0) + Math.min(at - c0, c1 - at) * 0.05; if (!pick || s < pick.s) pick = { s, at, tx: [...tx, ...ov] };
    }
    if (pick && pick.s < 12) {
      out.push(...dtChain(vals, pick.at, hz, k, label)); lines.push(thin(hz, vals[0], vals[vals.length - 1], pick.at)); texts.push(...pick.tx);
      eq.forEach(([p, q]) => { out.push(...dtChain([vals[p], vals[q + 1]], pick.at - 2.2 * h, hz, k, mm => `${mm} = ${q - p + 1} EQ`, (midOf(p, q) - vals[p]) / (vals[q + 1] - vals[p]))); lines.push(thin(hz, vals[p], vals[q + 1], pick.at - 2.2 * h)); });
      r.forEach((z, i) => dims.push({ zi: idx.get(z), axis: hz ? 'x' : 'y', mm: dtMM(vals[i + 1] - vals[i]), eq: isEq(i) }));
    } else if (r.length > 1) { r.forEach(z => { alone.add(z); left.add(z); }); continue; }   // the row is too crowded for one line: try room by room
    else r.forEach(z => skipped.push([idx.get(z), hz ? 'x' : 'y']));
    let deep = null;
    r.forEach((z, i) => { const mm = dtMM(c1 - c0); for (let at = vals[i] + wall + 1.5 * h; at <= vals[i + 1] - wall; at += 0.1) for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) { const m = c0 + (c1 - c0) * f, tx = [dtNumBox(!hz, m, at, mm, h)], s = cost(thin(!hz, c0, c1, at), tx) + Math.min(at - vals[i], vals[i + 1] - at) * 0.05 + Math.abs(f - 0.5) * 0.3 + i * 0.01; if (!deep || s < deep.s) deep = { s, at, f, tx }; } });
    if (deep && deep.s < 12) {
      out.push(...dtChain([c0, c1], deep.at, !hz, k, null, deep.f)); lines.push(thin(!hz, c0, c1, deep.at)); texts.push(...deep.tx); r.forEach(z => dims.push({ zi: idx.get(z), axis: hz ? 'y' : 'x', mm: dtMM(c1 - c0), eq: false }));
    } else r.forEach(z => skipped.push([idx.get(z), hz ? 'y' : 'x']));
  }
  return { prims: out, dims, skipped };
}
/* Levels, ramps, raised floors and site notes, only where they are supplied. Entries with missing or bad numbers are left out */
function dtAnnotations(plan, k) {
  const N = plan.annot || {}, out = [], h = DT_STD.text.sub * k, num = (...v) => v.every(q => typeof q === 'number' && isFinite(q)), sign = v => (v > 0 ? '+' : v < 0 ? '-' : '±') + Math.abs(Math.round(v)), list = q => Array.isArray(q) ? q.filter(Boolean) : [];
  list(N.raised).forEach(q => {
    if (!num(q.x, q.y, q.w, q.h, q.mm) || q.w <= 0 || q.h <= 0) return;
    for (let d = 0.6; d < q.w + q.h; d += 0.6) out.push(dtLine([q.x + Math.min(d, q.w), q.y + Math.max(0, d - q.w)], [q.x + Math.max(0, d - q.h), q.y + Math.min(d, q.h)], 'A-FLOOR', 'thin'));
    out.push(dtRect(q.x, q.y, q.w, q.h, 'A-FLOOR', { dash: '6 3' }), dtText(q.x + q.w / 2, q.y + q.h / 2, `RAISED FLOOR ${sign(q.mm)}`, Math.min(h, q.w / 16), { halo: true }));
  });
  list(N.ramps).forEach(q => {
    if (!num(q.x, q.y, q.w, q.h, q.from, q.to) || q.w <= 0 || q.h <= 0 || q.from === q.to || !'NESW'.includes(q.dir || '-')) return;
    const hz = q.dir === 'E' || q.dir === 'W', up = q.to > q.from, run = hz ? q.w : q.h, s = (q.dir === 'E' || q.dir === 'S' ? 1 : -1) * (up ? 1 : -1), c = [q.x + q.w / 2, q.y + q.h / 2], L = run * 0.4, P = (u, v) => hz ? [c[0] + u, c[1] + v] : [c[0] + v, c[1] + u];   // the arrow points uphill
    out.push(dtRect(q.x, q.y, q.w, q.h, 'A-FLOOR', { fill: '#fff', stroke: '#000' }), dtLine(P(-L * s, 0), P(L * s, 0), 'A-TEXT'), dtLine(P(L * s, 0), P((L - 0.2) * s, 0.12), 'A-TEXT'), dtLine(P(L * s, 0), P((L - 0.2) * s, -0.12), 'A-TEXT'));
    const slope = run * 1000 / Math.abs(q.to - q.from); out.push(dtText(...P(0, 0), `RAMP UP 1:${Math.round(slope * 10) / 10}`, Math.min(h, run / 16), { halo: true, rot: hz ? 0 : -90 }));
  });
  list(N.levels).forEach(q => {
    if (!num(q.x, q.y, q.mm)) return; const e = 1.6 * k;
    out.push(dtCircle(q.x, q.y, e, 'A-TEXT', { fill: '#fff' }), dtLine([q.x - 1.5 * e, q.y], [q.x + 1.5 * e, q.y], 'A-TEXT'), dtLine([q.x, q.y - 1.5 * e], [q.x, q.y + 1.5 * e], 'A-TEXT'), dtText(q.x + 1.8 * e, q.y - h * 0.7, `${q.label ? String(q.label).toUpperCase() + ' ' : 'LVL '}${sign(q.mm)}`, h, { anchor: 'start', halo: true }));
  });
  list(N.notes).forEach(q => { if (!num(q.x, q.y) || !q.text) return; out.push(dtCircle(q.x, q.y, 0.4 * k, 'A-TEXT', { fill: '#000' }), dtLine([q.x, q.y], [q.x + 3 * k, q.y - 3 * k], 'A-TEXT', 'thin'), dtText(q.x + 3.4 * k, q.y - 3 * k, String(q.text).toUpperCase(), h, { anchor: 'start', halo: true })); });
  return out;
}
function dtDimensionSheet(plan, k) {
  const site = plan.annot && plan.annot.verified ? '' : ' / AS SITE', core = dtCoreDims(plan, k), tags = dtTags(plan, k, core.boxes), rooms = dtRoomDims(plan, k, tags);
  const drop = new Set(rooms.skipped.map(([zi]) => plan.zones[zi].label));
  return { prims: [...tags, ...dtDimensions(plan, k, site), ...dtEdgeDims(plan, k), ...core.prims, ...rooms.prims, ...dtAnnotations(plan, k)], rooms, notes: [
    'All dimensions are in millimetres. Read written figures; do not scale the drawing.',
    'Room dimensions run between partition centre lines, or to the inner face of an external wall. Core dimensions are to the outer faces of the core.',
    ...(site ? ['AS SITE: the outline, columns and cores are as entered in the planner and are not surveyed. Check them on site before setting out.'] : []),
    'EQ: equal spaces. The overall figure is given above them.',
    ...(plan.annot && Array.isArray(plan.annot.levels) && plan.annot.levels.length ? ['Levels are in millimetres above the datum supplied with the project.'] : ['Floor levels: not supplied, so none are shown.']),
    'Wall types and thicknesses are provisional.',
    ...(drop.size ? [`Not enough clear space to dimension fully: ${[...drop].join(', ')}.`] : [])] };
}
function dtWallRows(plan) {                              // wall types used on this floor, for the legend
  const S = DT_STD, used = new Set(((plan.arch && plan.arch.walls) || []).map(w => dtWallType(plan, w))), rows = [['exterior', 'External blockwork wall', S.wall.exterior], ['partition', 'Internal lightweight partition', S.wall.partition], ['block', 'Blockwork partition', S.block.t], ['double', 'Double blockwork partition', S.double.t], ['glass', 'Glazed partition', S.wall.glass]];
  if (used.has('shared')) used.add('partition'); if (plan.floorKind !== 'terrace') used.add('exterior'); const out = rows.filter(q => used.has(q[0])).map(q => [q[1], q[2]]), byT = new Map();
  (plan.cores || []).forEach(c => { const t = S.coreWall[c.type] ?? S.coreWall.other; (byT.get(t) || byT.set(t, new Set()).get(t)).add((DT_CORE_NAME[c.type] || 'other').toLowerCase().replace('a.h.u.', 'AHU').replace('elec.', 'electrical')); });
  [...byT].sort((a, b) => a[0] - b[0]).forEach(([t, n]) => out.push([`Core wall: ${n.size > 3 ? 'general' : [...n].join(', ')}`, t]));
  return out.map(([n, t], i) => ['W' + (i + 1), n.toUpperCase(), dtMM(t)]);
}
