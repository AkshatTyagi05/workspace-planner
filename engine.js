/* ============================================================
   Workspace Planner — sizing rules + layout engine
   All geometry in metres, y axis pointing down.
   ============================================================ */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = v => Math.round(v * 10) / 10;

/* ---------- geometry helpers ---------- */
function pip(pt, poly) {
  const [x, y] = pt; let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function polyArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}
function bbox(pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
function uniqSorted(a) {
  const s = [...a].sort((p, q) => p - q), o = [];
  s.forEach(v => { if (!o.length || Math.abs(v - o[o.length - 1]) > 1e-6) o.push(v); });
  return o;
}
function isOrtho(pts) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (Math.abs(a[0] - b[0]) > 0.05 && Math.abs(a[1] - b[1]) > 0.05) return false;
  }
  return true;
}

/* Sloping sides of an outline (a curve is a run of short ones), and whether a rectangle crosses one */
function slopedEdges(pts) {
  return pts.map((a, i) => [a, pts[(i + 1) % pts.length]]).filter(([a, b]) => Math.abs(a[0] - b[0]) > 0.05 && Math.abs(a[1] - b[1]) > 0.05);
}
function edgeCuts([a, b], r, e = 1e-4) {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - r.x - e], [dx, r.x + r.w - e - a[0]], [-dy, a[1] - r.y - e], [dy, r.y + r.h - e - a[1]]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
  }
  return t0 < t1;
}
/* Points along long sloping sides, so a grid through them follows the slope in small steps */
function slopeSteps(slopes) {
  return slopes.flatMap(([a, b]) => { const n = clamp(Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5), 1, 12); return Array.from({ length: n - 1 }, (_, k) => [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n]); });
}
/* Split a floor (minus cores) into large rectangles. Along a sloping side the grid is refined and only cells wholly inside the outline count,
   so nothing is planned across the wall; an outline with straight sides is split exactly as before. */
function decompose(pts, cores) {
  const slopes = slopedEdges(pts), steps = slopeSteps(slopes);
  const xs = uniqSorted([...pts.concat(steps).map(p => p[0]), ...cores.flatMap(c => [c.x, c.x + c.w])]);
  const ys = uniqSorted([...pts.concat(steps).map(p => p[1]), ...cores.flatMap(c => [c.y, c.y + c.h])]);
  const nx = xs.length - 1, ny = ys.length - 1, ok = [];
  for (let i = 0; i < nx; i++) {
    ok[i] = [];
    for (let j = 0; j < ny; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      ok[i][j] = pip([cx, cy], pts) && !slopes.some(s => edgeCuts(s, { x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j] })) && !cores.some(c => cx > c.x && cx < c.x + c.w && cy > c.y && cy < c.y + c.h);
    }
  }
  const rects = [];
  for (;;) {
    let best = null;
    for (let i0 = 0; i0 < nx; i0++) for (let j0 = 0; j0 < ny; j0++) {
      if (!ok[i0][j0]) continue;
      let jmax = ny;
      for (let i1 = i0; i1 < nx; i1++) {
        let j = j0; while (j < jmax && ok[i1][j]) j++;
        jmax = j; if (jmax === j0) break;
        const w = xs[i1 + 1] - xs[i0], h = ys[jmax] - ys[j0];
        if (Math.min(w, h) < 2.4) continue;
        const a = w * h;
        if (!best || a > best.a) best = { a, i0, i1, j0, j1: jmax - 1, x: xs[i0], y: ys[j0], w, h };
      }
    }
    if (!best || best.a < 6) break;
    for (let i = best.i0; i <= best.i1; i++) for (let j = best.j0; j <= best.j1; j++) ok[i][j] = false;
    rects.push(best);
  }
  return rects;
}

/* ---------- exclusions & columns ---------- */
function onEdge(p, pts, tol = 1e-3) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = L2 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1) : 0;
    if (Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) < tol) return true;
  }
  return false;
}
const rectsOverlap = (a, b, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
const colRect = c => ({ x: c.x - c.w / 2, y: c.y - c.d / 2, w: c.w, h: c.d });
const colDims = g => { const w = Math.max(0.1, +g.w || 0.6); return { w, d: g.shape === 'circ' ? w : Math.max(0.1, +g.d || w) }; };
const colArea = g => { const { w, d } = colDims(g); return g.shape === 'circ' ? Math.PI * w * w / 4 : w * d; };

const colKey = (x, y) => `${(+x).toFixed(2)},${(+y).toFixed(2)}`;
/* Resolve every column group into positioned columns (metres, centre points) */
function columnPositions(S, pts, excl) {
  const out = [], b = bbox(pts), groups = S.floor.columns || [], e = 1e-3;
  const fits = (x, y, w, d) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sy]) => pip([x + sx * (w / 2 - e), y + sy * (d / 2 - e)], pts)) && pip([x, y], pts);
  groups.forEach((g, gi) => {
    if (S.floor.colOn === false) return;
    const { w, d } = colDims(g);
    let cand = [];
    if (g.place === 'grid') {
      const nx = Math.max(1, Math.round(b.w / Math.max(1, +g.sx || 8))), ny = Math.max(1, Math.round(b.h / Math.max(1, +g.sy || 8)));
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) cand.push([b.x + b.w * i / nx, b.y + b.h * j / ny]);
    } else if (g.place === 'perim') {
      const sp = Math.max(1, +g.sx || 8);
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / sp)); for (let k = 0; k < n; k++) cand.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
    } else if (g.place === 'manual' || g.place === 'coords') cand = (g.pts || []).map((p, pi) => [+p[0], +p[1], pi]);
    const skip = new Set(g.skip || []);
    cand.forEach(([x0, y0, pi]) => {
      if (pi == null && skip.has(colKey(x0, y0))) return;                      // removed or moved by hand on the floor plate
      if (!(pip([x0, y0], pts) || onEdge([x0, y0], pts, 0.05))) return;
      // nudge columns that sit on the outline so they stay inside the floor
      let best = null;
      for (const dx of [0, -w / 2, w / 2]) for (const dy of [0, -d / 2, d / 2]) {
        if (best && Math.abs(dx) + Math.abs(dy) >= best.m) continue;
        if (fits(x0 + dx, y0 + dy, w, d)) best = { x: x0 + dx, y: y0 + dy, m: Math.abs(dx) + Math.abs(dy) };
      }
      if (!best) return;
      const c = { x: best.x, y: best.y, w, d, shape: g.shape, gi, tag: g.tag || `C${gi + 1}`, src: [x0, y0], pi };
      if (excl.some(x => rectsOverlap(colRect(c), x, -0.01))) return;           // already inside a core / exclusion
      if (out.some(o => Math.hypot(o.x - c.x, o.y - c.y) < Math.max(w, d))) return; // duplicate
      out.push(c);
    });
  });
  return out;
}

/* Gross → exclusions → columns → usable area statement */
function areaStats(S) {
  const pts = floorPts(S), gross = polyArea(pts), excl = S.floor.cores || [];
  const byType = {};
  if (excl.length) {
    const xs = uniqSorted([...pts.map(p => p[0]), ...excl.flatMap(c => [c.x, c.x + c.w])]);
    const ys = uniqSorted([...pts.map(p => p[1]), ...excl.flatMap(c => [c.y, c.y + c.h])]);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (!pip([cx, cy], pts)) continue;
      const hit = excl.find(c => cx > c.x && cx < c.x + c.w && cy > c.y && cy < c.y + c.h);
      if (!hit) continue;
      const t = EXCL[hit.type] ? hit.type : 'core';
      byType[t] = (byType[t] || 0) + (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
    }
  }
  const exclRows = Object.keys(EXCL).filter(t => byType[t]).map(t => ({ type: t, name: EXCL[t].n, n: excl.filter(c => (EXCL[c.type] ? c.type : 'core') === t).length, area: byType[t] }));
  const exclTotal = exclRows.reduce((s, r) => s + r.area, 0);
  const cols = columnPositions(S, pts, excl);
  const colRows = S.floor.colOn === false ? [] : (S.floor.columns || []).map((g, gi) => {
    const qty = g.place === 'count' ? Math.max(0, Math.round(+g.qty || 0)) : cols.filter(c => c.gi === gi).length;
    const { w, d } = colDims(g);
    return { gi, tag: g.tag || `C${gi + 1}`, mat: g.mat || 'RCC', shape: g.shape, w, d, place: g.place, qty, each: colArea(g), area: qty * colArea(g) };
  });
  const colTotal = colRows.reduce((s, r) => s + r.area, 0), colQty = colRows.reduce((s, r) => s + r.qty, 0);
  const usable = Math.max(0, gross - exclTotal - colTotal);
  return { gross, exclRows, exclTotal, cols, colRows, colTotal, colQty, usable, eff: gross ? usable / gross : 0 };
}

/* ---------- sizing rules ---------- */
function derive(S) {
  const p = S.profile, st = STYLES[p.style];
  const hc = Math.max(1, Math.round(p.hc * (1 + p.growth / 100)));
  const lead = (+p.cxo || 0) + (+p.dir || 0) + (+p.mgr || 0);
  const open = Math.max(0, hc - lead);
  const desks = Math.max(1, Math.ceil(open * p.sharing));
  // desk module incl. chair zone, aisles and cross-aisles
  const deskModule = p.deskW * (2 * p.deskD + 1.5 + 1.2) / 2 * 1.35;
  return { hc, st, lead, open, desks, deskModule, sharing: p.sharing, cxo: +p.cxo || 0, dir: +p.dir || 0, mgr: +p.mgr || 0, style: p.style };
}

