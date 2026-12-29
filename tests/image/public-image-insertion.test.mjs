import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as core from '../../packages/hwpjs/dist/index.js';
import * as runtime from '../../packages/hwpjs/dist/runtime.js';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { previewDrawingOutlineLayers } from '../../web/preview/drawing-outline-layers.mjs';
import { printTextboxSources, indexPrintTextboxes } from '../../web/preview/print-textboxes.mjs';
import { printHwp5PictureSources } from '../../web/preview/print-picture-pages.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { previewLineLayers } from '../../web/preview/line-layers.mjs';

const fixtures = new URL('../../apps/docs/docs/public/editor/fixtures/', import.meta.url);
const images = new URL('../../src/testing/fixtures/image-source-crop/', import.meta.url);
const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert.match(process.env.HWPJS_TEST_WASM_EXPECTED_SHA256 ?? '', /^[0-9a-f]{64}$/);
assert.equal(sha256(wasm), process.env.HWPJS_TEST_WASM_EXPECTED_SHA256);
const module = await runtime.createWasmModuleLoader({ fetch: async () => new Response(wasm) })();

// Whole-file hashes independently checked against the CFB and ZIP/XML
// structures after insertion from these public blank fixtures. For HWP5
// the sole change from the original insertion results is local version
// 1 at byte 18 of the picture component, independent of the image type.
const savedFiles = [
  ['hwp5', 'png', 'fa3ba2a5d211f38ff6ad80d43e7c3b71430167ca80373958e163c05da04f092c'],
  ['hwp5', 'jpg', 'ffc4794758e8a75928b6fe02293150d06a18a14af548b7bcba6542d20731d67f'],
  ['hwpx', 'png', '3beb9964f3a194f9d54ecac8ccc11949d1289fa141487028f6d070fd2b4ef255'],
  ['hwpx', 'jpg', '2917e05616ab6d2b149554a06ecbce53492f812f0c00931c687dc2ebe35814c7'],
];

for (const [format, extension, expected] of savedFiles) {
  test(`public SDK inserts ${extension} into ${format} through save, undo, redo and fresh reopen`, async () => {
    const suffix = format === 'hwp5' ? 'hwp' : 'hwpx';
    const input = await readFile(new URL(`image-insert-blank.${suffix}`, fixtures));
    const image = await readFile(new URL(`own-quadrants.${extension}`, images));
    const editor = core.createEditor({
      runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
    });
    const load = (bytes) => editor.load(new Uint8Array(bytes), { format, editable: true });
    const save = async (edited) =>
      Buffer.from(
        (await editor.save(edited && format === 'hwp5' ? { allowStaleLayout: true } : {})).bytes,
      );
    const state = () => editor.getEditorState();
    try {
      await load(input);
      assert.equal(state().status, 'ready');
      const first = state().content.paragraphs[0];
      assert.equal(first.text.replaceAll('\ufffc', ''), '');
      await editor.setSelection(
        core.createParagraphSelection(state(), {
          section: first.section,
          paragraph: first.paragraph,
          startUnit: first.text.length,
        }),
      );
      const target =
        format === 'hwp5'
          ? state().selection
          : await editor.getInlineObjectInsertTarget(
              { section: first.section, paragraph: first.paragraph + 1 },
              first.text.length,
            );
      const result = await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
        target,
        selectionVersion: state().stateVersion,
        options: { imageBytes: new Uint8Array(image), width: 7200, height: 3600 },
      });
      assert.equal(result.status, 'committed-with-snapshot');
      assert.equal(state().nativeHistoryRevision, 1);
      const saved = await save(true);
      assert.equal(sha256(saved), expected);
      await editor.undo();
      assert.deepEqual(await save(false), input);
      await editor.redo();
      assert.deepEqual(await save(true), saved);
      await load(saved);
      assert.equal(state().nativeHistoryRevision, 0);
      assert.deepEqual(await save(false), saved);
    } finally {
      await editor.dispose();
    }
  });
}

test('public SDK inserts beside source lines and paginates both the image and line overlays', async () => {
  const input = await readFile(new URL('shapeline.hwp', fixtures));
  const image = await readFile(new URL('own-quadrants.png', images));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const state = () => editor.getEditorState();
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
  try {
    await load(input);
    const first = state().content.paragraphs[0];
    await editor.setSelection(
      core.createParagraphSelection(state(), {
        section: first.section,
        paragraph: first.paragraph,
        startUnit: first.text.length,
      }),
    );
    const { selection, stateVersion } = state();
    const result = await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
      target: selection,
      selectionVersion: stateVersion,
      options: { imageBytes: new Uint8Array(image), width: 7200, height: 3600 },
    });
    assert.equal(result.status, 'committed-with-snapshot');
    const saved = await editor.save({ allowStaleLayout: true });
    await load(saved.bytes);
    const content = state().content;
    assert.equal(content.pictures.length, 1);
    assert.equal(content.lines.length, 2);
    const layout = layoutHwp5PageContent(content, (text) => text.length * 8);
    assert.equal(layout.state, 'paginated', layout.error);
    assert.equal(layout.pages.length, 1);
    const lines = previewLineLayers(content, layout, layout.width);
    assert.equal(lines.unavailable.length, 0);
    assert.equal(lines.behind.length + lines.front.length, 2);
  } finally {
    await editor.dispose();
  }
});

for (const format of ['hwp5', 'hwpx']) {
  for (const extension of ['png', 'jpg']) {
    test(
      'public ' + format + ' inserts a ' + extension + ' after text in an existing cell',
      async () => {
        const suffix = format === 'hwp5' ? 'hwp' : 'hwpx';
        const input = await readFile(new URL(format + '-table-merge.' + suffix, fixtures));
        const bytes = await readFile(new URL('own-quadrants.' + extension, images));
        const editor = core.createEditor({
          runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
        });
        const load = (file) => editor.load(new Uint8Array(file), { format, editable: true });
        const state = () => editor.getEditorState();
        const save = async () =>
          Buffer.from(
            (await editor.save(format === 'hwp5' ? { allowStaleLayout: true } : {})).bytes,
          );
        try {
          await load(input);
          const original = state().content.paragraphs.map((p) => p.text);
          assert.equal(original[1], '첫 행');
          const expected = original.slice();
          expected[1] += '\ufffc';
          const check = () => {
            const { paragraphs, pictures } = state().content;
            assert.deepEqual(
              paragraphs.map((p) => p.text),
              expected,
            );
            assert.equal(paragraphs[1].tableCell.row, 0);
            assert.equal(paragraphs[1].tableCell.column, 0);
            assert.equal(pictures.length, 1);
            const [p] = pictures;
            assert.deepEqual(
              [p.paragraph, p.anchorUnit, p.geometry.width, p.geometry.height],
              [1, 3, 2400, 1200],
            );
            assert.equal(p.state, 'located');
          };
          await editor.setSelection(
            core.createParagraphSelection(state(), { section: 0, paragraph: 1, startUnit: 3 }),
          );
          const target =
            format === 'hwp5'
              ? state().selection
              : await editor.getInlineObjectInsertTarget({ section: 0, paragraph: 2 }, 3);
          const command = (height, width = 2400) =>
            editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
              target,
              selectionVersion: state().stateVersion,
              options: { imageBytes: new Uint8Array(bytes), width, height },
            });
          const beforeReject = state();
          // A HWP5 row grows with its picture, so only the cell width is a limit.
          const over = format === 'hwp5' ? await command(1200, 42521) : await command(42521);
          assert.notEqual(over.status, 'committed-with-snapshot');
          if (format === 'hwp5') {
            assert.deepEqual(state().selection, target);
            assert.equal(state().viewRevision, beforeReject.viewRevision);
            assert(state().stateVersion > beforeReject.stateVersion);
            const stale = await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
              target,
              selectionVersion: beforeReject.stateVersion,
              options: { imageBytes: new Uint8Array(bytes), width: 2400, height: 1200 },
            });
            assert.equal(stale.status, 'rejected-unapplied');
          }
          assert.equal(state().nativeHistoryRevision, 0);
          assert.deepEqual(await save(), input);
          assert.equal((await command(1200)).status, 'committed-with-snapshot');
          check();
          if (format === 'hwp5') await assert.rejects(editor.save(), /LayoutReflowRequired/);
          const saved = await save();
          await editor.undo();
          assert.deepEqual(await save(), input);
          await editor.redo();
          check();
          assert.deepEqual(await save(), saved);
          await load(saved);
          check();
          assert.deepEqual(await save(), saved);
        } finally {
          await editor.dispose();
        }
      },
    );
  }
}

