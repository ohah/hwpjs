import { createLetterSegmenter } from './text-boundary-platform.mjs';
import { DEFAULT_ROW_HEIGHT, DEFAULT_TEXT_HEIGHT, TEXT_TOP } from './row-geometry.mjs';
import { lineRoom, paragraphLineGeometry, paragraphLineAdvance } from './paragraph-geometry.mjs';
import { measureDisplayRun, textMeasurement } from './text-measurement.mjs';
import { markerLineGeometry, paragraphMarkerPlan } from './paragraph-marker.mjs';
import { firstLineUnit } from './paragraph-slice.mjs';
import { measureAutomaticNumberPrefix } from './automatic-number-prefix.mjs';
import { isHardLineBreak } from './hard-line-break.mjs';
import { alignTextRow } from './line-alignment.mjs';
import { tabLineContext } from './tab-line-context.mjs';
import { createTabRowState } from './tab-row-state.mjs';
import { createTextLineWidth, holdsWidth } from './text-line-width.mjs';
import { inlineObjectLineAdvance } from './inline-object-line-advance.mjs';
import { createLineBreaker } from './line-break-rules.mjs';
import { numberMarks } from './automatic-number-text.mjs';

/** One measured line from a source UTF-16 boundary, independent of page state. */
export function nextTextRow(paragraph, startUnit, width, measure, options = {}) {
  const {
    minimumTextHeight = DEFAULT_TEXT_HEIGHT,
    endUnit = paragraph.text.length,
    markerPlan,
    lineEnd = endUnit,
  } = options;
  if (
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isInteger(startUnit) ||
    startUnit < 0 ||
    startUnit > paragraph.text.length
  )
    throw new RangeError('InvalidLayoutBounds');
  const segments = createLetterSegmenter().segment(paragraph.text);
  if (!Number.isInteger(endUnit) || endUnit < startUnit || endUnit > paragraph.text.length)
    throw new RangeError('InvalidLayoutBounds');
  if (startUnit < paragraph.text.length && segments.containing(startUnit)?.index !== startUnit)
    throw new RangeError('InvalidTextBoundary');
  if (endUnit < paragraph.text.length && segments.containing(endUnit)?.index !== endUnit)
    throw new RangeError('InvalidTextBoundary');
  const marker =
    markerPlan === undefined ? paragraphMarkerPlan(paragraph, width, measure) : markerPlan;
  const firstLine = startUnit === firstLineUnit(paragraph);
  const numberPrefix =
    marker && firstLine
      ? marker.prefix
      : measureAutomaticNumberPrefix(paragraph, startUnit, measure);
  const lineGeometry = (measured) =>
    marker
      ? markerLineGeometry(marker, firstLine, measured)
      : paragraphLineGeometry(paragraph.paragraphShape, width, measured, firstLine);
  if (!Number.isFinite(minimumTextHeight) || minimumTextHeight < 0)
    throw new RangeError('InvalidLayoutBounds');
  const emptyHeight =
    minimumTextHeight === 0
      ? textMeasurement(measure('', paragraph, startUnit, 'text')).height
      : minimumTextHeight;
  let text = '',
    textHeight = Math.max(emptyHeight, numberPrefix?.height ?? 0);
  let spacingBasisHeight = textHeight,
    hasInlineSpacing = false;
  const breaker = createLineBreaker(paragraph, paragraph.text, 0, numberPrefix);
  const boundaries = [{ unit: startUnit, x: numberPrefix?.width ?? 0 }];
  const lineWidth = createTextLineWidth(boundaries, numberPrefix?.width ?? 0);
  const tabs = createTabRowState();
  for (const part of segments.from?.(startUnit) ?? segments) {
    if (part.index < startUnit) continue;
    if (part.index >= lineEnd) break;
    if (isHardLineBreak(part.segment)) {
      const breakHeight = textMeasurement(measure('', paragraph, part.index, 'text')).height;
      textHeight = Math.max(textHeight, breakHeight);
      spacingBasisHeight = Math.max(spacingBasisHeight, breakHeight);
      text += part.segment;
      lineWidth.hardBreak(part.index + part.segment.length);
      break;
    }
    const measurement = measureDisplayRun(
      part.segment,
      paragraph,
      part.index,
      'text',
      measure,
      part.segment === '\t'
        ? tabLineContext(paragraph, width, lineWidth.nextX(), startUnit, {
            endUnit,
            naturalX: tabs.naturalX(),
            ...(marker ? { frame: firstLine ? marker.first : marker.following } : {}),
          })
        : undefined,
    );
    const available = lineRoom(lineGeometry(lineWidth.width()).width);
    const hangs = breaker.hangs(part.segment, lineWidth, measurement, available, part.index);
    if (holdsWidth(boundaries) && !hangs && breaker.overflows(lineWidth, measurement, available)) {
      const end = breaker.end(boundaries, part.index);
      if (end === part.index) break;
      return nextTextRow(paragraph, startUnit, width, measure, { ...options, lineEnd: end });
    }
    tabs.add(measurement, part.index, lineWidth.nextX());
    text += part.segment;
    textHeight = Math.max(textHeight, measurement.height);
    spacingBasisHeight = Math.max(
      spacingBasisHeight,
      measurement.spacingBasisHeight ?? measurement.height,
    );
    hasInlineSpacing ||= measurement.spacingBasisHeight !== undefined;
    breaker.add(part.segment, measurement);
    lineWidth.add(measurement, part.index + part.segment.length, hangs);
  }
  const geometry = lineGeometry(lineWidth.width());
  return alignTextRow(
    {
      kind: 'text',
      section: paragraph.section,
      paragraph: paragraph.paragraph,
      text,
      startUnit,
      endUnit: startUnit + text.length,
      boundaries,
      textHeight,
      ...(hasInlineSpacing ? { spacingBasisHeight } : {}),
      height: hasInlineSpacing
        ? inlineObjectLineAdvance(
            paragraph.paragraphShape,
            textHeight,
            spacingBasisHeight,
            Math.max(DEFAULT_ROW_HEIGHT, textHeight + TEXT_TOP),
          )
        : paragraphLineAdvance(
            paragraph.paragraphShape,
            textHeight,
            Math.max(DEFAULT_ROW_HEIGHT, textHeight + TEXT_TOP),
          ),
      paragraphShape: paragraph.paragraphShape,
      paragraphX: geometry.x,
      width: geometry.width,
      ...(numberPrefix ? { numberPrefix } : {}),
      ...numberMarks(paragraph, startUnit, startUnit + text.length),
      ...tabs.fields(),
      // Without a floor the line is as tall as its letters, which begin at its top.
      ...(minimumTextHeight === 0 ? { textTop: 0 } : {}),
      editable: paragraph.editable,
      selectable: !paragraph.clipped && (paragraph.editable || paragraph.selectable),
    },
    { lastLine: startUnit + text.length === paragraph.text.length, paragraph },
  );
}
