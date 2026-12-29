import { hwp5ChartCellReference } from './hwp5-chart-cell.mjs';
import { chartPageHost, chartCellClip } from './chart-cell-placement.mjs';
import { printChartPlot } from './print-chart-title.mjs';
import { completeSeriesGrid } from './print-chart-series.mjs';
import { chartPlotPrimitives } from './chart-preview-primitives.mjs';
import { supportedPrintBasicChart } from './print-chart-basic.mjs';
import { chartPreviewOwners } from './chart-preview-resource-reader.mjs';
import { chartDisplayMatchesOle } from './chart-source-frame.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { rowTextHeight } from './row-geometry.mjs';
import { floatingHwp5ChartPicture } from './hwp5-chart-layers.mjs';
import { projectFloatingPicturePage } from './picture-page-projection.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { outsideMarginPixels } from './picture-placement.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { printBoundsContain } from './print-page-scene.mjs';
import { supportedPrintBar3D, supportedPrintBar3DResource } from './print-chart-bar-3d.mjs';
import { supportedPrintDoughnut } from './print-chart-doughnut.mjs';
import { supportedPrintArea } from './print-chart-area.mjs';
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

// Every chart occupies one paragraph anchor and distinct physical records. Equal
// payloads (including byte-identical chart data) need not share an owner.
export function printChartSources(content) {
  const h5 = content.format === 'hwp5';
  const targets = h5 ? content.hwp5ChartTargets : content.chartTargets;
  const fail = () =>
    Error('PrintObjectCoverageUnverified:' + (h5 ? 'hwp5ChartTargets' : 'chartTargets'));
  if ((h5 ? content.chartTargets : content.hwp5ChartTargets)?.length) throw fail();
  if (!targets?.length) return [];
  if (
    h5
      ? content.hwp5ChartDisplayAvailable !== true
      : content.format !== 'hwpx' ||
        content.chartDisplayAvailable !== true ||
        content.oles?.length !== targets.length
  )
    throw fail();
  const hosts = createProjectionPairIndex(content.paragraphs, 'section', 'paragraph');
  const flows = createProjectionPairIndex(
    h5 ? content.currentParagraphFlows : content.paragraphFlows,
    'section',
    'paragraph',
  );
  const roots = h5
    ? createProjectionPairIndex(content.hwp5Drawings, 'section', 'componentNode')
    : null;
  const alternatives = h5 ? null : chartPreviewOwners(content);
  const grids = new Map();
  const anchors = new Set(),
    records = new Set();
  return targets.map((target) => {
    const { section, paragraph, anchorUnit } = target;
    const host = hosts.find(section, paragraph),
      flow = flows.find(section, paragraph);
    const anchor = section + ':' + paragraph + ':' + anchorUnit;
    const ole = alternatives?.get(section + ':' + target.wrapper);
    if (
      target.error_name ||
      ![section, paragraph, anchorUnit].every(validOrdinal) ||
      anchors.has(anchor) ||
      host.count !== 1 ||
      host.first.clipped ||
      host.first.text?.[anchorUnit] !== '\ufffc' ||
      flow.count !== 1
    )
      throw fail();
    const owner =
      h5 && host.first.tableCell
        ? hwp5ChartCellReference(content, host.first, target, flow.first)
        : chartPageHost(content, host.first, flow.first, ole, grids);
    if (!owner) throw fail();
    anchors.add(anchor);
    const nodes = h5
      ? [target.controlNode, target.componentNode, target.oleNode]
      : [target.wrapper, ole?.oleNode];
    for (const node of nodes) {
      const key = section + ':' + node;
      if (!validOrdinal(node) || records.has(key)) throw fail();
      records.add(key);
    }
    if (h5)
      return printHwp5ChartSource(
        content,
        target,
        roots.find(section, target.componentNode),
        host.first,
        host.first.tableCell ? owner : undefined,
      );
    // chartPreviewOwners verifies the exact located OLE alternative, paragraph
    // marker and source frame, and rejects duplicate wrapper bindings.
    const margins =
      ole.source.flow?.outside_margins && outsideMarginPixels(ole.source.flow.outside_margins);
    if (![true, false].includes(ole.source.geometry?.treat_as_character) || !margins) throw fail();
    return { target, ole, cell: owner.cell, margins };
  });
}
const validOrdinal = (value) => Number.isSafeInteger(value) && value >= 0;

export function printChartResourceSupported(display) {
  if (display?.plots?.length === 2) return supportedPrintComboResource(display);
  if (display?.plots?.length !== 1) return false;
  const kind = display.plots[0]?.kind;
  if (['barChart', 'pieChart', 'lineChart'].includes(kind)) return true;
  if (display.rich_text?.length) {
    const plot = printChartPlot(display);
    if (!plot) return false;
    display = plot.display;
  }
  if (kind === 'scatterChart') return supportedPrintScatterResource(display);
  if (kind === 'bubbleChart') return supportedPrintBubbleResource(display);
  if (kind === 'radarChart') return supportedPrintRadarResource(display);
  if (kind === 'stockChart') return supportedPrintStockResource(display);
  if (isLinear3DPrintKind(kind)) return supportedPrintLinear3DResource(display);
  if (kind === 'pie3DChart') return supportedPrintPie3DResource(display);
  if (isSurfacePrintKind(kind)) return supportedPrintSurfaceResource(display);
  if (kind === 'ofPieChart') return supportedPrintOfPieResource(display);
  if (kind === 'bar3DChart') return supportedPrintBar3DResource(display);
  return ['areaChart', 'doughnutChart'].includes(kind);
}

