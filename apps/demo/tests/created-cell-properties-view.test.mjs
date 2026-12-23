import test from 'node:test';
import assert from 'node:assert/strict';
import { createCreatedCellPropertiesView } from '../src/created-cell-properties-view.ts';
import { documentFixture, fire } from './formatting-dialog-test-dom.ts';

test('generated properties displays source dimensions and never invents current fill or stroke', () => {
  const dom = documentFixture(),
    calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    { width: 10000, height: 2000 },
    { apply: (patch) => calls.push(patch), dismiss() {} },
    null,
  );
  assert.equal(dom.role('created-cell-fill').value, '');
  assert.equal(dom.role('created-cell-border-style').value, '');
  assert.equal(dom.role('created-cell-apply').disabled, true);
  dom.role('created-cell-fill').value = 'abcdef';
  fire(dom.role('created-cell-fill'), 'input');
  fire(dom.role('created-cell-apply'), 'click');
  assert.deepEqual(calls, [{ appearance: { fill: { kind: 'solid', color: 0xabcdef } } }]);
  view.destroy();
});
test('generated old engine remains read-only while showing geometry', () => {
  const dom = documentFixture(),
    calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    { width: 10000, height: 2000 },
    { apply: (patch) => calls.push(patch), dismiss() {} },
    'Unavailable',
  );
  assert.equal(dom.role('created-cell-width').disabled, true);
  assert.equal(dom.role('created-cell-apply').disabled, true);
  fire(dom.role('created-cell-apply'), 'click');
  assert.deepEqual(calls, []);
  view.destroy();
});
test('generated sparse outer border omits unchanged size, fill and stroke components', () => {
  const dom = documentFixture(),
    calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    { width: 10000, height: 2000 },
    { apply: (patch) => calls.push(patch), dismiss() {} },
    null,
  );
  dom.role('created-cell-border-color').value = '123456';
  fire(dom.role('created-cell-border-color'), 'input');
  fire(dom.role('created-cell-apply'), 'click');
  assert.deepEqual(calls, [
    {
      appearance: {
        borders: Object.fromEntries(
          ['left', 'right', 'top', 'bottom'].map((edge) => [edge, { color: 0x123456 }]),
        ),
      },
    },
  ]);
  view.setStale();
  fire(dom.role('created-cell-apply'), 'click');
  assert.equal(calls.length, 1);
  view.destroy();
});

