import { assembleHwp5GroupContent } from './hwp5-group-content-projection.mjs';
import { projectHwp5PolygonRoots } from './hwp5-polygon-content-projection.mjs';
import { isHwp5PolygonKind } from './hwp5-polygon-kind.mjs';

// Preserve the complete group/text/picture inventory; never repartition owned paragraphs.
export function projectHwp5GroupedMixedContent(content) {
  const fail = (error) => ({ state: 'unavailable', error });
  try {
    const roots = content.hwp5Drawings ?? [];
    if (
      !roots.some((row) => row.source?.kind_id === 0x24636f6e) ||
      roots.some(
        ({ source }) =>
          ![0x24636f6e, 0x24726563, 0x24706963].includes(source?.kind_id) &&
          !isHwp5PolygonKind(source?.kind_id),
      )
    )
      return fail('UnsupportedHwp5GroupedMixedRoots');
    if (['hwp5PolygonPointErrors', 'hwp5DrawingStyleErrors'].some((key) => content[key]?.length))
      return fail('IncompleteHwp5GroupedPolygonSources');
    const groups = assembleHwp5GroupContent(content);
    if (groups.state !== 'projected') return groups;
    return projectHwp5PolygonRoots(
      groups.content,
      roots.filter((row) => isHwp5PolygonKind(row.source.kind_id)),
    );
  } catch (error) {
    return fail(error.message);
  }
}
