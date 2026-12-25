import type { BackgroundImage } from '@hwpjs/core';
import type { PageBorderRows } from './page-border-form.ts';
import type { ActionAvailability } from './shell-contract.ts';

const names = {
  TOTAL: '크기에 맞추어',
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
  ZOOM: '비율을 지켜 맞추어',
} as const satisfies Record<BackgroundImage['mode'], string>;
const maxBytes = 8 * 1024 * 1024;

/** HWP5 has no way that keeps the shape of the picture. */
export function backgroundImageModes(hwp5: boolean): Readonly<Record<string, string>> {
  const { ZOOM, ...both } = names;
  return hwp5 ? both : { ...both, ZOOM };
}

export function backgroundImageProblem(file: File): string | null {
  if (!['image/png', 'image/jpeg'].includes(file.type)) return 'PNG나 JPEG 그림을 골라 주세요.';
  return file.size > maxBytes ? '그림 파일은 8 MB까지 넣을 수 있습니다.' : null;
}

export async function readBackgroundImage(mode: string, file?: File): Promise<BackgroundImage> {
  return {
    mode: mode as BackgroundImage['mode'],
    ...(file && { data: new Uint8Array(await file.arrayBuffer()) }),
  };
}

/** The picture behind the cell with the caret. */
export function cellPictureForm(
  rows: Pick<PageBorderRows, 'choice' | 'image'>,
  hwp5: boolean,
  presentation: () => ActionAvailability,
  apply: (picture: BackgroundImage | null) => Promise<void>,
) {
  const action = rows.choice('할 일', {
    file: '새 그림 넣기',
    mode: '지금 그림의 채우기만 바꾸기',
    none: '그림 없애기',
  });
  const file = rows.image('그림 파일');
  const mode = rows.choice('그림 채우기', backgroundImageModes(hwp5));
  return {
    first: file as HTMLElement,
    state(): ActionAvailability {
      file.disabled = action.value !== 'file';
      mode.disabled = action.value === 'none';
      const state = presentation();
      if (!state.enabled || action.value !== 'file') return state;
      const picture = file.files?.[0];
      const reason = picture
        ? backgroundImageProblem(picture)
        : '셀에 넣을 그림 파일을 골라 주세요.';
      return reason ? { enabled: false, reason } : state;
    },
    async apply() {
      const picture = action.value === 'file' ? file.files?.[0] : undefined;
      await apply(action.value === 'none' ? null : await readBackgroundImage(mode.value, picture));
    },
  };
}
