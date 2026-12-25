// @vitest-environment jsdom
//
// `scrollToTask` on a rolled-up summary scrolls to the bar as painted, not to its authored dates.
import { describe, it, expect, afterEach } from 'vitest';
import { createGantt } from '../../src/gantt.js';
import { withRender } from '../../src/render/mixin.js';
import { withViewport } from '../../src/viewport/mixin.js';
import { computeRollup } from '../../src/compute/rollup.js';
import { toTaskId } from '../../src/types.js';

afterEach(() => document.body.replaceChildren());

const task = (id: string, start: string, end: string, parent?: string) => ({
  id: toTaskId(id), name: id, start, end, progress: 0, type: 'task' as const,
  ...(parent ? { parent: toTaskId(parent) } : {}),
});

function chart(rollup?: typeof computeRollup) {
  const gantt = withViewport(
    withRender(
      createGantt({
        viewMode: 'day',
        ...(rollup ? { rollup } : {}),
        tasks: [
          task('p', '2027-01-04', '2027-01-05'),
          task('k', '2027-06-01', '2027-06-05', 'p'),
          task('a', '2027-01-04', '2027-01-05'),
        ],
      }),
    ),
  );
  const container = document.createElement('div');
  Object.defineProperties(container, { clientWidth: { value: 600 }, clientHeight: { value: 400 } });
  document.body.append(container);
  gantt.mount(container);
  const bar = container.querySelector('g[data-task-id="p"] .fg-task__bar')!;
  return { gantt, container, barLeft: Number(bar.getAttribute('x')) - 160 };
}

describe('scrollToTask with rollup', () => {
  it('parks the rolled-up bar, which starts where the children start', () => {
    const { gantt, container, barLeft } = chart(computeRollup);
    gantt.scrollToTask(toTaskId('p'), { align: 'start' });
    expect(container.scrollLeft).toBeCloseTo(barLeft, 0);
  });

  it('uses the authored dates when the provider throws', () => {
    const { gantt, container, barLeft } = chart(() => {
      throw new Error('boom');
    });
    gantt.scrollToTask(toTaskId('p'), { align: 'start' });
    expect(container.scrollLeft).toBeCloseTo(barLeft, 0);
  });
});
