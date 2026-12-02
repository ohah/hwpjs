import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../src/editor/create-editor.ts';
import {
  DELETE_CREATED_TABLE_COMMAND,
  type CreatedTableDeletionSelection,
} from '../../src/commands/created-table-delete.ts';
import type { RuntimeMessage, RuntimeRequestContext, RuntimeReply } from '../../src/contracts.ts';
import { bindRuntimeAdmission } from '../../src/internal/runtime-admission.ts';
import { surfaceOperation } from '../../src/commands/surface-protocol.ts';

const kind = 'created-table-delete';
const selector = { section: 1, identity: '2', row: 0, column: 0, rows: 1, columns: 1 };
async function setup(
  options: {
    format?: 'hwp5' | 'hwpx';
    available?: boolean;
    limited?: boolean;
    partial?: boolean;
    editable?: boolean;
    duplicate?: boolean;
    invalidate?: 'composition' | 'admission';
    outcome?: 'applied' | 'unapplied' | 'unknown';
  } = {},
) {
  const format = options.format ?? 'hwpx';
  const calls: RuntimeMessage[] = [];
  let live = true;
  let revision = 7;
  let deleted = false;
  const table = {
    section: selector.section,
    identity: selector.identity,
    rows: 1,
    columns: 1,
    partial: options.partial,
    cells: [{ row: 0, column: 0 }],
  };
  const runtime = {
    async request(message: RuntimeMessage, context: RuntimeRequestContext): Promise<RuntimeReply> {
      calls.push(message);
      const isDelete = message.kind === kind;
      const application =
        message.kind === 'undo'
          ? 'applied'
          : isDelete
            ? (options.outcome ?? 'applied')
            : 'unapplied';
      if (isDelete && application === 'applied') {
        deleted = true;
        revision++;
      }
      if (message.kind === 'undo') {
        // Republish the original identity and geometry at a different state.
        deleted = false;
        revision = 7;
      }
      return {
        kind: message.kind,
        ...(isDelete && application !== 'applied'
          ? {}
          : {
              content: {
                format,
                limited: options.limited === true,
                createdTableDeletionAvailable: options.available !== false,
                createdTables: deleted ? [] : options.duplicate ? [table, table] : [table],
              },
            }),
        ...(application === 'unknown' ? { error: 'MutationUncertain' } : {}),
        historyRevision: revision,
        historyRevisions: [7, 8],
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
          poisoned: application === 'unknown',
        },
        meta: { context, application, changed: application === 'applied' },
      };
    },
    dispose() {},
  };
  bindRuntimeAdmission(
    runtime,
    async (message, context, admit) => {
      if (message.kind === kind && options.invalidate === 'admission') live = false;
      admit();
      return runtime.request(message, context);
    },
    (operation) => operation === undefined || operation === kind,
  );
  const editor = createEditor({ runtimeFactory: () => runtime });
  await editor.load(new Uint8Array([1]), { format, editable: options.editable !== false });
  const surface = editor.acquireInputSurface({
    commitComposition() {
      if (options.invalidate === 'composition') {
        live = false;
        return 'committed';
      }
      return 'unchanged';
    },
    cancelComposition() {},
  });
  return {
    editor,
    surface,
    capture: (address = selector) => surface.captureCreatedTableDeletion!(address, () => live),
    writes: () => calls.filter((message) => message.kind === kind),
    invalidate: () => {
      live = false;
    },
    restore: () => {
      live = true;
    },
    async dispose() {
      surface.release();
      await editor.dispose();
    },
  };
}

