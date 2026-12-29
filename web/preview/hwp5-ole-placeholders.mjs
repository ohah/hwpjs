import { hwp5ChartAnchorIndex } from './hwp5-chart-anchor.mjs';
import { matchesHwp5OwnerGeometry } from './hwp5-chart-roots.mjs';
import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';

const key = (section, node) => `${section}:${node}`;
const ole = 0x246f6c65;

// Only the common frame is used. Never decode a missing chart as a picture or create an edit target.
export function hwp5OlePlaceholders(content) {
  const roots = (content.hwp5Drawings ?? []).filter((root) => root.source?.kind_id === ole);
  if (!roots.length || content.oles?.length) return null;
  const candidates = new Map(),
    paragraphs = new Map(),
    anchors = new Map();
  for (const { section, owner, resource } of content.hwp5ChartUnresolved ?? []) {
    if (resource?.state !== 'unresolved_ole' || !owner) return null;
    const id = key(section, owner.control_node);
    if (candidates.has(id)) return null;
    candidates.set(id, owner);
  }
  for (const row of content.paragraphs ?? []) {
    const id = key(row.section, row.paragraph);
    if (paragraphs.has(id)) return null;
    paragraphs.set(id, row);
  }
  const frames = [];
  for (const root of roots) {
    const { section, controlNode, componentNode, hostParagraph, anchorUnit, source, anchor } = root;
    const id = key(section, controlNode),
      owner = candidates.get(id);
    const paragraph = key(section, hostParagraph),
      row = paragraphs.get(paragraph);
    if (
      !owner?.geometry ||
      owner.component_node !== componentNode ||
      source.control_node !== controlNode ||
      source.component_node !== componentNode ||
      owner.paragraph_node !== source.paragraph_node ||
      owner.paragraph !== hostParagraph ||
      owner.ole_layout !== 'observed26' ||
      owner.attributes !== 1 ||
      owner.opaque_tail_bytes !== 0 ||
      !owner.ordinal ||
      owner.ole_node <= componentNode ||
      !Number.isSafeInteger(owner.ole_node) ||
      !matchesHwp5OwnerGeometry(source, owner.geometry) ||
      !matchesHwp5OwnerGeometry(owner.geometry, source) ||
      anchor?.control_node !== controlNode ||
      anchor.component_node !== componentNode ||
      anchor.paragraph !== hostParagraph ||
      anchor.current_unit !== owner.current_unit ||
      anchor.source_unit !== owner.source_unit ||
      row?.selectionOwner !== `section:${section}:body` ||
      row.clipped ||
      row.text?.[anchorUnit] !== '\ufffc'
    )
      return null;
    candidates.delete(id);
    try {
      if (!anchors.has(paragraph)) anchors.set(paragraph, hwp5ChartAnchorIndex(row));
      if (anchors.get(paragraph).get(owner.current_unit) !== anchorUnit) return null;
      const frame = hwp5DrawingGeometry(source);
      if (
        frame.geometry.treat_as_character ||
        frame.has_caption ||
        source.rotation_angle !== 0 ||
        frame.geometry.width_relative !== 4 ||
        frame.geometry.height_relative !== 2 ||
        !source.width ||
        !source.height
      )
        return null;
      // The page engine keys root objects by their component, not their child record.
      frames.push({ section, oleNode: componentNode, hostParagraph, anchorUnit, source: frame });
    } catch {
      return null;
    }
  }
  return candidates.size ? null : frames;
}