function autoSize(id, P, so) {
  const H = P.hc, st = P.st, trad = P.style === 'traditional';
  const split = (total, max, min) => { const q = Math.max(1, Math.ceil(total / max)); return { qty: q, unit: Math.max(min, total / q) }; };
  let s;
  switch (id) {
    case 'Z-01': return { qty: P.desks, unit: P.deskModule, rec: true, rule: `${P.sharing} desks/person × ${P.open} open-plan staff` };
    case 'Z-02': return { qty: Math.max(1, Math.ceil(H / st.focusPer)), unit: 3.0, rec: H >= 10, rule: `1 booth per ${st.focusPer} people` };
    case 'Z-03': return { qty: Math.max(1, P.cxo), unit: 24, rec: P.cxo > 0, rule: 'Per CXO count · 20–28 m² each' };
    case 'Z-04': return { qty: Math.max(1, P.dir), unit: 14, rec: P.dir > 0, rule: 'Per Director/VP count · 12–16 m²' };
    case 'Z-05': return { qty: Math.max(1, P.mgr), unit: 10.5, rec: P.mgr > 0, rule: 'Per Manager count · 9–12 m²' };
    case 'Z-06': s = so ?? (H >= 300 ? 20 : H >= 150 ? 16 : 12); return { qty: 1, seats: s, unit: Math.max(30, s * 2.8), rec: H >= 60, rule: '1 per site when 60+ people · 2.5–3 m²/seat' };
    case 'Z-07': s = so ?? 10; return { qty: Math.max(1, Math.round(H / st.confPer)), seats: s, unit: s * 2.6, rec: H >= 30, rule: `1 per ${st.confPer} people · 2.3–2.8 m²/seat` };
    case 'Z-08': s = so ?? 6; return { qty: Math.max(1, Math.ceil(H / st.meetPer)), seats: s, unit: s <= 4 ? 9 : s * 2.2, rec: H >= 8, rule: `1 per ${st.meetPer} people` };
    case 'Z-09': s = so ?? 3; return { qty: Math.max(1, Math.round(H / 150)), seats: s, unit: 7.5, rec: H >= 25, rule: '1 per 150 people (min 1)' };
    case 'Z-10': return { ...split(H * st.collab, 40, 9), rec: !trad || H >= 15, rule: `${st.collab} m²/person, split ≤ 40 m²` };
    case 'Z-11': return { ...split(H * st.lounge, 50, 12), rec: !trad && H >= 30, rule: `${st.lounge} m²/person` };
    case 'Z-12': s = so ?? clamp(Math.round(H * 0.15), 16, 48); return { qty: 1, seats: s, unit: s * 1.9, rec: H >= 80, rule: '15% of headcount · 1.8–2 m²/seat (classroom)' };
    case 'Z-13': s = so ?? Math.max(8, Math.round(H * st.cafe)); return { qty: 1, seats: s, unit: s * 1.5, rec: H >= 40, rule: `${Math.round(st.cafe * 100)}% of headcount seated · 1.5 m²/seat` };
    case 'Z-14': return { qty: Math.max(1, Math.round(H / 120)), unit: 12, rec: true, rule: '1 per 120 people / per floor' };
    case 'Z-15': return { ...split(H * 0.25, 40, 12), rec: H >= 30, rule: '0.25 m²/person' };
    case 'Z-16': return { qty: 1, unit: H < 50 ? 10 : H < 200 ? 18 : 28, rec: H >= 20, rule: 'Scaled to headcount' };
    case 'Z-17': s = so ?? clamp(Math.round(H / 30), 3, 12); return { qty: 1, seats: s, unit: Math.max(6, s * 1.8), rec: H >= 20, rule: '1 seat per 30 people · 1.8 m²/seat' };
    case 'Z-18': return { qty: 1, unit: 9, rec: H >= 150, rule: 'Recommended for 150+ people / secured sites' };
    case 'Z-19': return { qty: 1, unit: 8 + 4 * Math.ceil(H / 60) + clamp(Math.round(H / 15), 6, 20), rec: H >= 10, rule: 'Store + 1 print hub/60 ppl + IT room' };
    case 'Z-20': s = so ?? (trad ? Math.round(H * 0.1) : H); return { qty: 1, seats: Math.max(4, s), unit: Math.max(4, s) * 0.18 + 4, rec: !trad, rule: trad ? '10% of staff (visitors / field staff)' : '1 per employee without assigned desk' };
    case 'Z-21': return { qty: Math.max(1, Math.floor(H / 150)), unit: 10, rec: H >= 50, rule: "1 per 150 people · medical / mothers' room" };
    case 'Z-22': return { qty: 1, unit: H < 150 ? 22 : 35, rec: H >= 120, rule: 'Recommended for 120+ people' };
  }
  return { qty: 1, unit: 10, rec: false, rule: '' };
}

function program(S) {
  const P = derive(S), rows = [];
  ZONES.forEach(z => {
    const o = S.zones[z.id] || (S.zones[z.id] = { on: null });
    const a = autoSize(z.id, P, o.seats ?? undefined);
    const on = o.touched ? !!o.on : a.rec;
    const qty = o.qty ?? a.qty, seats = o.seats ?? a.seats, unit = o.unit ?? a.unit;
    rows.push({ z, on, qty, seats, unit, area: on ? qty * unit : 0, rule: a.rule, rec: a.rec, auto: a,
      overridden: o.qty != null || o.unit != null || o.seats != null });
  });
  const net = rows.reduce((s, r) => s + r.area, 0);
  const circ = net * S.profile.circ / 100;
  const gross = net + circ;
  const area = areaStats(S), usable = area.usable;
  const g = id => rows.find(r => r.z.id === id);
  const meetSeats = ['Z-06', 'Z-07', 'Z-08', 'Z-09'].reduce((s, id) => { const r = g(id); return s + (r.on ? r.qty * (r.seats || 0) : 0); }, 0);
  const collabArea = ['Z-10', 'Z-11', 'Z-15', 'Z-06', 'Z-07', 'Z-08'].reduce((s, id) => s + g(id).area, 0);
  const focusArea = ['Z-01', 'Z-02', 'Z-03', 'Z-04', 'Z-05'].reduce((s, id) => s + g(id).area, 0);
  return { P, rows, net, circ, gross, usable, area, fit: usable ? gross / usable : 9,
    densityAvail: usable / P.hc, densityProg: gross / P.hc, meetSeats, collabArea, focusArea };
}

/* ---------- floor helpers ---------- */
function shapePts(f) {
  const { L, W, a, b } = f;
  if (f.shape === 'L') return [[0, 0], [L - a, 0], [L - a, b], [L, b], [L, W], [0, W]];
  if (f.shape === 'U') { const x1 = (L - a) / 2, x2 = x1 + a; return [[0, 0], [x1, 0], [x1, b], [x2, b], [x2, 0], [L, 0], [L, W], [0, W]]; }
  if (f.shape === 'T') { const x1 = (L - a) / 2, x2 = x1 + a; return [[0, 0], [L, 0], [L, W - b], [x2, W - b], [x2, W], [x1, W], [x1, W - b], [0, W - b]]; }
  return [[0, 0], [L, 0], [L, W], [0, W]];
}
function floorPts(S) {
  const f = S.floor;
  if (f.method === 'dims') return shapePts(f);
  return f.pts && f.pts.length >= 3 ? f.pts : shapePts(f);
}
function entrancePt(S, pts) {
  const b = bbox(pts), e = S.floor.ent, t = e.pos;
  if (e.side === 'N') return [b.x + b.w * t, b.y];
  if (e.side === 'S') return [b.x + b.w * t, b.y + b.h];
  if (e.side === 'W') return [b.x, b.y + b.h * t];
  return [b.x + b.w, b.y + b.h * t];
}

/* ---------- furniture generators (local u = long side, v = short side) ---------- */
function G() {
  const items = [];
  return {
    items, k: 0, blk: null,
    r(u, v, lu, lv, t, sh) { items.push({ sh: sh || 'r', u, v, lu, lv, t, grp: this.k || null }); },
    c(u, v, rad, t) { items.push({ sh: 'c', u, v, rad, t, grp: this.k || null }); }
  };
}

/* Dense desk fields (planning/deskfield.js), only when the profile asks for them. The same solve gives the capacity while packing and the drawn desks.
   site = what surrounds the field: { obst, open } in local coordinates (u along L, v along S); null = corridors along both long sides */
const denseOn = P => !!P.dense && typeof solveDeskField === 'function';
function deskSite(rect, hz, cols, corridors) {
  const o = deskFieldOpen(rect, corridors), sh = (l, d) => l.map(([a, b]) => [a - d, b - d]), n = sh(o.n, rect.x), s = sh(o.s, rect.x), w = sh(o.w, rect.y), e = sh(o.e, rect.y);
  const obst = (cols || []).map(colRect).filter(c => rectsOverlap(c, rect, 0.1)).map(c => hz ? { x: c.x - rect.x, y: c.y - rect.y, w: c.w, h: c.h } : { x: c.y - rect.y, y: c.x - rect.x, w: c.h, h: c.w });
  return { obst, open: hz ? { n, s, w, e } : { n: w, s: e, w: n, e: s } };
}
function deskDense(L, S, P, maxN, g, site) {
  const r = solveDeskField({ x: 0, y: 0, w: L, h: S }, { deskW: P.deskW, deskD: P.deskD, ...(P.denseAisle ? { aisle: P.denseAisle } : {}), max: maxN, obstacles: site ? site.obst : [], open: site ? site.open : null });
  if (g) r.units.forEach(u => {
    const R = (b, t) => g.r(b.x, b.y, b.w, b.h, t);
    g.k++; R(u.desk, 'desk'); g.c(u.chair[0], u.chair[1], 0.26, 'task'); R(u.ped, 'ped'); if (u.screen) R(u.screen, 'screen');
  });
  return r.count;
}
function deskLenDense(n, S, P, maxL, at) {
  const O = { deskW: P.deskW, deskD: P.deskD, ...(P.denseAisle ? { aisle: P.denseAisle } : {}) }, cap = L => deskCap(L, S, P, at && at(L));
  if (at && cap(maxL) < n) return Infinity;
  for (let L = 2.4; L <= maxL + 1e-6; L += 0.2) if (deskFieldBound(L, S, O) >= n && cap(L) >= n) return L;
  return at ? maxL : Infinity;
}

