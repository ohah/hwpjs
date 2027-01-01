import test from 'node:test';
import { placePlaceholderPaint } from '../../web/preview/placeholder-paint-places.mjs';
import { previewPictureLayers } from '../../web/preview/picture-layers.mjs';
import { rowLeft } from '../../web/preview/row-geometry.mjs';
import assert from 'node:assert/strict';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import {
  createPlaceholderPageLayout,
  layoutPlaceholderPart,
} from '../../web/preview/object-placeholder-layout.mjs';
import { unplacedObjectCandidates, withoutObjects } from '../../web/preview/unplaced-objects.mjs';
import {
  paintedObjectKeys,
  paintObjectPlaceholders,
  placeholderLayers,
  undrawnObjectPlaceholders,
} from '../../web/preview/object-placeholder-paint.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { arrowHeadGeometry } from '../../web/preview/arrow-head-geometry.mjs';
import { decoratedLinePlan } from '../../web/preview/decorated-line-plan.mjs';
import { attachGroupedShapeSources } from '../../web/preview/grouped-shape-content.mjs';

const setting = {
  section_ordinal: 0,
  width: 59528,
  height: 84188,
  orientation: 'widely',
  gutter_type: 'left_only',
  duplicate_margins: 0,
  margin: {
    left: 8504,
    right: 8504,
    top: 5668,
    bottom: 4252,
    gutter: 0,
    header: 4252,
    footer: 4252,
  },
};
const measure = (text) => ({ width: text.length * 8, height: 16 });
const placement = (wrap, overrides = {}) => ({
  geometry: {
    width: 15000,
    height: 7500,
    width_relative: 4,
    height_relative: 2,
    treat_as_character: false,
    horizontal_offset: 0,
    vertical_offset: 0,
    ...overrides,
  },
  position: { flags: [false, true, false, false], relations: [2, 2, 0, 0] },
  flow: { text_wrap: wrap, text_flow: 0, z_order: 0, outside_margins: [0, 0, 0, 0] },
});
const document = (texts, extra = {}) => ({
  format: 'hwpx',
  paragraphs: texts.map((text, paragraph) => ({ section: 0, paragraph, text })),
  paragraphFlows: texts.map((_, paragraph) => ({
    section: 0,
    paragraph,
    top_level: true,
    single_column: true,
    host: 'body',
    page_break: false,
    column_break: false,
  })),
  pageSettings: [setting],
  ...extra,
});
const ole = (source, overrides = {}) => ({
  section: 0,
  oleNode: 30,
  paragraph: 0,
  anchorUnit: 0,
  state: 'located',
  error: null,
  sourceError: null,
  representation: 'standalone',
  source,
  ...overrides,
});
const options = { wideTables: true };
const layout = (content) => createPlaceholderPageLayout()(content, measure, 200, options);
const textRow = (result, paragraph) =>
  result.rows.find((row) => row.kind === 'text' && row.paragraph === paragraph);

test('a document every object of which can be placed keeps the strict layout', () => {
  const content = document(['가나다', '라마바']);
  assert.deepEqual(layout(content), layoutPageContent(content, measure, 200, { wideTables: true }));
});

test('a standalone OLE object keeps the page view and leaves its stored size free', () => {
  const content = document(['\ufffc', '다음 문단'], { oles: [ole(placement(1))] });
  assert.equal(
    layoutPageContent(content, measure, 200, { wideTables: true }).error,
    'UnsupportedOlePageContent',
  );
  const result = layout(content);
  assert.equal(result.state, 'paginated');
  assert.equal(result.objectCoverage, 'incomplete');
  assert.deepEqual(result.unrenderedObjects, [{ section: 0, node: 30, kind: 'oles' }]);
  const [box] = result.objectPlaceholders;
  assert.deepEqual([box.rectangle.width, box.rectangle.height], [200, 100]);
  assert.ok(textRow(result, 1).y >= box.rectangle.y + 100 - 1e-6);
});

test('HWP5 body reservations flow before page numbering, preserving the position mark', () => {
  const control = {
    kind: 'position',
    control_node: 12,
    paragraph: 0,
    source_unit: 0,
    current_unit: 0,
    attributes: 1280,
    number: null,
    symbol: 0,
    prefix: 0,
    suffix: 0,
    dash: 45,
    char_shape_id: null,
    extra_bytes: 0,
    extra_nonzero: false,
    section: 0,
    unit: 0,
  };
  const contents = (wrap) =>
    document(['\ufffc쪽 번호', '\ufffc', '다음 문단 '.repeat(24)], {
      format: 'hwp5',
      oles: [ole(placement(wrap), { paragraph: 1 })],
      hwp5PageNumberSource: { supported: true, start_page: 3, page_controls: [control] },
    });
  const plain = layout(contents(3));
  assert.equal(plain.state, 'paginated', plain.error);
  const text = (result) => textRow(result, 2);
  for (const wrap of [0, 1]) {
    const result = layout(contents(wrap));
    assert.equal(result.state, 'paginated', result.error);
    const box = result.objectPlaceholders[0].rectangle;
    if (wrap === 0) {
      assert.ok(rowLeft(text(result)) >= box.x + box.width - 1e-6);
      assert.ok(text(result).width < text(plain).width);
    } else assert.ok(text(result).y >= box.y + box.height - 1e-6);
    assert.equal(textRow(result, 0).text, '\ufffc쪽 번호');
    assert.deepEqual(result.pageNumberGlyphs, plain.pageNumberGlyphs);
    assert.deepEqual(
      result.pageNumberGlyphs.map((g) => g.text),
      ['- 3 -'],
    );
  }
});

test('an object in front of the text takes no room', () => {
  const plain = layout(document(['\ufffc', '다음 문단']));
  const result = layout(document(['\ufffc', '다음 문단'], { oles: [ole(placement(3))] }));
  assert.equal(result.state, 'paginated');
  assert.equal(result.objectPlaceholders[0].rectangle.height, 100);
  assert.equal(textRow(result, 1).y, textRow(plain, 1).y);
});

