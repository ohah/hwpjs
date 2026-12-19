import { assertPrintTextboxGlyph } from '../../web/preview/print-textboxes.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  printHwp5PictureSources,
  verifyPrintPicturePages,
} from '../../web/preview/print-picture-pages.mjs';

function pictureScene() {
  const picture = {
    section: 0,
    pictureNode: 14,
    recordNode: 15,
    paragraph: 0,
    anchorUnit: 2,
    owner: { anchorNode: 14, paragraph: 0, anchorUnit: 2 },
    state: 'located',
    geometry: { treatAsCharacter: false },
    flow: { textWrap: 2 },
    transform: { identity: true },
    crop: { clip: [0, 80, 0, 100], imageDimensions: [80, 100] },
    source: { border_width: 0, border_attributes: 0 },
  };
  const content = {
    format: 'hwp5',
    pictures: [picture],
    currentParagraphFlows: [{ section: 0, paragraph: 0, host: 'body', top_level: true }],
    hwp5Drawings: [
      {
        section: 0,
        componentNode: 14,
        controlNode: 13,
        hostParagraph: 0,
        anchorUnit: 2,
        source: { kind_id: 0x24706963 },
      },
    ],
    hwp5Pictures: [{ section: 0, pictureNode: 14, recordNode: 15, source: { owner_node: 13 } }],
  };
  const page = { ordinal: 0, section: 0, x: 20, y: 20, width: 100, height: 100 };
  const item = {
    picture,
    pageOrdinal: 0,
    paintPlan: { state: 'plain' },
    x: 25,
    y: 30,
    width: 40,
    height: 50,
  };
  const rectangle = { x: item.x, y: item.y, width: item.width, height: item.height };
  item.visualBounds = rectangle;
  const layout = {
    flowPictures: [
      { section: 0, pictureNode: 14, paragraph: 0, anchorUnit: 2, pageOrdinal: 0, rectangle },
    ],
  };
  return { content, picture, page, item, layout };
}

test('HWP5 picture print binds a direct body owner and one paper-contained behind paint', () => {
  const { content, picture, page, item, layout } = pictureScene();
  assert.equal(printHwp5PictureSources(content).get('0:14'), picture);
  const verify = (behind) =>
    verifyPrintPicturePages(content, [page], [{ behind, front: [] }], layout, () => ({
      width: 8,
      height: 10,
    }));
  verify([item]);
  for (const behind of [
    [],
    [item, item],
    [{ ...item, pageOrdinal: 1 }],
    [{ ...item, x: 10 }],
    [{ ...item, transform: [1, 0, 0, 1, 9, 0] }],
  ])
    assert.throws(() => verify(behind), /PrintPicturePaintIncomplete:0:14/);
  picture.crop.clip[1]++;
  assert.throws(() => verify([item]), /PrintPicturePaintIncomplete:0:14/);
});

test('HWP5 picture print refuses missing and mismatched sources', () => {
  const { content } = pictureScene();
  assert.throws(
    () => printHwp5PictureSources({ ...content, pictures: [] }),
    /PrintObjectCoverageUnverified:hwp5Pictures/,
  );
  content.hwp5Drawings[0].controlNode++;
  assert.throws(
    () => printHwp5PictureSources(content),
    /PrintObjectCoverageUnverified:hwp5Pictures/,
  );
});

test('HWP5 front picture print requires exactly one paint in the front layer', () => {
  const { content, picture, page, item, layout } = pictureScene();
  const verify = (behind, front) =>
    verifyPrintPicturePages(content, [page], [{ behind, front }], layout, () => ({
      width: 8,
      height: 10,
    }));
  for (const wrap of [0, 1]) {
    picture.flow.textWrap = wrap;
    verify([], [item]);
    assert.throws(() => verify([item], []), /PrintPicturePaintIncomplete:0:14/);
    assert.throws(() => verify([], [item, item]), /PrintPicturePaintIncomplete:0:14/);
    assert.throws(() => verify([], []), /PrintPicturePaintIncomplete:0:14/);
  }
  picture.flow.textWrap = 4;
  assert.throws(() => verify([], [item]), /PrintObjectCoverageUnverified:hwp5Pictures/);
});

