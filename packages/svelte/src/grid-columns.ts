// Framework-free grid column logic shared by `/grid` and `/grid-editing`; not exported from any entry.
// The same contract as the React and Vue wrappers (spec-grid-columns.md section 15): columns are compared
// structurally and applied with `setGridColumns`, never by remounting.
import { DEFAULT_GRID_COLUMNS } from '@fluxgantt/core/grid';
import type { GridCapability, GridColumnInput } from '@fluxgantt/core/grid';

// No `@types/node` dependency; bundlers replace the `process.env.NODE_ENV` expression statically.
declare const process: { readonly env: { readonly NODE_ENV?: string } };

export type ColumnsDiff = 'same' | 'changed' | 'functions';

const DATA_KEYS = ['id', 'header', 'width', 'minWidth', 'maxWidth', 'align'] as const;
const EDITOR_DATA_KEYS = ['type', 'maxLength', 'min', 'max'] as const;
type Rec = Readonly<Record<string, unknown>>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null;

function diffColumn(a: GridColumnInput, b: GridColumnInput): ColumnsDiff {
  const x = a as unknown as Rec;
  const y = b as unknown as Rec;
  for (const k of DATA_KEYS) if (x[k] !== y[k]) return 'changed';
  let fn = x['value'] !== y['value'] || x['format'] !== y['format'];
  const ea = x['editor'];
  const eb = y['editor'];
  if (ea !== eb) {
    if (!isRec(ea) || !isRec(eb)) return 'changed';
    for (const k of EDITOR_DATA_KEYS) if (ea[k] !== eb[k]) return 'changed';
    if (ea['initial'] !== eb['initial'] || ea['commit'] !== eb['commit']) fn = true;
  }
  return fn ? 'functions' : 'same';
}

/**
 * Structural comparison of two column lists: `'changed'` when anything but a function identity differs (the
 * list length, an id, a width, a header, a bound, the alignment, an editor's data), `'functions'` when only a
 * `value` / `format` / `editor` function identity differs, else `'same'`.
 */
export function diffColumns(
  a: readonly GridColumnInput[] | undefined,
  b: readonly GridColumnInput[] | undefined,
): ColumnsDiff {
  const prev = a ?? DEFAULT_GRID_COLUMNS;
  const next = b ?? DEFAULT_GRID_COLUMNS;
  if (prev === next) return 'same';
  if (prev.length !== next.length) return 'changed';
  let out: ColumnsDiff = 'same';
  for (let i = 0; i < prev.length; i++) {
    const d = diffColumn(prev[i]!, next[i]!);
    if (d === 'changed') return d;
    if (d === 'functions') out = d;
  }
  return out;
}

/**
 * A plain one-level copy of the columns (and of each editor), so a later in-place mutation of a reactive
 * source cannot change what was last applied.
 */
export function snapshotColumns(
  columns: readonly GridColumnInput[] | undefined,
): readonly GridColumnInput[] | undefined {
  return columns?.map((c) => {
    const copy = { ...c } as Record<string, unknown>;
    if (isRec(copy['editor'])) copy['editor'] = { ...copy['editor'] };
    return copy as unknown as GridColumnInput;
  });
}

/** Reads the live widths so a re-apply never throws away what the user dragged (see `createColumnSync`). */
function withLiveWidths(
  instance: GridCapability,
  prev: readonly GridColumnInput[] | undefined,
  next: readonly GridColumnInput[] | undefined,
): readonly GridColumnInput[] {
  const before = prev ?? DEFAULT_GRID_COLUMNS;
  const live = new Map(instance.getGridColumns().map((c) => [c.id as string, c.width]));
  return (next ?? DEFAULT_GRID_COLUMNS).map((col) => {
    const old = before.find((c) => c.id === col.id);
    const width = live.get(col.id);
    // The prop's declared width wins only when the HOST changed it; otherwise the live width stays.
    return old && old.width === col.width && width !== undefined ? { ...col, width } : col;
  });
}

/** True when `setGridColumns` would throw because the host destroyed the instance. */
function isDestroyed(instance: GridCapability): boolean {
  try {
    instance.resizeGridColumn('', 0); // asserts alive first, then returns false for the unknown id
    return false;
  } catch {
    return true;
  }
}

export interface ColumnSync {
  update(columns: readonly GridColumnInput[] | undefined): void;
  stop(): void;
}

/**
 * Applies `gridColumns` changes to a live grid without losing user state:
 * - a re-apply keeps the LIVE width of every column whose declared `width` did not change; a column
 *   whose declared width changed takes the new one (re-passing the original columns therefore does not
 *   reset a user resize; call `setGridColumns` on the exposed instance, or change the widths, to reset);
 * - while a cell is being edited the re-apply waits (`setGridColumns` would close the editor and drop
 *   the typed text) and happens once, with the latest columns, when the edit ends;
 * - one dev warning when only a function identity changed (the inline-lambda mistake).
 */
export function createColumnSync(
  instance: GridCapability,
  isEditing: () => boolean,
  initial: readonly GridColumnInput[] | undefined,
): ColumnSync {
  let applied = initial;
  let latest = initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;
  const flush = (): void => {
    timer = undefined;
    const diff = diffColumns(applied, latest);
    if (diff === 'same') return;
    try {
      if (diff === 'functions' && !warned && process.env.NODE_ENV !== 'production') {
        warned = true;
        console.warn(
          '[@fluxgantt/svelte] gridColumns: a column `value`, `format` or `editor` function changed identity ' +
            'on its own, so the columns are re-applied on every change: that repaints the grid each time, ' +
            'and an open cell editor is held back until it closes. Define the functions once, outside ' +
            'reactive statements and outside the template.',
        );
      }
    } catch (e) {
      if (!(e instanceof ReferenceError)) throw e;
    }
    if (isEditing()) {
      timer = setTimeout(flush, 50);
      return;
    }
    const prev = applied;
    applied = latest;
    try {
      instance.setGridColumns(withLiveWidths(instance, prev, latest));
    } catch (err) {
      // Invalid columns are the host's bug and must surface; a destroyed instance (the host called
      // `destroy()` on the exposed ref) is not worth taking the tree down for, as for `theme`.
      if (!isDestroyed(instance)) throw err;
    }
  };
  return {
    update(columns) {
      latest = columns;
      if (timer === undefined) flush();
    },
    stop() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
