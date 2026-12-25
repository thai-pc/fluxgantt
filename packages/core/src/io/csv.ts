// CSV export/import (spec-io-json-csv.md §6). Headless, pure-data, no DOM. Does NOT import
// anything from json.ts — tree-shakable: a consumer who imports only
// `{ exportCsv, importCsv }` never pulls in the JSON envelope validator.
//
// Tasks-only, flat scalar columns. `constraint`, `resources`, `meta`, and dependencies are
// NOT representable in CSV at all — export silently drops them (documented, intentional
// lossiness, not an oversight: this is JSON's job, see spec §6.2).
import { toTaskId, type Task, type TaskId } from '../types.js';
import type { TaskInput } from '../store/index.js';
import { dateInputToIso, assertParsableDateInput } from './date.js';
import { IoValidationError } from './errors.js';
import { DEFAULT_IMPORT_LIMITS } from './limits.js';
import type {
  CsvColumn,
  ExportCsvOptions,
  ImportCsvOptions,
  ImportCsvResult,
  ImportLimits,
} from './types.js';
import { MAX_CPM_HOURS } from '../compute/dependency-math.js';
import {
  TASK_KINDS,
  assertFiniteNumber,
  assertFiniteNumberInRange,
  assertNonEmptyString,
  assertOneOf,
  assertString,
  checkHierarchyDepth,
  validateColor,
} from './validate.js';

/** The columns `exportCsv` writes, and `importCsv` reads, by default. */
export const DEFAULT_CSV_COLUMNS: readonly CsvColumn[] = [
  'id',
  'name',
  'start',
  'end',
  'duration',
  'progress',
  'type',
  'parent',
  'notes',
  'color',
];

const REQUIRED_CSV_COLUMNS: readonly CsvColumn[] = [
  'id',
  'name',
  'start',
  'end',
  'progress',
  'type',
];

/**
 * Where a spreadsheet could start reading a formula (security.md §2, spec §5.2). Always-on, no
 * opt-out: the start of the cell; and, since a spreadsheet whose list separator is `;` splits inside
 * our quotes, after a `;` (a new cell) or a line break (a new record). Quotes in between do not help
 * there: they open a quoted cell whose content is still the formula.
 */
