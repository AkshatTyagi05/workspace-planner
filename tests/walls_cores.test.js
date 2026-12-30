// Walls, windows, toilets, service rooms and wall-mounted fittings (detail/walls.js, cores.js, fittings.js).   node tests/walls_cores.test.js
const path = require('path'), vm = require('vm'), { load } = require('./harness'), { FIX, FIX_NEW } = require('./fixtures');
let pass = 0; const bad = [], ok = (c, m) => { if (c) pass++; else bad.push(m); };
const FILES = ['standards', 'geom', 'symbols', 'equipment', 'walls', 'curves', 'cores', 'fittings', 'annotate', 'dimensions', 'finishes', 'sheets', 'output', 'pdf', 'screen'].map(f => path.join('detail', f + '.js'));
const C = load(['planning/deskfield.js', 'planning/rooms.js', 'data.js', 'engine.js', 'arch.js', 'export.js', 'floors.js', ...FILES]), ev = s => vm.runInContext(s, C);
const bx = p => p.k === 'c' ? [p.c[0] - p.r, p.c[1] - p.r, p.c[0] + p.r, p.c[1] + p.r] : [Math.min(...p.pts.map(q => q[0])), Math.min(...p.pts.map(q => q[1])), Math.max(...p.pts.map(q => q[0])), Math.max(...p.pts.map(q => q[1]))];
const cut = (a, b, t = 0.02) => a[0] < b[2] - t && a[2] > b[0] + t && a[1] < b[3] - t && a[3] > b[1] + t, rb = r => [r.x, r.y, r.x + r.w, r.y + r.h];
// windows: equal bays close to 1500 or 1200 mm
for (let l = 1.2; l < 60; l += 0.37) { const n = C.dtMullions(l), p = l / n; ok(l < 2.2 || (p >= 1.0 && p <= 1.85), `${l.toFixed(2)} m of glazing: bays of ${p.toFixed(2)} m`); }
ok(C.dtMullions(15) === 10 && C.dtMullions(3.6) === 3 && C.dtMullions(0.4) === 1, 'module: 15 m in 1500s, 3.6 m in 1200s, short panes undivided');
const angled = () => { const s = FIX.default_office(); s.floor.method = 'coords'; s.floor.pts = [[0, 0], [38, 0], [50, 12], [50, 30], [8, 30], [0, 22]]; return s; };
const services = () => { const s = FIX.default_office(); s.floor.cores = s.floor.cores.concat([{ type: 'ahu', x: 34, y: 11, w: 5, h: 4 }, { type: 'server', x: 34, y: 15, w: 5, h: 4 }, { type: 'elec', x: 11, y: 11, w: 4.5, h: 3.5 }, { type: 'fire', x: 11, y: 14.5, w: 4.5, h: 3 }]); return s; };
let av = 0, board = 0, team = 0;
for (const [name, make] of Object.entries({ ...FIX, ...FIX_NEW, angled, services })) for (const rooms of name === 'default_office' ? [0, 1] : [0]) {
  const s = make(); if (rooms) s.profile.roomTemplates = true; const plan = C.buildPlan(s), before = JSON.stringify(plan), W = plan.cores.filter(c => c.type === 'wash'), T = W.map(c => ({ c, doors: C.dtCoreDoors(plan, c), ...C.dtWashRole(plan, c) })); C.__p = plan;
  T.forEach(t => { t.d = ev('DT_CORE.wash')(t.c, t.doors, plan); });
  if (W.length === 2) { ok(T.filter(t => t.sex === 'm').length === 1 && T.filter(t => t.sex === 'f').length === 1, `${name}: one gents, one ladies`); ok(T.reduce((a, t) => a + t.d.count.accessible, 0) === 1, `${name}: one accessible toilet per block`); }
  T.forEach(t => { const n = `${name} toilet ${t.sex}`, k = t.d.count; ok(k.wc >= 1 && k.basin >= 1 && (t.sex !== 'm' || k.urinal >= 1), `${n}: ${JSON.stringify(k)}`); ok(t.sex !== 'f' || k.urinal === 0, `${n}: no urinals`);
    ok(t.d.prims.every(p => { const b = bx(p); return b[0] > t.c.x - 0.08 && b[1] > t.c.y - 0.08 && b[2] < t.c.x + t.c.w + 0.08 && b[3] < t.c.y + t.c.h + 0.08; }), `${n}: everything inside the room`);
    const pans = t.d.prims.filter(p => p.k === 'c' && Math.abs(p.r - 0.18) < 1e-6 && p.layer === 'A-SANITARY').map(bx); ok(!pans.some((a, i) => pans.some((b, j) => j > i && cut(a, b))), `${n}: fittings clear of each other`);
    const turn = t.d.prims.filter(p => p.k === 'c' && Math.abs(p.r - 0.75) < 1e-6)[0]; if (k.accessible) { ok(turn && t.d.prims.filter(p => p.layer === 'A-CORE' && p.fill).every(p => !cut(bx(p), bx(turn))), `${n}: 1500 mm turning circle clear of walls`); t.doors.forEach(d => ok((d.clear || []).every(q => !cut(rb(q), bx(turn))), `${n}: main door swing clear of the accessible toilet`)); }
    t.d.gaps.forEach(g => { const len = Math.hypot(g[2] - g[0], g[3] - g[1]); ok(Math.abs(len - 0.9) < 1e-6, `${n}: 900 mm sliding door`); const m = [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2]; ok(plan.corridors.some(q => m[0] > q.x - 0.6 && m[0] < q.x + q.w + 0.6 && m[1] > q.y - 0.6 && m[1] < q.y + q.h + 0.6), `${n}: it opens onto a corridor`); }); });
  const f = C.dtFittings(plan); f.forEach(q => { const b = rb(q.box), z = plan.zones[q.zi], r = rb(z.rect); if (q.kind === 'av') av++; else if (q.kind === 'board') board++; else team++;
    ok(b[0] >= r[0] - 1e-6 && b[1] >= r[1] - 1e-6 && b[2] <= r[2] + 1e-6 && b[3] <= r[3] + 1e-6, `${name}: ${q.kind} stays in ${z.label}`); ok(!z.furn.some(i => cut(b, i.sh === 'c' ? [i.cx - i.r, i.cy - i.r, i.cx + i.r, i.cy + i.r] : rb(i))), `${name}: ${q.kind} clear of furniture in ${z.label}`);
    ok(!plan.arch.doors.some(d => !d.missing && (d.clear || []).some(k => cut(b, rb(k)))), `${name}: ${q.kind} clear of doors in ${z.label}`); ok(!plan.cols.map(ev('dtColBox')).some(k => cut(b, rb(k))), `${name}: ${q.kind} clear of columns`); });
  f.forEach((a, i) => f.forEach((b, j) => { if (j > i && a.zi === b.zi) ok(!cut(rb(a.box), rb(b.box)), `${name}: boards of one room apart`); }));
  const tg = C.dtTags(plan, Math.max(0.055, Math.max(plan.bb.w, plan.bb.h) / 550)).filter(p => p.k === 't' && p.zi != null).map(p => { const w = String(p.text).length * 0.6 * p.h, h = p.h, X = p.rot ? h : w, Y = p.rot ? w : h; return { zi: p.zi, b: [p.at[0] - X / 2, p.at[1] - Y / 2, p.at[0] + X / 2, p.at[1] + Y / 2] }; });
  const over = f.filter(q => tg.some(t => t.zi === q.zi && cut([t.b[0] - 0.16, t.b[1] - 0.16, t.b[2] + 0.16, t.b[3] + 0.16], rb(q.box)))).length; ok(over === 0, `${name}: ${over} of ${f.length} screens or boards under a room name`);
  const ty = plan.arch.walls.map(w => ev('dtWallType')(plan, w)); ok(ty.every(t => ev('DT_STD.wallTypes')[t]), `${name}: every wall has a type`);
  if (name === 'services') { const q = t => plan.cores.map((c, i) => [c, i]).filter(([c]) => c.type === t).map(([, i]) => C.dtCores(plan, i)); for (const t of ['ahu', 'server', 'fire', 'elec']) q(t).forEach(p => ok(p.filter(x => x.layer === 'A-CORE' && x.pen !== 'none').length > 8, `${t}: equipment drawn`)); ok(q('elec').some(p => p.some(x => x.text === 'UPS')), 'UPS and batteries in the larger electrical room'); }
  const need = C.dtToiletCount(plan); ok(!W.length || (need.need.f.wc > 0 && need.drawn.f.wc + need.drawn.shared.wc + need.drawn.m.wc > 0), `${name}: toilet count reported`);
  C.detailPlanSVG(plan, { hit: true }); ok(JSON.stringify(plan) === before, `${name}: drawing did not change the plan`);
}
ok(av > 20 && board > 20, `${av} screens and ${board} whiteboards drawn over all floors`); console.log(`screens ${av}, whiteboards ${board}, team walls ${team}`);
console.log(`${pass} passed, ${bad.length} failed`); bad.slice(0, 25).forEach(b => console.log('  x', b)); process.exit(bad.length ? 1 : 0);
