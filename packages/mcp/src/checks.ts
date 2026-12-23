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

/**
 * Validates a whole candidate plan (before anything is written). Besides references and dates it
 * bounds CPU. The engine walks the calendar day by day (task durations, lags, the durations again
 * for non-FS links, and once across the whole plan), and measures the gap of each violated link at
 * roughly 1/100 of that cost per day. Those days are estimated, weighted by the windows per day and
 * capped.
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
    cost += lagDays + (dep.type === 'FS' ? 0 : from.days + to.days);
    cost += (Math.max(0, from.end - to.start) + lagDays) / 100;
  }
  if (tasks.length > 0) cost += last - first;
  // Each day walked is priced per working window: eight windows a day ran several times longer.
  cost *= calendar.workingHours.length;

  if (cost > MAX_COST_DAYS) {
    throw new Error(
      'plan is too expensive to schedule: reduce the overall date span, task durations, lags or dependencies',
    );
  }
}
