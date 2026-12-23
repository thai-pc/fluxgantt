import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import { PlanSession } from '../src/plan.js';
import { createServer } from '../src/server.js';
import { PLAN } from './fixtures.js';

async function connect() {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer(new PlanSession()).connect(serverSide);
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

const textOf = (result: Awaited<ReturnType<Client['callTool']>>): string =>
  (result.content as { text: string }[])[0]!.text;

describe('MCP server', () => {
  it('lists the tools with strict schemas', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_task',
      'compute_critical_path',
      'detect_conflicts',
      'export_plan',
      'get_plan',
      'link_tasks',
      'load_plan',
      'redo',
      'remove_task',
      'undo',
      'unlink_tasks',
      'update_task',
      'validate_plan',
    ]);
    for (const tool of tools) expect(tool.inputSchema.additionalProperties).toBe(false);
  });

  it('returns engine errors as isError and rejects unknown or oversized arguments', async () => {
    const client = await connect();
    const engine = await client.callTool({ name: 'compute_critical_path', arguments: {} });
    expect(engine.isError).toBe(true);
    expect(textOf(engine)).toMatch(/tasks must not be empty/);
    for (const args of [
      { format: 'json', data: PLAN, path: '/etc/passwd' },
      { format: 'json', data: 'x'.repeat(1_000_001) },
      { format: 'xml', data: '' },
    ]) {
      const bad = await client.callTool({ name: 'load_plan', arguments: args });
      expect(bad.isError).toBe(true);
      expect(textOf(bad)).toMatch(/validation/i);
    }
  });
});
