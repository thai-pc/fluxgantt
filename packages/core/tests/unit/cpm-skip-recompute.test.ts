// @vitest-environment jsdom
// spec-cpm-skip-recompute: the mounted chart recomputes the critical path only when a CPM input
// changed, and never paints a stale one. Plus `enableCriticalPath: false`.
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as criticalPath from '../../src/compute/critical-path.js';
import { getInternal } from '../../src/gantt-internal.js';
import { toTaskId, type Task, type WorkingCalendar } from '../../src/types.js';
import type { GanttConfig } from '../../src/gantt.js';
import type { TaskInput, TaskPatch } from '../../src/store/index.js';
import { CANVAS_AUTO_SWITCH_THRESHOLD } from '../../src/render/mixin.js';
import { createGantt } from '../helpers/create-gantt.js';

vi.mock('../../src/compute/critical-path.js', async (importOriginal) => {
  const actual = await importOriginal<typeof criticalPath>();
  return { ...actual, computeCriticalPath: vi.fn(actual.computeCriticalPath) };
});

const id = toTaskId;

function task(taskId: string, over: Partial<TaskInput> = {}): TaskInput {
  return {
    id: id(taskId),
    name: taskId,
    start: '2026-03-02T09:00',
    end: '2026-03-03T17:00',
    progress: 0,
    type: 'task',
    ...over,
  };
}

// a (2 days) -> c; b (1 day) has slack.
const base = (): GanttConfig => ({
  tasks: [
    task('a'),
    task('b', { end: '2026-03-02T17:00' }),
    task('c', { start: '2026-03-04T09:00', end: '2026-03-04T17:00' }),
  ],
  dependencies: [{ from: id('a'), to: id('c'), type: 'FS' }],
});

let container: HTMLElement;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  vi.mocked(criticalPath.computeCriticalPath).mockClear();
});
afterEach(() => {
  container.remove();
  vi.restoreAllMocks();
});

const calls = (): number => vi.mocked(criticalPath.computeCriticalPath).mock.calls.length;
const painted = (): string[] =>
  [...container.querySelectorAll('.fg-task--critical')]
    .map((el) => el.getAttribute('data-task-id')!)
    .sort();

function mounted(config: GanttConfig = base()) {
  const gantt = createGantt(config);
  gantt.mount(container);
  vi.mocked(criticalPath.computeCriticalPath).mockClear();
  return gantt;
}

/** The oracle: what a fresh CPM over the current data says. Does not go through the mock counter. */
function expected(gantt: ReturnType<typeof createGantt>): string[] {
  const n = calls();
  const { calendar } = getInternal(gantt);
  const ids = criticalPath.computeCriticalPath(
    gantt.getTasks(),
    gantt.getDependencies(),
    calendar,
  ).criticalTaskIds;
  // Undo the oracle's own call in the counter.
  vi.mocked(criticalPath.computeCriticalPath).mock.calls.splice(n);
  return [...ids].sort();
}

describe('edits CPM cannot see', () => {
  const patches: Array<[string, TaskPatch]> = [
    ['name', { name: 'renamed' }],
    ['progress', { progress: 0.5 }],
    ['color', { color: '#ff0000' }],
    ['notes', { notes: 'n' }],
    ['meta', { meta: { k: 1 } }],
    ['priority', { priority: 1 }],
    ['type', { type: 'milestone' }],
    ['parent', { parent: id('b') }],
    ['an identical start string', { start: '2026-03-02T09:00' }],
  ];
  it('a changed constraint recomputes (it moves the critical path)', () => {
    const gantt = mounted();
    gantt.updateTask(id('a'), { constraint: { kind: 'must-start-on', date: '2026-04-01' } });
    expect(calls()).toBe(1);
  });

  it.each(patches)('%s: repaints without recomputing', (_label, patch) => {
    const gantt = mounted();
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);
    gantt.updateTask(id('a'), patch);
    expect(calls()).toBe(0);
    expect(computed).not.toHaveBeenCalled();
    expect(painted()).toEqual(expected(gantt));
    expect(painted()).toContain('a');
  });

  it('a rename is painted', () => {
    const gantt = mounted();
    gantt.updateTask(id('a'), { name: 'renamed' });
    expect(container.textContent).toContain('renamed');
  });

  it('progress edits that stay below 100% do not recompute', () => {
    const gantt = mounted();
    gantt.setProgress(id('a'), 0.999);
    gantt.undo();
    gantt.redo();
    expect(calls()).toBe(0);
    expect(painted()).toEqual(expected(gantt));
  });
});

