# Detailed drawing upgrade: log

## Status
- **Phase 1 (detailed drawing on the Layout tab): done.** One known visual defect is open (D1).
- **Phase 2 (dense desk runs, off by default): done.**
- **Phase 3 (room templates, grouping, ranking, off by default): done.**
- **Phase 4A (walls, openings, cores): done.** Values revised in 4B.
- **Phase 4B (dimensions and levels): done.**
- **Phases 4C to 4F (finishes and ceilings, equipment, curves and access, drawing outputs): implemented, waiting for review.** See the end of this file.

## Baseline (untouched project)
| Check | Result |
|---|---|
| `node tests/verify.js` | exit 0, 3551 passed, 0 failed, 61 sections |
| `node tests/browser_smoke.js` | exit 1: `Cannot find module 'puppeteer-core'` (missing on this computer, not a project fault) |
| Same smoke test through a temporary stand-in for that module | exit 0, 32 passed |

## Files
| File | Change |
|---|---|
| `app.js` | 2 edits: `detail: true` in `showF`; guarded call to `detailPlanSVG` at the top of `planSVGString`, falling back to the old drawing on any error |
| `index.html` | 9 script tags `detail/*.js` before `app.js` |
| `detail/*.js` (9 files, new) | From the pack. `symbols.js` and `sheets.js` unchanged, the others changed as below |
| `tests/detail.test.js`, `tests/detail_browser.js` (new) | Drawing checks; editing checks with real mouse input and simulated touch |
| `upgrade-evidence/phase1/` (new) | Before/after renders |

No other original file changed (compared by file hash). Public APIs, UI layout and saved-project format are unchanged.

### Changes to the pack's draft code
- `cores.js`: rewritten. Toilet cubicles clear the door swing, lifts open to the lobby, walls stop at doors, each lift has its own label.
- `screen.js`: rewritten. Fewer SVG nodes, doors and wall outlines follow a dragged room, dashed open zones, EXIT and error marks restored.
- `annotate.js`: new tag placement with sizes, wrapping and collision scoring.
- `walls.js`: outer wall no longer drawn twice, angled glazing, round columns, openings and pocket doors.
- `geom.js`, `output.js`, `standards.js`: smoother corners, shared text output, grey core fill.

## Decisions
- The detailed drawing appears only on the Layout tab for office floors. Thumbnails, SVG/DXF exports, other views and ground/terrace floors keep the old drawing.
- No title block, project details or sheet buttons on the Layout tab.
- Area in m² removed from room tags to match the references; it is still in the side panel. The blue "E" entrance marker stays.

## Reference PDFs
All 17 pages inspected as rendered images. All are A3 landscape, 420 x 297 mm.

| File | Page | Sheet | Scale | Type / details | App view |
|---|---|---|---|---|---|
| `A3 LAYOUTS.pdf` | 1 | 102 | 1:250 | Dimension layout | none yet |
| | 2 | 101 | 1:250 | Layout plan | Layout tab (main target) |
| | 3 | 103 | 1:250 | Reflected ceiling plan, legend, 2 details | none yet |
| | 4 | 104 | 1:250 | Floor finish plan, 11-item legend | none yet |
| | 5 | 106 | 1:250 | Door schedule, D.01 to D.12 | none yet |
| | 6 | 105 | 1:250 | Wall finish plan, legend | none yet |
| `A3 OPTUM G3_FURNITURE LAYOUTS.pdf` | 1 | 00A | 1:100 | GF-1A furniture, headcount table | Layout tab |
| | 2 | 00 | 1:100 | GF: cafeteria, kitchen, reception | Layout tab (style only; ground floor keeps old drawing) |
| | 3 | 01 | 1:200 | 1F furniture | Layout tab |
| | 4 | 02 | 1:150 | 2F furniture (title says G2) | Layout tab |
| | 5 | 03 | 1:150 A1 | 3F furniture | Layout tab |
| | 6 to 11 | 04 to 09 | 1:200 | 4F to 9F furniture | Layout tab |

### Conflicts between references (not resolved by guesswork)
| Topic | `A3 LAYOUTS.pdf` | `A3 OPTUM G3_FURNITURE LAYOUTS.pdf` | Used now |
|---|---|---|---|
| Columns | near-black crosshatch | grey (p1-10), solid black (p11) | grey with hatch |
| Glazed partitions | cyan | black | cyan |
| Core walls | dark hatch | grey fill / diagonal hatch | grey fill |
| Corridors | width written | mostly dashed zone outlines | both |
| Room tags | "MTG RM / 6 PAX" | "M4", "M6", "FR" | full name + PAX |
| Desk size | not compared | 1200x700 and 1400x700 | app default 1200x600 |

## Difference register
The app draws its own generated floors, not these buildings, so comparison is of drawing style and detail, not geometry.
"Beam" = `A3 LAYOUTS.pdf`; "Optum" = `A3 OPTUM G3_FURNITURE LAYOUTS.pdf`.

