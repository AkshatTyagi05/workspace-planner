/* Sheets: furniture | dimension | doors | flooring | ceiling | wallfinish. Returns primitives in model metres, frame included. */
const DT_SHEETS = { furniture: 'FURNITURE LAYOUT', dimension: 'DIMENSION LAYOUT', doors: 'DOOR SCHEDULE', flooring: 'FLOOR FINISH PLAN', ceiling: 'REFLECTED CEILING PLAN', wallfinish: 'WALL FINISH PLAN' };
const DT_PAPER = { A1: [841, 594], A3: [420, 297] };
function dtDoorMarks(plan, k) {
  const types = new Map(), marks = [];
  ((plan.arch && plan.arch.doors) || []).filter(d => !d.missing && d.kind !== 'opening').forEach(d => {
    const key = `${d.leaves === 2 ? 'Double' : 'Single'} ${d.swing === 'slide' ? 'sliding' : 'swing'}${dtFireDoor(d) ? ` fire door ${dtFireRating(d)} min (prov.)` : ''}|${Math.round(d.w * 1000)}`;
    if (!types.has(key)) types.set(key, { code: 'D' + String(types.size + 1).padStart(2, '0'), qty: 0 });
    const t = types.get(key); t.qty++;
    const x = (d.x1 + d.x2) / 2 - d.nx * 0.45, y = (d.y1 + d.y2) / 2 - d.ny * 0.45, h = DT_STD.text.sub * k;
    marks.push(dtCircle(x, y, h * 1.4, 'A-TEXT', { fill: '#fff' }), dtText(x, y, t.code, h));
  });
  return { marks, rows: [...types].map(([key, t]) => [t.code, `${key.split('|')[0]} ${key.split('|')[1]} mm`.toUpperCase(), t.qty]) };
}
function dtDoorSymbol(cx, y, h, two, slide, fire) {       // small picture of a door type for the schedule
  const b = y + h, L = h * 0.9, leaf = (x, s) => [dtLine([x, b], [x, b - L], 'A-DOOR', fire ? 'thick' : 'med'), { k: 'p', layer: 'A-DOOR', pen: 'thin', pts: Array.from({ length: 9 }, (_, i) => { const a = Math.PI / 2 * i / 8; return [x + s * L * Math.sin(a), b - L * Math.cos(a)]; }) }];
  if (slide) return [dtLine([cx - L, b - L * 0.4], [cx, b - L * 0.4], 'A-DOOR'), dtLine([cx, b - L * 0.55], [cx + L, b - L * 0.55], 'A-DOOR')];
  return two ? [...leaf(cx - L, 1), ...leaf(cx + L, -1)] : leaf(cx - L / 2, 1);
}
function dtTable(x, y, title, rows, k, widths) {
  const h = DT_STD.text.table * k, rh = h * 2.2, W = widths.map(v => v * k), total = W.reduce((s, v) => s + v, 0);
  const out = [dtText(x, y - h * 1.2, title, h * 1.3, { anchor: 'start', bold: true })];
  rows.forEach((row, i) => {
    let cx = x;
    row.forEach((cell, j) => { out.push(dtRect(cx, y + i * rh, W[j], rh, 'A-SHEET', { pen: 'thin' }), dtText(cx + (j === 1 ? h * 0.5 : W[j] / 2), y + i * rh + rh / 2, cell, Math.min(h, W[j] / Math.max(1, String(cell).length * 0.62)), { anchor: j === 1 ? 'start' : 'middle' })); cx += W[j]; });
  });
  out.push(dtRect(x, y, total, rows.length * rh, 'A-SHEET'));
  return out;
}
/* meta: {paper: 'A1' | 'A3', annot, floor: name of the floor}. No title block: the app owns project details. */
function dtBuild(plan, sheet, meta) {
  sheet = DT_SHEETS[sheet] ? sheet : 'furniture'; meta = meta || {}; if (meta.annot) plan = { ...plan, annot: meta.annot };
  const [PW, PH] = DT_PAPER[meta.paper] || DT_PAPER.A1, M = 10, TB = PW * 0.2, b = plan.floorKind && typeof floorBox === 'function' ? floorBox(plan) : plan.bb;
  const scale = [50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000].find(s => (b.w * 1000) / s <= PW - TB - 2 * M - 40 && (b.h * 1000) / s <= PH - 2 * M - 40) || 1000;
  const k = scale / 1000, W = PW * k, H = PH * k;                       // k: metres per paper mm
  const x0 = b.x + b.w / 2 - (PW - TB) * k / 2, y0 = b.y + b.h / 2 - H / 2;
  let body = [...dtCores(plan), ...dtWalls(plan), ...dtColumns(plan), ...dtDoors(plan)], table = null;
  if (sheet === 'furniture') { body = [...dtFurniture(plan), ...(typeof dtFittings === 'function' ? dtFittings(plan).flatMap(f => f.prims) : []), ...body, ...dtAccessPoints(plan).flatMap(p => p.prims), ...dtTags(plan, k)]; table = ['HEADCOUNT', dtSchedule(plan), [8, 52, 12]]; }
  let notes = sheet === 'furniture' ? dtToiletNotes(plan) : null;
  if (sheet === 'dimension') { const d = dtDimensionSheet(plan, k); body = [...body, ...d.prims]; notes = d.notes; table = ['WALL TYPES (PROVISIONAL, MM)', dtWallRows(plan), [8, 52, 12]]; }
  let legend = null, extra = null;
  if (sheet === 'doors') { const d = dtDoorMarks(plan, k); body = [...body, ...dtAccessPoints(plan).filter(p => p.kind === 'acd').flatMap(p => p.prims), ...d.marks]; legend = ['DOOR SCHEDULE', d.rows.map(([code, text, qty]) => ({ code, text, qty, draw: (x, y, w, h) => dtDoorSymbol(x + w / 2, y, h, /^DOUBLE/.test(text), /SLIDING/.test(text), /FIRE/.test(text)) }))]; notes = ['Door sizes are clear openings in the plan, in millimetres.', 'Fire ratings marked (PROV.) are provisional and need the approved fire strategy.', 'ACD: access control. Emergency exits carry none.']; }
  if (sheet === 'flooring') { const d = dtFlooring(plan, k); body = [...d.prims, ...body, ...dtAnnotations(plan, k)]; legend = ['FLOOR FINISHES (PROVISIONAL)', d.legend]; notes = [...DT_FINISH_NOTES.flooring, ...(plan.annot && Array.isArray(plan.annot.levels) && plan.annot.levels.length ? [] : ['Floor levels: not supplied, so none are shown.'])]; }
  if (sheet === 'ceiling') { const d = dtCeiling(plan, k); body = [...body, ...d.prims]; legend = ['CEILING LEGEND (PROVISIONAL)', d.legend]; notes = DT_FINISH_NOTES.ceiling(d); extra = d.legend.some(q => q.code === DT_STD.ceiling.items.cove[1]); }
  if (sheet === 'wallfinish') { const d = dtWallFinish(plan, k); body = [...body, ...d.prims]; legend = ['WALL FINISHES (PROVISIONAL)', d.legend]; notes = DT_FINISH_NOTES.wallfinish; }
  if (plan.floorKind && typeof dtSite === 'function') { const q = dtSite(plan, k, sheet !== 'furniture'); body = [...q.under, ...q.over, ...body]; }   // site, parapet and pergola on every sheet, ground patterns on the furniture layout
  const fx = x0 + M * k, fy = y0 + M * k, tx = x0 + W - (M + TB * 0.9) * k, tw = TB * 0.9 * k;
  const frame = [dtRect(fx, fy, W - 2 * M * k, H - 2 * M * k, 'A-SHEET', { pen: 'thick' }), dtRect(tx, fy, tw, H - 2 * M * k, 'A-SHEET')];
  if (table && table[1].length) {
    const fit = Math.min(1, (tw / k - 6) / table[2].reduce((s, v) => s + v, 0)), maxRows = Math.floor((PH * 0.55) / (DT_STD.text.table * 2.2 * fit));
    const rows = table[1].length > maxRows ? [...table[1].slice(0, maxRows - 1), ['', `+ ${table[1].length - maxRows + 1} MORE LINES`, '']] : table[1];
    frame.push(...dtTable(tx + 3 * k, fy + 9 * k, table[0], rows, k * fit, table[2]));
  }
  if (legend && legend[1].length) { const f = PW < 500 ? 0.62 : 1, y = fy + 9 * k; frame.push(...dtLegend(tx + 3 * k, y, legend[0], legend[1], k * f, tw - 6 * k)); if (extra) frame.push(...dtCoveSection(tx + 3 * k, y + legend[1].length * DT_STD.text.table * 3.2 * k * f + 10 * k * f, tw - 6 * k, k * f)); }
  const title = `${DT_SHEETS[sheet]}${meta.floor ? ' - ' + String(meta.floor).toUpperCase() : ''}`; frame.push(dtText(fx + 5 * k, fy + H - 2 * M * k - 7.5 * k, title, DT_STD.text.title * k, { anchor: 'start', bold: true, halo: true }), dtText(fx + 5 * k, fy + H - 2 * M * k - 3 * k, `SCALE 1:${scale} AT ${DT_PAPER[meta.paper] ? meta.paper : 'A1'}`, DT_STD.text.table * k, { anchor: 'start', halo: true }));   // drawing title and scale; project details stay with the app
  if (notes && notes.length) {                                           // general notes at the foot of the side column
    const h = DT_STD.text.table * k, per = Math.max(12, Math.floor((tw - 6 * k) / (h * 0.86))), lines = notes.flatMap((n, i) => { const o = []; let s = `${i + 1}. `; n.split(' ').forEach(w => { if ((s + w).length > per) { o.push(s.trimEnd()); s = '   '; } s += w + ' '; }); return [...o, s.trimEnd()]; });
    let y = fy + H - 2 * M * k - (lines.length + 1.5) * h * 1.7; frame.push(dtText(tx + 3 * k, y, 'NOTES', h * 1.3, { anchor: 'start', bold: true })); lines.forEach(s => { y += h * 1.7; frame.push(dtText(tx + 3 * k + (s.startsWith('   ') ? h * 1.4 : 0), y, s.trim(), h, { anchor: 'start' })); });
  }
  const nx = tx - 12 * k, ny = fy + 14 * k;                             // north arrow (plan top = north unless rotated by the app)
  frame.push(dtCircle(nx, ny, 6 * k, 'A-SHEET'), { k: 'p', close: true, layer: 'A-SHEET', fill: '#000', pts: [[nx, ny - 5.5 * k], [nx + 2 * k, ny + 3 * k], [nx, ny + 1.5 * k], [nx - 2 * k, ny + 3 * k]] }, dtText(nx, ny - 8 * k, 'N', 3 * k, { bold: true }));
  return { prims: [...body, ...frame], view: { x: x0, y: y0, w: W, h: H }, scale, paper: [PW, PH], sheet, title };
}
