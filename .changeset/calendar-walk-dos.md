---
'@fluxgantt/core': patch
---

Very large lags or dates centuries apart no longer freeze the page: working-hour arithmetic now skips
whole weeks instead of walking every day, with identical results.
