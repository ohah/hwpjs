import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeEquationStyles } from '../../js/hwpx-equation-styles.mjs';
import { equationAdvance } from '../../web/preview/equation-font-metrics.mjs';
import { measureEquationRequests } from '../../web/preview/equation-font-measure.mjs';
import {
  collapsedEquationLayout,
  fitEquationFrame,
  storedEquationFrame,
} from '../../web/preview/equation-frame.mjs';
import { paintEquation } from '../../web/preview/equation-paint.mjs';
import { recordPageText } from '../../web/preview/page-text-layer.mjs';

const request = (text, { italic = false, size = 1, role = 'symbol' } = {}) => ({
  text,
  role,
  size,
  style: { italic, bold: false },
});
const width = (...parts) =>
  parts.reduce((sum, part, index) => sum + equationAdvance(part, parts[index - 1]).width, 0);
const near = (actual, expected, within = 0.03) =>
  assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);

test('letters and signs are as wide as in the boxes that Hancom Office stored', () => {
  near(width(request('10')), 0.955);
  near(width(request('='), request('2')), 1.46);
  // The minus belongs to the 9 and has no space around it.
  near(width(request('='), request('-'), request('9')), 2.14);
  near(width(request('ABC')), 2.102 - 0.125);
  near(width(request('ADE')), 2.17 - 0.125);
  near(width(request('k', { italic: true })), 0.602 - 0.125);
  const spaced = equationAdvance(request('-'), request('2'));
  assert.equal(spaced.space, 0.15);
  near(spaced.width, 0.983);
  // A script does not take the sign for one between two operands.
  assert.equal(equationAdvance(request('-', { size: 0.65 }), request('2')).space, 0);
});

test('수식의 원문자 한글 자음은 반각이고 일반 한글은 전각이다', () => {
  assert.equal(width(request('㉠'), request('㉭')), 1);
  assert.equal(width(request('㉮'), request('가')), 2);
  const w = width(request('㉠'), request(','), request('㉡'), request(','), request('㉢'));
  const layout = {
    box: { width: (w + 0.5) * 12, ascent: 10.32, descent: 1.68 },
    glyphs: [],
    rules: [],
  };
  const fitted = fitEquationFrame(layout, { width: 2826 / 75, height: 15, ascent: 11.7 });
  near(fitted.box.ascent + fitted.box.descent, 15);
});

test('도함수와 팩토리얼, 삼각형의 수식 폭으로 저장한 높이를 판별한다', () => {
  const variable = (text) => request(text, { italic: true });
  near(width(request('5'), request('!')), 675 / 900);
  near(width(request('P'), request('′')), 750 / 900);
  near(width(variable('y'), request('′')) + 0.125, 712 / 900);
  // f, thin space, prime, two delimiters with their gaps, and x.
  const w = width(variable('f'), request('′'), variable('x')) + 0.125 + 2 * (0.39 + 0.05);
  const derivative = {
    box: { width: w * 12, ascent: 10.62, descent: 1.98 },
    glyphs: [],
    rules: [],
  };
  const frame = { width: 1987 / 75, height: 15, ascent: 11.7 };
  const fitted = fitEquationFrame(derivative, frame);
  assert.equal(fitted.box.ascent + fitted.box.descent, 15);
  const triangle = width(request('△'), request('ABC', { italic: true })) + 0.25;
  assert.ok(2100 / 900 / triangle >= 0.75);
});

test('only the equation fonts of Hancom Office have these widths', () => {
  const context = {
    save() {},
    restore() {},
    measureText: () => ({ width: 5, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 1 }),
  };
  const [own] = measureEquationRequests(context, [request('2', { size: 10 })], 'HYhwpEQ');
  assert.deepEqual([own.box.width, own.box.ascent], [4.77, 8.6]);
  assert.equal(own.box.ascent + own.box.descent, 10);
  const [other] = measureEquationRequests(context, [request('2', { size: 10 })], 'Cambria Math');
  assert.deepEqual(other.box, { width: 5, ascent: 7, descent: 1 });
});

const layout = {
  box: { width: 100, ascent: 80, descent: 20 },
  glyphs: [{ request: 0, x: 50, baseline: 0, width: 40, space: 10 }],
  rules: [{ x: 0, y: -80, width: 100, thickness: 2 }],
  paths: [
    {
      thickness: 2,
      points: [
        { x: 1, y: -79 },
        { x: 99, y: 19 },
      ],
    },
  ],
  rectangles: [{ x: 90, y: 10, width: 10, height: 10 }],
};

