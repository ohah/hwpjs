import { copyFileTransformInput } from './file-transform-input.mjs';
import { base64 } from './page-border.mjs';

// Definitions of the document that the insert command makes: styles, numberings and columns of
// their own width. `check` holds the shared readers of the command.
const levels = 7;
const wholeWidth = 32768;

function plainText(value, limit) {
  if (typeof value !== 'string' || !value.isWellFormed())
    throw Error('InvalidControlInsertRequest');
  // oxlint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(value)) throw Error('InvalidControlInsertRequest');
  if (value.length > limit) throw Error('LimitExceeded');
  return value;
}

/** The names of HWPX in the order that HWP5 numbers them. */
export const NUMBERING_FORMATS = Object.freeze([
  'digit',
  'circled-digit',
  'roman-capital',
  'roman-small',
  'latin-capital',
  'latin-small',
  'circled-latin-capital',
  'circled-latin-small',
  'hangul-syllable',
  'circled-hangul-syllable',
  'hangul-jamo',
  'circled-hangul-jamo',
  'hangul-phonetic',
  'ideograph',
  'circled-ideograph',
  'decagon-circle',
]);

/**
 * A name alone makes a style, and an id alone gives the shape of the paragraph to that style. Both
 * give the style another name, and `remove` takes it away.
 */
export function checkedParagraphStyle(input, { record, integer }) {
  const { id, name, remove } = record(input, [], ['id', 'name', 'remove']);
  if (id === undefined && name === undefined) throw Error('InvalidControlInsertRequest');
  if (remove !== undefined && (remove !== true || id === undefined || name !== undefined))
    throw Error('InvalidControlInsertRequest');
  if (name !== undefined && !plainText(name, 80).trim()) throw Error('InvalidStyleName');
  return {
    ...(id !== undefined && { id: integer(id, 0, 0xffff) }),
    ...(name !== undefined && { name }),
    ...(remove && { remove }),
  };
}

export function paragraphStyleWire({ remove, ...style }) {
  if (remove) return { ...style, action: 'remove' };
  return style.id !== undefined && style.name !== undefined ? { ...style, action: 'name' } : style;
}

/** Text with a number has that of its own level. `^n` is the numbers of all levels down to it. */
const showsLevel = (text, level) =>
  !text.includes('^') || [level, 'n', 'N'].some((sign) => text.includes(`^${sign}`));

const maxPictureBytes = 8 * 1024 * 1024;

const numberingKeys = 'levels paragraphs id restart picture outline check ticked'.split(' ');
export function checkedNumbering(input, { record, integer }) {
  const p = record(input, [], numberingKeys);
  if (p.check !== undefined || p.ticked !== undefined) {
    const given = Object.keys(p).filter((key) => p[key] !== undefined && key !== 'paragraphs');
    if (
      given.length !== 1 ||
      (p.check !== undefined ? p.check !== true : typeof p.ticked !== 'boolean')
    )
      throw Error('InvalidControlInsertRequest');
    return { [given[0]]: p[given[0]], paragraphs: integer(p.paragraphs ?? 1, 1, 0xffff) };
  }
  if (p.outline !== undefined && (p.outline !== true || !p.levels || p.id !== undefined))
    throw Error('InvalidControlInsertRequest');
  if (p.picture !== undefined) {
    if (p.levels !== undefined || p.restart !== undefined)
      throw Error('InvalidControlInsertRequest');
    return {
      picture: copyFileTransformInput(p.picture, maxPictureBytes, 'BulletPicture'),
      ...(p.id === undefined
        ? { paragraphs: integer(p.paragraphs ?? 1, 1, 0xffff) }
        : { id: integer(p.id, 1, 0xffff) }),
    };
  }
  if (p.restart !== undefined) {
    if (p.levels !== undefined || p.id !== undefined || p.paragraphs !== undefined)
      throw Error('InvalidControlInsertRequest');
    return { restart: integer(p.restart, 1, 0xffff) };
  }
  if (!Array.isArray(p.levels) || p.levels.length !== levels)
    throw Error('InvalidControlInsertRequest');
  return {
    levels: p.levels.map((level, index) => {
      const { format, text, start } = record(level, ['format', 'text'], ['start']);
      if (!NUMBERING_FORMATS.includes(format) || !showsLevel(plainText(text, 32), index + 1))
        throw Error('InvalidControlInsertRequest');
      return { format, text, start: integer(start ?? 1, 1, 0xffff) };
    }),
    ...(p.id === undefined
      ? { paragraphs: integer(p.paragraphs ?? 1, 1, 0xffff) }
      : { id: integer(p.id, 1, 0xffff) }),
    ...(p.outline && { outline: true }),
  };
}

export function numberingWire({ levels: given, picture, ...rest }) {
  if (picture) return { ...rest, picture: base64(picture) };
  return given
    ? {
        ...rest,
        levels: given.map(({ format, ...level }) => ({
          ...level,
          format: format.replaceAll('-', '_'),
        })),
      }
    : rest;
}

/** Any unit will do: the widths and gaps share out the width of the text. */
export function checkedColumnWidths(input, count, { record, integer }) {
  if (!Array.isArray(input) || input.length !== count || count < 2)
    throw Error('InvalidControlInsertRequest');
  const given = input.map((column, index) => {
    const { width, gap } = record(column, ['width'], ['gap']);
    return [integer(width, 1, 0x7fffffff), integer(gap ?? 0, 0, 0x7fffffff), index];
  });
  const total = given.reduce((sum, [width, gap]) => sum + width + gap, 0);
  let passed = 0;
  const part = (length) => {
    const before = Math.round((passed / total) * wholeWidth);
    passed += length;
    return Math.round((passed / total) * wholeWidth) - before;
  };
  return given.map(([width, gap]) => {
    const parts = { width: part(width), gap: part(gap) };
    if (parts.width === 0) throw Error('InvalidControlInsertSize');
    return parts;
  });
}
