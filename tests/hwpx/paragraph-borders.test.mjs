import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeHwp5ParagraphBorders,
  decodeHwpxParagraphBorders,
} from '../../js/paragraph-border-sources.mjs';
import { attachParagraphBorders } from '../../web/preview/paragraph-border-content.mjs';
import {
  paintParagraphFrame,
  paragraphFrameBox,
  paragraphFrames,
} from '../../web/preview/paragraph-borders.mjs';

const line = { kind: 1, width: 1, color: 0 };
const none = { kind: 0, width: 0, color: 0 };
const fill = (id, borders, background) => ({
  id,
  attributes: 0,
  borders: [...borders, none],
  fill_flags: background === undefined ? 0 : 1,
  fill_known: true,
  pattern: background === undefined ? null : { background, foreground: 0, kind: -1 },
  gradient: null,
  image: null,
  alpha: null,
  additional_present: true,
  additional_bytes: 0,
  extra_bytes: 0,
  unknown_fill_bytes: null,
});
const box = [line, line, line, line];
const shape = (id, overrides = {}) => ({
  id,
  borderFillId: 1,
  offsets: [0, 0, 0, 0],
  connect: false,
  ignoreMargin: false,
  ...overrides,
});
const column = { x: 100, y: 0, width: 400, height: 1000 };
const row = (paragraph, y, overrides = {}) => ({
  kind: 'text',
  section: 0,
  paragraph,
  startUnit: 0,
  endUnit: 5,
  x: 100,
  y,
  width: 400,
  height: 20,
  pageOrdinal: 0,
  columnOrdinal: 0,
  referenceBoxes: { column },
  ...overrides,
});
/** `ids` gives the paragraph shape of every paragraph. */
const document = (ids, shapes, fills = [fill(1, box), fill(2, box), fill(3, box, 0xcce6ff)]) => ({
  format: 'hwp5',
  paragraphs: ids.map((paraShapeId, paragraph) => ({
    section: 0,
    paragraph,
    paraShapeId,
    paragraphShape: { left: 1500, right: 750, indent: 0 },
  })),
  paragraphBorders: { shapes, fills },
});
const frames = (content, rows) => [...new Set(paragraphFrames(content, { rows }).values())];

test('a border spans the column and its offsets reach outside the lines', () => {
  const content = document([7], [shape(7, { offsets: [75, 150, 300, 225] })]);
  const [frame] = frames(content, [row(0, 50), row(0, 70, { startUnit: 5, endUnit: 9 })]);
  assert.deepEqual(paragraphFrameBox(frame), { x: 99, y: 46, width: 403, height: 47 });
});

test('leaving the margins out puts the border around the text', () => {
  const content = document([7], [shape(7, { ignoreMargin: true, offsets: [75, 75, 0, 0] })]);
  const { x, width } = paragraphFrameBox(frames(content, [row(0, 50)])[0]);
  // left margin 1500 and right margin 750, both stored in half HWPUNIT, less one pixel each.
  assert.deepEqual([x, width], [109, 387]);
});

test('connected neighbours that look the same share one frame', () => {
  const connect = { connect: true };
  const rows = [row(0, 0), row(1, 20), row(2, 40)];
  const same = document([7, 8, 7], [shape(7, connect), shape(8, { ...connect, borderFillId: 2 })]);
  assert.equal(frames(same, rows).length, 1);
  assert.equal(paragraphFrameBox(frames(same, rows)[0]).height, 60);
  const separate = document([7, 8, 7], [shape(7, connect), shape(8, { borderFillId: 2 })]);
  assert.equal(frames(separate, rows).length, 3);
  const plain = document([7, 9, 7], [shape(7, connect)]);
  assert.equal(frames(plain, rows).length, 2);
  const other = document([7, 8, 7], [shape(7, connect), shape(8, { ...connect, borderFillId: 3 })]);
  assert.equal(frames(other, rows).length, 3);
});

