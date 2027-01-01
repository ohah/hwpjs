// 칸 안 그림이 문단 위 간격의 위에서 시작하는지 봅니다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { effectiveCellPictureAlignments } from '../../web/preview/cell-picture-effective-alignment.mjs';
import { floatingTableInlinePictures } from '../../web/preview/floating-table-inline-pictures.mjs';
import { paragraphPictureFlow } from '../../web/preview/paragraph-picture-flow.mjs';
import { previewPictureLayers } from '../../web/preview/picture-layers.mjs';
import { printCellPictureClip } from '../../web/preview/row-transform-paint.mjs';
import { unrestrictedCellPictureReferences } from '../../web/preview/unrestricted-cell-picture-reference.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, String(actual));

test('a picture in a cell starts above the space of its paragraph', () => {
  // 156513948.hwpx: a picture 13657 high in a paragraph with 300 above it makes a cell of 13657.
  const place = (tableCell) => {
    const paragraph = {
        section: 0,
        paragraph: 1,
        text: '\ufffc',
        paragraphShape: { spacingFormat: 'hwpx', before: 600, alignment: 0 },
        ...(tableCell ? { tableCell } : {}),
      },
      picture = {
        section: 0,
        paragraph: 1,
        pictureNode: 5,
        anchorUnit: 0,
        state: 'located',
        geometry: {
          width: 7500,
          height: 13657,
          widthRelative: 4,
          heightRelative: 2,
          treatAsCharacter: false,
          horizontalOffset: 0,
          verticalOffset: 0,
        },
        position: { flags: [false, true, false, false], relations: [2, 3, 0, 0] },
        flow: { textWrap: 1, textFlow: 0, zOrder: 1, outsideMargins: [0, 0, 0, 0] },
        crop: { clip: [0, 7500, 0, 13657], imageDimensions: [7500, 13657] },
        transform: { flip: [false, false], angle: 0, identity: true },
      };
    const flow = paragraphPictureFlow(
      { pictures: [picture] },
      paragraph,
      300,
      0,
      () => ({ width: 0, height: 16 }),
      10,
      [],
      tableCell ? { cell: tableCell, references: {} } : null,
    );
    assert.equal(flow.pictures.length, 1);
    return flow.pictures[0].rectangle.y;
  };
  near(place({ tableNode: 2, listNode: 3 }), 0);
  near(place(undefined), 4);
});

function cellPictures() {
  const tableCell = { tableNode: 2, listNode: 3 };
  const paragraph = {
    section: 0,
    paragraph: 1,
    text: '\ufffc'.repeat(3),
    tableCell,
    paragraphShape: { spacingFormat: 'hwpx', alignment: 0 },
  };
  const pictures = [0, 1, 2].map((anchorUnit) => ({
    section: 0,
    paragraph: 1,
    pictureNode: 5 + anchorUnit,
    anchorUnit,
    state: 'located',
    geometry: {
      width: 7500,
      height: 7500 - 750 * anchorUnit,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: false,
      horizontalOffset: 750 * anchorUnit,
      verticalOffset: anchorUnit ? 0xfffffd12 : 0,
    },
    position: { flags: [false, true, false, false], relations: [2, 3, 0, 0] },
    flow: { textWrap: 0, textFlow: 0, zOrder: 5 - anchorUnit, outsideMargins: [0, 0, 0, 0] },
    crop: { clip: [0, 7500, 0, 7500], imageDimensions: [7500, 7500] },
    transform: { flip: [false, false], angle: 0, identity: true },
  }));
  const content = { paragraphs: [paragraph], pictures };
  const layout = () =>
    paragraphPictureFlow(content, paragraph, 300, 25, () => ({ width: 0, height: 16 }), 10, [], {
      cell: tableCell,
      references: {},
    });
  return { content, paragraph, pictures, layout };
}

test('a cell with overlapping square frames and overlap disabled reserves all pictures in anchor order', () => {
  const { content, layout } = cellPictures();
  const before = structuredClone(content);
  const flow = layout();
  assert.deepEqual(
    flow.pictures.map(({ pictureNode, rectangle: { x, y, width, height } }) => [
      pictureNode,
      x,
      y,
      width,
      height,
    ]),
    [
      [5, 0, 25, 100, 100],
      [6, 10, 125, 100, 90],
      [7, 20, 215, 100, 80],
    ],
  );
  assert.equal(flow.height, 270);
  assert.deepEqual(layout(), flow);
  assert.deepEqual(content, before);
});

