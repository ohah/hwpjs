// Writes the repository-authored dual-axis example to stdout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCfbReader } from '../../js/cfb.mjs';

assert.equal(process.argv.length, 3, 'Usage: node hwpx-editable-combo-fixture.mjs WASM');
const chartPath = 'Chart/hwpjs-created-0.xml';
const olePath = 'BinData/hwpjs-created-chart-0.ole';
const preview = execFileSync('python3', [
  fileURLToPath(new URL('./hwpx-combo-fixture.py', import.meta.url)),
  'dual',
]);
const extract = `
import base64, io, json, sys, zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as source:
    print(json.dumps([base64.b64encode(source.read(name)).decode() for name in sys.argv[1:]]))
`;
const [sourceXml, envelope] = JSON.parse(
  execFileSync('python3', ['-c', extract, chartPath, olePath], { input: preview }),
).map((part) => Buffer.from(part, 'base64'));

// Keep the explicit hidden data-label setting used in the matched edit candidate.
const chart = Buffer.from(
  sourceXml
    .toString('utf8')
    .replace('<c:gapWidth', '<c:dLbls><c:showVal val="0"/></c:dLbls><c:gapWidth'),
);
assert.notDeepEqual(chart, sourceXml);
assert.equal(envelope.readUInt32LE(), envelope.length - 4);
const cfb = await createCfbReader(readFileSync(process.argv[2]));
let embedded;
try {
  cfb.parse(envelope.subarray(4), { strict: true });
  const document = cfb.document();
  const streams = document.nodes.filter(({ name }) => name === 'OOXMLChartContents');
  assert.equal(streams.length, 1);
  streams[0].content = chart;
  const payload = cfb.write(document);
  embedded = Buffer.alloc(4 + payload.length);
  embedded.writeUInt32LE(payload.length);
  embedded.set(payload, 4);
} finally {
  cfb.close();
}

const repack = `
import base64, io, json, sys, zipfile
request = json.load(sys.stdin)
output = io.BytesIO()
with zipfile.ZipFile(io.BytesIO(base64.b64decode(request.pop("package")))) as source:
    with zipfile.ZipFile(output, "w") as target:
        target.comment = source.comment
        for info in source.infolist():
            payload = request.get(info.filename)
            target.writestr(info, source.read(info) if payload is None else base64.b64decode(payload))
sys.stdout.buffer.write(output.getvalue())
`;
process.stdout.write(
  execFileSync('python3', ['-c', repack], {
    input: JSON.stringify({
      package: preview.toString('base64'),
      [chartPath]: chart.toString('base64'),
      [olePath]: embedded.toString('base64'),
    }),
  }),
);
