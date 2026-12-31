/* The frame around the Layout canvas: where the floor switcher sits, side panel tabs, popovers, zoom buttons and focus.
   Loaded before app.js; everything here runs after it. */
const POPS = [['#floorMgrBtn', '#floorMgr'], ['#keysBtn', '#keysPop']];

/* the switcher is a strip under the steps, and docks on the canvas while a layout is shown */
function uiDock() {
  const on = S.step === 5 && !layoutHidden(), bar = $('#floorBar'), home = $(on ? '#levelSlot' : '#floorHome');
  document.body.classList.toggle('planning', on);
  if (bar.parentElement !== home) home.append(bar);
}
/* marks the page while a step opens; the motion itself is in the style sheet */
let enterT = 0;
function uiEnter() { document.body.classList.toggle('entering', true); clearTimeout(enterT); enterT = setTimeout(() => document.body.classList.toggle('entering', false), 900); }
const btnText = (b, t) => { (b.querySelector('.lb') || b).textContent = t; };   // keeps the icon
function sideTab(name) {
  $$('[data-side]').forEach(b => { const on = b.dataset.side === name; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  $$('[data-side-panel]').forEach(p => { p.hidden = p.dataset.sidePanel !== name; });
}
function popShow([btn, pop], on) { $(pop).hidden = !on; $(btn).setAttribute('aria-expanded', on); }
function uiPressed() { $$('.seg button,[data-tool],.style-card,#edAdd,#tglFurn,#tglLabels,[data-snap]').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on'))); }
function zoomPlan(k) {
  const v = view.plan; if (!v) return;
  view.plan = [v[0] + v[2] * (1 - k) / 2, v[1] + v[3] * (1 - k) / 2, v[2] * k, v[3] * k]; applyVB($('#planSvg'), 'plan');
}
function shellInit() {
  POPS.forEach(p => { $(p[0]).onclick = () => popShow(p, $(p[1]).hidden); });
  document.addEventListener('pointerdown', e => {
    if ($('#planSvg').contains(e.target) && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();   // a typed value is taken, and the keys act on the plan
    if (!$('#floorTabs').contains(e.target)) POPS.forEach(p => { if (!$(p[1]).hidden && !$(p[1]).contains(e.target) && !$(p[0]).contains(e.target)) popShow(p, false); });
    const d = $('#floorCheck details[open]'); if (d && !d.contains(e.target)) d.open = false;
  }, true);
  document.addEventListener('keydown', e => {               // Esc closes what is open first, then leaves a field, then deselects (app.js)
    if (e.key !== 'Escape') return;
    const p = POPS.find(p => !$(p[1]).hidden), d = $('#floorCheck details[open]');
    if (p || d) { e.stopPropagation(); if (p) { popShow(p, false); $(p[0]).focus(); } else { d.open = false; d.querySelector('summary').focus(); } return; }
    const t = e.target;
    if (S.step === 5 && t.matches && t.matches('#zoneInfo input')) { e.stopPropagation(); if (t.type !== 'checkbox') t.value = t.defaultValue; t.blur(); ED.sel = ED.bsel = ED.dsel = null; renderPlan(); }
  }, true);
  $('#zoneInfo').addEventListener('keydown', e => {         // committing a value draws the panel again: put the focus where it was going
    if (e.key !== 'Tab' && e.key !== 'Enter') return;
    const t = e.target; if (!t.id || !t.matches('input,select')) return;
    const l = [...$('#zoneInfo').querySelectorAll('input[id],select[id],button[id]')].filter(q => !q.disabled && !q.readOnly && q.offsetParent), n = l[l.indexOf(t) + (e.key === 'Enter' ? 0 : e.shiftKey ? -1 : 1)];
    if (n) setTimeout(() => { if (t.isConnected) return; const q = document.getElementById(n.id); if (q) { q.focus(); if (q.type === 'number') q.select(); } }, 0);
  });
  $('#sideTabs').addEventListener('click', e => { const b = e.target.closest('[data-side]'); if (b) sideTab(b.dataset.side); });
  $('#sideTabs').addEventListener('keydown', e => {
    const l = $$('[data-side]'), i = l.indexOf(e.target), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: l.length - 1 }[e.key]; if (i < 0 || n == null) return;
    e.preventDefault(); e.stopPropagation(); const b = l[(n + l.length) % l.length]; sideTab(b.dataset.side); b.focus();
  });
  $('#zoomIn').onclick = () => zoomPlan(1 / 1.25); $('#zoomOut').onclick = () => zoomPlan(1.25);
  ['click', 'keyup'].forEach(k => document.addEventListener(k, uiPressed));
  sideTab('inspect');
}
