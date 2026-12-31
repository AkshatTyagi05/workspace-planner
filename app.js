/* ============================================================
   Workspace Planner — UI
   ============================================================ */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const FT = 0.3048, SQFT = 10.7639;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* A typical 12 × 8 m central core broken into its parts (x0, y0 = top-left corner) */
function typicalCore(x0, y0) {
  return [
    { type: 'stair', x: x0, y: y0, w: 3, h: 5 },
    { type: 'lift', x: x0 + 3, y: y0, w: 6, h: 2.6 },
    { type: 'lobby', x: x0 + 3, y: y0 + 2.6, w: 6, h: 2.4 },
    { type: 'stair', x: x0 + 9, y: y0, w: 3, h: 5 },
    { type: 'wash', x: x0, y: y0 + 5, w: 4.5, h: 3 },
    { type: 'shaft', x: x0 + 4.5, y: y0 + 5, w: 1.5, h: 3 },
    { type: 'wash', x: x0 + 6, y: y0 + 5, w: 4.5, h: 3 },
    { type: 'elec', x: x0 + 10.5, y: y0 + 5, w: 1.5, h: 3 }
  ];
}
const S = {
  unit: 'm',
  project: { name: 'Corporate Office — Level 1', client: '', location: '' },
  floor: { method: 'dims', shape: 'rect', L: 50, W: 30, a: 15, b: 10, pts: [], coreOn: true, coreMode: 'vary',   // 'vary': each layout option places the stairs, lifts and washrooms its own way; 'fixed': always as drawn
    cores: typicalCore(19, 11),
    colOn: true,
    columns: [{ tag: 'C1', mat: 'RCC', shape: 'rect', w: 0.6, d: 0.6, place: 'grid', sx: 8.4, sy: 8.4, qty: 0, pts: [] }],
    ent: { side: 'S', pos: 0.5 }, trace: { img: null, imgW: 50, imgH: 35, op: 0.5 } },
  profile: { mode: 'hc', hc: 110, growth: 10, style: 'hybrid', region: 'IN-IT', sharing: 0.75, deskW: 1.2, deskD: 0.7,
    cxo: 2, dir: 4, mgr: 8, circ: 25, aisle: 1.5, roomDepth: 4.8, density: 6.5 },
  zones: {},
  grid: 0.25, snap: true,   // drawing grid in metres; saved with the project, not part of planSig()
  step: 1
};
let PLAN = null;
const view = { floor: null, plan: null };
const tool = { mode: null, pts: [], calib: [], coreA: null, hover: null };
const showF = { furn: true, labels: true, hit: true, windows: true, detail: true };

/* ---------- units ---------- */
const toU = m => S.unit === 'ft' ? m / FT : m;
const fromU = v => S.unit === 'ft' ? v * FT : v;
const toUA = a => S.unit === 'ft' ? a * SQFT : a;
const fromUA = v => S.unit === 'ft' ? v / SQFT : v;
const uL = () => S.unit === 'ft' ? 'ft' : 'm';
const uA = () => S.unit === 'ft' ? 'ft²' : 'm²';
const fmtA = a => `${Math.round(toUA(a)).toLocaleString()} ${uA()}`;
const fmtAalt = a => S.unit === 'ft' ? `${Math.round(a).toLocaleString()} m²` : `${Math.round(a * SQFT).toLocaleString()} ft²`;
const fmtL = m => `${r1(toU(m))} ${uL()}`;
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };

/* ---------- navigation ---------- */
function go(n) {
  if (n === 5 && !REFIT.ok) { toast(REFIT.message); n = 1; }   // no layout while the stairs and washrooms do not fit the floor
  if (S.step !== n) uiEnter();
  S.step = n; uiDock();
  $$('section.step').forEach(s => s.classList.toggle('active', +s.dataset.s === n));
  $$('#steps button').forEach(b => b.classList.toggle('active', +b.dataset.s === n));
  if (n === 1) renderFloor();
  if (n === 2) renderProfile();
  if (n === 3) renderZones();
  if (n === 4) renderProgram();
  renderFloors();
  if (n === 5) {
    if (layoutDue()) showInputs();   // planning/flow.js: nothing is built until Generate is pressed
    else {
      if (!PLAN) { PLAN = buildPlan(S); PLAN.sig = planSig(); view.plan = null; ED.sel = null; ED.bsel = ED.dsel = null; ED.undo = []; }
      renderPlan();
    }
  }
  flowSync(); uiPressed(); window.scrollTo(0, 0);
}
$$('#steps button').forEach(b => b.onclick = () => go(+b.dataset.s));
$$('[data-go]').forEach(b => b.onclick = () => flowNext(+b.dataset.go));

/* ---------- pan / zoom ---------- */
function svgPt(svg, e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y]; }
function panZoom(svg, key, onClick, canPan, onMove, objDrag) {
  let drag = null, obj = false;
  if (objDrag) {
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !objDrag.down(svgPt(svg, e), e)) return;
      obj = true; e.preventDefault(); e.stopImmediatePropagation(); try { svg.setPointerCapture(e.pointerId); } catch { /* capture is optional */ }
    }, true);
    svg.addEventListener('pointermove', e => { if (obj) { e.stopImmediatePropagation(); objDrag.move(svgPt(svg, e), e); } }, true);
    svg.addEventListener('pointerup', e => { if (obj) { obj = false; e.stopImmediatePropagation(); objDrag.up(svgPt(svg, e), e); } }, true);
  }
  svg.addEventListener('wheel', e => {
    e.preventDefault(); const vb = view[key]; if (!vb) return;
    const [mx, my] = svgPt(svg, e), k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    view[key] = [mx - (mx - vb[0]) * k, my - (my - vb[1]) * k, vb[2] * k, vb[3] * k]; applyVB(svg, key);
  }, { passive: false });
  svg.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, vb: view[key].slice(), moved: false, pan: canPan() || e.button === 1 }; try { svg.setPointerCapture(e.pointerId); } catch { /* capture is optional */ } });
  svg.addEventListener('pointermove', e => {
    if (onMove) onMove(svgPt(svg, e), e);
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.pan && drag.moved) { const r = svg.getBoundingClientRect(), s = Math.max(drag.vb[2] / r.width, drag.vb[3] / r.height); view[key] = [drag.vb[0] - dx * s, drag.vb[1] - dy * s, drag.vb[2], drag.vb[3]]; applyVB(svg, key); }
  });
  svg.addEventListener('pointerup', e => { if (drag && !drag.moved && onClick) onClick(svgPt(svg, e), e); drag = null; });
}
function applyVB(svg, key) { svg.setAttribute('viewBox', view[key].map(v => v.toFixed(3)).join(' ')); if (key === 'plan') positionDel(); else fPositionDel(); }
function fitVB(b, pad) { pad = pad ?? Math.max(b.w, b.h) * 0.08 + 1; return [b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2]; }
$$('[data-fit]').forEach(b => b.onclick = () => { view[b.dataset.fit] = null; b.dataset.fit === 'floor' ? renderFloor() : renderPlan(); });

/* ============================================================
   STEP 1 — floor plate
   ============================================================ */
