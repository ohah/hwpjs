import assert from 'node:assert/strict';
import { test } from 'node:test';
import { controlInsertMessage } from '../src/commands/control-insert.ts';
import type { ControlInsertOptions } from '../src/commands/control-insert-dto.ts';

const token = {
  editorId: 'e',
  documentId: 'd',
  generation: 1,
  operationRevision: 2,
  viewRevision: 3,
};
const memo: ControlInsertOptions = { kind: 'memo', memo: { length: 2 } };
const click: ControlInsertOptions = { kind: 'click-field', clickField: { guide: '이름' } };
const line: ControlInsertOptions = { kind: 'line', box: { width: 9, height: 9, inLine: true } };

/** The message of one HWPX insertion at unit 1 of a paragraph with this owner. */
function message(options: ControlInsertOptions, row: Record<string, unknown>, expected = 'abc') {
  const state = {
    ...token,
    token,
    status: 'ready',
    stateVersion: 4,
    nativeHistoryRevision: 5,
    nativeHistoryStats: { protocolVersion: 2 },
    content: {
      format: 'hwpx',
      inlineObjectPlacementVersion: 1,
      controlInsertionAvailable: true,
      paragraphs: [{ section: 0, paragraph: 1, text: 'abc', editable: true, ...row }],
    },
  };
  const target = {
    ...token,
    coordinateSpace: 'inline-object',
    format: 'hwpx',
    address: {
      section: 0,
      paragraph: 2,
      unit: 1,
      expected_text: expected,
      affinity: 'forward',
      owner: { kind: 'body', binding: { session: 's1', revision: 5, serial: '0' } },
    },
  };
  const { request } = controlInsertMessage(
    { target, selectionVersion: 4, options } as any,
    state as any,
  );
  return (request as any).target;
}

test('fields stand in notes, headers and text boxes, and drawings do not', () => {
  for (const row of [
    { selectionOwner: 'section:0:body' },
    { selectionOwner: 'section:0:header:3:list:4' },
    { selectionOwner: 'section:0:footnote:3:list:4' },
    { selectionOwner: null, drawingText: { drawingNode: 3, listNode: 4 } },
  ]) {
    for (const options of [memo, click]) assert.equal(message(options, row).unit, 1);
    if (row.selectionOwner === 'section:0:body') assert.equal(message(line, row).unit, 1);
    else assert.throws(() => message(line, row), /InvalidInlineObjectOwner/);
  }
  for (const row of [{ selectionOwner: null }, { selectionOwner: 'section:0:memo:3:list:4' }])
    assert.throws(() => message(memo, row), /InvalidInlineObjectOwner/);
});

test('the number of a note counts in the text of the engine only', () => {
  const row = { selectionOwner: 'section:0:footnote:3:list:4', automaticNumberPrefixes: [{}] };
  assert.equal(message(click, row, '\ufffcabc').unit, 2);
  // Beside a field the page shows it in the text as well.
  assert.equal(message(click, { ...row, text: '\ufffcabc' }, '\ufffcabc').unit, 1);
  assert.throws(() => message(click, row, 'xabc'), /InlineObjectTextMismatch/);
});
