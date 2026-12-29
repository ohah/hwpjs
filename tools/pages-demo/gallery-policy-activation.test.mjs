import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  CURRENT_PUBLIC_FIXTURE_POLICY,
  ANCHORED_PICTURE_RECEIPT,
  HWP5_LINE_CHART_RECEIPT,
  HWP5_VERTICAL_MARGINS_RECEIPT,
  HWP5_MARGIN_BASE_POLICY,
  HWP5_MARGIN_RECEIPT,
  loadPublicFixtureBaselinePolicy,
  loadPublicFixtureExtension,
} from './fixture-extension.mjs';
import { publicFixtureModules } from './public-fixture-modules.mjs';
import { checkJavaScriptModule, checkJavaScriptModules } from './javascript-syntax.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url)),
  bytes = (name) => readFile(new URL('./' + name, import.meta.url)),
  sha = (b) => createHash('sha256').update(b).digest('hex');
test('batched syntax check parses independent modules without running or loading them', () => {
  const good = [
    ['a.js', 'import value from "./absent.js"; export default value;'],
    ['b.js', 'throw new Error("not run"); export const x = await Promise.resolve(1);'],
  ];
  for (const [, source] of good) assert.doesNotThrow(() => checkJavaScriptModule(source));
  assert.doesNotThrow(() => checkJavaScriptModules(good));
  const bad = 'export const broken =;';
  assert.throws(() => checkJavaScriptModule(bad));
  assert.throws(
    () => checkJavaScriptModules([...good, ['bad.js', bad]]),
    (error) => error.status === 1 && error.stderr.toString().includes('bad.js:'),
  );
});
test('archived128 is the exact approved margin target and archived126 remains the immutable receipt basis', async () => {
  const [current, old, target, receiptBytes] = await Promise.all([
    bytes('public-gallery-fixtures-128.json'),
    bytes('public-gallery-fixtures-126.json'),
    bytes('hwp5-outer-margins-fixture-policy.json'),
    bytes('hwp5-outer-margins-fixture-receipt.json'),
  ]);
  const receipt = JSON.parse(receiptBytes),
    active = JSON.parse(current),
    historical = JSON.parse(old);
  assert.equal(active.files.length, 128);
  assert.equal(historical.files.length, 126);
  assert.deepEqual(current, target);
  assert.equal(sha(old), receipt.basePolicySHA256);
  assert.equal(sha(current), receipt.targetPolicySHA256);
  assert.deepEqual(active.files, [...historical.files, ...receipt.additions.map((a) => a.row)]);
  assert.equal(
    sha(receiptBytes),
    'ce88245934d54e71730dac64770ab71dced91a6b627ac920eae4ee58a7c7f243',
  );
});
test('archived129 appends only the approved line file and preserves the archived basis', async () => {
  const receiptPath = resolve(root, HWP5_LINE_CHART_RECEIPT);
  const baseline = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const current = await bytes('public-gallery-fixtures-129.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.equal(sha(baseline), receipt.basePolicySHA256);
  assert.equal(sha(current), receipt.targetPolicySHA256);
  assert.deepEqual(JSON.parse(current).files, [
    ...JSON.parse(baseline).files,
    receipt.additions[0].row,
  ]);
  assert.equal(
    sha(await readFile(resolve(root, receipt.additions[0].sourcePath))),
    receipt.additions[0].row.sha256,
  );
});
test('archived131 appends the exact vertical-margin samples to the archived129', async () => {
  const receiptPath = resolve(root, HWP5_VERTICAL_MARGINS_RECEIPT);
  const baseline = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const current = await bytes('public-gallery-fixtures-131.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.equal(sha(baseline), receipt.basePolicySHA256);
  assert.equal(sha(current), receipt.targetPolicySHA256);
  assert.deepEqual(JSON.parse(current).files, [
    ...JSON.parse(baseline).files,
    ...receipt.additions.map((item) => item.row),
  ]);
  for (const item of receipt.additions)
    assert.equal(sha(await readFile(resolve(root, item.sourcePath))), item.row.sha256);
});
test('actual producer policy reader defaults to 170 and historical margin extension uses126 without touching the receipt', async () => {
  for (const extension of [undefined, resolve(root, HWP5_MARGIN_RECEIPT)]) {
    const reads = [];
    const data = await loadPublicFixtureBaselinePolicy({
      root,
      receiptPath: extension,
      async read(path) {
        reads.push(path);
        return readFile(path);
      },
    });
    assert.deepEqual(reads, [
      resolve(
        root,
        extension === undefined ? CURRENT_PUBLIC_FIXTURE_POLICY : HWP5_MARGIN_BASE_POLICY,
      ),
    ]);
    assert.equal(JSON.parse(data).files.length, extension === undefined ? 170 : 126);
  }
  let extra = 0;
  assert.equal(
    await loadPublicFixtureExtension({
      root,
      receiptPath: undefined,
      read() {
        extra++;
        throw Error('UnexpectedReceiptIO');
      },
    }),
    null,
  );
  assert.equal(extra, 0);
});
test('current170 source metadata covers every exact ID without rewriting historical sourceHEAD', async () => {
  const [
    policyBytes,
    sourceBytes,
    historicalBytes,
    receiptBytes,
    lineReceiptBytes,
    verticalReceiptBytes,
    anchoredReceiptBytes,
    horizontalReceiptBytes,
    pieReceiptBytes,
    pageRestartReceiptBytes,
    tableMergeReceiptBytes,
    floatingChartReceiptBytes,
    doughnutReceiptBytes,
    areaReceiptBytes,
    scatterReceiptBytes,
    bubbleReceiptBytes,
    stockReceiptBytes,
    curveReceiptBytes,
    radarReceiptBytes,
    bar3dReceiptBytes,
    pie3dReceiptBytes,
    splitPieReceiptBytes,
    area3dReceiptBytes,
    surface3dReceiptBytes,
    wireframeReceiptBytes,
    stackedReceiptBytes,
    percentReceiptBytes,
    continuedNoteReceiptBytes,
    noteNumberCharactersReceiptBytes,
    hwpxMultilineNoteReceiptBytes,
    tableDefaultBorderReceiptBytes,
    comboReceiptBytes,
    dualComboReceiptBytes,
    editableComboReceiptBytes,
    hwp5EditableComboReceiptBytes,
    chartTitleReceiptBytes,
  ] = await Promise.all([
    bytes('public-gallery-fixtures.json'),
    bytes('public-gallery-current-sources.json'),
    bytes('public-gallery-sources.json'),
    bytes('hwp5-outer-margins-fixture-receipt.json'),
    bytes('hwp5-line-chart-fixture-receipt.json'),
    bytes('hwp5-vertical-margins-fixture-receipt.json'),
    bytes('anchored-picture-fixture-receipt.json'),
    bytes('hwp5-horizontal-chart-fixture-receipt.json'),
    bytes('hwp5-pie-chart-fixture-receipt.json'),
    bytes('page-restart-fixture-receipt.json'),
    bytes('table-merge-fixture-receipt.json'),
    bytes('hwp5-floating-chart-offset-fixture-receipt.json'),
    bytes('hwp5-doughnut-chart-fixture-receipt.json'),
    bytes('hwp5-area-chart-fixture-receipt.json'),
    bytes('hwp5-scatter-chart-fixture-receipt.json'),
    bytes('hwp5-bubble-chart-fixture-receipt.json'),
    bytes('hwp5-stock-chart-fixture-receipt.json'),
    bytes('hwp5-scatter-curve-chart-fixture-receipt.json'),
    bytes('hwp5-radar-chart-fixture-receipt.json'),
    bytes('hwp5-3d-bar-chart-fixture-receipt.json'),
    bytes('hwp5-pie3d-chart-fixture-receipt.json'),
    bytes('hwp5-split-pie-chart-fixture-receipt.json'),
    bytes('hwp5-3d-area-chart-fixture-receipt.json'),
    bytes('hwp5-3d-surface-chart-fixture-receipt.json'),
    bytes('hwp5-flat-wireframe-chart-fixture-receipt.json'),
    bytes('hwp5-stacked-chart-fixture-receipt.json'),
    bytes('hwp5-percent-stacked-chart-fixture-receipt.json'),
    bytes('hwp5-continued-note-numbering-fixture-receipt.json'),
    bytes('hwp5-note-number-characters-fixture-receipt.json'),
    bytes('hwpx-multiline-note-fixture-receipt.json'),
    bytes('table-insert-default-border-fixture-receipt.json'),
    bytes('hwpx-same-axis-combo-fixture-receipt.json'),
    bytes('hwpx-dual-axis-combo-fixture-receipt.json'),
    bytes('hwpx-editable-dual-axis-combo-fixture-receipt.json'),
    bytes('hwp5-editable-combo-fixture-receipt.json'),
    bytes('chart-title-fixture-receipt.json'),
  ]);
  const policy = JSON.parse(policyBytes),
    current = JSON.parse(sourceBytes),
    historic = JSON.parse(historicalBytes),
    receipt = JSON.parse(receiptBytes);
  assert.equal(current.schemaVersion, 1);
  assert.equal(current.policy, 'public-gallery-fixtures.json');
  assert.equal(current.policySHA256, sha(policyBytes));
  assert.deepEqual(
    Object.keys(current.sourcePaths),
    policy.files.map((r) => r.id),
  );
  assert.equal(Object.keys(current.sourcePaths).length, 170);
  assert.equal('sourceHEAD' in current, false);
  assert.equal(historic.sourceHEAD, '8376bd004580d2429a52be544a1706210a21b0fd');
  // The title receipt binds the last version before the HWP viewer fixes.
  const original = JSON.parse(await bytes('chart-title-fixture-policy.json'));
  assert.equal(
    sha(policyBytes),
    'dd52b602ebcbaeec8099172a98ac9beb75f8b1db420bd5d187a9fe76d8d592a4',
  );
  assert.equal(policy.catalogSHA256, original.catalogSHA256);
  let replaced = 0;
  for (const [index, row] of policy.files.entries()) {
    const previous = original.files[index];
    const addition = [
      ...receipt.additions,
      ...JSON.parse(lineReceiptBytes).additions,
      ...JSON.parse(verticalReceiptBytes).additions,
      ...JSON.parse(anchoredReceiptBytes).additions,
      ...JSON.parse(horizontalReceiptBytes).additions,
      ...JSON.parse(pieReceiptBytes).additions,
      ...JSON.parse(pageRestartReceiptBytes).additions,
      ...JSON.parse(tableMergeReceiptBytes).additions,
      ...JSON.parse(floatingChartReceiptBytes).additions,
      ...JSON.parse(doughnutReceiptBytes).additions,
      ...JSON.parse(areaReceiptBytes).additions,
      ...JSON.parse(scatterReceiptBytes).additions,
      ...JSON.parse(bubbleReceiptBytes).additions,
      ...JSON.parse(stockReceiptBytes).additions,
      ...JSON.parse(curveReceiptBytes).additions,
      ...JSON.parse(radarReceiptBytes).additions,
      ...JSON.parse(bar3dReceiptBytes).additions,
      ...JSON.parse(pie3dReceiptBytes).additions,
      ...JSON.parse(splitPieReceiptBytes).additions,
      ...JSON.parse(area3dReceiptBytes).additions,
      ...JSON.parse(surface3dReceiptBytes).additions,
      ...JSON.parse(wireframeReceiptBytes).additions,
      ...JSON.parse(stackedReceiptBytes).additions,
      ...JSON.parse(percentReceiptBytes).additions,
      ...JSON.parse(continuedNoteReceiptBytes).additions,
      ...JSON.parse(noteNumberCharactersReceiptBytes).additions,
      ...JSON.parse(hwpxMultilineNoteReceiptBytes).additions,
      ...JSON.parse(tableDefaultBorderReceiptBytes).additions,
      ...JSON.parse(comboReceiptBytes).additions,
      ...JSON.parse(dualComboReceiptBytes).additions,
      ...JSON.parse(editableComboReceiptBytes).additions,
      ...JSON.parse(hwp5EditableComboReceiptBytes).additions,
      ...JSON.parse(chartTitleReceiptBytes).additions,
    ].find((a) => a.row.id === row.id);
    const published = 'apps/docs/docs/public/editor/' + row.path;
    const changed = previous.sha256 !== row.sha256;
    assert.deepEqual(row, { ...previous, bytes: row.bytes, sha256: row.sha256 });
    if (changed) {
      assert.match(row.id, /\.hwp$/);
      const old = addition
        ? await readFile(resolve(root, addition.sourcePath))
        : await bytes('fixtures/legacy-170/' + row.id);
      assert.equal(old.length, previous.bytes);
      assert.equal(sha(old), previous.sha256);
      const saved = await readFile(resolve(root, published));
      assert.equal(saved.length, row.bytes);
      assert.equal(sha(saved), row.sha256);
      replaced++;
    } else assert.deepEqual(row, previous);
    assert.equal(
      current.sourcePaths[row.id],
      changed || !addition ? published : addition.sourcePath,
    );
    assert.doesNotMatch(current.sourcePaths[row.id], /(?:^\/|\.\.|hwpers|title-column)/i);
  }
  assert.equal(replaced, 36);
});
test('workflow defaults stay bound to the active generic policy; public modules expose both chart title IDs without source paths', async () => {
  const [docs, quality, producer] = await Promise.all(
    [
      '.github/workflows/docs.yml',
      '.github/workflows/javascript-quality.yml',
      'tools/build-public-demo.mjs',
    ].map((p) => readFile(resolve(root, p), 'utf8')),
  );
  assert.match(docs, /--fixture-policy tools\/pages-demo\/public-gallery-fixtures\.json/);
  assert.match(
    quality,
    /HWPJS_TEST_PUBLIC_FIXTURE_POLICY: tools\/pages-demo\/public-gallery-fixtures\.json/,
  );
  assert.match(quality, /tools\/pages-demo\/gallery-policy-activation\.test\.mjs/);
  assert.match(producer, /await loadPublicFixtureBaselinePolicy\(/);
  assert.match(producer, /fixtures: policy\.files\.map/);
  const policy = JSON.parse(await bytes('public-gallery-fixtures.json')),
    modules = publicFixtureModules(policy);
  assert.match(modules.inventory, /hwp5-editable-chart-title\.hwp/);
  assert.match(modules.inventory, /hwpx-editable-chart-title\.hwpx/);
  assert.doesNotMatch(
    modules.inventory,
    /sourcePaths|sourceHEAD|apps\/docs|tools\/pages-demo|sha256/,
  );
});

test('gallery assembly regression uses current source metadata with an exact policy hash fence', async () => {
  const script = await readFile(
    resolve(root, 'tests/tools/pages-demo-fixture-policy.test.mjs'),
    'utf8',
  );
  assert.match(script, /public-gallery-current-sources\.json/);
  assert.match(script, /data\.policySHA256 !== sha\(policyBytes\)/);
  assert.doesNotMatch(script, /public-gallery-sources\.json/);
});

test('historical133 appends exactly the anchored HWP5 and HWPX examples to immutable131', async () => {
  const receiptPath = resolve(root, ANCHORED_PICTURE_RECEIPT);
  const baseline = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const receiptBytes = await readFile(receiptPath);
  const receipt = JSON.parse(receiptBytes);
  const targetBytes = await bytes('public-gallery-fixtures-133.json');
  const target = JSON.parse(targetBytes);
  assert.deepEqual(baseline, await bytes('public-gallery-fixtures-131.json'));
  assert.deepEqual(baseline, await bytes('hwp5-vertical-margins-fixture-policy.json'));
  assert.equal(sha(baseline), receipt.basePolicySHA256);
  assert.equal(sha(targetBytes), receipt.targetPolicySHA256);
  assert.deepEqual(targetBytes, await bytes('anchored-picture-fixture-policy.json'));
  assert.equal(target.files.length, 133);
  assert.deepEqual(target.files, [
    ...JSON.parse(baseline).files,
    ...receipt.additions.map((a) => a.row),
  ]);
  assert.deepEqual(
    receipt.additions.map((a) => a.row.id),
    ['anchored-picture.hwp', 'anchored-picture.hwpx'],
  );
  for (const addition of receipt.additions) {
    const value = await readFile(resolve(root, addition.sourcePath));
    assert.equal(value.length, addition.row.bytes);
    assert.equal(sha(value), addition.row.sha256);
    const parent = JSON.parse(baseline).files.find((r) => r.id === addition.parentId);
    assert.equal(parent.sha256, addition.parentSHA256);
    assert.equal(parent.bytes, addition.parentBytes);
    assert.equal(
      sha(await bytes('anchored-picture-fixture-provenance.json')),
      addition.provenanceSHA256,
    );
  }
  const catalog = Buffer.from(
    JSON.stringify(
      target.files.map(({ id, name, label }) => ({ id, name, label, available: true })),
      null,
      2,
    ) + '\n',
  );
  assert.equal(sha(catalog), receipt.targetCatalogSHA256);
  assert.equal(target.catalogSHA256, receipt.targetCatalogSHA256);
  const modules = publicFixtureModules(target);
  assert.match(modules.inventory, /anchored-picture\.hwp/);
  assert.match(modules.inventory, /anchored-picture\.hwpx/);
  assert.doesNotMatch(
    modules.inventory,
    /sourcePath|provenance|parentSHA256|\/private\/|\/Users\//,
  );
});

test('anchored registry authenticates exact receipt inputs but still rejects an unrelated base manifest', async () => {
  const receiptPath = resolve(root, ANCHORED_PICTURE_RECEIPT);
  const baselinePolicyBytes = await loadPublicFixtureBaselinePolicy({
    root,
    receiptPath,
    read: readFile,
  });
  const reads = [];
  await assert.rejects(
    loadPublicFixtureExtension({
      root,
      receiptPath,
      baselinePolicyBytes,
      baseline: { files: new Map(), manifestBytes: Buffer.from('{}') },
      async read(path) {
        reads.push(path);
        return readFile(path);
      },
    }),
    /FixtureBaseManifestMismatch/,
  );
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(reads, [
    receiptPath,
    resolve(root, receipt.targetPolicyPath),
    ...receipt.additions.map((a) => resolve(root, a.sourcePath)),
  ]);
  let count = 0;
  await assert.rejects(
    loadPublicFixtureExtension({
      root,
      receiptPath,
      baselinePolicyBytes,
      async read() {
        count++;
        return Buffer.from('{}');
      },
    }),
    /UnapprovedFixtureReceipt/,
  );
  assert.equal(count, 1);
});

test('historical134 appends one HWP5 horizontal bar example to immutable133', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-horizontal-chart-fixture-receipt.json');
  const baseline = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const receipt = JSON.parse(await readFile(receiptPath));
  const activeBytes = await bytes('public-gallery-fixtures-134.json');
  const active = JSON.parse(activeBytes);
  assert.deepEqual(baseline, await bytes('anchored-picture-fixture-policy.json'));
  assert.equal(sha(baseline), receipt.basePolicySHA256);
  assert.equal(sha(activeBytes), receipt.targetPolicySHA256);
  const [addition] = receipt.additions;
  assert.equal(receipt.additions.length, 1);
  assert.equal(addition.row.id, 'hwp5-chart-create-horizontal-bar.hwp');
  assert.deepEqual(active.files, [...JSON.parse(baseline).files, addition.row]);
  const source = await readFile(resolve(root, addition.sourcePath));
  assert.equal(source.length, addition.row.bytes);
  assert.equal(sha(source), addition.row.sha256);
});

test('historical135 appends a single standard HWP5 pie example to immutable134', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-pie-chart-fixture-receipt.json');
  const baseline = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const receipt = JSON.parse(await readFile(receiptPath));
  const activeBytes = await bytes('public-gallery-fixtures-135.json');
  const active = JSON.parse(activeBytes);
  assert.deepEqual(baseline, await bytes('hwp5-horizontal-chart-fixture-policy.json'));
  assert.equal(sha(baseline), receipt.basePolicySHA256);
  assert.deepEqual(activeBytes, await bytes('hwp5-pie-chart-fixture-policy.json'));
  assert.equal(sha(activeBytes), receipt.targetPolicySHA256);
  const [addition] = receipt.additions;
  assert.equal(receipt.additions.length, 1);
  assert.equal(addition.row.id, 'hwp5-chart-create-pie.hwp');
  assert.deepEqual(active.files, [...JSON.parse(baseline).files, addition.row]);
  const source = await readFile(resolve(root, addition.sourcePath));
  assert.equal(source.length, addition.row.bytes);
  assert.equal(sha(source), addition.row.sha256);
  const provenance = await bytes('hwp5-pie-chart-fixture-provenance.json');
  assert.equal(sha(provenance), addition.provenanceSHA256);
  assert.deepEqual(JSON.parse(provenance).values, [1, 2, 3]);
});

test('historical137 adds exactly the two own existing PAGE examples to immutable135', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/page-restart-fixture-receipt.json');
  const baseline = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const receiptBytes = await readFile(receiptPath);
  const receipt = JSON.parse(receiptBytes);
  const activeBytes = await bytes('public-gallery-fixtures-137.json');
  assert.deepEqual(baseline, await bytes('public-gallery-fixtures-135.json'));
  assert.deepEqual(baseline, await bytes('hwp5-pie-chart-fixture-policy.json'));
  assert.equal(sha(baseline), receipt.basePolicySHA256);
  assert.equal(
    receipt.baseManifestSHA256,
    'f6be27b5b485e16ca64ad1895f0d6bc46a3d89010a4c70734ed57947ee5eaba9',
  );
  assert.equal(receipt.baseCount, 135);
  assert.equal(receipt.targetCount, 137);
  assert.deepEqual(activeBytes, await bytes('page-restart-fixture-policy.json'));
  assert.equal(sha(activeBytes), receipt.targetPolicySHA256);
  assert.deepEqual(JSON.parse(activeBytes).files, [
    ...JSON.parse(baseline).files,
    ...receipt.additions.map((a) => a.row),
  ]);
  assert.deepEqual(
    receipt.additions.map((a) => a.row.id),
    ['hwp5-page-restart.hwp', 'hwpx-page-restart.hwpx'],
  );
  const provenanceBytes = await bytes('page-restart-fixture-provenance.json');
  const provenance = JSON.parse(provenanceBytes);
  const recipeBytes = await bytes('page-restart-fixture-recipe.json');
  const recipe = JSON.parse(recipeBytes);
  assert.equal(sha(recipeBytes), provenance.recipeSHA256);
  assert.equal(provenance.claims.newControlInsertion, false);
  assert.equal(provenance.claims.defaultEditedHwp5Save, false);
  for (const addition of receipt.additions) {
    const artifact = await readFile(resolve(root, addition.sourcePath));
    assert.equal(artifact.length, addition.row.bytes);
    assert.equal(sha(artifact), addition.row.sha256);
    assert.equal(addition.provenanceSHA256, sha(provenanceBytes));
    const parent = JSON.parse(baseline).files.find((r) => r.id === addition.parentId);
    assert.equal(parent.bytes, addition.parentBytes);
    assert.equal(parent.sha256, addition.parentSHA256);
    const parentBytes =
      parent.id === 'image-insert-blank.hwp'
        ? await bytes('fixtures/legacy-170/image-insert-blank.hwp')
        : await readFile(resolve(root, 'apps/docs/docs/public/editor', parent.path));
    assert.equal(parentBytes.length, addition.parentBytes);
    assert.equal(sha(parentBytes), addition.parentSHA256);
  }
  // Keep the recipe and both archived PAGE documents at their original
  // revisions. New HWP blanks now carry three page borders. HWPX blanks
  // have since changed orientation, shade and the paragraph margin branches.
  // Both producers now use the same Korean character wrapping policy.
  const laterProducers = {
    'src/new_document/hwp5.zig': 'd021aa8999b75c7b3dd5a0f02fd279a6755b26ddd3e1c96bd75fcb1372872485',
    'src/new_document/hwpx.zig': '00e4c775bc9e07f0ba1fa5bd62451dc82d83ebc67b3e783b457239fd267155b9',
  };
  for (const format of ['HWP5', 'HWPX']) {
    for (const key of format === 'HWP5'
      ? ['producer', 'normalBlankProducer', 'restartRecordProducer', 'containerProofProducer']
      : ['normalBlankProducer']) {
      const path = recipe[format][key];
      assert.equal(
        sha(await readFile(resolve(root, path))),
        laterProducers[path] ?? recipe[format][key + 'SHA256'],
      );
    }
  }
  const first = [];
  await assert.rejects(
    loadPublicFixtureExtension({
      root,
      receiptPath,
      baselinePolicyBytes: baseline,
      read(path) {
        first.push(path);
        return Buffer.from('{}');
      },
    }),
    /UnapprovedFixtureReceipt/,
  );
  assert.deepEqual(first, [receiptPath]);
  const inventory = publicFixtureModules(JSON.parse(activeBytes)).inventory;
  assert.match(inventory, /hwp5-page-restart\.hwp/);
  assert.match(inventory, /hwpx-page-restart\.hwpx/);
  assert.doesNotMatch(
    inventory,
    /sourcePath|recipePath|GUIAudit|parentSHA256|\/private\/|\/Users\//,
  );
});

