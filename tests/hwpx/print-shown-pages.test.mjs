import test from 'node:test';
import { EditorState } from '@hwpjs/core';
import assert from 'node:assert/strict';
import { capturePrintPages } from '../../web/preview/host-print.mjs';

const setting = {
  section_ordinal: 0,
  width: 59528,
  height: 84188,
  orientation: 'widely',
  gutter_type: 'left_only',
  duplicate_margins: 0,
  margin: {
    left: 8504,
    right: 8504,
    top: 5668,
    bottom: 4252,
    gutter: 0,
    header: 4252,
    footer: 4252,
  },
};
const text = (count) => ({
  format: 'hwpx',
  totalParagraphs: count,
  limited: false,
  paragraphs: Array.from({ length: count }, (_, paragraph) => ({
    section: 0,
    paragraph,
    text: `줄 ${paragraph}`,
  })),
  paragraphFlows: Array.from({ length: count }, (_, paragraph) => ({
    section: 0,
    paragraph,
    top_level: true,
    single_column: true,
    host: 'body',
    page_break: false,
    column_break: false,
  })),
  pageSettings: [setting],
});

function host(t, onPage) {
  const calls = [];
  const context = (canvas) =>
    new Proxy(
      { canvas },
      {
        get(target, key) {
          if (key in target) return target[key];
          if (key === 'measureText')
            return (value) => ({
              width: value.length * 8,
              actualBoundingBoxAscent: 10,
              actualBoundingBoxDescent: 2,
              fontBoundingBoxAscent: 10,
              fontBoundingBoxDescent: 2,
            });
          if (key === 'isContextLost') return () => false;
          return (...args) => {
            calls.push([canvas.kind, key, ...args]);
          };
        },
      },
    );
  const element = () => {
    const canvas = { kind: 'screen', width: 1, height: 1, dataset: {}, style: {} };
    canvas.ownerDocument = document;
    canvas.addEventListener = () => {};
    canvas.removeEventListener = () => {};
    canvas.getContext = () => (canvas.context ??= context(canvas));
    return canvas;
  };
  class OffscreenCanvas {
    constructor(width, height) {
      Object.assign(this, { kind: 'paper', width, height });
    }
    getContext(kind, options) {
      if (!this.context) calls.push([this.kind, 'getContext', kind, options]);
      return (this.context ??= context(this));
    }
    async convertToBlob({ type }) {
      onPage?.();
      return new Blob([`${this.width}x${this.height}`], { type });
    }
  }
  const realm = {
    OffscreenCanvas,
    EventTarget,
    Event,
    Blob,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  };
  const document = {
    defaultView: realm,
    dir: '',
    documentElement: { lang: 'ko' },
    fonts: { ready: Promise.resolve(), status: 'loaded' },
    createElement: element,
  };
  t.after(() => calls.splice(0));
  return { document, calls };
}
const editor = (content) => ({
  captureDocumentOutput: async () => ({
    isCurrent: () => true,
    confirmCurrent: async () => {},
    state: { token: 'now', content },
  }),
  registerStateListener: () => () => {},
  readResource: async () => ({ error: 'Unused' }),
});

test('a document with an object no print check covers is printed as the screen shows it', async (t) => {
  const { document, calls } = host(t);
  const content = { ...text(150), curves: [{}] };
  const job = await capturePrintPages(editor(content), document, { scale: 2, encoding: 'jpeg' });
  assert.equal(job.asShown, true);
  assert.equal(job.undrawnObjects, 0);
  assert.equal(job.scale, 2);
  assert.ok(job.pages.length > 1);
  assert.deepEqual(
    job.pages.map((page) => [page.ordinal, page.pixelWidth, page.pixelHeight, page.jpeg.type]),
    job.pages.map((_, index) => [index, 1588, 2246, 'image/jpeg']),
  );
  // The sheet fills the rounded pixel dimensions, just as on the verified path.
  const [page] = job.pages;
  const transforms = calls.filter(([kind, name]) => kind === 'screen' && name === 'setTransform');
  assert.deepEqual(transforms.at(-1).slice(2), [
    page.pixelWidth / page.widthCssPx,
    0,
    0,
    page.pixelHeight / page.heightCssPx,
    0,
    0,
  ]);
  // Every line is painted once, on white paper and without the gray around the sheets.
  const lines = calls.filter(([, name, value]) => name === 'fillText' && value === '줄');
  assert.equal(lines.length, 150);
  assert.equal(
    calls.filter(([kind, name]) => kind === 'paper' && name === 'drawImage').length,
    job.pages.length,
  );
  assert.ok(!calls.some(([, name]) => name === 'strokeRect'));
});