test('public HWPX inserts into an empty source cell between captioned tables', async () => {
  const input = await readFile(new URL('table2.hwpx', fixtures));
  const image = await readFile(new URL('own-quadrants.png', images));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (file) => editor.load(new Uint8Array(file), { format: 'hwpx', editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save()).bytes);
  try {
    await load(input);
    const expected = state().content.paragraphs.map((p) => p.text);
    assert.equal(expected[2], '');
    expected[2] = '\ufffc';
    await editor.setSelection(
      core.createParagraphSelection(state(), { section: 0, paragraph: 2, startUnit: 0 }),
    );
    const target = await editor.getInlineObjectInsertTarget({ section: 0, paragraph: 3 }, 0);
    assert.equal(target.address.owner.kind, 'sourceCell');
    const insert = (width, height) =>
      editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
        target,
        selectionVersion: state().stateVersion,
        options: { imageBytes: new Uint8Array(image), width, height },
      });
    for (const [width, height] of [
      [40935, 900],
      [1200, 65481],
    ]) {
      assert.notEqual((await insert(width, height)).status, 'committed-with-snapshot');
      assert.equal(state().nativeHistoryRevision, 0);
      assert.deepEqual(await save(), input);
    }
    assert.equal((await insert(1200, 900)).status, 'committed-with-snapshot');
    const check = () => {
      const { paragraphs, pictures } = state().content;
      assert.deepEqual(
        paragraphs.map((p) => p.text),
        expected,
      );
      assert.equal(pictures.length, 1);
      const [pic] = pictures;
      assert.deepEqual(
        [pic.state, pic.paragraph, pic.anchorUnit, pic.geometry.width, pic.geometry.height],
        ['located', 2, 0, 1200, 900],
      );
      assert.equal(paragraphs[2].tableCell.row, 0);
      assert.equal(paragraphs[2].tableCell.column, 0);
    };
    check();
    const edited = await save();
    await editor.undo();
    assert.deepEqual(await save(), input);
    await editor.redo();
    check();
    assert.deepEqual(await save(), edited);
    await load(edited);
    check();
    assert.deepEqual(await save(), edited);
  } finally {
    await editor.dispose();
  }
});

test('public HWPX keeps horizontal and vertical spans when inserting into each physical cell', async () => {
  const input = await readFile(new URL('table.hwpx', fixtures));
  const bytes = await readFile(new URL('own-quadrants.jpg', images));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (file) => editor.load(new Uint8Array(file), { format: 'hwpx', editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save()).bytes);
  const spans = [
    [0, 0, 1, 1],
    [0, 1, 1, 1],
    [0, 2, 2, 1],
    [1, 0, 1, 2],
  ];
  try {
    for (const [index, [, , , columns]] of spans.entries()) {
      await load(input);
      const paragraph = index + 1;
      const check = () => {
        const { tables, paragraphs, pictures } = state().content;
        assert.deepEqual(
          tables[0].cells.map((c) => [c.row, c.column, c.rowSpan, c.columnSpan]),
          spans,
        );
        assert.deepEqual(
          paragraphs.slice(1, 5).map((p) => p.text),
          spans.map((_, i) => (i === index ? '\ufffc' : '')),
        );
        assert.deepEqual(
          pictures.map((p) => [p.paragraph, p.anchorUnit, p.state]),
          [[paragraph, 0, 'located']],
        );
      };
      await editor.setSelection(
        core.createParagraphSelection(state(), { section: 0, paragraph, startUnit: 0 }),
      );
      const target = await editor.getInlineObjectInsertTarget(
        { section: 0, paragraph: paragraph + 1 },
        0,
      );
      const cell = state().content.tables[0].cells[index];
      assert.equal(target.address.owner.list_node, cell.listNode);
      const insert = (width) =>
        editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
          target,
          selectionVersion: state().stateVersion,
          options: { imageBytes: new Uint8Array(bytes), width, height: 900 },
        });
      // The horizontal span shares just one pair of insets across both columns.
      const limit = 3779 * columns - 282;
      assert.notEqual((await insert(limit + 1)).status, 'committed-with-snapshot');
      assert.equal(state().nativeHistoryRevision, 0);
      assert.deepEqual(await save(), input);
      assert.equal((await insert(limit)).status, 'committed-with-snapshot');
      check();
      const edited = await save();
      await editor.undo();
      assert.deepEqual(await save(), input);
      await editor.redo();
      check();
      assert.deepEqual(await save(), edited);
      await load(edited);
      check();
      assert.deepEqual(await save(), edited);
    }
  } finally {
    await editor.dispose();
  }
});

test('public HWP5 inserts the same picture immediately after merging and after reopening', async () => {
  const input = await readFile(new URL('hwp5-table-merge.hwp', fixtures));
  const imageBytes = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (file) => editor.load(new Uint8Array(file), { format: 'hwp5', editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  try {
    for (const horizontal of [true, false]) {
      await load(input);
      const lease = editor.acquireInputSurface({
        commitComposition: () => 'unchanged',
        cancelComposition() {},
      });
      const { section, tableNode, rows, columns, cells } = state().content.tables[0];
      const merge = lease.captureSourceTableCellMerge(
        {
          section,
          tableNode,
          rows,
          columns,
          cells: cells
            .filter((c) => (horizontal ? c.row === 0 && c.column < 2 : c.column === 1))
            .map(({ listNode, row, column, paragraphs }) => ({
              listNode,
              row,
              column,
              paragraphs,
            })),
        },
        () => true,
      );
      assert.equal(
        (await editor.dispatchCommand(core.MERGE_SOURCE_TABLE_CELLS_COMMAND, merge)).status,
        'committed-with-snapshot',
      );
      lease.release();
      const paragraph = horizontal ? 1 : 2;
      const startUnit = horizontal ? 3 : 0;
      const select = () =>
        editor.setSelection(
          core.createParagraphSelection(state(), { section, paragraph, startUnit }),
        );
      const insert = (width, height) =>
        editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
          target: state().selection,
          selectionVersion: state().stateVersion,
          options: { imageBytes, width, height },
        });
      const merged = await save();
      await select();
      assert.equal((await insert(1200, 900)).status, 'committed-with-snapshot');
      const live = await save();
      await editor.undo();
      assert.deepEqual(await save(), merged);
      await editor.undo();
      assert.deepEqual(await save(), input);
      await editor.redo();
      assert.deepEqual(await save(), merged);
      await editor.redo();
      assert.deepEqual(await save(), live);
      await load(merged);
      const expected = state().content.paragraphs.map((p) => p.text);
      assert.equal(expected[paragraph], horizontal ? '첫 행' : '');
      expected[paragraph] += '\ufffc';
      const spans = () =>
        state().content.tables[0].cells.map((c) => [
          c.row,
          c.column,
          c.rowSpan,
          c.columnSpan,
          c.width,
          c.height,
        ]);
      const previous = spans();
      assert.deepEqual(
        previous[paragraph - 1],
        horizontal ? [0, 0, 1, 2, 24000, 3200] : [0, 1, 2, 1, 12000, 6400],
      );
      await select();
      const [, , , , w] = previous[paragraph - 1];
      assert.notEqual((await insert(w + 1, 900)).status, 'committed-with-snapshot');
      assert.equal(state().nativeHistoryRevision, 0);
      assert.deepEqual(await save(), merged);
      assert.equal((await insert(1200, 900)).status, 'committed-with-snapshot');
      const check = () => {
        assert.deepEqual(spans(), previous);
        assert.deepEqual(
          state().content.paragraphs.map((p) => p.text),
          expected,
        );
        assert.deepEqual(
          state().content.pictures.map((p) => [p.paragraph, p.anchorUnit, p.state]),
          [[paragraph, startUnit, 'located']],
        );
      };
      check();
      const edited = await save();
      assert.deepEqual(edited, live);
      await editor.undo();
      assert.deepEqual(await save(), merged);
      await editor.redo();
      check();
      assert.deepEqual(await save(), edited);
      await load(edited);
      check();
      assert.deepEqual(await save(), edited);
    }
  } finally {
    await editor.dispose();
  }
});

