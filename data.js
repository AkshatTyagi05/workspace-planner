/* ============================================================
   Workspace Planner — reference data
   Zones & products: from Workspace_Furniture_Requirements_Matrix.xlsx
   Benchmarks: indicative ranges compiled from public industry
   guidance (BCO, JLL, CBRE, Cushman & Wakefield, Knight Frank,
   ANSI/BIFMA, EN 527/1335, WELL). Validate locally before use.
   ============================================================ */

const CATS = {
  'Core Work & Focus':              { c: '#DCEBFF', s: '#3B6FB6', aci: 5 },
  'Leadership & Private Offices':   { c: '#E8DFFF', s: '#6B4FBB', aci: 6 },
  'Formal Meeting & Conferencing':  { c: '#FFE6C4', s: '#C27A1A', aci: 30 },
  'Informal Collaboration & Agile': { c: '#D5F3E2', s: '#2E8B57', aci: 3 },
  'Training & Flexible Events':     { c: '#FFF2B8', s: '#A68A00', aci: 2 },
  'Hospitality, Dining & Social':   { c: '#FFDADA', s: '#C0392B', aci: 1 },
  'Front-of-House & Support':       { c: '#D9EEF2', s: '#2B7A8C', aci: 4 },
  'Wellbeing & Recreation':         { c: '#F6DCEF', s: '#A23B84', aci: 212 }
};

