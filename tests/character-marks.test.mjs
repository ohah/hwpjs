import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { emphasisedLetters, paintEmphasisMarks } from '../web/preview/character-emphasis-paint.mjs';
import {
  partText,
  readPackageParts,
  textPart,
  writePackageParts,
} from '../web/preview/package-parts.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { createTextStyle } from '../web/preview/text-style.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = readFileSync(
  new URL('../legacy/rust/crates/hwp-core/tests/fixtures/noori.hwpx', import.meta.url),
);

test('강조점과 글자 위치를 읽어 글자마다 적용한다', async () => {
  const parts = readPackageParts(new Uint8Array(fixture)),
    name = 'Contents/header.xml';
  const header = (await partText(parts.get(name)))
    .replaceAll(/symMark="[^"]*"/g, 'symMark="DOT_ABOVE"')
    .replaceAll(
      /<hh:offset [^>]*>/g,
      '<hh:offset hangul="-20" latin="10" hanja="0" japanese="0" other="0" symbol="0" user="0"/>',
    );
  const bytes = writePackageParts(
    [...parts.values()].map((part) => (part.name === name ? textPart(name, header) : part)),
  );
  const runtime = createReaderRuntime({ wasmModule });
  const { content, error } = await runtime.request({ kind: 'load', format: 'hwpx', bytes });
  assert.equal(error, undefined);
  assert.equal(content.characterEmphasisMarks.length, content.characterShapes.length);
  const style = createTextStyle(content, '16px sans-serif');
  const paragraph = content.paragraphs.find((row) => /[가-힣]/.test(row.text));
  const unit = paragraph.text.search(/[가-힣]/);
  assert.equal(style.emphasis(paragraph, unit), 'dot_above');
  // 음수는 줄보다 위다. 줄과 밑줄의 자리는 그대로다.
  const size = style.fontHeight(paragraph, unit);
  assert.ok(Math.abs(style.letterShift(paragraph, unit) + size * 0.2) < 1e-9);
  await runtime.dispose();
});

test('강조점은 빈칸과 개체에는 찍지 않는다', () => {
  const row = {
    text: '가 나\ufffc다',
    startUnit: 4,
    boundaries: [0, 10, 15, 25, 60, 70].map((x, index) => ({ unit: index + 4, x })),
  };
  assert.deepEqual(emphasisedLetters(row, 4, 9), [
    { x: 0, width: 10 },
    { x: 15, width: 10 },
    { x: 60, width: 10 },
  ]);
  assert.deepEqual(emphasisedLetters(row, 6, 7), [{ x: 15, width: 10 }]);
});

test('검정 위점은 글자 크기에 맞추고 속이 빈 위점의 크기와 위치는 유지한다', () => {
  const circles = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    arc(x, y, r) {
      circles.push({ x, y, r });
    },
    stroke() {
      circles.at(-1).stroke = true;
    },
    fill() {},
  };
  for (const [size, diameter] of [
    [12, 1],
    [16, 1.375],
    [24, 2.125],
  ]) {
    paintEmphasisMarks(ctx, 'dot_above', [{ x: 3, width: 12 }], 10, 40, size);
    const { x, y, r } = circles.pop();
    assert.equal(x, 19);
    assert.ok(Math.abs(r * 2 - diameter) < 0.09);
    assert.ok(Math.abs((40 - y) / size - 0.15) < 0.01);
  }
  paintEmphasisMarks(ctx, 'ring_above', [{ x: 3, width: 12 }], 10, 40, 20);
  assert.deepEqual(circles, [{ x: 19, y: 39.35, r: 1.3, stroke: true }]);
});
