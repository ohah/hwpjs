import {
  EDIT_OBJECTS_COMMAND,
  INSERT_CONTROL_COMMAND,
  SPLICE_TEXT_COMMAND,
  createParagraphSelection,
  getControlInsertAvailability,
  type ControlInsertOptions,
  type DrawingInsertBox,
  type HeadlessEditor,
  type InsertControlPayload,
  type ColumnsInsertValues,
  type PageNumberInsertValues,
  type SelectionTarget,
} from '@hwpjs/core';
import { hwp5StructuralEditableStart } from '../../../js/hwp5-structural-edit-boundary.mjs';
import { NEW_DRAWING_SIZE, newDrawingShape } from '../../../web/preview/new-drawing-placement.mjs';
import { wordAround } from '../../../web/preview/text-input.mjs';
import type {
  BodyPlace,
  DrawingGestureEnd,
  DrawnShape,
  NewDrawingKind,
  PageAreaKind,
  PageAreaPlace,
} from '../../../packages/vanilla/src/new-drawing.ts';
import type { CellBlockPlace, CellBlockReach } from '@hwpjs/vanilla';
import type { InlineObjectCaretCapture } from './inline-object-insert-port.ts';
import type { ActionAvailability } from './shell-contract.ts';
import { apartTextBox } from './apart-text-box.ts';
import { cellPictureForm } from './background-image-fields.ts';
import { createDialogLayer } from './dialog-layer.ts';
import { dateForm, dutmalForm, overlapForm, turnForm } from './letter-insert-forms.ts';
import { sendFresh } from './edit-steps.ts';
// @ts-ignore Pure unit rules shared with the plain preview.
import { sourceTextChange } from '../../../web/preview/text-offsets.mjs';
import { pageBorderForm, type PageBorderState } from './page-border-form.ts';
import { columnWidthFields, createDefinitionInserter } from './definition-tools.ts';
import { openNumberingDialog, readParagraphNumbering } from './numbering-dialog.ts';
import type { ParagraphMoveHost } from './paragraph-move-tool.ts';
import './shape-insert.css';

export interface ControlInsertHost extends ParagraphMoveHost {
  startDrawing?(kind: NewDrawingKind, done: (end: DrawingGestureEnd) => void): boolean;
  cancelDrawing?(): void;
  selectDrawnShape?(shape: DrawnShape): Promise<boolean>;
  getPageArea?(kind: PageAreaKind): PageAreaPlace | null;
  getPageOpening?(): BodyPlace | null;
  getObjectPlace?(): BodyPlace | null;
  getCaretLineWidth?(): number | null;
  getCellBlockReach?(): CellBlockReach | null;
  getCellBlockPlace?(): CellBlockPlace | null;
  selectCellBlock?(block: CellBlockPlace): boolean;
}
const shapes: readonly (readonly [NewDrawingKind, string, string])[] = [
  ['rectangle', '사각형', 'M4 7h24v18H4z'],
  [
    'rounded-rectangle',
    '둥근 사각형',
    'M9 7h14a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-8a5 5 0 0 1 5-5z',
  ],
  ['ellipse', '타원', 'M4 16a12 9 0 1 0 24 0a12 9 0 1 0-24 0z'],
  ['triangle', '삼각형', 'M16 6 28 26H4z'],
  ['diamond', '마름모', 'M16 5 28 16 16 27 4 16z'],
  ['arc', '호', 'M7 6A19 19 0 0 1 26 25'],
  ['line', '선', 'M5 26 27 6'],
  ['arrow', '화살표', 'M5 26 27 6M17 7 27 6 26 16'],
  ['corners', '다각형', 'M5 14 16 5l11 7-4 14H9z'],
  ['curve', '곡선', 'M4 24C8 4 14 6 17 16s7 8 11-8'],
  ['polygon', '자유선', 'M4 22c4-14 8-14 11-6s8 8 13-7'],
  ['textbox', '글상자', 'M4 7h24v18H4zM10 13h12M16 13v8'],
];
const reasons: Record<string, string> = {
  ControlInsertionUnavailable: '이 문서에는 도형, 머리말, 꼬리말을 새로 넣을 수 없습니다.',
  ControlInsertRequiresFullDocument: '문서 전체가 열린 상태에서 사용할 수 있습니다.',
  HistoryV2Required: '편집 이력 지원이 확인되지 않아 넣을 수 없습니다.',
};
const areaName = { header: '머리말', footer: '꼬리말' } as const;
const pageNames = { both: '양 쪽', odd: '홀수 쪽', even: '짝수 쪽' } as const;
type AreaPages = keyof typeof pageNames;
type NumberLimits = Readonly<{ min: string; max: string; step: string }>;
const unitsPerMillimeter = 7200 / 25.4;
const mostOwnWidths = 5;
const hidableParts = [
  ['header', '머리말'],
  ['footer', '꼬리말'],
  ['masterPage', '바탕쪽'],
  ['border', '쪽 테두리'],
  ['fill', '쪽 배경'],
  ['pageNumber', '쪽 번호'],
] as const;
const numberPositions = {
  'bottom-center': '가운데 아래',
  'bottom-left': '왼쪽 아래',
  'bottom-right': '오른쪽 아래',
  'top-center': '가운데 위',
  'top-left': '왼쪽 위',
  'top-right': '오른쪽 위',
  'outside-bottom': '바깥쪽 아래',
  'outside-top': '바깥쪽 위',
  'inside-bottom': '안쪽 아래',
  'inside-top': '안쪽 위',
  none: '쪽 번호 없음',
} as const satisfies Record<PageNumberInsertValues['position'], string>;
const numberFormats = {
  digit: '1, 2, 3',
  'circled-digit': '①, ②, ③',
  'roman-capital': 'I, II, III',
  'roman-small': 'i, ii, iii',
  'latin-capital': 'A, B, C',
  'latin-small': 'a, b, c',
  'hangul-syllable': '가, 나, 다',
  ideograph: '一, 二, 三',
} as const satisfies Record<NonNullable<PageNumberInsertValues['format']>, string>;

