import { describe, expect, it } from 'vitest';
import '../src/temporal.js';
import { MAX_TASKS } from '../src/limits.js';
import { PlanSession } from '../src/plan.js';
import * as s from '../src/schemas.js';
import { PLAN } from './fixtures.js';

const load = (session: PlanSession, data: string, extra: Record<string, unknown> = {}) =>
  session.load(s.loadSchema.parse({ format: 'json', data, ...extra }));
const loaded = (extra: Record<string, unknown> = {}) => {
  const session = new PlanSession();
  load(session, PLAN, extra);
  return session;
};
const page = s.pageSchema.parse({});
const add = (session: PlanSession, input: Record<string, unknown>) =>
  session.addTask(s.addTaskSchema.parse(input));
const update = (session: PlanSession, input: Record<string, unknown>) =>
  session.updateTask(s.updateTaskSchema.parse(input));
const plan = (tasks: object[], dependencies: object[] = []) =>
  JSON.stringify({ tasks, dependencies });
const task = (id: string, extra: object = {}) => ({
  id,
  name: id,
  start: '2026-01-05T09:00',
  end: '2026-01-05T17:00',
  progress: 0,
  type: 'task',
  ...extra,
});

describe('load and validate', () => {
  it('computes the critical path of a loaded plan', () => {
    const result = loaded().criticalPath(page);
    expect(result.criticalTaskIds).toEqual(['design', 'build']);
    expect(result.projectEnd).toBe('2026-01-09T17:00:00Z');
    expect(result.schedule.find((r) => r.taskId === 'docs')?.slackHours).toBe(16);
  });

  it('loads CSV', () => {
    const session = new PlanSession();
    const data = 'id,name,start,end,progress,type\na,A,2026-01-05,2026-01-06,0,task';
    expect(session.load(s.loadSchema.parse({ format: 'csv', data }))).toEqual({
      taskCount: 1,
      dependencyCount: 0,
    });
  });

  it('needs replace: true to discard a plan', () => {
    const session = loaded();
    expect(() => load(session, plan([]))).toThrow(/replace: true/);
    expect(load(session, plan([]), { replace: true }).taskCount).toBe(0);
  });

  it.each([
    [
      'dangling dependency',
      plan([task('a')], [{ from: 'a', to: 'zz', type: 'FS' }]),
      /does not exist/,
    ],
    [
      'cycle',
      plan(
        [task('a'), task('b')],
        [
          { from: 'a', to: 'b', type: 'FS' },
          { from: 'b', to: 'a', type: 'FS' },
        ],
      ),
      /cycle/,
    ],
    ['dangling parent', plan([task('a', { parent: 'zz' })]), /parent zz does not exist/],
    ['date out of window', plan([task('a', { end: '9999-01-01' })]), /outside/],
    [
      'zone annotation',
      plan([task('a', { end: '2026-01-05T17:00[Asia/Tokyo]' })]),
      /expected YYYY/,
    ],
    ['huge duration', plan([task('a', { duration: 20_000 })]), /working hours/],
    [
      'huge lag',
      plan([task('a'), task('b')], [{ from: 'a', to: 'b', type: 'FS', lag: 1e9 }]),
      /lag/,
    ],
    ['duplicate id', plan([task('a'), task('a')]), /duplicate/],
    ['not JSON', '{', /invalid JSON/],
    ['script color', plan([task('a', { color: 'url(javascript:alert(1))' })]), /color/],
    [
      'too many tasks',
      plan(Array.from({ length: MAX_TASKS + 1 }, (_, i) => task(`t${i}`))),
      /maxTaskCount/,
    ],
  ])('rejects %s and keeps the old plan', (_, data, message) => {
    const session = loaded();
    expect(() => load(session, data, { replace: true })).toThrow(message);
    expect(session.get(page).total).toBe(3);
    expect(session.validate(s.validateSchema.parse({ format: 'json', data }))).toMatchObject({
      valid: false,
    });
  });

  it('rejects a plan whose scheduling cost is too high', () => {
    const tasks = Array.from({ length: 400 }, (_, i) =>
      task(`t${i}`, { start: '1970-01-01', end: '2100-01-01' }),
    );
    expect(() => load(new PlanSession(), plan(tasks))).toThrow(/too expensive/);
  });

  it('rejects many links with far-apart dates (conflict measuring is costly)', () => {
    const tasks = [
      task('late', { start: '2090-01-01', end: '2090-01-02' }),
      ...Array.from({ length: 200 }, (_, i) => task(`t${i}`)),
    ];
    const links = Array.from({ length: 200 }, (_, i) => ({
      from: 'late',
      to: `t${i}`,
      type: 'FS',
    }));
    expect(() => load(new PlanSession(), plan(tasks, links))).toThrow(/too expensive/);
  });

  it('validate_plan reports counts without loading', () => {
    const session = new PlanSession();
    expect(session.validate(s.validateSchema.parse({ format: 'json', data: PLAN }))).toEqual({
      valid: true,
      taskCount: 3,
      dependencyCount: 2,
      conflictCount: 0,
    });
    expect(session.get(page).total).toBe(0);
  });

  it.each([
    [{ timezone: 'Mars/Base' }, /time zone/],
    [{ workingHours: [{ start: '12:00', end: '09:00' }] }, /end > start/],
    [{ workingDays: ['mon'], workingHours: [{ start: '09:00', end: '10:00' }] }, /hours per week/],
  ])('rejects calendar %j', (calendar, message) => {
    expect(() => load(new PlanSession(), PLAN, { calendar })).toThrow(message);
  });

  it('rejects meta keys that could pollute prototypes', () => {
    const data = `{"tasks":[{"id":"a","name":"a","start":"2026-01-05","end":"2026-01-06","progress":0,"type":"task","meta":{"__proto__":{"polluted":1}}}]}`;
    expect(() => load(new PlanSession(), data)).toThrow(/__proto__/);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('edits', () => {
  it('adds a task by duration and links it', () => {
    const session = loaded();
    const created = add(session, {
      id: 'ship',
      name: 'Ship',
      start: '2026-01-12T09:00',
      duration: 8,
    });
    expect(created).toMatchObject({ end: '2026-01-12T17:00:00Z', duration: 8 });
    session.link(s.linkSchema.parse({ from: 'build', to: 'ship' }));
    expect(session.criticalPath(page).criticalTaskIds).toContain('ship');
    session.unlink({ from: 'build', to: 'ship' });
    expect(session.get(page).dependencies).toHaveLength(2);
    expect(() => session.unlink({ from: 'build', to: 'ship' })).toThrow(/no dependency/);
  });

  it('rejects a duplicate id, a missing parent, no end, and a cycle', () => {
    const session = loaded();
    const start = '2026-01-12';
    expect(() => add(session, { id: 'design', name: 'x', start, duration: 1 })).toThrow(/exists/);
    expect(() => add(session, { name: 'x', start, duration: 1, parent: 'zz' })).toThrow(/parent/);
    expect(() => add(session, { name: 'x', start })).toThrow(/end or duration/);
    expect(() => session.link(s.linkSchema.parse({ from: 'build', to: 'design' }))).toThrow(
      /cycle/,
    );
    expect(() => update(session, { id: 'design', parent: 'design' })).toThrow(/cyclic/);
    expect(session.get(page).total).toBe(3);
  });

  it('rejects a computed end outside the date window, changing nothing', () => {
    const session = new PlanSession();
    load(session, plan([task('a', { start: '2100-12-20', end: '2100-12-21' })]));
    expect(() => add(session, { name: 'x', start: '2100-12-31', duration: 80 })).toThrow(/outside/);
    expect(() => update(session, { id: 'a', duration: 800 })).toThrow(/outside/);
    expect(session.get(page).total).toBe(1);
    expect(session.undo().undone).toBe(false);
  });

  it('start alone moves, end alone resizes, duration stays consistent', () => {
    const session = loaded();
    add(session, { id: 'x', name: 'x', start: '2026-01-05T09:00', duration: 16 });
    expect(update(session, { id: 'x', start: '2026-01-09T09:00' })).toMatchObject({
      end: '2026-01-12T17:00:00Z',
      duration: 16,
    });
    expect(update(session, { id: 'x', end: '2026-01-13T17:00' })).toMatchObject({ duration: 24 });
    expect(update(session, { id: 'x', duration: 8 })).toMatchObject({
      end: '2026-01-09T17:00:00Z',
    });
    expect(() => update(session, { id: 'x', end: '2026-01-01' })).toThrow(/before start/);
  });

  it('cascades successors in auto mode', () => {
    const session = loaded({ schedulingMode: 'auto' });
    update(session, { id: 'design', end: '2026-01-08T17:00' });
    expect(session.get(page).tasks.find((t) => t.id === 'build')?.start).toBe(
      '2026-01-08T17:00:00Z',
    );
    expect(session.conflicts(page).total).toBe(0);
  });

  it('reports conflicts in manual mode, and undo/redo reverts', () => {
    const session = loaded();
    update(session, { id: 'design', end: '2026-01-08T17:00' });
    expect(session.conflicts(page).conflicts[0]).toMatchObject({
      kind: 'dependency-violation',
      from: 'design',
    });
    expect(session.undo().undone).toBe(true);
    expect(session.conflicts(page).total).toBe(0);
    expect(session.redo().redone).toBe(true);
    expect(session.conflicts(page).total).toBeGreaterThan(0);
  });

  it('removes a task with its sub-tasks and dependencies', () => {
    const session = loaded();
    update(session, { id: 'docs', parent: 'design' });
    expect(session.removeTask('design')).toEqual({
      removedTasks: 2,
      taskCount: 1,
      dependencyCount: 0,
    });
  });
});

describe('export', () => {
  it('round-trips JSON', () => {
    const json = loaded().export('json');
    const session = new PlanSession();
    expect(load(session, json)).toEqual({ taskCount: 3, dependencyCount: 2 });
  });

  it('escapes CSV formulas', () => {
    expect(loaded().export('csv')).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('pages get_plan', () => {
    const result = loaded().get({ offset: 2, limit: 1 });
    expect(result).toMatchObject({ total: 3, offset: 2 });
    expect(result.tasks.map((t) => t.id)).toEqual(['docs']);
  });
});

describe('budget', () => {
  it('loads and schedules a long chain within the limits', () => {
    const session = new PlanSession();
    const tasks = Array.from({ length: 500 }, (_, i) => task(`t${i}`));
    const dependencies = tasks.slice(1).map((t, i) => ({ from: `t${i}`, to: t.id, type: 'FS' }));
    load(session, plan(tasks, dependencies));
    expect(session.criticalPath(page).total).toBe(500);
    expect(session.conflicts(page).total).toBe(499);
  }, 120_000);
});

describe('writes keep the plan loadable', () => {
  it('accepts further writes after an auto-mode cascade', () => {
    const session = loaded({ schedulingMode: 'auto' });
    update(session, { id: 'design', end: '2026-01-08T17:00' });
    expect(update(session, { id: 'design', progress: 0.5 })).toMatchObject({ progress: 0.5 });
  });

  it('reverts a write whose cascade leaves the date window, also on redo', () => {
    const session = new PlanSession();
    load(
      session,
      plan(
        [
          task('a', { start: '2100-12-01T09:00', end: '2100-12-01T17:00' }),
          task('b', { start: '2100-12-02T09:00', end: '2100-12-31T17:00' }),
        ],
        [{ from: 'a', to: 'b', type: 'FS' }],
      ),
      { schedulingMode: 'auto' },
    );
    const before = session.export('json');
    expect(() => update(session, { id: 'a', end: '2100-12-30T17:00' })).toThrow(/outside/);
    expect(JSON.parse(session.export('json')).tasks[1].end).toBe(JSON.parse(before).tasks[1].end);
    expect(() => session.redo()).toThrow(/outside/);
    expect(JSON.parse(session.export('json')).tasks[1].end).toBe(JSON.parse(before).tasks[1].end);
  });
});

describe('cost cap', () => {
  it('prices every working window of a day', () => {
    const tasks = Array.from({ length: 2000 }, (_, i) => task(`t${i}`, { duration: 8 }));
    const workingHours = Array.from({ length: 8 }, (_, i) => ({
      start: `${String(8 + i).padStart(2, '0')}:00`,
      end: `${String(8 + i).padStart(2, '0')}:30`,
    }));
    expect(() => load(new PlanSession(), plan(tasks), { calendar: { workingHours } })).toThrow(
      /too expensive/,
    );
  });
});

describe('hidden characters', () => {
  it.each([
    ['name', task('a', { name: 'x\u202Ey' })],
    ['notes', task('a', { notes: 'x\u{E0041}y' })],
    ['id', task('a\nb')],
    ['meta value', task('a', { meta: { k: 'x\u200By' } })],
    ['meta key', task('a', { meta: { 'k\u0000': 1 } })],
  ])('rejects them in a loaded %s', (_, bad) => {
    expect(() => load(new PlanSession(), plan([bad]))).toThrow(/invisible/);
  });

  it('keeps line breaks and joined emoji', () => {
    const session = new PlanSession();
    load(session, plan([task('a', { name: 'line\nbreak \u{1F469}\u200D\u{1F4BB}' })]));
    expect(session.get(page).total).toBe(1);
    expect(() => add(session, { name: 'x\u202E', start: '2026-01-12', duration: 1 })).toThrow(/invisible/);
  });
});

describe('CPU bound: non-working runs', () => {
  // `count` days off starting at 2026-01-06, a working day after every `off` of them.
  const holidays = (count: number, off = count) =>
    Array.from({ length: count }, (_, i) =>
      new Date(Date.UTC(2026, 0, 6 + i + Math.floor(i / off))).toISOString().slice(0, 10),
    );
  const everyDay = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const many = (n: number, duration: number) =>
    plan(Array.from({ length: n }, (_, i) => task(`t${i}`, { duration })));
  const offCalendar = (list: string[]) => ({ calendar: { workingDays: everyDay, holidays: list } });

  it.each([
    ['one long run', holidays(2_000), 8],
    ['repeated runs', holidays(2_000, 30), 80],
  ])('charges holidays to every walk: %s', (_, list, hours) => {
    expect(() => load(new PlanSession(), many(160, hours), offCalendar(list))).toThrow(
      /too expensive/,
    );
  });

  it('still accepts a small plan over a long run', () => {
    const session = new PlanSession();
    load(session, many(3, 8), offCalendar(holidays(2_000)));
    expect(session.criticalPath(page).criticalTaskIds).toHaveLength(3);
  });

  it('accepts a large plan with ordinary holidays', () => {
    const list = [2026, 2027].flatMap((y) =>
      ['01-01', '04-30', '05-01', '09-02', '12-25'].map((d) => `${y}-${d}`),
    );
    expect(
      load(new PlanSession(), many(2_000, 40), { calendar: { holidays: list } }).taskCount,
    ).toBe(2_000);
  });

  it('rejects an edit that would pass the bound, and changes nothing', () => {
    const session = new PlanSession();
    load(session, many(3, 0), offCalendar(holidays(2_000)));
    for (let i = 0; i < 20; i++) {
      try {
        add(session, { id: `n${i}`, name: 'n', start: '2026-01-05', duration: 1 });
      } catch (error) {
        expect((error as Error).message).toMatch(/too expensive/);
        expect(session.get(page).total).toBe(3 + i);
        return;
      }
    }
    throw new Error('no edit was rejected');
  });
});

describe('start, end and duration', () => {
  const base = { id: 'n', name: 'N', start: '2026-01-05T09:00' };

  it.each([
    ['end before start', { end: '2026-01-02T17:00' }, /end is before start/],
    ['end before start with duration', { end: '2026-01-02', duration: 8 }, /end is before start/],
    ['contradiction', { end: '2026-01-05T17:00', duration: 40 }, /contradicts/],
  ])('add_task and update_task reject %s', (_, fields, message) => {
    const session = loaded();
    expect(() => add(session, { ...base, ...fields })).toThrow(message);
    expect(() => update(session, { id: 'design', start: base.start, ...fields })).toThrow(message);
    expect(session.get(page).total).toBe(3);
    expect(session.undo().undone).toBe(false);
  });

  it('accepts end and duration that agree', () => {
    const session = loaded();
    const fields = { end: '2026-01-06T17:00', duration: 16 };
    expect(add(session, { ...base, ...fields }).duration).toBe(16);
    expect(update(session, { id: 'design', ...fields }).duration).toBe(16);
  });
});

describe('hidden characters', () => {
  it.each([0xad, 0x61c, 0x180e, 0x206a, 0xfff9, 0xfffb, 0xe0001, 0xe0100, 0xe01ef])(
    'rejects U+%s in a name and in loaded data',
    (code) => {
      const name = `a${String.fromCodePoint(code)}b`;
      expect(() => add(loaded(), { name, start: '2026-01-05', duration: 1 })).toThrow(/invisible/);
      expect(() => load(new PlanSession(), plan([task('a', { name })]))).toThrow(/invisible/);
    },
  );

  it('keeps the emoji presentation selector and joiner', () => {
    const name = '\u2764\ufe0f\u200d\u{1f525}';
    expect(add(loaded(), { name, start: '2026-01-05', duration: 1 }).name).toBe(name);
  });
});
