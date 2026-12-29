import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fitPicture } from '../web/preview/html-picture.mjs';
import { blocksFromHtml, fitColumns } from '../web/preview/html-table.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { caretLook } from '../web/preview/styled-clipboard.mjs';
import { sourceTextChange } from '../web/preview/text-offsets.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
// As much of a parsed document as the reader looks at.
const element = (localName, attributes, ...children) => {
  const childNodes = children.map((child) =>
    typeof child === 'string' ? { nodeType: 3, data: child } : child,
  );
  return {
    nodeType: 1,
    localName,
    childNodes,
    children: childNodes.filter((child) => child.nodeType === 1),
    getAttribute: (name) => attributes[name] ?? null,
    querySelector: () => childNodes[0] ?? null,
  };
};
const read = (nodes, style = '') =>
  blocksFromHtml(
    '<table><img src="data:image/png;base64,">',
    class {
      parseFromString() {
        return {
          body: element('body', {}, ...nodes),
          querySelectorAll: () => (style ? [{ textContent: style }] : []),
        };
      }
    },
  );
const shown = (cell) => cell.lines.map((line) => line.runs.map((run) => run.text).join(''));
const td = (attributes, ...children) => element('td', attributes, ...children);
const tr = (...cells) => element('tr', {}, ...cells);
const scores = () =>
  element(
    'table',
    {},
    element(
      'thead',
      {},
      element(
        'tr',
        { style: 'background:#dbeafe' },
        element('th', { rowspan: '2' }, '이름'),
        element('th', { colspan: '2' }, '점수'),
      ),
      tr(element('th', {}, '국어'), element('th', {}, '수학')),
    ),
    element(
      'tbody',
      {},
      tr(
        td({}, '하나', element('br', {}), '둘째 줄'),
        td({ align: 'right' }, '90'),
        td({}, '\t85'),
      ),
    ),
  );

test('a table keeps its cells with their spans, looks and fills', () => {
  const [before, { table }, after] = read([
    element('p', {}, '앞'),
    scores(),
    element('p', {}, '뒤'),
  ]);
  assert.deepEqual([shown(before), shown(after)], [['앞'], ['뒤']]);
  assert.deepEqual([table.rows, table.columns], [3, 3]);
  assert.deepEqual(
    table.cells.map(({ row, column, rowSpan, columnSpan }) => [row, column, rowSpan, columnSpan]),
    [
      [0, 0, 2, 1],
      [0, 1, 1, 2],
      [1, 1, 1, 1],
      [1, 2, 1, 1],
      [2, 0, 1, 1],
      [2, 1, 1, 1],
      [2, 2, 1, 1],
    ],
  );
  const [name, , , , one, number] = table.cells;
  assert.deepEqual(shown(one), ['하나', '둘째 줄']);
  assert.equal(name.fill, 0xdbeafe);
  assert.equal(name.lines[0].runs[0].character.bold, true);
  assert.equal(name.lines[0].shape.look.alignment, 'CENTER');
  assert.equal(number.lines[0].shape.look.alignment, 'RIGHT');
  // Without a border anywhere the table gets the usual ones.
  assert.ok(table.cells.every((cell) => cell.edges === null));
});

test('borders and widths come from the rules of a spreadsheet', () => {
  const [{ table }] = read(
    [
      element(
        'table',
        { width: '200' },
        element('col', { width: '72' }),
        element('col', { style: 'width:96pt' }),
        tr(td({ class: 'xl65', align: 'right' }, '1'), td({}, '가')),
        tr(td({}, '나')),
      ),
    ],
    'td {border:none; text-align:general;} .xl65 {border:.5pt solid windowtext; border-right:2pt dashed #ff0000;}',
  );
  const thin = { style: 'SOLID', width: 12, color: 0 },
    red = { style: 'DASH', width: 70, color: 0xff0000 };
  assert.deepEqual(table.cells[0].edges, [thin, red, thin, thin]);
  // The cells beside it draw the same lines.
  assert.deepEqual(table.cells[1].edges, [red, null, null, null]);
  assert.deepEqual(table.cells[2].edges, [null, null, thin, null]);
  assert.equal(table.cells[0].lines[0].shape.look.alignment, 'RIGHT');
  assert.equal(table.cells.length, 4, 'a short row is filled up');
  assert.deepEqual(table.widths, [5400, 9600]);
  assert.deepEqual(fitColumns(table, 42520, 1000), [5400, 9600]);
  assert.deepEqual(fitColumns(table, 7500, 1000), [2700, 4800]);
  assert.deepEqual(
    fitColumns({ ...table, widths: [{ percent: 25 }, null] }, 40000, 1000),
    [10000, 2200],
  );
});

test('one cell alone and a table for the layout of a page are text', () => {
  assert.equal(read([element('table', {}, tr(td({}, '하나')))]), null);
  const [text, inner] = read([element('table', {}, tr(td({}, '왼쪽'), td({}, scores())))]);
  assert.deepEqual(shown(text), ['왼쪽']);
  assert.equal(inner.table.cells.length, 7);
});

// One pixel.
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const image = (attributes) =>
  element('img', { src: `data:image/png;base64,${PNG}`, ...attributes });

test('a picture comes with the HTML, and none from an address', () => {
  const [before, { picture }, after] = read([
    element('p', {}, '앞', image({ width: '40', style: 'height:30px' }), '뒤'),
  ]);
  assert.deepEqual([shown(before), shown(after)], [['앞'], ['뒤']]);
  const { pixels, mime, width, height } = picture;
  assert.deepEqual(
    [pixels, mime, width, height],
    [{ width: 1, height: 1 }, 'image/png', 3000, 2250],
  );
  assert.deepEqual(fitPicture(picture, { room: 1500, tall: 9000 }), { width: 1500, height: 1125 });
  assert.equal(read([image({ src: 'https://example.com/a.png' })]), null);
  assert.equal(read([image({ src: 'data:image/png;base64,AAAA' })]), null);
});

