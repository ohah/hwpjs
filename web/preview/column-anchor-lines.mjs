import { objectCollisionBox } from './object-collision-box.mjs';
import { rowLeft } from './row-geometry.mjs';

// A right-aligned square object in running text leaves the preceding lines
// at their full width. Split only a single unambiguous anchor in its paragraph.
export const columnOwner = ({ section, paragraph }) => `${section}:${paragraph}`;
export function columnAnchorLines(paragraphs, objects) {
  const candidates = new Map();
  for (const object of objects) {
    const key = columnOwner(object);
    candidates.set(key, candidates.has(key) ? null : object);
  }
  const lines = new Map();
  for (const p of paragraphs) {
    if (typeof p?.text !== 'string') continue;
    const key = columnOwner(p),
      object = candidates.get(key);
    if (!object) continue;
    const { anchorUnit, geometry, position, flow } = object;
    const rel = position?.relations;
    // 본문 영역으로 제한하지 않은 그림도 문단 기준으로 놓이면
    // 그 표식이 있는 줄부터 공간을 차지합니다. 표에는 적용하지 않습니다.
    const unrestrictedPicture =
      Number.isSafeInteger(object.pictureNode) &&
      object.pictureNode >= 0 &&
      position?.flags?.[1] === false &&
      position.flags[2] === false &&
      rel?.[1] === 3;
    if (
      flow?.textWrap === 0 &&
      flow.textFlow === 3 &&
      geometry?.treatAsCharacter === false &&
      geometry.verticalOffset === 0 &&
      geometry.horizontalOffset === 0 &&
      object.caption == null &&
      (position?.flags?.[1] === true || unrestrictedPicture) &&
      rel?.[0] === 2 &&
      [2, 3].includes(rel[1]) &&
      rel[2] === 0 &&
      rel[3] === 2 &&
      Number.isSafeInteger(anchorUnit) &&
      anchorUnit > 0 &&
      p.text[anchorUnit] === '\ufffc' &&
      /[^\s\ufffc]/u.test(p.text.slice(0, anchorUnit)) &&
      /[^\s\ufffc]/u.test(p.text.slice(anchorUnit + 1))
    )
      lines.set(key, anchorUnit);
  }
  return lines;
}

// Split before the measured line if the text up to the anchor fits beside
// the picture. Placement still uses the actual anchor, even after reflow.
export function columnPictureBreaks(lines, rows, pictures, reservations) {
  const breaks = new Map(lines);
  const edges = new Map();
  for (const [i, picture] of pictures.entries()) {
    const key = columnOwner(picture);
    if (!lines.has(key)) continue;
    const reservation = reservations[i];
    const box = objectCollisionBox(reservation.rectangle, reservation.flow.outsideMargins);
    if (box && reservation.columnBox && !reservation.fillsColumn)
      edges.set(key, { x: box.x, column: reservation.columnBox });
  }
  for (const row of rows) {
    if (row.kind !== 'text') continue;
    const key = columnOwner(row),
      unit = lines.get(key);
    if (!edges.has(key) || !(row.startUnit <= unit && unit < row.endUnit)) continue;
    const { x, column } = edges.get(key);
    // An already narrowed line can be split by a second object. Preserve
    // the explicit anchor there until both free intervals are known.
    if (Math.abs(rowLeft(row) - column.x) > 1e-8 || Math.abs(row.width - column.width) > 1e-8)
      continue;
    const boundary = row.boundaries?.find((b) => b.unit === unit);
    if (boundary && Number.isFinite(boundary.x) && rowLeft(row) + boundary.x <= x)
      breaks.set(key, row.startUnit);
  }
  return breaks;
}
