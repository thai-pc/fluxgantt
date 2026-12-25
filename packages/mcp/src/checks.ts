// Semantic checks that core's import does not do: it accepts references to tasks that do not exist,
// any parsable date and unbounded durations.
import type { DependencyInput, TaskId, WorkingCalendar } from '@fluxgantt/core';
import { instantOf, weeklyHours } from './calendar.js';
import {
  MAX_COST_DAYS,
  MAX_DEPENDENCIES,
  MAX_HIERARCHY_DEPTH,
  MAX_HOURS,
  MAX_TASKS,
} from './limits.js';

export interface PlanTask {
  readonly id?: TaskId;
  readonly start: unknown;
  readonly end: unknown;
  readonly duration?: number | undefined;
  readonly parent?: TaskId | undefined;
}

const NS_PER_DAY = 86_400_000_000_000;
const MS_PER_DAY = 86_400_000;
/** Indexed by `Date#getUTCDay`. */
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * Validates a whole candidate plan (before anything is written). Besides references and dates it
 * bounds CPU. The engine walks the calendar day by day (task durations, lags, the durations again
 * for non-FS links, and once across the whole plan), and measures the gap of each violated link at
 * roughly 1/100 of that cost per day. Those days are estimated, weighted by the windows per day,
 * topped up with the holidays each walk can cross and capped.
 */
export function assertPlan(
  tasks: readonly PlanTask[],
  dependencies: readonly DependencyInput[],
  calendar: WorkingCalendar,
): void {
  if (tasks.length > MAX_TASKS) throw new Error(`plan exceeds ${MAX_TASKS} tasks`);
  if (dependencies.length > MAX_DEPENDENCIES) {
    throw new Error(`plan exceeds ${MAX_DEPENDENCIES} dependencies`);
  }
  const hoursPerCalendarDay = weeklyHours(calendar) / 7;
  const crossed = holidayCrossing(calendar);
  // Holiday days walked. A holiday has no windows, so they are not weighted by the window count.
  let skipped = 0;
  const spans = new Map<TaskId, { days: number; start: number; end: number }>();
  const parents = new Map<TaskId, TaskId | undefined>();
  let cost = 0;
  let first = Infinity;
  let last = -Infinity;

  for (const task of tasks) {
    const label = `task ${task.id}`;
    const start = instantOf(task.start, calendar.timezone, `${label}.start`);
    const end = instantOf(task.end, calendar.timezone, `${label}.end`);
    if (task.duration !== undefined && !(task.duration >= 0 && task.duration <= MAX_HOURS)) {
      throw new Error(`${label}.duration: must be 0..${MAX_HOURS} working hours`);
    }
    const from = Number(start) / NS_PER_DAY;
    const to = Number(end) / NS_PER_DAY;
    first = Math.min(first, from, to);
    last = Math.max(last, from, to);
    const own =
      task.duration !== undefined ? task.duration / hoursPerCalendarDay : Math.abs(to - from);
    cost += own;
    skipped += crossed(own);
    if (task.id !== undefined) {
      spans.set(task.id, { days: own, start: from, end: to });
      parents.set(task.id, task.parent);
    }
  }

  for (const [id, parent] of parents) {
    let current = parent;
    for (let depth = 1; current !== undefined; depth++) {
      if (!parents.has(current)) throw new Error(`task ${id}: parent ${current} does not exist`);
      if (current === id) throw new Error(`task ${id}: cyclic parent chain`);
      if (depth > MAX_HIERARCHY_DEPTH) {
        throw new Error(`task ${id}: hierarchy deeper than ${MAX_HIERARCHY_DEPTH}`);
      }
      current = parents.get(current);
    }
  }

  for (const dep of dependencies) {
    const from = spans.get(dep.from);
    const to = spans.get(dep.to);
    if (from === undefined || to === undefined) {
      throw new Error(`dependency ${dep.from} -> ${dep.to}: references a task that does not exist`);
    }
    const lag = Math.abs(dep.lag ?? 0);
    if (!(lag <= MAX_HOURS)) {
      throw new Error(`dependency ${dep.from} -> ${dep.to}: lag exceeds ${MAX_HOURS} hours`);
    }
    const lagDays = lag / hoursPerCalendarDay;
    cost += lagDays;
    skipped += crossed(lagDays);
    if (dep.type !== 'FS') {
      cost += from.days + to.days;
      skipped += crossed(from.days) + crossed(to.days);
    }
    cost += (Math.max(0, from.end - to.start) + lagDays) / 100;
  }
  if (tasks.length > 0) cost += last - first;
  // Each day walked is priced per working window: eight windows a day ran several times longer.
  cost = cost * calendar.workingHours.length + skipped;

  if (cost > MAX_COST_DAYS) {
    throw new Error(
      'plan is too expensive to schedule: reduce the overall date span, task durations, lags, dependencies or holidays',
    );
  }
}

/**
 * The most holidays one walk over `days` calendar days can cross, wherever it starts: the walk has
 * to step over them one by one on top of the days it needs. A long run, or many runs close together,
 * therefore costs its full length even for a one-hour task.
 */
function holidayCrossing(calendar: WorkingCalendar): (days: number) => number {
  const weekdays = new Set<string>(calendar.workingDays);
  const off = new Set<number>();
  for (const holiday of calendar.holidays) {
    const ms = Date.parse(`${String(holiday).slice(0, 10)}T00:00:00Z`);
    if (weekdays.has(WEEKDAYS[new Date(ms).getUTCDay()]!)) off.add(ms / MS_PER_DAY);
  }
  const sorted = [...off].sort((a, b) => a - b);
  const memo = new Map<number, number>();
  return (days) => {
    const need = Math.ceil(days);
    if (need === 0 || sorted.length === 0) return 0;
    let most = memo.get(need);
    if (most === undefined) {
      most = 0;
      for (let i = 0, j = 0; j < sorted.length; j++) {
        // Days between holidays i and j that are not holidays themselves.
        while (sorted[j]! - sorted[i]! - (j - i) > need) i++;
        most = Math.max(most, j - i + 1);
      }
      memo.set(need, most);
    }
    return most;
  };
}
