import { hasOleSourceFrame } from '../../js/ole-source-frame.mjs';
import { rowTextHeight } from './row-geometry.mjs';
import { floatingHwp5ChartPicture } from './hwp5-chart-layers.mjs';
import { projectFloatingPicturePage } from './picture-page-projection.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { printBoundsContain } from './print-page-scene.mjs';
import { supportedPrintHwpxClusteredColumn } from './print-chart-clustered-column.mjs';
import { supportedPrintBar3D } from './print-chart-bar-3d.mjs';
import { supportedPrintDoughnut } from './print-chart-doughnut.mjs';
import { supportedPrintArea } from './print-chart-area.mjs';
import { supportedPrintStackedBars } from './print-chart-stacked-bars.mjs';
import { supportedPrintScatter, supportedPrintScatterResource } from './print-chart-scatter.mjs';
import { supportedPrintBubble, supportedPrintBubbleResource } from './print-chart-bubble.mjs';
import { supportedPrintRadar, supportedPrintRadarResource } from './print-chart-radar.mjs';
import { supportedPrintCombo, supportedPrintComboResource } from './print-chart-combo.mjs';
import { supportedPrintStock, supportedPrintStockResource } from './print-chart-stock.mjs';
import {
  isLinear3DPrintKind,
  supportedPrintLinear3D,
  supportedPrintLinear3DResource,
} from './print-chart-linear-3d.mjs';
import {
  isSurfacePrintKind,
  supportedPrintSurface,
  supportedPrintSurfaceResource,
} from './print-chart-surface.mjs';
import { supportedPrintOfPie, supportedPrintOfPieResource } from './print-chart-of-pie.mjs';
import { supportedPrintPie3D, supportedPrintPie3DResource } from './print-chart-pie-3d.mjs';
import { validChartPie } from './chart-pie-paint.mjs';

export function printChartSource(content) {
  if (content.format === 'hwp5' && content.hwp5ChartTargets?.length)
    return printHwp5ChartSource(content);
  if (!content.chartTargets?.length) return null;
  if (
    content.format !== 'hwpx' ||
    content.chartDisplayAvailable !== true ||
    content.chartTargets.length !== 1 ||
    content.oles?.length !== 1
  )
    throw Error('PrintObjectCoverageUnverified:chartTargets');
  const [target] = content.chartTargets;
  const [ole] = content.oles;
  const { section, paragraph, anchorUnit } = target;
  const hosts = content.paragraphs.filter(
    (row) => row.section === section && row.paragraph === paragraph,
  );
  const flows = (content.paragraphFlows ?? []).filter(
    (row) => row.section === section && row.paragraph === paragraph,
  );
  if (
    target.error_name ||
    ole.state !== 'located' ||
    ole.error ||
    ole.sourceError ||
    ole.representation !== 'chart-alternative' ||
    ole.chartWrapper !== target.wrapper ||
    ole.section !== section ||
    ole.paragraph !== paragraph ||
    ole.anchorUnit !== anchorUnit ||
    hosts.length !== 1 ||
    hosts[0].clipped ||
    hosts[0].tableCell ||
    hosts[0].text?.[anchorUnit] !== '\ufffc' ||
    flows.length !== 1 ||
    flows[0].host !== 'body' ||
    flows[0].top_level !== true ||
    !hasOleSourceFrame(ole.source) ||
    ole.source.geometry.treat_as_character !== true ||
    ole.source.flow?.outside_margins?.length !== 4 ||
    !ole.source.flow.outside_margins.every((value) => value === 0)
  )
    throw Error('PrintObjectCoverageUnverified:chartTargets');
  return { target, ole };
}

