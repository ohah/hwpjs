import {
  INSERT_DOCUMENT_COMMAND,
  type CopiedObjectPlace,
  type HeadlessEditor,
  type SelectionTarget,
  type StateToken,
} from '@hwpjs/core';
// @ts-ignore Pure unit rules shared with the plain preview.
import { sourceTextChange } from '../../../web/preview/text-offsets.mjs';
// @ts-ignore Pure HTML reader shared with the plain preview.
import { blocksFromHtml, fitColumns } from '../../../web/preview/html-table.mjs';
// @ts-ignore Shared pictures of copied HTML.
import { fitPicture } from '../../../web/preview/html-picture.mjs';

type Place = Readonly<{ section: number; paragraph: number; unit: number }>;
/** Without an object the whole document goes in. */
type Copied = Readonly<{ object?: CopiedObjectPlace; bytes: Uint8Array }>;
/** What a table takes over from its place: the room in HWPUNIT and the look of the text there. */
export type TablePlace = Readonly<{
  room: number;
  /** The height that a page has for its text. */
  tall: number;
  base: Readonly<{ character: Readonly<{ size?: number }>; paragraph: object }>;
}>;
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
  tablePlace(target: SelectionTarget): TablePlace | null;
  readonly DOMParser?: typeof DOMParser;
  status(message: string): void;
}) {
  const { editor, status } = options;

  /** Reads an object by its place in the text, with a small document that holds it. */
  function read(place: Place, token: StateToken) {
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
    return { format: content!.format!, ready };
  }
  /** Keeps an object for a later paste. */
  function keep(place: Place, token: StateToken, table = false): Kept | null {
    const own = read(place, token);
    if (!own) return null;
    kept = { id: crypto.randomUUID(), table, ...own };
    untouched = true;
    watch(options.view);
    return kept;
  }

  /** The caret, beside what is selected. */
  async function caretTarget(): Promise<SelectionTarget | null> {
    const caret = editor.getEditorState().selection as SelectionTarget | null | undefined;
    if ((!caret || caret.startUnit !== caret.endUnit) && !options.placeCaret()) return null;
    // A caret that has just been placed shows in the state a little later.
    for (let round = 0; round < 40; round++) {
      const at = editor.getEditorState().selection as SelectionTarget | null | undefined;
      if (at && at.startUnit === at.endUnit) return at;
      await new Promise((resolve) => setTimeout(resolve, 25));
      if (!options.live()) return null;
    }
    return null;
  }
  const insertAt = (target: SelectionTarget, { object, bytes }: Copied, undoWithPrevious = false) =>
    editor.dispatchCommand(INSERT_DOCUMENT_COMMAND, {
      target,
      selectionVersion: editor.getEditorState().stateVersion,
      bytes,
      ...(object && { object }),
      ...(undoWithPrevious && { undoWithPrevious: true as const }),
    });

  async function insert(own: Kept) {
    try {
      const copied = await own.ready;
      if (!options.live()) return;
      const { format, readOnly } = (editor.getEditorState().content ?? {}) as {
        format?: string;
        readOnly?: boolean;
      };
      if (readOnly) return status('읽기 전용 문서입니다.');
      if (format !== own.format)
        return status('HWP와 HWPX 문서 사이에는 개체를 복사해 붙일 수 없습니다.');
      const target = await caretTarget();
      if (!options.live()) return;
      if (!target) return status('붙일 자리에 커서를 놓으세요.');
      const result = await insertAt(target, copied);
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

  /** Tables of HTML, as a small document that the engine makes for this place. */
  async function insertTables(blocks: readonly any[]): Promise<boolean> {
    const target = await caretTarget();
    const place = target && options.tablePlace(target);
    if (!place) return false;
    const { room, tall, base } = place;
    const answer = await editor.readResource(
      {
        kind: 'compose-tables',
        base,
        blocks: blocks.map(({ lines, table, picture }) =>
          table
            ? { table: { ...table, widths: fitColumns(table, room, base.character.size ?? 1000) } }
            : picture
              ? { picture: { ...picture, ...fitPicture(picture, { room, tall }) } }
              : { lines },
        ),
      },
      editor.getEditorState().token,
    );
    if (answer.error || !(answer.bytes instanceof Uint8Array)) return false;
    if (!options.live() || editor.getEditorState().selection !== target) return false;
    const result = await insertAt(target, {
      bytes: answer.bytes,
      ...(answer.object ? { object: answer.object as CopiedObjectPlace } : {}),
    });
    return result.status.startsWith('committed');
  }

  return {
    read,
    insertAt,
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
    /** Whether the engine gave the kept object. */
    saved: (): Promise<boolean> =>
      kept
        ? kept.ready.then(
            () => true,
            () => false,
          )
        : Promise.resolve(false),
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
    /**
     * Takes a paste when the HTML holds tables or pictures. Where they cannot go, `otherwise` puts in the text.
     */
    pasteTables(html: string, otherwise: () => void): boolean {
      const { content } = editor.getEditorState() as { content?: { readOnly?: boolean } };
      if (!options.live() || content?.readOnly) return false;
      const blocks = blocksFromHtml(html, options.DOMParser);
      if (!blocks) return false;
      options.settled(async () => {
        const done = await insertTables(blocks).catch(() => false);
        if (!options.live()) return;
        if (!done) {
          // The input opens again when this ends.
          setTimeout(otherwise, 0);
          return;
        }
        options.focus();
        status(
          blocks.some((block: any) => block.table) ? '표를 붙였습니다.' : '그림을 붙였습니다.',
        );
      });
      return true;
    },
  };
}
