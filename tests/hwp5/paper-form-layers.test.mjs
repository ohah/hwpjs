import test from 'node:test';
import assert from 'node:assert/strict';
import { paperFormColumnBreak } from '../../web/preview/paper-form-columns.mjs';
import { paperFormLayers } from '../../web/preview/hwp5-paper-form.mjs';
import { updatePageLayoutStatus } from '../../web/preview/page-layout-status.mjs';

function paperForm() {
  const zero = [0, 0, 0, 0];
  const common = {
    geometry: { treat_as_character: false },
    position: { flags: [false, true, true, null], relations: zero },
    flow: { text_wrap: 0, text_flow: 0, outside_margins: zero },
  };
  const host = { section: 2, hostParagraph: 1 };
  return {
    format: 'hwp5',
    paragraphs: [
      { section: 2, paragraph: 1, text: '\ufffc'.repeat(5) },
      {
        section: 2,
        paragraph: 2,
        text: '\ufffc',
        paragraphShape: { modernSpacing: { attributes: 1, value: 0 } },
      },
    ],
    paragraphFlows: [
      {
        section: 2,
        paragraph: 2,
        host: 'body',
        break_flags: 10,
        column_break: true,
        multicolumn_break: true,
        single_column: true,
        page_break: false,
        column_changes: [{ unit: 0 }],
      },
    ],
    tables: [0, 1].map((anchorUnit) => ({
      ...host,
      anchorUnit,
      tableNode: anchorUnit + 10,
      sourceGeometry: {
        geometry: common.geometry,
        allow_overlap: true,
        flow_with_text: true,
        affect_line_spacing: false,
        vertical_relative: 0,
        horizontal_relative: 0,
        vertical_alignment: 0,
        horizontal_alignment: 0,
        text_wrap: 0,
        text_flow: 0,
        out_margin: zero,
      },
    })),
    polygons: [{ ...host, anchorUnit: 2, source: { ...common, hwp5Polygon: true } }],
    drawings: [{ ...host, anchorUnit: 3, source: { ...common, text: {} } }],
    pictures: [
      {
        section: 2,
        paragraph: 1,
        anchorUnit: 4,
        geometry: { treatAsCharacter: false },
        position: common.position,
        flow: { textWrap: 0, textFlow: 0, outsideMargins: zero },
      },
    ],
  };
}

test('paper form layers retain the document flags and use only the polygon mark for zero width', () => {
  const source = paperForm(),
    before = structuredClone(source);
  const result = paperFormLayers(source);
  assert.deepEqual(
    result.tables.map((t) => t.sourceGeometry.text_wrap),
    [3, 3],
  );
  assert.equal(result.drawings[0].source.flow.text_wrap, 3);
  assert.equal(result.pictures[0].flow.textWrap, 2);
  assert.equal(result.polygons[0].source.flow.text_wrap, 2);
  assert.deepEqual(result.paragraphs[0].floatingPolygonUnits, [2]);
  assert.equal(result.paragraphFlows[0].column_break, false);
  assert.deepEqual(source, before);
  const status = {};
  for (const approximatePaperForm of [true, false]) {
    updatePageLayoutStatus(status, { rows: [{ kind: 'text' }], approximatePaperForm });
    assert.equal(status.textContent.includes('종이 기준으로 근사 배치'), approximatePaperForm);
  }
});

test('paper form keeps explicit breaks on text, nonzero lines, multiple columns and page breaks', () => {
  for (const change of [
    ({ paragraphs: p }) => (p[1].text += '가'),
    ({ paragraphs: p }) => (p[1].paragraphShape.modernSpacing.value = 200),
    ({ paragraphFlows: f }) => (f[0].single_column = false),
    ({ paragraphFlows: f }) => (f[0].column_changes[0].unit = 1),
    ({ paragraphFlows: f }) => (f[0].break_flags = 8),
    ({ paragraphFlows: f }) => (f[0].page_break = true),
  ]) {
    const input = paperForm();
    change(input);
    assert.deepEqual(paperFormLayers(input).paragraphFlows, input.paragraphFlows, String(change));
  }
});

