// 문단 모양이 고른 테두리·배경 번호의 wire 검증이며 표시 정책은 아닙니다.
const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
const int = (value) => Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff;

function decodeShape(row) {
  if (
    !row ||
    !uint(row.id) ||
    !uint(row.border_fill_id) ||
    row.border_fill_id === 0 ||
    !Array.isArray(row.offsets) ||
    row.offsets.length !== 4 ||
    !row.offsets.every(int) ||
    typeof row.connect !== 'boolean' ||
    typeof row.ignore_margin !== 'boolean'
  )
    throw new Error('InvalidParagraphBorderSources');
  return {
    id: row.id,
    borderFillId: row.border_fill_id,
    offsets: row.offsets,
    connect: row.connect,
    ignoreMargin: row.ignore_margin,
  };
}

const parse = (bytes) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));

/** HWP5 shapes. Their fills are the document's BORDER_FILL sources. */
export function decodeHwp5ParagraphBorders(bytes) {
  const rows = parse(bytes);
  if (!Array.isArray(rows)) throw new Error('InvalidParagraphBorderSources');
  return { shapes: rows.map(decodeShape) };
}

/** HWPX shapes with the border fills they refer to. */
export function decodeHwpxParagraphBorders(bytes) {
  const value = parse(bytes);
  if (!Array.isArray(value?.shapes) || !Array.isArray(value.styles))
    throw new Error('InvalidParagraphBorderSources');
  return {
    shapes: value.shapes.map((row) => {
      const shape = decodeShape(row);
      if (value.styles[row.style_index]?.id !== shape.borderFillId)
        throw new Error('InvalidParagraphBorderSources');
      return { ...shape, styleIndex: row.style_index };
    }),
    styles: value.styles,
  };
}
