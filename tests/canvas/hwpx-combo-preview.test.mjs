import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { workerCanvasHarness } from './worker-harness.mjs';
import {
  supportedPrintCombo,
  supportedPrintComboResource,
} from '../../web/preview/print-chart-combo.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';

async function render(t, variant, harness = null) {
  const bytes = execFileSync('python3', [
    fileURLToPath(new URL('./hwpx-combo-fixture.py', import.meta.url)),
    variant,
  ]);
  const h = harness ?? (await workerCanvasHarness(t, { paintFrames: true }));
  const ctx = h.canvas.getContext();
  const calls = [];
  for (const name of ['beginPath', 'fillRect', 'moveTo', 'lineTo', 'stroke', 'fill', 'fillText'])
    ctx[name] = (...args) =>
      calls.push({ name, args, color: ctx.fillStyle, stroke: ctx.strokeStyle });
  assert.equal((await h.send({ kind: 'load', format: 'hwpx', bytes })).error, undefined);
  const { content, error } = await h.send({ kind: 'enable' });
  assert.equal(error, undefined);
  assert.equal(content.chartTargets.length, 1);
  let observed;
  h.renderer.chartReader(async (section, wrapper) => {
    const reply = await h.send({ kind: 'chart-display', section, wrapper }, false);
    observed = reply.chart;
    return observed;
  });
  h.renderer.show(content);
  h.paint();
  await new Promise((resolve) => setImmediate(resolve));
  calls.length = 0;
  h.paint();
  assert.deepEqual(
    observed?.plots.map(({ kind }) => kind),
    ['barChart', 'lineChart'],
  );
  assert.deepEqual(
    observed.axes.map(({ kind }) => kind),
    variant.startsWith('dual')
      ? ['valAx', 'valAx', 'catAx', ...(variant === 'dual-own' ? ['catAx'] : [])]
      : variant === 'other-axis'
        ? ['valAx', 'catAx', 'valAx']
        : ['valAx', 'catAx'],
  );
  assert.ok(observed.axis_links.every(({ target }) => target.status === 'resolved'));
  assert.deepEqual(
    observed.axis_links.map(({ id }) => id),
    variant === 'dual-own'
      ? [1, 2, 3, 4]
      : variant.startsWith('dual')
        ? [1, 2, 3, 1]
        : [1, 2, 2, variant === 'other-axis' ? 3 : 1],
  );
  return { chart: h.renderer.chartPreviews()[0], calls, observed };
}

// The data comes before every label. The legend has a line sample of its own.
const dataCalls = (calls) => {
  const labels = calls.findIndex(({ name }) => name === 'fillText');
  return labels < 0 ? calls : calls.slice(0, labels);
};

function geometryCalls(calls) {
  const data = dataCalls(calls);
  return {
    columns: data.filter(({ name, color }) => name === 'fillRect' && color === '#6182D6'),
    line: data.filter(({ name, stroke }) => name === 'lineTo' && stroke === '#FF843A'),
  };
}

for (const variant of ['same', 'reversed', 'bounded'])
  test(`synthetic same-axis HWPX draws columns and line on one Canvas domain (${variant})`, async (t) => {
    const { chart, calls, observed } = await render(t, variant);
    const projection = chartPreviewPrimitives(observed);
    if (process.env.HWPJS_COMBO_EXPECT_BASELINE === '1') {
      assert.equal(observed.combo_between_category_axes, undefined);
      assert.equal(chart, undefined);
      assert.equal(projection.reason, 'UnsupportedComboChartPaint');
      assert.deepEqual(geometryCalls(calls), { columns: [], line: [] });
      return;
    }
    assert.equal(observed.combo_between_category_axes, true);
    assert.ok(chart, JSON.stringify(projection));
    assert.equal(supportedPrintComboResource(observed), true);
    assert.equal(supportedPrintCombo(projection, observed), true);
    const forged = structuredClone(projection);
    forged.lines[0].paths[0][0].y -= 0.01;
    assert.equal(supportedPrintCombo(forged, observed), false);
    const maximum = variant === 'bounded' ? 50 : 40;
    assert.deepEqual([projection.minimum, projection.maximum], [0, maximum]);
    const { columns, line } = geometryCalls(calls);
    assert.equal(columns.length, 3);
    assert.equal(line.length, 2);
    assert.ok(calls.indexOf(columns.at(-1)) < calls.indexOf(line[0]));

    // The fixture's 20-unit column sets the pixel unit for both plot families.
    const [x, y, width, height] = columns[1].args;
    const zero = y + height;
    const unit = height / 20;
    const center = ([left, , band]) => left + band / 2;
    const close = (actual, expected) =>
      assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
    close(line[0].args[0], x + width / 2);
    close(line[0].args[1], zero - 40 * unit);
    close(line[1].args[0], center(columns[2].args));
    close(line[1].args[1], zero - 5 * unit);
    close(columns[0].args[3], 1.5 * unit);
    const start = calls.find(({ name, stroke }) => name === 'moveTo' && stroke === '#FF843A');
    close(start.args[0], center(columns[0].args));
    close(start.args[1], zero - 10 * unit);
    assert.equal(start.args[0] > line[1].args[0], variant === 'reversed');

    // Round numbers at equal distances, each at the height of its own value.
    const ticks = calls.filter(({ name, args }) => name === 'fillText' && /^\d+$/.test(args[0]));
    const values = ticks.map(({ args }) => Number(args[0]));
    const step = values[1];
    assert.ok([10, 20, 50].includes(step), String(step));
    assert.deepEqual(
      values,
      values.map((_, i) => i * step),
    );
    assert.ok(variant === 'bounded' ? values.at(-1) <= maximum : values.at(-1) > maximum);
    for (const [i, { args }] of ticks.entries()) close(args[2], zero - values[i] * unit);
  });

