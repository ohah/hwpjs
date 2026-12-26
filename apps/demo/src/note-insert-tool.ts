import {
  INSERT_FOOTNOTE_COMMAND,
  INSERT_ENDNOTE_COMMAND,
  createParagraphSelection,
  getNoteInsertAvailability,
  type HeadlessEditor,
  type NoteKind,
  type NoteInsertOptions,
  type InsertNotePayload,
  type SelectionTarget,
} from '@hwpjs/core';
import { standsApart } from '../../../packages/core/src/commands/text-owner.ts';
import type { InlineObjectCaretCapture } from './inline-object-insert-port.ts';

const names = { foot: '각주', end: '미주' } as const;
const format = {
  number_type: 'DIGIT',
  user_char: '',
  prefix_char: '',
  suffix_char: ')',
  superscript: false,
} as const;
type NoteRow = Readonly<{
  section: number;
  paragraph: number;
  text: string;
  selectionOwner?: string;
}>;
const isNote = (row: NoteRow | undefined) => /:(?:foot|end)note:/.test(row?.selectionOwner ?? '');

/** The first note behind the host that the rows before the insertion did not have there. */
export function newNote(before: readonly NoteRow[], after: readonly NoteRow[], host: number) {
  return after.find(
    (row, index) =>
      index > host && isNote(row) && !(isNote(before[index]) && before[index]!.text === row.text),
  );
}

/** Puts an empty note at the caret at once, as Hancom Office does, and typing goes on in it. */
export function createNoteInsertTool(options: {
  editor: HeadlessEditor;
  captureCaret(): InlineObjectCaretCapture | null;
  onStatus(text: string): void;
  onClose(): void;
  onPresentationChange(): void;
}) {
  const { editor } = options;
  let pending = false,
    disposed = false;
  function presentation() {
    const state = editor.getEditorState();
    const result = getNoteInsertAvailability(state);
    if (pending || disposed) return { enabled: false, reason: '주석 입력을 처리하고 있습니다.' };
    if (!result.enabled)
      return {
        enabled: false,
        reason:
          result.reason === 'NoteCreationUnavailable'
            ? '이 문서 버전에는 각주와 미주를 새로 넣을 수 없습니다.'
            : '문서 전체를 편집 가능한 상태로 열고 현재 입력 위치를 선택하세요.',
      };
    const content = state.content as any;
    if (
      !content?.tableCreationResources ||
      (content.format !== 'hwp5' && (!content.noteShapes || content.noteShapesError))
    )
      return { enabled: false, reason: '주석의 문서 설정을 읽을 수 없습니다.' };
    const place = state.selection as SelectionTarget | null | undefined;
    if (place && standsApart(place))
      return { enabled: false, reason: '각주와 미주는 본문이나 표 셀에 넣습니다.' };
    const caret = options.captureCaret();
    return caret?.state === state && caret.current() && editor.getEditorState() === state
      ? { enabled: true, surfaceSelection: content.format === 'hwpx' }
      : { enabled: false, reason: '선택 영역 없이 편집 가능한 본문이나 표 셀에 커서를 놓으세요.' };
  }

  /** Only a section without a policy of its own gets one. */
  function initialPolicies(kind: NoteKind, policies: any) {
    const missing: NonNullable<NoteInsertOptions['initial_policies']>[number][] = [];
    for (let section = 0; section < policies.sections; section++) {
      if (policies.notes.some((p: any) => p.section_ordinal === section && p.kind === kind))
        continue;
      missing.push({
        section,
        shape: {
          format,
          // Both kinds can use a full-width separator.
          line_length: -1,
          line_type: 'SOLID',
          line_width: '0.12 mm',
          line_color: '#000000',
          between_notes: kind === 'foot' ? 283 : 0,
          below_line: 567,
          above_line: 850,
          start: 1,
          place: kind === 'foot' ? 'EACH_COLUMN' : 'END_OF_DOCUMENT',
          beneath_text: false,
        },
      });
    }
    return missing;
  }

  async function insert(kind: NoteKind) {
    if (!presentation().enabled) return;
    const captured = options.captureCaret();
    if (!captured?.current()) return;
    const name = names[kind];
    pending = true;
    options.onPresentationChange();
    try {
      const { state } = captured;
      const content = state.content as any;
      const { paragraph, character, style } = content.tableCreationResources;
      const resources = {
        paragraph: paragraph?.[0],
        character: character?.[0],
        style: style?.[0],
      };
      // Missing definitions refuse the note. A guessed number could name another style.
      if (!Object.values(resources).every((id) => Number.isInteger(id) && id >= 0))
        throw Error('MissingNoteResources');
      const hwp5 = content.format === 'hwp5';
      const target = hwp5
        ? (state.selection as SelectionTarget)
        : await editor.getInlineObjectInsertTarget(captured.selector, captured.unit, {
            affinity: captured.affinity ?? 'forward',
          });
      if (disposed) return;
      // What is typed meanwhile is held back, so a composition that has just begun changes nothing.
      if (editor.getEditorState() !== state) throw Error('StaleNoteInsertSelection');
      const value = {
        target,
        selectionVersion: state.stateVersion,
        options: {
          // A space stands behind the number. The engine writes it in HWP5.
          body: hwp5 ? '' : ' ',
          resources,
          ...(!hwp5 && { format, initial_policies: initialPolicies(kind, content.noteShapes) }),
        },
      } as InsertNotePayload;
      const result = await editor.dispatchCommand(
        kind === 'foot' ? INSERT_FOOTNOTE_COMMAND : INSERT_ENDNOTE_COMMAND,
        value,
      );
      if (disposed) return;
      if (result.status === 'committed-with-snapshot') {
        if (hwp5) await enterNote(content.paragraphs, (target as SelectionTarget).paragraph);
        options.onStatus(`${name}를 넣었습니다. 바로 입력하세요.`);
      } else if (result.status === 'committed-refresh-required')
        options.onStatus('삽입 결과의 표시를 확인해야 합니다. 다시 넣지 마세요.');
      else options.onStatus(result.error ?? `${name}를 넣지 못했습니다.`);
    } catch (error) {
      if (!disposed) options.onStatus(`현재 위치에 ${name}를 넣을 수 없습니다. ${String(error)}`);
    } finally {
      pending = false;
      if (!disposed) {
        options.onPresentationChange();
        options.onClose();
      }
    }
  }

  /** The engine leaves the caret of HWP5 in the body. */
  async function enterNote(before: readonly NoteRow[], host: number) {
    const state = editor.getEditorState();
    const note = newNote(before, (state.content as any).paragraphs, host);
    if (!note) return;
    await editor
      .setSelection(
        createParagraphSelection(state, {
          section: note.section,
          paragraph: note.paragraph,
          startUnit: note.text.length,
        }),
        { stateVersion: state.stateVersion },
      )
      .catch(() => {});
  }

  return {
    presentation,
    insert,
    dispose() {
      disposed = true;
    },
  };
}
