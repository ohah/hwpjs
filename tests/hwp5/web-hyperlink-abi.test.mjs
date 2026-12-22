import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const wasmPath = process.env.HWPJS_TEST_WASM;
assert(wasmPath, 'HWPJS_TEST_WASM must point to the explicit candidate');
const module = new WebAssembly.Module(readFileSync(wasmPath));
const fixture = (name) =>
  readFileSync(new URL(`../../apps/docs/docs/public/editor/fixtures/${name}.hwp`, import.meta.url));
const original = fixture('hyperlink');
const address = 'https://host.example.:443/a%20b?q=1&x=%2F#fragment';

function editor(t) {
  const wasm = new WebAssembly.Instance(module).exports;
  t.after(() => wasm.hwp5_edit_close());

  function input(bytes, call) {
    const ptr = wasm.cfb_alloc(bytes.length);
    assert(ptr);
    try {
      new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
      return call(ptr, bytes.length);
    } finally {
      wasm.cfb_free(ptr, bytes.length);
    }
  }
  function json(value, call) {
    return input(Buffer.from(JSON.stringify(value)), call);
  }
  function output() {
    try {
      return Buffer.from(
        new Uint8Array(
          wasm.memory.buffer,
          wasm.hwp5_edit_output_ptr(),
          wasm.hwp5_edit_output_len(),
        ),
      );
    } finally {
      wasm.hwp5_edit_output_free();
    }
  }
  function error() {
    return Buffer.from(
      new Uint8Array(wasm.memory.buffer, wasm.cfb_error_ptr(), wasm.cfb_error_len()),
    ).toString();
  }
  function open(bytes, managed = true) {
    assert.equal(input(bytes, wasm.hwp5_edit_open), 1, error());
    assert.equal(wasm.hwp5_edit_web_hyperlink_version(), 0);
    if (managed) {
      assert.equal(json({}, wasm.hwp5_edit_history_enable_options), 1, error());
      assert.equal(wasm.hwp5_edit_web_hyperlink_version(), 1);
    }
  }
  function query(control = 12) {
    assert.equal(wasm.hwp5_edit_web_hyperlink(0, control), 1, error());
    return JSON.parse(output());
  }
  function save() {
    assert.equal(wasm.hwp5_edit_save(1), 1, error());
    return output();
  }
  function reference(paragraph = 0) {
    assert.equal(wasm.hwp5_edit_current_source_references(0, paragraph, 1), 1, error());
    return JSON.parse(output()).references[0];
  }
  return { wasm, json, input, error, open, query, save, reference, output };
}

test('H5 web link ABI retarget validates grammar, epochs and history on actual HWP', (t) => {
  const { wasm, json, error, open, query, save } = editor(t);
  open(original, false);
  assert.equal(wasm.hwp5_edit_web_hyperlink(0, 12), 0);
  assert.match(error(), /HistoryNotEnabled/);
  assert.equal(json({}, wasm.hwp5_edit_history_enable_options), 1, error());
  const witness = query();
  assert.equal(witness.address, 'http://naver.com');
  const request = { schemaVersion: 1, witness, address };
  for (const invalid of [
    'https://:',
    'https://u@host.example/',
    'https://host.example/%x1',
    'https://host.example:65536/',
    'https://host..example/',
    'https://host.example/' + 'a'.repeat(2048),
  ]) {
    assert.equal(json({ ...request, address: invalid }, wasm.hwp5_edit_retarget_web_hyperlink), 0);
    assert.match(error(), /InvalidHyperlinkAddress/);
  }
  assert.equal(
    json(
      { ...request, witness: { ...witness, address: 'http://elsewhere.test/' } },
      wasm.hwp5_edit_retarget_web_hyperlink,
    ),
    0,
  );
  assert.match(error(), /SourceBindingMismatch/);
  assert.equal(wasm.hwp5_edit_history_revision(), 0);
  assert.deepEqual(save(), original);
  assert.equal(json(request, wasm.hwp5_edit_retarget_web_hyperlink), 1, error());
  assert.equal(wasm.hwp5_edit_history_revision(), 1);
  assert.equal(json(request, wasm.hwp5_edit_retarget_web_hyperlink), 0);
  assert.match(error(), /StaleCurrentReference/);
  const current = query();
  assert.equal(current.address, address);
  assert.equal(
    json({ ...request, witness: current }, wasm.hwp5_edit_retarget_web_hyperlink),
    2,
    error(),
  );
  assert.equal(wasm.hwp5_edit_history_revision(), 1);
  const saved = save();
  assert.equal(wasm.hwp5_edit_undo(), 1);
  assert.deepEqual(save(), original);
  assert.equal(wasm.hwp5_edit_redo(), 1);
  assert.deepEqual(save(), saved);
  open(saved);
  assert.equal(query().address, address);
  assert.equal(json({ ...request, witness: current }, wasm.hwp5_edit_retarget_web_hyperlink), 0);
  assert.match(error(), /StaleCurrentReference/);
});

