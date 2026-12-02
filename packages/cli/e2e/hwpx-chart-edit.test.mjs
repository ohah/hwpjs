import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const cli =
  process.env.HWPJS_CHART_E2E_CLI ?? fileURLToPath(new URL('../dist/cli.mjs', import.meta.url));
const mcp =
  process.env.HWPJS_CHART_E2E_MCP ?? fileURLToPath(new URL('../dist/mcp.mjs', import.meta.url));
const oracle = fileURLToPath(new URL('./helpers/hwpx-chart-pair-oracle.py', import.meta.url));
const helpers = fileURLToPath(new URL('../../../tests/helpers', import.meta.url));
const wasm = process.env.HWPJS_TEST_WASM;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

function runCLI(args, success = true) {
  const result = spawnSync(process.execPath, [cli, ...args, '--wasm', wasm], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null, result.stderr);
  assert.equal(result.status, success ? 0 : 1, result.stderr);
  return result;
}

function runOracle(...args) {
  for (const optimization of [[], ['-O']]) {
    const result = spawnSync('python3', ['-B', ...optimization, oracle, ...args], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONPATH: helpers },
      timeout: 15000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    // The divergent control is constructed once and checked separately by the product.
    if (args[0] === '--diverge') break;
  }
}

function chartReference(path) {
  const result = runCLI(['read', path, '--view', 'structure']);
  const match = result.stdout.match(/^Reference (hwpjs-object:\S+\/chart\/\d+)$/mu);
  assert.ok(match, result.stdout);
  return match[1];
}

function apply(input, output, sha, operations, success = true) {
  return runCLI(
    [
      'apply',
      input,
      '--output',
      output,
      '--expect-sha256',
      sha,
      '--operations',
      JSON.stringify(operations),
    ],
    success,
  );
}

test('CLI and MCP write the same HWPX chart points and preserve the paired fallback', async (t) => {
  assert.ok(wasm, 'HWPJS_TEST_WASM required');
  assert.match(process.env.HWPJS_TEST_WASM_SHA256 ?? '', /^[a-f0-9]{64}$/u);
  assert.equal(hash(await readFile(wasm)), process.env.HWPJS_TEST_WASM_SHA256);
  const directory = await mkdtemp(join(tmpdir(), 'hwpjs-hwpx-chart-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const text = join(directory, 'text.txt');
  const seeded = join(directory, 'seeded.hwpx');
  const input = join(directory, 'source.hwpx');
  const cliOutput = join(directory, 'cli.hwpx');
  const mcpOutput = join(directory, 'mcp.hwpx');
  const wrongExpected = join(directory, 'wrong-expected.hwpx');
  const divergent = join(directory, 'divergent.hwpx');
  const rejected = join(directory, 'rejected.hwpx');
  await writeFile(text, '차트 예제');
  runCLI(['create', '--format', 'hwpx', '--text-file', text, '--output', seeded]);
  const structure = runCLI(['read', seeded, '--view', 'structure']).stdout;
  const body = structure.match(/^Paragraph s0:p(\d+) \(native paragraph=\d+\): 차트 예제$/mu);
  assert.ok(body, structure);
  const paragraph = Number(body[1]);
  const before = runCLI(['paragraph', seeded, '--target', `s0:p${paragraph}`]).stdout;
  const raw = before.match(/^expectedText \(JSON ASCII\):\n(.+)$/mu);
  assert.ok(raw);
  apply(seeded, input, hash(await readFile(seeded)), [
    {
      kind: 'chart-create',
      coordinates: 'current-transaction',
      selector: { section: 0, paragraph },
      unit: 0,
      expectedText: JSON.parse(raw[1]),
      payload: {
        size: { width: 14000, height: 8000 },
        data: { categories: ['A', 'B'], series: [{ name: 'S', values: ['1.50', '2.25'] }] },
        chart: { kind: 'barChart', bar_direction: 'col', grouping: 'clustered' },
      },
    },
  ]);
  const original = await readFile(input);
  const sourceSha = hash(original);
  runOracle(input);
  const reference = chartReference(input);
  const details = runCLI(['object', input, '--ref', reference]).stdout;
  assert.match(details, /값 순번: 1\nkind: string_literal\nindex: 1\nvalue: B/u);
  assert.match(details, /값 순번: 2\nkind: numeric_literal\nindex: 0\nvalue: 1\.50/u);
  const operation = {
    kind: 'chart-data-edit',
    coordinates: 'current-transaction',
    reference,
    edits: [
      { point: 1, expected: 'B', value: '증가' },
      { point: 2, expected: '1.50', value: '-7.25' },
    ],
  };
  apply(input, cliOutput, sourceSha, [operation]);
  const editedReference = chartReference(cliOutput);
  assert.notEqual(editedReference, reference);
  const edited = runCLI(['object', cliOutput, '--ref', editedReference]).stdout;
  assert.match(edited, /value: 증가/u);
  assert.match(edited, /value: -7\.25/u);
  const mismatch = apply(
    input,
    wrongExpected,
    sourceSha,
    [
      {
        ...operation,
        edits: [{ point: 2, expected: '1.5', value: '-7.25' }],
      },
    ],
    false,
  );
  assert.match(mismatch.stderr, /ChartPointExpectedMismatch/u);
  assert.match(mismatch.stderr, /published: false/u);
  runOracle('--diverge', input, divergent);
  const divergentBytes = await readFile(divergent);
  const refused = apply(
    divergent,
    rejected,
    hash(divergentBytes),
    [
      {
        ...operation,
        reference: chartReference(divergent),
        edits: [{ point: 2, expected: '-7.25', value: '3.5' }],
      },
    ],
    false,
  );
  assert.match(refused.stderr, /ChartRepresentationMismatch/u);
  assert.match(refused.stderr, /published: false/u);
  assert.deepEqual(await readFile(divergent), divergentBytes);
  const client = new Client({ name: 'hwpx-chart-e2e', version: '1' }, { capabilities: {} });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [mcp, ...(mcp === cli ? ['mcp'] : []), '--wasm', wasm],
      }),
    );
    const reply = await client.callTool({
      name: 'apply_document_changes',
      arguments: {
        inputPath: input,
        outputPath: mcpOutput,
        expectedSha256: sourceSha,
        operations: [operation],
      },
    });
    assert.notEqual(reply.isError, true, JSON.stringify(reply));
  } finally {
    await client.close();
  }
  for (const output of [wrongExpected, rejected])
    await assert.rejects(readFile(output), { code: 'ENOENT' });
  assert.deepEqual(await readFile(input), original);
  assert.deepEqual(await readFile(cliOutput), await readFile(mcpOutput));
  runOracle(input, cliOutput);
});

