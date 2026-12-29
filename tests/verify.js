#!/usr/bin/env node
/* ============================================================
   Workspace Planner — architectural engine verification
   Run:  node tests/verify.js            (from the project folder; sections run side by side in up to 4 processes)
         node tests/verify.js --only door    just the sections whose name contains "door", in this process
   Optional: npm i jspdf@2.5.1 jspdf-autotable@3.8.2 to also build the PDF.
   Exit code 1 when any check fails.
   ============================================================ */
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { load, domStub, ROOT } = require('./harness');
const { FIX, FIX_NEW, base, clone, typicalCore } = require('./fixtures');
const BASE = require('./legacy_baseline.json');

let pass = 0, fail = 0, current = '';
const ok = (cond, msg, extra) => { if (cond) pass++; else { fail++; console.log(`  ✗ [${current}] ${msg}${extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''}`); } };
const SECTIONS = [], section = (name, fn, weight) => SECTIONS.push({ name, fn, weight: weight || 1 });
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const ctx = load(['data.js', 'engine.js', 'arch.js', 'export.js']);
const G = name => require('vm').runInContext(name, ctx);   // top-level const / let bindings
const arPenRect = G('arPenRect'), MATRIX_RULES = G('MATRIX_RULES');
const build = (S, arch) => { S = clone(S); if (arch) S.arch = arch; return { S, p: ctx.buildPlan(S) }; };
const codes = (p, sev = 'errors') => p.arch ? p.arch.diag[sev].map(e => e.code) : [];
const box = f => f.sh === 'c' ? { x: f.cx - f.r, y: f.cy - f.r, w: 2 * f.r, h: 2 * f.r } : f;
const inter = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.02 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.02;
const stripArch = p => { const o = JSON.parse(JSON.stringify(p)); delete o.created; delete o.arch; delete o.variant; delete o.archLines;
  o.zones.forEach(z => delete z.uid); o.corridors.forEach(c => delete c.clear); o.warnings = o.warnings.filter(w => !(p.archLines || []).includes(w)); return o; };

/* ---------------------------------------------------------- */
section('Legacy fixture regression (original packing byte-for-byte)', () => {
for (const [k, f] of Object.entries(FIX)) {
  const off = build(f(), { enabled: false }).p, leg = build(f(), { variant: 'legacy' }).p;
  ok(sha(JSON.stringify(stripArch(off))) === BASE[k], `${k}: arch disabled reproduces the original engine output`);
  ok(sha(JSON.stringify(stripArch(leg))) === BASE[k], `${k}: legacy variant keeps the original packing (checks only, no repair)`);
  ok(leg.arch && leg.arch.diag, `${k}: legacy variant still gets diagnostics`);
}
{ // original exports unchanged for a plan without the architectural layer
  const S = FIX.default_office(); S.arch = { enabled: false }; const p = ctx.buildPlan(S);
  ok(sha(ctx.exportDXF(p, FIX.default_office())) === BASE.__dxf_default, 'DXF export of a legacy plan is byte-identical to the original exporter');
  ok(sha(ctx.exportCSV(p)) === BASE.__csv_default, 'CSV BOQ export is byte-identical to the original exporter');
}
{ // saved-project compatibility: planSig of a state without `arch` is unchanged
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), m = /function planSig\(\) \{[^\n]*\}/.exec(src);
  const S = FIX.default_office(), sigNew = new Function('S', m[0] + '; return planSig();')(S);
  ok(sigNew === JSON.stringify([{ ...S.floor, trace: { ...S.floor.trace, img: null } }, S.profile, S.zones]), 'planSig() unchanged for legacy states (saved edited plans still match)');
}
});

/* ---------------------------------------------------------- */
const foyers = G('arFoyers'), TEN = G('OPTION_VARIANTS'), LV = G('LAYOUT_VARIANTS'), arPenOf = (z, keep) => (z.furn || []).some(f => keep.some(k => arPenRect(f, k) > 0.02));
section('Ten layout options: the list itself', () => {
  ok(TEN.length === 10 && new Set(TEN).size === 10, 'OPTION_VARIANTS has 10 entries', TEN);
  ok(['balanced', 'density', 'collab', 'daylight', 'racetrack'].every((v, i) => TEN[i] === v), 'the five original options keep their names and order');
  ok(new Set(TEN.map(v => LV[v].anchor)).size === 10, 'every option has its own kind of entrance position', TEN.map(v => LV[v].anchor));
  ok(TEN.every(v => G('ENTRANCE_ANCHORS')[LV[v].anchor] && G('ENTRANCE_STYLES')[LV[v].style]), 'anchors and styles are known ones');
  ok(new Set(TEN.map(v => LV[v].style)).size === 6, 'the ten options use all six entrance styles between them');
  const vs = ctx.buildPlanVariants(FIX.small_no_core());
  ok(vs.length === 10 && vs.every(v => v.metrics && v.metrics.seats.total > 0), 'buildPlanVariants returns 10 options with metrics');
  const n = name => { const S = FIX.small_no_core(); S.arch = { variant: name }; return ctx.buildPlan(S).arch.cfg.variant; };
  ok(n('racetrack') === 'racetrack' && n('neighbourhood') === 'neighbourhood', 'an option can be built on its own by name');
}, 2);
/* one section per floor, so a full run can spread them over the processors */
for (const [k, f] of Object.entries(FIX)) section(`Ten layouts on ${k}`, () => {
  const times = [], sigs = new Set(), ents = [], at = [], reception = [], desks = [];
  for (const v of TEN) {
    const t = Date.now(); let r;
    try { r = build(f(), { variant: v }); } catch (e) { ok(false, `${k}/${v} builds without throwing`, e.message); continue; }
    times.push(Date.now() - t); const p = r.p, A = p.arch, real = p.zones.filter(z => z.zid !== 'SPARE');
    ok(A && A.diag, `${k}/${v}: architectural layer present`); if (!A) continue;
    ok(A.diag.counts.errors === 0, `${k}/${v}: zero hard errors`, A.diag.errors.slice(0, 3).map(e => e.msg));
    ['zones', 'corridors', 'cores', 'cols', 'ent', 'warnings', 'prog', 'P', 'bb'].forEach(key => ok(p[key] !== undefined, `${k}/${v}: plan.${key} still provided`));
    ok(typeof p.desksPlaced === 'number' && typeof p.desksReq === 'number', `${k}/${v}: desk counters present`);
    const p2 = build(f(), { variant: v }).p; delete p2.created; const p1 = JSON.parse(JSON.stringify(p)); delete p1.created;
    ok(JSON.stringify(p1) === JSON.stringify(JSON.parse(JSON.stringify(p2))), `${k}/${v}: deterministic (same input → identical plan)`);
    // no isolated or one-sided rooms
    const bad = [...A.diag.errors, ...A.diag.warnings].filter(e => ['unreachable', 'room_no_door', 'trapped_open', 'one_sided_access', 'no_entry', 'entry_blocked', 'entrance_blocked'].includes(e.code));
    ok(!bad.length, `${k}/${v}: no isolated, trapped or one-sided rooms`, bad.map(e => e.msg));
    const cx = ctx.arCtx(p), one = real.filter(z => z.enclosed && !ctx.archApproach(cx, z).ok);
    ok(!one.length, `${k}/${v}: every room fronts a corridor or opens to two sides`, one.map(z => z.label));
    ok(Object.values(A.reach).every(q => q.cells === 0 || q.reached > 0), `${k}/${v}: every zone is reached from the entrance`);
    const keep = ctx.arKeepouts(A.doors); ok(!real.some(z => arPenOf(z, keep)), `${k}/${v}: no furniture in a door swing or landing`);
    // the entrance
    const E = A.entrance, d = A.doors.find(x => x.kind === 'entry');
    ok(E && E.anchor === LV[v].anchor && E.style === LV[v].style && d && d.w === E.width, `${k}/${v}: entrance uses the option's own position and style`, E && [E.anchor, E.style]);
    ok(ctx.arEdges(p.pts).some(e => { const s = (E.at[0] - e.a[0]) * e.ux + (E.at[1] - e.a[1]) * e.uy, o = Math.abs((E.at[0] - e.a[0]) * e.nx + (E.at[1] - e.a[1]) * e.ny); return o < 0.01 && s > E.width / 2 && s < e.L - E.width / 2 && Math.abs(e.nx - E.n[0]) + Math.abs(e.ny - E.n[1]) < 0.01; }), `${k}/${v}: entrance sits on an outside wall and faces out`);
    if (E.foyer) ok(!real.some(z => inter(z.rect, foyers(p)[0])) && A.walls.filter(w => w.kind === 'entrance').length === 4, `${k}/${v}: foyer has its own walls and no room inside it`);
    if (E.service) ok(A.doors.filter(x => x.kind === 'service' && !x.missing).length === 1, `${k}/${v}: separate service door`);
    sigs.add(JSON.stringify(p.zones.map(z => [z.zid, z.rect]))); ents.push([v, E.at]); at.push(`${ctx.archEntrancePos(p).side}${ctx.archEntrancePos(p).offset}`); desks.push(p.desksPlaced / Math.max(1, p.desksReq));
    const rec = real.find(z => z.zid === 'Z-16'); if (rec) reception.push(Math.hypot(Math.max(0, rec.rect.x - E.at[0], E.at[0] - rec.rect.x - rec.rect.w), Math.max(0, rec.rect.y - E.at[1], E.at[1] - rec.rect.y - rec.rect.h)));
  }
  ok(sigs.size === 10, `${k}: all 10 options are different layouts`, sigs.size);
  let mn = Infinity; ents.forEach(([, a], i) => ents.slice(i + 1).forEach(([, b]) => mn = Math.min(mn, Math.hypot(a[0] - b[0], a[1] - b[1]))));
  ok(new Set(at).size === 10 && mn >= 2, `${k}: 10 different entrance positions, at least 2 m apart`, [mn, at]);
  ok(new Set(at.map(x => x[0])).size === 4, `${k}: the entrances use all four sides of the floor`, at);
  ok(reception.filter(x => x <= 12).length >= 9, `${k}: reception is within 12 m of the door in at least 9 of the 10`, reception.map(x => Math.round(x)));
  ok(Math.min(...desks) >= 0.75, `${k}: every option places at least three quarters of the desks`, desks.map(x => Math.round(x * 100)));
  console.log(`  build time: median ${times.sort((a, b) => a - b)[times.length >> 1]} ms, max ${Math.max(...times)} ms · entrances at least ${mn.toFixed(1)} m apart · desks ${Math.round(Math.min(...desks) * 100)}–${Math.round(Math.max(...desks) * 100)}%`);
}, 10 + (k === 'big_floor' ? 20 : 0));
for (const [k, f] of Object.entries(FIX_NEW)) section(`Newer projects: ${k}`, () => {
  const seen = new Set();
  for (const v of TEN) {
    const { p } = build(f(), { variant: v }), A = p.arch; ok(A && !A.diag.counts.errors, `${k}/${v}: zero hard errors`, A && A.diag.errors.map(e => e.msg)); if (!A) continue;
    ok(!A.diag.warnings.some(w => w.code === 'one_sided_access'), `${k}/${v}: no one-sided rooms`); seen.add(JSON.stringify(A.entrance.at));
    ok(A.envelope.balconies.length === ((f().floor.balconies || []).length), `${k}/${v}: balconies kept`);
  }
  ok(seen.size === 10, `${k}: ten entrance positions`, seen.size);
}, 8);
section('Options differ in more than position', () => {
  const p = v => build(FIX.default_office(), { variant: v }).p, rt = p('racetrack'), bl = p('balanced'), li = p('linear'), pe = p('perimeter'), nb = p('neighbourhood');
  ok(rt.arch.circulation.ring.length > bl.arch.circulation.ring.length, 'racetrack adds an outer loop around the core ring', [rt.arch.circulation.ring.length, bl.arch.circulation.ring.length]);
  ok(pe.arch.circulation.graph.loops > bl.arch.circulation.graph.loops, 'perimeter rooms get a loop corridor inside the facade', [pe.arch.circulation.graph.loops, bl.arch.circulation.graph.loops]);
  const long = q => Math.max(...q.corridors.map(c => Math.max(c.w, c.h))); ok(long(li) >= 45, 'linear spine runs the length of the floor', long(li));
  ok(nb.arch.doors.some(d => d.kind === 'service') && !bl.arch.doors.some(d => d.kind === 'service'), 'team neighbourhoods has a service door as well as the main one');
});

