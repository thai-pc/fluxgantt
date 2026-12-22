// Separates a component's props into wrapper config and attributes of the root `<div>`.
import { CONFIG_DISPOSITION } from './gantt-config.js';

export const CALLBACK_PROPS = [
  'onTaskAdded',
  'onTaskUpdated',
  'onTaskMoved',
  'onTaskResized',
  'onTaskProgressed',
  'onTaskRemoved',
  'onDependencyAdded',
  'onDependencyRemoved',
  'onCriticalPathComputed',
  'onTaskActivated',
  'onTaskContextRequested',
  'onColumnResized',
  'onCellEditRequested',
] as const;

const NOT_ATTRIBUTES: ReadonlySet<string> = new Set([
  ...Object.keys(CONFIG_DISPOSITION),
  ...CALLBACK_PROPS,
  'gridColumns',
  'gridOptions',
  'gridEditing',
  'children',
  'style', // applied per property by `GanttRoot`
]);

export function divAttributes(props: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!NOT_ATTRIBUTES.has(key)) out[key] = value;
  }
  return out;
}
