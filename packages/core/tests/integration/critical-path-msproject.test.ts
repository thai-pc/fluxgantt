import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { Temporal } from '@js-temporal/polyfill';
import { computeCriticalPath } from '../../src/compute/critical-path.js';
import { differenceInWorkingHours } from '../../src/compute/working-calendar.js';
import type { Dependency, Task, TaskId, WorkingCalendar } from '../../src/types.js';

// Cross-check against MS Project (see ../fixtures/mspdi/README.md). The regex reader below only
// has to handle those committed files; it is not an MSPDI importer.
const DIR = new URL('../fixtures/mspdi/', import.meta.url);
const FILES = readdirSync(DIR).filter((name) => name.endsWith('.xml'));

const all = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]!);
const one = (xml: string, tag: string): string => all(xml, tag)[0] ?? '';

// MSPDI DayType 1..7 is Sunday..Saturday; Type 0..3 is FF, FS, SF, SS.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const TYPES = ['FF', 'FS', 'SF', 'SS'] as const;

function calendarOf(xml: string): WorkingCalendar {
  const uid = one(xml, 'CalendarUID');
  const calendar = all(xml, 'Calendar').find((c) => one(c, 'UID') === uid)!;
  const working = all(calendar, 'WeekDay').filter((day) => one(day, 'DayWorking') === '1');
  return {
    workingDays: working.map((day) => DAYS[Number(one(day, 'DayType')) - 1]!),
    workingHours: all(working[0]!, 'WorkingTime').map((w) => ({
      start: one(w, 'FromTime').slice(0, 5),
      end: one(w, 'ToTime').slice(0, 5),
    })),
    holidays: [],
    timezone: 'UTC',
  };
}

function hoursOf(duration: string): number {
  const [, h, m, s] = /^PT(\d+)H(\d+)M(\d+)S$/.exec(duration)!;
  return Number(h) + Number(m) / 60 + Number(s) / 3600;
}

describe('computeCriticalPath — MS Project reference files', () => {
  it('has the reference files', () => {
    expect(FILES).toHaveLength(12);
  });

  it.each(FILES)('matches %s', (file) => {
    const xml = readFileSync(new URL(file, DIR), 'utf8');
    const calendar = calendarOf(xml);
    const projectStart = one(xml, 'StartDate');
    // Core has no summary rows: only leaf tasks are scheduled.
    const leaves = all(xml, 'Task').filter((t) => one(t, 'Summary') !== '1');

    // Every task starts from the project start, never from the expected Start.
    const tasks = leaves.map(
      (t) =>
        ({
          id: one(t, 'UID') as TaskId,
          name: one(t, 'Name'),
          start: projectStart,
          end: projectStart,
          duration: hoursOf(one(t, 'Duration')),
          progress: 0,
        }) as Task,
    );
    const dependencies = leaves.flatMap((t) =>
      all(t, 'PredecessorLink').map(
        (link) =>
          ({
            id: `${one(link, 'PredecessorUID')}-${one(t, 'UID')}`,
            from: one(link, 'PredecessorUID') as TaskId,
            to: one(t, 'UID') as TaskId,
            type: TYPES[Number(one(link, 'Type'))]!,
            lag: Number(one(link, 'LinkLag')) / 600, // tenths of a minute
          }) as Dependency,
      ),
    );

    const { schedule } = computeCriticalPath(tasks, dependencies, calendar);

    for (const t of leaves) {
      const actual = schedule.get(one(t, 'UID') as TaskId)!;
      // 17:00 and the next 08:00 are the same working instant, so compare in working hours.
      const off = (date: Temporal.ZonedDateTime, expected: string): number =>
        differenceInWorkingHours(
          date,
          Temporal.PlainDateTime.from(expected).toZonedDateTime('UTC'),
          calendar,
        );
      expect(
        {
          startOff: off(actual.earlyStart, one(t, 'Start')),
          finishOff: off(actual.earlyFinish, one(t, 'Finish')),
          slack: actual.slackHours,
          critical: actual.isCritical,
        },
        one(t, 'Name'),
      ).toEqual({
        startOff: 0,
        finishOff: 0,
        slack: Number(one(t, 'TotalSlack')) / 600,
        critical: one(t, 'Critical') === '1',
      });
    }
  });
});
