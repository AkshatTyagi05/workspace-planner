/* ============================================================
   Workspace Planner — floors of the building
   S.floors = [{ id, name, kind: 'ground' | 'office' | 'terrace', … }] from the lowest floor to the highest, S.floorId = the floor being
   edited. The open floor lives in S itself (S.floor, S.zones, S.profile, S.arch), so every control works on it as before; the other
   floors keep their own part in their record and are swapped in by floorSwitch. A project without S.floors has one office floor and
   behaves exactly as it always did.
     shared by the whole building: outline, columns, stairs / lifts / washrooms, planning standards, code preset, layout rotation
     per floor:                    areas, headcount, entrance, balconies, layout option, manual edits
   One floor (the anchor) decides where the stairs and lifts stand; every other floor is packed around that same position.
   ============================================================ */
const FLOOR_KINDS = { ground: 'Ground floor', office: 'Office floor', terrace: 'Terrace' };
const FL_VERTICAL = new Set(['stair', 'lift', 'lobby', 'shaft', 'core']);
const FL_PEOPLE = ['mode', 'hc', 'growth', 'cxo', 'dir', 'mgr', 'style', 'sharing', 'density'];
const FL_SHARED_ARCH = ['code', 'sprinklered', 'repair', 'strict'];
const FL_PARTS = ['zones', 'people', 'ent', 'balconies', 'annot', 'arch', 'plan', 'cores', 'key'];
const flClone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
const flStable = o => Array.isArray(o) ? `[${o.map(flStable).join()}]` : o && typeof o === 'object' ? `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + flStable(o[k])).join()}}` : JSON.stringify(o) || 'null';

/* ---------- the list ---------- */
const defaultFloors = () => [{ id: 'ground', name: 'Ground floor', kind: 'ground' }, { id: 'floor_1', name: 'Floor 1', kind: 'office', anchor: true }, { id: 'terrace', name: 'Terrace', kind: 'terrace' }];
const floorList = S => Array.isArray(S.floors) && S.floors.length ? S.floors : [{ id: 'floor_1', name: 'Floor 1', kind: 'office', anchor: true }];
const activeFloor = S => { const l = floorList(S); return l.find(f => f.id === S.floorId) || l[0]; };
const floorAnchor = S => { const l = floorList(S); return l.find(f => f.anchor) || l.find(f => f.kind === 'office') || l.find(f => f.kind !== 'terrace') || l[0]; };
/* New project: three floors, with the office floor open so the page starts on the layout it always started on */
function floorsInit(S) { S.floors = defaultFloors(); S.floorId = 'floor_1'; return S; }
/* Loaded data: an unusable list means a single-floor project; anything repairable is repaired */
function floorsNormalize(S) {
  const raw = Array.isArray(S.floors) ? S.floors.filter(f => f && typeof f === 'object' && !Array.isArray(f)) : [];
  if (!raw.length) { delete S.floors; delete S.floorId; return S; }
  const ids = new Set(); let ground = false, anchor = false;
  S.floors = raw.map(f => {
    let kind = FLOOR_KINDS[f.kind] ? f.kind : 'office'; if (kind === 'ground') { if (ground) kind = 'office'; ground = true; }
    let id = typeof f.id === 'string' && /^[\w-]{1,40}$/.test(f.id) ? f.id : ''; if (!id || ids.has(id)) id = flNewId(ids, kind); ids.add(id);
    const out = { ...f, id, kind, name: typeof f.name === 'string' && f.name.trim() ? f.name.trim().slice(0, 60) : flName(id, kind) };
    if (f.anchor && !anchor) anchor = true; else delete out.anchor;
    ['zones', 'people', 'ent', 'arch', 'plan'].forEach(k => { if (k in out && (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k]))) delete out[k]; });
    if (out.ent && !(['N', 'E', 'S', 'W'].includes(out.ent.side) && isFinite(out.ent.pos))) delete out.ent;
    if (out.zones) Object.keys(out.zones).forEach(k => { if (!out.zones[k] || typeof out.zones[k] !== 'object') delete out.zones[k]; });
    if (out.people) Object.keys(out.people).forEach(k => { if (!FL_PEOPLE.includes(k) || (k === 'style' ? !STYLES[out.people[k]] : k === 'mode' ? !['hc', 'area'].includes(out.people[k]) : !isFinite(out.people[k]))) delete out.people[k]; });
    if (out.cores && !(Array.isArray(out.cores) && out.cores.every(c => c && ['x', 'y', 'w', 'h'].every(k => isFinite(c[k]))))) delete out.cores;
    if ('balconies' in out && !Array.isArray(out.balconies)) delete out.balconies;
    if (out.plan && !(Array.isArray(out.plan.zones) && Array.isArray(out.plan.pts) && Array.isArray(out.plan.cores))) delete out.plan;
    return out;
  });
  if (!ids.has(S.floorId)) S.floorId = S.floors[0].id;
  floorAnchor(S).anchor = true;
  return S;
}
function flNewId(ids, kind) {
  if (kind !== 'office' && !ids.has(kind)) return kind;
  const base = kind === 'terrace' ? 'terrace' : 'floor'; let n = kind === 'terrace' ? 2 : 1; while (ids.has(`${base}_${n}`)) n++; return `${base}_${n}`;
}
const flName = (id, kind) => { const n = /_(\d+)$/.exec(id); return kind === 'office' ? `Floor ${n ? n[1] : id}` : FLOOR_KINDS[kind] + (n ? ' ' + n[1] : ''); };

/* ---------- areas each kind of floor starts with ---------- */
function floorPreset(kind) {
  if (kind === 'office') return {};                          // whatever is recommended for the headcount
  const on = kind === 'ground' ? { 'Z-16': 1, 'Z-17': 1, 'Z-18': 1, 'Z-11': 1, 'Z-13': 1, 'Z-08': 2, 'Z-14': 1 } : {};
  return Object.fromEntries(ZONES.map(z => [z.id, { on: !!on[z.id], touched: true, ...(on[z.id] > 1 ? { qty: on[z.id] } : {}) }]));
}

/* ---------- one floor as a planner state of its own ---------- */
const flPeople = p => Object.fromEntries(FL_PEOPLE.filter(k => p[k] !== undefined).map(k => [k, p[k]]));
const flIsOpen = (S, f) => activeFloor(S).id === f.id;
/* a floor without its own headcount / entrance follows the anchor floor */
const flPeopleOf = (S, f) => flIsOpen(S, f) ? flPeople(S.profile) : f.people || (f.id === floorAnchor(S).id ? flPeople(S.profile) : flPeopleOf(S, floorAnchor(S)));
const flEntOf = (S, f) => flIsOpen(S, f) ? S.floor.ent : f.ent || (f.id === floorAnchor(S).id ? S.floor.ent : flEntOf(S, floorAnchor(S)));
function floorState(S, id) {
  const f = floorList(S).find(x => x.id === id); if (!f || flIsOpen(S, f)) return { ...S };
  const q = { ...S, floorId: id, floor: { ...S.floor, ent: flClone(flEntOf(S, f)) }, profile: { ...S.profile, ...flPeopleOf(S, f) }, zones: flClone(f.zones) || floorPreset(f.kind) };
  if (f.balconies) q.floor.balconies = flClone(f.balconies); else delete q.floor.balconies;
  if (f.annot) q.floor.annot = flClone(f.annot); else delete q.floor.annot;   // levels and site notes belong to one floor
  const a = { ...(flClone(f.arch) || {}) }; FL_SHARED_ARCH.forEach(k => { if (S.arch && S.arch[k] !== undefined) a[k] = S.arch[k]; else delete a[k]; });
  if (Object.keys(a).length) q.arch = a; else delete q.arch;
  return q;
}
/* What a floor's layout depends on, whatever order the keys were written in. An edited plan is only reused while this still matches. */
function flKey(S) {
  const z = {}; Object.entries(S.zones || {}).forEach(([k, o]) => { if (o && Object.keys(o).some(p => o[p] != null && o[p] !== false)) z[k] = o; });
  return flStable([{ ...S.floor, trace: null, plate: undefined }, S.profile, z, S.arch || {}, S.matrix ? S.matrix.rev || S.matrix : 0]);
}
/* Put the open floor's data into its record (floorSwitch and floorPlans). `plan` = its up-to-date layout: where its stairs stand is
   noted, and the whole layout is kept when it was edited by hand. */
