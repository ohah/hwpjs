import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { holdsInput, waitsForInput } from '../src/command-support.ts';
// Execute the exact controller function, without mounting the controller/browser.
// Dependencies below are controlled callbacks, not a Native or GUI test.
const filename =
  process.env.HWPJS_ROUTE_PREIMAGE ?? new URL('../src/demo-controller.ts', import.meta.url);
const source = await readFile(filename, 'utf8');
const start = source.indexOf('  async function runAction('),
  end = source.indexOf('\n  const shell = createDemoShell', start);
assert(start >= 0 && end > start);
const functionSource = stripTypeScriptTypes(source.slice(start, end));
function route(log, historyHost = true, typing = {}) {
  const deps = {
    closed: false,
    holdsInput,
    cellBlockFormats: [],
    waitsForInput,
    presentation: () => ({ actions: new Proxy({}, { get: () => ({ enabled: true }) }) }),
    note: () => {},
    generatedTableGrid: { handles: () => false },
    blockInsertionCommands: new Set(),
    cellBlockDialogs: [],
    selectedBlockEnd: () => null,
    closeBlockFor: async () => null,
    shapeCopy: {
      action: async (command) => {
        log.push('shape:' + command);
        return command === 'format-copy';
      },
    },
    textColor: {
      action: (command) => {
        if (command === 'text-color') {
          log.push('text-color');
          return true;
        }
        return false;
      },
    },
    pageSettingsTool: { open: () => log.push('page-settings') },
    noteDelete: { remove: async () => log.push('delete-note') },
    paragraphShape: { action: () => false },
    isMarginCommand: () => false,
    isObjectArrangeCommand: () => false,
    isExtendedEditCommand: () => false,
    isParagraphNumberCommand: () => false,
    characterQuick: { handles: () => false },
    formatDialogs: { action: () => false },
    viewOptions: { action: () => false },
    host: historyHost
      ? {
          requestHistory: (command) => {
            log.push('host:' + command);
            return true;
          },
          ...typing,
        }
      : {},
    editor: {
      undo: () => {
        log.push('core:undo');
        return Promise.resolve({});
      },
    },
  };
  return new Function(...Object.keys(deps), functionSource + '\nreturn runAction;')(
    ...Object.values(deps),
  );
}
test('exact controller routing: a command that moves the caret holds what is typed until it ends', async () => {
  const log = [],
    holds = [];
  let turn;
  const run = route(log, true, {
    commitComposition: () => log.push('commit'),
    whenInputSettled: (next, hold = false) => {
      holds.push(hold);
      turn = next;
      return true;
    },
  });
  let ended = false;
  const outcome = run({ command: 'delete-note' }).then(() => (ended = true));
  await Promise.resolve();
  assert.deepEqual([holds, ended], [[true], false]);
  await turn();
  await outcome;
  assert.deepEqual(log, ['commit', 'delete-note']);
  await run({ command: 'text-color' });
  assert.deepEqual(holds, [true, false]);
});
for (const command of ['text-color', 'page-settings', 'undo', 'redo'])
  test(
    'exact controller routing: ' +
      command +
      ' enters existing callback synchronously without ShapeCopy await',
    async () => {
      const log = [],
        run = route(log);
      const pending = run({ command });
      assert.deepEqual(log, [['undo', 'redo'].includes(command) ? 'host:' + command : command]);
      queueMicrotask(() => log.push('microtask'));
      await pending;
      assert.equal(log[0], ['undo', 'redo'].includes(command) ? 'host:' + command : command);
      assert(!log.some((s) => s.startsWith('shape:')));
    },
  );
test('exact controller routing: a command behind text being saved runs in its turn, history does not wait', async () => {
  const log = [];
  let turn;
  const run = route(log, true, {
    commitComposition: () => log.push('commit'),
    whenInputSettled: (next) => {
      turn = next;
      return true;
    },
  });
  await run({ command: 'text-color' });
  assert.deepEqual(log, ['commit']);
  await turn();
  assert.deepEqual(log, ['commit', 'text-color']);
  await run({ command: 'undo' });
  assert.deepEqual(log, ['commit', 'text-color', 'host:undo']);
});
test('exact controller routing: direct Core undo call starts before existing undo promise await', async () => {
  const log = [],
    run = route(log, false);
  const pending = run({ command: 'undo' });
  assert.deepEqual(log, ['core:undo']);
  await pending;
});
test('exact controller routing: format-copy enters ShapeCopy once and keeps awaited completion', async () => {
  const log = [],
    run = route(log);
  await run({ command: 'format-copy' });
  assert.deepEqual(log, ['shape:format-copy']);
});
