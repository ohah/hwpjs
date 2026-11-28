import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const cli =
  process.env.HWPJS_CHART_E2E_CLI ?? fileURLToPath(new URL('../dist/cli.mjs', import.meta.url));
const mcp =
  process.env.HWPJS_CHART_E2E_MCP ?? fileURLToPath(new URL('../dist/mcp.mjs', import.meta.url));
const helpers = fileURLToPath(new URL('../../../tests/helpers', import.meta.url));
const wasm = process.env.HWPJS_TEST_WASM;
const expectedWasm = process.env.HWPJS_TEST_WASM_SHA256;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

function runCLI(args) {
  const result = spawnSync(process.execPath, [cli, ...args, '--wasm', wasm], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null, result.stderr);
  return result;
}

const oracle = String.raw`
from pathlib import Path
from source_grid_cfb import Cfb, require, u32
from xml.etree import ElementTree as ET
import sys, zlib

streams = Cfb(Path(sys.argv[1]).read_bytes()).streams
[raw] = [v for k, v in streams.items() if k.startswith("BinData/") and v[4:12].hex() == "d0cf11e0a1b11ae1"]
require(u32(raw, 0) == len(raw) - 4, "invalid OLE envelope")
ole = Cfb(raw[4:]).streams
ns = {"c": "http://schemas.openxmlformats.org/drawingml/2006/chart"}
bar = ET.fromstring(ole["OOXMLChartContents"]).find(".//c:barChart", ns)
require(bar.find("c:barDir", ns).get("val") == "col", "direction")
require(bar.find("c:grouping", ns).get("val") == "percentStacked", "grouping")
rows = bar.findall("c:ser", ns)
values = [[int(v.text) for v in r.findall("./c:val//c:pt/c:v", ns)] for r in rows]
require(values == [[-2, 3, 0], [5, 4, 0]], "raw values")
labels = [v.text for v in rows[0].findall("./c:cat//c:pt/c:v", ns)]
require(labels == ["혼합", "양수", "영"], "raw labels")
registered = ole["\x02OlePres000"]
png = registered[40:]
require(registered[4:8] == b"PNG\0" and u32(registered, 36) == len(png), "missing presentation")
require(png[:8] == bytes.fromhex("89504e470d0a1a0a"), "PNG signature")
require(int.from_bytes(png[16:20], "big") == 350 and int.from_bytes(png[20:24], "big") == 200, "PNG size")
offset, idat = 8, []
while offset < len(png):
    length = int.from_bytes(png[offset:offset + 4], "big")
    kind, data = png[offset+4:offset+8], png[offset+8:offset+8+length]
    require(len(data) == length, "truncated PNG")
    require(zlib.crc32(kind + data) == int.from_bytes(png[offset+8+length:offset+12+length], "big"), "PNG CRC")
    if kind == b"IDAT":
        idat.append(data)
    offset += 12 + length
require(offset == len(png) and kind == b"IEND" and zlib.decompress(b"".join(idat)), "PNG raster")
`;

test('built CLI and MCP create an identical HWP5 chart with a Node-encoded PNG', async (t) => {
  assert.ok(wasm, 'HWPJS_TEST_WASM required');
  assert.match(expectedWasm ?? '', /^[0-9a-f]{64}$/u);
  assert.equal(sha(await readFile(wasm)), expectedWasm);
  const directory = await mkdtemp(join(tmpdir(), 'hwpjs-node-chart-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, 'input.hwp');
  const cliOutput = join(directory, 'cli.hwp');
  const mcpOutput = join(directory, 'mcp.hwp');
  const rejected = join(directory, 'rejected.hwp');
  const create = runCLI(['create', '--format', 'hwp5', '--output', source]);
  assert.equal(create.status, 0, create.stderr);
  const original = await readFile(source);
  const documentSha = sha(original);
  const before = runCLI(['paragraph', source, '--target', 's0:p0']);
  assert.equal(before.status, 0, before.stderr);
  const captured = before.stdout.match(/^expectedText \(JSON ASCII\):\n(.+)$/mu);
  assert.ok(captured);
  const expectedText = JSON.parse(captured[1]);
  const operation = {
    kind: 'chart-create',
    coordinates: 'current-transaction',
    selector: { section: 0, paragraph: 0 },
    unit: expectedText.length - 1,
    expectedText,
    payload: {
      profile: 'spec24-registered-png-presentation-percent-stacked-column-v1',
      width: 14000,
      height: 8000,
      preview: { width: 350, height: 200 },
      categories: ['혼합', '양수', '영'],
      series: [
        { name: '계열 A', values: [-2, 3, 0] },
        { name: '계열 B', values: [5, 4, 0] },
      ],
    },
  };
  const cliResult = runCLI([
    'apply',
    source,
    '--expect-sha256',
    documentSha,
    '--operations',
    JSON.stringify([operation]),
    '--output',
    cliOutput,
    '--allow-stale-layout',
  ]);
  assert.equal(cliResult.status, 0, cliResult.stderr);
  assert.match(cliResult.stdout, /appliedOperations: 1/u);
  const reopen = runCLI(['read', cliOutput, '--view', 'structure']);
  assert.equal(reopen.status, 0, reopen.stderr);
  const reference = reopen.stdout.match(/^Reference (.+)$/mu);
  assert.ok(reference);
  const details = runCLI(['object', cliOutput, '--ref', reference[1]]);
  assert.equal(details.status, 0, details.stderr);
  assert.match(details.stdout, /hwp5_chart/u);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcp, ...(mcp === cli ? ['mcp'] : []), '--wasm', wasm],
  });
  const client = new Client({ name: 'hwpjs-chart-e2e', version: '1' }, { capabilities: {} });
  try {
    await client.connect(transport);
    const name = 'apply_document_changes';
    const args = {
      inputPath: source,
      outputPath: mcpOutput,
      expectedSha256: documentSha,
      operations: [operation],
      allowStaleLayout: true,
    };
    const reply = await client.callTool({ name, arguments: args });
    assert.notEqual(reply.isError, true, JSON.stringify(reply));
    const failure = await client.callTool({
      name,
      arguments: { ...args, outputPath: rejected, operations: [operation, operation] },
    });
    assert.equal(failure.isError, true);
    assert.match(JSON.stringify(failure), /OperationTextPreconditionFailed/u);
  } finally {
    await client.close();
  }
  await assert.rejects(readFile(rejected), { code: 'ENOENT' });
  assert.deepEqual(await readFile(source), original);
  assert.deepEqual(await readFile(cliOutput), await readFile(mcpOutput));
  const independent = spawnSync('python3', ['-B', '-c', oracle, cliOutput], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONPATH: helpers },
    timeout: 15000,
  });
  assert.ifError(independent.error);
  assert.equal(independent.status, 0, independent.stderr);
});