test('public HWPX grows text cells from their stored margins and keeps all other paragraphs intact', async () => {
  const input = await readFile(new URL('sample-5017.hwpx', fixtures));
  const imageBytes = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwpx', editable: true });
  const save = async () => Buffer.from((await editor.save()).bytes);
  const state = () => editor.getEditorState();
  try {
    for (const paragraph of [6, 7, 8, 9, 10]) {
      await load(input);
      const initial = state().content.paragraphs.map((p) => p.text);
      assert.deepEqual(initial.slice(6, 11), ['A0', 'B0', 'A1', 'B10', 'B11']);
      const unit = initial[paragraph].length;
      const cell = state()
        .content.tables.flatMap((table) => table.cells)
        .find((candidate) => candidate.paragraphs.includes(paragraph));
      assert.equal(cell.height, 282);
      assert.deepEqual(cell.paragraphs, paragraph < 9 ? [paragraph] : [9, 10]);
      const expected = initial.slice();
      expected[paragraph] += '\ufffc';
      const check = () => {
        const { paragraphs, pictures } = state().content;
        assert.deepEqual(
          paragraphs.map((p) => p.text),
          expected,
        );
        assert.equal(paragraphs[9].tableCell.listNode, paragraphs[10].tableCell.listNode);
        const match = pictures.filter(
          (p) => p.section === 0 && p.paragraph >= 6 && p.paragraph <= 10,
        );
        assert.deepEqual(
          match.map((p) => [p.paragraph, p.anchorUnit, p.state]),
          [[paragraph, unit, 'located']],
        );
      };
      await editor.setSelection(
        core.createParagraphSelection(state(), { section: 0, paragraph, startUnit: unit }),
      );
      const target = await editor.getInlineObjectInsertTarget(
        { section: 0, paragraph: paragraph + 1 },
        unit,
      );
      assert.equal(
        target.address.owner.list_node,
        state().content.paragraphs[paragraph].tableCell.listNode,
      );
      const insert = (width) =>
        editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
          target,
          selectionVersion: state().stateVersion,
          options: { imageBytes, width, height: 900 },
        });
      assert.notEqual((await insert(20227 - 282 + 1)).status, 'committed-with-snapshot');
      assert.equal(state().nativeHistoryRevision, 0);
      assert.deepEqual(await save(), input);
      assert.equal((await insert(1200)).status, 'committed-with-snapshot');
      check();
      const saved = await save();
      await editor.undo();
      assert.deepEqual(await save(), input);
      await editor.redo();
      check();
      assert.deepEqual(await save(), saved);
      await load(saved);
      check();
      assert.deepEqual(await save(), saved);
      if (paragraph === 7) {
        assert.equal(cell.sourceLineWrap, 1);
        const append = async (unit, width) => {
          const next = await editor.getInlineObjectInsertTarget(
            { section: 0, paragraph: paragraph + 1 },
            unit,
          );
          return editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
            target: next,
            selectionVersion: state().stateVersion,
            options: { imageBytes, width, height: 900 },
          });
        };
        assert.equal((await append(2, 1200)).status, 'rejected-unapplied');
        assert.equal((await append(3, 19945 - 1200)).status, 'rejected-unapplied');
        assert.deepEqual(await save(), saved);
        assert.equal((await append(3, 4800)).status, 'committed-with-snapshot');
        const both = await save();
        await editor.undo();
        assert.deepEqual(await save(), saved);
        await editor.redo();
        assert.deepEqual(await save(), both);
        await load(both);
        const content = state().content;
        assert.equal(content.paragraphs[7].text, 'B0\ufffc\ufffc');
        assert.deepEqual(
          content.pictures
            .filter((p) => p.paragraph === 7)
            .map((p) => [p.anchorUnit, p.geometry.width]),
          [
            [2, 1200],
            [3, 4800],
          ],
        );
        assert.deepEqual(await save(), both);
      }
      if (paragraph < 9) continue;
      const sibling = paragraph === 9 ? 10 : 9;
      await editor.setSelection(
        core.createParagraphSelection(state(), { section: 0, paragraph: sibling, startUnit: 3 }),
      );
      const peer = await editor.getInlineObjectInsertTarget(
        { section: 0, paragraph: sibling + 1 },
        3,
      );
      assert.equal(peer.address.owner.list_node, target.address.owner.list_node);
      const result = await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
        target: peer,
        selectionVersion: state().stateVersion,
        options: { imageBytes, width: 4800, height: 2400 },
      });
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      const both = await save();
      await editor.undo();
      assert.deepEqual(await save(), saved);
      await editor.redo();
      assert.deepEqual(await save(), both);
      await load(both);
      assert.deepEqual(await save(), both);
      expected[sibling] += '\ufffc';
      assert.deepEqual(
        state().content.paragraphs.map((p) => p.text),
        expected,
      );
      const pair = state().content.pictures.filter((p) => p.paragraph === 9 || p.paragraph === 10);
      assert.deepEqual(
        pair.map((p) => [p.paragraph, p.anchorUnit, p.geometry.width]),
        [9, 10].map((i) => [i, 3, i === sibling ? 4800 : 1200]),
      );
      assert.notEqual(pair[0].pictureNode, pair[1].pictureNode);
    }
  } finally {
    await editor.dispose();
  }
});

test('public HWP5 inserts using current table padding or the selected cell override', async () => {
  const input = await readFile(new URL('hwp5-table-merge.hwp', fixtures));
  const imageBytes = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  try {
    for (const inherit of [false, true]) {
      await editor.load(new Uint8Array(input), { format: 'hwp5', editable: true });
      const { section, tableNode, rows, columns, cells } = state().content.tables[0];
      const {
        listNode,
        paragraphs: [paragraph],
      } = cells[0];
      const select = () =>
        editor.setSelection(
          core.createParagraphSelection(state(), { section, paragraph, startUnit: 3 }),
        );
      await select();
      const surface = editor.acquireInputSurface({
        commitComposition: () => 'unchanged',
        cancelComposition() {},
      });
      const observe = () =>
        surface.captureOriginalCellProperties(
          { section, paragraph, tableNode, listNode },
          () => true,
        );
      const edit = async (command, observation, patch) => {
        const read = await observation;
        assert.equal(read.state, 'available');
        const result = await editor.dispatchCommand(command, { target: read.target, patch });
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        await select();
      };
      try {
        const table = surface.captureOriginalTableDefaultInsets(
          { section, paragraph, tableNode, rows, columns },
          () => true,
        );
        await edit(
          core.SET_ORIGINAL_TABLE_DEFAULT_INSETS_COMMAND,
          editor.getOriginalTableDefaultInsets(table),
          [300, 150, 225, 75],
        );
        await edit(core.SET_ORIGINAL_CELL_INSETS_COMMAND, editor.getOriginalCellInsets(observe()), {
          mode: 'custom',
          left: 525,
          right: 225,
          top: 300,
          bottom: 150,
        });
        if (inherit)
          await edit(
            core.SET_ORIGINAL_CELL_INSETS_COMMAND,
            editor.getOriginalCellInsets(observe()),
            { mode: 'inherit' },
          );
      } finally {
        surface.release();
      }
      const before = await save();
      await select();
      const insert = (width, height) =>
        editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
          target: state().selection,
          selectionVersion: state().stateVersion,
          options: { imageBytes, width, height },
        });
      // The picture is one unit taller than the space in the cell. The row grows.
      const [w, h] = inherit ? [11550, 2901] : [11250, 2751];
      const revision = state().nativeHistoryRevision;
      assert.notEqual((await insert(w + 1, h)).status, 'committed-with-snapshot');
      assert.equal(state().nativeHistoryRevision, revision);
      assert.deepEqual(await save(), before);
      const inserted = await insert(w, h);
      assert.equal(inserted.status, 'committed-with-snapshot', inserted.error);
      const final = await save();
      await editor.undo();
      assert.deepEqual(await save(), before);
      await editor.redo();
      assert.deepEqual(await save(), final);
      await editor.load(final, { format: 'hwp5', editable: true });
      assert.deepEqual(await save(), final);
      const data = state().content;
      assert.deepEqual(data.tables[0].sourceGeometry.in_margin, [300, 150, 225, 75]);
      assert.equal(data.tables[0].cells[0].sourceMargin.has_margin, !inherit);
      assert.deepEqual(data.tables[0].cells[0].sourceMargin.margin, [525, 225, 300, 150]);
      assert.deepEqual(
        data.pictures.map((p) => [p.paragraph, p.anchorUnit, p.geometry.width, p.geometry.height]),
        [[paragraph, 3, w, h]],
      );
    }
  } finally {
    await editor.dispose();
  }
});

