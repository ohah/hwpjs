import assert from 'node:assert/strict';
import test from 'node:test';
import { validChartAppearance } from '../../js/chart-appearance.mjs';
import { chartBar3DFaces } from '../../web/preview/chart-bar-3d-scene.mjs';
import { chartDataLabels } from '../../web/preview/chart-data-labels.mjs';
import { niceChartAxis } from '../../web/preview/chart-nice-scale.mjs';
import { chartNumberText } from '../../web/preview/chart-number-text.mjs';
import { placeOfPieGroups } from '../../web/preview/chart-of-pie-paint.mjs';
import { paintChartPreview } from '../../web/preview/chart-preview-paint.mjs';
import { chartLabelWidth } from '../../web/preview/chart-preview-legend-layout.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { chartPreviewTextLayout } from '../../web/preview/chart-preview-text-layout.mjs';
import { chartFirstCircularSeries } from '../../web/preview/chart-circular-series.mjs';
import { paintChartPie3D } from '../../web/preview/chart-pie-3d-paint.mjs';
import { chartPiePrimitives } from '../../web/preview/chart-pie-primitives.mjs';
import { chartStockPrimitives } from '../../web/preview/chart-stock-primitives.mjs';
import { context, model } from './chart-family-model.mjs';
import { basicChart, boxChart } from './print-chart-model.mjs';

// The pictures that Hangul stores in HWPX files show a chart of 430 by 250
// pixels. The numbers below were read from them, to about a pixel.
const FRAME = { x: 0, y: 0, width: 430, height: 250 };
const QUARTERS = ['1 분기', '2 분기', '3 분기', '4 분기'];
const ITEMS = ['항목 1', '항목 2', '항목 3', '항목 4'];
const VALUES = [
  [4.3, 2.5, 3.5, 4.5],
  [2.4, 4.4, 1.8, 2.8],
  [2, 2, 3, 5],
];
const text = { size: null, font: null, color: null, bold: null };
const shape = { fill: null, line: null, line_width: null };

/** Widths of the font that the pictures use. */
const measure = (string, { size }) =>
  [...string].reduce(
    (sum, c) => sum + (/[가-힣]/.test(c) ? 0.95 : c === ' ' ? 0.3 : c === '.' ? 0.28 : 0.55),
    0,
  ) * size;

/** Adds what Hangul writes into a new chart: a title without text, a legend on
 * the right, grid lines across the value axis and marks outside the axes. */
