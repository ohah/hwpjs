// Validate native display snapshots without interpreting XML or unknown enums.
export function decodeHwpxParagraphShapes(bytes) {
  const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const invalid = () => {
    throw new Error('InvalidParagraphShapes');
  };
  const text = (value) => value === null || typeof value === 'string';
  const measure = (value) =>
    value === null ||
    (value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      (value.value === null ||
        (Number.isInteger(value.value) &&
          value.value >= -2147483648 &&
          value.value <= 4294967295)) &&
      text(value.unit));
  const breaks = (value) =>
    value === null ||
    (value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      ['widow_orphan', 'keep_with_next', 'keep_lines', 'page_break_before'].every(
        (key) => value[key] === null || typeof value[key] === 'boolean',
      ) &&
      ['break_latin_word', 'break_non_latin_word'].every(
        (key) =>
          value[key] == null || ['KEEP_WORD', 'HYPHENATION', 'BREAK_WORD'].includes(value[key]),
      ) &&
      (value.line_wrap == null || ['BREAK', 'SQUEEZE', 'KEEP'].includes(value.line_wrap)));
  const heading = (value) =>
    value === null ||
    (value &&
      ['none', 'outline', 'number', 'bullet'].includes(value.kind) &&
      ['id', 'level', 'picture'].every(
        (key) =>
          !Object.hasOwn(value, key) ||
          value[key] === null ||
          (Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= 0xffffffff),
      ) &&
      (value.marker === null ||
        (value.kind === 'bullet' &&
          Number.isInteger(value.marker) &&
          value.marker > 0x20 &&
          value.marker <= 0x10ffff &&
          !(value.marker >= 0x7f && value.marker <= 0x9f) &&
          !(value.marker >= 0xd800 && value.marker <= 0xdfff))));
  if (!Array.isArray(result)) invalid();
  const ids = new Set();
  for (const row of result) {
    if (
      !row ||
      typeof row !== 'object' ||
      !Number.isInteger(row.id) ||
      row.id < 0 ||
      row.id > 0xffffffff ||
      ids.has(row.id) ||
      (Object.hasOwn(row, 'tab_pr_id') &&
        row.tab_pr_id !== null &&
        (!Number.isInteger(row.tab_pr_id) || row.tab_pr_id < 0 || row.tab_pr_id > 0xffffffff)) ||
      (row.condense != null &&
        (!Number.isInteger(row.condense) || row.condense < 0 || row.condense > 0xffffffff)) ||
      (row.font_line_height != null && typeof row.font_line_height !== 'boolean') ||
      (Object.hasOwn(row, 'heading') && !heading(row.heading)) ||
      (Object.hasOwn(row, 'break_settings') && !breaks(row.break_settings)) ||
      !text(row.horizontal) ||
      !text(row.spacing_type) ||
      !measure(row.spacing) ||
      !Array.isArray(row.margins) ||
      row.margins.length !== 5 ||
      !row.margins.every(measure)
    )
      invalid();
    ids.add(row.id);
  }
  return result;
}