test('an inline object keeps its width and height in the line', () => {
  const content = document(['가\ufffc나'], {
    oles: [ole(placement(1, { treat_as_character: true }), { anchorUnit: 1 })],
  });
  const result = layout(content);
  const [box] = result.objectPlaceholders;
  const row = textRow(result, 0);
  assert.deepEqual([box.rectangle.width, box.rectangle.height], [200, 100]);
  assert.equal(row.boundaries[2].x - row.boundaries[1].x, 200);
  assert.ok(row.height >= 100);
});

function besideBlockTable() {
  const content = document(['\ufffc\ufffc', '끝'], {
    oles: [ole(placement(3))],
    tables: [
      {
        section: 0,
        tableNode: 50,
        rows: 1,
        columns: 1,
        hostParagraph: 0,
        anchorUnit: 1,
        parentTableNode: null,
        parentListNode: null,
        captionParagraphs: [],
        partial: false,
        sourceCaption: null,
        pagination: { page_break: 'none', repeat_header: false, no_adjust: false, cell_spacing: 0 },
        sourceGeometry: {
          geometry: placement(1).geometry,
          z_order: 0,
          text_wrap: 1,
          text_flow: 0,
          affect_line_spacing: false,
          flow_with_text: true,
          allow_overlap: false,
          hold_anchor: false,
          vertical_relative: 2,
          horizontal_relative: 3,
          vertical_alignment: 0,
          horizontal_alignment: 0,
          out_margin: [0, 0, 0, 0],
          in_margin: [0, 0, 0, 0],
        },
        cells: [
          {
            listNode: 51,
            row: 0,
            column: 0,
            rowSpan: 1,
            columnSpan: 1,
            width: 15000,
            height: 7500,
            paragraphs: [2],
            sourceMargin: {
              has_margin: false,
              header: false,
              margin: [0, 0, 0, 0],
              text_direction: 0,
              line_wrap: 0,
              vertical_alignment: 0,
            },
            sourceVerticalAlignment: 0,
            sourceLineWrap: 0,
            sourceTextDirection: 0,
          },
        ],
      },
    ],
  });
  content.paragraphs.push({
    section: 0,
    paragraph: 2,
    text: '셀',
    tableCell: { tableNode: 50, listNode: 51, row: 0, column: 0, rowSpan: 1, columnSpan: 1 },
  });
  content.paragraphFlows.push({
    ...content.paragraphFlows[0],
    paragraph: 2,
    top_level: false,
    column_declaration: null,
  });
  return content;
}

function pictureTables(pair = true) {
  const {
    tables: [sample],
  } = besideBlockTable();
  const content = document([pair ? '\ufffc\ufffc' : '\ufffc', '끝'], { tables: [], pictures: [] });
  for (let j = 0; j < (pair ? 2 : 1); j++) {
    const t = structuredClone(sample);
    const g = t.sourceGeometry;
    t.tableNode += j * 10;
    t.rows = 2;
    t.anchorUnit = j;
    t.pagination.page_break = 'cell';
    g.text_wrap = pair ? 0 : 1;
    g.horizontal_relative = 2;
    g.geometry.horizontal_offset = j * 18000;
    g.geometry.vertical_offset = j ? -16000 >>> 0 : 200;
    g.geometry.height = pair ? 16000 : 11000;
    g.out_margin = [100, 100, 100, 100];
    t.cells.push(structuredClone(t.cells[0]));
    for (const [row, cell] of t.cells.entries()) {
      const paragraph = content.paragraphs.length;
      cell.row = row;
      cell.listNode = t.tableNode + 1 + row;
      cell.paragraphs = [paragraph];
      cell.height = row ? 0 : pair ? 14600 : 24000;
      const { listNode, column, rowSpan, columnSpan } = cell;
      content.paragraphs.push({
        section: 0,
        paragraph,
        text: row ? '설명' : '\ufffc',
        tableCell: { tableNode: t.tableNode, listNode, row, column, rowSpan, columnSpan },
      });
      content.paragraphFlows.push({
        ...content.paragraphFlows[0],
        paragraph,
        top_level: false,
        column_declaration: null,
      });
      if (row === 0)
        content.pictures.push({
          section: 0,
          paragraph,
          pictureNode: 80 + j,
          anchorUnit: 0,
          state: 'located',
          owner: { anchorNode: 80 + j, paragraph, anchorUnit: 0 },
          position: placement(1).position,
          flow: { textWrap: 1, textFlow: 0, zOrder: j, outsideMargins: [0, 0, 0, 0] },
          geometry: {
            width: 12500,
            height: 14200,
            widthRelative: 4,
            heightRelative: 2,
            treatAsCharacter: false,
            horizontalOffset: 0,
            verticalOffset: 0,
          },
          transform: { identity: true, angle: 0 },
          crop: { clip: null, imageDimensions: null },
        });
    }
    content.tables.push(t);
  }
  return content;
}

test('두 그림 표가 같은 줄을 가리키면 큰 표 높이만큼 본문을 내리고 각 설명을 그림 밑에 둔다', () => {
  const c = pictureTables(),
    original = structuredClone(c);
  const placed = layout(c);
  assert.equal(placed.state, 'paginated', placed.error);
  assert.equal(placed.boxes.length, 4);
  const box = (n) => placed.boxes.find((b) => b.listNode === n);
  assert.equal(box(51).pageOrdinal, box(61).pageOrdinal);
  assert.ok(Math.abs(box(51).y - box(61).y) < 1e-6);
  assert.ok(box(51).x + box(51).width < box(61).x);
  assert.equal(textRow(placed, 3).tableNode, 50);
  assert.equal(textRow(placed, 5).tableNode, 60);
  for (const i of [52, 62]) assert.ok(textRow(placed, 1).y >= box(i).y + box(i).height - 1e-6);
  assert.deepEqual(c, original);
  for (const change of [
    (c) => (c.tables[1].sourceGeometry.geometry.horizontal_offset = 12000),
    (c) => (c.tables[1].sourceGeometry.geometry.vertical_offset = -5500 >>> 0),
    (c) => (c.tables[1].cells[0].height = 19000),
    (c) => (c.pictures[1].position.flags[1] = false),
  ]) {
    const other = pictureTables();
    change(other);
    const p = layout(other);
    assert.equal(p.state, 'paginated', p.error);
    const [a, b] = [51, 61].map((id) => p.boxes.find((q) => q.listNode === id));
    assert.ok(b.y >= a.y + a.height - 1e-6);
  }
});

