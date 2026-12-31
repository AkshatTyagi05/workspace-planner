# Rules (read once per chat, with ONE phase file)

Project: plain-script HTML/JS app, opens from file://, globals, no build step. Keep it that way.
No git. Do not run git commands.

These tasks OVERRIDE the "do not redesign UI / workflows" line in CLAUDE.md, only for what a phase asks.
Still keep: element ids, public function names, saved-project compatibility, legacy_baseline.json, matrix_rows.json.

Token rules
- Never read whole: app.js, arch.js, engine.js, floors.js, index.html. Use grep -n, then sed -n a small range.
- Never open: CLAUDE_MASTER_PROMPT.md, UPGRADE_LOG.md, *.zip, upgrade-evidence/, reference PDFs (unless the phase says so).
- Do not restate the spec or recap. No plan message. Edit, test, report.
- Edit with targeted replacements, never rewrite a file.
- At most 2 screenshots per phase, one combined image if possible.
- Line numbers below are from commit fe93320. If they moved, grep the name.
- If a test fails twice for the same reason, stop and report the assertion and line.

Tests (run once, at the end of the phase; give verify.js a 10 minute timeout, it is slow)
  node tests/check.js <GROUPS in phase file>
  node tests/browser_smoke.js | tail -n 15
  node tests/verify.js | tail -n 15          (only if engine.js, arch.js, data.js or floors.js changed)
check.js and browser_smoke.js need puppeteer-core and CHROME=/path/to/chrome.
First chat only: copy upgrade/check.js to tests/check.js.

Done = phase checks pass + other tests pass + one look at the real page. Report in under 10 lines.

Progress log (context between chats): upgrade/PROGRESS.md
- At the start of a chat: read it. Do not redo anything marked done. If a phase is "partial", resume from its "Next" line.
- Update it after each finished item (not only at the end), so a cut-off chat loses nothing.
- At the end of the phase: set its status and record the test totals.
- One block per phase, max 8 lines, overwritten in place (no history, no code, no long logs):
    ## P<n> — done | partial | not started
    Changed: file (function) - what, in a few words
    Tests: check.js x/y, smoke x/y, verify x/y
    Decisions: anything a later phase must respect
    Open / Next: what is left, or what failed
