---
'@fluxgantt/core': patch
---

Canvas scroll, resize and focus repaints reuse the layout (time range, rows, grid columns, bars) instead of recomputing it every frame: about 100-170 ms down to 6 ms per frame at 2,100-10,000 tasks over 700 days.
