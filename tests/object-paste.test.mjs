import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { sourceTextChange } from '../web/preview/text-offsets.mjs';
import { floatingObjects } from '../web/preview/object-arrangement.mjs';
import { createDrawingSelectionObservationQuery } from '../web/preview/drawing-observation.mjs';

const objectPlace = (content, { section, drawingNode }) => {
  const { row } = createDrawingSelectionObservationQuery(content).get(section, drawingNode);
  return [row.hostParagraph, row.anchorUnit];
};

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixtures = 'legacy/rust/crates/hwp-core/tests/fixtures/';
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    if (reply.content?.paragraphs) content = reply.content;
    return reply;
  };
  await send({ kind: 'load', format, bytes });
  await send({ kind: 'enable' });
  const row = (paragraph) => content.paragraphs.find((p) => p.paragraph === paragraph);
  const place = (paragraph, unit) => {
    const own = row(paragraph);
    const { startUnit } = sourceTextChange({ startUnit: unit, endUnit: unit }, own.sourceOffsets);
    return {
      section: own.section,
      paragraph,
      unit: startUnit,
      ...(own.currentReference && { reference: own.currentReference }),
    };
  };
  return {
    send,
    row,
    get content() {
      return content;
    },
    get rows() {
      return content.paragraphs;
    },
    copy: (paragraph, unit) => send({ kind: 'copy-object', ...place(paragraph, unit) }),
    copySet: ([first, ...others], alone) =>
      send({
        kind: 'copy-object',
        ...place(...first),
        others: others.map((at) => place(...at)),
        ...(alone && { alone }),
      }),
    async paste({ object, others, bytes: source }, paragraph, unit) {
      const { capabilities } = await send({ kind: 'document-insert-capabilities' });
      await send({
        kind: 'insert-document',
        ...place(paragraph, unit),
        binding: capabilities.binding,
        bytes: source,
        object,
        ...(others && { others }),
      });
    },
    async save() {
      const allow = format === 'hwp5' ? { allowStaleLayout: true } : {};
      return new Uint8Array((await send({ kind: 'save', ...allow })).bytes);
    },
  };
}
const file = (format, name) =>
  open(
    format,
    new Uint8Array(readFileSync(`${fixtures}${name}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`)),
  );
const objects = ({ rows }) => rows.flatMap(({ text }) => text.match(/\ufffc/g) ?? []).length;
const texts = ({ rows }) => rows.map(({ text }) => text);
/** The last object of a paragraph. The marks before it are settings of the section. */
const lastObject = (document, paragraph) => document.row(paragraph).text.lastIndexOf('\ufffc');

// A shape, a text box, an equation and a table bring what is in them.
for (const format of ['hwp5', 'hwpx'])
  for (const [name, paragraph, target] of [
    ['shapeline', 0, 'charshape'],
    ['textbox', 0, 'charshape'],
    ['table', 0, 'charshape'],
    ['latex', 3, 'charshape'],
    ['chart', 51, 'table'],
  ])
    test(`${format}: an object of ${name} goes into ${target} and back out`, async () => {
      const source = await file(format, name);
      const copied = await source.copy(paragraph, lastObject(source, paragraph));
      const document = await file(format, target);
      const before = texts(document);
      const at = target === 'table' ? 2 : 1;
      const { text } = document.row(at);
      await document.paste(copied, at, text.length);
      assert.equal(document.row(at).text, `${text}\ufffc`);
      const after = texts(document);
      const again = await open(format, await document.save());
      assert.deepEqual(texts(again), after);
      await document.send({ kind: 'undo' });
      assert.deepEqual(texts(document), before);
    });

const charts = 'apps/docs/docs/public/editor/fixtures/';
for (const [format, name, field] of [
  ['hwp5', 'hwp5-chart-create-pie.hwp', 'hwp5ChartTargets'],
  ['hwpx', 'chart-create-pieChart.hwpx', 'chartTargets'],
])
  test(`${format}: a chart is a chart in the other document too`, async () => {
    const source = await open(format, new Uint8Array(readFileSync(charts + name)));
    const copied = await source.copy(0, source.content[field][0].anchorUnit);
    const document = await file(format, 'charshape');
    await document.paste(copied, 1, 0);
    assert.equal(document.content[field].length, 1);
    const again = await open(format, await document.save());
    assert.equal(again.content[field].length, 1);
  });

for (const format of ['hwp5', 'hwpx']) {
  test(`${format}: an object is copied within its document, also after an edit`, async () => {
    const document = await file(format, 'textbox');
    const [own, box] = format === 'hwp5' ? [0, 2] : [0, 1];
    const { text } = document.row(box);
    const first = await document.copy(own, lastObject(document, own));
    await document.paste(first, box, text.length);
    const count = objects(document);
    // The copy of the box now holds a box of its own.
    const second = await document.copy(box, lastObject(document, box));
    await document.paste(second, box, 0);
    assert.ok(objects(document) > count);
    assert.equal(document.row(box).text, `\ufffc${text}\ufffc`);
    const again = await open(format, await document.save());
    assert.deepEqual(texts(again), texts(document));
  });
  test(`${format}: text and settings are no objects`, async () => {
    const document = await file(format, 'charshape');
    const copied = await document.copy(1, 0);
    await assert.rejects(document.paste(copied, 1, 0), /PasteObject/);
  });
}

for (const format of ['hwp5', 'hwpx'])
  test(`${format}: several objects go in together and one undo takes them back`, async () => {
    const source = await file(format, 'shaperect');
    const order = ({ content }) =>
      floatingObjects(content, 0).map(({ target }) => {
        const { width, height } = createDrawingSelectionObservationQuery(content).get(
          0,
          target.drawingNode,
        ).row.source.geometry;
        return [width, height];
      });
    const marks = floatingObjects(source.content, 0)
      .slice(1)
      .map(({ target }) => objectPlace(source.content, target));
    const sizes = order(source).slice(1);
    for (const alone of [false, true]) {
      const copied = await source.copySet(marks, alone);
      const document = await file(format, 'charshape');
      const before = texts(document);
      const { text } = document.row(1);
      await document.paste(copied, 1, text.length);
      assert.equal(document.row(1).text, text + '\ufffc'.repeat(marks.length));
      assert.deepEqual(order(document), sizes);
      const again = await open(format, await document.save());
      assert.deepEqual(order(again), sizes);
      await document.send({ kind: 'undo' });
      assert.deepEqual(texts(document), before);
      await document.send({ kind: 'redo' });
      assert.deepEqual(order(document), sizes);
    }
  });
