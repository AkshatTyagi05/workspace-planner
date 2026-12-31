/* Keep stairs, lifts, washrooms and hand-placed columns on the plate when the outline changes.
   The exclusion block moves as ONE group (internal arrangement kept) to the same relative position.
   S.floor.plate remembers the outline the cores were placed on. Set it to null whenever pts AND cores are
   loaded together (import, open project, undo, trace cleared) so they are adopted, not moved.
   Returns {ok, message}. Uses app globals: bbox, floorPts, pip, onEdge. */
function refitToPlate(S) {
  const f = S.floor, pts = floorPts(S);
  if (!pts.length) { f.plate = null; return { ok: true }; }
  const nb = bbox(pts), key = JSON.stringify(pts), old = f.plate;
  f.plate = { x: nb.x, y: nb.y, w: nb.w, h: nb.h, key };
  if (!old || old.key === key) return { ok: true };
  const oldBox = old;
  const rx = v => nb.x + (v - oldBox.x) / oldBox.w * nb.w, ry = v => nb.y + (v - oldBox.y) / oldBox.h * nb.h;
  const moveCols = () => (f.columns || []).forEach(g => { if (g.pts) g.pts = g.pts.map(p => [rx(p[0]), ry(p[1])]); });   // only once the block fits: a failed try keeps the old reference and is repeated
  const cs = f.cores || [];
  if (!cs.length) { moveCols(); return { ok: true }; }
  const x0 = Math.min(...cs.map(c => c.x)), y0 = Math.min(...cs.map(c => c.y));
  const w = Math.max(...cs.map(c => c.x + c.w)) - x0, h = Math.max(...cs.map(c => c.y + c.h)) - y0;
  const inside = (dx, dy) => cs.every(c => [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]]
    .every(p => { const q = [p[0] + dx, p[1] + dy]; return pip(q, pts) || onEdge(q, pts, 0.02); }));
  const snap = v => Math.round(v * 20) / 20;
  const wx = snap(rx(x0 + w / 2) - w / 2), wy = snap(ry(y0 + h / 2) - h / 2);      // wanted top-left
  let best = null;
  for (let y = nb.y; y <= nb.y + nb.h - h + 1e-6; y += 0.25)                        // nearest legal spot (handles L/U shapes)
    for (let x = nb.x; x <= nb.x + nb.w - w + 1e-6; x += 0.25) {
      const d = (x - wx) ** 2 + (y - wy) ** 2;
      if ((!best || d < best.d) && inside(x - x0, y - y0)) best = { x, y, d };
    }
  if (inside(wx - x0, wy - y0)) best = { x: wx, y: wy };
  if (!best) f.plate = old;                                             // keep the old reference until it fits
  if (!best) return { ok: false, message: `Stairs, lifts and washrooms need ${w.toFixed(1)} × ${h.toFixed(1)} m and do not fit this floor. Enlarge the floor or remove exclusions in Step 1.` };
  moveCols();
  const dx = best.x - x0, dy = best.y - y0;
  cs.forEach(c => { c.x = snap(c.x + dx); c.y = snap(c.y + dy); });
  return { ok: true };
}
if (typeof module !== 'undefined') module.exports = { refitToPlate };
