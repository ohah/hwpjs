import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { workerCanvasHarness } from './worker-harness.mjs';

test('real HWP5 area chart selection requires the current painted control node', async (t) => {
  const h = await workerCanvasHarness(t, { paintFrames: true });
  const bytes = readFileSync(
    new URL(
      '../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-area.hwp',
      import.meta.url,
    ),
  );
  assert.equal((await h.send({ kind: 'load', format: 'hwp5', bytes })).error, undefined);
  const enabled = await h.send({ kind: 'enable' });
  assert.equal(enabled.error, undefined);
  assert.equal(enabled.content.hwp5ChartTargets.length, 1);
  const { section, controlNode } = enabled.content.hwp5ChartTargets[0];
  const display = await h.send({ kind: 'hwp5-chart-display', section, controlNode }, false);
  assert.equal(display.error, undefined);
  h.renderer.hwp5ChartReader(async () => display.chart);
  h.renderer.show(enabled.content);
  await new Promise((resolve) => setImmediate(resolve));
  h.paint();

  const charts = h.renderer.chartPreviews();
  assert.equal(charts.length, 1);
  assert.equal(charts[0].provisional, false);
  const { x, y, width, height } = charts[0];
  const center = [x + width / 2, y + height / 2];
  const target = { kind: 'hwp5-chart', section, controlNode };
  assert.deepEqual(h.renderer.objectAtLogicalPoint(...center), target);
  assert.equal(
    h.controller.selectPaintedObject(
      { ...target, controlNode: controlNode + 1 },
      ...center,
      () => true,
    ),
    false,
  );
  assert.equal(
    h.controller.selectPaintedObject(target, ...center, () => false),
    false,
  );
  assert.equal(
    h.controller.selectPaintedObject(target, ...center, () => true),
    true,
  );
});
