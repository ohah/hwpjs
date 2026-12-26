import type {
  Bookmark,
  ControlInsertOptions,
  HeadlessEditor,
  ReferenceSources,
  SelectionTarget,
} from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import { takesBack } from './edit-steps.ts';
import type { ActionAvailability } from './shell-contract.ts';

type Place = Omit<Bookmark, 'name'>;
interface Row {
  readonly section: number;
  readonly paragraph: number;
  readonly text: string;
  readonly tableCell?: unknown;
  readonly numberingLabel?: { readonly text?: string } | null;
  readonly automaticNumbers?: readonly {
    readonly unit?: number;
    readonly source?: { readonly values?: { readonly num?: number } };
  }[];
  readonly paragraphShape?: {
    readonly heading?: { readonly kind?: string; readonly level?: number };
    readonly headingKind?: number;
    readonly headingLevel?: number;
  } | null;
}
export interface ContentsHost {
  getPlacePage?(place: Place): number | null;
  getCaretLineWidth?(): number | null;
  getPageArea?(kind: 'footer'): { readonly area: { readonly width: number } } | null;
  selectText?(anchor: Place, focus: Place): Promise<boolean>;
  captureBodyMultilinePaste?(): { paste(text: string): boolean } | null;
  captureParagraphRangePaste?(): { paste(text: string): boolean } | null;
}
/** What the lines are collected from, with the title above them. */
const kinds = { heading: '제목', table: '표', picture: '그림', equation: '수식' } as const;
export type ContentsKind = keyof typeof kinds;
const captionKinds = ['table', 'picture', 'equation'] as const;
const titleOf = (kind: ContentsKind) => `<${kinds[kind]} 차례>`;
const leaders = { dash: '점선', solid: '실선', none: '없음' } as const;

/** The outline level of a paragraph from one, or 0. */
export function outlineLevel({ paragraphShape: shape }: Row): number {
  if (shape?.heading) return shape.heading.kind === 'outline' ? (shape.heading.level ?? 0) + 1 : 0;
  return shape?.headingKind === 1 ? (shape.headingLevel ?? 0) + 1 : 0;
}
// oxlint-disable-next-line no-control-regex
const visible = (text: string) => text.replace(/[\u0000-\u001f\ufffc\ufffb]/g, ' ').trim();

/** The words of a caption with its number in place of the sign for it. */
export function captionTitle({ text, automaticNumbers }: Row): string {
  const numbers = new Map(
    automaticNumbers?.map(({ unit, source }) => [unit, source?.values?.num] as const),
  );
  return visible([...text].map((letter, unit) => numbers.get(unit) ?? letter).join(''));
}

/** Rows of the table of contents that the document has, from its title to its last line. */
export function findContents(rows: readonly Row[], kind: ContentsKind = 'heading'): readonly Row[] {
  const first = rows.findIndex((row) => visible(row.text) === titleOf(kind));
  if (first < 0) return [];
  let end = first + 1;
  while (rows[end]?.section === rows[first].section && /\t\d+\s*$/.test(rows[end].text)) end++;
  return end > first + 1 ? rows.slice(first, end) : [];
}

