import { projectHwp5GroupGeometry } from './hwp5-group-geometry-projection.mjs';

// A nested picture's local matrix contains a scale/rotation pair for each
// enclosing group and one for the picture. The root supplies the page anchor.
function supportsNestedPicture(containers, binding) {
  const parents = new Map(
    containers.filter((c) => c.section === binding.section).map((c) => [c.containerNode, c.source]),
  );
  let child = binding.component;
  let depth = child.group_count;
  if (depth < 2 || child.matrix_pairs !== depth + 1) return false;
  while (depth > 0) {
    const parent = parents.get(child.owner_node);
    if (!parent) return false;
    depth--;
    child = parent.component;
    if (child.group_count !== depth || child.matrix_pairs !== depth + 1) return false;
    if (depth === 0)
      return parent.group_context === null && child.component_node === binding.rootAnchor;
    if (
      parent.group_context?.depth !== depth ||
      parent.group_context.root_anchor !== binding.rootAnchor
    )
      return false;
  }
  return false;
}

export function hwp5PictureGeometryOwner(content, item) {
  const roots = (content.hwp5Drawings ?? []).filter(
    (row) => row.section === item.section && row.componentNode === item.pictureNode,
  );
  if (roots.length === 1) {
    const root = roots[0];
    if (root.source.kind_id !== 0x24706963 || root.controlNode !== item.source.owner_node)
      throw new Error('Hwp5PictureGeometryOwnerMismatch');
    return {
      root,
      grouped: false,
      anchorNode: item.pictureNode,
      attributes: root.source.component_attributes,
      angle: root.source.rotation_angle,
    };
  }
  if (roots.length) throw new Error('AmbiguousHwp5PictureGeometryOwner');
  const groups = projectHwp5GroupGeometry(content);
  if (groups.state !== 'projected') throw new Error(groups.error);
  const bindings = groups.pictureBindings.filter(
    (row) => row.section === item.section && row.pictureNode === item.pictureNode,
  );
  if (bindings.length !== 1) throw new Error('MissingHwp5GroupedPictureBinding');
  const binding = bindings[0];
  if (binding.parentContainer !== item.source.owner_node)
    throw new Error('Hwp5PictureGeometryOwnerMismatch');
  const nested = binding.parentContainer !== binding.rootAnchor;
  if (nested && !supportsNestedPicture(groups.containers, binding))
    throw new Error('UnsupportedNestedHwp5Picture');
  const anchors = content.hwp5Drawings.filter(
    (row) => row.section === item.section && row.componentNode === binding.rootAnchor,
  );
  if (anchors.length !== 1) throw new Error('MissingHwp5GroupRootAnchor');
  return {
    root: anchors[0],
    grouped: true,
    nested,
    anchorNode: binding.rootAnchor,
    attributes: binding.component.attributes,
    angle: binding.component.rotation_angle,
  };
}
