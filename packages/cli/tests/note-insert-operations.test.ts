import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../../js/hwpx-editor.mjs';
import { validateDocumentOperations } from '../src/document-operations.ts';
import { documentTools } from '../src/mcp/tools.ts';

const operation = (kind: 'footnote-insert' | 'endnote-insert') => ({
  kind,
  coordinates: 'current-transaction',
  selector: { section: 0, paragraph: kind === 'footnote-insert' ? 1 : 4 },
  unit: 2,
  expectedText: (kind === 'footnote-insert' ? '각주참조' : '미주참조') + '\ufffc\ufffc',
  payload: {
    body: kind === 'footnote-insert' ? '새 각주 😀' : '새 미주 😀',
    resources: { paragraph: 0, character: 0, style: 0 },
    format: {
      number_type: 'DIGIT',
      user_char: '',
      prefix_char: '',
      suffix_char: ')',
      superscript: false,
    },
  },
});

test('note operations reject invalid payloads, owned addresses, and unresolved created cells', () => {
  const note = operation('footnote-insert');
  const target = {
    kind: 'note-delete',
    coordinates: note.coordinates,
    selector: note.selector,
    unit: note.unit,
    expectedText: note.expectedText,
  };
  assert.throws(() => validateDocumentOperations([target]), /InvalidNoteDeleteAnchor/);
  assert.throws(
    () =>
      validateDocumentOperations([
        {
          ...target,
          unit: 4,
          selector: { section: 0, created_cell: { identity: '1', row: 0, column: 0 } },
        },
      ]),
    /InvalidNoteDeleteAnchor/,
  );
  assert.throws(() => validateDocumentOperations([{ ...note, affinity: 'forward' }]));
  assert.throws(() =>
    validateDocumentOperations([{ ...note, payload: { ...note.payload, body: '\u0000' } }]),
  );
  assert.throws(() =>
    validateDocumentOperations([{ ...note, selector: { ...note.selector, owner: {} } }]),
  );
  assert.throws(
    () =>
      validateDocumentOperations([
        { ...note, selector: { section: 0, created_cell: { operation: 0, row: 0, column: 0 } } },
      ]),
    /InvalidCreatedTableOperationReference/,
  );
});

