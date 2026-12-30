import { cellOverlayPosition } from './hwp5-cell-overlays.mjs';
import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { sourceDisplayPosition } from './text-offsets.mjs';

// Source-proven nonreserving lines remain protected anchors even when paint is
// unavailable. This does not interpret component transforms or invent strokes.
export function withHwp5LineOverlayAnchors(content) {
  if (
    !content ||
    [
      content.hwp5Drawings ?? [],
      content.tables ?? [],
      content.pictures ?? [],
      content.paragraphs,
      content.hwp5DrawingBodies ?? [],
      content.floatingDrawingAnchors ?? [],
    ].some(
      (rows) =>
        !Array.isArray(rows) ||
        Array.from(rows).some((row) => !row || typeof row !== 'object' || Array.isArray(row)),
    )
  )
    throw new Error('InvalidHwp5TableLineSources');
  const anchors = [];
  const hosts = new Set();
  for (const table of content.tables ?? []) {
    if (table.sourceGeometry?.geometry?.treat_as_character === true)
      hosts.add(`${table.section}:${table.hostParagraph}`);
  }
  for (const picture of content.pictures ?? []) {
    if (picture.geometry?.treatAsCharacter === true && !picture.caption)
      hosts.add(`${picture.section}:${picture.paragraph}`);
  }
  for (const line of content.hwp5Drawings ?? []) {
    if (
      ![0x246c696e, 0x24636f6c].includes(line.source?.kind_id) ||
      !hosts.has(`${line.section}:${line.hostParagraph}`)
    )
      continue;
    const source = hwp5DrawingGeometry(line.source);
    // A line treated as a character takes its place in the text itself.
    if (source.geometry.treat_as_character) continue;
    if (source.affect_line_spacing || source.has_caption || ![2, 3].includes(source.text_wrap))
      throw new Error('UnsupportedHwp5TableLineAnchor');
    const owners = content.paragraphs.filter(
      (p) => p.section === line.section && p.paragraph === line.hostParagraph,
    );
    const cellLine =
      owners[0]?.tableCell &&
      cellOverlayPosition(source) &&
      !content.lineErrors?.length &&
      content.lines?.filter(
        (l) =>
          l.section === line.section &&
          l.anchorNode === line.componentNode &&
          l.paragraph === line.hostParagraph &&
          l.anchorUnit === line.anchorUnit &&
          !l.groupContext &&
          l.state === 'located' &&
          !l.placementError,
      ).length === 1;
    if (
      owners.length !== 1 ||
      owners[0].clipped ||
      (owners[0].tableCell && !cellLine) ||
      owners[0].drawingText ||
      owners[0].text?.[line.anchorUnit] !== '\ufffc' ||
      !Number.isSafeInteger(line.anchorUnit) ||
      line.anchorUnit < 0 ||
      line.source.component_node !== line.componentNode ||
      line.source.control_node !== line.controlNode ||
      line.anchor?.control_node !== line.controlNode ||
      line.anchor.component_node !== line.componentNode ||
      line.anchor.paragraph !== line.hostParagraph ||
      sourceDisplayPosition(
        line.anchor.current_unit,
        owners[0].sourceOffsets,
        owners[0].text.length,
      ) !== line.anchorUnit ||
      sourceDisplayPosition(
        line.anchor.current_unit + 8,
        owners[0].sourceOffsets,
        owners[0].text.length,
      ) !==
        line.anchorUnit + 1 ||
      (content.hwp5DrawingBodies ?? []).some(
        (body) => body.section === line.section && body.controlNode === line.controlNode,
      )
    )
      throw new Error('InvalidHwp5TableLineOwner');
    anchors.push({
      section: line.section,
      paragraph: line.hostParagraph,
      anchorUnit: line.anchorUnit,
      node: line.componentNode,
      ...(cellLine && { cellLine: true }),
    });
  }
  if (!anchors.length) return content;
  const combined = [...(content.floatingDrawingAnchors ?? []), ...anchors],
    sites = new Set(),
    nodes = new Set();
  for (const anchor of combined) {
    const site = `${anchor.section}:${anchor.paragraph}:${anchor.anchorUnit}`,
      node = `${anchor.section}:${anchor.node}`;
    if (sites.has(site) || nodes.has(node)) throw new Error('AmbiguousHwp5TableLineAnchor');
    sites.add(site);
    nodes.add(node);
  }
  return { ...content, floatingDrawingAnchors: combined };
}

// Table flow may ignore a line only when its own protected, zero-advance
// anchor is on the same body paragraph as the inline table.
export function hasOnlyHwp5TableLineOverlays(content) {
  if (content.format !== 'hwp5' || content.lineErrors?.length) return false;
  const hosts = new Set(
    content.tables
      .filter(
        (t) => t.parentTableNode == null && t.sourceGeometry?.geometry?.treat_as_character === true,
      )
      .map((t) => `${t.section}:${t.hostParagraph}`),
  );
  const anchors = new Map();
  for (const a of content.floatingDrawingAnchors ?? []) {
    const key = `${a.section}:${a.node}`;
    if (anchors.has(key)) return false;
    anchors.set(key, a);
  }
  return content.lines.every((line) => {
    const { section, anchorNode, paragraph, anchorUnit, placement } = line;
    const key = `${section}:${anchorNode}`;
    const anchor = anchors.get(key);
    return (
      anchor &&
      anchors.delete(key) &&
      hosts.has(`${section}:${paragraph}`) &&
      anchor.paragraph === paragraph &&
      anchor.anchorUnit === anchorUnit &&
      !line.groupContext &&
      ['located', 'reference_located'].includes(line.state) &&
      !line.placementError &&
      placement?.geometry?.treatAsCharacter === false &&
      placement.flow?.textWrap === 3 &&
      placement.position?.relations?.length === 4 &&
      placement.position.relations.every((value) => value === 0) &&
      placement.position.flags?.[0] === false &&
      placement.position.flags[1] === false
    );
  });
}