test('an equation fills the box of the file, and everything in it keeps its place', () => {
  const style = {
    base_line: '75',
    source_size: {
      width: '9000',
      height: '6000',
      width_relative_to: 'ABSOLUTE',
      height_relative_to: 'ABSOLUTE',
    },
  };
  const frame = storedEquationFrame(style);
  assert.deepEqual(frame, { width: 120, ascent: 60, height: 80 });
  const fitted = fitEquationFrame(layout, frame);
  assert.deepEqual(fitted.box, { width: 120, ascent: 60, descent: 20 });
  assert.deepEqual(fitted.glyphs, [{ request: 0, x: 60, baseline: 4, width: 48, space: 12 }]);
  assert.deepEqual(fitted.rules, [{ x: 0, y: -60, width: 120, thickness: 2 }]);
  assert.deepEqual(fitted.rectangles, [{ x: 108, y: 12, width: 12, height: 8 }]);
  for (const { x, y } of fitted.paths[0].points)
    assert.ok(x >= 1 && x <= 119 && y >= -59 && y <= 19, `${x} ${y}`);
  assert.equal(storedEquationFrame({ ...style, base_line: null }), null);
  assert.equal(
    storedEquationFrame({
      ...style,
      source_size: { ...style.source_size, width_relative_to: 'PAGE' },
    }),
    null,
  );
});

test('글자처럼 놓인 수식의 양옆 여백은 줄 폭과 시작점에만 더한다', () => {
  const style = {
    node: 0,
    base_line: '75',
    base_unit: '900',
    font: 'HYhwpEQ',
    text_color: null,
    line_mode: null,
    error_name: null,
    source_size: {
      node: 2,
      width: '9000',
      height: '6000',
      width_relative_to: 'ABSOLUTE',
      height_relative_to: 'ABSOLUTE',
      protect: '0',
      other_attributes: 0,
      direct_children: 0,
    },
  };
  const decode = (change) =>
    decodeEquationStyles(new TextEncoder().encode(JSON.stringify([{ ...style, ...change }])))[0];
  const raw = { ...layout, curves: layout.paths };
  for (const value of [true, false, null]) {
    assert.equal(
      decode({ inline_margins: [0, 0], affect_line_spacing: value }).affect_line_spacing,
      value,
    );
  }
  for (const value of [0, 1, 'true', {}, []])
    assert.throws(
      () => decode({ inline_margins: [0, 0], affect_line_spacing: value }),
      /InvalidHwpxEquationStyles/,
    );
  assert.throws(() => decode({ affect_line_spacing: true }), /InvalidHwpxEquationStyles/);
  for (const value of [false, true, undefined, null])
    assert.equal(decode({ inline_margins: [0, 0], empty_version: value }).empty_version, value);
  for (const value of [0, 1, '', 'true', {}, []])
    assert.throws(
      () => decode({ inline_margins: [0, 0], empty_version: value }),
      /InvalidHwpxEquationStyles/,
    );
  assert.throws(() => decode({ empty_version: true }), /InvalidHwpxEquationStyles/);
  const without = fitEquationFrame(raw, storedEquationFrame(decode({})));
  const withMargins = fitEquationFrame(
    raw,
    storedEquationFrame(decode({ inline_margins: [75, 150] })),
  );
  assert.deepEqual(withMargins.box, { ...without.box, width: 123 });
  for (const key of ['glyphs', 'rules', 'rectangles'])
    assert.deepEqual(
      withMargins[key],
      without[key].map((item) => ({ ...item, x: item.x + 1 })),
    );
  for (const key of ['paths', 'curves'])
    assert.deepEqual(
      withMargins[key][0].points,
      without[key][0].points.map((p) => ({ ...p, x: p.x + 1 })),
    );
  for (const pair of [null, [0, 0]])
    assert.deepEqual(
      fitEquationFrame(raw, storedEquationFrame(decode({ inline_margins: pair }))),
      without,
    );
  for (const pair of [[-1, 0], [1], [1, 2, 3], [1, 0.5], [1, 32768], ['1', 0], {}])
    assert.throws(() => decode({ inline_margins: pair }), /InvalidHwpxEquationStyles/);
  assert.throws(
    () => decode({ source_size: null, inline_margins: [1, 1] }),
    /InvalidHwpxEquationStyles/,
  );
});

