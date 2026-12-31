/* Grid snapping in plan metres. Snap the object's final POSITION, not the drag distance.
   o = grid origin (plan.bb in Layout, outline bbox in Step 1), g = grid step. */
const gridVal = (v, o, g) => Math.round(Math.round((v - o) / g) * g * 1000 + o * 1000) / 1000;
const gridPoint = (p, o, g) => [gridVal(p[0], o.x, g), gridVal(p[1], o.y, g)];          // add-area corners, column clicks
const gridDelta = (box, dx, dy, o, g) => [gridVal(box.x + dx, o.x, g) - box.x, gridVal(box.y + dy, o.y, g) - box.y];   // move
function gridResize(r, handle, o, g) {                                                  // only the dragged edges snap
  let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
  if (handle.includes('w')) x0 = gridVal(x0, o.x, g); if (handle.includes('e')) x1 = gridVal(x1, o.x, g);
  if (handle.includes('n')) y0 = gridVal(y0, o.y, g); if (handle.includes('s')) y1 = gridVal(y1, o.y, g);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/* Visible grid: put right after the floor fill. Non-scaling stroke keeps it hairline at any zoom. Never include in exports. */
function gridSVG(b, g) {
  let d = '';
  for (let x = b.x; x <= b.x + b.w + 1e-6; x += g) d += `M${x.toFixed(3)} ${b.y}v${b.h}`;
  for (let y = b.y; y <= b.y + b.h + 1e-6; y += g) d += `M${b.x} ${y.toFixed(3)}h${b.w}`;
  return `<path class="snap-grid" d="${d}" fill="none" stroke="#C9D3E0" stroke-width="0.5" vector-effect="non-scaling-stroke" style="pointer-events:none"/>`;
}
if (typeof module !== 'undefined') module.exports = { gridVal, gridPoint, gridDelta, gridResize, gridSVG };
