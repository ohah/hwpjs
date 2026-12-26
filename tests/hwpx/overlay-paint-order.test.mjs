// Tables under and over the text have their place among the other objects of that layer.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  overlayTableBox,
  overlayTableCovered,
  pictureOpacityProbe,
  splitOverlayTables,
} from '../../web/preview/overlay-table-scene.mjs';
import { neighbourInOrder, objectsInOrder } from '../../web/preview/object-arrangement.mjs';
import { rowAtPoint } from '../../web/preview/row-geometry.mjs';
import { createObjectPaintQueue } from '../../web/preview/object-paint-queue.mjs';
import { underTextTableOrder } from '../../web/preview/cell-object-layer.mjs';

const owned = (tableNode, layer, order) => ({
  section: 0,
  pageOrdinal: 0,
  tableNode,
  tablePaintLayer: layer,
  tablePaintZOrder: order,
  positionOwnerTableNode: tableNode,
});
const command = (kind, item, index = 0) => ({ kind, item, index });

test('each table over or under the text is one step of the order', () => {
  const plain = command('row', { section: 0, pageOrdinal: 0 });
  // A table nested in a cell of the body carries a layer without an order of its own.
  const nested = command('box', {
    section: 0,
    pageOrdinal: 0,
    tableNode: 9,
    tablePaintLayer: 'front',
    positionOwnerTableNode: 3,
  });
  const scene = [
    command('box', owned(1, 'behind', 0)),
    command('row', owned(1, 'behind', 0)),
    command('box', owned(2, 'behind', 9)),
    plain,
    nested,
    command('box', owned(4, 'front', 5)),
  ];
  const { page, behind, front } = splitOverlayTables(scene);
  assert.deepEqual(page, [plain, nested]);
  assert.deepEqual(
    behind.map(({ order, commands }) => [order, commands.length]),
    [
      [0, 2],
      [9, 1],
    ],
  );
  assert.deepEqual(
    front.map(({ order }) => order),
    [5],
  );
});

test('text of a table that a picture hides is not under the pointer', () => {
  const box = { x: 0, y: 0, width: 100, height: 20 };
  const row = {
    ...owned(1, 'behind', 0),
    ...box,
    kind: 'text',
    listNode: 2,
    editable: true,
    startUnit: 0,
    endUnit: 1,
    text: 'a',
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 90 },
    ],
  };
  const cover = (zOrder, opaque) => ({ ...box, zOrder, opaqueAt: () => opaque });
  const at = (...behindCovers) =>
    rowAtPoint({ spatialRows: true, rows: [row], boxes: [{ ...row }], behindCovers }, 10, 10);
  assert.equal(at(), 0);
  assert.equal(at(cover(8, true)), -1);
  assert.equal(at(cover(8, false)), 0, 'the text shows through a clear picture');
  assert.equal(at(cover(-1, true)), 0, 'the picture is under the table');
  assert.equal(overlayTableCovered({ behindCovers: [cover(8, true)] }, row, 200, 10), false);
});

test('a pixel of the picture tells whether it hides what is under it', () => {
  const drawn = [];
  const canvas = (alpha) => () => ({
    getContext: () => ({
      clearRect() {},
      drawImage: (_, ...values) => drawn.push(values),
      getImageData: () => ({ data: [0, 0, 0, alpha] }),
    }),
  });
  const item = { x: 10, y: 20, width: 100, height: 50 },
    bitmap = { width: 200, height: 200 };
  assert.equal(pictureOpacityProbe(item, bitmap, canvas(255))(60, 45), true);
  assert.deepEqual(drawn[0].slice(0, 4), [100, 100, 1, 1]);
  assert.equal(pictureOpacityProbe(item, bitmap, canvas(0))(60, 45), false);
  assert.equal(pictureOpacityProbe(item, null, canvas(255))(60, 45), false);
});

test('tables and OLE objects count when an object goes one step forward', () => {
  const flow = (z_order, text_wrap = 3) => ({ z_order, text_wrap });
  const geometry = { treat_as_character: false };
  const content = {
    format: 'hwpx',
    tables: [
      { section: 0, tableNode: 5, sourceGeometry: { geometry, ...flow(4) } },
      { section: 0, tableNode: 6, parentTableNode: 5, sourceGeometry: { geometry, ...flow(5) } },
      {
        section: 0,
        tableNode: 7,
        sourceGeometry: { geometry: { treat_as_character: true }, ...flow(6) },
      },
    ],
    oles: [{ section: 0, oleNode: 8, chartWrapper: null, source: { geometry, flow: flow(7) } }],
    pictures: [
      {
        section: 0,
        pictureNode: 3,
        geometry: { treatAsCharacter: false },
        flow: { zOrder: 1, textWrap: 3 },
      },
    ],
  };
  const all = objectsInOrder(content, 0);
  assert.deepEqual(
    all.map(({ node, target }) => [node, target.kind]),
    [
      [3, 'picture'],
      [5, 'table'],
      [8, 'ole'],
    ],
  );
  const layout = {
    boxes: [
      { section: 0, tableNode: 5, pageOrdinal: 0, x: 5, y: 5, width: 10, height: 10 },
      { section: 0, tableNode: 5, pageOrdinal: 0, x: 15, y: 5, width: 10, height: 10 },
      { section: 0, tableNode: 5, pageOrdinal: 1, x: 5, y: 500, width: 10, height: 10 },
    ],
  };
  const boxOf = (target) =>
    target.kind === 'table'
      ? overlayTableBox(layout, target)
      : target.kind === 'picture'
        ? { x: 0, y: 0, width: 10, height: 10 }
        : null;
  assert.deepEqual(boxOf(all[1].target), { x: 5, y: 5, width: 20, height: 10 });
  assert.equal(neighbourInOrder(all, 3, true, boxOf), 5);
});

test('a shape in a line of a table under the text is painted right after that table', () => {
  const painted = [],
    queue = createObjectPaintQueue(),
    add = (name, order, inTable) => queue.add(order, () => painted.push(name), inTable);
  const order = underTextTableOrder({ tablePaintLayer: 'behind', tablePaintZOrder: 0 });
  add('bar of the lower table', order, true);
  add('lower table', 0);
  add('upper table', 9);
  queue.paint();
  assert.deepEqual(painted, ['lower table', 'bar of the lower table', 'upper table']);
  assert.equal(underTextTableOrder({ tablePaintLayer: 'front', tablePaintZOrder: 3 }), null);
  assert.equal(underTextTableOrder({}), null);
});
