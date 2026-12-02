import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEditor,
  createHwpxChartSeriesStructureEditor,
  REDO_COMMAND,
  UNDO_COMMAND,
} from '../../../packages/core/src/index.ts';
import { createReaderRuntimeFactory } from '../../../packages/core/src/runtime.ts';
import { createCfbReader } from '../../../js/cfb.mjs';
import { createChartDataController } from '../src/chart-data-controller.ts';
import { createChartDataPort } from '../src/chart-data-port.ts';
import { createChartSeriesStructurePort } from '../src/chart-series-structure-port.ts';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const runtimeFactory = createReaderRuntimeFactory({ wasmModule: await WebAssembly.compile(wasm) });
const chartPath = 'Chart/hwpjs-created-0.xml';
const olePath = 'BinData/hwpjs-created-chart-0.ole';

// The preview fixture deliberately leaves the OLE copy alone. Compose a matched
// pair for edit tests using the existing CFB writer and an independent ZIP reader.
async function fixture(variant) {
  const preview = execFileSync('python3', ['tests/canvas/hwpx-combo-fixture.py', variant]);
  const parts = JSON.parse(
    execFileSync(
      'python3',
      [
        '-c',
        `
import base64, io, json, sys, zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as source:
    print(json.dumps([base64.b64encode(source.read(name)).decode() for name in sys.argv[1:]]))
`,
        chartPath,
        olePath,
      ],
      { input: preview },
    ),
  );
  const [sourceXml, envelope] = parts.map((part) => Buffer.from(part, 'base64'));
  const styled = Buffer.from(
    sourceXml
      .toString('utf8')
      .replace('<c:gapWidth', '<c:dLbls><c:showVal val="0"/></c:dLbls><c:gapWidth'),
  );
  assert.notDeepEqual(styled, sourceXml);
  assert.equal(envelope.readUInt32LE(), envelope.length - 4);
  const cfb = await createCfbReader(wasm);
  let embedded;
  try {
    cfb.parse(envelope.subarray(4), { strict: true });
    const document = cfb.document();
    const stream = document.nodes.find(({ name }) => name === 'OOXMLChartContents');
    assert.ok(stream);
    stream.content = styled;
    const payload = cfb.write(document);
    embedded = Buffer.alloc(4 + payload.length);
    embedded.writeUInt32LE(payload.length);
    embedded.set(payload, 4);
  } finally {
    cfb.close();
  }
  const input = execFileSync(
    'python3',
    [
      '-c',
      `
import base64, io, json, sys, zipfile
request = json.load(sys.stdin)
output = io.BytesIO()
with zipfile.ZipFile(io.BytesIO(base64.b64decode(request.pop("package")))) as source:
    with zipfile.ZipFile(output, "w") as target:
        target.comment = source.comment
        for info in source.infolist():
            target.writestr(info, base64.b64decode(request[info.filename])
                            if info.filename in request else source.read(info))
sys.stdout.buffer.write(output.getvalue())
`,
    ],
    {
      input: JSON.stringify({
        package: preview.toString('base64'),
        [chartPath]: styled.toString('base64'),
        [olePath]: embedded.toString('base64'),
      }),
    },
  );
  return { input, preview };
}

const save = async (editor) => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
const afterTurn = () => new Promise((resolve) => setImmediate(resolve));

async function read(editor, kind, target) {
  const reply = await editor.readResource(
    { kind, ...target },
    {
      token: editor.getEditorState().token,
    },
  );
  assert.equal(reply.error, undefined);
  return reply.chart;
}

async function viewFor(editor, target) {
  let view, completion;
  const wait = () =>
    new Promise((resolve) => {
      completion = resolve;
    });
  const port = createChartDataPort(editor);
  const series = createHwpxChartSeriesStructureEditor(editor);
  const statuses = [];
  const controller = createChartDataController({
    port,
    seriesPort: createChartSeriesStructurePort(series),
    createView(_targets, callbacks) {
      view = {
        callbacks,
        status: '',
        capture: null,
        series: null,
        focus() {},
        destroy() {},
        invalidate() {
          this.capture = null;
        },
        setBusy(busy) {
          if (!busy) completion?.();
        },
        setStatus(status) {
          this.status = status;
        },
        showCapture(capture) {
          this.capture = capture;
        },
        showSeriesDraft(capture) {
          this.series = capture;
        },
      };
      return view;
    },
    onClose() {},
    onStatus(text) {
      statuses.push(text);
      completion?.();
    },
  });
  const opened = wait();
  controller.open(target);
  await opened;
  return { view, statuses, controller, series, wait };
}

