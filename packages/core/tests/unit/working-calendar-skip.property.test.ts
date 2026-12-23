// Week skipping must not change a single result: compare with a plain window-by-window walk.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { Temporal } from '@js-temporal/polyfill';
import {
  addWorkingHours,
  subtractWorkingHours,
  differenceInWorkingHours,
  workingHoursMeter,
  normalizeDate,
} from '../../src/compute/working-calendar.js';
import type { WorkingCalendar } from '../../src/types.js';

const NS_PER_HOUR = 3_600_000_000_000n;
const CODES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** Reference: one day at a time, no shortcuts. */
function walk(start: Temporal.ZonedDateTime, hours: number, cal: WorkingCalendar, dir: 1 | -1): string {
  let cur = start;
  let left = BigInt(hours) * NS_PER_HOUR;
  const at = (d: Temporal.PlainDate, t: string) => d.toZonedDateTime({ timeZone: cal.timezone, plainTime: t });
  while (left > 0n) {
    const day = cur.toPlainDate();
    const open =
      cal.workingDays.includes(CODES[day.dayOfWeek % 7]!) && !cal.holidays.includes(day.toString());
    const windows = open ? cal.workingHours.map((w) => [at(day, w.start), at(day, w.end)] as const) : [];
    if (dir < 0) windows.reverse();
    const w = windows.find(([a, b]) => dir * Temporal.ZonedDateTime.compare(cur, dir > 0 ? b : a) < 0);
    if (!w) {
      cur = at(day.add({ days: dir }), dir > 0 ? '00:00' : '23:59:59.999999999');
      continue;
    }
    const [from, to] = dir > 0 ? [w[0], w[1]] : [w[1], w[0]];
    if (dir * Temporal.ZonedDateTime.compare(cur, from) < 0) cur = from;
    const avail = BigInt(dir) * (to.epochNanoseconds - cur.epochNanoseconds);
    const step = avail < left ? avail : left;
    cur = Temporal.Instant.fromEpochNanoseconds(cur.epochNanoseconds + BigInt(dir) * step).toZonedDateTimeISO(
      cal.timezone,
    );
    left -= step;
  }
  return cur.toString();
}

const calendars: fc.Arbitrary<WorkingCalendar> = fc.record({
  timezone: fc.constantFrom('UTC', 'America/New_York', 'Australia/Lord_Howe', 'Asia/Ho_Chi_Minh'),
  workingDays: fc.uniqueArray(fc.constantFrom(...CODES), { minLength: 1, maxLength: 7 }),
  workingHours: fc.constantFrom(
    [{ start: '09:00', end: '17:00' }] as WorkingCalendar['workingHours'],
    [{ start: '00:30', end: '03:30' }],
    [{ start: '08:00', end: '12:00' }, { start: '11:00', end: '15:00' }],
  ),
  holidays: fc.array(
    fc.integer({ min: -600, max: 600 }).map((n) => Temporal.PlainDate.from('2026-01-01').add({ days: n }).toString()),
    { maxLength: 12 },
  ),
});

describe('working-hour walks skip whole weeks without changing results', () => {
  it('add and subtract match a day-by-day walk', () => {
    fc.assert(
      fc.property(calendars, fc.integer({ min: 1, max: 800 }), fc.integer({ min: 0, max: 8760 }), (cal, hours, offset) => {
        const start = normalizeDate('2026-01-01T00:00', cal.timezone).add({ hours: offset });
        expect(addWorkingHours(start, hours, cal).toString()).toBe(walk(start, hours, cal, 1));
        expect(subtractWorkingHours(start, hours, cal).toString()).toBe(walk(start, hours, cal, -1));
      }),
      { numRuns: 25 },
    );
  }, 60_000);

  const cal: WorkingCalendar = {
    timezone: 'America/New_York',
    workingDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    workingHours: [{ start: '09:00', end: '17:00' }],
    holidays: ['2026-12-25'],
  };

  it('handles very large lags and far-apart dates quickly', () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) addWorkingHours('2026-01-05', 100_000, cal);
    const meter = workingHoursMeter(cal, normalizeDate('1926-01-04', cal.timezone), normalizeDate('2126-01-04', cal.timezone));
    meter(normalizeDate('1926-01-04', cal.timezone), normalizeDate('2126-01-04', cal.timezone));
    differenceInWorkingHours('1926-01-04', '2126-01-04', cal);
    expect(performance.now() - t0).toBeLessThan(30_000); // day by day this took minutes
  }, 60_000);

  it('rejects an absurd duration at once', () => {
    expect(() => addWorkingHours('2026-01-05', 1e12, cal)).toThrow(/max iteration guard/);
  });
});
