/* Core interiors: toilets, stairs, lifts, shafts, electrical. Drawn inside each plan.cores rectangle.
   Layouts read the real doors (plan.arch.doors): walls open where a door is, toilets keep its swing clear, lifts face their lobby. */
const DT_CW = 0.1;                                       // drawn core wall thickness, inside the core rectangle
function dtFrame(c, flip) {                              // u runs along the long side; flip mirrors v
  const hz = c.w >= c.h, L = hz ? c.w : c.h, S = hz ? c.h : c.w, V = (v, l) => flip ? S - v - (l || 0) : v;
  const P = (u, v) => hz ? [c.x + u, c.y + V(v)] : [c.x + V(v), c.y + u];
  const R = (u, v, lu, lv, layer, o) => hz ? dtRect(c.x + u, c.y + V(v, lv), lu, lv, layer, o) : dtRect(c.x + V(v, lv), c.y + u, lv, lu, layer, o);
  const inv = (x, y) => { const a = hz ? x - c.x : y - c.y, b = hz ? y - c.y : x - c.x; return [a, flip ? S - b : b]; };
  return { L, S, P, R, inv, hz };
}
function dtCoreDoors(plan, c) {                          // doors standing on the edge of this core
  const e = 0.15, on = (x, y) => x > c.x - e && x < c.x + c.w + e && y > c.y - e && y < c.y + c.h + e
    && (Math.abs(x - c.x) < e || Math.abs(x - c.x - c.w) < e || Math.abs(y - c.y) < e || Math.abs(y - c.y - c.h) < e);
  return ((plan.arch && plan.arch.doors) || []).filter(d => !d.missing && on(d.x1, d.y1) && on(d.x2, d.y2));
}
function dtCoreSides(plan, c) {                          // wall thickness on each side: its own type outside, half of the thicker type against another core
  const T = q => DT_STD.coreWall[q.type] ?? DT_STD.coreWall.other, max = Math.min(c.w, c.h) / 6, cs = (plan.cores || []).filter(q => q !== c), len = (a, b, p, q) => Math.max(0, Math.min(b, q) - Math.max(a, p));
  const side = (hz, edge, back) => { const on = cs.filter(q => Math.abs((hz ? back ? q.y + q.h : q.y : back ? q.x + q.w : q.x) - edge) < 0.03).map(q => [hz ? len(c.x, c.x + c.w, q.x, q.x + q.w) : len(c.y, c.y + c.h, q.y, q.y + q.h), T(q)]).filter(q => q[0] > 0.05), sum = on.reduce((s, q) => s + q[0], 0); return Math.min(max, sum > (hz ? c.w : c.h) / 2 ? Math.max(T(c), ...on.map(q => q[1])) / 2 : T(c)); };
  return { t: side(true, c.y, true), b: side(true, c.y + c.h, false), l: side(false, c.x, true), r: side(false, c.x + c.w, false) };
}
function dtInner(plan, c) {                              // the rectangle whose `DT_CW` walls would leave the same clear room: contents are laid out in it
  const s = dtCoreSides(plan, c), k = DT_CW; return { ...c, x: c.x + s.l - k, y: c.y + s.t - k, w: c.w - s.l - s.r + 2 * k, h: c.h - s.t - s.b + 2 * k, ref: c };
}
function dtCoreWall(c, gaps, T) {                        // solid wall ring with the gaps left open; gaps: [[x1,y1,x2,y2]]
  const t0 = Math.min(DT_CW, c.w / 6, c.h / 6), rects = [];
  const side = (hz, at) => {
    const t = T ? hz ? at ? T.b : T.t : at ? T.r : T.l : t0, a = hz ? c.x : c.y, len = hz ? c.w : c.h, edge = hz ? (at ? c.y + c.h : c.y) : (at ? c.x + c.w : c.x);
    let iv = [[a, a + len]];
    gaps.forEach(g => {
      const flat = hz ? Math.abs(g[1] - g[3]) < 1e-6 : Math.abs(g[0] - g[2]) < 1e-6; if (!flat || Math.abs((hz ? g[1] : g[0]) - edge) > 0.15) return;
      const p = Math.min(hz ? g[0] : g[1], hz ? g[2] : g[3]), q = Math.max(hz ? g[0] : g[1], hz ? g[2] : g[3]);
      iv = iv.flatMap(([m, n]) => q <= m || p >= n ? [[m, n]] : [[m, p], [q, n]].filter(([s, e]) => e - s > 1e-3));
    });
    iv.forEach(([m, n]) => rects.push(hz ? { x: m, y: at ? edge - t : edge, w: n - m, h: t } : { x: at ? edge - t : edge, y: m, w: t, h: n - m }));
  };
  side(true, 0); side(true, 1); side(false, 0); side(false, 1);
  return [...rects.map(r => dtRect(r.x, r.y, r.w, r.h, 'A-CORE', { pen: 'none', fill: DT_STD.poche })), ...dtUnion(rects).map(([a, b]) => dtLine(a, b, 'A-CORE'))];
}
const dtArc = (F, u, v, r, a0, a1, layer) => ({ k: 'p', layer, pen: 'thin', pts: Array.from({ length: 9 }, (_, i) => { const a = (a0 + (a1 - a0) * i / 8) * Math.PI / 180; return F.P(u + r * Math.cos(a), v + r * Math.sin(a)); }) });
function dtWC(F, u, wall) {                              // pan + cistern against the far wall of a cubicle
  const [ax, ay] = F.P(u, wall - 0.4), [tx, ty] = F.P(u, wall - 0.12);
  return [F.R(u - 0.22, wall - 0.2, 0.44, 0.17, 'A-SANITARY'), dtCircle(ax, ay, 0.18, 'A-SANITARY'), dtCircle(ax, ay, 0.11, 'A-SANITARY'), dtCircle(tx, ty, 0.03, 'A-SANITARY')];
}
const dtKeep = (F, doors) => doors.map(d => { const [u, v] = F.inv((d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2), w = d.w + 0.1; return u < 0.2 ? [0, w, v - d.w / 2, v + d.w / 2] : u > F.L - 0.2 ? [F.L - w, F.L, v - d.w / 2, v + d.w / 2] : [u - w / 2, u + w / 2, v < F.S / 2 ? 0 : F.S - w, v < F.S / 2 ? w : F.S]; });   // door swings
const dtFree = keep => (u0, u1, a, b) => !keep.some(k => k[0] < u1 - 0.01 && k[1] > u0 + 0.01 && k[2] < b - 0.01 && k[3] > a + 0.01);
const dtAway = (c, doors) => { const F = dtFrame(c, false), v = doors.map(d => F.inv((d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2)[1]); return v.some(q => q > F.S / 2 && Math.abs(q - F.S) < 0.2) ? dtFrame(c, true) : F; };   // v = 0 is the door side
function dtFront(plan, c, doors) {                       // as dtAway; when the door is on a short side, the front is the long side on a corridor
  const F = dtAway(c, doors), G = dtFrame(c, true), long = doors.some(d => { const [u, v] = F.inv((d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2); return u > 0.2 && u < F.L - 0.2 && v < 0.2; });
  const hall = H => [0.2, 0.5, 0.8].every(k => dtOnCorridor(plan, ...H.P(H.L * k, -0.5))); return !long && !hall(F) && hall(G) ? G : F;
}
/* Toilets of one block (close together) alternate gents / ladies; one of them also holds the accessible toilet. A toilet on its own stays unnamed: one door cannot serve both */
function dtWashRole(plan, c) {
  c = c.ref || c;
  const W = ((plan && plan.cores) || []).filter(q => q.type === 'wash'), near = (a, b) => dtOverlap(a, b, DT_STD.toilet.block); if (!W.includes(c)) return { sex: null, acc: false };
  const g = [c]; for (let i = 0; i < g.length; i++) W.forEach(q => { if (!g.includes(q) && near(g[i], q)) g.push(q); });
  const set = W.filter(q => g.includes(q)), k = set.indexOf(c), room = q => Math.max(q.w, q.h) >= 4.3 && Math.min(q.w, q.h) >= DT_STD.toilet.accessible.minDepth && dtCoreDoors(plan, q).length;
  const host = set.find((q, i) => i % 2 === 0 && room(q)) || set.find(room);
  return { sex: set.length > 1 ? (k % 2 ? 'f' : 'm') : null, acc: c === host };
}
const dtOnCorridor = (plan, x, y) => ((plan && plan.corridors) || []).some(k => x > k.x - 0.01 && x < k.x + k.w + 0.01 && y > k.y - 0.01 && y < k.y + k.h + 0.01);
function dtUrinal(F, u, wall, k = 1) {                          // bowl against the wall
  const q = [[-0.17, 0], [-0.17, -0.16], [-0.1, -0.29], [0, -0.33], [0.1, -0.29], [0.17, -0.16], [0.17, 0]].map(([a, b]) => F.P(u + a, wall + k * b));
  return [{ k: 'p', close: true, layer: 'A-SANITARY', pts: q }, dtCircle(...F.P(u, wall - k * 0.14), 0.05, 'A-SANITARY')];
}
function dtUrinalNeed(men) { const t = DT_STD.toilet.urinals.find(q => men <= q[0]); return t ? t[1] : 4 + Math.ceil((Math.min(men, 200) - 100) * 0.03 - 1e-9) + Math.ceil(Math.max(0, men - 200) * 0.025 - 1e-9); }
const dtCleanerHost = plan => { const W = ((plan && plan.cores) || []).filter(q => q.type === 'wash'); return W.find(q => dtWashRole(plan, q).sex === 'f') || W[0]; };   // one cleaner's sink per floor
/* Toilets needed for the floor's headcount against what the drawn rooms hold. Provisional ratios, see DT_STD.toilet */
function dtToiletCount(plan) {
  const T = DT_STD.toilet, h = Math.ceil(((plan.P && plan.P.hc) || 0) / 2), need = { m: {}, f: {} }, drawn = { m: { wc: 0, urinal: 0, basin: 0 }, f: { wc: 0, basin: 0 }, shared: { wc: 0, basin: 0 }, accessible: 0, cleaner: 0 };
  ['m', 'f'].forEach(s => Object.keys(T[s]).forEach(k => { need[s][k] = Math.ceil(h / T[s][k]); })); need.m.urinal = dtUrinalNeed(h); need.cleaner = 1;
  (plan.cores || []).filter(c => c.type === 'wash').forEach(c => { const d = DT_CORE.wash(dtInner(plan, c), dtCoreDoors(plan, c), plan), t = drawn[d.sex || 'shared']; t.wc += d.count.wc; t.basin += d.count.basin; if (d.sex === 'm') t.urinal += d.count.urinal; drawn.accessible += d.count.accessible; drawn.cleaner += d.count.cleaner; });
  return { need, drawn };
}
function dtToiletNotes(plan) {                           // says so on the drawing when the toilet rooms are too small for the headcount
  if (!(plan.cores || []).some(c => c.type === 'wash') || !(plan.P && plan.P.hc)) return []; const { need, drawn } = dtToiletCount(plan), s = drawn.shared, sum = (o, k) => (o[k] || 0), out = [];
  const part = (name, a, b, keys) => { if (keys.some(([k]) => sum(b, k) < a[k])) out.push(`${name}: ${keys.map(([k, n]) => `${sum(b, k)} of ${a[k]} ${n}`).join(', ')}.`); };
  if (s.wc || s.basin) part('Toilets', { wc: need.m.wc + need.f.wc, basin: need.m.basin + need.f.basin }, { wc: s.wc + drawn.m.wc + drawn.f.wc, basin: s.basin + drawn.m.basin + drawn.f.basin }, [['wc', 'WC'], ['basin', 'basins']]);
  else { part('Gents', need.m, drawn.m, [['wc', 'WC'], ['urinal', 'urinals'], ['basin', 'basins']]); part('Ladies', need.f, drawn.f, [['wc', 'WC'], ['basin', 'basins']]); }
  return out.length ? [`Toilets drawn against a provisional need for ${plan.P.hc} people. More or larger toilet rooms are required.`, ...out] : [];
}
const dtTagText = (F, u, v, text, h) => dtText(...F.P(u, v), text, h, { halo: true });
const dtShaftKind = (plan, c) => DT_STD.shaft[c.service] ? c.service : Object.keys(DT_STD.shaftBy).filter(t => ((plan && plan.cores) || []).some(q => q !== c && q.type === t && dtOverlap(q, c, 0.05))).map(t => DT_STD.shaftBy[t])[0] || null;
const DT_CORE = {
  wash(c, doors, plan) {
    // cubicles (and urinals) stand on the long wall away from the door, basins on the other; whatever the door swing needs is left out
    const F = dtFront(plan, c, doors), T = DT_STD.toilet, role = dtWashRole(plan, c), t = DT_CW, out = [], gaps = [], labels = [], S = F.S - t, depth = Math.min(1.5, F.S * 0.55), v0 = S - depth, back = S - T.ledge;
    const keep = dtKeep(F, doors), free0 = dtFree(keep), count = { wc: 0, urinal: 0, basin: 0, accessible: 0, cleaner: 0 }; let m0 = t, m1 = F.L - t;
    if (role.acc) {                                      // accessible toilet at the end away from the door, sliding door
      const A = T.accessible, du = F.inv((doors[0].x1 + doors[0].x2) / 2, (doors[0].y1 + doors[0].y2) / 2)[0], low = du > F.L / 2, a0 = low ? t : F.L - t - A.w, a1 = a0 + A.w, p = low ? a1 : a0 - t;
      if (free0(Math.min(a0, p), Math.max(a1, p + t), 0, S)) {
        const g0 = low ? a0 + 0.02 : a1 - 0.02 - A.door, g1 = g0 + A.door, out1 = v => F.P(v, -0.5), hall = [g0, (g0 + g1) / 2, g1].every(v => dtOnCorridor(plan, ...out1(v)));
        const park = low ? g1 : g0 - A.door;
        if (hall) { gaps.push([...F.P(g0, 0), ...F.P(g1, 0)]); out.push(...[g0, g1].map(q => F.R(q - 0.035, -0.07, 0.07, 0.19, 'A-DOOR', { fill: '#000' })), F.R(p, t, t, S - t, 'A-CORE', { fill: DT_STD.poche }), F.R(park, t + 0.03, A.door, 0.04, 'A-DOOR'), { ...dtLine(F.P(g0, t + 0.05), F.P(g1, t + 0.05), 'A-DOOR', 'thin'), dash: '4 3' }); }
        else { out.push(F.R(p, t + A.door + 0.05, t, S - t - A.door - 0.05, 'A-CORE', { fill: DT_STD.poche }), F.R(low ? p - 0.07 : p + t + 0.03, t + A.door + 0.05, 0.04, A.door, 'A-DOOR'), { ...dtLine(F.P(low ? p - 0.05 : p + t + 0.05, t + 0.05), F.P(low ? p - 0.05 : p + t + 0.05, t + A.door + 0.05), 'A-DOOR', 'thin'), dash: '4 3' }); keep.push(low ? [p, p + 1.1, 0, t + A.door + 0.1] : [p - 1, p + t, 0, t + A.door + 0.1]); }
        const wu = low ? a0 + 0.45 : a1 - 0.45, bu = low ? a1 - 0.32 : a0 + 0.32, side = low ? a0 + 0.04 : a1 - 0.08;
        out.push(...dtWC(F, wu, back), F.R(a0, back, A.w, T.ledge, 'A-CORE'), F.R(side, back - 0.8, 0.04, 0.7, 'A-SANITARY'), F.R(low ? wu + 0.32 : wu - 0.36, back - 0.75, 0.04, 0.7, 'A-SANITARY'));
        out.push(F.R(bu - 0.22, back - 0.4, 0.44, 0.4, 'A-SANITARY'), dtCircle(...F.P(bu, back - 0.2), 0.14, 'A-SANITARY'));
        const cu = (a0 + a1) / 2, cv = Math.max(t + 0.1 + A.turn / 2, back - 0.65 - A.turn / 2); out.push(dtCircle(...F.P(cu, cv), A.turn / 2, 'A-SANITARY', { dash: '4 3' }));
        labels.push({ at: F.P(cu, cv), text: 'ACC. WC', room: 1.3 }); count.accessible = 1; if (low) m0 = p + t; else m1 = p;
        keep.push([Math.min(a0, p), Math.max(a1, p + t), 0, F.S]);
      }
    }
    const free = dtFree(keep), M = m1 - m0, most = Math.max(1, Math.floor(M / T.cubicle + 1e-6)), hc = Math.ceil(((plan && plan.P && plan.P.hc) || 0) / 2);
    const n = role.sex === 'm' && M >= T.cubicle + 2 * T.urinalPitch - 0.05 ? Math.max(1, Math.min(Math.round((M / T.cubicle) * 0.5), Math.floor((M - 2 * T.urinalPitch + 0.05) / T.cubicle), Math.max(1, Math.ceil(hc / T.m.wc)))) : most;
    const nu = role.sex === 'm' && n < most ? Math.floor((M - n * T.cubicle) / T.urinalPitch + 0.1) : 0, w = nu ? T.cubicle : M / n, fromHigh = !(role.acc ? m0 > t + 0.01 : doors.length && F.inv((doors[0].x1 + doors[0].x2) / 2, (doors[0].y1 + doors[0].y2) / 2)[0] > F.L / 2), x0 = nu && fromHigh ? m1 - n * w : m0, walls = new Set();
    for (let i = 0; i < n; i++) {
      const u = x0 + i * w; if (!free(u, u + w, v0, S)) continue;
      const h = u + w * 0.14, r = w * 0.72;
      out.push(F.R(u, v0 - 0.02, w * 0.14, 0.04, 'A-CORE'), F.R(h + r, v0 - 0.02, w * 0.14, 0.04, 'A-CORE'), F.R(u, back, w, T.ledge, 'A-CORE'), ...dtWC(F, u + w / 2, back)); count.wc++;
      out.push(dtLine(F.P(h, v0), F.P(h, v0 + r), 'A-DOOR'), dtArc(F, h, v0, r, 0, 90, 'A-DOOR')); walls.add(i).add(i + 1);
    }
    walls.forEach(i => { const u = x0 + i * w; if (u > m0 + 0.05 && u < m1 - 0.05) out.push(F.R(u - 0.02, v0, 0.04, depth, 'A-CORE')); });
    if (nu) {                                            // urinals on the rest of that wall, screens between them
      const b0 = fromHigh ? m0 : x0 + n * w, pw = (M - n * w) / nu;
      for (let i = 0; i < nu; i++) { const u = b0 + i * pw; if (!free(u, u + pw, back - 0.35, S)) continue; out.push(F.R(u, back, pw, T.ledge, 'A-CORE'), ...dtUrinal(F, u + pw / 2, back)); count.urinal++; if (i) out.push(F.R(u - 0.015, back - 0.45, 0.03, 0.45, 'A-CORE')); }
    }
    if (v0 >= 1.0) {                                     // one vanity counter per clear stretch, bowls at 700 mm, mirror on the wall behind
      const nb = Math.floor((m1 - m0 - 0.1) / 0.7), ok = Array.from({ length: nb }, (_, i) => free(m0 + 0.05 + i * 0.7, m0 + 0.75 + i * 0.7, 0, 0.6)); let s = null;
      if (role.sex === 'm' && !count.urinal) {           // the door swing took the urinal wall: use this one, away from the door, and keep a basin
        const at = ok.map((q, i) => q ? i : -1).filter(i => i >= 0), du = doors.length ? F.inv((doors[0].x1 + doors[0].x2) / 2, (doors[0].y1 + doors[0].y2) / 2)[0] : 0; if (du < F.L / 2) at.reverse();
        at.slice(0, Math.min(2, at.length - 1)).forEach((i, j) => { ok[i] = false; const u = m0 + 0.4 + i * 0.7; out.push(...dtUrinal(F, u, t, -1)); count.urinal++; const e = u + (du < F.L / 2 ? -0.35 : 0.35); out.push(F.R(e - 0.015, t, 0.03, 0.45, 'A-CORE')); });
      }
      const fr = ok.map((q, i) => q ? i : -1).filter(i => i >= 0);
      if (plan && fr.length >= 3 && dtCleanerHost(plan) === (c.ref || c)) {   // cleaner's sink at the end away from the door
        const high = doors.length && F.inv((doors[0].x1 + doors[0].x2) / 2, (doors[0].y1 + doors[0].y2) / 2)[0] > F.L / 2, i = high ? fr[0] : fr[fr.length - 1], u = m0 + 0.05 + i * 0.7; ok[i] = false; count.cleaner = 1;
        out.push(F.R(u + 0.1, t, 0.5, 0.45, 'A-SANITARY'), F.R(u + 0.16, t + 0.06, 0.38, 0.33, 'A-SANITARY')); labels.push({ at: F.P(u + 0.35, t + 0.225), text: 'C.S.', room: 0.42 });
      }
      for (let i = 0; i <= nb; i++) { if (i < nb && ok[i]) { if (s === null) s = i; const [x, y] = F.P(m0 + 0.4 + i * 0.7, t + 0.29); out.push(dtCircle(x, y, 0.18, 'A-SANITARY'), dtCircle(x, y, 0.02, 'A-SANITARY')); count.basin++; } else if (s !== null) { out.push(F.R(m0 + 0.05 + s * 0.7, t, (i - s) * 0.7, 0.52, 'A-SANITARY'), F.R(m0 + 0.1 + s * 0.7, t, (i - s) * 0.7 - 0.1, 0.03, 'A-GLASS')); s = null; } }
    }
    const lv = v0 >= 1.0 ? (t + 0.52 + v0) / 2 : v0 / 2, us = [0.5, 0.35, 0.65, 0.22, 0.78].map(q => m0 + M * q), lu = us.find(u => free(u - 0.55, u + 0.55, lv - 0.15, lv + 0.15));
    return { prims: out, at: F.P(lu ?? (m0 + m1) / 2, lv), hz: F.hz, gaps, labels, count, sex: role.sex, name: role.sex === 'm' ? 'GENTS' : role.sex === 'f' ? 'LADIES' : 'TOILET' };
  },
  server(c, doors) {                                     // one row of racks with front and back access, cooling unit at the end
    const E = DT_STD.equip, [rw, rd] = E.rack, F = dtAway(c, doors), ok = dtFree(dtKeep(F, doors)), out = [], t = DT_CW, deep = F.S - 2 * t >= rd + 1.7, v = deep ? Math.min(F.S - t - rd - E.rackRear, Math.max(t + 0.8, F.S / 2 - rd / 2 + 0.15)) : F.S - t - rd - 0.05, cool = F.L >= 3.6 && ok(F.L - t - E.cooler - 0.05, F.L - t, v, v + rd); let a = null, z = 0;
    for (let u = t + 0.6; u + rw <= F.L - t - (cool ? E.cooler + 0.7 : 0.6) + 1e-6; u += rw) if (v > t && ok(u, u + rw, v, v + rd)) { out.push(F.R(u, v, rw, rd, 'A-CORE'), F.R(u + 0.05, v + 0.05, rw - 0.1, 0.12, 'A-CORE'), dtLine(F.P(u, v + 0.17), F.P(u + rw, v + rd), 'A-CORE', 'thin')); a = a ?? u; z = u + rw; }
    if (a != null) [[v - Math.min(E.rackFront, v - t), Math.min(E.rackFront, v - t)], [v + rd, Math.min(E.rackRear, F.S - t - v - rd)]].forEach(([q, d]) => { if (d > 0.4) out.push(F.R(a, q, z - a, d, 'A-CORE', { pen: 'thin', dash: '4 3' })); });   // service space
    if (cool) { const u = F.L - t - E.cooler - 0.05, m = u + E.cooler / 2; out.push(F.R(u, v, E.cooler, rd, 'A-CORE'), dtCircle(...F.P(m, v + rd / 2), 0.22, 'A-CORE'), dtLine(F.P(m, v + rd / 2 - 0.22), F.P(m, v + rd / 2 + 0.22), 'A-CORE', 'thin')); }
    return { prims: out, at: F.P(F.L / 2, Math.max(t + 0.3, v / 2)), max: F.hz ? c.w : c.w - 0.4 };
  },
  ahu(c, doors) {                                        // unit in three parts (filter, coil, fan) with a duct to the wall
    const F = dtAway(c, doors), ok = dtFree(dtKeep(F, doors)), t = DT_CW, E = DT_STD.equip, L = Math.min(E.ahu[0], F.L - 2 * t - 0.8), D = Math.min(E.ahu[1], F.S - 2 * t - E.ahuClear), u = (F.L - L) / 2, v = F.S - t - D - 0.15, out = [];
    if (L >= 1.2 && D >= 0.6 && ok(u, u + L, v, v + D)) {
      const cl = Math.min(E.ahuClear, v - t); if (cl > 0.3) out.push(F.R(u, v - cl, L, cl, 'A-CORE', { pen: 'thin', dash: '4 3' }));   // space to service it
      out.push(F.R(u, v, L, D, 'A-CORE'), dtLine(F.P(u + L * 0.25, v), F.P(u + L * 0.25, v + D), 'A-CORE'), dtLine(F.P(u + L * 0.5, v), F.P(u + L * 0.5, v + D), 'A-CORE'), dtCircle(...F.P(u + L * 0.75, v + D / 2), Math.min(D, L * 0.5) * 0.36, 'A-CORE'), dtCircle(...F.P(u + L * 0.75, v + D / 2), 0.06, 'A-CORE'));
      out.push({ k: 'p', layer: 'A-CORE', pen: 'thin', pts: Array.from({ length: 9 }, (_, i) => F.P(u + L * (i % 2 ? 0.19 : 0.06), v + D * i / 8)) }, dtLine(F.P(u + L * 0.25, v), F.P(u + L * 0.5, v + D), 'A-CORE', 'thin'), dtLine(F.P(u + L * 0.5, v), F.P(u + L * 0.25, v + D), 'A-CORE', 'thin'), F.R(u + L * 0.62, v + D, L * 0.26, 0.15, 'A-CORE'));
    }
    return { prims: out, at: F.P(F.L / 2, Math.max(t + 0.3, v / 2)), max: F.hz ? c.w : v };
  },
  fire(c, doors) {                                       // control panel, hose cabinet, two extinguishers
    const F = dtAway(c, doors), ok = dtFree(dtKeep(F, doors)), t = DT_CW, v = F.S - t, out = [], u = t + 0.3;
    if (F.L >= 2.4 && ok(u, u + 1.9, v - 0.3, v)) out.push(F.R(u, v - 0.22, 0.8, 0.22, 'A-CORE'), dtLine(F.P(u + 0.4, v - 0.22), F.P(u + 0.4, v), 'A-CORE', 'thin'), F.R(u + 0.95, v - 0.3, 0.6, 0.3, 'A-CORE'), dtCircle(...F.P(u + 1.25, v - 0.15), 0.12, 'A-CORE'), dtCircle(...F.P(u + 1.68, v - 0.1), 0.07, 'A-CORE'), dtCircle(...F.P(u + 1.84, v - 0.1), 0.07, 'A-CORE'));
    return { prims: out, at: F.P(F.L / 2, F.S * 0.45) };
  },
  stair(c, doors) {
    const F = dtFrame(c), out = [], land = Math.min(1.2, F.L * 0.25), mid = F.S / 2, run = F.L - 2 * land, n = Math.max(3, Math.floor(run / 0.28));
    for (let i = 0; i <= n; i++) { const u = land + i * run / n; out.push(dtLine(F.P(u, DT_CW), F.P(u, mid - 0.06), 'A-CORE', 'thin'), dtLine(F.P(u, mid + 0.06), F.P(u, F.S - DT_CW), 'A-CORE', 'thin')); }
    out.push(F.R(land, mid - 0.06, run, 0.12, 'A-CORE'));
    const v = F.S * 0.75, a = F.P(land + 0.15, v), b = F.P(F.L - land - 0.15, v), hd = F.L - land - 0.35;
    out.push(dtLine(a, b, 'A-CORE'), dtCircle(a[0], a[1], 0.07, 'A-CORE', { fill: '#fff' }), dtLine(b, F.P(hd, v - 0.12), 'A-CORE'), dtLine(b, F.P(hd, v + 0.12), 'A-CORE'));
    const m = F.L / 2, z = F.S * 0.25;                   // break line across the lower flight
    out.push({ k: 'p', layer: 'A-CORE', pts: [F.P(m - 0.25, DT_CW), F.P(m - 0.08, z - 0.1), F.P(m + 0.12, z - 0.18), F.P(m - 0.12, z + 0.18), F.P(m + 0.08, z + 0.1), F.P(m + 0.25, mid - 0.06)] });
    const far = doors.some(d => F.inv((d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2)[0] < F.L / 2);   // name on the landing away from the door
    return { prims: out, at: F.P(far ? F.L - land / 2 : land / 2, F.S / 2), max: F.hz ? land : c.w };
  },
  lift(c, doors, plan) {
    const l = (plan.cores || []).find(q => q.type === 'lobby' && dtOverlap(q, c, 0.1)), F0 = dtFrame(c), lm = l && F0.inv(l.x + l.w / 2, l.y + l.h / 2);
    const F = dtFrame(c, !!lm && lm[1] < F0.S / 2), out = [], gaps = [], ats = [], n = Math.max(1, Math.round(F.L / Math.max(2.2, F.S))), w = F.L / n;
    for (let i = 0; i < n; i++) {
      const u = i * w, cu = u + 0.25, cv = 0.25, lu = w - 0.5, lv = F.S - 0.6, g = [...F.P(u + w * 0.28, F.S), ...F.P(u + w * 0.72, F.S)];
      if (i) out.push(F.R(u - 0.05, 0.1, 0.1, F.S - 0.2, 'A-CORE', { fill: DT_STD.poche }));
      out.push(F.R(cu, cv, lu, lv, 'A-CORE'), dtLine(F.P(cu, cv), F.P(cu + lu, cv + lv), 'A-CORE', 'thin'), dtLine(F.P(cu + lu, cv), F.P(cu, cv + lv), 'A-CORE', 'thin'),
        F.R(u + w * 0.28, F.S - 0.2, w * 0.24, 0.04, 'A-CORE'), F.R(u + w * 0.48, F.S - 0.14, w * 0.24, 0.04, 'A-CORE'));
      gaps.push(g); ats.push(F.P(u + w / 2, cv + lv / 2));
    }
    return { prims: out, gaps, ats, max: F.hz ? w : c.w };
  },
  shaft(c, doors, plan) {                                // crossed void, its service, and an access panel on a corridor side (a proposal, not one of the plan's doors)
    const kind = dtShaftKind(plan, c.ref || c), t = DT_CW, o = c.ref || c, a = DT_STD.shaftPanel / 2, gaps = [], out = [dtLine([c.x + t, c.y + t], [c.x + c.w - t, c.y + c.h - t], 'A-CORE', 'thin'), dtLine([c.x + c.w - t, c.y + t], [c.x + t, c.y + c.h - t], 'A-CORE', 'thin')];
    const s = [[o.x + o.w / 2, o.y, 0, -1], [o.x + o.w / 2, o.y + o.h, 0, 1], [o.x, o.y + o.h / 2, -1, 0], [o.x + o.w, o.y + o.h / 2, 1, 0]].find(q => (q[2] ? o.h : o.w) >= 2 * a + 0.5 && dtOnCorridor(plan, q[0] + q[2] * 0.5, q[1] + q[3] * 0.5)), F = dtFrame(c);
    if (s) { const [x, y, nx, ny] = s, wx = Math.abs(ny) * a, wy = Math.abs(nx) * a; gaps.push([x - wx, y - wy, x + wx, y + wy]); const q = nx ? [x - (nx > 0 ? 0.05 : 0), y - wy, 0.05, 2 * wy] : [x - wx, y - (ny > 0 ? 0.05 : 0), 2 * wx, 0.05]; out.push(dtRect(...q, 'A-DOOR'), nx ? dtLine([q[0], y], [q[0] + 0.05, y], 'A-DOOR') : dtLine([x, q[1]], [x, q[1] + 0.05], 'A-DOOR')); }
    if (kind && F.S >= 1 && F.L >= 1.6) {                 // risers at the end away from the panel
      const low = !(s && F.inv(s[0], s[1])[0] < F.L / 2), at = d => low ? t + d : F.L - t - d, m = F.S / 2, R = (d, v, l, w) => F.R(low ? at(d) : at(d) - l, v, l, w, 'A-CORE', { fill: '#fff' }), X = (d, v, l, w) => { const u = low ? at(d) : at(d) - l; return [R(d, v, l, w), dtLine(F.P(u, v), F.P(u + l, v + w), 'A-CORE', 'thin'), dtLine(F.P(u + l, v), F.P(u, v + w), 'A-CORE', 'thin')]; }, C = (v, r) => dtCircle(...F.P(at(0.28), v), r, 'A-CORE', { fill: '#fff' });
      if (kind === 'plumbing') out.push(C(m - 0.33, 0.08), C(m - 0.1, 0.08), C(m + 0.12, 0.055), C(m + 0.32, 0.035));       // soil, waste, vent, water
      else if (kind === 'fire') out.push(C(m - 0.2, 0.08), C(m + 0.2, 0.08), dtLine(F.P(at(0.2), m + 0.12), F.P(at(0.36), m + 0.28), 'A-CORE'), dtLine(F.P(at(0.2), m + 0.28), F.P(at(0.36), m + 0.12), 'A-CORE'));   // riser, valve
      else if (kind === 'hvac') out.push(...X(0.1, m - 0.45, 0.4, 0.4), R(0.1, m + 0.05, 0.4, 0.4), dtLine(F.P(at(0.1), m + 0.05), F.P(at(0.5), m + 0.45), 'A-CORE', 'thin'));   // supply, return
      else if (kind === 'exhaust') out.push(...X(0.1, m - 0.2, 0.4, 0.4));
      else out.push(...[0, 1].slice(0, kind === 'electrical' ? 2 : 1).flatMap(i => [R(0.1 + i * 0.22, m - 0.4, 0.14, 0.8), ...[-0.2, 0, 0.2].map(q => dtLine(F.P(at(0.1 + i * 0.22), m + q), F.P(at(0.24 + i * 0.22), m + q), 'A-CORE', 'thin'))]));   // trays
    }
    return { prims: out, gaps, name: kind ? DT_STD.shaft[kind] + ' SHAFT' : 'SHAFT', max: c.w - 0.3 };
  },
  elec(c, doors) {                                       // panels on the wall away from the door, working space dashed; UPS and batteries where the room is big enough
    const F = dtAway(c, doors || []), ok = dtFree(dtKeep(F, doors || [])), t = DT_CW, out = [], E = DT_STD.equip, pv = F.S - t - E.panel[1]; let a = null, z = 0;
    for (let u = 0.2; u + 0.6 <= F.L - 0.2 + 1e-6; u += 0.7) if (ok(u, u + 0.6, pv, pv + 0.3)) { out.push(F.R(u, pv, 0.6, 0.3, 'A-CORE'), dtLine(F.P(u, pv), F.P(u + 0.6, pv + 0.3), 'A-CORE', 'thin')); a = a ?? u; z = u + 0.6; }
    const cl = Math.min(E.panelClear, pv - t); if (a != null && cl > 0.5) out.push(F.R(a, pv - cl, z - a, cl, 'A-CORE', { pen: 'thin', dash: '4 3' }));
    const ups = F.S >= 2.9 && F.L >= 3 && ok(t + 0.1, t + 2.6, t, t + 0.8);
    if (ups) { out.push(F.R(t + 0.1, t + 0.05, E.ups[0], E.ups[1], 'A-CORE'), F.R(t + 1, t + 0.05, E.battery[0], E.battery[1], 'A-CORE'), dtTagText(F, t + 0.5, t + 0.42, 'UPS', 0.14), dtTagText(F, t + 1.75, t + 0.42, 'BATT.', 0.14)); for (let i = 1; i < 3; i++) out.push(dtLine(F.P(t + 1 + i * 0.5, t + 0.05), F.P(t + 1 + i * 0.5, t + 0.2), 'A-CORE', 'thin')); }
    return { prims: out, at: F.P(F.L / 2, ups ? 1.35 : pv * 0.5), max: F.hz ? c.w : F.S * 0.6 };
  }
};
const DT_CORE_NAME = { wash: 'TOILET', stair: 'STAIR', lift: 'LIFT', lobby: 'LIFT LOBBY', shaft: 'SHAFT', elec: 'ELEC.', server: 'SERVER', ahu: 'A.H.U.', fire: 'FIRE CONTROL' };
function dtCores(plan, only) {                           // only: index of one core, or nothing for all
  const out = [];
  (plan.cores || []).forEach((c, i) => {
    if (only != null && i !== only) return;
    const doors = dtCoreDoors(plan, c), d = (DT_CORE[c.type] || (() => ({ prims: [] })))(dtInner(plan, c), doors, plan), nm = d.name || (DT_CORE_NAME[c.type] ?? 'SERVICE');
    out.push(...dtCoreWall(c, [...doors.map(q => [q.x1, q.y1, q.x2, q.y2]), ...(d.gaps || [])], dtCoreSides(plan, c)), ...d.prims);
    const ats = d.ats || [d.at || [c.x + c.w / 2, c.y + c.h / 2]], turn = c.type === 'wash' && !d.hz, room = turn ? c.h : Math.min(d.max || c.w, c.w);
    (d.labels || []).forEach(l => out.push(dtText(l.at[0], l.at[1], l.text, Math.min(0.2, l.room / (l.text.length * 0.72)), { rot: turn ? -90 : 0, halo: true })));
    ats.forEach(at => out.push(dtText(at[0], at[1], nm, Math.min(0.26, (room - 0.2) / (nm.length * 0.72)), { bold: true, rot: turn ? -90 : 0, halo: true })));
  });
  return out;
}
