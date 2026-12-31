import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { createLetterSegmenter, segmentTexts } from './text-boundary-platform.mjs';
// Logical grapheme flow consumed by page layout; not full Hancom text shaping.
import { DEFAULT_ROW_HEIGHT, DEFAULT_TEXT_HEIGHT, TEXT_TOP } from './row-geometry.mjs';
import {
  lineRoom,
  paragraphLineGeometry,
  paragraphSpacePixels,
  paragraphLineAdvance,
} from './paragraph-geometry.mjs';
import { paragraphPictureFlow } from './paragraph-picture-flow.mjs';
import { textMeasurement, measureDisplayRun } from './text-measurement.mjs';
import { markerLineGeometry, paragraphMarkerPlan } from './paragraph-marker.mjs';
import { firstLineUnit } from './paragraph-slice.mjs';
import { measureAutomaticNumberPrefix } from './automatic-number-prefix.mjs';
import { isHardLineBreak } from './hard-line-break.mjs';
import { alignTextRow } from './line-alignment.mjs';
import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { tabLineContext } from './tab-line-context.mjs';
import { createTabRowState } from './tab-row-state.mjs';
import { compactTerminalTextFlow } from './terminal-text-flow.mjs';
import { createTextLineWidth, holdsWidth } from './text-line-width.mjs';
import { hwp5ParagraphBeforeGap } from './hwp5-paragraph-before-gap.mjs';
import { inlineObjectLineAdvance } from './inline-object-line-advance.mjs';
import { createLineBreaker } from './line-break-rules.mjs';
import { numberMarks } from './automatic-number-text.mjs';
export { displayRunText } from './text-measurement.mjs';
export const FONT = '16px system-ui, sans-serif';
/** Titles beside the text, in the units of the same family. */
export const LABEL_SIZE = 13;
export const LABEL_FONT = `${LABEL_SIZE}px system-ui, sans-serif`;
export const LINE_HEIGHT = DEFAULT_ROW_HEIGHT;
// Current-source tabs and diagnosed prototype fallbacks share the same flow.
export function layoutContent(
  content,
  width,
  measure,
  maxRows = DISPLAY_BOUNDS.maxRows,
  {
    documentBody = false,
    noWrap = false,
    compactLines = false,
    compactTerminalAdvance = true,
    includeTerminalAfter = true,
  } = {},
) {
  if (!Number.isFinite(width) || width <= 0 || !Number.isInteger(maxRows) || maxRows < 1)
    throw new RangeError('InvalidLayoutBounds');
  if (typeof includeTerminalAfter !== 'boolean' || typeof compactTerminalAdvance !== 'boolean')
    throw new RangeError('InvalidLayoutBounds');
  const rows = [];
  const segments = createLetterSegmenter();
  let limited = content.limited,
    height = 0,
    spatialRows = false;
  const flowPictures = [...(content.placedPictures ?? [])];
  const push = (row, paragraph) => {
    row = alignTextRow(row, { lastLine: row.lastLine === true, paragraph });
    if (rows.length >= maxRows) {
      limited = true;
      if (row.kind !== 'gap')
        for (const r of rows)
          if (r.section === row.section && r.paragraph === row.paragraph) {
            r.editable = false;
            r.selectable = false;
          }
      return false;
    }
    row.y = height;
    row.textHeight ??= DEFAULT_TEXT_HEIGHT;
    row.height ??=
      compactLines && row.kind === 'text'
        ? row.textHeight
        : Math.max(LINE_HEIGHT, row.textHeight + TEXT_TOP);
    if (compactLines && row.kind === 'text') row.textTop = 0;
    if (row.kind === 'text')
      row.height =
        row.spacingBasisHeight === undefined
          ? paragraphLineAdvance(row.paragraphShape, row.textHeight, row.height)
          : inlineObjectLineAdvance(
              row.paragraphShape,
              row.textHeight,
              row.spacingBasisHeight,
              row.height,
            );
    if (!Number.isFinite(row.height) || !Number.isFinite(height + row.height))
      throw new RangeError('InvalidLayoutBounds');
    if (rows.length) rows[rows.length - 1] = hwp5ParagraphBeforeGap(rows.at(-1), row, paragraph);
    height += row.height;
    rows.push(row);
    return true;
  };
  const reuse = measure.paragraphFlowReuse?.scope(content, width, {
    documentBody,
    noWrap,
    compactLines,
    compactTerminalAdvance,
    includeTerminalAfter,
  });
  outer: for (const p of content.paragraphs) {
    const startRow = rows.length,
      startHeight = height;
    const marker = paragraphMarkerPlan(p, width, measure);
    // 번호는 다른 문단이 바뀌어도 달라지므로 문단만 보고 저장한 줄을 쓰지 않는다.
    const cached = p.numberingLabel
      ? null
      : reuse?.lookup(p, maxRows - rows.length, flowPictures, p === content.paragraphs.at(-1));
    if (cached?.value) {
      for (const row of cached.value.rows) rows.push({ ...row, y: row.y + height });
      height += cached.value.height;
      continue;
    }
    const sourceStart = p.textStartUnit ?? 0;
    const opening = firstLineUnit(p);
    if (
      !Number.isSafeInteger(sourceStart) ||
      sourceStart < 0 ||
      sourceStart > Number.MAX_SAFE_INTEGER - p.text.length
    )
      throw new RangeError('InvalidLayoutBounds');
    let paragraphFlowed = false;
    for (const [value, kind] of [
      [p.memoLabel ?? p.label, 'label'],
      [p.text, 'text'],
    ]) {
      if (documentBody && kind === 'label') continue;
      if (kind === 'text') {
        const flow = paragraphPictureFlow(
          content,
          p,
          width,
          height,
          (text, paragraph, unit, rowKind) =>
            measureDisplayRun(text, paragraph, unit, rowKind, measure),
          maxRows - rows.length,
          flowPictures,
          content.pictureFlowContext,
          {
            includeTerminalAfter: includeTerminalAfter || p !== content.paragraphs.at(-1),
            compactTerminal: compactLines && p === content.paragraphs.at(-1),
          },
        );
        if (flow && flow.rows.length <= maxRows - rows.length) {
          for (const row of flow.rows)
            rows.push({
              ...row,
              kind: 'text',
              section: p.section,
              paragraph: p.paragraph,
              editable: p.editable,
              selectable: p.editable || p.selectable,
              paragraphShape: p.paragraphShape,
            });
          height += flow.height;
          spatialRows = true;
          flowPictures.push(...flow.pictures);
          paragraphFlowed = true;
          continue;
        }
      }
      const before = kind === 'text' ? paragraphSpacePixels(p.paragraphShape?.before) : 0;
      if (
        before > 0 &&
        !push({
          text: '',
          kind: 'gap',
          height: before,
          paragraphBefore: true,
          section: p.section,
          paragraph: p.paragraph,
        })
      )
        break outer;
      const firstUnit = kind === 'text' ? sourceStart : 0;
      let numberPrefix =
        kind === 'text'
          ? ((firstUnit === opening ? marker?.prefix : null) ??
            measureAutomaticNumberPrefix(p, firstUnit, measure))
          : null;
      // Document body height comes from each run, not the first run or a UI floor.
      // Empty/hard-break rows are measured explicitly below.
      const documentMetrics =
        kind === 'text' &&
        documentBody &&
        (usesDocumentFontMetrics(content.format) ||
          usesDocumentFontMetrics(p.paragraphShape?.spacingFormat));
      const initialHeight = documentMetrics
        ? 0
        : compactLines && kind === 'text'
          ? textMeasurement(measure('', p, firstUnit, kind)).height
          : DEFAULT_TEXT_HEIGHT;
      let startUnit = firstUnit,
        lineEnd = Infinity;
      let line, textHeight, boundaries, spacingBasisHeight, hasInlineSpacing, lineWidth;
      let tabs, breaker;
      const beginLine = (prefix) => {
        line = '';
        numberPrefix = prefix;
        textHeight = Math.max(initialHeight, prefix?.height ?? 0);
        spacingBasisHeight = textHeight;
        hasInlineSpacing = false;
        boundaries = [{ unit: startUnit, x: prefix?.width ?? 0 }];
        lineWidth = createTextLineWidth(boundaries, prefix?.width ?? 0);
        tabs = createTabRowState();
        breaker = createLineBreaker(p, p.text, sourceStart, prefix);
      };
      beginLine(numberPrefix);
      const geometry = () =>
        kind === 'text'
          ? marker
            ? markerLineGeometry(marker, startUnit === opening, lineWidth.width())
            : paragraphLineGeometry(
                p.paragraphShape,
                width,
                lineWidth.width(),
                startUnit === opening,
              )
          : { x: 0, width };
      const markerFrame = () => (startUnit === opening ? marker?.first : marker?.following);
      const row = () => ({
        text: line,
        kind,
        section: p.section,
        paragraph: p.paragraph,
        editable: kind === 'text' && p.editable,
        selectable: kind === 'text' && !p.clipped && (p.editable || p.selectable),
        startUnit,
        endUnit: startUnit + line.length,
        boundaries,
        textHeight,
        ...(hasInlineSpacing ? { spacingBasisHeight } : {}),
        ...(documentMetrics ? { textTop: 0 } : {}),
        paragraphShape: p.paragraphShape,
        paragraphX: geometry().x,
        paragraphReferenceX:
          kind === 'text'
            ? paragraphLineGeometry(
                { ...p.paragraphShape, alignment: 0 },
                width,
                lineWidth.width(),
                startUnit === opening,
              ).x
            : 0,
        width: geometry().width,
        ...(kind === 'text' && opening ? { firstLineUnit: opening } : {}),
        ...(kind === 'text' ? numberMarks(p, startUnit, startUnit + line.length) : {}),
        ...(numberPrefix ? { numberPrefix } : {}),
        ...tabs.fields(),
      });
      const parts = segmentTexts(segments.segment(value));
      const endLine = () => {
        if (!push(row(), p)) return false;
        startUnit += line.length;
        lineEnd = Infinity;
        beginLine(null);
        return true;
      };
      for (let next = 0, first = 0; next < parts.length; next++) {
        const segment = parts[next],
          unit = startUnit + line.length;
        if (kind === 'text' && isHardLineBreak(segment)) {
          // Keep source units and selection boundaries, but no painted glyph.
          const breakHeight = textMeasurement(measure('', p, unit, kind)).height;
          textHeight = Math.max(textHeight, breakHeight);
          spacingBasisHeight = Math.max(spacingBasisHeight, breakHeight);
          line += segment;
          lineWidth.hardBreak(startUnit + line.length);
          if (!endLine()) break outer;
          first = next + 1;
          continue;
        }
        const measureSegment = (nextX, options) =>
          measureDisplayRun(
            segment,
            p,
            startUnit + line.length,
            kind,
            measure,
            segment === '\t'
              ? tabLineContext(p, width, nextX, startUnit, { ...options, frame: markerFrame() })
              : undefined,
          );
        let measured = measureSegment(lineWidth.nextX(), { naturalX: tabs.naturalX() });
        const lineRoomWidth = geometry().width;
        const available = lineRoom(lineRoomWidth);
        const hangs =
          kind === 'text' && breaker.hangs(segment, lineWidth, measured, available, unit);
        // The first mark is the anchor of a floating object. Even without
        // ink it takes a line when the next inline object exceeds the cell.
        const markBeforeWideObject =
          kind === 'text' &&
          p.tableCell &&
          (p.paragraphShape?.spacingFormat === 'hwpx' ||
            (p.paragraphShape?.spacingFormat === 'hwp5' &&
              !p.structuralAnchors?.some((anchor) => anchor.unit === 0))) &&
          startUnit === 0 &&
          line === '\ufffc' &&
          segment === '\ufffc' &&
          measured.spacingBasisHeight !== undefined &&
          measured.width > lineRoomWidth + 1e-8;
        const ends =
          unit >= lineEnd ||
          (!noWrap &&
            (holdsWidth(boundaries) || markBeforeWideObject) &&
            !hangs &&
            breaker.overflows(lineWidth, measured, available));
        if (ends) {
          const end = unit >= lineEnd || kind !== 'text' ? unit : breaker.end(boundaries, unit);
          if (end < unit) {
            // The line ends before what was read last. Read it again up to there.
            lineEnd = end;
            beginLine(numberPrefix);
            next = first - 1;
            continue;
          }
          if (!endLine()) break outer;
          first = next;
          if (segment === '\t') measured = measureSegment(lineWidth.nextX());
        }
        tabs.add(measured, startUnit + line.length, lineWidth.nextX());
        line += segment;
        textHeight = Math.max(textHeight, measured.height);
        spacingBasisHeight = Math.max(
          spacingBasisHeight,
          measured.spacingBasisHeight ?? measured.height,
        );
        hasInlineSpacing ||= measured.spacingBasisHeight !== undefined;
        breaker.add(segment, measured);
        lineWidth.add(measured, startUnit + line.length, hangs);
      }
      if (kind === 'text' && !line.length)
        textHeight = Math.max(textHeight, textMeasurement(measure('', p, startUnit, kind)).height);
      if (!push({ ...row(), lastLine: true }, p)) break outer;
    }
    const after =
      paragraphFlowed || (!includeTerminalAfter && p === content.paragraphs.at(-1))
        ? 0
        : paragraphSpacePixels(p.paragraphShape?.after);
    if (
      after > 0 &&
      !push({ text: '', kind: 'gap', height: after, section: p.section, paragraph: p.paragraph })
    )
      break;
    if (!documentBody && !push({ text: '', kind: 'gap' })) break;
    if (cached?.store && !paragraphFlowed && !limited)
      cached.store(rows, height - startHeight, startRow, startHeight);
  }
  const flow = {
    rows,
    limited,
    height,
    ...(spatialRows ? { spatialRows } : {}),
    ...(flowPictures.length ? { flowPictures } : {}),
  };
  const pictureExtent = compactLines
    ? flowPictures.reduce(
        (end, picture) =>
          [0, 1].includes(picture.flow?.textWrap)
            ? Math.max(
                end,
                (picture.flowRectangle ?? picture.rectangle).y +
                  (picture.flowRectangle ?? picture.rectangle).height,
              )
            : end,
        0,
      )
    : 0;
  return compactLines && compactTerminalAdvance
    ? compactTerminalTextFlow(flow, pictureExtent)
    : flow;
}
