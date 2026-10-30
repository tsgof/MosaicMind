import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { errorSchema, resultSchema } from './contracts';
import { createMcpSession } from './mcp';

// This baseline freezes the current v1 wire schemas before any v2 registry work.
// Do not update it to accommodate a v2 change: add a separate versioned contract.
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

it('freezes all 23 v1 discovery names and exact input/output schema JSON bytes', async () => {
  const session = createMcpSession({ run: async () => { throw new Error('discovery must not execute a command'); } });
  try {
    await session.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'v1-golden', version: '1' },
    } });
    await session.handle({ jsonrpc: '2.0', method: 'notifications/initialized' });
    const response = await session.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const { result: { tools } } = z.object({ result: z.object({ tools: z.array(z.object({
      name: z.string(), inputSchema: z.record(z.string(), z.unknown()), outputSchema: z.record(z.string(), z.unknown()),
    })) }) }).parse(response);
    expect(tools).toHaveLength(23);
    expect({ tools: tools.map(tool => ({ name: tool.name, input: digest(tool.inputSchema), output: digest(tool.outputSchema) })),
      // Includes successful data envelopes, error code/next and scope_get.actions.
      resultEnvelope: digest(z.toJSONSchema(resultSchema, { reused: 'ref' })),
      errors: z.toJSONSchema(errorSchema),
    }).toMatchSnapshot();
  } finally {
    session.dispose();
  }
});
