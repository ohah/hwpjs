import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CONVERSION_LOSSES,
  convertHwp5ToHwpx,
  supportsHwpxConversion,
} from '../js/hwpx-convert.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { withStatedTables } from '../web/preview/stated-table-height.mjs';
import { growTextBoxes } from '../web/preview/text-box-growth.mjs';

const wasm = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  new Uint8Array(readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`));
const measure = (text) => ({
  width: [...text].reduce((sum, letter) => sum + (letter > '\u00ff' ? 13 : 7), 0),
  height: 13,
});
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule: wasm });
  const reply = await runtime.request({ kind: 'load', format, bytes });
  assert.equal(reply.error, undefined);
  return { runtime, content: reply.content };
}
/** Where every line of the text stands. Each format marks an object in the text in its own way. */
function lines(format, content) {
  const grown = withStatedTables(growTextBoxes(content, measure));
  const options = { wideTables: true };
  const layout =
    format === 'hwp5'
      ? layoutHwp5PageContent(grown, measure, 20000, options)
      : createPlaceholderPageLayout()(grown, measure, 20000, options);
  assert.equal(layout.state, 'paginated');
  return layout.rows.map(({ pageOrdinal, x, y, text }) => [
    pageOrdinal,
    Math.round(x),
    Math.round(y),
    (text ?? '').replace(/[\ufff9-\ufffc«»]/g, ''),
  ]);
}

test('an engine without the conversion says so', () => {
  assert.equal(supportsHwpxConversion(wasm), true);
  assert.equal(new Set(CONVERSION_LOSSES).size, CONVERSION_LOSSES.length);
});

for (const name of [
  'noori',
  'charshape',
  'parashape',
  'lists',
  'footnote-endnote',
  'headerfooter',
  'multicolumns-layout',
  'table-position',
  'sample-5017',
  'shapecontainer-2',
  'latex',
])
  test(`${name}: every line stands in the HWPX where it stood in the HWP`, async () => {
    const bytes = fixture(`${name}.hwp`);
    const converted = await convertHwp5ToHwpx(wasm, bytes);
    assert.deepEqual(converted.losses, []);
    const [before, after] = [
      lines('hwp5', (await open('hwp5', bytes)).content),
      lines('hwpx', (await open('hwpx', converted.bytes)).content),
    ];
    assert.deepEqual(after, before);
  });

test('a line between columns keeps its color', async () => {
  const converted = await convertHwp5ToHwpx(wasm, fixture('multicolumns-widths.hwp'));
  const { content } = await open('hwpx', converted.bytes);
  const [change] = content.paragraphFlows.flatMap((flow) => flow.column_changes ?? []);
  // Red in the lowest byte, as in the HWP document and in the HWPX that Hangul 10.0 wrote.
  assert.equal(change.declaration.line.color, 0x0000ff);
});

test('a picture without a stored size of its own is not given an empty one', async () => {
  const converted = await convertHwp5ToHwpx(wasm, fixture('sample-5017-pics.hwp'));
  const { content } = await open('hwpx', converted.bytes);
  assert.equal(content.pictures.length, 11);
  assert.deepEqual(content.pictures[0].crop.imageDimensions, [null, null]);
});

test('a distribution document and one with a password stay as they are', async () => {
  await assert.rejects(
    convertHwp5ToHwpx(wasm, fixture('distribution.hwp')),
    /DistributionDocument/,
  );
  await assert.rejects(
    convertHwp5ToHwpx(wasm, fixture('password-12345.hwp')),
    /UnsupportedEncryption/,
  );
  await assert.rejects(convertHwp5ToHwpx(wasm, new Uint8Array(8)));
});

test('an edited document is saved as HWPX and stays open', async () => {
  const { runtime } = await open('hwp5', fixture('charstyle.hwp'));
  await runtime.request({ kind: 'enable' });
  const saved = await runtime.request({ kind: 'save', format: 'hwpx' });
  assert.equal(saved.error, undefined);
  assert.equal(saved.format, 'hwpx');
  assert.deepEqual(saved.losses, []);
  await open('hwpx', saved.bytes);
  const own = await runtime.request({ kind: 'save' });
  assert.equal(own.format, 'hwp5');
  assert.equal(own.losses, undefined);
  const refused = await runtime.request({ kind: 'save', format: 'pdf' });
  assert.equal(refused.error, 'UnsupportedSaveFormat');
});

test('an HWPX document cannot be saved as HWP', async () => {
  const { runtime } = await open('hwpx', fixture('charstyle.hwpx'));
  await runtime.request({ kind: 'enable' });
  const refused = await runtime.request({ kind: 'save', format: 'hwp5' });
  assert.equal(refused.error, 'UnsupportedSaveFormat');
  assert.equal((await runtime.request({ kind: 'save', format: 'hwpx' })).format, 'hwpx');
});
