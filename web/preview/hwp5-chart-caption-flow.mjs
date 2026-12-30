import { projectHwp5DrawingText } from './hwp5-drawing-text-projection.mjs';
import { hwp5ObjectFlags } from './hwp5-object-flags.mjs';

const key = (section, node) => `${section}:${node}`;
const control = (row) => key(row.section, row.controlNode);
const id = (row) => key(row.section, row.paragraph);

// Verify the complete LIST graph before separating charts from the other drawing roots.
export function separateHwp5ChartCaptions(content, chartKeys) {
  const fail = () => ({ state: 'unavailable', error: 'UnsupportedHwp5ChartCaptionFlow' });
  const lists = content.hwp5DrawingBodies ?? [];
  if (!Array.isArray(lists) || lists.some((row) => !row)) return fail();
  const belongs = (body) => chartKeys.has(control(body));
  const bodies = lists.filter(belongs);
  if (!bodies.length) return { state: 'projected', content };
  if (
    !Array.isArray(content.currentParagraphFlows) ||
    !Array.isArray(content.columnDisplaySources ?? [])
  )
    return fail();
  const text = projectHwp5DrawingText(content);
  if (text.state !== 'projected') return text;
  const gaps = new Map(),
    seen = new Set();
  const index = new Map(content.paragraphs.map((row, i) => [id(row), i]));
  const flows = new Map();
  for (const row of content.currentParagraphFlows)
    flows.set(id(row), flows.has(id(row)) ? null : row);
  const roots = new Map(content.hwp5Drawings.map((row) => [control(row), row]));
  const bindings = new Map(text.bindings.map((row) => [control(row), row]));
  const columns = new Set(
    (content.columnDisplaySources ?? []).map((row) => key(row.section, row.current_paragraph)),
  );
  for (const body of bodies) {
    const target = control(body),
      root = roots.get(target);
    const { caption } = bindings.get(target);
    const host = key(root.section, root.hostParagraph),
      flow = flows.get(host);
    const at = index.get(host),
      paragraph = content.paragraphs[at];
    if (
      seen.has(target) ||
      body.kind !== 'caption' ||
      !caption ||
      caption.side !== 3 ||
      body.source.caption.flags !== 3 ||
      caption.gap < 0 ||
      caption.text_direction !== 0 ||
      caption.line_wrap !== 0 ||
      !body.paragraphs.length ||
      body.source.paragraph_count !== body.paragraphs.length ||
      flow?.top_level !== true ||
      flow.host !== 'body' ||
      !paragraph ||
      paragraph.clipped ||
      paragraph.tableCell ||
      paragraph.text?.[root.anchorUnit] !== '\ufffc'
    )
      return fail();
    seen.add(target);
    let flags;
    try {
      flags = hwp5ObjectFlags(root.source.flags, { allowObservedLock: true });
    } catch {
      return fail();
    }
    if (!flags.treat_as_character || !flags.has_caption) return fail();
    for (const [offset, member] of body.paragraphs.entries()) {
      const memberId = key(body.section, member);
      const own = flows.get(memberId);
      if (
        content.paragraphs[at + 1 + offset]?.selectionOwner != null ||
        index.get(memberId) !== at + 1 + offset ||
        own?.break_flags !== 0 ||
        columns.has(memberId)
      )
        return fail();
      gaps.set(memberId, offset === 0 ? caption.gap : 0);
    }
  }
  return {
    state: 'projected',
    gaps,
    content: {
      ...content,
      hwp5DrawingBodies: content.hwp5DrawingBodies.filter((row) => !belongs(row)),
      currentParagraphFlows: content.currentParagraphFlows.filter((row) => !gaps.has(id(row))),
    },
  };
}

// Only the measured page sees these rows below the chart. The reader retains Native owners.
export function withHwp5ChartCaptionFlow({ content, chartCaptionGaps: gaps }) {
  if (!gaps) return content;
  return {
    ...content,
    paragraphs: content.paragraphs.map((row) => {
      const gap = gaps.get(id(row));
      if (gap === undefined) return row;
      const shape = row.paragraphShape;
      // Paragraph margins use twice the coordinate scale of the caption gap (table 72).
      return {
        ...row,
        editable: false,
        paragraphShape: { ...shape, before: (shape?.before ?? 0) + 2 * gap },
      };
    }),
    currentParagraphFlows: content.currentParagraphFlows.map((row) =>
      gaps.has(id(row))
        ? { ...row, host: 'body', top_level: true, parent_node: null, list_node: null }
        : row,
    ),
  };
}