// kind: desk | room (enclosed) | open ; split: can be broken across bands ; flex: may shrink to fit
const ZONES = [
  { id:'Z-01', cat:'Core Work & Focus', name:'Open Plan Office', short:'Open Office', kind:'desk', inc:'Open Plan Office',
    prod:['Modular Desking Systems (Linear / 120° / Benching)','Ergonomic Task Chairs','Mobile 3-Drawer Pedestals','Desk-Mounted Acoustic Screens & Partitions'],
    spec:'1200–1500 mm W per seat; integrated cable raceways & flip-top power boxes; high/mid-back mesh chairs with lumbar & 3D/4D arms; PET acoustic panels.' },
  { id:'Z-02', cat:'Core Work & Focus', name:'Focus Room & Acoustic Pods', short:'Focus Pods', kind:'open', inc:'Focus Room + Phone Booths / Acoustic Pods',
    prod:['1-Seater Phone Booths & 2-Seater Acoustic Pods','Compact Focus Desks / Height-Adjustable Sit-Stand Desks','Ergonomic Task Chairs / High-Back Wingback Acoustic Chairs'],
    spec:'1200–1400 mm desk width; built-in pod ventilation, LED lighting, and power/USB modules; acoustic NRC >= 0.75.' },
  { id:'Z-03', cat:'Leadership & Private Offices', name:'Executive / CXO Cabins', short:'CXO Cabin', kind:'room', inc:'Executive / CXO Cabins',
    prod:['Executive Main Desk with Side Credenza / Return','High-Back Executive Leather/Upholstered Chair','Visitor Chairs (2 Nos.)','In-Cabin 4–6 Seater Discussion Table or Lounge Sofa Set','Full-Height Lockable Back Credenza / Wardrobe'],
    spec:'2000–2400 mm main desk in veneer, PU, or solid surface finish; concealed wire management; soft-close lockable storage.' },
  { id:'Z-04', cat:'Leadership & Private Offices', name:'Director / VP Cabins & Cubicles', short:'Director Cabin', kind:'room', inc:'Director / VP Cabins + Director Cubicles',
    prod:['L-Shaped or Rectangular Manager Desk with Side Runner','Modular Glass / Laminate Partition Systems (for Cubicles)','High-Back Ergonomic Chair + 2 Visitor Chairs','Medium-Height Lockable Storage Cabinets'],
    spec:'1600–1800 mm desk width; 1500–1800 mm partition height for semi-private cubicles; integrated power/data grommets.' },
  { id:'Z-05', cat:'Leadership & Private Offices', name:'Private Cabin (Manager / Team Lead)', short:'Manager Cabin', kind:'room', inc:'Private Cabin',
    prod:['Compact Rectangular or L-Shaped Desk','Mid/High-Back Ergonomic Task Chair','Visitor Chairs (1–2 Nos.)','Mobile Pedestal & Low-Height File Cabinet'],
    spec:'1500–1600 mm desk width; PLPB/laminate finish with 2 mm PVC edge banding; under-desk cable tray.' },
  { id:'Z-06', cat:'Formal Meeting & Conferencing', name:'Board Room', short:'Board Room', kind:'room', inc:'Board Room', seats:true,
    prod:['Large Statement Boardroom Table (12–20+ Seater)','High-Back Executive Conference Chairs','Matching Sideboard / Catering & AV Credenza'],
    spec:'Boat-shaped, racetrack, or rectangular table (3600–6000+ mm L); veneer/stone/glass top; motorized pop-up AV/power cubbies & under-table wire troughs.' },
  { id:'Z-07', cat:'Formal Meeting & Conferencing', name:'Conference & Telepresence Room', short:'Conference', kind:'room', inc:'Conference Room + Telepresence Room', seats:true,
    prod:['Rectangular, U-Shaped, or Angled V-Shaped AV Tables','Mid-Back Ergonomic Swivel Conference Chairs','AV Equipment Rack / Credenza & Mobile Whiteboards'],
    spec:'V-shaped/trapezoidal table geometry in Telepresence rooms for optimal camera sightlines; integrated HDMI/USB-C/LAN table ports.' },
  { id:'Z-08', cat:'Formal Meeting & Conferencing', name:'Meeting Room (4–8 Seater)', short:'Meeting Room', kind:'room', inc:'Meeting Room', seats:true,
    prod:['Compact Round, Boat-Shaped, or Rectangular Meeting Table','Mid-Back Meeting Chairs (Cantilever or 4/5-Star Base)'],
    spec:'1200 mm Dia round (4 pax) or 2400×1200 mm rectangular (8 pax); central cable grommet / flip-top power box.' },
  { id:'Z-09', cat:'Formal Meeting & Conferencing', name:'Interview Room', short:'Interview', kind:'room', inc:'Interview Room', seats:true,
    prod:['Small Round Discussion Table or Compact Desk','Upholstered Visitor / Mid-Back Chairs (3–4 Nos.)'],
    spec:'900–1050 mm Dia round table or 1200×750 mm desk; non-intimidating residential-commercial crossover styling.' },
  { id:'Z-10', cat:'Informal Collaboration & Agile', name:'Collaboration Area & Huddle Space', short:'Collaboration', kind:'open', flex:true, inc:'Collaboration Area + Huddle Space + Agile/Scrum Zone',
    prod:['High-Top Standing Huddle Tables with Footrests','Low Collaborative Media Tables with Monitor Mounts','Barstools, Tiered Bleacher Seating & High-Back Acoustic Booths','Mobile Writable Whiteboards / Glass Boards & Pin-Up Walls'],
    spec:'1050 mm standing table height; writable magnetic surfaces; lightweight stackable stools for sprint/scrum stand-ups.' },
  { id:'Z-11', cat:'Informal Collaboration & Agile', name:'Work Lounge', short:'Work Lounge', kind:'open', flex:true, inc:'Work Lounge',
    prod:['Modular Sectional Sofas & Deep Lounge Armchairs','High-Back Acoustic Privacy Sofas','Laptop-Height Pull-Up C-Tables & Ottoman Poufs'],
    spec:'Integrated AC/USB power modules in sofa bases/ottomans; C-table height 620–650 mm for ergonomic laptop use.' },
  { id:'Z-12', cat:'Training & Flexible Events', name:'Training & Multipurpose Room', short:'Training', kind:'room', inc:'Training Room + Multipurpose Room', seats:true,
    prod:['Flip-Top Nesting Tables on Lockable Castors','Stackable / Nesting Training Chairs (with Optional Writing Tablets)','Height-Adjustable Mobile Lectern / Podium & Chair Trolley'],
    spec:'Quick-release tilt mechanism with modesty panels & daisy-chain power links for rapid reconfiguration (classroom, U-shape, town-hall).' },
  { id:'Z-13', cat:'Hospitality, Dining & Social', name:'Cafeteria & Work Café', short:'Cafeteria', kind:'open', flex:true, split:true, inc:'Cafeteria + Work Café', seats:true,
    prod:['HPL / Compact-Laminate Dining Tables (2, 4 & 6-Seaters)','Communal High-Top Dining Counters & Barstools','Molded Polypropylene / Metal-Frame Café Chairs','Upholstered Booth / Banquette Seating (with Power in Work Café)','Waste / Tray Sorting Stations & Condiment Counters'],
    spec:'Moisture/stain-resistant 12–18 mm compact laminate or HPL tops; heavy-duty powder-coated MS frames; integrated power strips in Work Café booths.' },
  { id:'Z-14', cat:'Hospitality, Dining & Social', name:'Pantry & Tuck Shop', short:'Pantry', kind:'room', inc:'Pantry + Tuck Shop',
    prod:['Back-Bar Cabinetry & Corian/Stone Service Counters','Display Shelving Racks & Point-of-Sale (POS) Counter','Compact Standing Bistro Tables'],
    spec:'Under-counter storage for coffee machines, microwaves & dispensers; easy-sanitize quartz/solid-surface tops.' },
  { id:'Z-15', cat:'Hospitality, Dining & Social', name:'Breakout & Lounge Area', short:'Breakout', kind:'open', flex:true, inc:'Breakout Area + Lounge Area',
    prod:['Modular Sofas, Accent Lounge Chairs & Swing Chairs','Bean Bags / Soft Poufs','Nesting Coffee Tables, Side Tables & Casual High-Top Counters'],
    spec:'Commercial-grade stain-resistant upholstery (Martindale >= 50,000 rubs); flexible lightweight pieces.' },
  { id:'Z-16', cat:'Front-of-House & Support', name:'Reception', short:'Reception', kind:'open', inc:'Reception',
    prod:['Modular / Custom Reception Desk with Transaction Top','High-Back Ergonomic Receptionist Task Chair'],
    spec:'1050–1100 mm transaction counter height + 750 mm ADA-accessible lower desk section; concealed CPU/cable routing & front branding panel.' },
  { id:'Z-17', cat:'Front-of-House & Support', name:'Waiting Area', short:'Waiting', kind:'open', inc:'Waiting Area', seats:true,
    prod:['2-Seater / 3-Seater Upholstered Sofas & Lounge Armchairs','Beam Seating (for High-Footfall Lobbies)','Center Coffee Tables, End Tables & Magazine Racks'],
    spec:'Durable commercial upholstery or PU leatherette; heavy-duty metal or solid wood legs.' },
  { id:'Z-18', cat:'Front-of-House & Support', name:'Frisking Area / Security Check', short:'Security', kind:'open', inc:'Frisking Area',
    prod:['Compact Security Guard Podium / Desk','Baggage Inspection Table','Lockable Key Cabinet & Visitor Badge Organizer'],
    spec:'Stainless steel or heavy-duty HPL top on baggage table; compact footprint near entry turnstiles.' },
  { id:'Z-19', cat:'Front-of-House & Support', name:'Store Room, Print Hub & IT Room', short:'Store/Print/IT', kind:'room', inc:'Store Room + Reprographics/Print Hub + Server/IT Room',
    prod:['Heavy-Duty Slotted-Angle Steel Racks & Mobile Compactors','Lockable Steel / Laminate Almirahs','Counter-Height Print Station Credenza with Sorting Pigeonholes','Open-Frame Server Racks & Antistatic Technician Workbench'],
    spec:'150–250 kg UDL capacity per shelving level; perforated lockable IT cabinets; counter-height printer worktop (900 mm H).' },
  { id:'Z-20', cat:'Front-of-House & Support', name:'Locker & Mudroom Zone', short:'Lockers', kind:'open', split:true, inc:'Locker & Mudroom Zone', seats:true, seatLabel:'lockers',
    prod:['Smart RFID / Digital Day-Use Personal Lockers','Bench Seating & Coat / Umbrella Stands'],
    spec:'CRCA steel or compact laminate carcass with ventilated doors and digital/RFID locks for hybrid staff.' },
  { id:'Z-21', cat:'Wellbeing & Recreation', name:"Wellness Area (Medical / Mother's / Nap)", short:'Wellness', kind:'room', inc:'Wellness Area',
    prod:["Medical Examination Bed / Couch & Lockable Medicine Cabinet","Doctor's Desk & 2 Chairs","Upholstered Recliner / Glider Chair & Side Table (Mother's Room)",'Zero-Gravity Nap Recliners / Sleep Pods & Privacy Screens'],
    spec:'Antimicrobial/wipe-clean vinyl for medical couch; lockable privacy partitions and dedicated mini-fridge cabinet for lactation room.' },
  { id:'Z-22', cat:'Wellbeing & Recreation', name:'Recreation Area', short:'Recreation', kind:'room', inc:'Recreation Area',
    prod:['Indoor Game Tables (Table Tennis / Foosball / Pool)','Gaming Chairs & Media/TV Console','Stepped Stadium Seating & Wall-Mounted Equipment Racks'],
    spec:'Reinforced frames for high-impact recreational use; acoustic wall treatment to contain noise.' }
];

