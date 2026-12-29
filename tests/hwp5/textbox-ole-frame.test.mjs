import assert from 'node:assert/strict';
import test from 'node:test';
import { hwp5OlePlaceholders } from '../../web/preview/hwp5-ole-placeholders.mjs';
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
