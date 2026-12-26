import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../js/new-document.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { resolveTabDefinition } from '../web/preview/tab-definition-geometry.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const formats = {
  async hwpx(source) {
    const editor = await createHwpxEditor(wasm);
    editor.open(source);
    editor.enableHistoryDefault();
    return {
      editor,
      insert(paragraph, options) {
        const { owner, ...place } = editor.inlineObjectOwner({
          section: 0,
          paragraph: paragraph + 1,
        });
        const expected_text = place.expected_text ?? place.text;
        const target = { section: 0, paragraph: paragraph + 1, owner, unit: 0, expected_text };
        return editor.insertControl({ target, ...options });
      },
      save: () => editor.save(),
    };
  },
  async hwp5(source) {
    const editor = await createExperimentalHwp5Editor(wasm, source);
    editor.enableHistoryDefault();
    return {
      editor,
      insert(paragraph, options) {
        const reference = editor.currentReferences(0, { count: 1024 }).references[paragraph];
        // The marks of the section and its columns stand before the text.
        return editor.insertControl({ reference, start: paragraph ? 0 : 16, ...options });
      },
      save() {
        const saved = editor.save({ allowStaleLayout: true });
        return saved.bytes ?? saved;
      },
    };
  },
};
// The marks of a section and its columns stand in the text of its first paragraph.
const visible = (text) => text.replaceAll('\ufffc', '');
async function show(format, bytes) {
  const reader = createReaderRuntime({ wasmModule });
  const content = (await reader.request({ kind: 'load', format, bytes: bytes.slice() })).content;
  const properties = await reader
    .request({ kind: 'enable' })
    .then(() => reader.request({ kind: 'document-properties' }));
  return { content, ...properties };
}

for (const [format, name] of [
  ['hwpx', 'noori.hwpx'],
  ['hwp5', 'noori.hwp'],
  ['hwpx', null],
  ['hwp5', null],
])
  test(`${format}: ${name ?? '새 문서'}의 문서 정보를 고치고 되돌리고 다시 연다`, async () => {
    const source = name ? fixture(name) : await createNewDocumentBytes(wasm, format);
    const { editor, insert, save } = await formats[format](source);
    const before = editor.documentInfo();
    const documentInfo = {
      title: '제목 <1> & "2"',
      author: '지은이',
      description: '첫 줄\n둘째 줄',
      created: Date.UTC(2020, 1, 29, 3, 4, 5),
    };
    const result = insert(0, { kind: 'document-info', documentInfo });
    assert.equal(result.application, 'applied', result.error);
    const expected = { ...before, ...documentInfo };
    assert.deepEqual(editor.documentInfo(), expected);
    const saved = save();
    editor.undo();
    assert.deepEqual(editor.documentInfo(), before);
    editor.redo();
    assert.deepEqual(editor.documentInfo(), expected);
    assert.deepEqual((await formats[format](saved)).editor.documentInfo(), expected);
    assert.equal(
      insert(0, { kind: 'document-info', documentInfo: { title: '' } }).error,
      undefined,
    );
    assert.equal(editor.documentInfo().title, '');
  });

for (const [format, name] of [
  ['hwpx', 'headerfooter.hwpx'],
  ['hwp5', 'headerfooter.hwp'],
])
  test(`${format}: 구역의 시작 번호와 첫 쪽에서 감출 것을 바꾼다`, async () => {
    const { editor, insert, save } = await formats[format](fixture(name));
    const before = editor.sectionProperties(0);
    const hideFirst = {
      header: true,
      footer: false,
      masterPage: false,
      border: true,
      fill: false,
      pageNumber: true,
    };
    const result = insert(0, {
      kind: 'section-settings',
      sectionSettings: { pageStart: 5, hideFirst, hideEmptyLine: true },
    });
    assert.equal(result.application, 'applied', result.error);
    const expected = { ...before, pageStart: 5, hideFirst, hideEmptyLine: true };
    assert.deepEqual(editor.sectionProperties(0), expected);
    const shown = await show(format, save());
    assert.deepEqual(shown.sections, [expected]);
    editor.undo();
    assert.deepEqual(editor.sectionProperties(0), before);
  });

