import { describe, expect, it } from 'vitest';
import { computeCriticalPath } from '../../src/compute/critical-path.js';
import { computeCascade } from '../../src/compute/cascade.js';
import { toTaskId, toDependencyId } from '../../src/types.js';
import type { Dependency, Task, TaskConstraint, WorkingCalendar } from '../../src/types.js';

const calendar: WorkingCalendar = {
  timezone: 'America/New_York',
  workingDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
  workingHours: [{ start: '09:00', end: '17:00' }],
  holidays: [],
};

// Mon 2026-03-09 is the first working day after the US DST change.
const task = (id: string, constraint?: TaskConstraint): Task => ({
  id: toTaskId(id),
  name: id,
  start: '2026-03-04',
  end: '2026-03-05',
  duration: 8,
  progress: 0,
  type: 'task',
  ...(constraint ? { constraint } : {}),
  createdAt: new Date(0),
  updatedAt: new Date(0),
});
const link: Dependency = {
  id: toDependencyId('a-b'),
  from: toTaskId('a'),
  to: toTaskId('b'),
  type: 'FS',
};
const run = (constraint?: TaskConstraint) => {
  const s = computeCriticalPath([task('a'), task('b', constraint)], [link], calendar).schedule;
  const b = s.get(toTaskId('b'))!;
  return {
    es: b.earlyStart.toPlainDate().toString(),
    ef: b.earlyFinish.toPlainDate().toString(),
    slack: b.slackHours,
    a: s.get(toTaskId('a'))!.slackHours,
  };
};

describe('task.constraint in the critical path', () => {
  it('without one, b follows a', () => {
    expect(run()).toMatchObject({ es: '2026-03-04', slack: 0, a: 0 });
    expect(run({ kind: 'asap' })).toEqual(run());
    expect(run({ kind: 'alap' })).toEqual(run());
  });
  it('start-no-earlier-than delays across the DST weekend and frees the predecessor', () => {
    expect(run({ kind: 'start-no-earlier-than', date: '2026-03-09' })).toMatchObject({
      es: '2026-03-09',
      a: 16,
    });
  });
  it('finish-no-earlier-than delays the start by the duration', () => {
    expect(run({ kind: 'finish-no-earlier-than', date: '2026-03-10' }).es).toBe('2026-03-09');
  });
  it('must-start-on before the predecessor allows gives the predecessor negative slack', () => {
    expect(run({ kind: 'must-start-on', date: '2026-03-04' })).toMatchObject({
      es: '2026-03-04',
      a: -8,
    });
  });
  it('must-finish-on pins the finish', () => {
    expect(run({ kind: 'must-finish-on', date: '2026-03-11' })).toMatchObject({
      es: '2026-03-10',
      slack: 0,
    });
  });
  it.each(['start-no-later-than', 'finish-no-later-than'] as const)(
    'a missed %s is negative slack and moves nothing',
    (kind) => {
      const r = run({ kind, date: kind.startsWith('start') ? '2026-03-04' : '2026-03-05' });
      expect(r.es).toBe('2026-03-04');
      expect(r.slack).toBe(-8);
      expect(r.a).toBe(-8);
    },
  );
  it('a custom resolver replaces the built-in rules', () => {
    const b = computeCriticalPath(
      [task('a', { kind: 'must-start-on', date: '2026-03-12' })],
      [],
      calendar,
      { resolveConstraint: (_t, es) => es },
    ).schedule.get(toTaskId('a'))!;
    expect(b.earlyStart.toPlainDate().toString()).toBe('2026-03-04');
  });
});

describe('task.constraint in the cascade', () => {
  const moved = { ...task('a'), start: '2026-03-10', end: '2026-03-11' };
  const shifts = (constraint?: TaskConstraint) =>
    computeCascade([moved, task('b', constraint)], [link], calendar, [moved.id]).shifts.map((s) =>
      s.start.toPlainDate().toString(),
    );
  it('pushes an unconstrained successor, not a pinned one', () => {
    expect(shifts()).toEqual(['2026-03-11']);
    expect(shifts({ kind: 'must-start-on', date: '2026-03-04' })).toEqual([]);
  });
  it('applies a no-earlier-than floor to a pushed successor', () => {
    expect(shifts({ kind: 'start-no-earlier-than', date: '2026-03-13' })).toEqual(['2026-03-13']);
  });
});
