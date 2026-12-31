/* ============================================================
   Workspace Planner — AI layout assistant
   Uses the claude.ai artifact "sample" capability with page tools that call
   the planner's own edit functions (everything stays undoable).
   ============================================================ */
const AI = { sample: null, tools: true, turns: [], busy: false, ctl: null, ready: false };
const r2 = v => Math.round(v * 100) / 100;

/* ---------- state the assistant sees ---------- */
function aiEnsurePlan() {
  if (!REFIT.ok) throw new Error(REFIT.message);
  layoutDue();                                               // may build to answer, but never counts as the user's Generate
  if (!PLAN || PLAN.sig !== planSig()) { PLAN = buildPlan(S); PLAN.sig = planSig(); }
  return PLAN;
}
function aiEditPlan() {                                      // layout edits need a layout the user can see
  if (layoutDue()) throw new Error(S.generated ? 'The inputs changed, so the layout has to be generated again first. Use generate_layouts if the user wants that.' : 'No layout has been generated yet. Use generate_layouts if the user wants one.');
  return aiEnsurePlan();
}
function aiState() {
  const plan = aiEnsurePlan(), o = plan.bb, fo = bbox(floorPts(S)), st = areaStats(S);
  return {
    current_step: ['', 'Floor plate', 'Workspace profile', 'Areas', 'Program', 'Layout'][S.step],
    building: { open_floor: activeFloor(S).id, floors: floorList(S).map((f, i, l) => ({ id: f.id, name: f.name, kind: f.kind, level: i - Math.max(0, l.findIndex(x => x.kind === 'ground')) })) },
    layout_on_screen: !layoutHidden(),
    display_units: S.unit === 'ft' ? 'feet' : 'metres',
    floor: { width_m: r2(fo.w), depth_m: r2(fo.h), gross_m2: Math.round(st.gross), usable_m2: Math.round(st.usable) },
    layout: {
      rotation_deg: S.layoutRot || 0, width_m: r2(o.w), depth_m: r2(o.h),
      desks_placed: plan.desksPlaced, desks_required: plan.desksReq,
      stairs_lifts_washrooms: plan.cores.map(c => ({ type: EXCL[c.type] ? c.type : 'core', x: r2(c.x - o.x), y: r2(c.y - o.y), width: r2(c.w), depth: r2(c.h) })),
      areas: plan.zones.map((z, i) => ({
        id: i, name: z.label, type_id: z.zid, x: r2(z.rect.x - o.x), y: r2(z.rect.y - o.y), width: r2(z.rect.w), depth: r2(z.rect.h),
        enclosed: !!z.enclosed, ...(z.zid === 'Z-01' ? { desks: z.placedN } : z.placedN > 1 ? { seats: z.placedN } : {})
      }))
    },
    floor_plate: {
      core_arrangement: S.floor.coreMode === 'vary' ? 'vary' : 'fixed',
      exclusions: S.floor.cores.map((c, i) => ({ id: i, type: EXCL[c.type] ? c.type : 'core', x: r2(c.x - fo.x), y: r2(c.y - fo.y), width: r2(c.w), depth: r2(c.h) })),
      column_types: (S.floor.columns || []).map((g, gi) => ({ group: gi, tag: g.tag, material: g.mat, shape: g.shape === 'circ' ? 'round' : 'rectangular', width: g.w, depth: g.shape === 'circ' ? g.w : g.d, placement: g.place, spacing_x: g.sx, spacing_y: g.sy, count: st.colRows.find(r => r.gi === gi)?.qty || 0 })),
      columns: st.cols.slice(0, 120).map((c, i) => ({ id: i, tag: c.tag, x: r2(c.x - fo.x), y: r2(c.y - fo.y) }))
    },
    architecture: aiArchState(plan)
  };
}
/* doors, corridors, balconies, checks — all in layout coordinates (metres from the drawing's top-left) */
function aiArchState(plan) {
  const A = plan.arch; if (!A || !A.diag) return null;
  const o = plan.bb, zl = new Map(plan.zones.map(z => [z.uid, z.label])), dir = e => Math.abs(e.ny) > Math.abs(e.nx) ? (e.ny < 0 ? 'N' : 'S') : (e.nx < 0 ? 'W' : 'E');
  return {
    layout_variant: A.cfg.variant, layout_number: OPTION_VARIANTS.indexOf(A.cfg.variant) + 1 || undefined, layout_options: OPTION_VARIANTS.map((v, i) => `${i + 1} ${v}: ${LAYOUT_VARIANTS[v].label}`), code_preset: A.cfg.code, variants_available: Object.keys(LAYOUT_VARIANTS), presets_available: Object.keys(CODE_PRESETS),
    entrance: A.entrance ? { style: A.entrance.style, ...archEntrancePos(plan), width: A.entrance.width, threshold_depth: A.entrance.depth, swing: A.entrance.swing, locked: A.entrance.locked, styles_available: Object.keys(entranceStylesFor(plan.floorKind)) } : null,
    checks: { errors: A.diag.errors.slice(0, 15).map(e => e.msg), error_count: A.diag.counts.errors, warning_count: A.diag.counts.warnings, sample_warnings: A.diag.warnings.slice(0, 6).map(e => e.msg) },
    corridors: plan.corridors.map((k, i) => ({ id: i, x: r2(k.x - o.x), y: r2(k.y - o.y), width: r2(k.w), depth: r2(k.h), clear_width: k.clear ?? r2(Math.min(k.w, k.h)) })),
    doors: (A.doors || []).filter(d => !d.missing).slice(0, 160).map(d => ({ id: d.id, kind: d.kind, room: d.zu ? zl.get(d.zu) : undefined, width: r2(d.w), swing: d.swing, wallEdge: d.wallEdge, positionOffset: d.positionOffset, hingeSide: d.hingeSide, swingDirection: d.swingDirection, swingAngle: d.swingAngle, openingType: d.openingType, isLocked: d.isLocked || undefined, x: r2((d.x1 + d.x2) / 2 - o.x), y: r2((d.y1 + d.y2) / 2 - o.y) })),
    outline_edges: (typeof arEdges === 'function' ? arEdges(plan.pts) : []).map(e => ({ edge: e.i, x1: r2(e.a[0] - o.x), y1: r2(e.a[1] - o.y), x2: r2(e.b[0] - o.x), y2: r2(e.b[1] - o.y), length: r2(e.L), faces: dir(e) })),
    balconies: (A.envelope.balconies || []).map(b => ({ id: b.id, edge: b.edge, from: r2(b.from), length: r2(b.len), depth: r2(b.depth), area_m2: r2(b.area) })),
    metrics: A.metrics ? { net_usable_m2: A.metrics.net_usable_m2, circulation_pct: A.metrics.circulation.pct_of_usable, balcony_m2: A.metrics.balcony.m2, seats_total: A.metrics.seats.total, max_travel_m: A.metrics.egress.max_travel_m } : null
  };
}
const AI_TYPES = () => ZONES.map(z => `${z.id}=${z.short}`).join(', ') + ', CUSTOM=custom area (no furniture), SPARE=flex/expansion';
function aiRules() {
  return `You are the layout assistant inside an office workspace planning tool. The user gives commands to change the layout or the floor plate. Carry them out with the tools, then reply in one or two short sentences saying what you changed (names and new sizes/positions). If a command is ambiguous (for example two areas match), pick the most likely one and say which; if nothing matches, say so and list close matches.

Rules:
- All tool sizes and coordinates are in METRES. x and y are measured from the top-left corner of the drawing (x to the right, y downwards). The user sees ${S.unit === 'ft' ? 'feet, so convert feet to metres (1 ft = 0.3048 m) and reply in feet' : 'metres'}.
- "Layout areas" (rooms, open zones, desks) live in Step 5 and are edited with edit_area / add_area / remove_objects kind "area". Changing an area's size refurnishes it to fit.
- "Exclusions" (lifts, lift lobby, stairs, washrooms, shafts, electrical, server, AHU, refuge) and structural columns live on the floor plate (Step 1). Editing them makes the Step 5 layout out of date: the user has to generate again, which resets manual layout edits — mention that when it happens.
- Layouts are only built when the user asks. When layout_on_screen is false, layout edits are refused; call generate_layouts only if the user asked for a layout or for an edit that needs one, and say so.
- When floor_plate.core_arrangement is "vary", every layout except balanced places the stairs, lifts and washrooms its own way (see layout.stairs_lifts_washrooms); exclusion edits then show only in balanced. If the user wants a position of their own in the layout in use, also set core_arrangement "fixed" with set_layout_options and say that it applies to all layouts.
- Use ids from the state below; after changes the ids of other objects may shift, so call get_state again before further edits in the same request if you removed or added things.
- Left/right/up/down mean -x/+x/-y/+y. "Move by" uses dx/dy; "move to" uses x/y.
- Area type_ids: ${AI_TYPES()}.
- Exclusion types: ${Object.keys(EXCL).join(', ')}.
- Every change can be undone with the undo tool or Ctrl+Z.
- Architecture: doors, corridors, balconies and checks are in "architecture". Use apply_patch for widen_corridor / flip_door / shift_zone / add_balcony / remove_balcony. The engine verifies every edit (corridor clear width, door swings kept free of furniture, no overlapping rooms, every room reachable, balconies only on exterior walls) and rejects edits that break a hard rule — if rejected, explain why in plain words and suggest an alternative instead of retrying the same edit. Balconies attach to an outline edge (index from outline_edges): from = metres along that edge from its first point.
- Doors: flip_door_swing and cycle_door_hinge turn a door; set_door sets its wall, offset, width, hinge, swing, angle or type. Hinge left/right is as seen from outside the room. Furniture in the way is moved when there is space. A locked door has to be unlocked first.
- Entrance: set_entrance_style and move_entrance change the main entrance of the layout in use. Walls are N (top), S (bottom), W (left), E (right) of the drawing; offset is metres from the left or top end of that wall to the door centre. This solves the layout again unless the user has manual edits, which are kept. select_variant_1_to_10 picks a layout option by number. ensure_hall_access opens a second way into a hall or a boxed-in room.
- set_layout_options switches the layout variant (${OPTION_VARIANTS.join(', ')}, legacy) or the code preset (lenient, nbc-business, nbc-residential, off); that rebuilds the layout and resets manual edits — say so. compare_layout_variants reports metrics for each variant without changing anything.
- Floors: "building" lists them from the lowest up. Everything else in the state describes the open floor, and edits apply to it; use apply_patch select_floor first to work on another one, then get_state. The outline, columns and the stairs, lifts and washrooms are shared by all floors.

Current state (JSON):
${JSON.stringify(aiState())}`;
}

