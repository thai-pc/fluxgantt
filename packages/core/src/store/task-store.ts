// TaskStore — reactive task collection (spec §5.1 State Layer, §7.2 Task Operations).
// Headless: state + logic only, no rendering. Reactivity via signals.
import { signal, type ReadonlySignal } from '../signals.js';
import { inOrder } from './in-order.js';
import { toTaskId, type DateInput, type Task, type TaskId } from '../types.js';
import { normalizeDate } from '../compute/working-calendar.js';
import { validateTaskDuration } from '../compute/dependency-math.js';

/** Input to create a task: omits store-generated fields; `id` is optional (auto when absent). */
export type TaskInput = Omit<Task, 'id' | 'createdAt' | 'updatedAt'> & { id?: TaskId };

/** Patch update: cannot change `id`/`createdAt`. */
export type TaskPatch = Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt'>>;

const newTaskId = (): TaskId => toTaskId(`task-${globalThis.crypto.randomUUID()}`);

/** @internal Shared with `Gantt.setProgress`. */
export function checkProgress(progress: number): void {
  if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
    throw new Error(`invalid progress (${progress}): must be in [0, 1]`);
  }
}

/** Whether a date parses does not depend on the zone, so any one will do. */
const parse = (date: DateInput) => normalizeDate(date, 'UTC');

/**
 * Reactive store of tasks. Prefer the `GanttInstance` methods; direct use is for headless tooling.
 *
 * @beta
 */
export class TaskStore {
  readonly #tasks = new Map<TaskId, Task>();
  // parent -> direct children (unordered).
  readonly #kids = new Map<TaskId, Set<TaskId>>();
  // Insertion position, which reads sort by. Keyed by the object, so that restoring a removed
  // task puts it back where it was, while a newly added one with the same id goes last.
  readonly #pos = new WeakMap<Task, number>();
  #seq = 0;
  // Coarse-grained revision for Wave 1. Fine-grained per-task deltas (spec principle 2)
  // will come later via the event layer.
  readonly #rev = signal(0);

  constructor(initial?: readonly Task[]) {
    for (const t of initial ?? []) this.#insert({ ...t });
  }

  /** Revision signal — read `.value` inside an effect/computed to track every store change. */
  get revision(): ReadonlySignal<number> {
    return this.#rev;
  }

