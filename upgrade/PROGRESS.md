# Progress

## P1 — done
Changed: planning/refit.js (columns move only when the block fits); app.js plateChanged/plateSync/plateRetry, go, fUndo, deskShort; import.js; detail/site.js (dtSite: site, planting, decking, coping, drains); detail/ui.js + sheets.js (all floors)
Tests: check.js C 3/3 (Generate click skipped, #btnGenerate is P2), smoke 32/32, verify 3551/3551, detail_browser 201/201, sheets_browser 33/33
Decisions: S.floor.plate stays out of planSig/optKey/flKey. REFIT.ok === false blocks Generate: P2's generateLayouts() must check it. Terrace has no ceiling / wall finish sheet. detail_browser.js now expects ground + terrace detailed.
Open / Next: run check.js B and C unmodified once P2 adds #btnGenerate. Windows: smoke needs a C:\\tmp folder.

## P2 — done
Changed: planning/flow.js (new: validation, tabs, Enter/auto-advance, showInputs, generateLayouts, keepLayout); app.js go, renderPlan, invalidate, readDims, setCoreLock, floorRun, floorSet, renderOptions, optSetArch, save/load; assistant.js (aiEditPlan, generate_layouts tool); detail/ui.js dtuFloors; index.html (#inputSummary, #planMain, CSS); tests call generateLayouts() after go(5)
Tests: check.js A 6/6, B 14/14, C 3/3, smoke 32/32, detail_browser 201/201, sheets_browser 33/33, verify 3551/3551
Decisions: S.generated and S.done are saved but not in planSig. Input changes must call invalidate() (sets FLOW.stale, puts hand edits in FLOW.held); set PLAN = null only for floor switches and Step 5 layout controls. Keep is not offered after an outline change. Assistant layout edits are refused until a layout is on screen.
Open / Next: none.

## P3 — done
Changed: planning/shell.js (new: docking, side tabs, popovers, zoom, Esc/Tab focus); index.html (Step 5 markup, CSS); app.js (edState/edUndo/edRedo/edDrop, positionDel, drawSel, floorCheckNow, renderFloors, keys); edUndo(true) on refused edits in assistant.js, import.js; detail/ui.js edDrop; flow.js
Tests: check.js D 5/5, smoke 32/32, verify 3554/3554, detail_browser 201/201, sheets_browser 33/33 (smoke opens #floorMgrBtn first; verify loads shell.js)
Decisions: redo list lives on ED.undo.redo. #selDel is now the floating bar holding #edRot #edDup #edDel. #floorBar moves between #floorHome and #levelSlot (uiDock). Change toolbar text with btnText(). Furniture W/D are read-only.
Open / Next: P4 adds the Grid and Snap controls to #viewTools; the toolbar is full at 1440, so shorten or hide labels there.

## P4 — done
Changed: planning/snap.js (new); app.js (snapPt/snapBy/snapAxis/snapSize, gridSync, gridSet, floorO, floorDrag, objDrag, keys, Inspect X/Y, renderFloor, renderPlan); detail/screen.js (opt.grid); index.html (Grid + Snap in both toolbars, labels hidden below 1600 px); tests/verify.js loads snap.js, detail_browser.js has snap checks
Tests: check.js 33/33 (all groups), smoke 32/32, verify 3551/3551 + the 3 optional PDF checks run separately, detail_browser 221/221, sheets_browser 33/33
Decisions: S.grid is in metres and moves to the nearest step when the unit changes; change it with gridSet(). Only renderPlan passes opt.grid, so exports stay clean. Snap off or Alt = 1 cm steps. Columns snap by centre in Step 1. Duplicates keep their old offset.
Open / Next: none.

## P5 — partial
Changed: annotate.js dtTags (corridor width on two lines); engine.js slopedEdges, edgeCuts, decompose, Z-13 booths, boothSeats; arch.js arPieces, archTrimSlopes, arGlazing (sloped and curved sides); floors.js flGaps; cores.js dtToiletNotes; booth in "Add equipment"
Tests: check.js 33/33, smoke 32/32, verify 3554/3554, detail_browser 221/221, sheets_browser 33/33, sheets.test 998, detail 322, walls_cores 2252, dimensions 1886, rooms 270, dense 474 (all pass)
Decisions: straight outlines are split exactly as before; booths only with the architectural layer on (P.booths) and only in the last cafeteria row. D3 is toilet fittings: the shortfall is noted on the furniture sheet, because toilet rooms keep the size the user drew.
Open / Next: curved desk runs, then free-form inner walls (one chat each). Still different from the PDFs: wall banquettes and curved counters, toilet numbers (D3), unused strips beside slopes, names over furniture on crowded floors (D2).
