import { chartLook } from './chart-look.mjs';
import { chartPreviewTitle } from './chart-preview-title.mjs';

// The preview can join and shorten rich text. For output, require one
// complete chart-title run and preserve all whitespace and literal escapes.
export function matchesPrintChartTitle(display, expected) {
  const rows = (display.rich_text ?? []).filter((row) => row.owner_role === 'chart_title');
  const title = expected.title;
  // The chart supplies these words itself, from the name of a series or its own.
  if (title?.automatic)
    return (
      rows.length === 0 &&
      title.shortened === false &&
      title.lines.length === 1 &&
      title.lines[0].isWellFormed() &&
      !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(title.lines[0])
    );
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

// The common preview adds a title after projecting the plot. Check that
// addition separately so each family can verify its original geometry and
// warnings. Only these validation views omit the title. The painter always
// receives the complete, unmodified layer.
export function printChartPlot(display, primitives) {
  const expected = chartPreviewTitle(display);
  const source = display.print_title_source;
  if (
    !source ||
    source.owner_node !== (expected.title?.owner_node ?? null) ||
    !matchesPrintChartTitle(display, expected) ||
    expected.warnings.some((warning) => warning !== 'PreviewPlainChartTitle')
  )
    return null;
  // The colors, text and axis lines come from the same source as the plot.
  let drawn = primitives;
  if (primitives) {
    const { look, ...body } = primitives;
    if (JSON.stringify(look) !== JSON.stringify(chartLook(display, body))) return null;
    drawn = body;
  }
  if (!expected.title) {
    if (drawn?.title != null || drawn?.warnings?.includes('PreviewPlainChartTitle')) return null;
    return { display, primitives: drawn };
  }
  const { automatic } = expected.title;
  const plot = {
    ...display,
    rich_text: display.rich_text.filter((row) => row.owner_role !== 'chart_title'),
    ...(automatic ? { appearance: { ...display.appearance, auto_title: null } } : {}),
  };
  if (!drawn) return { display: plot };
  const { title, ...body } = drawn;
  if (
    JSON.stringify(title) !== JSON.stringify(expected.title) ||
    (!automatic && body.warnings?.at(-1) !== 'PreviewPlainChartTitle')
  )
    return null;
  if (!automatic) body.warnings = body.warnings.slice(0, -1);
  return { display: plot, primitives: body };
}
