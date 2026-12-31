import { objectCollisionBox } from './object-collision-box.mjs';
import { plainDocumentTextInkHeight } from './document-text-page-fit.mjs';
import { moveLayoutRow } from './layout-world-offset.mjs';
import { projectNoteFlowPictures } from './note-picture-projection.mjs';

// A picture owned by a group stays with the unsplit scene. Every floating
// picture needs its own measured placement before the lines can move.
export function notePicturesBound(pictures, placements = []) {
  const floating = new Map();
  for (const picture of pictures) {
    if (picture.owner?.anchorNode !== picture.pictureNode || picture.caption != null) return false;
    if (picture.geometry?.treatAsCharacter === true) continue;
    if (picture.geometry?.treatAsCharacter !== false || floating.has(picture.pictureNode))
      return false;
    floating.set(picture.pictureNode, picture);
  }
  for (const placement of placements) {
    const source = floating.get(placement.pictureNode);
    if (
      !source ||
      source.section !== placement.section ||
      source.paragraph !== placement.paragraph ||
      source.anchorUnit !== placement.anchorUnit
    )
      return false;
    floating.delete(placement.pictureNode);
  }
  return floating.size === 0;
}

// Split only at cuts which leave the picture, its source marker and every
// line wrapping around it together. The measured gap can be above or below
// the marker, so the marker's own line height does not bound the picture.
export function pictureEndnoteLines(scene, paragraphs) {
  if (
    scene.flowPictures.length !== 1 ||
    scene.placedContainers.length ||
    scene.placedDrawings.length ||
    scene.placedCurves.length ||
    !Number.isFinite(scene.width) ||
    !Number.isFinite(scene.height) ||
    scene.height <= 0
  )
    return null;
  const {
    rows,
    flowPictures: [picture],
  } = scene;
  const box = objectCollisionBox(picture?.rectangle, picture?.flow?.outsideMargins);
  if (
    !box ||
    ![0, 1].includes(picture.flow.textWrap) ||
    picture.flowRectangle ||
    picture.captionRectangle ||
    picture.captionRows ||
    !Number.isSafeInteger(picture.anchorUnit) ||
    picture.anchorUnit < 0 ||
    (picture.hostParagraph !== undefined && picture.hostParagraph !== picture.paragraph)
  )
    return null;
  let anchor = -1,
    bottom = 0;
  for (const [index, row] of rows.entries()) {
    if (
      !paragraphs.has(row.paragraph) ||
      row.section !== picture.section ||
      row.kind !== 'text' ||
      row.transform ||
      row.keepNextHeight ||
      row.inlineGroupPlacements?.length ||
      !Number.isFinite(row.y) ||
      row.y < bottom - 1e-8 ||
      !Number.isFinite(row.height) ||
      row.height <= 0 ||
      !Number.isSafeInteger(row.startUnit) ||
      !Number.isSafeInteger(row.endUnit) ||
      row.startUnit < 0 ||
      row.endUnit < row.startUnit
    )
      return null;
    bottom = row.y + row.height;
    if (
      row.paragraph !== picture.paragraph ||
      picture.anchorUnit < row.startUnit ||
      picture.anchorUnit >= row.endUnit
    )
      continue;
    if (anchor !== -1 || row.text?.[picture.anchorUnit - row.startUnit] !== '\ufffc') return null;
    anchor = index;
  }
  if (anchor === -1 || bottom > scene.height + 1e-8) return null;

  const end = (row) => row.y + row.height;
  let first = anchor,
    last = anchor;
  while (first > 0 && end(rows[first - 1]) > box.y + 1e-8) first--;
  while (last + 1 < rows.length && rows[last + 1].y < box.y + box.height - 1e-8) last++;
  const start = first === 0 ? 0 : end(rows[first - 1]);
  const limit = rows[last + 1]?.y ?? scene.height;
  const pictures = projectNoteFlowPictures([picture], 0, -start, {}, scene);
  if (pictures.state !== 'projected' || box.y < start - 1e-8 || box.y + box.height > limit + 1e-8)
    return null;

  // With top-and-bottom wrapping the body paginator may push the empty
  // anchor below its own picture. In the column the picture already
  // occupies that paragraph. Keep its source unit with the picture.
  const marker = rows[anchor];
  const sharesPicture =
    picture.flow.textWrap === 1 &&
    first === anchor &&
    last === anchor &&
    marker.text === '\ufffc' &&
    marker.startUnit === 0 &&
    marker.endUnit === 1 &&
    marker.boundaries?.length === 2 &&
    marker.boundaries[0]?.x === 0 &&
    marker.boundaries[1]?.x === 0 &&
    marker.height <= box.height &&
    Math.abs(marker.y - box.y - box.height) <= 1e-8 &&
    Math.abs(end(marker) - limit) <= 1e-8;
  const parts = [];
  let cursor = 0;
  for (let i = 0; i < rows.length; i++) {
    const owns = i === first;
    const stop = owns ? last : i;
    if (!owns && Math.abs(rows[i].y - cursor) > 1e-8) return null;
    const next = owns ? limit : end(rows[i]);
    if (next <= cursor) return null;
    const shared = owns && sharesPicture;
    const height = next - cursor - (shared ? marker.height : 0);
    const ink = owns ? null : plainDocumentTextInkHeight(rows[i]);
    parts.push({
      ...scene,
      height,
      ...(ink !== null && ink < height ? { pageFitHeight: ink } : {}),
      rows: rows
        .slice(i, stop + 1)
        .map((row) => moveLayoutRow(row, shared ? -marker.y : -cursor, 0)),
      flowPictures: owns ? pictures.pictures : [],
      endnoteLine: true,
    });
    cursor = next;
    i = stop;
  }
  return Math.abs(cursor - scene.height) <= 1e-8 ? parts : null;
}
