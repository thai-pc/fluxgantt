---
'@fluxgantt/core': patch
---

The chart no longer drops out of the Tab order when the focused row is collapsed away or removed: the roving tab stop moves to the nearest visible ancestor, or, for a removed row, to the row now at its position (the first row if focus was outside the chart).
