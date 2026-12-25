// @vitest-environment jsdom
//
// DOM facade tests (spec-gantt-facade.md §8.2) — mount()/unmount()/destroy(), the reactive
// store->render effect, and the drag-move -> task:moved wiring. Runs under jsdom (per-file
// override; the rest of core stays `environment: 'node'`), matching svg-renderer.test.ts /
// drag-move.test.ts.
//
// The trailing `describe('renderer auto-switch', ...)` block (spec-canvas-auto-switch.md §11)
// lives HERE rather than in `gantt.test.ts` (the location named in the original ticket text) —
// a deliberate deviation, flagged for review: `gantt.test.ts`'s own header comment restricts it
// to the DOM-free `node` environment and explicitly says "DOM tests... live in
// gantt-dom.test.ts". mount()'s auto-switch behavior is fundamentally DOM-dependent (it
// creates/paints a real `<canvas>`/`<svg>` into a real `HTMLElement`), so this file's existing
// jsdom setup (and its `container`/`PointerEventPolyfill` conventions) is the correct home.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGantt } from '../helpers/create-gantt.js';
import { getInternal } from '../../src/gantt-internal.js';
import { CANVAS_AUTO_SWITCH_THRESHOLD } from '../../src/render/mixin.js';
import { createSvgRenderer } from '../../src/render/svg-renderer.js';
import { CanvasDimensionExceededError, createCanvasRenderer, type CanvasRendererHandle } from '../../src/render/canvas-renderer.js';
import { layoutRows, layoutTaskBar } from '../../src/render/renderer-base.js';
import { computeRollup } from '../../src/compute/rollup.js';
import { toTaskId, type Task } from '../../src/types.js';
import type { TaskInput } from '../../src/store/index.js';
// Type-only namespace import so `importOriginal`'s generic below can reference the module's
// shape without an inline `typeof import(...)` type query (forbidden by
// @typescript-eslint/consistent-type-imports — erased at compile time either way).
import type * as CanvasRendererModule from '../../src/render/canvas-renderer.js';
import * as criticalPath from '../../src/compute/critical-path.js';

// Pass-through spy: only used to count CPM calls on the Canvas -> SVG fallback path.
vi.mock('../../src/compute/critical-path.js', async (importOriginal) => {
  const actual = await importOriginal<typeof criticalPath>();
  return { ...actual, computeCriticalPath: vi.fn(actual.computeCriticalPath) };
});

// `vi.fn(actual.createCanvasRenderer)` wraps the REAL implementation by default (success-path
// tests exercise the genuine Canvas renderer, not a stub) while letting individual tests swap
// in a one-shot failure via `mockImplementationOnce` (spec §11's dimension-exceeded/
// construction-failed scenarios). Hoisted/static for the whole file — harmless to every other
// describe block above, since none of them mount a project above
// `CANVAS_AUTO_SWITCH_THRESHOLD` (the only path that ever calls this).
vi.mock('../../src/render/canvas-renderer.js', async (importOriginal) => {
  const actual = await importOriginal<typeof CanvasRendererModule>();
  return { ...actual, createCanvasRenderer: vi.fn(actual.createCanvasRenderer) };
});

function taskInput(id: string, start: string, end: string, extra: Partial<TaskInput> = {}): TaskInput {
  return { id: toTaskId(id), name: id, start, end, progress: 0, type: 'task', ...extra };
}

// --- GanttConfig.rollup (spec-summary-rollup.md Ticket B2) -----------------------------------

describe('config.rollup — facade wiring', () => {
  /** Parent 'p' authored Jan 5–6 but its children run to Jan 20, so a rolled-up 'p' is visibly
   *  wider than its authored span. */
  const hierarchy: TaskInput[] = [
    taskInput('p', '2026-01-05T09:00', '2026-01-06T17:00', { type: 'summary' }),
    taskInput('c1', '2026-01-05T09:00', '2026-01-10T17:00', { parent: toTaskId('p') }),
    taskInput('c2', '2026-01-12T09:00', '2026-01-20T17:00', { parent: toTaskId('p') }),
  ];

  const barWidth = (id: string): number =>
    Number(
      (container.querySelector(`.fg-task[data-task-id="${id}"] .fg-task__bar`) as SVGElement).getAttribute('width'),
    );

  it('omitted by default — the summary row is drawn at its own authored span', () => {
    const gantt = createGantt({ tasks: hierarchy });
    gantt.mount(container);
    expect(container.querySelector('.fg-task[data-task-id="p"]')!.getAttribute('data-rolled-up')).toBeNull();
    const authored = barWidth('p');
    gantt.destroy();

    const rolled = createGantt({ tasks: hierarchy, rollup: computeRollup });
    rolled.mount(container);
    expect(barWidth('p')).toBeGreaterThan(authored);
    rolled.destroy();
  });

  it('a provider that throws is swallowed: authored dates are drawn and one warning is emitted', () => {
    // The provider is HOST code, so the never-throw guard inside the reactive render effect is
    // load-bearing, not merely defensive — letting it propagate would wedge the whole chart.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plain = createGantt({ tasks: hierarchy });
    plain.mount(container);
    const authored = barWidth('p');
    plain.destroy();

    const gantt = createGantt({
      tasks: hierarchy,
      rollup: () => {
        throw new Error('boom');
      },
    });
    expect(() => gantt.mount(container)).not.toThrow();
    expect(barWidth('p')).toBe(authored);
    expect(warn).toHaveBeenCalled();
    gantt.destroy();
  });

  it('applies on the FIRST paint, not only after the next store mutation', () => {
    // Regression guard for seeding `renderInput()` as well as the reactive effect: otherwise a
    // hierarchical chart paints one frame of authored geometry and visibly jumps.
    const gantt = createGantt({ tasks: hierarchy, rollup: computeRollup });
    gantt.mount(container);
    expect(container.querySelector('.fg-task[data-task-id="p"]')!.getAttribute('data-rolled-up')).toBe('true');
    gantt.destroy();
  });

  it('recomputes reactively: moving a child widens the parent bar', () => {
    const gantt = createGantt({ tasks: hierarchy, rollup: computeRollup });
    gantt.mount(container);
    const before = barWidth('p');
    gantt.moveTask(toTaskId('c2'), '2026-02-01T09:00');
    expect(barWidth('p')).toBeGreaterThan(before);
    gantt.destroy();
  });

  it('never writes back: getTasks() still reports the AUTHORED dates (derived on read)', () => {
    const gantt = createGantt({ tasks: hierarchy, rollup: computeRollup });
    gantt.mount(container);
    const p = gantt.getTask(toTaskId('p'))!;
    expect(String(p.start)).toContain('2026-01-05');
    expect(String(p.end)).toContain('2026-01-06');
    gantt.destroy();
  });
});



// --- Minimal PointerEvent polyfill — jsdom@25.0.1 doesn't ship one (see drag-move.test.ts §8.1). ----
class PointerEventPolyfill extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: MouseEventInit & { pointerId: number }) {
    super(type, init);
    this.pointerId = init.pointerId;
  }
}
const PointerEventCtor: typeof PointerEvent =
  (globalThis as { PointerEvent?: typeof PointerEvent }).PointerEvent ??
  (PointerEventPolyfill as unknown as typeof PointerEvent);

function dispatchPointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  init: { pointerId: number; clientX: number; clientY: number; bubbles?: boolean },
): void {
  target.dispatchEvent(
    new PointerEventCtor(type, {
      pointerId: init.pointerId,
      clientX: init.clientX,
      clientY: init.clientY,
      bubbles: init.bubbles ?? false,
      cancelable: true,
    }),
  );
}

let container: HTMLElement;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  container.remove();
  vi.restoreAllMocks();
});

describe('mount() — initial render', () => {
  it('renders into container (svg present, row/bar count matches config.tasks.length)', () => {
    const gantt = createGantt({
      tasks: [
        taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00'),
        taskInput('b', '2026-01-06T09:00', '2026-01-07T09:00'),
      ],
    });
    gantt.mount(container);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.querySelectorAll('.fg-task')).toHaveLength(2);
  });

  it('empty-config mount does not throw, renders an empty grid (item B)', () => {
    const gantt = createGantt({});
    expect(() => gantt.mount(container)).not.toThrow();
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.querySelectorAll('.fg-task')).toHaveLength(0);
  });

  it('mounting with 0 tasks then adding the FIRST task does not throw (empty -> populated transition, regression)', () => {
    // Regression: `#renderNow` used to call `applyViewportOptions()` (whose `setOptions` triggers an
    // immediate `render()` against the renderer's STALE, still-empty internal task list)
    // BEFORE `handle.update()` had pushed the new task — `deriveTimeRange` throws when both
    // `timeRange` is unset AND `tasks` is empty. `#renderNow` must order the two calls so
    // the renderer's internal state is never observed with an unset `timeRange` and an
    // empty task list at the same time, in either transition direction.
    const gantt = createGantt({ tasks: [] });
    gantt.mount(container);
    expect(container.querySelectorAll('.fg-task')).toHaveLength(0);

    expect(() =>
      gantt.addTask(taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')),
    ).not.toThrow();
    expect(container.querySelectorAll('.fg-task')).toHaveLength(1);
  });

  it('removing the LAST task then adding a new one does not throw (populated -> empty -> populated, regression)', () => {
    const gantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    gantt.mount(container);

    gantt.removeTask(toTaskId('a'));
    expect(container.querySelectorAll('.fg-task')).toHaveLength(0);

    expect(() =>
      gantt.addTask(taskInput('b', '2026-01-06T09:00', '2026-01-07T09:00')),
    ).not.toThrow();
    expect(container.querySelectorAll('.fg-task')).toHaveLength(1);
  });
});

describe('reactive re-render (the store -> render effect)', () => {
  it('a store mutation while mounted triggers a further render pass, without calling handle.update() directly', () => {
    const gantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    gantt.mount(container);
    expect(container.querySelectorAll('.fg-task')).toHaveLength(1);

    gantt.addTask(taskInput('b', '2026-01-06T09:00', '2026-01-07T09:00'));

    expect(container.querySelectorAll('.fg-task')).toHaveLength(2);
  });

  it('removing every task down to zero does not throw and omits the critical path from that point on (0-task branch of §5.6)', () => {
    const gantt = createGantt({
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00'), taskInput('b', '2026-01-06T09:00', '2026-01-07T09:00')],
    });
    gantt.mount(container);
    expect(() => {
      gantt.removeTask(toTaskId('a'));
      gantt.removeTask(toTaskId('b'));
    }).not.toThrow();
    expect(container.querySelectorAll('.fg-task')).toHaveLength(0);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('drag commit -> facade event wiring', () => {
  function mountWithTask(options: Parameters<typeof createGantt>[0] = {}) {
    const gantt = createGantt({
      tasks: [taskInput('t1', '2026-01-05T09:00', '2026-01-07T09:00')],
      ...options,
    });
    gantt.mount(container);
    const groupEl = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;
    return { gantt, groupEl };
  }

  it('a drag that snaps to zero days commits nothing: no task:moved, the stored start is untouched', () => {
    const { gantt, groupEl } = mountWithTask();
    const moved = vi.fn();
    gantt.on('task:moved', moved);
    const before = gantt.getTask(toTaskId('t1'))!;

    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    // pixelsPerDay(week) = 24 -> dx=5 is past the 4 px threshold but snaps to 0 days
    dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 105, clientY: 50 });
    dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 105, clientY: 50 });

    expect(moved).not.toHaveBeenCalled();
    const after = gantt.getTask(toTaskId('t1'))!;
    expect(after.start).toBe(before.start); // same string, not re-stored as a ZonedDateTime
    expect(after.end).toBe(before.end);
  });

  it('a drag gesture fires task:moved with the correct prevStart, and the store reflects the new start/end', () => {
    const { gantt, groupEl } = mountWithTask();
    const moved = vi.fn();
    gantt.on('task:moved', moved);
    const before = gantt.getTask(toTaskId('t1'))!;

    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    // pixelsPerDay(week) = 24 -> dx=48 => 2 days
    dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 148, clientY: 50 });
    dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 148, clientY: 50 });

    expect(moved).toHaveBeenCalledTimes(1);
    const [task, prevStart] = moved.mock.calls[0] as [Task, unknown];
    expect(task.id).toBe('t1');
    expect(prevStart).toBe(before.start);

    const after = gantt.getTask(toTaskId('t1'))!;
    expect(after.start).not.toBe(before.start);
    expect(after.start.toString()).toContain('2026-01-07');
    expect(after.end.toString()).toContain('2026-01-09');
  });

  it("schedulingMode: 'auto' — a drag-move commit cascades: the dependent successor's task:moved fires (after the mover's own), and its stored start actually shifted (spec-cascade.md §9)", () => {
    const { gantt, groupEl } = mountWithTask({
      schedulingMode: 'auto',
      tasks: [
        taskInput('t1', '2026-01-05T09:00', '2026-01-07T09:00'),
        // t2 starts right after t1's original end — comfortably satisfied pre-drag, but the
        // drag below (t1 +2 days) pushes t1's end past t2's current start, violating the FS
        // link and forcing t2 to cascade.
        taskInput('t2', '2026-01-07T10:00', '2026-01-08T10:00'),
      ],
      dependencies: [{ from: toTaskId('t1'), to: toTaskId('t2'), type: 'FS' }],
    });
    const moved = vi.fn();
    gantt.on('task:moved', moved);
    const beforeT2 = gantt.getTask(toTaskId('t2'))!;

    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 148, clientY: 50 }); // +2 days
    dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 148, clientY: 50 });

    const movedIds = moved.mock.calls.map((c) => (c[0] as Task).id);
    expect(movedIds[0]).toBe(toTaskId('t1')); // mover's own event fires first
    expect(movedIds).toContain(toTaskId('t2')); // then the cascaded successor

    const afterT2 = gantt.getTask(toTaskId('t2'))!;
    expect(afterT2.start).not.toBe(beforeT2.start);
  });

  it('readOnly: true — a synthetic drag never fires task:moved and never mutates the task', () => {
    const { gantt, groupEl } = mountWithTask({ readOnly: true });
    const moved = vi.fn();
    gantt.on('task:moved', moved);
    const before = gantt.getTask(toTaskId('t1'))!;

    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 148, clientY: 50 });
    dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 148, clientY: 50 });

    expect(moved).not.toHaveBeenCalled();
    const after = gantt.getTask(toTaskId('t1'))!;
    expect(after.start).toBe(before.start);
    expect(after.end).toBe(before.end);
  });
});

