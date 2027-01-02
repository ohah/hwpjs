import assert from 'node:assert/strict';
import { decodeTablePlacements } from '../../js/table-placements-wire.mjs';
import { attachTablePlacements } from '../../web/preview/table-placements-content.mjs';
import { measureCreatedTableHost } from '../../web/preview/created-table-host-measurement.mjs';
import { measureInlineTableParagraph } from '../../web/preview/inline-table-paragraph-measurement.mjs';
import { leadingTableUnit, lineAboveWideTable } from '../../web/preview/line-above-wide-table.mjs';
import test from 'node:test';
import { trailingPageControlLine } from '../../web/preview/trailing-page-control-line.mjs';
import { hwp5ParagraphBeforeGap } from '../../web/preview/hwp5-paragraph-before-gap.mjs';
import { withPageBreakMargins } from '../../web/preview/hwpx-page-break-margins.mjs';
import { paginateBodyRows } from '../../web/preview/page-row-flow.mjs';
import { documentTextPageFitHeight } from '../../web/preview/document-text-page-fit.mjs';
import {
  belowHostFloatingTableFlow,
  withoutSpaceBelowTables,
} from '../../web/preview/below-host-floating-table-flow.mjs';
import { endMarkHeight } from '../../web/preview/paragraph-end-mark.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { measureDisplayRun } from '../../web/preview/text-measurement.mjs';
import { measureInlineObjectParagraph } from '../../web/preview/inline-object-paragraph-measurement.mjs';
import { fitAtomicInlineTable } from '../../web/preview/atomic-inline-table-fit.mjs';

// A page of 100 pixels of text.
const setting = {
  gutter_type: 'left_only',
  width: 37500,
  height: 7500,
  orientation: 'widely',
  duplicate_margins: 0,
  margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
  hide_first_empty_line: true,
};
const flow = (paragraph, more = {}) => ({
  section: 0,
  paragraph,
  top_level: true,
  column_break: false,
  page_break: false,
  single_column: true,
  empty_line_eligible: false,
  ...more,
});
const shape = { spacingFormat: 'hwpx' };
const line = (paragraph, height, textHeight = 10, text = '가') => ({
  kind: 'text',
  section: 0,
  paragraph,
  text,
  startUnit: 0,
  endUnit: text.length,
  boundaries: [{ unit: 0, x: 0 }, ...(text ? [{ unit: text.length, x: 10 }] : [])],
  textTop: 0,
  textHeight,
  height,
  paragraphShape: shape,
});
const gap = (paragraph, height) => ({ kind: 'gap', text: '', section: 0, paragraph, height });
const pages = (rows, flows) => {
  const result = paginateBodyRows(rows, setting, flows);
  assert.equal(result.state, 'paginated', JSON.stringify(result));
  const top = (row) => row.y - result.pages[row.pageOrdinal].page.y;
  return result.rows.map((row) => [row.paragraph, row.kind, row.pageOrdinal, Math.round(top(row))]);
};

test('빈 줄 다음의 더 큰 첫 줄이 본문 하단과 정확히 만나면 다음 쪽에서 시작한다', () => {
  for (const spacingFormat of ['hwpx', 'hwp5']) {
    const page = ({ first = 60, blank = '', height = 10, startUnit = 0 } = {}) => {
      const rows = [
        line(0, first),
        line(1, 20, height, blank),
        { ...line(2, 30, 20, '제목'), startUnit, endUnit: startUnit + 2 },
      ];
      for (const r of rows) r.paragraphShape = { spacingFormat };
      return pages(rows, [flow(0), flow(1), flow(2)]).at(-1)[2];
    };
    assert.equal(page(), 1);
    assert.equal(page({ first: 59 }), 0);
    assert.equal(page({ first: 61 }), 1);
    assert.equal(page({ blank: '본문' }), 0);
    assert.equal(page({ height: 20 }), 0);
    assert.equal(page({ startUnit: 1 }), 0);
  }
});