function flStash(S, plan) {
  const f = activeFloor(S), a = floorAnchor(S), same = (p, q) => flStable(p) === flStable(q);
  const people = flPeople(S.profile), ent = flClone(S.floor.ent), arch = { ...(S.arch || {}) }, key = flKey(S); FL_SHARED_ARCH.forEach(k => delete arch[k]);
  const rec = { ...f }; FL_PARTS.forEach(k => delete rec[k]);
  rec.zones = flClone(S.zones);
  if (f.id === a.id || !same(people, flPeopleOf(S, a))) rec.people = people;
  if (f.id === a.id || !same(ent, flEntOf(S, a))) rec.ent = ent;
  if (S.floor.balconies) rec.balconies = flClone(S.floor.balconies);
  if (S.floor.annot) rec.annot = flClone(S.floor.annot);
  if (Object.keys(arch).length) rec.arch = flClone(arch);
  if (plan) { rec.key = key; rec.cores = flClone(flUnturned(plan)); if (plan.edited) rec.plan = flClone(plan); }
  S.floors = floorList(S).map(x => x.id === f.id ? rec : x); S.floorId = f.id;
  return rec;
}
const flSaved = (S, f) => f.plan && f.key === flKey(floorState(S, f.id)) ? f.plan : null;
function flTurn(plan, rot) {                                 // the building was turned while this floor was closed
  const want = (((rot || 0) % 360) + 360) % 360; let n = 0;
  while ((plan.rot || 0) !== want && n++ < 4) rotatePlan(plan, 1);
  if (n && plan.arch) archRevalidate(plan);
  return plan;
}
/* Open another floor. Returns its hand-edited layout, or null when it has to be built. */
function floorSwitch(S, id, plan) {
  if (!floorList(S).some(f => f.id === id)) throw new Error(`No floor ${id}.`);
  if (activeFloor(S).id === id) return plan || null;
  flStash(S, plan);
  const f = S.floors.find(x => x.id === id), saved = flSaved(S, f), q = floorState(S, id);
  S.floorId = id; S.floor.ent = q.floor.ent; if (q.floor.balconies) S.floor.balconies = q.floor.balconies; else delete S.floor.balconies;
  if (q.floor.annot) S.floor.annot = q.floor.annot; else delete S.floor.annot;
  Object.assign(S.profile, flPeople(q.profile)); S.zones = q.zones; if (q.arch) S.arch = q.arch; else delete S.arch;
  const bare = { ...f }; FL_PARTS.forEach(k => delete bare[k]); S.floors = S.floors.map(x => x.id === id ? bare : x);
  return saved ? flTurn(saved, S.layoutRot) : null;
}

/* ---------- shared stairs and lifts ---------- */
const FL_MEMO = new Map();
const flMemo = (key, fn) => { if (FL_MEMO.has(key)) return FL_MEMO.get(key); const v = fn(); if (FL_MEMO.size > 24) FL_MEMO.delete(FL_MEMO.keys().next().value); FL_MEMO.set(key, v); return v; };
/* the cores of a plan with the layout rotation taken out, so floors can be compared */
function flUnturned(plan) {
  const n = Math.round(((plan.rot || 0) % 360) / 90); if (!n) return plan.cores;
  const p = { pts: plan.pts, cores: plan.cores, cols: [], corridors: [], zones: [], ent: [0, 0], bb: plan.bb || bbox(plan.pts), rot: plan.rot };
  for (let i = n; i < 4; i++) rotatePlan(p, 1);
  return p.cores.map(c => ({ ...c, x: arR3(c.x), y: arR3(c.y), w: arR3(c.w), h: arR3(c.h) }));
}
/* Where the anchor floor's layout puts the stairs, lifts and washrooms */
function floorCores(S) {
  const a = floorAnchor(S), q = floorState(S, a.id), cfg = archCfg(q); if (a.cores && a.key === flKey(q)) return flClone(a.cores);
  if (q.floor.coreMode !== 'vary' || !cfg.enabled || cfg.variant === 'legacy') return flClone(S.floor.cores);
  return flClone(flMemo('cores' + flKey(q), () => buildPlan({ ...q, layoutRot: 0 }).cores));
}
/* buildPlan hook: the open floor as a plain single-floor input, or { plan } for a terrace */
function floorBuildInput(S) {
  const f = activeFloor(S), q = { ...S }; delete q.floors; delete q.floorId;
  if (f.id !== floorAnchor(S).id) q.floor = { ...S.floor, cores: floorCores(S), coreMode: 'fixed' };
  if (f.kind !== 'office') q.floorKind = f.kind;
  return f.kind === 'terrace' ? { plan: buildTerrace(q) } : q;
}
/* What a ground floor or terrace carries besides its layout. Drawn from the plan's current geometry, so it follows edits and rotation. */
const flNum = (v, d, lo, hi) => v == null || v === '' || !isFinite(+v) ? d : clamp(+v, lo, hi);
function floorTag(plan, S) {
  const a = S.arch || {}, s = a.site || {}, t = a.terrace || {};
  if (S.floorKind === 'ground') { plan.floorKind = 'ground'; plan.site = { setback: flNum(s.setback, 3, 0, 30), gate: flNum(s.gate, 4, 1, 12) }; }
  if (S.floorKind === 'terrace') { plan.floorKind = 'terrace'; plan.roof = { rail: t.rail === 'railing' ? 'railing' : 'parapet', railH: flNum(t.railH, 1.1, 0.3, 3), pergola: t.pergola !== false, mep: t.mep !== false }; }
  return plan;
}

/* ---------- ground floor: arrival hall, and a use for every area ---------- */
/* The hall straight behind the entrance: a foyer / atrium on the entrance axis with reception, waiting and security beside it, ending in
   the access line before the stairs and lifts. Takes over the first stretch of the entrance spine. Returns { parts: [{ id, rect }], foh } or null. */
