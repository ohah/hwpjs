import { inlinePictureIndex } from './picture-inline.mjs';
import { layoutPictureCaption } from './picture-caption-layout.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';

const key = (section, node) => `${section}:${node}`;

/**
 * Pictures that stand on a line together with a caption above or below them. The body is laid
 * out with one box for both, and `complete` puts the caption into that box afterwards. Returns
 * null when no picture is of that kind.
 */
export function captionedPictureFrames(content, measure, maxRows) {
  const captioned = (content.pictures ?? []).filter(
    (picture) =>
      [2, 3].includes(picture.caption?.side) && picture.geometry?.treatAsCharacter === true,
  );
  if (!captioned.length) return null;
  const frames = new Map();
  for (const item of inlinePictureIndex({ ...content, pictures: captioned }).values()) {
    if (!item) continue;
    const caption = layoutPictureCaption(
      item.picture,
      content.paragraphs,
      { x: 0, y: 0, width: item.width, height: item.height },
      measure,
      { maxRows },
    );
    if (caption.state !== 'positioned') continue;
    const top = Math.max(0, -caption.bounds.y),
      height = top + Math.max(item.height, caption.bounds.y + caption.bounds.height);
    frames.set(key(item.picture.section, item.picture.pictureNode), { item, caption, top, height });
  }
  if (!frames.size) return null;
  const captions = new Set();
  const paragraphs = content.paragraphs.filter((row) => {
    if (!row.drawingCaption || !frames.has(key(row.section, row.drawingCaption.drawingNode)))
      return true;
    captions.add(key(row.section, row.paragraph));
    return false;
  });
  const framed = (picture) => {
    const frame = frames.get(key(picture.section, picture.pictureNode));
    return frame ? { ...picture, caption: null, frameHeight: frame.height } : picture;
  };
  return {
    content: {
      ...content,
      paragraphs,
      paragraphFlows: content.paragraphFlows?.filter(
        (flow) => !captions.has(key(flow.section, flow.paragraph)),
      ),
      pictures: content.pictures.map(framed),
    },
    complete(layout) {
      const rows = [...layout.rows],
        added = [];
      for (const { item, caption, top, height } of frames.values()) {
        const { section, paragraph, anchorUnit } = item.picture;
        const index = rows.findIndex(
          (row) =>
            row.kind === 'text' &&
            row.section === section &&
            row.paragraph === paragraph &&
            row.startUnit <= anchorUnit &&
            row.endUnit > anchorUnit,
        );
        const placed =
          index < 0 ? null : inlinePictureRowPlacement({ ...item, height }, rows[index], index);
        if (placed?.state !== 'placed') continue;
        const row = rows[index];
        if (top > 0)
          rows[index] = {
            ...row,
            inlineObjectOffsets: { ...row.inlineObjectOffsets, [anchorUnit]: top },
          };
        added.push(
          ...caption.rows.map((line) => ({
            ...line,
            x: line.x + placed.origin.x,
            y: line.y + placed.origin.y + top,
            pageOrdinal: row.pageOrdinal,
            columnOrdinal: row.columnOrdinal,
            referenceBoxes: row.referenceBoxes,
          })),
        );
      }
      return { ...layout, rows: [...rows, ...added] };
    },
  };
}
