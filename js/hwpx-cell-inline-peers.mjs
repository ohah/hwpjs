import { chartPreviewOwners } from './chart-preview-owners.mjs';

const extent = (v) => Number.isInteger(v) && v > 0 && v <= 0x7fffffff;

// Count an OOXML chart and its alternative as one physical inline object.
// The Native writer rechecks the actual source XML and the packaged bytes.
function add(nodes, line, at, node, last, geometry) {
  if (
    !Number.isSafeInteger(at) ||
    line.row.text[at] !== '\ufffc' ||
    line.anchors.has(at) ||
    line.peers?.has(at) ||
    !Number.isSafeInteger(node) ||
    node < 0 ||
    !Number.isSafeInteger(last) ||
    last < node ||
    nodes.has(node) ||
    nodes.has(last) ||
    !extent(geometry?.width) ||
    !extent(geometry.height)
  )
    return false;
  nodes.add(node);
  nodes.add(last);
  (line.peers ??= new Map()).set(at, { node, last, geometry });
  return true;
}

function equations(nodes, line, ref) {
  const { row } = line;
  const anchors = row.equations ?? [];
  const cells = row.cellPrintEquations ?? [];
  const paints = row.equationPaint ?? [];
  if (anchors.length !== cells.length || anchors.length !== paints.length) return false;
  for (const [i, { node, unit }] of anchors.entries()) {
    const proof = cells[i],
      paint = paints[i],
      style = paint.sourceStyle;
    const size = style?.source_size;
    if (
      proof.node !== node ||
      proof.unit !== unit ||
      proof.listNode !== ref.listNode ||
      proof.tableNode !== ref.tableNode ||
      paint.node !== node ||
      paint.unit !== unit ||
      style?.node !== node ||
      style.line_mode !== 'CHAR' ||
      style.size_error ||
      size?.width_relative_to !== 'ABSOLUTE' ||
      size.height_relative_to !== 'ABSOLUTE' ||
      size.node !== node + 1 ||
      size.protect !== '0' ||
      size.other_attributes !== 0 ||
      size.direct_children !== 0 ||
      typeof size.width !== 'string' ||
      typeof size.height !== 'string' ||
      !/^\d+$/.test(size.width) ||
      !/^\d+$/.test(size.height) ||
      !add(nodes, line, unit, node, node, {
        width: Number(size.width),
        height: Number(size.height),
      })
    )
      return false;
  }
  return true;
}

export function addHwpxInlinePeers(content, host, rows, nodes) {
  const { section, tableCell: ref } = host;
  const targets = (content.chartTargets ?? []).filter(
    (t) => t.section === section && rows.has(t.paragraph),
  );
  if (
    !targets.length &&
    ![...rows.values()].some(({ row }) => row.equations?.length || row.cellPrintEquations?.length)
  )
    return true;
  const tables = content.tables?.filter(
    (t) => t.section === section && t.tableNode === ref?.tableNode,
  );
  const cells = tables?.[0]?.cells?.filter((c) => c.listNode === ref?.listNode);
  if (!ref || tables?.length !== 1 || cells?.length !== 1 || cells[0].sourceLineWrap !== 0)
    return false;
  for (const line of rows.values()) {
    const row = line.row;
    if (
      row.clipped ||
      row.tableCell?.listNode !== ref.listNode ||
      row.tableCell.tableNode !== ref.tableNode ||
      !equations(nodes, line, ref)
    )
      return false;
  }
  if (!targets.length) return true;
  const alternatives = chartPreviewOwners(content);
  for (const t of targets) {
    const alt = alternatives.get(section + ':' + t.wrapper);
    const g = alt?.source?.geometry,
      margins = alt?.source?.flow?.outside_margins;
    if (
      t.error_name ||
      !alt ||
      alt.oleNode <= t.wrapper ||
      alt.source?.transform_identity !== true ||
      alt.source?.flow?.text_wrap !== 0 ||
      g?.treat_as_character !== true ||
      g.width_relative !== 4 ||
      g.height_relative !== 2 ||
      g.horizontal_offset !== 0 ||
      g.vertical_offset !== 0 ||
      !Array.isArray(margins) ||
      margins.length !== 4 ||
      margins.some((v) => v !== 0) ||
      !add(nodes, rows.get(t.paragraph), t.anchorUnit, t.wrapper, alt.oleNode, g)
    )
      return false;
  }
  return true;
}
