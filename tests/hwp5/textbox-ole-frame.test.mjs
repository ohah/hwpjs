import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hwp5OlePlaceholders,
  readHwp5OlePreview,
} from '../../web/preview/hwp5-ole-placeholders.mjs';
import { hwp5DrawingGeometry } from '../../web/preview/hwp5-drawing-geometry.mjs';
import { attachHwp5PictureTails } from '../../web/preview/hwp5-picture-tail-content.mjs';

function example() {
  const source = {
    control_node: 7,
    component_node: 8,
    paragraph_node: 2,
    kind_id: 0x246f6c65,
    flags: 0x143a2610,
    offset_x: 0,
    offset_y: 0,
    width: 18000,
    height: 13000,
    instance_id: 0,
    z_order: 2,
    outer_margins: [2, 3, 4, 5],
    prevent_page_break: 0,
    description_bytes: 0,
    object_extra_bytes: 0,
    component_offset_x: 0,
    component_offset_y: 0,
    original_width: 7200,
    original_height: 7200,
    current_width: 7200,
    current_height: 7200,
    component_attributes: 0,
    rotation_angle: 0,
    matrix_pairs: 1,
    component_extra_bytes: 0,
  };
  const anchor = {
    control_node: 7,
    component_node: 8,
    paragraph: 1,
    source_unit: 8,
    current_unit: 8,
  };
  const owner = {
    ...anchor,
    paragraph_node: 2,
    ole_node: 9,
    ordinal: 2,
    ole_layout: 'observed26',
    attributes: 1,
    opaque_tail_bytes: 0,
    geometry: structuredClone(source),
  };
  return {
    paragraphs: [
      {
        section: 0,
        paragraph: 1,
        selectionOwner: 'section:0:body',
        text: '\ufffc\ufffc',
        sourceOffsets: [
          { at: 0, source: 0 },
          { at: 1, source: 8 },
          { at: 2, source: 16 },
        ],
      },
    ],
    hwp5Drawings: [
      {
        section: 0,
        controlNode: 7,
        componentNode: 8,
        hostParagraph: 1,
        anchorUnit: 1,
        source,
        anchor,
      },
    ],
    hwp5ChartUnresolved: [{ section: 0, owner, resource: { state: 'unresolved_ole' } }],
  };
}

test('unresolved OLE occupies its common frame at the second displayed marker', () => {
  const content = example(),
    original = structuredClone(content);
  const [item] = hwp5OlePlaceholders(content);
  assert.deepEqual([item.oleNode, item.hostParagraph, item.anchorUnit], [8, 1, 1]);
  assert.deepEqual([item.source.geometry.width, item.source.geometry.height], [18000, 13000]);
  assert.deepEqual(item.source.flow.outside_margins, [2, 3, 4, 5]);
  assert.deepEqual(content, original);
});

test('구형 차트도 같은 구성 요소와 저장소를 확인한 뒤에만 표시 그림을 읽는다', () => {
  const c = example(),
    candidate = c.hwp5ChartUnresolved[0];
  const reads = [];
  const editor = {
    hwp5ChartCandidates: () => ({ candidates: c.hwp5ChartUnresolved }),
    binaryResource: (id) => {
      reads.push(id);
      return new Uint8Array(8);
    },
  };
  assert.equal(hwp5OlePlaceholders(c)[0].source.binary_item_id, undefined);
  assert.throws(() => readHwp5OlePreview(editor, 0, 8), /OlePreviewUnavailable/);
  candidate.resource.error_name = 'ChartOOXMLUnavailable';
  const [frame] = hwp5OlePlaceholders(c);
  assert.equal(frame.source.binary_item_id, 'hwp5-ole:2');
  assert.equal(frame.source.geometry.treat_as_character, false);
  const detail = {};
  assert.throws(() => readHwp5OlePreview(editor, 0, 8, detail), /InvalidOleObject/);
  assert.deepEqual(detail, {});
  for (const change of [
    (v) => (v.owner.attributes = 257),
    (v) => (v.owner.ordinal = 0),
    (v) => (v.owner.opaque_tail_bytes = 1),
    (v) => (v.owner.ole_node = 8),
    (v) => (v.owner.geometry.rotation_angle = 90),
    (v) => (v.resource.error_name = 'InvalidOleBinaryReference'),
  ]) {
    const other = structuredClone(candidate);
    change(other);
    c.hwp5ChartUnresolved = [other];
    assert.throws(() => readHwp5OlePreview(editor, 0, 8), /OlePreviewUnavailable/);
  }
  assert.deepEqual(reads, [2]);
});