test('paper form needs common body ownership and explicit permission to overlap on paper', () => {
  for (const change of [
    (c) => (c.format = 'hwpx'),
    (c) => (c.tables[0].parentTableNode = 14),
    (c) => (c.tables[0].sourceGeometry.allow_overlap = false),
    (c) => (c.tables[0].sourceGeometry.vertical_relative = 2),
    (c) => (c.tables[0].hostParagraph = 2),
    (c) => (c.paragraphs[0].tableCell = {}),
    (c) => (c.paragraphs[0].text = '글'),
    (c) => c.polygons[0].section++,
    (c) => c.polygons.push(c.polygons[0]),
    (c) => (c.pictures[0].caption = {}),
    (c) => (c.pictures[0].flow.textWrap = 1),
    (c) => (c.drawings[0].source.position.flags[2] = false),
    (c) => (c.drawings[0].source.geometry.treat_as_character = true),
  ]) {
    const input = paperForm();
    change(input);
    assert.equal(paperFormLayers(input), null, String(change));
  }
});

test('paper labels wrap at a column change below an enclosing polygon', () => {
  const form = paperForm();
  const content = paperFormLayers(form);
  const polygon = content.polygons[0];
  assert.equal(polygon.source.paperFormWrap, true);
  polygon.source.polygon_closed = true;
  polygon.source.rendering_polygon = [
    [0, 0],
    [7000, 0],
    [7000, 8000],
    [0, 8000],
    [0, 0],
  ];
  polygon.source.geometry = {
    treat_as_character: false,
    width_relative: 4,
    height_relative: 2,
    width: 7000,
    height: 8000,
    horizontal_offset: 500,
    vertical_offset: 1000,
  };
  content.pageSettings = [
    {
      section_ordinal: 2,
      width: 8000,
      height: 10000,
      margin: { left: 0, right: 300, top: 0, bottom: 0 },
    },
  ];
  content.characterShapes = [{ id: 5, height: 200 }];
  const body = { paragraphFlows: [{ section: 2, paragraph: 1, host: 'body' }], paragraphs: [] };
  content.drawings = [];
  for (const count of [2, 3]) {
    const columns = {
      count,
      same_size: false,
      direction: 'left',
      sizes: Array.from({ length: count }, () => ({ width: 1500, gap: 0 })),
    };
    for (let mark = 0; mark <= count; mark++) {
      const paragraph = body.paragraphFlows.length + 1;
      const key = { section: 2, paragraph };
      body.paragraphFlows.push({
        ...key,
        host: 'body',
        column_declaration: columns,
        column_break: !mark,
        column_changes: mark ? [] : [{ unit: 0, declaration: columns }],
      });
      body.paragraphs.push({
        ...key,
        text: '\ufffc',
        characterRanges: [{ charShapeId: 5 }],
        paragraphShape: {
          modernSpacing: mark ? { attributes: 0, value: 100 } : { attributes: 1, value: 0 },
        },
      });
      if (mark)
        content.drawings.push({
          hostParagraph: paragraph,
          section: 2,
          source: {
            text: true,
            geometry: { treat_as_character: false },
            position: { relations: [0, 0, 0, 0] },
          },
        });
    }
  }
  const before = structuredClone(body);
  // Exactly five lines fit, then the frame moves down a single unit.
  assert.equal(paperFormColumnBreak(content, body), null);
  // With a wider last area the balanced lines alone would still fit.
  // The trailing anchors have no subsequent column change to balance them.
  const wide = structuredClone(body);
  for (const f of wide.paragraphFlows.slice(4)) {
    f.column_declaration.count = 4;
    f.column_declaration.sizes = Array.from({ length: 4 }, () => ({ width: 1350, gap: 0 }));
  }
  polygon.source.geometry.vertical_offset++;
  assert.equal(paperFormColumnBreak(content, wide)[4].page_break, true);
  const split = paperFormColumnBreak(content, body);
  assert.deepEqual(
    split.map((f, i) => (f === body.paragraphFlows[i] ? null : i)).filter((i) => i !== null),
    [4],
  );
  assert.equal(split[4].page_break, true);
  assert.equal(split[4].column_break, false);
  assert.equal(split[4].column_declaration, body.paragraphFlows[4].column_declaration);
  assert.deepEqual(body, before);
  for (const change of [
    (c, b) => (b.paragraphs.at(-1).text = '일반 본문'),
    (c, b) => (b.paragraphFlows[4].page_break = true),
    (c) => (c.polygons[0].source.paperFormWrap = false),
    (c) => c.polygons[0].source.rendering_polygon[1][1]++,
    (c) => (c.polygons[0].source.position.relations[0] = 1),
    (c) => c.drawings.pop(),
    (c) => (c.characterShapes.length = 0),
  ]) {
    const [c, b] = structuredClone([content, body]);
    change(c, b);
    assert.equal(paperFormColumnBreak(c, b), null, String(change));
  }
});
