// @vitest-environment jsdom
//
// `unmount()` hands the container back as it was: no injected <style>, listeners or observer.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createGantt } from '../../src/gantt.js';
import { withRender } from '../../src/render/mixin.js';
import { withInteraction } from '../../src/interaction/mixin.js';
import { withResponsive } from '../../src/responsive/mixin.js';
import { toTaskId } from '../../src/types.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const chart = () =>
  withResponsive(
    withInteraction(
      withRender(
        createGantt({
          tasks: [{ id: toTaskId('t'), name: 't', start: '2026-01-05', end: '2026-01-09', progress: 0, type: 'task' }],
        }),
      ),
    ),
  );

describe('withResponsive after unmount()', () => {
  it('removes its style, window listeners and observer, and reports the default column', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    let observing = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {
          observing++;
        }
        disconnect(): void {
          observing = 0;
        }
      },
    );
    const live = new Set<string>();
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, o) => {
      live.add(type);
      add(type, fn, o);
    });
    vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, o) => {
      live.delete(type);
      remove(type, fn, o);
    });

    const gantt = chart();
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 300, configurable: true });
    document.body.append(container);
    gantt.mount(container);
    expect(container.querySelector('style[data-fg-responsive]')).not.toBeNull();
    expect(live.has('pointermove')).toBe(true);
    expect(gantt.getLabelColumnWidth()).toBe(120);

    gantt.unmount();
    expect(container.childElementCount).toBe(0);
    expect([...live]).toEqual([]);
    expect(observing).toBe(0);
    expect(gantt.getLabelColumnWidth()).toBe(160);

    gantt.mount(container);
    expect(container.querySelectorAll('style[data-fg-responsive]')).toHaveLength(1);
    gantt.destroy();
    expect(container.childElementCount).toBe(0);
  });
});
