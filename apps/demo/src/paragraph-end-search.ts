import {
  REPLACE_TEXT_RANGES_COMMAND,
  findTextStretches,
  type HeadlessEditor,
  type TextMatchOptions,
  type TextStretch,
} from '@hwpjs/core';
// @ts-ignore 문단이 든 본문·셀·글상자를 가리는 기존 규칙이다.
import { paragraphSelectionOwner } from '../../../web/preview/paragraph-selection.mjs';
import type { BodyPlace } from '../../../packages/vanilla/src/new-drawing.ts';

export interface ParagraphEndSearchHost {
  getTextSelection?(): { anchor: BodyPlace; focus: BodyPlace } | null;
  selectText?(anchor: BodyPlace, focus: BodyPlace): Promise<boolean>;
}
/** 한글처럼 `^n`은 문단 끝, `^t`는 탭이다. */
export const readSigns = (text: string) =>
  text.replace(/\^[nt]/g, (sign) => (sign === '^n' ? '\n' : '\t'));
/** 문단 끝이나 탭이 든 글은 이 찾기가 맡는다. */
export const holdsSigns = (...texts: readonly string[]) =>
  texts.some((text) => /[\n\t]/.test(text));

const inOrder = (a: BodyPlace, b: BodyPlace) =>
  a.section - b.section || a.paragraph - b.paragraph || a.unit - b.unit;
const startOf = ({ section, first, startUnit }: TextStretch): BodyPlace => ({
  section,
  paragraph: first,
  unit: startUnit,
});
const endOf = ({ section, last, endUnit }: TextStretch): BodyPlace => ({
  section,
  paragraph: last,
  unit: endUnit,
});

/** 문단 끝을 넣은 찾기와 바꾸기. 찾은 자리는 여러 문단에 걸친 선택으로 보인다. */
export function createParagraphEndSearch(
  editor: HeadlessEditor,
  host: () => ParagraphEndSearchHost | undefined,
) {
  /** 지금 선택의 두 끝을 문서 순서로 준다. */
  const selected = () => {
    const points = host()?.getTextSelection?.();
    return points ? [points.anchor, points.focus].sort(inOrder) : null;
  };
  return {
    selected,
    /** 찾은 자리가 그대로 선택되어 있으면 그 자리다. */
    current(query: string, match: TextMatchOptions): TextStretch | null {
      const now = selected();
      return now
        ? (findTextStretches(editor.getEditorState(), query, match).find(
            (row) => !inOrder(startOf(row), now[0]) && !inOrder(endOf(row), now[1]),
          ) ?? null)
        : null;
    },
    async find(
      query: string,
      match: TextMatchOptions,
      backward: boolean,
      wrap: boolean,
    ): Promise<'selected' | 'edge' | 'not-found' | 'unavailable'> {
      const found = findTextStretches(editor.getEditorState(), query, match);
      if (!found.length) return 'not-found';
      const now = selected();
      const next = !now
        ? found.at(backward ? -1 : 0)
        : backward
          ? found.findLast((row) => inOrder(endOf(row), now[0]) <= 0)
          : found.find((row) => inOrder(startOf(row), now[1]) >= 0);
      const chosen = next ?? (wrap ? found.at(backward ? -1 : 0) : undefined);
      if (!chosen) return 'edge';
      return (await host()?.selectText?.(startOf(chosen), endOf(chosen)))
        ? 'selected'
        : 'unavailable';
    },
    /** 맞는 자리를 모두 바꾸고 그 수를 준다. `inside`이면 선택한 부분만 바꾼다. */
    async replaceAll(query: string, match: TextMatchOptions, text: string, inside: boolean) {
      const now = inside ? selected() : null;
      const found = findTextStretches(editor.getEditorState(), query, match).filter(
        (row) => !now || (inOrder(startOf(row), now[0]) >= 0 && inOrder(endOf(row), now[1]) <= 0),
      );
      if (!found.length || query === text) return 0;
      const { error } = await this.replace(found, text);
      if (error) throw Error(error);
      return found.length;
    },
    /** 여러 자리를 한 번에 바꾼다. 실행 취소도 한 번이다. */
    replace(stretches: readonly TextStretch[], text: string) {
      const state = editor.getEditorState();
      return editor.dispatchCommand(REPLACE_TEXT_RANGES_COMMAND, {
        schemaVersion: 1,
        edits: [],
        across: stretches.map((row) => ({ ...row, text })),
        layoutToken: state.token,
        stateVersion: state.stateVersion,
      });
    },
    /** 바꾼 글의 뒤나 앞에 커서를 놓아 다음 찾기가 거기서 이어지게 한다. */
    async leave(row: TextStretch, text: string, atStart: boolean) {
      let place = startOf(row);
      if (!atStart) {
        const lines = text.split('\n');
        const rows = ((
          editor.getEditorState().content as {
            paragraphs?: readonly { section: number; paragraph: number }[];
          }
        ).paragraphs ?? []) as readonly { section: number; paragraph: number }[];
        const at = rows.findIndex(
          (own) => own.section === row.section && own.paragraph === row.first,
        );
        const owner = at >= 0 ? paragraphSelectionOwner(rows[at]) : null;
        const own = rows.slice(at).filter((next) => paragraphSelectionOwner(next) === owner);
        place = {
          section: row.section,
          paragraph: own[lines.length - 1]?.paragraph ?? row.first,
          unit: lines.at(-1)!.length + (lines.length > 1 ? 0 : row.startUnit),
        };
      }
      await host()?.selectText?.(place, place);
    },
  };
}