test('public HWP5 inserts in original cell paragraphs without moving a blank or another paragraph', async () => {
  const input = await readFile(new URL('hwp5-table-merge.hwp', fixtures));
  const imageBytes = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  try {
    for (const atUnit of [0, 1, 3]) {
      // Prepare the input through the existing HWP5 paragraph writer. The
      // public editor then works with the original records of the saved file.
      const writer = await createExperimentalHwp5Editor(module, new Uint8Array(input));
      let split;
      try {
        writer.enableHistoryDefault();
        writer.splitParagraph({ section: 0, paragraph: 1, atUnit });
        split = Buffer.from(writer.save({ allowStaleLayout: true }).bytes);
      } finally {
        writer.close();
      }
      for (const paragraph of [1, 2, 3]) {
        await load(split);
        const expected = state().content.paragraphs.map((p) => p.text);
        assert.deepEqual(expected.slice(1, 4), [
          '첫 행'.slice(0, atUnit),
          '첫 행'.slice(atUnit),
          '',
        ]);
        const startUnit = expected[paragraph].length;
        expected[paragraph] += '\ufffc';
        await editor.setSelection(
          core.createParagraphSelection(state(), { section: 0, paragraph, startUnit }),
        );
        const reply = await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
          target: state().selection,
          selectionVersion: state().stateVersion,
          options: { imageBytes, width: 1200, height: 900 },
        });
        assert.equal(reply.status, 'committed-with-snapshot', reply.error);
        const check = () => {
          const { paragraphs, tables, pictures } = state().content;
          assert.deepEqual(
            paragraphs.map((p) => p.text),
            expected,
          );
          assert.deepEqual(
            tables[0].cells.slice(0, 2).map((c) => c.paragraphs),
            [[1, 2], [3]],
          );
          assert.deepEqual(
            pictures.map((p) => [p.paragraph, p.anchorUnit, p.state]),
            [[paragraph, startUnit, 'located']],
          );
        };
        check();
        await assert.rejects(editor.save(), /LayoutReflowRequired/);
        const edited = await save();
        await editor.undo();
        assert.deepEqual(await save(), split);
        await editor.redo();
        assert.deepEqual(await save(), edited);
        await load(edited);
        check();
        assert.deepEqual(await save(), edited);

        if (paragraph === 3) continue;
        const other = 3 - paragraph;
        const unit = expected[other].length;
        const addToOther = async (width) => {
          await editor.setSelection(
            core.createParagraphSelection(state(), {
              section: 0,
              paragraph: other,
              startUnit: unit,
            }),
          );
          return editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
            target: state().selection,
            selectionVersion: state().stateVersion,
            options: { imageBytes, width, height: 2301 },
          });
        };
        assert.equal((await addToOther(12001)).status, 'rejected-unapplied');
        assert.deepEqual(await save(), edited);
        assert.equal((await addToOther(1200)).status, 'committed-with-snapshot');
        const both = await save();
        const verify = () => {
          const { content } = state();
          const sites = [...printHwp5PictureSources(content).values()];
          assert.deepEqual(
            sites.map((p) => [p.paragraph, p.anchorUnit]),
            [
              [1, atUnit],
              [2, 3 - atUnit],
            ],
          );
          const [first, second] = content.paragraphs.slice(1, 3);
          assert.equal(first.text, '첫 행'.slice(0, atUnit) + '\ufffc');
          assert.equal(second.text, '첫 행'.slice(atUnit) + '\ufffc');
          const shifted = {
            ...second,
            sourceOffsets: [
              { at: 0, source: 0 },
              { at: 4 - atUnit, source: 18 - atUnit },
            ],
          };
          assert.throws(
            () =>
              printHwp5PictureSources({
                ...content,
                paragraphs: content.paragraphs.map((p) => (p === second ? shifted : p)),
              }),
            /PrintObjectCoverageUnverified/,
          );
        };
        verify();
        await editor.undo();
        assert.deepEqual(await save(), edited);
        await editor.redo();
        assert.deepEqual(await save(), both);
        await load(both);
        verify();
        assert.deepEqual(await save(), both);
      }
    }
  } finally {
    await editor.dispose();
  }
});

test('public HWPX inserts beside a styled blank line and inside an entirely blank list', async () => {
  const input = await readFile(new URL('table-bug.hwpx', fixtures));
  const imageBytes = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwpx', editable: true });
  const save = async () => Buffer.from((await editor.save()).bytes);
  const state = () => editor.getEditorState();
  try {
    for (const paragraph of [206, 207, 308]) {
      await load(input);
      const { paragraphs } = state().content;
      const expected = paragraphs.map((p) => p.text);
      assert.deepEqual(expected.slice(206, 213), ['신', '', '', '청', '', '', '자']);
      assert.deepEqual(expected.slice(308, 310), ['', '']);
      const unit = expected[paragraph].length;
      expected[paragraph] += '\ufffc';
      await editor.setSelection(
        core.createParagraphSelection(state(), { section: 0, paragraph, startUnit: unit }),
      );
      const target = await editor.getInlineObjectInsertTarget(
        { section: 0, paragraph: paragraph + 1 },
        unit,
      );
      assert.equal(target.address.owner.list_node, paragraphs[paragraph].tableCell.listNode);
      const result = await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
        target,
        selectionVersion: state().stateVersion,
        options: { imageBytes, width: 1200, height: 900 },
      });
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      const saved = await save();
      await editor.undo();
      assert.deepEqual(await save(), input);
      await editor.redo();
      assert.deepEqual(await save(), saved);
      await load(saved);
      const content = state().content;
      assert.deepEqual(
        content.paragraphs.map((p) => p.text),
        expected,
      );
      assert.deepEqual(
        content.pictures
          .filter((p) => p.paragraph === paragraph)
          .map((p) => [p.anchorUnit, p.state]),
        [[unit, 'located']],
      );
      const layout = layoutPageContent(
        content,
        (t) => ({ width: t.length * 9, height: 40 / 3 }),
        20000,
        { documentOutput: true },
      );
      const { pages } = planPrintRaster(layout, 2, 0, content);
      const expectedText = printTextboxSources(content);
      const { front } = previewDrawingOutlineLayers(content, layout);
      const index = (l) =>
        indexPrintTextboxes(pages, expectedText, l.placedDrawings, front, l.rows, l);
      assert.equal(layout.pageLayoutMode, 'measured-body');
      const scenes = index(layout);
      assert.deepEqual(
        scenes.flatMap((scene) => [...scene.rows.keys()].map((row) => row.text)),
        ['주제'],
      );
      for (const key of ['inlineDrawingSources', 'inlineDrawingParagraphs']) {
        const [source] = layout[key];
        for (const values of [[], [{ ...source }], [source, source], { 0: source, length: 1 }])
          assert.throws(() => index({ ...layout, [key]: values }), /PrintTextboxPaintIncomplete/);
      }
      assert.throws(
        () => index({ ...layout, inlineDrawingPictures: content.pictures }),
        /PrintTextboxPaintIncomplete/,
      );
      assert.deepEqual(await save(), saved);
    }
  } finally {
    await editor.dispose();
  }
});

