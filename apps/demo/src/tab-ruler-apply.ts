import type { HeadlessEditor, SelectionTarget } from '@hwpjs/core';
import type { createControlInsertTool } from './control-insert-tool.ts';
import type { RulerTab, RulerTabs } from './tab-ruler-model.ts';

type Tool = ReturnType<typeof createControlInsertTool>;

/** 커서가 있는 문단의 탭을 모두 바꾼다. 커서는 있던 자리에 남는다. */
export const createRulerTabs =
  (options: {
    editor: Pick<HeadlessEditor, 'getEditorState'>;
    insert: Tool['insertAt'];
    moveCaret: Tool['moveCaret'];
  }) =>
  async (stops: readonly RulerTab[], { autoLeft, autoRight }: RulerTabs): Promise<boolean> => {
    const at = options.editor.getEditorState().selection as SelectionTarget | null | undefined;
    if (!at || !Number.isInteger(at.paragraph)) return false;
    const place = { section: at.section!, paragraph: at.paragraph!, unit: at.startUnit ?? 0 };
    const tabStop = { stops, autoLeft, autoRight };
    const done = await options.insert(place, { kind: 'tab-stop', tabStop }, '');
    if (done) await options.moveCaret(place).catch(() => {});
    return done;
  };
