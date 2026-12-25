import type { PageBackgroundImage, PageBorderInsertValues, PageBorderLine } from '@hwpjs/core';
// @ts-ignore Wire values that both formats share.
import { BORDER_WIDTHS_HUNDREDTH_MM } from '../../../js/border-fill-values.mjs';
import { borderLineLabels } from './border-line-labels.ts';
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
  readonly background: { readonly solid?: { readonly color: number } } | null;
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
const imageModes = {
  TOTAL: '크기에 맞추어',
  ZOOM: '비율을 지켜 맞추어',
  TILE: '바둑판식으로 모두',
  TILE_HORZ_TOP: '바둑판식으로 가로 위',
  TILE_HORZ_BOTTOM: '바둑판식으로 가로 아래',
  TILE_VERT_LEFT: '바둑판식으로 세로 왼쪽',
  TILE_VERT_RIGHT: '바둑판식으로 세로 오른쪽',
  CENTER: '가운데로',
  CENTER_TOP: '가운데 위로',
  CENTER_BOTTOM: '가운데 아래로',
  LEFT_CENTER: '왼쪽 가운데로',
  LEFT_TOP: '왼쪽 위로',
  LEFT_BOTTOM: '왼쪽 아래로',
  RIGHT_CENTER: '오른쪽 가운데로',
  RIGHT_TOP: '오른쪽 위로',
  RIGHT_BOTTOM: '오른쪽 아래로',
} as const satisfies Record<PageBackgroundImage['mode'], string>;
const maxImageBytes = 8 * 1024 * 1024;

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
  const present = now?.background?.solid?.color ?? now?.image?.color ?? null;
  const filled = rows.check('배경색 칠하기', present !== null);
  const background = rows.color('배경색', hex(present ?? 0xffffff));
  const pictured = rows.check('배경 그림 넣기', Boolean(now?.image));
  const file = rows.image(now?.image ? '다른 그림 파일' : '그림 파일');
  const { ZOOM, ...both } = imageModes;
  const mode = rows.choice('그림 채우기', hwp5 ? both : { ...both, ZOOM });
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
  if (now?.image && Object.hasOwn(imageModes, now.image.mode)) mode.value = now.image.mode;
  const touched = { lines: false, background: false, image: false };
  for (const field of [...checks.map(([, check]) => check), style, width, color])
    field.addEventListener('input', () => (touched.lines = true));
  for (const field of [filled, background])
    field.addEventListener('input', () => (touched.background = true));
  // A color or a file says that it should be used.
  background.addEventListener('input', () => (filled.checked = true));
  for (const field of [pictured, mode, file])
    field.addEventListener('input', () => (touched.image = true));
  file.addEventListener('input', () => (pictured.checked = true));
  const chosen = () => file.files?.[0];
  const missing = () => {
    if (!pictured.checked || !touched.image) return null;
    const picture = chosen();
    if (!picture) return now?.image ? null : '배경에 넣을 그림 파일을 골라 주세요.';
    if (!['image/png', 'image/jpeg'].includes(picture.type))
      return 'PNG나 JPEG 그림을 골라 주세요.';
    return picture.size > maxImageBytes ? '그림 파일은 8 MB까지 넣을 수 있습니다.' : null;
  };
  const image = async (): Promise<PageBackgroundImage | null> => {
    if (!pictured.checked) return null;
    const picture = chosen();
    return {
      mode: mode.value as PageBackgroundImage['mode'],
      ...(picture && { data: new Uint8Array(await picture.arrayBuffer()) }),
    };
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
    apply: async () =>
      apply({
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
        ...(touched.background && { background: filled.checked ? rgb(background.value) : null }),
        ...(touched.image && { image: await image() }),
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
      }),
  };
}