export function printChartResourceSupported(display) {
  if (display?.plots?.length === 2) return supportedPrintComboResource(display);
  if (display?.plots?.length === 1 && display.plots[0]?.kind === 'scatterChart')
    return supportedPrintScatterResource(display);
  if (display?.plots?.length === 1 && display.plots[0]?.kind === 'bubbleChart')
    return supportedPrintBubbleResource(display);
  if (display?.plots?.length === 1 && display.plots[0]?.kind === 'radarChart')
    return supportedPrintRadarResource(display);
  if (display?.plots?.length === 1 && display.plots[0]?.kind === 'stockChart')
    return supportedPrintStockResource(display);
  if (display?.plots?.length === 1 && isLinear3DPrintKind(display.plots[0]?.kind))
    return supportedPrintLinear3DResource(display);
  if (display?.plots?.length === 1 && display.plots[0]?.kind === 'pie3DChart')
    return supportedPrintPie3DResource(display);
  if (display?.plots?.length === 1 && isSurfacePrintKind(display.plots[0]?.kind))
    return supportedPrintSurfaceResource(display);
  if (display?.plots?.length === 1 && display.plots[0]?.kind === 'ofPieChart')
    return supportedPrintOfPieResource(display);
  return (
    display?.plots?.length === 1 &&
    ['barChart', 'pieChart', 'lineChart', 'areaChart', 'doughnutChart', 'bar3DChart'].includes(
      display.plots[0]?.kind,
    )
  );
}

export function indexPrintCharts(pages, content, layout, layers, readChartSource) {
  const pageCharts = pages.map(() => []);
  const source = printChartSource(content);
  if (!source) return pageCharts;
  const error = () =>
    Error(
      `PrintChartPaintIncomplete:${source.target.section}:${source.target.wrapper ?? source.target.controlNode}`,
    );
  if (
    layers.total !== 1 ||
    layers.items.length !== 1 ||
    layers.pending !== 0 ||
    layers.unavailable.length !== 0
  )
    throw error();
  const isHwp5 = content.format === 'hwp5';
  const reservation = isHwp5
    ? hwp5PrintPlacement(source.target, content, layout)
    : hwpxInlinePrintPlacement(source, layout);
  if (!reservation) throw error();
  const [item] = layers.items;
  const { target } = source;
  const { x, y, width, height } = item;
  const { primitives } = item;
  const page = pages[reservation.pageOrdinal];
  if (
    item.target !== target ||
    item.placeholder ||
    item.provisional ||
    !supportedPrintPrimitives(primitives, isHwp5, () => readChartSource?.(target)) ||
    page?.ordinal !== reservation.pageOrdinal ||
    page.section !== target.section ||
    x !== reservation.rectangle?.x ||
    y !== reservation.rectangle?.y ||
    width !== reservation.rectangle?.width ||
    height !== reservation.rectangle?.height ||
    width <= 0 ||
    height <= 0 ||
    !printBoundsContain(page, x, y, x + width, y + height)
  )
    throw error();
  pageCharts[page.ordinal].push(item);
  return pageCharts;
}

const piePrintWarnings = new Set([
  'PreviewPieFit',
  'SourceStylesNotApplied',
  'SourcePieDataLabelsNotApplied',
  'PreviewDefaultPieExplosion',
]);