function deskLayout(L, S, P, maxN, g, site) {
  if (denseOn(P)) return deskDense(L, S, P, maxN, g, site);
  // layout variants may override the module (chair zone, row aisle, edge margin, cross-aisle, desks between cross-aisles)
  const dw = P.deskW, dd = P.deskD, cz = P.cz ?? 0.75, a = P.rowAisle ?? 1.2, m = P.deskMargin ?? 0.3, cross = P.cross ?? 1.5, cl = P.cl ?? 4;
  let pd = 2 * dd + 2 * cz, single = false;
  let nP = Math.floor((S - 2 * m + a) / (pd + a));
  if (nP < 1) { if (S - 2 * m >= dd + cz) { single = true; nP = 1; pd = dd + cz; } else return 0; }
  const us = []; let u = m, k = 0;
  while (u + dw <= L - m + 1e-6) { us.push(u); u += dw; k++; if (k % cl === 0) u += cross; }
  if (!us.length) return 0;
  const used = nP * pd + (nP - 1) * a, v0 = (S - used) / 2;
  let count = 0;
  for (let p = 0; p < nP && count < maxN; p++) {
    const vb = v0 + p * (pd + a);
    for (const uu of us) {
      if (count >= maxN) break;
      if (single) {
        if (g && g.blk && g.blk(uu, vb, dw, dd + cz)) continue;
        if (g) { g.k++; g.r(uu, vb, dw, dd, 'desk'); g.c(uu + dw / 2, vb + dd + cz / 2, 0.26, 'task'); g.r(uu + dw - 0.45, vb + 0.05, 0.4, 0.45, 'ped'); }
        count++;
      } else {
        const vA = vb + cz, vB = vb + cz + dd;
        if (!(g && g.blk && g.blk(uu, vb, dw, dd + cz))) {
          if (g) { g.k++; g.r(uu, vA, dw, dd, 'desk'); g.c(uu + dw / 2, vb + cz / 2, 0.26, 'task'); g.r(uu + dw - 0.45, vA + 0.05, 0.4, 0.45, 'ped'); }
          count++;
        }
        if (count < maxN && !(g && g.blk && g.blk(uu, vB, dw, dd + cz))) {
          if (g) { g.k++; g.r(uu, vB, dw, dd, 'desk'); g.c(uu + dw / 2, vB + dd + cz / 2, 0.26, 'task'); g.r(uu + dw - 0.45, vB + dd - 0.5, 0.4, 0.45, 'ped'); g.r(uu, vB - 0.02, dw, 0.04, 'screen'); }
          count++;
        }
      }
    }
  }
  return count;
}
const deskCap = (L, S, P, site) => deskLayout(L, S, P, 1e9, null, site);
function deskLen(n, S, P, maxL, at) {
  if (denseOn(P)) return deskLenDense(n, S, P, maxL, at);
  for (let L = 2.4; L <= maxL + 1e-6; L += 0.2) if (deskCap(L, S, P) >= n) return L;
  return Infinity;
}

const boothSeats = t => t === 'bbench' ? 2 : t === 'booth' ? 4 : 0;   // a bench seats two, a whole booth four
function chairsAround(g, cu, cv, rad, n, t) {
  for (let i = 0; i < n; i++) { const an = (i / n) * Math.PI * 2 + Math.PI / 4; g.c(cu + Math.cos(an) * (rad + 0.38), cv + Math.sin(an) * (rad + 0.38), 0.24, t); }
}

function tableRoom(g, L, S, seats, kind) {
  const tt = { board: 'btable', conf: 'ctable', meet: 'mtable' }[kind];
  const ct = { board: 'bchair', conf: 'cchair', meet: 'mchair' }[kind];
  if (kind === 'meet' && seats <= 4) {
    const rad = clamp((Math.min(L, S) - 1.8) / 2, 0.45, 0.6);
    g.c(L / 2, S / 2, rad, tt); chairsAround(g, L / 2, S / 2, rad, 4, ct); return 4;
  }
  let w = Math.min(kind === 'board' ? 1.5 : 1.2, S - 1.8); if (w < 0.8) w = Math.max(0.6, S - 1.4);
  const maxLen = L - (kind === 'meet' ? 1.6 : 2.2);
  let per = Math.ceil(seats / 2), len = Math.min(maxLen, per * 0.75 + 0.4);
  per = Math.max(1, Math.floor((len - 0.4) / 0.75)); len = Math.max(len, 1.2);
  const u0 = (L - len) / 2, v0 = (S - w) / 2;
  g.r(u0, v0, len, w, tt, kind === 'board' ? 'rr' : 'r');
  const sp = (len - 0.4) / per;
  for (let i = 0; i < per; i++) { const cu = u0 + 0.2 + sp * (i + 0.5); g.c(cu, v0 - 0.36, 0.25, ct); g.c(cu, v0 + w + 0.36, 0.25, ct); }
  let n = per * 2;
  if (kind === 'board' && (L - len) / 2 >= 1.3) { g.c(u0 - 0.42, S / 2, 0.26, ct); g.c(u0 + len + 0.42, S / 2, 0.26, ct); n += 2; }
  if (kind !== 'meet' && (L - len) / 2 >= 1.5) g.r(L - 0.8, (S - Math.min(1.8, S - 1)) / 2, 0.45, Math.min(1.8, S - 1), kind === 'board' ? 'side' : 'av');
  if (kind === 'conf' && (L - len) / 2 >= 1.5) g.r(0.35, (S - 1.2) / 2, 0.1, 1.2, 'wb');
  return n;
}

