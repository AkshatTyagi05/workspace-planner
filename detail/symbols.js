/* Original furniture symbols, drawn in code (no third-party CAD blocks).
   Turns the engine's furn items {sh, t, x,y,w,h | cx,cy,r} into detailed linework. Chairs face the nearest table or desk. */
const DT_SEAT = /^(task|xchair|vchair|hchair|mchair2|bchair|cchair|mchair|uchair|tchair|cafechair|rchair|gchair)$/;
const DT_WORKTOP = /desk|table|counter|^htable$|^media$|^disc$|^docdesk$/;
function dtPlace(prims, cx, cy, ang) {                 // local frame: chair faces -y
  const c = Math.cos(ang), s = Math.sin(ang), T = ([u, v]) => [cx + u * c - v * s, cy + u * s + v * c];
  return prims.map(p => p.k === 'c' ? { ...p, c: T(p.c) } : { ...p, pts: p.pts.map(T) });
}
function dtChair(r, arms) {
  const s = r * 1.8, L = 'F-SEAT', out = [dtRounded(-s / 2, -s / 2, s, s * 0.86, s * 0.22, L)];
  out.push({ k: 'p', close: true, layer: L, pts: [[-s * 0.46, s * 0.36], [-s * 0.25, s * 0.46], [0, s * 0.5], [s * 0.25, s * 0.46], [s * 0.46, s * 0.36], [s * 0.42, s * 0.3], [0, s * 0.4], [-s * 0.42, s * 0.3]] });
  if (arms) [-1, 1].forEach(k => out.push(dtRounded(k * s * 0.5 - s * 0.07, -s * 0.3, s * 0.14, s * 0.55, s * 0.06, L, { fill: '#fff' })));
  return out;
}
const dtNearest = (cx, cy, tops) => {
  let best = null, bd = 1.3;
  tops.forEach(t => {
    const x = t.sh === 'c' ? t.cx : Math.max(t.x, Math.min(cx, t.x + t.w)), y = t.sh === 'c' ? t.cy : Math.max(t.y, Math.min(cy, t.y + t.h));
    const d = Math.hypot(x - cx, y - cy) - (t.sh === 'c' ? t.r : 0);
    if (d < bd) { bd = d; best = [x, y]; }
  });
  return best;
};
function dtSofa(f, seats) {                             // back along the long side, one cushion per seat
  const L = 'F-FURN', hz = f.w >= f.h, len = hz ? f.w : f.h, dep = hz ? f.h : f.w, n = seats || Math.max(1, Math.round(len / 0.7));
  const R = (u, v, lu, lv) => hz ? dtRounded(f.x + u, f.y + v, lu, lv, 0.07, L) : dtRounded(f.x + v, f.y + u, lv, lu, 0.07, L);
  const out = [R(0, 0, len, dep), R(0, 0, 0.14, dep), R(len - 0.14, 0, 0.14, dep), R(0.14, 0, len - 0.28, dep * 0.24)];
  for (let i = 0; i < n; i++) out.push(R(0.14 + i * (len - 0.28) / n, dep * 0.24, (len - 0.28) / n, dep * 0.74));
  return out;
}
const DT_SPECIAL = {
  desk: f => [dtRect(f.x, f.y, f.w, f.h, 'F-FURN', { fill: '#fff' }), dtCircle(f.x + f.w / 2, f.y + f.h / 2, 0.035, 'F-FURN')],
  ped: f => [dtRect(f.x, f.y, f.w, f.h, 'F-FURN'), dtLine([f.x, f.y + f.h * 0.8], [f.x + f.w, f.y + f.h * 0.8], 'F-FURN')],
  screen: f => [dtRect(f.x, f.y, f.w, f.h, 'F-FURN', { fill: '#000' })],
  sofa: f => dtSofa(f), psofa: f => dtSofa(f, 3), wsofa: f => dtSofa(f, 3), xsofa: f => dtSofa(f, 3), arm: f => dtSofa(f, 1), recliner: f => dtSofa(f, 1),
  tvc: f => [dtRect(f.x, f.y, f.w, f.h, 'F-FURN'), dtLine([f.x + f.w * 0.2, f.y + f.h / 2], [f.x + f.w * 0.8, f.y + f.h / 2], 'F-FURN', 'thick')],
  tt: f => [dtRect(f.x, f.y, f.w, f.h, 'F-FURN'), dtLine([f.x + f.w / 2, f.y - 0.1], [f.x + f.w / 2, f.y + f.h + 0.1], 'F-FURN', 'med')],
  bed: f => [dtRounded(f.x, f.y, f.w, f.h, 0.08, 'F-FURN'), dtRounded(f.x + 0.08, f.y + 0.08, 0.38, f.h - 0.16, 0.1, 'F-FURN')],
  locker: f => [dtRect(f.x, f.y, f.w, f.h, 'F-FURN'), dtLine([f.x, f.y], [f.x + f.w, f.y + f.h], 'F-FURN')],
  hvac: f => { const x = f.x + f.w / 2, y = f.y + f.h / 2, r = Math.min(f.w, f.h) * 0.36; return [{ ...dtRect(f.x - 0.12, f.y - 0.12, f.w + 0.24, f.h + 0.24, 'F-FURN', { pen: 'thin' }), dash: '4 3' }, dtRect(f.x, f.y, f.w, f.h, 'F-FURN', { pen: 'med' }), dtCircle(x, y, r, 'F-FURN'), dtCircle(x, y, r * 0.2, 'F-FURN'), dtLine([x - r * 0.7, y - r * 0.7], [x + r * 0.7, y + r * 0.7], 'F-FURN'), dtLine([x + r * 0.7, y - r * 0.7], [x - r * 0.7, y + r * 0.7], 'F-FURN')]; },   // condenser on its plinth, fan on top
  turnstile: f => { const hz = f.w > f.h, x = f.x + f.w / 2, y = f.y + f.h / 2, g = Math.min(f.w, f.h) / 2 + 0.24, wing = s => hz ? dtLine([x, y + s * f.h / 2], [x, y + s * g], 'A-GLASS', 'med') : dtLine([x + s * f.w / 2, y], [x + s * g, y], 'A-GLASS', 'med'); return [dtRounded(f.x, f.y, f.w, f.h, 0.08, 'F-FURN', { fill: '#fff' }), hz ? dtLine([f.x + 0.1, y], [f.x + f.w - 0.1, y], 'F-FURN') : dtLine([x, f.y + 0.1], [x, f.y + f.h - 0.1], 'F-FURN'), wing(-1), wing(1)]; }
};
const DT_CABINET = /cred|store|file|side|^av$|rack|almirah|printc|cab|pcounter|media/;
function dtItem(f, tops) {                             // linework for one furn item
  const out = [];
  if (f.sh === 'c') {
    if (DT_SEAT.test(f.t)) {
      const to = dtNearest(f.cx, f.cy, tops), ang = to ? Math.atan2(to[1] - f.cy, to[0] - f.cx) + Math.PI / 2 : 0;
      out.push(...dtPlace(dtChair(f.r, f.t !== 'tchair' && f.t !== 'cafechair'), f.cx, f.cy, ang));
    } else { out.push(dtCircle(f.cx, f.cy, f.r, DT_WORKTOP.test(f.t) ? 'F-FURN' : 'F-SEAT', { fill: '#fff' })); if (/stool|pouf|bean/.test(f.t)) out.push(dtCircle(f.cx, f.cy, f.r * 0.65, 'F-SEAT')); }
  } else if (DT_SPECIAL[f.t]) out.push(...DT_SPECIAL[f.t](f, tops));
  else if (f.sh === 'rr') out.push(dtRounded(f.x, f.y, f.w, f.h, Math.min(f.w, f.h) / 2, 'F-FURN'));
  else {
    out.push(dtRect(f.x, f.y, f.w, f.h, 'F-FURN'));
    if (DT_CABINET.test(f.t)) out.push(dtLine([f.x, f.y], [f.x + f.w, f.y + f.h], 'F-FURN'), dtLine([f.x + f.w, f.y], [f.x, f.y + f.h], 'F-FURN'));
    else if (/table/.test(f.t) && f.w * f.h > 0.9) out.push(dtRect(f.x + f.w * 0.35, f.y + f.h * 0.4, f.w * 0.3, f.h * 0.2, 'F-FURN'));   // cable tray
  }
  return out;
}
const dtTops = z => (z.furn || []).filter(f => DT_WORKTOP.test(f.t));
const dtFurniture = plan => (plan.zones || []).flatMap(z => { const tops = dtTops(z); return (z.furn || []).flatMap(f => { const o = dtBox(f), b = { t: f.t, x: o.x, y: o.y }; return dtItem(f, tops).map(p => ({ ...p, b })); }); });   // b: the item a line belongs to, so DXF can keep it as one block
