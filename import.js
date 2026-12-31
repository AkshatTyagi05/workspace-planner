/* ============================================================
   Workspace Planner — import a floor drawing (DXF, PDF, image)
   DXF is parsed in the browser. PDF pages and images become an
   underlay; Claude (sample capability) reads them when available.
   ============================================================ */
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const IMP = { kind: null, dxf: null, img: null, ai: null, ctl: null, result: null, page: 1, pages: 1, pdf: null, file: null };
const XLSXJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

/* ---------- Requirements matrix normalisation (pure; shared by import.js and the build step) ----------
   rows: the "Consolidated Matrix" sheet as an array of row arrays.
   Returns { source, rev, zones: { 'Z-01': { ...footprints, clearances cues, power/data orientation } } } */
const MX_POWER = [
  [/flip-?top/i, 'flip-top power box', 'host'], [/raceway/i, 'cable raceway', 'desk'], [/grommet/i, 'cable grommet', 'host'],
  [/cable tray/i, 'under-desk cable tray', 'desk'], [/concealed (?:wire|cpu|cable)|wire management|cable routing/i, 'concealed wiring', 'desk'],
  [/pop-?up/i, 'pop-up AV/power box', 'table'], [/wire troughs?|under-table/i, 'under-table wire trough', 'table'],
  [/HDMI|USB-?C|\bLAN\b/i, 'AV/data ports', 'table'], [/power strips?/i, 'integrated power strip', 'furniture'],
  [/AC\/USB|power modules?|power\/USB/i, 'AC/USB power module', 'furniture'], [/daisy-chain/i, 'daisy-chain power link', 'table'],
  [/ventilation/i, 'pod ventilation + power', 'furniture']
];
/* A length cell in metres. The unit comes from the cell, then the column title, then the size of the number. */
function mxMetres(v, head) {
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(v ?? '')); if (!m) return NaN;
  const n = +m[0].replace(',', '.'), u = /\bmm\b/i.test(v) ? 'mm' : /\d\s*m\b/i.test(v) ? 'm' : /\bmm\b/i.test(head || '') ? 'mm' : /\(m\)|\bmet(re|er)s?\b/i.test(head || '') ? 'm' : n > 60 ? 'mm' : 'm';
  return u === 'mm' ? n / 1000 : n;
}
const mxDoorType = s => { s = String(s || ''); return !s.trim() ? null : DOOR_TYPES[s.trim()] ? s.trim() : /pocket/i.test(s) ? 'pocket' : /slid/i.test(s) ? 'sliding' : /fire|emergency/i.test(s) ? 'fire_exit' : /double|pair/i.test(s) ? 'double_swing' : /open(ing|\s*door)|cased/i.test(s) ? 'cased_opening' : /single|swing|hinged/i.test(s) ? 'single_swing' : null; };
const mxStyle = s => { s = String(s || '').trim(); return !s ? null : ENTRANCE_STYLES[s] ? s : /vestibule|foyer|lobby/i.test(s) ? 'foyer_vestibule' : /recess|portal/i.test(s) ? 'recessed_portal' : /slid/i.test(s) ? 'sliding_glass' : /dual|service/i.test(s) ? 'dual_entry_service' : /double/i.test(s) ? 'double_leaf' : /single/i.test(s) ? 'single_swing' : null; };
const mxSide = s => { const m = /^\s*(n|s|e|w|top|bottom|left|right)/i.exec(s || ''); return m ? { n: 'N', s: 'S', e: 'E', w: 'W', top: 'N', bottom: 'S', left: 'W', right: 'E' }[m[1].toLowerCase()] : null; };
/* Optional sheet of entrance overrides: one row per layout option (number, key or name; blank or "all" = every option).
   Returns { variant: spec } in the same form the entrance controls store, or null when the sheet has no such rows. */
