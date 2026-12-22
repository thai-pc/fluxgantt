// Inputs, outputs and lifecycle shared by `<fg-gantt>` and the grid components.
import {
  Directive,
  ElementRef,
  NgZone,
  afterNextRender,
  inject,
  input,
  output,
} from '@angular/core';
import type { OnInit, OutputEmitterRef, Signal } from '@angular/core';
import type {
  Dependency,
  DependencyId,
  GanttConfig,
  Task,
  TaskActivatedPayload,
  TaskContextRequestedPayload,
  TaskId,
  TaskUpdatedPayload,
  UnsubscribeFn,
} from '@fluxgantt/core';
import { CONFIG_DISPOSITION } from './gantt-config';
import { ɵcreateGanttController } from './controller';
import type { ɵGanttController, ɵGanttPlugin } from './controller';
import type {
  FluxGanttInstance,
  TaskMovedEvent,
  TaskProgressedEvent,
  TaskResizedEvent,
  UseFluxGanttConfig,
} from './types';

/** `<fg-gantt readOnly>` is `true`, `[readOnly]="x"` passes through, unset stays unset. */
export function ɵoptionalBoolean(value: boolean | '' | undefined): boolean | undefined {
  return value === '' ? true : value;
}

/** Compile error the moment core adds a `GanttConfig` key with no matching input. */
type ConfigInputs = {
  readonly [K in keyof GanttConfig]-?: Signal<GanttConfig[K] | undefined>;
};

@Directive()
export abstract class ɵFluxGanttBase<I extends FluxGanttInstance = FluxGanttInstance>
  implements OnInit, ConfigInputs
{
  // Every input is read once, at creation, except `theme` (reactive) and `onTaskChange` (latest).
  readonly tasks = input<GanttConfig['tasks']>();
  readonly dependencies = input<GanttConfig['dependencies']>();
  readonly calendar = input<GanttConfig['calendar']>();
  readonly viewMode = input<GanttConfig['viewMode']>();
  readonly density = input<GanttConfig['density']>();
  readonly locale = input<GanttConfig['locale']>();
  readonly ariaLabel = input<GanttConfig['ariaLabel']>();
  readonly messages = input<GanttConfig['messages']>();
  readonly theme = input<GanttConfig['theme']>();
  readonly canvasViewportHeight = input<GanttConfig['canvasViewportHeight']>();
  readonly readOnly = input(undefined, { transform: ɵoptionalBoolean });
  readonly enableDependencyDrag = input(undefined, { transform: ɵoptionalBoolean });
  readonly rtl = input(undefined, { transform: ɵoptionalBoolean });
  readonly enableCriticalPath = input(undefined, { transform: ɵoptionalBoolean });
  readonly schedulingMode = input<GanttConfig['schedulingMode']>();
  readonly historyLimit = input<GanttConfig['historyLimit']>();
  readonly initialCollapsed = input<GanttConfig['initialCollapsed']>();
  readonly rollup = input<GanttConfig['rollup']>();
  readonly onTaskChange = input<GanttConfig['onTaskChange']>();

  readonly taskAdded = output<Task>();
  /** Field-level change of an existing task, including cascade shifts and undo/redo. @beta */
  readonly taskUpdated = output<TaskUpdatedPayload>();
  readonly taskMoved = output<TaskMovedEvent>();
  readonly taskResized = output<TaskResizedEvent>();
  readonly taskProgressed = output<TaskProgressedEvent>();
  readonly taskRemoved = output<TaskId>();
  readonly dependencyAdded = output<Dependency>();
  readonly dependencyRemoved = output<DependencyId>();
  readonly criticalPathComputed = output<readonly TaskId[]>();
  /** Double-click, Enter on a leaf row, or F2. Fires in `readOnly` charts too. */
  readonly taskActivated = output<TaskActivatedPayload>();
  /** Call `preventDefault()` synchronously to suppress the native menu. */
  readonly taskContextRequested = output<TaskContextRequestedPayload>();
  /** After the chart is mounted (browser only). */
  readonly ready = output<I>();

  private readonly zone = inject(NgZone);
  private readonly controller: ɵGanttController<I>;

  /** The full instance. Undefined before `ngOnInit`. */
  readonly instance: Signal<I | undefined>;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    this.controller = ɵcreateGanttController<UseFluxGanttConfig, I>(
      () => this.readConfig(),
      this.plugin(),
    );
    this.instance = this.controller.instance;
    // Never runs on the server, so SSR renders an empty host element.
    afterNextRender(() => {
      if (this.controller.mount(host)) this.emit(this.ready, this.instance()!);
    });
  }

  ngOnInit(): void {
    this.controller.create((instance) => this.bridge(instance));
  }

  /** Overridden by the grid components. Called from the constructor: must not read fields. */
  protected plugin(): ɵGanttPlugin<UseFluxGanttConfig, I> | undefined {
    return undefined;
  }

  /** Extra config fields of the grid components. */
  protected extraConfig(): object {
    return {};
  }

  /** Emits inside Angular's zone: core's DOM listeners run outside it. Stays synchronous. */
  protected emit<T>(ref: OutputEmitterRef<T>, value: T): void {
    this.zone.run(() => ref.emit(value));
  }

  protected bridge(instance: I): UnsubscribeFn[] {
    return [
      instance.on('task:added', (task) => this.emit(this.taskAdded, task)),
      instance.on('task:updated', (payload) => this.emit(this.taskUpdated, payload)),
      instance.on('task:moved', (task, prevStart) =>
        this.emit(this.taskMoved, { task, prevStart }),
      ),
      instance.on('task:resized', (task, prevDuration) =>
        this.emit(this.taskResized, { task, prevDuration }),
      ),
      instance.on('task:progressed', (task, prevProgress) =>
        this.emit(this.taskProgressed, { task, prevProgress }),
      ),
      instance.on('task:removed', (taskId) => this.emit(this.taskRemoved, taskId)),
      instance.on('dependency:added', (dep) => this.emit(this.dependencyAdded, dep)),
      instance.on('dependency:removed', (depId) => this.emit(this.dependencyRemoved, depId)),
      instance.on('critical-path:computed', (ids) => this.emit(this.criticalPathComputed, ids)),
      instance.on('task:activated', (payload) => this.emit(this.taskActivated, payload)),
      instance.on('task:context-requested', (payload) =>
        this.emit(this.taskContextRequested, payload),
      ),
    ];
  }

  private readConfig(): UseFluxGanttConfig {
    const config: Record<string, unknown> = {};
    for (const key of Object.keys(CONFIG_DISPOSITION) as (keyof GanttConfig)[]) {
      const value: unknown = this[key]();
      if (value !== undefined) config[key] = value;
    }
    return Object.assign(config, this.extraConfig()) as UseFluxGanttConfig;
  }
}
