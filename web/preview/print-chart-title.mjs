// The preview can join and shorten rich text. For output, require one
// complete chart-title run and preserve all whitespace and literal escapes.
export function matchesPrintChartTitle(display, expected) {
  const rows = (display.rich_text ?? []).filter((row) => row.owner_role === 'chart_title');
  const title = expected.title;
  const painted = expected.warnings.includes('PreviewPlainChartTitle');
  if (!rows.length) return title == null && !painted;
  const [run] = rows;
  return (
    rows.length === 1 &&
    painted &&
    run.plain_text_complete === true &&
    Number.isSafeInteger(run.owner_node) &&
    run.owner_node >= 0 &&
    title?.owner_node === run.owner_node &&
    title.shortened === false &&
    title.lines.length === 1 &&
    title.lines[0] === run.text &&
    typeof run.text === 'string' &&
    run.text.isWellFormed() &&
    run.text.trim().length > 0 &&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(run.text)
  );
}