test('나란한 그림 표 옆의 빈 줄마다 자리를 두고 다음 강제 쪽 나눔은 유지한다', () => {
  const c = pictureTables();
  c.paragraphs[1].text = '';
  c.paragraphFlows[1].empty_line_eligible = true;
  for (const paragraph of [6, 7, 8, 9]) {
    c.paragraphs.push({ section: 0, paragraph, text: paragraph === 9 ? '다음 쪽' : '' });
    c.paragraphFlows.push({
      ...c.paragraphFlows[1],
      paragraph,
      page_break: paragraph === 9,
      empty_line_eligible: paragraph !== 9,
    });
  }
  const placed = layout(c);
  assert.equal(placed.state, 'paginated', placed.error);
  assert.equal(placed.pages.length, 2);
  const right = placed.boxes.find((b) => b.listNode === 61);
  let y = right.y;
  for (const n of [1, 6, 7, 8]) {
    const row = textRow(placed, n);
    assert.equal(row.pageOrdinal, 0);
    assert.ok(row.x + row.paragraphX >= right.x + right.width - 1e-6);
    assert.ok(row.y >= y - 1e-6 && row.y + row.height <= right.y + right.height);
    assert.deepEqual(row.boundaries, [{ unit: 0, x: 0 }]);
    y = row.y + row.height;
  }
  assert.equal(textRow(placed, 9).pageOrdinal, 1);
  c.paragraphFlows[1].empty_line_eligible = false;
  const blocked = layout(c);
  assert.ok(textRow(blocked, 1).y >= right.y + right.height - 1e-6);
});

test('셀 높이가 표 전체보다 크고 그림은 첫 조각보다 크면 실제 그림 높이를 확보한다', () => {
  const c = pictureTables(false),
    original = structuredClone(c);
  const p = layout(c);
  assert.equal(p.state, 'paginated', p.error);
  const box = p.boxes.find((b) => b.listNode === 51);
  assert.ok(Math.abs(box.height - 14200 / 75) < 1e-6, String(box.height));
  assert.ok(textRow(p, 3).y >= box.y + box.height - 1e-6);
  assert.deepEqual(c, original);
  c.tables[0].sourceGeometry.geometry.height = 26000;
  const tall = layout(c);
  assert.equal(tall.state, 'paginated', tall.error);
  assert.equal(tall.boxes.find((b) => b.listNode === 51).height, 320);
});

test('an object left out still owns its place beside a block table', () => {
  const content = besideBlockTable();
  const result = layout(content);
  assert.equal(result.error, undefined);
  assert.equal(result.state, 'paginated');
  assert.equal(result.objectPlaceholders.length, 1);
  // Behind the table the object hangs from a line that has no text of its own.
  const behind = layout({
    ...content,
    oles: [ole(placement(3, { horizontal_offset: 750 }), { anchorUnit: 1 })],
    tables: [{ ...content.tables[0], anchorUnit: 0 }],
  });
  const line = textRow(behind, 0);
  assert.equal(behind.objectPlaceholders[0].rectangle.y, line.y);
  assert.ok(line.y >= 100);
});

test('an object that owns text names its shapes and one with a table is never left out', () => {
  const drawing = (node) => ({
    section: 0,
    drawingNode: node,
    hostParagraph: 0,
    anchorUnit: 0,
    source: { ...placement(1), group_context: null },
  });
  const inner = (text) => ({
    section: 0,
    paragraph: 1,
    text,
    drawingText: { drawingNode: 40, textNode: 41, listNode: 42 },
  });
  const boxed = (text, tables) => {
    const content = document(['\ufffc'], { drawings: [drawing(40)], tables });
    content.paragraphs.push(inner(text));
    return content;
  };
  const [written] = unplacedObjectCandidates(boxed('글상자 글'));
  assert.deepEqual(
    written.texts.map((shape) => shape.drawingNode),
    [40],
  );
  assert.deepEqual(
    unplacedObjectCandidates(boxed('\ufffc', [{ section: 0, tableNode: 50, hostParagraph: 1 }])),
    [],
  );
  const empty = boxed(' ');
  const [candidate] = unplacedObjectCandidates(empty);
  assert.equal(candidate.node, 40);
  assert.equal(candidate.texts, undefined);
  const without = withoutObjects(empty, [candidate]);
  assert.deepEqual(without.drawings, []);
  assert.deepEqual(
    without.paragraphs.map((p) => p.paragraph),
    [0],
  );
  assert.equal(empty.paragraphs.length, 2);
});

test('a group is left out together with its members', () => {
  const content = document(['\ufffc'], {
    containers: [
      {
        section: 0,
        containerNode: 60,
        hostParagraph: 0,
        anchorUnit: 0,
        source: { ...placement(1), group_context: null },
      },
    ],
    pictures: [
      { section: 0, pictureNode: 61, paragraph: 0, anchorUnit: 0, owner: { anchorNode: 60 } },
    ],
    lines: [
      {
        section: 0,
        paragraph: 0,
        anchorUnit: 0,
        anchorNode: 63,
        lineNode: 64,
        groupContext: { rootAnchor: 60, parentContainer: 60 },
      },
    ],
    groupRectangles: [
      { section: 0, rectangleNode: 62, source: { group_context: { root_anchor: 60 } } },
    ],
  });
  const candidates = unplacedObjectCandidates(content);
  assert.deepEqual(
    candidates.map(({ node, nodes, kind }) => ({ node, nodes, kind })),
    [{ node: 60, nodes: [61, 60, 64, 62], kind: 'containers' }],
  );
  const without = withoutObjects(content, candidates);
  assert.deepEqual(
    [without.containers, without.pictures, without.lines, without.groupRectangles],
    [[], [], [], []],
  );
  assert.equal(content.lines[0].anchorNode, 63);
});

