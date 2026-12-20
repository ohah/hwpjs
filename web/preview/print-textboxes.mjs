import { printColumnSource, indexColumnTextbox } from './print-column-textbox.mjs';
import { emptyTextboxFrame, verifyEmptyTextbox } from './print-empty-textbox.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { validDrawingFill } from './drawing-fill-validation.mjs';
import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { createPrintDrawingObservationQuery } from './drawing-observation.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { drawingHasNoShadow } from './drawing-shadow-policy.mjs';
import { isFixedNoOverlapTextboxWrap } from './fixed-textbox-wrap-policy.mjs';
import { hwpxHeaderTextboxPageField } from './hwpx-header-textbox-page-field.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { printBoundsContain, printDrawingKey } from './print-page-scene.mjs';
import {
  printHeaderTextboxOwner,
  printHeaderTextboxPages,
  verifyPrintHeaderTextbox,
} from './print-header-textbox.mjs';
import {
  printBodyTableCellTextboxOwner,
  verifyPrintBodyTableCellTextbox,
} from './print-table-cell-textbox.mjs';
import { printTextboxCaptionSource } from './print-textbox-caption.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { rowVisualHeight } from './row-geometry.mjs';

export function printTextboxSources(content, groupedTextboxes = []) {
  const rows = (content.drawings ?? []).filter((row) => row.source?.text != null);
  const expected = new Map();
  if (!rows.length) return expected;
  const h5 = content.format === 'hwp5';
  const query = createPrintDrawingObservationQuery(content);
  const flows = createProjectionPairIndex(
    (h5 ? content.currentParagraphFlows : content.paragraphFlows) ?? [],
    'section',
    'paragraph',
  );
  const aliases = createProjectionPairIndex(content.rectangles ?? [], 'section', 'drawingNode');
  const emptyAnchors = new Set();
  const captions = new Map();
  const paragraphs = createProjectionPairIndex(content.paragraphs, 'section', 'paragraph');
  for (const paragraph of content.paragraphs) {
    if (!paragraph.drawingCaption) continue;
    const key = printDrawingKey({ section: paragraph.section, ...paragraph.drawingCaption });
    const members = captions.get(key) ?? [];
    members.push(paragraph);
    captions.set(key, members);
  }
  for (const row of rows) {
    const { section, drawingNode, source } = row;
    const key = printDrawingKey(row);
    if (groupedTextboxes.includes(row)) {
      const owned = content.paragraphs.filter(
        (paragraph) =>
          paragraph.section === section && paragraph.drawingText?.drawingNode === drawingNode,
      );
      const [text] = owned;
      if (
        row.plainUnlinkedGroupText !== true ||
        owned.length !== 1 ||
        text.drawingText.listNode !== source.text.list_node ||
        paragraphs.find(section, text.paragraph).count !== 1 ||
        text.clipped ||
        !text.text.trim() ||
        (h5 && text.text.length !== 1) ||
        Array.from(text.text).some((unit) => unit.charCodeAt(0) < 32) ||
        text.text.includes('\ufffc') ||
        captions.has(key) ||
        source.caption != null ||
        source.stroke?.style !== 0 ||
        source.text.text_direction !== 0 ||
        source.text.line_wrap !== 0 ||
        source.rectangle_ratio_invalid ||
        (h5 ? source.round_rate : (source.rectangle_ratio ?? 0)) !== 0 ||
        !drawingHasNoShadow(source.paint) ||
        drawingFillPlan(content, row).state !== 'none'
      )
        throw Error('PrintObjectCoverageUnverified:textboxes');
      expected.set(key, { row, text, outline: 'none', fill: { state: 'none' } });
      continue;
    }
    const observed = query.get(section, drawingNode);
    const owned = observed?.readText();
    const host = flows.find(section, row.hostParagraph);
    const common = aliases.find(section, drawingNode);
    const wrap = source.flow?.text_wrap;
    const caption = printTextboxCaptionSource(content, row, captions.get(key) ?? []);
    const isBody = host.count === 1 && host.first.host === 'body' && host.first.top_level === true;
    const header =
      !isBody && host.count === 1 ? printHeaderTextboxOwner(content, row, host.first) : null;
    const bodyCell =
      !isBody && !header && host.count === 1
        ? printBodyTableCellTextboxOwner(content, row, host.first)
        : null;
    const outline =
      (header || bodyCell) && source.stroke?.style === 0
        ? 'none'
        : drawingOutlinePoints(source, { x: 0, y: 0 }) && 'stroke';
    const text = owned?.paragraphs?.[0];
    const current = header && text ? paragraphs.find(section, text.paragraph) : null;
    const pageField =
      current?.count === 1 &&
      current.first.text === text.text &&
      current.first.drawingText?.drawingNode === drawingNode &&
      current.first.drawingText.listNode === source.text.list_node &&
      !content.automaticNumberErrors?.some((error) => error.section === section)
        ? hwpxHeaderTextboxPageField(current.first)
        : null;
    const hasFill = h5 ? row.hwp5Style?.fill_flags !== 0 : source.paint?.fill_node !== null;
    const fill = hasFill ? drawingFillPlan(content, row) : { state: 'none' };
    const columns =
      isBody && !hasFill && caption
        ? printColumnSource(content, row, owned, caption.caption)
        : null;
    const empty =
      text?.text === '' &&
      isBody &&
      !hasFill &&
      !caption?.caption &&
      paragraphs.find(section, text.paragraph).count === 1 &&
      emptyTextboxFrame(source, paragraphs.find(section, text.paragraph).first);
    if (empty) {
      const anchor = section + ':' + row.hostParagraph + ':' + row.anchorUnit;
      if (emptyAnchors.has(anchor)) throw Error('PrintObjectCoverageUnverified:textboxes');
      emptyAnchors.add(anchor);
    }
    const supportedGradient =
      isBody &&
      wrap === 3 &&
      !caption?.caption &&
      (source.rectangle_ratio ?? 0) === 0 &&
      fill.state === 'linear_gradient' &&
      fill.angle === 90 &&
      validDrawingFill(fill);
    if (
      expected.has(key) ||
      observed?.row !== row ||
      (!empty && !columns?.scaled && !observed.activationSafe) ||
      (!isBody && !header && !bodyCell) ||
      source.group_context !== null ||
      !caption ||
      (caption.caption && wrap !== 3) ||
      (!columns && source.geometry?.treat_as_character !== false) ||
      !source.rectangle?.points ||
      (!empty && !columns?.scaled && !drawingAxisGeometry(source)) ||
      !drawingHasNoShadow(source.paint) ||
      !outline ||
      source.rectangle_ratio_invalid ||
      source.text.text_direction !== 0 ||
      source.text.line_wrap !== 0 ||
      owned?.state !== 'available' ||
      (!columns && owned.paragraphs.length !== 1) ||
      (!empty && !text.text.trim()) ||
      Array.from(text.text).some((unit) => unit.charCodeAt(0) < 32) ||
      (text.text.includes('\ufffc') && !pageField && !columns) ||
      (!columns && wrap !== 3 && !isFixedNoOverlapTextboxWrap(source)) ||
      (hasFill && !supportedGradient) ||
      (!h5 &&
        (common.count !== 1 ||
          common.first.anchorNode !== drawingNode ||
          common.first.hostParagraph !== row.hostParagraph ||
          common.first.anchorUnit !== row.anchorUnit ||
          common.first.source?.rectangle_ratio !== source.rectangle_ratio ||
          common.first.source?.rectangle_ratio_invalid !== source.rectangle_ratio_invalid))
    )
      throw Error('PrintObjectCoverageUnverified:textboxes');
    expected.set(key, {
      row,
      text,
      ...(empty ? { empty: true } : {}),
      ...(columns ? { columns } : {}),
      caption: caption.caption,
      header,
      bodyCell,
      pageField,
      outline,
      fill,
    });
  }
  return expected;
}