/* ---------- applying changes ---------- */
function aiShow(kind) {
  if (kind === 'layout') { if (S.step !== 5) go(5); else renderPlan(); }
  else if (S.step === 5) go(5); else if (S.step !== 1) go(1); else renderFloor();
}
const num0 = v => (v === undefined || v === null || v === '' ? null : Number(v));
function aiZoneSummary(i) { const z = PLAN.zones[i], o = PLAN.bb; return z ? { id: i, name: z.label, x: r2(z.rect.x - o.x), y: r2(z.rect.y - o.y), width: r2(z.rect.w), depth: r2(z.rect.h), warning: selClash(z.rect, i) || undefined } : null; }
function aiExclSummary(i) { const c = S.floor.cores[i], o = bbox(floorPts(S)); return c ? { id: i, type: c.type, x: r2(c.x - o.x), y: r2(c.y - o.y), width: r2(c.w), depth: r2(c.h), warning: fClash(c, i) || undefined } : null; }

/* Engine gate for assistant layout edits: if an edit introduces a hard architectural error, undo it and report why. */
function aiGuard(fn) {
  return inp => {
    let cfg = null; try { cfg = typeof archCfg === 'function' ? archCfg(S) : null; } catch (e) { cfg = null; }
    if (!cfg || !cfg.enabled || !cfg.strict || typeof archGate !== 'function') return fn(inp);
    aiEditPlan(); const n0 = ED.undo.length;
    const g = archGate(PLAN, S, () => fn(inp));
    if (g.added.length) {
      if (ED.undo.length > n0) edUndo(true);
      throw new Error('Rejected by the layout engine: ' + [...new Set(g.added.map(e => e.msg))].slice(0, 3).join(' '));
    }
    return g.out;
  };
}
const AI_TOOLS = [
  {
    name: 'get_state',
    description: 'Returns the current layout areas, exclusions and columns with their ids, positions and sizes (metres). Call it after adding or removing objects before making further edits.',
    execute: () => aiState()
  },
  {
    name: 'edit_area',
    description: 'Change one layout area (room or zone) by id: move it to x/y or by dx/dy, set width/depth (refurnishes it), rotate it 90°, rename it, change its type, or set whether it is an enclosed room. Returns the updated area and any overlap warning.',
    inputSchema: { type: 'object', properties: {
      id: { type: 'integer' }, x: { type: 'number' }, y: { type: 'number' }, dx: { type: 'number' }, dy: { type: 'number' },
      width: { type: 'number' }, depth: { type: 'number' }, rotate90: { type: 'boolean' }, name: { type: 'string' },
      type_id: { type: 'string', description: 'e.g. Z-08 meeting room' }, enclosed: { type: 'boolean' } }, required: ['id'] },
    execute: aiGuard(inp => {
      aiEnsurePlan(); const i = Math.round(Number(inp.id)), z = PLAN.zones[i];
      if (!z) throw new Error(`No layout area with id ${inp.id}`);
      pushUndo(); const o = PLAN.bb;
      const x = num0(inp.x), y = num0(inp.y), dx = num0(inp.dx) || 0, dy = num0(inp.dy) || 0;
      if (x !== null || y !== null || dx || dy) {
        const nx = x !== null ? o.x + x : z.rect.x + dx, ny = y !== null ? o.y + y : z.rect.y + dy;
        ED.sel = { z: i, f: null }; moveSel(r2(nx - z.rect.x), r2(ny - z.rect.y));
      }
      if (inp.rotate90) { const cx = z.rect.x + z.rect.w / 2, cy = z.rect.y + z.rect.h / 2; z.rect = rotItems([{ ...z.rect }], cx, cy)[0]; z.furn = rotItems(z.furn || [], cx, cy); }
      const w = num0(inp.width), d = num0(inp.depth);
      if (w !== null || d !== null) { z.rect = { ...z.rect, w: Math.max(1, w ?? z.rect.w), h: Math.max(1, d ?? z.rect.h) }; refurnish(z); }
      if (inp.type_id && (ZONES.some(q => q.id === inp.type_id) || inp.type_id === 'CUSTOM')) {
        const nd = ZONES.find(q => q.id === inp.type_id); z.zid = String(inp.type_id); z.cat = nd ? nd.cat : null; z.enclosed = nd ? nd.kind === 'room' : true; refurnish(z);
      }
      if (typeof inp.name === 'string' && inp.name.trim()) z.label = inp.name.trim().slice(0, 60);
      if (typeof inp.enclosed === 'boolean') z.enclosed = inp.enclosed;
      z.edited = PLAN.edited = true; recountPlan(PLAN); ED.sel = { z: i, f: null };
      aiShow('layout'); return aiZoneSummary(i);
    })
  },
  {
    name: 'add_area',
    description: 'Add a new layout area of a given type_id at x/y (top-left corner) with width/depth in metres; it is furnished automatically. Omit width/depth for a sensible default size. Returns the new area with its id.',
    inputSchema: { type: 'object', properties: { type_id: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, depth: { type: 'number' }, name: { type: 'string' } }, required: ['type_id', 'x', 'y'] },
    execute: aiGuard(inp => {
      aiEnsurePlan(); const t = String(inp.type_id);
      if (!ZONES.some(q => q.id === t) && t !== 'CUSTOM') throw new Error(`Unknown type_id ${t}`);
      const o = PLAN.bb, def = areaDefault(t);
      const r = { x: o.x + Number(inp.x || 0), y: o.y + Number(inp.y || 0), w: Math.max(1, num0(inp.width) ?? def.w), h: Math.max(1, num0(inp.depth) ?? def.h) };
      pushUndo(); const i = newZone(t, r);
      if (typeof inp.name === 'string' && inp.name.trim()) PLAN.zones[i].label = inp.name.trim().slice(0, 60);
      ED.sel = { z: i, f: null }; aiShow('layout'); return aiZoneSummary(i);
    })
  },
  {
    name: 'edit_exclusion',
    description: 'Change one floor-plate exclusion (lift, lobby, stair, washroom, shaft, critical room) by id: move to x/y or by dx/dy, set width/depth, change type, or rotate 90°. Rebuilds the layout.',
    inputSchema: { type: 'object', properties: { id: { type: 'integer' }, x: { type: 'number' }, y: { type: 'number' }, dx: { type: 'number' }, dy: { type: 'number' }, width: { type: 'number' }, depth: { type: 'number' }, type: { type: 'string' }, rotate90: { type: 'boolean' } }, required: ['id'] },
    execute: inp => {
      const i = Math.round(Number(inp.id)), c = S.floor.cores[i]; if (!c) throw new Error(`No exclusion with id ${inp.id}`);
      fPushUndo(); const o = bbox(floorPts(S));
      const x = num0(inp.x), y = num0(inp.y);
      if (x !== null) c.x = r2(o.x + x); if (y !== null) c.y = r2(o.y + y);
      c.x = r2(c.x + (num0(inp.dx) || 0)); c.y = r2(c.y + (num0(inp.dy) || 0));
      if (inp.rotate90) { const cx = c.x + c.w / 2, cy = c.y + c.h / 2; [c.w, c.h] = [c.h, c.w]; c.x = r2(cx - c.w / 2); c.y = r2(cy - c.h / 2); }
      if (num0(inp.width) !== null) c.w = Math.max(0.3, Number(inp.width)); if (num0(inp.depth) !== null) c.h = Math.max(0.3, Number(inp.depth));
      if (inp.type && EXCL[inp.type]) c.type = String(inp.type);
      FS.sel = { kind: 'ex', i }; floorChanged(); aiShow('floor'); return aiExclSummary(i);
    }
  },
  {
    name: 'add_exclusion',
    description: 'Add a floor-plate exclusion of a type (lift, lobby, stair, wash, shaft, elec, server, ahu, fire, core, other) at x/y (top-left) with width/depth in metres. Rebuilds the layout.',
    inputSchema: { type: 'object', properties: { type: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, depth: { type: 'number' } }, required: ['type', 'x', 'y', 'width', 'depth'] },
    execute: inp => {
      const t = EXCL[inp.type] ? String(inp.type) : 'other', o = bbox(floorPts(S));
      fPushUndo(); S.floor.cores.push({ type: t, x: r2(o.x + Number(inp.x)), y: r2(o.y + Number(inp.y)), w: Math.max(0.3, Number(inp.width)), h: Math.max(0.3, Number(inp.depth)) });
      const i = S.floor.cores.length - 1; FS.sel = { kind: 'ex', i }; floorChanged(); aiShow('floor'); return aiExclSummary(i);
    }
  },
  {
    name: 'remove_objects',
    description: 'Remove objects by id. kind "area" = layout areas, "exclusion" = floor-plate exclusions, "column" = individual structural columns (ids from the columns list). Returns what was removed.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['area', 'exclusion', 'column'] }, ids: { type: 'array', items: { type: 'integer' } } }, required: ['kind', 'ids'] },
    execute: inp => {
      const ids = [...new Set((inp.ids || []).map(n => Math.round(Number(n))))].sort((a, b) => b - a), done = [];
      if (inp.kind === 'area') {
        aiEditPlan(); pushUndo();
        ids.forEach(i => { if (PLAN.zones[i]) { done.push(PLAN.zones[i].label); PLAN.zones.splice(i, 1); } });
        PLAN.edited = true; ED.sel = null; recountPlan(PLAN); aiShow('layout');
      } else if (inp.kind === 'exclusion') {
        fPushUndo(); ids.forEach(i => { const c = S.floor.cores[i]; if (c) { done.push((EXCL[c.type] || EXCL.core).n); S.floor.cores.splice(i, 1); } });
        FS.sel = null; floorChanged(); aiShow('floor');
      } else if (inp.kind === 'column') {
        const cols = areaStats(S).cols; fPushUndo();
        ids.map(i => cols[i]).filter(Boolean).sort((a, b) => (b.pi ?? -1) - (a.pi ?? -1)).forEach(c => { fRemoveCol(c); done.push(`column ${c.tag}`); });
        FS.sel = null; floorChanged(); aiShow('floor');
      } else throw new Error('kind must be area, exclusion or column');
      if (!done.length) throw new Error('None of those ids exist');
      return { removed: done };
    }
  },
  {
    name: 'edit_columns',
    description: 'Change a structural column type by group: placement (grid, perim, coords, manual, count), spacing_x/spacing_y (metres), width/depth, shape (rect or circ), material (RCC, Steel, Composite), qty (for count), or coords [[x,y],...] for coordinate placement. Rebuilds the layout.',
    inputSchema: { type: 'object', properties: {
      group: { type: 'integer' }, placement: { type: 'string', enum: ['grid', 'perim', 'coords', 'manual', 'count'] }, spacing_x: { type: 'number' }, spacing_y: { type: 'number' },
      width: { type: 'number' }, depth: { type: 'number' }, shape: { type: 'string', enum: ['rect', 'circ'] }, material: { type: 'string' }, qty: { type: 'integer' },
      coords: { type: 'array', items: { type: 'array', items: { type: 'number' } } }, include_columns: { type: 'boolean', description: 'false hides all columns' } }, required: ['group'] },
    execute: inp => {
      const g = (S.floor.columns || [])[Math.round(Number(inp.group))]; if (!g) throw new Error(`No column type with group ${inp.group}`);
      fPushUndo(); const o = bbox(floorPts(S));
      if (inp.placement && COL_PLACE[inp.placement]) g.place = String(inp.placement);
      if (num0(inp.spacing_x) !== null) g.sx = Math.max(1, Number(inp.spacing_x)); if (num0(inp.spacing_y) !== null) g.sy = Math.max(1, Number(inp.spacing_y));
      if (num0(inp.width) !== null) g.w = Math.max(0.1, Number(inp.width)); if (num0(inp.depth) !== null) g.d = Math.max(0.1, Number(inp.depth));
      if (inp.shape === 'rect' || inp.shape === 'circ') g.shape = inp.shape;
      if (COL_MATERIALS.includes(inp.material)) g.mat = inp.material;
      if (num0(inp.qty) !== null) g.qty = Math.max(0, Math.round(Number(inp.qty)));
      if (Array.isArray(inp.coords)) { g.pts = inp.coords.filter(p => Array.isArray(p) && p.length >= 2 && isFinite(p[0]) && isFinite(p[1])).map(p => [r2(o.x + Number(p[0])), r2(o.y + Number(p[1]))]); if (!['coords', 'manual'].includes(g.place)) g.place = 'coords'; }
      if (typeof inp.include_columns === 'boolean') S.floor.colOn = inp.include_columns;
      floorChanged(); aiShow('floor');
      const row = areaStats(S).colRows.find(r => r.gi === Math.round(Number(inp.group)));
      return { group: inp.group, tag: g.tag, placement: g.place, count: row ? row.qty : 0 };
    }
  },
  {
    name: 'rotate_layout',
    description: 'Rotate the whole Step 5 layout by 90° clockwise ("cw") or anticlockwise ("ccw"). Returns the new rotation in degrees.',
    inputSchema: { type: 'object', properties: { direction: { type: 'string', enum: ['cw', 'ccw'] }, times: { type: 'integer' } }, required: ['direction'] },
    execute: inp => {
      aiEditPlan(); if (S.step !== 5) go(5);
      const n = clamp(Math.round(Number(inp.times) || 1), 1, 3); for (let k = 0; k < n; k++) rotateLayout(inp.direction === 'ccw' ? -1 : 1);
      return { rotation_deg: S.layoutRot };
    }
  },
  {
    name: 'apply_patch',
    description: 'Apply validated architectural edits, in order. Ops: {op:"widen_corridor", corridor:id, width:m} · {op:"flip_door", door:id, mode:"swing"|"hinge"} · {op:"shift_zone", zone:area id, dx:m, dy:m} · {op:"add_balcony", edge:outline edge, from:m, len:m, depth:m, kind:"balcony"|"terrace", rail:"railing"|"parapet"} · {op:"remove_balcony", id} · {op:"set_door", door:id, wallEdge?:"N"|"E"|"S"|"W", positionOffset?:m, width?:m, hingeSide?:"left"|"right", swingDirection?:"inward"|"outward", swingAngle?:deg, openingType?:"single_swing"|"double_swing"|"sliding"|"pocket"|"fire_exit"|"cased_opening", isLocked?:bool} · {op:"flip_door_swing", door:id} · {op:"cycle_door_hinge", door:id} · {op:"ensure_hall_access", zone?:area id} · {op:"set_entrance_style", style?, width?:m, depth?:m, swing?:"inward"|"outward", hinge?, locked?:bool} · {op:"move_entrance", side?:"N"|"E"|"S"|"W", offset?:m} · {op:"reset_entrance"} · {op:"select_variant_1_to_10", variant:1-10} · {op:"add_floor", kind?:"office"|"ground"|"terrace", name?, after?:floor id} · {op:"remove_floor", id} · {op:"duplicate_floor", id, name?} · {op:"move_floor", id, direction?:"up"|"down", to?:position from 0 at the bottom} · {op:"rename_floor", id, name} · {op:"select_floor", id}. The engine checks each op; if any breaks a hard rule the whole batch is undone and the reasons are returned. Send balcony ops, entrance/variant ops, floor ops and layout ops in separate calls.',
    inputSchema: { type: 'object', properties: { ops: { type: 'array', items: { type: 'object' } } }, required: ['ops'] },
    execute: inp => {
      const ops = Array.isArray(inp.ops) ? inp.ops.filter(o => o && typeof o === 'object') : [];
      if (!ops.length) throw new Error('ops must be a non-empty list');
      if (typeof archApplyPatch !== 'function') throw new Error('The architectural engine is not loaded.');
      const fl = ops.filter(o => FLOOR_OPS.has(o.op));
      if (fl.length) {
        if (fl.length !== ops.length) throw new Error('Send floor ops and other ops in separate calls.');
        let res; try { res = floorRun(ops); } catch (e) { throw new Error('Rejected: ' + e.message); }
        return { applied: ops.map(o => o.op), result: res[res.length - 1], open_floor: activeFloor(S).id };
      }
      const bal = ops.filter(o => /balcony/.test(o.op || ''));
      if (bal.length && bal.length !== ops.length) throw new Error('Send balcony ops and layout ops in separate calls.');
      const ent = ops.filter(o => AR_ENTRANCE_OPS.has(o.op));
      if (ent.length && ent.length !== ops.length) throw new Error('Send entrance or layout-option ops and other ops in separate calls.');
      bal.length ? aiEnsurePlan() : aiEditPlan(); const done = [];
      if (ent.length) {                                      // each op returns a checked, re-solved plan (or changes a hand-edited one in place)
        const kept = PLAN.edited; pushUndo(); let last = null, rebuilt = false;
        for (const op of ops) {
          let r; try { r = archApplyPatch(PLAN, S, op); } catch (e) { r = { ok: false, errors: [e.message] }; }
          if (!r.ok) { edUndo(true); throw new Error(`Rejected ${op.op}: ${r.errors.join(' ')}`); }
          if (r.rebuild) { PLAN = r.plan; ED.sel = null; rebuilt = true; }
          PLAN.sig = planSig(); last = r.result; done.push(op.op);
        }
        aiShow('layout');
        return { applied: done, result: last, errors_now: PLAN.arch ? PLAN.arch.diag.counts.errors : null, desks_placed: PLAN.desksPlaced, note: rebuilt ? `The layout was solved again${kept ? ' and manual edits were reset; undo brings them back' : ''}.` : 'Rooms and manual edits stayed where they were.' };
      }
      if (bal.length) {
        fPushUndo();
        for (const op of ops) { const r = archApplyPatch(PLAN, S, op); if (!r.ok) { fUndo(); throw new Error(`Rejected ${op.op}: ${r.errors.join(' ')}`); } done.push(op.op); }
        floorChanged(); aiShow('layout');
        return { applied: done, note: 'The floor plate changed. The layout has to be generated again, which resets manual edits.', balconies: (aiEnsurePlan().arch ? PLAN.arch.envelope.balconies : []).map(b => ({ id: b.id, area_m2: r2(b.area) })) };
      }
      pushUndo();
      for (const op of ops) { const r = archApplyPatch(PLAN, S, op); if (!r.ok) { edUndo(true); throw new Error(`Rejected ${op.op}: ${r.errors.join(' ')}`); } done.push(op.op + (r.result && r.result.door ? ' ' + r.result.door : '')); }
      PLAN.edited = true; aiShow('layout');
      return { applied: done, errors_now: PLAN.arch ? PLAN.arch.diag.counts.errors : null, warnings_now: PLAN.arch ? PLAN.arch.diag.counts.warnings : null };
    }
  },
  {
    name: 'set_layout_options',
    description: 'Switch the layout variant (balanced | density | collab | daylight | racetrack | linear | hub | perimeter | service | neighbourhood | legacy) and/or the code preset (lenient | nbc-business | nbc-residential | off), or mark the floor sprinklered (extends travel-distance limits). core_arrangement: "vary" lets each layout place the stairs, lifts and washrooms differently, "fixed" keeps them where they are drawn on the floor plate in every layout. Rebuilds the layout.',
    inputSchema: { type: 'object', properties: { variant: { type: 'string', enum: ['balanced', 'density', 'collab', 'daylight', 'racetrack', 'linear', 'hub', 'perimeter', 'service', 'neighbourhood', 'legacy'] }, code_preset: { type: 'string', enum: ['lenient', 'nbc-business', 'nbc-residential', 'off'] }, sprinklered: { type: 'boolean' }, core_arrangement: { type: 'string', enum: ['vary', 'fixed'] } } },
    execute: inp => {
      const due = layoutDue(), a = Object.assign({}, S.arch);
      if (inp.variant && LAYOUT_VARIANTS[inp.variant]) a.variant = inp.variant;
      if (inp.code_preset && CODE_PRESETS[inp.code_preset]) a.code = inp.code_preset;
      if (typeof inp.sprinklered === 'boolean') a.sprinklered = inp.sprinklered;
      if (inp.core_arrangement === 'vary' || inp.core_arrangement === 'fixed') S.floor.coreMode = inp.core_arrangement;
      S.arch = a; if (due) invalidate(); else { PLAN = null; view.plan = null; ED.undo = []; }
      aiShow('layout'); aiEnsurePlan();
      return { variant: PLAN.arch ? PLAN.arch.cfg.variant : a.variant, code_preset: PLAN.arch ? PLAN.arch.cfg.code : a.code, errors: PLAN.arch ? PLAN.arch.diag.counts.errors : null, desks_placed: PLAN.desksPlaced, note: due ? 'Setting saved. It applies when the user generates the layouts.' : 'Layout rebuilt; manual edits were reset.' };
    }
  },
  {
    name: 'generate_layouts',
    description: 'Build the layout and the layout options from the current inputs, like the Generate layouts button. Resets manual edits. Only when the user asked for a layout.',
    inputSchema: { type: 'object', properties: {} },
    execute: () => {
      for (let n = 1; n < 5; n++) { const e = flowErrors(n)[0]; if (e) throw new Error(e.msg); }
      if (!generateLayouts()) throw new Error('The layout could not be built from these inputs.');
      return { desks_placed: PLAN.desksPlaced, desks_required: PLAN.desksReq, errors: PLAN.arch ? PLAN.arch.diag.counts.errors : null };
    }
  },
  {
    name: 'compare_layout_variants',
    description: 'Build all ten layout options from the current inputs and return their key metrics (desks, seats, circulation %, errors). Changes nothing.',
    execute: () => (typeof buildPlanVariants === 'function' ? buildPlanVariants(S) : []).map(v => ({ number: OPTION_VARIANTS.indexOf(v.variant) + 1, variant: v.variant, label: v.label, desks: v.plan.desksPlaced, desks_required: v.plan.desksReq,
      seats_total: v.metrics ? v.metrics.seats.total : null, circulation_pct: v.metrics ? v.metrics.circulation.pct_of_usable : null, net_usable_m2: v.metrics ? v.metrics.net_usable_m2 : null, entrance: v.plan.arch && v.plan.arch.entrance ? { style: v.plan.arch.entrance.style, ...archEntrancePos(v.plan) } : null, errors: v.diag ? v.diag.errors : null, warnings: v.diag ? v.diag.warnings : null }))
  },
  {
    name: 'undo',
    description: 'Undo the last change. scope "layout" undoes Step 5 edits, "floor" undoes floor-plate (exclusion/column) edits, "building" undoes changes to the list of floors.',
    inputSchema: { type: 'object', properties: { scope: { type: 'string', enum: ['layout', 'floor', 'building'] }, steps: { type: 'integer' } }, required: ['scope'] },
    execute: inp => {
      const n = clamp(Math.round(Number(inp.steps) || 1), 1, 10);
      if (inp.scope === 'building') { let k = 0; while (k < n && floorUndo()) k++; if (!k) throw new Error('Nothing to undo in the list of floors.'); return { undone: k }; }
      if (inp.scope !== 'floor') aiEditPlan();
      for (let k = 0; k < n; k++) inp.scope === 'floor' ? fUndo() : edUndo();
      aiShow(inp.scope === 'floor' ? 'floor' : 'layout'); return { undone: n };
    }
  }
];

