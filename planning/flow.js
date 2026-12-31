/* Inputs first, then generate: step order, inline validation, the Step 5 input summary and generateLayouts().
   S.generated = the user has asked for a layout. S.done = steps left through Next with valid input. Neither is part of planSig().
   FLOW.stale = inputs changed since the last Generate. FLOW.held = hand-edited layouts put aside by such a change, by floor id. */
const FLOW = { stale: false, held: {}, press: null, errKey: '' };
const FLOW_NAMES = ['', 'Floor plate', 'Workspace profile', 'Areas to include', 'Program & fit', 'Layout & export'];

/* ---------- validation: [{ at: selector the message goes under (null = already shown), msg }] ---------- */
function flowDimErrors() {                                 // reads the fields: a size that is too small is not taken over into the project
  const min = r1(toU(3));
  return [['#dimL', 'Length'], ['#dimW', 'Width']].filter(([s]) => !(num($(s).value) >= min)).map(([at, n]) => ({ at, msg: `${n} must be at least ${min} ${uL()}.` }));
}
function flowErrors(n) {
  const f = S.floor, out = [];
  if (n === 1) {
    if (f.method === 'dims') { if (S.step === 1) out.push(...flowDimErrors()); }
    else {
      const at = f.method === 'trace' ? '#traceRow' : '#ptsText', b = bbox(floorPts(S));
      if (tool.mode === 'outline' && tool.pts.length) out.push({ at, msg: 'The outline is not closed. Click its first point to close it.' });
      else if (!f.pts || f.pts.length < 3) out.push({ at, msg: f.method === 'trace' ? 'Draw the floor outline and close it on its first point.' : 'Enter at least 3 vertices, then Apply coordinates.' });
      else if (b.w < 2.99 || b.h < 2.99) out.push({ at, msg: `The floor must be at least ${fmtL(3)} in both directions.` });
    }
    if (!REFIT.ok) out.push({ at: null, msg: REFIT.message });
    else if (!out.length) {
      const pts = floorPts(S), t = 0.3, off = (f.cores || []).filter(c => { const a = Math.min(t, c.w / 2), d = Math.min(t, c.h / 2); return [[c.x + a, c.y + d], [c.x + c.w - a, c.y + d], [c.x + c.w - a, c.y + c.h - d], [c.x + a, c.y + c.h - d]].some(p => !(pip(p, pts) || onEdge(p, pts, 0.02))); });
      if (off.length) out.push({ at: '#exclList', msg: `Outside the floor: ${[...new Set(off.map(c => (EXCL[c.type] || EXCL.core).n))].join(', ')}. Move, resize or remove ${off.length > 1 ? 'them' : 'it'}.` });
    }
  }
  if (n === 2 && !((S.step === 2 ? num($('#hc').value) : S.profile.hc) >= 1)) out.push({ at: '#hc', msg: 'Headcount must be at least 1.' });
  if (n === 3 && activeFloor(S).kind !== 'terrace' && !flowProgram().rows.some(r => r.on && r.qty > 0)) out.push({ at: '#zoneErr', msg: 'Turn on at least one area.' });
  return out;
}
const flowProgram = () => program({ ...S, zones: JSON.parse(JSON.stringify(S.zones)) });   // a copy: program() fills in S.zones
const flowDone = n => (S.done || []).includes(n);
const flowMark = n => { if (!flowDone(n)) S.done = [...(S.done || []), n]; };
function flowFirst() { for (let n = 1; n < 5; n++) if (!flowDone(n) || flowErrors(n).length) return n; return 5; }   // first step that is not complete

/* ---------- tabs and inline messages ---------- */
function flowSync() {
  const f = flowFirst();
  $$('#steps button').forEach(b => { const n = +b.dataset.s; b.disabled = n > f; b.title = n > f ? `Complete step ${f}, ${FLOW_NAMES[f]}, first` : ''; });
  const errs = S.step < 5 ? flowErrors(S.step) : [], key = JSON.stringify([S.step, errs]);
  if (key === FLOW.errKey) return; FLOW.errKey = key;
  $$('.f-err').forEach(e => e.remove()); $$('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  errs.forEach(e => {
    const a = e.at && $(e.at); if (!a) return;
    const d = document.createElement('span'); d.className = 'f-err'; d.setAttribute('role', 'alert'); d.textContent = e.msg; a.after(d);
    if (a.matches('input,select,textarea')) a.setAttribute('aria-invalid', 'true');
  });
}
function flowNext(n) {                                     // Back moves freely; Next completes the step when its input is valid
  const cur = S.step;
  if (n > cur) {
    const errs = flowErrors(cur);
    if (errs.length) { flowSync(); const a = $(errs[0].at || '#plateMsg'); if (a) { a.scrollIntoView({ block: 'center' }); if (a.matches('input,select,textarea')) a.focus(); } return; }
    flowMark(cur);
  }
  go(n);
}