test('hwpx: 문단부터 새 구역으로 나누고 한 번에 되돌린다', async () => {
  const { editor, insert, save } = await formats.hwpx(fixture('noori.hwpx'));
  const texts = async (bytes) =>
    (await show('hwpx', bytes)).content.paragraphs.map((row) => row.text);
  const source = save();
  const before = await texts(source);
  assert.equal(insert(0, { kind: 'section-break' }).application, 'unapplied');
  const target = (await show('hwpx', source)).content.paragraphs.findIndex(
    (row, index) => index > 0 && !row.tableCell,
  );
  const result = insert(target, { kind: 'section-break' });
  assert.equal(result.application, 'applied', result.error);
  assert.equal(editor.sectionCount(), 2);
  const saved = save();
  const { content, sections } = await show('hwpx', saved);
  assert.equal(sections.length, 2);
  assert.equal(content.paragraphs[target].section, 1);
  assert.deepEqual(await texts(saved), before);
  editor.undo();
  assert.equal(editor.sectionCount(), 1);
  assert.deepEqual(save(), source);
});

test('hwp5: 문단부터 새 구역으로 나누고 한 번에 되돌린다', async () => {
  const { editor, insert, save } = await formats.hwp5(fixture('noori.hwp'));
  const texts = async (bytes) =>
    (await show('hwp5', bytes)).content.paragraphs.map((row) => row.text);
  const source = save();
  const before = await texts(source);
  const { content: shown, sections: old } = await show('hwp5', source);
  assert.equal(insert(0, { kind: 'section-break' }).application, 'unapplied');
  const target = shown.paragraphs.findIndex((row, index) => index > 0 && !row.tableCell);
  const result = insert(target, { kind: 'section-break' });
  assert.equal(result.application, 'applied', result.error);
  assert.equal(editor.sectionCount(), 2);
  const saved = save();
  const { content, sections } = await show('hwp5', saved);
  assert.equal(sections.length, 2);
  assert.deepEqual(sections[1], { ...old[0], section: 1, pageStart: 0 });
  assert.equal(content.paragraphs[target].section, 1);
  assert.deepEqual((await texts(saved)).map(visible), before.map(visible));
  editor.undo();
  assert.equal(editor.sectionCount(), 1);
  assert.deepEqual(save(), source);
  editor.redo();
  assert.equal(editor.sectionCount(), 2);
  assert.deepEqual(save(), saved);
});

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: 상호 참조를 넣는다`, async () => {
    const name = format === 'hwpx' ? 'noori.hwpx' : 'noori.hwp';
    const { editor, insert, save } = await formats[format](fixture(name));
    const crossReference = { object: 'bookmark', content: 'page', name: '첫째', text: '12' };
    const result = insert(1, { kind: 'cross-reference', crossReference });
    assert.equal(result.application, 'applied', result.error);
    const inserted = save();
    const row = (await show(format, inserted)).content.paragraphs[1];
    assert.match(row.text, /12/);
    // The number in the field changes, and the text around it stays.
    const [{ section, paragraph, start, end, command }] = editor.referenceSources().references;
    assert.equal(command, '?첫째;6;0;0;0;');
    const fieldTexts = [{ section, paragraph, start, end, text: '345쪽' }];
    const changed = insert(1, { kind: 'field-texts', fieldTexts });
    assert.equal(changed.application, 'applied', changed.error);
    const saved = save();
    const now = await show(format, saved);
    assert.equal(now.content.paragraphs[1].text, row.text.replace('12', '345쪽'));
    const [after] = editor.referenceSources().references;
    assert.deepEqual([after.command, after.end - after.start], [command, 4]);
    const stale = insert(1, { kind: 'field-texts', fieldTexts });
    assert.equal(stale.application, 'unapplied');
    editor.undo();
    assert.deepEqual(save(), inserted);
    editor.undo();
  });

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: 개요를 가리키는 상호 참조는 그 문단의 번호로 찾는다`, async () => {
    const name = format === 'hwpx' ? 'outline.hwpx' : 'outline.hwp';
    const { editor, insert, save } = await formats[format](fixture(name));
    const source = save();
    const heading = { section: 0, paragraph: 4 };
    const crossReference = { object: 'outline', paragraph: heading, text: '1' };
    const result = insert(1, { kind: 'cross-reference', crossReference });
    assert.equal(result.application, 'applied', result.error);
    const [{ command }] = editor.referenceSources().references;
    const id = Number(/^\?#(\d+);5;1;0;/.exec(command)[1]);
    const { styles } = editor.referenceSources();
    assert.deepEqual(
      styles
        .filter((row) => row.id === id)
        .map(({ section, paragraph }) => ({ section, paragraph })),
      [heading],
    );
    // The heading keeps its number for the next reference.
    const again = insert(2, { kind: 'cross-reference', crossReference });
    assert.equal(again.application, 'applied', again.error);
    assert.equal(editor.referenceSources().references[1].command, command);
    editor.undo();
    editor.undo();
    assert.deepEqual(save(), source);
  });

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: 구역의 개요 번호 모양을 정한다`, async () => {
    const name = format === 'hwpx' ? 'outline.hwpx' : 'outline.hwp';
    const { editor, insert, save } = await formats[format](fixture(name));
    const before = editor.sectionProperties(0);
    const level = (text) => ({ format: 'roman-capital', text });
    const levels = [1, 2, 3, 4, 5, 6, 7].map((number) => level(`<^${number}>`));
    const result = insert(0, { kind: 'numbering', numbering: { levels, outline: true } });
    assert.equal(result.application, 'applied', result.error);
    const { outline } = editor.sectionProperties(0);
    assert.notEqual(outline, before.outline);
    const { content } = await show(format, save());
    const [first] = content.paragraphs.filter((row) => row.numberingLabel);
    assert.equal(first.numberingLabel.text, '<I>');
    editor.undo();
    assert.deepEqual(editor.sectionProperties(0), before);
  });

test('hwpx: 표가 든 문단을 나눈 바로 뒤의 새 문단에 필드를 넣는다', async () => {
  const { editor, insert, save } = await formats.hwpx(fixture('table.hwpx'));
  editor.splitParagraphAnchored({ section: 0, paragraph: 1, atUnit: 1 });
  const crossReference = { object: 'bookmark', content: 'page', name: '첫째', text: '12' };
  const result = insert(1, { kind: 'cross-reference', crossReference });
  assert.equal(result.application, 'applied', result.error);
  const { paragraphs } = (await show('hwpx', save())).content;
  const held = paragraphs.filter((row) => row.text === '12');
  assert.equal(held.length, 1);
  assert.equal(held[0].tableCell ?? null, null);
});

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: 문단에 오른쪽 점선 탭을 준다`, async () => {
    const name = format === 'hwpx' ? 'noori.hwpx' : 'noori.hwp';
    const { editor, insert, save } = await formats[format](fixture(name));
    const before = (await show(format, save())).content.paragraphs[1].tabDefinitionId;
    const tabStop = { position: 40000, leader: 'dash', paragraphs: 1 };
    const result = insert(1, { kind: 'tab-stop', tabStop });
    assert.equal(result.application, 'applied', result.error);
    const row = (await show(format, save())).content.paragraphs[1];
    assert.notEqual(row.tabDefinitionId, before);
    const [stop, ...others] = row.tabDefinition.items;
    assert.deepEqual(others, []);
    assert.equal(stop.kind, 'RIGHT');
    assert.equal(stop.leader, 'DASH');
    editor.undo();
    assert.equal((await show(format, save())).content.paragraphs[1].tabDefinitionId, before);
  });

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: 문단의 탭을 여러 개로 바꾸고 모두 없앤다`, async () => {
    const name = format === 'hwpx' ? 'noori.hwpx' : 'noori.hwp';
    const { insert, save } = await formats[format](fixture(name));
    const stops = [{ position: 5000 }, { position: 20000, align: 'decimal', leader: 'dash' }];
    const read = async () => (await show(format, save())).content.paragraphs[1].tabDefinition;
    const set = (tabStop) => insert(1, { kind: 'tab-stop', tabStop });
    assert.equal(set({ stops, autoRight: true }).application, 'applied');
    const { state, autoLeft, autoRight, ...tabs } = resolveTabDefinition(
      await read(),
      (await read()).id,
    );
    assert.deepEqual([state, autoLeft, autoRight], ['resolved', false, true]);
    assert.deepEqual(
      tabs.stops.map(({ position, type, leader }) => [Math.round(position * 75), type, leader]),
      [
        [5000, 'LEFT', 'NONE'],
        [20000, 'DECIMAL', 'DASH'],
      ],
    );
    assert.equal(set({ stops: [] }).application, 'applied');
    assert.deepEqual((await read()).items, []);
    assert.throws(() => set({ stops: stops.toReversed() }));
  });
