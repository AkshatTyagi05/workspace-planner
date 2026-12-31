/* ============================================================
   Workspace Planner — architectural layer (additive)
   Circulation-first reservation, exterior envelope (walls, glazing,
   balconies), wall-attached doors with swing clearances, a
   deterministic furniture repair pass, reachability / egress checks
   on a walkability grid, diagnostics, area & capacity metrics,
   layout variants and validated geometric patches.

   Layer ownership (see archLayers):
     envelope   outline, shafts / cores, columns, balconies, glazing
     interior   partitions and circulation (corridors, aisles, graph) — solved before furniture
     openings   entrance (doors, vestibule / recess), interior, fire, sliding and pocket doors,
                each with its swing envelope and no-furniture landing

   engine.js calls into this file behind typeof/try guards, so if it
   is missing or throws, the plan is still built the legacy way.
   All geometry in metres, y axis pointing down (same as engine.js).
   ============================================================ */

/* ---------- small geometry helpers ---------- */
const arInter = (a, b) => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  return x2 > x + 1e-9 && y2 > y + 1e-9 ? { x, y, w: x2 - x, h: y2 - y } : null;
};
const arGrow = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });
const arWithin = (o, i, tol = 1e-6) => i.x >= o.x - tol && i.y >= o.y - tol && i.x + i.w <= o.x + o.w + tol && i.y + i.h <= o.y + o.h + tol;
const arHas = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
const arR2 = v => Math.round(v * 100) / 100;
const arDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const arRectDist = (a, b) => Math.hypot(Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)));
const arPtRectDist = (p, r) => Math.hypot(Math.max(0, r.x - p[0], p[0] - (r.x + r.w)), Math.max(0, r.y - p[1], p[1] - (r.y + r.h)));
/* length of the edge two rects share (0 when they only touch at a corner or are apart) */
function arShared(a, b, tol = 0.02) {
  if (Math.abs(a.x + a.w - b.x) < tol || Math.abs(b.x + b.w - a.x) < tol) return Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  if (Math.abs(a.y + a.h - b.y) < tol || Math.abs(b.y + b.h - a.y) < tol) return Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  return 0;
}

/* ---------- furniture classes ---------- */
const arGrp = t => ((typeof FURN !== 'undefined' && FURN[t]) || {}).g || 'F-EQUIP';
const arIsSeat = t => arGrp(t) === 'F-SEATING';
const arIsHost = t => /F-WORKSTATION|F-TABLES|F-PODS/.test(arGrp(t));
const arOnDesk = t => t === 'ped' || t === 'screen';
const arSolid = t => !arIsSeat(t) && t !== 'screen';
const AR_DESKS = /^(desk|mdesk|ddesk|xdesk|docdesk|rdesk)$/;
const AR_TABLES = /^(btable|ctable|mtable|itable)$/;
const arBox = f => f.sh === 'c' ? { x: f.cx - f.r, y: f.cy - f.r, w: 2 * f.r, h: 2 * f.r } : { x: f.x, y: f.y, w: f.w, h: f.h };
/* how deep two items (rect / circle) interpenetrate; <= 0 means they do not overlap */
function arPen(f, g) {
  const fc = f.sh === 'c', gc = g.sh === 'c';
  if (fc && gc) return f.r + g.r - Math.hypot(f.cx - g.cx, f.cy - g.cy);
  if (fc || gc) {
    const c = fc ? f : g, r = fc ? g : f;
    const nx = clamp(c.cx, r.x, r.x + r.w), ny = clamp(c.cy, r.y, r.y + r.h), d = Math.hypot(c.cx - nx, c.cy - ny);
    if (d > 0) return c.r - d;
    return c.r + Math.min(c.cx - r.x, r.x + r.w - c.cx, c.cy - r.y, r.y + r.h - c.cy);
  }
  const I = arInter(f, g); return I ? Math.min(I.w, I.h) : -1;
}
const arPenRect = (f, r) => arPen(f, { sh: 'r', x: r.x, y: r.y, w: r.w, h: r.h });
/* how much interpenetration is acceptable between two item types (chairs tuck under tables, pedestals sit under desks) */
function arAllow(a, b) {
  if ((arOnDesk(a) && (arIsHost(b) || arOnDesk(b))) || (arOnDesk(b) && arIsHost(a))) return Infinity;
  const sa = arIsSeat(a), sb = arIsSeat(b);
  if ((sa && /pod/.test(b)) || (sb && /pod/.test(a))) return Infinity;
  if ((sa && arIsHost(b)) || (sb && arIsHost(a))) return 0.3;
  if (sa && sb) return 0.06;
  return 0.02;
}
const arMove = (f, dx, dy) => f.sh === 'c' ? { ...f, cx: f.cx + dx, cy: f.cy + dy } : { ...f, x: f.x + dx, y: f.y + dy };

/* ---------- configuration ---------- */
function archCfg(S) {
  const a = (S && S.arch) || {}, fl = (S && S.floor) || {};
  return {
    enabled: a.enabled !== false,
    variant: LAYOUT_VARIANTS[a.variant] ? a.variant : 'balanced',
    code: CODE_PRESETS[a.code] ? a.code : 'lenient',
    sprinklered: !!a.sprinklered,
    repair: a.repair !== false,
    strict: a.strict !== false,
    balconies: JSON.parse(JSON.stringify(Array.isArray(fl.balconies) ? fl.balconies : [])),
    windows: JSON.parse(JSON.stringify(Array.isArray(fl.windows) ? fl.windows : [])),
    entrance: archEntranceSpec((a.entrances || {})[LAYOUT_VARIANTS[a.variant] ? a.variant : 'balanced']),
    matrix: S && S.matrix && S.matrix.zones ? S.matrix : null
  };
}
function archPresetOf(cfg) { return Object.assign({}, CODE_PRESETS.lenient, CODE_PRESETS[(cfg && cfg.code) || 'lenient'] || {}); }
/* the variant buildPlan should pack with, or null for the untouched legacy packing.
   tune loosens a variant that does not suit the floor (bits): 1 = desks before the social areas, 2 = fewer extra corridors,
   4 = room rows share the open strip in front of them instead of getting a corridor of their own, 8 = social areas give way to desks */
function archVariantOf(S, tune) {
  const c = archCfg(S);
  if (!c.enabled || c.variant === 'legacy') return null;
  const V = Object.assign({ name: c.variant }, LAYOUT_VARIANTS[c.variant], { corrMin: archPresetOf(c).corrMin });
  if (tune & 1) V.openOrder = ['Z-18', 'Z-16', 'Z-17'].concat(V.bandSort === 'core' && !(tune & 16) ? ['rooms', 'Z-01'] : ['Z-01', 'rooms'], (V.openOrder || []).filter(k => !['Z-18', 'Z-16', 'Z-17', 'Z-01', 'rooms'].includes(k)));
  if (tune & 4) V.openRows = true;
  if (tune & 8) V.deskBias = 1.35;
  if (tune & 2) { V.cross = null; V.radial = V.facadeLoop = V.ring2 = false; }
  return V;
}
/* How well a packed plan houses the brief, 0…1: desks count most, then rooms; rooms left with a single open side count against it.
   Used to decide whether a layout option should be re-solved with a looser tuning. */
function archFit(p, desksReq, lostRooms, corrMin) {
  const rooms = p.zones.filter(z => z.enclosed && z.zid !== 'SPARE'), desks = p.zones.filter(z => z.zid === 'Z-01').reduce((s, z) => s + (z.placedN || 0), 0), ctx = arCtx(p);
  return 0.6 * (desksReq ? Math.min(1, desks / desksReq) : 1) + 0.4 * rooms.length / Math.max(1, rooms.length + lostRooms) - 0.1 * rooms.filter(z => !archApproach(ctx, z).ok).length
    - 0.2 * p.corridors.filter(k => arGaps(k, ctx.cols).clear < corrMin - 1e-6).length;
}
const arMatrix = cfg => (cfg && cfg.matrix) || (typeof MATRIX_RULES !== 'undefined' ? MATRIX_RULES : { zones: {} });

/* ---------- circulation-first reservation (called by buildPlan before packing) ---------- */
/* greedy rectangle cover of the parts of `rect` inside the floor and outside the obstacles */
function arPieces(rect, pts, obst, minSide) {
  const slopes = slopedEdges(pts).filter(s => edgeCuts(s, rect)), cut = slopes.flatMap(([a, b]) => {   // where a sloping side enters and leaves the rectangle
    const out = [], at = t => { const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (t >= 0 && t <= 1 && p[0] > rect.x - 1e-6 && p[0] < rect.x + rect.w + 1e-6 && p[1] > rect.y - 1e-6 && p[1] < rect.y + rect.h + 1e-6) out.push(p); };
    [rect.x, rect.x + rect.w].forEach(v => at((v - a[0]) / (b[0] - a[0]))); [rect.y, rect.y + rect.h].forEach(v => at((v - a[1]) / (b[1] - a[1]))); return out;
  });
  const xs = uniqSorted([rect.x, rect.x + rect.w, ...pts.concat(cut).map(p => p[0]), ...obst.flatMap(o => [o.x, o.x + o.w])].filter(v => v >= rect.x - 1e-6 && v <= rect.x + rect.w + 1e-6));
  const ys = uniqSorted([rect.y, rect.y + rect.h, ...pts.concat(cut).map(p => p[1]), ...obst.flatMap(o => [o.y, o.y + o.h])].filter(v => v >= rect.y - 1e-6 && v <= rect.y + rect.h + 1e-6));
  const nx = xs.length - 1, ny = ys.length - 1, ok = [];
  for (let i = 0; i < nx; i++) { ok[i] = []; for (let j = 0; j < ny; j++) { const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2; ok[i][j] = pip([cx, cy], pts) && !obst.some(o => arHas(o, cx, cy)) && !slopes.some(s => edgeCuts(s, { x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j] })); } }
  const out = [];
  for (;;) {
    let best = null;
    for (let i0 = 0; i0 < nx; i0++) for (let j0 = 0; j0 < ny; j0++) {
      if (!ok[i0][j0]) continue;
      let jmax = ny;
      for (let i1 = i0; i1 < nx; i1++) {
        let j = j0; while (j < jmax && ok[i1][j]) j++;
        jmax = j; if (jmax === j0) break;
        const w = xs[i1 + 1] - xs[i0], h = ys[jmax] - ys[j0];
        if (Math.min(w, h) < minSide - 1e-6) continue;
        if (!best || w * h > best.a) best = { a: w * h, i0, i1, j0, j1: jmax - 1, x: xs[i0], y: ys[j0], w, h };
      }
    }
    if (!best) break;
    for (let i = best.i0; i <= best.i1; i++) for (let j = best.j0; j <= best.j1; j++) ok[i][j] = false;
    out.push({ x: best.x, y: best.y, w: best.w, h: best.h });
  }
  return out;
}
/* corridors that would run through a sloping outer wall stop at it; one that cannot is left alone */
function archTrimSlopes(corridors, pts, C) {
  const S = slopedEdges(pts); if (!S.length) return;
  corridors.forEach(k => { if (!S.some(s => edgeCuts(s, k, 2e-3))) return; const p = arPieces(k, pts, [], Math.min(C, k.w, k.h))[0]; if (p && Math.max(p.w, p.h) >= 1) Object.assign(k, p); });
}
function arClusters(rects, tol) {
  const n = rects.length, par = rects.map((_, i) => i), f = i => par[i] === i ? i : (par[i] = f(par[i]));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (rectsOverlap(rects[i], rects[j], tol)) par[f(i)] = f(j);
  const g = {}; rects.forEach((r, i) => (g[f(i)] = g[f(i)] || []).push(r));
  return Object.values(g);
}
/* ---------- stairs, lifts and washrooms ----------
   With S.floor.coreMode 'vary' each layout option places them its own way (LAYOUT_VARIANTS[..].cores). Anything else, including a
   project without the field, keeps them exactly where they are drawn. Areas and the order of the list never change; stairs, lifts and
   lobbies keep their size, washrooms and shafts may change proportion to line up with them. */
const AR_CORE_PART = { stair: 'S', lift: 'L', lobby: 'L', core: 'L', wash: 'W', shaft: 'V', elec: 'V' };
/* A plan input with the option's own core arrangement; `alt` picks a looser fallback, null when there is nothing (else) to try */
function archCoreInput(S, name, alt) {
  const f = S.floor; if (f.coreMode !== 'vary' || S.coreSrc) return null;
  const cores = archArrangeCores(S, name, alt || 0); if (!cores) return null;
  return { ...S, floor: { ...f, cores }, coreSrc: S, coreAlt: alt || 0, coreMemo: {} };
}
/* Where the stairs, lifts and washrooms of a plan stand, in words (walls as they read on the drawing) */
function archCoreNote(plan) {
  const cs = (plan.cores || []).filter(c => AR_CORE_PART[c.type]); if (!cs.length) return null;
  const place = g => {
    const u = unionBox(g), mx = u.x + u.w / 2, my = u.y + u.h / 2, out = (x, y) => !pip([x, y], plan.pts);
    const v = out(mx, u.y - 0.15) ? 'top' : out(mx, u.y + u.h + 0.15) ? 'bottom' : '', h = out(u.x - 0.15, my) ? 'left' : out(u.x + u.w + 0.15, my) ? 'right' : '';
    return v && h ? `${v} ${h} corner` : v || h ? `${v || h} wall` : 'inside the floor';
  };
  const gs = arClusters(cs, 0.05).map(g => ({ g, at: place(g) }));
  if (gs.length === 1) return `together, ${gs[0].at}`;
  const n = (g, t, one, many) => { const k = g.filter(c => c.type === t).length; return k ? [k > 1 ? many : one] : []; };
  return gs.map(({ g, at }) => { const w = [...n(g, 'core', 'core', 'cores'), ...n(g, 'lift', 'lifts', 'lifts'), ...n(g, 'stair', 'stair', 'stairs'), ...n(g, 'wash', 'WC', 'WCs')]; return w.length ? `${w.join(' + ')} ${at}` : ''; }).filter(Boolean).join('; ');
}
function archArrangeCores(S, name, alt) {
  const src = S.floor.cores || [], V = LAYOUT_VARIANTS[name]; if (!V || !V.cores || !src.some(c => AR_CORE_PART[c.type])) return null;
  const pts = floorPts(S), b = bbox(pts), edges = arEdges(pts), cfg = archCfg(S), C = Math.max(S.profile.aisle || 0, archPresetOf(cfg).corrMin), F = (S.floor.ent || {}).side || 'S';
  const fixed = src.filter(c => !AR_CORE_PART[c.type]), bal = arBalconies({ pts }, { balconies: cfg.balconies }).list.map(x => arGrow(x.rect, 0.1)), cols = columnPositions(S, pts, []).map(colRect);
  // the parts to place; lifts stay together with the lobby they open on
  const pool = { S: [], L: [], W: [], V: [] }, at = new Map(src.map((c, i) => [c, i]));
  src.forEach(c => { const k = AR_CORE_PART[c.type]; if (k === 'S' || k === 'W' || k === 'V') pool[k].push([c]); });
  arClusters(src.filter(c => AR_CORE_PART[c.type] === 'L'), 0.05).forEach(g => pool.L.push(g));
  const D = Math.max(3, ...pool.S.map(([c]) => Math.max(c.w, c.h)), ...pool.L.map(g => { const u = unionBox(g); return Math.min(u.w, u.h); }));
  /* One part as a block of the strip: { w, d, items: [{ i, u, v, w, h }] }, v = 0 on the side that faces the floor */
  const turn = g => {                                        // lifts: turn the group so its lobby faces the floor
    const u = unionBox(g), lob = g.filter(c => c.type === 'lobby'), len = { S: 0, N: 0, E: 0, W: 0 };
    (lob.length ? lob : g).forEach(c => { if (Math.abs(c.y + c.h - u.y - u.h) < 0.05) len.S += c.w; if (Math.abs(c.y - u.y) < 0.05) len.N += c.w; if (Math.abs(c.x + c.w - u.x - u.w) < 0.05) len.E += c.h; if (Math.abs(c.x - u.x) < 0.05) len.W += c.h; });
    const s = Object.keys(len).reduce((a, k) => len[k] > len[a] + 0.01 ? k : a, 'S'), hz = s === 'N' || s === 'S';
    return { w: hz ? u.w : u.h, d: hz ? u.h : u.w, items: g.map(c => ({ i: at.get(c), u: hz ? c.x - u.x : c.y - u.y, v: s === 'S' ? u.y + u.h - c.y - c.h : s === 'N' ? c.y - u.y : s === 'E' ? u.x + u.w - c.x - c.w : c.x - u.x, w: hz ? c.w : c.h, h: hz ? c.h : c.w })) };
  };
  const stair = ([c]) => { const w = Math.min(c.w, c.h), d = Math.max(c.w, c.h); return { w, d, items: [{ i: at.get(c), u: 0, v: 0, w, h: d }] }; };
  const stack = list => {                                    // same areas, one behind the other, in a block as deep as the strip
    const A = list.reduce((s, c) => s + c.w * c.h, 0), w = Math.max(A / D, Math.min(1.5, Math.sqrt(A))); let v = 0;
    return { w, d: A / w, items: list.map(c => { const h = c.w * c.h / w, o = { i: at.get(c), u: 0, v, w, h }; v += h; return o; }) };
  };
  const recipes = [V.cores, V.cores.map(([p, t, k, dir]) => [p, t > 0.5 ? 0.25 : 0.75, k, dir]), [['back', 0.3, 'SWLVWS']], [['end2', 0.5, 'SWLVWS']], [['mid', 0.35, 'SWLVWS']]];
  if (alt >= recipes.length) return null;
  const wide = b.w >= b.h, horiz = s => s === 'N' || s === 'S', back = wide ? (horiz(F) ? AR_OPP[F] : 'N') : (horiz(F) ? 'E' : AR_OPP[F]);
  const sideOf = { back, front: AR_OPP[back], end1: wide ? 'W' : 'N', end2: wide ? 'E' : 'S' };
  const strip = (keys, share) => {
    const blocks = [];
    [...keys].forEach((k, n) => {
      const mine = share[k].shift() || []; if (!mine.length) return;
      if (k === 'S') mine.forEach(g => blocks.push(stair(g))); else if (k === 'L') mine.forEach(g => blocks.push(turn(g)));
      else { const l = mine.map(g => g[0]); if (k === 'V') l.sort((p, q) => (q.type === 'elec') - (p.type === 'elec')); if (k === 'W') l.forEach(c => blocks.push(stack([c]))); else blocks.push(stack(l)); }
      void n;
    });
    if (!blocks.length) return null;
    let u = 0; const items = [], d = Math.max(...blocks.map(x => x.d));
    blocks.forEach(x => { x.items.forEach(o => items.push({ ...o, u: o.u + u })); u += x.w; });
    return { len: u, d, items };
  };
  const put = (st, side, x, y) => st.items.map(o => {        // strip → floor; `side` is the wall behind it
    const hz = horiz(side), v = side === 'N' || side === 'W' ? st.d - o.v - o.h : o.v;
    return { i: o.i, x: x + (hz ? o.u : v), y: y + (hz ? v : o.u), w: hz ? o.w : o.h, h: hz ? o.h : o.w };
  });
  const GAP = C + 2.4;                                       // a usable strip of floor, or none at all
  const free = (r, done) => arRectInside(r, pts) && !fixed.some(c => arInter(c, arGrow(r, C + 0.05))) && !done.some(q => arInter(q, arGrow(r, 2 * C + 1))) && !bal.some(q => arInter(q, r));
  const colCost = r => cols.filter(c => arInter(c, arGrow(r, C)) && !arInter(c, arGrow(r, -0.01))).length * 0.6;
  const onWall = (st, side, t, done) => {
    const hz = horiz(side), lo = hz ? b.x : b.y, len = hz ? b.w : b.h; let best = null;
    edges.forEach(e => {
      if (!e.ortho || arSideOf([e.nx, e.ny]) !== side || e.L < st.len - 1e-6) return;
      const e0 = hz ? Math.min(e.a[0], e.b[0]) : Math.min(e.a[1], e.b[1]), wall = hz ? e.a[1] : e.a[0], room = e.L - st.len, out = Math.abs(wall - ({ N: b.y, S: b.y + b.h, W: b.x, E: b.x + b.w })[side]);
      const n = Math.ceil(room / 0.3), want = lo + (len - st.len) * t;
      for (let k = 0; k <= n; k++) {
        const u = arR2(e0 + (n ? room * k / n : 0)), g0 = u - e0, g1 = e0 + e.L - u - st.len;
        const r = hz ? { x: u, y: side === 'N' ? wall : wall - st.d, w: st.len, h: st.d } : { x: side === 'W' ? wall : wall - st.d, y: u, w: st.d, h: st.len };
        const cost = Math.abs(u - want) + out * 0.5 + (g0 > 0.05 && g0 < GAP ? 6 : 0) + (g1 > 0.05 && g1 < GAP ? 6 : 0) + colCost(r);
        if (best && cost >= best.cost) continue;
        const o = { N: [0, 1], S: [0, -1], W: [1, 0], E: [-1, 0] }[side], front = { x: r.x + (o[0] > 0 ? st.d : o[0] < 0 ? -GAP : 0), y: r.y + (o[1] > 0 ? st.d : o[1] < 0 ? -GAP : 0), w: hz ? st.len : GAP, h: hz ? GAP : st.len };
        if (free(r, done) && arRectInside(front, pts) && !fixed.some(c => arInter(c, front))) best = { cost, r, side };
      }
    });
    return best;
  };
  const inside = (st, t, across, done) => {
    const hz = across ? !wide : wide, w = hz ? st.len : st.d, h = hz ? st.d : st.len, cx = wide ? b.x + b.w * t : b.x + b.w / 2, cy = wide ? b.y + b.h / 2 : b.y + b.h * t; let best = null;
    for (let x = b.x + GAP; x + w <= b.x + b.w - GAP + 1e-6; x += 0.5) for (let y = b.y + GAP; y + h <= b.y + b.h - GAP + 1e-6; y += 0.5) {
      const r = { x: arR2(x), y: arR2(y), w, h }, cost = Math.hypot(x + w / 2 - cx, y + h / 2 - cy) + colCost(r); if (best && cost >= best.cost) continue;
      if (free(r, done) && arRectInside(arGrow(r, GAP), pts) && !bal.some(q => arInter(q, arGrow(r, 0.5)))) best = { cost, r, side: hz ? (back === 'S' ? 'S' : 'N') : t > 0.5 ? 'E' : 'W' };
    }
    return best;
  };
  for (let a = alt; a < recipes.length; a++) {
    // share the parts out over the letters of the recipe; a letter that is not used anywhere joins the first cluster
    let rec = recipes[a].map(r => r.slice()); 'LWVS'.split('').forEach(k => { if (pool[k].length && !rec.some(r => r[2].includes(k))) rec[0][2] += k; });
    const share = {}; Object.keys(pool).forEach(k => { const n = rec.reduce((s, r) => s + r[2].split(k).length - 1, 0); share[k] = Array.from({ length: n }, (_, j) => pool[k].filter((_, q) => q % n === j)); });
    const done = [], out = src.map(c => ({ ...c })); let ok = true;
    for (const [place, t, keys, dir] of rec) {
      const st = strip(keys, share); if (!st) continue;
      let hit = null;
      if (place === 'mid') hit = inside(st, t, dir === 'across', done) || inside(st, t, dir !== 'across', done);
      const s0 = sideOf[place] || back;
      for (const s of hit ? [] : [s0, AR_OPP[s0]].concat(['N', 'E', 'S', 'W'].filter(x => x !== s0 && x !== AR_OPP[s0]))) { hit = onWall(st, s, t, done); if (hit) break; }
      if (!hit) { ok = false; break; }
      done.push(hit.r); put(st, hit.side, hit.r.x, hit.r.y).forEach(o => Object.assign(out[o.i], { x: arR3(o.x), y: arR3(o.y), w: arR3(o.w), h: arR3(o.h) }));
    }
    if (ok && done.length) return out;
  }
  return null;
}

const AR_ACCESS_CORES = new Set(['stair', 'lobby', 'wash', 'fire', 'core']);
/* Reserve the main circulation before rooms and desks are packed:
   a corridor ring around each core cluster (lobby / stair / WC access) and a spine from the entrance. */
