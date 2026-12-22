import {
  centeredPictureSource,
  needsCenteredPicture,
} from './print-hwp5-centered-picture-source.mjs';
import { bindCenteredPicture } from './print-hwp5-centered-picture-placement.mjs';
import { hwpxInlineCellOwner, verifyInlineCellPicture } from './print-inline-cell-picture.mjs';
import { pictureVisualBounds } from './picture-visual-bounds.mjs';
import {
  hwp5PrintCellPictureOwner,
  matchesInlineCellSource,
  verifyHwp5PrintCellPicture,
} from './print-hwp5-cell-picture.mjs';
import { LEGACY_WATERMARK_TONE } from './legacy-watermark-tone.mjs';
import { hwp5PictureBorderPlan } from './hwp5-picture-border-plan.mjs';
import { hwp5PictureShadowPlan } from './hwp5-picture-shadow-plan.mjs';
import { croppedInlineCellRaster, fullRaster } from './print-picture-raster.mjs';
import {
  isResizedInlinePicture,
  matchesResizedInlinePaint,
} from './print-resized-inline-picture.mjs';
export { fullRaster };
import { picturePaintPlan } from './picture-paint-plan.mjs';
import { projectFloatingPicturePage } from './picture-page-projection.mjs';
import { pictureQuadTransform } from './picture-quad-transform.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { printBoundsContain } from './print-page-scene.mjs';
import { inlinePictureIndex, picturePositionKey } from './picture-inline.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { rowTop } from './row-geometry.mjs';

const keyOf = ({ section, pictureNode }) => `${section}:${pictureNode}`;

function hwp5PrintPictureLayer(picture) {
  if (picture.geometry?.treatAsCharacter === true) {
    const { widthRelative, heightRelative, horizontalOffset, verticalOffset } = picture.geometry;
    const margins = picture.flow?.outsideMargins;
    return [0, 1].includes(picture.flow?.textWrap) &&
      widthRelative === 4 &&
      heightRelative === 2 &&
      horizontalOffset === 0 &&
      verticalOffset === 0 &&
      margins?.length === 4 &&
      margins.every((value) => value === 0)
      ? 'inline'
      : null;
  }
  if (picture.geometry?.treatAsCharacter !== false) return null;
  switch (picture.flow?.textWrap) {
    case 0:
    case 1:
    case 3:
      return 'front';
    case 2:
      return 'behind';
    default:
      return null;
  }
}

function hwp5PrintPictureQuad(picture, plan, cellOwner, centered) {
  if (
    (!cellOwner?.wrapped &&
      picture.flow?.textWrap !== 1 &&
      hwp5PrintPictureLayer(picture) !== 'inline') ||
    picture.geometry.widthRelative !== 4 ||
    picture.geometry.heightRelative !== 2 ||
    plan.state !== 'quad'
  )
    return null;
  const { angle, unknownComponentAttributes } = picture.transform;
  if (centered) return angle === 0 && !plan.bounds ? plan : null;
  if (cellOwner?.wrapped) {
    const relations = picture.position?.relations;
    return relations?.length === 4 &&
      [2, 3, 0, 0].every((n, i) => n === relations[i]) &&
      picture.geometry.treatAsCharacter === false &&
      picture.flow.textFlow === 0 &&
      angle === 0 &&
      picture.geometry.horizontalOffset === 0 &&
      picture.geometry.verticalOffset === 0 &&
      picture.flow.outsideMargins?.length === 4 &&
      picture.flow.outsideMargins.every((v) => v === 0) &&
      // Preserve sub-unit matrix residuals while requiring the same integer source frame.
      Math.round(plan.width * 75) === picture.geometry.width &&
      Math.round(plan.height * 75) === picture.geometry.height &&
      unknownComponentAttributes === 0x200b0000 &&
      !plan.bounds
      ? plan
      : null;
  }
  if (cellOwner) {
    return picture.position?.relations?.length === 4 &&
      [2, 2, 0, 0].every((value, index) => picture.position.relations[index] === value) &&
      ((angle === 0 && unknownComponentAttributes === 0x24080000 && !plan.bounds) ||
        (angle > 0 && angle < 360 && unknownComponentAttributes === 0x26080000 && plan.bounds))
      ? plan
      : null;
  }
  if (angle === 0 && [0x20000000, 0x24000000].includes(unknownComponentAttributes)) return plan;
  if (
    picture.geometry.treatAsCharacter === false &&
    angle === 90 &&
    unknownComponentAttributes === 0x26080000 &&
    plan.bounds?.x === 0 &&
    plan.bounds.y === 0 &&
    plan.bounds.width === plan.width &&
    plan.bounds.height === plan.height
  )
    return plan;
  return null;
}