function syncFloorInputs() {
  const f = S.floor;
  $$('#methodSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === f.method));
  $$('[data-panel]').forEach(p => p.style.display = p.dataset.panel === f.method ? '' : 'none');
  $('#shape').value = f.shape;
  $('#dimL').value = r1(toU(f.L)); $('#dimW').value = r1(toU(f.W)); $('#dimA').value = r1(toU(f.a)); $('#dimB').value = r1(toU(f.b));
  $('#cutRow').style.display = f.shape === 'rect' ? 'none' : '';
  $('#colOn').checked = f.colOn !== false; if ($('#coreLock')) $('#coreLock').checked = f.coreMode !== 'vary';
  $('#entSide').value = f.ent.side; $('#entPos').value = f.ent.pos;
  const es = $('#entStyle'); if (es) { if (!es.options.length) es.innerHTML = Object.entries(entranceStylesFor()).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join(''); es.value = ENTRANCE_STYLES[f.ent.style] ? f.ent.style : 'double_leaf'; }
  $('#imgOp').value = f.trace.op;
  $$('.uL').forEach(e => e.textContent = `(${uL()})`); $$('.uL2').forEach(e => e.textContent = uL()); $$('.uA').forEach(e => e.textContent = uA());
  writeCoordsText();
  $$('[data-tool]').forEach(b => b.classList.toggle('on', tool.mode === b.dataset.tool));
}
function writeCoordsText() {
  $('#ptsText').value = floorPts(S).map(p => `${r1(toU(p[0]))}, ${r1(toU(p[1]))}`).join('\n');
  $('#coresText').value = S.floor.cores.map(c => [c.x, c.y, c.w, c.h].map(v => r1(toU(v))).join(', ') + ', ' + (c.type || 'core')).join('\n');
}

/* ---------- exclusions & columns UI ---------- */
const exclOpts = sel => Object.entries(EXCL).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v.n)}</option>`).join('');
$('#exclDrawType').innerHTML = exclOpts('lift');
$('#exclTypeList').textContent = Object.keys(EXCL).join(' / ');
function renderExclList() {
  const ex = S.floor.cores;
  $('#exclList').innerHTML = ex.length ? `<div class="xrow head"><span>Type</span><span>W</span><span>D</span><span>X</span><span>Y</span><span></span></div>` +
    ex.map((c, i) => `<div class="xrow" data-i="${i}" style="border-left:4px solid ${(EXCL[c.type] || EXCL.core).k};padding-left:4px">
      <select data-k="type">${exclOpts(c.type || 'core')}</select>
      ${['w', 'h', 'x', 'y'].map(k => `<input type="number" step="0.1" data-k="${k}" value="${r1(toU(c[k]))}">`).join('')}
      <button class="xdel" title="Remove">×</button></div>`).join('')
    : '<p class="hint" style="margin:0">No exclusions. Add lifts, stairs, washrooms, shafts or critical rooms.</p>';
  $$('#exclList .xrow[data-i]').forEach(row => {
    const c = ex[+row.dataset.i];
    row.querySelectorAll('[data-k]').forEach(el => el.onchange = () => {
      const k = el.dataset.k;
      if (k === 'type') c.type = el.value; else { const v = fromU(num(el.value)); c[k] = (k === 'w' || k === 'h') ? Math.max(0.2, v) : v; }
      floorChanged();
    });
    row.querySelector('.xdel').onclick = () => { fPushUndo(); ex.splice(+row.dataset.i, 1); FS.sel = null; floorChanged(); };
  });
}
function renderColList() {
  const cg = S.floor.columns || (S.floor.columns = []), stats = areaStats(S);
  $('#colList').innerHTML = cg.map((g, i) => {
    const row = stats.colRows.find(r => r.gi === i), circ = g.shape === 'circ';
    const spacing = g.place === 'grid' ? `<label>Spacing X <span class="uL"></span><input type="number" step="0.1" data-k="sx" value="${r1(toU(g.sx || 8.4))}"></label><label>Spacing Y <span class="uL"></span><input type="number" step="0.1" data-k="sy" value="${r1(toU(g.sy || 8.4))}"></label>`
      : g.place === 'perim' ? `<label>Spacing along walls <span class="uL"></span><input type="number" step="0.1" data-k="sx" value="${r1(toU(g.sx || 8.4))}"></label><span></span>`
      : g.place === 'count' ? `<label>Quantity<input type="number" step="1" min="0" data-k="qty" value="${g.qty || 0}"></label><span></span>`
      : '<span></span><span></span>';
    // typed / clicked positions, shown relative to the floor's top-left corner
    let ptsRow = '';
    if (g.place === 'manual' || g.place === 'coords') {
      const o = bbox(floorPts(S)), pts = g.pts || [], ignored = pts.length - (row ? row.qty : 0);
      const txt = pts.map(p => `${r1(toU(p[0] - o.x) * 100) / 100}, ${r1(toU(p[1] - o.y) * 100) / 100}`).join('\n');
      ptsRow = `<label class="ptsbox">${g.place === 'coords' ? 'Column centres' : 'Clicked positions'}: one per line as <b>x, y</b> in ${uL()}, measured from the top-left corner of the floor
        <textarea data-k="pts" rows="${clamp(pts.length + 1, 3, 8)}" placeholder="e.g.\n8.4, 7.5\n16.8, 7.5" spellcheck="false">${txt}</textarea></label>
        <div class="hint" style="margin:2px 0 4px">${g.place === 'manual' ? 'Use “+ Place column” above the plan to click positions, or type them here. ' : ''}${ignored > 0 ? `<span style="color:var(--warn)">${ignored} ignored (outside the floor, inside an exclusion, or a duplicate).</span> ` : ''}${pts.length ? `<a href="#" data-clr="${i}">Clear all</a>` : ''}</div>`;
    }
    return `<div class="cgrp" data-i="${i}">
      <div class="r" style="grid-template-columns:0.8fr 1.1fr 1.1fr 1.6fr 22px">
        <label>Tag<input data-k="tag" value="${esc(g.tag || 'C' + (i + 1))}"></label>
        <label>Type<select data-k="mat">${COL_MATERIALS.map(m => `<option ${m === g.mat ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label>Shape<select data-k="shape"><option value="rect" ${!circ ? 'selected' : ''}>Rect.</option><option value="circ" ${circ ? 'selected' : ''}>Round</option></select></label>
        <label>Placement<select data-k="place">${Object.entries(COL_PLACE).map(([k, v]) => `<option value="${k}" ${k === g.place ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <button class="xdel" title="Remove column type" style="align-self:center">×</button>
      </div>
      <div class="r" style="grid-template-columns:1fr 1fr 1fr 1fr">
        <label>${circ ? 'Diameter' : 'Width'} <span class="uL"></span><input type="number" step="0.05" data-k="w" value="${r1(toU(g.w || 0.6) * 100) / 100}"></label>
        ${circ ? '<span></span>' : `<label>Depth <span class="uL"></span><input type="number" step="0.05" data-k="d" value="${r1(toU(g.d || 0.6) * 100) / 100}"></label>`}
        ${spacing}
      </div>
      ${ptsRow}
      <div class="meta"><span>Qty <b>${row ? row.qty : 0}</b> · ${row ? fmtA2(row.each) : ''} each${(g.skip || []).length ? ` · <a href="#" data-restore="${i}">restore ${g.skip.length} removed</a>` : ''}</span><span>Area <b>${row ? fmtA2(row.area) : '0'}</b></span></div>
    </div>`;
  }).join('') || '<p class="hint" style="margin:0">No column types defined.</p>';
  $$('#colList .cgrp').forEach(el => {
    const g = cg[+el.dataset.i];
    el.querySelectorAll('[data-k]').forEach(inp => inp.onchange = () => {
      const k = inp.dataset.k, v = inp.value;
      if (k === 'pts') {
        const o = bbox(floorPts(S)), bad = [];
        fPushUndo();
        g.pts = v.split(/\n/).map(l => l.trim()).filter(Boolean).map((l, n) => {
          const a = l.split(/[,;\s]+/).filter(Boolean).map(Number);
          if (a.length < 2 || !isFinite(a[0]) || !isFinite(a[1])) { bad.push(n + 1); return null; }
          return [Math.round((o.x + fromU(a[0])) * 100) / 100, Math.round((o.y + fromU(a[1])) * 100) / 100];
        }).filter(Boolean);
        if (bad.length) toast(`Skipped line${bad.length > 1 ? 's' : ''} ${bad.join(', ')}: write each column as x, y (for example 8.4, 7.5).`);
      }
      else if (k === 'tag' || k === 'mat' || k === 'shape' || k === 'place') {
        if (k === 'place' && v === 'coords' && !(g.pts || []).length) {
          // start from where this type's columns are now, so they can be edited rather than retyped
          const gi = +el.dataset.i; g.pts = areaStats(S).cols.filter(c => c.gi === gi).map(c => [Math.round(c.x * 100) / 100, Math.round(c.y * 100) / 100]);
        }
        g[k] = v; if (k === 'place' && (v === 'coords' || v === 'manual')) g.pts = g.pts || [];
      }
      else if (k === 'qty') g.qty = Math.max(0, Math.round(num(v)));
      else g[k] = Math.max(k === 'sx' || k === 'sy' ? 1 : 0.1, fromU(num(v)));
      floorChanged();
    });
    el.querySelector('.xdel').onclick = () => { cg.splice(+el.dataset.i, 1); floorChanged(); };
    const clr = el.querySelector('[data-clr]'); if (clr) clr.onclick = e => { e.preventDefault(); g.pts = []; floorChanged(); };
    const rs = el.querySelector('[data-restore]'); if (rs) rs.onclick = e => { e.preventDefault(); fPushUndo(); g.skip = []; floorChanged(); };
  });
  $$('#colList .uL').forEach(e => e.textContent = `(${uL()})`);
}
const fmtA2 = a => `${(Math.round(toUA(a) * 100) / 100).toLocaleString()} ${uA()}`;
function renderAreaStmt() {
  const st = areaStats(S), pct = a => st.gross ? `${(a / st.gross * 100).toFixed(1)}%` : '';
  $('#areaStmt').innerHTML = `<table class="stmt">
    <tr><td><b>Gross floor area</b></td><td class="n"><b>${fmtA(st.gross)}</b></td><td class="n">100%</td></tr>
    ${st.exclRows.map(r => `<tr><td>− ${esc(r.name)}${r.n > 1 ? ` <small style="color:var(--muted)">×${r.n}</small>` : ''}</td><td class="n">${fmtA(r.area)}</td><td class="n">${pct(r.area)}</td></tr>`).join('')}
    ${st.colRows.filter(r => r.qty).map(r => `<tr><td>− Columns ${esc(r.tag)} <small style="color:var(--muted)">${r.mat} ${r.shape === 'circ' ? 'Ø' + Math.round(r.w * 1000) : Math.round(r.w * 1000) + '×' + Math.round(r.d * 1000)} mm ×${r.qty}</small></td><td class="n">${fmtA2(r.area)}</td><td class="n">${pct(r.area)}</td></tr>`).join('')}
    <tr><td>Total excluded</td><td class="n">${fmtA(st.exclTotal + st.colTotal)}</td><td class="n">${pct(st.exclTotal + st.colTotal)}</td></tr>
    <tr class="tot"><td>Net usable area</td><td class="n">${fmtA(st.usable)}</td><td class="n">${pct(st.usable)}</td></tr>
  </table>
  <p class="hint" style="margin-top:6px">Floor-plate efficiency ${Math.round(st.eff * 100)}% <span class="pill ${st.eff >= 0.8 ? 'ok' : st.eff >= 0.7 ? 'warn' : 'bad'}">${st.eff >= 0.8 ? 'Typical 80–88%' : 'Below typical 80–88%'}</span></p>`;
}
/* The outline changed: stairs, lifts, washrooms and placed columns follow it (planning/refit.js). adopt: they were set together with this outline, or stand on a traced drawing, so they stay. */
let REFIT = { ok: true }, plateSeen = null;
const coresInside = () => { const pts = floorPts(S); return (S.floor.cores || []).every(c => [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]].every(p => pip(p, pts) || onEdge(p, pts, 0.02))); };
function plateSync() { REFIT = typeof refitToPlate === 'function' ? refitToPlate(S) : { ok: true }; plateSeen = JSON.stringify(floorPts(S)); }
function plateChanged(adopt) {
  const seen = plateSeen; if (adopt) S.floor.plate = null; plateSync(); if (seen === plateSeen) return;
  (S.floors || []).forEach(f => { delete f.plan; delete f.cores; delete f.key; }); view.floor = view.plan = null;   // no floor keeps a layout made for the old outline
}
function plateRetry() { if (!REFIT.ok) plateChanged(coresInside()); }   // exclusions were removed, resized or moved by hand after they did not fit
function floorChanged() { invalidate(); plateRetry(); renderFloor(); }
/* stairs, lifts and washrooms: the same place in every layout (an existing building), or a different arrangement per layout */
function setCoreLock(on) {
  S.floor.coreMode = on ? 'fixed' : 'vary';
  if (S.step !== 5 || layoutHidden()) { floorChanged(); if (S.step === 5) go(5); return; }
  if (PLAN && PLAN.edited) { PLAN.sig = planSig(); toast('The other layouts are updated. Use Regenerate to apply this to the layout you edited.'); }
  else { PLAN = buildPlan(S); PLAN.sig = planSig(); ED.sel = null; ED.bsel = ED.dsel = null; ED.undo = []; }
  renderPlan();
}
['#coreLock', '#optCoreLock'].forEach(id => { const c = $(id); if (c) c.onchange = e => setCoreLock(e.target.checked); });
/* the ready-made core, wherever it stands: a stand-in rather than a real building */
function isTypicalCore(cores) {
  if (!cores || !cores.length) return false; const t = typicalCore(cores[0].x, cores[0].y);
  return t.length === cores.length && t.every((c, i) => c.type === cores[i].type && ['x', 'y', 'w', 'h'].every(k => Math.abs(c[k] - cores[i][k]) < 0.05));
}
$('#exclAdd').onclick = () => {
  const b = bbox(floorPts(S)), t = $('#exclDrawType').value;
  S.floor.cores.push({ type: t, x: r1(b.x + b.w / 2 - 1.5), y: r1(b.y + b.h / 2 - 1.5), w: 3, h: 3 }); floorChanged();
};
$('#exclPreset').onclick = () => { fPushUndo(); FS.sel = null; const b = bbox(floorPts(S)); S.floor.cores = typicalCore(r1(b.x + (b.w - 12) / 2), r1(b.y + (b.h - 8) / 2)); floorChanged(); };
$('#exclCenter').onclick = () => {
  const ex = S.floor.cores; if (!ex.length) return;
  const fb = bbox(floorPts(S)), eb = bbox(ex.flatMap(c => [[c.x, c.y], [c.x + c.w, c.y + c.h]]));
  const dx = r1(fb.x + (fb.w - eb.w) / 2 - eb.x), dy = r1(fb.y + (fb.h - eb.h) / 2 - eb.y);
  ex.forEach(c => { c.x += dx; c.y += dy; }); floorChanged();
};
$('#exclClear').onclick = () => { fPushUndo(); S.floor.cores = []; FS.sel = null; floorChanged(); };
$('#colOn').onchange = e => { S.floor.colOn = e.target.checked; floorChanged(); };
$('#colAdd').onclick = () => { const cg = S.floor.columns || (S.floor.columns = []); cg.push({ tag: 'C' + (cg.length + 1), mat: 'RCC', shape: 'circ', w: 0.45, d: 0.45, place: 'manual', sx: 8.4, sy: 8.4, qty: 0, pts: [] }); S.floor.colOn = true; floorChanged(); };
function readDims() {
  if (flowDimErrors().length) return false;                  // shown next to the field; the last valid size stays in use
  const f = S.floor;
  f.shape = $('#shape').value;
  f.L = Math.max(3, fromU(num($('#dimL').value))); f.W = Math.max(3, fromU(num($('#dimW').value)));
  f.a = clamp(fromU(num($('#dimA').value)), 1, f.L - 2); f.b = clamp(fromU(num($('#dimB').value)), 1, f.W - 2);
  invalidate(); plateChanged(); renderFloor(); return true;
}
['#shape', '#dimL', '#dimW', '#dimA', '#dimB'].forEach(s => $(s).addEventListener('change', () => { if (readDims()) syncFloorInputs(); }));
$$('#methodSeg button').forEach(b => b.onclick = () => {
  const f = S.floor, m = b.dataset.m;
  if (f.method === 'dims' && m !== 'dims') f.pts = shapePts(f);
  f.method = m; tool.mode = null; tool.pts = [];
  if (JSON.stringify(floorPts(S)) !== plateSeen) { invalidate(); plateChanged(); }
  syncFloorInputs(); view.floor = null; renderFloor();
});
// an entrance set here wins over an earlier Step 5 change to the Balanced layout, which uses this one
function entFromStep1(keys) {
  const o = S.arch && S.arch.entrances, b = o && o.balanced; if (!b) return;
  keys.forEach(k => delete b[k]); if (!Object.keys(b).length) delete o.balanced; if (!Object.keys(o).length) delete S.arch.entrances;
}
$('#entSide').onchange = e => { S.floor.ent.side = e.target.value; entFromStep1(['side', 'offset']); invalidate(); renderFloor(); };
$('#entPos').oninput = e => { S.floor.ent.pos = +e.target.value; entFromStep1(['side', 'offset']); invalidate(); renderFloor(); };
$('#entStyle').onchange = e => { if (e.target.value === 'double_leaf') delete S.floor.ent.style; else S.floor.ent.style = e.target.value; entFromStep1(['style', 'width', 'depth', 'swing']); invalidate(); renderFloor(); };
$('#applyCoords').onclick = () => {
  const pts = $('#ptsText').value.split(/\n/).map(l => l.split(/[,;\s]+/).filter(Boolean).map(num)).filter(a => a.length >= 2).flatMap((a, i, all) => {
    const at = q => [fromU(q[0]), fromU(q[1])], b = all[(i + 1) % all.length]; if (!(a.length > 2 && a[2]) || typeof dtArcPoints !== 'function') return [at(a)];   // a third value bows the next side outwards
    const turn = all.reduce((s, q, j) => { const n = all[(j + 1) % all.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) > 0 ? 1 : -1; return [at(a), ...dtArcPoints(at(a), at(b), fromU(a[2]) * turn).slice(0, -1)];
  });
  const cores = $('#coresText').value.split(/\n/).map(l => l.split(/[,;\s]+/).filter(Boolean)).filter(a => a.length >= 4)
    .map(a => ({ type: EXCL[(a[4] || '').toLowerCase()] ? a[4].toLowerCase() : 'core', x: fromU(num(a[0])), y: fromU(num(a[1])), w: fromU(num(a[2])), h: fromU(num(a[3])) }));
  if (pts.length < 3) { toast('Enter at least 3 vertices.'); return; }
  const typed = cores.map(c => [c.type, r1(toU(c.x)), r1(toU(c.y)), r1(toU(c.w)), r1(toU(c.h))].join()).join(';') !== S.floor.cores.map(c => [c.type || 'core', r1(toU(c.x)), r1(toU(c.y)), r1(toU(c.w)), r1(toU(c.h))].join()).join(';');
  if (cores.length && typed) S.floor.coreMode = 'fixed';   // typed-in positions are real ones
  S.floor.pts = pts; S.floor.cores = cores; S.floor.coreOn = cores.length > 0; invalidate(); plateChanged(typed); view.floor = null; renderFloor();
};

// tracing
$('#imgFile').onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  const rd = new FileReader();
  rd.onload = () => { const im = new Image(); im.onload = () => { const t = S.floor.trace; t.img = rd.result; S.floor.pts = []; S.floor.cores = []; invalidate(); plateChanged(true); t.imgW = 50; t.imgH = 50 * im.height / im.width; view.floor = null; renderFloor(); setStatus('Image loaded. Now calibrate: click two points of a known length.'); setTool('calib'); }; im.src = rd.result; };
  rd.readAsDataURL(file);
};
$('#imgOp').oninput = e => { S.floor.trace.op = +e.target.value; renderFloor(); };
$$('[data-tool]').forEach(b => b.onclick = () => setTool(tool.mode === b.dataset.tool ? null : b.dataset.tool));
function setTool(m) {
  tool.mode = m; tool.calib = []; tool.coreA = null;
  if (m === 'outline') { tool.pts = []; setStatus('Click each corner. Click the first point to close the outline.'); }
  else if (m === 'calib') setStatus('Click the first point of a known dimension.');
  else if (m === 'excl') setStatus(`Drawing: ${EXCL[$('#exclDrawType').value].n}. Click one corner, then the opposite corner.`);
  else if (m === 'col') setStatus('Click each column position. Hold Alt to place one off the grid. Click the tool again to finish.');
  else setStatus('');
  $('#calibBox').style.display = 'none';
  $$('[data-tool]').forEach(b => b.classList.toggle('on', tool.mode === b.dataset.tool));
  $('#floorSvg').classList.toggle('draw', !!m);
  renderFloor();
}
function setStatus(t) { $('#traceStatus').textContent = t; }
$('#undoPt').onclick = () => { if (tool.mode === 'outline') tool.pts.pop(); else if (tool.mode === 'col') { const g = manualColGroup(); g.pts.pop(); } else if (S.floor.cores.length) S.floor.cores.pop(); invalidate(); plateRetry(); renderFloor(); };
function manualColGroup() {
  const cg = S.floor.columns || (S.floor.columns = []);
  let g = cg.find(x => x.place === 'manual');
  if (!g) { const ref = cg[0] || { mat: 'RCC', shape: 'rect', w: 0.6, d: 0.6 }; g = { tag: 'C' + (cg.length + 1), mat: ref.mat, shape: ref.shape, w: ref.w, d: ref.d, place: 'manual', sx: 8.4, sy: 8.4, qty: 0, pts: [] }; cg.push(g); }
  g.pts = g.pts || []; S.floor.colOn = true; return g;
}
$('#clearTrace').onclick = () => { tool.pts = []; S.floor.pts = []; S.floor.cores = []; S.floor.trace.img = null; invalidate(); plateChanged(true); setTool(null); view.floor = null; renderFloor(); };
$('#calibApply').onclick = () => {
  const [a, b] = tool.calib; if (!a || !b) return;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), real = fromU(num($('#calibDist').value));
  if (!(real > 0) || !(d > 0)) return;
  const k = real / d, t = S.floor.trace;
  t.imgW *= k; t.imgH *= k;
  S.floor.pts = S.floor.pts.map(p => [p[0] * k, p[1] * k]); tool.pts = tool.pts.map(p => [p[0] * k, p[1] * k]);
  S.floor.cores = S.floor.cores.map(c => ({ ...c, x: c.x * k, y: c.y * k, w: c.w * k, h: c.h * k }));
  (S.floor.columns || []).forEach(g => g.pts = (g.pts || []).map(p => [p[0] * k, p[1] * k]));
  view.floor = null; invalidate(); plateChanged(true); setTool('outline');
};
/* ---------- grid snapping (planning/snap.js): o = grid origin, e = the pointer or key event; Alt bypasses the grid ---------- */
const gridSteps = () => S.unit === 'ft' ? [0.5, 1, 2].map(v => v * FT) : [0.1, 0.25, 0.5, 1];
const toCm = v => Math.round(v * 100) / 100, snapOn = e => S.snap && !(e && e.altKey);
const snapPt = (p, o, e) => snapOn(e) ? gridPoint(p, o, S.grid) : [toCm(p[0]), toCm(p[1])];
const snapBy = (b, dx, dy, o, e) => snapOn(e) ? gridDelta(b, dx, dy, o, S.grid) : [toCm(dx), toCm(dy)];
const snapAxis = (b, dx, dy, o, e) => { if (!snapOn(e)) return [dx, dy]; const q = gridDelta(b, dx, dy, o, S.grid); return [dx ? q[0] : 0, dy ? q[1] : 0]; };   // arrow keys and typed X / Y: the other axis stays
const snapKey = (b, k, o, e) => { const st = S.grid * (e.shiftKey ? 5 : 1); return snapAxis(b, k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0, o, e); };
function snapSize(r0, h, dx, dy, o, min, e) {                 // the dragged edges go to the grid, and stay at least `min` from the opposite ones
  if (!snapOn(e)) return resizeRect(r0, h, toCm(dx), toCm(dy), min);
  const g = S.grid, r = gridResize(resizeRect(r0, h, dx, dy, min), h, o, g), more = v => v < min - 1e-6 ? Math.ceil((min - v) / g - 1e-6) * g : 0, mw = more(r.w), mh = more(r.h);
  return { x: r.x - (h.includes('w') ? mw : 0), y: r.y - (h.includes('n') ? mh : 0), w: r.w + mw, h: r.h + mh };
}
const dragged = (svg, p, p0) => Math.hypot(p[0] - p0[0], p[1] - p0[1]) >= Math.max(0.1, 3 / (svg.getScreenCTM() || { a: 30 }).a);   // a shaky click is not a drag
const fieldStep = () => S.snap ? Math.round(toU(S.grid) * 1000) / 1000 : 0.05;
function gridSync() {                                         // nearest step of the current unit, and the controls in both toolbars
  if (!(S.grid > 0)) S.grid = 0.25; S.snap = S.snap !== false;
  const l = gridSteps(); S.grid = l.reduce((a, v) => Math.abs(v - S.grid) < Math.abs(a - S.grid) ? v : a);
  $$('[data-grid]').forEach(el => { el.innerHTML = l.map(v => `<option value="${v}">${Math.round(toU(v) * 100) / 100} ${uL()}</option>`).join(''); el.value = String(S.grid); });
  $$('[data-snap]').forEach(b => { b.classList.toggle('on', S.snap); b.setAttribute('aria-pressed', S.snap); });
}
function gridSet(patch) { Object.assign(S, patch); gridSync(); if (S.step === 1) renderFloor(); else if (S.step === 5) renderPlan(); }
$$('[data-grid]').forEach(el => el.onchange = () => gridSet({ grid: +el.value }));
$$('[data-snap]').forEach(b => b.onclick = () => gridSet({ snap: !S.snap }));
function floorO() { const f = S.floor; return f.method === 'trace' && (!f.pts || f.pts.length < 3) ? { x: 0, y: 0, w: 50, h: 35 } : bbox(floorPts(S)); }   // grid origin in Step 1

function orthoPt(p, e) {
  const l = tool.pts[tool.pts.length - 1], q = snapPt(p, floorO(), e); if (!l) return q;
  return Math.abs(p[0] - l[0]) > Math.abs(p[1] - l[1]) ? [q[0], l[1]] : [l[0], q[1]];
}
function floorClick(p, e) {
  if (!tool.mode) { if (FS.sel) { FS.sel = null; renderFloor(); } return; }
  if (((tool.mode === 'calib' || tool.mode === 'outline') && S.floor.method !== 'trace')) return;
  if (tool.mode === 'calib') {
    tool.calib.push(p);
    if (tool.calib.length === 1) setStatus('Click the second point.');
    if (tool.calib.length === 2) { setStatus('Enter the real distance between the two points, then Apply.'); $('#calibBox').style.display = 'flex'; $('#calibDist').focus(); }
    if (tool.calib.length > 2) tool.calib = [p];
  } else if (tool.mode === 'outline') {
    const tol = (view.floor ? view.floor[2] : 50) * 0.02;
    if (tool.pts.length >= 3 && Math.hypot(p[0] - tool.pts[0][0], p[1] - tool.pts[0][1]) < tol) {
      const pts = tool.pts.slice(), f = pts[0], l = pts[pts.length - 1], pv = pts[pts.length - 2];
      // snap the last vertex onto the first one's axis when it is nearly aligned
      if (Math.abs(l[0] - f[0]) < tol) { if (pv && Math.abs(pv[0] - l[0]) < 0.01) pv[0] = f[0]; l[0] = f[0]; }
      else if (Math.abs(l[1] - f[1]) < tol) { if (pv && Math.abs(pv[1] - l[1]) < 0.01) pv[1] = f[1]; l[1] = f[1]; }
      if (Math.abs(f[0] - l[0]) > 0.01 && Math.abs(f[1] - l[1]) > 0.01) pts.push([l[0], f[1]]);
      S.floor.pts = pts; tool.pts = []; invalidate(); plateChanged(!!S.floor.trace.img); setTool(null); setStatus('Outline closed. Add cores if needed, then continue.');
      setTimeout(() => setStatus(''), 3500);
    } else tool.pts.push(orthoPt(p, e));
  } else if (tool.mode === 'excl') {
    const q = snapPt(p, floorO(), e);
    if (!tool.coreA) { tool.coreA = q; setStatus('Click the opposite corner.'); }
    else {
      const a = tool.coreA, w = Math.abs(q[0] - a[0]), h = Math.abs(q[1] - a[1]);
      if (S.floor.method === 'trace') S.floor.coreMode = 'fixed';   // traced from a drawing of the building
      if (w >= 0.2 && h >= 0.2) S.floor.cores.push({ type: $('#exclDrawType').value, x: Math.min(a[0], q[0]), y: Math.min(a[1], q[1]), w, h });
      tool.coreA = null; invalidate(); setStatus(`${EXCL[$('#exclDrawType').value].n} added. Draw another, change the type, or click the tool again to finish.`);
    }
  } else if (tool.mode === 'col') {
    const g = manualColGroup(); g.pts.push(snapPt(p, floorO(), e)); invalidate();
    setStatus(`${g.pts.length} column${g.pts.length > 1 ? 's' : ''} placed in ${g.tag}. Click the tool again to finish.`);
  }
  renderFloor();
}
$('#exclDrawType').onchange = () => { if (tool.mode === 'excl') setTool('excl'); };

/* ---------- floor plate editing: select, drag, resize, rotate, duplicate, remove exclusions and columns ---------- */
const FS = { sel: null, undo: [], drag: null, cols: [] };
const F_MIN = 0.3;
function fPushUndo(withEntrance) {   // an import can also move the entrance; other floor edits leave it alone
  const f = S.floor;
  FS.undo.push(JSON.stringify({ ...(withEntrance ? { ent: f.ent, entrances: (S.arch && S.arch.entrances) || null } : {}), cores: f.cores, coreMode: f.coreMode || null, columns: f.columns || [], colOn: f.colOn, method: f.method, pts: f.pts, trace: f.trace, balconies: f.balconies || null, plate: f.plate || null }));
  if (FS.undo.length > 40) FS.undo.shift();
}
function setEntrances(e) {   // per-layout entrance overrides; the key is only there when something is overridden
  if (e && Object.keys(e).length) S.arch = { ...(S.arch || {}), entrances: e };
  else if (S.arch && S.arch.entrances) { const { entrances, ...a } = S.arch; if (Object.keys(a).length) S.arch = a; else delete S.arch; }
}
function fUndo() {
  const s = FS.undo.pop(); if (!s) { toast('Nothing to undo.'); return; }
  const d = JSON.parse(s), f = S.floor; f.cores = d.cores; f.columns = d.columns; f.colOn = d.colOn;
  if ('coreMode' in d) { if (d.coreMode) f.coreMode = d.coreMode; else delete f.coreMode; }
  const outlineChanged = (d.method && d.method !== f.method) || JSON.stringify(d.pts) !== JSON.stringify(f.pts);
  if (d.method) f.method = d.method; if (d.pts) f.pts = d.pts; if (d.trace) f.trace = d.trace;
  if ('balconies' in d) { if (d.balconies) f.balconies = d.balconies; else delete f.balconies; }
  if (d.ent) { f.ent = d.ent; setEntrances(d.entrances); }
  if (outlineChanged) view.floor = null;
  f.plate = d.plate || null; plateChanged();                  // the restored exclusions belong to the outline of that moment
  FS.sel = null; floorChanged();
}
function fBox() {
  const s = FS.sel; if (!s) return null;
  if (s.kind === 'ex') { const c = S.floor.cores[s.i]; return c ? { x: c.x, y: c.y, w: c.w, h: c.h } : null; }
  const c = FS.cols[s.i]; return c ? colRect(c) : null;
}
function fName() {
  const s = FS.sel; if (!s) return '';
  if (s.kind === 'ex') return (EXCL[S.floor.cores[s.i].type] || EXCL.core).n.toLowerCase();
  const c = FS.cols[s.i]; return c ? `column ${c.tag}` : 'column';
}
function fClash(b, skipEx) {
  const pts = floorPts(S);
  if (![[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].every(p => pip(p, pts) || onEdge(p, pts, 0.02))) return 'Outside the floor outline';
  const o = S.floor.cores.find((c, i) => i !== skipEx && rectsOverlap(c, b, -0.02));
  return o ? `Overlaps ${(EXCL[o.type] || EXCL.core).n.toLowerCase()}` : '';
}
function fPositionDel() {
  const btn = $('#fSelDel'); if (!btn) return;
  const b = !FS.drag ? fBox() : null;
  if (!b || S.step !== 1) { btn.hidden = true; return; }
  const svg = $('#floorSvg'), m = svg.getScreenCTM(); if (!m) { btn.hidden = true; return; }
  const wrap = svg.parentElement.getBoundingClientRect(), pt = svg.createSVGPoint(); pt.x = b.x + b.w; pt.y = b.y;
  const q = pt.matrixTransform(m);
  btn.textContent = `× Remove ${fName()}`; btn.hidden = false;
  const bw = btn.offsetWidth;
  btn.style.left = clamp(q.x - wrap.left - bw + 6, 6, wrap.width - bw - 6) + 'px';
  btn.style.top = clamp(q.y - wrap.top - 34, 6, wrap.height - 34) + 'px';
}
function drawFloorSel() {
  const layer = $('#floorSvg #fSel'), hint = $('#fHint'); if (!layer) return;
  const b = fBox();
  if (!b) { layer.innerHTML = ''; hint.textContent = ''; hint.classList.remove('bad'); fPositionDel(); return; }
  const isEx = FS.sel.kind === 'ex', bad = isEx ? fClash(b, FS.sel.i) : '', col = bad ? '#C0392B' : '#1F5FBF', pad = 0.15;
  layer.removeAttribute('transform');
  let h = `<rect x="${b.x - pad}" y="${b.y - pad}" width="${b.w + 2 * pad}" height="${b.h + 2 * pad}" fill="${col}" fill-opacity=".07" stroke="${col}" stroke-width="0.08" stroke-dasharray="0.3 0.18"/>`;
  if (isEx) {
    const hs = clamp((view.floor ? view.floor[2] : 50) / 110, 0.25, 1.2), xs = { w: b.x, c: b.x + b.w / 2, e: b.x + b.w }, ys = { n: b.y, c: b.y + b.h / 2, s: b.y + b.h };
    const cur = { nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw', n: 'ns', s: 'ns', w: 'ew', e: 'ew' };
    h += Object.keys(cur).map(k => {
      const x = xs[k.includes('w') ? 'w' : k.includes('e') ? 'e' : 'c'], y = ys[k.includes('n') ? 'n' : k.includes('s') ? 's' : 'c'];
      return `<rect data-h="${k}" x="${x - hs / 2}" y="${y - hs / 2}" width="${hs}" height="${hs}" fill="#fff" stroke="${col}" stroke-width="${hs / 6}" style="pointer-events:all;cursor:${cur[k]}-resize"/>`;
    }).join('');
  }
  layer.innerHTML = h;
  fHintText(b, bad);
  setTimeout(fPositionDel, 0);
}
function fHintText(b, bad) {
  const hint = $('#fHint');
  hint.textContent = `${fName().replace(/^./, c => c.toUpperCase())} · X ${fmtL(b.x)} · Y ${fmtL(b.y)} · ${fmtL(b.w)} × ${fmtL(b.h)}${bad ? ' · ' + bad : ''}`;
  hint.classList.toggle('bad', !!bad);
}
// manual group with the same column type as `g`, so a moved column keeps its size
function manualTwin(g) {
  const cg = S.floor.columns;
  let m = cg.find(x => x.place === 'manual' && x.shape === g.shape && x.mat === g.mat && Math.abs(x.w - g.w) < 1e-6 && Math.abs((x.d || x.w) - (g.d || g.w)) < 1e-6);
  if (!m) { m = { tag: (g.tag || 'C') + '-M', mat: g.mat, shape: g.shape, w: g.w, d: g.d, place: 'manual', sx: 8.4, sy: 8.4, qty: 0, pts: [] }; cg.push(m); }
  m.pts = m.pts || []; return m;
}
function fRemoveCol(c) {
  const g = S.floor.columns[c.gi]; if (!g) return;
  if (c.pi != null) g.pts.splice(c.pi, 1);
  else { g.skip = g.skip || []; g.skip.push(colKey(c.src[0], c.src[1])); }
}
function fMoveSel(dx, dy) {
  const s = FS.sel;
  if (s.kind === 'ex') { const c = S.floor.cores[s.i]; c.x = Math.round((c.x + dx) * 1000) / 1000; c.y = Math.round((c.y + dy) * 1000) / 1000; return; }
  const c = FS.cols[s.i], g = S.floor.columns[c.gi];
  const nx = Math.round((c.x + dx) * 1000) / 1000, ny = Math.round((c.y + dy) * 1000) / 1000;
  if (c.pi != null) g.pts[c.pi] = [nx, ny];
  else { fRemoveCol(c); manualTwin(g).pts.push([nx, ny]); }
}
function fDelete() {
  if (!FS.sel) { toast('Select an exclusion or a column on the floor plate first.'); return; }
  const name = fName(); fPushUndo();
  if (FS.sel.kind === 'ex') S.floor.cores.splice(FS.sel.i, 1); else fRemoveCol(FS.cols[FS.sel.i]);
  FS.sel = null; floorChanged(); toast(`Removed ${name}. Undo with Ctrl+Z.`);
}
function fRotate() {
  if (!FS.sel || FS.sel.kind !== 'ex') { toast('Select a lift, stair, washroom or other exclusion to rotate it.'); return; }
  fPushUndo(); const c = S.floor.cores[FS.sel.i], cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  [c.w, c.h] = [c.h, c.w]; c.x = Math.round((cx - c.w / 2) * 100) / 100; c.y = Math.round((cy - c.h / 2) * 100) / 100; floorChanged();
}
function fDuplicate() {
  if (!FS.sel) { toast('Select an exclusion or a column first.'); return; }
  fPushUndo();
  if (FS.sel.kind === 'ex') { const c = S.floor.cores[FS.sel.i]; S.floor.cores.push({ ...c, x: c.x + 1, y: c.y + 1 }); FS.sel = { kind: 'ex', i: S.floor.cores.length - 1 }; }
  else { const c = FS.cols[FS.sel.i]; manualTwin(S.floor.columns[c.gi]).pts.push([c.x + 1, c.y + 1]); FS.sel = null; }
  floorChanged();
}
$('#fDel').onclick = fDelete; $('#fSelDel').onclick = fDelete; $('#fRot').onclick = fRotate; $('#fDup').onclick = fDuplicate; $('#fUndo').onclick = fUndo;
const fSelAt = () => FS.sel.kind === 'ex' ? S.floor.cores[FS.sel.i] : FS.cols[FS.sel.i];   // what goes on the grid: the corner of an exclusion, the centre of a column
const floorDrag = {
  down(p, e) {
    if (tool.mode) return false;
    const hd = e.target.dataset && e.target.dataset.h;
    if (hd && FS.sel && FS.sel.kind === 'ex') { const c = S.floor.cores[FS.sel.i]; FS.drag = { mode: 'resize', h: hd, p0: p, r0: { x: c.x, y: c.y, w: c.w, h: c.h }, moved: false }; return true; }
    const el = e.target.closest && e.target.closest('.bel'); if (!el) return false;
    FS.sel = el.dataset.col != null ? { kind: 'col', i: +el.dataset.col } : { kind: 'ex', i: +el.dataset.ex };
    const svg = $('#floorSvg');
    FS.drag = { mode: 'move', p0: p, dx: 0, dy: 0, moved: false, els: [svg.querySelector(FS.sel.kind === 'col' ? `.bel[data-col="${FS.sel.i}"]` : `.bel[data-ex="${FS.sel.i}"]`)].filter(Boolean) };
    drawFloorSel();
    return true;
  },
  move(p, e) {
    const d = FS.drag; if (!d || (!d.moved && !dragged($('#floorSvg'), p, d.p0))) return;
    const rx = p[0] - d.p0[0], ry = p[1] - d.p0[1], o = floorO();
    if (d.mode === 'resize') {
      d.r = snapSize(d.r0, d.h, rx, ry, o, F_MIN, e); d.moved = true; const { x, y, w, h } = d.r;
      const layer = $('#floorSvg #fSel'), bad = fClash(d.r, FS.sel.i), col = bad ? '#C0392B' : '#1F5FBF';
      layer.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}" fill-opacity=".12" stroke="${col}" stroke-width="0.08" stroke-dasharray="0.3 0.18"/>`;
      fHintText(d.r, bad); $('#fSelDel').hidden = true; return;
    }
    const [dx, dy] = snapBy(fSelAt(), rx, ry, o, e);
    if (!d.moved) { d.moved = true; $('#fSelDel').hidden = true; }
    d.dx = dx; d.dy = dy;
    const t = `translate(${dx} ${dy})`;
    d.els.forEach(el => el.setAttribute('transform', t));
    const layer = $('#floorSvg #fSel'); if (layer) layer.setAttribute('transform', t);
    const b = fBox(); if (b) { const nb = { ...b, x: b.x + dx, y: b.y + dy }; fHintText(nb, FS.sel.kind === 'ex' ? fClash(nb, FS.sel.i) : ''); }
  },
  up() {
    const d = FS.drag; FS.drag = null;
    if (d && d.mode === 'resize' && d.moved && d.r) { fPushUndo(); Object.assign(S.floor.cores[FS.sel.i], d.r); floorChanged(); return; }
    if (d && d.mode === 'move' && d.moved && (d.dx || d.dy)) {
      fPushUndo(); fMoveSel(d.dx, d.dy);
      if (FS.sel.kind === 'col') FS.sel = null;   // the column may now belong to a different group
      floorChanged(); return;
    }
    renderFloor();
  }
};
panZoom($('#floorSvg'), 'floor', floorClick, () => !tool.mode, (p, e) => { if (tool.mode) { tool.hover = p; tool.alt = e.altKey; renderFloorOverlay(); } }, floorDrag);
$('#floorSvg').addEventListener('contextmenu', e => {
  if (tool.mode || !e.target.closest || !e.target.closest('.bel')) return;
  e.preventDefault(); floorDrag.down(svgPt($('#floorSvg'), e), { target: e.target }); floorDrag.up();
});
if (window.ResizeObserver) new ResizeObserver(() => fPositionDel()).observe($('#floorSvg'));

