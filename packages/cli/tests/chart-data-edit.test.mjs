import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { applyDocumentOperations, validateDocumentOperations } from '../src/document-operations.ts';
import { createFiles } from '../src/files.ts';
import { runCLI } from '../src/main.ts';
import { openDocument, read } from '../src/engine.ts';
import { createCanvasKitHwp5ChartCanvasProvider } from '../src/hwp5-chart-canvaskit.ts';
import { extendedDocumentTools } from '../src/mcp/extended-tools.ts';

const assets = new URL('../../../skills/hwpjs/assets/hwpjs/', import.meta.url);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const chartEdit = (reference, expected = '1.00', value = '3.50') => ({
  kind: 'chart-data-edit',
  coordinates: 'current-transaction',
  reference,
  edits: [{ value: { series: 0, category: 0, expected, value } }],
});

test('chart-data-edit validates source-bound reference and SDK DTO before open', async () => {
  const reference = `hwpjs-object:${'a'.repeat(64)}/hwp5/s0/drawing/7`;
  const edit = chartEdit(reference);
  const validation = (value) => validateDocumentOperations([value]);
  assert.doesNotThrow(() => validation(edit));
  assert.doesNotThrow(() =>
    validation({
      ...edit,
      edits: [{ coordinate: { series: 0, point: 0, axis: 'x', expected: '2.00', value: '-2' } }],
    }),
  );
  for (const malformed of [
    { ...edit, reference: reference.replace('/drawing/', '/chart/') },
    { ...edit, reference: reference.replace('/hwp5/', '/hwpx/') },
    { ...edit, edits: [] },
    { ...edit, edits: [edit.edits[0], edit.edits[0]] },
    { ...edit, lease: {} },
    { ...edit, png: [] },
    { ...edit, edits: [{ value: { series: 0, category: 0, expected: 1, value: '2' } }] },
  ])
    assert.throws(() => validation(malformed));
  const input = {
    bytes: Uint8Array.of(1),
    wasm: Uint8Array.of(1),
    expectedSha256: 'a'.repeat(64),
    operations: [edit, edit],
  };
  await assert.rejects(
    applyDocumentOperations(input, {
      openDocument: () => assert.fail('unexpected open'),
    }),
    /ChartDataEditMustBeFirstAndUnique/,
  );
});

test('MCP accepts the shared chart edit shape and preserves raw literal spellings', async () => {
  const reference = `hwpjs-object:${'a'.repeat(64)}/hwp5/s0/drawing/7`;
  let called;
  const tool = extendedDocumentTools({
    wasm: [],
    invoke: async (args) => {
      called = args;
      return { content: [] };
    },
  }).find(({ name }) => name === 'apply_document_changes');
  const input = {
    inputPath: 'source.hwp',
    outputPath: 'edited.hwp',
    expectedSha256: 'a'.repeat(64),
    operations: [chartEdit(reference)],
  };
  await tool.invoke(tool.config.inputSchema.parse(input), {});
  const argument = called.find((value) => value.startsWith('--operations='));
  assert.deepEqual(JSON.parse(argument.slice('--operations='.length)), input.operations);
});

