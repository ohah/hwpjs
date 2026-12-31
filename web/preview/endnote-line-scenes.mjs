import { moveLayoutRow, moveLayoutPlacement } from './layout-world-offset.mjs';
import { plainDocumentTextInkHeight } from './document-text-page-fit.mjs';
import { pictureEndnoteLines } from './picture-endnote-lines.mjs';
import { moveCurvePlacement } from './curve-world-offset.mjs';

// A measured column is only a width reference. Let the remaining space in
// the actual column decide which complete lines fit there.
export function endnoteLineScenes(scenes, paragraphs, needsLineFit) {
  const result = [];
  for (const [index, scene] of scenes.entries()) {
    if (scene.boxes.length || scene.numberPrefixes.length) return null;
    if (scene.flowPictures.length) {
      const parts = pictureEndnoteLines(scene, paragraphs);
      // A line sharing a picture cannot discard its trailing spacing.
      if (!parts || (needsLineFit?.has(index) && parts.at(-1)?.pageFitHeight === undefined))
        return null;
      for (const part of parts) result.push(part);
      continue;
    }
    const lines = scene.rows.filter((row) => paragraphs.has(row.paragraph));
    const children = scene.rows.filter((row) => !paragraphs.has(row.paragraph));
    const groups = new Map();
    let bottom = 0;
    for (const row of lines) {
      if (
        row.kind !== 'text' ||
        row.transform ||
        row.keepNextHeight ||
        !Number.isFinite(row.y) ||
        !Number.isFinite(row.height) ||
        row.height <= 0 ||
        Math.abs(row.y - bottom) > 1e-8
      )
        return null;
      bottom = row.y + row.height;
      // An equation may fit right at the edge even if its trailing spacing
      // does not. Keep the whole advance for grouped child geometry.
      const ink = row.inlineGroupPlacements?.length ? null : plainDocumentTextInkHeight(row);
      const part = {
        width: scene.width,
        height: row.height,
        ...(ink !== null && ink < row.height ? { pageFitHeight: ink } : {}),
        rows: [moveLayoutRow(row, -row.y, 0)],
        boxes: [],
        numberPrefixes: [],
        flowPictures: [],
        placedContainers: [],
        placedDrawings: [],
        placedCurves: [],
        endnoteLine: true,
      };
      result.push(part);
      for (const item of row.inlineGroupPlacements ?? []) {
        if (
          ![item.objectNode, item.unit, row.startUnit, row.endUnit].every(Number.isSafeInteger) ||
          item.objectNode < 0 ||
          row.startUnit < 0 ||
          groups.has(item.objectNode) ||
          item.paragraph !== row.paragraph ||
          item.unit < row.startUnit ||
          item.unit >= row.endUnit
        )
          return null;
        groups.set(item.objectNode, { row, part });
      }
    }
    if (
      !lines.length ||
      Math.abs(bottom - scene.height) > 1e-8 ||
      groups.size !== scene.placedContainers.length
    )
      return null;
    if (
      !groups.size &&
      !children.length &&
      !scene.placedDrawings.length &&
      !scene.placedCurves.length
    )
      continue;

    // Only one owner may provide the local frame for a group's child geometry.
    if (groups.size !== 1) return null;
    const root = scene.placedContainers[0];
    const target = groups.get(root.containerNode);
    if (!target) return null;
    const { row, part } = target;
    const fits = (box) =>
      box &&
      Number.isFinite(box.y) &&
      Number.isFinite(box.height) &&
      box.height >= 0 &&
      box.y >= row.y - 1e-8 &&
      box.y + box.height <= row.y + row.height + 1e-8;
    if (
      !fits(root.outerRectangle) ||
      children.some((item) => item.transform || !fits(item)) ||
      scene.placedDrawings.some((item) => !fits(item.rectangle)) ||
      scene.placedCurves.some(
        (item) => !fits(item.bounds) || (item.textRectangle && !fits(item.textRectangle)),
      )
    )
      return null;
    part.rows.push(...children.map((item) => moveLayoutRow(item, -row.y, 0)));
    part.placedContainers.push(moveLayoutPlacement(root, -row.y, 0));
    part.placedDrawings = scene.placedDrawings.map((item) => moveLayoutPlacement(item, -row.y, 0));
    part.placedCurves = scene.placedCurves.map((item) => moveCurvePlacement(item, -row.y, 0));
  }
  return result;
}
