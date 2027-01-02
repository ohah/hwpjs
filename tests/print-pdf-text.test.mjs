import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { recordPageText } from '../web/preview/page-text-layer.mjs';
import { paintTabLeader } from '../web/preview/tab-leader-paint.mjs';
import { createPrintPdf } from '../web/preview/print-pdf.mjs';
import { createPdfText } from '../web/preview/print-pdf-text.mjs';

const jpeg = new Blob(
  [
    Buffer.from(
      '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==',
      'base64',
    ),
  ],
  { type: 'image/jpeg' },
);
const context = (transform = {}) => ({
  getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, ...transform }),
  measureText: (text) => ({ width: text.length * 10 }),
  font: '10px serif',
  textAlign: 'left',
  textBaseline: 'top',
});
const spoken = (runs) => runs.map(({ letters }) => letters.map(({ text }) => text).join(''));
test('PDF는 대각선 이름표의 좌표와 글자별 폭을 두고 복사할 문자열을 한 번만 붙인다', () => {
  const draw = (a, b) => {
    const ctx = context({ a, b, c: -b, d: a, e: 40, f: 60 });
    const layer = recordPageText(ctx);
    layer.drawn('항목 1', 0, 0);
    const pdf = createPdfText();
    return pdf.page(layer.runs(), { width: 100, height: 100, pixelWidth: 100, pixelHeight: 100 });
  };
  const label = draw(Math.SQRT1_2, -Math.SQRT1_2);
  assert.equal(label.match(/ActualText/g)?.length, 1);
  assert.match(label, /\/ActualText <FEFFD56DBAA900200031> >> BDC\n/);
  assert.match(
    label,
    /0\.707107 0\.707107 -0\.707107 0\.707107 .* Tm\n\[<0001><0002><0003><0004>\] TJ\nEMC\n/,
  );
  assert.doesNotMatch(draw(1, 0), /ActualText|EMC/);
  assert.doesNotMatch(draw(0, 1), /ActualText|EMC/);
});
test('같은 표 행의 미세한 좌표 오차는 줄의 시작점을 분리하지 않는다', () => {
  const layer = recordPageText(context());
  layer.letter('가', 10.00001, 20.00001, 12, 12);
  layer.letter('나', 80.00002, 19.99999, 12, 12);
  const ops = createPdfText().page(layer.runs(), {
    width: 100,
    height: 100,
    pixelWidth: 100,
    pixelHeight: 100,
  });
  assert.deepEqual(ops.match(/^.* Tm$/gm), ['1 0 0 1 10 69.8 Tm', '1 0 0 1 80 69.8 Tm']);
});
test('긴 점선을 지나도 PDF에서 쪽 번호의 시작 위치가 같은 탭 자리에 남는다', () => {
  const layer = recordPageText(context());
  const size = 44 / 3;
  const tab = 646.24;
  for (const [line, count] of [120, 92, 95].entries()) {
    const step = size * [0.25031, 0.25144, 0.25203][line];
    const left = tab - size / 4 - count * step;
    const y = line * 24;
    layer.tab({ count, left, step }, left, y, tab - left, size, { unit: 0 });
    layer.letter('3', tab, y, 7, size);
    layer.letter('5', tab + 7, y, 8, size);
  }
  const pdf = createPdfText();
  const runs = layer.runs();
  const ops = pdf.page(runs, { width: 600, height: 600, pixelWidth: 800, pixelHeight: 800 });
  const widths = pdf.widths().match(/\d+/g).map(Number);
  const lines = [
    ...ops.matchAll(/\/T ([\d.]+) Tf\n([\d.]+) 0 0 [\d.]+ ([\d.]+) [\d.]+ Tm\n\[(.*)\] TJ/g),
  ];
  assert.equal(lines.length, 3);
  // Read the actual PDF operators. Each TJ adjustment is subtracted from the advance.
  for (const [index, [, font, scale, origin, tokens]] of lines.entries()) {
    let pen = 0,
      position = 0;
    for (const [, code, shift] of tokens.matchAll(/<([0-9A-F]+)>|(-?\d+)/g)) {
      if (!code) {
        pen -= Number(shift);
        continue;
      }
      const x = Number(origin) + (pen * Number(font) * Number(scale)) / 1000;
      const run = runs[index];
      const expected = 0.75 * (run.matrix[4] + run.letters[position++].x);
      assert.ok(Math.abs(x - expected) < 0.006, [index, position, x, expected].join(' '));
      pen += widths[parseInt(code, 16)];
    }
    assert.equal(position, runs[index].letters.length);
  }
});
test('탭 점선의 각 점은 그린 자리를 차지하고 원문의 같은 탭 한 칸을 가리킨다', () => {
  const strokes = [];
  const ctx = {
    ...context({ a: 2, d: 2 }),
    save() {},
    restore() {},
    beginPath() {},
    setLineDash(dash) {
      this.dash = dash;
    },
    moveTo(x, y) {
      this.start = [x, y];
    },
    lineTo(x, y) {
      this.end = [x, y];
    },
    stroke() {
      strokes.push([this.start, this.end, this.dash]);
    },
  };
  const layer = recordPageText(ctx);
  const tab = (style, width, x = 16) => {
    const dots = paintTabLeader(ctx, style, x, width, 8, 16, '#111');
    layer.tab(dots, x, 8, width, 16, { section: 2, paragraph: 3, unit: 1 });
  };
  layer.letter('목', 0, 8, 16, 16, { section: 2, paragraph: 3, unit: 0 });
  tab('DASH', 25);
  layer.letter('2', 41, 8, 8, 16, { section: 2, paragraph: 3, unit: 2 });
  const [run] = layer.runs();
  assert.deepEqual(spoken([run]), ['목····2']);
  assert.equal(run.width, 49);
  const [[start, end, dash]] = strokes;
  const step = dash[0] + dash[1];
  assert.equal(step, 4.25);
  assert.equal(start[1], end[1]);
  for (const [i, letter] of run.letters.slice(1, -1).entries()) {
    assert.equal(letter.unit, 1);
    assert.equal(letter.width, step);
    assert.equal(letter.x + step / 2, start[0] + dash[0] / 2 + step * i);
    assert.ok(letter.x >= 16 && letter.x + step <= 41);
  }
  assert.equal(Math.ceil((end[0] - start[0]) / step), 4);
  for (const style of ['NONE', 'SOLID', 'CIRCLE', 'UNKNOWN', null]) {
    layer.begin();
    tab(style, 30);
    assert.deepEqual(spoken(layer.runs()), [' ']);
  }
  layer.begin();
  tab('DASH', 11.99);
  assert.deepEqual(spoken(layer.runs()), [' ']);
  layer.begin();
  tab('DASH', 12);
  assert.deepEqual(spoken(layer.runs()), ['·']);
  layer.begin();
  tab('DASH', 1e9);
  layer.letter('끝', 0, 32, 16, 16);
  assert.deepEqual(spoken(layer.runs()), [' ', '끝']);
});
test('여러 글자인 자동 번호도 원문 한 칸에 연결되어 표시 폭 전체를 차지한다', () => {
  const ctx = context();
  ctx.measureText = (text) => ({ width: text === '1' ? 5 : 10 });
  const layer = recordPageText(ctx);
  const place = { section: 0, paragraph: 11, unit: 3 };
  layer.inline('문11）', 20, 30, 24, 9, place, { values: { num: 11 } });
  layer.inline('가', 44, 30, 9, 9, { ...place, unit: 4 }, null);
  const [run] = layer.runs();
  assert.deepEqual(
    run.letters.map((l) => [l.unit, l.x, l.width]),
    [
      [3, 0, 8],
      [3, 8, 4],
      [3, 12, 4],
      [3, 16, 8],
      [4, 24, 9],
    ],
  );
  assert.equal(run.width, 33);
});
/** Each stream of a PDF as text, but for its pictures. */
async function streams(pdf) {
  const text = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  const parts = [];
  for (const found of text.matchAll(
    /<< \/Length (\d+)( \/Filter \/FlateDecode)?[^>]*>>\nstream\n/g,
  )) {
    const from = found.index + found[0].length;
    const bytes = Buffer.from(text.slice(from, from + Number(found[1])), 'latin1');
    parts.push((found[2] ? inflateSync(bytes) : bytes).toString('latin1'));
  }
  return { text, parts };
}

