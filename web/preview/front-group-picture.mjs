import { groupedDescendants } from './grouped-descendants.mjs';
import { hwp5PictureBorderPlan } from './hwp5-picture-border-plan.mjs';
import { hwp5PictureShadowPlan } from './hwp5-picture-shadow-plan.mjs';

export function selectFrontGroupPicture(content, { allowTextbox = false } = {}) {
  const [textbox] = content.drawings ?? [];
  const hasTextbox =
    allowTextbox && content.drawings?.length === 1 && textbox.plainUnlinkedGroupText === true;
  if (
    content.containers?.length !== (hasTextbox ? 2 : 1) ||
    content.pictures?.length !== 1 ||
    (!hasTextbox && content.drawings?.length) ||
    ['tables', 'lines', 'polygons', 'ellipses', 'curves', 'oles'].some(
      (key) => content[key]?.length,
    )
  )
    return null;
  const roots = content.containers.filter((container) => container.source?.group_context === null);
  if (roots.length !== 1) return null;
  const [root] = roots;
  const rectangleAliases = (content.rectangles ?? []).filter(
    (rectangle) => hasTextbox && rectangle.drawingNode === textbox.drawingNode,
  );
  const rectangles = (content.rectangles ?? []).filter(
    (rectangle) => !rectangleAliases.includes(rectangle),
  );
  if (
    rectangles.length !== 1 ||
    rectangleAliases.length > 1 ||
    rectangleAliases.some(
      (rectangle) =>
        rectangle.section !== textbox.section ||
        rectangle.hostParagraph !== textbox.hostParagraph ||
        rectangle.anchorUnit !== textbox.anchorUnit ||
        rectangle.source?.group_context?.root_anchor !== root.containerNode ||
        rectangle.source.group_context.parent_container !==
          textbox.source?.group_context?.parent_container,
    )
  )
    return null;
  const [rectangle] = rectangles;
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
    const children = groupedDescendants(root, content.containers);
    const [rectChild, pictureChild, nested, textChild] = children;
    if (
      children.length !== (hasTextbox ? 4 : 2) ||
      rectChild.kind !== 'rectangle' ||
      rectChild.node !== rectangle.drawingNode ||
      rectChild.parent !== containerNode ||
      pictureChild.kind !== 'picture' ||
      pictureChild.node !== picture.pictureNode ||
      pictureChild.parent !== containerNode
    )
      return null;
    if (
      hasTextbox &&
      (nested.kind !== 'container' ||
        nested.parent !== containerNode ||
        textChild.kind !== 'rectangle' ||
        textChild.parent !== nested.node ||
        textChild.node !== textbox.drawingNode ||
        textbox.section !== section ||
        textbox.hostParagraph !== hostParagraph ||
        textbox.anchorUnit !== anchorUnit ||
        textbox.source?.group_context?.root_anchor !== containerNode ||
        textbox.source.group_context.parent_container !== nested.node ||
        textbox.source.group_context.depth !== 2)
    )
      return null;
    return { root, picture, rectangle, textbox: hasTextbox ? textbox : undefined };
  } catch {
    return null;
  }
}