// DOM and shared SDK admission only; no Native history or save claim.
import { captureCreatedCellPropertiesRequest } from '../../../js/created-cell-properties.mjs';
function noneFixture() {
  const dom = documentFixture(),
    calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    { width: 10000, height: 2000 },
    { apply: (patch) => calls.push(patch), dismiss() {} },
    null,
  );
  return { dom, calls, view };
}
test('explicit none emits a sparse fill even with an invalid parked RGB draft', () => {
  const { dom, calls, view } = noneFixture();
  dom.role('created-cell-fill').value = 'invalid';
  fire(dom.role('created-cell-fill'), 'input');
  assert.equal(dom.role('created-cell-apply').disabled, true);
  dom.role('created-cell-fill-mode').value = 'none';
  fire(dom.role('created-cell-fill-mode'), 'change');
  assert.equal(dom.role('created-cell-fill').disabled, true);
  fire(dom.role('created-cell-apply'), 'click');
  assert.deepEqual(calls, [{ appearance: { fill: { kind: 'none' } } }]);
  const request = captureCreatedCellPropertiesRequest({
    section: 0,
    identity: '1',
    row: 0,
    column: 0,
    expected: { width: 10000, height: 2000 },
    ...calls[0],
  });
  assert.equal(request.appearance.fill.kind, 'none');
  assert.equal(Object.keys(request.appearance.fill).length, 1);
  view.destroy();
});
test('returning to untouched omits parked RGB while preserving border intent', () => {
  const { dom, calls, view } = noneFixture();
  dom.role('created-cell-fill').value = 'abcdef';
  fire(dom.role('created-cell-fill'), 'input');
  dom.role('created-cell-fill-mode').value = 'none';
  fire(dom.role('created-cell-fill-mode'), 'change');
  dom.role('created-cell-fill-mode').value = '';
  fire(dom.role('created-cell-fill-mode'), 'change');
  assert.equal(dom.role('created-cell-apply').disabled, true);
  assert.equal(dom.role('created-cell-fill').disabled, false);
  dom.role('created-cell-border-color').value = '123456';
  fire(dom.role('created-cell-border-color'), 'input');
  fire(dom.role('created-cell-apply'), 'click');
  assert.equal(Object.hasOwn(calls[0].appearance, 'fill'), false);
  view.destroy();
});
test('explicit solid requires RGB and none does not discard a parked valid color', () => {
  const { dom, calls, view } = noneFixture();
  dom.role('created-cell-fill-mode').value = 'solid';
  fire(dom.role('created-cell-fill-mode'), 'change');
  assert.equal(dom.role('created-cell-apply').disabled, true);
  dom.role('created-cell-fill').value = 'abcdef';
  fire(dom.role('created-cell-fill'), 'input');
  dom.role('created-cell-fill-mode').value = 'none';
  fire(dom.role('created-cell-fill-mode'), 'change');
  dom.role('created-cell-fill-mode').value = 'solid';
  fire(dom.role('created-cell-fill-mode'), 'change');
  fire(dom.role('created-cell-apply'), 'click');
  assert.deepEqual(calls, [{ appearance: { fill: { kind: 'solid', color: 0xabcdef } } }]);
  view.destroy();
});
test('none retains stale, busy and composition refusal', () => {
  const { dom, calls, view } = noneFixture();
  dom.role('created-cell-fill-mode').value = 'none';
  fire(dom.role('created-cell-fill-mode'), 'change');
  fire(view.element, 'compositionstart');
  fire(dom.role('created-cell-apply'), 'click');
  assert.equal(calls.length, 0);
  fire(view.element, 'compositionend');
  view.setBusy(true);
  fire(dom.role('created-cell-apply'), 'click');
  assert.equal(calls.length, 0);
  view.setBusy(false);
  view.setStale();
  fire(dom.role('created-cell-apply'), 'click');
  assert.equal(calls.length, 0);
  view.destroy();
});
test('shared admission rejects ambiguous none with color or null fill', () => {
  const base = {
    section: 0,
    identity: '1',
    row: 0,
    column: 0,
    expected: { width: 100, height: 20 },
  };
  for (const fill of [{ kind: 'none', color: 0xffffff }, null, {}])
    assert.throws(() => captureCreatedCellPropertiesRequest({ ...base, appearance: { fill } }));
});

import { createdCellAppearancePlan } from '../../../web/preview/created-cell-appearance-plan.mjs';
test('explicit none projection suppresses fill while keeping current borders; unknown is refused', () => {
  const edge = { style: 'SOLID', width_hundredth_mm: 10, color: 0x123456 };
  const value = {
    edges: [edge, edge, edge, edge],
    background: { none: {} },
    diagonal: { directions: 'none', stroke: { style: 'NONE', width_hundredth_mm: 10, color: 0 } },
  };
  const plan = createdCellAppearancePlan({ effectsSupported: true, value });
  assert.equal(plan.state, 'strokes');
  assert.equal(plan.strokes.length, 4);
  assert.equal(Object.hasOwn(plan, 'fill'), false);
  assert.equal(
    createdCellAppearancePlan({ effectsSupported: true, value: { ...value, background: null } })
      .state,
    'unavailable',
  );
});

