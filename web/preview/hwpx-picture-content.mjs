import { LEGACY_WATERMARK_TONE } from './legacy-watermark-tone.mjs';
import { pictureOpacity } from './picture-opacity.mjs';
import { pictureToneOf } from './table-image-tone.mjs';

/** Native-derived picture locations only; image decoding and layout stay separate. */
/** A picture without a clip shows the whole image. */
function wholePictureCrop(crop) {
  const [width, height] = crop?.imageDimensions ?? [];
  // Preserve both stored zeros. The screen can verify the clip only after decoding.
  if (width === 0 && height === 0) return { ...crop, hwpxZeroDimensions: true };
  return width > 0 && height > 0 && crop.clip?.every((side) => side === null)
    ? { ...crop, clip: [0, width, 0, height] }
    : crop;
}

export function attachHwpxPictures(editor, content) {
  content.pictures = [];
  content.pictureErrors = [];
  const sections = [...new Set(content.paragraphs.map((paragraph) => paragraph.section))];
  const displayed = content.window
    ? new Set(content.paragraphs.map((paragraph) => `${paragraph.section}:${paragraph.paragraph}`))
    : null;
  for (const section of sections) {
    let sites;
    try {
      sites = editor.pictureSites(section);
    } catch (error) {
      content.pictureErrors.push({ section, error: error.message });
      continue;
    }
    let owners = null,
      ownerBatchError = null;
    if (
      typeof editor.pictureOwners === 'function' &&
      sites.some((site) => site.state === 'located' || site.state === 'unsupported_anchor')
    ) {
      try {
        owners = new Map(
          editor
            .pictureOwners(section, { includeImageSource: true })
            .map((row) => [row.pictureNode, row]),
        );
      } catch (error) {
        if (error.message !== 'HwpxPictureOwnersAbiUnavailable') ownerBatchError = error.message;
      }
    }
    for (const site of sites) {
      const picture = {
        ...site,
        section,
        paragraph: site.paragraph === null ? null : site.paragraph - 1,
        owner: null,
        ownerError: null,
        geometry: null,
        geometryError: null,
        sizeProtected: null,
        sizeProtectionError: null,
        position: null,
        positionError: null,
        flow: null,
        flowError: null,
        crop: null,
        cropError: null,
        transform: null,
        transformError: null,
        renderingCorners: null,
        renderingCornersError: null,
      };
      if (site.state === 'located' || site.state === 'unsupported_anchor') {
        try {
          if (ownerBatchError) throw new Error(ownerBatchError);
          let owner;
          if (owners) {
            const row = owners.get(site.pictureNode);
            if (!row) throw new Error('MissingPictureOwnerBatchRow');
            if (row.error !== null) throw new Error(row.error);
            owner = row.owner;
            if (row.imageSource) picture.imageSource = row.imageSource;
          } else {
            if (typeof editor.pictureOwner !== 'function')
              throw new Error('HwpxPictureOwnerAbiUnavailable');
            owner = editor.pictureOwner(section, site.pictureNode);
          }
          picture.owner = { ...owner, paragraph: owner.paragraph - 1 };
        } catch (error) {
          picture.ownerError = error.message;
        }
      }
      const host = picture.owner?.paragraph ?? picture.paragraph;
      if (displayed && host !== null && !displayed.has(`${section}:${host}`)) continue;
      if (site.state === 'located' || picture.owner !== null) {
        try {
          if (typeof editor.pictureFlow !== 'function')
            throw new Error('HwpxPictureFlowAbiUnavailable');
          picture.flow = editor.pictureFlow(section, site.pictureNode);
        } catch (error) {
          picture.flowError = error.message;
        }
        try {
          if (typeof editor.picturePosition !== 'function')
            throw new Error('HwpxPicturePositionAbiUnavailable');
          picture.position = editor.picturePosition(section, site.pictureNode);
        } catch (error) {
          picture.positionError = error.message;
        }
        try {
          picture.geometry = editor.pictureGeometry(section, site.pictureNode);
        } catch (error) {
          picture.geometryError = error.message;
        }
        try {
          if (typeof editor.pictureSizeProtection !== 'function')
            throw new Error('HwpxPictureSizeProtectionAbiUnavailable');
          picture.sizeProtected = editor.pictureSizeProtection(section, site.pictureNode);
        } catch (error) {
          picture.sizeProtectionError = error.message;
        }
        try {
          picture.crop = wholePictureCrop(editor.pictureCrop(section, site.pictureNode));
        } catch (error) {
          picture.cropError = error.message;
        }
        try {
          picture.transform = editor.pictureTransform(section, site.pictureNode);
        } catch (error) {
          picture.transformError = error.message;
        }
        try {
          if (typeof editor.pictureRenderingCorners !== 'function')
            throw new Error('HwpxPictureCornersAbiUnavailable');
          picture.renderingCorners = editor.pictureRenderingCorners(section, site.pictureNode);
        } catch (error) {
          picture.renderingCornersError = error.message;
        }
      }
      picture.groupResizeAvailable = false;
      picture.groupResizeError = null;
      if (picture.owner && picture.owner.anchorNode !== site.pictureNode) {
        try {
          if (typeof editor.groupedPictureResizeAvailable !== 'function')
            throw new Error('HwpxGroupedPictureResizeAbiUnavailable');
          picture.groupResizeAvailable =
            editor.groupedPictureResizeAvailable(section, site.pictureNode) === true;
        } catch (error) {
          picture.groupResizeError = error.message;
        }
      }
      content.pictures.push(picture);
    }
  }
  return content;
}

