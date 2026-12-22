// Core reads `globalThis.Temporal` and bundles no polyfill. Native Temporal wins when present.
import { Temporal } from '@js-temporal/polyfill';

(globalThis as { Temporal?: unknown }).Temporal ??= Temporal;
