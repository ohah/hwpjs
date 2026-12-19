// Only the observed unscaled, paper-relative diagonal. Even cancelling transforms
// are excluded: each stored matrix must be identity before using the raw points.
export function isHwp5PaperDiagonal(content, root, endpoint, style) {
  const s = root.source;
  if (
    s.component_attributes !== 0x000b0000 ||
    s.flags !== 0x146a4000 ||
    s.object_extra_bytes !== 0 ||
    s.outer_margins?.length !== 4 ||
    s.outer_margins.some((n) => n !== 0) ||
    s.component_offset_x !== 0 ||
    s.component_offset_y !== 0 ||
    s.rotation_angle !== 0 ||
    s.matrix_pairs !== 1 ||
    s.component_extra_bytes !== 43 ||
    style.fileVersion !== 0x05010100 ||
    style.border.attributes.raw !== 0xc0000041 ||
    endpoint.extra_bytes !== 2
  )
    return false;
  const same = (row) => row.section === root.section && row.component_node === root.componentNode;
  const components = content.hwp5DrawingComponents?.filter(same);
  const component = components?.[0];
  if (
    components?.length !== 1 ||
    component.owner_node !== root.controlNode ||
    component.second_id !== s.kind_id ||
    component.group_count !== 0 ||
    component.local_version !== 1 ||
    component.rotation_x !== 0 ||
    component.rotation_y !== 0
  )
    return false;
  const matrices = content.hwp5DrawingMatrices?.filter(same);
  if (
    matrices?.length !== 3 ||
    !['translation', 'scale', 'rotation'].every((kind, i) => {
      const m = matrices[i];
      return (
        m?.kind === kind &&
        m.owner_node === root.controlNode &&
        m.pair === (i === 0 ? null : 0) &&
        m.bits?.length === 6 &&
        [1, 0, 0, 0, 1, 0].every(
          (value, j) => m.bits[j]?.[0] === 0 && m.bits[j]?.[1] === (value ? 0x3ff00000 : 0),
        )
      );
    })
  )
    return false;
  return ['width', 'height'].every((dimension, i) => {
    const [a, b] = endpoint.raw_points.map((point) => point[i]);
    return (
      s[dimension] > 0 &&
      s[dimension] === s['current_' + dimension] &&
      s[dimension] === s['original_' + dimension] &&
      Math.min(a, b) === 0 &&
      Math.max(a, b) === s[dimension] &&
      endpoint.points[0][i] === a &&
      endpoint.points[1][i] === b
    );
  });
}
