const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

// The order in which HWP5 numbers the frames that HWPX names.
export const compositionFrames = Object.freeze([
  'CHAR',
  'SHAPE_CIRCLE',
  'SHAPE_REVERSAL_CIRCLE',
  'SHAPE_RECTANGLE',
  'SHAPE_REVERSAL_RECTANGLE',
  'SHAPE_TRIANGLE',
  'SHAPE_REVERSAL_TRIANGLE',
  'SHAPE_LIGHT',
  'SHAPE_RHOMBUS',
  'SHAPE_REVERSAL_RHOMBUS',
  'SHAPE_ROUNDED_RECTANGLE',
  'SHAPE_EMPTY_CIRCULATE_TRIANGLE',
  'SHAPE_THIN_CIRCULATE_TRIANGLE',
  'SHAPE_THICK_CIRCULATE_TRIANGLE',
]);

/** Characters laid over each other or in a frame, as both engines report them. */
export function decodeCharacterCompositions(bytes) {
  const fail = () => {
    throw new Error('InvalidCharacterCompositions');
  };
  let rows;
  try {
    rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return fail();
  }
  if (!Array.isArray(rows) || rows.length > 100000) return fail();
  for (const row of rows) {
    if (
      !row ||
      !uint(row.node ?? row.control_node) ||
      !uint(row.paragraph) ||
      !uint(row.anchor_unit ?? row.current_unit) ||
      typeof row.text !== 'string' ||
      row.text.length > 4096 ||
      !(typeof row.frame === 'string' ? row.frame.length <= 64 : uint(row.frame)) ||
      !Number.isInteger(row.size_steps) ||
      typeof row.overlap !== 'boolean' ||
      (row.char_shape !== null && !uint(row.char_shape))
    )
      return fail();
  }
  return rows;
}
