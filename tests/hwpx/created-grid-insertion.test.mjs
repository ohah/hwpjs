import {
  currentEquationObjectOwner,
  paintedEquationObject,
} from '../../web/preview/equation-object-selection.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import {
  indexPrintEquations,
  printEquationSources,
  printEquationInkInside,
} from '../../web/preview/print-equations.mjs';
import { execFileSync } from '../../tools/oracle-process.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { paintChartPreview } from '../../web/preview/chart-preview-paint.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { previewChartLayers } from '../../web/preview/chart-preview-layers.mjs';
import { indexPrintCharts, printChartSources } from '../../web/preview/print-charts.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as core from '../../packages/hwpjs/dist/index.js';
import {
  createReaderRuntimeFactory,
  createWasmModuleLoader,
} from '../../packages/hwpjs/dist/runtime.js';

const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
const digest = createHash('sha256').update(wasm).digest('hex');
assert.equal(digest, process.env.HWPJS_TEST_WASM_EXPECTED_SHA256);
const wasmModule = await createWasmModuleLoader({ fetch: async () => new Response(wasm) })();

function insertion(kind) {
  if (kind === 'chart') {
    return [
      core.CREATE_CHART_COMMAND,
      {
        width: 12000,
        height: 5500,
        categories: ['가', '나', '다'],
        series: [{ name: '수량', values: [3, 0, 6] }],
      },
    ];
  }
  if (kind === 'equation') {
    return [
      core.INSERT_EQUATION_COMMAND,
      {
        script: 'x+y',
        width: 6000,
        height: 2000,
        baseLine: 85,
        baseUnit: 1000,
        version: 'Equation Version 60',
        font: 'HYhwpEQ',
      },
    ];
  }
  const foot = kind === 'foot';
  const format = {
    number_type: 'DIGIT',
    user_char: '',
    prefix_char: '',
    suffix_char: ')',
    superscript: false,
  };
  return [
    foot ? core.INSERT_FOOTNOTE_COMMAND : core.INSERT_ENDNOTE_COMMAND,
    {
      body: '주석😀',
      resources: { paragraph: 0, character: 0, style: 0 },
      format,
      body_paragraphs: true,
      initial_policies: [
        {
          section: 0,
          shape: {
            format: { ...format },
            line_length: foot ? -1 : -4,
            line_type: 'SOLID',
            line_width: '0.12 mm',
            line_color: '#000000',
            between_notes: foot ? 283 : 0,
            below_line: 567,
            above_line: 850,
            start: 1,
            place: foot ? 'EACH_COLUMN' : 'END_OF_DOCUMENT',
            beneath_text: false,
          },
        },
      ],
    },
  ];
}