function floorHall(S, pts, cores, res, prog) {
  const E = res.entrance; if (!E || E.foyer) return null;
  const at = res.entryAt && !E.fixed ? res.entryAt : E.at, n = E.n, hz = n[1] !== 0, on = id => { const r = prog.rows.find(x => x.z.id === id); return r && r.on && r.qty > 0; };
  const R = (u0, u1, v0, v1) => { const a = arInward(at, n, 1, v0, v1); return hz ? { x: at[0] + u0, y: a.y, w: u1 - u0, h: a.h } : { x: a.x, y: at[1] + u0, w: a.w, h: u1 - u0 }; };
  const mine = r => { const X = arInter(r, R(-0.4, 0.4, 0, 1)); return r.role === 'spine' && X && (hz ? r.h >= r.w : r.w >= r.h); };   // the spine itself, running straight in
  const block = cores.concat(res.rects.filter(r => !mine(r))), free = r => !block.some(c => arInter(c, r)) && flRectPts(r).every(q => pip(q, pts) || onEdge(q, pts, 0.02)) && arRectInside(r, pts);
  const foh = ['Z-16', 'Z-17', 'Z-18'].filter(on), spine = res.rects.find(mine), half = spine ? (hz ? spine.w : spine.h) / 2 : 0.75;
  const lines = pts.concat(block.flatMap(flRectPts)).map(p => (hz ? p[0] : p[1]) - at[hz ? 0 : 1]), deep = pts.concat(block.flatMap(flRectPts)).map(p => ((hz ? at[1] - p[1] : at[0] - p[0])) * (hz ? n[1] : n[0]));
  let best = null; const tight = half + 0.05, depths = []; for (let D = S.hallTry ? 5 : 9; D >= 2 - 1e-9; D -= 0.5) depths.push(D); deep.forEach(D => { if (D >= 2 && D < depths[0]) depths.push(D); }); depths.sort((p, q) => q - p);
  // a symmetrical foyer where it fits; beside a corner or a core it grows to the free side only
  for (const D of depths) for (const [hl, hr] of [[2.5, 2.5], [2.1, 2.1], [1.7, 1.7], [1.25, 1.25], [tight, 2.5], [2.5, tight], [tight, tight]]) {
    if (best && D * (hl + hr + 14) + 600 <= best.score || !free(R(-hl, hr, 0, D))) continue;
    const left = spine ? (hz ? spine.h : spine.w) - D : 0; if (left > 0.02 && left < 1) continue;   // no stub of corridor behind the access line
    // up to 7 m to each side, or on to the wall / core when that is less than a room further
    const side = (s, k) => s > 0 ? R(hr, hr + k, 0, D) : R(-hl - k, -hl, 0, D), reach = s => {
      let w = 0; for (let k = 2.5; k <= 11.5 && free(side(s, k)); k += 0.25) w = k;
      const edge = lines.map(l => s > 0 ? l - hr : -l - hl).filter(k => k >= Math.max(w, 2.4) - 1e-6 && k < w + 0.3 && free(side(s, k))); if (edge.length) return Math.max(...edge);
      return Math.min(w, 7);
    };
    const a = reach(-1), b = reach(1), two = a && b, need = foh.length > 1 ? (two ? 4.5 : 2.2 * foh.length) : 2.4;
    const sides = S.hallTry !== 2 && foh.length && D >= need ? (two && foh.length > 1 ? [a, b] : a >= b ? [a, 0] : [0, b]) : [0, 0], score = D * (hl + hr + Math.min(sides[0], 7) + Math.min(sides[1], 7)) + (sides[0] + sides[1] ? 200 : 0) + (hl === hr && hl > tight && D >= 3.6 ? 400 : 0);
    if (!best || score > best.score) best = { D, hl, hr, sides, score };
  }
  if (!best) return null;
  const { D, hl, hr, sides: [a, b] } = best, parts = [{ id: 'foyer_atrium', rect: R(-hl, hr, 0, D) }], big = a >= b ? -1 : 1;
  const flank = (s, ids) => { const w = s < 0 ? a : b, sh = ids.map(i => i === 'Z-18' ? 0.6 : 1), t = sh.reduce((x, y) => x + y, 0); let v = 0; ids.forEach((id, i) => { const d = D * sh[i] / t; parts.push({ id, rect: s < 0 ? R(-hl - w, -hl, v, v + d) : R(hr, hr + w, v, v + d) }); v += d; }); };
  if (a && b) { const o = foh.includes('Z-17') ? 'Z-17' : foh[foh.length - 1]; flank(big, foh.filter(i => i !== o)); flank(-big, [o]); } else if (a || b) flank(big, foh);
  // the spine starts behind the access line
  res.rects.filter(mine).forEach(r => {
    const L = (hz ? r.h : r.w) - D; if (L <= 0.02) { ['rects', 'spine'].forEach(k => { res[k] = res[k].filter(q => q !== r); }); return; }
    if (hz) { if (n[1] < 0) r.y += D; r.h = L; } else { if (n[0] < 0) r.x += D; r.w = L; }
  });
  return { parts, foh: !!(a || b) };
}
/* A hall that costs the floor a hard error is tried shorter, then as a foyer alone with the front of house packed as before */
function floorHallRetry(S, plan) {
  let best = plan; const n = p => p.arch ? p.arch.diag.counts.errors : 1e3;
  for (const t of [1, 2]) { if (!n(best)) break; const p = buildPlan({ ...S, hallTry: t }); if (n(p) < n(best)) best = p; }
  return best;
}
const FL_FRONT = 'Front-of-House & Support';
function floorHallZones(hall, zones, byId) {
  hall.parts.forEach(({ id, rect }) => {
    const uid = 'z' + (zones.length + 1);
    if (id === 'foyer_atrium') { zones.push({ zid: 'CUSTOM', role: id, label: 'Grand Entrance Foyer', rect, enclosed: false, cat: FL_FRONT, furn: [], uid }); return; }
    const r = byId(id), z = r.z; zones.push({ zid: id, label: id === 'Z-16' ? 'Reception Lobby' : id === 'Z-17' ? 'Visitor Lounge' : z.short, rect, enclosed: false, seats: id === 'Z-17' ? Math.max(r.seats || 0, clamp(Math.round(rect.w * rect.h / 3), 3, 16)) : r.seats, cat: z.cat, uid, ...(id === 'Z-16' ? { role: 'reception_lobby' } : {}) });
  });
}
/* What leftover ground-floor area becomes, in this order and then round again from FL_AGAIN: [zone id, label, target m², enclosed] */
const FL_USES = [['Z-19', 'Mail & Loading', 45, true], ['Z-15', 'Amenity Lounge', 60, false], ['Z-12', 'Multipurpose Hall', 80, true], ['Z-10', 'Flex Commons', 60, false], ['Z-21', 'First Aid & Wellness', 24, true], ['Z-20', 'Lockers & Cycle Store', 30, false], ['Z-22', 'Amenity / Games Room', 50, true], ['GARDEN', 'Indoor Garden', 60, false]];
const FL_AGAIN = [['Z-10', 'Flex Commons', 70, false], ['Z-12', 'Multipurpose Hall', 80, true], ['Z-15', 'Amenity Lounge', 70, false], ['GARDEN', 'Indoor Garden', 60, false], ['Z-19', 'Building Stores & Utility', 45, true]];
/* Floor inside pts that none of the rects cover, as the largest rectangles first, down to 0.3 m wide and 0.5 m² (decompose stops at 2.4 m) */
function flGaps(pts, rects) {
  const slopes = slopedEdges(pts), all = pts.concat(slopeSteps(slopes)), xs = uniqSorted(all.map(p => p[0]).concat(rects.flatMap(r => [r.x, r.x + r.w]))), ys = uniqSorted(all.map(p => p[1]).concat(rects.flatMap(r => [r.y, r.y + r.h]))), nx = xs.length - 1, ny = ys.length - 1, out = [];
  const ok = Array.from({ length: nx }, (_, i) => Array.from({ length: ny }, (_, j) => { const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2; return pip([x, y], pts) && !rects.some(r => arHas(r, x, y)) && !slopes.some(s => edgeCuts(s, { x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j] })); }));
  for (let g = 0; g < 200; g++) {
    let b = null;
    for (let i0 = 0; i0 < nx; i0++) for (let j0 = 0; j0 < ny; j0++) for (let i1 = i0, jm = ny; i1 < nx && ok[i0][j0]; i1++) {
      let j = j0; while (j < jm && ok[i1][j]) j++; jm = j; if (jm === j0) break;
      const w = xs[i1 + 1] - xs[i0], h = ys[jm] - ys[j0]; if (Math.min(w, h) >= 0.3 && w * h >= 0.5 && (!b || w * h > b.a + 1e-9)) b = { a: w * h, i0, i1, j0, jm, r: { x: xs[i0], y: ys[j0], w, h } };
    }
    if (!b) break; for (let i = b.i0; i <= b.i1; i++) for (let j = b.j0; j < b.jm; j++) ok[i][j] = false; out.push(b.r);
  }
  return out;
}
/* Give every leftover (SPARE) piece of a ground floor a concrete use. A piece is only walled in when it fronts a corridor and nothing gets cut off. */
function floorFill(plan) {
  const { zones, corridors, cores } = plan, foyer = plan.arch && arFoyer(plan.arch.entrance);
  // slab that no packing band covered counts as leftover too
  flGaps(plan.pts, cores.concat(corridors, zones.map(z => z.rect), foyer ? [foyer] : [])).forEach(rect => zones.push({ zid: 'SPARE', label: 'Flex / Expansion', rect, enclosed: false, cat: null, furn: [] }));
  const spare = zones.filter(z => z.zid === 'SPARE').sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h);
  if (!spare.length) return;
  let id = zones.reduce((m, z) => Math.max(m, +(/^z(\d+)$/.exec(z.uid || '') || [0, 0])[1]), zones.length); const made = [];
  const uses = FL_USES.slice(); if (!cores.some(c => c.type === 'wash' || c.type === 'core')) uses.unshift(['WC', 'Restrooms', 24, true]); let turn = 0;
  const next = (m, L) => { const fits = u => (m >= 2.4 || !u[3]) && Math.max(m, L) >= 3 && u[2] <= m * L * 1.6; const i = uses.findIndex(fits); if (i >= 0) return uses.splice(i, 1)[0]; for (let k = 0; k < FL_AGAIN.length; k++) { const u = FL_AGAIN[turn++ % FL_AGAIN.length]; if (fits(u)) return u; } return m * L >= 14 ? FL_AGAIN[2] : ['GARDEN', 'Planting', 10, false]; };
  spare.forEach(s => {
    zones.splice(zones.indexOf(s), 1);
    const r = s.rect, hz = r.w >= r.h, m = Math.min(r.w, r.h), L = Math.max(r.w, r.h); let c = 0;
    while (L - c > 0.01) {
      const rem = L - c, u = m < 2 || m * rem < 8 ? ['GARDEN', 'Planting', 10, false] : next(m, rem); let len = m < 2 ? rem : Math.max(3.6, u[2] / m); if (rem - len < 3.6) len = rem;
      const z = { zid: /^Z-/.test(u[0]) ? u[0] : 'CUSTOM', label: u[1], rect: hz ? { x: r.x + c, y: r.y, w: len, h: r.h } : { x: r.x, y: r.y + c, w: r.w, h: len }, enclosed: false, cat: u[0] === 'GARDEN' ? 'Wellbeing & Recreation' : FL_FRONT, furn: [], uid: 'z' + (++id), fill: true };
      if (u[0] === 'GARDEN') z.role = 'landscape'; else if (u[0] === 'WC') z.role = 'restroom'; else { z.cat = ZONES.find(q => q.id === u[0]).cat; z.seats = clamp(Math.floor(m * len / 2.2), 4, 48); }
      zones.push(z); made.push([z, u[3]]); c += len;
    }
  });
  if (plan.arch) made.forEach(([z, wall]) => {
    if (!wall || !corridors.some(k => arShared(k, z.rect, 0.03) >= 1.2) || cores.some(c => ['stair', 'fire', 'wash', 'lobby', 'lift', 'core'].includes(c.type) && arShared(c, z.rect, 0.05) >= 0.3)) return;
    const near = zones.filter(q => q !== z && q.enclosed && arShared(q.rect, z.rect, 0.05) >= 0.3), ok = () => { const x = arCtx(plan); return near.map(q => archApproach(x, q).ok); }, was = ok(), n = archCirculationGraph(plan).components;
    z.enclosed = true; if (archCirculationGraph(plan).components > n || ok().some((v, i) => was[i] && !v)) z.enclosed = false;
  });
  const tot = {}, k = {}; made.forEach(([z]) => { tot[z.label] = (tot[z.label] || 0) + 1; }); made.forEach(([z]) => { const l = z.label; if (tot[l] > 1) z.label = `${l} ${k[l] = (k[l] || 0) + 1}`; });
  made.forEach(([z]) => { if (z.zid !== 'CUSTOM') furnish(z, plan.P, plan.cols, plan.corridors); });
}
/* Put items into a zone where they clear walls, columns, cores, doors and each other. items = [type, x, y, w, h] in plan metres (h null = circle, w = radius) */
function flPutter(plan, keep) {
  const solid = (plan.cols || []).map(colRect).concat(plan.cores || []);
  return (z, items) => {
    const L = arGrow(z.rect, z.enclosed ? -0.06 : -0.02), f = items.map(([t, x, y, w, h]) => h == null ? { sh: 'c', t, cx: x, cy: y, r: w } : { sh: 'r', t, x, y, w, h });
    if (f.some(i => { const b = arBox(i); return !arWithin(L, b, 0.005) || !flRectPts(b).every(q => pip(q, plan.pts) || onEdge(q, plan.pts, 0.02)) || solid.some(c => arPenRect(i, c) > 0) || keep.some(k => arPenRect(i, k) > 0) || z.furn.some(g => arPen(i, g) > 0); })) return false;
    z.furn.push(...f); return true;
  };
}
/* Furniture and equipment of the areas that are not in the requirements matrix: foyer, reception feature desk, landscape, restrooms, roof */
function floorDress(plan, keep, only) {
  const put = flPutter(plan, keep), E = plan.arch && plan.arch.entrance;
  // local coordinates along the long (u) and short (v) side
  const local = z => { const r = z.rect, hz = r.w >= r.h; return { L: hz ? r.w : r.h, D: hz ? r.h : r.w, R: (t, u, v, a, b) => hz ? [t, r.x + u, r.y + v, a, b] : [t, r.x + v, r.y + u, b, a], C: (t, u, v, q) => hz ? [t, r.x + u, r.y + v, q] : [t, r.x + v, r.y + u, q] }; };
  const green = (z, su, sv, bench) => {
    const { L, D, R } = local(z); if (D < 1.6) { if (D >= 0.6) put(z, [R('planter', 0.1, 0.1, Math.min(1.2, L * 0.4), Math.min(0.4, D - 0.2))]); return; }
    let k = 0; for (let v = 0.3; v + 0.7 <= D - 0.2; v += sv) for (let u = 0.6; u + 1.6 <= L - 0.3; u += su, k++) put(z, [bench && k % 3 === 2 ? R('gbench', u, v + 0.1, 1.5, 0.45) : R('planter', u, v, 1.6, 0.7)]);
  };
  const dining = (z, max) => { const { L, D, R, C } = local(z), step = clamp(Math.sqrt(L * D / max), 3, 7); let n = 0; for (let v = 1; v + 2.1 <= D - 0.4; v += step) for (let u = 1; u + 1.8 <= L - 0.4 && n < max; u += step) if (put(z, [R('dtable', u + 0.3, v + 0.75, 1.2, 0.75), ...[[0.6, 0.4], [1.2, 0.4], [0.6, 1.85], [1.2, 1.85]].map(([a, b]) => C('cafechair', u + a, v + b, 0.23))])) n++; z.placedN = n * 4; };
  const lounge = z => { const { L, D, R } = local(z); let n = 0; for (let u = 1; u + 2 <= L - 0.4 && n < 6; u += 3.4) if (D >= 3 && put(z, [R('sofa', u, 0.4, 2, 0.85), R('ctab', u + 0.5, 1.5, 1, 0.6)])) n++; z.placedN = n * 3; };
  plan.zones.forEach(z => {
    if (only && !only.includes(z) || !z.role || z.role === 'pergola' || z.role === 'maintenance') return;
    const r = z.rect;
    if (z.role === 'foyer_atrium' || z.role === 'reception_lobby') {
      if (!E) return; const hz = E.n[1] !== 0, inn = hz ? -E.n[1] : -E.n[0], u0 = hz ? r.x : r.y, W = hz ? r.w : r.h, D = hz ? r.h : r.w, mid = u0 + W / 2;
      const I = (t, u, v, a, b) => { const p = inn > 0 ? (hz ? r.y : r.x) + v : (hz ? r.y + r.h : r.x + r.w) - v - b; return hz ? [t, u, p, a, b] : [t, p, u, b, a]; };   // u along the facade, v from the entrance side of the zone
      if (z.role === 'foyer_atrium') {                       // planters behind the door, the access line at the far end
        z.furn = []; [-1, 1].forEach(s => { if (D >= 5 && W >= 3.4) put(z, [I('planter', s < 0 ? u0 + 0.1 : u0 + W - 0.55, 2.2, 0.45, 1.2)]); });
        if (D >= 3.6) [-1, 1].forEach(s => [0.6, 1.75].forEach(o => { if (o + 0.25 <= W / 2 - 0.02) put(z, [I('turnstile', s < 0 ? mid - o - 0.25 : mid + o, D - 1.6, 0.25, 1.2)]); }));
        return;
      }
      // feature desk facing the foyer, chair behind it, backdrop wall behind that
      const f = plan.zones.find(q => q.role === 'foyer_atrium'), out = f && (hz ? f.rect.x : f.rect.y) > u0 ? 1 : -1, old = z.furn || [], U = (d, w) => out > 0 ? u0 + d : u0 + W - d - w, len = Math.min(3.2, D - 1); let done = false; z.furn = [];
      const ch = v => { const [, x, y, a, b] = I('rchair', U(0.52, 0.56), v + len / 2 - 0.28, 0.56, 0.56); return ['rchair', x + a / 2, y + b / 2, 0.28]; };
      for (let k = 0; k <= 12 && !done && len >= 1.2; k++) { const v = (D - len) / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25; done = put(z, [I('backdrop', U(0.1, 0.15), v - 0.2, 0.15, len + 0.4), ch(v), I('rdesk', U(1.35, 0.8), v, 0.8, len)]); }
      if (!done) z.furn = old; else z.placedN = 1; return;
    }
    if (z.role === 'landscape') { z.furn = []; green(z, 3.4, 2.6, true); }
    else if (z.role === 'restroom') { z.furn = []; const { L, D, R } = local(z); for (let u = 0.3; u + 0.9 <= L - 0.2; u += 1) { put(z, [R('wc', u, 0.1, 0.4, 0.65)]); if (D >= 2.6) put(z, [R('basin', u, D - 0.6, 0.5, 0.45)]); } }
    else if (z.role === 'mep') { z.furn = []; const { L, D, R } = local(z); for (let v = 0.5; v + 0.8 <= D - 0.4; v += 1.7) for (let u = 0.5; u + 1.1 <= L - 0.4; u += 1.7) put(z, [R('hvac', u, v, 1.1, 0.8)]); }
    else if (z.role === 'deck') { z.furn = []; if (z.use === 'dining') dining(z, 12); else if (z.use === 'lounge') lounge(z); else green(z, z.use === 'open' ? 6 : 3.4, z.use === 'open' ? 6 : 2.6, true); }
  });
  if (!plan.arch) floorBackfill(plan, keep);
}
/* Leftover area further from an exit than the code preset allows cannot be a room: it becomes a planted court nobody is seated in.
   Returns true when something changed. */
