import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decodeCharacterShapes } from '../../js/character-shapes-wire.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';

test('글꼴 빈칸 상태는 HCS2에서만 받아들이고 값 비트만 있는 행을 거부한다', () => {
  const bytes = new Uint8Array(20);
  bytes.set([72, 67, 83, 50, 1]);
  for (const [flag, expected] of [
    [0, {}],
    [8, { useFontSpace: false }],
    [24, { useFontSpace: true }],
  ]) {
    bytes[16] = flag;
    assert.deepEqual(decodeCharacterShapes(bytes, true), [
      { id: 0, height: null, bold: false, italic: false, ...expected },
    ]);
    assert.throws(() => decodeCharacterShapes(bytes), /InvalidCharacterShapes/);
  }
  for (const invalid of [16, 32]) {
    bytes[16] = invalid;
    assert.throws(() => decodeCharacterShapes(bytes, true), /InvalidCharacterShapes/);
  }
  bytes[3] = 49;
  bytes[16] = 8;
  assert.throws(() => decodeCharacterShapes(bytes), /InvalidCharacterShapes/);
  assert.throws(() => decodeCharacterShapes(bytes, true), /InvalidCharacterShapes/);
});

const wasm = await WebAssembly.compile(await readFile(process.env.HWPJS_TEST_WASM));
for (const format of ['hwp', 'hwpx'])
  test(`${format} 글꼴 빈칸 조회 전후에 기존 글자 모양 조회 결과를 유지한다`, async () => {
    const bytes = await readFile(
      new URL(`../../apps/docs/docs/public/editor/fixtures/charshape.${format}`, import.meta.url),
    );
    const editor =
      format === 'hwp'
        ? await createExperimentalHwp5Editor(wasm, bytes)
        : await createHwpxEditor(wasm);
    try {
      if (format === 'hwpx') editor.open(bytes);
      const original = editor.characterShapes();
      assert.ok(original.length > 0);
      assert.deepEqual(
        editor.characterShapes({ includeFontSpace: true }),
        original.map((shape) => ({ ...shape, useFontSpace: false })),
      );
      assert.deepEqual(editor.characterShapes(), original);
    } finally {
      editor.close();
    }
  });
