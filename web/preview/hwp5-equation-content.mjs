import { sourceDisplayPositions } from './text-offsets.mjs';
import { colorrefCss } from './colorref-css.mjs';
import { attachEquationRendering } from './equation-render-content.mjs';

/** Where the body holds formulas in front of or behind its text. Older engines do not tell. */
function floatingEquationPlaces(editor, section) {
  const places = new Map();
  try {
    for (const { node, width, height, place } of editor.equationBoxes?.(section) ?? [])
      if (place) {
        const { margins, ...rest } = place;
        places.set(node, { node, width, height, margins, place: rest });
      }
  } catch {
    // The formula stays in its line.
  }
  return places;
}

/** Read-only HWP5 source adapter for the shared equation parser and painter.
 * Native physical links own the anchors; display offsets grant no edit rights.
 * A single snapshot per section avoids reparsing a Section for every equation.
 */
export function attachHwp5EquationRendering(editor, content, getContext) {
  const available = editor?.supportsEquationSources?.() === true;
  content.equationAvailable = available;
  content.equationErrors = [];
  const sections = new Map(),
    ambiguous = new Set();
  for (const paragraph of content.paragraphs) {
    paragraph.equations = [];
    delete paragraph.cellPrintEquations;
    delete paragraph.inlinePrintEquationNodes;
    delete paragraph.floatingEquationFrames;
    let rows = sections.get(paragraph.section);
    if (!rows) sections.set(paragraph.section, (rows = new Map()));
    if (rows.has(paragraph.paragraph)) ambiguous.add(paragraph.section);
    rows.set(paragraph.paragraph, paragraph);
  }
  const snapshots = new Map();
  if (available)
    for (const [section, paragraphs] of sections) {
      try {
        if (ambiguous.has(section)) throw Error('AmbiguousHwp5EquationParagraph');
        const sources = editor.equationSnapshot(section, 'version-only');
        const grouped = new Map(),
          seen = new Set(),
          staged = [];
        for (const source of sources) {
          const site = source.site;
          if (seen.has(site.equationNode)) throw Error('AmbiguousHwp5EquationAnchor');
          seen.add(site.equationNode);
          const paragraph = paragraphs.get(site.paragraph);
          if (!paragraph || paragraph.clipped) continue;
          let rows = grouped.get(paragraph);
          if (!rows) grouped.set(paragraph, (rows = []));
          rows.push(source);
        }
        for (const [paragraph, sources] of grouped) {
          const boundaries = sources.flatMap((source) => [
            source.site.currentUnit,
            source.site.currentUnit + 8,
          ]);
          const positions = sourceDisplayPositions(
            boundaries,
            paragraph.sourceOffsets,
            paragraph.text.length,
          );
          for (let index = 0; index < sources.length; index++) {
            const unit = positions[index * 2];
            if (paragraph.text[unit] !== '\ufffc' || positions[index * 2 + 1] !== unit + 1)
              throw Error('Hwp5EquationBindingMismatch');
            staged.push({
              paragraph,
              node: sources[index].site.equationNode,
              paragraphNode: sources[index].site.paragraphNode,
              unit,
            });
          }
        }
        let inlinePrint = new Set();
        try {
          inlinePrint = new Set(editor.equationInlinePrintSources?.(section) ?? []);
        } catch {
          // Older or unverified source metadata does not authorize PDF output.
        }
        let floatingPrint = new Map();
        const places = floatingEquationPlaces(editor, section);
        try {
          floatingPrint = new Map(
            (editor.equationFloatingPrintSources?.(section) ?? []).map((row) => [row.node, row]),
          );
        } catch {
          // Optional print metadata does not affect existing equation preview.
        }
        const cells = new Map();
        if (staged.some(({ paragraph }) => paragraph.tableCell)) {
          try {
            for (const row of editor.equationCellSources?.(section, { includeFrames: true }) ??
              []) {
              if (cells.has(row.node)) throw Error('AmbiguousHwp5EquationCell');
              cells.set(row.node, row);
            }
          } catch {
            // Older readers can display the formula without an editable cell proof.
            cells.clear();
          }
        }
        for (const { paragraph, node, paragraphNode, unit } of staged) {
          paragraph.equations.push({ node, unit });
          if (inlinePrint.has(node)) (paragraph.inlinePrintEquationNodes ??= []).push(node);
          const frame = places.get(node) ?? floatingPrint.get(node);
          if (frame) (paragraph.floatingEquationFrames ??= []).push(frame);
          const cell = cells.get(node);
          if (
            cell &&
            !frame &&
            !inlinePrint.has(node) &&
            cell.paragraphNode === paragraphNode &&
            paragraph.currentReference?.kind === 'original' &&
            paragraph.currentReference.id === String(paragraphNode) &&
            paragraph.tableCell?.tableNode === cell.tableNode &&
            paragraph.tableCell.listNode === cell.listNode
          )
            (paragraph.cellPrintEquations ??= []).push({ ...cell, unit });
        }
        snapshots.set(section, sources);
      } catch (error) {
        content.equationErrors.push({ section, error: error.message });
      }
    }
  const adapter = {
    equationScripts(section) {
      return {
        rows: snapshots.get(section).map((source) => ({
          source: {
            node: source.site.equationNode,
            issue: source.decoding.script === 'exact' ? null : 'InvalidEquationUtf16',
          },
          value: source.script,
        })),
      };
    },
    equationStyles(section) {
      let boxes = new Map();
      try {
        boxes = new Map((editor.equationBoxes?.(section) ?? []).map((row) => [row.node, row]));
      } catch {
        // Without its box an equation is as large as its letters make it.
      }
      return snapshots.get(section).map((source) => {
        const box = boxes.get(source.site.equationNode);
        return {
          node: source.site.equationNode,
          base_unit: String(source.fontSize),
          base_line: String(source.baseline),
          text_color: colorrefCss(source.color),
          // The opaque trailing font record is not inferred from its byte count. Equations are set
          // in this font unless they say otherwise.
          font: 'HYhwpEQ',
          ...(box?.inline_margins ? { inline_margins: box.inline_margins } : {}),
          ...(box?.inline_margins && source.decoding?.version === 'exact'
            ? { empty_version: source.version === '' }
            : {}),
          ...(box?.affect_line_spacing != null
            ? { affect_line_spacing: box.affect_line_spacing }
            : {}),
          source_size: box
            ? {
                width: String(box.width),
                height: String(box.height),
                width_relative_to: 'ABSOLUTE',
                height_relative_to: 'ABSOLUTE',
              }
            : null,
        };
      });
    },
    measureEquation: (...args) => editor.measureEquation(...args),
    layoutEquation: (...args) => editor.layoutEquation(...args),
  };
  return attachEquationRendering(adapter, content, available, getContext, true);
}
