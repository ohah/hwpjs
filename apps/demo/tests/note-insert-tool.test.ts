import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoteInsertTool, newNote } from '../src/note-insert-tool.ts';
function setup({ available = true } = {}) {
  let state: any = {
    status: 'ready',
    stateVersion: 1,
    nativeHistoryRevision: 0,
    nativeHistoryStats: { protocolVersion: 2 },
    content: {
      format: 'hwpx',
      inlineObjectPlacementVersion: 1,
      noteCreationAvailable: available,
      tableCreationResources: { paragraph: [7], character: [3], style: [11] },
      noteShapes: {
        sections: 2,
        notes: [
          { section_ordinal: 0, kind: 'foot' },
          { section_ordinal: 1, kind: 'end' },
        ],
      },
    },
  };
  const originalState = state;
  const target = { NativeOwner: 'exact' };
  const calls: any[] = [];
  const statuses: string[] = [];
  let captures = 0;
  const h = {
    calls,
    statuses,
    target,
    get captures() {
      return captures;
    },
    stale() {
      state = { ...state };
    },
    tool: createNoteInsertTool({
      editor: {
        getEditorState: () => state,
        async getInlineObjectInsertTarget() {
          captures++;
          return target;
        },
        async dispatchCommand(command: any, payload: any) {
          calls.push({ command, payload });
          return { status: 'committed-with-snapshot' };
        },
      } as any,
      captureCaret: () =>
        ({
          state: originalState,
          selector: { section: 0, paragraph: 1 },
          unit: 1,
          expected_text: 'abc',
          current: () => state === originalState,
        }) as any,
      onStatus: (t) => statuses.push(t),
      onClose() {},
      onPresentationChange() {},
    }),
  };
  return h;
}
for (const kind of ['foot', 'end'] as const)
  test(
    'demo ' + kind + ' note goes in at once, with a policy only where one is missing',
    async () => {
      const h = setup();
      assert.deepEqual(h.tool.presentation(), { enabled: true, surfaceSelection: true });
      assert.equal(h.captures, 0);
      // The second press comes while the first note is still being written.
      await Promise.all([h.tool.insert(kind), h.tool.insert(kind)]);
      assert.equal(h.calls.length, 1);
      const p = h.calls[0].payload;
      assert.equal(p.target, h.target);
      assert.equal(p.options.body, ' ');
      assert.deepEqual(p.options.resources, { paragraph: 7, character: 3, style: 11 });
      assert.deepEqual(
        p.options.initial_policies.map((v: any) => [v.section, v.shape.place, v.shape.line_length]),
        [kind === 'foot' ? [1, 'EACH_COLUMN', -1] : [0, 'END_OF_DOCUMENT', -1]],
      );
      assert.match(h.statuses.at(-1)!, /넣었습니다/);
      h.tool.dispose();
    },
  );
test('the new HWP5 note is found among the notes that were there', () => {
  const row = (paragraph: number, text: string, note = 0) => ({
    section: 0,
    paragraph,
    text,
    ...(note && { selectionOwner: `section:0:footnote:${note}:list:${note + 1}` }),
  });
  const before = [row(0, '가\ufffc나'), row(1, '\ufffc 앞 각주', 4), row(2, '끝')];
  const after = [
    row(0, '가\ufffc\ufffc나'),
    row(1, '\ufffc 앞 각주', 4),
    row(2, '\ufffc ', 9),
    row(3, '끝'),
  ];
  assert.equal(newNote(before, after, 0), after[2]);
  assert.equal(newNote(before, before, 0), undefined);
});
test('demo stale note caret cannot stand in for the document selection', async () => {
  const h = setup();
  h.stale();
  assert.equal(h.tool.presentation().enabled, false);
  await h.tool.insert('foot');
  assert.equal(h.captures, 0);
  assert.equal(h.calls.length, 0);
  h.tool.dispose();
});
test('demo unsupported capability never queries a target', async () => {
  const h = setup({ available: false });
  assert.equal(h.tool.presentation().enabled, false);
  await h.tool.insert('end');
  assert.equal(h.captures, 0);
  assert.equal(h.calls.length, 0);
  h.tool.dispose();
});