test('disputed owners and different objects cannot borrow an OLE frame', () => {
  for (const change of [
    (c) => c.hwp5ChartUnresolved.push(c.hwp5ChartUnresolved[0]),
    (c) => c.hwp5Drawings.push(c.hwp5Drawings[0]),
    (c) => (c.hwp5ChartUnresolved[0].resource.state = 'unavailable'),
    (c) => c.hwp5ChartUnresolved[0].owner.geometry.outer_margins[1]++,
    (c) => (c.hwp5ChartUnresolved[0].owner.geometry = {}),
    (c) => (c.hwp5ChartUnresolved[0].owner.attributes = 257),
    (c) => c.hwp5ChartUnresolved[0].section++,
    (c) => (c.hwp5Drawings[0].anchorUnit = 0),
    (c) => (c.hwp5Drawings[0].anchor.current_unit = 0),
    (c) => c.paragraphs[0].sourceOffsets.pop(),
    (c) => (c.paragraphs[0].selectionOwner = 'cell:1'),
  ]) {
    const content = example();
    change(content);
    assert.equal(hwp5OlePlaceholders(content), null);
  }
});

test('observed rectangle lock survives projection without relaxing unrelated flags', () => {
  const source = example().hwp5Drawings[0].source;
  source.flags += 0x40000000;
  assert.throws(() => hwp5DrawingGeometry(source), /UnsupportedHwp5ObjectFlags/);
  source.kind_id = 0x24726563;
  assert.equal(hwp5DrawingGeometry(source).locked, true);
  source.flags += 2;
  assert.throws(() => hwp5DrawingGeometry(source), /UnsupportedHwp5ObjectFlags/);
});

test('5.0.3.2 accepts only a fully consumed picture tail without alpha', () => {
  const tail = {
    component_node: 8,
    owner_node: 7,
    picture_node: 9,
    border_opacity: 0,
    instance_id: 1,
    effects_flags: 0,
    shadow: null,
    image_width: 900,
    image_height: 600,
    image_alpha: null,
    extra_bytes: 0,
  };
  const editor = { fileVersion: () => 0x05000302, pictureTailSources: () => [tail] };
  const content = {
    hwp5Pictures: [{ section: 0, pictureNode: 8, recordNode: 9, source: { owner_node: 7 } }],
  };
  attachHwp5PictureTails(editor, content);
  assert.deepEqual(content.hwp5PictureTailErrors, []);
  assert.equal(content.hwp5PictureTails[0].layout, 'dimensions8');
  tail.extra_bytes = 1;
  attachHwp5PictureTails(editor, content);
  assert.deepEqual(content.hwp5PictureTails, []);
  assert.equal(content.hwp5PictureTailErrors[0].error, 'Hwp5PictureTailLayoutMismatch');
});

function inlineOle(equation = false) {
  const c = example();
  const candidate = c.hwp5ChartUnresolved[0],
    owner = candidate.owner;
  const source = c.hwp5Drawings[0].source;
  source.flags = equation ? 0x0c2a2211 : 0x042a2211;
  owner.geometry.flags = source.flags;
  owner.attributes = equation ? 0x49e01 : 0x30001;
  if (equation) {
    owner.ordinal = 0;
    candidate.resource = { state: 'unavailable', error_name: 'InvalidOleBinaryReference' };
  }
  return c;
}
test('inline static presentation uses the native owner, never a caller-supplied binary ID', () => {
  const c = inlineOle();
  const [item] = hwp5OlePlaceholders(c);
  assert.equal(item.source.geometry.treat_as_character, true);
  assert.equal(item.source.binary_item_id, 'hwp5-ole:2');
  const calls = [];
  const editor = {
    hwp5ChartCandidates: () => ({ candidates: c.hwp5ChartUnresolved }),
    binaryResource: (n, options) => {
      calls.push([n, options]);
      return new Uint8Array(8);
    },
  };
  for (const [section, node] of [
    [0, 9],
    [1, 8],
    [0, 2],
  ])
    assert.throws(() => readHwp5OlePreview(editor, section, node), /OlePreviewUnavailable/);
  assert.deepEqual(calls, []);
  assert.throws(() => readHwp5OlePreview(editor, 0, 8), /InvalidOleObject/);
  assert.deepEqual(calls, [[2, { maxBytes: 32 * 1024 * 1024 }]]);
  c.hwp5ChartUnresolved.push(c.hwp5ChartUnresolved[0]);
  assert.throws(() => readHwp5OlePreview(editor, 0, 8), /OlePreviewUnavailable/);
  assert.equal(calls.length, 1);
});

