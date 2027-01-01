import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CONVERSION_LOSSES,
  convertHwp5ToHwpx,
  convertHwpxToHwp5,
  supportsHwpxConversion,
} from '../js/hwpx-convert.mjs';
import { projectHwp5PictureGeometry } from '../web/preview/hwp5-picture-geometry.mjs';
import { picturePaintPlan } from '../web/preview/picture-paint-plan.mjs';
import { pictureResizeTarget } from '../web/preview/picture-resize-target.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { hwp5MasterPageProjection } from '../web/preview/hwp5-master-page-apart.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { withStatedTables } from '../web/preview/stated-table-height.mjs';
import { growTextBoxes } from '../web/preview/text-box-growth.mjs';

const wasm = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  new Uint8Array(readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`));
const measure = (text) => ({
  width: [...text].reduce((sum, letter) => sum + (letter > '\u00ff' ? 13 : 7), 0),
  height: 13,
});
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule: wasm });
  const reply = await runtime.request({ kind: 'load', format, bytes });
  assert.equal(reply.error, undefined);
  return { runtime, content: reply.content };
}
/** Where every line of the text stands. Each format marks an object in the text in its own way. */
function layoutRows(format, content) {
  const grown = withStatedTables(growTextBoxes(content, measure));
  const options = { wideTables: true };
  const layout =
    format === 'hwp5'
      ? layoutHwp5PageContent(grown, measure, 20000, options)
      : createPlaceholderPageLayout()(grown, measure, 20000, options);
  assert.equal(layout.state, 'paginated');
  return layout.rows;
}
function lines(rows) {
  return rows.map(({ pageOrdinal, x, y, text }) => [
    pageOrdinal,
    Math.round(x),
    Math.round(y),
    (text ?? '').replace(/[\ufff9-\ufffc«»]/g, ''),
  ]);
}

test('an engine without the conversion says so', () => {
  assert.equal(supportsHwpxConversion(wasm), true);
  assert.equal(new Set(CONVERSION_LOSSES).size, CONVERSION_LOSSES.length);
});

for (const name of [
  'aligns',
  'borderfill',
  'charshape',
  'charstyle',
  'chart',
  'example',
  'facename',
  'facename2',
  'footnote-endnote',
  'headerfooter',
  'hwpSummaryInformation',
  'hyperlink',
  'issue144-fields-crossing-lineseg-boundary',
  'issue30',
  'latex',
  'linespacing',
  'lists',
  'lists-bullet',
  'matrix',
  'multicolumns',
  'multicolumns-in-common-controls',
  'multicolumns-layout',
  'multicolumns-widths',
  'noori',
  'outline',
  'page',
  'pagedefs',
  'parashape',
  'sample-5017',
  'sample-5017-pics',
  'selfintroduce',
  'shapecontainer-2',
  'shapeline',
  'shapepict-scaled',
  'shaperect',
  'software',
  'strikethrough',
  'tabdef',
  'table',
  'table-caption',
  'table-position',
  'table2',
  'textbox',
  'underline-styles',
])
  test(`${name}: every line stands in the HWPX where it stood in the HWP`, async () => {
    const bytes = fixture(`${name}.hwp`);
    const converted = await convertHwp5ToHwpx(wasm, bytes);
    assert.deepEqual(converted.losses, []);
    const [before, after] = [
      lines(layoutRows('hwp5', (await open('hwp5', bytes)).content)),
      lines(layoutRows('hwpx', (await open('hwpx', converted.bytes)).content)),
    ];
    assert.deepEqual(after, before);
  });

test('table-bug: only the empty master paragraph differs, once per page', async () => {
  const bytes = fixture('table-bug.hwp');
  const converted = await convertHwp5ToHwpx(wasm, bytes);
  assert.deepEqual(converted.losses, []);
  const before = layoutRows('hwp5', (await open('hwp5', bytes)).content);
  const after = layoutRows('hwpx', (await open('hwpx', converted.bytes)).content);
  const paired = layoutRows('hwpx', (await open('hwpx', fixture('table-bug.hwpx'))).content);
  const emptyMaster = (row) => row.masterListNode != null && row.text === '';
  const repeated = before.filter(emptyMaster);
  assert.deepEqual(
    repeated.map((row) => row.pageOrdinal),
    Array.from({ length: 13 }, (_, i) => i),
  );
  assert.equal(new Set(repeated.map((row) => row.paragraph)).size, 1);
  assert.equal(after.length, 566);
  assert.deepEqual(lines(after), lines(before.filter((row) => !emptyMaster(row))));
  assert.deepEqual(lines(after), lines(paired));
});

test('a line between columns keeps its color', async () => {
  const converted = await convertHwp5ToHwpx(wasm, fixture('multicolumns-widths.hwp'));
  const { content } = await open('hwpx', converted.bytes);
  const [change] = content.paragraphFlows.flatMap((flow) => flow.column_changes ?? []);
  // Red in the lowest byte, as in the HWP document and in the HWPX that Hangul 10.0 wrote.
  assert.equal(change.declaration.line.color, 0x0000ff);
});

test('a picture without a stored size of its own is not given an empty one', async () => {
  const converted = await convertHwp5ToHwpx(wasm, fixture('sample-5017-pics.hwp'));
  const { content } = await open('hwpx', converted.bytes);
  assert.equal(content.pictures.length, 11);
  assert.deepEqual(content.pictures[0].crop.imageDimensions, [null, null]);
});

test('a distribution document and one with a password stay as they are', async () => {
  await assert.rejects(
    convertHwp5ToHwpx(wasm, fixture('distribution.hwp')),
    /DistributionDocument/,
  );
  await assert.rejects(convertHwp5ToHwpx(wasm, fixture('viewtext.hwp')), /DistributionDocument/);
  await assert.rejects(
    convertHwp5ToHwpx(wasm, fixture('password-12345.hwp')),
    /UnsupportedEncryption/,
  );
  await assert.rejects(convertHwp5ToHwpx(wasm, new Uint8Array(8)));
});

test('an edited document is saved as HWPX and stays open', async () => {
  const { runtime } = await open('hwp5', fixture('charstyle.hwp'));
  await runtime.request({ kind: 'enable' });
  const saved = await runtime.request({ kind: 'save', format: 'hwpx' });
  assert.equal(saved.error, undefined);
  assert.equal(saved.format, 'hwpx');
  assert.deepEqual(saved.losses, []);
  await open('hwpx', saved.bytes);
  const own = await runtime.request({ kind: 'save' });
  assert.equal(own.format, 'hwp5');
  assert.equal(own.losses, undefined);
  const refused = await runtime.request({ kind: 'save', format: 'pdf' });
  assert.equal(refused.error, 'UnsupportedSaveFormat');
});

test('an HWP copy leaves the HWPX document open in its original format', async () => {
  const { runtime } = await open('hwpx', fixture('charstyle.hwpx'));
  await runtime.request({ kind: 'enable' });
  const saved = await runtime.request({ kind: 'save', format: 'hwp5' });
  assert.equal(saved.format, 'hwp5');
  await open('hwp5', saved.bytes);
  assert.equal((await runtime.request({ kind: 'save', format: 'hwpx' })).format, 'hwpx');
});

test('saving a copy with XML RGB never changes the open HWPX color policy', async () => {
  const input = fixture('noori.hwpx');
  const { runtime } = await open('hwpx', input);
  await runtime.request({ kind: 'enable' });
  const request = { kind: 'save', format: 'hwp5' };
  const first = await runtime.request(request);
  const chosen = await runtime.request({ ...request, hwpxColors: 'xml-rgb' });
  assert.equal(chosen.error, undefined);
  assert.equal(chosen.hwpxColors, 'xml-rgb');
  assert.deepEqual(chosen.losses, []);
  const literal = await convertHwpxToHwp5(wasm, input, 'xml-rgb');
  assert.ok(Buffer.from(chosen.bytes).equals(literal.bytes));
  assert.ok(!Buffer.from(first.bytes).equals(literal.bytes));
  const again = await runtime.request(request);
  assert.ok(Buffer.from(first.bytes).equals(again.bytes));
  const original = await runtime.request({ kind: 'save' });
  assert.ok(Buffer.from(original.bytes).equals(input));
  await open('hwp5', chosen.bytes);
  assert.equal(
    (await runtime.request({ ...request, hwpxColors: 'invalid' })).error,
    'InvalidHwpxColors',
  );
});

test('converting HWPX keeps character properties and their UTF-16 ranges', async () => {
  const bytes = fixture('charshape.hwpx');
  const source = bytes.slice();
  const result = await convertHwpxToHwp5(wasm, bytes);
  assert.deepEqual(bytes, source);
  assert.deepEqual(result.losses, []);
  const before = (await open('hwpx', source)).content;
  const after = (await open('hwp5', result.bytes)).content;
  for (const key of ['characterShapes', 'characterFontReferences', 'characterTextColors']) {
    assert.ok(before[key]?.length);
    assert.deepEqual(after[key], before[key], key);
  }
  const runs = (c) =>
    c.paragraphs.map((p) =>
      p.characterRanges.map(({ start, end, charShapeId }) => [
        p.text.slice(start, end).replaceAll('\ufffc', ''),
        charShapeId,
      ]),
    );
  assert.deepEqual(runs(after), runs(before));
});

for (const name of [
  'table-bug',
  'noori',
  'shapepict-scaled',
  'shapecontainer-2',
  'footnote-endnote',
  'headerfooter',
  'textbox',
  'multicolumns-layout',
  'parashape',
  'lists',
  'linespacing',
  'table-caption',
  'table-position',
  'example',
]) {
  test(name + ' HWPX to HWP preserves text, nested paragraphs, tables and pictures', async () => {
    const bytes = fixture(name + '.hwpx');
    const converted = await convertHwpxToHwp5(wasm, bytes);
    const before = (await open('hwpx', bytes)).content;
    const after = (await open('hwp5', converted.bytes)).content;
    const texts = (c) => c.paragraphs.map((p) => p.text.replace(/[\ufff9-\ufffc«»]/gu, ''));
    // HWP puts a drawing caption before its body, HWPX after the body.
    if (name === 'textbox') assert.deepEqual(texts(after).sort(), texts(before).sort());
    else if (name === 'table-bug') {
      // The HWP reader includes the master list in its raw paragraph inventory.
      // Compare the full inventory to the original HWP, then compare body flow.
      const paired = (await open('hwp5', fixture('table-bug.hwp'))).content;
      assert.deepEqual(texts(after), texts(paired));
      assert.equal(after.masterPageSources.length, 1);
      assert.equal(after.masterPageSourceErrors.length, 0);
      assert.deepEqual(texts(hwp5MasterPageProjection(after).content), texts(before));
    } else assert.deepEqual(texts(after), texts(before));
    assert.equal(after.pictures?.length ?? 0, before.pictures?.length ?? 0);
    const grid = (c) =>
      c.tables.map((t) =>
        t.cells.map(({ row, column, rowSpan, columnSpan }) => [row, column, rowSpan, columnSpan]),
      );
    assert.deepEqual(grid(after), grid(before));
  });
}
test('hyperlink fields keep their destination and visible text in both directions', async () => {
  const original = fixture('hyperlink.hwpx');
  const hwp = await convertHwpxToHwp5(wasm, original);
  assert.deepEqual(hwp.losses, []);
  const command = Buffer.from('http\\://naver.com;1;0;0;', 'utf16le');
  assert.ok(Buffer.from(hwp.bytes).includes(command));
  const back = await convertHwp5ToHwpx(wasm, hwp.bytes);
  assert.deepEqual(back.losses, []);
  const again = await convertHwpxToHwp5(wasm, back.bytes);
  assert.deepEqual(again.losses, []);
  assert.ok(Buffer.from(again.bytes).includes(command));
  const text = async (bytes) => (await open('hwpx', bytes)).content.paragraphs.map((p) => p.text);
  assert.deepEqual(await text(back.bytes), await text(original));
});
test('reverse conversion rejects protected or malformed input', async () => {
  await assert.rejects(
    convertHwpxToHwp5(wasm, fixture('password-12345.hwpx')),
    /UnsupportedEncryption/,
  );
  await assert.rejects(convertHwpxToHwp5(wasm, new Uint8Array(12)));
  await assert.rejects(convertHwpxToHwp5(wasm, {}), /ExpectedUint8Array/);
});

test('a nested HWP picture keeps the root anchor and the child matrix without hiding its sibling', async () => {
  const { bytes } = await convertHwpxToHwp5(wasm, fixture('shapepict-scaled.hwpx'));
  const { content, runtime } = await open('hwp5', bytes);
  await runtime.request({ kind: 'close' });
  const [original, sibling] = projectHwp5PictureGeometry(content).pictures;
  const [root] = content.hwp5Drawings;
  const [frame] = content.hwp5DrawingComponents;
  const [local] = content.hwp5DrawingLocalTransforms;
  const [child] = content.hwp5Pictures;
  const [tail] = content.hwp5PictureTails;
  // Insert two containers around the first image. Each child's HWP matrix
  // already accounts for its ancestors, so scaling it again would move it.
  const group = 0x24636f6e;
  const node = root.componentNode;
  const binding = (depth) => ({ component_node: node + depth, owner_node: node + depth - 1 });
  const nested = {
    ...frame,
    ...binding(1),
    kind_id: group,
    second_id: null,
    group_count: 1,
    matrix_pairs: 2,
  };
  const picture = { ...frame, ...binding(2), second_id: null, group_count: 2, matrix_pairs: 3 };
  content.hwp5DrawingComponents.splice(
    0,
    1,
    { ...frame, kind_id: group, second_id: group },
    nested,
    picture,
  );
  root.source.kind_id = group;
  local.matrix = [3, 0, 12, 0, 3, 24];
  content.hwp5DrawingLocalTransforms.splice(
    1,
    0,
    { ...local, ...binding(1) },
    { ...local, ...binding(2), matrix: [2, 0, 7, 0, 4, 9] },
  );
  child.pictureNode = node + 2;
  child.recordNode = node + 3;
  for (const row of [child.source, tail])
    Object.assign(row, binding(2), { picture_node: child.recordNode });
  const result = projectHwp5PictureGeometry(content);
  assert.equal(result.state, 'projected', result.error);
  assert.equal(result.pictures.length, 2);
  assert.deepEqual(result.pictures[1], sibling);
  const first = result.pictures[0];
  assert.equal(first.owner.anchorNode, original.pictureNode);
  assert.equal(first.source.owner_node, node + 1);
  assert.deepEqual(
    first.renderingCorners,
    child.source.points.map(([x, y]) => [2 * x + 7, 4 * y + 9]),
  );
  assert.equal(pictureResizeTarget(first), null);
  // A routed connector ($col) in the group has no straight-line binding.
  const route = { component_node: node + 4, owner_node: node + 1 };
  content.hwp5DrawingComponents.splice(3, 0, { ...picture, ...route, kind_id: 0x24636f6c });
  content.hwp5DrawingLocalTransforms.splice(3, 0, { ...local, ...route });
  assert.deepEqual(projectHwp5PictureGeometry(content).pictures, result.pictures);
  content.hwp5DrawingComponents[3].kind_id = 0xffffffff;
  assert.equal(projectHwp5PictureGeometry(content).state === 'projected', false);
  content.hwp5DrawingComponents.splice(3, 1);
  content.hwp5DrawingLocalTransforms.splice(3, 1);
  picture.matrix_pairs = 2;
  assert.equal(projectHwp5PictureGeometry(content).error, 'UnsupportedNestedHwp5Picture');
  picture.matrix_pairs = 3;
  nested.group_count = 0;
  assert.equal(projectHwp5PictureGeometry(content).error, 'UnsupportedNestedHwp5Picture');
  nested.group_count = 1;
  child.source.owner_node = node;
  assert.equal(projectHwp5PictureGeometry(content).error, 'Hwp5PictureGeometryOwnerMismatch');
});

import { execFileSync } from 'node:child_process';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { projectHwp5ColumnFlow } from '../web/preview/hwp5-column-flow.mjs';
import { boundHwp5ColumnSources } from '../web/preview/hwp5-column-window-dependencies.mjs';

test('consecutive identical column controls retain both owners through print layout, edit and reopen', async () => {
  const data = execFileSync(
    'python3',
    [
      '-I',
      '-S',
      '-c',
      String.raw`
import sys,io,zipfile
column = b'<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>'
buf=io.BytesIO()
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as src, zipfile.ZipFile(buf,"w") as dst:
    for entry in src.infolist():
        value=src.read(entry)
        if entry.filename=="Contents/section0.xml":
            assert value.count(column)==1
            value=value.replace(column,column+column)
        dst.writestr(entry,value)
sys.stdout.buffer.write(buf.getvalue())
`,
    ],
    { input: fixture('parashape.hwpx') },
  );
  const { bytes } = await convertHwpxToHwp5(wasm, data);
  const { content } = await open('hwp5', bytes);
  const columns = content.columnDisplaySources;
  assert.deepEqual(
    columns.map((d) => [d.current_unit, d.display_unit]),
    [
      [8, 1],
      [16, 2],
    ],
  );
  assert.equal(projectHwp5ColumnFlow(content)[0].single_column, true);
  assert.ok(layoutRows('hwp5', content).length > 0);
  const editor = await createExperimentalHwp5Editor(wasm, bytes);
  const positions = (ed) => ed.columnSources(0).map((d) => d.current_unit);
  try {
    const window = boundHwp5ColumnSources(editor, 0, editor.paragraphFlow(0));
    assert.deepEqual(window.get(0), editor.columnSources(0));
    editor.enableHistory();
    editor.splice({ section: 0, paragraph: 0, startUnit: 0, endUnit: 0, text: '가😀' });
    assert.deepEqual(positions(editor), [11, 19]);
    const saved = editor.save({ allowStaleLayout: true }).bytes;
    const second = await createExperimentalHwp5Editor(wasm, saved);
    try {
      assert.deepEqual(positions(second), [11, 19]);
      assert.deepEqual(
        second.columnSources(0).map((d) => [d.source_node, d.current_unit]),
        second
          .structuralAnchors(0)
          .filter((d) => d.kind === 'column')
          .map((d) => [d.control_node, d.current_unit]),
      );
      assert.equal(second.text(0, 0), editor.text(0, 0));
    } finally {
      second.close();
    }
    assert.equal(editor.undo(), true);
    assert.deepEqual(positions(editor), [8, 16]);
    assert.equal(editor.redo(), true);
    assert.deepEqual(positions(editor), [11, 19]);
  } finally {
    editor.close();
  }
  for (const edit of [
    { spacing: 4 },
    { extra_bytes: 1 },
    { count: 2 },
    { source_node: columns[0].source_node },
    { current_unit: 17 },
    { display_unit: 3 },
    { line_type: 1 },
  ]) {
    assert.throws(
      () =>
        projectHwp5ColumnFlow({
          ...content,
          columnDisplaySources: [columns[0], { ...columns[1], ...edit }],
        }),
      /AmbiguousHwp5ColumnFlow/,
    );
  }
  const changed = structuredClone(content);
  changed.paragraphs[0].structuralAnchors.pop();
  assert.throws(() => projectHwp5ColumnFlow(changed), /AmbiguousHwp5ColumnFlow/);
});

test('a converted upright quarter turn needs the original matrices, frame and matching owner', async () => {
  const { bytes } = await convertHwpxToHwp5(wasm, fixture('shapepict-scaled.hwpx'));
  const { content, runtime } = await open('hwp5', bytes);
  await runtime.request({ kind: 'close' });
  const root = content.hwp5Drawings[0].source;
  const [component] = content.hwp5DrawingComponents;
  const [tail] = content.hwp5PictureTails;
  const [move, scale, rotate] = content.hwp5DrawingMatrices;
  Object.assign(root, {
    component_attributes: 0x80000,
    rotation_angle: 90,
    current_width: root.height,
    current_height: root.width,
  });
  Object.assign(component, {
    attributes: 0x80000,
    rotation_angle: 90,
    current_width: root.height,
    current_height: root.width,
    rotation_x: root.width / 2,
    rotation_y: root.height / 2,
  });
  Object.assign(tail, { image_width: root.width, image_height: root.height });
  const observe = () => picturePaintPlan(projectHwp5PictureGeometry(content).pictures[0]).state;
  const original = structuredClone(content);
  assert.equal(observe(), 'plain');
  assert.deepEqual(content, original);
  for (const [target, key, value] of [
    [root, 'component_attributes', 0x180000],
    [component, 'rotation_x', 0],
    [component, 'current_width', root.width],
    [component, 'owner_node', 0],
    [component, 'section', 1],
    [tail, 'image_height', root.height + 1],
    [move, 'bits', scale.bits],
    [scale, 'bits', move.bits],
    [rotate, 'bits', scale.bits],
    [rotate, 'owner_node', 0],
    [content, 'hwp5DrawingComponents', [component, component]],
    [content, 'hwp5DrawingMatrices', [move, scale]],
  ]) {
    const old = target[key];
    target[key] = value;
    assert.equal(observe(), 'unsupported_transform', key);
    target[key] = old;
  }
  root.rotation_angle = component.rotation_angle = 270;
  assert.equal(observe(), 'plain');
});

import { createHwpxEditor } from '../js/hwpx-editor.mjs';

test('쪽번호 문단 스타일을 양쪽에서 찾고 명시적인 Page Number를 우선한다', async () => {
  const local = 'type="PARA" name="쪽번호" engName=""';
  const explicit = 'type="PARA" name="쪽 번호" engName="Page Number"';
  const other = 'type="PARA" name="개요 7" engName="Outline 7"';
  for (const [first, second, expected] of [
    [other, local, 0],
    [local, explicit, 0],
    [explicit, local, 1],
    [local, local, null],
    [other, local.replace('PARA', 'CHAR'), null],
    [other, local.replace('engName=""', 'engName="Custom"'), null],
    [other, local.replace('쪽번호', '쪽번호 부록'), null],
  ]) {
    const source = execFileSync(
      'python3',
      [
        '-I',
        '-S',
        '-c',
        String.raw`
import io,sys,zipfile
buf=io.BytesIO()
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as src, zipfile.ZipFile(buf,"w") as dst:
    for entry in src.infolist():
        value=src.read(entry)
        if entry.filename=="Contents/header.xml":
            for i, old, new in [(8,sys.argv[1],sys.argv[3]),(9,sys.argv[2],sys.argv[4])]:
                key=('<hh:style id="%d" '%i).encode()
                assert value.count(key+old.encode())==1
                value=value.replace(key+old.encode(),key+new.encode())
        dst.writestr(entry,value)
sys.stdout.buffer.write(buf.getvalue())
`,
        other,
        explicit,
        first,
        second,
      ],
      { input: fixture('page.hwpx') },
    );
    const { bytes } = await convertHwpxToHwp5(wasm, source);
    const xml = await createHwpxEditor(wasm);
    try {
      xml.open(source);
      assert.equal(xml.pageNumberDisplaySource().charShapeId, expected);
    } finally {
      xml.close();
    }
    const binary = await createExperimentalHwp5Editor(wasm, bytes);
    try {
      const positions = binary.pageControlSources(0).filter((c) => c.kind === 'position');
      assert.deepEqual(
        positions.map((c) => c.char_shape_id ?? null),
        [expected],
      );
    } finally {
      binary.close();
    }
  }
});
