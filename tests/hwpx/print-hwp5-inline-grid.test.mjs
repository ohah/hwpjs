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

test('plain Malgun cell label keeps the measured square spacing only for the proven style', () => {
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
  for (const mutate of [
    (c) => (c.paragraphs[4].tableCell = null),
    (c) => c.paragraphs[4].characterRanges[0].end--,
    (c) => c.characterFontMetrics.find((s) => s.id === 13).values.ratio[0]--,
    (c) => (c.characterShapes.find((s) => s.id === 13).bold = true),
    (c) => c.characterFontReferences.find((s) => s.id === 13).fontIds[5]++,
  ]) {
    const altered = structuredClone(content);
    mutate(altered);
    assert.equal(labelWidth(altered)[1], null, String(mutate));
  }
});
