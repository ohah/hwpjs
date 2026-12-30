import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { workerCanvasHarness } from './worker-harness.mjs';

const source = fileURLToPath(
  new URL('../../fixtures/newcharts/chart-create-barChart.hwpx', import.meta.url),
);
// Every change applies to the chart and to the object that stands in for it.
const EDIT = `
import io, json, sys
from zipfile import ZipFile
changes = json.loads(sys.argv[2])
output = io.BytesIO()
with ZipFile(sys.argv[1]) as old, ZipFile(output, "w") as new:
    for entry in old.infolist():
        data = old.read(entry)
        for name, before, after in changes:
            if name in entry.filename:
                if before.encode() not in data:
                    raise ValueError(before)
                data = data.replace(before.encode(), after.encode())
        new.writestr(entry, data)
sys.stdout.buffer.write(output.getvalue())
`;

const harness = (t) => workerCanvasHarness(t, { paintFrames: true });
async function open(h, changes = [], file = source) {
  const bytes = execFileSync('python3', ['-I', '-c', EDIT, file, JSON.stringify(changes)]);
  assert.equal((await h.send({ kind: 'load', format: 'hwpx', bytes })).error, undefined);
  const { content, error } = await h.send({ kind: 'enable' });
  assert.equal(error, undefined);
  h.renderer.chartReader(
    async (section, wrapper) =>
      (await h.send({ kind: 'chart-display', section, wrapper }, false)).chart,
  );
  h.renderer.show(content);
  h.paint();
  await new Promise((resolve) => setImmediate(resolve));
  h.paint();
  const layout = h.renderer.layout();
  assert.equal(layout.state, 'paginated', layout.error);
  const [chart] = h.renderer.chartPreviews();
  const box = chart && [chart.x, chart.y, chart.width, chart.height].map((v) => Math.round(v));
  const line = layout.rows.find((row) => row.kind === 'text');
  return { layout, chart, box, line, content };
}
const SECTION = 'Contents/section0.xml';

test('a chart that cannot be drawn keeps its place on the page', async (t) => {
  const h = await harness(t);
  const drawn = await open(h);
  assert.equal(drawn.chart.placeholder, false);
  const unknown = await open(h, [['Chart/', 'c:barChart', 'c:laterChart']]);
  assert.equal(unknown.chart.placeholder, true);
  assert.deepEqual(unknown.box, drawn.box);
  assert.equal(unknown.layout.pages.length, drawn.layout.pages.length);
});

test('the outer margins of a chart in a line belong to the line', async (t) => {
  const h = await harness(t);
  const margins = [
    SECTION,
    '<hp:outMargin left="0" right="0" top="0" bottom="0"/>',
    '<hp:outMargin left="750" right="1500" top="2250" bottom="3000"/>',
  ];
  const ignoreSpacing = [SECTION, 'affectLSpacing="1"', 'affectLSpacing="0"'];
  // A 70 px margin advances the next line by 112 px at 160% only with affectLSpacing.
  for (const [changes, advance] of [
    [[], 112],
    [[ignoreSpacing], 70],
  ]) {
    const plain = await open(h, changes);
    const { box, layout, line } = await open(h, [...changes, margins]);
    const [x, y, width, height] = plain.box;
    assert.deepEqual(box, [x + 10, y + 30, width, height]);
    assert.ok(Math.abs(line.height - plain.line.height - advance) < 0.1, String(line.height));
    assert.equal(layout.chartWrapReservations[0].overflow, undefined);
  }
});

test('a chart behind the text or in front of it takes no room', async (t) => {
  const h = await harness(t);
  for (const wrap of ['BEHIND_TEXT', 'IN_FRONT_OF_TEXT']) {
    const { box, layout, line } = await open(h, [
      [SECTION, 'treatAsChar="1"', 'treatAsChar="0"'],
      [SECTION, 'textWrap="SQUARE"', `textWrap="${wrap}"`],
      [SECTION, 'horzOffset="0"', 'horzOffset="6000"'],
      [SECTION, 'vertOffset="0"', 'vertOffset="9000"'],
    ]);
    assert.ok(line.height < 40, String(line.height));
    const [reserved] = layout.chartWrapReservations;
    assert.equal(reserved.inline, undefined);
    assert.deepEqual(box.slice(2), [288, 192]);
    assert.deepEqual([box[0] - Math.round(line.x ?? 96), box[1] > 200], [80, true]);
  }
});

test('a chart wider than the page is shown and only a printout refuses it', async (t) => {
  const { box, chart, layout, content } = await open(await harness(t), [
    [SECTION, '<hp:sz width="21600"', '<hp:sz width="90000"'],
  ]);
  assert.equal(chart.placeholder, false);
  assert.equal(box[2], 1200);
  assert.equal(layout.chartWrapReservations[0].overflow, 'InlineChartPageOverflow');
  assert.throws(() => planPrintRaster(layout, 1, 0, content), {
    message: 'IncompletePrintLayout:InlineChartPageOverflow',
  });
});

test('an inline chart can set the percentage spacing before the next paragraph', async (t) => {
  const h = await harness(t);
  const file = fileURLToPath(
    new URL('../../apps/docs/docs/public/editor/fixtures/chart-data-edit.hwpx', import.meta.url),
  );
  const spaced = await open(h, [], file);
  const plain = await open(h, [[SECTION, 'affectLSpacing="1"', 'affectLSpacing="0"']], file);
  assert.deepEqual(spaced.box, plain.box);
  assert.equal(spaced.layout.pages.length, 2);
  assert.equal(plain.layout.pages.length, 1);
  const bodyPages = (layout) =>
    layout.rows
      .filter((row) => row.kind === 'text' && row.paragraph === 3)
      .map((row) => row.pageOrdinal);
  assert.deepEqual(bodyPages(spaced.layout), [0, 0, 1]);
  assert.deepEqual(bodyPages(plain.layout), [0, 0, 0]);
});
