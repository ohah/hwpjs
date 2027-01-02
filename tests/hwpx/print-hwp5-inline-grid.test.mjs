import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { matchesHwp5InlineGridOutput } from '../../web/preview/hwp5-inline-grid-output.mjs';
import { projectOpaqueHwp5Tables } from '../../web/preview/hwp5-opaque-table-preview.mjs';
import {
  withHwp5LineOverlayAnchors,
  hasOnlyHwp5TableLineOverlays,
} from '../../web/preview/hwp5-line-overlay-anchors.mjs';
import {
  cellOverlayPosition,
  cellGroupOwner,
  cellGroupWithinPage,
} from '../../web/preview/hwp5-cell-overlays.mjs';
import { attachHwp5Lines } from '../../web/preview/hwp5-line-content.mjs';
import { previewLineLayers } from '../../web/preview/line-layers.mjs';
import { linePaintPoints } from '../../web/preview/line-paint.mjs';
import { indexPrintLines } from '../../web/preview/print-page-scene.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { createMeasuredFontWidth } from '../../web/preview/measured-font-width.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const reader = createReaderRuntime({ wasmModule });
const content = await (async () => {
  try {
    const bytes = await readFile(new URL('fixtures/software.hwp', root));
    const result = await reader.request({ kind: 'load', format: 'hwp5', bytes });
    assert.equal(result.kind, 'load', result.error);
    return result.content;
  } finally {
    await reader.dispose();
  }
})();
const measure = (text) => text.length * 8;
const output = () => layoutHwp5PageContent(content, measure, 20000, { documentOutput: true });

test('a complete inline grid qualifies for output without dropping the opaque source diagnostic', () => {
  const preview = layoutHwp5PageContent(content, measure);
  assert.equal(preview.sourceCoverage, 'incomplete');
  assert.throws(() => planPrintRaster(preview), /IncompletePrintLayout/);
  const layout = output();
  assert.equal(layout.state, 'paginated', layout.error);
  assert.equal(layout.boxes.filter((b) => b.tableNode === 22).length, 24);
  assert.deepEqual(layout.observedInlineGridSources, preview.unverifiedTableSources);
  assert.equal(content.tableGeometryErrors[0].unknownTableFlags, 0x02000000);
  assert.equal(content.tables[0].layoutSource.table_flags, 0x06000006);
  assert.equal(content.tables[0].sourceGeometry, undefined);
  const { pages } = planPrintRaster(layout);
  const layers = previewLineLayers(content, layout);
  const lines = indexPrintLines(pages, content, layers);
  assert.deepEqual(
    lines
      .flat()
      .map((item) => [
        item.pageOrdinal,
        item.line.anchorUnit,
        linePaintPoints(item.line, item.origin),
      ]),
    [
      [
        0,
        3,
        [
          [255, 173],
          [267, 187],
        ],
      ],
      [
        0,
        4,
        [
          [266, 186],
          [282, 171],
        ],
      ],
    ],
  );
  assert.throws(
    () => indexPrintLines(pages, content, { ...layers, front: layers.front.slice(1) }),
    /PrintLinePaintIncomplete/,
  );
});

