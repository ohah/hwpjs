import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';

assert(process.env.HWPJS_TEST_WASM, 'ExplicitCandidateWasmRequired');
const module = await WebAssembly.compile(await readFile(process.env.HWPJS_TEST_WASM));
const { exports: wasm } = await WebAssembly.instantiate(module, {});
const memory = createMemory(wasm);
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const native = (name, ...args) => wasm['hwpx_edit_' + name](...args);
const ok = (name, ...args) => assert.equal(native(name, ...args), 1, memory.error().message);
const json = (name, request) =>
  memory.withBytes(encoder.encode(JSON.stringify(request)), (ptr, len) => native(name, ptr, len));
const output = () => {
  try {
    return memory.copy(native('output_ptr'), native('output_len'));
  } finally {
    native('output_free');
  }
};
const query = (name, ...args) => {
  ok(name, ...args);
  return JSON.parse(decoder.decode(output()));
};
const save = () => {
  ok('save');
  return output();
};

const categories = ['가<&', '나', '_x0041_😀'];
const request = (dual) => ({
  target: { section: 0, paragraph: 1, unit: 0, expected_text: '' },
  size: { width: 21600, height: 14400 },
  data: {
    categories,
    combo: dual ? { secondary_axis: { minimum: '900', maximum: '1700' } } : {},
    series: [
      { name: '실적', family: 'column', value_axis: 'primary', values: ['1.50', '-2', '20'] },
      { name: '계획', family: 'column', value_axis: 'primary', values: ['0', '4', '8'] },
      {
        name: '추세',
        family: 'line',
        value_axis: dual ? 'secondary' : 'primary',
        values: dual ? ['1000', '1500', '1300'] : ['10', '40', '5'],
      },
    ],
  },
});

function checkChart(dual, data) {
  const nodes = query('chart_nodes', 0);
  assert.equal(nodes.length, 1);
  const [wrapper] = nodes;
  const chart = query('chart_display', 0, wrapper);
  assert.deepEqual(
    chart.plots.map(({ kind }) => kind),
    ['barChart', 'lineChart'],
  );
  assert.deepEqual(
    chart.axis_links.map(({ id }) => id),
    [1, 2, 1, dual ? 3 : 2],
  );
  assert.ok(chart.axis_links.every(({ target }) => target.status === 'resolved'));
  assert.equal(dual ? chart.combo_distinct_value_axes : chart.combo_between_category_axes, true);
  const points = query('chart_points', 0, wrapper);
  const values = (role) =>
    points.bindings
      .filter((binding) => binding.role === role)
      .map(({ point }) => points.values.points[point].value);
  assert.deepEqual(
    values('value'),
    data.series.flatMap((series) => series.values),
  );
  assert.deepEqual(
    values('category'),
    data.series.flatMap(() => categories),
  );
}

test('combination capability can be queried before open without changing the legacy profile', () => {
  const capability = wasm.hwpx_edit_chart_create_combo_version;
  assert.equal(capability.length, 0);
  assert.equal(capability(), 1);
  assert.equal(native('chart_create_profile_version'), 1);
});

for (const dual of [false, true]) {
  test(`Native combination create / save / reopen (${dual ? 'dual' : 'shared'} axis)`, async () => {
    const input = await createNewDocumentBytes(module, 'hwpx');
    memory.withBytes(input, (ptr, len) => ok('open', ptr, len));
    try {
      assert.equal(json('history_enable_options', {}), 1, memory.error().message);
      const before = save();
      const revision = native('history_revision');
      assert.equal(native('chart_create_combo_version'), 1);
      assert.equal(native('history_revision'), revision);
      assert.deepEqual(save(), before);
      const valid = request(dual);
      const invalid = [
        (r) => delete r.data.series[0].family,
        (r) => (r.data.series[0].value_axis = 'secondary'),
        (r) => (r.data.series[2].value_axis = dual ? 'primary' : 'secondary'),
        (r) => r.data.series.reverse(),
        (r) => (r.data.series[2].values = ['1']),
        (r) => (r.data.combo = null),
        (r) => (r.data.combo.secondary_axis = null),
        (r) => (r.data.combo.secondary_axis = { minimum: 900, maximum: '1700' }),
        (r) => (r.chart = { kind: 'lineChart', grouping: 'standard' }),
        (r) => delete r.data.combo,
      ];
      if (dual) {
        invalid.push(
          (r) => (r.data.combo.secondary_axis.minimum = '1700'),
          (r) => (r.data.series[2].values[0] = '899'),
        );
      }
      for (const mutate of invalid) {
        const refused = structuredClone(valid);
        mutate(refused);
        assert.equal(json('create_chart', refused), 0);
        assert.equal(native('history_revision'), revision);
        assert.deepEqual(save(), before);
      }

      assert.equal(json('create_chart', valid), 1, memory.error().message);
      assert.notEqual(native('history_revision'), revision);
      checkChart(dual, valid.data);
      const created = save();
      ok('undo');
      assert.deepEqual(save(), before);
      const undone = native('history_revision');
      const refused = structuredClone(valid);
      delete refused.data.series[2].value_axis;
      assert.equal(json('create_chart', refused), 0);
      assert.equal(native('history_revision'), undone);
      ok('redo');
      assert.deepEqual(save(), created);
      native('close');

      memory.withBytes(created, (ptr, len) => ok('open', ptr, len));
      checkChart(dual, valid.data);
      assert.deepEqual(save(), created);
      const sampleOut = dual
        ? process.env.HWPJS_COMBO_SAMPLE_OUT
        : process.env.HWPJS_COMBO_SHARED_SAMPLE_OUT;
      if (sampleOut) await writeFile(sampleOut, created, { flag: 'wx' });
    } finally {
      native('close');
    }
  });
}

for (const kind of ['column', 'combo']) {
  test(`Native ${kind} chart creation persists an optional exact title`, async () => {
    assert.equal(native('chart_create_title_version'), 1);
    const input = await createNewDocumentBytes(module, 'hwpx');
    memory.withBytes(input, (ptr, len) => ok('open', ptr, len));
    try {
      assert.equal(json('history_enable_options', {}), 1, memory.error().message);
      const before = save();
      const revision = native('history_revision');
      const options = request(false);
      if (kind === 'column') {
        options.data = {
          categories,
          series: [{ name: '실적', values: ['1', '2', '3'] }],
        };
        options.chart = { kind: 'barChart', bar_direction: 'col', grouping: 'clustered' };
      }

      for (const title of ['', null, 'line\nbreak', 'bad\0', '😀'.repeat(129)]) {
        assert.equal(json('create_chart', { ...options, title }), 0);
        assert.equal(native('history_revision'), revision);
        assert.deepEqual(save(), before);
      }

      const title = '  실적 😀 <&> _x0041_  ';
      assert.equal(json('create_chart', { ...options, title }), 1, memory.error().message);
      const check = () => {
        const [wrapper] = query('chart_nodes', 0);
        const chart = query('chart_display', 0, wrapper);
        assert.deepEqual(
          chart.rich_text.filter((row) => row.owner_role === 'chart_title').map((row) => row.text),
          [title],
        );
        assert.equal(query('chart_title_capture', 0, wrapper).title, title);
      };
      check();
      const created = save();
      ok('undo');
      assert.deepEqual(save(), before);
      ok('redo');
      assert.deepEqual(save(), created);
      native('close');
      memory.withBytes(created, (ptr, len) => ok('open', ptr, len));
      assert.equal(json('history_enable_options', {}), 1, memory.error().message);
      check();
      assert.deepEqual(save(), created);
    } finally {
      native('close');
    }
  });
}