const wasm = process.env.HWPJS_TEST_WASM;
for (const [enginePath, multiline, controls] of [
  [wasm, false, false],
  [wasm, false, true],
  [process.env.HWPJS_TEST_HWPX_NOTE_MULTILINE_WASM, true, false],
  [process.env.HWPJS_TEST_HWPX_NOTE_MULTILINE_WASM, true, true],
] as const)
  test(
    'MCP inserts and deletes both HWPX note kinds with ' +
      (multiline ? 'multiple paragraphs' : 'literal text') +
      (controls ? ' and inline controls' : ''),
    { skip: !enginePath },
    async (t) => {
      const directory = await mkdtemp(join(tmpdir(), 'hwpjs-cli-note-'));
      t.after(() => rm(directory, { recursive: true, force: true }));
      const inputPath = resolve('legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwpx');
      const input = await readFile(inputPath);
      const expectedSha256 = createHash('sha256').update(input).digest('hex');
      const engine = await readFile(enginePath!);
      const tool = documentTools({ wasmPath: resolve(enginePath!) }).find(
        (candidate) => candidate.name === 'apply_document_changes',
      );
      assert.ok(tool);
      for (const kind of ['footnote-insert', 'endnote-insert'] as const) {
        const base = operation(kind);
        const firstParagraph = controls ? '첫😀\t문단' : '첫😀 문단';
        if (controls) base.payload.body += '\t다음\n줄';
        const note = multiline
          ? {
              ...base,
              payload: {
                ...base.payload,
                body: `${firstParagraph}\r\n\n마지막`,
                body_paragraphs: true,
              },
            }
          : base;
        const outputPath = join(directory, kind + '.hwpx');
        const parsed = tool.config.inputSchema.parse({
          inputPath,
          outputPath,
          expectedSha256,
          operations: [note],
        });
        const result = await tool.invoke(parsed, {} as Parameters<typeof tool.invoke>[1]);
        assert.notEqual(result.isError, true, JSON.stringify(result));
        const inserted = await readFile(outputPath);
        const originalAddress = note.selector.paragraph;
        const markedText = note.expectedText.slice(0, 2) + '\ufffc' + note.expectedText.slice(2);
        const sdk = await createHwpxEditor(engine);
        try {
          sdk.open(inserted);
          assert.equal(sdk.anchorText(0, originalAddress), markedText);
          if (multiline) {
            assert.equal(sdk.anchorText(0, originalAddress + 1), '\ufffc' + firstParagraph);
            assert.equal(sdk.anchorText(0, originalAddress + 2), '');
            assert.equal(sdk.anchorText(0, originalAddress + 3), '마지막');
          } else {
            assert.match(
              sdk.anchorText(0, originalAddress + 1),
              new RegExp(note.payload.body, 'u'),
            );
          }
        } finally {
          sdk.close();
        }

        const deletedPath = join(directory, kind + '-deleted.hwpx');
        const deletion = tool.config.inputSchema.parse({
          inputPath: outputPath,
          outputPath: deletedPath,
          expectedSha256: createHash('sha256').update(inserted).digest('hex'),
          operations: [
            {
              kind: 'note-delete',
              coordinates: note.coordinates,
              selector: note.selector,
              unit: note.unit,
              expectedText: markedText,
            },
          ],
        });
        const deleted = await tool.invoke(deletion, {} as Parameters<typeof tool.invoke>[1]);
        assert.notEqual(deleted.isError, true, JSON.stringify(deleted));
        const reopened = await createHwpxEditor(engine);
        try {
          reopened.open(await readFile(deletedPath));
          assert.equal(reopened.anchorText(0, originalAddress), note.expectedText);
          assert.ok(
            !reopened
              .anchorText(0, originalAddress + 1)
              .includes(multiline ? firstParagraph : note.payload.body),
          );
          assert.deepEqual(await readFile(outputPath), inserted);
        } finally {
          reopened.close();
        }
      }
      const outputPath = join(directory, 'stale.hwpx');
      const stale = tool.config.inputSchema.parse({
        inputPath,
        outputPath,
        expectedSha256,
        operations: [{ ...operation('footnote-insert'), expectedText: '오래된 원문' }],
      });
      const denied = await tool.invoke(stale, {} as Parameters<typeof tool.invoke>[1]);
      assert.equal(denied.isError, true, JSON.stringify(denied));
      assert.match(JSON.stringify(denied), /OperationTextPreconditionFailed/);
      await assert.rejects(readFile(outputPath), { code: 'ENOENT' });
      assert.deepEqual(await readFile(inputPath), input);
    },
  );

test(
  'HWP5 applies edits to all four existing note bodies and preserves reference numbering',
  { skip: !wasm },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'hwpjs-cli-hwp5-note-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const inputPath = resolve('legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp');
    const input = await readFile(inputPath);
    const expectedSha256 = createHash('sha256').update(input).digest('hex');
    const engine = await readFile(wasm!);
    const original = await createExperimentalHwp5Editor(engine, input);
    const section = 0;
    const hosts = ['body', 'footnote', 'footnote', 'body', 'endnote', 'endnote'];
    const flow = original.paragraphFlow(section);
    try {
      assert.deepEqual(
        flow.map(({ host }) => host),
        hosts,
      );
      const before = flow.map(({ paragraph }) => original.text(section, paragraph));
      const references = original.noteSources(section);
      const operations = [1, 2, 4, 5].map((paragraph) => ({
        kind: 'splice',
        coordinates: 'current-transaction',
        section,
        paragraph,
        startUnit: 9,
        endUnit: 10,
        expectedRangeText: before[paragraph].slice(9, 10),
        text: '교정😀',
      }));
      const tool = documentTools({ wasmPath: resolve(wasm!) }).find(
        (candidate) => candidate.name === 'apply_document_changes',
      );
      assert.ok(tool);
      const outputPath = join(directory, 'edited.hwp');
      const parsed = tool.config.inputSchema.parse({
        inputPath,
        outputPath,
        expectedSha256,
        operations,
        allowStaleLayout: true,
      });
      const result = await tool.invoke(parsed, {} as Parameters<typeof tool.invoke>[1]);
      assert.notEqual(result.isError, true, JSON.stringify(result));
      const edited = await createExperimentalHwp5Editor(engine, await readFile(outputPath));
      try {
        const editedFlow = edited.paragraphFlow(section);
        assert.deepEqual(
          editedFlow.map(({ host }) => host),
          hosts,
        );
        for (const [paragraph, text] of before.entries()) {
          const expected =
            hosts[paragraph] === 'body' ? text : text.slice(0, 9) + '교정😀' + text.slice(10);
          assert.equal(edited.text(section, paragraph), expected);
        }
        const editedReferences = edited.noteSources(section);
        assert.equal(editedReferences.length, references.length);
        for (const [index, paragraph] of [1, 2, 4, 5].entries()) {
          const actual = editedReferences[index];
          // Saving invalidates edited line caches, so compare bindings to the reopened physical owners.
          assert.deepEqual(actual, {
            ...references[index],
            control_node: editedFlow[paragraph].parent_node,
            list_node: editedFlow[paragraph].list_node,
          });
        }
        assert.deepEqual(await readFile(inputPath), input);
      } finally {
        edited.close();
      }
    } finally {
      original.close();
    }
  },
);