test('PAGE parent proof matches approved normal blank bytes in normal and optimized Python', async () => {
  const { spawnSync } = await import('node:child_process');
  for (const flags of [[], ['-O']]) {
    const result = spawnSync(
      'python3',
      ['-B', ...flags, resolve(root, 'tools/pages-demo/verify-page-restart-fixture-parents.py')],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);
    const proof = JSON.parse(result.stdout);
    assert.equal(proof['hwp5-page-restart.hwp'].normalBlankHeaderExact, true);
    assert.equal(proof['hwp5-page-restart.hwp'].parentContainerWholePreservationClaim, false);
    assert.equal(proof['hwpx-page-restart.hwpx'].normalBlankOtherEntriesExact, true);
  }
});

test('historical139 appends the two own table merge examples to immutable137', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/table-merge-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-139.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-137.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.deepEqual(active, await bytes('table-merge-fixture-policy.json'));
  assert.deepEqual(JSON.parse(active).files, [
    ...JSON.parse(before).files,
    ...receipt.additions.map(({ row }) => row),
  ]);
  const provenance = await bytes('table-merge-fixture-provenance.json');
  for (const addition of receipt.additions) {
    const example = await readFile(resolve(root, addition.sourcePath));
    assert.equal(example.length, addition.row.bytes);
    assert.equal(sha(example), addition.row.sha256);
    assert.equal(sha(provenance), addition.provenanceSHA256);
    const parent = JSON.parse(before).files.find((row) => row.id === addition.parentId);
    assert.equal(addition.parentSHA256, parent.sha256);
    assert.equal(addition.parentBytes, parent.bytes);
  }
});

