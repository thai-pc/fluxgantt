import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ɵFluxGanttBase } from './gantt-base';

/**
 * The Gantt chart. The host element is the chart container: size it with ordinary CSS. The
 * attribute form (`<div fgGantt>`) uses your own element.
 */
@Component({
  selector: 'fg-gantt, [fgGantt]',
  exportAs: 'fgGantt',
  template: '',
  styles: ':host { display: block; }',
  host: { class: 'fg-gantt' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FluxGantt extends ɵFluxGanttBase {}
