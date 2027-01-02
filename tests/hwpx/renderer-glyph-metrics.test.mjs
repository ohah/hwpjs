import test from 'node:test';
import assert from 'node:assert/strict';
import { createRendererGlyphMetrics } from '../../web/preview/renderer-glyph-metrics.mjs';
import {
  createProjectionCanvasMetrics,
  PROJECTION_CANVAS_CONTEXT_FIELDS,
} from '../../web/preview/projection-measure-memo.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { layoutContent } from '../../web/preview/layout.mjs';
import { createRenderer } from '../../web/preview/renderer.mjs';
import { recordPageText } from '../../web/preview/page-text-layer.mjs';
import { displayHwpxContent } from '../../web/preview/hwpx-content.mjs';
import { withDraftText } from '../../web/preview/draft-content.mjs';

function context() {
  let font = '16px serif';
  const stack = [];
  const ctx = {
    calls: 0,
    epoch: 0,
    last: null,
    direction: 'ltr',
    fontKerning: 'auto',
    fontStretch: 'normal',
    fontVariantCaps: 'normal',
    letterSpacing: '0px',
    wordSpacing: '0px',
    textRendering: 'auto',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lang: 'ko',
    get font() {
      return font;
    },
    set font(value) {
      font = value.replace(/(\d+(?:\.\d+)?)pt/, (_, n) => `${(Number(n) * 4) / 3}px`);
    },
    measureText(text) {
      this.calls++;
      const size = Number(/([\d.]+)px/.exec(font)?.[1] ?? 16);
      return (this.last = {
        width: ([...text].length * size) / 2 + this.epoch,
        actualBoundingBoxAscent: size * 0.7,
        actualBoundingBoxDescent: size * 0.2,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: ([...text].length * size) / 2,
      });
    },
    save() {
      stack.push(font);
    },
    restore() {
      font = stack.pop();
    },
  };
  return ctx;
}
const fixture = () => ({
  format: 'hwp5',
  limited: false,
  paragraphs: [
    {
      section: 0,
      paragraph: 0,
      text: 'A한B字C가D\tXX\n줄넘김ABC ABC',
      characterRanges: [
        { start: 0, end: 4, charShapeId: 0 },
        { start: 4, end: 26, charShapeId: 1 },
      ],
    },
  ],
  characterShapes: [
    { id: 0, height: 1000, bold: false, italic: false },
    { id: 1, height: 1800, bold: true, italic: true },
  ],
  characterEffects: [
    { id: 0, superscript: false, subscript: false },
    { id: 1, superscript: true, subscript: false },
  ],
  characterFontMetrics: [
    {
      id: 1,
      values: {
        ratio: [150, 100, 100, 100, 100, 100, 100],
        spacing: [20, 0, 0, 0, 0, 0, 0],
        relativeSize: [80, 100, 100, 100, 100, 100, 100],
      },
    },
  ],
});
function measure(content, ctx, store, epoch = 0, environment = []) {
  return createPreviewTextMeasure(
    ctx,
    createTextStyle(content, '16px serif', { projectionMemo: true }),
    {
      projectionMemo: true,
      stableContext: true,
      ...(store ? { rawCanvasMetrics: store.begin(epoch, environment) } : {}),
    },
  );
}

test('동일 입력의 새 프로젝션 전체 레이아웃은 같고 원시 호출만 줄어든다', () => {
  const a = context(),
    b = context(),
    store = createRendererGlyphMetrics(b),
    c = fixture();
  const before = structuredClone(c);
  const counts = [];
  for (const width of [50, 120, 300, 50]) {
    const old = layoutContent(c, width, measure(c, a));
    const next = layoutContent(c, width, measure(c, b, store));
    assert.deepEqual(next, old);
    counts.push({ baseline: a.calls, candidate: b.calls });
  }
  assert(b.calls < a.calls);
  assert.equal(counts[3].candidate, counts[1].candidate);
  assert.deepEqual(c, before);
  console.log(JSON.stringify({ kind: '원시 측정 호출', counts }));
});

test('변경된 스타일·단위·객체는 원시 키를 공유해도 레이아웃에서 재계산한다', () => {
  const ctx = context(),
    store = createRendererGlyphMetrics(ctx),
    c = fixture(),
    p = c.paragraphs[0];
  measure(c, ctx, store)('A', p, 0, 'text');
  const next = structuredClone(c);
  next.characterFontMetrics[0].values.ratio[0] = 90;
  next.characterFontMetrics[0].values.spacing[0] = 40;
  next.paragraphs[0].text += '추가';
  assert.deepEqual(
    layoutContent(next, 80, measure(next, ctx, store)),
    layoutContent(next, 80, measure(next, context())),
  );
  const font = Object.assign(() => '12px serif', {
    fontHeight: () => 10,
    horizontalScale: () => 1,
  });
  const atom = { section: 0, paragraph: 0, text: '\ufffc' };
  for (const width of [10, 77]) {
    const m = createPreviewTextMeasure(ctx, font, {
      projectionMemo: true,
      stableContext: true,
      rawCanvasMetrics: store.begin(0),
      pictures: new Map([['0:0:0', { width, height: 20 }]]),
    });
    assert.deepEqual(m('\ufffc', atom, 0, 'text'), { width, height: 20, spacingBasisHeight: 10 });
  }
});

