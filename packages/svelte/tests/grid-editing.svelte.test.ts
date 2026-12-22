import { render, cleanup } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toTaskId } from '@fluxgantt/core';
import FluxGanttGridEditing from '../src/FluxGanttGridEditing.svelte';
import type { FluxGanttGridEditingProps } from '../src/grid-editing-plugin.svelte.js';
import { taskInput, until } from './helpers.js';

const a = toTaskId('a');
const TASKS = [taskInput('a'), taskInput('b')];

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mountEditing(extra: Partial<FluxGanttGridEditingProps> = {}) {
  const props: FluxGanttGridEditingProps = { tasks: TASKS, ...extra };
  const r = render(FluxGanttGridEditing, { props });
  flushSync();
  const root = r.container.querySelector('.fg-gantt') as HTMLElement;
  const editor = () => root.querySelector<HTMLInputElement>('input, textarea');
  return { ...r, root, instance: r.component.instance, props, editor };
}

describe('<FluxGanttGridEditing>', () => {
  it('composes grid and editing, and opens / cancels the built-in editor', async () => {
    const { instance, editor } = mountEditing();
    expect(instance.getGridColumns().length).toBeGreaterThan(0);
    expect(instance.startCellEdit(a, 'name')).toBe(true);
    await until(() => instance.isEditingCell());
    expect(editor()).not.toBeNull();
    instance.cancelCellEdit();
    expect(editor()).toBeNull();
  });

  it('lets onCellEditRequested veto the built-in editor', async () => {
    const onCellEditRequested = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    const { instance, editor } = mountEditing({ onCellEditRequested });
    instance.startCellEdit(a, 'name');
    await until(() => onCellEditRequested.mock.calls.length === 1);
    expect(editor()).toBeNull();
  });

  it('commits as an ordinary task-updated; isEditable follows the latest prop', async () => {
    const onTaskUpdated = vi.fn();
    const beforeCommit = vi.fn(() => undefined);
    const { instance, editor, props, rerender } = mountEditing({
      onTaskUpdated,
      gridEditing: { beforeCommit, isEditable: () => true },
    });
    instance.startCellEdit(a, 'name');
    await until(() => instance.isEditingCell());
    const input = editor()!;
    input.value = 'renamed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until(() => instance.getTask(a)!.name === 'renamed');
    expect(beforeCommit).toHaveBeenCalled();
    expect(onTaskUpdated).toHaveBeenCalled();
    await rerender({ ...props, gridEditing: { beforeCommit, isEditable: () => false } });
    expect(instance.startCellEdit(a, 'name')).toBe(false);
  });

  it('holds a gridColumns re-apply back while a cell is being edited', async () => {
    const { instance, editor, props, rerender } = mountEditing({ gridColumns: [{ id: 'name' }] });
    instance.startCellEdit(a, 'name');
    await until(() => instance.isEditingCell());
    await rerender({ ...props, gridColumns: [{ id: 'name', header: 'Task' }] });
    expect(editor()).not.toBeNull();
    instance.cancelCellEdit();
    await until(() => instance.getGridColumns()[0]!.header === 'Task');
  });

  it('warns once when a construction-time editing option changes', async () => {
    const { props, rerender } = mountEditing({ gridEditing: { commitOnBlur: true } });
    await rerender({ ...props, gridEditing: { commitOnBlur: false } });
    await rerender({ ...props, gridEditing: { commitOnBlur: true } });
    await rerender({ ...props, gridEditing: { commitOnBlur: false } });
    const messages = warn.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(messages.filter((m: string) => m.includes('gridEditing:'))).toHaveLength(1);
  });
});