| # | Reference | Region | Difference in app | Severity | Cause | Status |
|---|---|---|---|---|---|---|
| D1 | Beam p2 | Corridors beside core | EXIT mark overlaps corridor-width text on `big_floor` (2 places) and `u_shape_trad` (1) | minor | No clear spot found by tag placement | **Open** after 2 attempts |
| D2 | Beam p2, Optum p2-4 | Room tags | On crowded floors some names cut across a table edge, chair or column; some shrink to very small text | minor | Not enough free space | Open |
| D3 | Beam p2, Optum p4 | Toilets | No urinals, accessible WC, or separate gents/ladies | major | Not in plan data | Open, needs input |
| D4 | Optum p4 | Core services | No AHU, UPS, server or FF equipment | major | Not in plan data | Open, needs input |
| D5 | Beam p2 | Façade | Regular mullions and curved walls missing | major | No mullion spacing; plan has straight edges only | Open, needs input |
| D6 | Beam p2, Optum p2 | Pantry, kitchen, cafeteria | Counters only; no appliances, booths or curved seating | major | No symbols or data | Open |
| D7 | Beam p2, Optum p4 | Meeting and team areas | No AV screens, team walls, repro units | minor | Not in plan data | Open |
| D8 | Optum p4 | Amenities | No gym items or planters | minor | Not in plan data | Open |
| D9 | Beam p2 | Doors | No access-control (ACD) tags | minor | Not in plan data | Open, needs input |
| D10 | Beam p2, Optum p1-11 | Desks | Pedestals drawn on desks | minor | They are real furniture items in the plan | Kept |
| D11 | Optum p1-11 | Sheet side | Headcount table not on Layout tab | minor | Sheet content | Later phase |
| D12 | Beam p2, Optum p1-11 | Sheet | Title block omitted | minor | Required by the prompt | Deliberate |
| D13 | Beam p1, p3-p6 | Whole sheets | No matching view for dimension, ceiling, floor finish, door schedule, wall finish | major | Outside Phase 1 | Later phase |
| D14 | Optum p3-p11 | Open office | Lower desk density than the references | major | Layout engine | Phases 2-3 |
| D15 | none | Angled floors | Rooms can cross a sloping outer wall | major | Layout engine; same before the upgrade, and flagged by the app's error marks | Open, pre-existing |

## Tests after the change
| Command | Exit | Result |
|---|---|---|
| All 61 sections of `tests/verify.js`, run in parallel | 0 | 3551 passed, 0 failed, 0 crashed |
| `node tests/detail.test.js` | 0 | 294 passed |
| `node tests/detail_browser.js` (stand-in module) | 0 | 170 passed on 5 floors: ordinary, large, tiny, rotated, angled |
| `node tests/browser_smoke.js` (stand-in module) | 0 | 32 passed |
| Before/after comparison on 12 floors | 0 | 72 of 72 identical: plan data, 2 plain drawings, SVG export, DXF export, thumbnails |

- Final small edits to `detail/annotate.js` and `detail/screen.js` came during/after the `verify` run. `verify.js` does not reference `detail/`; the other four checks ran after those edits.
- The two browser tests need `puppeteer-core`. The stand-in used here is temporary and not part of the project.
- One redraw (rough timing): 5-125 ms by floor size, against roughly 20-30 ms before on typical floors and 22 ms on the largest.

## Renders
`upgrade-evidence/phase1/before/` and `upgrade-evidence/phase1/after/`, same file name for each floor. `after/full-page.png` shows the whole page.

# Phase 2: dense desk runs (off by default)

Status: **implemented, waiting for review.** Switch: Step 2, "Dense desk runs" (`S.profile.denseDesks`; absent = off).

## Files
| File | Change |
|---|---|
| `planning/deskfield.js` (new) | Solver and access check. The pack's draft was rewritten: it never checked access, and could place chairs facing a closed wall |
| `engine.js` | Dense path inside `deskLayout`, `deskCap`, `deskLen`, `furnish` (new optional last arguments); top-up of leftover areas; `plan.deskCheck` and its note |
| `arch.js`, `floors.js`, `app.js` | Pass corridors to `furnish`; `app.js` also has the switch and the 1200 x 700 default for new projects |
| `index.html` | One script tag, one checkbox, one desk size (1200 x 700) |
| `data.js` | India IT/ITeS region now sets 1200 x 700 desks |
| `detail/standards.js`, `detail/walls.js` | Dark column fill, as agreed |
| `tests/dense.test.js` (new), `tests/detail_browser.js` | New checks; `DENSE=1` repeats all editing checks with dense runs on |
| `tests/browser_smoke.js` | One selector: it took the first vertical corridor and assumed a room on its left, which the 1200 x 700 default layout does not have. The check itself is unchanged |
| `ASSUMPTIONS.md` (new) | Provisional values and their sources |

Existing function calls still work. Saved projects keep their own desk size; the only new saved field is `denseDesks`, and only when on.

## How it works
- One solve gives both the capacity while packing and the drawn desks, with real column positions and the corridor on each side.
- A desk counts only if a 1.2 m wide path leads from a corridor to its chair zone. Chair zones are never used as aisle. Desks that fail are left out.
- Results are cached by size, all desk settings, columns and corridor sides.
- Finished desks are checked again after doors are placed and after manual edits; any without a route are reported in the plan notes.

## Desk counts: same floor, same inputs, 1200 x 700 desks
x1 = the fixture's own headcount; x2 = doubled, to show the limit. In brackets: desks with a 1.2 m clear route. Pairs are off / on. Layout errors: 0 in every case.

