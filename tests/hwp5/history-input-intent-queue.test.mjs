import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistoryInputIntentQueue } from '../../web/preview/history-input-intent-queue.mjs';
const tick = () => new Promise((resolve) => queueMicrotask(resolve));

test('보류 FIFO와 composition 객체 identity 및 clear 세대를 유지한다', async () => {
  let ready = false;
  const seen = [];
  const queue = createHistoryInputIntentQueue({
    ready: () => ready,
    history: (operation) => {
      seen.push(operation);
      return true;
    },
    input: (entry) => {
      seen.push(entry.data);
      return true;
    },
    error: (e) => {
      throw e;
    },
  });
  queue.history('undo');
  const token = queue.composition();
  queue.history('redo');
  assert.equal(queue.completeComposition({ ...token }, '가'), false);
  assert.equal(queue.completeComposition(token, '가'), true);
  ready = true;
  queue.wake();
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(seen, ['undo', '가', 'redo']);
  assert.equal(queue.completeComposition(token, '나'), false);
  ready = false;
  const stale = queue.composition();
  queue.clear();
  assert.equal(queue.completeComposition(stale, '다'), false);
  assert.equal(queue.size, 0);
});

test('입력이 돌려준 명령도 끝날 때까지 뒤 입력을 세운다', async () => {
  let finish;
  const seen = [];
  const queue = createHistoryInputIntentQueue({
    ready: () => true,
    history: () => true,
    input: (entry) => {
      seen.push(entry.data);
      return entry.data === 'Tab' ? () => new Promise((resolve) => (finish = resolve)) : true;
    },
    error: (cause) => {
      throw cause;
    },
  });
  const settle = async () => {
    for (let i = 0; i < 8; i++) await tick();
  };
  queue.input('navigation', 'Tab');
  queue.input('insertText', '가');
  await settle();
  assert.deepEqual([seen, queue.running, queue.size], [['Tab'], true, 1]);
  finish();
  await settle();
  assert.deepEqual([seen, queue.running, queue.size], [['Tab', '가'], false, 0]);
});

test('명령은 앞뒤 입력 사이에서 실행하고 끝날 때까지 뒤 입력을 세운다', async () => {
  let ready = false,
    finish;
  const seen = [],
    errors = [];
  const queue = createHistoryInputIntentQueue({
    ready: () => ready,
    history: (operation) => seen.push(operation) > 0,
    input: (entry) => seen.push(entry.data) > 0,
    error: (cause) => errors.push(cause.message),
  });
  const settle = async () => {
    for (let i = 0; i < 8; i++) await tick();
  };
  queue.input('insertText', '가');
  assert.equal(
    queue.command(() => {
      seen.push('굵게');
      return new Promise((resolve) => (finish = resolve));
    }),
    true,
  );
  queue.input('insertText', '나');
  assert.equal(queue.command(null), false);
  assert.deepEqual(seen, []);
  ready = true;
  queue.wake();
  await settle();
  assert.deepEqual(seen, ['가', '굵게']);
  assert.equal(queue.running, true);
  finish();
  await settle();
  assert.deepEqual(seen, ['가', '굵게', '나']);
  assert.equal(queue.running, false);
  assert.equal(queue.size, 0);
  // 실패한 명령은 알리기만 하고, 이미 친 글자는 남긴다.
  ready = false;
  for (const run of [
    () => {
      throw Error('동기 실패');
    },
    () => Promise.reject(Error('비동기 실패')),
  ])
    queue.command(run);
  queue.input('insertText', '다');
  ready = true;
  queue.wake();
  await settle();
  assert.deepEqual(errors, ['동기 실패', '비동기 실패']);
  assert.equal(seen.at(-1), '다');
  // 지운 대기열의 명령이 늦게 끝나도 새 세대를 깨우지 않는다.
  let late;
  queue.command(() => new Promise((resolve) => (late = resolve)));
  await settle();
  queue.clear();
  assert.equal(queue.running, false);
  ready = false;
  queue.input('insertText', '라');
  late();
  await settle();
  assert.equal(seen.at(-1), '다');
  assert.equal(queue.size, 1);
});

test('active는 size에만 포함하고 capacity 및 단위 예산은 기존 규칙을 유지한다', () => {
  let ready = true;
  const queue = createHistoryInputIntentQueue({
    maxOperations: 1,
    maxUnits: 2,
    ready: () => ready,
    history: () => {
      ready = false;
      return true;
    },
    input: () => true,
    error: (e) => {
      throw e;
    },
  });
  assert.equal(queue.history('undo'), true);
  assert.equal(queue.size, 1);
  assert.equal(queue.hasCapacity, true);
  assert.equal(queue.input('insertText', 'ab'), true);
  assert.equal(queue.size, 2);
  assert.equal(queue.input('insertText', 'c'), false);
  queue.clear();
  assert.equal(queue.size, 0);
});

