import {
  createParagraphSelection,
  type ColumnWidth,
  type ControlInsertOptions,
  type HeadlessEditor,
  type NumberingInsertValues,
  type SelectionTarget,
} from '@hwpjs/core';
import type { BodyPlace } from '../../../packages/vanilla/src/new-drawing.ts';
import type { ParagraphMoveHost } from './paragraph-move-tool.ts';

type Level = NumberingInsertValues['levels'][number];
const unit = 7200 / 25.4;
const levels = (...rows: [Level['format'], string][]): readonly Level[] =>
  rows.map(([format, text], index) => ({ format, text: text.replace('#', `^${index + 1}`) }));

/** 한글의 문단 번호 모양 가운데 자주 쓰는 것. 이름이 첫 세 수준을 보여 준다. */
export const numberingShapes: Readonly<Record<string, readonly Level[]>> = {
  '1.  가.  1)': levels(
    ['digit', '#.'],
    ['hangul-syllable', '#.'],
    ['digit', '#)'],
    ['hangul-syllable', '#)'],
    ['digit', '(#)'],
    ['hangul-syllable', '(#)'],
    ['circled-digit', '#'],
  ),
  '1)  가)  (1)': levels(
    ['digit', '#)'],
    ['hangul-syllable', '#)'],
    ['digit', '(#)'],
    ['hangul-syllable', '(#)'],
    ['circled-digit', '#'],
    ['latin-small', '#)'],
    ['roman-small', '#)'],
  ),
  '①  1)  가)': levels(
    ['circled-digit', '#'],
    ['digit', '#)'],
    ['hangul-syllable', '#)'],
    ['digit', '(#)'],
    ['hangul-syllable', '(#)'],
    ['latin-small', '#)'],
    ['roman-small', '#)'],
  ),
  'I.  A.  1.': levels(
    ['roman-capital', '#.'],
    ['latin-capital', '#.'],
    ['digit', '#.'],
    ['latin-small', '#)'],
    ['digit', '#)'],
    ['latin-small', '(#)'],
    ['digit', '(#)'],
  ),
};

/** 문서에 정의를 더하고 커서가 있는 문단에 준다. 선택은 그대로 둔다. */
export function createDefinitionInserter(options: {
  editor: HeadlessEditor;
  host(): ParagraphMoveHost | undefined;
  insert(place: BodyPlace, value: ControlInsertOptions, done: string): Promise<boolean>;
}) {
  const { editor } = options;
  return async (
    make: (paragraphs: number) => ControlInsertOptions,
    done: string,
  ): Promise<boolean> => {
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    const points = options.host()?.getTextSelection?.() ?? null;
    const several =
      points &&
      points.anchor.section === points.focus.section &&
      points.anchor.paragraph !== points.focus.paragraph
        ? points
        : null;
    if (!several && !selection) return false;
    const first = several
      ? {
          section: several.anchor.section,
          paragraph: Math.min(several.anchor.paragraph, several.focus.paragraph),
          unit: 0,
        }
      : {
          section: selection!.section,
          paragraph: selection!.paragraph,
          unit: selection!.startUnit,
        };
    const last = several
      ? Math.max(several.anchor.paragraph, several.focus.paragraph)
      : first.paragraph;
    if (!(await options.insert(first, make(last - first.paragraph + 1), done))) return false;
    if (several) await options.host()?.selectText?.(several.anchor, several.focus);
    else {
      const state = editor.getEditorState();
      const { section, paragraph, startUnit, endUnit } = selection!;
      await editor
        .setSelection(createParagraphSelection(state, { section, paragraph, startUnit, endUnit }), {
          stateVersion: state.stateVersion,
        })
        .catch(() => {});
    }
    return true;
  };
}

type NumberField = (
  title: string,
  value: number,
  limits: { min: string; max: string; step: string },
) => HTMLInputElement;

/** 단마다 다른 너비를 적는 칸. 마지막 단은 남는 너비를 쓴다. */
export function columnWidthFields(options: {
  number: NumberField;
  most: number;
  gap: HTMLInputElement;
  /** HWPUNIT */
  textWidth: number;
}) {
  const total = options.textWidth / unit;
  const limits = { min: '0', max: '1000', step: '0.1' };
  const rows = Array.from({ length: options.most }, (_, index) => ({
    width: options.number(`${index + 1}단 너비 (mm)`, 0, limits),
    gap: index + 1 < options.most ? options.number(`${index + 1}단 뒤 간격 (mm)`, 0, limits) : null,
  }));
  const show = (field: HTMLInputElement | null, on: boolean) => {
    if (field?.parentElement) field.parentElement.style.display = on ? '' : 'none';
  };
  const round = (value: number) => String(Math.round(value * 10) / 10);
  let shown = 0;
  return {
    /** 칸을 단 수에 맞춘다. 단 수가 바뀌면 같은 너비에서 시작한다. */
    update(count: number) {
      const on = Number.isInteger(count) && count > 1 && count <= options.most ? count : 0;
      const gap = Number(options.gap.value);
      if (on && on !== shown)
        for (const row of rows.slice(0, on)) {
          row.width.value = round((total - gap * (on - 1)) / on);
          if (row.gap) row.gap.value = round(gap);
        }
      shown = on;
      for (const [index, row] of rows.entries()) {
        show(row.width, index < on);
        show(row.gap, index + 1 < on);
        row.width.readOnly = index + 1 === on;
      }
      if (on) {
        const used = rows
          .slice(0, on - 1)
          .reduce((sum, row) => sum + Number(row.width.value) + Number(row.gap!.value), 0);
        rows[on - 1].width.value = round(total - used);
      }
    },
    valid: () =>
      shown > 1 &&
      rows.slice(0, shown).every((row) => Number(row.width.value) >= 5) &&
      rows.slice(0, shown - 1).every((row) => row.gap!.value !== '' && Number(row.gap!.value) >= 0),
    values: (): readonly ColumnWidth[] =>
      rows.slice(0, shown).map((row, index) => ({
        width: Math.round(Number(row.width.value) * unit),
        gap: index + 1 < shown ? Math.round(Number(row.gap!.value) * unit) : 0,
      })),
  };
}

export type DefineParagraph = ReturnType<typeof createDefinitionInserter>;
