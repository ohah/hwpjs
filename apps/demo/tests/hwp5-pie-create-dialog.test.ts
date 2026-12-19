import test from 'node:test';
import assert from 'node:assert/strict';
import { Document, all, fire } from './fake-dom.mjs';
import { createInlineObjectInsertDialog } from '../src/inline-object-insert-dialog.ts';
import {
  HWP5_PIE_CHART_CREATE_PROFILE as pie,
  HWP5_DOUGHNUT_CHART_CREATE_PROFILE as doughnut,
  HWP5_AREA_CHART_CREATE_PROFILE as area,
  HWP5_SCATTER_CHART_CREATE_PROFILE as scatter,
  HWP5_BUBBLE_CHART_CREATE_PROFILE as bubble,
  HWP5_CHART_CREATE_PROFILE as bar,
  HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE as horizontal,
} from '../../../js/hwp5-chart-create-profiles.mjs';
function fixture() {
  const doc = new Document(),
    create = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => {
    const node = create(tag);
    Object.assign(node, {
      insertBefore(child: typeof node, before: typeof node | null) {
        if (before === null) node.append(child);
        else {
          assert.equal(before.parentElement, node);
          child.remove();
          child.parentElement = node;
          node.children.splice(node.children.indexOf(before), 0, child);
        }
        return child;
      },
      showModal() {
        node.open = true;
      },
      close() {
        node.open = false;
      },
    });
    return node;
  };
  const host = doc.createElement('main');
  const visible = (node: ReturnType<typeof create>) => {
    for (let p: typeof node | undefined = node; p; p = p.parentElement) if (p.hidden) return false;
    return true;
  };
  const nodes = (predicate: (node: ReturnType<typeof create>) => boolean) =>
    all(host, (node: ReturnType<typeof create>) => visible(node) && predicate(node));
  function input(label: string) {
    const found = nodes((n) => n.getAttribute('aria-label') === label);
    assert.equal(found.length, 1, label);
    return found[0];
  }
  function edit(label: string, value: string) {
    const n = input(label);
    n.value = value;
    fire(n, 'input');
    return n;
  }
  function select(label: string, value: string) {
    const n = input(label);
    n.value = value;
    fire(n, 'change');
    return n;
  }
  function button(text: string) {
    const found = nodes((n) => n.tagName === 'BUTTON' && n.textContent === text);
    assert.equal(found.length, 1, text);
    return found[0];
  }
  function fill() {
    for (const node of nodes((n) => n.tagName === 'INPUT')) {
      const label = node.getAttribute('aria-label') ?? '';
      if (label.includes('이름')) node.value = 'S';
      else if (/^(범주|날짜) \d+$/.test(label)) node.value = 'A';
      else if (label.endsWith(' X')) node.value = '17';
      else if (label.endsWith(' 크기')) node.value = '9';
      else node.value = '5';
    }
  }
  return {
    doc,
    host,
    root: host as unknown as HTMLElement,
    nodes,
    input,
    edit,
    select,
    button,
    fill,
  };
}

