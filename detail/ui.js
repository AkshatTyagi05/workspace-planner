/* Controls for the drawing layer on the Layout tab: the "Drawing sheets" card, supplied levels and site notes, and extra fields in the side panel. */
const DTU = { open: false, sheet: 'furniture', paper: 'A1', kind: 'level' };
const dtuGroup = (title, key, fill) => {                 // fields added by `fill`, gathered under one heading that stays open between redraws
  const info = $('#zoneInfo'), n = info.children.length; fill(); const added = [...info.children].slice(n); if (!added.length) return;
  const d = document.createElement('details'); d.className = 'ent-box'; d.open = !!DTU[key]; d.innerHTML = `<summary>${title}</summary>`; d.append(...added); d.ontoggle = () => { DTU[key] = d.open; }; info.append(d);
};
const dtuNames = (set, f) => Object.fromEntries([['', 'Default'], ...Object.entries(set).map(([k, v]) => [k, f(v)])]);
function detailRoomFields(z) {                           // called by app.js after the properties of a room
  if (typeof detailPlanSVG !== 'function' || z.zid === 'SPARE') return;
  const put = (k, v) => { if (v === '') delete z[k]; else z[k] = v; }, roof = PLAN.floorKind === 'terrace';   // open to the sky: no ceiling, lights or wall finish
  dtuGroup('Finishes, ceiling and equipment', 'fin', () => {
    drawingField('Floor finish', dtuNames(DT_STD.floors, v => v.n), z.floorFinish || '', v => put('floorFinish', v));
    if (z.enclosed && !roof) drawingField('Wall finish', dtuNames(DT_STD.wallFinishes, v => v.n), z.wallFinish || '', v => put('wallFinish', v));
    if (!roof) drawingField('Light fitting', dtuNames(Object.fromEntries(Object.keys(DT_STD.lights).map(k => [k, DT_STD.ceiling.items[k][0]])), v => v), z.light || '', v => put('light', v));
    if (!roof) drawingField('Ceiling height', { '': 'Default', ...Object.fromEntries([2300, 2400, 2500, 2600, 2700, 2800, 2900, 3000, 3200, 3500].map(v => [v, v + ' mm'])) }, z.ceilMm ?? '', v => put('ceilMm', v === '' ? '' : +v));
    if (z.enclosed) drawingField('Rounded corners', { '': 'None', 300: '300 mm radius', 600: '600 mm radius', 900: '900 mm radius', 1200: '1200 mm radius' }, z.round ?? '', v => put('round', v === '' ? '' : +v));
    drawingField('Add equipment', { '': 'Choose an item', ...Object.fromEntries(Object.entries(DT_STD.addable).map(([k, v]) => [k, v[0]])) }, '', v => { if (v) dtuAdd(z, v); });
  });
}
function dtuAdd(z, t) {                                  // a real furniture item in the first clear place of the room; it can be moved, rotated, removed and is counted
  const [name, w0, h0] = DT_STD.addable[t], r = z.rect, pad = z.enclosed ? 0.15 : 0.05, doors = ((PLAN.arch && PLAN.arch.doors) || []).filter(d => !d.missing);
  const busy = [...(z.furn || []).map(dtBox), ...(PLAN.cols || []).map(dtColBox), ...PLAN.cores, ...doors.flatMap(d => d.clear || [])], spots = [];
  [[w0, h0], ...(w0 === h0 ? [] : [[h0, w0]])].forEach(([w, h], q) => { for (let x = r.x + pad; x + w <= r.x + r.w - pad + 1e-6; x += 0.1) for (let y = r.y + pad; y + h <= r.y + r.h - pad + 1e-6; y += 0.1) { const b = { x: edSnap(x), y: edSnap(y), w, h }; if (busy.some(e => dtOverlap(e, b, 0.05)) || !dtInsideAll(PLAN, b)) continue; spots.push([Math.min(x - r.x, r.x + r.w - x - w) + Math.min(y - r.y, r.y + r.h - y - h) + q * 0.05, b, q]); } });
  if (!spots.length) { edDrop(); toast(`No clear space for: ${name.toLowerCase()}.`); return; }
  const [, b, q] = spots.sort((a, c) => a[0] - c[0])[0]; z.furn = [...(z.furn || []), { sh: 'r', t, ...b, ...(t === 'csofa' ? { q: q ? 1 : 0 } : {}) }]; z.edited = true; toast(`${name} added. Click it to move or remove it.`);
}
function detailDoorFields(d) {                           // access control; emergency exits stay free
  if (d.kind === 'opening' || d.kind === 'exit') return;
  drawingField('Access control', { '': `Default (${dtAccess(PLAN, { ...d, access: undefined }) ? 'yes' : 'no'})`, yes: 'Yes', no: 'No' }, d.access === true ? 'yes' : d.access === false ? 'no' : '', v => { if (v === '') delete d.access; else d.access = v === 'yes'; }, d.isLocked);
}
/* ---- sheets ---- */
const dtuMeta = (f, annot) => ({ paper: DTU.paper, annot, floor: f && f.name });
const dtuSheets = plan => Object.keys(Detail.sheets).filter(s => plan.floorKind !== 'terrace' || !['ceiling', 'wallfinish'].includes(s));   // a roof has neither
function dtuFloors() {                                   // every floor with their own levels and notes
  if (layoutHidden()) return [];
  if (!S.floors || S.floors.length < 2) return PLAN ? [{ name: '', plan: PLAN, annot: S.floor.annot }] : [];
  return floorPlans(S, PLAN).filter(f => f.plan).map(f => ({ ...f, annot: f.id === activeFloor(S).id ? S.floor.annot : (S.floors.find(q => q.id === f.id) || {}).annot }));
}
function dtuPreview() {
  const box = $('#shPreview'); if (!box || !DTU.open) return; const ready = PLAN && dtuSheets(PLAN).includes(DTU.sheet); $$('#sheetCard .btn').forEach(b => { b.disabled = !ready && b.id !== 'shAll'; });
  if (!ready) { box.innerHTML = '<p class="hint">A roof terrace has no ceiling or wall finish sheet. Choose another sheet.</p>'; return; }
  try { box.innerHTML = Detail.svg(PLAN, DTU.sheet, dtuMeta(null, S.floor.annot)).replace(/ width="\d+mm" height="\d+mm"/, ' style="width:100%;height:auto;display:block;border:1px solid var(--line)"'); } catch (e) { console.warn('Sheet preview failed:', e); box.innerHTML = '<p class="hint">This sheet could not be drawn.</p>'; }
}
function dtuSave(kind) {
  if (!PLAN) return; const name = ext => fname(ext).replace(/\.(\w+)$/, `_${kind === 'all' ? 'sheets' : DTU.sheet}.$1`), meta = dtuMeta(null, S.floor.annot);
  try {
    if (kind === 'svg') return download(name('svg'), Detail.svg(PLAN, DTU.sheet, meta), 'image/svg+xml');
    if (kind === 'dxf') return download(name('dxf'), Detail.dxf(PLAN, DTU.sheet, meta), 'application/dxf');
    if (!window.jspdf) { toast('The PDF library could not load. Check your internet connection and reload.'); return; }
    const list = kind === 'all' ? dtuFloors().flatMap(f => dtuSheets(f.plan).map(s => Detail.build(f.plan, s, dtuMeta(f, f.annot)))) : [Detail.build(PLAN, DTU.sheet, meta)];
    if (!list.length) { toast('There is no floor to draw.'); return; } return download(name('pdf'), Detail.pdfOf(list).output('blob'), 'application/pdf');
  } catch (e) { console.warn('Sheet export failed:', e); toast('The sheet could not be made.'); }
}
/* ---- levels, ramps, raised floors and notes ---- */
const DTU_KIND = { level: ['Level mark', 'levels', ['x', 'y', 'mm', 'label']], ramp: ['Ramp', 'ramps', ['x', 'y', 'w', 'h', 'from', 'to', 'dir']], raised: ['Raised floor', 'raised', ['x', 'y', 'w', 'h', 'mm']], note: ['Site note', 'notes', ['x', 'y', 'text']] };
const DTU_FIELD = { x: 'X from left (m)', y: 'Y from top (m)', w: 'Width (m)', h: 'Depth (m)', mm: 'Level (mm)', from: 'Start level (mm)', to: 'End level (mm)', dir: 'Runs towards', label: 'Name (optional)', text: 'Note' };
function dtuAnnotSet(change) {                           // project data, not layout: the layout on screen stays valid and keeps its manual edits
  const same = PLAN && PLAN.sig === planSig(), a = JSON.parse(JSON.stringify(S.floor.annot || {})); change(a);
  Object.keys(a).forEach(k => { if (a[k] === false || (Array.isArray(a[k]) && !a[k].length)) delete a[k]; }); if (Object.keys(a).length) S.floor.annot = a; else delete S.floor.annot;
  if (same) PLAN.sig = planSig(); renderPlan(); dtuAnnot();
}
function dtuAnnot() {
  const box = $('#anBox'); if (!box) return; const N = S.floor.annot || {}, list = Object.values(DTU_KIND).flatMap(([n, key]) => (N[key] || []).map((q, i) => [n, key, i, q])), [, key, fields] = DTU_KIND[DTU.kind], r = PLAN && ED.sel && PLAN.zones[ED.sel.z] ? PLAN.zones[ED.sel.z].rect : null, pre = { x: r ? r1(r.x + r.w / 2) : '', y: r ? r1(r.y + r.h / 2) : '' };
  box.innerHTML = `<p class="hint">Enter only levels and notes you were given or measured. Positions are in metres from the top-left of the plan.</p>
    ${list.map(([n, k, i, q]) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;padding:3px 0"><span>${esc(n)}: ${esc(q.text || [q.label, q.mm ?? `${q.from} to ${q.to}`].filter(v => v != null && v !== '').join(' '))}${q.text ? '' : ' mm'}</span><button class="btn sm" data-del="${k}:${i}">Remove</button></div>`).join('')}
    <div class="props"><label class="full">Add<select id="anKind">${Object.entries(DTU_KIND).map(([k, v]) => `<option value="${k}" ${k === DTU.kind ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label>
    ${fields.map(f => `<label class="${f === 'text' ? 'full' : ''}">${DTU_FIELD[f]}${f === 'dir' ? '<select data-an="dir"><option value="N">Top</option><option value="E">Right</option><option value="S">Bottom</option><option value="W">Left</option></select>' : `<input data-an="${f}" value="${esc(pre[f] ?? '')}" ${f === 'text' || f === 'label' ? 'maxlength="80"' : 'inputmode="decimal"'}>`}</label>`).join('')}</div>
    <button class="btn sm" id="anAdd">Add to drawing</button>
    <label class="opt-chk" style="margin-top:8px"><input type="checkbox" id="anOk" ${N.verified ? 'checked' : ''}> Outline, columns and cores were checked on site (removes "AS SITE")</label>`;
  $('#anKind').onchange = e => { DTU.kind = e.target.value; dtuAnnot(); }; $('#anOk').onchange = e => dtuAnnotSet(a => { a.verified = e.target.checked; });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const [k, i] = b.dataset.del.split(':'); dtuAnnotSet(a => { a[k].splice(+i, 1); }); });
  $('#anAdd').onclick = () => {
    const q = {}; let bad = ''; box.querySelectorAll('[data-an]').forEach(e => { const f = e.dataset.an, v = e.value.trim(); if (f === 'dir' || f === 'text') q[f] = v; else if (f === 'label') { if (v) q.label = v; } else { q[f] = v === '' ? NaN : +v; if (!isFinite(q[f])) bad = bad || `Enter a number for: ${DTU_FIELD[f]}.`; } });
    if (!bad && 'text' in q && !q.text) bad = 'Enter the note.'; if (!bad && (q.w <= 0 || q.h <= 0)) bad = 'Width and depth must be more than zero.'; if (!bad && 'from' in q && q.from === q.to) bad = 'Start and end level are the same.';
    if (!bad && typeof pip === 'function' && PLAN && !pip([q.x + (q.w || 0) / 2, q.y + (q.h || 0) / 2], PLAN.pts)) bad = 'That position is outside the floor.'; if (bad) { toast(bad); return; }
    dtuAnnotSet(a => { a[key] = [...(a[key] || []), q]; });
  };
}
(function dtuInit() {
  const c = $('#sheetCard'); if (!c) return;
  $('#shSheet').innerHTML = Object.entries(Detail.sheets).map(([k, n]) => `<option value="${k}">${n.charAt(0) + n.slice(1).toLowerCase()}</option>`).join('');
  $('#shSheet').onchange = e => { DTU.sheet = e.target.value; dtuPreview(); }; $('#shPaper').onchange = e => { DTU.paper = e.target.value; dtuPreview(); };
  $('#shPdf').onclick = () => dtuSave('pdf'); $('#shAll').onclick = () => dtuSave('all'); $('#shDxf').onclick = () => dtuSave('dxf'); $('#shSvg').onclick = () => dtuSave('svg');
  $('#shPrevBox').ontoggle = e => { DTU.open = e.target.open; dtuPreview(); }; $('#anWrap').ontoggle = e => { if (e.target.open) dtuAnnot(); };
})();
