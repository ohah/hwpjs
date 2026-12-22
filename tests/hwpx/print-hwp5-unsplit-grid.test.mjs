import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { projectOpaqueHwp5Tables } from '../../web/preview/hwp5-opaque-table-preview.mjs';
import { matchesHwp5InlineGridOutput as accepts } from '../../web/preview/hwp5-inline-grid-output.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const reader = createReaderRuntime({ wasmModule });
const original = await (async () => {
  try {
    const bytes = await readFile(new URL('fixtures/noori.hwp', root));
    const result = await reader.request({ kind: 'load', format: 'hwp5', bytes });
    assert.equal(result.kind, 'load', result.error);
    return result.content;
  } finally {
    await reader.dispose();
  }
})();
const { content, unverified } = projectOpaqueHwp5Tables(original);
function layoutFor(c, width = 7, documentOutput = true) {
  const measure = createPreviewTextMeasure(
    { measureText: (t) => ({ width: t.length * width }) },
    createTextStyle(c, '20px sans-serif'),
  );
  return layoutHwp5PageContent(c, measure, 20000, { documentOutput });
}
const layout = layoutFor(content);
const table = (c, id) => c.tables.find((t) => t.tableNode === id);
const box = (l, id) => l.boxes.find((b) => b.listNode === id);
const text = (l, id) => l.rows.find((r) => r.paragraph === id && r.kind === 'text');
const footprint = (l, id) => l.tableCollisionFootprints.find((f) => f.tableNode === id);
const hu = (x) => Math.round(x * 75);
function refuse(...changes) {
  for (const mutate of changes) {
    const args = structuredClone([content, layout, unverified]);
    mutate(...args);
    assert.equal(accepts(...args), false, String(mutate));
  }
}

test('Worker scopes stay opaque and must agree throughout the two tables', async () => {
  const worker = createReaderRuntime({ wasmModule, referenceScope: 'worker:1' });
  try {
    const bytes = await readFile(new URL('fixtures/noori.hwp', root));
    const result = await worker.request({ kind: 'load', format: 'hwp5', bytes });
    assert.equal(result.kind, 'load', result.error);
    const { content: c, unverified: e } = projectOpaqueHwp5Tables(result.content);
    const scope = c.paragraphs[0].currentReference.scope;
    assert.match(scope, /^worker:1:[0-9]+$/);
    const l = layoutFor(c);
    assert.equal(accepts(c, l, e), true);
    assert.equal(planPrintRaster(l, 2, 0, c).pages.length, 3);
    const bad = structuredClone(c);
    bad.paragraphs[14].currentReference.scope = 'worker:2:1';
    assert.equal(accepts(bad, l, e), false);
    for (const p of bad.paragraphs) p.currentReference.scope = '';
    assert.equal(accepts(bad, l, e), false);
  } finally {
    await worker.dispose();
  }
});

test('opaque paired tables qualify only for output with exact measured source extents', () => {
  assert.deepEqual(
    unverified.map((e) => [e.tableNode, e.rawTableFlags, e.unknownTableFlags]),
    [
      [20, 0x0e050b4c, 0x0a050b40],
      [81, 0x0e07ff1c, 0x0a07ff10],
    ],
  );
  const preview = layoutFor(original, 7, false);
  assert.deepEqual(preview.unverifiedTableSources, unverified);
  assert.throws(() => planPrintRaster(preview), /IncompletePrintLayout/);
  for (const width of [5, 7, 8]) {
    const out = layoutFor(original, width);
    assert.deepEqual(out.observedInlineGridSources, unverified);
    assert.equal(planPrintRaster(out, 2, 0, original).pages.length, out.pages.length);
    assert.equal(
      out.rows.some((r) => [1, 13].includes(r.paragraph)),
      false,
    );
    assert.deepEqual(
      out.tableAnchors.slice(0, 2).map((a) => [a.tableNode, a.hostParagraph, a.anchorUnit]),
      [
        [20, 1, 0],
        [81, 13, 0],
      ],
    );
    const a = footprint(out, 20).rectangle,
      b = footprint(out, 81).rectangle;
    const body = out.pages[0].page;
    assert.deepEqual([a.width, a.height, b.width, b.height].map(hu), [48230, 6869, 48187, 12858]);
    assert.equal(hu(a.width - body.width), 40);
    assert.ok(Math.abs((b.x - body.x) * 75 - 1.5) < 1e-8);
    assert.equal(hu(box(out, 26).width), 18410 + 5739 + 18361);
    assert.deepEqual(
      [21, 31, 51, 82].map((n) => hu(box(out, n).height)),
      [2149, 2294, 2426, 12578],
    );
    assert.equal(hu(a.y - body.y), 6974);
    assert.equal(hu(b.y - body.y), 15475);
    assert.equal(hu(text(out, 12).y - a.y - a.height), 1120);
    assert.equal(hu(out.rows.find((r) => r.paragraph === 18).y - b.y - b.height), 1052);
  }
  const grown = layoutFor(original, 9);
  assert.equal(hu(footprint(grown, 20).rectangle.height), 7435);
  // The exact proof no longer applies, but the observed flags stay neutral.
  assert.equal(grown.observedInlineGridSources, undefined);
  assert.deepEqual(grown.observedTableFlagSources, unverified);
  assert.equal(planPrintRaster(grown).pages.length, grown.pages.length);
});