function renderFloor() {
  syncFloorInputs(); if ($('#plateMsg')) $('#plateMsg').textContent = REFIT.ok ? '' : REFIT.message;
  const svg = $('#floorSvg'), f = S.floor, t = f.trace;
  const usingTrace = f.method === 'trace';
  const hasPoly = !(usingTrace && (!f.pts || f.pts.length < 3));
  const pts = hasPoly ? floorPts(S) : [];
  let b = pts.length ? bbox(pts) : { x: 0, y: 0, w: 50, h: 35 };
  if (usingTrace && t.img) { const x2 = Math.max(b.x + b.w, t.imgW), y2 = Math.max(b.y + b.h, t.imgH); b = { x: Math.min(0, b.x), y: Math.min(0, b.y), w: x2 - Math.min(0, b.x), h: y2 - Math.min(0, b.y) }; }
  if (!view.floor) view.floor = fitVB(b);
  applyVB(svg, 'floor');
  const sw = Math.max(b.w, b.h) / 400, o = floorO(), g = S.grid, gx = o.x - Math.ceil((o.x - b.x) / g - 1e-6) * g, gy = o.y - Math.ceil((o.y - b.y) / g - 1e-6) * g;   // the grid starts at the outline and also covers a larger image
  let h = `<defs>
    <pattern id="g1" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#EEF1F5" stroke-width="${sw * 0.6}"/></pattern>
    <pattern id="g5" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="translate(${o.x} ${o.y}) scale(${fromU(1)})"><rect width="5" height="5" fill="url(#g1)"/><path d="M5 0H0V5" fill="none" stroke="#DDE3EA" stroke-width="${sw}"/></pattern>
    <pattern id="hatch" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.6" height="0.6" fill="#E3E6EA"/><line x1="0" y1="0" x2="0" y2="0.6" stroke="#9AA3AD" stroke-width="0.08"/></pattern>
  </defs>
  <rect x="-500" y="-500" width="1200" height="1200" fill="url(#g5)"/>`;
  if (usingTrace && t.img) h += `<image href="${t.img}" x="0" y="0" width="${t.imgW}" height="${t.imgH}" preserveAspectRatio="none" opacity="${t.op}"/>`;
  h += gridSVG({ x: gx, y: gy, w: b.x + b.w - gx, h: b.y + b.h - gy }, g);
  if (pts.length) {
    h += `<polygon class="fp-outline" pathLength="1" points="${pts.map(p => p.join(',')).join(' ')}" fill="rgba(31,95,191,.06)" stroke="#1B2430" stroke-width="${sw * 2.2}" stroke-linejoin="miter"/>`;
    // edge dimensions
    const fs = Math.max(b.w, b.h) / 55, en = entrancePt(S, pts);
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 1) return;
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const nx = -(q[1] - p[1]) / len, ny = (q[0] - p[0]) / len;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2, s = ((mx - cx) * nx + (my - cy) * ny) > 0 ? 1 : -1;
      const off = fs * (Math.hypot(mx - en[0], my - en[1]) < fs * 3 ? 2.2 : 1.1), tx = mx + nx * s * off, ty = my + ny * s * off;   // clear of the entrance marker
      const turn = Math.abs(q[0] - p[0]) < Math.abs(q[1] - p[1]) * 0.2 ? ` transform="rotate(-90 ${tx} ${ty})"` : '';   // along an upright wall, not across it
      h += `<text x="${tx}" y="${ty}"${turn} font-size="${fs}" text-anchor="middle" dominant-baseline="middle" fill="#5E6B7A">${fmtL(len)}</text>`;
    });
  }
  f.cores.forEach((c, i) => h += exclSVG(c, sw * 1.4, i));
  if (typeof archFloorSVG === 'function') { try { h += archFloorSVG(S, pts, sw); } catch (e) { /* optional */ } }
  FS.cols = pts.length ? areaStats(S).cols : [];
  FS.cols.forEach((c, i) => h += colSVG(c, i));
  if (pts.length) {
    const e = entrancePt(S, pts), r = Math.max(b.w, b.h) / 45;
    h += `<circle cx="${e[0]}" cy="${e[1]}" r="${r}" fill="#1F5FBF"/><text x="${e[0]}" y="${e[1]}" font-size="${r * 1.1}" fill="#fff" text-anchor="middle" dominant-baseline="central" font-weight="700">E</text>`;
  }
  h += `<g id="fSel" style="pointer-events:none"></g><g id="overlay"></g>`;
  svg.innerHTML = h;
  renderFloorOverlay();
  drawFloorSel();
  const st = pts.length ? areaStats(S) : null;
  $('#floorStats').innerHTML = st
    ? `Gross <b>${fmtA(st.gross)}</b> · Exclusions ${fmtA(st.exclTotal)} · Columns ${st.colQty} (${fmtA2(st.colTotal)}) · Usable <b>${fmtA(st.usable)}</b> <span style="color:var(--muted)">(${fmtAalt(st.usable)} · ${Math.round(st.eff * 100)}% efficiency)</span>${isOrtho(pts) ? '' : ' · <span class="pill warn">angled edges</span>'}`
    : 'Draw or trace the floor outline to begin.';
  renderExclList(); renderColList(); renderAreaStmt();
}
function exclSVG(c, sw, i) {
  const t = EXCL[c.type] || EXCL.core, fs = clamp(Math.min(c.w / (t.s.length * 0.62), c.h / 2.2), 0.15, 0.9);
  const cross = c.type === 'lift' || c.type === 'shaft' ? `<path d="M${c.x} ${c.y}L${c.x + c.w} ${c.y + c.h}M${c.x + c.w} ${c.y}L${c.x} ${c.y + c.h}" stroke="${t.k}" stroke-width="${sw * 0.6}" opacity=".5"/>` : '';
  const stairs = c.type === 'stair' ? Array.from({ length: Math.max(0, Math.floor((c.w >= c.h ? c.w : c.h) / 0.3) - 1) }, (_, i) => c.w >= c.h
    ? `<line x1="${c.x + (i + 1) * 0.3}" y1="${c.y}" x2="${c.x + (i + 1) * 0.3}" y2="${c.y + c.h}" stroke="${t.k}" stroke-width="${sw * 0.35}" opacity=".45"/>`
    : `<line x1="${c.x}" y1="${c.y + (i + 1) * 0.3}" x2="${c.x + c.w}" y2="${c.y + (i + 1) * 0.3}" stroke="${t.k}" stroke-width="${sw * 0.35}" opacity=".45"/>`).join('') : '';
  return `<g${i != null ? ` class="bel" data-ex="${i}"` : ''}><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="${t.c}" stroke="${t.k}" stroke-width="${sw}"/>${cross}${stairs}<text x="${c.x + c.w / 2}" y="${c.y + c.h / 2}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" fill="${t.k}" font-weight="700" paint-order="stroke" stroke="${t.c}" stroke-width="${fs * 0.3}">${t.s}</text></g>`;
}
function colSVG(c, i) {
  // in the layout, a wide transparent stroke gives small columns a usable click target
  const da = i != null ? ` class="bel" data-col="${i}" stroke="rgba(0,0,0,0)" stroke-width="0.9"` : '';
  return c.shape === 'circ'
    ? `<circle${da} cx="${c.x}" cy="${c.y}" r="${c.w / 2}" fill="#2B3440"/>`
    : `<rect${da} x="${c.x - c.w / 2}" y="${c.y - c.d / 2}" width="${c.w}" height="${c.d}" fill="#2B3440"/>`;
}
function renderFloorOverlay() {
  const g = $('#floorSvg #overlay'); if (!g) return;
  const sw = (view.floor ? view.floor[2] : 50) / 400, ev = { altKey: tool.alt }; let h = '';
  if (tool.mode === 'outline' && tool.pts.length) {
    const pts = tool.pts.slice(); if (tool.hover) pts.push(orthoPt(tool.hover, ev));
    h += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#1F5FBF" stroke-width="${sw * 2}" stroke-dasharray="${sw * 6} ${sw * 3}"/>`;
    tool.pts.forEach((p, i) => h += `<circle cx="${p[0]}" cy="${p[1]}" r="${sw * (i ? 3 : 5)}" fill="${i ? '#1F5FBF' : '#C0392B'}"/>`);
  }
  if (tool.mode === 'calib') {
    tool.calib.forEach(p => h += `<circle cx="${p[0]}" cy="${p[1]}" r="${sw * 4}" fill="#C0392B"/>`);
    if (tool.calib.length === 1 && tool.hover) h += `<line x1="${tool.calib[0][0]}" y1="${tool.calib[0][1]}" x2="${tool.hover[0]}" y2="${tool.hover[1]}" stroke="#C0392B" stroke-width="${sw * 2}"/>`;
    if (tool.calib.length === 2) h += `<line x1="${tool.calib[0][0]}" y1="${tool.calib[0][1]}" x2="${tool.calib[1][0]}" y2="${tool.calib[1][1]}" stroke="#C0392B" stroke-width="${sw * 2}"/>`;
  }
  if (tool.mode === 'excl' && tool.coreA && tool.hover) {
    const a = tool.coreA, q = snapPt(tool.hover, floorO(), ev);
    h += `<rect x="${Math.min(a[0], q[0])}" y="${Math.min(a[1], q[1])}" width="${Math.abs(q[0] - a[0])}" height="${Math.abs(q[1] - a[1])}" fill="rgba(90,100,110,.2)" stroke="#5E6B7A" stroke-width="${sw * 1.5}"/>`;
  }
  g.innerHTML = h;
}

/* ============================================================
   STEP 2 — profile & benchmarks
   ============================================================ */
