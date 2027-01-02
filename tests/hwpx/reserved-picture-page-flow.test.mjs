import { paginateReservedBodyRows } from '../../web/preview/reserved-body-pagination.mjs';
import { columnAnchorLines } from '../../web/preview/column-anchor-lines.mjs';
import { columnSideTables } from '../../web/preview/column-side-tables.mjs';
import { measurePicturePageTextLine } from '../../web/preview/picture-page-text-line.mjs';
import { bodyRowSources } from '../../web/preview/body-row-sources.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { paginateReservedPictureRows } from '../../web/preview/reserved-picture-page-flow.mjs';
import { paginatePictureDocumentFlow } from '../../web/preview/picture-document-flow.mjs';
import { previewPictureLayers } from '../../web/preview/picture-layers.mjs';
import { pictureTextMeasure } from '../../web/preview/picture-text-measurement.mjs';
import { layoutContent } from '../../web/preview/layout.mjs';
import { pageParagraphCoverage } from '../../web/preview/page-paragraph-coverage.mjs';
import { intersectPictureLineRegions } from '../../web/preview/picture-line-intersections.mjs';
import { rowLeft } from '../../web/preview/row-geometry.mjs';

function fixture(wrap = 0) {
  const paragraphs = [
    { section: 0, paragraph: 0, text: '\ufffc' },
    { section: 0, paragraph: 1, text: '\ufffc' + 'a'.repeat(60), editable: true },
  ];
  const picture = {
    state: 'located',
    section: 0,
    paragraph: 1,
    pictureNode: 3,
    anchorUnit: 0,
    geometry: {
      width: 2250,
      height: 3000,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: false,
      horizontalOffset: 3750,
      verticalOffset: 0,
    },
    position: { relations: [2, 3, 0, 0], flags: [false, true, false, false] },
    flow: { textWrap: wrap, textFlow: 0, zOrder: 0, outsideMargins: [0, 0, 0, 0] },
  };
  const measure = pictureTextMeasure(new Map(), [picture], (text) => ({
    width: text.length * 8,
    height: 20,
  }));
  const band = { kind: 'gap', section: 0, paragraph: 0, tableIndex: 0, bandOrdinal: 0, height: 40 };
  const rows = [
    band,
    ...layoutContent({ paragraphs: [paragraphs[1]], limited: false }, 200, measure, 100, {
      documentBody: true,
    }).rows,
  ];
  const setting = {
    section_ordinal: 0,
    width: 15000,
    height: 22500,
    orientation: 'widely',
    gutter_type: 'left_only',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
  };
  const flows = paragraphs.map((p) => ({
    section: 0,
    paragraph: p.paragraph,
    top_level: true,
    single_column: true,
    page_break: false,
    column_break: false,
  }));
  return { paragraphs, picture, rows, setting, flows, measure };
}

function paperPicture({
  host = '\ufffc',
  height = 22400,
  relations = [0, 0, 0, 0],
  textFlow = 2,
  ...options
} = {}) {
  const { picture, setting, measure, flows } = fixture();
  // With eight 28px rows above the host, its top is exactly 3/4 of a 22400-unit body.
  setting.height = height;
  Object.assign(picture.geometry, { width: 9000, height: 9750, horizontalOffset: 0 });
  picture.position.relations = relations;
  picture.flow.textFlow = textFlow;
  const paragraphs = ['가'.repeat(190), host, '나'.repeat(100)].map((text, paragraph) => ({
    section: 0,
    paragraph,
    text,
    editable: true,
  }));
  const result = paginatePictureDocumentFlow(
    paragraphs,
    setting,
    [picture],
    measure,
    [...flows, { ...flows[1], paragraph: 2 }],
    options,
  );
  return { ...result, content: { pictures: [picture], paragraphs } };
}

