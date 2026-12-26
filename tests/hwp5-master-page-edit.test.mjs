import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const NUMBER = '\ufffc';
const fixture = (name) =>
  new Uint8Array(
    readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url)),
  );

async function open(bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  const send = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined, `${message.kind}: ${reply.error}`);
    return reply;
  };
  await send({ kind: 'load', format: 'hwp5', bytes });
  let { content } = await send({ kind: 'enable' });
  const ask = (masterPage) =>
    runtime.request({
      kind: 'insert-control',
      request: {
        reference: content.paragraphs[0].currentReference,
        start: 0,
        kind: 'master-page',
        masterPage,
      },
    });
  return {
    send,
    ask,
    content: () => content,
    async change(masterPage) {
      const reply = await ask(masterPage);
      assert.equal(reply.error, undefined);
      ({ content } = reply);
    },
    async travel(kind) {
      ({ content } = await send({ kind }));
    },
    pages: async () => (await send({ kind: 'document-properties' })).masterPages[0],
    save: async () => new Uint8Array((await send({ kind: 'save', allowStaleLayout: true })).bytes),
  };
}
const words = ({ paragraphs }) => paragraphs.map((row) => row.text);

test('HWP 바탕쪽을 만들고 고치고 지우며, 다시 열어도 같다', async () => {
  const document = await open(fixture('noori.hwp'));
  const before = words(document.content());
  assert.deepEqual(await document.pages(), []);
  assert.equal(document.content().masterPageStamp, 0);
  const lines = [`책 이름 <1> ${NUMBER}`, ''];
  await document.change({ pages: 'odd', lines, alignment: 'right', position: 'bottom' });
  const [made] = await document.pages();
  assert.deepEqual(
    [made.pages, made.lines, made.alignment, made.position],
    ['odd', lines, 'right', 'bottom'],
  );
  const stamp = document.content().masterPageStamp;
  assert.notEqual(stamp, 0);

  const again = await open(await document.save());
  assert.deepEqual(await again.pages(), [made]);

  // The list of the even pages comes before that of the odd ones.
  await document.change({ pages: 'even', lines: ['짝수 쪽'] });
  assert.deepEqual(
    (await document.pages()).map((page) => page.pages),
    ['even', 'odd'],
  );
  const [{ index }] = (await document.pages())[0].texts;
  await document.change({ pages: 'even', texts: [{ index, text: '고친 글 & 뜻' }] });
  assert.deepEqual((await document.pages())[0].lines, ['고친 글 & 뜻']);
  assert.deepEqual((await document.pages())[1], made);
  await document.travel('undo');
  assert.deepEqual((await document.pages())[0].lines, ['짝수 쪽']);
  await document.travel('undo');
  assert.equal(document.content().masterPageStamp, stamp);
  await document.change({ pages: 'odd', remove: true });
  assert.deepEqual(await document.pages(), []);
  assert.equal(document.content().masterPageStamp, 0);
  assert.deepEqual(words(document.content()), before);
  assert.equal((await document.ask({ pages: 'odd', remove: true })).error, 'MissingMasterPage');
  await document.travel('undo');
  assert.deepEqual(await document.pages(), [made]);
});

test('글과 표를 고친 뒤에 바탕쪽을 넣어도 고친 것이 남는다', async () => {
  const document = await open(fixture('noori.hwp'));
  const own = document
    .content()
    .paragraphs.findLast((row) => row.editable && /^[^\ufffc]{6,}$/.test(row.text));
  const at = { section: own.section, paragraph: own.paragraph };
  await document.send({ kind: 'splice', ...at, startUnit: 0, endUnit: 0, text: '고친 글 ' });
  await document.travel('undo');
  await document.travel('redo');
  await document.change({ pages: 'both', lines: ['바탕'], alignment: 'center' });
  assert.ok(words(document.content()).some((text) => text.startsWith('고친 글 ')));
  const again = await open(await document.save());
  assert.ok(words(again.content()).some((text) => text.startsWith('고친 글 ')));
  assert.equal((await again.pages())[0].alignment, 'center');
});

test('원래 있던 HWP 바탕쪽은 글만 바꾸거나 지울 수 있다', async () => {
  const document = await open(fixture('table-bug.hwp'));
  const [page] = await document.pages();
  assert.equal(page.pages, 'both');
  await document.change({ pages: 'both', remove: true });
  assert.deepEqual(await document.pages(), []);
  const again = await open(await document.save());
  assert.deepEqual(await again.pages(), []);
});

test('화면은 HWP에 새로 넣은 바탕쪽을 종이의 여백에 그린다', async () => {
  const document = await open(fixture('noori.hwp'));
  await document.change({
    pages: 'both',
    lines: [`- ${NUMBER} -`],
    alignment: 'center',
    position: 'bottom',
  });
  const { pages } = await document.send({ kind: 'master-pages' });
  const { key } = pages.masters[0];
  const { scene } = await document.send({ kind: 'master-page-content', key, number: 7, total: 9 });
  assert.ok(scene.paragraphs.some((row) => row.text === '- 7 -'));
});