test('an inline table fits the paper even when the following line spacing extends past it', () => {
  const paragraph = {
    section: 0,
    paragraph: 1,
    text: '\ufffc',
    paragraphShape: { ...shape, legacySpacingKind: 0, legacySpacing: 130 },
  };
  const table = {
    tableNode: 77,
    anchorUnit: 0,
    parentTableNode: null,
    hostParagraph: 1,
    section: 0,
    sourceGeometry: { geometry: { treat_as_character: true } },
    pagination: { page_break: 'cell' },
  };
  const page = { x: 0, y: 5, width: 500, height: 100 };
  const paper = { ...page, y: 0, height: 115 };
  const reference = { state: 'placed', boxes: { paper, page } };
  const measure = (height) =>
    measureInlineObjectParagraph(
      paragraph,
      [{ objectNode: 77, unit: 0, width: 450, height, pageFitHeight: height - 1 }],
      page.width,
      () => ({ width: 10, height: 20 }),
    );
  const fit = (measured, source = table, columns = [page]) =>
    fitAtomicInlineTable(paragraph, measured, { table: source }, reference, columns);
  const full = measure(110);
  assert.equal(full.state, 'measured');
  assert.equal(full.rows[0].height, 110 + 452 / 75);
  const result = fit(full);
  assert.equal(result.rows[0].pageFitHeight, 100);
  assert.equal(result.rows[0].height, full.rows[0].height);
  assert.equal(result.anchors[0].height, 110);
  assert.equal(full.rows[0].pageFitHeight, 109);
  assert.deepEqual(pages([line(0, 10), ...result.rows, line(2, 10)], [flow(0), flow(1), flow(2)]), [
    [0, 'text', 0, 0],
    [1, 'text', 1, 0],
    [2, 'text', 2, 0],
  ]);
  const overflow = measure(110.1);
  assert.equal(fit(overflow), overflow);
  assert.equal(fit(full, { ...table, sourceCaption: {} }), full);
  assert.equal(fit(full, table, [page, page]), full);
  for (const height of [NaN, 108, 117]) {
    const invalid = { ...full, anchors: [{ ...full.anchors[0], height }] };
    assert.equal(fit(invalid), invalid);
  }
});

test('only the letters of a line beside an object have to fit the page', () => {
  const piece = line(0, 16);
  const { boundaries: _, textTop: _top, textHeight: _height, ...carrier } = piece;
  assert.equal(documentTextPageFitHeight({ ...carrier, positionedFragments: [piece] }), 10);
  // The mark of a floating object has no width.
  const marked = {
    ...line(0, 16, 10, '\ufffc가'),
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 0 },
      { unit: 2, x: 10 },
    ],
  };
  assert.equal(documentTextPageFitHeight(marked), 10);
  marked.boundaries[1].x = 5;
  assert.equal(documentTextPageFitHeight(marked), null, 'an object in the line');
});

test('the space above a paragraph goes to the next page with its first line', () => {
  const rows = [line(0, 80), gap(1, 15), line(1, 16)];
  assert.deepEqual(pages(rows, [flow(0), flow(1)]), [
    [0, 'text', 0, 0],
    [1, 'gap', 1, 0],
    [1, 'text', 1, 15],
  ]);
  // What is taller than a page with its space above does without the space.
  assert.deepEqual(pages([line(0, 80), gap(1, 15), line(1, 95, 95)], [flow(0), flow(1)]).slice(1), [
    [1, 'gap', 0, 80],
    [1, 'text', 1, 0],
  ]);
});

test('empty lines hide at the end of a page whose last line has its space below the page', () => {
  const rows = [
    line(0, 80),
    line(1, 25, 18),
    line(2, 16, 10, ''),
    line(3, 16, 10, ''),
    line(4, 16),
  ];
  const empty = { empty_line_eligible: true };
  assert.deepEqual(
    pages(rows, [flow(0), flow(1), flow(2, empty), flow(3, empty), flow(4)]).map((row) => row[2]),
    [0, 0, 0, 0, 1],
  );
});

test('only proven HWP5 empty lines can hide together with the space above them', () => {
  const before = { ...gap(1, 15), paragraphBefore: true };
  const layout = (text, eligible, hide) => {
    const row = { ...line(1, 16, 10, text), paragraphShape: { spacingFormat: 'hwp5' } };
    const space = hwp5ParagraphBeforeGap(before, row, { text });
    const result = paginateBodyRows(
      [line(0, 96), space, row, line(2, 14)],
      { ...setting, hide_first_empty_line: hide },
      [flow(0), flow(1, { empty_line_eligible: eligible }), flow(2)],
    );
    assert.equal(result.state, 'paginated');
    return result.rows.map((r) => [r.pageOrdinal, r.height]);
  };
  assert.deepEqual(layout('', true, true), [
    [0, 96],
    [0, 0],
    [1, 14],
  ]);
  for (const out of [layout('', true, false), layout('', false, true), layout('글', false, true)])
    assert.deepEqual(out, [
      [0, 96],
      [1, 15],
      [1, 16],
      [1, 14],
    ]);
});

