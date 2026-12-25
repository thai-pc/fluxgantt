import { describe, it, expect } from 'vitest';
import { StrictMode, useState } from 'react';
import { render, act } from '@testing-library/react';
import { toTaskId } from '@fluxgantt/core';
import type { TaskInput } from '@fluxgantt/core';
import { useFluxGantt } from '../src/use-flux-gantt.js';
import type { UseFluxGanttResult } from '../src/types.js';

const tasks: TaskInput[] = [
  { id: toTaskId('a'), name: 'a', start: '2026-01-05', end: '2026-01-07', progress: 0, type: 'task' },
];

const chartIn = (el: Element | null) => el?.querySelector('.fg-timeline') ?? null;
const flush = () => act(async () => {});

let api: UseFluxGanttResult;
let toggle: (next: string) => void;

/** `where` is state of the component that owns the hook. */
function OwnerHost({ initial }: { initial: string }) {
  const [where, setWhere] = useState(initial);
  toggle = setWhere;
  api = useFluxGantt({ tasks });
  if (where === 'none') return <p>loading</p>;
  return <div key={where} ref={api.ref} data-testid={where} />;
}

/** The container is toggled by a CHILD, so the hook's owner does not re-render. */
function Child({ gantt }: { gantt: UseFluxGanttResult['ref'] }) {
  const [where, setWhere] = useState('none');
  toggle = setWhere;
  return where === 'none' ? null : <div key={where} ref={gantt} data-testid={where} />;
}
function ParentHost() {
  api = useFluxGantt({ tasks });
  return <Child gantt={api.ref} />;
}

describe.each([
  ['owner re-render', () => <OwnerHost initial="none" />],
  ['child-only re-render', () => <ParentHost />],
])('useFluxGantt follows its container (%s)', (_name, ui) => {
  it.each([false, true])('mounts late, remounts on replace, unmounts (strict: %s)', async (strict) => {
    const view = render(strict ? <StrictMode>{ui()}</StrictMode> : ui());

    await act(async () => toggle('one'));
    const one = view.getByTestId('one');
    expect(chartIn(one)).not.toBeNull();

    await act(async () => toggle('two'));
    expect(chartIn(one)).toBeNull();
    const two = view.getByTestId('two');
    expect(chartIn(two)).not.toBeNull();

    await act(async () => toggle('none'));
    await flush();
    expect(chartIn(two)).toBeNull();

    await act(async () => toggle('one'));
    expect(chartIn(view.getByTestId('one'))).not.toBeNull();
    view.unmount();
  });
});

describe('useFluxGantt container ref', () => {
  it('does not remount when a composed callback ref is re-attached to the same element', async () => {
    let renderers = 0;
    let rerender: () => void = () => {};
    function Host() {
      const [, setTick] = useState(0);
      rerender = () => setTick((t) => t + 1);
      const gantt = useFluxGantt({ tasks });
      api = gantt;
      return (
        <div
          ref={(el) => {
            (gantt.ref as { current: HTMLDivElement | null }).current = el;
          }}
        />
      );
    }
    const view = render(<Host />);
    api.instance.on('renderer:selected', () => renderers++);
    await act(async () => rerender());
    await act(async () => rerender());
    expect(renderers).toBe(0);
    expect(chartIn(view.container)).not.toBeNull();
  });
});
