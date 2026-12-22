// `injectFluxGantt`, and where code runs relative to Angular's zone.
import 'zone.js';
import { describe, it, expect } from 'vitest';
import type { ElementRef } from '@angular/core';
import { Component, NgZone, provideZoneChangeDetection, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { toTaskId } from '@fluxgantt/core';
import { FluxGantt, injectFluxGantt } from '@fluxgantt/angular';
import { render, settle, taskInput } from './helpers';

@Component({
  template: `
    @if (shown()) {
      <div #chart></div>
    }
  `,
})
class OwnContainer {
  readonly shown = signal(true);
  readonly theme = signal<'light' | 'dark'>('light');
  readonly chart = viewChild<ElementRef<HTMLElement>>('chart');
  // A stable array: a literal inside the getter would be a new identity on every theme change.
  readonly tasks = [taskInput('a')];
  readonly gantt = injectFluxGantt(this.chart, () => ({
    tasks: this.tasks,
    theme: this.theme(),
  }));
}

describe('injectFluxGantt', () => {
  it('creates, mounts, follows the container and the theme', async () => {
    const fixture = await render(OwnContainer);
    const host = fixture.componentInstance;
    const root = fixture.nativeElement as HTMLElement;
    await settle(fixture);
    const instance = host.gantt.instance()!;
    expect(root.querySelectorAll('.fg-task')).toHaveLength(1);

    host.theme.set('dark');
    await settle(fixture);
    expect(instance.getTheme()).toBe('dark');

    host.shown.set(false);
    await settle(fixture);
    expect(root.querySelector('.fg-timeline')).toBeNull();
    host.shown.set(true);
    await settle(fixture);
    expect(root.querySelector('.fg-timeline')).not.toBeNull();
    expect(host.gantt.instance()).toBe(instance);
    fixture.destroy();
  });
});

describe('zone behaviour', () => {
  it('runs core DOM listeners outside the zone and outputs inside it', async () => {
    TestBed.configureTestingModule({ providers: [provideZoneChangeDetection()] });
    const seen: [string, boolean][] = [];
    @Component({
      imports: [FluxGantt],
      template: `
        <fg-gantt [tasks]="tasks" (taskActivated)="note('output')" (ready)="note('ready')" />
        <p>{{ count }}</p>
      `,
    })
    class Host {
      readonly tasks = [taskInput('a')];
      readonly gantt = viewChild.required(FluxGantt);
      count = 0;
      note(name: string): void {
        this.count++;
        seen.push([name, NgZone.isInAngularZone()]);
      }
    }
    const fixture = TestBed.createComponent(Host);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const instance = fixture.componentInstance.gantt().instance()!;
    instance.on('task:activated', () => seen.push(['core', NgZone.isInAngularZone()]));
    root
      .querySelector('.fg-task__bar')!
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await fixture.whenStable();
    expect(seen).toEqual([
      ['ready', true],
      ['output', true],
      ['core', false],
    ]);
    // A plain (non-signal) field written by an output handler still reaches the view.
    expect(root.querySelector('p')!.textContent).toBe('2');
    instance.moveTask(toTaskId('a'), '2026-01-06T09:00');
    fixture.destroy();
  });
});