for (const reopen of [false, true])
  test(
    'public HWP5 edits other cells after resizing a picture ' +
      (reopen ? 'and reopening the file' : 'in the same session'),
    async () => {
      const png = await readFile(new URL('own-quadrants.png', images));
      const jpeg = await readFile(new URL('own-quadrants.jpg', images));
      const editor = core.createEditor({
        runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
      });
      const load = (bytes) =>
        editor.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
      const state = () => editor.getEditorState();
      const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
      const committed = (result) =>
        assert.equal(result.status, 'committed-with-snapshot', result.error);
      const select = async (row) => {
        await editor.setSelection(
          core.createParagraphSelection(state(), {
            section: 0,
            paragraph: row.paragraph,
            startUnit: row.text.length,
          }),
        );
        return state().selection;
      };
      const insert = async (cell, image) => {
        const target = await select(state().content.paragraphs.filter((p) => p.tableCell)[cell]);
        return editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
          target,
          selectionVersion: state().stateVersion,
          options: { imageBytes: new Uint8Array(image), width: 4800, height: 2400 },
        });
      };
      const resize = (picture, width, height) =>
        editor.requestExperimental(
          { kind: 'picture-resize', section: 0, pictureNode: picture.recordNode, width, height },
          { mutation: true, token: state().token },
        );
      const sizes = () =>
        state().content.pictures.map(({ geometry }) => [geometry.width, geometry.height]);
      try {
        await load(await readFile(new URL('charstyle.hwp', fixtures)));
        const target = await select(state().content.paragraphs[0]);
        const { resources } = core.getTableInsertAvailability(state(), target);
        committed(
          await editor.dispatchCommand(core.INSERT_TABLE_COMMAND, {
            target,
            options: { rows: 2, columns: 2, width: 20000, rowHeight: 5400, resources },
          }),
        );
        await load(await save());
        committed(await insert(1, png));
        const placed = await save();
        committed(await resize(state().content.pictures[0], 3600, 1800));
        committed(await resize(state().content.pictures[0], 3000, 2100));
        const resized = await save();
        assert.deepEqual(sizes(), [[3000, 2100]]);
        if (reopen) await load(resized);

        committed(await insert(0, jpeg));
        const both = await save();
        assert.deepEqual(sizes(), [
          [4800, 2400],
          [3000, 2100],
        ]);
        assert.equal(printHwp5PictureSources(state().content).size, 2);
        const { pictures } = state().content;
        const capture = await editor.captureHwp5PictureDeletion(
          { kind: 'picture', section: 0, pictureNode: pictures[1].recordNode },
          state().token,
          () => true,
        );
        committed(await editor.applyHwp5PictureDeletion(capture));
        const deleted = await save();
        assert.deepEqual(sizes(), [[4800, 2400]]);

        await editor.undo();
        assert.deepEqual(await save(), both);
        await editor.undo();
        assert.deepEqual(await save(), resized);
        if (!reopen) {
          await editor.undo();
          await editor.undo();
          assert.deepEqual(await save(), placed);
          await editor.redo();
          await editor.redo();
          assert.deepEqual(await save(), resized);
        }
        await editor.redo();
        await editor.redo();
        assert.deepEqual(await save(), deleted);
        await load(both);
        assert.deepEqual(await save(), both);
      } finally {
        await editor.dispose();
      }
    },
  );

test('public HWP5 deletes a body picture right after resizing it', async () => {
  const input = await readFile(new URL('picture-resize.hwp', fixtures));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  const committed = (result) =>
    assert.equal(result.status, 'committed-with-snapshot', result.error);
  const remove = async () =>
    editor.applyHwp5PictureDeletion(
      await editor.captureHwp5PictureDeletion(
        { kind: 'picture', section: 0, pictureNode: state().content.pictures[0].recordNode },
        state().token,
        () => true,
      ),
    );
  try {
    await load(input);
    const count = state().content.pictures.length;
    committed(
      await editor.requestExperimental(
        {
          kind: 'picture-resize',
          section: 0,
          pictureNode: state().content.pictures[0].recordNode,
          width: 3333,
          height: 1777,
        },
        { mutation: true, token: state().token },
      ),
    );
    const resized = await save();
    committed(await remove());
    assert.equal(state().content.pictures?.length ?? 0, count - 1);
    const deleted = await save();
    await editor.undo();
    assert.deepEqual(await save(), resized);
    await editor.undo();
    assert.deepEqual(await save(), input);
    await editor.redo();
    await editor.redo();
    assert.deepEqual(await save(), deleted);
    await load(resized);
    committed(await remove());
    assert.deepEqual(await save(), deleted);
  } finally {
    await editor.dispose();
  }
});

test('public HWP5 edits table cells while typed text is unsaved', async () => {
  const input = await readFile(new URL('hwp5-table-merge.hwp', fixtures));
  const png = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  const committed = (result) =>
    assert.equal(result.status, 'committed-with-snapshot', result.error);
  const select = async (paragraph) => {
    await editor.setSelection(
      core.createParagraphSelection(state(), { section: 0, paragraph, startUnit: 0 }),
    );
    return { target: state().selection, selectionVersion: state().stateVersion };
  };
  const picture = async (paragraph) =>
    committed(
      await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
        ...(await select(paragraph)),
        options: { width: 1200, height: 900, imageBytes: png },
      }),
    );
  const actions = [
    () => picture(6),
    async () =>
      committed(
        await editor.dispatchCommand(core.INSERT_EQUATION_COMMAND, {
          ...(await select(6)),
          options: {
            script: 'x over y',
            width: 2000,
            height: 1000,
            baseLine: 85,
            baseUnit: 1000,
            version: 'Equation Version 60',
            font: 'HYhwpEQ',
            colorRgb: 0,
            lineMode: false,
          },
        }),
      ),
    async () =>
      committed(
        await editor.applyHwp5PictureDeletion(
          await editor.captureHwp5PictureDeletion(
            { kind: 'picture', section: 0, pictureNode: state().content.pictures[0].recordNode },
            state().token,
            () => true,
          ),
        ),
      ),
    async () => {
      const [table] = state().content.tables;
      const [cell] = state().content.paragraphs.filter((row) => row.tableCell);
      await select(cell.paragraph);
      const surface = editor.acquireInputSurface({
        commitComposition: () => 'unchanged',
        cancelComposition() {},
      });
      try {
        const captured = state();
        const selection = surface.captureOriginalCellProperties(
          {
            section: 0,
            paragraph: cell.paragraph,
            tableNode: table.tableNode,
            listNode: cell.tableCell.listNode,
          },
          () => state() === captured,
        );
        committed(await editor.dispatchCommand(core.DELETE_HWP5_TABLE_COMMAND, { selection }));
      } finally {
        surface.release();
      }
    },
  ];
  try {
    await load(input);
    await picture(4);
    const start = await save();
    for (const action of actions) {
      await load(start);
      // The second cell starts empty, so typing moves every later record.
      for (const [paragraph, text] of [
        [2, '새 글자'],
        [1, '앞 '],
      ])
        committed(
          await editor.dispatchCommand(core.SPLICE_TEXT_COMMAND, {
            ...(await select(paragraph)),
            text,
          }),
        );
      const typed = await save();
      await action();
      const edited = await save();
      await editor.undo();
      assert.deepEqual(await save(), typed);
      await editor.redo();
      assert.deepEqual(await save(), edited);
      await load(typed);
      await action();
      assert.deepEqual(await save(), edited);
    }
  } finally {
    await editor.dispose();
  }
});

