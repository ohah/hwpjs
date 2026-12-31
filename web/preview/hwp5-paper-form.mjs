import { currentParagraphSpacing } from './paragraph-spacing-source.mjs';

const zeroes = (a) => Array.isArray(a) && a.length === 4 && a.every((n) => n === 0);
const key = (item) => `${item.section}:${item.hostParagraph ?? item.paragraph}`;

function paperPosition(position) {
  const flags = position?.flags;
  return (
    flags?.length === 4 &&
    zeroes(position?.relations) &&
    flags?.[0] === false &&
    flags[1] === true &&
    flags[2] === true &&
    flags[3] === null
  );
}
function paperObject({ geometry, position, flow, caption }) {
  return (
    geometry?.treat_as_character === false &&
    !caption &&
    paperPosition(position) &&
    flow?.text_wrap === 0 &&
    flow.text_flow === 0 &&
    zeroes(flow.outside_margins)
  );
}

function paperTable(table) {
  const s = table.sourceGeometry;
  return (
    table.parentTableNode == null &&
    s?.geometry?.treat_as_character === false &&
    s.vertical_relative === 0 &&
    s.horizontal_relative === 0 &&
    s.vertical_alignment === 0 &&
    s.horizontal_alignment === 0 &&
    s.allow_overlap === true &&
    s.flow_with_text === true &&
    s.affect_line_spacing === false &&
    !s.has_caption &&
    s.text_wrap === 0 &&
    s.text_flow === 0 &&
    zeroes(s.out_margin)
  );
}

// A combined column definition and column break starts a new area. When it only
// resets a single column, there is no second text line to move to another page.
function formFlow(flow, paragraph) {
  if (
    flow.host !== 'body' ||
    flow.break_flags !== 10 ||
    !flow.single_column ||
    !flow.column_break ||
    !flow.multicolumn_break ||
    flow.page_break ||
    flow.column_changes?.length !== 1 ||
    flow.column_changes[0].unit !== 0 ||
    paragraph?.text !== '\ufffc'
  )
    return flow;
  const spacing = currentParagraphSpacing(paragraph.paragraphShape);
  return spacing?.kind === 1 && spacing.value === 0 ? { ...flow, column_break: false } : flow;
}

// Fallback for forms whose controls all refer to the paper, including
// several floating tables and a polygon at marks in the same body paragraph.
// Only the layout copy changes. The stored wrapping and break flags survive.
export function paperFormLayers(content) {
  const { tables = [], drawings = [], pictures = [], polygons = [] } = content;
  if (
    content.format !== 'hwp5' ||
    tables.length < 2 ||
    !polygons.length ||
    content.containers?.length ||
    !tables.every(paperTable) ||
    !drawings.every((d) => d.source?.text && paperObject(d.source)) ||
    !polygons.every((p) => p.source?.hwp5Polygon && paperObject(p.source)) ||
    !pictures.every(
      (p) =>
        !p.caption &&
        p.geometry?.treatAsCharacter === false &&
        paperPosition(p.position) &&
        p.flow?.textWrap === 0 &&
        p.flow.textFlow === 0 &&
        zeroes(p.flow.outsideMargins),
    )
  )
    return null;
  const hosts = new Map();
  for (const t of tables) hosts.set(key(t), (hosts.get(key(t)) ?? 0) + 1);
  if (!polygons.some((p) => hosts.get(key(p)) > 1)) return null;
  const marks = new Map();
  for (const p of polygons) {
    const k = key(p);
    if (!marks.has(k)) marks.set(k, []);
    marks.get(k).push(p.anchorUnit);
  }
  const owners = new Map(content.paragraphs.map((p) => [key(p), p]));
  if (owners.size !== content.paragraphs.length) return null;
  for (const [k, units] of marks) {
    const host = owners.get(k);
    if (
      !host ||
      typeof host.text !== 'string' ||
      host.tableCell ||
      host.drawingText ||
      new Set(units).size !== units.length ||
      units.some((u) => !Number.isSafeInteger(u) || host.text[u] !== '\ufffc')
    )
      return null;
  }
  const layered = (item, wrap) => ({
    ...item,
    source: { ...item.source, text_wrap: wrap, flow: { ...item.source.flow, text_wrap: wrap } },
  });
  return {
    ...content,
    drawings: drawings.map((d) => layered(d, 3)),
    polygons: polygons.map((p) => {
      const item = layered(p, 2);
      item.source.paperFormWrap = true;
      return item;
    }),
    tables: tables.map((t) => ({ ...t, sourceGeometry: { ...t.sourceGeometry, text_wrap: 3 } })),
    pictures: pictures.map((p) => ({ ...p, flow: { ...p.flow, textWrap: 2 } })),
    paragraphs: content.paragraphs.map((p) =>
      marks.has(key(p))
        ? {
            ...p,
            floatingPolygonUnits: [
              ...new Set([...(p.floatingPolygonUnits ?? []), ...marks.get(key(p))]),
            ],
          }
        : p,
    ),
    paragraphFlows: content.paragraphFlows.map((f) => formFlow(f, owners.get(key(f)))),
  };
}