test('only unfragmented source tracks with an exact current host, grid and sheet qualify', () => {
  const { content: projected, unverified } = projectOpaqueHwp5Tables(content);
  const layout = output();
  const match = (c, l, e = unverified) => matchesHwp5InlineGridOutput(c, l, e);
  assert.equal(match(projected, layout), true);
  assert.equal(match(projected, layout, [...unverified, ...unverified]), false);
  for (const mutate of [
    (t) => (t.layoutSource.table_flags |= 0x10000000),
    (t) => t.layoutSource.width++,
    (t) => t.layoutSource.zone_count++,
    (t) => t.anchorSource.control_node++,
    (t) => (t.cells[0].layoutSource.header = true),
    (t) => t.cells[0].columnSpan--,
    (t) => t.cells[1].rowSpan++,
    (t) => (t.cells[1].listNode = t.cells[0].listNode),
    (t) => t.cells[2].width--,
  ]) {
    const table = structuredClone(projected.tables[0]);
    mutate(table);
    assert.equal(match({ ...projected, tables: [table] }, layout), false, String(mutate));
  }
  for (const mutate of [
    (l) => (l.boxes[0].x += 0.001),
    (l) => l.boxes[0].height++,
    (l) => l.boxes[0].pageOrdinal++,
    (l) => (l.boxes[0].pageClip = {}),
    (l) => l.boxes.splice(1, 1),
    (l) => l.tableAnchors[0].anchorUnit--,
    (l) => l.rows.find((r) => r.inlineTableAnchor).inlineTableAnchor.width++,
    (l) => (l.pages[0].paper.width = 100),
  ]) {
    const altered = structuredClone(layout);
    mutate(altered);
    assert.equal(match(projected, altered), false, String(mutate));
  }
});

test('a protected table host accepts only directly anchored nonreserving paper lines', () => {
  const projected = withHwp5LineOverlayAnchors(projectOpaqueHwp5Tables(content).content);
  assert.equal(hasOnlyHwp5TableLineOverlays(projected), true);
  for (const mutate of [
    (c) => (c.format = 'hwpx'),
    (c) => c.floatingDrawingAnchors.pop(),
    (c) => c.lines.push(c.lines[0]),
    (c) => c.lines[0].anchorUnit++,
    (c) => (c.lines[0].groupContext = {}),
    (c) => (c.lines[0].placement.flow.textWrap = 2),
    (c) => c.lines[0].placement.position.relations[1]++,
    (c) => (c.lines[0].placement.position.flags[0] = true),
  ]) {
    const altered = structuredClone(projected);
    mutate(altered);
    assert.equal(hasOnlyHwp5TableLineOverlays(altered), false, String(mutate));
  }
});

test('paper diagonal paint rejects changed attributes, nonidentity, scale and stale points', () => {
  for (const mutate of [
    (c) => c.hwp5Drawings[0].source.component_attributes++,
    (c) => c.hwp5Drawings[0].source.current_height++,
    (c) => c.hwp5DrawingComponents[0].rotation_x++,
    (c) => c.hwp5DrawingMatrices[0].bits[1][0]++,
    (c) => c.hwp5DrawingMatrices[0].owner_node++,
    (c) => c.lines[0].rawSource.raw_points[1][0]++,
    (c) => c.lines[0].rawSource.points[0][0]++,
  ]) {
    const c = structuredClone(content);
    mutate(c);
    const endpoints = c.lines.map((line) => line.rawSource);
    attachHwp5Lines({ drawingLineEndpoints: () => endpoints }, c);
    assert.equal(c.lines.length, 0, String(mutate));
    assert.equal(c.lineErrors[0].error, 'UnsupportedHwp5LinePaint');
  }
});

test('a label in plain Malgun Gothic takes the squares that Hancom Office gives it', () => {
  const labelWidth = (c) => {
    const p = c.paragraphs.find((p) => p.text.includes('전공동아리'));
    const shape = c.characterShapes.find((s) => s.id === p.characterRanges[0].charShapeId);
    const measureWidth = createMeasuredFontWidth(c);
    return Array.from(p.text, (ch, i) => measureWidth(shape, p, i, 'text', ch, '11pt sans-serif'));
  };
  const widths = labelWidth(content);
  const em = (11 * 96) / 72;
  const span = (a, b) => widths.slice(a, b).reduce((sum, w) => sum + w, 0) / em;
  assert.ok(Math.abs(span(1, 10) - 7.5) < 1e-9);
  assert.ok(Math.abs(span(10, 16) - 4) < 1e-9);
});

