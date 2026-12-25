// `useFluxGantt` — the lower-layer hook `<FluxGantt>` wraps (spec-react-wrapper.md §3, §6).
//
// UNCONTROLLED-FIRST (resolution #1): every `GanttConfig` field is read ONCE, at construction,
// except two that stay reactive: `onTaskChange` (routed through `configRef`) and `theme`
// (synced via `instance.setTheme`). `GanttInstance` is the source of truth afterwards — no
// prop→store diffing. `gantt-config.ts` lists the disposition of every field.
//
// STRICTMODE (resolution #2, §10): the instance is created once via lazy `useRef`
// initialization (survives the dev-only double *render*). The mount effect's cleanup calls
// `instance.unmount()`, NEVER `instance.destroy()` — `mount()` is a permanent no-op after
// `destroy()`, and React has no reliable signal to distinguish StrictMode's throwaway unmount
// from a real final one. `destroy()` remains available on the returned `instance` for a
// consumer who wants to explicitly hard-close it.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createGantt } from '@fluxgantt/core';
import { withRender, type RenderCapability } from '@fluxgantt/core/render';
import { withInteraction } from '@fluxgantt/core/interaction';
import { withEditHooks } from '@fluxgantt/core/edit-hooks';
import { withViewport, type ViewportCapability } from '@fluxgantt/core/viewport';
import { withTheme, type ThemeCapability } from '@fluxgantt/core/theme';
import { withRtl } from '@fluxgantt/core/rtl';
import type { GanttInstance, UnsubscribeFn } from '@fluxgantt/core';
import { pickConstructionConfig, syncTheme } from './gantt-config.js';
import type { UseFluxGanttConfig, UseFluxGanttResult } from './types.js';

// Minimal ambient declaration for `process.env.NODE_ENV` — this package intentionally has no
// `@types/node` dependency (no other Node API is used; keeps devDependencies lean per
// architecture.md principle 4). Bundlers (webpack/Next.js/Vite) statically replace this
// expression at build time regardless of these types; the `typeof process !== 'undefined'`
// guard below covers runtimes where the global is genuinely absent (e.g. an unbundled
// `<script type="module">` load).
declare const process: { readonly env: { readonly NODE_ENV?: string } };

// `useLayoutEffect` warns when rendered on the server (React 18); effects never run there
// anyway, so fall back to `useEffect` where there is no `window`.
export const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** The instance every wrapper composes (see `useGantt`). */
export type BaseInstance = GanttInstance & RenderCapability & ViewportCapability & ThemeCapability;

/**
 * Internal seam for the opt-in grid entries (`@fluxgantt/react/grid`, `/grid-editing`); NOT exported
 * from any package entry. `compose` adds mixins to the instance before `withRtl` is applied on top
 * (so `withRtl` stays last), `bridge` subscribes extra events BEFORE `mount()` and returns the
 * unsubscribers. The default `useFluxGantt` passes neither, so a non-grid consumer never imports grid code.
 */
export interface GanttPlugin<C extends UseFluxGanttConfig, I extends BaseInstance> {
  readonly compose: (instance: BaseInstance, latest: { readonly current: C }) => I;
  readonly bridge: (instance: I, latest: { readonly current: C }) => UnsubscribeFn[];
  /** Names the component in the "invalid initial config" error. */
  readonly label?: string;
}

/**
 * The object ref returned as `ref`. React assigns `current` when the container attaches and
 * detaches, including from a child's commit that never re-renders the hook's owner, so the chart is
 * mounted from the setter. The sync is deferred to a microtask: a re-attach of the same element
 * within one commit (a composed callback ref) is then a no-op.
 */
function createContainer(instance: BaseInstance) {
  let node: HTMLDivElement | null = null;
  let mounted: HTMLDivElement | null = null;
  let live = false;
  const sync = (): void => {
    if (!live || node === mounted) return;
    if (mounted) instance.unmount();
    mounted = node;
    if (node) instance.mount(node);
  };
  return {
    ref: {
      get current(): HTMLDivElement | null {
        return node;
      },
      set current(next: HTMLDivElement | null) {
        node = next;
        if (live) queueMicrotask(sync);
      },
    },
    sync,
    /** Call after subscribing: mounting emits synchronously. */
    start(): void {
      live = true;
      sync();
    },
    stop(): void {
      live = false;
      mounted = null;
      instance.unmount(); // NOT destroy() — see the module doc-comment above.
    },
  };
}

