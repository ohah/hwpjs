import { projectFloatingGroupCaption } from './floating-group-caption-projection.mjs';

function union(a, b) {
  if (!a) return b;
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

// Nested containers have no independent page frame. Their caption uses the
// bounds of their placed descendants, including captions of deeper groups.
export function projectNestedGroupCaptions(
  root,
  descendants,
  containers,
  placement,
  members,
  paragraphs,
  measure,
  maxRows,
) {
  const bounds = new Map(members.map(({ node, rectangle }) => [node, rectangle]));
  const captions = [],
    rows = [];
  for (let i = descendants.length - 1; i >= 0; i--) {
    const child = descendants[i];
    if (child.kind === 'caption') continue;
    let rectangle = bounds.get(child.node);
    if (child.kind === 'container') {
      const owner = containers.find(
        (c) => c.section === root.section && c.containerNode === child.node,
      );
      if (owner?.source.has_caption === true) {
        if (!rectangle || maxRows <= rows.length)
          return { state: 'unavailable', error: 'MissingNestedGroupCaptionFrame' };
        const caption = projectFloatingGroupCaption(
          owner,
          { ...placement, rootNode: root.containerNode, containerNode: child.node, rectangle },
          paragraphs,
          measure,
          { maxRows: maxRows - rows.length },
        );
        if (caption.state !== 'positioned') return caption;
        rows.push(...caption.rows);
        captions.push({
          section: root.section,
          containerNode: child.node,
          captionNode: owner.source.caption.caption_node,
          listNode: owner.source.caption.list_node,
          pageOrdinal: placement.pageOrdinal,
          rectangle: caption.bounds,
        });
        rectangle = union(rectangle, caption.bounds);
      }
    }
    if (rectangle) bounds.set(child.parent, union(bounds.get(child.parent), rectangle));
  }
  return { state: 'positioned', captions, rows };
}