for (const [variant, reason] of [
  ['midCat', 'UnsupportedComboChartPaint'],
  ['crossAt', 'UnsupportedComboChartPaint'],
  ['other-axis', 'UnsupportedComboChartPaint'],
  ['mismatch', 'UnsupportedComboChartCategories'],
]) {
  test(`synthetic HWPX combo refuses ${variant} before painting either series`, async (t) => {
    const { chart, calls, observed } = await render(t, variant);
    assert.equal(observed.combo_between_category_axes, variant === 'mismatch' ? true : undefined);
    assert.equal(chart?.placeholder, true);
    assert.deepEqual(chart.primitives, { state: 'unavailable', reason });
    assert.equal(chartPreviewPrimitives(observed).reason, reason);
    assert.deepEqual(geometryCalls(calls), { columns: [], line: [] });
  });
}

const colors = ['#6182D6', '#FF843A', '#B2B2B2', '#FFD700'];
const center = ([left, , width]) => left + width / 2;
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

for (const [variant, range, barValues, lineValues] of [
  ['signed', [-30, 40], [[-8, 20, 0]], [[-30, 40, 5]]],
  ['negative', [-30, 0], [[-8, -20, -3]], [[-30, -6, -2]]],
  [
    'multi',
    [-50, 50],
    [
      [-8, 20, 0],
      [12, -10, 5],
    ],
    [
      [-30, 40, 5],
      [50, 5, -50],
    ],
  ],
  [
    'multi-reversed',
    [-50, 50],
    [
      [-8, 20, 0],
      [12, -10, 5],
    ],
    [
      [-30, 40, 5],
      [50, 5, -50],
    ],
  ],
]) {
  test(`signed/multi combo paints shared geometry and ordered colors (${variant})`, async (t) => {
    const { chart, calls, observed } = await render(t, variant);
    assert.ok(chart, JSON.stringify(chartPreviewPrimitives(observed)));
    assert.deepEqual([chart.primitives.minimum, chart.primitives.maximum], range);

    const barCalls = barValues.map((_, i) =>
      dataCalls(calls).filter(({ name, color }) => name === 'fillRect' && color === colors[i]),
    );
    const lineCalls = lineValues.map((_, i) =>
      dataCalls(calls).filter(
        ({ name, stroke }) =>
          ['moveTo', 'lineTo'].includes(name) && stroke === colors[barValues.length + i],
      ),
    );
    const legendNames = [
      ...barValues.map((_, i) => `Bar ${i === 0 ? 'A' : 'B'}`),
      ...lineValues.map((_, i) => `Line ${i === 0 ? 'A' : 'B'}`),
    ];
    const labels = calls.filter(
      ({ name, args }) => name === 'fillText' && legendNames.includes(args[0]),
    );
    assert.deepEqual(
      labels.map(({ args }) => args[0]),
      legendNames,
    );
    for (const [i, label] of labels.entries()) {
      const swatch = calls[calls.indexOf(label) - 1];
      // A square for a column and a line sample for a line.
      const line = i >= barValues.length;
      assert.equal(swatch.name, line ? 'stroke' : 'fill');
      assert.equal(line ? swatch.stroke : swatch.color, colors[i]);
    }

    const [first, second] = barCalls[0];
    const zero = first.args[1];
    const unit = second.args[3] / 20;
    assert.ok(unit > 0);
    for (const [i, series] of barCalls.entries()) {
      assert.equal(series.length, 3);
      for (const [j, { args }] of series.entries()) {
        const value = barValues[i][j];
        close(args[1], zero - Math.max(0, value) * unit);
        close(args[3], Math.abs(value) * unit);
      }
    }
    for (const [i, series] of lineCalls.entries()) {
      assert.deepEqual(
        series.map(({ name }) => name),
        ['moveTo', 'lineTo', 'moveTo', 'lineTo'],
      );
      for (const [event, category] of [0, 1, 1, 2].entries()) {
        const [x, y] = series[event].args;
        const centers = barCalls.map((row) => center(row[category].args));
        close(x, centers.reduce((a, b) => a + b, 0) / centers.length);
        close(y, zero - lineValues[i][category] * unit);
      }
    }
    const reversed = variant === 'multi-reversed';
    assert.equal(center(barCalls[0][0].args) > center(barCalls[0][2].args), reversed);
    if (barCalls.length === 2) {
      assert.equal(center(barCalls[0][0].args) > center(barCalls[1][0].args), reversed);
      close(
        Math.abs(center(barCalls[0][0].args) - center(barCalls[1][0].args)),
        barCalls[0][0].args[2] * 1.2,
      );
    }
    assert.ok(calls.indexOf(barCalls.at(-1).at(-1)) < calls.indexOf(lineCalls[0][0]));
    const zeroAxis = calls.some(
      ({ name, args, stroke }, i) =>
        name === 'moveTo' &&
        stroke === '#868686' &&
        Math.abs(args[1] - zero) < 1e-8 &&
        calls[i + 1]?.name === 'lineTo' &&
        Math.abs(calls[i + 1].args[1] - zero) < 1e-8,
    );
    assert.ok(zeroAxis, 'category axis crosses the value axis at zero');
    const crossingTicks = calls.filter(
      ({ name, args, stroke }, i) =>
        name === 'moveTo' &&
        stroke === '#868686' &&
        Math.abs(args[1] - (zero - 5)) < 1e-8 &&
        calls[i + 1]?.name === 'lineTo' &&
        Math.abs(calls[i + 1].args[1] - (zero + 5)) < 1e-8,
    );
    // Marks stand between the categories, halfway from one center to the next.
    const centers = [0, 1, 3].map((i) => lineCalls[0][i].args[0]).sort((a, b) => a - b);
    const slot = centers[1] - centers[0];
    assert.deepEqual(
      crossingTicks.map(({ args }) => Math.round(((args[0] - centers[0]) / slot) * 1e6) / 1e6),
      [-0.5, 0.5, 1.5, 2.5],
    );
  });
}

