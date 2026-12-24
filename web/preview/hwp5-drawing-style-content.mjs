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
      const tail = version >= 0x05000300 ? 'alpha_shadow_metadata' : 'fill_only';
      const rows = validateHwp5DrawingStyleSources(
        editor.drawingStyleSources(section, { border: 'observed13', tail }),
      );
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
      for (const corner of (content.hwp5DrawingCorners ?? []).filter(
        (row) => row.section === section,
      )) {
        if (!rows.some((row) => row.component_node === corner.component_node))
          throw new Error('MissingHwp5RectangleStyle');
      }
      content.hwp5DrawingStyles.push(
        ...rows.map((row) => ({
          ...row,
          section,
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
