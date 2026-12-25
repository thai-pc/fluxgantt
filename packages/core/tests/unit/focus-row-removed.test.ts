// @vitest-environment jsdom
//
// The chart keeps exactly one Tab stop when the focused row is hidden by a collapse or removed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGantt } from '../helpers/create-gantt.js';
import { createCanvasRenderer } from '../../src/render/canvas-renderer.js';
import { toTaskId, type Task } from '../../src/types.js';

const id = toTaskId;
const input = (name: string, parent?: string) => ({
  id: id(name), name, start: '2027-01-04', end: '2027-01-08', progress: 0, type: 'task' as const,
  ...(parent ? { parent: id(parent) } : {}),
});
const TASKS = [input('p'), input('k', 'p'), input('z')];

let container: HTMLElement;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  container.remove();
  vi.restoreAllMocks();
});

const stops = (): string[] =>
  [...container.querySelectorAll('[data-row-index][tabindex="0"]')].map((r) => r.getAttribute('data-task-id')!);
const focusRow = (task: string): void =>
  container.querySelector<SVGElement>(`g[data-task-id="${task}"][data-row-index]`)!.focus();
const press = (key: string): void =>
  void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

describe('roving tab stop survives a hidden or removed focused row (SVG)', () => {
  it('collapseAll() moves it to the visible ancestor, and arrows continue from there', () => {
    const gantt = createGantt({ tasks: TASKS });
    gantt.mount(container);
    focusRow('k');
    gantt.collapseAll();
    expect(stops()).toEqual(['p']);
    expect(document.activeElement?.getAttribute('data-task-id')).toBe('p');
    press('ArrowDown');
    expect(stops()).toEqual(['z']);
  });

  it('removing the focused row moves it to the row now at that position', () => {
    const gantt = createGantt({ tasks: [input('a'), input('b'), input('c')] });
    gantt.mount(container);
    focusRow('b');
    gantt.removeTask(id('b'));
    expect(stops()).toEqual(['c']);
    gantt.removeTask(id('c'));
    expect(stops()).toEqual(['a']);
  });

  it('also without DOM focus in the chart', () => {
    const gantt = createGantt({ tasks: TASKS });
    gantt.mount(container);
    gantt.removeTask(id('p'));
    expect(stops()).toEqual(['z']);
  });
});

describe('roving tab stop survives a hidden or removed focused row (Canvas)', () => {
  it('moves to the visible ancestor, then to the row at the same position', () => {
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (t, p) => (p in t ? t[p] : (): void => {}),
    }) as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx);
    const tasks = TASKS.map((t) => ({ ...t, createdAt: new Date(), updatedAt: new Date() })) as Task[];
    const h = createCanvasRenderer(container, { tasks, dependencies: [], focusedTaskId: id('k') });
    h.update({ tasks, dependencies: [], focusedTaskId: id('k'), collapsedIds: new Set([id('p')]) });
    expect(stops()).toEqual(['p']);
    h.update({ tasks: tasks.filter((t) => t.id !== id('p') && t.id !== id('k')), dependencies: [], focusedTaskId: id('p') });
    expect(stops()).toEqual(['z']);
    h.destroy();
  });
});
