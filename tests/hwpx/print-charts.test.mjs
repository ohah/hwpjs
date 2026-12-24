import { basicChart, boxChart } from './print-chart-model.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  indexPrintCharts,
  printChartSources,
  printChartResourceSupported,
} from '../../web/preview/print-charts.mjs';
import { inlinePictureRowPlacement } from '../../web/preview/inline-picture-row-placement.mjs';
import { addChartAreaBand, chartAreaPrimitives } from '../../web/preview/chart-area-primitives.mjs';
import { supportedPrintArea } from '../../web/preview/print-chart-area.mjs';
import { camera, context, model, proposed } from './chart-family-model.mjs';
import { chartBar3DPrimitives } from '../../web/preview/chart-bar-3d-primitives.mjs';
import { supportedPrintBar3D } from '../../web/preview/print-chart-bar-3d.mjs';
import { chartDoughnutPrimitives } from '../../web/preview/chart-doughnut-primitives.mjs';
import { supportedPrintDoughnut } from '../../web/preview/print-chart-doughnut.mjs';
import { chartBarLayout } from '../../web/preview/chart-bar-layout.mjs';
import { supportedPrintBars } from '../../web/preview/print-chart-bars.mjs';
import { supportedPrintBasicChart } from '../../web/preview/print-chart-basic.mjs';
import { chartBubblePrimitives } from '../../web/preview/chart-bubble-primitives.mjs';
import { supportedPrintBubble } from '../../web/preview/print-chart-bubble.mjs';
import { chartRadarPrimitives } from '../../web/preview/chart-radar-primitives.mjs';
import { supportedPrintRadar } from '../../web/preview/print-chart-radar.mjs';
import { chartStockPrimitives } from '../../web/preview/chart-stock-primitives.mjs';
import { paintChartStock } from '../../web/preview/chart-stock-paint.mjs';
import { supportedPrintStock } from '../../web/preview/print-chart-stock.mjs';
import { supportedPrintLinear3D } from '../../web/preview/print-chart-linear-3d.mjs';
import {
  chartPlotPrimitives,
  chartPreviewPrimitives,
} from '../../web/preview/chart-preview-primitives.mjs';
import { supportedPrintPie3D } from '../../web/preview/print-chart-pie-3d.mjs';
import { supportedPrintOfPie } from '../../web/preview/print-chart-of-pie.mjs';
import { supportedPrintSurface } from '../../web/preview/print-chart-surface.mjs';
import { chartPreviewTextLayout } from '../../web/preview/chart-preview-text-layout.mjs';
import { chartBar3DFaces } from '../../web/preview/chart-bar-3d-scene.mjs';

/** The faces that the painter draws, on a chart of 600 by 400 pixels. */
function drawnBoxes(primitives) {
  const frame = { x: 0, y: 0, width: 600, height: 400, primitives };
  const { data, depth } = chartPreviewTextLayout(frame, (text) => text.length * 6);
  return { depth, faces: chartBar3DFaces(primitives.bar_3d, primitives.direction, data, depth) };
}

