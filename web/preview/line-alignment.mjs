import { retainedPrefixWidth } from './line-break-rules.mjs';
import { isHardLineBreak } from './hard-line-break.mjs';
import { paragraphAlignmentKey } from './paragraph-alignments.mjs';
import { lineVisibleEndUnit } from './line-visible-end.mjs';
import { tabAlignmentPrefix } from './tab-alignment-prefix.mjs';
import { boundaryGlyphWidth } from './text-line-width.mjs';
import { squeezeCaptionRow } from './caption-squeeze-row.mjs';

/** The places after `boundary` that share what is left. `bare` tells the marks that are no letters. */
function slotsAfter(parts, end, alignment, boundary, bare) {
  const spaces = parts
    .slice(boundary, end - 1)
    .flatMap((part, index) => (part === ' ' ? [boundary + index + 1] : []));
  if (alignment !== 'DISTRIBUTE' && (alignment !== 'JUSTIFY' || spaces.length)) return spaces;
  const letters = [];
  for (let index = boundary; index < end; index++) if (!bare[index]) letters.push(index);
  return letters.slice(1);
}

/** The spaces between the words of a line that was filled by narrowing them share the rest. */
function narrowSpaces(row) {
  const points = row.boundaries;
  const visibleEnd = lineVisibleEndUnit(row.text, row.startUnit);
  const spaces = new Map();
  let total = 0,
    right = retainedPrefixWidth(row.numberPrefix);
  for (let index = 1; index < points.length && points[index].unit <= visibleEnd; index++) {
    const before = points[index - 1];
    const text = row.text.slice(before.unit - row.startUnit, points[index].unit - row.startUnit);
    if (text === ' ') {
      if (!right) continue;
      spaces.set(index, points[index].x - before.x);
      total += points[index].x - before.x;
    } else if (text.trim())
      right = Math.max(right, before.x + (boundaryGlyphWidth(before, points[index]) ?? 0));
  }
  const share = (right - row.width) / total;
  if (!(share > 1e-9 && share < 1)) return row;
  let removed = 0;
  const boundaries = points.map((point, index) => {
    removed += (spaces.get(index) ?? 0) * share;
    return {
      ...point,
      x: point.x - removed,
      ...(spaces.has(index) && Object.hasOwn(point, 'glyphWidth')
        ? { glyphWidth: point.glyphWidth * (1 - share) }
        : {}),
    };
  });
  return { ...row, boundaries };
}

/** Display spacing only; the native document and source offsets stay untouched. */
export function alignTextRow(row, { lastLine = false, paragraph } = {}) {
  if (row.kind === 'text' && row.paragraphShape?.lineBreak?.condense > 0 && row.boundaries?.length)
    row = narrowSpaces(row);
  if (row.kind === 'text' && row.paragraphShape?.lineBreak?.singleLine === true)
    row = squeezeCaptionRow(row) ?? row;
  const alignment = paragraphAlignmentKey(row.paragraphShape?.alignment);
  if (row.kind !== 'text' || !['JUSTIFY', 'DISTRIBUTE', 'DISTRIBUTE_SPACE'].includes(alignment))
    return row;
  const points = row.boundaries;
  const invalid = () => {
    throw new RangeError('InvalidLineAlignmentGeometry');
  };
  if (
    !Array.isArray(points) ||
    !points.length ||
    !Number.isFinite(row.width) ||
    row.width <= 0 ||
    typeof row.text !== 'string' ||
    !Number.isSafeInteger(row.startUnit) ||
    row.startUnit < 0 ||
    row.endUnit !== row.startUnit + row.text.length ||
    !Number.isSafeInteger(row.endUnit)
  )
    invalid();
  if (points[0]?.unit !== row.startUnit || points.at(-1)?.unit !== row.endUnit) invalid();
  for (const [index, point] of points.entries()) {
    if (
      !Number.isSafeInteger(point?.unit) ||
      !Number.isFinite(point?.x) ||
      point.x < 0 ||
      (index && (point.unit <= points[index - 1].unit || point.x < points[index - 1].x))
    )
      invalid();
  }
  if (points.length < 2) return row;
  const parts = points
    .slice(1)
    .map((point, index) =>
      row.text.slice(points[index].unit - row.startUnit, point.unit - row.startUnit),
    );
  const forced = parts.some(isHardLineBreak);
  if (alignment !== 'DISTRIBUTE' && (forced || (alignment === 'JUSTIFY' && lastLine))) return row;
  const visibleEnd = lineVisibleEndUnit(row.text, row.startUnit);
  const visible = points.findIndex((point) => point.unit === visibleEnd);
  if (visible < 2) return row;
  const glyphWidths = Array.from({ length: visible }, (_, index) => {
    const width = boundaryGlyphWidth(points[index], points[index + 1]);
    if (width === null) invalid();
    return width;
  });
  const occupied = glyphWidths.reduce(
    (right, width, index) =>
      parts[index].trim() ? Math.max(right, points[index].x + width) : right,
    0,
  );
  if (occupied >= row.width) return row;
  // What takes no room is no letter: the marks of sections, columns, fields and floating objects. An
  // object that stands in the line counts as one letter as wide as it is.
  const bare = glyphWidths.map((width, index) => width === 0 && parts[index].trim() !== '');
  let end = visible;
  while (end > 0 && (bare[end - 1] || !parts[end - 1].trim())) end--;
  // Nothing but such marks and spaces: no letter to move.
  if (!end) return row;
  let slots = slotsAfter(parts, end, alignment, 0, bare);
  if (!slots.length) return row;
  if (row.text.includes('\t')) {
    const prefix = tabAlignmentPrefix(row, paragraph, parts);
    if (prefix.state !== 'bound')
      return { ...row, alignmentUnavailable: 'UnsupportedAlignmentControl' };
    slots = slotsAfter(parts, end, alignment, prefix.boundary, bare);
    if (!slots.length) return row;
  }
  let increment = Infinity,
    shiftedSlots = 0;
  for (let index = 0; index < visible; index++) {
    while (shiftedSlots < slots.length && slots[shiftedSlots] <= index) shiftedSlots++;
    if (!parts[index].trim()) continue;
    const width = glyphWidths[index];
    const right = points[index].x + width;
    if (shiftedSlots) increment = Math.min(increment, (row.width - right) / shiftedSlots);
  }
  if (!Number.isFinite(increment) || increment < 0) invalid();
  if (increment === 0) return row;
  let slot = 0;
  const boundaries = points.map((point, index) => {
    while (slot < slots.length && slots[slot] <= index) slot++;
    const x = point.x + increment * slot;
    if (!Number.isFinite(x)) invalid();
    return { ...point, x };
  });
  return { ...row, boundaries };
}
