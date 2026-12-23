// Bad input is rejected BEFORE the first write: unparseable dates, out-of-range numbers, taken ids,
// parent cycles and bad dependencies, and a history entry whose dates stopped parsing.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createGantt } from '../helpers/create-gantt.js';
import type { GanttConfig } from '../../src/gantt.js';
import { getInternal } from '../../src/gantt-internal.js';
import type { TaskInput, TaskPatch } from '../../src/store/index.js';
import { toTaskId, type Task, type TaskConstraint, type WorkingCalendar } from '../../src/types.js';
import { TaskStore, DependencyStore } from '../../src/store/index.js';
import { importCsv, importJson, IoValidationError } from '../../src/io/index.js';
import { getTemporal } from '../../src/internal/temporal.js';
import {
  addWorkingHours,
  subtractWorkingHours,
  DEFAULT_CALENDAR,
} from '../../src/compute/working-calendar.js';
import { createRecorder } from '../helpers/event-log.js';

const id = toTaskId;
const task = (name: string, extra: Partial<TaskInput> = {}): TaskInput => ({
  id: id(name),
  name,
  start: '2026-03-02T09:00',
  end: '2026-03-03T17:00',
  progress: 0,
  type: 'task',
  ...extra,
});

const BAD_DATES: ReadonlyArray<[string, unknown]> = [
  ['a garbage string', 'garbage'],
  ['an empty string', ''],
  ['an impossible day', '2026-02-30'],
  ['an invalid Date', new Date(NaN)],
  ['a number', 1_767_600_000_000],
  ['undefined', undefined],
];

type G = ReturnType<typeof createGantt>;
function make(config: GanttConfig = { tasks: [task('a'), task('b')] }) {
  const rec = createRecorder();
  const g = createGantt({ ...config, onTaskChange: rec.onTaskChange });
  rec.attach(g);
  rec.clear();
  return { g, rec };
}

function expectUntouched({ g, rec }: { g: G; rec: ReturnType<typeof createRecorder> }, fn: () => unknown): void {
  const internal = getInternal(g);
  const tasks = g.getTasks();
  const rev = internal.tasks.revision.peek();
  const history = [g.canUndo(), g.canRedo()];
  rec.clear();
  expect(fn).toThrow();
  expect(g.getTasks().length).toBe(tasks.length);
  g.getTasks().forEach((t, i) => expect(t).toBe(tasks[i])); // identity: the store replaces on write
  expect(internal.tasks.revision.peek()).toBe(rev);
  expect([g.canUndo(), g.canRedo()]).toEqual(history);
  expect(rec.log).toEqual([]);
}

describe('unparseable dates are never stored', () => {
  for (const field of ['start', 'end'] as const) {
    it.each(BAD_DATES)(`addTask throws before the write on ${field}: %s`, (_n, value) => {
      const w = make();
      expectUntouched(w, () => w.g.addTask(task('x', { [field]: value as never })));
    });

    it.each(BAD_DATES)(`createGantt throws on ${field}: %s`, (_n, value) => {
      expect(() => createGantt({ tasks: [task('a'), task('x', { [field]: value as never })] })).toThrow();
    });
  }

  it('accepts date-only, offset, wall-clock, Date and Temporal inputs, DST gap included', () => {
    const g = createGantt({
      calendar: {
        workingDays: ['mon'],
        workingHours: [{ start: '09:00', end: '17:00' }],
        holidays: [],
        timezone: 'America/New_York',
      },
    });
    for (const start of [
      '2026-03-08',
      '2026-03-08T02:30', // skipped by the spring-forward
      '2026-11-01T01:30', // repeated by the fall-back
      '2026-03-08T07:00:00Z',
      new Date('2026-03-08T07:00:00Z'),
      getTemporal().PlainDate.from('2026-03-08'),
      getTemporal().ZonedDateTime.from('2026-03-08T12:00[UTC]'),
    ]) {
      expect(() => g.addTask({ name: 'n', progress: 0, type: 'task', start, end: start })).not.toThrow();
    }
  });
});