test('public HWP5 keeps the first picture when adding a second to another cell', async () => {
  const input = await readFile(new URL('hwp5-table-merge.hwp', fixtures));
  const png = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const jpeg = new Uint8Array(await readFile(new URL('own-quadrants.jpg', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  const insert = async (paragraph, width = 1200) => {
    const startUnit = state().content.paragraphs[paragraph].text.length;
    await editor.setSelection(
      core.createParagraphSelection(state(), { section: 0, paragraph, startUnit }),
    );
    return editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
      target: state().selection,
      selectionVersion: state().stateVersion,
      options: { imageBytes: paragraph === 1 ? png : jpeg, width, height: 900 },
    });
  };
  const check = () => {
    const content = state().content;
    const { pictures, paragraphs } = content;
    assert.deepEqual(
      [...printHwp5PictureSources(content).values()].map((p) => [
        p.pictureNode,
        paragraphs[p.paragraph].tableCell.listNode,
      ]),
      [
        [16, 11],
        [23, 18],
      ],
    );
    assert.deepEqual(
      paragraphs.slice(1, 4).map((p) => p.text),
      ['첫 행\ufffc', '\ufffc', '보존 1'],
    );
    assert.deepEqual(
      pictures.map((p) => [p.paragraph, p.anchorUnit, p.state]),
      [
        [1, 3, 'located'],
        [2, 0, 'located'],
      ],
    );
  };
  try {
    for (const first of [1, 2]) {
      await load(input);
      assert.equal((await insert(first)).status, 'committed-with-snapshot');
      const one = await save();
      assert.equal((await insert(first, 10801)).status, 'rejected-unapplied');
      assert.deepEqual(await save(), one);
      assert.equal((await insert(3 - first)).status, 'committed-with-snapshot');
      check();
      await assert.rejects(editor.save(), /LayoutReflowRequired/);
      const two = await save();
      assert.equal((await insert(3)).status, 'committed-with-snapshot');
      assert.deepEqual(
        [...printHwp5PictureSources(state().content).values()].map((p) => p.paragraph),
        [1, 2, 3],
      );
      await editor.undo();
      assert.deepEqual(await save(), two);
      await editor.undo();
      assert.deepEqual(await save(), one);
      await editor.undo();
      assert.deepEqual(await save(), input);
      await editor.redo();
      await editor.redo();
      assert.deepEqual(await save(), two);
      await load(two);
      check();
      assert.deepEqual(await save(), two);
      await load(one);
      assert.equal((await insert(3 - first)).status, 'committed-with-snapshot');
      check();
    }
  } finally {
    await editor.dispose();
  }
});

for (const [format, file] of [
  ['hwp5', 'hwp5-table-merge.hwp'],
  ['hwpx', 'hwpx-table-merge.hwpx'],
]) {
  test(
    'public ' +
      format +
      ' preserves and rebinds inline pictures before and after a second cell insertion',
    async () => {
      const input = await readFile(new URL(file, fixtures));
      const png = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
      const jpg = new Uint8Array(await readFile(new URL('own-quadrants.jpg', images)));
      const editor = core.createEditor({
        runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
      });
      const load = (bytes) => editor.load(new Uint8Array(bytes), { format, editable: true });
      const state = () => editor.getEditorState();
      const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
      const insert = async (startUnit, imageBytes, width, height) => {
        await editor.setSelection(
          core.createParagraphSelection(state(), { section: 0, paragraph: 1, startUnit }),
        );
        return editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
          target:
            format === 'hwp5'
              ? state().selection
              : await editor.getInlineObjectInsertTarget({ section: 0, paragraph: 2 }, startUnit),
          selectionVersion: state().stateVersion,
          options: { imageBytes, width, height },
        });
      };
      try {
        await load(input);
        assert.equal((await insert(3, png, 1200, 900)).status, 'committed-with-snapshot');
        const one = await save();
        for (const at of [4, 3, 0]) {
          if (at !== 4) await load(one);
          assert.equal((await insert(at, jpg, 4800, 2400)).status, 'committed-with-snapshot');
          const check = () => {
            const content = state().content;
            const units = at === 0 ? [0, 4] : [3, 4];
            assert.equal(
              content.paragraphs[1].text,
              at === 0 ? '\ufffc첫 행\ufffc' : '첫 행\ufffc\ufffc',
            );
            const pictures =
              format === 'hwp5' ? [...printHwp5PictureSources(content).values()] : content.pictures;
            assert.deepEqual(
              pictures.map((p) => [p.anchorUnit, p.geometry.width]),
              [
                [units[0], at === 4 ? 1200 : 4800],
                [units[1], at === 4 ? 4800 : 1200],
              ],
            );
            if (format === 'hwpx') {
              assert.equal(new Set(pictures.map((p) => p.pictureNode)).size, 2);
              for (const picture of pictures) {
                assert.equal(picture.owner.anchorNode, picture.pictureNode);
                assert.equal(picture.owner.paragraph, 1);
                assert.equal(picture.owner.anchorUnit, picture.anchorUnit);
              }
              return;
            }
            assert.deepEqual(
              content.hwp5Drawings
                .filter((d) => d.hostParagraph === 1)
                .map((d) => d.anchor.source_unit),
              [units[0], 11],
            );
            for (const field of ['source_unit', 'current_unit']) {
              const drawings = content.hwp5Drawings.map((d) =>
                d.componentNode === 19 ? { ...d, anchor: { ...d.anchor, [field]: 4 } } : d,
              );
              assert.throws(
                () => printHwp5PictureSources({ ...content, hwp5Drawings: drawings }),
                /PrintObjectCoverageUnverified/,
              );
            }
            const missing = {
              ...content,
              pictures: content.pictures.slice(0, 1),
              hwp5Pictures: content.hwp5Pictures.slice(0, 1),
            };
            assert.throws(() => printHwp5PictureSources(missing), /PrintObjectCoverageUnverified/);
          };
          check();
          const two = await save();
          await editor.undo();
          assert.deepEqual(await save(), one);
          await editor.redo();
          assert.deepEqual(await save(), two);
          await load(two);
          check();
          assert.deepEqual(await save(), two);
          if (format === 'hwp5') {
            const pictures = () => [...printHwp5PictureSources(state().content).values()];
            const initial = pictures();
            const read = () =>
              editor.getPictureCrop({ section: 0, pictureNode: pictures()[0].recordNode });
            const picked = await read();
            assert.equal(picked.state, 'available');
            const crop = { left: 37, top: 51, right: 2337, bottom: 2113 };
            const applied = await editor.dispatchCommand(core.SET_PICTURE_CROP_COMMAND, {
              target: picked.target,
              crop,
            });
            assert.equal(applied.status, 'committed-with-snapshot');
            const cut = await save();
            const checkCrop = () => {
              const [first, second] = pictures();
              assert.deepEqual(first.geometry, initial[0].geometry);
              assert.deepEqual(first.crop.clip, [37, 2337, 51, 2113]);
              assert.deepEqual(second.crop, initial[1].crop);
            };
            checkCrop();
            await editor.undo();
            assert.deepEqual(await save(), two);
            await editor.redo();
            assert.deepEqual(await save(), cut);
            await load(cut);
            checkCrop();
            const observed = await read();
            assert.deepEqual(observed.observation.crop, crop);
            await editor.releasePictureCrop(observed.target);
            assert.equal((await insert(4, png, 6000, 900)).status, 'committed-with-snapshot');
            assert.deepEqual(pictures()[0].crop.clip, [37, 2337, 51, 2113]);
            await load(two);
          }
          assert.equal((await insert(4, png, 6001, 900)).status, 'rejected-unapplied');
          assert.deepEqual(await save(), two);
          assert.equal((await insert(4, png, 6000, 900)).status, 'committed-with-snapshot');
          if (format === 'hwp5') assert.equal(printHwp5PictureSources(state().content).size, 3);
          else
            assert.deepEqual(
              state().content.pictures.map((p) => p.anchorUnit),
              [at === 0 ? 0 : 3, 4, 5],
            );
        }
      } finally {
        await editor.dispose();
      }
    },
  );
}

