import assert from 'node:assert/strict';
import test from 'node:test';
import { paintDrawingFill } from '../../web/preview/drawing-fill-paint.mjs';
import {
  drawingOutlinePoints,
  paintDrawingOutline,
} from '../../web/preview/drawing-outline-paint.mjs';
import { previewDrawingOutlineLayers } from '../../web/preview/drawing-outline-layers.mjs';
import { inlineShapeBox, placeInlineShape } from '../../web/preview/inline-shape-box.mjs';
import { cornerRatio, withRoundedSources } from '../../web/preview/rounded-rectangle.mjs';
import {
  inlineTextlessShapes,
  withoutTextlessShapes,
} from '../../web/preview/textless-shape-anchors.mjs';

const MARK = '\ufffc';
const line = (anchorUnit, { inline = false, wrap = 3, height = 0, paragraph = 0 } = {}) => ({
  section: 0,
  paragraph,
  anchorUnit,
  lineNode: 30 + anchorUnit,
  anchorNode: 30 + anchorUnit,
  state: 'located',
  placementError: null,
  placement: {
    geometry: {
      width: 7500,
      height,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: inline,
    },
    flow: { textWrap: wrap, zOrder: 0, outsideMargins: [75, 75, 150, 150] },
  },
});
const content = (lines, more = {}) => ({
  format: 'hwpx',
  paragraphs: [{ section: 0, paragraph: 0, text: `${MARK}${MARK}가` }],
  tables: [{}],
  lines,
  ...more,
});
const measure = (text) => (text === '' ? { width: 0, height: 20 } : { width: 8, height: 20 });

test('a line over the text leaves the body beside a table, and its mark keeps no width', () => {
  const left = withoutTextlessShapes(content([line(0), line(1, { wrap: 1 })]));
  assert.deepEqual(
    left.content.lines.map((item) => item.anchorUnit),
    [1],
  );
  assert.deepEqual(left.content.floatingDrawingAnchors, [
    { section: 0, paragraph: 0, anchorUnit: 0, node: 30 },
  ]);
  const host = { section: 0, paragraph: 0 };
  assert.deepEqual(left.measure(measure)(MARK, host, 0, 'text'), { width: 0, height: 20 });
  assert.equal(left.measure(measure)(MARK, host, 1, 'text').width, 8);
  // An anchor that another owner already listed is not listed twice, and still keeps no width.
  const known = withoutTextlessShapes(
    content([line(0)], { floatingDrawingAnchors: left.content.floatingDrawingAnchors }),
  );
  assert.equal(known.content.floatingDrawingAnchors.length, 1);
  assert.equal(known.measure(measure)(MARK, host, 0, 'text').width, 0);
  // The plain body goes around such a line by itself, and its mark keeps no width there either.
  const plain = withoutTextlessShapes(content([line(0)], { tables: [] }));
  assert.equal(plain.content.lines.length, 1);
  assert.deepEqual(plain.content.floatingDrawingAnchors, []);
  assert.equal(plain.measure(measure)(MARK, host, 0, 'text').width, 0);
});

test('a line treated as a character takes its box in the text line', () => {
  const source = content([line(1, { inline: true, wrap: 1 })], { tables: [] });
  const left = withoutTextlessShapes(source);
  assert.deepEqual(left.content.inlineObjectAnchors, [
    { section: 0, paragraph: 0, anchorUnit: 1, node: 31, placedLater: true },
  ]);
  const size = left.measure(measure)(MARK, { section: 0, paragraph: 0 }, 1, 'text');
  // 7500 units and two margins of 75. A level line is never lower than the text beside it.
  assert.deepEqual([size.width, size.height, size.spacingBasisHeight], [102, 20, 20]);
  assert.equal(inlineTextlessShapes(source).size, 1);

  // A table cell measures its own lines, so only the box counts there.
  const cell = withoutTextlessShapes({
    ...source,
    paragraphs: [{ ...source.paragraphs[0], tableCell: { tableNode: 1 } }],
  });
  assert.equal(cell.content.inlineObjectAnchors, undefined);
  assert.equal(cell.measure(measure)(MARK, { section: 0, paragraph: 0 }, 1, 'text').width, 102);
});

test('a thin shape stands on the base line of its text', () => {
  const box = inlineShapeBox({
    geometry: {
      width: 7500,
      height: 0,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: true,
    },
    flow: { outside_margins: [0, 0, 0, 0] },
  });
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 0,
    text: `${MARK}가`,
    startUnit: 0,
    endUnit: 2,
    x: 50,
    y: 200,
    width: 400,
    height: 32,
    textTop: 0,
    textHeight: 20,
    pageOrdinal: 0,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 100 },
      { unit: 2, x: 120 },
    ],
  };
  const placed = placeInlineShape({ section: 0, hostParagraph: 0, anchorUnit: 0 }, box, [row]);
  assert.equal(placed.rectangle.x, 50);
  assert(Math.abs(placed.rectangle.y - 217) < 0.05, String(placed.rectangle.y));
  assert.equal(
    placeInlineShape({ section: 0, hostParagraph: 3, anchorUnit: 0 }, box, [row]).error,
    'AmbiguousInlineShapeHost',
  );
});

