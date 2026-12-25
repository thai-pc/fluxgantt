// Working calendar — date/time arithmetic over a working schedule (spec §5.1 Compute Layer).
// Uses Temporal to handle timezone/DST correctly (spec §4.1). Every computation is done in
// ZonedDateTime within the calendar's timezone; intervals are measured in epoch nanoseconds
// (exact, no DST drift).
import type { Temporal } from '@js-temporal/polyfill';
import { getTemporal, type TemporalApi } from '../internal/temporal.js';
import type { DateInput, WeekdayCode, WorkingCalendar } from '../types.js';

/** The calendar used when none is configured: Monday to Friday, 09:00 to 17:00, UTC. Treat it as read-only; pass your own calendar instead of mutating it. */
export const DEFAULT_CALENDAR: WorkingCalendar = {
  workingDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
  workingHours: [{ start: '09:00', end: '17:00' }],
  holidays: [],
  timezone: 'UTC',
};

type T = TemporalApi;
type ZDT = Temporal.ZonedDateTime;
type PlainDate = Temporal.PlainDate;

export const NS_PER_HOUR = 3_600_000_000_000n;

// --- Public API ------------------------------------------------------------

/**
 * Public wrapper around the internal `normalize()` — resolves `TemporalApi` via
 * `getTemporal()` itself so callers outside this file (render/interaction layer) never
 * need to touch `getTemporal()`/`TemporalApi` directly. Does not change `normalize`'s
 * behaviour or signature — additive export only (spec-svg-renderer.md §3.1).
 *
 * @beta
 */
export function normalizeDate(input: DateInput, timezone: string): Temporal.ZonedDateTime {
  return normalize(input, timezone, getTemporal());
}

/** Whether `date` falls on a working weekday that is not a holiday. */
export function isWorkingDay(date: DateInput, cal: WorkingCalendar): boolean {
  const api = getTemporal();
  const zdt = normalize(date, cal.timezone, api);
  return isWorkingPlainDate(zdt.toPlainDate(), cal, holidaySet(cal, api));
}

/** Whether the calendar lists `date` as a holiday. */
export function isHoliday(date: DateInput, cal: WorkingCalendar): boolean {
  const api = getTemporal();
  const zdt = normalize(date, cal.timezone, api);
  return holidaySet(cal, api).has(zdt.toPlainDate().toString());
}

/** Add `hours` working hours from `start`, skipping off-hours/weekends/holidays. */
export function addWorkingHours(start: DateInput, hours: number, cal: WorkingCalendar): ZDT {
  return walk(start, hours, cal, 1);
}

/** Subtract `hours` working hours from `start` (going backwards). */
export function subtractWorkingHours(start: DateInput, hours: number, cal: WorkingCalendar): ZDT {
  return walk(start, -hours, cal, -1);
}