describe('unmount() / remount()', () => {
  it('unmount() removes the <svg>; a subsequent mutation does not throw and does not touch the (absent) DOM', () => {
    const gantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    gantt.mount(container);
    expect(container.querySelector('svg')).not.toBeNull();

    gantt.unmount();
    expect(container.querySelector('svg')).toBeNull();

    expect(() => gantt.addTask(taskInput('b', '2026-01-06T09:00', '2026-01-07T09:00'))).not.toThrow();
    expect(container.children).toHaveLength(0);
  });

  it('mount() again after unmount() (remount) re-renders current state, including post-unmount mutations', () => {
    const gantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    gantt.mount(container);
    gantt.unmount();
    gantt.addTask(taskInput('b', '2026-01-06T09:00', '2026-01-07T09:00'));

    gantt.mount(container);
    expect(container.querySelectorAll('.fg-task')).toHaveLength(2);
  });

  it('mount() called twice without an intervening unmount() (implicit remount, item A) leaves exactly one <svg>', () => {
    const gantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    const container2 = document.createElement('div');
    document.body.appendChild(container2);

    gantt.mount(container);
    gantt.mount(container2); // implicit remount into a different container

    expect(container.querySelectorAll('svg.fg-timeline')).toHaveLength(0); // old mount torn down
    expect(container2.querySelectorAll('svg.fg-timeline')).toHaveLength(1);

    container2.remove();
  });

  it('mount() called twice into the SAME container tears down the old <svg> first — no duplicate', () => {
    const gantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    gantt.mount(container);
    gantt.mount(container);
    expect(container.querySelectorAll('svg.fg-timeline')).toHaveLength(1);
  });
});

describe('destroy() while mounted', () => {
  it('removes the <svg>; a drag mid-flight at the moment of destroy() leaves no leaked window pointer listeners', () => {
    const gantt = createGantt({ tasks: [taskInput('t1', '2026-01-05T09:00', '2026-01-07T09:00')] });
    gantt.mount(container);
    const groupEl = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;
    const moved = vi.fn();
    gantt.on('task:moved', moved);

    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 148, clientY: 50 });

    gantt.destroy();
    expect(container.children).toHaveLength(0);

    expect(() => {
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 300, clientY: 50 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 300, clientY: 50 });
    }).not.toThrow();
    expect(moved).not.toHaveBeenCalled();
    expect(document.body.style.cursor).toBe('');
  });
});

describe('refresh() — manual repaint escape hatch', () => {
  it('repaints without throwing while mounted; a no-op headless/post-destroy', () => {
    const gantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    expect(() => gantt.refresh()).not.toThrow(); // headless, never mounted
    gantt.mount(container);
    expect(() => gantt.refresh()).not.toThrow();
    gantt.destroy();
    expect(() => gantt.refresh()).not.toThrow();
  });
});

