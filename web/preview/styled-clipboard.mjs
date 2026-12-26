import { normalizeParagraphReplacement } from '../../js/paragraph-replacement.mjs';
import { linesFromHtml, linesToHtml, PLAIN } from './styled-html.mjs';

/**
 * The look of copied text, by the ids of its shapes and by their values. Text goes back into the
 * same document with its own shapes. Where an id means another shape, the values are set.
 */
const OBJECT = '\ufffc';
const LANGUAGES = ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'];
const ALIGNMENTS = ['JUSTIFY', 'LEFT', 'RIGHT', 'CENTER', 'DISTRIBUTE', 'DISTRIBUTE_SPACE'];

const byId = (rows) => new Map((Array.isArray(rows) ? rows : []).map((row) => [row.id, row]));
const values = (list) => Object.fromEntries(LANGUAGES.map((name, index) => [name, list[index]]));

/** Reads character shapes as the `character` part of a formatting patch. */
function characterLooks(content) {
  const shapes = byId(content.characterShapes),
    underlines = byId(content.characterUnderlines),
    strikes = byId(content.characterStrikes),
    colors = byId(content.characterTextColors),
    shades = byId(content.characterShades),
    effects = byId(content.characterEffects),
    fonts = byId(content.characterFontReferences),
    metrics = byId(content.characterFontMetrics);
  const names = new Map(
    (content.fontFaces ?? []).map((font) => [
      `${font.language.toLowerCase()}:${font.id}`,
      font.name,
    ]),
  );
  const read = (id) => {
    const shape = shapes.get(id);
    if (!shape) return null;
    const effect = effects.get(id),
      shade = shades.get(id),
      ids = fonts.get(id)?.fontIds,
      metric = metrics.get(id)?.values;
    const faces = {};
    LANGUAGES.forEach((language, index) => {
      const name = names.get(`${language}:${ids?.[index]}`);
      if (name) faces[language] = { name };
    });
    return {
      size: shape.height,
      bold: shape.bold,
      italic: shape.italic,
      ...(underlines.has(id) && { underline: { kind: underlines.get(id).kind } }),
      ...(strikes.has(id) && { strike: { enabled: strikes.get(id).enabled } }),
      ...(Number.isInteger(colors.get(id)?.color) && { textColor: colors.get(id).color }),
      ...(shade?.state === 'none' && { shade: { kind: 'none' } }),
      ...(shade?.state === 'color' && { shade: { kind: 'color', color: shade.color } }),
      ...(effect && {
        effects: {
          script: effect.superscript ? 'superscript' : effect.subscript ? 'subscript' : 'normal',
        },
      }),
      ...(Object.keys(faces).length && { fonts: faces }),
      ...(metric && { ratio: values(metric.ratio), charSpacing: values(metric.spacing) }),
    };
  };
  const cache = new Map();
  return (id) => {
    if (!cache.has(id)) cache.set(id, read(id));
    return cache.get(id);
  };
}

/** What another document can take over from a paragraph shape. */
function paragraphLook(shape) {
  const alignment = ALIGNMENTS[shape?.alignment];
  return {
    ...(alignment && { alignment }),
    ...(shape?.legacySpacingKind === 0 &&
      shape.legacySpacing > 0 &&
      shape.legacySpacing <= 500 && {
        spacing: { kind: 'percent', value: shape.legacySpacing },
      }),
  };
}
/** Fonts that the document has are set by their ids, all in one step. */
function fontsById(content) {
  const ids = new Map(
    (content.fontFaces ?? []).map((font) => [
      `${font.language.toLowerCase()}:${font.name}`,
      font.id,
    ]),
  );
  return (character) => {
    if (!character.fonts) return character;
    const fonts = Object.entries(character.fonts).map(([language, font]) => {
      const id = ids.get(`${language}:${font.name}`);
      return [language, id === undefined ? font : { id }];
    });
    return { ...character, fonts: Object.fromEntries(fonts) };
  };
}
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const rowOf = (content, { section, paragraph }) =>
  content.paragraphs.find((row) => row.section === section && row.paragraph === paragraph);

/**
 * The lines of the ranges, each `{section, paragraph, startUnit, endUnit}` of one paragraph in
 * display units. A line is `closed` when the end of its paragraph is copied too.
 */
export function selectionLines(content, ranges) {
  if (!ranges?.length) return null;
  const look = characterLooks(content),
    lines = [];
  for (const [index, range] of ranges.entries()) {
    const row = rowOf(content, range);
    if (!row) return null;
    const shape = {
      id: row.paraShapeId,
      key: row.paragraphShape,
      look: paragraphLook(row.paragraphShape),
    };
    const whole = range.startUnit === 0 && range.endUnit === row.text.length;
    let line = { runs: [], shape, closed: index + 1 < ranges.length || whole };
    lines.push(line);
    for (let unit = range.startUnit; unit < range.endUnit;) {
      const run = row.characterRanges?.find((item) => unit >= item.start && unit < item.end);
      const end = Math.min(run?.end ?? range.endUnit, range.endUnit);
      // A line break inside the paragraph parts its text into lines as the plain text does.
      for (const [part, text] of row.text.slice(unit, end).split('\n').entries()) {
        if (part) lines.push((line = { runs: [], shape, closed: line.closed }));
        const shown = text.replaceAll(OBJECT, '');
        if (shown)
          line.runs.push({ text: shown, id: run?.charShapeId, character: look(run?.charShapeId) });
      }
      unit = end;
    }
  }
  return lines;
}

