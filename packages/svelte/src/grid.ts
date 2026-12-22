// `@fluxgantt/svelte/grid`. A separate entry so the default entry carries no grid code. `@beta`.
export { default as FluxGanttGrid } from './FluxGanttGrid.svelte';
export { createFluxGanttGrid } from './grid-plugin.svelte.js';
export type {
  GridProps,
  FluxGanttGridConfig,
  FluxGanttGridProps,
  FluxGanttGridRef,
} from './grid-plugin.svelte.js';
export type {
  GridCapability,
  GridColumn,
  GridColumnInput,
  BuiltInColumn,
  BuiltInColumnId,
  CustomColumn,
  CellEditor,
  ColumnAlign,
  ColumnId,
  GridCellContext,
  GridOptions,
} from '@fluxgantt/core/grid';
export type { ColumnResizedPayload } from '@fluxgantt/core';
