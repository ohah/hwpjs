import { hwpUnitPixels } from './hwp-units.mjs';
const zeroMargins = (a) => a?.length === 4 && a.every((v) => v === 0);
const covers = (outer, inner) =>
  outer.x <= inner.x &&
  outer.y <= inner.y &&
  outer.x + outer.width >= inner.x + inner.width &&
  outer.y + outer.height >= inner.y + inner.height;
const overlaps = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// 같은 본문 문단에 용지 기준으로 먼저 놓은 글상자가 뒤 표의 빈 칸 안에 들어간다.
// 줄이 걸친 모든 칸의 원문과 실제 위치를 확인하고 해당 표 한 곳만 충돌 대상에서 뺀다.
export function paperTextboxOverlay(drawing, content, layout, inventory, page) {
  const s = drawing.source,
    g = s?.geometry;
  if (
    !s ||
    s.group_context !== null ||
    s.caption !== null ||
    !Number.isSafeInteger(s.text?.list_node) ||
    s.text.list_node < 0 ||
    g?.treat_as_character !== false ||
    g.width_relative !== 4 ||
    g.height_relative !== 2 ||
    s.position?.relations?.length !== 4 ||
    !s.position.relations.every((v) => v === 0) ||
    s.position.flags?.[1] !== true ||
    s.position.flags?.[2] !== false ||
    s.flow?.text_wrap !== 1 ||
    !zeroMargins(s.flow.outside_margins) ||
    !Number.isSafeInteger(s.flow.z_order) ||
    !page?.paper ||
    !Array.isArray(layout.boxes) ||
    !Array.isArray(layout.paperTableScenes)
  )
    return null;
  const local = inventory.footprints.filter(
    (f) => f.section === drawing.section && f.pageOrdinal === page.ordinal,
  );
  const own = local.filter((f) => f.kind === 'drawing' && f.node === drawing.drawingNode);
  if (own.length !== 1) return null;
  const box = own[0].rectangle;
  const original = [
    page.paper.x + hwpUnitPixels(g.horizontal_offset),
    page.paper.y + hwpUnitPixels(g.vertical_offset),
    hwpUnitPixels(g.width),
    hwpUnitPixels(g.height),
  ];
  if (![box.x, box.y, box.width, box.height].every((v, i) => Math.abs(v - original[i]) < 1e-8))
    return null;
  const blockers = local.filter((f) => f !== own[0] && overlaps(f.rectangle, box));
  if (blockers.length !== 1 || blockers[0].kind !== 'table' || !covers(blockers[0].rectangle, box))
    return null;
  const hit = blockers[0];
  const tables = (content.tables ?? []).filter(
    (t) => t.section === drawing.section && t.tableNode === hit.node,
  );
  if (tables.length !== 1) return null;
  const table = tables[0],
    src = table.sourceGeometry;
  if (
    table.layoutSource ||
    table.parentTableNode != null ||
    table.partial ||
    table.generated ||
    !Array.isArray(table.cells) ||
    !Number.isSafeInteger(table.anchorUnit) ||
    !Number.isSafeInteger(drawing.anchorUnit) ||
    table.hostParagraph !== drawing.hostParagraph ||
    !(table.anchorUnit > drawing.anchorUnit) ||
    !(src?.z_order > s.flow.z_order) ||
    src.geometry?.treat_as_character !== false ||
    src.vertical_relative !== 0 ||
    src.horizontal_relative !== 0 ||
    src.text_wrap !== 1 ||
    src.vertical_alignment !== 0 ||
    src.horizontal_alignment !== 0 ||
    src.flow_with_text !== true ||
    src.allow_overlap !== false ||
    !zeroMargins(src.out_margin)
  )
    return null;
  const scenes = layout.paperTableScenes.filter(
    (t) => t.section === drawing.section && t.tableNode === hit.node,
  );
  if (scenes.length !== 1) return null;
  const cells = layout.boxes
    .filter(
      (b) =>
        b.section === drawing.section &&
        b.pageOrdinal === page.ordinal &&
        b.tableNode === hit.node &&
        overlaps(b, box),
    )
    .sort((a, b) => a.y - b.y);
  let y = box.y;
  for (const [index, b] of cells.entries()) {
    if (
      b.x > box.x ||
      b.x + b.width < box.x + box.width ||
      (index === 0 ? b.y > y : Math.abs(b.y - y) > 1e-8)
    )
      return null;
    const cell = table.cells.find((c) => c.listNode === b.listNode);
    if (cell?.paragraphs?.length !== 1) return null;
    const matches = content.paragraphs.filter(
      (p) => p.section === drawing.section && p.paragraph === cell.paragraphs[0],
    );
    if (
      matches.length !== 1 ||
      matches[0].text !== '' ||
      matches[0].clipped ||
      matches[0].tableCell?.tableNode !== hit.node ||
      matches[0].tableCell.listNode !== b.listNode
    )
      return null;
    y = b.y + b.height;
  }
  return y >= box.y + box.height ? hit : null;
}
