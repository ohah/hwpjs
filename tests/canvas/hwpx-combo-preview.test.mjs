import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { workerCanvasHarness } from './worker-harness.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';

async function render(t, variant) {
  const bytes = execFileSync('python3', [
    fileURLToPath(new URL('./hwpx-combo-fixture.py', import.meta.url)),
    variant,
  ]);
  const h = await workerCanvasHarness(t, { paintFrames: true });
  const ctx = h.canvas.getContext();
  const calls = [];
  for (const name of ['beginPath', 'fillRect', 'moveTo', 'lineTo', 'stroke', 'fillText'])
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
    variant === 'other-axis' ? ['valAx', 'catAx', 'valAx'] : ['valAx', 'catAx'],
  );
  assert.ok(observed.axis_links.every(({ target }) => target.status === 'resolved'));
  assert.deepEqual(
    observed.axis_links.map(({ id }) => id),
    [1, 2, 2, variant === 'other-axis' ? 3 : 1],
  );
  return { chart: h.renderer.chartPreviews()[0], calls, observed };
}

function geometryCalls(calls) {
  return {
    columns: calls.filter(({ name, color }) => name === 'fillRect' && color === '#4472c4'),
    line: calls.filter(({ name, stroke }) => name === 'lineTo' && stroke === '#ed7d31'),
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
    const start = calls.find(({ name, stroke }) => name === 'moveTo' && stroke === '#ed7d31');
    close(start.args[0], center(columns[0].args));
    close(start.args[1], zero - 10 * unit);
    assert.equal(start.args[0] > line[1].args[0], variant === 'reversed');

    const tickLabels = calls.filter(({ name }) => name === 'fillText').map(({ args }) => args[0]);
    const expectedTicks = [0, 1, 2, 3, 4].map((n) => String((n * maximum) / 4));
    assert.deepEqual(
      tickLabels.filter((label) => expectedTicks.includes(label)),
      expectedTicks,
    );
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
    assert.equal(chart, undefined);
    assert.equal(chartPreviewPrimitives(observed).reason, reason);
    assert.deepEqual(geometryCalls(calls), { columns: [], line: [] });
  });
}
