import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { equationBox } from './equation-render-content.mjs';
import { describeObjects } from './object-description.mjs';
import { objectUnits } from './object-set-insert.mjs';
import { readStoredZip, writeStoredZip } from './stored-zip.mjs';
import { pasteLook } from './styled-clipboard.mjs';

/** The settings of the section stand in front of the first text. */
const LEAD = 16;
const done = (outcome) => {
  if (outcome.application !== 'applied') throw Error(outcome.error ?? 'ObjectConversionFailed');
};
/**
 * Copied objects as a small document of the other format. What only one of the formats can say is
 * left out, and `skipped` counts the objects that cannot go at all. `read(format, bytes)` gives
 * the content of a document.
 */
export async function convertObjectDocument(
  module,
  { from, to, object, others = [], bytes },
  read,
) {
  const source = await open(module, from, bytes);
  let specs;
  try {
    specs = describeObjects(
      await read(from, bytes),
      source,
      [object, ...others].map((place) => place.unit),
      (values) => equationBox(source, values),
    );
  } finally {
    source.close();
  }
  const kept = specs.filter(Boolean);
  if (!kept.length) throw Error('ObjectHasNoOtherFormat');
  const build = to === 'hwp5' ? hwp5Objects : hwpxObjects;
  const skipped = specs.length - kept.length;
  return { ...(await build(module, kept, read)), ...(skipped && { skipped }) };
}

async function open(module, format, bytes) {
  if (format === 'hwp5') return createExperimentalHwp5Editor(module, bytes);
  const editor = await createHwpxEditor(module);
  editor.open(bytes);
  return editor;
}

/** Puts the text of the boxes in, from the last one, so that the others keep their numbers. */
async function fillBoxes(editor, specs, read) {
  const texts = specs.filter((spec) => spec.kind === 'textbox');
  if (!texts.length) return;
  const content = await read();
  const boxes = content.paragraphs.filter((row) => row.section === 0 && row.drawingText);
  for (const [index, { lines }] of [...texts.entries()].toReversed()) {
    const place = { section: 0, paragraph: boxes[index].paragraph, unit: 0 };
    const text = lines.map((line) => line.runs.map((run) => run.text).join('')).join('\n');
    // The numbers of the looks are those of the other document.
    const own = lines.map((line) => ({
      ...line,
      runs: line.runs.map(({ text, character }) => ({ text, character })),
      shape: { look: line.shape.look },
    }));
    const look = pasteLook(content, place, place, own),
      { unit: startUnit } = place,
      // The engine of HWPX counts paragraphs from one.
      at = place.paragraph + (content.format === 'hwpx' ? 1 : 0),
      ranges = [{ section: 0, paragraph: at, startUnit, endUnit: startUnit }];
    if (look) editor.replaceStyledRanges({ ranges, text, look });
    else if (text) editor.replaceParagraphRanges({ ranges, text });
  }
}

const LINES = ['none', 'solid', 'dot', 'dash', 'dash-dot', 'dash-dot-dot'];
const WRAPS = ['square', 'top-and-bottom', 'behind-text', 'in-front-of-text'];
const DOWN = ['paper', 'page', 'para'],
  ACROSS = ['paper', 'page', 'column', 'para'],
  DOWN_FROM = ['top', 'center', 'bottom'],
  ACROSS_FROM = ['left', 'center', 'right'];
function boxOf({ box, place, stroke, fill }) {
  const { width, height, inLine, x, y, wrap } = place;
  const [down, across, downFrom, acrossFrom] = place.relations;
  return {
    ...box,
    width,
    height,
    ...(inLine ? { inLine } : { x, y }),
    look: {
      lineColor: stroke.color ?? 0,
      lineWidth: Math.round(stroke.width ?? 0),
      lineStyle: LINES[stroke.style] ?? 'solid',
      fill,
      wrap: WRAPS[wrap] ?? 'in-front-of-text',
      down: DOWN[down] ?? 'paper',
      across: ACROSS[across] ?? 'paper',
      downFrom: DOWN_FROM[downFrom] ?? 'top',
      acrossFrom: ACROSS_FROM[acrossFrom] ?? 'left',
    },
  };
}

async function hwp5Objects(module, specs, read) {
  const editor = await open(module, 'hwp5', await createNewDocumentBytes(module, 'hwp5'));
  const at = (paragraph) =>
    editor.currentReferences(0, { first: paragraph, count: 1 }).references[0];
  const start = (index) => LEAD + index * objectUnits('hwp5');
  try {
    editor.enableHistoryDefault();
    for (const [index, spec] of specs.entries()) {
      const place = { reference: at(0), start: start(index) };
      done(
        spec.kind === 'equation'
          ? editor.insertEquation({ ...place, ...spec.values })
          : editor.insertControl({ ...place, kind: spec.kind, box: boxOf(spec) }),
      );
    }
    await fillBoxes(editor, specs, () =>
      read('hwp5', editor.save({ allowStaleLayout: true }).bytes),
    );
    const copies = specs.map((_, index) =>
      editor.copyObject({ reference: at(0), start: start(index) }),
    );
    return { ...copies[0], others: copies.slice(1).map((copy) => copy.object) };
  } finally {
    editor.close();
  }
}

const SECTION = 'Contents/section0.xml';
/** A new equation is black and stands in the line as a letter. */
function withEquationLooks(bytes, specs) {
  const equations = specs.filter(({ kind }) => kind === 'equation');
  if (!equations.some(({ values }) => values.colorRgb || values.lineMode)) return bytes;
  const parts = new Map(readStoredZip(bytes));
  let index = 0;
  const section = new TextDecoder()
    .decode(parts.get(SECTION))
    .replace(/<hp:equation\b[^>]*>/g, (tag) => {
      const { colorRgb, lineMode } = equations[index++].values;
      return tag
        .replace(/ textColor="[^"]*"/, ` textColor="#${colorRgb.toString(16).padStart(6, '0')}"`)
        .replace(/ lineMode="[^"]*"/, ` lineMode="${lineMode ? 'LINE' : 'CHAR'}"`);
    });
  parts.set(SECTION, new TextEncoder().encode(section));
  return writeStoredZip([...parts]);
}

async function hwpxObjects(module, specs, read) {
  const places = specs.map((_, unit) => ({ section: 0, paragraph: 1, unit }));
  const editor = await open(module, 'hwpx', await createNewDocumentBytes(module, 'hwpx'));
  try {
    editor.enableHistoryDefault();
    for (const [unit, spec] of specs.entries()) {
      const { schemaVersion: _, ...owner } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
      if (spec.kind === 'equation') {
        const { expected_text: expectedText, ...place } = owner;
        const { colorRgb: _color, lineMode: _mode, ...values } = spec.values;
        done(editor.insertEquation({ ...place, start: unit, expectedText, ...values }));
      } else
        done(
          editor.insertControl({ target: { ...owner, unit }, kind: spec.kind, box: boxOf(spec) }),
        );
    }
    await fillBoxes(editor, specs, () => read('hwpx', editor.saveForDisplay()));
    const bytes = withEquationLooks(editor.saveForDisplay(), specs);
    return { object: places[0], others: places.slice(1), bytes };
  } finally {
    editor.close();
  }
}
