import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyPrintPicturePages } from '../../web/preview/print-picture-pages.mjs';
import { cellGlyphTopOffset } from '../../web/preview/canvas-glyph-geometry.mjs';
import {
  inlineCellShadeWidth,
  trailingSpaceStart,
} from '../../web/preview/trailing-space-flow.mjs';
import {
  assertPrintTextboxGlyph,
  assertPrintTextboxShade,
} from '../../web/preview/print-textboxes.mjs';
import {
  cellEndPictureSpace,
  measureCellSqueezeFlow,
} from '../../web/preview/cell-squeeze-flow.mjs';
import {
  hwpxInlineCellOwner,
  verifyInlineCellPicture,
} from '../../web/preview/print-inline-cell-picture.mjs';

test('inline picture in a later cell paragraph needs every wrapped fragment in source order', () => {
  const identity = { section: 0, tableNode: 8, listNode: 21 };
  const address = { ...identity, row: 1, column: 0, rowSpan: 1, columnSpan: 1 };
  const cell = {
    ...address,
    paragraphs: [5, 6],
    sourceMargin: { has_margin: true, margin: [0, 0, 0, 0] },
  };
  const before = { section: 0, paragraph: 5, tableCell: address, text: 'xyz' };
  const host = { ...before, paragraph: 6, text: 'ab\ufffc' };
  const anchor = { section: 0, tableNode: 8, hostParagraph: 0, anchorUnit: 0 };
  const content = {
    format: 'hwpx',
    paragraphs: [before, host],
    tables: [{ ...anchor, cells: [cell] }],
  };
  const picture = {
    section: 0,
    pictureNode: 36,
    paragraph: 6,
    anchorUnit: 2,
    owner: { anchorNode: 36, paragraph: 6, anchorUnit: 2 },
    geometry: { width: 1200, height: 900 },
  };
  const source = () =>
    hwpxInlineCellOwner(content, picture, { find: () => ({ first: host, count: 1 }) });
  const owner = source();
  const box = { ...identity, pageOrdinal: 0, x: 0, y: 0, width: 125, height: 110 };
  const part = (p, startUnit, endUnit) => ({
    ...identity,
    kind: 'text',
    paragraph: p.paragraph,
    startUnit,
    endUnit,
    text: p.text.slice(startUnit, endUnit),
    pageOrdinal: 0,
  });
  const marker = part(host, 2, 3);
  const rows = [part(before, 0, 1), part(before, 1, 3), part(host, 0, 2), marker];
  const frame = { x: 12, y: 65, width: 16, height: 12 };
  const check = (parts, row = marker, receipt = new Map()) =>
    verifyInlineCellPicture(
      owner,
      picture,
      { boxes: [box], rows: parts, tableAnchors: [anchor] },
      { ordinal: 0 },
      row,
      frame,
      receipt,
    );
  const receipt = new Map();
  assert.ok(check(rows, marker, receipt));
  assert.deepEqual(
    [...receipt].map(([row, info]) => [row.paragraph, info.markerUnits]),
    [
      [5, 0],
      [5, 0],
      [6, 0],
      [6, 1],
    ],
  );
  assert.equal(check(rows, rows[2]), false);
  for (const parts of [rows.slice(1), rows.slice(0, 3), [rows[0], ...rows], rows.toReversed()])
    assert.equal(check(parts), false);
  for (const [row, k, v] of [
    [rows[0], 'pageOrdinal', 1],
    [rows[1], 'text', ''],
    [rows[1], 'pageClip', {}],
    [rows[2], 'paragraph', 5],
    [marker, 'endUnit', 10],
    [marker, 'startUnit', 1],
  ]) {
    const old = row[k];
    row[k] = v;
    assert.equal(check(rows), false);
    row[k] = old;
  }
  for (const [k, v] of [
    ['clipped', true],
    ['text', 'abc\ufffc'],
    ['paragraph', 7],
    ['tableCell', { ...address, rowSpan: 2 }],
  ]) {
    const old = before[k];
    before[k] = v;
    assert.throws(source, /PrintPicturePaintIncomplete/);
    before[k] = old;
  }
  before.text = '';
  assert.deepEqual(source().members, [before, host]);
  const blank = part(before, 0, 0);
  assert.ok(check([blank, ...rows.slice(2)]));
  assert.equal(check(rows.slice(2)), false);
  assert.equal(check([blank, blank, ...rows.slice(2)]), false);
});

