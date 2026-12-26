type Place = Readonly<{ section: number; paragraph: number }>;
type Row = Place &
  Readonly<{ kind?: string; y: number; height: number; createdCell?: unknown; tableNode?: number }>;

/** Changes come with every key and every turn of the wheel. A reader follows once they rest. */
const REST = 400;

/** The paragraphs whose lines are between two heights of the layout, in the order of the page. */
export function paragraphsBetween(
  rows: readonly Row[],
  top: number,
  bottom: number,
  text: (row: Row) => string | undefined,
): string[] {
  const seen = new Set<string>(),
    lines: string[] = [];
  for (const row of rows) {
    if (row.kind !== 'text' || row.y + row.height < top || row.y > bottom) continue;
    const key = JSON.stringify([row.section, row.paragraph, row.createdCell ?? null]);
    if (seen.has(key)) continue;
    seen.add(key);
    const line = text(row)?.replaceAll('\ufffc', '').trim();
    if (line) lines.push(line);
  }
  return lines;
}

/**
 * The text of the pages on the screen as elements inside of the canvas. They are never drawn, but a
 * screen reader finds them where the page is.
 */
export function createReadingText(options: {
  readonly canvas: HTMLCanvasElement;
  readonly label: string;
  lines(): readonly string[];
}) {
  const doc = options.canvas.ownerDocument;
  const page = doc.createElement('div');
  page.setAttribute('role', 'document');
  page.setAttribute('aria-label', options.label);
  options.canvas.append(page);
  let shown = '',
    waiting: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    waiting = undefined;
    const lines = options.lines(),
      now = lines.join('\n');
    if (now === shown) return;
    shown = now;
    page.replaceChildren(
      ...lines.map((line) => {
        const paragraph = doc.createElement('p');
        paragraph.textContent = line;
        return paragraph;
      }),
    );
  };
  return {
    refresh() {
      clearTimeout(waiting);
      waiting = setTimeout(update, REST);
    },
    close() {
      clearTimeout(waiting);
      page.remove();
    },
  };
}
