// The `withGridEditing` plugin (composed after `withGrid`). Imported only by the `/grid-editing` entry.
import { withGridEditing } from '@fluxgantt/core/grid-editing';
import type {
  CellEditRequestedPayload,
  GridEditingCapability,
  GridEditingOptions,
} from '@fluxgantt/core/grid-editing';
import { createGanttWith, type GanttPlugin } from './create-flux-gantt.svelte.js';
import {
  bridgeGrid,
  composeGrid,
  syncGrid,
  type FluxGanttGridConfig,
  type FluxGanttGridRef,
} from './grid-plugin.svelte.js';
import type { FluxGantt, FluxGanttDivAttributes } from './types.js';

// No `@types/node` dependency; bundlers replace the `process.env.NODE_ENV` expression statically.
declare const process: { readonly env: { readonly NODE_ENV?: string } };

/** Editing props on top of the grid props. @beta */
export interface GridEditingProps {
  /** Core's `GridEditingOptions`. `activate` and `commitOnBlur` are construction-time; `isEditable` and
   *  `beforeCommit` follow the latest prop once they were set at construction. */
  readonly gridEditing?: GridEditingOptions;
  /** Fires BEFORE the built-in editor opens. Call `payload.preventDefault()` synchronously to open your
   *  own editor instead. */
  readonly onCellEditRequested?: (payload: CellEditRequestedPayload) => void;
}

/** Config of `createFluxGanttGridEditing`. @beta */
export type FluxGanttGridEditingConfig = FluxGanttGridConfig & GridEditingProps;
/** Props of `<FluxGanttGridEditing>`. @beta */
export type FluxGanttGridEditingProps = FluxGanttGridEditingConfig & FluxGanttDivAttributes;
/** The instance of `<FluxGanttGridEditing>`. @beta */
export type FluxGanttGridEditingRef = FluxGanttGridRef & GridEditingCapability;

/** The editing options at construction, with the two host callbacks read from the latest props. */
function editingOptions(config: FluxGanttGridEditingConfig): GridEditingOptions {
  const o = config.gridEditing;
  if (!o) return {};
  const { isEditable, beforeCommit } = o;
  return {
    ...o,
    ...(isEditable && {
      isEditable: (task, columnId) => config.gridEditing?.isEditable?.(task, columnId) ?? true,
    }),
    ...(beforeCommit && { beforeCommit: (edit) => config.gridEditing?.beforeCommit?.(edit) }),
  };
}

/** One dev warning when a read-once option changes, or a latest-following callback appears late. */
function warnEditingOptions(config: FluxGanttGridEditingConfig): () => void {
  const o = config.gridEditing;
  const first = {
    activate: o?.activate?.join(),
    commitOnBlur: o?.commitOnBlur,
    isEditable: !!o?.isEditable,
    beforeCommit: !!o?.beforeCommit,
  };
  let warned = false;
  return () => {
    try {
      if (process.env.NODE_ENV !== 'production') {
        $effect(() => {
          const next = config.gridEditing;
          if (
            warned ||
            (next?.activate?.join() === first.activate &&
              next?.commitOnBlur === first.commitOnBlur &&
              !(next?.isEditable && !first.isEditable) &&
              !(next?.beforeCommit && !first.beforeCommit))
          )
            return;
          warned = true;
          console.warn(
            '[@fluxgantt/svelte] gridEditing: `activate` and `commitOnBlur` are construction-time ' +
              'only, and `isEditable` / `beforeCommit` are only honoured when they were set at ' +
              'construction. The change is ignored; remount with `{#key}`.',
          );
        });
      }
    } catch (e) {
      if (!(e instanceof ReferenceError)) throw e;
    }
  };
}

const plugin: GanttPlugin<FluxGanttGridEditingConfig, FluxGanttGridEditingRef> = {
  label: 'createFluxGanttGridEditing/<FluxGanttGridEditing>',
  // `withGridEditing` throws when `withGrid` is not applied first.
  compose: (base, config) => withGridEditing(composeGrid(base, config), editingOptions(config)),
  bridge: (instance, config) => [
    ...bridgeGrid(instance, config),
    instance.on('cell:edit-requested', (payload) => config.onCellEditRequested?.(payload)),
  ],
  sync: (instance, config) => {
    const grid = syncGrid(instance, config);
    const warn = warnEditingOptions(config);
    return () => {
      warn();
      return grid();
    };
  },
};

/** `createFluxGantt` with the grid and the cell editors composed. @beta */
export function createFluxGanttGridEditing(
  config: FluxGanttGridEditingConfig,
): FluxGantt<FluxGanttGridEditingRef> {
  return createGanttWith(config, plugin);
}