test('generated alignment picker shows current value and combines dirty properties once', () => {
  const dom = documentFixture(),
    calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    { width: 10000, height: 2000 },
    { apply: (patch) => calls.push(patch), dismiss() {} },
    null,
    { value: 1, writable: true },
  );
  const vertical = dom.role('created-cell-vertical-alignment');
  assert.equal(vertical.value, '1');
  assert.equal(vertical.disabled, false);
  assert.equal(dom.role('created-cell-apply').disabled, true);
  vertical.value = '0';
  fire(vertical, 'change');
  dom.role('created-cell-fill').value = '112233';
  fire(dom.role('created-cell-fill'), 'input');
  fire(dom.role('created-cell-apply'), 'click');
  assert.deepEqual(calls, [
    { verticalAlignment: 0, appearance: { fill: { kind: 'solid', color: 0x112233 } } },
  ]);
  view.setStale();
  fire(dom.role('created-cell-apply'), 'click');
  assert.equal(calls.length, 1);
  view.destroy();
});

test('generated alignment is independently disabled for old/unknown observations', () => {
  for (const observation of [
    undefined,
    { value: 2, writable: false },
    { value: null, writable: true },
  ]) {
    const dom = documentFixture(),
      calls = [];
    const view = createCreatedCellPropertiesView(
      dom.root,
      { width: 10000, height: 2000 },
      { apply: (patch) => calls.push(patch), dismiss() {} },
      null,
      observation,
    );
    const vertical = dom.role('created-cell-vertical-alignment');
    assert.equal(vertical.disabled, true);
    assert.equal(vertical.value, observation?.value === 2 ? '2' : '');
    vertical.value = '0';
    fire(vertical, 'change');
    dom.role('created-cell-fill-mode').value = 'none';
    fire(dom.role('created-cell-fill-mode'), 'change');
    fire(dom.role('created-cell-apply'), 'click');
    assert.deepEqual(calls, [{ appearance: { fill: { kind: 'none' } } }]);
    view.destroy();
  }
});

const insetObservation = {
  mode: 'inherit',
  effective: [1, 288, 432, 576],
  tableDefaults: [1, 288, 432, 576],
  frame: { width: 10000, height: 4000 },
};

test('generated inset observation supports independent writes, exact sparse axes and zero', () => {
  const dom = documentFixture();
  const calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    insetObservation.frame,
    { apply: (patch) => calls.push(patch), dismiss() {} },
    'Legacy writes unavailable',
    undefined,
    { observation: insetObservation, writable: true },
  );
  const mode = dom.role('cell-insets-mode');
  const unit = dom.role('cell-insets-unit');
  const left = dom.role('cell-insets-left');
  const apply = dom.role('created-cell-apply');
  assert.equal(dom.role('created-cell-width').disabled, true);
  assert.equal(left.disabled, true);
  mode.value = 'custom';
  fire(mode, 'change');
  unit.value = 'pt';
  fire(unit, 'change');
  fire(apply, 'click');
  left.value = '0';
  fire(left, 'input');
  fire(apply, 'click');
  assert.deepEqual(calls, [
    { insets: { mode: 'custom' } },
    { insets: { mode: 'custom', left: 0 } },
  ]);
  view.destroy();
});

test('generated insets refuse mixed, empty-inner-box, composing and stale submissions', () => {
  const dom = documentFixture();
  const calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    insetObservation.frame,
    { apply: (patch) => calls.push(patch), dismiss() {} },
    null,
    undefined,
    { observation: { ...insetObservation, mode: 'custom' }, writable: true },
  );
  const mode = dom.role('cell-insets-mode');
  const unit = dom.role('cell-insets-unit');
  const left = dom.role('cell-insets-left');
  const fillMode = dom.role('created-cell-fill-mode');
  const apply = dom.role('created-cell-apply');
  unit.value = 'pt';
  fire(unit, 'change');
  left.value = '99';
  fire(left, 'input');
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  mode.value = 'inherit';
  fire(mode, 'change');
  fillMode.value = 'none';
  fire(fillMode, 'change');
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  fillMode.value = '';
  fire(fillMode, 'change');
  fire(view.element, 'compositionstart');
  fire(apply, 'click');
  fire(view.element, 'compositionend');
  assert.deepEqual(calls, []);
  fire(apply, 'click');
  view.setStale();
  fire(apply, 'click');
  assert.deepEqual(calls, [{ insets: { mode: 'inherit' } }]);
  view.destroy();
});