test('a squeezed text prefix gives the trailing picture its full measured advance', () => {
  const paragraph = {
    section: 0,
    paragraph: 7,
    text: 'ABC\ufffc',
    paragraphShape: { spacingFormat: 'hwpx' },
  };
  const picture = {
    section: 0,
    paragraph: 7,
    pictureNode: 91,
    state: 'located',
    anchorUnit: 3,
    geometry: {
      width: 1200,
      height: 900,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: true,
    },
    transform: { identity: true },
    crop: { clip: [0, 1200, 0, 900] },
  };
  const run = (width, pics = [picture]) =>
    measureCellSqueezeFlow(
      [paragraph],
      width,
      (_text, _p, unit) => (unit === 3 ? 16 : 10),
      12,
      true,
      pics,
    );
  const line = run(40);
  assert.equal(line.rows.length, 1);
  const [row] = line.rows;
  assert.deepEqual(
    row.boundaries.map((b) => b.x),
    [0, 7, 14, 24, 40],
  );
  assert.equal(row.boundaries[3].x - row.boundaries[2].x, 10);
  assert.deepEqual(
    run(60).rows[0].boundaries.map((b) => b.x),
    [0, 10, 20, 30, 46],
  );
  assert.equal(run(25).error, 'UnsupportedTableCellSqueezeWidth');
  assert.equal(run(40, [{ ...picture, anchorUnit: 1 }]), null);
  assert.equal(run(40, [picture, picture]), null);
});

test('only a complete end-of-cell line suggests the remaining natural width', () => {
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 7,
    tableNode: 69,
    listNode: 87,
    width: 100,
    text: 'B0',
    startUnit: 0,
    endUnit: 2,
    boundaries: [
      { x: 0, unit: 0 },
      { x: 10, unit: 1 },
      { x: 20, unit: 2 },
    ],
  };
  const caret = { selector: { section: 0, paragraph: 8 }, unit: 2, expected_text: 'B0' };
  const room = cellEndPictureSpace({ rows: [row] }, caret);
  assert.deepEqual(room, { tableNode: 69, listNode: 87, suggested: 6000, maximum: 6749 });
  assert.equal(cellEndPictureSpace({ rows: [row, row] }, caret), undefined);
  assert.equal(cellEndPictureSpace({ rows: [{ ...row, pageClip: {} }] }, caret), undefined);
  assert.equal(cellEndPictureSpace({ rows: [row] }, { ...caret, unit: 1 }), undefined);
});

