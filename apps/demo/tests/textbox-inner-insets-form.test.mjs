import test from 'node:test';
import assert from 'node:assert/strict';
import { Document, all } from './fake-dom.mjs';
import { createObjectPropertiesEditGate } from '../src/object-properties-edit-gate.ts';
import {
  createTextboxInnerInsetsForm,
  textboxInsetMillimeters,
  textboxInsetUnits,
} from '../src/textbox-inner-insets-form.ts';

test('inner inset millimeters round-trip unsigned HWPUNIT without the outer-margin limit', () => {
  for (const units of [0, 1, 283, 32768, 0xffffffff])
    assert.equal(textboxInsetUnits(textboxInsetMillimeters(units)), units);
  assert.equal(textboxInsetUnits(textboxInsetMillimeters(32767), 32767), 32767);
  assert.throws(
    () => textboxInsetUnits(textboxInsetMillimeters(32768), 32767),
    /InvalidTextboxInnerInset/,
  );
  for (const value of ['-1', '1e3', '0.0001', '20000000'])
    assert.throws(() => textboxInsetUnits(value), /InvalidTextboxInnerInset/);
});

for (const format of ['hwpx', 'hwp5'])
  test(
    format + ' textbox insets use the current modal lease and a standalone edit lane',
    async () => {
      const doc = new Document(),
        root = doc.createElement('div'),
        footer = doc.createElement('div'),
        gate = createObjectPropertiesEditGate();
      const owner = {
        format,
        innerInsets: true,
        target: { section: 0, drawingNode: 31 },
        token: {},
      };
      const margins = { left: 283, right: 284, top: 285, bottom: 286 };
      const capture = { margins, width: 60000, height: 5476 };
      let live = true,
        applied = 0,
        released = 0;
      const port = {
        available: () => true,
        capture: async (selector, token, current) => {
          assert.deepEqual(selector, { kind: 'drawing', section: 0, drawingNode: 31 });
          assert.equal(token, owner.token);
          assert.equal(current(), true);
          return capture;
        },
        current: (candidate) => live && candidate === capture,
        apply: async (candidate, command) => {
          assert.equal(candidate, capture);
          assert.deepEqual(command, { expected: margins, margins: { ...margins, left: 1440 } });
          ++applied;
          return { status: 'committed-with-snapshot' };
        },
        release: async (candidate) => {
          assert.equal(candidate, capture);
          ++released;
        },
      };
      const form = createTextboxInnerInsetsForm(
        root,
        footer,
        port,
        owner,
        () => live,
        gate,
        () => {},
      );
      await new Promise((done) => setImmediate(done));
      const apply = all(footer, (n) => n.dataset.role === 'textbox-inner-insets-apply')[0];
      const left = all(root, (n) => n.dataset.role === 'textbox-inner-insets-left')[0];
      const fieldset = all(root, (n) => n.tagName === 'FIELDSET')[0];
      assert.equal(apply.disabled, true);
      left.value = '220';
      fieldset.dispatchEvent(new Event('input'));
      assert.equal(apply.disabled, true);
      left.value = textboxInsetMillimeters(32768);
      fieldset.dispatchEvent(new Event('input'));
      assert.equal(apply.disabled, format === 'hwp5');
      left.value = '5.08';
      fieldset.dispatchEvent(new Event('input'));
      assert.equal(apply.disabled, false);
      gate.setDirty('geometry', true);
      assert.equal(apply.disabled, true);
      apply.dispatchEvent(new Event('click'));
      gate.setDirty('geometry', false);
      assert.equal(apply.disabled, false);
      apply.dispatchEvent(new Event('click'));
      apply.dispatchEvent(new Event('click'));
      await new Promise((done) => setImmediate(done));
      assert.equal(applied, 1);
      assert.equal(released, 1);
      live = false;
      form.dispose();
      assert.equal(root.children.includes(fieldset), false);
    },
  );
