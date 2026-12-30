import assert from 'node:assert/strict';
import test from 'node:test';
import { projectOpaqueHwp5Tables } from '../../web/preview/hwp5-opaque-table-preview.mjs';
import { hwp5TableGeometry } from '../../web/preview/hwp5-table-geometry.mjs';

const source = (object_flags) => ({
  table_node: 0,
  table_record_node: 1,
  object_flags,
  width: 100,
  height: 200,
  instance_id: 1,
  object_extra_bytes: 0,
  table_flags: 0,
  table_extra_bytes: 0,
  offset_y: 0,
  offset_x: 0,
  z_order: 0,
  prevent_page_break: 0,
  rows: 1,
  columns: 1,
  border_fill_id: 0,
  cell_spacing: 0,
  outer_margins: [0, 0, 0, 0],
  inner_margins: [0, 0, 0, 0],
  description_bytes: null,
  zone_count: 0,
});
test('table geometry preserves paragraph-relative size protection for all valid references', () => {
  for (const vertical of [0, 1, 2])
    for (const bit of [false, true]) {
      const row = source((vertical << 3) | (bit ? 1 << 20 : 0));
      const before = structuredClone(row);
      const value = hwp5TableGeometry(row);
      assert.equal(Object.hasOwn(value, 'size_protected'), true);
      assert.equal(value.size_protected, vertical === 2 && bit);
      assert.deepEqual(row, before);
    }
});
test('table size protection preserves observed lock and all other placement values', () => {
  const row = source((2 << 3) | (1 << 20) | 0x40000000);
  const value = hwp5TableGeometry(row);
  assert.equal(value.size_protected, true);
  assert.equal(value.locked, true);
  assert.equal(value.vertical_relative, 2);
  assert.equal(value.geometry.width, 100);
});
test('invalid source and enum never become a false size protection DTO', () => {
  for (const row of [source(undefined), source(null), source(3 << 3)])
    assert.throws(() => hwp5TableGeometry(row));
});
test('unknown object bit and extension rejection remain fail closed', () => {
  for (const bit of [2, 0x80000000])
    assert.throws(() => hwp5TableGeometry(source(bit)), /UnsupportedHwp5TableExtension/);
  const row = { ...source(1 << 20), object_extra_bytes: 1 };
  assert.throws(() => hwp5TableGeometry(row), /UnsupportedHwp5TableExtension/);
});

test('floating tables beside, above and below text retain their signed order', () => {
  for (const wrap of [0, 2, 3])
    for (const z_order of [-2147483648, -7, 0, 25, 2147483647]) {
      const row = { ...source(wrap << 21), z_order };
      const result = hwp5TableGeometry(row);
      assert.equal(result.text_wrap, wrap);
      assert.equal(result.z_order, z_order);
    }
  assert.throws(() => hwp5TableGeometry({ ...source(2 << 21), z_order: 2147483648 }));
});

test('a 5.1.0.0 table with an extra word remains unverified and its source unchanged', () => {
  const row = { ...source(0), table_extra_bytes: 2 };
  const value = {
    sectionSources: [{ section: 0, fileVersion: 0x05010000 }],
    tables: [{ section: 0, tableNode: 1, layoutSource: row }],
    tableGeometryErrors: [
      {
        section: 0,
        tableNode: 1,
        error: 'UnsupportedHwp5TableExtension',
        rawTableFlags: 0,
        unknownTableFlags: 0,
        rawObjectFlags: 0,
        unsupportedObjectFlags: 0,
        objectExtraBytes: 0,
        tableExtraBytes: 2,
      },
    ],
  };
  const before = structuredClone(value);
  assert.throws(() => hwp5TableGeometry(row), /UnsupportedHwp5TableExtension/);
  const result = projectOpaqueHwp5Tables(value);
  assert.deepEqual(value, before);
  assert.equal(result.unverified.length, 1);
  assert.equal(result.unverified[0].tableExtraBytes, 2);
  assert.equal(result.content.tables[0].layoutSource, row);
  assert.equal(result.content.tables[0].sourceGeometry.geometry.width, 100);
  for (const change of [
    (c) => c.sectionSources[0].fileVersion++,
    (c) => c.tables[0].layoutSource.table_extra_bytes++,
    (c) => c.tables[0].layoutSource.table_record_node++,
    (c) => c.tableGeometryErrors[0].rawObjectFlags++,
    (c) => c.tableGeometryErrors[0].tableExtraBytes--,
    (c) => c.tableGeometryErrors.push(c.tableGeometryErrors[0]),
  ]) {
    const bad = structuredClone(value);
    change(bad);
    assert.equal(projectOpaqueHwp5Tables(bad).unverified.length, 0);
  }
});
