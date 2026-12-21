import assert from 'node:assert/strict';
import test from 'node:test';
import { chartPreviewTextLayout } from '../../web/preview/chart-preview-text-layout.mjs';
import {
  paintChartPreviewAnnotations,
  paintChartPreviewGrid,
} from '../../web/preview/chart-preview-annotation-paint.mjs';
import { chartPreviewStatus } from '../../web/preview/chart-preview-status.mjs';

function observe(height, { inCell = true, ...overrides } = {}) {
  const primitives = {
    minimum: 0,
    maximum: 6,
    direction: 'col',
    categories: [],
    legend: [],
    ...overrides,
  };
  const before = structuredClone(primitives);
  const item = { inCell, x: 12, y: 27, width: 160, height: height + 34, primitives };
  const layout = chartPreviewTextLayout(item, (s) => s.length * 7);
  assert.equal(layout.state, 'ready');
  assert.ok(Math.abs(layout.plot.height - height) < 1e-10);
  const labels = [],
    lines = [];
  const ctx = {
    fillText(text, x, y) {
      labels.push({ text, x, y });
    },
    beginPath() {},
    moveTo(x, y) {
      lines.push([x, y]);
    },
    lineTo() {},
    stroke() {},
  };
  paintChartPreviewGrid(ctx, layout, item, 20);
  const grid = lines.slice();
  paintChartPreviewAnnotations(ctx, layout, item, 20);
  assert.deepEqual(primitives, before);
  const status = chartPreviewStatus({
    total: 1,
    drawn: 1,
    annotations: [layout.summary],
    unavailable: [],
  });
  return { labels, grid, status: status.text, layout };
}

test('short cell charts keep all five grid lines and label the endpoints and middle', () => {
  for (const height of [24, 32, 47.99]) {
    for (const reversed of [true, false]) {
      const { labels, grid, status, layout } = observe(height, { value_reversed: reversed });
      assert.deepEqual(
        labels.map((t) => t.text),
        ['0', '3', '6'],
      );
      assert.equal(grid.length, 5);
      assert.equal(layout.ticks.length, 5);
      assert.deepEqual(
        labels.map((t) => t.y),
        [grid[0][1], grid[2][1], grid[4][1]],
      );
      assert.ok(Math.abs(labels[0].y - labels[1].y) >= 12);
      assert.match(status, /라벨 생략.축약 2개/);
    }
  }
});

test('both value axes use their own labels and preserve percentages and signs', () => {
  const right = {
    ticks: [900, 1100, 1300, 1500, 1700].map((value, i) => ({ value, fraction: i / 4 })),
  };
  const { labels, status } = observe(24, {
    minimum: -1,
    maximum: 1,
    grouping: 'percentStacked',
    right_value_axis: right,
  });
  assert.deepEqual(
    labels.map((t) => t.text),
    ['-100%', '0%', '100%', '900', '1300', '1700'],
  );
  assert.deepEqual(
    labels.slice(0, 3).map((t) => t.y),
    labels.slice(3).map((t) => t.y),
  );
  assert.ok(labels[0].x < labels[3].x);
  assert.match(status, /라벨 생략.축약 4개/);
});

test('full size, horizontal, hidden, nonuniform and out-of-cell axes keep their labels', () => {
  for (const [height, opts] of [
    [48, {}],
    [24, { direction: 'bar' }],
    [24, { inCell: false }],
    [24, { value_ticks: [0, 1, 2, 5, 6].map((value) => ({ value, fraction: value / 6 })) }],
  ]) {
    const { labels, layout, status } = observe(height, opts);
    assert.equal(labels.length, 5);
    assert.deepEqual(
      labels.map((t) => t.text),
      layout.ticks.map((t) => t.text),
    );
    assert.match(status, /라벨 생략.축약 0개/);
  }
  assert.deepEqual(observe(24, { axes_hidden: { value: true, category: false } }).labels, []);
});