const table = (offset, more = {}) => ({
  section: 0,
  hostParagraph: 0,
  tableNode: 7,
  anchorUnit: 0,
  parentTableNode: null,
  pagination: { page_break: 'cell', cell_spacing: 0 },
  sourceGeometry: {
    geometry: { treat_as_character: false, vertical_offset: offset },
    text_wrap: 1,
    text_flow: 0,
    hold_anchor: false,
    vertical_relative: 2,
    vertical_alignment: 0,
    flow_with_text: true,
    allow_overlap: false,
    ...more,
  },
});

test('a line that ends above the table stays there and the table comes at its own place', () => {
  const paragraph = { section: 0, paragraph: 0, text: '\ufffc가', paragraphShape: shape };
  const text = {
    ...line(0, 24, 15),
    startUnit: 1,
    endUnit: 2,
    y: 0,
    boundaries: [
      { unit: 1, x: 0 },
      { unit: 2, x: 10 },
    ],
  };
  const order = (offset, above = 0) => {
    const sequence = [...(above ? [gap(0, above)] : []), { tableIndex: 0 }, text, gap(0, 5)];
    const result = belowHostFloatingTableFlow(
      paragraph,
      [{ table: table(offset), tableIndex: 0 }],
      { state: 'measured', sequence, rowCount: sequence.length - 1 },
    );
    return result.sequence.map((row) => row.tableIndex ?? [row.kind, row.height]);
  };
  // 20 pixels below the paragraph: the letters fit above, their space below gives way.
  assert.deepEqual(order(1500), [['text', 20], 0]);
  // The space above the paragraph is a part of the distance.
  assert.deepEqual(order(1500, 5), [['gap', 5], ['text', 15], 0]);
  assert.deepEqual(order(750), [0, ['text', 24], ['gap', 5]]);
});

test('text goes on right below a floating table without the spaces between the paragraphs', () => {
  const entries = [{ table: table(0) }, { table: table(0), inline: true }];
  const rows = [{ tableIndex: 0 }, gap(0, 5), gap(1, 5), line(1, 16), gap(2, 5)];
  assert.deepEqual(withoutSpaceBelowTables(rows, entries), [rows[0], rows[3], rows[4]]);
  const inline = rows.with(0, { tableIndex: 1 });
  assert.deepEqual(withoutSpaceBelowTables(inline, entries), inline);
});

test('the mark that ends a paragraph counts for its last line', () => {
  const sizes = { 1: 10, 2: 15 };
  const heightAt = (paragraph, unit) =>
    sizes[paragraph.characterRanges.findLast((range) => range.start <= unit).charShapeId];
  const paragraph = {
    text: '가나다',
    characterRanges: [
      { start: 0, end: 3, charShapeId: 1 },
      { start: 3, end: 3, charShapeId: 2 },
    ],
  };
  assert.equal(endMarkHeight(heightAt, paragraph, 3), 15);
  assert.equal(endMarkHeight(heightAt, paragraph, 2), 0, 'not the last character');
  const slice = { ...paragraph, text: '다', textStartUnit: 2, wholeText: '가나다' };
  assert.equal(endMarkHeight(heightAt, slice, 3), 15);
  assert.equal(endMarkHeight(heightAt, { ...slice, text: '나', textStartUnit: 1 }, 2), 0);
  const plain = { text: '가', characterRanges: [{ start: 0, end: 1, charShapeId: 1 }] };
  assert.equal(endMarkHeight(heightAt, plain, 1), 0, 'a mark like its text');
});

test('각주 번호와 탭은 표시 폭을 유지하면서 원문 한 칸의 끝에서만 문단 끝 높이를 더한다', () => {
  const font = Object.assign(() => '11pt serif', {
    documentMetrics: true,
    fontHeight: (p, unit) => {
      if (p.characterRanges?.[0]?.charShapeId === 3) return 18;
      return unit === p.text.length ? 14 : 11;
    },
    horizontalScale: () => 1,
    characterAdvance: (p, unit, kind, width) => width,
  });
  const measure = createPreviewTextMeasure(
    { measureText: (text) => ({ width: text.length * 6 }) },
    font,
  );
  const note = {
    kind: 'note-reference',
    unit: 1,
    source: {
      values: { num: 58, type_known: true },
      format: { type_known: true, supscript: true, raw: ['DIGIT', '', '', ')'] },
    },
  };
  for (const [atom, display] of [
    ['\ufffc', '58)'],
    ['\t', '    '],
    ['😀', '😀'],
  ]) {
    // The longer suffix puts the end mark exactly where the display width in UTF-16 would lead.
    for (const suffix of ['', '가'.repeat(display.length - atom.length || 1)]) {
      const text = '앞' + atom + suffix;
      const paragraph = {
        text,
        automaticNumbers: atom === '\ufffc' ? [note] : [],
        characterRanges: [
          { start: 0, end: text.length, charShapeId: 1 },
          { start: text.length, end: text.length, charShapeId: 2 },
        ],
      };
      assert.deepEqual(measureDisplayRun(atom, paragraph, 1, 'text', measure), {
        width: display.length * 6,
        height: suffix ? 11 : 14,
      });
      const slice = { ...paragraph, text: text.slice(1), textStartUnit: 1, wholeText: text };
      assert.equal(measure(display, slice, 1, 'text').height, suffix ? 11 : 14);
    }
  }
  const marked = {
    text: '앞\ufffc뒤',
    automaticNumbers: [note],
    controlShapes: [{ unit: 2, charShapeId: 3 }],
  };
  assert.equal(measureDisplayRun('\ufffc', marked, 1, 'text', measure).height, 11);
  assert.equal(measureDisplayRun('뒤', marked, 2, 'text', measure).height, 18);
});

