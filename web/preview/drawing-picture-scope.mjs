import { rowsOfParagraph } from './paragraph-row-index.mjs';
import { inlinePictureIndex } from './picture-inline.mjs';
import { hasPictureSourceErrors, hasFinitePictureCrop } from './picture-source-validation.mjs';

// 도형 내부 그림을 제거된 본문 문단의 그림으로 전달하지 않습니다.
export function drawingPictureScope(content, bodyParagraphs, { retainedAnchors = new Set() } = {}) {
  const fail = (error) => ({ state: 'unavailable', error });
  const bodyPictures = [],
    localPictures = [],
    localIds = new Set(),
    body = new Set(bodyParagraphs);
  for (const picture of content.pictures ?? []) {
    if (
      picture.owner?.anchorNode !== picture.pictureNode &&
      retainedAnchors.has(`${picture.section}:${picture.owner?.anchorNode}`)
    ) {
      bodyPictures.push(picture);
      continue;
    }
    if (picture.owner?.anchorNode !== picture.pictureNode) continue;
    const owners = rowsOfParagraph(content.paragraphs, picture.section, picture.paragraph);
    if (owners.length !== 1) return fail('AmbiguousDrawingPictureOwner');
    const paragraph = owners[0];
    if (paragraph.drawingText || paragraph.drawingCaption) {
      const refuse = (error) => ({
        ...fail(error),
        section: picture.section,
        pictureNode: picture.pictureNode,
      });
      if (picture.geometry?.treatAsCharacter !== true)
        return refuse('UnsupportedDrawingLocalFloatingPicture');
      if (picture.caption != null) return refuse('UnsupportedDrawingLocalPictureCaption');
      if (hasPictureSourceErrors(picture) || !hasFinitePictureCrop(picture))
        return refuse('InvalidDrawingLocalPicture');
      const key = `${picture.section}:${picture.pictureNode}`;
      if (localIds.has(key)) return fail('AmbiguousDrawingPictureOwner');
      localIds.add(key);
      localPictures.push(picture);
      // A retained inline textbox goes through the body layout with its
      // paragraphs. Its pictures must reach the same inner measurement.
      if (body.has(paragraph)) bodyPictures.push(picture);
    } else if (
      body.has(paragraph) &&
      (picture.geometry?.treatAsCharacter === true ||
        paragraph.tableCell ||
        (picture.geometry?.treatAsCharacter === false && [0, 1].includes(picture.flow?.textWrap)))
    )
      bodyPictures.push(picture);
  }
  const inlineIndex = inlinePictureIndex({
    paragraphs: content.paragraphs,
    pictures: localPictures,
  });
  if (inlineIndex.size !== localPictures.length || [...inlineIndex.values()].some((item) => !item))
    return fail('InvalidDrawingLocalPicture');
  return { state: 'scoped', bodyPictures, localIds, inlineIndex };
}