/** Moves `signed` working hours from `start`; `zeroDir` only matters for the public name called. */
function walk(start: DateInput, signed: number, cal: WorkingCalendar, zeroDir: 1 | -1): ZDT {
  const api = getTemporal();
  const dir = signed < 0 ? -1 : signed > 0 ? 1 : zeroDir;
  let cur = normalize(start, cal.timezone, api);
  let remaining = hoursToNs(Math.abs(signed));
  if (remaining === 0n) return cur;
  assertCanWork(cal, api);

  const holidays = holidaySet(cal, api);
  const weekNs = nominalDayNs(cal, api) * BigInt(new Set(cal.workingDays.filter((d) => WEEKDAYS.includes(d))).size);
  const edge = dir > 0 ? '00:00' : '23:59:59.999999999';
  const dayFrom = (day: PlainDate, n: number): ZDT => dayAt(day.add({ days: dir * n }), cal.timezone, edge, api);
  let guard = 0;
  let atEdge = false; // `cur` is where the walk enters a day, so whole weeks can be skipped from here
  while (remaining > 0n) {
    assertProgress(++guard);
    const day = cur.toPlainDate();
    // Day by day, a few huge lags or far-apart dates froze the page. Leaves at least a week to walk.
    if (atEdge && remaining > 2n * weekNs) {
      const weeks = Number(remaining / weekNs) - 1;
      if (weeks > MAX_SKIP_WEEKS) assertProgress(Infinity);
      const first = dir > 0 ? day : day.subtract({ days: weeks * 7 - 1 });
      remaining -= wholeWeeksNs(first, weeks, cal, holidays, api);
      cur = dayFrom(day, weeks * 7);
      continue;
    }
    const windows = isWorkingPlainDate(day, cal, holidays) ? windowsFor(day, cal, api) : [];
    // Backwards, latest END first: by start, a window nested in another would hide the outer one's tail.
    if (dir < 0) windows.sort((a, b) => api.ZonedDateTime.compare(b.end, a.end));
    const w = windows.find(
      (win) => dir * api.ZonedDateTime.compare(cur, dir > 0 ? win.end : win.start) < 0,
    );
    atEdge = !w;
    if (!w) {
      cur = dayFrom(day, 1);
      continue;
    }
    const from = dir > 0 ? w.start : w.end;
    if (dir * api.ZonedDateTime.compare(cur, from) < 0) cur = from;
    const to = dir > 0 ? w.end : w.start;
    const avail = BigInt(dir) * (to.epochNanoseconds - cur.epochNanoseconds);
    const step = avail < remaining ? avail : remaining;
    cur = api.Instant.fromEpochNanoseconds(
      cur.epochNanoseconds + BigInt(dir) * step,
    ).toZonedDateTimeISO(cal.timezone);
    remaining -= step;
  }
  return cur;
}

/** Working hours from `from` to `to` (positive if `to` is after `from`, negative otherwise). */
export function differenceInWorkingHours(
  from: DateInput,
  to: DateInput,
  cal: WorkingCalendar,
): number {
  const api = getTemporal();
  const a = normalize(from, cal.timezone, api);
  const b = normalize(to, cal.timezone, api);
  const asc = api.ZonedDateTime.compare(a, b) <= 0;
  const [lo, hi] = asc ? [a, b] : [b, a];
  const hours = workingHoursMeter(cal, lo!, hi!)(lo!, hi!);
  return asc ? hours : -hours; // keeps `-0` for a backward span with no working time
}

/**
 * A `(from, to) => hours` meter. One pass over the calendar days of `lo..hi` (taken in
 * `cal.timezone`, ISO calendar) builds the cumulative working time at each day start, so every later
 * reading costs two day lookups instead of a walk over the gap (CPM reads ~N slacks over one shared
 * span). Contract: a reading's instants may be in any zone or calendar, but each must fall on a day
 * of `lo..hi` in `cal.timezone`, otherwise it throws a `RangeError`. Equal to a day walk, with one
 * known divergence: on a day a zone skipped entirely (Pacific/Apia, 2011-12-30) the phantom day's
 * windows resolve onto the next day and the table counts them there too, so a reading spanning it
 * can differ from the one-shot `differenceInWorkingHours` (which clips at the reading, not at `hi`).
 */