test('typing repeats the last choice of objects without searching again', () => {
  const picture = (node, paragraph) => ({
    section: 0,
    pictureNode: node,
    paragraph,
    anchorUnit: 0,
    state: 'located',
    owner: { anchorNode: node, paragraph, anchorUnit: 0 },
    geometry: {
      width: 7500,
      height: 7500,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: false,
      horizontalOffset: 0,
      verticalOffset: 0,
    },
    // A transform the page view cannot draw.
    transform: { flip: [false, false], reverse: null, angle: null, identity: null, matrices: [] },
    position: { flags: [false, false, true, false], relations: [2, 3, 0, 0] },
    flow: { textWrap: 1, textFlow: 0, zOrder: 0, outsideMargins: [0, 0, 0, 0] },
    crop: { clip: null, imageDimensions: null },
  });
  const content = document(['\ufffc', '\ufffc', '끝'], {
    pictures: [picture(70, 0), picture(71, 1)],
  });
  // Every layout attempt reads the page settings error of the document once more.
  let reads = 0;
  const counted = (value) =>
    Object.defineProperty({ ...value }, 'pageSettingsError', {
      enumerable: true,
      get() {
        reads++;
        return null;
      },
    });
  const view = createPlaceholderPageLayout();
  const first = view(counted(content), measure, 200, options);
  assert.equal(first.state, 'paginated');
  assert.deepEqual(
    first.objectPlaceholders.map((item) => item.node),
    [70, 71],
  );
  const searched = reads;
  reads = 0;
  const typed = {
    ...content,
    paragraphs: content.paragraphs.map((p) => (p.paragraph === 2 ? { ...p, text: '끝!' } : p)),
  };
  const second = view(counted(typed), measure, 200, options);
  assert.equal(second.objectPlaceholders.length, 2);
  assert.ok(reads < searched, `${reads} < ${searched}`);
  // Without the pictures the view returns to the strict layout.
  const cleared = document(['가', '나', '끝']);
  assert.equal(view(cleared, measure, 200, options).objectPlaceholders, undefined);
});

function captionedPicture() {
  const caption = {
    caption_node: 41,
    list_node: 42,
    side: 3,
    full_size: false,
    width: 8504,
    gap: 750,
    last_width: 15000,
    text_direction: 0,
    line_wrap: 0,
    vertical_alignment: 0,
  };
  return {
    section: 0,
    pictureNode: 40,
    paragraph: 0,
    anchorUnit: 0,
    state: 'located',
    caption,
    owner: { paragraph: 0, anchorNode: 40, anchorUnit: 0 },
    geometry: {
      width: 15000,
      height: 7500,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: false,
      horizontalOffset: 0,
      verticalOffset: 0,
    },
    // The first flag is one that the strict layout does not take.
    position: { flags: [true, true, false, false], relations: [2, 2, 0, 0] },
    flow: { textWrap: 1, textFlow: 0, zOrder: 0, outsideMargins: [0, 0, 0, 0] },
    crop: { clip: [0, 15000, 0, 7500] },
  };
}

test('그림 전체가 셀 위로 벗어나는 저장 위치는 한 셀 안에서 설명까지 함께 놓는다', () => {
  for (const offset of [-50000, -50000 >>> 0]) {
    const c = besideBlockTable();
    const [table] = c.tables;
    delete c.oles;
    table.anchorUnit = 0;
    table.pagination.page_break = 'cell';
    table.sourceGeometry.horizontal_relative = 2;
    table.sourceGeometry.in_margin = [0, 0, 150, 150];
    table.cells[0].height = 300;
    const picture = captionedPicture();
    picture.position.flags[0] = false;
    picture.paragraph = picture.owner.paragraph = 2;
    picture.geometry.verticalOffset = offset;
    c.pictures = [picture];
    c.paragraphs[0].text = c.paragraphs[2].text = '\ufffc';
    c.paragraphs.push({
      section: 0,
      paragraph: 3,
      text: '설명',
      drawingCaption: { drawingNode: 40, captionNode: 41, listNode: 42 },
    });
    c.paragraphFlows.push({ ...c.paragraphFlows[2], paragraph: 3 });
    const before = structuredClone(c);
    const p = layout(c);
    assert.equal(p.state, 'paginated', p.error);
    const [box] = p.boxes;
    const caption = textRow(p, 3);
    const placed = p.flowPictures.find((v) => v.pictureNode === 40);
    assert.equal(placed.pageOrdinal, box.pageOrdinal);
    assert.equal(caption.pageOrdinal, box.pageOrdinal);
    assert.ok(Math.abs(placed.rectangle.y - box.y - 2) < 1e-6);
    assert.ok(Math.abs(caption.y - placed.rectangle.y - 110) < 1e-6);
    assert.ok(caption.y + caption.height <= box.y + box.height + 1e-6);
    assert.ok(textRow(p, 1).y >= box.y + box.height - 1e-6);
    assert.deepEqual(c, before);
    picture.geometry.verticalOffset = -150;
    const raised = layout(c);
    assert.equal(raised.state, 'paginated', raised.error);
    assert.ok(
      Math.abs(
        raised.flowPictures.find((v) => v.pictureNode === 40).rectangle.y - raised.boxes[0].y,
      ) < 1e-6,
    );
  }
});

test('본문에서 따로 배치하는 인라인 그림도 캡션 높이를 한 번만 예약한다', () => {
  for (const side of [2, 3]) {
    const picture = captionedPicture();
    picture.geometry.treatAsCharacter = true;
    picture.caption.side = side;
    picture.transform = { identity: true };
    const content = document(['\ufffc', '그림 설명', '다음 문단'], { pictures: [picture] });
    content.paragraphs[1].drawingCaption = { drawingNode: 40, captionNode: 41, listNode: 42 };
    content.paragraphFlows[1].top_level = false;
    const result = layoutPlaceholderPart(content, measure, options, {
      way: 'framed',
      selected: new Set(['0:40']),
    });
    assert.equal(result.state, 'paginated', result.error);
    const host = textRow(result, 0);
    const caption = textRow(result, 1);
    const next = textRow(result, 2);
    assert.equal(result.objectPlaceholders.find((p) => p.node === 40).rectangle.height, 100);
    assert.equal(caption.y, host.y + (side === 2 ? 0 : 110));
    // The paragraph keeps 8px of leading after the 100px image, gap and caption.
    assert.ok(Math.abs(next.y - host.y - (100 + 10 + caption.height + 8)) < 1e-6);
    assert.equal(content.pictures[0].geometry.height, 7500);
  }
});

