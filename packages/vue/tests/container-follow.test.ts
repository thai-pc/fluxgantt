import { describe, it, expect } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { toTaskId } from '@fluxgantt/core';
import type { TaskInput } from '@fluxgantt/core';
import { useFluxGantt } from '../src/use-flux-gantt.js';

const tasks: TaskInput[] = [
  { id: toTaskId('a'), name: 'a', start: '2026-01-05', end: '2026-01-07', progress: 0, type: 'task' },
];

describe('useFluxGantt follows its container', () => {
  it('mounts late, remounts on replace and unmounts with the element', async () => {
    const where = ref('none');
    const Host = defineComponent({
      setup() {
        const { containerRef } = useFluxGantt({ tasks });
        return () =>
          h(
            'main',
            where.value === 'none'
              ? []
              : [h('div', { key: where.value, ref: containerRef, class: where.value })],
          );
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const chart = (name: string) => wrapper.element.querySelector(`.${name} .fg-timeline`);
    const show = async (name: string) => {
      where.value = name;
      await nextTick();
      await nextTick();
    };

    await show('one');
    expect(chart('one')).not.toBeNull();
    const one = wrapper.element.querySelector('.one')!;
    await show('two');
    expect(one.querySelector('.fg-timeline')).toBeNull();
    expect(chart('two')).not.toBeNull();
    const two = wrapper.element.querySelector('.two')!;
    await show('none');
    expect(two.querySelector('.fg-timeline')).toBeNull();
    await show('one');
    expect(chart('one')).not.toBeNull();
    wrapper.unmount();
  });
});