export function workingHoursMeter(
  cal: WorkingCalendar,
  lo: ZDT,
  hi: ZDT,
): (from: ZDT, to: ZDT) => number {
  const api = getTemporal();
  const holidays = holidaySet(cal, api);
  const dayOf = (t: ZDT): PlainDate =>
    t.withTimeZone(cal.timezone).toPlainDate().withCalendar('iso8601');
  const last = dayOf(hi);
  // A per-day table over centuries takes seconds to build: measure each reading directly instead.
  if (dayOf(lo).until(last, { largestUnit: 'days' }).days > MAX_METER_DAYS) {
    return (from, to) => differenceInWorkingHoursFast(from, to, cal);
  }
  const before = new Map<string, bigint>();
  let total = 0n;
  let guard = 0;
  for (let day = dayOf(lo); api.PlainDate.compare(day, last) <= 0; day = day.add({ days: 1 })) {
    assertProgress(++guard);
    before.set(day.toString(), total);
    total += workingNsUpTo(day, hi.epochNanoseconds, cal, holidays, api); // the last day's total is never read
  }
  const at = (t: ZDT): bigint => {
    const day = dayOf(t);
    const base = before.get(day.toString());
    if (base === undefined)
      throw new RangeError(`${day} is outside the meter`);
    return base + workingNsUpTo(day, t.epochNanoseconds, cal, holidays, api);
  };
  return (from, to) => Number(at(to) - at(from)) / Number(NS_PER_HOUR);
}

// --- Internal (exported for sibling compute modules only; NOT re-exported by the barrel) ----

const MAX_METER_DAYS = 20_000; // ~55 years
const MAX_SKIP_WEEKS = 100_000; // ~1900 years: past this the input is broken, not a plan
// ~380 years. Only for zones whose offset changes inside the block: each change is a separate lookup.
const MAX_DST_WEEKS = 20_000;

const WEEKDAYS: readonly WeekdayCode[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** ISO day of week (1 = Monday .. 7 = Sunday) to its code. */
export function weekdayCode(dayOfWeek: number): WeekdayCode {
  return WEEKDAYS[dayOfWeek % 7]!;
}

export function isWorkingPlainDate(
  day: PlainDate,
  cal: WorkingCalendar,
  holidays: Set<string>,
): boolean {
  return cal.workingDays.includes(weekdayCode(day.dayOfWeek)) && !holidays.has(day.toString());
}

// Parsed holiday sets, keyed by the `holidays` array and revalidated by timezone + length, so
// replacing or growing it (or retargeting the zone) re-parses. Callers only ever read the set.
// Editing an entry IN PLACE is not detected (calendars are immutable for an instance's life).
const holidayCache = new WeakMap<DateInput[], [string, Set<string>]>();

export function holidaySet(cal: WorkingCalendar, api: T): Set<string> {
  const key = `${cal.timezone}|${cal.holidays.length}`;
  const hit = holidayCache.get(cal.holidays);
  if (hit?.[0] === key) return hit[1];
  const set = new Set<string>();
  for (const h of cal.holidays) set.add(normalize(h, cal.timezone, api).toPlainDate().toString());
  holidayCache.set(cal.holidays, [key, set]);
  return set;
}

export function windowsFor(
  day: PlainDate,
  cal: WorkingCalendar,
  api: T,
): Array<{ start: ZDT; end: ZDT }> {
  return cal.workingHours
    .map((w) => ({
      start: day.toZonedDateTime({ timeZone: cal.timezone, plainTime: parseTime(w.start, api) }),
      end: day.toZonedDateTime({ timeZone: cal.timezone, plainTime: parseTime(w.end, api) }),
    }))
    .filter((w) => api.ZonedDateTime.compare(w.end, w.start) > 0)
    .sort((a, b) => api.ZonedDateTime.compare(a.start, b.start));
}

/** Throws on a time zone, "HH:MM" or holiday that does not parse. A calendar with no working time
 *  passes: a chart still renders with one. */
export function checkCalendar(cal: WorkingCalendar): void {
  const api = getTemporal();
  holidaySet(cal, api);
  windowsFor(normalize('2000-01-03', cal.timezone, api).toPlainDate(), cal, api);
}

/** Without a working day and a window, the walk would take a million days to give up. */
function assertCanWork(cal: WorkingCalendar, api: T): void {
  if (
    !cal.workingDays.some((day) => WEEKDAYS.includes(day)) ||
    !windowsFor(api.PlainDate.from('2000-01-03'), cal, api).length
  ) {
    assertProgress(Infinity);
  }
}

export function parseTime(hhmm: string, api: T): Temporal.PlainTime {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m || m[1] === undefined || m[2] === undefined) {
    throw new Error(`invalid workingHours (expected "HH:MM"): ${hhmm}`);
  }
  // The default overflow clamps: "24:00" would read as 23:00.
  return api.PlainTime.from({ hour: Number(m[1]), minute: Number(m[2]) }, { overflow: 'reject' });
}

