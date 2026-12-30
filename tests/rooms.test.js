// Room templates, grouped rooms, merged strips and the P10 ranking (planning/rooms.js), without a browser.
// node tests/rooms.test.js [fixture ...]   all 12 floors when none are named; "-" runs only the checks that need no floor
const vm = require('vm'), { load } = require('./harness'), { FIX, FIX_NEW } = require('./fixtures');
let pass = 0; const bad = [], ok = (c, m) => { if (c) pass++; else bad.push(m); };
const BASE = ['data.js', 'engine.js', 'arch.js', 'export.js', 'floors.js'], C = load(['planning/deskfield.js', 'planning/rooms.js', ...BASE]), OLD = load(['planning/deskfield.js', ...BASE]), ev = s => vm.runInContext(s, C);
const ALL = { ...FIX, ...FIX_NEW }, args = process.argv.slice(2), names = args.length ? args.filter(a => a !== '-') : Object.keys(ALL), T = ev('ROOM_TEMPLATES'), R = ev('ROOM_RULES'), W = ev('RANK_WEIGHTS');
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t, box = f => f.sh === 'c' ? { x: f.cx - f.r, y: f.cy - f.r, w: 2 * f.r, h: 2 * f.r } : f, hit = (a, b, t = 0.02) => a.x < b.x + b.w - t && a.x + a.w > b.x + t && a.y < b.y + b.h - t && a.y + a.h > b.y + t;

if (!names.length || !args.length) {
  // 1. the starting sizes asked for
  for (const [k, w, d, n] of [['phone', 1.2, 1.5, 1], ['focus', 1.8, 2.1, 1], ['m4', 2.7, 3, 4], ['m6', 3, 3.6, 6], ['m8', 3.3, 4.5, 8], ['m10', 3.6, 5.4, 10], ['conf16', 4.8, 7.2, 16]]) ok(near(T[k].w, w) && near(T[k].d, d) && T[k].seats === n, `${k}: ${w} x ${d} m for ${n}`);
  // 2. each meeting template on its own: seats all there, 0.9 m from table to walls, nothing overlapping
  for (const k of ['m4', 'm6', 'm8', 'm10', 'c10', 'conf16']) for (const turn of [0, 1]) {
    const w = turn ? T[k].d : T[k].w, h = turn ? T[k].w : T[k].d, z = { zid: T[k].zid, tpl: k, seats: T[k].seats, enclosed: true, label: k, rect: { x: 10, y: 20, w, h } }; C.furnish(z, { rooms: true, deskW: 1.2, deskD: 0.7 }, [], []);
    const ch = z.furn.filter(f => /chair/.test(f.t)), tb = z.furn.filter(f => /[cm]table/.test(f.t)).map(box), all = z.furn.filter(f => !/runner|shelf/.test(f.t)).map(box), m = Math.min(...tb.flatMap(b => [b.x - 10, b.y - 20, 10 + w - b.x - b.w, 20 + h - b.y - b.h]));
    ok(ch.length === T[k].seats, `${k}${turn ? ' turned' : ''}: ${ch.length} of ${T[k].seats} chairs`); ok(tb.length === 1 && m >= R.clear - 0.02, `${k}${turn ? ' turned' : ''}: ${m.toFixed(2)} m from table to wall`);
    ok(!ch.some((a, i) => ch.some((b, j) => j > i && hit(box(a), box(b)))) && !all.some(b => b.x < 10 - 0.02 || b.y < 20 - 0.02 || b.x + b.w > 10 + w + 0.02 || b.y + b.h > 20 + h + 0.02), `${k}${turn ? ' turned' : ''}: chairs clear of each other, contents inside the room`);
  }
  // 3. a column beside the table: the table moves or gets shorter, it does not disappear
  for (const [k, w, h] of [['m6', 3.6, 3.9], ['m10', 3.9, 5.4], ['conf16', 4.8, 7.5]]) { const z = { zid: T[k].zid, tpl: k, seats: T[k].seats, enclosed: true, label: k, rect: { x: 0, y: 0, w, h } }, col = { cx: w - 0.2, cy: h / 2, x: w - 0.2, y: h / 2, w: 0.6, h: 0.6, s: 0.6 }; const cols = [col]; C.furnish(z, { rooms: true, deskW: 1.2, deskD: 0.7 }, cols, []); ok(z.furn.some(f => /table/.test(f.t)) && z.furn.filter(f => /chair/.test(f.t)).length >= 4, `${k}: still has a table and 4 chairs beside a column`); }
  // 4. the mix keeps the seats of the brief and never repeats one size throughout
  for (let n = 1; n <= 40; n++) { const m = C.roomMix(n, 6), s = m.reduce((a, b) => a + b, 0); ok(m.length === n && s >= Math.min(6 * n, 10 * n), `${n} rooms: ${s} seats for ${6 * n}`); if (n >= 3) ok(new Set(m).size >= 2, `${n} rooms: more than one size`); }
  // 5. ranking: weights, formula, directions, gates and tie-breaks
  ok(near(W.desks, 0.4) && ['m2PerDesk', 'spare', 'glazing', 'exit'].every(k => near(W[k], 0.15)) && near(Object.values(W).reduce((a, b) => a + b), 1), 'weights 40/15/15/15/15');
  const mk = (desks, o = {}) => { const wide = o.wide || 10, z = { zid: 'Z-01', rect: { x: 0, y: 0, w: wide, h: 10 }, placedN: desks, furn: Array.from({ length: desks }, (_, i) => ({ t: 'desk', x: i < (o.glz ?? 5) ? 1 : 30, y: 5, w: 1, h: 0.7 })) };
    return { zones: [z, ...Array.from({ length: o.rooms ?? 4 }, () => ({ zid: 'Z-08', enclosed: true, rect: { x: 0, y: 0, w: 1, h: 1 }, furn: [] }))], corridors: [{ x: 0, y: 0, w: 200 - wide * 10 - (o.rooms ?? 4) - (o.spare ?? 10), h: 1 }], area: { gross: 200, exclTotal: 0 }, lost: o.lost || 0, arch: { metrics: { egress: { max_travel_m: o.exit ?? 20 } }, diag: { counts: { errors: o.err || 0 }, warnings: Array.from({ length: o.via || 0 }, () => ({ code: 'access_via_room' })) }, envelope: { glazing: [{ x1: 0, y1: 0, x2: 0, y2: 10 }] } } }; };
  const first = (...p) => ev('rankPlans')(p).find(r => r.rank === 1).index, q = ev('rankPlans')([mk(20), mk(10, { exit: 40, glz: 5, spare: 48 })]);
  ok(q[0].score === 100, `best on all five scores 100 (${q[0].score})`);
  { const e = 100 * (0.4 * 10 / 20 + 0.15 * (100 / 20) / (100 / 10) + 0.15 * ((200 - 48) / 200) / ((200 - 10) / 200) + 0.15 * 5 / 5 + 0.15 * 20 / 40); ok(near(q[1].score, e, 0.051), `score by hand ${e.toFixed(2)}, ranked ${q[1].score}`); }
  ok(first(mk(20, { exit: 40 }), mk(20)) === 1, 'shorter exit wins'); ok(first(mk(20, { spare: 60 }), mk(20)) === 1, 'less spare wins'); ok(first(mk(20, { glz: 2 }), mk(20)) === 1, 'more desks near glazing wins'); ok(first(mk(20, { wide: 14 }), mk(20)) === 1, 'less area per desk wins'); ok(first(mk(20), mk(21)) === 1, 'more desks wins');
  ok(first(mk(30, { err: 1 }), mk(20)) === 1, 'a plan with errors never beats one without'); ok(first(mk(30, { via: 1 }), mk(20)) === 1, 'nor does one with a room reached through a room'); ok(first(mk(20, { rooms: 3 }), mk(20, { exit: 40, spare: 30 })) === 1, 'losing rooms does not win'); ok(first(mk(9, { rooms: 11 }), mk(22, { rooms: 10 })) === 1, 'losing over half the desks does not win');
  ok(first(mk(20), mk(20)) === 0, 'a full tie keeps the given order'); ok(JSON.stringify(ev('rankPlans')([mk(20), mk(18), mk(19)])) === JSON.stringify(ev('rankPlans')([mk(20), mk(18), mk(19)])), 'repeatable');
}

