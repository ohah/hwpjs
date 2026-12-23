import { test, expect } from 'bun:test';
import * as core from '@hwpjs/core';
import { createParagraphShapeTool } from '../src/paragraph-shape-tool.ts';
import { createCharacterShapePort } from '../src/character-shape-port.ts';
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const reasons = {
  characterAvailableReason: null,
  underlineAvailableReason: null,
  strikeAvailableReason: null,
  textColorAvailableReason: null,
  fontNameAvailableReasons: {},
  paragraphAvailableReason: null,
  shapeAvailableReason: null as string | null,
};
/** 여러 문단을 고른 화면. Core 선택은 비어 있고 화면만 범위를 안다. */
function fixture(options: { unavailable?: string; staleRequest?: boolean } = {}) {
  let state: any = {
    status: 'ready',
    documentId: 'doc',
    generation: 1,
    stateVersion: 1,
    selection: null,
    token: {},
    content: { format: 'hwpx', paragraphs: [] },
  };
  const calls = { bound: [] as unknown[], queries: [] as any[], prepared: [] as any[], focus: 0 };
  let selected = true,
    settled = false;
  const aggregate = {
    'paragraph.alignment': { state: 'mixed', writable: true },
    'paragraph.margins.left': {
      state: 'known',
      value: 2000,
      unit: 'half-HWPUNIT',
      writable: true,
    },
    'character.bold': { state: 'mixed', writable: true },
  };
  const fields = Object.fromEntries(
    Object.keys(aggregate).map((field) => [field, { readable: true, writable: true }]),
  );
  const binding = { session: 's', revision: 0 };
  const host: any = {
    captureSelectionFormatting: () =>
      selected && {
        state,
        observation: { align: 'mixed', bold: 'mixed', strike: false, fontNames: {} },
        reasons: { ...reasons, shapeAvailableReason: options.unavailable ?? null },
        current: () => selected,
        bindDialog(element: unknown) {
          calls.bound.push(element);
          return true;
        },
        async queryFormatting(names: readonly string[], character: boolean) {
          calls.queries.push([names, character]);
          return {
            schemaVersion: 1,
            binding,
            targets: [{ ref: 'a' }, { ref: 'b' }],
            observations: { aggregate },
          };
        },
        async prepare(intent: unknown) {
          calls.prepared.push(intent);
          return true;
        },
        request: () => !options.staleRequest,
        settledCurrent: () => settled,
        async settle() {
          state = { ...state, stateVersion: 2 };
          settled = true;
          return { result: { status: 'committed-with-snapshot', state }, current: true };
        },
      },
  };
  const editor: any = {
    getEditorState: () => state,
    registerStateListener: () => () => {},
    getFormattingCapabilities: async () => ({
      atomic: true,
      binding,
      fields,
      selectionAdmissionFence: {
        version: 1,
        epoch: 'stateVersion',
        commands: ['APPLY_FORMATTING_PATCH'],
      },
    }),
    queryFormatting: () => {
      throw Error('문단 하나짜리 조회를 쓰면 안 된다');
    },
    dispatchCommand: () => {
      throw Error('문단 하나짜리 명령을 쓰면 안 된다');
    },
    update: async (run: () => void) => run(),
  };
  return {
    editor,
    host,
    calls,
    unselect() {
      selected = false;
    },
  };
}
function paragraphTool(f: ReturnType<typeof fixture>) {
  const element = {};
  let callbacks: any, model: any;
  const tool = createParagraphShapeTool({
    root: { ownerDocument: { querySelector: () => null } } as any,
    editor: f.editor,
    core,
    getHost: () => f.host,
    onClose: () => f.calls.focus++,
    createView: ((_root: unknown, value: any) => {
      callbacks = value;
      return {
        element,
        update: (value: any) => (model = value),
        isComposing: () => false,
        dispose() {},
      };
    }) as any,
  });
  return { tool, element, callbacks: () => callbacks, model: () => model };
}
test('여러 문단을 고르면 문단 모양 창을 열고 모든 문단을 한 번에 바꾼다', async () => {
  const f = fixture(),
    p = paragraphTool(f);
  expect(p.tool.presentation()).toEqual({ enabled: true, reason: null, surfaceSelection: true });
  p.tool.action('paragraph-properties');
  expect(f.calls.bound).toEqual([p.element]);
  await settle();
  expect(f.calls.queries.length).toBe(1);
  expect(f.calls.queries[0][1]).toBe(false);
  expect(p.model().captured.result.targets.length).toBe(2);
  p.callbacks().field('paragraph.alignment', 'CENTER');
  p.callbacks().field('paragraph.margins.left', 3000);
  p.callbacks().apply();
  await settle();
  expect(f.calls.prepared).toEqual([
    {
      kind: 'patch',
      patch: { paragraph: { alignment: 'CENTER', margins: { left: 3000 } } },
    },
  ]);
  // 적용한 뒤에도 같은 범위가 골라져 있으므로 본문으로 돌아간다.
  expect(f.calls.focus).toBe(1);
  p.tool.dispose();
});
test('취소하면 고른 범위로 돌아가고 아무것도 보내지 않는다', async () => {
  const f = fixture(),
    p = paragraphTool(f);
  p.tool.action('paragraph-properties');
  await settle();
  p.callbacks().cancel();
  expect(f.calls.focus).toBe(1);
  expect(f.calls.prepared).toEqual([]);
  p.tool.dispose();
});
test('쓸 수 없는 범위와 사라진 선택은 창을 열지 않는다', () => {
  const pending = paragraphTool(fixture({ unavailable: 'AtomicCapabilitiesPending' }));
  expect(pending.tool.presentation()).toEqual({ enabled: false, reason: 'MissingSelection' });
  const f = fixture(),
    p = paragraphTool(f);
  f.unselect();
  expect(p.tool.presentation()).toEqual({ enabled: false, reason: 'MissingSelection' });
});
test('글자 모양은 글이 있는 문단만 읽고 접수되지 않은 변경을 성공으로 알리지 않는다', async () => {
  for (const staleRequest of [false, true]) {
    const f = fixture({ staleRequest });
    const port = createCharacterShapePort(f.editor, () => f.host);
    expect(port.unavailable()).toBeUndefined();
    const observation = port.capture();
    expect(observation.range).toBeTruthy();
    await port.prepare(observation);
    expect(f.calls.queries[0][1]).toBe(true);
    const answer = await port.apply(observation, { properties: { bold: true } }, () => true);
    expect(f.calls.prepared).toEqual([{ kind: 'patch', patch: { character: { bold: true } } }]);
    expect(answer).toEqual(
      staleRequest
        ? { kind: 'rejected', error: 'StaleFormattingSelection' }
        : ({ kind: 'command', result: expect.anything() } as any),
    );
  }
});