// Cell layout and the source quad can differ by one floating-point rounding step.
function sameCellExtent(source, placed) {
  return Math.abs(source - placed) <= Number.EPSILON * Math.max(source, placed);
}

function matchesFloatingPicturePlacement(item, layout, paragraphs, sheet) {
  const projected = projectFloatingPicturePage(item.picture, paragraphs, layout.rows);
  return (
    projected.state === 'placed' &&
    projected.pageOrdinal === sheet.ordinal &&
    ['x', 'y', 'width', 'height'].every((key) => projected.rectangle[key] === item[key])
  );
}

function matchesPictureQuad(item, layout, paragraphs, sheet, cellOwner, placement, inkRows) {
  const { picture, paintPlan, x, y, width, height } = item;
  const source = hwp5PrintPictureQuad(picture, picturePaintPlan(picture), cellOwner);
  const visual = pictureVisualBounds(picture, { x, y, width, height });
  if (
    !source ||
    paintPlan.state !== source.state ||
    paintPlan.corners !== source.corners ||
    paintPlan.width !== source.width ||
    paintPlan.height !== source.height ||
    (!cellOwner?.wrapped &&
      (cellOwner
        ? !sameCellExtent(source.width, width) || !sameCellExtent(source.height, height)
        : width !== source.width || height !== source.height)) ||
    item.paintOrigin !== undefined ||
    !visual ||
    ['x', 'y', 'width', 'height'].some((key) => item.visualBounds?.[key] !== visual[key])
  )
    return false;
  if (cellOwner) {
    const affine = pictureQuadTransform(source.corners, { x, y });
    if (affine.state !== 'mapped') return false;
    const [a, b, c, d, e, f] = affine.matrix;
    if (cellOwner.wrapped && !(a > 0 && d > 0 && b === 0 && c === 0 && e === x && f === y))
      return false;
    const bounds = [
      e + Math.min(0, a) + Math.min(0, c),
      f + Math.min(0, b) + Math.min(0, d),
      e + Math.max(0, a) + Math.max(0, c),
      f + Math.max(0, b) + Math.max(0, d),
    ];
    return verifyHwp5PrintCellPicture(cellOwner, item, placement, layout, sheet, bounds, inkRows);
  }
  if (!matchesFloatingPicturePlacement(item, layout, paragraphs, sheet)) return false;
  const affine = pictureQuadTransform(source.corners, { x, y });
  const expected =
    picture.transform.angle === 90
      ? [0, height, -width, 0, x + width, y]
      : [width, 0, 0, height, x, y];
  return (
    affine.state === 'mapped' && affine.matrix.every((value, index) => value === expected[index])
  );
}

function matchesInlinePicturePaint(item, { x, y, width, height }, centered, resized) {
  const source = picturePaintPlan(item.picture);
  if (source.state !== item.paintPlan.state) return false;
  if (resized) return matchesResizedInlinePaint(item.paintPlan, source, { width, height });
  if (source.state === 'plain') return true;
  if (
    !hwp5PrintPictureQuad(item.picture, source, centered?.cellOwner, centered) ||
    source.corners !== item.paintPlan.corners ||
    source.width !== width ||
    source.height !== height ||
    item.paintPlan.width !== width ||
    item.paintPlan.height !== height
  )
    return false;
  const mapped = pictureQuadTransform(source.corners, { x, y });
  const expected = [width, 0, 0, height, x, y];
  return mapped.state === 'mapped' && mapped.matrix.every((value, i) => value === expected[i]);
}

export function printHwp5PictureSources(content, groupedPicture) {
  return indexHwp5PictureSources(content, groupedPicture).expected;
}

