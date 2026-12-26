import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { editDocumentTableGrid } from '../../packages/cli/src/edit-table-grid.ts';
import { createCellWidthFixture } from '../helpers/source-table-cell-width-fixture.mjs';
import { tableGrid } from '../../web/preview/table-grid.mjs';

const path = process.env.HWPJS_TEST_WASM;
assert(path, 'Explicit HWPJS_TEST_WASM required');
const wasm = readFileSync(path);
const module = await WebAssembly.compile(wasm);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('HWPX file merge retains every selected cell paragraph in row order', async () => {
  const fixture = await createCellWidthFixture(module);
  const editor = await createHwpxEditor(module);
  try {
    editor.open(fixture);
    const cells = editor.tableBindings(0);
    assert.equal(cells.length, 4);
    const labels = ['첫째', '둘째😀', '셋째', '넷째'];
    for (const { paragraph, row, column } of cells)
      editor.splice(0, paragraph, 0, 0, labels[row * 2 + column]);
    const source = editor.save();
    const sourceSha256 = digest(source);
    const { tableNode } = editor.tableBindings(0)[0];
    const request = {
      bytes: source,
      wasm,
      reference: `hwpjs-object:${sourceSha256}/hwpx/s0/table/${tableNode}`,
      action: 'merge',
      range: '0,0:1,1',
      expectedRows: 2,
      expectedColumns: 2,
      layout: 'spec6',
    };
    await assert.rejects(
      editDocumentTableGrid({ ...request, expectedColumns: 3 }),
      /TableGridDimensionsMismatch/,
    );
    const result = await editDocumentTableGrid(request);
    assert.equal(result.sourceSha256, sourceSha256);
    assert.equal(digest(source), sourceSha256);
    assert.equal(result.previewStale, true);
    assert.equal(result.layoutRequiresReflow, true);
    const reopened = await createHwpxEditor(module);
    try {
      reopened.open(result.bytes);
      const bindings = reopened.tableBindings(0);
      assert.equal(bindings.length, 4);
      assert.equal(new Set(bindings.map((cell) => cell.listNode)).size, 1);
      const text = new Map(
        reopened.paragraphTextSnapshot(0).map((row) => [row.paragraph, row.text]),
      );
      assert.deepEqual(
        bindings.map((cell) => [
          cell.row,
          cell.column,
          cell.rowSpan,
          cell.columnSpan,
          text.get(cell.paragraph),
        ]),
        labels.map((label) => [0, 0, 2, 2, label]),
      );
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});

test('HWPX file merge preserves an existing disjoint span and rejects partial overlap', async () => {
  async function merge(source, range) {
    const editor = await createHwpxEditor(module);
    try {
      editor.open(source);
      const { tableNode } = editor.tableBindings(0)[0];
      return await editDocumentTableGrid({
        bytes: source,
        wasm,
        reference: `hwpjs-object:${digest(source)}/hwpx/s0/table/${tableNode}`,
        action: 'merge',
        range,
        expectedRows: 2,
        expectedColumns: 2,
      });
    } finally {
      editor.close();
    }
  }

  const original = await createCellWidthFixture(module);
  const { bytes: first } = await merge(original, '0,0:0,1');
  await assert.rejects(merge(first, '0,1:1,1'), /MergedSourceTable/);
  const { bytes: second } = await merge(first, '1,0:1,1');
  const reopened = await createHwpxEditor(module);
  try {
    reopened.open(second);
    const cells = reopened.tableBindings(0);
    const shapes = [...new Map(cells.map((cell) => [cell.listNode, cell])).values()];
    assert.deepEqual(
      shapes.map((c) => [c.row, c.column, c.rowSpan, c.columnSpan, c.width, c.height]),
      [
        [0, 0, 1, 2, 20000, 2000],
        [1, 0, 1, 2, 20000, 2000],
      ],
    );
  } finally {
    reopened.close();
  }
});

test('HWPX Core can merge two disjoint rows and undo only the second merge', async () => {
  const { createEditor, MERGE_SOURCE_TABLE_CELLS_COMMAND, UNDO_COMMAND, REDO_COMMAND } =
    await import('../../packages/core/src/index.ts');
  const { createReaderRuntimeFactory } = await import('../../packages/core/src/runtime.ts');
  const editor = createEditor({
    runtimeFactory: createReaderRuntimeFactory({ wasmModule: module }),
  });
  try {
    await editor.load(await createCellWidthFixture(module), { format: 'hwpx', editable: true });
    const surface = editor.acquireInputSurface({
      commitComposition: () => 'unchanged',
      cancelComposition() {},
    });
    const capture = (filter) => {
      const { content } = editor.getEditorState();
      const { section, tableNode, rows, columns, cells } = content.tables[0];
      return surface.captureSourceTableCellMerge(
        {
          section,
          tableNode,
          rows,
          columns,
          cells: cells.filter(filter).map(({ listNode, row, column, paragraphs }) => ({
            listNode,
            row,
            column,
            paragraphs,
          })),
        },
        () => true,
      );
    };
    const first = capture((cell) => cell.row === 0);
    assert(first);
    let result = await editor.dispatchCommand(MERGE_SOURCE_TABLE_CELLS_COMMAND, first);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    const before = (await editor.save()).bytes;
    // The merged cell can be part of a larger one.
    assert(capture(() => true));
    const second = capture((cell) => cell.row === 1);
    assert(second);
    result = await editor.dispatchCommand(MERGE_SOURCE_TABLE_CELLS_COMMAND, second);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    assert.equal(editor.getEditorState().nativeHistoryRevision, 2);
    const after = (await editor.save()).bytes;
    await editor.dispatchCommand(UNDO_COMMAND, { token: editor.getEditorState().token });
    assert.deepEqual((await editor.save()).bytes, before);
    await editor.dispatchCommand(REDO_COMMAND, { token: editor.getEditorState().token });
    assert.deepEqual((await editor.save()).bytes, after);
  } finally {
    await editor.dispose();
  }
});

for (const [tableIndex, [row, left, bottom, right], [rows, columns], beforeSizes, mergedSize] of [
  [
    2,
    [0, 0, 0, 1],
    [1, 2],
    [
      [10647, 4551],
      [37250, 4551],
    ],
    [47897, 4551],
  ],
  [
    4,
    [2, 0, 2, 1],
    [8, 3],
    [
      [9096, 1782],
      [18718, 3142],
    ],
    [27814, 3142],
  ],
  [
    4,
    [4, 0, 5, 0],
    [8, 3],
    [
      [9096, 2327],
      [9096, 2327],
    ],
    [9096, 4654],
  ],
  [
    4,
    [1, 0, 1, 1],
    [8, 3],
    [
      [9096, 1282],
      [18718, 1282],
    ],
    [27814, 1282],
  ],
  [
    4,
    [0, 2, 1, 2],
    [8, 3],
    [
      [20416, 2348],
      [20416, 1282],
    ],
    [20416, 3630],
  ],
]) {
  test(`HWPX file merge preserves picture ownership and stored row bounds in Noori table ${tableIndex + 1} at ${row},${left}:${bottom},${right}`, async () => {
    const source = readFileSync(
      new URL('../../apps/docs/docs/public/editor/fixtures/noori.hwpx', import.meta.url),
    );
    const editor = await createHwpxEditor(module);
    const tableCells = () => {
      const tables = Map.groupBy(editor.tableBindings(0), (cell) => cell.tableNode);
      assert.equal(tables.size, 5);
      return [...tables.values()][tableIndex];
    };
    const selected = (c) =>
      c.row >= row && c.row <= bottom && c.column >= left && c.column <= right;
    const distinctCells = (cells) => [
      ...new Map(cells.map((cell) => [cell.listNode, cell])).values(),
    ];
    const gridRows = (cells) =>
      tableGrid({ rows, columns, cells: distinctCells(cells) }, { minRow: 0, minColumn: 1 }).rows;
    try {
      editor.open(source);
      const original = tableCells();
      const cells = original.filter(selected);
      assert.deepEqual(
        distinctCells(cells).map(({ width, height }) => [width, height]),
        beforeSizes,
      );
      const { tableNode } = cells[0];
      const result = await editDocumentTableGrid({
        bytes: source,
        wasm,
        reference: `hwpjs-object:${digest(source)}/hwpx/s0/table/${tableNode}`,
        action: 'merge',
        range: `${row},${left}:${bottom},${right}`,
        expectedRows: rows,
        expectedColumns: columns,
      });
      editor.open(result.bytes);
      const resultCells = tableCells();
      const merged = resultCells.filter(selected);
      assert.deepEqual(gridRows(resultCells), gridRows(original));
      assert.equal(merged.length, cells.length);
      assert.equal(new Set(merged.map((cell) => cell.listNode)).size, 1);
      for (const cell of merged) {
        assert.deepEqual(
          [cell.row, cell.column, cell.rowSpan, cell.columnSpan],
          [row, left, bottom - row + 1, right - left + 1],
        );
        assert.deepEqual([cell.width, cell.height], mergedSize);
      }
    } finally {
      editor.close();
    }
  });
}

test('HWPX merged floating and inline pictures both fit the same cell after reflow', async () => {
  const { createEditor, MERGE_SOURCE_TABLE_CELLS_COMMAND } =
    await import('../../packages/core/src/index.ts');
  const { createReaderRuntimeFactory } = await import('../../packages/core/src/runtime.ts');
  const { layoutTableBodyContent } =
    await import('../../web/preview/table-body-content-layout.mjs');
  const { inlinePictureIndex, picturePositionKey } =
    await import('../../web/preview/picture-inline.mjs');
  const { inlinePictureRowPlacement } =
    await import('../../web/preview/inline-picture-row-placement.mjs');
  const editor = createEditor({
    runtimeFactory: createReaderRuntimeFactory({ wasmModule: module }),
  });
  try {
    const source = readFileSync(
      new URL('../../apps/docs/docs/public/editor/fixtures/noori.hwpx', import.meta.url),
    );
    await editor.load(source, { format: 'hwpx', editable: true });
    const before = (await editor.save()).bytes;
    const surface = editor.acquireInputSurface({
      commitComposition: () => 'unchanged',
      cancelComposition() {},
    });
    const { section, tableNode, rows, columns, cells } = editor.getEditorState().content.tables[4];
    const target = surface.captureSourceTableCellMerge(
      {
        section,
        tableNode,
        rows,
        columns,
        cells: cells
          .filter(({ row, column }) => row === 1 && column >= 1)
          .map(({ listNode, row, column, paragraphs }) => ({ listNode, row, column, paragraphs })),
      },
      () => true,
    );
    assert(target);
    const edit = await editor.dispatchCommand(MERGE_SOURCE_TABLE_CELLS_COMMAND, target);
    assert.equal(edit.status, 'committed-with-snapshot', edit.error);
    const saved = (await editor.save()).bytes;
    await editor.undo();
    assert.deepEqual((await editor.save()).bytes, before);
    await editor.redo();
    assert.deepEqual((await editor.save()).bytes, saved);
    await editor.load(saved, { format: 'hwpx', editable: true });
    const { content } = editor.getEditorState();
    const merged = content.tables[4].cells.find(({ row, column }) => row === 1 && column === 1);
    assert.equal(merged.columnSpan, 2);
    const pictures = content.pictures.filter(
      (picture) => picture.section === section && merged.paragraphs.includes(picture.paragraph),
    );
    assert.equal(pictures.length, 2);
    const [inline] = pictures.filter((picture) => picture.geometry.treatAsCharacter);
    const [floating] = pictures.filter((picture) => !picture.geometry.treatAsCharacter);
    assert(inline && floating);
    const scene = layoutTableBodyContent(
      content,
      (text) => ({ width: [...text].length * 6, height: 12 }),
      20000,
    );
    assert.equal(scene.state, 'paginated', scene.error);
    const bounds = scene.boxes.find(({ listNode }) => listNode === merged.listNode);
    assert(bounds);
    const item = inlinePictureIndex(content).get(
      picturePositionKey(section, inline.paragraph, inline.anchorUnit),
    );
    const placed = scene.rows
      .map((row, index) => inlinePictureRowPlacement(item, row, index))
      .filter(({ state }) => state === 'placed');
    assert.equal(placed.length, 1);
    const floatingBox = scene.flowPictures.find(
      ({ pictureNode }) => pictureNode === floating.pictureNode,
    );
    assert(floatingBox);
    for (const { rectangle: r } of [placed[0], floatingBox]) {
      assert(
        r.y >= bounds.y - 1e-8 && r.y + r.height <= bounds.y + bounds.height + 1e-8,
        'picture extends outside merged cell',
      );
    }
  } finally {
    await editor.dispose();
  }
});