function archReserveCirculation(S, pts, cores, ent, C, V, cols, E) {
  const out = { rects: [], spine: [], ring: [], entryAt: null, entrance: E || null, foyer: arFoyer(E) };
  const colR = (cols || []).map(colRect);
  if (!V) return out;
  const obst = cores.concat(out.foyer ? [out.foyer] : []);
  const put = (rects, role, min) => rects.forEach(s => arPieces(s, pts, obst.concat(out.rects), Math.min(C, min || C)).forEach(p => { if (Math.min(p.w, p.h) >= C - 1e-6 && Math.max(p.w, p.h) >= Math.max(1.0, C)) out.rects.push(Object.assign(p, { role })); }));
  // slide a strip sideways (up to 1.5 m) to the first position that runs clear of columns
  const clearOf = mk => { for (let k = 0; k <= 30; k++) { const o = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1, r = mk(o); if (!colR.some(c => arInter(c, arGrow(r, 0.03)))) return r; } return mk(0); };
  if (V.ring && V.ring !== 'none' && cores.length) {
    arClusters(cores, 0.05).forEach(cl => {
      const bb = unionBox(cl), on = { N: true, S: true, W: true, E: true };
      if (V.ring === 'access') {
        const typ = c => AR_ACCESS_CORES.has(c.type) || !EXCL[c.type];
        on.N = cl.some(c => typ(c) && Math.abs(c.y - bb.y) < 0.05); on.S = cl.some(c => typ(c) && Math.abs(c.y + c.h - bb.y - bb.h) < 0.05);
        on.W = cl.some(c => typ(c) && Math.abs(c.x - bb.x) < 0.05); on.E = cl.some(c => typ(c) && Math.abs(c.x + c.w - bb.x - bb.w) < 0.05);
      }
      const x0 = bb.x - (on.W ? C : 0), x1 = bb.x + bb.w + (on.E ? C : 0);
      const strips = [];
      if (on.N) strips.push({ x: x0, y: bb.y - C, w: x1 - x0, h: C });
      if (on.S) strips.push({ x: x0, y: bb.y + bb.h, w: x1 - x0, h: C });
      if (on.W) strips.push({ x: bb.x - C, y: bb.y, w: C, h: bb.h });
      if (on.E) strips.push({ x: bb.x + bb.w, y: bb.y, w: C, h: bb.h });
      strips.forEach(s => arPieces(s, pts, obst.concat(out.rects), C).forEach(p => { if (Math.max(p.w, p.h) >= 1.0) { p.role = 'ring'; out.rects.push(p); out.ring.push(p); } }));
      // room templates: a loop one room block out from the main core (planning/rooms.js)
      if (V.roomLoop && !out.loop && !arClusters(cores, 0.05).some(o => { const u = unionBox(o); return u.w * u.h > bb.w * bb.h + 0.01; })) {
        const lp = roomLoop(bb, arGrow(bb, C), pts, C, V.roomLoop);
        if (lp.any) {
          out.loop = lp.inner; lp.strips.forEach(s => arPieces(s, pts, obst.concat(out.rects), C).forEach(p => { if (Math.max(p.w, p.h) >= 1.0) { p.role = 'ring'; out.rects.push(p); out.ring.push(p); } }));
          lp.links.forEach(s => { const vert = s.w === C && s.h !== C; let t = s; for (let k = 0; k <= 30; k++) { const d = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2, q = vert ? { ...s, x: s.x + d } : { ...s, y: s.y + d }; if (!colR.some(c => arInter(c, q))) { t = q; break; } } put([t], 'link'); });
        }
      }
      // racetrack: a second loop one room-depth out, so a ring of rooms sits between two corridors
      if (V.ring2) {
        const off = C + (V.ring2 === 'room' ? (S.profile.roomDepth || 4.8) : +V.ring2), ob = arGrow(bb, off);
        [{ x: ob.x - C, y: ob.y - C, w: ob.w + 2 * C, h: C }, { x: ob.x - C, y: ob.y + ob.h, w: ob.w + 2 * C, h: C }, { x: ob.x - C, y: ob.y, w: C, h: ob.h }, { x: ob.x + ob.w, y: ob.y, w: C, h: ob.h }]
          .forEach(s => arPieces(s, pts, obst.concat(out.rects), C).forEach(p => { if (Math.max(p.w, p.h) >= 1.0) { p.role = 'ring'; out.rects.push(p); out.ring.push(p); } }));
        // radial links from the inner ring to the outer loop, one per side, so the two corridors are joined
        [{ x: bb.x + bb.w / 2 - C / 2, y: ob.y, w: C, h: bb.y - C - ob.y }, { x: bb.x + bb.w / 2 - C / 2, y: bb.y + bb.h + C, w: C, h: ob.y + ob.h - bb.y - bb.h - C },
         { x: ob.x, y: bb.y + bb.h / 2 - C / 2, w: bb.x - C - ob.x, h: C }, { x: bb.x + bb.w + C, y: bb.y + bb.h / 2 - C / 2, w: ob.x + ob.w - bb.x - bb.w - C, h: C }]
          .filter(s => s.w > 0.3 && s.h > 0.3)
          .map((s, i) => {                                    // step sideways off a column, by up to 3 m
            for (let k = 0; k <= 30; k++) { const d = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.2, t = i < 2 ? { ...s, x: s.x + d } : { ...s, y: s.y + d }; if (!colR.some(q => arInter(q, t))) return t; }
            return s;
          })
          .forEach(s => arPieces(s, pts, obst.concat(out.rects), Math.min(C, 0.9)).forEach(p => { if (Math.min(p.w, p.h) >= C - 1e-6) { p.role = 'link'; out.rects.push(p); out.ring.push(p); } }));
      }
    });
  }
  if (V.spine && ent) {
    const side = (E && E.side) || (S.floor.ent && S.floor.ent.side) || 'S', b = bbox(pts), half = C / 2, pinned = !!(E && (E.fixed || out.foyer));
    const vert = side === 'N' || side === 'S', dir = { N: 1, S: -1, W: 1, E: -1 }[side];
    const f0 = vert ? ent[1] : ent[0], maxT = (vert ? b.h : b.w) + 0.2, all = obst.concat(out.rects);
    const cand = (vert ? pts.map(p => p[1]) : pts.map(p => p[0])).concat(all.flatMap(r => vert ? [r.y, r.y + r.h] : [r.x, r.x + r.w]));
    const snap = v => { let best = v, bd = 0.13; cand.forEach(c => { if (Math.abs(c - v) < bd) { bd = Math.abs(c - v); best = c; } }); return best; };
    const spineAt = lc => {
      const at = (t, o) => vert ? [lc + o, f0 + dir * t] : [f0 + dir * t, lc + o];
      const free = t => [-half + 0.05, 0, half - 0.05].every(o => { const p = at(t, o); return pip(p, pts) && !all.some(r => arHas(r, p[0], p[1])); });
      let t0 = null, t1 = null;
      for (let t = 0.05; t <= maxT; t += 0.1) { const fr = free(t); if (t0 === null) { if (fr) t0 = t; } else if (!fr) { t1 = t; break; } }
      if (t0 === null) return null;
      if (t1 === null) t1 = maxT;
      // snap both ends to the real facade / obstacle faces
      const a = snap(f0 + dir * (t0 - 0.05)), z = snap(f0 + dir * (t1 - 0.05)), lo = Math.min(a, z), hi = Math.max(a, z);
      if (hi - lo < 1.5) return null;
      const q = vert ? { x: lc - half, y: lo, w: C, h: hi - lo } : { x: lo, y: lc - half, w: hi - lo, h: C }; archTrimSlopes([q], pts, C); return q;
    };
    // keep the spine (and so the entrance) off structural columns: slide it sideways up to 3 m if needed
    const lc0 = vert ? clamp(ent[0], b.x + half, b.x + b.w - half) : clamp(ent[1], b.y + half, b.y + b.h - half);
    let r = null, first = null;
    for (let k = 0; k <= (pinned ? 4 : 60) && !r; k++) {
      const o = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1, lc = lc0 + o;
      if (lc < (vert ? b.x : b.y) + half || lc > (vert ? b.x + b.w : b.y + b.h) - half) continue;
      const cand2 = spineAt(lc); if (!cand2) continue; if (!first) first = cand2;
      if (!colR.some(c => arInter(c, arGrow(cand2, 0.05)))) r = cand2;
    }
    r = r || first;
    if (r) {
      r.role = 'spine'; out.rects.push(r); out.spine.push(r);
      const m = vert ? r.x + r.w / 2 : r.y + r.h / 2;
      out.inner = vert ? [m, side === 'N' ? r.y : r.y + r.h] : [side === 'W' ? r.x : r.x + r.w, m];
      out.entryAt = pinned ? E.at : out.inner;
      if (V.through) {                                       // carry the main street on beyond the core to the far facade
        const strip = vert ? { x: r.x, y: b.y, w: C, h: b.h } : { x: b.x, y: r.y, w: b.w, h: C }, n0 = out.rects.length;
        put([strip], 'spine'); out.rects.slice(n0).forEach(q => out.spine.push(q));
      }
    }
    if (V.facadeLoop && Math.min(b.w, b.h) >= 2 * ((S.profile.roomDepth || 4.8) + C) + 5) {   // loop corridor one room depth inside the facade
      const RD = S.profile.roomDepth || 4.8;
      arEdges(pts).forEach(e => {
        if (!e.ortho || e.L < RD) return;
        const on = (v, d) => pip([v[0] + e.ux * d * 0.1 - e.nx * 0.1, v[1] + e.uy * d * 0.1 - e.ny * 0.1], pts), s0 = on(e.a, -1) ? -(RD + C) : RD, s1 = e.L + (on(e.b, 1) ? RD + C : -RD);
        if (s1 - s0 < 2) return;
        put([clearOf(o => bbox([[s0, RD + o], [s1, RD + o + C]].map(([u, d]) => [e.a[0] + e.ux * u - e.nx * d, e.a[1] + e.uy * u - e.ny * d])))], 'loop');
      });
    }
  }
  const fb = bbox(pts), wide = fb.w >= fb.h, across = f => clearOf(o => wide ? { x: fb.x + fb.w * f - C / 2 + o, y: fb.y, w: C, h: fb.h } : { x: fb.x, y: fb.y + fb.h * f - C / 2 + o, w: fb.w, h: C });
  if (V.radial && out.ring.length) {                         // links from the core ring out to every facade
    const cb = unionBox(cores), mx = cb.x + cb.w / 2, my = cb.y + cb.h / 2;
    [o => ({ x: mx - C / 2 + o, y: fb.y, w: C, h: fb.h }), o => ({ x: fb.x, y: my - C / 2 + o, w: fb.w, h: C })].forEach(mk => put([clearOf(mk)], 'radial'));
  } else if (V.radial) put([across(0.5)], 'cross');
  (V.cross || []).forEach(f => put([across(f)], 'cross'));
  return out;
}

/* ---------- point classification (what lies at x, y) ---------- */
function arCtx(plan) {
  return { pts: plan.pts, cores: plan.cores || [], cols: (plan.cols || []).map(colRect), zones: plan.zones || [], corridors: plan.corridors || [], foyers: arFoyers(plan) };
}
function arClassify(ctx, x, y) {
  if (!pip([x, y], ctx.pts)) return { cat: 'out', pri: -1 };
  for (let i = 0; i < ctx.cores.length; i++) if (arHas(ctx.cores[i], x, y)) return { cat: 'core', pri: -1, ref: i };
  for (const c of ctx.cols) if (arHas(c, x, y)) return { cat: 'col', pri: -1 };
  for (const f of ctx.foyers || []) if (arHas(f, x, y)) return { cat: 'foyer', pri: -1 };
  for (let i = 0; i < ctx.corridors.length; i++) if (arHas(ctx.corridors[i], x, y)) return { cat: 'corr', pri: 4, ref: i };
  let spare = null;
  for (const z of ctx.zones) {
    if (!arHas(z.rect, x, y)) continue;
    if (z.zid === 'SPARE') { spare = spare || z; continue; }
    if (z.enclosed) return { cat: 'room', pri: 0.5, ref: z.uid };
    return z.zid === 'Z-01' ? { cat: 'desk', pri: 1.5, ref: z.uid } : { cat: 'open', pri: 2.5, ref: z.uid };
  }
  if (spare) return { cat: 'spare', pri: 1.2, ref: spare.uid };
  return { cat: 'free', pri: 1.0 };
}

/* ---------- exterior envelope ---------- */
function arEdges(pts) {
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1e-9, ux = dx / L, uy = dy / L;
    let nx = uy, ny = -ux; const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if (pip([mx + nx * 0.05, my + ny * 0.05], pts)) { nx = -nx; ny = -ny; }
    return { i, a: p, b: q, L, ux, uy, nx, ny, ortho: Math.abs(dx) < 0.05 || Math.abs(dy) < 0.05 };
  });
}
/* Balconies / terraces attach to an exterior edge: { edge, from, len, depth, kind, rail, railH, door:{ w, type } }.
   A rectangle form { x, y, w, h } is accepted too and snapped to the exterior edge it sits against;
   one that does not sit against an exterior edge (inside the floor or a core) is rejected, never drawn. */
function arBalconies(plan, cfg) {
  const edges = arEdges(plan.pts), list = [], bad = [];
  (cfg.balconies || []).forEach((sp0, k) => {
    const id = sp0.id || `B${k + 1}`, sp = { ...sp0 };
    if (sp.edge == null && isFinite(sp.x) && isFinite(sp.w)) {          // rectangle form → find the edge it hangs from
      const r = { x: +sp.x, y: +sp.y, w: +sp.w, h: +sp.h }; let hit = null;
      edges.forEach(e => {
        if (hit || !e.ortho) return;
        const hz = Math.abs(e.a[1] - e.b[1]) < 0.05, c = hz ? e.a[1] : e.a[0];
        const near = hz ? (e.ny < 0 ? Math.abs(r.y + r.h - c) : Math.abs(r.y - c)) : (e.nx < 0 ? Math.abs(r.x + r.w - c) : Math.abs(r.x - c));
        if (near > 0.05) return;
        const u0 = hz ? Math.max(r.x, Math.min(e.a[0], e.b[0])) : Math.max(r.y, Math.min(e.a[1], e.b[1]));
        const u1 = hz ? Math.min(r.x + r.w, Math.max(e.a[0], e.b[0])) : Math.min(r.y + r.h, Math.max(e.a[1], e.b[1]));
        if (u1 - u0 < 0.3) return;
        const start = hz ? (e.ux > 0 ? u0 - e.a[0] : e.a[0] - u1) : (e.uy > 0 ? u0 - e.a[1] : e.a[1] - u1);
        hit = { edge: e.i, from: start, len: u1 - u0, depth: hz ? r.h : r.w };
      });
      if (!hit) { bad.push({ id, code: 'balcony_floating', msg: `Balcony ${id} is not attached to an exterior wall (it would sit inside the floor or a core), so it was not placed.` }); return; }
      Object.assign(sp, hit);
    }
    const e = edges[Math.round(+sp.edge)];
    if (!e) { bad.push({ id, code: 'balcony_edge', msg: `Balcony ${id} refers to wall edge ${sp.edge}, which the floor outline does not have.` }); return; }
    if (!e.ortho) { bad.push({ id, code: 'balcony_edge', msg: `Balcony ${id} is on an angled wall; balconies attach to straight orthogonal walls only.` }); return; }
    const from = clamp(+sp.from || 0, 0, e.L), len = clamp(+sp.len || (e.L - from), 0, e.L - from), depth = Math.max(0.3, +sp.depth || 1.5);
    if (len < 0.9) { bad.push({ id, code: 'balcony_edge', msg: `Balcony ${id} is shorter than 0.9 m along its wall.` }); return; }
    const A = [e.a[0] + e.ux * from, e.a[1] + e.uy * from], B = [e.a[0] + e.ux * (from + len), e.a[1] + e.uy * (from + len)];
    const A2 = [A[0] + e.nx * depth, A[1] + e.ny * depth], B2 = [B[0] + e.nx * depth, B[1] + e.ny * depth];
    const rect = bbox([A, B, A2, B2]);
    list.push({ id, edge: e.i, from, len, depth, kind: sp.kind === 'terrace' ? 'terrace' : 'balcony', rail: sp.rail === 'parapet' ? 'parapet' : 'railing',
      railH: +sp.railH || 1.0, a: A, b: B, n: [e.nx, e.ny], rect, railPts: [A, A2, B2, B], area: len * depth, door: sp.door || {},
      ...arBalconyEdge(A, A2, B2, B, e, sp) });
  });
  return { list, bad };
}
/* Railing / parapet as a solid of real thickness set inside the slab edge, and the sill the balcony door sits on */
function arBalconyEdge(A, A2, B2, B, e, sp) {
  const t = sp.rail === 'parapet' ? 0.15 : 0.05, ix = p => [p[0] - e.nx * t, p[1] - e.ny * t];
  const a1 = [A[0] + e.ux * t, A[1] + e.uy * t], b1 = [B[0] - e.ux * t, B[1] - e.uy * t], a2 = ix([A2[0] + e.ux * t, A2[1] + e.uy * t]), b2 = ix([B2[0] - e.ux * t, B2[1] - e.uy * t]);
  return { railT: t, railBand: [A, A2, B2, B, b1, b2, a2, a1], sill: { height_mm: 15, a: A, b: B } };
}
/* Glazing: explicit S.floor.windows [{ edge, from, len, sill, head }] or, when none are given, assumed
   ribbon glazing on every facade stretch that is not a core wall or a door. A curve is a run of short sides: its windows run on from one to the next. */
/* The mouth of a recessed portal is an opening in the facade although its door stands further in */
const arMouth = plan => { const E = plan.arch && plan.arch.entrance; if (!E || E.foyer !== 'recess') return []; const r = arFoyer(E), hz = E.n[1] !== 0; return [hz ? { x1: r.x, y1: E.at[1], x2: r.x + r.w, y2: E.at[1] } : { x1: E.at[0], y1: r.y, x2: E.at[0], y2: r.y + r.h }]; };
function arGlazing(plan, cfg, doors) {
  doors = (doors || []).concat(arMouth(plan), arFoyers(plan).map(r => { const E = plan.arch.entrance, hz = E.n[1] !== 0; return hz ? { x1: r.x, y1: E.at[1], x2: r.x + r.w, y2: E.at[1] } : { x1: E.at[0], y1: r.y, x2: E.at[0], y2: r.y + r.h }; }));
  if (plan.floorKind === 'terrace') return [];                // a parapet, not a facade
  const edges = arEdges(plan.pts), out = [];
  const seg = (e, s, t, extra) => ({ x1: e.a[0] + e.ux * s, y1: e.a[1] + e.uy * s, x2: e.a[0] + e.ux * t, y2: e.a[1] + e.uy * t, edge: e.i, ...extra });
  if (cfg.windows && cfg.windows.length) {
    cfg.windows.forEach(w => { const e = edges[Math.round(+w.edge)]; if (!e) return; const s = clamp(+w.from || 0, 0, e.L), t = clamp(s + (+w.len || 0), s, e.L); if (t - s > 0.1) out.push(seg(e, s, t, { sill: +w.sill || 0.9, head: +w.head || 2.1, assumed: false })); });
    return out;
  }
  const N = edges.length, soft = (e, f) => !(e.ortho && f.ortho) && e.ux * f.ux + e.uy * f.uy > 0.88;   // the outline carries on in a curve here (under 28 degrees)
  edges.forEach((e, i) => {
    const on0 = soft(edges[(i + N - 1) % N], e), on1 = soft(e, edges[(i + 1) % N]), arc = on0 || on1;
    if (e.L < (arc ? 0.4 : 1.6)) return;
    let iv = [[on0 ? 0 : 0.3, e.L - (on1 ? 0 : 0.3)]];
    const cut = (s, t) => { iv = iv.flatMap(([a, b]) => t <= a || s >= b ? [[a, b]] : [[a, Math.max(a, s)], [Math.min(b, t), b]].filter(([p, q]) => q - p > 1e-6)); };
    const proj = (x, y) => (x - e.a[0]) * e.ux + (y - e.a[1]) * e.uy;
    const offLine = (x, y) => Math.abs((x - e.a[0]) * e.nx + (y - e.a[1]) * e.ny);
    (plan.cores || []).forEach(c => {
      const corners = [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]], on = corners.filter(p => offLine(p[0], p[1]) < 0.06);
      if (on.length >= 2) { const ps = on.map(p => proj(p[0], p[1])); cut(Math.min(...ps) - 0.05, Math.max(...ps) + 0.05); }
    });
    (doors || []).forEach(d => { if (offLine(d.x1, d.y1) < 0.06 && offLine(d.x2, d.y2) < 0.06) { const s = proj(d.x1, d.y1), t = proj(d.x2, d.y2); cut(Math.min(s, t) - 0.1, Math.max(s, t) + 0.1); } });
    iv.filter(([a, b]) => b - a >= (arc ? 0.3 : 0.9)).forEach(([a, b]) => out.push(seg(e, a, b, { sill: 0.9, head: 2.4, assumed: true })));
  });
  return out;
}

/* ---------- doors ---------- */
/* A door is attached to a straight wall: axis 'h' (wall along x at y = c) or 'v' (wall along y at x = c);
   the opening runs from a to a + w along the wall. n (+1/-1) is the side the leaf swings into.
   clear = the leaf's swing envelope, approach = the landing on the other side; both are no-furniture zones. */
