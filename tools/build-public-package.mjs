import { existsSync } from 'node:fs';
/** Build only the public umbrella; never writes internal package metadata/dist. */
import assert from 'node:assert/strict';
import { PORTABLE_CHART_ASSETS } from '../packages/cli/src/hwp5-chart-portable-pins.ts';
import {
  isProductionSource,
  selectDeclarationInputs,
} from '../packages/hwpjs/build/source-policy.mjs';
import {
  collectPublicPackageNotices,
  composePublicPackageNotices,
} from './public-package-notices.mjs';
import {
  readFile,
  writeFile,
  mkdir,
  readdir,
  copyFile,
  chmod,
  mkdtemp,
  rename,
  unlink,
} from 'node:fs/promises';
import { resolve, join, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { isBuiltin } from 'node:module';
import { spawnSync } from 'node:child_process';
assert(globalThis.Bun, 'BuildRequiresBun');
const root = fileURLToPath(new URL('../', import.meta.url)),
  pkg = resolve(root, 'packages/hwpjs');
const options = {};
for (const arg of process.argv.slice(2)) {
  if (arg === '--js-only' || arg === '--verify-native-artifact') {
    const key = arg === '--js-only' ? 'jsOnly' : 'verifyNativeArtifact';
    assert(!options[key], 'DuplicateBuildArgument');
    options[key] = true;
    continue;
  }
  const m = /^--(wasm|out)=(.+)$/.exec(arg);
  assert(m && !Object.hasOwn(options, m[1]), 'InvalidBuildArgument');
  options[m[1]] = m[2];
}
assert(!(options.jsOnly && options.verifyNativeArtifact), 'ConflictingBuildArgument');
assert(options.wasm, 'ExplicitWasmRequired');
const destination = resolve(root, options.out ?? 'packages/hwpjs/dist');
assert(
  destination === join(pkg, 'dist') ||
    destination.startsWith(resolve(root, 'zig-out/verification') + '/'),
  'UnownedOutput',
);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const wasm = await readFile(resolve(root, options.wasm));
assert(wasm.subarray(0, 8).equals(Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])), 'InvalidWasm');
const workspace = resolve(root, 'zig-out/verification/public-package-build');
await mkdir(workspace, { recursive: true });
const staging = await mkdtemp(join(workspace, 'build-')),
  dist = join(staging, 'dist');
