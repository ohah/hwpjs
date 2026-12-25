// A line put in front of a row or a column looks like that line, not like the one before it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: a new line takes the look of the line it pushes away`, async () => {
    const reader = createReaderRuntime({ wasmModule });
    let content;
    const send = async (message) => {
      const reply = await reader.request(message);
      assert.equal(reply.error, undefined, `${message.kind}: ${reply.error}`);
      if (reply.content?.tables) content = reply.content;
    };
    const name = `borderfill.${format === 'hwp5' ? 'hwp' : 'hwpx'}`;
    const bytes = readFileSync(
      new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url),
    );
    await send({ kind: 'load', format, bytes: new Uint8Array(bytes) });
    await send({ kind: 'enable' });
    const table = () => content.tables[0];
    const looks = (row) =>
      table()
        .cells.filter((cell) => cell.row === row)
        .map(
          ({ listNode, layoutSource }) =>
            layoutSource?.border_fill_id ??
            content.tableBorderSources[0].cells.find((cell) => cell.list_node === listNode)
              .border_fill_id,
        );
    const at = 1;
    const [above, own] = [looks(at - 1), looks(at)];
    assert.notDeepEqual(above, own);
    const edit = (action) =>
      send({
        kind: 'source-table-grid',
        section: 0,
        tableNode: table().tableNode,
        expectedRows: table().rows,
        expectedColumns: table().columns,
        action,
        index: at,
        ...(format === 'hwp5' ? { layout: 'observed8' } : {}),
      });
    await edit('insert-row-before');
    assert.deepEqual([looks(at), looks(at + 1)], [own, own]);
    await send({ kind: 'undo' });
    await edit('insert-row');
    assert.deepEqual([looks(at), looks(at + 1)], [above, own]);
  });
