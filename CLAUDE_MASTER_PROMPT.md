# Workspace Planner — detailed drawing upgrade

You are upgrading the existing **Workspace Planner**. Make the Layout tab's plan read like a complete, professional architectural office fit-out drawing while preserving the app's existing editing behaviour, architecture and public interfaces. Use the supplied reference PDFs as the visual benchmark. Work incrementally, prove changes with tests and rendered comparisons, and never invent missing project or code information.

## Inputs

Expected attachments:
1. `current directory` — current application; source of truth for existing behaviour and constraints.
2. `wp-detail-pack.zip` — first-draft drawing and planning modules, specs, tests and rendered samples.
3. `reference-pdfs.zip` — as part of the reference set. These PDFs are the authoritative visual benchmark. Compare drawing content, not title blocks/project metadata.
4. Any project-specific standards, plans or schedules supplied by the user.

### Reference PDF discovery and handling — mandatory
- After locating the project and detail-pack archives, locate the reference PDFs by their filename pattern: `A3*.pdf` (case-insensitive; names start with `A3` and have a `.pdf` extension). Check the supplied attachment/workspace locations and the project handoff directory; do not search unrelated system folders.
- Enumerate every match. Record each exact filename, page count, page size/orientation and the drawing type/content of each relevant page. Do not choose one PDF arbitrarily or ignore additional matching PDFs.
- Inspect every page in every matching PDF before deciding which pages apply. Render pages to images at a resolution that makes lineweights, text, dimensions, symbols and hatches legible. If a PDF has multiple sheets, identify the sheet/page numbers and map each relevant sheet to the corresponding Layout-tab or output-sheet content.
- Use the PDFs as visual references, not as permission to copy third-party CAD blocks or drawings. Recreate the required details with original code and editable vector geometry.
- Compare like with like: match scale, orientation and crop where possible; compare the drawing area and relevant details. Exclude title blocks, project metadata, revision panels and other areas that the app is explicitly not meant to show. Do not compare unrelated sheet types as though they were the same deliverable.
- Maintain a reference index in `UPGRADE_LOG.md`: filename, page/sheet, drawing type, details required, corresponding app view/sheet, and inspection status. Keep a difference register for each applicable reference page.
- If no `A3*.pdf` file is found, or a matching file cannot be opened/rendered, state the exact problem and do not claim a reference comparison or visual match. Continue only with work that does not depend on the unavailable reference. Do not silently substitute sample PNGs from the detail pack.

If an expected file is absent or unreadable, identify it precisely. Do not pretend to have inspected it. You may continue work that does not depend on the missing input, but cannot claim a reference match or code compliance without the required evidence.

## Source-of-truth order

1. Project `CLAUDE.md` governs repository workflow and constraints.
2. Current project code, tests and user-provided project data govern existing behaviour and actual geometry.
3. All supplied `A3*.pdf` reference PDFs govern visual detailing and drawing conventions, except where they conflict with explicit instructions below. When the references disagree with one another, record the conflict by filename/page and do not silently choose a value or convention; prefer an explicit project standard or ask for clarification before implementing the disputed detail.
4. `wp-detail-pack/README.md`, every file in `wp-detail-pack/docs/`, its source modules, tests, samples and `spec/detail-spec.xlsx` describe the proposed implementation.
5. General knowledge is a fallback only; label any assumptions and never present them as project facts or local code requirements.

Resolve conflicts in favour of the higher-ranked source. Explicit hard constraints in this prompt override reference PDFs.

## Non-negotiable constraints

- Read the project's `CLAUDE.md` in full before touching files. Follow it exactly. In particular: **no Git commands**, targeted code reads, no UI redesign/removal, no public API changes, and keep `legacy_baseline.json` and `matrix_rows.json` passing.
- Do not rewrite the app in React/Svelte, add Vite/a build step, or introduce dependencies just for this work. Keep the existing plain-JavaScript/script-tag architecture and browser-openable app.
- Do not draw a title block, project details or invented metadata on the Layout tab. The app owns project details. Ignore/remove those areas when comparing reference PDFs.
- The Layout tab is the primary deliverable. Its geometry must remain vector-based and editable through existing app interactions; never flatten it to an image or replace the current editor.
- Preserve all existing UI, data structures, IDs, selectors, event hooks, saved-project compatibility and public APIs unless a specific change is essential and demonstrated safe.
- Do not copy third-party CAD blocks, symbols or drawings. Recreate required symbols with original code.
- Treat detail-pack code as a **first draft**, not trusted production code. Inspect it, adapt/fix it and report meaningful changes.
- Never invent dimensions, materials, occupancy, wall types, door ratings, service equipment, levels, clearances or regulatory rules. Use supplied values; otherwise record the missing input and use a clearly marked non-authoritative placeholder only where safe.
- A visually convincing plan is not proof of accessibility, fire or building-code compliance. Verify against project-supplied rules and jurisdiction; otherwise flag for qualified review.

