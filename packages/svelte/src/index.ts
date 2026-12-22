// @fluxgantt/svelte — public entry.
export { default as FluxGantt } from './FluxGantt.svelte';
export { createFluxGantt } from './create-flux-gantt.svelte.js';
export type {
  FluxGanttConfig,
  FluxGanttDivAttributes,
  FluxGanttProps,
  FluxGanttRef,
  // The result type shares its name with the component, so it is exported under another one.
  FluxGantt as CreateFluxGanttResult,
} from './types.js';

export type {
  GanttInstance,
  GanttConfig,
  GanttEventMap,
  GanttEventName,
  UnsubscribeFn,
  TaskActivatedPayload,
  TaskContextRequestedPayload,
  TaskUpdatedPayload,
  TaskHitPart,
  Task,
  TaskId,
  TaskInput,
  TaskPatch,
  Dependency,
  DependencyId,
  DependencyInput,
  DateInput,
  ViewMode,
  Density,
  WorkingCalendar,
} from '@fluxgantt/core';