test('print joins a direct HWP5 chart to one exact inline or floating paper position', () => {
  const target = {
    section: 0,
    paragraph: 0,
    anchorUnit: 0,
    controlNode: 9,
    componentNode: 10,
    oleNode: 11,
    resource: { state: 'modern_chart' },
    frame: {
      geometry: {
        width: 3000,
        height: 2250,
        width_relative: 4,
        height_relative: 2,
        treat_as_character: true,
      },
      has_caption: false,
      out_margin: [0, 0, 0, 0],
    },
    owner: {
      ole_layout: 'spec24',
      opaque_tail_bytes: 0,
      control_node: 9,
      component_node: 10,
      ole_node: 11,
    },
  };
  const root = {
    section: 0,
    controlNode: 9,
    componentNode: 10,
    hostParagraph: 0,
    anchorUnit: 0,
    source: { kind_id: 0x246f6c65 },
  };
  const content = {
    format: 'hwp5',
    hwp5ChartDisplayAvailable: true,
    hwp5ChartTargets: [target],
    hwp5Drawings: [root],
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }],
    currentParagraphFlows: [{ section: 0, paragraph: 0, host: 'body', top_level: true }],
  };
  assert.deepEqual(printChartSources(content), [{ target, root }]);
  const row = {
    kind: 'text',
    text: '\ufffc',
    section: 0,
    paragraph: 0,
    pageOrdinal: 0,
    startUnit: 0,
    endUnit: 1,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 40 },
    ],
    y: 40,
    x: 40,
    height: 30,
    textHeight: 30,
  };
  const placement = inlinePictureRowPlacement({ picture: target, width: 40, height: 30 }, row, 0);
  let source = basicChart('barChart');
  const index = (paper, body, placement, scene) =>
    indexPrintCharts(paper, body, placement, scene, () => source);
  const item = {
    target,
    ...placement.rectangle,
    primitives: chartPreviewPrimitives(source),
  };
  const pages = [{ ordinal: 0, section: 0, x: 0, y: 0, width: 200, height: 200 }];
  const layout = { rows: [row] };
  const layers = { total: 1, items: [item], pending: 0, unavailable: [] };
  assert.deepEqual(index(pages, content, layout, layers), [[item]]);
  const originalSource = source;
  source = boxChart('bar', 'stacked');
  const box = { ...item, primitives: chartPreviewPrimitives(source) };
  const boxLayers = { ...layers, items: [box] };
  assert.deepEqual(index(pages, content, layout, boxLayers), [[box]]);
  source.axes[2].cross_axis.value = 99;
  assert.deepEqual(chartPreviewPrimitives(source), box.primitives);
  assert.throws(() => index(pages, content, layout, boxLayers), /PrintChartPaintIncomplete/);
  source = boxChart('bar', 'stacked', [
    [3, -2, 0],
    [4, -4, 6],
  ]);
  assert.throws(() => index(pages, content, layout, boxLayers), /PrintChartPaintIncomplete/);
  source = originalSource;
  const foreign = chartAreaPrimitives(model(), 3);
  assert.equal(supportedPrintArea(foreign), true);
  const substituted = { ...layers, items: [{ ...item, primitives: foreign }] };
  assert.throws(() => index(pages, content, layout, substituted), /PrintChartPaintIncomplete/);
  assert.throws(
    () => indexPrintCharts(pages, content, layout, substituted),
    /PrintChartPaintIncomplete/,
  );
  const floating = {
    ...target,
    frame: {
      ...target.frame,
      geometry: {
        ...target.frame.geometry,
        treat_as_character: false,
        horizontal_offset: 1500,
        vertical_offset: 750,
      },
      position: { relations: [2, 3, 0, 0] },
      text_wrap: 0,
      text_flow: 0,
      flow_with_text: false,
      allow_overlap: false,
    },
  };
  const floatingContent = { ...content, hwp5ChartTargets: [floating] };
  const floatingLayout = { state: 'paginated', rows: [{ ...row, width: 80 }] };
  const placed = { ...item, target: floating, x: 60, y: 50, width: 40, height: 30 };
  const floatingLayers = { ...layers, items: [placed] };
  assert.deepEqual(index(pages, floatingContent, floatingLayout, floatingLayers), [[placed]]);
  assert.throws(
    () =>
      index(pages, floatingContent, floatingLayout, {
        ...layers,
        items: [{ ...placed, x: 59 }],
      }),
    /PrintChartPaintIncomplete/,
  );
  assert.throws(
    () => index([{ ...pages[0], width: 99 }], floatingContent, floatingLayout, floatingLayers),
    /PrintChartPaintIncomplete/,
  );
  for (const text of ['\ufffcVisible', 'Visible\ufffc']) {
    assert.throws(
      () =>
        printChartSources({
          ...floatingContent,
          paragraphs: [{ ...content.paragraphs[0], text }],
        }),
      /PrintObjectCoverageUnverified/,
    );
  }
  source = basicChart('barChart', [[1, 0]], 'bar');
  const horizontal = { ...item, primitives: chartPreviewPrimitives(source) };
  assert.deepEqual(index(pages, content, layout, { ...layers, items: [horizontal] }), [
    [horizontal],
  ]);
  source = basicChart('barChart');
  const stacked = { ...horizontal, primitives: { ...horizontal.primitives, grouping: 'stacked' } };
  assert.throws(
    () => index(pages, content, layout, { ...layers, items: [stacked] }),
    /PrintChartPaintIncomplete/,
  );
  assert.throws(
    () => index(pages, content, layout, { ...layers, items: [{ ...item, x: item.x + 1 }] }),
    /PrintChartPaintIncomplete/,
  );
  assert.throws(
    () =>
      index(pages, content, layout, {
        ...layers,
        items: [{ ...item, provisional: true }],
      }),
    /PrintChartPaintIncomplete/,
  );
  const slice = (value, start, end) => ({
    value,
    explosion: 0,
    center_x: 0.5,
    center_y: 0.5,
    radius: 0.42,
    color_index: 0,
    start_fraction: start,
    end_fraction: end,
    start_angle: -Math.PI / 2 + start * 2 * Math.PI,
    end_angle: -Math.PI / 2 + end * 2 * Math.PI,
  });
  source = basicChart('pieChart');
  const pieItem = { ...item, primitives: chartPreviewPrimitives(source) };
  const pie = pieItem.primitives.pie;
  const withPie = (candidate) => ({
    ...layers,
    items: [{ ...pieItem, primitives: { ...pieItem.primitives, pie: candidate } }],
  });
  assert.deepEqual(index(pages, content, layout, withPie(pie)), [[pieItem]]);
  for (const candidate of [
    { ...pie, non_displayed_series_nodes: [2] },
    { ...pie, slices: [slice(0, 0, 0)] },
    { ...pie, slices: [slice(1, 0.25, 1)] },
    { ...pie, slices: [slice(0, 0, 1)] },
  ]) {
    assert.throws(
      () => index(pages, content, layout, withPie(candidate)),
      /PrintChartPaintIncomplete/,
    );
  }
  source = basicChart('lineChart');
  const linePrimitives = chartPreviewPrimitives(source);
  const lineItem = { ...item, primitives: linePrimitives };
  assert.deepEqual(index(pages, content, layout, { ...layers, items: [lineItem] }), [[lineItem]]);
  const [line] = linePrimitives.lines;
  for (const unsupported of [
    { ...linePrimitives, blank_policy: 'span' },
    { ...linePrimitives, lines: [line, line] },
    { ...linePrimitives, lines: [{ ...line, paths: [[line.paths[0][0]]] }] },
  ]) {
    assert.throws(
      () =>
        index(pages, content, layout, {
          ...layers,
          items: [{ ...item, primitives: unsupported }],
        }),
      /PrintChartPaintIncomplete/,
    );
  }
  root.controlNode = 13;
  assert.throws(() => printChartSources(content), /PrintObjectCoverageUnverified/);
  assert.equal(printChartResourceSupported({ plots: [{ kind: 'barChart' }] }), true);
  assert.equal(printChartResourceSupported({ plots: [{ kind: 'pieChart' }] }), true);
  assert.equal(printChartResourceSupported({ plots: [{ kind: 'doughnutChart' }] }), true);
  assert.equal(printChartResourceSupported({ plots: [{ kind: 'lineChart' }] }), true);
  assert.equal(printChartResourceSupported({ plots: [{ kind: 'line3DChart' }] }), false);
});