test('직접 인쇄하는 글자는 화면과 같은 알파 채널을 쓰고 매 쪽의 끝 픽셀까지 흰 종이에 그린다', async (t) => {
  const { document, calls } = host(t);
  const target = editor(text(150));
  target.readResource = async ({ kind }) =>
    kind === 'master-pages' ? { pages: { masters: [] } } : { error: 'Unused' };
  const job = await capturePrintPages(target, document, { scale: 2, encoding: 'jpeg' });
  assert.ok(!job.asShown);
  assert.ok(job.pages.length > 1);
  const paper = calls.filter(([kind]) => kind === 'paper');
  assert.deepEqual(paper[0], ['paper', 'getContext', '2d', { alpha: true }]);
  const sheets = paper.filter(
    ([, name, x, y, w, h]) => name === 'fillRect' && x === 0 && y === 0 && w === 1588 && h === 2246,
  );
  assert.equal(sheets.length, job.pages.length);
  assert.ok(paper.indexOf(sheets[0]) < paper.findIndex(([, name]) => name === 'setTransform'));
});

test('a document without pages keeps its first reason', async (t) => {
  const { document } = host(t);
  const content = { ...text(2), curves: [{}], pageSettings: [] };
  await assert.rejects(
    capturePrintPages(editor(content), document, { scale: 1 }),
    /IncompletePrintLayout/,
  );
});

function printSource(isCurrent = () => true) {
  const state = new EditorState({
    editorId: 'print',
    documentId: 'sheet',
    generation: 1,
    operationRevision: 0,
    viewRevision: 0,
    stateVersion: 0,
    status: 'ready',
    content: { ...text(150), curves: [{}] },
  });
  return {
    ...editor(state.content),
    captureDocumentOutput: async () => ({ state, isCurrent, confirmCurrent: async () => {} }),
  };
}

test('shown sheets from a captured EditorState paint each paragraph once in order', async (t) => {
  const { document, calls } = host(t);
  const job = await capturePrintPages(printSource(), document, { scale: 1, encoding: 'jpeg' });
  assert.equal(job.asShown, true);
  assert.ok(job.pages.length > 1);
  const painted = calls
    .filter(([, name]) => name === 'fillText')
    .map(([, , value]) => value)
    .join('')
    .replaceAll(' ', '');
  assert.equal(
    painted,
    text(150)
      .paragraphs.map((p) => p.text.replace(' ', ''))
      .join(''),
  );
});

test('an editor change during the first sheet cancels the rest of the print job', async (t) => {
  let pages = 0;
  const { document } = host(t, () => pages++);
  await assert.rejects(
    capturePrintPages(
      printSource(() => pages === 0),
      document,
      { scale: 1, encoding: 'jpeg' },
    ),
    /StalePrintDocument/,
  );
  assert.equal(pages, 1);
});

test('HWPX 쪽 번호는 두 인쇄 경로에서 같은 꼬리말 위치에 그린다', async (t) => {
  const yOf = async (applicationMajor, asShown) => {
    const { document, calls } = host(t);
    const content = text(1);
    content.paragraphFlows[0].source_node = 10;
    content.hwpxPageNumberSource = {
      version: 1,
      applicationMajor,
      initialPage: 1,
      charShapeId: null,
      sections: [
        {
          section: 0,
          startPage: 0,
          parity: 'BOTH',
          hideFirst: false,
          controls: [],
          position: { sourceNode: 10, position: 'BOTTOM_CENTER', format: 'DIGIT', sideChar: '-' },
        },
      ],
    };
    if (asShown) content.curves = [{}];
    const target = editor(content);
    target.readResource = async ({ kind }) =>
      kind === 'master-pages' ? { pages: { masters: [] } } : { error: 'Unused' };
    const job = await capturePrintPages(target, document, { scale: 1, encoding: 'jpeg' });
    assert.equal(Boolean(job.asShown), asShown);
    const dashes = calls.filter(([, name, value]) => name === 'fillText' && value === '-');
    // The screen renderer can paint several frames while the sheet settles.
    const pair = dashes.slice(-2);
    assert.equal(pair.length, 2);
    assert.ok(Number.isFinite(pair[0][4]));
    assert.equal(pair[0][4], pair[1][4]);
    return pair[0][4];
  };
  const bottom = await yOf(11, false);
  assert.equal(await yOf(12, false), bottom);
  assert.equal(await yOf(12, true), bottom);
});