test('CLI and MCP create HWPX combo charts with shared and right-side axes', async (t) => {
  assert.ok(wasm, 'HWPJS_TEST_WASM required');
  assert.equal(hash(await readFile(wasm)), process.env.HWPJS_TEST_WASM_SHA256);
  const directory = await mkdtemp(join(tmpdir(), 'hwpjs-hwpx-combo-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const text = join(directory, 'text.txt');
  const input = join(directory, 'source.hwpx');
  await writeFile(text, '조합 차트');
  runCLI(['create', '--format', 'hwpx', '--text-file', text, '--output', input]);
  const source = await readFile(input);
  const sourceSha = hash(source);
  const structure = runCLI(['read', input, '--view', 'structure']).stdout;
  const paragraph = Number(structure.match(/^Paragraph s0:p(\d+) .*: 조합 차트$/mu)?.[1]);
  assert.ok(Number.isInteger(paragraph), structure);
  const raw = runCLI(['paragraph', input, '--target', `s0:p${paragraph}`]).stdout;
  const expectedText = JSON.parse(raw.match(/^expectedText \(JSON ASCII\):\n(.+)$/mu)?.[1]);

  const client = new Client({ name: 'hwpx-combo-e2e', version: '1' }, { capabilities: {} });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [mcp, ...(mcp === cli ? ['mcp'] : []), '--wasm', wasm],
    }),
  );
  t.after(() => client.close());
  const { tools } = await client.listTools();
  const tool = tools.find(({ name }) => name === 'apply_document_changes');
  assert.match(JSON.stringify(tool?.inputSchema), /secondary_axis/u);
  const applyMcp = (outputPath, operation) =>
    client.callTool({
      name: 'apply_document_changes',
      arguments: {
        inputPath: input,
        outputPath,
        expectedSha256: sourceSha,
        operations: [operation],
      },
    });

  for (const mode of ['shared', 'dual']) {
    const dual = mode === 'dual';
    const operation = {
      kind: 'chart-create',
      coordinates: 'current-transaction',
      selector: { section: 0, paragraph },
      unit: 0,
      expectedText,
      payload: {
        size: { width: 14000, height: 8000 },
        data: {
          categories: ['가', '나'],
          series: [
            { name: '막대', values: ['1.50', '2e1'], family: 'column', value_axis: 'primary' },
            {
              name: '꺾은선',
              values: ['1000', '1500'],
              family: 'line',
              value_axis: dual ? 'secondary' : 'primary',
            },
          ],
          combo: dual ? { secondary_axis: { minimum: '900', maximum: '1700' } } : {},
        },
      },
    };
    const cliOutput = join(directory, `${mode}-cli.hwpx`);
    const mcpOutput = join(directory, `${mode}-mcp.hwpx`);
    apply(input, cliOutput, sourceSha, [operation]);
    const reply = await applyMcp(mcpOutput, operation);
    assert.notEqual(reply.isError, true, JSON.stringify(reply));
    const saved = await readFile(cliOutput);
    assert.deepEqual(await readFile(mcpOutput), saved);
    assert.ok(chartReference(cliOutput));
    runOracle('--combo', cliOutput, mode);
    t.diagnostic(`${mode}: CLI/MCP saved ${saved.length} identical bytes, SHA-256 ${hash(saved)}`);

    const invalid = structuredClone(operation);
    if (dual) invalid.payload.data.series[1].values[0] = '899';
    else invalid.payload.chart = { kind: 'lineChart', grouping: 'standard' };
    const rejectedCli = join(directory, `${mode}-rejected-cli.hwpx`);
    const rejectedMcp = join(directory, `${mode}-rejected-mcp.hwpx`);
    apply(input, rejectedCli, sourceSha, [invalid], false);
    assert.equal((await applyMcp(rejectedMcp, invalid)).isError, true);
    for (const output of [rejectedCli, rejectedMcp])
      await assert.rejects(readFile(output), { code: 'ENOENT' });
  }
  assert.deepEqual(await readFile(input), source);
});
