import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../src/editor/create-editor.ts';
import { createParagraphSelection } from '../../src/state/paragraph-selection.ts';
import {
  DELETE_HWP5_TABLE_COMMAND,
  DELETE_ORIGINAL_TABLE_COMMAND,
} from '../../src/commands/hwp5-table-delete.ts';
import type { OriginalCellSelectionTarget } from '../../src/commands/original-cell-vertical-alignment.ts';
import type { RuntimeMessage, RuntimeRequestContext, RuntimeReply } from '../../src/contracts.ts';
import { bindRuntimeAdmission } from '../../src/internal/runtime-admission.ts';
import { surfaceOperation } from '../../src/commands/surface-protocol.ts';

const kind = 'hwp5-table-delete';
const genericKind = 'original-table-delete';
const owner = { section: 0, paragraph: 0, tableNode: 42, listNode: 9 };

async function setup(
  options: {
    format?: 'hwp5' | 'hwpx';
    generic?: boolean;
    outcome?: 'applied' | 'unapplied' | 'unknown';
    reject?: boolean;
    mismatchedReply?: boolean;
    deleteAvailable?: boolean;
    unqualified?: boolean;
    poison?: boolean;
    invalidateAtAdmission?: boolean;
    pendingCommit?: 'blocked' | 'changed';
  } = {},
) {
  const format = options.format ?? 'hwp5';
  const deletionKind = options.generic ? genericKind : kind;
  let deleted = false;
  let open = true;
  let live = true;
  let commits = 0;
  const calls: RuntimeMessage[] = [];
  const content = () => ({
    format,
    limited: false,
    hwp5TableDeletionAvailable: format === 'hwp5' && options.deleteAvailable !== false,
    ...(options.generic && { originalTableDeletionAvailable: options.deleteAvailable !== false }),
    paragraphs: deleted
      ? []
      : [
          {
            section: owner.section,
            paragraph: owner.paragraph,
            editable: true,
            text: 'cell',
            sourceOffsets: [0, 1, 2, 3, 4],
            tableCell: { tableNode: owner.tableNode, listNode: owner.listNode },
          },
        ],
    tables: deleted
      ? []
      : [
          {
            section: owner.section,
            tableNode: owner.tableNode,
            cells: [{ listNode: owner.listNode, paragraphs: [owner.paragraph] }],
          },
        ],
  });
  const runtime = {
    async request(message: RuntimeMessage, context: RuntimeRequestContext): Promise<RuntimeReply> {
      calls.push(message);
      const isDelete = message.kind === deletionKind;
      const application = isDelete ? (options.outcome ?? 'applied') : 'unapplied';
      if (isDelete && application === 'applied') deleted = true;
      const error =
        isDelete && (options.reject || application === 'unknown') ? 'NativeFailure' : undefined;
      return {
        kind: isDelete && options.mismatchedReply ? 'wrong' : message.kind,
        ...(isDelete && application !== 'applied' ? {} : { content: content() }),
        error,
        historyStats: {
          protocolVersion: 2,
          requested: {},
          resolved: {},
          retainedBytes: null,
          metadataOwnedBytes: null,
          currentOwnedBytes: null,
          undoOwnedBytes: null,
          redoOwnedBytes: null,
          evictedCount: null,
          poisoned: isDelete ? application === 'unknown' : options.poison === true,
        },
        historyRevision: deleted ? 8 : 7,
        meta: { context, application, changed: application === 'applied' },
      };
    },
    dispose() {
      open = false;
    },
  };
  if (!options.unqualified)
    bindRuntimeAdmission(
      runtime,
      (message, context, admit) => {
        if (options.invalidateAtAdmission && message.kind === deletionKind) live = false;
        admit();
        return runtime.request(message, context);
      },
      (operation) => open && operation !== 'original-cell-insets-query',
    );
  const editor = createEditor({ runtimeFactory: () => runtime });
  await editor.load(new Uint8Array([1]), { format, editable: true });
  await editor.setSelection(
    createParagraphSelection(editor.getEditorState(), {
      section: owner.section,
      paragraph: owner.paragraph,
      startUnit: 0,
    }),
  );
  const surface = editor.acquireInputSurface({
    commitComposition() {
      commits++;
      if (options.pendingCommit === 'changed') {
        live = false;
        return 'committed' as const;
      }
      return options.pendingCommit === 'blocked' ? ('blocked' as const) : ('unchanged' as const);
    },
    cancelComposition() {},
  });
  return {
    editor,
    surface,
    capture: () => surface.captureOriginalCellProperties!(owner, () => live),
    writes: () => calls.filter((message) => message.kind === deletionKind),
    commits: () => commits,
    async dispose() {
      surface.release();
      await editor.dispose();
    },
  };
}

