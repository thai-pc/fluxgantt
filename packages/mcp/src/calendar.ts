import { DEFAULT_CALENDAR, normalizeDate, type WorkingCalendar } from '@fluxgantt/core';
import { MAX_YEAR, MIN_WEEKLY_HOURS, MIN_YEAR } from './limits.js';
import { DATE_PATTERN, type CalendarInput } from './schemas.js';

const MIN_NS = BigInt(Date.UTC(MIN_YEAR, 0, 1)) * 1_000_000n;
const MAX_NS = BigInt(Date.UTC(MAX_YEAR + 1, 0, 1)) * 1_000_000n;

const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function weeklyHours(cal: WorkingCalendar): number {
  const perDay = cal.workingHours.reduce((sum, w) => sum + minutes(w.end) - minutes(w.start), 0);
  return (perDay / 60) * new Set(cal.workingDays).size;
}

/** Parses one date of the plan; returns epoch nanoseconds. Throws on format or out of window. */
export function instantOf(value: unknown, timezone: string, label: string): bigint {
  // The engine stores the dates it moved itself (auto scheduling) as ZonedDateTime objects.
  const stored = (value as { epochNanoseconds?: unknown } | null | undefined)?.epochNanoseconds;
  if (typeof stored !== 'bigint' && (typeof value !== 'string' || !DATE_PATTERN.test(value))) {
    throw new Error(`${label}: expected YYYY-MM-DD or YYYY-MM-DDTHH:MM[:SS][Z|+HH:MM]`);
  }
  let ns: bigint;
  try {
    ns = typeof stored === 'bigint' ? stored : normalizeDate(value as string, timezone).epochNanoseconds;
  } catch {
    throw new Error(`${label}: not a valid date: ${String(value).slice(0, 40)}`);
  }
  if (ns < MIN_NS || ns >= MAX_NS) {
    throw new Error(`${label}: date outside ${MIN_YEAR}..${MAX_YEAR}`);
  }
  return ns;
}

export function toCalendar(input: CalendarInput | undefined): WorkingCalendar {
  if (input === undefined) return DEFAULT_CALENDAR;
  try {
    normalizeDate('2000-01-01', input.timezone);
  } catch {
    throw new Error('calendar.timezone: unknown time zone');
  }
  let previousEnd = -1;
  for (const w of [...input.workingHours].sort((a, b) => minutes(a.start) - minutes(b.start))) {
    if (minutes(w.end) <= minutes(w.start) || minutes(w.start) < previousEnd) {
      throw new Error('calendar.workingHours: windows must have end > start and not overlap');
    }
    previousEnd = minutes(w.end);
  }
  for (const h of input.holidays) instantOf(h, input.timezone, 'calendar.holidays');
  const cal: WorkingCalendar = {
    timezone: input.timezone,
    workingDays: input.workingDays,
    workingHours: input.workingHours,
    holidays: input.holidays,
  };
  if (weeklyHours(cal) < MIN_WEEKLY_HOURS) {
    throw new Error(`calendar: needs at least ${MIN_WEEKLY_HOURS} working hours per week`);
  }
  return cal;
}