test('a paper picture displaced by its own wrap leaves one full line before the page turn', () => {
  const result = paperPicture();
  assert.equal(result.state, 'paginated', result.error);
  assert.equal(result.pages.length, 2);
  const [reservation] = result.pictureReservations;
  assert.equal(reservation.pageOrdinal, 1);
  assert.equal(reservation.deferredFromPreviousPage, true);
  assert.equal(reservation.rectangle.y, result.pages[1].paper.y);
  assert.equal(result.rows.find((r) => r.paragraph === 1).pageOrdinal, 0);
  const body = result.rows.filter((r) => r.paragraph === 2);
  assert.deepEqual(
    body.slice(0, 2).map((r) => [r.pageOrdinal, r.startUnit, r.endUnit, r.x]),
    [
      [0, 0, 25, 20],
      [1, 25, 35, 140],
    ],
  );
  assert.equal(body.map((r) => r.text).join(''), '나'.repeat(100));
  assert.equal(
    paperPicture({ height: 22404, maxIterations: 2 }).error,
    'PictureFlowConvergenceLimit',
  );
});

test('the three-quarter boundary includes text after the anchor and excludes screen gaps', () => {
  for (const textFlow of [0, 1, 2, 3]) {
    const result = paperPicture({ host: '\ufffc문자', textFlow, gap: 113, y: 88 });
    assert.equal(result.state, 'paginated', result.error);
    const host = result.rows.find((r) => r.paragraph === 1);
    assert.equal(host.text, '\ufffc문자');
    assert.equal(host.pageOrdinal, 0);
    assert.equal(result.pictureReservations[0].rectangle.y, result.pages[1].paper.y);
    assert.equal(result.pictureReservations[0].deferredFromPreviousPage, true);
  }
});

test('an earlier anchor, a page reference or an explicit minimum keeps the picture with its host', () => {
  for (const options of [
    { height: 22404 },
    { relations: [1, 1, 0, 0] },
    { minimumRowPage: (row) => (row.paragraph === 1 ? 1 : 0) },
  ]) {
    const result = paperPicture(options);
    assert.equal(result.state, 'paginated', result.error);
    assert.equal(result.rows.find((r) => r.paragraph === 1).pageOrdinal, 1);
    assert.equal(result.pictureReservations[0].pageOrdinal, 1);
    assert.equal(result.pictureReservations[0].deferredFromPreviousPage, undefined);
  }
});

test('a picture that leaves no room on the left stays on the first page when its anchor moves', () => {
  const result = paperPicture({ height: 22404, textFlow: 1 });
  assert.equal(result.state, 'paginated', result.error);
  const [picture] = result.content.pictures;
  picture.transform = { identity: true };
  picture.crop = { clip: [0, picture.geometry.width, 0, picture.geometry.height] };
  const anchor = result.rows.find((r) => r.paragraph === 1);
  assert.equal(anchor.pageOrdinal, 1);
  const paint = (rows) =>
    previewPictureLayers(
      result.content,
      { ...result, rows, flowPictures: result.pictureReservations },
      200,
    ).front;
  assert.deepEqual(
    paint(result.rows).map(({ pageOrdinal, y }) => [pageOrdinal, y]),
    [[0, result.pages[0].paper.y]],
  );
  assert.equal(paint(result.rows.filter((row) => row !== anchor)).length, 0);
});

test('reserved pagination converges with square fragments and preserves preceding table identity', () => {
  const f = fixture(),
    before = structuredClone({ rows: f.rows, picture: f.picture, paragraphs: f.paragraphs });
  const result = paginateReservedPictureRows(
    f.rows,
    f.setting,
    f.flows,
    [f.picture],
    f.paragraphs,
    f.measure,
    { maxRows: 100 },
  );
  assert.equal(result.state, 'paginated', result.error);
  assert.equal(result.rows[0].tableIndex, 0);
  assert.equal(result.rows[0].height, 40);
  assert.equal(result.pictureReservations[0].rectangle.y, 60);
  const body = result.rows.filter((r) => r.paragraph === 1);
  assert.ok(body.filter((r) => r.y === 60).length === 2);
  assert.equal(pageParagraphCoverage([f.paragraphs[1]], body).state, 'complete');
  for (const row of body) {
    const x = rowLeft(row);
    assert.deepEqual(
      intersectPictureLineRegions({ ...row, x }, result.pictureReservations).regions,
      [{ x, width: row.width }],
    );
  }
  assert.ok(result.pictureFlowIterations <= 32);
  assert.deepEqual({ rows: f.rows, picture: f.picture, paragraphs: f.paragraphs }, before);
});

