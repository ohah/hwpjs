import assert from 'node:assert/strict';
import test from 'node:test';
import { createHwpxChartTitleCommands } from '../../../../web/preview/hwpx-chart-title-commands.mjs';

test('Worker only exposes the title observation and closes stale, reset and foreign receipts', () => {
  let revision = 1;
  let writes = 0;
  let available = true;
  const privateWitness = Object.freeze({
    section: 1,
    wrapper: 2,
    title: 'A',
    maxBytes: 8,
    raw: 'private',
  });
  const editor = {
    captureHwpxChartTitle(...args) {
      assert.deepEqual(args, [1, 2]);
      return privateWitness;
    },
    editHwpxChartTitle(capture, change) {
      assert.equal(capture, privateWitness);
      assert.deepEqual(change, { expected: 'A', value: 'B' });
      writes++;
      return { application: 'applied' };
    },
    historyRevision: () => revision,
  };
  let active = editor;
  const wire = createHwpxChartTitleCommands(
    () => active,
    () => available,
  );
  const capture = () =>
    wire.handle({ kind: 'hwpx-chart-title-capture', target: { section: 1, wrapper: 2 } });
  const apply = (key) => wire.apply({ key, change: { expected: 'A', value: 'B' } });
  available = false;
  assert.throws(capture, /HwpxChartTitleEditUnavailable/);
  available = true;
  const first = capture();
  assert.deepEqual(first.capture, { section: 1, wrapper: 2, title: 'A', maxBytes: 8 });
  revision++;
  assert.throws(() => apply(first.key), /StaleChartTitle/);
  const second = capture();
  active = { ...editor };
  assert.throws(() => apply(second.key), /StaleChartTitle/);
  active = editor;
  wire.reset();
  assert.throws(() => apply(second.key), /StaleChartTitle/);
  const third = capture();
  wire.handle({ kind: 'hwpx-chart-title-release', key: third.key });
  assert.throws(() => apply(third.key), /StaleChartTitle/);
  const final = capture();
  assert.deepEqual(apply(final.key), { application: 'applied' });
  assert.throws(() => apply(final.key), /StaleChartTitle/);
  assert.equal(writes, 1);
});