const GEN = {
  'Z-01': (g, L, S, z, P) => deskLayout(L, S, P, z.n, g, g.site),
  'Z-02': (g, L, S, z) => {
    const rows = S >= 3.6 ? 2 : 1; let placed = 0;
    for (let r = 0; r < rows; r++) {
      const v = rows === 1 ? (S - 1.2) / 2 : (r === 0 ? 0.4 : S - 1.6);
      let u = 0.4;
      while (placed < z.count) {
        const two = placed % 4 === 3 && u + 2.0 <= L - 0.3;
        const w = two ? 2.0 : 1.2;
        if (u + w > L - 0.3) break;
        g.r(u, v, w, 1.2, two ? 'pod2' : 'pod1');
        if (two) { g.c(u + 0.5, v + 0.6, 0.22, 'task'); g.c(u + 1.5, v + 0.6, 0.22, 'task'); } else g.c(u + 0.6, v + 0.6, 0.22, 'task');
        u += w + 0.6; placed++;
      }
    }
    return placed;
  },
  'Z-03': (g, L, S) => {
    const m = 0.35, dl = Math.min(2.1, S - 0.7);
    g.r(m, (S - Math.min(1.8, S - 0.6)) / 2, 0.45, Math.min(1.8, S - 0.6), 'cred');
    g.c(m + 0.9, S / 2, 0.3, 'xchair');
    g.r(m + 1.25, (S - dl) / 2, 0.9, dl, 'xdesk');
    g.c(m + 2.6, S / 2 - 0.5, 0.26, 'vchair'); g.c(m + 2.6, S / 2 + 0.5, 0.26, 'vchair');
    if (L >= 5.9) { const cu = L - 1.4; g.c(cu, S / 2, 0.6, 'disc'); chairsAround(g, cu, S / 2, 0.6, 4, 'vchair'); }
    else if (L >= 4.7) g.r(L - 1.2, (S - 2.0) / 2, 0.85, 2.0, 'xsofa');
    return 1;
  },
  'Z-04': (g, L, S) => {
    const m = 0.35, dl = Math.min(1.6, S - 0.7);
    g.r(m, (S - Math.min(1.2, S - 0.6)) / 2, 0.45, Math.min(1.2, S - 0.6), 'mstore');
    g.c(m + 0.85, S / 2, 0.28, 'hchair');
    g.r(m + 1.15, (S - dl) / 2, 0.75, dl, 'ddesk');
    g.c(m + 2.3, S / 2 - 0.45, 0.25, 'vchair'); g.c(m + 2.3, S / 2 + 0.45, 0.25, 'vchair');
    if (L >= 3.9) g.r(L - 0.8, (S - 0.9) / 2, 0.45, 0.9, 'mstore');
    return 1;
  },
  'Z-05': (g, L, S) => {
    const m = 0.3, dl = Math.min(1.5, S - 0.6);
    g.c(m + 0.5, S / 2, 0.27, 'mchair2');
    g.r(m + 0.85, (S - dl) / 2, 0.7, dl, 'mdesk');
    g.r(m + 0.9, (S + dl) / 2 - 0.5, 0.45, 0.4, 'ped');
    if (S >= 2.6) { g.c(m + 1.95, S / 2 - 0.4, 0.24, 'vchair'); g.c(m + 1.95, S / 2 + 0.4, 0.24, 'vchair'); } else g.c(m + 1.95, S / 2, 0.24, 'vchair');
    if (L >= 3.3) g.r(L - 0.75, (S - 0.9) / 2, 0.45, 0.9, 'lowfile');
    return 1;
  },
  'Z-06': (g, L, S, z) => tableRoom(g, L, S, z.seats, 'board'),
  'Z-07': (g, L, S, z) => tableRoom(g, L, S, z.seats, 'conf'),
  'Z-08': (g, L, S, z) => tableRoom(g, L, S, z.seats, 'meet'),
  'Z-09': (g, L, S, z) => { g.c(L / 2, S / 2, 0.5, 'itable'); chairsAround(g, L / 2, S / 2, 0.5, Math.min(4, z.seats || 3), 'uchair'); return z.seats || 3; },
  'Z-10': (g, L, S) => {
    let n = 0, k = 0; const cw = 3.2, ch = 3.0;
    for (let v = 0.2; v + ch <= S + 0.01; v += ch) for (let u = 0.2; u + cw <= L + 0.01; u += cw) {
      if (k % 2 === 0) { g.r(u + 0.8, v + 1.1, 1.6, 0.8, 'htable'); [0.4, 1.2].forEach(d => { g.c(u + 0.8 + d, v + 0.75, 0.2, 'stool'); g.c(u + 0.8 + d, v + 2.25, 0.2, 'stool'); }); n += 4; }
      else { g.r(u + 0.7, v + 0.35, 1.8, 0.6, 'media'); g.r(u + 0.6, v + 1.9, 2.0, 0.85, 'sofa'); g.r(u + 0.25, v + 0.4, 0.1, 1.2, 'wb'); n += 3; }
      k++;
    }
    if (!k && S >= 1.6 && L >= 2.2) { g.r((L - 1.6) / 2, (S - 0.8) / 2, 1.6, 0.8, 'htable'); g.c(L / 2 - 1.0, S / 2, 0.2, 'stool'); g.c(L / 2 + 1.0, S / 2, 0.2, 'stool'); n = 2; }
    return n;
  },
  'Z-11': (g, L, S) => lounge(g, L, S, 'work'),
  'Z-15': (g, L, S) => lounge(g, L, S, 'breakout'),
  'Z-12': (g, L, S, z) => {
    g.r(0.4, (S - 0.6) / 2, 0.6, 0.6, 'lectern');
    const aisle = S >= 6 ? 1.0 : 0, blocks = aisle ? [[0.4, S / 2 - aisle / 2], [S / 2 + aisle / 2, S - 0.4]] : [[0.4, S - 0.4]];
    let n = 0;
    for (let u = 2.2; u + 1.3 <= L - 0.2 && n < z.seats; u += 1.5) {
      for (const [a, b] of blocks) {
        const k = Math.floor((b - a) / 1.5);
        for (let i = 0; i < k && n < z.seats; i++) {
          const vt = a + i * 1.5; g.r(u, vt, 0.6, 1.5, 'ntable');
          g.c(u + 0.95, vt + 0.375, 0.24, 'tchair'); g.c(u + 0.95, vt + 1.125, 0.24, 'tchair'); n += 2;
        }
      }
    }
    return n;
  },
  'Z-13': (g, L, S, z, P) => {
    let n = 0, vs = 0.4;
    if (S >= 6 && L >= 6) { g.r(0.4, 0.3, L - 0.8, 0.6, 'counter'); for (let u = 0.75; u < L - 0.6; u += 0.65) { g.c(u, 1.15, 0.2, 'stool'); n++; } vs = 1.8; }
    const per = Math.max(1, Math.floor((L - 2.4) / 2 + 1e-6) + 1), rows = Math.min(Math.floor((S - 2.3 - vs) / 2.3 + 1e-6) + 1, Math.ceil((z.seats - n) / 4 / per)), last = P && P.booths && (rows > 1 || vs > 1) ? vs + (rows - 1) * 2.3 - 0.01 : Infinity;   // the last row is booths: benches in place of chairs
    for (let v = vs; v + 2.1 <= S - 0.2; v += 2.3) for (let u = 0.4; u + 1.8 <= L - 0.2; u += 2.0) {
      if (n >= z.seats) break;
      g.r(u + 0.3, v + 0.75, 1.2, 0.75, 'dtable');
      if (v >= last) { g.r(u + 0.3, v + 0.17, 1.2, 0.5, 'bbench'); g.r(u + 0.3, v + 1.58, 1.2, 0.5, 'bbench'); }
      else [[0.6, 0.4], [1.2, 0.4], [0.6, 1.85], [1.2, 1.85]].forEach(([a, b]) => g.c(u + a, v + b, 0.23, 'cafechair'));
      n += 4;
    }
    return n;
  },
  'Z-14': (g, L, S) => {
    g.r(0.3, 0.3, L - 0.6, 0.6, 'pcounter');
    if (S >= 2.6) for (let u = 0.9, k = 0; u + 0.4 <= L - 0.3 && k < 3; u += 1.4, k++) g.c(u, S - 0.8, 0.35, 'bistro');
    return 1;
  },
  'Z-16': (g, L, S) => {
    const dl = Math.min(2.4, L - 0.6), v = clamp(S * 0.45, 0.9, S - 1.0);
    g.r((L - dl) / 2, v, dl, 0.8, 'rdesk'); g.c(L / 2, v - 0.45, 0.28, 'rchair'); return 1;
  },
  'Z-17': (g, L, S, z) => {
    let n = 0;
    for (let u = 0.4; u + 2.0 <= L - 0.3 && n < z.seats; u += 2.4) { g.r(u, 0.3, 2.0, 0.85, 'wsofa'); if (S >= 2.2) g.r(u + 0.5, 1.4, 1.0, 0.5, 'ctab'); n += 3; }
    if (S >= 4) for (let u = 0.6; u + 0.8 <= L - 0.3 && n < z.seats; u += 1.2) { g.r(u, S - 1.1, 0.8, 0.8, 'arm'); n++; }
    return n;
  },
  'Z-18': (g, L, S) => { g.r(0.4, 0.4, 0.8, 0.6, 'podium'); if (L >= 3) g.r(1.6, 0.4, 1.2, 0.6, 'bag'); if (S >= 2) g.r(0.4, S - 0.7, 0.6, 0.3, 'keycab'); return 1; },
  'Z-19': (g, L, S) => {
    for (let u = 0.3; u + 0.9 <= L * 0.55; u += 0.95) g.r(u, 0.3, 0.9, 0.45, 'rack');
    if (S >= 2.4) for (let u = 0.3, k = 0; u + 0.9 <= L * 0.5 && k < 3; u += 0.95, k++) g.r(u, S - 0.75, 0.9, 0.45, 'almirah');
    if (L * 0.6 + 1.8 <= L - 0.3) g.r(L * 0.6, 0.3, 1.8, 0.6, 'printc');
    if (S >= 2.6) { g.r(L - 0.95, S - 1.35, 0.6, 1.0, 'srack'); g.r(L - 1.6, S - 1.35, 0.6, 1.0, 'srack'); }
    return 1;
  },
  'Z-20': (g, L, S, z) => {
    const banks = S >= 2.4 ? [0.3, S - 0.8] : [0.3]; let n = 0;
    for (const v of banks) for (let u = 0.3; u + 0.4 <= L - 0.3 && n < z.seats; u += 0.42) { g.r(u, v, 0.4, 0.5, 'locker'); n += 4; }
    if (S >= 2.4 && L >= 2.4) g.r((L - 1.8) / 2, S / 2 - 0.2, 1.8, 0.4, 'lbench');
    return n;
  },
  'Z-21': (g, L, S) => {
    g.r(0.3, 0.3, 1.9, 0.7, 'bed'); if (L >= 3.2) g.r(2.5, 0.3, 0.6, 0.4, 'medcab');
    if (S >= 2.6) { g.r(0.4, S - 1.0, 1.2, 0.6, 'docdesk'); g.c(0.8, S - 1.45, 0.24, 'vchair'); g.c(1.3, S - 0.15 - 0.25, 0.24, 'vchair'); }
    if (L >= 3.6 && S >= 2.4) g.r(L - 1.2, S - 1.25, 0.8, 0.9, 'recliner');
    return 1;
  },
  'Z-22': (g, L, S) => {
    if (L >= 5.6 && S >= 3.4) g.r((L - 2.74) / 2, (S - 1.525) / 2, 2.74, 1.525, 'tt');
    else g.r((L - 1.4) / 2, (S - 0.75) / 2, 1.4, 0.75, 'foos');
    g.r(0.3, 0.3, 1.8, 0.45, 'tvc');
    if (S >= 3) { g.c(0.8, 1.3, 0.3, 'gchair'); g.c(1.6, 1.3, 0.3, 'gchair'); }
    return 1;
  }
};

function lounge(g, L, S, kind) {
  let k = 0, n = 0; const cw = 3.6, ch = 3.4;
  for (let v = 0.1; v + ch <= S + 0.01; v += ch) for (let u = 0.1; u + cw <= L + 0.01; u += cw) {
    if (kind === 'breakout' && k % 2 === 1) {
      g.c(u + 1.8, v + 1.7, 0.4, 'ctab');
      [[1.0, 1.0], [2.6, 1.0], [1.0, 2.4], [2.6, 2.4]].forEach(([a, b]) => g.c(u + a, v + b, 0.38, 'bean')); n += 4;
    } else if (kind === 'work' && k % 2 === 1) {
      g.r(u + 0.6, v + 0.3, 2.4, 0.9, 'psofa'); g.r(u + 0.6, v + 2.2, 2.4, 0.9, 'psofa'); g.r(u + 1.35, v + 1.4, 0.9, 0.6, 'ctab'); n += 6;
    } else {
      g.r(u + 0.8, v + 0.3, 2.0, 0.85, 'sofa'); g.r(u + 1.3, v + 1.45, 1.0, 0.6, 'ctab');
      g.r(u + 0.8, v + 2.35, 0.8, 0.8, 'arm'); g.r(u + 2.0, v + 2.35, 0.8, 0.8, 'arm'); n += 5;
    }
    k++;
  }
  if (!k) { // narrow strip fallback: armchairs + side tables
    const v = (S - 0.8) / 2;
    if (S >= 1.2) for (let u = 0.3; u + 0.8 <= L - 0.3; u += 1.4) { g.r(u, v, 0.8, 0.8, 'arm'); if (u + 1.3 <= L - 0.3) g.c(u + 1.1, S / 2, 0.22, 'pouf'); n++; }
  }
  return n;
}

