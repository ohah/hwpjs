import { hwp5PictureBorderPlan } from './hwp5-picture-border-plan.mjs';
import { hwp5PictureShadowPlan } from './hwp5-picture-shadow-plan.mjs';
import { pictureCropRect } from './picture-crop-geometry.mjs';
import { pictureCropSourceOptions } from './picture-crop-source.mjs';
import { picturePaintPlan } from './picture-paint-plan.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { printBoundsContain } from './print-page-scene.mjs';

const keyOf = ({ section, pictureNode }) => `${section}:${pictureNode}`;

export function printHwp5PictureSources(content) {
  const expected = new Map();
  if (content.format !== 'hwp5') return expected;
  const roots = createProjectionPairIndex(content.hwp5Drawings ?? [], 'section', 'componentNode');
  const sources = createProjectionPairIndex(content.hwp5Pictures ?? [], 'section', 'pictureNode');
  const hosts = createProjectionPairIndex(
    content.currentParagraphFlows ?? [],
    'section',
    'paragraph',
  );
  if (content.hwp5PictureErrors?.length || content.hwp5PictureTailErrors?.length)
    throw Error('PrintObjectCoverageUnverified:hwp5Pictures');
  for (const picture of content.pictures ?? []) {
    const { section, pictureNode, paragraph, anchorUnit } = picture;
    const root = roots.find(section, pictureNode);
    const raw = sources.find(section, pictureNode);
    const host = hosts.find(section, paragraph);
    if (
      root?.count !== 1 ||
      raw?.count !== 1 ||
      host?.count !== 1 ||
      host.first.host !== 'body' ||
      host.first.top_level !== true ||
      root.first.source?.kind_id !== 0x24706963 ||
      root.first.controlNode !== raw.first.source?.owner_node ||
      root.first.hostParagraph !== paragraph ||
      root.first.anchorUnit !== anchorUnit ||
      raw.first.recordNode !== picture.recordNode ||
      picture.owner?.anchorNode !== pictureNode ||
      picture.owner?.paragraph !== paragraph ||
      picture.owner?.anchorUnit !== anchorUnit ||
      picture.state !== 'located' ||
      picture.geometry?.treatAsCharacter !== false ||
      picture.flow?.textWrap !== 2 ||
      picture.caption ||
      picture.captionPartial ||
      picturePaintPlan(picture).state !== 'plain' ||
      hwp5PictureBorderPlan(picture).state !== 'none' ||
      hwp5PictureShadowPlan(picture).state !== 'none' ||
      expected.has(keyOf(picture))
    )
      throw Error('PrintObjectCoverageUnverified:hwp5Pictures');
    expected.set(keyOf(picture), picture);
  }
  if (expected.size !== (content.hwp5Pictures?.length ?? 0))
    throw Error('PrintObjectCoverageUnverified:hwp5Pictures');
  return expected;
}

export function verifyPrintHwp5PicturePages(content, pages, scenes, layout, bitmapFor) {
  if (content.format !== 'hwp5') return;
  const expected = printHwp5PictureSources(content);
  const placements = createProjectionPairIndex(layout.flowPictures ?? [], 'section', 'pictureNode');
  const dimensions = ['x', 'y', 'width', 'height'];
  for (const [ordinal, scene] of scenes.entries()) {
    const sheet = pages[ordinal];
    for (const item of scene.behind) {
      const key = keyOf(item.picture);
      const { x, y, width, height } = item;
      const placement = placements.find(item.picture.section, item.picture.pictureNode);
      const bitmap = bitmapFor(item.picture);
      if (
        expected.get(key) !== item.picture ||
        placement?.count !== 1 ||
        placement.first.paragraph !== item.picture.paragraph ||
        placement.first.anchorUnit !== item.picture.anchorUnit ||
        placement.first.pageOrdinal !== ordinal ||
        item.pageOrdinal !== ordinal ||
        item.transform !== undefined ||
        item.pageClip !== undefined ||
        dimensions.some((part) => item[part] !== placement.first.rectangle?.[part]) ||
        dimensions.some((part) => item[part] !== item.visualBounds?.[part]) ||
        sheet.ordinal !== ordinal ||
        sheet.section !== item.picture.section ||
        item.paintPlan.state !== 'plain' ||
        width <= 0 ||
        height <= 0 ||
        !printBoundsContain(sheet, x, y, x + width, y + height) ||
        !fullRaster(item.picture, bitmap)
      )
        throw Error(`PrintPicturePaintIncomplete:${key}`);
      expected.delete(key);
    }
    if (scene.front.length) throw Error('PrintObjectCoverageUnverified:hwp5Pictures');
  }
  if (expected.size) throw Error(`PrintPicturePaintIncomplete:${expected.keys().next().value}`);
}

function fullRaster(picture, bitmap) {
  if (!bitmap) return false;
  const { width, height } = bitmap;
  const crop = pictureCropRect(
    picture.crop?.clip,
    width,
    height,
    pictureCropSourceOptions(picture.crop),
  );
  return (
    crop.state === 'mapped' &&
    !crop.outsideSource &&
    crop.rectangle.x === 0 &&
    crop.rectangle.y === 0 &&
    crop.rectangle.width === width &&
    crop.rectangle.height === height
  );
}