$('#region').innerHTML = BENCH.map(b => `<option value="${b.id}">${b.name}</option>`).join('');
$('#styleCards').innerHTML = Object.entries(STYLES).map(([k, s]) => `<button class="style-card" data-style="${k}"><b>${s.label}</b><span>${s.sub}</span></button>`).join('');
$$('#styleCards .style-card').forEach(b => b.onclick = () => { S.profile.style = b.dataset.style; S.profile.sharing = STYLES[b.dataset.style].sharing; invalidate(); renderProfile(); });
$$('#modeSeg button').forEach(b => b.onclick = () => { S.profile.mode = b.dataset.mode; renderProfile(); });
const pInputs = { hc: '#hc', growth: '#growth', cxo: '#cxo', dir: '#dir', mgr: '#mgr', circ: '#circ', aisle: '#aisle', roomDepth: '#roomDepth' };
Object.entries(pInputs).forEach(([k, s]) => $(s).addEventListener('change', e => { if (k === 'hc' && !(num(e.target.value) >= 1)) return; S.profile[k] = Math.max(0, num(e.target.value)); if (k === 'hc') S.profile.hc = Math.max(1, Math.round(S.profile.hc)); invalidate(); renderProfile(); }));
$('#sharing').oninput = e => { S.profile.sharing = +e.target.value; invalidate(); renderProfileLive(); };
$('#region').onchange = e => { const b = BENCH.find(x => x.id === e.target.value); S.profile.region = b.id; S.profile.density = b.typ; [S.profile.deskW, S.profile.deskD] = b.desk; invalidate(); renderProfile(); };
$('#density').onchange = e => { S.profile.density = Math.max(1, fromUA(num(e.target.value))); renderProfile(); };
$('#deskSize').onchange = e => { const [w, d] = e.target.value.split('x').map(Number); S.profile.deskW = w; S.profile.deskD = d; invalidate(); renderProfile(); };
$('#roomTemplates').onchange = e => { if (e.target.checked) S.profile.roomTemplates = true; else delete S.profile.roomTemplates; invalidate(); renderProfile(); };
$('#denseDesks').onchange = e => { if (e.target.checked) S.profile.denseDesks = true; else delete S.profile.denseDesks; invalidate(); renderProfile(); };

function renderProfile() {
  const p = S.profile;
  $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === p.mode));
  Object.entries(pInputs).forEach(([k, s]) => $(s).value = p[k]);
  $$('#styleCards .style-card').forEach(b => b.classList.toggle('on', b.dataset.style === p.style));
  $('#region').value = p.region; $('#density').value = r1(toUA(p.density));
  $('#deskSize').value = `${p.deskW}x${p.deskD}`; $('#denseDesks').checked = !!p.denseDesks; $('#roomTemplates').checked = !!p.roomTemplates;
  $$('.uA').forEach(e => e.textContent = uA());
  renderProfileLive();
  $('#practiceTable').innerHTML = `<tr><th>Metric</th><th>Benchmark</th><th>Notes</th></tr>` + PRACTICES.map(r => `<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td style="color:var(--muted)">${esc(r[2])}</td></tr>`).join('');
}
function renderProfileLive() {
  const p = S.profile, pr = program(S), P = pr.P;
  $('#sharing').value = p.sharing; $('#sharingVal').textContent = p.sharing.toFixed(2);
  const maxHc = Math.floor(pr.usable / p.density);
  const box = $('#areaModeBox');
  if (p.mode === 'area') {
    box.style.display = '';
    box.innerHTML = `At <b>${r1(toUA(p.density))} ${uA()}</b> per person, your usable area of <b>${fmtA(pr.usable)}</b> supports about <b>${maxHc}</b> people.
      <div style="margin-top:8px"><button class="btn sm primary" id="useMax">Use ${maxHc} as headcount</button></div>`;
    $('#useMax').onclick = () => { p.hc = maxHc; p.growth = 0; invalidate(); renderProfile(); };
  } else box.style.display = 'none';
  kpiShow('#profileKpis', [
    ['Planned headcount', P.hc, `incl. ${p.growth}% growth`],
    ['Workstations', P.desks, `${P.open} open-plan staff × ${p.sharing}`],
    ['Private cabins', P.lead, 'CXO + Director + Manager'],
    ['Usable area / person', `${r1(toUA(pr.densityAvail))} ${uA()}`, `available on this floor`]
  ]);
  $('#benchChart').innerHTML = benchSVG(pr, false);
}
function kpiShow(id, list) {   // the figures that changed since the last draw flash once
  const el = $(id), old = el._v; el._v = list.map(k => String(k[1]));
  el.innerHTML = list.map((k, i) => `<div class="kpi"><small>${k[0]}</small><b${old && old[i] !== el._v[i] ? ' class="bump"' : ''}>${k[1]}</b><em>${k[2]}</em></div>`).join('');
}
function benchSVG(pr, both) {
  const box = $(both ? '#benchChart2' : '#benchChart'), W = clamp((box && box.clientWidth) || 640, 330, 1400);   // drawn at the width it is shown, so the text keeps its size
  const rowH = 30, top = both ? 40 : 26, left = W < 480 ? 160 : 200, right = 20, n = BENCH.length, H = top + n * rowH + 30;
  const maxV = 22, x = v => left + (W - left - right) * Math.min(v, maxV) / maxV;
  const fmt = v => S.unit === 'ft' ? Math.round(v * SQFT) : r1(v);
  let h = `<svg viewBox="0 0 ${W} ${H}" font-size="12" font-family="inherit">`;
  for (let v = 0; v <= maxV; v += W < 480 ? 4 : 2) h += `<line x1="${x(v)}" x2="${x(v)}" y1="${top - 6}" y2="${H - 26}" stroke="#EEF1F5"/><text x="${x(v)}" y="${H - 10}" text-anchor="middle" fill="#5E6B7A">${fmt(v)}</text>`;
  h += `<text x="${left - 10}" y="${H - 10}" text-anchor="end" fill="#5E6B7A">${uA()} per person</text>`;   // on the axis row, clear of the marker labels
  BENCH.forEach((b, i) => {
    const y = top + i * rowH, sel = b.id === S.profile.region;
    h += `<text x="${left - 10}" y="${y + 15}" text-anchor="end" fill="${sel ? '#1F5FBF' : '#1B2430'}" font-weight="${sel ? 700 : 400}">${esc(b.name)}</text>`;
    h += `<rect class="b-bar" x="${x(b.lo)}" y="${y + 7}" width="${x(b.hi) - x(b.lo)}" height="12" rx="6" fill="${sel ? '#9DBBEA' : '#D5DCE5'}"/>`;
    h += `<line x1="${x(b.typ)}" x2="${x(b.typ)}" y1="${y + 4}" y2="${y + 22}" stroke="${sel ? '#1F5FBF' : '#5E6B7A'}" stroke-width="2"/>`;
  });
  const mark = (v, col, lab, dy) => { const flip = x(v) > W - 125; return `<g class="b-mark"><line x1="${x(v)}" x2="${x(v)}" y1="${top - 4}" y2="${H - 26}" stroke="${col}" stroke-width="2" stroke-dasharray="4 3"/><text x="${x(v) + (flip ? -4 : 4)}" y="${top - 10 + dy}" text-anchor="${flip ? 'end' : 'start'}" fill="${col}" font-weight="700">${lab} ${fmt(v)}</text></g>`; };
  h += mark(pr.densityAvail, '#1E8E5A', 'Available', 0);
  if (both) h += mark(pr.densityProg, '#C0392B', 'Program', -15);   // its own line above, so the two labels never meet
  return h + '</svg>';
}

/* ============================================================
   STEP 3 — zones
   ============================================================ */
function renderZones() {
  const pr = program(S); let cat = '', h = `<tr><th style="width:34px"></th><th>Area</th><th>Rule of thumb</th><th class="n">Qty</th><th class="n">Seats</th><th class="n">Size each (${uA()})</th><th class="n">Total</th><th></th></tr>`;
  pr.rows.forEach(r => {
    const z = r.z;
    if (z.cat !== cat) { cat = z.cat; h += `<tr class="cat-h"><td colspan="8"><span class="sw" style="background:${CATS[cat].c};border-color:${CATS[cat].s}"></span>${esc(cat)}</td></tr>`; }
    const qtyLabel = z.id === 'Z-01' ? 'desks' : '';
    h += `<tr class="zrow ${r.on ? '' : 'off'}" data-z="${z.id}">
      <td><input type="checkbox" data-k="on" ${r.on ? 'checked' : ''} style="width:auto"></td>
      <td><b>${esc(z.name)}</b> ${r.rec ? '<span class="pill rec">Recommended</span>' : ''}
        <details><summary>${z.prod.length} product lines · ${esc(z.id)}</summary><ul>${z.prod.map(p => `<li>${esc(p)}</li>`).join('')}</ul><div class="prod">${esc(z.spec)}</div></details></td>
      <td style="color:var(--muted);font-size:12.5px">${esc(r.rule)}</td>
      <td class="n"><input type="number" min="0" data-k="qty" value="${r.qty}"> <small>${qtyLabel}</small></td>
      <td class="n">${z.seats ? `<input type="number" min="1" data-k="seats" value="${r.seats}">${z.seatLabel ? `<br><small>${z.seatLabel}</small>` : ''}` : '—'}</td>
      <td class="n"><input type="number" min="1" step="0.5" data-k="unit" value="${r1(toUA(r.unit))}"></td>
      <td class="n"><b>${r.on ? fmtA(r.qty * r.unit) : '—'}</b></td>
      <td>${r.overridden ? '<button class="btn sm" data-k="reset" title="Reset to recommendation">Reset</button>' : ''}</td></tr>`;
  });
  h += `<tr><td></td><td colspan="5"><b>Net program area</b></td><td class="n"><b>${fmtA(pr.net)}</b></td><td></td></tr>`;
  $('#zoneTable').innerHTML = h;
  $$('#zoneTable tr.zrow').forEach(tr => {
    const id = tr.dataset.z, o = S.zones[id];
    tr.querySelectorAll('[data-k]').forEach(inp => {
      const k = inp.dataset.k;
      if (k === 'reset') inp.onclick = () => { o.qty = o.unit = o.seats = null; invalidate(); renderZones(); };
      else if (k === 'on') inp.onchange = () => { o.on = inp.checked; o.touched = true; invalidate(); renderZones(); };
      else inp.onchange = () => {
        const v = num(inp.value);
        if (k === 'unit') o.unit = Math.max(1, fromUA(v));
        else if (k === 'seats') { o.seats = Math.max(1, Math.round(v)); o.unit = null; }
        else o.qty = Math.max(0, Math.round(v));
        o.on = true; o.touched = true; invalidate(); renderZones();
      };
    });
  });
}
const setAll = fn => { ZONES.forEach(z => { const o = S.zones[z.id] || (S.zones[z.id] = {}); fn(o, z); }); invalidate(); renderZones(); };
$('#selRec').onclick = () => { const p = floorPreset(activeFloor(S).kind); setAll((o, z) => { o.touched = false; o.on = null; o.qty = o.unit = o.seats = null; Object.assign(o, p[z.id]); }); };
$('#selAll').onclick = () => setAll(o => { o.touched = true; o.on = true; });
$('#selNone').onclick = () => setAll(o => { o.touched = true; o.on = false; });

/* ============================================================
   STEP 4 — program & fit
   ============================================================ */
function renderProgram() {
  const pr = program(S), P = pr.P, b = BENCH.find(x => x.id === S.profile.region);
  const fitPct = pr.fit * 100, cls = pr.fit <= 0.92 ? 'ok' : pr.fit <= 1.0 ? 'warn' : 'bad';
  const dStat = pr.densityProg < b.lo ? ['warn', 'Denser than benchmark'] : pr.densityProg > b.hi ? ['warn', 'More generous than benchmark'] : ['ok', 'Within benchmark'];
  kpiShow('#fitKpis', [
    ['Required (gross)', fmtA(pr.gross), `net ${fmtA(pr.net)} + ${S.profile.circ}% circulation`],
    ['Usable available', fmtA(pr.usable), fmtAalt(pr.usable)],
    ['Space utilisation', `${Math.round(fitPct)}%`, `<span class="pill ${cls}">${cls === 'ok' ? 'Fits' : cls === 'warn' ? 'Tight' : 'Over capacity'}</span>`],
    ['Program per person', `${r1(toUA(pr.densityProg))} ${uA()}`, `<span class="pill ${dStat[0]}">${dStat[1]}</span>`],
    ['Meeting seats / 100 ppl', Math.round(pr.meetSeats / P.hc * 100), 'enclosed rooms'],
    ['Collab : focus', `${Math.round(pr.collabArea / (pr.collabArea + pr.focusArea || 1) * 100)} : ${Math.round(pr.focusArea / (pr.collabArea + pr.focusArea || 1) * 100)}`, 'share of area']
  ]);

  let cat = '', h = `<tr><th>Zone</th><th class="n">Qty</th><th class="n">Size each</th><th class="n">Net area</th><th class="n">% of net</th></tr>`;
  pr.rows.filter(r => r.on).forEach(r => {
    if (r.z.cat !== cat) { cat = r.z.cat; h += `<tr class="cat-h"><td colspan="5"><span class="sw" style="background:${CATS[cat].c};border-color:${CATS[cat].s}"></span>${esc(cat)}</td></tr>`; }
    h += `<tr><td>${esc(r.z.name)}${r.seats ? ` <small style="color:var(--muted)">(${r.seats} ${r.z.seatLabel || 'seats'})</small>` : ''}</td><td class="n">${r.qty}</td><td class="n">${fmtA(r.unit)}</td><td class="n">${fmtA(r.area)}</td><td class="n">${(r.area / pr.net * 100).toFixed(1)}%</td></tr>`;
  });
  h += `<tr><td><b>Net program</b></td><td></td><td></td><td class="n"><b>${fmtA(pr.net)}</b></td><td class="n">100%</td></tr>
        <tr><td>Circulation (${S.profile.circ}%)</td><td></td><td></td><td class="n">${fmtA(pr.circ)}</td><td></td></tr>
        <tr><td><b>Gross required</b></td><td></td><td></td><td class="n"><b>${fmtA(pr.gross)}</b></td><td></td></tr>
        <tr class="cat-h"><td colspan="5">Floor plate</td></tr>
        <tr><td>Gross floor area</td><td></td><td></td><td class="n">${fmtA(pr.area.gross)}</td><td></td></tr>
        <tr><td>Less exclusions (lifts, lobby, stairs, washrooms, shafts, critical rooms)</td><td class="n">${S.floor.cores.length}</td><td></td><td class="n">− ${fmtA(pr.area.exclTotal)}</td><td></td></tr>
        <tr><td>Less structural columns</td><td class="n">${pr.area.colQty}</td><td></td><td class="n">− ${fmtA2(pr.area.colTotal)}</td><td></td></tr>
        <tr><td>Usable floor area <small style="color:var(--muted)">(${Math.round(pr.area.eff * 100)}% efficiency)</small></td><td></td><td></td><td class="n">${fmtA(pr.usable)}</td><td></td></tr>
        <tr><td><b>${pr.usable >= pr.gross ? 'Surplus' : 'Shortfall'}</b></td><td></td><td></td><td class="n"><b style="color:${pr.usable >= pr.gross ? 'var(--ok)' : 'var(--bad)'}">${fmtA(Math.abs(pr.usable - pr.gross))}</b></td><td></td></tr>`;
  $('#progTable').innerHTML = h;

  const col = { ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)' }[cls];
  const tips = [];
  if (pr.fit > 1) {
    const over = pr.gross - pr.usable;
    tips.push(`Reduce about <b>${fmtA(over)}</b> to fit.`);
    if (S.profile.sharing > 0.6) tips.push(`Lower desk sharing from ${S.profile.sharing} to ${Math.max(0.5, S.profile.sharing - 0.1).toFixed(2)} (saves ≈ ${fmtA(P.open * 0.1 * P.deskModule)}).`);
    tips.push(`At your target of ${r1(toUA(S.profile.density))} ${uA()}/person this floor supports ≈ <b>${Math.floor(pr.usable / S.profile.density)}</b> people.`);
    tips.push('Drop or downsize optional zones (recreation, training, work lounge) in step 3.');
  } else if (pr.fit < 0.8) tips.push(`About <b>${fmtA(pr.usable - pr.gross)}</b> is unallocated — the layout will mark it as Flex / Expansion, or you can add headcount or amenities.`);
  else tips.push('Good balance between program and available area.');
  $('#fitBox').innerHTML = `<div style="display:flex;justify-content:space-between"><span>Utilisation</span><b>${Math.round(fitPct)}%</b></div>
    <div class="fitbar"><i style="width:${Math.min(100, fitPct)}%;background:${col}"></i></div>
    <ul style="padding-left:18px;margin:8px 0 0">${tips.map(t => `<li>${t}</li>`).join('')}</ul>`;
  $('#benchChart2').innerHTML = benchSVG(pr, true);
}

/* ============================================================
   STEP 5 — plan
   ============================================================ */
