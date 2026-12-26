import type { CanvasParagraphRuler } from '@hwpjs/vanilla';

export type RulerHandle = 'first' | 'rest' | 'both' | 'right';
type Margins = CanvasParagraphRuler['margins'];
export type ChangedMargins = Partial<Record<keyof Margins, number>>;
/** 1 CSS 픽셀은 75 HWPUNIT이다. */
export const UNITS = 75;
/** 줄에는 글자 하나가 들어갈 자리를 남긴다. */
const ROOM = 1000;
/** 0.5mm 눈금에 맞춘다. */
const STEP = 7200 / 50.8;
export const snap = (value: number) => Math.round(Math.round(value / STEP) * STEP);

const starts = ({ left, indent }: Margins) => ({
  first: left + Math.max(0, indent),
  rest: left + Math.max(0, -indent),
});
/** 눈금자에서 표시가 놓일 자리. 글이 놓이는 곳의 왼쪽 끝에서 잰 HWPUNIT이다. */
export function handlePlaces({
  margins,
  width,
}: CanvasParagraphRuler): Record<RulerHandle, number> {
  const { first, rest } = starts(margins);
  return { first, rest, both: rest, right: width * UNITS - margins.right };
}
/** 표시를 `delta`(HWPUNIT)만큼 끌었을 때 바뀌는 여백. */
export function draggedMargins(
  handle: RulerHandle,
  { margins, width }: CanvasParagraphRuler,
  delta: number,
): ChangedMargins {
  const room = width * UNITS - ROOM;
  const { first, rest } = starts(margins);
  if (handle === 'right') {
    const most = Math.max(0, room - Math.max(first, rest));
    return { right: Math.min(most, Math.max(0, snap(margins.right - delta))) };
  }
  const within = (value: number) => Math.max(0, Math.min(room - Math.max(0, margins.right), value));
  let next = { first, rest };
  if (handle === 'both') {
    // 내어쓰기와 들여쓰기의 간격은 그대로 둔다.
    const moved = within(snap(Math.min(first, rest) + delta)) - Math.min(first, rest);
    next = { first: first + moved, rest: rest + moved };
  } else next[handle] = within(snap(next[handle] + delta));
  return { left: Math.min(next.first, next.rest), indent: next.first - next.rest };
}
