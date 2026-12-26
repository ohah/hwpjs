import { isFieldMark } from './field-marks.mjs';
import {
  followingOwnerParagraph,
  ownerSelectionRanges,
  paragraphSelectionRanges,
} from './paragraph-selection.mjs';
import { pasteLook, selectionLines, selectionObjects } from './styled-clipboard.mjs';

const order = (a, b) => a.section - b.section || a.paragraph - b.paragraph || a.unit - b.unit;
const together = (a, b) => a.section === b.section && a.paragraph === b.paragraph;
const count = (content, section) =>
  content.paragraphs.filter((row) => row.section === section).length;

/** Whether text between two places holds a part or the whole of a field, which text alone loses. */
function holdsField(content, ranges) {
  return ranges.some((range) => {
    const row = content.paragraphs.find((item) => together(item, range));
    if (
      row?.fieldLabels?.some((label) => label.start < range.endUnit && label.end > range.startUnit)
    )
      return true;
    for (let unit = range.startUnit; unit < range.endUnit; unit++)
      if (isFieldMark(row, unit)) return true;
    return false;
  });
}

/**
 * The text between `from` and `to` goes to `place`, or a copy of it. The two edits are one step:
 * the later place in the document changes first, so that the other keeps its number.
 * Null when the text would stay where it is.
 */
export function planTextMove(content, { from, to, place, copy = false }) {
  const behind = order(place, to) >= 0;
  if (!copy && order(place, from) >= 0 && order(place, to) <= 0) return null;
  const shown = paragraphSelectionRanges(content.paragraphs, from, to, undefined, {
    sourcePositions: false,
    includeEmpty: true,
    nested: false,
  });
  const source = ownerSelectionRanges(content.paragraphs, from, to),
    landing = ownerSelectionRanges(content.paragraphs, place, place);
  const lines = shown && selectionLines(content, shown);
  if (!source?.length || !landing?.length || !lines) return { refused: 'range' };
  if (holdsField(content, shown)) return { refused: 'field' };
  const texts = lines.map((line) => line.runs.map((run) => run.text).join(''));
  const text = texts.join('\n');
  const look = text ? pasteLook(content, place, place, lines) : null;
  const edits = [
    ...(text ? [{ ranges: landing, text, ...(look && { look }) }] : []),
    ...(copy ? [] : [{ ranges: source, text: '' }]),
  ];
  if (!behind) edits.reverse();
  const [first, ...earlier] = edits;
  return {
    request: first ? { ...first, ...(earlier.length && { earlier }) } : null,
    objects: selectionObjects(content, shown),
    lengths: texts.map((one) => one.length),
    place,
    from,
    to,
    // How many paragraphs there are once the text has come in.
    grown: count(content, place.section) + (text ? lines.length - 1 : 0),
    behind: behind && !copy,
  };
}

/** Where the text stands after the edit, and where each of its objects belongs. */
export function movedText(plan, content) {
  const { place, from, to, lengths } = plan;
  let start = place;
  if (plan.behind && together(place, to))
    start = { ...from, unit: from.unit + place.unit - to.unit };
  else if (plan.behind && place.section === from.section)
    start = {
      ...place,
      paragraph: place.paragraph - (plan.grown - count(content, place.section)),
    };
  const at = (line, unit) => {
    const row = line ? followingOwnerParagraph(content.paragraphs, start, line) : start;
    return row && { ...row, unit: (line ? 0 : start.unit) + unit };
  };
  return {
    start,
    end: at(lengths.length - 1, lengths.at(-1)),
    objects: plan.objects.map(({ line, unit }) => at(line, unit)),
  };
}
