# workspace-planner Rules

## Environment & Tooling
- Git is NOT installed in this environment. Never run `git status`, `git diff`, `git commit`, `git checkout`, or any `git *` command.
- Run verification with:
  - `node tests/verify.js | tail -n 30`
  - `node tests/browser_smoke.js | tail -n 30`

## Non-Negotiable Constraints
- Do NOT redesign, rename, remove, or break existing UI layout, panels, buttons, workflows, or public APIs across `arch.js`, `engine.js`, `app.js`, `index.html`, `data.js`, `import.js`, `export.js`, and `assistant.js`.
- Preserve backward compatibility with `tests/legacy_baseline.json` and `tests/matrix_rows.json`.
- Keep new architectural/floor/entrance/door features additive with safe fallbacks.

## Token & Cache Hygiene
- Read only targeted line ranges (`grep`/`sed` or specific slices); never dump entire large files.
- Max 2 test/fix attempts per task; if still failing, stop and report the exact failing assertion/line.
- Output concise diff summaries + pass/fail results only (no long recaps).