test('another column layout begins below the letters of the last line, at the distance of the section', () => {
  const columns = (count) => ({
    count,
    same_size: true,
    gap: 750,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
    sizes: [],
  });
  const zone = (paragraph, count) =>
    flow(paragraph, {
      single_column: false,
      column_zone_gap: 1500,
      column_declaration: columns(count),
      column_start_declaration: columns(count),
      column_changes: [{ unit: 0, declaration: columns(count) }],
    });
  const result = paginateBodyRows(
    [line(0, 16), line(1, 16), line(2, 16)],
    setting,
    [zone(0, 1), zone(1, 2), zone(2, 3)],
    { columnZones: true },
  );
  assert.equal(result.state, 'paginated', JSON.stringify(result));
  assert.deepEqual(
    result.rows.map((row) => Math.round(row.y - result.pages[0].page.y)),
    [0, 30, 60],
  );
});

test('a table wider than its line goes below a control that stands before it', () => {
  const measure = (text) => ({ width: text.length * 10, height: 20 });
  const host = (more) => ({
    section: 0,
    paragraph: 0,
    text: '\ufffc',
    paragraphShape: { ...shape, alignment: 0, legacySpacingKind: 0, legacySpacing: 160 },
    ...more,
  });
  const place = (width, more) => {
    const table = { objectNode: 7, unit: 0, width, height: 50 };
    const result = measureInlineObjectParagraph(host(more), [table], 100, measure, {
      allowLineOverflow: true,
    });
    assert.equal(result.state, 'measured', result.error);
    return [
      result.rows.map((row) => [row.kind, row.y]),
      result.anchors[0].rowIndex,
      result.anchors[0].y,
    ];
  };
  const alone = [[['text', 0]], 0, 0];
  assert.deepEqual(place(101, { afterControlUnit: 0 }), [
    [
      ['gap', 0],
      ['text', 32],
    ],
    1,
    32,
  ]);
  assert.deepEqual(place(100, { afterControlUnit: 0 }), alone, 'a table that fits');
  assert.deepEqual(place(101, {}), alone, 'after the settings of the section alone');
});

test('the space already occupied by the body carries over before endnotes, unlike trailing paragraph space', () => {
  const prefix = (h) => ({ ...gap(0, h), endnoteBodyPrefix: true });
  assert.deepEqual(pages([prefix(100), prefix(26), line(1, 16)], [flow(0), flow(1)]), [
    [0, 'gap', 0, 0],
    [0, 'gap', 1, 0],
    [1, 'text', 1, 26],
  ]);
  assert.deepEqual(pages([line(0, 100), gap(0, 26), line(1, 16)], [flow(0), flow(1)]), [
    [0, 'text', 0, 0],
    [1, 'text', 1, 0],
  ]);
});