test('keep explicit cell placement when the pictures are not a single non-overlapping group', () => {
  for (const change of [
    ({ pictures }) => (pictures[2].position.flags[2] = true),
    ({ pictures }) => (pictures[2].position.flags[3] = true),
    ({ pictures }) => (pictures[2].position.flags[3] = undefined),
    ({ pictures }) => (pictures[2].position.flags[2] = null),
    ({ pictures }) => (pictures[2].position.flags[1] = false),
    ({ pictures }) => (pictures[2].geometry.horizontalOffset = 15000),
    ({ pictures }) => (pictures[2].geometry.verticalOffset = 15000),
    ({ pictures }) => (pictures[2].flow.textWrap = 1),
    ({ pictures }) => (pictures[2].flow.outsideMargins[0] = 120),
    ({ pictures }) => (pictures[2].pictureNode = 5),
    ({ pictures }) => (pictures[2].anchorUnit = 1),
    ({ paragraph }) => (paragraph.text += '가'),
    ({ content }) => content.paragraphs.push({ text: '글' }),
  ]) {
    const sample = cellPictures();
    change(sample);
    assert.equal(sample.layout().pictures[1].rectangle.y, 15, String(change));
  }
});

test('every continued picture paints on its own page using the original mark in the same cell', () => {
  const { content, layout, paragraph } = cellPictures();
  // HWP5 records omit holdAnchor. They still carry flowWithText and allowOverlap.
  for (const picture of content.pictures) picture.position.flags[3] = null;
  const flow = layout();
  assert.equal(flow.height, 270);
  const { tableCell } = paragraph;
  const split = {
    rows: flow.rows.map((row) => ({
      ...row,
      kind: 'text',
      section: 0,
      paragraph: 1,
      ...tableCell,
      pageOrdinal: 2,
      columnOrdinal: 0,
    })),
    flowPictures: flow.pictures.map((p, i) => ({ ...p, pageOrdinal: i + 2, columnOrdinal: 0 })),
    boxes: flow.pictures.map(({ rectangle }, i) => ({
      ...rectangle,
      ...tableCell,
      section: 0,
      pageOrdinal: i + 2,
      columnOrdinal: 0,
      continuesBefore: i > 0,
      continuesAfter: i < 2,
    })),
    height: 320,
  };
  const painted = (changes = {}) =>
    previewPictureLayers(content, { ...split, ...changes }, 300)
      .front.map((p) => [p.picture.pictureNode, p.pageOrdinal])
      .sort();
  assert.deepEqual(painted(), [
    [5, 2],
    [6, 3],
    [7, 4],
  ]);
  assert.deepEqual(painted({ rows: [] }), []);
  assert.deepEqual(painted({ rows: split.rows.map((r) => ({ ...r, endUnit: 2 })) }), [
    [5, 2],
    [6, 3],
  ]);
  assert.deepEqual(painted({ boxes: split.boxes.slice(0, 2) }), [
    [5, 2],
    [6, 3],
  ]);
  assert.deepEqual(painted({ boxes: split.boxes.map((b) => ({ ...b, listNode: 9 })) }), [[5, 2]]);
  assert.deepEqual(
    painted({ flowPictures: split.flowPictures.map((p) => ({ ...p, stackedInCell: false })) }),
    [[5, 2]],
  );
});