test('기본·외부 가변 컨텍스트 경로는 이전 프로젝션 측정을 재사용하지 않는다', () => {
  const ctx = context(),
    c = fixture(),
    p = c.paragraphs[0];
  const first = measure(c, ctx)('A', p, 0, 'text');
  ctx.epoch = 7;
  const second = measure(c, ctx)('A', p, 0, 'text');
  assert.equal(second.width, first.width + 7);
  let used = 0;
  const ignored = {
    measureText() {
      used++;
      throw Error('호출되면 안 됨');
    },
  };
  const memo = createProjectionCanvasMetrics(ctx, undefined, { rawCanvasMetrics: ignored });
  memo.measureText('Z');
  assert.equal(used, 0);
});

test('실제 정규화된 font와 모든 context 필드를 엄격히 구분한다', () => {
  const ctx = context(),
    store = createRendererGlyphMetrics(ctx);
  let lease = store.begin(0);
  ctx.font = '12pt serif';
  lease.measureText('A');
  ctx.font = '16px serif';
  lease = store.begin(0);
  lease.measureText('A');
  assert.equal(ctx.calls, 1);
  for (const field of PROJECTION_CANVAS_CONTEXT_FIELDS) {
    ctx[field] += '-변경';
    store.begin(0).measureText('A');
  }
  assert.equal(ctx.calls, 1 + PROJECTION_CANVAS_CONTEXT_FIELDS.length);
  delete ctx.lang;
  store.begin(0).measureText('A');
  const n = ctx.calls;
  ctx.lang = '';
  store.begin(0).measureText('A');
  assert.equal(ctx.calls, n + 1);
  ctx.lang = null;
  store.begin(0).measureText('A');
  store.begin(0).measureText('A');
  assert.equal(ctx.calls, n + 3);
});

test('측정 세대·문서 환경·메서드 변경과 이전 임대는 독립이다', () => {
  const ctx = context(),
    store = createRendererGlyphMetrics(ctx),
    env = {},
    a = store.begin(0, [env]);
  a.measureText('A');
  store.begin(0, [env]).measureText('A');
  assert.equal(ctx.calls, 1);
  store.begin(1, [env]).measureText('A');
  assert.equal(ctx.calls, 2);
  store.begin(1, [{}]).measureText('A');
  assert.equal(ctx.calls, 3);
  a.measureText('A');
  assert.equal(ctx.calls, 4);
  const fn = ctx.measureText;
  ctx.measureText = function (text) {
    return fn.call(this, text);
  };
  store.begin(1, [env]).measureText('A');
  assert.equal(ctx.calls, 5);
  store.clear();
  assert.equal(store.size, 0);
  store.begin(1, [env]).measureText('A');
  assert.equal(ctx.calls, 6);
  store.close();
  assert.equal(store.size, 0);
  assert.equal(store.begin(1), undefined);
});

test('raw TextMetrics 반환값 오염은 저장된 숫자 사본으로 전파되지 않는다', () => {
  const ctx = context(),
    store = createRendererGlyphMetrics(ctx),
    lease = store.begin(0);
  const value = lease.measureText('A');
  const expected = value.width;
  ctx.last.width = 999;
  assert(Object.isFrozen(value));
  assert.throws(() => {
    value.width = 999;
  }, TypeError);
  assert.equal(lease.measureText('A').width, expected);
  assert.equal(ctx.calls, 1);
});

test('오류·비유한 값·재진입 clear·측정 중 context 변경은 캐시에 넣지 않는다', () => {
  const ctx = context(),
    original = ctx.measureText,
    store = createRendererGlyphMetrics(ctx);
  ctx.measureText = () => {
    throw Error('측정 실패');
  };
  assert.throws(() => store.begin(0).measureText('A'), /측정 실패/);
  assert.equal(store.size, 0);
  for (const value of [{ width: NaN }, { width: -1 }, { width: 1, actualBoundingBoxAscent: NaN }]) {
    ctx.measureText = () => value;
    store.begin(0).measureText('A');
    assert.equal(store.size, 0);
  }
  ctx.measureText = function (text) {
    const v = original.call(this, text);
    store.clear();
    return v;
  };
  store.begin(0).measureText('A');
  assert.equal(store.size, 0);
  ctx.measureText = function (text) {
    const v = original.call(this, text);
    this.direction = 'rtl';
    return v;
  };
  store.begin(0).measureText('A');
  assert.equal(store.size, 0);
  ctx.measureText = original;
  store.begin(0).measureText('A');
  assert.equal(store.size, 1);
});

