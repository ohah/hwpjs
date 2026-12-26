import { objectDetail } from './object-details.mjs';
import { objectLook } from './object-look.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { caretLook } from './styled-clipboard.mjs';
import { sourceTextChange } from './text-offsets.mjs';

/** Two lines high, three lines high, or three lines high in the margin. */
export const DROP_CAPS = Object.freeze({ double: 1, triple: 2, margin: 3 });
const lines = { double: 2, triple: 3, margin: 3 };
const colorOf = (color) => Number.parseInt(color.slice(1), 16);
const rowOf = (content, place) =>
  content?.paragraphs?.find(
    (row) => row.section === place.section && row.paragraph === place.paragraph,
  );

/** The first letter of a paragraph, behind the marks in front of the text. */
function firstLetter(text) {
  let unit = 0;
  while (text[unit] === '\ufffc') unit++;
  const [letter] = text.slice(unit);
  return letter && letter.trim() && letter >= ' ' ? { unit, letter } : null;
}
/** The box in front of the text of a paragraph that holds its first letter. */
export function dropCapAt(content, place) {
  const row = rowOf(content, place);
  if (!row) return null;
  for (const drawing of content.drawings ?? []) {
    const { source, drawingNode, section, hostParagraph, anchorUnit } = drawing;
    if (section !== place.section || hostParagraph !== place.paragraph) continue;
    const inside = content.paragraphs.filter(
      (item) => item.section === section && item.drawingText?.drawingNode === drawingNode,
    );
    const { geometry, flow, position } = source ?? {};
    if (inside.length !== 1 || [...inside[0].text].length !== 1 || flow?.text_wrap !== 0) continue;
    const drop = objectDetail(content, { section, drawingNode })?.drop ?? 0;
    // HWP does not name such a box. It hangs on the paragraph and stands in front of its text.
    const known =
      content.format === 'hwp5'
        ? position?.relations?.[0] === 2 && /^\ufffc*$/.test(row.text.slice(0, anchorUnit))
        : drop > 0;
    if (!known) continue;
    const shown = objectLook(content, { kind: 'drawing', section, drawingNode });
    const x = signedInt32(geometry.horizontal_offset),
      [, gap] = flow.outside_margins ?? [];
    const look = caretLook(content, { ...place, unit: row.text.length });
    const tall = geometry.height / lineRoom(look, 2);
    const style =
      Object.keys(DROP_CAPS).find((key) => DROP_CAPS[key] === drop) ??
      (x < 0 ? 'margin' : tall > 1.25 ? 'triple' : 'double');
    return {
      style,
      letter: inside[0].text,
      unit: anchorUnit,
      node: drawingNode,
      line: shown?.line?.style > 0 ? shown.line.color : null,
      fill: shown?.fill?.startsWith('#') ? shown.fill : null,
      gap: gap ?? 0,
    };
  }
  return null;
}
/** What a paragraph offers for a large first letter. Null when it begins with none. */
export function dropCapSource(content, place) {
  const row = rowOf(content, place);
  if (!row || row.editable !== true || row.tableCell || row.drawingText) return null;
  const own = dropCapAt(content, place);
  if (own) return { ...own, made: true };
  const first = firstLetter(row.text);
  return first && { ...first, made: false };
}

/** The room from the top of the first line to the bottom of the last one, in HWPUNIT. */
function lineRoom(look, count) {
  const size = look?.character?.size ?? 1000;
  const { kind, value } = look?.paragraph?.spacing ?? {};
  const step = kind === 'fixed' ? value : size * (kind === 'percent' ? value / 100 : 1.6);
  return Math.round(size + step * (count - 1));
}

/**
 * The first edits of a decoration: the letter leaves the text and an empty box stands in its place.
 * `wide` is the width of the letter by its height.
 */
export function dropCapEdits(content, place, { style, line, fill, gap, wide = 1 }) {
  const row = rowOf(content, place),
    own = dropCapSource(content, place);
  if (!own) return null;
  const { section, paragraph } = place;
  const size = lineRoom(
    caretLook(content, { ...place, unit: Math.min(row.text.length, own.unit + 2) }),
    lines[style],
  );
  const width = Math.max(300, Math.round(size * wide));
  const { startUnit, endUnit } = sourceTextChange(
    { startUnit: own.unit, endUnit: own.unit + 1 },
    row.sourceOffsets,
  );
  return {
    letter: own.letter,
    unit: own.unit,
    size,
    edits: [
      { action: 'text', section, paragraph, startUnit, endUnit, text: '' },
      {
        action: 'insert',
        section,
        paragraph,
        unit: startUnit,
        options: {
          kind: 'textbox',
          box: {
            width,
            height: size,
            x: style === 'margin' ? -(width + gap) : 0,
            y: 0,
            look: {
              lineStyle: line ? 'solid' : 'none',
              lineColor: line ? colorOf(line) : 0,
              lineWidth: line ? 34 : 0,
              fill: fill ? colorOf(fill) : null,
              wrap: 'square',
              down: 'para',
              across: 'para',
            },
          },
        },
      },
    ],
  };
}
/** The edits after those: the letter goes into the box, which stands apart from the text. */
export function dropCapText(content, place, { letter, unit, style, gap }) {
  const box = content.drawings?.findLast(
    (row) =>
      row.section === place.section &&
      row.hostParagraph === place.paragraph &&
      row.anchorUnit === unit,
  );
  const inside =
    box &&
    content.paragraphs.find(
      (row) => row.section === place.section && row.drawingText?.drawingNode === box.drawingNode,
    );
  if (!inside) return null;
  const { section, paragraph } = inside;
  const change = { action: 'rewrite', section, node: box.drawingNode };
  return {
    paragraph,
    edits: [
      { action: 'text', section, paragraph, startUnit: 0, endUnit: 0, text: letter },
      { ...change, change: 'drop-cap', value: DROP_CAPS[style] },
      { ...change, change: 'margins', x: 0, y: gap, width: 0, height: 0 },
    ],
  };
}
/** The edit that puts the letter back into the text. */
export function dropCapRemoval(content, place) {
  const own = dropCapAt(content, place),
    row = rowOf(content, place);
  if (!own) return null;
  const { startUnit, endUnit } = sourceTextChange(
    { startUnit: own.unit, endUnit: own.unit + 1 },
    row.sourceOffsets,
  );
  return { action: 'text', ...place, startUnit, endUnit, text: own.letter };
}