const effects = ['REAL_PIC', 'GRAY_SCALE', 'BLACK_WHITE'];
/** The light of a picture that is not the watermark of a page, and what shows through it. */
function attachPictureTones(content) {
  for (const picture of content.pictures ?? []) {
    const { state, brightRaw, contrastRaw, effectRaw, alphaRaw } = picture.imageSource ?? {};
    if (state !== 'observed') continue;
    const opacity = pictureOpacity(alphaRaw);
    if (opacity < 1) picture.opacity = opacity;
    if (picture.bitmapTone) continue;
    const tone = pictureToneOf(
      {
        brightness: Number(brightRaw ?? 0),
        contrast: Number(contrastRaw ?? 0),
        effect: effects.indexOf(effectRaw ?? 'REAL_PIC'),
      },
      picture.transform?.reverse === true,
    );
    if (tone) picture.bitmapTone = tone;
  }
}
export function attachHwpxPictureWatermarks(content) {
  attachWatermarks(content);
  attachPictureTones(content);
}
function attachWatermarks(content) {
  const holders = new Map(
    content.paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row]),
  );
  if (
    holders.size !== content.paragraphs.length ||
    !content.pictureCaptionAvailable ||
    content.pictureCaptionErrors?.length
  )
    return;
  for (const picture of content.pictures ?? []) {
    const { imageSource, owner, geometry, transform, crop } = picture;
    const paragraph = holders.get(`${picture.section}:${picture.paragraph}`);
    if (
      imageSource?.state !== 'observed' ||
      !imageSource.resourceId ||
      imageSource.brightRaw !== '70' ||
      imageSource.contrastRaw !== '-50' ||
      imageSource.effectRaw !== 'GRAY_SCALE' ||
      imageSource.alphaRaw !== '0' ||
      imageSource.unknownAttributes !== 0 ||
      !['absent', 'empty'].includes(imageSource.effectsState) ||
      imageSource.borderState !== 'absent' ||
      picture.state !== 'located' ||
      owner?.anchorNode !== picture.pictureNode ||
      owner?.paragraph !== picture.paragraph ||
      owner?.anchorUnit !== picture.anchorUnit ||
      !paragraph ||
      paragraph.clipped ||
      paragraph.tableCell ||
      paragraph.tableCaption ||
      paragraph.drawingText ||
      paragraph.drawingCaption ||
      paragraph.text?.[picture.anchorUnit] !== '￼' ||
      picture.caption ||
      picture.captionPartial ||
      picture.flow?.textWrap !== 2 ||
      geometry?.treatAsCharacter !== false ||
      geometry.widthRelative !== 4 ||
      geometry.heightRelative !== 2 ||
      transform?.identity !== true ||
      transform.angle !== 0 ||
      crop?.imageDimensions?.length !== 2 ||
      crop.clip?.length !== 4 ||
      !crop.imageDimensions.every((value) => Number.isSafeInteger(value) && value > 0) ||
      crop.clip[0] !== 0 ||
      crop.clip[2] !== 0 ||
      crop.clip[1] !== crop.imageDimensions[0] ||
      crop.clip[3] !== crop.imageDimensions[1]
    )
      continue;
    picture.bitmapTone = LEGACY_WATERMARK_TONE;
  }
}
