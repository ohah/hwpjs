import { chartPageHost } from './chart-cell-placement.mjs';
import { hasOleSourceFrame } from '../../js/ole-source-frame.mjs';
import { chartDisplayMatchesOle } from './chart-source-frame.mjs';
import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';
import { chartInlineItem } from './chart-inline.mjs';

// Select the chart branch only with one native-owned alternative and renderable data.
export function selectChartPageSources(content, read) {
  const fail = (error, detail = {}) => ({ state: 'unavailable', error, ...detail });
  if (
    typeof read !== 'function' ||
    content?.chartDisplayAvailable !== true ||
    !Array.isArray(content.oles) ||
    !content.oles.length ||
    !Array.isArray(content.chartTargets) ||
    !Array.isArray(content.paragraphs) ||
    !Array.isArray(content.paragraphFlows)
  )
    return fail('UnsupportedOlePageContent');
  if (
    [content.chartTargets, content.paragraphs, content.paragraphFlows].some((rows) =>
      rows.some((row) => !row || typeof row !== 'object'),
    )
  )
    return fail('AmbiguousChartPageOwner');
  const grids = new Map();
  const selected = [],
    wrappers = new Set(),
    anchors = new Set();
  for (const ole of content.oles) {
    if (
      !ole ||
      ole.state !== 'located' ||
      ole.error ||
      ole.sourceError ||
      ole.representation !== 'chart-alternative' ||
      !Number.isSafeInteger(ole.chartWrapper) ||
      ole.chartWrapper < 0 ||
      !hasOleSourceFrame(ole.source)
    )
      return fail('UnsupportedOlePageContent');
    const targets = content.chartTargets.filter(
      (t) =>
        !t.error_name &&
        t.section === ole.section &&
        t.wrapper === ole.chartWrapper &&
        t.paragraph === ole.paragraph &&
        t.anchorUnit === ole.anchorUnit,
    );
    const owners = content.paragraphs.filter(
      (p) => p.section === ole.section && p.paragraph === ole.paragraph,
    );
    const flows = content.paragraphFlows.filter(
      (f) => f.section === ole.section && f.paragraph === ole.paragraph,
    );
    if (
      targets.length !== 1 ||
      owners.length !== 1 ||
      owners[0].clipped ||
      owners[0].text?.[ole.anchorUnit] !== '\ufffc' ||
      flows.length !== 1
    )
      return fail('AmbiguousChartPageOwner');
    const host = chartPageHost(content, owners[0], flows[0], ole, grids);
    if (!host) return fail('AmbiguousChartPageOwner');
    const key = `${ole.section}:${ole.chartWrapper}`,
      anchor = `${ole.section}:${ole.paragraph}:${ole.anchorUnit}`;
    if (wrappers.has(key) || anchors.has(anchor)) return fail('AmbiguousChartPageOwner');
    wrappers.add(key);
    anchors.add(anchor);
    const resource = read(ole.section, ole.chartWrapper);
    if (resource?.error) return fail('UnavailableChartPageSource');
    if (!resource?.value)
      return fail(resource?.error ? 'UnavailableChartPageSource' : 'PendingChartPageSource');
    const display = resource.value,
      source = ole.source;
    if (!chartDisplayMatchesOle(display, ole)) return fail('ChartOleGeometryMismatch');
    if (![true, false].includes(source.geometry?.treat_as_character))
      return fail('UnsupportedInlineChartPage');
    const inlineItem = source.geometry.treat_as_character
      ? chartInlineItem(targets[0], display)
      : null;
    if (
      source.geometry.treat_as_character &&
      (!inlineItem ||
        !Array.isArray(source.flow?.outside_margins) ||
        source.flow.outside_margins.length !== 4 ||
        source.flow.outside_margins.some((value) => value !== 0))
    )
      return fail('UnsupportedInlineChartPage');
    if (!Array.isArray(display.plots)) return fail('UnavailableChartPageSource');
    const primitives = chartPreviewPrimitives(display);
    if (primitives.state !== 'ready')
      return fail('UnsupportedChartPagePaint', { sourceError: primitives.reason });
    selected.push({
      ...ole,
      node: ole.oleNode,
      wrapper: ole.chartWrapper,
      primitives,
      inlineItem,
      cell: host.cell,
    });
  }
  if (content.chartTargets.length !== selected.length) return fail('IncompleteChartPageSources');
  return { state: 'selected', charts: selected };
}
