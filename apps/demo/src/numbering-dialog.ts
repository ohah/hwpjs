import type { HeadlessEditor, NumberingFormat, NumberingLevel, SelectionTarget } from '@hwpjs/core';
import { formatNumber } from '../../../web/preview/number-format.mjs';
import { createDialogLayer } from './dialog-layer.ts';
import { numberingShapes, type DefineParagraph } from './definition-tools.ts';
import './numbering-dialog.css';

const own = '직접 정하기';
const plain = 'none';
const formats: readonly NumberingFormat[] = [
  'digit',
  'circled-digit',
  'hangul-syllable',
  'circled-hangul-syllable',
  'hangul-jamo',
  'circled-hangul-jamo',
  'latin-small',
  'latin-capital',
  'circled-latin-small',
  'circled-latin-capital',
  'roman-small',
  'roman-capital',
  'hangul-phonetic',
  'ideograph',
  'circled-ideograph',
  'decagon-circle',
];
const nativeName = (format: NumberingFormat) => format.replaceAll('-', '_').toUpperCase();
const sample = (format: NumberingFormat) =>
  [1, 2, 3].map((number) => formatNumber(number, nativeName(format))).join(', ');

export interface ParagraphNumbering {
  readonly id: number;
  /** 0부터 센다. */
  readonly level: number;
  /** 문서에 있는 정의. 읽지 못했으면 null이다. */
  readonly levels: readonly NumberingLevel[] | null;
}

/** 커서가 있는 문단의 번호. 번호가 없으면 null이다. */
export function readParagraphNumbering(editor: HeadlessEditor): ParagraphNumbering | null {
  const { selection, content } = editor.getEditorState() as {
    selection?: SelectionTarget | null;
    content?: {
      paragraphs?: { section: number; paragraph: number; paragraphShape?: any }[];
      numberingDefinitions?: {
        id: number;
        levels: ({ format: string | null; text: string | null; start: number } | undefined)[];
      }[];
    };
  };
  const shape = content?.paragraphs?.find(
    (row) => row.section === selection?.section && row.paragraph === selection?.paragraph,
  )?.paragraphShape;
  return readNumbering(content, shape);
}
function readNumbering(content: any, shape: any): ParagraphNumbering | null {
  const heading = shape?.heading ?? {
    kind: shape?.headingKind === 2 ? 'number' : 'none',
    id: shape?.headingId,
    level: shape?.headingLevel,
  };
  if (heading.kind !== 'number' || !Number.isInteger(heading.id)) return null;
  const saved = content?.numberingDefinitions?.find(({ id }: any) => id === heading.id)?.levels;
  const levels = Array.from({ length: 7 }, (_, index) => {
    const level = saved?.[index];
    const format = formats.find((name) => nativeName(name) === level?.format);
    return level && format && level.text !== null
      ? { format, text: level.text, start: level.start }
      : null;
  });
  return {
    id: heading.id,
    level: heading.level ?? 0,
    levels: levels.every((level) => level !== null) ? levels : null,
  };
}

type Parts = { format: NumberingFormat | typeof plain; before: string; after: string };

/** 번호 자리의 앞뒤 글자. HWP5의 ^n은 위 수준부터 이어 쓴 번호다. */
function partsOf({ format, text }: NumberingLevel, index: number): Parts {
  const path = /\^([nN])/.exec(text);
  const written = path
    ? text.replace(
        path[0],
        Array.from({ length: index + 1 }, (_, i) => `^${i + 1}`).join('.') +
          (path[1] === 'N' ? '.' : ''),
      )
    : text;
  const at = written.indexOf(`^${index + 1}`);
  return at < 0
    ? { format: plain, before: written, after: '' }
    : { format, before: written.slice(0, at), after: written.slice(at + 2) };
}

/** 수준마다 보이는 번호. 그 번호를 적을 수 없는 종류면 null이다. */
export function previewNumbers(levels: readonly NumberingLevel[]): (string | null)[] {
  return levels.map(({ text }, index) => {
    let complete = true;
    const shown = text.replace(/\^([1-7])/g, (sign, digit) => {
      const level = levels[Number(digit) - 1];
      const number =
        Number(digit) <= index + 1
          ? formatNumber(level.start ?? 1, nativeName(level.format))
          : null;
      if (number === null) complete = false;
      return number ?? sign;
    });
    return complete && !shown.includes('^') ? shown : null;
  });
}