export function indexPrintCharts(pages, content, layout, layers, readChartSource) {
  const pageCharts = pages.map(() => []);
  const sources = printChartSources(content);
  if (!sources.length) return pageCharts;
  const isHwp5 = content.format === 'hwp5';
  const error = ({ target }) =>
    Error(`PrintChartPaintIncomplete:${target.section}:${target.wrapper ?? target.controlNode}`);
  if (
    layers.total !== sources.length ||
    layers.items.length !== sources.length ||
    layers.pending !== 0 ||
    layers.unavailable.length !== 0 ||
    (!isHwp5 &&
      (layout.pageLayoutMode !== 'measured-chart-body' ||
        layout.chartWrapReservations?.length !== sources.length))
  )
    throw error(sources[0]);

  const reservations = createProjectionPairIndex(
    layout.chartWrapReservations,
    'section',
    'wrapper',
  );
  // Layers follow source traversal order. Page reservations may be in page
  // order instead, so join those by physical wrapper rather than ordinal.
  for (const [i, source] of sources.entries()) {
    const { target, ole } = source;
    const item = layers.items[i];
    if (Boolean(source.cell) !== (item?.inCell === true)) throw error(source);
    if (item?.target !== target || item.placeholder || item.provisional) throw error(source);
    const reservation = isHwp5
      ? hwp5PrintPlacement(target, content, layout, source.cell)
      : hwpxPrintPlacement(source, layout, reservations.find(target.section, target.wrapper));
    if (!reservation) throw error(source);
    const display = readChartSource?.(target);
    const { x, y, width, height } = item;
    const seen = visiblePart(item);
    const page = pages[reservation.pageOrdinal];
    if (
      (!isHwp5 && !chartDisplayMatchesOle(display, ole)) ||
      !supportedPrintPrimitives(item.primitives, isHwp5, display) ||
      !validOrdinal(reservation.pageOrdinal) ||
      page?.ordinal !== reservation.pageOrdinal ||
      page.section !== target.section ||
      x !== reservation.rectangle?.x ||
      y !== reservation.rectangle?.y ||
      width !== reservation.rectangle?.width ||
      height !== reservation.rectangle?.height ||
      JSON.stringify(item.clip) !== JSON.stringify(reservation.clip) ||
      seen.width <= 0 ||
      seen.height <= 0 ||
      !printBoundsContain(page, seen.x, seen.y, seen.x + seen.width, seen.y + seen.height) ||
      pageCharts[page.ordinal].some((other) => overlaps(visiblePart(other), seen))
    )
      throw error(source);
    pageCharts[page.ordinal].push(item);
  }
  return pageCharts;
}

/** A chart wider than its cell shows only the part inside the cell. */
function visiblePart({ x, y, width, height, clip }) {
  if (!clip) return { x, y, width, height };
  const left = Math.max(x, clip.x),
    top = Math.max(y, clip.y);
  return {
    x: left,
    y: top,
    width: Math.min(x + width, clip.x + clip.width) - left,
    height: Math.min(y + height, clip.y + clip.height) - top,
  };
}

// The same tolerance as measured inline advances allows shared edges.
function overlaps(a, b) {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1e-7 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1e-7
  );
}

// Select the validator from the settled source. A layer for a different
// family can be internally valid and still have no relation to this chart.
function supportedPrintPrimitives(primitives, isHwp5, display) {
  if (primitives?.state !== 'ready' || primitives.empty_circular) return false;
  if (display?.plots?.length === 2) return supportedPrintCombo(primitives, display);
  if (display?.plots?.length !== 1) return false;
  const kind = display.plots[0]?.kind;
  if (['barChart', 'lineChart', 'pieChart'].includes(kind))
    return supportedPrintBasicChart(primitives, display, isHwp5);

  const plot = printChartPlot(display, primitives);
  return !!plot && supportedPrintFamily(plot.primitives, plot.display, kind);
}

function supportedPrintFamily(primitives, display, kind) {
  if (isLinear3DPrintKind(kind)) return supportedPrintLinear3D(primitives, display);
  if (isSurfacePrintKind(kind)) return supportedPrintSurface(primitives, display);
  if (kind === 'ofPieChart') return supportedPrintOfPie(primitives, display);
  if (kind === 'pie3DChart') return supportedPrintPie3D(primitives, display);
  if (kind === 'stockChart') return supportedPrintStock(primitives, display);
  if (kind === 'bubbleChart') return supportedPrintBubble(primitives, display);
  if (kind === 'radarChart') return supportedPrintRadar(primitives, display);
  // These four validators only check geometry. Bind that geometry to the
  // current resource before checking the family-specific paint constraints.
  if (!['scatterChart', 'bar3DChart', 'doughnutChart', 'areaChart'].includes(kind)) return false;
  if (JSON.stringify(primitives) !== JSON.stringify(chartPlotPrimitives(display))) return false;
  if (kind === 'scatterChart')
    return supportedPrintScatterResource(display) && supportedPrintScatter(primitives);
  if (kind === 'bar3DChart') return supportedPrintBar3D(primitives, display);
  if (!completeSeriesGrid(display, primitives.area_rows ?? primitives.rings)) return false;
  if (kind === 'doughnutChart') return supportedPrintDoughnut(primitives);
  return supportedPrintArea(primitives);
}

