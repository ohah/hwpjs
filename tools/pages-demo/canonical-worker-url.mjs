import { createHash } from 'node:crypto';
import { posix } from 'node:path';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const original = 'new URL("./worker.js", import.meta.url)';

/** SDK 재빌드가 아닌 Vite 입력 변환입니다. 기존 공개 hash 청크는 입력 대상이 아닙니다. */
export function canonicalWorkerURLPlugin({
  runtimePath,
  runtimeSha256,
  workerBytes,
  workerSha256,
}) {
  if (
    !runtimePath.startsWith('/') ||
    !/^[a-f0-9]{64}$/.test(runtimeSha256) ||
    !/^[a-f0-9]{64}$/.test(workerSha256) ||
    hash(workerBytes) !== workerSha256
  )
    throw Error('InvalidCanonicalWorkerInput');
  const activeWorkerPath = `runtime/worker-${workerSha256}.js`;
  const workerSource = Buffer.from(workerBytes);
  const marker = `import.meta.hwpjsWorkerURL_${workerSha256}`;
  let consumed = false,
    rendered = false;
  return {
    name: 'canonical-content-worker-url',
    enforce: 'pre',
    transform(code, id) {
      if (id.split('?')[0] !== runtimePath) return null;
      if (
        id !== runtimePath ||
        consumed ||
        hash(code) !== runtimeSha256 ||
        code.split(original).length !== 2 ||
        !code.includes(`var KNOWN_WORKER_CODE_SHA256 = "${workerSha256}";`)
      )
        throw Error('CanonicalRuntimeSourceDrift');
      if (code.includes(marker)) throw Error('CanonicalRuntimeSourceDrift');
      this.emitFile({
        type: 'asset',
        fileName: activeWorkerPath,
        source: workerSource,
      });
      consumed = true;
      return {
        code: code.replace(original, `new URL(${marker}, import.meta.url)`),
        map: null,
      };
    },
    renderChunk(code, chunk) {
      if (!code.includes(marker)) return null;
      const path = posix.relative(posix.dirname(chunk.fileName), activeWorkerPath);
      const url = path.startsWith('.') ? path : `./${path}`;
      rendered = true;
      return { code: code.replaceAll(marker, JSON.stringify(url)), map: null };
    },
    generateBundle() {
      if (!consumed || !rendered) throw Error('CanonicalRuntimeNotConsumed');
    },
  };
}