/** Collects headings with the numbers of their pages into lines at the caret. */
export function createContentsTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  host(): ContentsHost | undefined;
  insert(
    place: Place,
    value: ControlInsertOptions,
    done: string,
    refused: string,
    undoWithPrevious?: boolean,
  ): Promise<boolean>;
  moveCaret(place: Place): Promise<void>;
  /** The styles of the document. */
  styles(): Promise<readonly { id: number; name?: string }[]>;
  undo(): Promise<unknown>;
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
  const rows = () =>
    ((editor.getEditorState().content as { paragraphs?: readonly Row[] } | undefined)?.paragraphs ??
      []) as readonly Row[];
  const caret = () =>
    (editor.getEditorState() as { selection?: SelectionTarget | null }).selection ?? null;
  const pause = () =>
    new Promise<void>((resolve) => {
      const view = options.root.ownerDocument.defaultView!;
      view.requestAnimationFrame(() => view.setTimeout(resolve, 0));
    });

  /** Pastes the lines and waits until the document has them. */
  async function paste(text: string, range: boolean): Promise<boolean> {
    const host = options.host();
    const before = editor.getEditorState().operationRevision;
    const capture = range
      ? host?.captureParagraphRangePaste?.()
      : host?.captureBodyMultilinePaste?.();
    if (capture?.paste(text) !== true) return false;
    for (let turn = 0; turn < 600 && !disposed; turn++) {
      const state = editor.getEditorState();
      if (state.operationRevision !== before && state.status === 'ready') return true;
      await pause();
    }
    return false;
  }
  /** The number of the page of each heading, once they are on screen. */
  async function pagesOf(headings: readonly Place[]): Promise<number[] | null> {
    for (let turn = 0; turn < 300 && !disposed; turn++) {
      const pages = headings.map((place) => options.host()?.getPlacePage?.(place) ?? 0);
      if (pages.every((page) => page > 0)) return pages;
      await pause();
    }
    return null;
  }

  /** The objects that have a caption, by the place of it. */
  async function readCaptions(): Promise<ReadonlyMap<string, string>> {
    const sources = (await editor.readResource(
      { kind: 'reference-sources' },
      { token: editor.getEditorState().token },
    )) as unknown as ReferenceSources;
    return new Map(sources.targets.map((row) => [`${row.section}:${row.paragraph}`, row.kind]));
  }
  const pickCaption = (captions: ReadonlyMap<string, string>, kind: ContentsKind) => (row: Row) =>
    captions.get(`${row.section}:${row.paragraph}`) === kind ? 1 : 0;

  async function make(
    kind: ContentsKind,
    pick: (row: Row) => number,
    leader: keyof typeof leaders,
    again: boolean,
    ifChanged = false,
  ): Promise<string> {
    const heading = titleOf(kind);
    const old = again ? findContents(rows(), kind) : [];
    const place = old.length
      ? { section: old[0].section, paragraph: old[0].paragraph, unit: 0 }
      : caret() && {
          section: caret()!.section,
          paragraph: caret()!.paragraph,
          unit: caret()!.startUnit,
        };
    if (!place) return '차례를 넣을 자리에 커서를 놓으세요.';
    const line = options.host()?.getCaretLineWidth?.() ?? 0;
    const page = options.host()?.getPageArea?.('footer')?.area.width ?? 42520;
    // A line of a narrow column is much shorter than the text of the page.
    const width = line && line < page * 0.6 ? line : page;
    const found = rows().flatMap((row) => {
      if (kind !== 'heading') {
        const title = pick(row) ? captionTitle(row) : '';
        return title ? [{ row, level: 1, title }] : [];
      }
      const level = old.includes(row) || row.tableCell ? 0 : pick(row);
      const title = [row.numberingLabel?.text, visible(row.text)].filter(Boolean).join(' ');
      return level && visible(row.text) ? [{ row, level, title }] : [];
    });
    if (!found.length)
      return kind === 'heading'
        ? '차례에 넣을 제목이 없습니다. 개요나 스타일을 먼저 적용하세요.'
        : `캡션이 있는 ${kinds[kind]}이 없습니다. 캡션을 먼저 넣으세요.`;
    const places = (moved: number) =>
      found.map(({ row }) => ({
        section: row.section,
        paragraph:
          row.section === place.section && row.paragraph <= place.paragraph
            ? row.paragraph
            : row.paragraph + moved,
        unit: 0,
      }));
    let pages = await pagesOf(places(0));
    if (!pages) return '제목이 있는 쪽을 확인하지 못했습니다. 쪽 보기에서 다시 해 보세요.';
    // The new lines can move the headings to later pages, which gives the numbers another look.
    for (let round = 0; round < 3; round++) {
      const lines = found.map(
        ({ level, title }, index) => `${'  '.repeat(level - 1)}${title}\t${pages![index]}`,
      );
      const same = (line: string, index: number) => line === old[index + 1].text;
      if (ifChanged && !round && lines.length === old.length - 1 && lines.every(same)) return '';
      if (old.length) {
        const last = old.at(-1)!;
        const end = { section: last.section, paragraph: last.paragraph, unit: last.text.length };
        if (!(await options.host()?.selectText?.(place, end)))
          return '있는 차례를 고르지 못했습니다.';
      }
      const count = rows().length;
      const text = [heading, ...lines, ...(old.length ? [] : [''])].join('\n');
      let pasted = await paste(text, old.length > 1);
      // The caret comes back a little after the lines of the round before are gone.
      for (let turn = 0; round && !pasted && !old.length && turn < 60 && !disposed; turn++) {
        await options.moveCaret(place).catch(() => {});
        await pause();
        pasted = await paste(text, false);
      }
      if (!pasted) return '이 자리에는 차례를 넣을 수 없습니다. 빈 본문 문단에서 다시 해 보세요.';
      const undoLines = takesBack(editor);
      const first = findContents(rows(), kind)[0];
      if (!first) return '차례를 넣었지만 줄을 확인하지 못했습니다.';
      const done = await options.insert(
        { section: first.section, paragraph: first.paragraph, unit: 0 },
        {
          kind: 'tab-stop',
          tabStop: {
            position: Math.max(width - 4, 1),
            leader,
            paragraphs: lines.length + 1,
            plain: true,
          },
        },
        '',
        '',
        true,
      );
      if (!done)
        return (await undoLines())
          ? '이 자리에는 차례를 넣을 수 없습니다. 다른 본문 문단에서 다시 해 보세요.'
          : '차례를 넣었지만 쪽 번호 자리를 맞추지 못했습니다.';
      const now = await pagesOf(places(rows().length - count));
      if (!now || now.every((page, index) => page === pages![index]) || round === 2) break;
      pages = now;
      await options.undo();
    }
    const title = findContents(rows(), kind)[0];
    if (title)
      await options
        .moveCaret({
          section: title.section,
          paragraph: title.paragraph,
          unit: title.text.indexOf(heading) + heading.length,
        })
        .catch(() => {});
    return old.length ? '차례를 다시 만들었습니다.' : '차례를 만들었습니다.';
  }

  /** Writes the lines of one kind again. False when they are right, null without them. */
  async function renew(kind: ContentsKind): Promise<boolean | null> {
    const old = findContents(rows(), kind);
    if (!old.length) return null;
    let pick: (row: Row) => number;
    if (kind === 'heading') {
      const deepest = Math.max(...old.slice(1).map((row) => /^ */.exec(row.text)![0].length / 2));
      pick = (row) => (outlineLevel(row) <= deepest + 1 ? outlineLevel(row) : 0);
      // Lines made from a style are left to the window, which knows the style.
      if (!rows().some((row) => !old.includes(row) && !row.tableCell && pick(row))) return null;
    } else {
      pick = pickCaption(await readCaptions(), kind);
      if (!rows().some(pick)) return null;
    }
    const { tabDefinition } = old[1] as { tabDefinition?: { items?: { leader?: string }[] } };
    const leader = tabDefinition?.items?.[0]?.leader?.toLowerCase() ?? '';
    const filled = Object.hasOwn(leaders, leader) ? (leader as keyof typeof leaders) : 'dash';
    return (await make(kind, pick, filled, true, true)) !== '';
  }

  return {
    presentation: options.presentation,
    /** Writes all lines again. False when they are right, and null without lines or headings. */
    async refresh(): Promise<boolean | null> {
      if (busy || dialog || disposed) return null;
      busy = true;
      try {
        let changed: boolean | null = null;
        for (const kind of ['heading', ...captionKinds] as const) {
          const own = await renew(kind);
          if (own !== null) changed = own || changed === true;
        }
        return changed;
      } finally {
        busy = false;
      }
    },
    async open() {
      if (dialog || busy || disposed) return;
      if (options.root.querySelector('dialog:modal')) {
        options.onStatus('열린 창을 먼저 닫아주세요.');
        return;
      }
      busy = true;
      const styleIds = new Map<string, number>();
      let named: readonly { id: number; name?: string }[] = [];
      let captions: ReadonlyMap<string, string> = new Map();
      try {
        captions = await readCaptions();
        const sources = (await editor.readResource(
          { kind: 'reference-sources' },
          { token: editor.getEditorState().token },
        )) as unknown as ReferenceSources;
        for (const { section, paragraph, styleId } of sources.styles)
          styleIds.set(`${section}:${paragraph}`, styleId);
        named = await options.styles();
      } catch {
        // Headings are still found by their outline level.
      }
      busy = false;
      if (disposed) return;
      const doc = options.root.ownerDocument;
      const dismiss = () => {
        close();
        options.onClose();
      };
      const view = createDialogLayer(options.root, {
        role: 'contents-dialog',
        title: '차례 만들기',
        mode: 'modal',
        onDismiss: dismiss,
      });
      dialog = view;
      view.body.className += ' hwp-dialog-fields';
      const select = (title: string, names: readonly (readonly [string, string])[]) => {
        const made = doc.createElement('select');
        for (const [value, label] of names) made.append(new Option(label, value));
        const label = doc.createElement('label');
        label.append(`${title} `, made);
        view.body.append(label);
        return made;
      };
      const used = new Set(styleIds.values());
      const styles = named.filter(({ id }) => used.has(id));
      const target = select(
        '만들 차례',
        Object.entries(kinds).map(([value, name]) => [value, `${name} 차례`] as const),
      );
      const kindOf = () => target.value as ContentsKind;
      const by = select('모을 제목', [
        ['outline', '개요 수준으로 모으기'],
        ...(styles.length ? [['style', '스타일로 모으기'] as const] : []),
      ]);
      const depth = select(
        '모을 개요 수준',
        Array.from({ length: 7 }, (_, index) => [`${index + 1}`, `${index + 1} 수준까지`] as const),
      );
      depth.value = '3';
      const style = select(
        '모을 스타일',
        styles.map(({ id, name }) => [String(id), name || `스타일 ${id}`] as const),
      );
      const leader = select('탭 채울 모양', Object.entries(leaders));
      const status = doc.createElement('p');
      status.setAttribute('role', 'status');
      view.body.append(status);
      const button = (title: string, run: () => void) => {
        const made = doc.createElement('button');
        made.type = 'button';
        made.textContent = title;
        made.addEventListener('click', run);
        view.footer.append(made);
        return made;
      };
      const pick = (): ((row: Row) => number) => {
        if (kindOf() !== 'heading') return pickCaption(captions, kindOf());
        if (by.value === 'style') {
          const id = Number(style.value);
          return (row) => (styleIds.get(`${row.section}:${row.paragraph}`) === id ? 1 : 0);
        }
        const most = Number(depth.value);
        return (row) => (outlineLevel(row) <= most ? outlineLevel(row) : 0);
      };
      const run = (again: boolean) => {
        const kind = kindOf(),
          chosen = pick(),
          filled = leader.value as keyof typeof leaders;
        close();
        options.onClose();
        busy = true;
        void make(kind, chosen, filled, again)
          .catch(() => '차례를 만들지 못했습니다.')
          .then((message) => {
            busy = false;
            if (disposed) return;
            options.onClose();
            options.onStatus(message);
          });
      };
      const add = button('만들기', () => run(false));
      const again = button('다시 만들기', () => run(true));
      button('취소', dismiss);
      view.setDefaultButton(add);
      const refresh = () => {
        const own = by.value === 'style',
          kind = kindOf(),
          headings = kind === 'heading';
        by.disabled = !headings;
        depth.disabled = own || !headings;
        style.disabled = !own || !headings;
        const old = findContents(rows(), kind);
        const chosen = pick();
        const count = rows().filter((row) =>
          headings
            ? !row.tableCell && !old.includes(row) && visible(row.text) && chosen(row)
            : chosen(row) && captionTitle(row),
        ).length;
        const { enabled, reason } = options.presentation();
        add.disabled = !enabled || !count;
        again.disabled = add.disabled || !old.length;
        status.textContent = !enabled
          ? (reason ?? '')
          : !headings
            ? count
              ? `${kinds[kind]} 캡션 ${count}개를 커서 자리에 차례로 넣습니다.`
              : `캡션이 있는 ${kinds[kind]}이 없습니다. 캡션을 먼저 넣으세요.`
            : count
              ? `제목 ${count}개를 커서 자리에 차례로 넣습니다.`
              : '모을 제목이 없습니다. 문단에 개요나 스타일을 먼저 적용하세요.';
      };
      for (const field of [target, by, depth, style]) field.addEventListener('change', refresh);
      refresh();
      view.show(target);
    },
    dispose() {
      disposed = true;
      close();
    },
  };
}
