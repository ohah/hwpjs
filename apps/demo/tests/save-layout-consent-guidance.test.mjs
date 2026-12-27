// Real save policy and verbatim controller save block. Fake DOM/editor; no full mount, browser or Native.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { Document, all } from './fake-dom.mjs';
const sourceRoot = new URL(
  process.env.HWPJS_SAVE_TEST_VARIANT === 'preimage' ? '../../../../preimage/' : '../../../',
  import.meta.url,
);
const { mountSavePolicy } = await import(new URL('apps/demo/src/save-policy.ts', sourceRoot));
const controller = stripTypeScriptTypes(
  fs.readFileSync(new URL('apps/demo/src/demo-controller.ts', sourceRoot), 'utf8'),
);
const marker = "    if (action.command !== 'save') throw Error('UnsupportedDemoAction');";
assert.equal(controller.split(marker).length, 2, 'unique real save branch');
const tail = controller.split(marker)[1];
assert.equal(tail.split('\n  }\n  const shell = createDemoShell').length, 2, 'unique branch end');
const saveBody = tail.split('\n  }\n  const shell = createDemoShell')[0];
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const runSave = new AsyncFunction(
  'editor',
  'savePolicy',
  'closed',
  'note',
  'root',
  'filename',
  'documentDownloadName',
  'URL',
  'Blob',
  'setTimeout',
  'confirmLayoutSave',
  'settleUnsaved',
  // Include the controller's closing brace and its save/download helpers.
  'return save(); async function save() {' + saveBody + '\n}',
);
function harness() {
  const doc = new Document(),
    root = doc.createElement('main'),
    effects = [],
    calls = [],
    notes = [],
    settled = [],
    listeners = new Set();
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const node = create(tag);
    node.closest = (selector) => {
      for (let n = node; n; n = n.parentElement)
        if (
          (selector === 'label' && n.tagName === 'LABEL') ||
          (selector === 'details' && n.tagName === 'DETAILS') ||
          (selector === '[hidden]' && n.hidden)
        )
          return n;
      return null;
    };
    node.focus = (options) => {
      doc.activeElement = node;
      effects.push(['focus', options]);
    };
    node.scrollIntoView = (options) => effects.push(['scroll', options]);
    node.click = () => effects.push(['download', node.download]);
    return node;
  };
  let state = { documentId: 'doc-a', status: 'ready', content: { format: 'hwp5' } };
  let stateReadable = true,
    savedBlob,
    asked = 0,
    answer = () => assert.fail('nothing to ask');
  let behavior = async () => {
    throw new Error('LayoutReflowRequired');
  };
  const editor = {
    getEditorState: () => {
      assert.equal(stateReadable, true, 'disposed state must not be read');
      return state;
    },
    registerStateListener(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    save: async (options) => {
      calls.push(structuredClone(options));
      return behavior(options);
    },
  };
  const policy = mountSavePolicy(root, editor);
  const input = all(root, (n) => n.dataset.role === 'allow-stale-layout')[0];
  const unprotected = all(root, (n) => n.dataset.role === 'allow-unprotected-output')[0];
  const url = {
    createObjectURL(blob) {
      savedBlob = blob;
      effects.push(['url']);
      return 'blob:fake';
    },
    revokeObjectURL(value) {
      effects.push(['revoke', value]);
    },
  };
  return {
    doc,
    root,
    policy,
    input,
    unprotected,
    calls,
    effects,
    notes,
    settled,
    listeners,
    setState(patch, publish = true) {
      state = { ...state, ...patch };
      if (publish) for (const fn of listeners) fn(state);
    },
    setBehavior(fn) {
      behavior = fn;
    },
    forbidStateReads() {
      stateReadable = false;
    },
    onAsk(fn) {
      answer = fn;
    },
    get asked() {
      return asked;
    },
    get savedBlob() {
      return savedBlob;
    },
    run(closed = false) {
      return runSave(
        editor,
        policy,
        closed,
        (text) => notes.push(text),
        root,
        'sample.hwp',
        (name, format) => {
          assert.equal(format, state.content.format);
          return name;
        },
        url,
        Blob,
        (callback) => callback(),
        async () => {
          asked++;
          return answer();
        },
        (id) => settled.push(id),
      );
    },
  };
}
function deferred() {
  let reject;
  const promise = new Promise((resolve, no) => {
    reject = no;
  });
  return { promise, reject };
}
function assertUntouched(h) {
  assert.equal(h.input.checked, false);
  assert.deepEqual(h.effects, []);
  assert.deepEqual(h.notes, []);
  assert.equal(h.calls.length, 1);
}

const asking = '저장하기 전에 줄 배치 안내를 확인하세요.';
const laidOutAgain = async (options) => {
  if (!options.allowStaleLayout) throw new Error('LayoutReflowRequired');
  return { bytes: Uint8Array.of(1, 2), format: 'hwp5', documentId: 'doc-a' };
};

test('one answer saves the file, and the same document does not ask again', async () => {
  const h = harness();
  h.setBehavior(laidOutAgain);
  h.onAsk(() => {
    assert.equal(h.input.checked, false);
    assert.deepEqual(h.effects, []);
    return true;
  });
  await h.run();
  assert.deepEqual(h.calls, [
    { allowStaleLayout: false, allowUnprotectedOutput: false },
    { allowStaleLayout: true, allowUnprotectedOutput: false },
  ]);
  assert.equal(h.input.checked, true);
  assert.deepEqual(h.notes, [asking, '파일을 저장했습니다.']);
  await h.run();
  assert.equal(h.asked, 1);
  assert.deepEqual(h.settled, ['doc-a', 'doc-a']);
  assert.equal(h.calls.length, 3);
  assert.equal(h.effects.filter((effect) => effect[0] === 'download').length, 2);
  h.setState({ documentId: 'doc-b' });
  assert.equal(h.input.checked, false);
  h.policy.dispose();
});

