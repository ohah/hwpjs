import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { floatingObjects, groupAround } from '../web/preview/object-arrangement.mjs';
import { objectMovePlacement } from '../web/preview/object-move-geometry.mjs';
import { filledMatrix } from '../web/preview/cell-block-fill.mjs';
import { blockFormulas, columnName, formulaText } from '../web/preview/cell-block-formula.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  new Uint8Array(
    readFileSync(new URL('../legacy/rust/crates/hwp-core/tests/fixtures/' + name, import.meta.url)),
  );
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  const ask = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined, reply.error);
    return reply;
  };
  await ask({ kind: 'load', format, bytes });
  let { content } = await ask({ kind: 'enable' });
  return {
    get content() {
      return content;
    },
    text: (paragraph) => content.paragraphs.find((row) => row.paragraph === paragraph).text,
    async edit(...edits) {
      const reply = await ask({ kind: 'edit-objects', edits });
      content = reply.content ?? content;
    },
    refuse: async (...edits) => (await runtime.request({ kind: 'edit-objects', edits })).error,
    async undo() {
      ({ content } = await ask({ kind: 'undo' }));
    },
    async again() {
      const { bytes } = await ask({ kind: 'save', allowStaleLayout: true });
      return open(format, bytes);
    },
  };
}
const formats = [
  ['hwpx', '.hwpx'],
  ['hwp5', '.hwp'],
];
const sizes = ({ tables }) => tables.map(({ rows, columns }) => rows + 'x' + columns);
const rewrite = (change, node, more) => ({ action: 'rewrite', change, section: 0, node, ...more });

