---
'@fluxgantt/core': patch
---

Fix a column resize drag being lost on the SVG chart when it was released before the drag code had
loaded: the width stayed unchanged and the guide line stayed on screen.
