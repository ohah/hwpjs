import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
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
test(
  'MCP inserts and deletes both note kinds through CLI apply, saving and reopening each result',
  { skip: !wasm },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'hwpjs-cli-note-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const inputPath = resolve('legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwpx');
    const input = await readFile(inputPath);
    const expectedSha256 = createHash('sha256').update(input).digest('hex');
    const engine = await readFile(wasm!);
    const tool = documentTools({ wasmPath: resolve(wasm!) }).find(
      (candidate) => candidate.name === 'apply_document_changes',
    );
    assert.ok(tool);
    for (const kind of ['footnote-insert', 'endnote-insert'] as const) {
      const note = operation(kind);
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
        assert.match(sdk.anchorText(0, originalAddress + 1), new RegExp(note.payload.body, 'u'));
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
        assert.ok(!reopened.anchorText(0, originalAddress + 1).includes(note.payload.body));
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