function floorFarCourts(plan) {
  const A = plan.arch, far = new Set(A.diag.errors.filter(e => e.code === 'travel_distance').map(e => e.ref)); if (!far.size) return false;
  const l = plan.zones.filter(z => z.fill && z.role !== 'landscape' && far.has(z.uid)); if (!l.length) return false;
  let n = plan.zones.filter(z => /^Planted Court/.test(z.label)).length;
  l.forEach(z => { Object.assign(z, { zid: 'CUSTOM', role: 'landscape', label: `Planted Court ${++n}`, cat: 'Wellbeing & Recreation', enclosed: false, furn: [] }); ['seats', 'placedN', 'archRepaired', 'colClash'].forEach(k => delete z[k]); });
  const ids = new Set(l.map(z => z.uid)); A.doors = A.doors.filter(d => !ids.has(d.zu)); const keep = arKeepouts(A.doors); floorDress(plan, keep, l); floorBackfill(plan, keep);
  return true;
}
/* A room that lost all its furniture to columns or door swings gets the smallest piece that does its job; blank slab becomes planting */
const FL_LAST = { 'Z-14': [['pcounter', 1.8, 0.6], ['pcounter', 1.2, 0.6]], 'Z-13': [['dtable', 1.2, 0.75]], 'Z-11': [['sofa', 2, 0.85], ['arm', 0.8, 0.8]], 'Z-15': [['sofa', 2, 0.85], ['arm', 0.8, 0.8]], 'Z-10': [['htable', 1.6, 0.7], ['wb', 1.2, 0.3]], 'Z-08': [['mtable', 1.2, 0.8]], 'Z-09': [['mdesk', 1.2, 0.6]], 'Z-12': [['ntable', 1.5, 0.6]],
  'Z-16': [['rdesk', 1.8, 0.7], ['rdesk', 1.2, 0.6]], 'Z-17': [['wsofa', 2, 0.85], ['arm', 0.8, 0.8]], 'Z-18': [['podium', 0.8, 0.6]], 'Z-19': [['rack', 0.9, 0.45]], 'Z-20': [['locker', 0.4, 0.5]], 'Z-21': [['medcab', 0.6, 0.4]], 'Z-22': [['tvc', 1.8, 0.45]], mep: [['hvac', 0.9, 0.6]], restroom: [['wc', 0.4, 0.65]] };