| Floor | Headcount | Desks asked | Off | On | Rooms | Spare m2 | Longest exit path m |
|---|---|---|---|---|---|---|---|
| balconies_office | x1 | 81 | 81 (75) | 81 (81) | 32 / 32 | 73 / 37 | 56.56 / 48.42 |
| big_floor | x1 | 336 | 336 (313) | 335 (335) | 67 / 67 | 21 / 0 | 79.97 / 72.73 |
| coords_rotated | x1 | 114 | 105 (95) | 114 (114) | 35 / 35 | 10 / 10 | 42.07 / 36.99 |
| corner_foyer | x1 | 81 | 81 (51) | 81 (81) | 32 / 32 | 0 / 64 | 36.27 / 34.12 |
| default_office | x1 | 81 | 81 (75) | 81 (81) | 32 / 32 | 73 / 37 | 56.56 / 48.42 |
| l_shape_agile | x1 | 194 | 184 (162) | 194 (194) | 47 / 51 | 44 / 75 | 59.03 / 44.44 |
| narrow_aisle | x1 | 81 | 81 (72) | 81 (81) | 32 / 32 | 44 / 59 | 48.06 / 41.24 |
| rotated_l | x1 | 194 | 185 (159) | 194 (194) | 47 / 51 | 14 / 44 | 53.44 / 55.2 |
| small_no_core | x1 | 22 | 22 (22) | 22 (22) | 10 / 11 | 5 / 0 | 21.09 / 22.55 |
| t_shape_abw | x1 | 105 | 102 (83) | 105 (105) | 20 / 24 | 17 / 11 | 35.58 / 35.58 |
| tiny_plate | x1 | 7 | 7 (3) | 7 (7) | 4 / 4 | 13 / 17 | 15.33 / 13.06 |
| u_shape_trad | x1 | 162 | 162 (104) | 162 (162) | 31 / 31 | 46 / 53 | 56.71 / 59.16 |
| balconies_office | x2 | 171 | 159 (147) | 171 (171) | 17 / 25 | 15 / 9 | 32.26 / 46.65 |
| big_floor | x2 | 683 | 620 (610) | 676 (676) | 46 / 67 | 0 / 0 | 74.04 / 77.56 |
| coords_rotated | x2 | 237 | 157 (125) | 169 (169) | 21 / 21 | 0 / 0 | 32.37 / 32.37 |
| corner_foyer | x2 | 171 | 166 (135) | 168 (168) | 11 / 23 | 13 / 17 | 35.78 / 39.53 |
| default_office | x2 | 171 | 159 (147) | 171 (171) | 17 / 25 | 15 / 26 | 32.26 / 46.65 |
| l_shape_agile | x2 | 400 | 325 (288) | 400 (400) | 18 / 18 | 0 / 0 | 43.67 / 44.11 |
| narrow_aisle | x2 | 171 | 157 (143) | 170 (170) | 32 / 32 | 29 / 14 | 48.88 / 38.64 |
| rotated_l | x2 | 400 | 340 (306) | 400 (400) | 14 / 14 | 0 / 17 | 49.05 / 49.2 |
| small_no_core | x2 | 47 | 26 (26) | 32 (32) | 7 / 7 | 0 / 0 | 21.24 / 21.09 |
| t_shape_abw | x2 | 221 | 114 (98) | 167 (167) | 12 / 12 | 0 / 0 | 34.7 / 34.82 |
| tiny_plate | x2 | 15 | 15 (8) | 15 (15) | 2 / 2 | 0 / 7 | 14.87 / 13.87 |
| u_shape_trad | x2 | 338 | 300 (219) | 338 (338) | 12 / 12 | 0 / 0 | 51.12 / 54.88 |

- Totals: x1 1427 off, 1457 on; x2 2538 off, 2877 on. The generator never places more desks than asked for, so x1 mostly shows no gain.
- Costs: `big_floor` x1 has one desk fewer and Breakout is not placed. Longest exit path grows on some x2 floors (32 to 47 m on `default_office`).
- All 10 layout options, plus legacy packing, on `default_office` and `l_shape_agile`: desks equal or higher in every option and no added errors. On `l_shape_agile`, hub loses 1 room, perimeter 3 and legacy packing 5.
- Ground and terrace floors have no open-office desks and are unaffected.

## Limits
- The bracketed "off" figures use a strict test: only corridors count as circulation, so desks reached across an open lounge or through a chair zone count as failing.
- The route is checked to a corridor. Corridor width itself is a separate setting: `narrow_aisle` has 0.9 m corridors, which the app already warns about.
- The programme table's desk area estimate (Step 4) is unchanged by the option.
- This is not a fire or accessibility review.

## Tests
| Command | Exit | Result |
|---|---|---|
| All 61 sections of `tests/verify.js` | 0 | 3551 passed, 0 failed, 0 crashed |
| `node tests/dense.test.js` | 0 | 474 passed, including identical plans with the option off on 12 floors, and a second, separately written access check |
| `node tests/detail.test.js` | 0 | 294 passed |
| `node tests/detail_browser.js`, option off / `DENSE=1` (stand-in module) | 0 / 0 | 173 / 173 passed |
| `node tests/browser_smoke.js` (stand-in module) | 0 | 32 passed (first run 31 of 32: the selector above) |
| Phase 1 against Phase 2, option off, 12 floors | 0 | 72 of 72 identical: plan data, plain drawings, SVG and DXF exports, thumbnails |

Renders: `upgrade-evidence/phase2/dense-off/` and `dense-on/`; full figures in `desk-counts.json`.

## Register updates
- D14 (desk density): improved with the option on; still open for room mix and grouping (Phase 3).
- Column conflict: resolved, dark fill. Desk size: resolved, 1200 x 700. Inputs for D3, D4, D5 and D9 received, see `ASSUMPTIONS.md`; built in Phase 4.
- D1, D2 (label overlaps): still open.

## Next
Phase 3: room templates, grouping and leftover areas, after review.

# Phase 3: room templates, grouped rooms, plan ranking (off by default)

