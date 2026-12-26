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
// @ts-ignore Pure HTML of a copied object.
import * as objectHtml from '../../../web/preview/object-clipboard-html.mjs';
// @ts-ignore Shared pictures of copied HTML.
import { fitPicture } from '../../../web/preview/html-picture.mjs';

type Place = Readonly<{ section: number; paragraph: number; unit: number }>;
/** Without an object the whole document goes in. */
type Copied = Readonly<{
  object?: CopiedObjectPlace;
  /** The objects that were copied with it, from the lowest to the highest. */
  others?: readonly CopiedObjectPlace[];
  bytes: Uint8Array;
}>;
/** How far an object moves, in HWPUNIT, so that it lies beside the others as it did. */
export type ObjectShift = Readonly<{ x: number; y: number }>;
/** What a table takes over from its place: the room in HWPUNIT and the look of the text there. */
export type TablePlace = Readonly<{
  room: number;
  /** The height that a page has for its text. */
  tall: number;
  base: Readonly<{ character: Readonly<{ size?: number }>; paragraph: object }>;
}>;
interface Kept {
  readonly id: string;
  /** The object in a small document of its own, for other windows. Null when there is none. */
  readonly alone: Promise<Copied | null>;
  readonly format: string;
  readonly table: boolean;
  /** A picture, which goes into the other format by its image. */
  readonly picture?: boolean;
  readonly ready: Promise<Copied>;
  readonly shifts?: readonly ObjectShift[];
}
type Pasted = Pick<Kept, 'format' | 'table' | 'picture' | 'ready' | 'shifts'> &
  Partial<Pick<Kept, 'alone'>>;
export interface ObjectClipboardTarget {
  write?(items: ClipboardItem[]): Promise<void>;
}
/** A selected shape, chart or equation, for copy and cut. */
export interface SelectedObjectClipboard {
  canRemove(): boolean;
  remove(): boolean;
  copy(clipboard: ObjectClipboardTarget): Promise<void>;
}

// The object stays in the page, for every editor on it. The clipboard names it and carries a copy.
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