describe('progress crossing 100%', () => {
  it('unmarks and announces, and so do undo and redo', () => {
    const gantt = mounted();
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);

    gantt.setProgress(id('a'), 1);
    expect(calls()).toBe(1);
    expect(painted()).toEqual(['c']);
    expect(computed.mock.lastCall![0]).toEqual(['c']);

    gantt.undo();
    expect(painted()).toEqual(['a', 'c']);
    expect(computed.mock.lastCall![0]).toEqual(['a', 'c']);

    gantt.redo();
    expect(painted()).toEqual(['c']);
    expect(computed).toHaveBeenCalledTimes(3);
  });

  it('updateTask behaves like setProgress', () => {
    const gantt = mounted();
    gantt.updateTask(id('a'), { progress: 1 });
    expect(painted()).toEqual(['c']);
    gantt.updateTask(id('a'), { progress: 0.5 });
    expect(painted()).toEqual(['a', 'c']);
  });

  it('a task with slack that finishes changes nothing and announces nothing', () => {
    const gantt = mounted();
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);
    gantt.setProgress(id('b'), 1);
    expect(computed).not.toHaveBeenCalled();
    expect(painted()).toEqual(['a', 'c']);
  });

  it('announces an empty set when the last critical task finishes, and drops the label', () => {
    const gantt = mounted();
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);
    gantt.setProgress(id('a'), 1);
    gantt.setProgress(id('c'), 1);
    expect(computed.mock.lastCall![0]).toEqual([]);
    expect(painted()).toEqual([]);
    expect(container.innerHTML).not.toContain('critical path');
    expect(gantt.exportSvg()).not.toContain('fg-task--critical"');
  });
});

describe('edits CPM does see', () => {
  type Gantt = ReturnType<typeof createGantt>;
  const edits: Array<[string, (g: Gantt) => void]> = [
    ['duration', (g) => g.updateTask(id('b'), { duration: 80 })],
    ['end', (g) => g.updateTask(id('b'), { end: '2026-03-10T17:00' })],
    ['start', (g) => g.updateTask(id('b'), { start: '2026-03-09T09:00', end: '2026-03-09T17:00' })],
    ['moveTask', (g) => g.moveTask(id('b'), '2026-03-16T09:00')],
    ['resizeTask', (g) => g.resizeTask(id('b'), 80)],
    ['addTask', (g) => g.addTask(task('d', { end: '2026-03-20T17:00' }))],
    ['removeTask', (g) => g.removeTask(id('a'))],
    ['linkTasks', (g) => g.linkTasks(id('c'), id('b'), 'FS', 8)],
    ['unlinkTasks', (g) => g.unlinkTasks(id('a'), id('c'))],
  ];
  it.each(edits)('%s: recomputes, and so do undo and redo', (_label, edit) => {
    const gantt = mounted();
    edit(gantt);
    expect(calls()).toBe(1);
    expect(painted()).toEqual(expected(gantt));
    gantt.undo();
    expect(calls()).toBe(2);
    expect(painted()).toEqual(expected(gantt));
    gantt.redo();
    expect(calls()).toBe(3);
    expect(painted()).toEqual(expected(gantt));
  });

  it('emits the new set when it changes', () => {
    const gantt = mounted();
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);
    gantt.resizeTask(id('b'), 80);
    expect(computed).toHaveBeenCalledTimes(1);
    expect(computed.mock.calls[0]![0]).toEqual(['b']);
  });

  it('cascade (auto scheduling)', () => {
    const gantt = mounted({ ...base(), schedulingMode: 'auto' });
    gantt.resizeTask(id('a'), 80);
    expect(calls()).toBe(1);
    expect(painted()).toEqual(expected(gantt));
  });

  it('importJson', () => {
    const gantt = mounted();
    const other = createGantt({
      tasks: [task('x'), task('y', { end: '2026-03-20T17:00' })],
    }).exportJson();
    gantt.importJson(other);
    expect(calls()).toBe(1);
    expect(painted()).toEqual(['y']);
  });

  it('a Date mutated in place is picked up by the next write', () => {
    const end = new Date('2026-03-02T17:00Z');
    const gantt = mounted({ tasks: [task('a'), task('b', { end })] });
    end.setUTCDate(20);
    gantt.updateTask(id('a'), { name: 'x' });
    expect(calls()).toBe(1);
    expect(painted()).toEqual(['b']);
  });

  it('a host that reuses one mutable Date across writes is not left stale', () => {
    const end = new Date('2026-03-02T17:00Z');
    const gantt = mounted({ tasks: [task('a'), task('b', { end })] });
    expect(painted()).toEqual(['a']);
    end.setUTCDate(20);
    gantt.updateTask(id('b'), { end });
    expect(calls()).toBe(1);
    expect(painted()).toEqual(['b']);
  });

  it('refresh() recomputes', () => {
    const gantt = mounted();
    gantt.refresh();
    expect(calls()).toBe(1);
  });

  it('a remount recomputes', () => {
    const gantt = mounted();
    gantt.mount(container);
    expect(calls()).toBe(1);
  });
});

describe('Canvas renderer (above the auto-switch threshold)', () => {
  it('shares the rule: a rename skips the recompute, a duration edit does not', async () => {
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, prop) => {
        if (prop === 'measureText') return () => ({ width: 1 });
        return target[prop as string] ?? (() => {});
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ctx as unknown as CanvasRenderingContext2D,
    );
    const many = Array.from({ length: CANVAS_AUTO_SWITCH_THRESHOLD + 1 }, (_, i) => task(`t${i}`));
    const gantt = createGantt({ tasks: many });
    const selected = vi.fn();
    gantt.on('renderer:selected', selected);
    gantt.mount(container);
    await vi.waitFor(() => expect(selected).toHaveBeenCalledTimes(1), 30_000);
    expect(selected.mock.calls[0]![0]).toMatchObject({ renderer: 'canvas' });
    expect(calls()).toBe(1);
    gantt.updateTask(id('t0'), { name: 'renamed' });
    expect(calls()).toBe(1);
    gantt.updateTask(id('t0'), { duration: 80 });
    expect(calls()).toBe(2);
    gantt.destroy();
  }, 60_000);
});

