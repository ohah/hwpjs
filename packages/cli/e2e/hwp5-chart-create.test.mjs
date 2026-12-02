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

def chart_resources(path):
    return {k: v for k, v in Cfb(Path(path).read_bytes()).streams.items()
            if k.startswith("BinData/") and v[4:12].hex() == "d0cf11e0a1b11ae1"}

def decode(raw):
    require(u32(raw, 0) == len(raw) - 4, "invalid OLE envelope")
    return Cfb(raw[4:]).streams

profile, *paths = sys.argv[1:]
source = chart_resources(paths[0])
[raw] = source.values()
ole = decode(raw)
edited = len(paths) == 2
if edited:
    output = chart_resources(paths[1])
    require(all(output.get(k) == v for k, v in source.items()), "source OLE changed")
    [latest] = [v for k, v in output.items() if k not in source]
    updated = decode(latest)
    require(ole.keys() == updated.keys(), "OLE streams changed")
    require(all(v == updated[k] for k, v in ole.items() if k not in {"OOXMLChartContents", "\x02OlePres000"}), "unrelated OLE stream changed")
    before = ole["OOXMLChartContents"]
    old_category = '<c:pt idx="1"><c:v>양수</c:v></c:pt>'.encode()
    new_category = '<c:pt idx="1"><c:v>증가</c:v></c:pt>'.encode()
    old_value = b'<c:pt idx="0"><c:v>5</c:v></c:pt>'
    new_value = b'<c:pt idx="0"><c:v>-7.25</c:v></c:pt>'
    require(before.count(old_category) == 2 and before.count(old_value) == 1, "unexpected source literal positions")
    require(updated["OOXMLChartContents"] == before.replace(old_category, new_category).replace(old_value, new_value), "not an exact literal edit")
    require(updated["\x02OlePres000"] != ole["\x02OlePres000"], "preview did not change")
    ole = updated

ns = {"c": "http://schemas.openxmlformats.org/drawingml/2006/chart"}
root = ET.fromstring(ole["OOXMLChartContents"])
bar = root.find(".//c:barChart", ns)
require(bar.find("c:barDir", ns).get("val") == "col", "direction")
require(bar.find("c:grouping", ns).get("val") == ("clustered" if profile == "combo" else "percentStacked"), "grouping")
rows = bar.findall("c:ser", ns)
if profile == "combo":
    line = root.find(".//c:lineChart", ns)
    require(line is not None and len(rows) == 1, "missing combination plot")
    require([e.get("val") for e in bar.findall("c:axId", ns)] == [e.get("val") for e in line.findall("c:axId", ns)], "shared axis references")
    rows += line.findall("c:ser", ns)
values = [[v.text for v in r.findall("./c:val//c:pt/c:v", ns)] for r in rows]
require(values == [["-2", "3", "0"], ["-7.25" if edited else "5", "4", "0"]], "raw values")
for row in rows:
    labels = [v.text for v in row.findall("./c:cat//c:pt/c:v", ns)]
    require(labels == ["혼합", "증가" if edited else "양수", "영"], "raw labels")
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

function verifyChart(profile, ...paths) {
  const independent = spawnSync('python3', ['-B', '-c', oracle, profile, ...paths], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONPATH: helpers },
    timeout: 15000,
  });
  assert.ifError(independent.error);
  assert.equal(independent.status, 0, independent.stderr);
}