for (const kind of ['equation', 'chart', 'foot', 'end']) {
  for (const cellTarget of [true, false]) {
    test(
      'public HWPX ' +
        kind +
        ' with unsaved default grid at ' +
        (cellTarget ? 'created cell' : 'body'),
      async (t) => {
        if (kind === 'equation' && cellTarget) {
          const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas');
          Object.defineProperty(globalThis, 'OffscreenCanvas', {
            value: CellMetrics,
            configurable: true,
          });
          t.after(() => {
            if (descriptor) Object.defineProperty(globalThis, 'OffscreenCanvas', descriptor);
            else delete globalThis.OffscreenCanvas;
          });
        }
        const editor = core.createEditor({
          runtimeFactory: createReaderRuntimeFactory({ wasmModule }),
        });
        const state = () => editor.getEditorState();
        const save = async () => Buffer.from((await editor.save({})).bytes);
        const apply = async (command, payload) => {
          const result = await editor.dispatchCommand(command, payload);
          assert.equal(result.status, 'committed-with-snapshot', result.error);
        };
        try {
          await editor.createDocument({ format: 'hwpx' });
          const { resources } = core.getTableInsertAvailability(state(), state().selection);
          await apply(core.INSERT_TABLE_COMMAND, {
            target: state().selection,
            options: {
              rows: 2,
              columns: 2,
              width: 36000,
              rowHeight: 9000,
              resources,
              defaultGrid: true,
            },
          });
          const identity = state().content.createdTables[0].identity;
          const text = '앞😀뒤';
          for (const column of [0, 1]) {
            const target = await editor.getCreatedCellTextTarget(
              { section: 0, identity, row: 0, column },
              { startUnit: 0, endUnit: 0 },
            );
            await apply(core.SPLICE_TEXT_COMMAND, {
              target,
              text,
              selectionVersion: state().stateVersion,
            });
          }
          const revision = state().nativeHistoryRevision;
          const before = await save();
          const target = await editor.getInlineObjectInsertTarget(
            cellTarget
              ? { section: 0, created_cell: { identity, row: 0, column: 1 } }
              : { section: 0, paragraph: 1 },
            cellTarget ? 3 : 0,
          );
          assert.equal(target.address.owner.kind, cellTarget ? 'createdCell' : 'body');
          const [command, options] = insertion(kind);
          await apply(command, { target, options, selectionVersion: state().stateVersion });
          assert.equal(state().nativeHistoryRevision, revision + 1);
          const verify = () => {
            const rows = state().content.paragraphs.filter((p) => p.tableCell);
            assert.deepEqual(
              rows.map((p) => p.text),
              [text, cellTarget ? '앞😀\ufffc뒤' : text, '', ''],
            );
          };
          const bytes = await save();
          if (kind === 'chart' && cellTarget) await verifyCellChart(editor);
          if (kind === 'equation' && cellTarget) await verifyCellEquation(state().content, bytes);
          assert.notDeepEqual(bytes, before);
          verify();
          await editor.undo();
          assert.equal(state().content.createdTables[0].identity, identity);
          assert.deepEqual(await save(), before);
          await editor.redo();
          assert.deepEqual(await save(), bytes);
          await editor.load(new Uint8Array(bytes), { format: 'hwpx', editable: true });
          verify();
          if (kind === 'chart' && cellTarget) await verifyCellChart(editor);
          if (kind === 'equation' && cellTarget) await verifyCellEquation(state().content, bytes);
          assert.deepEqual(await save(), bytes);
          if (cellTarget && ['equation', 'chart'].includes(kind))
            await verifyProtectedContents(bytes, kind);
          if (kind === 'equation' && cellTarget) {
            await editCellEquation(editor, state, save, bytes, ['앞😀뒤', '앞😀뒤', '', '']);
            const middle = withEquationPeers(bytes);
            await editor.load(new Uint8Array(middle), { format: 'hwpx', editable: true });
            await verifyCellEquation(state().content, middle);
            await editCellEquation(editor, state, save, middle, [
              '앞😀뒤',
              '위',
              '앞😀뒤',
              '아래',
              '',
              '',
            ]);
          }
          if (cellTarget && (kind === 'chart' || kind === 'equation')) {
            if (kind === 'chart') await deleteCellChart(bytes);
            for (const axis of ['row', 'column']) {
              const merged = mergedCellDocument(bytes, axis);
              await editor.load(new Uint8Array(merged), { format: 'hwpx', editable: true });
              if (kind === 'chart') await verifyCellChart(editor, axis);
              else await verifyCellEquation(state().content, merged, axis);
              assert.deepEqual(await save(), merged);
              if (kind === 'equation') {
                const expected = axis === 'row' ? ['앞😀뒤', '앞😀뒤', ''] : ['앞😀뒤', '', ''];
                await editCellEquation(editor, state, save, merged, expected);
              }
            }
          }
        } finally {
          await editor.dispose();
        }
      },
    );
  }
}