test('HWPX pictures on separate lines both stay inside their original cell', () => {
  const address = {
    section: 0,
    tableNode: 8,
    listNode: 21,
    row: 0,
    column: 0,
    rowSpan: 1,
    columnSpan: 1,
  };
  const host = { section: 0, paragraph: 1, tableCell: address, text: '첫 행\ufffc\ufffc' };
  const cell = {
    ...address,
    paragraphs: [1],
    sourceMargin: { has_margin: true, margin: [0, 0, 0, 0] },
  };
  const anchor = { section: 0, tableNode: 8, hostParagraph: 0, anchorUnit: 0 };
  const pictures = [3, 4].map((anchorUnit, i) => ({
    section: 0,
    pictureNode: 24 + i,
    paragraph: 1,
    anchorUnit,
    owner: { paragraph: 1, anchorNode: 24 + i, anchorUnit },
    state: 'located',
    flow: { textWrap: 0 },
    geometry: { width: i ? 4800 : 1200, height: 900, treatAsCharacter: true },
    transform: { identity: true },
  }));
  const content = { format: 'hwpx', pictures, tables: [{ ...anchor, cells: [cell] }] };
  const resolve = (p) =>
    hwpxInlineCellOwner(content, p, { find: () => ({ first: host, count: 1 }) });
  const rows = [0, 4].map((startUnit, i) => ({
    ...address,
    kind: 'text',
    paragraph: 1,
    pageOrdinal: 0,
    startUnit,
    endUnit: 4 + i,
    text: host.text.slice(startUnit, 4 + i),
  }));
  const box = { ...address, pageOrdinal: 0, x: 0, y: 0, width: 160, height: 50 };
  const layout = { boxes: [box], rows, tableAnchors: [anchor] };
  const ink = new Map();
  const check = (i, width) => {
    const pic = pictures[i];
    const owner = resolve(pic);
    assert.ok(owner?.inline);
    return verifyInlineCellPicture(
      owner,
      pic,
      layout,
      { ordinal: 0 },
      rows[i],
      { x: i ? 0 : 18, y: i * 20, width, height: 12 },
      ink,
    );
  };
  assert.ok(check(0, 16));
  pictures[1].geometry.width = 13200;
  assert.equal(check(1, 176), false);
  pictures[1].geometry.width = 4800;
  assert.ok(check(1, 64));
  assert.equal(check(1, 64), false);
  assert.deepEqual(
    rows.map((r) => ink.get(r).markerUnits),
    [1, 1],
  );
  const bounds = ink.get(rows[0]);
  assert.equal(bounds.pictures.length, 2);
  assert.doesNotThrow(() => assertPrintTextboxShade(bounds, '#FFFFFF', 0, 0, 18, 12));
  for (const [x, y] of [
    [17, 0],
    [60, 20],
  ]) {
    assert.throws(
      () => assertPrintTextboxShade(bounds, '#FFFFFF', x, y, 6, 12),
      /PrintCellPictureTextOverlap/,
    );
  }
  for (const bad of [
    { anchorUnit: 3 },
    { pictureNode: 24 },
    { owner: pictures[0].owner },
    { state: 'unsupported_anchor' },
    { transform: { identity: false } },
  ]) {
    content.pictures = [pictures[0], { ...pictures[1], ...bad }];
    assert.throws(() => resolve(pictures[0]), /PrintPicturePaintIncomplete/);
  }
});

