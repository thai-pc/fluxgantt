// `<fg-gantt-grid>` and `<fg-gantt-grid-editing>`.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import type { ElementRef } from '@angular/core';
import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { toTaskId } from '@fluxgantt/core';
import type { ColumnResizedPayload, Task } from '@fluxgantt/core';
import { FluxGanttGrid, injectFluxGanttGrid } from '@fluxgantt/angular/grid';
import type { GridColumnInput, UseFluxGanttGridConfig } from '@fluxgantt/angular/grid';
import { FluxGanttGridEditing, injectFluxGanttGridEditing } from '@fluxgantt/angular/grid-editing';
import type { CellEditRequestedPayload, GridEditingOptions } from '@fluxgantt/angular/grid-editing';
import { diffColumns } from '../../grid/src/column-sync';
import { render, settle, taskInput, until } from './helpers';

const a = toTaskId('a');
const TASKS = [taskInput('a'), taskInput('b')];
const OWNER: GridColumnInput = { id: 'owner', header: 'Owner', value: () => 'Ann' };

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const headers = (root: Element): string[] => [
  ...new Set(
    Array.from(root.querySelectorAll('[role="columnheader"]')).map((e) => e.textContent ?? ''),
  ),
];

@Component({
  imports: [FluxGanttGrid],
  template: `
    <fg-gantt-grid
      [tasks]="tasks"
      [gridColumns]="columns()"
      [gridOptions]="options()"
      (columnResized)="resized.push($event)"
    />
  `,
})
class GridHost {
  readonly tasks = TASKS;
  readonly columns = signal<readonly GridColumnInput[] | undefined>(undefined);
  readonly options = signal<UseFluxGanttGridConfig['gridOptions']>(undefined);
  readonly grid = viewChild.required(FluxGanttGrid);
  readonly resized: ColumnResizedPayload[] = [];
}

async function setupGrid() {
  const fixture = await render(GridHost);
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, host, root, grid: host.grid().instance()! };
}
const widthOf = (
  grid: { getGridColumns(): readonly { id: string; width: number }[] },
  id: string,
) => grid.getGridColumns().find((c) => c.id === id)!.width;

describe('<fg-gantt-grid>', () => {
  it('renders the default columns and emits columnResized', async () => {
    const { host, root, grid } = await setupGrid();
    expect(headers(root)).toEqual(['Name', 'Start', 'End', 'Duration', 'Progress']);
    expect(grid.resizeGridColumn('start', 180)).toBe(true);
    expect(host.resized).toHaveLength(1);
    expect(grid.exportGridCsv()).toContain('Name,Start');
  });

  it('applies a structural change with setGridColumns, without a remount, keeping user widths', async () => {
    const { fixture, host, root, grid } = await setupGrid();
    const set = vi.spyOn(grid, 'setGridColumns');
    const columns = (width: number): GridColumnInput[] => [{ id: 'name' }, { id: 'start', width }];
    host.columns.set(columns(100));
    await settle(fixture);
    const timeline = root.querySelector('.fg-timeline');
    expect(grid.resizeGridColumn('start', 180)).toBe(true);
    set.mockClear();

    host.columns.set(columns(100));
    await settle(fixture);
    expect(set).not.toHaveBeenCalled();

    host.columns.set([...columns(100), OWNER]);
    await settle(fixture);
    expect(headers(root)).toEqual(['Name', 'Start', 'Owner']);
    expect(widthOf(grid, 'start')).toBe(180);

    host.columns.set(columns(140));
    await settle(fixture);
    expect(widthOf(grid, 'start')).toBe(140);
    expect(root.querySelector('.fg-timeline')).toBe(timeline);
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once for a function-only change and once for changed gridOptions', async () => {
    const { fixture, host } = await setupGrid();
    for (let i = 0; i < 3; i++) {
      host.columns.set([{ id: 'owner', header: 'Owner', value: () => 'x' }]);
      await settle(fixture);
    }
    expect(warn).toHaveBeenCalledTimes(1);
    host.options.set({ resizable: false });
    await settle(fixture);
    host.options.set({ resizable: true });
    await settle(fixture);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[1]?.[0]).toContain('gridOptions changed');
  });

  it('classifies column differences', () => {
    expect(diffColumns([OWNER], [{ ...OWNER }])).toBe('same');
    expect(diffColumns([OWNER], [{ ...OWNER, value: () => '' } as GridColumnInput])).toBe(
      'functions',
    );
    expect(diffColumns([OWNER], undefined)).toBe('changed');
  });
});