test('a picture that the strict layout refuses keeps its image, its caption and its room', () => {
  const picture = captionedPicture();
  const content = document(['\ufffc', '그림 설명', '다음 문단'], { pictures: [picture] });
  content.paragraphs[1].drawingCaption = { drawingNode: 40, captionNode: 41, listNode: 42 };
  content.paragraphFlows[1].top_level = false;
  assert.notEqual(layoutPageContent(content, measure, 200, options).state, 'paginated');
  const result = layout(content);
  assert.equal(result.state, 'paginated', result.error);
  const [flowed] = result.flowPictures;
  assert.deepEqual([flowed.pictureNode, flowed.rectangle.height], [40, 100]);
  const text = textRow(result, 1);
  assert.equal(text.y, flowed.rectangle.y + 110);
  assert.ok(textRow(result, 2).y >= text.y + text.height - 1e-6);
  const painted = (pictures) =>
    paintedObjectKeys(result, { lines: null, pictures, shapes: [], inlinePictures: new Map() });
  assert.equal(undrawnObjectPlaceholders(result, painted(null)).length, 1);
  const layers = { behind: [], front: [{ picture }] };
  assert.equal(undrawnObjectPlaceholders(result, painted(layers)).length, 0);
  // A picture in a group has no place of its own in the text.
  const member = { section: 0, anchorUnit: null, owner: picture.owner };
  layers.front = [{ picture: member }];
  assert.equal(undrawnObjectPlaceholders(result, painted(layers)).length, 0);
});

test('그림만 다음 쪽이나 옆 단으로 넘어가도 원래 표식을 확인하고 지정된 위치에 한 번 그린다', () => {
  for (const column of [false, true]) {
    const picture = { ...captionedPicture(), caption: null, transform: { identity: true } };
    picture.geometry.verticalOffset = 10500;
    const content = document(['\ufffc', ...Array(21).fill('본문')], {
      pictures: [picture],
      pageSettings: [
        {
          ...setting,
          height: 15000,
          margin: { ...setting.margin, top: 0, bottom: 0, header: 0, footer: 0 },
        },
      ],
    });
    if (column) {
      const columns = {
        count: 2,
        kind: 'newspaper',
        ambiguous: false,
        direction: 'left',
        same_size: true,
        gap: 1500,
      };
      for (const flow of content.paragraphFlows)
        Object.assign(flow, { column_declaration: columns, single_column: false });
    }
    const before = structuredClone(content);
    const result = layout(content);
    const host = textRow(result, 0);
    const [item] = result.flowPictures;
    assert.equal(host.pageOrdinal, 0);
    assert.equal(item.pageOrdinal, column ? 0 : 1);
    const box = column ? result.pages[0].columns[1] : result.pages[1].page;
    assert.equal(item.rectangle.x, box.x);
    assert.equal(item.rectangle.y, box.y);
    const layers = previewPictureLayers(content, result, 700);
    assert.equal(layers.front.length, 1);
    assert.equal(layers.behind.length, 0);
    assert.equal(layers.front[0].picture.pictureNode, picture.pictureNode);
    assert.equal(layers.front[0].y, box.y);
    const drawn = paintedObjectKeys(result, {
      lines: null,
      pictures: layers,
      shapes: [],
      inlinePictures: new Map(),
    });
    assert.deepEqual(undrawnObjectPlaceholders(result, drawn), []);
    assert.deepEqual(content, before);
    const rows = result.rows.filter((row) => row !== host);
    assert.equal(previewPictureLayers(content, { ...result, rows }, 700).front.length, 0);
  }
});

test('a group that holds nothing but lines brings its own place', () => {
  const source = { container_node: 40, group_context: null, children: [] };
  const line = { section: 0, lineNode: 42, anchorNode: 40, paragraph: 3, anchorUnit: 1 };
  const alone = { ...line, lineNode: 50, anchorNode: 50 };
  const content = { lines: [line, alone] };
  attachGroupedShapeSources({ containerSourceSnapshot: () => source }, content);
  assert.deepEqual(content.containers, [
    { section: 0, containerNode: 40, source, hostParagraph: 3, anchorUnit: 1 },
  ]);
});

test('a line without a width is drawn as thin as an outline without one', () => {
  const plan = decoratedLinePlan(
    {
      node: 7,
      endpoints: [
        [0, 0],
        [7200, 0],
      ],
    },
    {
      node: 7,
      sourceOnly: true,
      attributes: {
        color: '#000000',
        width: '0',
        style: 'SOLID',
        endCap: 'FLAT',
        outlineStyle: 'NORMAL',
        alpha: '0',
        headStyle: 'EMPTY_BOX',
        tailStyle: 'NORMAL',
        headfill: '1',
        headSz: 'SMALL_SMALL',
      },
    },
  );
  assert.deepEqual([plan.state, plan.strokeWidth, plan.arrows.length], ['planned', 0.5, 1]);
  const { points, closed } = arrowHeadGeometry(plan.arrows[0]);
  assert.ok(closed && points.length === 4);
  assert.deepEqual(
    points.map(([x, y]) => [Math.abs(x), Math.abs(y)]),
    [
      [3, 1.5],
      [0, 1.5],
      [0, 1.5],
      [3, 1.5],
    ],
  );
});

test('placeholders are painted only for objects nothing else draws, and never printed', () => {
  const result = layout(document(['\ufffc'], { oles: [ole(placement(1))] }));
  assert.equal(undrawnObjectPlaceholders(result, new Set()).length, 1);
  assert.equal(undrawnObjectPlaceholders(result, new Set(['0:0:0'])).length, 0);
  assert.throws(() => planPrintRaster(result, 1, 0), /IncompletePrintLayout/);
});