test('archived140 adds the authored floating HWP5 chart to immutable139', async () => {
  const receiptPath = resolve(
    root,
    'tools/pages-demo/hwp5-floating-chart-offset-fixture-receipt.json',
  );
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-140.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-139.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.deepEqual(active, await bytes('hwp5-floating-chart-offset-fixture-policy.json'));
  assert.equal(sha(active), receipt.targetPolicySHA256);
  const [addition] = receipt.additions;
  assert.equal(receipt.additions.length, 1);
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-floating-chart-offset-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
  const parent = JSON.parse(before).files.find(({ id }) => id === addition.parentId);
  assert.equal(parent.sha256, addition.parentSHA256);
  assert.equal(parent.bytes, addition.parentBytes);
});

test('archived141 adds the browser-created HWP5 doughnut to immutable140', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-doughnut-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-141.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-140.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.deepEqual(active, await bytes('hwp5-doughnut-chart-fixture-policy.json'));
  assert.equal(sha(active), receipt.targetPolicySHA256);
  const [addition] = receipt.additions;
  assert.equal(receipt.additions.length, 1);
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-doughnut-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
  const parent = JSON.parse(before).files.find(({ id }) => id === addition.parentId);
  assert.equal(parent.sha256, addition.parentSHA256);
  assert.equal(parent.bytes, addition.parentBytes);
});

