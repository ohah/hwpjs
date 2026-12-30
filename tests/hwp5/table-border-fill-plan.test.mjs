import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hwp5TableBorderPaintPlan,
  hwp5TableBorderPaintIndex,
} from '../../web/preview/hwp5-table-border-plan.mjs';
import { attachHwp5TableBorderSources } from '../../web/preview/hwp5-table-border-content.mjs';
const style = () => ({
  id: 1,
  attributes: 0,
  fill_known: true,
  fill_flags: 1,
  unknown_fill_bytes: null,
  extra_bytes: 0,
  additional_bytes: 0,
  pattern: { background: 0x030201, foreground: 0, kind: -1 },
  image: null,
  gradient: null,
  alpha: { pattern: 0, gradient: null, image: null },
  borders: Array.from({ length: 5 }, () => ({ kind: 1, width: 0, color: 0x060504 })),
});
test('native table fills retain BGR color order and remain independent of unsupported borders', () => {
  const s = style(),
    before = structuredClone(s),
    plan = hwp5TableBorderPaintPlan(s);
  assert.equal(plan.state, 'strokes');
  assert.deepEqual(plan.fill, { state: 'solid', color: '#010203' });
  assert.equal(plan.strokes[0].color, '#040506');
  assert.equal(plan.strokes[0].width, (0.1 * 96) / 25.4);
  for (const patch of [
    { ...s, attributes: 1 },
    { ...s, borders: s.borders.map((b, i) => (i === 0 ? { ...b, kind: 12 } : b)) },
  ]) {
    const result = hwp5TableBorderPaintPlan(patch);
    assert.equal(result.state, 'unavailable');
    assert.deepEqual(result.fill, plan.fill);
  }
  for (const patch of [
    { ...s, alpha: { ...s.alpha, pattern: 1 } },
    { ...s, extra_bytes: 1 },
    { ...s, additional_bytes: 1 },
    { ...s, pattern: { ...s.pattern, kind: 6 } },
    { ...s, fill_known: false },
  ]) {
    const result = hwp5TableBorderPaintPlan(patch);
    assert.equal(result.state, 'unavailable');
    assert.equal(result.fill, undefined);
  }
  const transparent = hwp5TableBorderPaintPlan({
    ...s,
    pattern: { ...s.pattern, background: 0xffffffff },
  });
  assert.equal(transparent.fill, undefined);
  assert.deepEqual(s, before);
});
test('native table border indexing refuses mismatched and ambiguous cell/resource ownership', () => {
  const cell = {
    listNode: 3,
    layoutSource: { table_record_node: 2, list_node: 3, border_fill_id: 1 },
  };
  const content = {
    hwp5BorderFillSources: [style()],
    tables: [{ section: 0, tableNode: 2, cells: [cell] }],
  };
  assert.equal(hwp5TableBorderPaintIndex(content).cells.get('0:2:3').state, 'strokes');
  for (const change of [
    (c) => c.hwp5BorderFillSources.push(style()),
    (c) => c.tables[0].cells.push(structuredClone(cell)),
    (c) => (c.tables[0].cells[0].layoutSource.table_record_node = 9),
    (c) => (c.tables[0].cells[0].layoutSource.list_node = 9),
    (c) => (c.tables[0].cells[0].layoutSource.border_fill_id = 999),
  ]) {
    const changed = structuredClone(content);
    change(changed);
    assert.equal(hwp5TableBorderPaintIndex(changed).cells.get('0:2:3').state, 'unavailable');
  }
});
test('refresh removes previous resource data when the next document has no editor or ABI', () => {
  const content = { tables: [{}], hwp5BorderFillSources: [style()] };
  attachHwp5TableBorderSources({}, content);
  assert.equal(content.hwp5BorderFillSources, null);
  assert.equal(content.hwp5BorderFillSourceError, 'Hwp5BorderFillSourcesAbiUnavailable');
  attachHwp5TableBorderSources({ borderFillSources: () => [style()] }, content);
  assert.equal(content.hwp5BorderFillSourceError, null);
  assert.equal(content.hwp5BorderFillSources.length, 1);
  attachHwp5TableBorderSources(null, content);
  assert.equal(content.hwp5BorderFillSources, null);
  assert.equal(content.hwp5BorderFillSourceError, null);
});

