/* Dense desk fields (profile option "denseDesks", off by default).
   solveDeskField({x,y,w,h}, opt) -> { count, axis:'x'|'y', aisle, units:[{ desk, chair, ped, screen, side }], furn:[engine items] }
   opt: deskW, deskD, chair (chair zone), aisle (clear width, never counts the chair zone), maxRun (desks between cross aisles), cross, margin, gap,
        max, obstacles:[rect], open:{ n, s, w, e : [[from, to]] } stretches of each side that lie on a corridor (same coordinates as rect).
   A desk only counts when a person needing the full clear width can walk from a corridor to its chair zone, past every desk, chair zone and column. */
const DESK_RULES = { chair: 0.75, aisle: 1.2, maxRun: 8, cross: 1.2, margin: 0.3, gap: 0.05, colGap: 0.05 };
const dfHit = (a, b) => a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.y < b.y + b.h - 1e-6 && a.y + a.h > b.y + 1e-6;

/* Which modules can be reached. U x V field at the origin; mods: [{ x, y, w, h, side }] desk + chair zone, side = where the chair is (n s w e). Exact, no raster. */
function deskFieldServed(U, V, mods, obst, open, clear) {
  const w = clear - 0.01, h = w / 2, W = clear * 2, wall = [];
  const shut = (iv, len) => { const out = []; let a = 0; (iv || []).map(([p, q]) => [Math.max(0, p), Math.min(len, q)]).filter(([p, q]) => q > p).sort((p, q) => p[0] - q[0]).forEach(([p, q]) => { if (p > a + 1e-3) out.push([a, p]); a = Math.max(a, q); }); if (a < len - 1e-3) out.push([a, len]); return out; };
  shut(open.n, U).forEach(([a, b]) => wall.push([a, -W, b, 0])); shut(open.s, U).forEach(([a, b]) => wall.push([a, V, b, V + W]));
  shut(open.w, V).forEach(([a, b]) => wall.push([-W, a, 0, b])); shut(open.e, V).forEach(([a, b]) => wall.push([U, a, U + W, b]));
  [[-W, -W, 0, 0], [U, -W, U + W, 0], [-W, V, 0, V + W], [U, V, U + W, V + W]].forEach(r => wall.push(r));
  mods.forEach(m => wall.push([m.x, m.y, m.x + m.w, m.y + m.h])); obst.forEach(o => wall.push([o.x, o.y, o.x + o.w, o.y + o.h]));
  const lo = -h - 0.02, x1 = U + h + 0.02, y1 = V + h + 0.02, axis = (i, hi) => [...new Set([lo, hi, ...wall.flatMap(r => [r[i] - h, r[i + 2] + h])].filter(v => v >= lo && v <= hi).map(v => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b).filter((v, k, l) => !k || v - l[k - 1] > 5e-4);
  const X = axis(0, x1), Y = axis(1, y1), nx = X.length - 1, ny = Y.length - 1, blk = new Uint8Array(nx * ny);
  const at = (l, v) => { let a = 0, b = l.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (l[m] <= v) a = m; else b = m; } return a; };
  wall.forEach(r => {
    const i0 = at(X, r[0] - h + 1e-3), i1 = at(X, r[2] + h - 1e-3), j0 = at(Y, r[1] - h + 1e-3), j1 = at(Y, r[3] + h - 1e-3);
    if (r[2] + h <= X[0] || r[0] - h >= X[nx] || r[3] + h <= Y[0] || r[1] - h >= Y[ny]) return;
    for (let j = j0; j <= j1; j++) blk.fill(1, j * nx + i0, j * nx + i1 + 1);
  });
  const seen = new Uint8Array(nx * ny), q = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (X[i] + X[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2, k = j * nx + i; if (!blk[k] && (x < -h || y < -h || x > U + h || y > V + h)) { seen[k] = 1; q.push(k); } }
  while (q.length) { const k = q.pop(), i = k % nx, j = (k - i) / nx; for (const m of [i ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, j ? k - nx : -1, j < ny - 1 ? k + nx : -1]) if (m >= 0 && !blk[m] && !seen[m]) { seen[m] = 1; q.push(m); } }
  const free = (x, y) => x > X[0] && x < X[nx] && y > Y[0] && y < Y[ny] && seen[at(Y, y) * nx + at(X, x)] === 1, d = h + 0.004;
  return mods.map(m => [0.5, 0.1, 0.9].some(t => m.side === 'n' ? free(m.x + m.w * t, m.y - d) : m.side === 's' ? free(m.x + m.w * t, m.y + m.h + d) : m.side === 'w' ? free(m.x - d, m.y + m.h * t) : free(m.x + m.w + d, m.y + m.h * t)));
}

/* Desk rows across the field depth. Each end is a 'pair' (chairs face the edge), a 'single' row backed onto the edge, or an 'aisle' along it. */
function dfRows(V, O) {
  const half = O.deskD + O.chair, a = O.aisle, out = [], len = { pair: O.margin, single: O.gap + half + a, aisle: a };
  for (const s of ['pair', 'single', 'aisle']) for (const e of ['pair', 'single', 'aisle']) {
    const n = Math.floor((V - len[s] - len[e] + a + 1e-6) / (2 * half + a)), rows = [];
    if (n < 1) {
      const need = (s === 'single' ? O.gap + half : 0) + (e === 'single' ? O.gap + half : 0) + (s === 'single' && e === 'single' ? a : O.margin);
      if (s === 'aisle' || e === 'aisle' || (s === 'pair' && e === 'pair') || need > V + 1e-6) continue;
      if (s === 'single') rows.push([O.gap, 'b']); if (e === 'single') rows.push([V - O.gap - half, 'a']);
      out.push(rows); continue;
    }
    const strips = n - 1 + (s !== 'pair') + (e !== 'pair'), slack = V - len[s] - len[e] - n * 2 * half - (n - 1) * a;
    for (const mode of strips > 1 ? [0, 1, 2] : [0]) {   // spare depth: shared by the aisles, or kept at one end so rows can dodge a column line
      const r = [], add = strips && !mode ? slack / strips : 0; let v = len[s] + (s !== 'pair' ? add : strips ? 0 : slack / 2) + (mode === 2 ? slack : 0);
      if (mode === 2 && s === 'pair') continue; if (mode === 1 && e === 'pair') continue;
      if (s === 'single') r.push([O.gap, 'b']);
      for (let i = 0; i < n; i++) { r.push([v, 'a'], [v + half, 'b']); v += 2 * half + a + add; }
      if (e === 'single') r.push([V - O.gap - half, 'a']);
      out.push(r);
    }
  }
  return out;
}
/* Desk positions along a run, with a cross aisle at least every maxRun desks */
function dfRuns(U, O) {
  const out = new Map(), fit = Math.floor((U - 2 * O.margin + 1e-6) / O.deskW), ks = new Set([O.maxRun, Math.min(O.maxRun, Math.max(1, Math.ceil(fit / 2))), Math.min(6, O.maxRun), Math.min(4, O.maxRun)]);
  for (const k of ks) for (const sh of [0, 0.4, 0.8, O.cross - O.margin]) {
    const us = []; let u = O.margin + sh, n = 0;
    while (u + O.deskW <= U - O.margin + 1e-6) { us.push(u); u += O.deskW; if (++n % k === 0) u += O.cross; }
    if (us.length) [us, us.map(v => U - v - O.deskW).reverse()].forEach(l => { const k2 = l.map(v => v.toFixed(2)).join(); if (!out.has(k2)) out.set(k2, l); });   // from either end, so a turned or mirrored field gives the same count
  }
  return [...out.values()];
}
const DF_CACHE = new Map();
function solveDeskField(rect, opt) {
  const O = { deskW: 1.2, deskD: 0.7, max: Infinity, obstacles: [], open: null, ...DESK_RULES, ...(opt || {}) }, r3 = v => Math.round(v * 1e3) / 1e3;
  const loc = O.obstacles.map(o => ({ x: r3(o.x - rect.x), y: r3(o.y - rect.y), w: r3(o.w), h: r3(o.h) })).filter(o => dfHit(o, { x: -0.1, y: -0.1, w: rect.w + 0.2, h: rect.h + 0.2 }));
  const op = O.open || { n: [[rect.x, rect.x + rect.w]], s: [[rect.x, rect.x + rect.w]] }, sh = (l, o) => (l || []).map(([a, b]) => [r3(a - o), r3(b - o)]);
  const open = { n: sh(op.n, rect.x), s: sh(op.s, rect.x), w: sh(op.w, rect.y), e: sh(op.e, rect.y) };
  const key = JSON.stringify([r3(rect.w), r3(rect.h), O.deskW, O.deskD, O.chair, O.aisle, O.maxRun, O.cross, O.margin, O.gap, O.colGap, loc, open]);
  let best = DF_CACHE.get(key);
  if (!best) { best = dfSolve(r3(rect.w), r3(rect.h), O, loc, open); if (DF_CACHE.size > 3000) DF_CACHE.clear(); DF_CACHE.set(key, best); }
  const mv = f => ({ ...f, x: f.x + rect.x, y: f.y + rect.y }), units = best.units.slice(0, Math.min(O.max, best.count)).map(u => ({ side: u.side, desk: mv(u.desk), ped: mv(u.ped), screen: u.screen && mv(u.screen), chair: [u.chair[0] + rect.x, u.chair[1] + rect.y] }));
  const furn = units.flatMap((u, i) => { const grp = 'ws' + (i + 1); return [{ sh: 'r', t: 'desk', ...u.desk, grp }, { sh: 'c', t: 'task', cx: u.chair[0], cy: u.chair[1], r: 0.26, grp }, { sh: 'r', t: 'ped', ...u.ped, grp }, ...(u.screen ? [{ sh: 'r', t: 'screen', ...u.screen, grp }] : [])]; });
  return { count: units.length, axis: best.axis, aisle: O.aisle, units, furn };
}
function dfSolve(w, h, O, obst, open) {
  let best = { count: 0, score: 0, axis: 'x', units: [] }; const cand = [];
  for (const axis of ['x', 'y']) {
    const U = axis === 'x' ? w : h, V = axis === 'x' ? h : w, runs = dfRuns(U, O);
    dfRows(V, O).forEach(rows => runs.forEach(us => cand.push({ axis, rows, us, n: rows.length * us.length })));
  }
  cand.sort((a, b) => b.n - a.n);
  const half = O.deskD + O.chair; let tries = 0;
  for (const c of cand) {
    if (c.n <= best.count || tries >= 60) break;
    const X = c.axis === 'x', T = (u, v, lu, lv) => X ? { x: u, y: v, w: lu, h: lv } : { x: v, y: u, w: lv, h: lu }, mods = [];
    for (const u of c.us) for (const [v, s] of c.rows) {
      const m = T(u, v, O.deskW, half), g = { x: m.x - O.colGap, y: m.y - O.colGap, w: m.w + 2 * O.colGap, h: m.h + 2 * O.colGap };
      if (!obst.some(o => dfHit(o, g))) mods.push({ ...m, u, v, s, side: X ? (s === 'a' ? 'n' : 's') : (s === 'a' ? 'w' : 'e') });
    }
    if (mods.length <= best.count) continue;
    tries++;
    const on = deskFieldServed(w, h, mods, obst, open, O.aisle), ok = mods.filter((m, i) => on[i]), score = ok.length + (X ? 0.1 : 0);
    if (score <= best.score) continue;
    const has = new Set(ok.map(m => `${m.u}|${m.v.toFixed(3)}|${m.s}`));
    best = { count: ok.length, score, axis: c.axis, units: ok.map(m => {
      const a = m.s === 'a', dv = a ? m.v + O.chair : m.v, paired = !a && has.has(`${m.u}|${(m.v - half).toFixed(3)}|a`), k = T(m.u + O.deskW / 2, a ? m.v + O.chair / 2 : dv + O.deskD + O.chair / 2, 0, 0);
      return { side: m.side, desk: T(m.u, dv, O.deskW, O.deskD), chair: [k.x, k.y], ped: T(m.u + O.deskW - 0.45, a ? dv + 0.05 : dv + O.deskD - 0.5, 0.4, 0.45), screen: paired ? T(m.u, dv - 0.02, O.deskW, 0.04) : null };
    }) };
  }
  return best;
}
/* Most desks the depth allows, ignoring columns and access: a quick upper bound for searching a length */
function deskFieldBound(L, S, O) {
  const Q = { ...DESK_RULES, ...O }; let n = 0;
  for (const [U, V] of [[L, S], [S, L]]) n = Math.max(n, Math.max(0, ...dfRows(V, Q).map(r => r.length)) * Math.max(0, ...dfRuns(U, Q).map(r => r.length)));
  return n;
}
/* Corridor stretches along each side of a rectangle */
function deskFieldOpen(r, corridors) {
  const t = 0.06, out = { n: [], s: [], w: [], e: [] };
  (corridors || []).forEach(k => {
    const xs = [Math.max(r.x, k.x), Math.min(r.x + r.w, k.x + k.w)], ys = [Math.max(r.y, k.y), Math.min(r.y + r.h, k.y + k.h)];
    if (xs[1] > xs[0] + 0.05) { if (k.y < r.y - 0.5 && k.y + k.h > r.y - t) out.n.push(xs); if (k.y + k.h > r.y + r.h + 0.5 && k.y < r.y + r.h + t) out.s.push(xs); }
    if (ys[1] > ys[0] + 0.05) { if (k.x < r.x - 0.5 && k.x + k.w > r.x - t) out.w.push(ys); if (k.x + k.w > r.x + r.w + 0.5 && k.x < r.x + r.w + t) out.e.push(ys); }
  });
  return out;
}
/* Independent check of finished desks (any generator): how many can be reached from a corridor at the clear width, without using a chair zone as aisle */
function deskAccessCheck(plan, clear) {
  const cz = DESK_RULES.chair, zones = [];
  plan.zones.forEach(z => {
    if (z.zid !== 'Z-01') return; const r = z.rect, f = z.furn || [], mods = [];
    f.filter(d => d.t === 'desk').forEach(d => {
      const c = f.find(s => s.t === 'task' && s.grp === d.grp) || f.find(s => s.t === 'task' && Math.hypot(s.cx - d.x - d.w / 2, s.cy - d.y - d.h / 2) < 1); if (!c) return;
      const dx = (c.cx - d.x - d.w / 2) / d.w, dy = (c.cy - d.y - d.h / 2) / d.h, o = { x: d.x - r.x, y: d.y - r.y, w: d.w, h: d.h };
      mods.push(Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? { ...o, y: o.y - cz, h: o.h + cz, side: 'n' } : { ...o, h: o.h + cz, side: 's' }) : (dx < 0 ? { ...o, x: o.x - cz, w: o.w + cz, side: 'w' } : { ...o, w: o.w + cz, side: 'e' }));
    });
    const op = deskFieldOpen(r, plan.corridors), sh = (l, o) => l.map(([a, b]) => [a - o, b - o]), open = { n: sh(op.n, r.x), s: sh(op.s, r.x), w: sh(op.w, r.y), e: sh(op.e, r.y) };
    const obst = (plan.cols || []).map(colRect).filter(c => dfHit(c, { x: r.x - 0.1, y: r.y - 0.1, w: r.w + 0.2, h: r.h + 0.2 })).map(c => ({ ...c, x: c.x - r.x, y: c.y - r.y }));
    zones.push({ uid: z.uid, label: z.label, desks: mods.length, served: mods.length ? deskFieldServed(r.w, r.h, mods, obst, open, clear || DESK_RULES.aisle).filter(Boolean).length : 0 });
  });
  return { clear: clear || DESK_RULES.aisle, desks: zones.reduce((s, z) => s + z.desks, 0), served: zones.reduce((s, z) => s + z.served, 0), zones };
}
if (typeof module !== 'undefined') module.exports = { solveDeskField, deskFieldServed, DESK_RULES };
