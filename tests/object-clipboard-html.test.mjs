import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  OBJECT_HTML_BYTES,
  carriedObject,
  markObject,
  namesObject,
} from '../web/preview/object-clipboard-html.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { sharedAnchorShifts, stepAside } from '../web/preview/object-arrangement.mjs';
import { sourceTextChange } from '../web/preview/text-offsets.mjs';

const object = { section: 0, paragraph: 0x80000000, unit: 16 };

test('the HTML of a copied object carries its document, and refuses what is not one', () => {
  const bytes = Uint8Array.from({ length: 100_000 }, (_, index) => index % 251);
  const own = { id: 'a-1', format: 'hwp5', table: true, alone: { object, bytes } };
  const html = markObject(own, '<table></table>');
  assert.ok(namesObject(html, 'a-1') && html.endsWith('<table></table>'));
  const carried = carriedObject(html);
  assert.deepEqual(
    { ...carried, bytes: null },
    { format: 'hwp5', table: true, object, bytes: null },
  );
  assert.deepEqual(carried.bytes, bytes);
  assert.equal(carriedObject(markObject({ id: 'a-1' })), null);
  for (const [from, to] of [
    ['"hwp5"', '"doc"'],
    ['0,2147483648,16', '0,99999999999,16'],
    ['0,2147483648,16', '0,-1,16'],
    [/data-hwpjs-document="[^"]*"/, 'data-hwpjs-document="%%%"'],
  ])
    assert.equal(carriedObject(html.replace(from, to)), null);
  const large = { object, bytes: new Uint8Array(OBJECT_HTML_BYTES + 1) };
  assert.equal(carriedObject(markObject({ ...own, alone: large })), null);
});

test('several objects keep their places and how far each has to move', () => {
  const others = [{ ...object, unit: 24 }],
    shifts = [
      { x: 0, y: 0 },
      { x: -75, y: 1200 },
    ];
  const alone = { object, others, bytes: Uint8Array.of(1, 2, 3) };
  const html = markObject({ id: 'b', format: 'hwp5', alone, shifts });
  assert.deepEqual(carriedObject(html), { format: 'hwp5', table: false, shifts, ...alone });
  assert.equal(carriedObject(html.replace(';-75,1200', '')), null);
});

test('objects of several paragraphs lie as they did once one paragraph holds them', () => {
  const own = (x, y, verticalOffset, verticalReference = 2) => ({
    box: { x, y },
    placement: {
      verticalOffset,
      horizontalOffset: 0,
      verticalReference,
      horizontalReference: 0,
      verticalAlignment: 0,
      horizontalAlignment: 0,
    },
  });
  // The paragraphs begin at 100, 160 and 100 pixels. A place on the paper stays.
  assert.deepEqual(sharedAnchorShifts([own(10, 110, 750), own(10, 160, 0), own(10, 90, 6750, 0)]), [
    { x: 0, y: 0 },
    { x: 0, y: 4500 },
    { x: 0, y: 0 },
  ]);
});

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
for (const [format, name] of [
  ['hwp5', 'latex.hwp'],
  ['hwpx', 'latex.hwpx'],
])
  test(`${format}: a copied object leaves the rest of its document behind`, async () => {
    const open = async (bytes) => {
      const { request } = createReaderRuntime({ wasmModule });
      const { content, error } = await request({ kind: 'load', format, bytes });
      assert.equal(error, undefined);
      return { request, content };
    };
    const { request, content } = await open(
      new Uint8Array(readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`)),
    );
    const enabled = (await request({ kind: 'enable' })).content ?? content;
    const row = enabled.paragraphs.find(({ paragraph }) => paragraph === 3);
    const unit = row.text.lastIndexOf('\ufffc');
    const place = sourceTextChange({ startUnit: unit, endUnit: unit }, row.sourceOffsets);
    const copied = await request({
      kind: 'copy-object',
      section: 0,
      paragraph: 3,
      unit: place.startUnit,
      ...(row.currentReference && { reference: row.currentReference }),
      alone: true,
    });
    assert.equal(copied.error, undefined);
    const { content: alone } = await open(copied.bytes);
    assert.ok(enabled.paragraphs.some(({ text }) => /[^\ufffc]/.test(text)));
    assert.match(alone.paragraphs.map(({ text }) => text).join(''), /^\ufffc+$/);
  });

test('a copy steps aside from its original, and from an earlier copy', () => {
  const box = { x: 100, y: 50, width: 40, height: 20 };
  const still = { x: 0, y: 0 };
  const own = [{ box, shift: still }];
  assert.equal(stepAside(own, []), 0);
  assert.equal(stepAside(own, [{ ...box, width: 60 }, null]), 0);
  assert.equal(stepAside(own, [box]), 10);
  assert.equal(stepAside(own, [box, { ...box, x: 110, y: 60 }]), 20);
  assert.equal(stepAside([{ box, shift: { x: 750, y: 0 } }], [box]), 0);
  assert.equal(stepAside([{ box: null, shift: still }], [box]), 0);
});
