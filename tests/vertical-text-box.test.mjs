// 세로쓰기 글상자의 줄이 오른쪽에서 왼쪽으로 놓이고 글자가 서 있는지 봅니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { layoutGroupedDrawingText } from '../web/preview/grouped-drawing-text-layout.mjs';
import { paintVerticalGlyph } from '../web/preview/drawing-vertical-text.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });
const layouts = {
  hwp5: (content) => layoutHwp5PageContent(content, measure, 20000, { wideTables: true }),
  hwpx: (content) =>
    createPlaceholderPageLayout()(content, measure, 20000, {
      wideTables: true,
      chartDisplay: () => ({ error: 'NoChartDisplay' }),
    }),
};

for (const [format, name] of [
  ['hwp5', 'textbox.hwp'],
  ['hwpx', 'textbox.hwpx'],
])
  test(`${format} vertical lines go from right to left`, async () => {
    const url = new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url);
    const { content } = await createReaderRuntime({ wasmModule }).request({
      kind: 'load',
      format,
      bytes: new Uint8Array(readFileSync(url)),
    });
    for (const { source } of content.drawings) source.text.text_direction = 1;
    for (const { source } of content.hwp5DrawingBodies ?? [])
      if (source.kind === 'body') source.attributes |= 1;
    content.paragraphs.find((p) => p.drawingText).text = '글상자의 긴 글은 다음 줄로';
    const layout = layouts[format](content);
    assert.equal(layout.state, 'paginated', layout.error);
    const { rectangle } = layout.placedDrawings[0],
      rows = layout.rows.filter((row) => row.vertical);
    assert.ok(rows.length > 1);
    const places = rows.map(({ transform: [a, b, c, d, e, f], x, y, textHeight }) => ({
      right: a * x + c * y + e,
      left: a * x + c * (y + textHeight) + e,
      top: b * x + d * y + f,
    }));
    for (const [index, place] of places.entries()) {
      assert.ok(place.left >= rectangle.x && place.right <= rectangle.x + rectangle.width);
      assert.ok(Math.abs(place.top - places[0].top) < 0.01 && place.top >= rectangle.y);
      if (index) assert.ok(place.right <= places[index - 1].left + 0.01);
    }
  });

test('letters stand in a vertical line as its direction says', () => {
  const turns = (vertical, text) => {
    let turned = 0;
    const ctx = { save() {}, restore() {}, translate() {}, rotate: () => turned++ };
    paintVerticalGlyph(ctx, vertical, text, { x: 0, y: 0, width: 9, height: 9 }, () => {});
    return turned;
  };
  assert.deepEqual(
    ['가', 'A', '（', '.'].map((text) => turns('upright', text)),
    [1, 0, 0, 1],
  );
  assert.deepEqual(
    ['가', 'A', '（', '.'].map((text) => turns('all', text)),
    [1, 1, 0, 1],
  );
  assert.equal(turns(undefined, '가'), 0);
});

test('grouped vertical labels reserve their bounds on the owning sheet', () => {
  const drawing = {
    section: 4,
    hostParagraph: 1,
    anchorUnit: 0,
    drawingNode: 8,
    source: {
      group_context: { root_anchor: 6 },
      rendering_corners: [
        [750, 1500],
        [3000, 1500],
        [3000, 9000],
        [750, 9000],
      ],
      text: {
        list_node: 9,
        text_direction: 1,
        line_wrap: 0,
        vertical_alignment: 1,
        margin_present: true,
        margins: [75, 150, 225, 300],
      },
    },
  };
  const root = {
    container_node: 6,
    group_context: null,
    geometry: {
      width: 12000,
      height: 12000,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: false,
      horizontal_offset: 7500,
      vertical_offset: 3000,
    },
    position: { relations: [0, 0, 0, 0] },
  };
  const host = { section: 4, paragraph: 1, text: '\ufffc' };
  const label = {
    section: 4,
    paragraph: 2,
    drawingText: { drawingNode: 8, listNode: 9 },
    text: '인구',
  };
  const columns = {
    count: 1,
    same_size: true,
    gap: 0,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
  };
  const pageRow = {
    ...host,
    kind: 'text',
    startUnit: 0,
    endUnit: 1,
    x: 115,
    y: 2530,
    width: 20,
    height: 18,
    pageOrdinal: 2,
    referenceBoxes: { paper: { x: 20, y: 2300, width: 800, height: 1100 } },
  };
  const place = (overflow) =>
    layoutGroupedDrawingText(drawing, root, [host, label], columns, [pageRow], measure, {
      overflow,
    });
  const result = place('extend-last-column');
  assert.equal(result.state, 'placed', result.error);
  assert.deepEqual(result.rectangle, { x: 130, y: 2360, width: 30, height: 100 });
  assert.deepEqual(result.textBounds, { x: 131, y: 2363, width: 27, height: 93 });
  assert.equal(result.rows[0].pageOrdinal, 2);
  assert.equal(result.rows[0].vertical, 'upright');
  assert.deepEqual(result.rows[0].transform, [0, 1, -1, 0, 160, 2360]);
  assert.equal(place('reject').textBounds, undefined);
  label.text = '가'.repeat(34);
  const over = place('extend-last-column');
  assert.equal(over.overflowed, true);
  assert.ok(over.textBounds.x < result.rectangle.x);
  assert.equal(over.textBounds.x + over.textBounds.width, 158);
  assert.equal(place('reject').error, 'DrawingTextOverflow');
  drawing.source.text.text_direction = 3;
  assert.equal(place('extend-last-column').error, 'UnsupportedDrawingTextLayout');
});