function furnish(zone, P, cols, corridors) {
  const { x, y, w, h } = zone.rect, hz = zone.hz ?? (w >= h), L = hz ? w : h, S = hz ? h : w;
  const g = G();
  const toG = (u, v, lu, lv) => hz ? { x: x + u, y: y + v, w: lu, h: lv } : { x: x + v, y: y + u, w: lv, h: lu };
  const near = (cols || []).filter(c => rectsOverlap(colRect(c), zone.rect, 0.1));
  if (near.length) g.blk = (u, v, lu, lv) => { const r = toG(u, v, lu, lv); return near.some(c => rectsOverlap(colRect(c), r, 0.05)); };
  if (zone.zid === 'Z-01' && corridors && denseOn(P)) g.site = deskSite(zone.rect, hz, cols, corridors);
  const own = typeof roomGen === 'function' ? roomGen(zone, P) : null, fn = own || GEN[zone.zid];
  let flip = false;
  if (own && zone.tpl && corridors) {   // template rooms: the desk or screen wall goes to the end away from the corridor
    const at = u => { const p = toG(u, S * 0.5, 0, 0); return corridors.some(k => p.x > k.x && p.x < k.x + k.w && p.y > k.y && p.y < k.y + k.h); }, blk = g.blk;
    flip = at(-0.15) && !at(L + 0.15); if (flip && blk) g.blk = (u, v, lu, lv) => blk(L - u - lu, v, lu, lv);
  }
  let n = fn ? fn(g, L, S, zone, P) : 0;
  if (flip) g.items.forEach(it => { it.u = L - it.u - (it.sh === 'c' ? 0 : it.lu); });
  let furn = g.items.map(it => {
    const o = it.sh === 'c'
      ? (hz ? { sh: 'c', t: it.t, cx: x + it.u, cy: y + it.v, r: it.rad } : { sh: 'c', t: it.t, cx: x + it.v, cy: y + it.u, r: it.rad })
      : { sh: it.sh, t: it.t, ...toG(it.u, it.v, it.lu, it.lv) };
    o.grp = it.grp; return o;
  });
  // drop anything that clashes with a structural column (a whole workstation goes with its desk)
  if (near.length) {
    const box = f => f.sh === 'c' ? { x: f.cx - f.r, y: f.cy - f.r, w: 2 * f.r, h: 2 * f.r } : f;
    const bad = furn.filter(f => near.some(c => rectsOverlap(colRect(c), box(f), 0.02)));
    if (bad.length) {
      const grps = new Set(bad.map(f => f.grp).filter(Boolean));
      const before = furn.length;
      furn = furn.filter(f => !bad.includes(f) && !(f.grp && grps.has(f.grp)));
      zone.colClash = before - furn.length;
      if (zone.zid === 'Z-01') n = furn.filter(f => f.t === 'desk').length;
      else if (n > 1 && furn.length < before) { const seatT = /chair|stool|bean|sofa|arm/; const lost = bad.reduce((t, f) => t + (seatT.test(f.t) ? 1 : boothSeats(f.t)), 0); n = Math.max(0, n - lost); }
    }
  }
  zone.placedN = n;
  zone.furn = furn;
}

/* ---------- layout engine ---------- */
/* tune / dry are internal: a layout option that does not suit the floor is re-solved with looser settings (archVariantOf),
   dry returns only the fit score of the packed plan */