function arDoorGeom(d) {
  const { axis, c, a, w } = d, s = d.n >= 0 ? 1 : -1;
  d.n = s;
  if (axis === 'h') { d.x1 = a; d.y1 = c; d.x2 = a + w; d.y2 = c; d.nx = 0; d.ny = s; }
  else { d.x1 = c; d.y1 = a; d.x2 = c; d.y2 = a + w; d.nx = s; d.ny = 0; }
  const R = (u0, du, v0, dv) => axis === 'h' ? { x: u0, y: Math.min(v0, v0 + dv), w: du, h: Math.abs(dv) } : { x: Math.min(v0, v0 + dv), y: u0, w: Math.abs(dv), h: du };
  d.hinge = null;
  // swing envelope: a leaf opened past 90° also sweeps along the wall beyond its hinge
  const th = (d.ang || 90) * Math.PI / 180, leaf = d.leaves === 2 ? w / 2 : w, dp = d.ang && d.ang < 90 ? leaf * Math.sin(th) : leaf, ex = d.ang > 90 ? -leaf * Math.cos(th) : 0;
  if (d.swing === 'slide' || d.swing === 'open') d.clear = [R(a, w, c, s * 0.6)];
  else if (d.leaves === 2) d.clear = [R(a - ex, w + 2 * ex, c, s * dp)];
  else { d.clear = [R(d.hingeEnd ? a : a - ex, w + ex, c, s * dp)]; const hu = d.hingeEnd ? a + w : a; d.hinge = axis === 'h' ? [hu, c] : [c, hu]; }
  d.approach = R(a - 0.15, w + 0.3, c, -s * (d.appr || 1.0));
  return d;
}
function arSides(r) {
  return [
    { side: 'N', axis: 'h', c: r.y, a0: r.x, len: r.w, out: -1 }, { side: 'S', axis: 'h', c: r.y + r.h, a0: r.x, len: r.w, out: 1 },
    { side: 'W', axis: 'v', c: r.x, a0: r.y, len: r.h, out: -1 }, { side: 'E', axis: 'v', c: r.x + r.w, a0: r.y, len: r.h, out: 1 }];
}
const arPt = (sd, u, v) => sd.axis === 'h' ? [u, sd.c + v] : [sd.c + v, u];
function arFurnNear(plan, rect, pad) {
  const g = arGrow(rect, pad), out = [];
  (plan.zones || []).forEach(z => { if (rectsOverlap(z.rect, g)) (z.furn || []).forEach(f => out.push(f)); });
  return out;
}
/* Best door position on the walls of `rect`. opt: { w, leaves, swing, inward, self, target, allowRoom, reach, avoid, minFrom, appr } */
function arFindDoor(plan, ctx, rect, opt) {
  const step = 0.1, jamb = 0.12, kw = Math.round(opt.w / step), kj = Math.ceil(jamb / step);
  const near = arGrow(rect, 3.2), hit = r => rectsOverlap(r, near);   // only what lies around the room matters
  ctx = { ...ctx, cores: ctx.cores.filter(hit), cols: ctx.cols.filter(hit), zones: ctx.zones.filter(z => hit(z.rect)), corridors: ctx.corridors.filter(hit) };
  const furn = arFurnNear(plan, rect, 1.6).map(arBox), cols = ctx.cols, avoid = (opt.avoid || []).filter(hit);
  let best = null;
  arSides(rect).forEach(sd => {
    const n = Math.floor(sd.len / step + 1e-6);
    if (n < kw + 2 * kj) return;
    const cls = [], inOK = [];
    for (let k = 0; k < n; k++) {
      const u = sd.a0 + (k + 0.5) * step, p = arPt(sd, u, sd.out * 0.15), q = arPt(sd, u, -sd.out * 0.15);
      cls.push(arClassify(ctx, p[0], p[1]));
      inOK.push(!cols.some(c => arHas(c, q[0], q[1])) && !ctx.cores.some(c => c !== rect && arHas(c, q[0], q[1])));
    }
    for (let k0 = kj; k0 + kw <= n - kj; k0++) {
      let pri = Infinity, room = null, ok = true, mixed = false;
      for (let k = k0; k < k0 + kw; k++) {
        const c = cls[k];
        if (!inOK[k]) { ok = false; break; }
        if (c.cat === 'room') {
          if (!opt.allowRoom || c.ref === opt.self) { ok = false; break; }
          if (room === null) room = c.ref; else if (room !== c.ref) { ok = false; break; }
        } else if (c.pri <= 0) { ok = false; break; } else mixed = true;
        pri = Math.min(pri, c.cat === 'room' ? 0.5 : c.pri);
      }
      if (!ok || (room !== null && mixed)) continue;
      const a = sd.a0 + k0 * step, mid = arPt(sd, a + opt.w / 2, sd.out * 0.3);
      if (opt.reach && !opt.reach(mid[0], mid[1])) continue;
      if (opt.minFrom && arDist(arPt(sd, a + opt.w / 2, 0), opt.minFrom[0]) < opt.minFrom[1]) continue;
      const g0 = a - sd.a0, g1 = sd.a0 + sd.len - (a + opt.w);
      const d = arDoorGeom({ axis: sd.axis, c: sd.c, a, w: opt.w, leaves: opt.leaves || 1, swing: opt.swing || 'in', n: opt.inward ? -sd.out : sd.out, hingeEnd: g1 < g0 ? 1 : 0, appr: opt.appr });
      if (d.clear.some(k => cols.some(c => arInter(c, k)) || ctx.cores.some(c => c !== rect && arInter(c, arGrow(k, -0.02))))) continue;   // never swing into structure
      const zonesK = [...d.clear, d.approach];
      let conflict = 0;
      furn.forEach(b => { zonesK.forEach(k => { const I = arInter(b, k); if (I) conflict += I.w * I.h; }); });
      cols.forEach(c => zonesK.forEach(k => { const I = arInter(c, k); if (I) conflict += 4 * I.w * I.h; }));
      avoid.forEach(r => zonesK.forEach(k => { const I = arInter(r, k); if (I) conflict += 10 * I.w * I.h; }));
      const score = pri * 100 - conflict * 40 - (opt.target ? arDist(mid, opt.target) * 0.05 : 0);
      if (!best || score > best.score + 1e-9) best = { score, d, to: room !== null ? 'room' : cls[k0].cat, toRef: room };
    }
  });
  return best;
}
function arZoneDoorSpec(z, P, MX) {
  const zp = (typeof ZONE_PLANNING !== 'undefined' && ZONE_PLANNING[z.zid]) || {};
  let w = zp.door || 0.9, leaves = zp.leaves || 1;
  if (!zp.leaves && (z.placedN || z.seats || 0) >= 12 && ['Z-06', 'Z-07', 'Z-12'].includes(z.zid)) { w = Math.max(w, 1.5); leaves = 2; }
  w = Math.max(w, P.doorMin);
  let swing = (P.outswingAssembly && (z.placedN || 0) >= P.twoDoorSeats) || (z.tpl === 'phone' && z.zid === 'Z-02') ? 'out' : 'in';   // a phone booth is too small for a door to open into it
  // optional door columns of an imported requirements matrix
  const o = MX && MX.zones && MX.zones[z.zid] && MX.zones[z.zid].door, T = o && DOOR_TYPES[o.type], ov = {};
  if (o) {
    if (T) { leaves = T.leaves; if (T.leaves === 2) w = Math.max(w, 1.2); else if (w > 1.3) w = 1.0; if (T.slide) swing = 'slide'; else if (T.open) swing = 'open'; else if (T.fire) swing = 'out'; if (T.pocket) ov.pocket = true; if (T.fire) ov.fire = true; }
    if (o.width_mm) w = clamp(o.width_mm / 1000, P.doorMin, leaves === 2 ? 3 : 1.3);
    if (o.swing && (swing === 'in' || swing === 'out')) swing = o.swing === 'outward' ? 'out' : 'in';
    if (o.hinge && leaves === 1) ov.hinge = o.hinge;
  }
  return { w, leaves, swing, ov: Object.keys(ov).length ? ov : null };
}
function arAllClears(doors, skip) { return doors.filter(d => d !== skip).flatMap(d => [...(d.clear || []), d.approach, ...(d.extra || [])].filter(Boolean)); }
function arPlaceZoneDoors(plan, ctx, z, P, doors, opt) {
  const spec = arZoneDoorSpec(z, P, arMatrix(plan.arch && plan.arch.cfg)), target = plan.ent, made = [];
  const tryW = [spec.w].concat(spec.w > P.doorMin ? [P.doorMin] : []);
  const want = (z.placedN || 0) >= P.twoDoorSeats ? 2 : 1;
  for (let k = 0; k < want; k++) {
    let hit = null;
    for (const w of tryW) {
      const leaves = w >= 1.4 && spec.leaves === 2 ? 2 : 1;
      hit = arFindDoor(plan, ctx, z.rect, { w, leaves, swing: spec.swing, inward: spec.swing !== 'out', self: z.uid, target, allowRoom: !!(opt && opt.allowRoom),
        reach: opt && opt.reach, avoid: arAllClears(doors.concat(made)), minFrom: made.length ? [[(made[0].x1 + made[0].x2) / 2, (made[0].y1 + made[0].y2) / 2], Math.hypot(z.rect.w, z.rect.h) / 3] : null });
      if (hit) break;
    }
    if (!hit) break;
    const d = hit.d;
    Object.assign(d, { id: `${z.uid}-d${made.length + 1 + doors.filter(x => x.zu === z.uid).length}`, kind: d.leaves === 2 ? 'double' : 'interior', zu: z.uid, to: hit.to, toRef: hit.toRef, threshold: 0, note: opt && opt.note });
    if (spec.swing === 'out') d.swing = 'out';
    if (spec.ov) { const { hinge, ...rest } = spec.ov; Object.assign(d, rest); if (hinge && d.hinge) { const sd = arSides(z.rect).find(s => s.axis === d.axis && Math.abs(s.c - d.c) < 0.03); d.hingeEnd = (hinge === 'left') === arHingeFlip(sd ? sd.side : 'S') ? 1 : 0; arDoorGeom(d); } }
    made.push(d);
  }
  return made;
}
const AR_CORE_DOOR = { stair: 'exit', fire: 'exit', wash: 'interior', lobby: 'opening' };
function arCoreDoors(plan, ctx, P, doors) {
  const out = [];
  (plan.cores || []).forEach((c, i) => {
    const kind = AR_CORE_DOOR[c.type]; if (!kind) return;
    const lobby = kind === 'opening', w = lobby ? Math.min(2.4, Math.max(c.w, c.h) - 0.3) : kind === 'exit' ? Math.max(P.exitDoorMin, 1.0) : Math.max(P.doorMin, 0.9);
    if (w < 0.6) return;
    const opt = { w, leaves: 1, swing: lobby ? 'open' : 'in', inward: true, self: null, target: plan.ent, avoid: arAllClears(doors.concat(out)), appr: kind === 'exit' ? 1.2 : 1.0 };
    let hit = arFindDoor(plan, ctx, c, opt);
    if (!hit) hit = arFindDoor(plan, ctx, c, { ...opt, allowRoom: true });
    if (!hit) { out.push({ id: `core${i}`, kind: kind === 'exit' ? 'exit' : kind, core: i, missing: true }); return; }
    Object.assign(hit.d, { id: `core${i}`, kind: kind === 'exit' ? 'exit' : kind, core: i, coreType: c.type, to: hit.to, toRef: hit.toRef, threshold: kind === 'exit' ? 0 : 0 });
    out.push(hit.d);
  });
  return out;
}
/* Doors of the resolved entrance: the entrance itself, plus the inner door line of a vestibule */
function arEntryDoors(plan, P) {
  if (plan.floorKind === 'terrace') return [];               // people come up the stairs and lifts
  const E = plan.arch && plan.arch.entrance; if (!E) { const d = arEntryDoor(plan, P); return d ? [d] : []; }
  const hz = E.n[1] !== 0, on = hz ? E.n[1] : E.n[0], obst = (plan.cols || []).map(colRect).concat(plan.cores || []), edges = arEdges(plan.pts);
  const mk = (u, depth, o) => {
    const inside = E.swing === 'in', edge = arSideOf(E.n), d = arDoorGeom({ axis: hz ? 'h' : 'v', c: (hz ? E.at[1] : E.at[0]) - on * depth, a: u - E.width / 2, w: E.width, leaves: E.leaves, swing: E.swing, n: inside ? -on : on,
      hingeEnd: (E.hinge === 'left') === arHingeFlip(edge) ? 1 : 0, ang: E.angle !== 90 ? E.angle : undefined, appr: E.foyer ? 1.5 : E.depth });
    if (inside) d.extra = [arInward(hz ? [u, E.at[1]] : [E.at[0], u], E.n, E.width / 2 + 0.15, depth, depth + (E.foyer ? 1.5 : Math.max(E.depth, 0.9)))];
    return Object.assign(d, { out: on, to: 'outside', threshold: 12, locked: E.locked || undefined }, o);
  };
  const u0 = hz ? E.at[0] : E.at[1], set = E.foyer === 'recess' ? E.depth : 0;
  let d = mk(u0, set, { id: 'entry', kind: 'entry' });
  const blocked = q => [...q.clear, q.approach, ...(q.extra || [])].some(r => obst.some(c => arInter(c, r)));
  if (!E.foyer && !E.fixed && !E.locked && blocked(d)) for (let k = 1; k <= 60; k++) {       // slide along the facade (up to 3 m) off a column or core
    const u = u0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1, f = arFacadeAt(edges, arSideOf(E.n), u, E.width / 2 + 0.15);
    if (!f || Math.abs((hz ? f.at[1] : f.at[0]) - (hz ? E.at[1] : E.at[0])) > 0.02) continue;
    const q = mk(u, 0, { id: 'entry', kind: 'entry' }); if (!blocked(q)) { d = q; E.at = f.at; break; }
  }
  const host = edges.find(e => e.ortho && Math.abs((E.at[0] - e.a[0]) * e.nx + (E.at[1] - e.a[1]) * e.ny) < 0.05 && Math.abs(e.nx - E.n[0]) + Math.abs(e.ny - E.n[1]) < 0.1); if (host) d.edge = host.i;
  return E.foyer === 'vestibule' ? [d, mk(u0, E.depth, { id: 'entry-inner', kind: 'vestibule', to: 'foyer', threshold: 0 })] : [d];
}
/* Entrance of a plan saved before entrance styles existed */
function arEntryDoor(plan, P) {
  const e = (plan.arch && plan.arch.circulation && plan.arch.circulation.entryAt) || plan.ent; if (!e) return null;
  const cols = (plan.cols || []).map(colRect), cores = plan.cores || [];
  let best = null;
  arEdges(plan.pts).forEach(ed => {
    if (!ed.ortho) return;
    const t = clamp((e[0] - ed.a[0]) * ed.ux + (e[1] - ed.a[1]) * ed.uy, 0, ed.L), p = [ed.a[0] + ed.ux * t, ed.a[1] + ed.uy * t], dd = arDist(p, e);
    if (!best || dd < best.dd - 1e-9) best = { ed, t, dd };
  });
  if (!best) return null;
  const { ed, t } = best, hz = Math.abs(ed.a[1] - ed.b[1]) < 0.05;
  let w = Math.max(P.mainDoorMin, 1.8); if (ed.L < w + 0.3) w = Math.max(0.6, ed.L - 0.3);
  const mk = s => {
    const p1 = [ed.a[0] + ed.ux * s, ed.a[1] + ed.uy * s], p2 = [ed.a[0] + ed.ux * (s + w), ed.a[1] + ed.uy * (s + w)];
    return arDoorGeom({ axis: hz ? 'h' : 'v', c: hz ? ed.a[1] : ed.a[0], a: hz ? Math.min(p1[0], p2[0]) : Math.min(p1[1], p2[1]), w,
      leaves: w >= 1.4 ? 2 : 1, swing: 'out', n: hz ? ed.ny : ed.nx, hingeEnd: 0, appr: 1.5 });
  };
  const s0 = clamp(t - w / 2, 0.15, Math.max(0.15, ed.L - 0.15 - w));
  let d = mk(s0);
  // slide the doorway along the facade (up to 3 m) if a column or core would block it
  const blocked = q => [...q.clear, q.approach].some(r => cols.some(c => arInter(c, r)) || cores.some(c => arInter(c, r)));
  for (let k = 1; k <= 60 && blocked(d); k++) {
    const s = s0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1;
    if (s < 0.15 || s > ed.L - 0.15 - w) continue;
    const q = mk(s); if (!blocked(q)) d = q;
  }
  return Object.assign(d, { id: 'entry', kind: 'entry', edge: ed.i, to: 'outside', threshold: 12 });
}
function arBalconyDoor(plan, ctx, bal, P) {
  const hz = Math.abs(bal.a[1] - bal.b[1]) < 1e-6, c = hz ? bal.a[1] : bal.a[0];
  const lo = hz ? Math.min(bal.a[0], bal.b[0]) : Math.min(bal.a[1], bal.b[1]), len = bal.len;
  const slide = (bal.door.type || 'slide') !== 'swing', w = Math.min(+bal.door.w || 1.5, len - 0.3);
  if (w < Math.min(P.doorMin, 0.6)) return null;
  const inward = hz ? -bal.n[1] : -bal.n[0];   // direction into the floor across the facade
  let best = null;
  for (let a = lo + 0.15; a + w <= lo + len - 0.15 + 1e-6; a += 0.1) {
    // the door must open onto one space: open floor / corridor, or a single room
    let ok = true, cat = null, room = null, open = false;
    for (let u = a + 0.05; u < a + w; u += 0.1) {
      const p = hz ? [u, c + inward * 0.2] : [c + inward * 0.2, u], k = arClassify(ctx, p[0], p[1]);
      if (k.cat === 'room') { if (room !== null && room !== k.ref) { ok = false; break; } room = k.ref; } else if (k.pri > 0) open = true; else { ok = false; break; }
      cat = cat || k;
    }
    if (!ok || (room !== null && open)) continue;
    const off = Math.abs(a + w / 2 - (lo + len / 2)) + (room !== null ? 50 : 0);
    if (!best || off < best.off - 1e-9) best = { a, off, cat };
  }
  if (!best) return null;
  const d = arDoorGeom({ axis: hz ? 'h' : 'v', c, a: best.a, w, leaves: !slide && w >= 1.4 ? 2 : 1, swing: slide ? 'slide' : 'out', n: -inward, hingeEnd: 0, appr: 0.9 });
  return Object.assign(d, { out: -inward, id: `${bal.id}-door`, kind: 'balcony', bal: bal.id, zu: best.cat && best.cat.ref && best.cat.cat !== 'corr' ? best.cat.ref : null, to: 'balcony', threshold: 15 });
}

/* ============================================================
   Entrance model: resolved once per layout, before anything is packed.
   Everything about an entrance (doors, vestibule / recess, walls, clear
   zones) is derived from one record { style, at, n, width, depth, … }.
   ============================================================ */
const AR_SIDE_N = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };
const AR_OPP = { N: 'S', S: 'N', W: 'E', E: 'W' };
const arSideOf = n => Math.abs(n[1]) > Math.abs(n[0]) ? (n[1] < 0 ? 'N' : 'S') : (n[0] < 0 ? 'W' : 'E');
/* Clean a user / imported / assistant entrance override. Unknown or unusable values are dropped, never guessed. */
function archEntranceSpec(o) {
  const out = {}; if (!o || typeof o !== 'object') return out;
  const n = v => v === '' || v == null || !isFinite(+v) ? null : +v;
  if (AR_SIDE_N[o.side]) out.side = o.side;
  if (n(o.offset) !== null) out.offset = arR2(Math.max(0, n(o.offset)));
  if (ENTRANCE_STYLES[o.style]) out.style = o.style;
  if (n(o.width) !== null && n(o.width) > 0) out.width = arR2(n(o.width));
  if (n(o.depth) !== null && n(o.depth) >= 0) out.depth = arR2(n(o.depth));
  if (['inward', 'outward'].includes(o.swing)) out.swing = o.swing;
  if (['left', 'right'].includes(o.hinge)) out.hinge = o.hinge;
  if (n(o.angle) !== null) out.angle = clamp(Math.round(n(o.angle)), 45, 170);
  if (o.locked === true) out.locked = true;
  return out;
}
/* Style defaults + overrides → usable dimensions (opening kept inside what the style and the code preset allow). */
function arEntDims(spec, P) {
  const key = ENTRANCE_STYLES[spec.style] ? spec.style : 'double_leaf', st = ENTRANCE_STYLES[key], mn = Math.max(st.min, P.mainDoorMin || 0);
  const width = clamp(spec.width || Math.max(st.width, mn), mn, Math.max(mn, st.max));
  const leaf = width / (st.leaves || 1), floor = st.foyer === 'vestibule' ? leaf + 1.2 : st.foyer === 'recess' ? leaf : 0;   // a leaf has to clear the vestibule / recess
  const depth = clamp(Math.max(spec.depth ?? st.depth, floor), st.minDepth || 0.9, 4);
  return { style: key, st, width: arR2(width), depth: arR2(depth), leaves: st.leaves === 2 ? 2 : 1,
    swing: st.swing === 'slide' ? 'slide' : spec.swing === 'inward' ? 'in' : spec.swing === 'outward' ? 'out' : st.swing, hinge: spec.hinge || 'left', angle: spec.angle || 90 };
}
/* A ground floor gets the grand entrance unless the option needs its separate service door; a style picked by the user always wins */
const arStyleOf = (V, kind) => kind === 'ground' && !(ENTRANCE_STYLES[V.style] || {}).service ? 'grand_commercial' : V.style;
/* Position along a side: u is measured on the axis of the wall; the outermost straight wall facing that side wins. */
function arFacadeAt(edges, side, u, half) {
  const v = side === 'N' || side === 'S'; let best = null;
  edges.forEach(e => {
    if (!e.ortho || arSideOf([e.nx, e.ny]) !== side) return;
    const lo = v ? Math.min(e.a[0], e.b[0]) : Math.min(e.a[1], e.b[1]), hi = lo + e.L;
    if (u - half < lo - 1e-6 || u + half > hi + 1e-6) return;
    const c = v ? e.a[1] : e.a[0], out = c * (side === 'N' || side === 'W' ? -1 : 1);
    if (!best || out > best.out) best = { e, c, out };
  });
  return best && { edge: best.e.i, at: v ? [u, best.c] : [best.c, u], n: AR_SIDE_N[side] };
}
/* The spot nearest u on a wall where the entrance fits the wall and does not open into a core or a column (within `reach`
   metres). Falls back to the nearest spot that only fits the wall, which the checks then flag. */
function arFacadeNear(edges, side, u, dims, pts, solids, reach = 4) {
  let any = null;
  for (let k = 0; k <= 400; k++) {
    const d = Math.ceil(k / 2) * 0.1, f = arFacadeAt(edges, side, arR2(u + (k % 2 ? -d : d)), dims.width / 2 + 0.2); if (!f) continue; any = any || f; if (d > reach) break;
    const door = arInward(f.at, f.n, dims.width / 2 + 0.05, 0.02, (dims.st.foyer ? dims.depth : 0) + 1.55); if (arRectInside(door, pts) && !solids.some(c => arInter(c, door))) return f;
  }
  return any;
}
/* Rect running inward from a facade point: half-width h either side, from depth d0 to d1 */
function arInward(at, n, h, d0, d1) {
  const p = [[-h, d0], [h, d1]].map(([s, d]) => n[0] ? [at[0] - n[0] * d, at[1] + s] : [at[0] + s, at[1] - n[1] * d]);
  return { x: Math.min(p[0][0], p[1][0]), y: Math.min(p[0][1], p[1][1]), w: Math.abs(p[1][0] - p[0][0]), h: Math.abs(p[1][1] - p[0][1]) };
}
const arRectInside = (r, pts) => [0.02, 0.25, 0.5, 0.75, 0.98].every(a => [0.02, 0.5, 0.98].every(b => pip([r.x + r.w * a, r.y + r.h * b], pts) && pip([r.x + r.w * b, r.y + r.h * a], pts)));
/* The resolved entrance for one layout. Default positions differ per layout option; an override in
   S.arch.entrances[variant] (or additive fields on S.floor.ent, for 'balanced') always wins. */
function archSolveEntrance(S, pts, cores, cols, V, C) {
  if (!V || !V.spine) return null;
  let colR = (cols || []).map(colRect);
  const cores0 = cores, colR0 = colR, cfg = archCfg(S), P = archPresetOf(cfg), edges = arEdges(pts), b = bbox(pts), base = S.floor.ent || { side: 'S', pos: 0.5 };
  const F = AR_SIDE_N[base.side] ? base.side : 'S', t0 = clamp(+base.pos || 0, 0, 1), wide = b.w >= b.h, horiz = s => s === 'N' || s === 'S';
  const lo = s => horiz(s) ? b.x : b.y, len = s => horiz(s) ? b.w : b.h;
  const far = t0 > 0.5 ? 0.06 : 0.94, q = t0 > 0.5 ? 0.25 : 0.75, flank = horiz(F) ? 'W' : 'N';
  const wantFor = () => { const svc = cores.filter(c => /wash|elec|shaft|server|ahu/.test(c.type)), sc = (svc.length ? svc : cores).slice(-1)[0]; return {
    front: [F, t0], corner: [F, far], offset: [flank, 0.3], daylight: ['E', F === 'E' ? far : 0.5], opposite: [AR_OPP[F], t0], end: [wide ? (F === 'W' ? 'E' : 'W') : (F === 'N' ? 'S' : 'N'), 0.62],
    recessed: [F, 1 - q], rear: [AR_OPP[F], far], dual: [F, q],
    service: (() => {
      if (!sc) return [AR_OPP[F], 1 - q];
      const c = [sc.x + sc.w / 2, sc.y + sc.h / 2]; let best = null;
      ['N', 'S', 'W', 'E'].forEach(s => { if (s === F) return; const f = arFacadeAt(edges, s, horiz(s) ? c[0] : c[1], 0.6); if (f) { const d = arDist(f.at, c); if (!best || d < best.d - 1e-6) best = { d, s }; } });
      const s = best ? best.s : AR_OPP[F]; return [s, clamp(((horiz(s) ? c[0] : c[1]) - lo(s)) / len(s), 0.05, 0.95)];
    })()
  }; };
  const bal = arBalconies({ pts }, { balconies: cfg.balconies }).list.map(x => arGrow(x.rect, 0.1));
  const free = (f, half, depth, strict) => {
    const door = arInward(f.at, f.n, half, 0.02, depth); if (!arRectInside(door, pts) || cores.some(c => arInter(c, door)) || bal.some(r => arInter(r, arInward(f.at, f.n, half, -0.5, 0.05)))) return false;
    if (!strict) return !colR.some(c => arInter(c, door));
    // strict: the corridor behind the door also runs clear of columns until it meets the core or the far wall
    for (let d = 0.02; d < Math.max(b.w, b.h); d += 0.5) { const s = arInward(f.at, f.n, C / 2 + 0.05, d, d + 0.5); if (!arRectInside(s, pts) || cores.some(c => arInter(c, s))) break; if (colR.some(c => arInter(c, s))) return false; }
    return !colR.some(c => arInter(c, door));
  };
  const pick = (side, u0, dims, used) => {
    const half = Math.max(dims.width / 2 + 0.25, C / 2), depth = dims.depth + Math.max(1.5, C);
    for (const strict of [true, false]) for (const sep of [3, 2, 1.2, 0.6]) for (const s of [side].concat(['N', 'E', 'S', 'W'].filter(x => x !== side))) {
      const u1 = s === side ? u0 : lo(s) + len(s) * 0.4, lim = s === side && strict ? len(s) * 0.35 : len(s);
      for (let k = 0; k * 0.2 <= lim; k++) for (const sg of k ? [1, -1] : [1]) {
        const f = arFacadeAt(edges, s, arR2(u1 + sg * k * 0.2), half); if (!f || used.some(p => arDist(p, f.at) < sep) || !free(f, half, depth, strict)) continue;
        return Object.assign(f, { side: s });
      }
    }
    return null;
  };
  const names = typeof OPTION_VARIANTS !== 'undefined' ? OPTION_VARIANTS : ['balanced'], used = [];
  const frontAt = entrancePt(S, pts), ov = Object.assign({}, V.anchor === 'front' ? archEntranceSpec(Object.assign({}, base, { side: null })) : {}, cfg.entrance);
  let hit = null;
  for (const nm of names) {                                  // earlier options claim their spot first, so all ten stay apart
    const v = LAYOUT_VARIANTS[nm], self = nm === V.name; if (!v || !v.anchor) continue;
    if (S.coreSrc) {                                         // each option is judged against its own stairs, lifts and washrooms
      const m = S.coreMemo[nm] = S.coreMemo[nm] || (() => { const c = self ? cores0 : (archCoreInput(S.coreSrc, nm) || S.coreSrc).floor.cores; return { c, k: self ? colR0 : columnPositions(S, pts, c).map(colRect) }; })();
      cores = m.c; colR = m.k;
    }
    if (v.anchor === 'front') { used.push(frontAt); if (self) hit = { at: frontAt, n: AR_SIDE_N[F], side: F }; }
    else { const want = wantFor(), w = want[v.anchor] || want.front, r = pick(w[0], lo(w[0]) + len(w[0]) * w[1], arEntDims({ style: v.style }, P), used); if (r) used.push(r.at); if (self) hit = r; }
    if (self) break;
  }
  if (!hit) hit = { at: frontAt, n: AR_SIDE_N[F], side: F };
  const dims = arEntDims({ style: arStyleOf(V, S.floorKind), ...ov }, P), E = { variant: V.name, anchor: V.anchor || 'front', side: hit.side, at: hit.at, n: hit.n };
  if (ov.side || ov.offset != null) {                        // placed by hand: there, or beside a column that is in the way
    const side = ov.side || hit.side, u = lo(side) + (ov.offset != null ? ov.offset : len(side) / 2), f = arFacadeNear(edges, side, u, dims, pts, cores.concat(colR));
    if (f) { Object.assign(E, { side, at: f.at, n: f.n, fixed: true }); }
  } else if (dims.st.foyer && V.anchor === 'front') { const r = pick(E.side, horiz(E.side) ? E.at[0] : E.at[1], dims, []); if (r) Object.assign(E, { side: r.side, at: r.at, n: r.n }); }
  return Object.assign(E, { style: dims.style, width: dims.width, depth: dims.depth, leaves: dims.leaves, swing: dims.swing, hinge: dims.hinge, angle: dims.angle, locked: !!ov.locked, foyer: dims.st.foyer || null, service: dims.st.service || null });
}
/* Foyer footprint: the vestibule (inside, between two door lines) or the recess (outside air cut into the plan) */
const arFoyer = E => E && E.foyer ? Object.assign(arInward(E.at, E.n, E.width / 2 + 0.2, 0, E.depth), { kind: E.foyer }) : null;
const arFoyers = plan => { const r = plan && plan.arch && arFoyer(plan.arch.entrance); return r ? [r] : []; };
/* Entrance position as { side, offset, wall } in the plan's own (possibly rotated) orientation */
function archEntrancePos(plan) {
  const E = plan && plan.arch && plan.arch.entrance; if (!E) return null;
  const b = plan.bb || bbox(plan.pts), side = arSideOf(E.n), h = side === 'N' || side === 'S';
  return { side, offset: arR2(h ? E.at[0] - b.x : E.at[1] - b.y), wall: arR2(h ? b.w : b.h) };
}
/* Plan orientation → floor-plate orientation (undo the layout rotation) for a wall side + offset */
function archUnrotate(side, offset, plan) {
  const turns = Math.round((((plan.rot || 0) % 360) + 360) % 360 / 90), b = plan.bb || bbox(plan.pts); let w = b.w, h = b.h;
  for (let i = 0; i < turns; i++) {                          // one anticlockwise quarter turn: E→N, S→E, W→S, N→W
    if (offset != null) { if (side === 'S') offset = w - offset; else if (side === 'N') offset = w - offset; }
    side = { E: 'N', S: 'E', W: 'S', N: 'W' }[side]; [w, h] = [h, w];
  }
  return { side, offset: offset == null ? null : arR2(offset) };
}
/* Service door of the dual entrance: the facade spot nearest the service rooms that opens onto circulation, well apart from the main door */
function arServiceDoor(plan, ctx, E, P) {
  const w = Math.max(E.service, P.exitDoorMin || 0), per = plan.pts.length ? arEdges(plan.pts) : [], svc = (plan.cores || []).filter(c => /wash|elec|server|ahu/.test(c.type)).concat((plan.zones || []).filter(z => ['Z-14', 'Z-19'].includes(z.zid)).map(z => z.rect));
  const apart = Math.min(8, 0.2 * per.reduce((s, e) => s + e.L, 0)); let best = null;
  per.forEach(e => {
    if (!e.ortho) return; const hz = Math.abs(e.a[1] - e.b[1]) < 0.05, c = hz ? e.a[1] : e.a[0], lo = hz ? Math.min(e.a[0], e.b[0]) : Math.min(e.a[1], e.b[1]), n = hz ? e.ny : e.nx;
    for (let a = lo + 0.3; a + w <= lo + e.L - 0.3 + 1e-6; a += 0.25) {
      const mid = hz ? [a + w / 2, c] : [c, a + w / 2]; if (arDist(mid, E.at) < apart) continue;
      let pri = 9; for (const u of [a + 0.05, a + w / 2, a + w - 0.05]) { const k = arClassify(ctx, hz ? u : c - n * 0.2, hz ? c - n * 0.2 : u); pri = Math.min(pri, k.cat === 'room' ? -1 : k.pri); }
      if (pri <= 0) continue;
      const d = arDoorGeom({ axis: hz ? 'h' : 'v', c, a, w, leaves: 1, swing: 'out', n, hingeEnd: 0, appr: 1.2 });
      if (ctx.cols.concat(ctx.cores).some(r => arInter(r, d.approach)) || (plan.arch.envelope.balconies || []).some(x => arInter(x.rect, d.clear[0]))) continue;
      const score = pri * 6 - (svc.length ? Math.min(...svc.map(r => arPtRectDist(mid, r))) : 0);
      if (!best || score > best.score + 1e-9) best = { score, d };
    }
  });
  return best && Object.assign(best.d, { id: 'entry-service', kind: 'service', to: 'outside', out: best.d.n, threshold: 12 });
}

/* ============================================================
   Circulation: corridor links, room rows and hall access. Solved
   before furniture; every strip carries its role.
   ============================================================ */