test('서로 이어진 두 분수식에서 납작해진 앞 틀의 크기와 양쪽 원문을 유지한다', () => {
  const formula = (unit, width) => ({
    unit,
    sourceStyle: {
      base_line: '70',
      source_size: {
        width_relative_to: 'ABSOLUTE',
        height_relative_to: 'ABSOLUTE',
        width,
        height: 1500,
      },
    },
    plan: { requests: ['g', 'x', '=', 'P', '․△'].map((text) => ({ text })) },
    layout: { box: { width: 100, ascent: 14, descent: 6 }, rules: [{}] },
  });
  const first = formula(3, 336),
    next = formula(4, 7500);
  next.plan.requests.splice(4, 1, { text: '⋅' }, { text: '△' });
  const saved = structuredClone([first, next]);
  const fitted = collapsedEquationLayout(first, next);
  assert.equal(fitted.hidden, true);
  near(fitted.box.width, 336 / 75);
  assert.deepEqual([first, next], saved);
  assert.equal(
    fitEquationFrame(first.layout, storedEquationFrame(first.sourceStyle)),
    first.layout,
  );
  for (const later of [
    formula(5, 7500),
    formula(4, 336),
    { ...next, layout: { ...next.layout, hidden: true } },
    { ...next, layout: { ...next.layout, rules: [] } },
    { ...next, plan: { requests: ['g', 'x', '=', 'Q', '․△'].map((text) => ({ text })) } },
    { ...next, plan: { requests: [{ text: 'z' }, { text: 'x' }, { text: '=' }] } },
  ])
    assert.equal(collapsedEquationLayout(first, later), null);
  assert.equal(collapsedEquationLayout(formula(3, 750), next), null);
});

test('a tall integral fits a taller source frame only when the widths also agree', () => {
  const integral = {
    ...layout,
    curves: [
      {
        thickness: 2,
        points: [
          { x: 70, y: -79 },
          { x: 40, y: 19 },
        ],
      },
    ],
  };
  const frame = { width: 105, height: 138, ascent: 86 };
  const fitted = fitEquationFrame(integral, frame);
  assert.deepEqual(fitted.box, { width: 105, ascent: 86, descent: 52 });
  const [top, bottom] = fitted.curves[0].points;
  assert.ok(top.y < -84 && top.y >= -85 && bottom.y > 50 && bottom.y <= 51);
  assert.equal(fitEquationFrame(layout, frame), layout);
  assert.equal(fitEquationFrame(integral, { ...frame, height: 141 }), integral);
  assert.equal(fitEquationFrame(integral, { ...frame, width: 140 }), integral);
  assert.equal(fitEquationFrame(integral, { ...frame, height: 74 }), integral);
  assert.equal(integral.box.ascent, 80);
});

test('a fitted delimiter touching the bottom stays paintable after rounding', () => {
  const source = {
    box: { width: 76, ascent: 24, descent: 12 },
    glyphs: [],
    rules: [],
    rectangles: [{ x: 12, y: -22.75, width: 0.6, height: 34.75 }],
  };
  const height = 2787 / 75;
  const fitted = fitEquationFrame(source, { width: 76, height, ascent: (height * 68) / 100 });
  const rect = fitted.rectangles[0];
  const calls = [];
  const context = { save() {}, restore() {}, fillRect: (...args) => calls.push(args) };
  const plan = { ready: true, blockers: [], requests: [] };
  const draw = (value) => paintEquation(context, plan, value, 'HYhwpEQ', 0, 0);
  draw(fitted);
  assert.equal(calls.length, 1);
  assert.ok(rect.y + rect.height <= fitted.box.descent);
  assert.ok(fitted.box.descent - (rect.y + rect.height) < 1e-12);
  assert.throws(
    () => draw({ ...fitted, rectangles: [{ ...rect, height: rect.height + 0.001 }] }),
    /InvalidEquationPaintPlan/,
  );
  assert.equal(calls.length, 1);
});

test('the box of another script is not used', () => {
  assert.equal(fitEquationFrame(layout, { width: 210, ascent: 60, height: 80 }), layout);
  assert.equal(fitEquationFrame(layout, { width: 100, ascent: 60, height: 200 }), layout);
  assert.equal(fitEquationFrame(layout, null), layout);
});

