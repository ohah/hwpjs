import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
for (const [format, name] of [
  ['hwpx', 'footnote-endnote.hwpx'],
  ['hwp5', 'footnote-endnote.hwp'],
])
  test(format + ': a search counts the letters of a note as the screen does', async () => {
    const runtime = createReaderRuntime({ wasmModule });
    const ask = async (message) => {
      const reply = await runtime.request(message);
      assert.equal(reply.error, undefined, reply.error);
      return reply;
    };
    const bytes = readFileSync('legacy/rust/crates/hwp-core/tests/fixtures/' + name);
    await ask({ kind: 'load', format, bytes: new Uint8Array(bytes) });
    const { content } = await ask({ kind: 'enable' });
    const shown = content.paragraphs.find((row) => row.text.includes('미주입니다'));
    const { documentText } = await ask({ kind: 'document-text-snapshot' });
    const row = documentText.rows.find(({ text }) => text.includes('미주입니다'));
    const { binding, readBinding } = documentText;
    const startUnit = row.text.indexOf('입니다');
    const { documentTextSelection: found } = await ask({
      kind: 'document-text-selection',
      request: {
        schemaVersion: 1,
        scope: 'native-document-text-selection',
        binding,
        readBinding,
        ref: row.ref,
        startUnit,
        endUnit: startUnit + 3,
        expectedOriginal: '입니다',
      },
    });
    assert.equal(found.beforeText, shown.text);
    assert.equal(shown.text.slice(found.target.startUnit, found.target.endUnit), '입니다');
    const { section, paragraph } = found.target;
    const { documentTextAnchor: caret } = await ask({
      kind: 'document-text-anchor',
      request: {
        schemaVersion: 1,
        scope: 'native-document-text-anchor',
        binding,
        readBinding,
        target: {
          kind: 'paragraph',
          section,
          paragraph,
          unit: shown.text.indexOf('입니다'),
          beforeText: shown.text,
        },
      },
    });
    assert.deepEqual([caret.ref, caret.startUnit], [row.ref, startUnit]);
  });