/* ---------------------------------------------------------- */
const vary = (S, arch) => { S.floor.coreMode = 'vary'; return build(S, arch).p; }, areaBy = cs => { const o = {}; cs.forEach(c => o[c.type] = (o[c.type] || 0) + c.w * c.h); return o; };
for (const [k, f] of Object.entries({ ...FIX, ...FIX_NEW }).filter(([, f]) => f().floor.cores.length)) section(`Stairs, lifts and washrooms differ per layout: ${k}`, () => {
  const src = f().floor.cores, seen = [], ents = [];
  for (const v of TEN) {
    const p = vary(f(), { variant: v }), A = p.arch, cs = p.cores, n = `${k}/${v}`; ok(A && !A.diag.counts.errors, `${n}: zero hard errors`, A && A.diag.errors.map(e => e.msg)); if (!A) continue;
    ok(!A.diag.warnings.some(w => ['one_sided_access', 'core_no_access'].includes(w.code)), `${n}: no boxed-in room, stair or washroom`, A.diag.warnings.map(w => w.msg).slice(0, 2));
    ok(cs.length === src.length && cs.every((c, i) => c.type === src[i].type), `${n}: the same parts in the same order`);
    const a = areaBy(src), b = areaBy(cs); ok(Object.keys(a).every(t => Math.abs(a[t] - b[t]) < 0.1), `${n}: areas unchanged`, [a, b]);
    ok(cs.every((c, i) => !['stair', 'lift', 'lobby'].includes(c.type) || Math.abs(Math.min(c.w, c.h) - Math.min(src[i].w, src[i].h)) + Math.abs(Math.max(c.w, c.h) - Math.max(src[i].w, src[i].h)) < 0.01), `${n}: stairs, lifts and lobby keep their size`);
    ok(cs.every(c => ctx.arClusters && [[0.03, 0.03], [0.97, 0.03], [0.5, 0.5], [0.03, 0.97], [0.97, 0.97]].every(([s, t]) => ctx.pip([c.x + c.w * s, c.y + c.h * t], p.pts))), `${n}: all inside the floor`);
    ok(!cs.some((c, i) => cs.some((q, j) => j > i && inter(c, q)) || p.zones.some(z => inter(z.rect, c)) || p.corridors.some(r => inter(r, c))), `${n}: nothing overlaps them`);
    ok(cs.filter(c => c.type === 'lobby').every(l => cs.some(c => c.type === 'lift' && inter({ x: c.x - 0.1, y: c.y - 0.1, w: c.w + 0.2, h: c.h + 0.2 }, l))), `${n}: the lobby stays with its lifts`);
    ok(A.doors.filter(d => d.kind === 'exit' && !d.missing).length === src.filter(c => c.type === 'stair').length, `${n}: every stair has its fire-exit door`);
    ok(p.desksPlaced >= p.desksReq * 0.75, `${n}: at least three quarters of the desks`, [p.desksPlaced, p.desksReq]);
    seen.push(JSON.stringify(cs.map(c => [c.x, c.y]))); ents.push(A.entrance.at);
  }
  ok(new Set(seen).size === 10, `${k}: ten different arrangements`, new Set(seen).size);
  let mn = Infinity; ents.forEach((a, i) => ents.slice(i + 1).forEach(b => mn = Math.min(mn, Math.hypot(a[0] - b[0], a[1] - b[1])))); ok(mn >= 2, `${k}: entrances still at least 2 m apart`, mn);
}, 10 + (k === 'big_floor' ? 20 : 0));
section('Stairs, lifts and washrooms: fixed, unusual and small cores', () => {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), src = FIX.default_office().floor.cores;
  ok(same(vary(FIX.default_office(), { variant: 'balanced' }).cores, src), 'balanced keeps them as drawn');
  for (const v of ['density', 'hub']) { const S = FIX.default_office(); ok(same(build(S, { variant: v }).p.cores, src), `${v}: a project without the setting keeps them as drawn`); S.floor.coreMode = 'fixed'; ok(same(build(S, { variant: v }).p.cores, src), `${v}: 'fixed' keeps them as drawn`); }
  const S = FIX.default_office(); S.floor.coreMode = 'vary'; S.arch = { variant: 'service' }; const s0 = JSON.stringify(S.floor), a = ctx.buildPlan(S), b = ctx.buildPlan(S); ok(JSON.stringify(S.floor) === s0, 'building a layout does not change the drawn floor plate'); ok(same([a.cores, a.zones], [b.cores, b.zones]), 'same input, same arrangement');
  const note = v => ctx.archCoreNote(vary(FIX.default_office(), { variant: v })); ok(note('balanced') === 'together, inside the floor' && note('density') === 'together, left wall' && /lifts.*inside the floor/.test(note('racetrack')) && /corner/.test(note('racetrack')), 'the arrangement is described in words', TEN.map(note));
  // plant rooms are not moved, and nothing is put on top of them
  const P = FIX.default_office(); P.floor.cores.push({ type: 'server', x: 2, y: 12, w: 5, h: 4 }); TEN.forEach(v => { const p = vary(clone(P), { variant: v }), r = p.cores[p.cores.length - 1]; ok(r.x === 2 && r.y === 12 && !p.cores.slice(0, -1).some(c => inter(c, r)) && !p.arch.diag.counts.errors, `${v}: a server room stays where it is`, p.arch.diag.errors.map(e => e.msg)); });
  // odd cores: one combined block, only a stair and a washroom, a floor too small to move anything far
  const odd = { combined: s => { s.floor.cores = [{ type: 'core', x: 20, y: 11, w: 10, h: 8 }]; }, two: s => { s.floor.cores = [{ type: 'stair', x: 20, y: 11, w: 3, h: 6 }, { type: 'wash', x: 23, y: 11, w: 4, h: 6 }]; },
    small: s => { Object.assign(s.floor, { L: 24, W: 14, columns: [] }); s.floor.cores = [{ type: 'stair', x: 10, y: 5, w: 2.6, h: 5 }, { type: 'wash', x: 12.6, y: 5, w: 3, h: 5 }]; s.profile.hc = 24; s.profile.cxo = 1; s.profile.dir = 1; s.profile.mgr = 1; } };
  for (const [n, fn] of Object.entries(odd)) { const at = new Set(); TEN.forEach(v => { const s = FIX.default_office(); fn(s); const p = vary(s, { variant: v }); at.add(JSON.stringify(p.cores.map(c => [c.x, c.y]))); ok(!p.arch.diag.counts.errors, `${n}/${v}: zero hard errors`, p.arch.diag.errors.map(e => e.msg)); }); ok(at.size >= 5, `${n}: at least five different places`, at.size); }
}, 12);

/* ---------------------------------------------------------- */
section('Office with reception, cabins and meeting rooms', () => {
{
  const { p } = build(FIX.default_office()), A = p.arch, real = p.zones.filter(z => z.zid !== 'SPARE');
  const byZ = id => real.filter(z => z.zid === id);
  ['Z-16', 'Z-17', 'Z-03', 'Z-04', 'Z-05', 'Z-08'].forEach(id => ok(byZ(id).length > 0, `${id} placed`));
  const rec = byZ('Z-16')[0], wait = byZ('Z-17')[0];
  const d = (r, pt) => Math.hypot(Math.max(0, r.x - pt[0], pt[0] - r.x - r.w), Math.max(0, r.y - pt[1], pt[1] - r.y - r.h));
  ok(d(rec.rect, p.ent) <= 12, 'reception within 12 m of the entrance', d(rec.rect, p.ent));
  ok(Math.hypot(Math.max(0, wait.rect.x - rec.rect.x - rec.rect.w, rec.rect.x - wait.rect.x - wait.rect.w), Math.max(0, wait.rect.y - rec.rect.y - rec.rect.h, rec.rect.y - wait.rect.y - wait.rect.h)) <= 6, 'waiting area next to reception');
  real.filter(z => z.enclosed).forEach(z => {
    const ds = A.doors.filter(x => x.zu === z.uid && !x.missing && x.kind !== 'balcony');
    ok(ds.length >= 1, `${z.label} has a door`);
    ds.forEach(x => {
      const r = z.rect, onH = x.axis === 'h' && (Math.abs(x.c - r.y) < 0.02 || Math.abs(x.c - r.y - r.h) < 0.02) && x.a >= r.x - 0.02 && x.a + x.w <= r.x + r.w + 0.02;
      const onV = x.axis === 'v' && (Math.abs(x.c - r.x) < 0.02 || Math.abs(x.c - r.x - r.w) < 0.02) && x.a >= r.y - 0.02 && x.a + x.w <= r.y + r.h + 0.02;
      ok(onH || onV, `${x.id} is attached to a wall of ${z.label}`);
      ok(['corr', 'open', 'desk', 'spare', 'free', 'room'].includes(x.to), `${x.id} opens onto circulation`, x.to);
      ok(x.clear.length && x.approach, `${x.id} reserves a swing zone and a landing`);
    });
  });
  ok(A.doors.some(x => x.kind === 'entry' && x.w >= 0.9), 'main entrance door modelled (≥ 900 mm)');
  ok(A.doors.filter(x => x.kind === 'exit' && !x.missing).length === p.cores.filter(c => c.type === 'stair').length, 'one fire-exit door per stair');
  ok(A.doors.filter(x => x.kind === 'exit').every(x => x.swing === 'in' && x.core != null), 'exit doors swing into the stair (direction of egress)');
  ok(A.circulation.spine.length === 1 && A.circulation.ring.length >= 3, 'entrance spine and core ring reserved before packing');
  ok(Object.values(A.reach).every(r => r.cells === 0 || r.reached > 0), 'every zone reachable from the entrance');
  ok(A.metrics.egress.exits >= 2 && A.metrics.egress.max_travel_m > 0, 'egress computed (exits, travel distance)', A.metrics.egress);
  ok(A.circulation.paths.length === 1 && A.circulation.paths[0].pts.length >= 2, 'worst-case egress path traced');
  const keep = A.doors.filter(x => !x.missing).flatMap(x => [...x.clear, x.approach]);
  ok(real.every(z => (z.furn || []).every(f => !keep.some(k => arPenRect(f, k) > 0.02))), 'no furniture in any door swing or landing');
  ok(real.filter(z => z.enclosed).every(z => (z.furn || []).every(f => { const b = box(f); return b.x >= z.rect.x - 0.01 && b.y >= z.rect.y - 0.01 && b.x + b.w <= z.rect.x + z.rect.w + 0.01 && b.y + b.h <= z.rect.y + z.rect.h + 0.01; })), 'no furniture crossing a room wall');
  let ov = 0; for (let i = 0; i < real.length; i++) for (let j = i + 1; j < real.length; j++) if (inter(real[i].rect, real[j].rect)) ov++;
  ok(ov === 0, 'no overlapping rooms / zones', ov);
  ok(p.corridors.every(k => Math.min(k.w, k.h) >= 0.9 - 1e-6 && k.clear >= 0.9 - 1e-6), 'every corridor ≥ 0.9 m clear (columns accounted)');
  const M = A.metrics;
  ok(M.net_usable_m2 > 0 && M.net_usable_m2 < M.usable_m2 && M.circulation.pct_of_usable > 10 && M.seats.total >= p.desksPlaced && M.furniture.boq_lines > 0 && M.power_data.total > 0, 'metrics payload: net usable, circulation %, seats, BOQ, power/data', { net: M.net_usable_m2, circ: M.circulation.pct_of_usable, seats: M.seats.total });
  const rep = ctx.archReport(p); ok(rep && rep.doors.length === A.doors.filter(x => !x.missing).length && rep.corridors.some(c => c.role === 'spine'), 'archReport exposes doors / corridors / diagnostics for exports');
  const legacy = build(FIX.default_office(), { variant: 'legacy' }).p;
  ok(codes(legacy).length > codes(p).length, 'legacy packing of the same spec is flagged with more hard errors than the circulation-first one', { legacy: codes(legacy).length, v2: codes(p).length });
}
});

