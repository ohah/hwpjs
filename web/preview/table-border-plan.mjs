import { hwpxRadialCellFill } from './table-radial-fill.mjs';
import {
  addCreatedCellPaintIndex,
  createdCellPlanForBox,
} from './created-cell-appearance-plan.mjs';
import { hwpxDiagonalDirections } from '../../js/table-diagonal-directions.mjs';
import { tableDiagonalPaintPlan } from './table-diagonal-paint.mjs';
import { tableSemanticFillProjection } from './table-semantic-fill-source.mjs';
import { tableSemanticFaceFill } from './table-semantic-face-fill.mjs';
import { OPAQUE_TOTAL_JPEG, selectedTableImageFill } from './table-image-fill.mjs';
// 원본 선 종류와 단위를 Canvas 정책으로 변환합니다. 미지원 효과는 대체하지 않습니다.
import { selectedFillPlan } from './selected-fill-plan.mjs';
import { hwp5TableBorderPaintIndex, hwp5TableBorderPaintPlan } from './hwp5-table-border-plan.mjs';
import { tableBorderStroke } from './table-border-stroke.mjs';
import { addTableZones } from './table-zones.mjs';
import { bulletPictureNode } from '../../js/bullet-picture.mjs';
export function tableBorderPaintPlan(style) {
  let fill, diagonal;
  const fail = () => ({
    state: 'unavailable',
    error: 'UnsupportedTableBorderPaint',
    ...(fill ? { fill } : {}),
    ...(diagonal?.diagonals?.length ? { diagonals: diagonal.diagonals } : {}),
  });
  if (!style || style.unknown_children !== 0 || style.unknown_attributes !== 0) return fail();
  if (style.fill_node !== null) {
    const report = style.fill_report,
      b = report?.brushes?.[0];
    if (
      report?.brushes?.length !== 1 ||
      !b ||
      typeof b !== 'object' ||
      Array.isArray(b) ||
      b.part_kind !== 'header' ||
      b.section_ordinal !== null ||
      b.element_index !== style.fill_node ||
      b.parent_element_index !== style.node ||
      !Array.isArray(report.nodes) ||
      report.nodes.some(
        (n) => !n || typeof n !== 'object' || Array.isArray(n) || n.brush_index !== 0,
      )
    )
      return fail();
    const selected = { state: 'selected', brush: b, nodes: report.nodes, report };
    const projection = tableSemanticFillProjection(style, selected);
    if (projection.state === 'unavailable') {
      fill = projection;
      return fail();
    }
    // The gray ramp is known band by band. Other radial fills follow the common rule.
    fill =
      hwpxRadialCellFill(selected, projection.project) ??
      selectedFillPlan(selected, projection.project);
    if (fill.state === 'unavailable') {
      const image = selectedTableImageFill(selected);
      if (image.state === 'image') fill = image;
      else {
        const composite = opaqueTotalImageOverBase(selected, projection);
        if (composite) fill = composite;
      }
    }
    if (
      ![
        'solid',
        'linear_gradient',
        'radial_gradient',
        'center_gradient',
        'square_gradient',
        'conical_gradient',
        'pattern',
        'image',
        'none',
      ].includes(fill.state)
    )
      return fail();
    if (fill.state === 'none') fill = undefined;
  }
  if (style.fill_node === null && Object.hasOwn(style, 'semantic_fill_colors')) {
    const projection = tableSemanticFillProjection(style, null);
    if (projection.state === 'unavailable') {
      fill = projection;
      return fail();
    }
  }
  fill = tableSemanticFaceFill(style, fill);
  if (fill?.state === 'unavailable') return fail();
  // 배경 소유권은 테두리 효과와 별개입니다. 효과 거부 시에도 확인된 단색은 보존합니다.
  if (
    !['0', 'false'].includes(style.three_d) ||
    !['0', 'false'].includes(style.shadow) ||
    !Array.isArray(style.edges) ||
    style.edges.length !== 4
  )
    return fail();
  // Hangul omits the pen when it is NONE, and a direction without a pen draws no line.
  const pen = style.diagonal;
  diagonal = tableDiagonalPaintPlan(
    hwpxDiagonalDirections(style),
    pen === null || pen?.style === 'NONE' ? { none: true } : hwpxBorderStroke(pen),
  );
  const strokes = [];
  for (const [index, edge] of style.edges.entries()) {
    if (!edge) return fail();
    if (edge.style === 'NONE') continue;
    const stroke = hwpxBorderStroke(edge, index);
    if (!stroke) return fail();
    strokes.push(stroke);
  }
  const plan = {
    ...(strokes.length ? { state: 'strokes', strokes } : { state: 'none' }),
    ...diagonal,
  };
  return fill ? { ...plan, fill } : plan;
}
// The opaque TOTAL image covers the entire base brush. Qualify both source
// branches before omitting the covered paint.
function opaqueTotalImageOverBase(selected, projection) {
  const { brush, nodes } = selected;
  if (brush.direct_children !== 2 || ![3, 5].includes(nodes.length)) return null;
  const baseNodes = nodes.slice(0, -2);
  const [root] = baseNodes;
  if (root.parent_node_index !== null) return null;
  const single = { ...selected, brush: { ...brush, direct_children: 1 } };
  const base = selectedFillPlan({ ...single, nodes: baseNodes }, projection.project);
  if (base.state !== (baseNodes.length === 1 ? 'solid' : 'linear_gradient')) return null;
  const image = selectedTableImageFill({ ...single, nodes: nodes.slice(-2) });
  if (image.state !== 'image' || image.mode !== 'TOTAL') return null;
  return { ...image, decodeProfile: OPAQUE_TOTAL_JPEG };
}