describe('click-select — mount() wiring (spec-selection.md §12.4)', () => {
  it('clicking a rendered .fg-task adds fg-task--selected after the reactive re-render, and getSelection() reflects it', () => {
    const gantt = createGantt({
      tasks: [taskInput('t1', '2026-01-05T09:00', '2026-01-07T09:00')],
    });
    gantt.mount(container);
    const groupEl = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;
    expect(groupEl.classList.contains('fg-task--selected')).toBe(false);

    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 100, clientY: 50 });

    const groupElAfter = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;
    expect(groupElAfter.classList.contains('fg-task--selected')).toBe(true);
    expect(gantt.getSelection()).toEqual([toTaskId('t1')]);
  });

  it("selection:changed fires on a real click via gantt.on(...)", () => {
    const gantt = createGantt({
      tasks: [taskInput('t1', '2026-01-05T09:00', '2026-01-07T09:00')],
    });
    gantt.mount(container);
    const changed = vi.fn();
    gantt.on('selection:changed', changed);
    const groupEl = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;

    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 100, clientY: 50 });

    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith([toTaskId('t1')]);
  });

  it('readOnly: true — drag-move does NOT fire, but click-select STILL works (Q2 regression)', () => {
    const gantt = createGantt({
      tasks: [taskInput('t1', '2026-01-05T09:00', '2026-01-07T09:00')],
      readOnly: true,
    });
    gantt.mount(container);
    const moved = vi.fn();
    const changed = vi.fn();
    gantt.on('task:moved', moved);
    gantt.on('selection:changed', changed);
    const groupEl = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;

    // A drag (exceeds threshold) must not move the task under readOnly.
    dispatchPointer(groupEl, 'pointerdown', { pointerId: 1, clientX: 100, clientY: 50, bubbles: true });
    dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 200, clientY: 50 });
    dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 200, clientY: 50 });
    expect(moved).not.toHaveBeenCalled();

    // A plain click still selects.
    const groupEl2 = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;
    dispatchPointer(groupEl2, 'pointerdown', { pointerId: 2, clientX: 100, clientY: 50, bubbles: true });
    dispatchPointer(window, 'pointerup', { pointerId: 2, clientX: 100, clientY: 50 });

    const groupElAfter = container.querySelector('.fg-task[data-task-id="t1"]') as SVGGElement;
    expect(groupElAfter.classList.contains('fg-task--selected')).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(gantt.getSelection()).toEqual([toTaskId('t1')]);
  });

  it('a task both critical AND selected renders BOTH classes, and the inline critical stroke/stroke-dasharray are unaffected by selection', () => {
    // Two independent, equal-length tasks → both are critical (each is its own zero-slack path).
    const gantt = createGantt({
      tasks: [
        taskInput('a', '2026-01-05T09:00', '2026-01-05T17:00'),
        taskInput('b', '2026-01-05T09:00', '2026-01-05T17:00'),
      ],
    });
    gantt.mount(container);
    gantt.select(toTaskId('a'));

    const groupEl = container.querySelector('.fg-task[data-task-id="a"]') as SVGGElement;
    expect(groupEl.classList.contains('fg-task--critical')).toBe(true);
    expect(groupEl.classList.contains('fg-task--selected')).toBe(true);

    const bar = groupEl.querySelector('.fg-task__bar') as SVGRectElement;
    expect(bar.style.getPropertyValue('stroke-dasharray')).not.toBe('');
    expect(bar.style.getPropertyValue('stroke')).not.toBe('');
  });

  it('aria-label includes ", selected" when selected, ", critical path" when critical, both suffixes (critical then selected) when both', () => {
    // Independent (no dependencies) tasks: a task's own late-finish is bounded by the
    // GLOBAL projectEnd (see computeCriticalPath's backward pass), so the LONGER task ('a',
    // whose own end IS projectEnd) is critical (zero slack), while the SHORTER task ('b',
    // ending before projectEnd) has positive slack — not critical. A third, unselected task
    // ('c') stays neither critical nor selected, as a negative control.
    const gantt = createGantt({
      tasks: [
        taskInput('a', '2026-01-05T09:00', '2026-01-05T17:00'), // 8h — drives projectEnd, critical
        taskInput('b', '2026-01-05T09:00', '2026-01-05T13:00'), // 4h — ends early, positive slack
        taskInput('c', '2026-01-05T09:00', '2026-01-05T11:00'), // 2h — unselected control
      ],
    });
    gantt.mount(container);
    gantt.select([toTaskId('a'), toTaskId('b')]);

    const critAndSelected = container.querySelector('.fg-task[data-task-id="a"]') as SVGGElement;
    expect(critAndSelected.classList.contains('fg-task--critical')).toBe(true);
    expect(critAndSelected.classList.contains('fg-task--selected')).toBe(true);
    expect(critAndSelected.getAttribute('aria-label')).toMatch(/critical path, selected$/);

    const selectedOnly = container.querySelector('.fg-task[data-task-id="b"]') as SVGGElement;
    expect(selectedOnly.classList.contains('fg-task--critical')).toBe(false);
    expect(selectedOnly.classList.contains('fg-task--selected')).toBe(true);
    expect(selectedOnly.getAttribute('aria-label')).toMatch(/, selected$/);
    expect(selectedOnly.getAttribute('aria-label')).not.toMatch(/critical path/);

    const neither = container.querySelector('.fg-task[data-task-id="c"]') as SVGGElement;
    expect(neither.classList.contains('fg-task--critical')).toBe(false);
    expect(neither.classList.contains('fg-task--selected')).toBe(false);
    expect(neither.getAttribute('aria-label')).not.toMatch(/selected/);
  });

  it('config.messages.taskLabel reaches the mounted SVG (proves the render/mixin threading)', () => {
    const gantt = createGantt({
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')],
      locale: 'vi',
      messages: { taskLabel: (p) => `${p.name}: hoàn thành ${p.progressPct}%` },
    });
    gantt.mount(container);
    const bar = container.querySelector('.fg-task[data-task-id="a"]') as SVGGElement;
    expect(bar.getAttribute('aria-label')).toBe('a: hoàn thành 0%');
  });

  it('config.ariaLabel names the root <svg>; omitted falls back to the English default', () => {
    const named = createGantt({
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')],
      ariaLabel: 'Kế hoạch dự án',
    });
    named.mount(container);
    expect((container.querySelector('svg') as SVGSVGElement).getAttribute('aria-label')).toBe('Kế hoạch dự án');
    named.destroy();

    const plain = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
    plain.mount(container);
    expect((container.querySelector('svg') as SVGSVGElement).getAttribute('aria-label')).toBe('Gantt chart');
  });

  it('a wildly long config.ariaLabel is truncated by the renderer (security.md string-length cap)', () => {
    const gantt = createGantt({
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')],
      ariaLabel: 'z'.repeat(500),
    });
    gantt.mount(container);
    const label = (container.querySelector('svg') as SVGSVGElement).getAttribute('aria-label') ?? '';
    expect(label.length).toBeLessThan(500);
  });

  it('a non-string config.ariaLabel from a loosely-typed JS host is coerced, not thrown on', () => {
    // `??` only guards null/undefined, so a plain-JS caller (no TS checking) reaches the
    // renderer with a number here and the old bare `.slice` threw mid-render, taking the whole
    // mount down over a cosmetic value. security.md: treat host input as untrusted at runtime,
    // not merely at compile time.
    const gantt = createGantt({
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')],
      ariaLabel: 42 as unknown as string,
    });
    expect(() => gantt.mount(container)).not.toThrow();
    expect((container.querySelector('svg') as SVGSVGElement).getAttribute('aria-label')).toBe('42');
  });

  it('aria-selected reflects selection state on every row (spec-keyboard-nav.md §3.2 supersedes the old §8 "no aria-selected" decision)', () => {
    const gantt = createGantt({
      tasks: [
        taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00'),
        taskInput('b', '2026-01-07T09:00', '2026-01-08T09:00'),
      ],
    });
    gantt.mount(container);
    gantt.select(toTaskId('a'));

    const rowA = container.querySelector('.fg-timeline__row[data-task-id="a"]');
    const rowB = container.querySelector('.fg-timeline__row[data-task-id="b"]');
    expect(rowA!.getAttribute('aria-selected')).toBe('true');
    expect(rowB!.getAttribute('aria-selected')).toBe('false');
  });
});

describe('collapse/expand — mount() wiring (spec-collapse-expand.md §7.1/§9.8)', () => {
  it('clicking a rendered .fg-timeline__row-toggle hides descendants after the reactive re-render, and isCollapsed() reflects it', () => {
    const gantt = createGantt({
      tasks: [
        taskInput('root', '2026-01-05T09:00', '2026-01-10T09:00', { type: 'summary' }),
        taskInput('child', '2026-01-05T09:00', '2026-01-06T09:00', { parent: toTaskId('root') }),
      ],
    });
    gantt.mount(container);
    expect(container.querySelector('.fg-timeline__row[data-task-id="child"]')).toBeTruthy();

    const toggle = container.querySelector('.fg-timeline__row-toggle')!;
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(gantt.isCollapsed(toTaskId('root'))).toBe(true);
    expect(container.querySelector('.fg-timeline__row[data-task-id="child"]')).toBeNull();
    const rowRoot = container.querySelector('.fg-timeline__row[data-task-id="root"]')!;
    expect(rowRoot.getAttribute('aria-expanded')).toBe('false');
  });

  it('collapse:changed fires on a real toggle-glyph click via gantt.on(...)', () => {
    const gantt = createGantt({
      tasks: [
        taskInput('root', '2026-01-05T09:00', '2026-01-10T09:00', { type: 'summary' }),
        taskInput('child', '2026-01-05T09:00', '2026-01-06T09:00', { parent: toTaskId('root') }),
      ],
    });
    gantt.mount(container);
    const changed = vi.fn();
    gantt.on('collapse:changed', changed);

    const toggle = container.querySelector('.fg-timeline__row-toggle')!;
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(changed).toHaveBeenCalledTimes(1);
  });

  /**
   * Regression for the ordering bug flagged in the collapse-expand gap review: `signals.ts`
   * runs effects synchronously outside `batch()`, so a bare (unwrapped) `toggleCollapse()` call
   * repaints IMMEDIATELY — before a subsequent `syncFocusToRows()` call has clamped focus away
   * from the row that just got hidden. Since keyboard-nav's `focusedTaskId` is a plain local
   * (not a signal), that stale clamp would trigger no further repaint at all, leaving the
   * painted roving-tabindex/focus-ring referencing a row no longer in the DOM. This test
   * verifies the FULL round trip through real mount()+DOM: focus a child row via the keyboard,
   * mouse-collapse its parent via the toggle glyph, and assert the PAINTED tabindex="0"/
   * `document.activeElement` already reference a valid, visible row in the SAME synchronous
   * tick — not stale, not requiring a second unrelated render to correct itself.
   */
  it('mouse-collapsing the focused row\'s ancestor repaints with a valid, visible roving-tabindex target in the same tick (no stale focus)', () => {
    const gantt = createGantt({
      tasks: [
        taskInput('root', '2026-01-05T09:00', '2026-01-10T09:00', { type: 'summary' }),
        taskInput('child', '2026-01-05T09:00', '2026-01-06T09:00', { parent: toTaskId('root') }),
        taskInput('other', '2026-01-11T09:00', '2026-01-12T09:00'),
      ],
    });
    gantt.mount(container);

    // Move keyboard focus onto the 'child' row (root -> child via ArrowDown), mirroring
    // keyboard-nav.test.ts's own convention for moving the internally-tracked focus.
    const rowRoot = container.querySelector('.fg-timeline__row[data-task-id="root"]') as SVGElement;
    rowRoot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    const rowChildBefore = container.querySelector('.fg-timeline__row[data-task-id="child"]') as SVGElement;
    expect(rowChildBefore.getAttribute('tabindex')).toBe('0');

    // Now mouse-collapse 'root' — hides 'child', the currently keyboard-focused row. Re-query
    // 'root' fresh: the ArrowDown keypress above already triggered a full reactive repaint
    // (new DOM nodes), so the earlier `rowRoot` reference is stale/detached — a click dispatched
    // on it would bubble only within its own detached subtree and never reach the real
    // (attached) `<svg>` listener `enableCollapseToggle` registered.
    const rowRootAfterFocus = container.querySelector('.fg-timeline__row[data-task-id="root"]') as SVGElement;
    const toggle = rowRootAfterFocus.querySelector('.fg-timeline__row-toggle')!;
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    // 'child' is gone; exactly one remaining row carries tabindex="0", and it must be a row
    // that is actually still in the DOM (not the just-hidden 'child').
    expect(container.querySelector('.fg-timeline__row[data-task-id="child"]')).toBeNull();
    const tabbable = [...container.querySelectorAll('.fg-timeline__row[tabindex="0"]')];
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]!.getAttribute('data-task-id')).not.toBe('child');
    // Nearest-visible-ancestor semantics (spec §4/§7.3): 'root' itself swallowed 'child', so
    // focus lands on 'root', not on some unrelated last row ('other').
    expect(tabbable[0]!.getAttribute('data-task-id')).toBe('root');
  });
});

