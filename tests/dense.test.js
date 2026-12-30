// Dense desk runs (planning/deskfield.js), without a browser.   node tests/dense.test.js
const vm = require('vm'), { load } = require('./harness'), { FIX, FIX_NEW } = require('./fixtures');
let pass = 0; const bad = [], ok = (c, m) => { if (c) pass++; else bad.push(m); };
const BASE = ['data.js', 'engine.js', 'arch.js', 'export.js', 'floors.js'], C = load(['planning/deskfield.js', ...BASE]), OLD = load(BASE), ev = s => vm.runInContext(s, C);
const hit = (a, b, t = 1e-3) => a.x < b.x + b.w - t && a.x + a.w > b.x + t && a.y < b.y + b.h - t && a.y + a.h > b.y + t;
const mods = r => r.units.map(u => { const d = u.desk, z = 0.75; return u.side === 'n' ? { ...d, y: d.y - z, h: d.h + z } : u.side === 's' ? { ...d, h: d.h + z } : u.side === 'w' ? { ...d, x: d.x - z, w: d.w + z } : { ...d, w: d.w + z }; });
/* second opinion on access: flood fill of a 1.2 m square on a 5 cm raster, corridor assumed only on the open sides */
function rasterServed(U, V, r, obst, open, clear) {
  const g = 0.05, P = Math.ceil(clear / g) + 2, nx = Math.round(U / g) + 2 * P, ny = Math.round(V / g) + 2 * P, solid = new Uint8Array(nx * ny), m = mods(r), S = new Int32Array((nx + 1) * (ny + 1));
  const put = b => { for (let j = Math.max(0, Math.ceil(b.y / g + P - 0.499)); j < Math.min(ny, Math.floor((b.y + b.h) / g + P + 0.499)); j++) for (let i = Math.max(0, Math.ceil(b.x / g + P - 0.499)); i < Math.min(nx, Math.floor((b.x + b.w) / g + P + 0.499)); i++) solid[j * nx + i] = 1; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const u = (i - P + 0.5) * g, v = (j - P + 0.5) * g, iu = u > 0 && u < U, iv = v > 0 && v < V, on = (l, q) => (l || []).some(([a, b]) => q > a && q < b); if (!(iu && iv) && !(iu && v < 0 && on(open.n, u)) && !(iu && v > V && on(open.s, u)) && !(iv && u < 0 && on(open.w, v)) && !(iv && u > U && on(open.e, v))) solid[j * nx + i] = 1; }
  m.forEach(put); obst.forEach(put);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) S[(j + 1) * (nx + 1) + i + 1] = solid[j * nx + i] + S[j * (nx + 1) + i + 1] + S[(j + 1) * (nx + 1) + i] - S[j * (nx + 1) + i];
  const k = Math.round((clear - 0.05) / g), fits = (i, j) => i >= 0 && j >= 0 && i + k <= nx && j + k <= ny && S[(j + k) * (nx + 1) + i + k] - S[j * (nx + 1) + i + k] - S[(j + k) * (nx + 1) + i] + S[j * (nx + 1) + i] === 0, seen = new Uint8Array(nx * ny), q = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (fits(i, j) && (i + k <= P || j + k <= P || i >= nx - P || j >= ny - P)) { seen[j * nx + i] = 1; q.push([i, j]); }
  while (q.length) { const [i, j] = q.pop(); for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (fits(a, b) && !seen[b * nx + a]) { seen[b * nx + a] = 1; q.push([a, b]); } }
  const near = b => { const t = 0.12; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (seen[j * nx + i] && hit(b, { x: (i - P) * g - t, y: (j - P) * g - t, w: k * g + 2 * t, h: k * g + 2 * t })) return true; return false; };
  return r.units.filter((u, i) => { const b = m[i]; return near(u.side === 'n' ? { ...b, h: 0.05 } : u.side === 's' ? { ...b, y: b.y + b.h - 0.05, h: 0.05 } : u.side === 'w' ? { ...b, w: 0.05 } : { ...b, x: b.x + b.w - 0.05, w: 0.05 }); }).length;
}
// 1. the solver alone: sizes, open sides, columns, desk modules
const full = (w, h) => ({ n: [[0, w]], s: [[0, w]] });
for (const [w, h] of [[6, 3], [12, 8], [20, 9.6], [9.6, 20], [24, 15]]) for (const [dw, dd] of [[1.2, 0.7], [1.2, 0.6], [1.4, 0.7]]) for (const side of ['both', 'north', 'west', 'part']) for (const col of [0, 1]) {
  const open = { both: full(w, h), north: { n: [[0, w]] }, west: { w: [[0, h]] }, part: { s: [[w / 2 - 0.8, w / 2 + 0.8]] } }[side], obst = col ? [{ x: w * 0.4, y: h * 0.45, w: 0.6, h: 0.6 }] : [];
  const r = C.solveDeskField({ x: 0, y: 0, w, h }, { deskW: dw, deskD: dd, obstacles: obst, open }), t = `${w}x${h} desk ${dw}x${dd} ${side}${col ? ' column' : ''}`, m = mods(r), all = { x: 0, y: 0, w, h };
  ok(r.count === r.units.length && r.furn.filter(f => f.t === 'desk').length === r.count, `${t}: count matches desks`);
  ok(!m.some((a, i) => m.some((b, j) => j > i && hit(a, b)) || obst.some(o => hit(a, o)) || a.x < -1e-6 || a.y < -1e-6 || a.x + a.w > all.w + 1e-6 || a.y + a.h > all.h + 1e-6), `${t}: desks and chair zones clear of each other, the column and the edge`);
  const n = rasterServed(w, h, r, obst, open, 1.2); ok(n === r.count, `${t}: raster check reaches ${n} of ${r.count}`);
}
ok(C.solveDeskField({ x: 0, y: 0, w: 12, h: 8 }, { open: {} }).count === 0, 'no corridor, no desks');
ok(C.solveDeskField({ x: 0, y: 0, w: 24, h: 15 }, { max: 10 }).count === 10, 'max respected');
ok(C.solveDeskField({ x: 0, y: 0, w: 24, h: 15 }).aisle === 1.2, 'aisle defaults to 1.2 m');
{ const a = C.solveDeskField({ x: 5, y: 7, w: 12, h: 8 }, { open: { n: [[5, 17]] } }), b = C.solveDeskField({ x: 0, y: 0, w: 12, h: 8 }, { open: { n: [[0, 12]] } }); ok(a.count === b.count && a.units.every((u, i) => Math.abs(u.desk.x - b.units[i].desk.x - 5) < 1e-6 && Math.abs(u.desk.y - b.units[i].desk.y - 7) < 1e-6), 'the position of the field does not matter'); }
// 2. cache: every parameter gives the same answer with a cold and a warm cache, in any order
{ const Q = [{}, { deskW: 1.4 }, { deskD: 0.6 }, { chair: 0.9 }, { aisle: 1.5 }, { maxRun: 4 }, { cross: 1.8 }, { margin: 0.6 }, { gap: 0.2 }, { colGap: 0.3, obstacles: [{ x: 6, y: 5, w: 0.6, h: 0.6 }] }, { obstacles: [{ x: 6, y: 5, w: 0.6, h: 0.6 }] }, { obstacles: [{ x: 3, y: 2, w: 0.6, h: 0.6 }] }, { open: { n: [[0, 18]] } }, { open: { w: [[0, 11]] } }, { max: 5 }];
  const one = q => JSON.stringify(C.solveDeskField({ x: 0, y: 0, w: 18, h: 11 }, q)), cold = Q.map(q => { ev('DF_CACHE.clear()'); return one(q); }); ev('DF_CACHE.clear()');
  const warm = Q.map(one), again = Q.slice().reverse().map(one).reverse(); ok(cold.every((v, i) => v === warm[i] && v === again[i]), 'cached answers equal fresh ones'); ok(new Set(cold).size >= 12, 'the parameters do change the answer'); }