test('4096개·추정 1MiB 예산과 LRU 퇴출·긴 입력 우회는 상한을 지킨다', () => {
  const ctx = context(),
    store = createRendererGlyphMetrics(ctx, { limit: 2 }),
    lease = store.begin(0);
  for (const t of ['A', 'B', 'A', 'C']) lease.measureText(t);
  assert.equal(store.size, 2);
  const before = ctx.calls;
  lease.measureText('A');
  assert.equal(ctx.calls, before);
  lease.measureText('B');
  assert.equal(ctx.calls, before + 1);
  const bounded = createRendererGlyphMetrics(ctx, { byteLimit: 1024 });
  const m = bounded.begin(0);
  for (let n = 0; n < 100; n++) {
    m.measureText(String(n));
    assert(bounded.estimatedBytes <= 1024);
  }
  const n = ctx.calls;
  m.measureText('장'.repeat(600000));
  m.measureText('장'.repeat(600000));
  assert.equal(ctx.calls, n + 2);
  assert.throws(() => createRendererGlyphMetrics(ctx, { limit: 4097 }), RangeError);
  assert.throws(() => createRendererGlyphMetrics(ctx, { byteLimit: 1048577 }), RangeError);
  const full = createRendererGlyphMetrics(ctx);
  const all = full.begin(0);
  for (let i = 0; i < 5000; i++) all.measureText('glyph' + i);
  assert(full.size <= 4096);
  assert(full.estimatedBytes <= 1048576);
});

function rendererFixture(t, { explicitEpoch = true } = {}) {
  const raw = context(),
    frames = [],
    fonts = new EventTarget(),
    canvas = new EventTarget();
  // 명시 호스트 epoch를 쓰는 선언형 측정 fixture입니다. 가변 closure는 epoch로 통지합니다.
  Object.defineProperty(raw, 'font', { value: '16px serif', writable: true, configurable: true });
  let hostEpoch = Object.freeze({});
  // 그림 그리기의 미사용 메서드만 대역이며 측정 필드와 함수는 실제 fixture 값입니다.
  const ctx = new Proxy(raw, { get: (o, k) => (k in o ? o[k] : () => {}) });
  Object.assign(canvas, {
    ownerDocument: { fonts, documentElement: { lang: 'ko', dir: 'ltr' } },
    getContext: () => ctx,
    style: {},
    dataset: {},
    width: 800,
    height: 600,
  });
  const viewport = {
    clientWidth: 800,
    clientHeight: 600,
    scrollTop: 0,
    scrollLeft: 0,
    addEventListener() {},
    removeEventListener() {},
  };
  const environment = {
    requestFrame: (f) => (frames.push(f), frames.length),
    cancelFrame() {},
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    setInterval: () => 1,
    clearInterval() {},
    devicePixelRatio: () => environment.dpr,
    dpr: 1,
  };
  if (explicitEpoch) environment.geometryMeasurementEpoch = () => hostEpoch;
  let output;
  const renderer = createRenderer(
    canvas,
    viewport,
    { style: {} },
    (l) => {
      output = l;
    },
    environment,
  );
  t.after(() => renderer.close());
  return {
    raw,
    canvas,
    fonts,
    environment,
    renderer,
    viewport,
    frames,
    advanceEpoch() {
      hostEpoch = Object.freeze({});
    },
    get output() {
      return output;
    },
  };
}
const simple = () => ({
  format: 'hwpx',
  limited: false,
  paragraphs: [
    { section: 0, paragraph: 0, text: '반복ABABAB 한글', editable: true, selectable: true },
  ],
});
test('실 renderer 재배치·문서 교체·clear·글꼴 이벤트·환경 변경을 연결한다', (t) => {
  const h = rendererFixture(t),
    doc = {};
  const show = () => h.renderer.show(simple(), { resourceDocument: doc, preserveScroll: true });
  show();
  const first = structuredClone(h.output);
  const n = h.raw.calls;
  show();
  assert.equal(h.raw.calls, n);
  assert.deepEqual(h.output, first);
  for (const name of ['loadingdone', 'loadingerror']) {
    const before = h.raw.calls;
    h.raw.epoch++;
    h.fonts.dispatchEvent(new Event(name));
    assert(h.raw.calls > before);
  }
  let before = h.raw.calls;
  h.environment.dpr = 2;
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.canvas.dispatchEvent(new Event('contextlost'));
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.canvas.dispatchEvent(new Event('contextrestored'));
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.canvas.width++;
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.canvas.height++;
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.viewport.clientWidth += 20;
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.viewport.clientHeight += 20;
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.advanceEpoch();
  h.raw.epoch++;
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.renderer.show(simple(), { resourceDocument: {} });
  assert(h.raw.calls > before);
  h.renderer.clear();
  before = h.raw.calls;
  show();
  assert(h.raw.calls > before);
  const replacement = new EventTarget();
  h.canvas.ownerDocument.fonts = replacement;
  show();
  before = h.raw.calls;
  h.fonts.dispatchEvent(new Event('loadingdone'));
  assert.equal(h.raw.calls, before);
  replacement.dispatchEvent(new Event('loadingdone'));
  assert(h.raw.calls > before);
  h.renderer.close();
  before = h.raw.calls;
  replacement.dispatchEvent(new Event('loadingdone'));
  h.canvas.dispatchEvent(new Event('contextrestored'));
  assert.equal(h.raw.calls, before);
});