function dialog(version: number) {
  const f = fixture(),
    outputs: any[] = [];
  const view = createInlineObjectInsertDialog(f.root, 'chart', {
    format: 'hwp5',
    chartCreateProfileVersion: version,
    onInsert: (value) => outputs.push(value),
    onDismiss() {},
  });
  return { ...f, outputs, view };
}
test('H5 version4 pie picker uses one-series typed grid and retains bar draft on roundtrip', () => {
  const f = dialog(4);
  assert(f.nodes((n) => n.tagName === 'OPTION').some((n) => n.value === pie));
  assert(f.nodes((n) => n.tagName === 'OPTION').some((n) => n.value === horizontal));
  f.select('HWP5 차트 생성 방식', pie);
  const series = f.nodes(
    (n) =>
      (n.getAttribute('aria-label') ?? '').includes('계열') &&
      (n.getAttribute('aria-label') ?? '').includes('이름'),
  );
  assert.equal(series.length, 1);
  f.fill();
  for (const n of f.nodes((n) => n.tagName === 'INPUT' && ['width', 'height'].includes(n.name)))
    n.value = '20';
  fire(f.nodes((n) => n.tagName === 'FORM')[0], 'submit');
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, pie);
  assert.equal(f.outputs[0].series.length, 1);
  assert(!Object.hasOwn(f.outputs[0], 'chart'));
  f.select('HWP5 차트 생성 방식', bar);
  f.select('HWP5 차트 생성 방식', pie);
  assert.equal(f.input('계열 1 이름').value, 'S');
  f.view.destroy();
});
test('H5 version3 preserves horizontal picker but does not expose pie', () => {
  const f = dialog(3);
  assert(f.nodes((n) => n.tagName === 'OPTION').some((n) => n.value === horizontal));
  assert(!f.nodes((n) => n.tagName === 'OPTION').some((n) => n.value === pie));
  f.view.destroy();
});
test('H5 pie actual grid refuses lexical negative and nonzero underflow before number DTO conversion', () => {
  const f = dialog(4);
  f.select('HWP5 차트 생성 방식', pie);
  f.fill();
  const numeric = f.nodes(
    (n) => n.tagName === 'INPUT' && (n.getAttribute('aria-label') ?? '').endsWith('계열 1 값'),
  )[0];
  assert(numeric);
  for (const value of ['-1e-5000', '1e-5000', '-1e-400', '1e-400', '-1']) {
    numeric.value = value;
    fire(numeric, 'input');
    fire(f.nodes((n) => n.tagName === 'FORM')[0], 'submit');
    assert.equal(f.outputs.length, 0);
    assert.equal(numeric.getAttribute('aria-invalid'), 'true');
  }
  f.view.destroy();
});

test('H5 doughnut picker appears at capability five with one series and strict circular input', () => {
  const old = dialog(4);
  assert(!old.nodes((n) => n.tagName === 'OPTION').some((n) => n.value === doughnut));
  old.view.destroy();

  const f = dialog(5);
  const choices = f.nodes((n) => n.tagName === 'OPTION').map((n) => n.value);
  assert(choices.includes(pie) && choices.includes(doughnut));
  f.select('HWP5 차트 생성 방식', doughnut);
  assert.equal(f.nodes((n) => n.textContent === '계열 열 추가')[0].disabled, true);
  f.fill();
  const form = f.nodes((n) => n.tagName === 'FORM')[0];
  const amount = f.nodes(
    (n) => n.tagName === 'INPUT' && (n.getAttribute('aria-label') ?? '').endsWith('계열 1 값'),
  )[0];
  amount.value = '-1e-400';
  fire(form, 'submit');
  assert.equal(amount.getAttribute('aria-invalid'), 'true');
  assert.equal(f.outputs.length, 0);
  amount.value = '10';
  fire(amount, 'input');
  fire(form, 'submit');
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, doughnut);
  assert.equal(f.outputs[0].series.length, 1);
  assert(!Object.hasOwn(f.outputs[0], 'chart'));
  f.view.destroy();
});

test('H5 v20 enables a second doughnut ring with independent nonnegative values', () => {
  const f = dialog(20);
  f.select('HWP5 차트 생성 방식', doughnut);
  const add = f.button('계열 열 추가');
  assert.equal(add.disabled, false);
  fire(add, 'click');
  f.fill();
  const form = f.nodes((n) => n.tagName === 'FORM')[0];
  f.edit('범주 1, 계열 2 값', '-3');
  fire(form, 'submit');
  assert.equal(f.outputs.length, 0);
  f.edit('범주 1, 계열 2 값', '0');
  fire(form, 'submit');
  assert.equal(f.outputs.length, 0);
  f.edit('범주 1, 계열 2 값', '8');
  fire(form, 'submit');
  assert.equal(f.outputs[0].profile, doughnut);
  assert.deepEqual(
    f.outputs[0].series.map((row) => row.values),
    [[5], [8]],
  );
  f.view.destroy();
});

test('H5 standard area picker requires capability six and supports two signed series', () => {
  const old = dialog(5);
  assert(!old.nodes((node) => node.tagName === 'OPTION').some((node) => node.value === area));
  old.view.destroy();

  const f = dialog(6);
  const choices = f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  assert(choices.includes(area) && choices.includes(doughnut) && choices.includes(pie));
  f.select('HWP5 차트 생성 방식', area);
  fire(f.button('계열 열 추가'), 'click');
  f.fill();
  f.edit('범주 1, 계열 2 값', '-3');
  fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, area);
  assert.equal(f.outputs[0].categories.length, 2);
  assert.deepEqual(
    f.outputs[0].series.map((row) => row.values),
    [
      [5, 5],
      [-3, 5],
    ],
  );
  f.view.destroy();
});