async function verifyCliMcpRoundTrip(t, profile) {
  assert.ok(wasm, 'HWPJS_TEST_WASM required');
  assert.match(expectedWasm ?? '', /^[0-9a-f]{64}$/u);
  assert.equal(sha(await readFile(wasm)), expectedWasm);
  const directory = await mkdtemp(join(tmpdir(), 'hwpjs-node-chart-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, 'input.hwp');
  const cliOutput = join(directory, 'cli.hwp');
  const mcpOutput = join(directory, 'mcp.hwp');
  const rejected = join(directory, 'rejected.hwp');
  const rejectedEdit = join(directory, 'rejected-edit.hwp');
  const lateEdit = join(directory, 'late-edit.hwp');
  const staleRef = join(directory, 'stale-ref.hwp');
  const noOpEdit = join(directory, 'no-op-edit.hwp');
  const editedCLI = join(directory, 'edited-cli.hwp');
  const editedMCP = join(directory, 'edited-mcp.hwp');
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
      profile:
        profile === 'combo'
          ? 'spec24-registered-png-presentation-column-line-combo-v1'
          : 'spec24-registered-png-presentation-percent-stacked-column-v1',
      ...(profile === 'combo' ? { combo: {} } : {}),
      width: 14000,
      height: 8000,
      preview: { width: 350, height: 200 },
      categories: ['혼합', '양수', '영'],
      series: [
        {
          name: '계열 A',
          ...(profile === 'combo' ? { family: 'column', value_axis: 'primary' } : {}),
          values: [-2, 3, 0],
        },
        {
          name: '계열 B',
          ...(profile === 'combo' ? { family: 'line', value_axis: 'primary' } : {}),
          values: [5, 4, 0],
        },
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
  const originalChart = await readFile(cliOutput);
  const chartSha = sha(originalChart);
  const edit = {
    kind: 'chart-data-edit',
    coordinates: 'current-transaction',
    reference: reference[1],
    edits: [
      { category: { category: 1, expected: '양수', value: '증가' } },
      { value: { series: 1, category: 0, expected: '5', value: '-7.25' } },
    ],
  };
  const runEdit = (output, operations) =>
    runCLI([
      'apply',
      cliOutput,
      '--expect-sha256',
      chartSha,
      '--operations',
      JSON.stringify(operations),
      '--output',
      output,
      '--allow-stale-layout',
    ]);
  const edited = runEdit(editedCLI, [edit]);
  assert.equal(edited.status, 0, edited.stderr);
  assert.match(edited.stdout, /appliedOperations: 1/u);
  const editedStructure = runCLI(['read', editedCLI, '--view', 'structure']);
  assert.equal(editedStructure.status, 0, editedStructure.stderr);
  const editedReference = editedStructure.stdout.match(/^Reference (.+)$/mu);
  assert.ok(editedReference);
  assert.notEqual(editedReference[1], reference[1]);
  const editedDetails = runCLI(['object', editedCLI, '--ref', editedReference[1]]);
  assert.equal(editedDetails.status, 0, editedDetails.stderr);
  assert.match(editedDetails.stdout, /증가/u);
  assert.match(editedDetails.stdout, /-7\.25/u);
  const noop = runEdit(noOpEdit, [
    { ...edit, edits: [{ value: { series: 1, category: 0, expected: '5', value: '5' } }] },
  ]);
  assert.equal(noop.status, 0, noop.stderr);
  assert.match(noop.stdout, /changed: false/u);
  assert.deepEqual(await readFile(noOpEdit), originalChart);
  const stale = runCLI([
    'apply',
    editedCLI,
    '--expect-sha256',
    sha(await readFile(editedCLI)),
    '--operations',
    JSON.stringify([edit]),
    '--output',
    staleRef,
    '--allow-stale-layout',
  ]);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /published: false/u);
  const refused = runEdit(rejectedEdit, [
    { ...edit, edits: [{ value: { series: 1, category: 0, expected: '-1', value: '-7.25' } }] },
  ]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /published: false/u);
  const late = runEdit(lateEdit, [
    edit,
    {
      kind: 'splice',
      coordinates: 'current-transaction',
      section: 0,
      paragraph: 0,
      startUnit: 0,
      endUnit: 1,
      expectedText: 'stale',
      expectedRangeText: 's',
      text: 'X',
    },
  ]);
  assert.equal(late.status, 1);
  assert.match(late.stderr, /OperationTextPreconditionFailed/u);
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
    const editedReply = await client.callTool({
      name,
      arguments: {
        ...args,
        inputPath: cliOutput,
        outputPath: editedMCP,
        expectedSha256: chartSha,
        operations: [edit],
      },
    });
    assert.notEqual(editedReply.isError, true, JSON.stringify(editedReply));
  } finally {
    await client.close();
  }
  await assert.rejects(readFile(rejected), { code: 'ENOENT' });
  assert.deepEqual(await readFile(source), original);
  assert.deepEqual(await readFile(cliOutput), await readFile(mcpOutput));
  for (const file of [rejectedEdit, lateEdit, staleRef])
    await assert.rejects(readFile(file), { code: 'ENOENT' });
  assert.deepEqual(await readFile(cliOutput), originalChart);
  assert.deepEqual(await readFile(editedCLI), await readFile(editedMCP));
  verifyChart(profile, cliOutput);
  verifyChart(profile, cliOutput, editedCLI);
}

for (const profile of ['stacked', 'combo']) {
  test(`built CLI and MCP create and edit an identical HWP5 ${profile} chart`, (t) =>
    verifyCliMcpRoundTrip(t, profile));
}