// Keep the real inline object and text on both sides of its anchor.
function mergedCellDocument(bytes, axis) {
  const fixture = `
import io, re, sys, zipfile
out = io.BytesIO()
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as src, zipfile.ZipFile(out, 'w') as dst:
    for item in src.infolist():
        data = src.read(item)
        if item.filename == 'Contents/section0.xml':
            a, owner, c, d = re.findall(rb'<hp:tc .*?</hp:tc>', data, re.S)
            assert b'<hp:chart ' in owner or b'<hp:equation ' in owner
            if b'<hp:equation ' in owner:
                data = data.replace(b'<hp:inMargin left="0" right="0" top="0" bottom="0"/>',
                    b'<hp:inMargin left="375" right="300" top="225" bottom="150"/>')
            if sys.argv[1] == 'row':
                merged = owner.replace(b'rowSpan="1"', b'rowSpan="2"').replace(
                    b'cellSz width="18000" height="9000"', b'cellSz width="18000" height="18000"')
                data = data.replace(owner, merged).replace(d, b'')
            else:
                merged = owner.replace(b'colAddr="1"', b'colAddr="0"').replace(
                    b'colSpan="1"', b'colSpan="2"').replace(b'cellSz width="18000"', b'cellSz width="36000"')
                data = data.replace(a + owner, merged)
        dst.writestr(item, data)
sys.stdout.buffer.write(out.getvalue())
`;
  return execFileSync('python3', ['-I', '-S', '-c', fixture, axis], { input: bytes });
}

async function verifyCellChart(editor, axis) {
  const { content, token } = editor.getEditorState();
  const [target] = content.chartTargets;
  const { section, wrapper, paragraph, anchorUnit } = target;
  assert.equal(anchorUnit, 3);
  const reply = await editor.readResource(
    { kind: 'chart-display', section, wrapper, includePrintTitleSource: true },
    token,
  );
  const display = reply.chart;
  assert.equal(display?.kind, 'chart_display');
  const read = (s, w) => (s === section && w === wrapper ? { value: display } : undefined);
  const layout = layoutPageContent(content, (text) => [...text].length * 7, 2000, {
    chartDisplay: read,
  });
  assert.equal(layout.state, 'paginated', layout.error);
  const [r] = layout.chartWrapReservations;
  const cell = content.paragraphs.find(
    (p) => p.section === section && p.paragraph === paragraph,
  ).tableCell;
  assert.equal(cell.column, axis === 'column' ? 0 : 1);
  assert.equal(cell.columnSpan, axis === 'column' ? 2 : 1);
  assert.equal(cell.rowSpan, axis === 'row' ? 2 : 1);
  assert.equal(r.tableNode, cell.tableNode);
  assert.equal(r.listNode, cell.listNode);
  const box = layout.boxes.find((b) => b.listNode === cell.listNode);
  assert.ok(r.rectangle.x >= box.x && r.rectangle.x + r.rectangle.width <= box.x + box.width);
  assert.ok(r.rectangle.y >= box.y && r.rectangle.y + r.rectangle.height <= box.y + box.height);
  const layers = previewChartLayers(content, layout, 900, read);
  assert.equal(layers.items.length, 1);
  assert.equal(layers.items[0].target, target);
  const item = layers.items[0];
  assert.equal(item.inCell, true);
  const calls = [];
  const ctx = new Proxy(
    { measureText: (text) => ({ width: text.length * 7 }) },
    { get: (obj, key) => obj[key] ?? ((...args) => calls.push([key, ...args])) },
  );
  assert.equal(paintChartPreview(ctx, item, 20), true);
  assert.deepEqual(
    calls.find((c) => c[0] === 'translate'),
    ['translate', item.x, item.y - 20],
  );
  const [, sx, sy] = calls.find((c) => c[0] === 'scale');
  assert.ok(sx === sy && sx >= 0.5 && sx < 1);
  // The background and three columns.
  assert.equal(calls.filter((c) => c[0] === 'fillRect').length, 4);
  assert.deepEqual(calls.at(-1), ['restore']);
  assert.deepEqual(layers.unavailable, []);
  const pages = layout.pages.map((p) => ({ ...p, ...p.paper }));
  const index = (value) => indexPrintCharts(pages, content, value, layers, () => display);
  assert.deepEqual(index(layout), [[layers.items[0]]]);
  const bad = (patch) =>
    assert.throws(() => index({ ...layout, ...patch }), /PrintChartPaintIncomplete/);
  bad({ boxes: layout.boxes.filter((b) => b !== box) });
  bad({ boxes: [...layout.boxes, box] });
  for (const change of [{ width: 1 }, { pageOrdinal: 1 }, { pageClip: {} }, { height: 1 }])
    bad({ boxes: layout.boxes.map((b) => (b === box ? { ...b, ...change } : b)) });
  if (axis) {
    const peer = layout.boxes.find((b) => b !== box);
    bad({ boxes: layout.boxes.filter((b) => b !== peer) });
    bad({ boxes: [...layout.boxes, peer] });
    for (const change of [
      { x: peer.x + 1 },
      { pageOrdinal: 1 },
      { pageClip: {} },
      { transform: {} },
    ])
      bad({ boxes: layout.boxes.map((b) => (b === peer ? { ...b, ...change } : b)) });
    const [table] = content.tables;
    const owner = table.cells.find((c) => c.listNode === cell.listNode);
    const rest = table.cells.filter((c) => c !== owner);
    const refuse = (cells) =>
      assert.throws(
        () => printChartSources({ ...content, tables: [{ ...table, cells }] }),
        /PrintObjectCoverageUnverified/,
      );
    refuse([owner, rest[0]]);
    refuse([...rest, owner, { ...owner, listNode: 999, paragraphs: [] }]);
    for (const change of [
      { width: owner.width - 1 },
      { height: owner.height - 1 },
      { columnSpan: 1, rowSpan: 1 },
    ])
      refuse([...rest, { ...owner, ...change }]);
  }
  bad({ chartWrapReservations: [{ ...r, listNode: cell.listNode + 1 }] });
  bad({
    rows: layout.rows.map((row) =>
      row.paragraph === paragraph ? { ...row, listNode: cell.listNode + 1 } : row,
    ),
  });
  assert.throws(
    () => printChartSources({ ...content, tables: [] }),
    /PrintObjectCoverageUnverified/,
  );
  const stale = { ...layout, chartWrapReservations: undefined };
  assert.equal(previewChartLayers(content, stale, 900, read).items.length, 0);
}

