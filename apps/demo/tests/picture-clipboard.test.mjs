// The selected picture goes to the clipboard as an image, and a cut deletes it afterwards.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createClipboardBridge } from '../src/clipboard-bridge.ts';
import { copiedPictureSize } from '../src/picture-clipboard.ts';
import {
  holdsObject,
  markObject,
  pictureHtml,
} from '../../../web/preview/object-clipboard-html.mjs';

const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 1, 2, 3);
const state = { status: 'ready', documentId: 'owned', selection: null, stateVersion: 1 };

function bridge({ removable = true, write, own } = {}) {
  const written = [],
    messages = [];
  let removed = 0;
  const picture = {
    width: 6000,
    height: 4500,
    read: async () => png,
    canRemove: () => removable,
    remove: () => Boolean(++removed),
    ...(own && { write: own }),
  };
  const value = createClipboardBridge({
    editor: { getEditorState: () => state, update: async () => {}, dispatchCommand() {} },
    clipboard: {
      readText: async () => '',
      writeText: async () => {},
      write: write ?? (async (items) => written.push(...items)),
    },
    getSurface: () => ({ captureSelectedPicture: () => picture }),
    onStatus: (message) => messages.push(message),
  });
  return { value, written, messages, removed: () => removed };
}

test.before(() => {
  globalThis.ClipboardItem = class {
    constructor(data) {
      this.data = data;
    }
  };
  globalThis.createImageBitmap = async () => ({ width: 80, height: 60, close() {} });
});
test.after(() => {
  delete globalThis.ClipboardItem;
  delete globalThis.createImageBitmap;
});

test('copy writes the picture of the document and remembers its size on the page', async () => {
  const { value, written, messages, removed } = bridge();
  const { actions } = value.getPresentation();
  assert.deepEqual([actions.copy.enabled, actions.cut.enabled], [true, true]);
  assert.equal(await value.action({ command: 'copy' }), true);
  const blob = await written[0].data['image/png'];
  assert.equal(blob.type, 'image/png');
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), png);
  assert.deepEqual(messages, ['그림을 복사했습니다.']);
  assert.equal(removed(), 0);
  assert.deepEqual(copiedPictureSize({ width: 80, height: 60 }), { width: 6000, height: 4500 });
  assert.equal(copiedPictureSize({ width: 81, height: 60 }), null);
});

test('cut deletes the picture only after the clipboard has it', async () => {
  const done = bridge();
  await done.value.action({ command: 'cut' });
  assert.equal(done.removed(), 1);

  const refused = bridge({
    write: async () => {
      throw Object.assign(Error('denied'), { name: 'NotAllowedError' });
    },
  });
  await refused.value.action({ command: 'cut' });
  assert.equal(refused.removed(), 0);
  assert.deepEqual(refused.messages, ['ClipboardWritePermissionDenied']);

  const { actions } = bridge({ removable: false }).value.getPresentation();
  assert.deepEqual([actions.copy.enabled, actions.cut.enabled], [true, false]);
});

test('a picture that the document gives as an object goes in with its image', async () => {
  const taken = [];
  const { value, written } = bridge({
    own: async (clipboard, image) => void taken.push(typeof clipboard.write, (await image).type),
  });
  await value.action({ command: 'copy' });
  assert.deepEqual(taken, ['function', 'image/png']);
  assert.deepEqual(written, []);
});

test('the HTML of a picture shows it to other programs in its size on the page', async () => {
  const html = await pictureHtml(new Blob([png], { type: 'image/png' }), {
    width: 6000,
    height: 4500,
  });
  assert.equal(html, '<img src="data:image/png;base64,iVBORwECAw==" width="80" height="60">');
  assert.equal(holdsObject(html), false);
  assert.equal(holdsObject(markObject({ id: 'a', format: 'hwpx' }, html)), true);
});
