import { groupShapeChildren } from './group-shape-children.mjs';
import { hwp5PictureBorderPlan } from './hwp5-picture-border-plan.mjs';
import { hwp5PictureShadowPlan } from './hwp5-picture-shadow-plan.mjs';

export function selectFrontGroupPicture(content) {
  if (
    content.containers?.length !== 1 ||
    content.pictures?.length !== 1 ||
    content.rectangles?.length !== 1 ||
    ['tables', 'drawings', 'lines', 'polygons', 'ellipses', 'curves', 'oles'].some(
      (key) => content[key]?.length,
    )
  )
    return null;
  const [root] = content.containers;
  const [rectangle] = content.rectangles;
  const [picture] = content.pictures;
  const { section, containerNode, hostParagraph, anchorUnit, source } = root;
  if (
    source?.group_context !== null ||
    source.has_caption !== false ||
    source.geometry?.treat_as_character !== false ||
    source.flow?.text_wrap !== 3 ||
    picture.section !== section ||
    picture.paragraph !== hostParagraph ||
    picture.owner?.anchorNode !== containerNode ||
    picture.owner.paragraph !== hostParagraph ||
    picture.owner.anchorUnit !== anchorUnit ||
    picture.caption != null ||
    picture.captionPartial ||
    picture.bitmapTone !== undefined ||
    hwp5PictureBorderPlan(picture).state !== 'none' ||
    hwp5PictureShadowPlan(picture).state !== 'none'
  )
    return null;
  if (content.format === 'hwp5') {
    const raw = content.hwp5Pictures?.[0];
    if (
      picture.state !== 'located' ||
      picture.anchorUnit !== anchorUnit ||
      content.hwp5Pictures?.length !== 1 ||
      raw.section !== section ||
      raw.pictureNode !== picture.pictureNode ||
      raw.recordNode !== picture.recordNode ||
      raw.source?.owner_node !== containerNode ||
      picture.source?.contrast !== 0 ||
      picture.source?.brightness !== 0 ||
      picture.source?.effect !== 0 ||
      picture.tailSource?.image_alpha !== 0
    )
      return null;
  } else if (content.format === 'hwpx') {
    const image = picture.imageSource;
    if (
      picture.state !== 'unsupported_anchor' ||
      picture.anchorUnit !== null ||
      image?.state !== 'observed' ||
      !image.resourceId ||
      image.brightRaw !== '0' ||
      image.contrastRaw !== '0' ||
      image.effectRaw !== 'REAL_PIC' ||
      image.alphaRaw !== '0' ||
      image.unknownAttributes !== 0 ||
      !['absent', 'empty'].includes(image.effectsState) ||
      image.borderState !== 'absent'
    )
      return null;
  } else return null;
  try {
    const children = groupShapeChildren(source).filter(({ kind }) => kind !== 'metadata');
    return children.length === 2 &&
      children[0].kind === 'rectangle' &&
      children[0].node === rectangle.drawingNode &&
      children[1].kind === 'picture' &&
      children[1].node === picture.pictureNode
      ? { root, picture }
      : null;
  } catch {
    return null;
  }
}