const columnNote = (direction) => {
  const content = document(
    ['\ufffc' + '가나다'.repeat(25), '각주 표시\ufffc', '\ufffc', '본문'.repeat(54), '각주'],
    {
      oles: [
        ole(placement(0, { width: 6000, height: 3600 })),
        ole(placement(1, { width: 10500, height: 6750, vertical_offset: 7650 }), {
          paragraph: 2,
          oleNode: 31,
        }),
      ],
      pageSettings: [
        {
          ...setting,
          width: 30000,
          height: 18000,
          margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
        },
      ],
    },
  );
  const columns = {
    count: 2,
    kind: 'newspaper',
    ambiguous: false,
    direction,
    same_size: true,
    gap: 1500,
  };
  content.paragraphFlows.forEach((flow) =>
    Object.assign(flow, { column_declaration: columns, single_column: false }),
  );
  Object.assign(content.paragraphFlows[4], {
    top_level: false,
    host: 'footnote',
    column_declaration: null,
    note_context: { kind: 'footnote', note_node: 37, list_node: 38 },
  });
  content.paragraphs[1].automaticNumbers = [
    {
      kind: 'note-reference',
      noteNode: 37,
      numberNode: 39,
      unit: 5,
      source: { values: { raw: [null, 'FOOTNOTE'] } },
    },
  ];
  return content;
};
for (const direction of ['left', 'right'])
  test(
    'a footnote and a floating object share the first column, the next object follows reading order from the ' +
      direction,
    () => {
      const c = columnNote(direction);
      const run = createPlaceholderPageLayout();
      for (const edit of ['', '수정']) {
        c.paragraphs[3].text += edit;
        const result = run(c, measure, 200, options);
        assert.equal(result.state, 'paginated', result.error);
        assert.equal(result.pages.length, 1);
        const [first, second] = result.pages[0].columns;
        const [side, moved] = result.objectPlaceholders.map((p) => p.rectangle);
        assert.equal(first.x < second.x, direction === 'left');
        assert.equal(side.x, first.x);
        assert.equal(moved.x, second.x);
        assert.equal(moved.y, second.y);
        const lines = result.rows.filter((r) => r.paragraph === 0);
        assert.equal(lines[0].y, first.y);
        for (const r of lines.filter((r) => r.y < side.y + side.height)) {
          assert.ok(rowLeft(r) >= side.x + side.width);
          assert.ok(rowLeft(r) + r.width <= first.x + first.width);
        }
        assert.equal(rowLeft(lines.at(-1)), first.x);
        const after = textRow(result, 3);
        assert.equal(rowLeft(after), second.x);
        assert.equal(after.y, moved.y + moved.height);
        const foot = textRow(result, 4);
        assert.equal(foot.referenceBoxes.column.x, first.x);
        assert.ok(foot.y >= result.noteSeparators[0].y);
        for (const p of c.paragraphs) {
          const text = result.rows
            .filter((r) => r.paragraph === p.paragraph)
            .map((r) => r.text)
            .join('');
          assert.equal(text, p.text);
        }
      }
    },
  );

test('본문의 자리를 비웠다는 증거가 없어도 용지상의 두 위치가 일치하면 투명 도형의 윤곽을 그린다', () => {
  const box = { x: 20, y: 90, width: 40, height: 20 };
  const placeholder = {
    kind: 'drawings',
    node: 18,
    section: 1,
    paragraph: 4,
    anchorUnit: 2,
    pageOrdinal: 0,
    rectangle: box,
  };
  const layout = { objectPlaceholders: [placeholder] };
  const source = {
    hwpxPolygon: true,
    group_context: null,
    polygon_closed: true,
    polygon_line_cap: 'butt',
    rendering_polygon: [
      [0, 750],
      [1500, 0],
      [3000, 750],
      [1500, 1500],
    ],
    stroke: { color: 0, width: 75, style: 2 },
    stroke_error: null,
    paint: { fill_node: null, shadow_type: 0 },
    flow: { text_wrap: 1, z_order: 4 },
    geometry: { treat_as_character: false },
    position: { relations: [0, 0, 0, 0] },
  };
  const entry = {
    drawing: {
      section: 1,
      drawingNode: 18,
      anchorNode: 18,
      hostParagraph: 4,
      anchorUnit: 2,
      source,
    },
    placement: { rectangle: { ...box } },
    pageOrdinal: 0,
  };
  const paintable = (candidates) => undrawnObjectPlaceholders(layout, new Set(), candidates);
  const items = paintable([entry]);
  assert.equal(items[0].outline.source, source);
  const layers = placeholderLayers(items);
  assert.equal(layers.page.length, 0);
  assert.equal(layers.front[0].order, 4);
  assert.equal(layers.front[0].item, items[0]);
  const calls = [];
  const ctx = {
    save() {},
    restore() {},
    setLineDash() {},
    beginPath() {},
    closePath() {},
    moveTo(...p) {
      calls.push(p);
    },
    lineTo(...p) {
      calls.push(p);
    },
    stroke() {
      calls.push('stroke');
    },
  };
  paintObjectPlaceholders(ctx, items, 70, 100);
  assert.deepEqual(calls, [[20, 30], [40, 20], [60, 30], [40, 40], 'stroke']);
  assert.deepEqual(undrawnObjectPlaceholders(layout, new Set(['1:4:2']), [entry]), []);
  assert.deepEqual(paintable([]), [placeholder]);
  assert.deepEqual(paintable([entry, entry]), [placeholder]);
  assert.equal(placeholder.outline, undefined);
  assert.equal(layout.drawingWrapReservations, undefined);
  for (const change of [
    (v) => v.pageOrdinal++,
    (v) => v.drawing.section++,
    (v) => v.drawing.anchorUnit++,
    (v) => v.drawing.anchorNode++,
    (v) => v.placement.rectangle.y++,
    (v) => v.drawing.source.position.relations[1]++,
    (v) => v.drawing.source.rendering_polygon[2][0]++,
    (v) => (v.drawing.source.paint.fill_node = 5),
    (v) => (v.drawing.source.paint.shadow_type = 1),
    (v) => (v.drawing.source.flow.text_wrap = 0),
    (v) => (v.drawing.source.geometry.treat_as_character = true),
    (v) => (v.drawing.source.stroke.width = -1),
  ]) {
    const row = structuredClone(entry);
    change(row);
    assert.deepEqual(paintable([row]), [placeholder], String(change));
  }
});