describe('zoomTo() — mounted repaint + scroll-anchor preservation (spec-zoom-runtime.md §13.2)', () => {
  it('zoomTo() while mounted triggers exactly one additional synchronous repaint reflecting the new viewMode', () => {
    const gantt = createGantt({
      viewMode: 'week',
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')],
    });
    gantt.mount(container);
    const svg = container.querySelector('svg')!;
    const widthBefore = svg.getAttribute('width');

    gantt.zoomTo('month'); // pixelsPerDay shrinks (24 -> 8) -> total width shrinks

    const svgAfter = container.querySelector('svg')!;
    expect(svgAfter.getAttribute('width')).not.toBe(widthBefore);
  });

  it('scroll-anchor preservation: the centered date stays centered across a zoom, computed independently via dateToX/xToDate', () => {
    const gantt = createGantt({
      viewMode: 'week',
      tasks: [
        taskInput('a', '2026-01-01T09:00', '2026-06-30T09:00'), // wide range so scrolling is meaningful
      ],
    });
    gantt.mount(container);

    // Reach into the actually-rendered <svg>'s parent (container) — stub realistic scrolled
    // geometry the same way drag-resize.test.ts stubs getBoundingClientRect (jsdom has no
    // layout engine).
    Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(container, 'scrollWidth', { value: 4000, configurable: true });
    let scrollLeftValue = 500;
    Object.defineProperty(container, 'scrollLeft', {
      get: () => scrollLeftValue,
      set: (v: number) => {
        scrollLeftValue = v;
      },
      configurable: true,
    });

    // Independently compute the expected anchor date + expected new scrollLeft using the
    // SAME dateToX/xToDate formula the implementation uses, via a second, independently
    // created renderer at the OLD viewMode/tasks (not a re-use of gantt's internals).
    const tasksSnapshot = gantt.getTasks();
    const before = createSvgRenderer(document.createElement('div'), {
      tasks: tasksSnapshot,
      dependencies: [],
    }, { viewMode: 'week' });
    const LABEL_COLUMN_WIDTH = 160; // mirrors render/svg-renderer.ts's exported constant value
    const anchorContentX = 500 + 800 / 2 - LABEL_COLUMN_WIDTH;
    const anchorDate = before.getTimeScale().xToDate(anchorContentX);

    const after = createSvgRenderer(document.createElement('div'), {
      tasks: tasksSnapshot,
      dependencies: [],
    }, { viewMode: 'month' });
    const expectedNewAnchorX = after.getTimeScale().dateToX(anchorDate);
    const expectedScrollLeft = expectedNewAnchorX + LABEL_COLUMN_WIDTH - 800 / 2;

    gantt.zoomTo('month');

    expect(container.scrollLeft).toBeCloseTo(expectedScrollLeft, 0);
  });

  it('scroll-anchor preservation at a NON-default label-column width: the anchor follows the live painted width, not the 160px constant (spec-responsive-mobile.md)', () => {
    // Regression guard for `render/mixin.ts`'s `anchored`, which used to convert between
    // painted and content coordinate space using the imported `LABEL_COLUMN_WIDTH` constant.
    // `withResponsive()` narrows the painted column on a small viewport, so a stale 160 here
    // mis-anchors every zoom by `160 - actual` px. The width is pushed straight through
    // `setOptions()` rather than by composing the mixin, so this stays a `render/` test with no
    // dependency on `responsive/` (module-isolation rule).
    const NARROW_LABEL_WIDTH = 80;
    const gantt = createGantt({
      viewMode: 'week',
      tasks: [taskInput('a', '2026-01-01T09:00', '2026-06-30T09:00')],
    });
    gantt.mount(container);

    const handle = getInternal(gantt).mountOf()?.handle;
    expect(handle).toBeDefined();
    handle!.setOptions({ labelColumnWidth: NARROW_LABEL_WIDTH });
    // Proves the premise of the assertion below: the renderer really did repaint at 80, so a
    // failure downstream is `anchored` reading the wrong width, not the option being
    // ignored.
    expect(handle!.getLabelColumnWidth()).toBe(NARROW_LABEL_WIDTH);

    Object.defineProperty(container, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(container, 'scrollWidth', { value: 4000, configurable: true });
    let scrollLeftValue = 500;
    Object.defineProperty(container, 'scrollLeft', {
      get: () => scrollLeftValue,
      set: (v: number) => {
        scrollLeftValue = v;
      },
      configurable: true,
    });

    // Same independent recomputation as the test above, with 80 substituted for 160 in BOTH
    // conversions. The two constants have to move together: using 80 in one and 160 in the other
    // would still pass by coincidence at some viewMode pairs.
    const tasksSnapshot = gantt.getTasks();
    const before = createSvgRenderer(
      document.createElement('div'),
      { tasks: tasksSnapshot, dependencies: [] },
      { viewMode: 'week' },
    );
    const anchorDate = before
      .getTimeScale()
      .xToDate(500 + 800 / 2 - NARROW_LABEL_WIDTH);
    const after = createSvgRenderer(
      document.createElement('div'),
      { tasks: tasksSnapshot, dependencies: [] },
      { viewMode: 'month' },
    );
    const expectedScrollLeft =
      after.getTimeScale().dateToX(anchorDate) + NARROW_LABEL_WIDTH - 800 / 2;

    gantt.zoomTo('month');

    expect(container.scrollLeft).toBeCloseTo(expectedScrollLeft, 0);
  });

  it('robustness: zoomTo() on a mounted chart with NO DOM geometry stubbing (all-zero jsdom defaults) does not throw and produces a finite scrollLeft', () => {
    const gantt = createGantt({
      viewMode: 'week',
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')],
    });
    gantt.mount(container);

    expect(() => gantt.zoomTo('year')).not.toThrow();
    expect(Number.isFinite(container.scrollLeft)).toBe(true);
    expect(Number.isNaN(container.scrollLeft)).toBe(false);
  });

  it('zoom on an empty chart (0 tasks, EMPTY_STATE_WINDOW_DAYS fallback range) does not throw, view mode still updates', () => {
    const gantt = createGantt({ viewMode: 'week' });
    gantt.mount(container);
    expect(() => gantt.zoomTo('quarter')).not.toThrow();
    expect(gantt.getViewMode()).toBe('quarter');
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('keyboard focus survives a zoom-triggered repaint (regression: existing unconditional focus-restoration mechanism, new trigger)', () => {
    const gantt = createGantt({
      viewMode: 'week',
      tasks: [
        taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00'),
        taskInput('b', '2026-01-07T09:00', '2026-01-08T09:00'),
      ],
    });
    gantt.mount(container);

    // Move keyboard-nav's own focus state to row 'b' (roving tabindex) via a real Tab-in
    // (.focus()) followed by an ArrowDown keydown — matching keyboard-nav.test.ts's own
    // setup pattern. The renderer's `hadFocusInside` focus-restoration gate (spec §4.5)
    // only restores focus if `document.activeElement` was already inside the <svg> BEFORE
    // the repaint, so the initial `.focus()` on row 'a' is required, not optional.
    const rowA = container.querySelector('.fg-timeline__row[data-task-id="a"]') as SVGElement & {
      focus(opts?: FocusOptions): void;
    };
    rowA.focus();
    rowA.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));

    const rowB = container.querySelector('.fg-timeline__row[data-task-id="b"]') as SVGElement;
    expect(rowB.getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(rowB);

    gantt.zoomTo('day');

    const rowBAfter = container.querySelector('.fg-timeline__row[data-task-id="b"]') as SVGElement;
    expect(rowBAfter).not.toBeNull();
    expect(rowBAfter.getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(rowBAfter);
  });

  it("mount() -> zoomTo('day') -> unmount() -> mount() again: the second mount reflects 'day', not the original construction-time viewMode", () => {
    const gantt = createGantt({
      viewMode: 'week',
      tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')],
    });
    gantt.mount(container);
    gantt.zoomTo('day');
    gantt.unmount();

    const container2 = document.createElement('div');
    document.body.appendChild(container2);
    gantt.mount(container2);

    // pixelsPerDay(day) = 60, much wider than week(24) or the original construction default
    // — assert via the getViewMode() facade getter (state lives on the Gantt instance, not
    // the mount-scoped renderer handle) rather than re-deriving pixel widths here.
    expect(gantt.getViewMode()).toBe('day');
    container2.remove();
  });
});

describe('critical-path:computed — emit-on-change from the render effect (fix #3)', () => {
  it('does not re-emit when a mutation leaves the critical set unchanged; re-emits when it changes', () => {
    // Two independent, equal-length tasks → both are critical (each is its own zero-slack path).
    const gantt = createGantt({
      tasks: [
        taskInput('a', '2026-01-05T09:00', '2026-01-05T17:00'),
        taskInput('b', '2026-01-05T09:00', '2026-01-05T17:00'),
      ],
    });
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);
    gantt.mount(container); // effect runs once → 1 initial emit
    const afterMount = computed.mock.calls.length;
    expect(afterMount).toBe(1);

    // setProgress doesn't affect scheduling → critical set unchanged → NO re-emit
    // (the render effect still runs, but critical-path:computed is gated on change).
    gantt.setProgress(toTaskId('a'), 0.5);
    expect(computed.mock.calls.length).toBe(afterMount);

    // Adding a longer task makes it the sole critical task → critical set changes → re-emit.
    gantt.addTask(taskInput('c', '2026-01-05T09:00', '2026-01-08T17:00'));
    expect(computed.mock.calls.length).toBe(afterMount + 1);
    expect(computed.mock.lastCall?.[0]).toEqual([toTaskId('c')]);
  });
});

// --- Renderer auto-switch (spec-canvas-auto-switch.md §11) -------------------------------

/** `n` distinct, flat (no `parent`), same-day tasks — row count is all that matters for the
 *  auto-switch threshold check, so every task shares one minimal date span (keeps TimeScale's
 *  derived grid/width small and this helper fast, mirrors canvas-renderer.test.ts's own
 *  `buildFlatTasks` reasoning for why date overlap is irrelevant to row count). */
function buildManyTasks(n: number): TaskInput[] {
  const tasks: TaskInput[] = [];
  for (let i = 0; i < n; i++) {
    tasks.push(taskInput(`t${i}`, '2026-01-05T09:00', '2026-01-05T17:00'));
  }
  return tasks;
}

/** Lenient Proxy-based `CanvasRenderingContext2D` stub — unlike `canvas-renderer.test.ts`'s
 *  call-log-tracking `MockContext2D` (built to assert exact draw calls), these tests only need
 *  "a real Canvas mount completes without throwing and paints *something*", so any unknown
 *  method/property read returns a harmless no-op function (covers the `typeof ctx.roundRect ===
 *  'function'` feature-detection in `canvas-renderer.ts` too — the Proxy always answers
 *  `'function'` for an unset method). Installed via `vi.spyOn` (auto-restored by this file's
 *  existing `afterEach(() => vi.restoreAllMocks())`), matching the exact pattern
 *  `canvas-renderer.test.ts`'s own `installMockContext` established. */
function installMockCanvasContext(): void {
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return (..._args: unknown[]): void => {};
    },
    set(target, prop, value) {
      target[prop as string] = value;
      return true;
    },
  };
  const ctx = new Proxy({}, handler) as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx);
}

