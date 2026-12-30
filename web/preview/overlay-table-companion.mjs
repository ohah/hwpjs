import { hwpUnitPixels } from './hwp-units.mjs';
import { outsideMarginPixels } from './picture-placement.mjs';

function fromParagraph(table) {
  const s = table.sourceGeometry;
  return (
    table.parentTableNode === null &&
    s.geometry.treat_as_character === false &&
    s.flow_with_text === true &&
    s.allow_overlap === true &&
    s.hold_anchor !== true &&
    s.vertical_relative === 2 &&
    s.vertical_alignment === 0 &&
    s.horizontal_relative === 2 &&
    s.geometry.vertical_offset >= 0 &&
    s.geometry.vertical_offset <= 0x7fffffff
  );
}

// A floating table can leave a zero-height row of object marks behind when
// its first cell moves to the next sheet. Only move a wholly off-paper label
// when the source offsets place it inside that table on its actual sheet.
export function followWrappedTable(table, tables, base, host, reference, placed, project) {
  const { paper, paragraph } = reference.referenceBoxes;
  if (
    placed.tablePaintLayer !== 'behind' ||
    !fromParagraph(table) ||
    placed.rectangle.y < paper.y + paper.height ||
    paragraph?.height !== 0 ||
    host?.height !== 0 ||
    host.startUnit !== 0 ||
    !/^\ufffc+$/u.test(host.text)
  )
    return placed;
  const same = (item) =>
    item.section === table.section &&
    item.hostParagraph === table.hostParagraph &&
    item.anchorUnit === host.endUnit;
  const anchor = base.tableAnchors?.find(same);
  if (!anchor) return placed;
  const sibling = tables.find((t) => t.tableNode === anchor.tableNode && same(t));
  if (!sibling || sibling.sourceGeometry.text_wrap !== 0 || !fromParagraph(sibling)) return placed;
  const pageOrdinal = reference.pageOrdinal + 1;
  const page = base.pages.find((p) => p.section === table.section && p.ordinal === pageOrdinal);
  if (page?.columns?.length !== 1) return placed;
  const column = page.columns[0];
  const margins = outsideMarginPixels(sibling.sourceGeometry.out_margin);
  if (!margins) return placed;
  const y = column.y + margins[2] + hwpUnitPixels(sibling.sourceGeometry.geometry.vertical_offset);
  let top = Infinity,
    left = Infinity,
    bottom = -Infinity,
    right = -Infinity;
  for (const box of base.boxes ?? []) {
    if (box.section !== table.section || box.tableNode !== sibling.tableNode) continue;
    if (box.pageOrdinal !== pageOrdinal) return placed;
    left = Math.min(left, box.x);
    right = Math.max(right, box.x + box.width);
    top = Math.min(top, box.y);
    bottom = Math.max(bottom, box.y + box.height);
  }
  if (!(Math.abs(top - y) < 1e-7)) return placed;
  const next = project(
    { paper: page.paper, page: page.page, column, paragraph: { ...column, height: 0 } },
    { pageOrdinal, columnOrdinal: 0 },
  );
  if (next.state !== 'placed') return placed;
  const r = next.rectangle;
  return r.x >= left &&
    r.y >= top &&
    r.x + r.width <= right &&
    r.y + r.height <= bottom &&
    r.y + r.height <= page.page.y + page.page.height
    ? next
    : placed;
}