/** 번호 모양을 고르거나 수준마다 정하는 창. */
export function openNumberingDialog(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  define: DefineParagraph;
  onDismiss(): void;
  /** 적용을 눌렀다. 창을 닫고 결과를 기다린다. */
  onApply(): void;
  onDone(placed: boolean): void;
  /** 문단 대신 구역의 개요에 쓰는 정의를 정한다. */
  outline?: { readonly id: number | null; readonly levels: readonly NumberingLevel[] };
}): ReturnType<typeof createDialogLayer> {
  const doc = options.root.ownerDocument;
  const { outline } = options;
  const saved =
    outline?.id != null
      ? readNumbering(options.editor.getEditorState().content, {
          heading: { kind: 'number', id: outline.id, level: 0 },
        })
      : null;
  const current = outline ? null : readParagraphNumbering(options.editor);
  const layer = createDialogLayer(options.root, {
    role: 'numbering-dialog',
    title: outline ? '개요 번호 모양' : '문단 번호 모양',
    mode: 'modal',
    onDismiss: options.onDismiss,
  });
  const make = <K extends keyof HTMLElementTagNameMap>(name: K, text = '') => {
    const element = doc.createElement(name);
    if (text) element.textContent = text;
    return element;
  };
  const select = (names: readonly (readonly [string, string])[], label: string) => {
    const field = make('select');
    field.setAttribute('aria-label', label);
    for (const [value, text] of names) {
      const option = make('option', text);
      option.value = value;
      field.append(option);
    }
    return field;
  };
  const shape = select(
    [...Object.keys(numberingShapes), own].map((name) => [name, name] as const),
    '번호 모양',
  );
  shape.dataset.role = 'numbering-shape';
  const shapeLabel = make('label', '번호 모양 ');
  shapeLabel.append(shape);
  const grid = make('div');
  grid.className = 'hwp-numbering-levels';
  for (const title of ['수준', '번호 종류', '앞 글자', '뒤 글자', '시작', '보기'])
    grid.append(make('span', title));
  const rows = Array.from({ length: 7 }, (_, index) => {
    const named = (title: string) => `${index + 1}수준 ${title}`;
    const format = select(
      [
        ...formats.map((name) => [name, sample(name)] as const),
        [plain, '번호 없이 글자만'] as const,
      ],
      named('번호 종류'),
    );
    const input = (title: string, properties: object) => {
      const field = make('input');
      Object.assign(field, properties);
      field.setAttribute('aria-label', named(title));
      return field;
    };
    const before = input('앞 글자', { type: 'text', maxLength: 14 });
    const after = input('뒤 글자', { type: 'text', maxLength: 14 });
    const start = input('시작 번호', { type: 'number', min: '1', max: '65535', step: '1' });
    const shown = make('span');
    shown.className = 'hwp-numbering-preview';
    grid.append(make('span', String(index + 1)), format, before, after, start, shown);
    return { format, before, after, start, shown };
  });
  const all = make('input');
  all.type = 'checkbox';
  all.checked = true;
  all.dataset.role = 'numbering-all';
  const allLabel = make('label');
  allLabel.append(all, ' 같은 번호를 쓰는 문단 모두 바꾸기');
  const status = make('p');
  status.setAttribute('role', 'status');
  layer.body.classList?.add('hwp-dialog-fields');
  layer.body.append(shapeLabel, grid, ...(current ? [allLabel] : []), status);
  const button = (text: string) => {
    const element = make('button', text);
    element.type = 'button';
    layer.footer.append(element);
    return element;
  };
  const apply = button('적용');
  button('취소').addEventListener('click', options.onDismiss);

  function fill(levels: readonly NumberingLevel[]) {
    for (const [index, level] of levels.entries()) {
      const { format, before, after } = partsOf(level, index);
      const row = rows[index];
      row.format.value = format;
      row.before.value = before;
      row.after.value = after;
      row.start.value = String(level.start ?? 1);
    }
  }
  const values = (): NumberingLevel[] =>
    rows.map((row, index) => {
      const number = row.format.value !== plain;
      return {
        format: number ? (row.format.value as NumberingFormat) : 'digit',
        text: `${row.before.value}${number ? `^${index + 1}` : ''}${row.after.value}`,
        start: Number(row.start.value),
      };
    });
  function refresh() {
    const levels = values();
    const counted = levels.every(
      ({ start }) => Number.isInteger(start) && start! >= 1 && start! <= 65535,
    );
    const preview = counted ? previewNumbers(levels) : levels.map(() => null);
    for (const [index, row] of rows.entries()) row.shown.textContent = preview[index] ?? '—';
    const bad = preview.indexOf(null);
    apply.disabled = bad >= 0;
    status.textContent = !counted
      ? '시작 번호는 1~65535로 적어 주세요.'
      : bad >= 0
        ? `${bad + 1}수준의 번호를 이 종류로 적을 수 없습니다. 시작 번호나 앞뒤 글자를 고쳐 주세요.`
        : '';
  }
  shape.addEventListener('change', () => {
    if (shape.value !== own) fill(numberingShapes[shape.value]);
    refresh();
  });
  for (const row of rows)
    for (const field of [row.format, row.before, row.after, row.start])
      field.addEventListener(field === row.format ? 'change' : 'input', () => {
        shape.value = own;
        refresh();
      });
  const shown = outline ? (saved?.levels ?? outline.levels) : current?.levels;
  if (shown) shape.value = own;
  fill(shown ?? numberingShapes[shape.value]);
  apply.addEventListener('click', () => {
    const levels = values();
    const id = current && all.checked ? current.id : undefined;
    options.onApply();
    void options
      .define(
        (paragraphs) => ({
          kind: 'numbering',
          numbering: outline
            ? { levels, outline: true }
            : id === undefined
              ? { levels, paragraphs }
              : { levels, id },
        }),
        outline
          ? '이 구역의 개요 번호 모양을 바꿨습니다.'
          : id === undefined
            ? '정한 모양의 문단 번호를 붙였습니다.'
            : '문단 번호 모양을 바꿨습니다.',
      )
      .then(options.onDone);
  });
  for (const field of [shape, ...rows.map((row) => row.format)])
    field.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      apply.click();
    });
  layer.setDefaultButton(apply);
  refresh();
  layer.show(shape);
  return layer;
}