// Furniture symbols used in the generated layout -> product line (from the matrix) + CAD layer group
const FURN = {
  desk:      { n:'Modular Desking System (Linear/Benching)', g:'F-WORKSTATION' },
  task:      { n:'Ergonomic Task Chair (mesh, 3D/4D arms)', g:'F-SEATING' },
  ped:       { n:'Mobile 3-Drawer Pedestal', g:'F-STORAGE' },
  screen:    { n:'Desk-Mounted Acoustic Screen (PET)', g:'F-WORKSTATION' },
  pod1:      { n:'1-Seater Phone Booth', g:'F-PODS' },
  pod2:      { n:'2-Seater Acoustic Pod', g:'F-PODS' },
  xdesk:     { n:'Executive Desk 2100 with Side Return', g:'F-WORKSTATION' },
  xchair:    { n:'High-Back Executive Chair', g:'F-SEATING' },
  vchair:    { n:'Visitor Chair', g:'F-SEATING' },
  cred:      { n:'Full-Height Lockable Credenza / Wardrobe', g:'F-STORAGE' },
  disc:      { n:'Round Discussion Table Dia 1200', g:'F-TABLES' },
  xsofa:     { n:'In-Cabin Lounge Sofa Set', g:'F-SOFT' },
  ddesk:     { n:'Manager Desk L-Shaped 1600 with Side Runner', g:'F-WORKSTATION' },
  hchair:    { n:'High-Back Ergonomic Chair', g:'F-SEATING' },
  mstore:    { n:'Medium-Height Lockable Storage Cabinet', g:'F-STORAGE' },
  mdesk:     { n:'Compact Desk 1500 (Laminate)', g:'F-WORKSTATION' },
  mchair2:   { n:'Mid/High-Back Ergonomic Task Chair', g:'F-SEATING' },
  lowfile:   { n:'Low-Height File Cabinet', g:'F-STORAGE' },
  btable:    { n:'Boardroom Table (racetrack)', g:'F-TABLES' },
  bchair:    { n:'High-Back Executive Conference Chair', g:'F-SEATING' },
  side:      { n:'Sideboard / Catering & AV Credenza', g:'F-STORAGE' },
  ctable:    { n:'Conference Table with AV/Data Ports', g:'F-TABLES' },
  cchair:    { n:'Mid-Back Swivel Conference Chair', g:'F-SEATING' },
  av:        { n:'AV Equipment Rack / Credenza', g:'F-STORAGE' },
  wb:        { n:'Mobile Writable Whiteboard', g:'F-EQUIP' },
  mtable:    { n:'Meeting Table (Round 1200 / Rect 2400x1200)', g:'F-TABLES' },
  mchair:    { n:'Mid-Back Meeting Chair', g:'F-SEATING' },
  itable:    { n:'Round Discussion Table Dia 1000', g:'F-TABLES' },
  uchair:    { n:'Upholstered Visitor Chair', g:'F-SEATING' },
  htable:    { n:'High-Top Huddle Table 1050H', g:'F-TABLES' },
  stool:     { n:'Barstool', g:'F-SEATING' },
  media:     { n:'Low Collaborative Media Table with Monitor Mount', g:'F-TABLES' },
  sofa:      { n:'Modular Sectional Sofa', g:'F-SOFT' },
  psofa:     { n:'High-Back Acoustic Privacy Sofa', g:'F-SOFT' },
  arm:       { n:'Lounge Armchair', g:'F-SOFT' },
  ctab:      { n:'Coffee / C-Table', g:'F-TABLES' },
  pouf:      { n:'Ottoman Pouf', g:'F-SOFT' },
  bean:      { n:'Bean Bag', g:'F-SOFT' },
  ntable:    { n:'Flip-Top Nesting Table 1500x600', g:'F-TABLES' },
  tchair:    { n:'Stackable Training Chair', g:'F-SEATING' },
  lectern:   { n:'Mobile Lectern / Podium', g:'F-EQUIP' },
  dtable:    { n:'HPL Dining Table 4-Seater', g:'F-TABLES' },
  cafechair: { n:'Cafe Chair (PP / Metal Frame)', g:'F-SEATING' },
  counter:   { n:'Communal High-Top Dining Counter', g:'F-TABLES' },
  pcounter:  { n:'Back-Bar Cabinetry & Service Counter', g:'F-STORAGE' },
  bistro:    { n:'Standing Bistro Table', g:'F-TABLES' },
  rdesk:     { n:'Reception Desk with Transaction Top', g:'F-WORKSTATION' },
  rchair:    { n:'High-Back Receptionist Task Chair', g:'F-SEATING' },
  wsofa:     { n:'3-Seater Upholstered Waiting Sofa', g:'F-SOFT' },
  podium:    { n:'Security Guard Podium', g:'F-EQUIP' },
  bag:       { n:'Baggage Inspection Table', g:'F-TABLES' },
  keycab:    { n:'Lockable Key Cabinet & Badge Organizer', g:'F-STORAGE' },
  rack:      { n:'Slotted-Angle Steel Rack', g:'F-STORAGE' },
  almirah:   { n:'Lockable Steel Almirah', g:'F-STORAGE' },
  printc:    { n:'Print Station Credenza (900H)', g:'F-STORAGE' },
  srack:     { n:'Open-Frame Server Rack', g:'F-EQUIP' },
  wbench:    { n:'Antistatic Technician Workbench', g:'F-TABLES' },
  locker:    { n:'Smart RFID Locker Column (4 tiers)', g:'F-STORAGE' },
  lbench:    { n:'Locker Bench Seating', g:'F-SEATING' },
  bed:       { n:'Medical Examination Couch', g:'F-EQUIP' },
  medcab:    { n:'Lockable Medicine Cabinet', g:'F-STORAGE' },
  docdesk:   { n:"Doctor's Desk", g:'F-WORKSTATION' },
  recliner:  { n:'Recliner / Glider Chair', g:'F-SOFT' },
  tt:        { n:'Table Tennis Table', g:'F-EQUIP' },
  foos:      { n:'Foosball Table', g:'F-EQUIP' },
  tvc:       { n:'Media / TV Console', g:'F-STORAGE' },
  gchair:    { n:'Gaming Chair', g:'F-SEATING' },
  // room templates (planning/rooms.js)
  tv:        { n:'Wall-Mounted Display', g:'F-EQUIP' },
  shelf:     { n:'Phone Booth Worktop Shelf', g:'F-TABLES' },
  runner:    { n:'Side Return of L-Shaped Desk', g:'F-WORKSTATION' },
  // ground-floor arrival and roof (floors.js)
  backdrop:  { n:'Reception Feature Backdrop Wall', g:'F-EQUIP' },
  turnstile: { n:'Access-Control Turnstile', g:'F-EQUIP' },
  planter:   { n:'Planter Box', g:'F-EQUIP' },
  gbench:    { n:'Landscape Bench', g:'F-SOFT' },
  hvac:      { n:'HVAC Outdoor Unit', g:'F-EQUIP' },
  // items added by hand on the Layout tab (detail/ui.js)
  tread:     { n:'Treadmill', g:'F-EQUIP' },
  cycle:     { n:'Exercise Cycle', g:'F-EQUIP' },
  servery:   { n:'Servery Counter with Equipment', g:'F-EQUIP' },
  fridge:    { n:'Refrigerator', g:'F-EQUIP' },
  vending:   { n:'Vending Machine', g:'F-EQUIP' },
  bbench:    { n:'Cafe Booth Bench 2-Seater', g:'F-SOFT' },
  booth:     { n:'Cafe Booth with Table 4-Seater', g:'F-SOFT' },
  csofa:     { n:'Curved Lounge Sofa', g:'F-SOFT' },
  wc:        { n:'WC Suite', g:'F-EQUIP' },
  basin:     { n:'Wash Basin', g:'F-EQUIP' }
};

