import test from 'node:test';
import assert from 'node:assert/strict';
import { tableSemanticFillProjection } from '../../web/preview/table-semantic-fill-source.mjs';
import { selectedFillPlan } from '../../web/preview/selected-fill-plan.mjs';
// Own canonical writer shape: <winBrush faceColor="#123456"/> in an owned header resource.
function own() {
  const node = {
    kind: 'win_brush',
    brush_index: 0,
    parent_node_index: null,
    element_index: 30,
    raw: ['#123456', ...Array(18).fill(null)],
    attribute_bytes: 7,
    other_attributes: 0,
    unknown_enums: 0,
    non_six_hex_colors: 0,
    direct_children: 0,
    recognized_children: 0,
  };
  const brush = {
    part_kind: 'header',
    part_item_index: 0,
    section_ordinal: null,
    element_index: 29,
    parent_element_index: 24,
    child_counts: [1, 0, 0],
    other_attributes: 0,
    direct_children: 1,
  };
  const value = { node: 30, field: 'winBrush.faceColor', rgb: 0x123456 };
  return {
    node: 24,
    fill_node: 29,
    unknown_attributes: 0,
    unknown_children: 0,
    source_color_profile: { id: 'hwpjs-authored-v1-rgb24', encoding: 'rgb24' },
    semantic_fill_colors: [value],
    semantic_face_colors: [{ ...value }],
    fill_report: {
      header_and_sections: 1,
      master_pages: 0,
      brushes: [brush],
      nodes: [node],
      kind_counts: [1, 0, 0, 0, 0],
      other_attributes: 0,
      unknown_enums: 0,
      non_six_hex_colors: 0,
      attribute_bytes: 7,
      direct_children: 1,
      color_count_mismatch: 0,
    },
  };
}
function selected(style) {
  const r = style.fill_report;
  return { state: 'selected', report: r, brush: r.brushes[0], nodes: r.nodes };
}
function plan(style) {
  const s = selected(style),
    p = tableSemanticFillProjection(style, s);
  return p.state === 'ready' ? selectedFillPlan(s, p.project) : p;
}
test('authored sole-faceColor table brush reads saved opaque RGB without mutating source', () => {
  const s = own(),
    before = structuredClone(s);
  assert.deepEqual(plan(s), { state: 'solid', color: '#123456' });
  assert.deepEqual(s, before);
});
test('the producer does not decide whether the brush can be drawn', () => {
  for (const id of ['standard-rgb24', 'hangul-10.0.0.5060-xml1.2']) {
    const s = own();
    s.source_color_profile = { id, encoding: 'colorref24' };
    s.fill_report.nodes[0].raw[1] = '#000000';
    s.semantic_fill_colors.push({ node: 30, field: 'winBrush.hatchColor', rgb: 0 });
    assert.deepEqual(plan(s), { state: 'solid', color: '#123456' });
  }
});
const negatives = {
  'explicit nonzero alpha': (s) => (s.fill_report.nodes[0].raw[3] = '1'),
  'hatch style without its color': (s) => (s.fill_report.nodes[0].raw[2] = 'HORIZONTAL'),
  'unknown brush attribute': (s) => (s.fill_report.brushes[0].other_attributes = 1),
  'unknown node attribute': (s) => (s.fill_report.nodes[0].other_attributes = 1),
  'node child': (s) => (s.fill_report.nodes[0].direct_children = 1),
  'mixed fill nodes': (s) =>
    s.fill_report.nodes.push({ ...s.fill_report.nodes[0], kind: 'img_brush', element_index: 31 }),
  'foreign part': (s) => (s.fill_report.brushes[0].part_kind = 'section'),
  'wrong owner': (s) => (s.fill_report.brushes[0].parent_element_index = 99),
  'missing semantic color': (s) => (s.semantic_fill_colors = []),
};
for (const [name, change] of Object.entries(negatives))
  test(name + ' is not a solid cell', () => {
    const s = own();
    change(s);
    assert.notEqual(plan(s).state, 'solid');
  });
test('a drawing reads the same brush, with or without alpha', () => {
  const s = own();
  for (const alpha of [null, '0']) {
    s.fill_report.nodes[0].raw[3] = alpha;
    assert.deepEqual(selectedFillPlan(selected(s)), { state: 'solid', color: '#123456' });
  }
});