test('H5 scatter picker at capability seven collects explicit signed X/Y groups', () => {
  const old = dialog(6);
  assert(!old.nodes((node) => node.tagName === 'OPTION').some((node) => node.value === scatter));
  old.view.destroy();
  const f = dialog(7);
  const choices = f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  assert(choices.includes(scatter) && choices.includes(area));
  f.select('HWP5 차트 생성 방식', scatter);
  fire(f.button('계열 열 추가'), 'click');
  f.fill();
  f.edit('점 1, 계열 2 X', '-3.25');
  f.edit('점 1, 계열 2 Y', '0.5');
  fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, scatter);
  assert.deepEqual(f.outputs[0].categories, []);
  assert.deepEqual(
    f.outputs[0].series.map(({ x_values, values }) => [x_values, values]),
    [
      [[17], [5]],
      [[-3.25], [0.5]],
    ],
  );
  f.view.destroy();
});

test('H5 bubble picker at capability eight reuses the X/Y/size grid', () => {
  const old = dialog(7);
  assert(!old.nodes((node) => node.tagName === 'OPTION').some((node) => node.value === bubble));
  old.view.destroy();
  const f = dialog(8);
  const choices = f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  assert(choices.includes(bubble) && choices.includes(scatter));
  f.select('HWP5 차트 생성 방식', bubble);
  fire(f.button('계열 열 추가'), 'click');
  f.fill();
  f.edit('점 1, 계열 2 X', '-3.25');
  f.edit('점 1, 계열 2 Y', '0.5');
  const submit = () => fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  f.edit('점 1, 계열 2 크기', '-1');
  submit();
  assert.equal(f.outputs.length, 0);
  f.edit('점 1, 계열 2 크기', '4.25');
  submit();
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, bubble);
  assert.deepEqual(f.outputs[0].categories, []);
  assert.deepEqual(
    f.outputs[0].series.map(({ x_values, values, bubble_sizes }) => [
      x_values,
      values,
      bubble_sizes,
    ]),
    [
      [[17], [5], [9]],
      [[-3.25], [0.5], [4.25]],
    ],
  );
  f.view.destroy();
});

test('H5 stock creation collects ordered roles and rejects inconsistent prices', () => {
  const hlc = 'spec24-registered-png-presentation-stock-hlc-v1';
  const ohlc = 'spec24-registered-png-presentation-stock-ohlc-v1';
  const old = dialog(8);
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  assert(!choices(old).includes(hlc) && !choices(old).includes(ohlc));
  old.view.destroy();
  const f = dialog(9);
  assert(choices(f).includes(hlc) && choices(f).includes(ohlc) && choices(f).includes(bubble));
  const submit = () => fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  for (const [profile, roles] of [
    [hlc, ['high', 'low', 'close']],
    [ohlc, ['open', 'high', 'low', 'close']],
  ] as const) {
    f.select('HWP5 차트 생성 방식', profile);
    f.fill();
    const count = f.outputs.length;
    const low = roles.indexOf('low') + 1;
    f.edit(`범주 1, 계열 ${low} 값`, '100');
    submit();
    assert.equal(f.outputs.length, count);
    f.edit(`범주 1, 계열 ${low} 값`, '2');
    submit();
    assert.equal(f.outputs.length, count + 1);
    assert.equal(f.outputs[count].profile, profile);
    assert.deepEqual(
      f.outputs[count].series.map(({ stock_role }) => stock_role),
      roles,
    );
  }
  f.view.destroy();
});

test('H5 scatter line and curve choices require the new capability and two points without markers', () => {
  const smooth = 'spec24-registered-png-presentation-scatter-smooth-v1';
  const smoothMarker = 'spec24-registered-png-presentation-scatter-smooth-marker-v1';
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const old = dialog(9);
  assert(choices(old).includes(scatter));
  assert(!choices(old).includes(smooth) && !choices(old).includes(smoothMarker));
  old.view.destroy();
  const f = dialog(10);
  assert(choices(f).includes(smooth) && choices(f).includes(smoothMarker));
  f.select('HWP5 차트 생성 방식', smooth);
  f.fill();
  const submit = () => fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  submit();
  assert.equal(f.outputs.length, 0);
  fire(f.button('점 행 추가'), 'click');
  f.edit('점 2, 계열 1 X', '-2');
  f.edit('점 2, 계열 1 Y', '1.5');
  submit();
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, smooth);
  assert.deepEqual(f.outputs[0].series[0].x_values, [17, -2]);
  f.view.destroy();
});

