import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { printEquationSources } from '../../web/preview/print-equations.mjs';
import { paintEquation } from '../../web/preview/equation-paint.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM || new URL('hwpjs/hwpjs.wasm', root)),
);
const expected = [
  [13, 2, 0, 1, 0],
  [19, 2, 0, 0, 0],
  [9, 2, 0, 1, 0],
  [16, 2, 0, 0, 0],
  [14, 3, 0, 1, 0],
  [22, 1, 0, 0, 0],
  [13, 2, 0, 0, 3],
  [19, 0, 0, 1, 1],
  [15, 2, 0, 0, 0],
  [19, 0, 0, 4, 0],
  [20, 1, 0, 1, 0],
  [16, 1, 0, 1, 0],
  [20, 2, 0, 0, 2],
  [25, 0, 0, 0, 0],
  [19, 2, 0, 0, 2],
  [8, 2, 0, 1, 0],
  [15, 3, 0, 0, 0],
  [13, 3, 0, 0, 1],
  [14, 0, 0, 0, 2],
  [18, 0, 2, 1, 2],
];
const kinds = ['glyphs', 'rules', 'rectangles', 'paths', 'curves'];
async function read(t, format) {
  class Canvas {
    getContext() {
      return {
        save() {},
        restore() {},
        measureText(text) {
          return {
            width: text.length * 7,
            actualBoundingBoxAscent: 8,
            actualBoundingBoxDescent: 2,
          };
        },
      };
    }
  }
  const before = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = Canvas;
  t.after(() => {
    if (before === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = before;
  });
  const reader = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(
      new URL('fixtures/latex.' + (format === 'hwp5' ? 'hwp' : 'hwpx'), root),
    );
    const { content, error } = await reader.request({ kind: 'load', format, bytes });
    assert.ok(content, error);
    assert.deepEqual(content.equationPaintErrors, []);
    return content;
  } finally {
    await reader.dispose();
  }
}
for (const format of ['hwp5', 'hwpx'])
  test(
    format +
      ' inline equation output binds every atom to the complete native measurement and layout',
    async (t) => {
      const c = await read(t, format);
      const sources = printEquationSources(c);
      assert.equal(sources.size, 20);
      const paints = Array.from(sources.values(), (s) => s.paint);
      assert.deepEqual(
        paints.map((p) => kinds.map((k) => p.plan.inline_print_ink[k])),
        expected,
      );
      assert.deepEqual(
        paints.map((p) => kinds.map((k) => p.layout[k].length)),
        expected,
      );
      const relation = paints[10].plan.requests.find((r) => r.text === '≒');
      assert.deepEqual(
        [relation.role, relation.source_start, relation.source_end],
        ['symbol', 56, 61],
      );
      // Mutation probes change the already captured plan and layout separately.
      const rejects = /PrintObjectCoverageUnverified:equations/;
      for (const mutate of [
        (p) => p[0].layout.glyphs.reverse(),
        (p) => p[0].layout.paths.pop(),
        (p) => p[16].layout.rules.pop(),
        (p) => p[16].layout.rules.splice(0),
        (p) => p[19].layout.rectangles.pop(),
        (p) => p[6].layout.curves.shift(),
        (p) => (p[2].layout.paths[0].thickness = 0),
        (p) => (p[0].layout.rules[0].width = 0),
        (p) => (p[7].layout.curves[0].points[1].y = NaN),
        (p) => (p[4].plan.requests[1].node = p[4].plan.requests[0].node),
        (p) => (p[5].plan.requests[1].source_start = 0),
        (p) => (p[8].plan.inline_print_ink.source_bytes = 1),
        (p) => (p[1].plan.inline_print_ink = null),
        (p) => (p[15].layout.recovered_open_groups = 1),
        (p) =>
          Object.assign(
            p[10].plan.requests.find((r) => r.text === '≒'),
            { role: 'identifier', text: 'image' },
          ),
      ]) {
        const altered = structuredClone(c);
        mutate(altered.paragraphs.flatMap((p) => p.equationPaint ?? []));
        assert.throws(() => printEquationSources(altered), rejects, String(mutate));
      }
      const fake = class {
        moveTo() {}
        lineTo() {}
        bezierCurveTo() {}
      };
      const before = globalThis.Path2D;
      globalThis.Path2D = fake;
      try {
        const paint = paints[0];
        const first = paint.layout.paths[0],
          { x, y } = first.points[0],
          h = first.thickness / 2;
        let checked = false;
        assert.throws(
          () =>
            paintEquation({}, paint.plan, paint.layout, paint.family, 60, 100, (...bounds) => {
              assert.deepEqual(bounds, [60 + x - h, 100 + y - h, 60 + x + h, 100 + y + h]);
              checked = true;
              return false;
            }),
          /InvalidEquationPaintPlan/,
        );
        assert.ok(checked);
      } finally {
        if (before === undefined) delete globalThis.Path2D;
        else globalThis.Path2D = before;
      }
    },
  );
