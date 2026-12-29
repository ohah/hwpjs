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

test('a command behind text that is being saved runs before what is typed next', () =>
  run(async (h) => {
    const { f, surface, answer, type, dispatch } = h;
    assert.equal(surface.isInputSettling(), false);
    assert.equal(
      surface.whenInputSettled(() => assert.fail('nothing to wait for')),
      false,
    );
    await type('Z');
    assert.equal(f.messages.at(-1).kind, 'splice');
    assert.equal(surface.isInputSettling(), true);
    assert.equal(surface.captureCaretFormatting(), null);
    const texts = [];
    assert.equal(
      surface.whenInputSettled(() => {
        texts.push(f.state().content.paragraphs[0].text);
        assert.equal(surface.isInputSettling(), false);
        assert.equal(surface.captureCaretFormatting().request(underline), true);
      }),
      true,
    );
    const typed = await dispatch('beforeinput', { inputType: 'insertText', data: 'N' });
    assert.equal(typed.defaultPrevented, true, 'text behind the command waits for it');
    assert.deepEqual(texts, []);
    assert.equal(f.messages.length, 1);
    await answer(['ABCDZ', 'EFGH']);
    for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(texts, ['ABCDZ']);
    const next = f.messages.at(-1);
    assert.equal(next.kind, 'splice-rich-character', f.reports.join('\n'));
    assert.equal(next.text, 'N');
    assert.equal(next.insertion.character.underline.kind, 'bottom');
  }));

test('a key for finished text ends a composition before it acts', () =>
  run(async (h) => {
    const { f, answer, dispatch } = h;
    const input = f.input();
    const blur = input.blur?.bind(input);
    // Leaving the input is what makes a browser finish a composition.
    input.blur = () => {
      blur?.();
      input.dispatchEvent(Object.assign(new Event('compositionend'), { data: '가' }));
    };
    await dispatch('compositionstart', { data: '' });
    input.value = 'ABCD가';
    input.setSelectionRange(5, 5);
    await dispatch('input', { inputType: 'insertCompositionText', data: '가', isComposing: true });
    const own = await dispatch('keydown', { key: 'Tab', keyCode: 229, isComposing: true });
    assert.equal(own.defaultPrevented, false, 'the input method keeps its own keys');
    const tab = await dispatch('keydown', { key: 'Tab', keyCode: 9, isComposing: true });
    assert.equal(tab.defaultPrevented, true, 'Tab must not move the focus out of the document');
    assert.equal(f.messages.at(-1).text, '가');
    await answer(['ABCD가', 'EFGH']);
    for (let i = 0; i < 8; i++) await tick();
    assert.equal(f.messages.at(-1).text, '\t', f.reports.join('\n'));
    assert.equal(f.messages.at(-1).startUnit, 5);
  }));

test('Tab behind text being saved moves to the next cell and takes later typing along', () =>
  run(async (h) => {
    const { f, answer, dispatch, type } = h;
    const paragraph = f.renderer.paragraph;
    f.renderer.paragraph = (at) => ({ ...paragraph(at), tableCell: true });
    f.renderer.adjacentCell = (at, backward) => {
      const next = at.paragraph + (backward ? -1 : 1);
      return next === 0 || next === 1 ? { section: 0, paragraph: next, unit: 0 } : null;
    };
    await type('X');
    const sent = f.messages.length;
    const tab = await dispatch('keydown', { key: 'Tab', keyCode: 9 });
    assert.equal(tab.defaultPrevented, true);
    await dispatch('beforeinput', { inputType: 'insertText', data: 'Y' });
    assert.equal(f.messages.length, sent, 'the move waits for the text before it');
    await answer(['ABCDX', 'EFGH']);
    for (let i = 0; i < 8; i++) await tick();
    assert.deepEqual(
      [f.messages.at(-1).paragraph, f.messages.at(-1).startUnit, f.messages.at(-1).text],
      [1, 0, 'Y'],
      f.reports.join('\n'),
    );
  }));

function lastCell(f) {
  const paragraph = f.renderer.paragraph;
  f.renderer.paragraph = (at) => ({ ...paragraph(at), tableCell: true });
  f.renderer.adjacentCell = () => null;
  f.renderer.tableCellPlace = (at) => ({ section: 0, table: 0, row: at.paragraph, column: 0 });
  f.renderer.tableCellPoint = (place) => ({ section: 0, paragraph: place.row, unit: 0 });
}

test('Tab in the last cell asks for a row and holds what is typed until the caret is there', () =>
  run(async (h) => {
    const { f, surface, dispatch } = h;
    lastCell(f);
    let asked = 0,
      added;
    surface.setTableExtension(() => {
      asked++;
      return new Promise((resolve) => (added = resolve));
    });
    const settle = async () => {
      for (let i = 0; i < 12; i++) await tick();
    };
    const tab = (values) => dispatch('keydown', { key: 'Tab', keyCode: 9, ...values });
    assert.equal((await tab({ shiftKey: true })).defaultPrevented, true);
    assert.equal(asked, 0, 'going back from the first cell adds nothing');
    assert.equal((await tab()).defaultPrevented, true);
    assert.equal(asked, 1);
    const sent = f.messages.length;
    await dispatch('beforeinput', { inputType: 'insertText', data: 'Y' });
    assert.equal(f.messages.length, sent, 'the row comes first');
    assert.equal(surface.placeCaretInTableCell({ section: 0, table: 0, row: 1, column: 0 }), true);
    added(true);
    await settle();
    assert.deepEqual(
      [f.messages.at(-1).paragraph, f.messages.at(-1).startUnit, f.messages.at(-1).text],
      [1, 0, 'Y'],
      f.reports.join('\n'),
    );
  }));

test('Tab in the last cell of a table that takes no row says so', () =>
  run(async (h) => {
    const { f, surface, dispatch } = h;
    lastCell(f);
    const tab = async () => {
      await dispatch('keydown', { key: 'Tab', keyCode: 9 });
      for (let i = 0; i < 12; i++) await tick();
      return f.reports.at(-1);
    };
    assert.equal(await tab(), '표의 마지막 셀입니다.');
    let asked = 0;
    surface.setTableExtension(async () => {
      asked++;
      return false;
    });
    f.reports.length = 0;
    assert.equal(await tab(), '표의 마지막 셀입니다.');
    assert.equal(asked, 1);
    f.renderer.tableCellPlace = () => null;
    f.reports.length = 0;
    assert.equal(await tab(), '표의 마지막 셀입니다.');
    assert.equal(asked, 1, 'a missing cell address must not start an edit');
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
