import { paginateReservedBodyRows } from '../../web/preview/reserved-body-pagination.mjs';
import { columnAnchorLines } from '../../web/preview/column-anchor-lines.mjs';
import { bodyRowSources } from '../../web/preview/body-row-sources.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { paginateReservedPictureRows } from '../../web/preview/reserved-picture-page-flow.mjs';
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
