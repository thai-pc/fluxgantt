// @vitest-environment jsdom
//
// A paint error must never reach the mutation that triggered it: a mounted Canvas chart that
// outgrows the <canvas> size limit swaps to SVG, and the store, history and events stay in step.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGantt } from '../helpers/create-gantt.js';
import { CANVAS_AUTO_SWITCH_THRESHOLD } from '../../src/render/mixin.js';
import { toTaskId } from '../../src/types.js';
import type { TaskInput } from '../../src/store/index.js';

const task = (id: string, start: string, end: string): TaskInput => ({
  id: toTaskId(id), name: id, start, end, progress: 0, type: 'task',
});

const TIMEOUT = 60_000;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, p) => (p in t ? t[p] : (): void => {}),
  }) as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx);
});
afterEach(() => {
  container.remove();
  vi.restoreAllMocks();
});

async function mountCanvas(viewMode: 'day' | 'month', extra: TaskInput[] = []) {
  // Children of one collapsed parent: enough tasks for Canvas, but only a row or two to paint.
  const kids = Array.from({ length: CANVAS_AUTO_SWITCH_THRESHOLD }, (_, i) => ({
    ...task(`k${i}`, '2027-01-04T09:00', '2027-01-08T17:00'),
    parent: toTaskId('t0'),
  }));
  const gantt = createGantt({
    tasks: [task('t0', '2027-01-04T09:00', '2027-01-08T17:00'), ...kids, ...extra],
    viewMode,
    enableCriticalPath: false, // CPM over 2000 tasks is slow on the polyfill and irrelevant here
  });
  gantt.toggleCollapse(toTaskId('t0'));
  const renderers: unknown[] = [];
  gantt.on('renderer:selected', (p) => renderers.push(p));
  gantt.mount(container);
  await vi.waitFor(() => expect(renderers).toHaveLength(1), TIMEOUT);
  expect(container.querySelector('canvas')).not.toBeNull();
  return { gantt, renderers };
}

describe('paint errors stay out of mutations', () => {
  it('a data change that overflows the canvas succeeds and swaps to SVG', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { gantt, renderers } = await mountCanvas('day');
    const added = vi.fn();
    gantt.on('task:added', added);

    expect(() => gantt.addTask(task('far', '2030-06-01T09:00', '2030-06-03T17:00'))).not.toThrow();
    expect(added).toHaveBeenCalledTimes(1);
    expect(gantt.canUndo()).toBe(true);

    await vi.waitFor(() => expect(renderers).toHaveLength(2), TIMEOUT);
    expect(renderers[1]).toMatchObject({ renderer: 'svg', canvasFallbackReason: 'dimension-exceeded' });
    expect(container.querySelector('canvas')).toBeNull();
    expect(container.querySelector('svg [data-task-id="far"]')).not.toBeNull();
  }, TIMEOUT);

  it('zoomTo past the limit emits viewport:changed and swaps to SVG, keeping focus in the chart', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { gantt, renderers } = await mountCanvas('month', [task('far', '2030-06-01T09:00', '2030-06-03T17:00')]);
    const changed = vi.fn();
    gantt.on('viewport:changed', changed);
    container.querySelector<HTMLElement>('[data-task-id="t0"]')!.focus();

    expect(() => gantt.zoomTo('day')).not.toThrow();
    expect(changed).toHaveBeenCalledTimes(1);

    await vi.waitFor(() => expect(renderers).toHaveLength(2), TIMEOUT);
    expect(container.querySelector('svg')!.contains(document.activeElement)).toBe(true);
  }, TIMEOUT);

  it('an unmount before the swap runs leaves the container empty', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { gantt } = await mountCanvas('day');
    gantt.addTask(task('far', '2030-06-01T09:00', '2030-06-03T17:00'));
    gantt.unmount();
    await Promise.resolve();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('canvas')).toBeNull();
  }, TIMEOUT);
});