test('letters of one line are one run, and a new picture of the page forgets the old', () => {
  const layer = recordPageText(context({ a: 2, d: 2, e: 5 }));
  layer.letter('X', 0, 0, 10, 10);
  layer.begin();
  layer.letter('가', 10, 20, 10, 10, { section: 0, paragraph: 3, unit: 0 });
  layer.letter('\t', 20, 20, 200, 10);
  layer.letter('나', 220, 20, 10, 10);
  layer.letter('\ufffc', 230, 20, 10, 10);
  layer.letter('다', 10, 40, 10, 10);
  const runs = layer.runs();
  assert.deepEqual(spoken(runs), ['가 나', '다']);
  assert.deepEqual(runs[0].matrix, [2, 0, 0, 2, 25, 40]);
  assert.equal(runs[0].paragraph, 3);
  const page = recordPageText(context());
  page.place(runs, 100, 0, 0.5, 0.5);
  assert.deepEqual(page.runs()[0].matrix, [1, 0, 0, 1, 112.5, 20]);
});

test('a PDF has the letters of a page unseen over its picture, and its headings', async () => {
  const run = (text, top, paragraph, width = 1) => ({
    matrix: [0.1, 0, 0, 0.1, 0.5, top],
    height: 10,
    width: 10 * text.length,
    section: 0,
    paragraph,
    letters: [...text].map((letter, index) => ({ text: letter, x: index * 10, width: 10 * width })),
  });
  const sheet = (ordinal, letters) => ({
    ordinal,
    jpeg,
    pixelWidth: 2,
    pixelHeight: 3,
    widthCssPx: 800,
    heightCssPx: 1200,
    letters,
  });
  const pdf = await createPrintPdf({
    kind: 'paginated-canvas-print-pages',
    encoding: 'jpeg',
    headings: [
      { level: 1, title: '첫째', section: 0, paragraph: 1 },
      { level: 2, title: '둘째', section: 0, paragraph: 2 },
      { level: 1, title: '없음', section: 0, paragraph: 9 },
    ],
    pages: [
      sheet(0, [run('가나', 0, 1), run('밖', 5, 4)]),
      sheet(1, [run('다', 1.5, 2), run(' 라', 2, 3, 30)]),
    ],
  });
  const { text, parts } = await streams(pdf);
  const pages = parts.filter((part) => part.includes('/Sheet Do'));
  assert.match(pages[0], /BT\n3 Tr\n\/T 10 Tf\n30 0 0 30 150 645 Tm\n\[<0001><0002>\] TJ\nET\n$/);
  // A letter wider than it can be is as wide as may be, and the rest is a step.
  assert.match(pages[1], /\[<0004><0005>\] TJ/);
  const table = parts.find((part) => part.includes('begincmap'));
  assert.match(table, /<0001> <AC00>\n<0002> <B098>\n<0003> <B2E4>\n<0004> <0020>/);
  assert.match(text, /\/W \[1 \[1000 1000 1000 1000 2000\]\]/);
  assert.match(text, /\/Outlines 15 0 R/);
  assert.match(text, /\/Type \/Outlines \/First 16 0 R \/Last 16 0 R \/Count 1/);
  assert.match(text, /\/Title <FEFFB458C9F8> \/Parent 16 0 R \/Dest \[6 0 R \/XYZ 0 450.00 0\]/);
  const offset = Number(/startxref\n(\d+)\n/.exec(text)[1]);
  const lines = text.slice(offset).split('\n');
  for (let id = 1; id < 18; id++) {
    const at = Number(lines[id + 2].slice(0, 10));
    assert.equal(text.slice(at, text.indexOf('\n', at)), `${id} 0 obj`);
  }
});
