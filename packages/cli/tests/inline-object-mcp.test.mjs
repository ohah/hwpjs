// MCP schema/host delegation with controlled invoke; no transport or Native SDK.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as z from 'zod';
import { extendedDocumentTools } from '../src/mcp/extended-tools.ts';
const args = () => ({
  inputPath: '/synthetic/input.hwpx',
  outputPath: '/synthetic/output.hwpx',
  expectedSha256: 'a'.repeat(64),
  operations: [
    {
      kind: 'chart-create',
      coordinates: 'current-transaction',
      selector: { section: 1, paragraph: 4 },
      unit: 0,
      expectedText: '',
      payload: {
        size: { width: 6000, height: 2000 },
        data: { categories: ['A'], series: [{ name: 'S', values: ['1.50'] }] },
      },
    },
  ],
});
function fixture() {
  const calls = [];
  const tool = extendedDocumentTools({
    wasm: ['--wasm=/synthetic/pinned.wasm'],
    invoke: async (argv) => {
      calls.push(argv);
      return { content: [{ type: 'text', text: 'controlled CLI response' }] };
    },
  }).find((x) => x.name === 'apply_document_changes');
  return { tool, calls };
}
test('MCP generated operation schema accepts HWPX creation and delegates unchanged lexical payload to existing apply host', async () => {
  const { tool, calls } = fixture();
  const input = args();
  const parsed = tool.config.inputSchema.parse(input);
  await tool.invoke(parsed, {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'apply');
  const passed = JSON.parse(
    calls[0].find((x) => x.startsWith('--operations=')).slice('--operations='.length),
  );
  assert.deepEqual(passed, input.operations);
  assert.equal(passed[0].payload.data.series[0].values[0], '1.50');
  assert(tool.config.description.includes('HWP5'));
});
test('MCP schema uses same owner/ref validation and refuses caller binding or future table reference', () => {
  const { tool } = fixture();
  for (const selector of [
    { section: 1, paragraph: 4, owner: { kind: 'body' } },
    { section: 1, created_cell: { operation: 0, row: 0, column: 0 } },
  ]) {
    const input = args();
    input.operations[0].selector = selector;
    assert.equal(tool.config.inputSchema.safeParse(input).success, false);
  }
});
test('MCP creation payload keeps strict lexical negative-underflow rejection', () => {
  const { tool } = fixture();
  const input = args();
  input.operations[0].payload.chart = { kind: 'pieChart' };
  input.operations[0].payload.data.series[0].values[0] = '-1e-5000';
  assert.equal(tool.config.inputSchema.safeParse(input).success, false);
});

test('MCP delegates HWP5 chart options and the zero-based body selector unchanged', async () => {
  const { tool, calls } = fixture();
  const input = args();
  const operation = input.operations[0];
  operation.selector = { section: 0, paragraph: 0 };
  operation.expectedText = '\r';
  operation.payload = {
    profile: 'spec24-registered-png-presentation-stacked-column-v1',
    width: 7200,
    height: 7200,
    preview: { width: 64, height: 64 },
    categories: ['A'],
    series: [{ name: 'S', values: [-2] }],
  };
  await tool.invoke(tool.config.inputSchema.parse(input), {});
  const passed = calls[0].find((value) => value.startsWith('--operations='));
  assert.deepEqual(JSON.parse(passed.slice('--operations='.length)), input.operations);
  assert.match(tool.config.description, /호스트 Canvas 공급자/);
  operation.affinity = 'forward';
  assert.equal(tool.config.inputSchema.safeParse(input).success, false);
  delete operation.affinity;
  operation.selector = { section: 0, paragraph: 0, reference: {} };
  assert.equal(tool.config.inputSchema.safeParse(input).success, false);
});
test('MCP operation schema tells callers the shape of every field', () => {
  const { tool } = fixture();
  const schema = z.toJSONSchema(tool.config.inputSchema, { io: 'input', unrepresentable: 'any' });
  const variants =
    schema.properties.operations.items.oneOf ?? schema.properties.operations.items.anyOf;
  const undocumented = variants.flatMap(({ properties }) =>
    Object.entries(properties)
      .filter(([, field]) => Object.keys(field).length === 0)
      .map(([name]) => `${properties.kind.const}.${name}`),
  );
  assert(variants.length > 20);
  assert.deepEqual(undocumented, []);
});