const FORMULA_START = /^(?=[=+\-@\t\r\n＝＋－＠])|(?<=[;\r\n])(?="*[=+\-@\t＝＋－＠])/g;

/**
 * Prefix a literal `'` so Excel/Sheets treats the cell as text, never a formula. The same `'` is
 * added after a `;` or a line break inside the value when a trigger character follows it.
 *
 * @beta
 */
export function escapeCsvValue(value: string): string {
  return value.replace(FORMULA_START, "'");
}

// NOTE (security review B1): there is deliberately NO `unescapeCsvValue`. Import takes every
// CSV cell value LITERALLY. Blindly stripping a leading `'` + trigger char would corrupt a
// third-party CSV whose cell genuinely starts with that sequence (e.g. a user/tool that
// hand-escaped `'=SUM(...)` as a literal string) — silently turning it into the live formula
// string `=SUM(...)`. `importCsv` accepts arbitrary CSVs, not just fluxgantt's own exports,
// so it must not assume the `'` guard is ours to remove. Consequence, by design: round-tripping
// a task name that starts with a formula trigger through CSV is NOT identity (export adds one
// `'`, import keeps it) — CSV is intentionally lossy for spreadsheet interop; JSON is the
// lossless format. The `'` accretion is one-time and stable (a value already starting with `'`
// is not a trigger char, so it is not re-escaped on a later export).

// --- Export ------------------------------------------------------------------------------

/**
 * Tasks-only flat CSV. Comma delimiter, RFC-4180 quoting, `\r\n` row terminator.
 * Formula-injection escaping is applied to every exported cell unconditionally.
 */
export function exportCsv(tasks: readonly Task[], options?: ExportCsvOptions): string {
  const columns = options?.columns ?? DEFAULT_CSV_COLUMNS;
  for (const col of columns) {
    if (!DEFAULT_CSV_COLUMNS.includes(col)) {
      throw new Error(`exportCsv: unknown column "${col}" (${DEFAULT_CSV_COLUMNS})`);
    }
  }
  const timezone = options?.timezone ?? 'UTC';

  const rows: string[] = [writeRow(columns)];
  for (const task of tasks) {
    rows.push(writeRow(columns.map((col) => cellValue(task, col, timezone))));
  }
  return rows.join('\r\n');
}

function cellValue(task: Task, col: CsvColumn, timezone: string): string {
  switch (col) {
    case 'id':
      return task.id;
    case 'name':
      return task.name;
    case 'start':
      return dateInputToIso(task.start, timezone);
    case 'end':
      return dateInputToIso(task.end, timezone);
    case 'duration':
      // `importCsv` rejects a non-finite number, so it is written as "not set".
      return Number.isFinite(task.duration) ? String(task.duration) : '';
    case 'progress':
      return String(task.progress);
    case 'type':
      return task.type;
    case 'parent':
      return task.parent === undefined ? '' : task.parent;
    case 'notes':
      return task.notes === undefined ? '' : task.notes;
    case 'color':
      return task.color === undefined ? '' : task.color;
  }
}

export function writeRow(cells: readonly string[]): string {
  return cells.map((c) => rfc4180Quote(escapeCsvValue(c))).join(',');
}

function rfc4180Quote(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// --- Import ------------------------------------------------------------------------------

/**
 * Validates a CSV string and returns `{ tasks }` ready to feed `createGantt({ tasks })`.
 * Header row required, order-independent; unknown extra columns are silently ignored;
 * missing required columns (`id,name,start,end,progress,type`) throw. A leading byte order mark and
 * blank lines at the end are ignored. Throws
 * `IoValidationError` on anything malformed — atomically (see spec §3.2's "reject, not
 * best-effort" contract, same posture as `importJson`).
 */
export function importCsv(csv: string, options?: ImportCsvOptions): ImportCsvResult {
  const limits: ImportLimits = { ...DEFAULT_IMPORT_LIMITS, ...options?.limits };
  if (csv.length > limits.maxInputLengthChars) {
    throw new IoValidationError(
      `csv exceeds maxInputLengthChars (${limits.maxInputLengthChars})`,
      '$',
    );
  }

  if (!csv.trim()) {
    throw new IoValidationError('csv has no header row', '$');
  }
  const rows = parseRfc4180(csv, limits.maxTaskCount);
  const header = rows[0]!;
  const columnIndex = new Map<CsvColumn, number>();
  header.forEach((name, i) => {
    if ((DEFAULT_CSV_COLUMNS as readonly string[]).includes(name)) {
      columnIndex.set(name as CsvColumn, i);
    }
    // unknown header name: silently ignored (lenient), no entry added
  });

  for (const col of REQUIRED_CSV_COLUMNS) {
    if (!columnIndex.has(col)) {
      throw new IoValidationError(`missing required CSV column "${col}"`, '$.header');
    }
  }

  const dataRows = rows.slice(1);

  const seenIds = new Set<string>();
  const result: TaskInput[] = [];
  dataRows.forEach((row, i) => {
    const path = `$.rows[${i + 2}]`; // +2: 1-based, plus the header row itself
    if (row.length !== header.length) {
      throw new IoValidationError(`row has ${row.length} columns, expected ${header.length}`, path);
    }

    // Values are taken literally — NO unescape (security review B1; see the note above).
    const get = (col: CsvColumn): string | undefined => {
      const idx = columnIndex.get(col);
      return idx === undefined ? undefined : row[idx];
    };
    // An optional column: absent or empty means "not set", anything else is validated by `check`
    // (handed the cell and its error path).
    const optional = <T>(col: CsvColumn, check: (cell: string, at: string) => T): T | undefined => {
      const v = get(col);
      return v === undefined || v === '' ? undefined : check(v, `${path}.${col}`);
    };

    const id = assertNonEmptyString(get('id'), `${path}.id`, limits.maxIdLength);
    if (seenIds.has(id)) {
      throw new IoValidationError(`duplicate task id "${id}"`, `${path}.id`);
    }
    seenIds.add(id);

    const name = assertString(get('name'), `${path}.name`, limits.maxNameLength);
    const start = assertParsableDateInput(get('start'), `${path}.start`);
    const end = assertParsableDateInput(get('end'), `${path}.end`);
    const progressCell = get('progress');
    const progress = assertFiniteNumberInRange(
      progressCell === undefined ? NaN : Number(progressCell),
      0,
      1,
      `${path}.progress`,
    );
    const type = assertOneOf(get('type'), TASK_KINDS, `${path}.type`);

    const duration = optional('duration', (v, at) => assertFiniteNumber(Number(v), at, { min: 0, max: MAX_CPM_HOURS }));
    const parent = optional('parent', (v, at) => assertNonEmptyString(v, at, limits.maxIdLength));
    const notes = optional('notes', (v, at) => assertString(v, at, limits.maxStringLength));
    const color = optional('color', (v, at) => validateColor(v, at, limits.maxStringLength));

    result.push({
      id: toTaskId(id),
      name,
      start,
      end,
      progress,
      type,
      ...(duration !== undefined ? { duration } : {}),
      ...(parent !== undefined ? { parent: toTaskId(parent) } : {}),
      ...(notes !== undefined ? { notes } : {}),
      ...(color !== undefined ? { color } : {}),
    });
  });

  checkHierarchyDepth(
    result as ReadonlyArray<{ id: TaskId; parent?: TaskId }>,
    limits.maxHierarchyDepth,
  );
  return { tasks: result };
}

/**
 * RFC-4180 splitter — handles quoted fields with embedded commas/quotes/newlines. Accepts `\r\n`,
 * `\n` and `\r` row separators (lenient-in), a leading byte order mark and blank lines at the end.
 *
 * A quote opens a quoted field only at its start; elsewhere in an unquoted field it is an ordinary
 * character. An unterminated quoted field, or anything but a separator after the closing quote, is
 * rejected: guessing there silently merges rows.
 */
function parseRfc4180(csv: string, maxTaskCount: number): string[][] {
  // Checked while splitting: a file of bare newlines or commas ran out of memory before the row limit
  // below was ever looked at.
  const maxCells = Math.max(maxTaskCount * 20, 100_000);
  let cells = 0;
  const rows: string[][] = [];
  let row: string[] = [];
  // Where an unquoted field ends.
  const stop = /[,\r\n]|$/g;
  // A byte order mark (Excel writes one) is not part of the first header name.
  let start = +(csv[0] === '\uFEFF');
  // Blank lines at the end are not rows. A loop, not a `$`-anchored regex, which is quadratic.
  let len = csv.length;
  while ('\r\n'.includes(csv[len - 1]!)) len -= 1;
  const input = csv.slice(0, len);

  for (;;) {
    let end = start;
    let value: string;
    if (input[start] === '"') {
      // To the first quote that is not doubled. `indexOf`, not a regex: a repeated group runs out of
      // stack on a few million doubled quotes.
      do end = input.indexOf('"', end + 1) + 1;
      while (end && input[end] === '"');
      // Unterminated: point back at the opening quote, which is not a separator.
      end ||= start;
      value = input.slice(start + 1, end - 1).replaceAll('""', '"');
    } else {
      stop.lastIndex = start;
      end = stop.exec(input)!.index;
      value = input.slice(start, end);
    }
    row.push(value);

    const next = input[end];
    if (next !== ',') {
      if (next && !/[\r\n]/.test(next)) {
        // Unterminated, or followed by something other than a separator.
        throw new IoValidationError('bad quote', `$.rows[${rows.length + 1}]`);
      }
      rows.push(row);
      row = [];
    }
    if (rows.length > maxTaskCount + 1 || ++cells > maxCells) {
      throw new IoValidationError(`csv rows exceed maxTaskCount (${maxTaskCount}) or ${maxCells} cells`, '$');
    }
    if (!next) return rows;
    start = end + (next === '\r' && input[end + 1] === '\n' ? 2 : 1);
  }
}