test('표 안의 단 설정은 바로 뒤에 있는 그림 밑에 빈 줄을 만들지 않는다', () => {
  const { content, paragraph, pictures, layout } = cellPictures();
  paragraph.text = '\ufffc\ufffc';
  paragraph.paragraphShape.spacingFormat = 'hwp5';
  pictures.length = 1;
  const [picture] = pictures;
  picture.position.flags[3] = null;
  picture.anchorUnit = 1;
  picture.geometry.width = 22500;
  picture.crop = { clip: [0, 22500, 0, 7500], imageDimensions: [22500, 7500] };
  const column = { kind: 'column', control_node: 9, paragraph: 1, unit: 0 };
  paragraph.structuralAnchors = [column];
  const before = structuredClone(content);
  const flow = layout();
  assert.equal(flow.height, 100);
  assert.equal(flow.rows[0].y, 25);
  assert.equal(flow.pictures[0].anchorUnit, 1);
  assert.equal(flow.rows[0].text, paragraph.text);
  assert.deepEqual(content, before);
  for (const anchors of [
    [],
    [{ ...column, unit: 1 }],
    [{ ...column, paragraph: 0 }],
    [{ ...column, kind: 'section' }],
    [column, column],
  ]) {
    paragraph.structuralAnchors = anchors;
    assert.ok(layout().height > 100, JSON.stringify(anchors));
  }
});

test('한 셀의 단독 어울림 그림이 다른 부동 표 옆의 본문을 막지 않는다', () => {
  const { content, paragraph, pictures } = cellPictures();
  const picture = pictures[0];
  picture.owner = { paragraph: 1, anchorUnit: 0, anchorNode: picture.pictureNode };
  paragraph.text = '\ufffc';
  content.pictures = [picture];
  const cell = { listNode: 3, paragraphs: [1] };
  const side = {
    section: 0,
    tableNode: 4,
    cells: [],
    sourceGeometry: { text_wrap: 0, flow_with_text: true, geometry: { treat_as_character: false } },
  };
  content.tables = [{ section: 0, tableNode: 2, cells: [cell] }, side];
  const prepare = () => floatingTableInlinePictures(content, () => ({ width: 0, height: 16 }));
  for (const hold of [null, false]) {
    picture.position.flags[3] = hold;
    const prepared = prepare();
    assert.equal(prepared.state, 'prepared');
    assert.deepEqual(prepared.floating, [picture]);
  }
  const reject = (target, key, value) => {
    const before = target[key];
    target[key] = value;
    assert.equal(prepare().state, 'unavailable');
    target[key] = before;
  };
  reject(paragraph, 'text', '\ufffc글');
  reject(picture, 'anchorUnit', 1);
  reject(picture.owner, 'paragraph', 2);
  reject(picture.owner, 'anchorUnit', 1);
  reject(cell, 'paragraphs', [1, 2]);
  reject(side.sourceGeometry, 'text_wrap', 1);
  reject(side.sourceGeometry, 'flow_with_text', false);
  reject(side.sourceGeometry.geometry, 'treat_as_character', true);
  reject(picture.flow, 'textFlow', 1);
  reject(picture.flow, 'outsideMargins', [0, 5, 0, 0]);
  reject(picture.position, 'flags', [false, true, true, false]);
  reject(picture.position, 'relations', [2, 2, 0, 0]);
  reject(content, 'pictures', [
    picture,
    {
      ...picture,
      pictureNode: 15,
      owner: { ...picture.owner, anchorNode: 15 },
    },
  ]);
});

test('HWP5의 구역·단 표식 뒤 인라인 표는 셀 그림의 원래 소유자를 바꾸지 않고 본문에 자리를 둔다', () => {
  const { paragraph, pictures } = cellPictures();
  const [picture] = pictures;
  picture.position = { flags: [false, false, false, null], relations: [2, 2, 0, 0] };
  picture.flow.textWrap = 1;
  picture.owner = { anchorNode: picture.pictureNode, paragraph: 1, anchorUnit: 0 };
  paragraph.text = '\ufffc';
  const host = {
    section: 0,
    paragraph: 0,
    text: '\ufffc'.repeat(3),
    structuralAnchors: [
      { kind: 'section', control_node: 6, paragraph: 0, unit: 0 },
      { kind: 'column', control_node: 7, paragraph: 0, unit: 1 },
    ],
  };
  const table = {
    section: 0,
    tableNode: 2,
    hostParagraph: 0,
    anchorUnit: 2,
    sourceGeometry: { geometry: { treat_as_character: true } },
    cells: [{ listNode: 3, paragraphs: [1] }],
  };
  const content = {
    format: 'hwp5',
    paragraphs: [host, paragraph],
    tables: [table],
    pictures: [picture],
  };
  const select = () => unrestrictedCellPictureReferences(content).references.get('0:5');
  const before = structuredClone(content);
  assert.deepEqual(select(), { ...picture, paragraph: 0, anchorUnit: 2 });
  assert.deepEqual(content, before);
  for (const change of [
    () => (host.text += '가'),
    () => host.structuralAnchors.pop(),
    () => (host.structuralAnchors[1].unit = 0),
    () => (table.anchorUnit = 0),
    () => (picture.position.flags[1] = true),
    () => (picture.position.flags[3] = true),
  ]) {
    const [savedHost, savedTable, savedPicture] = structuredClone([host, table, picture]);
    change();
    assert.equal(select(), undefined);
    Object.assign(host, savedHost);
    Object.assign(table, savedTable);
    Object.assign(picture, savedPicture);
  }
  content.format = 'hwpx';
  host.text = '\ufffc';
  host.structuralAnchors = [];
  table.anchorUnit = 0;
  assert.equal(select(), undefined);
  picture.position.flags[3] = false;
  assert.deepEqual(select(), { ...picture, paragraph: 0, anchorUnit: 0 });
});

