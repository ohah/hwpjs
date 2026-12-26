import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bodyColumnRules } from '../web/preview/body-column-rules.mjs';
import { columnReferenceBoxes } from '../web/preview/column-reference-boxes.mjs';
import { layoutPageContent } from '../web/preview/page-content-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const millimeter = 96 / 25.4;
const page = { x: 30 * millimeter, y: 100, width: 150 * millimeter, height: 800 };

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: columns of their own width have a red line where Hangul draws it`, async () => {
    const reply = await createReaderRuntime({ wasmModule }).request({
      kind: 'load',
      format,
      bytes: new Uint8Array(fixture(`multicolumns-widths.${format === 'hwp5' ? 'hwp' : 'hwpx'}`)),
    });
    // One paragraph in each zone, and only the first column of a zone holds text.
    const row = (paragraph, y, endUnit) => ({
      kind: 'text',
      section: 0,
      paragraph,
      startUnit: endUnit - 1,
      endUnit,
      pageOrdinal: 0,
      columnOrdinal: 0,
      y,
      height: 21,
      textTop: 0,
      textHeight: 13,
    });
    const rows = [row(0, 100, 9), row(1, 121, 9), row(2, 142, 9)];
    const rules = bodyColumnRules(reply.content, { state: 'paginated', pages: [{ page }], rows });
    // The preview picture in the file shows the lines at 104 and 79 mm.
    assert.deepEqual(
      rules.map((rule) => Math.round(rule.x / millimeter)),
      [104, 79],
    );
    assert.deepEqual(
      rules.map(({ top, bottom, color }) => [top, bottom, color]),
      [
        [121, 134, '#ff0000'],
        [142, 155, '#ff0000'],
      ],
    );
  });

test('a line reaches the end of a page when its columns go on', () => {
  const declaration = {
    ambiguous: false,
    count: 2,
    same_size: true,
    gap: 0,
    kind: 'newspaper',
    direction: 'left',
    line: { style: 'SOLID', width: 12, color: 0 },
  };
  const content = {
    format: 'hwpx',
    paragraphFlows: [
      { section: 0, paragraph: 0, top_level: true, column_changes: [{ unit: 0, declaration }] },
    ],
  };
  const at = (pageOrdinal, columnOrdinal, y) => ({
    kind: 'text',
    section: 0,
    paragraph: 0,
    startUnit: 0,
    endUnit: 1,
    pageOrdinal,
    columnOrdinal,
    y,
    height: 20,
    textTop: 0,
    textHeight: 10,
  });
  const pages = [0, 1000].map((offset) => ({ page: { ...page, y: page.y + offset } }));
  const layout = {
    state: 'paginated',
    pages,
    rows: [at(0, 0, 300), at(0, 1, 100), at(1, 0, 1100)],
  };
  assert.deepEqual(
    bodyColumnRules(content, layout).map(({ top, bottom }) => [top, bottom]),
    [
      [100, 900],
      [1100, 1110],
    ],
  );
  assert.deepEqual(bodyColumnRules(content, { state: 'unavailable' }), []);
  // A break ends the columns of the page where their text ends.
  const flows = [...content.paragraphFlows, { section: 0, paragraph: 1, page_break: true }];
  const rows = [...layout.rows.slice(0, 2), { ...at(1, 0, 1100), paragraph: 1 }];
  assert.deepEqual(
    bodyColumnRules({ ...content, paragraphFlows: flows }, { ...layout, rows }).map(
      ({ bottom }) => bottom,
    ),
    [310, 1110],
  );
});

test('a picture on a line stays in the layout when the text is in columns', async () => {
  const load = { kind: 'load', format: 'hwpx', bytes: new Uint8Array(fixture('latex.hwpx')) };
  const { content } = await createReaderRuntime({ wasmModule }).request(load);
  const picture = content.pictures.find((item) => item.geometry.treatAsCharacter);
  const declaration = {
    ambiguous: false,
    count: 2,
    same_size: true,
    gap: 2268,
    kind: 'newspaper',
    direction: 'left',
  };
  const first = content.paragraphFlows.find((flow) => flow.top_level);
  const inColumns = {
    ...content,
    paragraphFlows: content.paragraphFlows.map((flow) => ({
      ...flow,
      single_column: false,
      column_changes: flow === first ? [{ unit: 0, declaration }] : [],
    })),
  };
  const measure = () => ({ width: 10, height: 13 });
  const layout = layoutPageContent(inColumns, measure, 20000, {});
  assert.equal(layout.state, 'paginated', layout.error);
  const row = layout.rows.find(
    (item) =>
      item.paragraph === picture.paragraph &&
      item.startUnit <= picture.anchorUnit &&
      item.endUnit > picture.anchorUnit,
  );
  assert.ok(row.height >= (picture.geometry.height / 7200) * 96);
});

test('pictures that float keep their place and room when the text is in columns', async () => {
  const load = {
    kind: 'load',
    format: 'hwpx',
    bytes: new Uint8Array(fixture('sample-5017-pics.hwpx')),
  };
  const { content } = await createReaderRuntime({ wasmModule }).request(load);
  const declaration = {
    ambiguous: false,
    count: 2,
    same_size: true,
    gap: 2268,
    kind: 'newspaper',
    direction: 'left',
  };
  const first = content.paragraphFlows.find((flow) => flow.top_level);
  const paragraphFlows = content.paragraphFlows.map((flow) => ({
    ...flow,
    single_column: false,
    column_changes: flow === first ? [{ unit: 0, declaration }] : [],
  }));
  const measure = () => ({ width: 10, height: 13 });
  const layout = layoutPageContent({ ...content, paragraphFlows }, measure, 20000, {});
  assert.equal(layout.state, 'paginated', layout.error);
  const floating = content.pictures.filter((picture) => !picture.geometry.treatAsCharacter);
  assert.deepEqual(
    layout.flowPictures.map((picture) => picture.pictureNode).toSorted((a, b) => a - b),
    floating.map((picture) => picture.pictureNode).toSorted((a, b) => a - b),
  );
});

test('a table that breaks at its cells may stand before a paragraph with a floating picture', async () => {
  const open = async (name) =>
    (
      await createReaderRuntime({ wasmModule }).request({
        kind: 'load',
        format: 'hwpx',
        bytes: new Uint8Array(fixture(name)),
      })
    ).content;
  const [content, other] = [await open('table.hwpx'), await open('sample-5017-pics.hwpx')];
  const picture = other.pictures.find((item) => item.flow.textWrap === 1);
  const host = other.paragraphs.find((row) => row.paragraph === picture.paragraph);
  const flow = other.paragraphFlows.find((row) => row.paragraph === picture.paragraph);
  const paragraph = Math.max(...content.paragraphs.map((row) => row.paragraph)) + 1;
  const place = { section: 0, paragraph };
  const joined = {
    ...content,
    tables: content.tables.map((table) => ({
      ...table,
      pagination: { ...table.pagination, page_break: 'cell' },
      sourceGeometry: {
        ...table.sourceGeometry,
        geometry: { ...table.sourceGeometry.geometry, treat_as_character: false },
      },
    })),
    paragraphs: [...content.paragraphs, { ...host, ...place }],
    paragraphFlows: [...content.paragraphFlows, { ...flow, ...place }],
    pictures: [{ ...picture, ...place, owner: { ...picture.owner, paragraph } }],
  };
  // Lines this high do not share a page, so the table is planned before the text behind it.
  const measure = (_text, row) => ({ width: 10, height: row.tableCell ? 700 : 13 });
  const layout = layoutPageContent(joined, measure, 20000, {});
  assert.equal(layout.state, 'paginated', layout.error);
  assert.deepEqual(
    layout.flowPictures.map((item) => [item.pictureNode, item.paragraph]),
    [[picture.pictureNode, paragraph]],
  );
});

test('widths that add up to 32768 are parts of the text width', () => {
  const of = (sizes) =>
    columnReferenceBoxes(page, {
      ambiguous: false,
      count: 2,
      same_size: false,
      kind: 'newspaper',
      direction: 'left',
      sizes,
    }).boxes.map((box) => Math.round(box.width));
  const half = Math.round(page.width / 2);
  assert.deepEqual(
    of([
      { width: 16384, gap: 0 },
      { width: 16384, gap: 0 },
    ]),
    [half, half],
  );
  assert.deepEqual(
    of([
      { width: 7200, gap: 0 },
      { width: 3600, gap: 0 },
    ]),
    [96, 48],
  );
});
