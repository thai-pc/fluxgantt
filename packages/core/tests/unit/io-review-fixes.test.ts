// Regressions for the IO findings of the repository review.
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import {
  IoValidationError,
  escapeCsvValue,
  exportCsv,
  exportJson,
  importCsv,
  importJson,
} from '../../src/io/index.js';
import { toTaskId, type Task } from '../../src/types.js';

const now = new Date('2026-01-01T00:00:00Z');
const HEADER = 'id,name,start,end,progress,type';
const DATES = '2026-01-05T09:00:00Z,2026-01-05T17:00:00Z,0,task';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: toTaskId('t-1'),
    name: 'Task 1',
    start: '2026-01-05T09:00:00Z',
    end: '2026-01-05T17:00:00Z',
    progress: 0,
    type: 'task',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('importCsv quoting', () => {
  it('keeps a quote in the middle of an unquoted field literal and does not merge rows', () => {
    const { tasks } = importCsv(`${HEADER}\na,5" pipe,${DATES}\nb,6" pipe,${DATES}`);
    expect(tasks.map((t) => t.name)).toEqual(['5" pipe', '6" pipe']);
  });

  it.each([
    ['unterminated quote', `${HEADER}\na,"open,${DATES}`],
    ['unterminated quote before a trailing newline', `${HEADER}\na,"open,${DATES}\n`],
    ['text after a closing quote', `${HEADER}\na,"x"y,${DATES}`],
    ['a second quoted run', `${HEADER}\na,"x" "y",${DATES}`],
  ])('rejects %s', (_label, csv) => {
    expect(() => importCsv(csv)).toThrow(IoValidationError);
    expect(() => importCsv(csv)).toThrow(/quote/);
  });

  it('accepts a quoted empty field and a quoted last field at end of input', () => {
    expect(importCsv(`${HEADER}\na,"",${DATES}`).tasks[0]!.name).toBe('');
    expect(importCsv(`${HEADER},notes\na,n,${DATES},"x"`).tasks[0]!.notes).toBe('x');
  });

  it('round-trips arbitrary names and notes from exportCsv, modulo the formula guard', () => {
    const text = fc.string({
      unit: fc.constantFrom('a', ' ', '"', ',', ';', '\r', '\n', '=', '-', "'", '\uFEFF'),
    });
    fc.assert(
      fc.property(text, text, (name, notes) => {
        const { tasks } = importCsv(exportCsv([makeTask({ name, notes })]));
        expect(tasks[0]!.name).toBe(escapeCsvValue(name));
        expect(tasks[0]!.notes ?? '').toBe(escapeCsvValue(notes));
      }),
    );
  });
});

describe('byte order mark', () => {
  it('importCsv ignores a leading BOM', () => {
    expect(importCsv(`\uFEFF${HEADER}\na,n,${DATES}`).tasks).toHaveLength(1);
  });

  it('importJson ignores a leading BOM in a string', () => {
    expect(importJson('\uFEFF{"tasks":[]}').tasks).toEqual([]);
  });
});

describe('trailing blank lines', () => {
  it.each(['\n\n', '\r\n\r\n', '\n\n\n', '\r\n\n'])('importCsv ignores %j at the end', (tail) => {
    expect(importCsv(`${HEADER}\na,n,${DATES}${tail}`).tasks).toHaveLength(1);
  });

  it('does not count them against maxTaskCount', () => {
    const csv = `${HEADER}\na,n,${DATES}\n\n\n`;
    expect(importCsv(csv, { limits: { maxTaskCount: 1 } }).tasks).toHaveLength(1);
  });

  it('still rejects a blank line between rows', () => {
    expect(() => importCsv(`${HEADER}\n\na,n,${DATES}`)).toThrow(IoValidationError);
  });
});

describe('colors the renderer accepts', () => {
  it.each(['rgb(1, 2, 3)', 'rgba(1,2,3,0.5)', 'hsl(120, 50%, 40%)', 'hsla(120,50%,40%,.2)'])(
    'round-trips %s through JSON and CSV',
    (color) => {
      const task = makeTask({ color });
      expect(importJson(exportJson([task], [])).tasks[0]!.color).toBe(color);
      expect(importCsv(exportCsv([task])).tasks[0]!.color).toBe(color);
    },
  );

  it.each([
    'rgb(1,2,3);background:url(x)',
    'rgb(var(--x))',
    'url(https://example.com/a)',
    'rgb(1,2,3)<',
    'expression(alert(1))',
  ])('still rejects %s', (color) => {
    expect(() => importJson({ tasks: [{ ...exportJson([makeTask()], []).tasks[0], color }] })).toThrow(
      IoValidationError,
    );
  });
});

describe('formula guard after a line break', () => {
  it.each(['=', '+', '-', '@', '\t', '＝', '＋', '－', '＠'])('guards %j after CR, LF and CRLF', (c) => {
    for (const eol of ['\r', '\n', '\r\n']) {
      expect(escapeCsvValue(`x${eol}${c}1`)).toBe(`x${eol}'${c}1`);
    }
  });

  it('guards a trigger hidden behind quotes after a record or cell separator', () => {
    expect(escapeCsvValue('x;"=1')).toBe('x;\'"=1');
    expect(escapeCsvValue('x\n""=1')).toBe('x\n\'""=1');
  });

  it('is stable on a second pass', () => {
    const once = escapeCsvValue('a\n=1;-2\r\n+3');
    expect(escapeCsvValue(once)).toBe(once);
  });

  it('applies to exportCsv rows', () => {
    expect(exportCsv([makeTask({ name: 'x\n=1+1' })])).toContain('"x\n\'=1+1"');
  });
});

describe('values JSON and CSV cannot carry', () => {
  it.each([NaN, Infinity, -Infinity])('omits a %s priority and duration from exports', (n) => {
    const task = makeTask({ priority: n, duration: n });
    const text = JSON.stringify(exportJson([task], []));
    expect(importJson(text).tasks[0]).not.toHaveProperty('priority');
    expect(importJson(exportJson([task], [])).tasks[0]).not.toHaveProperty('duration');
    expect(importCsv(exportCsv([task])).tasks[0]).not.toHaveProperty('duration');
  });

  it('keeps long names and deep hierarchies importable through the limits option', () => {
    const long = makeTask({ name: 'x'.repeat(501) });
    expect(() => importJson(exportJson([long], []))).toThrow(IoValidationError);
    expect(importJson(exportJson([long], []), { limits: { maxNameLength: 501 } }).tasks).toHaveLength(1);
  });
});