const STYLES = {
  traditional: { label:'Traditional', sub:'Assigned desks', sharing:1.0,  focusPer:30, meetPer:25, confPer:75, collab:0.4, lounge:0.15, cafe:0.25,
    desc:'Everyone has a dedicated desk. Fewer, larger meeting rooms; limited collaboration settings.' },
  hybrid:      { label:'Hybrid', sub:'2–3 office days/week', sharing:0.75, focusPer:15, meetPer:15, confPer:60, collab:0.9, lounge:0.35, cafe:0.30,
    desc:'Shared desks for part-time attendance; more meeting rooms, booths and lockers.' },
  abw:         { label:'Activity-Based', sub:'Choose-your-setting', sharing:0.7,  focusPer:10, meetPer:12, confPer:50, collab:1.2, lounge:0.5,  cafe:0.35,
    desc:'No owned desks; a menu of focus, collaboration and social settings.' },
  agile:       { label:'Agile / Team', sub:'Squads & sprints', sharing:0.85, focusPer:12, meetPer:10, confPer:50, collab:1.6, lounge:0.5,  cafe:0.35,
    desc:'Team neighbourhoods with scrum walls, huddles and project rooms.' }
};

// Usable (carpet / NIA) area per person — indicative ranges in m²
const BENCH = [
  { id:'IN-IT',   name:'India — IT/ITeS & GCC',        lo:5.5, typ:6.5, hi:7.5, desk:[1.2,0.7] },
  { id:'IN-CORP', name:'India — Corporate / BFSI',     lo:7.5, typ:8.5, hi:10,  desk:[1.35,0.6] },
  { id:'SEA',     name:'China & South-East Asia',      lo:8,   typ:9.5, hi:11,  desk:[1.4,0.7] },
  { id:'SG-HK',   name:'Singapore / Hong Kong',        lo:8,   typ:9,   hi:10.5,desk:[1.4,0.7] },
  { id:'ME',      name:'Middle East (UAE / KSA)',      lo:10,  typ:12,  hi:14,  desk:[1.5,0.75] },
  { id:'UK',      name:'United Kingdom (BCO)',         lo:8,   typ:10,  hi:13,  desk:[1.6,0.8] },
  { id:'EU',      name:'Continental Europe',           lo:11,  typ:13,  hi:16,  desk:[1.6,0.8] },
  { id:'ANZ',     name:'Australia / New Zealand',      lo:10,  typ:12,  hi:14,  desk:[1.5,0.75] },
  { id:'NA',      name:'North America',                lo:13,  typ:15,  hi:19,  desk:[1.5,0.75] }
];