// 3. whole floors
for (const [name, make] of Object.entries({ ...FIX, ...FIX_NEW })) {
  const strip = p => JSON.stringify([p.zones, p.cores, p.cols, p.corridors, p.warnings, p.P, p.desksPlaced, p.arch && p.arch.doors]);
  ok(strip(C.buildPlan(make())) === strip(OLD.buildPlan(make())), `${name}: option off, plan identical to the engine without the solver`);
  const s = make(); s.profile.denseDesks = true; s.profile.deskD = 0.7; const p = C.buildPlan(s), z1 = p.zones.filter(z => z.zid === 'Z-01'), desks = z => z.furn.filter(f => f.t === 'desk');
  ok(z1.every(z => z.placedN === desks(z).length) && p.desksPlaced === z1.reduce((n, z) => n + desks(z).length, 0), `${name}: reported desks equal drawn desks`);
  ok(z1.every(z => { const hz = z.hz ?? (z.rect.w >= z.rect.h); return C.deskLayout(hz ? z.rect.w : z.rect.h, hz ? z.rect.h : z.rect.w, p.P, z.placedN, null, C.deskSite(z.rect, hz, p.cols, p.corridors)) === z.placedN; }), `${name}: capacity agrees with every desk field`);
  ok(p.deskCheck && p.deskCheck.served === p.deskCheck.desks && p.deskCheck.desks === p.desksPlaced, `${name}: every desk has a clear route (${p.deskCheck && p.deskCheck.served}/${p.desksPlaced})`);
  ok(z1.every(z => { const g = {}; z.furn.forEach(f => (g[f.grp] = g[f.grp] || []).push(f.t)); return Object.values(g).every(l => ['desk', 'task', 'ped'].every(t => l.filter(x => x === t).length === 1)); }), `${name}: each workstation is one group with desk, chair and pedestal`);
  const o = make(); o.profile.deskD = 0.7; const q = C.buildPlan(o); ok(p.arch.diag.counts.errors <= q.arch.diag.counts.errors, `${name}: no new layout errors`);
  ok(p.zones.filter(z => z.enclosed).length >= q.zones.filter(z => z.enclosed).length, `${name}: no room lost`);
  // blocking an aisle by hand is reported, and clears again
  const z = z1.slice().sort((a, b) => b.placedN - a.placedN)[0], c0 = p.corridors; p.corridors = []; z.edited = true; C.recountPlan(p); ok(p.deskCheck.served === 0 && p.warnings.some(w => /clear route/.test(w)), `${name}: cut-off desks are reported`); p.corridors = c0; C.recountPlan(p); ok(!p.warnings.some(w => /clear route/.test(w)), `${name}: and the note goes away`);
}
console.log(`${pass} passed, ${bad.length} failed`); bad.slice(0, 40).forEach(b => console.log('  x', b)); process.exit(bad.length ? 1 : 0);