function normalizeEntranceRows(rows) {
  rows = (rows || []).map(r => (r || []).map(c => c == null ? '' : String(c)));
  const hi = rows.findIndex(r => r.some(c => /entrance\s*style|entrance\s*(wall|side)/i.test(c))); if (hi < 0) return null;
  const H = rows[hi].map(c => c.toLowerCase()), col = re => H.findIndex(c => re.test(c)), out = {};
  const ci = { v: col(/layout|variant|option/), style: col(/style/), side: col(/wall|side/), offset: col(/offset|position/), width: col(/width/), depth: col(/depth/), swing: col(/swing/), hinge: col(/hinge/) };
  rows.slice(hi + 1).forEach(r => {
    const at = k => ci[k] >= 0 ? (r[ci[k]] || '').trim() : '', q = {}, name = at('v'), dir = at('swing'), hg = at('hinge');
    if (mxStyle(at('style'))) q.style = mxStyle(at('style')); if (mxSide(at('side'))) q.side = mxSide(at('side'));
    ['offset', 'width', 'depth'].forEach(k => { const m = mxMetres(at(k), H[ci[k]]); if (isFinite(m) && m >= 0) q[k] = m; });
    if (/^(in|out)/i.test(dir)) q.swing = /^in/i.test(dir) ? 'inward' : 'outward'; if (/^(left|right)/i.test(hg)) q.hinge = /^l/i.test(hg) ? 'left' : 'right';
    const spec = archEntranceSpec(q); if (!Object.keys(spec).length) return;
    const one = OPTION_VARIANTS[+name - 1] || OPTION_VARIANTS.find(k => k === name.toLowerCase() || LAYOUT_VARIANTS[k].label.toLowerCase() === name.toLowerCase());
    if (one) out[one] = { ...(out[one] || {}), ...spec }; else if (!name || /^all$/i.test(name)) OPTION_VARIANTS.forEach(k => out[k] = { ...spec, ...(out[k] || {}) });
  });
  return Object.keys(out).length ? out : null;
}
function normalizeRequirementsMatrix(rows, source) {
  rows = (rows || []).map(r => (r || []).map(c => c == null ? '' : String(c)));
  const hi = rows.findIndex(r => r.some(c => /^\s*zone\s*id\s*$/i.test(c)));
  if (hi < 0) return { error: 'No "Zone ID" header row was found in the sheet.' };
  const H = rows[hi].map(c => c.toLowerCase());
  const col = re => H.findIndex(c => re.test(c));
  const ci = { id: col(/zone\s*id/), cat: col(/categor/), name: col(/area|zone name/), inc: col(/original|clubbed/), prod: col(/furniture|product/), spec: col(/dimension|spec/), n: col(/count|lines/) };
  // optional planning columns; a sheet without them gives exactly the same result as before
  const cx = { type: col(/door\s*(type|style)/), width: col(/door\s*width/), swing: col(/door\s*(swing|opens)/), hinge: col(/(door\s*)?hinge/), clear: col(/clearance/) };
  const zones = {};
  rows.slice(hi + 1).forEach(r => {
    const id = (r[ci.id] || '').trim(); if (!/^Z-\d+$/i.test(id)) return;
    const spec = ci.spec >= 0 ? r[ci.spec] : '', dims = {}, add = (k, v) => (dims[k] = dims[k] || []).push(v);
    // ranges / single values in mm, with the words around them deciding what they measure
    const reMM = /(\d{3,5})(?:\s*[–-]\s*(\d{3,5}))?\s*(\+)?\s*mm(?![²2])/g;
    let m;
    while ((m = reMM.exec(spec))) {
      const before = spec.slice(Math.max(0, m.index - 30), m.index), after = spec.slice(m.index + m[0].length, m.index + m[0].length + 34);
      if (/[×x]\s*$/.test(before) || /^\s*[×x]/.test(spec.slice(m.index + m[1].length, m.index + m[1].length + 3))) continue;   // part of a W×D pair
      const v = { min: +m[1], max: +(m[2] || m[1]), open: !!m[3] };
      const pax = /\((\d+)\s*pax\)/i.exec(after); if (pax) v.pax = +pax[1];
      if (/^\s*Dia/i.test(after)) add('roundDia', v);
      else if (/^\s*W\b|per seat/i.test(after)) add('seatWidth', v);
      else if (/^\s*[^;,.]{0,30}(ADA|accessible)/i.test(after)) add('accessibleHeight', v);
      else if (/^\s*(H\b|[^;,.]{0,26}height)/i.test(after)) add(/partition/i.test(after) ? 'partitionHeight' : 'height', v);
      else if (/height\s*$/i.test(before)) add('height', v);
      else if (/^\s*L\b/.test(after)) add('tableLength', v);
      else if (/^\s*[^;,.]{0,14}desk/i.test(after)) add('deskWidth', v);
      else add('other', v);
    }
    const reRect = /(\d{3,5})\s*[×x]\s*(\d{3,5})\s*mm([^;,.]{0,30})/g;
    while ((m = reRect.exec(spec))) { const pax = /\((\d+)\s*pax\)/i.exec(m[3]); add('rect', { l: +m[1], w: +m[2], pax: pax ? +pax[1] : undefined, what: /desk/i.test(m[3]) ? 'desk' : 'table' }); }
    const nrc = /NRC\s*>?=?\s*(\d+(?:\.\d+)?)/i.exec(spec);
    // a flip-top box or grommet sits in a desk or in a table, whichever the zone's products are
    const prodTxt = ci.prod >= 0 ? r[ci.prod] : '', host = /desk/i.test(prodTxt) ? 'desk' : /table/i.test(prodTxt) ? 'table' : 'desk';
    const tags = MX_POWER.filter(([re]) => re.test(spec)).map(([, t, k]) => ({ t, k: k === 'host' ? host : k }));
    const cnt = { desk: 0, table: 0, furniture: 0 }; tags.forEach(x => cnt[x.k]++);
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    const orientation = !tags.length ? 'wall-perimeter' : top[0] === 'desk' ? 'desk-spine' : top[0] === 'table' ? 'table-centre' : 'furniture-integrated';
    zones[id.toUpperCase()] = {
      id: id.toUpperCase(), cat: r[ci.cat] || '', name: r[ci.name] || '', included: ci.inc >= 0 ? r[ci.inc] : '',
      products: (ci.prod >= 0 ? r[ci.prod] : '').split(/\n/).map(s => s.replace(/^[\s•\-*]+/, '').trim()).filter(Boolean),
      productLines: ci.n >= 0 && isFinite(+r[ci.n]) ? +r[ci.n] : null, spec,
      dims_mm: dims, acoustic: nrc ? { nrcMin: +nrc[1] } : null,
      power: { orientation, tags: tags.map(x => x.t), data: /data|\bLAN\b|HDMI|USB-?C|CPU/i.test(spec) }
    };
    const door = {}, at = k => cx[k] >= 0 ? r[cx[k]].trim() : '';
    if (mxDoorType(at('type'))) door.type = mxDoorType(at('type'));
    if (mxMetres(at('width'), H[cx.width]) > 0) door.width_mm = Math.round(mxMetres(at('width'), H[cx.width]) * 1000);
    if (/^\s*(in|out)/i.test(at('swing'))) door.swing = /^\s*in/i.test(at('swing')) ? 'inward' : 'outward';
    if (/^\s*(left|right)/i.test(at('hinge'))) door.hinge = /^\s*l/i.test(at('hinge')) ? 'left' : 'right';
    if (Object.keys(door).length) zones[id.toUpperCase()].door = door;
    if (mxMetres(at('clear'), H[cx.clear]) > 0) zones[id.toUpperCase()].clearance_mm = Math.round(mxMetres(at('clear'), H[cx.clear]) * 1000);
  });
  const ids = Object.keys(zones);
  if (!ids.length) return { error: 'The sheet has a header row but no Z-xx zone rows.' };
  let h = 0; const s = JSON.stringify(zones); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return { source: source || 'Workspace_Furniture_Requirements_Matrix.xlsx', rev: (h >>> 0).toString(16), count: ids.length, zones };
}