test('a combo leaves out the column of a missing value and is not printed', async (t) => {
  const { chart, calls, observed } = await render(t, 'multi-missing');
  assert.equal(chart.placeholder, false);
  const count = (color) =>
    dataCalls(calls).filter((call) => call.name === 'fillRect' && call.color === color).length;
  assert.equal(count(colors[0]), 3);
  assert.equal(count(colors[1]), 2);
  assert.equal(chart.primitives.lines.length, 2);
  assert.ok(chartPreviewPrimitives(observed).state === 'ready');
});

test('stacked columns share their axis with a line', async (t) => {
  const { chart, calls, observed } = await render(t, 'multi-stacked');
  assert.equal(supportedPrintCombo(chart.primitives, observed), true);
  // -8 and -10 make -18, 20 stands alone, 0 and 5 make 5. The lines reach further.
  assert.deepEqual([chart.primitives.minimum, chart.primitives.maximum], [-50, 50]);
  const [first, second] = [0, 1].map((i) =>
    dataCalls(calls).filter((call) => call.name === 'fillRect' && call.color === colors[i]),
  );
  assert.equal(first[0].args[0], second[0].args[0]);
  const zero = first[0].args[1];
  const unit = first[1].args[3] / 20;
  // The second series starts where the first one with the same sign ends.
  close(second[0].args[1] + second[0].args[3], zero);
  close(second[1].args[1], zero);
  close(second[2].args[3], 5 * unit);
  const labels = calls.filter(
    ({ name, args }) => name === 'fillText' && /^(Bar|Line)/.test(args[0]),
  );
  assert.deepEqual(
    labels.map(({ args }) => args[0]),
    ['Bar A', 'Bar B', 'Line A', 'Line B'],
  );
});

