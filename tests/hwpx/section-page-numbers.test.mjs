import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hwpxPageNumberPositions,
  hwpxSectionPageNumbers,
} from '../../web/preview/hwpx-page-controls.mjs';
import { attachHwpxPageNumbers } from '../../web/preview/hwpx-page-number-layout.mjs';
import { layeredPolygonAnchors } from '../../web/preview/floating-polygon-anchor-units.mjs';
import { paintDrawingOutline } from '../../web/preview/drawing-outline-paint.mjs';

const section = (index, overrides = {}) => ({
  section: index,
  startPage: 0,
  parity: 'BOTH',
  hideFirst: false,
  position: null,
  controls: [],
  ...overrides,
});
const restart = (sourceNode, value) => ({ sourceNode, paragraph: null, kind: 'restart', value });
const content = (index, sections, setting = {}) => ({
  format: 'hwpx',
  paragraphs: [0, 1, 2].map((paragraph) => ({ section: index, paragraph })),
  paragraphFlows: [0, 1, 2].map((paragraph) => ({
    section: index,
    paragraph,
    source_node: 10 + paragraph,
    top_level: true,
    host: 'body',
  })),
  pageSettings: [{ section_ordinal: index, ...setting }],
  hwpxPageNumberSource: { version: 1, initialPage: 1, charShapeId: null, sections },
});
/** Three pages with one paragraph on each. */
const body = (index) => ({
  pages: [{ ordinal: 0 }, { ordinal: 1 }, { ordinal: 2 }],
  rows: [0, 1, 2].map((paragraph) => ({
    kind: 'text',
    section: index,
    paragraph,
    pageOrdinal: paragraph,
  })),
});

test('a new number in the middle of a section counts from the page that holds it', () => {
  assert.deepEqual(hwpxSectionPageNumbers(content(0, [section(0)]), body(0)), [1, 2, 3]);
  const middle = [section(0, { controls: [restart(11, 5)] })];
  assert.deepEqual(hwpxSectionPageNumbers(content(0, middle), body(0)), [1, 5, 6]);
  assert.deepEqual(
    hwpxSectionPageNumbers(content(0, [section(0, { startPage: 9 })]), body(0)),
    [9, 10, 11],
  );
});

test('a later section goes on from the one before it unless it sets a number', () => {
  const sections = [section(0), section(1)];
  assert.equal(hwpxSectionPageNumbers(content(1, sections), body(1)), undefined);
  assert.deepEqual(
    hwpxSectionPageNumbers(content(1, sections, { nextPageNumber: 4 }), body(1)),
    [4, 5, 6],
  );
  const own = [section(0), section(1, { controls: [restart(10, 1)] })];
  assert.deepEqual(
    hwpxSectionPageNumbers(content(1, own, { nextPageNumber: 4 }), body(1)),
    [1, 2, 3],
  );
});

test('numbers the source does not decide stay undecided', () => {
  // An even first number would leave an empty page before it.
  assert.equal(
    hwpxSectionPageNumbers(content(0, [section(0, { parity: 'EVEN' })]), body(0)),
    undefined,
  );
  assert.deepEqual(
    hwpxSectionPageNumbers(content(0, [section(0, { parity: 'ODD' })]), body(0)),
    [1, 2, 3],
  );
  assert.equal(hwpxSectionPageNumbers(content(0, undefined), body(0)), undefined);
  const lost = body(0);
  lost.rows = lost.rows.filter((row) => row !== lost.rows[1]);
  const controls = [section(0, { controls: [restart(11, 5)] })];
  lost.rows = lost.rows.filter(
    (row) => row.paragraph < content(0, controls).paragraphs[1].paragraph,
  );
  assert.equal(hwpxSectionPageNumbers(content(0, controls), lost), undefined);
});

test('a control in a paragraph over two pages acts on the first of them', () => {
  const controls = [section(0, { controls: [restart(11, 5)] })],
    plain = hwpxSectionPageNumbers(content(0, controls), body(0)),
    spread = body(0);
  spread.rows.push({ ...spread.rows[1], pageOrdinal: 2 });
  assert.deepEqual(hwpxSectionPageNumbers(content(0, controls), spread), plain);
});