function floorBackfill(plan, keep) {
  const put = flPutter(plan, keep);
  const spot = (z, l) => { const r = z.rect; for (const [t, a, b] of l) for (const [w, h] of [[a, b], [b, a]]) for (let y = r.y + 0.1; y + h <= r.y + r.h - 0.08; y += 0.2) for (let x = r.x + 0.1; x + w <= r.x + r.w - 0.08; x += 0.2) if (put(z, [[t, x, y, w, h]])) return true; return false; };
  // a planted area where nothing fits beside the stair doors is their landing, and says so
  plan.zones.filter(z => (z.role === 'deck' || z.role === 'landscape') && !(z.furn || []).length).forEach(z => { z.furn = []; if (Math.min(z.rect.w, z.rect.h) < 1.6 || !spot(z, [['planter', 1.2, 0.4], ['planter', 0.8, 0.4]])) z.label = z.role === 'deck' ? 'Stair landing (kept clear)' : 'Landscape strip'; });
  emptyRooms(plan).forEach(z => {
    if (z.zid === 'SPARE') { Object.assign(z, { zid: 'CUSTOM', role: 'landscape', label: 'Planting', furn: [] }); return; }
    z.furn = z.furn || []; if (spot(z, FL_LAST[z.role] || FL_LAST[z.zid] || [['lowfile', 0.8, 0.45]])) z.placedN = z.placedN || 1;
  });
}

/* ---------- terrace ---------- */
/* Cut a w × h piece out of a corner of one of the deck rectangles; score picks the best spot */
function flCarve(deck, cores, w, h, score) {
  let best = null;
  deck.forEach((r, i) => [[w, h], [h, w]].forEach(([w0, h0]) => {
    const fit = (want, has) => has - want >= 1.2 ? want : has <= want + 1.2 && has >= 2.4 ? Math.min(has, want + 1.2) : 0, W = fit(w0, r.w), H = fit(h0, r.h); if (!W || !H) return;
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([a, b]) => {
      const c = { x: r.x + a * (r.w - W), y: r.y + b * (r.h - H), w: W, h: H }; if (cores.some(k => arInter(k, arGrow(c, 1.4)))) return;
      const s = score(c); if (!best || s < best.s - 1e-9) best = { s, c, i };
    });
  }));
  if (!best) return null;
  const { c } = best, r = deck.splice(best.i, 1)[0], rest = [];
  if (r.w - c.w > 0.05) rest.push({ x: c.x > r.x + 0.01 ? r.x : c.x + c.w, y: r.y, w: r.w - c.w, h: r.h });
  if (r.h - c.h > 0.05) rest.push({ x: c.x, y: c.y > r.y + 0.01 ? r.y : c.y + c.h, w: c.w, h: r.h - c.h });
  deck.push(...rest);
  return c;
}
function buildTerrace(S) {
  const pts = floorPts(S), cores = flClone((S.floor.cores || []).filter(c => FL_VERTICAL.has(c.type) || !EXCL[c.type]));
  S = { ...S, floorKind: 'terrace', floor: { ...S.floor, cores, colOn: false } };   // columns stop at the roof slab, washrooms and plant below it
  const prog = program(S), P = { ...prog.P, deskW: S.profile.deskW, deskD: S.profile.deskD }, warnings = [], bb = bbox(pts), plan0 = floorTag({}, S), roof = plan0.roof;
  const edge = 0.3, out = (x, y) => !pip([x, y], pts);       // the deck stops short of the parapet
  const deck = decompose(pts, cores).map(r => {
    const t = [0.05, 0.35, 0.65, 0.95], l = t.some(k => out(r.x - 0.1, r.y + r.h * k)) ? edge : 0, u = t.some(k => out(r.x + r.w * k, r.y - 0.1)) ? edge : 0;
    const R = t.some(k => out(r.x + r.w + 0.1, r.y + r.h * k)) ? edge : 0, d = t.some(k => out(r.x + r.w * k, r.y + r.h + 0.1)) ? edge : 0;
    return { x: r.x + l, y: r.y + u, w: r.w - l - R, h: r.h - u - d };
  });
  const box = cores.length ? unionBox(cores) : { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2, w: 0, h: 0 }, duct = cores.find(c => c.type === 'shaft') || box, mid = r => [r.x + r.w / 2, r.y + r.h / 2];
  const zones = [], add = (o, rect, enclosed) => zones.push({ zid: 'CUSTOM', cat: null, furn: [], ...o, rect, enclosed, uid: 'z' + (zones.length + 1) });
  let plant = null;
  if (roof.mep) { plant = flCarve(deck, cores, 5, 3.6, c => arDist(mid(c), mid(duct))); if (plant) {
    // a 1.2 m maintenance path along the side that faces the stairs and lifts, the screened plant behind it
    const m = 1.2, p = plant, c = mid(box), open = q => pip(mid(q), pts) && !cores.some(k => arInter(k, q)), sides = [
      [{ ...p, h: m }, { ...p, y: p.y + m, h: p.h - m }, [0, -1]], [{ ...p, y: p.y + p.h - m, h: m }, { ...p, h: p.h - m }, [0, 1]], [{ ...p, w: m }, { ...p, x: p.x + m, w: p.w - m }, [-1, 0]], [{ ...p, x: p.x + p.w - m, w: m }, { ...p, w: p.w - m }, [1, 0]]]
      .filter(([s, q, n]) => Math.min(q.w, q.h) >= 2.2 && open({ x: s.x + n[0] * 0.8, y: s.y + n[1] * 0.8, w: s.w, h: s.h })).sort((a, b) => arDist(mid(a[0]), c) - arDist(mid(b[0]), c));
    if (sides.length) { plant = sides[0][1]; add({ label: 'MEP zone (screened)', role: 'mep' }, plant, true); add({ label: 'MEP maintenance path', role: 'maintenance' }, sides[0][0], false); }
    else add({ label: 'MEP zone (screened)', role: 'mep' }, plant, true);
  } else warnings.push('No room on the roof for an MEP zone.'); }
  if (roof.pergola) {
    const c = flCarve(deck, cores, 8, 5, c => arDist(mid(c), mid(box)) + (plant && arDist(mid(c), mid(plant)) < 9 ? 100 : 0));   // near the stairs, away from the plant
    if (c) { add({ zid: 'Z-15', label: 'Shaded pergola', role: 'pergola', cat: (ZONES.find(z => z.id === 'Z-15') || {}).cat }, c, false); furnish(zones[zones.length - 1], P, []); } else warnings.push('No room on the roof for a pergola.');
  }
  deck.sort((a, b) => b.w * b.h - a.w * a.h).forEach((r, i) => { const s = Math.min(r.w, r.h), use = !i ? 'open' : i === 1 && s >= 3.6 ? 'dining' : i === 3 && s >= 3.6 ? 'lounge' : 'garden'; add({ label: { open: 'Open roof deck', dining: 'Dining terrace', lounge: 'Terrace lounge', garden: s >= 3 && r.w * r.h >= 25 ? `Roof garden ${i + 1}` : `Planter bed ${i + 1}` }[use], role: 'deck', use }, r, false); });
  flGaps(flInset(pts, edge), cores.concat(zones.map(z => z.rect))).forEach(r => add({ label: 'Roof drainage / access strip', role: 'maintenance' }, r, false));   // too narrow for a deck area
  const plan = Object.assign({ pts, cores, cols: [], area: prog.area, zones, corridors: [], ent: [box.x + box.w / 2, box.y + box.h / 2], prog, desksPlaced: 0, desksReq: 0, warnings, P, bb, created: new Date(), rot: 0 }, plan0);
  const cfg = archCfg(S);
  if (cfg.enabled) {
    try { archPostProcess(plan, S); plan.variant = cfg.variant; const d = plan.arch.doors.find(x => x.coreType === 'lobby' && !x.missing) || plan.arch.doors.find(x => x.kind === 'exit' && !x.missing); if (d) plan.ent = arDoorMid(d); }
    catch (e) { delete plan.arch; warnings.push(`Architectural checks could not run on this terrace (${(e && e.message) || e}).`); }
  }
  if (!plan.arch) floorDress(plan, []); plan.emptyRoomCount = emptyRooms(plan).length;
  const turns = Math.round((((S.layoutRot || 0) % 360) + 360) % 360 / 90); for (let i = 0; i < turns; i++) rotatePlan(plan, 1);
  if (plan.arch) { if (turns) archRevalidate(plan); else { arSummarize(plan); plan.arch._sig = arSig(plan, cfg); } }
  return plan;
}