test('실 renderer의 외부 가변 closure는 명시 epoch 없으면 프로젝션마다 다시 측정한다', (t) => {
  const h = rendererFixture(t, { explicitEpoch: false }),
    doc = {};
  h.renderer.show(simple(), { resourceDocument: doc });
  const before = h.raw.calls;
  const first = h.renderer.layout();
  h.raw.epoch = 20;
  h.renderer.show(simple(), { resourceDocument: doc });
  assert(h.raw.calls > before);
  assert.notDeepEqual(h.renderer.layout(), first);
});
test('실 renderer는 epoch 오류·descriptor 교체·measureText 교체를 재사용 허가로 바꾸지 않는다', (t) => {
  const h = rendererFixture(t),
    doc = {},
    show = () => h.renderer.show(simple(), { resourceDocument: doc });
  show();
  let before = h.raw.calls;
  const original = h.raw.measureText;
  h.raw.measureText = function (text) {
    return original.call(this, text);
  };
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  h.environment.geometryMeasurementEpoch = () => {
    throw Error('호스트 세대 실패');
  };
  h.raw.epoch++;
  show();
  assert(h.raw.calls > before);
  before = h.raw.calls;
  show();
  assert(h.raw.calls > before);
});

test('문서 identity 없는 renderer 호출은 같은 호스트 epoch여도 기존 수명을 유지한다', (t) => {
  const h = rendererFixture(t);
  h.renderer.show(simple());
  const before = h.raw.calls;
  h.raw.epoch++;
  h.renderer.show(simple());
  assert(h.raw.calls > before);
});
test('측정값 getter 중 clear와 close는 이전 세대에 다시 등록하지 않는다', () => {
  for (const action of ['clear', 'close']) {
    const ctx = context(),
      store = createRendererGlyphMetrics(ctx);
    ctx.measureText = () => ({
      width: 5,
      get actualBoundingBoxAscent() {
        store[action]();
        return 2;
      },
    });
    store.begin(0).measureText('A');
    assert.equal(store.size, 0);
    assert.equal(store.estimatedBytes, 0);
  }
});

test('측정 중 다른 세대 재진입은 이전 결과를 새 세대에 넣지 않는다', () => {
  const ctx = context(),
    store = createRendererGlyphMetrics(ctx),
    original = ctx.measureText;
  ctx.measureText = function (text) {
    const value = original.call(this, text);
    store.begin(1);
    return value;
  };
  store.begin(0).measureText('A');
  assert.equal(store.size, 0);
  ctx.measureText = original;
  store.begin(1).measureText('A');
  assert.equal(store.size, 1);
});

test('Canvas 정규화된 글꼴과 초기화된 측정 상태는 다른 원시 키를 사용한다', () => {
  const ctx = context(),
    store = createRendererGlyphMetrics(ctx);
  ctx.font = '12pt serif';
  const original = store.begin(0).measureText('A');
  // 같은 크기 비트맵 재설정도 글꼴·baseline 등 실제 측정 상태가 바뀌면 그 키를 구분합니다.
  ctx.font = '10px sans-serif';
  ctx.textBaseline = 'top';
  const reset = store.begin(0).measureText('A');
  assert.notEqual(reset.width, original.width);
  ctx.font = '16px serif';
  ctx.textBaseline = 'alphabetic';
  assert.equal(store.begin(0).measureText('A').width, original.width);
  assert.equal(ctx.calls, 2);
});

test('다른 Canvas 컨텍스트의 원시 포트는 재사용하지 않는다', () => {
  const a = context(),
    b = context();
  b.epoch = 30;
  const store = createRendererGlyphMetrics(a);
  const foreign = store.begin(0);
  const memo = createProjectionCanvasMetrics(b, undefined, {
    stableContext: true,
    rawCanvasMetrics: foreign,
  });
  assert.equal(memo.measureText('A').width, 38);
  assert.equal(a.calls, 0);
  assert.equal(b.calls, 1);
});

function hancomSymbolFixture(code) {
  const c = fixture();
  const p = c.paragraphs[0];
  p.text = String.fromCodePoint(code);
  c.currentParagraphFlows = [{ section: 0, paragraph: 0, host: 'body', top_level: true }];
  c.characterFontReferences = [{ id: 0, fontIds: [0, 0, 0, 0, 0, 0, 0] }];
  c.fontFaces = [{ language: 'other', id: 0, name: '한양신명조' }];
  c.fontFaceMetadata = [{ language: 'other', id: 0, substitute: null, attributes: 0x62 }];
  c.characterFontMetrics = [
    {
      id: 0,
      values: {
        ratio: Array(7).fill(100),
        spacing: Array(7).fill(0),
        relativeSize: Array(7).fill(100),
        offset: Array(7).fill(0),
      },
    },
  ];
  return { c, p };
}