test('polygons in front of or behind the text own their place next to tables', () => {
  const polygon = (node, wrap, overrides = {}) => ({
    section: 0,
    drawingNode: node,
    hostParagraph: 0,
    anchorUnit: node,
    source: {
      group_context: null,
      geometry: { treat_as_character: false },
      flow: { text_wrap: wrap },
      ...overrides,
    },
  });
  const polygons = [
    polygon(1, 2),
    polygon(2, 3),
    polygon(3, 1),
    polygon(4, 2, { group_context: {} }),
  ];
  const page = { polygons, tables: [{}] };
  assert.deepEqual(
    layeredPolygonAnchors(page).map((item) => item.node),
    [1, 2],
  );
  const known = [{ section: 0, paragraph: 0, anchorUnit: 1, node: 1 }];
  assert.deepEqual(
    layeredPolygonAnchors({ ...page, floatingDrawingAnchors: known }).map((item) => item.node),
    [2],
  );
  assert.deepEqual(layeredPolygonAnchors({ polygons, tables: [] }), []);
});

test('the corner radius follows the stored ratio of the shorter side', () => {
  const source = (ratio) => ({
    rectangle_ratio: ratio,
    rectangle_ratio_invalid: false,
    group_context: null,
    caption: null,
    text: null,
    geometry: { width: 15000, height: 7500, treat_as_character: false },
    flow: { text_wrap: 3 },
    stroke: { style: 1, color: 0, width: 100 },
    paint: { fill_node: null },
    rendering: { matrix: [1, 0, 0, 0, 1, 0], angle: 0, flip: [false, false], reverse: null },
    rendering_corners: [
      [0, 0],
      [15000, 0],
      [15000, 7500],
      [0, 7500],
    ],
  });
  const radii = (ratio) => {
    const found = new Set();
    const ctx = new Proxy(
      {},
      {
        get: (_, name) => (name === 'arcTo' ? (...args) => found.add(args[4]) : () => {}),
        set: () => true,
      },
    );
    return paintDrawingOutline(ctx, source(ratio), { x: 0, y: 0 }) && [...found];
  };
  assert.deepEqual(radii(10), [10]);
  assert.deepEqual(radii(50), [50]);
  assert.deepEqual(radii(0), []);
  assert.equal(radii(51), false);
});

test('each number position of a section holds from its own page on', () => {
  const place = (paragraph, position) => ({ sourceNode: paragraph, paragraph, position });
  const [first, second, hidden] = [place(1, 'NONE'), place(5, 'TOP_LEFT'), place(6, 'TOP_RIGHT')];
  const rows = [
    [1, 0],
    [5, 2],
  ].map(([paragraph, pageOrdinal]) => ({ kind: 'text', section: 0, paragraph, pageOrdinal }));
  const layout = { pages: [{}, {}, {}], rows };
  const owners = (section, { paragraph }) => ({ section, paragraph });
  const of = (position, ...laterPositions) => [
    ...hwpxPageNumberPositions({ section: 0, position, laterPositions }, owners, layout),
  ];
  assert.deepEqual(of(first, second), [
    [0, first],
    [2, second],
  ]);
  // A paragraph without a line acts with the number before it, or from the start of the section.
  assert.deepEqual(of(second, hidden), [[2, hidden]]);
  assert.deepEqual(of(hidden), [[null, hidden]]);
});

test('an empty page-number owner keeps its terminal font for measuring and painting', () => {
  const position = { sourceNode: 10, position: 'BOTTOM_CENTER', format: 'DIGIT', sideChar: '-' };
  const source = content(0, [section(0, { position })], {
    margin: { top: 0, bottom: 0, header: 1500, footer: 1500 },
  });
  const owner = source.paragraphs[0];
  const insertion = { start: 0, end: 0, charShapeId: 158, insertion: true };
  Object.assign(owner, { text: '', characterRanges: [insertion] });
  const original = structuredClone(source);
  const layout = { ...body(0), state: 'paginated' };
  for (const page of layout.pages) {
    page.page = { x: 10, width: 100 };
    page.paper = { y: 0, height: 200 };
  }
  const render = () =>
    attachHwpxPageNumbers(source, layout, (_, paragraph, unit) => ({
      width: paragraph.text === '\ufffc' && unit === 0 ? 6 : 4,
      height: 10,
    })).pageNumberGlyphs;
  const glyphs = render();
  assert.equal(glyphs.length, 3);
  assert.equal(glyphs[1].text, '- 2 -');
  assert.equal(glyphs[1].width, 30);
  assert.equal(glyphs[1].x, 45);
  assert.deepEqual(glyphs[1].styleOwner.characterRanges, [{ start: 0, end: 1, charShapeId: 158 }]);
  assert.deepEqual(source, original);
  source.hwpxPageNumberSource.sections[0].laterPositions = [{ ...position }];
  owner.characterRanges = [
    { start: 0, end: 0, charShapeId: 0 },
    { start: 0, end: 0, charShapeId: 171 },
  ];
  assert.equal(render()[0].styleOwner.characterRanges[0].charShapeId, 171);
  owner.characterRanges = [{ ...insertion, charShapeId: -1 }];
  assert.equal(render()[0].styleOwner, owner);
  owner.characterRanges = [insertion];
  source.hwpxPageNumberSource.charShapeId = 7;
  assert.equal(render()[0].styleOwner.characterRanges[0].charShapeId, 7);
});