test('top-bottom reservation moves body but retains its original paragraph anchor', () => {
  const f = fixture(1);
  const result = paginateReservedPictureRows(
    f.rows,
    f.setting,
    f.flows,
    [f.picture],
    f.paragraphs,
    f.measure,
    { maxRows: 100 },
  );
  assert.equal(result.state, 'paginated', result.error);
  assert.equal(result.pictureReservations[0].rectangle.y, 60);
  assert.equal(result.rows.find((r) => r.paragraph === 1).y, 100);
});

test('reserved pagination rejects callback replacement and non-monotone outer positioning', () => {
  const f = fixture();
  for (const options of [{ measurePositionedRow() {} }, { maxIterations: 0 }, { rowY: 1 }]) {
    assert.equal(
      paginateReservedPictureRows(
        f.rows,
        f.setting,
        f.flows,
        [f.picture],
        f.paragraphs,
        f.measure,
        options,
      ).error,
      'InvalidReservedPictureFlow',
    );
  }
  const result = paginateReservedPictureRows(
    f.rows,
    f.setting,
    f.flows,
    [f.picture],
    f.paragraphs,
    f.measure,
    { rowY: (_row, context) => context.y - 1 },
  );
  assert.equal(result.state, 'unavailable');
});

test('caption rows remain separate from body consumption and count against the total budget', () => {
  const f = fixture();
  f.picture.caption = {
    caption_node: 7,
    list_node: 8,
    side: 3,
    full_size: false,
    width: 2250,
    gap: 375,
    last_width: 2250,
    text_direction: 0,
    line_wrap: 0,
    vertical_alignment: 0,
  };
  const caption = {
    section: 0,
    paragraph: 2,
    text: '설명',
    editable: true,
    drawingCaption: { drawingNode: 3, captionNode: 7, listNode: 8 },
  };
  const options = { maxRows: 100, captionParagraphs: [...f.paragraphs, caption] };
  const result = paginateReservedPictureRows(
    f.rows,
    f.setting,
    f.flows,
    [f.picture],
    f.paragraphs,
    f.measure,
    options,
  );
  assert.equal(result.state, 'paginated', result.error);
  assert.equal(result.pictureReservations[0].rectangle.height, 40);
  assert.equal(result.pictureReservations[0].flowRectangle.height, 65);
  assert.equal(result.pictureCaptionRows.map((r) => r.text).join(''), caption.text);
  assert.equal(
    result.rows.some((r) => r.paragraph === 2),
    false,
  );
  assert.equal(
    pageParagraphCoverage(
      [f.paragraphs[1], caption],
      [...result.rows.filter((r) => r.paragraph === 1), ...result.pictureCaptionRows],
    ).state,
    'complete',
  );
  const limited = paginateReservedPictureRows(
    f.rows,
    f.setting,
    f.flows,
    [f.picture],
    f.paragraphs,
    f.measure,
    { ...options, maxRows: result.rows.length },
  );
  assert.equal(limited.state, 'unavailable');
});

test('caption frame overflow advances its source anchor instead of publishing an off-paper success', () => {
  const f = fixture();
  f.rows[0].height = 240;
  f.picture.caption = {
    caption_node: 7,
    list_node: 8,
    side: 3,
    full_size: false,
    width: 2250,
    gap: 375,
    last_width: 2250,
    text_direction: 0,
    line_wrap: 0,
    vertical_alignment: 0,
  };
  const caption = {
    section: 0,
    paragraph: 2,
    text: '설명',
    editable: true,
    drawingCaption: { drawingNode: 3, captionNode: 7, listNode: 8 },
  };
  const before = structuredClone(f.picture);
  const result = paginateReservedPictureRows(
    f.rows,
    f.setting,
    f.flows,
    [f.picture],
    f.paragraphs,
    f.measure,
    { maxRows: 100, captionParagraphs: [...f.paragraphs, caption] },
  );
  assert.equal(result.state, 'paginated', result.error);
  const placed = result.pictureReservations[0],
    paper = result.pages[placed.pageOrdinal].paper;
  assert.equal(placed.pageOrdinal, 1);
  assert.ok(placed.flowRectangle.y + placed.flowRectangle.height <= paper.y + paper.height + 1e-8);
  assert.deepEqual(f.picture, before);
});