@Component({
  imports: [FluxGanttGridEditing],
  template: `
    <fg-gantt-grid-editing
      [tasks]="tasks"
      [gridEditing]="editing()"
      (cellEditRequested)="requested($event)"
      (taskUpdated)="updated.push($event.task)"
    />
  `,
})
class EditingHost {
  readonly tasks = TASKS;
  readonly editing = signal<GridEditingOptions | undefined>(undefined);
  readonly grid = viewChild.required(FluxGanttGridEditing);
  readonly updated: Task[] = [];
  readonly requests: CellEditRequestedPayload[] = [];
  veto = false;
  initial?: GridEditingOptions;
  requested(e: CellEditRequestedPayload): void {
    if (this.veto) e.preventDefault();
    this.requests.push(e);
  }
}

async function setupEditing(editing?: GridEditingOptions) {
  const fixture = TestBedCreate(editing);
  await settle(fixture);
  const host = fixture.componentInstance;
  return {
    fixture,
    host,
    root: fixture.nativeElement as HTMLElement,
    grid: host.grid().instance()!,
  };
}
function TestBedCreate(editing?: GridEditingOptions) {
  const fixture = TestBed.createComponent(EditingHost);
  fixture.componentInstance.editing.set(editing);
  return fixture;
}

function type(root: Element, value: string): void {
  const input = root.querySelector('input')!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
  );
}

describe('<fg-gantt-grid-editing>', () => {
  it('opens and cancels the built-in editor', async () => {
    const { root, grid } = await setupEditing();
    expect(grid.startCellEdit(a, 'name')).toBe(true);
    await until(() => grid.isEditingCell());
    expect(root.querySelector('input')).not.toBeNull();
    grid.cancelCellEdit();
    expect(grid.isEditingCell()).toBe(false);
  });

  it('cellEditRequested can veto the built-in editor', async () => {
    const { host, root, grid } = await setupEditing();
    host.veto = true;
    grid.startCellEdit(a, 'name');
    await until(() => host.requests.length === 1);
    expect(host.requests[0]).toMatchObject({ taskId: a, columnId: 'name' });
    expect(grid.isEditingCell()).toBe(false);
    expect(root.querySelector('input')).toBeNull();
  });

  it('honours isEditable, and follows the latest beforeCommit', async () => {
    const first = vi.fn(() => 'no');
    const second = vi.fn(() => undefined);
    const isEditable = (_t: unknown, columnId: string): boolean => columnId !== 'start';
    const { fixture, host, root, grid } = await setupEditing({ isEditable, beforeCommit: first });
    expect(grid.startCellEdit(a, 'start')).toBe(false);
    host.editing.set({ isEditable, beforeCommit: second });
    await settle(fixture);
    grid.startCellEdit(a, 'name');
    await until(() => root.querySelector('input') !== null);
    type(root, 'Renamed');
    await until(() => host.updated.length === 1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('holds a column re-apply while a cell is being edited', async () => {
    @Component({
      imports: [FluxGanttGridEditing],
      template: `<fg-gantt-grid-editing [tasks]="tasks" [gridColumns]="columns()" />`,
    })
    class Host {
      readonly tasks = TASKS;
      readonly columns = signal<GridColumnInput[]>([{ id: 'name' }]);
      readonly grid = viewChild.required(FluxGanttGridEditing);
    }
    const fixture = await render(Host);
    const root = fixture.nativeElement as HTMLElement;
    const grid = fixture.componentInstance.grid().instance()!;
    grid.startCellEdit(a, 'name');
    await until(() => grid.isEditingCell());
    fixture.componentInstance.columns.set([{ id: 'name' }, { id: 'start' }]);
    await settle(fixture);
    expect(grid.isEditingCell()).toBe(true);
    expect(headers(root)).toEqual(['Name']);
    grid.cancelCellEdit();
    await until(() => headers(root).length === 2);
  });

  it('warns once when a construction-only editing option changes', async () => {
    const { fixture, host } = await setupEditing({ commitOnBlur: true });
    host.editing.set({ commitOnBlur: false });
    await settle(fixture);
    host.editing.set({ commitOnBlur: true });
    await settle(fixture);
    host.editing.set({ commitOnBlur: false });
    await settle(fixture);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('grid inject functions', () => {
  it('compose the grid and the editors into your container', async () => {
    @Component({
      template: `<div #one></div>
        <div #two></div>`,
    })
    class Host {
      readonly one = viewChild<ElementRef<HTMLElement>>('one');
      readonly two = viewChild<ElementRef<HTMLElement>>('two');
      readonly grid = injectFluxGanttGrid(this.one, () => ({ tasks: TASKS }));
      readonly editing = injectFluxGanttGridEditing(this.two, () => ({ tasks: TASKS }));
    }
    const fixture = await render(Host);
    await settle(fixture);
    const host = fixture.componentInstance;
    expect(host.grid.instance()!.getGridColumns()).toHaveLength(5);
    expect(host.editing.instance()!.isEditingCell()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.fg-timeline')).toHaveLength(2);
    fixture.destroy();
  });
});