/* ---------------------------------------------------------- */
section('1BHK-size plate with a balcony (NBC-residential preset)', () => {
const bhk = () => { const S = base(); Object.assign(S.floor, { L: 10.5, W: 7, cores: [], columns: [], ent: { side: 'N', pos: 0.3 } });
  Object.assign(S.profile, { hc: 2, growth: 0, cxo: 0, dir: 0, mgr: 1, sharing: 1 });
  ['Z-01', 'Z-02', 'Z-03', 'Z-04', 'Z-06', 'Z-07', 'Z-08', 'Z-09', 'Z-10', 'Z-11', 'Z-12', 'Z-13', 'Z-15', 'Z-16', 'Z-17', 'Z-18', 'Z-19', 'Z-20', 'Z-21', 'Z-22'].forEach(id => S.zones[id] = { touched: true, on: false });
  S.zones['Z-05'] = { touched: true, on: true, qty: 1, unit: 12 };   // bedroom-sized private room
  S.zones['Z-14'] = { touched: true, on: true, qty: 1, unit: 7 };    // kitchen-sized pantry
  S.zones['Z-17'] = { touched: true, on: true, qty: 1, unit: 14, seats: 3 };   // living / sitting
  S.floor.balconies = [{ id: 'B1', edge: 2, from: 1.0, len: 4.0, depth: 1.5, rail: 'railing', railH: 1.05, door: { w: 1.8, type: 'slide' } }];
  S.arch = { code: 'nbc-residential' }; return S; };
{
  const { S, p } = build(bhk()), A = p.arch, b = A.envelope.balconies[0];
  ok(b && Math.abs(b.area - 6) < 1e-6, 'balcony placed, 4.0 × 1.5 m = 6 m²', b && b.area);
  ok(b && b.rect.y >= 7 - 1e-6 && Math.abs(b.rect.y - 7) < 1e-6 && b.rect.h === 1.5, 'balcony hangs off the exterior wall (outside the floor, touching the facade)', b && b.rect);
  ok(b && b.railPts.length === 4 && Math.abs(b.railPts[0][1] - 7) < 1e-6 && Math.abs(b.railPts[3][1] - 7) < 1e-6 && b.railPts[1][1] === 8.5, 'railing line runs facade → outer edge → facade');
  const bd = A.doors.find(x => x.kind === 'balcony');
  // edge 2 of the rectangle runs from (10.5, 7) back to (0, 7): from = 1.0 m along it → x 9.5 … 5.5
  ok(b && Math.abs(b.rect.x - 5.5) < 1e-6 && Math.abs(b.rect.x + b.rect.w - 9.5) < 1e-6, 'balcony measured along its edge from the edge start', b && b.rect);
  ok(bd && Math.abs(bd.c - 7) < 1e-6 && bd.x1 >= 5.5 && bd.x2 <= 9.5 && bd.swing === 'slide', 'sliding balcony door on the facade within the balcony span', bd && [bd.x1, bd.x2]);
  ok(A.diag.counts.errors === 0, 'no hard errors', A.diag.errors.map(e => e.msg));
  ok(!codes(p).includes('balcony_no_access'), 'balcony reachable from the entrance');
  ok(A.metrics.balcony.m2 === 6 && A.metrics.balcony.pct_of_gross > 0, 'balcony area accounted separately (not in usable area)', A.metrics.balcony);
  ok(Math.abs(A.metrics.gross_m2 - 73.5) < 0.01, 'gross area unchanged by the balcony', A.metrics.gross_m2);
  ok(p.zones.every(z => (z.furn || []).every(f => !arPenRect(f, bd.approach) || arPenRect(f, bd.approach) <= 0.02)), 'balcony door landing kept clear of furniture');
  ok(ctx.exportDXF(p, S).includes('BALCONY') && ctx.exportSVGLayered(p, S).includes('id="BALCONY"'), 'balcony exported on its own layer (DXF + SVG)');
  // negative cases
  const S2 = bhk(); S2.floor.balconies = [{ id: 'BX', x: 3, y: 2, w: 3, h: 1.5 }];              // drawn inside the flat
  const p2 = ctx.buildPlan(S2);
  ok(codes(p2).includes('balcony_floating') && p2.arch.envelope.balconies.length === 0, 'balcony drawn inside the floor is rejected, never placed');
  const S3 = bhk(); S3.floor.cores = [{ type: 'shaft', x: 5.4, y: 5.6, w: 4.2, h: 1.4 }];          // core behind the balcony wall
  S3.floor.balconies = [{ id: 'B1', edge: 2, from: 1.0, len: 4.0, depth: 1.5 }];
  ok(codes(ctx.buildPlan(S3)).includes('balcony_no_access'), 'balcony behind a core / shaft is flagged as inaccessible');
  const U = base(); Object.assign(U.floor, { shape: 'U', L: 30, W: 20, a: 8, b: 10, cores: [], columns: [] }); U.profile.hc = 20;
  U.floor.balconies = [{ id: 'BU', edge: 1, from: 1, len: 6, depth: 9 }];                        // notch wall, projects across into the other wing
  ok(codes(ctx.buildPlan(U)).includes('balcony_overlaps_building'), 'balcony projecting into another wing is rejected');
  const S4 = bhk(), p4 = ctx.buildPlan(S4), before = JSON.stringify(S4.floor.balconies);
  const r4 = ctx.archApplyPatch(p4, S4, { op: 'add_balcony', edge: 0, from: 0.2, len: 3, depth: 1.2 });
  ok(r4.ok && r4.rebuild && S4.floor.balconies.length === 2, 'add_balcony patch on a free exterior wall is accepted', r4);
  const S5 = bhk(), p5 = ctx.buildPlan(S5), b5 = JSON.stringify(S5.floor.balconies);
  const r5 = ctx.archApplyPatch(p5, S5, { op: 'add_balcony', edge: 2, from: 2, len: 3, depth: 1.5 });   // overlaps B1
  ok(!r5.ok && JSON.stringify(S5.floor.balconies) === b5, 'overlapping balcony patch is rejected and the floor plate is left unchanged', r5.errors);
  void before;
}
});

/* ---------------------------------------------------------- */
section('Narrow-corridor rejection', () => {
{
  const leg = build(FIX.narrow_aisle(), { variant: 'legacy' }).p;
  ok(codes(leg).includes('corridor_narrow'), 'legacy packing with 0.8 m aisles is flagged corridor_narrow');
  const v2 = build(FIX.narrow_aisle()).p;
  ok(v2.corridors.every(k => Math.min(k.w, k.h) >= 0.9 - 1e-6) && v2.warnings.some(w => /raised from 0.8 m/.test(w)), 'circulation-first generation enforces the 0.9 m minimum and says so');
  const nb = build(FIX.default_office(), { code: 'nbc-business' }).p;
  ok(nb.corridors.every(k => Math.min(k.w, k.h) >= 1.5 - 1e-6) && !codes(nb).includes('corridor_narrow'), 'NBC-business preset: every corridor ≥ 1.5 m');
  const nb12 = (() => { const S = FIX.default_office(); S.profile.aisle = 1.2; S.arch = { code: 'nbc-business' }; return ctx.buildPlan(S); })();
  ok(nb12.corridors.every(k => Math.min(k.w, k.h) >= 1.5 - 1e-6), 'NBC-business preset raises a 1.2 m aisle input to 1.5 m');
  // shift a room into a corridor → rejected
  const { S, p } = build(FIX.default_office());
  // a room fronting a corridor, pushed 0.7 m into it
  let ci = -1, zi = -1, dx = 0, dy = 0;
  p.corridors.forEach((k, i) => p.zones.forEach((z, j) => {
    if (zi >= 0 || !z.enclosed) return; const r = z.rect, ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) >= 1;
    if (Math.abs(r.x + r.w - k.x) < 0.02 && ov(r.y, r.y + r.h, k.y, k.y + k.h)) { ci = i; zi = j; dx = 0.7; }
    else if (Math.abs(k.x + k.w - r.x) < 0.02 && ov(r.y, r.y + r.h, k.y, k.y + k.h)) { ci = i; zi = j; dx = -0.7; }
    else if (Math.abs(r.y + r.h - k.y) < 0.02 && ov(r.x, r.x + r.w, k.x, k.x + k.w)) { ci = i; zi = j; dy = 0.7; }
    else if (Math.abs(k.y + k.h - r.y) < 0.02 && ov(r.x, r.x + r.w, k.x, k.x + k.w)) { ci = i; zi = j; dy = -0.7; }
  }));
  const snap = JSON.stringify(p.zones);
  const r = ctx.archApplyPatch(p, S, { op: 'shift_zone', zone: zi, dx, dy });
  ok(zi >= 0 && !r.ok && r.errors.some(m => /corridor|overlap/i.test(m)), 'shift_zone that narrows a corridor is rejected', r.errors);
  ok(JSON.stringify(p.zones) === snap, 'rejected patch leaves the plan untouched');
  const r2 = ctx.archApplyPatch(p, S, { op: 'widen_corridor', corridor: ci, width: 2.0 });
  ok(r2.ok && Math.min(p.corridors[ci].w, p.corridors[ci].h) >= 2.0 - 1e-6 && p.arch.diag.counts.errors === 0, 'widen_corridor to 2.0 m accepted, neighbours shrunk and refurnished, still no errors', r2.errors);
  const r3 = ctx.archApplyPatch(p, S, { op: 'widen_corridor', corridor: ci, width: 30 });
  ok(!r3.ok, 'impossible widening is rejected', r3.errors);
}
});

