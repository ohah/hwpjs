import assert from 'node:assert/strict';
import test from 'node:test';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { basicChart } from './print-chart-model.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { indexPrintCharts } from '../../web/preview/print-charts.mjs';
import { assertPrintDrawingRoots } from '../../web/preview/print-page-scene.mjs';

function chartPair(format, separatePages = false, adjacent = false) {
  const h5 = format === 'hwp5';
  const pages = Array.from({ length: separatePages ? 2 : 1 }, (_, ordinal) => ({
    ordinal,
    section: 0,
    x: 0,
    y: ordinal * 200,
    width: 160,
    height: 180,
  }));
  const targets = [0, 1].map((i) => {
    const anchor = { section: 0, paragraph: adjacent ? 0 : i, anchorUnit: adjacent ? i : 0 };
    const controlNode = 9 + i * 10,
      componentNode = controlNode + 1,
      oleNode = controlNode + 2;
    return h5
      ? {
          ...anchor,
          controlNode,
          componentNode,
          oleNode,
          resource: { state: 'modern_chart' },
          frame: { geometry: geometry(), has_caption: false, out_margin: [0, 0, 0, 0] },
          owner: {
            control_node: controlNode,
            component_node: componentNode,
            ole_node: oleNode,
            opaque_tail_bytes: 0,
            ole_layout: 'spec24',
          },
        }
      : { ...anchor, wrapper: controlNode };
  });
  function geometry() {
    return {
      width: 3000,
      height: 2250,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: true,
    };
  }
  const paragraphs = (adjacent ? [0] : [0, 1]).map((paragraph) => ({
    section: 0,
    paragraph,
    text: adjacent ? '\ufffc\ufffc' : '\ufffc',
  }));
  const flows = paragraphs.map(({ section, paragraph }) => ({
    section,
    paragraph,
    host: 'body',
    top_level: true,
  }));
  const content = h5
    ? {
        format,
        paragraphs,
        currentParagraphFlows: flows,
        hwp5ChartTargets: targets,
        hwp5ChartDisplayAvailable: true,
        hwp5Drawings: targets.map((t) => ({
          ...t,
          hostParagraph: t.paragraph,
          source: { kind_id: 0x246f6c65 },
        })),
      }
    : {
        format,
        paragraphs,
        paragraphFlows: flows,
        chartTargets: targets,
        chartDisplayAvailable: true,
        oles: targets.map((t) => ({
          ...t,
          chartWrapper: t.wrapper,
          oleNode: t.wrapper + 2,
          state: 'located',
          representation: 'chart-alternative',
          source: {
            transform_identity: true,
            geometry: geometry(),
            flow: { outside_margins: [0, 0, 0, 0] },
          },
        })),
      };
  const rows = paragraphs.map((p) => ({
    ...p,
    kind: 'text',
    x: 10,
    y: 10 + p.paragraph * (separatePages ? 200 : 30),
    textHeight: 30,
    textTop: 0,
    pageOrdinal: separatePages ? p.paragraph : 0,
    startUnit: 0,
    endUnit: p.text.length,
    boundaries: Array.from({ length: p.text.length + 1 }, (_, unit) => ({ unit, x: unit * 40 })),
  }));
  const displays = new Map();
  const items = targets.map((target, i) => {
    const source = basicChart(i ? 'lineChart' : 'barChart', [[i + 1, 4, 3]]);
    if (!h5) {
      source.host.wrapper_node = source.pair.wrapper_node = target.wrapper;
      source.host.geometry = geometry();
      source.host.position = content.oles[i].source.position = {
        flags: [null, null, null, null],
        relations: [null, null, null, null],
      };
    }
    displays.set(target, source);
    return {
      target,
      x: 10 + 40 * target.anchorUnit,
      y: rows[target.paragraph].y,
      width: 40,
      height: 30,
      primitives: chartPreviewPrimitives(source),
    };
  });
  const layout = { state: 'paginated', rows };
  if (!h5)
    Object.assign(layout, {
      pageLayoutMode: 'measured-chart-body',
      chartWrapReservations: items.map(({ target, x, y, width, height }, i) => ({
        ...target,
        rectangle: { x, y, width, height },
        oleNode: content.oles[i].oleNode,
        inline: true,
        paintable: true,
        pageOrdinal: rows[target.paragraph].pageOrdinal,
      })),
    });
  const layers = { total: 2, pending: 0, unavailable: [], items };
  const index = () => indexPrintCharts(pages, content, layout, layers, (t) => displays.get(t));
  return { content, targets, layout, layers, displays, index };
}

