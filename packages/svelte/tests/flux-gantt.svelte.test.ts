import { render, cleanup } from '@testing-library/svelte';
import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CALENDAR, computeRollup, toTaskId } from '@fluxgantt/core';
import type * as CoreModule from '@fluxgantt/core';
import type { GanttConfig } from '@fluxgantt/core';
import FluxGantt from '../src/FluxGantt.svelte';
import { CONFIG_DISPOSITION } from '../src/gantt-config.js';
import type { FluxGanttProps, FluxGanttRef } from '../src/types.js';
import AttachHarness from './AttachHarness.svelte';
import { taskInput } from './helpers.js';

vi.mock('@fluxgantt/core', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreModule>();
  return { ...actual, createGantt: vi.fn(actual.createGantt) };
});

const a = toTaskId('a');
const b = toTaskId('b');

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function mountChart(props: FluxGanttProps = { tasks: [taskInput('a')] }) {
  const r = render(FluxGantt, { props });
  flushSync();
  const root = r.container.querySelector('.fg-gantt') as HTMLElement;
  return { ...r, root, instance: r.component.instance };
}

const lastConfig = async (): Promise<Record<string, unknown>> => {
  const { createGantt } = await import('@fluxgantt/core');
  return vi.mocked(createGantt).mock.lastCall![0] as unknown as Record<string, unknown>;
};

describe('<FluxGantt> lifecycle', () => {
  it('mounts the SVG timeline and exposes the full instance through bind:this', () => {
    const { root, instance } = mountChart();
    expect(root.querySelector('.fg-timeline')).not.toBeNull();
    expect(root.querySelectorAll('.fg-task')).toHaveLength(1);
    for (const m of ['addTask', 'mount', 'scrollToTask', 'setTheme'] as const) {
      expect(typeof instance[m]).toBe('function');
    }
  });

  it('unmounts without destroying and stops calling callbacks', () => {
    const onTaskAdded = vi.fn();
    const { root, instance, unmount } = mountChart({ tasks: [], onTaskAdded });
    instance.addTask(taskInput('a'));
    expect(onTaskAdded).toHaveBeenCalledTimes(1);
    unmount();
    expect(root.querySelector('.fg-timeline')).toBeNull();
    instance.addTask(taskInput('b'));
    expect(onTaskAdded).toHaveBeenCalledTimes(1);
    const host = document.createElement('div');
    instance.mount(host);
    expect(host.querySelector('.fg-timeline')).not.toBeNull();
    instance.unmount();
  });

  it('wraps an invalid initial config with context', () => {
    expect(() => mountChart({ tasks: [taskInput('a'), taskInput('a')] })).toThrow(
      /\[@fluxgantt\/svelte\] invalid initial config passed to createFluxGantt\/<FluxGantt>/,
    );
  });
});

