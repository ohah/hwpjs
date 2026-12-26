import assert from 'node:assert/strict';
import test from 'node:test';
import { createReadingText, paragraphsBetween } from '../src/reading-text.ts';

const row = (paragraph, y, more) => ({
  kind: 'text',
  section: 0,
  paragraph,
  y,
  height: 10,
  ...more,
});
test('화면에 걸친 줄의 문단을 한 번씩 읽을 글로 둔다', () => {
  const texts = ['위', '제목', '\ufffc', '긴 글', '아래'];
  const rows = [
    row(0, 0),
    row(1, 50),
    row(2, 60),
    { kind: 'image', y: 60, height: 10 },
    row(3, 70),
    row(3, 80),
    row(4, 200),
  ];
  assert.deepEqual(
    paragraphsBetween(rows, 40, 100, (item) => texts[item.paragraph]),
    ['제목', '긴 글'],
  );
});

test('글은 화면이 쉴 때 한 번 바뀌고, 같은 글이면 그대로 둔다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let changes = 0,
    lines = ['가'],
    kept = [];
  const element = () => ({
    setAttribute() {},
    remove: () => (kept = null),
    replaceChildren: (...next) => (changes++, (kept = next.map((one) => one.textContent))),
  });
  const canvas = { ownerDocument: { createElement: element }, append() {} };
  const reading = createReadingText({ canvas, label: '문서', lines: () => lines });
  reading.refresh();
  t.mock.timers.tick(300);
  reading.refresh();
  t.mock.timers.tick(300);
  assert.equal(changes, 0);
  t.mock.timers.tick(100);
  assert.deepEqual(kept, ['가']);
  reading.refresh();
  t.mock.timers.tick(400);
  lines = ['가', '나'];
  reading.refresh();
  t.mock.timers.tick(400);
  assert.deepEqual([changes, kept], [2, ['가', '나']]);
  reading.close();
  assert.equal(kept, null);
});
