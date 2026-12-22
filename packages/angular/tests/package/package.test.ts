// Smoke test of the published artifact: partial-Ivy FESM, linked at runtime.
import { describe, it, expect } from 'vitest';
import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FluxGantt } from '@fluxgantt/angular';
import { FluxGanttGrid } from '@fluxgantt/angular/grid';
import { FluxGanttGridEditing } from '@fluxgantt/angular/grid-editing';

@Component({
  imports: [FluxGantt, FluxGanttGrid, FluxGanttGridEditing],
  template: `
    <fg-gantt [tasks]="tasks" (taskAdded)="added = added + 1" />
    <fg-gantt-grid [tasks]="tasks" />
    <fg-gantt-grid-editing [tasks]="tasks" />
  `,
})
class Host {
  readonly tasks = [
    {
      id: 'a' as never,
      name: 'a',
      start: '2026-01-05',
      end: '2026-01-06',
      progress: 0,
      type: 'task' as const,
    },
  ];
  readonly gantt = viewChild.required(FluxGantt);
  readonly editing = viewChild.required(FluxGanttGridEditing);
  added = 0;
}

describe('built package', () => {
  it('mounts all three components and binds inputs and outputs', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.fg-timeline')).toHaveLength(3);
    fixture.componentInstance
      .gantt()
      .instance()!
      .duplicateTask('a' as never);
    expect(fixture.componentInstance.added).toBe(1);
    expect(fixture.componentInstance.editing().instance()!.isEditingCell()).toBe(false);
    fixture.destroy();
    expect(root.querySelectorAll('.fg-timeline')).toHaveLength(0);
  });
});
