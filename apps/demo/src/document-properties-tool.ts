import type {
  ControlInsertOptions,
  DocumentInfoValues,
  DocumentProperties,
  HeadlessEditor,
  PageHidingInsertValues,
  SectionSettingsValues,
  SelectionTarget,
} from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import { takesBack } from './edit-steps.ts';

interface BodyPlace {
  readonly section: number;
  readonly paragraph: number;
  readonly unit: number;
}
const hidden = [
  ['header', '첫 쪽에 머리말 감추기'],
  ['footer', '첫 쪽에 꼬리말 감추기'],
  ['masterPage', '첫 쪽에 바탕쪽 감추기'],
  ['border', '첫 쪽에 테두리 감추기'],
  ['fill', '첫 쪽에 배경 감추기'],
  ['pageNumber', '첫 쪽에 쪽 번호 감추기'],
] as const satisfies readonly (readonly [keyof PageHidingInsertValues, string])[];

/** `datetime-local` holds the time of the reader without a zone. */
const localTime = (time: number) =>
  new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** The window with what the file says about itself, and the one with the settings of a section. */
export function createDocumentPropertiesTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  /** Makes one edit and says how it went. */
  insert(
    place: BodyPlace,
    value: ControlInsertOptions,
    done: string,
    refused: string | ((reason: string) => string),
    undoWithPrevious?: boolean,
  ): Promise<boolean>;
  moveCaret(place: BodyPlace): Promise<void>;
  /** A body paragraph of the page on view. */
  pagePlace(): BodyPlace | null | undefined;
  /** Divides the page at the caret. */
  breakPage(): Promise<boolean>;
  openStatistics(): void;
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
    editor.getEditorState().content as
      | { format?: string; paragraphs?: { section: number; paragraph: number }[] }
      | undefined;
  function caret(): BodyPlace | null {
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    return selection
      ? { section: selection.section, paragraph: selection.paragraph, unit: selection.startUnit }
      : null;
  }

  /** Settings of a section belong to its body, also when the caret is in a cell. */
  const opening = (section = 0): BodyPlace | null => {
    const row = content()?.paragraphs?.find((one) => one.section === section);
    return row ? { section, paragraph: row.paragraph, unit: 0 } : null;
  };

  async function read(): Promise<DocumentProperties | null> {
    if (dialog || busy || disposed) return null;
    if (options.root.querySelector('dialog:modal')) {
      options.onStatus('열린 창을 먼저 닫아주세요.');
      return null;
    }
    busy = true;
    try {
      const reply = (await editor.readResource(
        { kind: 'document-properties' },
        { token: editor.getEditorState().token },
      )) as unknown as DocumentProperties;
      if (reply.info && reply.sections.every(Boolean)) return disposed ? null : reply;
    } catch {
      // The message below says it.
    } finally {
      busy = false;
    }
    options.onStatus('이 문서의 정보를 읽을 수 없습니다.');
    return null;
  }

  function layer(role: string, title: string) {
    const doc = options.root.ownerDocument;
    const dismiss = () => {
      close();
      options.onClose();
    };
    const view = createDialogLayer(options.root, {
      role,
      title,
      mode: 'modal',
      onDismiss: dismiss,
    });
    dialog = view;
    view.body.className += ' hwp-dialog-fields';
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    return {
      view,
      status,
      dismiss,
      field<T extends HTMLElement>(name: string, input: T, wide = true): T {
        const label = doc.createElement('label');
        if (wide) label.dataset.wide = '';
        const check = (input as unknown as HTMLInputElement).type === 'checkbox';
        label.append(...(check ? [input, name] : [`${name} `, input]));
        view.body.append(label);
        return input;
      },
      input(type: string, value: string) {
        const made = doc.createElement('input');
        Object.assign(made, { type, value });
        return made;
      },
      button(name: string, run: () => void) {
        const made = doc.createElement('button');
        made.type = 'button';
        made.textContent = name;
        made.addEventListener('click', run);
        view.footer.append(made);
        return made;
      },
    };
  }

  async function openInfo() {
    const info = (await read())?.info;
    if (!info) return;
    const { view, status, dismiss, field, input, button } = layer(
      'document-info-dialog',
      '문서 정보',
    );
    const text = (name: string, value: string) => {
      const made = field(name, input('text', value));
      made.maxLength = 1000;
      return made;
    };
    const fields = {
      title: text('제목', info.title),
      subject: text('주제', info.subject),
      author: text('지은이', info.author),
      keywords: text('키워드', info.keywords),
      description: field('설명', options.root.ownerDocument.createElement('textarea')),
    };
    Object.assign(fields.description, { value: info.description, rows: 4, maxLength: 4000 });
    const shown = info.created === null ? '' : localTime(info.created);
    const created = field('만든 날짜', input('datetime-local', shown));
    const about = [
      ...(info.modified === null
        ? []
        : [`마지막 저장: ${new Date(info.modified).toLocaleString('ko-KR')}`]),
      ...(info.savedBy ? [`저장한 사람: ${info.savedBy}`] : []),
    ].join(' · ');
    if (about) {
      const line = options.root.ownerDocument.createElement('p');
      line.textContent = about;
      view.body.append(line);
    }
    view.body.append(status);
    const values = (): DocumentInfoValues => {
      const changed: Record<string, string | number> = {};
      for (const [key, { value }] of Object.entries(fields))
        if (value !== info[key as keyof typeof fields]) changed[key] = value;
      if (created.value && created.value !== shown)
        changed.created = new Date(created.value).getTime();
      return changed;
    };
    const apply = button('설정', () => {
      const documentInfo = values();
      const place = caret() ?? options.pagePlace();
      close();
      if (!Object.keys(documentInfo).length) options.onClose();
      else if (!place) options.onStatus('본문에 커서를 놓고 다시 해 보세요.');
      else
        void (async () => {
          const done = await options.insert(
            opening() ?? place,
            { kind: 'document-info', documentInfo },
            '문서 정보를 바꿨습니다.',
            '이 문서의 정보는 바꿀 수 없습니다.',
          );
          if (done && !disposed) await options.moveCaret(place).catch(() => {});
          if (!disposed) options.onClose();
        })();
    });
    button('문서 통계', () => {
      close();
      options.openStatistics();
    });
    button('취소', dismiss);
    view.setDefaultButton(apply);
    const refresh = () => {
      const time = created.value ? new Date(created.value).getTime() : 0;
      apply.disabled = !(time >= 0) || !created.validity.valid;
      status.textContent = apply.disabled ? '만든 날짜를 확인하세요.' : '';
    };
    created.addEventListener('input', refresh);
    refresh();
    view.show(fields.title);
    fields.title.select();
  }

  /** HWP5 counts paragraphs from the start of a section, whose own marks stand first in the text. */
  const behind = (place: BodyPlace): BodyPlace =>
    content()?.format === 'hwp5'
      ? { section: place.section + 1, paragraph: 0, unit: 2 }
      : { ...place, section: place.section + 1 };
  /** The paragraph at the caret begins a new section. In the middle of one, the text behind it does. */
  async function breakSection(): Promise<boolean> {
    if (busy || disposed) return false;
    let place = caret();
    if (!place) {
      options.onStatus('새 구역을 시작할 자리에 커서를 놓으세요.');
      return false;
    }
    const { section, paragraph, unit } = place;
    const first = !content()?.paragraphs?.some(
      (row) => row.section === section && row.paragraph < paragraph,
    );
    const refused = '이 자리에서는 구역을 나눌 수 없습니다. 표나 글상자 밖의 본문에 커서를 두세요.';
    const divided = first || unit > 0;
    let undoPage: (() => Promise<boolean>) | undefined;
    if (divided) {
      if (!(await options.breakPage())) {
        options.onStatus(refused);
        return false;
      }
      undoPage = takesBack(editor);
      place = caret();
      if (!place) return false;
    }
    const done = await options.insert(
      place,
      { kind: 'section-break' },
      '구역을 나눴습니다.',
      (reason) =>
        reason === 'UnsupportedSectionBreakMemo'
          ? '메모가 있는 구역은 나눌 수 없습니다. 메모를 지운 뒤 다시 해 보세요.'
          : refused,
      divided,
    );
    if (!done) await undoPage?.();
    if (done && !disposed) await options.moveCaret(behind(place)).catch(() => {});
    if (!disposed) options.onClose();
    return done;
  }

  async function openSection() {
    const sections = (await read())?.sections;
    if (!sections) return;
    const place = caret() ?? options.pagePlace();
    const now = sections.find((row) => row?.section === place?.section);
    if (!place || !now) return options.onStatus('본문에 커서를 놓고 다시 해 보세요.');
    const { view, status, dismiss, field, input, button } = layer(
      'section-settings-dialog',
      '구역 설정',
    );
    const doc = options.root.ownerDocument;
    const select = (names: readonly (readonly [string, string])[]) => {
      const made = doc.createElement('select');
      for (const [value, label] of names) made.append(new Option(label, value));
      return made;
    };
    const start = field(
      '시작 쪽 번호',
      select([
        ['on', '앞 구역에 이어서'],
        ['own', '사용자 지정'],
      ]),
    );
    start.value = now.pageStart ? 'own' : 'on';
    const number = field('번호', input('number', String(now.pageStart || 1)));
    Object.assign(number, { min: '1', max: '65535', step: '1' });
    const check = (name: string, checked: boolean) => {
      const made = field(name, input('checkbox', 'on'), false);
      made.checked = checked;
      return made;
    };
    const parts = hidden.map(([part, name]) => [part, check(name, now.hideFirst[part])] as const);
    const empty = check('쪽 첫머리의 빈 줄 감추기', now.hideEmptyLine);
    const scope = field(
      '적용 범위',
      select([
        ['section', `현재 구역 (${now.section + 1}구역)`],
        ...(sections.length > 1
          ? [['document', `문서 전체 (${sections.length}구역)`] as const]
          : []),
        ['new', '새 구역으로 (커서 자리부터)'],
      ]),
    );
    view.body.append(status);
    const apply = button('설정', () => {
      const sectionSettings: SectionSettingsValues = {
        pageStart: start.value === 'on' ? 0 : Number(number.value),
        hideFirst: Object.fromEntries(parts.map(([part, box]) => [part, box.checked])),
        hideEmptyLine: empty.checked,
      };
      const range = scope.value;
      close();
      void (async () => {
        let back = place;
        let targets: BodyPlace[] = [opening(place.section) ?? place];
        let undoSteps: (() => Promise<boolean>) | undefined;
        if (range === 'new') {
          if (!(await breakSection())) return;
          undoSteps = takesBack(editor);
          back = caret() ?? place;
          targets = [back];
        } else if (range === 'document')
          targets = sections.flatMap((_, section) => opening(section) ?? []);
        for (const [index, target] of targets.entries()) {
          const done = await options.insert(
            target,
            { kind: 'section-settings', sectionSettings },
            '구역 설정을 바꿨습니다.',
            '이 구역의 설정은 바꿀 수 없습니다.',
            index > 0 || range === 'new',
          );
          if (!done) {
            if (await undoSteps?.()) back = place;
            break;
          }
          undoSteps = takesBack(editor);
        }
        if (disposed) return;
        await options.moveCaret(back).catch(() => {});
        options.onClose();
      })();
    });
    button('취소', dismiss);
    view.setDefaultButton(apply);
    const refresh = () => {
      number.disabled = start.value === 'on';
      const value = Number(number.value);
      const valid = number.disabled || (Number.isInteger(value) && value >= 1 && value <= 65535);
      apply.disabled = !valid;
      status.textContent = valid ? '' : '번호는 1~65535로 적어 주세요.';
    };
    start.addEventListener('change', refresh);
    number.addEventListener('input', refresh);
    refresh();
    view.show(start);
  }

  return {
    openInfo,
    openSection,
    breakSection,
    dispose() {
      disposed = true;
      close();
    },
  };
}
