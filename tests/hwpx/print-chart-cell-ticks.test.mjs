import assert from 'node:assert/strict';
import test from 'node:test';
import { chartPreviewTextLayout } from '../../web/preview/chart-preview-text-layout.mjs';
import {
  paintChartPreviewAxes,
  paintChartPreviewGrid,
} from '../../web/preview/chart-preview-annotation-paint.mjs';
import { chartPreviewStatus } from '../../web/preview/chart-preview-status.mjs';

function observe(height, overrides = {}) {
  const primitives = {
    minimum: 0,
    maximum: 6,
    direction: 'col',
    categories: [],
    legend: [],
    ...overrides,
  };
  const before = structuredClone(primitives);
  const item = { x: 12, y: 27, width: 220, height, primitives };
  const layout = chartPreviewTextLayout(item, (text, style) => text.length * style.size * 0.55);
  assert.equal(layout.state, 'ready');
  const labels = [];
  const lines = [];
  const ctx = {
    fillText: (text, x, y) => labels.push({ text, x, y }),
    beginPath() {},
    moveTo: (x, y) => lines.push([x, y]),
    lineTo() {},
    stroke() {},
  };
  paintChartPreviewGrid(ctx, layout, item, 20);
  const grid = lines.slice();
  paintChartPreviewAxes(ctx, layout, item, 20);
  assert.deepEqual(primitives, before);
  const status = chartPreviewStatus({
    total: 1,
    drawn: 1,
    annotations: [layout.summary],
    unavailable: [],
  });
  return { labels, grid, status: status.text, layout };
}

const same = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('a value axis has as many round numbers as its length has room for', () => {
  const seen = new Set();
  for (const height of [60, 90, 130, 250, 400]) {
    for (const reversed of [true, false]) {
      const { labels, grid, status, layout } = observe(height, { value_reversed: reversed });
      const values = labels.map(({ text }) => Number(text));
      assert.equal(values[0], 0);
      assert.ok(values.at(-1) >= 6);
      for (const [i, value] of values.entries()) same(value, i * values[1]);
      // Every number has its own grid line, and none touches the next one.
      assert.equal(grid.length, labels.length);
      for (const [i, { y }] of labels.entries()) same(y, grid[i][1]);
      const { size } = layout.styles.value;
      for (let i = 1; i < labels.length; i++)
        assert.ok(Math.abs(labels[i].y - labels[i - 1].y) > size);
      assert.equal(labels[0].y < labels[1].y, reversed);
      assert.match(status, /라벨 생략.축약 0개/);
      seen.add(labels.length);
    }
  }
  assert.ok(seen.size > 2, [...seen].join());
});

test('both value axes use their own labels and preserve percentages and signs', () => {
  const { labels } = observe(250, {
    minimum: -1,
    maximum: 1,
    grouping: 'percentStacked',
    right_value_axis: {
      ticks: [900, 1100, 1300, 1500, 1700].map((value, i) => ({ value, fraction: i / 4 })),
    },
  });
  const left = labels.filter(({ x }) => x === labels[0].x);
  const right = labels.filter(({ x }) => x === labels.at(-1).x);
  assert.equal(left.length + right.length, labels.length);
  assert.ok(labels[0].x < labels.at(-1).x);
  assert.equal(left[0].text, '-100%');
  assert.equal(left.at(-1).text, '100%');
  assert.ok(left.every(({ text }) => text.endsWith('%')));
  assert.ok(right.length > 2 && right.every(({ text }) => /^\d+$/.test(text)));
});

test('ticks of a scale without round numbers are thinned out, hidden axes have none', () => {
  // Five powers of ten, as a logarithmic axis brings them.
  const value_ticks = [1, 10, 100, 1000, 10000].map((value, i) => ({ value, fraction: i / 4 }));
  const logarithmic = {
    look: {
      ...observe(250).layout.look,
      axes: {
        ...observe(250).layout.look.axes,
        value: { ...observe(250).layout.look.axes.value, nice: false },
      },
    },
    minimum: 1,
    maximum: 10000,
    value_ticks,
  };
  const tall = observe(250, logarithmic);
  assert.deepEqual(
    tall.labels.map(({ text }) => text),
    ['1', '10', '100', '1000', '10000'],
  );
  assert.match(tall.status, /라벨 생략.축약 0개/);
  const short = observe(58, logarithmic);
  assert.equal(short.layout.ticks.length, 5);
  assert.deepEqual(
    short.labels.map(({ text }) => text),
    ['1', '100', '10000'],
  );
  assert.match(short.status, /라벨 생략.축약 2개/);
  assert.deepEqual(observe(90, { axes_hidden: { value: true, category: false } }).labels, []);
});