test('2D area print checks complete signed and percent bands', () => {
  const signed = chartAreaPrimitives(model(), 3);
  const percentModel = model('areaChart', [[1.5, 20, 0]]);
  percentModel.plot_settings[0].grouping.value = 'percentStacked';
  const percent = chartAreaPrimitives(percentModel, 3);
  assert.equal(printChartResourceSupported({ plots: [{ kind: 'areaChart' }] }), true);
  assert.equal(printChartResourceSupported({ plots: [{ kind: 'area3DChart' }] }), false);
  assert.equal(supportedPrintArea(signed), true);
  assert.equal(supportedPrintArea(percent), true);
  assert.equal(supportedPrintArea({ ...signed, grouping: 'stacked' }), false);
  assert.equal(supportedPrintArea({ ...percent, grouping: 'standard' }), false);
  const incomplete = structuredClone(signed);
  incomplete.family_geometry.polygons.pop();
  assert.equal(supportedPrintArea(incomplete), false);
  const shifted = structuredClone(percent);
  shifted.family_geometry.polygons[0].points[0].x += 0.01;
  assert.equal(supportedPrintArea(shifted), false);
  const distorted = structuredClone(percent);
  const [row] = distorted.area_rows;
  row.points[0].y = 0.2;
  distorted.family_geometry.polygons.length = 0;
  for (let i = 1; i < row.points.length; i++)
    addChartAreaBand(distorted.family_geometry, row.points[i - 1], row.points[i], row.series_node);
  assert.equal(supportedPrintArea(distorted), false);
});

test('HWP5 stacked chart print retains both sign stacks and genuine zero slots', () => {
  for (const direction of ['bar', 'col']) {
    for (const grouping of ['stacked', 'percentStacked']) {
      const display = model('areaChart', [
        [3, -2, 0],
        [4, -5, 6],
      ]);
      display.plots[0].kind = 'barChart';
      Object.assign(display.plot_settings[0], {
        direction: { value: direction },
        grouping: { value: grouping },
        gap_width: { value: 150 },
        overlap: { value: 100 },
      });
      const bars = chartBarLayout(display, 3);
      assert.equal(supportedPrintBars(bars), true);
      const missingZero = structuredClone(bars);
      missingZero.bars.splice(2, 1);
      assert.equal(supportedPrintBars(missingZero), false);
      const changedBaseline = structuredClone(bars);
      changedBaseline.bars[4].start_value = 0;
      assert.equal(supportedPrintBars(changedBaseline), false);
    }
  }
});

test('HWPX clustered column with no explicit overlap retains a complete fitting title', () => {
  const display = basicChart('barChart', [[10, 20, 30]]);
  display.plot_settings[0].overlap = null;
  display.print_title_source.owner_node = 20;
  display.rich_text.push({
    owner_node: 20,
    owner_role: 'chart_title',
    text: '차트 데이터 편집 예제',
    plain_text_complete: true,
    paragraph_node: 23,
    run_node: 24,
    value_node: 25,
    text_node: 21,
    rich_node: 22,
  });
  const chart = chartPreviewPrimitives(display);
  const title = chart.title;
  const ok = (layer) => supportedPrintBasicChart(layer, display, false);
  assert.equal(ok(chart), true);
  const extraSeries = structuredClone(chart);
  extraSeries.bars[1].series_node++;
  assert.equal(ok(extraSeries), false);
  assert.equal(ok({ ...chart, title: { ...title, shortened: true } }), false);
  const item = { width: 240, height: 200, primitives: chart };
  const measure = (text) => (text === title.lines[0] ? 225 : 10);
  assert.equal(chartPreviewTextLayout(item, measure).state, 'ready');
  assert.equal(
    chartPreviewTextLayout(item, measure, { requireTitleFit: true }).state,
    'unavailable',
  );
  assert.equal(chartPreviewTextLayout(item, () => 10, { requireTitleFit: true }).state, 'ready');
});

test('doughnut print binds each visible sector to its original ring and slot', () => {
  const doughnut = (rows) => {
    const display = proposed(model('doughnutChart', rows));
    display.plot_settings[0].first_slice_angle = { node: 823, value: 0 };
    return chartDoughnutPrimitives(display, 3);
  };
  assert.equal(supportedPrintDoughnut(doughnut([[1, 2, 3]])), true);
  const twoRings = doughnut([
    [1.5, 20, 0],
    [3, 4, 5],
  ]);
  assert.equal(supportedPrintDoughnut(twoRings), true);
  assert.equal(supportedPrintDoughnut({ ...twoRings, rings: [] }), false);
  assert.equal(
    supportedPrintDoughnut(
      doughnut([
        [1.5, 20, 0],
        [0, 0, 0],
      ]),
    ),
    false,
  );
  const missingSector = structuredClone(twoRings);
  missingSector.family_geometry.sectors.pop();
  assert.equal(supportedPrintDoughnut(missingSector), false);
  const wrongSlot = structuredClone(twoRings);
  wrongSlot.family_geometry.sectors[1].color_index++;
  assert.equal(supportedPrintDoughnut(wrongSlot), false);
});

