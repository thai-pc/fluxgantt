// `<fg-gantt>`: config passthrough, outputs, lifecycle and the dev warnings.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Component, ErrorHandler, reflectComponentType, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { toTaskId } from '@fluxgantt/core';
import type { GanttConfig, Task, TaskContextRequestedPayload } from '@fluxgantt/core';
import { FluxGantt } from '@fluxgantt/angular';
import type { FluxGanttInstance, TaskMovedEvent } from '@fluxgantt/angular';
import { CONFIG_DISPOSITION } from '../../src/lib/gantt-config';
import { render, settle, taskInput } from './helpers';

const a = toTaskId('a');
const b = toTaskId('b');

@Component({
  imports: [FluxGantt],
  template: `
    @if (shown()) {
      <fg-gantt
        class="mine"
        [tasks]="tasks()"
        [theme]="theme()"
        [viewMode]="viewMode()"
        [onTaskChange]="onTaskChange()"
        (ready)="readyWith.push($event)"
        (taskAdded)="log('added', $event)"
        (taskUpdated)="log('updated', $event)"
        (taskMoved)="moved($event)"
        (taskResized)="log('resized', $event)"
        (taskProgressed)="log('progressed', $event)"
        (taskRemoved)="log('removed', $event)"
        (dependencyAdded)="log('dep+', $event)"
        (dependencyRemoved)="log('dep-', $event)"
        (criticalPathComputed)="log('cpm', $event)"
        (taskActivated)="log('activated', $event)"
        (taskContextRequested)="context($event)"
      />
    }
  `,
})
class Host {
  readonly gantt = viewChild(FluxGantt);
  readonly shown = signal(true);
  readonly tasks = signal([taskInput('a')]);
  readonly theme = signal<'light' | 'dark' | undefined>(undefined);
  readonly viewMode = signal<'week' | 'month'>('week');
  readonly onTaskChange = signal<GanttConfig['onTaskChange']>(undefined);
  readonly events: [string, unknown][] = [];
  readonly readyWith: FluxGanttInstance[] = [];
  veto = false;
  log(name: string, value: unknown): void {
    this.events.push([name, value]);
  }
  moved(event: TaskMovedEvent): void {
    this.log('moved', event);
  }
  context(payload: TaskContextRequestedPayload): void {
    if (this.veto) payload.preventDefault();
    this.log('context', payload);
  }
}