/* Room-depth nudge (-0.8 … +1.0 m) so the corridors of a band run clear of structural columns */
function archBandSequence(r, hz, L, RD, colsR, mkSeq) {
  const seq = mkSeq(RD);
  const clash = q => { let off = 0; return q.some(([k, d]) => { const b = hz ? { x: r.x, y: r.y + off, w: L, h: d } : { x: r.x + off, y: r.y, w: d, h: L }; off += d; return k === 'corr' && colsR.some(c => rectsOverlap(c, b, 0.02)); }); };
  if (!colsR.length || !seq.some(([k]) => k === 'corr') || !clash(seq)) return seq;
  for (let k = 1; k <= 18; k++) {
    const rd = RD + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.1;
    if (rd < 2.4 || rd > RD + 1.0 || rd < RD - 0.8) continue;
    const q = mkSeq(rd); if (q.some(([kk, d]) => kk === 'open' && d < 2.4)) continue;
    if (!clash(q)) return q;
  }
  return seq;
}
/* Link corridor through a room band at its entrance end; grows up to +1.2 m if a column would pinch it */
function archBandLink(b, seg, C, colR) {
  let len = C; while (len < C + 1.2 && arGaps(seg(b, 0, len), colR).clear < C - 1e-6) len = Math.round((len + 0.1) * 10) / 10;
  return Object.assign(seg(b, 0, len), { role: 'link' });
}
/* Does an existing corridor run along the low / high edge of this stretch of a band? */
function archEdgeCorridor(corridors, b, s, at) {
  return corridors.some(k => {
    const line = at === 'lo' ? (b.hz ? b.y : b.x) : (b.hz ? b.y + b.D : b.x + b.D);
    const near = b.hz ? (at === 'lo' ? Math.abs(k.y + k.h - line) : Math.abs(k.y - line)) : (at === 'lo' ? Math.abs(k.x + k.w - line) : Math.abs(k.x - line));
    const ov = b.hz ? Math.min(k.x + k.w, s.x + s.w) - Math.max(k.x, s.x) : Math.min(k.y + k.h, s.y + s.h) - Math.max(k.y, s.y);
    return near < 0.02 && ov >= Math.min(1.0, (b.hz ? s.w : s.h) * 0.5);
  });
}
/* Plan one row of rooms in a stretch of band so that every room fronts a corridor.
   Returns { used, rooms:[{ i, rect }], corridor, spare } or null when nothing fits. */
function archRoomRow(b, c0, rem, rooms, RD, C, pts, corridors, seg, openRows) {
  const sub = (s, at, off, d) => { const st = at === 'lo' ? off : b.D - off - d; return b.hz ? { x: s.x, y: b.y + st, w: s.w, h: d } : { x: b.x + st, y: s.y, w: d, h: s.h }; };
  const s0 = seg(b, c0, rem), lo = archEdgeCorridor(corridors, b, s0, 'lo'), hi = archEdgeCorridor(corridors, b, s0, 'hi');
  let at, dr, dc = 0;
  // deep band beside a corridor: rooms on the far side with a corridor of their own, so the strip left over can be
  // built on later without boxing them in. Shallow band: rooms sit directly on the existing corridor.
  if (lo || hi) {
    if (openRows && b.D - RD >= 2.4) { at = lo ? 'hi' : 'lo'; dr = RD; }
    else if (b.D >= RD + C + 2.4) { at = lo ? 'hi' : 'lo'; dr = RD; dc = C; }
    else if (b.D > RD * 1.4 && b.D - C >= 2.4 && !(lo && hi)) { at = lo ? 'hi' : 'lo'; dr = b.D - C; dc = C; }
    else { at = lo ? 'lo' : 'hi'; dr = b.D; }
  }
  else {
    const out = side => { const m = b.hz ? [s0.x + s0.w / 2, side === 'lo' ? b.y - 0.3 : b.y + b.D + 0.3] : [side === 'lo' ? b.x - 0.3 : b.x + b.D + 0.3, s0.y + s0.h / 2]; return !pip(m, pts); };
    at = out('hi') && !out('lo') ? 'hi' : 'lo';
    if (b.D >= RD + C + 2.4) { dr = RD; dc = C; } else if (b.D >= 2.4 + C) { dr = b.D - C; dc = C; } else dr = b.D;
  }
  let used = 0; const out = [];
  for (let i = 0; i < rooms.length; i++) { const cw = rooms[i].tpl ? roomRowWidth(rooms[i], dr) : Math.max(2.4, rooms[i].area / dr); if (used + cw > rem + 1e-6) break; out.push({ i, rect: sub(seg(b, c0 + used, cw), at, 0, dr) }); used += cw; }
  if (!out.length) return null;
  const run = seg(b, c0, used), restD = b.D - dr - dc;
  return { used, rooms: out, corridor: dc ? Object.assign(sub(run, at, dr, dc), { role: 'band' }) : null, spare: restD > 0.3 ? sub(run, at, dr + dc, restD) : null };
}
/* Approach analysis: what lies along each side of a room or zone.
   sides[side] = { corr, open } metres of contiguous corridor / open frontage. ok = a corridor runs along it, or it can be entered from two sides. */
/* Front of house (security, reception, waiting) in bands `b` near the entrance point `at`.
   archFrontSpot: the closest stretch that takes all of them. archFrontReach: how far from the door they end up. */
const arFrontLens = (areas, b) => areas.map(a => Math.max(2, a / b.D));
const arRectPt = (r, p) => Math.hypot(Math.max(0, r.x - p[0], p[0] - r.x - r.w), Math.max(0, r.y - p[1], p[1] - r.y - r.h));
function archFrontSpot(bands, areas, at) {
  let best = null;
  bands.forEach((b, i) => {
    const W = arFrontLens(areas, b).reduce((s, w) => s + w, 0); if (W > b.L + 1e-6 || b.D < 2.4) return;
    const u = b.hz ? at[0] - b.x : at[1] - b.y; let s = clamp(u - W / 2, 0, b.L - W); if (s < 2.4) s = 0; else if (b.L - W - s < 2.4) s = b.L - W;
    const d = arRectPt(b.hz ? { x: b.x + s, y: b.y, w: W, h: b.D } : { x: b.x, y: b.y + s, w: b.D, h: W }, at); if (!best || d < best.d - 0.05) best = { i, s, W, d, u };
  });
  return best;
}
/* Distance when the packing order is simply followed (they all have to fit the first band to stay together) */
function arFrontPacked(bands, areas, at, seg) {
  const b = bands[0]; if (!b) return Infinity; const W = arFrontLens(areas, b).reduce((s, w) => s + w, 0);
  return W <= b.L + 1e-6 ? arRectPt(seg(b, 0, W), at) : bands[1] ? Math.max(8.1, arRectPt(seg(bands[1], 0, Math.min(bands[1].L, 4)), at)) : Infinity;
}
function archFrontReach(bands, areas, at, seg, cutOnly) {
  const s = archFrontSpot(bands, areas, at); return Math.min(s ? s.d : Infinity, cutOnly ? Infinity : arFrontPacked(bands, areas, at, seg));
}
/* Cut that stretch out: { band, rects (one per area), rest (what is left of the band) }, or null when the packing order already serves the door */
function archFrontBlock(bands, areas, at, seg) {
  const best = archFrontSpot(bands, areas, at), d0 = arFrontPacked(bands, areas, at, seg); if (!best || d0 <= 8 || best.d > d0 - 3) return null;
  const b = bands[best.i], sg = (s, L) => b.hz ? { x: b.x + s, y: b.y, w: L, h: b.D } : { x: b.x, y: b.y + s, w: b.D, h: L };
  const flip = best.u > best.s + best.W / 2; let c = 0;           // the first zone goes to the end nearer the door
  const rects = arFrontLens(areas, b).map(w => { const s = flip ? best.s + best.W - c - w : best.s + c; c += w; return sg(s, w); });
  const rest = [[0, best.s], [best.s + best.W, b.L - best.s - best.W]].filter(p => p[1] > 0.05), long = Math.max(...rest.map(p => p[1]));
  return { band: best.i, rects, rest: rest.map(([s, L]) => ({ ...b, ...sg(s, L), L, outerInt: b.outerInt && L === long })) };   // one link corridor per band is enough
}
/* Last step of a solve: if anything is still cut off from the entrance (an unusual entrance position can do that), try the looser
   settings on the whole plan and keep the first one, or the best one, that connects everything. */
const AR_CUTOFF = new Set(['unreachable', 'trapped_open', 'room_no_door', 'no_entry', 'entry_blocked', 'entrance_blocked']);
function archRescue(S, plan) {
  const cut = p => p.arch ? p.arch.diag.errors.filter(e => AR_CUTOFF.has(e.code)).length : 0; let best = plan, n = cut(plan);
  for (const t of [1, 4, 8, 2, 5, 17, 3, 7]) { if (!n) break; const p = buildPlan(S, t); if (p.arch && cut(p) < n && p.arch.diag.counts.errors <= best.arch.diag.counts.errors) { best = p; n = cut(p); } }
  // still boxing rooms in: try the option's other places for the stairs, lifts and washrooms
  if (S.coreSrc && !S.coreAlt) {
    const bad = p => p.arch ? p.arch.diag.counts.errors * 10 + p.arch.diag.warnings.filter(e => e.code === 'one_sided_access').length : 1e3; let m = bad(best);
    for (let a = 1; a < 5 && m; a++) { const s2 = archCoreInput(S.coreSrc, archCfg(S).variant, a); if (!s2) break; const p = buildPlan(s2), k = bad(p); if (k < m && p.desksPlaced >= best.desksPlaced * 0.95) { best = p; m = k; } }
  }
  return best;
}
const AR_HALLS = new Set(['Z-06', 'Z-07', 'Z-12']);
function archApproach(ctx, z) {
  const sides = {}; let corridor = false, n = 0;
  arSides(z.rect).forEach(sd => {
    const step = 0.2, run = { corr: 0, any: 0 }, best = { corr: 0, any: 0 };
    for (let u = sd.a0 + step / 2; u < sd.a0 + sd.len; u += step) {
      const p = arPt(sd, u, sd.out * 0.15), k = arClassify(ctx, p[0], p[1]);
      run.corr = k.cat === 'corr' ? run.corr + step : 0; run.any = k.pri > 0.5 ? run.any + step : 0;
      best.corr = Math.max(best.corr, run.corr); best.any = Math.max(best.any, run.any);
    }
    const need = Math.min(1.2, sd.len * 0.5);
    sides[sd.side] = { corr: arR2(best.corr), open: arR2(best.any) };
    if (best.corr >= need - 1e-6) corridor = true;
    if (best.any >= need - 1e-6) n++;
  });
  return { sides, corridor, approaches: n, ok: corridor || n >= 2 };
}
/* Give every one-sided room / hall a corridor-backed approach: an aisle is cut along its best open side from the zones there.
   Runs before furnishing (or on demand from ensure_hall_access). Returns [{ zone, aisle, cut }]. */
function archEnsureAccess(plan, C, only) {
  const made = [], colR = (plan.cols || []).map(colRect), cores = plan.cores || [];
  plan.zones.filter(z => z.enclosed && z.zid !== 'SPARE' && (!only || only.includes(z))).forEach(z => {
    const ctx = arCtx(plan), ap = archApproach(ctx, z); if (ap.ok) return;
    let best = null;
    arSides(z.rect).forEach(sd => {
      if (ap.sides[sd.side].open < 1.2) return;
      const hz = sd.axis === 'h';
      for (let w = C; w <= C + 0.9; w += 0.1) {
        const mk = (a, b) => { const v = sd.out > 0 ? sd.c : sd.c - w; return hz ? { x: a, y: v, w: b - a, h: w } : { x: v, y: a, w, h: b - a }; };
        let a = sd.a0, b = sd.a0 + sd.len;
        const ok = r => arRectInside(r, plan.pts) && !cores.some(c => arInter(c, r)) && !arFoyers(plan).some(c => arInter(c, r)) && !plan.zones.some(q => q.enclosed && q.zid !== 'SPARE' && arInter(q.rect, arGrow(r, -0.01)));
        // carry the aisle to the ends of the open zones it crosses, so it joins the corridors there and leaves no dead pockets
        const hit = plan.zones.filter(q => !q.enclosed && arInter(q.rect, mk(a, b)));
        const a2 = Math.min(a, ...hit.map(q => hz ? q.rect.x : q.rect.y)), b2 = Math.max(b, ...hit.map(q => hz ? q.rect.x + q.rect.w : q.rect.y + q.rect.h));
        if (ok(mk(a2, b2))) { a = a2; b = b2; } else if (ok(mk(a2, b))) a = a2; else if (ok(mk(a, b2))) b = b2; else if (!ok(mk(a, b))) continue;
        const r = mk(a, b); if (arGaps(r, colR).clear < C - 1e-6) continue;
        const cut = arCutZones(plan.zones, r, hz); if (!cut.ok) continue;
        if (!best || cut.cost < best.cost - 1e-9) best = { r, ...cut }; break;
      }
    });
    if (!best) return;
    const touched = []; best.cuts.forEach(([q, r]) => { if (r) { q.rect = r; touched.push(q); } else plan.zones.splice(plan.zones.indexOf(q), 1); });
    const aisle = Object.assign(best.r, { role: 'aisle' }); plan.corridors.push(aisle); made.push({ zone: z, aisle, cut: touched });
  });
  return made;
}
/* Circulation graph: corridors, open zones and the foyer as nodes; shared openings ≥ 0.8 m as edges.
   loops = independent circuits in the corridor network, components = separate pieces (1 = everything connects) */
function archCirculationGraph(plan) {
  const nodes = (plan.corridors || []).map((r, i) => ({ id: 'c' + i, kind: 'corridor', role: r.role || 'corridor', r })).concat((plan.zones || []).filter(z => !z.enclosed).map(z => ({ id: z.uid || z.zid, kind: 'zone', role: z.zid, r: z.rect })));
  arFoyers(plan).forEach(r => { if (r.kind === 'vestibule') nodes.push({ id: 'foyer', kind: 'foyer', role: r.kind, r }); });
  const par = nodes.map((_, i) => i), f = i => par[i] === i ? i : (par[i] = f(par[i])), edges = [];
  let ce = 0; const cp = nodes.map((_, i) => i), g = i => cp[i] === i ? i : (cp[i] = g(cp[i]));
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    if (!(arShared(nodes[i].r, nodes[j].r, 0.03) >= 0.8 || arInter(nodes[i].r, nodes[j].r))) continue;
    edges.push([nodes[i].id, nodes[j].id]); par[f(i)] = f(j);
    if (nodes[i].kind === 'corridor' && nodes[j].kind === 'corridor') { ce++; cp[g(i)] = g(j); }
  }
  const cn = nodes.filter(n => n.kind === 'corridor').length, cc = new Set(nodes.map((n, i) => n.kind === 'corridor' ? g(i) : -1).filter(i => i >= 0)).size;
  return { nodes: nodes.map(n => ({ id: n.id, kind: n.kind, role: n.role })), edges, loops: Math.max(0, ce - cn + cc), components: new Set(nodes.map((_, i) => f(i))).size };
}
/* The drawing split into the layers that own it (used by exports, the assistant and the tests) */
function archLayers(plan) {
  const A = plan && plan.arch; if (!A) return null;
  const doors = (A.doors || []).filter(d => !d.missing), isEnt = d => d.kind === 'entry' || d.kind === 'vestibule' || d.kind === 'service';
  return {
    envelope: { outline: plan.pts, walls: (A.walls || []).filter(w => w.kind === 'exterior'), glazing: A.envelope.glazing || [], shafts: plan.cores || [], columns: plan.cols || [], balconies: A.envelope.balconies || [] },
    interior: { partitions: (A.walls || []).filter(w => w.kind === 'partition' || w.kind === 'shared'), corridors: plan.corridors || [], graph: (A.circulation || {}).graph || null },
    openings: { entrance: doors.filter(isEnt), foyer: arFoyers(plan)[0] || null, foyerWalls: (A.walls || []).filter(w => w.kind === 'entrance'), doors: doors.filter(d => !isEnt(d)) }
  };
}

/* ============================================================
   Door orientation: metadata kept in step with the geometry, and edits
   ============================================================ */
/* The wall a door sits on: { rect } for rooms and cores, a facade span for balcony and entrance doors */
function arDoorHost(plan, d) {
  if (d.kind === 'balcony') { const b = ((plan.arch.envelope || {}).balconies || []).find(x => x.id === d.bal); return b ? { span: b } : null; }
  if (d.core != null) return plan.cores[d.core] ? { rect: plan.cores[d.core] } : null;
  if (d.zu) { const z = plan.zones.find(q => q.uid === d.zu); return z ? { rect: z.rect, z } : null; }
  return null;
}
const arDoorType = d => d.fire || d.kind === 'exit' ? 'fire_exit' : d.swing === 'open' ? 'cased_opening' : d.pocket ? 'pocket' : d.swing === 'slide' ? 'sliding' : d.leaves === 2 ? 'double_swing' : 'single_swing';
/* 'left' / 'right' as seen facing the door from outside the room (outside the building for the entrance).
   Facing south or west, left is the high-coordinate end of the wall; facing north or east it is the low end. */
const arHingeFlip = edge => edge === 'N' || edge === 'E';
function arDoorSync(plan) {
  (plan.arch.doors || []).forEach(d => {
    if (d.missing) return;
    const h = arDoorHost(plan, d); let edge, a0;
    if (h && h.rect) { const sd = arSides(h.rect).find(s => s.axis === d.axis && Math.abs(s.c - d.c) < 0.03); if (!sd) return; edge = sd.side; a0 = sd.a0; }
    else { const o = d.out || (d.swing === 'out' ? d.n : -d.n); edge = d.axis === 'h' ? (o < 0 ? 'N' : 'S') : (o < 0 ? 'W' : 'E'); a0 = h && h.span ? (d.axis === 'h' ? h.span.rect.x : h.span.rect.y) : d.axis === 'h' ? plan.bb ? plan.bb.x : bbox(plan.pts).x : plan.bb ? plan.bb.y : bbox(plan.pts).y; }
    d.wallEdge = edge; d.positionOffset = arR2(d.a - a0); d.width = arR2(d.w);
    d.hingeSide = d.leaves === 2 || d.swing === 'slide' || d.swing === 'open' ? 'center' : (!!d.hingeEnd === arHingeFlip(edge) ? 'left' : 'right');
    d.swingDirection = d.swing === 'in' ? 'inward' : d.swing === 'out' ? 'outward' : null;
    d.swingAngle = d.swing === 'in' || d.swing === 'out' ? d.ang || 90 : null;
    d.openingType = arDoorType(d); d.isLocked = !!d.locked;
    if (d.pocket && h && h.rect) {
      const len = d.axis === 'h' ? h.rect.w : h.rect.h, lo = d.a - a0, hi = a0 + len - d.a - d.w;
      const free = (s, t) => t - s >= d.w - 0.01 && !(plan.arch.doors || []).some(x => x !== d && !x.missing && x.axis === d.axis && Math.abs(x.c - d.c) < 0.03 && x.a < t && x.a + x.w > s);
      const L = free(d.a - Math.min(lo, d.w), d.a), H = free(d.a + d.w, d.a + d.w + Math.min(hi, d.w)); d.pocketAt = L || !H ? 0 : 1; d.pocketOK = L || H;
    }
  });
}
/* Change a door from orientation metadata: any of wallEdge, positionOffset, width, hingeSide, swingDirection, swingAngle, openingType, isLocked.
   Throws with a plain reason when the wall cannot take the door; collisions are left to the checks. */
function arSetDoor(plan, d, q) {
  if (!d || d.missing) throw new Error('That door does not exist.');
  if (d.kind === 'entry' || d.kind === 'vestibule' || d.kind === 'service') throw new Error('Entrance doors are changed with the entrance settings.');
  const keys = Object.keys(q).filter(k => q[k] !== undefined && q[k] !== null && q[k] !== '');
  if (d.locked && !(keys.includes('isLocked') && !q.isLocked)) { if (keys.some(k => k !== 'isLocked')) throw new Error('This door is locked. Unlock it first.'); }
  const h = arDoorHost(plan, d); if (!h) throw new Error('The room this door belongs to is gone.');
  const o = { ...d }, num = k => { const v = +q[k]; if (!isFinite(v)) throw new Error(`${k} must be a number.`); return v; };
  if (keys.includes('isLocked')) o.locked = !!q.isLocked;
  arDoorSync(plan); const cur = { edge: d.wallEdge, off: d.positionOffset, hinge: d.hingeSide };
  let type = arDoorType(d), dir = d.swing === 'out' ? 'outward' : 'inward', hinge = cur.hinge;
  if (keys.includes('openingType')) {
    if (!DOOR_TYPES[q.openingType]) throw new Error(`Unknown door type "${q.openingType}".`);
    if (d.kind === 'exit' && q.openingType !== 'fire_exit') throw new Error('A stair door has to stay a fire exit.');
    if (d.kind === 'balcony' && q.openingType === 'pocket') throw new Error('Balcony doors cannot be pocket doors.');
    type = q.openingType; if (type === 'fire_exit' && d.kind !== 'exit') dir = 'outward';
    if (type === 'double_swing') hinge = 'center'; else if (hinge === 'center') hinge = 'left';
  }
  if (keys.includes('hingeSide')) {
    if (!['left', 'right', 'center'].includes(q.hingeSide)) throw new Error('hingeSide must be left, right or center.');
    if (DOOR_TYPES[type].slide || DOOR_TYPES[type].open) throw new Error('Sliding doors and openings have no hinge side.');
    if (q.hingeSide === 'center' && type === 'fire_exit') throw new Error('A fire exit is a single leaf; hinge it left or right.');
    hinge = q.hingeSide; if (type !== 'fire_exit') type = hinge === 'center' ? 'double_swing' : 'single_swing';
  }
  if (keys.includes('swingDirection')) {
    if (!['inward', 'outward'].includes(q.swingDirection)) throw new Error('swingDirection must be inward or outward.');
    if (DOOR_TYPES[type].slide || DOOR_TYPES[type].open) throw new Error('Sliding doors and openings do not swing.');
    if (d.kind === 'exit' && q.swingDirection === 'outward') throw new Error('A stair door has to open into the stair, in the direction people leave.');
    dir = q.swingDirection;
  }
  if (keys.includes('swingAngle')) o.ang = clamp(Math.round(num('swingAngle')), 45, 170);
  let w = keys.includes('width') ? num('width') : d.w; const T = DOOR_TYPES[type];
  if (!(w >= 0.6 && w <= 3)) throw new Error('A door has to be 0.6 to 3.0 m wide.');
  if (type === 'double_swing' && w < 1.2) { if (keys.includes('width')) throw new Error('Double doors need an opening of at least 1.2 m.'); w = 1.2; }
  if ((type === 'single_swing' || type === 'fire_exit') && w > 1.3) { if (keys.includes('width')) throw new Error('A single leaf can be at most 1.3 m wide; use double doors.'); w = 1.0; }
  const edge = keys.includes('wallEdge') ? q.wallEdge : cur.edge; let sd;
  if (h.rect) sd = arSides(h.rect).find(s => s.side === edge);
  else { if (edge !== cur.edge) throw new Error('A balcony door stays on the balcony wall.'); const r = h.span.rect, hz = d.axis === 'h'; sd = { side: edge, axis: d.axis, c: d.c, a0: hz ? r.x : r.y, len: h.span.len, out: d.out || d.n }; }
  if (!sd) throw new Error('wallEdge must be N, E, S or W.');
  if (sd.len < w + 0.2 - 1e-6) throw new Error(`That wall is ${arR2(sd.len)} m long, too short for a ${arR2(w)} m door.`);
  const mid = cur.off + d.w / 2, off = keys.includes('positionOffset') ? num('positionOffset') : edge === cur.edge ? mid - w / 2 : (sd.len - w) / 2;
  Object.assign(o, { axis: sd.axis, c: sd.c, a: sd.a0 + clamp(off, 0.1, sd.len - w - 0.1), w, leaves: T.leaves, pocket: !!T.pocket, fire: !!T.fire && d.kind !== 'exit' });
  if (d.kind === 'interior' || d.kind === 'double') o.kind = T.leaves === 2 ? 'double' : 'interior';
  o.swing = T.slide ? 'slide' : T.open ? 'open' : dir === 'outward' ? 'out' : 'in';
  o.n = o.swing === 'out' ? sd.out : -sd.out; if (d.kind === 'balcony') { o.out = sd.out; if (o.swing !== 'in') o.n = sd.out; }
  if (hinge !== 'center') o.hingeEnd = (hinge === 'left') === arHingeFlip(edge) ? 1 : 0;
  arDoorGeom(o);
  if (h.rect) {                                              // the other side has to be usable floor, along the whole opening
    const ctx = arCtx(plan); let to = null;
    for (const u of [o.a + 0.05, o.a + w / 2, o.a + w - 0.05]) { const p = arPt(sd, u, sd.out * 0.15), k = arClassify(ctx, p[0], p[1]); if (!(k.pri > 0) || (k.cat === 'room' && d.zu && k.ref === d.zu)) throw new Error(k.cat === 'out' ? 'That wall is an outside wall, so the door would open into the air.' : k.cat === 'core' ? 'That wall backs onto a core.' : k.cat === 'col' ? 'A structural column stands in front of that spot.' : 'That spot does not open onto usable floor.'); to = to || k; }
    o.to = to.cat; o.toRef = to.cat === 'room' ? to.ref : null; if (o.note) delete o.note; if (to.cat === 'room') o.note = 'access through a neighbouring room';
  }
  if ((plan.arch.doors || []).some(x => x.id !== d.id && !x.missing && x.axis === o.axis && Math.abs(x.c - o.c) < 0.03 && x.a < o.a + o.w + 0.05 && x.a + x.w + 0.05 > o.a)) throw new Error('Another door is already in that stretch of wall.');
  o.userSet = true; Object.keys(d).forEach(k => delete d[k]); Object.assign(d, o); arDoorSync(plan);
  return d;
}
/* Move furniture out of door swings and landings (never deletes). Returns { moved, stuck }. */
function arNudge(plan, doors, maxShift) {
  const keep = arKeepouts(doors), cores = plan.cores || [], cols = (plan.cols || []).map(colRect), out = { moved: 0, stuck: 0 };
  if (!keep.length) return out;
  plan.zones.forEach(z => {
    if (!z.furn || !z.furn.some(f => keep.some(k => arPenRect(f, k) > 0.01))) return;
    const units = new Map(); z.furn.forEach((f, i) => { const k = f.grp ? 'g' + f.grp : 'i' + i; if (!units.has(k)) units.set(k, []); units.get(k).push(i); });
    const all = arKeepouts(plan.arch.doors), L = z.enclosed ? arGrow(z.rect, -0.05) : z.rect;
    units.forEach(ix => {
      const its = ix.map(i => z.furn[i]); if (!its.some(f => keep.some(k => arPenRect(f, k) > 0.01))) return;
      const rest = z.furn.filter((_, i) => !ix.includes(i));
      const ok = c => c.every(f => arWithin(L, arBox(f), 0.005) && !all.some(k => arPenRect(f, k) > 0.01) && !cores.some(r => arPenRect(f, r) > 0.01) && !cols.some(r => arPenRect(f, r) > 0.01) && !rest.some(g => arPen(f, g) > arAllow(f.t, g.t)));
      for (let m = 1; m <= Math.round((maxShift || 1.2) * 10); m++) for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const c = its.map(f => arMove(f, ux * m * 0.1, uy * m * 0.1)); if (!ok(c)) continue;
        ix.forEach((i, k) => { z.furn[i] = c[k]; }); out.moved++; z.edited = true; return;
      }
      out.stuck++;
    });
  });
  return out;
}
/* Post-solve repair: where furniture walls a zone off, trace the cheapest way in (Dijkstra, walking through furniture at a
   high cost) and take out only the pieces standing on it. Generation time only. */
