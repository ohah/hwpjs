import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { attachParagraphBorders } from '../web/preview/paragraph-border-content.mjs';
import { characterBorderBoxes, characterBorderPlans } from '../web/preview/character-borders.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = (name) =>
  readFileSync(new URL('../apps/docs/docs/public/editor/fixtures/' + name, import.meta.url));

test('both formats name the border of a character shape, and one without color draws nothing', async (t) => {
  const hwpx = await createHwpxEditor(wasm);
  t.after(() => hwpx.close());
  hwpx.open(fixture('selfintroduce.hwpx'));
  const hwp = await createExperimentalHwp5Editor(wasm, fixture('selfintroduce.hwp'));
  t.after(() => hwp.close());
  for (const editor of [hwpx, hwp]) {
    const content = attachParagraphBorders(editor, {});
    assert.equal(content.characterBordersError, undefined);
    assert.ok(content.characterBorders.shapes.length > 0);
    assert.equal(characterBorderPlans(content).size, 0);
  }
});

test('neighbours with one look share a box, and an object or a hanging space ends it', () => {
  const plan = (look) => ({ look, strokes: [], fill: { state: 'solid', color: look } });
  const yellow = plan('#ffff00'),
    blue = plan('#0000ff');
  const text = 'ab\ufffccd ';
  const row = {
    text,
    startUnit: 3,
    width: 50,
    boundaries: Array.from({ length: 7 }, (_, index) => ({ unit: 3 + index, x: index * 10 })),
  };
  const plans = [yellow, yellow, yellow, yellow, blue, blue];
  const boxes = characterBorderBoxes(row, (unit) => ({
    plan: plans[unit - 3],
    top: unit === 4 ? 98 : 100,
    height: 10,
  }));
  assert.deepEqual(
    boxes.map(({ plan: { look }, x, right, top, bottom }) => [look, x, right, top, bottom]),
    [
      ['#ffff00', 0, 20, 98, 110],
      ['#ffff00', 30, 40, 100, 110],
      ['#0000ff', 40, 50, 100, 110],
    ],
  );
});
