import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
async function readNotes(name) {
  const runtime = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(new URL('fixtures/' + name + '.hwp', root));
    const { content } = await runtime.request({ kind: 'load', format: 'hwp5', bytes });
    return content;
  } finally {
    await runtime.dispose();
  }
}

function layout(content, maxRows = 20000) {
  return layoutHwp5PageContent(content, (text) => 7 * text.length, maxRows, {
    documentOutput: true,
  });
}

for (const name of ['hwp5-continued-note-numbering', 'hwp5-note-number-characters']) {
  test(
    name + ' keeps local footnotes and gathers original endnote identities on the last page',
    async () => {
      const content = await readNotes(name);
      const page = layout(content);
      assert.equal(page.state, 'paginated', page.error);
      assert.equal(page.limited, false);
      assert.deepEqual(
        page.pages.map((p) => p.section),
        [0, 1, 2, 3],
      );
      const end = page.rows.filter((r) => r.noteKind === 'endnote');
      assert.deepEqual(
        end.map((r) => [r.section, r.paragraph, r.pageOrdinal]),
        Array.from({ length: 8 }, (_, i) => [i >> 1, 4 + (i % 2), 3]),
      );
      assert.equal(page.rows.filter((r) => r.noteSeparator).length, 1);
      const markers = [];
      for (const p of page.pages) {
        const rows = page.rows.filter((r) => r.pageOrdinal === p.ordinal);
        const foot = rows.filter((r) => r.noteKind === 'footnote');
        assert.deepEqual(
          foot.map((r) => [r.section, r.paragraph]),
          [
            [p.section, 1],
            [p.section, 2],
          ],
        );
        assert.deepEqual(
          rows.filter((r) => !r.noteKind && r.kind === 'text').map((r) => r.paragraph),
          [0, 3],
        );
        const rules = page.noteSeparators.filter((s) => s.pageOrdinal === p.ordinal);
        assert.equal(rules.length, p.ordinal === 3 ? 2 : 1);
        assert.ok(rules.at(-1).y < foot[0].y);
        if (p.ordinal === 3) {
          assert.ok(rules[0].y > end[0].y - 15 && rules[0].y < end[0].y);
          assert.ok(end.at(-1).y + end.at(-1).height < rules[1].y);
        }
        for (const [i, row] of rows.entries()) {
          assert.deepEqual(row.referenceBoxes.paper, p.paper);
          if (i) assert.ok(rows[i - 1].y + rows[i - 1].height <= row.y + 1e-8);
          if (row.noteKind !== 'endnote') continue;
          const source = content.hwp5Notes.find(
            (n) => n.section === row.section && n.controlNode === row.noteNode,
          );
          assert.equal(row.listNode, source.listNode);
          const note = content.paragraphs.find(
            (x) => x.section === row.section && x.paragraph === row.paragraph,
          );
          const host = content.paragraphs.find(
            (x) => x.section === row.section && x.paragraph === source.hostParagraph,
          );
          const marker = host.automaticNumbers.find((n) => n.unit === source.anchorUnit);
          assert.deepEqual(marker.source, note.automaticNumbers[0].source);
          markers.push(marker.source.values.num);
        }
      }
      assert.deepEqual(markers, [1, 2, 3, 4, 5, 6, 1, 2]);
    },
  );
}

test('document-end flow refuses different widths, policy drift, ambiguous sources and overflow', async () => {
  const content = await readNotes('hwp5-continued-note-numbering');
  for (const change of [
    (c) => {
      c.pageSources[1].width += 100;
    },
    (c) => {
      c.hwp5NotePolicies[1].placement = 'END_OF_SECTION';
    },
    (c) => {
      c.hwp5NotePolicies[3].belowLine += 1;
    },
    (c) => {
      c.hwp5NotePolicies[6].beneathText = true;
    },
    (c) => {
      c.hwp5Notes[2].listNode++;
    },
    (c) => {
      c.hwp5Notes.pop();
    },
    (c) => {
      c.paragraphs[3].automaticNumbers.shift();
    },
    (c) => {
      c.paragraphs[4].automaticNumbers[0].numberNode++;
    },
  ]) {
    const copy = structuredClone(content);
    change(copy);
    const result = layout(copy);
    assert.equal(result.state, 'unavailable', String(change));
  }
  const short = structuredClone(content);
  short.pageSources[3].height = 38000;
  assert.equal(layout(short).error, 'DocumentEndnoteAreaOverflow');
  assert.equal(layout(content, 15).state, 'unavailable');
});

test('single-section notes retain the original body and both separators', async () => {
  const page = layout(await readNotes('footnote-endnote'));
  assert.equal(page.state, 'paginated');
  assert.equal(page.pages.length, 1);
  assert.equal(page.noteSeparators.length, 2);
  assert.deepEqual(
    page.rows.filter((r) => r.kind === 'text').map((r) => r.paragraph),
    [0, 3, 4, 5, 1, 2],
  );
});