function zoneColor(z) { return z.cat ? CATS[z.cat] : { c: '#F3F4F6', s: '#9AA3AD' }; }
function planSVGString(plan, opt) {
  opt = opt || {};
  if (opt.detail && typeof detailPlanSVG === 'function') { try { return detailPlanSVG(S.floor.annot ? { ...plan, annot: S.floor.annot } : plan, opt); } catch (e) { console.warn('Detailed drawing skipped:', e); } }
  const b = plan.bb, fsBase = Math.max(b.w, b.h) / 90;
  let h = `<defs><pattern id="hatchP" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.6" height="0.6" fill="#E3E6EA"/><line x1="0" y1="0" x2="0" y2="0.6" stroke="#9AA3AD" stroke-width="0.08"/></pattern>
    <pattern id="spareP" width="0.8" height="0.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.8" height="0.8" fill="#FAFAFA"/><line x1="0" y1="0" x2="0" y2="0.8" stroke="#E0E3E7" stroke-width="0.1"/></pattern></defs>`;
  h += `<polygon points="${plan.pts.map(p => p.join(',')).join(' ')}" fill="#FFFFFF" stroke="none"/>`;
  plan.corridors.forEach(c => h += `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="#F4F5F7"/>`);
  plan.zones.forEach((z, i) => {
    const r = z.rect, col = zoneColor(z);
    if (z.zid === 'SPARE') { h += `<rect data-i="${i}" data-z="${i}" class="zone" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="url(#spareP)" stroke="#C9CED6" stroke-width="0.04" stroke-dasharray="0.3 0.2"/>`; return; }
    h += `<rect data-i="${i}" data-z="${i}" class="zone" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${col.c}" fill-opacity="${z.enclosed ? 0.85 : 0.55}" stroke="${z.enclosed ? '#2B3440' : col.s}" stroke-width="${z.enclosed ? 0.12 : 0.05}" ${z.enclosed ? '' : 'stroke-dasharray="0.35 0.2"'} style="cursor:pointer"/>`;
  });
  h += opt.grid || '';
  if (opt.furn !== false) {
    plan.zones.forEach((z, zi) => (z.furn || []).forEach((f, fi) => {
      const da = `class="furn" data-z="${zi}" data-f="${fi}"`;
      if (f.sh === 'c') h += `<circle ${da} cx="${f.cx.toFixed(3)}" cy="${f.cy.toFixed(3)}" r="${f.r}" fill="#fff" stroke="#59636E" stroke-width="0.025"/>`;
      else h += `<rect ${da} x="${f.x.toFixed(3)}" y="${f.y.toFixed(3)}" width="${f.w.toFixed(3)}" height="${f.h.toFixed(3)}" ${f.sh === 'rr' ? `rx="${Math.min(f.w, f.h) / 2}"` : ''} fill="${/pod/.test(f.t) ? '#E8EEF7' : f.t === 'screen' ? '#59636E' : '#fff'}" stroke="#59636E" stroke-width="0.025"/>`;
    }));
  }
  plan.cores.forEach((c, i) => h += exclSVG(c, 0.12, i));
  (plan.cols || []).forEach((c, i) => h += colSVG(c, i));
  h += `<polygon points="${plan.pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#1B2430" stroke-width="0.3"/>`;
  if (plan.floorKind) h += floorSVG(plan);
  if (plan.arch && typeof archSVG === 'function') { try { h += archSVG(plan, opt); } catch (e) { /* drawing the architectural layer is optional */ } }
  if (opt.labels !== false) {
    plan.zones.forEach((z, zi) => {
      const r = z.rect, fs = clamp(Math.min(r.w, r.h) / 6, 0.22, fsBase * 0.9);
      const a = r.w * r.h, sub = z.zid === 'Z-01' ? `${z.placedN} desks · ${fmtA(a)}` : z.zid === 'SPARE' ? fmtA(a) : (z.seats && ['Z-06', 'Z-07', 'Z-08', 'Z-12', 'Z-13'].includes(z.zid) ? `${z.placedN} seats · ${fmtA(a)}` : fmtA(a));
      const rot = r.h > r.w * 1.6 && r.w < 4 ? `transform="rotate(-90 ${r.x + r.w / 2} ${r.y + r.h / 2})"` : '';
      h += `<g data-z="${zi}" data-lbl="1" style="pointer-events:none"><g ${rot}><text x="${r.x + r.w / 2}" y="${r.y + r.h / 2 - fs * 0.15}" font-size="${fs}" text-anchor="middle" font-weight="700" fill="#1B2430" paint-order="stroke" stroke="#fff" stroke-width="${fs * 0.25}">${esc(z.label)}</text>
        <text x="${r.x + r.w / 2}" y="${r.y + r.h / 2 + fs * 1.0}" font-size="${fs * 0.8}" text-anchor="middle" fill="#3A4552" paint-order="stroke" stroke="#fff" stroke-width="${fs * 0.2}">${sub}</text></g></g>`;
    });
  }
  if (plan.floorKind === 'terrace') return h;                 // no entrance to mark
  const er = Math.max(b.w, b.h) / 60, e = typeof archEntranceMark === 'function' ? archEntranceMark(plan, er) : plan.ent;
  h += `<circle cx="${e[0]}" cy="${e[1]}" r="${er}" fill="#1F5FBF" style="pointer-events:none"/><text x="${e[0]}" y="${e[1]}" font-size="${er * 1.1}" fill="#fff" text-anchor="middle" dominant-baseline="central" font-weight="700" style="pointer-events:none">E</text>`;
  return h;
}
function deskShort(plan) {                                  // the headcount does not fit: how far off it is, and what would close the gap
  const P = plan.prog.P, part = plan.desksPlaced / plan.desksReq, people = Math.floor((P.hc || 0) * part);
  return `${plan.desksPlaced} of ${plan.desksReq} desks fit. To fit everyone: ${people >= 1 ? `plan for about ${people} people, ` : 'plan for fewer people, '}raise desk sharing or choose a smaller desk in Step 2, switch off optional areas in Step 3, or enlarge the floor in Step 1.`;
}
function renderPlan() {
  if (layoutHidden()) { if (S.step === 5) showInputs(); return; }
  hideInputs();
  if (!PLAN) { PLAN = buildPlan(S); PLAN.sig = planSig(); }
  if (typeof archRefresh === 'function') { try { archRefresh(PLAN, S); } catch (e) { console.warn('Architectural checks skipped:', e); } }
  const svg = $('#planSvg'), plan = PLAN;
  if (!view.plan) view.plan = fitVB(floorBox(plan));
  applyVB(svg, 'plan');
  svg.setAttribute('font-family', 'Segoe UI, Arial, sans-serif');
  svg.innerHTML = planSVGString(plan, { ...showF, grid: gridSVG(plan.bb, S.grid) }) + '<g id="selLayer" style="pointer-events:none"></g>';
  if (!ED.on) svg.querySelectorAll('rect.zone').forEach(el => el.addEventListener('click', () => { const z = plan.zones[+el.dataset.i]; if (z.zid !== 'SPARE') showZone(z); }));
  drawSel(); if (typeof dtuPreview === 'function') dtuPreview();
  const pr = plan.prog;
  const seatsMeet = plan.zones.filter(z => ['Z-06', 'Z-07', 'Z-08', 'Z-09'].includes(z.zid)).reduce((s, z) => s + (z.placedN || 0), 0);
  $('#planStats').innerHTML = `<b>${plan.desksPlaced}</b> / ${plan.desksReq} desks · <b>${plan.zones.filter(z => z.enclosed).length}</b> rooms · ${seatsMeet} meeting seats · ${pr.P.hc} people`;
  const short = plan.desksReq > plan.desksPlaced, notes = short ? [deskShort(plan), ...plan.warnings.filter(w => !/^Only \d+ of \d+ workstations fit/.test(w))] : plan.warnings;
  $('#planWarn').innerHTML = notes.length ? `<b>Notes</b><ul style="margin:6px 0 0;padding:0">${notes.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '';
  const used = [...new Set(plan.zones.map(z => z.cat).filter(Boolean))];
  $('#legend').innerHTML = used.map(c => `<span><span class="sw" style="background:${CATS[c].c};border-color:${CATS[c].s}"></span>${esc(c)}</span>`).join('') + [...new Set(plan.cores.map(c => EXCL[c.type] ? c.type : 'core'))].map(t => `<span><span class="sw" style="background:${EXCL[t].c};border-color:${EXCL[t].k}"></span>${esc(EXCL[t].n)}</span>`).join('') + (plan.cols.length ? `<span><span class="sw" style="background:#2B3440"></span>Column (${plan.cols.length})</span>` : '') + `<span><span class="sw" style="background:#F4F5F7"></span>Corridor</span>`;
  const items = boq(plan);
  let cur = '', h = '<table class="t"><tr><th>Product</th><th class="n">Qty</th></tr>';
  items.forEach(i => {
    if (i.zid !== cur) { cur = i.zid; const z = ZONES.find(x => x.id === cur); h += `<tr class="cat-h"><td colspan="2">${esc((z || BOQ_OTHER).name)}</td></tr>`; }
    h += `<tr><td>${esc(i.name)}<br><small style="color:var(--muted)">${i.dims} mm</small></td><td class="n">${i.qty}</td></tr>`;
  });
  $('#boqBox').innerHTML = h + '</table>';
  $('#edUndo').disabled = !ED.undo.length; $('#edRedo').disabled = !(ED.undo.redo || []).length;
  floorCheckSoon();
  if (typeof renderOptions === 'function') { try { renderOptions(); } catch (e) { console.warn('Layout options skipped:', e); } }
  if (!ED.sel && !(ED.on && (ED.bsel || selDoor()))) $('#zoneInfo').innerHTML = `<p class="hint" style="margin:0">${ED.on ? 'Click a room, a door, a piece of furniture, a column or a lift / stair / washroom to select it. Drag to move it. Its actions appear next to it on the plan.' : 'Click any zone on the plan to see its furniture and specification. Use <b>Edit layout</b> to move rooms and furniture.'}</p>`;
}
function showZone(z) {
  sideTab('inspect');
  const zd = ZONES.find(x => x.id === z.zid); if (!zd) return;
  const counts = {}; (z.furn || []).forEach(f => counts[f.t] = (counts[f.t] || 0) + 1);
  $('#zoneInfo').innerHTML = `<h3><span class="sw" style="background:${CATS[zd.cat].c};border-color:${CATS[zd.cat].s}"></span>${esc(z.label)}</h3>
    <p class="hint">${esc(zd.name)} · ${fmtL(z.rect.w)} × ${fmtL(z.rect.h)} · ${fmtA(z.rect.w * z.rect.h)} · ${z.enclosed ? 'Enclosed' : 'Open'}</p>
    <table class="t">${Object.entries(counts).map(([t, n]) => `<tr><td>${esc(FURN[t]?.n || t)}</td><td class="n">${n}</td></tr>`).join('')}</table>
    <p class="hint" style="margin-top:10px">${esc(zd.spec)}</p>`;
}
$('#tglFurn').onclick = e => { showF.furn = !showF.furn; e.currentTarget.classList.toggle('on', showF.furn); renderPlan(); };
$('#tglLabels').onclick = e => { showF.labels = !showF.labels; e.currentTarget.classList.toggle('on', showF.labels); renderPlan(); };
$('#regen').onclick = e => {
  const b = e.currentTarget;
  if (PLAN && PLAN.edited && !b.dataset.arm) { b.dataset.arm = '1'; btnText(b, 'Click again to discard edits'); setTimeout(() => { delete b.dataset.arm; btnText(b, 'Regenerate'); }, 3500); return; }
  delete b.dataset.arm; btnText(b, 'Regenerate');
  PLAN = buildPlan(S); PLAN.sig = planSig(); ED.sel = null; ED.bsel = ED.dsel = null; ED.undo = []; renderPlan();
};

/* ---------- layout editing: select, drag, rotate, duplicate, delete, undo ---------- */
const ED = { on: true, sel: null, bsel: null, dsel: null, undo: [], drag: null, tool: null };   // editing is on by default
function planSig() { const a = [{ ...S.floor, trace: { ...S.floor.trace, img: null }, plate: undefined }, S.profile, S.zones]; if (S.arch) a.push(S.arch); return JSON.stringify(a); }
const edSnap = v => Math.round(v * 20) / 20;                  // sizes of new areas; positions use the grid
/* The redo list hangs on the undo list, so replacing or swapping ED.undo (new layout, other floor) takes it along. ED.cut = the redo list the last pushUndo() cleared. */
function pushUndo() {
  ED.cut = ED.undo.redo; ED.undo.redo = []; ED.undo.push(edState());
  if (ED.undo.length > 40) ED.undo.shift();
}
function edDrop() { ED.undo.pop(); ED.undo.redo = ED.cut || []; }   // the edit was refused before it changed anything
function edState() {
  const p = PLAN;
  return JSON.stringify({ zones: p.zones, pts: p.pts, cores: p.cores, cols: p.cols, corridors: p.corridors, ent: p.ent, bb: p.bb, rot: p.rot, edited: p.edited, desksPlaced: p.desksPlaced, layoutRot: S.layoutRot || 0, arch: p.arch || null, warnings: p.warnings, archLines: p.archLines || [], variant: p.variant, entrances: (S.arch && S.arch.entrances) || null, option: (S.arch && S.arch.variant) || null });
}
function edUndo(refused) {                                   // refused = true: roll back a rejected edit, nothing to redo
  const s = ED.undo.pop(); if (!s) { toast('Nothing to undo.'); return; }
  if (refused === true) ED.undo.redo = ED.cut || []; else (ED.undo.redo = ED.undo.redo || []).push(edState());
  edRestore(s);
}
function edRedo() {
  const s = (ED.undo.redo || []).pop(); if (!s) { toast('Nothing to redo.'); return; }
  ED.undo.push(edState()); edRestore(s);
}
function edRestore(s) {
  const d = JSON.parse(s); S.layoutRot = d.layoutRot; delete d.layoutRot;
  const { entrances, option } = d, cur = S.arch || {}; delete d.entrances; delete d.option;   // the option in use and its entrance live in S.arch, so they are undone with the plan
  Object.assign(PLAN, d);
  if (JSON.stringify(entrances) !== JSON.stringify(cur.entrances || null) || option !== (cur.variant || null)) {
    setEntrances(entrances); if (option !== (cur.variant || null)) { S.arch = { ...(S.arch || {}), variant: option }; if (!option) delete S.arch.variant; }
    PLAN.sig = planSig();
  }
  if (ED.sel && (!PLAN.zones[ED.sel.z] || (ED.sel.f && ED.sel.f.some(i => !(PLAN.zones[ED.sel.z].furn || [])[i])))) ED.sel = null;
  ED.bsel = ED.dsel = null;
  renderPlan();
}
function selItems() {
  const s = ED.sel; if (!s) return [];
  const z = PLAN.zones[s.z]; if (!z) return [];
  return s.f ? s.f.map(i => z.furn[i]).filter(Boolean) : null;
}
function selBox() {
  const s = ED.sel; if (!s || !PLAN.zones[s.z]) return null;
  const z = PLAN.zones[s.z];
  return s.f ? unionBox(selItems().map(itemBox)) : { ...z.rect };
}
function groupOf(z, fi) {
  const g = z.furn[fi] && z.furn[fi].grp;
  return g ? z.furn.map((f, i) => f.grp === g ? i : -1).filter(i => i >= 0) : [fi];
}
function selClash(b, zi) {
  if (!b) return '';
  const zc = zoneClash(b, zi); if (zc) return zc;
  const inside = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].every(p => pip(p, PLAN.pts) || onEdge(p, PLAN.pts, 0.02));
  if (!inside) return 'Outside the floor outline';
  const ex = PLAN.cores.find(c => rectsOverlap(c, b, -0.02));
  if (ex) return `Overlaps ${(EXCL[ex.type] || EXCL.core).n.toLowerCase()}`;
  if ((PLAN.cols || []).some(c => rectsOverlap(colRect(c), b, -0.02))) return 'Overlaps a structural column';
  return '';
}
// only meaningful for whole areas; flex / expansion space may be built over
function zoneClash(b, zi) {
  if (zi == null) return '';
  const o = PLAN.zones.find((z, i) => i !== zi && z.zid !== 'SPARE' && rectsOverlap(z.rect, b, -0.05));
  return o ? `Overlaps ${o.label}` : '';
}
/* building elements (columns, exclusions) selected in the layout */
function bselBox() {
  const s = ED.bsel; if (!s) return null;
  if (s.kind === 'col') { const c = PLAN.cols[s.i]; return c ? colRect(c) : null; }
  const c = PLAN.cores[s.i]; return c ? { x: c.x, y: c.y, w: c.w, h: c.h } : null;
}
function bselName() {
  const s = ED.bsel; if (!s) return '';
  if (s.kind === 'col') { const c = PLAN.cols[s.i]; return `column ${c.tag || ''}`.trim(); }
  return (EXCL[PLAN.cores[s.i].type] || EXCL.core).n.toLowerCase();
}
function delLabel() {
  if (ED.bsel) return `Remove ${bselName()}`;
  const s = ED.sel; if (!s) return '';
  const z = PLAN.zones[s.z];
  if (!s.f) return `Remove ${z.label}`;
  if (s.f.length === 1) return `Remove ${(FURN[z.furn[s.f[0]].t] || { n: 'item' }).n.replace(/\s*\(.*\)\s*$/, '').toLowerCase()}`;
  const its = selItems(); return its.some(f => f.t === 'desk') && its.length <= 4 ? 'Remove workstation' : `Remove ${s.f.length} items`;
}
function positionDel() {
  const btn = $('#selDel'); if (!btn) return;
  const b = ED.on && !ED.drag ? (ED.bsel ? bselBox() : selBox()) : null;
  if (!b || S.step !== 5) { btn.hidden = true; return; }
  const svg = $('#planSvg'), m = svg.getScreenCTM(), wrap = svg.parentElement.getBoundingClientRect();
  if (!m) { btn.hidden = true; return; }
  const at = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); }, q = at(b.x + b.w, b.y), q2 = at(b.x + b.w, b.y + b.h);
  $('#edRot').hidden = $('#edDup').hidden = !!ED.bsel; $('#edDel').title = delLabel() + ' (Del)'; btn.hidden = false;
  const bw = btn.offsetWidth, bh = btn.offsetHeight, over = q.y - wrap.top - bh - 14, under = q2.y - wrap.top + 14;   // above the object, below it when there is no room
  btn.style.left = clamp(q.x - wrap.left - bw + 6, 6, Math.max(6, wrap.width - bw - 6)) + 'px';
  btn.style.top = (over >= 6 ? over : under + bh + 6 <= wrap.height ? under : clamp(over, 6, wrap.height - bh - 6)) + 'px';
}
function drawSel() {
  const layer = $('#planSvg #selLayer'); if (!layer) return;
  const b = ED.on ? selBox() : null, hint = $('#edHint'), key = ED.on && (ED.sel || ED.bsel || ED.dsel) ? JSON.stringify([ED.sel, ED.bsel, ED.dsel]) : '';
  if (key !== ED.shown) { ED.shown = key; if (key) sideTab('inspect'); }   // something new was selected
  if (ED.on && ED.bsel && bselBox()) {
    const r = bselBox(), pad = 0.15;
    layer.removeAttribute('transform');
    layer.innerHTML = `<rect x="${r.x - pad}" y="${r.y - pad}" width="${r.w + 2 * pad}" height="${r.h + 2 * pad}" fill="#C0392B" fill-opacity=".08" stroke="#C0392B" stroke-width="0.08" stroke-dasharray="0.3 0.18"/>`;
    hint.classList.remove('bad'); hint.textContent = `Selected ${bselName()} · ${fmtL(r.w)} × ${fmtL(r.h)} · press Del to remove`;
    $('#zoneInfo').innerHTML = `<h3>${esc(bselName().replace(/^./, c => c.toUpperCase()))}</h3>
      <p class="hint">Building element. Removing it changes this layout only; the floor plate in Step 1 and its area statement stay as they are.</p>
      <button class="btn sm" id="bselRemove" style="color:var(--bad)">× ${esc(delLabel())}</button>`;
    $('#bselRemove').onclick = edDelete;
    if (ED.bsel.kind === 'ex' && PLAN.cores[ED.bsel.i].type === 'shaft') { const i = ED.bsel.i; drawingField('Shaft service', { '': 'By neighbouring room', plumbing: 'Plumbing', hvac: 'HVAC', electrical: 'Electrical', fire: 'Fire', telecom: 'Telecom', exhaust: 'Exhaust' }, PLAN.cores[i].service || '', v => { PLAN.cores = PLAN.cores.map((c, j) => { if (j !== i) return c; const o = { ...c, service: v }; if (!v) delete o.service; return o; }); }); }
    positionDel(); return;
  }
  const dr = ED.on && !b ? selDoor() : null; if (!dr) ED.dshown = null;
  if (dr) {
    const w = 0.35, hz = dr.axis === 'h', x = Math.min(dr.x1, dr.x2) - (hz ? 0.1 : w), y = Math.min(dr.y1, dr.y2) - (hz ? w : 0.1);
    layer.removeAttribute('transform');
    layer.innerHTML = `<rect x="${x}" y="${y}" width="${hz ? dr.w + 0.2 : 2 * w}" height="${hz ? 2 * w : dr.w + 0.2}" fill="#1F5FBF" fill-opacity=".12" stroke="#1F5FBF" stroke-width="0.08"/>`;
    hint.classList.remove('bad'); hint.textContent = `${doorName(dr)} · ${ENTRANCE_SIDES[dr.wallEdge]} wall · ${fmtL(dr.w)} wide`;
    if (isEntDoor(dr)) { entProps(dr); if (typeof detailDoorFields === 'function') detailDoorFields(dr); } else { doorProps(dr); if (typeof detailDoorFields === 'function') detailDoorFields(dr); if (dr.kind !== 'opening') drawingField('Fire rating (provisional)', { '': 'Default', 0: 'Not fire-rated', 30: '30 minutes', 60: '60 minutes', 90: '90 minutes', 120: '120 minutes' }, dr.fireRating ?? '', v => { if (v === '') delete dr.fireRating; else dr.fireRating = +v; }, dr.isLocked); }
    if (ED.dshown !== ED.dsel) {                             // first time this door is shown: bring its controls into view in the side panel
      ED.dshown = ED.dsel; const c = $('#zoneInfo'), sc = c.closest('.side-scroll');
      if (sc && sc.scrollHeight > sc.clientHeight) { const a = c.getBoundingClientRect(), b = sc.getBoundingClientRect(); if (a.top < b.top || a.top + 120 > b.bottom || a.bottom > b.bottom) sc.scrollTop += a.top - b.top; }
    }
    positionDel(); return;
  }
  if (!b) { layer.innerHTML = ''; if (ED.tool !== 'add') { hint.textContent = ''; hint.classList.remove('bad'); } positionDel(); return; }
  setTimeout(positionDel, 0);
  const bad = selClash(b, ED.sel.f ? null : ED.sel.z), pad = 0.12, col = bad ? '#C0392B' : '#1F5FBF';
  layer.removeAttribute('transform');
  layer.innerHTML = `<rect x="${b.x - pad}" y="${b.y - pad}" width="${b.w + 2 * pad}" height="${b.h + 2 * pad}" fill="${col}" fill-opacity=".06" stroke="${col}" stroke-width="0.08" stroke-dasharray="0.3 0.18"/>`;
  if (!ED.sel.f) {   // resize handles on the corners and edge midpoints
    const hs = clamp((view.plan ? view.plan[2] : 50) / 110, 0.25, 1.2), xs = { w: b.x, c: b.x + b.w / 2, e: b.x + b.w }, ys = { n: b.y, c: b.y + b.h / 2, s: b.y + b.h };
    const cur = { nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw', n: 'ns', s: 'ns', w: 'ew', e: 'ew' };
    layer.innerHTML += Object.keys(cur).map(h => {
      const x = xs[h.includes('w') ? 'w' : h.includes('e') ? 'e' : 'c'], y = ys[h.includes('n') ? 'n' : h.includes('s') ? 's' : 'c'];
      return `<rect data-h="${h}" x="${x - hs / 2}" y="${y - hs / 2}" width="${hs}" height="${hs}" fill="#fff" stroke="${col}" stroke-width="${hs / 6}" style="pointer-events:all;cursor:${cur[h]}-resize"/>`;
    }).join('');
  }
  const z = PLAN.zones[ED.sel.z], o = PLAN.bb;
  const what = ED.sel.f ? `${ED.sel.f.length} item${ED.sel.f.length > 1 ? 's' : ''} in ${z.label}` : z.label;
  hint.textContent = `${what} · X ${fmtL(b.x - o.x)} · Y ${fmtL(b.y - o.y)} · ${fmtL(b.w)} × ${fmtL(b.h)}${bad ? ' · ' + bad : ''}`;
  hint.classList.toggle('bad', !!bad);
  if (!ED.sel.f) { zoneProps(z, ED.sel.z); if (z.enclosed) drawingField('Partition type', { '': 'Default', light: 'Lightweight', block: 'Blockwork', double: 'Double blockwork', glass: 'Glazed' }, z.wallType || '', v => { if (v) z.wallType = v; else delete z.wallType; }); if (typeof detailRoomFields === 'function') detailRoomFields(z); }
  else if (ED.sel.f) {
    const counts = {}; selItems().forEach(f => counts[f.t] = (counts[f.t] || 0) + 1);
    $('#zoneInfo').innerHTML = `<h3>Selected furniture</h3><p class="hint" style="margin:0">In ${esc(z.label)}.${ED.sel.f.length > 1 ? ' Click the selection again to pick a single item.' : ''}</p>
      <div class="props">${[['zpX', 'X', b.x - o.x], ['zpY', 'Y', b.y - o.y], ['zpW', 'Width', b.w], ['zpD', 'Depth', b.h]].map(([id, n, m], i) => `<label>${n} (${uL()})<input id="${id}" type="number" step="${fieldStep()}" value="${r1(toU(m) * 100) / 100}"${i > 1 ? ' readonly title="Set by the product"' : ''}></label>`).join('')}</div><table class="t">${Object.entries(counts).map(([t, n]) => `<tr><td>${esc(FURN[t]?.n || t)}</td><td class="n">${n}</td></tr>`).join('')}</table>
      <button class="btn sm" id="selRemove2" style="margin-top:10px;color:var(--bad)">× ${esc(delLabel())}</button>`;
    $('#selRemove2').onclick = edDelete;
    const mv = (e, ax) => { if (e.target.value.trim() === '') { renderPlan(); return; } const m = fromU(num(e.target.value)) - (ax ? b.y - o.y : b.x - o.x); pushUndo(); moveSel(...snapAxis(b, ax ? 0 : m, ax ? m : 0, o)); renderPlan(); };
    $('#zpX').onchange = e => mv(e, 0); $('#zpY').onchange = e => mv(e, 1);
  }
}
/* a property that only changes how the detailed drawing shows something; kept with the layout and undoable */
function drawingField(label, opts, cur, apply, locked) {
  if (typeof detailPlanSVG !== 'function') return;
  const d = document.createElement('div'); d.className = 'props'; d.style.marginTop = '8px';
  d.innerHTML = `<label class="full">${label}<select data-drawing ${locked ? 'disabled' : ''}>${Object.entries(opts).sort((a, b) => (a[0] !== '') - (b[0] !== '')).map(([k, n]) => `<option value="${k}" ${k === String(cur) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  $('#zoneInfo').append(d); d.querySelector('select').onchange = e => { pushUndo(); apply(e.target.value); PLAN.edited = true; renderPlan(); };
}
function moveSel(dx, dy) {
  const s = ED.sel, z = PLAN.zones[s.z];
  const mv = f => f.sh === 'c' ? { ...f, cx: f.cx + dx, cy: f.cy + dy } : { ...f, x: f.x + dx, y: f.y + dy };
  if (s.f) s.f.forEach(i => z.furn[i] = mv(z.furn[i]));
  else { z.rect = { ...z.rect, x: z.rect.x + dx, y: z.rect.y + dy }; z.furn = (z.furn || []).map(mv); }
  z.edited = PLAN.edited = true;
}
function edRotate() {
  if (!ED.sel) { toast('Select a room or furniture first.'); return; }
  pushUndo();
  const s = ED.sel, z = PLAN.zones[s.z], b = selBox(), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  if (s.f) { const r = rotItems(s.f.map(i => z.furn[i]), cx, cy); s.f.forEach((i, k) => z.furn[i] = r[k]); }
  else { z.rect = rotItems([{ ...z.rect }], cx, cy)[0]; z.furn = rotItems(z.furn || [], cx, cy); if (z.hz != null) z.hz = !z.hz; }
  z.edited = PLAN.edited = true; renderPlan();
}
function edDelete() {
  if (ED.bsel) {
    const s = ED.bsel, name = bselName(); pushUndo();
    if (s.kind === 'col') PLAN.cols.splice(s.i, 1); else PLAN.cores.splice(s.i, 1);
    PLAN.edited = true; ED.bsel = ED.dsel = null; renderPlan();
    toast(`Removed ${name} from the layout. Undo with Ctrl+Z.`); return;
  }
  if (!ED.sel && selDoor()) { toast('Every room needs a door, so doors are edited rather than removed. For an open doorway, change its type.'); return; }
  if (!ED.sel) { toast('Select something on the plan first.'); return; }
  const what = delLabel().replace(/^Remove /, '');
  setTimeout(() => toast(`Removed ${what}. Undo with Ctrl+Z.`), 0);
  pushUndo();
  const s = ED.sel, z = PLAN.zones[s.z];
  if (s.f) { const del = new Set(s.f); z.furn = z.furn.filter((f, i) => !del.has(i)); z.edited = true; }
  else PLAN.zones.splice(s.z, 1);
  PLAN.edited = true; ED.sel = null; recountPlan(PLAN); renderPlan();
}
function edDuplicate() {
  if (!ED.sel) { toast('Select a room or furniture first.'); return; }
  pushUndo();
  const s = ED.sel, z = PLAN.zones[s.z], off = 0.6, g = 'd' + Date.now();
  const cp = f => { const c = JSON.parse(JSON.stringify(f)); if (c.sh === 'c') { c.cx += off; c.cy += off; } else { c.x += off; c.y += off; } if (c.grp) c.grp = g + c.grp; return c; };
  if (s.f) { const n0 = z.furn.length; s.f.forEach(i => z.furn.push(cp(z.furn[i]))); ED.sel = { z: s.z, f: s.f.map((_, k) => n0 + k) }; z.edited = true; }
  else {
    const nz = JSON.parse(JSON.stringify(z)); nz.rect.x += 1; nz.rect.y += 1; nz.furn = (nz.furn || []).map(f => { if (f.sh === 'c') { f.cx += 1; f.cy += 1; } else { f.x += 1; f.y += 1; } return f; });
    nz.label = z.label + ' (copy)'; nz.edited = true; PLAN.zones.push(nz); ED.sel = { z: PLAN.zones.length - 1, f: null };
  }
  PLAN.edited = true; recountPlan(PLAN); renderPlan();
}
function syncEditUI() {
  const b = $('#edMode'), on = ED.on;
  btnText(b, on ? 'Lock layout' : 'Edit layout');
  b.title = on ? 'Lock the layout so clicks only pan and show details (E)' : 'Unlock to select, drag, add and remove objects (E)';
  b.classList.toggle('primary', !on);
  $('#editBar').classList.toggle('editing', on); $('#planSvg').classList.toggle('editing', on);
}
function setEdit(on) {
  ED.on = on; if (!on) { ED.sel = null; ED.bsel = ED.dsel = null; if (ED.tool) setAddTool(false); }
  syncEditUI();
  renderPlan();
}
function rotateLayout(dir) {
  pushUndo(); rotatePlan(PLAN, dir); S.layoutRot = (((S.layoutRot || 0) + dir * 90) % 360 + 360) % 360;
  PLAN.edited = PLAN.edited || false; view.plan = null; renderPlan();
  toast(`Layout rotated to ${S.layoutRot}°. Exports use this orientation.`);
}
$('#edMode').onclick = () => setEdit(!ED.on);
$('#edRot').onclick = edRotate; $('#edDel').onclick = edDelete; $('#edDup').onclick = edDuplicate; $('#edUndo').onclick = () => edUndo(); $('#edRedo').onclick = edRedo;
$('#layRotL').onclick = () => rotateLayout(-1); $('#layRotR').onclick = () => rotateLayout(1);
document.addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
  if (S.step === 1) {   // floor plate editing
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); fUndo(); }
    else if (mod && k.toLowerCase() === 'd') { e.preventDefault(); fDuplicate(); }
    else if ((k === 'Delete' || k === 'Backspace') && FS.sel) { e.preventDefault(); fDelete(); }
    else if ((k === 'r' || k === 'R') && FS.sel) fRotate();
    else if (k === 'Escape') { if (tool.mode) setTool(null); FS.sel = null; renderFloor(); }
    else if ((k === 'g' || k === 'G') && !mod) gridSet({ snap: !S.snap });
    else if (k.startsWith('Arrow') && FS.sel) {
      e.preventDefault(); fPushUndo(); fMoveSel(...snapKey(fSelAt(), k, floorO(), e));
      if (FS.sel.kind === 'col') FS.sel = null; floorChanged();
    }
    return;
  }
  if (S.step !== 5 || layoutHidden()) return;
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) edRedo(); else edUndo(); return; }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { e.preventDefault(); edRedo(); return; }
  if ((k === 'e' || k === 'E') && !e.ctrlKey && !e.metaKey) { setEdit(!ED.on); return; }
  if ((k === 'g' || k === 'G') && !e.ctrlKey && !e.metaKey) { gridSet({ snap: !S.snap }); return; }
  if (!ED.on) return;
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'd') { e.preventDefault(); edDuplicate(); return; }
  if (e.ctrlKey || e.metaKey) return;                        // Ctrl+R, Ctrl+A and the like belong to the browser
  if (k === 'r' || k === 'R') edRotate();
  else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); edDelete(); }
  else if (k === 'Escape') { if (ED.tool) setAddTool(false); ED.sel = null; ED.bsel = ED.dsel = null; renderPlan(); }
  else if (k === 'a' || k === 'A') setAddTool(ED.tool !== 'add');
  else if (k.startsWith('Arrow') && ED.sel) {
    e.preventDefault(); pushUndo(); moveSel(...snapKey(selBox(), k, PLAN.bb, e)); renderPlan();
  }
});
/* ---------- add / resize areas ---------- */
$('#addType').innerHTML = Object.keys(CATS).map(c => `<optgroup label="${esc(c)}">${ZONES.filter(z => z.cat === c).map(z => `<option value="${z.id}">${esc(z.short)}</option>`).join('')}</optgroup>`).join('') + '<optgroup label="Other"><option value="CUSTOM">Custom area (no furniture)</option></optgroup>';
$('#addType').value = 'Z-08';
const MIN_SIDE = 1.0;
function areaDefault(zid) {
  const row = PLAN.prog.rows.find(r => r.z.id === zid);
  const a = zid === 'Z-01' ? 60 : zid === 'CUSTOM' ? 12 : Math.max(4, row ? row.unit : 12);
  const d = zid === 'Z-01' ? 6 : clamp(Math.sqrt(a / 1.4), 2, 6);
  return { w: edSnap(Math.max(MIN_SIDE, a / d)), h: edSnap(d) };
}
function refurnish(z) {
  if (z.zid === 'CUSTOM' || z.zid === 'SPARE') { z.furn = []; z.placedN = 0; return; }
  // new or resized areas are filled to capacity
  z.n = 1e9; z.count = 999; z.seats = z.zid === 'Z-09' ? 4 : 999; delete z.hz;
  furnish(z, PLAN.P, PLAN.cols, PLAN.corridors);
  z.edited = true;
}
function newZone(zid, rect) {
  const zd = ZONES.find(x => x.id === zid);
  const base = zd ? zd.short : 'New area', k = PLAN.zones.filter(z => z.zid === zid).length + 1;
  const z = { zid, label: `${base} ${k}`, rect, enclosed: zd ? zd.kind === 'room' : true, cat: zd ? zd.cat : null, furn: [], added: true, edited: true };
  refurnish(z);
  PLAN.zones.push(z); PLAN.edited = true; recountPlan(PLAN);
  return PLAN.zones.length - 1;
}
function setAddTool(on) {
  if (on && !ED.on) setEdit(true);
  ED.tool = on ? 'add' : null;
  $('#edAdd').classList.toggle('on', on); $('#planSvg').classList.toggle('adding', on);
  const hint = $('#edHint'); hint.classList.remove('bad');
  hint.textContent = on ? `Adding ${$('#addType').selectedOptions[0].text}: drag a rectangle on the plan, or click to place a default size. Esc cancels.` : '';
}
$('#edAdd').onclick = () => setAddTool(ED.tool !== 'add');
$('#addType').onchange = () => { if (ED.tool === 'add') setAddTool(true); };
function resizeRect(r0, h, dx, dy, min = MIN_SIDE) {
  let { x, y, w, h: d } = r0;
  if (h.includes('w')) { const nx = Math.min(x + dx, x + w - min); w = x + w - nx; x = nx; }
  if (h.includes('e')) w = Math.max(min, w + dx);
  if (h.includes('n')) { const ny = Math.min(y + dy, y + d - min); d = y + d - ny; y = ny; }
  if (h.includes('s')) d = Math.max(min, d + dy);
  return { x, y, w, h: d };
}
function previewRect(r, bad) {
  const layer = $('#planSvg #selLayer'); if (!layer) return;
  layer.removeAttribute('transform');
  const col = bad ? '#C0392B' : '#1F5FBF';
  layer.innerHTML = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${col}" fill-opacity=".10" stroke="${col}" stroke-width="0.08" stroke-dasharray="0.3 0.18"/>`;
  const hint = $('#edHint'), o = PLAN.bb;
  hint.textContent = `X ${fmtL(r.x - o.x)} · Y ${fmtL(r.y - o.y)} · ${fmtL(r.w)} × ${fmtL(r.h)} · ${fmtA(r.w * r.h)}${bad ? ' · ' + bad : ''}`;
  hint.classList.toggle('bad', !!bad);
  setProps(r);
}
function setProps(r) {
  const o = PLAN.bb, set = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = r1(toU(v) * 100) / 100; };
  set('#zpX', r.x - o.x); set('#zpY', r.y - o.y); set('#zpW', r.w); set('#zpD', r.h);
  const a = $('#zpA'); if (a) a.textContent = fmtA(r.w * r.h);
}
function zoneProps(z, zi) {
  const zd = ZONES.find(x => x.id === z.zid), o = PLAN.bb, r = z.rect, v = m => r1(toU(m) * 100) / 100;
  const counts = {}; (z.furn || []).forEach(f => counts[f.t] = (counts[f.t] || 0) + 1);
  const typeOpts = ZONES.map(x => `<option value="${x.id}" ${x.id === z.zid ? 'selected' : ''}>${esc(x.short)}</option>`).join('') + `<option value="CUSTOM" ${z.zid === 'CUSTOM' ? 'selected' : ''}>Custom area</option>` + (z.zid === 'SPARE' ? '<option value="SPARE" selected>Flex / Expansion</option>' : '');
  $('#zoneInfo').innerHTML = `<h3>${zd ? `<span class="sw" style="background:${CATS[zd.cat].c};border-color:${CATS[zd.cat].s}"></span>` : ''}${esc(z.label)}</h3>
    <p class="hint" style="margin:0">Drag the room or its handles, or type exact values. X / Y are measured from the top-left corner of the floor${S.snap ? ' and go to the nearest grid line' : ''}.</p>
    <div class="props">
      <label class="full">Name<input id="zpL" value="${esc(z.label)}"></label>
      <label class="full">Area type<select id="zpT">${typeOpts}</select></label>
      <label>X (${uL()})<input id="zpX" type="number" step="${fieldStep()}" value="${v(r.x - o.x)}"></label>
      <label>Y (${uL()})<input id="zpY" type="number" step="${fieldStep()}" value="${v(r.y - o.y)}"></label>
      <label>Width (${uL()})<input id="zpW" type="number" step="0.05" min="1" value="${v(r.w)}"></label>
      <label>Depth (${uL()})<input id="zpD" type="number" step="0.05" min="1" value="${v(r.h)}"></label>
      <label>Area<div class="ro" id="zpA">${fmtA(r.w * r.h)}</div></label>
      <label style="display:flex;gap:6px;align-items:center;padding-top:14px;color:var(--ink)"><input id="zpE" type="checkbox" style="width:auto;margin:0" ${z.enclosed ? 'checked' : ''}>Enclosed room</label>
    </div>
    <div class="row" style="gap:6px;margin-bottom:8px"><button class="btn sm" id="zpRef">Refurnish to fit</button><button class="btn sm" id="zpClr">Clear furniture</button><button class="btn sm" id="zpDel" style="color:var(--bad)">× Remove area</button></div>
    ${doorButtons(z)}
    <table class="t">${Object.entries(counts).map(([t, n]) => `<tr><td>${esc(FURN[t]?.n || t)}</td><td class="n">${n}</td></tr>`).join('') || '<tr><td class="hint">No furniture</td></tr>'}</table>
    ${zd ? `<p class="hint" style="margin-top:10px">${esc(zd.spec)}</p>` : ''}`;
  const commit = fn => { pushUndo(); fn(); z.edited = PLAN.edited = true; recountPlan(PLAN); renderPlan(); };
  $('#zpL').onchange = e => commit(() => z.label = e.target.value.trim() || z.label);
  $('#zpE').onchange = e => commit(() => z.enclosed = e.target.checked);
  $('#zpT').onchange = e => commit(() => { const id = e.target.value, nd = ZONES.find(x => x.id === id); z.zid = id; z.cat = nd ? nd.cat : null; z.enclosed = nd ? nd.kind === 'room' : true; if (nd) z.label = z.label.replace(/^.*?(\s\d+)?$/, nd.short + '$1'); refurnish(z); });
  const pos = (k, val) => String(val).trim() === '' ? renderPlan() : commit(() => {
    const m = fromU(num(val));
    if (k === 'x' || k === 'y') { const d = (k === 'x' ? o.x + m - z.rect.x : o.y + m - z.rect.y); ED.sel = { z: zi, f: null }; moveSel(...snapAxis(z.rect, k === 'x' ? d : 0, k === 'y' ? d : 0, o)); }
    else { z.rect = { ...z.rect, [k === 'w' ? 'w' : 'h']: Math.max(MIN_SIDE, m) }; refurnish(z); }
  });
  $('#zpX').onchange = e => pos('x', e.target.value); $('#zpY').onchange = e => pos('y', e.target.value);
  $('#zpW').onchange = e => pos('w', e.target.value); $('#zpD').onchange = e => pos('h', e.target.value);
  $('#zpRef').onclick = () => commit(() => refurnish(z));
  $('#zpClr').onclick = () => commit(() => { z.furn = []; z.placedN = 0; });
  $('#zpDel').onclick = edDelete;
  $$('#zoneInfo [data-door-btn]').forEach(b => b.onclick = () => { ED.sel = null; ED.bsel = null; ED.dsel = b.dataset.doorBtn; renderPlan(); });
}

/* ---------- doors and the entrance: orientation controls in the selection panel ---------- */
const doorId = d => String(d.id).replace(/[^\w-]/g, '');
const isEntDoor = d => d.kind === 'entry' || d.kind === 'vestibule' || d.kind === 'service';
function selDoor() { return ED.dsel && !ED.sel && !ED.bsel && PLAN && PLAN.arch ? (PLAN.arch.doors || []).find(d => !d.missing && doorId(d) === ED.dsel) || null : null; }
const doorName = d => arDoorName(d, PLAN).replace(/^The /, '').replace(/^./, c => c.toUpperCase());
function doorButtons(z) {
  const ds = z.enclosed && PLAN.arch ? (PLAN.arch.doors || []).filter(d => d.zu === z.uid && !d.missing) : [];
  return ds.length ? `<div class="door-list">${ds.map((d, i) => `<button class="btn sm" data-door-btn="${doorId(d)}">Edit door${ds.length > 1 ? ' ' + (i + 1) : ''} · ${ENTRANCE_SIDES[d.wallEdge] || ''} wall</button>`).join('')}</div>` : '';
}
/* what the checks say about one door right now */
function doorState(d) {
  const A = PLAN.arch, keep = arKeepouts([d]), hit = PLAN.zones.reduce((n, z) => n + (z.furn || []).filter(f => keep.some(k => arPenRect(f, k) > 0.02)).length, 0);
  const msgs = [...A.diag.errors, ...A.diag.warnings].filter(e => e.ref.split('/').includes(String(d.id))).map(e => e.msg);
  if (hit) msgs.unshift(`${hit} furniture item${hit > 1 ? 's stand' : ' stands'} in the door swing or landing. Move ${hit > 1 ? 'them' : 'it'}, or turn the door.`);
  return msgs.length ? `<p class="door-flag">${msgs.map(esc).join('<br>')}</p>` : '<p class="door-ok">Swing and landing are clear.</p>';
}
/* one entry point for door and entrance edits: apply, re-check, keep and flag what is blocked, refuse what cannot be built */
function archEdit(op, name) {
  pushUndo(); const r = archApplyPatch(PLAN, S, op, { flag: true });
  if (!r.ok) { edDrop(); renderPlan(); toast(r.errors[0]); return false; }
  if (r.rebuild) { PLAN = r.plan; ED.sel = null; }
  PLAN.sig = planSig();
  const x = r.result || {}, moved = x.moved ? ` ${x.moved} furniture group${x.moved > 1 ? 's' : ''} moved out of the way.` : '', flag = r.flagged && r.flagged.length ? ` Check: ${r.flagged[0]}` : '';
  renderPlan(); toast(`${name} updated.${moved}${flag}`); return true;
}
const optList = (o, cur) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc((v && v.label) || v || '')}</option>`).join('');
const inU = m => Math.round(toU(m) * 100) / 100;
function doorProps(d) {
  const T = DOOR_TYPES[d.openingType] || {}, swings = !T.slide && !T.open, lock = d.isLocked ? 'disabled' : '', stair = d.kind === 'exit', bal = d.kind === 'balcony';
  const types = Object.fromEntries(Object.entries(DOOR_TYPES).filter(([k]) => stair ? k === 'fire_exit' : bal ? k !== 'pocket' && k !== 'fire_exit' : true));
  $('#zoneInfo').innerHTML = `<h3>${esc(doorName(d))}</h3>
    <p class="hint" style="margin:0">Left and right are as seen from outside the room. Every change is checked, and furniture in the way is moved where there is space.</p>
    <div class="props">
      <label class="full">Door type<select id="dpT" ${lock}>${optList(types, d.openingType)}</select></label>
      <label>Wall<select id="dpE" ${lock} ${bal ? 'disabled' : ''}>${optList(ENTRANCE_SIDES, d.wallEdge)}</select></label>
      <label>From corner (${uL()})<input id="dpO" type="number" step="0.05" min="0" value="${inU(d.positionOffset)}" ${lock}></label>
      <label>Width (${uL()})<input id="dpW" type="number" step="0.05" value="${inU(d.width)}" ${lock}></label>
      <label>Opens to (°)<input id="dpA" type="number" step="5" min="45" max="170" value="${d.swingAngle || 90}" ${swings ? lock : 'disabled'} title="Degrees"></label>
      <label>Hinge<select id="dpH" ${swings ? lock : 'disabled'}>${optList({ left: 'Left', right: 'Right', center: stair ? undefined : 'Pair (centre)' }, d.hingeSide)}</select></label>
      <label>Swing<select id="dpS" ${swings && !stair ? lock : 'disabled'}>${optList({ inward: 'Inward', outward: 'Outward' }, d.swingDirection)}</select></label>
      <label class="full" style="display:flex;gap:6px;align-items:center;color:var(--ink)"><input id="dpL" type="checkbox" style="width:auto;margin:0" ${d.isLocked ? 'checked' : ''}>Lock this door as placed</label>
    </div>
    <div class="row" style="gap:6px"><button class="btn sm" id="dpFlip" ${swings && !stair ? lock : 'disabled'}>Flip swing</button><button class="btn sm" id="dpHinge" ${swings ? lock : 'disabled'}>Change hinge side</button></div>
    ${doorState(d)}`;
  if (stair) $('#dpH').options[2].remove();
  const set = q => archEdit({ op: 'set_door', door: d.id, ...q }, doorName(d)), on = (id, fn) => $(id).onchange = e => fn(e.target);
  on('#dpT', t => set({ openingType: t.value })); on('#dpE', t => set({ wallEdge: t.value })); on('#dpH', t => set({ hingeSide: t.value })); on('#dpS', t => set({ swingDirection: t.value }));
  on('#dpO', t => set({ positionOffset: fromU(num(t.value)) })); on('#dpW', t => set({ width: fromU(num(t.value)) })); on('#dpA', t => set({ swingAngle: num(t.value) })); on('#dpL', t => set({ isLocked: t.checked }));
  $('#dpFlip').onclick = () => archEdit({ op: 'flip_door_swing', door: d.id }, doorName(d)); $('#dpHinge').onclick = () => archEdit({ op: 'cycle_door_hinge', door: d.id }, doorName(d));
}
/* entrance controls: the same fields in the Layout options card and in the panel of a selected entrance door */
function entFields(box, id) {
  const E = PLAN && PLAN.arch && PLAN.arch.entrance; if (!box) return;
  if (!E) { box.innerHTML = '<p class="hint" style="margin:6px 0 0">Pick one of the layouts above to edit its entrance.</p>'; return; }
  const p = archEntrancePos(PLAN), st = ENTRANCE_STYLES[E.style], slide = E.swing === 'slide', lock = E.locked ? 'disabled' : '', own = S.arch && S.arch.entrances && S.arch.entrances[optCurrent()];
  box.innerHTML = `<div class="props">
      <label class="full">Style<select data-e="style" ${lock}>${optList(entranceStylesFor(PLAN.floorKind), E.style)}</select></label>
      <label>Wall<select data-e="side" ${lock}>${optList(ENTRANCE_SIDES, p.side)}</select></label>
      <label>Along wall (${uL()})<input data-e="offset" type="number" step="0.1" min="0" value="${inU(p.offset)}" ${lock} title="Centre of the entrance, from the ${p.side === 'N' || p.side === 'S' ? 'left' : 'top'} end of the wall"></label>
      <label>Opening width (${uL()})<input data-e="width" type="number" step="0.1" value="${inU(E.width)}" ${lock}></label>
      <label>${st.foyer === 'vestibule' ? 'Vestibule' : st.foyer === 'recess' ? 'Recess' : 'Threshold'} depth (${uL()})<input data-e="depth" type="number" step="0.1" value="${inU(E.depth)}" ${lock}></label>
      <label>Swing<select data-e="swing" ${slide ? 'disabled' : lock}>${optList({ outward: 'Outward', inward: 'Inward' }, E.swing === 'in' ? 'inward' : 'outward')}</select></label>
      <label>Hinge<select data-e="hinge" ${E.leaves === 2 ? 'disabled' : lock}>${E.leaves === 2 ? '<option>Pair</option>' : optList({ left: 'Left', right: 'Right' }, E.hinge)}</select></label>
      <label class="full" style="display:flex;gap:6px;align-items:center;color:var(--ink)"><input data-e="locked" type="checkbox" style="width:auto;margin:0" ${E.locked ? 'checked' : ''}>Lock the entrance as placed</label>
    </div>
    <p class="hint" style="margin:0 0 6px">${PLAN.edited ? 'You have manual edits, so rooms stay where they are and only the entrance changes.' : 'The layout is solved again around the new entrance.'}</p>
    ${own ? `<button class="btn sm" id="${id}Reset" ${lock}>Use this layout’s own entrance</button>` : ''}`;
  box.querySelectorAll('[data-e]').forEach(el => el.onchange = () => {
    const k = el.dataset.e, v = k === 'locked' ? el.checked : ['offset', 'width', 'depth'].includes(k) ? fromU(num(el.value)) : el.value;
    if (!archEdit({ op: k === 'side' || k === 'offset' ? 'move_entrance' : 'set_entrance_style', [k]: v }, 'Entrance')) renderPlan();
  });
  const rs = $('#' + id + 'Reset'); if (rs) rs.onclick = () => archEdit({ op: 'reset_entrance' }, 'Entrance');
}
function entProps(d) {
  $('#zoneInfo').innerHTML = `<h3>${esc(doorName(d))}</h3>${d.kind === 'service' ? '<p class="hint" style="margin:0">The service door is placed on the outside wall nearest the service rooms. These settings are for the main entrance.</p>' : ''}<div id="entSelFields"></div>${doorState(d)}`;
  entFields($('#entSelFields'), 'entSel');
}

const objDrag = {
  down(p, e) {
    if (!ED.on) return false;
    if (ED.tool === 'add') { const q = snapPt(p, PLAN.bb, e); ED.drag = { mode: 'add', at: p, p0: q, r: { x: q[0], y: q[1], w: 0, h: 0 }, moved: false }; return true; }
    const hd = e.target.dataset && e.target.dataset.h;
    if (hd && ED.sel && !ED.sel.f) { ED.drag = { mode: 'resize', h: hd, p0: p, r0: { ...PLAN.zones[ED.sel.z].rect }, r: null, moved: false }; const s = $('#planSvg'); s.style.setProperty('--rz', e.target.style.cursor); s.classList.add('resizing'); positionDel(); return true; }
    const de = e.target.closest && e.target.closest('.door-hit');
    if (de) { ED.sel = null; ED.bsel = null; ED.dsel = de.dataset.door; ED.drag = null; return true; }
    const be = e.target.closest && e.target.closest('.bel');
    if (be) { ED.sel = null; ED.bsel = be.dataset.col != null ? { kind: 'col', i: +be.dataset.col } : { kind: 'ex', i: +be.dataset.ex }; ED.drag = null; return true; }
    const el = e.target.closest && e.target.closest('.furn, .zone'); if (!el) return false;
    const zi = +el.dataset.z, z = PLAN.zones[zi]; if (!z) return false;
    ED.bsel = ED.dsel = null;
    let narrow = null;
    if (el.classList.contains('furn')) {
      const fi = +el.dataset.f, grp = groupOf(z, fi);
      // clicking an already-selected workstation again narrows the selection to the one item clicked
      if (!e.shiftKey && grp.length > 1 && ED.sel && ED.sel.z === zi && ED.sel.f && ED.sel.f.length === grp.length && grp.every(i => ED.sel.f.includes(i))) narrow = fi;
      if (e.altKey) ED.sel = { z: zi, f: [fi] };
      else if (e.shiftKey && ED.sel && ED.sel.z === zi && ED.sel.f) {
        const cur = new Set(ED.sel.f), has = grp.every(i => cur.has(i));
        grp.forEach(i => has ? cur.delete(i) : cur.add(i)); ED.sel = cur.size ? { z: zi, f: [...cur] } : null;
      } else if (!(ED.sel && ED.sel.z === zi && ED.sel.f && grp.every(i => ED.sel.f.includes(i)))) ED.sel = { z: zi, f: grp };
    } else ED.sel = { z: zi, f: null };
    if (!ED.sel) { renderPlan(); return true; }
    const svg = $('#planSvg'), s = ED.sel;
    const els = s.f ? s.f.map(i => svg.querySelector(`.furn[data-z="${zi}"][data-f="${i}"]`)).filter(Boolean) : [...svg.querySelectorAll(`[data-z="${zi}"]`)];
    ED.drag = { p0: p, dx: 0, dy: 0, els, moved: false, narrow, zi };
    renderSelOnly();
    return true;
  },
  move(p, e) {
    const d = ED.drag; if (!d || (!d.moved && !dragged($('#planSvg'), p, d.at || d.p0))) return;
    if (d.mode === 'add') {
      const q = snapPt(p, PLAN.bb, e);
      d.r = { x: Math.min(d.p0[0], q[0]), y: Math.min(d.p0[1], q[1]), w: Math.abs(q[0] - d.p0[0]), h: Math.abs(q[1] - d.p0[1]) };
      if (d.r.w + d.r.h > 0.3) { d.moved = true; previewRect(d.r, selClash(d.r, -1)); }
      return;
    }
    if (d.mode === 'resize') {
      d.r = snapSize(d.r0, d.h, p[0] - d.p0[0], p[1] - d.p0[1], PLAN.bb, MIN_SIDE, e); d.moved = true;
      previewRect(d.r, selClash(d.r, ED.sel.z)); return;
    }
    [d.dx, d.dy] = snapBy(selBox(), p[0] - d.p0[0], p[1] - d.p0[1], PLAN.bb, e);   // a group goes to the grid as one box
    if (!d.moved) { d.moved = true; $('#planSvg').classList.add('dragging'); const b = $('#selDel'); if (b) b.hidden = true; }
    const t = `translate(${d.dx} ${d.dy})`;
    d.els.forEach(el => el.setAttribute('transform', t));
    const layer = $('#planSvg #selLayer'); if (layer) layer.setAttribute('transform', t);
    const b = selBox(); if (b) {
      const nb = { ...b, x: b.x + d.dx, y: b.y + d.dy }, bad = selClash(nb, ED.sel.f ? null : ED.sel.z), hint = $('#edHint'), o = PLAN.bb;
      hint.textContent = `X ${fmtL(nb.x - o.x)} · Y ${fmtL(nb.y - o.y)} · ${fmtL(nb.w)} × ${fmtL(nb.h)}${bad ? ' · ' + bad : ''}`; hint.classList.toggle('bad', !!bad);
      setProps(nb);
    }
  },
  up(p, e) {
    const d = ED.drag; ED.drag = null; $('#planSvg').classList.remove('dragging', 'resizing');
    if (d && d.mode === 'add') {
      let r = d.r;
      if (!d.moved || r.w < MIN_SIDE || r.h < MIN_SIDE) { const s = areaDefault($('#addType').value); const [x, y] = snapPt([d.at[0] - s.w / 2, d.at[1] - s.h / 2], PLAN.bb, e); r = { x, y, w: s.w, h: s.h }; }
      pushUndo(); const zi = newZone($('#addType').value, r);
      setAddTool(false); ED.sel = { z: zi, f: null }; renderPlan(); return;
    }
    if (d && d.mode === 'resize') {
      if (d.moved && d.r) { pushUndo(); const z = PLAN.zones[ED.sel.z]; z.rect = d.r; refurnish(z); PLAN.edited = true; recountPlan(PLAN); }
      renderPlan(); return;
    }
    if (d && d.moved && (d.dx || d.dy)) { pushUndo(); moveSel(d.dx, d.dy); }
    else if (d && !d.moved && d.narrow != null) ED.sel = { z: d.zi, f: [d.narrow] };
    renderPlan();
  }
};
function renderSelOnly() { drawSel(); }
panZoom($('#planSvg'), 'plan', () => { if (ED.on && (ED.sel || ED.bsel || ED.dsel)) { ED.sel = null; ED.bsel = ED.dsel = null; renderPlan(); } }, () => true, null, objDrag);
// right-click any object: select it so it can be removed
$('#planSvg').addEventListener('contextmenu', e => {
  const t = e.target.closest && e.target.closest('.furn, .zone, .bel'); if (!t) return;
  e.preventDefault();
  if (!ED.on) setEdit(true);
  if (ED.tool) setAddTool(false);
  objDrag.down(svgPt($('#planSvg'), e), { target: e.target, shiftKey: false, altKey: e.altKey }); objDrag.up();
});
syncEditUI();
if (window.ResizeObserver) new ResizeObserver(() => positionDel()).observe($('#planSvg'));

/* ---------- exports ---------- */
const fname = ext => (S.project.name || 'workspace').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') + '.' + ext;
function toast(msg) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 4000);
}
async function download(name, data, type) {
  // inside the claude.ai viewer, files go through the downloads capability
  if (window.claude && typeof window.claude.use === 'function') {
    let dl = null; try { dl = await window.claude.use('downloads'); } catch { dl = null; }
    if (!dl) { toast('Downloads are not available in this view. Open the planner in a browser to save files.'); return; }
    let fn = name, d = data;
    if (/\.dxf$/i.test(name)) {   // .dxf is not on the viewer's allowlist, so wrap it in a zip
      if (!window.JSZip) { toast('The zip library could not load, so the DXF cannot be saved here.'); return; }
      const z = new JSZip(); z.file(name, data); d = await z.generateAsync({ type: 'blob' }); fn = name.replace(/\.dxf$/i, '_DXF.zip');
    }
    try { await dl.save({ filename: fn, data: d }); toast(`Saved ${fn}`); }
    catch (e) { if (e && e.code !== 'declined') toast(`Could not save ${fn}${e && e.message ? ': ' + e.message : ''}`); }
    return;
  }
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const allFloors = () => !layoutHidden() && S.floors && S.floors.length > 1 ? floorPlans(S, PLAN) : null;   // null = a single floor, exported exactly as before
$('#expPdf').onclick = () => { if (!window.jspdf) { toast('The PDF library could not load. Check your internet connection and reload.'); return; } exportPDF(PLAN, S, allFloors()); };
$('#expDxf').onclick = e => { const o = e && e.shiftKey ? { layers: 'cad' } : undefined, fl = allFloors(); download(fname('dxf'), fl ? exportDXFFloors(fl, S, o) : exportDXF(PLAN, S, o), 'application/dxf'); };   // Shift+click: clean CAD layer set
$('#expCsv').onclick = () => { const fl = allFloors(); download(fname('csv'), fl ? exportCSVFloors(fl) : exportCSV(PLAN), 'text/csv'); };
$('#expSvg').onclick = () => {
  const fl = allFloors(); if (fl) { download(fname('svg'), exportSVGFloors(fl, S), 'image/svg+xml'); return; }
  const b = floorBox(PLAN), vb = fitVB(b, 3.5);
  if (typeof exportSVGLayered === 'function') { try { download(fname('svg'), exportSVGLayered(PLAN, S, vb), 'image/svg+xml'); return; } catch (e) { console.warn('Layered SVG failed, using the flat drawing:', e); } }
  download(fname('svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="${vb[2] * 20}" height="${vb[3] * 20}" font-family="Arial, sans-serif">${planSVGString(PLAN, {})}</svg>`, 'image/svg+xml');
};