test('한컴 기호는 대체 모양으로 그려도 PDF에는 원문의 UTF-16 문자와 위치를 남긴다', (t) => {
  const h = rendererFixture(t);
  const painted = [];
  h.raw.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  h.raw.fillText = (text) => painted.push(text);
  const layer = recordPageText(h.canvas.getContext('2d'));
  const { c, p } = hancomSymbolFixture(0xf02fc);
  p.text += '\u00ad-';
  h.renderer.show(c);
  while (h.frames.length) h.frames.shift()();
  assert.ok(painted.includes('►'));
  assert.ok(!painted.includes(p.text.slice(0, 2)));
  const letters = layer.runs().flatMap((r) => r.letters);
  assert.equal(letters.map((q) => q.text).join(''), p.text);
  assert.deepEqual(
    letters.map((q) => q.unit),
    [0, 2, 3],
  );
});

test('겹침 글자를 한 칸에 그리고 PDF에 조각과 명시한 사각 틀을 한 번만 기록한다', (t) => {
  const h = rendererFixture(t);
  const painted = [];
  h.raw.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  h.raw.fillText = (text) => painted.push(text);
  const layer = recordPageText(h.canvas.getContext('2d'));
  const c = simple();
  const p = c.paragraphs[0];
  c.paragraphFlows = [
    {
      section: 0,
      paragraph: 0,
      host: 'body',
      top_level: true,
      single_column: true,
      page_break: false,
      column_break: false,
      column_declaration: null,
    },
  ];
  c.pageSettings = [
    {
      section_ordinal: 0,
      width: 45000,
      height: 60000,
      orientation: 'widely',
      gutter_type: 'left_only',
      duplicate_margins: 0,
      margin: { left: 1500, right: 1500, top: 1500, bottom: 1500, gutter: 0, header: 0, footer: 0 },
    },
  ];
  const pieces = String.fromCodePoint(0xf02ba, 0xf02c3);
  // The last marker is unowned. Neither that nor the empty control is text.
  p.text = '\ufffc'.repeat(6) + '끝';
  p.compositions = [
    [pieces, 'CHAR'],
    ['③', 'CHAR'],
    ['1', 'SHAPE_RECTANGLE'],
    ['2', 'SHAPE_REVERSAL_RECTANGLE'],
    ['', 'CHAR'],
  ].map(([text, frame], unit) => ({
    unit,
    text,
    frame,
    sizeSteps: -3,
    overlap: frame === 'CHAR',
  }));
  h.renderer.show(c);
  while (h.frames.length) h.frames.shift()();
  assert.ok(h.output.pages?.length, h.output.pageLayoutError);
  assert.deepEqual(painted, ['10', '③', '1', '2', '끝']);
  const letters = layer.runs().flatMap((r) => r.letters);
  assert.deepEqual(
    letters.map(({ text, unit }) => [text, unit]),
    [
      [pieces, 0],
      ['③', 1],
      ['□1', 2],
      ['■2', 3],
      ['끝', 6],
    ],
  );
  assert.ok(letters.every((letter) => letter.width > 0));
});

test('본문의 한컴 원숫자 0~9는 해당 기호로 그리되 PDF 글자와 위치는 원문을 따른다', (t) => {
  const h = rendererFixture(t);
  const painted = [];
  h.raw.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  h.raw.fillText = (text) => painted.push(text);
  const layer = recordPageText(h.canvas.getContext('2d'));
  const { c, p } = hancomSymbolFixture(0xf0288);
  const source = Array.from({ length: 10 }, (_, i) => String.fromCodePoint(0xf0288 + i));
  p.text = source.join('');
  h.renderer.show(c);
  while (h.frames.length) h.frames.shift()();
  assert.ok(painted.join('').includes('⓪①②③④⑤⑥⑦⑧⑨'));
  const letters = layer.runs().flatMap((r) => r.letters);
  assert.deepEqual(
    letters.map((q) => q.text),
    source,
  );
  assert.deepEqual(
    letters.map((q) => q.unit),
    source.map((_, i) => 2 * i),
  );
  assert.equal(p.text, source.join(''));
});

test('HWPX에서 제어 하이픈과 입력 문자가 섞여도 제어 위치만 옮기고 숨긴다', async () => {
  const { displayRunText } = await import('../../web/preview/text-measurement.mjs');
  const events = [
    { kind: 'paragraph_start' },
    { kind: 'content', value: '가\u00ad' },
    { kind: 'inline_empty', inlineKind: 'hypen' },
    { kind: 'content', value: '-나' },
    { kind: 'paragraph_end' },
  ].map((e) => ({ section: 0, paragraph: 1, ...e }));
  const source = { paragraphCount: 1, events };
  const [p] = displayHwpxContent(source).paragraphs;
  assert.equal(p.text, '가\u00ad\u00ad-나');
  assert.deepEqual(p.hyphenControls, [{ unit: 2 }]);
  assert.equal(displayHwpxContent(source, { maxUnits: 2 }).paragraphs[0].hyphenControls, undefined);
  const draft = withDraftText(p, '앞' + p.text);
  assert.deepEqual(draft.hyphenControls, [{ unit: 3 }]);
  const glyph = (unit) => displayRunText(draft.text[unit], draft, unit, 'text');
  assert.deepEqual([2, 3, 4].map(glyph), ['\u00ad', '', '-']);
});