const dimensions = ['x', 'y', 'width', 'height'];

function sameTextRow(row, owned, page, frame) {
  return (
    row.kind === 'text' &&
    row.pageOrdinal === page &&
    row.paragraph === owned.paragraph &&
    row.startUnit === 0 &&
    row.endUnit === owned.text.length &&
    row.text === owned.text &&
    !row.numberPrefix &&
    row.transform === undefined &&
    row.pageClip === undefined &&
    !row.drawingTextOverflow &&
    Array.isArray(row.boundaries) &&
    row.boundaries.length >= 2 &&
    row.boundaries[0]?.unit === row.startUnit &&
    row.boundaries.at(-1)?.unit === row.endUnit &&
    row.boundaries.every(
      (boundary, index) =>
        Number.isSafeInteger(boundary.unit) &&
        Number.isFinite(boundary.x) &&
        (index === 0 ||
          (boundary.unit > row.boundaries[index - 1].unit &&
            boundary.x >= row.boundaries[index - 1].x)),
    ) &&
    printBoundsContain(frame, row.x, row.y, row.x + row.width, row.y + rowVisualHeight(row))
  );
}

function matchingFill(expected, placed) {
  if (!expected || expected.state !== placed?.state) return false;
  if (expected.state === 'none') return true;
  return (
    placed.angle === expected.angle &&
    Array.isArray(placed.stops) &&
    placed.stops.length === expected.stops.length &&
    placed.stops.every(
      (stop, index) =>
        stop?.offset === expected.stops[index].offset && stop.color === expected.stops[index].color,
    )
  );
}