test('archived142 adds the browser-created HWP5 area chart to immutable141', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-area-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-142.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-141.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.deepEqual(active, await bytes('hwp5-area-chart-fixture-policy.json'));
  assert.equal(sha(active), receipt.targetPolicySHA256);
  const [addition] = receipt.additions;
  assert.equal(receipt.additions.length, 1);
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-area-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
  const parent = JSON.parse(before).files.find(({ id }) => id === addition.parentId);
  assert.equal(parent.sha256, addition.parentSHA256);
  assert.equal(parent.bytes, addition.parentBytes);
});

test('archived143 adds the browser-created HWP5 scatter chart to immutable142', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-scatter-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-143.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-142.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.deepEqual(active, await bytes('hwp5-scatter-chart-fixture-policy.json'));
  assert.equal(sha(active), receipt.targetPolicySHA256);
  const [addition] = receipt.additions;
  assert.equal(receipt.additions.length, 1);
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-scatter-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
  const parent = JSON.parse(before).files.find(({ id }) => id === addition.parentId);
  assert.equal(parent.sha256, addition.parentSHA256);
  assert.equal(parent.bytes, addition.parentBytes);
});

test('archived144 adds the browser-created HWP5 bubble chart to immutable143', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-bubble-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-144.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-143.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.deepEqual(active, await bytes('hwp5-bubble-chart-fixture-policy.json'));
  assert.equal(sha(active), receipt.targetPolicySHA256);
  const [addition] = receipt.additions;
  assert.equal(receipt.additions.length, 1);
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-bubble-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
  const parent = JSON.parse(before).files.find(({ id }) => id === addition.parentId);
  assert.equal(parent.sha256, addition.parentSHA256);
  assert.equal(parent.bytes, addition.parentBytes);
});

