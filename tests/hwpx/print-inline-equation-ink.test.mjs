import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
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
async function read(t, format, edit = false) {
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
    const input = await readFile(
      new URL('fixtures/latex.' + (format === 'hwp5' ? 'hwp' : 'hwpx'), root),
    );
    const bytes = edit ? await editEquations(format, input) : input;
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
        (p) => (p[0].color = '#12a4c8'),
        (p) => (p[0].sourceStyle = p[1].sourceStyle),
        (p) => (p[0].color = p[0].sourceStyle.text_color = '#123'),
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

// Each expression is written through the current editor, then read from the
// saved archive. The labels below are in paint order, including root indices.
const edits = [
  ['cos theta + tan beta = ln x', 'cos θ + tan β = ln x'],
  ['alpha + beta neq gamma', 'α + β ≠ γ'],
  ['x^2_1 + y_2^3', 'x 1 2 + y 2 3'],
  ['root 3 of x', 'x 3', 0, 0, 1],
  ['dint x dx + oint y dy', 'x dx + y dy', 0, 0, 0, 5],
  ['LEFT ( a over b RIGHT ) + LEFT [ x RIGHT ]', 'a b + x', 1, 6, 0, 2],
  ['bmatrix{1&2#3&4} + dmatrix{2&1#1&2}', '1 2 3 4 + 2 1 1 2', 0, 8],
  ['dot x + ddot y + hat z', 'x + y + z', 0, 0, 0, 8],
  ['bold x + rm y', 'x + y'],
  ['x atop y', 'x y'],
  ['"넓이" = pi r^2 + piover7', '넓이 = π r 2 + π 7', 1],
  ['lim _{x -> 0} sin x over x', 'lim x → 0 sin x x', 1],
  ['LEFT VERT x RIGHT VERT', 'x', 0, 4],
  ['root {4} of {root 3 of {x over y}}', 'x y 3 4', 1, 0, 2],
  ['matrix{1&2#3&4}', '1 2 3 4'],
  ['log a + exp t + LEFT ( m, sigmaRIGHT )', 'log a + exp t + m , σ', 0, 0, 0, 2],
  ['prod _{i=1} ^{n} x _{i}', '∏ i = 1 n x i'],
  ['A subseteq B cap C CUP D SMALLINTER E + 4 cdot3', 'A ⊆ B ∩ C ∪ D ∩ E + 4 ⋅ 3'],
  ['dyad a + tilde b', 'a + b', 0, 0, 0, 6],
  ['한글 + α {}^{1)}', '한글 + α 1 )'],
];
async function editEquations(format, input) {
  const h5 = format === 'hwp5';
  const open = async (bytes) => {
    if (h5) return createExperimentalHwp5Editor(wasmModule, bytes);
    const editor = await createHwpxEditor(wasmModule);
    editor.open(bytes);
    return editor;
  };
  const editor = await open(input);
  let saved;
  try {
    editor.enableHistoryV2({ maxEntries: 32 });
    const sites = editor.equationSites(0);
    assert.equal(sites.length, edits.length);
    for (const [i, site] of sites.entries()) {
      const [script] = edits[i];
      if (h5) {
        const capture = editor.captureHwp5EquationScript(0, site.equationNode, 'version-only');
        editor.editHwp5EquationScript(capture, script);
      } else editor.setEquationScript(0, site.source.node, script);
    }
    saved = h5 ? editor.save({ allowStaleLayout: true }).bytes : editor.save();
  } finally {
    editor.close();
  }
  const check = await open(saved);
  try {
    const scripts = h5
      ? check
          .equationSnapshot(0, 'version-only')
          .map((row) => String.fromCharCode(...row.scriptUtf16LE))
      : check.equationScripts(0).rows.map((row) => row.value);
    assert.deepEqual(
      scripts,
      edits.map(([script]) => script),
    );
    return saved;
  } finally {
    check.close();
  }
}

for (const format of ['hwp5', 'hwpx'])
  test(
    format + ' saved math binds script spans and every glyph in native paint order',
    async (t) => {
      const c = await read(t, format, true);
      const paints = Array.from(printEquationSources(c).values(), (s) => s.paint);
      assert.equal(paints.length, edits.length);
      for (const [i, { plan, layout }] of paints.entries()) {
        const [script, text, rules = 0, rectangles = 0, paths = 0, curves = 0] = edits[i];
        assert.deepEqual(
          layout.glyphs.map((g) => plan.requests[g.request].text),
          text.split(' '),
          script,
        );
        assert.deepEqual(
          kinds.map((k) => layout[k].length),
          [text.split(' ').length, rules, rectangles, paths, curves],
          script,
        );
      }
      assert.deepEqual(paints[13].plan.inline_print_ink.glyph_order, [2, 3, 1, 0]);
      assert.ok(paints[2].layout.glyphs[1].baseline > paints[2].layout.glyphs[2].baseline);
      const annotation = paints[19];
      assert.deepEqual(
        annotation.plan.requests
          .slice(-2)
          .map(({ source_start, source_end }) => [source_start, source_end]),
        [
          [16, 17],
          [17, 18],
        ],
      );
      assert.ok(annotation.layout.glyphs.slice(-2).every((g) => g.baseline < 0));
      for (const mutate of [
        (p) => p[3].layout.glyphs.reverse(),
        (p) => p[13].plan.inline_print_ink.glyph_order.pop(),
        (p) => p[13].plan.inline_print_ink.glyph_order.fill(0),
        (p) => (p[2].plan.requests[2].source_start = p[2].plan.requests[1].source_start),
        (p) => (p[0].plan.requests[0].text = 'foo'),
        (p) => (p[0].plan.requests[0].text = 'sin'),
        (p) => (p[0].plan.requests[1].text = 'α'),
        (p) => (p[0].plan.requests[0].role = 'identifier'),
        (p) => p[0].measuredLabels.pop(),
        (p) => (p[0].plan.requests[1].text = '◇'),
        (p) => (p[10].plan.requests[0].text = '\u0000넓'),
        (p) => p[19].plan.requests[0].source_end--,
        (p) => p[6].layout.rectangles.pop(),
        (p) => p[7].layout.curves.pop(),
        (p) => p[13].layout.paths.pop(),
      ]) {
        const altered = structuredClone(c);
        mutate(altered.paragraphs.flatMap((p) => p.equationPaint ?? []));
        assert.throws(
          () => printEquationSources(altered),
          /PrintObjectCoverageUnverified:equations/,
          String(mutate),
        );
      }
    },
  );