/* ---------- project save / load ---------- */
$('#btnSave').onclick = () => { let report = null; try { report = PLAN && typeof archReport === 'function' ? archReport(PLAN) : null; } catch (e) { report = null; } download(fname('json'), JSON.stringify({ app: 'workspace-planner', v: 2, state: { ...S, generated: !!S.generated && !FLOW.stale }, layouts: 10, plan: PLAN && PLAN.edited ? PLAN : flowHeld() || null, ...(report ? { architecture: report } : {}) }), 'application/json'); };
$('#btnLoad').onclick = () => $('#fileLoad').click();
$('#fileLoad').onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  file.text().then(t => {
    try {
      const d = JSON.parse(t); if (!d.state || !d.state.floor) throw 0;
      ['arch', 'matrix', 'floors', 'floorId'].forEach(k => { if (!(k in d.state)) delete S[k]; });   // older files have neither: keep their plan signature
      const had = PLAN; Object.assign(S, d.state); PLAN = had; floorsNormalize(S); FLOOR.undo = [];   // no floors in the file: a single-floor project
      // saved when every layout shared the Step 1 entrance: keep the chosen layout's entrance there instead of moving it
      const v0 = S.arch && S.arch.variant;
      if (!d.layouts && v0 && v0 !== 'legacy' && v0 !== 'balanced' && LAYOUT_VARIANTS[v0] && !S.arch.entrances) {
        const same = d.plan && d.plan.sig === planSig(), b = bbox(floorPts(S)), e = S.floor.ent;
        S.arch = { ...S.arch, entrances: { [v0]: { side: e.side, offset: r1((e.side === 'N' || e.side === 'S' ? b.w : b.h) * e.pos * 10) / 10, style: 'double_leaf' } } };
        if (same) d.plan.sig = planSig();
      }
      // saved before layouts could place the stairs, lifts and washrooms: only the ready-made core is free to move, a real one stays put
      if (!S.floor.coreMode) { const same = d.plan && d.plan.sig === planSig(); S.floor.coreMode = isTypicalCore(S.floor.cores) ? 'vary' : 'fixed'; if (same) d.plan.sig = planSig(); }
      if (coresInside()) S.floor.plate = null;               // stored together with this outline
      init(); ED.sel = null; ED.bsel = ED.dsel = null; ED.undo = [];
      PLAN = d.plan && d.plan.zones ? d.plan : null;   // keeps manual layout edits when the inputs still match
      flowReset(!!PLAN || ('generated' in d.state ? !!d.state.generated : !!d.architecture)); if (!S.generated) S.done = Array.isArray(d.state.done) ? d.state.done : [];
      go(S.generated ? 5 : 1);
    }
    catch { toast('That file is not a Workspace Planner project (.json saved from this app).'); }
  });
};
$('#projName').oninput = e => S.project.name = e.target.value;
$$('#unitSeg button').forEach(b => b.onclick = () => { S.unit = b.dataset.u; gridSync(); $$('#unitSeg button').forEach(x => x.classList.toggle('on', x === b)); go(S.step); });