function arOpenPaths(plan) {
  let removed = 0;
  for (let it = 0; it < 4; it++) {
    const A = plan.arch, G = arGrid(plan, A.doors), seeds = G.side.entry.concat(G.side.lobby), reach = arBFS(G, seeds);
    const cut = plan.zones.filter(z => { if (z.zid === 'SPARE') return false; let n = 0, r = 0; arZoneCells(G, z, k => { if (!G.blk[k]) { n++; if (reach[k]) r++; } }); return n && r < n * 0.5; });
    if (!cut.length) break;
    const soft = { ...G, blk: G.blk.map(b => b === 2 ? 0 : b) }, dist = arDijkstra(soft, seeds, k => G.blk[k] === 2 ? 12 : 1), before = removed;
    cut.forEach(z => {
      let best = -1; arZoneCells(G, z, k => { if (!G.blk[k] && !reach[k] && isFinite(dist.dist[k]) && (best < 0 || dist.dist[k] < dist.dist[best])) best = k; });
      const hit = []; for (let k = best, g = 0; k >= 0 && g++ < 20000; k = dist.par[k]) if (G.blk[k] === 2) hit.push([G.X(k % G.nx), G.Y(Math.floor(k / G.nx))]);
      if (!hit.length) return;
      plan.zones.forEach(q => {
        if (!q.furn || !q.furn.length) return;
        const bad = new Set(), grp = new Set(); q.furn.forEach((f, i) => { if (arSolid(f.t) && hit.some(p => arPtRectDist(p, arBox(f)) < 0.21)) { bad.add(i); if (f.grp) grp.add(f.grp); } });
        if (!bad.size) return;
        const gone = q.furn.filter((f, i) => bad.has(i) || (f.grp && grp.has(f.grp))); q.furn = q.furn.filter(f => !gone.includes(f)); removed += gone.length; arRecount(q, gone);
      });
    });
    if (removed === before) break;
  }
  return removed;
}
/* Keep a zone's seat / desk count right after furniture was taken out of it */
function arRecount(z, gone) {
  const n = re => gone.filter(f => re.test(f.t)).length;
  if (z.zid === 'Z-01') z.placedN = z.furn.filter(f => f.t === 'desk').length;
  else if (z.zid === 'Z-02') z.placedN = Math.max(0, (z.placedN || 0) - n(/pod/));
  else if (z.zid === 'Z-20') z.placedN = Math.max(0, (z.placedN || 0) - 4 * n(/^locker$/));
  else if ((z.placedN || 0) > 1) z.placedN = Math.max(0, (z.placedN || 0) - gone.reduce((t, f) => t + (arIsSeat(f.t) ? 1 : boothSeats(f.t)), 0));
  z.archRepaired = (z.archRepaired || 0) + gone.length;
}

/* ---------- walls (partitions + exterior) ---------- */
function arWalls(plan, doors, glazing) {
  const lines = new Map(), key = (ax, c) => `${ax}:${Math.round(c * 100)}`;
  const add = (ax, c, s, t, kind) => { const k = key(ax, c); if (!lines.has(k)) lines.set(k, { ax, c, iv: [] }); lines.get(k).iv.push([Math.min(s, t), Math.max(s, t), kind]); };
  (plan.zones || []).forEach(z => {
    if (!z.enclosed || z.zid === 'SPARE') return; const r = z.rect;
    add('h', r.y, r.x, r.x + r.w, 'p'); add('h', r.y + r.h, r.x, r.x + r.w, 'p'); add('v', r.x, r.y, r.y + r.h, 'p'); add('v', r.x + r.w, r.y, r.y + r.h, 'p');
  });
  const cuts = new Map();
  const addCut = (ax, c, s, t) => { const k = key(ax, c); if (!cuts.has(k)) cuts.set(k, []); cuts.get(k).push([Math.min(s, t), Math.max(s, t)]); };
  doors.forEach(d => { if (d.missing) return; d.axis === 'h' ? addCut('h', d.c, d.x1, d.x2) : addCut('v', d.c, d.y1, d.y2); });
  const out = [];
  lines.forEach((L, k) => {
    const xs = uniqSorted(L.iv.flatMap(([s, t]) => [s, t]));
    for (let i = 0; i + 1 < xs.length; i++) {
      const s = xs[i], t = xs[i + 1], m = (s + t) / 2, cov = L.iv.filter(([a, b]) => m > a && m < b).length;
      if (!cov || t - s < 1e-4) continue;
      let pieces = [[s, t]];
      (cuts.get(k) || []).forEach(([a, b]) => { pieces = pieces.flatMap(([p, q]) => b <= p || a >= q ? [[p, q]] : [[p, Math.max(p, a)], [Math.min(q, b), q]].filter(([u, v]) => v - u > 1e-4)); });
      pieces.forEach(([p, q]) => out.push(L.ax === 'h' ? { x1: p, y1: L.c, x2: q, y2: L.c, kind: cov > 1 ? 'shared' : 'partition' } : { x1: L.c, y1: p, x2: L.c, y2: q, kind: cov > 1 ? 'shared' : 'partition' }));
    }
  });
  // exterior: outline minus door openings and glazing
  const edges = arEdges(plan.pts), merged = [];
  out.forEach(w => { const last = merged[merged.length - 1]; if (last && last.kind === w.kind && last.x2 === w.x1 && last.y2 === w.y1 && (last.y1 === w.y2 || last.x1 === w.x2)) { last.x2 = w.x2; last.y2 = w.y2; } else merged.push({ ...w }); });
  edges.forEach(e => {
    let iv = [[0, e.L]];
    const proj = (x, y) => (x - e.a[0]) * e.ux + (y - e.a[1]) * e.uy, offL = (x, y) => Math.abs((x - e.a[0]) * e.nx + (y - e.a[1]) * e.ny);
    const cut = (s, t) => { iv = iv.flatMap(([a, b]) => t <= a || s >= b ? [[a, b]] : [[a, Math.max(a, s)], [Math.min(b, t), b]].filter(([p, q]) => q - p > 1e-4)); };
    doors.concat(glazing || [], arMouth(plan)).forEach(d => { if (d.missing) return; if (offL(d.x1, d.y1) < 0.06 && offL(d.x2, d.y2) < 0.06) { const s = proj(d.x1, d.y1), t = proj(d.x2, d.y2); cut(Math.min(s, t), Math.max(s, t)); } });
    iv.forEach(([a, b]) => merged.push({ x1: e.a[0] + e.ux * a, y1: e.a[1] + e.uy * a, x2: e.a[0] + e.ux * b, y2: e.a[1] + e.uy * b, kind: 'exterior', edge: e.i }));
  });
  // vestibule / recess: two return walls and the inner wall either side of its door
  arFoyers(plan).forEach(r => {
    const E = plan.arch.entrance, hz = E.n[1] !== 0, inner = (hz ? E.at[1] : E.at[0]) - (hz ? E.n[1] : E.n[0]) * E.depth, h = E.width / 2, u = hz ? E.at[0] : E.at[1], a = hz ? r.x : r.y, b = hz ? r.x + r.w : r.y + r.h;
    [[a, inner, u - h, inner], [u + h, inner, b, inner], [a, inner, a, hz ? E.at[1] : E.at[0]], [b, inner, b, hz ? E.at[1] : E.at[0]]].forEach(([p, q, s, t]) => merged.push(hz ? { x1: p, y1: q, x2: s, y2: t, kind: 'entrance' } : { x1: q, y1: p, x2: t, y2: s, kind: 'entrance' }));
  });
  return merged;
}

/* ---------- deterministic furniture repair (generation time only) ---------- */
function arKeepouts(doors) { return doors.filter(d => !d.missing).flatMap(d => [...(d.clear || []), d.approach, ...(d.extra || [])].filter(Boolean).map(r => ({ ...r, door: d.id }))); }
function arRepair(plan, doors, onlyZones) {
  const keep = arKeepouts(doors), cores = plan.cores || [], cols = (plan.cols || []).map(colRect), pts = plan.pts;
  const inFloor = b => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].every(p => pip(p, pts) || onEdge(p, pts, 0.02));
  const stats = { shifted: 0, dropped: 0, byZone: {} };
  plan.zones.forEach(z => {
    if (!z.furn || !z.furn.length || z.zid === 'SPARE' || z.zid === 'CUSTOM') return;
    if (onlyZones && !onlyZones.includes(z)) return;
    const L = z.enclosed ? arGrow(z.rect, -0.05) : z.rect, kz = keep.filter(k => rectsOverlap(k, arGrow(z.rect, 0.05)));
    const units = [], byKey = new Map();
    z.furn.forEach((f, i) => { const k = f.grp ? 'g' + f.grp : 'i' + i; if (!byKey.has(k)) { byKey.set(k, units.length); units.push([]); } units[byKey.get(k)].push(f); });
    const placed = [], kept = [];
    let droppedSeats = 0, droppedDesks = 0, droppedPods = 0, droppedLockers = 0, droppedAny = 0;
    const bad = items => items.some(f => {
      const b = arBox(f);
      if (!arWithin(L, b, 0.005) || !inFloor(b)) return true;
      if (cores.some(c => arPenRect(f, c) > 0.01) || cols.some(c => arPenRect(f, c) > 0.01)) return true;
      if (kz.some(k => arPenRect(f, k) > 0.01)) return true;
      return placed.some(g => arPen(f, g) > arAllow(f.t, g.t));
    });
    units.forEach(items0 => {
      let items = items0;
      const ub = unionBox(items.map(arBox));
      if (ub.w > L.w + 1e-6 || ub.h > L.h + 1e-6) items = null;
      else {
        const dx = ub.x < L.x ? L.x - ub.x : ub.x + ub.w > L.x + L.w ? L.x + L.w - ub.x - ub.w : 0;
        const dy = ub.y < L.y ? L.y - ub.y : ub.y + ub.h > L.y + L.h ? L.y + L.h - ub.y - ub.h : 0;
        if (dx || dy) { items = items.map(f => arMove(f, dx, dy)); stats.shifted++; }
        if (bad(items)) {
          let found = null;
          const deskUnit = items.some(f => f.t === 'desk');   // workstations are never pushed into their aisles
          if (!deskUnit) for (let m = 1; m <= 6 && !found; m++) for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const cand = items.map(f => arMove(f, ux * m * 0.1, uy * m * 0.1));
            if (!bad(cand)) { found = cand; break; }
          }
          if (found) { items = found; stats.shifted++; } else items = null;
        }
      }
      if (!items) {
        droppedAny += items0.length;
        items0.forEach(f => { if (arIsSeat(f.t)) droppedSeats++; if (f.t === 'desk') droppedDesks++; if (/pod/.test(f.t)) droppedPods++; if (f.t === 'locker') droppedLockers++; });
        return;
      }
      items.forEach(f => { placed.push(f); kept.push(f); });
    });
    if (droppedAny) {
      stats.dropped += droppedAny; stats.byZone[z.uid] = droppedAny;
      if (z.zid === 'Z-01') z.placedN = kept.filter(f => f.t === 'desk').length;
      else if (z.zid === 'Z-02') z.placedN = Math.max(0, (z.placedN || 0) - droppedPods);
      else if (z.zid === 'Z-20') z.placedN = Math.max(0, (z.placedN || 0) - 4 * droppedLockers);
      else if ((z.placedN || 0) > 1) z.placedN = Math.max(0, (z.placedN || 0) - droppedSeats);
      z.archRepaired = (z.archRepaired || 0) + droppedAny;
    }
    void droppedDesks;
    z.furn = kept;
  });
  return stats;
}

/* ---------- walkability grid, reachability and egress ---------- */
function arGrid(plan, doors) {
  const bb = bbox(plan.pts); let res = 0.25;
  while ((bb.w / res + 1) * (bb.h / res + 1) > 260000) res *= 1.25;
  const nx = Math.max(1, Math.ceil(bb.w / res)), ny = Math.max(1, Math.ceil(bb.h / res)), N = nx * ny;
  const blk = new Uint8Array(N).fill(1), rid = new Int32Array(N);
  const X = i => bb.x + (i + 0.5) * res, Y = j => bb.y + (j + 0.5) * res;
  const pts = plan.pts;
  for (let j = 0; j < ny; j++) {
    const y = Y(j), xs = [];
    for (let k = 0, m = pts.length - 1; k < pts.length; m = k++) { const [xi, yi] = pts[k], [xj, yj] = pts[m]; if ((yi > y) !== (yj > y)) xs.push(xi + (y - yi) * (xj - xi) / (yj - yi)); }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil((xs[q] - bb.x) / res - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - bb.x) / res - 0.5));
      for (let i = i0; i <= i1; i++) blk[j * nx + i] = 0;
    }
  }
  const span = r => ({ i0: Math.max(0, Math.ceil((r.x - bb.x) / res - 0.5)), i1: Math.min(nx - 1, Math.floor((r.x + r.w - bb.x) / res - 0.5)), j0: Math.max(0, Math.ceil((r.y - bb.y) / res - 0.5)), j1: Math.min(ny - 1, Math.floor((r.y + r.h - bb.y) / res - 0.5)) });
  const fill = (r, fn) => { const s = span(r); for (let j = s.j0; j <= s.j1; j++) for (let i = s.i0; i <= s.i1; i++) fn(j * nx + i, i, j); };
  (plan.cores || []).forEach(c => fill(c, k => { blk[k] = 1; }));
  (plan.cols || []).forEach(c => fill(colRect(c), k => { blk[k] = 1; }));
  plan.zones.forEach((z, zi) => {
    if (z.enclosed && z.zid !== 'SPARE') fill(z.rect, k => { rid[k] = zi + 1; });
    (z.furn || []).forEach(f => { if (!arSolid(f.t)) return; const b = arGrow(arBox(f), 0.2); fill(b, (k, i, j) => { if (blk[k] === 0 && (f.sh !== 'c' || Math.hypot(X(i) - f.cx, Y(j) - f.cy) <= f.r + 0.2)) blk[k] = 2; }); });
  });
  // a vestibule is a region of its own behind two door lines; a recess is outside air
  arFoyers(plan).forEach(r => fill(r, k => { if (r.kind === 'recess') blk[k] = 1; else if (blk[k] === 0) rid[k] = 1000000; }));
  // door portals: pairs of cells either side of each opening
  const portals = new Set(), side = { entry: [], exit: [], lobby: [], balcony: {} };
  const cellOf = (x, y) => { const i = Math.floor((x - bb.x) / res), j = Math.floor((y - bb.y) / res); return i >= 0 && j >= 0 && i < nx && j < ny ? j * nx + i : -1; };
  doors.forEach(d => {
    if (d.missing) return;
    const lo = d.axis === 'h' ? d.x1 : d.y1, hi = d.axis === 'h' ? d.x2 : d.y2;
    for (let u = lo + 0.06; u <= hi - 0.06 + 1e-9; u += res * 0.5) {
      const ka = d.axis === 'h' ? cellOf(u, d.c - res * 0.5) : cellOf(d.c - res * 0.5, u), kb = d.axis === 'h' ? cellOf(u, d.c + res * 0.5) : cellOf(d.c + res * 0.5, u);
      if (ka === kb || (ka < 0 && kb < 0)) continue;
      if (ka >= 0 && kb >= 0) portals.add(ka < kb ? ka + '_' + kb : kb + '_' + ka);
      // the floor-side cell of a door that leads off the floor (entry / exit / lobby / balcony)
      const offA = ka < 0 || blk[ka] === 1, offB = kb < 0 || blk[kb] === 1;
      const fl = offA && !offB ? kb : offB && !offA ? ka : (d.kind === 'entry' || d.kind === 'service' || d.kind === 'balcony') ? ((d.out || d.n) > 0 ? ka : kb) : -1;
      if (fl < 0) continue;
      if (d.kind === 'entry') { side.entry.push(fl); side.exit.push(fl); }
      else if (d.kind === 'exit' || d.kind === 'service') { side.exit.push(fl); if (plan.floorKind === 'terrace') side.entry.push(fl); }
      else if (d.kind === 'opening' && d.coreType === 'lobby') side.lobby.push(fl);
      else if (d.kind === 'balcony') (side.balcony[d.bal] = side.balcony[d.bal] || []).push(fl);
      else if (d.kind === 'interior' && d.core != null) (side.balcony['core' + d.core] = side.balcony['core' + d.core] || []).push(fl);
    }
  });
  return { bb, res, nx, ny, N, blk, rid, portals, side, X, Y, cellOf, span };
}
function arNeighbors(G, k, fn) {
  const { nx, ny, blk, rid, portals } = G, i = k % nx, j = (k - i) / nx;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if (!di && !dj) continue;
    const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
    const m = b * nx + a; if (blk[m]) continue;
    if (rid[m] !== rid[k]) { if (di && dj) continue; if (!portals.has(k < m ? k + '_' + m : m + '_' + k)) continue; }
    else if (di && dj) { const p = j * nx + a, q = b * nx + i; if (blk[p] || blk[q] || rid[p] !== rid[k] || rid[q] !== rid[k]) continue; }
    fn(m, di && dj ? Math.SQRT2 : 1);
  }
}
function arBFS(G, seeds) {
  const seen = new Uint8Array(G.N), q = new Int32Array(G.N); let h = 0, t = 0;
  seeds.forEach(k => { if (k >= 0 && !G.blk[k] && !seen[k]) { seen[k] = 1; q[t++] = k; } });
  while (h < t) { const k = q[h++]; arNeighbors(G, k, m => { if (!seen[m]) { seen[m] = 1; q[t++] = m; } }); }
  return seen;
}
function arDijkstra(G, seeds, weight) {
  const dist = new Float64Array(G.N).fill(Infinity), par = new Int32Array(G.N).fill(-1), hk = [], hd = [];
  const push = (k, d) => { hk.push(k); hd.push(d); let c = hk.length - 1; while (c) { const p = (c - 1) >> 1; if (hd[p] <= hd[c]) break; [hk[p], hk[c]] = [hk[c], hk[p]]; [hd[p], hd[c]] = [hd[c], hd[p]]; c = p; } };
  const pop = () => { const k = hk[0], d = hd[0], lk = hk.pop(), ld = hd.pop(); if (hk.length) { hk[0] = lk; hd[0] = ld; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let s = c; if (l < hk.length && hd[l] < hd[s]) s = l; if (r < hk.length && hd[r] < hd[s]) s = r; if (s === c) break; [hk[s], hk[c]] = [hk[c], hk[s]]; [hd[s], hd[c]] = [hd[c], hd[s]]; c = s; } } return [k, d]; };
  seeds.forEach(k => { if (k >= 0 && !G.blk[k] && dist[k] > 0) { dist[k] = 0; push(k, 0); } });
  while (hk.length) {
    const [k, d] = pop(); if (d > dist[k]) continue;
    arNeighbors(G, k, (m, c) => { const nd = d + c * G.res * (weight ? weight(m) : 1); if (nd < dist[m] - 1e-6) { dist[m] = nd; par[m] = k; push(m, nd); } });
  }
  return { dist, par };
}
function arZoneCells(G, z, fn) { const s = G.span(z.rect); for (let j = s.j0; j <= s.j1; j++) for (let i = s.i0; i <= s.i1; i++) fn(j * G.nx + i, i, j); }

/* ---------- build / refresh ---------- */
function arEnsureUids(zones) {
  const seen = new Set(); let mx = 0;
  zones.forEach(z => { const m = /^z(\d+)$/.exec(z.uid || ''); if (m) mx = Math.max(mx, +m[1]); });
  zones.forEach(z => { if (!z.uid || seen.has(z.uid)) z.uid = 'z' + (++mx); seen.add(z.uid); });
}
function arCfgSlim(cfg) { return { code: cfg.code, sprinklered: cfg.sprinklered, variant: cfg.variant, repair: cfg.repair, strict: cfg.strict, balconies: cfg.balconies, windows: cfg.windows, matrix: cfg.matrix, ...(cfg.entrance && Object.keys(cfg.entrance).length ? { entrance: cfg.entrance } : {}) }; }
function arDoorValid(d, z, ctx) {
  if (!z || !z.enclosed || z.zid === 'SPARE' || d.missing) return false;
  const r = z.rect, tol = 0.02;
  let out;
  if (d.axis === 'h') {
    if (Math.abs(d.c - r.y) < tol) out = -1; else if (Math.abs(d.c - r.y - r.h) < tol) out = 1; else return false;
    if (d.a < r.x - tol || d.a + d.w > r.x + r.w + tol) return false;
  } else {
    if (Math.abs(d.c - r.x) < tol) out = -1; else if (Math.abs(d.c - r.x - r.w) < tol) out = 1; else return false;
    if (d.a < r.y - tol || d.a + d.w > r.y + r.h + tol) return false;
  }
  if (d.swing === 'in' && d.n !== -out) return false;
  const m = d.a + d.w / 2, p = d.axis === 'h' ? [m, d.c + out * 0.15] : [d.c + out * 0.15, m], k = arClassify(ctx, p[0], p[1]);
  return k.pri > 0 || (k.cat === 'room' && k.ref !== z.uid);
}
/* doors for everything: keep valid zone doors (keepZoneDoors), rebuild entry / core / balcony doors */
function arPlaceAll(plan, P, opt) {
  const A = plan.arch, ctx = arCtx(plan), env = arBalconies(plan, A.cfg);
  A.envelope = { balconies: env.list, invalidBalconies: env.bad };
  const doors = [];
  const prev = opt.keepZoneDoors ? (A.doors || []).filter(d => !d.missing) : [], mine = prev.filter(d => d.userSet);
  const rated = (d, x) => { if (d && !d.missing && x && typeof x.fireRating === 'number') d.fireRating = x.fireRating; if (d && !d.missing && x && typeof x.access === 'boolean') d.access = x.access; return d; };   // a fire rating or access control set by hand outlives the rebuild
  arEntryDoors(plan, P).forEach(d => doors.push(rated(d, prev.find(x => x.id === d.id && x.kind === d.kind))));
  arCoreDoors(plan, ctx, P, doors).forEach(d => {              // a stair / WC door moved by hand stays where it was put
    const u = mine.find(x => x.id === d.id && x.core === d.core), r = u && plan.cores[u.core];
    doors.push(u && r && arSides(r).some(s => s.axis === u.axis && Math.abs(s.c - u.c) < 0.03 && u.a >= s.a0 - 0.02 && u.a + u.w <= s.a0 + s.len + 0.02) ? arDoorGeom(u) : rated(d, prev.find(x => x.id === d.id && x.core === d.core)));
  });
  if (A.entrance && A.entrance.service) {
    const o = prev.find(d => d.kind === 'service'), ok = o && [o.a + 0.05, o.a + o.w / 2, o.a + o.w - 0.05].every(u => { const v = o.c - o.out * 0.2, k = o.axis === 'h' ? arClassify(ctx, u, v) : arClassify(ctx, v, u); return k.pri > 0.5; });
    const d = ok ? o : rated(arServiceDoor(plan, ctx, A.entrance, P), o); if (d) doors.push(d);
  }
  env.list.forEach(b => { const u = mine.find(x => x.bal === b.id), d = u && u.a >= (u.axis === 'h' ? b.rect.x : b.rect.y) - 0.02 && u.a + u.w <= (u.axis === 'h' ? b.rect.x + b.rect.w : b.rect.y + b.rect.h) + 0.02 ? arDoorGeom(u) : rated(arBalconyDoor(plan, ctx, b, P), prev.find(x => x.bal === b.id)); if (d) { doors.push(d); b.doorId = d.id; } else b.doorId = null; });
  const old = opt.keepZoneDoors ? (A.doors || []).filter(d => d.zu && d.kind !== 'balcony') : [];
  const zByUid = new Map(plan.zones.map(z => [z.uid, z]));
  old.forEach(d => {
    const z = zByUid.get(d.zu);
    if (!d.missing && z && !arDoorValid(d, z, ctx) && d.wallEdge && d.positionOffset != null) {   // the room moved or changed size: carry the door along on the same wall
      const sd = arSides(z.rect).find(s => s.side === d.wallEdge);
      if (sd && sd.len >= d.w + 0.2) Object.assign(d, { axis: sd.axis, c: sd.c, a: sd.a0 + clamp(d.positionOffset, 0.1, sd.len - d.w - 0.1), n: d.swing === 'out' ? sd.out : -sd.out });
    }
    if (arDoorValid(d, z, ctx)) { arDoorGeom(d); doors.push(d); }
  });
  plan.zones.forEach(z => {
    if (!z.enclosed || z.zid === 'SPARE') return;
    if (doors.some(d => d.zu === z.uid && d.kind !== 'balcony')) return;
    arPlaceZoneDoors(plan, ctx, z, P, doors, {}).forEach(d => doors.push(d));
  });
  A.doors = doors;
  return doors;
}
/* add doors to rooms nobody can reach (through a neighbouring room when that is the only way) */
function arFixAccess(plan, P, maxIter) {
  const A = plan.arch; let added = 0;
  for (let it = 0; it < (maxIter || 4); it++) {
    const G = arGrid(plan, A.doors), reach = arBFS(G, G.side.entry.concat(G.side.lobby));
    const reachAt = (x, y) => { const k = G.cellOf(x, y); return k >= 0 && reach[k] === 1; };
    const ctx = arCtx(plan); let changed = false;
    plan.zones.forEach(z => {
      if (!z.enclosed || z.zid === 'SPARE') return;
      let any = false, free = false; arZoneCells(G, z, k => { if (!G.blk[k]) free = true; if (reach[k]) any = true; });
      if (any || !free) return;
      let made = arPlaceZoneDoors(plan, ctx, z, P, A.doors, { reach: reachAt, note: 'added for access' });
      if (!made.length) made = arPlaceZoneDoors(plan, ctx, z, P, A.doors, { reach: reachAt, allowRoom: true, note: 'access through a neighbouring room' });
      made.slice(0, 1).forEach(d => { A.doors.push(d); added++; changed = true; });
    });
    if (!changed) break;
  }
  return added;
}
function arSig(plan, cfg) {
  return JSON.stringify([plan.pts, plan.ent, plan.cores, (plan.cols || []).length, plan.corridors, plan.zones.map(z => [z.uid, z.zid, !!z.enclosed, z.rect, z.furn]), arCfgSlim(cfg)].concat(plan.arch && plan.arch.entrance ? [plan.arch.entrance] : []));
}
/* Called by buildPlan right after furnishing. Returns the arch object (or null when disabled). */
function archPostProcess(tmp, S) {
  const cfg = archCfg(S); if (!cfg.enabled) return null;
  const plan = tmp, P = archPresetOf(cfg);
  plan.arch = { v: 1, cfg: arCfgSlim(cfg), circulation: { spine: (tmp.reserved && tmp.reserved.spine) || [], ring: (tmp.reserved && tmp.reserved.ring) || [], entryAt: (tmp.reserved && tmp.reserved.entryAt) || null, paths: [] } };
  if (tmp.reserved && tmp.reserved.entrance) { const E = plan.arch.entrance = tmp.reserved.entrance; if (tmp.reserved.entryAt && !E.fixed && !E.foyer) E.at = tmp.reserved.entryAt.slice(); }
  arEnsureUids(plan.zones);
  arPlaceAll(plan, P, { keepZoneDoors: false });
  const doRepair = cfg.repair && cfg.variant !== 'legacy';
  let rep = { shifted: 0, dropped: 0 };
  if (doRepair) rep = arRepair(plan, plan.arch.doors);
  const added = arFixAccess(plan, P, 4);
  if (doRepair && added) { const r2 = arRepair(plan, plan.arch.doors); rep.shifted += r2.shifted; rep.dropped += r2.dropped; }
  if (plan.floorKind && !doRepair) arRepair(plan, plan.arch.doors, plan.zones.filter(z => z.fill));
  if (plan.floorKind) floorDress(plan, arKeepouts(plan.arch.doors));   // ground / terrace: arrival hall, landscape and roof equipment
  if (doRepair) { const cut = arOpenPaths(plan); if (cut) { rep.dropped += cut; rep.paths = cut; } }
  plan.arch.repair = { shifted: rep.shifted, dropped: rep.dropped, accessDoors: added, applied: doRepair, ...(rep.paths ? { openedPaths: rep.paths } : {}) };
  if (plan.floorKind) { floorBackfill(plan, arKeepouts(plan.arch.doors)); plan.arch._solve = true; }
  arFinish(plan); if (plan.floorKind === 'ground') for (let k = 0; k < 3 && floorFarCourts(plan); k++) arFinish(plan);
  delete plan.arch._solve;
  return plan.arch;
}
function arFinish(plan) {
  const A = plan.arch;
  if (!A.envelope || !A.envelope.balconies) { const env = arBalconies(plan, A.cfg); A.envelope = { balconies: env.list, invalidBalconies: env.bad }; }
  arDoorSync(plan);
  A.envelope.glazing = arGlazing(plan, A.cfg, A.doors);
  A.walls = arWalls(plan, A.doors, A.envelope.glazing);
  A.circulation = Object.assign(A.circulation || {}, { graph: archCirculationGraph(plan) });
  archValidate(plan);
}
/* Re-run checks on a plan whose geometry was transformed (rotation) — no doors moved, no furniture changed. */
function archRevalidate(plan) {
  if (!plan || !plan.arch) return;
  const env = arBalconies(plan, plan.arch.cfg); plan.arch.envelope = { balconies: env.list, invalidBalconies: env.bad };
  env.list.forEach(b => { const d = (plan.arch.doors || []).find(x => x.bal === b.id); b.doorId = d ? d.id : null; });
  arFinish(plan); arSummarize(plan); plan.arch._sig = arSig(plan, plan.arch.cfg);
}
/* Keep the architectural layer in step with manual edits or legacy saved plans. Never moves or deletes furniture. */
function archRefresh(plan, S) {
  if (!plan || !plan.zones) return null;
  const cfg = archCfg(S);
  if (!cfg.enabled) { if (plan.arch) { plan.arch = null; arSummarize(plan); } return null; }
  arEnsureUids(plan.zones);
  if (plan.arch && plan.arch._sig && plan.arch._sig === arSig(plan, cfg)) return plan.arch;
  const P = archPresetOf(cfg);
  if (!plan.arch) plan.arch = { v: 1, circulation: { spine: [], ring: [], paths: [] }, repair: { applied: false, shifted: 0, dropped: 0, accessDoors: 0 } };
  plan.arch.cfg = arCfgSlim(cfg);
  arPlaceAll(plan, P, { keepZoneDoors: true });
  arFixAccess(plan, P, 3);
  plan.arch.repair = Object.assign({}, plan.arch.repair, { accessDoors: plan.arch.doors.filter(d => d.note).length });
  arFinish(plan); arSummarize(plan);
  plan.arch._sig = arSig(plan, cfg);
  return plan.arch;
}
/* rotatePlan hook: map door / circulation geometry through the same 90° turn */
function archTransform(plan, P, R, dir) {
  const A = plan.arch; if (!A) return;
  const V = dir > 0 ? (x, y) => [-y, x] : (x, y) => [y, -x];
  (A.doors || []).forEach(d => {
    if (d.missing) return;
    const p1 = P(d.x1, d.y1), p2 = P(d.x2, d.y2), nv = V(d.nx, d.ny), hz = Math.abs(p1[1] - p2[1]) < 1e-6;
    const side = d.out ? d.out * d.n : 0, hu = d.hinge ? (hz ? P(d.hinge[0], d.hinge[1])[0] : P(d.hinge[0], d.hinge[1])[1]) : null;
    d.axis = hz ? 'h' : 'v'; d.c = hz ? p1[1] : p1[0]; d.a = hz ? Math.min(p1[0], p2[0]) : Math.min(p1[1], p2[1]); d.n = Math.sign(hz ? nv[1] : nv[0]) || 1;
    if (side) d.out = side * d.n;
    if (hu != null) d.hingeEnd = Math.abs(hu - (d.a + d.w)) < Math.abs(hu - d.a) ? 1 : 0;
    if (d.extra) d.extra = d.extra.map(R);
    arDoorGeom(d);
  });
  if (A.entrance) { const E = A.entrance, n = V(E.n[0], E.n[1]); E.at = P(E.at[0], E.at[1]); E.n = n.map(v => Math.round(v) || 0); E.side = arSideOf(E.n); }
  const C = A.circulation || {};
  ['spine', 'ring'].forEach(k => { if (C[k]) C[k] = C[k].map(R); });
  if (C.entryAt) C.entryAt = P(C.entryAt[0], C.entryAt[1]);
  if (C.paths) C.paths = C.paths.map(p => ({ ...p, pts: p.pts.map(q => P(q[0], q[1])) }));
}