/* Read a requirements matrix workbook (.xlsx) and bind it to the solver as S.matrix (rules used by arch.js checks / metrics). */
async function impMatrix(file) {
  if (!window.XLSX) await loadScript(XLSXJS).catch(() => { throw new Error('Could not load the spreadsheet reader. Check your internet connection.'); });
  const wb = window.XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
  const names = wb.SheetNames.slice().sort((a, b) => (/consolidated/i.test(b) ? 1 : 0) - (/consolidated/i.test(a) ? 1 : 0));
  let res = null;
  for (const n of names) { const r = normalizeRequirementsMatrix(window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: false }), file.name); if (!r.error) { res = r; break; } res = res || r; }
  let entrances = null; for (const n of names) entrances = entrances || normalizeEntranceRows(window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: false }));
  if (entrances && (!res || res.error)) return { entrances, count: 0 };   // a workbook that only sets entrances
  if (!res || res.error) throw new Error((res && res.error) || 'No requirements matrix found in that workbook.');
  return entrances ? { ...res, entrances } : res;
}
function applyRequirementsMatrix(m) {
  if (m && m.entrances) { const { entrances, ...rest } = m; applyEntranceOverrides(entrances); m = rest; if (!m.zones) return true; }
  if (!m || !m.zones) return false;
  if (Object.values(m.zones).some(z => z.door) && !(PLAN && PLAN.edited)) invalidate();   // door columns change the doors, so an unedited plan is solved again
  S.matrix = m;   // checks re-run on the next render (the matrix is part of the architectural signature); manual edits are kept
  return true;
}

/* Imported entrance overrides. A hand-edited plan keeps its edits: only its entrance changes, in place. */
function applyEntranceOverrides(e) {
  const keep = PLAN && PLAN.edited && PLAN.arch && PLAN.sig === planSig(), v = PLAN && PLAN.arch && PLAN.arch.cfg.variant;
  if (keep) pushUndo();
  setEntrances({ ...((S.arch && S.arch.entrances) || {}), ...e });
  if (!keep) { invalidate(); return; }
  if (e[v]) { try { archEntranceInPlace(PLAN, S); } catch (err) { edUndo(true); throw err; } }
  PLAN.sig = planSig();
}

/* ---------- keyword typing for exclusions ---------- */
const EX_WORDS = [
  ['lobby', /lobby/i], ['lift', /\b(lift|elev|elevator)s?\b|lift/i], ['stair', /stair|staircase|fire\s*escape/i],
  ['wash', /\b(wc|toilet|wash|restroom|lav|gents|ladies|male|female)/i], ['shaft', /shaft|duct|riser/i],
  ['elec', /elec|ups|lt\s*room|panel/i], ['server', /server|hub\s*room|\bit\s*room|data/i], ['ahu', /ahu|plant|mech/i],
  ['fire', /refuge|fire\s*control/i], ['core', /\bcore\b/i]
];
const exType = s => { for (const [t, re] of EX_WORDS) if (re.test(s || '')) return t; return null; };