/** `day` at wall-clock `time` ("00:00" = start of day, "23:59:59.999999999" = end) in `tz`. */
export function dayAt(day: PlainDate, tz: string, time: string, api: T): ZDT {
  return day.toZonedDateTime({ timeZone: tz, plainTime: api.PlainTime.from(time) });
}

/** Working ns on `day` up to instant `now` (epoch ns); 0 on a non-working day. */
export function workingNsUpTo(
  day: PlainDate,
  now: bigint,
  cal: WorkingCalendar,
  holidays: Set<string>,
  api: T,
): bigint {
  return isWorkingPlainDate(day, cal, holidays) ? unionNs(day, cal, api, now) : 0n;
}

/** Real ns covered by `day`'s windows (clipped at `now`), overlaps counted once. */
function unionNs(day: PlainDate, cal: WorkingCalendar, api: T, now?: bigint): bigint {
  let ns = 0n;
  let done: bigint | undefined;
  for (const w of windowsFor(day, cal, api)) {
    let end = w.end.epochNanoseconds;
    if (now !== undefined && now < end) end = now;
    let from = w.start.epochNanoseconds;
    if (done !== undefined && done > from) from = done;
    if (end > from) {
      ns += end - from;
      done = end;
    }
  }
  return ns;
}

function hoursToNs(hours: number): bigint {
  return BigInt(Math.round(hours * Number(NS_PER_HOUR)));
}

function assertProgress(guard: number): void {
  if (guard > 1_000_000) {
    throw new Error(
      'exceeded max iteration guard — empty workingDays/Hours, or huge duration/lag?',
    );
  }
}

export function normalize(input: DateInput, tz: string, api: T): ZDT {
  if (typeof input === 'string') return parseString(input, tz, api);
  if (input instanceof Date) {
    return api.Instant.fromEpochMilliseconds(input.getTime()).toZonedDateTimeISO(tz);
  }
  if (input instanceof api.ZonedDateTime) return input.withTimeZone(tz);
  if (input instanceof api.PlainDate) return input.toZonedDateTime({ timeZone: tz });
  throw new Error('unsupported DateInput');
}

function parseString(s: string, tz: string, api: T): ZDT {
  // A date-only string can never be an absolute instant, and `Instant.from` THROWS on it: with
  // 2000 date-only tasks that is thousands of exceptions per paint.
  if (s.length <= 10) return api.PlainDate.from(s).toZonedDateTime({ timeZone: tz });
  try {
    return api.Instant.from(s).toZonedDateTimeISO(tz);
  } catch {
    /* not an absolute instant (missing offset/Z) → try wall-clock */
  }
  return api.PlainDateTime.from(s).toZonedDateTime(tz);
}

/**
 * Working hours from `from` to `to` (positive if `to` is after `from`, negative otherwise).
 *
 * Cost is independent of the gap length for zones without DST and O(DST transitions in range)
 * otherwise: the two edge days and the leftover days are walked one by one, and the whole weeks
 * in between are computed in closed form (weekly working hours, minus the working hours of the
 * holidays inside the block, plus the real-vs-nominal window length on days that contain a
 * UTC-offset transition). The result is identical to a day-by-day walk.
 */
