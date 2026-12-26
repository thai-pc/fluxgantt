// Keep the dataset in sync with examples/plain-html-demo/src/main.ts.
import { Component } from '@angular/core';
import { FluxGantt, type DependencyInput, type TaskInput, type TaskMovedEvent } from '@fluxgantt/angular';
import { toTaskId } from '@fluxgantt/core';

@Component({
  selector: 'app-root',
  imports: [FluxGantt],
  template: `
    <main style="max-width: 960px; margin: 0 auto; padding: 2rem 1.5rem; font-family: Inter, system-ui, sans-serif">
      <h1 style="font-size: 1.25rem">
        FluxGantt — <code style="color: #6366f1">&#64;fluxgantt/angular</code>
      </h1>
      <p style="color: #71717a; font-size: 0.9rem">
        Drag a task bar to move it, drag an edge to resize, drag a link handle to connect two
        tasks. The critical path is outlined in dashed red.
      </p>
      <fg-gantt
        [tasks]="tasks"
        [dependencies]="dependencies"
        (taskMoved)="onTaskMoved($event)"
        style="display: block; height: 420px; overflow: auto; border: 1px solid #e5e7eb; border-radius: 8px; background: #fff"
      />
    </main>
  `,
})
export class App {
  readonly tasks: TaskInput[] = [
    { id: toTaskId('design'), name: 'Design', start: '2026-08-03', end: '2026-08-05', progress: 1, type: 'task' },
    { id: toTaskId('build'), name: 'Build', start: '2026-08-05', end: '2026-08-10', progress: 0.6, type: 'task' },
    { id: toTaskId('review'), name: 'Review', start: '2026-08-10', end: '2026-08-12', progress: 0, type: 'task' },
    { id: toTaskId('launch'), name: 'Launch', start: '2026-08-12', end: '2026-08-12', progress: 0, type: 'milestone' },
    { id: toTaskId('docs-task'), name: 'Write docs', start: '2026-08-06', end: '2026-08-11', progress: 0.2, type: 'task' },
  ];

  readonly dependencies: DependencyInput[] = [
    { from: toTaskId('design'), to: toTaskId('build'), type: 'FS' },
    { from: toTaskId('build'), to: toTaskId('review'), type: 'FS' },
  ];

  onTaskMoved({ task, prevStart }: TaskMovedEvent): void {
    console.log(`${task.name} moved from ${String(prevStart)}`);
  }
}
