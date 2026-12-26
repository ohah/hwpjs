import type { CanvasParagraphRuler } from '@hwpjs/vanilla';
import { UNITS, snap } from './paragraph-ruler-model.ts';

export type RulerTabs = NonNullable<CanvasParagraphRuler['tabs']>;
export type RulerTab = RulerTabs['stops'][number];

export const tabNames: Readonly<Record<RulerTab['align'], string>> = {
  left: '왼쪽 탭',
  center: '가운데 탭',
  right: '오른쪽 탭',
  decimal: '소수점 탭',
};
const kinds = Object.keys(tabNames) as RulerTab['align'][];
export const nextKind = (align: RulerTab['align']) =>
  kinds[(kinds.indexOf(align) + 1) % kinds.length]!;

/** 눈금에 맞춘 탭 자리. 글이 놓이는 곳을 벗어나면 null이다. */
export function tabPosition(pixels: number, width: number): number | null {
  const position = snap(pixels * UNITS);
  return position > 0 && position <= width * UNITS ? position : null;
}
/** 같은 자리에는 탭을 하나만 둔다. */
export const withTab = (stops: readonly RulerTab[], tab: RulerTab, instead?: RulerTab) =>
  [
    ...stops.filter(({ position }) => position !== instead?.position && position !== tab.position),
    tab,
  ].sort((a, b) => a.position - b.position);
export const withoutTab = (stops: readonly RulerTab[], tab: RulerTab) =>
  stops.filter(({ position }) => position !== tab.position);
