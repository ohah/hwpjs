import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkedControlCaret, checkedControlInsertOptions } from '../js/control-insert.mjs';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxReader } from '../js/hwpx.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { inlineTextlessShapes } from '../web/preview/textless-shape-anchors.mjs';
import { cornerRatio } from '../web/preview/rounded-rectangle.mjs';
import { drawingFillPlan } from '../web/preview/drawing-fill-plan.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const floating = { width: 11864, height: 8214, x: 11054, y: -5 };
const area = { width: 42520, height: 4252 };
const drawn = [
  [0, 5000],
  [3000, 0],
  [11864, 8214],
  [9000, 8000],
];
const shapes = [
  { kind: 'rectangle', box: floating },
  { kind: 'ellipse', box: floating },
  { kind: 'line', box: { ...floating, rising: true } },
  { kind: 'line', box: { ...floating, height: 0 } },
  { kind: 'line', box: { ...floating, arrow: 'end' } },
  { kind: 'rectangle', box: { ...floating, corner: 20 } },
  { kind: 'triangle', box: floating },
  { kind: 'diamond', box: floating },
  { kind: 'arc', box: { ...floating, quadrant: 'top-left' } },
  { kind: 'polygon', box: { ...floating, points: drawn } },
];
const texts = [
  { kind: 'textbox', box: floating },
  { kind: 'header', area },
  { kind: 'footer', area: { ...area, pages: 'odd' } },
];

// The two formats differ only in how a place is named and how text is read.
const formats = {
  async hwpx(bytes) {
    const editor = await createHwpxEditor(wasm);
    editor.open(bytes ?? fixture('headerfooter.hwpx'));
    editor.enableHistoryDefault();
    const reader = await createHwpxReader(wasm);
    return {
      editor,
      rows() {
        const { paragraphCount, events } = reader.readTextEvents(editor.save());
        const rows = Array.from({ length: paragraphCount }, () => '');
        for (const { kind, paragraph, value } of events)
          if (kind === 'content') rows[paragraph - 1] += value;
        return rows;
      },
      save: () => editor.save(),
      insert(options, unit = 0) {
        const { owner, ...place } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
        const text = place.expected_text ?? place.text;
        return editor.insertControl({
          target: { section: 0, paragraph: 1, owner, unit, expected_text: text },
          ...options,
        });
      },
      type(paragraph, text, unit = 0) {
        // Text inside a field is the label of that field.
        const field = editor.fieldRangeTarget(0, paragraph + 1, unit, unit);
        if (field) editor.spliceFieldLabel(0, paragraph + 1, field.beginElement, unit, 0, text);
        else editor.splice(0, paragraph + 1, unit, 0, text);
      },
    };
  },
  async hwp5(bytes) {
    const editor = await createExperimentalHwp5Editor(wasm, bytes ?? fixture('headerfooter.hwp'));
    editor.enableHistoryDefault();
    const references = () => editor.currentReferences(0, { count: 1024 }).references;
    return {
      editor,
      rows: () => references().map((reference) => editor.currentText(reference)),
      save: () => {
        const saved = editor.save({ allowStaleLayout: true });
        return saved.bytes ?? saved;
      },
      // The section and column definitions come before the first paragraph's text.
      insert: (options, unit = 16) =>
        editor.insertControl({ reference: references()[0], start: unit, ...options }),
      type: (paragraph, text, unit = 0) =>
        editor.spliceCurrent({
          reference: references()[paragraph],
          startUnit: unit,
          endUnit: unit,
          text,
        }),
    };
  },
};

function drawing(editor) {
  for (let node = 0; node < 400; node++) {
    try {
      return editor.objectGeometry({ kind: 'drawing', section: 0, node });
    } catch {
      /* Not a drawing. */
    }
  }
  return null;
}

