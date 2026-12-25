---
'@fluxgantt/core': patch
---

Fix JSON and CSV import/export problems.

- `importCsv` no longer merges rows silently: a quote in the middle of an unquoted field is an ordinary character, and an unterminated quoted field or text after a closing quote is now rejected.
- `importCsv` and `importJson` accept a leading byte order mark, and `importCsv` ignores blank lines at the end.
- Importers accept the `rgb()`, `rgba()`, `hsl()` and `hsla()` colors the renderers paint, so an exported chart can be imported again.
- CSV export also guards a formula trigger that follows a line break inside a cell (or quotes after a `;` or line break). A multi-line note with a line starting with `-` or `+` now gets a `'` in front of that line.
- Exports leave out a non-finite `priority` or `duration`, which the importers reject.