await mkdir(dist);
const alias = {
  '@hwpjs/core': '@ohah/hwpjs',
  '@hwpjs/vanilla': '@ohah/hwpjs/vanilla',
  '@hwpjs/react': '@ohah/hwpjs/react',
  '@hwpjs/svelte': '@ohah/hwpjs/svelte',
  '@hwpjs/react-native': '@ohah/hwpjs/react-native',
};
const remap = (s) =>
  s.replace(/@hwpjs\/(react-native|vanilla|react|svelte|core)(?=[/\s'";]|$)/g, (x) => alias[x]);
const namespace = {
  name: 'umbrella-self-references',
  setup(b) {
    b.onResolve({ filter: /^@hwpjs\// }, ({ path }) => {
      const key = Object.keys(alias).find((k) => path === k || path.startsWith(k + '/'));
      assert(key, 'UnknownInternalNamespace:' + path);
      return { path: alias[key] + path.slice(key.length), external: true };
    });
  },
};
const observed = new Map();
async function observe(path, category) {
  assert(path.startsWith(root) && isProductionSource(path), 'NonProductionBuildInput:' + path);
  const bytes = await readFile(path),
    hash = sha(bytes),
    key = relative(root, path),
    previous = observed.get(key);
  assert(!previous || previous.sha256 === hash, 'SourceChangedDuringBuild:' + key);
  if (previous) previous.categories.add(category);
  else observed.set(key, { sha256: hash, categories: new Set([category]) });
  return bytes;
}
const runtimeInputs = {
  name: 'observed-runtime-inputs',
  setup(b) {
    b.onLoad({ filter: /\.(?:[cm]?js|tsx?|json|css)$/ }, async ({ path }) => {
      await observe(path, 'runtime-module');
      return undefined;
    });
  },
};
const { compile } = await import('svelte/compiler');
const svelte = (generate) => ({
  name: 'svelte-' + generate,
  setup(b) {
    b.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
      contents: compile((await observe(path, 'runtime-module')).toString(), {
        filename: path,
        generate,
        dev: false,
      }).js.code,
      loader: 'js',
    }));
  },
});
async function files(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await files(p)));
    else if (e.isFile()) out.push(p);
    else throw Error('UnexpectedInput:' + p);
  }
  return out.sort();
}
const packages = ['core', 'vanilla', 'react', 'svelte', 'react-native'];
const sourcePaths = Object.fromEntries([
  ...packages.map((n) => ['@hwpjs/' + n, [join(root, 'packages', n, 'src/index.ts')]]),
  [
    '@hwpjs/core/_internal/native-geometry',
    [join(root, 'packages/core/src/_internal/native-geometry.ts')],
  ],
  [
    '@hwpjs/core/_internal/native-read-source',
    [join(root, 'packages/core/src/_internal/native-read-source.ts')],
  ],
]);
if (options.verifyNativeArtifact) {
  const nativeDir = join(root, 'packages/react-native'),
    manifest = join(nativeDir, 'native-artifacts.json');
  assert(existsSync(manifest), 'NativeArtifactsRequired');
  const artifact = JSON.parse(await observe(manifest, 'native-artifact-metadata'));
  assert(Array.isArray(artifact.files) && artifact.files.length, 'InvalidNativeArtifactManifest');
  for (const item of artifact.files) {
    const path = resolve(nativeDir, item.path);
    assert(
      path.startsWith(nativeDir + '/') && sha(await readFile(path)) === item.sha256,
      'NativeArtifactMismatch',
    );
  }
}
const metadata = [
  join(pkg, 'package.json'),
  join(pkg, 'README.md'),
  join(pkg, 'react-native.config.cjs'),
  join(pkg, 'HwpjsNativeCanvas.podspec'),
  join(root, 'packages/cli/package.json'),
  join(root, 'packages/document/package.json'),
  join(root, 'packages/cli/tsconfig.json'),
  join(root, 'packages/cli/tsdown.config.ts'),
  join(root, 'tools/build-public-package.mjs'),
  join(root, 'tools/public-package-notices.mjs'),
  join(pkg, 'build/source-policy.mjs'),
  join(root, 'package.json'),
  join(root, 'bun.lock'),
  join(root, 'LICENSE'),
  join(root, 'docs/third-party-notices.md'),
];
for (const path of metadata) await observe(path, 'build-metadata-license');
const entrypoints = [
  'index',
  'runtime',
  'vanilla',
  'react',
  'svelte',
  'react-native',
  'react-native-canvas',
  '_internal/native-geometry',
  '_internal/native-read-source',
].map((n) => join(pkg, 'src', n + '.ts'));
// Worker is emitted separately below so bundlers may safely copy its URL as a single asset.
const settings = {
  outdir: dist,
  target: 'browser',
  define: { 'process.env.NODE_ENV': '"production"' },
  format: 'esm',
  splitting: true,
  sourcemap: 'none',
  naming: { entry: '[dir]/[name].js', chunk: 'chunk-[hash].js' },
  external: [
    '@ohah/hwpjs',
    '@ohah/hwpjs/*',
    'react',
    'react/*',
    'react-dom',
    'react-dom/*',
    'svelte',
    'svelte/*',
    'react-native',
    'react-native/*',
    '@shopify/react-native-skia',
  ],
};
// Use the actual source rather than an import-only wrapper (sideEffects can drop the wrapper).
const worker = await Bun.build({
  ...settings,
  entrypoints: [join(root, 'packages/core/src/worker.ts')],
  splitting: false,
  naming: 'worker.js',
  plugins: [namespace, runtimeInputs],
});
assert(worker.success, worker.logs.map(String).join('\n'));
const built = await Bun.build({
  ...settings,
  define: {
    ...settings.define,
    __HWPJS_WORKER_CODE_SHA256__: JSON.stringify(sha(await readFile(join(dist, 'worker.js')))),
  },
  entrypoints,
  root: join(pkg, 'src'),
  plugins: [namespace, runtimeInputs, svelte('client')],
});
assert(built.success, built.logs.map(String).join('\n'));
for (const entry of entrypoints) {
  const output = relative(join(pkg, 'src'), entry).replace(/\.ts$/, '.js');
  assert(existsSync(join(dist, output)), 'MissingPublicRuntimeEntry:' + output);
}
const ssr = await Bun.build({
  ...settings,
  entrypoints: [join(pkg, 'src/svelte.ts')],
  target: 'node',
  splitting: false,
  naming: 'svelte.server.js',
  plugins: [namespace, runtimeInputs, svelte('server')],
});
assert(ssr.success, ssr.logs.map(String).join('\n'));
// CLI만 별도의 엄격한 Node 타입 진입점을 사용합니다. 기존 SDK JS는 소비만 합니다.
const cliConfig = join(root, 'packages/cli/tsconfig.json');
const cliGraph = spawnSync(
  join(root, 'node_modules/.bin/tsc'),
  ['-p', cliConfig, '--listFilesOnly'],
  {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  },
);
assert(cliGraph.status === 0, 'CliTypeDependencyGraphFailed:' + cliGraph.stdout + cliGraph.stderr);
const cliGraphPaths = cliGraph.stdout.split(/\r?\n/).filter(Boolean);
const cliTypeInputs = selectDeclarationInputs(
  root,
  cliGraphPaths.filter((path) => !/\.(?:[cm]?js|jsx)$/.test(path)).join('\n'),
);
for (const path of cliTypeInputs.projectInputs) await observe(path, 'cli-types-source');
for (const path of cliGraphPaths.filter((path) => /\.(?:[cm]?js|jsx)$/.test(path))) {
  assert(isAbsolute(path), 'NonAbsoluteCliTypeGraphInput:' + path);
  if (path.split(sep).includes('node_modules')) continue;
  await observe(path, 'cli-types-sdk-source');
}
const cliTypes = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', cliConfig], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});
await writeFile(join(staging, 'cli-types.log'), cliTypes.stdout + cliTypes.stderr);
assert(cliTypes.status === 0, 'CliStrictTypesFailed:' + cliTypes.stdout + cliTypes.stderr);
// Rolldown이 실제로 읽는 모듈은 기존 지문·고지 수집기에 그대로 공급합니다.
const cliRuntimeInputs = {
  name: 'observed-cli-runtime-inputs',
  async load(id) {
    // 가상 모듈은 tsdown/Rolldown 도구 버전과 lock으로 고정합니다.
    if (id.startsWith('\0')) return null;
    assert(isAbsolute(id), 'UnobservedCliModule:' + id);
    await observe(id, 'runtime-module');
    return null;
  },
};
const { build: buildCli, version: tsdownVersion } = await import('tsdown');
assert(tsdownVersion === '0.23.7', 'UnexpectedTsdownVersion');
const cliBuild = await buildCli({
  config: join(root, 'packages/cli/tsdown.config.ts'),
  outDir: dist,
  concurrency: 1,
  plugins: [cliRuntimeInputs],
  report: false,
});
try {
  assert(cliBuild.bundles.length === 2, 'UnexpectedCliBundleCount');
  const names = cliBuild.bundles
    .flatMap((bundle) =>
      bundle.chunks.map((chunk) => {
        assert(chunk.type === 'chunk' && chunk.isEntry, 'UnexpectedCliSharedAsset');
        assert(chunk.imports.every(isBuiltin), 'ExternalCliDependency');
        // 같은 단일 파일로 접힌 동적 참조도 Rolldown 메타데이터에는 자기 파일명으로 남습니다.
        assert(
          chunk.dynamicImports.every((name) => isBuiltin(name) || name === chunk.fileName),
          'ExternalCliDynamicDependency',
        );
        return chunk.fileName;
      }),
    )
    .sort();
  assert.deepEqual(names, ['cli.mjs', 'mcp.mjs'], 'UnexpectedCliOutputs');
} finally {
  for (const bundle of cliBuild.bundles) await bundle[Symbol.asyncDispose]();
}
await chmod(join(dist, 'cli.mjs'), 0o755);
await chmod(join(dist, 'mcp.mjs'), 0o755);
// Keep the dispatcher separate from the two standalone CLI/MCP bundles.
const launcher = await Bun.build({
  entrypoints: [join(pkg, 'src/cli.ts')],
  outdir: dist,
  target: 'node',
  format: 'esm',
  splitting: false,
  sourcemap: 'none',
  naming: 'hwpjs.mjs',
  plugins: [runtimeInputs],
});
assert(launcher.success, launcher.logs.map(String).join('\n'));
await chmod(join(dist, 'hwpjs.mjs'), 0o755);
const bundledNotices = await collectPublicPackageNotices({
  root,
  sourcePaths: [...observed.keys()].map((path) => join(root, path)),
  observe,
});
const config = join(staging, 'types.json');
const declarationSources = [
  join(root, 'packages/core/src/index.ts'),
  join(root, 'packages/core/src/runtime.ts'),
  ...packages.filter((n) => n !== 'core').map((n) => join(root, 'packages', n, 'src/index.ts')),
  join(root, 'web/preview/reader-runtime.d.mts'),
];
await writeFile(
  config,
  JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        strict: true,
        skipLibCheck: false,
        jsx: 'react-jsx',
        lib: ['ES2023', 'DOM', 'DOM.Iterable'],
        declaration: true,
        emitDeclarationOnly: true,
        noEmitOnError: true,
        allowImportingTsExtensions: true,
        rewriteRelativeImportExtensions: true,
        rootDir: join(root, 'packages'),
        outDir: join(dist, 'types'),
        paths: sourcePaths,
        types: ['react'],
        typeRoots: [join(root, 'node_modules/@types')],
      },
      files: declarationSources,
    },
    null,
    2,
  ),
);
// 명시 선언 입력도 인접 .d.mts를 포함해 같은 source 지문으로 관측합니다.
for (const path of declarationSources) await observe(path, 'public-types-entry');
const graph = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', config, '--listFilesOnly'], {
  cwd: root,
  encoding: 'utf8',
});
assert(graph.status === 0, 'TypeDependencyGraphFailed:' + graph.stdout + graph.stderr);
const selectedTypeInputs = selectDeclarationInputs(root, graph.stdout);
// 관측은 전체 로컬 그래프, 기존 ambient 선언 복사는 패키지 범위를 유지합니다.
const typeInputs = selectedTypeInputs.projectInputs.filter(
  (p) => p.startsWith(join(root, 'packages') + '/') && /\.(?:ts|tsx|mts)$/.test(p),
);
for (const path of selectedTypeInputs.projectInputs) await observe(path, 'public-types-source');
await writeFile(
  join(staging, 'public-type-input-selection.json'),
  JSON.stringify(selectedTypeInputs, null, 2),
);
const declaration = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', config], {
  cwd: root,
  encoding: 'utf8',
});
await writeFile(join(staging, 'declaration.log'), declaration.stdout + declaration.stderr);
assert(
  declaration.status === 0,
  'DeclarationBuildFailed:' + declaration.stdout + declaration.stderr,
);
for (const p of typeInputs)
  if (/\.d\.(?:ts|mts)$/.test(p) && isProductionSource(p)) {
    const dest = join(dist, 'types', relative(join(root, 'packages'), p));
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(p, dest);
  }
