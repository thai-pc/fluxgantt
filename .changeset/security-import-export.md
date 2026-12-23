---
'@fluxgantt/core': patch
---

Security fixes for untrusted data:

- A far-future date no longer makes rendering throw (which also left a rejected-looking `importJson`
  applied). The time grid now stops at 20,000 days.
- `importCsv` applies its limits while splitting the file, so a small hostile file cannot run the
  process out of memory.
- A control character in a task name no longer produces an unreadable SVG or a failing PNG export.