for (const [format, file] of [
  ['hwp5', 'hwp5-table-merge.hwp'],
  ['hwpx', 'hwpx-table-merge.hwpx'],
]) {
  test(
    'public ' + format + ' split and insert in either paragraph matches reopening before insertion',
    async () => checkSplitInsertion(format, file),
  );
  test(
    'public ' + format + ' split, type and insert uses the live text and preserves each undo step',
    async () => checkSplitInsertion(format, file, { typed: '한😀&' }),
  );
  test(
    'public ' + format + ' split and edit both paragraphs before inserting a picture',
    async () => checkSplitInsertion(format, file, { typed: '한😀&', peerText: '추가<&' }),
  );
  test(
    'public ' + format + ' repeated cell splits preserve empty paragraphs and cell order',
    async () =>
      checkSplitInsertion(format, file, {
        splits: [
          [
            [1, 1],
            [2, 1],
            [2, 0],
          ],
        ],
      }),
  );
  test(
    'public ' + format + ' split the first paragraph again and type in all three before insertion',
    async () =>
      checkSplitInsertion(format, file, {
        splits: [
          [
            [1, 2],
            [1, 1],
          ],
        ],
        typed: '한😀&',
        peerText: '추가<&',
      }),
  );
}

async function checkSplitInsertion(
  format,
  file,
  { typed = '', peerText = '', splits = [1, 0, 3].map((at) => [[1, at]]) } = {},
) {
  const input = await readFile(new URL(file, fixtures));
  const png = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format, editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  const insert = async (paragraph) => {
    const startUnit = state().content.paragraphs[paragraph].text.length;
    await editor.setSelection(
      core.createParagraphSelection(state(), { section: 0, paragraph, startUnit }),
    );
    const result = await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND, {
      target:
        format === 'hwp5'
          ? state().selection
          : await editor.getInlineObjectInsertTarget(
              { section: 0, paragraph: paragraph + 1 },
              startUnit,
            ),
      selectionVersion: state().stateVersion,
      options: { imageBytes: png, width: 1200, height: 900 },
    });
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    const content = state().content;
    if (format === 'hwp5') {
      assert.deepEqual(
        [...printHwp5PictureSources(content).values()].map((p) => p.paragraph),
        [paragraph],
      );
      await assert.rejects(editor.save(), /LayoutReflowRequired/);
    } else {
      assert.deepEqual(
        content.pictures.map((p) => [p.owner.paragraph, p.owner.anchorUnit]),
        [[paragraph, startUnit]],
      );
    }
    return save();
  };
  try {
    for (const plan of splits)
      for (let paragraph = 1; paragraph <= plan.length + 1; paragraph++) {
        await load(input);
        const states = [input];
        const textByRow = ['첫 행'];
        const cellText = () =>
          state()
            .content.paragraphs.slice(1, 1 + textByRow.length)
            .map((p) => p.text);
        for (const [row, atUnit] of plan) {
          const lease = editor.acquireInputSurface({
            commitComposition: () => 'unchanged',
            cancelComposition() {},
          });
          try {
            const result = await lease.request(
              { kind: 'split', section: 0, paragraph: row, atUnit, endUnit: atUnit },
              { coordinates: 'legacy-native', token: state().token },
            );
            assert.equal(result.status, 'committed-with-snapshot', result.error);
          } finally {
            lease.release();
          }
          const value = textByRow[row - 1];
          textByRow.splice(row - 1, 1, value.slice(0, atUnit), value.slice(atUnit));
          states.push(await save());
          assert.deepEqual(cellText(), textByRow);
          if (format === 'hwp5')
            for (const p of state().content.paragraphs.slice(2, 1 + textByRow.length))
              assert.equal(p.currentReference.kind, 'generated');
        }
        for (const index of [
          paragraph,
          ...textByRow.map((_, i) => i + 1).filter((i) => i !== paragraph),
        ]) {
          const text = index === paragraph ? typed : peerText;
          if (!text) continue;
          const startUnit = state().content.paragraphs[index].text.length;
          const result = await editor.dispatchCommand(core.SPLICE_TEXT_COMMAND, {
            target: core.createParagraphSelection(state(), {
              section: 0,
              paragraph: index,
              startUnit,
            }),
            text,
          });
          assert.equal(result.status, 'committed-with-snapshot', result.error);
          textByRow[index - 1] += text;
          assert.deepEqual(cellText(), textByRow);
          states.push(await save());
        }
        const before = states.at(-1);
        const saved = await insert(paragraph);
        const withPicture = textByRow.map((text, i) =>
          i + 1 === paragraph ? text + '\ufffc' : text,
        );
        assert.deepEqual(cellText(), withPicture);
        for (const prior of [...states].reverse()) {
          await editor.undo();
          assert.deepEqual(await save(), prior);
        }
        for (const next of [...states.slice(1), saved]) {
          await editor.redo();
          assert.deepEqual(await save(), next);
        }
        await load(before);
        assert.deepEqual(cellText(), textByRow);
        if (format === 'hwp5')
          for (const p of state().content.paragraphs.slice(2, 1 + textByRow.length))
            assert.equal(p.currentReference.kind, 'original');
        assert.deepEqual(await insert(paragraph), saved);
        await load(saved);
        assert.deepEqual(cellText(), withPicture);
        assert.deepEqual(await save(), saved);
      }
  } finally {
    await editor.dispose();
  }
}

for (const format of ['hwp5', 'hwpx'])
  for (const [extension, grid] of [['png'], ['jpg'], ['png', true], ['jpg', true]]) {
    test(
      'public SDK inserts ' +
        extension +
        ' in a pending ' +
        format +
        (grid ? ' table with default grid' : ' table') +
        ' without a save or reload',
      async () => {
        const editor = core.createEditor({
          runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
        });
        const state = () => editor.getEditorState();
        const save = async () =>
          Buffer.from(
            (await editor.save(format === 'hwp5' ? { allowStaleLayout: true } : {})).bytes,
          );
        const dispatch = async (cmd, args) => {
          const result = await editor.dispatchCommand(cmd, args);
          assert.equal(result.status, 'committed-with-snapshot', result.error);
        };
        try {
          await editor.createDocument({ format });
          assert.equal(state().content.createdCellImageInsertionAvailable, true);
          const { resources } = core.getTableInsertAvailability(state(), state().selection);
          await dispatch(core.INSERT_TABLE_COMMAND, {
            target: state().selection,
            options: {
              rows: 2,
              columns: 2,
              width: 20000,
              rowHeight: 5400,
              resources,
              ...(grid ? { defaultGrid: true } : {}),
            },
          });
          const [table] = state().content.createdTables;
          const cell = { identity: table.identity, row: 0, column: 1 };
          const text = '앞😀\n뒤';
          for (const column of [0, 1]) {
            const target = await editor.getCreatedCellTextTarget(
              { section: 0, ...cell, column },
              { startUnit: 0, endUnit: 0 },
            );
            await dispatch(core.SPLICE_TEXT_COMMAND, {
              target,
              text,
              selectionVersion: state().stateVersion,
            });
          }
          const unit = extension === 'png' ? 3 : 4;
          const initialTable = state().content.createdTables[0];
          const rev = state().nativeHistoryRevision;
          const imageBytes = new Uint8Array(
            await readFile(new URL('own-quadrants.' + extension, images)),
          );
          const target =
            format === 'hwp5'
              ? await editor.getCreatedCellTextTarget(
                  { section: 0, ...cell },
                  { startUnit: unit, endUnit: unit },
                )
              : await editor.getInlineObjectInsertTarget({ section: 0, created_cell: cell }, unit);
          if (format === 'hwpx') assert.equal(target.address.owner.kind, 'createdCell');
          else {
            const options = { imageBytes, width: 4800, height: 2400 };
            const noInsert = async (target) => {
              const version = state().stateVersion;
              const result = await editor
                .dispatchCommand(core.INSERT_IMAGE_COMMAND, {
                  target,
                  selectionVersion: version,
                  options,
                })
                .catch((error) => ({ status: 'rejected', error: error.message }));
              assert.match(
                String(result.error),
                /ForeignCreatedCellTextTarget|InlineObjectInsertionRequiresCaret/,
              );
              assert.equal(state().stateVersion, version);
              assert.equal(state().nativeHistoryRevision, rev);
            };
            await noInsert({ ...target });
            await noInsert(
              await editor.getCreatedCellTextTarget(
                { section: 0, ...cell },
                { startUnit: 0, endUnit: 1 },
              ),
            );
          }
          await dispatch(core.INSERT_IMAGE_COMMAND, {
            target,
            selectionVersion: state().stateVersion,
            options: { imageBytes, width: 4800, height: 2400 },
          });
          assert.equal(state().nativeHistoryRevision, rev + 1);
          const check = () => {
            const rows = state().content.paragraphs.filter((row) => row.tableCell);
            assert.deepEqual(
              rows.map((row) => row.text),
              [text, text.slice(0, unit) + '\ufffc' + text.slice(unit), '', ''],
            );
            const content = state().content;
            if (format === 'hwp5') {
              assert.deepEqual(
                content.tables[0].cells.map((c) => c.layoutSource.border_fill_id),
                Array(4).fill(grid ? 1 : 0),
              );
              assert.deepEqual(
                content.hwp5Drawings.map((d) => [d.hostParagraph, d.anchor.source_unit]),
                [[rows[1].paragraph, unit]],
              );
              assert.deepEqual(
                [...printHwp5PictureSources(content).values()].map((p) => [
                  p.anchorUnit,
                  p.geometry.width,
                ]),
                [[unit, 4800]],
              );
              return;
            }
            const pics = content.pictures;
            assert.equal(pics.length, 1);
            assert.equal(pics[0].paragraph, rows[1].paragraph);
            assert.equal(pics[0].anchorUnit, unit);
          };
          check();
          const saved = await save();
          await editor.undo();
          const restored = state().content.createdTables[0];
          const tableValues = (t) => ({
            ...t,
            cells: t.cells.map(({ currentReference: _currentReference, ...cell }) => cell),
          });
          assert.deepEqual(tableValues(restored), tableValues(initialTable));
          if (format === 'hwp5') {
            const fresh = await editor.getCreatedCellTextTarget(
              { section: 0, ...cell },
              { startUnit: unit, endUnit: unit },
            );
            assert.equal(fresh.text, text);
            assert.notEqual(fresh, target);
          }
          await editor.redo();
          check();
          assert.deepEqual(await save(), saved);
          await editor.load(new Uint8Array(saved), { format, editable: true });
          check();
          assert.deepEqual(await save(), saved);
        } finally {
          await editor.dispose();
        }
      },
    );
  }

