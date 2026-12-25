import { drawingColumnContext } from './drawing-column-context.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { layoutDrawingText } from './drawing-text-layout.mjs';
import { layoutGroupedDrawingText } from './grouped-drawing-text-layout.mjs';
import { inlinePictureIndex } from './picture-inline.mjs';
import { pictureTextMeasure } from './picture-text-measurement.mjs';
import { signedInt32 } from './signed-int32.mjs';

const hostRow = (rows, { section, paragraph, anchorUnit }) =>
  rows.findIndex(
    (row) =>
      row.kind === 'text' &&
      row.section === section &&
      row.paragraph === paragraph &&
      row.startUnit <= anchorUnit &&
      row.endUnit > anchorUnit,
  );

/**
 * Lays out the text of objects that already have a place on a finished page. `placed` pairs an
 * object with its rectangle. Text that cannot be laid out leaves its object in `missing`.
 */
export function layoutPlacedObjectText(content, placed, layout, measure, maxRows = 20000) {
  const rows = [...layout.rows],
    drawings = [],
    missing = new Set();
  // The children of an inline group find their place through the line that holds the group.
  for (const { object, rectangle, pageOrdinal } of placed) {
    if (object.kind !== 'containers' || !rectangle) continue;
    if (object.source?.geometry?.treat_as_character !== true) continue;
    const index = hostRow(rows, object);
    if (index < 0) continue;
    rows[index] = {
      ...rows[index],
      inlineGroupPlacements: [
        ...(rows[index].inlineGroupPlacements ?? []),
        {
          objectNode: object.node,
          section: object.section,
          paragraph: object.paragraph,
          unit: object.anchorUnit,
          pageOrdinal,
          rectangle,
        },
      ],
    };
  }
  const flowRows = rows.slice();
  for (const { object, rectangle, pageOrdinal } of placed) {
    const texts = object.texts ?? [];
    if (!texts.length && object.kind !== 'drawings') continue;
    const shapes = texts.length
      ? texts
      : (content.drawings ?? []).filter(
          (item) => item.section === object.section && item.drawingNode === object.node,
        );
    const host = rows[hostRow(flowRows, object)];
    for (const drawing of shapes) {
      const result =
        host && rectangle
          ? layoutShape(content, drawing, object, { rectangle, pageOrdinal, host }, flowRows, {
              measure,
              maxRows: maxRows - rows.length,
            })
          : null;
      if (!result) {
        if (texts.length) missing.add(object.id);
        continue;
      }
      const layer =
        object.source?.flow.text_wrap === 2
          ? { drawingPaintLayer: 'behind', drawingPaintZOrder: result.zOrder }
          : {};
      rows.push(...result.rows.map((row) => ({ ...row, ...layer })));
      drawings.push({
        section: drawing.section,
        drawingNode: drawing.drawingNode,
        hostParagraph: drawing.hostParagraph,
        anchorUnit: drawing.anchorUnit,
        rectangle: result.rectangle,
        pageOrdinal,
        ...(result.fill ? { fill: result.fill } : {}),
        ...(layer.drawingPaintLayer
          ? { behindTextbox: true, layer: 'behind', zOrder: result.zOrder }
          : {}),
      });
    }
  }
  return {
    missing,
    layout: {
      ...layout,
      rows,
      ...(drawings.length
        ? { placedDrawings: [...(layout.placedDrawings ?? []), ...drawings] }
        : {}),
    },
  };
}

/** The same for one drawing outside of any group, whose place on the line `host` is known. */
export function layoutPlacedShape(content, drawing, place, rows, options) {
  const { section, drawingNode: node, source } = drawing;
  return layoutShape(content, drawing, { section, node, source }, place, rows, options);
}

function layoutShape(content, drawing, object, place, rows, { measure, maxRows }) {
  const columns = drawingColumnContext(drawing, content.paragraphs, content.paragraphFlows),
    fill = drawingFillPlan(content, drawing),
    zOrder = signedInt32(object.source?.flow.z_order);
  if (columns.state !== 'selected' || zOrder === null || maxRows < 1) return null;
  const members = content.paragraphs.filter(
    (row) =>
      row.section === drawing.section && row.drawingText?.drawingNode === drawing.drawingNode,
  );
  const owned = new Set(members.map((row) => row.paragraph));
  const pictures = inlinePictureIndex({
    paragraphs: members,
    pictures: (content.pictures ?? []).filter(
      (picture) => picture.section === drawing.section && owned.has(picture.paragraph),
    ),
  });
  if ([...pictures.values()].some((item) => !item)) return null;
  const options = { maxRows, compactLines: true, overflow: 'extend-last-column' },
    textMeasure = pictureTextMeasure(pictures, [], measure);
  const root = drawing.source.group_context
    ? content.containers.find(
        (item) => item.section === object.section && item.containerNode === object.node,
      )
    : null;
  const text = !members.length
    ? { state: 'placed', rows: [], rectangle: place.rectangle }
    : root
      ? layoutGroupedDrawingText(
          drawing,
          root.source,
          content.paragraphs,
          columns.declaration,
          rows,
          textMeasure,
          options,
        )
      : layoutDrawingText(
          drawing,
          members,
          columns.declaration,
          place.rectangle,
          textMeasure,
          options,
        );
  if (text.state !== 'placed') return null;
  return {
    zOrder,
    fill: fill.state === 'unavailable' ? null : fill,
    rectangle: text.rectangle ?? place.rectangle,
    rows: text.rows.map((row) => ({
      ...row,
      pageOrdinal: place.pageOrdinal,
      referenceBoxes: place.host.referenceBoxes,
      ...(text.overflowed ? { drawingTextOverflow: 'extend-last-column' } : {}),
    })),
  };
}
