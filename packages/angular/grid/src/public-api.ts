// @fluxgantt/angular/grid — opt-in, so the default entry carries no grid code. @beta, like core's grid.
export { FluxGanttGrid, injectFluxGanttGrid, ɵFluxGanttGridBase } from './flux-gantt-grid';
export { ɵcomposeGrid, ɵwatchGrid } from './grid-plugin';
export type { UseFluxGanttGridConfig, FluxGanttGridInstance } from './grid-plugin';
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