test('proof is read-only and follows source IDs, not inventory order', () => {
  const args = structuredClone([content, layout, unverified]);
  assert.equal(accepts(content, layout, unverified), true);
  assert.deepEqual([content, layout, unverified], args);
  assert.equal(accepts(original, layout, unverified), false);
  const [c, l, e] = args;
  c.tables.reverse();
  l.boxes.reverse();
  l.tableAnchors.reverse();
  l.tableCollisionFootprints.reverse();
  e.reverse();
  assert.equal(accepts(c, l, e), true);
});

test('exact raw words, geometry, diagnostics and host identity are mandatory', () => {
  refuse(
    (c, l, e) => e.pop(),
    (c, l, e) => e.push(e[0]),
    (c, l, e) => {
      e[0] = e[1];
    },
    (c, l, e) => e[1].unknownTableFlags++,
    (c, l, e) => {
      e[0].rawTableFlags = table(c, 20).layoutSource.table_flags ^= 0x100;
      e[0].unknownTableFlags ^= 0x100;
    },
    (c) => (table(c, 157).layoutSource.table_flags |= 0x2000000),
    (c) => c.sectionSources[0].fileVersion++,
    (c) => c.sectionSources[0].extra_raw[0]++,
    (c) => c.columnSources[0].count++,
    (c) => c.columnDisplaySources[0].display_unit++,
    (c) => c.tableGeometryErrors.push({}),
    (c) => c.tableAnchorErrors.push({}),
    (c) => table(c, 20).layoutSource.z_order++,
    (c) => (table(c, 20).layoutSource.description_bytes += 2),
    (c) => table(c, 81).layoutSource.offset_y++,
    (c) => table(c, 81).layoutSource.outer_margins[2]++,
    (c) => table(c, 20).layoutSource.inner_margins[2]++,
    (c) => table(c, 81).layoutSource.zone_count++,
    (c) => table(c, 20).layoutSource.table_extra_bytes++,
    (c) => table(c, 81).layoutSource.object_extra_bytes++,
    (c) => (table(c, 81).layoutSource.object_flags ^= 1),
    (c) => table(c, 20).layoutSource.cell_spacing++,
    (c) => {
      table(c, 20).pagination.no_adjust = false;
    },
    (c) => {
      table(c, 81).sourceGeometry.locked = true;
    },
    (c) => {
      table(c, 81).sourceGeometry.size_protected = true;
    },
    (c) => {
      table(c, 81).layoutSource.instance_id = table(c, 20).layoutSource.instance_id;
    },
    (c) => {
      table(c, 20).partial = true;
    },
    (c) => {
      table(c, 81).sourceCaption = {};
    },
    (c) => table(c, 20).anchorSource.source_unit++,
    (c) => table(c, 81).anchorSource.current_unit++,
    (c) => table(c, 81).anchorSource.control_node++,
    (c) => table(c, 20).anchorUnit++,
    (c) => c.paragraphs[13].sourceOffsets[1].source--,
    (c) => {
      c.paragraphs[13].text = 'x';
    },
    (c) => c.paragraphs[13].paragraphShape.alignment--,
    (c) => c.currentParagraphFlows[13].source_node++,
    (c) => {
      c.paragraphs[1].currentReference.scope = 'stale';
    },
    (c) => {
      c.paragraphs[14].currentReference.epoch = 'stale';
    },
    (c) => c.paragraphs[12].pageControls[0].control_node++,
    (c) => {
      table(c, 157).hostParagraph = 13;
    },
  );
});

