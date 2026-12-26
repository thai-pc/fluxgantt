// Dated task constraints, shared by the critical path and the cascade so the two agree.
// `must-*` pins the task; `*-no-earlier-than` is a floor on the early start; `*-no-later-than` is a
// ceiling on the late finish only (it never moves a task, it shows up as negative slack).
// `asap` is the default behaviour and `alap` is not applied.
import type { Temporal } from '@js-temporal/polyfill';
import { normalizeDate, addWorkingHours, subtractWorkingHours } from './working-calendar.js';
import { laterOf, earlierOf } from './dependency-math.js';
import type { Task, WorkingCalendar } from '../types.js';

type ZDT = Temporal.ZonedDateTime;

/** Whether the task is fixed to its constraint date, whatever its predecessors say. */
export const isPinned = (task: Task): boolean => !!task.constraint?.kind.startsWith('must');

/** The early start, given the one predecessors (or `task.start`) produced. */
export function constrainedStart(
  task: Task,
  computed: ZDT,
  duration: number,
  calendar: WorkingCalendar,
): ZDT {
  const c = task.constraint;
  if (!c || !('date' in c) || c.kind.endsWith('later-than')) return computed;
  let at = normalizeDate(c.date, calendar.timezone);
  if (c.kind.includes('finish')) at = subtractWorkingHours(at, duration, calendar);
  return isPinned(task) ? at : laterOf(computed, at);
}

/** The late finish, given the one successors (or the project end) produced. */
export function constrainedFinish(
  task: Task,
  computed: ZDT,
  earlyFinish: ZDT,
  duration: number,
  calendar: WorkingCalendar,
): ZDT {
  const c = task.constraint;
  if (isPinned(task)) return earlierOf(computed, earlyFinish);
  if (!c || !('date' in c) || !c.kind.endsWith('later-than')) return computed;
  let at = normalizeDate(c.date, calendar.timezone);
  if (c.kind.startsWith('start')) at = addWorkingHours(at, duration, calendar);
  return earlierOf(computed, at);
}