class CellMetrics {
  getContext() {
    return this;
  }
  save() {}
  restore() {}
  measureText(text) {
    return { width: 7 * text.length, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 };
  }
}

async function verifyCellEquation(content, bytes, axis) {
  const p = content.paragraphs.find((row) => row.equations?.length);
  const { tableNode, listNode, column } = p.tableCell;
  const [eq] = p.equations;
  assert.equal(column, axis === 'column' ? 0 : 1);
  assert.equal(p.tableCell.rowSpan, axis === 'row' ? 2 : 1);
  assert.equal(p.tableCell.columnSpan, axis === 'column' ? 2 : 1);
  assert.equal(eq.unit, 3);
  assert.deepEqual(
    p.cellPrintEquations.map((row) => ({ ...row })),
    [{ ...eq, tableNode, listNode }],
  );
  assert.equal(p.inlinePrintEquationNodes, undefined);
  const editor = await createHwpxEditor(wasmModule);
  try {
    editor.open(new Uint8Array(bytes));
    assert.equal(Object.hasOwn(editor.equationSites(0)[0], 'cell_inline_print_source'), false);
    const [site] = editor.equationSites(0, {
      includeInlinePrintSource: true,
      includeCellInlinePrintSource: true,
    });
    assert.equal(site.inline_print_source, false);
    assert.deepEqual(site.cell_inline_print_source, { table_node: tableNode, list_node: listNode });
    assert.deepEqual(Buffer.from(editor.save()), bytes);
  } finally {
    editor.close();
  }

  const measure = createPreviewTextMeasure(
    new CellMetrics(),
    Object.assign(() => '14px sans-serif', { fontHeight: () => 20, horizontalScale: () => 1 }),
  );
  const layout = layoutPageContent(content, measure, 2000);
  assert.equal(layout.state, 'paginated', layout.error);
  const pages = layout.pages.map((page) => ({ ...page, ...page.paper }));
  const { rows, boxes } = layout;
  const select = (cells) => indexPrintEquations(pages, content, rows, cells)[0];
  const result = select(boxes);
  assert.equal(result.size, 1);
  const item = result.get('0:' + p.paragraph + ':3');
  const box = boxes.find((b) => b.listNode === listNode);
  const target = { kind: 'equation', section: p.section, equationNode: eq.node };
  const frame = (changes) =>
    paintedEquationObject(content, p, item.row, eq.unit, item.paint, item.x, item.y, {
      ...layout,
      ...changes,
    });
  if (axis) {
    assert.deepEqual(item.cellBox, {
      x: box.x + 5,
      y: box.y + 3,
      width: box.width - 9,
      height: box.height - 5,
    });
    assert.equal(
      printEquationInkInside(pages[0], item.cellBox, box.x + 4, item.y, item.x + 1, item.y + 1),
      false,
    );
    assert.equal(currentEquationObjectOwner(content, target)?.paragraph, p);

    assert.equal(
      paintedEquationObject(content, p, item.row, eq.unit, item.paint, box.x, item.y, layout),
      null,
    );
    const peer = boxes.find((entry) => entry !== box);
    assert.equal(frame({ repeatedTableHeaderBoxes: [peer] }), null);
    for (const changed of [
      boxes.filter((b) => b !== peer),
      [...boxes, peer],
      boxes.map((b) => (b === peer ? { ...b, x: b.x + 1 } : b)),
    ]) {
      assert.equal(frame({ boxes: changed }), null);
      assert.throws(() => select(changed), /PrintEquationPaintIncomplete/);
    }
    const [table] = content.tables;
    const cells = table.cells.filter((c) => c.listNode !== peer.listNode);
    assert.equal(
      currentEquationObjectOwner({ ...content, tables: [{ ...table, cells }] }, target),
      null,
    );
    assert.throws(
      () => printEquationSources({ ...content, tables: [{ ...table, cells }] }),
      /PrintObjectCoverageUnverified:equations/,
    );
  } else assert.equal(currentEquationObjectOwner(content, target)?.paragraph, p);
  const peers = content.paragraphs.filter((entry) => entry.tableCell?.listNode === listNode);
  if (peers.length > 1) {
    const [first] = peers;
    for (const paragraphs of [
      content.paragraphs.filter((entry) => entry !== first),
      [...content.paragraphs, first],
      content.paragraphs.map((entry) =>
        entry === first ? { ...first, tableCell: { ...first.tableCell, column: 0 } } : entry,
      ),
    ]) {
      assert.equal(currentEquationObjectOwner({ ...content, paragraphs }, target), null);
    }
  }
  assert.deepEqual(frame({})?.target, target);
  assert.equal(frame({ repeatedTableHeaderBoxes: [box] }), null);
  if (!axis) assert.equal(item.cellBox, box);
  assert.equal(item.paint, p.equationPaint[0]);
  assert.ok(item.x > box.x);
  assert.ok(printEquationInkInside(pages[0], item.cellBox, item.x, item.y, item.x + 1, item.y + 1));
  assert.ok(
    !printEquationInkInside(pages[0], item.cellBox, box.x - 1, item.y, item.x + 1, item.y + 1),
  );
  for (const bad of [
    [],
    [box, box],
    [{ ...box, width: 1 }],
    [{ ...box, pageOrdinal: 1 }],
    [{ ...box, pageClip: {} }],
    [{ ...box, listNode: listNode + 1 }],
  ]) {
    assert.equal(frame({ boxes: bad }), null);
    assert.throws(() => select(bad), /PrintEquationPaintIncomplete/);
  }
  const [owner] = p.cellPrintEquations;
  for (const cellPrintEquations of [
    undefined,
    [owner, owner],
    [{ ...owner, listNode: listNode + 1 }],
    [{ ...owner, unit: 4 }],
  ]) {
    const changed = { ...content, paragraphs: [{ ...p, cellPrintEquations }] };
    assert.equal(currentEquationObjectOwner(changed, target), null);
    assert.throws(() => printEquationSources(changed), /PrintObjectCoverageUnverified:equations/);
  }
}

