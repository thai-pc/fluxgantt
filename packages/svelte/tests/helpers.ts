import { toTaskId } from '@fluxgantt/core';
import type { TaskInput } from '@fluxgantt/core';

export function taskInput(id: string, extra: Partial<TaskInput> = {}): TaskInput {
  return {
    id: toTaskId(id),
    name: id,
    start: '2026-01-05T09:00',
    end: '2026-01-06T09:00',
    progress: 0,
    type: 'task',
    ...extra,
  };
}

export const headers = (root: Element): string[] =>
  Array.from(root.querySelectorAll('[role="columnheader"]'))
    .map((e) => e.textContent ?? '')
    .filter((v, i, all) => all.indexOf(v) === i);

export const until = async (check: () => boolean): Promise<void> => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 5));
  if (!check()) throw new Error('condition not met in time');
};