const fixtures = 'legacy/rust/crates/hwp-core/tests/fixtures/';
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  const document = { content: null };
  document.send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    if (reply.content?.paragraphs) document.content = reply.content;
    return reply;
  };
  await document.send({ kind: 'load', format, bytes });
  await document.send({ kind: 'enable' });
  document.texts = () => document.content.paragraphs.map((row) => row.text);
  document.save = async () => {
    const allow = format === 'hwp5' ? { allowStaleLayout: true } : {};
    return new Uint8Array((await document.send({ kind: 'save', ...allow })).bytes);
  };
  document.paste = async (blocks, paragraph) => {
    const row = document.content.paragraphs.find((item) => item.paragraph === paragraph),
      unit = row.text.length;
    const base = caretLook(document.content, { section: 0, paragraph, unit });
    const { object, bytes: source } = await document.send({
      kind: 'compose-tables',
      base,
      blocks: blocks.map(({ table, ...block }) =>
        table
          ? { table: { ...table, widths: fitColumns(table, 42520, base.character.size) } }
          : block,
      ),
    });
    const { capabilities } = await document.send({ kind: 'document-insert-capabilities' });
    await document.send({
      kind: 'insert-document',
      section: 0,
      paragraph,
      unit: sourceTextChange({ startUnit: unit, endUnit: unit }, row.sourceOffsets).startUnit,
      ...(row.currentReference && { reference: row.currentReference }),
      binding: capabilities.binding,
      bytes: source,
      ...(object && { object }),
    });
  };
  return document;
}
for (const format of ['hwp5', 'hwpx']) {
  const file = `${fixtures}charshape.${format === 'hwp5' ? 'hwp' : 'hwpx'}`;
  const cells = ['이름', '점수', '국어', '수학', '하나', '둘째 줄', '90', '85'];
  test(`${format}: a table goes into the text at the caret, and out in one step`, async () => {
    const document = await open(format, new Uint8Array(readFileSync(file)));
    const before = document.texts();
    await document.paste(read([scores()]), 1);
    const after = document.texts();
    assert.equal(after[1], `${before[1]}\ufffc`);
    assert.deepEqual(after.slice(2, 10), cells);
    const again = await open(format, await document.save());
    assert.deepEqual(again.texts(), after);
    const [table] = again.content.tables;
    assert.deepEqual(
      table.cells.map(({ rowSpan, columnSpan }) => [rowSpan, columnSpan]).slice(0, 3),
      [
        [2, 1],
        [1, 2],
        [1, 1],
      ],
    );
    const bold = (text) => {
      const row = again.content.paragraphs.find((item) => item.text === text);
      const { charShapeId } = row.characterRanges[0];
      return again.content.characterShapes.find((shape) => shape.id === charShapeId).bold;
    };
    assert.deepEqual([bold('이름'), bold('90')], [true, false]);
    await document.send({ kind: 'undo' });
    assert.deepEqual(document.texts(), before);
  });
  test(`${format}: the color of a cell stays the one of the page`, async () => {
    const document = await open(format, new Uint8Array(readFileSync(file)));
    await document.paste(
      read([element('table', {}, tr(td({ style: 'color:#c00000' }, '빨강'), td({}, '검정')))]),
      1,
    );
    const { paragraphs, characterTextColors } = (await open(format, await document.save())).content;
    const color = (text) => {
      const { charShapeId } = paragraphs.find((row) => row.text === text).characterRanges[0];
      return characterTextColors.find(({ id }) => id === charShapeId).color;
    };
    assert.deepEqual([color('빨강'), color('검정')], [0xc00000, 0]);
  });
  test(`${format}: text around the tables comes in its order`, async () => {
    const document = await open(format, new Uint8Array(readFileSync(file)));
    const before = document.texts();
    await document.paste(
      read([element('p', {}, '앞'), scores(), element('p', {}, '뒤'), scores()]),
      1,
    );
    assert.deepEqual(document.texts().slice(2, 22), [
      '앞',
      '\ufffc',
      ...cells,
      '뒤',
      '\ufffc',
      ...cells,
    ]);
    const after = document.texts();
    const again = await open(format, await document.save());
    assert.deepEqual(again.texts(), after);
    assert.equal(again.content.tables.length, 2);
    for (const table of again.content.tables) {
      assert.deepEqual(
        table.cells.slice(0, 2).map(({ rowSpan, columnSpan }) => [rowSpan, columnSpan]),
        [
          [2, 1],
          [1, 2],
        ],
      );
    }
    await document.send({ kind: 'undo' });
    assert.deepEqual(document.texts(), before);
    await document.send({ kind: 'redo' });
    assert.deepEqual(document.texts(), after);
  });
  test(`${format}: pictures go in alone and between text`, async () => {
    const document = await open(format, new Uint8Array(readFileSync(file)));
    const before = document.texts();
    await document.paste(read([image({ width: '40' })]), 1);
    assert.equal(document.texts()[1], `${before[1]}\ufffc`);
    await document.send({ kind: 'undo' });
    await document.paste(read([element('p', {}, '앞', image({ width: '40' }), '뒤')]), 1);
    assert.deepEqual(document.texts().slice(2, 5), ['앞', '\ufffc', '뒤']);
    const again = await open(format, await document.save());
    assert.deepEqual(again.texts(), document.texts());
    await document.send({ kind: 'undo' });
    assert.deepEqual(document.texts(), before);
  });
}
