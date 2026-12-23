// Actual Surface and Canvas with controlled Core replies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvasSurface } from '../src/surface.ts';
import { formattingFixture, tick } from './multirange-formatting-fixture.mjs';

const rows = (texts, shape = 0) =>
  texts.map((text, paragraph) => ({
    section: 0,
    paragraph,
    text,
    editable: true,
    selectable: true,
    plainEditable: true,
    selectionOwner: 'section:0:body',
    paragraphShape: { alignment: 1 },
    characterRanges: [{ start: 0, end: text.length, charShapeId: shape }],
  }));

async function run(body) {
  const f = formattingFixture();
  const content = (texts) => ({
    ...f.state().content,
    format: 'hwpx',
    richTypingScope: 9,
    paragraphs: rows(texts),
  });
  f.install({
    content: content(['ABCD', 'EFGH']),
    capabilities: { ...f.state().capabilities, structureAvailable: true, mergeAvailable: true },
  });
  f.renderer.richTypingScope = () => 9;
  const surface = createCanvasSurface({
    root: f.root,
    editor: f.editor,
    onStatus: (message) => f.reports.push(message),
  });
  let revision = 0;
  const answer = async (texts) => {
    revision += 1;
    const nativeHistoryRevisions = Array.from({ length: revision + 1 }, (_, i) => revision - i);
    f.ack({ content: content(texts), nativeHistoryRevision: revision, nativeHistoryRevisions });
    await tick();
  };
  const dispatch = async (type, properties) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { isComposing: false, ...properties });
    f.input().dispatchEvent(event);
    await tick();
    return event;
  };
  const type = async (text) => {
    const input = f.input();
    const at = input.selectionStart;
    await dispatch('beforeinput', { inputType: 'insertText', data: text });
    input.value = input.value.slice(0, at) + text + input.value.slice(at);
    input.setSelectionRange(at + text.length, at + text.length);
    await dispatch('input', { inputType: 'insertText', data: text });
  };
  const caret = async (paragraph, unit) => {
    f.pointer('pointerdown', paragraph, unit);
    f.pointer('pointerup', paragraph, unit);
    await tick();
  };
  try {
    await caret(0, 4);
    await body({ f, surface, answer, dispatch, type, caret });
  } finally {
    while (f.waits.length) f.reject();
    await surface.dispose();
  }
}
const underline = { kind: 'underline', underlineKind: 'bottom' };
const enter = ({ dispatch }) =>
  dispatch('beforeinput', { inputType: 'insertParagraph', data: null });

for (const typed of ['', 'Z'])
  test(`a format set for typing goes on after Enter ${typed ? 'behind typed text' : 'without any text'}`, () =>
    run(async (h) => {
      const { f, surface, answer, type } = h;
      assert.equal(surface.captureCaretFormatting().request(underline), true);
      if (typed) {
        await type(typed);
        assert.equal(f.messages.at(-1).kind, 'splice-rich-character');
        await answer(['ABCD' + typed, 'EFGH']);
      }
      await enter(h);
      const split = f.messages.at(-1);
      assert.equal(split.kind, 'split', f.reports.join('\n'));
      assert.equal(split.atUnit, 4 + typed.length);
      await answer(['ABCD' + typed, '', 'EFGH']);

      await type('N');
      const next = f.messages.at(-1);
      assert.equal(next.kind, 'splice-rich-character');
      assert.equal(next.paragraph, 1);
      assert.equal(next.insertion.character.underline.kind, 'bottom');
    }));

test('text typed while a split is on its way takes the format too', () =>
  run(async (h) => {
    const { f, surface, answer, dispatch } = h;
    assert.equal(surface.captureCaretFormatting().request(underline), true);
    await enter(h);
    await dispatch('beforeinput', { inputType: 'insertText', data: 'Q' });
    assert.equal(f.messages.at(-1).kind, 'split');
    await answer(['ABCD', '', 'EFGH']);
    const next = f.messages.at(-1);
    assert.equal(next.kind, 'splice-rich-character');
    assert.equal(next.text, 'Q');
    assert.equal(next.insertion.character.underline.kind, 'bottom');
  }));

test('the format ends when the caret goes elsewhere after Enter', () =>
  run(async (h) => {
    const { f, surface, answer, type, caret } = h;
    assert.equal(surface.captureCaretFormatting().request(underline), true);
    await enter(h);
    await answer(['ABCD', '', 'EFGH']);
    await caret(2, 2);
    await type('N');
    assert.equal(f.messages.at(-1).kind, 'splice');
  }));

test('several pasted lines are not refused while a format is set for typing', () =>
  run(async (h) => {
    const { f, surface, dispatch } = h;
    assert.equal(surface.captureCaretFormatting().request(underline), true);
    const event = await dispatch('paste', { clipboardData: { getData: () => 'one\ntwo' } });
    assert.equal(event.defaultPrevented, true);
    const message = f.messages.at(-1);
    assert.equal(message?.kind, 'replace-paragraph-ranges', f.reports.join('\n'));
    assert.equal(message.text, 'one\ntwo');
  }));
