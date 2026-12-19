import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { printEquationSources } from '../../web/preview/print-equations.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM || new URL('hwpjs/hwpjs.wasm', root)),
);
const blank = new Uint8Array(await readFile(new URL('fixtures/image-insert-blank.hwpx', root)));
const defaults = {
  section: 0,
  paragraph: 1,
  start: 0,
  expectedText: '',
  script: 'a + b',
  width: 6000,
  height: 2000,
  baseLine: 85,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
};
const refused = /PrintObjectCoverageUnverified:equations/;

function useMetrics(t) {
  const original = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    getContext() {
      return this;
    }
    save() {}
    restore() {}
    measureText(text) {
      return { width: 7 * text.length, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 };
    }
  };
  t.after(() => {
    if (original === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = original;
  });
}

async function withReader(bytes, run) {
  const reader = createReaderRuntime({ wasmModule });
  const send = async (kind, options = {}) => {
    const reply = await reader.request({ kind, ...options });
    assert.ifError(reply.error ?? null);
    return reply;
  };
  try {
    const { content } = await send('load', { format: 'hwpx', bytes: bytes.slice() });
    await send('enable');
    return await run(send, content);
  } finally {
    await reader.dispose();
  }
}

function inspect(content, labels) {
  assert.deepEqual(content.equationPaintErrors, []);
  const [paragraph] = content.paragraphs;
  assert.equal(paragraph.text, '\ufffc');
  const [paint] = paragraph.equationPaint;
  assert.deepEqual(paragraph.inlinePrintEquationNodes, [paint.node]);
  const entries = printEquationSources(content);
  assert.equal(entries.size, 1);
  assert.equal(entries.get('0:0:0').paint, paint);
  assert.deepEqual(
    paint.layout.glyphs.map(({ request }) => paint.plan.requests[request].text),
    labels,
  );
}

test('inserted body equations retain print ownership through history, save and reopen', async (t) => {
  useMetrics(t);
  for (const [patch, labels] of [
    [{}, ['a', '+', 'b']],
    [
      { script: 'cos theta + x−y SIMEQ LNOT z', baseUnit: 1250 },
      ['cos', 'θ', '+', 'x', '−', 'y', '≃', '¬', 'z'],
    ],
    [
      { script: 'INTEGRAL_0^1 x dx + TRIANGLED PARTIAL DEG deg', baseLine: 70 },
      ['0', '1', 'x', 'dx', '+', '▽', '∂', '°', 'deg'],
    ],
    [
      { script: 'REIMAGE VDASH HLEFT BASE AST', width: 16000, height: 3200 },
      ['≓', '⊢', '⊣', '⌂', '∗'],
    ],
  ]) {
    const request = { ...defaults, ...patch };
    const saved = await withReader(blank, async (send) => {
      const { content } = await send('insert-equation', { request });
      inspect(content, labels);
      const { bytes } = await send('save');
      assert.equal(printEquationSources((await send('undo')).content).size, 0);
      assert.deepEqual((await send('save')).bytes, blank);
      inspect((await send('redo')).content, labels);
      assert.deepEqual((await send('save')).bytes, bytes);
      return bytes;
    });
    await withReader(saved, async (send, content) => {
      inspect(content, labels);
      assert.deepEqual((await send('save')).bytes, saved);
    });
    const editor = await createHwpxEditor(wasmModule);
    try {
      editor.open(saved);
      const [site] = editor.equationSites(0, {
        includeInlinePrintSource: true,
        includeFloatingPrintSource: true,
      });
      assert.equal(site.inline_print_source, true);
      assert.equal(site.floating_print_source, null);
      assert.equal(editor.equationScripts(0).rows[0].value, request.script);
      assert.deepEqual(editor.save(), saved);
    } finally {
      editor.close();
    }
  }
});

test('insertions with unsupported placement metadata or unresolved commands stay unprintable', async (t) => {
  useMetrics(t);
  for (const patch of [
    { font: 'Other' },
    { version: 'Equation Version 50' },
    { baseLine: 0 },
    { baseLine: 101 },
    { script: 'image' },
    { script: 'unverified' },
  ]) {
    await withReader(blank, async (send) => {
      const { content } = await send('insert-equation', { request: { ...defaults, ...patch } });
      assert.equal(content.paragraphs[0].equations.length, 1);
      assert.throws(() => printEquationSources(content), refused);
    });
  }
});