## Operating protocol

1. **Audit first; do not edit yet.** Inspect the project archive/tree and `CLAUDE.md`. Then read the detail pack's `README.md`, all `docs/*.md`, `spec/room_templates.json`, all sheets in `spec/detail-spec.xlsx`, `tests/detail.test.js`, and only the relevant implementation modules. Inspect the sample Layout screenshot and rendered sheet PNGs as examples, not as authoritative reference drawings. Avoid dumping or reading unrelated project code.
2. Establish the project root and verify all expected files/commands. Record Node/browser versions only if they affect execution. Do not install packages or alter dependencies merely to make a preferred test tool work.
3. Before any edit, run the baseline with exit status preserved, e.g. `set -o pipefail; node tests/verify.js 2>&1 | tee /tmp/workspace-planner-baseline.log | tail -n 30`. Record pass/fail counts and existing failures. Do not hide a failing baseline.
4. Create or maintain `UPGRADE_LOG.md` in the project root. Keep it factual and compact: baseline, reference-PDF index (exact `A3*.pdf` filenames and page mapping), phase/status, files changed, decisions, tests and exit codes, screenshot/render locations, known defects, missing inputs and next phase. This is the continuity record; update it before stopping or before context compaction.
5. Implement **one phase only per run**. After its acceptance checks, stop and report so the user can review before the next phase. Do not silently continue to the next phase or make unrelated refactors.
6. Prefer small, targeted patches. Inspect relevant call sites and tests before changing a contract. Keep existing functions/exports stable. Do not paste huge source files into reports.
7. If an input is missing, continue independent work, but do not fabricate the dependent detail. Record the exact field/document/value needed in `UPGRADE_LOG.md` and the final report.

## Required implementation phases

### Phase 1 — Detailed drawing in the editable Layout tab

Follow `docs/INTEGRATION.md` and `docs/ARCHITECTURE.md`.

- Integrate `detail/` as plain browser scripts. Load in the documented order **before `app.js`**: `standards`, `geom`, `symbols`, `walls`, `cores`, `annotate`, `sheets`, `output`, `screen`.
- Make only the documented `app.js` changes: enable the detail flag in the Layout rendering options and add the guarded `detailPlanSVG(plan, opt)` path at the specified point in `planSVGString`.
- Keep thumbnails, existing SVG/DXF exports and non-Layout views on their existing path. Preserve the documented `floorKind` fallback for ground/terrace until dedicated symbols are implemented.
- Preserve the editing integration contract exactly: `rect.zone[data-z]`, `g.furn[data-z][data-f]`, `g.bel[data-ex|data-col]`, and `line.door-hit[data-door]`, plus any other selectors/event hooks used by the project. Inspect the real event handlers before changing SVG grouping or pointer behaviour.
- Keep drawing geometry derived from the current plan without mutating it. `detailPlanSVG` must not modify `plan` or saved project state.
- Every visible object that the app already allows a user to edit must remain selectable and editable. New detail linework must not intercept clicks/drags or obscure hit targets. Keep geometry as semantic SVG/vector elements, not raster images.
- Fix known pack limitations where possible: room-label size/placement and collisions; wall/door redraw during drag; generic toilet cores; angled/non-orthogonal outlines; rotated plans. Do not break the editor to improve appearance.
- Do not add optional sheet-export controls unless they are already part of the requested UI or needed for this phase; no UI redesign.

