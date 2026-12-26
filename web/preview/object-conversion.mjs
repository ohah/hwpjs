import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { equationBox } from './equation-render-content.mjs';
import { describeObjects, shapeNodeAt } from './object-description.mjs';
import { groupMembers } from './object-details.mjs';
import { objectUnits } from './object-set-insert.mjs';
import { signedInt32 } from './signed-int32.mjs';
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
  const build = to === 'hwp5' ? hwp5Objects : hwpxObjects;
  const make = async (kept) => {
    if (!kept.length) throw Error('ObjectHasNoOtherFormat');
    const skipped = specs.length - kept.length;
    return { ...(await build(module, kept, read)), ...(skipped && { skipped }) };
  };
  const kept = specs.filter(Boolean),
    plain = kept.filter(({ members }) => !members?.some(({ picture }) => picture));
  if (plain.length === kept.length) return make(kept);
  // A picture whose file is damaged or lies turned stays out with its group.
  return make(kept).catch(() => make(plain));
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

/**
 * A group stands where one of its shapes stood, and a new picture cannot say from where its place is
 * measured. So a group of pictures gets a rectangle for a while.
 */
const helper = {
  kind: 'rectangle',
  box: {},
  stroke: { style: 0, color: 0, width: 0 },
  fill: null,
  place: { x: 0, y: 0, width: 1000, height: 1000 },
};
const needsHelper = ({ kind, members, place }) =>
  kind === 'group' && !place.inLine && members.every((member) => member.kind === 'picture');
/** The objects of a group go in one by one, where the group shows them. */
function apart(specs) {
  return specs.flatMap((spec) => {
    if (spec.kind !== 'group') return [spec];
    const { x, y, relations, wrap } = spec.place;
    const members = needsHelper(spec) ? [...spec.members, helper] : spec.members;
    return members.map((member) => ({
      ...member,
      place: {
        ...member.place,
        inLine: false,
        x: signedInt32(x) + member.place.x,
        y: signedInt32(y) + member.place.y,
        relations: [relations[0], relations[1], 0, 0],
        wrap,
      },
    }));
  });
}
/** Leaves out the part of a new picture that the old one did not show. */
function cropPicture(editor, content, node, { crop, sides }) {
  const { recordNode = node } = content.pictures.find((row) => row.pictureNode === node);
  const { bounds, leaseKey } = editor.capturePictureCrop({ section: 0, pictureNode: recordNode });
  const [left, top, right, bottom] = crop.map((value, at) => {
    const side = at % 2 ? bounds.height : bounds.width;
    return Math.round(Math.min(side, Math.max(0, (value * side) / sides[at % 2])));
  });
  if (left || top || right < bounds.width || bottom < bounds.height)
    done(editor.commitPictureCrop({ leaseKey, crop: { left, top, right, bottom } }));
  else editor.releasePictureCrop(leaseKey);
}
/** Turns the shapes that lay turned, and makes groups of those that were one. */
async function arrange(editor, format, specs, content) {
  const node = async (index) =>
    shapeNodeAt(await content(), (format === 'hwp5' ? LEAD : 0) + index * objectUnits(format));
  const rewrite = async (index, action, values = {}, own) => {
    const outcome = editor.rewriteSection({
      section: 0,
      node: own ?? (await node(index)),
      action,
      historyRevision: editor.historyRevision(),
      ...values,
    });
    // A shape can lie where it has to already.
    if (outcome.application === 'unknown' || outcome.error)
      throw Error(outcome.error ?? 'ObjectConversionFailed');
  };
  for (const [index, { place, picture }] of apart(specs).entries()) {
    if (picture) {
      const { crop, light } = picture;
      if (crop) await cropPicture(editor, await content(), await node(index), picture);
      const [x, y, value] = light;
      if (x || y || value) await rewrite(index, 'picture-look', { x, y, value });
      await rewrite(index, 'stand', { value: 0 });
      await rewrite(index, 'flow', { value: place.wrap });
      await rewrite(index, 'place', { x: signedInt32(place.x), y: signedInt32(place.y) });
    }
    if (!place?.turn) continue;
    const { angle, flip } = place.turn;
    if (flip[0]) await rewrite(index, 'flip-horizontal');
    if (flip[1]) await rewrite(index, 'flip-vertical');
    if (angle) await rewrite(index, 'turn-to', { value: angle });
    // Its box is another one now.
    if (!place.inLine)
      await rewrite(index, 'place', { x: signedInt32(place.x), y: signedInt32(place.y) });
  }
  for (const [index, spec] of specs.entries()) {
    if (spec.kind !== 'group') continue;
    const { x, y, inLine } = spec.place;
    const own = needsHelper(spec) ? [...spec.members, helper] : spec.members;
    const members = [];
    for (const [member, { place, kind }] of own.entries())
      members.push({
        kind,
        node: await node(index + member),
        // The corner of a turned group can be a unit off.
        x: Math.max(0, place.x),
        y: Math.max(0, place.y),
      });
    // The group takes its place from the first one.
    const first = Math.max(
      0,
      members.findIndex(({ kind }) => kind !== 'picture'),
    );
    members.unshift(...members.splice(first, 1));
    if (members.length > 1)
      await rewrite(
        index,
        'group',
        { members: members.map(({ node, x, y }) => ({ node, x, y })) },
        members[0].node,
      );
    if (own !== spec.members) {
      const shown = await content(),
        group = await node(index);
      const inside = groupMembers(shown, { section: 0, drawingNode: group }).at(-1).nodes[0];
      await rewrite(index, 'part-remove', { inside }, group);
    }
    if (inLine) await rewrite(index, 'stand', { value: 1 });
    else await rewrite(index, 'place', { x: signedInt32(x), y: signedInt32(y) });
  }
}

