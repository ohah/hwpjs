import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { layoutContent } from '../../web/preview/layout.mjs';
import { measureBlockTableHost } from '../../web/preview/block-table-host-flow.mjs';
import { pageAreaPlace } from '../../web/preview/new-drawing-placement.mjs';
import { workerCanvasHarness } from './worker-harness.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';

const fixture = (name) =>
  readFileSync(
    new URL(`../../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url),
  );

test('a new header leaves footnotes and endnotes on their page', async (t) => {
  const h = await workerCanvasHarness(t, { paintFrames: true });
  assert.equal(
    (await h.send({ kind: 'load', format: 'hwpx', bytes: fixture('footnote-endnote.hwpx') })).error,
    undefined,
  );
  const show = (content) => {
    h.renderer.show(content);
    h.paint();
    return h.renderer.layout();
  };
  const { content, error } = await h.send({ kind: 'enable' });
  assert.equal(error, undefined);
  assert.equal(content.controlInsertionAvailable, true);
  const before = show(content);
  const place = pageAreaPlace(content, before, null, 0, 'header');
  assert.equal(place.shown, null);
  const { paragraph, unit } = place.anchor;
  const owned = await h.send({
    kind: 'inline-object-owner',
    selector: { section: 0, paragraph: paragraph + 1 },
  });
  assert.equal(owned.error, undefined);
  const { schemaVersion: _, ...address } = owned.inlineObjectOwner;
  const inserted = await h.send({
    kind: 'insert-control',
    request: { target: { ...address, unit }, kind: 'header', area: place.area },
  });
  assert.equal(inserted.error, undefined);
  assert.deepEqual(inserted.controlCaret, { section: 0, paragraph: 1 });

  const after = show(inserted.content);
  assert.equal(after.state, 'paginated');
  assert.equal(after.pages.length, before.pages.length);
  const header = after.rows.find((row) => row.pageArea === 'header');
  assert.equal(header.paragraph, 1);
  assert(header.y < after.pages[0].page.y);
  const places = (layout) =>
    layout.rows
      .filter((row) => row.kind === 'text' && !row.pageArea)
      .map((row) => [row.text, row.y]);
  assert.deepEqual(places(after), places(before));
  assert.deepEqual(pageAreaPlace(inserted.content, after, null, 0, 'header').shown, {
    section: 0,
    paragraph: 1,
    pages: 'both',
  });
});

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const size = { width: 9000, height: 5000 };
const sizes = { textbox: size, rectangle: size, ellipse: size, line: { ...size, height: 0 } };

// Every kind goes into the first body paragraph, before the table or the text there.
const insertAll = {
  async hwpx(bytes, boxes) {
    const editor = await createHwpxEditor(wasm);
    editor.open(bytes);
    editor.enableHistoryDefault();
    for (const [kind, box] of boxes) {
      const { owner, expected_text } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
      const target = { section: 0, paragraph: 1, owner, unit: 0, expected_text };
      assert.equal(editor.insertControl({ target, kind, box }).application, 'applied', kind);
    }
    return editor.save();
  },
  async hwp5(bytes, boxes) {
    const editor = await createExperimentalHwp5Editor(wasm, bytes);
    editor.enableHistoryDefault();
    for (const [kind, box] of boxes) {
      const [reference] = editor.currentReferences(0, { count: 1 }).references;
      const inserted = editor.insertControl({ reference, start: 16, kind, box });
      assert.equal(inserted.application, 'applied', kind);
    }
    const saved = editor.save({ allowStaleLayout: true });
    return saved.bytes ?? saved;
  },
};

for (const [format, extension] of [
  ['hwpx', 'hwpx'],
  ['hwp5', 'hwp'],
])
  for (const name of ['table', 'charshape', 'footnote-endnote'])
    test(`new shapes keep the pages of ${name}.${extension} and are all drawn`, async (t) => {
      const h = await workerCanvasHarness(t, { paintFrames: true });
      const show = async (bytes) => {
        const loaded = await h.send({ kind: 'load', format, bytes });
        assert.equal(loaded.error, undefined);
        const { content = loaded.content } = await h.send({ kind: 'enable' });
        h.renderer.show(content);
        h.paint();
        return { content, layout: h.renderer.layout() };
      };
      const bytes = fixture(`${name}.${extension}`);
      const { layout: before } = await show(bytes);
      const boxes = (place) =>
        Object.entries(sizes).map(([kind, box]) => [kind, { ...box, ...place(kind) }]);
      const drawn = ({ layout }) => {
        assert.equal(layout.state, 'paginated');
        assert.equal(layout.undrawnObjectCount, 0);
        assert.equal(layout.objectCoverage, undefined);
        for (const coverage of ['lineCoverage', 'rectangleCoverage', 'drawingOutlineCoverage'])
          assert.deepEqual(layout[coverage].unavailable, [], coverage);
        assert.equal(layout.lineCoverage.placed, 1);
        assert.equal(layout.placedEllipses.length, 1);
      };

      const floating = await show(
        await insertAll[format](
          bytes,
          boxes(() => ({ x: 20000, y: 30000 })),
        ),
      );
      drawn(floating);
      assert.equal(floating.layout.pages.length, before.pages.length);
      // The new text box has an empty paragraph of its own.
      const lines = ({ rows }) =>
        rows
          .filter(({ kind, height, drawingNode }) => kind === 'text' && height && !drawingNode)
          .map((row) => [row.text.replaceAll('\ufffc', ''), row.y]);
      assert.deepEqual(lines(floating.layout), lines(before));

      // Shapes treated as characters stand side by side, and the line grows with them.
      const inline = await show(
        await insertAll[format](
          bytes,
          boxes(() => ({ inLine: true })),
        ),
      );
      drawn(inline);
      const row = inline.layout.rows.find((item) => item.text?.includes('\ufffc'));
      assert(row.height > 60);
    });

test('a new document of either format is an upright A4 sheet', async (t) => {
  const h = await workerCanvasHarness(t, { paintFrames: true });
  for (const format of ['hwpx', 'hwp5']) {
    const bytes = await createNewDocumentBytes(wasm, format);
    const { content, error } = await h.send({ kind: 'load', format, bytes });
    assert.equal(error, undefined);
    h.renderer.show(content);
    h.paint();
    const [{ paper }] = h.renderer.layout().pages;
    assert.deepEqual([Math.round(paper.width), Math.round(paper.height)], [794, 1123], format);
  }
});

test('the mark of a floating drawing opens no line of its own', () => {
  const width = (text, _paragraph, unit) => (unit === 0 ? 0 : 10);
  const paragraph = { section: 0, paragraph: 0, text: '\ufffcabcd', editable: true };
  const content = { paragraphs: [paragraph], limited: false };
  // The first letter is wider than the line, yet stays beside the mark.
  const rows = layoutContent(content, 5, width, 100, { documentBody: true }).rows;
  assert.deepEqual(
    rows.filter((row) => row.kind === 'text').map((row) => row.text),
    ['\ufffca', 'b', 'c', 'd'],
  );

  const host = { section: 0, paragraph: 0, text: '\ufffc\ufffc뒤 글', editable: true };
  const anchor = (node, anchorUnit) => ({ section: 0, paragraph: 0, node, anchorUnit });
  const flow = measureBlockTableHost(
    host,
    [{ table: { section: 0, hostParagraph: 0, tableNode: 7, anchorUnit: 1 }, tableIndex: 0 }],
    500,
    width,
    100,
    { overlays: [anchor(5, 0)] },
  );
  assert.equal(flow.state, 'measured');
  const [mark, table, text] = flow.sequence;
  assert.deepEqual([mark.text, mark.height, mark.selectable], ['\ufffc', 0, false]);
  assert.equal(table.tableIndex, 0);
  assert.equal(text.text, '뒤 글');
  assert(text.height > 0);
});

test('page hiding ahead of a block table keeps the editable units without an extra line', () => {
  const anchor = { kind: 'section', paragraph: 0, unit: 0, control_node: 1 };
  const hide = (unit) => ({
    section: 0,
    paragraph: 0,
    unit,
    kind: 'hide',
    control_node: unit + 1,
    source_unit: unit * 8,
    current_unit: unit * 8,
    attributes: 1,
    extra_bytes: 0,
    extra_nonzero: false,
    number: null,
    symbol: null,
    prefix: null,
    suffix: null,
    dash: null,
  });
  const marks = [hide(1), hide(2)];
  const layout = (s, pageControls = marks) =>
    measureBlockTableHost(
      {
        section: 0,
        paragraph: 0,
        text: '\ufffc\ufffc\ufffc' + s + '\ufffc',
        editable: true,
        structuralAnchors: [anchor],
        pageControls,
      },
      [
        {
          table: { section: 0, hostParagraph: 0, tableNode: 7, anchorUnit: 3 + s.length },
          tableIndex: 0,
        },
      ],
      500,
      () => ({ width: 10, height: 16 }),
      100,
    );
  const result = layout('');
  assert.equal(result.state, 'measured');
  const [row, table] = result.sequence;
  assert.deepEqual(
    [row.height, row.startUnit, row.endUnit, row.editable, table.tableIndex],
    [0, 0, 3, true, 0],
  );
  assert.notEqual(row.selectable, false);
  assert.deepEqual(
    row.boundaries.map((p) => p.x),
    [0, 0, 0, 0],
  );
  assert.ok(layout('글').sequence[0].height > 0);
  assert.equal(layout('', [hide(1), hide(1)]).state, 'unavailable');
});

test('블록 표 앞의 쪽 번호 위치와 새 번호는 편집 경계만 남긴다', () => {
  const controls = ['position', 'restart'].map((kind, i) => ({
    section: 0,
    paragraph: 0,
    kind,
    unit: i + 2,
    control_node: i + 3,
    source_unit: (i + 2) * 8,
    current_unit: (i + 2) * 8,
    attributes: i ? 0 : 1280,
    extra_bytes: 0,
    extra_nonzero: false,
    number: i ? 1 : null,
    symbol: i ? null : 0,
    prefix: i ? null : 0,
    suffix: i ? null : 0,
    dash: i ? null : 45,
  }));
  const place = (s = '', pageControls = controls, suffix = '') => {
    const paragraph = {
      section: 0,
      paragraph: 0,
      text: '\ufffc'.repeat(2 + pageControls.length) + s + '\ufffc' + suffix,
      editable: true,
      pageControls,
      structuralAnchors: ['section', 'column'].map((kind, unit) => ({
        kind,
        paragraph: 0,
        unit,
        control_node: unit + 1,
      })),
    };
    const table = {
      section: 0,
      hostParagraph: 0,
      tableNode: 7,
      anchorUnit: paragraph.text.length - 1 - suffix.length,
      sourceGeometry: { geometry: { treat_as_character: false } },
    };
    return measureBlockTableHost(
      paragraph,
      [{ table, tableIndex: 0 }],
      500,
      () => ({ width: 10, height: 16 }),
      100,
    );
  };
  const [row, table] = place().sequence;
  assert.deepEqual(
    [row.height, row.startUnit, row.endUnit, row.editable, table.tableIndex],
    [0, 0, 4, true, 0],
  );
  assert.notEqual(row.selectable, false);
  assert.deepEqual(
    row.boundaries.map(({ unit, x }) => [unit, x]),
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
    ],
  );
  assert.ok(place('글').sequence[0].height > 0);
  const [position, first, after] = place('', [controls[0]], '글').sequence;
  assert.deepEqual(
    [position.startUnit, position.endUnit, position.height, position.editable],
    [0, 3, 0, true],
  );
  assert.equal(first.tableIndex, 0);
  assert.equal(after.text, '글');
  assert.ok(after.height > 0);
  assert.ok(place('글', [controls[0]]).sequence[0].height > 0);
  assert.ok(place('', [{ ...controls[1], unit: 2 }]).sequence[0].height > 0);
  assert.ok(
    place('', [controls[0], { ...controls[1], kind: 'parity', number: null }]).sequence[0].height >
      0,
  );
  assert.equal(place('', [controls[0], { ...controls[1], unit: 2 }]).state, 'unavailable');
});

test('여러 블록 표 뒤의 한 줄과 문항 번호가 있는 본문을 표 앞 제어와 분리한다', () => {
  const place = (kind, count, suffix, numbered = false, limit = 10) => {
    const restart = kind === 'restart';
    const p = {
      section: 0,
      paragraph: 0,
      text: '\ufffc'.repeat(2 + count) + suffix,
      editable: true,
      paragraphShape: { spacingFormat: 'hwp5' },
      structuralAnchors: [{ kind: 'footer', paragraph: 0, control_node: 2, unit: 1 }],
      pageControls: [
        {
          kind,
          section: 0,
          paragraph: 0,
          unit: 0,
          control_node: 1,
          source_unit: 0,
          current_unit: 0,
          attributes: restart ? 0 : 1280,
          extra_bytes: 0,
          extra_nonzero: false,
          number: restart ? 1 : null,
          symbol: restart ? null : 0,
          prefix: restart ? null : 0,
          suffix: restart ? null : 0,
          dash: restart ? null : 45,
        },
      ],
      ...(numbered && {
        numberingLabel: {
          kind: 'number',
          text: '1.',
          widthText: '1.',
          markerPlacement: {
            alignment: 'LEFT',
            useInstanceWidth: true,
            autoIndent: false,
            widthAdjust: 10,
            offsetType: 'PERCENT',
            textOffset: 0,
            charShapeId: 25,
          },
        },
      }),
    };
    const entries = Array.from({ length: count }, (_, i) => ({
      tableIndex: i,
      table: {
        section: 0,
        hostParagraph: 0,
        tableNode: i + 3,
        anchorUnit: i + 2,
        sourceGeometry: {
          geometry: { treat_as_character: false },
          text_wrap: 1,
          vertical_relative: 2,
        },
      },
    }));
    if (!restart) {
      p.structuralAnchors[0].unit = 0;
      Object.assign(p.pageControls[0], { unit: 1, source_unit: 8, current_unit: 8 });
    }
    return measureBlockTableHost(
      p,
      entries,
      300,
      (s) => ({ height: 16, em: 16, width: 8 * s.length }),
      limit,
    );
  };
  const stack = place('position', 3, '');
  assert.equal(stack.rowCount, 2);
  assert.equal(stack.sequence[0].height, 0);
  assert.deepEqual(
    stack.sequence.slice(1, 4).map((v) => v.tableIndex),
    [0, 1, 2],
  );
  assert.equal(stack.sequence[4].ownLine, true);
  assert.ok(stack.sequence[4].height >= 16);
  assert.equal(place('position', 3, '', false, 1).error, 'TablePagePlanLimit');
  const written = place('position', 3, '줄');
  assert.equal(written.sequence.length, 5);
  assert.equal(written.sequence.at(-1).text, '줄');
  const [anchor, table, line] = place('restart', 1, '문항', true).sequence;
  assert.equal(anchor.height, 0);
  assert.equal(anchor.numberPrefix, undefined);
  assert.equal(table.tableIndex, 0);
  assert.equal(line.text, '문항');
  assert.equal(line.numberPrefix.text, '1.');
  assert.ok(place('restart', 1, '문항').sequence[0].height > 0);
});
