import { separateHwp5ChartCaptions } from './hwp5-chart-caption-flow.mjs';
import { projectHwp5PolygonRoots } from './hwp5-polygon-content-projection.mjs';
import { hwp5OlePlaceholders } from './hwp5-ole-placeholders.mjs';
import { projectedHwp5ChartRootKeys } from './hwp5-chart-roots.mjs';
import { projectHwp5RectangleContent } from './hwp5-rectangle-content-projection.mjs';
import { projectHwp5GroupContent } from './hwp5-group-content-projection.mjs';
import { projectHwp5MixedRootContent } from './hwp5-mixed-root-content-projection.mjs';
import { projectHwp5GroupedMixedContent } from './hwp5-grouped-mixed-content.mjs';
import { isHwp5PolygonKind } from './hwp5-polygon-kind.mjs';

// Worker and page layout share root selection, not separate format guesses.
export function projectHwp5RootContent(content) {
  const roots = content.hwp5Drawings ?? [];
  const chartKeys = projectedHwp5ChartRootKeys(content);
  if (chartKeys.size) {
    const split = separateHwp5ChartCaptions(content, chartKeys);
    if (split.state !== 'projected') return split;
    const otherRoots = roots.filter((row) => !chartKeys.has(`${row.section}:${row.controlNode}`));
    const projected = projectHwp5RootContent({
      ...split.content,
      hwp5Drawings: otherRoots,
      hwp5ChartTargets: [],
    });
    return projected.state === 'projected'
      ? {
          ...projected,
          ...(split.gaps && { chartCaptionGaps: split.gaps }),
          content: {
            ...projected.content,
            ...(split.gaps && {
              hwp5DrawingBodies: content.hwp5DrawingBodies,
              currentParagraphFlows: content.currentParagraphFlows,
            }),
            hwp5Drawings: roots,
            hwp5ChartTargets: content.hwp5ChartTargets,
          },
        }
      : projected;
  }

  // Mixed drawing text and a cell equation can both need a reserved OLE frame.
  if (
    content.hwp5ChartUnresolved?.length &&
    content.currentParagraphFlows?.some(
      (row) => row.host === 'drawing' || row.host === 'table_cell',
    )
  ) {
    const olePlaceholders = hwp5OlePlaceholders(content);
    if (
      olePlaceholders &&
      (content.currentParagraphFlows.some((row) => row.host === 'drawing') ||
        olePlaceholders.every((o) => o.source.object_type === 'EQUATION'))
    ) {
      const projected = projectHwp5RootContent({
        ...content,
        hwp5Drawings: roots.filter((row) => row.source.kind_id !== 0x246f6c65),
      });
      return projected.state === 'projected'
        ? { ...projected, olePlaceholders, content: { ...projected.content, hwp5Drawings: roots } }
        : projected;
    }
  }

  const ellipseKeys = new Set(
    (content.ellipses ?? []).map(({ section, source }) => `${section}:${source.node}`),
  );
  const otherRoots = roots.filter(
    (row) =>
      row.source.kind_id !== 0x24656c6c || !ellipseKeys.has(`${row.section}:${row.componentNode}`),
  );
  if (otherRoots.length !== roots.length) {
    const projected = projectHwp5RootContent({ ...content, hwp5Drawings: otherRoots });
    return projected.state === 'projected'
      ? { ...projected, content: { ...projected.content, hwp5Drawings: roots } }
      : projected;
  }

  if (!roots.length)
    return content.currentParagraphFlows?.some((row) => row.host === 'drawing')
      ? { state: 'unavailable', error: 'IncompleteHwp5RootSources' }
      : { state: 'projected', content };
  const isLine = (row) => [0x246c696e, 0x24636f6c].includes(row.source?.kind_id);
  const lines = roots.filter(isLine);
  const nonLines = roots.filter((row) => !isLine(row));
  if (
    lines.length &&
    nonLines.length &&
    nonLines.every(
      ({ source }) =>
        [0x24636f6e, 0x24726563, 0x24706963].includes(source?.kind_id) ||
        isHwp5PolygonKind(source?.kind_id),
    )
  ) {
    if (
      (content.hwp5DrawingBodies ?? []).some((body) =>
        lines.some(
          (line) => line.section === body.section && line.controlNode === body.controlNode,
        ),
      )
    )
      return { state: 'unavailable', error: 'UnsupportedHwp5LineTextRoot' };
    const projected = projectHwp5RootContent({ ...content, hwp5Drawings: nonLines });
    return projected.state === 'projected'
      ? { ...projected, content: { ...projected.content, hwp5Drawings: roots } }
      : projected;
  }
  if (
    roots.some((row) => row.source?.kind_id === 0x24636f6e) &&
    roots.some(({ source }) => source?.kind_id !== 0x24636f6e) &&
    roots.every(
      ({ source }) =>
        [0x24636f6e, 0x24726563, 0x24706963].includes(source?.kind_id) ||
        isHwp5PolygonKind(source?.kind_id),
    )
  )
    return projectHwp5GroupedMixedContent(content);
  const polygons = roots.filter((row) => isHwp5PolygonKind(row.source?.kind_id));
  if (polygons.length) {
    const projected = projectHwp5RootContent({
      ...content,
      hwp5Drawings: roots.filter((row) => !isHwp5PolygonKind(row.source?.kind_id)),
    });
    if (projected.state !== 'projected') return projected;
    return projectHwp5PolygonRoots({ ...projected.content, hwp5Drawings: roots }, polygons);
  }
  if (roots.every((row) => row.source?.kind_id === 0x24726563))
    return projectHwp5RectangleContent(content);
  if (roots.every((row) => row.source?.kind_id === 0x24636f6e))
    return projectHwp5GroupContent(content);
  if (roots.every((row) => [0x24726563, 0x24706963].includes(row.source?.kind_id)))
    return projectHwp5MixedRootContent(content);
  return {
    state: content.currentParagraphFlows?.some((row) => row.host === 'drawing')
      ? 'unavailable'
      : 'unhandled',
    error: 'UnsupportedHwp5RectangleRoot',
  };
}
