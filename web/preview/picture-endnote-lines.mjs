import { objectCollisionBox } from './object-collision-box.mjs';
import { plainDocumentTextInkHeight } from './document-text-page-fit.mjs';
import { moveLayoutRow } from './layout-world-offset.mjs';
import { projectNoteFlowPictures } from './note-picture-projection.mjs';

// Called after groupedLayoutCoverage has accounted for the descendants.
// The painted picture must move with one inline group, within its frame.
function pictureInGroup(picture, groups) {
  const owner = picture.owner;
  if (!owner || !groups || picture.paragraph !== owner.paragraph) return false;
  const roots = groups.containers.filter(
    (root) => root.section === picture.section && root.containerNode === owner.anchorNode,
  );
  const layers = groups.layers.filter((layer) => layer.picture === picture);
  if (roots.length !== 1 || layers.length !== 1) return false;
  const [root] = roots;
  if (root.paragraph !== owner.paragraph || root.unit !== owner.anchorUnit) return false;
  const frame = root.outerRectangle;
  const bounds = layers[0].visualBounds;
  // Rendering transforms retain fractions of a HWPUNIT. Compare edges
  // relative to the container, in the integer units used by its source.
  for (const [axis, size] of [
    ['x', 'width'],
    ['y', 'height'],
  ]) {
    const extent = frame?.[size],
      span = bounds?.[size],
      start = bounds?.[axis] - frame?.[axis];
    if (
      ![extent, span, start].every(Number.isFinite) ||
      extent <= 0 ||
      span <= 0 ||
      Math.round(start * 75) < 0 ||
      Math.round((start + span - extent) * 75) > 0
    )
      return false;
  }
  return true;
}

// Every floating picture needs its own measured placement before the lines can move.
export function notePicturesBound(pictures, placements = [], groups) {
  const floating = new Map();
  for (const picture of pictures) {
    if (picture.caption != null) return false;
    if (picture.owner?.anchorNode !== picture.pictureNode) {
      if (!pictureInGroup(picture, groups)) return false;
      continue;
    }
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
  const singleMarker =
    picture.flow.textWrap === 1 &&
    first === anchor &&
    last === anchor &&
    marker.text === '\ufffc' &&
    marker.startUnit === 0 &&
    marker.endUnit === 1 &&
    marker.boundaries?.length === 2 &&
    marker.boundaries[0]?.x === 0 &&
    marker.boundaries[1]?.x === 0 &&
    marker.height <= box.height;
  const belowPicture =
    singleMarker &&
    Math.abs(marker.y - box.y - box.height) <= 1e-8 &&
    Math.abs(end(marker) - limit) <= 1e-8;
  // An anchor that already starts on the picture line reserves no extra advance.
  const onPictureLine =
    singleMarker &&
    Math.abs(marker.y - start) <= 1e-8 &&
    Math.abs(box.y + box.height - limit) <= 1e-8;
  const parts = [];
  let cursor = 0;
  for (let i = 0; i < rows.length; i++) {
    const owns = i === first;
    const stop = owns ? last : i;
    if (!owns && Math.abs(rows[i].y - cursor) > 1e-8) return null;
    const next = owns ? limit : end(rows[i]);
    if (next <= cursor) return null;
    const shared = owns && (belowPicture || onPictureLine);
    const height = next - cursor - (owns && belowPicture ? marker.height : 0);
    const ink = owns ? null : plainDocumentTextInkHeight(rows[i]);
    parts.push({
      ...scene,
      height,
      ...(shared ? { sharedPictureAnchor: true } : {}),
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

// A floating picture can move to the top of the next column without
// taking its anchor or the single closing line with it.
export function splitEndnotePictureTail(scenes) {
  const marker = scenes.at(-2);
  const last = scenes.at(-1);
  if (
    !marker?.sharedPictureAnchor ||
    marker.rows.length !== 1 ||
    marker.flowPictures.length !== 1 ||
    !last?.endnoteLine ||
    last.rows.length !== 1 ||
    last.flowPictures.length ||
    last.placedDrawings.length ||
    last.placedContainers.length ||
    last.placedCurves.length ||
    !(last.pageFitHeight > 0)
  )
    return null;
  const [picture] = marker.flowPictures;
  const box = picture.rectangle;
  const [anchor] = marker.rows;
  const [ending] = last.rows;
  const height = anchor.height + last.pageFitHeight;
  if (
    picture.flow.outsideMargins?.some((margin) => margin !== 0) ||
    anchor.y !== 0 ||
    ending.y !== 0 ||
    ending.paragraph === anchor.paragraph ||
    !ending.text?.trim() ||
    box.y < 0 ||
    Math.abs(box.y + box.height - marker.height) > 1e-8 ||
    !(height < marker.height)
  )
    return null;
  const shifted = projectNoteFlowPictures([picture], 0, -box.y, {}, marker);
  if (shifted.state !== 'projected') return null;
  return [
    ...scenes.slice(0, -2),
    {
      ...last,
      height,
      pageFitHeight: height,
      rows: [anchor, moveLayoutRow(ending, anchor.height, 0)],
    },
    {
      ...marker,
      height: box.height,
      sharedPictureAnchor: false,
      endnoteLine: false,
      rows: [],
      flowPictures: shifted.pictures,
    },
  ];
}
