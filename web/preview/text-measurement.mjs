import { DEFAULT_TEXT_HEIGHT } from './row-geometry.mjs';
import { automaticNumberText } from './automatic-number-text.mjs';
import { isFieldMark } from './field-marks.mjs';
import { isPageControlAnchor, isStructuralAnchor } from './structural-anchor-units.mjs';
import { measureSourceTab } from './source-tab-measurement.mjs';
import { canPaintTabLeader } from './tab-leader-paint.mjs';

// Glyph substitution only; current-source tab advances are resolved below.
export const displayRunText = (
  text,
  paragraph,
  unit,
  kind,
  pageNumber = paragraph?.displayPageNumber,
) => {
  if (
    kind === 'text' &&
    paragraph?.printFormulaResult !== undefined &&
    ((unit === 0 && text === '«') || (unit === paragraph.text.length - 1 && text === '»'))
  )
    return '';
  // The mark keeps its unit for editing; like other controls it has no glyph and no width.
  if (kind === 'text' && (text === '«' || text === '»') && isFieldMark(paragraph, unit)) return '';
  // A literal soft hyphen is text. Only a control can disappear between letters.
  if (kind === 'text' && text === '\u00ad' && paragraph?.hyphenControls) {
    const marks = paragraph.hyphenControls;
    let lo = 0,
      hi = marks.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (marks[mid].unit < unit) lo = mid + 1;
      else hi = mid;
    }
    if (marks[lo]?.unit === unit) return '';
  }
  if (text === '\ufffc' && kind === 'text') {
    if (
      paragraph?.titleMarks?.some((mark) => mark.unit === unit) ||
      paragraph?.indexMarks?.some((mark) => mark.unit === unit) ||
      isStructuralAnchor(paragraph, unit) ||
      paragraph?.floatingPolygonUnits?.includes(unit) ||
      isPageControlAnchor(paragraph, unit)
    )
      return '';
    const number = automaticNumberText(paragraph, unit, pageNumber);
    if (number !== null) return number;
  }
  return text
    .replaceAll('\t', '    ')
    .replaceAll('\ufffc', '◇')
    .replaceAll('\r', '')
    .replaceAll('\n', '');
};
export function textMeasurement(value) {
  const width = typeof value === 'number' ? value : value?.width;
  const height = typeof value === 'number' ? DEFAULT_TEXT_HEIGHT : value?.height;
  if (!Number.isFinite(width) || width < 0 || !Number.isFinite(height) || height <= 0)
    throw new RangeError('InvalidTextMeasurement');
  const basis = typeof value === 'object' && value !== null ? value.spacingBasisHeight : undefined;
  const advance = typeof value === 'object' && value !== null ? value.advance : undefined;
  if (advance !== undefined && (!Number.isFinite(advance) || advance < 0))
    throw new RangeError('InvalidTextMeasurement');
  if (basis !== undefined && (!Number.isFinite(basis) || basis <= 0))
    throw new RangeError('InvalidTextMeasurement');
  return {
    width,
    height,
    ...(value?.fitGlyph === true ? { fitGlyph: true } : {}),
    ...(value?.wrapSpace === true ? { wrapSpace: true } : {}),
    ...(Number.isSafeInteger(value?.inlineEquationUnit)
      ? { inlineEquationUnit: value.inlineEquationUnit }
      : {}),
    ...(advance === undefined ? {} : { advance }),
    ...(basis === undefined ? {} : { spacingBasisHeight: basis }),
  };
}

export function measureDisplayRun(text, paragraph, unit, kind, measure, context) {
  const display = displayRunText(text, paragraph, unit, kind);
  const measured = textMeasurement(measure(display, paragraph, unit, kind));
  if (
    text === '\t' &&
    kind === 'text' &&
    paragraph &&
    (Object.hasOwn(paragraph, 'tabSources') ||
      paragraph.paragraphShape?.spacingFormat === 'hwpx' ||
      paragraph.tabDefinition)
  ) {
    const tab = measureSourceTab(paragraph, unit, context, (segment, position) =>
      textMeasurement(
        measure(displayRunText(segment, paragraph, position, kind), paragraph, position, kind),
      ),
    );
    if (tab.state !== 'placed') return { ...measured, tabUnavailable: tab.error };
    return {
      ...measured,
      width: tab.advance,
      sourceTab: tab,
      ...(!canPaintTabLeader(tab.leader) ? { tabUnavailable: 'UnsupportedTabLeaderPaint' } : {}),
    };
  }
  // An overwide inline object can already fill the line before its field ends.
  // Keep the closing control's caret unit without opening another line.
  if (kind === 'text' && text === '»' && display === '' && isFieldMark(paragraph, unit)) {
    const source = paragraph.wholeText ?? paragraph.text;
    if (unit === source.length - 1 && source[unit - 1] === '\ufffc')
      return { ...measured, width: 0, advance: 0, closesObjectField: true };
  }
  return text === '\ufffc' && display === '' ? { ...measured, width: 0 } : measured;
}