function buildPlan(S, tune, dry) {
  if (S.floors && typeof floorBuildInput === 'function') { S = floorBuildInput(S); if (S.plan) return S.plan; }   // one floor of a building (floors.js)
  if (!S.roomMode && typeof roomSolve === 'function' && roomsOn(S) && archCfg(S).enabled && archCfg(S).variant !== 'legacy') return roomSolve(S, tune, dry);   // planning/rooms.js
  // V = circulation-first layout variant (arch.js); null keeps the original packing exactly
  let V = null;
  try { V = typeof archVariantOf === 'function' ? archVariantOf(S, tune) : null; } catch (e) { V = null; }
  const RT = V && S.roomMode ? ROOM_RULES : null, loop = RT && (S.roomMode === 'double' || S.roomMode === 'single');   // room templates
  if (loop) V = { ...V, ring: 'full', ring2: null, roomLoop: S.roomMode, facadeLoop: false }; else if (RT && S.roomMode === 'inner') V = { ...V, roomsInterior: true };
  // stairs, lifts and washrooms: this option's own arrangement, when they are free to move (arch.js)
  if (V) { try { S = archCoreInput(S, V.name) || S; } catch (e) { /* keep them as drawn */ } }
  const pts = floorPts(S), cores = S.floor.cores, prog = program(S), P = { ...prog.P, deskW: S.profile.deskW, deskD: S.profile.deskD, ...(V ? V.desk : {}), ...(S.profile.denseDesks ? { dense: true, ...(S.profile.denseAisle ? { denseAisle: Math.max(1, +S.profile.denseAisle || 1.2) } : {}) } : {}), ...(RT ? { rooms: true } : {}), ...(V ? { booths: true } : {}) };
  const dense = denseOn(P), siteOf = (rect, hz) => dense ? deskSite(rect, hz, prog.area.cols, corridors) : undefined;
  const RD = RT ? RT.row : S.profile.roomDepth;
  let ent = entrancePt(S, pts);
  let C = S.profile.aisle;
  const roomBands = [], openBands = [], corridors = [], warnings = [];
  // circulation first: enforce the minimum corridor width and reserve the core ring + entrance spine before packing
  let reserved = { rects: [], spine: [], ring: [] };
  if (V) {
    if (C < V.corrMin) { warnings.push(`Corridor width raised from ${C} m to the ${V.corrMin} m minimum clear width.`); C = V.corrMin; }
    // every layout option solves its own entrance (wall, position, style); packing then grows from it
    try {
      const E = archSolveEntrance(S, pts, cores, prog.area.cols, V, C); if (E) ent = E.at;
      reserved = archReserveCirculation(S, pts, cores, ent, C, V, prog.area.cols, E);
    } catch (e) { reserved = { rects: [], spine: [], ring: [] }; ent = entrancePt(S, pts); }
    if (S.floorKind === 'ground') { try { reserved.hall = floorHall(S, pts, cores, reserved, prog); } catch (e) { reserved.hall = null; } }   // arrival hall (floors.js)
    reserved.rects.forEach(r => corridors.push({ ...r }));
  }
  const solid = cores.concat(reserved.foyer ? [reserved.foyer] : [], reserved.hall ? reserved.hall.parts.map(p => p.rect) : []);   // cores plus the entrance vestibule / recess and the arrival hall
  const rects = decompose(pts, reserved.rects.length ? solid.concat(reserved.rects) : solid);
  if (!isOrtho(pts)) warnings.push('Floor outline has angled or curved sides — rooms and desks stay square and step along them, so some space beside those sides is left open.');

  const colsR = V ? (prog.area.cols || []).map(colRect) : [];
  rects.forEach(r => {
    const hz = RT && S.roomMode === 'ends' && Math.min(r.w, r.h) >= 7 ? r.w < r.h : r.w >= r.h, L = hz ? r.w : r.h, D = hz ? r.h : r.w;
    const loInt = hz ? pip([r.x + r.w / 2, r.y - 0.3], pts) : pip([r.x - 0.3, r.y + r.h / 2], pts);
    const hiInt = hz ? pip([r.x + r.w / 2, r.y + r.h + 0.3], pts) : pip([r.x + r.w + 0.3, r.y + r.h / 2], pts);
    const mkSeq = rd => {
      if (loop && reserved.loop) return D < 2.4 ? [] : [[arWithin(reserved.loop, r, 0.02) && D >= 2.6 && (D <= 5 || D >= 7 && D <= RT.block + 0.2) ? 'room' : 'open', D]];
      if (D >= 2 * RD + 2 * C + 12) return [['room', rd], ['corr', C], ['open', D - 2 * rd - 2 * C], ['corr', C], ['room', rd]];
      // legacy puts rooms toward the interior; circulation-first puts them on the facade side so the open area stays connected
      if (D >= RD + C + 4.2) { const q = [['room', rd], ['corr', C], ['open', D - rd - C]]; if (V ? (V.roomsInterior ? (hiInt && !loInt) : (loInt && !hiInt)) : (hiInt && !loInt)) q.reverse(); return q; }
      if (D >= 2.4) return [['open', D]];
      return [];
    };
    const seq = V ? archBandSequence(r, hz, L, RD, colsR, mkSeq) : mkSeq(RD);
    let off = 0;
    seq.forEach(([k, d], si) => {
      const b = hz ? { x: r.x, y: r.y + off, w: L, h: d } : { x: r.x + off, y: r.y, w: d, h: L };
      Object.assign(b, { hz, L, D: d, kind: k }); off += d;
      if (V && k === 'corr') b.role = 'band';
      if (V && k === 'room') b.outerInt = si === 0 ? loInt : si === seq.length - 1 ? hiInt : false;
      (k === 'room' ? roomBands : k === 'open' ? openBands : corridors).push(b);
    });
  });
  const orient = b => {
    const A = b.hz ? [b.x, b.y + b.h / 2] : [b.x + b.w / 2, b.y], B = b.hz ? [b.x + b.w, b.y + b.h / 2] : [b.x + b.w / 2, b.y + b.h];
    const dA = Math.hypot(A[0] - ent[0], A[1] - ent[1]), dB = Math.hypot(B[0] - ent[0], B[1] - ent[1]);
    b.rev = dB < dA; b.dmin = Math.min(dA, dB);
  };
  [...roomBands, ...openBands].forEach(orient);
  roomBands.sort((a, b) => a.dmin - b.dmin); openBands.sort((a, b) => a.dmin - b.dmin);
  // core-focused variants fill the bands nearest the building core first (rooms wrap the core)
  if (V && V.bandSort === 'core' && cores.length) {
    const cb = unionBox(cores), cc = [cb.x + cb.w / 2, cb.y + cb.h / 2], dc = b => Math.hypot(b.x + b.w / 2 - cc[0], b.y + b.h / 2 - cc[1]);
    openBands.sort((a, b) => dc(a) - dc(b));
  }
  const seg = (b, cur, len) => b.hz
    ? { x: b.rev ? b.x + b.L - cur - len : b.x + cur, y: b.y, w: len, h: b.D }
    : { x: b.x, y: b.rev ? b.y + b.L - cur - len : b.y + cur, w: b.D, h: len };

  // items
  const rowsOn = prog.rows.filter(r => r.on && r.qty > 0);
  const byId = id => rowsOn.find(r => r.z.id === id);
  const roomOrder = (V && V.roomOrder) || ['Z-06', 'Z-07', 'Z-09', 'Z-12', 'Z-08', 'Z-03', 'Z-04', 'Z-05', 'Z-21', 'Z-14', 'Z-19', 'Z-22'];
  const roomItems = [];
  const pods = byId('Z-02'); let podsLeft = pods ? pods.qty : 0, focus = [];
  roomOrder.forEach(id => { const r = byId(id); if (!r) return; for (let i = 0; i < r.qty; i++) roomItems.push({ r, z: r.z, area: r.unit, seats: r.seats, label: r.qty > 1 ? `${r.z.short} ${i + 1}` : r.z.short }); });
  if (RT) { const g = roomProgramme(roomItems, S.zones, pods, S.roomGrouped); roomItems.splice(0, roomItems.length, ...g.rooms); focus = g.focus; }

  const zones = [];
  // uid: stable zone id so doors stay attached to their room through edits, undo, save / load
  const mk = (it, rect, enclosed) => { const z = { zid: it.z.id, label: it.label, rect, enclosed, seats: it.seats, n: it.n, count: it.count, cat: it.z.cat, uid: 'z' + (zones.length + 1), ...(it.tpl ? { tpl: it.tpl } : {}) }; zones.push(z); return z; };

  // front of house belongs at the door. Where only a room band reaches the entrance, reception, waiting and security take its nearest stretch
  // before the rooms are placed; otherwise they are cut from the closest open band further down.
  const FOH = ['Z-18', 'Z-16', 'Z-17'], door = reserved && (reserved.inner || ent); let front = null;
  const fohItems = () => FOH.flatMap(id => { const r = byId(id); return r ? Array.from({ length: r.qty }, (_, i) => ({ r, z: r.z, area: r.unit, seats: r.seats, label: r.qty > 1 ? `${r.z.short} ${i + 1}` : r.z.short })) : []; });
  const takeFront = (bands, items) => { const f = items.length ? archFrontBlock(bands, items.map(i => i.area), door, seg) : null; if (!f) return false; items.forEach((it, i) => mk(it, f.rects[i], false)); bands.splice(f.band, 1, ...f.rest); return true; };
  if (reserved.hall) { floorHallZones(reserved.hall, zones, byId); front = reserved.hall.foh; }
  if (V && !front) {
    const items = fohItems(), areas = items.map(i => i.area), a = items.length ? archFrontReach(openBands, areas, door, seg) : 0;
    if (a > 12 && archFrontReach(roomBands, areas, door, seg, true) < a - 6) front = takeFront(roomBands, items);
  }

  // rooms: first-fit into room bands
  const cur = roomBands.map(() => 0), last = roomBands.map(() => null), overflow = [];
  // a room band that backs onto the interior gets a link corridor through it at its entrance end,
  // so its band corridor joins the rest of the circulation instead of being boxed in by rooms
  if (V) roomBands.forEach((b, i) => {
    if (!(b.outerInt && b.L >= C + 4.8) || (loop && reserved.loop)) return;
    const k = archBandLink(b, seg, C, colsR); corridors.push(k); cur[i] = b.hz ? k.w : k.h;
  });
  if (RT) {                                                 // templates: modules of rooms, back to back where the band has a corridor on both sides
    const bands = roomBands.map((b, i) => ({ ...b, ...seg(b, cur[i], b.L - cur[i]), L: b.L - cur[i] })).filter(b => b.L > 0.05), n0 = focus.length;
    const pk = roomPack(bands, roomItems, focus, corridors, colsR, archPresetOf(archCfg(S)).doorMin);
    pk.rooms.forEach(x => mk(x.it, x.rect, true));
    podsLeft -= n0 - focus.length; openBands.push(...pk.open); overflow.push(...roomItems); roomItems.length = 0; roomBands.length = 0;
  }
  roomItems.forEach(it => {
    for (let i = 0; i < roomBands.length; i++) {
      const b = roomBands[i], w = Math.max(2.4, it.area / b.D);
      if (cur[i] + w <= b.L + 1e-6) { last[i] = mk(it, seg(b, cur[i], w), true); cur[i] += w; return; }
    }
    overflow.push(it);
  });
  roomBands.forEach((b, i) => {
    const rem = b.L - cur[i];
    if (rem <= 0.05) return;
    const sr = seg(b, cur[i], rem);
    if (rem < 2.4 && last[i]) { const z = last[i].rect, x0 = Math.min(z.x, sr.x), y0 = Math.min(z.y, sr.y); last[i].rect = { x: x0, y: y0, w: Math.max(z.x + z.w, sr.x + sr.w) - x0, h: Math.max(z.y + z.h, sr.y + sr.h) - y0 }; }
    else if (rem >= 2.4) { const nb = { ...sr, hz: b.hz, L: rem, D: b.D, kind: 'open', rev: false, dmin: 1e9 }; openBands.push(nb); }
  });

  // open items
  const openItems = [];
  const pushOpen = (id, extra) => { let r = byId(id); if (!r) return; if (RT && r.z.flex && !extra && r.qty > RT.social) r = { ...r, qty: RT.social, unit: r.unit * r.qty / RT.social };   // fewer, larger open settings
    for (let i = 0; i < (extra?.once ? 1 : r.qty); i++) openItems.push({ r, z: r.z, area: extra?.once ? r.qty * r.unit : r.unit, seats: r.seats, split: !!r.z.split, flex: !!r.z.flex, label: (!extra?.once && r.qty > 1) ? `${r.z.short} ${i + 1}` : r.z.short, count: extra?.once ? r.qty : undefined }); };
  const deskRow = byId('Z-01');
  const openOrder = (V && V.openOrder) || ['Z-18', 'Z-16', 'Z-17', 'rooms', 'Z-01', 'Z-02', 'Z-10', 'Z-11', 'Z-20', 'Z-15', 'Z-13'];
  openOrder.forEach(key => {
    if (front && FOH.includes(key)) return;
    if (key === 'rooms') { if (overflow.length) openItems.push({ cluster: true, rooms: overflow, label: 'rooms', area: overflow.reduce((s, r) => s + r.area, 0) }); }
    else if (key === 'Z-01') { if (deskRow) openItems.push({ r: deskRow, z: deskRow.z, kind: 'desk', n: deskRow.qty, label: deskRow.z.short }); }
    else if (key === 'Z-02') { if (pods) { let left = podsLeft; while (left > 0) { const c = Math.min(6, left); openItems.push({ r: pods, z: pods.z, area: c * pods.unit, count: c, label: pods.z.short }); left -= c; } } }
    else pushOpen(key, key === 'Z-20' || key === 'Z-13' ? { once: true } : undefined);
  });

  // flex scaling
  const A = openBands.reduce((s, b) => s + b.L * b.D, 0);
  const Davg = openBands.length ? A / openBands.reduce((s, b) => s + b.L, 0) : 6;
  const deskA = deskRow ? Math.min(A, (deskLen(deskRow.qty, Davg, P, 2000) || 0) * Davg * ((V && V.deskBias) || 1)) : 0;
  const rigid = openItems.filter(i => !i.flex && i.kind !== 'desk').reduce((s, i) => s + i.area, 0);
  const flex = openItems.filter(i => i.flex).reduce((s, i) => s + i.area, 0);
  const avail = A - rigid - deskA;
  if (flex > 0 && avail < flex) {
    const f = Math.max(V && V.deskBias ? 0.35 : 0.5, avail / flex);
    openItems.forEach(i => { if (i.flex) i.area *= f; });
    if (f < 0.99) warnings.push(`Collaboration, lounge, breakout and café areas were scaled to ${Math.round(f * 100)}% to fit the floor plate.`);
  }

  // sequential placement through open bands
  const q = openItems.slice(); let bi = 0, c = 0;
  // front of house belongs at the door: options that fill another part of the floor first still get reception, waiting and security beside the entrance
  if (V && !front) { const foh = q.filter(i => i.z && FOH.includes(i.z.id)); if (takeFront(openBands, foh)) foh.forEach(it => q.splice(q.indexOf(it), 1)); }
  const spare = [];
  // circulation-first overflow rooms: one row of rooms per band, every room fronting a corridor (arch.js solves the row)
  const placeClusterV2 = (b, c0, rem, it) => {
    if (RT && b.D >= 5.7 && b.D <= 9) {                      // deep band with a corridor on both sides: rooms back to back
      const s = seg(b, c0, rem), bd = { ...s, hz: b.hz, L: rem, D: b.D };
      if (roomStretches(bd, corridors).some(k => k.lo && k.hi)) {
        const pk = roomPack([bd], it.rooms, focus, corridors, colsR, archPresetOf(archCfg(S)).doorMin);
        if (pk.rooms.length) { pk.rooms.forEach(x => mk(x.it, x.rect, true)); spare.push(...pk.open.map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h }))); return rem; }
      }
    }
    const row = archRoomRow(b, c0, rem, it.rooms, RD, C, pts, corridors, seg, V.openRows); if (!row) return 0;
    row.rooms.forEach(x => mk(it.rooms[x.i], x.rect, true));
    if (row.corridor) corridors.push(row.corridor);
    if (row.spare) spare.push(row.spare);
    it.rooms = it.rooms.slice(row.rooms.length);
    return row.used;
  };
  while (q.length && bi < openBands.length) {
    const b = openBands[bi], rem = b.L - c, it = q[0];
    if (rem < 1.2) { if (rem > 0.3) spare.push(seg(b, c, rem)); bi++; c = 0; continue; }
    if (it.cluster && V) {
      const used = placeClusterV2(b, c, rem, it);
      if (used > 0) { c += used; if (!it.rooms.length) q.shift(); continue; }
    }
    if (it.kind === 'desk') {
      const need = deskLen(it.n, b.D, P, rem, L => siteOf(seg(b, c, L), b.hz));
      if (need <= rem + 1e-6) { const z = mk({ ...it }, seg(b, c, need), false); z.n = it.n; z.hz = b.hz; c += need; q.shift(); }
      else {
        const cap = deskCap(rem, b.D, P, siteOf(seg(b, c, rem), b.hz));
        if (cap > 0) { const z = mk({ ...it }, seg(b, c, rem), false); z.n = cap; z.hz = b.hz; it.n -= cap; }
        else spare.push(seg(b, c, rem));
        bi++; c = 0;
      }
      continue;
    }
    if (it.cluster && !V) {
      // stack enclosed rooms in columns across the band depth (rows ≈ room depth)
      const k = Math.max(1, Math.round(b.D / RD)); let used = 0, i = 0;
      while (i < it.rooms.length) {
        const col = it.rooms.slice(i, i + k), d = b.D / col.length;
        const cw = Math.max(2.4, ...col.map(r => r.area / d));
        if (used + cw > rem + 1e-6) break;
        const s = seg(b, c + used, cw);
        col.forEach((r, j) => mk(r, b.hz ? { x: s.x, y: s.y + j * d, w: cw, h: d } : { x: s.x + j * d, y: s.y, w: d, h: cw }, true));
        used += cw; i += col.length;
      }
      if (i > 0) { c += used; it.rooms = it.rooms.slice(i); if (!it.rooms.length) q.shift(); continue; }
    }
    const w = it.cluster ? Infinity : Math.max(RT && it.flex ? 3.4 : 2.0, it.area / b.D);
    if (w <= rem + 1e-6) { mk(it, seg(b, c, w), !!it.room); c += w; q.shift(); continue; }
    if (it.split && rem >= 2.4) {
      const part = { ...it, area: rem * b.D };
      if (it.seats) { part.seats = Math.round(it.seats * (rem * b.D) / it.area); it.seats -= part.seats; }
      mk(part, seg(b, c, rem), false); it.area -= rem * b.D; bi++; c = 0; continue;
    }
    if (RT && it.flex && rem >= 3.4 && w * 0.4 <= rem) { mk(it, seg(b, c, rem), false); q.shift(); bi++; c = 0; continue; }   // an open setting may be smaller than asked for
    const j = q.findIndex((x, k) => k > 0 && (x.kind === 'desk' || x.split));
    if (j > 0 && rem >= 2.4) { const [x] = q.splice(j, 1); q.unshift(x); continue; }
    spare.push(seg(b, c, rem)); bi++; c = 0;
  }
  for (; bi < openBands.length; bi++) { const b = openBands[bi], rem = b.L - c; if (rem > 0.3) spare.push(seg(b, c, rem)); c = 0; }
  // back-fill leftover pieces with anything still unplaced
  spare.sort((a, b) => b.w * b.h - a.w * a.h);
  if (V) {
    // circulation-first: offer each leftover piece to every unplaced item in turn, so one room cluster
    // that does not fit cannot hold back the workstations queued behind it
    let guard = 0;
    for (let si = 0; si < spare.length && q.length && guard++ < 5000; si++) {
      const rc = spare[si]; if (Math.min(rc.w, rc.h) < 2.0) continue;
      const hz = rc.w >= rc.h, L = hz ? rc.w : rc.h, D = hz ? rc.h : rc.w;
      let used = 0;
      for (let qi = 0; qi < q.length && !used; qi++) {
        const it = q[qi];
        if (it.kind === 'desk') {
          const site = l => siteOf(hz ? { ...rc, w: l } : { ...rc, h: l }, hz), need = Math.min(L, deskLen(it.n, D, P, L, site)), len = need === Infinity ? L : need, cap = deskCap(len, D, P, site(len));
          if (cap <= 0) continue;
          const z = mk({ ...it }, hz ? { ...rc, w: len } : { ...rc, h: len }, false); z.n = Math.min(cap, it.n); z.hz = hz; it.n -= z.n; if (it.n <= 0) q.splice(qi, 1);
          used = len;
        } else if (it.cluster) {
          const u = placeClusterV2({ x: rc.x, y: rc.y, w: rc.w, h: rc.h, hz, L, D, rev: false }, 0, L, it);
          if (u > 0) { if (!it.rooms.length) q.splice(qi, 1); used = u; }
        } else if (it.area * (RT && it.flex && D >= 2.4 ? 0.4 : 1) <= rc.w * rc.h * 1.05) {
          const len = Math.min(L, Math.max(2.0, it.area / D));
          mk(it, hz ? { ...rc, w: len } : { ...rc, h: len }, false); q.splice(qi, 1); used = len;
        }
      }
      if (used) { spare[si] = hz ? { ...rc, x: rc.x + used, w: rc.w - used } : { ...rc, y: rc.y + used, h: rc.h - used }; si--; }
    }
  }
  for (let si = 0; !V && si < spare.length && q.length; si++) {
    const rc = spare[si], hz = rc.w >= rc.h, L = hz ? rc.w : rc.h, D = hz ? rc.h : rc.w;
    const it = q[0];
    if (it.kind === 'desk') {
      const site = l => siteOf(hz ? { ...rc, w: l } : { ...rc, h: l }, hz), need = Math.min(L, deskLen(it.n, D, P, L, site)), cap = deskCap(need === Infinity ? L : need, D, P, site(need === Infinity ? L : need));
      if (cap <= 0) continue;
      const len = need === Infinity ? L : need, part = hz ? { ...rc, w: len } : { ...rc, h: len };
      const z = mk({ ...it }, part, false); z.n = Math.min(cap, it.n); z.hz = hz; it.n -= z.n; if (it.n <= 0) q.shift();
      spare[si] = hz ? { ...rc, x: rc.x + len, w: rc.w - len } : { ...rc, y: rc.y + len, h: rc.h - len };
      if (Math.min(spare[si].w, spare[si].h) > 0.3) si--;
    } else if (!it.cluster && it.area <= rc.w * rc.h * 1.05 && Math.min(rc.w, rc.h) >= 2.0) {
      const len = Math.min(L, Math.max(2.0, it.area / D)), part = hz ? { ...rc, w: len } : { ...rc, h: len };
      mk(it, part, false); q.shift();
      spare[si] = hz ? { ...rc, x: rc.x + len, w: rc.w - len } : { ...rc, y: rc.y + len, h: rc.h - len };
      si--;
    }
  }
  spare.forEach(rc => { if (rc.w * rc.h >= (S.floorKind === 'ground' ? 0.5 : RT ? 0.05 : 4)) zones.push({ zid: 'SPARE', label: 'Flex / Expansion', rect: rc, enclosed: false, cat: null, furn: [] }); });

  if (RT) { const num = {}; zones.forEach(z => { if (z.tpl && z.zid === 'Z-02') { num[z.tpl] = (num[z.tpl] || 0) + 1; z.label += ' ' + num[z.tpl]; } }); roomMerge(zones, corridors); }
  // circulation is finished before any furniture: join cut-off areas, widen corridors pinched by columns, back one-sided rooms with an aisle
  if (V) {
    const step = fn => { try { fn(); } catch (e) { /* keep as packed */ } };
    step(() => archLinkComponents(zones, corridors, pts, ent, reserved.inner || reserved.entryAt, C));
    step(() => archTrimSlopes(corridors, pts, C));
    step(() => archRelieveCorridors(corridors, zones, pts, solid, prog.area.cols, C));
    step(() => archEnsureAccess({ pts, cores, cols: prog.area.cols, zones, corridors, arch: { entrance: reserved.entrance } }, Math.max(V.corrMin, Math.min(C, 1.2))));
    step(() => archTrimSlopes(corridors, pts, C));
    if (RT) step(() => roomMerge(zones, corridors));
  }

  // furnish
  const cols = prog.area.cols;
  zones.forEach(z => { if (z.zid !== 'SPARE') furnish(z, P, cols, corridors); });
  // circulation-first: desks lost to columns are made up in leftover flex pieces (largest first)
  if (V && deskRow) {
    let short = deskRow.qty - zones.filter(z => z.zid === 'Z-01').reduce((t, z) => t + (z.placedN || 0), 0);
    zones.filter(z => z.zid === 'SPARE' && Math.min(z.rect.w, z.rect.h) >= 2.4).sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h).forEach(sp => {
      if (short <= 0) return;
      const z = { zid: 'Z-01', label: deskRow.z.short, rect: sp.rect, enclosed: false, n: short, cat: deskRow.z.cat, uid: 'z' + (zones.length + 1) };
      furnish(z, P, cols, corridors);
      if (z.placedN > 0) { zones[zones.indexOf(sp)] = z; short -= z.placedN; }
    });
  }
  if (S.floorKind === 'ground') floorFill({ pts, cores, cols, zones, corridors, P, arch: V ? { entrance: reserved.entrance } : null });   // no blank areas on a ground floor (floors.js)
  if (V) {
    const fit = archFit({ pts, cores, cols, zones, corridors, arch: { entrance: reserved.entrance } }, deskRow ? deskRow.qty : 0, q.flatMap(i => i.cluster ? i.rooms : []).length, V.corrMin);
    if (dry) return fit;
    if (tune == null && fit < 0.985) {
      let bt = null, bf = fit + 0.01;
      for (const t of RT ? [4, 1, 8, 5] : [4, 1, 8, 5, 9, 12, 13].concat(V.bandSort === 'core' ? [17, 21, 25] : [], [2, 3, 7, 10, 15], V.bandSort === 'core' ? [19] : [])) if (!(t & 2) || (fit < 0.93 && (V.cross || V.radial || V.facadeLoop || V.ring2))) {   // the option's own corridors go last
        const f = buildPlan(S, t, true); if (f > bf) { bf = f + 0.01; bt = t; } if (f >= 0.985) break; }
      if (bt != null) return S.roomPre ? buildPlan(S, bt) : archRescue(S, buildPlan(S, bt));
    }
  }
  const lost = q.reduce((n, i) => n + (i.kind === 'desk' ? 0 : i.cluster ? i.rooms.length : 1), 0);   // programme items without a place, desks apart
  if (S.roomPre) return { pts, cores, cols, zones, corridors, area: prog.area, arch: { envelope: { glazing: arGlazing({ pts, cores, cols, zones, corridors, arch: { entrance: reserved.entrance } }, archCfg(S), []) } }, lost, tune: tune || 0 };   // packed and furnished only, to shortlist room arrangements
  const useSpare = () => { roomUse(zones).forEach(z => furnish(z, P, cols, corridors)); for (let i = zones.length - 1; i >= 0; i--) if (zones[i].zid === 'SPARE') zones.splice(i, 1); };   // no nameless areas: larger leftovers get a use, slivers stay open floor
  if (RT && !(dense && deskRow && zones.reduce((t, z) => t + (z.zid === 'Z-01' ? z.placedN || 0 : 0), 0) < deskRow.qty)) useSpare();
  const clash = zones.reduce((s, z) => s + (z.colClash || 0), 0);
  if (clash) warnings.push(`${clash} furniture items were left out where they clashed with structural columns.`);
  const inCorr = cols.filter(c => corridors.some(r => rectsOverlap(colRect(c), r, -0.01))).length;
  if (inCorr) warnings.push(`${inCorr} column${inCorr > 1 ? 's sit' : ' sits'} in a primary corridor — check that clear width stays ≥ 1.2 m.`);

  // architectural layer: doors, envelope, furniture repair, reachability / egress diagnostics (arch.js).
  // Additive: if it is missing or fails, the plan stays exactly as packed above.
  let arch = null;
  const post = () => {
    try { arch = archPostProcess({ pts, cores, cols, zones, corridors, ent, P, prog, reserved, ...(S.floorKind ? { floorKind: S.floorKind } : {}) }, S); }
    catch (e) { arch = null; zones.forEach(z => { delete z.archRepaired; }); warnings.push(`Architectural checks could not run on this layout (${(e && e.message) || e}); it is shown as packed.`); }
  };
  if (typeof archPostProcess === 'function') post();
  if (dense && arch && deskRow && !S.floorKind) {   // desks given up to door landings are made up in leftover pieces, then doors and checks run once more
    let short = deskRow.qty - zones.reduce((t, z) => t + (z.zid === 'Z-01' ? z.placedN || 0 : 0), 0), added = 0;
    if (short > 0) zones.filter(z => z.zid === 'SPARE').sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h).forEach(sp => {
      if (short <= 0) return;
      const z = { zid: 'Z-01', label: deskRow.z.short, rect: sp.rect, enclosed: false, n: short, cat: deskRow.z.cat, uid: sp.uid };
      furnish(z, P, cols, corridors); if (z.placedN > 0) { zones[zones.indexOf(sp)] = z; short -= z.placedN; added++; }
    });
    if (added) post();
  }

  if (RT && zones.some(z => z.zid === 'SPARE')) { useSpare(); post(); }

  // dense desk fields: check the finished desks again, independently of the solver
  const deskCheck = dense ? deskCheckNote({ zones, corridors, cols, P, warnings }) : null;

  // unplaced
  const unplaced = q.flatMap(i => i.kind === 'desk' ? [`${i.n} workstations`] : i.cluster ? i.rooms.map(r => r.label) : [i.label]);
  const desksPlaced = zones.filter(z => z.zid === 'Z-01').reduce((s, z) => s + (z.placedN || 0), 0);
  const desksReq = deskRow ? deskRow.qty : 0;
  if (desksReq && desksPlaced < desksReq) warnings.push(`Only ${desksPlaced} of ${desksReq} workstations fit. Increase the desk-sharing ratio, reduce headcount, or remove zones.`);
  if (unplaced.length) {
    const grp = {}; unplaced.forEach(l => { const k = l.replace(/ \d+$/, ''); grp[k] = (grp[k] || 0) + 1; });
    warnings.push(`Not placed (no space left): ${Object.entries(grp).map(([k, n]) => n > 1 ? `${k} ×${n}` : k).join(', ')}. Go back to steps 2–3 to rebalance.`);
  }

  // label numbering for split zones
  const cnt = {};
  zones.forEach(z => { if (z.zid === 'Z-01') { cnt[z.zid] = (cnt[z.zid] || 0) + 1; } });
  if (cnt['Z-01'] > 1) { let k = 0; zones.forEach(z => { if (z.zid === 'Z-01') z.label = `Open Office ${String.fromCharCode(65 + k++)}`; }); }

  const plan = { pts, cores, cols, area: prog.area, zones, corridors, ent, prog, desksPlaced, desksReq, warnings, P, bb: bbox(pts), created: new Date(), rot: 0 };
  if (arch) { plan.arch = arch; plan.variant = arch.cfg.variant; }
  if (deskCheck) plan.deskCheck = deskCheck;
  if (RT) plan.lost = lost;
  if (S.floorKind) { floorTag(plan, S); if (!arch) floorDress(plan, []); plan.emptyRoomCount = emptyRooms(plan).length; }
  const turns = Math.round(((S.layoutRot || 0) % 360 + 360) % 360 / 90);
  for (let i = 0; i < turns; i++) rotatePlan(plan, 1);
  if (plan.arch) {
    try { turns ? archRevalidate(plan) : (arSummarize(plan), plan.arch._sig = arSig(plan, archCfg(S))); }
    catch (e) { plan.arch = null; }
  }
  const out = V && tune == null ? archRescue(S, plan) : plan;
  return S.floorKind === 'ground' && tune == null && !S.hallTry && out.arch && out.arch.diag.counts.errors ? floorHallRetry(S, out) : out;
}