test('a frame that goes on in the next column stays open at the break', () => {
  const content = document([7], [shape(7, { offsets: [0, 0, 150, 150] })]);
  const right = { ...column, x: 550 };
  // Rows of two columns come in order of height, not of the text.
  const [first, second] = frames(content, [
    row(0, 10, { startUnit: 5, columnOrdinal: 1, x: 550, referenceBoxes: { column: right } }),
    row(0, 900),
  ]);
  assert.deepEqual([first.openTop, first.openBottom], [false, true]);
  assert.deepEqual([second.openTop, second.openBottom], [true, false]);
  assert.deepEqual(paragraphFrameBox(first), { x: 100, y: 898, width: 400, height: 22 });
  assert.deepEqual(paragraphFrameBox(second), { x: 550, y: 10, width: 400, height: 22 });
  const strokes = [];
  const ctx = new Proxy(
    {},
    {
      get: (_, name) => (name === 'moveTo' ? (...point) => strokes.push(point) : () => {}),
      set: () => true,
    },
  );
  assert.equal(paintParagraphFrame(ctx, first, 0, {}), true);
  assert.equal(strokes.length, 3);
});

test('cells and repeated headers keep their own frames', () => {
  const content = document([7, 7, 7], [shape(7, { connect: true })]);
  const cell = (list) => ({ listNode: list, tableNode: 5 });
  assert.equal(
    frames(content, [row(0, 0, cell(1)), row(1, 0, cell(2)), row(2, 20, cell(2))]).length,
    2,
  );
  const header = (pageOrdinal) => ({ pageArea: 'header', pageOrdinal });
  const repeated = frames(content, [row(0, 0, header(0)), row(0, 1000, header(1))]);
  assert.deepEqual(
    repeated.map((frame) => [frame.openTop, frame.openBottom]),
    [
      [false, false],
      [false, false],
    ],
  );
});

test('a shape without a visible border or fill draws nothing', () => {
  const empty = [none, none, none, none];
  assert.equal(frames(document([7], [shape(7)], [fill(1, empty)]), [row(0, 0)]).length, 0);
  assert.equal(
    frames(document([7], [shape(7)], [fill(1, empty, 0xffffffff)]), [row(0, 0)]).length,
    0,
  );
  assert.equal(frames(document([7], [shape(7, { borderFillId: 9 })]), [row(0, 0)]).length, 0);
  assert.equal(frames({ paragraphs: [], paragraphBorders: null }, []).length, 0);
});

test('HWP5 brings the fills of a document without tables, and a refusal is recorded', () => {
  const editor = {
    paragraphBorderSources: () => ({ shapes: [shape(7)] }),
    borderFillSources: () => [fill(1, box)],
  };
  assert.equal(attachParagraphBorders(editor, {}).paragraphBorders.fills.length, 1);
  const known = [fill(1, box)];
  assert.equal(
    attachParagraphBorders(editor, { hwp5BorderFillSources: known }).paragraphBorders.fills,
    known,
  );
  assert.equal(attachParagraphBorders({}, {}).paragraphBorders, null);
  const refusing = {
    paragraphBorderSources() {
      throw new Error('LimitExceeded');
    },
  };
  const content = attachParagraphBorders(refusing, {});
  assert.deepEqual(
    [content.paragraphBorders, content.paragraphBordersError],
    [null, 'LimitExceeded'],
  );
});

test('wire values are checked before they reach the page', () => {
  const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
  const wire = {
    id: 7,
    border_fill_id: 3,
    offsets: [1, -1, 1133, -5],
    connect: true,
    ignore_margin: false,
  };
  assert.deepEqual(decodeHwp5ParagraphBorders(encode([wire])).shapes, [
    { id: 7, borderFillId: 3, offsets: [1, -1, 1133, -5], connect: true, ignoreMargin: false },
  ]);
  const hwpx = { shapes: [{ ...wire, style_index: 0 }], styles: [{ id: 3 }] };
  assert.equal(decodeHwpxParagraphBorders(encode(hwpx)).shapes[0].styleIndex, 0);
  for (const broken of [
    { ...wire, border_fill_id: 0 },
    { ...wire, offsets: [0, 0, 0] },
    { ...wire, connect: 1 },
  ])
    assert.throws(() => decodeHwp5ParagraphBorders(encode([broken])), /InvalidParagraphBorder/);
  assert.throws(
    () => decodeHwpxParagraphBorders(encode({ ...hwpx, styles: [{ id: 4 }] })),
    /InvalidParagraphBorder/,
  );
});
