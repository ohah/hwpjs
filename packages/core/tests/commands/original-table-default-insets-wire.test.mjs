import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkedOriginalTableDefaultInsetsPatch,
  createOriginalTableDefaultInsetsApi,
} from '../../../../js/original-table-default-insets.mjs';

const selector = { section: 1, paragraph: 4, tableNode: 7, rows: 2, columns: 3 };
for (const format of ['hwp5', 'hwpx']) {
  test(
    format +
      ' table default insets negotiates exact ABI, checks the owner, and serializes one shot',
    () => {
      const prefix = format + '_edit';
      const nativeParagraph = format === 'hwpx' ? 5 : 4;
      const view = {
        schemaVersion: 1,
        format,
        ...selector,
        paragraph: nativeParagraph,
        margins: [1, 2, 3, 4],
        lease: '8',
        historyRevision: 2,
        readOnly: false,
      };
      let raw = view,
        bytes,
        reads = 0,
        writes = 0,
        frees = 0,
        status = 1;
      const wasm = {
        [prefix + '_original_table_default_insets_version']: () => 2,
        [prefix + '_original_table_default_insets'](...args) {
          assert.deepEqual(args, [1, nativeParagraph]);
          reads++;
          bytes = new TextEncoder().encode(JSON.stringify(raw));
          return 1;
        },
        [prefix + '_set_original_table_default_insets']: () => (++writes, status),
        [prefix + '_output_ptr']: () => 11,
        [prefix + '_output_len']: () => bytes.length,
        [prefix + '_output_free']: () => frees++,
      };
      let wire;
      const memory = {
        copy: () => bytes,
        error: () => Error('NativeRejection'),
        withBytes(data, invoke) {
          wire = JSON.parse(new TextDecoder().decode(data));
          return invoke(11, data.length);
        },
      };
      const sdk = createOriginalTableDefaultInsetsApi({ wasm, memory, prefix, check() {} });
      assert.equal(sdk.supportsOriginalTableDefaultInsets(), false);
      assert.throws(() => sdk.originalTableDefaultInsets(selector), /Unavailable/u);
      assert.equal(reads, 0);
      wasm[prefix + '_original_table_default_insets_version'] = () => 1;
      assert.equal(sdk.supportsOriginalTableDefaultInsets(), true);
      raw = { ...view, columns: 4 };
      assert.throws(() => sdk.originalTableDefaultInsets(selector), /OwnerMismatch/u);
      raw = { ...view, readOnly: true, lease: null };
      const readOnly = sdk.originalTableDefaultInsets(selector);
      assert.equal(readOnly.readOnly, true);
      assert.equal('scope' in readOnly, false);
      const patch = [0, null, 32767, null];
      assert.throws(
        () => sdk.setOriginalTableDefaultInsets({ before: readOnly, patch }),
        /ReadOnly/u,
      );
      raw = view;
      const old = sdk.originalTableDefaultInsets(selector);
      const before = sdk.originalTableDefaultInsets(selector);
      assert.equal(before.paragraph, 4);
      assert.throws(() => sdk.setOriginalTableDefaultInsets({ before: old, patch }), /Stale/u);
      assert.throws(
        () =>
          sdk.setOriginalTableDefaultInsets({
            before: { ...before, margins: [1, 2, 3, 5] },
            patch,
          }),
        /Stale/u,
      );
      assert.equal(writes, 0);
      assert.deepEqual(sdk.setOriginalTableDefaultInsets({ before, patch }), {
        nativeCode: 1,
        application: 'applied',
        changed: true,
      });
      assert.deepEqual(wire, { schemaVersion: 1, lease: '8', patch });
      assert.throws(() => sdk.setOriginalTableDefaultInsets({ before, patch }), /Stale/u);
      status = 3;
      const uncertain = sdk.originalTableDefaultInsets(selector);
      assert.equal(
        sdk.setOriginalTableDefaultInsets({ before: uncertain, patch }).application,
        'unknown',
      );
      assert.throws(
        () => sdk.setOriginalTableDefaultInsets({ before: uncertain, patch }),
        /Stale/u,
      );
      assert.equal(writes, 2);
      assert.equal(frees, reads);
    },
  );
}

test('table default patch rejects sparse arrays, getters, extra fields and invalid axes', () => {
  let calls = 0;
  const getter = Object.defineProperty([0, null, null, null], 0, {
    get() {
      calls++;
      return 0;
    },
  });
  const sparse = [0, null, null, 1];
  delete sparse[0];
  for (const invalid of [
    [null, null, null, null],
    [-0, null, null, null],
    [32768, null, null, null],
    [undefined, null, null, 1],
    sparse,
    getter,
    Object.assign([0, null, null, null], { extra: true }),
  ])
    assert.throws(
      () => checkedOriginalTableDefaultInsetsPatch(invalid),
      /InvalidOriginalTableDefaultInsetsPatch/u,
    );
  assert.equal(calls, 0);
  assert.deepEqual(checkedOriginalTableDefaultInsetsPatch([0, null, 32767, null]), [
    0,
    null,
    32767,
    null,
  ]);
});
