import type { BodyPlace } from '../../../packages/vanilla/src/new-drawing.ts';

export interface CheckBulletHost {
  /** 누른 자리에 있는 글머리표의 문단과 글자. */
  getBulletAt?(event: MouseEvent): Readonly<{ place: BodyPlace; text: string }> | null;
}
/** 빈 상자와 체크한 상자. 체크할 수 없는 글머리표인지는 엔진이 가린다. */
const boxes: Readonly<Record<string, boolean>> = {
  '□': false,
  '☐': false,
  '☑': true,
  '☒': true,
  '▣': true,
  '✓': true,
  '✔': true,
};

/** 체크 글머리표를 누르면 체크하거나 푼다. */
export function createCheckBulletClick(options: {
  root: HTMLElement;
  host(): CheckBulletHost | undefined;
  toggle(place: BodyPlace, ticked: boolean): Promise<unknown>;
}) {
  let busy = false;
  const click = (event: MouseEvent) => {
    if (busy || event.button !== 0 || event.detail > 1) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as Element | null)?.tagName !== 'CANVAS') return;
    const found = options.host()?.getBulletAt?.(event);
    // 글자로 그리라는 표시가 붙어 있을 수 있다.
    const ticked = found && boxes[found.text.replace('\ufe0e', '')];
    if (!found || ticked === undefined) return;
    busy = true;
    void options.toggle(found.place, !ticked).finally(() => {
      busy = false;
    });
  };
  options.root.addEventListener('click', click);
  return { dispose: () => options.root.removeEventListener('click', click) };
}