test('a letter of another font is centred in the room of its own', () => {
  const calls = [];
  const context = {
    save() {},
    restore() {},
    translate: (x, y) => calls.push(['translate', x, y]),
    scale: (x) => calls.push(['scale', x]),
    fillText: (text, x, y) => calls.push([text, x, y]),
    measureText: () => ({ width: 20 }),
  };
  const plan = { ready: true, blockers: [], requests: [request('-', { size: 10 })] };
  const one = (glyph) => {
    calls.length = 0;
    paintEquation(
      context,
      plan,
      {
        box: { width: 60, ascent: 8, descent: 2 },
        glyphs: [{ request: 0, baseline: 0, ...glyph }],
        rules: [],
      },
      'HYhwpEQ',
      5,
      50,
    );
    return calls;
  };
  assert.deepEqual(one({ x: 10, width: 40, space: 10 }), [['−', 25, 50]]);
  assert.deepEqual(one({ x: 10, width: 22, space: 0 }), [
    ['translate', 15, 50],
    ['scale', 1.1],
    ['−', 0, 0],
  ]);
  assert.deepEqual(one({ x: 10 }), [['−', 15, 50]]);
});

test('수식의 표시 문자와 첨자 위치를 인쇄 PDF에 기록하고 숨은 수식은 제외한다', () => {
  const stack = [];
  let matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const painted = [];
  const ctx = {
    getTransform: () => matrix,
    save: () => stack.push({ ...matrix }),
    restore: () => {
      matrix = stack.pop();
    },
    translate(x, y) {
      matrix.e += x;
      matrix.f += y;
    },
    scale(x) {
      matrix.a *= x;
    },
    fillText: (text) => painted.push(text),
    measureText: (text) => ({ width: 10 * text.length }),
  };
  const layer = recordPageText(ctx);
  const plan = {
    ready: true,
    blockers: [],
    requests: [request('Q', { size: 10 }), request('-', { size: 10 }), request('12', { size: 8 })],
  };
  const formula = {
    box: { width: 60, ascent: 10, descent: 6 },
    glyphs: [
      { request: 0, x: 0, baseline: 0 },
      { request: 1, x: 12, baseline: 0, width: 11, space: 0 },
      { request: 2, x: 25, baseline: 4 },
    ],
    rules: [],
  };
  const draw = (value) => paintEquation(ctx, plan, value, 'HYhwpEQ', 20, 50);
  draw({ ...formula, hidden: true });
  assert.throws(
    () => draw({ ...formula, glyphs: formula.glyphs.slice(0, 2) }),
    /InvalidEquationPaintPlan/,
  );
  assert.deepEqual(layer.runs(), []);
  draw(formula);
  assert.deepEqual(painted, ['Q', '−', '12']);
  assert.deepEqual(
    layer.runs().map((run) => run.letters.map((l) => l.text).join('')),
    ['Q', '-', '12'],
  );
  assert.deepEqual(
    layer.runs().map((run) => run.matrix),
    [
      [1, 0, 0, 1, 20, 41.5],
      [1.1, 0, 0, 1, 32, 41.5],
      [1, 0, 0, 1, 45, 47.2],
    ],
  );
});

test('곡선으로 그리는 수식 괄호는 검색되며 꺾쇠와 다른 곡선은 괄호로 읽지 않는다', (t) => {
  const previous = globalThis.Path2D;
  t.after(() => {
    if (previous === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previous;
  });
  globalThis.Path2D = class {
    moveTo() {}
    bezierCurveTo() {}
  };
  let strokes = 0;
  const ctx = {
    save() {},
    restore() {},
    setLineDash() {},
    stroke() {
      strokes++;
    },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  const layer = recordPageText(ctx);
  const side = (xs, ys) => ({
    thickness: 1,
    points: xs.map((x, i) => ({ x, y: ys[i] })),
  });
  const y = [-9, -9, -6, -3, 0, 3, 3];
  const left = [6, 3, 1, 1, 1, 3, 6];
  const plan = { ready: true, blockers: [], requests: [], matrix_delimiters: true };
  const value = {
    box: { width: 26, ascent: 10, descent: 4 },
    glyphs: [],
    rules: [],
    curves: [
      side(left, y),
      side(
        left.map((x) => 26 - x),
        y,
      ),
      side([6, 6, 1, 1, 1, 6, 6], [-9, -9, -3, -3, -3, 3, 3]),
      side([6, 3, 3, 3, 3, 3, 1], [-8, -9, -9, -3, 3, 3, 2]),
    ],
  };
  paintEquation(ctx, plan, value, 'HYhwpEQ', 10, 40);
  assert.equal(strokes, 4);
  assert.deepEqual(
    layer.runs().map((r) => [r.letters[0].text, ...r.matrix.slice(4), r.width, r.height]),
    [
      ['(', 10.5, 30.5, 6, 13],
      [')', 29.5, 30.5, 6, 13],
    ],
  );
});
