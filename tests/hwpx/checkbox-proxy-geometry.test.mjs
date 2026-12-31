import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkBoxProxyBoxes,
  hitCheckBoxProxy,
} from '../../web/preview/checkbox-proxy-geometry.mjs';
import { recordPageText } from '../../web/preview/page-text-layer.mjs';
import { paintSourceCheckBox } from '../../web/preview/checkbox-source-paint.mjs';
import { assertPrintFormCaption } from '../../web/preview/print-checkboxes.mjs';
import { projectDraftObjects } from '../../web/preview/draft-content.mjs';
test('checkbox proxy hits obey transforms clipping and shared draft unit projection', () => {
  const checkBox = {
    section: 0,
    paragraph: 0,
    formNode: 4,
    anchorUnit: 0,
    siteState: 'located',
    state: 'CHECKED',
  };
  const box = { x: 10, y: 20, width: 8, height: 8, transform: [2, 0, 0, 2, 100, 200], checkBox };
  assert.equal(hitCheckBoxProxy([box], 128, 248), box);
  assert.equal(hitCheckBoxProxy([box], 14, 24), null);
  assert.equal(
    hitCheckBoxProxy([{ ...box, pageClip: { x: 0, y: 0, width: 10, height: 10 } }], 128, 248),
    null,
  );
  assert.equal(hitCheckBoxProxy([{ ...box, transform: [0, 0, 0, 0, 0, 0] }], 128, 248), null);
  assert.equal(hitCheckBoxProxy([box], NaN, 0), null);
  const content = {
    checkBoxStateAvailable: true,
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }],
    checkBoxes: [checkBox],
  };
  const draft = (text) => projectDraftObjects(content, { section: 0, paragraph: 0, text });
  assert.equal(draft('앞😀\ufffc').checkBoxes[0].anchorUnit, 3);
  assert.deepEqual(draft('').checkBoxes, []);
  assert.deepEqual(
    checkBoxProxyBoxes({ ...content, checkBoxStateAvailable: false }, { rows: [] }),
    [],
  );
  assert.deepEqual(
    checkBoxProxyBoxes(
      { ...content, checkBoxes: [{ ...checkBox, state: 'FUTURE' }] },
      { rows: [] },
    ),
    [],
  );
});

test('선택 상자의 이중 앰퍼샌드는 한 글자로 측정하고 그리며 원본 캡션은 보존한다', () => {
  const seen = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    strokeRect() {},
    fillText(s) {
      seen.push(['paint', s]);
    },
    measureText(s) {
      seen.push(['measure', s]);
      return {
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: s.length * 4,
        actualBoundingBoxAscent: 5,
        actualBoundingBoxDescent: 5,
      };
    },
  };
  const checkBox = Object.freeze({ caption: 'R&&D & A&&&&B', state: 'UNCHECKED' });
  const box = { x: 0, y: 0, width: 60, height: 20, font: '12px sans-serif', checkBox };
  paintSourceCheckBox(ctx, box, 0);
  assertPrintFormCaption(ctx, { form: box, width: 60, height: 20 }, 'key');
  assert.deepEqual(seen, [
    ['paint', 'R&D & A&&B'],
    ['measure', 'R&D & A&&B'],
  ]);
  assert.equal(checkBox.caption, 'R&&D & A&&&&B');
  assertPrintFormCaption(
    ctx,
    { form: { font: box.font, label: 'R&&D' }, width: 60, height: 20 },
    'text',
  );
  assert.deepEqual(seen.at(-1), ['measure', 'R&&D']);
});

