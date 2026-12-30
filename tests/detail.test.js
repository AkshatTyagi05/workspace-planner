// Checks of the detailed drawing (detail/*.js) without a browser.   node tests/detail.test.js
const path = require('path'), vm = require('vm'), { load } = require('./harness'), { FIX, FIX_NEW, base, typicalCore } = require('./fixtures');
let pass = 0; const bad = [], ok = (c, m) => { if (c) pass++; else bad.push(m); };
const FILES = ['standards', 'geom', 'symbols', 'equipment', 'walls', 'curves', 'cores', 'fittings', 'annotate', 'dimensions', 'finishes', 'sheets', 'output', 'pdf', 'screen'].map(f => path.join('detail', f + '.js'));
const C = load(['data.js', 'engine.js', 'arch.js', ...FILES]); vm.runInContext('this.Detail = Detail', C);
const angled = () => { const s = base(); s.floor.method = 'coords'; s.floor.pts = [[0, 0], [38, 0], [50, 12], [50, 30], [8, 30], [0, 22]]; return s; };
const stairOnly = () => { const s = base(); s.floor.cores = typicalCore(19, 11); s.floor.columns = [{ tag: 'C1', mat: 'RCC', shape: 'circ', w: 0.6, d: 0.6, place: 'grid', sx: 8.4, sy: 8.4, qty: 0, pts: [] }]; return s; };
const hit = (a, b, t = 0.02) => a.x < b.x + b.w - t && a.x + a.w > b.x + t && a.y < b.y + b.h - t && a.y + a.h > b.y + t;
for (const [name, make] of Object.entries({ ...FIX, ...FIX_NEW, angled_outline: angled, round_columns: stairOnly })) {
  const plan = C.buildPlan(make()), before = JSON.stringify(plan);
  for (const sheet of Object.keys(C.Detail.sheets)) {
    try {
      const svg = C.Detail.svg(plan, sheet, {}), dxf = C.Detail.dxf(plan, sheet, {});
      ok(!/NaN|undefined|Infinity/.test(svg), `${name}/${sheet}: SVG has bad numbers`); ok(!/NaN|undefined|Infinity/.test(dxf) && dxf.endsWith('EOF'), `${name}/${sheet}: DXF bad`);
    } catch (e) { bad.push(`${name}/${sheet}: ${e.message}`); }
  }
  const ui = C.detailPlanSVG(plan, { detail: true, hit: true }), n = re => (ui.match(re) || []).length;
  ok(!/NaN|undefined|Infinity/.test(ui), `${name}: layout tab drawing has bad numbers`);
  // every object the editor selects has exactly one hook
  ok(n(/<rect [^>]*class="zone"/g) === plan.zones.length, `${name}: one zone rectangle per zone`);
  ok(n(/<g class="furn" data-z/g) === plan.zones.reduce((s, z) => s + (z.furn || []).length, 0), `${name}: one group per furniture item`);
  ok(n(/<g class="bel" data-ex/g) === plan.cores.length && n(/<g class="bel" data-col/g) === plan.cols.length, `${name}: one group per core and column`);
  const doors = plan.arch.doors.filter(d => !d.missing);
  ok(n(/class="door-hit"/g) === doors.length && n(/class="arch-door"/g) === doors.length, `${name}: one hit line per door`);
  ok(n(/class="arch-door" data-z/g) === doors.filter(d => d.zu != null && plan.zones.some(z => z.uid === d.zu)).length, `${name}: room doors move with their room`);
  // door swings stay clear of what is drawn inside the toilets
  C.__p = plan; const clash = vm.runInContext(`(() => { let n = 0; __p.cores.filter(c => c.type === 'wash').forEach(c => { const doors = dtCoreDoors(__p, c); const pr = DT_CORE.wash(c, doors).prims.filter(p => p.layer === 'A-SANITARY');
    doors.forEach(d => { const r = d.leaves === 2 ? d.w / 2 : d.w, xs = [d.x1, d.x2, d.x1 + d.nx * r, d.x2 + d.nx * r], ys = [d.y1, d.y2, d.y1 + d.ny * r, d.y2 + d.ny * r], x0 = Math.min(...xs) + 0.02, x1 = Math.max(...xs) - 0.02, y0 = Math.min(...ys) + 0.02, y1 = Math.max(...ys) - 0.02;
      pr.forEach(p => { const b = p.k === 'c' ? [p.c[0] - p.r, p.c[1] - p.r, p.c[0] + p.r, p.c[1] + p.r] : [Math.min(...p.pts.map(q => q[0])), Math.min(...p.pts.map(q => q[1])), Math.max(...p.pts.map(q => q[0])), Math.max(...p.pts.map(q => q[1]))]; if (b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0) n++; }); }); }); return n; })()`, C);
  ok(clash === 0, `${name}: ${clash} toilet fittings in a door swing`);
  // tags stay inside their area, off columns and off each other
  const tags = vm.runInContext(`(() => { const k = Math.max(0.055, Math.max(__p.bb.w, __p.bb.h) / 550), g = new Map(); dtTags(__p, k).filter(p => p.k === 't' && p.zi != null).forEach(p => { const w = String(p.text).length * 0.8 * p.h, h = p.h, W = p.rot ? h : w, H = p.rot ? w : h, b = { x: p.at[0] - W / 2, y: p.at[1] - H / 2, w: W, h: H }; (g.get(p.zi) || g.set(p.zi, []).get(p.zi)).push(b); }); return [...g]; })()`, C);
  ok(tags.every(([zi, bs]) => { const r = plan.zones[zi].rect; return bs.every(b => b.x > r.x - 0.05 && b.y > r.y - 0.05 && b.x + b.w < r.x + r.w + 0.05 && b.y + b.h < r.y + r.h + 0.05); }), `${name}: a tag leaves its area`);
  const flat = tags.flatMap(([zi, bs]) => bs.map(b => [zi, b])), cross = flat.filter(([zi, b], i) => flat.some(([zj, c], j) => j > i && zi !== zj && hit(b, c))).length; ok(cross === 0, `${name}: ${cross} tags overlap`);
  C.__c = plan.cols; const cols = vm.runInContext('__c.map(dtColBox)', C), on = flat.filter(([, b]) => cols.some(c => hit(b, c))).length; ok(on <= Math.ceil(tags.length * 0.05), `${name}: ${on} of ${tags.length} tags sit on a column`);
  ok(JSON.stringify(plan) === before, `${name}: detail layer changed the plan`);
}
console.log(`${pass} passed, ${bad.length} failed`); bad.forEach(b => console.log('  x', b)); process.exit(bad.length ? 1 : 0);