/* ---------- validation ---------- */
function archValidate(plan) {
  const A = plan.arch, cfg = A.cfg || {}, P = archPresetOf(cfg), MX = arMatrix(cfg);
  const errors = [], warnings = [], info = [];
  const E = (code, msg, ref, at) => errors.push({ sev: 'error', code, msg, ref: String(ref ?? ''), at });
  const W = (code, msg, ref, at) => warnings.push({ sev: 'warning', code, msg, ref: String(ref ?? ''), at });
  const I = (code, msg, ref) => info.push({ sev: 'info', code, msg, ref: String(ref ?? '') });
  const zones = plan.zones, real = zones.filter(z => z.zid !== 'SPARE'), cores = plan.cores || [], cols = (plan.cols || []).map(colRect), pts = plan.pts;
  const doors = (A.doors || []).filter(d => !d.missing), lab = z => z.label || z.zid;
  const inFloor = r => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].every(p => pip(p, pts) || onEdge(p, pts, 0.03));

  // rooms & zones
  for (let i = 0; i < real.length; i++) {
    const a = real[i];
    if (!inFloor(a.rect)) E('zone_outside', `${lab(a)} extends outside the floor outline.`, a.uid, arCenter2(a.rect));
    const c = cores.find(c => arInter(c, arGrow(a.rect, -0.05))); if (c) E('zone_in_core', `${lab(a)} overlaps the ${(EXCL[c.type] || EXCL.core).n.toLowerCase()}.`, a.uid, arCenter2(a.rect));
    for (let j = i + 1; j < real.length; j++) { const b = real[j], X = arInter(arGrow(a.rect, -0.05), b.rect); if (X) E('zone_overlap', `${lab(a)} and ${lab(b)} overlap by ${arR2(X.w)} × ${arR2(X.h)} m.`, a.uid + '/' + b.uid, arCenter2(X)); }
    (plan.corridors || []).forEach((k, ki) => { const X = arInter(arGrow(a.rect, -0.05), k); if (X) E('corridor_blocked', `${lab(a)} intrudes ${arR2(Math.min(X.w, X.h))} m into corridor ${ki + 1}.`, a.uid + '/c' + ki, arCenter2(X)); });
  }
  // ground and terrace: no blank rooms. Hard while solving; after a manual edit it is only pointed out
  if (plan.floorKind) { const blank = emptyRooms(plan); plan.emptyRoomCount = blank.length; blank.forEach(z => (A._solve ? E : W)('empty_room', `${lab(z)} has no use assigned.`, z.uid, arCenter2(z.rect))); }
  // corridors: clear width after columns
  (plan.corridors || []).forEach((k, ki) => {
    k.clear = arR2(arGaps(k, cols).clear);
    if (k.clear < P.corrMin - 1e-6) E('corridor_narrow', `Corridor ${ki + 1} has ${k.clear} m clear width; the minimum is ${P.corrMin} m.`, 'c' + ki, arCenter2(k));
    else if (P.corrPref && k.clear < P.corrPref - 1e-6) W('corridor_tight', `Corridor ${ki + 1} is ${k.clear} m clear (${P.corrPref} m preferred).`, 'c' + ki, arCenter2(k));
  });
  // doors
  (A.doors || []).filter(d => d.missing).forEach(d => {
    const c = cores[d.core]; if (!c) return;
    const msg = `No clear wall to open a ${d.kind === 'exit' ? 'fire-exit door' : d.kind === 'opening' ? 'way' : 'door'} into the ${(EXCL[c.type] || EXCL.core).n.toLowerCase()}${d.kind === 'opening' ? ' — it is boxed in by other core parts; lifts are reached through the core' : ''}.`;
    if (d.kind === 'exit') E('exit_blocked', msg, d.id, arCenter2(c)); else if (d.kind === 'opening') I('core_no_access', msg, d.id); else W('core_no_access', msg, d.id, arCenter2(c));
  });
  doors.forEach(d => {
    const mn = d.kind === 'entry' || d.kind === 'vestibule' ? P.mainDoorMin : d.kind === 'exit' || d.kind === 'service' ? P.exitDoorMin : d.kind === 'opening' ? 0 : P.doorMin;
    if (d.w < mn - 1e-6) E('door_narrow', `${arDoorName(d, plan)} is ${Math.round(d.w * 1000)} mm wide; minimum ${Math.round(mn * 1000)} mm.`, d.id, arDoorMid(d));
    (d.clear || []).forEach(r => {
      if (d.kind !== 'entry' && d.kind !== 'vestibule' && d.kind !== 'service' && d.kind !== 'balcony' && d.kind !== 'exit' && !inFloor(r)) E('door_swing_blocked', `${arDoorName(d, plan)} swings outside the floor.`, d.id, arDoorMid(d));
      if (d.kind !== 'exit' && d.kind !== 'opening' && d.core == null && cores.some(c => arInter(c, arGrow(r, -0.02)))) E('door_swing_blocked', `${arDoorName(d, plan)} swings into a core / shaft.`, d.id, arDoorMid(d));
      if (cols.some(c => arInter(c, r))) E('door_swing_blocked', `${arDoorName(d, plan)} swings into a structural column.`, d.id, arDoorMid(d));
      if (d.swing === 'out' && d.kind !== 'vestibule' && d.kind !== 'entry') (plan.corridors || []).forEach((k, ki) => { const X = arInter(k, r); if (!X) return; const left = (k.clear ?? Math.min(k.w, k.h)) - (k.w >= k.h ? X.h : X.w); if (left < P.corrMin / 2 - 1e-6) E('door_blocks_corridor', `${arDoorName(d, plan)} swings out into corridor ${ki + 1}, leaving ${arR2(left)} m while open.`, d.id, arDoorMid(d)); });
    });
  });
  for (let i = 0; i < doors.length; i++) for (let j = i + 1; j < doors.length; j++) {
    const a = doors[i], b = doors[j];
    if (a.axis === b.axis && Math.abs(a.c - b.c) < 0.03 && Math.min(a.a + a.w, b.a + b.w) - Math.max(a.a, b.a) > 0.02) E('door_overlap', `${arDoorName(a, plan)} and ${arDoorName(b, plan)} are in the same stretch of wall.`, a.id + '/' + b.id, arDoorMid(a));
    else if ((a.clear || []).some(r => (b.clear || []).some(q => arInter(arGrow(r, -0.03), q)))) W('door_swing_clash', `${arDoorName(a, plan)} and ${arDoorName(b, plan)} swing into the same space.`, a.id + '/' + b.id, arDoorMid(a));
  }
  real.filter(z => z.enclosed && !doors.some(d => d.zu === z.uid && d.kind !== 'balcony')).forEach(z => E('room_no_door', `${lab(z)} has no wall where a door can open onto a corridor or open area.`, z.uid, arCenter2(z.rect)));
  doors.filter(d => d.note === 'access through a neighbouring room').forEach(d => W('access_via_room', `${arDoorName(d, plan)} is only reachable through another room.`, d.id, arDoorMid(d)));
  doors.filter(d => d.pocket && d.pocketOK === false).forEach(d => W('door_pocket_blocked', `${arDoorName(d, plan)} has no ${arR2(d.w)} m of clear wall beside it to slide into.`, d.id, arDoorMid(d)));
  // entrance: nothing may stand in the vestibule / recess, and it has to open onto the floor
  arFoyers(plan).forEach(r => { const z = real.find(z => arInter(arGrow(z.rect, -0.03), r)); if (z) E('entrance_blocked', `${lab(z)} stands in the entrance ${r.kind}.`, z.uid, arCenter2(r)); if (!arRectInside(r, pts) || cores.some(c => arInter(c, r))) E('entrance_blocked', `The entrance ${r.kind} does not fit between the facade and the core.`, 'entry', arCenter2(r)); });
  if (A.entrance && A.entrance.service && !doors.some(d => d.kind === 'service')) W('service_door_missing', 'No stretch of facade is free for the separate service door.', 'entry-service');
  const ent = doors.find(d => d.kind === 'entry'), entIn = doors.find(d => d.kind === 'vestibule') || ent;
  // approach: a room or hall that can only be entered from one open side, with no corridor along it
  const actx = arCtx(plan); A.access = {};
  real.filter(z => z.enclosed).forEach(z => { const ap = archApproach(actx, z); A.access[z.uid] = { corridor: ap.corridor, approaches: ap.approaches, ok: ap.ok }; if (!ap.ok) W('one_sided_access', `${lab(z)} can only be approached from one side and has no corridor along it.`, z.uid, arCenter2(z.rect)); });
  if (ent) { const bz = (A.envelope.balconies || []).find(x => arInter(arGrow(x.rect, 0.05), arGrow({ x: Math.min(ent.x1, ent.x2), y: Math.min(ent.y1, ent.y2), w: Math.abs(ent.x2 - ent.x1), h: Math.abs(ent.y2 - ent.y1) }, 0.02)) && ent.kind === 'entry'); if (bz) W('balcony_at_entrance', `Balcony ${bz.id} covers the main entrance.`, bz.id, arCenter2(bz.rect)); }
  if (entIn) { const m = arDoorMid(entIn), iv = entIn.out ? [entIn.axis === 'v' ? -entIn.out : 0, entIn.axis === 'h' ? -entIn.out : 0] : [-entIn.nx, -entIn.ny], q = [m[0] + iv[0] * 0.3, m[1] + iv[1] * 0.3], k = arClassify(arCtx(plan), q[0], q[1]); if (k.cat === 'core' || k.cat === 'col') E('entry_blocked', 'The main entrance opens straight into a core / column.', 'entry', m); else if (k.cat === 'room') W('entry_into_room', 'The main entrance opens into an enclosed room rather than a corridor or open area.', 'entry', m); }
  // furniture: on walls, in door swings, colliding
  const keep = arKeepouts(doors);
  real.forEach(z => {
    const L = z.enclosed ? arGrow(z.rect, -0.03) : arGrow(z.rect, 0.02); let wall = 0, swing = 0, coll = 0, inCore = 0; const items = z.furn || [];
    items.forEach((f, i) => {
      const b = arBox(f);
      if (!arWithin(L, b, 0.01) || !inFloor(b)) wall++;
      if (cores.some(c => arPenRect(f, c) > 0.02)) inCore++;
      if (keep.some(k => arPenRect(f, k) > 0.02)) swing++;
      for (let j = i + 1; j < items.length; j++) { const g = items[j]; if (f.grp && f.grp === g.grp) continue; if (arPen(f, g) > arAllow(f.t, g.t) + 0.01) coll++; }
    });
    if (wall) E('furn_on_wall', `${wall} furniture item${wall > 1 ? 's' : ''} in ${lab(z)} cross${wall > 1 ? '' : 'es'} a wall or the room boundary.`, z.uid, arCenter2(z.rect));
    if (inCore) E('furn_in_core', `${inCore} furniture item${inCore > 1 ? 's' : ''} in ${lab(z)} overlap a core.`, z.uid, arCenter2(z.rect));
    if (swing) E('furn_in_door_swing', `${swing} furniture item${swing > 1 ? 's' : ''} in ${lab(z)} block a door swing or door landing.`, z.uid, arCenter2(z.rect));
    if (coll) W('furn_collision', `${coll} pair${coll > 1 ? 's' : ''} of furniture overlap in ${lab(z)}.`, z.uid, arCenter2(z.rect));
  });
  // chair pull-back at workstations, and clearance round meeting tables
  real.forEach(z => {
    const items = z.furn || []; let bad = 0, tight = 0;
    const own = ((MX.zones && MX.zones[z.zid] || {}).clearance_mm || 0) / 1000, pullBack = Math.max(P.pullBack, own), tableClear = Math.max(P.tableClear, own);   // optional clearance column of the requirements matrix
    const seats = items.filter(f => arIsSeat(f.t) && f.sh === 'c');
    items.forEach(f => {
      if (!AR_DESKS.test(f.t) || f.sh === 'c') return;
      let ch = null, bd = 1.1; seats.forEach(s => { const d = arPtRectDist([s.cx, s.cy], f); if (d < bd) { bd = d; ch = s; } }); if (!ch) return;
      const dx = ch.cx - (f.x + f.w / 2), dy = ch.cy - (f.y + f.h / 2), hzc = Math.abs(dx) * f.h > Math.abs(dy) * f.w;
      const pb = pullBack, r = hzc ? (dx > 0 ? { x: f.x + f.w, y: f.y, w: pb, h: f.h } : { x: f.x - pb, y: f.y, w: pb, h: f.h }) : (dy > 0 ? { x: f.x, y: f.y + f.h, w: f.w, h: pb } : { x: f.x, y: f.y - pb, w: f.w, h: pb });
      const rr = arGrow(r, -0.02), lim = z.enclosed ? z.rect : arGrow(z.rect, 0.6);
      const blocked = !arWithin(lim, rr, 0.01) || cores.some(c => arInter(c, rr)) || cols.some(c => arInter(c, rr)) || items.some(g => g !== f && g !== ch && arSolid(g.t) && !(f.grp && g.grp === f.grp) && !arOnDesk(g.t) && arPenRect(g, rr) > 0.02);
      if (blocked) bad++;
    });
    if (bad) W('pullback', `${bad} workstation${bad > 1 ? 's' : ''} in ${lab(z)} ${bad > 1 ? 'have' : 'has'} less than ${pullBack} m chair pull-back.`, z.uid, arCenter2(z.rect));
    if (z.enclosed && ['Z-06', 'Z-07', 'Z-08', 'Z-09'].includes(z.zid)) items.forEach(f => {
      if (!AR_TABLES.test(f.t)) return; const b = arBox(f), r = z.rect;
      const g = Math.min(b.x - r.x, r.x + r.w - b.x - b.w, b.y - r.y, r.y + r.h - b.y - b.h); if (g < tableClear - 1e-6) tight++;
    });
    if (tight) W('table_clearance', `${tight > 1 ? `${tight} tables in ${lab(z)} are` : `The table in ${lab(z)} is`} closer than ${tableClear} m to a wall — tight to pull chairs back.`, z.uid, arCenter2(z.rect));
  });
  // reachability and egress on the walkability grid
  const G = arGrid(plan, A.doors || []), seeds = G.side.entry.concat(G.side.lobby), reach = arBFS(G, seeds), dj = arDijkstra(G, G.side.exit);
  if (!seeds.length) E('no_entry', plan.floorKind === 'terrace' ? 'No stair or lift lobby opens onto the terrace.' : 'No walkable cell inside the main entrance — the entrance is blocked.', 'entry', plan.ent);
  const exits = doors.filter(d => d.kind === 'exit' || d.kind === 'service').length + (ent ? 1 : 0);
  if (!G.side.exit.length) E('no_exit', 'The floor has no usable exit (no stair door and no clear main entrance).', 'exit');
  else if (exits < P.minExits) E('exits_insufficient', `${exits} exit${exits > 1 ? 's' : ''} found; the ${CODE_PRESETS[cfg.code || 'lenient'].label} preset asks for ${P.minExits}.`, 'exit');
  const tMax = P.travelMax ? P.travelMax * (cfg.sprinklered ? P.sprinklerFactor : 1) : null;
  let worst = { d: 0, z: null, k: -1 };
  const zr = {};
  real.forEach(z => {
    let n = 0, r = 0, mx = 0, mk = -1, noEg = 0;
    arZoneCells(G, z, k => { if (G.blk[k]) return; n++; if (!reach[k]) return; r++; const d = dj.dist[k]; if (!isFinite(d)) { noEg++; return; } if (d > mx) { mx = d; mk = k; } });
    zr[z.uid] = { cells: n, reached: r, travel: arR2(mx) };
    if (!n) { W('zone_choked', `${lab(z)} is completely filled with furniture — no standing space.`, z.uid, arCenter2(z.rect)); return; }
    if (!r) { E(z.enclosed ? 'unreachable' : 'trapped_open', `${lab(z)} cannot be reached from the entrance${z.enclosed ? ' — it needs a door onto circulation' : ' — it is boxed in'}.`, z.uid, arCenter2(z.rect)); return; }
    if (r < n * 0.5 && !z.enclosed && z.zid !== 'Z-01') W('partly_unreachable', `Part of ${lab(z)} is cut off by furniture.`, z.uid, arCenter2(z.rect));
    if (noEg && r === noEg) E('no_egress_path', `${lab(z)} has no path to an exit.`, z.uid, arCenter2(z.rect));
    if (mx > worst.d) worst = { d: mx, z, k: mk };
    if (tMax && mx > tMax + 1e-6) (z.role === 'landscape' ? W : E)('travel_distance', `Travel distance from ${lab(z)} to the nearest exit is ${arR2(mx)} m; the limit is ${arR2(tMax)} m.`, z.uid, arCenter2(z.rect));
    else if (P.travelWarn && mx > P.travelWarn) W('travel_distance', `Travel distance from ${lab(z)} to the nearest exit is ${arR2(mx)} m (over ${P.travelWarn} m).`, z.uid, arCenter2(z.rect));
  });
  (A.envelope.balconies || []).forEach(b => {
    const cells = G.side.balcony[b.id] || [];
    if (!b.doorId) E('balcony_no_access', `Balcony ${b.id} has no wall stretch that opens onto usable floor — it sits behind a core or column.`, b.id, arCenter2(b.rect));
    else if (!cells.some(k => reach[k])) E('balcony_no_access', `Balcony ${b.id} cannot be reached from the entrance.`, b.id, arCenter2(b.rect));
  });
  doors.filter(d => d.kind === 'interior' && d.core != null).forEach(d => { const cells = G.side.balcony['core' + d.core] || []; if (cells.length && !cells.some(k => reach[k])) W('core_no_access', `${arDoorName(d, plan)} cannot be reached from the entrance.`, d.id, arDoorMid(d)); });
  // egress path polyline for the worst room (CIRCULATION layer)
  const paths = [];
  if (worst.k >= 0) { const p = []; let k = worst.k, g = 0; while (k >= 0 && g++ < 20000) { p.push([G.X(k % G.nx), G.Y(Math.floor(k / G.nx))]); k = dj.par[k]; } paths.push({ kind: 'egress', from: worst.z.uid, length: arR2(worst.d), pts: arSimplify(p) }); }
  A.circulation = Object.assign(A.circulation || {}, { paths });
  // balconies
  (A.envelope.invalidBalconies || []).forEach(b => E(b.code, b.msg, b.id));
  const bl = A.envelope.balconies || [];
  bl.forEach((b, i) => {
    const r = arGrow(b.rect, -0.06); let inside = false;
    for (let x = r.x; x <= r.x + r.w + 1e-9 && !inside; x += Math.max(0.1, r.w / 12)) for (let y = r.y; y <= r.y + r.h + 1e-9; y += Math.max(0.1, r.h / 12)) if (pip([x, y], pts)) { inside = true; break; }
    if (inside) E('balcony_overlaps_building', `Balcony ${b.id} would project into another part of the building.`, b.id, arCenter2(b.rect));
    bl.slice(i + 1).forEach(o => { if (arInter(arGrow(b.rect, -0.02), o.rect)) E('balcony_overlap', `Balconies ${b.id} and ${o.id} overlap.`, b.id + '/' + o.id, arCenter2(b.rect)); });
    if (b.depth < P.balconyMinDepth - 1e-6) W('balcony_shallow', `Balcony ${b.id} is ${arR2(b.depth)} m deep (${P.balconyMinDepth} m minimum usable depth).`, b.id, arCenter2(b.rect));
    if (P.railMin && b.railH < P.railMin - 1e-6) E('balcony_rail_low', `Balcony ${b.id} ${b.rail} is ${b.railH} m high; minimum ${P.railMin} m.`, b.id, arCenter2(b.rect));
  });
  // adjacency, entry distance and matrix footprints
  const zp = typeof ZONE_PLANNING !== 'undefined' ? ZONE_PLANNING : {}, entPt = plan.ent;
  let nearOK = 0, nearAll = 0;
  real.forEach(z => {
    const rule = zp[z.zid]; if (!rule) return;
    (rule.avoid || []).forEach(o => real.filter(q => q.zid === o).forEach(q => { if (arShared(z.rect, q.rect) >= 1.0 && z.uid < q.uid) W('adjacency_conflict', `${lab(z)} shares a wall with ${lab(q)}; the planning rules keep these apart.`, z.uid + '/' + q.uid, arCenter2(z.rect)); }));
    (rule.near || []).forEach(o => { const others = real.filter(q => q.zid === o); if (!others.length) return; nearAll++; if (others.some(q => arRectDist(z.rect, q.rect) <= 6)) nearOK++; });
    if (rule.entryMax && entPt && arPtRectDist(entPt, z.rect) > rule.entryMax) W('far_from_entry', `${lab(z)} is ${arR2(arPtRectDist(entPt, z.rect))} m from the entrance (${rule.entryMax} m or less preferred).`, z.uid, arCenter2(z.rect));
  });
  if (nearAll) I('adjacency_score', `${nearOK} of ${nearAll} preferred adjacencies are within 6 m.`, 'adj');
  const rng = (zid, key) => { const r = MX.zones && MX.zones[zid] && MX.zones[zid].dims_mm && MX.zones[zid].dims_mm[key]; return r && r[0]; };
  const sw = rng('Z-01', 'seatWidth'), dw = plan.P && plan.P.deskW;
  if (sw && dw && (dw * 1000 < sw.min - 1 || dw * 1000 > sw.max + 1)) W('matrix_desk_width', `Workstation width ${Math.round(dw * 1000)} mm is outside the matrix range ${sw.min}–${sw.max} mm per seat (Z-01).`, 'Z-01');
  [['Z-03', 'xdesk'], ['Z-04', 'ddesk'], ['Z-05', 'mdesk']].forEach(([zid, t]) => {
    const r = rng(zid, 'deskWidth'); if (!r) return;
    const small = real.filter(z => z.zid === zid).flatMap(z => (z.furn || []).filter(f => f.t === t && Math.max(f.w, f.h) * 1000 < r.min - 1));
    if (small.length) I('matrix_footprint', `${small.length} ${(FURN[t] || { n: t }).n} below the matrix ${r.min}–${r.max} mm desk width (${zid}) — the room is too narrow for the full desk.`, zid);
  });
  const rd = MX.zones && MX.zones['Z-08'] && (MX.zones['Z-08'].dims_mm.roundDia || [])[0];
  if (rd) { const n = real.filter(z => z.zid === 'Z-08').flatMap(z => (z.furn || []).filter(f => f.t === 'mtable' && f.sh === 'c' && f.r * 2000 < rd.min - 1)).length; if (n) I('matrix_footprint', `${n} round meeting table${n > 1 ? 's are' : ' is'} under the matrix ${rd.min} mm diameter (Z-08).`, 'Z-08'); }

  A.reach = zr;
  A.diag = { ok: !errors.length, preset: cfg.code || 'lenient', errors, warnings, info, counts: { errors: errors.length, warnings: warnings.length, info: info.length } };
  A.metrics = archMetrics(plan, { worst, exits, tMax });
  return A.diag;
}
const arCenter2 = r => [arR2(r.x + r.w / 2), arR2(r.y + r.h / 2)];
const arDoorMid = d => [arR2((d.x1 + d.x2) / 2), arR2((d.y1 + d.y2) / 2)];
function arDoorName(d, plan) {
  if (d.kind === 'entry') return 'The main entrance door';
  if (d.kind === 'vestibule') return 'The inner vestibule door';
  if (d.kind === 'service') return 'The service entrance door';
  if (d.kind === 'balcony') return `The door to balcony ${d.bal}`;
  if (d.core != null) { const c = (plan.cores || [])[d.core]; return `The ${d.kind === 'exit' ? 'fire-exit door' : d.kind === 'opening' ? 'opening' : 'door'} of the ${c ? (EXCL[c.type] || EXCL.core).n.toLowerCase() : 'core'}`; }
  const z = (plan.zones || []).find(q => q.uid === d.zu);
  return `The door of ${z ? z.label : 'a room'}`;
}
function arSimplify(p) {
  if (p.length < 3) return p.map(q => [arR2(q[0]), arR2(q[1])]);
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) { const a = out[out.length - 1], b = p[i], c = p[i + 1]; if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-6) out.push(b); }
  out.push(p[p.length - 1]); return out.map(q => [arR2(q[0]), arR2(q[1])]);
}