function besideColumn(prefix = 'abcdefghijklmnopqrstu', tail = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  const f = fixture();
  const text = prefix + '\ufffc' + tail;
  const picture = f.picture;
  picture.anchorUnit = text.indexOf('\ufffc');
  picture.geometry.horizontalOffset = 0;
  picture.position.relations = [2, 3, 0, 2];
  picture.flow.textFlow = 3;
  const paragraph = { ...f.paragraphs[1], text };
  const measure = pictureTextMeasure(new Map(), [picture], (s) => ({
    width: s.length * 8,
    height: 20,
  }));
  const declaration = {
    count: 2,
    same_size: true,
    gap: 750,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
    sizes: [],
  };
  const flow = {
    ...f.flows[1],
    single_column: false,
    column_declaration: declaration,
    column_start_declaration: declaration,
    column_changes: [],
  };
  const rows = layoutContent({ paragraphs: [paragraph], limited: false }, 95, measure, 100, {
    documentBody: true,
  }).rows;
  return { rows, flow, picture, paragraph, setting: f.setting, measure };
}

test('a right-hand column picture begins with its own line after full-width text', () => {
  const { rows, flow, picture, paragraph, setting, measure } = besideColumn();
  const saved = structuredClone({ rows, paragraph, picture });
  const result = paginateReservedPictureRows(
    rows,
    setting,
    [flow],
    [picture],
    [paragraph],
    measure,
    { columnZones: true },
  );
  assert.equal(result.state, 'paginated', JSON.stringify(result).slice(0, 220));
  const index = result.rows.findIndex((r) => r.startUnit === picture.anchorUnit);
  assert.ok(index >= 2);
  assert.equal(
    result.rows
      .slice(0, index)
      .map((r) => r.text)
      .join(''),
    paragraph.text.slice(0, picture.anchorUnit),
  );
  const first = result.rows[index];
  assert.equal(first.y, result.pictureReservations[0].rectangle.y);
  assert.equal(first.width, 65);
  assert.ok(result.rows.slice(0, index).every((r) => r.width === 95));
  assert.equal(result.rows.map((r) => r.text).join(''), paragraph.text);
  assert.deepEqual({ rows, paragraph, picture }, saved);
});

test('a paragraph-relative picture without a body limit starts at the anchor line in its column', () => {
  const { rows, flow, picture, paragraph, setting, measure } = besideColumn();
  picture.position.flags[1] = false;
  const saved = structuredClone({ rows, paragraph, picture });
  const result = paginateReservedPictureRows(
    rows,
    setting,
    [flow],
    [picture],
    [paragraph],
    measure,
    { columnZones: true },
  );
  assert.equal(result.state, 'paginated', result.error);
  const host = result.rows.find(
    (row) => row.startUnit <= picture.anchorUnit && picture.anchorUnit < row.endUnit,
  );
  assert.ok(host.y > result.rows[0].y);
  assert.equal(result.pictureReservations[0].rectangle.y, host.y);
  assert.equal(host.width, 65);
  assert.ok(result.rows.filter((r) => r.y < host.y).every((r) => r.width === 95));
  assert.equal(result.rows.map((r) => r.text).join(''), paragraph.text);
  assert.deepEqual({ rows, paragraph, picture }, saved);
  for (const other of [
    { ...picture, pictureNode: undefined },
    { ...picture, position: { ...picture.position, relations: [2, 2, 0, 2] } },
    { ...picture, position: { ...picture.position, flags: [false, false, true, false] } },
  ])
    assert.equal(columnAnchorLines([paragraph], [other]).size, 0);
});