async function setup() {
  const fixture = await render(Host);
  const host = fixture.componentInstance;
  const element = (fixture.nativeElement as HTMLElement).querySelector('fg-gantt') as HTMLElement;
  return { fixture, host, element, gantt: host.gantt()!.instance()! };
}
const of = (host: Host, name: string): unknown[] =>
  host.events.filter(([n]) => n === name).map(([, v]) => v);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('<fg-gantt>', () => {
  it('mounts into its host element and keeps host classes', async () => {
    const { element } = await setup();
    expect(element.classList).toContain('fg-gantt');
    expect(element.classList).toContain('mine');
    expect(element.querySelector('.fg-timeline')).not.toBeNull();
    expect(element.querySelectorAll('.fg-task')).toHaveLength(1);
  });

  it('emits ready after mount, and the initial critical path before it could be missed', async () => {
    const { host, gantt } = await setup();
    expect(host.readyWith).toEqual([gantt]);
    expect(of(host, 'cpm')[0]).toEqual([a]);
  });

  it('bridges every store event to an output', async () => {
    const { host, gantt } = await setup();
    const before = gantt.getTask(a)!;
    const added = gantt.addTask(taskInput('b'));
    const moved = gantt.moveTask(a, '2026-01-06T09:00');
    gantt.resizeTask(a, 16);
    gantt.setProgress(a, 0.5);
    const dep = gantt.linkTasks(a, b);
    gantt.unlinkTasks(a, b);
    gantt.removeTask(b);
    expect(of(host, 'added')).toEqual([added]);
    expect(of(host, 'moved')).toEqual([{ task: moved, prevStart: before.start }]);
    expect(of(host, 'resized')[0]).toMatchObject({
      prevDuration: before.duration ?? expect.any(Number),
    });
    expect(of(host, 'progressed')[0]).toMatchObject({ prevProgress: 0 });
    expect(of(host, 'updated').length).toBeGreaterThanOrEqual(3);
    expect(of(host, 'dep+')).toEqual([dep]);
    expect(of(host, 'dep-')).toEqual([dep.id]);
    expect(of(host, 'removed')).toEqual([b]);
  });

  it('bridges activation and a synchronous context-menu veto', async () => {
    const { host, element } = await setup();
    const bar = element.querySelector('.fg-task__bar')!;
    bar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 5, clientY: 6 }));
    expect(of(host, 'activated')[0]).toMatchObject({ taskId: 'a', part: 'bar', source: 'pointer' });
    const fire = (): boolean =>
      bar.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(fire()).toBe(true);
    host.veto = true;
    expect(fire()).toBe(false);
    expect(of(host, 'context')).toHaveLength(2);
  });

  it('on destroy unmounts and unsubscribes, without destroying the instance', async () => {
    const { fixture, host, gantt, element } = await setup();
    host.shown.set(false);
    await settle(fixture);
    expect(element.querySelector('.fg-timeline')).toBeNull();
    const count = host.events.length;
    expect(() => gantt.addTask(taskInput('z'))).not.toThrow();
    expect(host.events).toHaveLength(count);
    const container = document.body.appendChild(document.createElement('div'));
    gantt.mount(container);
    expect(container.querySelector('.fg-timeline')).not.toBeNull();
    gantt.unmount();
    container.remove();
  });

  it('applies a theme change in place and drops it on a destroyed instance', async () => {
    const { fixture, host, gantt } = await setup();
    expect(gantt.getTheme()).toBe('light');
    host.theme.set('dark');
    await settle(fixture);
    expect(gantt.getTheme()).toBe('dark');
    gantt.destroy();
    host.theme.set('light');
    await expect(settle(fixture)).resolves.toBeUndefined();
  });

  it('calls the latest onTaskChange', async () => {
    const { fixture, host, gantt } = await setup();
    const first = vi.fn<(t: Task, p: Task) => void>();
    const second = vi.fn<(t: Task, p: Task) => void>();
    host.onTaskChange.set(first);
    await settle(fixture);
    gantt.setProgress(a, 0.2);
    host.onTaskChange.set(second);
    await settle(fixture);
    gantt.setProgress(a, 0.4);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('treats construction-only inputs as read once', async () => {
    const { fixture, host, element } = await setup();
    const before = element.querySelector('.fg-timeline')!.outerHTML;
    host.viewMode.set('month');
    await settle(fixture);
    expect(element.querySelector('.fg-timeline')!.outerHTML).toBe(before);
  });

  it('warns once per new `tasks` identity, and not otherwise', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fixture, host } = await setup();
    expect(warn).not.toHaveBeenCalled();
    host.tasks.set([taskInput('a')]);
    await settle(fixture);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('`tasks` changed identity');
  });

  it('declares one input per GanttConfig field and one output per bridged event (drift guard)', () => {
    const mirror = reflectComponentType(FluxGantt)!;
    expect(mirror.inputs.map((i) => i.templateName).sort()).toEqual(
      Object.keys(CONFIG_DISPOSITION).sort(),
    );
    expect(mirror.outputs.map((o) => o.templateName).sort()).toEqual(
      [
        'ready',
        'taskAdded',
        'taskUpdated',
        'taskMoved',
        'taskResized',
        'taskProgressed',
        'taskRemoved',
        'dependencyAdded',
        'dependencyRemoved',
        'criticalPathComputed',
        'taskActivated',
        'taskContextRequested',
      ].sort(),
    );
  });
});

describe('<fg-gantt> config', () => {
  it('forwards inputs and accepts boolean attributes; the attribute selector uses your element', async () => {
    @Component({
      imports: [FluxGantt],
      template: `<section
        fgGantt
        readOnly
        ariaLabel="Plan"
        [enableDependencyDrag]="false"
        [tasks]="tasks"
      ></section>`,
    })
    class AttributeHost {
      readonly tasks = [taskInput('a')];
      readonly gantt = viewChild.required(FluxGantt);
    }
    const fixture = await render(AttributeHost);
    const section = (fixture.nativeElement as HTMLElement).querySelector('section')!;
    expect(fixture.componentInstance.gantt().readOnly()).toBe(true);
    expect(section.querySelector('svg')!.getAttribute('aria-label')).toBe('Plan');
    expect(section.querySelectorAll('.fg-task__link-handle')).toHaveLength(0);
  });

  it('reports an invalid initial config with context', async () => {
    const errors: unknown[] = [];
    TestBed.configureTestingModule({
      rethrowApplicationErrors: false,
      providers: [
        { provide: ErrorHandler, useValue: { handleError: (e: unknown) => errors.push(e) } },
      ],
    });
    @Component({ imports: [FluxGantt], template: `<fg-gantt [tasks]="tasks" />` })
    class Duplicate {
      readonly tasks = [taskInput('a'), taskInput('a')];
    }
    try {
      await render(Duplicate);
    } catch (error) {
      errors.push(error);
    }
    expect(String(errors[0])).toContain(
      '[@fluxgantt/angular] invalid initial config passed to <fg-gantt>',
    );
  });
});