/* ---------- metrics payload ---------- */
function archMetrics(plan, x) {
  const A = plan.arch, cfg = A.cfg || {}, MX = arMatrix(cfg), area = (plan.prog && plan.prog.area) || areaStatsFromPlan(plan);
  const real = plan.zones.filter(z => z.zid !== 'SPARE'), spare = plan.zones.filter(z => z.zid === 'SPARE');
  const sumA = l => l.reduce((s, z) => s + z.rect.w * z.rect.h, 0);
  const primary = (plan.corridors || []).reduce((s, k) => s + k.w * k.h, 0);
  const P = plan.P || {}, perDesk = (P.deskW || 1.2) * ((P.deskD || 0.6) + 0.75);
  const secondary = real.filter(z => z.zid === 'Z-01').reduce((s, z) => s + Math.max(0, z.rect.w * z.rect.h - (z.placedN || 0) * perDesk), 0);
  const balA = (A.envelope.balconies || []).reduce((s, b) => s + b.area, 0);
  const seat = ids => real.filter(z => ids.includes(z.zid)).reduce((s, z) => s + (z.placedN || 0), 0);
  const items = real.flatMap(z => z.furn || []), byGroup = {};
  items.forEach(f => { const g = arGrp(f.t); byGroup[g] = (byGroup[g] || 0) + 1; });
  const pd = { total: 0, byZone: {}, orientation: {} }, zp = typeof ZONE_PLANNING !== 'undefined' ? ZONE_PLANNING : {};
  real.forEach(z => {
    const rule = zp[z.zid] && zp[z.zid].pd; if (!rule) return;
    let n = 0; (z.furn || []).forEach(f => { if (rule[f.t]) n += rule[f.t]; }); n = Math.ceil(n);
    if (!n) return; pd.total += n; pd.byZone[z.zid] = (pd.byZone[z.zid] || 0) + n;
    const m = MX.zones && MX.zones[z.zid]; if (m) pd.orientation[z.zid] = m.power.orientation;
  });
  const doors = (A.doors || []).filter(d => !d.missing), byKind = {}; doors.forEach(d => byKind[d.kind] = (byKind[d.kind] || 0) + 1);
  const desks = plan.zones.filter(z => z.zid === 'Z-01').reduce((s, z) => s + (z.placedN || 0), 0);
  const seats = { desks, meeting: seat(['Z-06', 'Z-07', 'Z-08', 'Z-09']), training: seat(['Z-12']), cafe: seat(['Z-13']), lounge: seat(['Z-10', 'Z-11', 'Z-15']), waiting: seat(['Z-17']) };
  seats.total = Object.values(seats).reduce((s, v) => s + v, 0);
  const usable = area.usable || 0, pct = v => usable ? Math.round(v / usable * 1000) / 10 : 0;
  let boqLines = [];
  try { boqLines = typeof boq === 'function' ? boq(plan) : []; } catch (e) { boqLines = []; }
  return {
    gross_m2: arR2(area.gross || 0), exclusions_m2: arR2((area.exclTotal || 0) + (area.colTotal || 0)), usable_m2: arR2(usable),
    net_usable_m2: arR2(Math.max(0, usable - primary)), zones_m2: arR2(sumA(real)), spare_m2: arR2(sumA(spare)),
    circulation: { primary_m2: arR2(primary), secondary_m2: arR2(secondary), total_m2: arR2(primary + secondary), pct_of_usable: pct(primary + secondary), primary_pct: pct(primary) },
    balcony: { count: (A.envelope.balconies || []).length, m2: arR2(balA), pct_of_gross: area.gross ? Math.round(balA / area.gross * 1000) / 10 : 0 },
    seats, capacity: { headcount: plan.prog && plan.prog.P ? plan.prog.P.hc : null, desks_required: plan.desksReq ?? null, desks_placed: desks, seats_per_person: plan.prog && plan.prog.P ? Math.round(seats.total / plan.prog.P.hc * 100) / 100 : null },
    furniture: { items: items.length, by_group: byGroup, boq_lines: boqLines.length, boq_qty: boqLines.reduce((s, l) => s + l.qty, 0) },
    power_data: pd, doors: { total: doors.length, by_kind: byKind },
    egress: { exits: x.exits, max_travel_m: arR2(x.worst.d), worst_zone: x.worst.z ? x.worst.z.label : null, limit_m: x.tMax }
  };
}
function areaStatsFromPlan(plan) { const g = polyArea(plan.pts), ex = (plan.cores || []).reduce((s, c) => s + c.w * c.h, 0); return { gross: g, exclTotal: ex, colTotal: 0, usable: g - ex }; }

/* ---------- notes shown in the existing Step 5 "Notes" box ---------- */
function arSummarize(plan) {
  const old = plan.archLines || [];
  plan.warnings = (plan.warnings || []).filter(w => !old.includes(w));
  const lines = [];
  const A = plan.arch;
  if (A && A.diag) {
    const { errors, warnings } = A.diag;
    if (errors.length) {
      lines.push(`Architecture check: ${errors.length} issue${errors.length > 1 ? 's' : ''} to resolve${warnings.length ? `, ${warnings.length} warning${warnings.length > 1 ? 's' : ''}` : ''}.`);
      const seen = new Set();
      errors.forEach(e => { if (seen.has(e.code) || lines.length >= 4) return; seen.add(e.code); const n = errors.filter(x => x.code === e.code).length; lines.push(e.msg + (n > 1 ? ` (+${n - 1} similar)` : '')); });
    } else if (warnings.length) {
      const order = ['travel_distance', 'corridor_tight', 'door_swing_clash', 'access_via_room', 'balcony_shallow', 'core_no_access', 'pullback', 'table_clearance', 'furn_collision', 'matrix_desk_width', 'partly_unreachable', 'far_from_entry', 'adjacency_conflict'];
      const w = order.map(c => warnings.find(x => x.code === c)).find(Boolean) || warnings[0];
      lines.push(`Architecture check passed (doors, circulation, egress) with ${warnings.length} warning${warnings.length > 1 ? 's' : ''} — e.g. ${w.msg.replace(/\.$/, '')}.`);
    }
    if (A.repair && A.repair.applied && A.repair.dropped) lines.push(`${A.repair.dropped} furniture item${A.repair.dropped > 1 ? 's were' : ' was'} removed or moved off walls and door swings.`);
  }
  plan.archLines = lines; plan.warnings = plan.warnings.concat(lines);
}

/* ---------- layout variants ---------- */
function buildPlanVariants(S, names) {
  names = names && names.length ? names : (typeof OPTION_VARIANTS !== 'undefined' ? OPTION_VARIANTS : ['balanced', 'density', 'collab']);
  return names.filter(v => LAYOUT_VARIANTS[v]).map(v => {
    const s2 = JSON.parse(JSON.stringify(S)); s2.arch = Object.assign({}, s2.arch, { variant: v });
    const plan = buildPlan(s2);
    return { variant: v, label: LAYOUT_VARIANTS[v].label, plan, metrics: plan.arch ? plan.arch.metrics : null, diag: plan.arch ? plan.arch.diag.counts : null };
  });
}

/* ---------- validated geometric patches (assistant / API) ---------- */
const archErrorKeys = plan => plan && plan.arch && plan.arch.diag ? plan.arch.diag.errors.map(e => e.code + '|' + e.ref) : [];
/* Run fn (which edits the plan); report hard errors it introduced. The caller decides whether to roll back. */
function archGate(plan, S, fn) {
  archRefresh(plan, S);
  const before = new Set(archErrorKeys(plan));
  const out = fn();
  if (plan.arch) plan.arch._sig = null;
  archRefresh(plan, S);
  const added = plan.arch ? plan.arch.diag.errors.filter(e => !before.has(e.code + '|' + e.ref)) : [];
  return { out, added };
}
/* zones that a grown corridor rect `nr` eats into: each must be cut from one side and stay above its minimum size */
function arCutZones(zones, nr, hz) {
  let cost = 0, ok = true; const cuts = [];
  zones.forEach(z => {
    const X = arInter(z.rect, nr); if (!X || !ok) return;
    const r = { ...z.rect };
    if (hz) { if (X.y <= r.y + 1e-6) { r.h -= X.y + X.h - r.y; r.y = X.y + X.h; } else if (X.y + X.h >= r.y + r.h - 1e-6) r.h = X.y - r.y; else ok = false; }
    else { if (X.x <= r.x + 1e-6) { r.w -= X.x + X.w - r.x; r.x = X.x + X.w; } else if (X.x + X.w >= r.x + r.w - 1e-6) r.w = X.x - r.x; else ok = false; }
    const minS = z.zid === 'SPARE' ? 0 : z.enclosed ? 2.4 : 1.2;
    if (Math.min(r.w, r.h) < minS - 1e-6) { if (z.zid === 'SPARE') { cuts.push([z, null]); cost += 2 * z.rect.w * z.rect.h; return; } ok = false; return; }
    cost += (z.enclosed ? 3 : 1) * X.w * X.h; cuts.push([z, r]);
  });
  return { ok, cost, cuts };
}
const arGaps = (k, colR) => {
  const hz = k.w >= k.h, c0 = hz ? k.y : k.x, c1 = hz ? k.y + k.h : k.x + k.w;
  let gaps = [[c0, c1]];
  colR.forEach(c => { if (!arInter(c, k)) return; const s = hz ? c.y : c.x, t = hz ? c.y + c.h : c.x + c.w; gaps = gaps.flatMap(([p, q]) => t <= p || s >= q ? [[p, q]] : [[p, Math.max(p, s)], [Math.min(q, t), q]].filter(([u, v]) => v - u > 1e-4)); });
  return { hz, c0, c1, gaps, clear: gaps.reduce((m, [p, q]) => Math.max(m, q - p), 0) };
};
/* Packing-time pass (before furnishing): grow corridors that a column pinches below C on the side that frees a full C passage. */
function archRelieveCorridors(corridors, zones, pts, cores, cols, C) {
  const colR = (cols || []).map(colRect); let n = 0;
  if (!colR.length) return 0;
  corridors.forEach((k, ki) => {
    const g = arGaps(k, colR); if (g.clear >= C - 1e-6) return;
    const gLo = g.gaps.length && Math.abs(g.gaps[0][0] - g.c0) < 1e-6 ? g.gaps[0][1] - g.gaps[0][0] : 0;
    const gHi = g.gaps.length && Math.abs(g.gaps[g.gaps.length - 1][1] - g.c1) < 1e-6 ? g.gaps[g.gaps.length - 1][1] - g.gaps[g.gaps.length - 1][0] : 0;
    let best = null;
    [['lo', C - gLo], ['hi', C - gHi]].forEach(([side, ext]) => {
      if (ext <= 0 || ext > 2 * C) return;
      const nr = g.hz ? (side === 'lo' ? { x: k.x, y: k.y - ext, w: k.w, h: k.h + ext } : { x: k.x, y: k.y, w: k.w, h: k.h + ext })
                      : (side === 'lo' ? { x: k.x - ext, y: k.y, w: k.w + ext, h: k.h } : { x: k.x, y: k.y, w: k.w + ext, h: k.h });
      const inside = [0.02, 0.5, 0.98].every(fx => [0.02, 0.5, 0.98].every(fy => pip([nr.x + nr.w * fx, nr.y + nr.h * fy], pts)));
      if (!inside || cores.some(c => arInter(c, nr)) || arGaps(nr, colR).clear < C - 1e-6) return;
      const cut = arCutZones(zones, nr, g.hz); if (!cut.ok) return;
      if (!best || cut.cost < best.cost - 1e-9) best = { nr, ...cut };
    });
    if (!best) return;
    corridors[ki] = best.nr; n++;
    best.cuts.forEach(([z, r]) => { if (r) z.rect = r; else zones.splice(zones.indexOf(z), 1); });
  });
  return n;
}
/* Packing-time pass (before furnishing): open zones / corridors that are cut off from the entrance network by a
   single row of rooms get a corridor-width link cut through the cheapest separating room. Returns links made. */
function archLinkComponents(zones, corridors, pts, ent, entryAt, C) {
  const tol = 0.03, made = [];
  const sideSpan = (r, n, side) => {
    if (side === 'N' && Math.abs(n.y + n.h - r.y) < tol) return [Math.max(r.x, n.x), Math.min(r.x + r.w, n.x + n.w)];
    if (side === 'S' && Math.abs(n.y - (r.y + r.h)) < tol) return [Math.max(r.x, n.x), Math.min(r.x + r.w, n.x + n.w)];
    if (side === 'W' && Math.abs(n.x + n.w - r.x) < tol) return [Math.max(r.y, n.y), Math.min(r.y + r.h, n.y + n.h)];
    if (side === 'E' && Math.abs(n.x - (r.x + r.w)) < tol) return [Math.max(r.y, n.y), Math.min(r.y + r.h, n.y + n.h)];
    return null;
  };
  const join = Math.min(0.9, C) - 0.02;                      // a link of exactly the minimum width still counts as joined
  for (let iter = 0; iter < 12; iter++) {
    const nodes = corridors.map(r => ({ r, corr: true })).concat(zones.filter(z => !z.enclosed).map(z => ({ r: z.rect, z })));
    const n = nodes.length, par = nodes.map((_, i) => i), f = i => par[i] === i ? i : (par[i] = f(par[i]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (arShared(nodes[i].r, nodes[j].r, tol) >= join || arInter(nodes[i].r, nodes[j].r)) par[f(i)] = f(j);
    const e0 = entryAt || ent, inPt = e0 ? nodes.findIndex(q => arPtRectDist(e0, q.r) < 0.35) : -1;
    if (inPt < 0) return made;
    const main = f(inPt), comps = {};
    nodes.forEach((q, i) => { const c = f(i); if (c !== main) (comps[c] = comps[c] || []).push(q); });
    let best = null;
    Object.values(comps).forEach(K => {
      if (K.reduce((t, q) => t + q.r.w * q.r.h, 0) < 4) return;
      zones.forEach(R => {
        if (!R.enclosed || R.zid === 'SPARE') return;
        const r = R.rect;
        [['N', 'S'], ['S', 'N'], ['W', 'E'], ['E', 'W']].forEach(([sk, sm]) => {
          K.forEach(kq => {
            const a = sideSpan(r, kq.r, sk); if (!a || a[1] - a[0] < C) return;
            nodes.forEach((mq, mi) => {
              if (f(mi) !== main) return;
              const b = sideSpan(r, mq.r, sm); if (!b) return;
              const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]); if (hi - lo < C - 1e-6) return;
              const hz = sk === 'N' || sk === 'S', s0 = hz ? r.x : r.y, s1 = hz ? r.x + r.w : r.y + r.h;
              let at = null;
              if (lo <= s0 + 1e-6) at = s0; else if (hi >= s1 - 1e-6) at = s1 - C;
              if (at === null) return;
              const rest = (s1 - s0) - C; if (rest < 2.4 - 1e-6) return;
              const link = hz ? { x: at, y: r.y, w: C, h: r.h } : { x: r.x, y: at, w: r.w, h: C };
              const nr = hz ? (at === s0 ? { ...r, x: r.x + C, w: r.w - C } : { ...r, w: r.w - C }) : (at === s0 ? { ...r, y: r.y + C, h: r.h - C } : { ...r, h: r.h - C });
              const cost = C * (hz ? r.h : r.w) + (e0 ? arPtRectDist(e0, link) * 0.01 : 0);
              if (!best || cost < best.cost - 1e-9) best = { cost, R, link, nr };
            });
          });
        });
      });
    });
    if (!best) return made;
    best.R.rect = best.nr; corridors.push(best.link); made.push(best.link);
  }
  return made;
}
function arCorridorWiden(plan, i, width) {
  const k = plan.corridors[i]; if (!k) throw new Error(`No corridor ${i}`);
  const hz = k.w >= k.h, cur = hz ? k.h : k.w, delta = width - cur;
  if (!(delta > 1e-6)) throw new Error(`Corridor ${i} is already ${arR2(cur)} m wide.`);
  const opts = [[delta, 0], [0, delta], [delta / 2, delta / 2]].map(([lo, hi]) => hz ? { x: k.x, y: k.y - lo, w: k.w, h: k.h + lo + hi } : { x: k.x - lo, y: k.y, w: k.w + lo + hi, h: k.h });
  let best = null;
  opts.forEach(nr => {
    const corners = [[nr.x + 0.01, nr.y + 0.01], [nr.x + nr.w - 0.01, nr.y + 0.01], [nr.x + nr.w - 0.01, nr.y + nr.h - 0.01], [nr.x + 0.01, nr.y + nr.h - 0.01]];
    if (!corners.every(p => pip(p, plan.pts)) || (plan.cores || []).some(c => arInter(c, nr))) return;
    const cut = arCutZones(plan.zones, nr, hz);
    if (cut.ok && (!best || cut.cost < best.cost - 1e-9)) best = { nr, ...cut };
  });
  if (!best) throw new Error(`Corridor ${i} cannot widen to ${width} m without crossing a core, the outline, or shrinking a room below its minimum.`);
  plan.corridors[i] = best.nr;
  const touched = [];
  best.cuts.forEach(([z, r]) => {
    if (!r) { plan.zones.splice(plan.zones.indexOf(z), 1); return; }
    z.rect = r; z.edited = true;
    if (z.zid !== 'SPARE' && z.zid !== 'CUSTOM') { if (z.zid === 'Z-01') z.n = z.placedN || z.n; delete z.hz; furnish(z, plan.P, plan.cols, plan.corridors); touched.push(z); }
  });
  return touched;
}
const AR_PATCH = {
  widen_corridor: (plan, S, op) => ({ zones: arCorridorWiden(plan, Math.round(+op.corridor), +op.width) }),
  shift_zone: (plan, S, op) => {
    const z = plan.zones[Math.round(+op.zone)]; if (!z) throw new Error(`No zone ${op.zone}`);
    const dx = +op.dx || 0, dy = +op.dy || 0;
    z.rect = { ...z.rect, x: z.rect.x + dx, y: z.rect.y + dy }; z.furn = (z.furn || []).map(f => arMove(f, dx, dy)); z.edited = true;
    return { zone: z.label };
  },
  /* door orientation (inspector / assistant): change it, then move furniture that is now in the way */
  set_door: (plan, S, op) => {
    const { op: _, door, nudge, ...q } = op, d = arSetDoor(plan, (plan.arch.doors || []).find(x => x.id === door), q), n = nudge === false ? { moved: 0, stuck: 0 } : arNudge(plan, [d]);
    return { door: d.id, swing: d.swing, hingeEnd: d.hingeEnd, moved: n.moved, stuck: n.stuck };
  },
  flip_door_swing: (plan, S, op) => {
    const d = (plan.arch.doors || []).find(x => x.id === op.door); if (!d || d.missing) throw new Error(`No door ${op.door}`);
    if (d.swing === 'slide' || d.swing === 'open') throw new Error('Sliding doors and openings do not swing.');
    return AR_PATCH.set_door(plan, S, { door: op.door, swingDirection: d.swing === 'out' ? 'inward' : 'outward' });
  },
  /* left → right → pair (double leaf, where the opening is at least 1.2 m) → left */
  cycle_door_hinge: (plan, S, op) => {
    const d = (plan.arch.doors || []).find(x => x.id === op.door); if (!d || d.missing) throw new Error(`No door ${op.door}`);
    arDoorSync(plan); const h = d.hingeSide, pair = d.w >= 1.2 - 1e-6 && arDoorType(d) !== 'fire_exit';
    return AR_PATCH.set_door(plan, S, { door: op.door, hingeSide: h === 'left' ? 'right' : h === 'right' && pair ? 'center' : 'left' });
  },
  /* corridor-backed access for one hall (zone index) or every room that needs it */
  ensure_hall_access: (plan, S, op) => {
    const z = op.zone == null ? null : plan.zones[Math.round(+op.zone)]; if (op.zone != null && (!z || !z.enclosed)) throw new Error(`Area ${op.zone} is not an enclosed room.`);
    const P = archPresetOf(plan.arch.cfg), ctx = arCtx(plan), need = plan.zones.filter(q => q.enclosed && q.zid !== 'SPARE' && (!z || q === z) && !archApproach(ctx, q).ok);
    if (!need.length) return { note: 'Already reached by a corridor or from two sides.', aisles: 0 };
    const made = archEnsureAccess(plan, Math.max(P.corrMin, 1.2), need); if (!made.length) throw new Error(`No open space beside ${need[0].label} to run an aisle through.`);
    const cut = [...new Set(made.flatMap(m => m.cut))].filter(q => plan.zones.includes(q));
    cut.forEach(q => { q.edited = true; if (q.zid !== 'SPARE' && q.zid !== 'CUSTOM') { if (q.zid === 'Z-01') q.n = q.placedN || q.n; delete q.hz; furnish(q, plan.P, plan.cols, plan.corridors); } });
    const ctx2 = arCtx(plan); if (op.zone != null && !archApproach(ctx2, z).ok) throw new Error(`An aisle beside ${z.label} would still leave it one-sided.`);
    return { aisles: made.length, rooms: made.map(m => m.zone.label), zones: cut };
  },
  flip_door: (plan, S, op) => {
    const d = (plan.arch.doors || []).find(x => x.id === op.door); if (!d || d.missing) throw new Error(`No door ${op.door}`);
    if (op.mode === 'hinge') { if (d.leaves === 2 || !d.hinge) throw new Error('Double / sliding doors have no hinge side to flip.'); d.hingeEnd = d.hingeEnd ? 0 : 1; }
    else { if (d.swing === 'slide' || d.swing === 'open') throw new Error('Sliding doors and openings do not swing.'); d.n = -d.n; d.swing = d.swing === 'in' ? 'out' : 'in'; }
    arDoorGeom(d); d.userSet = true; return { door: d.id, swing: d.swing, hingeEnd: d.hingeEnd };
  }
};
/* ---------- entrance and layout-option patches (they change S, then the layout is re-solved) ---------- */
const AR_ENTRANCE_OPS = new Set(['set_entrance_style', 'move_entrance', 'reset_entrance', 'select_variant_1_to_10']);
/* Hand-edited plan: put the new entrance into the plan as it stands instead of re-packing it. Corridors and rooms stay. */
function archEntranceInPlace(plan, S, spec) {
  const A = plan.arch, cfg = archCfg(S), P = archPresetOf(cfg), o = spec || cfg.entrance, V = LAYOUT_VARIANTS[cfg.variant] || {}, old = A.entrance || { at: plan.ent, n: AR_SIDE_N[(S.floor.ent || {}).side] || [0, 1] };
  const dims = arEntDims({ style: arStyleOf(V, plan.floorKind), ...o }, P), E = Object.assign({}, old, { variant: cfg.variant, anchor: V.anchor || 'front', fixed: true, style: dims.style, width: dims.width, depth: dims.depth, leaves: dims.leaves, swing: dims.swing, hinge: dims.hinge, angle: dims.angle, locked: !!o.locked, foyer: dims.st.foyer || null, service: dims.st.service || null });
  if (o.side || o.offset != null) {
    let side = o.side || arSideOf(old.n), off = o.offset, b = bbox(plan.pts), turns = Math.round((((plan.rot || 0) % 360) + 360) % 360 / 90), w = turns % 2 ? b.h : b.w, h = turns % 2 ? b.w : b.h;
    if (!o.side) side = archUnrotate(side, null, plan).side;
    for (let i = 0; i < turns; i++) { if (off != null && (side === 'E' || side === 'W')) off = h - off; side = { N: 'E', E: 'S', S: 'W', W: 'N' }[side]; [w, h] = [h, w]; }
    const hz = side === 'N' || side === 'S', u = (hz ? b.x : b.y) + (off != null ? off : (hz ? b.w : b.h) / 2), f = arFacadeNear(arEdges(plan.pts), side, u, dims, plan.pts, (plan.cores || []).concat((plan.cols || []).map(colRect)));
    if (!f) throw new Error('That wall is too short for the entrance.'); Object.assign(E, { side, at: f.at, n: f.n });
  }
  A.entrance = E; plan.ent = E.at.slice(); A.cfg = arCfgSlim(cfg); A._sig = null;
  archRefresh(plan, S); const n = arNudge(plan, A.doors.filter(d => d.kind === 'entry' || d.kind === 'vestibule' || d.kind === 'service')); A._sig = null; archRefresh(plan, S);
  return n;
}
/* The layout option's own entrance, as an override spec in floor-plate orientation */
function arDefaultEntrance(S) {
  const p = buildPlan({ ...S, layoutRot: 0 }), E = p.arch.entrance;
  return { ...archEntrancePos(p), style: E.style, width: E.width, depth: E.depth, swing: E.swing === 'in' ? 'inward' : undefined };
}
/* Where to draw the E marker: outside the door and clear of its leaves */
function archEntranceMark(plan, r) {
  const E = plan && plan.arch && plan.arch.entrance; if (!E) return plan.ent;
  const d = r + 0.25 + (E.swing === 'out' && !E.foyer || E.foyer === 'vestibule' && E.swing === 'out' ? E.width / E.leaves : 0.1); return [E.at[0] + E.n[0] * d, E.at[1] + E.n[1] * d];
}
/* opt.flag: keep the change and report what it blocks (the inspector); otherwise anything that adds a hard error is refused (the assistant). */
function archEntrancePatch(plan, S, op, opt) {
  opt = opt || {}; const cur = S.arch || {}, v = LAYOUT_VARIANTS[cur.variant] ? cur.variant : 'balanced', bad = m => ({ ok: false, op: op.op, errors: [m] });
  if (plan.floorKind === 'terrace') return bad('A terrace has no entrance or layout options; it is reached by the stairs and lifts.');
  const had = new Set((plan.arch ? plan.arch.diag.errors : []).map(e => e.code));   // kinds of problem the plan already has are not blamed on the change
  if (op.op === 'select_variant_1_to_10') {
    const i = Math.round(+op.variant), name = OPTION_VARIANTS[i - 1] || (OPTION_VARIANTS.includes(op.variant) ? op.variant : null);
    if (!name) return bad(`variant must be 1 to ${OPTION_VARIANTS.length}.`);
    const next = { ...cur, variant: name }; delete next.enabled; const p = buildPlan({ ...S, arch: next }), e = p.arch ? p.arch.diag.errors.map(x => x.msg) : ['The layout could not be checked.'];
    if (e.length && !opt.flag && (!p.arch || p.arch.diag.errors.some(x => !had.has(x.code)))) return { ok: false, op: op.op, errors: [...new Set(e)].slice(0, 3) };
    S.arch = next; return { ok: true, op: op.op, rebuild: true, plan: p, result: { variant: OPTION_VARIANTS.indexOf(name) + 1, name, label: LAYOUT_VARIANTS[name].label }, flagged: e };
  }
  if (cur.enabled === false || v === 'legacy') return bad('This layout has no editable entrance. Pick one of the layout options first.');
  const old = (cur.entrances || {})[v] || {}; let spec = {};
  if (op.op !== 'reset_entrance') {
    const n = k => op[k] != null && op[k] !== '' ? +op[k] : undefined, q = {};
    if (op.style != null && !ENTRANCE_STYLES[op.style]) return bad(`Unknown entrance style "${op.style}". Use ${Object.keys(ENTRANCE_STYLES).join(', ')}.`);
    if (op.op === 'set_entrance_style' && op.style == null && op.width == null && op.depth == null && op.swing == null && op.hinge == null && op.angle == null && op.locked == null) return bad('Say which entrance style, width, threshold depth or swing to use.');
    if (op.side != null && !AR_SIDE_N[op.side]) return bad('side must be N, E, S or W.');
    if (op.op === 'move_entrance' && op.side == null && op.offset == null) return bad('Say which wall (N, E, S, W) or how far along it (offset in metres).');
    for (const k of ['offset', 'width', 'depth', 'angle']) if (op[k] != null && op[k] !== '' && !isFinite(n(k))) return bad(`${k} must be a number.`);
    if (old.locked && !(op.locked === false)) return bad('The entrance is locked. Unlock it first.');
    if (op.side != null || op.offset != null) {              // walls are named as they are drawn; stored as in Step 1
      const pos = archEntrancePos(plan) || { side: 'S', offset: 0 }, side = op.side || pos.side, b = plan.bb || bbox(plan.pts), L = side === 'N' || side === 'S' ? b.w : b.h, off = n('offset') ?? (side === pos.side ? pos.offset : L / 2);
      if (off < 0 || off > L) return bad(`offset must be between 0 and ${arR2(L)} m on that wall.`);
      Object.assign(q, archUnrotate(side, off, plan));
    }
    if (op.style != null) { q.style = op.style; if (op.style !== old.style) { q.width = q.depth = q.swing = undefined; } }   // a new style starts from its own sizes
    ['width', 'depth', 'angle'].forEach(k => { if (n(k) !== undefined) q[k] = n(k); }); ['swing', 'hinge', 'locked'].forEach(k => { if (op[k] != null) q[k] = op[k]; });
    spec = archEntranceSpec({ ...old, ...q });
    // a width the style cannot take is refused rather than silently changed
    const st = ENTRANCE_STYLES[spec.style || arStyleOf(LAYOUT_VARIANTS[v] || {}, plan.floorKind)] || ENTRANCE_STYLES.double_leaf; if (n('width') !== undefined && (n('width') < st.min - 1e-6 || n('width') > st.max + 1e-6)) return bad(`${st.label} can be ${st.min} to ${st.max} m wide.`);
  }
  const ents = { ...(cur.entrances || {}) }; if (Object.keys(spec).length) ents[v] = spec; else delete ents[v];
  const next = { ...cur, entrances: ents }; if (!Object.keys(ents).length) delete next.entrances;
  const S2 = { ...S, arch: next }, before = new Set((plan.arch ? plan.arch.diag.errors : []).map(e => e.code + '|' + e.ref));
  if (plan.edited) {           // keep the manual edits: change the plan in place
    archRefresh(plan, S); const snap = JSON.stringify({ zones: plan.zones, arch: plan.arch, ent: plan.ent, warnings: plan.warnings, archLines: plan.archLines }), undo = () => Object.assign(plan, JSON.parse(snap));
    let n; try { n = archEntranceInPlace(plan, S2, op.op === 'reset_entrance' ? arDefaultEntrance(S2) : null); } catch (e) { undo(); return bad(e.message); }
    const added = plan.arch.diag.errors.filter(e => !before.has(e.code + '|' + e.ref)), msgs = [...new Set(added.map(e => e.msg))];
    // rooms or cores in the way cannot be fixed by moving furniture
    if (added.length && (!opt.flag || added.some(e => ['entrance_blocked', 'entry_blocked', 'no_entry', 'unreachable', 'trapped_open'].includes(e.code)))) { undo(); return { ok: false, op: op.op, errors: msgs.map((m, i) => i ? m : m + ' Clear that spot first, or rebuild the layout without your manual edits.') }; }
    S.arch = next; return { ok: true, op: op.op, inPlace: true, result: { ...archEntrancePos(plan), style: plan.arch.entrance.style, moved: n.moved, stuck: n.stuck }, flagged: msgs };
  }
  const p = buildPlan(S2), errs = p.arch ? [...new Set(p.arch.diag.errors.map(e => e.msg))] : ['The layout could not be checked.'];
  if (!p.arch || (!opt.flag && p.arch.diag.errors.some(e => !had.has(e.code)))) return { ok: false, op: op.op, errors: errs.slice(0, 3) };
  if (Object.keys(next).length || S.arch) S.arch = next;
  return { ok: true, op: op.op, rebuild: true, plan: p, result: { ...archEntrancePos(p), style: p.arch.entrance.style, width: p.arch.entrance.width }, flagged: errs };
}
/* Apply one validated patch. Balcony ops change the floor plate (S.floor.balconies) and ask the caller to rebuild;
   entrance and variant ops return the re-solved plan. opt.flag keeps an edit that blocks something and lists it in `flagged`. */
