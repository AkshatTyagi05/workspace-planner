# What to paste into Claude

Unzip upgrade.zip into your project folder (you get an `upgrade/` folder). Then one NEW chat per phase, in order.
A new chat each time stops old tool output being re-read on every turn. That is where most cache tokens go.

Phase 1
    Read upgrade/RULES.md and upgrade/P1.md, then do it. Copy upgrade/check.js to tests/check.js first. No plan, no recap.

Phase 2
    Read upgrade/RULES.md and upgrade/P2.md, then do it. No plan, no recap.

Phase 3
    Read upgrade/RULES.md and upgrade/P3.md, then do it. No plan, no recap.

Phase 4
    Read upgrade/RULES.md and upgrade/P4.md, then do it. Finish by running node tests/check.js (all groups). No plan, no recap.

Phase 5 (optional, drawing quality)
    Read upgrade/RULES.md and upgrade/P5.md, then do it.

If a chat stops halfway, or you clear it before a phase finishes, open a new chat and paste the same phase message.
`upgrade/PROGRESS.md` tells it what is already done.

If something is wrong afterwards, new chat:
    Read upgrade/RULES.md and upgrade/PROGRESS.md. Bug: <what you did> -> <what you saw> -> <what you expected>. Attach one screenshot.

Tips: don't paste files or logs into the chat; don't ask it to "review the whole project"; keep the same model for a whole phase
(switching mid-chat rebuilds the cache).