test('opaque HWP5 image fills require direct cell ownership and a paint-free zone', () => {
  const cell = {
    listNode: 3,
    layoutSource: { table_record_node: 2, list_node: 3, border_fill_id: 1 },
  };
  const image = {
    ...style(),
    fill_flags: 3,
    image: { mode: 5, picture: { brightness: 0, contrast: 0, effect: 0, bin_data_id: 7 } },
    alpha: null,
  };
  const zone = {
    ...style(),
    id: 2,
    fill_flags: 0,
    pattern: null,
    alpha: null,
    borders: style().borders.map((edge, i) => (i < 4 ? { ...edge, kind: 0 } : edge)),
  };
  const layoutSource = {
    table_record_node: 2,
    table_extra_bytes: 0,
    zone_count: 1,
    single_zone_border_fill_id: 2,
  };
  const content = {
    hwp5BorderFillSources: [image, zone],
    tables: [{ section: 0, tableNode: 2, layoutSource, cells: [cell] }],
  };
  const plan = () => hwp5TableBorderPaintIndex(content).cells.get('0:2:3');
  assert.deepEqual(plan().fill, {
    state: 'image',
    mode: 'TOTAL',
    resourceId: '7',
    decodeProfile: 'opaque-total-jpeg',
    rasterParity: 'unverified',
  });
  zone.borders[0].kind = 1;
  assert.equal(plan().error, 'UnsupportedHwp5TableImageOwner');
  zone.borders[0].kind = 0;
  delete layoutSource.single_zone_border_fill_id;
  assert.equal(plan().error, 'UnsupportedHwp5TableImageOwner');
  layoutSource.zone_count = 0;
  assert.equal(plan().fill.state, 'image');
  const { picture } = image.image;
  picture.effect = 1;
  assert.equal(plan().fill.tone, 'grayscale601');
  Object.assign(picture, { brightness: 70, contrast: -50 });
  assert.equal(plan().fill.tone, 'look:70:-50:gray');
  Object.assign(picture, { brightness: 0, contrast: 60, effect: 0 });
  assert.equal(plan().fill.tone, 'look:0:60:color');
  picture.effect = 2;
  assert.equal(plan().error, 'UnsupportedHwp5TableFill');
});

test('원본에 내장된 15번 배경 그림은 셀에서만 비율을 유지하고 현재 셀의 자원을 다시 읽는다', async () => {
  const { readHwp5TableBackgroundBytes } =
    await import('../../web/preview/hwp5-table-border-plan.mjs');
  const image = {
    ...style(),
    fill_flags: 2,
    pattern: null,
    alpha: { pattern: null, gradient: null, image: 0 },
    image: { mode: 15, picture: { brightness: 0, contrast: 0, effect: 0, bin_data_id: 14 } },
  };
  const layoutSource = { table_record_node: 2, table_extra_bytes: 0, zone_count: 0 };
  const cell = {
    listNode: 3,
    layoutSource: { table_record_node: 2, list_node: 3, border_fill_id: 1 },
  };
  const content = {
    hwp5BorderFillSources: [image],
    tables: [{ section: 2, tableNode: 2, layoutSource, cells: [cell] }],
  };
  const plan = () => hwp5TableBorderPaintIndex(content).cells.get('2:2:3');
  const editor = {
    cellLayoutSources: () => [cell.layoutSource],
    tableLayoutSources: () => [layoutSource],
    borderFillSources: () => [image],
    binaryResource: (id, { maxBytes }) => [id, maxBytes],
  };
  const read = () => readHwp5TableBackgroundBytes(editor, 2, 3);
  assert.equal(hwp5TableBorderPaintPlan(image).error, 'UnsupportedHwp5TableFill');
  assert.deepEqual(plan().fill, {
    state: 'image',
    mode: 'ZOOM',
    resourceId: '14',
    rasterParity: 'unverified',
  });
  assert.deepEqual(read(), [14, 32 * 1024 * 1024]);
  image.image.picture.bin_data_id = 15;
  assert.equal(plan().fill.resourceId, '15');
  assert.equal(read()[0], 15);
  for (const patch of [
    { image: { ...image.image, mode: 16 } },
    { alpha: { ...image.alpha, image: 1 } },
    { fill_flags: 3, pattern: style().pattern },
    { image: { ...image.image, picture: { ...image.image.picture, bin_data_id: 0 } } },
  ]) {
    const original = { ...image };
    Object.assign(image, patch);
    assert.equal(plan().error, 'UnsupportedHwp5TableFill');
    assert.throws(read, /MissingHwp5TableImageFill/);
    Object.assign(image, original);
  }
  layoutSource.table_extra_bytes = 1;
  assert.equal(plan().error, 'UnsupportedHwp5TableImageOwner');
  assert.throws(read, /UnsupportedHwp5TableImageOwner/);
});

test('the table cone keeps color order, location and steps', () => {
  const s = {
    ...style(),
    fill_flags: 4,
    pattern: null,
    additional_bytes: 1,
    alpha: { pattern: null, gradient: 0, image: null },
    gradient: {
      kind: 3,
      angle: 90,
      center_x: 0,
      center_y: 0,
      blur: 50,
      blur_center: 50,
      colors: [0xffffcc, 0xffffff],
      positions: [],
    },
  };
  const original = structuredClone(s);
  const plan = hwp5TableBorderPaintPlan(s);
  assert.equal(plan.fill?.state, 'conical_gradient');
  assert.equal(plan.fill.stops.length, 200);
  assert.equal(plan.fill.stops[0].color, '#ccffff');
  assert.equal(plan.fill.stops[99].color, '#ffffff');
  assert.equal(plan.fill.stops.at(-1).color, '#ccffff');
  const offset = hwp5TableBorderPaintPlan({
    ...s,
    gradient: { ...s.gradient, angle: 10, center_x: 10, center_y: 10 },
  });
  assert.deepEqual(offset.fill.center, [0.1, 0.1]);
  assert.equal(offset.fill.angle, 10);
  for (const patch of [{ angle: NaN }, { center_x: -1 }, { center_y: 101 }, { positions: [1] }])
    assert.equal(
      hwp5TableBorderPaintPlan({ ...s, gradient: { ...s.gradient, ...patch } }).state,
      'unavailable',
    );
  assert.deepEqual(s, original);
});
