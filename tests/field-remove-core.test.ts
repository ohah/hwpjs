import assert from 'node:assert/strict';
import test from 'node:test';
import {
  captureFieldRemovePayload,
  fieldPlaceSelection,
  fieldRemoveMessage,
  getFieldRemoveAvailability,
  selectsMemo,
  selectsPageArea,
  type RemoveFieldPayload,
} from '../packages/core/src/commands/field-remove.ts';

type State = Parameters<typeof fieldRemoveMessage>[1];
const token = {
  editorId: 'e',
  documentId: 'd',
  generation: 1,
  operationRevision: 2,
  viewRevision: 3,
};
const memoOwner = 'section:0:memo:6:list:9';

function setup(format: 'hwpx' | 'hwp5', owner = memoOwner) {
  const reference = { kind: 'original' };
  const state = {
    ...token,
    status: 'ready',
    stateVersion: 4,
    nativeHistoryRevision: 0,
    nativeHistoryStats: { protocolVersion: 2 },
    content: {
      format,
      fieldRemovalAvailable: true,
      paragraphs: [
        {
          section: 0,
          paragraph: 1,
          text: format === 'hwp5' ? '\ufffc«링크»' : '링크',
          editable: true,
          selectionOwner: owner,
          ...(format === 'hwp5' && {
            currentReference: reference,
            sourceOffsets: [
              { at: 0, source: 0 },
              { at: 1, source: 8 },
              { at: 2, source: 16 },
              { at: 5, source: 26 },
            ],
          }),
        },
      ],
    },
  } as unknown as State;
  const at = format === 'hwp5' ? 3 : 1;
  const target = {
    ...token,
    coordinateSpace: 'display',
    format,
    owner,
    section: 0,
    paragraph: 1,
    startUnit: at,
    endUnit: at,
    affinity: 'forward',
  } as RemoveFieldPayload['target'];
  return { state, target, reference };
}

test('a memo goes by its own paragraph and a link by a place in its text', () => {
  const hwpx = setup('hwpx');
  assert.deepEqual(
    fieldRemoveMessage({ kind: 'memo', target: hwpx.target, selectionVersion: 4 }, hwpx.state),
    {
      kind: 'remove-field',
      request: { kind: 'memo', section: 0, paragraph: 1, start: 1, end: 1 },
    },
  );
  const hwp5 = setup('hwp5', 'section:0:body');
  assert.deepEqual(
    fieldRemoveMessage({ kind: 'hyperlink', target: hwp5.target, selectionVersion: 4 }, hwp5.state),
    {
      kind: 'remove-field',
      // The two marks in front of this place take eight units each.
      request: { kind: 'hyperlink', reference: hwp5.reference, start: 17 },
    },
  );
});

test('a header or a footer goes by a caret in its own text', () => {
  for (const [owner, there] of [
    ['section:0:header:6:list:9', true],
    ['section:2:footer:6:list:9', true],
    ['section:0:footnote:6:list:9', false],
    [memoOwner, false],
  ] as const) {
    const { state, target } = setup('hwpx', owner);
    assert.equal(selectsPageArea(target), there);
    const message = () =>
      fieldRemoveMessage({ kind: 'page-area', target, selectionVersion: 4 }, state);
    if (there)
      assert.deepEqual(message().request, {
        kind: 'page-area',
        section: 0,
        paragraph: 1,
        start: 1,
        end: 1,
      });
    else assert.throws(message, /UnsupportedFieldRemovalOwner/);
  }
});

test('the caret of the reply is counted as the page counts', () => {
  const place = { section: 0, paragraph: 1, unit: 8 };
  assert.deepEqual(fieldPlaceSelection(place, setup('hwp5').state), {
    section: 0,
    paragraph: 1,
    startUnit: 1,
  });
  assert.equal(fieldPlaceSelection({ ...place, unit: 2 }, setup('hwpx').state).startUnit, 2);
});

test('a memo command needs a caret in a memo, and every command a fresh selection', () => {
  const { state, target } = setup('hwpx');
  const payload = { kind: 'memo', target, selectionVersion: 4 } as const;
  assert.equal(selectsMemo(target), true);
  assert.equal(selectsMemo(setup('hwpx', 'section:0:body').target), false);
  assert.throws(
    () => fieldRemoveMessage({ ...payload, kind: 'hyperlink' }, state),
    /UnsupportedFieldRemovalOwner/,
  );
  assert.throws(
    () => fieldRemoveMessage({ ...payload, selectionVersion: 3 }, state),
    /StaleFieldRemovalSelection/,
  );
  assert.deepEqual(captureFieldRemovePayload(payload), payload);
  for (const bad of [
    { ...payload, kind: 'bookmark' },
    { ...payload, selectionVersion: -1 },
    { ...payload, more: 1 },
  ])
    assert.throws(() => captureFieldRemovePayload(bad));
  const reason = (change: object, content: object = {}) =>
    getFieldRemoveAvailability({
      ...state,
      ...change,
      content: { ...(state.content as object), ...content },
    } as State).reason;
  assert.equal(reason({}), undefined);
  assert.equal(reason({ status: 'busy' }), 'EditorNotReady');
  assert.equal(reason({}, { readOnly: true }), 'ReadOnlyDocument');
  assert.equal(reason({}, { fieldRemovalAvailable: false }), 'FieldRemovalUnavailable');
  assert.equal(reason({}, { limited: true }), 'FieldRemovalRequiresFullDocument');
  assert.equal(reason({ nativeHistoryStats: { protocolVersion: 1 } }), 'HistoryV2Required');
});
