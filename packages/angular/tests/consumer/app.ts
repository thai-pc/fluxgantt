// Ahead-of-time compile of a strict consumer against the BUILT package (`pnpm typecheck`): every
// input binding and output payload type must resolve from the published declarations.
import { Component } from '@angular/core';
import { FluxGantt } from '@fluxgantt/angular';
import type { FluxGanttInstance, TaskInput, TaskMovedEvent } from '@fluxgantt/angular';
import { FluxGanttGrid } from '@fluxgantt/angular/grid';
import type { ColumnResizedPayload, GridColumnInput } from '@fluxgantt/angular/grid';
import { FluxGanttGridEditing } from '@fluxgantt/angular/grid-editing';
import type {
  CellEditRequestedPayload,
  FluxGanttGridEditingInstance,
} from '@fluxgantt/angular/grid-editing';

@Component({
  selector: 'app-root',
  imports: [FluxGantt, FluxGanttGrid, FluxGanttGridEditing],
  template: `
    <fg-gantt
      readOnly
      viewMode="week"
      [tasks]="tasks"
      [theme]="'auto'"
      [onTaskChange]="changed"
      (taskMoved)="moved($event)"
      (ready)="ready($event)"
    />
    <fg-gantt-grid
      [tasks]="tasks"
      [gridColumns]="columns"
      [gridOptions]="{ resizable: false }"
      (columnResized)="resized($event)"
    />
    <fg-gantt-grid-editing
      #editor="fgGanttGridEditing"
      [gridEditing]="{ commitOnBlur: false }"
      (cellEditRequested)="requested($event)"
      (ready)="editorReady($event)"
    />
    <button (click)="editor.instance()?.cancelCellEdit()">Cancel</button>
  `,
})
export class App {
  readonly tasks: TaskInput[] = [];
  readonly columns: GridColumnInput[] = [{ id: 'name' }];
  readonly changed = (): void => {};
  moved(_event: TaskMovedEvent): void {}
  ready(_instance: FluxGanttInstance): void {}
  resized(_payload: ColumnResizedPayload): void {}
  requested(_payload: CellEditRequestedPayload): void {}
  editorReady(_instance: FluxGanttGridEditingInstance): void {}
}
