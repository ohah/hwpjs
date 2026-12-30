import test from 'node:test';
import { attachHwp5AutomaticNumbers } from '../../web/preview/hwp5-automatic-number-content.mjs';
import { automaticNumberText } from '../../web/preview/automatic-number-text.mjs';
import assert from 'node:assert/strict';
import { attachHwp5PageAreas, hwp5PageArea } from '../../web/preview/hwp5-page-area-content.mjs';
import { projectHwp5ColumnFlow } from '../../web/preview/hwp5-column-flow.mjs';

const source = {
  kind: 'header',
  owner_node: 1,
  list_node: 2,
  paragraph_count: 1,
  control_attributes: 0,
  list_attributes: 0,
  list_unknown: 0,
  width: 42520,
  height: 4252,
  text_references: 0,
  number_references: 0,
  control_extra_bytes: 4,
  control_extra_nonzero: false,
  list_extra_bytes: 16,
  list_extra_nonzero: false,
};
test('page area mapping preserves source flags and refuses unknown semantics', () => {
  assert.deepEqual(
    hwp5PageArea({ ...source, control_extra_nonzero: true, control_instance_id: 0xffffffff }),
    hwp5PageArea(source),
  );
  for (const [flags, apply] of [
    [0, 'both'],
    [1, 'even'],
    [2, 'odd'],
  ])
    for (const [alignment, name] of [
      [0, 'top'],
      [32, 'center'],
      [64, 'bottom'],
    ]) {
      const row = { ...source, control_attributes: flags, list_attributes: alignment };
      assert.deepEqual(hwp5PageArea(row), {
        owner_node: 1,
        list_node: 2,
        apply,
        width: 42520,
        height: 4252,
        vertical_alignment: name,
      });
    }
  for (const patch of [
    { control_attributes: 3 },
    { control_attributes: 7 },
    { control_attributes: 0x100000000 },
    { list_attributes: 96 },
    { list_unknown: null },
    { text_references: 1 },
    { width: 0 },
    { list_extra_bytes: 15 },
    { control_extra_nonzero: true },
  ])
    assert.throws(() => hwp5PageArea({ ...source, ...patch }));
});
test('page area attachment preflights current owner and clears stale inventory', () => {
  const content = {
    currentParagraphFlows: [
      { section: 0, paragraph: 1, host: 'header', list_node: 2, parent_node: 1 },
    ],
    pageAreaSources: ['stale'],
  };
  attachHwp5PageAreas({ pageAreaSources: () => [source] }, content);
  assert.deepEqual(content.pageAreaSources, [{ ...source, section: 0 }]);
  assert.deepEqual(content.pageAreaSourceErrors, []);
  for (const rows of [
    [source, source],
    [{ ...source, list_node: 3 }],
    [source, { ...source, owner_node: 3, list_node: 4 }],
    [],
  ]) {
    attachHwp5PageAreas({ pageAreaSources: () => rows }, content);
    assert.equal(content.pageAreaSources.length, 0);
    assert.equal(content.pageAreaSourceErrors.length, 1);
  }
  attachHwp5PageAreas(null, content);
  assert.deepEqual(content.pageAreaSourceErrors, []);
  assert.deepEqual(content.pageAreaSources, []);
});

test('zero page-area height remains explicit in HWP5 projection', () => {
  const input = { ...source, height: 0 },
    before = structuredClone(input);
  assert.equal(hwp5PageArea(input).height, 0);
  assert.deepEqual(input, before);
});

test('header and footer application uses only table 141 page bits and retains raw flags', () => {
  for (const kind of ['header', 'footer']) {
    for (const high of [4, 0x3a0074, 0xfffffffc]) {
      for (const [low, apply] of ['both', 'even', 'odd'].entries()) {
        const row = Object.freeze({ ...source, kind, control_attributes: high + low });
        const area = hwp5PageArea(row);
        assert.equal(area.apply, apply);
        assert.equal(area.uninterpreted_control_bits, high);
        assert.equal(row.control_attributes, high + low);
      }
      assert.throws(() => hwp5PageArea({ ...source, kind, control_attributes: high + 3 }));
    }
  }
});