// 6. whole floors
const strip = p => JSON.stringify([p.zones, p.cores, p.cols, p.corridors, p.warnings, p.P, p.desksPlaced, p.arch && p.arch.doors]);
for (const n of names) {
  const a = C.buildPlan(ALL[n]()), o = OLD.buildPlan(ALL[n]()); ok(strip(a) === strip(o), `${n}: option off, plan identical to the engine without templates`); ok(!a.roomRank, `${n}: option off, nothing added`);
  const s = ALL[n](); s.profile.roomTemplates = true; s.profile.denseDesks = true; const p = C.buildPlan(s), e = p.arch.diag, mt = p.zones.filter(z => /^Z-0[678]$/.test(z.zid));
  ok(e.counts.errors === 0, `${n}: ${e.counts.errors} errors ${e.errors.slice(0, 2).map(x => x.code)}`); ok(!e.warnings.some(w => w.code === 'access_via_room'), `${n}: no room reached only through another`);
  ok(!p.zones.some(z => z.zid === 'SPARE'), `${n}: no nameless areas`); ok(!p.zones.some(z => !(z.furn || []).length), `${n}: every area has a use: ${p.zones.filter(z => !(z.furn || []).length).map(z => z.label)}`);
  ok(mt.every(z => z.furn.some(f => /[bcm]table/.test(f.t))), `${n}: every meeting room has its table`); ok(new Set(p.zones.filter(z => z.zid === 'Z-08').map(z => z.tpl)).size >= Math.min(3, mt.filter(z => z.zid === 'Z-08').length), `${n}: mixed meeting sizes`);
  ok(!p.zones.some((x, i) => p.zones.some((y, j) => j > i && hit(x.rect, y.rect, 0.05))), `${n}: areas do not overlap`);
  const r = p.roomRank; ok(r && r.tried[0].rank === 1 && r.tried[0].mode === r.used && r.tried.every((t, i) => t.rank === i + 1), `${n}: the comparison is on the plan and the winner is used`);
  ok(p.desksPlaced >= 0.95 * o.desksPlaced, `${n}: ${p.desksPlaced} desks, ${o.desksPlaced} without templates`);
}
console.log(bad.slice(0, 25).map(b => 'FAIL ' + b).join('\n')); console.log(`${pass} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