function withEquationPeers(bytes) {
  const fixture = `
import io, sys, zipfile
out = io.BytesIO()
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as src, zipfile.ZipFile(out, 'w') as dst:
    for item in src.infolist():
        data = src.read(item)
        if item.filename == 'Contents/section0.xml':
            assert data.count(b'<hp:equation ') == 1
            eq = data.index(b'<hp:equation ')
            start = data.rindex(b'<hp:p ', 0, eq)
            end = data.index(b'</hp:p>', eq) + len(b'</hp:p>')
            def peer(n, text):
                return ('<hp:p id="%d" paraPrIDRef="0" styleIDRef="0">'
                        '<hp:run charPrIDRef="0"><hp:t>%s</hp:t></hp:run></hp:p>' % (n, text)).encode()
            data = data[:start] + peer(9783, '위') + data[start:end] + peer(9784, '아래') + data[end:]
        dst.writestr(item, data)
sys.stdout.buffer.write(out.getvalue())
`;
  return execFileSync('python3', ['-I', '-S', '-c', fixture], { input: bytes });
}

async function editCellEquation(editor, state, save, bytes, expected) {
  const cells = () => state().content.paragraphs.filter((p) => p.tableCell);
  const target = () => ({
    kind: 'equation',
    section: 0,
    equationNode: cells().find((p) => p.equations?.length).equations[0].node,
  });
  const color = await editor.captureHwpxEquationColor(target(), state().token, () => true);
  assert.equal(color.colorRgb, 0);
  const painted = await editor.applyHwpxEquationColor(color, {
    expectedColorRgb: 0,
    colorRgb: 0x12a4c8,
  });
  assert.equal(painted.status, 'committed-with-snapshot', painted.error);
  assert.equal(editor.isHwpxEquationColorCurrent(color), false);
  const colored = await save();
  assert.notDeepEqual(colored, bytes);
  const changed = cells().find((p) => p.equations?.length);
  assert.equal(changed.equationPaint[0].color.toLowerCase(), '#12a4c8');
  const remove = await editor.captureHwpxEquationDeletion(target(), state().token, () => true);
  const deleted = await editor.applyHwpxEquationDeletion(remove);
  assert.equal(deleted.status, 'committed-with-snapshot', deleted.error);
  assert.equal(editor.isHwpxEquationDeletionCurrent(remove), false);
  const check = () => {
    assert.deepEqual(
      cells().map((p) => p.text),
      expected,
    );
    assert.equal(
      cells().some((p) => p.equations?.length),
      false,
    );
  };
  check();
  const removed = await save();
  await editor.undo();
  assert.deepEqual(await save(), colored);
  await editor.undo();
  assert.deepEqual(await save(), bytes);
  await editor.redo();
  assert.deepEqual(await save(), colored);
  await editor.redo();
  assert.deepEqual(await save(), removed);
  await editor.load(new Uint8Array(removed), { format: 'hwpx', editable: true });
  check();
  assert.deepEqual(await save(), removed);
}

