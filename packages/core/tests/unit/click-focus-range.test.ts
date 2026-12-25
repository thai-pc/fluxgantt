// @vitest-environment jsdom
//
// Click-select: a Shift range follows its anchor TASK.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGantt } from '../helpers/create-gantt.js';
import { toTaskId } from '../../src/types.js';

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
