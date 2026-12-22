import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { currentEquationObjectOwner } from '../../web/preview/equation-object-selection.mjs';
import * as core from '../../packages/hwpjs/dist/index.js';
import {
  createWasmModuleLoader,
  createReaderRuntimeFactory,
} from '../../packages/hwpjs/dist/runtime.js';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';

const bytes = readFileSync(
  new URL('../../apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp', import.meta.url),
);
const wasm = readFileSync(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
assert.equal(
  createHash('sha256').update(wasm).digest('hex'),
  process.env.HWPJS_TEST_WASM_EXPECTED_SHA256,
);
const wasmModule = await createWasmModuleLoader({ fetch: async () => new Response(wasm) })();
const options = {
  script: 'x over y',
  width: 6000,
  height: 2000,
  baseLine: 85,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
  colorRgb: 0,
  lineMode: false,
};

for (const [paragraph, startUnit] of [
  [2, 0],
  [1, 3],
  [6, 1],
]) {
  test(`HWP5 original cell ${paragraph} retains the source paragraph and history after equation insertion`, async () => {
    const e = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const save = async () => Buffer.from((await e.save({ allowStaleLayout: true })).bytes);
    try {
      await e.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
      const initial = e.getEditorState();
      const text = initial.content.paragraphs.map((p) => p.text);
      const host = initial.content.paragraphs[paragraph];
      const target = core.createParagraphSelection(initial, {
        section: 0,
        paragraph,
        startUnit,
        endUnit: startUnit,
      });
      await e.setSelection(target);
      const current = e.getEditorState();
      const payload = {
        target: current.selection,
        selectionVersion: current.stateVersion,
        options,
      };
      const result = await e.dispatchCommand(core.INSERT_EQUATION_COMMAND, payload);
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      assert.equal(e.getEditorState().nativeHistoryRevision, 1);
      const expected = text.slice();
      expected[paragraph] = host.text.slice(0, startUnit) + '\ufffc' + host.text.slice(startUnit);
      assert.deepEqual(
        e.getEditorState().content.paragraphs.map((p) => p.text),
        expected,
      );
      const inserted = await save();
      const fresh = await createExperimentalHwp5Editor(wasmModule, new Uint8Array(inserted));
      try {
        const sites = fresh.equationSites(0);
        assert.equal(sites.length, 1);
        const [site] = sites;
        assert.equal(site.paragraph, paragraph);
        assert.equal(site.currentUnit, startUnit);
        assert.equal(String(site.paragraphNode), host.currentReference.id);
        assert.deepEqual(fresh.equationInlinePrintSources(0), []);
        assert.deepEqual(fresh.equationCellSources(0), [
          {
            node: site.equationNode,
            paragraphNode: site.paragraphNode,
            tableNode: host.tableCell.tableNode,
            listNode: host.tableCell.listNode,
          },
        ]);
        assert.equal(
          fresh.equationSource(0, site.equationNode, 'with-font').script,
          options.script,
        );
        assert.deepEqual(Buffer.from(fresh.save({ allowStaleLayout: true }).bytes), inserted);
      } finally {
        fresh.close();
      }
      const stale = await e.dispatchCommand(core.INSERT_EQUATION_COMMAND, payload);
      assert.equal(stale.status, 'rejected-unapplied');
      assert.deepEqual(await save(), inserted);
      await e.dispatchCommand(core.UNDO_COMMAND, { token: e.getEditorState().token });
      assert.deepEqual(await save(), bytes);
      await e.dispatchCommand(core.REDO_COMMAND, { token: e.getEditorState().token });
      assert.deepEqual(await save(), inserted);
      const state = e.getEditorState();
      const owner = state.content.paragraphs[paragraph];
      const { node } = owner.equations[0];
      const equation = { kind: 'equation', section: 0, equationNode: node };
      assert.equal(currentEquationObjectOwner(state.content, equation)?.paragraph, owner);
      for (const change of [
        { cellPrintEquations: [] },
        { cellPrintEquations: [{ ...owner.cellPrintEquations[0], listNode: 99 }] },
        { inlinePrintEquationNodes: [node] },
        { currentReference: { ...owner.currentReference, id: '0' } },
      ]) {
        const shadow = {
          ...state.content,
          paragraphs: state.content.paragraphs.map((row) =>
            row === owner ? { ...row, ...change } : row,
          ),
        };
        assert.equal(currentEquationObjectOwner(shadow, equation), null);
      }
      const selection = core.createParagraphSelection(state, {
        section: 0,
        paragraph,
        startUnit,
        endUnit: startUnit + 1,
      });
      await e.setSelection(selection);
      const capture = await e.getHwp5EquationScript({
        section: 0,
        equationNode: node,
        layout: 'version-only',
      });
      assert.equal(capture.script, options.script);
      const edited = await e.dispatchCommand(core.EDIT_HWP5_EQUATION_SCRIPT_COMMAND, {
        target: capture.target,
        script: 'a over b',
      });
      assert.equal(edited.status, 'committed-with-snapshot', edited.error);
      const c = await e.captureHwp5EquationColor(equation, e.getEditorState().token, () => true);
      assert.equal(c.colorRgb, 0);
      const painted = await e.applyHwp5EquationColor(c, {
        expectedColorRgb: 0,
        colorRgb: 0x12a4c8,
      });
      assert.equal(painted.status, 'committed-with-snapshot', painted.error);
      const changed = await save();
      const saved = await createExperimentalHwp5Editor(wasmModule, new Uint8Array(changed));
      saved.enableHistoryDefault();
      try {
        assert.equal(saved.equationSource(0, node, 'with-font').script, 'a over b');
        assert.equal(saved.captureHwp5EquationColor(equation).colorRgb, 0x12a4c8);
      } finally {
        saved.close();
      }
      await e.load(new Uint8Array(changed), { format: 'hwp5', editable: true });
      const deletion = await e.captureHwp5EquationDeletion(
        equation,
        e.getEditorState().token,
        () => true,
      );
      const deleted = await e.applyHwp5EquationDeletion(deletion);
      assert.equal(deleted.status, 'committed-with-snapshot', deleted.error);
      assert.deepEqual(
        e.getEditorState().content.paragraphs.map((p) => p.text),
        text,
      );
      const removed = await save();
      await e.dispatchCommand(core.UNDO_COMMAND, { token: e.getEditorState().token });
      assert.deepEqual(await save(), changed);
      await e.dispatchCommand(core.REDO_COMMAND, { token: e.getEditorState().token });
      assert.deepEqual(await save(), removed);
    } finally {
      await e.dispose();
    }
  });
}

test('HWP5 equations follow their own cells when an earlier insertion changes record numbers', async () => {
  const e = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  const save = async () => Buffer.from((await e.save({ allowStaleLayout: true })).bytes);
  async function insert(paragraph, startUnit, script) {
    await e.setSelection(
      core.createParagraphSelection(e.getEditorState(), {
        section: 0,
        paragraph,
        startUnit,
        endUnit: startUnit,
      }),
    );
    const state = e.getEditorState();
    return e.dispatchCommand(core.INSERT_EQUATION_COMMAND, {
      target: state.selection,
      selectionVersion: state.stateVersion,
      options: { ...options, script },
    });
  }
  try {
    await e.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
    assert.equal((await insert(6, 1, 'x over y')).status, 'committed-with-snapshot');
    const one = await save();
    const old = e.getEditorState().content.paragraphs[6].equations[0].node;
    assert.equal((await insert(1, 3, 'a over b')).status, 'committed-with-snapshot');
    const pair = await save();
    assert.equal((await insert(1, 0, 'z')).status, 'committed-with-snapshot');
    const triple = await save();
    {
      await e.load(new Uint8Array(triple), { format: 'hwp5', editable: true });
      const row = e.getEditorState().content.paragraphs[1];
      assert.deepEqual(
        row.equations.map((q) => q.unit),
        [0, 4],
      );
      for (const [index, eq] of row.equations.entries()) {
        const target = { kind: 'equation', section: 0, equationNode: eq.node };
        assert.equal(currentEquationObjectOwner(e.getEditorState().content, target)?.unit, eq.unit);
        const selector = { section: 0, equationNode: eq.node, layout: 'version-only' };
        // Neither an empty selection nor the previous sibling authorizes this equation.
        await assert.rejects(
          e.getHwp5EquationScript(selector),
          /Hwp5EquationAnchorSelectionRequired/,
        );
        await e.setSelection(
          core.createParagraphSelection(e.getEditorState(), {
            section: 0,
            paragraph: 1,
            startUnit: eq.unit,
            endUnit: eq.unit + 1,
          }),
        );
        const current = await e.getHwp5EquationScript(selector);
        assert.equal(current.script, index === 0 ? 'z' : 'a over b');
      }
    }
    assert.equal((await insert(1, 0, 'too wide')).status, 'rejected-unapplied');
    assert.deepEqual(await save(), triple);
    await e.load(new Uint8Array(pair), { format: 'hwp5', editable: true });
    const { content } = e.getEditorState();
    const at = (equationNode) => ({ kind: 'equation', section: 0, equationNode });
    assert.equal(currentEquationObjectOwner(content, at(old)), null);
    for (const [index, script] of [
      [1, 'a over b'],
      [6, 'x over y'],
    ]) {
      const owner = content.paragraphs[index];
      const [{ node }] = owner.equations;
      if (index === 6) assert.equal(node, old + 2);
      assert.equal(currentEquationObjectOwner(content, at(node))?.paragraph, owner);
      assert.equal(owner.cellPrintEquations[0].listNode, owner.tableCell.listNode);
      const startUnit = index === 6 ? 1 : 3;
      await e.setSelection(
        core.createParagraphSelection(e.getEditorState(), {
          section: 0,
          paragraph: index,
          startUnit,
          endUnit: startUnit + 1,
        }),
      );
      const capture = await e.getHwp5EquationScript({
        section: 0,
        equationNode: node,
        layout: 'version-only',
      });
      assert.equal(capture.script, script);
    }
    const first = at(content.paragraphs[1].equations[0].node);
    const deletion = await e.captureHwp5EquationDeletion(
      first,
      e.getEditorState().token,
      () => true,
    );
    assert.equal((await e.applyHwp5EquationDeletion(deletion)).status, 'committed-with-snapshot');
    assert.deepEqual(await save(), one);
    await e.dispatchCommand(core.UNDO_COMMAND, { token: e.getEditorState().token });
    assert.deepEqual(await save(), pair);
  } finally {
    await e.dispose();
  }
});

test('HWP5 split cell equations bind to each paragraph before and after saving', async () => {
  const e = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  const state = () => e.getEditorState();
  const save = async () => Buffer.from((await e.save({ allowStaleLayout: true })).bytes);
  const load = (input) => e.load(new Uint8Array(input), { format: 'hwp5', editable: true });
  async function insert(paragraph) {
    const startUnit = state().content.paragraphs[paragraph].text.length;
    await e.setSelection(
      core.createParagraphSelection(state(), {
        section: 0,
        paragraph,
        startUnit,
        endUnit: startUnit,
      }),
    );
    return e.dispatchCommand(core.INSERT_EQUATION_COMMAND, {
      target: state().selection,
      selectionVersion: state().stateVersion,
      options: { ...options, height: 1300 },
    });
  }
  try {
    for (const paragraph of [1, 2]) {
      await load(bytes);
      const lease = e.acquireInputSurface({
        commitComposition: () => 'unchanged',
        cancelComposition() {},
      });
      try {
        const result = await lease.request(
          { kind: 'split', section: 0, paragraph: 1, atUnit: 1, endUnit: 1 },
          { coordinates: 'legacy-native', token: state().token },
        );
        assert.equal(result.status, 'committed-with-snapshot', result.error);
      } finally {
        lease.release();
      }
      const split = await save();
      assert.equal(state().content.paragraphs[2].currentReference.kind, 'generated');
      const inserted = await insert(paragraph);
      assert.equal(inserted.status, 'committed-with-snapshot', inserted.error);
      const live = await save();
      await e.dispatchCommand(core.UNDO_COMMAND, { token: state().token });
      assert.deepEqual(await save(), split);
      await e.dispatchCommand(core.UNDO_COMMAND, { token: state().token });
      assert.deepEqual(await save(), bytes);
      await load(split);
      assert.equal(state().content.paragraphs[2].currentReference.kind, 'original');
      const reopened = await insert(paragraph);
      assert.equal(reopened.status, 'committed-with-snapshot', reopened.error);
      assert.deepEqual(await save(), live);
      const again = await insert(3 - paragraph);
      assert.equal(again.status, 'committed-with-snapshot', again.error);
      const both = await save();
      await load(both);
      const peers = state().content.paragraphs.slice(1, 3);
      assert.deepEqual(
        peers.map((p) => p.cellPrintEquations[0].listNode),
        [11, 11],
      );
      assert.equal(
        peers[1].cellPrintEquations[0].paragraphNode,
        peers[0].cellPrintEquations[0].paragraphNode + 5,
      );
      assert.equal((await insert(2)).status, 'committed-with-snapshot');
      const overflow = await insert(2);
      assert.equal(overflow.status, 'rejected-unapplied');
      await e.undo();
      assert.deepEqual(await save(), both);
      await load(live);
      const { content } = state();
      const host = content.paragraphs[paragraph];
      const physical = await createExperimentalHwp5Editor(wasmModule, new Uint8Array(live));
      try {
        const [site] = physical.equationSites(0);
        assert.equal(site.paragraph, paragraph);
        assert.deepEqual(physical.equationCellSources(0), [
          {
            node: site.equationNode,
            paragraphNode: site.paragraphNode,
            tableNode: host.tableCell.tableNode,
            listNode: host.tableCell.listNode,
          },
        ]);
      } finally {
        physical.close();
      }
      const equation = { kind: 'equation', section: 0, equationNode: host.equations[0].node };
      assert.equal(currentEquationObjectOwner(content, equation)?.paragraph, host);
      const [p, q] = content.paragraphs.slice(1, 3);
      const other = host === p ? q : p;
      for (const rows of [
        [other],
        [p, q, host],
        [other, { ...host, tableCell: { ...host.tableCell, listNode: 99 } }],
      ]) {
        const malformed = {
          ...content,
          paragraphs: [content.paragraphs[0], ...rows, ...content.paragraphs.slice(3)],
        };
        assert.equal(currentEquationObjectOwner(malformed, equation), null);
      }
      const flows = content.currentParagraphFlows;
      const ownerFlow = flows.find((f) => f.section === 0 && f.paragraph === paragraph);
      for (const duplicates of [[ownerFlow], [{ ...ownerFlow, list_node: 99 }]]) {
        const malformed = { ...content, currentParagraphFlows: [...flows, ...duplicates] };
        assert.equal(currentEquationObjectOwner(malformed, equation), null);
      }
      const deletion = await e.captureHwp5EquationDeletion(equation, state().token, () => true);
      assert.equal((await e.applyHwp5EquationDeletion(deletion)).status, 'committed-with-snapshot');
      assert.deepEqual(await save(), split);
    }
  } finally {
    await e.dispose();
  }
});

for (const grid of [true, false]) {
  test(`HWP5 equation in an unsaved table (grid ${grid}) preserves duplicate text, cell ownership and history`, async () => {
    const e = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const save = async () => Buffer.from((await e.save({ allowStaleLayout: true })).bytes);
    const state = () => e.getEditorState();
    const run = async (cmd, payload) => {
      const result = await e.dispatchCommand(cmd, payload);
      assert.equal(result.status, 'committed-with-snapshot', result.error);
    };
    try {
      await e.createDocument({ format: 'hwp5' });
      const { resources } = core.getTableInsertAvailability(state(), state().selection);
      await run(core.INSERT_TABLE_COMMAND, {
        target: state().selection,
        options: {
          rows: 2,
          columns: 2,
          width: 20000,
          rowHeight: 5400,
          resources,
          ...(grid ? { defaultGrid: true } : {}),
        },
      });
      const [table] = state().content.createdTables;
      const cell = { section: 0, identity: table.identity, row: 0, column: 1 };
      const text = '앞😀\n뒤';
      for (const column of [0, 1]) {
        const target = await e.getCreatedCellTextTarget(
          { ...cell, column },
          { startUnit: 0, endUnit: 0 },
        );
        await run(core.SPLICE_TEXT_COMMAND, {
          target,
          text,
          selectionVersion: state().stateVersion,
        });
      }
      const pending = await save();
      const before = state();
      assert.equal(before.content.createdCellEquationInsertionAvailable, true);
      const u = grid ? 3 : 4;
      // Saving refreshes the state token, so capture a fresh caret for each attempt.
      const capture = async () => ({
        target: await e.getCreatedCellTextTarget(cell, { startUnit: u, endUnit: u }),
        selectionVersion: state().stateVersion,
        options,
      });
      const first = await capture();
      const { target } = first;
      assert.equal(
        core.getInlineObjectInsertAvailability(before, 'equation', undefined, target).enabled,
        true,
      );
      assert.equal(
        core.getInlineObjectInsertAvailability(before, 'chart', undefined, target).enabled,
        false,
      );
      const refuse = async (value, error) => {
        const revision = state().nativeHistoryRevision;
        const r = await Promise.resolve()
          .then(() => e.dispatchCommand(core.INSERT_EQUATION_COMMAND, value))
          .catch((err) => ({ error: err.message }));
        assert.match(String(r.error), error);
        assert.equal(state().nativeHistoryRevision, revision);
        assert.deepEqual(await save(), pending);
      };
      await refuse({ ...first, target: { ...target } }, /ForeignCreatedCellTextTarget/);
      await refuse(
        {
          options,
          selectionVersion: state().stateVersion,
          target: await e.getCreatedCellTextTarget(cell, { startUnit: 0, endUnit: 1 }),
        },
        /InlineObjectInsertionRequiresCaret/,
      );
      await refuse(
        { ...(await capture()), options: { ...options, width: 10001 } },
        /InvalidEquationBox/,
      );
      const payload = await capture();
      await run(core.INSERT_EQUATION_COMMAND, payload);
      assert.equal(state().nativeHistoryRevision, before.nativeHistoryRevision + 1);
      const rows = state().content.paragraphs.filter((p) => p.tableCell);
      assert.deepEqual(
        rows.map((p) => p.text),
        [text, text.slice(0, u) + '\ufffc' + text.slice(u), '', ''],
      );
      assert.deepEqual(
        state().content.tables[0].cells.map((c) => c.layoutSource.border_fill_id),
        Array(4).fill(grid ? 1 : 0),
      );
      assert.equal(rows[1].cellPrintEquations[0].listNode, rows[1].tableCell.listNode);
      assert.equal(rows[1].equations[0].node, rows[1].cellPrintEquations[0].node);
      const inserted = await save();
      await e.dispatchCommand(core.UNDO_COMMAND, { token: state().token });
      assert.deepEqual(await save(), pending);
      assert.equal(state().content.createdTables[0].identity, table.identity);
      await refuse({ ...payload, selectionVersion: state().stateVersion }, /Stale/);
      await e.dispatchCommand(core.REDO_COMMAND, { token: state().token });
      assert.deepEqual(await save(), inserted);
      await e.load(new Uint8Array(pending), { format: 'hwp5', editable: true });
      const host = state().content.paragraphs.find(
        (p) => p.tableCell?.row === 0 && p.tableCell.column === 1,
      );
      await e.setSelection(
        core.createParagraphSelection(state(), {
          section: 0,
          paragraph: host.paragraph,
          startUnit: u,
          endUnit: u,
        }),
      );
      await run(core.INSERT_EQUATION_COMMAND, {
        target: state().selection,
        selectionVersion: state().stateVersion,
        options,
      });
      assert.deepEqual(await save(), inserted);
    } finally {
      await e.dispose();
    }
  });
}

test('HWP5 generated equation calls require the optional version and this session reference', async () => {
  const { createHwp5CurrentReferenceApi } = await import('../../js/hwp5-current-references.mjs');
  const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
  const decode = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
  const reference = { kind: 'cell', section: 0, id: '4', row: 0, column: 1, epoch: '7' };
  const calls = [];
  const wasm = {
    hwp5_edit_current_references: () => ({
      bytes: encode({ version: 1, total: 1, first: 0, references: [reference] }),
    }),
    hwp5_edit_copy_current_text() {
      throw Error('unexpected text request');
    },
    hwp5_edit_splice_current() {
      throw Error('unexpected splice');
    },
    hwp5_edit_insert_equation(ref, _refLength, body) {
      calls.push([decode(ref), decode(body)]);
      return 1;
    },
    hwp5_edit_equation_insert_profile_version: () => 1,
    hwp5_edit_cell_equation_insert_version: () => 1,
  };
  const open = () =>
    createHwp5CurrentReferenceApi({
      wasm,
      check() {},
      u32: (n) => n,
      output: (cb) => cb(),
      memory: { withBytes: (b, cb) => cb(b, b.length) },
    });
  const api = open();
  const payload = { reference: api.currentReferences(0).references[0], start: 3, ...options };
  for (const version of [undefined, 2]) {
    if (version) wasm.hwp5_edit_created_cell_equation_insert_version = () => version;
    assert.equal(api.supportsCellEquationInsertionAbi(), true);
    assert.equal(api.supportsCreatedCellEquationInsertionAbi(), false);
    assert.throws(() => api.insertEquation(payload), /UnsupportedEquationInsertOwner/);
  }
  wasm.hwp5_edit_created_cell_equation_insert_version = () => 1;
  assert.throws(() => open().insertEquation(payload), /InvalidCurrentReferenceScope/);
  assert.equal(calls.length, 0);
  assert.equal(api.insertEquation(payload).application, 'applied');
  assert.deepEqual(calls, [[reference, { start: 3, ...options }]]);
});

for (const [height, width] of [
  [1, 2],
  [2, 1],
  [2, 2],
]) {
  test(`HWP5 equation in a merged ${height}×${width} physical cell retains its owner`, async () => {
    const e = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const state = () => e.getEditorState();
    const save = async () => Buffer.from((await e.save({ allowStaleLayout: true })).bytes);
    const load = (data) => e.load(new Uint8Array(data), { format: 'hwp5', editable: true });
    const apply = async (command, payload) => {
      const result = await e.dispatchCommand(command, payload);
      assert.equal(result.status, 'committed-with-snapshot', result.error);
    };
    try {
      await e.createDocument({ format: 'hwp5' });
      const { resources } = core.getTableInsertAvailability(state(), state().selection);
      await apply(core.INSERT_TABLE_COMMAND, {
        target: state().selection,
        options: {
          rows: 2,
          columns: 2,
          width: 30000,
          rowHeight: 8000,
          defaultGrid: true,
          resources,
        },
      });
      await load(await save());
      const lease = e.acquireInputSurface({
        commitComposition: () => 'unchanged',
        cancelComposition() {},
      });
      const { section, tableNode, rows, columns, cells } = state().content.tables[0];
      const merge = lease.captureSourceTableCellMerge(
        {
          section,
          tableNode,
          rows,
          columns,
          cells: cells
            .filter((c) => c.row < height && c.column < width)
            .map(({ listNode, row, column, paragraphs }) => ({
              listNode,
              row,
              column,
              paragraphs,
            })),
        },
        () => true,
      );
      assert(merge);
      await apply(core.MERGE_SOURCE_TABLE_CELLS_COMMAND, merge);
      const merged = await save();
      const [cell] = state().content.tables[0].cells;
      assert.deepEqual([cell.rowSpan, cell.columnSpan], [height, width]);
      const [paragraph] = cell.paragraphs;
      await e.setSelection(
        core.createParagraphSelection(state(), { section, paragraph, startUnit: 0, endUnit: 0 }),
      );
      const payload = () => ({
        target: state().selection,
        selectionVersion: state().stateVersion,
        options,
      });
      const denied = await e.dispatchCommand(core.INSERT_EQUATION_COMMAND, {
        ...payload(),
        options: { ...options, width: cell.width + 1 },
      });
      assert.equal(denied.status, 'rejected-unapplied');
      assert.doesNotMatch(denied.error, /Stale/);
      assert.deepEqual(await save(), merged);
      // An equation that is taller than the cell makes the row grow.
      await apply(core.INSERT_EQUATION_COMMAND, {
        ...payload(),
        options: { ...options, height: cell.height + 1 },
      });
      await e.undo();
      assert.deepEqual(await save(), merged);
      await apply(core.INSERT_EQUATION_COMMAND, payload());
      const inserted = await save();
      const [site] = state().content.paragraphs[paragraph].equations;
      const target = { kind: 'equation', section, equationNode: site.node };
      for (const fresh of [false, true]) {
        if (fresh) await load(inserted);
        const { content } = state();
        const { tableCell } = content.paragraphs[paragraph];
        assert.equal(tableCell.listNode, cell.listNode);
        assert.equal(
          currentEquationObjectOwner(content, target)?.paragraph,
          content.paragraphs[paragraph],
        );
        const [table] = content.tables;
        for (const patch of [{ columnSpan: width + 1 }, { rowSpan: height + 1 }]) {
          const forged = {
            ...content,
            tables: [
              { ...table, cells: [{ ...table.cells[0], ...patch }, ...table.cells.slice(1)] },
            ],
          };
          assert.equal(currentEquationObjectOwner(forged, target), null);
        }
      }
      const color = await e.captureHwp5EquationColor(target, state().token, () => true);
      const painted = await e.applyHwp5EquationColor(color, {
        expectedColorRgb: 0,
        colorRgb: 0x12a4c8,
      });
      assert.equal(painted.status, 'committed-with-snapshot', painted.error);
      const colored = await save();
      assert.notDeepEqual(colored, inserted);
      const deletion = await e.captureHwp5EquationDeletion(target, state().token, () => true);
      const removed = await e.applyHwp5EquationDeletion(deletion);
      assert.equal(removed.status, 'committed-with-snapshot', removed.error);
      assert.deepEqual(await save(), merged);
      await e.dispatchCommand(core.UNDO_COMMAND, { token: state().token });
      assert.deepEqual(await save(), colored);
      await e.dispatchCommand(core.REDO_COMMAND, { token: state().token });
      assert.deepEqual(await save(), merged);
    } finally {
      await e.dispose();
    }
  });
}
