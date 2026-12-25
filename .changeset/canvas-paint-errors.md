---
'@fluxgantt/core': patch
---

A paint error no longer escapes the call that triggered it. A mounted Canvas chart that outgrows the browser's `<canvas>` size limit (a far-future task, `zoomTo('day')`) now swaps to SVG and emits `renderer:selected` again, instead of throwing out of the mutation and freezing.
