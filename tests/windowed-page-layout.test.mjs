import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { createPageLayoutSession } from '../web/preview/page-layout-session.mjs';
import { inlinePictureIndex } from '../web/preview/picture-inline.mjs';
import { createPreviewTextMeasure } from '../web/preview/preview-text-measure.mjs';
import { layoutPageSections } from '../web/preview/page-section-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { moveLayoutRow } from '../web/preview/layout-world-offset.mjs';
import { alignTextRow } from '../web/preview/line-alignment.mjs';
import { withStatedTables } from '../web/preview/stated-table-height.mjs';
import { createTextStyle } from '../web/preview/text-style.mjs';
import { cutPaperSections } from '../web/preview/wide-table-paper.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const source = readFileSync(
  new URL('../apps/docs/docs/public/editor/fixtures/noori.hwpx', import.meta.url),
);
const options = { wideTables: true };

const ctx = {
  font: '16px serif',
  measureText(text) {
    const [, size, unit] = /([\d.]+)(px|pt)/.exec(ctx.font);
    const pixels = Number(size) * (unit === 'pt' ? 4 / 3 : 1);
    const width =
      [...text].reduce((sum, letter) => sum + (letter < '\u007f' ? 0.5 : 1), 0) * pixels;
    return {
      width,
      actualBoundingBoxAscent: pixels * 0.8,
      actualBoundingBoxDescent: pixels * 0.2,
    };
  },
};
const measureOf = (content) =>
  createPreviewTextMeasure(ctx, createTextStyle(content, ctx.font, { projectionMemo: true }), {
    pictures: inlinePictureIndex(content),
    projectionMemo: true,
    stableContext: true,
  });

