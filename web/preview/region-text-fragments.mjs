import { createLetterSegmenter, segmentTexts } from './text-boundary-platform.mjs';
// 같은 줄의 분리된 영역을 순서대로 소비합니다.
import { isHardLineBreak } from './hard-line-break.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { createTabRowState } from './tab-row-state.mjs';
import { createTextLineWidth } from './text-line-width.mjs';
import { createLineBreaker } from './line-break-rules.mjs';
import { lineRoom } from './paragraph-geometry.mjs';
export function regionTextFragments(
  text,
  startUnit,
  regions,
  measure,
  {
    numberPrefix = null,
    allowFirstOverflow = false,
    minimumTextHeight = 20,
    paragraphShape = null,
  } = {},
) {
  if (!Number.isFinite(minimumTextHeight) || minimumTextHeight < 0)
    throw new RangeError('InvalidTextMeasurement');
  if (
    typeof text !== 'string' ||
    !Number.isInteger(startUnit) ||
    startUnit < 0 ||
    startUnit > text.length
  )
    throw new RangeError('InvalidFragmentStart');
  const segments = createLetterSegmenter();
  if (
    startUnit !== text.length &&
    segments.segment(text).containing(startUnit)?.index !== startUnit
  )
    throw new RangeError('InvalidFragmentStart');
  let previousEnd = -Infinity;
  for (const region of regions) {
    if (
      ![region.x, region.width, region.x + region.width].every(Number.isFinite) ||
      region.width < 0 ||
      region.x < previousEnd
    )
      throw new RangeError('InvalidFragmentRegions');
    previousEnd = region.x + region.width;
  }
  const parts = segmentTexts(segments.segment(text.slice(startUnit)));
  const fragments = [];
  let unit = startUnit;
  if (
    numberPrefix !== null &&
    (typeof numberPrefix.text !== 'string' ||
      !Number.isFinite(numberPrefix.width) ||
      numberPrefix.width < 0 ||
      !Number.isFinite(numberPrefix.height) ||
      numberPrefix.height <= 0)
  )
    throw new RangeError('InvalidTextMeasurement');
  // 머리표나 번호를 줄지는 부르는 쪽이 정한다.
  let pendingPrefix = numberPrefix;
  let next = 0;
  for (const region of regions) {
    const prefix = pendingPrefix;
    if (prefix && prefix.width > region.width) continue;
    const begin = unit,
      first = next,
      stepped = Math.min(region.width, lineRoom(region.width));
    // Read again when the line turns out to end before the character that no longer fits.
    const read = (lineEnd) => {
      let value = '',
        textHeight = prefix?.height ?? 0,
        spacingBasisHeight = prefix?.height ?? 0,
        inlineSpacing = false,
        fragmentWidth = region.width;
      unit = begin;
      next = first;
      const boundaries = [{ unit, x: prefix?.width ?? 0 }],
        lineWidth = createTextLineWidth(boundaries, prefix?.width ?? 0),
        breaker = createLineBreaker({ paragraphShape }, text, 0, prefix),
        tabs = createTabRowState();
      const fragment = () => ({
        x: region.x,
        width: fragmentWidth,
        text: value,
        startUnit: begin,
        endUnit: unit,
        boundaries,
        textHeight,
        ...(prefix ? { numberPrefix: prefix } : {}),
        ...(inlineSpacing ? { spacingBasisHeight } : {}),
        ...tabs.fields(),
      });
      while (next < parts.length && unit < lineEnd) {
        const segment = parts[next];
        if (isHardLineBreak(segment)) {
          const emptyHeight = textMeasurement(measure('', unit)).height;
          textHeight = Math.max(textHeight, emptyHeight);
          spacingBasisHeight = Math.max(spacingBasisHeight, emptyHeight);
          value += segment;
          unit += segment.length;
          lineWidth.hardBreak(unit);
          return {
            fragment: { ...fragment(), textHeight: Math.max(minimumTextHeight, textHeight) },
            hardBreak: true,
          };
        }
        // Where the letter begins matters to a tab, which reaches for a place in the column.
        const measured = measure(segment, unit, {
          x: region.x + lineWidth.nextX(),
          naturalX: tabs.naturalX(),
        });
        const width = typeof measured === 'number' ? measured : measured?.width;
        const height = typeof measured === 'number' ? 20 : measured?.height;
        if (!Number.isFinite(width) || width < 0) throw new RangeError('InvalidTextMeasurement');
        if (!Number.isFinite(height) || height <= 0) throw new RangeError('InvalidTextMeasurement');
        const basis =
          measured?.spacingBasisHeight === undefined ? height : measured.spacingBasisHeight;
        if (!Number.isFinite(basis) || basis <= 0) throw new RangeError('InvalidTextMeasurement');
        // An object as wide as the column is alone on its line and fits there.
        // Zero-width control units keep the first object's full line width.
        const firstObject =
          measured?.spacingBasisHeight !== undefined &&
          lineWidth.width() === 0 &&
          lineWidth.nextX() === 0;
        const room = value && !firstObject ? stepped : region.width;
        const hangs = breaker.hangs(segment, lineWidth, measured, room, unit);
        if (!hangs && breaker.overflows(lineWidth, measured, room)) {
          const end = value ? breaker.end(boundaries, unit) : unit;
          if (end < unit) return read(end);
          if (!allowFirstOverflow || value || unit !== startUnit) break;
          fragmentWidth = lineWidth.probe(measured);
        }
        tabs.add(measured, unit, lineWidth.nextX());
        value += segment;
        unit += segment.length;
        next++;
        textHeight = Math.max(textHeight, height);
        spacingBasisHeight = Math.max(spacingBasisHeight, basis);
        inlineSpacing ||= measured?.spacingBasisHeight !== undefined;
        breaker.add(segment, measured);
        lineWidth.add(measured, unit, hangs);
      }
      return value || (prefix && next === parts.length && region.width > 0)
        ? { fragment: fragment() }
        : {};
    };
    const line = read(Infinity);
    if (line.fragment) {
      fragments.push(line.fragment);
      pendingPrefix = null;
    }
    if (line.hardBreak) return { fragments, endUnit: unit, complete: false, hardBreak: true };
    if (next === parts.length) break;
  }
  return { fragments, endUnit: unit, complete: unit === text.length };
}