const PRACTICES = [
  ['Usable area per person', 'India 5.5–10 m² · UK 8–13 m² · EU 11–16 m² · N. America 13–19 m²', 'Region & sector dependent; see chart'],
  ['Desk-sharing ratio (hybrid)', '0.6 – 0.8 desks per employee', 'Size to peak-day attendance + 10–15% buffer'],
  ['Enclosed meeting rooms', '1 per 10–15 people (hybrid) · 1 per 20–25 (traditional)', 'Mostly 4–6 seaters; ~70% of meetings have ≤4 people'],
  ['Focus / phone booths', '1 per 10–20 people', 'NRC ≥ 0.75; ventilation & power built-in'],
  ['Collaboration : focus space', '40:60 (traditional) → 60:40 (agile)', 'Share of non-circulation area'],
  ['Café / dining seats', '25–35% of headcount', '1.4–1.6 m² per seat'],
  ['Circulation allowance', '25–40% of net program', 'Primary aisles + secondary aisles'],
  ['Primary aisle / corridor', '≥ 1500 mm clear', 'Secondary aisles ≥ 1050–1200 mm'],
  ['Accessibility', '≥ 915 mm clear path; 1525 mm turning circle', 'ADA / ISO 21542 / NBC India'],
  ['Workstation size', '1200×600 (India/APAC) → 1600×800 (EU/UK)', 'EN 527 / BIFMA desk standards'],
  ['Daylight & views', 'Desks within 6–8 m of glazing', 'Place enclosed rooms toward the core'],
  ['Lockers', '1 per employee without an assigned desk', 'RFID / app-based day-use lockers'],
  ['Wellness / mothers room', '1 per 100–150 people', 'India Maternity Benefit Act (creche 50+), US PUMP Act'],
  ['Meeting-room acoustics', 'RT60 0.4–0.6 s; STC/Rw ≥ 40–45 dB', 'Partitions to slab or acoustic ceiling'],
  ['Floor-plate efficiency', 'Usable ÷ gross floor area ≈ 80–88%', 'Core, shafts, columns and plant rooms are deducted'],
  ['Structural grid', '7.5–9.0 m column spacing typical', 'Plan desk clusters and rooms around the grid']
];

/* Non-usable exclusion areas (deducted from usable area, kept clear by the layout) */
const EXCL = {
  core:   { n: 'Building core (combined)',      s: 'CORE',   c: '#E3E6EA', k: '#5E6B7A', aci: 8 },
  lift:   { n: 'Lifts / lift shafts',           s: 'LIFTS',  c: '#E4E0EF', k: '#5F4F8C', aci: 6 },
  lobby:  { n: 'Lift lobby',                    s: 'LIFT LOBBY', c: '#EFECF6', k: '#5F4F8C', aci: 6 },
  stair:  { n: 'Staircase / fire escape',       s: 'STAIR',  c: '#F3E3D3', k: '#9C5B2E', aci: 30 },
  wash:   { n: 'Washrooms / toilets',           s: 'WC',     c: '#DCEEF1', k: '#2C7A86', aci: 4 },
  shaft:  { n: 'Services shaft / duct',         s: 'SHAFT',  c: '#E2E2E2', k: '#555555', aci: 8 },
  elec:   { n: 'Electrical / UPS room',         s: 'ELEC',   c: '#FBE8C8', k: '#A0711B', aci: 2 },
  server: { n: 'Server / hub room (critical)',  s: 'SERVER', c: '#F8DAD7', k: '#B03A2E', aci: 1 },
  ahu:    { n: 'AHU / plant room',              s: 'AHU',    c: '#E2EBD9', k: '#5B7F3A', aci: 3 },
  fire:   { n: 'Fire control / refuge area',    s: 'REFUGE', c: '#FADBD8', k: '#C0392B', aci: 1 },
  other:  { n: 'Other exclusion',               s: 'EXCL',   c: '#ECECEC', k: '#666666', aci: 8 }
};
const COL_MATERIALS = ['RCC', 'Steel', 'Composite'];
const COL_PLACE = { grid: 'Grid', perim: 'Perimeter', coords: 'Coordinates', manual: 'Click on plan', count: 'Qty only' };

/* ============================================================
   Architectural layer reference data (additive — read by arch.js)
   ============================================================ */

/* Code & ergonomic presets. Lengths in metres. 'lenient' is the default so
   legacy projects keep loading without new hard errors. NBC values are
   indicative planning defaults modelled on NBC India 2016 Part 4 — verify
   against the edition and local bye-laws that apply to the project. */
const CODE_PRESETS = {
  off:      { label: 'Off — geometry checks only', corrMin: 0.6, corrPref: 0, doorMin: 0.6, exitDoorMin: 0.6, mainDoorMin: 0.6,
              travelMax: null, travelWarn: null, sprinklerFactor: 1, minExits: 0, pullBack: 0.6, tableClear: 0.6, railMin: 0, balconyMinDepth: 0.6,
              twoDoorSeats: 9999, outswingAssembly: false },
  lenient:  { label: 'Lenient (default)', corrMin: 0.9, corrPref: 1.2, doorMin: 0.8, exitDoorMin: 0.9, mainDoorMin: 0.9,
              travelMax: null, travelWarn: 45, sprinklerFactor: 1, minExits: 1, pullBack: 0.75, tableClear: 0.75, railMin: 1.0, balconyMinDepth: 1.0,
              twoDoorSeats: 50, outswingAssembly: false },
  'nbc-business':    { label: 'NBC-style — Business (indicative)', corrMin: 1.5, corrPref: 1.8, doorMin: 0.9, exitDoorMin: 1.0, mainDoorMin: 1.0,
              travelMax: 30, travelWarn: null, sprinklerFactor: 1.5, minExits: 2, pullBack: 1.0, tableClear: 1.0, railMin: 1.0, balconyMinDepth: 1.2,
              twoDoorSeats: 50, outswingAssembly: true },
  'nbc-residential': { label: 'NBC-style — Residential dwelling (indicative)', corrMin: 1.0, corrPref: 1.2, doorMin: 0.8, exitDoorMin: 0.9, mainDoorMin: 0.9,
              travelMax: 22.5, travelWarn: null, sprinklerFactor: 1.5, minExits: 1, pullBack: 0.75, tableClear: 0.75, railMin: 1.0, balconyMinDepth: 1.0,
              twoDoorSeats: 9999, outswingAssembly: false }
};