/* Rotate the whole plan by 90° (dir 1 = clockwise on screen, -1 = anticlockwise), keeping it at the same origin */
function rotatePlan(plan, dir) {
  const b = plan.bb;
  // clockwise in a y-down system: (x, y) -> (b.y + b.h - y, x)  then shift so the new bbox starts at the old origin
  const P = dir > 0 ? (x, y) => [b.x + (b.y + b.h - y), b.y + (x - b.x)] : (x, y) => [b.x + (y - b.y), b.y + (b.x + b.w - x)];
  const R = r => { const a = P(r.x, r.y), c = P(r.x + r.w, r.y + r.h); return { ...r, x: Math.min(a[0], c[0]), y: Math.min(a[1], c[1]), w: r.h, h: r.w }; };
  plan.pts = plan.pts.map(p => P(p[0], p[1]));
  plan.cores = plan.cores.map(R);
  plan.cols = (plan.cols || []).map(c => { const [x, y] = P(c.x, c.y); return { ...c, x, y, w: c.d, d: c.w }; });
  plan.corridors = plan.corridors.map(R);
  plan.ent = P(plan.ent[0], plan.ent[1]);
  plan.zones.forEach(z => {
    z.rect = R(z.rect); if (z.hz != null) z.hz = !z.hz;
    z.furn = (z.furn || []).map(f => {
      if (f.sh === 'c') { const [cx, cy] = P(f.cx, f.cy); return { ...f, cx, cy }; }
      return R(f);
    });
  });
  if (plan.arch && typeof archTransform === 'function') { try { archTransform(plan, P, R, dir); } catch (e) { plan.arch = null; } }
  plan.bb = bbox(plan.pts);
  plan.rot = (((plan.rot || 0) + dir * 90) % 360 + 360) % 360;
  return plan;
}

