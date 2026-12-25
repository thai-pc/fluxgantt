import { describe, it, expect, expectTypeOf } from 'vitest';
import { defineComponent, h, isReactive, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { toTaskId } from '@fluxgantt/core';
import type { TaskInput } from '@fluxgantt/core';
import { withIo } from '@fluxgantt/core/io';
import { FluxGantt } from '../src/FluxGantt.js';
import { FluxGanttGrid, type FluxGanttGridRef } from '../src/grid.js';
import { FluxGanttGridEditing, type FluxGanttGridEditingRef } from '../src/grid-editing.js';
import type { FluxGanttRef } from '../src/types.js';

const tasks: TaskInput[] = [
  { id: toTaskId('a'), name: 'a', start: '2026-01-05', end: '2026-01-07', progress: 0, type: 'task' },
];

describe('template ref `instance`', () => {
  it.each([
    ['FluxGantt', FluxGantt],
    ['FluxGanttGrid', FluxGanttGrid],
    ['FluxGanttGridEditing', FluxGanttGridEditing],
  ])('%s: mixins compose onto ref.instance', (_name, component) => {
    const exposed = ref<FluxGanttRef | null>(null);
    const Host = defineComponent({
      setup: () => () =>
        h(component as typeof FluxGantt, {
          tasks,
          ref: (r: unknown) => (exposed.value = r as FluxGanttRef),
        }),
    });
    const wrapper = mount(Host);
    const gantt = exposed.value!;
    const io = withIo(gantt.instance);
    expect(io.exportJson().tasks.map((t) => t.id)).toEqual(['a']);
    // Bound ref calls and the instance are the same chart.
    gantt.addTask({ ...tasks[0]!, id: toTaskId('b') });
    expect(gantt.instance.getTasks()).toHaveLength(2);
    // Deep reactivity must not proxy the instance (core uses private fields).
    const held = ref(gantt.instance);
    expect(isReactive(held.value)).toBe(false);
    expect(held.value.getTasks()).toHaveLength(2);
    wrapper.unmount();
  });

  it('withIo() works on the template ref itself', () => {
    const exposed = ref<FluxGanttRef | null>(null);
    const Host = defineComponent({
      setup: () => () => h(FluxGantt, { tasks, ref: (r: unknown) => (exposed.value = r as FluxGanttRef) }),
    });
    const wrapper = mount(Host);
    const io = withIo(exposed.value!);
    expect(io.exportJson().tasks.map((t) => t.id)).toEqual(['a']);
    expect(io.exportCsv()).toContain('a');
    wrapper.unmount();
  });

  it('types the grid capabilities on ref.instance', () => {
    expectTypeOf<FluxGanttGridRef['instance']['getGridColumns']>().toBeFunction();
    expectTypeOf<FluxGanttGridEditingRef['instance']['startCellEdit']>().toBeFunction();
  });
});