const corners = [
  [0, 0],
  [7500, 0],
  [7500, 3750],
  [0, 3750],
];
const textbox = (more = {}) => ({
  geometry: { width: 7500, height: 3750, treat_as_character: false },
  flow: { text_wrap: 3, z_order: 0 },
  rendering: { angle: 0, flip: [false, false], reverse: false },
  rendering_corners: corners,
  rectangle_ratio: 0,
  group_context: null,
  stroke: { color: 0, width: 33, style: 1 },
  ...more,
});
function recorder() {
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get: (target, name) =>
        name in target ? target[name] : (...values) => void calls.push([name, ...values]),
      set: (target, name, value) => ((target[name] = value), true),
    },
  );
  return { ctx, calls, count: (name) => calls.filter(([call]) => call === name).length };
}

test('round corners belong to the outline and to the filling', () => {
  assert.deepEqual(
    [undefined, 0, 20, 50, 51, -1].map((ratio) => cornerRatio({ rectangle_ratio: ratio })),
    [0, 0, 20, 50, null, null],
  );
  assert.equal(cornerRatio({ round_rate: 30 }), 30);
  // Neither a filling nor a place in the text line keeps the outline from being drawn.
  const inline = textbox({
    rectangle_ratio: 20,
    paint: { fill_node: 9 },
    geometry: { width: 7500, height: 3750, treat_as_character: true },
  });
  const outline = recorder();
  assert.equal(paintDrawingOutline(outline.ctx, inline, { x: 10, y: 10 }), true);
  assert.equal(outline.count('arcTo'), 4);
  const turned = corners.map(([x, y]) => [x - y, x + y]);
  assert.equal(
    drawingOutlinePoints(textbox({ rectangle_ratio: 20, rendering_corners: turned }), {
      x: 0,
      y: 0,
    }),
    null,
  );

  const rectangle = { x: 10, y: 10, width: 100, height: 50 };
  const placed = [
    { section: 0, drawingNode: 5, rectangle, fill: { state: 'solid', color: '#ff0000' } },
  ];
  const drawings = [{ section: 0, drawingNode: 5, source: inline }];
  assert.equal(withRoundedSources(placed, [{ ...drawings[0], source: textbox() }]), placed);
  const [rounded] = withRoundedSources(placed, drawings);
  const filling = recorder();
  assert.equal(paintDrawingFill(filling.ctx, rounded, 0), true);
  assert.deepEqual(filling.calls.filter(([name]) => name === 'arcTo')[0], [
    'arcTo',
    110,
    10,
    110,
    60,
    10,
  ]);
  assert.equal(filling.count('clip'), 1);
});

test('a text box has its outline however the text goes around it', () => {
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 0,
    startUnit: 0,
    endUnit: 1,
    pageOrdinal: 0,
    height: 20,
  };
  const layers = (inline, wrap, placed = true) =>
    previewDrawingOutlineLayers(
      {
        format: 'hwpx',
        paragraphs: [{ section: 0, paragraph: 0, text: MARK }],
        drawings: [
          {
            section: 0,
            drawingNode: 5,
            hostParagraph: 0,
            anchorUnit: 0,
            source: textbox({
              geometry: { width: 7500, height: 3750, treat_as_character: inline },
              flow: { text_wrap: wrap, z_order: 0 },
              position: { relations: [2, 3, 0, 0], flags: [false, true, true, false] },
            }),
          },
        ],
      },
      {
        state: 'paginated',
        height: 100,
        rows: [row],
        placedDrawings: placed
          ? [
              {
                section: 0,
                drawingNode: 5,
                hostParagraph: 0,
                anchorUnit: 0,
                pageOrdinal: 0,
                rectangle: { x: 10, y: 10, width: 100, height: 50 },
              },
            ]
          : [],
      },
    );
  // The wrap of a drawing in the text line has no meaning, so it is never behind the text.
  for (const wrap of [0, 1, 2, 3]) assert.equal(layers(true, wrap).front.length, 1, `${wrap}`);
  for (const wrap of [0, 1, 3]) assert.equal(layers(false, wrap).front.length, 1, `${wrap}`);
  assert.equal(layers(false, 2).behind.length, 1);
  assert.equal(layers(false, 0, false).unavailable[0].error, 'UnsupportedDrawingOutlineFlow');
});
