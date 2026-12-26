// Typing that keeps the lines of its paragraph replaces those lines only. Here every such page is
// compared with the page that a complete layout gives.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { changedParagraph } from '../web/preview/draft-row-patch.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { createRenderer } from '../web/preview/renderer.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';

const root = new URL('../', import.meta.url);
const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);

const rounded = (value) =>
  JSON.parse(
    JSON.stringify(value, (_, item) =>
      typeof item === 'number' ? Math.round(item * 1e6) / 1e6 : item,
    ),
  );

function harness(t) {
  const fonts = new EventTarget();
  const context = new Proxy(
    {
      measureText: (text) => ({
        width: [...text].reduce((sum, value) => sum + (value > '\xff' ? 10 : 6), 0),
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 2,
      }),
    },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  const canvas = {
    width: 300,
    height: 150,
    style: {},
    dataset: {},
    ownerDocument: { fonts },
    getContext: () => context,
    getBoundingClientRect: () => ({
      width: parseFloat(canvas.style.width),
      height: parseFloat(canvas.style.height),
    }),
  };
  const viewport = Object.assign(new EventTarget(), {
    clientWidth: 800,
    clientHeight: 600,
    scrollTop: 0,
    scrollLeft: 0,
  });
  const environment = { ratio: 1, epoch: Object.freeze({}) };
  const frames = [];
  const renderer = createRenderer(canvas, viewport, { style: {} }, () => {}, {
    devicePixelRatio: () => environment.ratio,
    geometryMeasurementEpoch: () => environment.epoch,
    requestFrame: (frame) => frames.push(frame),
    cancelFrame() {},
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  });
  t.after(() => renderer.close());
  return {
    renderer,
    viewport,
    environment,
    canvas,
    paint() {
      for (const frame of frames.splice(0)) frame();
    },
    /** The boxes of a page stay the same object as long as nothing is laid out. */
    patched(act) {
      const { boxes, pages } = renderer.layout();
      act();
      const layout = renderer.layout();
      return layout.pages === pages && layout.boxes === boxes;
    },
    /** New fonts ask for a complete layout of what is shown now. */
    complete() {
      const shown = rounded(renderer.layout());
      fonts.dispatchEvent(new Event('loadingdone'));
      assert.deepEqual(rounded(renderer.layout()), shown);
    },
  };
}

async function open(name) {
  const runtime = createReaderRuntime({ wasmModule });
  const { content } = await runtime.request({
    kind: 'load',
    format: name.endsWith('x') ? 'hwpx' : 'hwp5',
    bytes: await readFile(new URL('apps/docs/docs/public/editor/fixtures/' + name, root)),
  });
  await runtime.request({ kind: 'enable' });
  return { runtime, content };
}
const at = (content, paragraph) =>
  content.paragraphs.find((row) => row.section === 0 && row.paragraph === paragraph);
const typed = (row, unit, text) => ({
  section: row.section,
  paragraph: row.paragraph,
  text: row.text.slice(0, unit) + text + row.text.slice(unit),
  characterRanges: row.characterRanges.map((range) => ({
    ...range,
    start: range.start >= unit && range.start > 0 ? range.start + text.length : range.start,
    end: range.end >= unit ? range.end + text.length : range.end,
  })),
});
/** The content the worker keeps: unchanged parts are the objects of the content before. */
const keep = (before, after) => {
  if (Object.is(before, after) || !before || !after) return after;
  if (typeof before !== 'object' || typeof after !== 'object') return after;
  if (Array.isArray(before) !== Array.isArray(after)) return after;
  const keys = Object.keys(after);
  const result = Array.isArray(after) ? [] : {};
  let equal = keys.length === Object.keys(before).length;
  for (const key of keys) {
    result[key] = keep(before[key], after[key]);
    if (!Object.hasOwn(before, key) || !Object.is(result[key], before[key])) equal = false;
  }
  return equal ? before : result;
};
const options = (resourceEpoch) => ({
  resourceDocument: 'one',
  resourceEpoch,
  preserveScroll: true,
});

for (const name of ['charshape.hwpx', 'charshape.hwp'])
  test(`${name}: a letter, and the saved letter, look as after a complete layout`, async (t) => {
    const { runtime, content: opened } = await open(name);
    const view = harness(t);
    let content = opened;
    let epoch = 0;
    view.renderer.show(content, options(epoch));
    const rows = content.paragraphs.filter(
      (row) => row.editable && row.text.length > 2 && !row.text.includes('\ufffc'),
    );
    assert.ok(rows.length > 1);
    for (const { paragraph } of rows.slice(0, 4))
      for (const [index, text] of ['가', 'b'].entries()) {
        const row = at(content, paragraph);
        const unit = index ? row.text.length : 1;
        assert.equal(
          view.patched(() => view.renderer.preview(typed(row, unit, text))),
          true,
        );
        view.complete();
        const reply = await runtime.request({
          kind: 'splice',
          section: 0,
          paragraph,
          startUnit: unit,
          endUnit: unit,
          text,
        });
        assert.equal(reply.error, undefined);
        const saved = keep(content, reply.content);
        const patched = view.patched(() => view.renderer.show(saved, options(++epoch)));
        // The first edit also says what can be edited from now on, for tables and pictures alike.
        if (name.endsWith('x') && epoch > 1) assert.equal(patched, true);
        assert.equal(
          view.renderer.paragraph({ section: 0, paragraph }).text,
          at(saved, paragraph).text,
        );
        view.complete();
        content = saved;
      }
  });

for (const [name, count] of [
  ['multicolumns-widths.hwpx', 3],
  ['multicolumns-widths.hwp', 3],
])
  test(`${name}: typing in columns keeps the pages`, async (t) => {
    const { content } = await open(name);
    const view = harness(t);
    view.renderer.show(content, options(0));
    // The last column definitions of this file give each column a width of its own.
    // In HWP5 the definition is a letter of the first paragraph of its zone.
    const rows = content.paragraphs.filter((row) => /\d/.test(row.text));
    assert.equal(rows.length, count);
    const plain = rows.filter((row) => !row.text.includes('\ufffc'));
    for (const row of plain)
      for (const text of ['가', '가나다라 마바사']) {
        assert.equal(
          view.patched(() => view.renderer.preview(typed(row, row.text.length, text))),
          true,
        );
        view.complete();
        view.renderer.preview(null);
      }
    // More text than one line of the column holds.
    const long = '가나다라 '.repeat(30);
    assert.equal(
      view.patched(() => view.renderer.preview(typed(rows.at(-1), rows.at(-1).text.length, long))),
      false,
    );
    view.complete();
  });

for (const name of ['multicolumns-widths.hwpx', 'multicolumns-widths.hwp'])
  test(`${name}: each column layout begins as far below the last as Hancom Office draws it`, async () => {
    const { content } = await open(name);
    const layout = name.endsWith('x') ? createPlaceholderPageLayout() : layoutHwp5PageContent;
    const { rows, pages } = layout(
      content,
      (text) => ({ width: text.length * 8, height: 1000 / 75 }),
      100,
    );
    // In HWP5 the definition is a letter, and the text beside it stays on its line.
    assert.deepEqual(
      rows.map((row) => row.text.replaceAll('\ufffc', '')),
      ['1', '2', '3'],
    );
    // The first page picture shows 26 pixels of 82.2 units: a letter of 1000 and the 1134 of the section.
    assert.deepEqual(
      rows.map((row) => Math.round((row.y - pages[0].page.y) * 75)),
      [0, 2134, 4268],
    );
  });

test('a line with an object in it gets a complete layout', async (t) => {
  const { content } = await open('charshape.hwp');
  const view = harness(t);
  view.renderer.show(content, options(0));
  const row = content.paragraphs.find((value) => value.text.includes('\ufffc'));
  assert.equal(
    view.patched(() => view.renderer.preview(typed(row, row.text.length, '가'))),
    false,
  );
});

test('text that changes the lines, or that is not there any more, gets a complete layout', async (t) => {
  const { content } = await open('charshape.hwpx');
  const view = harness(t);
  view.renderer.show(content, options(0));
  const row = content.paragraphs.find((value) => value.editable && value.text.length > 2);
  const draft = (value) => view.patched(() => view.renderer.preview(value));
  assert.equal(draft(typed(row, 1, '가'.repeat(200))), false);
  view.complete();
  assert.equal(draft(typed(row, 1, '가')), false);
  view.complete();
  assert.equal(draft(typed(row, 1, '가나')), true);
  assert.equal(draft({ ...typed(row, 0, ''), text: '', characterRanges: [] }), false);
  view.complete();
  assert.equal(
    view.patched(() => view.renderer.show({ ...content }, options(1))),
    false,
  );
  view.complete();
});

test('another way of measuring asks for a complete layout', async (t) => {
  const { content } = await open('charshape.hwpx');
  const view = harness(t);
  view.renderer.show(content, options(0));
  const row = content.paragraphs.find((value) => value.editable && value.text.length > 2);
  let count = 0;
  const draft = () =>
    view.patched(() => view.renderer.preview(typed(row, 1, count++ % 2 ? '나' : '가')));
  for (const change of [
    () => (view.environment.ratio = 2),
    () => (view.environment.epoch = Object.freeze({})),
    () => (view.viewport.clientWidth += 20),
    () => view.canvas.width++,
  ]) {
    assert.equal(draft(), true);
    // Painting sizes the canvas, and that is no such change.
    view.paint();
    assert.equal(draft(), true);
    change();
    assert.equal(draft(), false);
  }
  view.environment.epoch = null;
  draft();
  assert.equal(draft(), false);
});

test('only the text of one paragraph may differ', () => {
  const row = (paragraph, text) => ({ paragraph, text, lineSpacing: 160 });
  const before = { paragraphs: [row(0, 'a'), row(1, 'b')], tables: [], imageAvailable: true };
  const change = (value) => changedParagraph(before, { ...before, ...value });
  const [first, second] = before.paragraphs;
  assert.equal(change({}), -1);
  assert.equal(change({ imageAvailable: false }), -1);
  assert.equal(change({ paragraphs: [first, { ...second, text: 'c' }] }), 1);
  assert.equal(
    change({
      paragraphs: [
        { ...first, text: 'c' },
        { ...second, text: 'c' },
      ],
    }),
    null,
  );
  assert.equal(change({ paragraphs: [first, { ...second, lineSpacing: 100 }] }), null);
  assert.equal(change({ paragraphs: [first] }), null);
  assert.equal(change({ tables: [] }), null);
  assert.equal(change({ limited: true }), null);
});
