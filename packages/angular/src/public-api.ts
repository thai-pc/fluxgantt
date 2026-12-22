// @fluxgantt/angular — public entry.
export { FluxGantt } from './lib/flux-gantt';
export { injectFluxGantt } from './lib/inject-flux-gantt';
export type {
  FluxGanttInstance,
  UseFluxGanttConfig,
  TaskMovedEvent,
  TaskResizedEvent,
  TaskProgressedEvent,
} from './lib/types';

// Internal seam for `/grid` and `/grid-editing` (secondary entry points may only share code through
// the package name). `ɵ` marks it private: not a compatibility commitment.
export { ɵFluxGanttBase, ɵoptionalBoolean } from './lib/gantt-base';
export { ɵcreateGanttController } from './lib/controller';
export type { ɵGanttController, ɵGanttPlugin } from './lib/controller';
export { ɵinjectGantt } from './lib/inject-flux-gantt';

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