test('right-angle 3D bar print verifies signed source bars and every box face', () => {
  for (const isHwp5 of [true, false]) {
    const display = isHwp5
      ? boxChart('bar', 'clustered', [[2, -3, 0]])
      : boxChart('col', 'stacked', [[1.5, 20, 0]]);
    const preview = chartBar3DPrimitives(display, 3);
    assert.equal(printChartResourceSupported(display), true);
    assert.equal(supportedPrintBar3D(preview, display), true);
    assert.equal(drawnBoxes(preview).faces.length, 6);
    const turned = structuredClone(preview);
    turned.bar_3d.camera.rotation_y += 1;
    assert.equal(supportedPrintBar3D(turned, display), false);
    const phantom = structuredClone(preview);
    phantom.bar_3d.base_bars[2].value = 1;
    assert.equal(supportedPrintBar3D(phantom, display), false);
  }
});

test('print bubble geometry matches every source triple, including a zero-size slot', () => {
  const source = proposed(model('bubbleChart', [[1, -2, 3]]));
  source.plot_settings[0].vary_colors = { node: 805, value: false };
  for (const axis of source.axes)
    axis.scaling = {
      node: axis.node + 500,
      orientation: { node: axis.node + 501, value: 'minMax' },
      minimum: null,
      maximum: null,
      log_base: null,
    };
  const primitives = chartBubblePrimitives(source, 3);
  assert.equal(printChartResourceSupported(source), true);
  assert.equal(supportedPrintBubble(primitives, source), true);
  assert.equal(primitives.bubble_points.length, 3);
  assert.equal(primitives.family_geometry.circles.length, 2);
  for (const change of [
    (p) => (p.family_geometry.circles[0].radius *= 0.5),
    (p) => (p.family_geometry.circles[0].x += 0.01),
    (p) => p.family_geometry.circles.reverse(),
    (p) => p.bubble_points.shift(),
    (p) => (p.category_ticks[0].fraction += 0.01),
  ]) {
    const changed = structuredClone(primitives);
    change(changed);
    assert.equal(supportedPrintBubble(changed, source), false);
  }
  source.plot_settings[0].show_negative_bubbles.value = true;
  assert.equal(printChartResourceSupported(source), false);
  assert.equal(supportedPrintBubble(primitives, source), false);
});

test('print radar retains closed series, exact labels and a zero-value marker', () => {
  const source = proposed(model('radarChart', [[1, 5, 0]]));
  source.plot_settings[0].vary_colors = { node: 805, value: false };
  source.plot_settings[0].radar_style.value = 'marker';
  source.blank_policy = { node: 999, value: 'gap' };
  for (const [index, value] of ['한<&', '😀', '_x0041_'].entries()) {
    source.bindings.push({
      point: source.points.length,
      series_node: source.plots[0].series_nodes[0],
      plot_node: 3,
      role_node: 699,
      role: 'category',
    });
    source.points.push({ cache_node: 700, index, kind: 'string_literal', value });
  }
  for (const axis of source.axes)
    axis.scaling = {
      node: axis.node + 500,
      orientation: { node: axis.node + 501, value: 'minMax' },
      minimum: null,
      maximum: null,
      log_base: null,
    };
  const primitives = chartRadarPrimitives(source, 3);
  assert.equal(printChartResourceSupported(source), true);
  assert.equal(supportedPrintRadar(primitives, source), true);
  const { markers, strokes } = primitives.family_geometry;
  assert.equal(strokes.length, 3);
  assert.equal(markers.length, 3);
  assert.deepEqual([markers[2].value, markers[2].x, markers[2].y], [0, 0.5, 0.5]);
  for (const change of [
    (p) => p.family_geometry.strokes.pop(),
    (p) => p.family_geometry.markers.pop(),
    (p) => (p.family_geometry.radial_axes.directions[1].text = 'shortened'),
    (p) => (p.family_geometry.radial_axes.ticks[0].fraction = 0.1),
  ]) {
    const changed = structuredClone(primitives);
    change(changed);
    assert.equal(supportedPrintRadar(changed, source), false);
  }
  source.axes[0].scaling.orientation.value = 'maxMin';
  assert.equal(printChartResourceSupported(source), false);
  assert.equal(supportedPrintRadar(primitives, source), false);
});

