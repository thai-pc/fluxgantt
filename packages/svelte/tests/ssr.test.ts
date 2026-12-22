// Server rendering (SvelteKit): every entry imports and renders with no DOM.
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';

describe('SSR', () => {
  it('imports all entries without window or document', async () => {
    expect(typeof window).toBe('undefined');
    expect((await import('../src/index.js')).FluxGantt).toBeDefined();
    expect((await import('../src/grid.js')).FluxGanttGrid).toBeDefined();
    expect((await import('../src/grid-editing.js')).FluxGanttGridEditing).toBeDefined();
  });

  it('renders each component to an empty root div with its attributes', async () => {
    const { FluxGantt } = await import('../src/index.js');
    const { FluxGanttGrid } = await import('../src/grid.js');
    const { FluxGanttGridEditing } = await import('../src/grid-editing.js');
    const components = [FluxGantt, FluxGanttGrid, FluxGanttGridEditing] as unknown as Component<
      Record<string, unknown>
    >[];
    for (const component of components) {
      const { body } = render(component, {
        props: { tasks: [], class: 'mine', style: 'height: 1px', locale: 'fr' },
      });
      expect(body).toContain('class="fg-gantt mine"');
      expect(body).toContain('height: 1px');
      expect(body).not.toContain('locale');
      expect(body).not.toContain('<svg');
    }
  });
});
