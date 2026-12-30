import { projectHwp5RootContent } from '../../web/preview/hwp5-root-content-projection.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { chartData } from './chart-display-wire-fixture.mjs';
import { previewHwp5ChartLayers } from '../../web/preview/hwp5-chart-layers.mjs';
import { inlineHwp5ChartIndex } from '../../web/preview/hwp5-chart-layers.mjs';
import { inlinePictureRowPlacement } from '../../web/preview/inline-picture-row-placement.mjs';
import { hwp5InlineChartFlow } from '../../web/preview/hwp5-inline-chart-flow.mjs';
const fixture = (name) =>
  JSON.parse(
    readFileSync(new URL('../fixtures/pie-table-flow/' + name + '-content.json', import.meta.url)),
  );
const measure = (text) => ({ width: text.length * 8, height: 16 });
const layout = (c) =>
  layoutHwp5PageContent(c, measure, undefined, { oversizeInlineTablePreview: true });
for (const stage of ['before', 'pending', 'reopened']) {
  test('actual public pie ' + stage + ' retains physical page flow and unchanged source', () => {
    const content = fixture(stage),
      before = structuredClone(content),
      result = layout(content);
    assert.equal(result.state, 'paginated', result.error);
    assert(result.pages.length > 0);
    assert.equal(content.pageSources[0].width, 59528);
    assert.deepEqual(content, before);
  });
}
for (const stage of ['pending', 'reopened']) {
  test(
    'actual ' +
      stage +
      ' has 25 table cells at default480 CSS px without losing chart unit2 paint boundary',
    () => {
      const content = fixture(stage),
        result = layout(content);
      assert.equal(result.state, 'paginated', result.error);
      assert.equal(result.boxes.length, 25);
      const left = Math.min(...result.boxes.map((b) => b.x)),
        right = Math.max(...result.boxes.map((b) => b.x + b.width));
      assert(Math.abs(right - left - 480) < 1e-8);
      const index = inlineHwp5ChartIndex(content),
        item = [...index.values()][0];
      assert.equal(item.picture.anchorUnit, 2);
      const rows = result.rows.filter(
        (r) =>
          r.kind === 'text' &&
          !r.createdCell &&
          r.section === 0 &&
          r.paragraph === 0 &&
          r.startUnit <= 2 &&
          r.endUnit > 2,
      );
      assert.equal(rows.length, 1, 'UniqueProjectedChartSourceRun');
      const placement = inlinePictureRowPlacement(item, rows[0], result.rows.indexOf(rows[0]));
      assert.equal(placement.state, 'placed', placement.error);
      assert(Math.abs(placement.rectangle.width - 20000 / 75) < 1e-8);
      assert.equal(placement.rectangle.height, 160);
      const painted = previewHwp5ChartLayers(content, result, result.width, () => ({
        value: { data: chartData() },
      }));
      assert.equal(painted.items.length, 1, JSON.stringify(painted.unavailable));
      assert.equal(painted.items[0].target.controlNode, item.picture.controlNode);
      assert.equal(painted.items[0].x, placement.rectangle.x);
      assert.equal(painted.items[0].y, placement.rectangle.y);
      assert(
        result.boxes.every((b) => b.y >= placement.rectangle.y + placement.rectangle.height - 1e-8),
        'TableMustNotOverlapChart',
      );
    },
  );
}
test('typed qualification refuses ambiguous anchor root mismatch and floating chart', () => {
  for (const mutate of [
    (c) => c.hwp5ChartTargets.push(structuredClone(c.hwp5ChartTargets[0])),
    (c) => (c.hwp5ChartTargets[0].anchorUnit = 1),
    (c) => (c.hwp5ChartTargets[0].frame.geometry.treat_as_character = false),
    (c) => c.hwp5Drawings[0].componentNode++,
    (c) => (c.hwp5ChartTargets[0].error_name = 'unproved'),
  ]) {
    const c = fixture('pending');
    mutate(c);
    assert.equal(hwp5InlineChartFlow(c).state, 'unavailable');
    assert.equal(layout(c).state, 'unavailable');
  }
});
test('unknown control remains rejected rather than hidden by chart feed', () => {
  const c = fixture('pending');
  c.paragraphs[0].text += '\ufffc';
  assert.equal(layout(c).state, 'unavailable');
});