/* Rotate a set of rects / circles 90° clockwise about a centre point */
function rotItems(items, cx, cy) {
  return items.map(f => {
    if (f.sh === 'c') return { ...f, cx: cx - (f.cy - cy), cy: cy + (f.cx - cx) };
    const mx = f.x + f.w / 2, my = f.y + f.h / 2, nx = cx - (my - cy), ny = cy + (mx - cx);
    return { ...f, x: nx - f.h / 2, y: ny - f.w / 2, w: f.h, h: f.w, ...(typeof f.q === 'number' ? { q: (f.q + 1) % 4 } : {}) };
  });
}
const itemBox = f => f.sh === 'c' ? { x: f.cx - f.r, y: f.cy - f.r, w: 2 * f.r, h: 2 * f.r } : { x: f.x, y: f.y, w: f.w, h: f.h };
function unionBox(boxes) {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y };
}
/* Areas nobody has given a purpose: unassigned slab, a room or programmed area without furniture, an unnamed custom area.
   Ground and terrace layouts are solved until this is empty (floorFill / floorDress in floors.js, checked in archValidate). */
function emptyRooms(plan) {
  return plan.zones.filter(z => z.zid === 'SPARE' || !(z.furn || []).length && (z.enclosed || z.zid !== 'CUSTOM' || !z.role));
}
/* Dense desk fields: re-check the clear route to every desk and keep one note about it */
function deskCheckNote(plan) {
  const k = deskAccessCheck(plan, plan.P.denseAisle), cut = k.desks - k.served, i = plan.warnings.findIndex(w => /clear route to a corridor\.$/.test(w));
  if (i >= 0) plan.warnings.splice(i, 1);
  if (cut) plan.warnings.push(`${cut} workstation${cut > 1 ? 's have' : ' has'} no ${k.clear} m clear route to a corridor.`);
  return k;
}
/* Recount desks / seats after manual edits */
function recountPlan(plan) {
  plan.zones.forEach(z => {
    if (!z.edited) return;
    if (z.zid === 'Z-01') z.placedN = (z.furn || []).filter(f => f.t === 'desk').length;
    else if (['Z-06', 'Z-07', 'Z-08', 'Z-09', 'Z-12', 'Z-13'].includes(z.zid)) z.placedN = (z.furn || []).reduce((n, f) => n + (/chair|stool/.test(f.t) ? 1 : boothSeats(f.t)), 0);
  });
  plan.desksPlaced = plan.zones.filter(z => z.zid === 'Z-01').reduce((s, z) => s + (z.placedN || 0), 0);
  if (plan.deskCheck && plan.P && denseOn(plan.P)) plan.deskCheck = deskCheckNote(plan);
}

/* ---------- BOQ ---------- */
function boq(plan) {
  const map = new Map();
  plan.zones.forEach(z => {
    if (!z.furn) return;
    z.furn.forEach(f => {
      const key = z.zid + '|' + f.t;
      if (!map.has(key)) {
        const dims = f.sh === 'c' ? `Dia ${Math.round(f.r * 2000)}` : `${Math.round(Math.max(f.w, f.h) * 1000)} x ${Math.round(Math.min(f.w, f.h) * 1000)}`;
        map.set(key, { zid: z.zid, t: f.t, name: (FURN[f.t] || { n: f.t }).n, dims, qty: 0 });
      }
      map.get(key).qty++;
    });
  });
  return [...map.values()].sort((a, b) => a.zid.localeCompare(b.zid));
}