const hwp5NoteWasm = process.env.HWPJS_TEST_HWP5_NOTE_WASM;
test(
  'HWP5 applies both new note kinds via MCP and SDK with identical saved bytes',
  { skip: !hwp5NoteWasm },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'hwpjs-hwp5-note-create-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const inputPath = resolve('legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp');
    const input = await readFile(inputPath);
    const expectedSha256 = createHash('sha256').update(input).digest('hex');
    const engine = await readFile(hwp5NoteWasm!);
    const tool = documentTools({ wasmPath: resolve(hwp5NoteWasm!) }).find(
      (candidate) => candidate.name === 'apply_document_changes',
    );
    assert.ok(tool);
    for (const [kind, paragraph, unit] of [
      ['footnote', 0, 28],
      ['endnote', 3, 12],
    ] as const) {
      const sdk = await createExperimentalHwp5Editor(engine, input);
      try {
        assert.equal(sdk.supportsNoteCreationAbi(), true);
        sdk.enableHistoryV2();
        const [reference] = sdk.currentSourceReferences(0, {
          first: paragraph,
          count: 1,
        }).references;
        const expectedText = sdk.currentText(reference);
        const payload = { body: '새 주석 😀', resources: { paragraph: 0, character: 0, style: 0 } };
        const result = sdk.insertNote({ reference, start: unit, kind, ...payload });
        assert.equal(result.application, 'applied', JSON.stringify(result));
        assert.equal(result.changed, true);
        const saved = sdk.save({ allowStaleLayout: true }).bytes;
        assert.equal(sdk.undo(), true);
        assert.deepEqual(sdk.save({ allowStaleLayout: true }).bytes, Uint8Array.from(input));
        assert.equal(sdk.redo(), true);
        assert.deepEqual(sdk.save({ allowStaleLayout: true }).bytes, saved);

        const outputPath = join(directory, kind + '.hwp');
        const operation = {
          kind: kind + '-insert',
          coordinates: 'current-transaction',
          selector: { section: 0, paragraph },
          unit,
          expectedText,
          payload,
        };
        const request = {
          inputPath,
          outputPath,
          expectedSha256,
          allowStaleLayout: true,
          operations: [operation],
        };
        const reply = await tool.invoke(
          tool.config.inputSchema.parse(request),
          {} as Parameters<typeof tool.invoke>[1],
        );
        assert.notEqual(reply.isError, true, JSON.stringify(reply));
        assert.deepEqual(await readFile(outputPath), Buffer.from(saved));
        const reopened = await createExperimentalHwp5Editor(engine, saved);
        try {
          const sites = reopened.noteSources(0);
          const site = sites.find(
            (item) => item.paragraph === paragraph && item.current_unit === unit,
          );
          assert.equal(site?.kind, kind);
          assert.equal(site?.number, 2);
          const body = reopened
            .paragraphFlow(0)
            .find((entry) => entry.parent_node === site?.control_node);
          assert.ok(body);
          assert.match(reopened.text(0, body.paragraph), /새 주석 😀\r$/u);
        } finally {
          reopened.close();
        }
        const stalePath = join(directory, kind + '-stale.hwp');
        const stale = tool.config.inputSchema.parse({
          ...request,
          outputPath: stalePath,
          operations: [{ ...operation, expectedText: 'X'.repeat(expectedText.length) }],
        });
        const denied = await tool.invoke(stale, {} as Parameters<typeof tool.invoke>[1]);
        assert.equal(denied.isError, true);
        assert.match(JSON.stringify(denied), /OperationTextPreconditionFailed/);
        await assert.rejects(readFile(stalePath), { code: 'ENOENT' });
      } finally {
        sdk.close();
      }
    }
    assert.deepEqual(await readFile(inputPath), input);
  },
);

