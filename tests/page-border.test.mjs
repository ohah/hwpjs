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
import { PAGE_BACKGROUND_NODE } from '../js/page-border.mjs';
import { applyTableImageTone } from '../web/preview/table-image-tone.mjs';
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
    /** The file behind the pages of a saved document. */
    async picture() {
      const reader = createReaderRuntime({ wasmModule });
      await reader.request({ kind: 'load', format, bytes: new Uint8Array(save()) });
      const page = { section: 0, listNode: PAGE_BACKGROUND_NODE };
      return (await reader.request({ kind: 'table-background-bytes', ...page })).bytes;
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
for (const format of ['hwpx', 'hwp5'])
  test(format + ': the pages get lines on a color or a gradient behind them', async () => {
    const name = format === 'hwpx' ? 'shaperect.hwpx' : 'shaperect.hwp';
    let document = await open(format, fixture(name));
    const saved = async (background) => {
      document.change({ background });
      document = await open(format, new Uint8Array(document.save()));
      return document.border().background;
    };
    assert.deepEqual(await saved({ hatch: 'SLASH', face: 0xffeecc, color: 0x3366cc }), {
      hatch: { face: 0xffeecc, hatch: 0x3366cc, style: 'SLASH' },
    });
    const { linear } = await saved({ angle: 90, from: 0xffffff, to: 0x3366cc });
    assert.deepEqual([linear.angle, linear.colors], [90, [0xffffff, 0x3366cc]]);
    assert.deepEqual((await saved(0x112233)).solid.color, 0x112233);
    assert.throws(() => document.change({ background: { hatch: 'DOTS', face: 0, color: 0 } }));
  });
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

const picture = (type) =>
  new Uint8Array(
    readFileSync(
      new URL(`../src/testing/fixtures/image-source-crop/own-quadrants.${type}`, import.meta.url),
    ),
  );
for (const [format, name] of [
  ['hwpx', 'noori.hwpx'],
  ['hwp5', 'noori.hwp'],
])
  test(`${format}: a picture is put behind the pages, laid in another way and taken away`, async () => {
    const source = fixture(name);
    const document = await open(format, source);
    const before = await document.content();
    const page = async () => (await document.content()).pageBorders[0];
    const done = (value) => {
      const result = document.change(value);
      assert.equal(result.application, 'applied', result.error);
    };
    assert.throws(() => document.change({ image: { mode: 'ROUND' } }), /InvalidControlInsert/);
    assert.throws(() => document.change({ image: { mode: 'TOTAL', data: 'x' } }), TypeError);
    assert.equal(document.change({ image: { mode: 'TILE' } }).error, 'MissingBackgroundImage');
    const text = new TextEncoder().encode('no picture');
    assert.equal(document.change({ image: { mode: 'TILE', data: text } }).application, 'unapplied');
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(source));

    const png = picture('png');
    done({ background: 0xffeecc, image: { mode: 'TOTAL', data: png } });
    const { image } = await page();
    assert.deepEqual(
      [image.mode, image.brightness, image.contrast, image.gray, image.color],
      ['TOTAL', 0, 0, false, 0xffeecc],
    );
    assert.deepEqual(Buffer.from(await document.picture()), Buffer.from(png));
    // The rest of the document keeps its pictures and borders.
    const look = (row) => [row.text, row.paragraphShape, row.tableCell?.borderFillId];
    assert.deepEqual((await document.content()).paragraphs.map(look), before.paragraphs.map(look));

    done({ image: { mode: 'CENTER' } });
    assert.deepEqual([(await page()).image.mode, (await page()).image.color], ['CENTER', 0xffeecc]);
    // A line or another color leaves the picture.
    done({ lines: { top: line }, background: null });
    assert.deepEqual([(await page()).image.mode, (await page()).image.color], ['CENTER', null]);
    assert.deepEqual(Buffer.from(await document.picture()), Buffer.from(png));

    const jpeg = picture('jpg');
    done({ image: { mode: 'TILE', data: jpeg } });
    assert.equal((await page()).image.mode, 'TILE');
    assert.deepEqual(Buffer.from(await document.picture()), Buffer.from(jpeg));
    done({ image: null });
    const bare = await page();
    assert.deepEqual([bare.image, bare.background, bare.lines.top], [null, { none: {} }, line]);
    for (let i = 0; i < 5; i++) document.undo();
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
  const look = (change) => plan({ background: null, image: { ...image, ...change } })[0].fill;
  assert.equal(look({ brightness: 30 }).bitmapTone, 'brightness30');
  // The canvas cannot give a picture every look.
  assert.equal(look({ contrast: 30 }).bitmapTone, 'look:0:30:color');
  assert.equal(look({ contrast: 30, gray: true }).bitmapTone, 'look:0:30:gray');
  assert.equal(look({ contrast: 130 }), null);
  const tone = (name) => [...applyTableImageTone(new Uint8ClampedArray([0, 100, 250, 9]), name)];
  assert.deepEqual(tone('brightness10'), [25, 125, 255, 9]);
  assert.deepEqual(tone('brightness-20'), [0, 49, 199, 9]);
  assert.throws(() => tone('brightness101'), /UnsupportedTableImageTone/);
  // Less contrast draws the levels to the middle, and a watermark in color takes the measured curve.
  assert.deepEqual(tone('look:0:-50:color'), [64, 114, 189, 9]);
  assert.deepEqual(tone('look:70:-50:color'), [198, 238, 255, 9]);
  assert.equal(new Set(tone('look:10:20:gray').slice(0, 3)).size, 1);
  const hidden = [{ ...pages[0], hideBorder: true, hideBackground: true }, pages[1]];
  assert.equal(plan({}, hidden).length, 1);
});
