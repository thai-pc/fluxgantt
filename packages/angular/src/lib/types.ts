// Public types of @fluxgantt/angular (.claude/work/spec-angular-wrapper.md).
import type { RenderCapability } from '@fluxgantt/core/render';
import type { ViewportCapability } from '@fluxgantt/core/viewport';
import type { ThemeCapability } from '@fluxgantt/core/theme';
import type { DateInput, GanttConfig, GanttInstance, Task } from '@fluxgantt/core';

/** The instance the wrapper creates: the base facade plus rendering, viewport and theme. */
export type FluxGanttInstance = GanttInstance &
  RenderCapability &
  ViewportCapability &
  ThemeCapability;

/** Config of `injectFluxGantt`: identical to `GanttConfig`. */
export type UseFluxGanttConfig = GanttConfig;

/** Payload of the `taskMoved` output (`task:moved` carries two arguments, an output carries one). */
export interface TaskMovedEvent {
  readonly task: Task;
  readonly prevStart: DateInput;
}

/** Payload of the `taskResized` output. */
export interface TaskResizedEvent {
  readonly task: Task;
  readonly prevDuration: number;
}

/** Payload of the `taskProgressed` output. */
export interface TaskProgressedEvent {
  readonly task: Task;
  readonly prevProgress: number;
}
