import { DestroyRef, computed, effect, inject, untracked } from '@angular/core';
import type { NgZone, Signal } from '@angular/core';
import { withGrid } from '@fluxgantt/core/grid';
import type { GridCapability, GridColumnInput, GridOptions } from '@fluxgantt/core/grid';
import type { FluxGanttInstance, UseFluxGanttConfig, ɵGanttPlugin } from '@fluxgantt/angular';
import { createColumnSync, snapshotColumns } from './column-sync';
import type { ColumnSync } from './column-sync';

declare const ngDevMode: boolean | undefined;

/** Config of `injectFluxGanttGrid`: every `injectFluxGantt` option plus the grid fields. @beta */
export type UseFluxGanttGridConfig = UseFluxGanttConfig & {
  /** Grid columns. A structural change is applied with `setGridColumns`; pass a new array (in-place
   *  mutation is not observed). */
  readonly gridColumns?: readonly GridColumnInput[];
  /** `collapseBelow`, `durationUnit` and `resizable`. Read once. */
  readonly gridOptions?: Omit<GridOptions, 'columns'>;
};

/** @beta */
export type FluxGanttGridInstance = FluxGanttInstance & GridCapability;

/** The columns each instance was constructed with. */
const constructed = new WeakMap<object, readonly GridColumnInput[] | undefined>();

export function ɵcomposeGrid(
  base: FluxGanttInstance,
  config: UseFluxGanttGridConfig,
): FluxGanttGridInstance {
  const { gridColumns, gridOptions } = config;
  const columns = snapshotColumns(gridColumns);
  const grid = withGrid(base, { ...gridOptions, ...(columns ? { columns } : {}) });
  constructed.set(grid, columns);
  return grid;
}

/** Keeps the grid in step with the config after construction. Call in an injection context. */
export function ɵwatchGrid(
  instance: Signal<(GridCapability & { isEditingCell?: () => boolean }) | undefined>,
  config: Signal<UseFluxGanttGridConfig>,
  zone: NgZone,
): void {
  let sync: ColumnSync | undefined;
  const columns = computed(() => config().gridColumns);
  effect(() => {
    const current = instance();
    if (!current) return;
    const next = columns();
    untracked(() =>
      zone.runOutsideAngular(() => {
        sync ??= createColumnSync(
          current,
          () => current.isEditingCell?.() ?? false,
          constructed.get(current),
        );
        sync.update(snapshotColumns(next));
      }),
    );
  });
  inject(DestroyRef).onDestroy(() => sync?.stop());

  if (typeof ngDevMode === 'undefined' || ngDevMode) {
    const options = computed(() => {
      const o = config().gridOptions;
      return JSON.stringify([o?.collapseBelow, o?.durationUnit, o?.resizable]);
    });
    let first: string | undefined;
    let warned = false;
    effect(() => {
      if (!instance()) return;
      const next = options();
      first ??= next;
      if (warned || next === first) return;
      warned = true;
      console.warn(
        '[@fluxgantt/angular] gridOptions changed after the instance was created. `collapseBelow`, ' +
          '`durationUnit` and `resizable` are construction-time only (recreate the component to apply).',
      );
    });
  }
}

export const ɵgridPlugin: ɵGanttPlugin<UseFluxGanttGridConfig, FluxGanttGridInstance> = {
  label: '<fg-gantt-grid>',
  compose: ɵcomposeGrid,
  watch: ɵwatchGrid,
};
