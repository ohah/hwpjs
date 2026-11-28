// Controlled transaction boundaries and a separate real SDK test with a controlled Canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { createNewDocumentBytes } from '../../../js/new-document.mjs';
import { chartPreviewPrimitives } from '../../../web/preview/chart-preview-primitives.mjs';
import { openDocument } from '../src/engine.ts';
import { createFiles } from '../src/files.ts';
import { runCLI } from '../src/main.ts';
import { documentTools } from '../src/mcp/tools.ts';
import type { Hwp5ChartCanvasProvider } from '../src/types/native-document.ts';

import { applyDocumentOperations, validateDocumentOperations } from '../src/document-operations.ts';
import {
  checkedChartCreateRequest,
  checkedEquationInsertRequest,
} from '../../../js/hwpx-inline-object-insert.mjs';
const sha = 'a'.repeat(64);
const equation = () => ({
  script: 'x+y',
  width: 6000,
  height: 2000,
  baseLine: 80,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
});
const chart = () => ({
  size: { width: 6000, height: 2000 },
  data: { categories: ['A'], series: [{ name: 'S', values: ['1.50'] }] },
});
const createOp = (kind = 'chart-create', selector: any = { section: 1, paragraph: 4 }) => ({
  kind,
  coordinates: 'current-transaction',
  selector,
  unit: 3,
  expectedText: '앞😀뒤',
  payload: kind === 'chart-create' ? chart() : equation(),
});
const table = () => ({
  kind: 'table-insert',
  coordinates: 'current-transaction',
  section: 1,
  paragraph: 3,
  unit: 0,
  rows: 2,
  columns: 2,
  width: 20000,
  rowHeight: 4000,
  resources: { paragraph: 0, character: 0, style: 0, border_fill: 1 },
});
function host(options: any = {}) {
  const events: any[] = [],
    requests: any[] = [];
  let edited = false,
    revision = 0;
  const sdk: any = {
    inlineObjectPlacementVersion: () => (options.old ? 0 : 1),
    supportsChartCreationAbi: () => true,
    supportsEquationInsertionAbi: () => true,
    chartCreateProfileVersion: () => 1,
    enableHistoryV2() {
      events.push('history');
    },
    insertTable() {
      events.push('table');
      edited = true;
      revision++;
      return '9007199254740993';
    },
    anchorText() {
      throw Error('MustUseOwnerObservation');
    },
    inlineObjectOwner(selector: any) {
      events.push({ query: structuredClone(selector) });
      return {
        schemaVersion: 1,
        section: selector.section,
        ...('paragraph' in selector ? { paragraph: selector.paragraph } : {}),
        expected_text: options.wrongText ? 'changed' : '앞😀뒤',
        owner: selector.created_cell
          ? {
              kind: 'createdCell',
              identity: selector.created_cell.identity,
              row: selector.created_cell.row,
              column: selector.created_cell.column,
              binding: { session: 's1', revision, serial: String(revision) },
            }
          : {
              kind: 'sourceCell',
              table_node: 5,
              list_node: 8,
              binding: { session: 's1', revision, serial: String(revision) },
            },
      };
    },
    createChart(request: any) {
      events.push('chart');
      requests.push(checkedChartCreateRequest(request));
      edited = true;
      revision++;
      return options.ambiguous
        ? { application: 'unknown', changed: null, error: 'NativeUnknown' }
        : { nativeCode: 1, application: 'applied', changed: true };
    },
    insertEquation(request: any) {
      events.push('equation');
      requests.push(checkedEquationInsertRequest(request));
      edited = true;
      revision++;
      return { nativeCode: 1, application: 'applied', changed: true };
    },
  };
  const document: any = {
    format: options.hwp5 ? 'hwp5' : 'hwpx',
    sourceSha256: sha,
    sectionCount: 2,
    sdk,
    save() {
      events.push('save');
      return new Uint8Array([edited ? 2 : 1]);
    },
    close() {
      events.push('close');
      if (options.closeFail) throw Error('CloseFailed');
    },
  };
  return {
    events,
    requests,
    document,
    async run(operations: any[]) {
      return applyDocumentOperations(
        { bytes: new Uint8Array([1]), wasm: new Uint8Array([1]), expectedSha256: sha, operations },
        {
          async openDocument() {
            events.push('open');
            if (options.mutate) options.mutate();
            return document;
          },
        },
      );
    },
  };
}
for (const kind of ['chart-create', 'equation-insert'])
  test(`CLI controlled transaction ${kind} uses source-cell Native owner and one final publication`, async () => {
    const h = host();
    const result = await h.run([createOp(kind)]);
    assert.equal(result.appliedOperations, 1);
    assert.equal(result.layoutRequiresReflow, true);
    assert.deepEqual([...result.bytes], [2]);
    const query = h.events.findIndex((e) => typeof e === 'object' && e.query);
    assert.equal(h.events[query + 1], kind === 'chart-create' ? 'chart' : 'equation');
    assert.equal(h.events.filter((e) => e === 'save').length, 1);
    assert.equal(h.events.at(-1), 'close');
    assert.equal(
      kind === 'chart-create' ? h.requests[0].target.owner.kind : h.requests[0].owner.kind,
      'sourceCell',
    );
  });