// A real mount() of 2000+ tasks does genuine, CPU-heavy DOM work under jsdom (2000+ real
// `<g class="fg-task">` elements, or 2000+ real Canvas 2D draw-call sequences against the
// Proxy stub above) — comfortably outside vitest's 5s default test/assertion timeouts on a
// loaded machine, even though the behavior under test is correct. Every test below that
// mounts an above-threshold project passes an explicit generous timeout (both at the `it()`
// level and to `vi.waitFor()`) for exactly that reason — not masking a bug, just sizing the
// budget to the genuinely heavy DOM work spec-canvas-auto-switch.md §11 asks these tests to
// exercise for real (no renderer internals are stubbed beyond the 2D context itself).
const HEAVY_TEST_TIMEOUT_MS = 60_000;
const HEAVY_WAIT_FOR_TIMEOUT_MS = 30_000;

describe('renderer auto-switch (spec-canvas-auto-switch.md)', () => {
  it(
    'taskCount at/below CANVAS_AUTO_SWITCH_THRESHOLD mounts SVG synchronously; renderer:selected fires before mount() returns, no canvasFallbackReason',
    () => {
      const gantt = createGantt({ tasks: buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD) });
      const selected = vi.fn();
      gantt.on('renderer:selected', selected);

      gantt.mount(container);

      expect(container.querySelector('svg')).not.toBeNull();
      expect(container.querySelector('canvas')).toBeNull();
      expect(selected).toHaveBeenCalledTimes(1);
      expect(selected).toHaveBeenCalledWith({ renderer: 'svg', taskCount: CANVAS_AUTO_SWITCH_THRESHOLD });
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'taskCount above the threshold: mount() returns synchronously with the container still empty; renderer:selected fires later with renderer "canvas"',
    async () => {
      installMockCanvasContext();
      const taskCount = CANVAS_AUTO_SWITCH_THRESHOLD + 1;
      const gantt = createGantt({ tasks: buildManyTasks(taskCount) });
      const selected = vi.fn();
      gantt.on('renderer:selected', selected);

      gantt.mount(container);

      // mount() has already returned at this point — nothing painted yet, event not fired yet.
      expect(container.querySelector('canvas')).toBeNull();
      expect(container.querySelector('svg')).toBeNull();
      expect(selected).not.toHaveBeenCalled();

      await vi.waitFor(
        () => {
          expect(selected).toHaveBeenCalledTimes(1);
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );
      expect(selected).toHaveBeenCalledWith({ renderer: 'canvas', taskCount });
      expect(container.querySelector('canvas')).not.toBeNull();
      expect(container.querySelector('svg')).toBeNull();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'CanvasDimensionExceededError during Canvas construction falls back to SVG with canvasFallbackReason "dimension-exceeded", warning exactly once',
    async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.mocked(createCanvasRenderer).mockImplementationOnce(() => {
        throw new CanvasDimensionExceededError('height', 100_000, 32_767, 3000, 1);
      });
      const taskCount = CANVAS_AUTO_SWITCH_THRESHOLD + 1;
      const gantt = createGantt({ tasks: buildManyTasks(taskCount) });
      const selected = vi.fn();
      gantt.on('renderer:selected', selected);

      gantt.mount(container);

      await vi.waitFor(
        () => {
          expect(selected).toHaveBeenCalledTimes(1);
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );
      expect(selected).toHaveBeenCalledWith({
        renderer: 'svg',
        taskCount,
        canvasFallbackReason: 'dimension-exceeded',
      });
      expect(container.querySelector('svg')).not.toBeNull();
      expect(container.querySelector('canvas')).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'a Canvas construction failure falls back to SVG with ONE critical-path computation and ONE critical-path:computed event',
    async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.mocked(createCanvasRenderer).mockImplementationOnce(() => {
        throw new CanvasDimensionExceededError('height', 100_000, 32_767, 3000, 1);
      });
      const gantt = createGantt({ tasks: buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD + 1) });
      const computed = vi.fn();
      const selected = vi.fn();
      gantt.on('critical-path:computed', computed);
      gantt.on('renderer:selected', selected);
      vi.mocked(criticalPath.computeCriticalPath).mockClear();

      gantt.mount(container);
      await vi.waitFor(
        () => {
          expect(selected).toHaveBeenCalledTimes(1);
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );

      expect(vi.mocked(criticalPath.computeCriticalPath)).toHaveBeenCalledTimes(1);
      expect(computed).toHaveBeenCalledTimes(1);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'a generic (non-CanvasDimensionExceededError) Canvas construction failure falls back to SVG with canvasFallbackReason "construction-failed"',
    async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.mocked(createCanvasRenderer).mockImplementationOnce(() => {
        throw new Error('simulated construction failure');
      });
      const taskCount = CANVAS_AUTO_SWITCH_THRESHOLD + 1;
      const gantt = createGantt({ tasks: buildManyTasks(taskCount) });
      const selected = vi.fn();
      gantt.on('renderer:selected', selected);

      gantt.mount(container);

      await vi.waitFor(
        () => {
          expect(selected).toHaveBeenCalledTimes(1);
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );
      expect(selected).toHaveBeenCalledWith({
        renderer: 'svg',
        taskCount,
        canvasFallbackReason: 'construction-failed',
      });
      expect(container.querySelector('svg')).not.toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'a dynamic import() rejection (simulated chunk-load failure) falls back to SVG with canvasFallbackReason "load-failed"',
    async () => {
      // Isolated per-test module-registry override (NOT the shared, static, file-level
      // vi.mock() above): a real ES module that throws during evaluation stays permanently
      // failed in the registry it was evaluated in, so simulating "the import() promise
      // itself rejects" needs a fresh module graph, scoped to just this one test, rather than
      // reusing the always-passthrough `createCanvasRenderer` mock every other test in this
      // block relies on.
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.resetModules();
      vi.doMock('../../src/render/canvas-renderer.js', () => {
        throw new Error('simulated chunk-load failure');
      });
      try {
        // Import the composing helper (not `src/gantt.js`) so the fresh graph includes a
        // fresh `render/mixin.js` — that is the module holding the dynamic `import()` under test.
        const { createGantt: createGanttFresh } = await import('../helpers/create-gantt.js');
        const taskCount = CANVAS_AUTO_SWITCH_THRESHOLD + 1;
        const gantt = createGanttFresh({ tasks: buildManyTasks(taskCount) });
        const selected = vi.fn();
        gantt.on('renderer:selected', selected);

        gantt.mount(container);

        await vi.waitFor(
          () => {
            expect(selected).toHaveBeenCalledTimes(1);
          },
          HEAVY_WAIT_FOR_TIMEOUT_MS,
        );
        expect(selected).toHaveBeenCalledWith({
          renderer: 'svg',
          taskCount,
          canvasFallbackReason: 'load-failed',
        });
        expect(container.querySelector('svg')).not.toBeNull();
        expect(container.querySelector('canvas')).toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        vi.doUnmock('../../src/render/canvas-renderer.js');
        vi.resetModules();
      }
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'race guard: unmount() before an in-flight above-threshold mount() resolves — no renderer:selected, container untouched, no throw',
    async () => {
      installMockCanvasContext();
      const gantt = createGantt({ tasks: buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD + 1) });
      const selected = vi.fn();
      gantt.on('renderer:selected', selected);

      expect(() => {
        gantt.mount(container); // async Canvas attempt started, not awaited
        gantt.unmount(); // supersedes before the dynamic import()/construction resolves
      }).not.toThrow();

      // Flush the still in-flight microtasks the abandoned attempt was suspended on.
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(selected).not.toHaveBeenCalled();
      expect(container.querySelector('canvas')).toBeNull();
      expect(container.querySelector('svg')).toBeNull();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'race guard: a second mount() into a different container supersedes an in-flight first mount() — only the later attempt completes',
    async () => {
      installMockCanvasContext();
      const gantt = createGantt({ tasks: buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD + 1) });
      const containerB = document.createElement('div');
      document.body.appendChild(containerB);
      const selected = vi.fn();
      gantt.on('renderer:selected', selected);

      gantt.mount(container); // first attempt, not awaited
      gantt.mount(containerB); // supersedes before the first resolves

      await vi.waitFor(
        () => {
          expect(selected).toHaveBeenCalledTimes(1);
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );
      expect(selected).toHaveBeenCalledWith(expect.objectContaining({ renderer: 'canvas' }));
      expect(container.querySelector('canvas')).toBeNull();
      expect(containerB.querySelector('canvas')).not.toBeNull();

      containerB.remove();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'exportSvg() works while Canvas-mounted (full, un-windowed chart) and leaves no stray DOM; still works while SVG-mounted',
    async () => {
      installMockCanvasContext();
      const gantt = createGantt({ tasks: buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD + 1) });
      gantt.mount(container);
      await vi.waitFor(
        () => {
          expect(container.querySelector('canvas')).not.toBeNull();
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );

      const childrenBefore = container.children.length;
      const out = gantt.exportSvg({ inlineComputedStyle: false });
      expect(out).toContain('<svg');
      expect(out.match(/role="row"/g)).toHaveLength(CANVAS_AUTO_SWITCH_THRESHOLD + 1);
      expect(container.children.length).toBe(childrenBefore);

      const svgGantt = createGantt({ tasks: [taskInput('a', '2026-01-05T09:00', '2026-01-06T09:00')] });
      const svgContainer = document.createElement('div');
      document.body.appendChild(svgContainer);
      svgGantt.mount(svgContainer);
      expect(() => svgGantt.exportSvg()).not.toThrow();
      svgContainer.remove();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'zoomTo()/zoomIn()/zoomOut()/refresh() do not throw while Canvas-mounted, and repaint',
    async () => {
      installMockCanvasContext();
      const gantt = createGantt({
        viewMode: 'week',
        tasks: buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD + 1),
      });
      gantt.mount(container);
      await vi.waitFor(
        () => {
          expect(container.querySelector('canvas')).not.toBeNull();
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );

      expect(() => gantt.zoomTo('month')).not.toThrow();
      expect(gantt.getViewMode()).toBe('month');
      expect(() => gantt.zoomIn()).not.toThrow();
      expect(() => gantt.zoomOut()).not.toThrow();
      expect(() => gantt.refresh()).not.toThrow();
      expect(container.querySelector('canvas')).not.toBeNull();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  /** jsdom has no layout: give the canvas its content box and the scroll container its (narrower)
   *  visible box, which the drag hit-test also checks. */
  function stubBoxes(h: CanvasRendererHandle): void {
    const box = (w: number) => ({ left: 0, top: 0, right: w, bottom: 600, x: 0, y: 0, width: w, height: 600, toJSON: () => ({}) });
    vi.spyOn(h.canvas, 'getBoundingClientRect').mockReturnValue(box(4000));
    vi.spyOn(h.container, 'getBoundingClientRect').mockReturnValue(box(1500));
    Object.defineProperty(h.container, 'clientWidth', { value: 1500, configurable: true });
    Object.defineProperty(h.container, 'clientHeight', { value: 600, configurable: true });
  }

  /** The live Canvas handle of a mounted chart (typed through the internal mount slot). */
  function canvasHandleOf(gantt: ReturnType<typeof createGantt>): CanvasRendererHandle {
    return getInternal(gantt).mountOf()!.handle as CanvasRendererHandle;
  }

  it(
    'Canvas mode: an editable chart attaches drag (a bar drag emits task:moved and moves the task); a readOnly chart attaches none',
    async () => {
      installMockCanvasContext();
      const tasks = [taskInput('wide', '2026-01-05T00:00', '2026-01-09T00:00'), ...buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD)];

      const editable = createGantt({ tasks });
      const moved = vi.fn();
      editable.on('task:moved', moved);
      editable.mount(container);
      await vi.waitFor(() => expect(container.querySelector('canvas')).not.toBeNull(), HEAVY_WAIT_FOR_TIMEOUT_MS);
      const handle = canvasHandleOf(editable);
      stubBoxes(handle);
      const rows = layoutRows(handle.getRenderState().input.tasks, 'default');
      const bar = layoutTaskBar(rows[0]!.task, handle.getTimeScale(), rows[0]!, 32);
      const left = handle.getLabelColumnWidth() + bar.x;
      const y = 32 + bar.y + bar.height / 2;
      expect(handle.hitTestBar(left + 40, y)).toEqual({ taskId: 'wide', zone: 'body' });

      const ptr = (type: string, x: number): PointerEvent =>
        new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', buttons: 1 });
      handle.canvas.dispatchEvent(ptr('pointerdown', left + 40));
      window.dispatchEvent(ptr('pointermove', left + 40 + 48));
      window.dispatchEvent(ptr('pointerup', left + 40 + 48));
      expect(moved).toHaveBeenCalledTimes(1);
      expect(String(editable.getTask(toTaskId('wide'))!.start)).toContain('2026-01-07');
      editable.destroy();
      expect(container.querySelector('.fg-timeline-canvas-overlay')).toBeNull();

      const readOnly = createGantt({ tasks, readOnly: true });
      const movedRo = vi.fn();
      readOnly.on('task:moved', movedRo);
      readOnly.mount(container);
      await vi.waitFor(() => expect(container.querySelector('canvas')).not.toBeNull(), HEAVY_WAIT_FOR_TIMEOUT_MS);
      const roHandle = canvasHandleOf(readOnly);
      stubBoxes(roHandle);
      expect(roHandle.hitTestBar(left + 40, y)).toBeUndefined(); // no drag attached
      roHandle.canvas.dispatchEvent(ptr('pointerdown', left + 40));
      window.dispatchEvent(ptr('pointermove', left + 40 + 48));
      window.dispatchEvent(ptr('pointerup', left + 40 + 48));
      expect(movedRo).not.toHaveBeenCalled();
      expect(container.querySelector('.fg-timeline-canvas-overlay')).toBeNull();
      readOnly.destroy();
    },
    HEAVY_TEST_TIMEOUT_MS * 3, // two real above-threshold mounts + a cascading commit
  );

  it(
    'readOnly: true in Canvas mode — no drag is attached; unmount()/destroy() do not throw and are idempotent',
    async () => {
      installMockCanvasContext();
      const gantt = createGantt({
        readOnly: true,
        tasks: buildManyTasks(CANVAS_AUTO_SWITCH_THRESHOLD + 1),
      });
      gantt.mount(container);
      await vi.waitFor(
        () => {
          expect(container.querySelector('canvas')).not.toBeNull();
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );

      expect(() => {
        gantt.unmount();
        gantt.unmount(); // idempotent — no-op second call
      }).not.toThrow();
      expect(container.querySelector('canvas')).toBeNull();

      gantt.mount(container);
      await vi.waitFor(
        () => {
          expect(container.querySelector('canvas')).not.toBeNull();
        },
        HEAVY_WAIT_FOR_TIMEOUT_MS,
      );
      expect(() => {
        gantt.destroy();
        gantt.destroy(); // idempotent — no-op second call
      }).not.toThrow();
      expect(container.querySelector('canvas')).toBeNull();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
