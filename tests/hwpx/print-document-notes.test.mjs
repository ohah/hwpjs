import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
async function readNotes(name, format = 'hwp5') {
  const runtime = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(
      new URL('fixtures/' + name + (format === 'hwp5' ? '.hwp' : '.hwpx'), root),
    );
    const { content } = await runtime.request({ kind: 'load', format, bytes });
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
        [0, 1, 2, 3, 3],
      );
      const end = page.rows.filter((r) => r.noteKind === 'endnote');
      assert.deepEqual(
        end.map((r) => [r.section, r.paragraph, r.pageOrdinal]),
        Array.from({ length: 8 }, (_, i) => [i >> 1, 4 + (i % 2), 4]),
      );
      assert.equal(page.rows.filter((r) => r.noteSeparator).length, 1);
      const markers = [];
      for (const p of page.pages) {
        const rows = page.rows.filter((r) => r.pageOrdinal === p.ordinal);
        const foot = rows.filter((r) => r.noteKind === 'footnote');
        const rules = page.noteSeparators.filter((s) => s.pageOrdinal === p.ordinal);
        assert.equal(rules.length, 1);
        const body = rows.filter((r) => !r.noteKind && r.kind === 'text');
        if (p.ordinal === 4) {
          assert.equal(foot.length, 0);
          assert.equal(body.length, 0);
          assert.ok(rules[0].y > end[0].y - 15 && rules[0].y < end[0].y);
          assert.ok(end.at(-1).y + end.at(-1).height <= p.page.y + p.page.height);
        } else {
          assert.deepEqual(
            foot.map((r) => [r.section, r.paragraph]),
            [
              [p.section, 1],
              [p.section, 2],
            ],
          );
          assert.deepEqual(
            body.map((r) => r.paragraph),
            [0, 3],
          );
          assert.ok(rules[0].y < foot[0].y);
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

for (const format of ['hwp5', 'hwpx']) {
  test(format + ' reserves the foot of the last body page before starting endnotes', async () => {
    const content = await readNotes('footnote-endnote', format);
    const current = () =>
      format === 'hwp5' ? layout(content) : layoutPageContent(content, (t) => t.length * 7);
    const assertPages = (body, foot, end) => {
      const page = current();
      assert.equal(page.state, 'paginated', page.error);
      assert.equal(page.pages.length, 2);
      assert.equal(page.limited, false);
      const text = page.rows.filter((r) => r.kind === 'text');
      for (const [kind, expected] of [
        ['footnote', foot],
        ['endnote', end],
        [undefined, body],
      ]) {
        assert.deepEqual(
          text.filter((r) => r.noteKind === kind).map((r) => r.pageOrdinal),
          expected,
        );
      }
      assert.deepEqual(page.noteSeparators.map((s) => s.pageOrdinal).sort(), [0, 1]);
      assert.equal(new Set(text.map((r) => r.paragraph)).size, 6);
      for (const row of text)
        assert.deepEqual(row.referenceBoxes.paper, page.pages[row.pageOrdinal].paper);
    };
    assertPages([0, 0], [0, 0], [1, 1]);
    // After the last body line moves, its page has no footnotes and can hold the endnotes.
    const last = (content.currentParagraphFlows ?? content.paragraphFlows)
      .filter((f) => f.host === 'body')
      .at(-1);
    last.page_break = true;
    assertPages([0, 1], [0, 0], [1, 1]);
    last.page_break = false;
    assertPages([0, 0], [0, 0], [1, 1]);
  });
}