for (const [format, extension] of formats) {
  test(`${format}: a table divides at a row and takes the next one in again`, async () => {
    const document = await open(format, fixture('chart' + extension));
    const before = sizes(document.content);
    const texts = (table) =>
      table.cells.map((cell) => document.text(cell.paragraphs[0]).replace(/[«»]/g, ''));
    const [whole] = document.content.tables,
      written = texts(whole);
    await document.edit(rewrite('table-divide', whole.tableNode, { value: 2 }));
    assert.deepEqual(sizes(document.content), ['2x6', '3x6', ...before.slice(1)]);
    const [upper, lower] = document.content.tables;
    assert.deepEqual([...texts(upper), ...texts(lower)], written);
    assert.deepEqual(sizes((await document.again()).content), sizes(document.content));
    await document.edit(rewrite('table-join', upper.tableNode));
    assert.deepEqual(sizes(document.content), before);
    assert.deepEqual(texts(document.content.tables[0]), written);
    assert.equal(
      await document.refuse(rewrite('table-join', document.content.tables[0].tableNode)),
      'MissingNextTable',
    );
    await document.undo();
    await document.undo();
    assert.deepEqual(sizes(document.content), before);
  });

  test(`${format}: a new calculation follows the cells that it reads`, async () => {
    const document = await open(format, fixture('chart' + extension));
    const { cells } = document.content.tables[0];
    const [first, last] = [cells.at(-5), cells.at(-1)].map((cell) => cell.paragraphs[0]);
    assert.equal(document.text(last), '');
    await document.edit({
      action: 'insert',
      section: 0,
      paragraph: last,
      unit: 0,
      options: {
        kind: 'result-field',
        resultField: { field: 'formula', expression: '=SUM(B5:E5)', text: '98.2' },
      },
    });
    const result = () => document.text(last).replace(/[«»]/g, '');
    assert.equal(result(), '98.2');
    const [startUnit, endUnit] = [0, document.text(first).length];
    await document.edit({
      action: 'text',
      section: 0,
      paragraph: first,
      startUnit,
      endUnit,
      text: '20',
    });
    assert.equal(result(), '98.3');
    const again = await document.again();
    assert.equal(again.text(last).replace(/[«»]/g, ''), '98.3');
    await document.undo();
    await document.undo();
    assert.equal(document.text(last), '');
  });

  test(`${format}: a refresh works a calculation out again`, async () => {
    const document = await open(format, fixture('chart' + extension));
    const last = document.content.tables[0].cells.at(-1).paragraphs[0];
    const result = () => document.text(last).replace(/[«»]/g, '');
    const at = (paragraph, options) => ({
      action: 'insert',
      section: 0,
      paragraph,
      unit: 0,
      options,
    });
    const resultField = { field: 'formula', expression: '=SUM(B5:E5)', text: '1' };
    await document.edit(at(last, { kind: 'result-field', resultField }));
    assert.equal(result(), '1');
    await document.edit(at(1, { kind: 'recalculate' }));
    assert.equal(result(), '98.2');
    const again = await document.again();
    assert.equal(again.text(last).replace(/[«»]/g, ''), '98.2');
    assert.match(await document.refuse(at(1, { kind: 'recalculate' })), /FormulasAreCurrent/);
    await document.undo();
    assert.equal(result(), '1');
  });

  test(`${format}: calculations, click fields and cross references share a section`, async () => {
    const document = await open(format, fixture('chart' + extension));
    const { cells } = document.content.tables[0];
    const [first, last] = [cells.at(-5), cells.at(-1)].map((cell) => cell.paragraphs[0]);
    const plain = (paragraph) => document.text(paragraph).replace(/[«»]/g, '');
    const before = [1, 6, 7].map(plain);
    const insert = (paragraph, options) =>
      document.edit({ action: 'insert', section: 0, paragraph, unit: 0, options });
    const click = (guide) => ({ kind: 'click-field', clickField: { guide } });
    const formula = {
      kind: 'result-field',
      resultField: { field: 'formula', expression: '=SUM(B5:E5)', text: '98.2' },
    };
    const crossReference = { object: 'bookmark', content: 'page', name: '첫째', text: '12' };
    await insert(1, click('이름'));
    await insert(6, { kind: 'cross-reference', crossReference });
    await insert(last, formula);
    await insert(7, click('주소'));
    const written = ['이름' + before[0], '12' + before[1], '주소' + before[2]];
    assert.deepEqual([1, 6, 7].map(plain), written);
    const [startUnit, endUnit] = [0, document.text(first).length];
    const place = { section: 0, paragraph: first, startUnit, endUnit };
    await document.edit({ action: 'text', ...place, text: '20' });
    const again = await document.again();
    for (const { text } of [document, again]) {
      assert.equal(text(last).replace(/[«»]/g, ''), '98.3');
      assert.deepEqual(
        [1, 6, 7].map((paragraph) => text(paragraph).replace(/[«»]/g, '')),
        written,
      );
    }
    for (let count = 0; count < 5; count++) await document.undo();
    assert.deepEqual([1, 6, 7].map(plain), before);
  });

  test(`${format}: ruby and overlapping letters stand in a line after saving`, async () => {
    const document = await open(format, fixture('chart' + extension));
    const insert = (options) => ({ action: 'insert', section: 0, paragraph: 1, unit: 0, options });
    await document.edit(
      insert({ kind: 'overlap', overlap: { text: '12', frame: 1, size: -2, stacked: false } }),
      insert({ kind: 'dutmal', dutmal: { main: '漢字', sub: '한자', position: 'bottom' } }),
    );
    for (const { content } of [document, await document.again()]) {
      const row = content.paragraphs.find((item) => item.paragraph === 1);
      const [word] = row.dutmal;
      assert.deepEqual([word.unit, word.mainText, word.subText], [0, '漢字', '한자']);
      assert.equal(word.sourceAttributes.pos_type, 'BOTTOM');
      assert.deepEqual(row.compositions, [
        { unit: 1, text: '12', frame: 'SHAPE_CIRCLE', sizeSteps: -2, overlap: false },
      ]);
    }
    await document.undo();
    assert.ok(!document.text(1).includes('\ufffc'));
  });

  test(`${format}: objects turn around their middle, mirror and become one`, async () => {
    const document = await open(format, fixture('shaperect' + extension));
    const objects = () =>
      floatingObjects(document.content, 0).map(({ target, node }) => {
        const { horizontalOffset: x, verticalOffset: y } = objectMovePlacement(
          document.content,
          target,
        );
        return { node, x, y };
      });
    const places = () => objects().map(({ x, y }) => [x, y]);
    const before = places(),
      [{ node }] = objects();
    await document.edit(rewrite('turn-by', node, { value: 90 }));
    // 20200 by 3450 around the same middle.
    assert.deepEqual(places()[0], [before[0][0] + 8375, before[0][1] - 8375]);
    assert.deepEqual(floatingObjects((await document.again()).content, 0).length, before.length);
    await document.edit(rewrite('turn-to', objects()[0].node, { value: 0 }));
    assert.deepEqual(places(), before);
    await document.undo();
    await document.undo();

    const all = objects();
    const [left, top] = [0, 1].map((axis) => Math.min(...before.map((place) => place[axis])));
    const members = all.map((object) => ({
      node: object.node,
      x: object.x - left,
      y: object.y - top,
    }));
    await document.edit(rewrite('group', members[0].node, { members }));
    const [group, ...rest] = floatingObjects(document.content, 0);
    assert.deepEqual(rest, []);
    const { geometry } = document.content.containers[0].source;
    assert.deepEqual([geometry.horizontal_offset, geometry.vertical_offset], [left, top]);
    const placement = objectMovePlacement(document.content, group.target);
    assert.deepEqual([placement.horizontalOffset, placement.verticalOffset], [left, top]);
    assert.equal(groupAround(document.content, 0, group.node), true);
    assert.equal(floatingObjects((await document.again()).content, 0).length, 1);
    await document.edit(rewrite('ungroup', group.node));
    assert.deepEqual(places(), before);
    await document.undo();
    await document.undo();
    assert.deepEqual(places(), before);
  });
}