test('public HWPX reserves both inline owners before inserting a picture between a chart and equation', async (t) => {
  const { hwpxCellPictureRun } = await import('../../js/picture-cell-members.mjs');
  const prev = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {
        save() {},
        restore() {},
        measureText: (text) => ({
          width: text.length * 7,
          actualBoundingBoxAscent: 8,
          actualBoundingBoxDescent: 2,
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: text.length * 7,
        }),
      };
    }
  };
  t.after(() => {
    if (prev === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = prev;
  });
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
  });
  t.after(() => editor.dispose());
  const state = () => editor.getEditorState();
  const load = (bytes) => editor.load(new Uint8Array(bytes), { format: 'hwpx', editable: true });
  const save = async () => Buffer.from((await editor.save()).bytes);
  const send = async (command, unit, options) => {
    const target = await editor.getInlineObjectInsertTarget({ section: 0, paragraph: 2 }, unit);
    assert.equal(target.address.owner.kind, 'sourceCell');
    return editor.dispatchCommand(command, {
      target,
      selectionVersion: state().stateVersion,
      options,
    });
  };
  const bytes = await readFile(new URL('hwpx-table-merge.hwpx', fixtures));
  await load(bytes);
  assert.equal(
    (
      await send(core.CREATE_CHART_COMMAND, 3, {
        width: 5100,
        height: 2400,
        categories: ['A', 'B'],
        series: [{ name: 'S', values: [10, -2] }],
      })
    ).status,
    'committed-with-snapshot',
  );
  assert.equal(
    (
      await send(core.INSERT_EQUATION_COMMAND, 4, {
        width: 3800,
        height: 2000,
        script: 'x over y',
        baseLine: 85,
        baseUnit: 1000,
        font: 'HYhwpEQ',
        version: 'Equation Version 60',
      })
    ).status,
    'committed-with-snapshot',
  );
  const before = await save();
  const measure = (content) => hwpxCellPictureRun(content, content.paragraphs[1]);
  assert.equal(measure(state().content)?.width, 8900);
  const imageBytes = new Uint8Array(await readFile(new URL('own-quadrants.png', images)));
  const picture = (width) => send(core.INSERT_IMAGE_COMMAND, 4, { width, height: 900, imageBytes });
  assert.equal((await picture(3101)).status, 'rejected-unapplied');
  assert.deepEqual(await save(), before);
  const added = await picture(3100);
  assert.equal(added.status, 'committed-with-snapshot', added.error);
  const after = await save();
  await editor.undo();
  assert.deepEqual(await save(), before);
  await editor.redo();
  assert.deepEqual(await save(), after);
  await load(after);
  const c = state().content;
  const run = measure(c);
  assert.equal(run?.width, 12000);
  assert.equal(run.units.size, 1);
  assert.equal(run.units.get(c.pictures[0]), 4);
  assert.equal(c.paragraphs[1].text, '첫 행\ufffc\ufffc\ufffc');
  assert.equal(c.chartTargets[0].anchorUnit, 3);
  assert.equal(c.paragraphs[1].equations[0].unit, 5);
  for (const change of [
    (v) => v.oles[0].chartWrapper++,
    (v) => v.oles[0].anchorUnit++,
    (v) => v.paragraphs[1].cellPrintEquations[0].listNode++,
    (v) => (v.paragraphs[1].equationPaint[0].sourceStyle.source_size.width = '0'),
    (v) => v.pictures[0].anchorUnit++,
    (v) => v.oles.push(v.oles[0]),
  ]) {
    const v = structuredClone({
      format: c.format,
      paragraphs: c.paragraphs,
      pictures: c.pictures,
      oles: c.oles,
      chartTargets: c.chartTargets,
      tables: c.tables,
    });
    change(v);
    assert.equal(measure(v), null);
  }
  assert.deepEqual(await save(), after);

  const deletePicture = async (expected) => {
    const captured = await editor.captureHwpxPictureDeletion(
      { kind: 'picture', section: 0, pictureNode: state().content.pictures[0].pictureNode },
      state().token,
      () => true,
    );
    const result = await editor.applyHwpxPictureDeletion(captured);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    assert.equal(editor.isHwpxPictureDeletionCurrent(captured), false);
    const verify = () => {
      const content = state().content;
      assert.equal(content.pictures?.length ?? 0, 0);
      assert.equal(content.paragraphs[1].text, '첫 행￼￼');
      assert.equal(content.chartTargets.length, 1);
      assert.equal(content.chartTargets[0].anchorUnit, 3);
      assert.equal(content.paragraphs[1].equations.length, 1);
      assert.equal(content.paragraphs[1].equations[0].unit, 4);
    };
    verify();
    const removed = await save();
    await editor.undo();
    assert.deepEqual(await save(), expected);
    await editor.redo();
    assert.deepEqual(await save(), removed);
    verify();
    await load(removed);
    assert.deepEqual(await save(), removed);
    verify();
  };
  await t.test('delete just the inserted picture and rebind the chart and equation', () =>
    deletePicture(after),
  );

  await t.test('crop the middle picture and delete it before or after reopening', async () => {
    await load(after);
    const selected = await editor.getPictureCrop({
      section: 0,
      pictureNode: state().content.pictures[0].pictureNode,
    });
    assert.equal(selected.state, 'available');
    const result = await editor.dispatchCommand(core.SET_PICTURE_CROP_COMMAND, {
      target: selected.target,
      crop: { left: 37, top: 51, right: 2337, bottom: 2113 },
    });
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    const cropped = await save();
    assert.notDeepEqual(cropped, after);
    for (const reopen of [false, true]) {
      if (reopen) await load(cropped);
      const content = state().content;
      assert.deepEqual(content.pictures[0].crop.clip, [37, 2337, 51, 2113]);
      assert.equal(measure(content)?.width, 12000);
      await deletePicture(cropped);
    }
  });
});
