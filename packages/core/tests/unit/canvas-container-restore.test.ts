// @vitest-environment jsdom
//
// The Canvas renderer bounds the host container's height and overflow; `destroy()` puts them back.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createCanvasRenderer } from '../../src/render/canvas-renderer.js';
import { toTaskId, type Task } from '../../src/types.js';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const tasks: Task[] = [
  { id: toTaskId('t'), name: 't', start: '2026-01-05', end: '2026-01-09', progress: 0, type: 'task', createdAt: new Date(), updatedAt: new Date() },
];
const styled = (css: string): HTMLDivElement => {
  const c = document.createElement('div');
  c.style.cssText = css;
  document.body.append(c);
  return c;
};

describe('canvas destroy() restores the container', () => {
  it.each(['', 'height: 80vh; overflow-y: hidden;', 'overflow: scroll;'])('host style "%s"', (css) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => new Proxy({} as Record<string | symbol, unknown>, { get: (t, p) => (p in t ? t[p] : () => {}) }) as never,
    );
    const c = styled(css);
    const before = [c.style.height, c.style.overflowY];
    const h = createCanvasRenderer(c, { tasks, dependencies: [] });
    expect(c.style.overflowY).toBe('auto');
    h.destroy();
    expect([c.style.height, c.style.overflowY]).toEqual(before);
  });

  it('also when construction fails', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    const c = styled('height: 50px');
    expect(() => createCanvasRenderer(c, { tasks, dependencies: [] })).toThrow();
    expect([c.style.height, c.style.overflowY, c.childElementCount]).toEqual(['50px', '', 0]);
  });
});