test('HWP5 inline picture print binds its full bitmap to one original anchor row', () => {
  const { content, picture, page } = pictureScene();
  picture.geometry = {
    treatAsCharacter: true,
    width: 3000,
    height: 3750,
    widthRelative: 4,
    heightRelative: 2,
    horizontalOffset: 0,
    verticalOffset: 0,
  };
  picture.flow = { textWrap: 0, outsideMargins: [0, 0, 0, 0] };
  content.paragraphs = [{ section: 0, paragraph: 0, text: 'ab\ufffc' }];
  const row = {
    kind: 'text',
    pageOrdinal: 0,
    section: 0,
    paragraph: 0,
    startUnit: 2,
    endUnit: 3,
    text: '\ufffc',
    boundaries: [
      { unit: 2, x: 0 },
      { unit: 3, x: 40 },
    ],
    x: 25,
    y: 30,
    height: 50,
    textHeight: 50,
    textTop: 0,
  };
  const bitmap = { width: 8, height: 10 };
  const verify = (rows) =>
    verifyPrintPicturePages(content, [page], [{ behind: [], front: [] }], { rows }, () => bitmap);
  const receipt = verify([row])[0].get('0:0:2');
  assert.equal(receipt.row, row);
  assert.equal(receipt.bitmap, bitmap);
  assert.deepEqual(receipt.placement.rectangle, { x: 25, y: 30, width: 40, height: 50 });
  picture.flow.textWrap = 1;
  assert.equal(verify([row])[0].get('0:0:2').row, row);
  picture.transform = {
    identity: false,
    angle: 0,
    reverse: null,
    reverseApplicable: false,
    flip: [false, false],
    unknownMatrixNodes: 0,
    unknownComponentAttributes: 0x24000000,
  };
  picture.renderingCorners = [
    [0, 0],
    [3000, 0],
    [3000, 3750],
    [0, 3750],
  ];
  assert.equal(verify([row])[0].get('0:0:2').item.paintPlan.state, 'quad');
  picture.renderingCorners[1][0] = 3001;
  picture.renderingCorners[2][0] = 3001;
  assert.throws(() => verify([row]), /PrintPicturePaintIncomplete:0:14/);
  picture.renderingCorners[1][0] = 3000;
  picture.renderingCorners[2][0] = 3000;
  for (const invalid of [
    [row, row],
    [{ ...row, pageOrdinal: 1 }],
    [{ ...row, pageClip: page }],
    [{ ...row, height: 49 }],
    [
      {
        ...row,
        boundaries: [
          { unit: 2, x: 0 },
          { unit: 3, x: 39 },
        ],
      },
    ],
  ])
    assert.throws(() => verify(invalid), /PrintPicturePaintIncomplete:0:14/);
});

function scaledPictureScene() {
  const scene = pictureScene();
  const { picture, item } = scene;
  picture.geometry = {
    width: 3000,
    height: 3750,
    widthRelative: 4,
    heightRelative: 2,
    treatAsCharacter: false,
    horizontalOffset: 0,
    verticalOffset: 0,
  };
  picture.flow.textWrap = 1;
  picture.position = { relations: [2, 2, 0, 0] };
  picture.transform = {
    identity: false,
    angle: 0,
    reverse: null,
    reverseApplicable: false,
    flip: [false, false],
    unknownMatrixNodes: 0,
    unknownComponentAttributes: 0x24000000,
  };
  picture.renderingCorners = [
    [0, 0],
    [3000, 0],
    [3000, 3750],
    [0, 3750],
  ];
  item.paintPlan = { state: 'quad', corners: picture.renderingCorners, width: 40, height: 50 };
  return scene;
}

test('HWP5 scaled picture print requires the source quad and independently placed frame', () => {
  const { content, picture, page, item, layout } = scaledPictureScene();
  content.paragraphs = [{ section: 0, paragraph: 0, text: 'ab\ufffc' }];
  layout.rows = [
    {
      kind: 'text',
      section: 0,
      paragraph: 0,
      pageOrdinal: 0,
      startUnit: 0,
      endUnit: 3,
      text: 'ab\ufffc',
      x: 25,
      y: 30,
      width: 40,
      height: 16,
      referenceBoxes: { column: { x: 25, y: 20, width: 90, height: 100 } },
    },
  ];
  const verify = (front) =>
    verifyPrintPicturePages(content, [page], [{ behind: [], front: [front] }], layout, () => ({
      width: 8,
      height: 10,
    }));
  verify(item);
  for (const altered of [
    { ...item, paintPlan: { state: 'plain' } },
    { ...item, paintOrigin: { x: item.x + 1, y: item.y } },
    {
      ...item,
      paintPlan: { ...item.paintPlan, corners: structuredClone(picture.renderingCorners) },
    },
  ])
    assert.throws(() => verify(altered), /PrintPicturePaintIncomplete:0:14/);
  const originalFrame = item.visualBounds;
  const shiftedFrame = { ...originalFrame, x: item.x + 1 };
  const rejectShift = () => {
    layout.flowPictures[0].rectangle = shiftedFrame;
    assert.throws(
      () => verify({ ...item, ...shiftedFrame, visualBounds: shiftedFrame }),
      /PrintPicturePaintIncomplete:0:14/,
    );
    layout.flowPictures[0].rectangle = originalFrame;
  };
  rejectShift();
  picture.flow.textWrap = 3;
  picture.transform = { identity: true };
  item.paintPlan = { state: 'plain' };
  verify(item);
  rejectShift();
});