for (const format of ['hwp5', 'hwpx']) {
  test(format + ' assigns each chart to its own page and allows touching inline frames', () => {
    for (const [split, adjacent] of [
      [false, false],
      [false, true],
      [true, false],
    ]) {
      const { content, layout, layers, index } = chartPair(format, split, adjacent);
      const [a, b] = layers.items;
      if (format === 'hwpx') {
        content.oles.reverse();
        layout.chartWrapReservations.reverse();
      }
      assert.deepEqual(index(), split ? [[a], [b]] : [[a, b]]);
    }
  });
  test(format + ' requires every owner, resource, anchor and measured frame exactly once', () => {
    for (const change of [
      ({ targets }) => Object.assign(targets[1], { paragraph: 0, anchorUnit: 0 }),
      ({ content }) => content.paragraphs.push(content.paragraphs[1]),
      ({ content }) => (content.paragraphs[1].text = 'x'),
      ({ layout }) => layout.rows.push(layout.rows[1]),
      ({ layout }) => (layout.rows[1].text = 'x'),
      ({ layout }) => (layout.rows[1].pageClip = {}),
      ({ layout }) => layout.rows[1].boundaries[1].x--,
      ({ layers }) => layers.items.pop(),
      ({ layers }) => (layers.items[1] = layers.items[0]),
      ({ layers }) => (layers.items[1].provisional = true),
      ({ layers }) => (layers.items[1].primitives = layers.items[0].primitives),
      ({ targets, displays }) => displays.delete(targets[1]),
      ({ layout, layers }) => {
        layout.rows[1].y = layers.items[1].y = 15;
        if (format === 'hwpx') layout.chartWrapReservations[1].rectangle.y = 15;
      },
    ]) {
      const pair = chartPair(format);
      change(pair);
      assert.throws(
        pair.index,
        /PrintChartPaintIncomplete|PrintObjectCoverageUnverified/,
        String(change),
      );
    }
  });
}

test('HWPX pairs each alternative and reservation with the exact wrapper and resource', () => {
  for (const change of [
    ({ content }) => content.oles.push({ ...content.oles[0], representation: 'other' }),
    ({ content }) => (content.oles[1].oleNode = content.oles[0].oleNode),
    ({ content }) => (content.oles[1].chartWrapper = content.oles[0].chartWrapper),
    ({ layout }) => layout.chartWrapReservations[1].oleNode++,
    ({ layout }) => layout.chartWrapReservations[1].pageOrdinal++,
    ({ layout }) => layout.chartWrapReservations.push(layout.chartWrapReservations[0]),
    ({ targets, displays }) => (displays.get(targets[1]).pair.wrapper_node = targets[0].wrapper),
  ]) {
    const pair = chartPair('hwpx');
    change(pair);
    assert.throws(
      pair.index,
      /PrintChartPaintIncomplete|PrintObjectCoverageUnverified/,
      String(change),
    );
  }
});

test('HWP5 accounts for both roots and refuses aliasing physical OLE records', () => {
  const { content, targets, index } = chartPair('hwp5');
  const roots = (list) =>
    assertPrintDrawingRoots(
      content,
      new Map(),
      new Map(),
      new Map(),
      undefined,
      undefined,
      undefined,
      list,
    );
  roots(content.hwp5Drawings);
  assert.throws(() => roots(content.hwp5Drawings.slice(1)), /hwp5Drawings/);
  targets[1].owner.ole_node = targets[1].oleNode = targets[0].oleNode;
  assert.throws(index, /hwp5ChartTargets/);
});

test('chart overflow takes precedence over a missing dependent page-number scene', () => {
  const overflow = { state: 'unavailable', pageLayoutError: 'InlineChartPageOverflow' };
  for (const pageNumberError of [undefined, 'IncompleteHwpxPageNumberScene']) {
    assert.throws(() => planPrintRaster({ ...overflow, pageNumberError }), {
      message: 'IncompletePrintLayout:InlineChartPageOverflow',
    });
  }
  assert.throws(
    () => planPrintRaster({ ...overflow, pageNumberError: 'UnsupportedHwpxSectionPageParity' }),
    { message: 'IncompletePrintPageNumbers:UnsupportedHwpxSectionPageParity' },
  );
});
