import type { SelectionTarget } from '../commands/commands.ts';
import type { EditorState } from './editor-state.ts';
import { createParagraphSelection } from './paragraph-selection.ts';

const OBJECT = '\ufffc';
const deletions = new Set([
  'delete-chart-object',
  'hwp5-table-delete',
  'original-table-delete',
  'created-table-delete',
  ...['picture', 'drawing', 'equation'].flatMap((kind) => [
    `hwp5-${kind}-delete-apply`,
    `hwpx-${kind}-delete-apply`,
  ]),
]);
export const deletesObject = (kind: string) => deletions.has(kind);
export const insertsObject = (kind: string) =>
  ['insert-image', 'insert-equation', 'create-chart'].includes(kind);

type Row = {
  section: number;
  paragraph: number;
  text?: unknown;
  equations?: readonly { node: number; unit: number }[];
};
const rowsOf = (content: unknown): readonly Row[] => {
  const rows = (content as { paragraphs?: unknown } | undefined)?.paragraphs;
  return Array.isArray(rows) ? rows : [];
};

/** Rows that place an object in the text, and the names they give its node. */
const inventories = {
  picture: [['pictures', ['pictureNode', 'recordNode']]],
  equation: [],
  drawing: [
    ['drawings', ['drawingNode']],
    ['rectangles', ['drawingNode']],
    ['polygons', ['drawingNode']],
    ['hwp5Drawings', ['componentNode']],
    ['lines', ['anchorNode']],
    ['containers', ['containerNode', 'anchorNode']],
  ],
  chart: [
    ['chartTargets', ['wrapper']],
    ['hwp5ChartTargets', ['controlNode']],
  ],
} as const;

/** Unit the current source gives for an object, when it names exactly one. */
export function objectAnchorUnit(
  content: unknown,
  kind: keyof typeof inventories,
  section: number,
  node: number,
): number | undefined {
  const units = new Set<unknown>();
  if (kind === 'equation')
    for (const row of rowsOf(content))
      if (row.section === section)
        for (const equation of row.equations ?? [])
          if (equation.node === node) units.add(equation.unit);
  for (const [name, fields] of inventories[kind]) {
    const rows = (content as Record<string, unknown> | undefined)?.[name];
    if (!Array.isArray(rows)) continue;
    for (const row of rows)
      if (row?.section === section && fields.some((field) => row[field] === node))
        units.add(row.anchorUnit);
  }
  const [unit] = units;
  return units.size === 1 && Number.isSafeInteger(unit) ? (unit as number) : undefined;
}

/** The place behind the object that came in, so that typing goes on there. */
export function insertedObjectPlace(before: unknown, after: unknown, unit?: number) {
  const place = deletedObjectPlace(after, before, unit);
  return place && { ...place, startUnit: place.startUnit + 1 };
}

/**
 * The same for a known place. The number of an HWPX note reads as a label, and beside an object as
 * one more object character in front of the text.
 */
export function placeBehindObject(
  before: unknown,
  after: unknown,
  at: { section: number; paragraph: number; unit: number },
) {
  const textOf = (content: unknown) =>
    rowsOf(content).find((row) => row.section === at.section && row.paragraph === at.paragraph)
      ?.text;
  const old = textOf(before),
    now = textOf(after);
  if (typeof old !== 'string' || typeof now !== 'string' || at.unit > old.length) return null;
  const labels = now.length - old.length - 1;
  if (
    labels < 0 ||
    now !== OBJECT.repeat(labels) + old.slice(0, at.unit) + OBJECT + old.slice(at.unit)
  )
    return null;
  return {
    section: at.section,
    paragraph: at.paragraph,
    startUnit: labels + at.unit + 1,
  };
}

/**
 * The place an object left in the text: the only paragraph that lost one object character.
 * Neighbouring objects read the same, so `unit` names which of them went.
 */
export function deletedObjectPlace(
  before: unknown,
  after: unknown,
  unit?: number,
): { section: number; paragraph: number; startUnit: number } | null {
  const left = rowsOf(before),
    right = rowsOf(after);
  // Paragraphs inside a table or a text box follow the paragraph that holds it.
  const index = left.findIndex((row, at) => row.text !== right[at]?.text);
  const old = left[index],
    now = right[index];
  if (
    !old ||
    !now ||
    old.section !== now.section ||
    old.paragraph !== now.paragraph ||
    typeof old.text !== 'string' ||
    typeof now.text !== 'string' ||
    old.text.length !== now.text.length + 1
  )
    return null;
  let last = 0;
  while (last < now.text.length && old.text[last] === now.text[last]) last++;
  if (old.text[last] !== OBJECT || old.text.slice(last + 1) !== now.text.slice(last)) return null;
  let first = last;
  while (first > 0 && old.text[first - 1] === OBJECT) first--;
  return {
    section: now.section,
    paragraph: now.paragraph,
    startUnit: unit !== undefined && unit >= first && unit <= last ? unit : last,
  };
}

export function caretAt(
  state: EditorState,
  place: ReturnType<typeof deletedObjectPlace>,
): SelectionTarget | undefined {
  if (!place) return undefined;
  try {
    return createParagraphSelection(state, place);
  } catch {
    // Text that cannot hold a caret, such as a protected field, keeps no selection.
    return undefined;
  }
}