test('archived146 registers both saved HWP5 stock chart examples', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-stock-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-146.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-144.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.deepEqual(active, await bytes('hwp5-stock-chart-fixture-policy.json'));
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 2);
  assert.deepEqual(JSON.parse(active).files, [
    ...JSON.parse(before).files,
    ...receipt.additions.map(({ row }) => row),
  ]);
  for (const addition of receipt.additions) {
    const fixture = await readFile(resolve(root, addition.sourcePath));
    assert.equal(fixture.length, addition.row.bytes);
    assert.equal(sha(fixture), addition.row.sha256);
    assert.equal(
      sha(await bytes('hwp5-stock-chart-fixture-provenance.json')),
      addition.provenanceSHA256,
    );
  }
});

test('archived147 registers the browser-saved HWP5 curved scatter example', async () => {
  const receiptPath = resolve(
    root,
    'tools/pages-demo/hwp5-scatter-curve-chart-fixture-receipt.json',
  );
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-147.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-146.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-scatter-curve-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived148 registers the browser-saved HWP5 filled radar example', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-radar-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-148.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-147.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-radar-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived149 registers the browser-saved HWP5 3D bar example', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-3d-bar-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-149.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-148.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-3d-bar-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived150 registers the browser-saved HWP5 3D pie example', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-pie3d-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-150.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-149.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-pie3d-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived151 registers the browser-saved HWP5 bar-of-pie example', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-split-pie-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-151.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-150.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-split-pie-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived152 registers the browser-saved HWP5 3D area example', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-3d-area-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-152.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-151.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-3d-area-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived153 registers the browser-saved HWP5 3D surface example', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-3d-surface-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-153.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-152.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-3d-surface-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived154 registers the browser-saved HWP5 flat wireframe example', async () => {
  const receiptPath = resolve(
    root,
    'tools/pages-demo/hwp5-flat-wireframe-chart-fixture-receipt.json',
  );
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-154.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-153.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, addition.row]);
  const fixture = await readFile(resolve(root, addition.sourcePath));
  assert.equal(fixture.length, addition.row.bytes);
  assert.equal(sha(fixture), addition.row.sha256);
  assert.equal(
    sha(await bytes('hwp5-flat-wireframe-chart-fixture-provenance.json')),
    addition.provenanceSHA256,
  );
});

