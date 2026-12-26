import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const resources = { paragraph: 0, character: 0, style: 0 };
const numberFormat = {
  number_type: 'DIGIT',
  user_char: '',
  prefix_char: '',
  suffix_char: ')',
  superscript: false,
};
const address = 'https://example.org/';
// An object or a mark takes eight units of the stored text of HWP5.
const stored = (text, unit) => unit + 7 * (text.slice(0, unit).match(/[\ufffc«»]/g)?.length ?? 0);

const formats = {
  async hwpx(source) {
    const editor = await createHwpxEditor(wasm);
    editor.open(source);
    editor.enableHistoryDefault();
    const target = ({ paragraph }, unit) => {
      const { owner, ...place } = editor.inlineObjectOwner({
        section: 0,
        paragraph: paragraph + 1,
      });
      const expected_text = place.expected_text ?? place.text;
      return { section: 0, paragraph: paragraph + 1, owner, unit, expected_text };
    };
    return {
      undo: () => editor.undo(),
      save: () => editor.save(),
      insert: (row, unit, options) =>
        editor.insertControl({ target: target(row, unit), ...options }),
      grid: (request) => editor.editSourceTableGrid(request),
      note: (row, unit, body) =>
        editor.insertNote({
          target: target(row, unit),
          kind: 'foot',
          resources,
          format: numberFormat,
          body,
        }),
      deleteNote: (row, unit) => editor.deleteNote({ target: target(row, unit) }),
      link({ paragraph }, start, end) {
        const range = { start, end };
        const place = { operation: 'insert', section: 0, paragraph: paragraph + 1, range };
        return editor.applyHyperlink({ witness: editor.hyperlinkOptions(place), url: address });
      },
    };
  },
  async hwp5(source) {
    const editor = await createExperimentalHwp5Editor(wasm, source);
    editor.enableHistoryDefault();
    const at = ({ paragraph }) =>
      editor.currentReferences(0, { count: 1024 }).references[paragraph];
    const place = (row, unit) => ({ reference: at(row), start: stored(row.text, unit) });
    return {
      undo: () => editor.undo(),
      save() {
        const saved = editor.save({ allowStaleLayout: true });
        return saved.bytes ?? saved;
      },
      insert: (row, unit, options) => editor.insertControl({ ...place(row, unit), ...options }),
      grid: (request) => editor.editSourceTableGrid({ ...request, layout: 'observed8' }),
      note: (row, unit, body) =>
        editor.insertNote({ ...place(row, unit), kind: 'footnote', body, resources }),
      deleteNote: (row, unit) => editor.deleteNote(place(row, unit)),
      link(row, start, end) {
        const label = row.text.slice(start, end);
        const units = { startUnit: stored(row.text, start), endUnit: stored(row.text, end) };
        return editor.insertWebHyperlink({ reference: at(row), ...units, label, address });
      },
    };
  },
};

