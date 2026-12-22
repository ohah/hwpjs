import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Document, all } from './fake-dom.mjs';

const css = new URL('../src/dialog-layer.css', import.meta.url).href;
const hook = registerHooks({
  load(url, context, next) {
    if (url === css) return { format: 'module', source: 'export {};', shortCircuit: true };
    return next(url, context);
  },
});
const { createDrawingOutlineWidthTool } = await import('../src/drawing-outline-width-tool.ts');
hook.deregister();

const tick = () => new Promise((resolve) => setImmediate(resolve));
function fixture(format) {
  const doc = new Document(),
    root = doc.createElement('div');
  const token = {
    editorId: 'e',
    documentId: 'd',
    generation: 1,
    operationRevision: 2,
    viewRevision: 3,
  };
  const selected = {
    token,
    format,
    target: { kind: 'drawing', section: 0, drawingNode: format === 'hwp5' ? 16 : 48 },
    current: () => live,
  };
  const owned = { width: 850, maxWidth: 1200 },
    applied = [],
    released = [];
  let state = { token },
    listen,
    ready,
    acknowledge,
    live = true,
    destroyed = 0,
    available = true;
  const port = {
    available: () => available,
    capture: async (target, observed, current) => {
      assert.equal(target, selected.target);
      assert.equal(observed, token);
      assert.equal(current(), true);
      return new Promise((resolve) => {
        ready = () => resolve(owned);
      });
    },
    current: (capture) => live && capture === owned,
    apply: async (capture, change) => {
      assert.equal(capture, owned);
      applied.push(change);
      return new Promise((resolve) => {
        acknowledge = () => resolve({ status: 'committed-with-snapshot' });
      });
    },
    release: async (capture) => {
      released.push(capture);
    },
  };
  const dialog = {
    body: doc.createElement('div'),
    footer: doc.createElement('div'),
    setDefaultButton(button) {
      assert.equal(button.tagName, 'BUTTON');
    },
    show() {},
    destroy() {
      ++destroyed;
    },
  };
  const other = format === 'hwp5' ? 'hwpx' : 'hwp5';
  const tool = createDrawingOutlineWidthTool({
    root,
    editor: {
      getEditorState: () => state,
      registerStateListener(cb) {
        listen = cb;
        return () => {
          listen = undefined;
        };
      },
    },
    ports: { [format]: port, [other]: { available: () => assert.fail('invalid port selection') } },
    dialog: () => dialog,
    onClose() {},
  });
  return {
    tool,
    selected,
    owned,
    applied,
    released,
    field: () => all(dialog.body, (e) => e.dataset.role === 'drawing-outline-width-value')[0],
    button: () => all(dialog.footer, (e) => e.dataset.role === 'apply-drawing-outline-width')[0],
    ready: () => ready(),
    acknowledge: () => acknowledge(),
    destroyed: () => destroyed,
    invalidate() {
      live = false;
      state = { ...state };
      listen?.();
    },
    disable() {
      available = false;
    },
  };
}

for (const format of ['hwp5', 'hwpx']) {
  test(
    format + ' exact width is standalone and bounded by the current opaque capture',
    async () => {
      const f = fixture(format);
      f.tool.open(f.selected, () => true);
      assert.equal(f.button().disabled, true);
      f.ready();
      await tick();
      const field = f.field(),
        button = f.button();
      assert.equal(field.value, '850');
      assert.equal(button.disabled, true);
      for (const text of ['0', '-1', '1201', '1e3', '1.2', '１２']) {
        field.value = text;
        field.dispatchEvent(new Event('input'));
        assert.equal(button.disabled, true);
      }
      field.value = '1200';
      field.dispatchEvent(new Event('input'));
      assert.equal(button.disabled, false);
      field.dispatchEvent(new Event('compositionstart'));
      assert.equal(button.disabled, true);
      field.dispatchEvent(new Event('compositionend'));
      button.dispatchEvent(new Event('click'));
      button.dispatchEvent(new Event('click'));
      assert.deepEqual(f.applied, [{ expectedWidth: 850, width: 1200 }]);
      f.acknowledge();
      await tick();
      assert.equal(f.destroyed(), 1);
      assert.deepEqual(f.released, [f.owned]);
    },
  );
}

test('old runtime does not open and late selection capture is immediately released', async () => {
  const old = fixture('hwpx');
  old.disable();
  old.tool.open(old.selected, () => true);
  assert.equal(old.field(), undefined);
  const f = fixture('hwp5');
  f.tool.open(f.selected, () => true);
  f.invalidate();
  f.ready();
  await tick();
  assert.equal(f.destroyed(), 1);
  assert.deepEqual(f.released, [f.owned]);
  assert.deepEqual(f.applied, []);
});
