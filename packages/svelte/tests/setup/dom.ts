import { Temporal } from '@js-temporal/polyfill';

// `mount()` drives a render effect that computes the critical path, which needs `globalThis.Temporal`.
(globalThis as { Temporal?: typeof Temporal }).Temporal = Temporal;