test('two small filled boxes on a zero width line are centered on the saved points', () => {
  const attributes = {
    color: '#000000',
    width: '0',
    style: 'SOLID',
    endCap: 'FLAT',
    outlineStyle: 'NORMAL',
    alpha: '0',
    headStyle: 'EMPTY_BOX',
    headfill: '1',
    headSz: 'SMALL_SMALL',
    tailStyle: 'EMPTY_BOX',
    tailfill: '1',
    tailSz: 'SMALL_SMALL',
  };
  const project = (end, patch = {}) =>
    decoratedLinePlan(
      { node: 7, endpoints: [[0, 0], end] },
      { node: 7, sourceOnly: true, attributes: { ...attributes, ...patch } },
    );
  for (const end of [
    [10264, 0],
    [0, 4024],
    [0, -4024],
    [-10264, 0],
  ]) {
    const plan = project(end);
    assert.equal(plan.strokeWidth, 0.16);
    assert.equal(plan.arrows.length, 2);
    for (const [index, arrow] of plan.arrows.entries()) {
      const { points } = arrowHeadGeometry(arrow);
      assert.equal(arrow.fill, true);
      for (const axis of [0, 1]) {
        const values = points.map((p) => p[axis]);
        assert(
          Math.abs((Math.min(...values) + Math.max(...values)) / 2 - plan.endpoints[index][axis]) <
            1e-10,
        );
        assert(Math.abs(Math.max(...values) - Math.min(...values) - 7.84) < 1e-10);
      }
    }
  }
  for (const patch of [{ tailfill: '0' }, { headSz: 'MEDIUM_MEDIUM' }, { endCap: 'ROUND' }])
    assert.equal(project([10264, 0], patch).strokeWidth, 0.5);
  for (const end of [
    [450, 0],
    [10264, 75],
  ])
    assert.equal(project(end).strokeWidth, 0.5);
});

test('an HWP5 paper line reserves its component and paints the child record only', () => {
  const line = {
    section: 0,
    paragraph: 1,
    anchorUnit: 0,
    anchorNode: 27,
    lineNode: 28,
    state: 'located',
    placement: {
      geometry: { width: 900, height: 0, treatAsCharacter: false },
      flow: { textWrap: 1 },
      position: { relations: [0, 0, 0, 0] },
    },
  };
  const c = {
    format: 'hwp5',
    paragraphs: [{ section: 0, paragraph: 1, text: '\ufffc' }],
    lines: [line],
  };
  const [object] = unplacedObjectCandidates(c);
  assert.equal(object.node, 27);
  assert.equal(object.source.geometry.height, 1);
  const rectangle = { x: 1, y: 2, width: 12, height: 1 / 75 };
  const places = [{ object, rectangle, pageOrdinal: 1 }];
  const paint = () => placePlaceholderPaint(c, {}, places).placedLines;
  assert.deepEqual(paint(), [{ section: 0, node: 28, rectangle, pageOrdinal: 1 }]);
  line.groupContext = { rootAnchor: 25, parentContainer: 25 };
  assert.equal(paint(), undefined);
  assert.equal(unplacedObjectCandidates(c)[0].source, null);
  delete line.groupContext;
  line.anchorNode = 26;
  assert.equal(paint(), undefined);
});

test('a cell equation with no preview keeps a crossed frame, a real preview takes priority', () => {
  const item = {
    section: 0,
    node: 3,
    kind: 'oles',
    inCell: true,
    rectangle: { x: 9, y: 42, width: 120, height: 26 },
  };
  const source = {
    object_type: 'EQUATION',
    binary_item_id: 'eq',
    geometry: { treat_as_character: true },
  };
  const layers = () => placeholderLayers([item], [{ section: 0, oleNode: 3, source }]).page;
  const [frame] = layers();
  assert.equal(frame.item.equationFrame, true);
  assert.equal(item.equationFrame, undefined);
  assert.equal(frame.item.outline, undefined);
  const calls = [];
  const ctx = Object.fromEntries(
    ['save', 'restore', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'drawImage'].map(
      (name) => [name, (...args) => calls.push([name, ...args])],
    ),
  );
  paintObjectPlaceholders(ctx, [frame.item], 10, 300);
  assert.deepEqual(calls, [
    ['save'],
    ['strokeRect', 9, 32, 120, 26],
    ['beginPath'],
    ['moveTo', 9, 32],
    ['lineTo', 129, 58],
    ['moveTo', 9, 58],
    ['lineTo', 129, 32],
    ['stroke'],
    ['restore'],
  ]);
  calls.length = 0;
  paintObjectPlaceholders(ctx, [frame.item], 10, 300, () => ({ width: 12 }));
  assert.deepEqual(calls, [['drawImage', { width: 12 }, 9, 32, 120, 26]]);
  for (const [target, key, value] of [
    [item, 'inCell', false],
    [source, 'binary_item_id', ''],
    [source, 'object_type', 'STATIC'],
  ]) {
    const old = target[key];
    target[key] = value;
    assert.equal(layers()[0].item.equationFrame, undefined);
    target[key] = old;
  }
});

test('a slow search in another section keeps the space below a floating picture', (t) => {
  let clock = 0;
  t.mock.method(performance, 'now', () => (clock += 5000));
  const picture = (section) => ({
    section,
    pictureNode: 40,
    paragraph: 0,
    anchorUnit: 0,
    state: 'located',
    owner: { paragraph: 0, anchorNode: 40, anchorUnit: 0 },
    geometry: {
      width: 15000,
      height: 7500,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: false,
      horizontalOffset: 0,
      verticalOffset: 0,
    },
    transform: { identity: true },
    position: { flags: [section === 1, true, false, false], relations: [2, 2, 0, 0] },
    flow: { textWrap: 1, textFlow: 0, zOrder: 0, outsideMargins: [0, 0, 0, 0] },
    crop: { clip: [0, 15000, 0, 7500] },
  });
  const first = document(['\ufffc', '그림 아래'], { pictures: [picture(0)] });
  const both = { ...first, pictures: [picture(0), picture(1)] };
  for (const key of ['paragraphs', 'paragraphFlows', 'pageSettings']) {
    both[key] = first[key].concat(
      first[key].map((row) => ({
        ...row,
        [key === 'pageSettings' ? 'section_ordinal' : 'section']: 1,
      })),
    );
  }
  const reference = layoutPageContent(first, measure, 200, options);
  assert.equal(reference.state, 'paginated', reference.error);
  assert.equal(layoutPageContent(both, measure, 200, options).state, 'unavailable');
  const view = createPlaceholderPageLayout();
  const result = view(both, measure, 200, options);
  assert.equal(result.state, 'paginated', result.error);
  assert.deepEqual([...view.choice().selected], ['1:40']);
  assert.deepEqual(
    result.objectPlaceholders.map((item) => [item.section, item.node]),
    [[1, 40]],
  );
  assert.equal(textRow(result, 1).y, textRow(reference, 1).y);
  const placed = result.flowPictures.find((row) => row.section === 0 && row.pictureNode === 40);
  assert.ok(textRow(result, 1).y >= placed.rectangle.y + placed.rectangle.height - 1e-6);

  const edited = {
    ...both,
    paragraphs: both.paragraphs.map((row) =>
      row.section === 0 && row.paragraph === 1 ? { ...row, text: '고친 글' } : row,
    ),
  };
  const next = view(edited, measure, 200, options);
  assert.equal(textRow(next, 1).text, '고친 글');
  assert.equal(textRow(next, 1).y, textRow(reference, 1).y);
  assert.deepEqual([...view.choice().selected], ['1:40']);
  const fixed = {
    ...edited,
    pictures: edited.pictures.map((p) => ({ ...p, position: picture(0).position })),
  };
  assert.deepEqual(
    view(fixed, measure, 200, options),
    layoutPageContent(fixed, measure, 200, options),
  );
  assert.equal(view.choice().selected.size, 0);
});