function archApplyPatch(plan, S, op, opt) {
  op = op || {}; const flag = !!(opt && opt.flag);
  if (AR_ENTRANCE_OPS.has(op.op)) return archEntrancePatch(plan, S, op, opt);
  if (op.op === 'add_balcony' || op.op === 'remove_balcony') {
    const cur = Array.isArray(S.floor.balconies) ? S.floor.balconies : [], next = cur.map(b => ({ ...b }));
    if (op.op === 'remove_balcony') {
      const i = typeof op.id === 'string' ? next.findIndex((b, k) => (b.id || `B${k + 1}`) === op.id) : Math.round(+op.index);
      if (!(i >= 0 && i < next.length)) return { ok: false, op: op.op, errors: [`No balcony ${op.id ?? op.index}`] };
      next.splice(i, 1);
    } else next.push({ id: op.id || `B${next.length + 1}`, edge: Math.round(+op.edge), from: +op.from || 0, len: +op.len || undefined, depth: +op.depth || 1.5, kind: op.kind, rail: op.rail, railH: op.railH, door: op.door });
    const test = { pts: plan.pts, cores: plan.cores, cols: plan.cols, zones: plan.zones, corridors: plan.corridors, ent: plan.ent, P: plan.P, prog: plan.prog,
      arch: { v: 1, cfg: Object.assign({}, plan.arch ? plan.arch.cfg : arCfgSlim(archCfg(S)), { balconies: next }), circulation: { spine: [], ring: [], paths: [] } } };
    const Pp = archPresetOf(test.arch.cfg), ctx = arCtx(test), env = arBalconies(test, test.arch.cfg);
    test.arch.envelope = { balconies: env.list, invalidBalconies: env.bad };
    test.arch.doors = env.list.map(b => { const d = arBalconyDoor(test, ctx, b, Pp); b.doorId = d ? d.id : null; return d; }).filter(Boolean);
    const errs = [];
    env.bad.forEach(b => errs.push(b.msg));
    env.list.forEach(b => {
      if (!b.doorId) errs.push(`Balcony ${b.id} has no wall stretch that opens onto usable floor — it sits behind a core or column.`);
      const r = arGrow(b.rect, -0.06);
      for (let x = r.x; x <= r.x + r.w + 1e-9; x += Math.max(0.1, r.w / 10)) for (let y = r.y; y <= r.y + r.h + 1e-9; y += Math.max(0.1, r.h / 10)) if (pip([x, y], plan.pts)) { errs.push(`Balcony ${b.id} would project into another part of the building.`); x = Infinity; break; }
      env.list.forEach(o => { if (o !== b && o.id > b.id && arInter(arGrow(b.rect, -0.02), o.rect)) errs.push(`Balconies ${b.id} and ${o.id} overlap.`); });
    });
    if (op.op === 'add_balcony' && errs.length) return { ok: false, op: op.op, errors: [...new Set(errs)] };
    S.floor.balconies = next;
    return { ok: true, op: op.op, rebuild: true, balconies: next.length };
  }
  const fn = AR_PATCH[op.op]; if (!fn) return { ok: false, op: op.op, errors: [`Unknown patch op "${op.op}". Use widen_corridor, shift_zone, flip_door, flip_door_swing, cycle_door_hinge, set_door, ensure_hall_access, set_entrance_style, move_entrance, reset_entrance, select_variant_1_to_10, add_balcony or remove_balcony.`] };
  archRefresh(plan, S);
  const before = new Set(archErrorKeys(plan));
  const snap = JSON.stringify({ zones: plan.zones, corridors: plan.corridors, arch: plan.arch, desksPlaced: plan.desksPlaced, warnings: plan.warnings, archLines: plan.archLines });
  const restore = () => Object.assign(plan, JSON.parse(snap));
  let out;
  try {
    out = fn(plan, S, op);
    plan.arch._sig = null; archRefresh(plan, S);
    if (out && out.zones && out.zones.length) {           // refurnished zones: clear their door swings, then re-check
      arRepair(plan, plan.arch.doors, out.zones); plan.arch._sig = null; archRefresh(plan, S);
    }
  } catch (e) { restore(); return { ok: false, op: op.op, errors: [e.message] }; }
  const added = plan.arch.diag.errors.filter(e => !before.has(e.code + '|' + e.ref));
  if (added.length && !flag) { const msgs = [...new Set(added.map(e => e.msg))]; restore(); return { ok: false, op: op.op, errors: msgs }; }
  plan.edited = true;
  if (typeof recountPlan === 'function') { plan.zones.forEach(z => { if (z.zid === 'Z-01' && out && out.zones && out.zones.includes(z)) z.edited = true; }); recountPlan(plan); }
  const res = Object.assign({}, out); if (res.zones) res.zones = res.zones.map(z => z.label);
  return { ok: true, op: op.op, result: res, warnings: plan.arch.diag.warnings.length, ...(flag ? { flagged: [...new Set(added.map(e => e.msg).concat(out && out.stuck ? [`${out.stuck} furniture group${out.stuck > 1 ? 's' : ''} still in the way of the door; there is no free space beside it to move to.`] : []))] } : {}) };
}

/* ---------- structured report for exports / external hooks ---------- */
function archReport(plan) {
  const A = plan && plan.arch; if (!A) return null;
  return {
    version: A.v, variant: A.cfg.variant, code: A.cfg.code, preset: CODE_PRESETS[A.cfg.code || 'lenient'].label,
    diagnostics: A.diag, metrics: A.metrics,
    doors: (A.doors || []).filter(d => !d.missing).map(d => ({ id: d.id, kind: d.kind, width_mm: Math.round(d.w * 1000), leaves: d.leaves, swing: d.swing, room: d.zu ? ((plan.zones.find(z => z.uid === d.zu) || {}).label || d.zu) : null, opens_to: d.to, threshold_mm: d.threshold || 0, at: arDoorMid(d),
      wall_edge: d.wallEdge, position_offset_m: d.positionOffset, hinge_side: d.hingeSide, swing_direction: d.swingDirection, swing_angle: d.swingAngle, opening_type: d.openingType, locked: !!d.isLocked })),
    entrance: A.entrance ? { style: A.entrance.style, anchor: A.entrance.anchor, ...archEntrancePos(plan), width_m: A.entrance.width, threshold_depth_m: A.entrance.depth, swing: A.entrance.swing } : null,
    circulation: (A.circulation || {}).graph ? { loops: A.circulation.graph.loops, components: A.circulation.graph.components } : null,
    corridors: (plan.corridors || []).map((k, i) => ({ id: i, width_m: arR2(Math.min(k.w, k.h)), clear_m: k.clear ?? arR2(Math.min(k.w, k.h)), length_m: arR2(Math.max(k.w, k.h)), role: (A.circulation.spine || []).some(s => Math.abs(s.x - k.x) < 1e-6 && Math.abs(s.y - k.y) < 1e-6) ? 'spine' : (A.circulation.ring || []).some(s => Math.abs(s.x - k.x) < 1e-6 && Math.abs(s.y - k.y) < 1e-6) ? 'core ring' : 'corridor' })),
    balconies: (A.envelope.balconies || []).map(b => ({ id: b.id, kind: b.kind, edge: b.edge, length_m: arR2(b.len), depth_m: arR2(b.depth), area_m2: arR2(b.area), rail: b.rail, rail_h_m: b.railH, door: b.doorId }))
  };
}

/* ---------- drawing (shared by the Step 5 plan and the layered SVG export) ---------- */
/* Door leaf + swing arc geometry: returns { gap: [x1,y1,x2,y2], leaves: [[hx,hy,ox,oy]], arcs: [svg path d], kind } */
function archDoorShapes(d) {
  const out = { gap: [d.x1, d.y1, d.x2, d.y2], leaves: [], arcs: [], slide: null };
  const arc = (h, e, o, r) => { const ex = e[0] - h[0], ey = e[1] - h[1], ox = o[0] - h[0], oy = o[1] - h[1]; const sw = ex * oy - ey * ox > 0 ? 1 : 0; return `M${arR3(e[0])} ${arR3(e[1])}A${arR3(r)} ${arR3(r)} 0 0 ${sw} ${arR3(o[0])} ${arR3(o[1])}`; };
  if (d.pocket) {                                            // leaf half open, disappearing into the wall beside the opening
    const u = [(d.x2 - d.x1), (d.y2 - d.y1)], k = d.pocketAt ? 1 : -1, A = k > 0 ? [d.x2, d.y2] : [d.x1, d.y1], o = 0.04;
    out.slide = [[A[0] - k * u[0] * 0.4, A[1] - k * u[1] * 0.4, A[0] + k * u[0] * 0.6, A[1] + k * u[1] * 0.6]]; out.pocket = [[A[0] + d.nx * o, A[1] + d.ny * o, A[0] + k * u[0] + d.nx * o, A[1] + k * u[1] + d.ny * o], [A[0] - d.nx * o, A[1] - d.ny * o, A[0] + k * u[0] - d.nx * o, A[1] + k * u[1] - d.ny * o]]; return out;
  }
  if (d.swing === 'slide') { const off = 0.06; out.slide = [[d.x1 + d.nx * off, d.y1 + d.ny * off, (d.x1 + d.x2) / 2 + d.nx * off + (d.x2 - d.x1) * 0.1, (d.y1 + d.y2) / 2 + d.ny * off + (d.y2 - d.y1) * 0.1], [(d.x1 + d.x2) / 2 - (d.x2 - d.x1) * 0.1 - d.nx * off, (d.y1 + d.y2) / 2 - (d.y2 - d.y1) * 0.1 - d.ny * off, d.x2 - d.nx * off, d.y2 - d.ny * off]]; return out; }
  if (d.swing === 'open') return out;
  const A = [d.x1, d.y1], B = [d.x2, d.y2];
  const leaf = (h, e, r) => { const th = (d.ang || 90) * Math.PI / 180, cs = d.ang && d.ang !== 90 ? Math.cos(th) : 0, sn = cs ? Math.sin(th) : 1, o = [h[0] + d.nx * r * sn + (e[0] - h[0]) * cs, h[1] + d.ny * r * sn + (e[1] - h[1]) * cs]; out.leaves.push([h[0], h[1], o[0], o[1]]); out.arcs.push(arc(h, e, o, r)); };
  if (d.leaves === 2) { const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; leaf(A, M, d.w / 2); leaf(B, M, d.w / 2); }
  else { const h = d.hingeEnd ? B : A, e = d.hingeEnd ? A : B; leaf(h, e, d.w); }
  return out;
}
const arR3 = v => Math.round(v * 1000) / 1000;
/* SVG overlay for the plan: balconies, door openings and swings, exit tags, error markers. */
function archSVG(plan, opt) {
  const A = plan && plan.arch; if (!A) return '';
  opt = opt || {};
  const b = plan.bb, fs = Math.max(b.w, b.h) / 140, zi = new Map(plan.zones.map((z, i) => [z.uid, i]));
  const want = d => { const e = d.kind === 'entry' || d.kind === 'vestibule' || d.kind === 'service'; return opt.only === 'entrance' ? e : opt.only === 'doors' ? !e : true; };
  let h = '';
  if (opt.windows) (A.envelope && A.envelope.glazing || []).forEach(g => { const hz = Math.abs(g.y1 - g.y2) < 1e-6, l = (o, c, w) => `<line x1="${arR3(g.x1 + (hz ? 0 : o))}" y1="${arR3(g.y1 + (hz ? o : 0))}" x2="${arR3(g.x2 + (hz ? 0 : o))}" y2="${arR3(g.y2 + (hz ? o : 0))}" stroke="${c}" stroke-width="${w}"/>`; h += `<g class="arch-win" style="pointer-events:none">${l(0, '#fff', 0.22)}${l(-0.08, '#4A90C2', 0.04)}${l(0.08, '#4A90C2', 0.04)}</g>`; });
  if (opt.only !== 'doors') arFoyers(plan).forEach(r => {
    h += `<g class="arch-foyer" style="pointer-events:none"><rect x="${arR3(r.x)}" y="${arR3(r.y)}" width="${arR3(r.w)}" height="${arR3(r.h)}" fill="${r.kind === 'recess' ? '#fff' : '#E8F0FB'}"/>`;
    arMouth(plan).forEach(m => h += `<line x1="${arR3(m.x1)}" y1="${arR3(m.y1)}" x2="${arR3(m.x2)}" y2="${arR3(m.y2)}" stroke="#fff" stroke-width="0.34"/>`);
    (A.walls || []).filter(w => w.kind === 'entrance').forEach(w => h += `<line x1="${arR3(w.x1)}" y1="${arR3(w.y1)}" x2="${arR3(w.x2)}" y2="${arR3(w.y2)}" stroke="#1B2430" stroke-width="0.15" stroke-linecap="square"/>`);
    h += '</g>';
  });
  (A.envelope && A.envelope.balconies || []).forEach(bl => {
    const r = bl.rect;
    h += `<g class="arch-bal" style="pointer-events:none"><rect x="${arR3(r.x)}" y="${arR3(r.y)}" width="${arR3(r.w)}" height="${arR3(r.h)}" fill="#EEF3E8" stroke="#5B7F3A" stroke-width="0.04"/>`
      + `<polyline points="${bl.railPts.map(p => p.map(arR3).join(',')).join(' ')}" fill="none" stroke="#3F5F28" stroke-width="${bl.rail === 'parapet' ? 0.16 : 0.08}"${bl.rail === 'railing' ? ' stroke-dasharray="0.25 0.08"' : ''}/>`
      + (bl.railBand ? `<polygon points="${bl.railBand.map(p => p.map(arR3).join(',')).join(' ')}" fill="${bl.rail === 'parapet' ? '#C9D6BC' : 'none'}" stroke="#3F5F28" stroke-width="0.02"/>` : '')
      + `<text x="${arR3(r.x + r.w / 2)}" y="${arR3(r.y + r.h / 2)}" font-size="${arR3(Math.min(fs * 0.9, r.h * 0.4, r.w * 0.12))}" text-anchor="middle" dominant-baseline="middle" fill="#3F5F28">${bl.kind === 'terrace' ? 'TERRACE' : 'BALCONY'} ${Math.round(bl.area * 10) / 10} m²</text></g>`;
  });
  (A.doors || []).forEach(d => {
    if (d.missing || !want(d)) return;
    const s = archDoorShapes(d), ext = d.kind === 'entry' || d.kind === 'service' || d.kind === 'balcony', col = d.kind === 'exit' || d.fire ? '#2E8B57' : d.kind === 'entry' || d.kind === 'vestibule' || d.kind === 'service' ? '#1F5FBF' : '#2B3440';
    const dz = d.zu != null && zi.has(d.zu) ? ` data-z="${zi.get(d.zu)}"` : '';
    h += `<g class="arch-door"${dz} style="pointer-events:none">`;
    if (d.kind !== 'opening') h += `<line x1="${arR3(s.gap[0])}" y1="${arR3(s.gap[1])}" x2="${arR3(s.gap[2])}" y2="${arR3(s.gap[3])}" stroke="#fff" stroke-width="${ext ? 0.34 : 0.16}"/>`;
    else h += `<line x1="${arR3(s.gap[0])}" y1="${arR3(s.gap[1])}" x2="${arR3(s.gap[2])}" y2="${arR3(s.gap[3])}" stroke="${col}" stroke-width="0.03" stroke-dasharray="0.15 0.1"/>`;
    s.leaves.forEach(l => h += `<line x1="${arR3(l[0])}" y1="${arR3(l[1])}" x2="${arR3(l[2])}" y2="${arR3(l[3])}" stroke="${col}" stroke-width="0.04"/>`);
    s.arcs.forEach(p => h += `<path d="${p}" fill="none" stroke="${col}" stroke-width="0.025" stroke-dasharray="0.12 0.06"/>`);
    if (s.slide) s.slide.forEach(l => h += `<line x1="${arR3(l[0])}" y1="${arR3(l[1])}" x2="${arR3(l[2])}" y2="${arR3(l[3])}" stroke="${col}" stroke-width="0.05"/>`);
    if (s.pocket) s.pocket.forEach(l => h += `<line x1="${arR3(l[0])}" y1="${arR3(l[1])}" x2="${arR3(l[2])}" y2="${arR3(l[3])}" stroke="${col}" stroke-width="0.02" stroke-dasharray="0.08 0.05"/>`);
    if (opt.hit) h += `<line class="door-hit" data-door="${String(d.id).replace(/[^\w-]/g, '')}" x1="${arR3(d.x1)}" y1="${arR3(d.y1)}" x2="${arR3(d.x2)}" y2="${arR3(d.y2)}" stroke="rgba(0,0,0,0)" stroke-width="0.45" style="pointer-events:stroke;cursor:pointer"/>`;
    if (d.kind === 'exit') { const m = [(d.x1 + d.x2) / 2 - d.nx * 0.55, (d.y1 + d.y2) / 2 - d.ny * 0.55]; h += `<text x="${arR3(m[0])}" y="${arR3(m[1])}" font-size="${arR3(fs * 0.8)}" text-anchor="middle" dominant-baseline="middle" font-weight="700" fill="${col}" paint-order="stroke" stroke="#fff" stroke-width="${arR3(fs * 0.2)}">EXIT</text>`; }
    h += '</g>';
  });
  if (opt.paths) (A.circulation && A.circulation.paths || []).forEach(p => h += `<polyline points="${p.pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="#2E8B57" stroke-width="0.06" stroke-dasharray="0.3 0.15" style="pointer-events:none"/>`);
  if (opt.markers !== false && A.diag) A.diag.errors.forEach(e => { if (!e.at) return; h += `<g style="pointer-events:none"><title>${String(e.msg).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</title><circle cx="${e.at[0]}" cy="${e.at[1]}" r="${arR3(fs * 0.9)}" fill="#fff" fill-opacity=".85" stroke="#C0392B" stroke-width="${arR3(fs * 0.18)}"/><text x="${e.at[0]}" y="${e.at[1]}" font-size="${arR3(fs * 1.1)}" text-anchor="middle" dominant-baseline="central" font-weight="700" fill="#C0392B">!</text></g>`; });
  return h;
}
/* Step 1 (floor plate) preview of balconies attached to the outline. */
function archFloorSVG(S, pts, sw) {
  if (!pts || pts.length < 3 || !S.floor || !Array.isArray(S.floor.balconies) || !S.floor.balconies.length) return '';
  const env = arBalconies({ pts }, { balconies: S.floor.balconies });
  return env.list.map(bl => `<g style="pointer-events:none"><rect x="${bl.rect.x}" y="${bl.rect.y}" width="${bl.rect.w}" height="${bl.rect.h}" fill="#EEF3E8" stroke="#5B7F3A" stroke-width="${sw}"/><polyline points="${bl.railPts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#3F5F28" stroke-width="${sw * 2}"/></g>`).join('');
}