test('흰 바탕 선택 상자의 글자 크기별 테두리와 캡션 시작점을 인쇄 검사에서도 쓴다', () => {
  const painted = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillRect() {},
    moveTo(x, y) {
      painted.push(['move', x, y]);
    },
    lineTo(x, y) {
      painted.push(['line', x, y]);
    },
    stroke() {
      painted.push(['tick', this.strokeStyle, this.lineWidth]);
    },
    strokeRect(x, y, w, h) {
      painted.push(['rect', this.strokeStyle, this.lineWidth, x, y, w, h]);
    },
    fillText(s, x, y) {
      painted.push([s, x, y]);
    },
    measureText() {
      return {
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: 22,
        actualBoundingBoxAscent: 6,
        actualBoundingBoxDescent: 5,
      };
    },
  };
  const checkBox = {
    kind: 'check_button',
    caption: '기술',
    state: 'CHECKED',
    foreColor: '#000000',
    backStyle: 'OPAQUE',
    backColor: '#FFFFFF',
  };
  const box = {
    x: 0,
    y: 8,
    width: 40,
    height: 24,
    font: '10pt serif',
    fontHeight: (10 * 96) / 72,
    checkBox,
  };
  const verify = () =>
    assertPrintFormCaption(ctx, { form: box, width: box.width, height: box.height }, 'size');
  const draw = () => {
    painted.length = 0;
    paintSourceCheckBox(ctx, box, 3);
  };
  draw();
  assert.deepEqual(painted[0], ['rect', '#808080', 1, 0.5, 10, 14, 14]);
  assert.deepEqual(painted.at(-2), ['tick', '#000000', 2.4]);
  assert.deepEqual(painted.at(-1), ['기술', 17.2, 17]);
  verify();
  box.width = 38;
  assert.throws(verify, /PrintCheckBoxCaptionOutsideFrame:size/);
  Object.assign(checkBox, { kind: 'check_box', state: 'UNCHECKED', backColor: '#ffffff' });
  Object.assign(box, { font: '9pt serif', fontHeight: 12 });
  draw();
  assert.deepEqual(painted, [
    ['rect', '#808080', 1, 0.5, 11.25, 11.5, 11.5],
    ['기술', 14.6, 17],
  ]);
  verify();
  box.width = 1297 / 75;
  draw();
  assert.equal(painted.length, 1);
  verify();
  box.width = 45;
  checkBox.foreColor = '#aa0000';
  draw();
  assert.deepEqual(painted[0], ['rect', '#aa0000', 1, 0.5, 9.5, 15, 15]);
  assert.deepEqual(painted.at(-1), ['기술', 20, 17]);
});

test('표시 영역 밖의 선택 상자 캡션은 PDF 글자 층에 남기지 않고 일부만 보이는 캡션은 검사한다', () => {
  let stroke = 0,
    overhang = 0;
  const painted = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    strokeRect() {
      stroke++;
    },
    fillText(s) {
      painted.push(s);
    },
    getTransform() {
      return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    },
    measureText(s) {
      return {
        width: s.length * 6,
        actualBoundingBoxLeft: overhang,
        actualBoundingBoxRight: s.length * 6,
        actualBoundingBoxAscent: 4,
        actualBoundingBoxDescent: 4,
      };
    },
  };
  const layer = recordPageText(ctx);
  const checkBox = Object.freeze({ caption: '선택 상자', state: 'UNCHECKED' });
  const box = {
    x: 0,
    y: 0,
    width: 1297 / 75,
    height: 2063 / 75,
    font: '12px sans-serif',
    checkBox,
  };
  const verify = () =>
    assertPrintFormCaption(ctx, { form: box, width: box.width, height: box.height }, 'small');
  paintSourceCheckBox(ctx, box, 0);
  verify();
  assert.ok(stroke > 0);
  assert.deepEqual(painted, []);
  assert.deepEqual(layer.runs(), []);
  assert.equal(checkBox.caption, '선택 상자');
  box.width = 20;
  verify();
  overhang = 1;
  assert.throws(verify, /PrintCheckBoxCaptionOutsideFrame:small/);
  overhang = 0;
  box.width = 24;
  assert.throws(verify, /PrintCheckBoxCaptionOutsideFrame:small/);
  box.width = 60;
  verify();
  paintSourceCheckBox(ctx, box, 0);
  assert.deepEqual(painted, [checkBox.caption]);
  assert.equal(
    layer
      .runs()[0]
      .letters.map((t) => t.text)
      .join(''),
    checkBox.caption,
  );
});