**Phase 1 tests:**
- Run `node tests/verify.js` and `node <detail-pack>/tests/detail.test.js <project-root>`; preserve and report exit codes.
- Test the actual Layout tab, not only static SVG: select and edit desks/furniture, rooms/zones, columns, cores and doors; drag/move and undo; resize rooms; add/remove areas; rotate; duplicate; lock/unlock; regenerate; switch floors; toggle furniture/labels; zoom and pan. Test touch-sized interaction where practical. If an action does not exist in the app, say so rather than inventing it.
- Test ordinary, large, small, angled/non-orthogonal and rotated layouts where project fixtures/data support them. Check browser console errors and performance.
- Re-render the same real project floors and reference-fixture floors before/after. Compare them side by side against every applicable page in every discovered `A3*.pdf`, at matched scale/orientation and with legible rendering. Use the reference index to ensure no matching PDF or relevant page is skipped. Exclude title blocks and project metadata. List every remaining visible difference with exact PDF filename, page/sheet, region, severity and likely cause. If a reference sheet has no corresponding app view/output yet, record it as outstanding rather than treating it as irrelevant.
- Do not mark Phase 1 complete if core editing is broken, tests regress, or important visual differences remain unreported.

### Phase 2 — Dense desk solver (off by default)

Use `planning/deskfield.js` and `docs/PLANNING_LOGIC.md`.

- Integrate behind an explicit feature/profile option that defaults to **off**. With it off, existing generation and counts must remain unchanged.
- `GEN['Z-01']`, `deskCap` and `deskLen` must use the **same solver and parameters**, so preview/capacity counts match emitted furniture.
- Respect the solver's local `(u,v)` coordinate convention. Convert zones and column obstacles into the same local coordinates; convert solved furniture back through the existing geometry helpers and preserve group IDs.
- Add omitted pedestals/screens only through the existing furniture model and make them editable.
- Cache repeated solver calls by dimensions and all relevant parameters; prove cache keys do not return stale results.
- The solver does not validate access/egress. Keep a corridor around every field, ensure each run end has a continuous route to an exit/corridor, reject invalid layouts, and report the checks. Do not count chair clearance as an aisle.
- Default `minAisle` to **1.2 m**. Use 1.0 m only when the applicable project/jurisdiction rule and client permission are supplied. Do not imply either width is universally code-compliant.
- Compare desk counts before/after on the **same floors and same input state**, including total desks, per-zone counts, aisle assumptions, access/egress warnings and any displaced rooms. Explain gains and trade-offs; do not cherry-pick different floors or variants.
- Keep `legacy_baseline.json`, `matrix_rows.json` and standard tests unchanged with the option off.

### Phase 3 — Room templates, grouping and leftovers

Use `spec/room_templates.json`, the workbook and `docs/PLANNING_LOGIC.md`.

- Implement phone/focus rooms, 4/6/8/10P meeting rooms, 16P conference and cabin templates using the listed contents and dimensions as **provisional starting values**, not code requirements. Validate clearances and supplied project standards before relying on them.
- Support a varied programme mix; avoid repetitive rows of identical rooms/seating.
- Group rooms back-to-back in blocks near cores/floor ends while preserving useful façade/glazing for workstations and valid circulation.
- Merge leftover strips under 2.4 m into neighbouring usable areas where geometrically and functionally valid. Do not leave nominal Flex/spare strips or create unusable residual rooms.
- Implement P10 ranking transparently. Retain the workbook's five criteria and weights (40/15/15/15/15): desk count, m² per desk, spare area, desks within 6 m of glazing, and maximum exit distance. Normalize criteria consistently, maximize/minimize in the appropriate direction, document the formula and tie-breaks, and do not silently change weights.
- Verify actual rendered plans, not only numeric scores. Report desks, room mix/capacities, spare area, façade access and exit-distance metrics for comparable inputs.

### Phase 4 onward — complete `docs/REQUIRED_DETAILS.md`

Work as small reviewable subphases; stop after each one:

- **4A — Walls/openings/cores:** wall types and thicknesses; ledge/double-block walls; windows and façade mullions; correct swing/slide/fire-door geometry; complete toilet layouts by core size (urinals, accessible WC, counters and cubicles); shafts, electrical, AHU, server and UPS rooms with equipment; AV screens, whiteboards and team walls.
- **4B — Dimensions and levels:** room-by-room dimension chains, EQ dimensions, verified/as-site notes, level marks, ramps, raised floors and all required annotations. Never create dimensions from guessed geometry.
- **4C — Floor and reflected-ceiling plans:** material patterns and legends; verified room finishes; levels; coves; fixture types/codes/legends; per-room ceiling heights; sprinklers and grilles. Keep sheet symbols coordinated with the actual plan.
- **4D — Special spaces and equipment:** kitchen/cafeteria counters and equipment, pantry appliances, treadmill/cycle/table games, planters and artwork walls. Use schedules/specs or request missing equipment sizes.
- **4E — Advanced geometry and site detail:** curved walls and furniture runs, access-control/switch points and site notes. Preserve editing, snapping, geometry validity and export fidelity.
- **4F — Drawing outputs:** finish/refine furniture, dimension, door, floor and ceiling sheets; implement the missing wall-finish plan and its legend, structured DXF blocks where needed, and PDF sheet export. Keep project metadata/title-block ownership with the app; do not add project details to the Layout tab.

