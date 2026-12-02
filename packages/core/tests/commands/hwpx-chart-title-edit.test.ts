import assert from 'node:assert/strict';
import test from 'node:test';
import { createHwpxChartTitleEditor } from '../../src/commands/hwpx-chart-title-edit.ts';
import { EditorState, type StateData } from '../../src/state/editor-state.ts';
import { surfaceOperation } from '../../src/commands/surface-protocol.ts';

function setup(title: string | null = '기존', presence = false) {
  const data: StateData = {
    editorId: 'editor',
    documentId: 'document',
    generation: 1,
    operationRevision: 1,
    viewRevision: 1,
    stateVersion: 1,
    status: 'ready',
    nativeHistoryRevision: 4,
    nativeHistoryStats: {
      protocolVersion: 2,
      requested: {},
      resolved: {},
      retainedBytes: null,
      metadataOwnedBytes: null,
      currentOwnedBytes: null,
      undoOwnedBytes: null,
      redoOwnedBytes: null,
      evictedCount: null,
    },
    content: { format: 'hwpx', chartTitleEditAvailable: true },
  };
  let state = new EditorState(data);
  const target = { section: 1, wrapper: 9 };
  const calls: unknown[] = [];
  const capture = {
    ...target,
    title,
    maxBytes: 8,
    ...(presence ? { titleCanChangePresence: true } : {}),
  };
  const response = {
    kind: 'hwpx-chart-title-capture',
    capture,
    key: '1',
    historyRevision: 4,
  };
  const editor = createHwpxChartTitleEditor({
    getEditorState: () => state,
    async readResource(message) {
      calls.push(message);
      return { ...response };
    },
    async requestExperimental(message) {
      calls.push(message);
      return {
        state,
        status: 'committed-with-snapshot',
        changed: true,
        context: { ...state.token, requestId: 2 },
      };
    },
  });
  return {
    editor,
    source: { state, target },
    calls,
    response,
    advance: () => {
      state = new EditorState({ ...data, viewRevision: 2 });
    },
  };
}

test('title edit binds to the chart and emits a one-shot exact mutation', async () => {
  const { editor, source, calls } = setup();
  assert.equal(surfaceOperation('hwpx-chart-title-capture'), 'read');
  assert.equal(surfaceOperation('hwpx-chart-title-release'), 'read');
  assert.equal(surfaceOperation('hwpx-chart-title-apply'), 'mutation');
  const capture = await editor.capture(source);
  assert.ok(capture);
  assert.deepEqual(capture, { title: '기존', maxBytes: 8 });
  assert.equal(editor.current({ ...capture }), false);
  for (const value of ['제목이', '\ud800']) {
    await assert.rejects(
      editor.apply(capture, { expected: '기존', value }),
      /InvalidChartTitleChange/,
    );
  }
  assert.equal(calls.length, 1);
  const change = { expected: '기존', value: '제목' };
  assert.equal((await editor.apply(capture, change)).status, 'committed-with-snapshot');
  assert.deepEqual(calls, [
    { kind: 'hwpx-chart-title-capture', target: source.target },
    { kind: 'hwpx-chart-title-apply', key: '1', change },
  ]);
  await assert.rejects(editor.apply(capture, change), /StaleChartTitle/);
});

test('title capture rejects mismatched physical owner and stale revision and releases explicitly', async () => {
  const { editor, source, calls, response, advance } = setup();
  response.capture.wrapper++;
  await assert.rejects(editor.capture(source), /InvalidChartTitleCapture/);
  response.capture.wrapper--;
  response.historyRevision++;
  await assert.rejects(editor.capture(source), /InvalidChartTitleCapture/);
  response.historyRevision--;
  const capture = await editor.capture(source);
  assert.ok(capture);
  await editor.release(capture);
  assert.deepEqual(calls.at(-1), { kind: 'hwpx-chart-title-release', key: '1' });
  assert.equal(editor.current(capture), false);
  const next = await editor.capture(source);
  assert.ok(next);
  advance();
  assert.equal(editor.current(next), false);
  assert.equal(await editor.capture(source), null);
});

test('Core requires explicit presence authority for a null title transition', async () => {
  const { editor, source, calls } = setup(null, true);
  const capture = await editor.capture(source);
  assert.ok(capture);
  assert.deepEqual(capture, { title: null, maxBytes: 8, titleCanChangePresence: true });
  await assert.rejects(
    editor.apply(capture, { expected: null, value: 'a\nb' }),
    /InvalidChartCreateTitle/,
  );
  const change = { expected: null, value: '제목' };
  assert.equal((await editor.apply(capture, change)).status, 'committed-with-snapshot');
  assert.deepEqual(calls.at(-1), { kind: 'hwpx-chart-title-apply', key: '1', change });
  const invalid = setup(null);
  await assert.rejects(invalid.editor.capture(invalid.source), /InvalidChartTitleCapture/);
});