for (const kind of ['chart-create', 'equation-insert'])
  test(`CLI controlled transaction ${kind} resolves prior table identity without fake paragraph`, async () => {
    const h = host();
    const operation = createOp(kind, {
      section: 1,
      created_cell: { operation: 0, row: 0, column: 1 },
    });
    const result = await h.run([table(), operation]);
    assert.equal(result.appliedOperations, 2);
    assert.equal(result.operationResults[0].identity, '9007199254740993');
    const request = kind === 'chart-create' ? h.requests[0].target : h.requests[0];
    assert.equal(Object.hasOwn(request, 'paragraph'), false);
    assert.equal(request.owner.kind, 'createdCell');
    assert.equal(request.owner.identity, '9007199254740993');
    assert.deepEqual(h.events.find((e) => typeof e === 'object').query, {
      section: 1,
      created_cell: { identity: '9007199254740993', row: 0, column: 1 },
    });
  });
test('CLI captures lexical payload and selector before asynchronous open', async () => {
  const operation = createOp();
  const h = host({
    mutate() {
      operation.payload.data.series[0].values[0] = '999';
      operation.selector.paragraph = 99;
    },
  });
  await h.run([operation]);
  assert.equal(h.requests[0].data.series[0].values[0], '1.50');
  assert.equal(h.requests[0].target.paragraph, 4);
});
test('old capability refuses whole plan before prior table mutation', async () => {
  const h = host({ old: true });
  await assert.rejects(
    h.run([
      table(),
      createOp('chart-create', { section: 1, created_cell: { operation: 0, row: 0, column: 1 } }),
    ]),
    /InlineObjectPlacementUnavailable/,
  );
  assert.deepEqual(h.events, ['open', 'close']);
});
test('HWP5 refuses HWPX chart and equation payloads independently of HWPX ABI', async () => {
  const h = host({ hwp5: true });
  for (const kind of ['chart-create', 'equation-insert'])
    await assert.rejects(h.run([createOp(kind)]), /Hwp5InlineObjectCreationUnavailable/);
  assert.deepEqual(h.events, ['open', 'close', 'open', 'close']);
});
test('wrong current text after prior table creates no output and closes the isolated session', async () => {
  const h = host({ wrongText: true });
  await assert.rejects(
    h.run([
      table(),
      createOp('chart-create', { section: 1, created_cell: { operation: 0, row: 0, column: 1 } }),
    ]),
    /OperationTextPreconditionFailed/,
  );
  assert(!h.events.includes('chart'));
  assert(!h.events.includes('save'));
  assert.equal(h.events.at(-1), 'close');
});
test('ambiguous primitive completion is not retried or saved', async () => {
  const h = host({ ambiguous: true });
  await assert.rejects(h.run([createOp()]), /NativeUnknown/);
  assert.equal(h.events.filter((e) => e === 'chart').length, 1);
  assert(!h.events.includes('save'));
  assert.equal(h.events.at(-1), 'close');
});
test('creation failure and close failure preserve both errors', async () => {
  const h = host({ ambiguous: true, closeFail: true });
  await assert.rejects(h.run([createOp()]), (error: any) => {
    assert.equal(error.message, 'DocumentOperationsAndCloseFailed');
    assert.equal(error.errors[0].message, 'NativeUnknown');
    assert.equal(error.errors[1].message, 'CloseFailed');
    return true;
  });
});
test('invalid prior-operation references refuse before open or mutation', async () => {
  for (const operation of [0, 1, 2]) {
    const op = createOp('chart-create', {
      section: 1,
      created_cell: { operation, row: 0, column: 1 },
    });
    assert.throws(() => validateDocumentOperations([op]), /InvalidCreatedTableOperationReference/);
  }
  assert.throws(
    () =>
      validateDocumentOperations([
        createOp(),
        createOp('chart-create', { section: 1, created_cell: { operation: 0, row: 0, column: 1 } }),
      ]),
    /InvalidCreatedTableOperationReference/,
  );
  for (const created_cell of [
    { operation: 0, row: 2, column: 1 },
    { operation: 0, row: 0, column: 2 },
  ])
    assert.throws(
      () =>
        validateDocumentOperations([
          table(),
          createOp('chart-create', { section: 1, created_cell }),
        ]),
      /InvalidCreatedTableOperationReference/,
    );
  const first = table();
  first.section = 0;
  assert.throws(
    () =>
      validateDocumentOperations([
        first,
        createOp('chart-create', { section: 1, created_cell: { operation: 0, row: 0, column: 1 } }),
      ]),
    /InvalidCreatedTableOperationReference/,
  );
});
test('operation refuses caller-minted proof mixed addresses malformed unit and unknown keys', () => {
  const operation = createOp();
  for (const selector of [
    { section: 1, paragraph: 4, owner: { kind: 'body' } },
    { section: 1, paragraph: 4, created_cell: { identity: '1', row: 0, column: 0 } },
    { section: 1, created_cell: { identity: '1', operation: 0, row: 0, column: 0 } },
  ])
    assert.throws(() => validateDocumentOperations([{ ...operation, selector }]));
  assert.throws(
    () => validateDocumentOperations([{ ...operation, unit: 2 }]),
    /InvalidScalarBoundary/,
  );
  assert.throws(() => validateDocumentOperations([{ ...operation, unit: -0 }]));
  assert.throws(() => validateDocumentOperations([{ ...operation, physical_paragraph: 1 }]));
});

