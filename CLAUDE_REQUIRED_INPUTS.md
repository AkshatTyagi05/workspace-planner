# Workspace Planner upgrade — input and asset checklist

Use this alongside `SONNET_MASTER_PROMPT.md`. Attach available items to the Sonnet conversation before the first implementation phase.

## Required source files

| Input | Why it matters | Minimum useful contents |
|---|---|---|
| `workspace-planner.zip` | Current source of truth | Full source, `CLAUDE.md`, `tests/`, fixtures, baseline JSON files, sample project data |
| `wp-detail-pack.zip` | Proposed implementation | Keep original ZIP intact; it contains code, docs, tests, rendered samples and `detail-spec.xlsx` |
| Reference PDF drawings | Visual acceptance target | Original/high-resolution PDFs with all relevant floor plans, dimensions, furniture, door, finish and ceiling sheets; legible at 100% zoom |
| Representative project file/state | Real-world validation | At least one ordinary floor and one large/complex floor with actual dimensions, zones, columns, doors, cores and furniture inputs |

## Strongly recommended project information

- Which PDF pages/sheets are authoritative for each floor and drawing type; identify any superseded pages.
- Drawing scale, units, north/orientation, floor names, floor-to-floor levels and any plan rotation.
- Dimensioned floor boundary, grid/column schedule, wall types/thicknesses, window/glazing locations and façade mullions.
- Door schedule: clear width, leaf count, swing/slide, fire rating and accessible hardware where applicable.
- Room/space schedule: use, desired capacity, target area, furniture/equipment, privacy/glazing preferences and adjacency rules.
- Core schedule: toilets by fixture count and accessible layout, stairs, lifts, shafts, electrical, AHU, server, UPS and fire-control spaces.
- Furniture standards: desk/table sizes, chair clearances, pedestals, screens, storage and manufacturer-specific symbols only when licensed/owned.
- Finish schedule: floor materials/patterns, skirting, ceiling type/height, lighting codes/grid, sprinklers, diffusers and other reflected-ceiling services.
- Kitchen/cafeteria/pantry and gym/recreation equipment schedules with footprints and service clearances.
- Required local building/fire/accessibility code, jurisdiction and the exact project/client rules for corridor widths, travel distances, occupant loads and egress. Do not rely on generic assumptions.
- Level/FFL data, ramps, raised-floor details, access-control/switch points and site notes where required.

## Reference quality guidance

- Prefer PDFs exported from the original CAD/BIM source, not compressed screenshots.
- Include the full page and a close-up crop for dense areas if small dimensions/text become unreadable.
- Preserve page numbers, scale bars and revision/date metadata so the correct sheet can be identified. Do not crop out drawing context.
- Tell Sonnet which reference is the target when PDFs disagree. It must log conflicting standards rather than silently choose one.

## What the supplied detail pack does and does not provide

**It provides:** original-code furniture symbols; wall/door/core drawing modules; an editable Layout-tab SVG renderer; SVG/DXF sheet writers; a dense desk solver; room-template data; provisional layer/finish/desk standards; basic geometry tests; sample output images.

**It does not yet provide:** validated project-specific room/code standards; full access/egress validation; authoritative finish/ceiling data; detailed service/equipment schedules; curved-wall/furniture support; a wall-finish plan; structured DXF blocks; or PDF export for the new sheets. Its sample PNGs are generated from test fixtures and are not the reference PDFs.