function hangul(display, names, change = {}) {
  display.series_text = names.map((name, i) => ({
    series_node: display.plots[0].series_nodes[i],
    text_node: 1000 + 2 * i,
    value_node: 1001 + 2 * i,
    text: name,
  }));
  for (const axis of display.axes) axis.major_tick_mark = { node: axis.node + 6, value: 'out' };
  display.appearance = {
    auto_title: 7,
    line_markers: false,
    legend: 'r',
    frame: shape,
    plot: shape,
    text,
    title_text: text,
    legend_text: text,
    axes: display.axes.map((axis) => ({
      node: axis.node,
      gridlines: axis.kind === 'valAx',
      grid: shape,
      major_unit: null,
      number_format: null,
      shape,
      text,
    })),
    series: display.plots[0].series_nodes.map((node) => ({
      node,
      shape,
      labels: null,
      number_format: null,
    })),
    points: [],
    ...change,
  };
  assert.equal(validChartAppearance(display.appearance), true);
  return display;
}
function draw(display, widthOf = measure) {
  const primitives = chartPreviewPrimitives(display);
  assert.equal(primitives.state, 'ready', primitives.reason);
  const layout = chartPreviewTextLayout({ ...FRAME, primitives }, widthOf);
  assert.equal(layout.state, 'ready', layout.reason);
  const { ctx, calls } = context();
  ctx.measureText = (string) => ({
    width: widthOf(string, { size: Number(/([\d.]+)px/.exec(ctx.font)[1]) }),
  });
  assert.equal(paintChartPreview(ctx, { ...FRAME, primitives }, 0), true);
  return { primitives, layout, calls };
}
function near(actual, expected, within, what) {
  assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual} 대신 ${expected}`);
}
const NAMES = ['계열 1', '계열 2', '계열 3'];
const column = (change) => hangul(basicChart('barChart', VALUES, 'col', ITEMS), NAMES, change);

test('소수 좌표의 차트 테두리는 셀 안에 두고 축과 내용에만 차트 경계를 적용한다', () => {
  const { ctx, calls, depth } = context();
  const primitives = chartPreviewPrimitives(column());
  const clip = { x: 120, y: 125, width: 384, height: 231 };
  const item = { ...FRAME, x: 133.375, y: 132.25, clip, primitives };
  assert.equal(paintChartPreview(ctx, item, 12), true);
  const frame = calls.findIndex(([op]) => op === 'strokeRect');
  const clips = calls.flatMap(([op], i) => (op === 'clip' ? [i] : []));
  assert.ok(clips[0] < frame && frame < clips[1]);
  assert.deepEqual(calls[clips[0] - 1], ['rect', 120, 113, 384, 231]);
  assert.deepEqual(calls[frame], ['strokeRect', 133.875, 120.75, 429, 249]);
  assert.deepEqual(calls[clips[1] - 1], ['rect', 133.375, 120.25, 430, 250]);
  assert.ok(calls.findIndex(([op]) => op === 'fillText') > clips[1]);
  assert.equal(depth(), 0);

  const wide = draw(column({ frame: { ...shape, line_width: 300 * 9525 } })).calls;
  const crop = wide.findIndex(([op]) => op === 'clip');
  assert.ok(crop >= 0 && wide.findIndex(([op]) => op === 'strokeRect') > crop);
});

test('axis ends and units follow the length of the axis as in Hangul', () => {
  const ticks = (options) =>
    niceChartAxis({ minimum: 0, spacing: 26.7, length: 147.5, ...options }).ticks.map(
      ({ value }) => value,
    );
  // Upright axes of 148 pixels.
  assert.deepEqual(ticks({ maximum: 5 }), [0, 2, 4, 6]);
  assert.deepEqual(ticks({ maximum: 4 }), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(ticks({ maximum: 12.3 }), [0, 5, 10, 15]);
  assert.deepEqual(
    ticks({ maximum: 0.123, minimumIntervals: 4, headroom: false }),
    [0, 0.05, 0.1, 0.15, 0.2],
  );
  assert.deepEqual(ticks({ maximum: 15, fixedMaximum: true, minimumIntervals: 4 }), [0, 5, 10, 15]);
  assert.deepEqual(ticks({ maximum: 12.3, length: 102, minimumIntervals: 4 }), [0, 5, 10, 15]);
  assert.deepEqual(ticks({ minimum: 11, maximum: 59 }), [0, 20, 40, 60, 80]);
  // Level axes of 285, 279 and 317 pixels.
  assert.deepEqual(ticks({ maximum: 5, length: 285 }), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(ticks({ maximum: 4.3, length: 279 }).length, 11);
  assert.deepEqual(ticks({ maximum: 2.6, length: 317 }), [0, 0.5, 1, 1.5, 2, 2.5, 3]);
  // A chart with depth leaves no room above its largest value.
  assert.deepEqual(ticks({ maximum: 5, headroom: false }), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(ticks({ minimum: -3, maximum: 7 }), [-5, 0, 5, 10]);
  assert.deepEqual(ticks({ minimum: -9, maximum: -2 }).at(-1), 0);
  assert.deepEqual(ticks({ maximum: 5, unit: 2.5 }), [0, 2.5, 5, 7.5]);
  const own = { minimum: 1, maximum: 9, fixedMinimum: true, fixedMaximum: true };
  assert.deepEqual(ticks(own), [1, 3, 5, 7, 9]);
  for (const bad of [{ maximum: 0 }, { maximum: NaN }, { maximum: 1, length: 0 }])
    assert.equal(niceChartAxis({ minimum: 0, spacing: 26.7, length: 100, ...bad }), null);
  const same = { minimum: 1e17, maximum: 1e17 + 16, fixedMinimum: true, fixedMaximum: true };
  assert.equal(niceChartAxis({ ...same, spacing: 20, length: 100 }), null);
});

test('columns, title and legend stand where Hangul draws them', () => {
  const { layout, calls } = draw(column());
  const { plot, title, legend } = layout;
  near(plot.x, 31.4, 1, '한컴 인쇄본의 세로축');
  near(plot.y, 59.8, 1.5, '맨 위 격자선');
  near(plot.y + plot.height, 207, 1.5, '가로축');
  near(plot.x + plot.width, 355.5, 2, '오른쪽 끝');
  assert.deepEqual(title.lines, ['차트 제목']);
  near(title.x, 215, 0.5, '제목 가운데');
  near(title.y, 25.6, 1.5, '제목 높이');
  near(title.style.size, 18.7, 0.1, '제목 크기');
  assert.deepEqual(
    legend.map((row) => row.text),
    NAMES,
  );
  for (const [i, y] of [123.3, 141.5, 159.6].entries()) near(legend[i].y, y, 1.5, '범례 줄');
  near(legend[0].textX, 380.8, 2, '범례 글');
  near(plot.y + plot.height + layout.label_middle, 229.8, 1.5, '항목 이름');
  // The tallest column ends at five sixths of the axis.
  near(layout.data.height / plot.height, 5 / 6, 1e-9, '자료 높이');
  // A mark at every major value, including the top and bottom grid lines.
  const marks = calls.filter(
    ([name, x, y], i) =>
      name === 'moveTo' &&
      x === plot.x - layout.tick_length &&
      calls[i + 1][0] === 'lineTo' &&
      calls[i + 1][1] === plot.x &&
      calls[i + 1][2] === y &&
      calls[i + 2][0] === 'stroke',
  );
  assert.equal(marks.length, layout.ticks.length);
  for (const [i, tick] of layout.ticks.entries())
    near(marks[i][2], plot.y + (1 - tick.fraction) * plot.height, 1e-6, '세로축 눈금 높이');
  const { styles } = layout;
  assert.equal(styles.value.color, '#000000');
});

test('평면 세로축에서 바깥 눈금이 없는 차트의 그림 영역은 옮기지 않는다', () => {
  const chart = column();
  const axis = chart.axes.find((item) => item.kind === 'valAx');
  const outside = draw(chart).layout.plot;
  axis.major_tick_mark.value = 'none';
  const none = draw(chart).layout.plot;
  near(none.x, outside.x + 2, 1e-6, '주 눈금선 여백');
  near(none.x + none.width, outside.x + outside.width, 1e-6, '오른쪽 경계');
  axis.major_tick_mark.value = 'in';
  assert.deepEqual(draw(chart).layout.plot, none);
});

test('함초롬돋움 대체 글꼴의 좁은 1 때문에 축과 범례가 밀리지 않는다', () => {
  const style = { font: '함초롬돋움', size: 10 };
  const fallback = (text) =>
    [...text].reduce((w, ch) => w + (ch === '1' ? 3.5 : ch === '0' ? 6 : 8), 0);
  assert.equal(chartLabelWidth('10', style, fallback), 11);
  assert.equal(chartLabelWidth('계열 1', style, fallback), fallback('계열 ') + 5.5);
  assert.equal(chartLabelWidth('00', style, fallback), 12);
  assert.equal(chartLabelWidth('1.1', style, fallback), fallback('1.1'));
  assert.equal(chartLabelWidth('10', { ...style, font: '맑은 고딕' }, fallback), fallback('10'));
  const position = (font) => {
    const { calls } = draw(column({ text: { ...text, font } }));
    return calls.find(([op, name]) => op === 'fillText' && name === '차트 제목')[3];
  };
  near(position(style.font) - position('맑은 고딕'), 3, 0.1, '제목의 기준선');
});

test('bars that lie on their side turn the legend around', () => {
  const { layout } = draw(hangul(basicChart('barChart', VALUES, 'bar', ITEMS), NAMES));
  near(layout.plot.x, 63, 2.5, '세로축');
  near(layout.plot.y, 48.3, 1.5, '위 끝');
  near(layout.plot.y + layout.plot.height, 209, 1.5, '가로축');
  near(layout.plot.x + layout.plot.width, 347.6, 2.5, '오른쪽 끝');
  assert.deepEqual(
    layout.legend.map((row) => row.text),
    NAMES.toReversed(),
  );
  assert.deepEqual(
    layout.ticks.map((tick) => tick.text),
    ['0', '1', '2', '3', '4', '5', '6'],
  );
  const stacked = column();
  stacked.plot_settings[0].grouping.value = 'stacked';
  assert.equal(draw(stacked).layout.legend[0].text, '계열 3');
});

test('the title without text names the only series, or the one a pie shows', () => {
  const titleOf = (display) => draw(display).layout.title?.lines[0];
  const one = hangul(basicChart('barChart', [[4.3]]), ['계열 1']);
  assert.equal(titleOf(one), '계열 1');
  assert.equal(titleOf(column()), '차트 제목');
  assert.equal(titleOf(column({ auto_title: null })), undefined);
  const pie = hangul(
    basicChart(
      'pieChart',
      [
        [11, 11, 11, 11],
        [10, 3.5, 1.5, 1.2],
      ],
      'col',
      QUARTERS,
    ),
    ['계열 2', '판매'],
  );
  const { layout, primitives } = draw(pie);
  assert.equal(layout.title.lines[0], '계열 2');
  const size = Math.min(layout.plot.width, layout.plot.height);
  near(primitives.pie.slices[0].radius * size, 91.6, 1.5, '반지름');
  near(layout.plot.x + layout.plot.width / 2, 181.5, 2, '가운데 x');
  near(layout.plot.y + layout.plot.height / 2, 144.2, 1.5, '가운데 y');
});

test('a chart file decides on the side of the legend, or that there is none', () => {
  const at = (legend) => draw(column({ legend })).layout;
  const right = at('r');
  const left = at('l');
  assert.ok(left.legend[0].x < left.plot.x && right.legend[0].x > right.plot.x + right.plot.width);
  const bottom = at('b');
  assert.ok(bottom.legend.every((row) => row.y > bottom.plot.y + bottom.plot.height));
  assert.equal(new Set(bottom.legend.map((row) => row.y)).size, 1);
  const top = at('t');
  assert.ok(top.legend.every((row) => row.y < top.plot.y && row.y > top.title.y));
  const none = at(null);
  assert.deepEqual(none.legend, []);
  assert.ok(none.plot.width > right.plot.width + 50);
});

test('both circles of a split pie and their connecting lines match the picture', () => {
  const display = basicChart('pieChart', [[10, 3.5, 1.5, 1.2]], 'col', QUARTERS);
  display.plots[0].kind = 'ofPieChart';
  Object.assign(display.plot_settings[0], {
    first_slice_angle: null,
    of_pie_type: { node: 5, value: 'pie' },
    second_pie_size: { node: 6, value: 75 },
    gap_width: { node: 7, value: 100 },
  });
  const { layout, primitives, calls } = draw(hangul(display, ['판매']));
  const { plot } = layout;
  const { primary, secondary } = placeOfPieGroups(primitives.of_pie, plot, plot.x, plot.y);
  near(primary.x, 91, 2, '첫 원 x');
  near(primary.radius, 72.4, 1.5, '첫 원 반지름');
  near(secondary.x, 290.1, 2, '둘째 원 x');
  near(secondary.radius, 54.3, 1.5, '둘째 원 반지름');
  near(primary.y, 144.7, 1.5, '높이');
  assert.deepEqual(
    layout.legend.map((row) => row.text),
    QUARTERS,
  );
  // Each line touches the second circle at a right angle to its radius.
  const lines = calls.flatMap(([name, ...to], i) =>
    name === 'lineTo' && calls[i + 1][0] === 'stroke' ? [[calls[i - 1].slice(1), to]] : [],
  );
  assert.equal(lines.length, 2);
  for (const [[x1, y1], [x2, y2]] of lines) {
    near(Math.hypot(x2 - secondary.x, y2 - secondary.y), secondary.radius, 1e-6, '닿는 점');
    near((x2 - x1) * (x2 - secondary.x) + (y2 - y1) * (y2 - secondary.y), 0, 1e-6, '직각');
    near(Math.hypot(x1 - primary.x, y1 - primary.y), primary.radius, 1e-6, '시작 점');
  }
});

test('a pie beside a bar is as large as in the picture, and a solid pie fills the height', () => {
  const split = basicChart('pieChart', [[10, 3.5, 1.5, 1.2]], 'col', QUARTERS);
  split.plots[0].kind = 'ofPieChart';
  Object.assign(split.plot_settings[0], {
    first_slice_angle: null,
    of_pie_type: { node: 5, value: 'bar' },
    second_pie_size: { node: 6, value: 75 },
    gap_width: { node: 7, value: 100 },
  });
  const { layout, primitives } = draw(hangul(split, ['판매']));
  const { plot } = layout;
  const { primary, secondary } = placeOfPieGroups(primitives.of_pie, plot, plot.x, plot.y);
  near(primary.radius, 86.3, 1.5, '첫 원 반지름');
  near(secondary.radius * 2, 129.3, 2, '막대 높이');
  near(secondary.x - secondary.radius / 2 - primary.x - primary.radius, 43.5, 2, '사이');

  const { pie } = chartPiePrimitives(basicChart('pieChart', [[10, 3.5, 1.5, 1.2]]), 3);
  const solid = { pie, ratio: 0.483, wall_ratio: 0.2, rotation: 0, walls: [] };
  const calls = [];
  const ctx = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) =>
          void calls.push([name, ...args]),
    },
  );
  assert.equal(
    paintChartPie3D(ctx, solid, { width: 340, height: 183 }, 0, 0, () => '#000000'),
    true,
  );
  const [, x, y, radius, height] = calls.find(([name]) => name === 'ellipse');
  near(x, 170, 0.1, '가운데');
  near(radius, 134.5, 1.5, '반지름');
  near(height, 65, 1, '세로 반지름');
  near(y + (0.2 * radius) / 2, 91.5, 0.1, '높이의 가운데');
});

test('a series without a value is passed over in a pie and counts as zero among prices', () => {
  const rows = [
    [null, null],
    [10, 3.5],
  ].map((values, i) => ({
    series_node: i + 1,
    points: values.map((value) => ({ value })),
  }));
  const chosen = (kind) => chartFirstCircularSeries({ kind, rows }).row.series_node;
  assert.equal(chosen('pieChart'), 2);
  assert.equal(chosen('ofPieChart'), 1);

  const prices = model('stockChart', [[44], [55], [11], [null], [32]]);
  prices.blank_policy = { node: 6, value: 'gap' };
  prices.plot_settings[0].stock = {
    high_low_node: 600,
    up_down_node: 601,
    up_node: 602,
    down_node: 603,
    gap_width: { node: 604, value: 150 },
  };
  for (const [index, settings] of prices.series_settings.entries()) {
    settings.index = { value: index };
    settings.order = { value: index };
    settings.stroke = { no_fill_node: 900 + index };
  }
  const { stock } = chartStockPrimitives(prices, 3);
  assert.deepEqual([stock.high_low[0].minimum, stock.high_low[0].maximum], [0, 55]);
  assert.equal(stock.bodies[0].direction, 'down');
  assert.equal(stock.bodies[0].last_y, stock.high_low[0].y1);
});

test('주식 차트는 시세 범위가 축 안에 있으면 축 경계에서만 고저선을 자른다', () => {
  const prices = model('stockChart', [
    [44, 40],
    [55, 50],
    [11, 17],
    [32, 36],
  ]);
  prices.plot_settings[0].stock = {
    high_low_node: 600,
    up_down_node: 601,
    up_node: 602,
    down_node: 603,
    gap_width: { node: 604, value: 150 },
  };
  for (const [index, settings] of prices.series_settings.entries()) {
    settings.index = { value: index };
    settings.order = { value: index };
    settings.stroke = { no_fill_node: 900 + index };
  }
  const {
    layout: { plot, data },
    calls,
  } = draw(hangul(prices, ['시가', '고가', '저가', '종가']));
  assert.ok(data.y > plot.y && data.y + data.height < plot.y + plot.height);
  const clip = calls.findLastIndex(([op]) => op === 'clip');
  assert.deepEqual(calls[clip - 1], ['rect', plot.x, plot.y, plot.width, plot.height]);
});

// The Viewer printout is larger than the cached page thumbnail. Read its
// axis endpoints in document pixels (96 dpi) with respect to the frame.
test('3차원 세로 막대의 앞면과 깊이는 한컴 인쇄본의 축 끝점과 맞는다', () => {
  const { layout, primitives } = draw(hangul(boxChart('col', 'clustered', VALUES, ITEMS), NAMES));
  const { plot, depth, data } = layout;
  near(plot.x, 52.8, 2, '앞면 왼쪽');
  near(plot.width, 270.5, 4, '앞면 너비');
  near(plot.y, 74.5, 1, '앞면 위');
  near(plot.height, 130.5, 1, '앞면 높이');
  near(depth.x, 18.5, 1, '깊이 x');
  near(depth.y, -14, 1, '깊이 y');
  assert.deepEqual(
    layout.ticks.map((tick) => tick.text),
    ['0', '1', '2', '3', '4', '5'],
  );
  const faces = chartBar3DFaces(primitives.bar_3d, 'col', data, depth);
  const side = faces.find((face) => face.kind === 'side').points;
  near(side[2].x - side[0].x, 4.7, 0.5, '막대 깊이');
});

test('3차원 가로 막대의 자동 눈금은 앞면 너비에 맞추고 지정 간격은 유지한다', () => {
  const chart = hangul(boxChart('bar', 'clustered', VALUES, ITEMS), NAMES);
  const { layout } = draw(chart);
  const labels = (axis) => axis.ticks.map((tick) => tick.text);
  assert.deepEqual(labels(layout), ['0', '1', '2', '3', '4', '5']);
  near(layout.plot.y + layout.plot.height, 202, 1, '가로 눈금선');
  near(layout.plot.y + layout.depth.y, 61.5, 1, '격자선 위');
  const valueNode = chart.axes.find((axis) => axis.kind === 'valAx').node;
  chart.appearance.axes.find((axis) => axis.node === valueNode).major_unit = 0.5;
  assert.deepEqual(
    labels(draw(chart).layout),
    Array.from({ length: 11 }, (_, i) => String(i / 2)),
  );
});

test('입체 누적 세로 막대의 위쪽 눈금도 같은 비율로 자료를 축소한다', () => {
  const chart = hangul(boxChart('col', 'stacked', VALUES, ITEMS), NAMES);
  const { layout, primitives } = draw(chart);
  assert.deepEqual(
    layout.ticks.map((tick) => tick.text),
    ['0', '5', '10', '15', '20'],
  );
  near(layout.data.height / layout.plot.height, 12.3 / 20, 1e-6, '누적 비율');
  near(layout.plot.x, 53.8, 2, '두 자리 눈금 옆의 세로축');
  near(layout.data.y + layout.data.height, layout.plot.y + layout.plot.height, 1e-6, '영점');
  primitives.look.axes.value.unit = 5;
  const fixed = chartPreviewTextLayout({ ...FRAME, primitives }, measure);
  assert.deepEqual(
    fixed.ticks.map((tick) => tick.text),
    ['0', '5', '10', '15'],
  );
});

test('폭을 넘는 입체 막대 항목 이름은 45도로 돌리고 축 아래에 공간을 남긴다', () => {
  const labels = [...ITEMS, '추가항목'];
  const data = VALUES.map((row, i) => [...row, 45 - i]);
  // The printed web font measures about 34.6 pt for four 10 pt Hangul letters.
  const widthOf = (text, style) =>
    measure(text, style) - (text.match(/[가-힣]/g)?.length ?? 0) * 0.085 * style.size;
  const { layout, calls } = draw(
    hangul(boxChart('col', 'clustered', data, labels), NAMES),
    widthOf,
  );
  assert.deepEqual(
    layout.categories.map((entry) => entry.text),
    labels,
  );
  assert.equal(layout.summary.categoryOmitted, 0);
  near(layout.plot.y + layout.plot.height, 180, 3, '항목 위 가로축');
  assert.deepEqual(
    calls.filter(([op]) => op === 'rotate'),
    labels.map(() => ['rotate', -Math.PI / 4]),
  );
  assert.ok(
    calls.some(
      ([op, label, x, y, width]) =>
        op === 'fillText' &&
        label === '추가항목' &&
        x === 0 &&
        y === 0 &&
        width > layout.category_slot,
    ),
  );
  const short = draw(hangul(boxChart('col', 'clustered', VALUES, ITEMS), NAMES));
  assert.equal(short.layout.diagonal_label_width, undefined);
  assert.equal(
    short.calls.some(([op]) => op === 'rotate'),
    false,
  );
});

test('labels carry the value, the share or the names in the format of their source', () => {
  const labels = (change) => ({
    value: false,
    percent: false,
    category: false,
    series: false,
    place: null,
    number_format: null,
    text,
    ...change,
  });
  const withLabels = (display, own, number_format = null) => {
    for (const row of display.appearance.series) Object.assign(row, { labels: own, number_format });
    assert.equal(validChartAppearance(display.appearance), true);
    const { primitives, layout } = draw(display);
    return { layout, rows: chartDataLabels(primitives, layout) };
  };
  const { layout, rows } = withLabels(column(), labels({ value: true }), '0.0"점"');
  assert.equal(rows.length, 12);
  assert.equal(rows[0].text, '4.3점');
  const top = layout.data.y + layout.data.height * (1 - 4.3 / 5);
  assert.ok(rows[0].y < top && rows[0].y > top - 15);
  const inside = withLabels(column(), labels({ value: true, place: 'inEnd' })).rows;
  assert.ok(inside[0].y > top);
  const named = withLabels(column(), labels({ category: true, series: true })).rows;
  assert.equal(named[0].text, '계열 1, 항목 1');
  const pie = hangul(basicChart('pieChart', [[10, 3.5, 1.5, 0]], 'col', QUARTERS), ['판매']);
  assert.deepEqual(
    withLabels(pie, labels({ percent: true })).rows.map((row) => row.text),
    ['67%', '23%', '10%'],
  );
  assert.deepEqual(withLabels(column(), labels({})).rows, []);

  for (const [value, format, expected] of [
    [1234567.891, '#,##0', '1,234,568'],
    [0.256, '0.0%', '25.6%'],
    [-5, '0;(0)', '(5)'],
    [1.5, '0.##', '1.5'],
    [2, '0.##', '2'],
    [45000, 'yyyy-mm', '45000'],
    [0.1 + 0.2, null, '0.3'],
  ])
    assert.equal(chartNumberText(value, format), expected);
});

test('a point with a color of its own keeps it in the chart and in the legend', () => {
  const pie = hangul(basicChart('pieChart', [[10, 3.5, 1.5, 1]], 'col', QUARTERS), ['판매']);
  const [node] = pie.plots[0].series_nodes;
  const point = { series_node: node, index: 1, shape: { ...shape, fill: '#AA3377' } };
  pie.appearance.points = [point];
  const { ctx, calls } = context();
  const fills = [];
  const observed = new Proxy(ctx, {
    get: (target, key) =>
      key === 'fill'
        ? () => fills.push(target.fillStyle)
        : key === 'measureText'
          ? () => ({ width: 20 })
          : target[key],
    set: (target, key, value) => Reflect.set(target, key, value),
  });
  const primitives = chartPreviewPrimitives(pie);
  assert.equal(paintChartPreview(observed, { ...FRAME, primitives }, 0), true);
  const expected = ['#6182D6', '#AA3377', '#B2B2B2', '#FFD700'];
  assert.deepEqual(fills, [...expected, ...expected]);
  assert.ok(calls.length > 0);
  const bars = column();
  bars.appearance.points = [{ ...point, series_node: bars.plots[0].series_nodes[0] }];
  assert.equal(validChartAppearance(bars.appearance), true);
  assert.equal(chartPreviewPrimitives(bars).look.points[0].fill, '#AA3377');
});

test('colors of the file win over the palette, and an unknown look is refused', () => {
  const display = column();
  display.appearance.series[1].shape = { fill: '#123456', line: '#000000', line_width: 9525 };
  const { layout, calls } = draw(display);
  assert.deepEqual(
    layout.look.series.map((row) => row.fill),
    ['#6182D6', '#123456', '#B2B2B2'],
  );
  assert.equal(calls.filter(([name]) => name === 'strokeRect').length, 1 + 4);
  for (const change of [
    { legend: 'x' },
    { auto_title: 0 },
    { frame: null },
    { series: [{ node: 1, shape: { ...shape, fill: 'red' }, labels: null, number_format: null }] },
    { text: { ...text, size: -1 } },
  ])
    assert.equal(validChartAppearance({ ...display.appearance, ...change }), false);
  assert.equal(validChartAppearance(undefined), true);
  assert.equal(validChartAppearance(null), false);
});