/** The objects in the ranges, each with its line and its place among the letters of that line. */
export function selectionObjects(content, ranges) {
  const objects = [];
  let line = -1;
  for (const { section, paragraph, startUnit, endUnit } of ranges) {
    const { text } = rowOf(content, { section, paragraph });
    let letters = 0;
    line++;
    for (let unit = startUnit; unit < endUnit; unit++)
      if (text[unit] === OBJECT)
        objects.push({ place: { section, paragraph, unit }, line, unit: letters });
      else if (text[unit] === '\n') {
        line++;
        letters = 0;
      } else letters++;
  }
  return objects;
}

/** How plain text at a place looks: what text from outside keeps where it says nothing. */
export function caretLook(content, { unit, ...place }) {
  const row = rowOf(content, place);
  if (!row) return null;
  const run =
    row.characterRanges?.find((item) => unit > item.start && unit <= item.end) ??
    row.characterRanges?.[0];
  return {
    character: {
      ...characterLooks(content)(run?.charShapeId),
      ...PLAIN,
      shade: { kind: 'none' },
      effects: { script: 'normal' },
    },
    paragraph: paragraphLook(row.paragraphShape),
  };
}

const lineText = (line) => line.runs.map((run) => run.text).join('');
const linesText = (lines) => lines.map(lineText).join('\n');

/**
 * How the engine sets the look of `lines` that replace the text between two places. Null when the
 * text would look the same without it.
 */
export function pasteLook(content, start, end, lines) {
  const first = rowOf(content, start),
    last = rowOf(content, end);
  if (!first || !last || !lines?.length) return null;
  const look = characterLooks(content),
    withIds = fontsById(content);
  const units = (text) =>
    content.format === 'hwp5' ? text.length + 7 * (text.split('\t').length - 1) : text.length;
  const runs = [];
  let at = 0;
  for (const line of lines)
    for (const { text, id, character } of line.runs) {
      const startUnit = at;
      at += units(text);
      const known = id !== undefined && character && same(look(id), character);
      if (known) runs.push({ startUnit, endUnit: at, id });
      else if (character && Object.keys(character).length)
        runs.push({ startUnit, endUnit: at, patch: { character: withIds(character) } });
    }
  const head = start.unit === 0,
    tail = end.unit === last.text.length;
  const shapes = new Map(content.paragraphs.map((row) => [row.paraShapeId, row.paragraphShape]));
  const base = { id: first.paraShapeId };
  const shaped = lines.map((line, index) => {
    const own =
      line.closed && (index > 0 || head) && (index + 1 < lines.length || tail) && line.shape;
    if (!own) return base;
    if (own.id !== undefined && own.key && same(shapes.get(own.id), own.key)) return { id: own.id };
    return Object.keys(own.look).length ? { ...base, patch: { paragraph: own.look } } : base;
  });
  const unshaped = shaped.every((line) => !line.patch && line.id === base.id);
  const before = first.characterRanges?.find(
    (run) => start.unit - 1 >= run.start && start.unit - 1 < run.end,
  );
  if (
    unshaped &&
    lines.length === 1 &&
    start.unit > 0 &&
    first === last &&
    start.unit === end.unit &&
    runs.every((run) => run.id === before?.charShapeId)
  )
    return null;
  if (!runs.length && unshaped) return null;
  if (!unshaped && !Number.isInteger(base.id)) return null;
  return { runs, lines: unshaped ? [] : shaped };
}

/** The text copied last on this page, or offered by the clipboard, with its look. */
let kept = null;
const keyOf = (text) => normalizeParagraphReplacement(text);

/** Keeps the lines for a later paste. Returns what goes to the clipboard. */
export function keepLines(lines) {
  if (!lines) return null;
  const text = linesText(lines);
  if (!text) return null;
  const html = linesToHtml(lines);
  kept = { key: keyOf(text), text, lines, html };
  return { text, html };
}

/** Lines for pasted plain text: those copied here, or those of the HTML that came with it. */
export function keptLines(text, html = '', parser = globalThis.DOMParser) {
  if (typeof text !== 'string' || !text) return null;
  const key = keyOf(text);
  if (kept?.key === key && (!html || html.includes('data-hwpjs') || kept.offered === html))
    return kept;
  if (!html || typeof parser !== 'function') return null;
  const lines = linesFromHtml(html, parser);
  if (!lines?.some((line) => line.runs.length)) return null;
  kept = { key, text: linesText(lines), lines, offered: html };
  return kept;
}
