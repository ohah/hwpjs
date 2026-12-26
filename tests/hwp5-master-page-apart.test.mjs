import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { createCfbReader } from '../js/cfb.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { hwp5MasterPageProjection } from '../web/preview/hwp5-master-page-apart.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = readFileSync(
  new URL('../legacy/rust/crates/hwp-core/tests/fixtures/table-bug.hwp', import.meta.url),
);
const HEADER = 66,
  TEXT = 67,
  CONTROL = 71,
  LIST = 72;

function records(bytes) {
  const rows = [];
  for (let at = 0; at < bytes.length;) {
    const head = bytes.readUInt32LE(at),
      long = head >>> 20 === 0xfff,
      start = at + (long ? 8 : 4),
      size = long ? bytes.readUInt32LE(at + 4) : head >>> 20;
    rows.push({
      tag: head & 1023,
      level: (head >>> 10) & 1023,
      payload: Buffer.from(bytes.subarray(start, start + size)),
    });
    at = start + size;
  }
  return rows;
}
const packed = (rows) =>
  Buffer.concat(
    rows.flatMap(({ tag, level, payload }) => {
      const head = Buffer.alloc(payload.length >= 0xfff ? 8 : 4);
      head.writeUInt32LE((tag | (level << 10) | (Math.min(payload.length, 0xfff) << 20)) >>> 0);
      if (head.length === 8) head.writeUInt32LE(payload.length, 4);
      return [head, payload];
    }),
  );
const units = (...codes) => Buffer.from(Uint16Array.from(codes).buffer);

/** The file with a table of the body and a page number in its master page. */
async function withObjects() {
  const cfb = await createCfbReader(wasm);
  cfb.parse(fixture, { strict: true });
  const nodes = cfb.document().nodes.map((node) => ({ ...node }));
  const body = nodes.findIndex((node) => node.name === 'BodyText'),
    section = nodes.find((node) => node.name === 'Section0' && node.parent === body);
  const rows = records(inflateRawSync(Buffer.from(section.content)));
  const under = (index) => {
    let end = index + 1;
    while (end < rows.length && rows[end].level > rows[index].level) end++;
    return rows.slice(index, end);
  };
  const list = rows.findIndex((row) => row.tag === LIST && row.level === 2),
    old = under(list + 1);
  const table = rows
    .map((row, index) => [row, index])
    .filter(([row]) => row.tag === HEADER && row.level === 0)
    .map(([, index]) => under(index))
    .find((group, index) => index && group.some(({ payload }) => payload.includes(' lbt')));
  assert.ok(table);
  const lifted = table.map((row) => ({ ...row, level: row.level + 2 }));
  lifted[0].payload = Buffer.from(lifted[0].payload);
  lifted[0].payload.writeUInt32LE((lifted[0].payload.readUInt32LE(0) & 0x7fffffff) >>> 0);
  const number = old
    .filter((row) => row.tag !== TEXT)
    .map((row) => ({ ...row, payload: Buffer.from(row.payload) }));
  number[0].payload.writeUInt32LE((0x80000000 | 11) >>> 0, 0);
  number[0].payload.writeUInt32LE(1 << 18, 4);
  number.splice(1, 0, {
    tag: TEXT,
    level: 3,
    // 가[쪽 번호]나
    payload: units(0xac00, 18, 0x6e6f, 0x6174, 0, 0, 0, 0, 18, 0xb098, 13),
  });
  const control = Buffer.alloc(16);
  control.write('onta', 'latin1');
  control.writeUInt16LE(1, 8);
  control.writeUInt16LE(0x29, 14);
  number.push({ tag: CONTROL, level: 3, payload: control });
  rows[list].payload.writeUInt16LE(2, 0);
  rows.splice(list + 1, old.length, ...lifted, ...number);
  section.content = deflateRawSync(packed(rows));
  return cfb.write({ nodes });
}

test('개체가 든 HWP 바탕쪽을 문서 하나로 만들어 쪽 번호를 넣는다', async () => {
  const bytes = Buffer.from(await withObjects());
  const runtime = createReaderRuntime({ wasmModule });
  const loaded = await runtime.request({ kind: 'load', format: 'hwp5', bytes });
  assert.equal(loaded.error, undefined);
  const { content } = await runtime.request({ kind: 'enable' });
  const tables = content.tables.length;
  const projection = hwp5MasterPageProjection(content);
  assert.equal(projection.apart, true);
  assert.equal(projection.content.tables.length, tables - 1);
  assert.equal(
    projection.content.currentParagraphFlows.some((row) => row.host === 'master_page'),
    false,
  );

  const { pages } = await runtime.request({ kind: 'master-pages' });
  const [master] = pages.masters;
  assert.deepEqual(pages.sections, [{ hideFirst: false, odd: '0:0', even: '0:0', extras: [] }]);
  assert.equal(master.empty, false);
  assert.equal(master.numbered, true);
  for (const number of [7, 23]) {
    const { scene, error } = await runtime.request({
      kind: 'master-page-content',
      key: master.key,
      number,
      total: 40,
    });
    assert.equal(error, undefined);
    assert.equal(scene.tables.length, 1);
    assert.ok(scene.paragraphs.some((row) => row.text === `가${number})나`));
  }
  await runtime.dispose();
});