test('pictures at the same unit in adjacent paragraphs share one cell and separate rows', () => {
  const binding = { section: 0, tableNode: 8, listNode: 21 };
  const address = { ...binding, row: 1, column: 0, rowSpan: 1, columnSpan: 1 };
  const paragraphs = [5, 6].map((paragraph) => ({
    section: 0,
    paragraph,
    tableCell: address,
    text: 'xyz\ufffc',
  }));
  const cell = {
    ...address,
    paragraphs: [5, 6],
    sourceLineWrap: 0,
    sourceMargin: { has_margin: true, margin: [0, 0, 0, 0] },
  };
  const anchor = { section: 0, tableNode: 8, hostParagraph: 0, anchorUnit: 0 };
  const pictures = paragraphs.map(({ paragraph }, i) => ({
    section: 0,
    paragraph,
    pictureNode: 36 + i,
    anchorUnit: 3,
    state: 'located',
    owner: { anchorNode: 36 + i, paragraph, anchorUnit: 3 },
    flow: { textWrap: 0 },
    geometry: { width: 1200, height: 900, treatAsCharacter: true },
    transform: { identity: true },
  }));
  const content = { format: 'hwpx', paragraphs, pictures, tables: [{ ...anchor, cells: [cell] }] };
  const hosts = { find: (_, p) => ({ first: paragraphs[p - 5], count: 1 }) };
  const rows = paragraphs.map(({ paragraph, text }) => ({
    ...binding,
    paragraph,
    text,
    kind: 'text',
    startUnit: 0,
    endUnit: 4,
    pageOrdinal: 0,
  }));
  const layout = {
    boxes: [{ ...binding, x: 0, y: 0, width: 100, height: 50, pageOrdinal: 0 }],
    rows,
    tableAnchors: [anchor],
  };
  const ink = new Map();
  const runs = new Map();
  function add(i, y, row = rows[i], height = 12) {
    const owner = hwpxInlineCellOwner(content, pictures[i], hosts, runs);
    return verifyInlineCellPicture(
      owner,
      pictures[i],
      layout,
      { ordinal: 0 },
      row,
      { x: 20, y, width: 16, height },
      ink,
    );
  }
  assert.ok(add(1, 20));
  assert.equal(add(0, 0, rows[1]), false);
  assert.equal(add(0, 14), false);
  assert.ok(add(0, 0));
  assert.equal(add(1, 20), false);
  assert.deepEqual(
    rows.map((row) => ink.get(row).markerUnits),
    [1, 1],
  );
  assert.equal(ink.get(rows[0]).pictures.length, 2);
  assert.throws(
    () => assertPrintTextboxShade(ink.get(rows[1]), '#ffffff', 24, 0, 5, 10),
    /PrintCellPictureTextOverlap/,
  );
  // A full-height first image and the next row can reach the same edge
  // from independently rounded origins. Source order need not be visit order.
  layout.boxes[0].height = 240;
  pictures[0].geometry.height = 3201;
  const y = 156.85333333333332;
  const next = 199.5333333333333;
  const step = y + 42.68 - next;
  assert.equal(step, 2 ** -45);
  for (const first of [0, 1]) {
    for (const offset of [0, step, 1 / 75]) {
      ink.clear();
      const place = (i) => (i === 0 ? add(0, y, rows[0], 42.68) : add(1, next - offset));
      assert.ok(place(first));
      assert.equal(place(1 - first), offset === 0);
      assert.equal(ink.get(rows[0]).pictures.length, offset === 0 ? 2 : 1);
    }
  }
  pictures[0].geometry.height = 900;
  for (const bad of [
    { pictureNode: 36, owner: { ...pictures[1].owner, anchorNode: 36 } },
    { owner: pictures[0].owner },
    { state: 'unsupported_anchor' },
    { transform: { identity: false } },
  ]) {
    content.pictures = [pictures[0], { ...pictures[1], ...bad }];
    assert.throws(
      () => hwpxInlineCellOwner(content, pictures[0], hosts),
      /PrintPicturePaintIncomplete/,
    );
  }
});

test('squeeze preserves all trailing widths in source order and budgets the next picture separately', () => {
  const paragraph = {
    section: 0,
    paragraph: 7,
    text: 'ABC\ufffc\ufffc',
    paragraphShape: { spacingFormat: 'hwpx' },
  };
  const pics = [16, 28].map((w, i) => ({
    section: 0,
    paragraph: 7,
    anchorUnit: 3 + i,
    pictureNode: 91 + i,
    state: 'located',
    geometry: {
      width: w * 75,
      height: 900,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: true,
    },
    transform: { identity: true },
    crop: { clip: [0, w * 75, 0, 900] },
  }));
  const run = (width, images = [...pics].reverse(), text = paragraph.text) =>
    measureCellSqueezeFlow(
      [{ ...paragraph, text }],
      width,
      (_text, _p, i) => [10, 10, 10, 16, 28][i],
      12,
      true,
      images,
    );
  const [row] = run(68).rows;
  assert.deepEqual(
    row.boundaries.map((b) => b.x),
    [0, 7, 14, 24, 40, 68],
  );
  assert.equal(run(54).error, 'UnsupportedTableCellSqueezeWidth');
  assert.equal(run(80, [pics[1], pics[1]]), null);
  assert.equal(run(80, [pics[0], { ...pics[1], captionPartial: true }]), null);
  assert.equal(run(80, pics, 'AB\ufffcC\ufffc'), null);
  const [natural] = run(100).rows;
  assert.deepEqual(
    natural.boundaries.map((b) => b.x),
    [0, 10, 20, 30, 46, 74],
  );
  const space = (r) =>
    cellEndPictureSpace(
      { rows: [{ ...r, tableNode: 69, listNode: 87 }] },
      { selector: { section: 0, paragraph: 8 }, unit: 5, expected_text: r.text },
    );
  assert.deepEqual(space(natural), { tableNode: 69, listNode: 87, maximum: 3449, suggested: 1950 });
  assert.deepEqual(space(row), { tableNode: 69, listNode: 87, maximum: 1049, suggested: 524 });
  assert.equal(space({ ...natural, text: 'AB\ufffcC\ufffc' }), undefined);
  assert.equal(space({ ...natural, boundaries: natural.boundaries.slice(0, -1) }), undefined);
});

