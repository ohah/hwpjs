import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import {
  pageBackgroundSections,
  pageBackgroundTone,
  pageBorderPlan,
} from '../web/preview/page-border.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));

async function open(format, bytes) {
  const hwpx = format === 'hwpx';
  const editor = hwpx
    ? await createHwpxEditor(wasm)
    : await createExperimentalHwp5Editor(wasm, bytes);
  if (hwpx) editor.open(bytes);
  editor.enableHistoryDefault();
  const save = () => {
    const saved = hwpx ? editor.save() : editor.save({ allowStaleLayout: true });
    return saved.bytes ?? saved;
  };
  return {
    save,
    undo: () => editor.undo(),
    border: () => editor.pageBorder(0),
    async content() {
      const load = { kind: 'load', format, bytes: new Uint8Array(save()) };
      return (await createReaderRuntime({ wasmModule }).request(load)).content;
    },
    change(pageBorder) {
      const options = { kind: 'page-border', pageBorder };
      if (!hwpx) {
        const { references } = editor.currentReferences(0, { count: 8 });
        return editor.insertControl({ reference: references[0], start: 16, ...options });
      }
      const { owner, ...place } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
      const expected_text = place.expected_text ?? place.text;
      const target = { section: 0, paragraph: 1, owner, unit: 0, expected_text };
      return editor.insertControl({ target, ...options });
    },
  };
}
const line = { style: 'DASH', width: 40, color: 0x1133ff };
const offsets = { left: 100, right: 200, top: 300, bottom: 400 };

for (const [format, name] of [
  ['hwpx', 'noori.hwpx'],
  ['hwp5', 'noori.hwp'],
])
  test(`${format}: the border and background of the pages are saved, read back and undone`, async () => {
    const source = fixture(name);
    const document = await open(format, source);
    const before = await document.content();
    assert.equal(document.border().lines.left.style, 'NONE');
    assert.deepEqual([document.border().basis, document.border().offsets.left], ['page', 1417]);
    const none = { style: 'NONE', width: 10, color: 0 };
    const lines = { left: line, right: line, top: none, bottom: line };
    const values = { lines, background: 0xffeecc, offsets, header: true, fillArea: 'border' };
    const result = document.change({ ...values, pages: 'not-first' });
    assert.deepEqual([result.application, result.controlCaret], ['applied', null], result.error);
    const expected = {
      lines,
      basis: 'page',
      offsets,
      header: true,
      footer: false,
      fillArea: 'border',
      borderPages: 'not_first',
      fillPages: 'not_first',
    };
    const saved = await document.content();
    const { section, background, image, ...rest } = saved.pageBorders[0];
    assert.deepEqual([section, background.solid.color, image], [0, 0xffeecc, null]);
    assert.deepEqual(rest, expected);
    // Cells and paragraphs keep their own borders.
    const look = (row) => [row.text, row.paragraphShape, row.tableCell?.borderFillId];
    assert.deepEqual(saved.paragraphs.map(look), before.paragraphs.map(look));
    // What is left out stays.
    const paper = { basis: 'paper', offsets };
    assert.equal(document.change(paper).application, 'applied');
    const kept = (await document.content()).pageBorders[0];
    assert.deepEqual([kept.lines, kept.background.solid.color], [lines, 0xffeecc]);
    assert.deepEqual([kept.basis, kept.header, kept.borderPages], ['paper', false, 'all']);
    document.change({ ...paper, background: null });
    assert.deepEqual((await document.content()).pageBorders[0].background, { none: {} });
    for (const bad of [
      { lines: { left: { ...line, style: 'WAVY' } } },
      { lines: { left: { ...line, width: 11 } } },
      { background: 0x1000000 },
      { offsets: { left: -1 } },
      { pages: 'odd' },
    ])
      assert.throws(() => document.change(bad), /InvalidControlInsert/);
    for (let i = 0; i < 3; i++) document.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(source));
  });

test('the border goes around the text area or along the edges of the paper', () => {
  const paper = { x: 0, y: 0, width: 794, height: 1122 };
  const page = { x: 100, y: 130, width: 594, height: 880 };
  const pages = [0, 1200].map((y) => ({
    paper: { ...paper, y },
    page: { ...page, y: page.y + y },
    section: 0,
  }));
  const none = { style: 'NONE', width: 10, color: 0 };
  const border = {
    section: 0,
    basis: 'page',
    header: false,
    footer: false,
    fillArea: 'paper',
    borderPages: 'all',
    fillPages: 'first_only',
    lines: { left: line, right: none, top: line, bottom: none },
    background: { solid: { color: 0xffeecc } },
    offsets: { left: 750, right: 1500, top: 2250, bottom: 3000 },
  };
  const plan = (change, layoutPages = pages) =>
    pageBorderPlan(
      {
        format: 'hwpx',
        pageSettings: [{ section_ordinal: 0, margin: { header: 3000, footer: 1500 } }],
        pageBorders: [{ ...border, ...change }],
      },
      { state: 'paginated', pages: layoutPages },
    );
  const [first, second] = plan({});
  assert.deepEqual(first.box, { x: 90, y: 100, width: 624, height: 950 });
  assert.deepEqual(
    first.lines.map(({ side }) => side),
    ['left', 'top'],
  );
  assert.deepEqual([first.fill.color, first.fill.box, second.fill], ['#ffeecc', paper, null]);
  const around = plan({ header: true, footer: true })[0].box;
  assert.deepEqual([around.y, around.height], [60, 1010]);
  const inside = { x: 10, y: 30, width: 764, height: 1052 };
  assert.deepEqual(plan({ basis: 'paper', fillArea: 'border' })[0].fill.box, inside);
  const hatch = { hatch: { face: 0xffffff, hatch: 0x112233, style: 'CROSS' } };
  const { state, background, color, kind } = plan({ background: hatch })[0].fill;
  assert.deepEqual([state, background, color, kind], ['pattern', '#ffffff', '#112233', 'CROSS']);
  const image = { mode: 'TOTAL', data: 1, brightness: 0, contrast: 0, gray: false, color: null };
  const pictured = plan({ background: null, image });
  assert.deepEqual([pictured[0].fill.state, pictured[0].fill.mode], ['image', 'TOTAL']);
  assert.deepEqual(pageBackgroundSections(pictured, 0, 500), [0]);
  assert.deepEqual(pageBackgroundSections(pictured, 1300, 500), []);
  assert.equal(pageBackgroundTone(pictured, 0), null);
  // The canvas cannot give a picture every look.
  assert.equal(plan({ background: null, image: { ...image, brightness: 30 } })[0].fill, null);
  const hidden = [{ ...pages[0], hideBorder: true, hideBackground: true }, pages[1]];
  assert.equal(plan({}, hidden).length, 1);
});
