import assert from 'node:assert/strict';
import test from 'node:test';
import { INSERT_CONTROL_COMMAND } from '@hwpjs/core';
import { createControlInsertTool } from '../src/control-insert-tool.ts';
import { Document, all } from './fake-dom.mjs';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const place = { section: 0, paragraph: 4, unit: 2 };
const box = { width: 9000, height: 5000, x: 100, y: 200 };

function setup({ area = null as any, available = true, status = 'committed-with-snapshot' } = {}) {
  const doc = new Document();
  const original = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => {
    const e = original(tag);
    if (tag === 'dialog')
      Object.assign(e, { showModal: () => (e.open = true), close: () => (e.open = false) });
    return e;
  };
  (doc as any).createElementNS = (_: string, tag: string) => doc.createElement(tag);
  const root: any = doc.createElement('div');
  root.querySelector = () => all(root, (e: any) => e.tagName === 'DIALOG' && e.open)[0] ?? null;
  const state = {
    status: 'ready',
    stateVersion: 7,
    nativeHistoryRevision: 0,
    nativeHistoryStats: { protocolVersion: 2 },
    content: {
      format: 'hwpx',
      inlineObjectPlacementVersion: 1,
      controlInsertionAvailable: available,
    },
  };
  const calls: any[] = [],
    targets: any[] = [],
    statuses: string[] = [],
    selected: any[] = [];
  let finish: any = null;
  const editor: any = {
    getEditorState: () => state,
    async getInlineObjectInsertTarget(...values: any[]) {
      targets.push(values);
      return { target: targets.length };
    },
    async dispatchCommand(command: any, payload: any) {
      calls.push({ command, payload });
      return { status };
    },
  };
  const host: any = {
    startDrawing(kind: string, done: any) {
      finish = (end: any) =>
        done(end.kind === 'drawn' ? { ...end, shape: { kind, ...end.shape } } : end);
      return true;
    },
    cancelDrawing() {},
    async selectDrawnShape(shape: any) {
      selected.push(shape);
      return true;
    },
    getPageArea: () => area,
  };
  const tool = createControlInsertTool({
    root,
    editor,
    host: () => host,
    captureCaret: () =>
      ({ selector: { section: 0, paragraph: 3 }, unit: 5, current: () => true }) as any,
    onStatus: (text) => statuses.push(text),
    onClose() {},
    onPresentationChange() {},
  });
  return {
    tool,
    state,
    calls,
    targets,
    statuses,
    selected,
    /** Choose a shape in the window, then end the gesture on the page. */
    async draw(kind: string, end: any) {
      tool.openShapes();
      all(root, (e: any) => e.tagName === 'BUTTON' && e.dataset?.shape === kind)[0].onclick();
      finish(end);
      await flush();
    },
  };
}

test('a header goes to the page place that the surface found', async () => {
  const size = { width: 42520, height: 4252 };
  const h = setup({ area: { area: size, shown: null, anchor: place } });
  assert.equal(h.tool.presentation('header').enabled, true);
  await h.tool.openPageArea('header');
  assert.deepEqual(h.targets, [[{ section: 0, paragraph: 5 }, 2]]);
  assert.equal(h.calls[0].command, INSERT_CONTROL_COMMAND);
  assert.deepEqual(h.calls[0].payload, {
    target: { target: 1 },
    selectionVersion: 7,
    options: { kind: 'header', area: size },
  });
  assert.match(h.statuses.at(-1)!, /머리말을 넣었습니다/);
});

test('a page without room or text tells why the buttons are off', () => {
  assert.match(setup().tool.presentation('footer').reason!, /영역이 없습니다/);
  const area = { width: 1, height: 1 };
  const bare = setup({ area: { area, shown: null, anchor: null } });
  assert.match(bare.tool.presentation('footer').reason!, /본문 문단이 이 쪽에 없습니다/);
  assert.equal(bare.tool.presentation('shape').enabled, true);
  assert.equal(setup({ available: false }).tool.presentation('shape').enabled, false);
});

test('a drawn shape is selected, and a text box takes the caret instead', async () => {
  const h = setup();
  await h.draw('ellipse', { kind: 'drawn', shape: { page: 0, box, place } });
  assert.deepEqual(h.calls[0].payload.options, { kind: 'ellipse', box });
  assert.equal(h.selected.length, 1);
  await h.draw('textbox', { kind: 'drawn', shape: { page: 0, box, place } });
  assert.deepEqual(h.calls[1].payload.options, { kind: 'textbox', box });
  assert.equal(h.selected.length, 1);
});

test('a memo is about the selected text, or about the word at the caret', async () => {
  const h = setup();
  const paragraphs = [{ section: 0, paragraph: 3, text: '첫째 둘째 셋째' }];
  const at = (startUnit: number, endUnit: number) => {
    Object.assign(h.state, { selection: { section: 0, paragraph: 3, startUnit, endUnit } });
    return h.tool.insertMemo();
  };
  Object.assign(h.state.content, { paragraphs });
  assert.equal(h.tool.presentation('memo').enabled, true);
  await at(1, 5);
  await at(4, 4);
  assert.deepEqual(h.targets, [
    [{ section: 0, paragraph: 4 }, 1],
    [{ section: 0, paragraph: 4 }, 3],
  ]);
  assert.deepEqual(
    h.calls.map(({ payload }) => payload.options),
    [4, 2].map((length) => ({ kind: 'memo', memo: { length, author: '사용자' } })),
  );
  assert.match(h.statuses.at(-1)!, /메모를 넣었습니다/);
  paragraphs[0].text = '';
  await at(0, 0);
  assert.equal(h.calls.length, 2);
  assert.match(h.statuses.at(-1)!, /글을 먼저 고르세요/);
});

test('Enter puts the shape into the text line at the caret', async () => {
  const h = setup();
  await h.draw('line', { kind: 'caret' });
  assert.deepEqual(h.targets, [[{ section: 0, paragraph: 3 }, 5, { affinity: 'forward' }]]);
  assert.equal(h.calls[0].payload.options.box.inLine, true);
  assert.match(h.statuses.at(-1)!, /커서 자리에 넣었습니다/);
  await h.draw('line', { kind: 'cancelled' });
  assert.equal(h.calls.length, 1);
  const refused = setup({ status: 'rejected' });
  await refused.draw('line', { kind: 'caret' });
  assert.match(refused.statuses.at(-1)!, /넣을 수 없습니다/);
});