test('셀 안에서 본문 영역을 따르는 단독 그림은 셀의 세로 정렬을 한 번만 적용한다', () => {
  for (const [cellAlign, pictureAlign] of [
    [1, 2],
    [0, 1],
  ]) {
    const {
      paragraph,
      pictures: [picture],
    } = cellPictures();
    paragraph.text = '\ufffc';
    picture.flow.textWrap = 1;
    picture.position = { flags: [false, true, false, null], relations: [2, 2, pictureAlign, 0] };
    const cell = {
      listNode: 3,
      paragraphs: [1],
      sourceVerticalAlignment: cellAlign,
      sourceLineWrap: 0,
      sourceTextDirection: 0,
    };
    const content = {
      format: 'hwp5',
      paragraphs: [paragraph],
      tables: [{ section: 0, tableNode: 2, cells: [cell] }],
      pictures: [picture],
    };
    const before = structuredClone(content);
    const layout = effectiveCellPictureAlignments(content);
    assert.deepEqual(layout.pictures[0].position.relations, [2, 2, 0, 0]);
    assert.equal(layout.tables[0].cells[0], cell);
    assert.deepEqual(content, before);
    assert.equal(effectiveCellPictureAlignments(layout), layout);
    for (const change of [
      (p) => (p.format = 'hwpx'),
      (p) => (p.pictures[0].position.flags[1] = false),
      (p) => (p.pictures[0].position.flags[3] = true),
      (p) => (p.pictures[0].geometry.verticalOffset = 100),
      (p) => (p.paragraphs[0].text += '가'),
      (p) => p.pictures.push(picture),
      (p) => (p.tables[0].cells[0].sourceVerticalAlignment = null),
    ]) {
      const other = structuredClone(content);
      change(other);
      assert.equal(effectiveCellPictureAlignments(other), other);
    }
    content.format = 'hwpx';
    picture.position.flags[3] = false;
    assert.deepEqual(
      effectiveCellPictureAlignments(content).pictures[0].position.relations,
      [2, 2, 0, 0],
    );
  }
});

test('인쇄할 때 셀 그림을 자르는 양쪽 끝은 같은 물리 픽셀 경계를 공유한다', () => {
  const clip = Object.freeze({ x: 10.25, y: 105.25, width: 20.625, height: 7.125 });
  const matrix = { a: 2, d: 4, b: 0, c: 0, e: -3.25, f: 0.5 };
  const left = printCellPictureClip(clip, 100, matrix);
  const right = printCellPictureClip({ ...clip, x: clip.x + clip.width }, 100, matrix);
  assert.deepEqual(left, { x: 10.125, y: 105.375, width: 21, height: 7 });
  assert.equal(left.x + left.width, right.x);
  for (const transform of [
    undefined,
    { ...matrix, a: 0 },
    { ...matrix, b: 1 },
    { ...matrix, f: NaN },
  ])
    assert.equal(printCellPictureClip(clip, 100, transform), clip);
  const thin = { ...clip, width: 0.01 };
  assert.equal(printCellPictureClip(thin, 100, matrix), thin);
});
