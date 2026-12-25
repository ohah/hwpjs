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

/** A name makes a style. An id gives the shape of the paragraph to that style. */
export function checkedParagraphStyle(input, { record, integer }) {
  const { id, name } = record(input, [], ['id', 'name']);
  if ((id === undefined) === (name === undefined)) throw Error('InvalidControlInsertRequest');
  if (id !== undefined) return { id: integer(id, 0, 0xffff) };
  if (!plainText(name, 80).trim()) throw Error('InvalidStyleName');
  return { name };
}

export function checkedNumbering(input, { record, integer }, formats) {
  const { levels: given, paragraphs } = record(input, ['levels'], ['paragraphs']);
  if (!Array.isArray(given) || given.length !== levels) throw Error('InvalidControlInsertRequest');
  return {
    levels: given.map((level, index) => {
      const { format, text } = record(level, ['format', 'text']);
      if (!formats.includes(format) || !plainText(text, 10).includes(`^${index + 1}`))
        throw Error('InvalidControlInsertRequest');
      return { format, text };
    }),
    paragraphs: integer(paragraphs ?? 1, 1, 0xffff),
  };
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