test('stock print preserves the ordered source endpoints and high-low ranges together', () => {
  const source = model('stockChart', [
    [4, 7],
    [9, 10],
    [1, 2],
    [6, 5],
  ]);
  source.plot_settings[0].stock = {
    high_low_node: 600,
    up_down_node: 601,
    up_node: 602,
    down_node: 603,
    gap_width: { node: 604, value: 150 },
  };
  for (const [index, settings] of source.series_settings.entries()) {
    settings.index = { value: index };
    settings.order = { value: index };
    settings.stroke = { no_fill_node: 900 + index };
  }
  const primitives = chartStockPrimitives(source, 3);
  assert.equal(printChartResourceSupported(source), true);
  assert.equal(supportedPrintStock(primitives, source), true);
  assert.deepEqual(
    primitives.stock.high_low.map(({ minimum, maximum }) => [minimum, maximum]),
    [
      [1, 9],
      [2, 10],
    ],
  );
  assert.deepEqual(
    primitives.stock.bodies.map(({ direction }) => direction),
    ['up', 'down'],
  );
  for (const change of [
    (p) => (p.stock.high_low[0].maximum = 8),
    (p) => (p.stock.bodies[0].first_ordinal = p.stock.bodies[0].last_ordinal),
    (p) => p.stock.bodies.reverse(),
    (p) => p.lines[0].paths.pop(),
  ]) {
    const changed = structuredClone(primitives);
    change(changed);
    assert.equal(supportedPrintStock(changed, source), false);
  }
  const unchangedPrice = structuredClone(source);
  unchangedPrice.points.forEach((point) => {
    point.value = '5';
  });
  const equalBodies = chartStockPrimitives(unchangedPrice, 3);
  assert.equal(supportedPrintStock(equalBodies, unchangedPrice), true);
  assert.deepEqual(
    equalBodies.stock.bodies.map(({ direction }) => direction),
    ['equal', 'equal'],
  );
  const { ctx, calls } = context();
  assert.equal(paintChartStock(ctx, equalBodies.stock, { width: 200, height: 100 }, 0, 0), true);
  const horizontal = calls.filter(([op, x, y], index) => {
    const [previous, startX, startY] = calls[index - 1] ?? [];
    return op === 'lineTo' && previous === 'moveTo' && x > startX && y === startY;
  });
  assert.equal(horizontal.length, 2);
  source.plot_settings[0].stock.high_low_node = null;
  assert.equal(printChartResourceSupported(source), false);
});

test('print right-angle area and line geometry is bound to the settled camera and values', () => {
  for (const [kind, values, field, count] of [
    ['area3DChart', [2, -2, 0], 'polygons', 3],
    ['line3DChart', [1.5, 20, 0], 'strokes', 2],
  ]) {
    const source = camera(model(kind, [values]));
    source.plot_settings[0].spatial = { shape: null, gap_depth: { node: 705, value: 150 } };
    for (const series of source.series_settings) series.marker = null;
    const primitives = chartPlotPrimitives(source);
    assert.equal(printChartResourceSupported(source), true, kind);
    assert.equal(supportedPrintLinear3D(primitives, source), true, kind);
    assert.equal(primitives.family_geometry[field].length, count);
    assert.deepEqual(primitives.axes_hidden, { value: true, category: true });
    const changed = structuredClone(primitives);
    changed.family_geometry[field][0].points[0].y += 0.01;
    assert.equal(supportedPrintLinear3D(changed, source), false);
    source.view_3d.rotation_x.value += 1;
    assert.equal(supportedPrintLinear3D(primitives, source), false);
    source.view_3d.right_angle_axes.value = false;
    assert.equal(printChartResourceSupported(source), false);
  }
});

test('print 3D pie keeps genuine zero slices and draws only source front walls', () => {
  const source = camera(model('pie3DChart', [[2, 0, 6]]));
  source.axes = [];
  source.axis_links = [];
  source.plot_settings[0].axis_references = [];
  source.view_3d.rotation_x.value = 30;
  source.view_3d.rotation_y.value = 0;
  source.view_3d.right_angle_axes.value = false;
  source.view_3d.perspective = { node: 956, value: 30 };
  const primitives = chartPlotPrimitives(source);
  assert.equal(printChartResourceSupported(source), true);
  assert.equal(supportedPrintPie3D(primitives, source), true);
  assert.deepEqual(primitives.pie_3d.walls, [
    { slice_position: 2, start_angle: 0, end_angle: Math.PI },
  ]);
  const zero = primitives.pie_3d.pie.slices[1];
  assert.equal(zero.value, 0);
  assert.equal(zero.start_angle, zero.end_angle);
  for (const mutate of [
    (p) => (p.pie_3d.walls[0].slice_position = 1),
    (p) => (p.pie_3d.ratio *= 0.8),
    (p) => (p.pie_3d.pie.slices[1].end_fraction += 0.01),
  ]) {
    const changed = structuredClone(primitives);
    mutate(changed);
    assert.equal(supportedPrintPie3D(changed, source), false);
  }
  source.view_3d.depth_percent.value = 120;
  assert.equal(printChartResourceSupported(source), false);
});

function splitPieSource(type, values) {
  const source = model('ofPieChart', [values]);
  source.axes = [];
  source.axis_links = [];
  Object.assign(source.plot_settings[0], {
    axis_references: [],
    family_unparsed_children: false,
    of_pie_type: { node: 4, value: type },
    split_type: { node: 5, value: 'auto' },
  });
  return source;
}

