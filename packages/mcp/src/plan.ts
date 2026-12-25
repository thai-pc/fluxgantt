// The plan held by one server process. Plain logic, no MCP types: every method either succeeds or
// throws without changing anything.
import {
  addWorkingHours,
  createGantt,
  differenceInWorkingHours,
  toTaskId,
  type Conflict,
  type DateInput,
  type DependencyInput,
  type Task,
  type TaskId,
  type TaskInput,
  type TaskPatch,
  type WorkingCalendar,
} from '@fluxgantt/core';
import { withConflicts, type ConflictsCapability } from '@fluxgantt/core/conflicts';
import {
  exportCsv,
  exportJson,
  importCsv,
  importJson,
  type ImportResult,
} from '@fluxgantt/core/io';
import { instantOf, toCalendar } from './calendar.js';
import { assertPlan, type PlanTask } from './checks.js';
import { IMPORT_LIMITS } from './limits.js';
import { HIDDEN_CHARS, ID_PATTERN } from './schemas.js';
import type {
  AddTaskInput,
  LinkInput,
  PageInput,
  UpdateTaskInput,
  ValidateInput,
  LoadInput,
} from './schemas.js';

type Instance = ReturnType<typeof createGantt> & ConflictsCapability;

interface Plan {
  readonly gantt: Instance;
  readonly calendar: WorkingCalendar;
}

function build(input: ValidateInput): Plan {
  const calendar = toCalendar(input.calendar);
  const options = { limits: IMPORT_LIMITS };
  const data: ImportResult =
    input.format === 'json'
      ? importJson(input.data, options)
      : { ...importCsv(input.data, options), dependencies: [] };
  assertVisible(data.tasks, 'tasks');
  assertVisible(data.dependencies, 'dependencies');
  assertPlan(data.tasks, data.dependencies, calendar);
  return open(data.tasks, data.dependencies, calendar, input.schedulingMode);
}

const ID_KEYS = new Set(['id', 'parent', 'from', 'to']);

/** Loaded text (`meta` keys and values included) reaches the model through `get_plan`. */
function assertVisible(value: unknown, path: string, key = ''): void {
  if (typeof value === 'string') {
    if (HIDDEN_CHARS.test(value) || (ID_KEYS.has(key) && !ID_PATTERN.test(value))) {
      throw new Error(`${path}: must not contain control or invisible characters`);
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      if (HIDDEN_CHARS.test(k)) throw new Error(`${path}: a key holds control or invisible characters`);
      assertVisible(v, `${path}.${k.slice(0, 40)}`, k);
    }
  }
}

/** `createGantt` rejects duplicate ids, duplicate or self links and dependency cycles. */
function open(
  tasks: readonly TaskInput[],
  dependencies: readonly DependencyInput[],
  calendar: WorkingCalendar,
  schedulingMode: 'manual' | 'auto',
): Plan {
  const gantt = withConflicts(createGantt({ tasks, dependencies, calendar, schedulingMode }));
  return { gantt, calendar };
}

const iso = (value: { toInstant(): { toString(): string } }): string =>
  value.toInstant().toString();

function pageOf<T>(items: readonly T[], { offset, limit }: PageInput) {
  return { total: items.length, offset, items: items.slice(offset, offset + limit) };
}

function conflictView(c: Conflict) {
  return c.kind === 'dependency-violation' ? { ...c, requiredStart: iso(c.requiredStart) } : c;
}

/** Drops `undefined` values (zod optional keys) so they never overwrite a stored field. */
function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

export class PlanSession {
  #plan: Plan = open([], [], toCalendar(undefined), 'manual');

  load(input: LoadInput) {
    if (!input.replace && this.#plan.gantt.getTasks().length > 0) {
      throw new Error(
        'a plan is already loaded; pass replace: true to discard it and its undo history',
      );
    }
    const next = build(input);
    this.#plan.gantt.destroy();
    this.#plan = next;
    return this.#counts(next);
  }