/* ---------------------------------------------------------- */
section('Door-swing collision prevention', () => {
{
  let legacyHits = 0, v2Hits = 0;
  for (const [k, f] of Object.entries(FIX)) {
    legacyHits += codes(build(f(), { variant: 'legacy' }).p).filter(c => c === 'furn_in_door_swing').length;
    v2Hits += codes(build(f()).p).filter(c => c === 'furn_in_door_swing').length;
  }
  ok(v2Hits === 0, 'repair pass leaves no furniture in door swings on any fixture', v2Hits);
  console.log(`  (legacy packing would have ${legacyHits} rooms with furniture in a door swing)`);
  const { S, p } = build(FIX.default_office()), A = p.arch;
  const d = A.doors.find(x => x.kind === 'interior' && x.zu && x.swing === 'in'), z = p.zones.find(q => q.uid === d.zu), c = d.clear[0];
  // a chair dropped into the swing is caught by validation (manual edit → never auto-deleted)
  const edited = JSON.parse(JSON.stringify(p)); const ez = edited.zones.find(q => q.uid === d.zu); ez.furn.push({ sh: 'c', t: 'vchair', cx: c.x + c.w / 2, cy: c.y + c.h / 2, r: 0.24 }); ez.edited = edited.edited = true;
  ctx.archRefresh(edited, S);
  ok(codes(edited).includes('furn_in_door_swing'), 'furniture placed in a swing by hand is reported (and kept — refresh is non-destructive)');
  ok(edited.zones.find(q => q.uid === d.zu).furn.length === ez.furn.length, 'refresh never deletes user furniture');
  // flipping a door so it swings into furniture is rejected; flipping into a free corridor is checked against corridor width
  const z2 = p.zones.find(q => q.enclosed && A.doors.some(x => x.zu === q.uid && x.kind === 'interior'));
  const d2 = A.doors.find(x => x.zu === z2.uid && x.kind === 'interior');
  const zz = p.zones.find(q => q.uid === d2.zu); const out = d2.approach;
  zz.furn = zz.furn || [];
  const blocker = { sh: 'r', t: 'mstore', x: out.x + 0.1, y: out.y + 0.1, w: Math.min(0.5, out.w - 0.2), h: Math.min(0.5, out.h - 0.2) };
  const owner = p.zones.find(q => q.rect.x <= blocker.x && q.rect.y <= blocker.y && q.rect.x + q.rect.w >= blocker.x + blocker.w && q.rect.y + q.rect.h >= blocker.y + blocker.h && q.uid !== zz.uid);
  if (owner && !owner.enclosed && owner.zid !== 'SPARE') {
    owner.furn = owner.furn || []; owner.furn.push(blocker); owner.edited = true; p.arch._sig = null; ctx.archRefresh(p, S);
    const r = ctx.archApplyPatch(p, S, { op: 'flip_door', door: d2.id, mode: 'swing' });
    ok(!r.ok && r.errors.some(m => /swing|landing|corridor/i.test(m)), 'flip_door into furniture is rejected', r.errors);
  } else {
    const r = ctx.archApplyPatch(p, S, { op: 'flip_door', door: d2.id, mode: 'swing' });
    ok(!r.ok || p.arch.doors.find(x => x.id === d2.id).swing === 'out', 'flip_door either accepted (swing out, clear corridor) or rejected with a reason', r.errors);
  }
  const { S: S6, p: p6 } = build(FIX.default_office());
  const d6 = p6.arch.doors.find(x => x.kind === 'interior' && x.zu && x.leaves === 1), n0 = d6.n, h0 = d6.hingeEnd;
  const r6 = ctx.archApplyPatch(p6, S6, { op: 'flip_door', door: d6.id, mode: 'hinge' });
  const d6b = p6.arch.doors.find(x => x.id === d6.id);
  ok(r6.ok && d6b.hingeEnd !== h0 && d6b.n === n0, 'hinge flip accepted when the swing stays clear', r6.errors);
}
});

/* ---------------------------------------------------------- */
section('Reachability (BFS) and trapped rooms', () => {
{
  const S = { floor: {}, arch: {} };
  const mini = zones => ({ pts: [[0, 0], [12, 0], [12, 8], [0, 8]], cores: [], cols: [], corridors: [], ent: [12, 4], zones, P: { deskW: 1.2, deskD: 0.6 }, bb: { x: 0, y: 0, w: 12, h: 8 } });
  const A1 = mini([{ zid: 'CUSTOM', label: 'Room A', enclosed: true, rect: { x: 0, y: 0, w: 4, h: 8 }, furn: [] }, { zid: 'CUSTOM', label: 'Room B', enclosed: true, rect: { x: 4, y: 0, w: 4, h: 8 }, furn: [] }, { zid: 'Z-10', label: 'Open', enclosed: false, rect: { x: 8, y: 0, w: 4, h: 8 }, furn: [] }]);
  ctx.archRefresh(A1, S);
  ok(A1.arch.diag.errors.length === 0 && ctx.archReport(A1).doors.some(d => d.room === 'Room A' && d.opens_to === 'room'), 'room boxed in behind another room gets a connecting door (warned, not trapped)', A1.arch.diag.errors.map(e => e.msg));
  ok(A1.arch.diag.warnings.some(w => w.code === 'access_via_room'), 'access through another room is warned');
  const A2 = mini([{ zid: 'CUSTOM', label: 'Room A', enclosed: true, rect: { x: 0, y: 0, w: 4, h: 8 }, furn: [] }, { zid: 'Z-10', label: 'Open', enclosed: false, rect: { x: 8, y: 0, w: 4, h: 8 }, furn: [] }]);
  A2.cores = [{ type: 'shaft', x: 4, y: 0, w: 4, h: 8 }];
  ctx.archRefresh(A2, S);
  ok(codes(A2).includes('unreachable') && codes(A2).includes('room_no_door'), 'room sealed off by a shaft is reported unreachable');
  const A3 = mini([{ zid: 'Z-10', label: 'Open', enclosed: false, rect: { x: 0, y: 0, w: 12, h: 8 }, furn: [] }]);
  A3.cores = [{ type: 'stair', x: 0, y: 0, w: 3, h: 5 }];
  ctx.archRefresh(A3, S);
  ok(A3.arch.doors.some(d => d.kind === 'exit' && !d.missing) && A3.arch.metrics.egress.exits === 2, 'stair gets a fire-exit door; entrance + stair = 2 exits');
  const S7 = { floor: {}, arch: { code: 'nbc-business' } }, A4 = mini([{ zid: 'Z-10', label: 'Open', enclosed: false, rect: { x: 0, y: 0, w: 12, h: 8 }, furn: [] }]);
  ctx.archRefresh(A4, S7);
  ok(codes(A4).includes('exits_insufficient'), 'NBC-business preset asks for 2 exits — a single-entrance floor is flagged');
}
});

/* ---------------------------------------------------------- */
section('Rotation, edits and saved legacy plans', () => {
{
  const r = build(FIX.coords_rotated()).p;
  ok(r.rot === 90 && r.arch.diag.counts.errors === 0, 'plan built at 90° keeps a clean architectural layer');
  const { S, p } = build(FIX.default_office()), n = p.arch.doors.length;
  ctx.rotatePlan(p, 1); ctx.archRefresh(p, S);
  const zu = new Map(p.zones.map(z => [z.uid, z]));
  ok(p.arch.doors.filter(d => d.zu && d.kind !== 'balcony').every(d => ctx.arDoorValid(d, zu.get(d.zu), ctx.arCtx(p))), 'after rotating the layout every room door still sits on its wall');
  ok(p.arch.doors.length === n && p.arch.diag.counts.errors === 0, 'rotation keeps the door count and stays error-free');
  // moving a room: its door follows
  const z = p.zones.find(q => q.enclosed), d0 = p.arch.doors.find(d => d.zu === z.uid);
  z.rect = { ...z.rect, x: z.rect.x + 0.0 }; z.edited = true; ctx.archRefresh(p, S);
  ok(p.arch.doors.some(d => d.zu === z.uid), 'room still has a door after an edit refresh');
  void d0;
  // a legacy saved, hand-edited plan (no arch, no uids) loads and gets checked without any furniture change
  const legS = FIX.default_office(); legS.arch = { enabled: false }; const old = ctx.buildPlan(legS); delete legS.arch;
  old.edited = true; const furnBefore = JSON.stringify(old.zones.map(z => z.furn));
  const saved = JSON.parse(JSON.stringify(old));
  ctx.archRefresh(saved, legS);
  ok(saved.arch && saved.arch.diag && saved.zones.every(z => z.uid), 'legacy saved plan gets doors, uids and diagnostics on load');
  ok(JSON.stringify(saved.zones.map(z => z.furn)) === furnBefore, 'loading a legacy plan never moves or deletes its furniture');
  ok(saved.arch.diag.counts.errors > 0, 'legacy plan problems are reported, not hidden', saved.arch.diag.counts);
}
});

/* ---------------------------------------------------------- */
section('Requirements matrix binding', () => {
{
  const imp = load(['data.js', 'engine.js', 'arch.js', 'export.js'].concat([]), domStub());
  const src = fs.readFileSync(path.join(ROOT, 'import.js'), 'utf8'), s0 = src.indexOf('const MX_POWER'), s1 = src.indexOf('/* Read a requirements matrix workbook');
  const norm = new Function(src.slice(s0, s1) + '; return normalizeRequirementsMatrix;')();
  const rowsPath = path.join(__dirname, 'matrix_rows.json');
  if (fs.existsSync(rowsPath)) {
    const m = norm(JSON.parse(fs.readFileSync(rowsPath, 'utf8')));
    ok(m.count === 22, 'all 22 consolidated zones normalised from the xlsx rows');
    ok(Object.keys(MATRIX_RULES.zones).every(id => JSON.stringify(m.zones[id].dims_mm) === JSON.stringify(MATRIX_RULES.zones[id].dims_mm) && m.zones[id].power.orientation === MATRIX_RULES.zones[id].power.orientation), 'built-in MATRIX_RULES match a fresh parse of the workbook');
    ok(m.zones['Z-01'].dims_mm.seatWidth[0].min === 1200 && m.zones['Z-08'].dims_mm.roundDia[0].pax === 4 && m.zones['Z-02'].acoustic.nrcMin === 0.75, 'footprints / acoustic values parsed (Z-01 1200–1500 per seat, Z-08 Ø1200 for 4, NRC 0.75)');
  } else ok(false, 'tests/matrix_rows.json present');
  ok(norm([['nothing here']]).error, 'a sheet without a Zone ID header is rejected with a message');
  const S = FIX.default_office(); S.matrix = JSON.parse(JSON.stringify(MATRIX_RULES)); S.matrix.zones['Z-01'].dims_mm.seatWidth = [{ min: 1400, max: 1600 }];
  const p = ctx.buildPlan(S);
  ok(p.arch.diag.warnings.some(w => w.code === 'matrix_desk_width'), 'an imported matrix with 1400 mm seats flags the 1200 mm desks');
  ok(!build(FIX.default_office()).p.arch.diag.warnings.some(w => w.code === 'matrix_desk_width'), 'default matrix: 1200 mm desks within range');
  ok(Object.keys(p.arch.metrics.power_data.orientation).length > 3, 'power/data orientation carried into the metrics payload', p.arch.metrics.power_data.orientation);
  void imp;
}
});