/* ---------- DXF parsing ---------- */
function parseDXF(text) {
  const L = text.split(/\r\n|\r|\n/), P = [];
  for (let i = 0; i + 1 < L.length; i += 2) P.push([parseInt(L[i], 10), L[i + 1].trim()]);
  let sec = null, hdr = '', units = 0, cur = null, poly = null, curBlock = null;
  const blocks = {}, ents = []; let target = ents;
  const flush = () => {
    if (!cur) return;
    if (cur.type === 'VERTEX') { if (poly) poly.pts.push([cur.x, cur.y]); }
    else if (cur.type === 'SEQEND') { if (poly) { target.push(poly); poly = null; } }
    else if (cur.type === 'POLYLINE') poly = { type: 'LWPOLYLINE', layer: cur.layer, flag: cur.flag, pts: [] };
    else if (['LWPOLYLINE', 'LINE', 'CIRCLE', 'TEXT', 'MTEXT', 'INSERT'].includes(cur.type)) target.push(cur);
    cur = null;
  };
  for (const [c, v] of P) {
    if (c === 0) {
      flush();
      if (v === 'SECTION') { sec = '?'; continue; }
      if (v === 'ENDSEC') { sec = null; continue; }
      if (v === 'EOF') break;
      if (sec === 'BLOCKS' && v === 'BLOCK') { curBlock = { name: '', bx: 0, by: 0, ents: [] }; target = curBlock.ents; cur = { type: 'BLOCK' }; continue; }
      if (sec === 'BLOCKS' && v === 'ENDBLK') { if (curBlock) blocks[curBlock.name] = curBlock; curBlock = null; target = ents; continue; }
      if (sec === 'ENTITIES' || sec === 'BLOCKS') cur = { type: v, layer: '0', pts: [], flag: 0 };
      continue;
    }
    if (sec === '?') { if (c === 2) sec = v; continue; }
    if (sec === 'HEADER') { if (c === 9) hdr = v; else if (hdr === '$INSUNITS' && c === 70) units = +v; continue; }
    if (!cur) continue;
    if (cur.type === 'BLOCK') { if (c === 2) curBlock.name = v; else if (c === 10) curBlock.bx = +v; else if (c === 20) curBlock.by = +v; continue; }
    switch (c) {
      case 8: cur.layer = v; break;
      case 70: cur.flag = +v; break;
      case 10: if (cur.type === 'LWPOLYLINE') cur.pts.push([+v, 0]); else cur.x = +v; break;
      case 20: if (cur.type === 'LWPOLYLINE') { const p = cur.pts[cur.pts.length - 1]; if (p) p[1] = +v; } else cur.y = +v; break;
      case 11: cur.x2 = +v; break;
      case 21: cur.y2 = +v; break;
      case 40: cur.r = +v; break;
      case 1: cur.text = (cur.text || '') + v; break;
      case 3: if (cur.type === 'MTEXT') cur.text = (cur.text || '') + v; break;
      case 2: cur.name = v; break;
      case 41: cur.sx = +v; break;
      case 42: cur.sy = +v; break;
      case 50: cur.rot = +v; break;
    }
  }
  flush();
  return { units, ents, blocks };
}
/* flatten entities (expanding block inserts) into polygons, segments, circles and texts in drawing units */
function dxfShapes(d) {
  const polys = [], segs = [], circles = [], texts = [];
  const walk = (list, tf, sc, depth) => {
    for (const e of list) {
      if (e.type === 'LWPOLYLINE' && e.pts.length >= 2) {
        const pts = e.pts.map(p => tf(p[0], p[1]));
        const closed = (e.flag & 1) || (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6);
        if (closed && pts.length >= 3) polys.push({ pts, layer: e.layer });
        else for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1], e.layer]);
      } else if (e.type === 'LINE' && isFinite(e.x2)) segs.push([tf(e.x, e.y), tf(e.x2, e.y2), e.layer]);
      else if (e.type === 'CIRCLE' && e.r > 0) circles.push({ c: tf(e.x, e.y), r: e.r * sc, layer: e.layer });
      else if ((e.type === 'TEXT' || e.type === 'MTEXT') && e.text) texts.push({ p: tf(e.x, e.y), s: e.text.replace(/\\[A-Za-z][^;\\]*;|\\P|[{}]/g, ' ').replace(/\s+/g, ' ').trim(), layer: e.layer });
      else if (e.type === 'INSERT' && depth < 3 && d.blocks[e.name]) {
        const b = d.blocks[e.name], sx = e.sx || 1, sy = e.sy || sx, a = (e.rot || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
        const tf2 = (x, y) => { const lx = (x - b.bx) * sx, ly = (y - b.by) * sy; return tf(e.x + lx * ca - ly * sa, e.y + lx * sa + ly * ca); };
        walk(b.ents, tf2, sc * Math.abs(sx), depth + 1);
      }
    }
  };
  walk(d.ents, (x, y) => [x, y], 1, 0);
  // join loose lines into closed loops (outlines are often drawn with LINEs)
  if (segs.length && segs.length < 30000) {
    const all = segs.flatMap(s => [s[0], s[1]]);
    const ext = Math.max(...all.map(p => Math.abs(p[0])), ...all.map(p => Math.abs(p[1])), 1), tol = ext * 1e-6 + 1e-6;
    const key = p => `${Math.round(p[0] / tol)},${Math.round(p[1] / tol)}`, adj = new Map(), used = new Uint8Array(segs.length);
    segs.forEach((s, i) => [key(s[0]), key(s[1])].forEach(k => { if (!adj.has(k)) adj.set(k, []); adj.get(k).push(i); }));
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1; const start = key(segs[i][0]); const pts = [segs[i][0], segs[i][1]]; let endK = key(segs[i][1]), guard = 0;
      while (endK !== start && guard++ < 5000) {
        const nx = (adj.get(endK) || []).find(j => !used[j]); if (nx == null) break;
        used[nx] = 1; const s = segs[nx], fw = key(s[0]) === endK; const np = fw ? s[1] : s[0];
        pts.push(np); endK = key(np);
      }
      if (endK === start && pts.length >= 4) { pts.pop(); polys.push({ pts, layer: segs[i][2] }); }
    }
  }
  return { polys, circles, texts };
}
const UNIT_F = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };
function guessUnits(sh) {
  const xs = sh.polys.flatMap(p => p.pts.map(q => q[0])), ys = sh.polys.flatMap(p => p.pts.map(q => q[1]));
  if (!xs.length) return 1;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return span > 3000 ? 0.001 : span > 400 ? 0.01 : 1;   // mm, cm, or metres
}
function simplify(pts) {
  let p = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.02);
  for (let changed = true; changed && p.length > 3;) {
    changed = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 0.01 * Math.hypot(c[0] - a[0], c[1] - a[1])) { p.splice(i, 1); changed = true; break; }
    }
  }
  return p;
}
const centroid = pts => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
const rnd = v => Math.round(v * 100) / 100;
/* turn DXF shapes into an outline, typed exclusions and columns (metres, y down, origin at outline top-left) */
function classifyDXF(sh, f, outlineIdx) {
  const T = p => [p[0] * f, -p[1] * f];
  const polys = sh.polys.map(p => ({ pts: p.pts.map(T), layer: p.layer })).map(p => ({ ...p, area: polyArea(p.pts), bb: bbox(p.pts) })).filter(p => p.area > 0.01);
  const circles = sh.circles.map(c => ({ c: T(c.c), r: c.r * f, layer: c.layer }));
  const texts = sh.texts.map(t => ({ p: T(t.p), s: t.s, layer: t.layer }));
  const frame = /frame|border|title|sheet|vport|viewport|defpoint/i;
  const cands = polys.filter(p => p.area >= 40 && !frame.test(p.layer)).sort((a, b) => b.area - a.area).slice(0, 6);
  if (!cands.length) return { error: 'No closed outline of 40 m² or more was found. Check the units, or draw the outer walls as a closed polyline.' };
  // a sheet frame tends to contain everything with a big margin; prefer the next candidate then
  let oi = outlineIdx;
  if (oi == null) { oi = 0; if (cands[1] && cands[1].area > cands[0].area * 0.25 && cands[0].pts.length === 4 && cands.slice(1).every(c => cands[0].bb.x < c.bb.x - 1 && cands[0].bb.y < c.bb.y - 1)) oi = 1; }
  const out = cands[Math.min(oi, cands.length - 1)], ob = out.bb, inside = pt => pip(pt, out.pts);
  const shift = p => [rnd(p[0] - ob.x), rnd(p[1] - ob.y)];
  // columns: small, near-square shapes; prefer a column layer, else the most common size
  const small = [...polys.filter(p => p !== out && Math.max(p.bb.w, p.bb.h) >= 0.15 && Math.max(p.bb.w, p.bb.h) <= 1.5 && Math.max(p.bb.w, p.bb.h) / Math.max(0.01, Math.min(p.bb.w, p.bb.h)) < 2 && inside(centroid(p.pts)))
    .map(p => ({ x: p.bb.x + p.bb.w / 2, y: p.bb.y + p.bb.h / 2, w: p.bb.w, d: p.bb.h, shape: 'rect', layer: p.layer })),
    ...circles.filter(c => c.r * 2 >= 0.15 && c.r * 2 <= 1.5 && inside(c.c)).map(c => ({ x: c.c[0], y: c.c[1], w: c.r * 2, d: c.r * 2, shape: 'circ', layer: c.layer }))];
  let cols = small.filter(c => /col/i.test(c.layer));
  if (!cols.length && small.length) {
    const grp = {}; small.forEach(c => { const k = `${c.shape}${Math.round(c.w * 20)}x${Math.round(c.d * 20)}`; (grp[k] = grp[k] || []).push(c); });
    const best = Object.values(grp).sort((a, b) => b.length - a.length)[0]; if (best && best.length >= 3) cols = best;
  }
  const dedup = []; cols.forEach(c => { if (!dedup.some(o => Math.hypot(o.x - c.x, o.y - c.y) < 0.3)) dedup.push(c); });
  cols = dedup;
  // exclusions: closed shapes inside the outline named by their layer or a label inside them
  const colSet = new Set(cols);
  const ex = [];
  polys.forEach(p => {
    if (p === out || p.area < 0.8 || p.area > out.area * 0.3 || !inside(centroid(p.pts))) return;
    if (cols.some(c => Math.abs(c.x - (p.bb.x + p.bb.w / 2)) < 0.05 && Math.abs(c.y - (p.bb.y + p.bb.h / 2)) < 0.05)) return;
    const label = texts.filter(t => t.p[0] >= p.bb.x && t.p[0] <= p.bb.x + p.bb.w && t.p[1] >= p.bb.y && t.p[1] <= p.bb.y + p.bb.h).map(t => t.s).join(' ');
    const type = exType(p.layer) || exType(label);
    if (!type) return;
    const r = { type, x: rnd(p.bb.x - ob.x), y: rnd(p.bb.y - ob.y), w: rnd(p.bb.w), h: rnd(p.bb.h), label: label.slice(0, 40) };
    if (!ex.some(o => Math.abs(o.x - r.x) < 0.1 && Math.abs(o.y - r.y) < 0.1 && Math.abs(o.w - r.w) < 0.1)) ex.push(r);
  });
  // balconies / terraces: closed shapes outside the outline on a balcony layer or with a balcony label, sitting against it
  const balRe = /balcon|terrace|sit-?out|deck|verandah/i, balconies = [];
  polys.forEach(p => {
    if (p === out || p.area < 0.8 || p.area > out.area * 0.3 || inside(centroid(p.pts))) return;
    const label = texts.filter(t => t.p[0] >= p.bb.x && t.p[0] <= p.bb.x + p.bb.w && t.p[1] >= p.bb.y && t.p[1] <= p.bb.y + p.bb.h).map(t => t.s).join(' ');
    if (!balRe.test(p.layer) && !balRe.test(label)) return;
    balconies.push({ x: rnd(p.bb.x - ob.x), y: rnd(p.bb.y - ob.y), w: rnd(p.bb.w), h: rnd(p.bb.h), kind: /terrace/i.test(p.layer + ' ' + label) ? 'terrace' : 'balcony', label: label.slice(0, 40) });
  });
  // main entrance: a label or a shape on an entrance layer, close to the outline (service, fire and exit doors are left out)
  const entRe = /\b(main\s*)?(entrance|entry)\b/i, notMain = /service|fire|emerg|exit|goods|staff/i, outline = simplify(out.pts).map(shift); let ent = null;
  const spots = texts.filter(t => (entRe.test(t.s) || (/entrance|entry/i.test(t.layer) && /^\s*E\s*$/.test(t.s))) && !notMain.test(t.s + ' ' + t.layer)).map(t => t.p)
    .concat(polys.filter(p => p !== out && entRe.test(p.layer) && !notMain.test(p.layer)).map(p => [p.bb.x + p.bb.w / 2, p.bb.y + p.bb.h / 2]), circles.filter(c => entRe.test(c.layer) && !notMain.test(c.layer)).map(c => c.c)).map(shift);
  spots.forEach(p => { const e = impEntAt(p, outline); if (e && (!ent || e.d < ent.d)) ent = e; });
  return {
    ent: ent && { side: ent.side, pos: ent.pos, at: ent.at },
    outline, outlineLayer: out.layer, candidates: cands.map(c => `${Math.round(c.area)} m² (${c.layer})`), outlineIdx: oi,
    exclusions: ex, columns: cols.map(c => ({ x: rnd(c.x - ob.x), y: rnd(c.y - ob.y), w: rnd(c.w), d: rnd(c.d), shape: c.shape })), width: rnd(ob.w), depth: rnd(ob.h), balconies
  };
}

