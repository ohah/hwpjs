import { graphemeUnits } from './text-input.mjs';
import { hasPlainLetters } from './text-boundary-platform.mjs';
import { boundaryGlyphWidth } from './text-line-width.mjs';

const tableFields = [
  'bandOrdinal',
  'tableIndex',
  'tableNode',
  'tableVerticalSource',
  'inlineTableFit',
  'inlineTableAnchor',
  'inlineTableAnchors',
  'inlineTables',
];
const placedFields = [
  'x',
  'y',
  'pageOrdinal',
  'columnOrdinal',
  'referenceBoxes',
  'transform',
  'pageClip',
];

export function isPositionedBodySource(row) {
  return Boolean(
    row && row.kind === 'text' && tableFields.every((field) => row[field] === undefined),
  );
}

export function positionedRowOwnerMatches(source, row) {
  return Boolean(
    source &&
    row &&
    row.kind === source.kind &&
    row.section === source.section &&
    row.paragraph === source.paragraph &&
    tableFields.every((field) => row[field] === source[field]),
  );
}

// 물리 줄의 조각은 원본 한 구간을 정확히 소비하며 표 식별자를 복제하지 않습니다.
export function positionedRowFragments(source, row, remaining) {
  const fail = (error) => ({ state: 'unavailable', error });
  const fragments = row?.positionedFragments,
    paragraph = source?.paragraphSource;
  if (
    !Array.isArray(fragments) ||
    !fragments.length ||
    source?.kind !== 'text' ||
    row.kind !== 'text' ||
    typeof paragraph?.text !== 'string' ||
    source.section !== row.section ||
    source.paragraph !== row.paragraph ||
    paragraph.section !== source.section ||
    paragraph.paragraph !== source.paragraph ||
    !Number.isFinite(row.height) ||
    row.height <= 0 ||
    !Number.isSafeInteger(source.startUnit) ||
    row.startUnit !== source.startUnit ||
    !Number.isSafeInteger(row.endUnit)
  )
    return fail('InvalidPositionedRowFragments');
  if (!Number.isSafeInteger(remaining) || remaining < fragments.length)
    return fail('PositionedRowFragmentLimit');
  if ([source, row].some((item) => tableFields.some((field) => item[field] !== undefined)))
    return fail('UnsupportedPositionedTableFragments');
  // Validate the whole paragraph, including marks just outside a fragment.
  // When each UTF-16 unit is a grapheme its offset is already its index.
  const boundaryIndex = hasPlainLetters(paragraph.text)
    ? null
    : new Map(graphemeUnits(paragraph.text).map((unit, index) => [unit, index]));
  const isBoundary = (unit) =>
    boundaryIndex
      ? boundaryIndex.has(unit)
      : Number.isSafeInteger(unit) && unit >= 0 && unit <= paragraph.text.length;
  const indexOf = (unit) => (boundaryIndex ? boundaryIndex.get(unit) : unit);
  const end = source.endUnit ?? paragraph.text.length;
  if (
    !Number.isSafeInteger(end) ||
    end > paragraph.text.length ||
    row.endUnit > end ||
    row.endUnit < source.startUnit ||
    !isBoundary(source.startUnit) ||
    !isBoundary(row.endUnit)
  )
    return fail('InvalidPositionedRowFragments');
  const result = [];
  let unit = source.startUnit;
  for (const fragment of fragments) {
    if (
      !fragment ||
      fragment.kind !== 'text' ||
      fragment.section !== source.section ||
      fragment.paragraph !== source.paragraph ||
      fragment.startUnit !== unit ||
      !Number.isSafeInteger(fragment.endUnit) ||
      fragment.endUnit < unit ||
      fragment.endUnit > row.endUnit ||
      !isBoundary(fragment.endUnit) ||
      fragment.text !== paragraph.text.slice(unit, fragment.endUnit) ||
      fragment.height !== row.height ||
      !Number.isFinite(fragment.textHeight) ||
      fragment.textHeight <= 0 ||
      !Number.isFinite(fragment.width) ||
      fragment.width <= 0 ||
      !Number.isFinite(fragment.paragraphX ?? 0) ||
      !Number.isFinite((fragment.paragraphX ?? 0) + fragment.width) ||
      placedFields.some((field) => fragment[field] !== undefined) ||
      tableFields.some((field) => fragment[field] !== undefined) ||
      fragment.positionedFragments !== undefined ||
      !Array.isArray(fragment.boundaries) ||
      fragment.boundaries.length !== indexOf(fragment.endUnit) - indexOf(unit) + 1
    )
      return fail('InvalidPositionedRowFragments');
    let previousUnit = unit - 1,
      previousX = -Infinity;
    // Trailing ordinary, fixed-width (HWP control 31), and full-width spaces have no ink.
    const visibleEnd =
      fragment.startUnit + fragment.text.replace(/[ \u2007\u3000\r\n]+$/u, '').length;
    for (const [index, boundary] of fragment.boundaries.entries()) {
      // The space after the last letter is not a part of the line.
      const before = fragment.boundaries[index - 1];
      const glyph = before ? boundaryGlyphWidth(before, boundary) : 0,
        right = before ? before.x + glyph : boundary?.x;
      // The last letter gives up its share of narrower letter spacing, which is half of it at most.
      const spacing = boundary?.glyphWidth === undefined ? 0 : glyph / 2;
      if (
        !boundary ||
        !isBoundary(boundary.unit) ||
        boundary.unit < unit ||
        boundary.unit > fragment.endUnit ||
        boundary.unit <= previousUnit ||
        !Number.isFinite(boundary.x) ||
        boundary.x < 0 ||
        boundary.x < previousX ||
        (boundary.unit <= visibleEnd && right > fragment.width + spacing + 1e-8)
      )
        return fail('InvalidPositionedRowFragments');
      previousUnit = boundary.unit;
      previousX = boundary.x;
    }
    if (
      fragment.boundaries[0].unit !== unit ||
      fragment.boundaries.at(-1).unit !== fragment.endUnit ||
      (fragment.endUnit === unit &&
        (fragments.length !== 1 ||
          row.endUnit !== source.startUnit ||
          unit !== paragraph.text.length))
    )
      return fail('InvalidPositionedRowFragments');
    const {
      positionedFragments: _,
      alignmentUnavailable: _staleAlignment,
      tabUnavailable: _staleTab,
      tabPlacements: _staleTabPlacements,
      ...carrier
    } = row;
    result.push({ ...carrier, ...fragment });
    unit = fragment.endUnit;
  }
  return unit === row.endUnit
    ? { state: 'expanded', rows: result }
    : fail('InvalidPositionedRowFragments');
}