const hwp5NoteDeleteWasm = process.env.HWPJS_TEST_HWP5_NOTE_DELETE_WASM;
test(
  'MCP deletes exact HWP5 notes through CLI apply and preserves unrelated notes',
  { skip: !hwp5NoteDeleteWasm },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'hwpjs-hwp5-note-delete-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const inputPath = resolve('legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp');
    const input = await readFile(inputPath);
    const expectedSha256 = createHash('sha256').update(input).digest('hex');
    const engine = await readFile(hwp5NoteDeleteWasm!);
    const tool = documentTools({ wasmPath: resolve(hwp5NoteDeleteWasm!) }).find(
      (candidate) => candidate.name === 'apply_document_changes',
    );
    assert.ok(tool);
    for (const [kind, paragraph, unit] of [
      ['footnote', 0, 20],
      ['endnote', 3, 4],
    ] as const) {
      const sdk = await createExperimentalHwp5Editor(engine, input);
      const outputPath = join(directory, kind + '.hwp');
      const operation = {
        kind: 'note-delete',
        coordinates: 'current-transaction',
        selector: { section: 0, paragraph },
        unit,
        expectedText: sdk.text(0, paragraph),
      };
      try {
        assert.equal(operation.expectedText.charCodeAt(unit), 17);
        sdk.enableHistoryV2();
        const [reference] = sdk.currentSourceReferences(0, {
          first: paragraph,
          count: 1,
        }).references;
        assert.equal(sdk.deleteNote({ reference, start: unit }).application, 'applied');
        const expected = sdk.save({ allowStaleLayout: true }).bytes;
        const base = {
          inputPath,
          outputPath,
          expectedSha256,
          allowStaleLayout: true,
          operations: [operation],
        };
        const result = await tool.invoke(
          tool.config.inputSchema.parse(base),
          {} as Parameters<typeof tool.invoke>[1],
        );
        assert.notEqual(result.isError, true, JSON.stringify(result));
        assert.deepEqual(await readFile(outputPath), Buffer.from(expected));
        const reopened = await createExperimentalHwp5Editor(engine, expected);
        try {
          const sites = reopened.noteSources(0);
          assert.deepEqual(
            sites.filter((site) => site.kind === kind).map((site) => site.number),
            [1],
          );
          assert.deepEqual(
            sites.filter((site) => site.kind !== kind).map((site) => site.number),
            [1, 2],
          );
          assert.equal(reopened.paragraphFlow(0).length, 5);
          assert.equal(
            reopened.text(0, paragraph),
            operation.expectedText.slice(0, unit) + operation.expectedText.slice(unit + 8),
          );
        } finally {
          reopened.close();
        }
        const stalePath = join(directory, kind + '-stale.hwp');
        const stale = tool.config.inputSchema.parse({
          ...base,
          outputPath: stalePath,
          operations: [{ ...operation, expectedText: operation.expectedText + '오래된 원문' }],
        });
        const denied = await tool.invoke(stale, {} as Parameters<typeof tool.invoke>[1]);
        assert.equal(denied.isError, true);
        assert.match(JSON.stringify(denied), /OperationTextPreconditionFailed/);
        await assert.rejects(readFile(stalePath), { code: 'ENOENT' });
      } finally {
        sdk.close();
      }
    }
    assert.deepEqual(await readFile(inputPath), input);
  },
);