/* ---------- PDF / image ---------- */
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the PDF reader. Check your internet connection.')); document.head.appendChild(s); }); }
async function pdfLib() {
  if (!window.pdfjsLib) { await loadScript(PDFJS); await loadScript(PDFJS_WORKER); }   // the worker script on the page lets pdf.js run without a separate worker
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  return window.pdfjsLib;
}
async function renderPdfPage(n) {
  const page = await IMP.pdf.getPage(n), v1 = page.getViewport({ scale: 1 }), k = Math.min(4, 2200 / Math.max(v1.width, v1.height));
  const vp = page.getViewport({ scale: k }), cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  // pdf.js waits on animation frames, which stop in background tabs; use a timer while this page renders
  const raf = window.requestAnimationFrame, caf = window.cancelAnimationFrame;
  window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16);
  window.cancelAnimationFrame = id => clearTimeout(id);
  try { await page.render({ canvasContext: ctx, viewport: vp }).promise; }
  finally { window.requestAnimationFrame = raf; window.cancelAnimationFrame = caf; }
  return cv;
}
function imageToCanvas(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, 2200 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That image could not be opened.')); };
    im.src = url;
  });
}
const toBlob = cv => new Promise(r => cv.toBlob(r, 'image/jpeg', 0.88));
async function aiSampleForImages() {
  if (!(window.claude && typeof window.claude.use === 'function')) return null;
  let s = (typeof AI !== 'undefined' && AI.sample) || null;
  if (!s) { try { s = await window.claude.use('sample'); } catch { s = null; } }
  if (!s) return null;
  try { const lim = await s.limits(); return lim.images ? s : null; } catch { return null; }
}
const AI_EXTRACT_PROMPT = `This image is an architectural floor plan of one office floor. Extract the floor plate for a space-planning tool.
Return ONLY a JSON object:
{"outline":[[x,y],...],"exclusions":[{"type":"lift|lobby|stair|wash|shaft|elec|server|ahu|fire|core|other","x":0,"y":0,"w":0,"h":0,"label":"text seen"}],"columns":[[x,y],...],"entrance":[x,y] or null,"overall_width_m":null,"notes":"short"}
Rules:
- All coordinates are FRACTIONS of the image size: x from 0 (left edge) to 1 (right edge), y from 0 (top) to 1 (bottom). Exclusion x,y is the top-left corner, w,h its size, also as fractions.
- outline: the outer face of the external walls of the main floor plate, as an orthogonal polygon (only horizontal and vertical edges where the walls are), clockwise, without repeating the first point. Ignore title blocks, legends, north arrows and sheet borders.
- exclusions: non-usable areas only: lifts, lift lobby, staircases, toilets/washrooms, shafts/ducts, electrical/UPS, server/hub rooms, AHU/plant rooms, refuge/fire control, or a combined building core. Use the room labels to pick the type.
- columns: centres of structural columns (small solid squares or circles, usually on a regular grid).
- entrance: the centre of the main entrance door on the outline, if the drawing shows or labels it, else null. Not fire exits or service doors.
- overall_width_m: the real horizontal width of the outline in metres if a dimension line or scale bar lets you read it, else null.
Be precise: measure positions carefully against the image edges.`;