/* ---------- floors of the building (floors.js): switch, add, remove, reorder, duplicate ---------- */
const FLOOR = { undo: [], ed: {}, timer: 0, key: null };
function floorSnap() { return { json: JSON.stringify({ floors: S.floors, floorId: S.floorId, floor: { ...S.floor, trace: { ...S.floor.trace, img: null } }, zones: S.zones, profile: S.profile, arch: S.arch, layoutRot: S.layoutRot, plan: PLAN && PLAN.edited ? PLAN : null }), img: S.floor.trace.img }; }
function floorBack(s) {
  const { plan, ...d } = JSON.parse(s.json); d.floor.trace.img = s.img;
  ['floors', 'floorId', 'arch', 'layoutRot'].forEach(k => { if (!(k in d)) delete S[k]; }); Object.assign(S, d); PLAN = plan; plateSync();
}
function floorShow() { ED.sel = null; ED.bsel = ED.dsel = null; FS.sel = null; FS.undo = []; view.plan = null; go(S.step); }
/* Run floor ops in order; all of them or none. Throws with the reason. */
function floorRun(ops) {
  layoutDue();                                               // notes changed inputs before the open layout is put away
  const snap = floorSnap(), from = activeFloor(S).id, sig = planSig(), undo = ED.undo; let live = PLAN && PLAN.sig === sig ? PLAN : null, moved = false; const done = [];
  for (const op of ops) {
    let r; try { r = floorApply(S, op, live); } catch (e) { r = { ok: false, errors: [e.message] }; }
    if (!r.ok) { floorBack(snap); throw new Error(r.errors.join(' ')); }
    if (r.switched) { live = r.plan; moved = true; }
    done.push(r.result);
  }
  if (ops.some(o => o.op !== 'select_floor')) { FLOOR.undo.push(snap); if (FLOOR.undo.length > 20) FLOOR.undo.shift(); }
  PLAN = live && (live.edited || (!moved && !ops.some(o => o.op === 'remove_floor'))) ? live : null; if (PLAN) PLAN.sig = planSig();
  if (moved) { FLOOR.ed[from] = { sig, undo }; const e = FLOOR.ed[activeFloor(S).id]; ED.undo = PLAN && e && e.sig === PLAN.sig ? e.undo : []; }
  floorShow(); return done;
}
function floorUndo() { const s = FLOOR.undo.pop(); if (!s) { toast('Nothing to undo in the list of floors.'); return false; } floorBack(s); ED.undo = []; FLOOR.ed = {}; floorShow(); return true; }
const floorTry = (...ops) => { try { floorRun(ops); } catch (e) { toast(e.message); } };
/* setback, parapet, pergola and MEP zone of the open floor; kept in S.arch, so they are saved and signed with its layout */
function floorSet(part, patch) {
  const due = layoutDue();
  S.arch = { ...(S.arch || {}), [part]: { ...((S.arch || {})[part] || {}), ...patch } };
  if (PLAN && PLAN.edited) { floorTag(PLAN, { arch: S.arch, floorKind: activeFloor(S).kind }); PLAN.sig = planSig(); if ('pergola' in patch || 'mep' in patch) toast('Use Regenerate to add or take away a zone on the layout you edited.'); }
  else if (S.step === 5 && !due) PLAN = null; else invalidate();
  view.plan = null; go(S.step);
}
function renderFloors() {
  const l = floorList(S), a = activeFloor(S), i = l.indexOf(a), x = S.arch || {}, terrace = a.kind === 'terrace';
  const tabs = $('#floorTabs'), had = tabs.contains(document.activeElement);
  tabs.innerHTML = l.map(f => `<button class="btn sm${f === a ? ' on' : ''}" data-floor="${esc(f.id)}" aria-pressed="${f === a}" title="${esc(FLOOR_KINDS[f.kind])}">${esc(f.name)}</button>`).join(''); if (had) tabs.querySelector('.on').focus();
  $('#floorName').value = a.name; $('#floorDel').disabled = l.length < 2; $('#floorDown').disabled = i <= 0; $('#floorUp').disabled = i >= l.length - 1; $('#floorUndo').disabled = !FLOOR.undo.length;
  const s = x.site || {}, t = x.terrace || {}, nf = (id, label, v) => `<label>${label} (${uL()})<input type="number" step="0.1" min="0" id="${id}" value="${r1(toU(v))}"></label>`;
  $('#floorOpts').innerHTML = a.kind === 'ground' ? nf('flSetback', 'Setback', flNum(s.setback, 3, 0, 30)) + nf('flGate', 'Gate width', flNum(s.gate, 4, 1, 12))
    : terrace ? `<label>Edge<select id="flRail"><option value="parapet">Parapet</option><option value="railing"${t.rail === 'railing' ? ' selected' : ''}>Railing</option></select></label>` + nf('flRailH', 'Height', flNum(t.railH, 1.1, 0.3, 3)) + `<label><input type="checkbox" id="flPergola"${t.pergola !== false ? ' checked' : ''}> Shaded pergola</label><label><input type="checkbox" id="flMep"${t.mep !== false ? ' checked' : ''}> MEP zone</label><span class="hint" style="margin:0">Steps 2 to 4 do not affect a terrace.</span>` : '';
  const oc = $('#optCard'); if (oc) oc.style.display = terrace ? 'none' : ''; $('#optNone').hidden = !terrace;
  if (l.length < 2) $('#floorCheck').innerHTML = '';
}
/* Stairs and lifts line up, every floor can be reached: worked out just after the layout is drawn, so the page stays quick */
function floorCheckSoon() { clearTimeout(FLOOR.timer); if (floorList(S).length > 1) FLOOR.timer = setTimeout(floorCheckNow, 120); }
function floorCheckNow() {
  if (S.step !== 5 || !PLAN || layoutHidden() || floorList(S).length < 2) return;
  const box = $('#floorCheck'), show = (c, t, body) => { const h = c + t + body; if (box._h === h && box.querySelector('details')) return; box._h = h; const open = !!box.querySelector('details[open]'); box.innerHTML = `<details${open ? ' open' : ''}><summary class="pill ${c}">${t}</summary><div class="pop">${body}</div></details>`; };
  let r; try { r = floorStackReport(floorPlans(S, PLAN)); } catch (e) { show('bad', 'Floors not checked', 'The floors could not be checked: ' + esc(e.message)); return; }
  const li = (l, c) => l.slice(0, 6).map(e => `<div class="${c}">${esc(e.msg)}</div>`).join('') + (l.length > 6 ? `<div>and ${l.length - 6} more</div>` : ''), n = r.errors.length, w = r.warnings.length;
  show(r.ok ? 'ok' : 'bad', r.ok ? 'Floors connected' : `${n} floor issue${n > 1 ? 's' : ''}`, (r.ok ? `<div>Stairs and lifts line up on all ${r.floors.length} floors, and every area can be reached from the ground entrance.</div>` : li(r.errors, 'bad')) + (w ? `<b>${w} note${w > 1 ? 's' : ''}</b>${li(r.warnings, '')}` : ''));
}
$('#floorTabs').addEventListener('click', e => { const b = e.target.closest('[data-floor]'); if (b) floorTry({ op: 'select_floor', id: b.dataset.floor }); });
$('#floorAdd').onclick = () => floorTry({ op: 'add_floor', kind: $('#floorKind').value });
$('#floorDup').onclick = () => floorTry({ op: 'duplicate_floor' });
$('#floorUp').onclick = () => floorTry({ op: 'move_floor', direction: 'up' }); $('#floorDown').onclick = () => floorTry({ op: 'move_floor', direction: 'down' });
$('#floorDel').onclick = () => { const n = activeFloor(S).name; try { floorRun([{ op: 'remove_floor' }]); toast(`${n} removed. Undo in Manage floors brings it back.`); } catch (e) { toast(e.message); } };
$('#floorUndo').onclick = floorUndo; $('#floorName').onchange = e => floorTry({ op: 'rename_floor', name: e.target.value });
$('#floorOpts').addEventListener('change', e => { const t = e.target, v = fromU(num(t.value)); ({ flSetback: () => floorSet('site', { setback: v }), flGate: () => floorSet('site', { gate: v }), flRail: () => floorSet('terrace', { rail: t.value }), flRailH: () => floorSet('terrace', { railH: v }), flPergola: () => floorSet('terrace', { pergola: t.checked }), flMep: () => floorSet('terrace', { mep: t.checked }) }[t.id] || (() => {}))(); });