  validate(input: ValidateInput) {
    try {
      const candidate = build(input);
      const result = {
        valid: true as const,
        ...this.#counts(candidate),
        conflictCount: candidate.gantt.detectConflicts().length,
      };
      candidate.gantt.destroy();
      return result;
    } catch (error) {
      return {
        valid: false as const,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  get(input: PageInput) {
    const { gantt, calendar } = this.#plan;
    const page = pageOf(gantt.getTasks(), input);
    const ids = new Set(page.items.map((t) => t.id));
    const bundle = exportJson(
      page.items,
      gantt.getDependencies().filter((d) => ids.has(d.from) || ids.has(d.to)),
      { timezone: calendar.timezone },
    );
    return {
      calendar,
      total: page.total,
      offset: page.offset,
      tasks: bundle.tasks,
      dependencies: bundle.dependencies,
    };
  }

  addTask(input: AddTaskInput) {
    const { gantt } = this.#plan;
    const { id, parent, end, duration, ...rest } = input;
    const taskId = id === undefined ? undefined : toTaskId(id);
    if (taskId !== undefined && gantt.getTask(taskId)) {
      throw new Error(`task ${taskId} already exists`);
    }
    if (end === undefined && duration === undefined && input.type !== 'milestone') {
      throw new Error('give end or duration');
    }
    const draft = defined({
      ...rest,
      ...(taskId === undefined ? {} : { id: taskId }),
      parent: parent === undefined ? undefined : toTaskId(parent),
      end: end ?? input.start,
      duration,
    });
    // The new task needs an id for the reference checks; the store generates the real one.
    const probe = { ...draft, id: taskId ?? toTaskId('\u0000new') };
    this.#check([...gantt.getTasks(), probe]);
    if (end !== undefined) {
      // The span is what `#assertSpan` walks, so it is bounded as well as the duration.
      if (duration !== undefined) {
        this.#check([...gantt.getTasks(), { ...probe, duration: undefined }]);
      }
      this.#assertSpan(input.start, end, duration);
    }
    const computedEnd = end ?? this.#endAfter(input.start, duration ?? 0);
    return this.#view(this.#commit(() => gantt.addTask({ ...draft, end: computedEnd } as TaskInput)));
  }

  updateTask(input: UpdateTaskInput) {
    const { gantt } = this.#plan;
    const { id, start, end, duration, parent, ...rest } = input;
    const task = this.#need(toTaskId(id));
    const patch: Record<string, unknown> = defined({ ...rest, start, end, duration });
    if (parent !== undefined) patch.parent = parent === null ? undefined : toTaskId(parent);
    const rescheduled = start !== undefined || end !== undefined || duration !== undefined;

    // Check the requested dates before any calendar walk. A stale duration is left out of the
    // draft when new dates replace it.
    const draft: PlanTask = {
      ...task,
      ...patch,
      ...(rescheduled ? { duration } : {}),
    };
    const check = (d: PlanTask) =>
      this.#check(gantt.getTasks().map((t) => (t.id === task.id ? d : t)));
    check(draft);

    if (rescheduled) {
      const newStart = start ?? task.start;
      if (end === undefined) {
        // `start` alone moves, `duration` alone resizes: either way `end` follows.
        const hours = duration ?? this.#hoursOf(task);
        patch.end = this.#endAfter(newStart, hours);
        if (task.duration !== undefined) patch.duration = hours;
      } else {
        if (duration !== undefined) check({ ...draft, duration: undefined });
        const hours = this.#assertSpan(newStart, end, duration);
        // CPM prefers a stored duration over the dates, so keep the two consistent.
        if (duration === undefined && task.duration !== undefined) patch.duration = hours();
      }
    }
    return this.#view(this.#commit(() => gantt.updateTask(task.id, patch as TaskPatch)));
  }

  removeTask(id: string) {
    const { gantt } = this.#plan;
    const task = this.#need(toTaskId(id));
    const before = gantt.getTasks().length;
    gantt.removeTask(task.id);
    return { removedTasks: before - gantt.getTasks().length, ...this.#counts(this.#plan) };
  }

  link(input: LinkInput) {
    const { gantt } = this.#plan;
    const from = this.#need(toTaskId(input.from)).id;
    const to = this.#need(toTaskId(input.to)).id;
    this.#check(gantt.getTasks(), [
      ...gantt.getDependencies(),
      { from, to, type: input.type, lag: input.lag },
    ]);
    return this.#commit(() => gantt.linkTasks(from, to, input.type, input.lag));
  }

  unlink(input: { from: string; to: string }) {
    const { gantt } = this.#plan;
    const from = toTaskId(input.from);
    const to = toTaskId(input.to);
    if (!gantt.getDependencies().some((d) => d.from === from && d.to === to)) {
      throw new Error(`no dependency from ${from} to ${to}`);
    }
    gantt.unlinkTasks(from, to);
    return this.#counts(this.#plan);
  }

  criticalPath(input: PageInput) {
    const result = this.#plan.gantt.computeCriticalPath();
    const rows = pageOf([...result.schedule.values()], input);
    return {
      projectEnd: iso(result.projectEnd),
      criticalTaskIds: result.criticalTaskIds,
      total: rows.total,
      offset: rows.offset,
      schedule: rows.items.map((s) => ({
        taskId: s.taskId,
        earlyStart: iso(s.earlyStart),
        earlyFinish: iso(s.earlyFinish),
        lateStart: iso(s.lateStart),
        lateFinish: iso(s.lateFinish),
        slackHours: s.slackHours,
        isCritical: s.isCritical,
      })),
    };
  }

  conflicts(input: PageInput) {
    const page = pageOf(this.#plan.gantt.detectConflicts(), input);
    return { total: page.total, offset: page.offset, conflicts: page.items.map(conflictView) };
  }

  undo() {
    return { undone: this.#plan.gantt.undo(), ...this.#counts(this.#plan) };
  }

  redo() {
    // A write that `#commit` rejected is still on the redo stack.
    const redone = this.#commit(() => this.#plan.gantt.redo());
    return { redone, ...this.#counts(this.#plan) };
  }

  export(format: 'json' | 'csv'): string {
    const { gantt, calendar } = this.#plan;
    const options = { timezone: calendar.timezone };
    return format === 'csv'
      ? exportCsv(gantt.getTasks(), options)
      : JSON.stringify(exportJson(gantt.getTasks(), gantt.getDependencies(), options));
  }

  #check(tasks: readonly PlanTask[], dependencies?: readonly DependencyInput[]): void {
    const { gantt, calendar } = this.#plan;
    assertPlan(tasks, dependencies ?? gantt.getDependencies(), calendar);
  }

  /**
   * Runs one write and checks what it actually stored: cascades and derived durations are not in the
   * draft `#check` saw, and a plan that fails the checks would refuse every later write.
   */
  #commit<T>(write: () => T): T {
    const result = write();
    try {
      this.#check(this.#plan.gantt.getTasks());
    } catch (error) {
      this.#plan.gantt.undo();
      throw error;
    }
    return result;
  }

  /**
   * Rejects an `end` before `start`, and a `duration` that is not the working time between them.
   * Returns that working time, computed on demand.
   */
  #assertSpan(start: DateInput, end: DateInput, duration: number | undefined): () => number {
    const { calendar } = this.#plan;
    if (instantOf(end, calendar.timezone, 'end') < instantOf(start, calendar.timezone, 'start')) {
      throw new Error('end is before start');
    }
    const hours = () => differenceInWorkingHours(start, end, calendar);
    if (duration !== undefined) {
      const actual = hours();
      if (Math.abs(actual - duration) > 1e-6) {
        throw new Error(
          `duration ${duration} contradicts start and end (${actual} working hours); give only one of end or duration`,
        );
      }
    }
    return hours;
  }

  /** `start` plus working hours. Checked, so a computed date cannot leave the accepted window. */
  #endAfter(start: DateInput, hours: number): string {
    const { calendar } = this.#plan;
    const end = addWorkingHours(start, hours, calendar).toInstant().toString();
    instantOf(end, calendar.timezone, 'end');
    return end;
  }

  #need(id: TaskId): Task {
    const task = this.#plan.gantt.getTask(id);
    if (!task) throw new Error(`task ${id} does not exist`);
    return task;
  }

  #hoursOf(task: Task): number {
    const hours =
      task.duration ?? differenceInWorkingHours(task.start, task.end, this.#plan.calendar);
    if (hours < 0) throw new Error('task ends before it starts; give both start and end');
    return hours;
  }

  #view(task: Task) {
    return exportJson([task], [], { timezone: this.#plan.calendar.timezone }).tasks[0]!;
  }

  #counts({ gantt }: Plan) {
    return {
      taskCount: gantt.getTasks().length,
      dependencyCount: gantt.getDependencies().length,
    };
  }
}
