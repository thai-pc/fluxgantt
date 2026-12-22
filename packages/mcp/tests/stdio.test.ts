// Spawns the built binary (the package `test` script builds first).
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PLAN } from './fixtures.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

describe.each(['legacy', 'auto'] as const)('stdio round trip (version negotiation: %s)', (mode) => {
  const client = new Client({ name: 'test', version: '0.0.0' }, { versionNegotiation: { mode } });
  let stderr = '';

  beforeAll(async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli],
      stderr: 'pipe',
    });
    transport.stderr?.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    await client.connect(transport);
  });
  afterAll(() => client.close());

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as { text: string }[])[0]!.text;
    expect(result.isError ?? false, text).toBe(false);
    return text;
  };

  it('loads, edits, schedules and exports one plan across calls', async () => {
    await call('load_plan', { format: 'json', data: PLAN });
    await call('add_task', { id: 'ship', name: 'Ship', start: '2026-01-12', duration: 8 });
    await call('link_tasks', { from: 'build', to: 'ship' });
    const cpm = JSON.parse(await call('compute_critical_path')) as { criticalTaskIds: string[] };
    expect(cpm.criticalTaskIds).toEqual(['design', 'build', 'ship']);
    expect(await call('export_plan', { format: 'csv' })).toContain('ship,Ship');
    expect(stderr).toBe('');
  });
});
