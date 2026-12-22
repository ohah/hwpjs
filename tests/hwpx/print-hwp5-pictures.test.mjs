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

test('HWP5 resized inline picture print accepts only the stored display size and axis scales', () => {
  const build = (width = 3333, height = 1777) => {
    const { content, picture, page } = pictureScene();
    picture.geometry = {
      treatAsCharacter: true,
      width,
      height,
      widthRelative: 4,
      heightRelative: 2,
      horizontalOffset: 0,
      verticalOffset: 0,
    };
    picture.flow = { textWrap: 0, outsideMargins: [0, 0, 0, 0] };
    picture.transform = {
      identity: false,
      angle: 0,
      flip: [false, false],
      reverse: null,
      reverseApplicable: false,
      unknownMatrixNodes: 0,
      unknownComponentAttributes: 0,
    };
    // The stored scale is a rounded double, so a corner can miss an integer.
    const right = width * (1 - 4 * Number.EPSILON);
    picture.renderingCorners = [
      [0, 0],
      [right, 0],
      [right, height],
      [0, height],
    ];
    const component = content.hwp5Drawings[0].source;
    Object.assign(component, {
      flags: 0x000a0315,
      component_attributes: 0,
      rotation_angle: 0,
      matrix_pairs: 1,
      component_offset_x: 0,
      component_offset_y: 0,
      original_width: 4800,
      original_height: 2400,
      width,
      height,
      current_width: width,
      current_height: height,
    });
    const raw = content.hwp5Pictures[0].source;
    raw.points = [
      [0, 0],
      [4800, 0],
      [4800, 2400],
      [0, 2400],
    ];
    content.paragraphs = [{ section: 0, paragraph: 0, text: 'ab\ufffc' }];
    return { content, picture, page, component, raw };
  };
  for (const size of [
    [3333, 1777],
    [4799, 2401],
    [1, 1],
  ])
    assert.equal(printHwp5PictureSources(build(...size).content).size, 1);

  for (const change of [
    ({ component }) => component.width--,
    ({ component }) => component.current_width--,
    ({ component }) => component.current_height++,
    ({ component }) => (component.original_width = 0),
    ({ component }) => component.original_height++,
    ({ component }) => (component.flags = 0x042a6311),
    ({ component }) => (component.component_attributes = 1),
    ({ component }) => (component.rotation_angle = 1),
    ({ component }) => (component.matrix_pairs = 2),
    ({ component }) => (component.component_offset_x = 1),
    ({ raw }) => (raw.points[2] = [4800, 2399]),
    ({ raw }) => raw.points.pop(),
    ({ picture }) => (picture.renderingCorners[1] = [3334, 0]),
    ({ picture }) => [1, 2].forEach((i) => (picture.renderingCorners[i][0] = 3334)),
    ({ picture }) => [2, 3].forEach((i) => (picture.renderingCorners[i][1] = 1777.000001)),
    ({ picture }) => picture.renderingCorners.forEach((point) => point[0]++),
    ({ picture }) => (picture.transform.angle = 90),
    ({ picture }) => (picture.transform.flip = [true, false]),
    ({ picture }) => (picture.transform.reverse = true),
    ({ picture }) => (picture.transform.unknownMatrixNodes = 1),
    ({ picture }) => (picture.transform.unknownComponentAttributes = 1),
    ({ picture }) => (picture.flow.textWrap = 1),
    ({ picture }) => (picture.geometry.horizontalOffset = 1),
  ]) {
    const scene = build();
    change(scene);
    assert.throws(
      () => printHwp5PictureSources(scene.content),
      /PrintObjectCoverageUnverified:hwp5Pictures/,
      change.toString(),
    );
  }

  const { content, page } = build();
  const width = (3333 * 96) / 7200;
  const height = (1777 * 96) / 7200;
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 0,
    pageOrdinal: 0,
    startUnit: 0,
    endUnit: 3,
    text: 'ab\ufffc',
    x: 25,
    y: 30,
    width: 60,
    height: 40,
    textHeight: 40,
    textTop: 0,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 2 },
      { unit: 2, x: 4 },
    ],
  };
  const verify = (advance) => {
    row.boundaries[3] = { unit: 3, x: 4 + advance };
    return verifyPrintPicturePages(
      content,
      [page],
      [{ behind: [], front: [] }],
      { rows: [row] },
      () => ({ width: 8, height: 10 }),
    );
  };
  const placedWidth = (3333 * (1 - 4 * Number.EPSILON) * 96) / 7200;
  const { rectangle } = verify(placedWidth)[0].get('0:0:2').placement;
  assert.ok(Math.abs(rectangle.width - width) < 1e-9);
  assert.equal(rectangle.height, height);
  assert.throws(() => verify(placedWidth + 1), /PrintPicturePaintIncomplete:0:14/);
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