test('Hancom dotted line units share half-em measurement and seven-dot paint', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  const { c, p } = hancomSymbolFixture(0xf081c);
  const ctx = context();
  const dots = [];
  ctx.fillRect = (...values) => dots.push(values);
  const geometry = canvasGlyphGeometry(ctx, createTextStyle(c, '10pt serif'), p, 0, 'text', p.text);
  assert(Math.abs(geometry.width - 20 / 3) < 1e-12);
  assert.equal(ctx.calls, 0);
  assert(paintCanvasGlyph(ctx, geometry, 10, 20, () => assert.fail('used fallback glyph')));
  assert.equal(dots.length, 7);
  for (let i = 1; i < dots.length; i++) {
    assert(dots[i][0] > dots[i - 1][0] + dots[i - 1][2]);
    assert.deepEqual(dots[i].slice(1), dots[0].slice(1));
  }
  c.currentParagraphFlows[0].top_level = false;
  assert.equal(createTextStyle(c, '10pt serif').displayGlyph(p, 0, 'text', p.text), null);
});

test('converted HFT dotted lines and seals keep their width without a default face name', () => {
  for (const [code, key] of [
    [0xf081c, 'dots'],
    [0xf012b, 'seal'],
  ]) {
    const { c, p } = hancomSymbolFixture(code);
    const display = () => createTextStyle(c, '10pt serif').displayGlyph(p, 0, 'text', p.text);
    const reference = display();
    assert(reference[key]);
    const meta = c.fontFaceMetadata[0];
    Object.assign(meta, { attributes: 0x42, defaultName: null });
    assert.deepEqual(display(), reference);
    meta.defaultName = 'unexpected';
    assert.equal(display(), null);
    meta.defaultName = null;
    meta.attributes = 0x41;
    assert.equal(display(), null);
  }
});

test('Hancom seal has its source one-em advance and a circle with a visible 인', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  const { c, p } = hancomSymbolFixture(0xf012b);
  c.currentParagraphFlows[0].top_level = false;
  p.tableCell = { rowSpan: 1, columnSpan: 1 };
  const ctx = context();
  const operations = [];
  for (const method of ['setLineDash', 'beginPath', 'ellipse', 'stroke', 'moveTo', 'lineTo'])
    ctx[method] = (...values) => operations.push([method, ...values]);
  const geometry = canvasGlyphGeometry(ctx, createTextStyle(c, '10pt serif'), p, 0, 'text', p.text);
  assert(Math.abs(geometry.width - 40 / 3) < 1e-12);
  assert.equal(ctx.calls, 0);
  assert(paintCanvasGlyph(ctx, geometry, 10, 20, () => assert.fail('used fallback glyph')));
  assert.equal(operations.filter(([method]) => method === 'ellipse').length, 2);
  assert.equal(operations.filter(([method]) => method === 'lineTo').length, 3);
  p.tableCell.columnSpan = 2;
  assert.equal(createTextStyle(c, '10pt serif').displayGlyph(p, 0, 'text', p.text), null);
});

test('the squared digits of Hancom fonts take one em and need none of its fonts', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  for (const [code, digit] of [
    [0xf02b1, '1'],
    [0xf02b9, '9'],
  ]) {
    const { c, p } = hancomSymbolFixture(code);
    c.characterShapes[0].bold = true;
    const ctx = context(),
      drawn = [];
    for (const method of ['setLineDash', 'strokeRect', 'fillText'])
      ctx[method] = (...values) => drawn.push([method, ...values]);
    const geometry = canvasGlyphGeometry(
      ctx,
      createTextStyle(c, '10pt serif'),
      p,
      0,
      'text',
      p.text,
    );
    assert(Math.abs(geometry.width - 40 / 3) < 1e-12);
    assert(paintCanvasGlyph(ctx, geometry, 10, 20, () => assert.fail('used fallback glyph')));
    assert.equal(drawn.filter(([method]) => method === 'strokeRect').length, 1);
    assert.equal(drawn.find(([method]) => method === 'fillText')[1], digit);
  }
  for (const code of [0xf02b0, 0xf02ba]) {
    const { c, p } = hancomSymbolFixture(code);
    assert.equal(createTextStyle(c, '10pt serif').displayGlyph(p, 0, 'text', p.text), null);
  }
});