test('a shaded space on the next line can touch an inline cell picture after rounding', () => {
  // The row origin accumulates from the cell, the bitmap bottom from its anchor.
  const bottom = 156.85333333333332 + 42.68;
  const top = 199.5333333333333;
  const step = bottom - top;
  assert.equal(step, 2 ** -45);
  const picture = [95.58666666666667, 156.85333333333332, 255.58666666666667, bottom];
  const frame = { x: 95, y: 133, width: 161, height: 112 };
  const bounds = { key: '0:20', frame, pictures: [picture] };
  const shade = (y, b = bounds) =>
    assertPrintTextboxShade(b, '#ffffff', picture[0], y, 3.91790771484375, 44 / 3);
  assert.doesNotThrow(() => shade(bottom));
  assert.doesNotThrow(() => shade(top));
  for (const y of [top - step, bottom - 1 / 75, 170])
    assert.throws(() => shade(y), /PrintCellPictureTextOverlap:0:20/);
  assert.throws(
    () => shade(top, { key: bounds.key, frame, excluded: picture }),
    /PrintCellPictureTextOverlap:0:20/,
  );
  const peer = [96, 212, 100, 220];
  assert.throws(
    () => shade(top, { ...bounds, pictures: [picture, peer] }),
    /PrintCellPictureTextOverlap:0:20/,
  );
  const metrics = {
    actualBoundingBoxLeft: 0,
    actualBoundingBoxRight: 3,
    actualBoundingBoxAscent: 0,
    actualBoundingBoxDescent: 10,
  };
  const glyph = { metrics, horizontalScale: 1, calibration: 1 };
  assert.throws(
    () => assertPrintTextboxGlyph(bounds, glyph, picture[0], top),
    /PrintCellPictureTextOverlap:0:20/,
  );
});

test('only the trailing ASCII space shade stops at an inline picture row edge', () => {
  const row = { startUnit: 3, text: '\ufffc   ', width: 160 };
  const suffix = trailingSpaceStart(row.text, row.startUnit);
  assert.equal(suffix, 4);
  const start = Object.freeze({ unit: 4, x: 160 });
  const end = Object.freeze({ unit: 5, x: 166 });
  assert.equal(inlineCellShadeWidth(row, suffix, start, end), null);
  assert.equal(inlineCellShadeWidth(row, suffix, end, { unit: 6, x: 172 }), null);
  assert.equal(inlineCellShadeWidth(row, suffix, { ...start, x: 158 }, end), 2);
  assert.equal(inlineCellShadeWidth(row, suffix, { ...start, x: 149 }, { ...end, x: 155 }), 6);
  assert.equal(inlineCellShadeWidth(row, Infinity, start, end), 6);
  for (const text of ['\ufffc 글', '\ufffc\u00a0', '\ufffc\t', '\ufffc글']) {
    const at = trailingSpaceStart(text, row.startUnit);
    assert.equal(inlineCellShadeWidth({ ...row, text }, at, start, end), 6);
  }
  assert.equal(end.x - start.x, 6);
});

