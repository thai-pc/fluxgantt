// Every tool input is untrusted (security.md): these caps bound memory, output size and CPU.
import type { ImportLimits } from '@fluxgantt/core/io';

export const MAX_TASKS = 2_000;
export const MAX_DEPENDENCIES = 5_000;
/** Cap on the JSON/CSV text of one `load_plan` / `validate_plan` call. */
export const MAX_DATA_CHARS = 1_000_000;
export const MAX_ID_LENGTH = 256;
export const MAX_NAME_LENGTH = 500;
export const MAX_NOTES_LENGTH = 5_000;
/** Cap on an explicit duration and on a lag (either sign), in working hours. */
export const MAX_HOURS = 10_000;
/**
 * Cap on the estimated calendar days walked for one plan (see `assertPlan`). With the Temporal
 * polyfill the worst plan under it can take tens of seconds; 2,000 five-day tasks come to ~12,000.
 */
export const MAX_COST_DAYS = 30_000;
export const MIN_WEEKLY_HOURS = 4;
export const MAX_HOLIDAYS = 2_000;
export const MAX_PAGE_SIZE = 500;
/** Every date must fall in this window; the calendar math walks day by day. */
export const MIN_YEAR = 1970;
export const MAX_YEAR = 2100;

export const IMPORT_LIMITS: Partial<ImportLimits> = {
  maxTaskCount: MAX_TASKS,
  maxDependencyCount: MAX_DEPENDENCIES,
  maxIdLength: MAX_ID_LENGTH,
  maxNameLength: MAX_NAME_LENGTH,
  maxStringLength: MAX_NOTES_LENGTH,
  maxMetaKeys: 50,
  maxMetaDepth: 4,
  maxHierarchyDepth: 50,
  maxInputLengthChars: MAX_DATA_CHARS,
};

export const MAX_HIERARCHY_DEPTH = 50;