test('명조 9pt 가로선과 이중선은 UTF-16 두 단위를 보존하고 폭을 한 번만 차지한다', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  for (const [code, count] of [
    [0xf080f, 1],
    [0xf0827, 2],
  ]) {
    const { c, p } = hancomSymbolFixture(code);
    c.fontFaces[0].name = '명조';
    c.characterShapes[0].height = 900;
    Object.assign(c.fontFaceMetadata[0], { attributes: 0x42, defaultName: null });
    const calls = [],
      ctx = context();
    ctx.fillRect = (...args) => calls.push(args);
    const g = canvasGlyphGeometry(ctx, createTextStyle(c, '9pt serif'), p, 0, 'text', p.text);
    assert.ok(Math.abs(g.width * 94 * 0.75 - 409.464) < 1e-6);
    assert.equal(p.text.length, 2);
    assert(paintCanvasGlyph(ctx, g, 0, 0, () => assert.fail()));
    assert.equal(calls.length, count);
    assert.ok(calls.every(([x, , width]) => x === 0 && width === g.width));
    if (count === 2) assert.ok(calls[0][1] + calls[0][3] < calls[1][1]);
    assert.equal(g.metrics.actualBoundingBoxDescent, calls.at(-1)[1] + calls.at(-1)[3]);
    c.characterShapes[0].bold = true;
    assert.equal(!!createTextStyle(c, '9pt serif').displayGlyph(p, 0, 'text', p.text), count === 1);
    c.fontFaceMetadata[0].substitute = '기타';
    assert.equal(createTextStyle(c, '9pt serif').displayGlyph(p, 0, 'text', p.text), null);
  }
});

test('명조 괘선의 오른쪽 모서리는 수평선과 같은 폭으로 위나 아래로 꺾인다', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  for (const code of [0xf0808, 0xf080e]) {
    const { c, p } = hancomSymbolFixture(0xf080f);
    c.fontFaces[0].name = '명조';
    Object.assign(c.fontFaceMetadata[0], { attributes: 0x42, defaultName: null });
    p.text += String.fromCodePoint(code);
    const ctx = context();
    const segments = [];
    ctx.fillRect = (...args) => segments.push(args);
    const glyph = (unit) =>
      canvasGlyphGeometry(
        ctx,
        createTextStyle(c, '10pt serif'),
        p,
        unit,
        'text',
        p.text.slice(unit, unit + 2),
      );
    const rule = glyph(0),
      corner = glyph(2);
    assert.equal(rule.width, corner.width);
    assert.equal(Math.sign(corner.dots.turn), code === 0xf0808 ? 1 : -1);
    paintCanvasGlyph(ctx, corner, 0, 0, () => assert.fail());
    assert.equal(segments.length, 2);
    const [horizontal, vertical] = segments;
    assert.equal(horizontal[2], vertical[0] + vertical[2]);
    assert.equal(horizontal[3], vertical[2]);
    assert.equal(corner.metrics.actualBoundingBoxRight, horizontal[2]);
    assert.ok(
      Math.abs(Math.min(horizontal[1], vertical[1]) + corner.metrics.actualBoundingBoxAscent) <
        1e-8,
    );
    assert.ok(
      Math.abs(
        Math.max(horizontal[1] + horizontal[3], vertical[1] + vertical[3]) -
          corner.metrics.actualBoundingBoxDescent,
      ) < 1e-8,
    );
    p.text = p.text.slice(2);
    assert.equal(glyph(0).dots, undefined);
  }
});

test('a 10pt HFT Myeongjo rule keeps its source advance and a thin continuous line', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  const { c, p } = hancomSymbolFixture(0xf080f);
  c.fontFaces[0].name = '명조';
  Object.assign(c.fontFaceMetadata[0], { attributes: 0x42, defaultName: null });
  c.currentParagraphFlows[0].top_level = false;
  const ctx = context(),
    calls = [];
  ctx.fillRect = (...args) => calls.push(args);
  const glyph = () =>
    canvasGlyphGeometry(ctx, createTextStyle(c, '10pt serif'), p, 0, 'text', p.text);
  const g = glyph();
  assert(Math.abs(g.width * 85 * 0.75 - 411.4) < 1e-8);
  assert.equal(g.metrics.actualBoundingBoxRight, g.width);
  assert(paintCanvasGlyph(ctx, g, 0, 0, () => assert.fail()));
  assert(paintCanvasGlyph(ctx, g, g.width, 0, () => assert.fail()));
  assert.equal(calls.length, 2);
  assert.equal(calls[0][2], calls[1][0]);
  assert(Math.abs(calls[0][3] - 0.56) < 1e-8);
  assert.equal(p.text, String.fromCodePoint(0xf080f));
  c.fontFaces[0].name = '한양신명조';
  assert.deepEqual(glyph().dots, g.dots);
  c.characterFontMetrics[0].values.ratio.fill(110);
  assert(Math.abs(glyph().width - g.width * 1.1) < 1e-8);
  c.fontFaceMetadata[0].substitute = '대체';
  assert.equal(createTextStyle(c, '10pt serif').displayGlyph(p, 0, 'text', p.text), null);
});