/* ---------- Enter and auto-advance ---------- */
const flowFields = n => { const s = $(`section.step[data-s="${n}"]`); return [...(s.querySelector('.side-scroll') || s).querySelectorAll('input,select,textarea')].filter(e => e.type !== 'file' && !e.disabled && !e.closest('details') && e.offsetParent); };
function flowAdvance(el) {                                 // the last input of step 1 or 2 was committed
  const n = S.step; if (n > 2 || flowDone(n) || flowFields(n).pop() !== el || flowErrors(n).length) return false;
  flowMark(n); go(n + 1); return true;
}
function flowInit() {
  document.addEventListener('pointerdown', e => { FLOW.press = e.target.closest ? e.target.closest('button,a,input,select,textarea,summary,svg') : null; }, true);
  ['pointerup', 'pointercancel'].forEach(k => document.addEventListener(k, () => { FLOW.press = null; }, true));
  document.addEventListener('change', e => { if (!(FLOW.press && FLOW.press !== e.target)) flowAdvance(e.target); flowSync(); });   // leaving the field by clicking another control: that click decides
  ['click', 'keyup'].forEach(k => document.addEventListener(k, () => flowSync()));
  document.addEventListener('keydown', e => {
    const t = e.target, n = S.step; if (e.key !== 'Enter' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || n > 3 || !t.matches || !t.matches('input,select')) return;
    const i = flowFields(n).indexOf(t); if (i < 0) return;
    e.preventDefault(); FLOW.press = null; t.blur();       // commits the value; the list may be drawn again
    if (S.step !== n) return; flowSync();
    if (t.isConnected && t.getAttribute('aria-invalid')) { t.focus(); return; }
    if (flowAdvance(t)) return;
    const next = flowFields(n)[i + 1]; if (next) { next.focus(); if (next.type === 'number') next.select(); }
  });
  $('#inputSummary').addEventListener('click', e => {
    const b = e.target.closest('[data-edit],#btnGenerate,#btnKeep'); if (!b) return;
    if (b.id === 'btnKeep') keepLayout();
    else if (b.id === 'btnGenerate') {
      b.disabled = true; b.textContent = 'Generating…'; $('#inputSummary').setAttribute('aria-busy', 'true');
      setTimeout(() => { if (S.step === 5 && layoutHidden()) generateLayouts(); }, 40);   // lets the busy state show first
    } else if (b.dataset.edit === 'floors') { $('#floorBar').scrollIntoView({ block: 'center' }); popShow(POPS[0], true); $('#floorName').focus(); }
    else { go(+b.dataset.edit); const a = b.dataset.at && $(b.dataset.at); if (a) { a.scrollIntoView({ block: 'center' }); if (a.offsetParent && a.matches('input,select')) a.focus(); } }
  });
}

/* ---------- is there a layout to show? ---------- */
const flowHeld = () => FLOW.held[activeFloor(S).id];
const layoutHidden = () => !S.generated || FLOW.stale || !!flowHeld();
function layoutDue() {                                     // true = Step 5 shows the inputs and waits for Generate
  if (!S.generated) return true;
  if (PLAN && PLAN.sig !== planSig()) invalidate();
  const h = flowHeld();
  if (h && h.sig === planSig()) { PLAN = h; delete FLOW.held[activeFloor(S).id]; FLOW.stale = false; }   // the change was taken back
  return layoutHidden();
}
function flowReset(generated) { S.generated = generated; FLOW.stale = false; FLOW.held = {}; if (generated) S.done = [1, 2, 3, 4]; }

function generateLayouts() {
  for (let n = 1; n < 5; n++) { const e = flowErrors(n)[0]; if (e) { if (S.step !== n) go(n); flowSync(); toast(e.msg); return false; } }
  const id = activeFloor(S).id, was = [S.generated, FLOW.stale, FLOW.held[id]];
  S.generated = true; S.done = [1, 2, 3, 4]; FLOW.stale = false; delete FLOW.held[id]; PLAN = null;
  try { go(5); return true; }                              // builds the open floor; renderPlan() starts the option tiles
  catch (e) {
    console.warn('Layout failed:', e); PLAN = null; [S.generated, FLOW.stale] = was; if (was[2]) FLOW.held[id] = was[2]; if (S.generated) FLOW.stale = true;
    go(5); toast('The layout could not be built from these inputs: ' + e.message); return false;
  }
}
function flowSameOutline(p) { try { return JSON.stringify(floorPts({ floor: JSON.parse(p.sig)[0] })) === JSON.stringify(floorPts(S)); } catch (e) { return false; } }
function keepLayout() {
  const h = flowHeld(); if (!h || !flowSameOutline(h)) return;
  PLAN = h; PLAN.sig = planSig(); delete FLOW.held[activeFloor(S).id]; FLOW.stale = false; go(5);
}

