import assert from 'node:assert/strict';
import test from 'node:test';
import { hwp5StructuralEditableStart } from '../../js/hwp5-structural-edit-boundary.mjs';

const kinds = (...names) =>
  names.map((kind, unit) => ({
    kind,
    unit,
    paragraph: 0,
    source_unit: unit * 8,
    current_unit: unit * 8,
    control_node: 10 + unit,
  }));
const row = (anchors, text = '\ufffc\ufffc\ufffc본문') => ({
  section: 0,
  paragraph: 0,
  text,
  selectionOwner: 'section:0:body',
  currentReference: {
    epoch: '1',
    kind: 'original',
    section: 0,
    id: '0',
    row: 0,
    column: 0,
    scope: '1',
  },
  sourceOffsets: [0, 1, 2, 3].map((at) => ({ at, source: at * 8 })),
  structuralAnchors: anchors,
});

test('text begins after the section and column definitions, whatever marks follow them', () => {
  assert.equal(hwp5StructuralEditableStart(row(kinds('section', 'column'))), 2);
  assert.equal(hwp5StructuralEditableStart(row(kinds('section', 'column', 'header'))), 2);
  assert.equal(hwp5StructuralEditableStart(row(kinds('section', 'column', 'footer', 'header'))), 2);
  assert.equal(hwp5StructuralEditableStart(row(kinds('section'))), 0);
  assert.equal(hwp5StructuralEditableStart(row(kinds('header', 'section', 'column'))), 0);
});
