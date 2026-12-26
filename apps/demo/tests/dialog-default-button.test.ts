import test from 'node:test';
import assert from 'node:assert/strict';
import { createDialogLayer } from '../src/dialog-layer.ts';
import { createTableInsertDialog } from '../src/table-insert-dialog.ts';
import { documentFixture } from './formatting-dialog-test-dom.ts';

const press = (layer: EventTarget, target: unknown, values: Record<string, unknown> = {}) => {
  const event = new Event('keydown', { cancelable: true });
  Object.defineProperty(event, 'target', { value: target });
  Object.assign(event, { key: 'Enter', isComposing: false, repeat: false, ...values });
  layer.dispatchEvent(event);
  return event.defaultPrevented;
};

function fixture() {
  const { doc, root } = documentFixture();
  const layer = createDialogLayer(root as any, {
    role: 'test',
    title: '시험',
    mode: 'modal',
    onDismiss() {},
  });
  const control = (name: string, type = '') => {
    const node = doc.createElement(name);
    node.type = type;
    layer.body.append(node);
    return node;
  };
  const button = doc.createElement('button');
  const pressed: unknown[] = [];
  button.addEventListener('click', () => pressed.push(doc.activeElement));
  layer.footer.append(button);
  return { doc, layer, control, button, pressed };
}

test('Enter in an input presses the default button and returns to the field', () => {
  const { doc, layer, control, button, pressed } = fixture();
  const field = control('input', 'text'),
    check = control('input', 'checkbox'),
    list = control('select');
  layer.show(field);
  assert.equal(press(layer.element, field), false, 'no default button yet');
  layer.setDefaultButton(button);
  assert.equal(press(layer.element, field), true);
  assert.equal(press(layer.element, check), true);
  assert.equal(press(layer.element, list), true);
  // The field loses focus before the click, so its pending change is committed.
  assert.deepEqual(pressed, [button, button, button]);
  assert.equal(doc.activeElement, list);

  button.disabled = true;
  assert.equal(press(layer.element, field), true);
  assert.equal(pressed.length, 3);
});

test('Enter keeps its own meaning during composition and in other controls', () => {
  const { layer, control, button, pressed } = fixture();
  layer.setDefaultButton(button);
  const field = control('input', 'text');
  layer.show(field);
  assert.equal(press(layer.element, field, { isComposing: true }), false);
  assert.equal(press(layer.element, field, { keyCode: 229 }), false);
  assert.equal(press(layer.element, field, { repeat: true }), false);
  for (const other of [
    control('textarea'),
    control('button', 'button'),
    control('input', 'color'),
    control('input', 'file'),
  ])
    assert.equal(press(layer.element, other), false);
  assert.deepEqual(pressed, []);
});

test('Enter creates the table with the typed size', () => {
  const { root, role } = documentFixture();
  const drafts: unknown[] = [];
  const view = createTableInsertDialog(root as any, {
    onInsert: (draft) => drafts.push(draft),
    onDismiss() {},
  });
  const rows = role('table-rows');
  rows.value = '3';
  assert.equal(press(role('table-insert-dialog'), rows), true);
  assert.deepEqual(drafts, [
    { rows: '3', columns: '5', widthPoints: '360', rowHeightPoints: '18' },
  ]);
  view.destroy();
});
