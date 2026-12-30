import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateTextboxGroup } from '../../web/preview/estimated-textbox-group.mjs';
import { updatePageLayoutStatus } from '../../web/preview/page-layout-status.mjs';

function fixture() {
  const source = {
    children: [{ node: 2 }, { node: 3 }],
    group_context: null,
    has_caption: false,
    geometry: {
      width: 3100,
      height: 1800,
      treat_as_character: false,
      width_relative: null,
      height_relative: null,
    },
    transform: {
      angle: 0,
      flip: [false, false],
      reverse: null,
      unknown_matrix_nodes: 0,
      matrices: ['translation', 'scale', 'rotation'].map((kind) => ({
        kind,
        values: [1, 0, 0, 0, 1, 0],
      })),
    },
  };
  const rectangles = [
    [0, 0],
    [2100, 900],
  ].map(([x, y], i) => ({
    drawingNode: i + 2,
    source: {
      rendering_corners: [
        [x, y],
        [x + 1000, y],
        [x + 1000, y + 900],
        [x, y + 900],
      ],
    },
  }));
  const texts = structuredClone(rectangles);
  for (const item of texts) item.source.text = {};
  const children = source.children.map((c) => ({ ...c, kind: 'rectangle' }));
  return { format: 'hwpx', source, children, rectangles, texts };
}
function preview({ format, source, children, rectangles, texts }) {
  return estimateTextboxGroup(format, source, children, rectangles, (rect) =>
    texts.find((item) => item.drawingNode === rect.drawingNode),
  );
}
test('a translated pair of textboxes fixes both group extents only for the current preview', () => {
  const input = fixture(),
    original = structuredClone(input);
  const source = preview(input);
  assert.deepEqual(source.geometry, {
    ...input.source.geometry,
    width_relative: 4,
    height_relative: 2,
  });
  assert.deepEqual(input, original);
  const display = {};
  const layout = {
    state: 'paginated',
    pages: [{}],
    rows: [{}],
    estimatedGroupSizes: new Map([[input.source, source]]),
  };
  updatePageLayoutStatus(display, layout);
  assert.match(display.textContent, /글상자 묶음 1개의 크기 기준을 좌표로 추정/);
  updatePageLayoutStatus(display, { ...layout, estimatedGroupSizes: undefined });
  assert.doesNotMatch(display.textContent, /추정/);
});
test('never replace partial or explicit relations, or extrapolate from an incomplete group', () => {
  for (const change of [
    (v) => (v.format = 'hwp5'),
    (v) => (v.source.geometry.height_relative = 2),
    (v) => (v.source.geometry.width_relative = 0),
    (v) => delete v.source.geometry.width_relative,
    (v) => (v.source.geometry.treat_as_character = true),
    (v) => v.source.geometry.width++,
    (v) => v.source.geometry.height--,
    (v) => (v.source.geometry.width = 0x100000000),
    (v) => (v.source.has_caption = true),
    (v) => (v.source.transform.matrices[0].values[2] = 1),
    (v) => (v.source.transform.flip[1] = true),
    (v) => (v.source.transform.angle = 90),
    (v) => (v.children[0].kind = 'container'),
    (v) => v.children.push({ kind: 'picture' }),
    (v) => v.texts.shift(),
    (v) => v.texts[1].source.rendering_corners[2][0]--,
    (v) => (v.rectangles[0].source.rendering_corners[1][1] = 1),
    (v) => (v.rectangles[1].source.rendering_corners[2][0] = Infinity),
    (v) => {
      for (const a of [v.rectangles, v.texts])
        for (const i of [0, 3]) a[0].source.rendering_corners[i][0] = 1;
    },
  ]) {
    const input = fixture();
    change(input);
    assert.equal(preview(input), null, String(change));
  }
});
