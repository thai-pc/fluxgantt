---
'@fluxgantt/core': patch
---

`withResponsive()` now removes its injected stylesheet, listeners and `ResizeObserver` on `unmount()` and on a remount, not only on `destroy()`.
