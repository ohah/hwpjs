// Styles, numberings and columns of their own width that the insert command makes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkedControlInsertOptions } from '../js/control-insert.mjs';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));

const formats = {
  hwpx: {
    first: 1,
    async open(bytes) {
      const editor = await createHwpxEditor(wasm);
      editor.open(bytes);
      return editor;
    },
    save: (editor) => editor.save(),
    insert(editor, paragraph, options) {
      const { owner, ...place } = editor.inlineObjectOwner({
        section: 0,
        paragraph: paragraph + 1,
      });
      const expected_text = place.expected_text ?? place.text;
      const target = { section: 0, paragraph: paragraph + 1, owner, unit: 0, expected_text };
      return editor.insertControl({ target, ...options });
    },
  },
  hwp5: {
    first: 0,
    open: (bytes) => createExperimentalHwp5Editor(wasm, bytes),
    save(editor) {
      const saved = editor.save({ allowStaleLayout: true });
      return saved.bytes ?? saved;
    },
    insert(editor, paragraph, options) {
      const { references } = editor.currentReferences(0, { count: 1024 });
      return editor.insertControl({ reference: references[paragraph], start: 0, ...options });
    },
  },
};
const looks = ['paragraph.margins.left', 'paragraph.margins.indent', 'character.size'];

async function setUp(format) {
  const { first, open, save, insert } = formats[format];
  const source = fixture(`noori.${format === 'hwp5' ? 'hwp' : 'hwpx'}`);
  const editor = await open(source);
  editor.enableHistoryDefault();
  const load = async (bytes) =>
    (
      await createReaderRuntime({ wasmModule }).request({
        kind: 'load',
        format,
        bytes: new Uint8Array(bytes),
      })
    ).content;
  const { paragraphs } = await load(source);
  const read = (target, paragraph, fields) => {
    const { observations } = target.queryFormatting({
      schemaVersion: 1,
      binding: target.atomicFormattingCapabilities().binding,
      selectors: [
        {
          kind: 'original-paragraph',
          section: 0,
          paragraph: first + paragraph,
          ranges: [{ startUnit: 0, endUnit: 1 }],
        },
      ],
      fields,
    });
    return fields.map((field) => observations.aggregate[field]?.value);
  };
  const body = paragraphs.filter((row) => !row.tableCell && !row.drawingText);
  return {
    editor,
    source,
    load,
    read,
    save: () => save(editor),
    reopen: () => open(save(editor)),
    insert: (paragraph, options) => insert(editor, paragraph, options),
    heading: body.find((row) => row.text.startsWith('□ 과학기술')).paragraph,
    item: body.find((row) => /^\s*o /.test(row.text)).paragraph,
  };
}

for (const format of Object.keys(formats)) {
  test(`${format}: a style takes the shape of a paragraph and brings it to others`, async () => {
    const { editor, source, read, save, reopen, insert, heading, item } = await setUp(format);
    const named = () => editor.atomicFormattingCapabilities().styles;
    const before = named();
    const options = { kind: 'paragraph-style', paragraphStyle: { name: '새 모양 & 1' } };
    const made = insert(heading, options);
    assert.deepEqual([made.application, made.controlCaret], ['applied', null], made.error);
    assert.equal(named().length, before.length + 1);
    const { id } = named().find((style) => style.name === '새 모양 & 1');
    assert.deepEqual(read(editor, heading, ['paragraph.style']), [id]);
    const again = insert(item, options);
    assert.deepEqual([again.application, again.error], ['unapplied', 'StyleNameExists']);

    const wanted = read(editor, item, looks);
    assert.notDeepEqual(read(editor, heading, looks), wanted);
    const changed = insert(item, { kind: 'paragraph-style', paragraphStyle: { id } });
    assert.equal(changed.application, 'applied', changed.error);
    const reopened = await reopen();
    for (const target of [editor, reopened]) {
      for (const paragraph of [heading, item])
        assert.deepEqual(read(target, paragraph, ['paragraph.style', ...looks]), [id, ...wanted]);
      assert.equal(target.atomicFormattingCapabilities().styles.length, before.length + 1);
    }
    editor.undo();
    editor.undo();
    assert.deepEqual(named(), before);
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
  });

  test(`${format}: a numbering is added and numbers the paragraphs`, async () => {
    const { editor, source, read, save, reopen, insert, heading } = await setUp(format);
    const { numberings } = editor.atomicFormattingCapabilities();
    const levels = Array.from({ length: 7 }, (_, index) => ({
      format: index ? 'digit' : 'circled-digit',
      text: `<^${index + 1}>`,
    }));
    const made = insert(heading, { kind: 'numbering', numbering: { levels, paragraphs: 2 } });
    assert.equal(made.application, 'applied', made.error);
    const reopened = await reopen();
    for (const target of [editor, reopened]) {
      const now = target.atomicFormattingCapabilities().numberings;
      const [id] = now.filter((value) => !numberings.includes(value));
      assert.equal(now.length, numberings.length + 1);
      for (const paragraph of [heading, heading + 1])
        assert.deepEqual(read(target, paragraph, ['paragraph.bullet']), [
          { kind: 'number', id, level: 0 },
        ]);
    }
    editor.undo();
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
  });

  test(`${format}: columns keep widths of their own`, async () => {
    const { editor, source, load, save, insert, heading } = await setUp(format);
    const columns = {
      count: 2,
      line: 'solid',
      widths: [{ width: 60, gap: 8 }, { width: 100 }],
    };
    const made = insert(heading, { kind: 'columns', columns });
    assert.equal(made.application, 'applied', made.error);
    const content = await load(save());
    const sizes =
      format === 'hwp5'
        ? content.columnDisplaySources[0].columns
        : content.paragraphFlows.flatMap((flow) => flow.column_changes ?? [])[0].declaration.sizes;
    assert.deepEqual(
      sizes.map(({ width, gap }) => [width, gap]),
      [
        [11703, 1560],
        [19505, 0],
      ],
    );
    editor.undo();
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
  });
}

test('definitions that make no sense are refused before the engine sees them', () => {
  const level = { format: 'digit', text: '^1.' };
  for (const options of [
    { kind: 'paragraph-style', paragraphStyle: {} },
    { kind: 'paragraph-style', paragraphStyle: { name: ' ' } },
    { kind: 'paragraph-style', paragraphStyle: { name: 'a', id: 1 } },
    { kind: 'numbering', numbering: { levels: [level] } },
    { kind: 'numbering', numbering: { levels: Array(7).fill(level) } },
    { kind: 'columns', columns: { count: 3, widths: [{ width: 1 }, { width: 1 }] } },
    { kind: 'columns', columns: { count: 2, widths: [{ width: 1 }, { width: 100000 }] } },
  ])
    assert.throws(() => checkedControlInsertOptions(options), /Invalid/);
});
