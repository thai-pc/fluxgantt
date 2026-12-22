import { ChangeDetectionStrategy, Component, computed, effect, input, output } from '@angular/core';
import type { ElementRef, NgZone, Signal } from '@angular/core';
import { untracked } from '@angular/core';
import { ɵinjectGantt } from '@fluxgantt/angular';
import type { UseFluxGanttConfig, ɵGanttPlugin } from '@fluxgantt/angular';
import { ɵFluxGanttGridBase, ɵcomposeGrid, ɵwatchGrid } from '@fluxgantt/angular/grid';
import type { FluxGanttGridInstance, UseFluxGanttGridConfig } from '@fluxgantt/angular/grid';
import type { UnsubscribeFn } from '@fluxgantt/core';
import { withGridEditing } from '@fluxgantt/core/grid-editing';
import type {
  CellEditRequestedPayload,
  GridEditingCapability,
  GridEditingOptions,
} from '@fluxgantt/core/grid-editing';

declare const ngDevMode: boolean | undefined;

/** Config of `injectFluxGanttGridEditing`. @beta */
export type UseFluxGanttGridEditingConfig = UseFluxGanttGridConfig & {
  /** `activate` and `commitOnBlur` are read once; `isEditable` / `beforeCommit` follow the latest
   *  value once they were set at construction. */
  readonly gridEditing?: GridEditingOptions;
};

/** @beta */
export type FluxGanttGridEditingInstance = FluxGanttGridInstance & GridEditingCapability;

/** The options at construction, with the two host callbacks read from the latest config. */
function editingOptions(
  first: GridEditingOptions | undefined,
  zone: NgZone,
  latest: () => GridEditingOptions | undefined,
): GridEditingOptions {
  if (!first) return {};
  const { isEditable, beforeCommit } = first;
  return {
    ...first,
    ...(isEditable && {
      // Per cell and hot: stays outside the zone.
      isEditable: (task, columnId) => latest()?.isEditable?.(task, columnId) ?? true,
    }),
    ...(beforeCommit && {
      beforeCommit: (edit) => zone.run(() => latest()?.beforeCommit?.(edit)),
    }),
  };
}

const plugin: ɵGanttPlugin<UseFluxGanttGridEditingConfig, FluxGanttGridEditingInstance> = {
  label: '<fg-gantt-grid-editing>',
  // `withGridEditing` throws when `withGrid` is not applied first.
  compose: (base, config, zone, latest) =>
    withGridEditing(
      ɵcomposeGrid(base, config),
      editingOptions(config.gridEditing, zone, () => latest().gridEditing),
    ),
  watch(instance, config, zone) {
    ɵwatchGrid(instance, config, zone);
    if (typeof ngDevMode === 'undefined' || ngDevMode) {
      const state = computed(() => {
        const o = config().gridEditing;
        return JSON.stringify([
          o?.activate?.join(),
          o?.commitOnBlur,
          !!o?.isEditable,
          !!o?.beforeCommit,
        ]);
      });
      let first: GridEditingOptions | undefined;
      let seen: string | undefined;
      let warned = false;
      effect(() => {
        if (!instance()) return;
        const next = state();
        if (seen === undefined) {
          seen = next;
          first = untracked(() => config().gridEditing);
          return;
        }
        const o = untracked(() => config().gridEditing);
        if (
          warned ||
          (o?.activate?.join() === first?.activate?.join() &&
            o?.commitOnBlur === first?.commitOnBlur &&
            !(o?.isEditable && !first?.isEditable) &&
            !(o?.beforeCommit && !first?.beforeCommit))
        )
          return;
        warned = true;
        console.warn(
          '[@fluxgantt/angular] gridEditing: `activate` and `commitOnBlur` are construction-time only, ' +
            'and `isEditable` / `beforeCommit` are only honoured when they were set at construction. ' +
            'The change is ignored; recreate the component to apply it.',
        );
      });
    }
  },
};

/** `<fg-gantt-grid>` with inline cell editing (`@fluxgantt/core/grid-editing`). @beta */
@Component({
  selector: 'fg-gantt-grid-editing, [fgGanttGridEditing]',
  exportAs: 'fgGanttGridEditing',
  template: '',
  styles: ':host { display: block; }',
  host: { class: 'fg-gantt' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FluxGanttGridEditing extends ɵFluxGanttGridBase<FluxGanttGridEditingInstance> {
  readonly gridEditing = input<GridEditingOptions>();

  /** Before the built-in editor opens. Call `preventDefault()` synchronously to use your own. */
  readonly cellEditRequested = output<CellEditRequestedPayload>();

  protected override plugin(): ɵGanttPlugin<UseFluxGanttConfig, FluxGanttGridEditingInstance> {
    return plugin as unknown as ɵGanttPlugin<UseFluxGanttConfig, FluxGanttGridEditingInstance>;
  }

  protected override extraConfig(): object {
    const gridEditing = this.gridEditing();
    return { ...super.extraConfig(), ...(gridEditing && { gridEditing }) };
  }

  protected override bridge(instance: FluxGanttGridEditingInstance): UnsubscribeFn[] {
    return [
      ...super.bridge(instance),
      instance.on('cell:edit-requested', (payload) => this.emit(this.cellEditRequested, payload)),
    ];
  }
}

/** `injectFluxGantt` with the grid and the cell editors composed. @beta */
export function injectFluxGanttGridEditing(
  container: Signal<ElementRef<HTMLElement> | undefined>,
  config: () => UseFluxGanttGridEditingConfig = () => ({}),
): { readonly instance: Signal<FluxGanttGridEditingInstance | undefined> } {
  return ɵinjectGantt(container, config, plugin);
}