function indexHwp5PictureSources(content, groupedPicture) {
  const owners = new Map();
  const expected = new Map();
  if (content.format !== 'hwp5') return { expected, owners };
  const cellRuns = new Map();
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
    if (picture === groupedPicture) continue;
    const { section, pictureNode, paragraph, anchorUnit } = picture;
    const root = roots.find(section, pictureNode);
    const raw = sources.find(section, pictureNode);
    const host = hosts.find(section, paragraph);
    const layer = hwp5PrintPictureLayer(picture);
    const paintPlan = picturePaintPlan(picture);
    const resized =
      layer === 'inline' &&
      picture.flow?.textWrap === 0 &&
      isResizedInlinePicture(picture, paintPlan, root.first, raw.first);
    const inlineCell =
      resized ||
      (layer === 'inline' &&
        paintPlan.state === 'plain' &&
        root.first?.source?.flags === 0x000a0315 &&
        root.first.source.component_attributes === 0 &&
        picture.flow?.textWrap === 0 &&
        picture.transform?.identity === true);
    const cellOwner = hwp5PrintCellPictureOwner(content, picture, host.first, inlineCell, cellRuns);
    if (root.count !== 1 || raw.count !== 1 || host.count !== 1)
      throw Error('PrintObjectCoverageUnverified:hwp5Pictures');
    const needsCentered =
      !cellOwner?.inline && needsCenteredPicture(content, picture, root.first, cellOwner);
    const centered = needsCentered
      ? centeredPictureSource(content, picture, root.first, raw.first.source, host.first, cellOwner)
      : null;
    if (
      (cellOwner?.inline &&
        !matchesInlineCellSource(cellOwner, picture, host.first, root.first, raw.first.source)) ||
      (needsCentered && !centered) ||
      (!cellOwner && (host.first.host !== 'body' || host.first.top_level !== true)) ||
      root.first.source?.kind_id !== 0x24706963 ||
      root.first.controlNode !== raw.first.source?.owner_node ||
      root.first.hostParagraph !== paragraph ||
      root.first.anchorUnit !== anchorUnit ||
      raw.first.recordNode !== picture.recordNode ||
      picture.owner?.anchorNode !== pictureNode ||
      picture.owner?.paragraph !== paragraph ||
      picture.owner?.anchorUnit !== anchorUnit ||
      picture.state !== 'located' ||
      !layer ||
      (layer !== 'behind' && picture.bitmapTone !== undefined) ||
      picture.caption ||
      picture.captionPartial ||
      (!resized &&
        ((cellOwner && !cellOwner.inline) || paintPlan.state !== 'plain') &&
        !hwp5PrintPictureQuad(picture, paintPlan, cellOwner, centered)) ||
      hwp5PictureBorderPlan(picture).state !== 'none' ||
      hwp5PictureShadowPlan(picture).state !== 'none' ||
      expected.has(keyOf(picture))
    )
      throw Error('PrintObjectCoverageUnverified:hwp5Pictures');
    owners.set(picture, { cellOwner: centered?.cellOwner ?? cellOwner, centered, resized });
    expected.set(keyOf(picture), picture);
  }
  if (expected.size + Number(!!groupedPicture) !== (content.hwp5Pictures?.length ?? 0))
    throw Error('PrintObjectCoverageUnverified:hwp5Pictures');
  return { expected, owners };
}

export function needsPrintPictureProof(format, picture) {
  return format === 'hwp5' || picture.bitmapTone === LEGACY_WATERMARK_TONE;
}