test('HWPX 자동 크기 선택 단추는 현재 글꼴로 측정한 칸에 문구와 클릭 영역을 함께 그린다', (t) => {
  const h = rendererFixture(t),
    labels = [],
    measure = h.raw.measureText.bind(h.raw);
  h.raw.fillText = (text) => labels.push(text);
  h.raw.measureText = (text) => ({
    ...measure(text),
    fontBoundingBoxAscent: 9,
    fontBoundingBoxDescent: 7,
  });
  const sourceLayout = {
    geometry: {
      width: 4678,
      height: 1300,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: true,
      horizontal_offset: 0,
      vertical_offset: 0,
    },
    position: { flags: [false, true, true, false], relations: [2, 2, 0, 0] },
    flow: { text_wrap: null, text_flow: null, z_order: null, outside_margins: [0, 0, 0, 0] },
    character: { id: 7, follow_context: false, auto_size: true, word_wrap: false },
  };
  for (const [kind, state, caption] of [
    ['radio_button', 'CHECKED', '수신동의'],
    ['check_button', 'UNCHECKED', '동의'],
  ]) {
    const row = {
      section: 0,
      paragraph: 0,
      formNode: 1,
      anchorUnit: 0,
      siteState: 'located',
      state,
      kind,
      caption,
      sourceLayout,
      foreColor: '#000000',
      backColor: '#FFFFFF',
      backStyle: 'OPAQUE',
    };
    const content = simple();
    content.paragraphs[0].text = '\ufffc';
    content.characterShapes = [{ id: 7, height: 850 }];
    content.checkBoxes = [row];
    content.checkBoxStateAvailable = true;
    labels.length = 0;
    h.renderer.show(content);
    while (h.frames.length) h.frames.shift()();
    const [box] = h.renderer.checkBoxProxies();
    assert.ok(labels.includes(caption));
    assert.equal(box.checkBox, row);
    const line = h.renderer.layout().rows.find((item) => item.kind === 'text');
    assert.equal(box.width, line.boundaries[1].x);
    assert.equal(box.height, line.textHeight);
    assert.equal(sourceLayout.geometry.width, 4678);
  }
});

test('the Wingdings separator in an external HFT run paints one square at its source unit', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  const { c, p } = hancomSymbolFixture(0xf0a0);
  const meta = c.fontFaceMetadata[0];
  Object.assign(meta, {
    attributes: 0x42,
    typeInfo: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    defaultName: null,
  });
  c.characterFontMetrics[0].values.spacing.fill(-8);
  const ctx = context();
  const dots = [];
  ctx.fillRect = (...values) => dots.push(values);
  const glyph = () =>
    canvasGlyphGeometry(ctx, createTextStyle(c, '10pt serif'), p, 0, 'text', p.text);
  const square = glyph();
  assert(Math.abs(square.width - (40 / 3) * 0.313) < 1e-10);
  assert(paintCanvasGlyph(ctx, square, 0, 0, () => assert.fail('used fallback glyph')));
  assert.equal(dots.length, 1);
  assert.equal(dots[0][2], dots[0][3]);
  assert.equal(p.text, '\uf0a0');
  meta.substitute = { name: 'other' };
  assert.equal(glyph().dots, undefined);
});

test('셀과 글상자 안의 U+F09F는 외부 한양신명조와 한컴돋움에서 원문을 유지하며 작은 점으로 그린다', async () => {
  const { canvasGlyphGeometry, paintCanvasGlyph } =
    await import('../../web/preview/canvas-glyph-geometry.mjs');
  const { c, p } = hancomSymbolFixture(0xf09f);
  const metadata = c.fontFaceMetadata[0];
  const make = () =>
    canvasGlyphGeometry(context(), createTextStyle(c, '10pt serif'), p, 0, 'text', p.text);
  assert.equal(make().dots, undefined);
  p.tableCell = { rowSpan: 1, columnSpan: 1 };
  Object.assign(metadata, {
    attributes: 0x42,
    typeInfo: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    defaultName: null,
  });
  assert.equal(make().dots.round, true);
  delete p.tableCell;
  p.drawingText = { drawingNode: 10, listNode: 11 };
  c.fontFaces[0].name = '한컴돋움';
  Object.assign(metadata, { attributes: 0x41, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] });
  const dot = make();
  assert.equal(dot.paintText, undefined);
  const arcs = [];
  const ctx = {
    beginPath() {},
    arc(...args) {
      arcs.push(args);
    },
    fill() {
      arcs.push('fill');
    },
  };
  assert.ok(paintCanvasGlyph(ctx, dot, 0, 0, () => assert.fail('used fallback glyph')));
  assert.equal(arcs.length, 2);
  assert.equal(arcs[1], 'fill');
  assert.ok(Math.abs(arcs[0][2] - (40 / 3) * 0.145) < 1e-9);
  assert.ok(Math.abs(dot.width - (40 / 3) * 0.458) < 1e-9);
  metadata.substitute = { name: 'other' };
  assert.equal(make().dots, undefined);
  assert.equal(p.text, '\uf09f');
});