/* ---------- UI ---------- */
const AI_SUGGEST = [
  'Move Meeting Room 3 two metres to the right',
  'Make the Board Room 8 m wide and 5 m deep',
  'Add a 3 × 2.5 m meeting room at x 20, y 1',
  'Rotate the lift lobby 90°',
  'Remove the columns along the top wall',
  'Rotate the whole layout clockwise'
];
function aiOpen(on) {
  $('#aiPanel').hidden = !on; $('#aiFab').hidden = on;
  if (on) { aiInit(); setTimeout(() => $('#aiInput').focus(), 50); }
}
function aiAdd(role, text) {
  const el = document.createElement('div'); el.className = `ai-msg ${role}`;
  if (role === 'bot') { el.innerHTML = '<div class="ai-acts"></div><div class="ai-text"></div>'; el.querySelector('.ai-text').textContent = text; }
  else el.textContent = text;
  $('#aiLog').appendChild(el); $('#aiLog').scrollTop = $('#aiLog').scrollHeight; return el;
}
function aiNote(text) { const el = document.createElement('div'); el.className = 'ai-note'; el.textContent = text; $('#aiLog').appendChild(el); $('#aiLog').scrollTop = $('#aiLog').scrollHeight; }
const AI_ERR = {
  not_granted: 'The assistant was not allowed to use Claude in this view, so it is turned off. Reload the page to be asked again.',
  sampling_disabled: 'Claude is not available for this account, so the assistant is turned off.',
  tools_unavailable: 'This Claude app cannot run the assistant’s tools yet. Update the app or open the link in a browser.',
  rate_limited: 'Too many requests just now. Wait a moment, then send again.',
  session_expired: 'Your Claude session expired. Sign in again, then send your command.',
  refused: 'Claude declined that request. Try wording it differently.',
  empty_completion: 'No answer came back. Try a shorter, more specific command.',
  prompt_too_large: 'The plan is too large to send in one go. Try a more specific command.'
};
async function aiInit() {
  if (AI.ready) return; AI.ready = true;
  const status = $('#aiStatus');
  if (!(window.claude && typeof window.claude.use === 'function')) {
    status.textContent = 'The assistant works when the planner is opened from its claude.ai link. In this local copy, use the toolbars instead.';
    $('#aiSend').disabled = true; return;
  }
  status.textContent = 'Connecting…';
  try { AI.sample = await window.claude.use('sample'); } catch { AI.sample = null; }
  if (!AI.sample) { status.textContent = 'The assistant is not available in this view. Open the planner from its claude.ai link while signed in.'; $('#aiSend').disabled = true; return; }
  try { const lim = await AI.sample.limits(); AI.tools = !!lim.tools; AI.maxTools = lim.tools ? lim.tools.maxCount : 0; } catch { AI.tools = true; }
  if (!AI.tools) { status.textContent = AI_ERR.tools_unavailable; $('#aiSend').disabled = true; return; }
  status.textContent = 'Type a command, for example “move Meeting Room 3 to x 10, y 5”. Your first message asks permission to use your Claude account.';
}
async function aiSend(text) {
  text = (text || '').trim(); if (!text || AI.busy || !AI.sample) return;
  AI.busy = true; $('#aiSend').hidden = true; $('#aiStop').hidden = false; $('#aiInput').value = '';
  aiAdd('me', text);
  const bubble = aiAdd('bot', 'Thinking…'), acts = bubble.querySelector('.ai-acts'), out = bubble.querySelector('.ai-text');
  const act = msg => { const d = document.createElement('div'); d.textContent = '• ' + msg; acts.appendChild(d); $('#aiLog').scrollTop = $('#aiLog').scrollHeight; };
  // wrap each tool so the viewer sees what was done as it happens
  const labels = { get_state: 'Read the current plan', edit_area: 'Edited area', add_area: 'Added area', edit_exclusion: 'Edited exclusion', add_exclusion: 'Added exclusion', remove_objects: 'Removed', edit_columns: 'Changed columns', rotate_layout: 'Rotated layout', undo: 'Undid last change',
    apply_patch: 'Applied checked edit', set_layout_options: 'Changed layout options', compare_layout_variants: 'Compared layout variants' };
  const tools = AI_TOOLS.slice(0, AI.maxTools || AI_TOOLS.length).map(t => ({ ...t, execute: (inp, ctx) => {
    if (ctx && ctx.signal && ctx.signal.aborted) throw new Error('Stopped by the user');
    try {
      const res = t.execute(inp || {});
      if (t.name !== 'get_state') {
        const what = res && (res.name || res.type || (res.removed && res.removed.join(', ')) || (res.applied && res.applied.join(', ')) || (res.variant && res.code_preset ? `${res.variant}, ${res.code_preset}` : '') || (res.rotation_deg != null ? `${res.rotation_deg}°` : res.tag || ''));
        act(`${labels[t.name]}${what ? ': ' + what : ''}${res && res.warning ? ' (' + res.warning.toLowerCase() + ')' : ''}`);
      }
      return res;
    } catch (e) { act(`Could not ${labels[t.name].toLowerCase()}: ${e.message}`); throw e; }
  } }));
  const history = AI.turns.slice(-10);
  const input = [{ role: 'user', content: aiRules() }, ...history, { role: 'user', content: text }];
  AI.ctl = new AbortController();
  try {
    const res = await AI.sample(input, { tools, modelTier: 'quick', signal: AI.ctl.signal, onText: ({ text: t }) => { out.textContent = t; $('#aiLog').scrollTop = $('#aiLog').scrollHeight; } });
    out.textContent = res.text;
    AI.turns.push({ role: 'user', content: text }, { role: 'assistant', content: res.text });
    if (res.truncated) aiNote('The answer was cut short. Try one change at a time.');
  } catch (e) {
    out.textContent = e && e.text ? e.text : (acts.childElementCount ? '' : '');
    if (e && e.code === 'cancelled') aiNote('Stopped. Changes already made stay in place; use Undo to reverse them.');
    else {
      aiNote(AI_ERR[e && e.code] || 'Something went wrong reaching Claude. Send the command again in a moment.');
      if (e && ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'tools_unavailable'].includes(e.code)) $('#aiSend').disabled = true;
    }
    if (!out.textContent && !acts.childElementCount) bubble.remove();
  } finally {
    AI.busy = false; AI.ctl = null; $('#aiSend').hidden = false; $('#aiStop').hidden = true;
  }
}
$('#aiFab').onclick = () => aiOpen(true);
$('#aiClose').onclick = () => aiOpen(false);
$('#aiStop').onclick = () => AI.ctl && AI.ctl.abort();
$('#aiForm').addEventListener('submit', e => { e.preventDefault(); aiSend($('#aiInput').value); });
$('#aiInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); aiSend($('#aiInput').value); } });
$('#aiChips').innerHTML = AI_SUGGEST.map(s => `<button type="button" class="ai-chip">${esc(s)}</button>`).join('');
$$('#aiChips .ai-chip').forEach(b => b.onclick = () => { $('#aiInput').value = b.textContent; $('#aiInput').focus(); });