test('a plain page-area column begins in its own list, never the body', () => {
  const column = {
    section: 0,
    current_paragraph: 1,
    current_unit: 0,
    display_unit: 0,
    display_end: 1,
    flags: 0x1004,
    count: 1,
    kind: 0,
    direction: 0,
    same_width: true,
    spacing: 0,
    columns: [],
    line_type: 0,
    line_width: 0,
    color: 0,
    extra_bytes: 0,
  };
  const project = (host, declaration = column, flags = 2, text = '\ufffc가', native = {}) =>
    projectHwp5ColumnFlow(
      {
        paragraphs: [{ section: 0, paragraph: 1, text }],
        currentParagraphFlows: [
          {
            section: 0,
            paragraph: 1,
            host,
            parent_node: 1,
            list_node: 2,
            break_flags: flags,
            ...native,
          },
        ],
        columnDisplaySources: declaration ? [declaration] : [],
        pageAreaSources: [{ ...source, section: 0, kind: host }],
      },
      { pageAreas: true },
    );
  for (const host of ['header', 'footer']) {
    const [row] = project(host);
    assert.equal(row.page_area.list_node, 2);
    assert.equal(row.single_column, true);
    assert.equal(row.column_declaration, null);
    assert.deepEqual(row.column_changes, []);
    assert.equal(row.break_flags, 2);
    assert.throws(() => project(host, null));
    assert.throws(() => project(host, column, 0));
    const native = { source_node: 3, generated: false, top_level: false };
    const linked = { ...column, paragraph_node: 3, source_node: 7 };
    const [exported] = project(host, linked, 0, undefined, native);
    assert.equal(exported.break_flags, 0);
    assert.equal(exported.column_declaration, null);
    for (const mismatch of [
      { paragraph_node: 4 },
      { source_node: 3 },
      { spacing: 3 },
      { count: 2 },
      { display_unit: 1 },
    ])
      assert.throws(
        () => project(host, { ...linked, ...mismatch }, 0, undefined, native),
        /UnsupportedHwp5PageAreaFlow/,
      );
    assert.throws(
      () => project(host, linked, 0, undefined, { ...native, generated: true }),
      /UnsupportedHwp5PageAreaFlow/,
    );
    assert.throws(() => project(host, column, 6));
    assert.throws(() => project(host, column, 2, '가'));
    for (const patch of [
      { count: 2 },
      { direction: 1 },
      { kind: 1 },
      { same_width: false },
      { spacing: 2 },
      { flags: 0x1008 },
      { columns: [{}] },
      { display_unit: 1 },
      { current_unit: 1 },
      { display_end: 2 },
      { line_type: 1 },
      { line_width: 1 },
      { extra_bytes: 1 },
    ])
      assert.throws(() => project(host, { ...column, ...patch }), /UnsupportedHwp5PageAreaFlow/);
  }
});

