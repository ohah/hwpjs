// What Hangul's own picture of a first page shows: OLE previews, squares, thin lines, turned cells.
import assert from 'node:assert/strict';
import test from 'node:test';
import { olePresentation } from '../../web/preview/ole-presentation.mjs';
import { placeholderLayers } from '../../web/preview/object-placeholder-paint.mjs';
import { createOlePreviews } from '../../web/preview/ole-previews.mjs';
import { paintDrawingFill } from '../../web/preview/drawing-fill-paint.mjs';
import { selectedFillPlan } from '../../web/preview/selected-fill-plan.mjs';
import { deviceLines, pixelWidth } from '../../web/preview/device-lines.mjs';
import { paintTableBorder } from '../../web/preview/table-border-paint.mjs';
import { previewPictureLayers } from '../../web/preview/picture-layers.mjs';
import { hitPictureLayers } from '../../web/preview/picture-hit-test.mjs';
import { measureTableCells } from '../../web/preview/table-cell-measurement.mjs';
import { turnVerticalCells } from '../../web/preview/vertical-cell-flow.mjs';

const END = 0xfffffffe,
  FREE = 0xffffffff;
/** A compound file with one large stream, as small as the format allows. */
function compound(name, data) {
  const size = 512,
    length = Math.max(4096, data.length),
    sectors = Math.ceil(length / size);
  const file = new Uint8Array(size * (3 + sectors)),
    view = new DataView(file.buffer);
  file.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  view.setUint16(30, 9, true);
  view.setUint16(32, 6, true);
  view.setUint32(44, 1, true);
  view.setUint32(48, 1, true);
  view.setUint32(56, 4096, true);
  view.setUint32(60, END, true);
  view.setUint32(68, END, true);
  for (let index = 0; index < 109; index++) view.setUint32(76 + index * 4, index ? FREE : 0, true);
  for (let index = 0; index < 128; index++)
    view.setUint32(
      size + index * 4,
      index === 0 ? 0xfffffffd : index === 1 ? END : index < sectors + 1 ? index + 1 : END,
      true,
    );
  const entry = (at, label, kind, start, bytes) => {
    const base = size * 2 + at * 128;
    for (const [index, letter] of [...label].entries())
      view.setUint16(base + index * 2, letter.charCodeAt(0), true);
    view.setUint16(base + 64, label.length * 2 + 2, true);
    file[base + 66] = kind;
    view.setUint32(base + 116, start, true);
    view.setUint32(base + 120, bytes, true);
  };
  entry(0, 'Root Entry', 5, END, 0);
  entry(1, name, 2, 2, length);
  file.set(data, size * 3);
  return file;
}
function presentation(aspect, metafile) {
  const data = new Uint8Array(40 + metafile.length),
    view = new DataView(data.buffer);
  for (const [index, value] of [FREE, 3, 4, aspect, FREE, 2, 0, 2540, 1270].entries())
    view.setUint32(index * 4, value, true);
  view.setUint32(36, metafile.length, true);
  data.set(metafile, 40);
  return data;
}
const metafile = Uint8Array.from([
  1, 0, 9, 0, 0, 3, 12, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0,
]);

test('an OLE object shows the metafile that it keeps of itself', () => {
  const file = compound('\u0002OlePres000', presentation(1, metafile));
  const picture = olePresentation(file);
  const view = new DataView(picture.buffer);
  // The metafile sets no window, so the size of the object goes in front of it.
  assert.equal(view.getUint32(0, true), 0x9ac6cdd7);
  assert.deepEqual([view.getInt16(10, true), view.getInt16(12, true)], [2540, 1270]);
  assert.deepEqual([...picture.subarray(22)], [...metafile]);
  // Hangul puts the length in front of the compound file.
  const prefixed = new Uint8Array(file.length + 4);
  prefixed.set(file, 4);
  assert.deepEqual(olePresentation(prefixed), picture);
  // An icon stands in when the object keeps nothing else.
  assert.ok(olePresentation(compound('\u0002OlePres000', presentation(4, metafile))));
  assert.equal(olePresentation(compound('Contents', metafile)), null);
  assert.throws(() => olePresentation(new Uint8Array(600)), /InvalidOleObject/);
});

