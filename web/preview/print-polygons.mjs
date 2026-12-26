import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { validDrawingFill } from './drawing-fill-validation.mjs';
import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { drawingShadowSupported } from './drawing-shadow-policy.mjs';
import { drawingSolidFill } from './drawing-solid-fill.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { isHwp5PolygonKind } from './hwp5-polygon-kind.mjs';
import { printDrawingKey } from './print-page-scene.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';

export function printPolygonSources(content) {
  const rows = content.polygons ?? [];
  if (
    !Array.isArray(rows) ||
    content.polygonSourceErrors?.length ||
    content.hwp5PolygonPointErrors?.length
  )
    throw Error('PrintObjectCoverageUnverified:polygons');
  const expected = new Map();
  if (!rows.length) return expected;
  const h5 = content.format === 'hwp5';
  const query = createDrawingSelectionObservationQuery(content);
  const flows = createProjectionPairIndex(
    (h5 ? content.currentParagraphFlows : content.paragraphFlows) ?? [],
    'section',
    'paragraph',
  );
  const roots = createProjectionPairIndex(content.hwp5Drawings ?? [], 'section', 'componentNode');
  for (const row of rows) {
    const { section, drawingNode, source } = row;
    const key = printDrawingKey(row);
    const observed = query.get(section, drawingNode);
    const flow = flows.find(section, row.hostParagraph);
    const root = roots.find(section, drawingNode);
    const wrap = source?.flow?.text_wrap;
    const points = drawingOutlinePoints(source, { x: 0, y: 0 });
    if (
      expected.has(key) ||
      observed?.row !== row ||
      !observed.activationSafe ||
      flow.count !== 1 ||
      flow.first.host !== 'body' ||
      flow.first.top_level !== true ||
      source.group_context !== null ||
      source.text != null ||
      source.caption != null ||
      source.geometry?.treat_as_character !== false ||
      !drawingShadowSupported(source.paint) ||
      source.stroke?.width <= 0 ||
      typeof source.polygon_closed !== 'boolean' ||
      !points ||
      points.length < 3 ||
      !points.some(([x, y], index) => index > 0 && (x !== points[0][0] || y !== points[0][1])) ||
      (h5
        ? ![2, 3].includes(wrap) ||
          root.count !== 1 ||
          !isHwp5PolygonKind(root.first.source?.kind_id) ||
          root.first.controlNode !== row.controlNode ||
          root.first.hostParagraph !== row.hostParagraph ||
          root.first.anchorUnit !== row.anchorUnit ||
          source.polygon_tail?.extra_bytes !== 0
        : wrap !== 3 || source.polygon_line_cap !== 'butt')
    )
      throw Error('PrintObjectCoverageUnverified:polygons');
    const fill = h5 ? drawingFillPlan(content, row) : drawingSolidFill(content, row);
    if (
      (h5 && ![0, 1].includes(row.hwp5Style?.fill_flags)) ||
      (fill.state !== 'none' &&
        (!source.polygon_closed || !validDrawingFill(fill) || fill.state !== 'solid'))
    )
      throw Error('PrintObjectCoverageUnverified:polygons');
    expected.set(key, { row, fill, outline: true, layer: wrap === 2 ? 'behind' : 'front' });
  }
  return expected;
}

export function indexPrintPolygons(pages, expected, layers) {
  const scenes = pages.map(() => ({ behind: [], front: [] }));
  const pending = new Map(expected);
  for (const layer of ['behind', 'front'])
    for (const item of layers[layer]) {
      const key = printDrawingKey(item.drawing);
      const owner = pending.get(key);
      const sheet = pages[item.pageOrdinal];
      const source = item.drawing.source;
      const points = drawingOutlinePoints(source, item.origin);
      if (
        !owner ||
        owner.row !== item.drawing ||
        owner.layer !== layer ||
        sheet?.ordinal !== item.pageOrdinal ||
        sheet.section !== item.drawing.section ||
        !points ||
        item.fill?.state !== owner.fill.state ||
        item.fill.color !== owner.fill.color
      )
        throw Error(`PrintPolygonPaintIncomplete:${key}`);
      // Canvas miterLimit is ten. The conservative envelope includes acute joins.
      const pad = 10 * hwpUnitPixels(source.stroke.width);
      if (
        points.some(
          ([x, y]) =>
            x - pad < sheet.x ||
            y - pad < sheet.y ||
            x + pad > sheet.x + sheet.width ||
            y + pad > sheet.y + sheet.height,
        )
      )
        throw Error(`PrintPolygonOutsidePaper:${key}`);
      scenes[item.pageOrdinal][layer].push(item);
      pending.delete(key);
    }
  if (pending.size) throw Error(`PrintPolygonPaintIncomplete:${pending.keys().next().value}`);
  return scenes;
}
