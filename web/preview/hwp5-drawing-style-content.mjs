import { validateHwp5DrawingStyleSources } from '../../js/hwp5-drawing-style-sources.mjs';

// Drawings saved by 5.0.3.0, 5.0.4.0, 5.0.5.0, 5.1.0.1 and 5.1.1.0 end with the opacity, the shadow
// and the instance id. Drawings saved by 5.0.1.7 end with the fill.
export function attachHwp5DrawingStyles(editor, content) {
  content.hwp5DrawingStyles = [];
  content.hwp5DrawingStyleErrors = [];
  if (!editor) return content;
  for (const section of new Set((content.hwp5Drawings ?? []).map((row) => row.section))) {
    try {
      if (content.hwp5DrawingMatrixErrors?.some((row) => row.section === section))
        throw new Error('IncompleteHwp5DrawingMatrices');
      const components = (content.hwp5DrawingMatrices ?? []).filter(
        (row) => row.section === section && row.kind === 'translation',
      );
      const owners = new Map(components.map((row) => [row.component_node, row.owner_node]));
      if (owners.size !== components.length) throw new Error('AmbiguousHwp5DrawingStyleOwner');
      const version = typeof editor.fileVersion === 'function' ? editor.fileVersion() : null;
      const read = (tail) =>
        validateHwp5DrawingStyleSources(
          editor.drawingStyleSources(section, { border: 'observed13', tail }),
        );
      let tail = version >= 0x05000300 ? 'alpha_shadow_metadata' : 'fill_only';
      let rows = read(tail);
      // 5.0.2.4 also occurs with the complete later fields. Require the entire
      // section to agree on the lengths and the second reading to consume them.
      if (version === 0x05000204 && rows.length && rows.every(hasFullTailLength)) {
        const full = read('alpha_shadow_metadata');
        if (
          full.length !== rows.length ||
          full.some(
            (item, i) =>
              item.component_node !== rows[i].component_node ||
              item.owner_node !== rows[i].owner_node ||
              item.fill_flags !== rows[i].fill_flags ||
              !item.fill_known ||
              item.extra_bytes !== 0 ||
              item.metadata?.reserved !== 0,
          )
        )
          throw new Error('Hwp5DrawingStyleProfileMismatch');
        rows = full;
        tail = 'alpha_shadow_metadata';
      }
      for (const row of rows) {
        if (!owners.has(row.component_node) || owners.get(row.component_node) !== row.owner_node)
          throw new Error('Hwp5DrawingStyleOwnerMismatch');
        if (
          tail === 'fill_only'
            ? row.alpha !== null || row.shadow !== null || row.metadata !== null
            : row.fill_known && (row.alpha === null || row.shadow === null || row.metadata === null)
        )
          throw new Error('Hwp5DrawingStyleProfileMismatch');
      }
      // Only the rectangle component and its matching corner record prove a closed border.
      const rectOwners = new Map();
      for (const row of content.hwp5DrawingComponents ?? []) {
        if (row.section !== section) continue;
        const node = row.component_node;
        rectOwners.set(
          node,
          !rectOwners.has(node) && row.kind_id === 0x24726563 ? row.owner_node : null,
        );
      }
      const closed = new Set();
      for (const corner of (content.hwp5DrawingCorners ?? []).filter(
        (row) => row.section === section,
      )) {
        if (rectOwners.has(corner.component_node)) closed.add(corner.component_node);
        if (!rows.some((row) => row.component_node === corner.component_node))
          throw new Error('MissingHwp5RectangleStyle');
      }
      content.hwp5DrawingStyles.push(
        ...rows.map((row) => ({
          ...row,
          section,
          ...(closed.has(row.component_node) &&
            rectOwners.get(row.component_node) === row.owner_node && { closedRectangle: true }),
          fileVersion: version,
          borderLayout: 'observed13',
          tailLayout: tail,
        })),
      );
    } catch (error) {
      content.hwp5DrawingStyleErrors.push({ section, error: error.message });
    }
  }
  return content;
}

function hasFullTailLength(row) {
  return (
    row.fill_known &&
    [0, 1, 4].includes(row.fill_flags) &&
    row.additional_bytes === (row.fill_flags === 4 ? 1 : 0) &&
    row.extra_bytes === (row.fill_flags === 0 ? 22 : 23) &&
    row.alpha === null &&
    row.shadow === null &&
    row.metadata === null
  );
}
