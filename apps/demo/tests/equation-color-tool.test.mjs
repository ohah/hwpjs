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
const { createEquationColorTool } = await import('../src/equation-color-tool.ts');
const { createObjectColorTool } = await import('../src/object-color-tool.ts');
hook.deregister();

function fixture(format = 'hwp5', drawing = false) {
  const doc = new Document();
  const root = doc.createElement('div');
  const token = {
    editorId: 'editor',
    documentId: 'doc',
    generation: 1,
    operationRevision: 1,
    viewRevision: 1,
  };
  let state = { token },
    live = true,
    supported = true,
    listener,
    closeCount = 0;
  let resolveCapture,
    resolveApply,
    captureCount = 0;
  const lease = { colorRgb: 0x123456 };
  const releases = [],
    changes = [];
  const selection = {
    format,
    token,
    target: drawing
      ? { kind: 'drawing', section: 0, drawingNode: format === 'hwp5' ? 16 : 48 }
      : { kind: 'equation', section: 0, equationNode: 88 },
    current: () => live,
  };
  const dialog = {
    body: doc.createElement('div'),
    footer: doc.createElement('div'),
    setDefaultButton(button) {
      assert.equal(button.tagName, 'BUTTON');
    },
    show() {},
    destroy() {
      closeCount++;
    },
  };
  const options = {
    root,
    editor: {
      getEditorState: () => state,
      registerStateListener: (cb) => {
        listener = cb;
        return () => {
          listener = undefined;
        };
      },
    },
    port: {
      available: () => supported,
      capture: async (target, selectedToken, current) => {
        captureCount++;
        assert.deepEqual(target, selection.target);
        assert.equal(selectedToken, token);
        assert.equal(current(), true);
        return new Promise((resolve) => {
          resolveCapture = () => resolve(lease);
        });
      },
      current: (capture) => live && capture === lease,
      apply: async (capture, change) => {
        assert.equal(capture, lease);
        changes.push(change);
        return new Promise((resolve) => {
          resolveApply = () => resolve({ status: 'committed-with-snapshot' });
        });
      },
      release: async (capture) => {
        releases.push(capture);
      },
    },
    dialog: () => dialog,
    onClose() {},
  };
  const fieldPrefix = drawing ? 'drawing-outline' : 'equation-foreground';
  const tool = drawing
    ? createObjectColorTool({
        ...options,
        role: () => format + '-drawing-outline-color',
        title: '윤곽선 색상',
        subject: '선',
        fieldLabel: '윤곽선 색',
        fieldPrefix,
      })
    : createEquationColorTool(options);
  return {
    tool,
    selection,
    lease,
    releases,
    changes,
    capture: () => resolveCapture(),
    finish: () => resolveApply(),
    count: () => ({ captureCount, closeCount }),
    disable: () => {
      supported = false;
    },
    invalidate: () => {
      live = false;
      state = { ...state };
      listener?.();
    },
    input: () => all(dialog.body, (el) => el.dataset.role === fieldPrefix + '-color')[0],
    hex: () => all(dialog.body, (el) => el.dataset.role === fieldPrefix + '-hex')[0],
    button: () => all(dialog.footer, (el) => el.textContent === '적용')[0],
  };
}

const flush = () => new Promise((done) => setImmediate(done));

for (const format of ['hwp5', 'hwpx'])
  test(`${format} equation color applies exactly one packed RGB change and releases its lease`, async () => {
    const f = fixture(format);
    f.tool.open(f.selection, () => true);
    assert.equal(f.button().disabled, true);
    f.capture();
    await flush();
    assert.equal(f.input().value, '#123456');
    assert.equal(f.hex().value, '#123456');
    assert.equal(f.button().disabled, true);
    f.hex().value = '#d9';
    f.hex().dispatchEvent(new Event('input'));
    assert.equal(f.button().disabled, true);
    assert.equal(f.input().value, '#123456');
    f.hex().value = '#F02030';
    f.hex().dispatchEvent(new Event('input'));
    assert.equal(f.input().value.toLowerCase(), '#f02030');
    assert.equal(f.button().disabled, false);
    f.input().value = '#d92374';
    f.input().dispatchEvent(new Event('input'));
    assert.equal(f.hex().value, '#d92374');
    f.hex().dispatchEvent(new Event('compositionstart'));
    assert.equal(f.button().disabled, true);
    f.hex().dispatchEvent(new Event('compositionend'));
    assert.equal(f.button().disabled, false);
    f.button().dispatchEvent(new Event('click'));
    f.button().dispatchEvent(new Event('click'));
    assert.deepEqual(f.changes, [{ expectedColorRgb: 0x123456, colorRgb: 0xd92374 }]);
    f.finish();
    await flush();
    assert.deepEqual(f.releases, [f.lease]);
    assert.deepEqual(f.count(), { captureCount: 1, closeCount: 1 });
  });

test('equation color refuses missing capability and releases late capture after stale selection', async () => {
  const old = fixture();
  old.disable();
  old.tool.open(old.selection, () => true);
  assert.equal(old.count().captureCount, 0);
  const f = fixture();
  f.tool.open(f.selection, () => true);
  f.invalidate();
  f.capture();
  await flush();
  assert.deepEqual(f.releases, [f.lease]);
  assert.deepEqual(f.changes, []);
  assert.deepEqual(f.count(), { captureCount: 1, closeCount: 1 });
});

for (const format of ['hwp5', 'hwpx'])
  test(
    format +
      ' drawing outline uses the same exact HEX validator with an independent physical drawing target',
    async () => {
      const f = fixture(format, true);
      f.tool.open(f.selection, () => true);
      f.capture();
      await flush();
      assert.equal(f.hex().value, '#123456');
      f.hex().value = '#125';
      f.hex().dispatchEvent(new Event('input'));
      assert.equal(f.button().disabled, true);
      f.hex().value = '#1263e5';
      f.hex().dispatchEvent(new Event('input'));
      assert.equal(f.input().value.toLowerCase(), '#1263e5');
      assert.equal(f.button().disabled, false);
      f.button().dispatchEvent(new Event('click'));
      f.button().dispatchEvent(new Event('click'));
      assert.deepEqual(f.changes, [{ expectedColorRgb: 0x123456, colorRgb: 0x1263e5 }]);
      f.finish();
      await flush();
      assert.deepEqual(f.releases, [f.lease]);
    },
  );
