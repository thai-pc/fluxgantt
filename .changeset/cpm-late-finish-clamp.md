---
'@fluxgantt/core': patch
---

Fix the critical path for start-to-start and start-to-finish links (and large leads): a task's late
finish no longer passes the project end. Before, the task that decided the project end could report
positive slack and not be marked critical.
