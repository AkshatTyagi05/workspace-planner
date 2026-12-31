/* Floor finish, reflected ceiling and wall finish sheets. Everything is worked out from the plan each time and never stored in it.
   Defaults per room come from DT_STD.finish and are provisional. One room can differ:
   zone.floorFinish, zone.wallFinish (keys of DT_STD.floors / DT_STD.wallFinishes), zone.light (key of DT_STD.lights), zone.ceilMm (number). */
function dtRoomFinish(z) {
  const g = DT_STD.finish[(z.use === 'garden' ? 'planted' : DT_STD.finishByRole[z.role]) || DT_STD.finishByZone[z.zid] || 'open'], own = (v, set, d) => set[v] ? v : d;
  return { ...g, floor: own(z.floorFinish, DT_STD.floors, g.floor), wall: own(z.wallFinish, DT_STD.wallFinishes, g.wall), light: own(z.light, DT_STD.lights, g.light), ceil: typeof z.ceilMm === 'number' && isFinite(z.ceilMm) ? z.ceilMm : g.ceil };
}
const dtPoly = r => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
const dtInsideAll = (plan, r) => typeof pip !== 'function' || dtPoly(r).every(p => pip(p, plan.pts));
function dtCoreRoom(plan, c) { const s = dtCoreSides(plan, c); return { x: c.x + s.l, y: c.y + s.t, w: c.w - s.l - s.r, h: c.h - s.t - s.b }; }   // clear inside of a core
/* ---- hatching: parallel lines clipped to a region ---- */
function dtCross(poly, o, u) {                           // stretches of the line o + t*u inside a polygon
  const t = [], n = [-u[1], u[0]], d = p => (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1];
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], da = d(a), db = d(b); if ((da > 0) === (db > 0)) return; const f = da / (da - db), x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; t.push((x - o[0]) * u[0] + (y - o[1]) * u[1]); });
  t.sort((p, q) => p - q); const out = []; for (let i = 0; i + 1 < t.length; i += 2) out.push([t[i], t[i + 1]]); return out;
}
function dtHatch(polys, holes, pattern, k, o) {          // inside every polygon of `polys`, outside every rectangle of `holes`
  const out = [], P = polys[polys.length - 1], x0 = Math.min(...P.map(p => p[0])), y0 = Math.min(...P.map(p => p[1])), H = holes.map(q => Array.isArray(q) ? q : dtPoly(q));   // a hole may also be a polygon
  pattern.forEach(f => {
    let s = f.s || f.mm * k; while (s < 1.1 * k) s *= 2;   // real sizes are doubled where they would print as a grey block
    const a = f.a * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], d = P.map(p => (p[0] - x0) * n[0] + (p[1] - y0) * n[1]), max = Math.max(...d);
    for (let i = Math.floor(Math.min(...d) / s) + 1; i * s < max - 1e-6; i++) {
      const at = [x0 + n[0] * i * s, y0 + n[1] * i * s]; let iv = dtCross(P, at, u);
      polys.slice(0, -1).forEach(q => { const c = dtCross(q, at, u); iv = iv.flatMap(([p, r]) => c.map(([m, e]) => [Math.max(p, m), Math.min(r, e)]).filter(([m, e]) => e > m)); });
      H.forEach(q => { const c = dtCross(q, at, u); c.forEach(([m, e]) => { iv = iv.flatMap(([p, r]) => e <= p || m >= r ? [[p, r]] : [[p, m], [e, r]]); }); });
      iv.forEach(([p, r]) => { if (r - p > 0.02) out.push({ ...dtLine([at[0] + u[0] * p, at[1] + u[1] * p], [at[0] + u[0] * r, at[1] + u[1] * r], 'A-FLOOR', 'thin'), ...(f.dash ? { dash: f.dash } : {}), ...(o || {}) }); });
    }
  });
  return out;
}
/* ---- a short room tag near the middle of a room, off whatever is in `busy` ---- */
function dtRoomTag(r, lines, k, busy) {
  const n = Math.max(...lines.map(s => s.length)), turn = r.h > r.w * 1.5 && n * 0.92 * DT_STD.text.sub * k > r.w - 0.3, L = turn ? r.h : r.w, S = turn ? r.w : r.h;
  const h = Math.min(DT_STD.text.sub * k, (L - 0.2) / (n * 0.92), (S - 0.15) / (lines.length * 1.6)); if (h < 0.35 * k) return null;
  const a = n * 0.92 * h, b = lines.length * 1.6 * h, W = turn ? b : a, H = turn ? a : b, near = busy.filter(q => dtOverlap(q, r)); let best = null;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const q = { x: r.x + 0.1 + (r.w - 0.2 - W) * i / 8, y: r.y + 0.075 + (r.h - 0.15 - H) * j / 8, w: W, h: H }, s = near.filter(e => dtOverlap(e, q, 0.03)).length * 10 + Math.abs(i - 4) + Math.abs(j - 4); if (!best || s < best.s) best = { s, q };
  }
  const { q } = best, cx = q.x + W / 2, cy = q.y + H / 2;
  return { box: q, clear: best.s < 10, prims: lines.map((s, i) => { const o = (i - (lines.length - 1) / 2) * 1.55 * h; return dtText(turn ? cx + o : cx, turn ? cy : cy + o, s, h, { rot: turn ? -90 : 0, halo: true, bold: i === 0 && lines.length > 1 }); }) };
}
const dtShort = z => z.label.toUpperCase();
/* ---- floor finishes ---- */
function dtFlooring(plan, k) {
  const cols = (plan.cols || []).map(dtColBox), walls = dtWallRects(plan).map(w => w.rc), out = [], tags = [], used = new Set(), S = DT_STD.floors, zones = plan.zones || [], cores = plan.cores || [];
  const area = (polys, holes, key, r) => { used.add(key); out.push(...dtHatch(polys, holes, S[key].hatch, k)); if (r) out.push(dtRect(r.x, r.y, r.w, r.h, 'A-FLOOR', { pen: 'thin' })); };
  zones.forEach(z => {
    const r = z.rect, f = dtRoomFinish(z), t = z.zid === 'SPARE' ? null : dtRoomTag(r, [dtShort(z), S[f.floor].n.toUpperCase()], k, cols); if (t) tags.push(...t.prims);
    area([plan.pts, dtPoly(r)], [...cols, ...walls, ...(t ? [t.box] : [])].filter(q => dtOverlap(q, r)), f.floor, z.enclosed || z.zid === 'SPARE' ? null : r);
  });
  cores.forEach(c => { const f = DT_STD.finish[DT_STD.finishByCore[c.type]]; if (!f) return; area([dtPoly(dtCoreRoom(plan, c))], cols, f.floor, null); });
  area([plan.pts], [...cols, ...cores, ...zones.map(z => z.rect)], DT_STD.finish[plan.floorKind === 'terrace' ? 'paved' : 'corridor'].floor, null);
  return { prims: [...out, ...tags], legend: Object.keys(S).filter(q => used.has(q)).map(q => ({ text: S[q].n, draw: (x, y, w, h) => [...dtHatch([dtPoly({ x, y, w, h })], [], S[q].hatch, k), dtRect(x, y, w, h, 'A-FLOOR')] })) };
}
/* ---- reflected ceiling ---- */
const DT_CEIL = {                                        // symbol of each fixture, centred on (x, y); hz: long side across
  linear: (x, y, hz) => [dtRect(x - (hz ? 0.6 : 0.04), y - (hz ? 0.04 : 0.6), hz ? 1.2 : 0.08, hz ? 0.08 : 1.2, 'A-LIGHT')],
  panel: (x, y) => [dtRect(x - 0.3, y - 0.3, 0.6, 0.6, 'A-LIGHT', { fill: '#fff' }), dtRect(x - 0.22, y - 0.22, 0.44, 0.44, 'A-LIGHT', { pen: 'thin' })],
  down: (x, y) => [{ k: 'p', close: true, layer: 'A-CLNG', fill: '#333', pts: [[x, y - 0.1], [x + 0.1, y], [x, y + 0.1], [x - 0.1, y]] }],
  pendant: (x, y) => [dtCircle(x, y, 0.2, 'A-LIGHT', { fill: '#fff' }), dtLine([x - 0.2, y], [x + 0.2, y], 'A-LIGHT', 'thin'), dtLine([x, y - 0.2], [x, y + 0.2], 'A-LIGHT', 'thin')],
  profile: (x, y, hz, l = 2.4) => [0, 0.08].map(o => dtRounded(x - (hz ? l / 2 : 0.25) + o, y - (hz ? 0.25 : l / 2) + o, (hz ? l : 0.5) - 2 * o, (hz ? 0.5 : l) - 2 * o, 0.25, 'A-LIGHT')),
  sprinkler: (x, y) => [dtCircle(x, y, 0.08, 'F-SPRK', { fill: '#fff' }), dtLine([x - 0.15, y], [x + 0.15, y], 'F-SPRK'), dtLine([x, y - 0.15], [x, y + 0.15], 'F-SPRK')],
  supply: (x, y) => [dtRect(x - 0.3, y - 0.3, 0.6, 0.6, 'M-HVAC', { fill: '#fff' }), dtLine([x - 0.3, y - 0.3], [x + 0.3, y + 0.3], 'M-HVAC'), dtLine([x + 0.3, y - 0.3], [x - 0.3, y + 0.3], 'M-HVAC')],
  'return': (x, y) => [dtRect(x - 0.3, y - 0.3, 0.6, 0.6, 'M-HVAC', { fill: '#fff' }), ...[-0.18, -0.06, 0.06, 0.18].map(o => dtLine([x - 0.3, y + o], [x + 0.3, y + o], 'M-HVAC'))]
};
const DT_CEIL_SIZE = { linear: [1.2, 0.08], panel: [0.6, 0.6], down: [0.2, 0.2], pendant: [0.4, 0.4], profile: [2.4, 0.5], sprinkler: [0.3, 0.3], supply: [0.6, 0.6], 'return': [0.6, 0.6] };
function dtDeskRuns(z) {                                 // boxes round desks that touch, so lights follow the rows
  const left = (z.furn || []).filter(f => f.t === 'desk').map(f => ({ x: f.x, y: f.y, w: f.w, h: f.h })), out = [];
  while (left.length) { const g = [left.pop()]; for (let i = 0; i < g.length; i++) for (let j = left.length - 1; j >= 0; j--) if (dtOverlap(g[i], left[j], 0.08)) g.push(...left.splice(j, 1)); const x = Math.min(...g.map(q => q.x)), y = Math.min(...g.map(q => q.y)); out.push({ x, y, w: Math.max(...g.map(q => q.x + q.w)) - x, h: Math.max(...g.map(q => q.y + q.h)) - y }); }
  return out;
}
function dtCeiling(plan, k) {
  const C = DT_STD.ceiling, cols = (plan.cols || []).map(dtColBox), cores = plan.cores || [], zones = plan.zones || [], fix = [], lines = [], tags = [], wet = !!(plan.arch && plan.arch.cfg && plan.arch.cfg.sprinklered);
  const steps = []; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) steps.push([i * 0.3, j * 0.3]); steps.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const put = (type, x, y, r, busy, hz, l) => {          // the nearest clear spot to (x, y) inside r
    const [a, b] = DT_CEIL_SIZE[type], w = hz === false ? b : l || a, h = hz === false ? l || a : b;
    for (const [dx, dy] of steps) { const q = { x: x + dx - w / 2, y: y + dy - h / 2, w, h }; if (q.x < r.x + 0.05 || q.y < r.y + 0.05 || q.x + w > r.x + r.w - 0.05 || q.y + h > r.y + r.h - 0.05 || busy.some(e => dtOverlap(e, q, 0.05)) || !dtInsideAll(plan, q)) continue; busy.push(q); fix.push({ type, x: x + dx, y: y + dy, hz: hz !== false, l, box: q, prims: DT_CEIL[type](x + dx, y + dy, hz !== false, l) }); return true; }
    return false;
  };
  const grid = (r, px, py, f) => { const nx = Math.max(1, Math.round(r.w / px)), ny = Math.max(1, Math.round(r.h / py)); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) f(r.x + (i + 0.5) * r.w / nx, r.y + (j + 0.5) * r.h / ny); };
  const services = (r, busy) => {
    const a = r.w * r.h; if (a < 3) return; const m = Math.max(1, Math.round(a / C.supplyArea)), nx = Math.max(1, Math.round(Math.sqrt(m * r.w / r.h))), ny = Math.max(1, Math.ceil(m / nx)); let q = m;
    grid({ ...r }, r.w / nx, r.h / ny, (x, y) => { if (q-- > 0) put('supply', x - r.w / nx / 4, y, r, busy); });
    for (let i = 0, n = Math.max(1, Math.round(a / C.returnArea)); i < n; i++) put('return', r.w >= r.h ? r.x + r.w * (i + 0.5) / n + r.w / n / 4 : r.x + r.w * 0.75, r.w >= r.h ? r.y + r.h * 0.25 : r.y + r.h * (i + 0.5) / n + r.h / n / 4, r, busy);
    if (wet) { const sx = r.w / Math.ceil(r.w / C.sprinkler), sy = r.h / Math.ceil(r.h / C.sprinkler); grid(r, sx, sy, (x, y) => put('sprinkler', x, y, r, busy)); }
  };
  const level = (r, f, busy, name) => { const t = dtRoomTag(r, [...(name ? [name] : []), `CLG +${f.ceil}`], k, busy); if (t) { tags.push(...t.prims); busy.push(t.box); } };
  zones.forEach(z => {
    const f = dtRoomFinish(z), i = z.enclosed ? 0.12 : 0, r = { x: z.rect.x + i, y: z.rect.y + i, w: z.rect.w - 2 * i, h: z.rect.h - 2 * i }, busy = cols.filter(c => dtOverlap(c, r)), tb = (z.furn || []).filter(q => /^(btable|ctable|mtable|itable|dtable|bistro|htable|disc)$/.test(q.t)).map(q => ({ ...dtBox(q), round: q.sh === 'c' }));
    if (Math.min(r.w, r.h) < 0.8) return; let tagged = false;
    if (f.cove && Math.min(r.w, r.h) >= 2.4) { const o = C.coveInset; lines.push(dtRect(r.x + o, r.y + o, r.w - 2 * o, r.h - 2 * o, 'A-CLNG'), dtRect(r.x + o - 0.08, r.y + o - 0.08, r.w - 2 * o + 0.16, r.h - 2 * o + 0.16, 'A-LIGHT', { dash: '10 5', pen: 'thin' })); }
    if (f.light === 'panel') {                            // 600 x 600 grid ceiling: fittings sit in its tiles
      const nx = Math.floor(r.w / 0.6), ny = Math.floor(r.h / 0.6), gx = r.x + (r.w - nx * 0.6) / 2, gy = r.y + (r.h - ny * 0.6) / 2;
      if (0.6 >= 1.1 * k) { for (let a = 0; a <= nx; a++) lines.push(dtLine([gx + a * 0.6, r.y], [gx + a * 0.6, r.y + r.h], 'A-CLNG', 'thin')); for (let b = 0; b <= ny; b++) lines.push(dtLine([r.x, gy + b * 0.6], [r.x + r.w, gy + b * 0.6], 'A-CLNG', 'thin')); }
      const px = Math.max(1, Math.round(r.w / f.grid)), py = Math.max(1, Math.round(r.h / f.grid)); for (let a = 0; a < px; a++) for (let b = 0; b < py; b++) put('panel', gx + (Math.floor((a + 0.5) * nx / px) + 0.5) * 0.6, gy + (Math.floor((b + 0.5) * ny / py) + 0.5) * 0.6, r, busy);
    } else {
      const runs = f.light === 'linear' ? dtDeskRuns(z) : [];
      if (runs.length) runs.forEach(q => { const hz = q.w >= q.h, L = hz ? q.w : q.h, n = Math.max(1, Math.round(L / f.grid)); for (let a = 0; a < n; a++) put('linear', hz ? q.x + (a + 0.5) * L / n : q.x + q.w / 2, hz ? q.y + q.h / 2 : q.y + (a + 0.5) * L / n, r, busy, hz); });
      else if (tb.length && (f.light === 'pendant' || f.over)) tb.forEach(q => { const hz = q.w >= q.h, L = Math.max(q.w, q.h); if (q.round || L < 2 || !put('profile', q.x + q.w / 2, q.y + q.h / 2, r, busy, hz, Math.round(L * 7) / 10)) put('pendant', q.x + q.w / 2, q.y + q.h / 2, r, busy); });
      if (tb.length && f.over) { level(r, f, busy, dtShort(z)); tagged = true; }   // the name keeps clear of the light over the table; downlights then fit round both
      if (!runs.length && !(f.light === 'pendant' && tb.length)) grid(r, f.grid, f.grid, (x, y) => put(f.light === 'profile' ? 'down' : f.light, x, y, r, busy));
    }
    if (!tagged) level(r, f, busy, z.zid === 'SPARE' ? '' : dtShort(z));
    services(r, busy);
  });
  cores.forEach((c, ci) => { if (c.type !== 'wash') return; const f = DT_STD.finish.wet, r = dtCoreRoom(plan, c), busy = dtTextBoxes(dtCores(plan, ci)).map(q => ({ x: q.x - 0.05, y: q.y - 0.05, w: q.w + 0.1, h: q.h + 0.1 })); grid(r, f.grid, f.grid, (x, y) => put(f.light, x, y, r, busy)); level(r, f, busy, ''); });
  const cf = DT_STD.finish.corridor, solid = [...cores, ...zones.map(z => z.rect), ...cols], done = [];
  (plan.corridors || []).forEach(c => {                   // downlights and sprinklers along the corridor, one set where two corridors cross
    const hz = c.w > c.h, L = hz ? c.w : c.h, busy = [...solid.filter(q => dtOverlap(q, c)), ...done.filter(q => dtOverlap(q, c, 0.6))], row = (type, pitch, off) => { const n = Math.max(1, Math.round(L / pitch)); for (let i = 0; i < n; i++) { const t = (i + off) / n * L, x = hz ? c.x + t : c.x + c.w / 2, y = hz ? c.y + c.h / 2 : c.y + t; if (fix.some(q => q.way && q.type === type && Math.hypot(q.x - x, q.y - y) < pitch * 0.6)) continue; const m = fix.length; if (put(type, x, y, c, busy)) { fix[m].way = true; const b = fix[m].box; done.push({ x: b.x - 0.25, y: b.y - 0.25, w: b.w + 0.5, h: b.h + 0.5 }); busy.push(done[done.length - 1]); } } };
    row(cf.light, cf.grid, 0.5); if (wet) row('sprinkler', C.sprinkler, 0.3);
    if (L > 5) { const t = dtRoomTag(c, [`CLG +${cf.ceil}`], k, [...busy, ...done]); if (t && t.clear) { tags.push(...t.prims); done.push(t.box); } }
  });
  const sw = dtAccessPoints(plan).filter(p => p.kind === 'switch'), used = Object.keys(DT_CEIL).filter(t => fix.some(q => q.type === t));
  const legend = used.map(t => ({ code: C.items[t][1], text: C.items[t][0], qty: fix.filter(q => q.type === t).length, draw: (x, y, w, h) => { const l = Math.max(...DT_CEIL_SIZE[t]), s = Math.min(1, w * 0.8 / l, h * 0.8 / DT_CEIL_SIZE[t][1]); return dtScale(DT_CEIL[t](0, 0, true), s, x + w / 2, y + h / 2); } }));
  if (lines.some(p => p.dash)) legend.push({ code: C.items.cove[1], text: C.items.cove[0], qty: '', draw: (x, y, w, h) => [dtLine([x + w * 0.1, y + h * 0.4], [x + w * 0.9, y + h * 0.4], 'A-CLNG'), { ...dtLine([x + w * 0.1, y + h * 0.6], [x + w * 0.9, y + h * 0.6], 'A-LIGHT', 'thin'), dash: '10 5' }] });
  if (sw.length) legend.push({ code: C.items['switch'][1], text: C.items['switch'][0], qty: sw.length, draw: (x, y, w, h) => dtScale(dtSwitch(0, 0, 0, -1), Math.min(1, h * 0.8 / 0.35), x + w / 2, y + h * 0.75) });
  return { prims: [...lines, ...fix.flatMap(q => q.prims), ...sw.flatMap(p => p.prims), ...tags], fix, legend, wet };
}
const dtScale = (prims, s, x, y) => prims.map(p => p.k === 'c' ? { ...p, c: [x + p.c[0] * s, y + p.c[1] * s], r: p.r * s } : p.k === 't' ? { ...p, at: [x + p.at[0] * s, y + p.at[1] * s], h: p.h * s } : { ...p, pts: p.pts.map(q => [x + q[0] * s, y + q[1] * s]) });
function dtCoveSection(x, y, w, k) {                     // diagram of the ceiling step at a cove, not to scale
  const h = w * 0.34, t = w * 0.035, a = x + w * 0.45, top = y + t, s = DT_STD.ceiling.coveStep, f = DT_STD.text.table * k * 0.9;
  const band = pts => ({ k: 'p', close: true, layer: 'A-CLNG', fill: '#ddd', pts });
  return [band([[x, top], [a, top], [a, top + h], [x + w * 0.9, top + h], [x + w * 0.9, top + h + t], [a - t, top + h + t], [a - t, top + t], [x, top + t]]), dtLine([a + t, top + h - t], [a + 3 * t, top + h - t], 'A-LIGHT', 'thick'),
    dtLine([x + w * 0.3, top + t], [x + w * 0.3, top + h + t], 'A-DIMS'), dtText(x + w * 0.3 - f, top + h / 2 + t, s, f, { rot: -90, layer: 'A-DIMS' }), dtText(a + 3.6 * t, top + h - t * 1.6, 'COVE LIGHT', f, { anchor: 'start' }), dtText(x, top + h + t + f * 2.4, 'COVE SECTION (PROVISIONAL, NOT TO SCALE)', f, { anchor: 'start', bold: true })];
}
/* ---- wall finishes: a coloured strip along the inside of each solid wall ---- */
const dtCut = (iv, a, b) => iv.flatMap(([p, q]) => b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([m, e]) => e - m > 0.05));
function dtWallStrips(plan) {                            // [{zi | core, finish, a: [x, y], b: [x, y]}]
  const out = [], A = plan.arch || {}, doors = (A.doors || []).filter(d => !d.missing), panes = (A.envelope && A.envelope.glazing) || [], G = 0.05, rounds = dtRoundCorners(plan);
  const span = (l, hz, at) => { const p = hz ? [l.y1, l.y2] : [l.x1, l.x2]; return Math.abs(p[0] - at) < 0.06 && Math.abs(p[1] - at) < 0.06 ? hz ? [Math.min(l.x1, l.x2), Math.max(l.x1, l.x2)] : [Math.min(l.y1, l.y2), Math.max(l.y1, l.y2)] : null; };
  const sides = r => [[true, r.y, 1, r.x, r.x + r.w], [true, r.y + r.h, -1, r.x, r.x + r.w], [false, r.x, 1, r.y, r.y + r.h], [false, r.x + r.w, -1, r.y, r.y + r.h]];
  const add = (hz, at, a, b, o) => { if (b - a > 0.1) out.push({ ...o, a: hz ? [a, at] : [at, a], b: hz ? [b, at] : [at, b] }); };
  (plan.zones || []).forEach((z, zi) => {
    if (!z.enclosed || z.zid === 'SPARE') return; const f = dtRoomFinish(z).wall;
    sides(z.rect).forEach(([hz, at, n, lo, hi]) => {
      const byOff = new Map();
      (A.walls || []).forEach(w => {
        const s = span(w, hz, at); if (!s) return; const type = dtWallType(plan, w); if (type === 'glass') return; const a = Math.max(lo, s[0]), b = Math.min(hi, s[1]); if (b - a < 0.05) return;
        let iv = [[a, b]]; if (type === 'exterior') panes.forEach(g => { const q = span(g, hz, at); if (q) iv = dtCut(iv, q[0], q[1]); }); doors.forEach(d => { const q = span(d, hz, at); if (q) iv = dtCut(iv, q[0] - 0.05, q[1] + 0.05); });
        (plan.cols || []).map(dtColBox).forEach(q => { if (hz ? at > q.y - 0.05 && at < q.y + q.h + 0.05 : at > q.x - 0.05 && at < q.x + q.w + 0.05) iv = dtCut(iv, hz ? q.x : q.y, hz ? q.x + q.w : q.y + q.h); });
        rounds.forEach(c => { if (c.zi !== zi) return; const p = hz ? c.at : [c.at[1], c.at[0]]; if (Math.abs(p[1] - at) < 0.02) iv = dtCut(iv, p[0] - c.r, p[0] + c.r); });
        const off = (type === 'exterior' ? 0 : dtWallT(type, w.kind) / 2) + G; (byOff.get(off) || byOff.set(off, []).get(off)).push(...iv);
      });
      byOff.forEach((iv, off) => { iv.sort((p, q) => p[0] - q[0]); const m = []; iv.forEach(v => { const e = m[m.length - 1]; if (e && v[0] <= e[1] + 0.02) e[1] = Math.max(e[1], v[1]); else m.push([...v]); }); m.forEach(([a, b]) => add(hz, at + n * off, Math.max(a, lo + 0.18), Math.min(b, hi - 0.18), { zi, finish: f })); });
    });
  });
  (plan.cores || []).forEach((c, core) => { if (c.type !== 'wash') return; const r = dtCoreRoom(plan, c), ds = dtCoreDoors(plan, c); sides(r).forEach(([hz, at, n, lo, hi]) => { let iv = [[lo + 0.1, hi - 0.1]]; ds.forEach(d => { const p = hz ? [d.y1, d.y2] : [d.x1, d.x2]; if (Math.abs(p[0] - at) < 0.3 && Math.abs(p[1] - at) < 0.3) iv = dtCut(iv, (hz ? Math.min(d.x1, d.x2) : Math.min(d.y1, d.y2)) - 0.05, (hz ? Math.max(d.x1, d.x2) : Math.max(d.y1, d.y2)) + 0.05); }); iv.forEach(([a, b]) => add(hz, at + n * G, a, b, { core, finish: DT_STD.finish.wet.wall })); }); });
  return out;
}
function dtWallFinish(plan, k) {
  const S = DT_STD.wallFinishes, strips = dtWallStrips(plan), cols = (plan.cols || []).map(dtColBox), used = new Set(strips.map(s => s.finish)), line = (q, a, b) => ({ ...dtLine(a, b, 'A-FINISH', 'finish'), stroke: S[q].color, aci: S[q].aci });
  const tags = (plan.zones || []).flatMap((z, zi) => { if (!z.enclosed || z.zid === 'SPARE') return []; const own = strips.some(s => s.zi === zi), t = dtRoomTag(z.rect, [dtShort(z), own ? S[dtRoomFinish(z).wall].code : 'GLAZED'], k, cols); return t ? t.prims : []; });
  return { prims: [...strips.map(s => line(s.finish, s.a, s.b)), ...tags], strips, legend: Object.keys(S).filter(q => used.has(q)).map(q => ({ code: S[q].code, text: S[q].n, draw: (x, y, w, h) => [line(q, [x + w * 0.12, y + h / 2], [x + w * 0.88, y + h / 2])] })) };
}
/* ---- legend with symbols: rows [{code, draw(x, y, w, h), text, qty}] ---- */
function dtLegend(x, y, title, rows, k, width) {
  const h = DT_STD.text.table * k, rh = h * 3.2, code = rows.some(r => r.code), qty = rows.some(r => r.qty != null), W = [code ? 9 * k : 0, 13 * k, width - ((code ? 9 : 0) + 13 + (qty ? 9 : 0)) * k, qty ? 9 * k : 0], out = [dtText(x, y - h * 1.2, title, h * 1.3, { anchor: 'start', bold: true })];
  rows.forEach((r, i) => {
    const t = y + i * rh, X = [x, x + W[0], x + W[0] + W[1], x + W[0] + W[1] + W[2]], s = r.text.toUpperCase(), two = s.length * 0.9 * h > W[2] - h ? dtWrap(s) : [s], f = Math.min(h, (W[2] - h) / (Math.max(...two.map(q => q.length)) * 0.9));
    W.forEach((w, j) => { if (w) out.push(dtRect(X[j], t, w, rh, 'A-SHEET', { pen: 'thin' })); });
    if (code) out.push(dtText(X[0] + W[0] / 2, t + rh / 2, r.code || '', h));
    out.push(...r.draw(X[1] + 1.2 * k, t + 0.7 * k, W[1] - 2.4 * k, rh - 1.4 * k)); two.forEach((q, j) => out.push(dtText(X[2] + h * 0.5, t + rh / 2 + (j - (two.length - 1) / 2) * f * 1.4, q, f, { anchor: 'start' })));
    if (qty) out.push(dtText(X[3] + W[3] / 2, t + rh / 2, r.qty ?? '', h));
  });
  out.push(dtRect(x, y, W.reduce((a, b) => a + b, 0), rows.length * rh, 'A-SHEET')); return out;
}
const DT_FINISH_NOTES = {
  flooring: ['Floor finishes are provisional defaults, to be confirmed by the designer.', 'Stairs, lifts, lift lobby, shafts and plant rooms: floor not part of this sheet.', 'Tile joints show the tile size, doubled where they would be too fine to print.'],
  ceiling: c => ['Ceiling heights are in millimetres above finished floor and are provisional.', 'Fittings, grilles and switches are a proposed arrangement for coordination. Lighting levels, air quantities and circuits have not been calculated.', c.wet ? 'Sprinklers are shown at a provisional spacing. The fire consultant must design and approve them.' : 'Sprinklers: the floor is not marked as sprinklered in the planner, so none are shown.', 'Stairs, lifts, lift lobby, shafts and plant rooms: ceiling as existing.'],
  wallfinish: ['Wall finishes are provisional defaults, to be confirmed by the designer.', 'Glazed partitions, windows and doors carry no wall finish.', 'Walls of corridors, open areas and cores: not specified.']
};
