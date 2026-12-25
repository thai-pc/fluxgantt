// History replay removes only the task it names, and puts restored entries back where they were.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createGantt } from '../../src/gantt.js';
import { DependencyStore } from '../../src/store/dependency-store.js';
import { TaskStore, type TaskInput } from '../../src/store/task-store.js';
import { computed, signal } from '../../src/signals.js';
import { toTaskId } from '../../src/types.js';

const t = (id: string, parent?: string): TaskInput => ({
  id: toTaskId(id),
  name: id,
  start: '2026-01-05T09:00',
  end: '2026-01-05T17:00',
  progress: 0,
  type: 'task',
  ...(parent === undefined ? {} : { parent: toTaskId(parent) }),
});
const ids = (list: readonly { id: string }[]) => list.map((x) => x.id);

describe('undo of addTask that adopted a dangling child', () => {
  const setup = () => {
    const gantt = createGantt({
      tasks: [t('c', 'p'), t('d')],
      dependencies: [{ from: toTaskId('c'), to: toTaskId('d'), type: 'FS' }],
    });
    gantt.addTask(t('p'));
    return gantt;
  };

  it('removes only the added task', () => {
    const gantt = setup();
    const removed: string[] = [];
    gantt.on('task:removed', (id) => removed.push(id));
    gantt.undo();
    expect(ids(gantt.getTasks())).toEqual(['c', 'd']);
    expect(removed).toEqual(['p']);
    expect(() => gantt.computeCriticalPath()).not.toThrow();
  });

  it('redo restores the hierarchy', () => {
    const gantt = setup();
    gantt.undo();
    gantt.redo();
    expect(ids(gantt.getTasks())).toEqual(['c', 'd', 'p']);
    expect(() => gantt.computeCriticalPath()).not.toThrow();
    gantt.removeTask(toTaskId('p'));
    expect(ids(gantt.getTasks())).toEqual(['d']); // c is still p's child
  });
});

describe('undo restores the original order', () => {
  it('of tasks, including a removed subtree', () => {
    const gantt = createGantt({ tasks: [t('a'), t('b'), t('b1', 'b'), t('c'), t('b2', 'b')] });
    const before = ids(gantt.getTasks());
    gantt.removeTask(toTaskId('b'));
    gantt.addTask(t('z'));
    gantt.undo();
    gantt.undo();
    expect(ids(gantt.getTasks())).toEqual(before);
    gantt.redo();
    gantt.undo();
    expect(ids(gantt.getTasks())).toEqual(before);
  });

  it('of roots() and children()', () => {
    const store = new TaskStore([t('a'), t('b'), t('c')].map((x) => ({ ...x }) as never));
    const a = store.get(toTaskId('a'))!;
    store.remove(a.id);
    store.restore(a);
    expect(ids(store.roots())).toEqual(['a', 'b', 'c']);
  });

  it('gives a task re-added by the host a new position', () => {
    const store = new TaskStore();
    store.add(t('a'));
    store.add(t('b'));
    store.remove(toTaskId('a'));
    store.add(t('a'));
    expect(ids(store.all())).toEqual(['b', 'a']);
  });

  it('of dependencies: all(), predecessors(), successors()', () => {
    const gantt = createGantt({ tasks: [t('a'), t('b'), t('c'), t('d')] });
    for (const [f, to] of [['a', 'b'], ['a', 'c'], ['a', 'd'], ['b', 'd'], ['c', 'd']] as const)
      gantt.linkTasks(toTaskId(f), toTaskId(to));
    const before = gantt.getDependencies();
    gantt.unlinkTasks(toTaskId('a'), toTaskId('b'));
    gantt.undo();
    expect(gantt.getDependencies()).toEqual(before);
    gantt.removeTask(toTaskId('a'));
    gantt.undo();
    expect(gantt.getDependencies()).toEqual(before);

    const store = new DependencyStore(before);
    const first = store.all()[0]!;
    store.remove(first.id);
    store.restore(first);
    expect(store.successors(first.from).map((d) => d.to)).toEqual(['b', 'c', 'd']);
    store.remove(store.predecessors(toTaskId('d'))[0]!.id);
    expect(store.predecessors(toTaskId('d')).map((d) => d.from)).toEqual(['b', 'c']);
  });

  it('property: any run of edits undone step by step walks back through the same orders', () => {
    const op = fc.record({ remove: fc.boolean(), id: fc.nat(5), parent: fc.option(fc.nat(5)) });
    fc.assert(
      fc.property(fc.array(op, { maxLength: 30 }), (ops) => {
        const gantt = createGantt({});
        const snapshot = () => gantt.getTasks().map((x) => `${x.id}<${x.parent}`);
        const states = [snapshot()];
        for (const o of ops) {
          const id = toTaskId(`t${o.id}`);
          if (o.remove) {
            if (!gantt.getTask(id)) continue;
            gantt.removeTask(id);
          } else {
            try {
              gantt.addTask(t(id, o.parent === null ? undefined : `t${o.parent}`));
            } catch {
              continue; // taken id or parent cycle
            }
          }
          states.push(snapshot());
        }
        for (let i = states.length - 2; i >= 0; i--) {
          gantt.undo();
          expect(snapshot()).toEqual(states[i]);
        }
        for (let i = 1; i < states.length; i++) {
          gantt.redo();
          expect(snapshot()).toEqual(states[i]);
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('computed() first read through peek()', () => {
  it('still follows its dependencies', () => {
    const n = signal(1);
    const double = computed(() => n.value * 2);
    expect(double.peek()).toBe(2);
    n.value = 5;
    expect(double.peek()).toBe(10);
    expect(double.value).toBe(10);
  });
});