test('selected original HWP5 cell authorizes the exact table once, even without cell-insets support', async (t) => {
  const e = await setup();
  t.after(() => e.dispose());
  const selection = e.capture();
  assert.ok(selection);
  const result = await e.editor.dispatchCommand(DELETE_HWP5_TABLE_COMMAND, { selection });
  assert.equal(result.status, 'committed-with-snapshot');
  assert.equal(e.editor.getEditorState().nativeHistoryRevision, 8);
  assert.deepEqual(e.writes(), [{ kind, section: 0, tableNode: 42 }]);
  assert.deepEqual((e.editor.getEditorState().content as { tables: unknown[] }).tables, []);
  assert.equal(
    (await e.editor.dispatchCommand(DELETE_HWP5_TABLE_COMMAND, { selection })).status,
    'rejected-unapplied',
  );
  assert.equal(e.writes().length, 1);
});

test('legacy message routes and foreign opaque selections cannot delete a table', async (t) => {
  const e = await setup();
  t.after(() => e.dispose());
  const clone = { ...e.capture() } as OriginalCellSelectionTarget;
  const message = { kind, section: 0, tableNode: 42 };
  const token = e.editor.getEditorState().token;
  assert.equal(surfaceOperation(kind), 'mutation');
  const result = await e.editor.dispatchCommand(DELETE_HWP5_TABLE_COMMAND, { selection: clone });
  assert.equal(result.status, 'rejected-unapplied');
  await assert.rejects(
    async () => e.editor.requestExperimental(message, { token, mutation: true }),
    /UseTypedEditorOperation/,
  );
  await assert.rejects(
    async () => e.editor.readResource(message, { token }),
    /UseTypedEditorOperation/,
  );
  await assert.rejects(
    async () => e.surface.request(message, { token, coordinates: 'legacy-native' }),
    /UseTypedEditorOperation/,
  );
  assert.equal(e.writes().length, 0);
  assert.equal(e.commits(), 0);
});

for (const scenario of [
  { options: { outcome: 'unapplied' } as const, status: 'known-no-op', revision: 7 },
  {
    options: { outcome: 'unapplied', reject: true } as const,
    status: 'rejected-unapplied',
    revision: 7,
  },
  { options: { outcome: 'unknown' } as const, status: 'committed-refresh-required', revision: 7 },
  { options: { mismatchedReply: true }, status: 'committed-refresh-required' },
  {
    options: { invalidateAtAdmission: true },
    status: 'rejected-unapplied',
    revision: 7,
    writes: 0,
  },
  {
    options: { pendingCommit: 'changed' } as const,
    status: 'rejected-unapplied',
    revision: 7,
    writes: 0,
  },
]) {
  test(`delete lifecycle preserves ${JSON.stringify(scenario.options)}`, async (t) => {
    const e = await setup(scenario.options);
    t.after(() => e.dispose());
    const selection = e.capture();
    assert.ok(selection);
    const result = await e.editor.dispatchCommand(DELETE_HWP5_TABLE_COMMAND, { selection });
    assert.equal(result.status, scenario.status);
    assert.equal(e.writes().length, scenario.writes ?? 1);
    if (scenario.revision !== undefined)
      assert.equal(e.editor.getEditorState().nativeHistoryRevision, scenario.revision);
  });
}

for (const options of [
  { format: 'hwpx' } as const,
  { deleteAvailable: false },
  { unqualified: true },
]) {
  test(`delete capture remains closed for ${JSON.stringify(options)}`, async (t) => {
    const e = await setup(options);
    t.after(() => e.dispose());
    assert.equal(e.capture(), null);
    assert.equal(e.writes().length, 0);
  });
}

