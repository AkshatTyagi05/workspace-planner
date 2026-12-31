/* Headless-Chrome smoke test of the real page. Needs: npm i puppeteer-core, and Chrome (CHROME=/path/to/chrome). */
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs');
const { FIX } = require('./fixtures');
let pass = 0; const failed = [], ok = (c, msg, extra) => { if (c) pass++; else { failed.push(msg); console.log(`  ✗ ${msg}${extra !== undefined ? ' — ' + JSON.stringify(extra) : ''}`); } };
const quiet = !process.argv.includes('--full');   // --full prints every value the page returned
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 1000 });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::|Failed to load resource|ERR_/.test(m.text())) errs.push('console: ' + m.text()); });
  page.on('requestfailed', () => {});
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'), { waitUntil: 'load', timeout: 60000 });
  const r = await page.evaluate(async (legacyState) => {
    const out = {};
    (go(5), generateLayouts());
    out.doors = document.querySelectorAll('#planSvg .arch-door').length;
    out.errorsBadge = PLAN.arch.diag.counts;
    out.notes = document.querySelector('#planWarn').innerText.split('\n').filter(Boolean).slice(0, 6);
    out.stats = document.querySelector('#planStats').innerText;
    // edit: move an enclosed room 1 m; its door must follow
    const zi = PLAN.zones.findIndex(z => z.enclosed); const uid = PLAN.zones[zi].uid;
    pushUndo(); ED.sel = { z: zi, f: null }; moveSel(0, -0.0); moveSel(1, 0); renderPlan();
    const z = PLAN.zones[zi], d = PLAN.arch.doors.find(x => x.zu === uid);
    out.doorFollowed = !!d && arDoorValid(d, z, arCtx(PLAN));
    edUndo(); out.undoOK = PLAN.zones[zi].uid === uid;
    rotateLayout(1); out.rotated = PLAN.rot === 90 && !!PLAN.arch && PLAN.arch.doors.length > 0; rotateLayout(-1);
    // exports
    out.dxfCad = exportDXF(PLAN, S, { layers: 'cad' }).length; out.svg = exportSVGLayered(PLAN, S, fitVB(PLAN.bb, 2)).length;
    // assistant gate: push a room into a corridor → rejected; widen a corridor via apply_patch → accepted
    const tool = n => AI_TOOLS.find(t => t.name === n);
    const left = (q, c) => q.enclosed && Math.abs(q.rect.x + q.rect.w - c.x) < 0.02 && Math.min(q.rect.y + q.rect.h, c.y + c.h) - Math.max(q.rect.y, c.y) > 1, k = PLAN.corridors.findIndex(c => c.w < c.h && PLAN.zones.some(q => left(q, c))), cr = PLAN.corridors[k];   // a vertical corridor with a room on its left
    const zj = PLAN.zones.findIndex(q => q.enclosed && Math.abs(q.rect.x + q.rect.w - cr.x) < 0.02 && Math.min(q.rect.y + q.rect.h, cr.y + cr.h) - Math.max(q.rect.y, cr.y) > 1);
    try { tool('edit_area').execute({ id: zj, dx: 0.8 }); out.gate = 'accepted?!'; } catch (e) { out.gate = e.message.slice(0, 120); }
    out.gateRestored = PLAN.zones[zj] && Math.abs(PLAN.zones[zj].rect.x + PLAN.zones[zj].rect.w - cr.x) < 0.02;
    try { const res = tool('apply_patch').execute({ ops: [{ op: 'widen_corridor', corridor: k, width: 2.0 }] }); out.patch = res; } catch (e) { out.patch = 'ERR ' + e.message; }
    out.state = JSON.stringify(aiState()).length;
    out.variants = tool('compare_layout_variants').execute().map(v => `${v.variant}:${v.desks}/${v.errors}`);
    // load a legacy, hand-edited project file through the real file input
    // what the original app saved: state after program() filled S.zones, an edited plan without any architectural data
    const S0 = JSON.parse(legacyState); S0.arch = { enabled: false }; const legacyPlan = buildPlan(S0); delete S0.arch; delete legacyPlan.arch;
    legacyPlan.edited = true; legacyPlan.zones.forEach(z => delete z.uid); legacyPlan.sig = JSON.stringify([{ ...S0.floor, trace: { ...S0.floor.trace, img: null } }, S0.profile, S0.zones]);
    const furnBefore = JSON.stringify(legacyPlan.zones.map(z => z.furn));
    const file = new File([JSON.stringify({ app: 'workspace-planner', v: 2, state: S0, plan: legacyPlan })], 'legacy.json');
    const dt = new DataTransfer(); dt.items.add(file); const inp = document.querySelector('#fileLoad'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 800));
    out.legacyLoaded = { step: S.step, sameSig: PLAN.sig === planSig(), keptEdits: PLAN.edited === true, furnitureUntouched: JSON.stringify(PLAN.zones.map(z => z.furn)) === furnBefore, arch: !!PLAN.arch, legacyIssuesReported: PLAN.arch && PLAN.arch.diag.counts.errors, hasArchKey: 'arch' in S };
    return out;
  }, JSON.stringify(FIX.default_office()));
  if (!quiet) console.log(JSON.stringify(r, null, 1));
  ok(r.doors > 20 && r.errorsBadge.errors === 0, 'Step 5 draws doors and has no hard errors', r.errorsBadge);
  ok(r.doorFollowed && r.undoOK && r.rotated, 'moving a room keeps its door; undo and rotation work');
  ok(r.dxfCad > 1e5 && r.svg > 5e4, 'CAD DXF and SVG exports build in the page');
  ok(/^Rejected/.test(r.gate) && r.gateRestored, 'assistant edit that breaks a rule is rejected and undone', r.gate);
  ok(r.patch.applied && r.patch.errors_now === 0, 'assistant can widen a corridor', r.patch);
  ok(r.variants.length === 10 && r.variants.every(v => /\/0$/.test(v)), 'assistant compares 10 options, none with hard errors', r.variants);
  ok(r.legacyLoaded.step === 5 && r.legacyLoaded.sameSig && r.legacyLoaded.keptEdits && r.legacyLoaded.furnitureUntouched && r.legacyLoaded.arch, 'a project file saved by the original app loads with its manual edits', r.legacyLoaded);
  // ---- Layout options gallery ----
  await page.evaluate(() => { delete S.arch; delete S.floor.balconies; invalidate(); (go(5), generateLayouts()); });
  await page.waitForFunction(() => document.querySelectorAll('#optGrid .opt svg').length === 10, { timeout: 60000 });
  const g = await page.evaluate(async () => {
    const o = { tiles: [...document.querySelectorAll('#optGrid .opt')].map(b => b.innerText.split('\n').slice(0, 3).join(' | ')), inUse: document.querySelector('#optGrid .opt.on b').innerText };
    document.querySelector('[data-opt="daylight"]').click(); await new Promise(r => setTimeout(r, 200));
    o.afterClick = { variant: S.arch.variant, planVariant: PLAN.arch.cfg.variant, sigOK: PLAN.sig === planSig(), inUse: document.querySelector('#optGrid .opt.on b').innerText };
    PLAN.edited = true; document.querySelector('[data-opt="racetrack"]').click(); await new Promise(r => setTimeout(r, 100));
    o.armed = { stillDaylight: S.arch.variant === 'daylight', prompt: /discard/.test(document.querySelector('[data-opt="racetrack"]').innerText) };
    document.querySelector('[data-opt="racetrack"]').click(); await new Promise(r => setTimeout(r, 200));
    o.secondClick = S.arch.variant;
    const sel = document.querySelector('#optCode'); sel.value = 'nbc-business'; sel.dispatchEvent(new Event('change'));
    o.preset = { code: PLAN.arch.cfg.code, minCorr: Math.min(...PLAN.corridors.map(k => Math.min(k.w, k.h))) };
    sel.value = 'lenient'; sel.dispatchEvent(new Event('change'));
    o.uiIntact = ['expPdf', 'expDxf', 'expCsv', 'expSvg', 'planWarn', 'zoneInfo', 'boqBox', 'regen', 'layRotL'].every(id => document.getElementById(id));
    return o;
  });
  if (!quiet) console.log(JSON.stringify(g, null, 1));
  ok(g.tiles.length === 10 && new Set(g.tiles.map(t => t.split(' | ')[0])).size === 10 && g.tiles.every(t => /Entrance:/.test(t)), '10 option tiles, each naming its entrance', g.tiles);
  ok(g.afterClick.variant === 'daylight' && g.afterClick.planVariant === 'daylight' && g.afterClick.sigOK, 'clicking a tile switches the plan');
  ok(g.armed.stillDaylight && g.armed.prompt && g.secondClick === 'racetrack', 'switching away from manual edits asks first');
  ok(g.preset.code === 'nbc-business' && g.preset.minCorr >= 1.5, 'code preset re-packs corridors');
  ok(g.uiIntact, 'existing Step 5 controls are all present');
  await page.evaluate(() => { document.querySelector('[data-opt="balanced"]').click(); });
  await page.waitForFunction(() => document.querySelectorAll('#optGrid .opt svg').length === 10, { timeout: 60000 });
  // ---- entrance and door controls ----
  const e = await page.evaluate(async () => {
    const o = {}, wait = ms => new Promise(r => setTimeout(r, ms)), q = s => document.querySelector(s), ent = () => PLAN.arch.entrance;
    const put = (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); };
    q('#entBox').open = true; const zones0 = JSON.stringify(PLAN.zones.map(z => z.rect));
    o.fields = [...document.querySelectorAll('#entFields [data-e]')].map(x => x.dataset.e).join();
    put(q('#entFields [data-e=style]'), 'foyer_vestibule'); o.style = { style: ent().style, foyer: ent().foyer, inner: PLAN.arch.doors.some(d => d.kind === 'vestibule'), resolved: JSON.stringify(PLAN.zones.map(z => z.rect)) !== zones0, errors: PLAN.arch.diag.counts.errors, sig: PLAN.sig === planSig() };
    put(q('#entFields [data-e=side]'), 'W'); o.side = { side: archEntrancePos(PLAN).side, errors: PLAN.arch.diag.counts.errors };
    put(q('#entFields [data-e=offset]'), 6); o.offset = archEntrancePos(PLAN).offset;
    put(q('#entFields [data-e=width]'), 2.2); o.width = ent().width;
    put(q('#entFields [data-e=swing]'), 'inward'); o.swing = ent().swing;
    put(q('#entFields [data-e=width]'), 9); o.badWidthRefused = ent().width === 2.2 && +q('#entFields [data-e=width]').value === 2.2;
    edUndo(); edUndo(); o.undo = { width: ent().width, sig: PLAN.sig === planSig() };
    q('#entOptReset').click(); o.reset = { style: ent().style, stored: !!(S.arch && S.arch.entrances) };
    // select a door on the drawing, flip it, change its hinge, undo
    ED.on || edOn(true); const d0 = PLAN.arch.doors.find(d => d.kind === 'interior' && d.leaves === 1 && !d.missing);
    const hit = q(`.door-hit[data-door="${doorId(d0)}"]`), bb = hit.getBoundingClientRect(); o.at = [bb.x + bb.width / 2, bb.y + bb.height / 2]; o.door = doorId(d0); o.dir = d0.swingDirection; o.hinge = d0.hingeSide;
    return o;
  });
  await page.evaluate(() => document.querySelector('#planSvg').scrollIntoView({ block: 'center' }));
  const at = await page.evaluate(id => { const b = document.querySelector(`.door-hit[data-door="${id}"]`).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, e.door);
  await page.mouse.click(at[0], at[1]); await new Promise(r => setTimeout(r, 200));
  await page.screenshot({ path: '/tmp/wp_door.png' });
  const f = await page.evaluate(id => {
    const o = {}, q = s => document.querySelector(s), D = () => PLAN.arch.doors.find(d => doorId(d) === id), put = (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); };
    o.selected = ED.dsel === id && !!q('#dpFlip');
    if (!o.selected) return o;
    q('#dpFlip').click(); o.flipped = D().swingDirection; q('#dpHinge').click(); o.hinged = D().hingeSide;
    const blocked = () => { const k = arKeepouts([D()]); return PLAN.zones.some(z => (z.furn || []).some(x => k.some(r => arPenRect(x, r) > 0.02))); }; o.clear = !blocked();
    put(q('#dpT'), 'sliding'); o.type = D().openingType; put(q('#dpT'), 'single_swing');
    q('#dpL').checked = true; q('#dpL').dispatchEvent(new Event('change')); o.locked = D().isLocked && q('#dpFlip').disabled;
    const n = PLAN.arch.doors.length; edDelete(); o.kept = PLAN.arch.doors.length === n;
    const before = D().isLocked; edUndo(); o.undo = before && !D().isLocked; o.edited = PLAN.edited === true;
    // with manual edits the entrance changes in place and rooms stay
    const rects = JSON.stringify(PLAN.zones.map(z => z.rect)); put(document.querySelector('#entFields [data-e=style]'), 'sliding_glass');
    o.inPlace = { style: PLAN.arch.entrance.style, roomsStay: JSON.stringify(PLAN.zones.map(z => z.rect)) === rects, edited: PLAN.edited };
    return o;
  }, e.door);
  if (!quiet) console.log(JSON.stringify({ e, f }, null, 1));
  ok(e.fields === 'style,side,offset,width,depth,swing,hinge,locked', 'entrance controls show style, wall, offset, width, depth, swing, hinge and lock', e.fields);
  ok(e.style.style === 'foyer_vestibule' && e.style.inner && e.style.resolved && !e.style.errors && e.style.sig, 'a new entrance style solves the layout again without errors', e.style);
  ok(e.side.side === 'W' && !e.side.errors && Math.abs(e.offset - 6) <= 4 && e.width === 2.2 && e.swing === 'in', 'wall, offset, width and swing of the entrance are editable', [e.side, e.offset, e.width, e.swing]);
  ok(e.badWidthRefused, 'an impossible entrance width is refused and the field is reset');
  ok(e.undo.width !== 2.2 && e.undo.sig && !e.reset.stored, 'entrance edits can be undone and reset', [e.undo, e.reset]);
  ok(f.selected, 'clicking a door on the drawing opens its controls');
  ok(f.flipped && f.flipped !== e.dir && f.hinged !== e.hinge && f.clear, 'flip swing and change hinge work and leave the door clear of furniture', [e.dir, f.flipped, e.hinge, f.hinged, f.clear]);
  ok(f.type === 'sliding' && f.locked && f.kept && f.undo, 'door type, lock, delete protection and undo', f);
  ok(f.inPlace && f.inPlace.style === 'sliding_glass' && f.inPlace.roomsStay && f.inPlace.edited, 'with manual edits the entrance changes in place', f.inPlace);
  await page.evaluate(() => { delete S.arch; invalidate(); (go(5), generateLayouts()); });
  await page.waitForFunction(() => document.querySelectorAll('#optGrid .opt svg').length === 10, { timeout: 60000 });
  await page.evaluate(() => { document.querySelector('#entBox').open = true; document.querySelector('#optCard').scrollIntoView(); });
  await page.screenshot({ path: '/tmp/wp_options.png' });
  await page.evaluate(() => { const S0 = JSON.parse(JSON.stringify(S)); delete S.arch; S.floor.cores = S.floor.cores; invalidate(); (go(5), generateLayouts()); });
  await page.screenshot({ path: '/tmp/wp_step5.png' });
  await page.evaluate(() => { const svg = document.querySelector('#planSvg'); const b = PLAN.zones.find(z => z.zid === 'Z-08').rect; view.plan = [b.x - 6, b.y - 4, 22, 14]; applyVB(svg, 'plan'); });
  await page.screenshot({ path: '/tmp/wp_step5_zoom.png' });
  await page.evaluate(() => { S.floor.balconies = [{ id: 'B1', edge: 2, from: 6, len: 8, depth: 1.8 }]; invalidate(); go(1); });
  await page.screenshot({ path: '/tmp/wp_step1.png' });
  await page.evaluate(() => { (go(5), generateLayouts()); const b = PLAN.arch.envelope.balconies[0].rect; view.plan = [b.x - 8, b.y - 12, 26, 16]; applyVB(document.querySelector('#planSvg'), 'plan'); });
  await page.screenshot({ path: '/tmp/wp_step5_bal.png' });
  // ---- stairs, lifts and washrooms per layout ----
  const tiles = () => page.waitForFunction(() => document.querySelectorAll('#optGrid .opt svg').length === 10, { timeout: 60000 });
  await page.reload({ waitUntil: 'load' }); await page.evaluate(() => (go(5), generateLayouts())); await tiles();
  const c1 = await page.evaluate(() => { const at = p => JSON.stringify(p.cores.map(c => [c.x, c.y])); return { n: new Set(OPTION_VARIANTS.map(v => at(OPT.plans[v]))).size, text: [...document.querySelectorAll('#optGrid .opt')].every(b => /Stairs, lifts, WCs:/.test(b.innerText)), lock: document.querySelector('#optCoreLock').checked }; });
  ok(c1.n === 10 && c1.text && !c1.lock, 'a new project shows ten arrangements of the stairs, lifts and washrooms', c1);
  await page.evaluate(() => document.querySelector('#optCoreLock').click()); await tiles();
  const c2 = await page.evaluate(() => ({ n: new Set(OPTION_VARIANTS.map(v => JSON.stringify(OPT.plans[v].cores.map(c => [c.x, c.y])))).size, mode: S.floor.coreMode, sig: PLAN.sig === planSig() }));
  ok(c2.n === 1 && c2.mode === 'fixed' && c2.sig, 'ticking the box keeps them as drawn in all ten', c2);
  const c3 = await page.evaluate(async st => {
    const o = {}, load = async s => { const f = new File([JSON.stringify({ app: 'workspace-planner', v: 2, state: s })], 'a.json'), dt = new DataTransfer(); dt.items.add(f); const i = document.querySelector('#fileLoad'); i.files = dt.files; i.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 400)); return S.floor.coreMode; };
    o.typical = await load(JSON.parse(st)); const own = JSON.parse(st); own.floor.cores[0].w = 2.5; o.own = await load(own);
    o.step1 = document.querySelector('#coreLock').checked; fPushUndo(); setCoreLock(false); o.off = S.floor.coreMode; fUndo(); o.undo = S.floor.coreMode;
    const t = AI_TOOLS.find(x => x.name === 'set_layout_options'); t.execute({ variant: 'hub', core_arrangement: 'vary' }); o.ai = [S.floor.coreMode, aiState().floor_plate.core_arrangement, aiState().layout.stairs_lifts_washrooms.length]; return o;
  }, JSON.stringify(FIX.default_office()));
  ok(c3.typical === 'vary' && c3.own === 'fixed' && c3.step1, 'an older project keeps a real core in place; the ready-made one may move', c3);
  ok(c3.off === 'vary' && c3.undo === 'fixed' && c3.ai[0] === 'vary' && c3.ai[1] === 'vary' && c3.ai[2] === 8, 'the setting can be undone and is available to the assistant', c3);
  // ---- floors ----
  await page.reload({ waitUntil: 'load' }); await page.evaluate(() => (go(5), generateLayouts())); await tiles();
  const tabs = () => page.evaluate(() => ({ names: [...document.querySelectorAll('#floorTabs button')].map(b => b.innerText), on: document.querySelector('#floorTabs .on').innerText, kind: PLAN && PLAN.floorKind || 'office', sig: PLAN.sig === planSig(), del: document.querySelector('#floorDel').disabled }));
  const press = async sel => { await page.click(sel); await new Promise(r => setTimeout(r, 200)); return tabs(); };
  const checked = () => page.waitForFunction(() => document.querySelector('#floorCheck').innerText.includes('loor'), { timeout: 60000 });
  const f0 = await tabs(); ok(f0.names.join() === 'Ground floor,Floor 1,Terrace' && f0.on === 'Floor 1', 'a new project has three floors with Floor 1 open', f0);
  await checked(); const chk = await page.evaluate(() => document.querySelector('#floorCheck').innerText); ok(/Floors connected/.test(chk), 'the floor bar reports that the floors connect', chk);
  const f1 = await press('[data-floor="ground"]'); await page.evaluate(() => document.querySelector('#floorBar').scrollIntoView()); await page.screenshot({ path: '/tmp/wp_ground.png' }); ok(f1.kind === 'ground' && f1.sig && await page.evaluate(() => /GATE/.test(document.querySelector('#planSvg').textContent)), 'the ground floor opens and shows the gate', f1);
  const f2 = await press('[data-floor="terrace"]'); await page.screenshot({ path: '/tmp/wp_terrace.png' }); ok(f2.kind === 'terrace' && f2.sig && await page.evaluate(() => /PARAPET/.test(document.querySelector('#planSvg').textContent) && document.querySelector('#optCard').style.display === 'none'), 'the terrace opens and shows the parapet', f2);
  await press('#floorMgrBtn');
  const f3 = await press('#floorAdd'), f4 = await press('#floorDup'), f5 = await press('#floorDown'), f6 = await press('#floorDel'), f7 = await press('#floorUndo');
  ok(f3.on === 'Floor 2' && f3.names.length === 4 && f4.names.length === 5 && f5.names.indexOf(f5.on) === f4.names.indexOf(f4.on) - 1 && f6.names.length === 4 && f7.names.join() === f5.names.join() && f7.sig, 'add, duplicate, move, remove and undo work from the floor bar', [f3, f4, f5, f6, f7].map(x => x.names.join()));
  const last = await page.evaluate(() => { while (S.floors.length > 1) document.querySelector('#floorDel').click(); return { n: S.floors.length, off: document.querySelector('#floorDel').disabled, plan: !!PLAN }; }); ok(last.n === 1 && last.off && last.plan, 'the last floor cannot be removed', last);
  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${failed.length ? '✗' : '✓'} ${pass} browser checks passed, ${failed.length} failed`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