/* Entrance styles. Lengths in metres. width = clear opening, depth = threshold depth: the landing kept clear inside
   the door, or the depth of the vestibule / recess when the style builds one (foyer: 'vestibule' | 'recess'). */
const ENTRANCE_STYLES = {
  single_swing:       { label: 'Single swing door', leaves: 1, width: 1.1, depth: 1.5, min: 0.8, max: 1.3, swing: 'out' },
  double_leaf:        { label: 'Double-leaf door', leaves: 2, width: 1.8, depth: 1.5, min: 1.2, max: 3.0, swing: 'out' },
  foyer_vestibule:    { label: 'Foyer vestibule (two door lines)', leaves: 2, width: 1.8, depth: 2.4, min: 1.2, max: 3.0, minDepth: 2.1, swing: 'out', foyer: 'vestibule' },
  recessed_portal:    { label: 'Recessed portal', leaves: 2, width: 1.8, depth: 1.2, min: 1.0, max: 3.0, minDepth: 0.9, swing: 'out', foyer: 'recess' },
  sliding_glass:      { label: 'Sliding glass doors', leaves: 2, width: 2.4, depth: 1.5, min: 1.2, max: 4.0, swing: 'slide' },
  dual_entry_service: { label: 'Main door + service door', leaves: 2, width: 1.8, depth: 1.5, min: 1.2, max: 3.0, swing: 'out', service: 1.0 },
  grand_commercial:   { label: 'Grand entrance (canopy + sidelights)', leaves: 2, width: 2.4, depth: 1.8, min: 1.8, max: 3.6, swing: 'out', ground: true }
};
/* The styles on offer for a floor: the grand entrance belongs to the ground floor */
const entranceStylesFor = kind => Object.fromEntries(Object.entries(ENTRANCE_STYLES).filter(([, s]) => !s.ground || kind === 'ground'));
/* Bill of quantities heading for furniture outside the 22 matrix zones */
const BOQ_OTHER = { name: 'Entrance, landscape & roof', spec: '' };
/* Where each layout option puts its entrance, relative to the entrance set in Step 1 (the "front"). */
const ENTRANCE_ANCHORS = {
  front:     'Front (as set in Step 1)', corner: 'Front corner', offset: 'Side wall, offset', daylight: 'Daylight side (right / east)', opposite: 'Opposite wall, same axis',
  end:       'End wall of the long axis', recessed: 'Front, recessed to one side', rear: 'Rear, secondary', service: 'Next to the service core', dual: 'Front, split main + service'
};
/* Door types for the door inspector. swing: in | out | slide | open (how the leaf moves) */
const DOOR_TYPES = {
  single_swing: { label: 'Single swing', leaves: 1 }, double_swing: { label: 'Double doors', leaves: 2 }, sliding: { label: 'Sliding', leaves: 1, slide: true },
  pocket: { label: 'Pocket (slides into the wall)', leaves: 1, slide: true, pocket: true }, fire_exit: { label: 'Fire / emergency exit', leaves: 1, fire: true }, cased_opening: { label: 'Open doorway', leaves: 1, open: true }
};

/* Deterministic layout variations generated from the same input spec.
   ring: corridor around building cores ('full' | 'access' = only faces with stairs/lobby/WC | 'none')
   spine: main corridor from the entrance into the floor; desk: overrides for deskLayout.
   anchor / style: default entrance position (ENTRANCE_ANCHORS) and style (ENTRANCE_STYLES).
   through: the spine carries on past the core · radial: links from the core ring to every facade
   cross: corridors across the long axis at these fractions · facadeLoop: loop corridor one room depth inside the facade */
/* cores: where this option puts the stairs, lifts and washrooms when they may move (S.floor.coreMode 'vary'), as clusters of
   [place, position 0…1, parts, direction]. Places: back / front / end1 / end2 = against that wall (0 and 1 are its corners), mid = inside the
   floor. Parts, in order: S stair, L lifts + lobby, W washroom, V shafts and electrical. 'balanced' always keeps them as drawn in Step 1. */
