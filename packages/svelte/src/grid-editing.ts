// `@fluxgantt/svelte/grid-editing`. A separate entry so neither other entry carries editing code. `@beta`.
export { default as FluxGanttGridEditing } from './FluxGanttGridEditing.svelte';
export { createFluxGanttGridEditing } from './grid-editing-plugin.svelte.js';
export type {
  GridEditingProps,
  FluxGanttGridEditingConfig,
  FluxGanttGridEditingProps,
  FluxGanttGridEditingRef,
} from './grid-editing-plugin.svelte.js';
export type { GridProps, FluxGanttGridConfig } from './grid-plugin.svelte.js';
export type {
  CellEditRequestedPayload,
  CellEditCommit,
  GridEditingCapability,
  GridEditingOptions,
  CellEditor,
} from '@fluxgantt/core/grid-editing';
export type { GridCapability, GridColumn, GridColumnInput } from '@fluxgantt/core/grid';
export type { ColumnResizedPayload } from '@fluxgantt/core';