for (const format of ['hwp5', 'hwpx'] as const) {
  test(`${format} generic deletion publishes the exact selected table owner and revision`, async (t) => {
    const e = await setup({ format, generic: true });
    t.after(() => e.dispose());
    const selection = e.capture();
    assert.ok(selection);
    if (format === 'hwpx') {
      const legacy = await e.editor.dispatchCommand(DELETE_HWP5_TABLE_COMMAND, { selection });
      assert.equal(legacy.status, 'rejected-unapplied');
      assert.match(legacy.error ?? '', /Hwp5TableDeletionUnavailable/);
      assert.equal(e.writes().length, 0);
    }
    const result = await e.editor.dispatchCommand(DELETE_ORIGINAL_TABLE_COMMAND, { selection });
    assert.equal(result.status, 'committed-with-snapshot');
    assert.equal(e.editor.getEditorState().nativeHistoryRevision, 8);
    assert.deepEqual(e.writes(), [{ kind: genericKind, section: 0, tableNode: 42 }]);
    assert.deepEqual((e.editor.getEditorState().content as { tables: unknown[] }).tables, []);
    const stale = await e.editor.dispatchCommand(DELETE_ORIGINAL_TABLE_COMMAND, { selection });
    assert.equal(stale.status, 'rejected-unapplied');
    assert.equal(e.writes().length, 1);
  });
}

test('generic wire is private on all Core entry points', async (t) => {
  const e = await setup({ format: 'hwpx', generic: true });
  t.after(() => e.dispose());
  const message = { kind: genericKind, section: 0, tableNode: 42 };
  const token = e.editor.getEditorState().token;
  assert.equal(surfaceOperation(genericKind), 'mutation');
  await assert.rejects(
    async () => e.editor.requestExperimental(message, { token, mutation: true }),
    /UseTypedEditorOperation/,
  );
  await assert.rejects(
    async () => e.editor.readResource(message, { token }),
    /UseTypedEditorOperation/,
  );
  await assert.rejects(
    async () => e.surface.request(message, { token, coordinates: 'legacy-native' }),
    /UseTypedEditorOperation/,
  );
  assert.equal(e.writes().length, 0);
});

for (const scenario of [
  { options: { outcome: 'unapplied' } as const, status: 'known-no-op', revision: 7 },
  {
    options: { outcome: 'unapplied', reject: true } as const,
    status: 'rejected-unapplied',
    revision: 7,
  },
  { options: { outcome: 'unknown' } as const, status: 'committed-refresh-required', revision: 7 },
  { options: { mismatchedReply: true }, status: 'committed-refresh-required' },
  {
    options: { invalidateAtAdmission: true },
    status: 'rejected-unapplied',
    revision: 7,
    writes: 0,
  },
  {
    options: { pendingCommit: 'changed' } as const,
    status: 'rejected-unapplied',
    revision: 7,
    writes: 0,
  },
]) {
  test(`HWPX deletion preserves lifecycle ${JSON.stringify(scenario.options)}`, async (t) => {
    const e = await setup({ format: 'hwpx', generic: true, ...scenario.options });
    t.after(() => e.dispose());
    const selection = e.capture();
    assert.ok(selection);
    const result = await e.editor.dispatchCommand(DELETE_ORIGINAL_TABLE_COMMAND, { selection });
    assert.equal(result.status, scenario.status);
    assert.equal(e.writes().length, scenario.writes ?? 1);
    if (scenario.revision !== undefined)
      assert.equal(e.editor.getEditorState().nativeHistoryRevision, scenario.revision);
  });
}

test('legacy HWP5 capture stays available without the new flag and generic command stays closed', async (t) => {
  const e = await setup();
  t.after(() => e.dispose());
  const selection = e.capture();
  assert.ok(selection);
  const result = await e.editor.dispatchCommand(DELETE_ORIGINAL_TABLE_COMMAND, { selection });
  assert.equal(result.status, 'rejected-unapplied');
  assert.match(result.error ?? '', /OriginalTableDeletionUnavailable/);
  assert.equal(e.writes().length, 0);
});
