import { validateHwp5AutomaticNumberSources } from '../../js/hwp5-automatic-number-sources.mjs';
import { tableCellOwnerLookup } from './table-cell-owner-index.mjs';
import { sourceDisplayPosition } from './text-offsets.mjs';
import { hwp5NumberFormat } from './number-format.mjs';
import { attachHwp5NoteReferenceDisplay } from './hwp5-note-reference-display.mjs';

function ornament(unit) {
  if (unit >= 0xd800 && unit <= 0xdfff) throw new Error('UnsupportedHwp5NumberOrnament');
  return unit === 0 ? '' : String.fromCharCode(unit);
}
export function hwp5AutomaticNumberDisplay(row, host) {
  validateHwp5AutomaticNumberSources([row]);
  const format = hwp5NumberFormat(row.shape);
  const known =
    row.kind <= 5 &&
    format !== null &&
    (!row.superscript || row.kind === 1) &&
    (row.attributes & ~0x1fff) === 0 &&
    row.extra_bytes === 0;
  return {
    values: { type_known: row.kind <= 5, num: row.number },
    format: {
      type_known: known,
      raw: [
        known ? format : 'UNKNOWN',
        ornament(row.symbol),
        ornament(row.prefix),
        ornament(row.suffix),
      ],
      supscript: row.superscript,
    },
    hwp5PageNumber: known && row.kind === 0 && ['header', 'footer'].includes(host),
  };
}
// Follow unique, section-local owners from a cell or drawing back to
// the repeating area. A stale binding must keep its stored value.
function repeatedNumberHost(content, paragraph, cellOwner) {
  const section = paragraph.section;
  const seen = new Set();
  let current = paragraph;
  while (current && !seen.has(current.paragraph)) {
    const id = current.paragraph;
    seen.add(id);
    const flows = content.currentParagraphFlows.filter(
      (row) => row.section === section && row.paragraph === id,
    );
    if (flows.length !== 1) return;
    const flow = flows[0];
    if (flow.host === 'drawing') {
      if (!Number.isSafeInteger(flow.parent_node) || !Number.isSafeInteger(flow.list_node)) return;
      const drawings = content.hwp5Drawings?.filter(
        (d) => d.section === section && d.componentNode === flow.parent_node,
      );
      if (drawings?.length !== 1) return;
      const [drawing] = drawings;
      const bodies = content.hwp5DrawingBodies?.filter(
        (b) =>
          b.section === section &&
          b.ownerNode === flow.parent_node &&
          b.listNode === flow.list_node,
      );
      if (
        bodies?.length !== 1 ||
        bodies[0].kind !== 'body' ||
        bodies[0].controlNode !== drawing.controlNode ||
        bodies[0].paragraphs?.filter((n) => n === id).length !== 1
      )
        return;
      const hosts = content.paragraphs.filter(
        (p) => p.section === section && p.paragraph === drawing.hostParagraph,
      );
      const parents = content.currentParagraphFlows.filter(
        (f) => f.section === section && f.paragraph === drawing.hostParagraph,
      );
      if (
        hosts.length !== 1 ||
        parents.length !== 1 ||
        hosts[0].text?.[drawing.anchorUnit] !== '\ufffc' ||
        !Number.isSafeInteger(parents[0].source_node) ||
        parents[0].source_node !== drawing.source?.paragraph_node ||
        drawing.anchor?.component_node !== flow.parent_node ||
        drawing.anchor.paragraph !== drawing.hostParagraph ||
        drawing.source.component_node !== flow.parent_node ||
        drawing.source.control_node !== drawing.controlNode ||
        drawing.anchor.control_node !== drawing.controlNode
      )
        return;
      current = hosts[0];
      continue;
    }
    if (flow.host !== 'table_cell') return flow.host;
    const cell = current.tableCell;
    if (!cell || flow.list_node !== cell.listNode) return;
    const tables = content.tables?.filter(
      (t) => t.section === section && t.tableNode === cell.tableNode,
    );
    if (tables?.length !== 1 || !cellOwner(tables[0], cell.listNode, id)) return;
    const owner = tables[0].hostParagraph;
    const rows = content.paragraphs.filter((p) => p.section === section && p.paragraph === owner);
    if (rows.length !== 1) return;
    current = rows[0];
  }
}

export function attachHwp5AutomaticNumbers(editor, content) {
  const cellOwner = tableCellOwnerLookup();
  content.automaticNumberErrors = [];
  for (const paragraph of content.paragraphs) {
    paragraph.automaticNumbers = [];
    paragraph.automaticNumberPrefixes = [];
  }
  if (!editor) return content;
  for (let section = 0; section < editor.sectionCount(); section++) {
    try {
      const rows = validateHwp5AutomaticNumberSources(editor.automaticNumberSources(section)),
        prepared = [];
      for (const row of rows) {
        const paragraph = content.paragraphs.find(
          (p) => p.section === section && p.paragraph === row.paragraph,
        );
        if (!paragraph || paragraph.clipped) throw new Error('Hwp5AutomaticNumberOwnerMismatch');
        const unit = sourceDisplayPosition(
          row.current_unit,
          paragraph.sourceOffsets,
          paragraph.text.length,
        );
        const end = sourceDisplayPosition(
          row.current_unit + 8,
          paragraph.sourceOffsets,
          paragraph.text.length,
        );
        if (end !== unit + 1 || paragraph.text[unit] !== '\ufffc')
          throw new Error('Hwp5AutomaticNumberAnchorMismatch');
        const host = content.currentParagraphFlows.find(
          (flow) => flow.section === section && flow.paragraph === row.paragraph,
        )?.host;
        prepared.push({
          paragraph,
          number: {
            unit,
            numberNode: row.control_node,
            hwp5Source: row,
            source: hwp5AutomaticNumberDisplay(
              row,
              row.kind === 0 && ['drawing', 'table_cell'].includes(host)
                ? repeatedNumberHost(content, paragraph, cellOwner)
                : host,
            ),
          },
        });
      }
      for (const { paragraph, number } of prepared) paragraph.automaticNumbers.push(number);
    } catch (error) {
      content.automaticNumberErrors.push({ section, error: error.message });
    }
  }
  return attachHwp5NoteReferenceDisplay(content);
}
