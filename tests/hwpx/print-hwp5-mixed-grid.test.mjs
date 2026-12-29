import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { projectOpaqueHwp5Tables } from '../../web/preview/hwp5-opaque-table-preview.mjs';
import {
  withOpenedTables,
  withStatedTables,
  statedHeight,
} from '../../web/preview/stated-table-height.mjs';
import { matchesMixedInlineGrids as matches } from '../../web/preview/hwp5-mixed-grid-output.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const reader = createReaderRuntime({ wasmModule });
const original = await (async () => {
  try {
    const bytes = await readFile(new URL('fixtures/table-bug.hwp', root));
    const result = await reader.request({ kind: 'load', format: 'hwp5', bytes });
    assert.ok(result.content, result.error);
    return result.content;
  } finally {
    await reader.dispose();
  }
})();
const { content, unverified } = projectOpaqueHwp5Tables(original);
// Actual heights and mixed-flow projection, controlled glyph widths. Running
// on the projected content keeps this test independent of dispatcher wiring.
function layoutFor(c, width = 6) {
  const style = createTextStyle(c, '20px sans-serif');
  const measure = (text, ...at) => ({
    width: text.length * width,
    height: style.fontHeight(...at),
  });
  return layoutHwp5PageContent(c, measure, 20000, { documentOutput: true });
}
test('only document output can consume a complete measured grid proof', () => {
  const out = layoutFor(original);
  assert.deepEqual(out.observedInlineGridSources, unverified);
  assert.equal(planPrintRaster(out, 2, 0, original).pages.length, 12);
  const preview = layoutHwp5PageContent(original, (s) => s.length * 7);
  assert.deepEqual(preview.unverifiedTableSources, unverified);
  assert.throws(() => planPrintRaster(preview), /IncompletePrintLayout/);
  const changed = layoutFor(original, 12);
  assert.equal(changed.observedInlineGridSources, undefined);
  assert.deepEqual(changed.observedTableFlagSources, unverified);
  assert.equal(planPrintRaster(changed).pages.length, changed.pages.length);
});
const layout = layoutFor(content);
const table = (c, n) => c.tables.find((t) => t.tableNode === n);
const box = (l, n) => l.boxes.find((b) => b.listNode === n);
const text = (l, n) => l.rows.find((r) => r.kind === 'text' && r.paragraph === n);
const units = (n) => Math.round(n * 75);
function refuse(...changes) {
  for (const edit of changes) {
    const args = structuredClone([content, layout, unverified]);
    edit(...args);
    assert.equal(matches(...args), false, String(edit));
  }
}

test('four complete grids and all five direct children join their actual inline row', () => {
  const before = structuredClone([content, layout, unverified]);
  assert.deepEqual(
    unverified.map((e) => e.tableNode),
    [453, 1130, 1796, 1955],
  );
  assert.equal(layout.pageLayoutMode, 'measured-mixed-inline-body');
  assert.equal(layout.pages.length, 12);
  assert.equal(matches(content, layout, unverified), true);
  assert.deepEqual([content, layout, unverified], before);
  assert.equal(matches(original, layout, unverified), false);
  assert.equal(matches(content, layoutFor(content, 9), unverified), true);
  // Wider controlled text now grows additional tracks and splits other pages.
  const larger = layoutFor(content, 12);
  assert.equal(larger.state, 'paginated');
  assert.notEqual(units(box(larger, 1131).height), table(content, 1130).cells[0].height);
  assert.equal(matches(content, larger, unverified), false);
});

test('the opaque inventory is checked independently of table ordering', () => {
  const c = structuredClone(content);
  c.tables.reverse();
  assert.equal(matches(c, layout, unverified), true);
  // A DTO control with one opaque grid left. The known flags retain the
  // same projection. The matching evidence must still be complete.
  for (const e of unverified.slice(1))
    table(c, e.tableNode).layoutSource.table_flags &= ~0x02000000;
  assert.equal(matches(c, layout, unverified.slice(0, 1)), true);
  assert.equal(matches(c, layout, unverified), false);
  table(c, 453).layoutSource.table_flags &= ~0x02000000;
  assert.equal(matches(c, layout, []), false);
});

test('both exceptional heights require independent source and measured evidence', () => {
  const expanded = table(content, 1796),
    compact = table(content, 1955);
  assert.equal(expanded.cells.find((c) => c.listNode === 1916).height, 1565);
  assert.equal(units(box(layout, 1916).height), 141 + 600 + 1000 + 141);
  assert.equal(units(text(layout, 409).pageFitHeight), 141 + 64855);
  assert.equal(compact.layoutSource.height, 3214 + 141 + 62229 + 1300 + 141);
  assert.deepEqual(
    compact.cells.map((c) => units(box(layout, c.listNode).height)),
    [3214, 61848],
  );
  assert.equal(units(text(layout, 447).pageFitHeight), 140 + 3214 + 61848);
  refuse(
    (c) => table(c, 1796).cells.find((x) => x.listNode === 1916).height--,
    (c) => c.characterShapes.find((f) => f.id === 26).height++,
    (_, l) => text(l, 439).height--,
    (_, l) => text(l, 440).textHeight--,
    (c) => table(c, 1955).cells[1].height++,
    (c) => {
      const t = table(c, 1955);
      t.layoutSource.height++;
      t.sourceGeometry.geometry.height++;
    },
    (c) => {
      const ps = c.paragraphs[449].paragraphShape;
      ps.modernSpacing.value++;
      ps.legacySpacing++;
    },
    (_, l) => (text(l, 447).pageFitHeight += 1963 / 75),
    (_, l) => (box(l, 1962).height += 1963 / 75),
  );
});

