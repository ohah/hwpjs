import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditorState, type StateData } from '../src/state/editor-state.ts';
import { captureHyperlinkOption, checkedHyperlinkUrl } from '../src/commands/hyperlink-options.ts';

function state(overrides: Partial<StateData> = {}) {
  const token = {
    editorId: 'e',
    documentId: 'd',
    generation: 1,
    operationRevision: 2,
    viewRevision: 3,
  };
  return new EditorState({
    ...token,
    status: 'ready',
    stateVersion: 4,
    nativeHistoryRevision: 5,
    nativeHistoryStats: { protocolVersion: 2 } as StateData['nativeHistoryStats'],
    content: {
      format: 'hwpx',
      paragraphs: [
        { section: 0, paragraph: 1, text: 'abc', editable: true, selectionOwner: 'section:0:body' },
      ],
    },
    selection: {
      ...token,
      format: 'hwpx',
      coordinateSpace: 'display',
      affinity: 'forward',
      owner: 'section:0:body',
      section: 0,
      paragraph: 1,
      startUnit: 0,
      endUnit: 2,
    },
    ...overrides,
  });
}

const link = {
  operation: 'retarget' as const,
  target: {
    section: 0,
    paragraph: 1,
    beginNode: 9,
    endNode: 12,
    beginId: 34,
    url: 'https://example.org',
  },
};

test('captures insertion selection text and independent history and selection revisions', () => {
  const captured = captureHyperlinkOption(state(), { operation: 'insert' });
  assert.equal(captured.operation, 'insert');
  assert.equal(captured.expectedText, 'ab');
  assert.equal(captured.revision, 5);
  assert.equal(captured.selectionVersion, 4);
});

test('accepts a stored table cell and refuses other nested owners', () => {
  const at = (owner: string) => {
    const base = state();
    return state({
      content: {
        format: 'hwpx',
        paragraphs: [
          { section: 0, paragraph: 1, text: 'abc', editable: true, selectionOwner: owner },
        ],
      },
      selection: { ...(base.selection as object), owner } as StateData['selection'],
    });
  };
  assert.equal(
    captureHyperlinkOption(at('section:0:table:13:list:20'), { operation: 'insert' }).expectedText,
    'ab',
  );
  for (const owner of ['section:0:header:3', 'section:0:table:13:list:20:drawing:4'])
    assert.throws(
      () => captureHyperlinkOption(at(owner), { operation: 'insert' }),
      /HyperlinkRequiresSelection/,
    );
});

test('copies the exact physical hyperlink identity and rejects a different paragraph', () => {
  const option = { ...link, target: { ...link.target } };
  const captured = captureHyperlinkOption(state(), option);
  assert.equal(captured.operation, 'retarget');
  option.target.endNode++;
  assert.deepEqual(captured.target, link.target);
  assert.throws(
    () =>
      captureHyperlinkOption(state(), {
        ...link,
        target: { ...link.target, paragraph: 2 },
      }),
    /UnsupportedHyperlinkTarget/,
  );
});

test('refuses stale, read-only and recovery-required contexts', () => {
  assert.throws(
    () => captureHyperlinkOption(state({ operationRevision: 9 }), link),
    /HyperlinkRequiresSelection/,
  );
  for (const disabled of [
    state({ capabilities: { readOnly: true } }),
    state({ historyRecoveryRequired: true }),
  ])
    assert.throws(
      () => captureHyperlinkOption(disabled, link),
      /HyperlinkRequiresEditableDocument/,
    );
});

test('validates web addresses without rewriting their source spelling', () => {
  assert.equal(
    checkedHyperlinkUrl('https://Example.org/%ed%95%9c%ea%b8%80?q=a&b=c'),
    'https://Example.org/%ed%95%9c%ea%b8%80?q=a&b=c',
  );
  for (const url of [
    'file:///tmp/a',
    'https://user@example.org',
    'https://example.org/a;b',
    'https://example.org/a\n',
  ])
    assert.throws(() => checkedHyperlinkUrl(url));
});

test('uses the Native host, port and URI suffix profile', () => {
  for (const url of [
    'https://x:65535/a%20b?mode=one&view=two#section',
    'http://xn--fsqu00a.example./p[1]',
    'https://localhost:0/',
  ]) {
    assert.equal(checkedHyperlinkUrl(url), url);
  }
  for (const url of [
    'https://:',
    'https://.',
    'https://a..example',
    'https://a.example:65536',
    'HTTPS://a.example',
    'http://[::1]',
    'http://user@a.example',
    'http://a.example/a%z0',
    'http://a.example/a^',
    'http://a.example/a|b',
    'http://한글.example',
    'http://a.example/a\n',
  ]) {
    assert.throws(() => checkedHyperlinkUrl(url), /InvalidHyperlinkUrl/);
  }
});
