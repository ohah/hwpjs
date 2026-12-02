import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createMemory } from '../js/wasm-memory.mjs';

const module = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

for (const [format, extension] of [
  ['hwp5', 'hwp'],
  ['hwpx', 'hwpx'],
]) {
  test(`${format} table defaults commit once through a private WASM lease and reopen`, async (t) => {
    const input = Uint8Array.from(
      await readFile(
        new URL(
          `../apps/docs/docs/public/editor/fixtures/${format === 'hwp5' ? 'hwp5' : 'hwpx'}-table-insert-default-border.${extension}`,
          import.meta.url,
        ),
      ),
    );
    const instantiate = WebAssembly.instantiate;
    let wasm;
    const spy = t.mock.method(WebAssembly, 'instantiate', async (...args) => {
      const instance = await instantiate(...args);
      wasm = instance.exports;
      return instance;
    });
    const editor =
      format === 'hwp5'
        ? await createExperimentalHwp5Editor(module, input)
        : await createHwpxEditor(module);
    spy.mock.restore();
    const prefix = `${format}_edit`;
    const memory = createMemory(wasm);
    const save = () =>
      format === 'hwp5' ? editor.save({ allowStaleLayout: true }).bytes : editor.save();
    try {
      if (format === 'hwpx') editor.open(input);
      editor.enableHistoryDefault();
      assert.equal(wasm[`${prefix}_original_table_default_insets_version`](), 1);
      const row = editor.tableBindings(0).find(({ row, column }) => row === 0 && column === 0);
      assert.ok(row);
      function capture() {
        const status = wasm[`${prefix}_original_table_default_insets`](0, row.paragraph);
        assert.equal(status, 1, status === 0 ? memory.error().message : undefined);
        try {
          return JSON.parse(
            decoder.decode(
              memory.copy(wasm[`${prefix}_output_ptr`](), wasm[`${prefix}_output_len`]()),
            ),
          );
        } finally {
          wasm[`${prefix}_output_free`]();
        }
      }
      const apply = (lease, patch) =>
        memory.withBytes(
          encoder.encode(JSON.stringify({ schemaVersion: 1, lease, patch })),
          (ptr, len) => wasm[`${prefix}_set_original_table_default_insets`](ptr, len),
        );
      const source = save();
      const retired = capture();
      const before = capture();
      assert.equal(before.readOnly, false);
      assert.equal(before.tableNode, row.tableNode);
      assert.deepEqual([before.rows, before.columns], [5, 5]);
      assert.notEqual(retired.lease, before.lease);
      assert.equal(apply(retired.lease, [200, null, null, null]), 0);
      assert.match(memory.error().message, /StaleOriginalTableDefaultInsetsLease/);
      const applied = apply(before.lease, [200, null, null, null]);
      assert.equal(applied, 1, applied === 0 ? memory.error().message : undefined);
      const out = save();
      assert.equal(apply(before.lease, [200, null, null, null]), 0);
      const after = capture();
      assert.deepEqual(after.margins, [200, ...before.margins.slice(1)]);
      assert.equal(after.historyRevision, before.historyRevision + 1);
      assert.equal(apply(after.lease, [200, null, null, null]), 2);
      assert.equal(editor.undo(), true);
      assert.deepEqual(save(), source);
      assert.equal(editor.redo(), true);
      assert.deepEqual(save(), out);
      assert.equal(editor.supportsOriginalTableDefaultInsets(), true);
      const owned = editor.originalTableDefaultInsets({
        section: 0,
        paragraph: format === 'hwpx' ? row.paragraph - 1 : row.paragraph,
        tableNode: row.tableNode,
        rows: row.rows,
        columns: row.columns,
      });
      assert.deepEqual(owned.margins, after.margins);
      assert.deepEqual(
        editor.setOriginalTableDefaultInsets({ before: owned, patch: [200, null, null, null] }),
        {
          nativeCode: 2,
          application: 'unapplied',
          changed: false,
        },
      );
      assert.deepEqual(save(), out);
      const reopen =
        format === 'hwp5'
          ? await createExperimentalHwp5Editor(module, out)
          : await createHwpxEditor(module);
      try {
        if (format === 'hwpx') reopen.open(out);
        const margins =
          format === 'hwp5'
            ? reopen
                .tableLayoutSources(0)
                .find(({ table_record_node }) => table_record_node === row.tableNode)?.inner_margins
            : reopen.tableGeometry(0, row.tableNode).in_margin;
        assert.deepEqual(margins, after.margins);
      } finally {
        reopen.close();
      }
    } finally {
      editor.close();
    }
  });
}
