import assert from 'node:assert/strict';
import test from 'node:test';
import { REMOVE_FIELD_COMMAND } from '@hwpjs/core';
import { createFieldRemoveTool } from '../src/field-remove-tool.ts';
import { createHyperlinkTool } from '../src/hyperlink-tool.ts';
import { Document, all } from './fake-dom.mjs';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(owner: string, status = 'committed-with-snapshot') {
  const state = {
    status: 'ready',
    stateVersion: 7,
    nativeHistoryRevision: 0,
    nativeHistoryStats: { protocolVersion: 2 },
    selection: { owner },
    content: { format: 'hwpx', fieldRemovalAvailable: true },
  };
  const calls: any[] = [],
    statuses: string[] = [];
  const tool = createFieldRemoveTool({
    editor: {
      getEditorState: () => state,
      async dispatchCommand(command: any, payload: any) {
        calls.push({ command, payload });
        return { status };
      },
    } as any,
    onStatus: (text) => statuses.push(text),
    onClose() {},
  });
  return { tool, state, calls, statuses };
}

test('the memo that holds the caret can go', async () => {
  const h = setup('section:0:memo:6:list:9');
  assert.equal(h.tool.presentation().enabled, true);
  assert.equal(await h.tool.remove('memo'), true);
  assert.equal(h.calls[0].command, REMOVE_FIELD_COMMAND);
  assert.deepEqual(h.calls[0].payload, {
    kind: 'memo',
    target: h.state.selection,
    selectionVersion: 7,
  });
  assert.match(h.statuses.at(-1)!, /메모를 지웠습니다/);
});

test('without a memo the menu tells where to put the caret, and a refusal is told', async () => {
  const body = setup('section:0:body', 'rejected');
  assert.match(body.tool.presentation().reason!, /메모 안에 커서/);
  assert.equal(await body.tool.remove('hyperlink'), false);
  assert.match(body.statuses.at(-1)!, /지울 수 없습니다/);
});

test('the window of a link removes the link it was opened for', async () => {
  const document: any = new Document();
  const original = document.createElement.bind(document);
  document.createElement = (tag: string) => {
    const element = original(tag);
    if (tag === 'dialog')
      Object.assign(element, {
        showModal: () => (element.open = true),
        close: () => (element.open = false),
      });
    if (tag === 'input') element.select = () => {};
    return element;
  };
  const root: any = document.createElement('div');
  root.querySelector = () => all(root, (e: any) => e.tagName === 'DIALOG' && e.open)[0] ?? null;
  const token = {
    editorId: 'e',
    documentId: 'd',
    generation: 1,
    operationRevision: 2,
    viewRevision: 3,
  };
  const target = {
    ...token,
    affinity: 'forward',
    owner: 'section:0:body',
    coordinateSpace: 'display',
    format: 'hwpx',
    section: 0,
    paragraph: 0,
    startUnit: 0,
    endUnit: 2,
  };
  const link = {
    section: 0,
    paragraph: 0,
    beginNode: 3,
    endNode: 9,
    beginId: 1,
    url: 'https://a.example',
  };
  const state = {
    ...token,
    status: 'ready',
    stateVersion: 7,
    nativeHistoryRevision: 0,
    nativeHistoryStats: { protocolVersion: 2 },
    selection: target,
    content: {
      format: 'hwpx',
      paragraphs: [
        {
          section: 0,
          paragraph: 0,
          text: '링크',
          editable: true,
          selectionOwner: 'section:0:body',
        },
      ],
    },
  };
  const removed: unknown[] = [];
  const tool = createHyperlinkTool({
    root,
    state: () => state as any,
    commands: {
      option: () => ({ operation: 'retarget', target: link }) as any,
      async apply() {
        assert.fail('the address stays');
      },
      async remove(capture) {
        removed.push(capture);
      },
    },
    onStatus() {},
    onClose() {},
  });
  await tool.open();
  const button = all(
    root,
    (e: any) => e.textContent === '링크 지우기' && e.tagName === 'BUTTON',
  )[0];
  assert.ok(button, 'the window of an existing link has the button');
  button.dispatchEvent(new Event('click'));
  await flush();
  assert.equal(removed.length, 1);
  assert.equal(root.querySelector(), null);
});
