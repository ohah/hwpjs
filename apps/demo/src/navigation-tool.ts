import type { HeadlessEditor, HyperlinkOption, SelectionTarget } from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import {
  commandTarget,
  createReferenceTargets,
  visibleText,
  type ReferencePlace as Place,
  type ReferenceTarget,
} from './reference-targets.ts';

const kinds = {
  page: '쪽',
  section: '구역',
  outline: '개요',
  bookmark: '책갈피',
  footnote: '각주',
  endnote: '미주',
  table: '표',
  picture: '그림',
  equation: '수식',
} as const;
type Kind = keyof typeof kinds;
interface Row {
  readonly section: number;
  readonly paragraph: number;
  readonly text: string;
  readonly tableCell?: unknown;
}

/** Goes to a page, a section, a bookmark or a note, and to what a link in the text is about. */
export function createNavigationTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  placePage(place: Place): number | null | undefined;
  pageCount(): number;
  moveCaret(place: Place): Promise<void>;
  /** The web link at the caret. */
  link(): Promise<HyperlinkOption | null>;
  onStatus(text: string): void;
  onClose(): void;
}) {
  const { editor } = options;
  const targets = createReferenceTargets(options);
  let dialog: ReturnType<typeof createDialogLayer> | undefined,
    busy = false,
    disposed = false;
  const close = () => {
    dialog?.destroy();
    dialog = undefined;
  };
  const content = () =>
    editor.getEditorState().content as { format?: string; paragraphs?: readonly Row[] } | undefined;
  const rows = () => (content()?.paragraphs ?? []).filter((row) => !row.tableCell);
  /** The marks of a section and its columns stand before the text in HWP5. */
  const opening = ({ section, paragraph, text }: Row): Place => ({
    section,
    paragraph,
    unit: content()?.format === 'hwp5' ? /^\ufffc{0,2}/.exec(text)![0].length : 0,
  });
  const go = async (place: Place, done: string) => {
    try {
      await options.moveCaret(place);
      if (!disposed) options.onStatus(done);
    } catch {
      if (!disposed) options.onStatus('그 자리에는 커서를 놓을 수 없습니다.');
    }
  };

  /** The first place that the page with that number shows. */
  function pageStart(number: number): Place | null {
    let before: Row | null = null;
    for (const row of rows()) {
      const page = options.placePage(opening(row));
      if (page === number) {
        // A page can begin in the middle of the paragraph before.
        const last = before && options.placePage({ ...opening(before), unit: before.text.length });
        return before && last === number ? inside(before, number) : opening(row);
      }
      if (page && page > number) break;
      if (page) before = row;
    }
    return before && inside(before, number);
  }
  function inside(row: Row, number: number): Place | null {
    let low = 0,
      high = row.text.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((options.placePage({ ...row, unit: middle }) ?? 0) < number) low = middle + 1;
      else high = middle;
    }
    const place = { section: row.section, paragraph: row.paragraph, unit: low };
    return options.placePage(place) === number ? place : null;
  }
  const title = (target: ReferenceTarget) => {
    const row = targets.rowOf(target);
    const text = visibleText(row?.text ?? '').slice(0, 60);
    if (target.kind === 'bookmark') return target.name!;
    if (target.kind === 'outline')
      return [row?.numberingLabel?.text, text].filter(Boolean).join(' ');
    return target.kind === 'footnote' || target.kind === 'endnote'
      ? `${target.id}) ${text.replace(/^\d+\s*/, '')}`
      : text;
  };

  // Ctrl and a click follow a link. The click puts the caret there first.
  const mac = /Mac/.test(options.root.ownerDocument.defaultView?.navigator?.platform ?? '');
  let pressed: PointerEvent | null = null;
  const down = (event: PointerEvent) => {
    const command = mac ? event.metaKey : event.ctrlKey;
    const text = (event.target as Element | null)?.matches?.('[data-hwpjs-surface] canvas');
    pressed = text && command && !event.button && !event.altKey && !event.shiftKey ? event : null;
  };
  const up = (event: PointerEvent) => {
    const from = pressed;
    pressed = null;
    if (!from || Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) > 4) return;
    setTimeout(() => void tool.follow(true), 60);
  };
  options.root.addEventListener('pointerdown', down, true);
  options.root.addEventListener('pointerup', up, true);

  const tool = {
    /** Follows the cross reference or the web link at the caret. */
    async follow(quiet = false): Promise<void> {
      const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
      if (busy || disposed || !selection) return;
      busy = true;
      try {
        const { section, paragraph, startUnit: unit } = selection;
        const found = await targets.read().catch(() => null);
        // HWP5 counts both marks of the field as letters.
        const marks = content()?.format === 'hwp5' ? 1 : 0;
        const reference = found?.references.find(
          (row) =>
            row.section === section &&
            row.paragraph === paragraph &&
            row.start - marks <= unit &&
            unit <= row.end + marks,
        );
        if (disposed) return;
        if (reference) {
          const named = commandTarget(reference.command, found!.targets);
          if (!named) {
            options.onStatus('이 상호 참조의 대상이 문서에 없습니다.');
            return;
          }
          const { target } = named;
          await go(target, `${kinds[target.kind as Kind]} ‘${title(target)}’(으)로 갔습니다.`);
          return;
        }
        const link = await options.link().catch(() => null);
        const url = link?.operation === 'retarget' ? link.target.url : null;
        if (disposed) return;
        if (url && /^https?:/i.test(url)) {
          options.root.ownerDocument.defaultView?.open(url, '_blank', 'noopener,noreferrer');
          options.onStatus('링크를 새 창에서 열었습니다.');
          return;
        }
        if (!quiet) options.onStatus('이 자리에는 따라갈 상호 참조나 링크가 없습니다.');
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
      const found = await targets.read().catch(() => null);
      busy = false;
      if (disposed) return;
      const all = found?.targets ?? [];
      const doc = options.root.ownerDocument;
      const dismiss = () => {
        close();
        options.onClose();
      };
      const view = createDialogLayer(options.root, {
        role: 'go-to-dialog',
        title: '찾아가기',
        mode: 'modal',
        onDismiss: dismiss,
      });
      dialog = view;
      view.body.className += ' hwp-dialog-fields';
      const field = <T extends HTMLElement>(name: string, input: T): T => {
        const label = doc.createElement('label');
        label.append(`${name} `, input);
        view.body.append(label);
        return input;
      };
      const kind = field('찾아갈 곳', doc.createElement('select'));
      for (const [value, name] of Object.entries(kinds))
        if (value === 'page' || value === 'section' || all.some((one) => one.kind === value))
          kind.append(new Option(name, value));
      const number = field('번호', doc.createElement('input'));
      Object.assign(number, { type: 'number', min: '1', step: '1', value: '1' });
      const list = field('목록', doc.createElement('select'));
      list.size = 8;
      const status = doc.createElement('p');
      status.setAttribute('role', 'status');
      view.body.append(status);
      const button = (name: string, run: () => void) => {
        const made = doc.createElement('button');
        made.type = 'button';
        made.textContent = name;
        made.addEventListener('click', run);
        view.footer.append(made);
        return made;
      };
      const counted = () => kind.value === 'page' || kind.value === 'section';
      const openings = new Map<number, Row>();
      for (const row of rows()) if (!openings.has(row.section)) openings.set(row.section, row);
      const add = button('이동', () => {
        const value = Number(number.value);
        const target = counted() ? null : all[Number(list.value || -1)];
        const row = openings.get(value - 1);
        const place = target ?? (kind.value === 'page' ? pageStart(value) : row && opening(row));
        if (!place) {
          status.textContent =
            kind.value === 'page' ? '그 쪽을 찾지 못했습니다.' : '그 구역이 없습니다.';
          return;
        }
        close();
        const name = kinds[kind.value as Kind];
        const done = target
          ? `${name} ‘${title(target)}’(으)로 갔습니다.`
          : `${value}${name}으로 갔습니다.`;
        void go(place, done).then(options.onClose);
      });
      button('취소', dismiss);
      view.setDefaultButton(add);
      const refresh = () => {
        const most = kind.value === 'page' ? options.pageCount() : openings.size;
        const shown = counted();
        (number.parentElement as HTMLElement).hidden = !shown;
        (list.parentElement as HTMLElement).hidden = shown;
        const value = Number(number.value);
        const valid = Number.isInteger(value) && value >= 1;
        add.disabled = shown ? !valid : !list.value;
        status.textContent = shown
          ? `이 문서는 ${most}${kinds[kind.value as Kind]}까지 있습니다.`
          : '';
      };
      const relist = () => {
        list.replaceChildren(
          ...all.flatMap((target, index) =>
            target.kind === kind.value ? [new Option(title(target), String(index))] : [],
          ),
        );
        list.selectedIndex = list.options.length ? 0 : -1;
        refresh();
      };
      kind.addEventListener('change', relist);
      number.addEventListener('input', refresh);
      list.addEventListener('change', refresh);
      list.addEventListener('dblclick', () => add.click());
      list.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        add.click();
      });
      relist();
      view.show(number);
      number.select();
    },
    dispose() {
      disposed = true;
      options.root.removeEventListener('pointerdown', down, true);
      options.root.removeEventListener('pointerup', up, true);
      close();
    },
  };
  return tool;
}
