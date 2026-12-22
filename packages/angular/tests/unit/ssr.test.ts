// @vitest-environment node
// Server rendering: importable without a DOM, renders an empty host, never mounts.
import '@angular/compiler';
import 'zone.js/node';
import { describe, it, expect } from 'vitest';
import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import type { BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';

describe('SSR', () => {
  it('renders all three components without a DOM API', async () => {
    expect(typeof window).toBe('undefined');
    const { FluxGantt } = await import('@fluxgantt/angular');
    const { FluxGanttGrid } = await import('@fluxgantt/angular/grid');
    const { FluxGanttGridEditing } = await import('@fluxgantt/angular/grid-editing');

    @Component({
      selector: 'app-root',
      imports: [FluxGantt, FluxGanttGrid, FluxGanttGridEditing],
      template: `<fg-gantt [tasks]="[]" /><fg-gantt-grid /><fg-gantt-grid-editing />`,
    })
    class App {}

    const errors: unknown[] = [];
    const error = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      const html = await renderApplication(
        (context: BootstrapContext) =>
          bootstrapApplication(App, { providers: [provideServerRendering()] }, context),
        { document: '<app-root></app-root>', url: '/', allowedHosts: ['localhost'] },
      );
      expect(html).toContain('<fg-gantt-grid-editing');
      expect(html).not.toContain('fg-timeline');
    } finally {
      console.error = error;
    }
    expect(errors).toEqual([]);
  });
});
