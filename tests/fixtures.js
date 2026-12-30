// Legacy-style project states (shape identical to app.js `S`). No `arch` key = legacy.
function typicalCore(x0, y0) {
  return [
    { type: 'stair', x: x0, y: y0, w: 3, h: 5 }, { type: 'lift', x: x0 + 3, y: y0, w: 6, h: 2.6 },
    { type: 'lobby', x: x0 + 3, y: y0 + 2.6, w: 6, h: 2.4 }, { type: 'stair', x: x0 + 9, y: y0, w: 3, h: 5 },
    { type: 'wash', x: x0, y: y0 + 5, w: 4.5, h: 3 }, { type: 'shaft', x: x0 + 4.5, y: y0 + 5, w: 1.5, h: 3 },
    { type: 'wash', x: x0 + 6, y: y0 + 5, w: 4.5, h: 3 }, { type: 'elec', x: x0 + 10.5, y: y0 + 5, w: 1.5, h: 3 }
  ];
}
const base = () => ({
  unit: 'm', project: { name: 'Corporate Office — Level 1', client: '', location: '' },
  floor: { method: 'dims', shape: 'rect', L: 50, W: 30, a: 15, b: 10, pts: [], coreOn: true, cores: typicalCore(19, 11), colOn: true,
    columns: [{ tag: 'C1', mat: 'RCC', shape: 'rect', w: 0.6, d: 0.6, place: 'grid', sx: 8.4, sy: 8.4, qty: 0, pts: [] }],
    ent: { side: 'S', pos: 0.5 }, trace: { img: null, imgW: 50, imgH: 35, op: 0.5 } },
  profile: { mode: 'hc', hc: 110, growth: 10, style: 'hybrid', region: 'IN-IT', sharing: 0.75, deskW: 1.2, deskD: 0.6, cxo: 2, dir: 4, mgr: 8, circ: 25, aisle: 1.5, roomDepth: 4.8, density: 6.5 },
  zones: {}, step: 1
});
const clone = o => JSON.parse(JSON.stringify(o));
const FIX = {
  default_office: () => base(),
  l_shape_agile: () => { const s = base(); Object.assign(s.floor, { shape: 'L', L: 60, W: 40, a: 20, b: 15 }); s.floor.cores = typicalCore(10, 22); s.profile.style = 'agile'; s.profile.hc = 220; s.profile.sharing = 0.85; return s; },
  u_shape_trad: () => { const s = base(); Object.assign(s.floor, { shape: 'U', L: 56, W: 36, a: 18, b: 14 }); s.floor.cores = typicalCore(4, 22); s.profile.style = 'traditional'; s.profile.sharing = 1; s.profile.hc = 160; return s; },
  t_shape_abw: () => { const s = base(); Object.assign(s.floor, { shape: 'T', L: 48, W: 34, a: 16, b: 14 }); s.floor.cores = typicalCore(18, 5); s.profile.style = 'abw'; s.profile.hc = 140; s.floor.ent = { side: 'N', pos: 0.3 }; return s; },
  small_no_core: () => { const s = base(); Object.assign(s.floor, { L: 24, W: 14 }); s.floor.cores = []; s.floor.columns = []; s.profile.hc = 30; s.profile.cxo = 1; s.profile.dir = 1; s.profile.mgr = 2; return s; },
  coords_rotated: () => { const s = base(); s.floor.method = 'coords'; s.floor.pts = [[0,0],[40,0],[40,12],[52,12],[52,32],[0,32]]; s.floor.cores = typicalCore(14, 12); s.layoutRot = 90; s.profile.hc = 150; return s; },
  narrow_aisle: () => { const s = base(); s.profile.aisle = 0.8; return s; },
  big_floor: () => { const s = base(); Object.assign(s.floor, { L: 90, W: 45 }); s.floor.cores = typicalCore(39, 18).concat([{ type: 'stair', x: 2, y: 2, w: 3, h: 5 }]); s.profile.hc = 420; return s; }
};
// Newer project states. Kept apart from FIX because legacy_baseline.json only has hashes for those.
const FIX_NEW = {
  balconies_office: () => { const s = base(); s.floor.balconies = [{ id: 'B1', edge: 0, from: 4, len: 6, depth: 1.6, rail: 'parapet' }, { id: 'B2', edge: 1, from: 18, len: 5, depth: 1.5, door: { w: 1.8, type: 'slide' } }]; return s; },
  corner_foyer: () => { const s = base(); s.floor.ent = { side: 'W', pos: 0.8, style: 'foyer_vestibule', width: 2, depth: 2.6 }; return s; },
  rotated_l: () => { const s = FIX.l_shape_agile(); s.layoutRot = 180; s.floor.ent = { side: 'W', pos: 0.4 }; return s; },
  tiny_plate: () => { const s = base(); Object.assign(s.floor, { L: 14, W: 10, cores: [], columns: [] }); Object.assign(s.profile, { hc: 10, cxo: 1, dir: 0, mgr: 1 }); return s; }
};
// Buildings. The open floor is the office floor, so its own state is the same as in FIX.
const withFloors = s => Object.assign(s, { floorId: 'floor_1', floors: [{ id: 'ground', name: 'Ground floor', kind: 'ground' }, { id: 'floor_1', name: 'Floor 1', kind: 'office', anchor: true }, { id: 'terrace', name: 'Terrace', kind: 'terrace' }] });
const FIX_FLOORS = {
  three_floors: () => withFloors(base()),
  l_shape_rotated: () => { const s = withFloors(FIX.l_shape_agile()); s.layoutRot = 90; return s; },
  u_shape: () => withFloors(FIX.u_shape_trad()),
  t_shape: () => withFloors(FIX.t_shape_abw()),
  moving_core: () => { const s = withFloors(base()); s.floor.coreMode = 'vary'; s.arch = { variant: 'hub' }; return s; }
};
module.exports = { FIX, FIX_NEW, FIX_FLOORS, base, clone, typicalCore };