test('H5 web link ABI insert checks current reference and exact selected text', (t) => {
  const { wasm, json, input, error, open, query, save, reference, output } = editor(t);
  open(original);
  const request = {
    schemaVersion: 1,
    reference: reference(),
    startUnit: 42,
    endUnit: 51,
    label: 'naver.com',
    address,
  };
  assert.equal(json({ ...request, label: 'wrong' }, wasm.hwp5_edit_insert_web_hyperlink), 0);
  assert.match(error(), /SourceBindingMismatch/);
  assert.equal(
    input(
      Buffer.from('{"schemaVersion":1,"schemaVersion":1}'),
      wasm.hwp5_edit_insert_web_hyperlink,
    ),
    0,
  );
  assert.match(error(), /DuplicateField/);
  assert.equal(
    json({ ...request, address: 'https://host.example/%' }, wasm.hwp5_edit_insert_web_hyperlink),
    0,
  );
  assert.match(error(), /InvalidHyperlinkAddress/);
  assert.deepEqual(save(), original);
  assert.equal(json(request, wasm.hwp5_edit_insert_web_hyperlink), 1, error());
  assert.equal(wasm.hwp5_edit_history_revision(), 1);
  assert.equal(json(request, wasm.hwp5_edit_insert_web_hyperlink), 0);
  assert.match(error(), /StaleCurrentReference/);
  const saved = save();
  assert.equal(wasm.hwp5_edit_undo(), 1);
  assert.deepEqual(save(), original);
  assert.equal(wasm.hwp5_edit_redo(), 1);
  assert.deepEqual(save(), saved);
  open(saved);
  assert.equal(query().address, address);
  assert.equal(query(11).address, 'http://naver.com');
  const older = fixture('noori');
  open(older);
  const target = { ...request, reference: reference(), startUnit: 0, endUnit: 0, label: '새 링크' };
  assert.equal(json({ ...target, label: '' }, wasm.hwp5_edit_insert_web_hyperlink), 0);
  assert.equal(wasm.hwp5_edit_history_revision(), 0);
  assert.deepEqual(save(), older);
  assert.equal(json(target, wasm.hwp5_edit_insert_web_hyperlink), 1, error());
  const linked = save();
  assert.equal(wasm.hwp5_edit_undo(), 1);
  assert.deepEqual(save(), older);
  assert.equal(wasm.hwp5_edit_redo(), 1);
  assert.deepEqual(save(), linked);
  open(linked);
  const places = { schemaVersion: 1, reference: reference() };
  const found = Array.from({ length: 12 }, (_, unit) => {
    const at = { ...places, startUnit: unit, endUnit: unit };
    if (json(at, wasm.hwp5_edit_web_hyperlink_at_selection) !== 1) return null;
    return JSON.parse(output());
  }).find(Boolean);
  assert.equal(found?.address, address);
});

test('H5 link discovery maps real Canvas display UTF-16 ranges to a physical web field', (t) => {
  const { wasm, json, error, open, query, save, reference, output } = editor(t);
  open(original);
  const ref = reference();
  const find = (startUnit, endUnit, current = ref) =>
    json(
      { schemaVersion: 1, reference: current, startUnit, endUnit },
      wasm.hwp5_edit_web_hyperlink_at_selection,
    );
  // Section, column, and opening field controls use three visible placeholders;
  // the word's raw start is 24 UTF-16 units and its display start is 3.
  for (const [start, end] of [
    [3, 3],
    [3, 12],
    [4, 5],
    [12, 12],
  ]) {
    assert.equal(find(start, end), 1, error());
    assert.deepEqual(JSON.parse(output()), query());
  }
  for (const [start, end] of [
    [0, 3],
    [12, 13],
    [14, 19],
  ]) {
    assert.equal(find(start, end), 1, error());
    assert.equal(JSON.parse(output()), null);
  }
  assert.equal(find(0, 0, reference(1)), 1, error());
  assert.equal(JSON.parse(output()), null);
  assert.equal(find(2, 3, reference(2)), 1, error()); // External-file link.
  assert.equal(JSON.parse(output()), null);
  assert.equal(find(2, 4), 0);
  assert.match(error(), /AmbiguousHyperlinkSelection/);
  assert.equal(find(90, 90), 0);
  assert.equal(wasm.hwp5_edit_output_len(), 0);
  assert.equal(wasm.hwp5_edit_history_revision(), 0);
  assert.deepEqual(save(), original);

  assert.equal(
    json(
      { schemaVersion: 1, reference: ref, startUnit: 51, endUnit: 51, label: '😀x', address },
      wasm.hwp5_edit_insert_web_hyperlink,
    ),
    1,
    error(),
  );
  assert.equal(find(4, 5), 0);
  assert.match(error(), /StaleCurrentReference/);
  const current = reference();
  assert.equal(find(4, 24, current), 0);
  assert.match(error(), /AmbiguousHyperlinkSelection/);
  assert.equal(find(25, 25, current), 0); // Interior of 😀.
  assert.match(error(), /Surrogate|Utf16|Boundary/);
  assert.equal(find(24, 26, current), 1, error());
  const hit = JSON.parse(output());
  assert.equal(hit.controlNode, 12);
  assert.equal(hit.address, address);
  assert.equal(wasm.hwp5_edit_history_revision(), 1);
});