function pictureAboveFootnotes() {
  const c = besideBlockTable();
  const note = columnNote('left');
  const picture = captionedPicture();
  delete c.oles;
  c.pictures = [picture];
  picture.flow.textWrap = 0;
  picture.geometry.verticalOffset = 9700;
  picture.position.flags[0] = false;
  c.paragraphs[0].text = '\ufffc';
  c.tables[0].hostParagraph = 6;
  c.tables[0].anchorUnit = 0;
  c.pageSettings = note.pageSettings;
  const child = (kind, index, ...values) => {
    const raw = Array(16).fill(null);
    raw.splice(index, values.length, ...values);
    return { kind, note_index: 0, direct_children: 0, raw };
  };
  c.noteShapes = {
    notes: [{ section_ordinal: 0, kind: 'foot', element_index: 1 }],
    children: [
      child('note_spacing', 9, '75', '150', '150'),
      child('placement', 14, 'EACH_COLUMN', '0'),
      child('note_line', 5, '3000', 'SOLID', '0.12 mm', '#000000'),
    ],
  };
  c.paragraphs[1] = { ...note.paragraphs[1] };
  c.paragraphs.push(
    {
      section: 0,
      paragraph: 3,
      text: '그림 설명',
      drawingCaption: { drawingNode: 40, captionNode: 41, listNode: 42 },
    },
    note.paragraphs[4],
    { section: 0, paragraph: 5, text: '본문'.repeat(800) },
  );
  c.paragraphFlows.push(
    { ...c.paragraphFlows[0], paragraph: 3, top_level: false },
    { ...note.paragraphFlows[4], single_column: true },
    { ...c.paragraphFlows[0], paragraph: 5 },
  );
  c.paragraphs.push({ section: 0, paragraph: 6, text: '\ufffc' });
  c.paragraphFlows.push({ ...c.paragraphFlows[0], paragraph: 6 });
  return c;
}

test('a square picture carries its bottom caption beyond the footnotes without moving its anchor', () => {
  const c = pictureAboveFootnotes();
  const [picture] = c.pictures;
  const result = layout(c);
  assert.equal(result.state, 'paginated', result.error);
  const [p] = result.objectPlaceholders;
  assert.equal(textRow(result, 0).pageOrdinal, 0);
  assert.equal(p.pageOrdinal, 1);
  assert.equal(p.rectangle.y, result.pages[1].page.y);
  assert.equal(textRow(result, 3).y, p.rectangle.y + 110);
  assert.equal(textRow(result, 3).pageOrdinal, 1);
  assert.equal(textRow(result, 4).pageOrdinal, 0);
  assert.ok(textRow(result, 4).y >= result.noteSeparators[0].y);
  assert.equal(
    result.rows
      .filter((r) => r.paragraph === 5)
      .map((r) => r.text)
      .join(''),
    c.paragraphs[5].text,
  );
  picture.geometry.verticalOffset = 0;
  const first = layout(c);
  assert.equal(first.objectPlaceholders[0].pageOrdinal, 0);
  assert.equal(textRow(first, 3).pageOrdinal, 0);
});

test('각주 위에서 다음 쪽으로 옮긴 설명 앞의 자리 차지 그림도 본문에서 피한다', () => {
  const c = pictureAboveFootnotes();
  const [later] = c.pictures;
  later.flow.textWrap = 1;
  const first = captionedPicture();
  first.position.flags[0] = false;
  first.pictureNode = first.owner.anchorNode = 70;
  first.caption.caption_node = 71;
  first.caption.list_node = 72;
  later.anchorUnit = later.owner.anchorUnit = 1;
  c.paragraphs[0].text = '\ufffc\ufffc';
  c.pictures.unshift(first);
  c.paragraphs.push({
    section: 0,
    paragraph: 7,
    text: '먼저 놓인 설명',
    drawingCaption: { drawingNode: 70, captionNode: 71, listNode: 72 },
  });
  c.paragraphFlows.push({ ...c.paragraphFlows[3], paragraph: 7 });
  // The separate square prevents the unreserved table and footnote path
  // from placing all the objects at once.
  c.paragraphs.push({ section: 0, paragraph: 8, text: '\ufffc' });
  c.paragraphFlows.push({ ...c.paragraphFlows[0], paragraph: 8 });
  c.oles = [ole(placement(0), { paragraph: 8 })];
  const before = structuredClone(c);
  const result = layout(c);
  assert.equal(result.state, 'paginated', result.error);
  const caption = textRow(result, 7);
  assert.equal(caption.pageOrdinal, 0);
  assert.equal(textRow(result, 3).pageOrdinal, 1);
  const body = textRow(result, 5);
  assert.ok(
    body.pageOrdinal > caption.pageOrdinal || body.y >= caption.y + caption.height - 1e-6,
    JSON.stringify([body.y, caption.y, caption.height]),
  );
  assert.deepEqual(c, before);
});