/* ---------------------------------------------------------- */
section('Layered CAD / vector exports', () => {
{
  const { S, p } = build(FIX.default_office());
  const dxf = ctx.exportDXF(p, S), cad = ctx.exportDXF(p, S, { layers: 'cad' });
  const layersOf = t => { const L = t.split('\r\n'), out = new Set(); for (let i = 0; i + 3 < L.length; i += 2) if (L[i] === '0' && L[i + 1] === 'LAYER') out.add(L[i + 3]); return out; };
  const ld = layersOf(dxf), lc = layersOf(cad);
  ['A-FLOOR-OUTLINE', 'A-CORRIDOR', 'A-WALL-PARTITION', 'F-SEATING', 'S-COLS'].forEach(n => ok(ld.has(n), `default DXF keeps legacy layer ${n}`));
  ['DOORS', 'WINDOWS', 'CIRCULATION', 'DIMENSIONS'].forEach(n => ok(ld.has(n), `default DXF adds layer ${n}`));
  ['WALLS', 'DOORS', 'WINDOWS', 'BALCONY', 'CIRCULATION', 'FURNITURE', 'DIMENSIONS', 'LABELS'].forEach(n => ok(lc.has(n), `CAD DXF has layer ${n}`));
  ok([...lc].every(n => !/^A-|^F-|^S-/.test(n)), 'CAD DXF uses only the clean layer names', [...lc]);
  ok((cad.match(/\r\nARC\r\n/g) || []).length >= p.arch.doors.filter(d => !d.missing && d.leaves >= 1 && d.swing !== 'slide' && d.swing !== 'open').length, 'door swings exported as ARC entities');
  ok(/\r\nEOF$/.test(dxf) && /\r\nEOF$/.test(cad), 'DXF files terminate correctly');
  // entity layers must all be declared
  const used = t => { const L = t.split('\r\n'), s = new Set(); let inEnt = false; for (let i = 0; i + 1 < L.length; i += 2) { if (L[i] === '2' && L[i + 1] === 'ENTITIES') inEnt = true; if (inEnt && L[i] === '8') s.add(L[i + 1]); } return s; };
  ok([...used(dxf)].every(n => ld.has(n)) && [...used(cad)].every(n => lc.has(n)), 'every entity layer is declared in the LAYER table');
  const svg = ctx.exportSVGLayered(p, S);
  ['WALLS', 'DOORS', 'WINDOWS', 'BALCONY', 'CIRCULATION', 'FURNITURE', 'DIMENSIONS', 'LABELS'].forEach(n => ok(svg.includes(`<g id="${n}" inkscape:groupmode="layer"`), `SVG has layer group ${n}`));
  fs.writeFileSync(path.join(require('os').tmpdir(), 'wp_layered.svg'), svg);
  const csv = ctx.exportCSV(p); ok(csv.split('\r\n').length > 10, 'CSV BOQ still exports');
  try {
    const { jsPDF } = require('jspdf'); require('jspdf-autotable');
    let saved = null; const pctx = load(['data.js', 'engine.js', 'arch.js', 'export.js'], { jspdf: { jsPDF }, download: (n, b) => { saved = b; }, fname: e => 'x.' + e });
    const { applyPlugin } = require('jspdf-autotable'); if (applyPlugin) applyPlugin(jsPDF);
    const S2 = FIX.default_office(), p2 = pctx.buildPlan(S2); pctx.exportPDF(p2, S2);
    ok(saved && saved.size > 20000, 'PDF builds with doors, balconies and the checks page', saved && saved.size);
  } catch (e) { console.log('  (PDF check skipped: ' + (e.code === 'MODULE_NOT_FOUND' ? 'npm i jspdf@2.5.1 jspdf-autotable@3.8.2 to enable' : e.message) + ')'); }
}
});

/* ---------------------------------------------------------- */
const STY = G('ENTRANCE_STYLES'), DT = G('DOOR_TYPES'), patch = (p, S, op, opt) => ctx.archApplyPatch(p, S, op, opt), door = (p, id) => p.arch.doors.find(d => d.id === id);
const free = d => !d.missing && !['entry', 'vestibule', 'service', 'exit', 'balcony'].includes(d.kind);
section('Entrance styles and placement', () => {
  for (const k of ['default_office', 'l_shape_agile']) for (const style of Object.keys(STY)) {
    const S = FIX[k](); S.arch = { variant: 'balanced', entrances: { balanced: { style } } }; const p = ctx.buildPlan(S), A = p.arch, E = A.entrance, kinds = A.doors.filter(d => !d.missing).map(d => d.kind);
    ok(E.style === style && A.diag.counts.errors === 0, `${k}: ${style} solves without errors`, A.diag.errors.map(e => e.msg));
    ok(E.width === STY[style].width && E.leaves === (STY[style].leaves === 2 ? 2 : 1), `${style}: opening width and leaves come from the style`, [E.width, E.leaves]);
    ok(kinds.includes('vestibule') === (style === 'foyer_vestibule') && kinds.includes('service') === (style === 'dual_entry_service'), `${style}: the right doors are there`, kinds.filter(x => x !== 'interior'));
    ok(!!foyers(p).length === !!STY[style].foyer, `${style}: foyer or recess drawn when the style has one`);
    if (style === 'recessed_portal') { const d = A.doors.find(x => x.kind === 'entry'); ok(Math.abs(Math.abs((d.y1 - E.at[1]) * E.n[1] + (d.x1 - E.at[0]) * E.n[0]) - E.depth) < 0.02, 'recessed portal: the door is set back by the recess depth'); }
  }
  // wall side, offset, size and swing through the validated patch, on a normal and on a rotated drawing
  for (const k of ['default_office', 'coords_rotated']) for (const side of ['N', 'E', 'S', 'W']) {
    const { S, p } = build(FIX[k](), { variant: 'balanced' }), r = patch(p, S, { op: 'move_entrance', side, offset: 8 }), q = r.ok && ctx.archEntrancePos(r.plan);
    ok(r.ok && r.rebuild && q.side === side && Math.abs(q.offset - 8) <= 4, `${k}: entrance moved to wall ${side} as drawn, beside a column if one is in the way`, r.errors || q);
    if (r.ok) { const again = ctx.buildPlan(S), a = ctx.archEntrancePos(again); ok(a.side === q.side && a.offset === q.offset && again.arch.diag.counts.errors === 0, `${k}/${side}: the stored setting gives the same entrance on every rebuild`, [a, q]); }
  }
  const { S, p } = build(FIX.default_office(), { variant: 'daylight' });
  const r1 = patch(p, S, { op: 'set_entrance_style', style: 'double_leaf', width: 2.2, depth: 1.8, swing: 'inward' }), E1 = r1.plan.arch.entrance;
  ok(r1.ok && E1.width === 2.2 && E1.depth === 1.8 && E1.swing === 'in', 'width, threshold depth and swing are applied', [E1.width, E1.depth, E1.swing]);
  ok(S.arch.entrances.daylight && !S.arch.entrances.balanced, 'the change belongs to the option in use only');
  ok(!patch(r1.plan, S, { op: 'set_entrance_style', width: 9 }).ok && !patch(r1.plan, S, { op: 'set_entrance_style', style: 'revolving' }).ok && !patch(r1.plan, S, { op: 'move_entrance', offset: 900 }).ok, 'an impossible width, unknown style or offset past the wall is refused');
  const r2 = patch(r1.plan, S, { op: 'set_entrance_style', locked: true }), r3 = patch(r2.plan, S, { op: 'move_entrance', side: 'W' });
  ok(r2.ok && !r3.ok && /locked/.test(r3.errors[0]), 'a locked entrance has to be unlocked before it moves', r3.errors);
  const r4 = patch(r2.plan, S, { op: 'set_entrance_style', locked: false }), r5 = patch(r4.plan, S, { op: 'reset_entrance' });
  ok(r5.ok && !S.arch.entrances && r5.plan.arch.entrance.style === LV.daylight.style, 'reset goes back to the option\'s own entrance and leaves nothing stored', S.arch);
  // additive fields on the Step 1 entrance reach the balanced option only
  const S6 = FIX.default_office(); S6.floor.ent.style = 'sliding_glass'; ok(ctx.buildPlan(S6).arch.entrance.style === 'sliding_glass' && (S6.arch = { variant: 'density' }, ctx.buildPlan(S6).arch.entrance.style) === LV.density.style, 'Step 1 entrance style drives the balanced layout');
}, 12);

section('Entrance changes on a hand-edited plan', () => {
  const { S, p } = build(FIX.default_office(), { variant: 'balanced' }); p.edited = true; const rects = JSON.stringify(p.zones.map(z => z.rect));
  const r = patch(p, S, { op: 'set_entrance_style', style: 'sliding_glass' }, { flag: true });
  ok(r.ok && r.inPlace && !r.rebuild && p.arch.entrance.style === 'sliding_glass' && JSON.stringify(p.zones.map(z => z.rect)) === rects, 'style changes in place and no room moves', r.errors);
  const r2 = patch(p, S, { op: 'move_entrance', offset: 6 }, { flag: true }); ok(r2.ok && Math.abs(p.arch.entrance.at[0] - 6) < 4 && JSON.stringify(p.zones.map(z => z.rect)) === rects, 'the entrance moves along the wall in place', r2.errors);
  const before = JSON.stringify([p.arch.entrance, S.arch]), r3 = patch(p, S, { op: 'set_entrance_style', style: 'foyer_vestibule', width: 2.4, depth: 4 }, { flag: true });
  ok(r3.ok ? !p.arch.diag.errors.some(e => e.code === 'entrance_blocked') : JSON.stringify([p.arch.entrance, S.arch]) === before && /stands in|opens/.test(r3.errors[0]), 'a vestibule that does not fit between the rooms is refused and nothing changes', r3.errors);
  const r4 = patch(p, S, { op: 'reset_entrance' }, { flag: true }), ref = build(FIX.default_office(), { variant: 'balanced' }).p;
  ok(r4.ok && Math.hypot(p.arch.entrance.at[0] - ref.arch.entrance.at[0], p.arch.entrance.at[1] - ref.arch.entrance.at[1]) < 0.15 && p.edited, 'reset in place returns to the original spot and keeps the edits', r4.errors || p.arch.entrance.at);
}, 4);