test('a paragraph relative group in a table cell must fit the current page', () => {
  const host = { section: 0, paragraph: 89, text: '\ufffc', tableCell: { tableNode: 393 } };
  const root = {
    section: 0,
    componentNode: 404,
    hostParagraph: 89,
    anchorUnit: 0,
    source: { kind_id: 0x24636f6e, flags: 0x046a6310 },
  };
  const drawing = {
    section: 0,
    hostParagraph: 89,
    anchorUnit: 0,
    source: { group_context: { root_anchor: 404, parent_container: 404, depth: 1 } },
  };
  const content = { format: 'hwp5', paragraphs: [host], hwp5Drawings: [root] };
  const placement = {
    position: { relations: [2, 3, 0, 0], flags: [false, true, true, null] },
    geometry: {
      treat_as_character: false,
      width: 7500,
      height: 3000,
      horizontal_offset: 750,
      vertical_offset: 0,
    },
    flow: { text_wrap: 3 },
  };
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 89,
    tableNode: 393,
    x: 20,
    y: 40,
    referenceBoxes: { page: { x: 10, y: 10, width: 120, height: 100 } },
  };
  assert.equal(cellGroupOwner(content, drawing, placement), host);
  const fixed = structuredClone(placement);
  fixed.position.flags[2] = false;
  const fixedRoot = { ...root, source: { ...root.source, flags: 0x046a2310 } };
  const fixedContent = { ...content, hwp5Drawings: [fixedRoot] };
  assert.equal(cellGroupOwner(fixedContent, drawing, fixed), host);
  assert.equal(cellGroupOwner(content, drawing, fixed), null);
  assert.equal(cellGroupOwner(fixedContent, drawing, placement), null);
  assert.equal(cellOverlayPosition(fixed), false);
  assert.equal(cellOverlayPosition(placement), true);
  assert.equal(cellGroupWithinPage(host, placement, [row]), true);
  for (const rows of [
    [],
    [row, row],
    [{ ...row, x: 21 }],
    [{ ...row, y: 71 }],
    [{ ...row, tableNode: 392 }],
    [{ ...row, referenceBoxes: {} }],
  ])
    assert.equal(cellGroupWithinPage(host, placement, rows), false);
  for (const patch of [
    { format: 'hwpx' },
    { paragraphs: [host, host] },
    { hwp5Drawings: [{ ...root, anchorUnit: 1 }] },
    { paragraphs: [{ ...host, tableCell: null }] },
  ])
    assert.equal(cellGroupOwner({ ...content, ...patch }, drawing, placement), null);
  assert.equal(cellGroupOwner(content, drawing, { ...placement, flow: { text_wrap: 0 } }), null);
});

function observedLine({ grouped = false, brush = false } = {}, change = () => {}) {
  const c = structuredClone(content);
  const root = c.hwp5Drawings[0],
    style = c.hwp5DrawingStyles[0];
  const endpoint = c.lines[0].rawSource;
  c.hwp5Drawings = [root];
  c.hwp5DrawingStyles = [style];
  root.source.flags = grouped ? 0x042a2211 : 0x046a2000;
  root.source.component_attributes = 0;
  style.fileVersion = 0x05010001;
  style.border.attributes.raw = 0xc0010041;
  if (brush) {
    style.fill_flags = 1;
    style.pattern = { background: 0, foreground: 0, kind: -1 };
    style.alpha.pattern = 0;
  }
  if (grouped) {
    root.source.kind_id = 0x24636f6e;
    endpoint.owner_node = style.owner_node = root.componentNode;
    endpoint.component_node = style.component_node = root.componentNode + 1;
    endpoint.line_node = root.componentNode + 2;
    endpoint.points = [
      [22332, 1872],
      [15284, 3488],
    ];
    endpoint.raw_points = [
      [0, 0],
      [7048, 1616],
    ];
    const component = {
      component_node: endpoint.component_node,
      owner_node: root.componentNode,
      kind_id: 0x246c696e,
      second_id: null,
      attributes: 1,
      rotation_angle: 180,
      matrix_pairs: 2,
    };
    c.hwp5GroupGeometry = {
      state: 'projected',
      lineBindings: [
        {
          section: root.section,
          hostParagraph: root.hostParagraph,
          anchorUnit: root.anchorUnit,
          rootAnchor: root.componentNode,
          parentContainer: root.componentNode,
          lineNode: endpoint.component_node,
          component,
        },
      ],
    };
  }
  change(style, endpoint, c.hwp5GroupGeometry?.lineBindings[0]?.component, root.source);
  attachHwp5Lines({ drawingLineEndpoints: () => [endpoint] }, c);
  return c;
}

