/* Room tags (placed clear of furniture and each other), corridor widths, dimension chains, headcount schedule. */
const DT_CAP = ['Z-06', 'Z-07', 'Z-08', 'Z-09', 'Z-12', 'Z-13'];
function dtBox(f) { return f.sh === 'c' ? { x: f.cx - f.r, y: f.cy - f.r, w: 2 * f.r, h: 2 * f.r } : f; }
function dtTagBusy(plan) {                               // what a tag should stay off: [box, cost]
  const out = (plan.cols || []).map(c => [dtColBox(c), 4]);
  (plan.cores || []).forEach(c => out.push([c, 6]));
  if (typeof dtFittings === 'function') dtFittings(plan).forEach(f => out.push([{ x: f.box.x - 0.15, y: f.box.y - 0.15, w: f.box.w + 0.3, h: f.box.h + 0.3 }, 4]));
  if (typeof dtAccessPoints === 'function') dtAccessPoints(plan).forEach(p => out.push([p.box, 4]));   // screens and boards, with room for the white edge of the text
  ((plan.arch && plan.arch.doors) || []).forEach(d => {
    if (d.missing || d.kind === 'opening') return; const r = d.leaves === 2 ? d.w / 2 : d.w, xs = [d.x1, d.x2, d.x1 + d.nx * r, d.x2 + d.nx * r], ys = [d.y1, d.y2, d.y1 + d.ny * r, d.y2 + d.ny * r], x = Math.min(...xs), y = Math.min(...ys);
    out.push([{ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }, 4]);
    if (d.kind === 'exit') { const mx = (d.x1 + d.x2) / 2 - d.nx * 0.5, my = (d.y1 + d.y2) / 2 - d.ny * 0.5, s = Math.max(plan.bb.w, plan.bb.h) / 175; out.push([{ x: mx - s * 1.4, y: my - s * 0.7, w: s * 2.8, h: s * 1.4 }, 4]); }   // its EXIT mark
  });
  return out;
}
const dtWrap = s => {                                    // the most even two-line split
  const w = s.split(/\s+/); if (w.length < 2) return [s]; let best = null;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(a.length, b.length); if (!best || m < best[0]) best = [m, a, b]; }
  return [best[1], best[2]];
};
/* Room tags. Tries sizes from large to small, one or two lines, over a grid of positions, and keeps the clearest;
   text sitting wholly on a table is fine (as on the reference drawings), crossing furniture, columns, doors or other tags is not. */