function printHwp5ChartSource(content, target, roots, host, cell) {
  const { paragraph, anchorUnit, componentNode, controlNode, frame, owner } = target;
  if (
    target.resource?.state !== 'modern_chart' ||
    !['spec24', 'observed26'].includes(owner?.ole_layout) ||
    (owner.ole_layout === 'observed26' && owner.attributes !== 1) ||
    owner.opaque_tail_bytes !== 0 ||
    owner.control_node !== controlNode ||
    owner.component_node !== componentNode ||
    owner.ole_node !== target.oleNode ||
    roots.count !== 1 ||
    roots.first.controlNode !== controlNode ||
    roots.first.source?.kind_id !== 0x246f6c65 ||
    roots.first.hostParagraph !== paragraph ||
    roots.first.anchorUnit !== anchorUnit ||
    (frame?.geometry?.treat_as_character !== true &&
      !isolatedFloatingHwp5Chart(content, frame, host)) ||
    frame.geometry.width_relative !== 4 ||
    frame.geometry.height_relative !== 2 ||
    frame.has_caption !== false ||
    frame.out_margin?.length !== 4 ||
    !frame.out_margin.every((value) => value === 0)
  )
    throw Error('PrintObjectCoverageUnverified:hwp5ChartTargets');
  return { target, root: roots.first, ...(cell && { cell }) };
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

function hwp5PrintPlacement(target, content, layout, cell) {
  const geometry = target.frame.geometry;
  if (geometry.treat_as_character) return inlinePrintPlacement(target, geometry, layout, cell);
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

function hwpxPrintPlacement({ target, ole, cell, margins }, layout, match) {
  if (match.count !== 1) return null;
  const reservation = match.first;
  if (
    reservation.section !== target.section ||
    reservation.wrapper !== target.wrapper ||
    reservation.oleNode !== ole.oleNode ||
    reservation.paragraph !== target.paragraph ||
    reservation.anchorUnit !== target.anchorUnit ||
    reservation.paintable !== true ||
    reservation.overflow !== undefined ||
    (cell && (reservation.tableNode !== cell.tableNode || reservation.listNode !== cell.listNode))
  )
    return null;
  const { geometry } = ole.source;
  // The page layout found the place of a floating chart among the text and the
  // other objects. Its size still comes from the source.
  if (geometry.treat_as_character === false)
    return reservation.inline === undefined &&
      !cell &&
      reservation.rectangle?.width === hwpUnitPixels(geometry.width) &&
      reservation.rectangle.height === hwpUnitPixels(geometry.height)
      ? reservation
      : null;
  const placement = inlinePrintPlacement(target, geometry, layout, cell, margins);
  // Page layout refuses a chart that leaves its HWPX cell.
  return placement &&
    !placement.clip &&
    placement.pageOrdinal === reservation.pageOrdinal &&
    ['x', 'y', 'width', 'height'].every(
      (key) => placement.rectangle[key] === reservation.rectangle?.[key],
    ) &&
    reservation.inline === true
    ? reservation
    : null;
}

function inlinePrintPlacement(target, geometry, layout, cell, margins = [0, 0, 0, 0]) {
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
  if (
    row.transform !== undefined ||
    row.pageClip !== undefined ||
    row.text?.[target.anchorUnit - row.startUnit] !== '\ufffc'
  )
    return null;
  const [left, right, top, bottom] = margins;
  const width = hwpUnitPixels(geometry.width) + left + right;
  const height = hwpUnitPixels(geometry.height) + top + bottom;
  const at = row.boundaries?.findIndex((boundary) => boundary.unit === target.anchorUnit);
  const advance = row.boundaries?.[at + 1]?.x - row.boundaries?.[at]?.x;
  if (
    !Number.isFinite(advance) ||
    Math.abs(advance - width) > 1e-7 ||
    !Number.isFinite(rowTextHeight(row)) ||
    rowTextHeight(row) < height
  )
    return null;
  const placement = inlinePictureRowPlacement({ picture: target, width, height }, row, index);
  if (placement.state !== 'placed') return null;
  const outer = placement.rectangle;
  const rectangle = {
    x: outer.x + left,
    y: outer.y + top,
    width: outer.width - left - right,
    height: outer.height - top - bottom,
  };
  const inside = cell ? chartCellClip(cell, row, layout.boxes, rectangle) : {};
  return inside && { ...placement, rectangle, ...inside };
}
