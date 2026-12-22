import { afterNextRender, afterRenderEffect, untracked } from '@angular/core';
import type { ElementRef, Signal } from '@angular/core';
import { ɵcreateGanttController } from './controller';
import type { ɵGanttPlugin } from './controller';
import type { FluxGanttInstance, UseFluxGanttConfig } from './types';

/** Shared body of `injectFluxGantt` and the grid variants. */
export function ɵinjectGantt<
  C extends UseFluxGanttConfig,
  I extends FluxGanttInstance = FluxGanttInstance,
>(
  container: Signal<ElementRef<HTMLElement> | undefined>,
  config: () => C,
  plugin?: ɵGanttPlugin<C, I>,
): { readonly instance: Signal<I | undefined> } {
  const controller = ɵcreateGanttController<C, I>(config, plugin);
  // Creation waits for the first browser render, when the caller's inputs have values.
  afterNextRender(() => void controller.create());
  // Follows the container, so one inside `@if` mounts and unmounts with it.
  afterRenderEffect((onCleanup) => {
    const current = controller.instance();
    const element = container()?.nativeElement;
    if (!current || !element) return;
    untracked(() => controller.mount(element));
    onCleanup(() => controller.unmount());
  });
  return { instance: controller.instance };
}

/**
 * The lower layer under `<fg-gantt>`: owns a Gantt instance and mounts it into your own element
 * (`viewChild`). Call it in an injection context. `instance` is undefined on the server and before
 * the first render. Subscribe to events with `instance.on(...)`.
 */
export function injectFluxGantt(
  container: Signal<ElementRef<HTMLElement> | undefined>,
  config: () => UseFluxGanttConfig = () => ({}),
): { readonly instance: Signal<FluxGanttInstance | undefined> } {
  return ɵinjectGantt(container, config);
}