/* ---------- Step 5 before generating ---------- */
function showInputs() {
  uiDock(); const box = $('#inputSummary'); $('#planMain').style.display = 'none'; box.hidden = false; box.removeAttribute('aria-busy');
  ED.sel = ED.bsel = ED.dsel = null; $('#floorCheck').innerHTML = '';
  const f = S.floor, p = S.profile, st = areaStats(S), b = bbox(floorPts(S)), pr = flowProgram(), kind = activeFloor(S).kind, terrace = kind === 'terrace', fl = floorList(S), held = flowHeld(), keep = held && flowSameOutline(held);
  const shape = f.method === 'dims' ? $(`#shape option[value="${f.shape}"]`).textContent : f.method === 'trace' ? 'Traced outline' : 'Outline from coordinates';
  const fit = pr.fit <= 0.92 ? ['ok', 'Fits'] : pr.fit <= 1 ? ['warn', 'Tight'] : ['bad', 'Over capacity'];
  const block = (title, step, at, body) => `<div class="sum-block"><h4>${title}<button class="linkbtn" data-edit="${step}" data-at="${at}" aria-label="Edit ${title.toLowerCase()}">Edit</button></h4>${body}</div>`;
  const cols = st.colRows.filter(r => r.qty), on = pr.rows.filter(r => r.on && r.qty > 0);
  box.innerHTML = `<h3>${S.generated ? 'Inputs changed' : 'Check your inputs'}</h3>
    <p class="hint">${S.generated ? 'The layout was made from earlier inputs. Generate again to use the ones below.' : 'The layouts are built from these inputs when you press Generate layouts.'}</p>
    ${held ? `<div class="warnbox" role="alert">You edited this layout by hand. Generating again discards those edits.${keep ? '' : ' It cannot be kept, because the floor outline has changed.'}</div>` : ''}
    <div class="sum-grid">
      ${block('Floor plate', 1, '#dimL', `<p><b>${fmtL(b.w)} × ${fmtL(b.h)}</b>, ${esc(shape)}</p><p>${fmtA(st.gross)} gross, ${fmtA(st.usable)} usable</p>`)}
      ${block('Exclusions', 1, '#exclList', st.exclRows.length ? `<p>${st.exclRows.map(r => `${esc(r.name)}${r.n > 1 ? ' × ' + r.n : ''}`).join(', ')}</p><p>${fmtA(st.exclTotal)}, ${f.coreMode === 'vary' ? 'each layout may move them' : 'fixed in every layout'}</p>` : '<p>None</p>')}
      ${block('Columns', 1, '#colList', cols.length ? `<p>${cols.map(r => `${esc(r.tag)} ${esc(r.mat)} × ${r.qty}`).join(', ')}</p>` : '<p>None</p>')}
      ${terrace ? '' : block('Entrance', 1, '#entSide', `<p>${esc($(`#entSide option[value="${f.ent.side}"]`).textContent)} side, ${Math.round(f.ent.pos * 100)}% along, ${esc((ENTRANCE_STYLES[f.ent.style] || ENTRANCE_STYLES.double_leaf).label.toLowerCase())}</p>`)}
      ${block('Floors', 'floors', '', `<p>${fl.map(q => esc(q.name)).join(', ')}</p><p>Open now: <b>${esc(activeFloor(S).name)}</b></p>`)}
      ${terrace ? '' : block('People', 2, '#hc', `<p><b>${p.hc}</b> today + ${p.growth}% growth = <b>${pr.P.hc}</b> planned</p><p>${pr.P.lead} in private cabins</p>`)
        + block('Work style and desks', 2, '#deskSize', `<p>${esc(STYLES[p.style].label)}</p><p>${Math.round(p.deskW * 1000)} × ${Math.round(p.deskD * 1000)} mm desks, ${p.sharing} per person, ${pr.P.desks} desks</p>`)
        + block('Fit', 4, '', `<p><span class="pill ${fit[0]}">${fit[1]}</span> ${Math.round(pr.fit * 100)}% of the usable area</p><p>${fmtA(pr.gross)} needed, ${fmtA(pr.usable)} available</p>`)}
    </div>
    ${terrace ? '<p class="hint">The workspace profile and areas do not affect a terrace.</p>' : block('Areas', 3, '', `<ul class="sum-areas">${on.map(r => `<li><span>${esc(r.z.name)}</span><b>${r.qty}</b></li>`).join('') || '<li>None</li>'}</ul>`)}
    <div class="sum-act"><button class="btn primary" id="btnGenerate">${S.generated ? 'Generate again' : 'Generate layouts'}</button>${keep ? '<button class="btn" id="btnKeep">Keep current layout</button>' : ''}</div>`;
}
function hideInputs() { $('#inputSummary').hidden = true; $('#planMain').style.display = ''; uiDock(); }