for (const [format, open] of Object.entries(formats)) {
  test(`${format}: a new drawing can be moved, resized, saved and undone`, async () => {
    for (const options of shapes) {
      const document = await open();
      const before = document.save(),
        rows = document.rows();
      const result = document.insert(options);
      assert.equal(result.application, 'applied', result.error);
      assert.equal(result.controlCaret, null);
      assert.equal(document.rows().length, rows.length);

      const reopened = await open(document.save());
      const geometry = drawing(reopened.editor);
      const { box } = options;
      assert.deepEqual(geometry.frame, {
        width: box.width,
        height: box.height,
        horizontalOffset: box.x,
        verticalOffset: box.y,
        treatAsCharacter: false,
      });
      const { selector, owner, historyRevision, binding } = geometry;
      const moved = reopened.editor.setObjectGeometry({
        selector,
        owner,
        expected: geometry.frame,
        historyRevision,
        binding,
        patch: { width: 7000, horizontalOffset: 100 },
      });
      assert.equal(moved.application, 'applied', moved.error);
      const { frame } = drawing((await open(reopened.save())).editor);
      assert.deepEqual([frame.width, frame.height], [7000, box.height]);
      assert.deepEqual([frame.horizontalOffset, frame.verticalOffset], [100, box.y]);

      document.editor.undo();
      assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
    }
  });

  test(`${format}: arrow heads, round corners and polygons are read back and shown`, async () => {
    const wasmModule = await WebAssembly.compile(wasm);
    const show = async (kind, more) => {
      const document = await open();
      const result = document.insert({ kind, box: { ...floating, ...more } });
      assert.equal(result.application, 'applied', result.error);
      const bytes = new Uint8Array(document.save());
      return (await createReaderRuntime({ wasmModule }).request({ kind: 'load', format, bytes }))
        .content;
    };
    const { width, height } = floating;
    const start = [0, 0];
    const end = [width, height];
    const units = (points) => points.map((point) => point.map((value) => Math.round(value * 75)));
    for (const [arrow, tips] of [
      ['end', [end]],
      ['start', [start]],
      ['both', [start, end]],
    ]) {
      const { lines, lineErrors } = await show('line', { arrow });
      assert.deepEqual(lineErrors, []);
      const { arrows } = lines[0].referencePlan;
      assert.deepEqual(units(arrows.map((head) => head.tip)), tips);
      assert.ok(arrows.every((head) => head.style === 'ARROW' && head.fill));
    }
    const { drawings, rectangles } = await show('rectangle', { corner: 20 });
    assert.equal(cornerRatio((format === 'hwp5' ? drawings : rectangles).at(-1).source), 20);
    const middle = [width / 2, height / 2];
    for (const [kind, corners] of [
      ['triangle', [[middle[0], 0], end, [0, height]]],
      [
        'diamond',
        [
          [middle[0], 0],
          [width, middle[1]],
          [middle[0], height],
          [0, middle[1]],
        ],
      ],
    ]) {
      const { source } = (await show(kind)).polygons[0];
      assert.equal(source.polygon_closed, true);
      assert.deepEqual(source.rendering_polygon.slice(0, corners.length), corners);
      // In a line of the text it takes the room of its box, like a rectangle.
      const inLine = await show(kind, { x: 0, y: 0, inLine: true });
      const [placed] = inlineTextlessShapes(inLine).values();
      assert.equal(Math.round(placed.width * 75), width);
    }
    // An arc is the line of a quarter ellipse, so only its two ends touch the corners of the box.
    for (const [quadrant, first, last] of [
      ['bottom-right', [0, height], [width, 0]],
      ['bottom-left', [width, height], [0, 0]],
      ['top-right', [0, 0], [width, height]],
      ['top-left', [width, 0], [0, height]],
    ]) {
      const content = await show('arc', { quadrant });
      const { source } = content.polygons[0];
      assert.equal(source.polygon_closed, false);
      const line = source.rendering_polygon;
      assert.deepEqual([line[0], line.at(-1)], [first, last]);
      assert.ok(line.length > 20);
      assert.equal(drawingFillPlan(content, content.polygons[0]).state, 'none');
    }
    for (const points of [drawn, [...drawn, drawn[0]]]) {
      const content = await show('polygon', { points });
      const [polygon] = content.polygons;
      assert.deepEqual(polygon.source.rendering_polygon, points);
      const closed = points.length > drawn.length;
      assert.equal(polygon.source.polygon_closed, closed);
      assert.equal(drawingFillPlan(content, polygon).state, closed ? 'solid' : 'none');
    }
    const document = await open();
    for (const [kind, more] of [
      ['ellipse', { corner: 20 }],
      ['rectangle', { corner: 51 }],
      ['rectangle', { arrow: 'end' }],
      ['line', { arrow: 'left' }],
      ['ellipse', { quadrant: 'top-left' }],
      ['arc', { quadrant: 'top' }],
      ['polygon', {}],
      ['polygon', { points: drawn.slice(0, 2) }],
      ['polygon', { points: [...drawn, [width + 1, 0]] }],
      ['polygon', { points: drawn.map(([x]) => [x, 0]) }],
    ])
      assert.throws(
        () => document.insert({ kind, box: { ...floating, ...more } }),
        /InvalidControlInsert/,
      );
  });

  test(`${format}: new text boxes, headers and footers hold one empty paragraph`, async () => {
    for (const options of texts) {
      const document = await open();
      const rows = document.rows();
      const result = document.insert(options);
      assert.equal(result.application, 'applied', result.error);
      const { section, paragraph } = result.controlCaret;
      assert.equal(section, 0);
      assert.equal(document.rows().length, rows.length + 1);
      document.type(paragraph, '새 글😀');
      const saved = (await open(document.save())).rows();
      assert.match(saved[paragraph], /^새 글😀\r?$/);
      assert.equal(saved.length, rows.length + 1);
    }
  });

  test(`${format}: a refused request leaves the document as it was`, async () => {
    const document = await open();
    const before = document.save();
    for (const [options, unit] of [
      [{ kind: 'header', area, resources: { paragraph: 9999, character: 0, style: 0 } }],
      [{ kind: 'rectangle', box: floating }, 9999],
    ]) {
      const result = document.insert(options, unit);
      assert.equal(result.application, 'unapplied');
      assert.ok(result.error);
    }
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });
}