test('callback 안 clear와 새 입력은 이전 세대의 후처리로 지우지 않는다', async () => {
  let ready = false;
  const seen = [];
  const queue = createHistoryInputIntentQueue({
    ready: () => ready,
    history: () => {
      queue.clear();
      queue.input('insertText', 'new');
      return true;
    },
    input: (entry) => {
      seen.push(entry.data);
      return true;
    },
    error: (e) => {
      throw e;
    },
  });
  queue.history('undo');
  ready = true;
  queue.wake();
  await tick();
  queue.wake();
  await tick();
  assert.deepEqual(seen, ['new']);
});

test('미완료 composition이 head이면 뒤 history는 완료 전 실행하지 않는다', async () => {
  const seen = [];
  const queue = createHistoryInputIntentQueue({
    ready: () => true,
    history: (op) => {
      seen.push(op);
      return true;
    },
    input: (entry) => {
      seen.push(entry.data);
      return true;
    },
    error: (e) => {
      throw e;
    },
  });
  const token = queue.composition();
  queue.history('undo');
  await tick();
  assert.deepEqual(seen, []);
  assert.equal(queue.size, 2);
  assert.equal(queue.completeComposition(token, '가'), true);
  for (let i = 0; i < 4; i++) await tick();
  assert.deepEqual(seen, ['가', 'undo']);
});

test('clear 전 microtask는 새 세대 예약을 해제하지 않는다', async () => {
  let ready = false;
  const seen = [];
  const queue = createHistoryInputIntentQueue({
    ready: () => ready,
    history: (op) => {
      seen.push(op);
      return true;
    },
    input: () => true,
    error: (e) => {
      throw e;
    },
  });
  queue.history('undo');
  queue.wake();
  queue.clear();
  queue.history('redo');
  queue.wake();
  ready = true;
  await tick();
  await tick();
  assert.deepEqual(seen, ['redo']);
  assert.equal(queue.size, 0);
});

test('모든 소모 및 clear token은 재완료할 수 없으며 잘못된 token은 false다', async () => {
  let ready = false;
  const queue = createHistoryInputIntentQueue({
    ready: () => ready,
    history: () => true,
    input: () => true,
    error: (e) => {
      throw e;
    },
  });
  queue.history('undo');
  assert.equal(queue.completeComposition(undefined, 'x'), false);
  assert.equal(queue.completeComposition(null, 'x'), false);
  queue.clear();
  const tokens = Array.from({ length: 16 }, () => queue.composition());
  for (const token of tokens) assert.equal(queue.completeComposition(token, 'x'), true);
  ready = true;
  queue.wake();
  for (let i = 0; i < 20; i++) await tick();
  for (const token of tokens) assert.equal(queue.completeComposition(token, 'x'), false);
  ready = false;
  const cleared = Array.from({ length: 16 }, () => queue.composition());
  queue.clear();
  for (const token of cleared) assert.equal(queue.completeComposition(token, 'x'), false);
});

test('반복 complete의 기존 누적 예산은 관측만 하고 변경하지 않는다', () => {
  const queue = createHistoryInputIntentQueue({
    ready: () => false,
    maxUnits: 3,
    history: () => true,
    input: () => true,
    error: (e) => {
      throw e;
    },
  });
  const token = queue.composition();
  assert.equal(queue.completeComposition(token, 'ab'), true);
  assert.equal(queue.completeComposition(token, 'x'), true);
  assert.equal(queue.completeComposition(token, 'y'), false);
  queue.clear();
});

test('밖에서 시작한 편집은 대기열에 자리를 남기지 않고 뒤 입력만 세운다', async () => {
  let ready = true,
    finish;
  const seen = [];
  const queue = createHistoryInputIntentQueue({
    ready: () => ready,
    history: () => true,
    input: (entry) => seen.push(entry.data) > 0,
    error: (cause) => {
      throw cause;
    },
  });
  const settle = async () => {
    for (let i = 0; i < 8; i++) await tick();
  };
  // The page may be busy with the very edit that is held.
  ready = false;
  assert.equal(queue.hold(new Promise((resolve) => (finish = resolve))), true);
  assert.deepEqual([queue.running, queue.size], [true, 0]);
  assert.equal(queue.hold(Promise.resolve()), false);
  queue.input('insertText', '가');
  ready = true;
  await settle();
  assert.deepEqual(seen, []);
  finish();
  await settle();
  assert.deepEqual([seen, queue.running, queue.size], [['가'], false, 0]);
});