test('missing equation keeps its inline space without inventing a presentation', () => {
  const c = inlineOle(true);
  const [item] = hwp5OlePlaceholders(c);
  assert.equal(item.source.geometry.treat_as_character, true);
  assert.equal(item.source.binary_item_id, undefined);
  assert.throws(
    () =>
      readHwp5OlePreview(
        {
          hwp5ChartCandidates: () => ({ candidates: c.hwp5ChartUnresolved }),
        },
        0,
        8,
      ),
    /OlePreviewUnavailable/,
  );
  for (const [eq, change] of [
    [true, (c) => (c.owner.attributes |= 0x100)],
    [true, (c) => (c.owner.attributes = 0x40001 + (102 << 9))],
    [true, (c) => (c.owner.ordinal = 1)],
    [true, (c) => (c.resource.error_name = 'AmbiguousBinaryReference')],
    [false, (c) => (c.owner.attributes = 0x20001)],
    [false, (c) => (c.owner.ordinal = 0)],
    [false, (c) => (c.owner.ordinal = 65536)],
    [false, (c) => (c.owner.ole_layout = 'spec24')],
    [false, (c) => (c.resource.state = 'modern_chart')],
  ]) {
    const other = inlineOle(eq);
    change(other.hwp5ChartUnresolved[0]);
    assert.equal(hwp5OlePlaceholders(other), null, String(change));
  }
});

test('an original table cell owns the stored equation only while every physical link matches', () => {
  const c = inlineOle(true);
  const [candidate] = c.hwp5ChartUnresolved;
  candidate.owner.ordinal = 2;
  candidate.resource = { state: 'unresolved_ole', error_name: 'ChartOOXMLUnavailable' };
  const row = c.paragraphs[0];
  row.selectionOwner = null;
  row.currentReference = { section: 0, kind: 'original', id: '2' };
  row.tableCell = { tableNode: 34, listNode: 35, row: 1, column: 2 };
  const cell = { listNode: 35, row: 1, column: 2, paragraphs: [1] };
  c.tables = [
    {
      section: 0,
      tableNode: 34,
      anchorSource: { control_node: 33, table_record_node: 34 },
      cells: [cell],
    },
  ];
  const flow = {
    section: 0,
    paragraph: 1,
    generated: false,
    host: 'table_cell',
    source_node: 2,
    parent_node: 33,
    list_node: 35,
  };
  c.currentParagraphFlows = [flow];
  const before = structuredClone(c);
  const [frame] = hwp5OlePlaceholders(c);
  assert.deepEqual([frame.oleNode, frame.hostParagraph, frame.anchorUnit], [8, 1, 1]);
  assert.equal(frame.source.object_type, 'EQUATION');
  assert.equal(frame.source.binary_item_id, 'hwp5-ole:2');
  assert.deepEqual(c, before);
  for (const [target, key, value] of [
    [candidate.owner, 'ordinal', 0],
    [candidate.owner, 'attributes', 0x49f01],
    [row, 'selectionOwner', 'section:0:body'],
    [row.currentReference, 'id', '3'],
    [row.currentReference, 'kind', 'generated'],
    [flow, 'generated', true],
    [flow, 'parent_node', 31],
    [flow, 'list_node', 36],
    [flow, 'source_node', 3],
    [c, 'currentParagraphFlows', [flow, flow]],
    [cell, 'column', 1],
    [cell, 'paragraphs', [1, 1]],
    [c.tables[0], 'cells', [cell, cell]],
    [c.tables[0], 'partial', true],
  ]) {
    const prior = target[key];
    target[key] = value;
    assert.equal(hwp5OlePlaceholders(c), null, String(key));
    target[key] = prior;
  }
});
