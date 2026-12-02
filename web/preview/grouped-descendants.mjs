import { groupShapeChildren } from './group-shape-children.mjs';

export function groupedDescendants(root, containers) {
  const nodes = new Map();
  for (const container of containers) {
    if (container.section !== root.section) continue;
    if (nodes.has(container.containerNode)) throw Error('AmbiguousGroupContainerBinding');
    nodes.set(container.containerNode, container);
  }
  if (nodes.get(root.containerNode) !== root) throw Error('MissingGroupRootBinding');
  const children = [],
    seen = new Set([root.containerNode]),
    pending = [root];
  while (pending.length) {
    const parent = pending.pop();
    for (const child of groupShapeChildren(parent.source, { allowCaptions: true })) {
      if (child.kind === 'metadata') continue;
      if (seen.has(child.node)) throw Error('RepeatedGroupChild');
      seen.add(child.node);
      children.push({ ...child, parent: parent.containerNode });
      if (child.kind !== 'container') continue;
      const nested = nodes.get(child.node);
      if (
        nested?.source?.group_context?.parent_container !== parent.containerNode ||
        nested.source.group_context.root_anchor !== root.containerNode ||
        nested.hostParagraph !== root.hostParagraph ||
        nested.anchorUnit !== root.anchorUnit
      )
        throw Error('MissingGroupContainerBinding');
      pending.push(nested);
    }
  }
  return children;
}
