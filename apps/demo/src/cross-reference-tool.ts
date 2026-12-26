import type {
  Bookmark,
  ControlInsertOptions,
  CrossReferenceInsertValues,
  HeadlessEditor,
  ReferenceSources,
  SelectionTarget,
} from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import type { ActionAvailability } from './shell-contract.ts';

type Place = Omit<Bookmark, 'name'>;
type Content = NonNullable<CrossReferenceInsertValues['content']>;
type Kind = CrossReferenceInsertValues['object'];
interface Row {
  readonly section: number;
  readonly paragraph: number;
  readonly text: string;
  readonly automaticNumbers?: readonly { readonly source?: { values?: { num?: number } } }[];
}
interface Target extends Place {
  readonly kind: Kind;
  readonly id?: number;
  readonly name?: string;
}
const kinds = {
  table: '표',
  picture: '그림',
  equation: '수식',
  footnote: '각주',
  endnote: '미주',
  bookmark: '책갈피',
} as const;
type Listed = keyof typeof kinds;
const visible = (text: string) =>
  text
    .replace(/[\ufffc\ufffb]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Fields that show the number, the page or the text of something else in the document. */
export function createCrossReferenceTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  placePage(place: Place): number | null | undefined;
  insert(
    place: Place,
    value: ControlInsertOptions,
    done: string,
    refused: string,
  ): Promise<boolean>;
  moveCaret(place: Place): Promise<void>;
  presentation(): ActionAvailability;
  onStatus(text: string): void;
  onClose(): void;
}) {
  const { editor } = options;
  let dialog: ReturnType<typeof createDialogLayer> | undefined,
    busy = false,
    disposed = false;
  const close = () => {
    dialog?.destroy();
    dialog = undefined;
  };
  const content = () =>
    editor.getEditorState().content as { format?: string; paragraphs?: readonly Row[] } | undefined;
  const rowOf = ({ section, paragraph }: Omit<Place, 'unit'>) =>
    content()?.paragraphs?.find((row) => row.section === section && row.paragraph === paragraph);

  async function read() {
    const sources = (await editor.readResource(
      { kind: 'reference-sources' },
      { token: editor.getEditorState().token },
    )) as unknown as ReferenceSources;
    const bookmarks = await editor.listBookmarks();
    const targets: Target[] = [
      ...sources.targets.map((row) => ({ ...row, unit: 0 })),
      ...bookmarks.map((row) => ({ ...row, kind: 'bookmark' as const })),
    ];
    return targets;
  }
  const numberOf = (target: Target) =>
    target.kind === 'footnote' || target.kind === 'endnote'
      ? target.id
      : rowOf(target)?.automaticNumbers?.[0]?.source?.values?.num;
  /** What a reference at that place shows, or null when the target cannot say it. */
  function shown(target: Target, what: Content, from: Omit<Place, 'unit'>): string | null {
    if (what === 'page') {
      const page = options.placePage(target);
      return page ? String(page) : null;
    }
    if (what === 'number') {
      const number = numberOf(target);
      return target.kind === 'bookmark' ? target.name! : number ? String(number) : null;
    }
    if (what === 'position') {
      const above =
        target.section < from.section ||
        (target.section === from.section && target.paragraph <= from.paragraph);
      return above ? '위' : '아래';
    }
    return visible(rowOf(target)?.text.slice(target.unit) ?? '').slice(0, 200) || null;
  }
  const label = (target: Target) => {
    if (target.kind === 'bookmark') return target.name!;
    const row = rowOf(target);
    const number = numberOf(target);
    const text = (row?.text ?? '').replace('\ufffc', number ? String(number) : '');
    const title = visible(text).slice(0, 60);
    return target.kind === 'footnote' || target.kind === 'endnote'
      ? `${number}) ${title.replace(/^\d+\s*/, '')}`
      : title || `${kinds[target.kind as Listed]} ${number ?? ''}`;
  };

  return {
    presentation: options.presentation,
    async open() {
      if (dialog || busy || disposed) return;
      if (options.root.querySelector('dialog[open]')) {
        options.onStatus('열린 창을 먼저 닫아주세요.');
        return;
      }
      const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
      busy = true;
      const targets = await read().catch(() => null);
      busy = false;
      if (disposed) return;
      if (!targets) return options.onStatus('이 문서의 참조 대상을 읽을 수 없습니다.');
      const doc = options.root.ownerDocument;
      const dismiss = () => {
        close();
        options.onClose();
      };
      const view = createDialogLayer(options.root, {
        role: 'cross-reference-dialog',
        title: '상호 참조 넣기',
        mode: 'modal',
        onDismiss: dismiss,
      });
      dialog = view;
      view.body.className += ' hwp-dialog-fields';
      const field = <T extends HTMLElement>(title: string, input: T): T => {
        const line = doc.createElement('label');
        line.append(`${title} `, input);
        view.body.append(line);
        return input;
      };
      const present = (Object.keys(kinds) as Listed[]).filter((kind) =>
        targets.some((target) => target.kind === kind),
      );
      const kind = field('참조 대상 종류', doc.createElement('select'));
      for (const one of present) kind.append(new Option(kinds[one], one));
      const what = field('참조 내용', doc.createElement('select'));
      const list = field('참조 대상 선택', doc.createElement('select'));
      list.size = 8;
      const link = doc.createElement('input');
      link.type = 'checkbox';
      const linked = doc.createElement('label');
      linked.append(link, '하이퍼링크 만들기');
      const status = doc.createElement('p');
      status.setAttribute('role', 'status');
      view.body.append(linked, status);
      const button = (title: string, run: () => void) => {
        const made = doc.createElement('button');
        made.type = 'button';
        made.textContent = title;
        made.addEventListener('click', run);
        view.footer.append(made);
        return made;
      };
      const from = selection ?? { section: 0, paragraph: 0 };
      const chosen = () => targets[Number(list.value || -1)];
      const add = button('넣기', () => {
        const target = chosen();
        const content = what.value as Content;
        const text = target && shown(target, content, from);
        if (!target || !text || !selection) return;
        const place = {
          section: selection.section,
          paragraph: selection.paragraph,
          unit: selection.startUnit,
        };
        close();
        void (async () => {
          const crossReference: CrossReferenceInsertValues = {
            object: target.kind,
            content,
            text,
            link: link.checked,
            ...(target.name === undefined ? { id: target.id } : { name: target.name }),
          };
          const done = await options.insert(
            place,
            { kind: 'cross-reference', crossReference },
            '상호 참조를 넣었습니다.',
            '이 자리에는 상호 참조를 넣을 수 없습니다. 본문 문단에서 다시 해 보세요.',
          );
          // HWP5 counts both marks of the field as letters.
          const marks = content !== undefined && editorFormat() === 'hwp5' ? 2 : 0;
          if (done && !disposed)
            await options
              .moveCaret({ ...place, unit: place.unit + text.length + marks })
              .catch(() => {});
          if (!disposed) options.onClose();
        })();
      });
      button('취소', dismiss);
      view.setDefaultButton(add);
      const refresh = () => {
        const { enabled, reason } = options.presentation();
        const target = chosen();
        const text = target && shown(target, what.value as Content, from);
        add.disabled = !enabled || !selection || !text;
        status.textContent = !enabled
          ? (reason ?? '')
          : !present.length
            ? '참조할 캡션, 주석, 책갈피가 없습니다. 먼저 캡션이나 책갈피를 넣으세요.'
            : text
              ? `넣을 글: ${text}`
              : target
                ? '이 대상에서는 고른 내용을 알 수 없습니다.'
                : '참조할 대상을 고르세요.';
      };
      const relist = () => {
        const chosenKind = kind.value as Listed;
        const note = chosenKind === 'footnote' || chosenKind === 'endnote';
        const names: readonly (readonly [Content, string])[] = [
          ...(chosenKind === 'bookmark' ? [] : [['number', `${kinds[chosenKind]} 번호`] as const]),
          ...(note
            ? []
            : [['text', chosenKind === 'bookmark' ? '책갈피 내용' : '캡션 내용'] as const]),
          ['page', '쪽 번호'],
          ['position', '위/아래'],
        ];
        what.replaceChildren(
          ...(present.length ? names : []).map(([value, title]) => new Option(title, value)),
        );
        list.replaceChildren(
          ...targets.flatMap((target, index) =>
            target.kind === chosenKind ? [new Option(label(target), String(index))] : [],
          ),
        );
        list.selectedIndex = list.options.length ? 0 : -1;
        refresh();
      };
      const editorFormat = () => content()?.format;
      kind.addEventListener('change', relist);
      what.addEventListener('change', refresh);
      list.addEventListener('change', refresh);
      list.addEventListener('dblclick', () => add.click());
      relist();
      view.show(present.length ? kind : link);
    },
    dispose() {
      disposed = true;
      close();
    },
  };
}