test('내용 표시 차트의 Contents 하나만 확인된 경우를 미리보기 오류와 구분한다', () => {
  const file = compound('Contents', new Uint8Array(4096));
  const view = new DataView(file.buffer);
  const root = 1024,
    contents = root + 128;
  view.setUint32(root + 76, 1, true);
  for (const n of [68, 72, 76]) view.setUint32(contents + n, FREE, true);
  file.set(
    [
      0x80, 0x15, 0x72, 0x5a, 0xf0, 0x5a, 0xce, 0x11, 0x83, 0x84, 0x00, 0x20, 0xaf, 0x23, 0x37,
      0xf2,
    ],
    root + 80,
  );
  const empty = (bytes, aspect = 'CONTENT') => {
    const detail = {};
    assert.equal(olePresentation(bytes, aspect, detail), null);
    return detail.chartWithoutPicture === true;
  };
  assert.ok(empty(file));
  assert.ok(!empty(file, 'ICON'));
  const prefixed = new Uint8Array(file.length + 4);
  prefixed.set(file, 4);
  assert.ok(!empty(prefixed));
  new DataView(prefixed.buffer).setUint32(0, file.length, true);
  assert.ok(empty(prefixed));
  for (const alter of [
    (a) => a[root + 80]++,
    (a) => a[root + 76]++,
    (a) => (a[contents + 68] = 0),
    (a) => (a[contents + 128 + 66] = 2),
    (a) => a[contents + 120]++,
  ]) {
    const bytes = file.slice();
    alter(bytes);
    assert.ok(!empty(bytes));
  }
  const cycle = file.slice();
  new DataView(cycle.buffer).setUint32(512 + 2 * 4, 2, true);
  assert.throws(() => empty(cycle), /InvalidOleObject/);
});

test('인쇄용 빈 차트 표시는 현재 문서에서 확인이 끝난 개체에만 적용한다', async () => {
  let changed = 0,
    decode = 0;
  const p = createOlePreviews({
    decode: () => {
      decode++;
      return null;
    },
    changed: () => changed++,
  });
  const obj = { section: 0, node: 4 },
    source = { binary_item_id: 'ole2' };
  const ready = () => p.chartWithoutPicture('a', obj, source);
  const wait = () => new Promise((r) => setTimeout(r, 0));
  p.connect(async () => ({ chartWithoutPicture: true }));
  assert.equal(p.bitmap('a', obj, source), null);
  assert.ok(!ready() && p.pending());
  await wait();
  assert.ok(ready() && !p.pending());
  assert.equal(changed, 1);
  assert.equal(decode, 0);
  assert.ok(!p.chartWithoutPicture('a', { ...obj, node: 3 }, source));
  assert.ok(!p.chartWithoutPicture('b', obj, source));
  for (const read of [
    async () => null,
    async () => {
      throw Error('file');
    },
    async () => new Uint8Array(12),
  ]) {
    p.connect(read);
    p.bitmap('a', obj, source);
    await wait();
    assert.ok(!ready());
  }
  assert.equal(decode, 1);
  p.connect(async () => ({ chartWithoutPicture: true }));
  p.bitmap('a', obj, source);
  p.connect(async () => null);
  await wait();
  assert.ok(!ready());
  assert.equal(changed, 1);
});

test('a preview is read once for each part and again for another document', async () => {
  const reads = [];
  let changes = 0,
    stale = true;
  const previews = createOlePreviews({
    decode: (bytes) => ({ bytes }),
    changed: () => changes++,
  });
  previews.connect(async (section, node) => {
    reads.push([section, node]);
    if (stale) {
      stale = false;
      throw Error('StaleSurfaceResource');
    }
    return node === 9 ? null : new Uint8Array([node]);
  });
  const ask = (document, node, id) =>
    previews.bitmap(document, { section: 0, node }, { binary_item_id: id });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  assert.equal(ask('a', 3, 'ole1'), null);
  await settle();
  assert.equal(ask('a', 4, 'ole1'), null, 'an edit in between is asked again');
  await settle();
  assert.deepEqual(
    [...ask('a', 5, 'ole1').bytes],
    [4],
    'the part keeps its picture when nodes move',
  );
  assert.equal(ask('a', 9, 'ole2'), null);
  await settle();
  assert.equal(ask('a', 9, 'ole2'), null);
  assert.equal(changes, 1);
  assert.equal(ask('b', 5, 'ole1'), null);
  assert.deepEqual(reads, [
    [0, 3],
    [0, 4],
    [0, 9],
  ]);
});