test('한 단에서는 별도 본문 그림이 있는 구역의 왼쪽 표 옆에서만 본문을 잇는다', () => {
  const { paragraphs, picture, flows } = fixture();
  const sourceGeometry = {
    geometry: { treat_as_character: false, width_relative: 4, height_relative: 2 },
    text_wrap: 0,
    text_flow: 0,
    flow_with_text: true,
    allow_overlap: false,
    vertical_relative: 2,
    horizontal_relative: 2,
    vertical_alignment: 0,
    horizontal_alignment: 0,
  };
  const table = { section: 0, tableNode: 42, hostParagraph: 0, anchorUnit: 0, sourceGeometry };
  paragraphs[0].text += '가나다';
  const content = { paragraphs, paragraphFlows: flows, tables: [table], pictures: [picture] };
  assert.deepEqual(columnSideTables(content), [table]);
  for (const changes of [
    { pictures: [] },
    { pictures: [{ ...picture, section: 1 }] },
    { paragraphs: [paragraphs[0], { ...paragraphs[1], tableCell: {} }] },
    { paragraphs: [{ ...paragraphs[0], text: '\ufffc' }, paragraphs[1]] },
    { tables: [{ ...table, sourceCaption: {} }] },
    { tables: [{ ...table, anchorUnit: 1 }] },
    { tables: [{ ...table, sourceGeometry: { ...sourceGeometry, horizontal_alignment: 2 } }] },
  ])
    assert.deepEqual(columnSideTables({ ...content, ...changes }), []);
});

test('표 옆 첫 줄 들여쓰기는 다음 줄과 원래 표 영역에 남지 않는다', () => {
  const paragraph = {
    section: 0,
    paragraph: 0,
    text: '가'.repeat(40),
    paragraphShape: { indent: 1500 },
  };
  const table = {
    section: 0,
    hostParagraph: 0,
    leftBodyTable: true,
    pageOrdinal: 0,
    rectangle: { x: 0, y: 0, width: 25, height: 80 },
    flow: { textWrap: 0, textFlow: 0, outsideMargins: [0, 0, 0, 0] },
  };
  const before = structuredClone(table);
  const line = (unit, source = table) =>
    measurePicturePageTextLine(
      paragraph,
      unit,
      { x: 0, y: 0, width: 120, height: 20 },
      0,
      [source],
      () => ({ width: 8, height: 20 }),
    );
  const first = line(0);
  assert.equal(first.state, 'available');
  assert.equal(first.rows[0].x, 35);
  assert.equal(line(first.rows[0].endUnit).rows[0].x, 25);
  assert.equal(line(0, { ...table, hostParagraph: 1 }).rows[0].x, 25);
  assert.deepEqual(table, before);
});

test('한 단에서 왼쪽 표와 별도 그림을 함께 피하고 다른 예약의 결합은 거부한다', () => {
  const { rows, flows, paragraphs, picture, setting, measure } = fixture();
  const table = {
    section: 0,
    drawingNode: 42,
    hostParagraph: 0,
    pageOrdinal: 0,
    rectangle: { x: 0, y: 40, width: 15, height: 100 },
    flow: { textWrap: 0, textFlow: 0, zOrder: 1, outsideMargins: [0, 0, 0, 0] },
  };
  const join = (leftBodyTable, replace = false) =>
    paginateReservedBodyRows(
      rows,
      setting,
      flows,
      paragraphs,
      [{ ...table, leftBodyTable }],
      measure,
      { x: 0, y: 0 },
      (sources, current, layout, options) =>
        paginateReservedPictureRows(
          sources,
          current,
          layout,
          [picture],
          paragraphs,
          measure,
          replace ? { ...options, measurePositionedRow: () => null } : options,
        ),
    );
  const result = join(true);
  assert.equal(result.state, 'paginated');
  const body = result.rows.filter((r) => r.kind === 'text');
  assert.equal(rowLeft(body[0]), 15);
  assert.equal(body.map((r) => r.text).join(''), paragraphs[1].text);
  assert.equal(result.pictureReservations.length, 1);
  assert.equal(join(false).error, 'InvalidReservedPictureFlow');
  assert.equal(join(true, true).error, 'InvalidReservedPictureFlow');
});