test('raw track constraints, LIST roles, protection and full paragraph ranges cannot drift', () => {
  refuse(
    (c) => table(c, 20).cells[1].columnSpan--,
    (c) => table(c, 20).cells[2].rowSpan++,
    (c) => table(c, 20).cells[1].width--,
    (c) => table(c, 20).cells[2].height--,
    (c) => table(c, 20).cells[0].column++,
    (c) => table(c, 20).cells.pop(),
    (c) => table(c, 81).cells[0].layoutSource.list_node++,
    (c) => table(c, 81).cells[0].layoutSource.extra_bytes++,
    (c) => {
      table(c, 20).cells[0].layoutSource.protected = true;
    },
    (c) => {
      table(c, 81).cells[0].layoutSource.attributes |= 0x20000;
    },
    (c) => {
      table(c, 81).cells[0].layoutSource.editable = true;
    },
    (c) => {
      table(c, 20).cells[0].layoutSource.header = true;
    },
    (c) => table(c, 20).cells[0].layoutSource.margins[0]++,
    (c) => table(c, 81).cells[0].sourceMargin.margin[2]++,
    (c) => {
      table(c, 81).cells[0].layoutSource.border_fill_id = 0;
    },
    (c) => table(c, 81).cells[0].sourceVerticalAlignment++,
    (c) => table(c, 81).cells[0].paragraphs.reverse(),
    (c) => table(c, 81).cells[0].paragraphs.pop(),
    (c) => c.currentParagraphFlows[14].list_node++,
    (c) => c.paragraphs[2].tableCell.column++,
    (_, l) => text(l, 15).startUnit++,
    (_, l) => {
      text(l, 17).text = 'stale';
    },
    (_, l) => text(l, 14).boundaries.at(-1).x++,
    (_, l) => text(l, 3).paragraphX++,
    (_, l) => text(l, 16).paragraphReferenceX++,
    (_, l) => text(l, 17).textHeight++,
    (_, l) => l.rows.find((r) => r.paragraph === 16 && r.kind === 'gap').height++,
    (_, l) => l.rows.push(text(l, 17)),
    (_, l) => {
      l.rows = l.rows.filter((r) => r.paragraph !== 15);
    },
  );
});

test('whole-block movement, rowless owner swaps, alternate pages and clips are rejected', () => {
  refuse(
    (_, l) => {
      l.pageLayoutMode = 'measured-mixed-inline-body';
    },
    (_, l) => l.height++,
    (_, l) => {
      l.rows.push(l.rows.splice(1, 1)[0]);
    },
    (_, l) => l.pages[0].paper.width++,
    (_, l) => l.pages[0].page.y++,
    (_, l) => l.pages[0].columns[0].x++,
    (_, l) => l.pages[0].ordinal++,
    (_, l) => l.tableAnchors[1].hostParagraph++,
    (_, l) => l.tableAnchors[0].anchorUnit++,
    (_, l) => l.tableAnchors.push(l.tableAnchors[1]),
    (_, l) => l.tableAnchors.splice(1, 1),
    (_, l) => l.tableCollisionFootprints.splice(0, 1),
    (_, l) => footprint(l, 81).pageOrdinal++,
    (_, l) => footprint(l, 20).rectangle.width++,
    (_, l) => l.tableCollisionFootprintErrors.push({}),
    (_, l) => {
      l.flowAnchors = [{ tableNode: 81 }];
    },
    (_, l) => l.rows.push({ ...text(l, 12), paragraph: 13 }),
    (_, l) => {
      text(l, 2).inlineTableAnchor = { tableNode: 20 };
    },
    (_, l) => text(l, 0).height++,
    (_, l) => text(l, 12).y++,
    (_, l) => text(l, 12).height++,
    (_, l) => l.rows.find((r) => r.paragraph === 18).y++,
    (_, l) => {
      box(l, 21).transform = {};
    },
    (_, l) => {
      text(l, 17).pageClip = {};
    },
    (_, l) => box(l, 82).pageOrdinal++,
    (_, l) => box(l, 26).listNode++,
    (_, l) => text(l, 3).tableNode++,
    (_, l) => {
      box(l, 82).height = NaN;
    },
    (_, l) => l.boxes.push(box(l, 82)),
    (_, l) => {
      l.boxes = l.boxes.filter((b) => b.listNode !== 26);
    },
    (_, l) => {
      for (const r of [...l.rows, ...l.boxes]) if (r.tableNode === 81) r.y++;
      footprint(l, 81).rectangle.y++;
    },
    (_, l) => {
      for (const r of [...l.rows, ...l.boxes]) if (r.tableNode === 20) r.x++;
      footprint(l, 20).rectangle.x++;
    },
  );
});