test('empty cells of a block go on with what stands before them', () => {
  const filled = (texts) => filledMatrix([[...texts, '', '']])?.[0].slice(texts.length);
  assert.deepEqual(filled(['1']), ['2', '3']);
  assert.deepEqual(filled(['10', '15']), ['20', '25']);
  assert.deepEqual(filled(['1,200', '1,100']), ['1,000', '900']);
  assert.deepEqual(filled(['토']), ['일', '월']);
  assert.deepEqual(filled(['갑', '병']), ['무', '경']);
  assert.deepEqual(filled(['11월']), ['12월', '1월']);
  assert.deepEqual(filled(['제09호']), ['제10호', '제11호']);
  assert.deepEqual(filled(['가격']), ['가격', '가격']);
  assert.deepEqual(
    filledMatrix([
      ['1', 'a'],
      ['', ''],
    ]),
    [
      ['1', 'a'],
      ['2', 'a'],
    ],
  );
  assert.equal(filledMatrix([['', '1']]), null);
});

test('a block gets calculations in the empty cells of its last row and column', () => {
  const rows = [
    ['', '10', '20', ''],
    ['', '30', '1,000', ''],
    ['합계', '', '', ''],
  ];
  const cells = rows.flatMap((row, r) => row.map((_, c) => ({ row: r, column: c })));
  const formulas = blockFormulas(cells, ({ row, column }) => rows[row][column], 'SUM');
  assert.deepEqual(
    formulas.map(({ cell, expression, text }) => [cell.row, cell.column, expression, text]),
    [
      [0, 3, '=SUM(B1:C1)', '30'],
      [1, 3, '=SUM(B2:C2)', '1,030'],
      [2, 1, '=SUM(B1:B2)', '40'],
      [2, 2, '=SUM(C1:C2)', '1,020'],
      [2, 3, '=SUM(D1:D2)', '1,060'],
    ],
  );
  assert.equal(columnName(27), 'AB');
  assert.equal(formulaText(10 / 3), '3.33333');
});