  #bump(): void {
    this.#rev.value++;
  }

  /** Register a reactive dependency for read methods. */
  #track(): void {
    void this.#rev.value;
  }

  // --- Mutations -----------------------------------------------------------

  /** Throws, before writing, on a taken `id` and on any value `update` rejects. */
  add(input: TaskInput): Task {
    const now = new Date();
    const id = input.id ?? newTaskId();
    const task: Task = { ...input, id, createdAt: now, updatedAt: now };
    this.#insert(task);
    this.#bump();
    return task;
  }

  /**
   * Throws, before writing, if the resulting task has a `start`/`end` that does not parse, a
   * `progress` outside `[0, 1]`, a `duration` that is negative, not finite or
   * over 100,000 hours, or a `parent` chain leading back to itself. A `parent` that does not exist
   * and an `end` before `start` are accepted.
   */
  update(id: TaskId, patch: TaskPatch): Task {
    const current = this.#tasks.get(id);
    if (!current) throw new Error(`TaskStore.update: task ${id} not found`);
    const next: Task = { ...current, ...patch, id, createdAt: current.createdAt, updatedAt: new Date() };
    this.#check(next);
    this.#put(next);
    this.#bump();
    return next;
  }

  /**
   * History-replay support (undo/redo, gantt.ts). Inserts the EXACT `Task` object verbatim: no
   * id generation, no `createdAt`/`updatedAt` re-stamping, no validation. Distinct from `add()`
   * (which always mints a fresh `id` when absent and ALWAYS re-stamps `createdAt`/`updatedAt`
   * to `new Date()`) and `update()` (partial patch + fresh `updatedAt`) — neither can reproduce
   * a bit-for-bit-identical prior `Task`, which undo/redo needs so that "undo, then redo" lands
   * on an object equal (by value, all fields) to the one that existed before the undo, not a
   * near-identical one with drifted timestamps. Bumps `revision` like every other mutation.
   *
   * @deprecated History replay only: bypasses validation and events. No replacement; will be removed no earlier than 2 minor releases and 30 days after this release.
   */
  restore(task: Task): Task {
    this.#put(task);
    this.#bump();
    return task;
  }

  /**
   * Remove a task; cascade-removes all descendants in the hierarchy. With `only`, the descendants
   * stay and keep pointing at `id` (history replay, where `id` adopted tasks that named it first).
   */
  remove(id: TaskId, only?: boolean): void {
    const root = this.#tasks.get(id);
    if (!root) return;
    this.#kids.get(root.parent!)?.delete(id); // no set is keyed by `undefined`
    for (const d of only ? [id] : this.subtree(id)) {
      this.#tasks.delete(d);
      if (!only) this.#kids.delete(d);
    }
    this.#bump();
  }

  /**
   * `id` and all its descendants, deepest first, siblings in global insertion order (the order
   * `task:removed` is emitted in). Iterative, so a deep parent chain cannot overflow the stack;
   * the visited check also stops a host-made parent cycle from looping forever.
   *
   * @internal Shared by `remove()` and `Gantt.removeTask`; not part of the stable API.
   */
  subtree(id: TaskId): TaskId[] {
    const out = new Set<TaskId>();
    const stack = [id];
    for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
      if (out.has(n)) continue;
      out.add(n);
      for (const child of this.#childrenOf(n)) stack.push(child.id);
    }
    return [...out].reverse(); // node then children right-to-left, reversed = post-order
  }

  clear(): void {
    this.#kids.clear(); // also drops empty sets left by dangling parent ids
    if (!this.#tasks.size) return;
    this.#tasks.clear();
    this.#bump();
  }

  // --- Reads (reactive) ----------------------------------------------------

  get(id: TaskId): Task | undefined {
    this.#track();
    return this.#tasks.get(id);
  }

  has(id: TaskId): boolean {
    this.#track();
    return this.#tasks.has(id);
  }

  get size(): number {
    this.#track();
    return this.#tasks.size;
  }

  all(): Task[] {
    this.#track();
    return inOrder(this.#pos, this.#tasks.values());
  }

  find(predicate: (task: Task) => boolean): Task[] {
    return this.all().filter(predicate);
  }

  children(id: TaskId): Task[] {
    this.#track();
    return this.#childrenOf(id);
  }

  roots(): Task[] {
    return this.find((t) => t.parent === undefined);
  }

  // --- Internal ------------------------------------------------------------

  #insert(task: Task): void {
    const { id } = task;
    if (!id || this.#tasks.has(id)) throw new Error(`empty or duplicate task id "${id}"`);
    this.#check(task);
    this.#put(task);
  }

  #check({ id, start, end, progress, parent, duration, constraint }: Task): void {
    parse(start);
    parse(end);
    // Every kind but `asap` / `alap` carries a date.
    if (constraint && !constraint.kind.startsWith('a')) parse((constraint as { date: DateInput }).date);
    if (progress !== undefined) checkProgress(progress);
    validateTaskDuration({ id, duration } as Task, 'TaskStore');
    // A cycle through `id` needs `id` to have a child already, or to be its own parent. The walk
    // is bounded in case `restore()` planted another cycle.
    if (parent === id || this.#kids.get(id)?.size) {
      let p = parent;
      for (let n = this.#tasks.size; p && p !== id && n--; ) p = this.#tasks.get(p)?.parent;
      if (p === id) throw new Error(`task ${id}: cyclic parent chain`);
    }
  }

  /** Insert or replace a task, keeping the parent index and insertion position in step. */
  #put(task: Task): void {
    const prev = this.#tasks.get(task.id);
    this.#pos.set(task, this.#pos.get(prev ?? task) ?? this.#seq++);
    if (prev?.parent !== task.parent) {
      this.#kids.get(prev?.parent as TaskId)?.delete(task.id);
      if (task.parent !== undefined) {
        const set = this.#kids.get(task.parent);
        if (set) set.add(task.id);
        else this.#kids.set(task.parent, new Set([task.id]));
      }
    }
    this.#tasks.set(task.id, task);
  }

  /** Direct children in global insertion order (what a filter over `#tasks` would give). */
  #childrenOf(id: TaskId): Task[] {
    const kids = this.#kids.get(id);
    if (!kids) return [];
    return inOrder(this.#pos, [...kids].map((k) => this.#tasks.get(k)!));
  }
}