For every subphase, update the required-detail inventory as `done`, `partial`, `blocked by input` or `not started`. “Drawn” in the pack means a first version exists, not that it meets the PDFs. Do not close the inventory while any item is unverified.

## Technical and drawing-quality acceptance criteria

- **Visual hierarchy:** match the reference PDFs' wall weights, glazing, doors, furniture, symbols, dimensions, annotations, text size, hatches, schedules, spacing and information density. Use `standards.js`/the workbook as a starting point, then reconcile to the PDFs and user standards.
- **Layers/exports:** retain meaningful architectural/furniture layers and consistent lineweights. SVG/DXF output must have finite coordinates, correct units/orientation, no missing entities, and legible text. DXF currently emits LINE entities rather than blocks; improve only when required and regression-tested.
- **Editability:** retain native plan entities, stable IDs, selection hit regions and existing undo/state behaviour. Moving/rotating/resizing objects must keep their detailed drawing attached. Do not let decorative geometry steal input.
- **Geometry:** no overlaps between desks/furniture/walls/doors/columns; no out-of-bounds objects; plausible door swings and circulation; no broken wall joins, stray segments, duplicate lines or label collisions. Handle concave/angled edges where supported and flag unsupported geometry.
- **Safety/access:** verify continuous access to exits and project-required clearances. Explicitly flag blocked exits, dead-end runs, inaccessible rooms and unresolved code inputs. Do not state “compliant” unless supported by provided jurisdiction-specific criteria and a proper review.
- **Data integrity:** preserve old project files and defaults; no mutation of source plan during rendering; no regression in baseline tests; no change in counts/behaviour with new flags off.
- **Reference comparison:** compare all relevant sheets/pages from every `A3*.pdf` against the corresponding app views/outputs and every applicable visible detail. Provide a difference register with exact PDF filename, page/sheet and region, app region, difference, severity (blocker/major/minor), cause and action/status. Account for each discovered PDF and each relevant page in the reference index. “100% match” is not a claim to make while any material difference is unresolved. Explicitly explain intentional deviations, including the omitted title block.

## Important caveats in the supplied pack

- `detail-spec.xlsx` is a reference workbook generated from `detail/standards.js`; its finish defaults are placeholders and the workbook says editing it does not update code.
- `room_templates.json` dimensions were proposed as starting sizes. Validate before use.
- The desk benchmark uses empty rectangles and excludes surrounding corridors and code/access checks. It is not a promised real-floor gain.
- `detail.test.js` verifies SVG/DXF generation, plan immutability and basic solver geometry; it does **not** test the full editor, touch, room resizing, add-area, rotate, duplicate, multiple floors or large-floor performance.
- `samples/*.png` and `sample-layout-tab.png` are pack-generated examples/test fixtures, not a substitute for the user's reference PDFs or actual project-floor output.
- The pack README identifies missing work, including wall finish plan, curved walls, kitchen/gym equipment, site/level details and PDF export. Treat those as outstanding, not completed features.

## Required handoff after each phase

Stop after one phase and provide:
1. **Status:** complete / partial / blocked, with the exact phase and reason.
2. **Changed files:** path + concise purpose; state explicitly if public APIs/UI/data formats changed (expected: no).
3. **Implementation:** what was integrated/fixed and any deliberate non-changes.
4. **Verification:** commands, exit codes and pass/fail counts; existing baseline failures separated from new regressions.
5. **Visual evidence:** paths to before/after screenshots/renders and the reference-difference register. Do not claim a visual check you did not perform.
6. **Editability check:** which user actions were actually tested and which remain untested/failed.
7. **Metrics:** for Phases 2–3, comparable desk counts, room mix, area, circulation and exit/access results.
8. **Missing inputs/risks:** exact inputs needed; provisional assumptions clearly labelled.
9. **Next phase:** one-sentence description only. Then stop and wait for review.

Be precise rather than overconfident. A green test suite does not prove drawing quality; a good screenshot does not prove editability; and neither proves code compliance.
