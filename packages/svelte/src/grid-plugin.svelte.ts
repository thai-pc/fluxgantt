// The `withGrid` plugin. Imported only by the `/grid` and `/grid-editing` entries.
import { untrack } from 'svelte';
import { withGrid } from '@fluxgantt/core/grid';
import type { GridCapability, GridColumnInput, GridOptions } from '@fluxgantt/core/grid';
import type { ColumnResizedPayload, UnsubscribeFn } from '@fluxgantt/core';
import { createGanttWith, type GanttPlugin } from './create-flux-gantt.svelte.js';
import { createColumnSync, snapshotColumns } from './grid-columns.js';
import type { FluxGantt, FluxGanttConfig, FluxGanttDivAttributes, FluxGanttRef } from './types.js';

// No `@types/node` dependency; bundlers replace the `process.env.NODE_ENV` expression statically.
declare const process: { readonly env: { readonly NODE_ENV?: string } };

/** Grid props on top of `<FluxGantt>`'s. @beta */
export interface GridProps {
  /** Grid columns. Applied with `setGridColumns` when they change structurally; keep the `value` /
   *  `format` / `editor` functions referentially stable. */
  readonly gridColumns?: readonly GridColumnInput[];
  /** `collapseBelow`, `durationUnit` and `resizable`. Construction-time only. */
  readonly gridOptions?: Omit<GridOptions, 'columns'>;
  /** After a column width changed. Persist `payload.widths` yourself. */
  readonly onColumnResized?: (payload: ColumnResizedPayload) => void;
}

/** Config of `createFluxGanttGrid`. @beta */
export type FluxGanttGridConfig = FluxGanttConfig & GridProps;
/** Props of `<FluxGanttGrid>`. @beta */
export type FluxGanttGridProps = FluxGanttGridConfig & FluxGanttDivAttributes;
/** The instance of `<FluxGanttGrid>`. @beta */
export type FluxGanttGridRef = FluxGanttRef & GridCapability;

export function composeGrid(base: FluxGanttRef, config: GridProps): FluxGanttGridRef {
  const { gridColumns, gridOptions } = config;
  return withGrid(base, {
    ...gridOptions,
    ...(gridColumns ? { columns: snapshotColumns(gridColumns)! } : {}),
  });
}

export function bridgeGrid(instance: FluxGanttGridRef, config: GridProps): UnsubscribeFn[] {
  return [instance.on('column:resized', (payload) => config.onColumnResized?.(payload))];
}

/** Keeps the grid in step with `gridColumns`, and warns once when `gridOptions` change. */
export function syncGrid(
  instance: FluxGanttGridRef & { isEditingCell?: () => boolean },
  config: GridProps,
): () => () => void {
  const sync = createColumnSync(
    instance,
    () => instance.isEditingCell?.() ?? false,
    snapshotColumns(config.gridColumns),
  );
  const first = untrack(() => ({ ...config.gridOptions }));
  let warned = false;
  return () => {
    $effect(() => {
      // The snapshot reads every column property, so an in-place mutation of `$state` columns re-runs this.
      const columns = snapshotColumns(config.gridColumns);
      untrack(() => sync.update(columns));
    });
    try {
      if (process.env.NODE_ENV !== 'production') {
        $effect(() => {
          const o = config.gridOptions;
          if (
            warned ||
            (o?.collapseBelow === first.collapseBelow &&
              o?.durationUnit === first.durationUnit &&
              o?.resizable === first.resizable)
          )
            return;
          warned = true;
          console.warn(
            '[@fluxgantt/svelte] gridOptions changed after the instance was created. ' +
              '`collapseBelow`, `durationUnit` and `resizable` are construction-time only (remount ' +
              'with `{#key}`).',
          );
        });
      }
    } catch (e) {
      if (!(e instanceof ReferenceError)) throw e;
    }
    return () => sync.stop();
  };
}

const plugin: GanttPlugin<FluxGanttGridConfig, FluxGanttGridRef> = {
  label: 'createFluxGanttGrid/<FluxGanttGrid>',
  compose: composeGrid,
  bridge: bridgeGrid,
  sync: syncGrid,
};

/** `createFluxGantt` with the grid composed. @beta */
export function createFluxGanttGrid(config: FluxGanttGridConfig): FluxGantt<FluxGanttGridRef> {
  return createGanttWith(config, plugin);
}