describe('updateTask validates progress and duration', () => {
  it.each([
    { progress: NaN },
    { progress: Infinity },
    { progress: -Infinity },
    { progress: -0.01 },
    { progress: 1.01 },
    { progress: '0.5' },
    { progress: null },
    { duration: NaN },
    { duration: Infinity },
    { duration: -Infinity },
    { duration: -1 },
    { duration: null },
  ])('rejects %o', (patch) => {
    const w = make();
    expectUntouched(w, () => w.g.updateTask(id('a'), { ...patch, name: 'renamed' } as unknown as TaskPatch));
  });

  it('accepts the bounds, and an explicit `undefined` duration clears it', () => {
    const { g } = make();
    for (const patch of [{ progress: 0 }, { progress: 1 }, { duration: 0 }, { duration: 8 }]) {
      expect(g.updateTask(id('a'), patch)).toMatchObject(patch);
    }
    expect(g.updateTask(id('a'), { duration: undefined } as unknown as TaskPatch).duration).toBeUndefined();
  });

  it('property: it either writes an in-range number or changes nothing', () => {
    fc.assert(
      fc.property(fc.constantFrom('progress' as const, 'duration' as const), fc.double(), (field, value) => {
        const w = make();
        const max = field === 'progress' ? 1 : 100_000;
        if (value >= 0 && value <= max) {
          expect(w.g.updateTask(id('a'), { [field]: value })[field]).toBe(value);
        } else {
          expectUntouched(w, () => w.g.updateTask(id('a'), { [field]: value }));
        }
      }),
    );
  });
});

describe('undo / redo with a date that stopped parsing', () => {
  /** One entry of two updates (auto cascade a -> b); `b` holds a host-owned `Date`. */
  function world() {
    const bStart = new Date('2026-03-04T09:00:00Z');
    const w = make({
      schedulingMode: 'auto',
      tasks: [task('a'), task('b', { start: bStart, end: '2026-03-05T17:00' })],
      dependencies: [{ from: id('a'), to: id('b'), type: 'FS' }],
    });
    w.g.moveTask(id('a'), '2026-03-09T09:00');
    return { ...w, bStart };
  }

  it('undo throws with nothing changed, and works once the date parses again', () => {
    const w = world();
    const good = w.bStart.getTime();
    w.bStart.setTime(NaN);
    expectUntouched(w, () => w.g.undo());
    expectUntouched(w, () => w.g.undo()); // the entry stayed on the stack
    w.bStart.setTime(good);
    expect(w.g.undo()).toBe(true);
    expect(w.g.getTask(id('a'))!.start).toBe('2026-03-02T09:00');
  });

  it('redo throws with nothing changed', () => {
    const w = world();
    w.g.undo();
    w.bStart.setTime(NaN);
    expectUntouched(w, () => w.g.redo());
    expect(w.g.canRedo()).toBe(true);
  });
});

describe('history grouping', () => {
  it('a grouped command nested in another joins its entry', () => {
    const { g } = make();
    getInternal(g).run(() => {
      g.select(id('a'));
      g.duplicateTask();
      g.setProgress(id('b'), 1);
    }, true);
    expect(g.undo()).toBe(true);
    expect(g.canUndo()).toBe(false);
    expect(g.getTasks()).toHaveLength(2);
  });

  it('duplicateTask with nothing selected records and emits nothing', () => {
    const { g, rec } = make();
    expect(g.duplicateTask()).toEqual([]);
    expect(g.canUndo()).toBe(false);
    expect(rec.log).toEqual([]);
  });
});