test('one HWPX cell picture after a line break checks fallback ink on the preceding line', () => {
  const address = {
    section: 0,
    tableNode: 8,
    listNode: 21,
    row: 1,
    column: 0,
    rowSpan: 1,
    columnSpan: 1,
  };
  const host = { section: 0, paragraph: 5, tableCell: address, text: '첫😀\n나\ufffc' };
  const cell = {
    ...address,
    paragraphs: [5],
    sourceMargin: { has_margin: true, margin: [0, 0, 0, 0] },
  };
  const anchor = { section: 0, tableNode: 8, hostParagraph: 0, anchorUnit: 0 };
  const picture = {
    section: 0,
    pictureNode: 36,
    paragraph: 5,
    anchorUnit: 5,
    state: 'located',
    owner: { anchorNode: 36, paragraph: 5, anchorUnit: 5 },
    geometry: {
      width: 1200,
      height: 900,
      treatAsCharacter: true,
      widthRelative: 4,
      heightRelative: 2,
    },
    transform: { identity: true },
    crop: { clip: [0, 1200, 0, 900] },
  };
  const content = {
    format: 'hwpx',
    paragraphs: [host],
    tables: [{ ...anchor, cells: [cell] }],
    pictures: [picture],
  };
  const sheet = { section: 0, ordinal: 0, x: 0, y: 0, width: 500, height: 300 };
  const box = { ...address, pageOrdinal: 0, x: 20, y: 30, width: 160, height: 75 };
  const rows = [0, 4].map((startUnit, i) => ({
    ...address,
    kind: 'text',
    paragraph: 5,
    pageOrdinal: 0,
    startUnit,
    endUnit: i ? 6 : 4,
    text: host.text.slice(startUnit, i ? 6 : 4),
    x: 20,
    y: 30 + i * 34,
    textTop: 0,
    textHeight: 21,
    height: 34,
    boundaries: i
      ? [
          { unit: 4, x: 0 },
          { unit: 5, x: 12 },
          { unit: 6, x: 28 },
        ]
      : [
          { unit: 0, x: 0 },
          { unit: 1, x: 12 },
          { unit: 3, x: 33 },
          { unit: 4, x: 33 },
        ],
  }));
  const ink = new Map();
  verifyPrintPicturePages(
    content,
    [sheet],
    [{ behind: [], front: [] }],
    { boxes: [box], rows, tableAnchors: [anchor] },
    () => ({ width: 16, height: 12 }),
    undefined,
    undefined,
    [ink],
  );
  assert.deepEqual(
    rows.map((r) => ink.get(r)?.markerUnits),
    [0, 1],
  );
  const bounds = ink.get(rows[0]);
  assert.equal(bounds.frame, box);
  assert.equal(bounds.pictures, ink.get(rows[1]).pictures);
  const metrics = {
    actualBoundingBoxLeft: 1,
    actualBoundingBoxRight: 20,
    actualBoundingBoxAscent: 3.96875,
    actualBoundingBoxDescent: 17.03125,
  };
  const glyph = { metrics, horizontalScale: 1, calibration: 1 };
  const top = rows[0].y;
  assert.throws(
    () => assertPrintTextboxGlyph(bounds, glyph, 32, top),
    /PrintTextboxGlyphOutsideFrame/,
  );
  assertPrintTextboxGlyph(
    bounds,
    glyph,
    32,
    top + cellGlyphTopOffset(metrics, rows[0].textHeight, 14),
  );
  assert.throws(
    () => assertPrintTextboxGlyph(bounds, glyph, 32, rows[1].y),
    /PrintCellPictureTextOverlap/,
  );
});
