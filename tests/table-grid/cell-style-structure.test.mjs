import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCellWidthFixture } from '../helpers/source-table-cell-width-fixture.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';

assert(process.env.HWPJS_TEST_WASM, 'Explicit HWPJS_TEST_WASM required');
const module = await WebAssembly.compile(readFileSync(process.env.HWPJS_TEST_WASM));
const [LEFT, RIGHT, TOP, BOTTOM] = [1, 2, 4, 8];
const formats = {
  hwp5: {
    source: () =>
      readFileSync(
        new URL(
          '../../apps/docs/docs/public/editor/fixtures/hwp5-table-insert-default-border.hwp',
          import.meta.url,
        ),
      ),
    open: (bytes) => createExperimentalHwp5Editor(module, bytes),
    save: (editor) => editor.save({ allowStaleLayout: true }).bytes,
    texts: (editor) =>
      Array.from({ length: editor.paragraphCount(0) }, (_, index) =>
        editor.text(0, index).replace(/\r$/, ''),
      ),
    replaceText: (editor, paragraph, length, text) =>
      editor.splice({ section: 0, paragraph, startUnit: 0, endUnit: length, text }),
    colors(editor) {
      const styles = new Map(editor.borderFillSources().map((style) => [style.id, style.borders]));
      return editor.cellLayoutSources(0).map((cell) =>
        styles
          .get(cell.border_fill_id)
          .slice(0, 4)
          .map((edge) => edge.color),
      );
    },
  },
  hwpx: {
    source: () => createCellWidthFixture(module),
    async open(bytes) {
      const editor = await createHwpxEditor(module);
      editor.open(bytes);
      return editor;
    },
    save: (editor) => editor.save(),
    // 구역 설정만 있는 0번 문단은 snapshot에 나오지 않는다.
    texts: (editor) => ['', ...editor.paragraphTextSnapshot(0).map((row) => row.text)],
    replaceText: (editor, paragraph, length, text) => editor.splice(0, paragraph, 0, length, text),
    colors(editor) {
      const { cells, styles } = editor.tableBorderSources(0);
      return cells.map((cell) => styles[cell.style_index].edges.map((edge) => edge.color));
    },
  },
};
const color = (row, column, edge) => ((row + 1) << 16) | ((column + 1) << 8) | edge;

for (const [format, api] of Object.entries(formats)) {
  async function colored(t) {
    const editor = await api.open(await api.source());
    t.after(() => editor.close());
    editor.enableHistoryV2();
    const cells = editor.tableBindings(0);
    const { rows, columns, tableNode } = cells[0];
    for (const edge of [LEFT, RIGHT, TOP, BOTTOM])
      editor.setCellBorders(
        cells.map((cell) => ({
          section: 0,
          tableNode: cell.tableNode,
          listNode: cell.listNode,
          edges: edge,
          style: 'SOLID',
          width: 12,
          color: color(cell.row, cell.column, edge),
        })),
      );
    return { editor, rows, columns, tableNode };
  }
  async function saved(editor) {
    const reopened = await api.open(api.save(editor));
    try {
      return { cells: api.colors(reopened), table: reopened.tableBindings(0) };
    } finally {
      reopened.close();
    }
  }
  test(`${format}: 테두리를 바꾼 셀을 저장하지 않고 합치면 바깥 선이 남는다`, async (t) => {
    const { editor, rows, columns, tableNode } = await colored(t);
    const before = await saved(editor);
    const revision = editor.historyRevision();
    const result = editor.mergeSourceTableCells({
      binding: editor.sourceTableCellMergeBinding(),
      section: 0,
      tableNode,
      expectedRows: rows,
      expectedColumns: columns,
      top: 0,
      left: 0,
      bottom: 2,
      right: 2,
    });
    assert.equal(result.application, 'applied', result.error);
    const at = (row, column) => before.cells[row * columns + column];
    const after = await saved(editor);
    assert.deepEqual(after.cells, [
      [at(0, 0)[0], at(0, 1)[1], at(0, 0)[2], at(1, 0)[3]],
      ...before.cells.filter((_, i) => i >= 2 * columns || i % columns >= 2),
    ]);
    assert.equal(editor.undo(), true);
    assert.equal(editor.historyRevision(), revision);
    assert.deepEqual(await saved(editor), before);
    assert.equal(editor.redo(), true);
    assert.deepEqual(await saved(editor), after);
  });

  test(`${format}: 빈 셀을 합치면 빈 문단이 남지 않는다`, async (t) => {
    const editor = await api.open(await api.source());
    t.after(() => editor.close());
    editor.enableHistoryV2();
    const cells = editor.tableBindings(0).filter((cell) => cell.row < 2 && cell.column < 2);
    const lengths = api.texts(editor).map((text) => text.length);
    for (const { row, column, paragraph } of cells)
      api.replaceText(editor, paragraph, lengths[paragraph], row === 1 && column === 1 ? '글' : '');
    const before = api.texts(editor);
    const { rows, columns, tableNode } = editor.tableBindings(0)[0];
    const result = editor.mergeSourceTableCells({
      binding: editor.sourceTableCellMergeBinding(),
      section: 0,
      tableNode,
      expectedRows: rows,
      expectedColumns: columns,
      top: 0,
      left: 0,
      bottom: 2,
      right: 2,
    });
    assert.equal(result.application, 'applied', result.error);
    // 첫 셀의 문단은 비어 있어도 남고, 나머지 셀은 내용이 있을 때만 남는다.
    const kept = [cells[0].paragraph, cells[3].paragraph];
    const outside = before.filter((_, i) => cells.every((cell) => cell.paragraph !== i));
    outside.splice(kept[0], 0, ...kept.map((paragraph) => before[paragraph]));
    assert.deepEqual(api.texts(editor), outside);
    assert.equal(editor.undo(), true);
    assert.deepEqual(api.texts(editor), before);
  });

  test(`${format}: 테두리를 바꾼 표에 저장하지 않고 행과 열을 넣고 지운다`, async (t) => {
    const { editor, rows, columns, tableNode } = await colored(t);
    const before = await saved(editor);
    const grid = Array.from({ length: rows }, (_, row) =>
      before.cells.slice(row * columns, (row + 1) * columns),
    );
    for (const [action, index, expected] of [
      ['insert-row', 1, grid.toSpliced(1, 0, grid[0])],
      ['insert-column', columns, grid.map((row) => [...row, row.at(-1)])],
      ['delete-row', 0, grid.slice(1)],
      ['delete-column', 1, grid.map((row) => row.toSpliced(1, 1))],
    ]) {
      editor.editSourceTableGrid({
        section: 0,
        tableNode,
        expectedRows: rows,
        expectedColumns: columns,
        action,
        index,
        ...(format === 'hwp5' ? { layout: 'observed8' } : {}),
      });
      assert.deepEqual((await saved(editor)).cells, expected.flat(), action);
      assert.equal(editor.undo(), true);
      assert.deepEqual(await saved(editor), before);
    }
  });
}