test('a PAGE field in a repeated table cell uses its own page, not the saved number', () => {
  const number = {
    control_node: 108,
    paragraph: 14,
    source_unit: 0,
    current_unit: 0,
    attributes: 0,
    kind: 0,
    shape: 0,
    superscript: false,
    number: 1,
    symbol: 0,
    prefix: 0,
    suffix: 0,
    extra_bytes: 0,
    extra_nonzero: false,
  };
  function field(host, { nested = false, change = () => {}, patch = {} } = {}) {
    const editor = {
      sectionCount: () => 1,
      automaticNumberSources: () => [{ ...number, ...patch }],
    };
    const content = {
      paragraphs: [
        {
          section: 0,
          paragraph: 14,
          text: '\ufffc',
          sourceOffsets: [
            { at: 0, source: 0 },
            { at: 1, source: 8 },
          ],
          tableCell: { tableNode: 102, listNode: 103 },
        },
      ],
      tables: [
        {
          section: 0,
          tableNode: 102,
          hostParagraph: 13,
          cells: [{ listNode: 103, paragraphs: [14] }],
        },
      ],
      currentParagraphFlows: [
        { section: 0, paragraph: 14, host: 'table_cell', list_node: 103 },
        { section: 0, paragraph: 13, host },
      ],
    };
    if (nested) {
      content.paragraphs.push({
        section: 0,
        paragraph: 13,
        tableCell: { tableNode: 60, listNode: 61 },
      });
      Object.assign(content.currentParagraphFlows[1], { host: 'table_cell', list_node: 61 });
      content.currentParagraphFlows.push({ section: 0, paragraph: 10, host });
      content.tables.push({
        section: 0,
        tableNode: 60,
        hostParagraph: 10,
        cells: [{ listNode: 61, paragraphs: [13] }],
      });
    }
    content.paragraphs.push({ section: 0, paragraph: nested ? 10 : 13 });
    change(content);
    attachHwp5AutomaticNumbers(editor, content);
    assert.deepEqual(content.automaticNumberErrors, []);
    return content.paragraphs[0];
  }
  for (const host of ['header', 'footer']) {
    for (const nested of [false, true]) {
      const p = field(host, { nested });
      assert.equal(automaticNumberText(p, 0, 12), '12');
      assert.equal(automaticNumberText(p, 0), '1');
      assert.equal(automaticNumberText(p, 0, 9), '9');
      assert.equal(p.automaticNumbers[0].hwp5Source.number, 1);
    }
  }
  // 표 셀 속 글상자의 번호는 글상자 본문과 표 양쪽의 연결이 모두 필요하다.
  const textbox = (c) => {
    delete c.paragraphs[0].tableCell;
    c.paragraphs.push({
      section: 0,
      paragraph: 15,
      text: '\ufffc',
      tableCell: { tableNode: 102, listNode: 103 },
    });
    c.tables[0].cells[0].paragraphs = [15];
    Object.assign(c.currentParagraphFlows[0], {
      host: 'drawing',
      list_node: 120,
      parent_node: 119,
    });
    c.currentParagraphFlows.push({
      section: 0,
      paragraph: 15,
      host: 'table_cell',
      list_node: 103,
      source_node: 116,
    });
    c.hwp5Drawings = [
      {
        section: 0,
        componentNode: 119,
        controlNode: 118,
        hostParagraph: 15,
        anchorUnit: 0,
        anchor: { paragraph: 15, control_node: 118, component_node: 119 },
        source: { paragraph_node: 116, component_node: 119, control_node: 118 },
      },
    ];
    c.hwp5DrawingBodies = [
      {
        section: 0,
        kind: 'body',
        controlNode: 118,
        ownerNode: 119,
        listNode: 120,
        paragraphs: [14],
      },
    ];
  };
  for (const host of ['header', 'footer', 'body']) {
    const p = field(host, { change: textbox });
    assert.equal(automaticNumberText(p, 0, 12), host === 'body' ? '1' : '12');
    assert.equal(automaticNumberText(p, 0), '1');
  }
  for (const breakLink of [
    (c) => c.hwp5Drawings[0].section++,
    (c) => c.hwp5Drawings[0].source.paragraph_node++,
    (c) => c.hwp5Drawings[0].anchor.paragraph++,
    (c) => c.hwp5Drawings[0].anchorUnit++,
    (c) => c.hwp5Drawings.push(c.hwp5Drawings[0]),
    (c) => c.hwp5DrawingBodies[0].listNode++,
    (c) => c.hwp5DrawingBodies[0].paragraphs.pop(),
    (c) => (c.hwp5DrawingBodies[0].kind = 'caption'),
    (c) => (c.tables[0].hostParagraph = 14),
  ]) {
    const p = field('header', {
      change(c) {
        textbox(c);
        breakLink(c);
      },
    });
    assert.equal(automaticNumberText(p, 0, 12), '1');
  }
  for (const host of ['body', 'master_page', 'footnote'])
    assert.equal(automaticNumberText(field(host), 0, 12), '1');
  for (const change of [
    (c) => c.tables[0].section++,
    (c) => (c.tables[0].cells[0].paragraphs = []),
    (c) => c.tables.push(c.tables[0]),
    (c) => (c.tables[0].hostParagraph = 14),
    (c) => c.currentParagraphFlows[0].list_node++,
    (c) => c.currentParagraphFlows.push(c.currentParagraphFlows[1]),
  ])
    assert.equal(automaticNumberText(field('footer', { change }), 0, 12), '1');
  assert.equal(
    automaticNumberText(field('header', { patch: { kind: 3, attributes: 3 } }), 0, 12),
    '1',
  );
});
