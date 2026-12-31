import { pageTextLayer } from './page-text-layer.mjs';
import { metafileLabels, sampleMetafile } from './wmf-picture.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { pictureCropRect } from './picture-crop-geometry.mjs';
import { picturePaintPlan } from './picture-paint-plan.mjs';
import { pictureCropSourceOptions } from './picture-crop-source.mjs';
import { hasFinitePictureCrop } from './picture-source-validation.mjs';
import { inlinePictureMargins } from './inline-picture-box.mjs';
import { paintPictureBorder, pictureBorderPlan } from './picture-border-paint.mjs';
import { hwp5PictureShadowPlan } from './hwp5-picture-shadow-plan.mjs';
import { paintPictureShadow } from './picture-shadow-paint.mjs';
export const picturePositionKey = (section, paragraph, unit) => `${section}:${paragraph}:${unit}`;
function firstParagraphsBySection(paragraphs) {
  const sections = new Map();
  for (const paragraph of paragraphs) {
    const { section, paragraph: ordinal } = paragraph;
    let byOrdinal = sections.get(section);
    if (!byOrdinal) sections.set(section, (byOrdinal = new Map()));
    if (!byOrdinal.has(ordinal)) byOrdinal.set(ordinal, paragraph);
  }
  return sections;
}
export function inlinePictureIndex(content) {
  const index = new Map();
  let paragraphsBySection;
  for (const picture of content.pictures ?? []) {
    const geometry = picture.geometry;
    const paintPlan = picturePaintPlan(picture);
    if (
      picture.state !== 'located' ||
      paintPlan.state === 'unsupported_transform' ||
      geometry?.treatAsCharacter !== true ||
      geometry.widthRelative !== 4 ||
      geometry.heightRelative !== 2 ||
      ![geometry.width, geometry.height].every(
        (value) => Number.isInteger(value) && value > 0 && value <= 4294967295,
      ) ||
      !hasFinitePictureCrop(picture)
    )
      continue;
    paragraphsBySection ??= firstParagraphsBySection(content.paragraphs);
    const paragraph = paragraphsBySection.get(picture.section)?.get(picture.paragraph);
    if (paragraph?.text[picture.anchorUnit] !== '\ufffc') continue;
    const key = picturePositionKey(picture.section, picture.paragraph, picture.anchorUnit);
    if (index.has(key)) {
      index.set(key, null);
      continue;
    }
    index.set(key, {
      picture,
      paintPlan,
      width: paintPlan.width ?? hwpUnitPixels(geometry.width),
      // A layout may give the picture one box together with its caption.
      height: picture.frameHeight ?? paintPlan.height ?? hwpUnitPixels(geometry.height),
      ...inlinePictureMargins(picture),
    });
  }
  return index;
}
export function paintInlinePicture(
  ctx,
  bitmap,
  item,
  x,
  y,
  border = pictureBorderPlan(item.picture),
) {
  const shadow = hwp5PictureShadowPlan(item.picture);
  if (shadow.state === 'unavailable') return false;
  if (item.picture.paintError != null || border.state === 'unavailable') return false;
  const options = pictureCropSourceOptions(item.picture.crop, bitmap);
  const crop = pictureCropRect(item.picture.crop.clip, bitmap.width, bitmap.height, options);
  if (crop.state !== 'mapped') return false;
  const source = crop.rectangle;
  if (shadow.state === 'outer')
    return paintPictureShadow(ctx, bitmap, item, x, y, source, border, shadow);
  const { opacity = 1 } = item.picture;
  const { globalAlpha } = ctx;
  const labels = metafileLabels(bitmap);
  const whole =
    labels &&
    source.x === 0 &&
    source.y === 0 &&
    source.width === bitmap.width &&
    source.height === bitmap.height &&
    item.width > 0 &&
    item.height > 0;
  const image = whole ? sampleMetafile(bitmap, ctx, item.width, item.height) : bitmap;
  if (opacity < 1) ctx.globalAlpha = globalAlpha * opacity;
  try {
    ctx.drawImage(
      image,
      source.x,
      source.y,
      whole ? image.width : source.width,
      whole ? image.height : source.height,
      x,
      y,
      item.width,
      item.height,
    );
  } finally {
    if (opacity < 1) ctx.globalAlpha = globalAlpha;
  }
  if (whole && opacity > 0 && globalAlpha > 0)
    pageTextLayer(ctx)?.place(labels, x, y, item.width / bitmap.width, item.height / bitmap.height);
  paintPictureBorder(ctx, border, item, x, y);
  return true;
}