test('merged HWPX margins take effect on the owning page break and persist on overflow', () => {
  const starts = [1, 20].map((node, i) => {
    const declaration = {
      owner_node: node,
      declaration_node: node + 6,
      count: 1,
      same_size: true,
      gap: 0,
      direction: 'left',
      kind: 'newspaper',
      ambiguous: false,
      sizes: [],
    };
    return flow(i, {
      source_node: node,
      host: 'body',
      page_break: true,
      column_start_declaration: declaration,
      column_declaration: declaration,
      column_changes: [{ unit: 0, declaration }],
    });
  });
  const first = { ...setting, section_ordinal: 0, element_index: 3 };
  const second = { ...first, element_index: 23, margin: { ...first.margin, left: 1500, top: 750 } };
  const content = { format: 'hwpx', pageSettings: [first, second], paragraphFlows: starts };
  const before = structuredClone(content);
  const result = withPageBreakMargins(content, [first]);
  const pages = paginateBodyRows(
    [line(0, 20), line(1, 60, 60), line(1, 60, 60)],
    first,
    result.paragraphFlows,
    {
      columnZones: true,
      measureRow: (row, width) => ({ ...row, measuredWidth: width }),
    },
  );
  assert.equal(pages.state, 'paginated', pages.error);
  assert.deepEqual(
    pages.pages.map(({ paper, page }) => [
      page.x - paper.x,
      page.y - paper.y,
      page.width,
      page.height,
    ]),
    [
      [0, 0, 500, 100],
      [20, 10, 480, 90],
      [20, 10, 480, 90],
    ],
  );
  assert.deepEqual(
    pages.rows.map((r) => r.measuredWidth),
    [500, 480, 480],
  );
  assert.deepEqual(content, before);
  for (const change of [
    (c) => (c.format = 'hwp5'),
    (c) => c.pageSettings[1].height++,
    (c) => (c.pageSettings[1].margin.top = -1),
    (c) => (c.pageSettings[1].element_index = 30),
    (c) => (c.pageSettings[1].element_index = 4),
    (c) => (c.paragraphFlows[1].page_break = false),
    (c) => (c.paragraphFlows[1].column_changes[0].declaration.owner_node = 1),
    (c) => (c.paragraphFlows[1].column_changes[0].unit = 1),
    (c) => (c.paragraphFlows[1].host = 'header'),
  ]) {
    const input = structuredClone(content);
    change(input);
    assert.equal(withPageBreakMargins(input, [input.pageSettings[0]]), input, String(change));
  }
});

test('줄보다 넓은 마지막 표 뒤의 쪽 번호 감추기 표식은 글자가 없는 줄을 차지한다', () => {
  const paragraph = {
    section: 0,
    paragraph: 5,
    text: '\ufffc',
    paragraphShape: { ...shape, alignment: 0, legacySpacingKind: 0, legacySpacing: 160 },
  };
  const table = {
    section: 0,
    hostParagraph: 5,
    anchorUnit: 0,
    sourceGeometry: { geometry: { treat_as_character: true, width: 7501 } },
  };
  const mark = { unit: 1, char_shape_id: 9 };
  const source = flow(5, { source_node: 77, host: 'body', control_shapes: [mark] });
  const hide = {
    kind: 'hide',
    sourceNode: 77,
    paragraph: null,
    value: true,
    hideHeader: false,
    hideFooter: false,
  };
  const content = {
    format: 'hwpx',
    hwpxPageNumberSource: { sections: [{ section: 0, controls: [hide] }] },
  };
  const read = (_, p) => ({
    width: 0,
    height: p.characterRanges?.[0]?.charShapeId === 9 ? 20 : 15,
  });
  const place = (width = 100) =>
    trailingPageControlLine(content, paragraph, source, table, width, read);
  const row = place();
  assert.equal(row.height, 32);
  assert.equal(row.textHeight, 20);
  assert.equal(row.editable, false);
  assert.deepEqual([row.text, row.startUnit, row.endUnit], ['', 1, 1]);
  assert.deepEqual(row.boundaries, [{ unit: 1, x: 0 }]);
  assert.equal(place(101), null);
  const reject = (obj, key, val) => {
    const before = obj[key];
    obj[key] = val;
    assert.equal(place(), null);
    obj[key] = before;
  };
  reject(mark, 'unit', 0);
  reject(source, 'control_shapes', [mark, mark]);
  reject(source, 'source_node', 78);
  reject(source, 'single_column', false);
  reject(hide, 'value', false);
  reject(hide, 'paragraph', 4);
  reject(hide, 'kind', 'restart');
  reject(table.sourceGeometry.geometry, 'treat_as_character', false);
  reject(paragraph, 'text', '\ufffc나');
});