test('reject incomplete evidence, stale native/current ownership and changed source tracks', () => {
  refuse(
    (c, l, e) => e.pop(),
    (c, l, e) => {
      e[2] = e[1];
    },
    (c, l, e) => e[0].unknownTableFlags++,
    (c, l, e) => {
      e[1].rawTableFlags = table(c, 1130).layoutSource.table_flags |= 0x10000000;
    },
    (c) => c.sectionSources[0].fileVersion++,
    (c) => {
      table(c, 453).partial = true;
    },
    (c) => table(c, 1130).layoutSource.offset_x++,
    (c) => table(c, 1796).layoutSource.table_extra_bytes++,
    (c) => table(c, 1796).layoutSource.cell_spacing++,
    (c) => table(c, 1130).sourceGeometry.out_margin[2]++,
    (c) => table(c, 453).anchorSource.current_unit++,
    (c) => table(c, 1130).anchorSource.control_node++,
    (c) => c.paragraphs[261].sourceOffsets[1].source--,
    (c) => c.currentParagraphFlows[409].source_node++,
    (c) => {
      c.paragraphs[96].currentReference.epoch = 'stale';
    },
    (c) => table(c, 1130).cells[1].width--,
    (c) => table(c, 1796).cells.find((x) => x.rowSpan === 3).height--,
    (c) => table(c, 1796).cells.find((x) => x.rowSpan === 3).rowSpan--,
    (c) => table(c, 1130).cells[1].column--,
    (c) => table(c, 1130).cells[1].layoutSource.attributes++,
    (c) => table(c, 1796).cells[0].paragraphs.pop(),
    (c) => {
      table(c, 453).rows = table(c, 453).layoutSource.rows = 0xffffffff;
    },
    (c) => {
      table(c, 2073).parentListNode = 1956;
    },
    (c) => table(c, 1142).cells[0].layoutSource.list_node++,
  );
});

test('reject misplaced, clipped, duplicated or omitted hosts, children, cells and rows', () => {
  refuse(
    (_, l) => {
      l.pageLayoutMode = 'measured-body';
    },
    (_, l) => l.pages[10].paper.width++,
    (_, l) => l.pages[10].ordinal++,
    (_, l) => l.pages[7].columns[0].x++,
    (_, l) => {
      text(l, 261).inlineTables = [];
    },
    (_, l) => text(l, 96).boundaries[1].x++,
    (_, l) => text(l, 447).pageOrdinal--,
    (_, l) => {
      text(l, 447).transform = {};
    },
    (_, l) => {
      text(l, 409).pageClip = {};
    },
    (_, l) => l.rows.push(text(l, 96)),
    (_, l) => {
      l.rows = l.rows.filter((r) => r.paragraph !== 440);
    },
    (_, l) => {
      text(l, 440).text = 'stale';
    },
    (_, l) => text(l, 477).inlineTables[0].unit++,
    (_, l) => {
      text(l, 478).pageClip = {};
    },
    (_, l) => box(l, 2074).positionOwnerTableNode++,
    (_, l) => box(l, 2074).x++,
    (_, l) => box(l, 1191).pageOrdinal++,
    (_, l) => box(l, 1136).width--,
    (_, l) => {
      box(l, 1916).height = NaN;
    },
    (_, l) => {
      box(l, 1916).pageClip = {};
    },
    (_, l) => l.boxes.push(box(l, 454)),
    (_, l) => {
      l.boxes = l.boxes.filter((b) => b.listNode !== 454);
    },
    (_, l) => {
      for (const r of [...l.rows, ...l.boxes])
        if (r.paragraph === 96 || r.tableNode === 453) r.y += 1;
    },
    (_, l) => {
      for (const r of [...l.rows, ...l.boxes])
        if (r.paragraph === 477 || r.tableNode === 2073) r.y += 1;
    },
  );
});

test('HWP 표의 저장 높이는 미리보기에서 확장 속성을 확인한 뒤에만 사용한다', () => {
  const snapshot = structuredClone(original);
  const opened = withStatedTables(withOpenedTables({}, snapshot));
  const result = projectOpaqueHwp5Tables(opened);
  assert.deepEqual(result.unverified, unverified);
  const item = result.unverified[0];
  const findTable = (data) =>
    data.tables.find((t) => t.section === item.section && t.tableNode === item.tableNode);
  const raw = findTable(opened);
  assert.equal(raw.sourceGeometry, undefined);
  assert.equal(statedHeight(raw), null);
  const height = raw.layoutSource.height * (96 / 7200);
  assert.ok(height > 0);
  assert.equal(statedHeight(findTable(result.content)), height);
  const missing = projectOpaqueHwp5Tables({ ...opened, tableGeometryErrors: [] });
  assert.equal(statedHeight(findTable(missing.content)), null);
  const edited = {
    ...opened,
    tables: opened.tables.map((t) =>
      t === raw
        ? { ...t, layoutSource: { ...t.layoutSource, width: t.layoutSource.width + 100 } }
        : t,
    ),
  };
  const changed = projectOpaqueHwp5Tables(withStatedTables(edited));
  assert.deepEqual(changed.unverified, unverified);
  assert.equal(statedHeight(findTable(changed.content)), null);
  assert.equal(raw.sourceGeometry, undefined);
});
