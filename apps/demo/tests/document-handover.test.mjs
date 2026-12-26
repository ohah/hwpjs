import assert from 'node:assert/strict';
import test from 'node:test';
import { createDocumentHandover } from '../src/document-handover.ts';
import { carryUnsaved, isUnsaved, settleUnsaved } from '../src/unsaved-document.ts';

const settled = () => new Promise((resolve) => setTimeout(resolve));
function page(shelf, capture, now = () => 1000) {
  const left = [];
  const store = {
    put: async (value) => void shelf.push(value),
    take: async () => shelf.pop(),
  };
  const handover = createDocumentHandover({
    store,
    capture,
    leave: (href) => left.push(href),
    now,
  });
  const click = (values = {}) => {
    const event = Object.assign(new Event('click', { cancelable: true }), { button: 0, ...values });
    const link = {
      href: '/demo/react/',
      getAttribute: () => values.current ?? null,
      ownerDocument: { defaultView: { location: { assign: (href) => left.push('ask ' + href) } } },
    };
    Object.defineProperty(event, 'target', { value: { closest: () => link } });
    handover.follow(event);
    return event.defaultPrevented;
  };
  return { handover, left, click };
}

test('다른 예제로 갈 때 연 문서가 함께 가고, 한 번만 꺼내진다', async () => {
  const shelf = [],
    document = { name: 'a.hwp', bytes: new Uint8Array([1]), unsaved: true };
  const from = page(shelf, async () => document);
  assert.equal(from.click(), true);
  await settled();
  assert.deepEqual(from.left, ['/demo/react/']);
  const to = page(
    shelf,
    async () => null,
    () => 2000,
  );
  const found = await to.handover.receive();
  assert.deepEqual([found.name, found.unsaved], ['a.hwp', true]);
  assert.equal(await to.handover.receive(), null);
});

test('새 탭으로 열거나 지금 예제를 누르면 그대로 두고, 넘길 수 없는 문서는 브라우저가 묻는다', async () => {
  const shelf = [],
    from = page(shelf, async () => {
      throw Error('ProtectedDocumentStays');
    });
  assert.equal(from.click({ metaKey: true }), false);
  assert.equal(from.click({ current: 'page' }), false);
  assert.equal(from.click(), true);
  await settled();
  assert.deepEqual([from.left, shelf], [['ask /demo/react/'], []]);
});

test('오래 남은 문서는 열지 않고, 넘겨받은 문서는 저장할 때까지 저장하지 않은 문서다', async () => {
  const shelf = [{ name: 'a.hwp', bytes: new Uint8Array(1), unsaved: true, at: 0 }];
  assert.equal(await page(shelf, null, () => 100_000).handover.receive(), null);
  const state = { documentId: 'd1', operationRevision: 0, savedOperationRevision: 0 };
  assert.equal(isUnsaved(state), false);
  carryUnsaved('d1');
  assert.equal(isUnsaved(state), true);
  settleUnsaved('d1');
  assert.equal(isUnsaved(state), false);
});