for (const format of ['hwpx', 'hwp5'] as const) {
  test(`${format} dispatches the selected generated table independently of grid/default-insets ABI`, async (t) => {
    const e = await setup({ format });
    t.after(() => e.dispose());
    assert.equal(e.capture({ ...selector, section: 0 }), null);
    assert.equal(e.capture({ ...selector, identity: '02' }), null);
    assert.equal(e.capture({ ...selector, row: 1 }), null);
    assert.equal(e.capture({ ...selector, columns: 2 }), null);
    const selection = e.capture();
    const second = e.capture();
    assert.ok(selection);
    assert.ok(second);
    assert.equal(
      (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection })).status,
      'committed-with-snapshot',
    );
    assert.deepEqual(e.writes(), [{ kind, section: 1, identity: '2' }]);
    assert.deepEqual(
      (e.editor.getEditorState().content as { createdTables: unknown[] }).createdTables,
      [],
    );
    assert.equal(
      (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection: second })).status,
      'rejected-unapplied',
    );
  });
}

test('generated delete capabilities and unique full cell owner are independently required', async () => {
  for (const options of [
    { available: false },
    { partial: true },
    { duplicate: true },
    { limited: true },
    { editable: false },
  ]) {
    const e = await setup(options);
    try {
      assert.equal(e.capture(), null);
    } finally {
      await e.dispose();
    }
  }
});

test('generated delete remains private and closed after selection ABA', async (t) => {
  const e = await setup();
  t.after(() => e.dispose());
  const selection = e.capture();
  assert.ok(selection);
  const message = { kind, section: 1, identity: '2' };
  const token = e.editor.getEditorState().token;
  assert.equal(surfaceOperation(kind), 'mutation');
  await assert.rejects(
    async () => e.editor.requestExperimental(message, { token, mutation: true }),
    /UseTypedEditorOperation/,
  );
  await assert.rejects(
    async () => e.editor.readResource(message, token),
    /UseTypedEditorOperation/,
  );
  await assert.rejects(
    async () => e.surface.request(message, { token, coordinates: 'legacy-native' }),
    /UseTypedEditorOperation/,
  );
  assert.equal(
    (
      await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, {
        selection: {} as CreatedTableDeletionSelection,
      })
    ).status,
    'rejected-unapplied',
  );
  e.invalidate();
  assert.equal(
    (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection })).status,
    'rejected-unapplied',
  );
  e.restore();
  assert.equal(
    (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection })).status,
    'rejected-unapplied',
  );
  assert.equal(e.writes().length, 0);
});

for (const invalidate of ['composition', 'admission'] as const) {
  test(`generated deletion rechecks authority at ${invalidate}`, async (t) => {
    const e = await setup({ invalidate });
    t.after(() => e.dispose());
    const selection = e.capture();
    assert.ok(selection);
    assert.equal(
      (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection })).status,
      'rejected-unapplied',
    );
    assert.equal(e.writes().length, 0);
  });
}

for (const [outcome, status] of [
  ['unapplied', 'known-no-op'],
  ['unknown', 'committed-refresh-required'],
] as const) {
  test(`generated deletion classifies ${outcome} and spends receipt`, async (t) => {
    const e = await setup({ outcome });
    t.after(() => e.dispose());
    const selection = e.capture();
    assert.ok(selection);
    assert.equal(
      (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection })).status,
      status,
    );
    assert.equal(
      (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection })).status,
      'rejected-unapplied',
    );
    assert.equal(e.writes().length, 1);
  });
}

test('a history-restored identity rejects old receipts and admits a fresh owner', async (t) => {
  const e = await setup();
  t.after(() => e.dispose());
  const first = e.capture();
  const old = e.capture();
  assert.ok(first && old);
  assert.equal(
    (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection: first })).status,
    'committed-with-snapshot',
  );
  assert.equal((await e.editor.undo()).status, 'committed-with-snapshot');
  assert.equal(e.editor.getEditorState().nativeHistoryRevision, 7);
  assert.equal(
    (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection: old })).status,
    'rejected-unapplied',
  );
  assert.equal(e.writes().length, 1);
  const fresh = e.capture();
  assert.ok(fresh);
  assert.equal(
    (await e.editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection: fresh })).status,
    'committed-with-snapshot',
  );
  assert.equal(e.writes().length, 2);
});