describe('never stale (property)', () => {
  const calendar: WorkingCalendar = {
    workingDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    workingHours: [
      { start: '09:00', end: '12:00' },
      { start: '13:00', end: '17:00' },
    ],
    holidays: ['2026-03-09'],
    timezone: 'America/New_York', // DST starts 2026-03-08
  };
  const day = fc.integer({ min: 2, max: 27 }).map((d) => `2026-03-${String(d).padStart(2, '0')}`);
  const pick = fc.nat(7);
  const op = fc.oneof(
    fc.record({ k: fc.constant('rename' as const), a: pick }),
    fc.record({ k: fc.constant('move' as const), a: pick, day }),
    fc.record({ k: fc.constant('resize' as const), a: pick, hours: fc.nat(60) }),
    fc.record({ k: fc.constant('add' as const), a: pick, day }),
    fc.record({ k: fc.constant('remove' as const), a: pick }),
    fc.record({ k: fc.constant('progress' as const), a: pick, value: fc.constantFrom(0, 0.5, 1) }),
    fc.record({
      k: fc.constant('link' as const),
      a: pick,
      b: pick,
      type: fc.constantFrom('FS' as const, 'SS' as const, 'FF' as const, 'SF' as const),
      lag: fc.integer({ min: -16, max: 16 }),
    }),
    fc.record({ k: fc.constant('unlink' as const), a: pick, b: pick }),
    fc.record({ k: fc.constant('undo' as const) }),
    fc.record({ k: fc.constant('redo' as const) }),
  );

  it('after any sequence of writes the painted path equals a fresh computation', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fc.assert(
      fc.property(fc.array(op, { maxLength: 15 }), fc.boolean(), (ops, auto) => {
        const gantt = createGantt({
          ...base(),
          calendar,
          schedulingMode: auto ? 'auto' : 'manual',
        });
        gantt.mount(container);
        let added = 0;
        for (const o of ops) {
          const tasks: Task[] = gantt.getTasks();
          const at = (n: number) => tasks[n % tasks.length]?.id;
          try {
            if (o.k === 'undo') gantt.undo();
            else if (o.k === 'redo') gantt.redo();
            else if (o.k === 'add') {
              gantt.addTask(task(`n${added++}`, { start: `${o.day}T09:00`, end: `${o.day}T17:00` }));
            } else if (at(o.a) === undefined) continue;
            else if (o.k === 'rename') gantt.updateTask(at(o.a)!, { name: `r${added++}` });
            else if (o.k === 'move') gantt.moveTask(at(o.a)!, `${o.day}T09:00`);
            else if (o.k === 'resize') gantt.resizeTask(at(o.a)!, o.hours);
            else if (o.k === 'remove') gantt.removeTask(at(o.a)!);
            else if (o.k === 'progress') gantt.setProgress(at(o.a)!, o.value);
            else if (o.k === 'link') gantt.linkTasks(at(o.a)!, at(o.b)!, o.type, o.lag);
            else gantt.unlinkTasks(at(o.a)!, at(o.b)!);
          } catch (err) {
            if ((err as Error).name !== 'DependencyLinkError') throw err;
          }
          expect(painted()).toEqual(gantt.getTasks().length ? expected(gantt) : []);
        }
        gantt.destroy();
      }),
      { numRuns: 60 },
    );
  }, 60_000);
});

describe('enableCriticalPath: false', () => {
  it('never computes, marks or announces, through mount, edits, undo and refresh', () => {
    const gantt = createGantt({ ...base(), enableCriticalPath: false });
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);
    gantt.mount(container);
    gantt.resizeTask(id('b'), 80);
    gantt.undo();
    gantt.refresh();
    expect(calls()).toBe(0);
    expect(computed).not.toHaveBeenCalled();
    expect(painted()).toEqual([]);
    expect(container.querySelectorAll('.fg-task').length).toBe(3);
    expect(container.innerHTML).not.toContain('critical path');
    expect(gantt.exportSvg()).not.toContain('fg-task--critical"');
  });

  it('computeCriticalPath() still works and emits, without highlighting', () => {
    const gantt = mounted({ ...base(), enableCriticalPath: false });
    const computed = vi.fn();
    gantt.on('critical-path:computed', computed);
    expect(gantt.computeCriticalPath().criticalTaskIds).toEqual(['a', 'c']);
    expect(computed).toHaveBeenCalledTimes(1);
    gantt.updateTask(id('a'), { name: 'x' });
    expect(painted()).toEqual([]);
  });

  it('true behaves like the default', () => {
    mounted({ ...base(), enableCriticalPath: true });
    expect(painted()).toEqual(['a', 'c']);
  });
});