test('H5 radar choices are capability-gated and require three labelled categories', () => {
  const profile = 'spec24-registered-png-presentation-radar-filled-v1';
  const old = dialog(10);
  assert(!old.nodes((node) => node.tagName === 'OPTION').some((node) => node.value === profile));
  old.view.destroy();
  const f = dialog(11);
  f.select('HWP5 차트 생성 방식', profile);
  f.fill();
  const submit = () => fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  submit();
  assert.equal(f.outputs.length, 0);
  for (const n of [2, 3]) {
    fire(f.button('범주 행 추가'), 'click');
    f.edit(`범주 ${n}`, `항목 ${n}`);
    f.edit(`범주 ${n}, 계열 1 값`, String(n));
  }
  submit();
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, profile);
  assert.deepEqual(f.outputs[0].categories.slice(1), ['항목 2', '항목 3']);
  assert.deepEqual(f.outputs[0].series[0].values, [5, 2, 3]);
  f.view.destroy();
});

test('H5 3D box choices are gated by the installed engine and keep signed values', () => {
  const profiles = [
    'spec24-registered-png-presentation-column-3d-v1',
    'spec24-registered-png-presentation-bar-3d-v1',
  ];
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const old = dialog(11);
  for (const profile of profiles) assert(!choices(old).includes(profile));
  old.view.destroy();
  const f = dialog(12);
  for (const [index, profile] of profiles.entries()) {
    assert(choices(f).includes(profile));
    f.select('HWP5 차트 생성 방식', profile);
    f.fill();
    f.edit('범주 1, 계열 1 값', index === 0 ? '-3.25' : '0');
    fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
    assert.equal(f.outputs[index].profile, profile);
    assert.equal(f.outputs[index].series[0].values[0], index === 0 ? -3.25 : 0);
  }
  f.view.destroy();
});

test('H5 3D pie is capability-gated and shares the one-series circular grid', () => {
  const profile = 'spec24-registered-png-presentation-pie-3d-v1';
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const old = dialog(12);
  assert(!choices(old).includes(profile));
  old.view.destroy();
  const f = dialog(13);
  assert(choices(f).includes(profile) && choices(f).includes(pie));
  f.select('HWP5 차트 생성 방식', profile);
  f.fill();
  const submit = () => fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  for (const value of ['-1', '0']) {
    f.edit('범주 1, 계열 1 값', value);
    submit();
    assert.equal(f.outputs.length, 0);
  }
  f.edit('범주 1, 계열 1 값', '3.25');
  submit();
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, profile);
  assert.deepEqual(f.outputs[0].series[0].values, [3.25]);
  f.view.destroy();
});

test('H5 split pie shows two categories and retains a zero secondary group', () => {
  const profile = 'spec24-registered-png-presentation-bar-of-pie-v1';
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const before = dialog(13);
  assert(!choices(before).includes(profile));
  before.view.destroy();
  const f = dialog(14);
  assert(choices(f).includes(profile));
  f.select('HWP5 차트 생성 방식', profile);
  f.fill();
  const submit = () => fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
  f.edit('범주 1, 계열 1 값', '0');
  f.edit('범주 2, 계열 1 값', '0');
  submit();
  assert.equal(f.outputs.length, 0);
  f.edit('범주 1, 계열 1 값', '5');
  submit();
  assert.equal(f.outputs.length, 1);
  assert.equal(f.outputs[0].profile, profile);
  assert.equal(f.outputs[0].series.length, 1);
  assert.deepEqual(f.outputs[0].series[0].values, [5, 0]);
  f.view.destroy();
});