test('archived156 registers the browser-saved HWP5 stacked chart examples', async () => {
  const receiptPath = resolve(root, 'tools/pages-demo/hwp5-stacked-chart-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-156.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-154.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 2);
  assert.deepEqual(JSON.parse(active).files, [
    ...JSON.parse(before).files,
    ...receipt.additions.map(({ row }) => row),
  ]);
  for (const [index, variant] of ['column', 'bar'].entries()) {
    const addition = receipt.additions[index];
    const fixture = await readFile(resolve(root, addition.sourcePath));
    assert.equal(fixture.length, addition.row.bytes);
    assert.equal(sha(fixture), addition.row.sha256);
    assert.equal(
      sha(await bytes('hwp5-stacked-chart-' + variant + '-fixture-provenance.json')),
      addition.provenanceSHA256,
    );
  }
});

test('historical158 registers the browser-saved HWP5 percent stacked chart examples', async () => {
  const receiptPath = resolve(
    root,
    'tools/pages-demo/hwp5-percent-stacked-chart-fixture-receipt.json',
  );
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-158.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-156.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 2);
  assert.deepEqual(JSON.parse(active).files, [
    ...JSON.parse(before).files,
    ...receipt.additions.map(({ row }) => row),
  ]);
  for (const [index, variant] of ['column', 'bar'].entries()) {
    const addition = receipt.additions[index];
    const fixture = await readFile(resolve(root, addition.sourcePath));
    assert.equal(fixture.length, addition.row.bytes);
    assert.equal(sha(fixture), addition.row.sha256);
    assert.equal(
      sha(await bytes('hwp5-percent-stacked-chart-' + variant + '-fixture-provenance.json')),
      addition.provenanceSHA256,
    );
  }
});