test('표 뒤의 별도 쪽 번호 위치 표식은 뒤에 다른 문단이 있어도 한 줄로 측정한다', () => {
  const paragraph = {
    section: 0,
    paragraph: 0,
    text: '\ufffc',
    paragraphShape: { ...shape, alignment: 0, legacySpacingKind: 0, legacySpacing: 160 },
  };
  const table = {
    section: 0,
    hostParagraph: 0,
    anchorUnit: 0,
    sourceGeometry: { geometry: { treat_as_character: true, width: 7501 } },
  };
  const leading = { unit: 0, char_shape_id: 2 },
    trailing = { unit: 1, char_shape_id: 9 };
  const owner = flow(0, { source_node: 1, host: 'body', control_shapes: [leading, trailing] });
  const position = {
    sourceNode: 1,
    paragraph: null,
    position: 'BOTTOM_CENTER',
    format: 'DIGIT',
    sideChar: '-',
  };
  const section = { section: 0, position, controls: [], laterPositions: [] };
  const content = { format: 'hwpx', hwpxPageNumberSource: { sections: [section] } };
  const place = () =>
    trailingPageControlLine(
      content,
      paragraph,
      owner,
      table,
      100,
      (_, p) => ({ width: 0, height: p.characterRanges?.[0]?.charShapeId === 9 ? 20 : 10 }),
      false,
    );
  const row = place();
  assert.equal(row?.height, 32);
  assert.deepEqual([row.editable, row.text, row.startUnit, row.endUnit], [false, '', 1, 1]);
  for (const changes of [{ sourceNode: 2 }, { paragraph: 1 }]) {
    section.position = { ...position, ...changes };
    assert.equal(place(), null);
  }
  section.position = position;
  for (const marks of [[leading], [trailing, trailing], [leading, leading, trailing]]) {
    owner.control_shapes = marks;
    assert.equal(place(), null);
  }
  owner.control_shapes = [leading, trailing];
  section.controls = [{ kind: 'hide', sourceNode: 1, value: true }];
  assert.equal(place(), null);
});

test('HWPX 넓은 표 앞의 제어가 쓰는 글자 모양은 표 본문의 모양과 별개다', () => {
  const wire = (version, flags, id = 0, unit = 0) => {
    const bytes = new Uint8Array(version === 3 ? 40 : 36);
    const v = new DataView(bytes.buffer);
    bytes.set([72, 84, 80, 48 + version]);
    v.setUint32(4, 1, true);
    v.setUint32(8, 41, true);
    v.setUint32(12, 1, true);
    v.setUint32(28, unit, true);
    v.setUint32(32, flags, true);
    if (version === 3) v.setUint32(36, id, true);
    return bytes;
  };
  const p = {
    section: 0,
    paragraph: 0,
    text: '\ufffc',
    characterRanges: [{ start: 0, end: 1, charShapeId: 26 }],
    paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: 110 },
  };
  const content = { paragraphs: [p], tables: [{ section: 0, tableNode: 41 }] };
  const place = (b) => {
    attachTablePlacements(
      { tablePlacements: () => decodeTablePlacements(b) },
      [{ index: 0 }],
      content,
      -1,
    );
    return lineAboveWideTable(p, 0, 101, 100, (_, q) => ({
      width: 0,
      height: q.characterRanges[0].charShapeId === 171 ? 100 / 75 : 1000 / 75,
    }));
  };
  assert.equal(Math.round(place(wire(3, 7, 171)).height * 75), 112);
  assert.equal(p.characterRanges[0].charShapeId, 26);
  assert.equal(Math.round(place(wire(2, 3)).height * 75), 1100);
  assert.equal(place(wire(2, 1)), null);
  assert.equal(decodeTablePlacements(wire(3, 7))[0].leadingCharShapeId, 0);
  for (const b of [
    wire(2, 7),
    wire(3, 5, 171),
    wire(3, 7, 171, 2),
    wire(3, 3, 171),
    wire(3, 7, 171).slice(0, 36),
  ])
    assert.throws(() => decodeTablePlacements(b), /InvalidTablePlacements/);
});

