/* Drawing standards: single source of truth (the spreadsheet in spec/ is generated from this file).
   Units: metres in model space, millimetres for pens and text on paper. Defaults are starting values, not code requirements. */
const DT_STD = {
  pens: { thin: 0.15, med: 0.25, thick: 0.45, glass: 0.18, dim: 0.09, finish: 0.7 },
  layers: {                       // name: [AutoCAD colour index, default pen, SVG colour]
    'A-WALL': [7, 'thick', '#000'], 'A-GLASS': [4, 'glass', '#1597d4'], 'A-DOOR': [2, 'med', '#000'], 'S-COLS': [7, 'med', '#000'],
    'A-CORE': [8, 'med', '#000'], 'A-SANITARY': [6, 'thin', '#000'], 'F-FURN': [30, 'thin', '#000'], 'F-SEAT': [1, 'thin', '#000'],
    'A-TEXT': [7, 'thin', '#000'], 'A-DIMS': [1, 'dim', '#000'], 'A-FLOOR': [8, 'thin', '#777'], 'A-CLNG': [5, 'thin', '#555'], 'A-SHEET': [7, 'med', '#000'],
    'A-LIGHT': [30, 'med', '#e8491d'], 'M-HVAC': [5, 'thin', '#2468b8'], 'F-SPRK': [1, 'thin', '#c01818'], 'E-POINT': [6, 'thin', '#d6246e'], 'A-FINISH': [3, 'finish', '#777'],
    'SITE': [32, 'med', '#7A5C2E'], 'PARAPET': [3, 'med', '#3F5F28'], 'BULKHEAD': [7, 'thick', '#1B2430'], 'PERGOLA': [30, 'med', '#A9855A'], 'DRAINAGE': [4, 'thin', '#2C7A86'], 'L-HARD': [8, 'thin', '#c9c2b4'], 'L-PLNT': [3, 'thin', '#4f7f3a']
  },
  siteLayers: ['SITE', 'PARAPET', 'BULKHEAD', 'PERGOLA', 'DRAINAGE', 'L-HARD', 'L-PLNT'],   // ground floor and terrace only; left out of other files
  poche: '#a6a6a6',                                                        // solid fill of core walls
  column: '#333333',                                                       // columns: dark fill (agreed drawing style)
  wall: { exterior: 0.23, shared: 0.10, partition: 0.10, entrance: 0.15, glass: 0.075 },   // project defaults, provisional; glass assumed
  /* wall types: thickness in metres. Assumed values, to be confirmed against the project's wall schedule */
  wallTypes: { exterior: 'Hatched masonry with windows', core: 'Solid core wall', shared: 'Lightweight partition between rooms', block: 'Blockwork partition', double: 'Double blockwork partition', partition: 'Lightweight partition', glass: 'Glazed partition', ledge: 'Low plumbing ledge behind toilet fittings' },
  coreWall: { stair: 0.15, lift: 0.15, lobby: 0.15, wash: 0.15, shaft: 0.15, elec: 0.23, server: 0.23, ahu: 0.23, fire: 0.23, other: 0.15 },   // service rooms: double blockwork; a wall between two cores is drawn once at the thicker value
  block: { t: 0.15, zones: ['Z-14', 'Z-19'] },                             // pantry, store / print / IT
  double: { t: 0.23, zones: ['Z-06', 'Z-07', 'Z-12', 'Z-22'] },            // rooms with acoustic separation: board, conference, training, recreation. One room can differ: zone.wallType = 'light' | 'block' | 'double' | 'glass'
  facade: { module: [1.5, 1.2], mullion: 0.06, hatch: 0.12 },              // mullion centres in order of preference
  /* toilets: people per fitting, half the headcount each. Project defaults, provisional.
     urinals: [up to this many men, fittings], then 3% of men from 101 to 200 and 2.5% above, after NBC 2016 Part 9; read from secondary sources, check against the code */
  toilet: { urinals: [[6, 0], [20, 1], [45, 2], [70, 3], [100, 4]], m: { wc: 25, basin: 25 }, f: { wc: 15, basin: 25 }, ledge: 0.15, cubicle: 0.9, urinalPitch: 0.7, accessible: { w: 1.9, minDepth: 2.2, turn: 1.5, door: 0.9 }, block: 10 },
  /* equipment footprints and service space in metres: typical sizes, assumed until a manufacturer is chosen */
  equip: { pantry: [['sink', 0.8], ['coffee', 0.4], ['micro', 0.5], ['fridge', 0.7], ['water', 0.35]], servery: [['bain', 1.2], ['sink', 0.6], ['hob', 0.6]], rack: [0.6, 1.07], rackFront: 1.2, rackRear: 0.9, cooler: 0.6, panel: [0.6, 0.3], panelClear: 1.0, ups: [0.8, 0.8], battery: [1.5, 0.8], ahu: [3.6, 1.5], ahuClear: 0.9, firePanel: [0.8, 0.22], hose: [0.6, 0.3] },
  /* items a user can add to a room: name, length, depth in metres. Typical sizes, assumed */
  addable: { tread: ['Treadmill', 2.0, 0.85], cycle: ['Exercise cycle', 1.2, 0.6], tt: ['Table tennis table', 2.74, 1.52], foos: ['Foosball table', 1.4, 0.75], servery: ['Servery counter', 2.7, 0.7], fridge: ['Refrigerator', 0.75, 0.75], vending: ['Vending machine', 0.9, 0.8], csofa: ['Curved sofa', 2.4, 1.2], booth: ['Booth, 4 seats', 1.7, 1.2], planter: ['Planter box', 1.2, 0.4] },
  /* access control by default: door kinds, core rooms and zones (store / print / IT). Emergency exits are never included */
  access: { kinds: ['entry', 'service'], cores: ['server', 'elec'], zones: ['Z-19'] },
  /* shafts: name on the drawing. core.service sets it; otherwise it follows the neighbouring room */
  shaft: { plumbing: 'PL', hvac: 'HVAC', electrical: 'ELE', fire: 'FF', telecom: 'TEL', exhaust: 'EXH' },
  shaftBy: { wash: 'plumbing', ahu: 'hvac', elec: 'electrical', server: 'telecom', fire: 'fire' }, shaftPanel: 0.6,
  /* fire doors: minutes, provisional, by door kind or core type. door.fireRating overrides (0 = not rated) */
  fireDoor: { exit: 120, elec: 120, server: 120 },
  /* wall-mounted fittings: lengths and depths in metres, assumed */
  fittings: { offset: 0.02, av: 1.4, avDepth: 0.07, board: [2.4, 1.8, 1.2], boardDepth: 0.05, team: [3.6, 2.4, 1.8], teamDepth: 0.08, art: [1.8, 1.2, 0.9], artDepth: 0.05, artZones: ['Z-16', 'Z-17', 'Z-15'], avZones: ['Z-06', 'Z-07', 'Z-08'], boardZones: ['Z-07', 'Z-08', 'Z-12'], teamZones: ['Z-10', 'Z-11'] },
  glazedZones: ['Z-03', 'Z-04', 'Z-05', 'Z-06', 'Z-07', 'Z-08', 'Z-09'],   // their single-sided partitions draw as glass
  text: { room: 2.2, sub: 1.7, dim: 1.6, title: 3.5, table: 1.8 },         // cap height on paper, mm
  /* room finishes and ceilings: provisional defaults. floor, wall, light are keys of the tables below; ceil in mm; grid = light spacing in metres */
  finish: {
    open:     { floor: 'carpet',     ceil: 2700, light: 'linear',  grid: 2.4, wall: 'paint' },
    cabin:    { floor: 'carpet',     ceil: 2700, light: 'panel',   grid: 1.8, wall: 'paint' },
    meeting:  { floor: 'carpet',     ceil: 2600, light: 'down',    grid: 1.5, wall: 'acoustic', cove: true, over: true },
    cafe:     { floor: 'vitrified',  ceil: 2800, light: 'pendant', grid: 1.8, wall: 'tile' },
    service:  { floor: 'vinyl',      ceil: 2400, light: 'panel',   grid: 1.8, wall: 'enamel' },
    wet:      { floor: 'antiskid',   ceil: 2400, light: 'down',    grid: 1.2, wall: 'tile' },
    corridor: { floor: 'vinyl',      ceil: 2400, light: 'down',    grid: 2.4 },
    server:   { floor: 'access' },
    elec:     { floor: 'antistatic' },
    deck:     { floor: 'decking' },                          // roof terrace: open to the sky, so no ceiling, lights or wall finish
    paved:    { floor: 'paver' },
    planted:  { floor: 'planting',   ceil: 2700, light: 'down',    grid: 2.4, wall: 'paint' }
  },
  finishByRole: { deck: 'deck', pergola: 'deck', maintenance: 'paved', mep: 'paved', landscape: 'planted' },   // areas without a zone number
  finishByCore: { wash: 'wet', server: 'server', elec: 'elec' },
  finishByZone: { 'Z-01':'open','Z-02':'open','Z-10':'open','Z-11':'open','Z-15':'open','Z-16':'open','Z-17':'open','Z-18':'open',
    'Z-03':'cabin','Z-04':'cabin','Z-05':'cabin','Z-06':'meeting','Z-07':'meeting','Z-08':'meeting','Z-09':'meeting','Z-12':'meeting',
    'Z-13':'cafe','Z-14':'cafe','Z-19':'service','Z-20':'service','Z-21':'cabin','Z-22':'open' },
  /* floor materials. hatch: lines at angle a, spaced s metres (real joints) or mm on paper */
  floors: {
    carpet:     { n: 'Carpet tile',            hatch: [{ a: 45, mm: 2.2 }] },
    laminate:   { n: 'Laminated flooring',     hatch: [{ a: 0, mm: 1.6, dash: '24 4' }] },
    vitrified:  { n: 'Vitrified tile',         hatch: [{ a: 0, s: 0.6 }, { a: 90, s: 0.6 }] },
    antiskid:   { n: 'Anti-skid tile',         hatch: [{ a: 0, s: 0.3 }, { a: 90, s: 0.3 }] },
    vinyl:      { n: 'Vinyl flooring',         hatch: [{ a: 0, mm: 2.4, dash: '16 8' }] },
    terrazzo:   { n: 'Terrazzo',               hatch: [{ a: 45, mm: 1.8 }, { a: 135, mm: 1.8 }] },
    quartz:     { n: 'Quartz slab',            hatch: [{ a: 30, mm: 2.2 }, { a: 90, mm: 2.2, dash: '6 6' }] },
    access:     { n: 'Raised access floor',    hatch: [{ a: 0, s: 0.6 }, { a: 90, s: 0.6 }, { a: 45, s: 0.42426 }] },
    antistatic: { n: 'Anti-static vinyl',      hatch: [{ a: 0, mm: 1.8, dash: '8 8' }, { a: 90, mm: 1.8, dash: '8 8' }] },
    decking:    { n: 'Deck boards',            hatch: [{ a: 0, s: 0.15 }] },
    paver:      { n: 'Outdoor paver',          hatch: [{ a: 0, s: 0.6 }, { a: 90, s: 0.6 }] },
    planting:   { n: 'Planting',               hatch: [{ a: 60, mm: 2.6, dash: '3 6' }, { a: 120, mm: 2.6, dash: '3 6' }] }
  },
  wallFinishes: {
    paint:     { n: 'Paint',                 code: 'WF1', color: '#8c8c8c', aci: 8 },
    enamel:    { n: 'Washable paint',        code: 'WF2', color: '#3b3b3b', aci: 7 },
    acoustic:  { n: 'Acoustic fabric panel', code: 'WF3', color: '#2b6fd0', aci: 5 },
    tile:      { n: 'Ceramic wall tile',     code: 'WF4', color: '#159a9a', aci: 4 },
    veneer:    { n: 'Timber veneer',         code: 'WF5', color: '#b0692a', aci: 32 },
    laminate:  { n: 'Laminate panel',        code: 'WF6', color: '#d08a00', aci: 40 },
    wallpaper: { n: 'Wallpaper',             code: 'WF7', color: '#8a3fb0', aci: 200 },
    writable:  { n: 'Writable glass',        code: 'WF8', color: '#2f9e44', aci: 3 }
  },
  lights: { linear: 1, panel: 1, down: 1, pendant: 1, profile: 1 },
  /* ceiling services: spacing in metres, area per grille in m2, cove step in mm (the reference shows 100-250). Codes are the planner's own */
  ceiling: { sprinkler: 3.6, supplyArea: 16, returnArea: 32, coveInset: 0.45, coveStep: 150, items: {
    linear: ['Suspended linear light 1200', 'L1'], panel: ['Recessed panel light 600 x 600', 'L2'], down: ['Recessed downlight', 'L3'], pendant: ['Decorative pendant', 'L4'], profile: ['Suspended profile over table', 'L5'], cove: ['Cove light', 'L6'],
    sprinkler: ['Sprinkler', 'SP'], supply: ['Supply air grille', 'SA'], 'return': ['Return air grille', 'RA'], 'switch': ['Switch point', 'SW'] } },
  /* desk planning */
  desk: { w: 1.2, d: 0.6, chair: 0.75, aisle: 1.2, minAisle: 1.0, maxRun: 8, cross: 1.2, margin: 0.3 }
};