for (const [feature, basePolicy, targetPolicy] of [
  [
    'hwp5-continued-note-numbering',
    'public-gallery-fixtures-158.json',
    'public-gallery-fixtures-159.json',
  ],
  [
    'hwp5-note-number-characters',
    'public-gallery-fixtures-159.json',
    'public-gallery-fixtures-160.json',
  ],
  ['hwpx-multiline-note', 'public-gallery-fixtures-160.json', 'public-gallery-fixtures-161.json'],
]) {
  test('fixture policy registers the exact ' + feature + ' example', async () => {
    const receiptPath = resolve(root, 'tools/pages-demo', feature + '-fixture-receipt.json');
    const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
    const active = await bytes(targetPolicy);
    const receipt = JSON.parse(await readFile(receiptPath));
    assert.deepEqual(before, await bytes(basePolicy));
    assert.equal(sha(before), receipt.basePolicySHA256);
    assert.equal(sha(active), receipt.targetPolicySHA256);
    assert.equal(receipt.additions.length, 1);
    const [{ row, sourcePath, provenanceSHA256 }] = receipt.additions;
    assert.deepEqual(JSON.parse(active).files, [...JSON.parse(before).files, row]);
    const fixture = await readFile(resolve(root, sourcePath));
    assert.equal(fixture.length, row.bytes);
    assert.equal(sha(fixture), row.sha256);
    assert.equal(sha(await bytes(feature + '-fixture-provenance.json')), provenanceSHA256);
  });
}

test('fixture policy registers both browser-saved table creation examples', async () => {
  const feature = 'table-insert-default-border';
  const receiptPath = resolve(root, 'tools/pages-demo', feature + '-fixture-receipt.json');
  const before = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const active = await bytes('public-gallery-fixtures-163.json');
  const receipt = JSON.parse(await readFile(receiptPath));
  assert.deepEqual(before, await bytes('public-gallery-fixtures-161.json'));
  assert.equal(sha(before), receipt.basePolicySHA256);
  assert.equal(sha(active), receipt.targetPolicySHA256);
  assert.equal(receipt.additions.length, 2);
  assert.deepEqual(JSON.parse(active).files, [
    ...JSON.parse(before).files,
    ...receipt.additions.map(({ row }) => row),
  ]);
  for (const [index, format] of ['hwp5', 'hwpx'].entries()) {
    const { row, sourcePath, provenanceSHA256 } = receipt.additions[index];
    const fixture = await readFile(resolve(root, sourcePath));
    assert.equal(fixture.length, row.bytes);
    assert.equal(sha(fixture), row.sha256);
    assert.equal(
      sha(await bytes(format + '-' + feature + '-fixture-provenance.json')),
      provenanceSHA256,
    );
  }
});

for (const [feature, baseCount, generatorSHA256] of [
  ['hwpx-same-axis-combo', 163, '1faa5308b1953a62124a627d4084762a720dea4624b1ca32ab451ee33d58206a'],
  ['hwpx-dual-axis-combo', 164, 'e73aad611ab341ae45e9f6f0dcd41c553db404d2a1261b9dd4398a55c5bc3276'],
]) {
  test(`${feature} receipt selects immutable${baseCount} and appends one gallery row`, async () => {
    const receiptName = feature + '-fixture-receipt.json';
    const [baseline, receiptBytes, targetBytes, provenanceBytes] = await Promise.all([
      loadPublicFixtureBaselinePolicy({
        root,
        receiptPath: resolve(root, 'tools/pages-demo', receiptName),
        read: readFile,
      }),
      bytes(receiptName),
      bytes(feature + '-fixture-policy.json'),
      bytes(feature + '-fixture-provenance.json'),
    ]);
    const base = JSON.parse(baseline);
    const receipt = JSON.parse(receiptBytes);
    const target = JSON.parse(targetBytes);
    const provenance = JSON.parse(provenanceBytes);
    const [addition] = receipt.additions;
    assert.equal(base.files.length, baseCount);
    assert.equal(receipt.additions.length, 1);
    assert.equal(sha(baseline), receipt.basePolicySHA256);
    assert.equal(sha(targetBytes), receipt.targetPolicySHA256);
    assert.equal(sha(provenanceBytes), addition.provenanceSHA256);
    assert.deepEqual(provenance.output, addition.row);
    assert.equal(provenance.generator.sha256, generatorSHA256);
    assert.deepEqual(target.files, [...base.files, addition.row]);
    assert.equal(addition.row.id, feature + '.hwpx');
    const sample = await readFile(resolve(root, addition.sourcePath));
    assert.equal(sample.length, addition.row.bytes);
    assert.equal(sha(sample), addition.row.sha256);
    for (const { row, generatorPath } of provenance.inputs) {
      assert.deepEqual(
        base.files.find(({ id }) => id === row.id),
        row,
      );
      assert.equal(sha(await readFile(resolve(root, generatorPath))), row.sha256);
    }
  });
}

