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
async function read(t, format, scripts = null) {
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
    const bytes = scripts ? await editEquations(format, input, scripts) : input;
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
  ["alpha + beta neq gamma + f'(x) + A \ue04d B \u{f0040} C", 'α + β ≠ γ + f ′ ( x ) + A ∣ B ∾ C'],
  ['x^2_1 + y_2^3', 'x 1 2 + y 2 3'],
  ['root 3 of x', 'x 3', 0, 0, 1],
  ['dint x dx + oint y dy', 'x dx + y dy', 0, 0, 0, 5],
  ['LEFT ( a over b RIGHT ) + LEFT [ x RIGHT ]', 'a b + x', 1, 6, 0, 2],
  ['bmatrix{1&2#3&4} + dmatrix{2&1#1&2}', '1 2 3 4 + 2 1 1 2', 0, 8],
  ['dot x + ddot y + hat z', 'x + y + z', 0, 0, 0, 8],
  ['bold x + rm y + BOX{㈎} + BOX{1 over 2}', 'x + y + ㈎ + 1 2', 1, 0, 0, 8],
  [
    'x atop y + 2x overa^2 + dy overdx + rmbarOD + BARX + bar{F primeF}',
    'x y + 2 x a 2 + dy dx + OD + X + F ′ F',
    2,
    0,
    0,
    3,
  ],
  ['"넓이" = pi r^2 + piover7', '넓이 = π r 2 + π 7', 1],
  ['lim _{x -> 0} sin x over x', 'lim x → 0 sin x x', 1],
  ['LEFT VERT x RIGHT VERT', 'x', 0, 4],
  ['root {4} of {root 3 of {x over y}}', 'x y 3 4', 1, 0, 2],
  [
    'matrix{1&2#3&4} + LADDER{ 2 & 12 & 18 # 3 & 6 & 9 # 2 & 3 & }',
    '1 2 3 4 + 2 12 18 3 6 9 2 3',
    0,
    3,
  ],
  ['log a + exp t + LEFT ( m, sigmaRIGHT )', 'log a + exp t + m , σ', 0, 0, 0, 2],
  [
    'sum_k=1 ^6 + prod _{i=1} ^{n} x _{i} + it _{5} rm SMALLPROD it _{it 2}',
    '∑ k = 1 6 + ∏ i = 1 n x i + ∏ 5 2',
  ],
  ['A subseteq B cap C CUP D SMALLINTER E + 4 cdot3', 'A ⊆ B ∩ C ∪ D ∩ E + 4 ⋅ 3'],
  ['dyad a + tilde b', 'a + b', 0, 0, 0, 6],
  ['한글 + α {}^{1)}', '한글 + α 1 )'],
];
async function editEquations(format, input, scripts) {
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
    assert.equal(sites.length, scripts.length);
    for (const [i, site] of sites.entries()) {
      const script = scripts[i];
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
    const reopened = h5
      ? check
          .equationSnapshot(0, 'version-only')
          .map((row) => String.fromCharCode(...row.scriptUtf16LE))
      : check.equationScripts(0).rows.map((row) => row.value);
    assert.deepEqual(reopened, scripts);
    return saved;
  } finally {
    check.close();
  }
}

