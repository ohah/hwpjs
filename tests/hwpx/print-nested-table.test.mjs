import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { previewDrawingOutlineLayers } from '../../web/preview/drawing-outline-layers.mjs';
import { printTextboxSources, indexPrintTextboxes } from '../../web/preview/print-textboxes.mjs';
import {
  tableBorderPaintIndex,
  tableBorderPaintPlan,
  tableBorderPlanForBox,
} from '../../web/preview/table-border-plan.mjs';
import { paintTableBorder } from '../../web/preview/table-border-paint.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
async function load(format, fixture) {
  const reader = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(new URL('fixtures/' + fixture, root));
    const result = await reader.request({ kind: 'load', format, bytes });
    assert.equal(result.kind, 'load', result.error);
    return result.content;
  } finally {
    await reader.dispose();
  }
}
function sources(c) {
  Object.freeze(c.drawings[0]);
  return printTextboxSources(c);
}

for (const format of ['hwp5', 'hwpx']) {
  const h5 = format === 'hwp5';
  const name = h5 ? 'table-bug.hwp' : 'table-bug.hwpx';
  const c = await load(format, name);
  const layout = (h5 ? layoutHwp5PageContent : layoutPageContent)(
    c,
    (t) => ({ width: t.length * 9, height: 40 / 3 }),
    20000,
    { documentOutput: true },
  );
  const pages = layout.pages.map(({ paper }, ordinal) => ({ ...paper, section: 0, ordinal }));
  const borders = tableBorderPaintIndex(c);
  const child = c.tables.find((t) => t.tableNode === (h5 ? 2073 : 4384));
  const box = layout.boxes.find((b) => b.tableNode === child.tableNode);
  const sheet = pages[box.pageOrdinal];
  test(name + ' binds one scaled inline textbox and retains both display characters', () => {
    const expected = sources(c);
    const layers = previewDrawingOutlineLayers(c, layout);
    const index = (l) =>
      indexPrintTextboxes(pages, expected, l.placedDrawings, layers.front, l.rows, l);
    const scenes = index(layout);
    const rows = scenes.flatMap((s) => [...s.rows.keys()]);
    assert.deepEqual(
      rows.map((r) => r.text),
      ['주제'],
    );
    assert.equal(scenes[rows[0].pageOrdinal].outlineParts.size, 1);
    assert.equal(rows[0].transform, undefined);
    assert.equal(rows[0].columnOrdinal, 0);
    assert.ok(Math.abs(rows[0].width - 43653 / 75) < 1e-8);
    const reject = (l) => assert.throws(() => index(l), /PrintTextboxPaintIncomplete/);
    reject({ ...layout, pageLayoutMode: 'measured-body' });
    reject({ ...layout, rows: layout.rows.concat(rows) });
    for (const change of [
      { text: '수정' },
      { listNode: 0 },
      { pageClip: sheet },
      { columnOrdinal: 1 },
      { pageOrdinal: 0 },
    ])
      reject({
        ...layout,
        rows: layout.rows.map((r) => (r === rows[0] ? { ...r, ...change } : r)),
      });
    for (const edit of [
      (d) => d.source.text.margins[0]++,
      (d) => (d.source.rendering.matrix[3] = 0.01),
      (d) => d.source.position.relations[0]++,
    ]) {
      const changed = structuredClone(c);
      edit(changed.drawings[0]);
      assert.throws(() => sources(changed), /PrintObjectCoverageUnverified:textboxes/);
    }
  });
  test(name + ' resolves every original cell and paints the four isolated 0.1 mm edges', () => {
    assert.equal(borders.cells.size, 289);
    for (const [key, plan] of borders.cells) {
      assert.ok(['none', 'strokes'].includes(plan.state), key);
      assert.equal(plan.diagonalDiagnostic, undefined, key);
    }
    const plan = tableBorderPlanForBox(borders, box);
    assert.deepEqual(
      plan.strokes.map((s) => s.edge),
      [0, 1, 2, 3],
    );
    const edges = [];
    const ctx = {
      save() {},
      restore() {},
      beginPath() {},
      setLineDash(v) {
        this.dash = v;
      },
      moveTo(x, y) {
        this.from = [x, y];
      },
      lineTo(x, y) {
        this.to = [x, y];
      },
      stroke() {
        const width = (0.1 * 96) / 25.4;
        assert.equal(this.lineWidth, width);
        assert.equal(this.lineCap, 'butt');
        assert.equal(this.strokeStyle, '#000000');
        assert.deepEqual(this.dash, [width * 1.42, width * 2.15]);
        edges.push([...this.from, ...this.to]);
      },
    };
    assert.equal(paintTableBorder(ctx, box, plan, sheet.y), true);
    const { x, width, height } = box,
      y = box.y - sheet.y;
    // table-bug.HTML: M-0.05,0 L176.03,0
    const half = (0.1 * 96) / 25.4 / 2;
    assert.deepEqual(edges, [
      [x, y, x, y + height],
      [x + width, y, x + width, y + height],
      [x - half, y, x + width + half, y],
      [x - half, y + height, x + width + half, y + height],
    ]);
  });
  if (!h5)
    test('a backSlash without a pen draws no line, and an explicit pen draws one', () => {
      for (const id of [25, 27]) {
        const source = c.tableBorderSources[0].styles.find((s) => s.id === id);
        assert.equal(source.diagonal, null);
        const plan = tableBorderPaintPlan(source);
        assert.equal(plan.diagonals, undefined);
        assert.equal(plan.diagonalDiagnostic, undefined);
        assert.equal(plan.fill?.state, id === 27 ? 'solid' : undefined);
        assert.deepEqual(
          plan.strokes.map((s) => s.edge),
          [2, 3],
        );
        const drawn = { ...source, diagonal: source.edges[3] };
        const explicit = tableBorderPaintPlan(drawn);
        assert.deepEqual(
          explicit.diagonals.map((d) => d.direction),
          ['falling'],
        );
        const bent = tableBorderPaintPlan({ ...drawn, back_slash_crooked: '1' });
        assert.deepEqual(
          bent.diagonals.map((d) => d.direction),
          ['falling_bent'],
        );
        for (const change of [
          { slash: 'CENTER_BELOW' },
          { diagonal: undefined },
          { diagonal: { ...source.edges[2], style: 'WAVE' } },
        ])
          assert.ok(tableBorderPaintPlan({ ...drawn, ...change }).diagonalDiagnostic);
      }
      assert.equal(planPrintRaster(layout, 2, 0, c).pages.length, 12);
    });
}