const named = (html: string): Pasted | null => {
  if (kept && objectHtml.namesObject(html, kept.id)) return kept;
  const carried = objectHtml.carriedObject(html) as
    | (Copied & { format: string; table: boolean; shifts?: readonly ObjectShift[] })
    | null;
  if (!carried) return null;
  const { format, table, shifts, ...copied } = carried;
  return {
    format,
    table,
    picture: !table && objectHtml.showsPicture(html) === true,
    ...(shifts && { shifts }),
    ready: Promise.resolve(copied),
  };
};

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
  /** Moves objects that have just come in, in the same step for undo. */
  shift(places: readonly Place[], shifts: readonly ObjectShift[]): Promise<void>;
  readonly DOMParser?: typeof DOMParser;
  status(message: string): void;
}) {
  const { editor, status } = options;

  /**
   * Reads an object by its place in the text, with `others` of the same document. `alone` puts them
   * into a document that holds nothing else.
   */
  function read(place: Place, token: StateToken, alone = false, others: readonly Place[] = []) {
    const content = editor.getEditorState().content as
      | { format?: string; paragraphs?: readonly any[] }
      | undefined;
    const sources = [place, ...others].map((at) => {
      const row = content?.paragraphs?.find(
        (item) => item?.section === at.section && item.paragraph === at.paragraph,
      );
      if (!row) return null;
      const { startUnit } = sourceTextChange(
        { startUnit: at.unit, endUnit: at.unit },
        row.sourceOffsets,
      );
      return {
        ...at,
        unit: startUnit,
        ...(row.currentReference && { reference: { ...row.currentReference } }),
      };
    });
    if (
      sources.some((source) => !source) ||
      (content!.format !== 'hwp5' && content!.format !== 'hwpx')
    )
      return null;
    const ready = editor
      .readResource(
        {
          kind: 'copy-object',
          ...sources[0],
          ...(others.length && { others: sources.slice(1) }),
          ...(alone && { alone }),
        },
        token,
      )
      .then((answer) => {
        if (answer.error || !(answer.bytes instanceof Uint8Array))
          throw Error(String(answer.error ?? 'ObjectCopyUnavailable'));
        return {
          object: answer.object as CopiedObjectPlace,
          ...(others.length && { others: answer.others as readonly CopiedObjectPlace[] }),
          bytes: answer.bytes,
        } satisfies Copied;
      });
    ready.catch(() => {});
    return { format: content!.format!, ready };
  }
  /** Keeps an object for a later paste. */
  function keep(place: Place, token: StateToken, table = false, picture = false): Kept | null {
    const own = read(place, token);
    if (!own) return null;
    const alone = read(place, token, true)!.ready.catch(() => null);
    kept = { id: crypto.randomUUID(), table, picture, alone, ...own };
    untouched = true;
    watch(options.view);
    return kept;
  }

  /** Keeps several objects, from the lowest to the highest, with how far each has to move. */
  function keepSet(
    objects: readonly Readonly<{ place: Place; shift: ObjectShift }>[],
    token: StateToken,
  ): Kept | null {
    const [first, ...others] = objects.map(({ place }) => place);
    const own = read(first, token, true, others);
    if (!own) return null;
    kept = {
      id: crypto.randomUUID(),
      table: false,
      alone: own.ready,
      shifts: objects.map(({ shift }) => shift),
      ...own,
    };
    untouched = true;
    watch(options.view);
    return kept;
  }

  const isOwnFormat = ({ format }: Pasted) =>
    (editor.getEditorState().content as { format?: string } | undefined)?.format === format;
  const markedHtml = async (own: Kept, html = ''): Promise<string> =>
    objectHtml.markObject({ ...own, alone: await own.alone }, html);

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
  const insertAt = (
    target: SelectionTarget,
    { object, others, bytes }: Copied,
    undoWithPrevious = false,
  ) =>
    editor.dispatchCommand(INSERT_DOCUMENT_COMMAND, {
      target,
      selectionVersion: editor.getEditorState().stateVersion,
      bytes,
      ...(object && { object }),
      ...(others && { others }),
      ...(undoWithPrevious && { undoWithPrevious: true as const }),
    });

  /** The objects of the other format in a document of this one, without those that cannot go. */
  async function converted(own: Pasted): Promise<(Copied & { skipped?: number }) | null> {
    const copied = await (own.alone ?? own.ready);
    if (!copied?.object) return null;
    const { object, others, bytes } = copied;
    const answer = await editor.readResource(
      { kind: 'convert-object', from: own.format, object, bytes, ...(others && { others }) },
      editor.getEditorState().token,
    );
    if (answer.error === 'ObjectHasNoOtherFormat') return null;
    if (answer.error || !(answer.bytes instanceof Uint8Array))
      throw Error(String(answer.error ?? 'ObjectPasteUnavailable'));
    const more = answer.others as readonly CopiedObjectPlace[];
    return {
      object: answer.object as CopiedObjectPlace,
      ...(more.length && { others: more }),
      bytes: answer.bytes,
      ...(answer.skipped ? { skipped: Number(answer.skipped) } : {}),
    };
  }

  async function insert(own: Pasted) {
    try {
      const same = isOwnFormat(own);
      const copied: (Copied & { skipped?: number }) | null = await (same
        ? own.ready
        : converted(own));
      if (!options.live()) return;
      const { readOnly } = (editor.getEditorState().content ?? {}) as { readOnly?: boolean };
      if (readOnly) return status('읽기 전용 문서입니다.');
      if (!copied) return status('이 개체는 HWP와 HWPX 문서 사이에 복사해 붙일 수 없습니다.');
      let target = await caretTarget();
      if (!options.live()) return;
      if (!target) return status('붙일 자리에 커서를 놓으세요.');
      let result = await insertAt(target, copied);
      // The page may still be putting the caret of the last edit in place.
      for (let turn = 0; turn < 4 && String(result.error ?? '').startsWith('Stale'); turn++) {
        target = await caretTarget();
        if (!target || !options.live()) return;
        result = await insertAt(target, copied);
      }
      if (!options.live()) return;
      if (!result.status.startsWith('committed'))
        return status(`개체를 붙이지 못했습니다. (${result.error ?? result.status})`);
      const { skipped = 0 } = copied;
      // Without one of the objects the others are not where the distances were taken.
      if (!skipped && !own.table) {
        const { section, paragraph, startUnit } = target;
        const shifts = own.shifts ?? [{ x: 0, y: 0 }];
        await options.shift(
          shifts.map((_, index) => ({ section, paragraph, unit: startUnit + index })),
          shifts,
        );
        if (!options.live()) return;
      }
      options.focus();
      const count = (own.shifts?.length ?? 1) - skipped;
      status(
        [
          own.shifts ? `개체 ${count}개를 붙였습니다.` : '개체를 붙였습니다.',
          ...(skipped ? [`${skipped}개는 다른 형식의 문서에 붙일 수 없습니다.`] : []),
        ].join(' '),
      );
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
    /** For selected objects. The clipboard takes a promise, as a press allows it only briefly. */
    async copy(
      place: Place | readonly Readonly<{ place: Place; shift: ObjectShift }>[],
      token: StateToken,
      clipboard: ObjectClipboardTarget,
    ) {
      const own = 'unit' in place ? keep(place, token) : keepSet(place, token);
      if (!own || !clipboard.write) throw Error('ObjectCopyUnavailable');
      const html = own.ready.then(
        async () => new Blob([await markedHtml(own)], { type: 'text/html' }),
      );
      await clipboard.write([new ClipboardItem({ 'text/html': html })]);
      untouched = kept === own;
    },
    /**
     * A picture goes in as an image as well, for other programs. Where the engine does not give the
     * picture as an object, the image alone stays.
     */
    async copyPicture(
      place: Place | null,
      token: StateToken,
      clipboard: ObjectClipboardTarget,
      image: Promise<Blob>,
      size: Readonly<{ width?: number; height?: number }>,
    ) {
      const own = place && keep(place, token, false, true);
      const given = own
        ? own.ready.then(
            () => own,
            () => {
              if (kept === own) kept = null;
              return null;
            },
          )
        : Promise.resolve(null);
      const html = Promise.all([image, given]).then(async ([blob, object]) => {
        const picture = await objectHtml.pictureHtml(blob, size);
        return new Blob([object ? await markedHtml(object, picture) : picture], {
          type: 'text/html',
        });
      });
      await clipboard.write!([new ClipboardItem({ 'image/png': image, 'text/html': html })]);
      untouched = own !== null && kept === own;
    },
    /**
     * The key that copies a table writes at once. A little later the clipboard gets the same with
     * the table in it, for other windows, unless something else has gone in.
     */
    async carry(
      own: Kept,
      clipboard: ObjectClipboardTarget | null | undefined,
      text: string,
      html: string,
    ) {
      if (!clipboard?.write || !(await own.alone) || kept !== own || !untouched) return;
      const marked = await markedHtml(own, html);
      if (kept !== own || !untouched || !options.live()) return;
      await clipboard
        .write([
          new ClipboardItem({
            'text/plain': new Blob([text], { type: 'text/plain' }),
            'text/html': new Blob([marked], { type: 'text/html' }),
          }),
        ])
        .catch(() => {});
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
      // Cells go into cells one by one. A table or a picture of the other format goes in by its HTML.
      if (!own || !options.live() || (own.table && inCell)) return false;
      if ((own.table || own.picture) && !isOwnFormat(own)) return false;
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