export function verifyPrintPicturePages(
  content,
  pages,
  scenes,
  layout,
  bitmapFor,
  inline,
  groupedPicture,
  pictureCellPages,
  pictureChecks,
) {
  const inlinePages = pages.map(() => new Map());
  const { expected, owners } = indexHwp5PictureSources(content, groupedPicture);
  if (content.format === 'hwpx') {
    let hosts;
    const runs = new Map();
    for (const picture of content.pictures ?? []) {
      if (!needsPrintPictureProof(content.format, picture)) {
        if (
          picture.geometry?.treatAsCharacter !== true ||
          picturePaintPlan(picture).state !== 'plain'
        )
          continue;
        hosts ??= createProjectionPairIndex(content.paragraphs ?? [], 'section', 'paragraph');
        const cellOwner = hwpxInlineCellOwner(content, picture, hosts, runs);
        if (!cellOwner) continue;
        owners.set(picture, { cellOwner });
      }
      const key = keyOf(picture);
      if (expected.has(key)) throw Error(`PrintPicturePaintIncomplete:${key}`);
      expected.set(key, picture);
    }
  }
  if (!expected.size && content.format !== 'hwp5') return inlinePages;
  const placements = createProjectionPairIndex(layout.flowPictures ?? [], 'section', 'pictureNode');
  const dimensions = ['x', 'y', 'width', 'height'];
  for (const [ordinal, scene] of scenes.entries()) {
    const sheet = pages[ordinal];
    for (const layer of ['behind', 'front']) {
      for (const item of scene[layer]) {
        if (!needsPrintPictureProof(content.format, item.picture)) continue;
        const key = keyOf(item.picture);
        const { x, y, width, height } = item;
        const placement = placements.find(item.picture.section, item.picture.pictureNode);
        const bitmap = bitmapFor(item.picture);
        const { cellOwner, centered } = owners.get(item.picture) ?? {};
        const expectedLayer =
          content.format === 'hwp5' ? hwp5PrintPictureLayer(item.picture) : 'behind';
        if (
          expected.get(key) !== item.picture ||
          layer !== expectedLayer ||
          placement?.count !== 1 ||
          placement.first.paragraph !== item.picture.paragraph ||
          placement.first.anchorUnit !== item.picture.anchorUnit ||
          placement.first.pageOrdinal !== ordinal ||
          item.pageOrdinal !== ordinal ||
          item.transform !== undefined ||
          item.pageClip !== undefined ||
          dimensions.some((part) => item[part] !== placement.first.rectangle?.[part]) ||
          sheet.ordinal !== ordinal ||
          sheet.section !== item.picture.section ||
          (content.format === 'hwp5' && !!placement.first.cell !== !!cellOwner) ||
          item.paintPlan.state !== picturePaintPlan(item.picture).state ||
          (content.format === 'hwp5' &&
            item.picture.flow?.textWrap === 3 &&
            !matchesFloatingPicturePlacement(item, layout, content.paragraphs, sheet)) ||
          (item.paintPlan.state !== 'plain' &&
            (content.format !== 'hwp5' ||
              layer !== 'front' ||
              !matchesPictureQuad(
                item,
                layout,
                content.paragraphs,
                sheet,
                cellOwner,
                placement.first,
                pictureCellPages?.[ordinal],
              ))) ||
          width <= 0 ||
          height <= 0 ||
          !printBoundsContain(sheet, x, y, x + width, y + height) ||
          (!centered && !fullRaster(item.picture, bitmap))
        )
          throw Error(`PrintPicturePaintIncomplete:${key}`);
        if (centered)
          bindCenteredPicture({
            source: centered,
            item,
            placement: placement.first,
            layout,
            sheet,
            bitmap,
            bitmapFor,
            checks: pictureChecks,
            content,
          });
        expected.delete(key);
      }
    }
  }
  const rowsByParagraph = new Map();
  if (expected.size)
    for (const [index, row] of (layout.rows ?? []).entries()) {
      if (row.kind !== 'text') continue;
      const key = `${row.section}:${row.paragraph}`;
      let rows = rowsByParagraph.get(key);
      if (!rows) rowsByParagraph.set(key, (rows = []));
      rows.push({ row, index });
    }
  for (const [key, picture] of expected) {
    const error = () => Error(`PrintPicturePaintIncomplete:${key}`);
    if (
      content.format === 'hwp5'
        ? hwp5PrintPictureLayer(picture) !== 'inline'
        : !owners.get(picture)?.cellOwner?.inline
    )
      throw error();
    inline ??= inlinePictureIndex(content);
    const anchor = picturePositionKey(picture.section, picture.paragraph, picture.anchorUnit);
    const item = inline.get(anchor);
    const hostRows = rowsByParagraph
      .get(`${picture.section}:${picture.paragraph}`)
      ?.filter(
        ({ row }) => row.startUnit <= picture.anchorUnit && row.endUnit > picture.anchorUnit,
      );
    if (
      item?.picture !== picture ||
      hostRows?.length !== 1 ||
      content.hwp5ChartTargets?.some(
        (target) =>
          picturePositionKey(target.section, target.paragraph, target.anchorUnit) === anchor,
      )
    )
      throw error();
    const [{ row, index }] = hostRows;
    const placement = inlinePictureRowPlacement(item, row, index);
    const page = pages[row.pageOrdinal];
    const { centered, cellOwner, resized } = owners.get(picture);
    const bitmap = bitmapFor(picture);
    if (
      placement.state !== 'placed' ||
      !page ||
      page.ordinal !== row.pageOrdinal ||
      page.section !== picture.section ||
      row.transform !== undefined ||
      row.pageClip !== undefined ||
      row.text?.[picture.anchorUnit - row.startUnit] !== '\ufffc' ||
      !bitmap ||
      (content.format === 'hwp5' &&
        !centered &&
        !fullRaster(picture, bitmap) &&
        !(cellOwner?.inline && croppedInlineCellRaster(picture, bitmap, resized)))
    )
      throw error();
    const { x, y, width, height } = placement.rectangle;
    const at = row.boundaries.findIndex(({ unit }) => unit === picture.anchorUnit);
    if (
      (cellOwner?.inline &&
        !verifyInlineCellPicture(
          cellOwner,
          picture,
          layout,
          page,
          row,
          placement.rectangle,
          content.format === 'hwp5' ||
            cellOwner.run ||
            cellOwner.members?.length > 1 ||
            cellOwner.host.text.includes('\n')
            ? pictureCellPages?.[page.ordinal]
            : undefined,
        )) ||
      !matchesInlinePicturePaint(item, placement.rectangle, centered, resized) ||
      !Number.isFinite(row.height) ||
      row.boundaries[at + 1].x !== row.boundaries[at].x + width ||
      y + height > rowTop(row, index) + row.height ||
      !printBoundsContain(page, x, y, x + width, y + height)
    )
      throw error();
    if (centered)
      bindCenteredPicture({
        source: centered,
        item,
        placement,
        inlineRow: row,
        layout,
        sheet: page,
        bitmap,
        bitmapFor,
        checks: pictureChecks,
        content,
      });
    inlinePages[page.ordinal].set(anchor, { item, row, placement, bitmap });
  }
  return inlinePages;
}
