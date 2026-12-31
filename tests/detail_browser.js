/* Editing the detailed Layout-tab drawing with real mouse, touch and keyboard input. Needs the same as browser_smoke.js.
   node tests/detail_browser.js [fixture]   (default_office, coords_rotated, angled, big_floor, tiny_plate; all when omitted, three browsers at a time; DENSE=1 runs them with dense desk runs switched on, ROOMS=1 with room templates) */
const puppeteer = require('puppeteer-core'), path = require('path'), { FIX, FIX_NEW, base } = require('./fixtures');
const angled = () => { const s = base(); s.floor.method = 'coords'; s.floor.pts = [[0, 0], [38, 0], [50, 12], [50, 30], [8, 30], [0, 22]]; return s; };
const ALL = { default_office: FIX.default_office, coords_rotated: FIX.coords_rotated, big_floor: FIX.big_floor, angled, tiny_plate: FIX_NEW.tiny_plate };
const DENSE = !!process.env.DENSE, make = n => { const s = ALL[n](); if (DENSE) { s.profile.denseDesks = true; s.profile.deskD = 0.7; } if (process.env.ROOMS) s.profile.roomTemplates = true; return s; };
const names = process.argv[2] ? [process.argv[2]] : Object.keys(ALL), wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const bad = [];
async function run(name) {
  const ok = (c, m, x) => { if (c) pass++; else bad.push(`${name}: ${m}${x !== undefined ? ' — ' + JSON.stringify(x) : ''}`); };
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  try {
    const p = await browser.newPage(), errs = []; await p.setViewport({ width: 1600, height: 1000 });
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (/error|warning/.test(m.type()) && !/net::|Failed to load|ERR_/.test(m.text())) errs.push(m.text()); });
    await p.goto('file://' + path.join(__dirname, '..', 'index.html'), { waitUntil: 'load' });
    await p.evaluate(async st => { const f = new File([JSON.stringify({ app: 'workspace-planner', v: 2, state: JSON.parse(st) })], 'a.json'), dt = new DataTransfer(); dt.items.add(f); const i = document.querySelector('#fileLoad'); i.files = dt.files; i.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 500)); (go(5), generateLayouts()); document.querySelector('#planSvg').scrollIntoView({ block: 'center' }); }, JSON.stringify({ layoutRot: 0, ...make(name) }));
    const scr = q => p.evaluate(q => { const s = document.querySelector('#planSvg'), t = s.createSVGPoint(); t.x = q[0]; t.y = q[1]; const r = t.matrixTransform(s.getScreenCTM()); return [r.x, r.y]; }, q);
    const drag = async (a, b, mid) => { const [A, B] = [await scr(a), await scr(b)]; await p.mouse.move(A[0], A[1]); await p.mouse.down(); for (let i = 1; i <= 4; i++) await p.mouse.move(A[0] + (B[0] - A[0]) * i / 4, A[1] + (B[1] - A[1]) * i / 4); const r = mid ? await p.evaluate(mid) : null; await p.mouse.up(); return r; };
    const click = async q => { const s = await scr(q); await p.mouse.click(s[0], s[1]); };
    const snap = () => p.evaluate(() => JSON.stringify([PLAN.zones.map(z => [z.label, z.rect, z.furn]), PLAN.cores, PLAN.cols])), esc = () => p.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    ok(await p.evaluate(() => !!document.querySelector('#planSvg g.furn path') && document.querySelectorAll('#optGrid .opt').length >= 0), 'the detailed drawing is shown');
    // furniture: every item answers a click at its centre, unless another item, column or door is on top (as in the plain drawing)
    const furn = await p.evaluate(() => { let n = 0, hit = 0; const s = document.querySelector('#planSvg'), m = s.getScreenCTM(); PLAN.zones.forEach((z, zi) => (z.furn || []).forEach((f, fi) => { const x = f.sh === 'c' ? f.cx : f.x + f.w / 2, y = f.sh === 'c' ? f.cy : f.y + f.h / 2, e = document.elementFromPoint(m.a * x + m.e, m.d * y + m.f), g = e && e.closest('.furn, .bel, .door-hit, .zone'); n++; if (g && !g.classList.contains('zone')) hit++; })); return [n, hit]; });
    ok(furn[1] === furn[0], 'every furniture item can be picked', furn);
    const s0 = await snap();
    const f = await p.evaluate(() => { for (let zi = 0; zi < PLAN.zones.length; zi++) { const z = PLAN.zones[zi], fi = (z.furn || []).findIndex(f => f.t === 'desk' || f.t === 'mtable'); if (fi >= 0) { const f = z.furn[fi], s = document.querySelector('#planSvg'), m = s.getScreenCTM(), c = f.sh === 'c' ? [f.cx, f.cy] : [f.x + f.w * 0.3, f.y + f.h * 0.3], e = document.elementFromPoint(m.a * c[0] + m.e, m.d * c[1] + m.f), g = e && e.closest('.furn'); if (g && +g.dataset.z === zi && +g.dataset.f === fi) return { zi, fi, c, x: f.sh === 'c' ? f.cx : f.x }; } } return null; });
    await p.evaluate(() => gridSet({ snap: false }));       // exact distances first, the grid further down
    await drag(f.c, [f.c[0] + 0.5, f.c[1]]);
    const moved = await p.evaluate(f => { const q = PLAN.zones[f.zi].furn[f.fi]; return (q.sh === 'c' ? q.cx : q.x) - f.x; }, f); ok(Math.abs(moved - 0.5) < 0.06, 'dragging a desk moves it', moved);
    await p.evaluate(() => edUndo()); ok(await snap() === s0, 'undo puts the desk back');
    await esc(); await click(f.c); ok(await p.evaluate(() => ED.sel && ED.sel.f && ED.sel.f.length > 0), 'clicking furniture selects it'); await click(f.c);
    ok(await p.evaluate(() => ED.sel.f.length === 1), 'clicking again narrows to one item');
    await p.evaluate(() => document.querySelector('#edRot').click()); ok(await snap() !== s0, 'furniture rotates'); await p.evaluate(() => edUndo()); ok(await snap() === s0, 'undo of rotate');
    const cnt = () => p.evaluate(() => PLAN.zones.reduce((n, z) => n + (z.furn || []).length, 0)), n0 = await cnt();
    await p.evaluate(() => document.querySelector('#edDup').click()); ok(await cnt() === n0 + 1, 'furniture duplicates'); await p.evaluate(() => document.querySelector('#edDel').click()); ok(await cnt() === n0, 'and can be removed'); await p.evaluate(() => { edUndo(); edUndo(); }); ok(await snap() === s0, 'both undone'); await esc();
    // room: free spot inside an enclosed room, dragged; its door and outline follow during the drag
    const room = await p.evaluate(() => { const s = document.querySelector('#planSvg'), m = s.getScreenCTM(); const fit = zi => document.querySelector(`#planSvg .dt-fit[data-z="${zi}"]`) ? 0 : 1; for (const zi of PLAN.zones.map((z, i) => i).sort((a, b) => fit(a) - fit(b) || a - b)) { const z = PLAN.zones[zi], r = z.rect; if (!z.enclosed) continue; for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const c = [r.x + r.w * i / 12, r.y + r.h * j / 12], e = document.elementFromPoint(m.a * c[0] + m.e, m.d * c[1] + m.f); if (e && e.classList.contains('zone') && +e.dataset.z === zi) return { zi, c, r }; } } return null; });
    const mid = await drag(room.c, [room.c[0] + 0.6, room.c[1]], () => { const zi = ED.drag.zi, t = e => e && e.getAttribute('transform'), g = document.querySelector(`#planSvg .dt-ghost[data-z="${zi}"]`); const fits = [...document.querySelectorAll(`#planSvg .dt-fit[data-z="${zi}"]`)]; return { fits: fits.length, fitMoved: fits.every(e => t(e) === t(g)), door: t(document.querySelector(`#planSvg .arch-door[data-z="${zi}"]`)), ghost: t(g), seen: getComputedStyle(g).visibility, idle: getComputedStyle([...document.querySelectorAll('.dt-ghost')].find(e => e !== g) || g).visibility, tag: t(document.querySelector(`#planSvg [data-lbl][data-z="${zi}"]`)) }; });
    ok(mid.fitMoved, 'screens and boards follow the room during a drag', mid); ok(await p.evaluate(() => [...document.querySelectorAll('.dt-fit')].every(e => getComputedStyle(e).pointerEvents === 'none')), 'screens and boards do not take clicks'); if (mid.fits) console.log(`${name}: ${mid.fits} wall fittings dragged with their room`);
    ok(mid.door && mid.ghost && mid.tag && mid.seen === 'visible', 'door, walls and name follow the room during a drag', mid);
    ok(Math.abs(await p.evaluate(r => PLAN.zones[r.zi].rect.x, room) - room.r.x - 0.6) < 0.06, 'dragging a room moves it'); ok(await p.evaluate(r => { const u = PLAN.zones[r.zi], d = PLAN.arch.doors.find(d => d.zu === u.uid); return !d || d.missing || arDoorValid(d, u, arCtx(PLAN)); }, room), 'its door stays on its wall');
    await p.evaluate(() => edUndo()); ok(await snap() === s0, 'undo of a room move'); await esc();
    await click(room.c); const h = await p.evaluate(() => { const r = document.querySelector('#selLayer [data-h="e"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }), k = (await scr([1, 0]))[0] - (await scr([0, 0]))[0];
    await p.mouse.move(h[0], h[1]); await p.mouse.down(); await p.mouse.move(h[0] - k * 0.25, h[1]); await p.mouse.move(h[0] - k * 0.5, h[1]); await p.mouse.up();
    const rw = await p.evaluate(r => PLAN.zones[r.zi].rect.w, room); ok(Math.abs(rw - room.r.w + 0.5) < 0.06, 'a resize handle changes the room', [room.r.w, rw]); await p.evaluate(() => edUndo()); ok(await snap() === s0, 'undo of resize');
    // the same drags with Snap on end on the grid, and a group keeps its spacing
    await p.evaluate(() => { ED.sel = null; gridSet({ snap: true }); });
    const off = (id, far) => p.evaluate((id, far) => { const b = id.fi != null ? selBox() : PLAN.zones[id.zi].rect, d = v => Math.abs(v / S.grid - Math.round(v / S.grid)) * S.grid; return far ? d(b.x + b.w - PLAN.bb.x) : Math.max(d(b.x - PLAN.bb.x), d(b.y - PLAN.bb.y)); }, id, far);
    const gaps = () => p.evaluate(() => { const l = selItems().map(itemBox); return JSON.stringify(l.map(q => [(q.x - l[0].x).toFixed(3), (q.y - l[0].y).toFixed(3)])); });
    await esc(); await click(f.c); const g0 = await gaps(); await esc(); await drag(f.c, [f.c[0] + 0.7, f.c[1] + 0.4]); const e1 = await off(f); ok(e1 < 0.002 && await gaps() === g0 && await snap() !== s0, 'a dragged group snaps as one box', e1); await p.evaluate(() => edUndo()); await esc();
    await drag(room.c, [room.c[0] + 0.7, room.c[1] + 0.4]); const e2 = await off(room); ok(e2 < 0.002 && await snap() !== s0, 'a dragged room snaps to the grid', e2); await p.evaluate(() => edUndo()); await esc(); await click(room.c);
    await p.mouse.move(h[0], h[1]); await p.mouse.down(); await p.mouse.move(h[0] - k * 0.3, h[1]); await p.mouse.move(h[0] - k * 0.6, h[1]); await p.mouse.up(); const e3 = await off(room, true); ok(e3 < 0.002 && await snap() !== s0, 'a resized edge snaps to the grid', e3); await p.evaluate(() => edUndo()); ok(await snap() === s0, 'undo of the snapped edits'); await p.evaluate(() => gridSet({ snap: false }));
    await p.evaluate(r => { ED.sel = { z: r.zi, f: null }; edDuplicate(); }, room); ok(await p.evaluate(() => /copy/.test(PLAN.zones[PLAN.zones.length - 1].label) && document.querySelectorAll('#planSvg .zone').length === PLAN.zones.length), 'a room duplicates and is drawn'); await p.evaluate(() => edUndo());
    // add an area
    await p.evaluate(() => { document.querySelector('#addType').value = 'Z-08'; document.querySelector('#edAdd').click(); }); const nz = await p.evaluate(() => PLAN.zones.length), bb = await p.evaluate(() => PLAN.bb);
    await drag([bb.x + bb.w * 0.4, bb.y + bb.h * 0.7], [bb.x + bb.w * 0.4 + 3.6, bb.y + bb.h * 0.7 + 3]); ok(await p.evaluate(n => PLAN.zones.length === n + 1 && !!document.querySelector(`#planSvg .furn[data-z="${n}"]`), nz), 'a drawn area is added with furniture'); await p.evaluate(() => edUndo()); ok(await snap() === s0, 'undo of add area'); await esc();
    // building elements and doors
    const has = await p.evaluate(() => [PLAN.cols.length, PLAN.cores.length]);
    for (const [kind, i] of [['col', 0], ['ex', 1]]) if (has[i]) {
      const q = await p.evaluate(kind => { const s = document.querySelector('#planSvg'), m = s.getScreenCTM(), L = kind === 'col' ? PLAN.cols.map(colRect) : PLAN.cores; for (let i = 0; i < L.length; i++) { const c = [L[i].x + L[i].w / 2, L[i].y + L[i].h / 2], e = document.elementFromPoint(m.a * c[0] + m.e, m.d * c[1] + m.f), g = e && e.closest('.bel'); if (g && +g.dataset[kind] === i) return { i, c }; } return null; }, kind);
      await click(q.c); ok(await p.evaluate((kind, i) => !!ED.bsel && ED.bsel.kind === kind && ED.bsel.i === i, kind, q.i), `clicking selects a ${kind === 'col' ? 'column' : 'core'}`); await p.evaluate(() => edDelete()); ok(await snap() !== s0, 'it can be removed'); await p.evaluate(() => edUndo()); ok(await snap() === s0, 'and restored'); await esc();
    }
    const d = await p.evaluate(() => { const d = PLAN.arch.doors.find(d => d.kind === 'interior' && !d.missing); return { id: doorId(d), c: [(d.x1 + d.x2) / 2, (d.y1 + d.y2) / 2], s: d.swingDirection }; }); await click(d.c);
    ok(await p.evaluate(id => ED.dsel === id && !!document.querySelector('#dpFlip'), d.id), 'clicking a door opens its controls'); await p.evaluate(() => document.querySelector('#dpHinge').click()); await p.evaluate(() => edUndo()); await esc();
    // drawing properties: set, shown, undone
    const props = await p.evaluate(() => {
      const base = JSON.stringify([PLAN.zones, PLAN.cores, PLAN.arch.doors]), out = {}, now = () => JSON.stringify([PLAN.zones, PLAN.cores, PLAN.arch.doors]);
      const go = (key, label, v, read) => { renderPlan(); const s = [...document.querySelectorAll('#zoneInfo [data-drawing]')].find(e => e.closest('label').textContent.startsWith(label)); if (!s) { out[key] = 'no field'; return; } const pic = document.querySelector('#planSvg').innerHTML; s.value = v; s.dispatchEvent(new Event('change')); const set = String(read()) === v, drawn = document.querySelector('#planSvg').innerHTML !== pic; edUndo(); out[key] = set && drawn && now() === base ? 'ok' : { set, drawn, undone: now() === base }; };
      const clear = () => { ED.sel = ED.bsel = ED.dsel = null; };
      const d = PLAN.arch.doors.find(d => !d.missing && d.kind === 'interior' && d.zu); if (d) { clear(); ED.dsel = doorId(d); go('door', 'Fire rating', '120', () => PLAN.arch.doors.find(x => x.id === d.id).fireRating); }
      const x = PLAN.arch.doors.find(d => !d.missing && d.kind === 'exit'); if (x) { clear(); ED.dsel = doorId(x); go('stair door', 'Fire rating', '0', () => PLAN.arch.doors.find(d => d.id === x.id).fireRating); }
      const z = PLAN.zones.findIndex(z => z.enclosed); if (z >= 0) { clear(); ED.sel = { z, f: null }; go('room', 'Partition type', 'double', () => PLAN.zones[z].wallType); }
      const c = PLAN.cores.findIndex(c => c.type === 'shaft'); if (c >= 0) { clear(); ED.bsel = { kind: 'ex', i: c }; go('shaft', 'Shaft service', 'telecom', () => PLAN.cores[c].service); }
      clear(); renderPlan(); return out;
    });
    Object.entries(props).forEach(([k, v]) => ok(v === 'ok', 'drawing property: ' + k, v));
    // touch: tap selects, drag moves
    const T = await scr(f.c); await p.evaluate(([x, y], k) => { const s = document.elementFromPoint(x, y), o = (t, x, y) => s.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, composed: true, pointerType: 'touch', pointerId: 7, isPrimary: true, width: 24, height: 24, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x, clientY: y })); o('pointerdown', x, y); o('pointermove', x + k * 0.3, y); o('pointermove', x + k * 0.5, y); o('pointerup', x + k * 0.5, y); }, T, k);
    ok(Math.abs(await p.evaluate(f => { const q = PLAN.zones[f.zi].furn[f.fi]; return (q.sh === 'c' ? q.cx : q.x) - f.x; }, f) - 0.5) < 0.06, 'a touch drag moves furniture'); await p.evaluate(() => edUndo()); await esc();
    // view controls
    const tg = await p.evaluate(() => { const n = s => document.querySelectorAll('#planSvg ' + s).length, q = s => document.querySelector(s), o = {}; q('#tglFurn').click(); o.furn = n('.furn'); q('#tglFurn').click(); o.back = n('.furn') > 0; q('#tglLabels').click(); o.lbl = n('[data-lbl]'); q('#tglLabels').click(); o.lback = n('[data-lbl]') > 0; q('#edMode').click(); o.locked = !ED.on; q('#edMode').click(); o.open = ED.on; return o; });
    ok(tg.furn === 0 && tg.back && tg.lbl === 0 && tg.lback && tg.locked && tg.open, 'furniture, label and lock switches', tg);
    const zm = await p.evaluate(() => { const s = document.querySelector('#planSvg'), r = s.getBoundingClientRect(), v0 = view.plan.slice(), ev = (t, o) => s.dispatchEvent(new (t === 'wheel' ? WheelEvent : PointerEvent)(t, { bubbles: true, cancelable: true, clientX: r.x + 8, clientY: r.y + 8, button: 0, ...o })); ev('wheel', { deltaY: -100 }); const z = view.plan[2] < v0[2], v1 = view.plan.slice(); ev('pointerdown', { pointerId: 9 }); ev('pointermove', { pointerId: 9, clientX: r.x + 60 }); ev('pointerup', { pointerId: 9, clientX: r.x + 60 }); const pan = view.plan[0] !== v1[0]; view.plan = null; renderPlan(); return [z, pan]; }); ok(zm[0] && zm[1], 'zoom and pan', zm);
    const rot = await p.evaluate(() => { rotateLayout(1); const a = PLAN.rot, n = document.querySelectorAll('#planSvg .furn').length; rotateLayout(-1); return [a, n]; }); ok(rot[1] === n0, 'the layout rotates and is redrawn', rot);
    const re = await p.evaluate(() => { PLAN.edited = false; document.querySelector('#regen').click(); return document.querySelectorAll('#planSvg .furn').length; }); ok(re > 0, 'regenerate redraws');
    const pure = await p.evaluate(() => { const a = JSON.stringify(PLAN); planSVGString(PLAN, showF); return a === JSON.stringify(PLAN); }); ok(pure, 'drawing leaves the plan untouched');
    const plain = await p.evaluate(() => !/dt-ghost/.test(planSVGString(PLAN, {}))); ok(plain, 'thumbnails and exports keep the plain drawing');
    const ms = await p.evaluate(() => { const t = []; for (let i = 0; i < 5; i++) { const a = performance.now(); renderPlan(); t.push(performance.now() - a); } return Math.round(t.sort((a, b) => a - b)[2]); });
    if (name === 'default_office') {                       // floor bar: ground and terrace use the detailed drawing too
      await p.reload({ waitUntil: 'load' });
      const dn = await p.evaluate(async () => { const q = s => document.querySelector(s), w = () => new Promise(r => setTimeout(r, 300)), cnt = () => PLAN.zones.flatMap(z => z.furn || []).filter(f => f.t === 'desk').length, o = {}; go(2); o.size = q('#deskSize').value; o.off = !q('#denseDesks').checked && !('denseDesks' in S.profile); (go(5), generateLayouts()); await w(); o.a = [cnt(), PLAN.desksPlaced, !!PLAN.deskCheck]; go(2); q('#denseDesks').click(); (go(5), generateLayouts()); await w(); o.b = [cnt(), PLAN.desksPlaced, PLAN.deskCheck && PLAN.deskCheck.served]; const d = PLAN.zones.flatMap(z => z.furn || []).find(f => f.t === 'desk'); o.desk = [Math.min(d.w, d.h), Math.max(d.w, d.h)]; go(2); q('#denseDesks').click(); (go(5), generateLayouts()); await w(); o.c = [cnt(), PLAN.desksPlaced, !!PLAN.deskCheck]; return o; });
      ok(dn.size === '1.2x0.7' && dn.off, 'new projects start with 1200 x 700 desks and dense runs off', dn); ok(dn.b[0] === dn.b[1] && dn.b[2] === dn.b[0] && Math.abs(dn.desk[0] - 0.7) < 1e-6, 'the checkbox turns dense runs on', dn); ok(JSON.stringify(dn.a) === JSON.stringify(dn.c) && !dn.c[2], 'and off again', dn);
      await p.evaluate(() => (go(5), generateLayouts()));
      const fl = await p.evaluate(async () => { const o = [], w = () => new Promise(r => setTimeout(r, 250)); for (const f of ['ground', 'floor_1', 'terrace', 'floor_1']) { document.querySelector(`[data-floor="${f}"]`).click(); await w(); o.push([PLAN.floorKind || 'office', !!document.querySelector('#planSvg .dt-ghost'), document.querySelectorAll('#planSvg .zone').length > 0]); } return o; });
      ok(fl.every(([k, det, z]) => z && det) && fl.map(q => q[0]).join() === 'ground,office,terrace,office', 'switching floors', fl);
    }
    ok(!errs.length, 'no page errors or warnings', errs.slice(0, 3)); console.log(`${name}: done, one redraw ${ms} ms`);
  } finally { await browser.close(); }
}
(async () => {
  const q = names.slice(), next = async () => { for (let n; (n = q.shift());) await run(n).catch(e => bad.push(`${n}: ${e.stack.split('\n').slice(0, 3).join(' ')}`)); };
  await Promise.all([next(), next(), next()]); await wait(0);
  console.log(`${bad.length ? '✗' : '✓'} ${pass} editing checks passed, ${bad.length} failed`); bad.forEach(b => console.log('  ✗ ' + b)); process.exit(bad.length ? 1 : 0);
})();
