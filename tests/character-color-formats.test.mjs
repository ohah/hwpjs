import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = (name) =>
  readFileSync(new URL('../apps/docs/docs/public/editor/fixtures/' + name, import.meta.url));

// Line colors come as text from HWPX and as 0xBBGGRR from HWP.
const hwpxColor = (row) => row.color?.toLowerCase();
const hwpColor = (row) => {
  const [red, green, blue] = [0, 8, 16].map((shift) =>
    ((row.raw_color >>> shift) & 0xff).toString(16).padStart(2, '0'),
  );
  return '#' + red + green + blue;
};

// Hangul 10 wrote the colors of these HWPX files in the order of HWP.
for (const [name, id, underline] of [
  ['charshape', 17, '#ff0000'],
  ['hyperlink', 7, '#0000ff'],
  ['linespacing', 5, '#0000ff'],
  ['issue144-fields-crossing-lineseg-boundary', 6, '#0000ff'],
])
  test(name + ': an underline has the same color in both formats', async (t) => {
    const hwpx = await createHwpxEditor(wasm);
    t.after(() => hwpx.close());
    const bytes = fixture(name + '.hwpx');
    hwpx.open(bytes);
    const hwp = await createExperimentalHwp5Editor(wasm, fixture(name + '.hwp'));
    t.after(() => hwp.close());
    const at = (rows) => rows.find((row) => row.id === id);
    assert.equal(hwpColor(at(hwp.characterUnderlineStyles())), underline);
    assert.equal(hwpxColor(at(hwpx.characterUnderlineStyles())), underline);
    assert.deepEqual(Buffer.from(hwpx.save()), bytes);
  });

test('selfintroduce: a shade has the same color in both formats', async (t) => {
  const hwpx = await createHwpxEditor(wasm);
  t.after(() => hwpx.close());
  hwpx.open(fixture('selfintroduce.hwpx'));
  const hwp = await createExperimentalHwp5Editor(wasm, fixture('selfintroduce.hwp'));
  t.after(() => hwp.close());
  const shades = [hwpx, hwp].map((editor) => editor.characterShades().find((row) => row.id === 6));
  assert.deepEqual(shades[0], shades[1]);
  assert.equal(shades[0].color, 0xffd700);
});
