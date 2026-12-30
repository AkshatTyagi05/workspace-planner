# Design assumptions

Provisional planning values. **None is a verified site measurement, and none is a claim of code compliance.** A qualified person must check them before use.

Source: **You** = given in your design brief. **PDF** = read from a reference PDF. **Assumed** = chosen by Claude from common office practice; change freely.

## In use now
| Item | Value | Source | Where to change it |
|---|---|---|---|
| Default desk | 1200 x 700 mm | You; also in `A3 OPTUM G3_FURNITURE LAYOUTS.pdf` | Step 2, Workstation size |
| Compact / large desk | 1200 x 600 / 1400 x 700 mm | You | Step 2, Workstation size |
| Clear aisle between desk rows (chair zone not included) | 1200 mm | Upgrade prompt | `DESK_RULES.aisle` in `planning/deskfield.js` |
| Chair zone behind a desk | 750 mm | Existing app value | `DESK_RULES.chair` |
| Desks in a run before a cross aisle | at most 8 | Upgrade pack | `DESK_RULES.maxRun` |
| Cross aisle | 1200 mm | Upgrade pack | `DESK_RULES.cross` |
| Free strip at the ends of a run | 300 mm | Existing app value | `DESK_RULES.margin` |
| Gap behind desks backed onto a wall | 50 mm | Assumed | `DESK_RULES.gap` |
| Gap between a workstation and a column | 50 mm | Existing app value | `DESK_RULES.colGap` |
| Columns | dark fill, #333333 | You | `column` in `detail/standards.js` |
| Glazing | cyan | You; `A3 LAYOUTS.pdf` | `detail/standards.js` |

`DESK_RULES` applies only when dense desk runs are switched on.

### Room templates (only when switched on)
All in `planning/rooms.js`. Sizes are clear width x depth and are starting values.

| Item | Value | Source | Where to change it |
|---|---|---|---|
| Phone booth / focus room | 1.2 x 1.5 / 1.8 x 2.1 m | Upgrade prompt | `ROOM_TEMPLATES` |
| Meeting 4 / 6 / 8 / 10 seats | 2.7 x 3.0 / 3.0 x 3.6 / 3.3 x 4.5 / 3.6 x 5.4 m | Upgrade prompt | `ROOM_TEMPLATES` |
| Conference, 16 seats | 4.8 x 7.2 m | Upgrade prompt | `ROOM_TEMPLATES` |
| Manager / director / CXO cabin | 2.7 x 3.0 / 3.3 x 3.9 / 3.9 x 5.4 m | Starting values used for Phase 3 | `ROOM_TEMPLATES` |
| Clear space round meeting tables | 900 mm | Assumed | `ROOM_RULES.clear` |
| Chair spacing at a table | 600 mm | Assumed | `ROOM_RULES.pitch` |
| Room block / single row depth | 7.5 / 3.9 m | Assumed | `ROOM_RULES.block`, `row` |
| Order of meeting room sizes | 6, 4, 8, 4, 6, 10, 4, 6 seats | Assumed | `ROOM_RULES.mix` |
| Strips merged into a neighbour | under 2.4 m | Upgrade prompt | `ROOM_RULES.strip` |
| Ranking weights | 40 / 15 / 15 / 15 / 15 | Upgrade prompt | `RANK_WEIGHTS` |
| "m2 per desk" in the ranking | open-office area / desks | Assumed | `planMeasures` |
| Rooms and desks a plan must hold before its score counts | 95% of the best | Assumed | `rankPlans` |

### Walls, toilets, doors, shafts, equipment (always drawn on the Layout tab)
All in `detail/standards.js` unless noted. They change the drawing only, not the plan, areas or plain exports.