test('page geometry stays identical across actual before pending and reopened snapshots', () => {
  const before = layout(fixture('before'));
  for (const stage of ['pending', 'reopened']) {
    const result = layout(fixture(stage));
    assert.equal(result.state, 'paginated', result.error);
    assert.equal(result.pages.length, before.pages.length);
    assert.deepEqual(result.pages, before.pages);
    assert(!result.rows.some((r) => r.kind === 'meta'));
  }
});

function captionedChart(gap = 850) {
  const c = fixture('before'),
    root = c.hwp5Drawings[0];
  root.source.flags |= 1 << 29;
  c.hwp5ChartTargets[0].owner.geometry.flags = root.source.flags;
  const controlNode = root.controlNode,
    listNode = 12;
  const source = {
    kind: 'caption',
    control_node: controlNode,
    owner_node: controlNode,
    list_node: listNode,
    paragraph_count: 2,
    attributes: 0,
    unknown: 0,
    extra_bytes: 14,
    extra_nonzero: true,
    margins: null,
    last_width: null,
    body_extra_bytes: null,
    caption: {
      flags: 3,
      width: 8504,
      gap,
      max_text_width: 0xffffffff,
      extra_bytes: 0,
      extra_nonzero: false,
    },
  };
  c.hwp5DrawingBodies = [
    {
      section: 0,
      kind: 'caption',
      controlNode,
      ownerNode: controlNode,
      listNode,
      paragraphs: [1, 2],
      source,
    },
  ];
  for (const paragraph of [1, 2]) {
    c.paragraphs.push({
      section: 0,
      paragraph,
      editable: false,
      selectionOwner: null,
      text: 'Figure ' + paragraph,
      paragraphShape: c.paragraphs[0].paragraphShape,
      characterRanges: [],
    });
    c.currentParagraphFlows.push({
      ...c.currentParagraphFlows[0],
      paragraph,
      top_level: false,
      host: 'drawing',
      source_node: 12 + paragraph,
      template_node: 12 + paragraph,
      parent_node: controlNode,
      list_node: listNode,
    });
  }
  return c;
}

test('bottom caption keeps both native list members and adds its declared gap only once', () => {
  const input = captionedChart(),
    before = structuredClone(input);
  const reader = projectHwp5RootContent(input);
  assert.equal(reader.state, 'projected', reader.error);
  assert.equal(reader.content.hwp5DrawingBodies, input.hwp5DrawingBodies);
  assert.equal(reader.content.currentParagraphFlows, input.currentParagraphFlows);
  assert.equal(reader.content.paragraphs[1].selectionOwner, null);
  const l = layout(reader.content),
    plain = layout(captionedChart(0));
  for (const result of [l, plain]) {
    assert.equal(result.state, 'paginated', result.error);
    assert.deepEqual(
      result.rows.filter((r) => r.kind === 'text').map((r) => r.paragraph),
      [0, 1, 2],
    );
  }
  const y = (result, id) => result.rows.find((r) => r.kind === 'text' && r.paragraph === id).y;
  for (const id of [1, 2]) assert(Math.abs(y(l, id) - y(plain, id) - 850 / 75) < 1e-6);
  assert.deepEqual(input, before);
});

test('an ambiguous, displaced or unsupported chart caption cannot enter the body', () => {
  for (const change of [
    (c) => c.currentParagraphFlows[1].parent_node++,
    (c) => (c.paragraphs[1].selectionOwner = 'section:0:body'),
    (c) => (c.hwp5DrawingBodies = [null]),
    (c) => (c.hwp5DrawingBodies[0].source.caption.flags = 7),
    (c) => c.currentParagraphFlows[2].list_node++,
    (c) => c.hwp5DrawingBodies[0].paragraphs.reverse(),
    (c) => c.hwp5DrawingBodies[0].source.paragraph_count--,
    (c) => (c.hwp5DrawingBodies[0].source.caption.flags = 0),
    (c) => (c.hwp5DrawingBodies[0].source.caption.gap = -1),
    (c) => (c.currentParagraphFlows[1].break_flags = 1),
    (c) => c.hwp5Drawings.push(structuredClone(c.hwp5Drawings[0])),
    (c) => c.hwp5DrawingBodies.push(structuredClone(c.hwp5DrawingBodies[0])),
    (c) => {
      c.hwp5Drawings[0].source.flags &= ~(1 << 29);
      c.hwp5ChartTargets[0].owner.geometry.flags = c.hwp5Drawings[0].source.flags;
    },
  ]) {
    const c = captionedChart();
    change(c);
    assert.equal(layout(c).state, 'unavailable', String(change));
  }
});