for (const format of ['hwp5', 'hwpx']) {
  test(format + ' inline cell picture requires its own complete physical row and inner box', () => {
    const { content, picture, page } = pictureScene();
    content.format = format;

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
    const address = { tableNode: 7, listNode: 8, row: 0, column: 0, rowSpan: 1, columnSpan: 1 };
    const table = { section: 0, tableNode: 7, hostParagraph: 1, anchorUnit: 0 };
    const cell = {
      ...address,
      paragraphs: [0],
      sourceMargin: { has_margin: true, margin: [0, 75, 0, 0] },
    };
    content.tables = [{ ...table, cells: [cell] }];
    content.paragraphs = [
      { section: 0, paragraph: 0, text: 'ab\ufffc', tableCell: address },
      { section: 0, paragraph: 1, text: '\ufffc' },
    ];
    content.currentParagraphFlows = [
      { section: 0, paragraph: 0, host: 'table_cell', top_level: false, list_node: 8 },
      { section: 0, paragraph: 1, host: 'body', top_level: true },
    ];
    const [root] = content.hwp5Drawings;
    const [flow] = content.currentParagraphFlows;
    if (format === 'hwp5') {
      Object.assign(root.source, {
        flags: 0x000a0315,
        component_attributes: 0,
        component_node: 14,
        control_node: 13,
        paragraph_node: 9,
        width: 3000,
        height: 3750,
        offset_x: 0,
        offset_y: 0,
      });
      root.anchor = {
        control_node: 13,
        component_node: 14,
        paragraph: 0,
        source_unit: 2,
        current_unit: 2,
      };
      Object.assign(flow, { generated: false, source_node: 9, template_node: 9, parent_node: 6 });
      content.tables[0].anchorSource = { control_node: 6, table_record_node: 7, paragraph: 1 };
      cell.layoutSource = { table_record_node: 7, list_node: 8 };
      content.paragraphs[0].currentReference = { section: 0, kind: 'original', id: '9' };
      content.paragraphs[0].sourceOffsets = [
        { at: 0, source: 0 },
        { at: 3, source: 10 },
      ];
      Object.assign(picture.source, {
        component_node: 14,
        picture_node: 15,
        owner_node: 13,
        crop: [0, 0, 80, 100],
      });
      content.hwp5Pictures[0].source = structuredClone(picture.source);
    }
    const box = { ...address, section: 0, pageOrdinal: 0, x: 25, y: 30, width: 45, height: 50 };
    const row = {
      ...box,
      kind: 'text',
      paragraph: 0,
      startUnit: 0,
      endUnit: 3,
      text: 'ab\ufffc',
      boundaries: [
        { unit: 0, x: 0 },
        { unit: 1, x: 2 },
        { unit: 2, x: 4 },
        { unit: 3, x: 44 },
      ],
      textHeight: 50,
      textTop: 0,
    };
    const layout = { rows: [row], boxes: [box], tableAnchors: [table] };
    const bitmap = { width: 8, height: 10 };
    const verify = () =>
      verifyPrintPicturePages(content, [page], [{ behind: [], front: [] }], layout, () => bitmap);
    const receipt = verify()[0].get('0:0:2');
    assert.equal(receipt.row, row);
    assert.equal(receipt.bitmap, bitmap);
    assert.deepEqual(receipt.placement.rectangle, { x: 29, y: 30, width: 40, height: 50 });
    const rejects = () =>
      assert.throws(
        verify,
        /PrintPicturePaintIncomplete:0:14|PrintObjectCoverageUnverified:hwp5Pictures/,
      );
    if (format === 'hwp5') {
      // Keep display dimensions independent of the four subpixel source edges.
      const original = structuredClone(picture);
      const bind = (left, top, right, bottom) => {
        picture.source.crop = [left, top, right, bottom];
        content.hwp5Pictures[0].source = structuredClone(picture.source);
        picture.crop.clip = [left, right, top, bottom];
      };
      const tail = {
        owner_node: 13,
        component_node: 14,
        picture_node: 15,
        section: 0,
        effects_flags: 0,
        extra_bytes: 0,
        fileVersion: 0x05000300,
        layout: 'effects_only',
        image_width: null,
        image_height: null,
        image_alpha: null,
      };
      Object.assign(picture, {
        tailSource: tail,
        tailPolicy: 'selected-tail',
        unselectedPictureTail: 0,
        paintError: null,
      });
      picture.crop.imageDimensions = [null, null];
      picture.crop.zeroSizeUnitsPerPixel = null;
      bind(37, 51, 580, 711);
      assert.deepEqual(verify()[0].get('0:0:2').placement.rectangle, receipt.placement.rectangle);
      for (const edges of [
        [-1, 0, 580, 711],
        [0, 0, 601, 750],
        [0, 0, 1, 751],
        [9, 3, 9, 4],
        [0.5, 0, 10, 10],
      ]) {
        bind(...edges);
        rejects();
      }
      bind(37, 51, 580, 711);
      picture.crop.clip[0]++;
      rejects();
      picture.crop.clip[0]--;
      tail.picture_node++;
      rejects();
      tail.picture_node--;
      Object.assign(tail, {
        fileVersion: 0x05010001,
        layout: 'with_alpha9',
        image_width: 600,
        image_height: 750,
        image_alpha: 0,
      });
      rejects();
      picture.crop.imageDimensions = [600, 750];
      assert.equal(verify()[0].get('0:0:2').bitmap, bitmap);
      tail.image_width = 675;
      picture.crop.imageDimensions[0] = 675;
      rejects();
      for (const k of Object.keys(picture)) if (!Object.hasOwn(original, k)) delete picture[k];
      Object.assign(picture, original);
      content.hwp5Pictures[0].source = structuredClone(picture.source);
    }
    box.width -= 1 / 75;
    rejects();
    box.width = 45;
    cell.sourceMargin.margin[1]++;
    rejects();
    cell.sourceMargin.margin[1]--;
    for (const changed of [
      { listNode: 9 },
      { pageOrdinal: 1 },
      { continuesAfter: true },
      { pageClip: box },
      { transform: [1, 0, 0, 1, 0, 0] },
    ]) {
      layout.boxes = [{ ...box, ...changed }];
      rejects();
    }
    layout.boxes = [box];
    layout.rows = [{ ...row, startUnit: 2, text: '\ufffc', boundaries: row.boundaries.slice(2) }];
    rejects();
    layout.rows.unshift({ ...row, endUnit: 2, text: 'ab', boundaries: row.boundaries.slice(0, 3) });
    assert.equal(verify()[0].get('0:0:2').row, layout.rows[1]);
    layout.rows[0].text = 'xy';
    rejects();
    layout.rows = [row];
    picture.owner.anchorUnit = 1;
    rejects();
    picture.owner.anchorUnit = 2;
    if (format === 'hwp5') {
      for (const [o, k] of [
        [flow, 'source_node'],
        [flow, 'parent_node'],
        [root.source, 'paragraph_node'],
        [root.anchor, 'source_unit'],
        [root.source, 'width'],
        [root.source, 'flags'],
        [picture.source.crop, 2],
      ]) {
        o[k]++;
        rejects();
        o[k]--;
      }
      const ink = new Map();
      verifyPrintPicturePages(
        content,
        [page],
        [{ behind: [], front: [] }],
        layout,
        () => bitmap,
        undefined,
        undefined,
        [ink],
      );
      assert.equal(ink.get(row).markerUnits, 1);
      const glyph = {
        metrics: {
          actualBoundingBoxLeft: 0,
          actualBoundingBoxRight: 5,
          actualBoundingBoxAscent: 0,
          actualBoundingBoxDescent: 9,
        },
        horizontalScale: 1,
        calibration: 1,
      };
      assert.throws(
        () => assertPrintTextboxGlyph(ink.get(row), glyph, 25, 30),
        /PrintCellPictureTextOverlap/,
      );
      glyph.metrics.actualBoundingBoxRight = 4;
      assertPrintTextboxGlyph(ink.get(row), glyph, 25, 30);
    }
    {
      const mergedTable = content.tables[0];
      Object.assign(mergedTable, { rows: 2, columns: 2, partial: false });
      Object.assign(address, { rowSpan: 2 });
      Object.assign(cell, { rowSpan: 2 });
      const peer = { listNode: 9, row: 0, column: 1, rowSpan: 2, columnSpan: 1, paragraphs: [2] };
      mergedTable.cells.push(peer);
      assert.equal(verify()[0].get('0:0:2').row, row);
      for (const [owner, prop, replacement] of [
        [cell, 'rowSpan', 1],
        [cell, 'columnSpan', 2],
        [address, 'rowSpan', 1],
        [peer, 'rowSpan', 1],
        [peer, 'column', 0],
        [peer, 'listNode', 8],
        [mergedTable, 'columns', 3],
        [mergedTable, 'partial', true],
        [box, 'continuesBefore', true],
        [box, 'width', 44],
      ]) {
        const previous = owner[prop];
        owner[prop] = replacement;
        rejects();
        owner[prop] = previous;
      }
    }
  });
}
