const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

/** Words with small letters, as the HWP5 engine reports them. */
export function decodeRubySources(bytes) {
  let rows;
  try {
    rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('InvalidRubySources');
  }
  const numbers = [
    'control_node',
    'paragraph',
    'current_unit',
    'position',
    'size_ratio',
    'option',
    'alignment',
  ];
  if (
    !Array.isArray(rows) ||
    rows.length > 100000 ||
    rows.some(
      (row) =>
        !row ||
        numbers.some((key) => !uint(row[key])) ||
        typeof row.main_text !== 'string' ||
        typeof row.sub_text !== 'string',
    )
  )
    throw new Error('InvalidRubySources');
  return rows;
}
