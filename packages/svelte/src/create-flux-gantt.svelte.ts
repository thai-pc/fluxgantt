// `createFluxGantt`: the lower layer `<FluxGantt>` wraps.
//
// A Svelte component's script runs once per instance, so the `GanttInstance` is created exactly once and
// every `GanttConfig` field is construction-time only, except `theme` (synced with `setTheme`) and the
// callbacks (read from `config` when the event fires). `config` must therefore be a live object: the
// component passes its `$props()` object, other callers can use getters.
//
// The returned `attach` is a Svelte attachment. Attachments run inside an effect, so everything that must
// not remount the chart when it changes is read under `untrack`; each reactive input gets its own effect.
import { untrack } from 'svelte';
import { createGantt } from '@fluxgantt/core';
import { withRender } from '@fluxgantt/core/render';
import { withInteraction } from '@fluxgantt/core/interaction';
import { withEditHooks } from '@fluxgantt/core/edit-hooks';
import { withViewport } from '@fluxgantt/core/viewport';
import { withTheme } from '@fluxgantt/core/theme';
import { withRtl } from '@fluxgantt/core/rtl';
import type { UnsubscribeFn } from '@fluxgantt/core';
import { pickConstructionConfig, syncTheme } from './gantt-config.js';
import type { FluxGantt, FluxGanttConfig, FluxGanttRef } from './types.js';

// No `@types/node` dependency; bundlers replace the `process.env.NODE_ENV` expression statically.
declare const process: { readonly env: { readonly NODE_ENV?: string } };

/**
 * Internal seam for the opt-in grid entries; not exported from any package entry. `compose` adds mixins
 * before `withRtl` goes on top. The default entry passes none, so it never imports grid code.
 */
export interface GanttPlugin<C extends FluxGanttConfig, I extends FluxGanttRef> {
  readonly compose: (instance: FluxGanttRef, config: C) => I;
  /** Names the component in the "invalid initial config" error. */
  readonly label: string;
  /** Extra event callbacks. */
  readonly bridge: (instance: I, config: C) => UnsubscribeFn[];
  /** Called once at creation. The returned function runs inside the attachment (it may create
   *  effects) and returns its cleanup. */
  readonly sync: (instance: I, config: C) => () => () => void;
}

/**
 * Creates a Gantt instance and the attachment that mounts it. Call it in a component's script.
 * Unmounting never destroys the instance, so it can be attached again.
 */
export function createFluxGantt(config: FluxGanttConfig): FluxGantt {
  return createGanttWith(config);
}

/** Shared body of `createFluxGantt` and the grid variants (see `GanttPlugin`). */
export function createGanttWith<C extends FluxGanttConfig, I extends FluxGanttRef = FluxGanttRef>(
  config: C,
  plugin?: GanttPlugin<C, I>,
): FluxGantt<I> {
  let instance: I;
  try {
    // IO (`/io`) is deliberately not composed: the wrapper has no import/export surface.
    // `withRtl` returns at once unless `rtl === true`.
    const composed = withTheme(
      withViewport(
        withEditHooks(
          withInteraction(
            withRender(
              createGantt({
                ...pickConstructionConfig(config),
                // Constructed light so no `matchMedia` listener is armed before mount (or on the
                // server); the real theme is applied by the attachment.
                theme: 'light',
                onTaskChange: (task, prev) => config.onTaskChange?.(task, prev),
              }),
            ),
          ),
        ),
      ),
    );
    // Without a plugin `I` is `FluxGanttRef` (the default), so the cast only restates that.
    instance = withRtl(plugin?.compose(composed, config) ?? (composed as I));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `[@fluxgantt/svelte] invalid initial config passed to ${plugin?.label ?? 'createFluxGantt/<FluxGantt>'}: ${message}`,
      err instanceof Error ? { cause: err } : undefined,
    );
  }

  const bridge = (): UnsubscribeFn[] => [
    instance.on('task:added', (task) => config.onTaskAdded?.(task)),
    instance.on('task:updated', (payload) => config.onTaskUpdated?.(payload)),
    instance.on('task:moved', (task, prevStart) => config.onTaskMoved?.(task, prevStart)),
    instance.on('task:resized', (task, prevDuration) => config.onTaskResized?.(task, prevDuration)),
    instance.on('task:progressed', (task, prev) => config.onTaskProgressed?.(task, prev)),
    instance.on('task:removed', (taskId) => config.onTaskRemoved?.(taskId)),
    instance.on('dependency:added', (dep) => config.onDependencyAdded?.(dep)),
    instance.on('dependency:removed', (depId) => config.onDependencyRemoved?.(depId)),
    instance.on('critical-path:computed', (ids) => config.onCriticalPathComputed?.(ids)),
    instance.on('task:activated', (payload) => config.onTaskActivated?.(payload)),
    instance.on('task:context-requested', (payload) => config.onTaskContextRequested?.(payload)),
    ...(plugin?.bridge(instance, config) ?? []),
  ];
  // Subscribed before the first mount: `mount()` synchronously emits the initial `critical-path:computed`.
  let unsubs = bridge();
  const pluginSync = plugin?.sync(instance, config);
  const initialTasks = config.tasks;
  const initialDependencies = config.dependencies;

  const attach = (node: HTMLElement): (() => void) => {
    const theme = $derived(config.theme ?? 'light');
    untrack(() => {
      if (unsubs.length === 0) unsubs = bridge();
      syncTheme(instance, theme);
      instance.mount(node);
    });
    $effect(() => {
      const next = theme;
      untrack(() => syncTheme(instance, next));
    });
    const stopSync = pluginSync?.();
    warnIdentityChanges(config, initialTasks, initialDependencies);

    return () => {
      stopSync?.();
      for (const unsub of unsubs) unsub();
      unsubs = [];
      // Not `destroy()`: `mount()` is a permanent no-op after it.
      instance.unmount();
    };
  };

  return { instance, attach };
}

/** One dev warning each when `tasks` / `dependencies` change identity; they are initial values only. */
function warnIdentityChanges(
  config: FluxGanttConfig,
  tasks: FluxGanttConfig['tasks'],
  dependencies: FluxGanttConfig['dependencies'],
): void {
  try {
    if (process.env.NODE_ENV !== 'production') {
      let warnedTasks = false;
      let warnedDependencies = false;
      $effect(() => {
        if (warnedTasks || config.tasks === tasks) return;
        warnedTasks = true;
        console.warn(
          '[@fluxgantt/svelte] `tasks` changed identity after the instance was created. It is only ' +
            'the initial value (uncontrolled): mutate via `instance` (`addTask`/`updateTask`/' +
            '`removeTask`), or remount with `{#key}`.',
        );
      });
      $effect(() => {
        if (warnedDependencies || config.dependencies === dependencies) return;
        warnedDependencies = true;
        console.warn(
          '[@fluxgantt/svelte] `dependencies` changed identity after the instance was created. Same ' +
            'uncontrolled contract as `tasks`: use `linkTasks`/`unlinkTasks`.',
        );
      });
    }
  } catch (e) {
    if (!(e instanceof ReferenceError)) throw e;
  }
}
