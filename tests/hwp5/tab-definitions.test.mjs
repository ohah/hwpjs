import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decodeParagraphShapes } from '../../js/paragraph-shapes-wire.mjs';
import { measureBlockTableHost } from '../../web/preview/block-table-host-flow.mjs';
import { attachHwp5Tabs } from '../../web/preview/hwp5-tab-content.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { nextTextRow } from '../../web/preview/next-text-row.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';

const root = new URL('../../', import.meta.url);
const wasmModule = await WebAssembly.compile(
  await readFile(
    process.env.HWPJS_TEST_WASM ?? new URL('apps/docs/docs/public/editor/hwpjs/hwpjs.wasm', root),
  ),
);
const measure = (text) => ({ width: [...text].length * 9, height: 40 / 3 });

test('소수점 탭 뒤의 두 숫자 사이에 쪽 감추기가 있어도 같은 자리에 맞춘다', () => {
  const hide = { section: 2, paragraph: 7, unit: 3, kind: 'hide', attributes: 32 };
  const p = {
    section: 2,
    paragraph: 7,
    text: '가\t2\ufffc9',
    paragraphShape: { spacingFormat: 'hwp5' },
    tabDefinitionId: 7,
    tabDefinition: {
      id: 7,
      auto_left: '0',
      auto_right: '0',
      items: [{ pos: '15000', kind: 'DECIMAL', leader: 'DASH', unit: null }],
    },
  };
  const row = (fields) => nextTextRow({ ...p, ...fields }, 0, 180, measure);
  const shown = row({ pageControls: [hide] });
  const plain = row({ text: '가\t29' });
  assert.equal(shown.tabUnavailable, undefined);
  assert.equal(shown.tabPlacements[0].leader, 'DASH');
  assert.deepEqual(shown.tabPlacements, plain.tabPlacements);
  assert.deepEqual(
    shown.boundaries.map((b) => b.x),
    [0, 9, 82, 91, 91, 100],
  );
  assert.equal(shown.text, p.text);
  for (const control of [
    null,
    { section: 1 },
    { paragraph: 1 },
    { unit: 2 },
    { kind: 'unknown' },
  ]) {
    assert.equal(
      row({ pageControls: control ? [{ ...hide, ...control }] : [] }).tabUnavailable,
      'UnsupportedTabFollowingObject',
    );
  }
});

async function open(name, run) {
  const reader = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(
      new URL(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`, root),
    );
    const format = name.endsWith('.hwpx') ? 'hwpx' : 'hwp5';
    const loaded = await reader.request({ kind: 'load', format, bytes });
    assert.ok(loaded.content, loaded.error);
    return await run(loaded.content, reader);
  } finally {
    await reader.dispose();
  }
}

const rows = (content) => {
  const layout =
    content.format === 'hwp5'
      ? layoutHwp5PageContent(content, measure)
      : layoutPageContent(content, measure);
  assert.equal(layout.state, 'paginated', layout.error);
  return layout.rows
    .filter((row) => row.kind === 'text' && /[A-Z]/.test(row.text))
    .map((row) => ({
      text: row.text,
      x: row.boundaries.map((point) => Math.round(point.x * 100) / 100),
      leaders: row.tabPlacements.map((tab) => tab.leader),
    }));
};

test('HWP5 tabs of every kind stand where the same HWPX document puts them', async () => {
  const hwp5 = await open('tabdef.hwp', rows);
  const hwpx = await open('tabdef.hwpx', rows);
  assert.equal(hwp5.length, 7);
  assert.deepEqual(
    hwp5.map(({ x }) => x),
    hwpx.map(({ x }) => x),
  );
  // 문서의 4000·8000·12000은 20·40·60pt다. 왼쪽 탭 뒤의 글은 그 자리에서 시작한다.
  assert.deepEqual(hwp5[0], {
    text: '\tL\tL\tL',
    x: [0, 26.67, 35.67, 53.33, 62.33, 80, 89],
    leaders: ['NONE', 'NONE', 'NONE'],
  });
  assert.ok(hwp5.some(({ leaders }) => leaders.every((name) => name === 'DASH')));
});

test('a typed tab takes the default interval at once, also behind a leading table', async () => {
  await open('borderfill.hwp', async (content, reader) => {
    const plain = content.paragraphs.at(-1);
    assert.equal(plain.text, '');
    assert.deepEqual(plain.tabDefinition.items, []);
    // 새로 친 글이 아직 저장되지 않은 문단.
    const typed = nextTextRow({ ...plain, text: '가\t나' }, 0, 400, measure);
    assert.equal(Math.round(typed.boundaries[2].x * 100) / 100, 53.33);
    const host = measureBlockTableHost(
      { ...plain, text: '\ufffc가\t나' },
      [
        {
          tableIndex: 0,
          table: {
            section: plain.section,
            hostParagraph: plain.paragraph,
            anchorUnit: 0,
            tableNode: 1,
          },
        },
      ],
      400,
      measure,
      10,
    );
    const [row] = host.sequence.filter((entry) => entry.kind === 'text');
    assert.equal(Math.round(row.boundaries[2].x * 100) / 100, 53.33);
    const enabled = await reader.request({ kind: 'enable' });
    assert.equal(enabled.error, undefined);
    const stored = await reader.request({
      kind: 'splice',
      section: plain.section,
      paragraph: plain.paragraph,
      startUnit: 0,
      endUnit: 0,
      text: '가\t나',
    });
    assert.ok(stored.content, stored.error);
    const after = stored.content.paragraphs.find(
      (entry) => entry.section === plain.section && entry.paragraph === plain.paragraph,
    );
    assert.deepEqual(nextTextRow(after, 0, 400, measure).boundaries, typed.boundaries);
  });
});

test('an engine or a document without tab definitions keeps the plain width', () => {
  const content = { paragraphs: [{ paragraphShape: { tabDefinitionId: 0 } }] };
  for (const editor of [null, {}, { tabDefinitions: () => null }]) {
    attachHwp5Tabs(editor, content);
    assert.equal(content.paragraphs[0].tabDefinition, undefined);
  }
  attachHwp5Tabs(
    {
      tabDefinitions() {
        throw new Error('LimitExceeded');
      },
    },
    content,
  );
  assert.equal(content.paragraphs[0].tabDefinition, undefined);
  // 확인하지 못한 종류와 채움은 이름을 지어내지 않는다.
  attachHwp5Tabs(
    {
      tabDefinitions: () => [
        { id: 0, attributes: 2, items: [{ position: 100, kind: 9, fill: 5 }] },
      ],
    },
    content,
  );
  assert.deepEqual(content.paragraphs[0].tabDefinition, {
    id: 0,
    auto_left: '0',
    auto_right: '1',
    items: [{ pos: '100', kind: 'UNKNOWN_9', leader: 'UNKNOWN_5', unit: null }],
  });
});

test('HPS6 adds the tab row to the paragraph shape and rejects an impossible one', () => {
  const bytes = new Uint8Array(108);
  bytes.set(new TextEncoder().encode('HPS6'));
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 1, true);
  view.setUint32(8 + 92, 1, true);
  view.setUint32(8 + 96, 7, true);
  const [shape] = decodeParagraphShapes(bytes);
  assert.equal(shape.page_break_before, true);
  assert.equal(shape.tabDefinitionId, 7);
  view.setUint32(8 + 96, 0x10000, true);
  assert.throws(() => decodeParagraphShapes(bytes), /InvalidParagraphShapes/);
});
