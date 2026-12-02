import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let nodeExecutable;
function resolveNode() {
  if (nodeExecutable) return nodeExecutable;
  if (!process.versions.bun && process.release?.name === 'node') {
    nodeExecutable = process.execPath;
  } else {
    // Bun's --check is not Node's stdin-only JavaScript parser.
    try {
      nodeExecutable = execFileSync(
        'node',
        [
          '--input-type=module',
          '--eval',
          'if (process.versions.bun || process.release?.name !== "node") process.exit(1); process.stdout.write(process.execPath);',
        ],
        { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, NODE_OPTIONS: '' } },
      ).trim();
      if (!nodeExecutable) throw Error('MissingNodeExecutable');
    } catch (cause) {
      throw new Error('NodeJavaScriptSyntaxCheckUnavailable', { cause });
    }
  }
  return nodeExecutable;
}

/** Parse generated ESM only: no execution, import resolution or project type checking. */
export function checkJavaScriptModule(source) {
  if (typeof source !== 'string') throw new TypeError('InvalidJavaScriptSource');
  const executable = resolveNode();
  execFileSync(executable, ['--check', '--input-type=module'], {
    input: source,
    stdio: 'pipe',
    env: { ...process.env, NODE_OPTIONS: '' },
  });
  return executable;
}

const parseBatch = String.raw`
  import { readFileSync } from 'node:fs';
  import { SourceTextModule } from 'node:vm';
  for (const [identifier, source] of JSON.parse(readFileSync(0, 'utf8'))) {
    try {
      new SourceTextModule(source, { identifier });
    } catch (error) {
      process.stderr.write(identifier + ': ' + error.message + '\n');
      process.exitCode = 1;
      break;
    }
  }
`;

/** Batch independent ESM parses without evaluating modules or resolving imports. */
export function checkJavaScriptModules(modules) {
  const limit = 16 * 1024 * 1024;
  const executable = resolveNode();
  let values = [],
    bytes = 0;
  const flush = () => {
    if (!values.length) return;
    // An input file avoids synchronous child-process pipe stalls on macOS.
    const directory = mkdtempSync(join(tmpdir(), 'hwpjs-syntax-'));
    try {
      const batch = join(directory, 'modules.json');
      writeFileSync(batch, '[' + values.join(',') + ']');
      const input = openSync(batch, 'r');
      try {
        execFileSync(
          executable,
          ['--experimental-vm-modules', '--input-type=module', '--eval', parseBatch],
          { stdio: [input, 'pipe', 'pipe'], env: { ...process.env, NODE_OPTIONS: '' } },
        );
      } finally {
        closeSync(input);
      }
    } finally {
      rmSync(directory, { recursive: true });
    }
    values = [];
    bytes = 0;
  };
  for (const [identifier, source] of modules) {
    if (typeof identifier !== 'string' || typeof source !== 'string')
      throw new TypeError('InvalidJavaScriptSource');
    const value = JSON.stringify([identifier, source]);
    const size = Buffer.byteLength(value) + 1;
    if (bytes + size > limit) flush();
    values.push(value);
    bytes += size;
  }
  flush();
}