test('split pie print binds both panels to the source including zero slots', () => {
  const source = splitPieSource('bar', [2, 0, 6]);
  const expected = chartPlotPrimitives(source);
  assert.equal(printChartResourceSupported(source), true);
  assert.equal(supportedPrintOfPie(expected, source), true);
  assert.deepEqual(expected.of_pie.membership.combined.member_indices, [1, 2]);
  assert.equal(expected.of_pie.membership.combined.global_fraction, 0.75);
  assert.equal(expected.of_pie.bars[0].rectangle.height, 0);
  assert.ok(Math.abs(expected.of_pie.bars[1].rectangle.height - 0.36) < 1e-12);

  const forged = structuredClone(expected);
  forged.of_pie.bars[0].rectangle.height = 0.01;
  assert.equal(supportedPrintOfPie(forged, source), false);

  for (const values of [
    [2, 1, 3],
    [0, 1, 1],
    [2, 6, 0],
  ]) {
    const pie = splitPieSource('pie', values);
    const preview = chartPlotPrimitives(pie);
    assert.equal(printChartResourceSupported(pie), true);
    assert.equal(supportedPrintOfPie(preview, pie), true);
    const [primary, secondary] = preview.of_pie.groups;
    assert.equal(primary.slices.length, 2);
    assert.equal(secondary.slices.length, 2);
    assert.equal(primary.slices[1].end_fraction, 1);
    assert.equal(primary.slices[1].start_fraction, values[0] / (values[0] + values[1] + values[2]));
    assert.equal(secondary.slices[0].end_fraction, values[1] / (values[1] + values[2]));
    assert.deepEqual(
      secondary.slices.map((s) => s.color_index),
      [1, 2],
    );
    secondary.slices.reverse();
    assert.equal(supportedPrintOfPie(preview, pie), false);
  }

  for (const type of ['bar', 'pie']) {
    const zero = splitPieSource(type, [1, '-0.00', '0e7']);
    const projected = chartPlotPrimitives(zero);
    assert.equal(printChartResourceSupported(zero), true);
    assert.equal(supportedPrintOfPie(projected, zero), true);
    assert.equal(projected.of_pie.membership.combined.global_fraction, 0);
    const primary = projected.of_pie.groups[0].slices;
    assert.equal(primary[0].end_fraction, 1);
    assert.equal(primary[1].start_angle, primary[1].end_angle);
    if (type === 'bar') {
      assert.deepEqual(
        projected.of_pie.bars.map((b) => b.rectangle.height),
        [0, 0],
      );
      projected.of_pie.bars[0].rectangle.height = 0.01;
    } else {
      const slices = projected.of_pie.groups[1].slices;
      assert.equal(slices.length, 2);
      assert.ok(slices.every((s) => s.start_angle === s.end_angle));
      slices.pop();
    }
    assert.equal(supportedPrintOfPie(projected, zero), false);
    for (const values of [
      [0, 0, 0],
      [1, '1e-450', 0],
      [1, -1, 0],
      [1, 'NaN', 0],
    ]) {
      assert.equal(printChartResourceSupported(splitPieSource(type, values)), false);
    }
    const missing = splitPieSource(type, [1, 0, 0]);
    // A category with no numeric cell cannot stand in for a zero.
    missing.bindings[2].role = 'category';
    missing.points[2].kind = 'string_literal';
    assert.equal(printChartResourceSupported(missing), false);
    for (const settings of [
      { family_unparsed_children: true },
      { family_unparsed_children: null },
      { gap_width: { node: 6, value: null } },
      { split_type: { node: 5, value: 'pos' } },
      { split_position: { node: 7, value: { kind: 'finite', value: 1 } } },
    ]) {
      const altered = splitPieSource(type, [2, 1, 3]);
      Object.assign(altered.plot_settings[0], settings);
      assert.equal(printChartResourceSupported(altered), false);
    }
    // A gap of its own, and no split type at all, as Hangul saves it.
    for (const settings of [{ gap_width: { node: 6, value: 100 } }, { split_type: null }]) {
      const altered = splitPieSource(type, [2, 1, 3]);
      Object.assign(altered.plot_settings[0], settings);
      assert.equal(printChartResourceSupported(altered), true);
    }
  }
});

test('surface print binds filled cells, mesh edges and contours to ordered source values', () => {
  for (const kind of ['surfaceChart', 'surface3DChart']) {
    for (const wireframe of [false, true]) {
      const source = proposed(
        model(kind, [
          [-3, -1, 0],
          [1, 3, 5],
        ]),
      );
      source.plot_settings[0].wireframe.value = wireframe;
      if (kind === 'surface3DChart') camera(source);
      const expected = chartPlotPrimitives(source);
      assert.equal(printChartResourceSupported(source), true);
      assert.equal(supportedPrintSurface(expected, source), true);
      assert.equal(expected.surface_cells.length, 2);
      assert.equal(expected.surface_cells[1].samples[1].value, 0);
      const geometry = expected.family_geometry;
      assert.equal(geometry.polygons.length, wireframe ? 0 : 2);
      assert.equal(geometry.strokes.length, wireframe ? (kind === 'surfaceChart' ? 5 : 8) : 0);

      const changed = structuredClone(expected);
      changed.surface_cells[1].samples[1].value = 1;
      assert.equal(supportedPrintSurface(changed, source), false);
      const reordered = structuredClone(expected);
      const orderedPaths = wireframe
        ? reordered.family_geometry.strokes
        : reordered.family_geometry.polygons;
      orderedPaths.reverse();
      assert.equal(supportedPrintSurface(reordered, source), false);

      if (source.view_3d) {
        const perspective = structuredClone(source);
        perspective.view_3d.right_angle_axes.value = false;
        assert.equal(printChartResourceSupported(perspective), false);
      }
      source.plot_settings[0].family_unparsed_children = true;
      assert.equal(printChartResourceSupported(source), false);
    }
  }
});