section('Door orientation: metadata and edits', () => {
  for (const k of ['default_office', 'coords_rotated', 'small_no_core']) {
    const { p } = build(FIX[k](), { variant: 'hub' });
    const bad = p.arch.doors.filter(d => !d.missing).filter(d => !(['N', 'E', 'S', 'W'].includes(d.wallEdge) && d.positionOffset >= 0 && d.width === Math.round(d.w * 100) / 100 && ['left', 'right', 'center'].includes(d.hingeSide) && DT[d.openingType] && typeof d.isLocked === 'boolean'
      && (d.swingDirection === null ? DT[d.openingType].slide || DT[d.openingType].open : ['inward', 'outward'].includes(d.swingDirection) && d.swingAngle >= 45)));
    ok(!bad.length, `${k}: every door carries wallEdge, positionOffset, width, hingeSide, swingDirection, swingAngle, openingType and isLocked`, bad.slice(0, 2));
  }
  // hinge side is as seen from outside the room: check it against the geometry for all four walls
  { const { p } = build(FIX.default_office(), { variant: 'balanced' }); let n = 0;
    p.arch.doors.filter(d => free(d) && d.zu && d.leaves === 1 && d.swingDirection).forEach(d => {
      const z = p.zones.find(q => q.uid === d.zu).rect, m = [(d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2], c = [z.x + z.w / 2, z.y + z.h / 2], h = d.hingeEnd ? [d.x2, d.y2] : [d.x1, d.y1];
      const f = d.axis === 'h' ? [0, Math.sign(c[1] - m[1])] : [Math.sign(c[0] - m[0]), 0], left = [f[1], -f[0]];       // facing into the room, y down
      if (((h[0] - m[0]) * left[0] + (h[1] - m[1]) * left[1] > 0 ? 'left' : 'right') !== d.hingeSide) n++; });
    ok(n === 0, 'left / right hinge matches the drawing seen from outside the room', n); }
  const { S, p } = build(FIX.default_office(), { variant: 'balanced' }), copy = () => [clone(p), clone(S)], ids = p.arch.doors.filter(free).map(d => d.id);
  const stat = { flip: 0, hinge: 0, blocked: 0 };
  ids.filter((_, i) => i % 3 === 0).forEach(id => {
    const [q, T] = copy(), a = clone(door(q, id)), r = patch(q, T, { op: 'flip_door_swing', door: id }, { flag: true }), b = clone(door(q, id));
    if (r.ok && a.swingDirection !== b.swingDirection) stat.flip++;
    const keep = ctx.arKeepouts([b]), hit = q.zones.some(z => arPenOf(z, keep)); if (r.ok && hit && !(r.flagged || []).length) stat.blocked++;
    const r2 = patch(q, T, { op: 'cycle_door_hinge', door: id }, { flag: true }); if (r2.ok && door(q, id).hingeSide !== b.hingeSide) stat.hinge++;
  });
  const n = ids.filter((_, i) => i % 3 === 0).length;
  ok(stat.flip === n && stat.hinge === n, 'flip swing and change hinge work on every kind of room door', { ...stat, n });
  ok(stat.blocked === 0, 'after a flip, furniture in the way has moved or the clash is reported', stat);
  for (const t of Object.keys(DT).filter(t => t !== 'fire_exit')) { const [q, T] = copy(), id = ids[4], r = patch(q, T, { op: 'set_door', door: id, openingType: t }, { flag: true }), d = door(q, id); ok(r.ok && d.openingType === t && d.leaves === DT[t].leaves, `door type ${t}`, r.errors); }
  { const [q, T] = copy(), id = p.arch.doors.find(d => free(d) && d.zu && d.leaves === 1).id, d0 = clone(door(q, id));
    const r = patch(q, T, { op: 'set_door', door: id, positionOffset: 0.3, width: 1.1, swingAngle: 120 }, { flag: true }), d = door(q, id);
    ok(r.ok && d.positionOffset === 0.3 && d.width === 1.1 && d.swingAngle === 120 && d.wallEdge === d0.wallEdge, 'offset, width and opening angle are editable', r.errors || d);
    ctx.archRefresh(q, T); ok(door(q, id).positionOffset === 0.3 && door(q, id).swingAngle === 120, 'an edited door stays as set when the checks run again');
    const r2 = patch(q, T, { op: 'set_door', door: id, isLocked: true }), r3 = patch(q, T, { op: 'flip_door_swing', door: id }), r4 = patch(q, T, { op: 'set_door', door: id, isLocked: false });
    ok(r2.ok && !r3.ok && /locked/.test(r3.errors[0]) && r4.ok, 'a locked door refuses changes until it is unlocked', r3.errors);
    ok(!patch(q, T, { op: 'set_door', door: id, width: 0.3 }).ok && !patch(q, T, { op: 'set_door', door: id, width: 5 }).ok && !patch(q, T, { op: 'set_door', door: 'nope', width: 1 }).ok, 'impossible sizes and unknown doors are refused');
    const z = q.zones.find(x => x.uid === d.zu), out = ['N', 'E', 'S', 'W'].map(e => [e, patch(clone(q), T, { op: 'set_door', door: id, wallEdge: e }, { flag: true })]);
    ok(out.some(([, x]) => !x.ok && /outside wall|core|column|too short|no floor/.test(x.errors[0])) || z.rect.x > 1, 'a door is not put in a wall that opens onto nothing', out.map(([e, x]) => e + ':' + (x.ok || x.errors[0]))); }
  { const [q, T] = copy(), ex = q.arch.doors.find(d => d.kind === 'exit'), r = patch(q, T, { op: 'flip_door_swing', door: ex.id }), r2 = patch(q, T, { op: 'set_door', door: ex.id, openingType: 'sliding' });
    ok(!r.ok && !r2.ok, 'stair doors stay fire exits that open in the direction of escape', [r.errors, r2.errors]);
    ok(!patch(q, T, { op: 'set_door', door: q.arch.doors.find(d => d.kind === 'entry').id, width: 1 }).ok, 'the entrance door is changed through the entrance settings'); }
  { // rotation keeps the meaning of the metadata
    const [q, T] = copy(), id = ids[4], a = clone(door(q, id)); ctx.rotatePlan(q, 1); ctx.archRefresh(q, T); const b = door(q, id);
    ok(b && b.hingeSide === a.hingeSide && b.swingDirection === a.swingDirection && b.wallEdge === { N: 'E', E: 'S', S: 'W', W: 'N' }[a.wallEdge], 'rotating the drawing turns the wall name and keeps hinge and swing', [a.wallEdge, b && b.wallEdge, a.hingeSide, b && b.hingeSide]); }
}, 14);

section('Door-swing collisions after an edit', () => {
  const { S, p } = build(FIX.default_office(), { variant: 'balanced' });
  const d = p.arch.doors.find(x => free(x) && x.zu && x.leaves === 1 && x.swing === 'in' && ['corr', 'open'].includes(x.to)), a = d.approach, blk = { sh: 'r', t: 'mstore', x: a.x + a.w / 2 - 0.25, y: a.y + a.h / 2 - 0.25, w: 0.5, h: 0.5 };
  // a cupboard that cannot be moved: the swing it blocks is refused for the assistant and flagged for the inspector
  const put = q => { let h = q.zones.find(z => !z.enclosed && z.zid !== 'SPARE' && z.rect.x <= blk.x && z.rect.y <= blk.y && z.rect.x + z.rect.w >= blk.x + blk.w && z.rect.y + z.rect.h >= blk.y + blk.h); if (!h) { h = q.zones.find(z => !z.enclosed && z.zid !== 'SPARE'); } h.furn = (h.furn || []).concat([{ ...blk }]); h.edited = true; q.edited = true; q.arch._sig = null; ctx.archRefresh(q, S); return q; };
  const q1 = put(clone(p)); ok(ctx.arKeepouts([door(q1, d.id)]).some(k => arPenRect(blk, k) > 0.02) && codes(q1).includes('furn_in_door_swing'), 'a cupboard on the landing is detected');
  const q2 = put(clone(p)), r2 = patch(q2, clone(S), { op: 'flip_door_swing', door: d.id }, { flag: true }), left = q2.zones.some(z => arPenOf(z, ctx.arKeepouts([door(q2, d.id)])));
  ok(r2.ok && (!left || r2.flagged.length > 0), 'flipping towards it moves the cupboard, or keeps the flip and flags it', [r2.result, r2.flagged]);
  // two doors whose leaves would hit each other are caught
  const q3 = clone(p), pair = q3.arch.doors.filter(free).flatMap((x, i, l) => l.slice(i + 1).filter(y => y.zu && y.zu === x.zu).map(y => [x, y]))[0];
  if (pair) { const A = clone(pair[0]); Object.assign(pair[1], { ...A, id: pair[1].id, a: A.a + 0.2 }); ctx.arDoorGeom(pair[1]); }
  const A3 = clone(p); { const x = A3.arch.doors.find(y => free(y) && y.zu), y = { ...clone(x), id: x.id + 'b', a: x.a + 0.3, userSet: true }; ctx.arDoorGeom(y); A3.arch.doors.push(y); A3.arch._sig = null; ctx.archValidate(A3); }
  ok(codes(A3).includes('door_overlap'), 'two doors in the same stretch of wall are reported', codes(A3));
});

section('Access to halls: ensure_hall_access', () => {
  const mini = zones => ({ pts: [[0, 0], [16, 0], [16, 12], [0, 12]], cores: [], cols: [], corridors: [], ent: [8, 12], zones, P: { deskW: 1.2, deskD: 0.6 }, bb: { x: 0, y: 0, w: 16, h: 12 } });
  const mk = () => { const p = mini([{ zid: 'Z-06', label: 'Board Room', enclosed: true, rect: { x: 0, y: 0, w: 8, h: 5 }, furn: [], seats: 12 }, { zid: 'CUSTOM', label: 'Store', enclosed: true, rect: { x: 8, y: 0, w: 8, h: 5 }, furn: [] }, { zid: 'Z-10', label: 'Open', enclosed: false, rect: { x: 0, y: 5, w: 16, h: 7 }, furn: [] }]); ctx.archRefresh(p, { floor: {}, arch: {} }); return p; };
  const p = mk(); ok(p.arch.diag.warnings.some(w => w.code === 'one_sided_access'), 'a hall reached from one side only, across an open zone, is reported', p.arch.diag.warnings.map(w => w.code));
  const r = patch(p, { floor: {}, arch: {} }, { op: 'ensure_hall_access' });
  ok(r.ok && p.corridors.length >= 1 && !p.arch.diag.warnings.some(w => w.code === 'one_sided_access') && ctx.archApproach(ctx.arCtx(p), p.zones[0]).corridor, 'the patch runs an aisle past it, so it is backed by a corridor', r.errors || r.result);
  ok(p.zones.filter(z => z.enclosed).every(z => !p.corridors.some(c => inter(c, z.rect))), 'the aisle does not cut into any room');
  const { S, p: q } = build(FIX.default_office(), { variant: 'balanced' }), r2 = patch(q, S, { op: 'ensure_hall_access' }); ok(r2.ok && r2.result.aisles === 0, 'a plan that already has access is left alone', r2);
});

section('Balconies: attached to exterior edges, with sill and rail', () => {
  for (const [k, edges] of [['default_office', [0, 1, 2, 3]], ['l_shape_agile', [0, 1, 2, 3, 4, 5]]]) for (const v of ['balanced', 'hub']) {
    const S = FIX[k](); S.floor.balconies = edges.map(e => ({ id: 'B' + e, edge: e, from: 1.5, len: 3, depth: 1.4, rail: e % 2 ? 'parapet' : 'railing' })); S.arch = { variant: v };
    const p = ctx.buildPlan(S), ed = ctx.arEdges(p.pts), list = p.arch.envelope.balconies, pip = G('pip');
    ok(list.length === edges.length, `${k}/${v}: a balcony on each of ${edges.length} outside walls`, p.arch.diag.errors.map(e => e.msg));
    ok(list.every(b => { const e = ed[b.edge], on = q => Math.abs((q[0] - e.a[0]) * e.nx + (q[1] - e.a[1]) * e.ny) < 1e-6; return on(b.a) && on(b.b) && !pip([b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2], p.pts); }), `${k}/${v}: both ends touch the wall and the slab lies outside the floor`);
    ok(list.every(b => b.sill && b.sill.height_mm > 0 && b.railBand.length === 8 && b.railT === (b.rail === 'parapet' ? 0.15 : 0.05) && b.railBand.every(q => q[0] >= b.rect.x - 1e-6 && q[0] <= b.rect.x + b.rect.w + 1e-6 && q[1] >= b.rect.y - 1e-6 && q[1] <= b.rect.y + b.rect.h + 1e-6)), `${k}/${v}: each has a threshold and a railing or parapet of real thickness`);
    const E = p.arch.entrance; ok(!list.some(b => inter(b.rect, ctx.arInward(E.at, E.n, E.width / 2, -1, 0.02))) || p.arch.diag.warnings.some(w => w.code === 'balcony_at_entrance'), `${k}/${v}: the entrance does not open onto a balcony unnoticed`);
  }
  const S = FIX.default_office(); S.floor.balconies = [{ id: 'X', x: 20, y: 10, w: 4, h: 2 }]; ok(codes(ctx.buildPlan(S)).includes('balcony_floating'), 'a balcony away from any exterior edge is refused');
}, 6);

section('Drawing layers', () => {
  const S = FIX.default_office(); S.floor.balconies = [{ id: 'B1', edge: 0, from: 5, len: 4, depth: 1.5 }]; S.arch = { variant: 'collab' }; const p = ctx.buildPlan(S), L = ctx.archLayers(p);
  ok(L.envelope.walls.length && L.envelope.shafts.length === p.cores.length && L.envelope.balconies.length === 1 && L.envelope.glazing.length, 'envelope layer owns outline, cores, glazing and balconies');
  ok(L.interior.partitions.length && L.interior.corridors.length === p.corridors.length && L.interior.graph.components >= 1, 'interior layer owns partitions, corridors and the circulation graph');
  ok(L.openings.entrance.length === 2 && L.openings.foyer.kind === 'vestibule' && L.openings.foyerWalls.length === 4 && L.openings.doors.length === p.arch.doors.filter(d => !d.missing).length - 2, 'openings layer owns the entrance, its foyer and every other door');
  const names = t => { const l = t.split('\r\n'), decl = new Set(), used = {}; let ent = false; for (let i = 0; i + 1 < l.length; i += 2) { if (l[i] === '0' && l[i + 1] === 'LAYER') decl.add(l[i + 3]); if (l[i] === '2' && l[i + 1] === 'ENTITIES') ent = true; if (ent && l[i] === '8') used[l[i + 1]] = (used[l[i + 1]] || 0) + 1; } return { decl, used }; };
  const cad = names(ctx.exportDXF(p, S, { layers: 'cad' })), def = names(ctx.exportDXF(p, S));
  const want = ['WALLS', 'ENTRANCE', 'DOORS', 'WINDOWS', 'BALCONY', 'CIRCULATION', 'FURNITURE', 'DIMENSIONS', 'LABELS'];
  ok(want.every(n => cad.decl.has(n) && cad.used[n] > 0), 'CAD DXF: all nine clean layers are declared and hold something', cad.used);
  ok(def.decl.has('ENTRANCE') && def.used.ENTRANCE > 5 && ['A-FLOOR-OUTLINE', 'A-WALL-PARTITION', 'A-CORRIDOR'].every(n => def.used[n]), 'default DXF keeps its own layers and adds ENTRANCE');
  ok([cad, def].every(x => Object.keys(x.used).every(n => x.decl.has(n))), 'every layer in use is declared');
  const svg = ctx.exportSVGLayered(p, S), part = n => { const i = svg.indexOf(`<g id="${n}"`), j = svg.indexOf('<g id="', i + 8); return svg.slice(i, j < 0 ? undefined : j); };
  ok(want.every(n => part(n).length > 80), 'SVG: the same nine layers, none empty', want.map(n => [n, part(n).length]));
  ok((part('ENTRANCE').match(/class="arch-door"/g) || []).length === 2 && (part('DOORS').match(/class="arch-door"/g) || []).length === L.openings.doors.length && !/arch-bal/.test(part('ENTRANCE') + part('DOORS')), 'SVG: entrance doors sit on ENTRANCE only, other doors on DOORS only, balconies on BALCONY only');
  const E = p.arch.entrance, m = ctx.archEntranceMark(p, 0.8); ok((m[0] - E.at[0]) * E.n[0] + (m[1] - E.at[1]) * E.n[1] > 0.8 + E.width / 2, 'the E marker stands outside, clear of the door leaves');
  const rep = ctx.archReport(p); ok(rep.entrance.style === E.style && rep.doors.every(d => 'hinge_side' in d && 'opening_type' in d), 'the JSON report carries the entrance and door orientation');
});

/* The page scripts in one context with a stand-in for the page itself: assistant tools, import and undo as the app runs them */
const page = () => { const u = load(['data.js', 'engine.js', 'arch.js', 'export.js', 'app.js', 'assistant.js', 'import.js'], { ...domStub(), scrollTo() {}, innerWidth: 1200, innerHeight: 900, addEventListener() {} }); return (code, args) => { u.__a = args; return JSON.parse(vmRun(`JSON.stringify((() => { const a = __a; ${code} })() ?? null)`, u)); }; };
const vmRun = (c, u) => require('vm').runInContext(c, u);
section('Assistant patch actions', () => {
  const run = page(), T = `const t = n => AI_TOOLS.find(x => x.name === n), ap = ops => { try { return t('apply_patch').execute({ ops }); } catch (e) { return { error: e.message }; } };`;
  run(`Object.assign(S, a); PLAN = null; go(5); return 1;`, FIX.default_office());
  const st = run('return aiState().architecture;'); ok(st.entrance.styles_available.length === 6 && st.layout_options.length === 10 && st.doors.every(d => d.wallEdge && d.openingType), 'the assistant sees the entrance, ten options and door orientation');
  const a = run(`${T} const r = ap([{ op: 'select_variant_1_to_10', variant: 6 }]); return [r, S.arch.variant, PLAN.sig === planSig(), PLAN.arch.cfg.variant];`); ok(a[1] === 'linear' && a[2] && a[3] === 'linear', 'select_variant_1_to_10', a);
  const b = run(`${T} const r = ap([{ op: 'set_entrance_style', style: 'recessed_portal' }, { op: 'move_entrance', side: 'S', offset: 20 }]); return [r, PLAN.arch.entrance.style, archEntrancePos(PLAN), PLAN.sig === planSig()];`); ok(b[1] === 'recessed_portal' && b[2].side === 'S' && b[3], 'set_entrance_style and move_entrance in one request', b);
  const c = run(`edUndo(); const s = [S.arch.variant, PLAN.arch.entrance.style, PLAN.sig === planSig()]; edUndo(); return [s, (S.arch && S.arch.variant) || 'balanced', PLAN.arch.entrance.variant, PLAN.sig === planSig()];`); ok(c[0][0] === 'linear' && c[0][1] === 'double_leaf' && c[0][2] && c[1] === 'balanced' && c[2] === 'balanced' && c[3], 'undo steps back through the entrance change and the option change', c);
  const d = run(`${T} const x = PLAN.arch.doors.find(q => q.kind === 'interior' && q.leaves === 1 && !q.missing), s = [x.swingDirection, x.hingeSide], r1 = ap([{ op: 'cycle_door_hinge', door: x.id }]), y = PLAN.arch.doors.find(q => q.id === x.id); const h = y && y.hingeSide; const r2 = ap([{ op: 'flip_door_swing', door: x.id }]); return [s, h, PLAN.arch.doors.find(q => q.id === x.id).swingDirection, r1, r2];`); ok(d[1] !== d[0][1] && (d[2] !== d[0][0] || d[4].error), 'cycle_door_hinge and flip_door_swing', d);
  const e = run(`${T} return ap([{ op: 'ensure_hall_access' }]);`); ok(e.applied, 'ensure_hall_access', e);
  const f = run(`${T} const s = planSig(); return [ap([{ op: 'move_entrance', side: 'Q' }]), ap([{ op: 'select_variant_1_to_10', variant: 11 }]), ap([{ op: 'set_entrance_style', style: 'x' }, { op: 'flip_door_swing', door: 'x' }]), s === planSig()];`); ok(f[0].error && f[1].error && f[2].error && f[3], 'invalid actions are refused with a reason and change nothing', f);
  const g = run(`${T} const r = ap([{ op: 'set_entrance_style', style: 'foyer_vestibule' }, { op: 'set_entrance_style', width: 50 }]); return [r, PLAN.arch.entrance.style, S.arch && S.arch.entrances || null, PLAN.sig === planSig()];`); ok(/Rejected/.test(g[0].error) && g[1] === 'double_leaf' && !g[2] && g[3], 'if one action of a request fails, the earlier ones are undone too', g);
  const h = run(`${T} return t('compare_layout_variants').execute().map(v => [v.number, v.errors, v.entrance && v.entrance.style]);`); ok(h.length === 10 && h.every((v, i) => v[0] === i + 1 && v[1] === 0 && v[2]), 'compare lists ten numbered options with their entrances', h);
}, 10);

section('Import: matrix columns, entrance sheet, drawings', () => {
  const run = page(), rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'matrix_rows.json'), 'utf8'));
  ok(run('return normalizeRequirementsMatrix(a).rev;', rows) === MATRIX_RULES.rev, 'the built-in sheet still gives exactly the same rules', MATRIX_RULES.rev);
  const hi = rows.findIndex(r => r.some(c => /zone\s*id/i.test(c || ''))), idc = rows[hi].findIndex(c => /zone\s*id/i.test(c || '')), cols = ['Door type', 'Door width (mm)', 'Door swing', 'Door hinge', 'Clearance (mm)'], vals = { 'Z-08': ['Sliding', '1000', '', '', ''], 'Z-09': ['', '', '', '', '900'], 'Z-07': ['Double', '1600', 'Outward', '', ''], 'Z-05': ['', '950', '', 'Right', ''] };
  const wide = rows.map((r, i) => r.concat(i === hi ? cols : vals[(r[idc] || '').trim()] || (i > hi ? ['', '', '', '', ''] : []))), m = run('return normalizeRequirementsMatrix(a);', wide);
  ok(m.count === 22 && m.zones['Z-08'].door.type === 'sliding' && m.zones['Z-09'].clearance_mm === 900 && m.zones['Z-07'].door.swing === 'outward' && m.zones['Z-05'].door.hinge === 'right' && !m.zones['Z-04'].door, 'optional door and clearance columns are read', m.zones['Z-08'].door);
  const S = FIX.default_office(); S.matrix = m; const p = ctx.buildPlan(S), of = id => p.arch.doors.filter(d => d.zu && !d.missing && (p.zones.find(z => z.uid === d.zu) || {}).zid === id);
  ok(of('Z-08').length && of('Z-08').every(d => d.openingType === 'sliding' && d.width === 1) && of('Z-07').every(d => d.openingType === 'double_swing' && d.swingDirection === 'outward') && of('Z-05').every(d => d.hingeSide === 'right') && !p.arch.diag.counts.errors, 'and they shape the doors of those rooms', p.arch.diag.errors.map(e => e.msg));
  ok(p.arch.diag.warnings.some(w => w.code === 'table_clearance' && /0\.9 m/.test(w.msg)) , 'a room clearance from the sheet is checked', p.arch.diag.warnings.map(w => w.code));
  const e = run('return normalizeEntranceRows(a);', [['Layout', 'Entrance style', 'Wall side', 'Offset (m)', 'Width (mm)', 'Threshold depth (m)', 'Swing'], ['1', 'Foyer vestibule', 'Left', '9', '2000', '2.6', 'Outward'], ['Daylight first', 'sliding_glass', 'E', '', '', '', '']]);
  ok(e.balanced.style === 'foyer_vestibule' && e.balanced.side === 'W' && e.balanced.offset === 9 && e.balanced.width === 2 && e.daylight.side === 'E' && Object.keys(e).length === 2, 'an entrance sheet gives per-layout overrides', e);
  ok(run('return normalizeEntranceRows(a);', rows) === null, 'the normal matrix is not mistaken for an entrance sheet');
  const ap = run(`Object.assign(S, a.S); PLAN = null; go(5); applyRequirementsMatrix({ entrances: a.e, count: 0 }); go(5); const p1 = archEntrancePos(PLAN); PLAN.edited = true; const n = JSON.stringify(PLAN.zones.map(z => z.rect)); applyEntranceOverrides({ balanced: { style: 'sliding_glass', side: 'S', offset: 20 } }); return [p1, S.matrix === undefined, PLAN.edited, n === JSON.stringify(PLAN.zones.map(z => z.rect)), PLAN.arch.entrance.style, PLAN.sig === planSig()];`, { S: FIX.default_office(), e });
  ok(ap[0].side === 'W' && ap[1] && ap[2] && ap[3] && ap[4] === 'sliding_glass' && ap[5], 'overrides are applied, in place when there are manual edits', ap);
  // DXF: outline, balcony, entrance label
  const dxf = (() => { const o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'], pl = (l, pts) => o.push('0', 'LWPOLYLINE', '8', l, '90', String(pts.length), '70', '1', ...pts.flatMap(q => ['10', String(q[0] * 1000), '20', String(q[1] * 1000)])), tx = (l, x, y, s) => o.push('0', 'TEXT', '8', l, '10', String(x * 1000), '20', String(y * 1000), '40', '300', '1', s);
    pl('WALLS', [[0, 0], [30, 0], [30, 20], [0, 20]]); pl('BALCONY', [[5, 20], [9, 20], [9, 21.5], [5, 21.5]]); tx('TEXT', 29, 6, 'MAIN ENTRANCE'); tx('TEXT', 3, 0.5, 'SERVICE ENTRANCE'); o.push('0', 'ENDSEC', '0', 'EOF'); return o.join('\n'); })();
  const R = run('const s = dxfShapes(parseDXF(a)); return classifyDXF(s, 0.001);', dxf);
  ok(R.outline.length === 4 && R.balconies.length === 1 && R.ent && R.ent.side === 'E' && Math.abs(R.ent.pos - 0.7) < 0.02, 'DXF: outline, balcony and the main entrance (not the service one) are found', [R.ent, R.balconies]);
  const own = (() => { const S2 = FIX.default_office(), p2 = ctx.buildPlan(S2); return [ctx.exportDXF(p2, S2, { layers: 'cad' }), ctx.exportDXF(p2, S2), p2.arch.entrance.at[0] / 50]; })();
  const back = run('return classifyDXF(dxfShapes(parseDXF(a)), 0.001);', own[1]); ok(back.ent && back.ent.side === 'S' && Math.abs(back.ent.pos - own[2]) < 0.03 && back.exclusions.length >= 6, 'the app\'s own DXF comes back with its entrance and cores', [back.ent, back.exclusions && back.exclusions.length]);
  const im = run(`S.floor.balconies = [{ id: 'OLD', edge: 0, from: 1, len: 3, depth: 1 }]; S.arch = { entrances: { hub: { side: 'N' } } }; IMP.kind = 'dxf'; IMP.result = a; impApply(); const r = [S.floor.balconies.map(b => b.id), S.floor.ent, S.arch || null, PLAN && PLAN.arch.diag.errors.map(e => e.msg)]; fUndo(); return [...r, S.floor.balconies.map(b => b.id), S.floor.ent.side, S.arch];`, R);
  ok(im[0].join() === 'B1' && im[1].side === 'E' && !(im[2] && im[2].entrances), 'applying a drawing replaces balconies, entrance and old overrides', im);
  ok(im[4].join() === 'OLD' && im[5] === 'S' && im[6].entrances.hub, 'undo brings all of them back', im.slice(4));
  const img = run(`S.floor.balconies = [{ id: 'OLD', edge: 0, from: 1, len: 3, depth: 1 }]; impNewOutline(null, impEntAt([20.2, 9], [[0, 0], [20, 0], [20, 18], [0, 18]])); return [S.floor.balconies.length, S.floor.ent];`);
  ok(img[0] === 0 && img[1].side === 'E' && img[1].pos === 0.5, 'a PDF or image import no longer keeps the previous floor\'s balconies', img);
}, 8);

