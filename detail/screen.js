/* Detailed drawing for the editable Layout tab. Same hooks as planSVGString in app.js:
   rect.zone[data-i][data-z], g.furn[data-z][data-f], g.bel[data-ex|data-col], g.arch-door[data-z] > line.door-hit[data-door], g[data-z][data-lbl].
   Everything carrying data-z moves with its room while it is dragged. */
const DT_PX = { thin: 0.6, med: 0.9, thick: 1.6, glass: 0.9, dim: 0.6 };
const dtAttr = p => { const L = DT_STD.layers[p.layer] || DT_STD.layers['A-TEXT']; return `fill="${p.fill || 'none'}" stroke="${p.pen === 'none' ? 'none' : p.stroke || L[2]}" stroke-width="${DT_PX[p.pen || L[1]] || 0.6}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ''} vector-effect="non-scaling-stroke"`; };
const dtPathD = p => `M${p.pts.map(q => dtN(q[0]) + ' ' + dtN(q[1])).join('L')}${p.close ? 'Z' : ''}`;
function dtSVGPrim(p) {                                   // pen widths stay constant on screen at any zoom
  if (p.k === 't') return dtSVGText(p);
  if (p.k === 'c') return `<circle cx="${dtN(p.c[0])}" cy="${dtN(p.c[1])}" r="${dtN(p.r)}" ${dtAttr(p)}/>`;
  return `<path d="${dtPathD(p)}" ${dtAttr(p)}/>`;
}
function dtSVGAll(list) {                                 // neighbouring unfilled lines with the same pen share one path, which keeps big floors quick
  let h = '', d = '', at = '';
  const flush = () => { if (d) h += `<path d="${d}" ${at}/>`; d = ''; };
  list.forEach(p => {
    if (p.k !== 'p' || (p.fill && p.fill !== 'none')) { flush(); h += dtSVGPrim(p); return; }
    const a = dtAttr(p); if (a !== at) { flush(); at = a; } d += dtPathD(p);
  });
  flush(); return h;
}
function dtSiteSVG(list) {                                // detail of an area moves with it while it is dragged
  const by = new Map(); list.forEach(p => { const z = p.zi ?? -1; (by.get(z) || by.set(z, []).get(z)).push(p); });
  return [...by].map(([z, l]) => `<g class="dt-site"${z >= 0 ? ` data-z="${z}"` : ''} style="pointer-events:none">${dtSVGAll(l)}</g>`).join('');
}
const dtHit = f => f.sh === 'c' ? `<circle cx="${f.cx}" cy="${f.cy}" r="${f.r}" fill="transparent"/>` : `<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" fill="transparent"/>`;
function detailPlanSVG(plan, opt) {
  opt = opt || {};
  const b = plan.bb, k = Math.max(0.055, Math.max(b.w, b.h) / 550), quiet = 'style="pointer-events:none"', zi = new Map(plan.zones.map((z, i) => [z.uid, i])), late = [], site = plan.floorKind && typeof dtSite === 'function' ? dtSite(plan, k) : { under: [], over: [] };
  let h = `<style>.dt-ghost:not([transform]){visibility:hidden}</style><polygon points="${plan.pts.map(p => p.join(',')).join(' ')}" fill="#fff"/>` + dtSiteSVG(site.under) + (opt.grid || '');   // the grid is passed by the Layout tab only
  plan.zones.forEach((z, i) => {                          // open areas show their extent as a fine dashed line; walls bound the enclosed ones
    const r = z.rect, line = z.enclosed ? 'stroke="none"' : 'stroke="#9a9a9a" stroke-width="0.6" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"';
    h += `<rect data-i="${i}" data-z="${i}" class="zone" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="transparent" ${line} style="cursor:pointer"/>`;
  });
  if (opt.furn !== false) plan.zones.forEach((z, zi) => {
    const tops = dtTops(z);
    (z.furn || []).forEach((f, fi) => { h += `<g class="furn" data-z="${zi}" data-f="${fi}">${dtHit(f)}${dtSVGAll(dtItem(f, tops))}</g>`; });
  });
  if (opt.furn !== false && typeof dtFittings === 'function') dtFittings(plan).forEach(f => { h += `<g class="dt-fit" data-z="${f.zi}" ${quiet}>${dtSVGAll(f.prims)}</g>`; });   // screens, boards and team walls move with their room
  if (typeof dtAccessPoints === 'function') dtAccessPoints(plan).forEach(p => { late.push(`<g class="dt-point"${p.zi >= 0 ? ` data-z="${p.zi}"` : ''} ${quiet}>${dtSVGAll(p.prims)}</g>`); });   // access control and switches, on top of the walls
  plan.cores.forEach((c, i) => h += `<g class="bel" data-ex="${i}"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="#fff"/>${dtSVGAll(dtCores(plan, i))}</g>`);
  (plan.cols || []).forEach((c, i) => {
    const r = dtColBox(c);
    h += `<g class="bel" data-col="${i}"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="#fff" stroke="rgba(0,0,0,0)" stroke-width="0.9"/>${dtSVGAll(dtColumns({ cols: [c] }))}</g>`;
  });
  // the entrance recess / vestibule, balconies and error markers stay as the app draws them; walls and doors are drawn here
  if (plan.arch && typeof archSVG === 'function') h += archSVG({ ...plan, arch: { ...plan.arch, doors: [], diag: null } }, { ...opt, windows: false, hit: false });
  h += `<g ${quiet}>${dtSVGAll(dtWalls(plan))}</g>`;
  plan.zones.forEach((z, i) => { if (z.enclosed) h += `<rect class="dt-ghost" data-z="${i}" x="${z.rect.x}" y="${z.rect.y}" width="${z.rect.w}" height="${z.rect.h}" fill="none" stroke="#000" stroke-width="1.6" vector-effect="non-scaling-stroke" ${quiet}/>`; });   // shows the walls moving during a drag
  h += dtSiteSVG(site.over);
  if (plan.arch) {
    const fs = Math.max(b.w, b.h) / 175;
    (plan.arch.doors || []).forEach(d => {
      if (d.missing) return;
      h += `<g class="arch-door"${d.zu != null && zi.has(d.zu) ? ` data-z="${zi.get(d.zu)}"` : ''} ${quiet}>${dtSVGAll(dtDoor(d))}`;
      if (d.kind === 'exit') h += `<text x="${dtN((d.x1 + d.x2) / 2 - d.nx * 0.5)}" y="${dtN((d.y1 + d.y2) / 2 - d.ny * 0.5)}" font-size="${dtN(fs)}" text-anchor="middle" dominant-baseline="central" font-weight="700" fill="#2E8B57" paint-order="stroke" stroke="#fff" stroke-width="${dtN(fs * 0.2)}">EXIT</text>`;
      if (opt.hit) h += `<line class="door-hit" data-door="${String(d.id).replace(/[^\w-]/g, '')}" x1="${dtN(d.x1)}" y1="${dtN(d.y1)}" x2="${dtN(d.x2)}" y2="${dtN(d.y2)}" stroke="rgba(0,0,0,0)" stroke-width="0.45" style="pointer-events:stroke;cursor:pointer"/>`;
      h += '</g>';
    });
  }
  h += late.join('');
  if (plan.annot && typeof dtAnnotations === 'function') h += `<g ${quiet}>${dtSVGAll(dtAnnotations(plan, k))}</g>`;   // supplied levels, ramps, raised floors and notes
  if (opt.labels !== false) {
    const tags = dtTags(plan, k);
    plan.zones.forEach((z, zi) => { h += `<g data-z="${zi}" data-lbl="1" ${quiet}>${dtSVGAll(tags.filter(p => p.zi === zi))}</g>`; });
    h += `<g ${quiet}>${dtSVGAll(tags.filter(p => p.zi == null))}</g>`;
  }
  if (plan.arch && typeof archSVG === 'function') h += archSVG({ ...plan, arch: { diag: plan.arch.diag } }, { ...opt, windows: false, hit: false, only: 'doors' });   // error markers stay on top of everything
  if (plan.floorKind === 'terrace') return h;                 // no entrance to mark
  const er = Math.max(b.w, b.h) / 90, e = typeof archEntranceMark === 'function' ? archEntranceMark(plan, er) : plan.ent;
  if (e) h += `<g ${quiet}><circle cx="${e[0]}" cy="${e[1]}" r="${er}" fill="#1F5FBF"/><text x="${e[0]}" y="${e[1]}" font-size="${er * 1.1}" fill="#fff" text-anchor="middle" dominant-baseline="central" font-weight="bold">E</text></g>`;
  return h;
}
