import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedChartCreateOptions,
  checkedChartCreatePayload,
  checkedChartCreateRequest,
  checkedHwpxChartCreateTitle,
  createHwpxInlineObjectInsertApi,
} from '../../js/hwpx-inline-object-insert.mjs';
import { requireChartCreateProfile } from '../../web/preview/chart-create-capability.mjs';

const title = '  가나다 _x0041_ & < 😀  ';
const target = { section: 0, paragraph: 1, unit: 0, expected_text: '' };
const size = { width: 1000, height: 1000 };
const data = { categories: ['A'], series: [{ name: 'S', values: ['3'] }] };
const legacy = { target, size, data };
const profile = { ...legacy, chart: { kind: 'pieChart' } };
const combo = {
  ...legacy,
  data: {
    categories: ['A'],
    series: [
      { name: 'B', values: ['3'], family: 'column', value_axis: 'primary' },
      { name: 'L', values: ['1'], family: 'line', value_axis: 'primary' },
    ],
    combo: {},
  },
};

test('one-line XML title validates scalar/byte boundaries and preserves lexical contents', () => {
  for (const value of [title, ' ', '😀'.repeat(128), '한'.repeat(128), 'a'.repeat(128)])
    assert.equal(checkedHwpxChartCreateTitle(value), value);
  for (const value of [
    '',
    null,
    undefined,
    1,
    '😀'.repeat(129),
    'a'.repeat(129),
    'a\tb',
    'a\nb',
    'a\rb',
    '\x00',
    '\u000b',
    '\uffff',
    '\ufffe',
    '\ud800',
    '\udc00',
  ])
    assert.throws(() => checkedHwpxChartCreateTitle(value), /InvalidChartCreateTitle/);
});

test('SDK options and requests require an explicit own data title while CLI payload parsing stays strict', () => {
  const options = { ...size, categories: ['A'], series: [{ name: 'S', values: [3] }] };
  assert.deepEqual(checkedChartCreatePayload({ size, data }), { size, data });
  assert.throws(
    () => checkedChartCreatePayload({ size, data, title }),
    /InvalidInlineObjectRequest/,
  );
  for (const [input, check] of [
    [options, checkedChartCreateOptions],
    [legacy, checkedChartCreateRequest],
  ]) {
    assert.equal(Object.hasOwn(check(input), 'title'), false);
    assert.equal(check({ ...input, title }).title, title);
    assert.throws(() => check({ ...input, title: undefined }), /InvalidChartCreateTitle/);
    assert.throws(
      () =>
        check(
          Object.defineProperty({ ...input }, 'title', {
            enumerable: true,
            get() {
              return assert.fail('title getter called');
            },
          }),
        ),
      /InvalidChartCreateTitle/,
    );
    assert.throws(() => check({ ...input, title, extra: 1 }), /InvalidInlineObjectRequest/);
    assert.throws(
      () => check({ ...input, title, [Symbol('extra')]: 1 }),
      /InvalidInlineObjectRequest/,
    );
    assert.throws(
      () => check(Object.assign(Object.create({ title }), input)),
      /InvalidInlineObjectRequest/,
    );
  }
});

test('old and wrong-version WASM reject titled single and combo before allocation; untitled wire is exact', () => {
  let allocations = 0;
  let calls = 0;
  let written;
  const wasm = {
    hwpx_edit_create_chart() {
      calls++;
      return 1;
    },
    hwpx_edit_chart_create_combo_version: () => 1,
    hwpx_edit_chart_create_profile_version: () => 1,
  };
  const memory = {
    withBytes(buffer, invoke) {
      allocations++;
      written = new TextDecoder().decode(buffer);
      return invoke(1, buffer.length);
    },
  };
  const api = createHwpxInlineObjectInsertApi({ wasm, memory, check() {} });
  for (const version of [
    undefined,
    () => 2,
    (_unexpected) => 1,
    () => {
      throw Error('BadABI');
    },
  ]) {
    wasm.hwpx_edit_chart_create_title_version = version;
    assert.equal(api.chartCreateTitleVersion(), 0);
    for (const request of [legacy, profile, combo])
      assert.throws(() => api.createChart({ ...request, title }), /ChartCreateTitleUnavailable/);
  }
  assert.equal(calls, 0);
  assert.equal(allocations, 0);
  for (const request of [legacy, profile, combo]) {
    assert.equal(api.createChart(request).application, 'applied');
    assert.equal(written, JSON.stringify(request));
  }
  wasm.hwpx_edit_chart_create_title_version = () => 1;
  assert.equal(api.chartCreateTitleVersion(), 1);
  for (const request of [legacy, profile, combo]) {
    assert.equal(api.createChart({ ...request, title }).application, 'applied');
    assert.equal(written, JSON.stringify({ ...request, title }));
  }
  assert.equal(calls, 6);
  assert.equal(allocations, 6);
});

test('Reader mutation gate requires independently observed title ABI on both single and combo', () => {
  const editor = {
    supportsChartCreationAbi: () => true,
    chartCreateProfileVersion: () => 1,
    chartCreateComboVersion: () => 1,
    chartCreateTitleVersion: () => 0,
  };
  const check = (request) =>
    requireChartCreateProfile(editor, request, 'hwpx', true, { protocolVersion: 2 }, false);
  for (const request of [legacy, profile, combo]) {
    assert.doesNotThrow(() => check(request));
    assert.throws(() => check({ ...request, title }), /ChartCreateTitleUnavailable/);
  }
  editor.chartCreateTitleVersion = () => 1;
  for (const request of [legacy, profile, combo])
    assert.doesNotThrow(() => check({ ...request, title }));
  editor.chartCreateComboVersion = () => 0;
  assert.throws(() => check({ ...combo, title }), /ChartCreateComboUnavailable/);
});
