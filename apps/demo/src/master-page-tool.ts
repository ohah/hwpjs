import type {
  ControlInsertOptions,
  DocumentProperties,
  HeadlessEditor,
  MasterPageProperties,
  MasterPageSide,
  MasterPageValues,
  SelectionTarget,
} from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';

interface BodyPlace {
  readonly section: number;
  readonly paragraph: number;
  readonly unit: number;
}
const sides = [
  ['both', '양 쪽'],
  ['odd', '홀수 쪽'],
  ['even', '짝수 쪽'],
] as const satisfies readonly (readonly [MasterPageSide, string])[];
const alignments = [
  ['left', '왼쪽'],
  ['center', '가운데'],
  ['right', '오른쪽'],
] as const;
const positions = [
  ['top', '머리말 위 여백'],
  ['center', '종이 가운데'],
  ['bottom', '꼬리말 아래 여백'],
] as const;
/** The engine's sign for the page number, and what stands for it in the field. */
const PAGE_NUMBER = '\ufffc',
  NUMBER_WORD = '{쪽}';
const shown = (line: string) => line.replaceAll(PAGE_NUMBER, NUMBER_WORD);
const stored = (line: string) => line.replaceAll(NUMBER_WORD, PAGE_NUMBER);

/** The window that makes, changes and takes away what stands behind the pages of a section. */
export function createMasterPageTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  /** Makes one edit and says how it went. */
  insert(
    place: BodyPlace,
    value: ControlInsertOptions,
    done: string,
    refused: string,
  ): Promise<boolean>;
  moveCaret(place: BodyPlace): Promise<void>;
  /** A body paragraph of the page on view. */
  pagePlace(): BodyPlace | null | undefined;
  onStatus(text: string): void;
  onClose(): void;
}) {
  const { editor, root } = options,
    doc = root.ownerDocument;
  let dialog: ReturnType<typeof createDialogLayer> | undefined,
    busy = false,
    disposed = false;
  const close = () => {
    dialog?.destroy();
    dialog = undefined;
  };
  function caret(): BodyPlace | null {
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    return selection
      ? { section: selection.section, paragraph: selection.paragraph, unit: selection.startUnit }
      : null;
  }
  async function read(): Promise<DocumentProperties['masterPages']> {
    busy = true;
    try {
      const reply = (await editor.readResource(
        { kind: 'document-properties' },
        { token: editor.getEditorState().token },
      )) as unknown as DocumentProperties;
      return reply.masterPages ?? null;
    } catch {
      return null;
    } finally {
      busy = false;
    }
  }

  async function open() {
    if (dialog || busy || disposed) return;
    if (root.querySelector('dialog[open]')) {
      options.onStatus('열린 창을 먼저 닫아주세요.');
      return;
    }
    const pages = await read();
    if (disposed) return;
    const place = caret() ?? options.pagePlace();
    const now = place && pages?.[place.section];
    if (!pages)
      return options.onStatus(
        '바탕쪽은 HWPX 문서에서 만들고 지웁니다. HWP 문서의 바탕쪽 글은 쪽 위에서 바로 고치세요.',
      );
    if (!place || !now) return options.onStatus('본문에 커서를 놓고 다시 해 보세요.');
    show(place, now, pages.length);
  }

  function show(place: BodyPlace, now: readonly MasterPageProperties[], sections: number) {
    const dismiss = () => {
      close();
      options.onClose();
    };
    const view = createDialogLayer(root, {
      role: 'master-page-dialog',
      title: '바탕쪽',
      mode: 'modal',
      onDismiss: dismiss,
    });
    dialog = view;
    view.body.className += ' hwp-dialog-fields';
    const field = <T extends HTMLElement>(name: string, input: T, to: HTMLElement): T => {
      const label = doc.createElement('label');
      label.dataset.wide = '';
      label.append(`${name} `, input);
      to.append(label);
      return input;
    };
    const select = (rows: readonly (readonly [string, string])[]) => {
      const made = doc.createElement('select');
      for (const [value, label] of rows) made.append(new Option(label, value));
      return made;
    };
    const button = (name: string, run: () => void) => {
      const made = doc.createElement('button');
      made.type = 'button';
      made.textContent = name;
      made.addEventListener('click', run);
      return made;
    };
    const has = (side: string) => now.find((row) => row.pages === side);
    const side = field(
      '적용 쪽',
      select(sides.map(([value, name]) => [value, has(value) ? `${name} (있음)` : name])),
      view.body,
    );
    side.value = now[0]?.pages ?? 'both';
    const fields = doc.createElement('div');
    fields.className = 'hwp-dialog-fields';
    fields.dataset.wide = '';
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    view.body.append(fields, status);

    let values: () => MasterPageValues | null = () => null;
    const run = (masterPage: MasterPageValues, done: string) => {
      close();
      void (async () => {
        const changed = await options.insert(
          place,
          { kind: 'master-page', masterPage },
          done,
          '이 구역의 바탕쪽은 바꿀 수 없습니다.',
        );
        if (changed && !disposed) await options.moveCaret(place).catch(() => {});
        if (!disposed) options.onClose();
      })();
    };
    const apply = button('설정', () => {
      const masterPage = values();
      if (masterPage)
        run(masterPage, has(side.value) ? '바탕쪽을 바꿨습니다.' : '바탕쪽을 넣었습니다.');
      else dismiss();
    });
    const remove = button('지우기', () =>
      run({ pages: side.value as MasterPageSide, remove: true }, '바탕쪽을 지웠습니다.'),
    );
    view.footer.append(remove, apply, button('취소', dismiss));
    view.setDefaultButton(apply);

    /** Lines that make the whole page, for a new one or one that holds nothing else. */
    function showLines(page: MasterPageProperties | undefined) {
      const text = field('내용', doc.createElement('textarea'), fields);
      Object.assign(text, {
        rows: 4,
        maxLength: 4000,
        value: (page?.lines ?? []).map(shown).join('\n'),
      });
      fields.append(
        button('쪽 번호 넣기', () => {
          text.setRangeText(NUMBER_WORD, text.selectionStart, text.selectionEnd, 'end');
          text.dispatchEvent(new Event('input'));
          text.focus();
        }),
      );
      const alignment = field('가로 정렬', select(alignments), fields);
      alignment.value = page?.alignment ?? 'left';
      const position = field('세로 자리', select(positions), fields);
      position.value = page?.position ?? 'top';
      const refresh = () => {
        apply.disabled = !text.value.trim();
      };
      text.addEventListener('input', refresh);
      refresh();
      status.textContent = '한 줄이 한 문단입니다. 본문 뒤에 쪽마다 나옵니다.';
      values = () => ({
        pages: side.value as MasterPageSide,
        lines: text.value.split('\n').map(stored),
        alignment: alignment.value as (typeof alignments)[number][0],
        position: position.value as (typeof positions)[number][0],
      });
      return text;
    }
    /** The words among the shapes, tables and pictures of a page made elsewhere. */
    function showTexts(page: MasterPageProperties) {
      const inputs = page.texts.map(({ index, text }, order) => {
        const input = field(`글 ${order + 1}`, doc.createElement('input'), fields);
        Object.assign(input, { type: 'text', value: text, maxLength: 4000 });
        return { index, text, input };
      });
      apply.disabled = !inputs.length;
      status.textContent = inputs.length
        ? '도형이나 표가 든 바탕쪽입니다. 글만 바꿀 수 있습니다.'
        : '바꿀 글이 없는 바탕쪽입니다. 지울 수는 있습니다.';
      values = () => {
        const texts = inputs
          .filter(({ text, input }) => input.value !== text)
          .map(({ index, input }) => ({ index, text: input.value }));
        return texts.length ? { pages: page.pages, texts } : null;
      };
      return inputs[0]?.input;
    }
    const refresh = () => {
      const page = has(side.value);
      fields.replaceChildren();
      remove.disabled = !page;
      const first = page && !page.lines ? showTexts(page) : showLines(page);
      if (sections > 1) status.textContent += ` ${place.section + 1}구역에 적용합니다.`;
      return first;
    };
    side.addEventListener('change', refresh);
    view.show(refresh() ?? side);
  }

  return {
    open,
    dispose() {
      disposed = true;
      close();
    },
  };
}
