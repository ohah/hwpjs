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

async function setUp(format, name = 'noori') {
  const { first, open, save, insert } = formats[format];
  const source = fixture(`${name}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`);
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
  const numbers = async () =>
    Object.fromEntries(
      (await load(save(editor))).paragraphs
        .filter((row) => row.section === 0 && row.numberingLabel)
        .map((row) => [row.paragraph, row.numberingLabel.text]),
    );
  return {
    numbers,
    editor,
    source,
    load,
    read,
    save: () => save(editor),
    reopen: () => open(save(editor)),
    insert: (paragraph, options) => insert(editor, paragraph, options),
    heading: body.find((row) => row.text.startsWith('□ 과학기술'))?.paragraph,
    item: body.find((row) => /^\s*o /.test(row.text))?.paragraph,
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

  test(`${format}: a style takes another name or goes away`, async () => {
    const { editor, source, read, save, reopen, insert, heading, item } = await setUp(format);
    const named = (target) => target.atomicFormattingCapabilities().styles;
    const style = (target, paragraph) => {
      const [id] = read(target, paragraph, ['paragraph.style']);
      return named(target).find((row) => row.id === id).name;
    };
    const [base] = named(editor);
    for (const [paragraph, name] of [
      [heading, '가'],
      [item, '나'],
    ])
      assert.equal(
        insert(paragraph, { kind: 'paragraph-style', paragraphStyle: { name } }).error,
        undefined,
      );
    const two = named(editor);
    const { id } = two.find((row) => row.name === '가');
    const taken = insert(item, { kind: 'paragraph-style', paragraphStyle: { id, name: '나' } });
    assert.deepEqual([taken.application, taken.error], ['unapplied', 'StyleNameExists']);
    const renamed = insert(item, {
      kind: 'paragraph-style',
      paragraphStyle: { id, name: '<다> & 라' },
    });
    assert.equal(renamed.application, 'applied', renamed.error);
    assert.equal(style(editor, heading), '<다> & 라');
    assert.equal(style(await reopen(), heading), '<다> & 라');

    const first = insert(item, {
      kind: 'paragraph-style',
      paragraphStyle: { id: base.id, remove: true },
    });
    assert.deepEqual([first.application, first.error], ['unapplied', 'StyleNotRemovable']);
    const kept = read(editor, item, looks);
    const removed = insert(item, { kind: 'paragraph-style', paragraphStyle: { id, remove: true } });
    assert.equal(removed.application, 'applied', removed.error);
    for (const target of [editor, await reopen()]) {
      assert.deepEqual(
        named(target).map((row) => row.name),
        two.map((row) => row.name).filter((name) => name !== '가'),
      );
      assert.deepEqual([style(target, heading), style(target, item)], [base.name, '나']);
      assert.deepEqual(read(target, item, looks), kept);
    }
    // The paragraph looks like one that was given the first style.
    const after = read(editor, heading, looks);
    editor.undo();
    editor.undo();
    editor.undo();
    editor.undo();
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
    insert(heading, { kind: 'paragraph-style', paragraphStyle: { name: '가' } });
    assert.notDeepEqual(read(editor, heading, looks), after);
  });

  test(`${format}: a numbering changes and numbers begin again`, async () => {
    const { editor, source, load, save, insert, numbers } = await setUp(format, 'lists');
    const before = await numbers();
    const [first, second, , , inner, next] = Object.keys(before).map(Number);
    assert.deepEqual(
      [first, second, inner, next].map((at) => before[at]),
      ['1.', '2.', '가.', '나.'],
    );
    const restart = (paragraph, value) =>
      insert(paragraph, { kind: 'numbering', numbering: { restart: value } });
    assert.equal(restart(inner, 9).application, 'applied');
    // The level above and the other lists go on.
    assert.deepEqual(await numbers(), { ...before, [inner]: '자.', [next]: '차.' });
    editor.undo();
    assert.equal(restart(second, 7).application, 'applied');
    const again = await numbers();
    const own = Object.keys(before)
      .filter((at) => /^\d\.$/.test(before[at]))
      .slice(0, 5);
    assert.deepEqual(
      own.map((at) => again[at]),
      ['1.', '7.', '8.', '9.', '10.'],
    );
    editor.undo();
    const plain = restart(0, 1);
    assert.deepEqual([plain.application, plain.error], ['unapplied', 'ParagraphNotNumbered']);

    const { numberingDefinitions, paragraphs } = await load(source);
    const { paragraphShape } = paragraphs.find((row) => row.paragraph === first);
    const id = paragraphShape.heading?.id ?? paragraphShape.headingId;
    const saved = numberingDefinitions.find((row) => row.id === id).levels.slice(0, 3);
    assert.deepEqual(
      saved.map((level) => Object.values(level)),
      [
        ['DIGIT', '^1.', 1],
        ['HANGUL_SYLLABLE', '^2.', 1],
        ['DIGIT', '^3)', 1],
      ],
    );
    const levels = Array.from({ length: 7 }, (_, index) => ({
      format: index ? 'hangul-jamo' : 'roman-capital',
      text: `<^${index + 1}>`,
      start: index ? 1 : 3,
    }));
    const changed = insert(first, { kind: 'numbering', numbering: { id, levels } });
    assert.equal(changed.application, 'applied', changed.error);
    const now = await numbers();
    assert.deepEqual(
      [first, second, inner, next].map((at) => now[at]),
      ['<III>', '<IV>', '<ㄱ>', '<ㄴ>'],
    );
    editor.undo();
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
    { kind: 'paragraph-style', paragraphStyle: { id: 1, remove: false } },
    { kind: 'paragraph-style', paragraphStyle: { id: 1, name: 'a', remove: true } },
    { kind: 'numbering', numbering: { restart: 0 } },
    { kind: 'numbering', numbering: { restart: 1, id: 1 } },
    { kind: 'numbering', numbering: { levels: [level] } },
    { kind: 'numbering', numbering: { levels: Array(7).fill(level) } },
    { kind: 'columns', columns: { count: 3, widths: [{ width: 1 }, { width: 1 }] } },
    { kind: 'columns', columns: { count: 2, widths: [{ width: 1 }, { width: 100000 }] } },
  ])
    assert.throws(() => checkedControlInsertOptions(options), /Invalid/);
});