const imageOf = ({ place: { width, height }, picture }) => ({
  imageBytes: picture.bytes,
  width,
  height,
});

async function hwp5Objects(module, specs, read) {
  const editor = await open(module, 'hwp5', await createNewDocumentBytes(module, 'hwp5'));
  const at = (paragraph) =>
    editor.currentReferences(0, { first: paragraph, count: 1 }).references[0];
  const start = (index) => LEAD + index * objectUnits('hwp5');
  try {
    editor.enableHistoryDefault();
    const all = apart(specs),
      content = () => read('hwp5', editor.save({ allowStaleLayout: true }).bytes);
    for (const [index, spec] of all.entries()) {
      const place = { reference: at(0), start: start(index) };
      done(
        spec.kind === 'equation'
          ? editor.insertEquation({ ...place, ...spec.values })
          : spec.kind === 'picture'
            ? editor.insertImage({ ...place, ...imageOf(spec) })
            : editor.insertControl({ ...place, kind: spec.kind, box: boxOf(spec) }),
      );
    }
    await fillBoxes(editor, all, content);
    await arrange(editor, 'hwp5', specs, content);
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
    const all = apart(specs),
      content = () => read('hwpx', editor.saveForDisplay());
    for (const [unit, spec] of all.entries()) {
      const { schemaVersion: _, ...owner } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
      if (spec.kind === 'equation') {
        const { expected_text: expectedText, ...place } = owner;
        const { colorRgb: _color, lineMode: _mode, ...values } = spec.values;
        done(editor.insertEquation({ ...place, start: unit, expectedText, ...values }));
      } else if (spec.kind === 'picture')
        done(editor.insertImage({ target: { ...owner, unit }, ...imageOf(spec) }));
      else
        done(
          editor.insertControl({ target: { ...owner, unit }, kind: spec.kind, box: boxOf(spec) }),
        );
    }
    await fillBoxes(editor, all, content);
    await arrange(editor, 'hwpx', specs, content);
    const bytes = withEquationLooks(editor.saveForDisplay(), specs);
    return { object: places[0], others: places.slice(1), bytes };
  } finally {
    editor.close();
  }
}
