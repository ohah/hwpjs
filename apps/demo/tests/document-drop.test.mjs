import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptDroppedFiles } from '../src/document-drop.ts';
import { askBeforeLeaving } from '../src/unsaved-document.ts';

function fixture() {
  const view = new EventTarget();
  const doc = { defaultView: view, dialog: null, querySelector: () => doc.dialog };
  const root = { ownerDocument: doc, dataset: {} };
  const state = { ready: true, opened: [], pictures: [] };
  const abort = new AbortController();
  acceptDroppedFiles(root, {
    signal: abort.signal,
    ready: () => state.ready,
    openDocument: (file) => state.opened.push(file.name),
    insertPicture: (file) => state.pictures.push(file.name),
  });
  const send = (type, { files = [], types = ['Files'], field = false, ...values } = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      dataTransfer: { types, files, dropEffect: 'none' },
      ...values,
    });
    Object.defineProperty(event, 'target', { value: { closest: () => (field ? {} : null) } });
    view.dispatchEvent(event);
    return { stopped: event.defaultPrevented, effect: event.dataTransfer.dropEffect };
  };
  return { doc, root, state, abort, send };
}
const hwp = { name: '보고서.hwp', type: '' };
const png = { name: '그림.png', type: 'image/png' };

test('a dropped file opens, and a dropped picture goes to the caret', () => {
  const f = fixture();
  assert.deepEqual(f.send('dragover'), { stopped: true, effect: 'copy' });
  assert.equal('dropping' in f.root.dataset, true);
  assert.equal(f.send('drop', { files: [hwp] }).stopped, true);
  assert.equal('dropping' in f.root.dataset, false);
  f.send('drop', { files: [png] });
  assert.deepEqual([f.state.opened, f.state.pictures], [['보고서.hwp'], ['그림.png']]);
});

test('the browser never leaves the page for a file, even when none can be opened', () => {
  const f = fixture();
  for (const busy of [() => (f.state.ready = false), () => (f.doc.dialog = {})]) {
    f.state.ready = true;
    f.doc.dialog = null;
    busy();
    assert.deepEqual(f.send('dragover'), { stopped: true, effect: 'none' });
    assert.equal('dropping' in f.root.dataset, false);
    assert.equal(f.send('drop', { files: [hwp] }).stopped, true);
  }
  assert.deepEqual(f.state.opened, []);
});

test('text, and a field that takes files, keep their own drop', () => {
  const f = fixture();
  assert.equal(f.send('dragover', { types: ['text/plain'] }).stopped, false);
  assert.equal(f.send('drop', { types: ['text/plain'] }).stopped, false);
  assert.equal(f.send('drop', { files: [png], field: true }).stopped, false);
  f.send('dragover');
  f.send('dragleave', { relatedTarget: {} });
  assert.equal('dropping' in f.root.dataset, true, 'still over the page');
  f.send('dragleave', { relatedTarget: null });
  assert.equal('dropping' in f.root.dataset, false);
  f.abort.abort();
  assert.equal(f.send('drop', { files: [hwp] }).stopped, false);
});

test('leaving the page asks only while the document is not saved', () => {
  const view = new EventTarget(),
    abort = new AbortController();
  let unsaved = false;
  askBeforeLeaving(view, () => unsaved, abort.signal);
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true });
    view.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(leave(), false);
  unsaved = true;
  assert.equal(leave(), true);
  abort.abort();
  assert.equal(leave(), false);
});