test('a declined save downloads nothing and keeps the choice unset', async () => {
  const h = harness();
  h.setBehavior(laidOutAgain);
  h.onAsk(() => false);
  await h.run();
  assert.equal(h.calls.length, 1);
  assert.equal(h.input.checked, false);
  assert.deepEqual(h.effects, []);
  assert.deepEqual(h.notes, [asking, '저장을 취소했습니다.']);
  h.policy.dispose();
});

test('an answer for a document that is no longer open saves nothing', async () => {
  for (const change of [
    (h) => h.setState({ documentId: 'doc-b' }),
    (h) => h.setState({ status: 'loading' }, false),
    (h) => h.policy.dispose(),
  ]) {
    const h = harness();
    h.setBehavior(laidOutAgain);
    h.onAsk(() => {
      change(h);
      return true;
    });
    await assert.rejects(h.run(), /LayoutReflowRequired/);
    assert.deepEqual(h.notes.splice(0), [asking]);
    assertUntouched(h);
    h.policy.dispose();
  }
});

for (const error of [
  new Error('NativeRefused'),
  new Error('prefix LayoutReflowRequired'),
  'LayoutReflowRequired',
  { message: 'LayoutReflowRequired' },
])
  test('other errors preserve original rejection identity: ' + String(error), async () => {
    const h = harness();
    h.setBehavior(async () => {
      throw error;
    });
    await assert.rejects(h.run(), (value) => value === error);
    assertUntouched(h);
    h.policy.dispose();
  });

const refusals = [
  ['HWPX', (h) => h.setState({ content: { format: 'hwpx' } })],
  ['missing format', (h) => h.setState({ content: {} })],
  ['loading', (h) => h.setState({ status: 'loading' })],
  ['error status', (h) => h.setState({ status: 'error' })],
  [
    'disabled checkbox',
    (h) => {
      h.input.disabled = true;
    },
  ],
  [
    'hidden label',
    (h) => {
      h.input.parentElement.hidden = true;
    },
  ],
  ['missing document', (h) => h.setState({ documentId: null })],
];
for (const [name, setup] of refusals)
  test(name + ' preserves the generic error path without focus or download', async () => {
    const h = harness();
    setup(h);
    const error = new Error('LayoutReflowRequired');
    h.setBehavior(async () => {
      throw error;
    });
    await assert.rejects(h.run(), (value) => value === error);
    assertUntouched(h);
    h.policy.dispose();
  });

for (const [name, change] of [
  ['document replacement', (h) => h.setState({ documentId: 'doc-b' })],
  ['loading without listener notification', (h) => h.setState({ status: 'loading' }, false)],
  [
    'format changed without listener notification',
    (h) => h.setState({ content: { format: 'hwpx' } }, false),
  ],
  [
    'policy disposal',
    (h) => {
      h.policy.dispose();
      h.forbidStateReads();
    },
  ],
])
  test('awaited rejection after ' + name + ' never asks about a stale document', async () => {
    const h = harness(),
      pending = deferred(),
      error = new Error('LayoutReflowRequired');
    h.setBehavior(() => pending.promise);
    const running = h.run();
    change(h);
    pending.reject(error);
    await assert.rejects(running, (value) => value === error);
    assertUntouched(h);
    h.policy.dispose();
  });

test('closed controller preserves rejection and never asks', async () => {
  const h = harness();
  h.policy.refusedForLayout = () => assert.fail('a closed controller must not ask');
  await assert.rejects(h.run(true), /LayoutReflowRequired/);
  assertUntouched(h);
  h.policy.dispose();
});

for (const format of ['hwp5', 'hwpx'])
  test(
    format + ' successful save retains filename, bytes, single download and success status',
    async () => {
      const h = harness();
      h.setState({ content: { format } });
      h.setBehavior(async () => ({ bytes: Uint8Array.of(1, 2), format, documentId: 'doc-a' }));
      await h.run();
      assert.equal(h.calls.length, 1);
      assert.equal(h.input.checked, false);
      assert.deepEqual(h.effects, [['url'], ['download', 'sample.hwp'], ['revoke', 'blob:fake']]);
      assert.deepEqual(h.notes, ['파일을 저장했습니다.']);
      assert.deepEqual(h.settled, ['doc-a']);
      assert.deepEqual(new Uint8Array(await h.savedBlob.arrayBuffer()), Uint8Array.of(1, 2));
      assert.equal(h.savedBlob.type, 'application/octet-stream');
      h.policy.dispose();
    },
  );

test('per-document and encryption consent visibility, disabled states and disposal contract remain intact', () => {
  const h = harness();
  h.input.checked = true;
  h.unprotected.checked = true;
  h.setState({ content: { format: 'hwp5', passwordProtectionRemoved: true } });
  assert.deepEqual(h.policy.options(), { allowStaleLayout: true, allowUnprotectedOutput: true });
  h.setState({ status: 'loading' });
  assert.equal(h.input.disabled, true);
  assert.equal(h.unprotected.disabled, true);
  assert.deepEqual(h.policy.options(), { allowStaleLayout: false, allowUnprotectedOutput: false });
  h.setState({ documentId: 'doc-b', status: 'ready', content: { format: 'hwpx' } });
  assert.equal(h.input.checked, false);
  assert.equal(h.unprotected.checked, false);
  assert.equal(h.input.parentElement.hidden, true);
  assert.equal(h.unprotected.parentElement.hidden, true);
  h.policy.dispose();
  assert.equal(h.listeners.size, 0);
  assert.equal(h.root.children.length, 0);
});