/** Creates and owns a Gantt instance for the lifetime of the component. */
export function useFluxGantt(config: UseFluxGanttConfig): UseFluxGanttResult {
  return useGantt(config);
}

/** Shared body of `useFluxGantt` and the grid hooks (see `GanttPlugin`). */
export function useGantt<C extends UseFluxGanttConfig, I extends BaseInstance = BaseInstance>(
  config: C,
  plugin?: GanttPlugin<C, I>,
): { readonly ref: RefObject<HTMLDivElement | null>; readonly instance: I } {
  // Always-latest callbacks, read only from inside event listeners/effects — never during
  // render. Assigning a ref during render (not reading it) is a well-established, side-effect-
  // free pattern; avoids re-subscribing `instance.on(...)` every time an inline arrow prop
  // changes identity.
  const configRef = useRef(config);
  configRef.current = config;

  // Lazy ref-initialization (React's own sanctioned pattern for constructing a non-React,
  // stateful object exactly once). Survives StrictMode's dev-only double *render* because the
  // ref persists across both synchronous render calls of the same commit; the `=== null` guard
  // makes the second call a no-op.
  const instanceRef = useRef<I | null>(null);
  if (instanceRef.current === null) {
    // Reads `config` HERE ONLY — this block runs exactly once, so every field except
    // `onTaskChange` and `theme` is frozen at whatever the FIRST render passed (resolution #1).
    // `onTaskChange` stays reactive via the `configRef` indirection, `theme` via the effect
    // below. `pickConstructionConfig` copies only fields that are actually set (see
    // `gantt-config.ts`), so core defaults apply to the rest.
    try {
      // `mount()`/`unmount()` and the drag/keyboard/click gestures are opt-in mixins on the
      // core's `/render` and `/interaction` subpaths since the facade split — a wrapper
      // component is by definition a rendering, interactive consumer, so it composes both
      // unconditionally, plus `/viewport` (scrollToTask/scrollToDate/setDensity — a chart UI always
      // wants them) and `/theme` (setTheme/getTheme/getResolvedTheme; the `theme` prop needs it). IO (`/io`) is deliberately NOT composed: the wrapper exposes no
      // import/export surface, so a consumer who never calls it never downloads it. `/rtl` (the `rtl`
      // prop) is composed unconditionally too: `withRtl` returns at once unless `rtl === true`.
      const composed = withTheme(
        withViewport(
          withEditHooks(
            withInteraction(
              withRender(
                createGantt({
                  ...pickConstructionConfig(config),
                  // Always constructed light: `withTheme` arms an OS `matchMedia` listener for
                  // 'auto', and the instance is created during RENDER, where StrictMode / an
                  // abandoned concurrent render can discard it with no cleanup. The real theme
                  // is applied in the layout effect below (and disarmed on teardown). Unset
                  // means 'light' here, not core's 'auto', because wrapper charts have always
                  // been light; hosts opt into OS-following with `theme="auto"`.
                  theme: 'light',
                  onTaskChange: (task, prev) => configRef.current.onTaskChange?.(task, prev),
                }),
              ),
            ),
          ),
        ),
      );
      // `I` is `BaseInstance` exactly when there is no plugin (the default parameter), so the cast
      // only restates that. `withRtl` goes on last, over whatever the plugin composed.
      instanceRef.current = withRtl(plugin?.compose(composed, configRef) ?? (composed as I));
    } catch (err) {
      // `createGantt` constructs the stores synchronously and throws on invalid INITIAL data
      // (a duplicate task id, or a self/duplicate/cyclic initial dependency). Because this
      // runs in React's render phase, that raw error would surface with no hint it came from
      // the initial `tasks`/`dependencies` props. Re-throw with that context so the consumer
      // (or their error boundary) sees an actionable message. Still fail-fast — the instance
      // must exist synchronously for the hook's contract (returned `instance` + `ref`), so we
      // do not swallow or defer. Fix bad initial config, or pre-validate before rendering.
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `[@fluxgantt/react] invalid initial config passed to ${plugin?.label ?? 'useFluxGantt/<FluxGantt>'}: ${message}`,
        err instanceof Error ? { cause: err } : undefined,
      );
    }
  }
  const instance = instanceRef.current;
  const [container] = useState(() => createContainer(instance));

  // Dev-only: warn if `tasks`/`dependencies` prop identity changes after construction — the
  // uncontrolled contract (resolution #1) makes this a silent no-op otherwise. `useRef(x)`'s
  // initial argument is used ONLY on the first render, so these naturally capture the
  // construction-time arrays without extra guarding.
  const initialTasksRef = useRef(config.tasks);
  const initialDependenciesRef = useRef(config.dependencies);
  useEffect(() => {
    // Dev-only. The bare `process.env.NODE_ENV !== 'production'` member expression is what bundlers
    // replace (esbuild/Vite `define`, webpack `DefinePlugin`), so a production build drops the
    // warnings AND their text. The `try` covers an unbundled load with no `process` global (dev
    // behaviour there: no warnings); a `typeof process` guard would keep the warnings in production
    // browser bundles, where `process` is undefined at runtime.
    try {
      if (process.env.NODE_ENV !== 'production') {
        if (config.tasks !== initialTasksRef.current) {
          console.warn(
            '[@fluxgantt/react] useFluxGantt: `tasks` changed identity after the instance was ' +
              'created. `tasks` is only used as the initial value (uncontrolled) — further changes ' +
              'are ignored. Mutate via the returned `instance` (`addTask`/`updateTask`/`removeTask`) ' +
              'instead.',
          );
        }
        if (config.dependencies !== initialDependenciesRef.current) {
          console.warn(
            '[@fluxgantt/react] useFluxGantt: `dependencies` changed identity after the instance ' +
              'was created. Same uncontrolled contract as `tasks` — use `linkTasks`/`unlinkTasks`.',
          );
        }
      }
    } catch (e) {
      if (!(e instanceof ReferenceError)) throw e;
    }
  }, [config.tasks, config.dependencies]);

  // `theme` is runtime-reactive (a dark-mode toggle is the main use case). A layout effect so a
  // non-discrete update does not paint one frame of the old theme. `setTheme` no-ops when the
  // value is unchanged. Declared BEFORE the mount effect so the theme is set before `mount()`.
  useIsomorphicLayoutEffect(() => {
    syncTheme(instance, config.theme ?? 'light');
    // No teardown: `instance.unmount()` (the mount effect's cleanup) restores the container and
    // disarms the `theme="auto"` `matchMedia` listener inside core.
  }, [instance, config.theme]);

  // Mount/subscribe/unmount lifecycle — ONE effect. `useLayoutEffect` (not `useEffect`) avoids
  // a one-frame flash of an empty container before the SVG paints, standard for wrapping
  // imperative rendering libraries.
  useIsomorphicLayoutEffect(() => {
    // Subscribe BEFORE mount(): mount() runs the renderer's reactive effect synchronously,
    // which emits the INITIAL `critical-path:computed` for any initial tasks. Subscribing
    // first ensures that first emit is delivered to `onCriticalPathComputed` (on() works
    // headless, pre-mount).
    const unsubs = [
      instance.on('task:added', (task) => configRef.current.onTaskAdded?.(task)),
      instance.on('task:updated', (payload) => configRef.current.onTaskUpdated?.(payload)),
      instance.on('task:moved', (task, prevStart) =>
        configRef.current.onTaskMoved?.(task, prevStart),
      ),
      instance.on('task:resized', (task, prevDuration) =>
        configRef.current.onTaskResized?.(task, prevDuration),
      ),
      instance.on('task:progressed', (task, prevProgress) =>
        configRef.current.onTaskProgressed?.(task, prevProgress),
      ),
      instance.on('task:removed', (taskId) => configRef.current.onTaskRemoved?.(taskId)),
      instance.on('dependency:added', (dep) => configRef.current.onDependencyAdded?.(dep)),
      instance.on('dependency:removed', (depId) => configRef.current.onDependencyRemoved?.(depId)),
      instance.on('critical-path:computed', (ids) =>
        configRef.current.onCriticalPathComputed?.(ids),
      ),
      instance.on('task:activated', (payload) => configRef.current.onTaskActivated?.(payload)),
      instance.on('task:context-requested', (payload) =>
        configRef.current.onTaskContextRequested?.(payload),
      ),
      ...(plugin?.bridge(instance, configRef) ?? []),
    ];

    container.start();

    return () => {
      for (const unsub of unsubs) unsub();
      container.stop();
    };
  }, [instance]);

  // An owner re-render that attached or replaced the container is applied before paint; a child's
  // re-render goes through the ref setter alone.
  useIsomorphicLayoutEffect(() => container.sync());

  return { ref: container.ref, instance };
}
