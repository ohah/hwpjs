import type { HeadlessEditor, SelectionFormatting } from '@hwpjs/core';
import type { CharacterShapeDraft } from './character-shape-port.ts';
import { captureFormattingPresentation, chosenFormatting } from './surface-formatting-capture.ts';
import type { SurfaceFormattingHost, SurfaceFormattingIntent } from './surface-formatting-port.ts';

/** 고른 글이 없는 커서. 창에서 정한 모양은 문서를 바꾸지 않고 다음에 입력할 글자에 쓰인다. */
export interface CaretShapeTarget {
  readonly observation: SelectionFormatting;
  /** 창을 닫은 뒤에 부른다. 바꿀 것이 없으면 false. */
  apply(draft: CharacterShapeDraft): boolean;
  /** 창을 닫은 뒤에도 커서가 그 자리에 있는가. */
  kept(): boolean;
}
type GetHost = (() => SurfaceFormattingHost | undefined) | undefined;

function intentsOf(draft: CharacterShapeDraft, now: SelectionFormatting) {
  const intents: SurfaceFormattingIntent[] = [];
  const { size, bold, italic } = draft.properties ?? {};
  const properties = {
    ...(size !== undefined && size !== now.size && { size }),
    ...(bold !== undefined && bold !== now.bold && { bold }),
    ...(italic !== undefined && italic !== now.italic && { italic }),
  };
  if (Object.keys(properties).length) intents.push({ kind: 'character-properties', properties });
  if (draft.color !== undefined && draft.color.toLowerCase() !== now.textColor)
    intents.push({ kind: 'text-color', color: draft.color.toLowerCase() });
  if (draft.font) intents.push({ kind: 'font-name', ...draft.font });
  if (draft.underline !== undefined)
    intents.push({ kind: 'underline', underlineKind: draft.underline });
  if (draft.strike !== undefined && draft.strike !== now.strike)
    intents.push({ kind: 'strike', enabled: draft.strike });
  return intents;
}

export function captureCaretShapeTarget(
  editor: Pick<HeadlessEditor, 'getEditorState'>,
  getHost: GetHost,
): CaretShapeTarget | null {
  const capture = () => {
    const { capture: own } = captureFormattingPresentation(editor, getHost);
    return own?.mode === 'typing' ? own : null;
  };
  const place = chosenFormatting(editor.getEditorState(), getHost).target;
  const observation = capture()?.observation;
  if (!observation || !place) return null;
  return Object.freeze({
    observation,
    apply(draft: CharacterShapeDraft) {
      const intents = intentsOf(draft, observation);
      // A capture is good for one request.
      for (const intent of intents)
        if (capture()?.request(intent) !== true) throw Error('StaleFormattingSelection');
      return intents.length > 0;
    },
    kept() {
      const now = chosenFormatting(editor.getEditorState(), getHost).target;
      return (
        now?.section === place.section &&
        now.paragraph === place.paragraph &&
        now.startUnit === place.startUnit &&
        now.endUnit === place.endUnit
      );
    },
  });
}
