import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';

test(
  'actual picture reservation remeasures fragment alignment without propagating carrier warnings',
  { skip: !process.env.HWPJS_TEST_WASM },
  async (t) => {
    const previousSelf = globalThis.self,
      previousFetch = globalThis.fetch,
      replies = [];
    const wasm = readFileSync(process.env.HWPJS_TEST_WASM);
    globalThis.self = { postMessage: (reply) => replies.push(reply) };
    globalThis.fetch = async () => new Response(wasm);
    t.after(() => {
      globalThis.self = previousSelf;
      globalThis.fetch = previousFetch;
    });
    await import('../../web/preview/reader-worker.mjs?fragment-alignment=' + Date.now());
    try {
      await self.onmessage({
        data: {
          kind: 'load',
          format: 'hwpx',
          bytes: readFileSync('reference/rhwp/samples/issue5543_carried_anchor_ladder.hwpx'),
        },
      });
      const reply = replies.shift();
      assert.equal(reply.error, undefined);
      const content = reply.content,
        before = JSON.stringify(content),
        style = createTextStyle(content, '16px sans-serif');
      const layout = layoutPageContent(content, (text, p, unit, kind) => ({
        width: text.length * 8,
        height: style.fontHeight(p, unit, kind),
      }));
      assert.equal(layout.state, 'paginated', layout.error);
      assert.equal(layout.pages.length, 4);
      const unsupported = layout.rows.filter((row) => row.alignmentUnavailable);
      // The floating mark isn't a tab. It stays on the first line and
      // contributes no letter to the space distribution.
      assert.equal(unsupported.length, 0);
      const fragments = layout.rows.filter(
        (row) => row.section === 0 && row.paragraph === 30 && row.kind === 'text',
      );
      const paragraph = content.paragraphs.find((p) => p.section === 0 && p.paragraph === 30);
      assert.equal(fragments.map((r) => r.text).join(''), paragraph.text);
      assert.deepEqual(
        fragments.map((r) => [r.startUnit, r.endUnit]),
        [
          [0, 56],
          [56, 111],
          [111, 146],
        ],
      );
      assert.equal(fragments[0].text[0], '\ufffc');
      assert.ok(fragments.slice(1).every((row) => !/[\t\ufffc]/u.test(row.text)));
      const middle = fragments[1];
      assert.ok(Math.abs(middle.boundaries.at(-1).x - middle.width) < 1e-8);
      assert.deepEqual(
        layout.flowPictures.map((p) => [p.section, p.paragraph, p.pictureNode, p.pageOrdinal]),
        [[0, 30, 350, fragments[0].pageOrdinal]],
      );
      assert.equal(JSON.stringify(content), before);
      t.diagnostic(
        JSON.stringify({
          pages: layout.pages.length,
          rows: layout.rows.length,
          unsupported: unsupported.length,
        }),
      );
    } finally {
      await self.onmessage({ data: { kind: 'load', format: 'close-audit', bytes: [] } });
    }
  },
);