test('a scaled upright rule keeps the transformed endpoint behind the text', () => {
  const rule = (alter) =>
    observedLine({}, (style, endpoint, _group, source) => {
      Object.assign(source, {
        flags: 0x044a4700,
        component_attributes: 0x80000,
        original_width: 100,
        original_height: 100,
        width: 1,
        current_width: 1,
        height: 81000,
        current_height: 81000,
      });
      style.border.attributes.raw = 0xd1000041;
      Object.assign(endpoint, {
        attributes: 0,
        extra_bytes: 0,
        raw_points: [
          [0, 0],
          [100, 100],
        ],
        points: [
          [0, 0],
          [1, 81000.002],
        ],
      });
      alter?.(source, style, endpoint);
    });
  const c = rule();
  assert.deepEqual(c.lineErrors, []);
  assert.equal(c.lines[0].placement.flow.textWrap, 2);
  assert.deepEqual(c.lines[0].endpoints, [
    [0, 0],
    [1, 81000.002],
  ]);
  for (const alter of [
    (s) => (s.flags = 0x046a4000),
    (s) => s.current_height++,
    (s) => s.rotation_angle++,
    (s) => s.matrix_pairs++,
    (_s, style) => (style.border.attributes.raw = 0xc0000041),
    (_s, style) => style.shadow.kind++,
    (_s, _style, e) => e.points[0][1]++,
    (_s, _style, e) => e.points[1][0]++,
    (_s, _style, e) => e.points[1][1]++,
  ]) {
    const bad = rule(alter);
    assert.equal(bad.lines.length, 0, String(alter));
    assert.equal(bad.lineErrors[0]?.error, 'UnsupportedHwp5LinePaint');
  }
});

test('a mirrored group uses the native transformed endpoints exactly once', () => {
  const c = observedLine({ grouped: true });
  assert.deepEqual(c.lineErrors, []);
  assert.deepEqual(c.lines[0].endpoints, [
    [22332, 1872],
    [15284, 3488],
  ]);
  assert.deepEqual(c.lines[0].groupContext, {
    rootAnchor: c.hwp5Drawings[0].componentNode,
    parentContainer: c.hwp5Drawings[0].componentNode,
  });
  for (const patch of [{ rotation_angle: 90 }, { matrix_pairs: 0 }, { attributes: 4 }]) {
    const rejected = observedLine({ grouped: true }, (_s, _e, component) =>
      Object.assign(component, patch),
    );
    assert.equal(rejected.lineErrors[0]?.error, 'UnsupportedHwp5LinePaint');
  }
});

test('an opaque open arrow carries a brush only when its color matches the stroke', () => {
  const c = observedLine({ brush: true });
  assert.deepEqual(c.lineErrors, []);
  assert.equal(c.lines[0].state, 'reference_located');
  for (const change of [
    (s) => s.pattern.background++,
    (s) => s.alpha.pattern++,
    (s) => (s.pattern.kind = 0),
    (s) => (s.border.attributes.raw = 0xc0000041),
  ]) {
    const bad = observedLine({ brush: true }, change);
    assert.equal(bad.lineErrors[0]?.error, 'UnsupportedHwp5LinePaint');
  }
});