for (const p of await files(join(dist, 'types')))
  if (/\.d\.(?:ts|mts)$/.test(p))
    await writeFile(
      p,
      remap(await readFile(p, 'utf8')).replace(/(["'][^"']+)\.tsx?(["'])/g, '$1.js$2'),
    );
// Canvas public types use the genuine installed RN declarations, without DOM globals.
assert(
  existsSync(join(root, 'node_modules/react-native/package.json')),
  'NativeCanvasTypesRequired',
);
const nativeConfig = join(staging, 'native-types.json'),
  nativeTypes = join(staging, 'native-types');
await writeFile(
  nativeConfig,
  JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2023',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        strict: true,
        skipLibCheck: false,
        jsx: 'react-jsx',
        lib: ['ES2023'],
        declaration: true,
        emitDeclarationOnly: true,
        noEmitOnError: true,
        allowImportingTsExtensions: true,
        rootDir: join(root, 'packages'),
        outDir: nativeTypes,
        paths: sourcePaths,
        types: ['react'],
        typeRoots: [join(root, 'node_modules/@types')],
      },
      files: [join(root, 'packages/react-native/src/canvas.ts')],
    },
    null,
    2,
  ),
);
const nativeGraph = spawnSync(
  join(root, 'node_modules/.bin/tsc'),
  ['-p', nativeConfig, '--listFilesOnly'],
  { cwd: root, encoding: 'utf8' },
);
assert(
  nativeGraph.status === 0,
  'NativeTypeDependencyGraphFailed:' + nativeGraph.stdout + nativeGraph.stderr,
);
const nativeTypeInputs = selectDeclarationInputs(root, nativeGraph.stdout);
for (const path of nativeTypeInputs.projectInputs) await observe(path, 'native-types-source');
await writeFile(
  join(staging, 'native-type-input-selection.json'),
  JSON.stringify(nativeTypeInputs, null, 2),
);
const nativeDeclaration = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', nativeConfig], {
  cwd: root,
  encoding: 'utf8',
});
await writeFile(
  join(staging, 'native-declaration.log'),
  nativeDeclaration.stdout + nativeDeclaration.stderr,
);
assert(
  nativeDeclaration.status === 0,
  'NativeDeclarationBuildFailed:' + nativeDeclaration.stdout + nativeDeclaration.stderr,
);
for (const path of await files(nativeTypes))
  if (path.endsWith('.d.ts')) {
    const target = join(dist, 'types', relative(nativeTypes, path));
    const bytes = remap(await readFile(path, 'utf8')).replace(
      /(["'][^"']+)\.tsx?(["'])/g,
      '$1.js$2',
    );
    if (existsSync(target))
      assert.equal(
        await readFile(target, 'utf8'),
        bytes,
        'NativeSharedDeclarationMismatch:' + target,
      );
    else {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
  }
// Keep the declaration graph rooted in public exports, not every implementation declaration.
const publicManifest = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'));
const declarationRoots = Object.values(publicManifest.exports)
    .filter((e) => typeof e === 'object' && e.types)
    .map((e) => resolve(staging, e.types)),
  keptTypes = new Set(),
  typeEdges = [];
const queue = [...declarationRoots];
while (queue.length) {
  const path = queue.shift();
  assert(path.startsWith(join(dist, 'types') + '/'), 'TypePathEscape');
  if (keptTypes.has(path)) continue;
  keptTypes.add(path);
  const text = await readFile(path, 'utf8');
  for (const match of text.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)["']([^"']+)["']/g)) {
    const spec = match[1];
    let target;
    if (spec.startsWith('.')) {
      const raw = resolve(dirname(path), spec);
      target = raw.endsWith('.mjs')
        ? raw.slice(0, -4) + '.d.mts'
        : raw.endsWith('.js')
          ? raw.slice(0, -3) + '.d.ts'
          : /\.d\.(?:ts|mts)$/.test(raw)
            ? raw
            : raw + '.d.ts';
    } else if (spec === '@ohah/hwpjs' || spec.startsWith('@ohah/hwpjs/')) {
      const key = spec === '@ohah/hwpjs' ? '.' : './' + spec.slice('@ohah/hwpjs/'.length),
        entry = publicManifest.exports[key];
      assert(entry && entry.types, 'UnexportedPublicTypeDependency:' + spec);
      target = resolve(staging, entry.types);
    }
    if (target) {
      typeEdges.push({ from: relative(dist, path), specifier: spec, to: relative(dist, target) });
      queue.push(target);
    }
  }
}
const prunedTypes = [];
for (const path of await files(join(dist, 'types')))
  if (/\.d\.(?:ts|mts)$/.test(path) && !keptTypes.has(path)) {
    prunedTypes.push(relative(dist, path));
    await unlink(path);
  }