const hwp5Chart = (expectedText = '앞😀뒤\r', unit = 3) => ({
  kind: 'chart-create',
  coordinates: 'current-transaction',
  selector: { section: 0, paragraph: 0 },
  unit,
  expectedText,
  payload: {
    profile: 'spec24-registered-png-presentation-stacked-column-v1',
    width: 7200,
    height: 7200,
    preview: { width: 256, height: 256 },
    categories: ['A', 'B'],
    series: [
      { name: 'S1', values: [2, -3] },
      { name: 'S2', values: [-4, 5] },
    ],
  },
});
const splice = (text: string) => ({
  kind: 'splice',
  coordinates: 'current-transaction',
  section: 0,
  paragraph: 0,
  startUnit: 0,
  endUnit: 0,
  expectedRangeText: '',
  text,
});

test('HWP5 chart admits only a provider-owned transaction and refuses character-extension mixing', async () => {
  const input = {
    bytes: Uint8Array.of(1),
    wasm: Uint8Array.of(1),
    expectedSha256: sha,
    operations: [splice('first'), hwp5Chart()],
  };
  const dependencies = {
    async openDocument(): Promise<never> {
      assert.fail('unexpected session open');
    },
  };
  await assert.rejects(
    applyDocumentOperations(input, dependencies),
    /Hwp5ChartCanvasProviderUnavailable/,
  );
  await assert.rejects(
    applyDocumentOperations(
      {
        ...input,
        operations: [
          ...input.operations,
          {
            kind: 'character-properties',
            coordinates: 'current-transaction',
            section: 0,
            paragraph: 0,
            startUnit: 0,
            endUnit: 1,
            expectedRangeText: 'a',
            properties: { textColor: '#123456' },
          },
        ],
      },
      {
        ...dependencies,
        hwp5ChartCanvasProvider: { createCanvas: () => assert.fail('unexpected renderer') },
      },
    ),
    /Hwp5ChartCharacterExtensionMixUnavailable/,
  );
});