test('오른쪽 마지막 단의 하단 표 위로 이어지는 본문은 표 윗변을 넘지 않는다', () => {
  const place = (height, patch = {}, before = {}, after = {}, lead = 10) => {
    const source = {
      geometry: {
        treat_as_character: false,
        vertical_offset: 0,
        horizontal_offset: 0,
        width: 18000,
      },
      vertical_relative: 1,
      vertical_alignment: 2,
      horizontal_relative: 1,
      horizontal_alignment: 2,
      text_wrap: 1,
      flow_with_text: true,
      allow_overlap: false,
      ...patch,
    };
    const table = { ...gap(1, 20), bandOrdinal: 0, tableIndex: 0, tableVerticalSource: source };
    const columns = {
      count: 2,
      same_size: true,
      gap: 750,
      direction: 'left',
      kind: 'newspaper',
      ambiguous: false,
      sizes: [],
    };
    const result = paginateBodyRows(
      [line(0, lead), line(1, 10), table, line(2, height, height)],
      setting,
      [flow(0), flow(1, { column_break: true, ...before }), flow(2, after)],
      { columnDeclaration: columns },
    );
    assert.equal(result.state, 'paginated', result.error);
    return result.rows;
  };
  const [, question, band, answer] = place(70);
  assert.equal(answer.columnOrdinal, 1);
  assert.equal(answer.pageOrdinal, 0);
  assert.equal(answer.y, question.y + question.height);
  assert.equal(band.y + band.verticalReservationGap, answer.y + answer.height);
  assert.equal(place(71).at(-1).pageOrdinal, 1);
  assert.equal(place(1, {}, {}, { page_break: true }).at(-1).pageOrdinal, 1);
  assert.equal(place(1, {}, { column_break: false }).at(-1).columnOrdinal, 1);
  // The question fits at the foot of column one, but its bottom-right
  // table starts column two. The full area above the table remains free.
  const across = (height, patch) => place(height, patch, { column_break: false }, {}, 80);
  const [, left, foot, right] = across(80);
  assert.equal(left.columnOrdinal, 0);
  assert.equal(foot.columnOrdinal, 1);
  assert.equal(right.pageOrdinal, 0);
  assert.equal(right.columnOrdinal, 1);
  assert.equal(right.y, foot.y);
  assert.equal(right.y + right.height, foot.y + foot.verticalReservationGap);
  assert.equal(across(81).at(-1).pageOrdinal, 1);
  for (const other of [
    { horizontal_alignment: 0 },
    { text_wrap: 0 },
    {
      geometry: {
        treat_as_character: false,
        vertical_offset: 0,
        horizontal_offset: 0,
        width: 22000,
      },
    },
    {
      geometry: {
        treat_as_character: false,
        vertical_offset: 0,
        horizontal_offset: 1,
        width: 18000,
      },
    },
  ]) {
    assert.equal(place(10, other).at(-1).pageOrdinal, 1);
    assert.equal(across(10, other).at(-1).pageOrdinal, 1);
  }
});

test('a floating table after the opening HWP section and column marks leaves its title above', () => {
  const source = {
    section: 0,
    paragraph: 0,
    text: '\ufffc\ufffc\ufffc가',
    paragraphShape: { spacingFormat: 'hwp5' },
    structuralAnchors: [
      { kind: 'column', paragraph: 0, control_node: 4, unit: 0 },
      { kind: 'section', paragraph: 0, control_node: 5, unit: 1 },
    ],
  };
  const title = { ...line(0, 24, 15), startUnit: 3, endUnit: 4, y: 0 };
  const mark = { tableIndex: 0 };
  const flow = { state: 'measured', sequence: [mark, title], rowCount: 1 };
  const order = (paragraph, offset = 1500, anchorUnit = 2) =>
    belowHostFloatingTableFlow(
      paragraph,
      [{ table: { ...table(offset), anchorUnit }, tableIndex: 0 }],
      flow,
    );
  const before = structuredClone(source);
  for (const anchors of [
    source.structuralAnchors,
    source.structuralAnchors.map((a, i) => ({ ...a, unit: 1 - i })),
  ]) {
    const placed = order({ ...source, structuralAnchors: anchors });
    assert.deepEqual(placed.sequence, [{ ...title, height: 20 }, mark]);
  }
  assert.deepEqual(source, before);
  assert.equal(order(source, 750), flow);
  assert.equal(order(source, 1500, 1), flow);
  const [column, section] = source.structuralAnchors;
  for (const anchors of [
    [],
    [section],
    [column, column],
    [column, { ...section, kind: 'bookmark' }],
    [column, { ...section, paragraph: 1 }],
  ]) {
    assert.equal(order({ ...source, structuralAnchors: anchors }), flow);
  }
  assert.equal(order({ ...source, text: '\ufffc\ufffc\ufffc가\ufffc' }), flow);
  assert.equal(order({ ...source, paragraphShape: shape }), flow);
});