for (const direction of ['bar', 'col']) {
  test('standard 2D bars retain grouping and use separate slots ' + direction, () => {
    const display = basicChart(
      'barChart',
      [
        [3, -2, 0],
        [4, -5, 6],
      ],
      direction,
    );
    const clustered = chartPreviewPrimitives(display);
    display.plot_settings[0].grouping.value = 'standard';
    const p = chartPreviewPrimitives(display);
    assert.equal(p.state, 'ready', p.reason);
    assert.equal(p.grouping, 'standard');
    assert.deepEqual(p.bars, clustered.bars);
    assert.equal(supportedPrintBasicChart(p, display, false), true);
    assert.equal(supportedPrintBasicChart(clustered, display, false), false);
    const shifted = structuredClone(p);
    shifted.bars[3].rectangle = p.bars[0].rectangle;
    assert.equal(supportedPrintBars(shifted), false);
    display.plot_settings[0].overlap = null;
    const defaulted = chartPreviewPrimitives(display);
    assert.equal(defaulted.spacing.overlap, 0);
    assert.equal(supportedPrintBasicChart(defaulted, display, false), false);
    display.plot_settings[0].grouping.value = 'invalid';
    assert.equal(chartPreviewPrimitives(display).reason, 'UnsupportedBarGrouping');
  });

  test('standard 3D bars occupy separate depth intervals ' + direction, () => {
    const display = boxChart(direction, 'standard');
    const p = chartPreviewPrimitives(display);
    assert.equal(p.state, 'ready', p.reason);
    assert.equal(supportedPrintBar3D(p, display), true);
    const { base_bars: bars } = p.bar_3d;
    const { faces, depth } = drawnBoxes(p);
    const width = 1 / 3 / 2.5;
    const [first, second] = display.plots[0].series_nodes;
    assert.deepEqual(
      faces.map((f) => f.series_node),
      [...Array(9).fill(second), ...Array(6).fill(first)],
    );
    const slot = direction === 'col' ? 'x' : 'y';
    const span = direction === 'col' ? 'width' : 'height';
    for (const [i, bar] of bars.entries()) {
      assert.equal(bar.start_value, 0);
      assert.equal(bar.end_value, bar.value);
      assert.equal(bar.rectangle[slot], bars[i % 3].rectangle[slot]);
      assert.equal(bar.rectangle[span], width);
    }
    const front = (id) =>
      faces.find((f) => f.series_node === id && f.index === bars[0].index && f.kind === 'front');
    // Each series stands one layer behind the one before it.
    const shift = front(second).points[0].x - front(first).points[0].x;
    assert.ok(Math.abs(shift - depth.length * depth.turn) < 1e-9);
    assert.ok(Math.abs(depth.x - 2 * depth.length * depth.turn) < 1e-9);
    const swapped = structuredClone(p);
    swapped.bar_3d.series_layers.reverse();
    assert.equal(supportedPrintBar3D(swapped, display), false);
    const merged = structuredClone(p);
    merged.bar_3d.series_layers = null;
    assert.equal(supportedPrintBar3D(merged, display), false);
    display.plot_settings[0].grouping.value = 'stacked';
    assert.equal(supportedPrintBar3D(p, display), false);
  });

  test('standard 3D retains a zero middle series and single-series geometry ' + direction, () => {
    const single = [[1, 0, -2]];
    const one = chartPreviewPrimitives(boxChart(direction, 'standard', single));
    const clustered = chartPreviewPrimitives(boxChart(direction, 'clustered', single));
    assert.deepEqual(drawnBoxes(one).faces, drawnBoxes(clustered).faces);
    const display = boxChart(direction, 'standard', [single[0], [0, 0, 0], single[0]]);
    const p = chartPreviewPrimitives(display);
    assert.equal(supportedPrintBar3D(p, display), true);
    const { faces, depth } = drawnBoxes(p);
    const [first, middle, last] = display.plots[0].series_nodes;
    assert.equal(faces.length, 12);
    assert.equal(
      faces.some((f) => f.series_node === middle),
      false,
    );
    const front = (node) =>
      faces.find((f) => f.kind === 'front' && f.series_node === node && f.index === 0);
    // The empty series in between keeps its layer.
    const shift = front(last).points[0].x - front(first).points[0].x;
    assert.ok(Math.abs(shift - 2 * depth.length * depth.turn) < 1e-9);
    display.plot_settings[0].overlap = { value: 0 };
    assert.equal(chartPreviewPrimitives(display).reason, 'UnsupportedBar3DOverlap');
  });

  for (const [grouping, domain, starts, ends] of [
    ['clustered', [-5, 6], [0, 0, 0], [4, -5, 6]],
    ['stacked', [-7, 7], [3, -2, 0], [7, -7, 6]],
    ['percentStacked', [-1, 1], [3 / 7, -2 / 7, 0], [1, -1, 1]],
  ]) {
    test('3D box faces follow every signed and zero slot ' + direction + ' ' + grouping, () => {
      const display = boxChart(direction, grouping);
      const p = chartPreviewPrimitives(display);
      assert.equal(supportedPrintBar3D(p, display), true);
      assert.deepEqual([p.minimum, p.maximum], domain);
      const { base_bars: bars } = p.bar_3d;
      const { faces } = drawnBoxes(p);
      assert.equal(bars.length, 6);
      assert.equal(faces.length, 15);
      assert.equal(
        faces.some((f) => f.series_node === bars[2].series_node && f.index === bars[2].index),
        false,
      );
      for (const [i, bar] of bars.slice(3).entries()) {
        assert.ok(Math.abs(bar.start_value - starts[i]) < 1e-12);
        assert.ok(Math.abs(bar.end_value - ends[i]) < 1e-12);
        const axis = direction === 'bar' ? 'y' : 'x';
        assert.equal(bar.rectangle[axis] === bars[i].rectangle[axis], grouping !== 'clustered');
      }
      for (const edit of [
        (g) => {
          g.camera.gap_depth++;
        },
        (g) => {
          g.series_layers = [];
        },
        (g) => {
          g.base_bars[4].start_value++;
        },
        (g) => {
          g.base_bars[3].ordinal = g.base_bars[0].ordinal;
        },
        (g) => {
          g.base_bars[0].rectangle.width += 0.001;
        },
        (g) => g.base_bars.splice(3, 1),
      ]) {
        const altered = structuredClone(p);
        edit(altered.bar_3d);
        assert.equal(supportedPrintBar3D(altered, display), false);
      }
    });
  }
}