test('H5 3D line and area start with two categories and preserve signed values', () => {
  const profiles = [
    'spec24-registered-png-presentation-line-3d-v1',
    'spec24-registered-png-presentation-area-3d-v1',
  ];
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const old = dialog(14);
  for (const profile of profiles) assert(!choices(old).includes(profile));
  old.view.destroy();
  const f = dialog(15);
  for (const [index, profile] of profiles.entries()) {
    assert(choices(f).includes(profile));
    f.select('HWP5 차트 생성 방식', profile);
    f.fill();
    f.edit('범주 1, 계열 1 값', '-3.25');
    f.edit('범주 2, 계열 1 값', '0');
    fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
    assert.equal(f.outputs[index].profile, profile);
    assert.equal(f.outputs[index].categories.length, 2);
    assert.deepEqual(f.outputs[index].series[0].values, [-3.25, 0]);
  }
  f.view.destroy();
});

test('H5 surface styles use a capability-gated two-by-two data grid', () => {
  const profiles = ['surface', 'surface-3d', 'surface-3d-wireframe'].map(
    (variant) => `spec24-registered-png-presentation-${variant}-v1`,
  );
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const old = dialog(15);
  for (const profile of profiles) assert(!choices(old).includes(profile));
  old.view.destroy();
  const flat = 'spec24-registered-png-presentation-surface-wireframe-v1';
  const previous = dialog(16);
  assert(!choices(previous).includes(flat));
  previous.view.destroy();
  const f = dialog(17);
  profiles.push(flat);
  for (const [index, profile] of profiles.entries()) {
    assert(choices(f).includes(profile));
    f.select('HWP5 차트 생성 방식', profile);
    f.fill();
    f.edit('범주 1, 계열 2 값', '-3.25');
    f.edit('범주 2, 계열 2 값', '0');
    fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
    assert.equal(f.outputs[index].profile, profile);
    assert.equal(f.outputs[index].categories.length, 2);
    assert.equal(f.outputs[index].series.length, 2);
    assert.deepEqual(f.outputs[index].series[1].values, [-3.25, 0]);
  }
  f.view.destroy();
});

test('H5 stacked bars gate both directions and collect two signed series', () => {
  const profiles = [
    'stacked-column',
    'stacked-bar',
    'percent-stacked-column',
    'percent-stacked-bar',
  ].map((variant) => `spec24-registered-png-presentation-${variant}-v1`);
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const old = dialog(17);
  for (const profile of profiles) assert(!choices(old).includes(profile));
  old.view.destroy();
  const previous = dialog(18);
  for (const profile of profiles)
    assert.equal(choices(previous).includes(profile), !profile.includes('percent-stacked'));
  previous.view.destroy();
  for (const profile of profiles) {
    const f = dialog(19);
    assert(choices(f).includes(profile));
    f.select('HWP5 차트 생성 방식', profile);
    fire(f.button('계열 열 추가'), 'click');
    f.fill();
    f.edit('범주 1, 계열 1 값', '-2');
    f.edit('범주 1, 계열 2 값', '3');
    fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
    assert.equal(f.outputs[0].profile, profile);
    assert.deepEqual(
      f.outputs[0].series.map(({ values }: { values: number[] }) => values[0]),
      [-2, 3],
    );
    f.view.destroy();
  }
});

test('HWP5 version 21 exposes stacked and percent options for 3D boxes, lines and areas', () => {
  const choices = (f: ReturnType<typeof dialog>) =>
    f.nodes((node) => node.tagName === 'OPTION').map((node) => node.value);
  const old = dialog(20);
  const prior = choices(old);
  old.view.destroy();
  for (const prefix of ['stacked', 'percent-stacked'])
    for (const family of ['column-3d', 'bar-3d', 'line', 'line-3d', 'area', 'area-3d']) {
      const profile = `spec24-registered-png-presentation-${prefix}-${family}-v1`;
      assert(!prior.includes(profile));
      const f = dialog(21);
      assert(choices(f).includes(profile));
      f.select('HWP5 차트 생성 방식', profile);
      fire(f.button('계열 열 추가'), 'click');
      f.fill();
      f.edit('범주 1, 계열 1 값', '-2');
      f.edit('범주 1, 계열 2 값', '3');
      fire(f.nodes((node) => node.tagName === 'FORM')[0], 'submit');
      assert.ok(f.outputs.length, profile);
      assert.equal(f.outputs[0].profile, profile);
      assert.deepEqual(
        f.outputs[0].series.map(({ values }: { values: number[] }) => values[0]),
        [-2, 3],
      );
      f.view.destroy();
    }
});
