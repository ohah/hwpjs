import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HWPX_HYPERLINK_EDIT_ABI } from '../../js/abi-schema.mjs';

test('HWPX hyperlink ABI exact owner, stale binding and saved history', async () => {
  const wasmPath = process.env.HWPJS_TEST_WASM;
  assert(wasmPath, 'Set HWPJS_TEST_WASM to the isolated candidate');
  const module = await WebAssembly.compile(readFileSync(wasmPath));
  const exports = new Map(WebAssembly.Module.exports(module).map(({ name, kind }) => [name, kind]));
  for (const name of Object.keys(HWPX_HYPERLINK_EDIT_ABI))
    assert.equal(exports.get(name), 'function');
  const { exports: api } = await WebAssembly.instantiate(module);
  assert.equal(api.hwpx_edit_hyperlink_version(), 1);
  for (const [name, signature] of Object.entries(HWPX_HYPERLINK_EDIT_ABI))
    assert.equal(api[name].length, signature.params.length);

  const fixture = readFileSync(
    new URL('../../apps/docs/docs/public/editor/fixtures/hyperlink.hwpx', import.meta.url),
  );
  const decode = (ptr, len) => Buffer.from(new Uint8Array(api.memory.buffer, ptr, len));
  const input = (call, bytes) => {
    const ptr = api.cfb_alloc(bytes.length);
    assert(ptr);
    try {
      new Uint8Array(api.memory.buffer, ptr, bytes.length).set(bytes);
      return call(ptr, bytes.length);
    } finally {
      api.cfb_free(ptr, bytes.length);
    }
  };
  const error = () => decode(api.cfb_error_code_ptr(), api.cfb_error_code_len()).toString();
  const json = (call, value) => input(call, Buffer.from(JSON.stringify(value)));
  const output = () => {
    const bytes = decode(api.hwpx_edit_output_ptr(), api.hwpx_edit_output_len());
    api.hwpx_edit_output_free();
    return bytes;
  };
  const options = (selector) => {
    assert.equal(json(api.hwpx_edit_hyperlink_options, selector), 1, error());
    return JSON.parse(output());
  };
  const locate = (selection) => {
    assert.equal(json(api.hwpx_edit_locate_hyperlink, selection), 1, error());
    return JSON.parse(output());
  };
  const firstLink = { section: 0, paragraph: 1, start: 0, end: 9 };
  const apply = (witness, url) => json(api.hwpx_edit_apply_hyperlink, { witness, url });
  const save = () => {
    assert.equal(api.hwpx_edit_save(), 1, error());
    return output();
  };
  const reject = (call) => {
    const revision = api.hwpx_edit_history_revision();
    assert.equal(call(), 0);
    assert.equal(api.hwpx_edit_output_len(), 0);
    assert.equal(api.hwpx_edit_history_revision(), revision);
  };
  const insert = { operation: 'insert', section: 0, paragraph: 1, range: { start: 10, end: 19 } };
  const retarget = {
    operation: 'retarget',
    section: 0,
    paragraph: 1,
    target: { beginElement: 32, endElement: 44, beginId: 2100945676 },
  };
  const url = 'https://example.org/document?q=one&lang=ko';
  try {
    assert.equal(input(api.hwpx_edit_open, fixture), 1, error());
    assert.equal(json(api.hwpx_edit_hyperlink_options, insert), 0);
    assert.equal(json(api.hwpx_edit_history_enable_options, {}), 1, error());
    const initial = api.hwpx_edit_history_revision();
    assert.deepEqual(locate(firstLink), { target: retarget.target, url: 'http://naver.com' });
    assert.equal(locate({ ...firstLink, ...insert.range }), null);
    assert.equal(locate({ ...firstLink, start: 8, end: 11 }), null);
    reject(() => json(api.hwpx_edit_locate_hyperlink, { ...firstLink, paragraph: 3 }));
    assert.equal(error(), 'UnsupportedHyperlinkParameters');
    const first = options(insert);
    const original = options(retarget);
    assert.equal(first.expectedText, 'naver.com');
    assert.equal(first.textElement, 45);
    assert.equal(first.expectedUrl, null);
    assert.equal(original.ownerElement, first.ownerElement);
    assert.equal(original.expectedUrl, 'http://naver.com');
    assert.equal(original.textElement, null);
    assert.equal(first.historyRevision, initial);
    assert.match(first.binding.serial, /^\d+$/);
    assert.match(first.binding.session, /^s[0-9]+$/);

    reject(() => json(api.hwpx_edit_hyperlink_options, { ...insert, target: retarget.target }));
    reject(() => json(api.hwpx_edit_hyperlink_options, { ...retarget, paragraph: 3 }));
    reject(() =>
      json(api.hwpx_edit_hyperlink_options, {
        ...retarget,
        target: { ...retarget.target, endElement: 68 },
      }),
    );
    reject(() => apply({ ...first, ownerElement: first.ownerElement + 1 }, url));
    reject(() => apply({ ...first, textElement: first.textElement + 1 }, url));
    reject(() => apply({ ...first, expectedText: 'stale' }, url));
    reject(() => apply({ ...first, binding: { ...first.binding, serial: '99999' } }, url));
    reject(() => apply({ ...first, historyRevision: first.historyRevision + 1 }, url));
    reject(() => apply({ ...first, binding: { ...first.binding, session: 's99999' } }, url));
    reject(() => apply(first, 'https://:'));
    assert.equal(apply(original, original.expectedUrl), 2, error());
    assert.equal(api.hwpx_edit_history_revision(), initial);

    assert.equal(apply(original, url), 1, error());
    assert.equal(options(retarget).expectedUrl, url);
    assert.deepEqual(locate(firstLink), { target: retarget.target, url });
    const retargeted = save();
    reject(() => apply(first, url));
    assert.equal(api.hwpx_edit_undo(), 1, error());
    assert.deepEqual(save(), fixture);
    assert.equal(api.hwpx_edit_redo(), 1, error());
    assert.deepEqual(save(), retargeted);

    const prepared = options(insert);
    assert.equal(apply(prepared, url), 1, error());
    const inserted = save();
    assert.equal(api.hwpx_edit_undo(), 1, error());
    assert.deepEqual(save(), retargeted);
    assert.equal(api.hwpx_edit_redo(), 1, error());
    assert.deepEqual(save(), inserted);
    api.hwpx_edit_close();
    assert.equal(input(api.hwpx_edit_open, inserted), 1, error());
    assert.equal(json(api.hwpx_edit_history_enable_options, {}), 1, error());
    reject(() => apply(prepared, url));
    assert.deepEqual(save(), inserted);
    assert.equal(options(retarget).expectedUrl, url);
    assert.deepEqual(locate(firstLink), { target: retarget.target, url });
  } finally {
    api.hwpx_edit_close();
  }
});