await writeFile(
  join(staging, 'declaration-closure.json'),
  JSON.stringify(
    {
      roots: declarationRoots.map((p) => relative(dist, p)),
      files: [...keptTypes].map((p) => relative(dist, p)).sort(),
      edges: typeEdges,
      prunedTypes,
    },
    null,
    2,
  ),
);
await writeFile(join(dist, 'hwpjs.wasm'), wasm);
assert((await readFile(join(dist, 'worker.js'))).length > 500, 'EmptyWorkerEntrypoint');
// Exact source closure for optional UIKit/JSI autolinking; no archive is fabricated.
const nativeRoot = join(root, 'packages/react-native');
const nativeFiles = [
  'HwpjsNativeCanvas.podspec',
  'HwpjsNativeCanvasSpec.rb',
  'CANVAS.md',
  ...[
    'NativeJsiBinding.cpp',
    'NativeJsiBinding.h',
    'NativeContextJsi.h',
    'NativeCanvasContextJsi.cpp',
    'NativeCanvasContextJsi.h',
    'hwp_native.h',
    'NativeCanvasAbi.h',
  ].map((n) => 'cpp/' + n),
  ...[
    'HwpCanvasContextModule.mm',
    'HwpCanvasHost.h',
    'HwpCanvasHost.mm',
    'HwpCanvasModule.mm',
    'HwpCanvasFrameImages.h',
    'HwpCanvasFrameImages.mm',
    'HwpCanvasReplay.h',
    'HwpCanvasReplay.mm',
    'HwpNativeCanvas.h',
    'HwpNativeCanvas.mm',
  ].map((n) => 'ios/canvas/' + n),
];
for (const rel of nativeFiles) {
  const input = join(nativeRoot, rel);
  await observe(input, 'native-canvas-source');
  const target = join(dist, 'native/react-native', rel);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(input, target);
}
for (const [name, expected] of Object.entries(PORTABLE_CHART_ASSETS)) {
  const input = join(root, 'packages/cli/vendor/chart-canvas', name);
  const value = await observe(input, 'portable-chart-canvas');
  assert(
    value.length === expected.bytes && sha(value) === expected.sha256,
    'ChartCanvasAssetDrift',
  );
  await writeFile(join(dist, name), value);
}
const before = Object.fromEntries(
  [...observed].sort(([a], [b]) => a.localeCompare(b)).map(([path, info]) => [path, info.sha256]),
);
for (const [path, hash] of Object.entries(before))
  assert.equal(sha(await readFile(join(root, path))), hash, 'SourceChangedDuringBuild:' + path);