// Adding a picture to an HWPX cell sends the document through the table
// and picture paginator. Its owned inline projection must still identify the
// same textbox and paragraph. The page, frame and glyph checks follow below.
function retainedInlineTextbox(owner, layout) {
  const { h5, members } = owner.columns;
  return (
    !h5 &&
    layout?.pageLayoutMode === 'measured-body' &&
    Array.isArray(layout.inlineDrawingSources) &&
    layout.inlineDrawingSources.length === 1 &&
    layout.inlineDrawingSources[0] === owner.row &&
    Array.isArray(layout.inlineDrawingParagraphs) &&
    layout.inlineDrawingParagraphs.length === 1 &&
    layout.inlineDrawingParagraphs[0] === members[0] &&
    Array.isArray(layout.inlineDrawingPictures) &&
    layout.inlineDrawingPictures.length === 0
  );
}

export function indexPrintTextboxes(
  pages,
  expected,
  placements,
  outlines,
  rows,
  layout,
  headerTableOverhangs,
) {
  const scenes = pages.map(() => ({
    fills: [],
    outlines: [],
    outlineParts: new Map(),
    emptyRows: new Set(),
    rows: new Map(),
  }));
  const single = expected.size === 1 && expected.values().next().value;
  if (
    single?.columns?.declaration.count === 1 &&
    layout?.pageLayoutMode !== 'measured-mixed-inline-body' &&
    !retainedInlineTextbox(single, layout)
  )
    throw Error('PrintTextboxPaintIncomplete:' + printDrawingKey(single.row));
  if (single?.columns)
    return indexColumnTextbox(single, pages, placements, outlines, rows, scenes, sameTextRow);
  const selectedPages = new Map();
  const pending = new Map();
  for (const [key, owner] of expected) {
    if (!owner.header) {
      pending.set(key, owner);
      continue;
    }
    const ordinals = printHeaderTextboxPages(owner.header, layout);
    if (!ordinals) throw Error(`PrintTextboxPageAreaUnverified:${key}`);
    selectedPages.set(key, ordinals);
    for (const ordinal of ordinals) pending.set(`${key}:${ordinal}`, owner);
  }
  function instanceKey(item, ordinal) {
    const key = printDrawingKey(item);
    return selectedPages.has(key) ? `${key}:${ordinal}` : key;
  }
  const outlineByKey = new Map();
  for (const item of outlines) {
    const key = instanceKey(item.drawing, item.pageOrdinal);
    if (!pending.has(key) || pending.get(key).outline === 'none' || outlineByKey.has(key))
      throw Error(`PrintTextboxPaintIncomplete:${key}`);
    outlineByKey.set(key, item);
  }
  const emptyHosts = new Map();
  for (const owner of expected.values()) {
    if (!owner.empty) continue;
    const { section, hostParagraph } = owner.row;
    emptyHosts.set(section + ':' + hostParagraph, null);
  }
  const rowsByKey = new Map();
  for (const row of rows) {
    if (row.drawingNode === undefined) {
      const hostKey = row.section + ':' + row.paragraph;
      if (emptyHosts.has(hostKey)) {
        if (emptyHosts.get(hostKey)) throw Error(`PrintTextboxPaintIncomplete:${hostKey}`);
        emptyHosts.set(hostKey, row);
      }
      continue;
    }
    const key = instanceKey(row, row.pageOrdinal);
    const matching = rowsByKey.get(key) ?? new Map();
    if (!pending.has(key) || matching.has(row.paragraph))
      throw Error(`PrintTextboxPaintIncomplete:${key}`);
    matching.set(row.paragraph, row);
    rowsByKey.set(key, matching);
  }
  for (const placement of placements) {
    const key = instanceKey(placement, placement.pageOrdinal);
    const owner = pending.get(key);
    const textRows = rowsByKey.get(key);
    const outline = outlineByKey.get(key);
    const sheet = pages[placement.pageOrdinal];
    const frame = placement.rectangle;
    const expectsOutline = owner?.outline !== 'none';
    if (
      !owner ||
      !textRows ||
      textRows.size !== (owner.caption ? 2 : 1) ||
      (expectsOutline && (!outline || outline.drawing !== owner.row)) ||
      sheet?.ordinal !== placement.pageOrdinal ||
      sheet.section !== (placement.sheetSection ?? placement.section) ||
      (!owner.header && placement.sheetSection !== undefined) ||
      placement.hostParagraph !== owner.row.hostParagraph ||
      placement.anchorUnit !== owner.row.anchorUnit ||
      !matchingFill(owner.fill, placement.fill) ||
      (owner.fill.state !== 'none' && placement.behindTextbox) ||
      !frame ||
      !dimensions.every(
        (field) =>
          Number.isFinite(frame[field]) &&
          (!expectsOutline || frame[field] === outline.origin?.[field]),
      ) ||
      frame.width <= 0 ||
      frame.height <= 0
    )
      throw Error(`PrintTextboxPaintIncomplete:${key}`);
    const source = owner.row.source;
    const half = expectsOutline ? hwpUnitPixels(source.stroke.width) / 2 : 0;
    // Allow for six-decimal rotation rounding in the orthogonal miter bound.
    const strokeExtent = owner.empty ? half * (Math.SQRT2 + 1e-5) : half;
    const corners = expectsOutline
      ? drawingOutlinePoints(source, outline.origin)
      : [
          [frame.x, frame.y],
          [frame.x + frame.width, frame.y + frame.height],
        ];
    if (
      !corners ||
      corners.some(
        ([x, y]) =>
          !printBoundsContain(
            sheet,
            x - strokeExtent,
            y - strokeExtent,
            x + strokeExtent,
            y + strokeExtent,
          ),
      )
    )
      throw Error(`PrintTextboxOutsidePaper:${key}`);
    const text = textRows.get(owner.text.paragraph);
    if (
      owner.empty
        ? !verifyEmptyTextbox(
            owner,
            placement,
            text,
            layout?.pages?.[placement.pageOrdinal],
            emptyHosts.get(owner.row.section + ':' + owner.row.hostParagraph),
          )
        : !text || !sameTextRow(text, owner.text, placement.pageOrdinal, frame)
    )
      throw Error(`PrintTextboxPaintIncomplete:${key}`);
    const bounds = [
      Math.min(frame.x, ...corners.map(([x]) => x - half)),
      Math.min(frame.y, ...corners.map(([, y]) => y - half)),
      Math.max(frame.x + frame.width, ...corners.map(([x]) => x + half)),
      Math.max(frame.y + frame.height, ...corners.map(([, y]) => y + half)),
    ];
    if (
      owner.header
        ? !verifyPrintHeaderTextbox(
            owner.header,
            placement,
            text,
            bounds,
            layout,
            selectedPages.get(printDrawingKey(placement)),
            headerTableOverhangs,
          )
        : placement.pageArea !== undefined || text.pageArea !== undefined
    )
      throw Error(`PrintTextboxPageAreaUnverified:${key}`);
    if (
      owner.bodyCell &&
      !verifyPrintBodyTableCellTextbox(owner.bodyCell, placement, text, bounds, layout)
    )
      throw Error(`PrintTextboxTableCellUnverified:${key}`);
    const scene = scenes[placement.pageOrdinal];
    const field = text.hwpxHeaderTextboxPageField;
    const pageNumber = owner.pageField && layout.pages[placement.pageOrdinal]?.number;
    if (
      owner.pageField
        ? !Number.isSafeInteger(pageNumber) ||
          field?.unit !== owner.pageField.unit ||
          field.text !== String(pageNumber)
        : field !== undefined
    )
      throw Error(`PrintTextboxPageNumberUnverified:${key}`);
    if (owner.fill.state !== 'none') scene.fills.push(placement);
    if (outline) {
      scene.outlines.push(outline);
      scene.outlineParts.set(outline, `${key}:outline`);
    }
    if (owner.empty) scene.emptyRows.add(text);
    else scene.rows.set(text, { key, frame, part: 'text', ...(field ? { number: field } : {}) });
    if (owner.caption) {
      const row = textRows.get(owner.caption.paragraph);
      const caption = placement.captionRectangle;
      if (
        !row ||
        !caption ||
        !dimensions.every((field) => Number.isFinite(caption[field])) ||
        caption.width <= 0 ||
        caption.height <= 0 ||
        caption.y < frame.y + frame.height ||
        !printBoundsContain(
          sheet,
          caption.x,
          caption.y,
          caption.x + caption.width,
          caption.y + caption.height,
        ) ||
        !sameTextRow(row, owner.caption, placement.pageOrdinal, caption)
      )
        throw Error(`PrintTextboxCaptionPaintIncomplete:${key}`);
      scene.rows.set(row, { key, frame: caption, part: 'caption', number: owner.caption.number });
    } else if (placement.captionRectangle) {
      throw Error(`PrintTextboxCaptionPaintIncomplete:${key}`);
    }
    pending.delete(key);
  }
  if (pending.size) throw Error(`PrintTextboxPaintIncomplete:${pending.keys().next().value}`);
  return scenes;
}

