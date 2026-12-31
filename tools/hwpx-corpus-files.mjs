// Corpus scope includes tracked demos as well as test fixture directories.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function selectHwpxFiles(listing) {
  const paths = listing.split('\0').filter((path) => path.endsWith('.hwpx'));
  if (!paths.length) throw new Error('EmptyFixtureInventory');
  if (new Set(paths).size !== paths.length) throw new Error('DuplicateFixturePath');
  return paths;
}

export function trackedHwpxFiles() {
  return selectHwpxFiles(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }));
}

// These authored inputs exercise parts of the parser. They lack metadata
// required for the editor. A full file at the same path must not be exempt.
export function portableHwpxDiagnostics() {
  const codes = new Map([
    ['background.hwpx', 'MissingStyleAttribute'],
    ['chart.hwpx', 'MissingReferenceList'],
    ['runless.hwpx', 'MissingParagraphShapeReference'],
  ]);
  const pins = JSON.parse(
    readFileSync('tools/testing/portable_five/expected-sha256.json', 'utf8'),
  ).generatedFiles;
  const prefix = 'src/testing/fixtures/portable-five/';
  const seen = new Set();
  return {
    check(path, bytes) {
      if (!path.startsWith(prefix)) return;
      const name = path.slice(prefix.length);
      if (!codes.has(name)) return;
      const digest = createHash('sha256').update(bytes).digest('hex');
      if (pins.find((entry) => entry.path === name)?.sha256 !== digest)
        throw new Error('UnexpectedPortableFixtureBytes ' + path);
      seen.add(name);
      return codes.get(name);
    },
    count() {
      if (seen.size !== codes.size) throw new Error('IncompletePortableFixtureInventory');
      return seen.size;
    },
  };
}