test('HWP 파일 버전만 달라져도 바닥 가운데 쪽 번호의 높이는 같다', async () => {
  const { layoutHwp5ControlledPages } =
    await import('../../web/preview/hwp5-controlled-page-layout.mjs');
  const paragraph = { section: 0, paragraph: 0, text: '\ufffc' };
  const position = {
    section: 0,
    paragraph: 0,
    kind: 'position',
    attributes: 5 << 8,
    unit: 0,
    control_node: 9,
    current_unit: 0,
    source_unit: 0,
    extra_bytes: 0,
    extra_nonzero: false,
    number: null,
    symbol: 0,
    prefix: 0,
    suffix: 0,
    dash: 45,
  };
  const body = () => ({
    state: 'paginated',
    height: 200,
    pages: [
      {
        ordinal: 0,
        section: 0,
        paper: { x: 0, y: 0, width: 120, height: 200 },
        page: { x: 10, y: 20, width: 100, height: 140 },
      },
    ],
    rows: [
      { ...paragraph, kind: 'text', pageOrdinal: 0, startUnit: 0, endUnit: 1, y: 20, height: 10 },
    ],
  });
  for (const version of ['5.1.0.1', '5.1.1.0']) {
    const content = {
      format: 'hwp5',
      version,
      paragraphs: [paragraph],
      pageSettings: [{ section_ordinal: 0, margin: { top: 0, footer: 1500, header: 0 } }],
      hwp5PageNumberSource: { start_page: 1, page_controls: [position] },
    };
    const layout = layoutHwp5ControlledPages(content, () => ({ width: 5, height: 10 }), 100, body);
    assert.equal(layout.state, 'paginated', layout.error);
    assert.equal(layout.pageNumberGlyphs[0].text, '- 1 -');
    assert.equal(layout.pageNumberGlyphs[0].y, 170);
  }
});

test('한컴 12 이후 아래 가운데 쪽 번호의 간격은 편집 화면에만 적용한다', () => {
  const position = { sourceNode: 10, position: 'BOTTOM_CENTER', format: 'DIGIT', sideChar: '-' };
  const margin = { top: 750, bottom: 750, header: 1500, footer: 1500 };
  const source = content(0, [section(0, { position })], { margin });
  const layout = { ...body(0), state: 'paginated' };
  for (const page of layout.pages) {
    page.page = { x: 10, width: 100 };
    page.paper = { y: 0, height: 200 };
  }
  const measure = () => ({ width: 5, height: 10 });
  const ys = (major, documentOutput) => {
    source.hwpxPageNumberSource.applicationMajor = major;
    return attachHwpxPageNumbers(source, layout, measure, { documentOutput }).pageNumberGlyphs.map(
      (glyph) => glyph.y,
    );
  };
  assert.deepEqual(ys(11, false), [180, 180, 180]);
  assert.deepEqual(ys(11, true), ys(11, false));
  for (const version of [12, 13]) {
    assert.deepEqual(ys(version, false), [174, 174, 174]);
    assert.deepEqual(ys(version, true), [180, 180, 180]);
  }
  position.position = 'TOP_CENTER';
  assert.deepEqual(ys(12, true), [10, 10, 10]);
  position.position = 'BOTTOM_RIGHT';
  assert.deepEqual(ys(12, true), ys(12, false));
  position.position = 'BOTTOM_CENTER';
  // A table cell can retain a second page definition for this same section.
  source.pageSettings.push({ section_ordinal: 0, margin: { ...margin, bottom: 1500 } });
  assert.deepEqual(ys(12, true), [180, 180, 180]);
  assert.deepEqual(ys(12, false), [174, 174, 174]);
  source.pageSettings.pop();
  margin.footer = 0;
  assert.deepEqual(ys(12, true), ys(12, false));
});