test('HWP5 chart validates body selector, scalar boundary and a profile-specific payload', () => {
  const operation = hwp5Chart();
  assert.deepEqual(JSON.parse(JSON.stringify(validateDocumentOperations([operation]))), [
    operation,
  ]);
  for (const invalid of [
    { ...operation, unit: 2 },
    { ...operation, affinity: 'backward' },
    { ...operation, selector: { section: 0, created_cell: { operation: 0, row: 0, column: 0 } } },
    { ...operation, payload: { ...operation.payload, preview: { width: 256, height: 255 } } },
    { ...operation, payload: { ...operation.payload, imageBytes: [1, 2] } },
  ])
    assert.throws(() => validateDocumentOperations([invalid]));
});

// Controlled PNG encoder for SDK transport, with no global Canvas installation.
function controlledPng(width: number, height: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const chunk = (name: string, data: Buffer) => {
    const bytes = Buffer.alloc(12 + data.length);
    bytes.writeUInt32BE(data.length);
    bytes.write(name, 4);
    data.copy(bytes, 8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
    return bytes;
  };
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc((width * 3 + 1) * height))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('real HWP5 SDK with injected Canvas awaits chart commit before later mutation and atomic publication', async (t) => {
  // This tracked Skill artifact is capability 18. The Canvas is controlled, so this
  // test covers actual WASM history/serialization and the SDK painter/encoder contract.
  const wasm = await readFile(
    new URL('../../../skills/hwpjs/assets/hwpjs/hwpjs.wasm', import.meta.url),
  );
  const source = await createNewDocumentBytes(wasm, 'hwp5');
  const initial = await openDocument({ bytes: source, wasm });
  if (initial.format !== 'hwp5') assert.fail('unexpected source format');
  assert.equal(initial.sdk.chartCreateProfileVersion(), 18);
  const sourceText = initial.sdk.text(0, 0);
  initial.close();

  const directory = await mkdtemp(join(tmpdir(), 'hwpjs-cli-chart-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, 'input.hwp'), source);
  await writeFile(join(directory, 'engine.wasm'), wasm);
  const sha256 = createHash('sha256').update(source).digest('hex');
  const stderr: string[] = [];
  const stdout: string[] = [];
  let fills = 0;
  let renders = 0;
  let failEncode = false;
  const provider: Hwp5ChartCanvasProvider = {
    createCanvas(width, height) {
      renders++;
      assert.deepEqual([width, height], [256, 256]);
      return {
        width,
        height,
        getContext(kind) {
          assert.equal(kind, '2d');
          return new Proxy(
            {},
            {
              get(target, key) {
                if (Object.hasOwn(target, key)) return Reflect.get(target, key);
                if (key === 'measureText') return (text: string) => ({ width: text.length * 6 });
                if (key === 'fillRect')
                  return () => {
                    fills++;
                  };
                return () => {};
              },
            },
          );
        },
        async convertToBlob({ type }) {
          assert.equal(type, 'image/png');
          await new Promise<void>((resolve) => setImmediate(resolve));
          if (failEncode) throw new Error('TestChartEncoderFailure');
          return new Blob([Uint8Array.from(controlledPng(width, height))], { type });
        },
      };
    },
  };
  const invoke = (
    output: string,
    operations: unknown[],
    activeProvider?: Hwp5ChartCanvasProvider,
    allowStaleLayout = true,
  ) =>
    runCLI(
      [
        'apply',
        'input.hwp',
        '--wasm=engine.wasm',
        `--output=${output}`,
        `--expect-sha256=${sha256}`,
        `--operations=${JSON.stringify(operations)}`,
        ...(allowStaleLayout ? ['--allow-stale-layout'] : []),
      ],
      {
        files: createFiles({ cwd: () => directory }),
        io: {
          stdout: {
            write: (text) => {
              stdout.push(text);
            },
          },
          stderr: {
            write: (text) => {
              stderr.push(text);
            },
          },
        },
        hwp5ChartCanvasProvider: activeProvider,
      },
    );

  // The first splice replaces neither the section prefix nor the final CR.
  const beforeChart = {
    ...splice('앞'),
    startUnit: sourceText.length - 1,
    endUnit: sourceText.length - 1,
  };
  const currentText = sourceText.slice(0, -1) + '앞\r';
  const chart = hwp5Chart(currentText, currentText.length - 1);
  // A second chart must observe the first chart's inserted inline control. Using
  // the pre-insertion witness here forces a failure only after the first commit.
  const mixed = [beforeChart, chart, chart];
  assert.equal(await invoke('missing.hwp', mixed), 1);
  assert.match(stderr.at(-1)!, /Hwp5ChartCanvasProviderUnavailable/);
  assert.equal(await invoke('late.hwp', mixed, provider), 1);
  assert.match(stderr.at(-1)!, /OperationTextPreconditionFailed/);
  assert.equal(renders, 1);
  failEncode = true;
  assert.equal(await invoke('encoder.hwp', [beforeChart, chart], provider), 1);
  assert.match(stderr.at(-1)!, /TestChartEncoderFailure/);
  failEncode = false;
  assert.equal(await invoke('fresh.hwp', [beforeChart, chart], provider, false), 1);
  assert.match(stderr.at(-1)!, /LayoutReflowRequired/);
  assert.equal(await invoke('created.hwp', [beforeChart, chart], provider), 0, stderr.join(''));
  assert.equal(renders, 4);
  assert.ok(fills > 0);
  assert.match(stdout.at(-1)!, /layoutRequiresReflow: true\nappliedOperations: 2/);
  for (const name of ['missing', 'late', 'encoder', 'fresh'])
    await assert.rejects(readFile(join(directory, name + '.hwp')), { code: 'ENOENT' });
  const mcp = documentTools({
    wasmPath: join(directory, 'engine.wasm'),
    cliDependencies: { hwp5ChartCanvasProvider: provider },
  }).find((tool) => tool.name === 'apply_document_changes');
  assert.ok(mcp);
  const mcpInput = mcp.config.inputSchema.parse({
    inputPath: join(directory, 'input.hwp'),
    outputPath: join(directory, 'mcp.hwp'),
    expectedSha256: sha256,
    operations: [
      beforeChart,
      {
        ...chart,
        payload: {
          ...chart.payload,
          profile: 'spec24-registered-png-presentation-stacked-bar-v1',
        },
      },
    ],
    allowStaleLayout: true,
  });
  const mcpResult = await mcp.invoke(mcpInput, {} as Parameters<typeof mcp.invoke>[1]);
  assert.notEqual(mcpResult.isError, true, JSON.stringify(mcpResult));
  assert.deepEqual(await readFile(join(directory, 'input.hwp')), Buffer.from(source));
  for (const [file, direction] of [
    ['created.hwp', 'col'],
    ['mcp.hwp', 'bar'],
  ]) {
    const reopened = await openDocument({ bytes: await readFile(join(directory, file)), wasm });
    try {
      if (reopened.format !== 'hwp5') assert.fail('unexpected output format');
      const { candidates } = reopened.sdk.hwp5ChartCandidates();
      assert.equal(candidates.length, 1);
      const row = candidates[0];
      assert.equal(row.resource.state, 'modern_chart');
      assert.ok(row.resource.presentation_streams > 0);
      const display = reopened.sdk.hwp5ChartDisplay(row.section, row.owner.control_node);
      assert.equal(display.data.plot_settings[0].grouping.value, 'stacked');
      assert.equal(display.data.plot_settings[0].direction.value, direction);
      const primitives = chartPreviewPrimitives(display.data);
      assert.equal(primitives.state, 'ready');
      assert.deepEqual(
        primitives.bars.map(({ start_value, end_value }) => [start_value, end_value]),
        [
          [0, 2],
          [0, -3],
          [0, -4],
          [0, 5],
        ],
      );
    } finally {
      reopened.close();
    }
  }
});