export function assertPrintTextboxGlyph(bounds, geometry, x, y) {
  const { key, frame } = bounds;
  const {
    actualBoundingBoxLeft,
    actualBoundingBoxRight,
    actualBoundingBoxAscent,
    actualBoundingBoxDescent,
  } = geometry.metrics;
  const scale = geometry.horizontalScale * geometry.calibration;
  const left = x - actualBoundingBoxLeft * scale;
  const right = x + actualBoundingBoxRight * scale;
  const top = y - actualBoundingBoxAscent;
  const bottom = y + actualBoundingBoxDescent;
  if (!printBoundsContain(frame, left, top, right, bottom))
    throw Error(`PrintTextboxGlyphOutsideFrame:${key}`);
  assertClearOfPictures(bounds, left, top, right, bottom);
}

function assertClearOfPictures(
  { key, excluded, pictures },
  left,
  top,
  right,
  bottom,
  shade = false,
) {
  if (excluded || pictures) {
    const overlaps = ([l, t, r, b]) => left < r && right > l && top < b && bottom > t;
    // The following line's shade starts at a cumulative row offset. The
    // inline bitmap ends at anchor + height. At a shared edge these two
    // sums can differ by one floating-point step. Keep glyph ink and
    // floating pictures strict, and check every other inline bitmap.
    const coversInline = (picture) =>
      overlaps(picture) && (!shade || picture[3] - top > Math.abs(top) * Number.EPSILON);
    if ((excluded && overlaps(excluded)) || pictures?.some(coversInline))
      throw Error(`PrintCellPictureTextOverlap:${key}`);
  }
}

export function assertPrintTextboxShade(bounds, color, x, y, width, height) {
  const { key, frame } = bounds;
  if (
    typeof color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(color) ||
    !printBoundsContain(frame, x, y, x + width, y + height)
  )
    throw Error(`PrintTextboxShadeOutsideFrame:${key}`);
  assertClearOfPictures(bounds, x, y, x + width, y + height, true);
}
