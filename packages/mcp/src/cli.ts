#!/usr/bin/env node
import './temporal.js';
import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { PlanSession } from './plan.js';
import { createServer } from './server.js';

// Outside the factory: the plan lives as long as the process, whatever the protocol era does.
const session = new PlanSession();

serveStdio(() => createServer(session), {
  // Above the 1,000,000-character plan text even when JSON-escaped; below the SDK's 10 MB default.
  transport: new StdioServerTransport(process.stdin, process.stdout, {
    maxBufferSize: 8 * 1024 * 1024,
  }),
  onerror: (error) => console.error(`fluxgantt-mcp: ${error.message}`),
});