async function deleteCellChart(bytes) {
  const sdk = await createHwpxEditor(wasmModule);
  try {
    const input = new Uint8Array(bytes);
    sdk.open(input);
    sdk.enableHistoryV2();
    const [site] = sdk.chartSites(0);
    assert.equal(site.anchorUnit, 3);
    assert.equal(sdk.deleteChartObject(0, site.wrapper).changed, true);
    assert.deepEqual(sdk.chartSites(0), []);
    const removed = sdk.save();
    assert.notDeepEqual(removed, input);
    assert.equal(sdk.undo(), true);
    assert.deepEqual(sdk.save(), input);
    assert.equal(sdk.redo(), true);
    assert.deepEqual(sdk.save(), removed);
  } finally {
    sdk.close();
  }
}

// Mutate only the actual owner of the inserted object, or its neighbor as a control.
function protectCell(bytes, target) {
  const fixture = `
import io, re, sys, zipfile
out = io.BytesIO()
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as src, zipfile.ZipFile(out, 'w') as dst:
    for item in src.infolist():
        data = src.read(item)
        if item.filename == 'Contents/section0.xml':
            cells = list(re.finditer(rb'<hp:tc\\s[^>]*>', data))
            assert len(cells) == 4
            owner = cells[int(sys.argv[1])]
            tag = owner.group()
            assert tag.count(b'protect="0"') == 1
            data = data[:owner.start()] + tag.replace(b'protect="0"', b'protect="1"') + data[owner.end():]
        dst.writestr(item, data)
sys.stdout.buffer.write(out.getvalue())
`;
  return new Uint8Array(
    execFileSync('python3', ['-I', '-S', '-c', fixture, String(target)], { input: bytes }),
  );
}

