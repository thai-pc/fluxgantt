// Critical Path Method (CPM) — compute layer (spec §13.1, §20 Appendix B).
// Headless, pure function: no DOM, no framework, never mutates its inputs.
//
// Core v1 schedules pure ASAP (predecessor-driven early start). `task.constraint` is
// INERT here — it is never read in this file. Constraint resolution (must-start-on,
// SNET/SNLT/FNET/FNLT, alap) is a Pro-tier feature; the only extension point Core
// exposes is `ComputeCriticalPathOptions.resolveConstraint` (see NOTE in Appendix B).
//
// The FS/SS/FF/SF earliest-start formulas, topological sort, and validation/comparison
// helpers are shared with `compute/cascade.ts` via `compute/dependency-math.ts`
// (spec-cascade.md §1/§2) — this file re-exports `MAX_CPM_HOURS`/`CyclicDependencyError`
// so existing import paths (`'../../src/compute/critical-path.js'`) keep working.
import type { Temporal } from '@js-temporal/polyfill';
import { addWorkingHours, subtractWorkingHours, workingHoursMeter } from './working-calendar.js';
import {
  MAX_CPM_HOURS,
  CyclicDependencyError,
  indexGraph,
  topologicalSort,
  resolveDuration,
  laterOf,
  earlierOf,
  earliestStartFromPredecessor,
} from './dependency-math.js';
import type {
  CriticalPathResult,
  Dependency,
  DependencyType,
  Task,
  TaskId,
  TaskSchedule,
  WorkingCalendar,
} from '../types.js';

type ZDT = Temporal.ZonedDateTime;

const CALLER_NAME = 'computeCriticalPath';

export { MAX_CPM_HOURS, CyclicDependencyError };

/**
 * Pro plug-in point: receives the ASAP-computed early start (from predecessors, or
 * `task.start` normalized for a root task) and returns the constrained early start to
 * use instead. Core does NOT supply an implementation — `options.resolveConstraint`
 * left `undefined` (the default) means pure ASAP, every `task.constraint` inert.
 *
 * @beta
 */
export type ConstraintResolver = (
  task: Task,
  computedEarlyStart: Temporal.ZonedDateTime,
  context: ConstraintResolverContext,
) => Temporal.ZonedDateTime;

/**
 * Read-only inputs handed to a `ConstraintResolver`.
 *
 * @beta
 */
export interface ConstraintResolverContext {
  readonly calendar: WorkingCalendar;
  /** Resolved working-hours duration of `task` (task.duration, or derived from start/end). */
  readonly taskDuration: number;
}

/**
 * Options for `computeCriticalPath` (calendar, constraint resolver).
 *
 * @beta
 */
export interface ComputeCriticalPathOptions {
  /** Pro-tier seam. `undefined` (default) = never called — pure ASAP, every
   *  `task.constraint` inert. */
  resolveConstraint?: ConstraintResolver;
}

/** Documents Core's default behavior: identity, never changes the early start. Not
 *  required to be passed — Core skips the call entirely when `options?.resolveConstraint`
 *  is `undefined`, this constant only exists as explicit documentation of that contract. */
export const ASAP_ONLY_RESOLVER: ConstraintResolver = (_task, earlyStart) => earlyStart;

/** Working hours; slack within this epsilon of 0 is treated as critical (float error
 *  from bigint-nanosecond → number-hours conversion). */
export const CRITICAL_SLACK_EPSILON_HOURS = 1e-6;

/**
 * Computes the critical path (forward and backward pass) over a task graph. Throws
 * `CyclicDependencyError` on a cycle.
 *
 * A finished task (`progress >= 1`) is never critical: it can no longer delay the project. That only
 * filters `isCritical` / `criticalTaskIds`; slack, the early/late dates and `projectEnd` are computed
 * as for any other task. Summary tasks are judged by their own stored `progress`, not by the value
 * `computeRollup` derives from their children.
 */