test('generated unknown diagonal requires complete explicit stroke and submits independently', () => {
  const dom = documentFixture(),
    calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    { width: 10000, height: 4000 },
    { apply: (patch) => calls.push(patch), dismiss() {} },
    'Legacy writes unavailable',
    undefined,
    undefined,
    {},
  );
  const apply = dom.role('created-cell-apply');
  const choose = (part, value) => {
    const field = dom.role('created-cell-diagonal-' + part);
    field.value = value;
    fire(field, 'change');
  };
  assert.equal(dom.role('created-cell-diagonal-color').value, '');
  choose('directions', 'cross');
  assert.equal(apply.disabled, true);
  choose('style', 'SOLID');
  choose('width', '25');
  choose('color', 'abZdef');
  assert.equal(apply.disabled, true);
  choose('color', 'abcdef');
  assert.equal(apply.disabled, false);
  fire(view.element, 'compositionstart');
  fire(apply, 'click');
  assert.deepEqual(calls, []);
  fire(view.element, 'compositionend');
  fire(apply, 'click');
  assert.deepEqual(calls, [
    {
      appearance: { diagonal: { directions: 'cross', style: 'SOLID', width: 25, color: 0xabcdef } },
    },
  ]);
  view.setStale();
  fire(apply, 'click');
  assert.equal(calls.length, 1);
  view.destroy();
});

test('generated known diagonal sends sparse edits and rejects mixing with cell fill', () => {
  const dom = documentFixture(),
    calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    { width: 10000, height: 4000 },
    { apply: (patch) => calls.push(patch), dismiss() {} },
    null,
    undefined,
    undefined,
    { observation: { directions: 'rising', style: 'SOLID', width: 25, color: 0 } },
  );
  const direction = dom.role('created-cell-diagonal-directions'),
    style = dom.role('created-cell-diagonal-style'),
    fill = dom.role('created-cell-fill-mode'),
    apply = dom.role('created-cell-apply');
  assert.equal(direction.value, 'rising');
  assert.equal(dom.role('created-cell-diagonal-color').value, '000000');
  assert.equal(apply.disabled, true);
  direction.value = 'none';
  fire(direction, 'change');
  fill.value = 'none';
  fire(fill, 'change');
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  fill.value = '';
  fire(fill, 'change');
  fire(apply, 'click');
  direction.value = 'rising';
  fire(direction, 'change');
  style.value = 'NONE';
  fire(style, 'change');
  fire(apply, 'click');
  assert.deepEqual(calls, [
    { appearance: { diagonal: { directions: 'none' } } },
    { appearance: { diagonal: { style: 'NONE' } } },
  ]);
  view.destroy();
});

test('generated hatch waits for two colors and pattern, then sends only the selected fill', () => {
  const { dom, calls, view } = noneFixture();
  const mode = dom.role('created-cell-fill-mode');
  const face = dom.role('created-cell-fill');
  const ink = dom.role('created-cell-hatch-color');
  const pattern = dom.role('created-cell-hatch-style');
  const apply = dom.role('created-cell-apply');
  assert.equal(ink.disabled, true);
  assert.equal(pattern.disabled, true);
  mode.value = 'hatch';
  fire(mode, 'change');
  assert.equal(ink.disabled, false);
  assert.equal(pattern.disabled, false);
  face.value = '123456';
  fire(face, 'input');
  assert.equal(mode.value, 'hatch');
  assert.equal(apply.disabled, true);
  pattern.value = 'SLASH';
  fire(pattern, 'change');
  assert.equal(apply.disabled, true);
  ink.value = '000000';
  fire(ink, 'input');
  assert.equal(apply.disabled, false);
  fire(apply, 'click');
  assert.deepEqual(calls, [
    { appearance: { fill: { kind: 'hatch', face: 0x123456, hatch: 0, style: 'SLASH' } } },
  ]);
  const captured = captureCreatedCellPropertiesRequest({
    section: 0,
    identity: '1',
    row: 0,
    column: 0,
    expected: { width: 10000, height: 2000 },
    ...calls[0],
  });
  assert.deepEqual(captured.appearance.fill, calls[0].appearance.fill);
  pattern.value = 'invalid';
  fire(pattern, 'change');
  assert.equal(apply.disabled, true);
  mode.value = 'solid';
  fire(mode, 'change');
  assert.equal(ink.disabled, true);
  assert.equal(pattern.disabled, true);
  fire(apply, 'click');
  assert.deepEqual(calls[1], { appearance: { fill: { kind: 'solid', color: 0x123456 } } });
  view.setStale();
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  assert.equal(calls.length, 2);
  view.destroy();
});

