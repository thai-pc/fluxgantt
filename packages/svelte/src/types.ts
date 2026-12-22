// Public prop/config/result types for @fluxgantt/svelte (.claude/work/spec-svelte-wrapper.md).
import type { HTMLAttributes } from 'svelte/elements';
import type { RenderCapability } from '@fluxgantt/core/render';
import type { ViewportCapability } from '@fluxgantt/core/viewport';
import type { ThemeCapability } from '@fluxgantt/core/theme';
import type {
  DateInput,
  Dependency,
  DependencyId,
  GanttConfig,
  GanttInstance,
  Task,
  TaskActivatedPayload,
  TaskContextRequestedPayload,
  TaskId,
  TaskUpdatedPayload,
} from '@fluxgantt/core';

/**
 * Config of `createFluxGantt`: `GanttConfig` plus one callback per bridged event. Every `GanttConfig`
 * field is read once, at construction, except `theme` (reactive, defaults to `'light'` here, not core's
 * `'auto'`) and `onTaskChange`. All callbacks are read when the event fires, so the latest one wins.
 */
export interface FluxGanttConfig extends GanttConfig {
  readonly onTaskAdded?: (task: Task) => void;
  /** Field-level change of an existing task. Not fired for `addTask`/`removeTask`. @beta */
  readonly onTaskUpdated?: (payload: TaskUpdatedPayload) => void;
  readonly onTaskMoved?: (task: Task, prevStart: DateInput) => void;
  readonly onTaskResized?: (task: Task, prevDuration: number) => void;
  readonly onTaskProgressed?: (task: Task, prevProgress: number) => void;
  readonly onTaskRemoved?: (taskId: TaskId) => void;
  readonly onDependencyAdded?: (dependency: Dependency) => void;
  readonly onDependencyRemoved?: (dependencyId: DependencyId) => void;
  readonly onCriticalPathComputed?: (criticalTaskIds: readonly TaskId[]) => void;
  /** Double-click, Enter on a leaf row, or F2. Fires in `readOnly` charts too. */
  readonly onTaskActivated?: (payload: TaskActivatedPayload) => void;
  /** Right-click, ContextMenu / Shift+F10, or touch long-press. Call `payload.preventDefault()`
   *  synchronously to suppress the native menu. */
  readonly onTaskContextRequested?: (payload: TaskContextRequestedPayload) => void;
}

/** The instance the wrapper composes: the full `GanttInstance` plus the render, viewport and theme mixins. */
export type FluxGanttRef = GanttInstance & RenderCapability & ViewportCapability & ThemeCapability;

/** What `createFluxGantt` returns. */
export interface FluxGantt<I extends FluxGanttRef = FluxGanttRef> {
  /** Created once, usable before (and without) a mounted chart. */
  readonly instance: I;
  /** Attachment that mounts the chart into an element: `<div {@attach gantt.attach}></div>`. */
  readonly attach: (node: HTMLElement) => () => void;
}

/** HTML attributes of the root `<div>` of the components. `style` must be a string. */
export type FluxGanttDivAttributes = Omit<
  HTMLAttributes<HTMLDivElement>,
  'children' | 'aria-label' | 'style'
> & { readonly style?: string | null | undefined };

/** Props of `<FluxGantt>`. */
export type FluxGanttProps = FluxGanttConfig & FluxGanttDivAttributes;