Status: **implemented, waiting for review.** Switch: Step 2, "Room templates" (`S.profile.roomTemplates`; absent = off).

## Files
| File | Change |
|---|---|
| `planning/rooms.js` (new) | Templates, programme mix, back-to-back packing, strip merging, furnishing, P10 ranking |
| `engine.js`, `arch.js` | Guarded hooks in `buildPlan`, `furnish`, corridor reservation, room rows and phone-booth doors. Not used when the option is off |
| `data.js` | Three furniture types (screen, call shelf, desk return) and two focus-room default items |
| `index.html`, `app.js` | One script tag, one checkbox; option tiles show "Rank n of 10 (score)" when the option is on |
| `tests/rooms.test.js` (new), `tests/detail_browser.js` | New checks; `ROOMS=1` repeats all editing checks with templates on |

Existing function calls still work. The only new saved field is `roomTemplates`, and only when on. Plans also carry `roomRank` (the comparison) when on. Ground and terrace floors and the legacy layout are unaffected.

## How it works
- **Mix:** meeting rooms become a mix of 4, 6, 8 and 10 seats with at least the seats of the brief; the first conference room of several gets 16 seats. Room sizes or seats typed in by the user are kept.
- **Grouping:** up to five arrangements are tried per layout option (blocks back to back round the core, one row round the core, inner side of the wings, ends of the floor, the option's own places). Manager cabins are spread between other rooms unless that costs more than 5% of the rooms.
- **Leftovers:** strips under 2.4 m join a neighbour where that keeps it valid. Larger leftovers become a small open setting; smaller ones stay open floor. No "Flex / Expansion" areas remain. Leftovers still count as spare area in the ranking, even when furnished.
- **Columns:** tables slide off columns or get shorter instead of disappearing.

## Ranking (P10)
Score = 100 x (0.40 desks + 0.15 area per desk + 0.15 spare + 0.15 desks near glazing + 0.15 exit distance). Weights are as specified, in `RANK_WEIGHTS`.

| Criterion | Part, 0 to 1 against the best plan compared |
|---|---|
| Desks placed | value / best |
| Open-office area per desk, m2 | best / value |
| Spare area | (1 - spare / usable floor) / best, so 0 m2 spare is valid |
| Desks within 6 m of glazing | value / best |
| Longest exit path, m | best / value |

Order: no layout errors; no room reached only through another; at least 95% of the most rooms and most desks; at most 5% more programme items left out than the best; score; then more desks, less spare, shorter exit, given order. **The gates before the score are an addition to P10:** without them a plan could win by leaving rooms out.

For speed, all arrangements are packed and scored without exit distance first, and normally only the best two are completed and ranked in full. `roomRank.tried[].finished` shows which.

## Results: same floor and inputs, 1200 x 700 desks, dense desk runs on
Pairs are templates off / on. Layout errors: 0 in every case. Spare is all floor without a planned use, so it differs from the Phase 2 table.

| Floor | Desks asked | Desks | Open office m2 per desk | Floor m2 per desk | Spare m2 | Desks within 6 m of glazing | Longest exit path m | Rooms | Meeting seats | Warnings | Arrangement |
|---|---|---|---|---|---|---|---|---|---|---|---|
| balconies_office | 81 | 81 / 81 | 3.32 / 3.56 | 17.33 / 17.33 | 42.37 / 10.49 | 30 / 71 | 48.42 / 30.31 | 32 / 32 | 76 / 90 | 12 / 9 | double |
| big_floor | 336 | 335 / 331 | 3.23 / 3.26 | 11.76 / 11.9 | 6.98 / 36.57 | 94 / 153 | 72.73 / 86.59 | 67 / 67 | 255 / 272 | 70 / 38 | double |
| coords_rotated | 114 | 114 / 113 | 3.45 / 3.02 | 12.49 / 12.6 | 35.51 / 35.85 | 39 / 63 | 36.99 / 32.94 | 35 / 34 | 104 / 114 | 7 / 8 | inner, cabins together |
| corner_foyer | 81 | 81 / 81 | 3.45 / 3.44 | 17.33 / 17.33 | 69.78 / 46.43 | 77 / 78 | 34.12 / 35.36 | 32 / 32 | 75 / 94 | 8 / 10 | inner |
| default_office | 81 | 81 / 81 | 3.32 / 3.56 | 17.33 / 17.33 | 42.37 / 10.49 | 30 / 71 | 48.42 / 30.31 | 32 / 32 | 76 / 90 | 12 / 9 | double |
| l_shape_agile | 194 | 194 / 194 | 3.12 / 3.09 | 10.33 / 10.33 | 74.54 / 36.97 | 72 / 65 | 44.44 / 46.46 | 51 / 49 | 187 / 218 | 10 / 11 | inner, cabins together |
| narrow_aisle | 81 | 81 / 81 | 3.95 / 3.58 | 17.33 / 17.33 | 59.97 / 24.07 | 33 / 66 | 41.24 / 31.3 | 32 / 32 | 76 / 94 | 18 / 23 | single |
| rotated_l | 194 | 194 / 194 | 3.13 / 3.27 | 10.33 / 10.33 | 58.16 / 1.82 | 81 / 148 | 55.2 / 83.79 | 51 / 45 | 193 / 212 | 16 / 27 | double |
| small_no_core | 22 | 22 / 22 | 3.46 / 3.78 | 15.27 / 15.27 | 0.69 / 0.84 | 20 / 18 | 22.55 / 21.49 | 11 / 11 | 24 / 28 | 3 / 1 | option |
| t_shape_abw | 105 | 105 / 104 | 3.54 / 3.13 | 10.36 / 10.46 | 38.84 / 26.53 | 71 / 65 | 35.58 / 38.4 | 24 / 24 | 112 / 132 | 3 / 3 | option |
| tiny_plate | 7 | 7 / 7 | 3.75 / 3.75 | 20 / 20 | 17.25 / 11.87 | 7 / 7 | 13.06 / 13.99 | 4 / 3 | 6 / 6 | 1 / 0 | inner |
| u_shape_trad | 162 | 162 / 162 | 3.33 / 3.25 | 10.3 / 10.3 | 69.33 / 78.81 | 104 / 105 | 59.16 / 54.24 | 31 / 31 | 78 / 92 | 13 / 13 | single |
| **Total** | | 1457 / 1451 | | | 516 / 321 | 658 / 910 | | 402 / 392 | 1262 / 1442 | | |

Room mix per floor and every arrangement's score: `upgrade-evidence/phase3/metrics.json`.

Programme items not placed:
- `balconies_office`: off: none. On: Breakout.
- `big_floor`: off: Breakout. On: Cafeteria.
- `coords_rotated`: off: Collaboration, Work Lounge ×2, Lockers, Breakout ×2, Cafeteria. On: Store/Print/IT, Focus Pods ×2, Collaboration ×4, Work Lounge ×2, Breakout ×2.
- `default_office`: off: none. On: Breakout.
- `l_shape_agile`: off: Store/Print/IT, Recreation, Focus Pods ×4, Collaboration ×10, Work Lounge ×3, Lockers, Breakout ×2, Cafeteria. On: Wellness, Pantry ×2, Store/Print/IT, Focus Pods ×3, Collaboration ×4, Work Lounge ×2, Breakout ×2.
- `rotated_l`: off: Store/Print/IT, Recreation, Focus Pods ×2, Collaboration ×10, Work Lounge ×3, Lockers, Breakout ×2, Cafeteria. On: Director Cabin ×3, Wellness, Pantry, Store/Print/IT, Manager Cabin ×2, Focus Pods ×2, Collaboration ×4, Breakout ×2.
- `small_no_core`: off: Focus Pods, Collaboration, Work Lounge, Lockers, Breakout. On: Collaboration, Work Lounge, Lockers, Breakout.
- `t_shape_abw`: off: Director Cabin ×2, Manager Cabin ×7, Wellness, Pantry, Store/Print/IT, Recreation, Focus Pods ×2, Collaboration ×5, Work Lounge ×2, Lockers, Breakout, Cafeteria. On: CXO Cabin, Director Cabin ×4, Manager Cabin ×4, Wellness, Pantry, Store/Print/IT, Recreation, Focus Pods ×2, Collaboration ×4, Work Lounge ×2, Lockers, Breakout, Cafeteria.
- `tiny_plate`: off: Store/Print/IT, Focus Pods, Collaboration. On: Pantry, Store/Print/IT, Focus Pods, Collaboration.

Also run, no layout errors: 9 other layout options on 5 floors, 5 single options on `l_shape_agile`, `rotated_l` and `coords_rotated`, dense runs off on 5 floors, and double headcount on 6 floors. At double headcount (off / on): desks u_shape_trad 338 / 328, t_shape_abw 167 / 210, coords_rotated 169 / 237, small_no_core 32 / 47, corner_foyer 168 / 171, default_office 171 / 171; rooms 12 / 9, 12 / 8, 21 / 14, 7 / 3, 23 / 24, 25 / 21.

## Limits
- **Slower.** On an idle computer: `default_office` 1.1 to 3.6 s, `l_shape_agile` 3.4 to 15.6 s, `big_floor` 5.9 to 23.6 s per layout. The page does not respond while one layout is solved, and Step 5 solves ten.
- **Longer exit path** on `rotated_l`, `big_floor`, `t_shape_abw`, `l_shape_agile`, `corner_foyer` and `tiny_plate`. The ranking weighs exit distance at 15%, as specified.
- **Fewer rooms** on `rotated_l`, `l_shape_agile`, `coords_rotated` and `tiny_plate`: template rooms are larger.
- Rows of identical rooms are shorter, not gone: up to 7 manager cabins on `coords_rotated`, 6 on `l_shape_agile`, 4 on `default_office`.
- Rooms still take glazed wall on several floors, mostly cabins and small meeting rooms.
- The credenza listed for the 8-seat room does not fit at 3.3 x 4.5 m with 0.9 m clear, so it is drawn only in larger rooms.
- One phone booth (`coords_rotated`, perimeter option) stays empty.
- Not a fire or accessibility review.

## Tests
| Command | Exit | Result |
|---|---|---|
| All 61 sections of `tests/verify.js` (run in parallel) | 0 | 3551 passed, 0 failed, 0 crashed; same as the baseline |
| `node tests/rooms.test.js` (run in parts) | 0 | 270 passed, including identical plans with the option off on 12 floors |
| `node tests/dense.test.js` / `detail.test.js` | 0 / 0 | 474 / 294 passed |
| `node tests/detail_browser.js`: off, `DENSE=1`, `ROOMS=1` (stand-in module) | 0 / 0 / 0 | 173 / 173 / 173 passed |
| `node tests/browser_smoke.js` (stand-in module) | 0 | 32 passed |
| Phase 2 against Phase 3, option off, 12 floors | 0 | No differences in plan data, drawings, SVG and DXF exports, thumbnails |
| Checkbox in the real page: on, save, reopen, off | 0 | Setting kept, 10 tiles ranked, off returns the exact earlier plan |

Renders: `upgrade-evidence/phase3/templates-off/` and `templates-on/`, 13 floors each.

## Register updates
- D14 (room mix, grouping): mixed sizes and back-to-back blocks now match the references with the option on. Open part: rows of cabins on some floors.
- D7 (meeting and team areas): screens now drawn in template meeting rooms; team walls and repro units still open.
- D15 (sloping walls): still open, not caused by templates; `angled` shows 5 error marks off and 4 on.
- D16, new, minor: some room names shrink or cross furniture in small template rooms (same cause as D2).
- D1, D2, D3 to D6, D8, D9, D11, D13: unchanged.

## Next
Phase 4: architectural detail, after review.

---

# Phase 4A: walls, openings and cores

Drawing layer only. The plan, saved-project format, counts, planning rules, thumbnails and SVG/DXF exports are unchanged. The detailed Layout tab changes for every office floor; there is no switch.

## Files
| File | Change |
|---|---|
| `detail/fittings.js` (new) | Screens, whiteboards, team walls |
| `detail/cores.js` | Gents, ladies, accessible toilet; electrical with UPS, server, AHU and fire control contents; `dtToiletCount` |
| `detail/walls.js` | Wall types, double partitions, façade mullions, hatch on solid outer wall, fire exit doors with a solid leaf |
| `detail/standards.js` | Values for the above |
| `detail/annotate.js` | Room names keep clear of wall fittings |
| `detail/screen.js`, `sheets.js`, `output.js` | Draw the fittings; door schedule says "fire exit" instead of "fire rated" (the plan holds no rating); new `Detail.toilets(plan)` |
| `index.html` | 1 script tag |
| `tests/walls_cores.test.js` (new), `tests/detail.test.js`, `tests/detail_browser.js` | New checks |

## Required details (4A)
| Item | State | Note |
|---|---|---|
| Wall types and thicknesses | partial | Types drawn; thicknesses assumed, no wall schedule supplied |
| Ledge walls | done | Behind WCs and urinals |
| Double walls | partial | Double partitions drawn; which walls need double blockwork is blocked by input |
| Windows and mullions | done | Straight glazing from the plan; curved façade is 4E |
| Swing, slide and fire doors | partial | Drawn from plan data; fire ratings blocked by input |
| Toilets | partial | Full fittings, but fewer than the assumed headcount need, see below |
| Shafts | partial | Outline and cross only; no service type or access door in the plan |
| Electrical, UPS, server, AHU, fire control | partial | Provisional symbols, blocked by equipment data |
| Screens, whiteboards | done | Where a clear solid wall exists |
| Team walls | partial | Only 4 over all test floors: open areas rarely touch a solid wall |

## Toilet fittings: assumed need against drawn
| Floor | Headcount | Gents need WC/urinal/basin | Drawn | Ladies need WC/basin | Drawn |
|---|---|---|---|---|---|
| `default_office` | 121 | 3/3/3 | 1/2/1 | 5/3 | 4/4 |
| `coords_rotated` | 165 | 4/4/4 | 1/2/1 | 6/4 | 4/4 |
| `u_shape_trad` | 176 | 4/4/4 | 1/2/1 | 6/4 | 4/4 |
| `l_shape_agile`, `rotated_l` | 242 | 5/5/5 | 1/2/1 | 9/5 | 4/4 |
| `big_floor` | 462 | 10/10/10 | 1/2/1 | 16/10 | 4/4 |

One accessible toilet is drawn per block. The two 4.5 x 3 m toilet rooms are too small on all of these floors; more or larger toilet rooms are needed.

## Limits
- The accessible toilet and its sliding door are a drawn proposal. They are not in the plan's door list, door schedule or access check. A grab rail slightly overlaps the turning circle. Not an accessibility review.
- A block with a single toilet room is labelled TOILET, not split.
- AHU, server, UPS and fire control contents were checked only on a made-up test floor (`services`): none of the standard test floors has these rooms.
- Sloping outer walls have no windows in the plan data, so they are drawn solid and hatched.
- Some conference room names became smaller to stay clear of screens.
- Corridor text still crosses EXIT marks (D1).

## Tests
| Command | Exit | Result |
|---|---|---|
| All 61 sections of `tests/verify.js` (parallel) | 0 | 3551 passed, 0 failed. Ran before the last label edits in `detail/`, which it does not load |
| `node tests/walls_cores.test.js` | 0 | 2248 passed |
| `node tests/detail.test.js` / `dense.test.js` | 0 / 0 | 294 / 474 passed |
| `node tests/rooms.test.js` (in parts) | 0 | 270 passed |
| `node tests/detail_browser.js`: off, `DENSE=1`, `ROOMS=1` (stand-in module) | 0 / 0 / 0 | 183 / 183 / 183 passed |
| `node tests/browser_smoke.js` (stand-in module) | 0 | 32 passed |
| Before 4A against after, 12 floors | 0 | No differences in plan data, plain drawings, SVG and DXF exports, thumbnails |

Two earlier browser runs each failed one floor with "chrome start timeout" on an overloaded computer; both passed when rerun.

Renders: `upgrade-evidence/phase4a/after/` (13 floors), `before-closeups/`, `after-closeups/`. Full floors before: `upgrade-evidence/phase3/templates-off/`.

## Register updates
- D3 (toilets): improved to minor; fittings and split drawn, counts short, see above.
- D4 (core services): improved; provisional symbols, needs equipment data.
- D5 (façade): mullions done; curved walls open (4E).
- D7 (meeting and team areas): screens and whiteboards done; team walls partial; repro units open.
- D17, new, minor: no janitor closet, separate battery or hub rooms, or shaft labels, which the references show.
- D1, D2, D6, D8, D9, D11, D13, D15, D16: open.

## Next
Phase 4B: dimensions and levels, after review.

---

# Phase 4B: dimensions and levels

Also applies the project defaults supplied with the approval (walls, toilets, fire doors, equipment, shafts).

## Files
| File | Change |
|---|---|
| `detail/dimensions.js` (new) | Room, core and outline dimensions, EQ, levels, ramps, raised floors, notes, wall legend |
| `detail/annotate.js`, `sheets.js` | Dimension sheet uses them; notes and wall legend in the side column; ratings in the door schedule |
| `detail/standards.js`, `walls.js`, `cores.js`, `fittings.js` | Supplied defaults; wall thickness per type and per core side; shaft services; cleaner's sink; equipment service space |
| `detail/screen.js` | Shows supplied levels, ramps, raised floors and notes |
| `app.js` | Three added fields in the side panel: door **Fire rating**, room **Partition type**, shaft **Shaft service**. Fix: selecting a stair door crashed its panel (fault older than this upgrade) |
| `arch.js` | A fire rating survives the automatic rebuild of core and balcony doors |
| `index.html` | 1 script tag |
| `tests/dimensions.test.js` (new), `tests/detail_browser.js`, `detail.test.js`, `walls_cores.test.js` | New checks |

Saved projects gain optional fields only: `door.fireRating`, `zone.wallType`, `core.service`, `floor.annot`. Older files open as before.

## Supplying levels
No screen for this exists yet. Add to `state.floor` in a saved project (metres on the plan, levels in mm):
```
"annot": { "verified": false,
  "levels": [{"x": 27, "y": 28, "mm": 0, "label": "FFL"}],
  "ramps":  [{"x": 24.5, "y": 24.6, "w": 1.5, "h": 2.4, "from": 0, "to": 150, "dir": "S"}],
  "raised": [{"x": 6.6, "y": 7.5, "w": 10, "h": 8, "mm": 150}],
  "notes":  [{"x": 17.3, "y": 14, "text": "Match existing finish at site"}] }
```

## Required details (4B)
| Item | State | Note |
|---|---|---|
| Room-by-room chains | done | 847 of 850 room dimensions over 13 floors; the sheet names the rooms it could not fit |
| Core, outline and sloping sides | done | |
| EQ dimensions | done | Three or more equal rooms in a row; crowded rows show each figure instead |
| As-site notes | done | Verified figures need a survey |
| Level marks, ramps, raised floors | blocked by input | Drawing works and is tested; no levels supplied |
| Door and opening positions, wall set-outs inside open areas | not started | Not in the plan-level chains |
| Radius dimensions | not started | Belongs with curved walls, 4E |
| Dimension sheet inside the app | not started | Only through `Detail.svg(plan, 'dimension')` and `Detail.dxf`; sheet output is 4F |

## Changed 4A results
Fittings drawn per floor are still 1 WC, 2 urinals, 1 basin (gents) and 4 WCs (ladies); ladies basins went from 4 to 3 to make room for the cleaner's sink. Urinals needed on `big_floor` are now 8 instead of 10. Toilet rooms remain too small for the headcount.

## Limits
- The accessible toilet door and the shaft access panel are proposals, not doors of the plan.
- Default fire ratings apply to doors the plan holds. Electrical and server rooms have no door in the plan, so none is rated yet.
- Thicker walls are drawn over the planned rooms; the planner still works with its own wall lines, so clear room sizes are slightly smaller than the areas shown.
- No fire strategy, survey or manufacturer data was supplied. No compliance is claimed.
- Fire rating, partition type and shaft service belong to one layout and are lost if the layout is generated again.

## Tests
| Command | Exit | Result |
|---|---|---|
| All 61 sections of `tests/verify.js` (parallel), final code | 0 | 3551 passed, 0 failed, 0 crashed |
| `node tests/dimensions.test.js` (new) | 0 | 1886 passed |
| `node tests/walls_cores.test.js` / `detail.test.js` | 0 / 0 | 2248 / 294 passed |
| `node tests/rooms.test.js` (in parts) / `dense.test.js` | 0 / 0 | 270 / 474 passed |
| `node tests/detail_browser.js`: off, `DENSE=1`, `ROOMS=1` (stand-in module) | 0 / 0 / 0 | 201 / 201 / 201 passed |
| `node tests/browser_smoke.js` (stand-in module) | 0 | 32 passed |
| Save and reopen in the real page | 0 | Rating, partition type, shaft service and level kept |
| Before 4B against after, 12 floors | 0 | No differences in plan data, plain drawings, SVG and DXF exports, thumbnails |

Evidence in `upgrade-evidence/phase4b/`: `dimension-sheets/` (13 floors, PNG and SVG; `default_office-levels` uses **made-up sample levels**), `dimension-sheets-before/`, `layout/` (13 floors), `layout-closeups/`.

## Register updates
- D13 (sheets without a view): dimension sheet drawn, not yet reachable in the app.
- D3, D4: values now follow the supplied defaults; toilet counts still short.
- D17: shaft labels done; janitor closet, battery and hub rooms open.
- Others unchanged.

## Next
Phase 4C: floor and reflected-ceiling plans, after review.

---

# Phases 4C to 4F: finishes, ceilings, equipment, curves, outputs

Done in one run at the user's request.

## Files
| File | Change |
|---|---|
| `detail/finishes.js` (new) | Floor finish, reflected ceiling and wall finish sheets, hatching, legends |
| `detail/equipment.js` (new) | Pantry, servery, gym, games, planter, curved sofa symbols; access-control and switch points |
| `detail/curves.js` (new) | Curved outline sides, radius, rounded room corners |
| `detail/pdf.js` (new) | PDF writer: vector lines, real text, true paper size |
| `detail/ui.js` (new) | **Drawing sheets** card, levels and notes form, new room and door fields |
| `detail/sheets.js`, `output.js` | Wall finish sheet, door schedule with symbols, drawing title and scale; DXF blocks, dashed lines, colours; text centring |
| `detail/standards.js`, `symbols.js`, `walls.js`, `fittings.js`, `annotate.js`, `dimensions.js`, `screen.js` | Data and hooks for the above |
| `app.js` | Calls to the new fields and preview; curved sides in **Coordinates** |
| `arch.js` | Access control and ratings survive the rebuild of doors |
| `floors.js` | Each floor keeps its own levels and notes |
| `engine.js` | A curved sofa keeps its direction when rotated |
| `data.js` | 6 item names for the BOQ |
| `index.html` | 1 card, 1 sentence of help, 5 script tags |
| `tests/sheets.test.js`, `tests/sheets_browser.js` (new); `detail`, `walls_cores`, `dimensions` tests | New checks |

Saved projects gain optional fields only: `zone.floorFinish`, `wallFinish`, `light`, `ceilMm`, `round`; `door.access`; `floors[].annot`. Older files open as before. Public API: `Detail.pdf` and `Detail.pdfOf` added.

## Required details: full inventory
| Item | State | Note |
|---|---|---|
| Furniture, doors, stairs, lifts, columns, corridors, schedules, room tags | done | Small tags on crowded floors: D2 |
| Wall types, double and block walls, ledges, mullions | done | Thicknesses provisional |
| Toilets | partial | Correct fittings; too few for the headcount because the rooms are small |
| Shafts, electrical, AHU, server, UPS | partial | Provisional sizes; server, electrical and AHU rooms have no door in the plan |
| AV screens, whiteboards, team walls, artwork | done | |
| Dimensions, EQ, as-site notes, radius | done | Door set-outs inside walls not drawn |
| Levels, ramps, raised floors, site notes | blocked by input | Entry form and drawing work; no levels supplied |
| Floor finish plan | partial | Complete drawing; finishes need confirming |
| Ceiling plan: coves, codes, heights, sprinklers, grilles | partial | Complete drawing; heights and services need consultants |
| Wall finish plan | partial | Rooms and toilets only; corridors, cores and open areas not specified |
| Kitchen, cafeteria, pantry, gym, games, planters | done | Gym items, servery and planters are added by hand |
| Access control, switches | done | Defaults provisional |
| Curved walls and furniture | partial | Curved outer sides, rounded corners, curved sofa. No free-form inner walls; curved sides get no windows; curved desk runs not built |
| DXF blocks, PDF sheets | done | DXF checked by script, not opened in AutoCAD |
| Long desk runs, room mix | done | Phases 2 and 3, off by default |

## Difference register: final state
| # | State |
|---|---|
| D1 | Mostly fixed: corridor text now moves aside or shrinks. **2 places on `big_floor` remain** after 2 attempts |
| D2 | Open, minor |
| D3 | Fixed in kind; numbers short of the ratios |
| D4 | Fixed, provisional sizes |
| D5 | Fixed; windows missing on curved sides |
| D6, D7, D8, D9 | Fixed. Booth seating not drawn |
| D10, D12 | Deliberate (pedestals; no title block) |
| D11 | Headcount table on the furniture sheet, now in the app |
| D13 | Fixed: all six sheets are in the app |
| D14 | Phases 2 and 3 |
| D15 | Open, older than this upgrade: rooms can cross a sloping outer wall. The app marks it |
| D16 and later | As in the phase sections above |
A match of 100% with the reference PDFs is not claimed.

## Limits
- Settings made on a room or door belong to one layout and are lost if it is generated again.
- Sheets cover office floors only, not ground floor or terrace.
- Automatic fixtures are a coordination proposal: no lighting, air, sprinkler or electrical design was done.
- The PDF buttons need the internet once, as the app already loads its PDF library online.

## Tests
| Command | Exit | Result |
|---|---|---|
| All 61 sections of `tests/verify.js` (parallel) | 0 | 3551 passed |
| `node tests/sheets.test.js` (new) | 0 | 920 passed (whole, or in parts `1/3`, `2/3`, `3/3`) |
| `node tests/sheets_browser.js` (new; stand-in module, real PDF library) | 0 | 33 passed |
| `dimensions` / `walls_cores` / `detail` tests | 0 / 0 / 0 | 1886 / 2252 / 322 passed |
| `rooms` / `dense` tests | 0 / 0 | 270 / 474 passed |
| `node tests/detail_browser.js`: off, `DENSE=1`, `ROOMS=1` | 0 / 0 / 0 | 201 / 201 / 201 passed |
| `node tests/browser_smoke.js` | 0 | 32 passed |
| Save and reopen in the real page | 0 | Values kept |
| Before 4C against after, 12 floors | 0 | No differences in plan data, plain drawings, SVG and DXF exports, thumbnails |

After the `verify` run started, only `detail/` and test files changed; `verify.js` loads neither.

Evidence in `upgrade-evidence/phase4c-4f/`: one folder per sheet, `layout/` (13 floors), `app/` (the new card, and a real 6-page PDF set).