/* Shown as tiles in Step 5 → Layout options, in this order */
const ENTRANCE_SIDES = { S: 'Bottom', N: 'Top', W: 'Left', E: 'Right' };   // wall names as they read on the drawing
const OPTION_VARIANTS = ['balanced', 'density', 'collab', 'daylight', 'racetrack', 'linear', 'hub', 'perimeter', 'service', 'neighbourhood'];
const LAYOUT_VARIANTS = {
  balanced: { label: 'Balanced', anchor: 'front', style: 'double_leaf', blurb: 'Core ring + entrance spine; rooms on the facade, open plan between.', ring: 'full', spine: true, desk: {}, roomOrder: null,
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-01', 'rooms', 'Z-02', 'Z-10', 'Z-11', 'Z-20', 'Z-15', 'Z-13'] },
  density:  { label: 'High density', cores: [['end1', 0.5, 'SWLVWS']], anchor: 'opposite', style: 'double_leaf', blurb: 'Longer benching runs; corridors only where the core needs access.', ring: 'access', spine: true, desk: { cl: 6, cross: 1.2 },
              roomOrder: ['Z-08', 'Z-09', 'Z-05', 'Z-04', 'Z-03', 'Z-07', 'Z-06', 'Z-12', 'Z-21', 'Z-14', 'Z-19', 'Z-22'],
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-01', 'Z-02', 'rooms', 'Z-10', 'Z-11', 'Z-20', 'Z-15', 'Z-13'] },
  collab:   { label: 'Collaboration first', cores: [['back', 0.75, 'SLVWW'], ['front', 0, 'S']], anchor: 'offset', style: 'foyer_vestibule', blurb: 'Meeting and team spaces nearest the entrance, desks behind.', ring: 'full', spine: true, desk: {},
              roomOrder: ['Z-08', 'Z-07', 'Z-06', 'Z-09', 'Z-12', 'Z-14', 'Z-03', 'Z-04', 'Z-05', 'Z-21', 'Z-19', 'Z-22'],
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-10', 'rooms', 'Z-01', 'Z-11', 'Z-15', 'Z-13', 'Z-02', 'Z-20'] },
  daylight: { label: 'Daylight first', cores: [['back', 0, 'VSLWWS']], anchor: 'daylight', style: 'sliding_glass', blurb: 'Rooms against the core, desks along the glazing for daylight and views.', ring: 'full', spine: true, roomsInterior: true, desk: {},
              roomOrder: null, openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-01', 'Z-02', 'rooms', 'Z-10', 'Z-11', 'Z-20', 'Z-15', 'Z-13'] },
  racetrack: { label: 'Racetrack loop', cores: [['mid', 0.5, 'WLVW'], ['back', 1, 'S'], ['front', 0, 'S']], anchor: 'corner', style: 'double_leaf', blurb: 'A loop corridor around a ring of space at the core — short, legible routes to exits.', ring: 'full', ring2: 'room', spine: true, bandSort: 'core', desk: {},
              roomOrder: null, openOrder: ['Z-18', 'Z-16', 'Z-17', 'rooms', 'Z-01', 'Z-02', 'Z-10', 'Z-11', 'Z-20', 'Z-15', 'Z-13'] },
  linear:   { label: 'Linear spine', cores: [['front', 0.5, 'SWLVWS']], anchor: 'end', style: 'double_leaf', blurb: 'One main street runs the length of the floor from an end wall; teams plug in on both sides.', ring: 'access', spine: true, through: true, desk: { cl: 5 },
              roomOrder: ['Z-07', 'Z-08', 'Z-09', 'Z-03', 'Z-04', 'Z-05', 'Z-06', 'Z-12', 'Z-14', 'Z-21', 'Z-19', 'Z-22'],
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-01', 'Z-10', 'rooms', 'Z-02', 'Z-15', 'Z-11', 'Z-20', 'Z-13'] },
  hub:      { label: 'Central hub', cores: [['mid', 0.5, 'LV'], ['end1', 0.5, 'SW'], ['end2', 0.5, 'WS']], anchor: 'recessed', style: 'recessed_portal', blurb: 'Café, lounge and collaboration wrap the core; radial links lead out to quiet desks.', ring: 'full', radial: true, spine: true, bandSort: 'core', desk: {},
              roomOrder: ['Z-06', 'Z-07', 'Z-08', 'Z-14', 'Z-12', 'Z-09', 'Z-03', 'Z-04', 'Z-05', 'Z-21', 'Z-22', 'Z-19'],
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-13', 'Z-11', 'Z-10', 'Z-15', 'rooms', 'Z-01', 'Z-02', 'Z-20'] },
  perimeter: { label: 'Perimeter rooms', cores: [['mid', 0.27, 'SWL', 'across'], ['mid', 0.73, 'VWS', 'across']], anchor: 'rear', style: 'single_swing', blurb: 'Rooms line the facade off a perimeter loop; the open plan sits inside it.', ring: 'access', facadeLoop: true, spine: true, desk: { cl: 5, cross: 1.4 },
              roomOrder: ['Z-03', 'Z-04', 'Z-05', 'Z-06', 'Z-07', 'Z-08', 'Z-12', 'Z-09', 'Z-21', 'Z-22', 'Z-14', 'Z-19'],
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'rooms', 'Z-02', 'Z-01', 'Z-20', 'Z-10', 'Z-15', 'Z-11', 'Z-13'] },
  service:  { label: 'Service core', cores: [['end2', 1, 'SLWVWS']], anchor: 'service', style: 'foyer_vestibule', blurb: 'Pantry, stores, lockers and café grouped by the service core and its entrance; a cross corridor splits work from support.', ring: 'full', cross: [0.36], spine: true, desk: { cl: 3, cross: 1.3 },
              roomOrder: ['Z-14', 'Z-19', 'Z-21', 'Z-22', 'Z-12', 'Z-06', 'Z-07', 'Z-08', 'Z-09', 'Z-03', 'Z-04', 'Z-05'],
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-20', 'Z-13', 'rooms', 'Z-15', 'Z-01', 'Z-02', 'Z-10', 'Z-11'] },
  neighbourhood: { label: 'Team neighbourhoods', cores: [['back', 0.5, 'SLVW'], ['front', 0.12, 'WS']], anchor: 'dual', style: 'dual_entry_service', blurb: 'Two cross corridors divide the floor into team areas, with separate main and service doors.', ring: 'full', cross: [0.27, 0.73], spine: true, desk: { cl: 4, cross: 1.8 },
              roomOrder: ['Z-08', 'Z-05', 'Z-04', 'Z-09', 'Z-07', 'Z-03', 'Z-06', 'Z-12', 'Z-14', 'Z-19', 'Z-21', 'Z-22'],
              openOrder: ['Z-18', 'Z-16', 'Z-17', 'Z-10', 'Z-01', 'rooms', 'Z-02', 'Z-15', 'Z-11', 'Z-20', 'Z-13'] },
  legacy:   { label: 'Legacy packing (no circulation reservation)', ring: 'none', spine: false, desk: {}, roomOrder: null, openOrder: null }
};

/* Normalised from Workspace_Furniture_Requirements_Matrix.xlsx ("Consolidated Matrix" sheet) by
   normalizeRequirementsMatrix() in import.js. Importing a newer matrix (.xlsx) replaces this at runtime (S.matrix). */
const MATRIX_RULES = { source: 'Workspace_Furniture_Requirements_Matrix.xlsx', rev: 'f9b4981b', count: 22, zones: {
  'Z-01': { dims_mm: {"seatWidth":[{"min":1200,"max":1500,"open":false}]}, acoustic: null, power: {"orientation":"desk-spine","tags":["flip-top power box","cable raceway"],"data":false} },
  'Z-02': { dims_mm: {"deskWidth":[{"min":1200,"max":1400,"open":false}]}, acoustic: {"nrcMin":0.75}, power: {"orientation":"furniture-integrated","tags":["AC/USB power module","pod ventilation + power"],"data":false} },
  'Z-03': { dims_mm: {"deskWidth":[{"min":2000,"max":2400,"open":false}]}, acoustic: null, power: {"orientation":"desk-spine","tags":["concealed wiring"],"data":false} },
  'Z-04': { dims_mm: {"deskWidth":[{"min":1600,"max":1800,"open":false}],"partitionHeight":[{"min":1500,"max":1800,"open":false}]}, acoustic: null, power: {"orientation":"desk-spine","tags":["cable grommet"],"data":true} },
  'Z-05': { dims_mm: {"deskWidth":[{"min":1500,"max":1600,"open":false}]}, acoustic: null, power: {"orientation":"desk-spine","tags":["under-desk cable tray"],"data":false} },
  'Z-06': { dims_mm: {"tableLength":[{"min":3600,"max":6000,"open":true}]}, acoustic: null, power: {"orientation":"table-centre","tags":["pop-up AV/power box","under-table wire trough"],"data":false} },
  'Z-07': { dims_mm: {}, acoustic: null, power: {"orientation":"table-centre","tags":["AV/data ports"],"data":true} },
  'Z-08': { dims_mm: {"roundDia":[{"min":1200,"max":1200,"open":false,"pax":4}],"rect":[{"l":2400,"w":1200,"pax":8,"what":"table"}]}, acoustic: null, power: {"orientation":"table-centre","tags":["flip-top power box","cable grommet"],"data":false} },
  'Z-09': { dims_mm: {"roundDia":[{"min":900,"max":1050,"open":false}],"rect":[{"l":1200,"w":750,"what":"desk"}]}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-10': { dims_mm: {"height":[{"min":1050,"max":1050,"open":false}]}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-11': { dims_mm: {"height":[{"min":620,"max":650,"open":false}]}, acoustic: null, power: {"orientation":"furniture-integrated","tags":["AC/USB power module"],"data":false} },
  'Z-12': { dims_mm: {}, acoustic: null, power: {"orientation":"table-centre","tags":["daisy-chain power link"],"data":false} },
  'Z-13': { dims_mm: {}, acoustic: null, power: {"orientation":"furniture-integrated","tags":["integrated power strip"],"data":false} },
  'Z-14': { dims_mm: {}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-15': { dims_mm: {}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-16': { dims_mm: {"height":[{"min":1050,"max":1100,"open":false}],"accessibleHeight":[{"min":750,"max":750,"open":false}]}, acoustic: null, power: {"orientation":"desk-spine","tags":["concealed wiring"],"data":true} },
  'Z-17': { dims_mm: {}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-18': { dims_mm: {}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-19': { dims_mm: {"height":[{"min":900,"max":900,"open":false}]}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-20': { dims_mm: {}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-21': { dims_mm: {}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} },
  'Z-22': { dims_mm: {}, acoustic: null, power: {"orientation":"wall-perimeter","tags":[],"data":false} }
} };

/* Planning defaults keyed to the matrix zones: door leaf, functional clearances, adjacency and power/data
   points. The matrix gives footprints and power cues; these clearances and adjacencies are planning
   defaults layered on top of it, not values from the sheet. */
const ZONE_PLANNING = {
  'Z-01': { near: ['Z-02', 'Z-10', 'Z-20'], pd: { desk: 1 } },
  'Z-02': { avoid: ['Z-10', 'Z-13', 'Z-22'], pd: { pod1: 1, pod2: 1, desk: 1, shelf: 1 } },
  'Z-03': { door: 0.9, pd: { xdesk: 2 } },
  'Z-04': { door: 0.9, pd: { ddesk: 2 } },
  'Z-05': { door: 0.9, pd: { mdesk: 1 } },
  'Z-06': { door: 1.5, leaves: 2, near: ['Z-16'], pd: { btable: 2, side: 1 } },
  'Z-07': { door: 1.0, pd: { ctable: 2, av: 1 } },
  'Z-08': { door: 0.9, pd: { mtable: 1 } },
  'Z-09': { door: 0.9, near: ['Z-16'], pd: { itable: 0 } },
  'Z-10': { avoid: ['Z-02', 'Z-21'], pd: { media: 1 } },
  'Z-11': { pd: { sofa: 1, psofa: 1 } },
  'Z-12': { door: 1.5, leaves: 2, pd: { ntable: 0.5, lectern: 1 } },
  'Z-13': { near: ['Z-14'], avoid: ['Z-02', 'Z-21'], pd: { counter: 2 } },
  'Z-14': { door: 0.9, near: ['Z-13'], avoid: ['Z-19'], pd: { pcounter: 3 } },
  'Z-15': { avoid: ['Z-02'] },
  'Z-16': { entryMax: 12, near: ['Z-17'], pd: { rdesk: 2 } },
  'Z-17': { near: ['Z-16'] },
  'Z-18': { entryMax: 8, pd: { podium: 1 } },
  'Z-19': { door: 1.0, avoid: ['Z-14'], pd: { printc: 2, srack: 2 } },
  'Z-20': { entryMax: 25 },
  'Z-21': { door: 1.0, avoid: ['Z-22', 'Z-13'], pd: { docdesk: 1 } },
  'Z-22': { door: 1.0, avoid: ['Z-02', 'Z-03', 'Z-21'], pd: { tvc: 2 } }
};