test('a hidden category axis of the second value axis changes nothing', async (t) => {
  const h = await workerCanvasHarness(t, { paintFrames: true });
  const plain = await render(t, 'dual', h);
  const own = await render(t, 'dual-own', h);
  assert.equal(own.observed.axes.length, 4);
  assert.equal(own.observed.combo_distinct_value_axes, true);
  assert.equal(supportedPrintCombo(own.chart.primitives, own.observed), true);
  const shape = ({ calls }) => geometryCalls(calls);
  assert.deepEqual(shape(own), shape(plain));
});

for (const variant of ['dual', 'dual-reversed']) {
  test(`distinct value axes align independent scales on Canvas (${variant})`, async (t) => {
    const { chart, calls, observed } = await render(t, variant);
    const byId = new Map(observed.axes.map((axis) => [axis.id.value, axis]));
    const [bar, trend] = observed.plots;
    assert.deepEqual(
      observed.axis_links.map(({ plot_node, target }) => [plot_node, target.node]),
      [
        [bar.node, byId.get(1).node],
        [bar.node, byId.get(2).node],
        [trend.node, byId.get(3).node],
        [trend.node, byId.get(1).node],
      ],
    );
    assert.deepEqual(
      [...byId].map(([id, axis]) => [id, axis.position.value, axis.cross_axis.value]),
      [
        [3, 'r', 1],
        [2, 'l', 1],
        [1, 'b', 2],
      ],
    );
    assert.deepEqual(
      [byId.get(3).scaling.minimum.value.value, byId.get(3).scaling.maximum.value.value],
      [900, 1700],
    );
    assert.ok(chart, JSON.stringify(chartPreviewPrimitives(observed)));
    assert.equal(observed.combo_distinct_value_axes, true);
    assert.equal(observed.combo_between_category_axes, undefined);
    const projection = chartPreviewPrimitives(observed);
    assert.equal(supportedPrintComboResource(observed), true);
    assert.equal(supportedPrintCombo(projection, observed), true);
    const wrongAxis = structuredClone(projection);
    delete wrongAxis.right_value_axis;
    assert.equal(supportedPrintCombo(wrongAxis, observed), false);
    const { columns, line } = geometryCalls(calls);
    assert.equal(columns.length, 3);
    assert.equal(line.length, 2);
    const top = columns[1].args[1];
    const height = columns[1].args[3];
    assert.ok(height > 0);
    const labels = calls.filter(({ name }) => name === 'fillText').map(({ args }) => args);
    // Each scale has ends of its own: the left one goes on to the next round number.
    const upper = Math.min(...labels.filter(([text]) => /^\d+$/.test(text)).map(([, , y]) => y));
    const rightY = (value) => {
      const plotHeight = top + height - upper;
      return upper + ((1700 - value) / 800) * plotHeight;
    };
    const leftY = (value) => top + ((20 - value) / 20) * height;
    close(columns[0].args[1], leftY(1.5));
    close(line[0].args[1], rightY(1500));
    close(line[1].args[1], rightY(1300));
    close(line[0].args[0], center(columns[1].args));
    close(line[1].args[0], center(columns[2].args));
    const start = calls.find(({ name, stroke }) => name === 'moveTo' && stroke === '#FF843A');
    close(start.args[0], center(columns[0].args));
    close(start.args[1], rightY(1000));
    assert.equal(start.args[0] > line[1].args[0], variant === 'dual-reversed');

    const left = labels.find(([text]) => text === '20');
    const right = labels.find(([text]) => text === '900');
    close(left[2], top);
    close(right[2], rightY(900));
    const rightEdge = right[1] - 14.1;
    assert.ok(rightEdge > Math.max(...columns.map(({ args }) => args[0] + args[2])));
    const rightLabels = labels.filter(([, x]) => x === right[1]);
    assert.equal(byId.get(3).major_tick_mark.value, 'out');
    assert.deepEqual(
      rightLabels.map(([text]) => Number(text)),
      [900, 1100, 1300, 1500, 1700],
    );
    for (const [text, , y] of rightLabels) {
      const value = Number(text);
      close(y, rightY(value));
      const marks = calls.filter(
        ({ name, stroke, args }, i) =>
          name === 'moveTo' &&
          stroke === '#868686' &&
          Math.abs(args[0] - rightEdge) < 1e-8 &&
          Math.abs(args[1] - rightY(value)) < 1e-8 &&
          calls[i + 1]?.name === 'lineTo' &&
          Math.abs(calls[i + 1].args[0] - (rightEdge + 5)) < 1e-8 &&
          Math.abs(calls[i + 1].args[1] - rightY(value)) < 1e-8,
      );
      // The fixture requests one outward mark per major tick on the right.
      assert.equal(marks.length, 1, `right tick at ${value}`);
    }
  });
}

