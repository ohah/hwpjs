import assert from 'node:assert/strict';
import test from 'node:test';
import { keepTypingFocus } from '../src/typing-focus.ts';

function fixture() {
  const doc = new EventTarget();
  doc.body = {};
  doc.activeElement = doc.body;
  doc.dialog = null;
  doc.querySelector = () => doc.dialog;
  const root = new EventTarget();
  root.ownerDocument = doc;
  const state = { ready: true, focused: 0 };
  const abort = new AbortController();
  keepTypingFocus(root, {
    signal: abort.signal,
    ready: () => state.ready,
    focus: () => state.focused++,
  });
  const press = (inside) => {
    const event = new Event('mousedown', { cancelable: true });
    Object.defineProperty(event, 'target', { value: { closest: () => inside } });
    root.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const key = (values) => {
    const before = state.focused;
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'a' }, values);
    doc.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false, 'the letter still has to be written');
    return state.focused - before;
  };
  return { doc, state, abort, press, key };
}

test('pressing an empty part of the screen leaves the caret in the document', () => {
  const f = fixture();
  assert.equal(f.press(null), true);
  assert.equal(f.press({}), false, 'buttons, fields and the pages work as they did');
  f.state.ready = false;
  assert.equal(f.press(null), false);
  f.state.ready = true;
  f.abort.abort();
  assert.equal(f.press(null), false);
});

test('a letter without a focus goes to the document', () => {
  const f = fixture();
  assert.equal(f.key(), 1);
  assert.equal(f.key({ key: 'Process', keyCode: 229 }), 1, 'the first key of a Hangul syllable');
  for (const values of [
    { key: 'Enter' },
    { key: 'F5' },
    { key: 'ArrowDown' },
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
  ])
    assert.equal(f.key(values), 0, JSON.stringify(values));
  f.doc.activeElement = {};
  assert.equal(f.key(), 0, 'a field that has the focus keeps it');
  f.doc.activeElement = null;
  assert.equal(f.key(), 1);
  f.doc.dialog = {};
  assert.equal(f.key(), 0);
  f.doc.dialog = null;
  f.state.ready = false;
  assert.equal(f.key(), 0);
  f.state.ready = true;
  f.abort.abort();
  assert.equal(f.key(), 0);
});
