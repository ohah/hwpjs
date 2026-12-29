import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { paintNumberPrefix } from '../../web/preview/number-prefix-paint.mjs';

test('stored prefix paint shares native owner style and scrolling geometry', () => {
  const calls = [],
    owner = {};
  const ctx = { fillStyle: '#172b3b', fillText: (...args) => calls.push([ctx.fillStyle, ...args]) };
  const fontAt = (paragraph, unit, kind) => {
    assert.equal(paragraph, owner);
    assert.equal(unit, 0);
    assert.equal(kind, 'number-prefix');
    return '12px serif';
  };
  fontAt.color = (paragraph, unit, kind) => {
    assert.deepEqual([paragraph, unit, kind], [owner, 0, 'number-prefix']);
    return '#003344';
  };
  fontAt.script = () => ({ offset: -2 });
  assert.equal(
    paintNumberPrefix(
      ctx,
      { x: 30, y: 100, textTop: 8, numberPrefix: { text: '7.' } },
      0,
      owner,
      fontAt,
      40,
    ),
    true,
  );
  assert.equal(ctx.font, '12px serif');
  assert.deepEqual(calls, [['#003344', '7.', 30, 66]]);
  assert.equal(ctx.fillStyle, '#172b3b');
  assert.equal(paintNumberPrefix(ctx, {}, 0, owner, fontAt, 40), false);
  assert.equal(calls.length, 1);
});

test('the measured and painted note number is independent of the next letter', () => {
  const source = {
    values: { num: 23, type_known: true },
    format: { raw: ['DIGIT', '', '', ')'], type_known: true, supscript: false },
  };
  const style = createTextStyle(
    {
      format: 'hwpx',
      characterShapes: [{ id: 4, height: 848 }],
      characterFontReferences: [{ id: 4, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
      fontFaces: ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'].map(
        (language) => ({
          language,
          id: 0,
          name: language === 'symbol' ? '한양신명조' : '휴먼명조',
        }),
      ),
    },
    '16px sans-serif',
  );
  const base = { characterRanges: [{ start: 0, end: 3, charShapeId: 4 }] };
  const inline = { ...base, text: '\ufffc 글', automaticNumbers: [{ source, unit: 0 }] };
  const width = style.measuredWidth(inline, 0, 'text', '23)');
  assert.ok(width > 0);
  for (const text of [' 글', 'ABC']) {
    const p = { ...base, text, automaticNumberPrefixes: [{ source }] };
    assert.equal(style(p, 0, 'number-prefix'), style(inline, 0, 'text'));
    if (text === ' 글') {
      assert.equal(style(p, 0), style(inline, 1));
      assert.equal(style.letterKey(p, 0), style.letterKey(inline, 1));
      assert.equal(
        style.measuredWidth(p, 0, 'text', ' '),
        style.measuredWidth(inline, 1, 'text', ' '),
      );
      assert.equal(p.text, ' 글');
      p.text = '글';
      assert.equal(style(p, 0), style(inline, 2));
    }
    assert.equal(style.measuredWidth(p, 0, 'number-prefix', '23)'), width);
    const calls = [];
    const ctx = {
      fillStyle: '#000',
      save() {},
      restore() {},
      translate() {},
      scale(x) {
        calls.push(x);
      },
      measureText: () => ({ width: width * 1.2 }),
      fillText(s) {
        calls.push(s);
      },
    };
    paintNumberPrefix(
      ctx,
      { x: 0, y: 0, textTop: 0, numberPrefix: { text: '23)', width, height: 12 } },
      0,
      p,
      style,
      0,
    );
    assert.equal(calls[1], '23)');
    assert.ok(Math.abs(calls[0] * 1.2 - 1) < 1e-9);
  }
});
