// Two calendar-arithmetic limits: a DST zone cannot make a far-off date freeze the page, and
// overlapping `workingHours` windows count once everywhere.
import { describe, it, expect, vi } from 'vitest';
import { createGantt } from '../helpers/create-gantt.js';
import {
  addWorkingHours,
  subtractWorkingHours,
  differenceInWorkingHours,
  differenceInWorkingHoursFast,
  workingHoursMeter,
  normalizeDate,
  DEFAULT_CALENDAR,
} from '../../src/compute/working-calendar.js';
import { computeCriticalPath } from '../../src/compute/critical-path.js';
import { hoursPerDay } from '../../src/grid/values.js';
import { withGrid } from '../../src/grid/mixin.js';
import { toTaskId, type Task, type WorkingCalendar } from '../../src/types.js';

const NY: WorkingCalendar = { ...DEFAULT_CALENDAR, timezone: 'America/New_York' };
const task = (end: string): Task => ({
  id: toTaskId('a'),
  name: 'a',
  start: '2026-03-02T09:00',
  end,
  progress: 0,
  type: 'task',
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

describe('a huge span in a DST zone fails fast', () => {
  it.each(['9999-01-01', '+100000-01-01'])('end %s', (end) => {
    const t0 = performance.now();
    expect(() => differenceInWorkingHours('2026-03-02', end, NY)).toThrow(/max iteration guard/);
    expect(() => differenceInWorkingHours(end, '2026-03-02', NY)).toThrow(/max iteration guard/);
    expect(() => computeCriticalPath([task(end)], [], NY)).toThrow(/max iteration guard/);
    expect(performance.now() - t0).toBeLessThan(2000);
  });

  it('still measures a 300-year DST span, and a far end in a zone without DST', () => {
    expect(differenceInWorkingHours('2026-03-02', '2326-03-02', NY)).toBeGreaterThan(600_000);
    expect(differenceInWorkingHours('2026-03-02', '9999-01-01', DEFAULT_CALENDAR)).toBeGreaterThan(16_000_000);
  });

  it('a stored task with such an end can still be repaired', () => {
    const gantt = createGantt({ calendar: NY, tasks: [task('9999-01-01')] });
    const resized = vi.fn();
    gantt.on('task:resized', resized);
    gantt.updateTask(toTaskId('a'), { end: '2026-03-03T17:00' });
    expect(resized).toHaveBeenCalledWith(expect.objectContaining({ end: '2026-03-03T17:00' }), Infinity);
    gantt.undo();
    gantt.redo();
    expect(gantt.computeCriticalPath().criticalTaskIds).toEqual(['a']);
  });
});

describe('overlapping workingHours windows count once', () => {
  const cal = (...w: Array<[string, string]>): WorkingCalendar => ({
    ...DEFAULT_CALENDAR,
    workingHours: w.map(([start, end]) => ({ start, end })),
  });
  const cases: Array<[string, WorkingCalendar]> = [
    ['partly', cal(['12:00', '17:00'], ['09:00', '13:00'])],
    ['nested', cal(['09:00', '17:00'], ['10:00', '11:00'])],
    ['repeated', cal(['09:00', '17:00'], ['09:00', '17:00'])],
  ];
  const plain = cal(['09:00', '17:00']);
  const lo = '2026-03-02T00:00:00Z';
  const hi = '2026-03-20T00:00:00Z';

  it.each(cases)('%s: same results as the one merged window', (_, c) => {
    const expected = differenceInWorkingHours(lo, hi, plain);
    expect(differenceInWorkingHours(lo, hi, c)).toBe(expected);
    expect(differenceInWorkingHoursFast(lo, hi, c)).toBe(expected);
    const [a, b] = [normalizeDate(lo, 'UTC'), normalizeDate(hi, 'UTC')];
    expect(workingHoursMeter(c, a, b)(a, b)).toBe(expected);
    for (const h of [3, 8, 20, 400]) {
      expect(addWorkingHours(lo, h, c).toString()).toBe(addWorkingHours(lo, h, plain).toString());
      expect(subtractWorkingHours(hi, h, c).toString()).toBe(subtractWorkingHours(hi, h, plain).toString());
    }
    expect(hoursPerDay(c)).toBe(8);
  });
});

it('composing the grid does not need Temporal (server rendering)', () => {
  vi.stubGlobal('Temporal', undefined);
  try {
    expect(() => withGrid(createGantt({ tasks: [] }))).not.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});
