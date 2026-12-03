import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { projectedHwpxTableCaption } from '../../packages/core/src/commands/hwpx-table-caption-side.ts';
import {
  createHwpxTableCaptionSideApi,
  createHwp5TableCaptionSideApi,
  checkedHwpxTableCaptionSideChange,
} from '../../js/hwpx-table-caption-side.mjs';
const target = { kind: 'table', section: 0, tableNode: 31 };
const dto = {
  schemaVersion: 1,
  lease: '13',
  section: 0,
  tableNode: 31,
  captionNode: 32,
  historyRevision: 2,
  side: 'top',
};
function harness(code, value = dto, format = 'hwpx') {
  const prefix = format + '_edit_';
  const create = format === 'hwp5' ? createHwp5TableCaptionSideApi : createHwpxTableCaptionSideApi;
  const bytes = new TextEncoder().encode(JSON.stringify(value)),
    writes = [],
    releases = [];
  let packet;
  const api = create({
    check() {},
    memory: {
      copy: () => bytes,
      error: () => Error('NativeCaptionRefused'),
      withBytes(data, cb) {
        packet = JSON.parse(new TextDecoder().decode(data));
        return cb(0, data.length);
      },
    },
    wasm: {
      [prefix + 'table_caption_side_version']: () => 1,
      [prefix + 'table_caption_side_capture'](section, node) {
        assert.deepEqual([section, node], [0, 31]);
        return 1;
      },
      [prefix + 'output_ptr']: () => 0,
      [prefix + 'output_len']: () => bytes.length,
      [prefix + 'output_free']() {},
      [prefix + 'table_caption_side_apply'](ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len);
        writes.push(packet);
        return code;
      },
      [prefix + 'table_caption_side_release'](ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len);
        releases.push(packet);
        return 1;
      },
    },
  });
  return { api, writes, releases };
}

test('caption side forwards exact one-shot Native request and retains completion semantics', () => {
  for (const [code, application] of [
    [0, 'unapplied'],
    [1, 'applied'],
    [2, 'unapplied'],
    [3, 'unknown'],
  ]) {
    const h = harness(code);
    assert.equal(h.api.hwpxTableCaptionSideVersion(), 1);
    assert.deepEqual(h.api.captureHwpxTableCaptionSide(target), dto);
    assert.throws(
      () => h.api.applyHwpxTableCaptionSide('14', { expected: 'top', side: 'bottom' }),
      /Stale/,
    );
    const change = { expected: 'top', side: code === 2 ? 'top' : 'bottom' };
    const result = h.api.applyHwpxTableCaptionSide(dto.lease, change);
    assert.equal(result.nativeCode, code);
    assert.equal(result.application, application);
    assert.deepEqual(h.writes, [{ schemaVersion: 1, lease: dto.lease, ...change }]);
    assert.throws(() => h.api.applyHwpxTableCaptionSide(dto.lease, change), /Stale/);
  }
  assert.throws(
    () => checkedHwpxTableCaptionSideChange({ expected: 'top', side: 'left' }, dto),
    /Invalid/,
  );
  assert.throws(
    () => checkedHwpxTableCaptionSideChange({ expected: 'bottom', side: 'top' }, dto),
    /Stale/,
  );
  const mismatch = harness(1, { ...dto, tableNode: 32 });
  assert.throws(() => mismatch.api.captureHwpxTableCaptionSide(target), /BindingMismatch/);
  assert.deepEqual(mismatch.releases, [{ schemaVersion: 1, lease: dto.lease }]);
  const old = createHwpxTableCaptionSideApi({ check() {}, memory: {}, wasm: {} });
  assert.equal(old.hwpxTableCaptionSideVersion(), 0);
});

test('Core requires a unique original top/bottom table and complete matching caption ownership', async () => {
  const table = {
    section: 0,
    tableNode: 31,
    captionParagraphs: [3],
    sourceCaption: { caption_node: 32, list_node: 33, side: 2 },
  };
  const paragraph = {
    section: 0,
    paragraph: 3,
    tableCaption: { tableNode: 31, captionNode: 32, listNode: 33 },
  };
  const match = (tables, paragraphs = [paragraph]) =>
    projectedHwpxTableCaption({ tables, paragraphs }, target);
  assert.deepEqual(match([table]), { captionNode: 32, side: 'top' });
  assert.deepEqual(match([{ ...table, sourceCaption: { ...table.sourceCaption, side: 3 } }]), {
    captionNode: 32,
    side: 'bottom',
  });
  assert.equal(match([table, table]), null);
  assert.equal(match([{ ...table, createdTableIdentity: '1' }]), null);
  assert.equal(match([{ ...table, sourceCaption: { ...table.sourceCaption, side: 0 } }]), null);
  assert.equal(match([table], []), null);
  assert.equal(match([table], [paragraph, paragraph]), null);
  assert.equal(
    match([table], [{ ...paragraph, tableCaption: { ...paragraph.tableCaption, listNode: 34 } }]),
    null,
  );
  const editor = createEditor({ runtimeFactory: () => assert.fail('no runtime') });
  try {
    for (const step of ['capture', 'apply', 'release']) {
      const kind = 'hwpx-table-caption-side-' + step;
      assert.throws(
        () => editor.requestExperimental({ kind, target }, { mutation: true }),
        /UseTypedEditorOperation/,
      );
      await assert.rejects(editor.readResource({ kind, target }), /UseTypedEditorOperation/);
    }
  } finally {
    await editor.dispose();
  }
});

test('HWP5 caption side uses independent lease and exact LIST caption identity', () => {
  const h = harness(1, dto, 'hwp5');
  assert.equal(h.api.hwp5TableCaptionSideVersion(), 1);
  assert.deepEqual(h.api.captureHwp5TableCaptionSide(target), dto);
  assert.equal(
    h.api.applyHwp5TableCaptionSide(dto.lease, { expected: 'top', side: 'bottom' }).nativeCode,
    1,
  );
  assert.throws(
    () => h.api.applyHwp5TableCaptionSide(dto.lease, { expected: 'top', side: 'bottom' }),
    /StaleHwp5TableCaptionSideCapture/,
  );
  const table = {
    section: 0,
    tableNode: 31,
    captionParagraphs: [3],
    sourceCaption: { caption_node: 32, list_node: 32, side: 2 },
  };
  const paragraph = {
    section: 0,
    paragraph: 3,
    tableCaption: { tableNode: 31, captionNode: 32, listNode: 32 },
  };
  assert.deepEqual(
    projectedHwpxTableCaption({ tables: [table], paragraphs: [paragraph] }, target, 'hwp5'),
    { captionNode: 32, side: 'top' },
  );
  const bad = structuredClone({ tables: [table], paragraphs: [paragraph] });
  bad.tables[0].sourceCaption.list_node = 34;
  bad.paragraphs[0].tableCaption.listNode = 34;
  assert.equal(projectedHwpxTableCaption(bad, target, 'hwp5'), null);
});
