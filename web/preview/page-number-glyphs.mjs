import { textMeasurement } from './text-measurement.mjs';
import { validateHwp5PageControlSources } from '../../js/hwp5-page-control-sources.mjs';
import { hwp5NumberFormat, formatNumber } from './number-format.mjs';
import { pageTextLayer } from './page-text-layer.mjs';

// Measured preview positioning; not original Hancom font/baseline parity.
export function layoutPageNumberGlyphs(pages, paragraphs, measure, { spaced = false } = {}) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (!Array.isArray(pages) || !Array.isArray(paragraphs) || typeof measure !== 'function')
    return fail('InvalidHwp5PageNumberInputs');
  const glyphs = [];
  let owners;
  for (const page of pages) {
    const control = page.pageNumberPosition;
    if (!control || page.hidePageNumber) continue;
    try {
      validateHwp5PageControlSources([control]);
    } catch (error) {
      return fail(error.message);
    }
    if (
      control.kind !== 'position' ||
      (control.attributes & ~0xfff) !== 0 ||
      hwp5NumberFormat(control.attributes & 255) === null ||
      [control.symbol, control.prefix, control.suffix, control.dash].some(
        (unit) => unit >= 0xd800 && unit <= 0xdfff,
      )
    )
      return fail('UnsupportedHwp5PageNumberPosition');
    const position = (control.attributes >>> 8) & 15;
    if (position > 10) return fail('UnsupportedHwp5PageNumberPosition');
    if (position === 0) continue;
    if (!owners) {
      owners = new Map();
      for (const paragraph of paragraphs) {
        const key = `${paragraph.section}:${paragraph.paragraph}`;
        if (!owners.has(key)) owners.set(key, paragraph);
      }
    }
    const owner = owners.get(`${control.section}:${control.paragraph}`);
    if (!owner || !Number.isInteger(page.number) || page.number < 1 || page.number > 0xffffffff)
      return fail('MissingHwp5PageNumberOwner');
    const char = (value) => (value === 0 ? '' : String.fromCharCode(value));
    const formatted = formatNumber(
      page.number,
      hwp5NumberFormat(control.attributes & 255),
      char(control.symbol),
    );
    if (formatted === null) return fail('UnsupportedHwp5PageNumberFormatRange');
    const plain = char(control.prefix) + formatted + char(control.suffix),
      dash = char(control.dash);
    const text = dash ? `${dash} ${plain} ${dash}` : plain;
    const styleOwner =
      control.char_shape_id == null
        ? undefined
        : {
            section: owner.section,
            paragraph: owner.paragraph,
            text,
            characterRanges: [{ start: 0, end: text.length, charShapeId: control.char_shape_id }],
          };
    const placed = placePageNumberGlyph(
      page,
      position,
      text,
      styleOwner ?? owner,
      styleOwner ? 0 : control.unit,
      measure,
      { spaced },
    );
    if (placed.state !== 'placed')
      return fail(placed.error === 'PageNumberOverflow' ? 'Hwp5PageNumberOverflow' : placed.error);
    glyphs.push(styleOwner ? { ...placed.glyph, styleOwner } : placed.glyph);
  }
  return { state: 'placed', glyphs };
}

// The line of a page number keeps the spacing of an ordinary one below it.
const LINE_SPACING = 0.6;
// Where the paper of a page without a footer area still shows the number.
const PAPER_EDGE = 28;

/**
 * Hancom Office 12 and later give the line of the number its spacing. Earlier versions let the
 * letters themselves end at the bottom of the footer area. 28 stored first pages show this.
 */
export const spacesPageNumbers = (applicationMajor) => applicationMajor >= 12;

/**
 * Positions already formatted number text at the outer edge of the header or footer area. Every
 * character takes the width it has in the text of the document.
 */
export function placePageNumberGlyph(
  page,
  position,
  text,
  owner,
  unit,
  measure,
  { spaced = false } = {},
) {
  const characters = [];
  let width = 0,
    height = 0;
  try {
    for (const [index, character] of [...text].entries()) {
      // A style that stands for the number alone covers its text, a control covers one unit.
      const at = owner?.text === text ? index : unit,
        metrics = textMeasurement(measure(character, owner, at, 'text'));
      characters.push({ text: character, x: width });
      width += metrics.advance ?? metrics.width;
      height = Math.max(height, metrics.height);
    }
  } catch (error) {
    return { state: 'unavailable', error: error.message };
  }
  const top = [1, 2, 3, 7, 9].includes(position);
  const box = page[top ? 'header' : 'footer'],
    metrics = { width, height };
  if (
    !characters.length ||
    !box ||
    ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
    box.width <= 0 ||
    box.height < 0 ||
    metrics.width > box.width
  )
    return { state: 'unavailable', error: 'PageNumberOverflow' };
  const line = height * (spaced ? 1 + LINE_SPACING : 1),
    paper = page.paper;
  let y = top ? box.y : box.y + box.height - line;
  if (height > box.height && !top && Number.isFinite(paper?.y + paper?.height))
    y = Math.max(y, paper.y + paper.height - PAPER_EDGE - height);
  let alignment = [1, 4].includes(position) ? 0 : [2, 5].includes(position) ? 1 : 2;
  if (position >= 7) alignment = (page.number % 2 === 1) === [7, 8].includes(position) ? 2 : 0;
  return {
    state: 'placed',
    glyph: {
      text,
      x: box.x + ((box.width - metrics.width) * alignment) / 2,
      y,
      characters,
      width: metrics.width,
      height: metrics.height,
      section: owner.section,
      paragraph: owner.paragraph,
      unit,
      pageOrdinal: page.ordinal,
    },
  };
}

export function paintPageNumberGlyphs(ctx, glyphs, scrollTop, fontAt) {
  for (const glyph of glyphs ?? []) {
    ctx.save();
    try {
      ctx.font = fontAt(glyph);
      ctx.fillStyle = '#000000';
      ctx.textBaseline = 'top';
      const layer = pageTextLayer(ctx);
      layer?.line();
      for (const [index, { text, x }] of glyph.characters.entries()) {
        ctx.fillText(text, glyph.x + x, glyph.y - scrollTop);
        const end = glyph.characters[index + 1]?.x ?? glyph.width;
        layer?.letter(text, glyph.x + x, glyph.y - scrollTop, end - x, glyph.height);
      }
    } finally {
      ctx.restore();
    }
  }
}
