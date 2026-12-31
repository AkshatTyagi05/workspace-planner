/* Special spaces: pantry and cafeteria equipment, gym and games, planters, curved seating. Drawn in code, sizes from the furniture item.
   Also access-control and switch points, worked out from the doors. */
const DT_EQ = {                                          // appliance symbols in a box (x, y, w, h)
  sink: (x, y, w, h) => [dtRounded(x + w * 0.1, y + h * 0.15, w * 0.8, h * 0.7, 0.05, 'F-FURN'), dtCircle(x + w / 2, y + h / 2, 0.03, 'F-FURN')],
  hob: (x, y, w, h) => [dtRect(x + w * 0.05, y + h * 0.1, w * 0.9, h * 0.8, 'F-FURN'), ...[0.28, 0.72].map(u => dtCircle(x + w * (w >= h ? u : 0.5), y + h * (w >= h ? 0.5 : u), Math.min(w, h) * 0.2, 'F-FURN'))],
  coffee: (x, y, w, h) => [dtRect(x + w * 0.1, y + h * 0.15, w * 0.8, h * 0.7, 'F-FURN'), dtCircle(x + w / 2, y + h / 2, Math.min(w, h) * 0.18, 'F-FURN')],
  micro: (x, y, w, h) => [dtRect(x + w * 0.05, y + h * 0.15, w * 0.9, h * 0.7, 'F-FURN'), dtRect(x + w * 0.15, y + h * 0.27, w * 0.7, h * 0.46, 'F-FURN')],
  water: (x, y, w, h) => [dtRect(x + w * 0.1, y + h * 0.15, w * 0.8, h * 0.7, 'F-FURN'), dtCircle(x + w / 2, y + h / 2, Math.min(w, h) * 0.28, 'F-FURN')],
  fridge: (x, y, w, h) => [dtRect(x, y, w, h, 'F-FURN'), dtLine([x, y], [x + w, y + h], 'F-FURN'), w >= h ? dtLine([x, y + h * 0.88], [x + w, y + h * 0.88], 'F-FURN') : dtLine([x + w * 0.88, y], [x + w * 0.88, y + h], 'F-FURN')],
  bain: (x, y, w, h) => { const hz = w >= h, n = 3; return Array.from({ length: n }, (_, i) => hz ? dtRounded(x + w * (i + 0.08) / n, y + h * 0.2, w * 0.84 / n, h * 0.6, 0.03, 'F-FURN') : dtRounded(x + w * 0.2, y + h * (i + 0.08) / n, w * 0.6, h * 0.84 / n, 0.03, 'F-FURN')); }
};
function dtCounter(f, list) {                            // appliances side by side along a counter, as many as fit; the rest stays worktop
  const hz = f.w >= f.h, L = hz ? f.w : f.h, D = hz ? f.h : f.w, out = [dtRect(f.x, f.y, f.w, f.h, 'F-FURN')]; let fit = [], sum = 0;
  list.forEach(([t, w]) => { if (sum + w + 0.1 <= L) { fit.push([t, w]); sum += w; } });
  const gap = (L - sum) / (fit.length + 1); let u = gap;
  fit.forEach(([t, w]) => { out.push(...(hz ? DT_EQ[t](f.x + u, f.y, w, D) : DT_EQ[t](f.x, f.y + u, D, w))); u += w + gap; }); return out;
}
const dtAlong = (f, draw) => {                           // draw(L, D) works in a frame with u along the long side
  const hz = f.w >= f.h, T = ([u, v]) => hz ? [f.x + u, f.y + v] : [f.x + f.w - v, f.y + u];
  return draw(Math.max(f.w, f.h), Math.min(f.w, f.h)).map(p => p.k === 'c' ? { ...p, c: T(p.c) } : { ...p, pts: p.pts.map(T) });
};
function dtBench(f, hz, up) {                            // up: seat towards smaller x or y, back on the other side
  const L = hz ? f.w : f.h, D = hz ? f.h : f.w, B = D * 0.24, n = Math.max(1, Math.round(L / 0.6)), R = (u, v, l, d, r) => { const q = up ? D - v - d : v; return hz ? dtRounded(f.x + u, f.y + q, l, d, r, 'F-FURN') : dtRounded(f.x + q, f.y + u, d, l, r, 'F-FURN'); };
  return [R(0, 0, L, B, 0.04), ...Array.from({ length: n }, (_, i) => R(i * L / n, B, L / n, D - B, 0.06))];
}
Object.assign(DT_SPECIAL, {
  pcounter: f => dtCounter(f, DT_STD.equip.pantry), servery: f => dtCounter(f, DT_STD.equip.servery), fridge: f => DT_EQ.fridge(f.x, f.y, f.w, f.h),
  vending: f => [dtRect(f.x, f.y, f.w, f.h, 'F-FURN'), dtRect(f.x + f.w * 0.12, f.y + f.h * 0.12, f.w * 0.76, f.h * 0.76, 'F-FURN'), dtLine([f.x, f.y + f.h], [f.x + f.w, f.y], 'F-FURN')],
  planter: f => { const n = Math.max(1, Math.round(Math.max(f.w, f.h) / Math.max(0.3, Math.min(f.w, f.h)))); return dtAlong(f, (L, D) => [dtRect(0, 0, L, D, 'F-FURN'), ...Array.from({ length: n }, (_, i) => i).flatMap(i => { const c = [L * (i + 0.5) / n, D / 2], r = Math.min(D, L / n) * 0.42; return Array.from({ length: 6 }, (_, j) => { const a = j * Math.PI / 3; return dtLine(c, [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)], 'F-FURN'); }); })]); },
  tread: f => dtAlong(f, (L, D) => [dtRounded(0, 0, L, D, 0.08, 'F-FURN'), dtRect(L * 0.06, D * 0.18, L * 0.7, D * 0.64, 'F-FURN'), dtRect(L * 0.82, D * 0.1, L * 0.1, D * 0.8, 'F-FURN'), dtLine([L * 0.5, D * 0.08], [L * 0.82, D * 0.08], 'F-FURN', 'med'), dtLine([L * 0.5, D * 0.92], [L * 0.82, D * 0.92], 'F-FURN', 'med')]),
  cycle: f => dtAlong(f, (L, D) => [dtRounded(L * 0.05, D * 0.4, L * 0.9, D * 0.2, 0.05, 'F-FURN'), dtCircle([L * 0.75][0], D / 2, D * 0.24, 'F-FURN'), dtRounded(L * 0.18, D * 0.3, L * 0.2, D * 0.4, 0.08, 'F-FURN'), dtLine([L * 0.8, D * 0.08], [L * 0.8, D * 0.92], 'F-FURN', 'med'), dtLine([L * 0.12, D * 0.15], [L * 0.12, D * 0.85], 'F-FURN')]),
  foos: f => dtAlong(f, (L, D) => [dtRect(0, D * 0.12, L, D * 0.76, 'F-FURN'), dtRect(L * 0.06, D * 0.2, L * 0.88, D * 0.6, 'F-FURN'), ...Array.from({ length: 8 }, (_, i) => dtLine([L * (0.13 + i * 0.106), i % 2 ? 0 : D * 0.12], [L * (0.13 + i * 0.106), i % 2 ? D * 0.88 : D], 'F-FURN'))]),
  printc: f => dtAlong(f, (L, D) => [dtRect(0, 0, L, D, 'F-FURN'), dtRect(L * 0.08, D * 0.12, Math.min(0.7, L * 0.4), D * 0.76, 'F-FURN'), dtRect(L * 0.08 + 0.08, D * 0.25, Math.min(0.7, L * 0.4) - 0.16, D * 0.3, 'F-FURN'), dtLine([L * 0.62, 0], [L * 0.62, D], 'F-FURN')]),
  bbench: (f, tops) => {                                 // booth bench: the high back is on the side away from its table
    const x = f.x + f.w / 2, y = f.y + f.h / 2, hz = f.w >= f.h, to = dtNearest(x, y, tops || []) || [x, y + 1], up = hz ? to[1] < y : to[0] < x;   // up: the table is on the low side
    return dtBench(f, hz, up);
  },
  booth: f => {                                          // two benches facing each other across a table
    const hz = f.w < f.h, D = (hz ? f.h : f.w) * 0.29, a = hz ? { ...f, h: D } : { ...f, w: D }, b = hz ? { ...f, y: f.y + f.h - D, h: D } : { ...f, x: f.x + f.w - D, w: D };
    return [...dtBench(a, hz, false), ...dtBench(b, hz, true), hz ? dtRounded(f.x + 0.06, f.y + D + 0.06, f.w - 0.12, f.h - 2 * D - 0.12, 0.05, 'F-FURN') : dtRounded(f.x + D + 0.06, f.y + 0.06, f.w - 2 * D - 0.12, f.h - 0.12, 0.05, 'F-FURN')];
  },
  csofa: f => {                                          // half-round sofa; f.q = quarter turns
    const q = (f.q || 0) % 4, hz = q % 2 === 0, L = hz ? f.w : f.h, D = hz ? f.h : f.w, R = Math.min(L / 2, D), T = ([u, v]) => q === 0 ? [f.x + u, f.y + v] : q === 1 ? [f.x + f.w - v, f.y + u] : q === 2 ? [f.x + f.w - u, f.y + f.h - v] : [f.x + v, f.y + f.h - u];
    const at = (r, a) => [L / 2 + r * Math.cos(a), R - r * Math.sin(a)], arc = r => Array.from({ length: 25 }, (_, i) => at(r, Math.PI * i / 24)), n = 5, ln = pts => ({ k: 'p', layer: 'F-FURN', pts: pts.map(T) });
    return [{ ...ln([...arc(R), ...arc(R * 0.42).reverse()]), close: true }, ln(arc(R * 0.82)), ...Array.from({ length: n - 1 }, (_, i) => ln([at(R * 0.42, Math.PI * (i + 1) / n), at(R * 0.82, Math.PI * (i + 1) / n)]))];
  }
});
/* ---- access control and light switches beside the doors ---- */
function dtAccess(plan, d) {                             // does this door carry access control? door.access = true | false overrides; emergency exits never
  if (d.missing || d.kind === 'exit' || d.kind === 'opening') return false; if (typeof d.access === 'boolean') return d.access;
  const z = d.zu != null && (plan.zones || []).find(q => q.uid === d.zu), A = DT_STD.access; return A.kinds.includes(d.kind) || A.cores.includes(d.coreType) || !!(z && A.zones.includes(z.zid));
}
function dtSwitch(x, y, nx, ny) {                        // small circle on the wall with an arm pointing into the room
  const px = -ny, py = nx, e = [x + nx * 0.3, y + ny * 0.3]; return [dtCircle(x + nx * 0.07, y + ny * 0.07, 0.06, 'E-POINT', { fill: '#fff' }), dtLine([x + nx * 0.13, y + ny * 0.13], e, 'E-POINT'), dtLine(e, [e[0] + px * 0.09, e[1] + py * 0.09], 'E-POINT')];
}
function dtAccessPoints(plan) {                          // [{kind: 'acd' | 'switch', door, zi, box, prims}]
  const out = [], solid = [...(plan.cols || []).map(dtColBox), ...(plan.cores || [])], zones = plan.zones || [];
  ((plan.arch && plan.arch.doors) || []).forEach(d => {
    if (d.missing || d.kind === 'opening') return; const hz = Math.abs(d.y1 - d.y2) < 1e-6, u = hz ? [1, 0] : [0, 1], a = hz ? Math.min(d.x1, d.x2) : Math.min(d.y1, d.y2), w = Math.hypot(d.x2 - d.x1, d.y2 - d.y1), c = hz ? d.y1 : d.x1, zi = d.zu != null ? zones.findIndex(z => z.uid === d.zu) : -1, z = zones[zi], items = z ? (z.furn || []).map(dtBox) : [];
    const P = (t, off) => hz ? [t, c + off] : [c + off, t], hinge = d.hinge ? (hz ? d.hinge[0] : d.hinge[1]) : a, ends = Math.abs(hinge - a) < w / 2 ? [1, -1] : [-1, 1];   // latch side first
    if (dtAccess(plan, d)) {
      const W = 0.5, H = 0.22; let best = null;
      ends.forEach((e, i) => [-1, 1].forEach((q, j) => { const n = (hz ? d.ny : d.nx) * q, t = e > 0 ? a + w + 0.12 + (hz ? W : H) / 2 : a - 0.12 - (hz ? W : H) / 2, [x, y] = P(t, n * (0.3 + (hz ? H : W) / 2)), b = { x: x - W / 2, y: y - H / 2, w: W, h: H }, s = i * 0.4 + j * 0.3 + [...solid, ...zones.flatMap(v => dtOverlap(v.rect, b) ? (v.furn || []).map(dtBox) : [])].filter(v => dtOverlap(v, b)).length * 5; if (!best || s < best.s) best = { s, b, x, y }; }));
      out.push({ kind: 'acd', door: d.id, zi, box: best.b, prims: [dtRounded(best.b.x, best.b.y, W, H, 0.06, 'E-POINT', { fill: '#fff', stroke: '#000' }), dtText(best.x, best.y, 'ACD', 0.11)] });
    }
    if (!z || !z.enclosed) return; const r = z.rect, n = (hz ? r.y + r.h / 2 : r.x + r.w / 2) > c ? 1 : -1, lo = hz ? r.x : r.y, hi = lo + (hz ? r.w : r.h);
    for (const e of ends) {
      const t = e > 0 ? a + w + 0.2 : a - 0.2; if (t < lo + 0.12 || t > hi - 0.12) continue; const [x, y] = P(t, n * 0.09), b = { x: x - 0.12 + (hz ? 0 : n * 0.12), y: y - 0.12 + (hz ? n * 0.12 : 0), w: 0.24, h: 0.24 };
      if ([...solid, ...items].some(v => dtOverlap(v, b))) continue; out.push({ kind: 'switch', door: d.id, zi, box: b, prims: dtSwitch(x, y, hz ? 0 : n, hz ? n : 0) }); break;
    }
  });
  return out;
}
