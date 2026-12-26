import {
  INSERT_DOCUMENT_COMMAND,
  type CopiedObjectPlace,
  type HeadlessEditor,
  type SelectionTarget,
  type StateToken,
} from '@hwpjs/core';
// @ts-ignore Pure unit rules shared with the plain preview.
import { sourceTextChange } from '../../../web/preview/text-offsets.mjs';

type Place = Readonly<{ section: number; paragraph: number; unit: number }>;
type Copied = Readonly<{ object: CopiedObjectPlace; bytes: Uint8Array }>;
interface Kept {
  readonly id: string;
  readonly format: string;
  readonly table: boolean;
  readonly ready: Promise<Copied>;
}
export interface ObjectClipboardTarget {
  write?(items: ClipboardItem[]): Promise<void>;
}
/** A selected shape, chart or equation, for copy and cut. */
export interface SelectedObjectClipboard {
  canRemove(): boolean;
  remove(): boolean;
  copy(clipboard: ObjectClipboardTarget): Promise<void>;
}

// The clipboard carries only a mark. The object stays in the page, for every editor on it.
const MARK = 'data-hwpjs-object';
let kept: Kept | null = null;
/** Nothing else can have come into the clipboard since the copy. */
let untouched = false;
const watched = new WeakSet<Window>();
function watch(view: Window | null) {
  if (!view || watched.has(view)) return;
  watched.add(view);
  const touched = () => {
    untouched = false;
  };
  view.addEventListener('blur', touched);
  for (const type of ['copy', 'cut']) view.document.addEventListener(type, touched, true);
}

export const markObject = (id: string, html = ''): string => `<span ${MARK}="${id}"></span>${html}`;
const named = (html: string) => (kept && html.includes(`${MARK}="${kept.id}"`) ? kept : null);

export function createObjectClipboard(options: {
  readonly view: Window | null;
  readonly editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'dispatchCommand'>;
  live(): boolean;
  /** Puts the caret beside a selected object, or behind a selected text. */
  placeCaret(): boolean;
  focus(): void;
  /** Runs an edit when the text that is typed has come in. */
  settled(run: () => Promise<void>): void;
  status(message: string): void;
}) {
  const { editor, status } = options;

  /** Keeps an object by its place in the text. */
  function keep(place: Place, token: StateToken, table = false): Kept | null {
    const content = editor.getEditorState().content as
      | { format?: string; paragraphs?: readonly any[] }
      | undefined;
    const row = content?.paragraphs?.find(
      (item) => item?.section === place.section && item.paragraph === place.paragraph,
    );
    if (!row || (content!.format !== 'hwp5' && content!.format !== 'hwpx')) return null;
    const { startUnit } = sourceTextChange(
      { startUnit: place.unit, endUnit: place.unit },
      row.sourceOffsets,
    );
    const ready = editor
      .readResource(
        {
          kind: 'copy-object',
          ...place,
          unit: startUnit,
          ...(row.currentReference && { reference: { ...row.currentReference } }),
        },
        token,
      )
      .then((answer) => {
        if (answer.error || !(answer.bytes instanceof Uint8Array))
          throw Error(String(answer.error ?? 'ObjectCopyUnavailable'));
        return { object: answer.object as CopiedObjectPlace, bytes: answer.bytes };
      });
    ready.catch(() => {});
    kept = { id: crypto.randomUUID(), format: content!.format!, table, ready };
    untouched = true;
    watch(options.view);
    return kept;
  }

  async function insert(own: Kept) {
    try {
      const { object, bytes } = await own.ready;
      if (!options.live()) return;
      const before = editor.getEditorState();
      const { format, readOnly } = (before.content ?? {}) as {
        format?: string;
        readOnly?: boolean;
      };
      if (readOnly) return status('읽기 전용 문서입니다.');
      if (format !== own.format)
        return status('HWP와 HWPX 문서 사이에는 개체를 복사해 붙일 수 없습니다.');
      const caret = before.selection as SelectionTarget | null | undefined;
      if ((!caret || caret.startUnit !== caret.endUnit) && !options.placeCaret())
        return status('붙일 자리에 커서를 놓으세요.');
      let state = editor.getEditorState();
      // A caret that has just been placed shows in the state a little later.
      for (let round = 0; round < 40; round++) {
        const at = state.selection as SelectionTarget | null | undefined;
        if (at && at.startUnit === at.endUnit) break;
        await new Promise((resolve) => setTimeout(resolve, 25));
        if (!options.live()) return;
        state = editor.getEditorState();
      }
      const target = state.selection as SelectionTarget | null | undefined;
      if (!target) return status('붙일 자리에 커서를 놓으세요.');
      const result = await editor.dispatchCommand(INSERT_DOCUMENT_COMMAND, {
        target,
        selectionVersion: state.stateVersion,
        bytes,
        object,
      });
      if (!options.live()) return;
      if (!result.status.startsWith('committed'))
        return status(`개체를 붙이지 못했습니다. (${result.error ?? result.status})`);
      options.focus();
      status('개체를 붙였습니다.');
    } catch (error) {
      if (options.live())
        status(`개체를 붙이지 못했습니다. (${error instanceof Error ? error.message : error})`);
    }
  }

  return {
    keep,
    /** For a selected object. The clipboard takes a promise, as a press allows it only briefly. */
    async copy(place: Place, token: StateToken, clipboard: ObjectClipboardTarget) {
      const own = keep(place, token);
      if (!own || !clipboard.write) throw Error('ObjectCopyUnavailable');
      const html = own.ready.then(() => new Blob([markObject(own.id)], { type: 'text/html' }));
      await clipboard.write([new ClipboardItem({ 'text/html': html })]);
      untouched = kept === own;
    },
    /** Another copy went into the clipboard. */
    forget() {
      kept = null;
    },
    held: () => kept !== null,
    /** Whether the copy is still in the clipboard for certain, so that nobody has to read it. */
    certain: () => kept !== null && untouched,
    /** Takes a paste when the HTML of the clipboard names the kept object. */
    paste(html: string | null, inCell = false): boolean {
      const own = html === null ? (untouched ? kept : null) : named(html);
      // Cells go into cells one by one.
      if (!own || (own.table && inCell) || !options.live()) return false;
      options.settled(() => insert(own));
      return true;
    },
  };
}
