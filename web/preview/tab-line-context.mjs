import { lineRoom, paragraphLineGeometry, paragraphMarginPixels } from './paragraph-geometry.mjs';
import { firstLineUnit } from './paragraph-slice.mjs';
/** Same unaligned column frame as ordinary paragraph wrapping. */
export function tabLineContext(
  paragraph,
  width,
  size,
  startUnit,
  // 머리표가 있는 줄은 머리표가 정한 자리에서 시작한다.
  {
    endUnit = (paragraph.textStartUnit ?? 0) + paragraph.text.length,
    naturalX,
    frame = paragraphLineGeometry(
      { ...paragraph.paragraphShape, alignment: 0 },
      width,
      0,
      startUnit === firstLineUnit(paragraph),
    ),
  } = {},
) {
  return {
    x: naturalX ?? frame.x + size,
    rightEdge: frame.x + Math.min(frame.width, lineRoom(frame.width)),
    autoLeftPosition: paragraphMarginPixels(paragraph.paragraphShape?.left),
    endUnit,
  };
}

/**
 * The same for a line beside pictures or tables. `place` says where on the page the letter begins,
 * where the column begins, and the frame of the line in that column.
 */
export function placedTabContext(paragraph, { x, naturalX, originX, frame }) {
  return {
    x: naturalX ?? x - originX,
    rightEdge: frame.x + Math.min(frame.width, lineRoom(frame.width)),
    autoLeftPosition: paragraphMarginPixels(paragraph.paragraphShape?.left),
    endUnit: (paragraph.textStartUnit ?? 0) + paragraph.text.length,
  };
}
