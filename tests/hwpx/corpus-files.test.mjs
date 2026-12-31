import assert from 'node:assert/strict';
import test from 'node:test';
import {
  portableHwpxDiagnostics,
  selectHwpxFiles,
  trackedHwpxFiles,
} from '../../tools/hwpx-corpus-files.mjs';

test('HWPX corpus includes demos and preserves NUL-separated paths', () => {
  assert.deepEqual(selectHwpxFiles('fixtures/a.hwpx\0demo/a b.hwpx\0demo/한글.hwpx\0other.hwp\0'), [
    'fixtures/a.hwpx',
    'demo/a b.hwpx',
    'demo/한글.hwpx',
  ]);
  assert.throws(() => selectHwpxFiles('other.hwp\0'), /EmptyFixtureInventory/);
  assert.throws(() => selectHwpxFiles('a.hwpx\0a.hwpx\0'), /DuplicateFixturePath/);
});

test('HWPX tracked corpus includes the public noori demo', () => {
  const files = trackedHwpxFiles();
  assert(files.includes('legacy/rust/documents/docs/public/demo/noori.hwpx'));
  assert(files.includes('legacy/rust/crates/hwp-core/tests/fixtures/noori.hwpx'));
  assert.equal(new Set(files).size, files.length);
});

test('부분 입력은 경로와 고정된 파일 내용이 모두 일치해야 한다', () => {
  const partial = portableHwpxDiagnostics();
  const fake = Buffer.from('not a document');
  assert.equal(partial.check('fixtures/chart.hwpx', fake), undefined);
  assert.throws(
    () => partial.check('src/testing/fixtures/portable-five/chart.hwpx', fake),
    /UnexpectedPortableFixtureBytes/,
  );
  assert.throws(() => partial.count(), /IncompletePortableFixtureInventory/);
});