describe('<FluxGantt> callbacks', () => {
  it('forwards every event with the core payloads', () => {
    const spies = {
      onTaskAdded: vi.fn(),
      onTaskUpdated: vi.fn(),
      onTaskMoved: vi.fn(),
      onTaskResized: vi.fn(),
      onTaskProgressed: vi.fn(),
      onTaskRemoved: vi.fn(),
      onDependencyAdded: vi.fn(),
      onDependencyRemoved: vi.fn(),
      onCriticalPathComputed: vi.fn(),
      onTaskChange: vi.fn(),
    };
    const { instance } = mountChart({ tasks: [taskInput('a')], ...spies });
    // The mount-time emit is delivered: subscriptions precede `mount()`.
    expect(spies.onCriticalPathComputed).toHaveBeenCalledWith([a]);
    const added = instance.addTask(taskInput('b'));
    expect(spies.onTaskAdded).toHaveBeenCalledWith(added);
    const moved = instance.moveTask(a, '2026-01-06T09:00');
    expect(spies.onTaskMoved).toHaveBeenCalledWith(moved, expect.anything());
    instance.resizeTask(a, 16);
    expect(spies.onTaskResized).toHaveBeenCalledTimes(1);
    instance.setProgress(a, 0.5);
    expect(spies.onTaskProgressed).toHaveBeenCalledWith(expect.anything(), 0);
    expect(spies.onTaskUpdated).toHaveBeenCalled();
    expect(spies.onTaskChange).toHaveBeenCalled();
    const dep = instance.linkTasks(a, b);
    expect(spies.onDependencyAdded).toHaveBeenCalledWith(dep);
    instance.unlinkTasks(a, b);
    expect(spies.onDependencyRemoved).toHaveBeenCalledWith(dep.id);
    instance.removeTask(b);
    expect(spies.onTaskRemoved).toHaveBeenCalledWith(b);
  });

  it('forwards task-activated from a double-click and follows a replaced handler', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const tasks = [taskInput('a')];
    const { root, rerender } = mountChart({ tasks, onTaskActivated: first });
    const dblclick = () =>
      root.querySelector('.fg-task')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    dblclick();
    await rerender({ tasks, onTaskActivated: second });
    dblclick();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('<FluxGantt> config', () => {
  const FULL: Required<GanttConfig> = {
    tasks: [taskInput('a')],
    dependencies: [],
    calendar: DEFAULT_CALENDAR,
    viewMode: 'month',
    density: 'compact',
    locale: 'fr',
    ariaLabel: 'My plan',
    messages: { taskLabel: () => 'x' },
    rtl: true,
    theme: 'dark',
    canvasViewportHeight: 321,
    readOnly: true,
    enableDependencyDrag: false,
    enableCriticalPath: false,
    schedulingMode: 'auto',
    historyLimit: 7,
    initialCollapsed: [],
    rollup: computeRollup,
    onTaskChange: () => {},
  };

  it('forwards every key of GanttConfig and leaks none of them onto the root', async () => {
    const { root } = mountChart({ ...FULL, onTaskAdded: () => {} });
    expect(Object.keys(CONFIG_DISPOSITION).sort()).toEqual(Object.keys(FULL).sort());
    const config = await lastConfig();
    const source = FULL as unknown as Record<string, unknown>;
    for (const [key, disposition] of Object.entries(CONFIG_DISPOSITION)) {
      if (disposition === 'forwarded') expect(config[key], key).toBe(source[key]);
    }
    expect(config['theme']).toBe('light');
    for (const attr of ['arialabel', 'rollup', 'messages', 'theme', 'historylimit', 'locale']) {
      expect(root.hasAttribute(attr), attr).toBe(false);
    }
    expect(root.getAttribute('dir')).toBe('rtl');
    expect(root.querySelector('svg')?.getAttribute('aria-label')).toBe('My plan');
  });

  it('omits unset keys, except the theme default', async () => {
    mountChart();
    expect(Object.keys(await lastConfig()).sort()).toEqual(['onTaskChange', 'tasks', 'theme']);
  });

  it('accepts a deep $state proxy as tasks', () => {
    const tasks = $state([taskInput('a', { meta: { owner: 'Ann' } })]);
    const { instance } = mountChart({ tasks });
    instance.updateTask(a, { name: 'renamed' });
    expect(instance.getTask(a)?.name).toBe('renamed');
  });

  it('warns once when tasks / dependencies change identity, and ignores the change', async () => {
    const tasks = [taskInput('a')];
    const dependencies: [] = [];
    const { instance, rerender } = mountChart({ tasks, dependencies });
    await rerender({ tasks, dependencies });
    expect(warn).not.toHaveBeenCalled();
    await rerender({ tasks: [], dependencies: [] });
    await rerender({ tasks: [], dependencies: [] });
    const messages = warn.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(messages.filter((m: string) => m.includes('`tasks` changed identity'))).toHaveLength(1);
    expect(
      messages.filter((m: string) => m.includes('`dependencies` changed identity')),
    ).toHaveLength(1);
    expect(instance.getTask(a)).toBeDefined();
  });
});

describe('<FluxGantt> theme, class and style', () => {
  const bg = (el: HTMLElement) => el.style.getPropertyValue('--fg-bg');

  it('is light by default, follows the theme prop and never remounts for it', async () => {
    const tasks = [taskInput('a')];
    const { root, rerender } = mountChart({ tasks });
    const svg = root.querySelector('.fg-timeline');
    expect(bg(root)).toBe('');
    await rerender({ tasks, theme: 'dark' });
    expect(bg(root)).not.toBe('');
    await rerender({ tasks, theme: 'light' });
    expect(bg(root)).toBe('');
    expect(root.querySelector('.fg-timeline')).toBe(svg);
  });

  it('applies the theme prop at mount and drops a change after destroy()', async () => {
    const tasks = [taskInput('a')];
    const { root, instance, rerender } = mountChart({ tasks, theme: 'dark' });
    expect(bg(root)).not.toBe('');
    instance.destroy();
    await expect(rerender({ tasks, theme: 'light' })).resolves.not.toThrow();
  });

  it('passes div attributes through and keeps what core set when class or style change', async () => {
    const tasks = [taskInput('a')];
    const { root, rerender } = mountChart({
      tasks,
      theme: 'dark',
      class: 'mine',
      style: 'height: 420px; --host: 1',
      id: 'chart',
    });
    const dark = bg(root);
    expect(root.id).toBe('chart');
    expect(root.className).toBe('fg-gantt mine');
    await rerender({ tasks, theme: 'dark', class: 'other', style: 'height: 300px' });
    expect(root.className).toBe('fg-gantt other');
    expect(root.style.height).toBe('300px');
    expect(root.style.getPropertyValue('--host')).toBe('');
    expect(bg(root)).toBe(dark);
  });
});

describe('createFluxGantt + {@attach}', () => {
  it('mounts on attach, unmounts on detach and resubscribes on re-attach', async () => {
    const onTaskAdded = vi.fn();
    let instance!: FluxGanttRef;
    const config = { tasks: [taskInput('a')], onTaskAdded };
    const r = render(AttachHarness, { props: { config, onready: (g) => (instance = g) } });
    flushSync();
    const host = () => r.queryByTestId('host');
    expect(host()?.querySelector('.fg-timeline')).not.toBeNull();
    await r.rerender({ show: false });
    await tick();
    expect(host()).toBeNull();
    instance.addTask(taskInput('b'));
    expect(onTaskAdded).not.toHaveBeenCalled();
    await r.rerender({ show: true });
    flushSync();
    expect(host()?.querySelectorAll('.fg-task')).toHaveLength(2);
    instance.addTask(taskInput('c'));
    expect(onTaskAdded).toHaveBeenCalledTimes(1);
  });

  it('does not remount when a callback touches reactive state during mount', () => {
    const seen = $state<string[]>([]);
    let calls = 0;
    const config = {
      tasks: [taskInput('a')],
      onCriticalPathComputed: () => {
        calls++;
        seen.push(String(seen.length));
      },
    };
    render(AttachHarness, { props: { config, onready: () => {} } });
    flushSync();
    expect(calls).toBe(1);
  });
});
