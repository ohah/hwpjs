import { hwpxRadialCellFill } from './table-radial-fill.mjs';
import { nestedDashOwners } from './nested-table-dash.mjs';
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
import { hwp5TableBorderPaintIndex } from './hwp5-table-border-plan.mjs';
import { tableBorderStrokeParts } from './table-border-stroke.mjs';
// In the paired horizontal-rule profile the HWPX backSlash describes
// direction only. The binary counterpart has an explicit NONE fifth pen.
// Preserve missing-pen diagnostics for every other direction or contour.
function horizontalRulesOnly(style, direction, fill) {
  const [left, right, top, bottom] = style.edges;
  const profile = style.source_color_profile;
  return (
    direction === 'falling' &&
    style.diagonal === null &&
    profile?.verified === true &&
    profile.encoding === 'colorref24' &&
    profile.id === 'hangul-10.0.0.5060-xml1.2' &&
    style.break_cell_separate_line === '0' &&
    Number.isSafeInteger(style.slash_node) &&
    Number.isSafeInteger(style.back_slash_node) &&
    style.slash_node !== style.back_slash_node &&
    [left, right].every(
      (e) => e?.style === 'NONE' && e.width === '0.1 mm' && e.color === '#000000',
    ) &&
    top?.style === 'SOLID' &&
    bottom?.style === 'SOLID' &&
    bottom.width === '0.12 mm' &&
    ((top.width === '0.7 mm' && fill?.state === 'solid') ||
      (top.width === '0.12 mm' && style.fill_node === null))
  );
}
export function tableBorderPaintPlan(style) {
  return planForCell(style);
}
function planForCell(style, owner) {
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
    fill = selectedFillPlan(selected, projection.project, projection.selectGradient);
    if (fill.state === 'unavailable' && selected.nodes[0]?.raw?.[4] === 'RADIAL')
      fill = hwpxRadialCellFill(style, selected, projection.project) ?? fill;
    if (fill.state === 'unavailable') {
      const image = selectedTableImageFill(selected);
      if (image.state === 'image') fill = image;
      else {
        const composite = opaqueTotalImageOverBase(selected, projection);
        if (composite) fill = composite;
      }
    }
    if (
      !['solid', 'linear_gradient', 'radial_gradient', 'pattern', 'image', 'none'].includes(
        fill.state,
      )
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
  // Missing versioned shape scalars are unknown, including inactive-looking type fields.
  const blankDiagonal =
    style.created_cell_blank_diagonal === true &&
    style.slash === null &&
    style.back_slash === null &&
    style.diagonal === null;
  const direction = blankDiagonal ? 'none' : hwpxDiagonalDirections(style);
  const source = style.diagonal;
  const stroke =
    source?.style === 'NONE' || horizontalRulesOnly(style, direction, fill)
      ? { none: true }
      : hwpxBorderStroke(source);
  diagonal = tableDiagonalPaintPlan(direction, stroke);
  const perimeter =
    owner &&
    direction === 'none' &&
    style.fill_node === null &&
    !fill &&
    style.break_cell_separate_line === '0' &&
    style.edges.every((e) => e?.style === 'DASH' && e.width === '0.1 mm' && e.color === '#000000');
  const strokes = [];
  for (const [index, edge] of style.edges.entries()) {
    if (!edge) return fail();
    if (edge.style === 'NONE') continue;
    const stroke = hwpxBorderStroke(edge, index, perimeter);
    if (!stroke) return fail();
    strokes.push(stroke);
  }
  const plan = {
    ...(strokes.length ? { state: 'strokes', strokes } : { state: 'none' }),
    ...diagonal,
    ...(perimeter ? { perimeter: owner } : {}),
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
  const base = selectedFillPlan(
    { ...single, nodes: baseNodes },
    projection.project,
    projection.selectGradient,
  );
  if (base.state !== (baseNodes.length === 1 ? 'solid' : 'linear_gradient')) return null;
  const image = selectedTableImageFill({ ...single, nodes: nodes.slice(-2) });
  if (image.state !== 'image' || image.mode !== 'TOTAL' || image.tone !== undefined) return null;
  return { ...image, decodeProfile: OPAQUE_TOTAL_JPEG };
}

// Border XML colors are canonical RGB, independent of the fill source profile.
function hwpxBorderStroke(edge, index, perimeter) {
  if (
    !['SOLID', 'DOUBLE_SLIM', 'DASH', 'DOT'].includes(edge?.style) ||
    typeof edge.width !== 'string' ||
    !/^(?:0|[1-9]\d*)(?:\.\d+)? mm$/.test(edge.width) ||
    typeof edge.color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(edge.color)
  )
    return null;
  const width = (Number(edge.width.slice(0, -3)) * 96) / 25.4;
  if (!Number.isFinite(width) || width <= 0) return null;
  const stroke = {
    ...(index === undefined ? {} : { edge: index }),
    width,
    color: edge.color,
    ...(edge.style === 'DOUBLE_SLIM' ? { compound: 'DOUBLE_SLIM' } : {}),
    ...(edge.style === 'DASH' ? { pattern: perimeter ? 'perimeter-dot' : 'dotted' } : {}),
    ...(edge.style === 'DOT' ? { pattern: 'vertical-dot' } : {}),
  };
  return tableBorderStrokeParts(stroke) ? stroke : null;
}
const key = (box) => `${box.section}:${box.tableNode}:${box.listNode}`;
export function tableBorderPaintIndex(content) {
  if (Array.isArray(content.hwp5BorderFillSources))
    return addCreatedCellPaintIndex(hwp5TableBorderPaintIndex(content), content);
  const index = {
    available: Array.isArray(content.tableBorderSources),
    cells: new Map(),
    hasSharedDashes: false,
  };
  const owners = nestedDashOwners(content);
  for (const report of content.tableBorderSources ?? []) {
    if (report.sourceOnly !== true) continue;
    for (const cell of report.cells) {
      const identity = `${report.section}:${cell.table_node}:${cell.list_node}`;
      const style = cell.style_index === null ? null : report.styles[cell.style_index];
      const plan = index.cells.has(identity)
        ? { state: 'unavailable', error: 'AmbiguousTableBorderPaint' }
        : planForCell(style, style?.id === cell.border_fill_id ? owners.get(identity) : null);
      index.cells.set(identity, plan);
      if (plan.strokes?.some((stroke) => stroke.pattern)) index.hasSharedDashes = true;
    }
  }
  return addCreatedCellPaintIndex(index, content);
}
export function tableBorderPlanForBox(index, box) {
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