for (const [format, create] of Object.entries(formats)) {
  const open = async (name) => {
    const source = fixture(`${name}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`);
    const document = await create(source);
    const content = async () => {
      const load = { kind: 'load', format, bytes: new Uint8Array(document.save()) };
      return (await createReaderRuntime({ wasmModule }).request(load)).content;
    };
    const unchanged = () =>
      assert.deepEqual(Buffer.from(document.save()), Buffer.from(source), 'undo');
    return { ...document, content, unchanged };
  };

  test(`${format}: a table cell takes what stands in a line`, async () => {
    const document = await open('noori');
    const before = await document.content();
    const cell = before.paragraphs.find((row) => row.tableCell && /^[가-힣]{4}$/.test(row.text));
    const picture = before.pictures.find((row) => before.paragraphs[row.paragraph]?.tableCell);
    const box = { width: 3000, height: 2000, inLine: true };
    const [first, second] = [cell.text.slice(0, 2), cell.text.slice(2)];
    for (const [options, paragraphs] of [
      [{ kind: 'rectangle', box }, 0],
      [{ kind: 'triangle', box }, 0],
      [{ kind: 'textbox', box }, 1],
    ]) {
      const result = document.insert(cell, 2, options);
      assert.equal(result.application, 'applied', result.error);
      const after = await document.content();
      const row = after.paragraphs[cell.paragraph];
      assert.equal(row.text, `${first}\ufffc${second}`);
      assert.deepEqual(row.tableCell.row, cell.tableCell.row);
      assert.equal(after.paragraphs.length, before.paragraphs.length + paragraphs);
      document.undo();
      document.unchanged();
    }
    const mark = document.insert(cell, 2, { kind: 'bookmark', bookmark: { name: '칸' } });
    assert.equal(mark.application, 'applied', mark.error);
    document.undo();

    const host = before.paragraphs[picture.paragraph];
    const named = document.insert(host, picture.anchorUnit, { kind: 'caption', caption: {} });
    assert.equal(named.application, 'applied', named.error);
    const captioned = await document.content();
    assert.match(captioned.paragraphs[named.controlCaret.paragraph].text, /^그림 \ufffc $/);
    if (format === 'hwp5') {
      // The line of the picture takes the room of its caption along.
      const layout = layoutHwp5PageContent(captioned, () => ({ width: 9, height: 13 }));
      assert.equal(layout.state, 'paginated', layout.error);
    }
    document.undo();

    // What belongs to a page or a section stays out of cells.
    const area = { width: 4000, height: 4000 };
    for (const options of [
      { kind: 'header', area },
      { kind: 'page-number', pageNumber: { position: 'none' } },
      { kind: 'rectangle', box: { width: 3000, height: 2000, x: 0, y: 0 } },
    ])
      assert.equal(document.insert(cell, 2, options).application, 'unapplied', options.kind);
    document.unchanged();
  });

  test(`${format}: a note in a cell counts along and is deleted again`, async () => {
    const document = await open('noori');
    const before = await document.content();
    const cell = before.paragraphs.find((row) => row.tableCell && /^[가-힣]{4}$/.test(row.text));
    const later = before.paragraphs.findLast(
      (row) => !row.tableCell && !row.drawingText && /^[^\ufffc]{12}/.test(row.text),
    );
    for (const [row, body] of [
      [later, '뒤 주석'],
      [cell, '칸 주석'],
    ]) {
      const result = document.note(row, 2, body);
      assert.equal(result.application, 'applied', result.error);
    }
    const { paragraphs } = await document.content();
    const numbers = Object.fromEntries(
      paragraphs
        .filter((row) => row.text.endsWith('주석'))
        .map((row) => [
          row.text.replace('\ufffc', '').trim(),
          (row.automaticNumbers[0] ?? row.automaticNumberPrefixes[0]).source.values.num,
        ]),
    );
    assert.equal(numbers['칸 주석'], 1);
    assert.equal(numbers['뒤 주석'], 2);
    const row = paragraphs[cell.paragraph];
    assert.equal(row.text[2], '\ufffc');
    const removed = document.deleteNote(row, 2);
    assert.equal(removed.application ?? (removed.changed && 'applied'), 'applied', removed.error);
    assert.equal((await document.content()).paragraphs[cell.paragraph].text, cell.text);
    for (let left = 3; left > 0; left--) document.undo();
    document.unchanged();
  });

  test(`${format}: a table with a note, a memo or a click field in a cell takes a row`, async () => {
    const document = await open('noori');
    const before = await document.content();
    const cell = before.paragraphs.find((row) => row.tableCell && /^[가-힣]{4}$/.test(row.text));
    const table = before.tables.find(({ cells }) =>
      cells.some(({ paragraphs }) => paragraphs.includes(cell.paragraph)),
    );
    const clickField = { length: 1, name: '이름', guide: '안내' };
    for (const add of [
      () => document.note(cell, 2, '주석'),
      () => document.insert(cell, 2, { kind: 'memo', memo: { length: 1 } }),
      () => document.insert(cell, 2, { kind: 'click-field', clickField }),
    ]) {
      const added = add();
      assert.equal(added.application, 'applied', added.error);
      const place = (await document.content()).tables.find(
        ({ anchorUnit, hostParagraph }) =>
          anchorUnit === table.anchorUnit && hostParagraph === table.hostParagraph,
      );
      document.grid({
        section: 0,
        tableNode: place.tableNode,
        expectedRows: place.rows,
        expectedColumns: place.columns,
        action: 'insert-row',
        index: 1,
      });
      const { paragraphs, tables } = await document.content();
      assert.ok(tables.some(({ rows }) => rows === place.rows + 1));
      assert.equal(paragraphs[cell.paragraph].text.replace(/[«»\ufffc]/g, ''), cell.text);
      document.undo();
      document.undo();
      document.unchanged();
    }
  });

  for (const [name, kind] of [
    ['headerfooter', /header|footer/],
    ['textbox', /textbox|drawing|text/],
    ['footnote-endnote', /footnote/],
  ])
    test(`${format}: the text of ${name} takes a link`, async () => {
      const document = await open(name);
      const { paragraphs } = await document.content();
      const row = paragraphs.find(
        (item) =>
          (item.drawingText || kind.test(item.selectionOwner ?? '')) &&
          !/:body$|table/.test(item.selectionOwner ?? '') &&
          /[가-힣a-z]{2}/i.test(item.text),
      );
      const start = row.text.search(/[가-힣a-z]{2}/i);
      const result = document.link(row, start, start + 2);
      assert.equal(result.changed, true, result.error);
      const linked = (await document.content()).paragraphs[row.paragraph];
      assert.equal(linked.text.replace(/[«»\ufffc]/g, ''), row.text.replace('\ufffc', ''));
      document.undo();
      document.unchanged();
    });

  test(`${format}: a header changes the pages that show it`, async () => {
    const document = await open('headerfooter');
    const applied = (content, row) =>
      format === 'hwp5'
        ? content.pageAreaSources.find(
            (source) =>
              source.list_node ===
              content.currentParagraphFlows.find((flow) => flow.paragraph === row.paragraph)
                .list_node,
          ).control_attributes & 3
        : content.paragraphFlows.find((flow) => flow.paragraph === row.paragraph).page_area.apply;
    const before = await document.content();
    const body = before.paragraphs.find((row) => row.selectionOwner.endsWith(':body'));
    const area = before.paragraphs.find((row) => /header/.test(row.selectionOwner));
    const change = (paragraph, pages) =>
      document.insert(body, body.text.length, {
        kind: 'page-area-pages',
        pageAreaPages: { paragraph, pages },
      });
    const old = applied(before, area);
    const result = change(area.paragraph, 'odd');
    assert.deepEqual([result.application, result.controlCaret], ['applied', null], result.error);
    const after = await document.content();
    assert.notEqual(applied(after, area), old);
    assert.equal(applied(after, area), format === 'hwp5' ? 2 : 'odd');
    assert.equal(after.paragraphs.length, before.paragraphs.length);
    assert.equal(change(body.paragraph, 'even').error, 'MissingPageArea');
    document.undo();
    document.unchanged();
  });
}
