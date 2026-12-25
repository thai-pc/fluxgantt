// zod schemas of the tool inputs. All objects are strict: unknown keys are rejected.
import * as z from 'zod';
import {
  MAX_DATA_CHARS,
  MAX_HOLIDAYS,
  MAX_HOURS,
  MAX_ID_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_PAGE_SIZE,
} from './limits.js';

/** ISO date, or date-time with optional `Z` / numeric offset. No zone or calendar annotations. */
export const DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})?)?$/;

const date = z
  .string()
  .max(40)
  .regex(DATE_PATTERN, 'expected YYYY-MM-DD or YYYY-MM-DDTHH:MM[:SS][Z|+HH:MM]')
  .describe(
    'ISO date or date-time. Without offset it is wall-clock time in the calendar time zone; a date alone means 00:00, so an end date is exclusive.',
  );
// Control, bidirectional-override, invisible, tag and supplementary variation-selector characters
// (the last two can carry hidden ASCII). Tab, line feed, carriage return, the joiners (U+200C/D,
// needed by emoji and several scripts) and the variation selectors U+FE00-FE0F stay allowed.
export const HIDDEN_CHARS =
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb\u{e0000}-\u{e0fff}]/u;
/** Ids additionally take no tab or line break. */
// eslint-disable-next-line no-control-regex
export const ID_PATTERN = /^[^\u0009\u000a\u000d]+$/;
const visible = (schema: z.ZodString) =>
  schema.refine((v) => !HIDDEN_CHARS.test(v), 'must not contain control or invisible characters');

const id = z
  .string()
  .min(1)
  .max(MAX_ID_LENGTH)
  .regex(ID_PATTERN, 'must not contain control characters')
  .refine((v) => !HIDDEN_CHARS.test(v), 'must not contain control or invisible characters');
const name = visible(z.string().max(MAX_NAME_LENGTH));
const notes = visible(z.string().max(MAX_NOTES_LENGTH));
const color = z.string().regex(/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'hex color');
const duration = z.number().min(0).max(MAX_HOURS).describe('working hours');
const progress = z.number().min(0).max(1).describe('0 to 1');
const priority = z.number().min(-1_000_000).max(1_000_000);
const kind = z.enum(['task', 'summary', 'milestone', 'project']);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');

export const calendarSchema = z.strictObject({
  timezone: z.string().min(1).max(64).default('UTC').describe('IANA time zone'),
  workingDays: z
    .array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']))
    .min(1)
    .max(7)
    .default(['mon', 'tue', 'wed', 'thu', 'fri']),
  workingHours: z
    .array(z.strictObject({ start: time, end: time }))
    .min(1)
    .max(8)
    .default([{ start: '09:00', end: '17:00' }]),
  holidays: z
    .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD'))
    .max(MAX_HOLIDAYS)
    .default([]),
});

const source = {
  format: z.enum(['json', 'csv']),
  data: z
    .string()
    .max(MAX_DATA_CHARS)
    .describe(
      'JSON: {"tasks":[...],"dependencies":[{"from","to","type","lag"?}]}. CSV: header row, tasks only. Each task needs id, name, start, end, progress (0-1), type (task|summary|milestone|project).',
    ),
  calendar: calendarSchema.optional().describe('default: Mon-Fri 09:00-17:00 UTC'),
  schedulingMode: z
    .enum(['manual', 'auto'])
    .default('manual')
    .describe('auto: update_task pushes dependent tasks later'),
};

export const loadSchema = z.strictObject({
  ...source,
  replace: z
    .boolean()
    .default(false)
    .describe('required to discard a non-empty plan; confirm with the user first'),
});

export const validateSchema = z.strictObject(source);

const page = {
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(100),
};
export const pageSchema = z.strictObject(page);

export const addTaskSchema = z.strictObject({
  id: id.optional().describe('generated when omitted'),
  name,
  start: date,
  end: date
    .optional()
    .describe('give end or duration (a milestone needs neither); if both, they must agree'),
  duration: duration.optional(),
  progress: progress.default(0),
  type: kind.default('task'),
  parent: id.optional(),
  notes: notes.optional(),
  color: color.optional(),
  priority: priority.optional(),
});

export const updateTaskSchema = z.strictObject({
  id,
  name: name.optional(),
  start: date.optional().describe('alone: moves the task, keeping its working duration'),
  end: date.optional().describe('alone: resizes the task'),
  duration: duration.optional().describe('alone: recomputes end from start'),
  progress: progress.optional(),
  type: kind.optional(),
  parent: id.nullable().optional().describe('null removes the parent'),
  notes: notes.optional(),
  color: color.optional(),
  priority: priority.optional(),
});

export const removeTaskSchema = z.strictObject({ id });

export const linkSchema = z.strictObject({
  from: id.describe('predecessor task id'),
  to: id.describe('successor task id'),
  type: z.enum(['FS', 'SS', 'FF', 'SF']).default('FS'),
  lag: z
    .number()
    .min(-MAX_HOURS)
    .max(MAX_HOURS)
    .default(0)
    .describe('working hours; negative is lead time'),
});

export const unlinkSchema = z.strictObject({ from: id, to: id });

export const exportSchema = z.strictObject({ format: z.enum(['json', 'csv']) });

export const emptySchema = z.strictObject({});

export type CalendarInput = z.output<typeof calendarSchema>;
export type LoadInput = z.output<typeof loadSchema>;
export type ValidateInput = z.output<typeof validateSchema>;
export type PageInput = z.output<typeof pageSchema>;
export type AddTaskInput = z.output<typeof addTaskSchema>;
export type UpdateTaskInput = z.output<typeof updateTaskSchema>;
export type LinkInput = z.output<typeof linkSchema>;
