/* Acceptance check. Copy to tests/check.js. Needs puppeteer-core + Chrome, like browser_smoke.js (CHROME=/path).
   Run all:  node tests/check.js      One group:  node tests/check.js B      Prints only failures and a total. */
const puppeteer = require('puppeteer-core'), path = require('path');
const only = process.argv[2]; let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (x !== undefined ? ' ' + JSON.stringify(x).slice(0, 200) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const open = async () => {
    const p = await br.newPage(); await p.setViewport({ width: 1440, height: 900 }); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.setRequestInterception(true); p.on('request', r => /^https?:/.test(r.url()) ? r.abort() : r.continue());
    await p.goto('file://' + path.join(__dirname, '..', 'index.html'), { waitUntil: 'load' }); return p;
  };
  const gen = async p => { await p.evaluate(() => go(5)); await p.click('#btnGenerate'); await p.waitForFunction('!!PLAN && S.step===5', { timeout: 60000 }); };
  const group = async (id, fn) => { if (only && only !== id) return; let p; try { p = await open(); await fn(p); ok(!p.errs.length, id + ' no page errors', p.errs.slice(0, 2)); } catch (e) { ok(false, id + ' crashed', e.message); } if (p) await p.close(); };

  await group('A', async p => {                                   // no automatic layout; summary then Generate
    ok(await p.evaluate(() => !PLAN), 'A1 no plan on load');
    await p.evaluate(() => go(5));
    const r = await p.evaluate(() => ({ plan: !!PLAN, sum: (document.querySelector('#inputSummary') || {}).innerText || '', btn: !!document.querySelector('#btnGenerate') }));
    ok(!r.plan, 'A2 opening step 5 does not build'); ok(r.btn, 'A3 #btnGenerate exists');
    ok(/50/.test(r.sum) && /30/.test(r.sum) && /110/.test(r.sum), 'A4 summary lists size and headcount', r.sum.slice(0, 120));
    await gen(p); ok(await p.evaluate(() => PLAN.bb.w === 50 && PLAN.bb.h === 30), 'A5 generated from inputs');
  });
  await group('B', async p => {                                   // resizing keeps everything on the plate
    await gen(p);
    for (const [L, W] of [[30, 20], [60, 18], [20, 14], [12, 9], [50, 30]]) {
      await p.evaluate(([L, W]) => { go(1); for (const [id, v] of [['dimL', L], ['dimW', W]]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } }, [L, W]);
      await p.evaluate(() => go(5));
      ok(await p.evaluate(() => !document.querySelector('#planSvg g.furn, #planSvg rect.zone') || !document.querySelector('#planSvg').offsetParent || !PLAN || PLAN.sig === planSig()), `B1 ${L}x${W} no stale layout shown`);
      const fits = await p.evaluate(() => S.floor.cores.every(c => c.x >= -0.03 && c.y >= -0.03 && c.x + c.w <= S.floor.L + 0.03 && c.y + c.h <= S.floor.W + 0.03));
      if (L * W >= 250) {
        ok(fits, `B2 ${L}x${W} exclusions inside floor`);
        await gen(p);
        const r = await p.evaluate(() => ({ w: PLAN.bb.w, h: PLAN.bb.h, out: PLAN.zones.filter(z => z.rect.x < -0.05 || z.rect.y < -0.05 || z.rect.x + z.rect.w > PLAN.bb.w + 0.05 || z.rect.y + z.rect.h > PLAN.bb.h + 0.05).length }));
        ok(r.w === L && r.h === W && !r.out, `B3 ${L}x${W} layout matches floor`, r);
      }
    }
  });
  await group('C', async p => {                                   // ground + terrace use the detailed drawing
    await gen(p);
    for (const kind of ['ground', 'terrace']) {
      await p.evaluate(k => floorTry({ op: 'select_floor', id: floorList(S).find(f => f.kind === k).id }), kind); await sleep(800);
      if (await p.evaluate(() => !PLAN)) await gen(p);
      const r = await p.evaluate(() => ({ kind: PLAN.floorKind, det: document.querySelectorAll('#planSvg g.furn').length, old: document.querySelectorAll('#planSvg rect.furn, #planSvg circle.furn').length }));
      ok(r.kind === kind && r.det > 0 && r.old === 0, `C ${kind} detailed`, r);
    }
  });
  await group('D', async p => {                                   // floor picker is separate from floor actions
    ok(await p.evaluate(() => { const t = document.querySelector('#floorTabs'), a = document.querySelector('#floorAdd'); return t && a && t.parentElement !== a.parentElement; }), 'D1 picker and actions in different containers');
    await gen(p);
    for (const w of [1440, 1024, 390]) { await p.setViewport({ width: w, height: 850 }); await sleep(200);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'D2 no sideways scroll at ' + w); }
  });
  await group('E', async p => {                                   // grid snap with a real mouse drag
    await gen(p);
    ok(await p.evaluate(() => S.grid > 0 && !!document.querySelector('#planSvg .snap-grid')), 'E1 grid visible');
    const t = await p.evaluate(() => { const i = PLAN.zones.findIndex(z => z.enclosed), r = PLAN.zones[i].rect, svg = document.querySelector('#planSvg'), m = svg.getScreenCTM(), q = svg.createSVGPoint();
      for (const [fx, fy] of [[0.03, 0.03], [0.97, 0.03], [0.03, 0.97], [0.5, 0.03]]) { q.x = r.x + r.w * fx; q.y = r.y + r.h * fy; const s = q.matrixTransform(m), el = document.elementFromPoint(s.x, s.y);
        if (el && el.matches('rect.zone') && +el.dataset.i === i) return { i, x: s.x, y: s.y, x0: r.x, y0: r.y, k: m.a }; } return null; });
    ok(!!t, 'E2 found a room to drag'); if (!t) return;
    await p.mouse.move(t.x, t.y); await p.mouse.down(); await p.mouse.move(t.x + 1.37 * t.k, t.y + 0.83 * t.k, { steps: 8 }); await p.mouse.up();
    const r = await p.evaluate(i => { const z = PLAN.zones[i].rect, g = S.grid, off = (v, o) => Math.abs((v - o) / g - Math.round((v - o) / g)); return { x: z.x, y: z.y, ex: off(z.x, PLAN.bb.x), ey: off(z.y, PLAN.bb.y) }; }, t.i);
    ok(r.x !== t.x0 || r.y !== t.y0, 'E3 room moved', r); ok(r.ex < 0.01 && r.ey < 0.01, 'E4 room on grid', r);
  });
  console.log(`check: ${pass} passed, ${fail} failed`); await br.close(); process.exit(fail ? 1 : 0);
})();