test('a 3D bar chart without a series axis is printed, as Hangul saves it', () => {
  const display = boxChart('col', 'clustered');
  display.axes.pop();
  display.axis_links.pop();
  display.plot_settings[0].axis_references.pop();
  assert.equal(printChartResourceSupported(display), true);
  assert.equal(supportedPrintBar3D(chartPreviewPrimitives(display), display), true);
  display.axes.pop();
  assert.equal(printChartResourceSupported(display), false);
});

test('3D bar resource rejects dangling or mismatched axes even when the picture is unchanged', () => {
  for (const change of [
    ...[0, 1, 2].map((i) => (d) => {
      d.axes[i].cross_axis.value = 7;
    }),
    (d) => {
      d.axes[2].id.value = 2;
    },
    (d) => {
      d.axes[1].area_node = 45;
    },
    (d) => {
      d.axis_links[2].target.node = 900;
    },
    (d) => {
      d.plot_settings[0].axis_references[1].value = 3;
    },
    (d) => {
      d.axes[2].scaling.orientation.value = 'maxMin';
    },
  ]) {
    const d = boxChart('col', 'stacked');
    change(d);
    assert.equal(printChartResourceSupported(d), false);
  }
  // Hangul stores a perspective beside right-angle axes, which do without one.
  const d = boxChart('col', 'stacked');
  d.view_3d.perspective = { value: 30 };
  assert.equal(printChartResourceSupported(d), true);
  d.view_3d.right_angle_axes.value = false;
  assert.equal(printChartResourceSupported(d), false);
});

test('3D bars keep distinct series, physical point order and visible axes for zero data', () => {
  for (const rows of [
    [
      [0, 0],
      [1, -2],
    ],
    [
      [1, -2],
      [-2, 3],
      [0, 5],
    ],
  ]) {
    const d = boxChart('bar', 'percentStacked', rows);
    assert.equal(supportedPrintBar3D(chartPreviewPrimitives(d), d), true);
  }
  for (const direction of ['bar', 'col']) {
    for (const grouping of ['standard', 'clustered', 'stacked', 'percentStacked']) {
      const source = boxChart(direction, grouping, [
        [0, 0],
        ['0.0e-9', '-0'],
      ]);
      const zero = chartPreviewPrimitives(source);
      assert.equal(supportedPrintBar3D(zero, source), true);
      assert.deepEqual(zero.axes_hidden, { value: false, category: false });
      assert.deepEqual(drawnBoxes(zero).faces, []);
      assert.equal(zero.bar_3d.base_bars.length, 4);
      assert.equal(zero.value_ticks[0].value, 0);
      for (const change of [
        (p) => (p.axes_hidden.category = true),
        (p) => (p.value_ticks = []),
        (p) => p.bar_3d.base_bars.pop(),
        (p) => (p.bar_3d.base_bars[0].ordinal = 1),
        (p) => (p.bar_3d.base_bars[0].rectangle.width = 1),
      ]) {
        const forged = structuredClone(zero);
        change(forged);
        assert.equal(supportedPrintBar3D(forged, source), false);
      }
    }
    const hidden = boxChart(direction, 'clustered', [[0, 0]]);
    hidden.axes.find((a) => a.kind === 'valAx').deleted = { value: true };
    const suppressed = chartPreviewPrimitives(hidden);
    assert.equal(suppressed.axes_hidden.value, true);
    assert.equal(supportedPrintBar3D(suppressed, hidden), false);
    for (const rows of [[[0, 0], [0]], [[1, 2], [3]], [['1e-450', 0]]]) {
      const d = boxChart(direction, 'stacked', rows);
      assert.equal(supportedPrintBar3D(chartPreviewPrimitives(d), d), false);
    }
  }
  for (const field of ['order', 'index']) {
    const d = boxChart('bar', 'stacked');
    d.series_settings[1][field].value = 0;
    assert.equal(supportedPrintBar3D(chartPreviewPrimitives(d), d), false);
  }
});