for (const variant of ['multi', 'dual']) {
  test(`existing ${variant} combo numeric dialog edits both plots and saves synchronized copies`, async () => {
    const input =
      variant === 'dual'
        ? readFileSync(
            new URL(
              '../../docs/docs/public/editor/fixtures/hwpx-editable-dual-axis-combo.hwpx',
              import.meta.url,
            ),
          )
        : (await fixture(variant)).input;
    const editor = createEditor({ runtimeFactory });
    const reopened = createEditor({ runtimeFactory });
    let dialog;
    try {
      await editor.load(input, { format: 'hwpx', editable: true });
      const [target] = editor
        .getEditorState()
        .content.chartTargets.map(({ section, wrapper }) => ({ section, wrapper }));
      const before = await read(editor, 'chart-points', target);
      const display = await read(editor, 'chart-display', target);
      assert.deepEqual(
        display.plots.map(({ kind }) => kind),
        ['barChart', 'lineChart'],
      );
      assert.equal(
        variant === 'dual'
          ? display.combo_distinct_value_axes
          : display.combo_between_category_axes,
        true,
      );
      const edits = display.plots.map(({ node }, i) => {
        const row = display.bindings.find(
          (binding) => binding.plot_node === node && binding.role === 'value',
        );
        assert.ok(row);
        return {
          point: row.point,
          value: i === 0 ? '-7.25' : variant === 'dual' ? '1200.25' : '-22.50',
        };
      });
      assert.deepEqual(
        edits.map(({ point }) => before.values.points[point].value),
        variant === 'dual' ? ['1.50', '1000'] : ['-8', '-30'],
      );
      const revision = editor.getEditorState().nativeHistoryRevision;
      dialog = await viewFor(editor, target);
      await assert.rejects(dialog.series.capture(target), /UnsupportedChartSeriesStructure/);
      assert.equal(dialog.view.series, null);
      const initialStatus = dialog.view.status;
      const values = dialog.view.capture.points.map(({ value }) => value);
      for (const edit of edits) values[edit.point] = edit.value;
      const applied = dialog.wait();
      dialog.view.callbacks.onApply(values);
      await applied;
      await afterTurn();
      assert.match(dialog.statuses.at(-1), /기존 차트 데이터를 수정/);
      assert.notEqual(editor.getEditorState().nativeHistoryRevision, revision);
      const output = await save(editor);
      const currentState = editor.getEditorState();
      const stale = await editor.requestExperimental(
        {
          kind: 'chart-points-set',
          ...target,
          expectedRevision: revision,
          expectedPair: before.pair,
          changes: edits.map(({ point, value }) => ({
            point,
            before: before.values.points[point].value,
            value,
          })),
        },
        { mutation: true, token: currentState.token },
      );
      assert.equal(stale.status, 'rejected-unapplied');
      assert.match(stale.error, /StaleChartBatch/);
      assert.equal(
        editor.getEditorState().nativeHistoryRevision,
        currentState.nativeHistoryRevision,
      );
      assert.deepEqual(await save(editor), output);
      const expected = {
        before: input.toString('base64'),
        after: output.toString('base64'),
        chart: before.pair.chart_path,
        ole: before.pair.ole_path,
        edits: edits.map(({ point, value }) => ({
          value_node: before.values.points[point].value_node,
          kind: before.values.points[point].kind,
          value,
        })),
      };
      for (const flags of [[], ['-O']])
        execFileSync('python3', [...flags, 'tools/hwpx-chart-session-oracle.py'], {
          input: JSON.stringify(expected),
          timeout: 10000,
        });
      // Byte oracle independent of the chart node ordinals: the two source
      // lexemes are unique and all XML surrounding them must remain identical.
      execFileSync(
        'python3',
        [
          '-c',
          `
import base64, io, json, sys, zipfile
req = json.load(sys.stdin)
with zipfile.ZipFile(io.BytesIO(base64.b64decode(req["before"]))) as old:
    expected = old.read(req["chart"])
with zipfile.ZipFile(io.BytesIO(base64.b64decode(req["after"]))) as new:
    actual = new.read(req["chart"])
for old, new in req["lexemes"]:
    original = ("<c:v>" + old + "</c:v>").encode()
    if expected.count(original) != 1:
        raise ValueError("Ambiguous original numeric leaf")
    expected = expected.replace(original, ("<c:v>" + new + "</c:v>").encode(), 1)
if actual != expected:
    raise ValueError("Unexpected raw chart XML change")
`,
        ],
        {
          input: JSON.stringify({
            ...expected,
            lexemes: edits.map(({ point, value }) => [before.values.points[point].value, value]),
          }),
        },
      );
      await reopened.load(output, { format: 'hwpx', editable: true });
      const after = await read(reopened, 'chart-points', target);
      assert.deepEqual(
        after.values.points.map(({ value }) => value),
        values,
      );
      const reopenedDisplay = await read(reopened, 'chart-display', target);
      assert.deepEqual(reopenedDisplay.axes, display.axes);
      assert.deepEqual(reopenedDisplay.axis_links, display.axis_links);
      assert.deepEqual(reopenedDisplay.plots, display.plots);
      const undone = await editor.dispatchCommand(UNDO_COMMAND, {
        token: editor.getEditorState().token,
      });
      assert.equal(undone.status, 'committed-with-snapshot', JSON.stringify(undone));
      assert.deepEqual(await save(editor), input);
      assert.equal(
        (await editor.dispatchCommand(REDO_COMMAND, { token: editor.getEditorState().token }))
          .status,
        'committed-with-snapshot',
      );
      assert.deepEqual(await save(editor), output);
      assert.equal(initialStatus, '수정한 값을 한 번에 적용합니다.');
    } finally {
      dialog?.controller.dispose();
      await editor.dispose();
      await reopened.dispose();
    }
  });
}

test('combo edit refuses an unsynchronized chart/OLE pair without changing bytes or history', async () => {
  const { preview } = await fixture('dual');
  const editor = createEditor({ runtimeFactory });
  try {
    await editor.load(preview, { format: 'hwpx', editable: true });
    const [target] = editor.getEditorState().content.chartTargets;
    const port = createChartDataPort(editor);
    const capture = await port.capture(target);
    const values = capture.points.map(({ value }) => value);
    const point = capture.points.findIndex(({ kind }) => kind === 'numeric_literal');
    assert.ok(point >= 0);
    values[point] = '7.25';
    const revision = editor.getEditorState().nativeHistoryRevision;
    const result = await port.apply(capture, values);
    assert.equal(result.status, 'rejected-unapplied');
    assert.match(result.error, /ChartRepresentationMismatch/);
    assert.equal(editor.getEditorState().nativeHistoryRevision, revision);
    assert.deepEqual(await save(editor), preview);
  } finally {
    await editor.dispose();
  }
});