test('a gradation of squares changes along a thin bar only', () => {
  const node = (kind, parent, raw) => ({
    kind,
    parent_node_index: parent,
    direct_children: kind === 'gradation' ? 2 : 0,
    other_attributes: 0,
    unknown_enums: 0,
    non_six_hex_colors: 0,
    raw: Object.assign(Array(19).fill(null), raw),
  });
  const nodes = [
    node('gradation', null, {
      4: 'SQUARE',
      5: '0',
      6: '50',
      7: '50',
      8: '3',
      9: '2',
      10: '50',
      11: '0',
    }),
    node('color', 0, { 13: '#FF0000' }),
    node('color', 0, { 13: '#FF8080' }),
  ];
  const plan = selectedFillPlan({
    state: 'selected',
    brush: { direct_children: 1, other_attributes: 0 },
    nodes,
    report: { nodes },
  });
  assert.equal(plan.state, 'square_gradient');
  const rects = [];
  const context = {
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    translate: (...at) => rects.push(['at', ...at]),
    fillRect: (...box) => rects.push([context.fillStyle.toLowerCase(), ...box]),
  };
  const rectangle = { x: 0, y: 100, width: 200, height: 10 };
  assert.equal(paintDrawingFill(context, { rectangle, fill: plan }, 100), true);
  assert.deepEqual(rects, [
    ['#ff8080', 0, 0, 200, 10],
    ['at', 100, 5],
    ['#ff8080', -100, -100, 200, 200],
    ['#ff4040', -75, -75, 150, 150],
    ['#ff0000', -25, -25, 50, 50],
  ]);
});

const scaled = (scale, extra = {}) => ({
  getTransform: () => ({ a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 }),
  ...extra,
});
test('a thin line fills one pixel of the screen and a double one keeps its gap', () => {
  const lines = deviceLines(scaled(1));
  assert.deepEqual(lines.parts('SOLID', 0.45), [{ offset: 0, width: 1, dash: [] }]);
  assert.equal(lines.across(10.2, 1), 10.5);
  const [outer, inner] = lines.parts('DOUBLE_SLIM', 1.9);
  assert.deepEqual([outer.width, inner.width], [1, 1]);
  assert.ok(inner.offset - outer.offset >= 2);
  // Two screen pixels for each unit show the line with its own measure.
  assert.equal(deviceLines(scaled(2)).parts('SOLID', 0.45)[0].width, 0.5);
  assert.equal(deviceLines({}).across, null);
  assert.equal(pixelWidth(scaled(2)), 0.5);
  assert.equal(pixelWidth({}), 0);
});

test('cells that share an edge draw it on the same pixels, and paper keeps the measure', () => {
  const draw = (box, edge, onScreen) => {
    const lines = [];
    const context = scaled(1, {
      save() {},
      restore() {},
      setLineDash() {},
      beginPath() {},
      moveTo: (x, y) => lines.push([x, y, context.lineWidth]),
      lineTo() {},
      stroke() {},
    });
    const strokes = [{ edge, width: 0.45, color: '#000000' }];
    assert.equal(
      paintTableBorder(context, box, { state: 'strokes', strokes }, 0, { onScreen }),
      true,
    );
    return lines[0];
  };
  const above = { x: 0, y: 0.1, width: 50, height: 20.4 },
    below = { x: 0, y: 0.1 + 20.4, width: 50, height: 10 };
  assert.deepEqual(draw(above, 3, true), draw(below, 2, true));
  assert.equal(draw(above, 3, true)[2], 1);
  assert.deepEqual(draw(above, 3, false), [0, 20.5, 0.45]);
});

