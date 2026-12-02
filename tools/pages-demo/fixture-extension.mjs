import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { validateExplicitFixturePolicy } from './fixture-policy.mjs';

export const HWP5_MARGIN_RECEIPT = 'tools/pages-demo/hwp5-outer-margins-fixture-receipt.json';
export const CURRENT_PUBLIC_FIXTURE_POLICY = 'tools/pages-demo/public-gallery-fixtures.json';
export const HWP5_MARGIN_BASE_POLICY = 'tools/pages-demo/public-gallery-fixtures-126.json';
const knownReceipt = {
  feature: 'hwp5-outer-margins',
  sha256: 'ce88245934d54e71730dac64770ab71dced91a6b627ac920eae4ee58a7c7f243',
  baselinePolicy: HWP5_MARGIN_BASE_POLICY,
  additions: 2,
};
export const HWP5_LINE_CHART_RECEIPT = 'tools/pages-demo/hwp5-line-chart-fixture-receipt.json';
export const HWP5_VERTICAL_MARGINS_RECEIPT =
  'tools/pages-demo/hwp5-vertical-margins-fixture-receipt.json';
export const ANCHORED_PICTURE_RECEIPT = 'tools/pages-demo/anchored-picture-fixture-receipt.json';
const HWP5_HORIZONTAL_CHART_RECEIPT = 'tools/pages-demo/hwp5-horizontal-chart-fixture-receipt.json';
const HWP5_PIE_CHART_RECEIPT = 'tools/pages-demo/hwp5-pie-chart-fixture-receipt.json';
const PAGE_RESTART_RECEIPT = 'tools/pages-demo/page-restart-fixture-receipt.json';
const approvedReceipts = new Map([
  [
    'tools/pages-demo/chart-title-fixture-receipt.json',
    {
      feature: 'chart-title',
      sha256: '7024b2784303a25376392886835b3a8058363a6215dc84fdca2d845bcbd646ff',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-168.json',
      additions: 2,
    },
  ],
  [
    'tools/pages-demo/hwp5-editable-combo-fixture-receipt.json',
    {
      feature: 'hwp5-editable-combo',
      sha256: 'a5a7069c93a33314c3f7642a800988dc51f4020c6f6af4e52c2cb18d84a3a282',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-166.json',
      additions: 2,
    },
  ],
  [
    'tools/pages-demo/hwpx-editable-dual-axis-combo-fixture-receipt.json',
    {
      feature: 'hwpx-editable-dual-axis-combo',
      sha256: '420b6e3b0de4582809e97d59fcfadf31d1c167e9aa3d99062a55506bc140c7ce',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-165.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwpx-dual-axis-combo-fixture-receipt.json',
    {
      feature: 'hwpx-dual-axis-combo',
      sha256: '0985aedf97c149f8994d2b1e284d76471b9fdc5ed28de79518693addca50f7ac',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-164.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwpx-same-axis-combo-fixture-receipt.json',
    {
      feature: 'hwpx-same-axis-combo',
      sha256: 'b1e98f8e34714290bbc41ac8ebfd3a809a834e50846442a05ead7fe237e79d22',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-163.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/table-insert-default-border-fixture-receipt.json',
    {
      feature: 'table-insert-default-border',
      sha256: '4e24b4e89d38379a0e7bd3c321695ad3dbb994714c9ea2e87164bf519bccd0c0',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-161.json',
      additions: 2,
    },
  ],
  [
    'tools/pages-demo/hwpx-multiline-note-fixture-receipt.json',
    {
      feature: 'hwpx-multiline-note',
      sha256: 'b6cdcb1080f9a5b77085eb3b2ec24ffd580471eb254b62efec483f1c1e1af54f',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-160.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-note-number-characters-fixture-receipt.json',
    {
      feature: 'hwp5-note-number-characters',
      sha256: 'c27b602a557220776436b6108268581be624870f245af22279f389302a66da51',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-159.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-continued-note-numbering-fixture-receipt.json',
    {
      feature: 'hwp5-continued-note-numbering',
      sha256: '6821609244173d5e5cbb6be7b74595775a050c505589bde7a81948ca6c1e636d',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-158.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-percent-stacked-chart-fixture-receipt.json',
    {
      feature: 'hwp5-percent-stacked-chart',
      sha256: '5b2e64dee075c89cfdaf78e94d84b96a02d831695741fe0dc1cca6e73e283e62',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-156.json',
      additions: 2,
    },
  ],
  [
    'tools/pages-demo/hwp5-stacked-chart-fixture-receipt.json',
    {
      feature: 'hwp5-stacked-chart',
      sha256: 'd0b62cb5138326c9fcb5e59f63cc242c3b4ad0dcefc6f93a887a549586de3844',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-154.json',
      additions: 2,
    },
  ],
  [
    'tools/pages-demo/hwp5-flat-wireframe-chart-fixture-receipt.json',
    {
      feature: 'hwp5-flat-wireframe-chart',
      sha256: 'f158f92e453a55454d76986be2ce3c312cbfbcd59f225d11332f5b03c79d8f7b',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-153.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-3d-surface-chart-fixture-receipt.json',
    {
      feature: 'hwp5-3d-surface-chart',
      sha256: '085b7d16b30606830dac5f53eaa808ab82b5381d04248950054a221053832661',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-152.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-3d-area-chart-fixture-receipt.json',
    {
      feature: 'hwp5-3d-area-chart',
      sha256: '5d7db435309b8f758b3160111c29fc46b65499ceb480c4ace3666525ceda6a92',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-151.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-split-pie-chart-fixture-receipt.json',
    {
      feature: 'hwp5-split-pie-chart',
      sha256: '8fb79a1807f923d7d452ed8e45e51bf0b0021fbb55560d8a99229b13a25cb719',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-150.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-pie3d-chart-fixture-receipt.json',
    {
      feature: 'hwp5-pie3d-chart',
      sha256: 'a565e7bbd40e37cbcd777ea0ed70d9bbafd956877ef556981ee915bcb597ddeb',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-149.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-3d-bar-chart-fixture-receipt.json',
    {
      feature: 'hwp5-3d-bar-chart',
      sha256: '9a7cd165268aa2a327bedf56be75d9f40e9668331adb132c4f38c53cc2c4b6ef',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-148.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-radar-chart-fixture-receipt.json',
    {
      feature: 'hwp5-radar-chart',
      sha256: '6dcac571e0badd6f25d6692a8e9b1bfc7da724d9bcea454de6306a419fe2b389',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-147.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-scatter-curve-chart-fixture-receipt.json',
    {
      feature: 'hwp5-scatter-curve-chart',
      sha256: 'a751832b751d542378913b85f4b1ce1030e1f65f0bb839e22871019a64d55d10',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-146.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-stock-chart-fixture-receipt.json',
    {
      feature: 'hwp5-stock-chart',
      sha256: '5cab8d55b28fe569c3ab905777c9799668f2c2dcc506e60c7335f8528690e5ab',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-144.json',
      additions: 2,
    },
  ],
  [
    'tools/pages-demo/hwp5-bubble-chart-fixture-receipt.json',
    {
      feature: 'hwp5-bubble-chart',
      sha256: 'd1c434fb0af5e882795458c8a499d531c7f255bb6e9daa52bc1007c4806bb1c6',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-143.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-scatter-chart-fixture-receipt.json',
    {
      feature: 'hwp5-scatter-chart',
      sha256: 'd28004010cf0ab5a02eca8b8b7d24054093b4b9c0fdf3a727b26c1fee511be5f',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-142.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-area-chart-fixture-receipt.json',
    {
      feature: 'hwp5-area-chart',
      sha256: '59ecf632d77bd69be21af0477588bfc786fa7d5ee9fca2097f18715f3538e61a',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-141.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-doughnut-chart-fixture-receipt.json',
    {
      feature: 'hwp5-doughnut-chart',
      sha256: 'a96fed840705e6e71c2a250cefaad3a948c610621488cac74471210ce9813e31',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-140.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/hwp5-floating-chart-offset-fixture-receipt.json',
    {
      feature: 'hwp5-floating-chart-offset',
      sha256: '6b83b08d44410f4ba8f33772d3cac6983c3bb6f26f58d233ca8e1c29924b9a52',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-139.json',
      additions: 1,
    },
  ],
  [
    'tools/pages-demo/table-merge-fixture-receipt.json',
    {
      feature: 'table-cell-merge',
      sha256: '01a2947559ba0b47c8f3d553c146892ee9e3f34d25bd0a1b513da423cae570ae',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-137.json',
      additions: 2,
    },
  ],
  [
    PAGE_RESTART_RECEIPT,
    {
      feature: 'existing-page-restart',
      sha256: '1dcb0861845025caa3ecd73d671b302dadbce78645b2b70cc5583cee882af610',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-135.json',
      additions: 2,
    },
  ],
  [
    HWP5_PIE_CHART_RECEIPT,
    {
      feature: 'hwp5-pie-chart',
      sha256: 'b92b1d03b005bd6d302c973ad423d092d52f59d273e3830055877d2c50a125fb',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-134.json',
      additions: 1,
    },
  ],
  [
    HWP5_HORIZONTAL_CHART_RECEIPT,
    {
      feature: 'hwp5-horizontal-chart',
      sha256: '7f6248a5c57f37fe4088a1b1ff4772f0ed0a2140477b7efc8dd727900d2cadb3',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-133.json',
      additions: 1,
    },
  ],
  [
    ANCHORED_PICTURE_RECEIPT,
    {
      feature: 'anchored-picture-resize',
      sha256: 'da624a4bf50340c44eda878318f57f2df6ae839d1d66b4833be78fde2e3bbccc',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-131.json',
      additions: 2,
    },
  ],
  [
    HWP5_VERTICAL_MARGINS_RECEIPT,
    {
      feature: 'hwp5-vertical-margins',
      sha256: '1471bf7fc065e8c058ce09a2fe5818ed72590c686675e3c99740f66c14d92a6f',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-129.json',
      additions: 2,
    },
  ],
  [HWP5_MARGIN_RECEIPT, knownReceipt],
  [
    HWP5_LINE_CHART_RECEIPT,
    {
      feature: 'hwp5-line-chart',
      sha256: '6dc6c78f1a838eb92b0001c2d1c477edf86bf6dc59286b408a3ac76746fffa99',
      baselinePolicy: 'tools/pages-demo/public-gallery-fixtures-128.json',
      additions: 1,
    },
  ],
]);

function receiptApproval(root, receiptPath) {
  const approval = approvedReceipts.get(relative(root, resolve(receiptPath)));
  assert(approval, 'UnapprovedFixtureExtension');
  return approval;
}

/** Ordinary production follows the active policy; explicit replay uses its pinned basis. */
export function loadPublicFixtureBaselinePolicy({ root, receiptPath, read }) {
  const policy =
    receiptPath === undefined
      ? CURRENT_PUBLIC_FIXTURE_POLICY
      : receiptApproval(root, receiptPath).baselinePolicy;
  return read(resolve(root, policy));
}
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const bytesOf = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const equal = (a, b, message) => assert.deepEqual(a, b, message);

/** Pure assembly after the caller authenticates the source-controlled receipt. */
export function extendPublicFixtureFiles({
  files,
  baselineManifestBytes,
  baselinePolicyBytes,
  receipt,
  targetPolicyBytes,
  artifacts,
  approval = knownReceipt,
}) {
  assert.equal(receipt.schemaVersion, 1);
  assert.equal(receipt.feature, approval.feature);
  assert.equal(
    digest(baselineManifestBytes),
    receipt.baseManifestSHA256,
    'FixtureBaseManifestMismatch',
  );
  assert.equal(digest(baselinePolicyBytes), receipt.basePolicySHA256, 'FixtureBasePolicyMismatch');
  assert.equal(
    digest(targetPolicyBytes),
    receipt.targetPolicySHA256,
    'FixtureTargetPolicyMismatch',
  );
  const baselinePolicy = JSON.parse(baselinePolicyBytes);
  assert.equal(baselinePolicy.files.length, receipt.baseCount);
  assert.equal(baselinePolicy.catalogSHA256, receipt.baseCatalogSHA256);
  validateExplicitFixturePolicy(files, baselinePolicy);
  // The old manifest and all its bytes remain the authenticated starting point.
  const manifest = JSON.parse(baselineManifestBytes);
  assert.equal(files.get('manifest.json')?.equals(baselineManifestBytes), true);
  const listed = new Set(['manifest.json']);
  for (const row of manifest.files) {
    assert(!listed.has(row.path), 'FixtureDuplicateBaseFile');
    listed.add(row.path);
    const bytes = files.get(row.path);
    assert(
      bytes && bytes.length === row.bytes && digest(bytes) === row.sha256,
      'FixtureBaseFileMismatch',
    );
  }
  equal([...files.keys()].sort(), [...listed].sort(), 'FixtureUnlistedBaseFile');
  assert.equal(receipt.additions.length, approval.additions);
  assert.equal(receipt.targetCount, receipt.baseCount + approval.additions);
  equal(
    [...artifacts.keys()].sort(),
    receipt.additions.map(({ row }) => row.id).sort(),
    'FixtureArtifactSetMismatch',
  );
  const targetPolicy = JSON.parse(targetPolicyBytes);
  const existing = new Set(baselinePolicy.files.map((row) => row.id));
  const result = new Map(files);
  result.delete('manifest.json');
  for (const addition of receipt.additions) {
    const { row } = addition;
    assert(!existing.has(row.id) && !result.has(row.path), 'FixtureExistingIdOverwrite');
    existing.add(row.id);
    const parent = baselinePolicy.files.find((candidate) => candidate.id === addition.parentId);
    assert(
      parent && parent.sha256 === addition.parentSHA256 && parent.bytes === addition.parentBytes,
      'FixtureParentMismatch',
    );
    const parentBytes = files.get(parent.path);
    assert(
      parentBytes &&
        parentBytes.length === addition.parentBytes &&
        digest(parentBytes) === addition.parentSHA256,
      'FixtureParentBytesMismatch',
    );
    const bytes = artifacts.get(row.id);
    assert(
      bytes && bytes.length === row.bytes && digest(bytes) === row.sha256,
      'FixtureArtifactMismatch',
    );
    result.set(row.path, bytes);
  }
  equal(
    targetPolicy.files,
    [...baselinePolicy.files, ...receipt.additions.map(({ row }) => row)],
    'FixtureTargetRowsMismatch',
  );
  const catalogBytes = bytesOf(
    targetPolicy.files.map(({ id, name, label }) => ({ id, name, label, available: true })),
  );
  assert.equal(digest(catalogBytes), receipt.targetCatalogSHA256, 'FixtureTargetCatalogMismatch');
  assert.equal(targetPolicy.catalogSHA256, receipt.targetCatalogSHA256);
  assert.equal(targetPolicy.files.length, receipt.targetCount);
  result.set('fixture-catalog.json', catalogBytes);
  const embeddedPolicy = result.get('fixture-policy.json');
  if (embeddedPolicy)
    assert(embeddedPolicy.equals(baselinePolicyBytes), 'FixtureEmbeddedBasePolicyMismatch');
  result.set('fixture-policy.json', targetPolicyBytes);
  validateExplicitFixturePolicy(result, targetPolicy);
  return {
    files: result,
    policy: targetPolicy,
    binding: {
      feature: receipt.feature,
      receiptSHA256: approval.sha256,
      baseManifestSHA256: receipt.baseManifestSHA256,
      basePolicySHA256: receipt.basePolicySHA256,
      targetPolicySHA256: receipt.targetPolicySHA256,
      catalogSHA256: receipt.targetCatalogSHA256,
      baseCount: receipt.baseCount,
      targetCount: receipt.targetCount,
    },
  };
}

/** No option means no receipt/artifact IO and leaves the ordinary producer unchanged. */
export async function loadPublicFixtureExtension({
  root,
  receiptPath,
  baseline,
  baselinePolicyBytes,
  read,
}) {
  if (receiptPath === undefined) return null;
  const canonicalRoot = await realpath(root);
  const approval = receiptApproval(canonicalRoot, receiptPath);
  async function approvedRead(relativePath) {
    assert(typeof relativePath === 'string' && relativePath.startsWith('tools/pages-demo/'));
    assert(relativePath.split('/').every((part) => part && part !== '.' && part !== '..'));
    const path = resolve(canonicalRoot, relativePath);
    assert.equal(await realpath(path), path, 'FixtureInputSymlink');
    const info = await lstat(path);
    assert(info.isFile() && !info.isSymbolicLink(), 'FixtureInputNotRegular');
    assert(info.size > 0 && info.size <= 256 * 1024, 'FixtureInputSizeLimit');
    return read(path);
  }
  const receiptBytes = await approvedRead(relative(canonicalRoot, resolve(receiptPath)));
  assert.equal(digest(receiptBytes), approval.sha256, 'UnapprovedFixtureReceipt');
  const receipt = JSON.parse(receiptBytes);
  const targetPolicyBytes = await approvedRead(receipt.targetPolicyPath);
  const artifacts = new Map();
  for (const addition of receipt.additions) {
    assert(!artifacts.has(addition.row.id), 'DuplicateFixtureExtensionInput');
    artifacts.set(addition.row.id, await approvedRead(addition.sourcePath));
  }
  return extendPublicFixtureFiles({
    files: baseline.files,
    baselineManifestBytes: baseline.manifestBytes,
    baselinePolicyBytes,
    receipt,
    targetPolicyBytes,
    artifacts,
    approval,
  });
}
