import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';

assert(process.env.HWPJS_TEST_WASM, 'HWPJS_TEST_WASM must point to the explicit candidate');
const wasm = readFileSync(process.env.HWPJS_TEST_WASM);
const original = readFileSync(
  new URL('../../apps/docs/docs/public/editor/fixtures/hyperlink.hwp', import.meta.url),
);
const href = 'https://example.org/new?search=%ED%95%9C';

async function open(t) {
  const editor = await createExperimentalHwp5Editor(wasm, original);
  t.after(() => editor.close());
  assert.equal(editor.supportsWebHyperlink(), false);
  editor.enableHistoryV2();
  assert.equal(editor.supportsWebHyperlink(), true);
  return editor;
}

test('H5 JS hyperlink transport binds witnesses to editor and delegates write outcome', async (t) => {
  const editor = await open(t);
  const other = await open(t);
  const witness = editor.webHyperlink(0, 12);
  assert.equal(witness.address, 'http://naver.com');
  assert.throws(
    () => other.retargetWebHyperlink({ witness, address: href }),
    /InvalidHwp5WebHyperlink/,
  );
  assert.throws(
    () => editor.retargetWebHyperlink({ witness: { ...witness }, address: href }),
    /InvalidHwp5WebHyperlink/,
  );
  assert.match(
    editor.retargetWebHyperlink({ witness, address: 'https://:' }).error,
    /InvalidHyperlinkAddress/,
  );
  assert.equal(editor.retargetWebHyperlink({ witness, address: href }).changed, true);
  assert.equal(editor.webHyperlink(0, 12).address, href);
  const fresh = editor.webHyperlink(0, 12);
  assert.equal(editor.retargetWebHyperlink({ witness: fresh, address: href }).nativeCode, 2);
  assert.match(
    editor.retargetWebHyperlink({ witness, address: href }).error,
    /StaleCurrentReference/,
  );
});

test('H5 JS hyperlink transport applies at original reference and preserves Unicode', async (t) => {
  const editor = await open(t);
  const other = await open(t);
  const ref = editor.currentSourceReferences(0, { first: 0, count: 1 }).references[0];
  const request = {
    reference: ref,
    startUnit: 51,
    endUnit: 51,
    label: ' 새 링크😀',
    address: href,
  };
  assert.throws(() => other.insertWebHyperlink(request), /InvalidCurrentReferenceScope/);
  assert.throws(
    () => editor.insertWebHyperlink({ ...request, label: '\ud800' }),
    /InvalidHwp5WebHyperlink/,
  );
  assert.equal(editor.insertWebHyperlink(request).changed, true);
  assert.equal(editor.webHyperlink(0, 12).address, href);
  assert.match(editor.insertWebHyperlink(request).error, /StaleCurrentReference/);
  assert.equal(editor.undo(), true);
  assert.deepEqual(Buffer.from(editor.save({ allowStaleLayout: true }).bytes), original);
});

test('H5 discovery minting stays scoped, validates display ranges, and finds the committed URL', async (t) => {
  const editor = await open(t);
  const other = await open(t);
  assert(editor.supportsWebHyperlinkDiscovery());
  const read = (reference, startUnit, endUnit) => ({
    reference,
    startUnit,
    endUnit,
  });
  const originalRef = () => editor.currentSourceReferences(0, { first: 0, count: 1 }).references[0];
  const selection = read(originalRef(), 4, 5);
  const witness = editor.webHyperlinkAtSelection(selection);
  assert.deepEqual(witness, editor.webHyperlink(0, 12));
  assert.equal(editor.webHyperlinkAtSelection(read(originalRef(), 14, 19)), null);
  assert.throws(() => other.webHyperlinkAtSelection(selection), /InvalidCurrentReferenceScope/);
  assert.throws(
    () => other.retargetWebHyperlink({ witness, address: href }),
    /InvalidHwp5WebHyperlink/,
  );
  assert.equal(editor.retargetWebHyperlink({ witness, address: href }).changed, true);
  assert.throws(() => editor.webHyperlinkAtSelection(selection), /StaleCurrentReference/);
  assert.equal(editor.webHyperlinkAtSelection(read(originalRef(), 4, 5)).address, href);
});
