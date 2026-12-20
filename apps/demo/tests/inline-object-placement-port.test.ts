import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '../../../packages/core/src/state/editor-state.ts';
import * as core from '../../../packages/core/src/commands/inline-object-insert.ts';
import { createInlineObjectInsertPort } from '../src/inline-object-insert-port.ts';
const token = {
  editorId: 'e',
  documentId: 'd',
  generation: 1,
  operationRevision: 2,
  viewRevision: 3,
};
const options = {
  width: 200,
  height: 100,
  categories: ['A'],
  series: [{ name: 'S', values: [1] }],
};
test('UI lease captures Native-issued generated owner; selection movement revokes it before dispatch', async () => {
  const state = new EditorState({
    ...token,
    status: 'ready',
    stateVersion: 8,
    nativeHistoryRevision: 4,
    nativeHistoryStats: { protocolVersion: 2 } as any,
    content: {
      format: 'hwpx',
      limited: false,
      chartCreationAvailable: true,
      equationInsertionAvailable: true,
      inlineObjectPlacementVersion: 1,
      chartCreateProfileVersion: 1,
      paragraphs: [],
      createdTables: [{ section: 2, identity: '3', cells: [{ row: 0, column: 1, text: 'CELL' }] }],
    },
  });
  let current = true,
    queries = 0;
  const writes: unknown[] = [];
  const target = {
    ...token,
    coordinateSpace: 'inline-object' as const,
    format: 'hwpx' as const,
    address: {
      section: 2,
      unit: 1,
      expected_text: 'CELL',
      owner: {
        kind: 'createdCell' as const,
        binding: { session: 's7', revision: 4, serial: '8' },
        identity: '3',
        row: 0,
        column: 1,
      },
    },
  };
  const editor = {
    getEditorState: () => state,
    registerStateListener: () => () => {},
    async getInlineObjectInsertTarget(selector: unknown, unit: number) {
      queries++;
      assert.deepEqual(selector, {
        section: 2,
        created_cell: { identity: '3', row: 0, column: 1 },
      });
      assert.equal(unit, 1);
      return target;
    },
    async dispatchCommand(_command: unknown, payload: unknown) {
      writes.push(payload);
      return { status: 'committed-with-snapshot' as const };
    },
  };
  const port = createInlineObjectInsertPort(editor as any, core, () => ({
    state,
    selector: { section: 2, created_cell: { identity: '3', row: 0, column: 1 } },
    unit: 1,
    expected_text: 'CELL',
    current: () => current,
  }));
  for (const kind of ['chart', 'equation'] as const) {
    assert.deepEqual(port.presentation(kind), { enabled: true, surfaceSelection: true });
    current = false;
    assert.equal(port.presentation(kind).enabled, false);
    current = true;
  }
  assert.equal(queries, 0);
  const capture = await port.captureAtCaret('chart');
  assert.equal(queries, 1);
  assert.equal(Object.hasOwn(capture.target!.address, 'paragraph'), false);
  target.address.unit = 2;
  assert.equal(capture.target!.address.unit, 1);
  assert(Object.isFrozen(capture.target!.address.owner!.binding));
  target.address.unit = 1;
  assert.equal(port.chartCreateProfileVersion(), 1);
  current = false;
  assert.equal(port.current(capture), false);
  await assert.rejects(port.insert(capture, options), /Stale/);
  assert.equal(writes.length, 0);
  current = true;
  const next = await port.captureAtCaret('chart');
  await port.insert(next, options);
  assert.equal(writes.length, 1);
  assert.deepEqual((writes[0] as any).target, target);
});

test('title creation requires exact HWPX capability before the single-use dispatch', async () => {
  const writes: unknown[] = [];
  const state = (version?: number) =>
    new EditorState({
      ...token,
      status: 'ready',
      stateVersion: 8,
      content: { format: 'hwpx', chartCreateTitleVersion: version },
    });
  let current = state();
  const title = '  차트 😀  ';
  const port = createInlineObjectInsertPort(
    {
      getEditorState: () => current,
      registerStateListener: () => () => {},
      async dispatchCommand(_command: unknown, payload: unknown) {
        writes.push(payload);
        return { status: 'committed-with-snapshot' as const };
      },
    } as any,
    {
      CREATE_CHART_COMMAND: core.CREATE_CHART_COMMAND,
      getInlineObjectInsertAvailability: () => ({ enabled: true }),
    },
  );
  const legacy = port.capture('chart');
  assert.equal(port.chartCreateTitleVersion(), 0);
  await assert.rejects(port.insert(legacy, { ...options, title }), /ChartCreateTitleUnavailable/);
  assert.equal(writes.length, 0);
  await port.insert(legacy, options);
  assert.equal(writes.length, 1);

  current = state(1);
  const fresh = port.capture('chart');
  assert.equal(port.chartCreateTitleVersion(), 1);
  await port.insert(fresh, { ...options, title });
  assert.equal((writes[1] as any).options.title, title);
  await assert.rejects(port.insert(fresh, { ...options, title }), /StaleInlineObjectInsert/);
  assert.equal(writes.length, 2);
});

test('HWPX chart drafts use one physical or pending cell minus the active horizontal margins', async () => {
  const { chartCellWidth } = await import('../src/chart-cell-width.ts');
  const binding = { session: 's7', revision: 4, serial: '8' };
  const created = {
    section: 0,
    owner: { kind: 'createdCell', identity: '1', row: 0, column: 1, binding },
  } as const;
  const source = {
    section: 0,
    paragraph: 2,
    owner: { kind: 'sourceCell', table_node: 11, list_node: 24, binding },
  } as const;
  const table = {
    section: 0,
    identity: '1',
    cells: [
      { row: 0, column: 1, width: 7200, createdCellInsets: { effective: [12, 34, 100, 200] } },
    ],
  };
  const current = {
    section: 0,
    tableNode: 11,
    sourceGeometry: { in_margin: [50, 70, 99, 101] },
    cells: [{ listNode: 24, width: 8100, sourceMargin: { has_margin: false } }],
  };
  const data = { format: 'hwpx', createdTables: [table], tables: [current] };
  assert.equal(chartCellWidth(data, created), 7154);
  assert.equal(chartCellWidth(data, source), 7980);
  assert.equal(chartCellWidth({ ...data, format: 'hwp5' }, created), undefined);
  assert.equal(chartCellWidth({ ...data, tables: [current, current] }, source), undefined);
  assert.equal(chartCellWidth({ ...data, createdTables: [] }, created), undefined);
  assert.equal(chartCellWidth(data), undefined);
  table.cells[0].width = 46;
  assert.equal(chartCellWidth(data, created), undefined);
});