function invalidate() {                                       // the inputs changed: Step 5 asks before building again; hand edits are put aside, not lost
  if (S.generated) { FLOW.stale = true; const id = activeFloor(S).id; if (PLAN && PLAN.edited && !FLOW.held[id]) FLOW.held[id] = PLAN; }
  PLAN = null;
}
function init() {
  $('#projName').value = S.project.name;
  $$('#unitSeg button').forEach(x => x.classList.toggle('on', x.dataset.u === S.unit));
  view.floor = view.plan = null; gridSync(); plateSync();
}
floorsInit(S); init(); flowInit(); shellInit(); go(1);


/* ---------- Step 5 → Layout options: 10 layouts from the same inputs (additive) ---------- */
const OPT = { key: null, plans: {}, sum: {}, ents: {}, busy: false, arm: null };
const optEnt = v => JSON.stringify((S.arch && S.arch.entrances && S.arch.entrances[v]) || null);   // changing one layout's entrance rebuilds only its own tile
function optKey() {   // everything that shapes a layout except the chosen variant
  const a = { ...(S.arch || {}) }; delete a.variant; delete a.sprinklered; delete a.entrances;
  const k = [{ ...S.floor, trace: { ...S.floor.trace, img: null }, plate: undefined }, S.profile, S.zones, a, S.layoutRot || 0, S.matrix ? S.matrix.rev : 0];
  if (S.floors) k.push(activeFloor(S).id, activeFloor(S).kind, activeFloor(S).id === floorAnchor(S).id ? 0 : floorCores(S));
  return JSON.stringify(k);
}
function optCurrent() { return S.arch && S.arch.enabled === false ? null : ((S.arch && S.arch.variant) || 'balanced'); }
function optBuild(v) {
  const s2 = JSON.parse(JSON.stringify({ ...S, floor: { ...S.floor, trace: { ...S.floor.trace, img: null } } }));
  s2.floor.trace.img = S.floor.trace.img;   // keep the original object shape
  s2.arch = { ...(S.arch || {}), variant: v }; delete s2.arch.enabled;
  return buildPlan(s2);
}
function optCopy(p) { const c = JSON.parse(JSON.stringify(p)); c.created = new Date(); return c; }
function optSummary(p) {
  const m = p.arch && p.arch.metrics, d = p.arch && p.arch.diag;
  return { desks: p.desksPlaced, req: p.desksReq, seats: m ? m.seats.total : null, circ: m ? m.circulation.pct_of_usable : null,
    net: m ? m.net_usable_m2 : null, travel: m ? m.egress.max_travel_m : null, errors: d ? d.counts.errors : 0, warnings: d ? d.counts.warnings : 0, rooms: p.zones.filter(z => z.enclosed).length,
    core: typeof archCoreNote === 'function' ? archCoreNote(p) : null,
    ent: p.arch && p.arch.entrance ? `${ENTRANCE_SIDES[archEntrancePos(p).side]} wall · ${ENTRANCE_STYLES[p.arch.entrance.style].label}` : null };
}
function optThumb(p) {
  const b = p.bb, pad = Math.max(b.w, b.h) * 0.03, sw = Math.max(b.w, b.h) / 160;
  let h = `<svg viewBox="${b.x - pad} ${b.y - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`;
  h += `<polygon points="${p.pts.map(q => q.join(',')).join(' ')}" fill="#fff"/>`;
  p.corridors.forEach(c => h += `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="#DDE2E8"/>`);
  p.zones.forEach(z => { if (z.zid === 'SPARE') return; const c = z.cat && CATS[z.cat] ? CATS[z.cat] : { c: '#F3F4F6', s: '#9AA3AD' };
    h += `<rect x="${z.rect.x}" y="${z.rect.y}" width="${z.rect.w}" height="${z.rect.h}" fill="${c.c}" stroke="${z.enclosed ? '#2B3440' : c.s}" stroke-width="${z.enclosed ? sw : sw * 0.6}"/>`; });
  p.cores.forEach(c => h += `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="#59636E"/>`);
  h += `<polygon points="${p.pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="#1B2430" stroke-width="${sw * 2}"/>`;
  (p.arch && p.arch.doors || []).filter(d => d.kind === 'entry' || d.kind === 'service').forEach(d => h += `<line x1="${d.x1}" y1="${d.y1}" x2="${d.x2}" y2="${d.y2}" stroke="#1F5FBF" stroke-width="${sw * (d.kind === 'entry' ? 8 : 5)}"/>`);
  return h + '</svg>';
}
function renderOptions(tilesOnly) {
  if (layoutHidden()) return;
  const grid = $('#optGrid'); if (!grid || typeof LAYOUT_VARIANTS === 'undefined' || typeof OPTION_VARIANTS === 'undefined') return;
  if (activeFloor(S).kind === 'terrace') return;             // a terrace has no layout options
  const key = optKey(), cur = optCurrent();
  if (OPT.key !== key) { OPT.key = key; OPT.plans = {}; OPT.sum = {}; OPT.arm = null; }
  OPTION_VARIANTS.forEach(v => { if (OPT.ents[v] !== optEnt(v)) { delete OPT.plans[v]; delete OPT.sum[v]; OPT.ents[v] = optEnt(v); } });
  // the plan on screen is reused as its own tile while it is unedited
  if (cur && PLAN && !PLAN.edited && !OPT.sum[cur] && PLAN.sig === planSig()) { OPT.plans[cur] = optCopy(PLAN); OPT.sum[cur] = optSummary(PLAN); }
  const made = roomsOn(S) ? OPTION_VARIANTS.filter(v => OPT.plans[v]) : [], ranks = {};   // room templates: finished options compared by rule P10
  if (made.length > 1) rankPlans(made.map(v => OPT.plans[v])).forEach(r => { ranks[made[r.index]] = `<small title="Desks 40%, area per desk 15%, spare area 15%, desks near glazing 15%, exit distance 15%. Options with errors, rooms reached through rooms, or fewer rooms and desks rank last.">Rank ${r.rank} of ${made.length} (score ${r.score})</small>`; });
  grid.innerHTML = OPTION_VARIANTS.map(v => {
    const V = LAYOUT_VARIANTS[v], s = OPT.sum[v], on = v === cur;
    const pic = OPT.plans[v] ? optThumb(OPT.plans[v]) : `<div class="opt-wait">${s && s.err ? 'Could not build' : 'Building…'}</div>`;
    const line1 = s && !s.err ? `${s.desks}/${s.req} desks · ${s.seats ?? '–'} seats · ${s.rooms} rooms` : '';
    const line2 = s && !s.err ? `${s.circ != null ? Math.round(s.circ) : '–'}% circulation · ${s.travel != null ? Math.round(s.travel) : '–'} m max to exit` : '';
    const line3 = s && !s.err ? (s.errors ? `<small class="bad">${s.errors} issue${s.errors > 1 ? 's' : ''} to fix</small>` : `<small>${s.warnings} warning${s.warnings === 1 ? '' : 's'}</small>`) : '';
    const arm = OPT.arm === v ? '<small class="bad">Click again to discard your edits</small>' : '';
    return `<button class="opt${on ? ' on' : ''}" data-opt="${v}" title="${esc(V.blurb || V.label)}">${pic}<b>${esc(V.label)}${on ? ' · in use' : ''}</b><small>${esc(V.blurb || '')}</small>${s && s.ent ? `<small>Entrance: ${esc(s.ent)}</small>` : ''}${s && s.core ? `<small>Stairs, lifts, WCs: ${esc(s.core)}</small>` : ''}${line1 ? `<small>${line1}</small><small>${line2}</small>` : ''}${line3}${ranks[v] || ''}${arm}</button>`;
  }).join('');
  const sel = $('#optCode');
  if (sel && !sel.options.length) sel.innerHTML = Object.entries(CODE_PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('');
  if (sel) sel.value = (S.arch && S.arch.code && CODE_PRESETS[S.arch.code]) ? S.arch.code : 'lenient';
  const sp = $('#optSprk'); if (sp) sp.checked = !!(S.arch && S.arch.sprinklered);
  const cl = $('#optCoreLock'); if (cl) cl.checked = S.floor.coreMode !== 'vary';
  if (!tilesOnly) entFields($('#entFields'), 'entOpt');      // a finished tile must not reset a field being typed in
  // build the missing tiles one at a time so the page stays responsive
  const next = OPTION_VARIANTS.find(v => !OPT.sum[v]);
  if (next && !OPT.busy) {
    OPT.busy = true;
    setTimeout(() => {
      try { if (OPT.key === key && OPT.ents[next] === optEnt(next)) { const p = optBuild(next); OPT.plans[next] = p; OPT.sum[next] = optSummary(p); } }
      catch (e) { OPT.sum[next] = { err: e.message }; }
      OPT.busy = false; if (S.step === 5) renderOptions(true);   // carries on even if the inputs changed meanwhile
    }, 40);
  }
}
function optUse(v) {
  if (layoutHidden() || !LAYOUT_VARIANTS[v] || v === optCurrent()) return;
  if (PLAN && PLAN.edited && OPT.arm !== v) { OPT.arm = v; renderOptions(); setTimeout(() => { if (OPT.arm === v) { OPT.arm = null; if (S.step === 5) renderOptions(); } }, 3500); return; }
  OPT.arm = null;
  S.arch = { ...(S.arch || {}), variant: v }; delete S.arch.enabled;
  PLAN = OPT.plans[v] ? optCopy(OPT.plans[v]) : buildPlan(S); PLAN.sig = planSig(); ED.sel = null; ED.bsel = ED.dsel = null; ED.undo = [];
  renderPlan(); toast(`Using the “${LAYOUT_VARIANTS[v].label}” layout.`);
}
/* preset / sprinkler change: re-check the plan; re-pack only when nothing was edited by hand */
function optSetArch(patch, repack) {
  const due = layoutHidden(); S.arch = { ...(S.arch || {}), ...patch }; if (due) { invalidate(); return; }
  if (PLAN && PLAN.edited) { PLAN.sig = planSig(); if (repack) toast('Checks updated. Use Regenerate to re-pack corridors for the new preset.'); }
  else if (repack) { PLAN = buildPlan(S); PLAN.sig = planSig(); ED.sel = null; ED.bsel = ED.dsel = null; ED.undo = []; }
  else if (PLAN) PLAN.sig = planSig();
  renderPlan();
}
(() => {
  const g = $('#optGrid'); if (!g) return;
  g.addEventListener('click', e => { const b = e.target.closest('[data-opt]'); if (b) optUse(b.dataset.opt); });
  const sel = $('#optCode'); if (sel) sel.onchange = () => optSetArch({ code: sel.value }, true);
  const sp = $('#optSprk'); if (sp) sp.onchange = () => optSetArch({ sprinklered: sp.checked }, false);
})();
