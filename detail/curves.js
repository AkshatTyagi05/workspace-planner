/* Curved walls. The plan keeps straight geometry: an outline curve is a run of short equal sides, and a rounded room corner is zone.round (mm),
   drawn only where the corner is free. */
function dtArcPoints(a, b, bow) {                        // points after a up to b on an arc whose middle stands `bow` off the straight line, to its left when positive
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(l > 0.5) || !isFinite(bow) || Math.abs(bow) < 0.05 || Math.abs(bow) > l / 2) return [b];
  const s = Math.abs(bow), R = (l * l / 4 + s * s) / (2 * s), th = 2 * Math.asin(Math.min(1, l / 2 / R)), sg = bow > 0 ? 1 : -1, n = Math.max(6, Math.min(24, Math.ceil(R * th / 1.5))), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [u[1] * sg, -u[0] * sg];
  return Array.from({ length: n }, (_, i) => { if (i === n - 1) return b; const f = -th / 2 + th * (i + 1) / n, p = R * Math.sin(f), q = R * Math.cos(f) - (R - s); return [a[0] + u[0] * (l / 2 + p) + v[0] * q, a[1] + u[1] * (l / 2 + p) + v[1] * q].map(e => Math.round(e * 1e4) / 1e4); });
}
function dtArcs(pts) {                                   // runs of five or more equal sides turning by the same small angle: [{from, n, r, c}]
  const n = (pts || []).length, out = []; if (n < 6) return out;
  const E = pts.map((a, i) => { const b = pts[(i + 1) % n]; return { l: Math.hypot(b[0] - a[0], b[1] - a[1]), t: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }), turn = i => { const d = E[(i + 1) % n].t - E[i % n].t; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const same = i => { const a = E[i % n], b = E[(i + 1) % n], d = Math.abs(turn(i)); return Math.abs(a.l - b.l) < Math.max(0.01, a.l * 0.02) && d > 0.01 && d < 0.5; };
  let s0 = 0; while (s0 < n && same(s0 + n - 1)) s0++; if (s0 === n) s0 = 0;                // start at a corner
  for (let i = s0; i < s0 + n;) { let j = i; while (j - i < n - 1 && same(j) && (j === i || Math.abs(turn(j) - turn(i)) < 0.02)) j++; const m = j - i + 1; if (m >= 5) { const a = pts[i % n], b = pts[(i + 1) % n], t = turn(i), r = E[i % n].l / (2 * Math.sin(Math.abs(t) / 2)), sg = t > 0 ? 1 : -1, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, h = Math.sqrt(Math.max(0, r * r - E[i % n].l ** 2 / 4)), T = E[i % n].t; out.push({ from: i % n, n: m, r, c: [x - Math.sin(T) * h * sg, y + Math.cos(T) * h * sg] }); } i = j + 1; }
  return out;
}
function dtRoundCorners(plan) {                          // corners that can be rounded: [{zi, at, r, c, a0, a1, type, kind}]
  const out = [], W = ((plan.arch && plan.arch.walls) || []), cols = (plan.cols || []).map(dtColBox), doors = ((plan.arch && plan.arch.doors) || []).filter(d => !d.missing), near = (p, x, y) => Math.abs(p[0] - x) < 0.02 && Math.abs(p[1] - y) < 0.02;
  (plan.zones || []).forEach((z, zi) => {
    if (!z.enclosed || typeof z.round !== 'number' || !(z.round > 0)) return; const q = z.rect, r = Math.min(z.round / 1000, q.w / 3, q.h / 3);
    [[q.x, q.y, 1, 1], [q.x + q.w, q.y, -1, 1], [q.x + q.w, q.y + q.h, -1, -1], [q.x, q.y + q.h, 1, -1]].forEach(([x, y, sx, sy]) => {
      const on = W.filter(w => near([w.x1, w.y1], x, y) || near([w.x2, w.y2], x, y) || (Math.abs(w.y1 - w.y2) < 1e-6 ? Math.abs(w.y1 - y) < 0.02 && x > Math.min(w.x1, w.x2) && x < Math.max(w.x1, w.x2) : Math.abs(w.x1 - x) < 0.02 && y > Math.min(w.y1, w.y2) && y < Math.max(w.y1, w.y2)));
      if (on.length !== 2 || !on.every(w => near([w.x1, w.y1], x, y) || near([w.x2, w.y2], x, y)) || (Math.abs(on[0].y1 - on[0].y2) < 1e-6) === (Math.abs(on[1].y1 - on[1].y2) < 1e-6)) return;   // a free corner: exactly two walls end here
      const type = on.map(w => dtWallType(plan, w)); if (type.includes('exterior') || (type[0] === 'glass') !== (type[1] === 'glass') || on.some(w => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < r + 0.1)) return;
      const box = { x: Math.min(x, x + sx * r), y: Math.min(y, y + sy * r), w: r, h: r }, c = [x + sx * r, y + sy * r], cut = b => dtOverlap(b, box) && [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].some(p => (p[0] - c[0]) * sx < 0 && (p[1] - c[1]) * sy < 0 && Math.hypot(p[0] - c[0], p[1] - c[1]) > r - 0.1);
      if (cols.some(b => dtOverlap(b, box, 0.1)) || (z.furn || []).map(dtBox).some(cut) || doors.some(d => dtOverlap({ x: Math.min(d.x1, d.x2) - 0.1, y: Math.min(d.y1, d.y2) - 0.1, w: Math.abs(d.x2 - d.x1) + 0.2, h: Math.abs(d.y2 - d.y1) + 0.2 }, box))) return;
      const a0 = Math.atan2(0, -sx), a1 = Math.atan2(-sy, 0); out.push({ zi, at: [x, y], r, c, a0, a1, walls: on, type: type[0] === 'glass' ? 'glass' : dtWallT(type[0], on[0].kind) >= dtWallT(type[1], on[1].kind) ? type[0] : type[1], kind: on[0].kind });
    });
  });
  return out;
}
function dtRoundWall(c, T) {                             // two concentric arcs, with a centre line for glass and double walls
  let d = c.a1 - c.a0; d = Math.atan2(Math.sin(d), Math.cos(d)); const L = c.type === 'glass' ? 'A-GLASS' : 'A-WALL', arc = (r, pen) => ({ k: 'p', layer: L, ...(pen ? { pen } : {}), pts: Array.from({ length: 13 }, (_, i) => [c.c[0] + r * Math.cos(c.a0 + d * i / 12), c.c[1] + r * Math.sin(c.a0 + d * i / 12)]) });
  return [arc(c.r - T / 2), arc(c.r + T / 2), ...(c.type === 'glass' || c.type === 'double' ? [arc(c.r, 'thin')] : [])];
}
