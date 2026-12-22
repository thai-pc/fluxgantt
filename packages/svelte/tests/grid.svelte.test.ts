import { render, cleanup } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toTaskId } from '@fluxgantt/core';
import type * as GridModule from '@fluxgantt/core/grid';
import FluxGanttGrid from '../src/FluxGanttGrid.svelte';
import type { FluxGanttGridProps } from '../src/grid-plugin.svelte.js';
import { diffColumns } from '../src/grid-columns.js';
import type { GridColumnInput } from '../src/grid.js';
import { headers, taskInput } from './helpers.js';

// Capture the composed instance so re-applies are observable.
const spy = vi.hoisted(() => ({ calls: 0 }));
vi.mock('@fluxgantt/core/grid', async (importOriginal) => {
  const actual = await importOriginal<typeof GridModule>();
  return {
    ...actual,
    withGrid: ((...args: Parameters<typeof actual.withGrid>) => {
      const g = actual.withGrid(...args);
      const set = g.setGridColumns;
      g.setGridColumns = (columns) => {
        spy.calls++;
        set(columns);
      };
      return g;
    }) as typeof actual.withGrid,
  };
});

const TASKS = [taskInput('a'), taskInput('b', { meta: { owner: 'Ann' } })];

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  spy.calls = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mountGrid(extra: Partial<FluxGanttGridProps> = {}) {
  const props: FluxGanttGridProps = { tasks: TASKS, ...extra };
  const r = render(FluxGanttGrid, { props });
  flushSync();
  const root = r.container.querySelector('.fg-gantt') as HTMLElement;
  return { ...r, root, instance: r.component.instance, props };
}

describe('<FluxGanttGrid>', () => {
  it('renders the default columns and exposes the grid methods', () => {
    const { root, instance } = mountGrid();
    expect(headers(root)).toEqual(['Name', 'Start', 'End', 'Duration', 'Progress']);
    expect(instance.getGridColumns()).toHaveLength(5);
    expect(instance.exportGridCsv()).toContain('Name');
  });

  it('applies changed gridColumns without a remount, and ignores structurally equal ones', async () => {
    const columns: GridColumnInput[] = [{ id: 'name', header: 'Task' }];
    const { root, props, rerender } = mountGrid({ gridColumns: columns });
    const svg = root.querySelector('.fg-timeline');
    await rerender({ ...props, gridColumns: [{ id: 'name', header: 'Task' }] });
    expect(spy.calls).toBe(0);
    await rerender({ ...props, gridColumns: [{ id: 'name', header: 'Renamed' }] });
    expect(spy.calls).toBe(1);
    expect(headers(root)).toEqual(['Renamed']);
    expect(root.querySelector('.fg-timeline')).toBe(svg);
  });

  it('reacts to an in-place mutation of a $state columns array', () => {
    const columns = $state<GridColumnInput[]>([{ id: 'name' }]);
    const { root } = mountGrid({ gridColumns: columns });
    columns.push({ id: 'progress' });
    flushSync();
    expect(headers(root)).toEqual(['Name', 'Progress']);
    columns[0] = { id: 'name', header: 'Task' };
    flushSync();
    expect(headers(root)).toEqual(['Task', 'Progress']);
  });

  it('keeps a user resize across an unrelated re-apply', async () => {
    const onColumnResized = vi.fn();
    const { instance, props, rerender } = mountGrid({
      gridColumns: [{ id: 'name' }],
      onColumnResized,
    });
    instance.resizeGridColumn('name', 210);
    expect(onColumnResized).toHaveBeenCalledTimes(1);
    await rerender({ ...props, gridColumns: [{ id: 'name', header: 'Task' }] });
    expect(instance.getGridColumns()[0]!.width).toBe(210);
  });

  it('warns once on an unstable column function and on a gridOptions change', async () => {
    const column = (): GridColumnInput => ({ id: 'owner', header: 'Owner', value: () => 'x' });
    const { props, rerender } = mountGrid({
      gridColumns: [column()],
      gridOptions: { resizable: true },
    });
    await rerender({ ...props, gridColumns: [column()], gridOptions: { resizable: false } });
    await rerender({ ...props, gridColumns: [column()], gridOptions: { resizable: true } });
    await rerender({ ...props, gridColumns: [column()], gridOptions: { resizable: false } });
    const messages = warn.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(messages.filter((m: string) => m.includes('function changed identity'))).toHaveLength(1);
    expect(messages.filter((m: string) => m.includes('gridOptions changed'))).toHaveLength(1);
  });

  it('keeps the default callbacks working and does not leak grid props onto the root', () => {
    const onTaskAdded = vi.fn();
    const { root, instance } = mountGrid({ onTaskAdded, gridColumns: [{ id: 'name' }] });
    instance.addTask(taskInput('c'));
    expect(onTaskAdded).toHaveBeenCalledTimes(1);
    expect(root.hasAttribute('gridcolumns')).toBe(false);
    expect(instance.getTask(toTaskId('c'))).toBeDefined();
  });

  it('survives a destroyed instance on a later gridColumns change', async () => {
    const { instance, props, rerender } = mountGrid();
    instance.destroy();
    await expect(rerender({ ...props, gridColumns: [{ id: 'name' }] })).resolves.not.toThrow();
  });
});

describe('diffColumns', () => {
  it('classifies same, changed and function-only differences', () => {
    const value = () => 'x';
    const col = { id: 'o', header: 'O', value } as const;
    expect(diffColumns([col], [{ ...col }])).toBe('same');
    expect(diffColumns([col], [{ ...col, header: 'P' }])).toBe('changed');
    expect(diffColumns([col], [{ ...col, value: () => 'x' }])).toBe('functions');
  });
});