describe('values no schedule can hold are rejected on insert', () => {
  it.each([
    { progress: NaN },
    { progress: 7 },
    { progress: -1 },
    { duration: -1 },
    { duration: NaN },
    { duration: Infinity },
    { duration: 100_001 },
  ])('addTask, createGantt and the store reject %o', (extra) => {
    const w = make();
    expectUntouched(w, () => w.g.addTask(task('x', extra)));
    expect(() => createGantt({ tasks: [task('x', extra)] })).toThrow();
    expect(() => new TaskStore().add(task('x', extra))).toThrow();
    expect(() => new TaskStore([{ ...task('x', extra), createdAt: new Date(), updatedAt: new Date() } as Task])).toThrow();
  });

  it('a taken id is rejected, so the existing task survives', () => {
    const w = make();
    expectUntouched(w, () => w.g.addTask(task('a', { name: 'overwrite' })));
    expect(() => createGantt({ tasks: [task('a'), task('a')] })).toThrow(/duplicate task id/);
  });

  it('an empty id is rejected', () => {
    const w = make();
    expectUntouched(w, () => w.g.addTask(task('x', { id: id('') })));
    expect(() => createGantt({ tasks: [task('x', { id: id('') })] })).toThrow(/empty or duplicate task id/);
    expect(() => new TaskStore().add(task('x', { id: id('') }))).toThrow(/empty or duplicate task id/);
  });

  it('end before start, a missing parent and a missing duration stay accepted', () => {
    const { g } = make();
    expect(() => g.addTask(task('x', { end: '2026-01-01', parent: id('nope') }))).not.toThrow();
  });

  it('a duration that would walk the calendar for minutes is refused before the walk', () => {
    const w = make();
    expectUntouched(w, () => w.g.resizeTask(id('a'), 1e12));
    expectUntouched(w, () => w.g.updateTask(id('a'), { duration: 1e12 }));
  });
});

describe('parent cycles', () => {
  const chain = () => make({ tasks: [task('a'), task('b', { parent: id('a') }), task('c', { parent: id('b') })] });

  it('rejects self-parenting and a loop through descendants', () => {
    const w = chain();
    expectUntouched(w, () => w.g.updateTask(id('a'), { parent: id('a') }));
    expectUntouched(w, () => w.g.updateTask(id('a'), { parent: id('c') }));
    expectUntouched(w, () => w.g.addTask(task('s', { parent: id('s') })));
  });

  it('rejects a loop closed by the last task of a child-first load', () => {
    expect(() =>
      createGantt({ tasks: [task('a', { parent: id('b') }), task('b', { parent: id('a') })] }),
    ).toThrow(/cyclic parent/);
  });
});

describe('dependencies', () => {
  it.each([NaN, Infinity, -Infinity, 100_001, -100_001])('rejects lag %s', (lag) => {
    const w = make();
    expectUntouched(w, () => w.g.linkTasks(id('a'), id('b'), 'FS', lag));
    const dependencies = [{ from: id('a'), to: id('b'), type: 'FS' as const, lag }];
    expect(() => createGantt({ tasks: [task('a'), task('b')], dependencies })).toThrow(/lag/);
    expect(() => new DependencyStore().link(id('a'), id('b'), 'FS', { lag })).toThrow(/lag/);
  });

  // A missing `type` is not in the list: it defaults to 'FS'.
  it.each(['', 'fs', 'XX', 'FSS'])('rejects dependency type "%s"', (bad) => {
    const type = bad as 'FS';
    const w = make();
    const dependencies = [{ from: id('a'), to: id('b'), type }];
    expectUntouched(w, () => w.g.linkTasks(id('a'), id('b'), type));
    expect(() => createGantt({ tasks: [task('a'), task('b')], dependencies })).toThrow(/unknown dependency type/);
    expect(() => new DependencyStore().link(id('a'), id('b'), type)).toThrow(/unknown dependency type/);
    expect(() => new DependencyStore().linkAll(dependencies)).toThrow(/unknown dependency type/);
  });

  it.each(['FS', 'SS', 'FF', 'SF'] as const)('accepts dependency type %s', (type) => {
    expect(() => make().g.linkTasks(id('a'), id('b'), type)).not.toThrow();
  });

  it('rejects an endpoint that does not exist', () => {
    const w = make();
    expectUntouched(w, () => w.g.linkTasks(id('a'), id('zz')));
    expectUntouched(w, () => w.g.linkTasks(id('zz'), id('a')));
    for (const [from, to] of [['a', 'zz'], ['zz', 'a']] as const) {
      expect(() =>
        createGantt({ tasks: [task('a')], dependencies: [{ from: id(from), to: id(to), type: 'FS' }] }),
      ).toThrow(/task not found/);
    }
  });
});