test('generated linear fill validates authored bounds and ignores parked fields in other modes', () => {
  const { dom, calls, view } = noneFixture();
  const mode = dom.role('created-cell-fill-mode');
  const apply = dom.role('created-cell-apply');
  const fields = {
    fill: '123456',
    'gradient-end-color': 'fedcba',
    'gradient-angle': '359',
    'gradient-step': '2',
    'gradient-step-center': '0',
  };
  const edit = (name, value, type = 'input') => {
    const input = dom.role(`created-cell-${name}`);
    input.value = value;
    fire(input, type);
  };
  assert.equal(dom.role('created-cell-gradient-end-color').disabled, true);
  edit('fill-mode', 'linear', 'change');
  assert.equal(dom.role('created-cell-gradient-end-color').disabled, false);
  assert.equal(apply.disabled, true);
  for (const [name, value] of Object.entries(fields)) edit(name, value);
  assert.equal(mode.value, 'linear');
  assert.equal(dom.role('created-cell-hatch-color').disabled, true);
  assert.equal(apply.disabled, false);
  for (const [name, value] of [
    ['gradient-end-color', 'bad'],
    ['gradient-angle', '360'],
    ['gradient-step', '1'],
    ['gradient-step', '101'],
    ['gradient-step-center', '101'],
  ]) {
    edit(name, value);
    assert.equal(apply.disabled, true);
    fire(apply, 'click');
    edit(name, fields[name]);
    assert.equal(apply.disabled, false);
  }
  assert.deepEqual(calls, []);
  fire(apply, 'click');
  const fill = {
    kind: 'linear',
    colors: [0x123456, 0xfedcba],
    angle: 359,
    centerX: 0,
    centerY: 0,
    step: 2,
    stepCenter: 0,
  };
  assert.deepEqual(calls, [{ appearance: { fill } }]);
  const captured = captureCreatedCellPropertiesRequest({
    section: 0,
    identity: '1',
    row: 0,
    column: 0,
    expected: { width: 10000, height: 2000 },
    ...calls[0],
  });
  assert.deepEqual(captured.appearance.fill, fill);
  edit('gradient-step', '100');
  edit('gradient-step-center', '100');
  assert.equal(apply.disabled, false);
  edit('gradient-step', 'invalid');
  edit('fill-mode', 'hatch', 'change');
  assert.equal(dom.role('created-cell-gradient-step').disabled, true);
  edit('hatch-color', 'abcdef');
  edit('hatch-style', 'CROSS', 'change');
  fire(apply, 'click');
  assert.deepEqual(calls[1], {
    appearance: { fill: { kind: 'hatch', face: 0x123456, hatch: 0xabcdef, style: 'CROSS' } },
  });
  edit('fill-mode', '', 'change');
  assert.equal(apply.disabled, true);
  edit('fill-mode', 'none', 'change');
  fire(apply, 'click');
  assert.deepEqual(calls[2], { appearance: { fill: { kind: 'none' } } });
  view.setStale();
  fire(apply, 'click');
  assert.equal(calls.length, 3);
  view.destroy();
});