/** The first place where two values are not the same. */
function difference(one, two, path = '') {
  if (Object.is(one, two)) return null;
  if (typeof one === 'number' && typeof two === 'number' && Math.abs(one - two) < 1e-6) return null;
  if (!one || !two || typeof one !== 'object' || typeof two !== 'object')
    return `${path}: ${one} / ${two}`;
  if (Array.isArray(one) && one.length !== two.length)
    return `${path}.length: ${one.length} / ${two.length}`;
  for (const key of new Set([...Object.keys(one), ...Object.keys(two)])) {
    const found = difference(one[key], two[key], `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

async function openLongDocument() {
  const runtime = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined, reply.error);
    if (reply.content?.paragraphs) content = reply.content;
  };
  await send({ kind: 'load', format: 'hwpx', bytes: new Uint8Array(source) });
  await send({ kind: 'enable' });
  const plain = () =>
    content.paragraphs.filter(
      (row, index) =>
        content.paragraphFlows[index].host === 'body' &&
        !row.text.includes('\ufffc') &&
        row.editable,
    );
  const type = (paragraph, text, startUnit = 0, endUnit = startUnit) =>
    send({
      kind: 'splice',
      section: paragraph.section,
      paragraph: paragraph.paragraph,
      startUnit,
      endUnit,
      text,
    });
  const rows = plain();
  for (let at = 0; at < rows.length; at += Math.ceil(rows.length / 10))
    await type(rows[at], '글이 여러 쪽에 걸치도록 넣은 문장입니다. '.repeat(70));
  return { send, type, plain, content: () => withStatedTables(content) };
}

test('an edit lays out the pages around it like the whole document', async () => {
  const document = await openLongDocument();
  const whole = createPlaceholderPageLayout();
  const session = createPageLayoutSession({ shortTime: 0, retryAfter: 0 });
  const measure = () => measureOf(document.content());
  const first = session.layout(document.content(), measure(), options);
  assert.equal(first.state, 'paginated');
  assert.ok(first.pages.length >= 10, `${first.pages.length} pages`);

  const at = (part) => document.plain()[Math.floor(document.plain().length * part)];
  const place = ({ section, paragraph }) => ({ section, paragraph });
  const edits = {
    'a letter in front': () => document.type(at(0.1), '가'),
    'a letter behind': () => document.type(at(0.8), '나'),
    'a new line': () => document.send({ kind: 'split', ...place(at(0.4)), atUnit: 0, endUnit: 0 }),
    'its first letter': () => document.type(at(0.4), '다'),
    'a long text': () => document.type(at(0.2), '줄이 늘어나는 긴 글입니다. '.repeat(30)),
    'a removed text': () => document.type(at(0.2), '', 0, 300),
    'a new line at the end': () =>
      document.send({ kind: 'split', ...place(at(0.95)), atUnit: 0, endUnit: 0 }),
  };
  let taken = 0;
  for (const [name, edit] of Object.entries(edits)) {
    await edit();
    const content = document.content();
    let layout = session.layout(content, measure(), options);
    if (session.windowed()) taken++;
    // The pages behind follow step by step. Then all of them are right.
    while (session.pending()) session.step();
    layout = session.layout(content, measure(), options);
    const expected = whole(content, measure(), undefined, options);
    assert.equal(difference(layout, expected), null, name);
  }
  assert.ok(taken >= 5, `${taken} of ${Object.keys(edits).length} were laid out in part`);
});

test('another size of the letters lays out the whole document', async () => {
  const document = await openLongDocument();
  let count = 0;
  const layoutWhole = Object.assign((...args) => (count++, layoutPages(...args)), {
    choice: () => layoutPages.choice(),
  });
  const layoutPages = createPlaceholderPageLayout();
  const session = createPageLayoutSession({ shortTime: 0, layoutWhole });
  const layout = (environment) =>
    session.layout(document.content(), measureOf(document.content()), options, environment);
  layout(['one']);
  await document.type(document.plain()[0], '가');
  layout(['one']);
  assert.equal(count, 1);
  layout(['two']);
  assert.equal(count, 2);
});

test('a part of narrow pages stands in the middle of the widest sheet', () => {
  const box = (x, width) => ({ x, y: 20, width, height: 100 });
  const section = ({ pageSettings: [{ width }], paragraphs }) => ({
    state: 'paginated',
    height: 120,
    rows: paragraphs.map((row) => ({ ...row, x: 20, y: 20, pageOrdinal: 0 })),
    pages: [{ ordinal: 0, paper: box(20, width), page: box(20, width), columns: [] }],
  });
  const content = (widths) => ({
    format: 'hwpx',
    pageSettings: widths.map((width, section_ordinal) => ({ section_ordinal, width })),
    paragraphs: widths.map((_, own) => ({ section: own, paragraph: own, text: '' })),
  });
  const measure = () => 0;
  const whole = layoutPageSections(content([100, 100, 300]), measure, 100, section);
  const part = layoutPageSections(
    { ...content([100, 100]), sheetBounds: { left: 20, right: 320 } },
    measure,
    100,
    section,
  );
  assert.equal(whole.pages[0].paper.x, 120);
  assert.deepEqual(part.pages, whole.pages.slice(0, 2));
  assert.deepEqual(part.rows, whole.rows.slice(0, 2));
});

test('a line keeps the place it had before an object moved it when its section moves', () => {
  const row = { section: 1, y: 40, flowAnchorY: 20, pageOrdinal: 0 };
  assert.deepEqual(moveLayoutRow(row, 100, 3), {
    section: 1,
    y: 140,
    flowAnchorY: 120,
    pageOrdinal: 3,
  });
});

test('only the sections that the whole document cuts at the paper edge are cut in a part', () => {
  const paper = { x: 0, y: 0, width: 100, height: 100, wideTables: true },
    referenceBoxes = { paper };
  const wide = { section: 1, x: 10, y: 0, width: 200, height: 10, referenceBoxes },
    line = { kind: 'text', section: 0, x: 90, y: 0, width: 50, height: 10, referenceBoxes };
  const pages = [{ section: 0 }, { section: 1 }];
  assert.deepEqual([...cutPaperSections({ pages, boxes: [wide], rows: [line] })], [1]);
  const cut = { ...line, pageClip: paper };
  assert.deepEqual([...cutPaperSections({ pages, boxes: [wide], rows: [cut] })].toSorted(), [0, 1]);
  assert.equal(cutPaperSections({ pages, boxes: [], rows: [cut] }).size, 0);
});

test('a justified line of object marks and spaces alone stays as it is', () => {
  const row = {
    kind: 'text',
    text: '\ufffc\ufffc   ',
    startUnit: 0,
    endUnit: 5,
    width: 200,
    paragraphShape: { alignment: 0 },
    boundaries: [0, 0, 0, 5, 10, 15].map((x, unit) => ({
      unit,
      x,
      ...(unit && { glyphWidth: x && 5 }),
    })),
  };
  assert.equal(alignTextRow(row), row);
});
