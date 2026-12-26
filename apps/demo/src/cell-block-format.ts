import type { FormatTextRangesRequest } from '@hwpjs/core';
import type { DemoAction } from './shell-contract.ts';
import { characterSizeFromPoints } from './formatting-bridge.ts';

type CellFormat = Pick<FormatTextRangesRequest, 'patch' | 'whenAll'>;
const toggle = (
  field: string,
  value: string | boolean,
  on: CellFormat['patch'],
  off: CellFormat['patch'],
): CellFormat => ({ patch: on, whenAll: { field, value, patch: off } });
const align = (alignment: NonNullable<CellFormat['patch']['paragraph']>['alignment']) => ({
  patch: { paragraph: { alignment } },
});
const formats: Readonly<Record<string, CellFormat>> = {
  bold: toggle(
    'character.bold',
    true,
    { character: { bold: true } },
    { character: { bold: false } },
  ),
  italic: toggle(
    'character.italic',
    true,
    { character: { italic: true } },
    { character: { italic: false } },
  ),
  underline: toggle(
    'character.underline.kind',
    'bottom',
    { character: { underline: { kind: 'bottom' } } },
    { character: { underline: { kind: 'none' } } },
  ),
  strike: toggle(
    'character.strike.enabled',
    true,
    { character: { strike: { enabled: true } } },
    { character: { strike: { enabled: false } } },
  ),
  'align-left': align('LEFT'),
  'align-center': align('CENTER'),
  'align-right': align('RIGHT'),
  'align-justify': align('JUSTIFY'),
  'align-distribute': align('DISTRIBUTE'),
  'align-distribute-space': align('DISTRIBUTE_SPACE'),
};
/** 셀 블록에 바로 적용할 수 있는 서식 명령. */
export const cellBlockFormats: readonly string[] = [...Object.keys(formats), 'set-font-size'];
/** 창에서 값을 고른 뒤 셀 블록에 적용하는 명령. */
export const cellBlockDialogs: readonly string[] = ['text-color', 'font-name'];
/** 셀 블록 전체에 적용할 서식. 셀 블록에 쓰지 않는 명령이면 null이다. */
export function cellBlockFormat(action: DemoAction): CellFormat | null {
  if (action.command === 'set-font-size')
    return { patch: { character: { size: characterSizeFromPoints(action.points) } } };
  return Object.hasOwn(formats, action.command) ? formats[action.command] : null;
}