test('generated table default insets use sparse axes and an independent unit and write path', () => {
  const dom = documentFixture();
  const calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    insetObservation.frame,
    { apply: (patch) => calls.push(patch), dismiss() {} },
    'Legacy writes unavailable',
    undefined,
    { observation: insetObservation, writable: true },
    undefined,
    { margins: [1, 288, 432, 576], writable: true },
  );
  const apply = dom.role('created-cell-apply');
  const unit = dom.role('table-default-insets-unit');
  const top = dom.role('table-default-insets-top');
  assert.equal(dom.role('table-default-insets-left').value, '0.00');
  assert.equal(dom.role('table-default-insets-mode'), undefined);
  for (const value of ['pt', 'mm', 'pt']) {
    unit.value = value;
    fire(unit, 'change');
    assert.equal(apply.disabled, true);
  }
  assert.equal(dom.role('cell-insets-unit').value, 'mm');
  fire(view.element, 'compositionstart');
  top.value = '5.00';
  fire(top, 'input');
  fire(apply, 'click');
  assert.deepEqual(calls, []);
  fire(view.element, 'compositionend');
  fire(apply, 'click');
  assert.deepEqual(calls, [{ tableDefaults: [null, null, 500, null] }]);
  view.setBusy(true);
  assert.equal(top.disabled, true);
  view.setBusy(false);
  view.setStale();
  assert.equal(top.disabled, true);
  assert.equal(apply.disabled, true);
  view.destroy();
});

test('generated table default insets reject mixed cell drafts and out-of-range values', () => {
  const dom = documentFixture();
  const calls = [];
  const view = createCreatedCellPropertiesView(
    dom.root,
    insetObservation.frame,
    { apply: (patch) => calls.push(patch), dismiss() {} },
    null,
    { value: 0, writable: true },
    { observation: insetObservation, writable: true },
    undefined,
    { margins: [144, 144, 144, 144], writable: true },
  );
  const apply = dom.role('created-cell-apply');
  const top = dom.role('table-default-insets-top');
  const unit = dom.role('table-default-insets-unit');
  unit.value = 'pt';
  fire(unit, 'change');
  top.value = '327.68';
  fire(top, 'input');
  assert.equal(apply.disabled, true);
  top.value = '2.50';
  fire(top, 'input');
  assert.equal(apply.disabled, false);
  for (const [role, mixed, original, event] of [
    ['cell-insets-mode', 'custom', 'inherit', 'change'],
    ['created-cell-vertical-alignment', '2', '0', 'change'],
    ['created-cell-fill-mode', 'none', '', 'change'],
  ]) {
    const field = dom.role(role);
    field.value = mixed;
    fire(field, event);
    assert.equal(apply.disabled, true);
    fire(apply, 'click');
    field.value = original;
    fire(field, event);
    assert.equal(apply.disabled, false);
  }
  assert.deepEqual(calls, []);
  fire(apply, 'click');
  assert.deepEqual(calls, [{ tableDefaults: [null, null, 250, null] }]);
  view.destroy();
});

test('generated default insets render only observed values without enabling a read-only write', () => {
  for (const tableDefaults of [undefined, { margins: [144, 288, 432, 576], writable: false }]) {
    const dom = documentFixture();
    const view = createCreatedCellPropertiesView(
      dom.root,
      insetObservation.frame,
      { apply: () => assert.fail('read-only table defaults'), dismiss() {} },
      null,
      undefined,
      undefined,
      undefined,
      tableDefaults,
    );
    const left = dom.role('table-default-insets-left');
    if (tableDefaults) {
      assert.equal(left.value, '0.51');
      assert.equal(left.disabled, true);
      assert.equal(dom.role('table-default-insets-unit').disabled, true);
    } else assert.equal(left, undefined);
    assert.equal(dom.role('created-cell-apply').disabled, true);
    view.destroy();
  }
});
