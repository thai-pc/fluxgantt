// `useFluxGantt` — the lower-layer composable `<FluxGantt>` wraps (resolution #1, #2, #5).
//
// A Vue composable's body runs EXACTLY ONCE per owning component instance — `setup()` itself
// only runs once; Vue does not re-invoke it on every reactive update the way React re-invokes
// a hook on every render. This is a load-bearing difference from `@fluxgantt/react`:
//   - No lazy-`useRef`-guard pattern is needed to construct the `GanttInstance` "only once" —
//     this function's top-level `createGantt(...)` call already runs exactly once by
//     construction. Every `GanttConfig` field is therefore construction-time-only (resolution
//     #5) as a side effect of this, EXCEPT `theme` (synced via a `watch` -> `setTheme`) and
//     `onTaskChange` (read at call time). `gantt-config.ts` lists the disposition of each field;
//     nothing about it is something the composable has to defend against re-running.
//   - No `configRef.current = config` "always latest" indirection is needed either. `config`
//     is expected to be a STABLE, LIVE object reference for the composable's whole lifetime —
//     in practice, `<FluxGantt>` passes its own reactive `props` object straight through
//     (never destructured/spread first). Reading `config.onTaskChange` INSIDE a listener
//     closure, at call time, always observes whatever value that property currently holds —
//     true for a Vue reactive proxy (`props`) AND for any plain mutable object, because this
//     is just normal JS property access, not a snapshot. React needs `configRef` only because
//     React hands the hook a BRAND NEW `config` object on every render; Vue never does that.
//
// This composable registers `onMounted`/`onBeforeUnmount` INTERNALLY (parity with react, which
// puts its mount/unmount effect inside the hook, not the component) and calls
// `instance.mount()`/`instance.unmount()` there — NEVER `instance.destroy()` (same rationale
// as react: `gantt.ts`'s `mount()` is a permanent no-op after `destroy()`; nothing about this
// package's lifecycle should risk that). `<FluxGantt>` (the component) registers its OWN,
// SEPARATE `onMounted`/`onBeforeUnmount` pair for the 8 event→emit bridges, because `emit` only
// exists inside a component's `setup()` context — a freestanding composable has no `emit` to
// call. See `FluxGantt.ts` and §6 for how the two hook pairs interleave safely.
import { markRaw, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { createGantt } from '@fluxgantt/core';
import { withRender, type RenderCapability } from '@fluxgantt/core/render';
import { withInteraction } from '@fluxgantt/core/interaction';
import { withEditHooks } from '@fluxgantt/core/edit-hooks';
import { withViewport, type ViewportCapability } from '@fluxgantt/core/viewport';
import { withTheme, type ThemeCapability } from '@fluxgantt/core/theme';
import { withRtl } from '@fluxgantt/core/rtl';
import type { GanttInstance } from '@fluxgantt/core';
import { pickConstructionConfig, syncTheme } from './gantt-config.js';
import type { UseFluxGanttConfig, UseFluxGanttResult } from './types.js';

// Minimal ambient declaration for `process.env.NODE_ENV`, mirroring react's own — this
// package intentionally has no `@types/node` dependency. See use-flux-gantt.ts in
// packages/react for the identical pattern/rationale.
declare const process: { readonly env: { readonly NODE_ENV?: string } };

/** The instance every wrapper composes (see `useGantt`). */
export type BaseInstance = GanttInstance & RenderCapability & ViewportCapability & ThemeCapability;

/**
 * Internal seam for the opt-in grid entries (`@fluxgantt/vue/grid`, `/grid-editing`); NOT exported from
 * any package entry. `compose` adds mixins to the instance before `withRtl` is applied on top (so `withRtl`
 * stays last). The default `useFluxGantt` passes none, so a non-grid consumer never imports grid code.
 */
export interface GanttPlugin<C extends UseFluxGanttConfig, I extends BaseInstance> {
  readonly compose: (instance: BaseInstance, config: C) => I;
  /** Names the component in the "invalid initial config" error. */
  readonly label?: string;
}

/** Creates and owns a Gantt instance for the lifetime of the component. */
export function useFluxGantt(config: UseFluxGanttConfig): UseFluxGanttResult {
  return useGantt(config);
}

/** Shared body of `useFluxGantt` and the grid composables (see `GanttPlugin`). */
export function useGantt<C extends UseFluxGanttConfig, I extends BaseInstance = BaseInstance>(
  config: C,
  plugin?: GanttPlugin<C, I>,
): {
  readonly containerRef: Ref<HTMLDivElement | null>;
  readonly instance: I & { readonly instance: I };
} {
  const containerRef = ref<HTMLDivElement | null>(null);

  let instance: I;
  try {
    // `pickConstructionConfig` copies only fields that are actually set (`exactOptionalPropertyTypes`,
    // and so core defaults apply to the rest) — see `gantt-config.ts`.
    // `mount()`/`unmount()` and the drag/keyboard/click gestures are opt-in mixins on the
    // core's `/render` and `/interaction` subpaths since the facade split — a wrapper component
    // is by definition a rendering, interactive consumer, so it composes both unconditionally,
    // plus `/viewport` (scrollToTask/scrollToDate/setDensity) and `/theme` (the `theme` prop needs it).
    // IO (`/io`) is deliberately NOT composed: the wrapper exposes no import/export surface, so
    // a consumer who never calls it never downloads it.
    // `/rtl` (the `rtl` prop) is composed unconditionally: `withRtl` returns at once unless `rtl === true`.
    const composed = withTheme(
      withViewport(
        withEditHooks(
          withInteraction(
            withRender(
              createGantt({
                ...pickConstructionConfig(config),
                // Always constructed light so no OS `matchMedia` listener is armed before
                // mount; the real theme is applied in `onMounted` and disarmed in
                // `onBeforeUnmount`. Unset means 'light' here, not core's 'auto', because
                // wrapper charts have always been light; hosts opt in with `theme="auto"`.
                theme: 'light',
                onTaskChange: (task, prev) => config.onTaskChange?.(task, prev),
              }),
            ),
          ),
        ),
      ),
    );
    // `I` is `BaseInstance` exactly when there is no plugin (the default parameter), so the cast only
    // restates that. `withRtl` goes on last, over whatever the plugin composed.
    instance = withRtl(plugin?.compose(composed, config) ?? (composed as I));
  } catch (err) {
    // Same re-throw-with-context contract as react (invalid INITIAL tasks/dependencies —
    // duplicate id, self/duplicate/cyclic link — throws synchronously from `createGantt`).
    // This runs inside `setup()`, so the raw error would otherwise surface with no hint it
    // came from `<FluxGantt>`'s initial props.
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `[@fluxgantt/vue] invalid initial config passed to ${plugin?.label ?? 'useFluxGantt/<FluxGantt>'}: ${message}`,
      err instanceof Error ? { cause: err } : undefined,
    );
  }

  // `instance.instance === instance`, so the composable result satisfies `FluxGanttRef` like the
  // component's template ref does. `markRaw`: a host's deep `ref()`/`reactive()` must not proxy it
  // (core uses `#private` fields, which a Proxy cannot reach).
  Object.defineProperty(markRaw(instance), 'instance', { value: instance });

  // `theme` is runtime-reactive (a dark-mode toggle is the main use case). Not immediate:
  // `onMounted` applies the initial value. `setTheme` no-ops when unchanged.
  watch(
    () => config.theme,
    (theme) => syncTheme(instance, theme ?? 'light'),
  );

  // Dev-only: warn if `tasks`/`dependencies` change identity after construction. Implemented
  // via `watch` (not a manual ref+effect diff like react) because `config` is expected to be
  // reactive (the component's `props` object) — `watch(() => config.tasks, ...)` only ever
  // fires on an actual identity change AFTER setup (never on the initial value, matching
  // `watch`'s default `immediate: false`), so no extra "was this the first call?" guard is
  // needed the way react's `initialTasksRef` comparison needs one. A plain, non-reactive
  // `config` object simply never triggers this watcher — consistent with "nothing to warn
  // about," since Vue has no way to observe a mutation on a non-reactive object regardless.
  // Dev-only. The bare `process.env.NODE_ENV !== 'production'` member expression is what bundlers
  // replace (esbuild/Vite `define`, webpack `DefinePlugin`), so a production build drops the watchers
  // AND the warning text. The `try` covers an unbundled load with no `process` global (dev behaviour
  // there: no warnings); a `typeof process` guard would keep the warnings in production browser
  // bundles, where `process` is undefined at runtime.
  try {
    if (process.env.NODE_ENV !== 'production') {
      watch(
        () => config.tasks,
        () => {
          console.warn(
            '[@fluxgantt/vue] useFluxGantt: `tasks` changed identity after the instance was ' +
              'created. `tasks` is only used as the initial value (uncontrolled) — further ' +
              'changes are ignored. Mutate via the returned `instance` (`addTask`/`updateTask`/' +
              '`removeTask`) instead.',
          );
        },
      );
      watch(
        () => config.dependencies,
        () => {
          console.warn(
            '[@fluxgantt/vue] useFluxGantt: `dependencies` changed identity after the instance ' +
              'was created. Same uncontrolled contract as `tasks` — use `linkTasks`/`unlinkTasks`.',
          );
        },
      );
    }
  } catch (e) {
    if (!(e instanceof ReferenceError)) throw e;
  }

  // Mount/unmount lifecycle only — NOT the 8 event bridges (those live in `<FluxGantt>`
  // itself, see the module doc-comment above and §6). The chart follows the container element: it
  // may appear later (`v-if`) or be replaced. `live` keeps the watcher inside mounted..unmounting.
  let live = false;
  let mounted: HTMLDivElement | null = null;
  const sync = (): void => {
    const node = containerRef.value;
    if (!live || node === mounted) return;
    if (mounted) instance.unmount();
    mounted = node;
    if (node) instance.mount(node);
  };
  watch(containerRef, sync, { flush: 'post' });

  onMounted(() => {
    syncTheme(instance, config.theme ?? 'light');
    live = true;
    sync();
  });

  onBeforeUnmount(() => {
    live = false;
    // NOT destroy() — see module doc-comment above. Core's unmount() also restores the
    // container and disarms the `theme="auto"` `matchMedia` listener.
    instance.unmount();
  });

  return { containerRef, instance: instance as I & { readonly instance: I } };
}