test('square-wrapped cell bitmap binds shifted runs, all member rows and scaled glyph ink', () => {
  const { content, picture, page, item, layout } = scaledPictureScene();
  const cell = { tableNode: 7, listNode: 8, row: 0, column: 0, rowSpan: 1, columnSpan: 1 };
  const table = { section: 0, tableNode: 7, hostParagraph: 1, anchorUnit: 0 };
  content.tables = [
    {
      ...table,
      cells: [
        { ...cell, paragraphs: [0, 2], sourceMargin: { has_margin: true, margin: [375, 0, 0, 0] } },
      ],
    },
  ];
  content.paragraphs = [
    { section: 0, paragraph: 1, text: '\ufffc' },
    { section: 0, paragraph: 0, text: '\ufffc글', tableCell: cell },
    { section: 0, paragraph: 2, text: '두줄', tableCell: cell },
  ];
  content.currentParagraphFlows = [
    { section: 0, paragraph: 1, host: 'body', top_level: true },
    { section: 0, paragraph: 0, host: 'table_cell', top_level: false, list_node: 8 },
  ];
  for (const anchor of [picture, picture.owner, content.hwp5Drawings[0], layout.flowPictures[0]])
    anchor.anchorUnit = 0;
  picture.flow = { textWrap: 0, textFlow: 0, outsideMargins: [0, 0, 0, 0] };
  picture.position = { relations: [2, 3, 0, 0] };
  picture.transform.unknownComponentAttributes = 0x200b0000;
  layout.flowPictures[0].cell = cell;
  layout.tableAnchors = [table];
  layout.boxes = [{ ...cell, ...page, pageOrdinal: 0 }];
  const row = {
    ...cell,
    section: 0,
    pageOrdinal: 0,
    kind: 'text',
    paragraph: 0,
    startUnit: 0,
    endUnit: 2,
    text: '\ufffc글',
    x: 66,
    y: 30,
    width: 45,
    height: 10,
  };
  layout.rows = [
    row,
    { ...row, paragraph: 2, text: '두', endUnit: 1, y: 40 },
    { ...row, paragraph: 2, text: '줄', startUnit: 1, y: 50 },
  ];
  const verify = () => {
    const rows = new Map();
    verifyPrintPicturePages(
      content,
      [page],
      [{ behind: [], front: [item] }],
      layout,
      () => ({ width: 8, height: 10 }),
      undefined,
      undefined,
      [rows],
    );
    return rows;
  };
  const rows = verify();
  assert.deepEqual([...rows.keys()], layout.rows);
  const glyph = {
    horizontalScale: 1,
    calibration: 1,
    metrics: {
      actualBoundingBoxLeft: 1,
      actualBoundingBoxRight: 5,
      actualBoundingBoxAscent: 2,
      actualBoundingBoxDescent: 5,
    },
  };
  assertPrintTextboxGlyph(rows.get(row), glyph, 66, 34);
  assert.throws(
    () => assertPrintTextboxGlyph(rows.get(row), { ...glyph, calibration: 1.1 }, 66, 34),
    /PrintCellPictureTextOverlap/,
  );
  assertPrintTextboxGlyph(rows.get(row), glyph, 32, 82);
  const last = layout.rows.pop();
  assert.throws(verify, /PrintPicturePaintIncomplete/);
  layout.rows.push({ ...last, pageOrdinal: 1 });
  assert.throws(verify, /PrintPicturePaintIncomplete/);
  layout.rows[2] = last;
  content.tables[0].cells[0].sourceMargin.margin[0]++;
  assert.throws(verify, /PrintPicturePaintIncomplete/);
});
