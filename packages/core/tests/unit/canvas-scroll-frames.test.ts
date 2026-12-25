// @vitest-environment jsdom
//
// A scroll frame repaints from the cached layout: no repeated warnings, range or grid-column work.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createCanvasRenderer, type CanvasRendererInput } from '../../src/render/canvas-renderer.js';
import * as base from '../../src/render/renderer-base.js';
import { toTaskId, type Task } from '../../src/types.js';

vi.mock('../../src/render/renderer-base.js', async (importOriginal) => {
  const actual = await importOriginal<typeof base>();
  return {
    ...actual,
    deriveTimeRange: vi.fn(actual.deriveTimeRange),
    layoutRows: vi.fn(actual.layoutRows),
    layoutTaskBar: vi.fn(actual.layoutTaskBar),
    computeGridColumns: vi.fn(actual.computeGridColumns),
  };
});

const task = (i: number, start: string, end: string): Task => ({
  id: toTaskId(`t${i}`), name: `t${i}`, start, end, progress: 0, type: 'task', createdAt: new Date(), updatedAt: new Date(),
});
const tasks = Array.from({ length: 200 }, (_, i) => task(i, '2027-01-04', '2027-01-08'));
tasks.push(task(200, '2027-01-09', '2027-01-04')); // ends before it starts

let frames: FrameRequestCallback[] = [];
let container: HTMLDivElement;
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => new Proxy({} as Record<string | symbol, unknown>, { get: (t, p) => (p in t ? t[p] : () => {}) }) as never,
  );
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(() => {
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const scroll = (top: number): void => {
  container.scrollTop = top;
  container.dispatchEvent(new Event('scroll'));
  frames.splice(0).forEach((cb) => cb(0));
};
const calls = () =>
  [base.deriveTimeRange, base.layoutRows, base.layoutTaskBar, base.computeGridColumns].map((f) => vi.mocked(f).mock.calls.length);

const input = (rev?: number, list = tasks): CanvasRendererInput => ({
  tasks: list, dependencies: [], ...(rev === undefined ? {} : { rev }),
});

describe('canvas scroll frames', () => {
  it('warns about an end-before-start task once, not on every frame', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = createCanvasRenderer(container, input());
    for (const top of [300, 600, 900]) scroll(top);
    expect(warn).toHaveBeenCalledTimes(1);
    h.destroy();
  });

  it('do not recompute the layout; a data update does', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = createCanvasRenderer(container, input(1));
    vi.clearAllMocks();
    for (const top of [300, 600, 900]) scroll(top);
    h.update({ ...input(1), selectedTaskIds: [toTaskId('t3')] });
    expect(calls()).toEqual([0, 0, 0, 0]);
    h.update(input(2, tasks.slice(0, 50)));
    expect(calls()).toEqual([1, 1, 50, 1]);
    vi.clearAllMocks();
    h.setOptions({ viewMode: 'day' });
    expect(calls()).toEqual([1, 1, 50, 1]);
    h.destroy();
  });
});