/* ---------- drawing: one list of shapes for the screen, SVG, DXF and PDF ---------- */
/* Main entrance as { at, n, width } (also for a plan without the architectural layer) */
function flDoorway(plan) {
  const E = plan.arch && plan.arch.entrance; if (E) return E;
  let best = null; arEdges(plan.pts).forEach(e => { const o = Math.abs((plan.ent[0] - e.a[0]) * e.nx + (plan.ent[1] - e.a[1]) * e.ny), s = (plan.ent[0] - e.a[0]) * e.ux + (plan.ent[1] - e.a[1]) * e.uy; if (e.ortho && s > -0.1 && s < e.L + 0.1 && (!best || o < best.o)) best = { o, e }; });
  return { at: plan.ent, n: best ? [Math.round(best.e.nx), Math.round(best.e.ny)] : [0, 1], width: 1.8 };
}
/* Site around a ground floor: the boundary at the setback line, broken by a gate straight in front of the main entrance */
function floorSite(plan) {
  if (plan.floorKind !== 'ground' || !plan.site || !(plan.site.setback > 0)) return null;
  const s = plan.site.setback, E = flDoorway(plan), b = bbox(plan.pts), o = { x: b.x - s, y: b.y - s, w: b.w + 2 * s, h: b.h + 2 * s }, hz = E.n[1] !== 0;
  const line = hz ? (E.n[1] > 0 ? o.y + o.h : o.y) : (E.n[0] > 0 ? o.x + o.w : o.x), lo = hz ? o.x : o.y, hi = lo + (hz ? o.w : o.h), u = hz ? E.at[0] : E.at[1], g = Math.min(plan.site.gate, hi - lo - 0.4), g0 = clamp(u - g / 2, lo + 0.2, hi - 0.2 - g);
  const p = v => hz ? [v, line] : [line, v], c = [[o.x, o.y], [o.x + o.w, o.y], [o.x + o.w, o.y + o.h], [o.x, o.y + o.h]];
  const far = c.filter(q => Math.abs((hz ? q[1] : q[0]) - line) > 0.01).sort((q, r) => hz ? q[0] - r[0] : q[1] - r[1]);
  const pw = Math.max(E.width, 1.5), a = hz ? E.at[1] : E.at[0], r = (w, from, to) => hz ? { x: u - w / 2, y: Math.min(from, to), w, h: Math.abs(to - from) } : { x: Math.min(from, to), y: u - w / 2, w: Math.abs(to - from), h: w };
  return { setback: s, box: o, boundary: [p(g0), p(lo), far[0], far[1], p(hi), p(g0 + g)], gate: { a: p(g0), b: p(g0 + g), width: g }, path: r(pw, a, line), threshold: r(E.width + 0.6, a, a + (hz ? E.n[1] : E.n[0]) * Math.min(1.2, Math.abs(line - a))), clear: Math.abs(line - a) };
}
/* Offset an outline inwards */
function flInset(pts, t) {
  const E = arEdges(pts), n = E.length;
  return E.map((e, i) => { const p = E[(i + n - 1) % n], d = p.ux * e.uy - p.uy * e.ux; if (Math.abs(d) < 1e-6) return [e.a[0] - e.nx * t, e.a[1] - e.ny * t]; const A = [p.a[0] - p.nx * t, p.a[1] - p.ny * t], B = [e.a[0] - e.nx * t, e.a[1] - e.ny * t], k = ((B[0] - A[0]) * e.uy - (B[1] - A[1]) * e.ux) / d; return [A[0] + p.ux * k, A[1] + p.uy * k]; });
}
const flBulkheads = plan => arClusters(plan.cores || [], 0.05).filter(g => g.some(c => c.type === 'stair' || c.type === 'lift' || c.type === 'core')).map(g => { const b = unionBox(g); return { ...b, parts: g.reduce((n, c) => n + c.w * c.h, 0) > b.w * b.h - 0.05 ? [b] : g }; });   // parts: what is really built, open deck in a recess stays open
const flRectPts = r => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
/* [{ layer, pts, closed, w, color, fill, dash }] and [{ layer, text, at, size, color }] in plan metres */
function floorShapes(plan) {
  const out = []; if (!plan || !plan.floorKind) return out;
  const sz = clamp(Math.max(plan.bb.w, plan.bb.h) / 90, 0.25, 0.6);
  const s = floorSite(plan);
  if (s) {
    // canopy over the entrance, sidelights either side of the door, planters along the approach
    { const E = flDoorway(plan), h = E.n[1] !== 0, on = h ? E.n[1] : E.n[0], f = h ? E.at[1] : E.at[0], u = h ? E.at[0] : E.at[1], W = E.width / 2, d = Math.min(2.4, s.clear * 0.7);
      const P = (a, v) => h ? [u + a, f + on * v] : [f + on * v, u + a], box = (a, b, v, w) => [P(a, v), P(b, v), P(b, w), P(a, w)], wall = a => pip(P(a, -0.1), plan.pts) && !pip(P(a, 0.1), plan.pts);
      const canopy = { layer: 'SITE', pts: box(-W - 1.2, W + 1.2, 0, d), closed: true, w: 0.06, color: '#1B2430', dash: true };
      [-1, 1].forEach(q => { const p = Math.max(E.width, 1.5) / 2 + 0.3; out.push({ layer: 'SITE', pts: box(q * p, q * (p + 0.6), 0.4, Math.max(0.8, d)), closed: true, w: 0.03, color: '#3F5F28', fill: '#DCE8CF' }); if (wall(q * (W + 0.1)) && wall(q * (W + 0.9))) out.push({ layer: 'SITE', pts: box(q * (W + 0.1), q * (W + 0.9), -0.05, 0.05), closed: true, w: 0.03, color: '#1F5FBF', fill: '#CFE3FA' }); });
      out.push(canopy, { layer: 'SITE', text: 'CANOPY', at: P(-W - 1.2 - sz * 2.4, d / 2), size: sz * 0.7, color: '#1B2430' }); }
    const c = '#7A5C2E', m = [(s.gate.a[0] + s.gate.b[0]) / 2, (s.gate.a[1] + s.gate.b[1]) / 2], hz = Math.abs(s.gate.a[1] - s.gate.b[1]) < 1e-6, o = hz ? [0, Math.sign(m[1] - plan.bb.y - plan.bb.h / 2)] : [Math.sign(m[0] - plan.bb.x - plan.bb.w / 2), 0];
    out.push({ layer: 'SITE', pts: flRectPts(s.path), closed: true, w: 0.03, color: '#B9A98C', fill: '#F6F1E7' }, { layer: 'SITE', pts: flRectPts(s.threshold), closed: true, w: 0.04, color: '#1F5FBF', fill: '#E8F0FB' });
    out.push({ layer: 'SITE', pts: s.boundary, closed: false, w: 0.12, color: c }, { layer: 'SITE', pts: [s.gate.a, s.gate.b], closed: false, w: 0.08, color: '#1F5FBF', dash: true });
    out.push({ layer: 'SITE', text: `GATE ${arR2(s.gate.width)} m`, at: [m[0] + o[0] * sz * 1.6, m[1] + o[1] * sz * 1.6], size: sz, color: '#1F5FBF', rot: !hz }, { layer: 'SITE', text: `SETBACK ${arR2(s.setback)} m`, at: [s.box.x + s.box.w / 2, s.box.y + (o[1] < 0 ? s.box.h : 0) + (o[1] < 0 ? -sz : sz)], size: sz, color: c });
  }
  if (plan.floorKind === 'terrace' && plan.roof) {
    const R = plan.roof, t = R.rail === 'parapet' ? 0.2 : 0.06, b = plan.bb;
    out.push({ layer: 'PARAPET', pts: plan.pts, closed: true, w: 0.05, color: '#3F5F28' }, { layer: 'PARAPET', pts: flInset(plan.pts, t), closed: true, w: 0.05, color: '#3F5F28', dash: R.rail === 'railing' });
    out.push({ layer: 'DRAINAGE', pts: flInset(plan.pts, 0.3), closed: true, w: 0.03, color: '#2C7A86', dash: true });   // gutter line: the deck stops here
    out.push({ layer: 'PARAPET', text: `${R.rail.toUpperCase()} ${R.railH} m HIGH`, at: [b.x + b.w / 2, b.y - sz * 0.9], size: sz, color: '#3F5F28' });
    flBulkheads(plan).forEach(r => out.push(...r.parts.map(c => ({ layer: 'BULKHEAD', pts: flRectPts(c), closed: true, w: 0.14, color: '#1B2430' })), { layer: 'BULKHEAD', text: 'BULKHEAD', at: [r.x + r.w / 2, r.y - b.y > sz * 2 ? r.y - sz : r.y + r.h + sz], size: sz * 0.8, color: '#1B2430' }));
    plan.zones.filter(z => z.role === 'pergola').forEach(z => { const r = z.rect, hz = r.w >= r.h; for (let u = 0.4; u < (hz ? r.w : r.h) - 0.1; u += 0.8) out.push({ layer: 'PERGOLA', pts: hz ? [[r.x + u, r.y], [r.x + u, r.y + r.h]] : [[r.x, r.y + u], [r.x + r.w, r.y + u]], closed: false, w: 0.05, color: '#A9855A' }); });
  }
  return out;
}
/* Extent of the drawing including the site */
const floorBox = plan => { const s = floorSite(plan); return s ? { x: s.box.x - 0.8, y: s.box.y - 0.8, w: s.box.w + 1.6, h: s.box.h + 1.6 } : plan.bb; };
const floorSVG = (plan, layer) => floorShapes(plan).filter(s => !layer || s.layer === layer).map(s => s.text != null
  ? `<text x="${arR3(s.at[0])}" y="${arR3(s.at[1])}" font-size="${arR3(s.size)}" text-anchor="middle" dominant-baseline="middle" font-weight="700" fill="${s.color}"${s.rot ? ` transform="rotate(-90 ${arR3(s.at[0])} ${arR3(s.at[1])})"` : ''} style="pointer-events:none">${s.text}</text>`
  : `<${s.closed ? 'polygon' : 'polyline'} points="${s.pts.map(p => p.map(arR3).join(',')).join(' ')}" fill="${s.fill || 'none'}" stroke="${s.color}" stroke-width="${s.w}"${s.dash ? ' stroke-dasharray="0.4 0.2"' : ''} style="pointer-events:none"/>`).join('');

