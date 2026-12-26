import assert from 'node:assert/strict';
import test from 'node:test';
import { cellBlockAvailability, closesCellBlock } from '../apps/demo/src/cell-block-commands.ts';
import { takeInputMethodKey } from '../apps/demo/src/input-method-key.ts';
import { mountCellBlockShortcuts } from '../apps/demo/src/cell-block-shortcut.ts';
import { createGeneratedTableGridTool } from '../apps/demo/src/generated-table-grid-tool.ts';
import { cellSelectors } from '../web/preview/cell-block-text.mjs';

test('formats go to the letters of chosen cells, or to their paragraphs when they are empty', () => {
  const content = {
    format: 'hwpx',
    paragraphs: [
      { section: 0, paragraph: 3, text: '가나' },
      { section: 0, paragraph: 4, text: '' },
    ],
  };
  const ranges = [
    { section: 0, paragraph: 3, startUnit: 0, endUnit: 2 },
    { section: 0, paragraph: 4, startUnit: 0, endUnit: 0 },
  ];
  assert.deepEqual(cellSelectors(content, ranges, true), [
    {
      kind: 'original-paragraph',
      section: 0,
      paragraph: 3,
      ranges: [{ startUnit: 0, endUnit: 2 }],
    },
  ]);
  assert.deepEqual(
    cellSelectors(content, ranges, false).map((row) => [row.paragraph, 'ranges' in row]),
    [
      [3, false],
      [4, false],
    ],
  );
});

test('a cell block allows formats and rows, and an insertion gives the block up', () => {
  const reach = { row: 1, column: 1, rows: 3, columns: 4, rowSpan: 2, columnSpan: 2 };
  const host = { getCellBlockReach: () => ({ ...reach, end: null, cells: [] }) };
  const state = { status: 'ready', content: { sourceTableGridAvailable: true } };
  const off = { enabled: false, reason: '막힘' };
  assert.equal(
    cellBlockAvailability('character-properties', { enabled: true }, state, host).surfaceSelection,
    true,
  );
  assert.equal(cellBlockAvailability('paragraph-properties', off, state, host), off);
  assert.equal(cellBlockAvailability('generated-table-insert-row', off, state, host).enabled, true);
  assert.equal(cellBlockAvailability('find-next', { enabled: true }, state, host), null);
  assert.deepEqual(
    ['insert-image', 'insert-footnote', 'table-cell-appearance'].map(closesCellBlock),
    [true, true, false],
  );
});

const gridTool = (block) => {
  const calls = [],
    placed = [],
    said = [];
  const state = { editorId: 'e', documentId: 'd', generation: 1 };
  let removed = 0,
    caret = { section: 0, row: block.row, column: block.column };
  const tool = createGeneratedTableGridTool({
    port: {
      ready: () => true,
      capture: () => ({ state }),
      apply: (_lease, command, joined) => {
        calls.push([command, joined === true]);
        return Promise.resolve({ status: 'committed-with-snapshot' });
      },
      dispose() {},
    },
    caret: {
      capture: () => caret,
      place: (cell) => {
        placed.push([cell.row, cell.column]);
        caret = cell;
        return true;
      },
    },
    block: () => block,
    removeTable: async () => void removed++,
    onStatus: (text) => said.push(text),
    onPresentationChange() {},
    onError: (error) => {
      throw error;
    },
  });
  return { tool, calls, placed, said, removed: () => removed };
};

test('rows and columns change as many times as the block is long, and undo once', async () => {
  const block = { row: 1, column: 1, rows: 5, columns: 4, rowSpan: 2, columnSpan: 3 };
  const rows = gridTool(block);
  await rows.tool.executeBlock('generated-table-delete-row');
  assert.deepEqual(rows.calls, [
    ['generated-table-delete-row', false],
    ['generated-table-delete-row', true],
  ]);
  assert.deepEqual(rows.placed.slice(0, 2), [
    [1, 1],
    [1, 1],
  ]);
  const columns = gridTool(block);
  await columns.tool.executeBlock('generated-table-insert-column');
  assert.deepEqual(
    columns.calls.map(([, joined]) => joined),
    [false, true, true],
  );
  const whole = gridTool({ ...block, row: 0, rowSpan: 5 });
  await whole.tool.executeBlock('generated-table-delete-row');
  assert.deepEqual([whole.calls.length, whole.removed()], [0, 1]);
});

test('letter keys edit the table only while cells are chosen', () => {
  let press,
    chosen = true;
  const ran = [];
  const root = { addEventListener: (_type, run) => (press = run), removeEventListener() {} };
  mountCellBlockShortcuts({
    root,
    hasCellBlock: () => chosen,
    available: () => true,
    execute: (command) => void ran.push(command),
    onUnavailable() {},
    onError: assert.fail,
  });
  const key = (code, extra = {}) => {
    let taken = false;
    press({
      code,
      target: { matches: () => true },
      preventDefault: () => (taken = true),
      stopImmediatePropagation() {},
      ...extra,
    });
    return taken;
  };
  assert.deepEqual(
    ['KeyC', 'KeyL', 'KeyH', 'KeyW', 'KeyM', 'KeyS'].map((code) => key(code)),
    Array(6).fill(true),
  );
  assert.deepEqual(ran, [
    'table-cell-appearance',
    'table-cell-appearance',
    'table-cell-height-equal',
    'table-cell-width-equal',
    'table-cell-merge',
    'table-cell-split',
  ]);
  assert.equal(key('KeyC', { metaKey: true }), false);
  chosen = false;
  assert.equal(key('KeyM'), false);
});

test('a letter that the input method takes runs its command and leaves no text', async () => {
  const view = Object.assign(new EventTarget(), { setTimeout });
  const input = {
    value: '가나',
    selectionStart: 1,
    selectionEnd: 1,
    ownerDocument: { defaultView: view },
    setSelectionRange(start, end) {
      Object.assign(this, { selectionStart: start, selectionEnd: end });
    },
  };
  const ran = [];
  takeInputMethodKey({ target: input }, () => ran.push(input.value));
  let passed = 0;
  view.addEventListener('input', () => passed++);
  const send = (type) => {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, 'target', { value: input });
    view.dispatchEvent(event);
  };
  send('compositionstart');
  Object.assign(input, { value: '가ㅡ나', selectionStart: 2, selectionEnd: 2 });
  send('input');
  assert.deepEqual([input.value, input.selectionStart, passed, ran], ['가나', 1, 0, []]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(ran, ['가나']);
  // The next key writes again.
  view.dispatchEvent(new Event('keydown'));
  send('input');
  assert.equal(passed, 1);
});
