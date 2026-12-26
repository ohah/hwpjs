import type { ControlInsertOptions, DutmalInsertValues } from '@hwpjs/core';
import { DATE_FORMATS, dateText } from './date-text.ts';
import type { ActionAvailability } from './shell-contract.ts';

/** 창에 줄을 하나씩 더하는 함수이다. */
export interface LetterRows {
  choice(title: string, names: Readonly<Record<string, string>>): HTMLSelectElement;
  check(title: string, checked: boolean): HTMLInputElement;
  number(
    title: string,
    value: number,
    limits: Readonly<{ min: string; max: string; step: string }>,
  ): HTMLInputElement;
  text(title: string, value: string): HTMLInputElement;
}
interface Form {
  first: HTMLElement;
  state(): ActionAvailability;
  apply(): Promise<void>;
}
type Insert = (options: ControlInsertOptions, done: string) => Promise<void>;
const missing = (state: ActionAvailability, reason: string | false): ActionAvailability =>
  state.enabled && reason ? { enabled: false, reason } : state;

export function dateForm(
  rows: LetterRows,
  options: {
    /** HWP 문서의 날짜 코드는 저장된 모양을 확인한 문서가 없어 넣지 않는다. */
    code: boolean;
    now: Date;
    presentation(): ActionAvailability;
    type(text: string): Promise<void>;
    insert: Insert;
  },
): Form {
  const format = rows.choice(
    '모양',
    Object.fromEntries(DATE_FORMATS.map((name) => [name, dateText(name, options.now)])),
  );
  const code = rows.check('코드로 넣기 (한글에서 저장할 때 오늘 날짜로 바뀜)', false);
  code.disabled = !options.code;
  if (!options.code) code.title = 'HWPX 문서에서 쓸 수 있습니다.';
  return {
    first: format,
    state: options.presentation,
    async apply() {
      const text = dateText(format.value, options.now);
      if (code.checked && options.code)
        await options.insert(
          {
            kind: 'result-field',
            resultField: { field: 'doc-date', expression: format.value, text },
          },
          '날짜/시간 코드를 넣었습니다.',
        );
      else await options.type(text);
    },
  };
}

export function dutmalForm(
  rows: LetterRows,
  options: { main: string; presentation(): ActionAvailability; insert: Insert },
): Form {
  const main = rows.text('본말', options.main);
  const sub = rows.text('덧말', '');
  const position = rows.choice('덧말 위치', { top: '위', bottom: '아래' });
  const alignment = rows.choice('덧말 정렬', {
    center: '가운데 정렬',
    left: '왼쪽 정렬',
    right: '오른쪽 정렬',
  });
  return {
    first: options.main ? sub : main,
    state: () =>
      missing(
        options.presentation(),
        !main.value.trim()
          ? '본말을 적어 주세요.'
          : !sub.value.trim() && '본말에 달 덧말을 적어 주세요.',
      ),
    apply: () =>
      options.insert(
        {
          kind: 'dutmal',
          dutmal: {
            main: main.value,
            sub: sub.value,
            position: position.value as DutmalInsertValues['position'],
            alignment: alignment.value as DutmalInsertValues['alignment'],
          },
        },
        '덧말을 넣었습니다.',
      ),
  };
}

/** 모양의 번호는 HWP 문서가 쓰는 순서이다. */
const overlapFrames = [
  ['circle', 1, '원'],
  ['black-circle', 2, '검은 원'],
  ['rectangle', 3, '사각형'],
  ['black-rectangle', 4, '검은 사각형'],
  ['triangle', 5, '삼각형'],
  ['black-triangle', 6, '검은 삼각형'],
  ['rhombus', 8, '마름모'],
  ['black-rhombus', 9, '검은 마름모'],
  ['rounded', 10, '둥근 사각형'],
  ['none', 0, '글자만 겹치기'],
] as const;
export function overlapForm(
  rows: LetterRows,
  options: { text: string; presentation(): ActionAvailability; insert: Insert },
): Form {
  const text = rows.text('겹쳐 쓸 글자', options.text);
  const frame = rows.choice(
    '겹치기 종류',
    Object.fromEntries(overlapFrames.map(([id, , name]) => [id, name])),
  );
  const size = rows.number('글자 크기 (%)', 100, { min: '10', max: '190', step: '10' });
  const stacked = rows.check('모양 안에서 글자 겹치기', false);
  return {
    first: text,
    state() {
      stacked.disabled = frame.value === 'none';
      const letters = [...text.value.trim()].length;
      return missing(
        options.presentation(),
        !letters
          ? '겹쳐 쓸 글자를 적어 주세요.'
          : letters > 9
            ? '글자를 아홉 자까지 겹칠 수 있습니다.'
            : !(Number(size.value) >= 10 && Number(size.value) <= 190) &&
              '글자 크기는 10%에서 190% 사이로 적어 주세요.',
      );
    },
    apply: () =>
      options.insert(
        {
          kind: 'overlap',
          overlap: {
            text: text.value.trim(),
            frame: overlapFrames.find(([id]) => id === frame.value)![1],
            size: Math.round(Number(size.value) / 10) - 10,
            stacked: frame.value === 'none' || stacked.checked,
          },
        },
        '글자를 겹쳐 넣었습니다.',
      ),
  };
}

export function turnForm(
  rows: LetterRows,
  options: { presentation(): ActionAvailability; turn(degrees: number): Promise<void> },
): Form {
  const angle = rows.number('회전각 (시계 방향, 도)', 45, { min: '-360', max: '360', step: '1' });
  return {
    first: angle,
    state: () =>
      missing(
        options.presentation(),
        !(angle.value !== '' && Math.abs(Number(angle.value)) <= 360) &&
          '회전각은 -360도에서 360도 사이로 적어 주세요.',
      ),
    apply: () => options.turn(Math.round(Number(angle.value))),
  };
}