/* ---------- every floor's plan, and the checks between them ---------- */
/* [{ id, name, kind, level, plan }] from the lowest floor up. `live` = the layout on screen, used for the open floor. */
function floorPlans(S, live) {
  live = live || buildPlan(S);
  const q = { ...S, floors: floorList(S).slice() }, open = activeFloor(q).id; q.floorId = open; flStash(q, live);
  const g = Math.max(0, q.floors.findIndex(f => f.kind === 'ground')), cores = flStable(floorCores(q));
  return q.floors.map((f, i) => {
    const saved = f.id === open ? null : flSaved(q, f);
    const plan = f.id === open ? live : saved ? flTurn(flClone(saved), S.layoutRot)
      : flMemo(['plan', f.id, f.kind, !!f.anchor, flKey(floorState(q, f.id)), cores, S.layoutRot || 0].join('|'), () => buildPlan(floorState(q, f.id)));
    return { id: f.id, name: f.name, kind: f.kind, level: i - g, anchor: f.id === floorAnchor(q).id, plan };
  });
}
/* Walkable cells next to each stair and lift: through its door, a lift through its lobby */
function flAccess(plan) {
  const doors = (plan.arch && plan.arch.doors || []).filter(d => !d.missing), G = arGrid(plan, doors), cores = plan.cores || [];
  const free = (x, y) => { const k = G.cellOf(x, y); return k >= 0 && !G.blk[k] ? k : -1; };
  const byDoor = i => doors.filter(d => d.core === i).flatMap(d => { const out = []; for (let u = d.a + 0.06; u < d.a + d.w; u += 0.12) for (const s of [1, -1]) { const k = d.axis === 'h' ? free(u, d.c + s * G.res * 0.6) : free(d.c + s * G.res * 0.6, u); if (k >= 0) out.push(k); } return out; });
  const ring = c => { const out = [], o = 0.2; for (let u = 0.1; u < c.w; u += 0.2) out.push(free(c.x + u, c.y - o), free(c.x + u, c.y + c.h + o)); for (let v = 0.1; v < c.h; v += 0.2) out.push(free(c.x - o, c.y + v), free(c.x + c.w + o, c.y + v)); return out.filter(k => k >= 0); };
  const cells = cores.map((c, i) => {
    if (!plan.arch) return ring(c);
    if (c.type !== 'lift') return AR_CORE_DOOR[c.type] ? byDoor(i) : ring(c);
    const lob = cores.map((l, j) => l.type === 'lobby' && rectsOverlap(l, c, 0.05) ? j : -1).filter(j => j >= 0); return lob.length ? lob.flatMap(byDoor) : ring(c);
  });
  const entry = G.side.entry.length ? G.side.entry : plan.arch ? [] : (() => { const E = flDoorway(plan), out = []; for (let d = 0.3; d < 2 && !out.length; d += 0.2) { const k = free(E.at[0] - E.n[0] * d, E.at[1] - E.n[1] * d); if (k >= 0) out.push(k); } return out; })();
  return { G, cells, entry };
}
/* What a floor of this kind must have */
function floorChecks(f, E, W) {
  const p = f.plan, has = id => p.zones.some(z => z.zid === id), e = (code, msg) => E.push({ code, floor: f.id, msg: `${f.name}: ${msg}` }), w = (code, msg) => W.push({ code, floor: f.id, msg: `${f.name}: ${msg}` });
  if (p.arch && p.arch.diag && (f.kind !== 'terrace' || flBulkheads(p).length)) p.arch.diag.errors.slice(0, 3).forEach(x => e(x.code, x.msg));
  if (f.kind === 'ground') {
    const s = floorSite(p); if (!s) w('no_setback', 'no setback, so there is no entrance gate or forecourt.'); else if (s.clear < 1.5) w('forecourt_shallow', `only ${arR2(s.clear)} m between the entrance and the gate.`);
    [['Z-16', 'reception'], ['Z-17', 'waiting area'], ['Z-18', 'security point']].forEach(([id, n]) => { if (!has(id)) w('ground_missing', `no ${n}.`); });
  } else if (f.kind === 'terrace') {
    const min = CODE_PRESETS[(p.arch && p.arch.cfg.code) || 'lenient'].railMin; if (p.roof && min && p.roof.railH < min - 1e-6) e('parapet_low', `the ${p.roof.rail} is ${p.roof.railH} m high; the minimum is ${min} m.`);
    if (!flBulkheads(p).length) e('no_bulkhead', 'no stair or lift comes up to the roof.');
    if (!p.zones.some(z => z.role === 'deck')) w('no_deck', 'no open deck left.');
  } else if (f.level > 0 && p.arch && p.arch.doors.some(d => d.kind === 'entry')) w('entrance_above_ground', 'the entrance on the outside wall is above ground level. It needs an outside stair or a bridge; the stairs and lifts are what connect this floor.');
}
/* Stairs and lifts: in the same place on every floor, inside every outline, and every area reachable on foot from the ground entrance */
function floorStackReport(floors) {
  const errors = [], warnings = [], E = (code, floor, msg) => errors.push({ code, floor: floor.id, msg: `${floor.name}: ${msg}` }), W = (code, floor, msg) => warnings.push({ code, floor: floor.id, msg: `${floor.name}: ${msg}` });
  const anchor = floors.find(f => f.anchor) || floors[0], n = c => (EXCL[c.type] || EXCL.core).n.toLowerCase().split(' / ')[0], isShaft = c => ['stair', 'lift', 'core'].includes(c.type), near = (a, b) => ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 0.05);
  const shafts = flUnturned(anchor.plan).filter(isShaft).map(c => ({ type: c.type, x: arR3(c.x), y: arR3(c.y), w: arR3(c.w), h: arR3(c.h), floors: [] }));
  const at = floors.map(f => {
    const cs = flUnturned(f.plan), taken = new Set();
    const hit = shafts.map((s, k) => {
      const i = cs.findIndex((c, j) => !taken.has(j) && c.type === s.type && near(c, s));
      if (i >= 0) { taken.add(i); s.floors.push(f.id); return i; }
      if (floors.length > 1) E('stack_misaligned', f, `${n(s)} ${k + 1} is not where it is on ${anchor.name}. Regenerate this floor to line it up.`); return -1;
    });
    cs.forEach((c, i) => { if (isShaft(c) && !taken.has(i) && floors.length > 1) W('stack_extra', f, `a ${n(c)} here does not continue to ${anchor.name}.`); });
    f.plan.cores.forEach(c => { if (isShaft(c) && !flRectPts(c).every(q => pip(q, f.plan.pts) || onEdge(q, f.plan.pts, 0.03))) E('stack_outside', f, `a ${n(c)} stands outside the floor outline.`); });
    return hit;
  });
  if (floors.length > 1 && !shafts.some(s => s.type !== 'lift')) E('no_stair', anchor, 'there is no stair to the other floors. Add one under Exclusions in Step 1.');
  // on foot: from the ground entrance to the stairs and lifts, along them to the next floor, and on from their doors there
  const g = Math.max(0, floors.findIndex(f => f.kind === 'ground')), info = floors.map(f => ({ id: f.id, name: f.name, kind: f.kind, level: f.level, stairs: 0, lifts: 0, reached: false }));
  const visit = (i, from) => {
    const f = floors[i], A = flAccess(f.plan), cellsOf = k => at[i][k] >= 0 ? A.cells[at[i][k]] : [];
    const inn = from ? from.filter(k => cellsOf(k).length) : null, seeds = inn ? inn.flatMap(cellsOf) : f.kind === 'terrace' ? shafts.flatMap((_, k) => cellsOf(k)) : A.entry;
    if (!seeds.length) { if (from || floors.length > 1) E('floor_unreachable', f, from ? 'no stair or lift arrives here with a clear way out onto the floor.' : 'the entrance does not lead onto the floor.'); return []; }
    const seen = arBFS(A.G, seeds), got = shafts.map((_, k) => k).filter(k => cellsOf(k).some(c => seen[c])); info[i].reached = true;
    info[i].stairs = got.filter(k => shafts[k].type !== 'lift').length; info[i].lifts = got.filter(k => shafts[k].type === 'lift').length;
    const cut = f.plan.zones.filter(z => { if (z.zid === 'SPARE') return false; let any = 0, ok = 0; arZoneCells(A.G, z, k => { if (!A.G.blk[k]) { any++; if (seen[k]) ok++; } }); return any && !ok; });
    if (cut.length) E('area_cut_off', f, `${cut.slice(0, 3).map(z => z.label).join(', ')}${cut.length > 3 ? ` and ${cut.length - 3} more` : ''} cannot be reached from the ${from ? 'stairs and lifts' : 'entrance'}.`);
    if (floors.length > 1) {
      if (!info[i].stairs && shafts.some(s => s.type !== 'lift')) E('stair_unreachable', f, 'no stair can be reached.');
      if (!info[i].lifts && shafts.some(s => s.type === 'lift')) W('lift_unreachable', f, 'the lifts have no way onto the floor; their lobby is boxed in by other parts of the core.');
    }
    return got;
  };
  const start = visit(g, null); let cur = start; for (let i = g + 1; i < floors.length; i++) cur = visit(i, cur); cur = start; for (let i = g - 1; i >= 0; i--) cur = visit(i, cur);
  floors.forEach((f, i) => { floorChecks(f, errors, warnings); if (f.kind === 'terrace' && i < floors.length - 1 && floors[i + 1].kind !== 'terrace') W('terrace_not_top', f, 'an open terrace with a floor above it.'); if (f.kind === 'ground' && i) W('ground_not_lowest', f, `${i} floor${i > 1 ? 's' : ''} below ground level.`); });
  return { ok: !errors.length, errors, warnings, shafts, floors: info };
}