function dtTags(plan, k, extra) {                        // k = metres per paper mm; extra: more boxes to keep clear of
  const out = [], used = [], fixed = [...dtTagBusy(plan), ...(extra || []).map(b => [b, 4])], N = 9;
  const order = (plan.zones || []).map((z, zi) => ({ z, zi })).sort((a, b) => a.z.rect.w * a.z.rect.h - b.z.rect.w * b.z.rect.h);   // tight rooms choose first
  order.forEach(({ z, zi }) => {
    const r = z.rect, spare = z.zid === 'SPARE'; if (spare && Math.min(r.w, r.h) < 1) return;
    const cap = DT_CAP.includes(z.zid) && z.placedN ? `${z.placedN} PAX` : z.zid === 'Z-01' ? `${z.placedN} WS` : '', name = z.label.toUpperCase();
    const busy = [...fixed.filter(o => dtOverlap(o[0], r)), ...(z.furn || []).map(f => [dtBox(f), 3, /table/.test(f.t), f.sh !== 'c' && f.sh !== 'rr'])], near = used.filter(u => dtOverlap(u, r));
    const wrapped = dtWrap(name), forms = wrapped.length > 1 ? [[name], wrapped] : [[name]], pad = Math.min(z.enclosed ? 0.2 : 0.12, r.w / 8, r.h / 8); let best = null;
    [false, true].forEach(turn => { if (turn && r.h < r.w * 1.6) return; forms.forEach((nm, fi) => [1.4, 1.15, 0.95, 0.75].forEach((sc, si) => {
      const lines = cap ? [...nm, cap] : nm, h = DT_STD.text.room * k * sc, bw = Math.max(...lines.map(s => s.length)) * 0.95 * h, bh = lines.length * h * 1.5, W = turn ? bh : bw, H = turn ? bw : bh;
      const base = si * 0.55 + fi * 0.2 + (turn ? 1.2 : 0); if ((best && base >= best.s) || W > r.w - 2 * pad || H > r.h - 2 * pad) return;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const x = r.x + pad + (r.w - 2 * pad - W) * i / (N - 1), y = r.y + pad + (r.h - 2 * pad - H) * j / (N - 1), b = { x, y, w: W, h: H };
        let s = base + (Math.abs(i - 4) + Math.abs(j - 4)) * 0.04, on = null;
        for (const o of busy) { if (best && s >= best.s) break; if (!dtOverlap(b, o[0])) continue; if (o[2] && x >= o[0].x && y >= o[0].y && x + W <= o[0].x + o[0].w && y + H <= o[0].y + o[0].h) { s += 0.3; on = o[3] ? o[0] : null; } else s += o[1]; }
        for (const u of near) if (dtOverlap(b, u)) s += 20;
        if (!best || s < best.s) best = { s, b, lines, h, turn, on, names: nm.length };
      }
    })); });
    if (!best) {                                          // smaller than the smallest tag: shrink to the room
      const turn = r.h > r.w, len = turn ? r.h : r.w, h = Math.min(DT_STD.text.room * k * 0.75, (len - 0.1) / (name.length * 0.95), (turn ? r.w : r.h) / 1.6), W = turn ? h * 1.5 : name.length * 0.95 * h, H = turn ? name.length * 0.95 * h : h * 1.5;
      best = { b: { x: r.x + (r.w - W) / 2, y: r.y + (r.h - H) / 2, w: W, h: H }, lines: [name], h, turn, names: 1 };
    }
    const { b, lines, h, turn } = best, cx = b.x + b.w / 2, cy = b.y + b.h / 2; used.push(b);
    if (best.on) out.push({ ...dtRect(best.on.x + 0.06, best.on.y + 0.06, best.on.w - 0.12, best.on.h - 0.12, 'A-TEXT', { fill: '#fff', pen: 'none' }), zi });   // hides the cable tray under the name
    lines.forEach((s, i) => { const off = (i - (lines.length - 1) / 2) * h * 1.45; out.push({ ...dtText(turn ? cx + off : cx, turn ? cy : cy + off, s, h, { rot: turn ? -90 : 0, bold: i < best.names && !spare, halo: true }), zi }); });
  });
  (plan.corridors || []).forEach(c => {
    const hz = c.w > c.h, len = hz ? c.w : c.h, w = c.clear ?? Math.min(c.w, c.h); if (len < 6) return;
    const mm = `${Math.round(w * 1000)} MM`, h0 = Math.min(DT_STD.text.sub * k * 1.15, w * 0.3); let best = null;
    [[1, 1], [0.8, 1], [0.65, 1], [1, 2], [0.8, 2], [0.65, 2]].forEach(([z, rows], size) => { if (best && best.q < 4) return; const T = rows > 1 ? ['CORRIDOR WIDTH', mm] : [`CORRIDOR WIDTH ${mm}`], h = h0 * z, tw = T[0].length * 0.95 * h, th = h * 1.5 * rows, W = hz ? tw : th, H = hz ? th : tw; if (tw > len || th > Math.min(c.w, c.h)) return;   // smaller, then on two lines, only where no clear spot is left
    [0.5, 0.1, 0.9].forEach((g, j) => [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0.02, 0.98].forEach((f, i) => { const x = c.x + (c.w - W) * (hz ? f : g), y = c.y + (c.h - H) * (hz ? g : f), b = { x, y, w: W, h: H }, q = size * 0.3 + (j ? 1.2 : 0) + i * 0.1 + fixed.filter(o => dtOverlap(b, o[0])).length * 4 + used.filter(o => dtOverlap(b, o)).length * 20; if (!best || q < best.q) best = { q, b, h, T }; })); });   // along the middle first, then to one side, clear of EXIT marks
    if (!best || best.q >= 20) return; used.push(best.b);
    best.T.forEach((s, i) => { const off = (i - (best.T.length - 1) / 2) * best.h * 1.45; out.push(dtText(best.b.x + best.b.w / 2 + (hz ? 0 : off), best.b.y + best.b.h / 2 + (hz ? off : 0), s, best.h, { rot: hz ? 0 : -90, halo: true })); });
  });
  return out;
}
function dtChain(vals, at, horiz, k, label, f) {         // one dimension string: ticks + mm values; label(mm, i) changes the text, f places it along the line
  const out = [], h = DT_STD.text.dim * k, P = v => horiz ? [v, at] : [at, v];
  if (vals.length < 2) return out;
  out.push(dtLine(P(vals[0]), P(vals[vals.length - 1]), 'A-DIMS'));
  vals.forEach(v => { const [x, y] = P(v); out.push(dtLine([x - h * 0.5, y + h * 0.5], [x + h * 0.5, y - h * 0.5], 'A-DIMS', 'med')); });
  for (let i = 0; i + 1 < vals.length; i++) {
    const m = vals[i] + (vals[i + 1] - vals[i]) * (f || 0.5), mm = Math.round((vals[i + 1] - vals[i]) * 1000), [x, y] = P(m);
    out.push(dtText(horiz ? x : x - h * 0.8, horiz ? y - h * 0.8 : y, label ? label(mm, i) : mm, Math.min(h, (vals[i + 1] - vals[i]) / 3), { layer: 'A-DIMS', rot: horiz ? 0 : -90 }));
  }
  return out;
}
function dtDimensions(plan, k, note) {                   // column grid and overall size; note follows the overall figures
  const b = plan.bb, uniq = a => [...new Set(a.map(v => Math.round(v * 1000) / 1000))].sort((p, q) => p - q).filter((v, i, s) => !i || v - s[i - 1] > 0.3);
  const cols = (plan.cols || []).map(c => typeof colRect === 'function' ? colRect(c) : c);
  const xs = uniq([b.x, b.x + b.w, ...cols.map(c => c.x + c.w / 2)]), ys = uniq([b.y, b.y + b.h, ...cols.map(c => c.y + c.h / 2)]);
  xs[xs.length - 1] = b.x + b.w; ys[ys.length - 1] = b.y + b.h;
  const plain = (plan.pts || []).length === 4 && plan.pts.every((a, i) => { const q = plan.pts[(i + 1) % 4]; return Math.abs(a[0] - q[0]) < 1e-6 || Math.abs(a[1] - q[1]) < 1e-6; }), g = DT_STD.wall.exterior + (plain ? 3.5 : 7.5) * k, g2 = g + 5 * k, L = mm => mm + (note || '');
  return [...dtChain(xs, b.y - g, true, k), ...dtChain([b.x, b.x + b.w], b.y - g2, true, k, L), ...dtChain(ys, b.x - g, false, k), ...dtChain([b.y, b.y + b.h], b.x - g2, false, k, L)];
}
function dtSchedule(plan) {                              // rows for the headcount table
  const groups = new Map(); let ws = 0;
  (plan.zones || []).forEach(z => {
    if (z.zid === 'SPARE') return;
    if (z.zid === 'Z-01') { ws += z.placedN || 0; return; }
    const name = z.label.replace(/\s+\d+$/, ''), pax = DT_CAP.includes(z.zid) && z.placedN ? ` (${z.placedN} PAX)` : '', key = name + pax;
    groups.set(key, (groups.get(key) || 0) + 1);
  });
  return [['WORKSTATIONS', ws], ...[...groups].sort((a, b) => a[0].localeCompare(b[0]))].map(([n, q], i) => [i + 1, n.toUpperCase(), q]);
}
