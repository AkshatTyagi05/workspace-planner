// Dimension sheet, levels and notes, and the project defaults for walls, toilets, fire doors and shafts.   node tests/dimensions.test.js
const path = require('path'), vm = require('vm'), { load } = require('./harness'), { FIX, FIX_NEW } = require('./fixtures');
let pass = 0; const bad = [], ok = (c, m) => { if (c) pass++; else bad.push(m); };
const FILES = ['standards', 'geom', 'symbols', 'equipment', 'walls', 'curves', 'cores', 'fittings', 'annotate', 'dimensions', 'finishes', 'sheets', 'output', 'pdf', 'screen'].map(f => path.join('detail', f + '.js'));
const C = load(['planning/deskfield.js', 'planning/rooms.js', 'data.js', 'engine.js', 'arch.js', 'export.js', 'floors.js', ...FILES]), ev = s => vm.runInContext(s, C), S = ev('DT_STD');
const angled = () => { const s = FIX.default_office(); s.floor.method = 'coords'; s.floor.pts = [[0, 0], [38, 0], [50, 12], [50, 30], [8, 30], [0, 22]]; return s; };
const texts = p => p.filter(q => q.k === 't').map(q => String(q.text)), num = s => !/NaN|undefined|Infinity/.test(s);
const hit = (a, b) => a.x < b.x + b.w - 0.02 && a.x + a.w > b.x + 0.02 && a.y < b.y + b.h - 0.02 && a.y + a.h > b.y + 0.02;
let rooms = 0, missed = 0;
for (const [name, make] of Object.entries({ ...FIX, ...FIX_NEW, angled })) {
  const plan = C.buildPlan(make()), before = JSON.stringify(plan), B = C.Detail.build(plan, 'dimension', {}), k = B.scale / 1000, tags = C.dtTags(plan, k, C.dtCoreDims(plan, k).boxes), R = C.dtRoomDims(plan, k, tags);
  // every figure is the plan's own size, and every enclosed room has both directions or is named in the notes
  R.dims.forEach(d => { const r = plan.zones[d.zi].rect; ok(Math.abs(d.mm - (d.axis === 'x' ? r.w : r.h) * 1000) <= 1.01, `${name}: ${plan.zones[d.zi].label} ${d.axis} shows ${d.mm}`); });
  const notes = texts(B.prims).join(' ');
  plan.zones.forEach((z, i) => { if (!z.enclosed || z.zid === 'SPARE') return; ['x', 'y'].forEach(a => { rooms++; const n = R.dims.filter(d => d.zi === i && d.axis === a).length, sk = R.skipped.some(q => q[0] === i && q[1] === a); if (sk) missed++; ok(n + (sk ? 1 : 0) === 1, `${name}: ${z.label} ${a} is dimensioned ${n} times`); if (sk) ok(notes.replace(/\s+/g, ' ').includes(z.label), `${name}: ${z.label} is named in the notes`); }); });
  // room figures keep clear of names and of each other
  const boxes = R.prims.filter(p => p.k === 't').map(p => { const w = String(p.text).length * 0.6 * p.h, h = p.h * 0.9; return p.rot ? { x: p.at[0] - h / 2, y: p.at[1] - w / 2, w: h, h: w } : { x: p.at[0] - w / 2, y: p.at[1] - h / 2, w, h }; }), names = C.dtTextBoxes(tags);
  ok(boxes.every((b, i) => !boxes.some((c, j) => j > i && hit(b, c))), `${name}: figures overlap each other`); ok(boxes.every(b => !names.some(c => hit(b, c))), `${name}: a figure lies under a name`);
  const over = R.prims.filter(p => p.k === 't' && / = \d+ EQ$/.test(p.text)); over.forEach(p => { const [, t, n] = String(p.text).match(/^(\d+) = (\d+) EQ$/); ok(+n >= 3 && +t > 0, `${name}: ${p.text}`); }); ok(R.dims.some(d => d.eq) === over.length > 0, `${name}: EQ has its overall figure`);
  const all = texts(B.prims); ok(all.includes(Math.round(plan.bb.w * 1000) + ' / AS SITE') && all.includes(Math.round(plan.bb.h * 1000) + ' / AS SITE'), `${name}: overall size, marked as site`);
  ok(all.some(t => /not supplied/.test(t)) && !all.some(t => /^(LVL|FFL)/.test(t)) && !all.some(t => /RAMP|RAISED/.test(t)), `${name}: no level, ramp or raised floor is made up`);
  const v = B.view; ok(B.prims.every(p => (p.pts || [p.c || p.at]).every(q => q[0] >= v.x - 1e-6 && q[1] >= v.y - 1e-6 && q[0] <= v.x + v.w + 1e-6 && q[1] <= v.y + v.h + 1e-6)), `${name}: everything is on the paper`);
  for (const paper of ['A1', 'A3']) { const svg = C.Detail.svg(plan, 'dimension', { paper }), dxf = C.Detail.dxf(plan, 'dimension', { paper }); ok(num(svg) && num(dxf) && dxf.endsWith('EOF'), `${name}/${paper}: output is sound`); }
  const n = C.dtToiletCount(plan); ok(!plan.cores.some(c => c.type === 'wash') || n.drawn.cleaner === 1, `${name}: ${n.drawn.cleaner} cleaner's sinks`);
  ok(JSON.stringify(plan) === before, `${name}: the sheet changed the plan`);
}
ok(missed <= rooms * 0.02, `${missed} of ${rooms} room dimensions left out`);
const plan = C.buildPlan(FIX.default_office()), T = m => texts(C.Detail.build(plan, 'dimension', m).prims), count = m => C.Detail.build(plan, 'dimension', m).prims.length;
// sloping side at its true length; supplied levels, ramps, raised floor and notes; bad entries are ignored
ok(texts(C.dtEdgeDims(C.buildPlan(angled()), 0.1)).includes('16971'), 'sloping side: 12 x 12 m is 16971');
const A = { levels: [{ x: 5, y: 5, mm: 0, label: 'ffl' }, { x: 6, y: 6, mm: -150 }], ramps: [{ x: 5, y: 8, w: 1.5, h: 2.4, from: 0, to: 200, dir: 'S' }], raised: [{ x: 10, y: 10, w: 4, h: 3, mm: 150 }], notes: [{ x: 3, y: 3, text: 'Check on site' }] }, t = T({ annot: A });
ok(t.includes('FFL ±0') && t.includes('LVL -150') && t.includes('RAMP UP 1:12') && t.includes('RAISED FLOOR +150') && t.includes('CHECK ON SITE') && !t.some(q => /not supplied/.test(q)), 'supplied levels, ramp, raised floor and note');
ok(!T({ annot: { verified: true } }).some(q => /AS SITE/.test(q)), 'verified: no as-site marks'); ok(count({ annot: { levels: [{ x: 1 }, null, { x: 'a', y: 2, mm: 3 }], ramps: [{ x: 1, y: 1, w: 1, h: 1, from: 5, to: 5, dir: 'N' }, { x: 1, y: 1, w: 1, h: 1, from: 0, to: 5 }], raised: [{ x: 0, y: 0, w: 0, h: 1, mm: 1 }], notes: 'x' } }) === count({ annot: {} }), 'bad entries are left out');
const ramp = up => C.dtAnnotations({ annot: { ramps: [{ x: 0, y: 0, w: 2, h: 1, from: up ? 0 : 100, to: up ? 100 : 0, dir: 'E' }] } }, 0.1).filter(p => p.k === 'p')[1].pts[1][0]; ok(ramp(true) > 1 && ramp(false) < 1, 'ramp arrow points uphill');
ok(num(C.detailPlanSVG({ ...plan, annot: A }, {})) && C.detailPlanSVG({ ...plan, annot: A }, {}).includes('RAMP UP 1:12') && !C.detailPlanSVG(plan, {}).includes('RAMP'), 'layout tab shows them only when supplied');
// project defaults
ok([[6, 0], [7, 1], [20, 1], [21, 2], [45, 2], [46, 3], [70, 3], [71, 4], [100, 4], [101, 5], [200, 7], [201, 8], [240, 8], [280, 9]].every(([m, n]) => C.dtUrinalNeed(m) === n), 'urinal bands');
ok(S.wall.partition === 0.1 && S.block.t === 0.15 && S.double.t === 0.23 && S.wall.exterior === 0.23 && S.toilet.m.wc === 25 && S.toilet.f.wc === 15 && S.toilet.m.basin === 25, 'wall and toilet defaults');
const rate = ev('dtFireRating'); ok(rate({ kind: 'exit' }) === 120 && rate({ kind: 'interior', coreType: 'server' }) === 120 && rate({ kind: 'interior', coreType: 'elec' }) === 120 && rate({ kind: 'interior', coreType: 'wash' }) === 0 && rate({ kind: 'interior' }) === 0 && rate({ kind: 'exit', fireRating: 60 }) === 60 && rate({ kind: 'exit', fireRating: 0 }) === 0, 'fire ratings and overrides');
const sched = p => texts(C.Detail.build(p, 'doors', {}).prims).join('|'); ok(/FIRE DOOR 120 MIN \(PROV\.\)/.test(sched(plan)), 'door schedule marks the rating as provisional');
const p2 = JSON.parse(JSON.stringify(plan)), room = p2.zones.find(z => z.enclosed && !S.double.zones.includes(z.zid)); room.wallType = 'double'; const near = p2.arch.walls.filter(w => ev('dtOnRect')(w, room.rect) && !ev('dtOuterWall')(p2, w)); ok(near.length && near.every(w => C.dtWallType(p2, w) === 'double'), 'partition type can be set for one room');
p2.arch.doors.find(d => d.kind === 'exit').fireRating = 60; ok(/FIRE DOOR 60 MIN/.test(sched(p2)), 'a changed rating reaches the schedule');
const st = FIX.default_office(), p3 = C.buildPlan(st), ex = p3.arch.doors.filter(d => d.kind === 'exit'), wc = p3.arch.doors.find(d => d.coreType === 'wash'); ex[0].fireRating = 60; wc.fireRating = 0; p3.arch._sig = null; C.archRefresh(p3, st);
const back = id => p3.arch.doors.find(d => d.id === id); ok(back(ex[0].id) !== ex[0] && back(ex[0].id).fireRating === 60 && back(wc.id).fireRating === 0 && !('fireRating' in back(ex[1].id)), 'ratings outlive a rebuild of the doors, and none is added');
const sh = p2.cores.findIndex(c => c.type === 'shaft'), nm = () => texts(C.dtCores(p2, sh)).join(); ok(nm() === 'PL SHAFT', 'shaft by the toilets is plumbing'); for (const [q, n] of Object.entries(S.shaft)) { p2.cores[sh].service = q; ok(nm() === n + ' SHAFT' && C.dtCores(p2, sh).length > 12, `${q} shaft`); }
p2.cores.forEach((c, i) => { const w = C.dtCoreSides(p2, c); ok(['t', 'b', 'l', 'r'].every(q => w[q] > 0.05 && w[q] <= 0.23), `core ${i}: wall thickness`); });
console.log(`${rooms - missed} of ${rooms} room dimensions drawn`); console.log(`${pass} passed, ${bad.length} failed`); bad.slice(0, 25).forEach(b => console.log('  x', b)); process.exit(bad.length ? 1 : 0);