function supportedPrintPrimitives(primitives, isHwp5, readChartSource) {
  if (primitives?.state !== 'ready' || primitives.empty_circular) return false;
  const { pie, warnings } = primitives;
  if (pie) {
    return (
      validChartPie(pie) &&
      pie.non_displayed_series_nodes?.length === 0 &&
      pie.explosion === 0 &&
      !warnings?.some((warning) => !piePrintWarnings.has(warning)) &&
      pie.slices.at(-1).end_fraction === 1 &&
      pie.slices.every(
        (slice, index) =>
          slice.explosion === 0 &&
          Number.isFinite(slice.value) &&
          slice.value >= 0 &&
          slice.start_fraction === (pie.slices[index - 1]?.end_fraction ?? 0) &&
          slice.end_fraction > slice.start_fraction === slice.value > 0,
      )
    );
  }
  if (primitives.of_pie) return supportedPrintOfPie(primitives, readChartSource());
  if (primitives.pie_3d) return supportedPrintPie3D(primitives, readChartSource());
  if (primitives.scatter) return supportedPrintScatter(primitives);
  if (primitives.stock) return supportedPrintStock(primitives, readChartSource());
  if (primitives.lines && primitives.bars)
    return supportedPrintCombo(primitives, readChartSource());
  if (primitives.lines) return supportedPrintLine(primitives, isHwp5);
  if (primitives.bar_3d) return supportedPrintBar3D(primitives, isHwp5);
  if (primitives.family_geometry?.kind === 'doughnutChart')
    return supportedPrintDoughnut(primitives, isHwp5);
  if (primitives.family_geometry?.kind === 'bubbleChart')
    return supportedPrintBubble(primitives, readChartSource());
  if (primitives.family_geometry?.kind === 'radarChart')
    return supportedPrintRadar(primitives, readChartSource());
  if (isLinear3DPrintKind(primitives.family_geometry?.kind))
    return supportedPrintLinear3D(primitives, readChartSource());
  if (isSurfacePrintKind(primitives.family_geometry?.kind))
    return supportedPrintSurface(primitives, readChartSource());
  if (primitives.family_geometry) return supportedPrintArea(primitives, isHwp5);
  if (isHwp5 && primitives.grouping !== 'clustered') return supportedPrintStackedBars(primitives);
  if (!isHwp5 && primitives.grouping === 'clustered')
    return supportedPrintHwpxClusteredColumn(primitives);
  return (
    (primitives.direction === 'bar' || (isHwp5 && primitives.direction === 'col')) &&
    primitives.grouping === (isHwp5 ? 'clustered' : 'percentStacked') &&
    Array.isArray(primitives.bars) &&
    primitives.bars.some(({ rectangle }) => rectangle?.width > 0 && rectangle.height > 0) &&
    !warnings?.some((warning) => warning !== 'SourceStylesNotApplied') &&
    primitives.spacing?.gap_width_defaulted === false &&
    primitives.spacing?.overlap_defaulted === false
  );
}

const linePrintWarnings = new Set([
  'PreviewStraightLines',
  'SourceMarkersNotApplied',
  'SourceStylesNotApplied',
]);

function supportedPrintLine(primitives, isHwp5) {
  if (
    primitives.direction !== 'col' ||
    primitives.grouping !== (isHwp5 ? 'standard' : 'stacked') ||
    primitives.blank_policy !== 'gap' ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    !Array.isArray(primitives.lines) ||
    primitives.lines.length !== 1 ||
    primitives.warnings?.some(
      (warning) =>
        !linePrintWarnings.has(warning) && (isHwp5 || warning !== 'PreviewAlgebraicStacks'),
    )
  )
    return false;
  const [line] = primitives.lines;
  const path = line.paths?.[0];
  return (
    line.marker?.symbol === 'none' &&
    line.paths?.length === 1 &&
    Array.isArray(path) &&
    path.length >= 2 &&
    Array.isArray(primitives.categories) &&
    path.length === primitives.categories.length &&
    path.every(
      (point, index) =>
        point.index === primitives.categories[index]?.index &&
        Number.isFinite(point.value) &&
        point.start_value === 0 &&
        point.end_value === point.value &&
        point.y >= 0 &&
        point.y <= 1 &&
        point.x > (path[index - 1]?.x ?? 0) &&
        point.x < 1,
    )
  );
}

function printHwp5ChartSource(content) {
  const error = () => Error('PrintObjectCoverageUnverified:hwp5ChartTargets');
  if (content.hwp5ChartDisplayAvailable !== true || content.hwp5ChartTargets.length !== 1)
    throw error();
  const [target] = content.hwp5ChartTargets;
  const { section, paragraph, anchorUnit, componentNode, controlNode, frame, owner } = target;
  const roots = (content.hwp5Drawings ?? []).filter(
    (row) => row.section === section && row.componentNode === componentNode,
  );
  const hosts = content.paragraphs.filter(
    (row) => row.section === section && row.paragraph === paragraph,
  );
  const flows = (content.currentParagraphFlows ?? []).filter(
    (row) => row.section === section && row.paragraph === paragraph,
  );
  if (
    target.error_name ||
    target.resource?.state !== 'modern_chart' ||
    owner?.ole_layout !== 'spec24' ||
    owner.opaque_tail_bytes !== 0 ||
    owner.control_node !== controlNode ||
    owner.component_node !== componentNode ||
    owner.ole_node !== target.oleNode ||
    roots.length !== 1 ||
    roots[0].controlNode !== controlNode ||
    roots[0].source?.kind_id !== 0x246f6c65 ||
    roots[0].hostParagraph !== paragraph ||
    roots[0].anchorUnit !== anchorUnit ||
    (frame?.geometry?.treat_as_character !== true &&
      !isolatedFloatingHwp5Chart(content, frame, hosts[0])) ||
    frame.geometry.width_relative !== 4 ||
    frame.geometry.height_relative !== 2 ||
    frame.has_caption !== false ||
    frame.out_margin?.length !== 4 ||
    !frame.out_margin.every((value) => value === 0) ||
    hosts.length !== 1 ||
    hosts[0].clipped ||
    hosts[0].tableCell ||
    hosts[0].text?.[anchorUnit] !== '￼' ||
    flows.length !== 1 ||
    flows[0].host !== 'body' ||
    flows[0].top_level !== true
  )
    throw error();
  return { target, root: roots[0] };
}