type Tail<List extends unknown[]> = List extends [unknown, ...infer Rest] ? Rest : never;

/** Drawings, headers, footers and memos. The surface finds the place, Core makes one edit. */
export function createControlInsertTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  host(): ControlInsertHost | undefined;
  captureCaret(): InlineObjectCaretCapture | null;
  onStatus(text: string): void;
  onClose(): void;
  onPresentationChange(): void;
}) {
  const { editor } = options;
  let dialog: ReturnType<typeof createDialogLayer> | undefined,
    busy = false,
    disposed = false;

  function presentation(
    kind:
      | 'shape'
      | 'memo'
      | 'page-area'
      | 'page-number'
      | 'page'
      | 'columns'
      | 'caption'
      | 'text'
      | 'cell'
      | PageAreaKind,
  ): ActionAvailability {
    if (busy || disposed) return { enabled: false, reason: '넣는 중입니다.' };
    const available = getControlInsertAvailability(editor.getEditorState());
    if (!available.enabled)
      return { enabled: false, reason: reasons[available.reason ?? ''] ?? available.reason };
    if (kind === 'caption')
      return options.host()?.getObjectPlace?.()
        ? { enabled: true, surfaceSelection: true }
        : { enabled: false, reason: '개체를 고르거나 표 안에 커서를 두세요.' };
    if (kind === 'cell' && !caretCell())
      return { enabled: false, reason: '표의 셀 안에 커서를 두세요.' };
    if (kind !== 'shape' && kind !== 'header' && kind !== 'footer') return { enabled: true };
    const host = options.host();
    if (kind === 'shape')
      return host?.startDrawing
        ? { enabled: true, surfaceSelection: true }
        : { enabled: false, reason: '문서 화면이 준비되면 사용할 수 있습니다.' };
    const area = host?.getPageArea?.(kind);
    if (area?.shown || area?.anchor) return { enabled: true, surfaceSelection: true };
    return {
      enabled: false,
      reason: area
        ? `${areaName[kind]}을 붙일 본문 문단이 이 쪽에 없습니다.`
        : `이 쪽에는 ${areaName[kind]} 영역이 없습니다. 편집 용지에서 여백을 먼저 정하세요.`,
    };
  }

  async function insert(
    target: () => InsertControlPayload['target'] | Promise<InsertControlPayload['target']>,
    value: ControlInsertOptions,
    done: string,
    refused:
      | string
      | ((
          reason: string,
        ) => string) = '이 자리에는 넣을 수 없습니다. 다른 본문 문단에서 다시 해 보세요.',
    undoWithPrevious = false,
  ): Promise<boolean> {
    busy = true;
    options.onPresentationChange();
    try {
      const result = await sendFresh(editor, async () => {
        const payload = {
          target: await target(),
          selectionVersion: editor.getEditorState().stateVersion,
          options: value,
          ...(undoWithPrevious && { undoWithPrevious: true as const }),
        };
        return editor.dispatchCommand(INSERT_CONTROL_COMMAND, payload);
      });
      if (disposed) return false;
      const committed = result.status === 'committed-with-snapshot';
      options.onStatus(
        committed
          ? done
          : result.status === 'committed-refresh-required'
            ? '넣은 결과를 화면에서 확인해야 합니다. 다시 넣지 마세요.'
            : typeof refused === 'string'
              ? refused
              : refused(String(result.error ?? '')),
      );
      return committed;
    } catch {
      if (!disposed) options.onStatus(typeof refused === 'string' ? refused : refused(''));
      return false;
    } finally {
      busy = false;
      if (!disposed) options.onPresentationChange();
    }
  }
  const hwp5 = () =>
    (editor.getEditorState().content as { format?: string } | undefined)?.format === 'hwp5';
  /** A body place that does not need to hold the caret. */
  const at = (place: BodyPlace) => () => {
    const state = editor.getEditorState();
    if (!hwp5())
      return editor.getInlineObjectInsertTarget(
        { section: place.section, paragraph: place.paragraph + 1 },
        place.unit,
      );
    const row = (
      state.content as { paragraphs?: { section: number; paragraph: number }[] }
    ).paragraphs?.find((p) => p.section === place.section && p.paragraph === place.paragraph);
    return createParagraphSelection(state, {
      section: place.section,
      paragraph: place.paragraph,
      startUnit: Math.max(place.unit, row ? hwp5StructuralEditableStart(row) : 0),
    });
  };

  const drawingOptions = (kind: NewDrawingKind, box: DrawingInsertBox) =>
    ({ kind: newDrawingShape(kind).kind, box }) as ControlInsertOptions;

  async function insertAtCaret(kind: NewDrawingKind) {
    if (kind === 'polygon' || kind === 'corners' || kind === 'curve') {
      options.onStatus('다각형, 곡선, 자유선은 쪽에서 직접 그려야 합니다.');
      return;
    }
    const caret = options.captureCaret();
    if (!caret?.current()) {
      options.onStatus('커서 자리에 넣으려면 본문에 커서를 먼저 놓으세요.');
      return;
    }
    const name = shapes.find(([id]) => id === kind)![1];
    // A narrow cell or column and a low box or header take a smaller one of the same shape.
    const line = options.host()?.getCaretLineWidth?.();
    const place = apartTextBox(editor.getEditorState(), line);
    const scale = Math.min(
      1,
      Math.max(line ?? NEW_DRAWING_SIZE.width, 567) / NEW_DRAWING_SIZE.width,
      Math.max(place?.height ?? NEW_DRAWING_SIZE.height, 567) / NEW_DRAWING_SIZE.height,
    );
    const size = {
      width: Math.floor(NEW_DRAWING_SIZE.width * scale),
      height: Math.floor(NEW_DRAWING_SIZE.height * scale),
    };
    await insert(
      () =>
        hwp5()
          ? (editor.getEditorState().selection as SelectionTarget)
          : editor.getInlineObjectInsertTarget(caret.selector, caret.unit, {
              affinity: caret.affinity ?? 'forward',
            }),
      drawingOptions(kind, { ...size, inLine: true, ...newDrawingShape(kind).box }),
      `${name}${['textbox', 'arrow', 'diamond', 'arc'].includes(kind) ? '를' : '을'} 커서 자리에 넣었습니다.`,
    );
  }
  async function finish(end: DrawingGestureEnd, kind: NewDrawingKind) {
    if (disposed) return;
    if (end.kind === 'cancelled') options.onStatus('도형 그리기를 그만두었습니다.');
    else if (end.kind === 'no-place')
      options.onStatus('이 쪽에는 도형을 붙일 본문 문단이 없습니다.');
    else if (end.kind === 'caret') await insertAtCaret(kind);
    else {
      const { shape } = end;
      const text = kind === 'textbox';
      const placed = await insert(
        at(shape.place),
        drawingOptions(kind, shape.box),
        text ? '글상자를 넣었습니다. 바로 입력하세요.' : '도형을 넣었습니다.',
      );
      if (placed && !text && !disposed && (await options.host()?.selectDrawnShape?.(shape))) return;
    }
    if (!disposed) options.onClose();
  }

  function close() {
    const open = dialog;
    dialog = undefined;
    open?.destroy();
  }
  function choose(kind: NewDrawingKind) {
    close();
    const started = options.host()?.startDrawing?.(kind, (end) => void finish(end, kind)) === true;
    options.onStatus(
      started
        ? kind === 'polygon'
          ? '쪽에서 선을 따라 끄세요. 시작한 곳에서 끝내면 닫힌 도형이 됩니다. Esc 키는 그만둡니다.'
          : kind === 'corners' || kind === 'curve'
            ? '점을 놓을 곳을 차례로 누르세요. 두 번 누르면 끝나고, 첫 점을 누르면 닫힌 도형이 됩니다. Backspace 키는 마지막 점을 지우고, Esc 키는 그만둡니다.'
            : '쪽에서 끌어 그리세요. Enter 키는 커서 자리에 넣고, Esc 키는 그만둡니다.'
        : '쪽 보기에서만 도형을 그릴 수 있습니다.',
    );
    if (!started) options.onClose();
  }
  function openShapes() {
    if (dialog || !presentation('shape').enabled) return;
    if (options.root.querySelector('dialog:modal')) {
      options.onStatus('열린 창을 먼저 닫아주세요.');
      return;
    }
    const doc = options.root.ownerDocument;
    const view = createDialogLayer(options.root, {
      role: 'shape-insert-dialog',
      title: '도형 넣기',
      mode: 'modal',
      onDismiss: () => {
        close();
        options.onClose();
      },
    });
    dialog = view;
    const list = doc.createElement('div');
    list.className = 'hwp-shape-choices';
    const buttons = shapes.map(([kind, name, path]) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.dataset.shape = kind;
      const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 32 32');
      icon.setAttribute('aria-hidden', 'true');
      const outline = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      outline.setAttribute('d', path);
      icon.append(outline);
      const label = doc.createElement('span');
      label.textContent = name;
      button.append(icon, label);
      button.onclick = () => choose(kind);
      return button;
    });
    list.append(...buttons);
    const help = doc.createElement('p');
    help.textContent = '고른 뒤 쪽에서 끌어 그립니다. Shift 키를 누르면 가로와 세로가 같아집니다.';
    view.body.append(list, help);
    view.show(buttons[0]);
  }

  /** A memo is about the selected text, or about the word at the caret. */
  async function insertMemo() {
    if (!presentation('memo').enabled) return;
    const { selection, content } = editor.getEditorState() as {
      selection?: SelectionTarget | null;
      content?: { paragraphs?: { section: number; paragraph: number; text: string }[] };
    };
    const row =
      selection &&
      content?.paragraphs?.find(
        (p) => p.section === selection.section && p.paragraph === selection.paragraph,
      );
    const [start, end] = !row
      ? [0, 0]
      : selection.startUnit === selection.endUnit
        ? (wordAround(row, selection.startUnit) ?? [0, 0])
        : [selection.startUnit, selection.endUnit];
    if (!row || start === end) options.onStatus('메모를 달 글을 먼저 고르세요.');
    else
      await insert(
        at({ section: row.section, paragraph: row.paragraph, unit: start }),
        { kind: 'memo', memo: { length: end - start, author: '사용자' } },
        '메모를 넣었습니다. 바로 입력하세요.',
      );
    if (!disposed) options.onClose();
  }

  async function moveCaret({ section, paragraph, unit }: BodyPlace) {
    const state = editor.getEditorState();
    await editor.setSelection(
      createParagraphSelection(state, { section, paragraph, startUnit: unit }),
      { stateVersion: state.stateVersion },
    );
  }

  /** One for some of the pages stands beside the one that this page shows already. */
  async function openPageArea(kind: PageAreaKind, pages?: AreaPages) {
    if (!presentation(kind).enabled) return;
    const area = options.host()?.getPageArea?.(kind);
    const name = areaName[kind];
    const there =
      pages === undefined || pages === area?.shown?.pages || !area?.anchor ? area?.shown : null;
    if (there) {
      try {
        await moveCaret({ ...there, unit: 0 });
        options.onStatus(`${name}로 커서를 옮겼습니다.`);
      } catch {
        options.onStatus(`이 ${name}은 편집할 수 없습니다.`);
      }
    } else if (area?.anchor) {
      const { anchor, side } = area;
      const title = pages && pages !== 'both' ? `${pageNames[pages]} ${name}` : name;
      const placed = await insert(
        at(anchor),
        { kind, area: { ...area.area, ...(pages && { pages }) } },
        `${title}을 넣었습니다. 바로 입력하세요.`,
      );
      // The new one is on other pages, so the caret goes back to the text, behind its anchor.
      if (placed && pages && pages !== 'both' && pages !== side && !disposed) {
        await moveCaret({ ...anchor, unit: anchor.unit + (hwp5() ? 1 : 0) }).catch(() => {});
        options.onStatus(`${title}을 넣었습니다. ${pageNames[pages]}에서 편집할 수 있습니다.`);
      }
    }
    if (!disposed) options.onClose();
  }

  /** Changes the pages that show the header or the footer of this page. */
  function openPageAreaPages() {
    const areas = (['header', 'footer'] as const).flatMap((kind) => {
      const area = options.host()?.getPageArea?.(kind);
      return area?.shown && area.anchor
        ? [{ kind, shown: area.shown, anchor: area.anchor, side: area.side }]
        : [];
    });
    if (!areas.length) {
      options.onStatus('이 쪽에 보이는 머리말이나 꼬리말이 없습니다.');
      return;
    }
    const { selection, content } = editor.getEditorState() as {
      selection?: SelectionTarget | null;
      content?: {
        paragraphs?: { section: number; paragraph: number; selectionOwner?: string | null }[];
      };
    };
    const owner = content?.paragraphs?.find(
      (row) => row.section === selection?.section && row.paragraph === selection.paragraph,
    )?.selectionOwner;
    const fields: Parameters<typeof openChoices>[2] = ({ choice }) => {
      const kind = choice(
        '종류',
        Object.fromEntries(areas.map((area) => [area.kind, areaName[area.kind]])),
      );
      const pages = choice('적용 쪽', pageNames);
      const chosen = () => areas.find((area) => area.kind === kind.value)!;
      const show = () => {
        pages.value = chosen().shown.pages ?? 'both';
      };
      kind.addEventListener('change', show);
      show();
      return {
        first: areas.length > 1 ? kind : pages,
        state: () => presentation('page-area'),
        async apply() {
          const { shown, anchor, side, kind: area } = chosen();
          const value = pages.value as AreaPages;
          const placed = await insert(
            at(anchor),
            {
              kind: 'page-area-pages',
              pageAreaPages: { paragraph: shown.paragraph, pages: value },
            },
            `${areaName[area]}을 ${pageNames[value]}에 보입니다.`,
          );
          // A caret in an area that this page no longer shows goes to the text.
          const gone = value !== 'both' && value !== side && owner?.includes(`:${area}:`);
          if (placed && !disposed)
            await moveCaret(
              selection && !gone
                ? {
                    section: selection.section,
                    paragraph: selection.paragraph,
                    unit: selection.startUnit,
                  }
                : anchor,
            ).catch(() => {});
          if (!disposed) options.onClose();
        },
      };
    };
    openChoices('page-area-pages-dialog', '머리말/꼬리말 적용 쪽', fields, '적용');
  }

  /** A dialog of named choices that inserts one control. */
  function openChoices(
    role: string,
    title: string,
    fields: (add: {
      choice(title: string, names: Readonly<Record<string, string>>): HTMLSelectElement;
      check(title: string, checked: boolean): HTMLInputElement;
      number(title: string, value: number, limits: NumberLimits): HTMLInputElement;
      text(title: string, value: string): HTMLInputElement;
      color(title: string, value: string): HTMLInputElement;
      image(title: string): HTMLInputElement;
    }) => {
      first: HTMLElement;
      state(): ActionAvailability;
      apply(): Promise<void>;
    },
    action = '넣기',
  ) {
    if (dialog || busy || disposed) return;
    if (options.root.querySelector('dialog:modal')) {
      options.onStatus('열린 창을 먼저 닫아주세요.');
      return;
    }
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
    const row = <T extends HTMLElement>(title: string, field: T, before = true): T => {
      const label = doc.createElement('label');
      label.append(...(before ? [`${title} `, field] : [field, title]));
      view.body.append(label);
      field.addEventListener('change', refresh);
      return field;
    };
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    const apply = doc.createElement('button');
    const cancel = doc.createElement('button');
    apply.type = cancel.type = 'button';
    apply.textContent = action;
    cancel.textContent = '취소';
    function refresh() {
      const { enabled, reason } = form.state();
      apply.disabled = !enabled;
      status.textContent = enabled ? '' : (reason ?? '');
    }
    const form = fields({
      choice(title, names) {
        const select = doc.createElement('select');
        for (const [value, text] of Object.entries(names)) {
          const option = doc.createElement('option');
          option.value = value;
          option.textContent = text;
          select.append(option);
        }
        // Enter opens a list on some systems instead of going to the default button.
        select.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' || event.isComposing) return;
          event.preventDefault();
          apply.click();
        });
        return row(title, select);
      },
      check(title, checked) {
        const input = doc.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        return row(title, input, false);
      },
      number(title, value, { min, max, step }) {
        const input = doc.createElement('input');
        Object.assign(input, { type: 'number', min, max, step, value: String(value) });
        input.addEventListener('input', refresh);
        return row(title, input);
      },
      color(title, value) {
        const input = doc.createElement('input');
        Object.assign(input, { type: 'color', value });
        return row(title, input);
      },
      image(title) {
        const input = doc.createElement('input');
        Object.assign(input, { type: 'file', accept: 'image/png,image/jpeg,.png,.jpg,.jpeg' });
        return row(title, input);
      },
      text(title, value) {
        const input = doc.createElement('input');
        Object.assign(input, { type: 'text', maxLength: 200, value });
        input.addEventListener('input', refresh);
        return row(title, input);
      },
    });
    view.body.append(status);
    cancel.addEventListener('click', dismiss);
    apply.addEventListener('click', () => {
      const run = form.apply();
      close();
      void run;
    });
    view.footer.append(apply, cancel);
    view.setDefaultButton(apply);
    refresh();
    view.show(form.first);
    // What is typed first replaces the value.
    if (['number', 'text'].includes((form.first as HTMLInputElement).type))
      (form.first as HTMLInputElement).select();
  }

  function openPageAreaOptions() {
    openChoices('page-area-dialog', '머리말/꼬리말 넣기', ({ choice }) => {
      const kind = choice('종류', areaName);
      const pages = choice('적용 쪽', pageNames);
      return {
        first: kind,
        state: () => presentation(kind.value as PageAreaKind),
        apply: () => openPageArea(kind.value as PageAreaKind, pages.value as AreaPages),
      };
    });
  }

  /** The control is tied to a paragraph that begins on this page, and the caret stays where it is. */
  async function insertForPage(value: ControlInsertOptions, done: string) {
    const place = options.host()?.getPageOpening?.();
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    if (!place) options.onStatus('이 쪽에서 시작하는 본문 문단이 없습니다. 다른 쪽에서 해 보세요.');
    else {
      const placed = await insert(at(place), value, done);
      if (placed && selection && !disposed) {
        const { section, paragraph, startUnit } = selection;
        // HWP5 counts the new mark as a letter of its paragraph.
        const behind =
          hwp5() &&
          section === place.section &&
          paragraph === place.paragraph &&
          startUnit >= place.unit;
        await moveCaret({ section, paragraph, unit: startUnit + (behind ? 1 : 0) }).catch(() => {});
      }
    }
    if (!disposed) options.onClose();
  }
  /** Columns change the definition around the caret, so the text keeps its place. */
  async function changeColumns(columns: ColumnsInsertValues) {
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    const host = options.host();
    const anchor = host?.getPageArea?.('footer')?.anchor ?? host?.getPageArea?.('header')?.anchor;
    // Text in a table or a box has no columns of the body around it.
    const inBody =
      !selection ||
      (selection.section === anchor?.section && selection.paragraph === anchor.paragraph);
    if (!anchor || !inBody) options.onStatus('본문에 커서를 놓고 다시 해 보세요.');
    else {
      const placed = await insert(
        at(anchor),
        { kind: 'columns', columns },
        columns.count === 1 ? '단을 하나로 바꿨습니다.' : `${columns.count}단으로 나눴습니다.`,
      );
      if (placed && selection && !disposed)
        await moveCaret({
          section: selection.section,
          paragraph: selection.paragraph,
          unit: selection.startUnit,
        }).catch(() => {});
    }
    if (!disposed) options.onClose();
  }

  /** Makes a definition of the document for the paragraphs with the caret or the selection. */
  const define = createDefinitionInserter({
    editor,
    host: options.host,
    insert: (place, value, done) =>
      insert(
        at(place),
        value,
        done,
        '이 문단에는 적용할 수 없습니다. 다른 문단에서 다시 해 보세요.',
      ),
  });

  function openColumns() {
    const textWidth = options.host()?.getPageArea?.('footer')?.area.width ?? 42520;
    const fields: Parameters<typeof openChoices>[2] = ({ number, check }) => {
      const count = number('단 개수', 2, { min: '1', max: '10', step: '1' });
      const gap = number('단 사이 간격 (mm)', 8, { min: '0', max: '100', step: '0.1' });
      const line = check('구분선 넣기', false);
      const equal = check('단 너비 같게', true);
      const widths = columnWidthFields({ number, most: mostOwnWidths, gap, textWidth });
      const valid = () =>
        [count, gap].every(
          ({ value, min, max }) =>
            value.trim() !== '' && Number(value) >= Number(min) && Number(value) <= Number(max),
        ) && Number.isInteger(Number(count.value));
      return {
        first: count,
        state: () => {
          const several = valid() && count.value !== '1';
          gap.disabled = line.disabled = count.value === '1';
          equal.disabled = !several || Number(count.value) > mostOwnWidths;
          if (equal.disabled) equal.checked = true;
          widths.update(equal.checked ? 0 : Number(count.value));
          const state = presentation('columns');
          if (state.enabled && !valid())
            return { enabled: false, reason: '단 개수는 1~10, 간격은 0~100 mm로 적어 주세요.' };
          return state.enabled && !equal.checked && !widths.valid()
            ? {
                enabled: false,
                reason: '단 너비의 합이 본문 너비를 넘습니다. 단마다 5 mm는 있어야 합니다.',
              }
            : state;
        },
        apply: () =>
          changeColumns({
            count: Number(count.value),
            gap: Math.round(Number(gap.value) * unitsPerMillimeter),
            line: line.checked && count.value !== '1' ? 'solid' : 'none',
            ...(!equal.checked && { widths: widths.values() }),
          }),
      };
    };
    openChoices('columns-dialog', '다단 설정', fields, '적용');
  }

  /** The caret, when it stands in a cell of a table. */
  function caretCell(): SelectionTarget | null {
    const { selection, content } = editor.getEditorState() as {
      selection?: SelectionTarget | null;
      content?: { paragraphs?: { section: number; paragraph: number; tableCell?: unknown }[] };
    };
    if (!selection) return null;
    const { section, paragraph } = selection;
    const inCell = content?.paragraphs?.some(
      (row) => row.paragraph === paragraph && row.section === section && row.tableCell,
    );
    return inCell ? selection : null;
  }

  function openCellPicture() {
    const cell = caretCell();
    if (!cell) return options.onStatus('표의 셀 안에 커서를 두세요.');
    const place = { section: cell.section, paragraph: cell.paragraph, unit: cell.startUnit };
    // 셀을 블록으로 골랐으면 고른 셀마다 넣고 한 번에 되돌린다.
    const chosen = options.host()?.getCellBlockReach?.()?.cells,
      block = options.host()?.getCellBlockPlace?.() ?? null;
    openChoices(
      'cell-picture-dialog',
      '셀 배경 그림',
      (rows) =>
        cellPictureForm(
          rows,
          hwp5(),
          () => presentation('cell'),
          async (cellPicture) => {
            let placed = 0;
            for (const start of chosen?.map((row) => ({ ...row, unit: 0 })) ?? [place]) {
              const done = await insert(
                at(start),
                { kind: 'cell-picture', cellPicture },
                cellPicture ? '셀 배경 그림을 바꿨습니다.' : '셀 배경 그림을 없앴습니다.',
                '셀 배경 그림을 바꾸지 못했습니다. 저장된 표의 셀인지, 셀에 그림이 있는지 확인하세요.',
                placed > 0,
              );
              if (disposed) return;
              if (done) placed++;
              // 그림을 없앨 때는 그림이 없는 셀이 섞여 있어도 나머지를 이어서 바꾼다.
              else if (cellPicture) break;
            }
            if (placed && !(block && options.host()?.selectCellBlock?.(block)))
              await moveCaret(place).catch(() => {});
            if (!disposed) options.onClose();
          },
        ),
      '적용',
    );
  }

  /** The section with the caret, or that of the page on view. Its text stays as it is. */
  function openPageBorder() {
    const host = options.host();
    const place = host?.getPageOpening?.() ?? host?.getPageArea?.('footer')?.anchor;
    const { selection, content } = editor.getEditorState() as {
      selection?: SelectionTarget | null;
      content?: { pageBorders?: readonly PageBorderState[] };
    };
    if (!place) {
      options.onStatus('이 쪽에서 시작하는 본문 문단이 없습니다. 다른 쪽에서 해 보세요.');
      return;
    }
    const now = content?.pageBorders?.find((row) => row.section === place.section);
    openChoices(
      'page-border-dialog',
      '쪽 테두리/배경',
      (rows) =>
        pageBorderForm(
          rows,
          now,
          () => presentation('page'),
          async (pageBorder) => {
            const placed = await insert(
              at(place),
              { kind: 'page-border', pageBorder },
              '쪽 테두리와 배경을 바꿨습니다.',
            );
            if (placed && selection && !disposed)
              await moveCaret({
                section: selection.section,
                paragraph: selection.paragraph,
                unit: selection.startUnit,
              }).catch(() => {});
            if (!disposed) options.onClose();
          },
          hwp5(),
        ),
      '적용',
    );
  }

  function openPageNumber() {
    openChoices('page-number-dialog', '쪽 번호 넣기', ({ choice, check }) => {
      const position = choice('번호 위치', numberPositions);
      const format = choice('번호 모양', numberFormats);
      const dashes = check('줄표 넣기 (- 1 -)', true);
      return {
        first: position,
        state: () => {
          format.disabled = dashes.disabled = position.value === 'none';
          return presentation('page-number');
        },
        apply: () =>
          insertForPage(
            {
              kind: 'page-number',
              pageNumber: {
                position: position.value as PageNumberInsertValues['position'],
                format: format.value as PageNumberInsertValues['format'],
                dashes: dashes.checked,
              },
            },
            position.value === 'none'
              ? '이 쪽부터 쪽 번호를 표시하지 않습니다.'
              : '이 쪽부터 쪽 번호를 표시합니다.',
          ),
      };
    });
  }

  async function insertCaption() {
    const place = options.host()?.getObjectPlace?.();
    if (!place) options.onStatus('캡션을 달 개체를 고르거나 표 안에 커서를 두세요.');
    else
      await insert(
        at(place),
        { kind: 'caption', caption: {} },
        '캡션을 넣었습니다. 이어서 제목을 입력하세요.',
      );
    if (!disposed) options.onClose();
  }

  /** A line as wide as the text, which Hancom Office calls a paragraph band. */
  async function insertBand() {
    const width = options.host()?.getCaretLineWidth?.();
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    if (!width || !selection) options.onStatus('띠를 넣을 자리에 커서를 놓으세요.');
    else
      await insert(
        at({
          section: selection.section,
          paragraph: selection.paragraph,
          unit: selection.startUnit,
        }),
        { kind: 'line', box: { width, height: 0, inLine: true } },
        '문단 띠를 넣었습니다.',
      );
    if (!disposed) options.onClose();
  }

  /** The caret or the text selected in one paragraph, with that text. */
  function letters() {
    const { selection, content } = editor.getEditorState() as {
      selection?: SelectionTarget | null;
      content?: {
        paragraphs?: {
          section: number;
          paragraph: number;
          text: string;
          sourceOffsets?: unknown;
        }[];
      };
    };
    const row = content?.paragraphs?.find(
      (item) => item.section === selection?.section && item.paragraph === selection.paragraph,
    );
    if (!selection || !row) {
      options.onStatus('넣을 자리에 커서를 놓으세요.');
      return null;
    }
    const { startUnit, endUnit } = selection;
    return { selection, row, startUnit, endUnit, text: row.text.slice(startUnit, endUnit) };
  }
  /** Takes the place of the selected text in one step of the history. */
  async function insertLetters(
    at: NonNullable<ReturnType<typeof letters>>,
    value: ControlInsertOptions,
    done: string,
  ) {
    const { section, paragraph } = at.row;
    const units = sourceTextChange(
      { startUnit: at.startUnit, endUnit: at.endUnit },
      at.row.sourceOffsets,
    ) as { startUnit: number; endUnit: number };
    const place = { section, paragraph };
    busy = true;
    options.onPresentationChange();
    try {
      const result = await editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
        token: editor.getEditorState().token,
        edits: [
          ...(units.endUnit > units.startUnit
            ? [{ action: 'remove' as const, ...place, ...units }]
            : []),
          { action: 'insert', ...place, unit: units.startUnit, options: value },
        ],
      });
      if (disposed) return;
      if (!result.status.startsWith('committed')) throw Error(result.error ?? result.status);
      await moveCaret({ ...place, unit: at.startUnit + 1 }).catch(() => {});
      options.onStatus(done);
    } catch {
      if (!disposed)
        options.onStatus('이 자리에는 넣을 수 없습니다. 다른 글 자리에서 다시 해 보세요.');
    } finally {
      busy = false;
      if (!disposed) {
        options.onPresentationChange();
        options.onClose();
      }
    }
  }
  function openDate() {
    const at = letters();
    if (!at) return;
    openChoices('date-dialog', '날짜/시간 넣기', (rows) =>
      dateForm(rows, {
        code: !hwp5(),
        now: new Date(),
        presentation: () => presentation('text'),
        insert: (value, done) => insertLetters(at, value, done),
        async type(text) {
          const state = editor.getEditorState();
          const result = await editor.dispatchCommand(SPLICE_TEXT_COMMAND, {
            target: state.selection as SelectionTarget,
            text,
            selectionVersion: state.stateVersion,
          });
          if (disposed) return;
          options.onStatus(
            result.status.startsWith('committed')
              ? '날짜/시간을 넣었습니다.'
              : '이 자리에는 넣을 수 없습니다. 다른 글 자리에서 다시 해 보세요.',
          );
          options.onClose();
        },
      }),
    );
  }
  function openDutmal() {
    const at = letters();
    if (at)
      openChoices('dutmal-dialog', '덧말 넣기', (rows) =>
        dutmalForm(rows, {
          main: at.text,
          presentation: () => presentation('text'),
          insert: (value, done) => insertLetters(at, value, done),
        }),
      );
  }
  function openOverlap() {
    const at = letters();
    if (at)
      openChoices('overlap-dialog', '글자 겹치기', (rows) =>
        overlapForm(rows, {
          text: at.text,
          presentation: () => presentation('text'),
          insert: (value, done) => insertLetters(at, value, done),
        }),
      );
  }
  /** `turn` belongs to the objects that are selected now. */
  function openTurn(turn: (degrees: number) => Promise<void>) {
    openChoices(
      'object-turn-dialog',
      '개체 회전',
      (rows) => turnForm(rows, { presentation: () => ({ enabled: true }), turn }),
      '돌리기',
    );
  }

  function openClickField() {
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    if (!selection) {
      options.onStatus('누름틀을 넣을 자리에 커서를 놓으세요.');
      return;
    }
    const { section, paragraph, startUnit: unit, endUnit } = selection;
    openChoices('click-field-dialog', '누름틀 넣기', ({ text }) => {
      const guide = text('안내문', '이곳을 마우스로 누르고 내용을 입력하세요.');
      const help = text('도움말', '');
      const name = text('필드 이름', '');
      return {
        first: guide,
        state: () => {
          const state = presentation('text');
          return state.enabled && !guide.value.trim()
            ? { enabled: false, reason: '빈칸에 보일 안내문을 적어 주세요.' }
            : state;
        },
        async apply() {
          const clickField = {
            guide: guide.value,
            help: help.value,
            name: name.value,
            length: endUnit - unit,
          };
          const text = () =>
            (
              editor.getEditorState().content as {
                paragraphs?: { section: number; paragraph: number; text: string }[];
              }
            ).paragraphs?.find((row) => row.section === section && row.paragraph === paragraph)
              ?.text ?? '';
          const before = text();
          const placed = await insert(
            at({ section, paragraph, unit }),
            { kind: 'click-field', clickField },
            '누름틀을 넣었습니다.',
          );
          if (placed && !disposed) {
            // The guide is selected, so what is typed next takes its place.
            const state = editor.getEditorState();
            const added = clickField.length ? 0 : clickField.guide.length;
            // HWP5 counts the mark in front of it as a letter. In HWPX the number of a note
            // becomes one beside a field.
            const start = unit + (hwp5() ? 1 : Math.max(0, text().length - before.length - added));
            const end = start + (clickField.length || clickField.guide.length);
            await editor
              .setSelection(
                createParagraphSelection(state, {
                  section,
                  paragraph,
                  startUnit: start,
                  endUnit: end,
                }),
                { stateVersion: state.stateVersion },
              )
              .catch(() => {});
          }
          if (!disposed) options.onClose();
        },
      };
    });
  }

  function openNewNumber() {
    openChoices('new-number-dialog', '새 번호로 시작', ({ number }) => {
      const first = number('이 쪽의 번호', 1, { min: '1', max: '65535', step: '1' });
      const value = () => Number(first.value);
      return {
        first,
        state: () => {
          const state = presentation('page');
          return state.enabled && !(Number.isInteger(value()) && value() >= 1 && value() <= 65535)
            ? { enabled: false, reason: '번호는 1~65535로 적어 주세요.' }
            : state;
        },
        apply: () =>
          insertForPage(
            { kind: 'new-number', newNumber: { number: value() } },
            `이 쪽 번호를 ${value()}(으)로 시작합니다.`,
          ),
      };
    });
  }

  function openPageHiding() {
    openChoices('page-hiding-dialog', '쪽 감추기', ({ check }) => {
      const parts = hidableParts.map(([part, title]) => [part, check(title, false)] as const);
      return {
        first: parts[0][1],
        state: () => {
          const state = presentation('page');
          return state.enabled && !parts.some(([, field]) => field.checked)
            ? { enabled: false, reason: '이 쪽에서 감출 것을 고르세요.' }
            : state;
        },
        apply: () =>
          insertForPage(
            {
              kind: 'page-hiding',
              pageHiding: Object.fromEntries(parts.map(([part, field]) => [part, field.checked])),
            },
            '고른 것을 이 쪽에서 감췄습니다.',
          ),
      };
    });
  }

  /** 문서에 없어도 되는 번호 모양을 고르거나 수준마다 정한다. */
  function openNumbering(
    then?: () => void,
    outline?: Parameters<typeof openNumberingDialog>[0]['outline'],
  ) {
    if (dialog || !ready('text')) return;
    dialog = openNumberingDialog({
      root: options.root,
      editor,
      define,
      ...(outline && { outline }),
      onDismiss() {
        close();
        options.onClose();
      },
      onApply: close,
      onDone(placed) {
        if (placed) then?.();
        if (!disposed) options.onClose();
      },
    });
  }

  /** 그림을 글머리표로 쓰는 정의를 더해 고른 문단에 붙인다. */
  async function pictureBullet(picture: Uint8Array, id?: number): Promise<boolean> {
    if (dialog || !ready('text')) return false;
    const done = await define(
      (paragraphs) => ({
        kind: 'numbering',
        numbering: id === undefined ? { picture, paragraphs } : { picture, id },
      }),
      id === undefined ? '그림 글머리표를 붙였습니다.' : '그림 글머리표의 그림을 바꿨습니다.',
    );
    if (!disposed) options.onClose();
    return done;
  }
  async function checkBullet(): Promise<boolean> {
    if (dialog || !ready('text')) return false;
    const done = await define(
      (paragraphs) => ({ kind: 'numbering', numbering: { check: true, paragraphs } }),
      '체크 글머리표를 붙였습니다. 상자를 누르면 체크됩니다.',
    );
    if (!disposed) options.onClose();
    return done;
  }

  /** 커서가 있는 문단부터 번호를 새로 센다. */
  function openNumberRestart() {
    if (dialog || !ready('text')) return;
    if (!readParagraphNumbering(editor)) {
      options.onStatus('번호가 붙은 문단에 커서를 놓으세요.');
      return;
    }
    openChoices(
      'number-restart-dialog',
      '문단 번호 새로 시작',
      ({ number }) => {
        const first = number('이 문단의 번호', 1, { min: '1', max: '65535', step: '1' });
        const value = () => Number(first.value);
        return {
          first,
          state: () =>
            Number.isInteger(value()) && value() >= 1 && value() <= 65535
              ? presentation('text')
              : { enabled: false, reason: '번호는 1~65535로 적어 주세요.' },
          async apply() {
            await define(
              () => ({ kind: 'numbering', numbering: { restart: value() } }),
              `이 문단의 번호를 ${value()}(으)로 시작합니다.`,
            );
            if (!disposed) options.onClose();
          },
        };
      },
      '적용',
    );
  }

  function ready(kind: Parameters<typeof presentation>[0]): boolean {
    const { enabled, reason } = presentation(kind);
    const open = options.root.querySelector('dialog:modal');
    if (enabled && !open) return true;
    options.onStatus(open ? '열린 창을 먼저 닫아주세요.' : (reason ?? ''));
    return false;
  }

  return {
    presentation,
    insertAt: (place: BodyPlace, ...rest: Tail<Parameters<typeof insert>>) =>
      insert(at(place), ...rest),
    moveCaret,
    define,
    openNumbering,
    pictureBullet,
    checkBullet,
    openNumberRestart,
    openShapes,
    openPageArea,
    openPageAreaOptions,
    openPageAreaPages,
    openPageNumber,
    openNewNumber,
    openPageHiding,
    openClickField,
    openDate,
    openDutmal,
    openOverlap,
    openTurn,
    insertCaption,
    insertBand,
    openColumns,
    openPageBorder,
    openCellPicture,
    insertMemo,
    dispose() {
      disposed = true;
      options.host()?.cancelDrawing?.();
      close();
    },
  };
}
