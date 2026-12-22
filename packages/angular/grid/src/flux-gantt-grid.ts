import { ChangeDetectionStrategy, Component, Directive, input, output } from '@angular/core';
import type { ElementRef, Signal } from '@angular/core';
import { ɵFluxGanttBase, ɵinjectGantt } from '@fluxgantt/angular';
import type { UseFluxGanttConfig, ɵGanttPlugin } from '@fluxgantt/angular';
import type { ColumnResizedPayload, UnsubscribeFn } from '@fluxgantt/core';
import type { GridColumnInput } from '@fluxgantt/core/grid';
import { ɵgridPlugin } from './grid-plugin';
import type { FluxGanttGridInstance, UseFluxGanttGridConfig } from './grid-plugin';

/** Grid inputs and output shared with `<fg-gantt-grid-editing>`. */
@Directive()
export abstract class ɵFluxGanttGridBase<
  I extends FluxGanttGridInstance = FluxGanttGridInstance,
> extends ɵFluxGanttBase<I> {
  readonly gridColumns = input<readonly GridColumnInput[]>();
  readonly gridOptions = input<UseFluxGanttGridConfig['gridOptions']>();

  /** A width changed (drag, keyboard or `resizeGridColumn`). Persist `widths` yourself. */
  readonly columnResized = output<ColumnResizedPayload>();

  protected override plugin(): ɵGanttPlugin<UseFluxGanttConfig, I> {
    return ɵgridPlugin as unknown as ɵGanttPlugin<UseFluxGanttConfig, I>;
  }

  protected override extraConfig(): object {
    const gridColumns = this.gridColumns();
    const gridOptions = this.gridOptions();
    return { ...(gridColumns && { gridColumns }), ...(gridOptions && { gridOptions }) };
  }

  protected override bridge(instance: I): UnsubscribeFn[] {
    return [
      ...super.bridge(instance),
      instance.on('column:resized', (payload) => this.emit(this.columnResized, payload)),
    ];
  }
}

/** `<fg-gantt>` with the pinned grid columns of `@fluxgantt/core/grid`. @beta */
@Component({
  selector: 'fg-gantt-grid, [fgGanttGrid]',
  exportAs: 'fgGanttGrid',
  template: '',
  styles: ':host { display: block; }',
  host: { class: 'fg-gantt' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FluxGanttGrid extends ɵFluxGanttGridBase {}

/** `injectFluxGantt` with the grid composed. @beta */
export function injectFluxGanttGrid(
  container: Signal<ElementRef<HTMLElement> | undefined>,
  config: () => UseFluxGanttGridConfig = () => ({}),
): { readonly instance: Signal<FluxGanttGridInstance | undefined> } {
  return ɵinjectGantt(container, config, ɵgridPlugin);
}
