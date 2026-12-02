import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createMemory } from '../../js/wasm-memory.mjs';
import { HWPX_CHART_DELETE_ABI } from '../../js/abi-schema.mjs';

const path = process.env.HWPJS_TEST_WASM;
const hash = process.env.HWPJS_TEST_WASM_SHA256;
assert(path && /^[a-f0-9]{64}$/u.test(hash ?? ''), 'ExplicitCandidateWasmAndShaRequired');
const bytes = readFileSync(path);
assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
const module = await WebAssembly.compile(bytes);
const seed = fileURLToPath(
  new URL(
    '../../apps/docs/docs/public/editor/fixtures/chart-create-barChart.hwpx',
    import.meta.url,
  ),
);
assert.equal(
  createHash('sha256').update(readFileSync(seed)).digest('hex'),
  '99fe14cdef403cb8d6a0c45e40ce44213ca4c50ce786a886746436269c1101ef',
);
const oracle = fileURLToPath(new URL('./chart-delete-oracle.py', import.meta.url));
const out =
  process.env.HWPJS_TEST_EVIDENCE_DIR ?? mkdtempSync(join(tmpdir(), 'hwpx-chart-delete-'));
const python = (...args) => execFileSync('python3', [oracle, ...args]);
const source = (mode) => {
  if (mode === 'plain') return seed;
  const file = join(out, mode + '.hwpx');
  python('fixture', seed, file, mode);
  return file;
};

async function open(file) {
  const { exports: w } = await WebAssembly.instantiate(module);
  const memory = createMemory(w);
  const ok = (result) => assert.equal(result, 1, memory.error().message);
  const send = (value, invoke) =>
    memory.withBytes(new TextEncoder().encode(JSON.stringify(value)), invoke);
  const output = () => {
    try {
      return memory.copy(w.hwpx_edit_output_ptr(), w.hwpx_edit_output_len());
    } finally {
      w.hwpx_edit_output_free();
    }
  };
  const read = (result) => {
    ok(result);
    return JSON.parse(new TextDecoder().decode(output()));
  };
  const load = (input) => ok(memory.withBytes(readFileSync(input), w.hwpx_edit_open));
  load(file);
  return {
    w,
    ok,
    load,
    error: () => memory.error().message,
    enable: () => ok(send({}, w.hwpx_edit_history_enable_options)),
    nodes: () => read(w.hwpx_edit_chart_nodes(0)),
    capture: (node) => read(w.hwpx_edit_chart_delete_capture(0, node)),
    remove: (lease) => send(lease, w.hwpx_edit_delete_chart),
    save() {
      ok(w.hwpx_edit_save());
      return Buffer.from(output());
    },
  };
}

for (const mode of ['plain', 'alias', 'cached']) {
  test(`chart delete exact physical switch and resource retention (${mode})`, async () => {
    const input = source(mode);
    const h = await open(input);
    const { w, ok } = h;
    try {
      for (const [name, shape] of Object.entries(HWPX_CHART_DELETE_ABI))
        assert.equal(w[name].length, shape.params.length);
      assert.equal(w.hwpx_edit_chart_delete_version(), 1);
      const nodes = h.nodes();
      assert.equal(nodes.length, mode === 'alias' ? 2 : 1);
      assert.equal(w.hwpx_edit_chart_delete_capture(0, nodes[0]), 0);
      h.enable();
      const revision = w.hwpx_edit_history_revision();
      const stale = h.capture(nodes[0]);
      const lease = h.capture(nodes[0]);
      assert.deepEqual(Object.keys(lease).sort(), ['leaseKey', 'schemaVersion']);
      assert.equal(lease.schemaVersion, 1);
      assert.match(lease.leaseKey, /^[1-9]\d{0,19}$/u);
      assert.equal(h.remove({ ...lease, wrapper: nodes[0] }), 0);
      assert.equal(h.remove(stale), 0);
      assert.match(h.error(), /StaleChartDeleteCapture/);
      assert.deepEqual(h.save(), readFileSync(input));
      assert.equal(w.hwpx_edit_history_revision(), revision);
      ok(h.remove(lease));
      assert.equal(w.hwpx_edit_history_revision(), revision + 1);
      const after = h.save();
      const saved = join(out, mode + '-after.hwpx');
      writeFileSync(saved, after, { flag: 'wx' });
      python('verify', input, saved, String(nodes.length - 1), '0');
      assert.equal(h.nodes().length, nodes.length - 1);
      assert.equal(h.remove(lease), 0);
      const later = nodes.length === 2 ? h.capture(h.nodes()[0]) : null;
      ok(w.hwpx_edit_undo());
      if (later) assert.equal(h.remove(later), 0);
      assert.deepEqual(h.save(), readFileSync(input));
      ok(w.hwpx_edit_redo());
      assert.deepEqual(h.save(), after);
      const reopened = await open(saved);
      try {
        assert.equal(reopened.nodes().length, nodes.length - 1);
        assert.deepEqual(reopened.save(), after);
      } finally {
        reopened.w.hwpx_edit_close();
      }
    } finally {
      w.hwpx_edit_close();
    }
  });
}

for (const [mode, error] of [
  ['locked', 'ProtectedChartDeleteOwner'],
  ['ambiguous', 'AmbiguousChartPair'],
  ['signed', 'UnsupportedPictureSecurityMetadata'],
]) {
  test(`chart delete refuses ${mode} source before mutation`, async () => {
    const input = source(mode);
    const h = await open(input);
    try {
      h.enable();
      const normal = await open(seed);
      let node;
      try {
        node = normal.nodes()[0];
      } finally {
        normal.w.hwpx_edit_close();
      }
      const revision = h.w.hwpx_edit_history_revision();
      assert.equal(h.w.hwpx_edit_chart_delete_capture(0, node), 0);
      assert.equal(h.error(), error);
      assert.equal(h.w.hwpx_edit_history_revision(), revision);
      assert.deepEqual(h.save(), readFileSync(input));
    } finally {
      h.w.hwpx_edit_close();
    }
  });
}

test('chart deletion lease cannot survive opening the same bytes again', async () => {
  const h = await open(seed);
  try {
    h.enable();
    const old = h.capture(h.nodes()[0]);
    h.load(seed);
    h.enable();
    const fresh = h.capture(h.nodes()[0]);
    assert.notEqual(old.leaseKey, fresh.leaseKey);
    assert.equal(h.remove(old), 0);
    assert.equal(h.error(), 'StaleChartDeleteCapture');
    assert.deepEqual(h.save(), readFileSync(seed));
    h.ok(h.remove(fresh));
    assert.deepEqual(h.nodes(), []);
  } finally {
    h.w.hwpx_edit_close();
  }
});
