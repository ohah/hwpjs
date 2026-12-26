import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { bulletPictureTargets, paintNumberPrefix } from '../web/preview/number-prefix-paint.mjs';
import { paragraphMarkerPlan } from '../web/preview/paragraph-marker.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const file = (path) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
const picture = file('src/testing/fixtures/image-source-crop/own-quadrants.png');
const measure = () => ({ width: 7, height: 16, em: 12 });

for (const [format, name] of [
  ['hwpx', 'noori.hwpx'],
  ['hwp5', 'noori.hwp'],
])
  test(`${format}: a picture stands before two paragraphs, is saved and goes with one undo`, async () => {
    const source = file(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`);
    const hwpx = format === 'hwpx';
    const editor = hwpx
      ? await createHwpxEditor(wasm)
      : await createExperimentalHwp5Editor(wasm, source);
    if (hwpx) editor.open(source);
    editor.enableHistoryDefault();
    const save = () => {
      const saved = hwpx ? editor.save() : editor.save({ allowStaleLayout: true });
      return new Uint8Array(saved.bytes ?? saved);
    };
    const load = async (bytes) => {
      const reader = createReaderRuntime({ wasmModule });
      const { content } = await reader.request({ kind: 'load', format, bytes });
      return { reader, content };
    };
    const { content: before } = await load(source);
    const index = before.paragraphs.findIndex((row) => !row.tableCell && row.text?.length > 20);
    const options = { kind: 'numbering', numbering: { picture, paragraphs: 2 } };
    let result;
    if (hwpx) {
      const place = { section: 0, paragraph: index + 1 };
      const { owner, ...rest } = editor.inlineObjectOwner(place);
      const expected_text = rest.expected_text ?? rest.text;
      result = editor.insertControl({
        target: { ...place, owner, unit: 0, expected_text },
        ...options,
      });
    } else {
      const { references } = editor.currentReferences(0, { count: 1024 });
      result = editor.insertControl({ reference: references[index], start: 0, ...options });
    }
    assert.equal(result.application, 'applied', result.error);

    const { reader, content } = await load(save());
    const plans = content.paragraphs
      .slice(index - 1, index + 3)
      .map((row) => paragraphMarkerPlan(row, 600, measure)?.prefix);
    assert.deepEqual(
      plans.map((prefix) => prefix?.picture !== undefined),
      [false, true, true, false],
    );
    // The place is as wide as a letter, however wide the gauge is.
    assert.equal(plans[1].glyphWidth, 12);
    assert.equal(plans[1].picture, plans[2].picture);
    const [target] = bulletPictureTargets({ rows: [{ numberPrefix: plans[1] }] });
    const { bytes } = await reader.request({ kind: 'table-background-bytes', ...target });
    assert.deepEqual(Buffer.from(bytes), Buffer.from(picture));

    editor.undo();
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
  });

test('a picture keeps its proportions in the place of the letter', () => {
  const drawn = [];
  const row = {
    y: 100,
    x: 50,
    height: 16,
    numberPrefix: { picture: 1, offset: 0, glyphWidth: 12, height: 16 },
  };
  const ctx = { drawImage: (_bitmap, ...box) => drawn.push(box) };
  paintNumberPrefix(ctx, row, 0, {}, null, 0, () => ({ width: 40, height: 20 }));
  assert.deepEqual(drawn[0].slice(2), [12, 6]);
  paintNumberPrefix(ctx, row, 0, {}, null, 0, () => undefined);
  assert.equal(drawn.length, 1);
});