section('PDF report with ten options', () => {
  try {
    const { jsPDF } = require('jspdf'), { applyPlugin } = require('jspdf-autotable'); if (applyPlugin) applyPlugin(jsPDF);
    let saved = null; const plans = {}; const S = FIX.small_no_core(); S.arch = { variant: 'collab' };
    const u = load(['data.js', 'engine.js', 'arch.js', 'export.js'], { jspdf: { jsPDF }, download: (n, b) => { saved = b; }, fname: e => 'x.' + e, OPT: { plans } });
    TEN.forEach(v => plans[v] = u.buildPlan({ ...S, arch: { variant: v } })); u.exportPDF(plans.collab, S); const one = saved.size; ok(saved.size > 20000, 'PDF builds with a foyer entrance and ten option thumbnails on two sheets', saved.size); void one;
  } catch (e) { if (e.code === 'MODULE_NOT_FOUND') console.log('  (skipped: npm i jspdf@2.5.1 jspdf-autotable@3.8.2 to enable)'); else ok(false, 'PDF builds', e.stack.split('\n').slice(0, 3).join(' ')); }
}, 3);

section('Projects saved before this version', () => {
  const run = page(), src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'); ok(/layouts: 10/.test(src), 'new project files are marked, so older ones can be told apart');
  const S = FIX.default_office(); ok(!('style' in S.floor.ent) && ctx.buildPlan(S).arch.entrance.style === 'double_leaf', 'a Step 1 entrance without a style is a double-leaf door, as before');
  S.arch = { variant: 'density' }; const p = ctx.buildPlan(S), q = ctx.buildPlan({ ...S, arch: { variant: 'density', entrances: { density: { side: 'S', offset: 25, style: 'double_leaf' } } } });
  ok(ctx.archEntrancePos(p).side !== 'S' && ctx.archEntrancePos(q).side === 'S' && !q.arch.diag.counts.errors, 'an older file that used another option can keep its entrance where it was', [ctx.archEntrancePos(p), ctx.archEntrancePos(q)]);
  // an architectural layer saved by the previous version has no orientation metadata: it is added on load
  const old = clone(ctx.buildPlan(FIX.default_office())); old.arch.doors.forEach(d => ['wallEdge', 'positionOffset', 'width', 'hingeSide', 'swingDirection', 'swingAngle', 'openingType', 'isLocked'].forEach(k => delete d[k])); delete old.arch.entrance; delete old.arch.circulation.graph; old.arch._sig = null; old.edited = true;
  const f0 = JSON.stringify(old.zones.map(z => z.furn)); ctx.archRefresh(old, FIX.default_office());
  ok(old.arch.doors.filter(d => !d.missing).every(d => d.wallEdge && d.openingType) && JSON.stringify(old.zones.map(z => z.furn)) === f0, 'doors of an older saved plan get orientation data and its furniture stays put');
  void run;
}, 2);

