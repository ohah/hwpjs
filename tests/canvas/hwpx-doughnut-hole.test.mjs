import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { workerCanvasHarness } from './worker-harness.mjs';

const fixtures = new URL('../../fixtures/newcharts/', import.meta.url);
const doughnut = readFileSync(new URL('chart-create-doughnutChart.hwpx', fixtures));

function withHoleElement(element) {
  return execFileSync(
    'python3',
    [
      '-c',
      `
import io, sys, zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as source:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as target:
        for info in source.infolist():
            data = source.read(info)
            if info.filename == "Chart/hwpjs-created-0.xml":
                old = b'<c:holeSize val="50"/>'
                if data.count(old) != 1:
                    raise ValueError("Expected one explicit source hole size")
                data = data.replace(old, sys.argv[1].encode("ascii"), 1)
            target.writestr(info, data)
    sys.stdout.buffer.write(output.getvalue())
`,
      element,
    ],
    { input: doughnut },
  );
}

async function renderChart(t, bytes) {
  const h = await workerCanvasHarness(t, { paintFrames: true });
  const arcs = [];
  h.canvas.getContext().arc = (...args) => arcs.push(args);
  assert.equal((await h.send({ kind: 'load', format: 'hwpx', bytes })).error, undefined);
  const enabled = await h.send({ kind: 'enable' });
  assert.equal(enabled.error, undefined);
  assert.equal(enabled.content.chartTargets.length, 1);
  let observed;
  h.renderer.chartReader(async (section, wrapper) => {
    const reply = await h.send({ kind: 'chart-display', section, wrapper }, false);
    assert.equal(reply.error, undefined);
    observed = reply.chart;
    return observed;
  });
  h.renderer.show(enabled.content);
  h.paint();
  await new Promise((resolve) => setImmediate(resolve));
  h.paint();
  assert.ok(observed);
  return { arcs, charts: h.renderer.chartPreviews(), observed };
}

for (const [name, bytes, sourceValue, ratio] of [
  ['explicit 50', doughnut, 50, 0.5],
  ['schema default', withHoleElement('<c:holeSize/>'), null, 0.1],
]) {
  test(`HWPX doughnut paints both rings with ${name} through Reader and Canvas`, async (t) => {
    const { arcs, charts, observed } = await renderChart(t, bytes);
    assert.equal(observed.plot_settings[0].hole_size.value, sourceValue);
    assert.equal(charts.length, 1);
    const { rings, warnings } = charts[0].primitives;
    assert.equal(rings.length, 2);
    assert.equal(warnings.includes('PreviewDefaultDoughnutHoleSize'), sourceValue === null);
    assert.equal(arcs.length, 10);
    for (let i = 0; i < arcs.length; i += 2) {
      const [x, y, outer, start, end, reverse] = arcs[i];
      const [ix, iy, inner, innerStart, innerEnd, innerReverse] = arcs[i + 1];
      assert.deepEqual([ix, iy, innerStart, innerEnd, innerReverse], [x, y, end, start, true]);
      assert.ok(outer > inner && inner > 0 && !reverse);
    }
    assert.ok(Math.abs(arcs[1][2] / arcs.at(-2)[2] - ratio) < 1e-12);
    assert.equal(arcs[0][2], arcs[5][2]);
  });
}

test('HWPX wholly omitted holeSize has no schema-supplied value', async (t) => {
  const { arcs, charts, observed } = await renderChart(t, withHoleElement(''));
  assert.equal(observed.plot_settings[0].hole_size, null);
  assert.equal(charts.length, 1);
  assert.equal(charts[0].placeholder, true);
  assert.equal(charts[0].primitives.state, 'unavailable');
  assert.deepEqual(arcs, []);
});

test('HWPX 2D pie still paints filled sectors through Reader and Canvas', async (t) => {
  const { arcs, charts } = await renderChart(
    t,
    readFileSync(new URL('chart-create-pieChart.hwpx', fixtures)),
  );
  assert.equal(charts.length, 1);
  assert.ok(charts[0].primitives.pie);
  assert.equal(arcs.length, 2);
  assert.ok(arcs.every((arc) => !arc[5]));
});