// Native has resolved the producer's color order and line names (source_color_projection.zig).
function hwpxBorderStroke(edge, index) {
  const width = /^(0|[1-9]\d*)(\.\d+)? mm$/.test(edge?.width) ? Number(edge.width.slice(0, -3)) : 0;
  return tableBorderStroke({ edge: index, line: edge?.style, widthMm: width, color: edge?.color });
}
const key = (box) => `${box.section}:${box.tableNode}:${box.listNode}`;
/** The colour of a table shows in those of its cells that have none. `fillOf` gives that colour. */
function underTableFills(index, content, fillOf) {
  for (const table of content.tables ?? []) {
    const fill = fillOf(table);
    if (fill?.state !== 'solid') continue;
    for (const cell of table.cells ?? []) {
      const key = `${table.section}:${table.tableNode}:${cell.listNode}`,
        plan = index.cells.get(key);
      if (plan && !plan.fill && ['none', 'strokes'].includes(plan.state))
        index.cells.set(key, { ...plan, fill });
    }
  }
  return index;
}

export function tableBorderPaintIndex(content) {
  if (Array.isArray(content.hwp5BorderFillSources)) {
    const styles = new Map(content.hwp5BorderFillSources.map((style) => [style.id, style]));
    const fillOf = ({ layoutSource }) =>
      layoutSource?.border_fill_id && styles.has(layoutSource.border_fill_id)
        ? hwp5TableBorderPaintPlan(styles.get(layoutSource.border_fill_id)).fill
        : null;
    // The binary data of a picture has a number of its own, which the reader of backgrounds knows.
    const zonesOf = ({ layoutSource }) =>
      layoutSource?.zones?.map(([startRow, startColumn, endRow, endColumn, id]) => {
        const plan = styles.has(id) ? hwp5TableBorderPaintPlan(styles.get(id)) : null;
        const node =
          plan?.fill?.state === 'image' ? bulletPictureNode(Number(plan.fill.resourceId)) : null;
        return { startRow, startColumn, endRow, endColumn, node, plan };
      });
    return addCreatedCellPaintIndex(
      underTableFills(
        addTableZones(hwp5TableBorderPaintIndex(content), content, zonesOf),
        content,
        fillOf,
      ),
      content,
    );
  }
  const index = {
    available: Array.isArray(content.tableBorderSources),
    cells: new Map(),
  };
  for (const report of content.tableBorderSources ?? []) {
    if (report.sourceOnly !== true) continue;
    for (const cell of report.cells) {
      const identity = `${report.section}:${cell.table_node}:${cell.list_node}`;
      const style = cell.style_index === null ? null : report.styles[cell.style_index];
      const plan = index.cells.has(identity)
        ? { state: 'unavailable', error: 'AmbiguousTableBorderPaint' }
        : tableBorderPaintPlan(style);
      index.cells.set(identity, plan);
    }
  }
  const fills = new Map();
  const fillOf = ({ section, pagination }) => {
    const id = pagination?.border_fill_id;
    if (!id) return null;
    const key = `${section}:${id}`;
    if (!fills.has(key)) {
      const style = content.tableBorderSources
        ?.find((report) => report.section === section)
        ?.styles.find((row) => row.id === id);
      fills.set(key, style ? tableBorderPaintPlan(style).fill : null);
    }
    return fills.get(key);
  };
  const zonesOf = ({ section, tableNode }) => {
    const report = content.tableBorderSources?.find((row) => row.section === section);
    return report?.zones
      ?.filter((zone) => zone.table_node === tableNode)
      .map((zone) => ({
        startRow: zone.start_row,
        startColumn: zone.start_column,
        endRow: zone.end_row,
        endColumn: zone.end_column,
        node: zone.zone_node,
        plan: tableBorderPaintPlan(report.styles[zone.style_index]),
      }));
  };
  return addCreatedCellPaintIndex(
    underTableFills(addTableZones(index, content, zonesOf), content, fillOf),
    content,
  );
}
export function tableBorderPlanForBox(index, box) {
  if (box.zonePlan) return box.zonePlan;
  if (box.createdCell) return createdCellPlanForBox(index, box);
  if (!index.available) return { state: 'proxy' };
  return (
    index.cells.get(key(box)) ?? { state: 'unavailable', error: 'MissingTableBorderPaintSource' }
  );
}

// A source cell can have many page fragments but exactly one selected fill.
export function tableBackgroundFillForSource(index, section, listNode) {
  let selected = null;
  for (const [identity, plan] of index.cells) {
    const [ownerSection, , ownerList] = identity.split(':').map(Number);
    if (ownerSection !== section || ownerList !== listNode) continue;
    if (plan.fill?.state !== 'image') throw new Error('MissingTableBackgroundFillSource');
    if (selected && JSON.stringify(selected) !== JSON.stringify(plan.fill))
      throw new Error('AmbiguousTableBackgroundFillSource');
    selected = plan.fill;
  }
  if (!selected) throw new Error('MissingTableBackgroundFillSource');
  return selected;
}