test('editable dual-axis receipt binds the 165-file baseline and exact 166-file catalog', async () => {
  const feature = 'hwpx-editable-dual-axis-combo';
  const name = feature + '-fixture-receipt.json';
  const receiptPath = resolve(root, 'tools/pages-demo', name);
  const [base, receiptBytes, targetBytes, provenanceBytes] = await Promise.all([
    loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile }),
    bytes(name),
    bytes(feature + '-fixture-policy.json'),
    bytes(feature + '-fixture-provenance.json'),
  ]);
  const basePolicy = JSON.parse(base);
  const receipt = JSON.parse(receiptBytes);
  const target = JSON.parse(targetBytes);
  const provenance = JSON.parse(provenanceBytes);
  assert.equal(basePolicy.files.length, 165);
  assert.equal(receipt.additions.length, 1);
  const [addition] = receipt.additions;
  assert.equal(sha(base), receipt.basePolicySHA256);
  assert.equal(sha(targetBytes), receipt.targetPolicySHA256);
  assert.equal(sha(provenanceBytes), addition.provenanceSHA256);
  assert.deepEqual(target.files, [...basePolicy.files, addition.row]);
  assert.deepEqual(provenance.output, addition.row);
  assert.deepEqual(
    provenance.parent,
    basePolicy.files.find(({ id }) => id === addition.parentId),
  );
  const catalog = target.files.map(({ id, name, label }) => ({ id, name, label, available: true }));
  const catalogSHA256 = sha(JSON.stringify(catalog, null, 2) + '\n');
  assert.equal(catalogSHA256, '359ca94675481f33e7335ba51ef702cd2ea64080a1da96d8bdeadf52d237160b');
  assert.equal(catalogSHA256, receipt.targetCatalogSHA256);
  assert.equal(catalogSHA256, target.catalogSHA256);
  const sample = await readFile(resolve(root, addition.sourcePath));
  assert.equal(sample.length, addition.row.bytes);
  assert.equal(sha(sample), addition.row.sha256);
  for (const input of [provenance.generator, provenance.details])
    assert.equal(sha(await readFile(resolve(root, input.path))), input.sha256);
});

test('HWP5 editable combo receipt appends two reproducible own fixtures to the 166-file basis', async () => {
  const name = 'hwp5-editable-combo-fixture-receipt.json';
  const receiptPath = resolve(root, 'tools/pages-demo', name);
  const baseBytes = await loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile });
  const base = JSON.parse(baseBytes);
  const receipt = JSON.parse(await bytes(name));
  const targetBytes = await readFile(resolve(root, receipt.targetPolicyPath));
  const target = JSON.parse(targetBytes);
  assert.equal(base.files.length, 166);
  assert.equal(receipt.additions.length, 2);
  assert.equal(receipt.targetCount, 168);
  assert.equal(sha(baseBytes), receipt.basePolicySHA256);
  assert.equal(sha(targetBytes), receipt.targetPolicySHA256);
  assert.deepEqual(target.files, [...base.files, ...receipt.additions.map(({ row }) => row)]);
  const catalog = target.files.map(({ id, name, label }) => ({ id, name, label, available: true }));
  assert.equal(sha(JSON.stringify(catalog, null, 2) + '\n'), receipt.targetCatalogSHA256);
  for (const [index, axis] of ['shared', 'dual'].entries()) {
    const addition = receipt.additions[index];
    assert.equal(addition.row.id, `hwp5-editable-${axis}-axis-combo.hwp`);
    const provenanceBytes = await bytes(`hwp5-editable-${axis}-axis-combo-fixture-provenance.json`);
    const provenance = JSON.parse(provenanceBytes);
    assert.equal(sha(provenanceBytes), addition.provenanceSHA256);
    assert.deepEqual(provenance.output, addition.row);
    assert.deepEqual(
      provenance.parent,
      base.files.find(({ id }) => id === addition.parentId),
    );
    const sample = await readFile(resolve(root, addition.sourcePath));
    assert.equal(sample.length, addition.row.bytes);
    assert.equal(sha(sample), addition.row.sha256);
    // Immutable Git blob 84a513c9459ca9317949dbd71635afb0c36b95d6.
    // The archive also works in shallow CI checkouts.
    assert.equal(provenance.sourceRevision, 'df39ab5d1628edb13c2113fbb54cd75ba1ebe594');
    assert.equal(provenance.generator.path, 'tests/own-chart-create/public-combo-create.test.mjs');
    const generator = await bytes('provenance/hwp5-combo-create-df39ab5d1.mjs.txt');
    assert.equal(sha(generator), provenance.generator.sha256);
  }
});

test('chart title receipt appends exactly two own examples to the archived 168-file policy', async () => {
  const name = 'chart-title-fixture-receipt.json';
  const receiptPath = resolve(root, 'tools/pages-demo', name);
  const [baseBytes, receiptBytes] = await Promise.all([
    loadPublicFixtureBaselinePolicy({ root, receiptPath, read: readFile }),
    bytes(name),
  ]);
  const base = JSON.parse(baseBytes);
  const receipt = JSON.parse(receiptBytes);
  const targetBytes = await readFile(resolve(root, receipt.targetPolicyPath));
  const target = JSON.parse(targetBytes);
  assert.equal(base.files.length, 168);
  assert.equal(receipt.targetCount, 170);
  assert.equal(sha(baseBytes), receipt.basePolicySHA256);
  assert.equal(sha(targetBytes), receipt.targetPolicySHA256);
  assert.equal(receipt.targetPolicyPath, 'tools/pages-demo/chart-title-fixture-policy.json');
  assert.deepEqual(target.files, [...base.files, ...receipt.additions.map(({ row }) => row)]);
  const catalog = target.files.map(({ id, name, label }) => ({ id, name, label, available: true }));
  assert.equal(sha(JSON.stringify(catalog, null, 2) + '\n'), receipt.targetCatalogSHA256);
  assert.deepEqual(
    receipt.additions.map(({ row }) => row.id),
    ['hwp5-editable-chart-title.hwp', 'hwpx-editable-chart-title.hwpx'],
  );
  for (const addition of receipt.additions) {
    const stem = addition.row.id.split('.')[0];
    const provenanceBytes = await bytes(stem + '-fixture-provenance.json');
    const provenance = JSON.parse(provenanceBytes);
    assert.equal(sha(provenanceBytes), addition.provenanceSHA256);
    assert.deepEqual(provenance.output, addition.row);
    assert.deepEqual(
      provenance.parent,
      base.files.find(({ id }) => id === addition.parentId),
    );
    const sample = await readFile(resolve(root, addition.sourcePath));
    assert.equal(sample.length, addition.row.bytes);
    assert.equal(sha(sample), addition.row.sha256);
  }
});
