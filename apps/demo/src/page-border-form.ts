import type { PageBackground, PageBorderInsertValues, PageBorderLine } from '@hwpjs/core';
// @ts-ignore Wire values that both formats share.
import { BORDER_WIDTHS_HUNDREDTH_MM } from '../../../js/border-fill-values.mjs';
import {
  backgroundImageModes,
  backgroundImageProblem,
  readBackgroundImage,
} from './background-image-fields.ts';
import { readFillWord } from '../../../web/preview/fill-words.mjs';
import { borderLineLabels } from './border-line-labels.ts';
import { fillFields } from './fill-fields.ts';
import type { ActionAvailability } from './shell-contract.ts';

const sides = [
  ['left', '왼쪽'],
  ['right', '오른쪽'],
  ['top', '위쪽'],
  ['bottom', '아래쪽'],
] as const;
type Sides<Value> = Readonly<Record<(typeof sides)[number][0], Value>>;
/** The values of a section as the document shows them. */
export interface PageBorderState {
  readonly section: number;
  readonly lines: Sides<PageBorderLine | null>;
  readonly background: {
    readonly none?: unknown;
    readonly solid?: { readonly color: number };
    readonly hatch?: { readonly face: number; readonly hatch: number; readonly style: string };
    readonly linear?: { readonly colors: readonly number[]; readonly angle: number };
  } | null;
  readonly image?: { readonly mode: string; readonly color: number | null } | null;
  readonly basis: 'page' | 'paper';
  readonly offsets: Sides<number>;
  readonly header: boolean;
  readonly footer: boolean;
  readonly fillArea: 'paper' | 'page' | 'border';
  readonly borderPages: 'all' | 'not_first' | 'first_only';
}
/** Rows of the dialog that hold one value each. */
export interface PageBorderRows {
  choice(title: string, names: Readonly<Record<string, string>>): HTMLSelectElement;
  check(title: string, checked: boolean): HTMLInputElement;
  number(
    title: string,
    value: number,
    limits: Readonly<{ min: string; max: string; step: string }>,
  ): HTMLInputElement;
  color(title: string, value: string): HTMLInputElement;
  image(title: string): HTMLInputElement;
}
const unitsPerMillimeter = 7200 / 25.4;
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const rgb = (text: string) => Number.parseInt(text.slice(1), 16);
const { NONE: _none, ...lineNames } = borderLineLabels;

/** The background in the words of the fields for a fill. Null for one that they do not know. */
function backgroundWord(now: PageBorderState | undefined): string | null {
  const { solid, hatch, linear } = now?.background ?? {};
  if (hatch) return ['pattern', hatch.style, hex(hatch.face), hex(hatch.hatch)].join(':');
  if (linear)
    return ['gradient', 'LINEAR', linear.angle, 50, 50, ...linear.colors.map(hex)].join(':');
  const color = solid?.color ?? now?.image?.color;
  if (color !== undefined && color !== null) return hex(color);
  return !now || now.image || now.background?.none ? 'none' : null;
}
function backgroundOf(word: string): PageBackground | null {
  const fill = readFillWord(word);
  if (!fill) return null;
  const color = rgb(fill.color);
  if (fill.kind === 'solid') return color;
  if (fill.kind === 'gradient') return { angle: fill.angle, from: color, to: rgb(fill.second) };
  type Hatch = Extract<PageBackground, { hatch: string }>['hatch'];
  return { hatch: fill.style as Hatch, face: color, color: rgb(fill.second) };
}

