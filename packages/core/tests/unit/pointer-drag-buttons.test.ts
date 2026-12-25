// @vitest-environment jsdom
//
// Only the primary button drags, and a mouse gesture whose pointerup never arrived is cancelled.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createGantt } from '../helpers/create-gantt.js';
import { toTaskId } from '../../src/types.js';

class PointerEventPolyfill extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? '';
  }
}

const send = (target: EventTarget, type: string, init: PointerEventInit): void => {
  target.dispatchEvent(
    new PointerEventPolyfill(type, { bubbles: true, cancelable: true, pointerType: 'mouse', clientY: 40, ...init }),
  );
};

let container: HTMLElement;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => container.remove());

function mount() {
  const gantt = createGantt({
    tasks: [{ id: toTaskId('t'), name: 't', start: '2026-01-05T09:00', end: '2026-01-08T17:00', progress: 0, type: 'task' }],
    viewMode: 'day',
  });
  gantt.mount(container);
  const bar = container.querySelector('.fg-task__bar')!;
  const x = Number(bar.getAttribute('x')) + 30;
  return { gantt, bar, x, start: () => String(gantt.getTask(toTaskId('t'))!.start) };
}

describe('drag needs the primary button held', () => {
  it.each([1, 2])('button %i does not start a drag', (button) => {
    const { bar, x, start } = mount();
    const before = start();
    send(bar, 'pointerdown', { button, buttons: button === 2 ? 2 : 4, clientX: x });
    send(window, 'pointermove', { buttons: button === 2 ? 2 : 4, clientX: x + 180 });
    send(window, 'pointerup', { button, clientX: x + 180 });
    expect(start()).toBe(before);
  });

  it('a lost pointerup: the next move with no button cancels the gesture', () => {
    const { bar, x, start } = mount();
    const before = start();
    send(bar, 'pointerdown', { button: 0, buttons: 1, clientX: x });
    send(window, 'pointermove', { buttons: 1, clientX: x + 120 });
    send(window, 'pointermove', { buttons: 0, clientX: x + 180 });
    expect(container.querySelector('.fg-task--dragging')).toBeNull();
    expect(container.querySelector('.fg-task')!.getAttribute('transform')).toBeFalsy();
    expect(document.body.style.cursor).toBe('');
    send(window, 'pointerup', { button: 0, clientX: x + 180 });
    expect(start()).toBe(before);
  });
});
