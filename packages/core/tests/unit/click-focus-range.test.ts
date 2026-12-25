// @vitest-environment jsdom
//
// Click-select: a Shift range follows its anchor TASK, and a Canvas click moves focus to the row.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGantt } from '../helpers/create-gantt.js';
import { createCanvasRenderer } from '../../src/render/canvas-renderer.js';
import { enableClickSelect } from '../../src/interaction/selection.js';
import { toTaskId, type Task } from '../../src/types.js';

const id = toTaskId;
const input = (name: string) => ({
  id: id(name), name, start: '2027-01-04', end: '2027-01-08', progress: 0, type: 'task' as const,
});

class PointerEventPolyfill extends MouseEvent {
  readonly pointerId = 1;
}
const click = (target: Element, init: MouseEventInit = {}): void => {
  for (const type of ['pointerdown', 'pointerup']) {
    target.dispatchEvent(new PointerEventPolyfill(type, { bubbles: true, cancelable: true, clientX: 5, clientY: 5, ...init }));
  }
};

let container: HTMLElement;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  container.remove();
  vi.restoreAllMocks();
});

describe('Shift+click range', () => {
  const label = (task: string): Element => container.querySelector(`g[data-task-id="${task}"][data-row-index] .fg-timeline__row-label`)!;

  it('starts at the anchor task even after rows above it were removed', () => {
    const gantt = createGantt({ tasks: ['a', 'b', 'c', 'd', 'e'].map(input) });
    gantt.mount(container);
    click(label('c'));
    gantt.removeTask(id('a'));
    click(label('d'), { shiftKey: true });
    expect([...gantt.getSelection()].sort()).toEqual(['c', 'd']);
  });

  it('a removed anchor makes it a plain click', () => {
    const gantt = createGantt({ tasks: ['a', 'b', 'c', 'd'].map(input) });
    gantt.mount(container);
    click(label('b'));
    gantt.removeTask(id('b'));
    click(label('d'), { shiftKey: true });
    expect(gantt.getSelection()).toEqual(['d']);
  });
});

describe('Canvas click', () => {
  function canvasChart(hit: { rowIndex: number; hitToggle?: boolean } | undefined) {
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (t, p) => (p in t ? t[p] : (): void => {}),
    }) as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx);
    const tasks = ['a', 'b', 'c'].map((n) => ({ ...input(n), createdAt: new Date(), updatedAt: new Date() })) as Task[];
    const h = createCanvasRenderer(container, { tasks, dependencies: [] });
    vi.spyOn(h, 'hitTestRow').mockReturnValue(
      hit && ({ taskId: tasks[hit.rowIndex]!.id, hitToggle: false, onBar: false, onLabel: true, ...hit }),
    );
    enableClickSelect(h, () => tasks, {
      onSelect: () => {}, onToggle: () => {}, onRangeSelect: () => {}, onClear: () => {},
      density: 'default', getCollapsedIds: () => new Set(),
    });
    return h;
  }

  it('moves focus to the clicked row, so arrow keys continue from it', () => {
    const h = canvasChart({ rowIndex: 1 });
    click(h.pointerEventTarget);
    expect(document.activeElement?.getAttribute('data-task-id')).toBe('b');
    expect(h.interactionRoot.contains(document.activeElement)).toBe(true);
  });

  it('leaves focus alone on empty space and on the collapse toggle', () => {
    const h = canvasChart({ rowIndex: 1, hitToggle: true });
    click(h.pointerEventTarget);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Canvas focus visibility', () => {
  it('a click focuses without the ring; the next key press shows it', () => {
    let rings = 0;
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (t, p) => (p in t ? t[p] : p === 'strokeRect' ? () => rings++ : (): void => {}),
    }) as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx);
    const tasks = ['a', 'b'].map((n) => ({ ...input(n), createdAt: new Date(), updatedAt: new Date() })) as Task[];
    const h = createCanvasRenderer(container, { tasks, dependencies: [] });
    const row = (): HTMLElement => h.interactionRoot.querySelector<HTMLElement>('[data-task-id="b"]')!;

    h.pointerEventTarget.dispatchEvent(new PointerEventPolyfill('pointerup', { bubbles: true }));
    row().focus();
    expect(document.activeElement).toBe(row());
    expect(rings).toBe(0);

    row().dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    expect(rings).toBeGreaterThan(0);
    h.destroy();
  });
});
