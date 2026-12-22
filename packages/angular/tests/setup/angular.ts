import '@angular/compiler';
import { Temporal } from '@js-temporal/polyfill';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach } from 'vitest';

// mount() computes the critical path, which needs globalThis.Temporal.
(globalThis as { Temporal?: typeof Temporal }).Temporal = Temporal;

if (typeof document !== 'undefined') {
  getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  afterEach(() => getTestBed().resetTestingModule());
}
