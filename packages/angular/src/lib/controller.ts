// The framework glue shared by the components and the `inject*` functions: it creates the Gantt
// instance, mounts it outside Angular's zone, and keeps the reactive config fields in step.
import { DestroyRef, NgZone, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Signal } from '@angular/core';
import { createGantt } from '@fluxgantt/core';
import type { UnsubscribeFn } from '@fluxgantt/core';
import { withRender } from '@fluxgantt/core/render';
import { withInteraction } from '@fluxgantt/core/interaction';
import { withEditHooks } from '@fluxgantt/core/edit-hooks';
import { withViewport } from '@fluxgantt/core/viewport';
import { withTheme } from '@fluxgantt/core/theme';
import { withRtl } from '@fluxgantt/core/rtl';
import { pickConstructionConfig, syncTheme } from './gantt-config';
import type { FluxGanttInstance, UseFluxGanttConfig } from './types';

// Defined by the Angular CLI: `false` in production builds, so the warnings and their text are dropped.
declare const ngDevMode: boolean | undefined;

/**
 * Internal seam for the opt-in grid entries (`/grid`, `/grid-editing`). `compose` adds mixins before
 * `withRtl` is applied on top (so `withRtl` stays last); `watch` runs in an injection context and may
 * create effects. The default entry passes none, so it never imports grid code.
 */
export interface ɵGanttPlugin<C extends UseFluxGanttConfig, I extends FluxGanttInstance> {
  readonly label: string;
  compose(base: FluxGanttInstance, config: C, zone: NgZone, latest: () => C): I;
  watch?(instance: Signal<I | undefined>, config: Signal<C>, zone: NgZone): void;
}

export interface ɵGanttController<I extends FluxGanttInstance> {
  /** Undefined until `create()`. */
  readonly instance: Signal<I | undefined>;
  /** Creates the instance (headless: no DOM is touched), then subscribes `bridge`. */
  create(bridge?: (instance: I) => UnsubscribeFn[]): I;
  /** Mounts into `container`. Returns false when there is no instance. */
  mount(container: HTMLElement): boolean;
  unmount(): void;
}

/** Must be called in an injection context. */
export function ɵcreateGanttController<
  C extends UseFluxGanttConfig,
  I extends FluxGanttInstance = FluxGanttInstance,
>(config: () => C, plugin?: ɵGanttPlugin<C, I>): ɵGanttController<I> {
  const zone = inject(NgZone);
  const destroyRef = inject(DestroyRef);
  const instance = signal<I | undefined>(undefined);
  const latest = computed(config);
  const read = (): C => untracked(latest);
  let unsubs: UnsubscribeFn[] = [];
  let seenTasks: unknown;
  let seenDependencies: unknown;

  // `theme` is the one reactive config field core can apply in place. Unset means 'light' (not core's
  // 'auto'), because wrapper charts have always been light; hosts opt in with `theme="auto"`.
  const theme = computed(() => latest().theme ?? 'light');
  effect(() => {
    const current = instance();
    if (!current) return;
    const next = theme();
    untracked(() => zone.runOutsideAngular(() => syncTheme(current, next)));
  });

  if (typeof ngDevMode === 'undefined' || ngDevMode) {
    const tasks = computed(() => latest().tasks);
    const dependencies = computed(() => latest().dependencies);
    effect(() => {
      if (!instance()) return;
      const next = tasks();
      if (next === seenTasks) return;
      seenTasks = next;
      console.warn(
        '[@fluxgantt/angular] `tasks` changed identity after the instance was created. `tasks` is ' +
          'only used as the initial value (uncontrolled) — further changes are ignored. Mutate via ' +
          '`instance` (`addTask`/`updateTask`/`removeTask`) instead.',
      );
    });
    effect(() => {
      if (!instance()) return;
      const next = dependencies();
      if (next === seenDependencies) return;
      seenDependencies = next;
      console.warn(
        '[@fluxgantt/angular] `dependencies` changed identity after the instance was created. Same ' +
          'uncontrolled contract as `tasks` — use `linkTasks`/`unlinkTasks`.',
      );
    });
  }

  plugin?.watch?.(instance.asReadonly(), latest, zone);

  const unmount = (): void => {
    const current = untracked(instance);
    // NOT destroy(): the instance stays usable for a host that kept a reference.
    if (current) zone.runOutsideAngular(() => current.unmount());
  };

  destroyRef.onDestroy(() => {
    for (const unsub of unsubs) unsub();
    unsubs = [];
    unmount();
  });

  return {
    instance: instance.asReadonly(),
    create(bridge) {
      const created = untracked(() =>
        zone.runOutsideAngular(() => {
          const cfg = read();
          seenTasks = cfg.tasks;
          seenDependencies = cfg.dependencies;
          try {
            // `/io` is deliberately not composed (no import/export surface); `/rtl` returns at once
            // unless `rtl === true`.
            const base = withTheme(
              withViewport(
                withEditHooks(
                  withInteraction(
                    withRender(
                      createGantt({
                        ...pickConstructionConfig(cfg),
                        // Constructed light so no OS `matchMedia` listener is armed before mount.
                        theme: 'light',
                        onTaskChange: (task, prev) => {
                          const callback = read().onTaskChange;
                          if (callback) zone.run(() => callback(task, prev));
                        },
                      }),
                    ),
                  ),
                ),
              ),
            );
            return withRtl(plugin?.compose(base, cfg, zone, read) ?? (base as I));
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            throw new Error(
              `[@fluxgantt/angular] invalid initial config passed to ${plugin?.label ?? '<fg-gantt>'}: ${message}`,
              err instanceof Error ? { cause: err } : undefined,
            );
          }
        }),
      );
      // Subscribed before any mount(), which emits the initial `critical-path:computed`.
      unsubs = bridge?.(created) ?? [];
      instance.set(created);
      return created;
    },
    mount(container) {
      const current = untracked(instance);
      if (!current) return false;
      const next = read().theme ?? 'light';
      untracked(() =>
        zone.runOutsideAngular(() => {
          syncTheme(current, next);
          current.mount(container);
        }),
      );
      return true;
    },
    unmount,
  };
}