| Item | Value | Source | Where to change it |
|---|---|---|---|
| Façade mullions | equal bays nearest 1500 mm, or 1200 mm where that divides the glazing better | You | `facade.module` |
| Mullion width | 60 mm | Assumed | `facade.mullion` |
| Lightweight partition | 100 mm | You | `wall.partition`, `wall.shared` |
| Blockwork partition | 150 mm; used round pantry and store/print/IT | You; choice of rooms assumed | `block` |
| Double blockwork | 230 mm; used between board, conference, training, recreation and their neighbours | You; choice of rooms assumed | `double` |
| External wall | 230 mm | You | `wall.exterior` |
| Core walls | 150 mm for stair, lift, lobby, toilet, shaft; 230 mm for electrical, server, AHU, fire control | You (service rooms); 150 mm assumed, as no double wall is specified there | `coreWall` |
| Glazed partition | 75 mm | Assumed | `wall.glass` |
| Partition type of one room | default, lightweight, blockwork, double, glazed | Editable | Click the room: **Partition type** |
| WC, basin per person | male WC 1/25, female WC 1/15, basin 1/25 | You | `toilet.m`, `toilet.f` |
| Urinals (men) | up to 6: 0; 20: 1; 45: 2; 70: 3; 100: 4; then 3% of men from 101 to 200, 2.5% above | NBC 2016 Part 9, **read from secondary websites, not from the code itself**; sites disagree | `toilet.urinals` |
| Male / female split | half each of the floor's headcount | Assumed | `dtToiletCount` in `detail/cores.js` |
| Cleaner's sink | one per floor, in the ladies toilet | You; position assumed | `dtCleanerHost` in `detail/cores.js` |
| Accessible toilet | one per block, 1.9 m wide, 1.5 m turning circle, 0.9 m sliding door | You (one per block); sizes assumed | `toilet.accessible` |
| Cubicle width / urinal spacing / ledge | 0.9 / 0.7 / 0.15 m | Assumed | `toilet` |
| Fire doors | stair 120, electrical/UPS and server 120 minutes; others not rated | You, provisional | `fireDoor`; one door: click it, **Fire rating** |
| Shaft service | from the neighbouring room: toilet = plumbing, AHU = HVAC, electrical = electrical, server = telecom, fire control = fire | Your classes; matching by neighbour assumed | `shaftBy`; one shaft: click it, **Shaft service** |
| Shaft access panel | 600 mm, on a corridor side | Assumed | `shaftPanel` |
| Server rack | 600 x 1070 mm; 1200 front, 900 rear service space | Assumed, typical | `equip.rack`, `rackFront`, `rackRear` |
| UPS / battery rack | 800 x 800 / 1500 x 800 mm | Assumed, typical | `equip.ups`, `battery` |
| Electrical panel | 600 x 300 mm, 1000 mm clear in front | Assumed, typical | `equip.panel`, `panelClear` |
| AHU | up to 3600 x 1500 mm, 900 mm service space | Assumed, typical | `equip.ahu`, `ahuClear` |
| Screen / whiteboard / team wall length | 1.4 / up to 2.4 / up to 3.6 m | Assumed | `fittings` |

Service space is drawn smaller where the room is too small for it.

### Dimensions and levels
| Item | Value | Source |
|---|---|---|
| Room dimensions | partition centre lines, or inner face of an external wall | Plan geometry |
| "AS SITE" on overall sizes | until `floor.annot.verified` is `true` | No survey supplied |
| Levels, ramps, raised floors, site notes | none | **Missing input**; nothing is drawn until entered under **Drawing sheets > Levels, ramps and site notes** |

### Floor, ceiling and wall finishes (Phases 4C, 4F)
Defaults per kind of room are in `detail/standards.js`: `finish`, `finishByZone`, `floors`, `wallFinishes`, `ceiling`. One room: click it, open **Finishes, ceiling and equipment**.

| Item | Default | Source |
|---|---|---|
| Carpet tile | Open areas, cabins, meeting rooms | Assumed; the reference uses carpet in the same places |
| Vitrified tile 600 | Pantry, cafeteria | Assumed |
| Anti-skid tile 300 | Toilets | Assumed |
| Vinyl | Corridors, store/print/IT, lockers | Assumed; vinyl corridors as in the reference |
| Raised access floor / anti-static vinyl | Server / electrical rooms | Assumed |
| Ceiling heights | 2700 open and cabins, 2600 meeting, 2800 pantry and cafeteria, 2400 toilets, services, corridors (mm) | Assumed |
| Lights | Linear over desk rows, 600 panels in cabins, profile or pendant over tables, downlights elsewhere | Assumed; no lighting calculation |
| Cove step | 150 mm | Assumed; the reference shows 100-250 |
| Supply / return grilles | One per 16 / 32 m2 | Assumed; no air calculation |
| Sprinklers | 3.6 m spacing, only when **Floor is sprinklered** is ticked | Assumed; needs a fire consultant |
| Wall finishes | Paint; acoustic fabric in meeting rooms; tile in pantry and toilets; washable paint in service rooms | Assumed |
| Codes L1-L6, SP, SA, RA, SW, WF1-WF8 | The planner's own | Assumed |

### Equipment, access control, curves (Phases 4D, 4E)
| Item | Value | Source | Where to change it |
|---|---|---|---|
| Pantry counter | Sink, coffee machine, microwave, fridge, water dispenser, as many as fit | You (standard equipment); sizes assumed | `equip.pantry` |
| Items to add by hand | Treadmill 2000x850, cycle 1200x600, table tennis 2740x1520, foosball 1400x750, servery 2700x700, refrigerator 750x750, vending machine 900x800, curved sofa 2400x1200, planter 1200x400 mm | Assumed, typical | `addable` |
| Proposed artwork | Up to 1.8 m on a solid wall in reception, waiting, breakout | Assumed | `fittings.art` |
| Access control | Main and service entrance, electrical, server, store/print/IT; never on emergency exits | You | `access`; one door: click it, **Access control** |
| Switch point | Latch side of each room door, where the wall is free | Assumed | `dtAccessPoints` in `detail/equipment.js` |
| Curved outer wall | A third number on a line of **Coordinates** (step 1) bows the next side; drawn as short straight sides | Built for this project | Step 1 |
| Rounded room corner | None | You choose | Click the room: **Rounded corners** |

## Agreed, not shown
Desk height, 750 mm (You): no height appears on plans.

## Where the PDFs disagree
Follow the more detailed and consistent drawing (You). `A3 LAYOUTS.pdf` is taken as the primary style reference because it covers plan, dimensions, ceiling, floor, doors and walls (Assumed).
