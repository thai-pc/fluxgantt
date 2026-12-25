---
'@fluxgantt/vue': minor
'@fluxgantt/react': patch
---

`useFluxGantt` (and the grid hooks and composables) now follows its container element: a chart whose
container appears after the first render, or is replaced, mounts there instead of staying blank.

Vue: the `<FluxGantt>` template ref now has `instance`, the real `GanttInstance`. Pass it to core
mixins (`withIo(ganttRef.value.instance)`); passing the ref itself throws. Existing method calls on
the ref are unchanged.

Beta: `FluxGanttGridRef` and `FluxGanttGridEditingRef` also type `instance` with their grid capabilities.
Additive for `FluxGanttRef` and `useFluxGantt().instance`: the same members as before, plus `instance`.

READMEs: Temporal polyfill setup and server rendering notes; `rtl` and `enableCriticalPath` in the
list of construction-time props.