test('HWP5 표 앞의 꼬리말이나 쪽 번호가 줄보다 넓은 표를 밀어도 원래 표식과 표 위치를 보존한다', () => {
  const host = {
    section: 0,
    paragraph: 2,
    text: '\ufffc\ufffc',
    paragraphShape: {
      spacingFormat: 'hwp5',
      alignment: 0,
      legacySpacingKind: 0,
      legacySpacing: 160,
    },
    structuralAnchors: [{ paragraph: 2, unit: 0, kind: 'footer', control_node: 7 }],
  };
  const before = structuredClone(host);
  const measure = () => ({ width: 0, height: 8 });
  const gap = lineAboveWideTable(host, 1, 101, 100, measure);
  assert.equal(gap.kind, 'gap');
  assert.ok(Math.abs(gap.height - 12.8) < 1e-8);
  assert.equal(lineAboveWideTable(host, 1, 100, 100, measure), null);
  assert.equal(lineAboveWideTable(host, 0, 101, 100, measure), null);
  for (const kind of ['section', 'column', 'bookmark']) {
    const p = { ...host, structuralAnchors: [{ ...host.structuralAnchors[0], kind }] };
    assert.equal(leadingTableUnit(p), undefined);
  }
  const position = {
    section: 0,
    paragraph: 2,
    kind: 'position',
    unit: 1,
    source_unit: 8,
    current_unit: 8,
    control_node: 8,
    attributes: 1280,
    number: null,
    symbol: 0,
    prefix: 0,
    suffix: 0,
    dash: 45,
    extra_bytes: 0,
    extra_nonzero: false,
  };
  const paragraph = {
    ...host,
    text: '\ufffc\ufffc\ufffc',
    structuralAnchors: [{ ...host.structuralAnchors[0], kind: 'column' }],
    pageControls: [position],
  };
  assert.equal(leadingTableUnit(paragraph), 2);
  const layout = measureInlineTableParagraph(
    paragraph,
    [{ tableNode: 9, unit: 2, height: 35, width: 101 }],
    100,
    measure,
    { zeroWidthUnits: [0, 1], allowLineOverflow: true },
  );
  assert.equal(layout.state, 'measured', layout.error);
  assert.deepEqual(
    layout.rows.map((r) => r.kind),
    ['gap', 'text'],
  );
  assert.equal(layout.rows[1].text, paragraph.text);
  assert.equal(layout.anchors[0].unit, 2);
  assert.equal(layout.anchors[0].rowIndex, 1);
  assert.equal(layout.anchors[0].y, gap.height);
  assert.equal(paragraph.afterControlUnit, undefined);
  const hanging = measureInlineTableParagraph(
    { ...paragraph, paragraphShape: { ...paragraph.paragraphShape, indent: -1500 } },
    [{ tableNode: 9, unit: 2, height: 35, width: 101 }],
    100,
    measure,
    { zeroWidthUnits: [0, 1], allowLineOverflow: true },
  );
  assert.equal(hanging.anchors[0].x, 10);
  assert.equal(hanging.rows[1].paragraphX, 10);
  assert.equal(hanging.anchors[0].unit, 2);

  // A 7,502-unit box has only 7,500 usable units, even at the exact box width.
  const width = 7502 / 75;
  const part = { unit: 2, width, height: 35 };
  const projected = measureCreatedTableHost(paragraph, [], width, measure, {
    sourceTables: [{ ...part, tableNode: 9 }],
  });
  assert.equal(projected.state, 'measured', projected.error);
  assert.equal(projected.anchors[0].lineOrdinal, 1);
  assert.equal(projected.anchors[0].y, gap.height);
  assert.equal(projected.rows.map((r) => r.text).join(''), paragraph.text);
  assert.equal(projected.rows.at(-1).startUnit, 2);
  const picture = measureCreatedTableHost(paragraph, [], width, measure, {
    sourcePictures: [{ ...part, pictureNode: 9 }],
  });
  assert.equal(picture.state, 'measured', picture.error);
  assert.equal(picture.lines.length, 1);
  const generated = measureCreatedTableHost(
    { ...paragraph, text: paragraph.text.slice(0, 2) },
    [{ table: { section: 0, hostParagraph: 2, identity: '9', anchorUnit: 2 }, width, height: 35 }],
    width,
    measure,
  );
  assert.equal(generated.state, 'measured', generated.error);
  assert.equal(generated.anchors[0].y, 0);
  for (const patch of [
    { section: 9 },
    { paragraph: 1 },
    { unit: 0 },
    { unit: 2 },
    { control_node: 7 },
    { kind: 'parity' },
    { kind: 'other' },
  ])
    assert.equal(
      leadingTableUnit({ ...paragraph, pageControls: [{ ...position, ...patch }] }),
      undefined,
    );
  for (const patch of [
    { tableCell: {} },
    { text: '가\ufffc' },
    { textStartUnit: 1 },
    { text: '\ufffc\ufffc후' },
    { structuralAnchors: [{ ...host.structuralAnchors[0], unit: 1 }] },
  ])
    assert.equal(leadingTableUnit({ ...host, ...patch }), undefined);
  assert.deepEqual(host, before);
});
