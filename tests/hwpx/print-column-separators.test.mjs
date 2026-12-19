import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { previewDrawingOutlineLayers } from '../../web/preview/drawing-outline-layers.mjs';
import { printTextboxSources, indexPrintTextboxes } from '../../web/preview/print-textboxes.mjs';
import { printTextboxGlyphText } from '../../web/preview/print-textbox-caption.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';

import { createDrawingObservationQuery } from '../../web/preview/drawing-observation.mjs';
import {
  ownedColumnSeparators,
  paintColumnSeparator,
  printColumnSeparatorParts,
} from '../../web/preview/owned-column-separators.mjs';
const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));

for (const format of ['hwp5', 'hwpx']) {
  const h5 = format === 'hwp5';
  const fixture = h5
    ? 'multicolumns-in-common-controls.hwp'
    : 'multicolumns-in-common-controls.hwpx';
  const reader = createReaderRuntime({ wasmModule });
  const content = await (async () => {
    try {
      const bytes = await readFile(new URL('fixtures/' + fixture, root));
      return (await reader.request({ kind: 'load', format, bytes })).content;
    } finally {
      await reader.dispose();
    }
  })();
  function sources(c) {
    Object.freeze(c.drawings[0]);
    return printTextboxSources(c);
  }
  const expected = sources(content);
  const layout = (h5 ? layoutHwp5PageContent : layoutPageContent)(
    content,
    (t) => ({ width: t.length * 9, height: 40 / 3 }),
    20000,
    { documentOutput: true },
  );
  const { pages } = planPrintRaster(layout, 2, 0, content);
  const layers = previewDrawingOutlineLayers(content, layout);
  const index = (l) =>
    indexPrintTextboxes(pages, expected, l.placedDrawings, layers.front, l.rows, l);
  test(fixture + ' binds all source text and the numbered caption to distinct frames', () => {
    assert.equal(pages.length, 1);
    const [sheet] = index(layout);
    assert.equal(sheet.outlineParts.size, 1);
    assert.equal(sheet.rows.size, 7);
    const lines = [],
      text = [],
      caption = [];
    for (const [row, receipt] of sheet.rows) {
      const body = receipt.part !== 'caption';
      if (body) lines.push(row.columnOrdinal);
      assert.equal(!!row.transform, body);
      assert.equal(!!receipt.worldFrame, body);
      for (let i = 1; i < row.boundaries.length; i++) {
        const value = printTextboxGlyphText(
          receipt,
          row,
          row.boundaries[i - 1].unit,
          row.boundaries[i].unit,
        );
        (body ? text : caption).push(value);
      }
    }
    assert.deepEqual(lines, [0, 0, 0, 1, 1, 1]);
    assert.equal(text.join(''), '다단 '.repeat(24));
    assert.equal(caption.join(''), '그림 1 ');
    const drawing = content.drawings[0];
    assert.notEqual(
      createDrawingObservationQuery(content).get(0, drawing.drawingNode)?.activationSafe,
      true,
    );
  });
  test(fixture + ' paints two black 0.12 mm rules at the inner column midpoints', () => {
    const rules = ownedColumnSeparators(content, layout);
    const { parts, cellRows } = printColumnSeparatorParts(content, layout, pages, rules);
    assert.equal(new Set(parts).size, 2);
    assert.equal(rules.size, 2);
    const calls = [];
    const ctx = {
      save() {},
      restore() {},
      beginPath() {},
      setLineDash(d) {
        assert.deepEqual(d, []);
      },
      moveTo(x, y) {
        calls.push([x, y]);
      },
      lineTo(x, y) {
        calls.push([x, y]);
      },
      stroke() {
        assert.equal(this.lineWidth, (0.12 * 96) / 25.4);
        assert.equal(this.strokeStyle, '#000000');
        assert.equal(this.lineCap, 'butt');
      },
    };
    for (const [row, rule] of rules) {
      const cell = row.cellColumnOrdinal !== undefined;
      const h = cell ? 1 : content.drawings[0].source.rendering.matrix[4];
      const inset = ((cell ? 141 : 283) / 75) * h;
      assert.equal(rule.first, row);
      assert.equal(rule.page, 0);
      assert.ok(Math.abs(rule.x - (cell ? 416.853333333 : 292.853333333)) < 1e-6);
      assert.ok(Math.abs(rule.y - rule.box.y - inset) < 1e-6);
      assert.ok(Math.abs(rule.bottom - rule.box.y - rule.box.height + inset) < 1e-6);
      if (cell)
        for (const line of rule.lines) {
          const entry = cellRows.get(line);
          assert.equal(entry.key, rule.part);
          const frame = entry.frame;
          assert.ok(
            line.cellColumnOrdinal === 0 ? frame.x + frame.width < rule.x : frame.x > rule.x,
          );
        }
      paintColumnSeparator(ctx, rule, 20);
      assert.deepEqual(calls.splice(0), [
        [rule.x, rule.y - 20],
        [rule.x, rule.bottom - 20],
      ]);
    }
    assert.throws(
      () => printColumnSeparatorParts(content, layout, pages, new Map()),
      /PrintColumnSeparatorUnverified/,
    );
    assert.throws(
      () => printColumnSeparatorParts(content, layout, [], rules),
      /PrintColumnSeparatorUnverified/,
    );
  });
  test(fixture + ' refuses stale owners, declarations and misplaced column rows', () => {
    const verify = (c, l) => printColumnSeparatorParts(c, l, pages, ownedColumnSeparators(c, l));
    for (const cell of [true, false]) {
      const member = content.paragraphs.find((p) => (cell ? p.tableCell : p.drawingText));
      const p = member.paragraph;
      function declaration(c) {
        return h5
          ? c.columnDisplaySources.find((s) => s.current_paragraph === p)
          : c.paragraphFlows.find((s) => s.paragraph === p).column_declaration;
      }
      for (const change of h5
        ? [
            (s) => s.line_width++,
            (s) => s.color++,
            (s) => s.extra_bytes++,
            (s) => s.paragraph_node++,
            (s) => s.spacing++,
          ]
        : [(s) => (s.separator = 'unsupported'), (s) => s.owner_node++, (s) => s.gap++]) {
        const c = structuredClone(content);
        change(declaration(c));
        assert.throws(() => verify(c, layout), /PrintColumnSeparatorUnverified/);
      }
      for (const change of [
        (r) => r.listNode++,
        (r) => r.pageOrdinal++,
        (r) => r.x++,
        (r) => (r.y += 500),
        (r) => (r.pageClip = {}),
      ]) {
        const l = structuredClone(layout);
        change(l.rows.find((r) => r.paragraph === p));
        assert.throws(() => verify(content, l), /PrintColumnSeparatorUnverified/);
      }
    }
    for (const change of [
      (s) => (s.rendering.matrix[1] = 0.01),
      (s) => (s.rendering.matrix[4] = 1),
      (s) => (s.rendering.angle = 1),
      (s) => s.rendering_corners[2][1]++,
      (s) => (s.caption.full_size = true),
    ]) {
      const c = structuredClone(content);
      change(c.drawings[0].source);
      assert.throws(() => sources(c), /PrintObjectCoverageUnverified:textboxes/);
    }
    for (const change of [
      (r) => (r.transform[3] += 0.01),
      (r) => r.listNode++,
      (r) => (r.columnOrdinal = 1),
      (r) => (r.y += 100),
      (r) => (r.pageClip = {}),
    ]) {
      const l = structuredClone(layout);
      change(l.rows.find((r) => r.drawingNode != null && r.columnOrdinal === 0));
      assert.throws(() => index(l), /PrintTextboxPaintIncomplete/);
    }
  });
}