/* ---------- changing the list (floor bar and assistant) ---------- */
const FLOOR_OPS = new Set(['add_floor', 'remove_floor', 'duplicate_floor', 'move_floor', 'rename_floor', 'select_floor']);
/* Apply one change to S. Returns { ok, errors } or { ok, result, switched, plan }: `plan` replaces the layout on screen when switched. */
function floorApply(S, op, plan) {
  op = op || {}; const list = floorList(S), bad = m => ({ ok: false, op: op.op, errors: [m] }), id = op.id == null ? activeFloor(S).id : String(op.id), i = list.findIndex(f => f.id === id), ids = new Set(list.map(f => f.id));
  const nm = v => typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null, make = () => { if (!S.floors) { S.floors = list.map(f => ({ ...f })); S.floorId = list[0].id; } };
  const out = (f, x) => ({ ok: true, op: op.op, result: { id: f.id, name: f.name, kind: f.kind, floors: floorList(S).map(q => q.id) }, switched: false, ...x });
  const open = f => { const p = floorSwitch(S, f.id, plan); return out(f, { switched: true, plan: p }); };
  if (!FLOOR_OPS.has(op.op)) return bad(`Unknown floor op "${op.op}". Use ${[...FLOOR_OPS].join(', ')}.`);
  if (op.op !== 'add_floor' && i < 0) return bad(`No floor ${op.id}. Floors: ${[...ids].join(', ')}.`);
  if (op.op === 'select_floor') return activeFloor(S).id === id ? out(list[i]) : open(list[i]);
  if (op.op === 'rename_floor') { if (!nm(op.name)) return bad('Give the floor a name.'); make(); S.floors[i] = { ...S.floors[i], name: nm(op.name) }; return out(S.floors[i]); }
  if (op.op === 'add_floor') {
    const kind = op.kind || 'office'; if (!FLOOR_KINDS[kind]) return bad(`kind must be ${Object.keys(FLOOR_KINDS).join(', ')}.`);
    if (kind === 'ground' && list.some(f => f.kind === 'ground')) return bad('There is already a ground floor.');
    let at = kind === 'ground' ? 0 : kind === 'terrace' ? list.length : list.reduce((n, f, k) => f.kind === 'terrace' ? n : k + 1, 0);
    if (op.after != null) { at = list.findIndex(f => f.id === op.after) + 1; if (!at) return bad(`No floor ${op.after}.`); }
    make(); const nid = flNewId(ids, kind), f = { id: nid, name: nm(op.name) || flName(nid, kind), kind };
    S.floors = S.floors.slice(0, at).concat(f, S.floors.slice(at)); return open(f);
  }
  if (op.op === 'duplicate_floor') {
    make(); const q = { ...S, floors: S.floors.slice() }, src = flIsOpen(S, S.floors[i]) ? flStash(q, plan) : S.floors[i], kind = src.kind === 'ground' ? 'office' : src.kind, nid = flNewId(ids, kind), f = { ...flClone(src), id: nid, name: nm(op.name) || flName(nid, kind), kind };
    delete f.anchor; if (src.kind === 'ground' && f.plan) { delete f.plan.floorKind; delete f.plan.site; }
    if (!f.people && src.people) f.people = src.people;
    S.floors = S.floors.slice(0, i + 1).concat(f, S.floors.slice(i + 1)); return open(f);
  }
  if (op.op === 'move_floor') {
    const to = op.to != null && op.to !== '' ? Math.round(+op.to) : i + (op.direction === 'up' ? 1 : op.direction === 'down' ? -1 : NaN);
    if (!isFinite(to)) return bad('Give direction "up" or "down", or to = the new position counted from 0 at the bottom.');
    if (to < 0 || to >= list.length) return bad(`${list[i].name} is already the ${to < 0 ? 'lowest' : 'highest'} floor.`);
    make(); const l = S.floors.slice(), [f] = l.splice(i, 1); l.splice(to, 0, f); S.floors = l; return out(f);
  }
  // remove
  if (list.length <= 1) return bad('A building needs at least one floor.');
  const f = list[i], next = list[i - 1] || list[i + 1], was = flIsOpen(S, f); let p = plan;
  if (was) p = floorSwitch(S, next.id, plan);
  if (f.id === floorAnchor(S).id) {                          // the floors that followed it keep the values they had; another floor takes over the stairs and lifts
    S.floors = S.floors.map(x => flIsOpen(S, x) ? x : { ...x, people: flPeopleOf(S, x), ent: flClone(flEntOf(S, x)) });
    S.floors = S.floors.filter(x => x.id !== f.id).map(x => { const y = { ...x }; delete y.anchor; return y; }); floorAnchor(S).anchor = true;
  } else S.floors = S.floors.filter(x => x.id !== f.id);
  return out(f, was ? { switched: true, plan: p } : {});
}