test('real HWP5 percent-stacked SDK edits literal with a freshly painted PNG and atomic failures', async (t) => {
  const [wasm, source, compressedFont] = await Promise.all([
    readFile(new URL('hwpjs.wasm', assets)),
    readFile(
      new URL(
        '../../../tools/pages-demo/fixtures/hwp5-chart-create-percent-stacked-bar.hwp',
        import.meta.url,
      ),
    ),
    readFile(new URL('chart-sans-kr.otf.gz', assets)),
  ]);
  const init = createRequire(import.meta.url)(fileURLToPath(new URL('chart-canvas.cjs', assets)));
  const canvasProvider = await createCanvasKitHwp5ChartCanvasProvider({
    initialize: () =>
      init({ locateFile: () => fileURLToPath(new URL('chart-canvas.wasm', assets)) }),
    loadFont: async () => gunzipSync(compressedFont),
  });
  const expectedSha256 = hash(source);
  const { model } = await read({ bytes: source, wasm });
  const drawings = model.sections
    .flatMap(({ body }) => body)
    .filter(({ reference }) => reference?.includes('/drawing/'));
  assert.equal(drawings.length, 1);
  const reference = drawings[0].reference;
  async function capture(bytes) {
    const document = await openDocument({ bytes, wasm });
    try {
      assert.equal(document.format, 'hwp5');
      document.sdk.enableHistoryV2();
      const { candidates } = document.sdk.hwp5ChartCandidates();
      assert.equal(candidates.length, 1);
      const [{ section, owner, resource }] = candidates;
      return { capture: document.sdk.captureHwp5ChartData(section, owner.control_node), resource };
    } finally {
      await document.close();
    }
  }
  const original = await capture(source);
  assert.equal(original.capture.profile, 'spec24_percent_stacked_bar_literals_v1');
  const current = original.capture.literals.series[0].values[0];
  const edit = chartEdit(reference, current, '125.50');
  const pngs = [];
  let opened;
  let staleDuringEncode = false;
  let saves = 0;
  let closes = 0;
  const dependencies = {
    hwp5ChartCanvasProvider: {
      createCanvas(width, height) {
        const canvas = canvasProvider.createCanvas(width, height);
        const encode = canvas.convertToBlob.bind(canvas);
        canvas.convertToBlob = async (options) => {
          const blob = await encode(options);
          pngs.push(new Uint8Array(await blob.arrayBuffer()));
          if (staleDuringEncode) {
            const raw = opened.sdk.text(0, 0);
            opened.sdk.splice({
              section: 0,
              paragraph: 0,
              startUnit: raw.length - 1,
              endUnit: raw.length - 1,
              text: 'stale',
            });
          }
          return blob;
        };
        return canvas;
      },
    },
    async openDocument(options) {
      opened = await openDocument(options);
      const { save, close } = opened;
      return {
        ...opened,
        save(options) {
          saves++;
          return save(options);
        },
        close() {
          closes++;
          return close();
        },
      };
    },
  };
  const run = (operations, allowStaleLayout = true) =>
    applyDocumentOperations(
      {
        bytes: source,
        wasm,
        expectedSha256,
        operations,
        allowStaleLayout,
      },
      dependencies,
    );

  const noop = await run([chartEdit(reference, current, current)], false);
  assert.equal(noop.changed, false);
  assert.equal(noop.layoutRequiresReflow, false);
  assert.deepEqual(Buffer.from(noop.bytes), source);
  await assert.rejects(run([chartEdit(reference, current + '0')]), /ChartLiteralExpectedMismatch/);
  await assert.rejects(
    run([chartEdit(reference.replace(expectedSha256, '0'.repeat(64)), current)]),
    /StaleObjectReference/,
  );
  assert.equal(pngs.length, 0);
  assert.equal(saves, 0);
  staleDuringEncode = true;
  await assert.rejects(run([edit]), /StaleChart(CreatePreview|LiteralCapture)/);
  staleDuringEncode = false;
  const badSplice = {
    kind: 'splice',
    coordinates: 'current-transaction',
    section: 0,
    paragraph: 0,
    startUnit: 0,
    endUnit: 1,
    expectedRangeText: '!',
    text: '?',
  };
  await assert.rejects(run([edit, badSplice]), /OperationRangePreconditionFailed/);
  assert.equal(pngs.length, 2);
  assert.equal(saves, 0);
  const result = await run([edit]);
  assert.equal(result.changed, true);
  assert.equal(result.appliedOperations, 1);
  assert.equal(saves, 1);
  assert.equal(closes, 6);
  assert.deepEqual([...pngs.at(-1).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const edited = await capture(result.bytes);
  assert.equal(edited.capture.literals.series[0].values[0], '125.50');
  assert.notDeepEqual(edited.resource.resource_sha256, original.resource.resource_sha256);
  assert.equal(edited.resource.presentation_streams, original.resource.presentation_streams);
  const directory = await mkdtemp(join(tmpdir(), 'hwpjs-chart-data-edit-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, 'source.hwp'), source);
  await writeFile(join(directory, 'engine.wasm'), wasm);
  const stderr = [];
  const code = await runCLI(
    [
      'apply',
      'source.hwp',
      '--wasm=engine.wasm',
      '--output=refused.hwp',
      `--expect-sha256=${expectedSha256}`,
      '--allow-stale-layout',
      `--operations=${JSON.stringify([edit, badSplice])}`,
    ],
    {
      files: createFiles({ cwd: () => directory }),
      io: {
        stdout: { write: () => assert.fail('unexpected publication') },
        stderr: {
          write: (text) => {
            stderr.push(text);
          },
        },
      },
      hwp5ChartCanvasProvider: canvasProvider,
    },
  );
  assert.equal(code, 1);
  assert.match(stderr.join(''), /OperationRangePreconditionFailed/);
  await assert.rejects(readFile(join(directory, 'refused.hwp')), { code: 'ENOENT' });
  assert.deepEqual(await readFile(join(directory, 'source.hwp')), source);
  assert.equal(hash(source), expectedSha256);
});