for (const [format, open] of Object.entries(formats))
  test(`${format}: a page number is saved with its place and its look`, async () => {
    const document = await open();
    const before = document.save();
    const wasmModule = await WebAssembly.compile(wasm);
    // The document already has numbers of its own, so the new ones are the last.
    const numbers = async () => {
      const reader = createReaderRuntime({ wasmModule });
      const bytes = new Uint8Array(document.save());
      const reply = await reader.request({ kind: 'load', format, bytes });
      const { hwpxPageNumberSource, pageControlSources } = reply.content;
      if (format === 'hwp5')
        return pageControlSources
          .filter((control) => control.kind === 'position')
          .map(({ attributes, dash }) => [attributes, dash]);
      const [section] = hwpxPageNumberSource.sections;
      return [section.position, ...section.laterPositions]
        .filter(Boolean)
        .map((number) => [number.position, number.format, number.sideChar]);
    };
    const old = await numbers();
    const add = (pageNumber) => document.insert({ kind: 'page-number', pageNumber });
    assert.equal(add({ position: 'bottom-center' }).application, 'applied');
    const plain = add({ position: 'top-right', format: 'roman-small', dashes: false });
    assert.deepEqual([plain.application, plain.controlCaret], ['applied', null]);
    const [first, second] = {
      hwp5: [
        [5 << 8, 45],
        [(3 << 8) | 3, 0],
      ],
      hwpx: [
        ['BOTTOM_CENTER', 'DIGIT', '-'],
        ['TOP_RIGHT', 'ROMAN_SMALL', ''],
      ],
    }[format];
    const now = await numbers();
    assert.equal(now.length, old.length + 2);
    for (const number of [first, second])
      assert.ok(now.some((value) => JSON.stringify(value) === JSON.stringify(number)));
    for (const pageNumber of [{ position: 'middle' }, { position: 'none', format: 'words' }])
      assert.throws(() => add(pageNumber), /InvalidControlInsertRequest/);
    document.editor.undo();
    document.editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });

for (const [format, open] of Object.entries(formats))
  test(`${format}: a new number and hidden parts are read back from the saved file`, async () => {
    const document = await open();
    const before = document.save();
    const wasmModule = await WebAssembly.compile(wasm);
    const controls = async () => {
      const bytes = new Uint8Array(document.save());
      const { content } = await createReaderRuntime({ wasmModule }).request({
        kind: 'load',
        format,
        bytes,
      });
      return format === 'hwp5'
        ? content.pageControlSources
            .filter((control) => ['restart', 'hide'].includes(control.kind))
            .map((control) =>
              control.kind === 'hide' ? ['hide', control.attributes] : ['restart', control.number],
            )
        : content.hwpxPageNumberSource.sections
            .flatMap((section) => section.controls)
            .map((control) =>
              control.kind === 'hide'
                ? ['hide', control.hideHeader, control.hideFooter, control.value]
                : ['restart', control.value],
            );
    };
    const old = await controls();
    const pageHiding = { header: true, pageNumber: true };
    for (const options of [
      { kind: 'new-number', newNumber: { number: 12 } },
      { kind: 'page-hiding', pageHiding },
    ]) {
      const result = document.insert(options);
      assert.deepEqual([result.application, result.controlCaret], ['applied', null]);
    }
    const added = (await controls()).filter(
      (control) => !old.some((value) => JSON.stringify(value) === JSON.stringify(control)),
    );
    assert.deepEqual(
      added.toSorted((a, b) => a[0].localeCompare(b[0])),
      [format === 'hwp5' ? ['hide', 33] : ['hide', true, false, true], ['restart', 12]],
    );
    for (const options of [
      { kind: 'new-number', newNumber: { number: 0 } },
      { kind: 'page-hiding', pageHiding: { header: false } },
    ])
      assert.throws(() => document.insert(options), /InvalidControlInsert/);
    document.editor.undo();
    document.editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });

for (const [format, open] of Object.entries(formats))
  test(`${format}: columns replace the definition around the place`, async () => {
    const document = await open();
    const before = document.save();
    const wasmModule = await WebAssembly.compile(wasm);
    const definitions = async () => {
      const reader = createReaderRuntime({ wasmModule });
      const bytes = new Uint8Array(document.save());
      const { content } = await reader.request({ kind: 'load', format, bytes });
      return format === 'hwp5'
        ? content.columnDisplaySources.map((row) => [row.count, row.spacing, row.line_type])
        : content.paragraphFlows
            .filter((flow) => flow.top_level)
            .flatMap((flow) => flow.column_changes ?? [])
            .map(({ declaration: { count, gap, line } }) => [count, gap, line ? 1 : 0]);
    };
    const old = await definitions();
    const result = document.insert({ kind: 'columns', columns: { count: 3, line: 'solid' } });
    assert.deepEqual([result.application, result.controlCaret], ['applied', null]);
    const now = await definitions();
    assert.equal(now.length, old.length);
    assert.deepEqual(now[0], [3, 2268, 1]);
    for (const columns of [{ count: 0 }, { count: 2, gap: 40000 }])
      assert.throws(() => document.insert({ kind: 'columns', columns }), /InvalidControlInsert/);
    document.editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });

// The section and column definitions come before the text of an HWP5 paragraph,
// and each mark of a field takes eight units there.
const memoPlaces = { hwpx: { start: 0, inside: 1 }, hwp5: { start: 16, inside: 25 } };

for (const [format, open] of Object.entries(formats)) {
  test(`${format}: a memo stays with its text through new lines, saving and undo`, async () => {
    const { start, inside } = memoPlaces[format];
    const memo = { length: 2, author: '검토자', created: 1776170204841, offsetMinutes: 540 };
    const letters = (text) => text.replace(/[^가-힣]/g, '');
    const document = await open();
    document.type(0, '가나다라', start);
    const before = document.save(),
      rows = document.rows();
    const result = document.insert({ kind: 'memo', memo }, start);
    assert.equal(result.application, 'applied', result.error);
    const { section, paragraph } = result.controlCaret;
    assert.equal(section, 0);
    document.type(paragraph, '메모 글');
    document.type(0, '안', inside);

    const saved = await open(document.save());
    assert.equal(saved.rows().length, rows.length + 1);
    assert.equal(letters(saved.rows()[paragraph]), '메모글');
    assert.match(letters(saved.rows()[0]), /^가안나다라/);
    const second = saved.insert({ kind: 'memo', memo: { length: 1 } }, inside);
    assert.equal(second.application, 'unapplied', 'a memo inside a memo');

    // A new line at the end of the text leaves the memo where it is.
    const end = inside + 4 + (format === 'hwp5' ? 8 : 0);
    document.editor.splitParagraph({
      section: 0,
      paragraph: format === 'hwpx' ? 1 : 0,
      atUnit: end,
    });
    const split = (await open(document.save())).rows();
    assert.equal(split.length, rows.length + 2);
    assert.equal(letters(split[0]), '가안나다라');
    assert.ok(split.some((text) => letters(text) === '메모글'));

    // The end of the memo's own text is the same place as the outside of it.
    document.editor.undo();
    document.editor.splitParagraph({
      section: 0,
      paragraph: format === 'hwpx' ? 1 : 0,
      atUnit: inside + 2,
    });
    const between = (await open(document.save())).rows().map(letters);
    assert.equal(between[0], '가안나');
    assert.ok(between.some((text) => text.startsWith('다라')));

    for (let step = 0; step < 4; step++) document.editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });
}

test('options keep each kind to its own fields', () => {
  const checked = checkedControlInsertOptions({
    kind: 'textbox',
    box: { width: 1, height: 2, inLine: true },
  });
  assert.deepEqual(checked, {
    kind: 'textbox',
    box: { width: 1, height: 2, x: 0, y: 0, inLine: true, rising: false },
  });
  const resources = { paragraph: 0, character: 0, style: 0 };
  for (const bad of [
    null,
    { kind: 'star', box: floating },
    { kind: 'rectangle', box: floating, resources },
    { kind: 'rectangle', area },
    { kind: 'rectangle', box: { ...floating, rising: true } },
    { kind: 'rectangle', box: { ...floating, height: 0 } },
    { kind: 'line', box: { ...floating, width: 0, height: 0 } },
    { kind: 'ellipse', box: { ...floating, inLine: true } },
    { kind: 'header', box: floating },
    { kind: 'header', area: { ...area, pages: 'first' } },
    { kind: 'textbox', box: floating, resources: { ...resources, extra: 1 } },
    { kind: 'memo' },
    { kind: 'memo', memo: { length: 0 } },
    { kind: 'memo', memo: { length: 1, author: 'a/b' } },
    { kind: 'memo', box: floating },
  ])
    assert.throws(() => checkedControlInsertOptions(bad));
  assert.equal(checkedControlCaret(null), null);
  assert.throws(() => checkedControlCaret({ section: 0, paragraph: -1 }));
});