for (const format of ['hwp5', 'hwpx'])
  test(
    format + ' saved math binds script spans and every glyph in native paint order',
    async (t) => {
      const c = await read(
        t,
        format,
        edits.map(([script]) => script),
      );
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
      const ladder = paints[14].layout;
      const [upper, lower, divider] = ladder.rectangles;
      assert.ok(upper.width > upper.height && lower.width > lower.height);
      assert.ok(divider.width < divider.height && upper.y < lower.y);
      assert.equal(upper.x, divider.x);
      assert.equal(lower.x, divider.x);
      const [first, , , second, , , bottomLeft, bottomRight] = ladder.glyphs.slice(5);
      assert.ok(first.baseline < second.baseline && second.baseline < bottomLeft.baseline);
      assert.ok(first.x < divider.x && second.x < divider.x);
      assert.ok(
        divider.x < bottomLeft.x &&
          bottomLeft.x < bottomRight.x &&
          bottomLeft.baseline === bottomRight.baseline,
      );
      const [sum, index, equals, start, end] = paints[16].layout.glyphs;
      assert.ok(end.baseline < sum.baseline && sum.baseline < index.baseline);
      assert.equal(index.baseline, equals.baseline);
      assert.equal(index.baseline, start.baseline);
      const [product, left, right] = paints[16].layout.glyphs.slice(-3);
      assert.ok(left.x < product.x && product.x < right.x);
      assert.ok(left.baseline > product.baseline && right.baseline > product.baseline);
      assert.equal(paints[16].plan.inline_print_ink.resolved_font_scopes, 2);
      assert.ok(paints[2].layout.glyphs[1].baseline > paints[2].layout.glyphs[2].baseline);
      const compact = paints[9].layout.glyphs;
      assert.equal(compact[3].baseline, compact[4].baseline);
      assert.ok(compact[4].baseline < compact[5].baseline);
      assert.ok(compact[8].baseline < compact[9].baseline);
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
        (p) => (p[16].layout.recovery_diagnostics[0].offset += 1),
        (p) => (p[16].plan.recovery_diagnostics[0].kind = 'missing_closing_brace'),
        (p) => p[8].layout.curves.pop(),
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
        (p) => p[14].layout.rectangles.shift(),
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

for (const format of ['hwp5', 'hwpx'])
  test(format + ' delimiter preview warns and preserves every saved script', async (t) => {
    const corrections = [
      ['{4!}over3!}=4', 'factorial_group', '4!3!=4'],
      ['(e^beta} +5)=0', 'exponent_closer', '(eβ+5)=0'],
      ['=sqrt { rm {bar { AF prime}}^2 -{bar { AF}}}^2 }', 'radical_closer', '=AF′2-AF2'],
      ['=2 ^{2} +1 ^{2} - left(`{BOX{````-2 ````}`right)}', 'crossed_box', '=22+12--2'],
      ['g(t) = cases { {x} # { y', 'cases_at_end', 'g(t)=xy'],
    ];
    const c = await read(
      t,
      format,
      edits.map(([src], i) => corrections[i]?.[0] ?? src),
    );
    const paints = c.paragraphs.flatMap((p) => p.equationPaint ?? []);
    assert.equal(c.equationPaintWarnings.length, corrections.length);
    for (const [i, [, kind, labels]] of corrections.entries()) {
      const { plan, layout, node } = paints[i];
      const warning = c.equationPaintWarnings.find((item) => item.node === node);
      assert.equal(warning.warning, 'EquationDelimiterPreview');
      assert.equal(warning.correction.kind, kind);
      assert.deepEqual(plan.recovered_delimiter, layout.recovered_delimiter);
      assert.deepEqual(warning.diagnostics, plan.recovery_diagnostics);
      assert.equal(plan.inline_print_ink, null);
      assert.equal(layout.glyphs.map((g) => plan.requests[g.request].text).join(''), labels);
    }
    const [frac, , sqrt, box, cases] = paints.map((p) => p.layout);
    assert.equal(frac.rules.length, 1);
    assert.ok(frac.glyphs[1].baseline < frac.glyphs[3].baseline);
    assert.ok(frac.glyphs[3].baseline > frac.glyphs[4].baseline);
    assert.equal(sqrt.paths.length, 1);
    assert.equal(box.curves.length, 6);
    assert.ok(cases.glyphs.at(-1).baseline > cases.glyphs.at(-2).baseline);
    assert.throws(() => printEquationSources(c), /PrintObjectCoverageUnverified:equations/);
    c.equationPaintWarnings = [];
    assert.throws(() => printEquationSources(c), /PrintObjectCoverageUnverified:equations/);
  });
