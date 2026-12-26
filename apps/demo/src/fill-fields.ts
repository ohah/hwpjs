import { readFillWord } from '../../../web/preview/fill-words.mjs';

/** The rows of a window. The window puts each field into a label of its own. */
export interface FillRows {
  choice(title: string, names: Readonly<Record<string, string>>): HTMLSelectElement;
  number(
    title: string,
    value: number,
    limits: Readonly<{ min: string; max: string; step: string }>,
  ): HTMLInputElement;
  color(title: string, value: string): HTMLInputElement;
}
const kinds = { none: '색 채우기 없음', solid: '색', pattern: '무늬', gradient: '그러데이션' };
export const patternNames = {
  HORIZONTAL: '가로줄',
  VERTICAL: '세로줄',
  BACK_SLASH: '오른쪽 위로 빗금',
  SLASH: '오른쪽 아래로 빗금',
  CROSS: '격자',
  CROSS_DIAGONAL: '빗금 격자',
} as const;
const gradientNames = { LINEAR: '선형', RADIAL: '원형', SQUARE: '사각형' };

/**
 * 도형과 쪽 배경의 채우기를 정하는 칸이다. 종류에 따라 필요한 칸만 보인다. 값은
 * `fill-words.mjs`의 낱말이고, `null`은 여러 개체의 값이 서로 다르다는 뜻이다.
 */
export function fillFields(
  rows: FillRows,
  now: string | null,
  /** 원형과 사각형 그러데이션도 고를 수 있다. */
  shapes = true,
) {
  const present = readFillWord(now),
    pattern = present?.kind === 'pattern' ? present : null,
    gradient = present?.kind === 'gradient' ? present : null;
  const known = now === 'none' || present !== null;
  const kind = rows.choice('채우기', known ? kinds : { '': '그대로', ...kinds });
  kind.value = known ? (present?.kind ?? 'none') : '';
  const first = rows.color('색', present?.color ?? '#ffffff'),
    style = rows.choice('무늬 모양', patternNames);
  if (pattern) style.value = pattern.style;
  const lines = rows.color('무늬 색', pattern?.second ?? '#000000'),
    end = rows.color('끝 색', gradient?.second ?? '#3a7bd5');
  const shape = shapes ? rows.choice('그러데이션 모양', gradientNames) : null;
  if (gradient && shape) shape.value = gradient.style;
  const angle = rows.number('기울기 (도)', gradient?.angle ?? 0, {
    min: '0',
    max: '359',
    step: '1',
  });
  const percent = { min: '0', max: '100', step: '1' };
  const middle = shapes
    ? [
        rows.number('가운데 가로 (%)', gradient?.x ?? 50, percent),
        rows.number('가운데 세로 (%)', gradient?.y ?? 50, percent),
      ]
    : [];
  const show = (field: HTMLElement | null, on: boolean) => {
    const label = field?.closest('label');
    if (label) label.hidden = !on;
  };
  function arrange() {
    const is = (name: string) => kind.value === name,
      round = is('gradient') && shape !== null && shape.value !== 'LINEAR';
    show(first, is('solid') || is('pattern') || is('gradient'));
    for (const field of [style, lines]) show(field, is('pattern'));
    for (const field of [shape, end]) show(field, is('gradient'));
    show(angle, is('gradient') && shape?.value !== 'RADIAL');
    for (const field of middle) show(field, round);
  }
  kind.addEventListener('change', arrange);
  shape?.addEventListener('change', arrange);
  arrange();
  const word = () => {
    if (kind.value === 'solid') return first.value;
    if (kind.value === 'pattern')
      return ['pattern', style.value, first.value, lines.value].join(':');
    if (kind.value !== 'gradient') return kind.value;
    const values = [angle, ...middle].map((field) => Math.round(Number(field.value)));
    const [turn, x = 50, y = 50] = values;
    return ['gradient', shape?.value ?? 'LINEAR', turn, x, y, first.value, end.value].join(':');
  };
  const before = word();
  return {
    kind,
    fields: [kind, first, style, lines, shape, end, angle, ...middle].filter((field) => !!field),
    /** 손댄 뒤의 값. 그대로면 `null`이다. */
    chosen: (): string | null => {
      const next = word();
      return next === before || !next ? null : next;
    },
    /** 보이는 칸 가운데 범위를 벗어난 것. */
    wrong: (): HTMLInputElement | null =>
      kind.value === 'gradient'
        ? ([angle, ...middle].find(
            (field) => !field.closest('label')?.hidden && !field.validity.valid,
          ) ?? null)
        : null,
  };
}