async function verifyProtectedContents(bytes, kind) {
  for (const cell of [0, 1]) {
    const source = protectCell(bytes, cell);
    const sdk = await createHwpxEditor(wasmModule);
    try {
      sdk.open(source.slice());
      sdk.enableHistoryV2();
      const edit = (execute, failure) => {
        if (cell === 1) {
          assert.throws(execute, failure);
        } else {
          execute();
          const changed = sdk.save();
          assert.notDeepEqual(changed, source);
          assert.equal(sdk.undo(), true);
          assert.deepEqual(sdk.save(), source);
          assert.equal(sdk.redo(), true);
          assert.deepEqual(sdk.save(), changed);
          assert.equal(sdk.undo(), true);
        }
        assert.deepEqual(sdk.save(), source);
      };
      if (kind === 'equation') {
        const node = sdk.equationSites(0)[0].source.node;
        assert.equal(sdk.equationScript(0, node), 'x+y');
        sdk.setEquationScript(0, node, 'x+y');
        edit(() => sdk.setEquationScript(0, node, 'x over y'), /ProtectedEquationScriptOwner/);
        assert.equal(sdk.equationScript(0, node), 'x+y');
        if (cell === 0) verifyScriptThenObject(sdk, node, source);
      } else {
        const { wrapper } = sdk.chartSites(0)[0];
        const points = sdk.chartPoints(0, wrapper).values.points;
        const index = points.findIndex((p) => p.kind === 'numeric_literal');
        assert.ok(index >= 0);
        edit(() => sdk.setChartNumericPoint(0, wrapper, index, '11'), /ProtectedChartContentOwner/);
        edit(() => sdk.setChartSeriesText(0, wrapper, 0, '변경'), /ProtectedChartContentOwner/);
        assert.deepEqual(sdk.chartPoints(0, wrapper).values.points, points);
      }
    } finally {
      sdk.close();
    }
  }
}

function verifyScriptThenObject(sdk, node, source) {
  const target = { kind: 'equation', section: 0, equationNode: node };
  const value = '한😀<& over b';
  const old = sdk.captureHwpxEquationDeletion(target);
  sdk.setEquationScript(0, node, value);
  const scripted = sdk.save();
  assert.notDeepEqual(scripted, source);
  assert.equal(sdk.deleteHwpxEquation(old.leaseKey).nativeCode, 0);
  assert.deepEqual(sdk.save(), scripted);

  const { lease } = sdk.captureHwpxEquationColor(target);
  const change = sdk.applyHwpxEquationColor(lease, { expectedColorRgb: 0, colorRgb: 0x12a4c8 });
  assert.equal(change.changed, true);
  assert.equal(sdk.equationScript(0, node), value);
  const colored = sdk.save();
  assert.notDeepEqual(colored, scripted);
  assert.equal(sdk.undo(), true);
  assert.deepEqual(sdk.save(), scripted);

  const fresh = sdk.captureHwpxEquationDeletion(target);
  assert.equal(sdk.deleteHwpxEquation(fresh.leaseKey).changed, true);
  assert.deepEqual(sdk.equationSites(0), []);
  const removed = sdk.save();
  for (const [step, expected] of [
    ['undo', scripted],
    ['undo', source],
    ['redo', scripted],
    ['redo', removed],
  ]) {
    assert.equal(sdk[step](), true);
    assert.deepEqual(sdk.save(), expected);
  }
}