describe('import bounds', () => {
  const tasks = [task('a'), task('b')];
  it.each([
    { tasks: [task('a', { duration: 100_001 })] },
    { tasks, dependencies: [{ from: 'a', to: 'b', type: 'FS', lag: 100_001 }] },
    { tasks, dependencies: [{ from: 'a', to: 'b', type: 'FS', lag: -100_001 }] },
  ])('importJson rejects %#', (bundle) => {
    expect(() => importJson(bundle)).toThrow(IoValidationError);
  });

  it('importCsv rejects an over-long duration', () => {
    const csv = 'id,name,start,end,progress,type,duration\na,a,2026-01-05,2026-01-06,0,task,100001';
    expect(() => importCsv(csv)).toThrow(IoValidationError);
  });
});

describe('constraint dates', () => {
  const DATED = [
    'must-start-on',
    'must-finish-on',
    'start-no-earlier-than',
    'start-no-later-than',
    'finish-no-earlier-than',
    'finish-no-later-than',
  ] as const;

  it.each(DATED)('%s rejects a date that does not parse, or is missing', (kind) => {
    for (const date of ['garbage', '2026-02-30', new Date(NaN), undefined]) {
      const constraint = { kind, date } as TaskConstraint;
      const w = make();
      expectUntouched(w, () => w.g.addTask(task('x', { constraint })));
      expectUntouched(w, () => w.g.updateTask(id('a'), { constraint }));
      expect(() => createGantt({ tasks: [task('x', { constraint })] })).toThrow();
      expect(() => new TaskStore().add(task('x', { constraint }))).toThrow();
    }
  });

  it.each([
    { kind: 'asap' },
    { kind: 'alap' },
    ...DATED.map((kind) => ({ kind, date: '2026-03-04' })),
  ] as TaskConstraint[])('accepts %o', (constraint) => {
    expect(() => make().g.addTask(task('x', { constraint }))).not.toThrow();
  });
});

describe('calendars', () => {
  const calendar = (extra: Partial<WorkingCalendar>): WorkingCalendar => ({ ...DEFAULT_CALENDAR, ...extra });

  it.each<[string, Partial<WorkingCalendar>]>([
    ['time zone', { timezone: 'Mars/Olympus' }],
    ['start time', { workingHours: [{ start: '9:00', end: '17:00' }] }],
    ['end time', { workingHours: [{ start: '09:00', end: '25:00' }] }],
    ['end of day written as 24:00', { workingHours: [{ start: '09:00', end: '24:00' }] }],
    ['minute', { workingHours: [{ start: '09:60', end: '17:00' }] }],
    ['holiday', { holidays: ['not-a-day'] }],
    ['holiday Date', { holidays: [new Date(NaN)] }],
  ])('createGantt rejects a bad %s', (_, extra) => {
    expect(() => createGantt({ calendar: calendar(extra) })).toThrow();
  });

  it.each<[string, Partial<WorkingCalendar>]>([
    ['no working day', { workingDays: [] }],
    ['unknown day names', { workingDays: ['MON'] as unknown as WorkingCalendar['workingDays'] }],
    ['no window', { workingHours: [] }],
    ['an empty window', { workingHours: [{ start: '09:00', end: '09:00' }] }],
  ])('%s: the chart is created, scheduling fails at once', (_, extra) => {
    const cal = calendar(extra);
    const w = make({ calendar: cal, tasks: [task('a')] });
    const from = '2026-03-02T09:00';
    expect(() => addWorkingHours(from, 1, cal)).toThrow(/empty workingDays/);
    expect(() => subtractWorkingHours(from, 1, cal)).toThrow(/empty workingDays/);
    expect(() => addWorkingHours(from, -1, cal)).toThrow(/empty workingDays/);
    expect(() => addWorkingHours(from, 0, cal)).not.toThrow();
    expectUntouched(w, () => w.g.resizeTask(id('a'), 8));
  }, 2000);
});