export function differenceInWorkingHoursFast(
  from: DateInput,
  to: DateInput,
  cal: WorkingCalendar,
): number {
  const api = getTemporal();
  const a = normalize(from, cal.timezone, api);
  const b = normalize(to, cal.timezone, api);
  const cmp = api.ZonedDateTime.compare(a, b);
  if (cmp === 0) return 0;
  const lo = cmp < 0 ? a : b;
  const hi = cmp < 0 ? b : a;

  const holidays = holidaySet(cal, api);
  let totalNs = 0n;
  // A window clipped to [lo, hi] is its clip at `hi` minus its clip at `lo`.
  const walk = (day: PlainDate): void => {
    totalNs +=
      workingNsUpTo(day, hi.epochNanoseconds, cal, holidays, api) -
      workingNsUpTo(day, lo.epochNanoseconds, cal, holidays, api);
  };

  const loDay = lo.toPlainDate();
  const hiDay = hi.toPlainDate();
  walk(loDay);
  if (api.PlainDate.compare(loDay, hiDay) < 0) {
    walk(hiDay);
    const interior = loDay.until(hiDay, { largestUnit: 'days' }).days - 1;
    const first = loDay.add({ days: 1 });
    const rem = interior % 7;
    for (let i = 0; i < rem; i++) walk(first.add({ days: i }));
    const weeks = (interior - rem) / 7;
    if (weeks > 0) {
      totalNs += wholeWeeksNs(first.add({ days: rem }), weeks, cal, holidays, api);
    }
  }
  const hours = Number(totalNs) / Number(NS_PER_HOUR);
  return cmp < 0 ? hours : -hours;
}

/** Nominal (wall-clock) working nanoseconds of one working day, ignoring any offset change. */
export function nominalDayNs(cal: WorkingCalendar, api: T): bigint {
  return unionNs(api.PlainDate.from('2000-01-03'), { ...cal, timezone: 'UTC' }, api);
}

/**
 * Working nanoseconds of `weeks` whole 7-day blocks starting at `start` (every day fully inside
 * the measured interval). Exact: see `differenceInWorkingHours`.
 */
function wholeWeeksNs(
  start: PlainDate,
  weeks: number,
  cal: WorkingCalendar,
  holidays: Set<string>,
  api: T,
): bigint {
  const dayNs = nominalDayNs(cal, api);
  const workingWeekdays = new Set<number>();
  for (let d = 1; d <= 7; d++) {
    if (cal.workingDays.includes(weekdayCode(d))) workingWeekdays.add(d);
  }
  const days = weeks * 7;
  const end = start.add({ days });
  const inBlock = (d: PlainDate): boolean =>
    api.PlainDate.compare(d, start) >= 0 && api.PlainDate.compare(d, end) < 0;
  let total = BigInt(weeks) * BigInt(workingWeekdays.size) * dayNs;

  // Holidays that fall on a working weekday inside the block contribute nothing.
  // ISO strings sort by date: only the holidays inside the block are worth parsing.
  const lo = start.toString();
  const hi = end.toString();
  for (const h of holidays) {
    if (h >= lo && h < hi && workingWeekdays.has(api.PlainDate.from(h).dayOfWeek)) total -= dayNs;
  }

  // Days containing an offset transition: real window length vs nominal.
  const startZdt = dayAt(start, cal.timezone, '00:00', api);
  const endZdt = dayAt(end, cal.timezone, '00:00', api);
  const seen = new Set<string>();
  let z = startZdt;
  for (;;) {
    const tr = z.getTimeZoneTransition('next');
    if (tr === null || api.ZonedDateTime.compare(tr, endZdt) >= 0) break;
    if (weeks > MAX_DST_WEEKS) assertProgress(Infinity); // before visiting thousands of them
    z = tr;
    const before = tr.subtract({ nanoseconds: 1 }).withTimeZone(cal.timezone).toPlainDate();
    for (const d of [before, tr.toPlainDate()]) {
      const key = d.toString();
      if (seen.has(key) || !inBlock(d)) continue;
      seen.add(key);
      if (!isWorkingPlainDate(d, cal, holidays)) continue;
      total += unionNs(d, cal, api) - dayNs;
    }
  }
  return total;
}