function isolatedFloatingHwp5Chart(content, frame, host) {
  // Square wrapping is inert in a body containing only the chart and document markers.
  const relations = frame?.position?.relations;
  return (
    frame?.geometry?.treat_as_character === false &&
    frame.text_wrap === 0 &&
    frame.text_flow === 0 &&
    frame.flow_with_text === false &&
    frame.allow_overlap === false &&
    Array.isArray(relations) &&
    relations.length === 4 &&
    relations[0] === 2 &&
    relations[1] === 3 &&
    relations[2] === 0 &&
    relations[3] === 0 &&
    content.hwp5Drawings?.length === 1 &&
    content.paragraphs.length === 1 &&
    typeof host?.text === 'string' &&
    /^\ufffc+$/.test(host.text) &&
    (content.pictures?.length ?? 0) === 0 &&
    (content.tables?.length ?? 0) === 0
  );
}

function hwp5PrintPlacement(target, content, layout) {
  const geometry = target.frame.geometry;
  if (geometry.treat_as_character) return inlinePrintPlacement(target, geometry, layout);
  if (
    layout.state !== 'paginated' ||
    layout.rows.some((row) => row.transform !== undefined || row.pageClip !== undefined)
  )
    return null;
  const placement = projectFloatingPicturePage(
    floatingHwp5ChartPicture(target),
    content.paragraphs,
    layout.rows,
  );
  return placement.state === 'placed' ? placement : null;
}

function hwpxInlinePrintPlacement({ target, ole }, layout) {
  if (layout.pageLayoutMode !== 'measured-chart-body' || layout.chartWrapReservations?.length !== 1)
    return null;
  const [reservation] = layout.chartWrapReservations;
  const placement = inlinePrintPlacement(target, ole.source.geometry, layout);
  return placement &&
    placement.pageOrdinal === reservation.pageOrdinal &&
    ['x', 'y', 'width', 'height'].every(
      (key) => placement.rectangle[key] === reservation.rectangle?.[key],
    ) &&
    reservation.section === target.section &&
    reservation.wrapper === target.wrapper &&
    reservation.oleNode === ole.oleNode &&
    reservation.paragraph === target.paragraph &&
    reservation.anchorUnit === target.anchorUnit &&
    reservation.paintable === true &&
    reservation.inline === true
    ? reservation
    : null;
}

function inlinePrintPlacement(target, geometry, layout) {
  const hosts = layout.rows
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row }) =>
        row.kind === 'text' &&
        row.section === target.section &&
        row.paragraph === target.paragraph &&
        row.startUnit <= target.anchorUnit &&
        target.anchorUnit < row.endUnit,
    );
  if (hosts.length !== 1) return null;
  const { row, index } = hosts[0];
  if (row.transform !== undefined || row.pageClip !== undefined) return null;
  const width = hwpUnitPixels(geometry.width);
  const height = hwpUnitPixels(geometry.height);
  const at = row.boundaries?.findIndex((boundary) => boundary.unit === target.anchorUnit);
  const advance = row.boundaries?.[at + 1]?.x - row.boundaries?.[at]?.x;
  if (!Number.isFinite(advance) || Math.abs(advance - width) > 1e-7 || rowTextHeight(row) < height)
    return null;
  const placement = inlinePictureRowPlacement({ picture: target, width, height }, row, index);
  return placement.state === 'placed' ? placement : null;
}