test('a picture that stays in its cell is cut at the borders of the cell', () => {
  const picture = {
    section: 0,
    pictureNode: 7,
    paragraph: 1,
    state: 'located',
    anchorUnit: 0,
    transform: { identity: true },
    crop: { clip: [0, 0, 15000, 7500] },
    geometry: { width: 15000, height: 7500, widthRelative: 4, heightRelative: 2 },
    flow: { zOrder: 1, textWrap: 1 },
    position: { flags: [false, true, false, false] },
  };
  const layout = (kept) => ({
    height: 100,
    rows: [
      {
        kind: 'text',
        section: 0,
        paragraph: 1,
        pageOrdinal: 0,
        startUnit: 0,
        endUnit: 1,
        x: 5,
        y: 5,
        width: 100,
        height: 20,
      },
    ],
    boxes: [
      {
        section: 0,
        tableNode: 3,
        listNode: 4,
        pageOrdinal: 0,
        x: 0,
        y: 0,
        width: 120,
        height: 200,
      },
    ],
    flowPictures: [
      {
        section: 0,
        pictureNode: 7,
        pageOrdinal: 0,
        cell: { tableNode: 3, listNode: 4 },
        rectangle: { x: 5, y: 5, width: kept ? 100 : 200, height: 100 },
      },
    ],
  });
  const layersOf = (kept, flags = picture.position.flags) =>
    previewPictureLayers(
      {
        pictures: [{ ...picture, position: { flags } }],
        paragraphs: [{ section: 0, paragraph: 1, text: '\ufffc' }],
      },
      layout(kept),
      600,
    );
  const [cut] = layersOf(false).front;
  assert.deepEqual(cut.cellClip, { x: 0, y: 0, width: 120, height: 200 });
  assert.equal(layersOf(true).front[0].cellClip, undefined);
  assert.equal(layersOf(false, [false, false, false, false]).front[0].cellClip, undefined);
  const hit = (x) => hitPictureLayers({ front: [cut] }, x, 50, () => true);
  assert.equal(hit(100), cut);
  assert.equal(hit(150), null);
});

test('text of a vertical cell runs down from the top with its first line at the right', () => {
  const cell = {
    listNode: 2,
    row: 0,
    column: 0,
    rowSpan: 1,
    columnSpan: 1,
    width: 15000,
    height: 7500,
    paragraphs: [1],
    sourceTextDirection: 1,
    sourceVerticalAlignment: 1,
  };
  const table = { section: 0, tableNode: 1, rows: 1, columns: 1, cells: [cell] };
  const padding = { left: 2, right: 2, top: 4, bottom: 4 };
  const paragraph = (text) => ({
    section: 0,
    paragraph: 1,
    text,
    editable: true,
    tableCell: { tableNode: 1, listNode: 2 },
  });
  const measured = (text, direction = 1) =>
    measureTableCells(
      { ...table, cells: [{ ...cell, sourceTextDirection: direction }] },
      [paragraph(text)],
      () => ({ width: 10, height: 20 }),
      { origin: { x: 0, y: 0 }, padding },
    );
  const { state, flows } = measured('가나다라');
  assert.equal(state, 'measured');
  const { rows, turned } = flows.get(2);
  assert.equal(turned, true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].turnedCell.all, false);
  assert.equal(measured('가나', 0).flows.get(2).turned, undefined);
  assert.equal(
    measured('가\ufffc').flows.get(2).turned,
    undefined,
    'an object keeps the cell flat',
  );
  const margins = { has_margin: true, margin: [150, 150, 300, 300] };
  const box = { section: 0, tableNode: 1, listNode: 2, x: 50, y: 60, width: 200, height: 100 };
  const layout = {
    boxes: [box],
    rows: [{ ...rows[0], section: 0, tableNode: 1, listNode: 2, x: 52, y: 64 }],
  };
  turnVerticalCells(layout, [{ ...table, cells: [{ ...cell, sourceMargin: margins }] }]);
  const [row] = layout.rows,
    [a, b, c, d, e, f] = row.transform;
  const place = (x, y) => [a * x + c * y + e, b * x + d * y + f];
  assert.equal(row.vertical, 'upright');
  assert.deepEqual(row.pageClip, { x: 50, y: 60, width: 200, height: 100 });
  // The line begins at the top of the cell, and its foot is to the left of its head.
  const [x0, y0] = place(52, 64),
    [x1] = place(52, 64 + 20);
  assert.equal(y0, 64);
  assert.ok(x0 > x1);
  assert.ok(Math.abs((x0 + x1) / 2 - 150) < 5, 'the line stands in the middle of the cell');
});

test('an OLE object stands under or over the text as its document says', () => {
  const item = (node, kind = 'oles') => ({ section: 0, node, kind });
  const ole = (oleNode, text_wrap) => ({
    section: 0,
    oleNode,
    source: { flow: { text_wrap, z_order: oleNode } },
  });
  const layers = placeholderLayers(
    [item(1), item(2), item(3), item(4, 'containers')],
    [ole(1, 2), ole(2, 3), ole(3, 0)],
  );
  assert.deepEqual(
    Object.fromEntries(Object.entries(layers).map(([k, v]) => [k, v.map((row) => row.item.node)])),
    { behind: [1], front: [2], page: [3, 4] },
  );
  assert.equal(layers.behind[0].order, 1);
});
