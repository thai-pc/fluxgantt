---
'@fluxgantt/core': patch
---

Smaller hardening of import and export:

- CSV export also escapes cells that start with a line feed or a full-width `＝＋－＠`, and formula
  characters that follow a `;` (spreadsheets using `;` as the separator start a new cell there).
- `importJson` rejects `__proto__` keys in `meta` and non-ISO calendar annotations in dates, and
  reports a non-string `schemaVersion` and very long `meta` keys cleanly.