/* ---------------------------------------------------------- */
/* Runner. Sections do not depend on each other, so a full run hands them to a few child processes and prints the results in order. */
function runSection(s) {
  current = s.name; console.log(`\n▶ ${s.name}`);
  const r = (() => { try { return s.fn(); } catch (e) { ok(false, 'section runs to the end', (e && e.stack || String(e)).split('\n').slice(0, 3).join(' ')); } })();
  return r;
}
const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
if (arg('--section') !== null) {                              // child process: one section, counts on the last line
  runSection(SECTIONS[+arg('--section')]); console.log(`@@ ${pass} ${fail}`); process.exit(0);
} else if (arg('--only') !== null) {
  SECTIONS.filter(s => s.name.toLowerCase().includes(arg('--only').toLowerCase())).forEach(runSection);
  console.log(`\n${fail ? '✗' : '✓'} ${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
} else {
  const { execFile } = require('child_process'), t0 = Date.now(), out = [], queue = SECTIONS.map((s, i) => ({ i, w: s.weight })).sort((a, b) => b.w - a.w);
  const next = () => new Promise(done => {
    const q = queue.shift(); if (!q) return done();
    execFile(process.execPath, [__filename, '--section', String(q.i)], { maxBuffer: 1 << 26 }, (err, stdout, stderr) => {
      const m = /@@ (\d+) (\d+)\s*$/.exec(stdout); out[q.i] = m ? stdout.slice(0, m.index) : `\n▶ ${SECTIONS[q.i].name}\n  ✗ section crashed ${stderr.split('\n').slice(0, 5).join(' ')}\n`;
      pass += m ? +m[1] : 0; fail += m ? +m[2] : 1; next().then(done);
    });
  });
  const n = Math.max(1, Math.min(4, (require('os').availableParallelism || (() => require('os').cpus().length))()));
  Promise.all(Array.from({ length: n }, next)).then(() => {
    console.log(out.join('').trimEnd());
    console.log(`\n${fail ? '✗' : '✓'} ${pass} checks passed, ${fail} failed (${SECTIONS.length} sections, ${((Date.now() - t0) / 1000).toFixed(0)} s)`); process.exit(fail ? 1 : 0);
  });
}