/* ---------- review dialog ---------- */
function impOpen() { $('#impModal').hidden = false; }
function impClose() { if (IMP.ctl) IMP.ctl.abort(); $('#impModal').hidden = true; IMP.kind = null; }
function impStatus(t, bad) { const el = $('#impStatus'); el.textContent = t; el.classList.toggle('bad', !!bad); }
function impPreview() {
  const svg = $('#impSvg'), R = IMP.result;
  if (IMP.kind === 'dxf') {
    if (!R || R.error) { svg.innerHTML = ''; return; }
    const W = Math.max(R.width, 1), H = Math.max(R.depth, 1), pad = Math.max(W, H) * 0.05;
    svg.setAttribute('viewBox', `${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`);
    let h = `<polygon points="${R.outline.map(p => p.join(',')).join(' ')}" fill="rgba(31,95,191,.07)" stroke="#1B2430" stroke-width="${W / 300}"/>`;
    if ($('#impEx').checked) R.exclusions.forEach(e => { const t = EXCL[e.type]; h += `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" fill="${t.c}" stroke="${t.k}" stroke-width="${W / 500}"/>`; });
    if ($('#impCol').checked) R.columns.forEach(c => h += `<rect x="${c.x - c.w / 2}" y="${c.y - c.d / 2}" width="${c.w}" height="${c.d}" fill="#2B3440"/>`);
    if (R.ent && $('#impOut').checked) h += `<circle cx="${R.ent.at[0]}" cy="${R.ent.at[1]}" r="${W / 80}" fill="#1F5FBF"/>`;
    svg.innerHTML = h; return;
  }
  // image: show the page with the AI result on top (fractions of the image)
  const iw = IMP.img.w, ih = IMP.img.h; svg.setAttribute('viewBox', `0 0 ${iw} ${ih}`);
  let h = `<image href="${IMP.img.url}" x="0" y="0" width="${iw}" height="${ih}"/>`;
  if (R) {
    const P = p => `${p[0] * iw},${p[1] * ih}`;
    if (R.outline && R.outline.length > 2) h += `<polygon points="${R.outline.map(P).join(' ')}" fill="rgba(31,95,191,.10)" stroke="#1F5FBF" stroke-width="${iw / 250}"/>`;
    if ($('#impEx').checked) (R.exclusions || []).forEach(e => { const t = EXCL[e.type] || EXCL.other; h += `<rect x="${e.x * iw}" y="${e.y * ih}" width="${e.w * iw}" height="${e.h * ih}" fill="${t.c}" fill-opacity=".75" stroke="${t.k}" stroke-width="${iw / 400}"/>`; });
    if ($('#impCol').checked) (R.columns || []).forEach(c => h += `<circle cx="${c[0] * iw}" cy="${c[1] * ih}" r="${iw / 180}" fill="#C0392B"/>`);
    if (R.entrance && $('#impOut').checked) h += `<circle cx="${R.entrance[0] * iw}" cy="${R.entrance[1] * ih}" r="${iw / 110}" fill="#1F5FBF"/>`;
  }
  svg.innerHTML = h;
}
function impSummary() {
  const R = IMP.result, ex = R && !R.error ? (R.exclusions || []) : [], cols = R && !R.error ? (R.columns || []) : [];
  $('#impExN').textContent = ex.length; $('#impColN').textContent = cols.length;
  const types = {}; ex.forEach(e => types[e.type] = (types[e.type] || 0) + 1);
  $('#impTypes').textContent = Object.entries(types).map(([t, n]) => `${(EXCL[t] || EXCL.other).n}${n > 1 ? ' ×' + n : ''}`).join(', ') || 'none found';
  $('#impApply').disabled = !(R && !R.error && R.outline && R.outline.length >= 3);
}
function impShowRows() {
  const dxf = IMP.kind === 'dxf';
  $('#impUnitsRow').hidden = !dxf; $('#impOutlineRow').hidden = !dxf || !(IMP.result && IMP.result.candidates && IMP.result.candidates.length > 1);
  $('#impScaleRow').hidden = dxf; $('#impPageRow').hidden = dxf || IMP.pages < 2; $('#impUnderlay').hidden = dxf; $('#impAiBtn').hidden = dxf;
}
function impRunDXF(outlineIdx) {
  const f = +$('#impUnits').value || guessUnits(IMP.dxfShapes);
  IMP.result = classifyDXF(IMP.dxfShapes, f, outlineIdx);
  if (IMP.result.error) impStatus(IMP.result.error, true);
  else {
    impStatus(`Found a ${IMP.result.width} × ${IMP.result.depth} m outline (layer “${IMP.result.outlineLayer}”), ${IMP.result.exclusions.length} exclusions${IMP.result.ent ? ', the main entrance' : ''} and ${IMP.result.columns.length} columns. Untick anything you don’t want, then Apply.`);
    $('#impOutline').innerHTML = IMP.result.candidates.map((c, i) => `<option value="${i}" ${i === IMP.result.outlineIdx ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }
  impShowRows(); impSummary(); impPreview();
}
async function impAI() {
  const s = await aiSampleForImages();
  if (!s) { impStatus('AI reading is available when the planner is opened from its claude.ai link. You can still use the drawing as an underlay and trace it.', true); return; }
  IMP.ctl = new AbortController(); $('#impAiBtn').disabled = true; $('#impStop').hidden = false;
  impStatus('Claude is reading the drawing… this can take up to a minute.');
  try {
    const blob = await toBlob(IMP.img.canvas);
    const r = await s.json(AI_EXTRACT_PROMPT, { images: blob, modelTier: 'default', signal: IMP.ctl.signal, cache: false });
    const ok = r && Array.isArray(r.outline) && r.outline.length >= 3;
    IMP.result = ok ? {
      outline: r.outline.filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map(p => [clamp(+p[0], 0, 1), clamp(+p[1], 0, 1)]),
      exclusions: (Array.isArray(r.exclusions) ? r.exclusions : []).filter(e => e && isFinite(e.x) && isFinite(e.w)).map(e => ({ type: EXCL[e.type] ? e.type : (exType(e.label) || 'other'), x: +e.x, y: +e.y, w: Math.abs(+e.w), h: Math.abs(+e.h), label: String(e.label || '').slice(0, 40) })),
      columns: (Array.isArray(r.columns) ? r.columns : []).filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map(p => [+p[0], +p[1]]),
      entrance: Array.isArray(r.entrance) && isFinite(r.entrance[0]) && isFinite(r.entrance[1]) && r.entrance[0] !== null && r.entrance[1] !== null ? [clamp(+r.entrance[0], 0, 1), clamp(+r.entrance[1], 0, 1)] : null
    } : null;
    if (!ok) impStatus('Claude could not find a clear floor outline. Use the drawing as an underlay and trace it instead.', true);
    else {
      if (isFinite(r.overall_width_m) && r.overall_width_m > 0 && !$('#impWidth').value) $('#impWidth').value = r1(toU(+r.overall_width_m));
      impStatus(`Claude found the outline, ${IMP.result.exclusions.length} exclusions and ${IMP.result.columns.length} columns${r.notes ? ' — ' + String(r.notes).slice(0, 140) : ''}. Check the overlay, enter the real width if it is empty, then Apply.`);
    }
  } catch (e) {
    const msg = { cancelled: 'Stopped.', not_granted: 'The planner was not allowed to use Claude, so AI reading is off. Use the drawing as an underlay instead.', images_unavailable: 'This view cannot send images to Claude. Use the drawing as an underlay instead.', rate_limited: 'Too many requests just now. Try again in a moment.', invalid_json: 'Claude’s answer could not be read. Try again, or use the drawing as an underlay.' }[e && e.code];
    impStatus(msg || 'Reading the drawing failed. Try again, or use it as an underlay and trace it.', true);
  } finally { IMP.ctl = null; $('#impAiBtn').disabled = false; $('#impStop').hidden = true; impSummary(); impPreview(); }
}
async function impLoadPage(n) {
  impStatus(`Rendering page ${n}…`);
  const cv = await renderPdfPage(n);
  IMP.page = n; IMP.img = { canvas: cv, w: cv.width, h: cv.height, url: cv.toDataURL('image/jpeg', 0.85) }; IMP.result = null;
  $('#impPage').value = n; impShowRows(); impSummary(); impPreview();
}

/* ---------- applying the result ---------- */
function orthogonalize(pts) {
  const p = pts.map(q => q.slice());
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    if (dx < dy * 0.18) { const x = (a[0] + b[0]) / 2; a[0] = b[0] = x; } else if (dy < dx * 0.18) { const y = (a[1] + b[1]) / 2; a[1] = b[1] = y; }
  }
  return simplify(p.map(q => [Math.round(q[0] * 20) / 20, Math.round(q[1] * 20) / 20]));
}
function applyColumns(cols, byRef) {
  if (!cols.length) return;
  const w = byRef ? byRef.w : 0.6, d = byRef ? byRef.d : 0.6, shape = byRef ? byRef.shape : 'rect';
  const ref = (S.floor.columns || [])[0] || { mat: 'RCC' };
  S.floor.columns = [{ tag: 'C1', mat: ref.mat || 'RCC', shape, w, d, place: 'coords', sx: 8.4, sy: 8.4, qty: 0, pts: cols, skip: [] }];
  S.floor.colOn = true;
}
/* A new outline replaces the building, so what hung on the old one goes: its balconies and hand-placed entrances */
function impNewOutline(balconies, ent) {
  if ((balconies && balconies.length) || S.floor.balconies) S.floor.balconies = balconies || [];
  if (S.arch && S.arch.entrances) setEntrances(null);
  if (ent) S.floor.ent = { ...S.floor.ent, side: ent.side, pos: ent.pos };
}
/* Nearest wall of an outline to a point, as a Step 1 entrance */
function impEntAt(p, pts) {
  const b = bbox(pts); let best = null;
  arEdges(pts).forEach(e => { if (!e.ortho) return; const s = clamp((p[0] - e.a[0]) * e.ux + (p[1] - e.a[1]) * e.uy, 0, e.L), q = [e.a[0] + e.ux * s, e.a[1] + e.uy * s], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > 4 || (best && best.d <= d)) return;
    const side = arSideOf([e.nx, e.ny]); best = { d, side, at: q.map(rnd), pos: rnd(clamp(side === 'N' || side === 'S' ? (q[0] - b.x) / b.w : (q[1] - b.y) / b.h, 0, 1)) }; });
  return best;
}
function impApply() {
  const R = IMP.result; if (!R || R.error) return;
  const useOut = $('#impOut').checked, useEx = $('#impEx').checked, useCol = $('#impCol').checked;
  fPushUndo(true);
  if (IMP.kind === 'dxf') {
    if (useOut) {
      S.floor.method = 'coords'; S.floor.pts = R.outline;
      // balconies are stored as rectangles; arch.js snaps them to the exterior edge they hang from (or rejects them)
      impNewOutline((R.balconies || []).map((b, i) => ({ id: `B${i + 1}`, x: b.x, y: b.y, w: b.w, h: b.h, kind: b.kind })), R.ent);
    }
    if (useEx && R.exclusions.length) S.floor.coreMode = 'fixed';   // the building's own stairs, lifts and washrooms stay where they are
    if (useEx) S.floor.cores = R.exclusions.map(e => ({ type: e.type, x: e.x, y: e.y, w: Math.max(0.3, e.w), h: Math.max(0.3, e.h) }));
    if (useCol && R.columns.length) {
      const med = k => R.columns.map(c => c[k]).sort((a, b) => a - b)[Math.floor(R.columns.length / 2)];
      applyColumns(R.columns.map(c => [c.x, c.y]), { w: med('w'), d: med('d'), shape: R.columns.filter(c => c.shape === 'circ').length > R.columns.length / 2 ? 'circ' : 'rect' });
    }
  } else {
    const wReal = fromU(num($('#impWidth').value));
    if (!(wReal > 0)) { impStatus('Enter the real width of the floor outline (the distance between its left and right walls) so the drawing can be scaled.', true); $('#impWidth').focus(); return; }
    const iw = IMP.img.w, ih = IMP.img.h, ob = bbox(R.outline.map(p => [p[0] * iw, p[1] * ih]));
    const k = wReal / Math.max(1, ob.w);                         // metres per pixel
    const M = p => [p[0] * iw * k, p[1] * ih * k];
    const t = S.floor.trace; t.img = IMP.img.url; t.imgW = iw * k; t.imgH = ih * k; t.op = 0.45;
    S.floor.method = 'trace';
    if (useOut) { S.floor.pts = orthogonalize(R.outline.map(M)); impNewOutline(null, R.entrance && impEntAt(M(R.entrance), S.floor.pts)); }
    if (useEx && (R.exclusions || []).length) S.floor.coreMode = 'fixed';
    if (useEx) S.floor.cores = (R.exclusions || []).map(e => { const a = M([e.x, e.y]); return { type: e.type, x: rnd(a[0]), y: rnd(a[1]), w: Math.max(0.3, rnd(e.w * iw * k)), h: Math.max(0.3, rnd(e.h * ih * k)) }; });
    if (useCol) applyColumns((R.columns || []).map(c => { const a = M(c); return [rnd(a[0]), rnd(a[1])]; }));
  }
  FS.sel = null; tool.mode = null; tool.pts = []; invalidate(); plateChanged(useEx || IMP.kind !== 'dxf'); view.floor = null; impClose(); go(1);
  const st = areaStats(S);
  toast(`Imported: ${fmtA(st.gross)} floor, ${S.floor.cores.length} exclusions, ${st.colQty} columns. Check it against the drawing; Undo reverses the import.`);
}
function impUnderlayOnly() {
  const t = S.floor.trace; fPushUndo(true);
  t.img = IMP.img.url; t.imgW = 50; t.imgH = 50 * IMP.img.h / IMP.img.w; t.op = 0.5;
  S.floor.method = 'trace'; S.floor.pts = []; S.floor.cores = []; impNewOutline(null);
  FS.sel = null; invalidate(); plateChanged(true); view.floor = null; impClose(); go(1);
  setTool('calib'); setStatus('Drawing loaded as an underlay. Calibrate: click two points of a known length.');
}

/* ---------- entry point ---------- */
async function impFile(file) {
  if (!file) return;
  const name = file.name.toLowerCase(), ext = name.split('.').pop();
  if (ext === 'dwg') { toast('DWG is a closed binary format that browsers cannot read. In AutoCAD use Save As → DXF (or Export → PDF), then upload that file.'); return; }
  if (ext === 'xlsx' || ext === 'xls') {   // a requirements matrix workbook, not a drawing
    try { const m = await impMatrix(file); applyRequirementsMatrix(m); toast(`${m.count ? `Requirements matrix loaded: ${m.count} zones from “${file.name}” now drive the layout checks.` : `Entrance settings loaded from “${file.name}”.`}${m.count && m.entrances ? ' Its entrance settings are applied too.' : ''}`); if (S.step === 5) { if (PLAN) renderPlan(); else go(5); } }
    catch (e) { toast(e.message || 'That workbook could not be read as a requirements matrix.'); }
    return;
  }
  IMP.file = file; IMP.result = null; IMP.img = null; IMP.pages = 1;
  $('#impTitle').textContent = `Import “${file.name}”`; $('#impWidth').value = ''; $('#impOut').checked = $('#impEx').checked = $('#impCol').checked = true;
  impOpen(); $('#impSvg').innerHTML = '';
  try {
    if (ext === 'dxf') {
      IMP.kind = 'dxf'; impShowRows(); impStatus('Reading the DXF…');
      const text = await file.text();
      if (!/SECTION/.test(text.slice(0, 5000))) throw new Error('This is not a text (ASCII) DXF. Save it from your CAD program as an ASCII DXF and try again.');
      const d = parseDXF(text); IMP.dxfShapes = dxfShapes(d);
      $('#impUnits').value = UNIT_F[d.units] ? String(UNIT_F[d.units]) : String(guessUnits(IMP.dxfShapes));
      impRunDXF();
    } else if (ext === 'pdf') {
      IMP.kind = 'img'; impShowRows(); impStatus('Opening the PDF…');
      const lib = await pdfLib();
      IMP.pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      IMP.pages = IMP.pdf.numPages; $('#impPageMax').textContent = IMP.pages;
      await impLoadPage(1);
      impStatus('Page rendered. Click “Read with AI” to extract the outline, exclusions and columns, or use it as an underlay and trace it yourself.');
    } else if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
      IMP.kind = 'img'; impShowRows();
      const cv = await imageToCanvas(file); IMP.img = { canvas: cv, w: cv.width, h: cv.height, url: cv.toDataURL('image/jpeg', 0.85) };
      impShowRows(); impSummary(); impPreview();
      impStatus('Image loaded. Click “Read with AI” to extract the outline, exclusions and columns, or use it as an underlay and trace it yourself.');
    } else throw new Error('Upload a PDF, DXF, PNG or JPG file.');
  } catch (e) { impStatus(e.message || 'That file could not be read.', true); }
}
$('#impFile').onchange = e => { impFile(e.target.files[0]); e.target.value = ''; };
$$('[data-import]').forEach(b => b.onclick = () => $('#impFile').click());
$('#impCancel').onclick = impClose;
$('#impApply').onclick = impApply;
$('#impUnderlay').onclick = impUnderlayOnly;
$('#impAiBtn').onclick = impAI;
$('#impStop').onclick = () => IMP.ctl && IMP.ctl.abort();
$('#impUnits').onchange = () => impRunDXF();
$('#impOutline').onchange = e => impRunDXF(+e.target.value);
$('#impPage').onchange = e => { const n = clamp(Math.round(num(e.target.value)), 1, IMP.pages); impLoadPage(n).catch(err => impStatus(err.message, true)); };
['#impOut', '#impEx', '#impCol'].forEach(s => $(s).onchange = impPreview);
// drop a file anywhere on the Step 1 canvas
const fw = $('#floorSvg').parentElement;
fw.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); fw.classList.add('dropping'); } });
fw.addEventListener('dragleave', () => fw.classList.remove('dropping'));
fw.addEventListener('drop', e => { e.preventDefault(); fw.classList.remove('dropping'); const f = e.dataTransfer.files[0]; if (f) impFile(f); });
