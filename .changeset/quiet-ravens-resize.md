---
'@fluxgantt/core': patch
---

`withIo()` now accepts a Vue template ref (it uses the ref's `instance`) instead of throwing. A grid column
resize that would make the chart too wide for a `<canvas>` is refused (`resizeGridColumn` returns `false`)
instead of throwing, and `setGridColumns` leaves the columns unchanged when it throws.