await writeFile(
  join(staging, 'source-inputs.json'),
  JSON.stringify(
    [...observed]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, info]) => ({
        path,
        sha256: info.sha256,
        categories: [...info.categories].sort(),
      })),
    null,
    2,
  ),
);
const outputs = Object.fromEntries(
  await Promise.all(
    (await files(dist)).map(async (p) => [relative(dist, p), sha(await readFile(p))]),
  ),
);
await writeFile(
  join(dist, 'build-manifest.json'),
  JSON.stringify(
    {
      schemaVersion: 1,
      namespace: '@ohah/hwpjs',
      nativeVerification: options.verifyNativeArtifact
        ? 'artifact-files-matched-device-unverified'
        : 'not-verified-js-only',
      buildVersions: {
        bun: Bun.version,
        tsdown: tsdownVersion,
        typescript: JSON.parse(
          await readFile(join(root, 'node_modules/typescript/package.json'), 'utf8'),
        ).version,
        svelte: JSON.parse(await readFile(join(root, 'node_modules/svelte/package.json'), 'utf8'))
          .version,
      },
      sourceFingerprint: sha(JSON.stringify(before)),
      wasm: { sha256: sha(wasm), bytes: wasm.length, unchanged: true },
      declarations: 'fresh-source-emit',
      files: outputs,
    },
    null,
    2,
  ),
);
await writeFile(join(staging, 'source-fingerprints.json'), JSON.stringify(before, null, 2));
await mkdir(dirname(destination), { recursive: true });
try {
  await rename(destination, join(staging, 'previous-dist'));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
await rename(dist, destination);
await copyFile(join(root, 'LICENSE'), join(pkg, 'LICENSE'));
await writeFile(
  join(pkg, 'THIRD_PARTY_NOTICES.md'),
  composePublicPackageNotices(
    await readFile(join(root, 'docs/third-party-notices.md'), 'utf8'),
    bundledNotices,
  ),
);
console.log(
  JSON.stringify({
    destination,
    files: Object.keys(outputs).length,
    wasmSha256: sha(wasm),
    staging,
  }),
);