test('a side table and a picture share one measure pass without losing either margin', () => {
  const { rows, flow, picture, paragraph, setting, measure } = besideColumn();
  const table = {
    section: 0,
    drawingNode: 42,
    hostParagraph: 0,
    pageOrdinal: 0,
    rectangle: { x: 0, y: 0, width: 15, height: 160 },
    columnBox: { x: 0, width: 95 },
    flow: { textWrap: 0, textFlow: 0, zOrder: 1, outsideMargins: [0, 0, 0, 0] },
  };
  const result = paginateReservedBodyRows(
    rows,
    setting,
    [flow],
    [paragraph],
    [table],
    measure,
    { columnZones: true, x: 0, y: 0 },
    (source, setting, flows, options) =>
      paginateReservedPictureRows(source, setting, flows, [picture], [paragraph], measure, options),
  );
  assert.equal(result.state, 'paginated', JSON.stringify(result).slice(0, 240));
  const first = result.rows.find((r) => r.startUnit === picture.anchorUnit);
  assert.equal(first.y, result.pictureReservations[0].rectangle.y);
  assert.equal(rowLeft(first), 15);
  assert.equal(first.width, 50);
  assert.equal(result.rows.map((r) => r.text).join(''), paragraph.text);
  assert.equal(result.pictureReservations.length, 1);
});

test('only a single supported anchor between visible runs starts a new line', () => {
  const { paragraph, picture } = besideColumn();
  const lines = (objects, p = paragraph) => columnAnchorLines([p], objects).size;
  assert.equal(lines([picture]), 1);
  assert.equal(lines([picture, picture]), 0);
  for (const item of [
    { ...picture, flow: { ...picture.flow, textFlow: 0 } },
    { ...picture, geometry: { ...picture.geometry, verticalOffset: 100 } },
    { ...picture, position: { ...picture.position, relations: [2, 3, 0, 0] } },
    { ...picture, caption: {} },
    { ...picture, anchorUnit: 0 },
  ])
    assert.equal(lines([item]), 0);
  assert.equal(
    lines([picture], { ...paragraph, text: paragraph.text.slice(0, picture.anchorUnit + 1) }),
    0,
  );
  const p = { ...paragraph, text: '가\u{1f600}나' };
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 1,
    text: p.text,
    paragraphSource: p,
    startUnit: 0,
    endUnit: 4,
    height: 10,
  };
  assert.equal(
    bodyRowSources([row], [p], { splitUnit: () => 2 }).error,
    'InvalidBodyRowSourceRange',
  );
  assert.equal(
    bodyRowSources([row], [p], { splitUnit: () => 3, maxRows: 1 }).error,
    'BodyRowSourceLimit',
  );
  assert.deepEqual(
    bodyRowSources([row], [p], { splitUnit: () => 3 }).rows.map((x) => x.text),
    ['가\u{1f600}', '나'],
  );
});

test('a picture inside a word keeps the fitting prefix and uses its measured line', () => {
  for (const [prefix, start] of [
    ['처', 0],
    ['가나다라마바사아자차카처', 11],
    ['가나다라마바사아', 0],
    ['가나다라마바사아자', 9],
  ]) {
    const { rows, flow, picture, paragraph, setting, measure } = besideColumn(
      prefix,
      '음에 문자 표시를 확인합니다.',
    );
    const before = structuredClone({ rows, picture, paragraph });
    const result = paginateReservedPictureRows(
      rows,
      setting,
      [flow],
      [picture],
      [paragraph],
      measure,
      { columnZones: true },
    );
    assert.equal(result.state, 'paginated', JSON.stringify(result).slice(0, 200));
    const line = result.rows.find(
      (r) => r.startUnit <= picture.anchorUnit && r.endUnit > picture.anchorUnit,
    );
    assert.equal(line.startUnit, start, prefix);
    assert.equal(line.width, 65);
    assert.equal(line.y, result.pictureReservations[0].rectangle.y);
    if (prefix.endsWith('처')) assert.ok(line.text.startsWith('처\ufffc음에'));
    assert.equal(result.rows.map((r) => r.text).join(''), paragraph.text);
    assert.deepEqual({ rows, picture, paragraph }, before);
  }
});