export function computeCriticalPath(
  tasks: readonly Task[],
  dependencies: readonly Dependency[],
  calendar: WorkingCalendar,
  options?: ComputeCriticalPathOptions,
): CriticalPathResult {
  if (tasks.length === 0) {
    throw new Error('computeCriticalPath: tasks must not be empty');
  }

  const { taskById, predecessors, successors } = indexGraph(tasks, dependencies, CALLER_NAME);

  const sorted = topologicalSort(tasks, predecessors, CALLER_NAME);

  // --- Forward pass (ES/EF) -------------------------------------------------
  const duration = new Map<TaskId, number>();
  const es = new Map<TaskId, ZDT>();
  const ef = new Map<TaskId, ZDT>();
  const resolveConstraint = options?.resolveConstraint;

  for (const id of sorted) {
    const task = taskById.get(id)!;
    const taskDuration = resolveDuration(task, calendar, CALLER_NAME);
    duration.set(id, taskDuration);

    const preds = predecessors.get(id) ?? [];
    const candidateEs =
      preds.length === 0
        ? addWorkingHours(task.start, 0, calendar) // normalize task.start (root task, no predecessor)
        : preds
            .map((dep) => {
              const predEs = es.get(dep.from)!;
              const predEf = ef.get(dep.from)!;
              return earliestStartFromPredecessor(
                predEs,
                predEf,
                dep.type,
                dep.lag ?? 0,
                taskDuration,
                calendar,
              );
            })
            .reduce((acc, candidate) => laterOf(acc, candidate));

    const finalEs = resolveConstraint
      ? resolveConstraint(task, candidateEs, { calendar, taskDuration })
      : candidateEs;

    es.set(id, finalEs);
    ef.set(id, addWorkingHours(finalEs, taskDuration, calendar));
  }

  const projectEnd = tasks
    .map((task) => ef.get(task.id)!)
    .reduce((acc, finish) => laterOf(acc, finish));

  // --- Backward pass (LS/LF) -------------------------------------------------
  // No constraint seam in v1 — see spec open question re: Pro's backward-pass hook.
  const ls = new Map<TaskId, ZDT>();
  const lf = new Map<TaskId, ZDT>();

  for (const id of [...sorted].reverse()) {
    const predDuration = duration.get(id)!;
    const succs = successors.get(id) ?? [];
    // Capped at projectEnd: an SS/SF successor bounds the predecessor's START, so on its own it
    // would allow a finish after the project ends.
    const finalLf = succs
      .map((dep) =>
        latestFinishFromSucc(predDuration, dep.to, ls, lf, dep.type, dep.lag ?? 0, calendar),
      )
      .reduce(earlierOf, projectEnd);

    lf.set(id, finalLf);
    ls.set(id, subtractWorkingHours(finalLf, predDuration, calendar));
  }

  // --- Slack + result ----------------------------------------------------
  const schedule = new Map<TaskId, TaskSchedule>();
  const criticalTaskIds: TaskId[] = [];

  // One day-table over every ES and LS (LS can precede ES under negative lag): slack is then two
  // lookups per task instead of a day walk over the gap.
  const bounds = [...es.values(), ...ls.values()];
  const meter = workingHoursMeter(calendar, bounds.reduce(earlierOf), bounds.reduce(laterOf));

  for (const task of tasks) {
    const earlyStart = es.get(task.id)!;
    const earlyFinish = ef.get(task.id)!;
    const lateStart = ls.get(task.id)!;
    const lateFinish = lf.get(task.id)!;
    // from=ES, to=LS → positive slack. (Appendix B has the arguments swapped; that is a
    // pseudocode bug, not intentional — see spec-critical-path.md §5.4.)
    const slackHours = meter(earlyStart, lateStart);
    // `!(>= 1)`: a missing progress (untyped caller) stays eligible.
    const isCritical = !(task.progress >= 1) && slackHours <= CRITICAL_SLACK_EPSILON_HOURS;

    schedule.set(task.id, {
      taskId: task.id,
      earlyStart,
      earlyFinish,
      lateStart,
      lateFinish,
      slackHours,
      isCritical,
    });
    if (isCritical) criticalTaskIds.push(task.id);
  }

  return { schedule, criticalTaskIds, projectEnd };
}

// --- Internal ----------------------------------------------------------------

/** LF contribution of a single successor edge — inverse of the forward-pass formulas
 *  (spec-critical-path.md §6.5). `predDuration` is the duration of the CURRENT task
 *  (the predecessor whose LF is being computed). Backward-pass-only — not shared with
 *  cascade (push-only-forward, spec-cascade.md §2.2), so it stays private here. */
function latestFinishFromSucc(
  predDuration: number,
  succId: TaskId,
  ls: ReadonlyMap<TaskId, ZDT>,
  lf: ReadonlyMap<TaskId, ZDT>,
  depType: DependencyType,
  lag: number,
  calendar: WorkingCalendar,
): ZDT {
  const succLs = ls.get(succId);
  const succLf = lf.get(succId);
  if (!succLs || !succLf) {
    throw new Error(`computeCriticalPath: successor ${succId} not scheduled`);
  }
  switch (depType) {
    case 'FS':
      return subtractWorkingHours(succLs, lag, calendar); // pred.LF <= succ.LS - lag
    case 'SS':
      return addWorkingHours(succLs, predDuration - lag, calendar); // pred.LF <= succ.LS - lag + pred.duration
    case 'FF':
      return subtractWorkingHours(succLf, lag, calendar); // pred.LF <= succ.LF - lag
    case 'SF':
      return addWorkingHours(succLf, predDuration - lag, calendar); // pred.LF <= succ.LF - lag + pred.duration
  }
}