for (const [variant, observation, reason] of [
  ['dual-bad-cross', undefined, 'UnsupportedComboChartPaint'],
]) {
  test(`distinct value axes refuse ${variant} without partial Canvas paint`, async (t) => {
    const { chart, calls, observed } = await render(t, variant);
    assert.equal(observed.combo_distinct_value_axes, observation);
    assert.equal(chart?.placeholder, true);
    assert.deepEqual(chart.primitives, { state: 'unavailable', reason });
    assert.equal(chartPreviewPrimitives(observed).reason, reason);
    assert.deepEqual(geometryCalls(calls), { columns: [], line: [] });
  });
}

test('shared bounds crop bars and intersect line segments at both plot edges', async (t) => {
  const { chart, calls, observed } = await render(t, 'signed-clipped');
  assert.ok(chart, JSON.stringify(chartPreviewPrimitives(observed)));
  assert.equal(supportedPrintComboResource(observed), true);
  assert.equal(supportedPrintCombo(chart.primitives, observed), true);
  const { columns, line } = geometryCalls(calls);
  const [below, above, zero] = columns.map(({ args }) => args);
  const top = above[1];
  const bottom = zero[1] + below[3] * (20 / 8);
  const x0 = center(below),
    x1 = center(above),
    x2 = center(zero);
  close(above[1] + above[3], zero[1]);
  assert.deepEqual([chart.primitives.minimum, chart.primitives.maximum], [-20, 10]);
  assert.deepEqual(
    chart.primitives.bars.map(({ value }) => value),
    [-8, 20, 0],
  );
  const start = calls.find(({ name, stroke }) => name === 'moveTo' && stroke === '#FF843A');
  close(start.args[0], x0 + (x1 - x0) * (10 / 70));
  close(start.args[1], bottom);
  close(line[0].args[0], x0 + (x1 - x0) * (40 / 70));
  close(line[0].args[1], top);
  close(line[1].args[0], x2);
  close(line[1].args[1], top + (zero[1] - top) / 2);
});

test('right bounds intersect a segment without moving the out-of-range point onto the axis', async (t) => {
  const { chart, calls, observed } = await render(t, 'dual-clipped');
  assert.ok(chart, JSON.stringify(chartPreviewPrimitives(observed)));
  assert.equal(supportedPrintComboResource(observed), true);
  assert.equal(supportedPrintCombo(chart.primitives, observed), true);
  const { columns, line } = geometryCalls(calls);
  const [first, second] = columns.map(({ args }) => args);
  const start = calls.find(({ name, stroke }) => name === 'moveTo' && stroke === '#FF843A');
  close(start.args[0], center(first) + (center(second) - center(first)) * (100 / 500));
  close(start.args[1], second[1] + second[3]);
  assert.equal(line.length, 2);
  assert.ok(chart.primitives.lines[0].paths[0][0].y > 1);
});

for (const [variant, bounds, axisFraction, visibleBar] of [
  ['positive-bounds', [5, 10], 0, 1],
  ['negative-bounds', [-20, -5], 1, 0],
]) {
  test(`one-sided explicit range clips zero baseline at the plot edge (${variant})`, async (t) => {
    const { chart, calls, observed } = await render(t, variant);
    assert.ok(chart, JSON.stringify(chartPreviewPrimitives(observed)));
    const { primitives } = chart;
    assert.deepEqual([primitives.minimum, primitives.maximum], bounds);
    assert.equal(primitives.category_axis_fraction ?? 0, axisFraction);
    const { columns } = geometryCalls(calls);
    assert.deepEqual(
      columns.flatMap(({ args }, index) => (args[3] > 0 ? [index] : [])),
      [visibleBar],
    );
    const rectangle = primitives.bars[visibleBar].rectangle;
    close(rectangle.y + (1 - axisFraction) * rectangle.height, 1 - axisFraction);
  });
}
