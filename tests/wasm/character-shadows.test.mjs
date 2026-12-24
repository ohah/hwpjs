import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decodeCharacterShadows } from '../../js/character-shadows.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import {
  characterShadowStyle,
  paintCharacterShadow,
} from '../../web/preview/character-shadow-style.mjs';
import { attachCharacterShadows } from '../../web/preview/character-shadow-content.mjs';

const wasm = process.env.HWPJS_TEST_WASM;
assert(wasm, 'HWPJS_TEST_WASM required');
const fixture = (name) =>
  readFile(new URL(`../../apps/docs/docs/public/editor/fixtures/${name}`, import.meta.url));
const module = new WebAssembly.Module(await readFile(wasm));
const encode = (value) => new TextEncoder().encode(JSON.stringify(value));

const opened = async (name) => {
  if (name.endsWith('.hwp')) {
    const editor = await createExperimentalHwp5Editor(module, await fixture(name));
    editor.enableHistoryV2();
    return editor;
  }
  const editor = await createHwpxEditor(module);
  editor.open(await fixture(name));
  editor.enableHistoryV2();
  return editor;
};

for (const name of ['charshape.hwp', 'charshape.hwpx'])
  test(`${name} tells a shadow as soon as a letter has one, and no longer after undo`, async () => {
    const editor = await opened(name);
    try {
      assert.deepEqual(editor.characterShadows(), []);
      const query = editor.queryFormatting({
        schemaVersion: 1,
        binding: editor.atomicFormattingCapabilities().binding,
        selectors: [
          {
            kind: 'original-paragraph',
            section: 0,
            // Paragraphs of HWPX count from one.
            paragraph: name.endsWith('x') ? 2 : 1,
            ranges: [{ startUnit: 0, endUnit: 1 }],
          },
        ],
        fields: ['character.shadow'],
      });
      const applied = editor.applyFormattingPatch({
        schemaVersion: 1,
        binding: query.binding,
        targets: query.targets,
        patch: {
          character: { shadow: { kind: 'drop', offsetX: 10, offsetY: -15, color: 0xa1b2c0 } },
        },
      });
      assert.equal(applied.error, undefined, applied.error);
      const [row, ...others] = editor.characterShadows();
      assert.deepEqual(others, []);
      assert.deepEqual(
        { ...row, id: 0 },
        { id: 0, kind: 'drop', offsetX: 10, offsetY: -15, color: 0xa1b2c0 },
      );
      assert.ok(editor.characterShapes().some(({ id }) => id === row.id));
      editor.undo();
      assert.deepEqual(editor.characterShadows(), []);
      editor.redo();
      assert.equal(editor.characterShadows().length, 1);
    } finally {
      editor.close();
    }
  });

test('an engine that does not tell leaves the letters as they are', () => {
  const content = attachCharacterShadows(
    {
      characterShadows() {
        throw new Error('HwpxCharacterShadowsAbiUnavailable');
      },
    },
    {},
  );
  assert.deepEqual(content, {
    characterShadows: null,
    characterShadowsError: 'HwpxCharacterShadowsAbiUnavailable',
  });
});

test('HWP5 equations tell the size of their box', async () => {
  const editor = await opened('latex.hwp');
  try {
    const boxes = editor.equationBoxes(0);
    const nodes = editor.equationSites(0).map((site) => site.equationNode);
    assert.equal(boxes.length, 20);
    assert.ok(boxes.every((box) => nodes.includes(box.node)));
    // The first one is E=mr^2=..., as wide and high as in the HWPX of the same document.
    assert.deepEqual([boxes[0].width, boxes[0].height], [9805, 4233]);
  } finally {
    editor.close();
  }
});

test('a shadow that says something else is refused', () => {
  const row = { id: 3, kind: 'drop', offsetX: 10, offsetY: -10, color: 0xb2b2b2 };
  assert.deepEqual(decodeCharacterShadows(encode([row])), [row]);
  for (const change of [
    { kind: 'none' },
    { offsetX: 1.5 },
    { offsetY: null },
    { color: 0x1000000 },
    { color: -1 },
    { more: 1 },
  ])
    assert.throws(
      () => decodeCharacterShadows(encode([{ ...row, ...change }])),
      /InvalidCharacterShadows/,
    );
});

test('a drop falls once and a continuous shadow fills the way to the letter', () => {
  const shadow = { id: 3, kind: 'drop', offsetX: 10, offsetY: 20, color: 0x0000b2 };
  const drop = characterShadowStyle(shadow, '40px serif');
  assert.deepEqual(drop, { dx: 4, dy: 8, steps: 1, color: '#0000b2' });
  const continuous = characterShadowStyle({ ...shadow, kind: 'continuous' }, '40px serif');
  assert.equal(continuous.steps, 8);
  assert.equal(characterShadowStyle(undefined, '40px serif'), null);
  const calls = [];
  const context = { save() {}, restore() {}, fillText: (...call) => calls.push(call) };
  paintCharacterShadow(context, continuous, '글', 100, 50);
  assert.equal(calls.length, 8);
  assert.deepEqual(calls[0], ['글', 104, 58]);
  assert.deepEqual(calls.at(-1), ['글', 100.5, 51]);
  assert.equal(context.fillStyle, '#0000b2');
});