/** Lines and a background that nobody touches stay as they are, whatever they hold. */
export function pageBorderForm(
  rows: PageBorderRows,
  now: PageBorderState | undefined,
  presentation: () => ActionAvailability,
  apply: (values: PageBorderInsertValues) => Promise<void>,
  hwp5 = false,
) {
  const drawn = sides.map(([side]) => now?.lines[side]).filter((l) => l && l.style !== 'NONE');
  const line = drawn[0] ?? { style: 'SOLID', width: 12, color: 0 };
  const checks = sides.map(
    ([side, title]) =>
      [
        side,
        rows.check(`${title} 테두리`, (now?.lines[side]?.style ?? 'NONE') !== 'NONE'),
      ] as const,
  );
  const style = rows.choice('선 종류', lineNames);
  const width = rows.choice(
    '선 굵기',
    Object.fromEntries(
      BORDER_WIDTHS_HUNDREDTH_MM.map((value: number) => [`w${value}`, `${value / 100} mm`]),
    ),
  );
  const color = rows.color('선 색', hex(line.color));
  const background = fillFields(rows, backgroundWord(now), false);
  const pictured = rows.check('배경 그림 넣기', Boolean(now?.image));
  const file = rows.image(now?.image ? '다른 그림 파일' : '그림 파일');
  const modes = backgroundImageModes(hwp5);
  const mode = rows.choice('그림 채우기', modes);
  const area = rows.choice('배경을 칠할 곳', {
    paper: '종이 전체',
    page: '본문',
    border: '테두리 안',
  });
  const basis = rows.choice('테두리 기준', {
    page: '본문에서 바깥으로',
    paper: '종이에서 안쪽으로',
  });
  const offsets = sides.map(
    ([side, title]) =>
      [
        side,
        rows.number(
          `${title} 간격 (mm)`,
          Math.round(((now?.offsets[side] ?? 1417) / unitsPerMillimeter) * 100) / 100,
          { min: '0', max: '100', step: '0.1' },
        ),
      ] as const,
  );
  const header = rows.check('머리말까지 감싸기', now?.header ?? false);
  const footer = rows.check('꼬리말까지 감싸기', now?.footer ?? false);
  const pages = rows.choice('적용 쪽', {
    all: '모든 쪽',
    'not-first': '첫 쪽 빼고',
    'first-only': '첫 쪽만',
  });
  style.value = Object.hasOwn(lineNames, line.style) ? line.style : 'SOLID';
  width.value = `w${line.width}`;
  area.value = now?.fillArea ?? 'paper';
  basis.value = now?.basis ?? 'page';
  pages.value = (now?.borderPages ?? 'all').replace('_', '-');
  if (now?.image && Object.hasOwn(modes, now.image.mode)) mode.value = now.image.mode;
  const touched = { lines: false, image: false };
  for (const field of [...checks.map(([, check]) => check), style, width, color])
    field.addEventListener('input', () => (touched.lines = true));
  for (const field of [pictured, mode, file])
    field.addEventListener('input', () => (touched.image = true));
  // A file says that it should be used.
  file.addEventListener('input', () => (pictured.checked = true));
  const chosen = () => file.files?.[0];
  const missing = () => {
    if (background.wrong()) return '기울기는 0~359도로 적어 주세요.';
    const word = background.chosen();
    if (pictured.checked && word && !['none', 'solid'].includes(background.kind.value))
      return '배경 그림에는 한 가지 색만 함께 쓸 수 있습니다.';
    if (!pictured.checked || !touched.image) return null;
    const picture = chosen();
    if (picture) return backgroundImageProblem(picture);
    return now?.image ? null : '배경에 넣을 그림 파일을 골라 주세요.';
  };
  const valid = () =>
    offsets.every(
      ([, { value }]) => value.trim() !== '' && Number(value) >= 0 && Number(value) <= 100,
    );
  return {
    first: checks[0]![1] as HTMLElement,
    state(): ActionAvailability {
      header.disabled = footer.disabled = basis.value === 'paper';
      mode.disabled = !pictured.checked;
      const state = presentation();
      if (!state.enabled) return state;
      const reason = valid() ? missing() : '간격은 0~100 mm로 적어 주세요.';
      return reason ? { enabled: false, reason } : state;
    },
    apply: async () => {
      const word = background.chosen();
      return apply({
        ...(touched.lines && {
          lines: Object.fromEntries(
            checks.map(([side, check]) => [
              side,
              {
                style: check.checked ? style.value : 'NONE',
                width: Number(width.value.slice(1)),
                color: rgb(color.value),
              },
            ]),
          ),
        }),
        ...(word && { background: backgroundOf(word) }),
        ...(touched.image && {
          image: pictured.checked ? await readBackgroundImage(mode.value, chosen()) : null,
        }),
        basis: basis.value as PageBorderState['basis'],
        offsets: Object.fromEntries(
          offsets.map(([side, { value }]) => [
            side,
            Math.round(Number(value) * unitsPerMillimeter),
          ]),
        ),
        header: header.checked,
        footer: footer.checked,
        fillArea: area.value as PageBorderState['fillArea'],
        pages: pages.value as NonNullable<PageBorderInsertValues['pages']>,
      });
    },
  };
}
